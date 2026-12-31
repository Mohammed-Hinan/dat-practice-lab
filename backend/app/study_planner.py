"""Adaptive CEED + NIFT daily study planner & per-topic readiness engine."""

from __future__ import annotations

from datetime import date, datetime, timedelta
import hashlib
import json
from functools import lru_cache
from typing import Any, Dict, List, Optional, Set
import uuid

from .part_a_store import (
    PART_A_CATEGORIES,
    build_part_a_cbt_papers,
    build_present_gk_overview,
    load_part_a_questions,
    load_present_context_gk,
)


@lru_cache(maxsize=1)
def _part_a_mark_lookup() -> Dict[str, tuple[float, float]]:
    """Map every known Part A & Present GK question id to (marks, negative_marks)."""
    out: Dict[str, tuple[float, float]] = {}
    for q in load_part_a_questions() + load_present_context_gk():
        out[str(q.get("id") or "")] = (
            float(q.get("marks") or 1.0),
            float(q.get("negative_marks") or 0.25),
        )
    for p in build_part_a_cbt_papers():
        for q in p.get("questions") or []:
            qid = str(q.get("id") or "")
            if qid and qid not in out:
                out[qid] = (
                    float(q.get("marks") or 1.0),
                    float(q.get("negative_marks") or 0.25),
                )
    return out
from .schemas import (
    PracticeAttemptRecord,
    ReadinessSummary,
    StudyPlanProfile,
    StudyPlanTask,
    TopicReadinessItem,
    WeakAreaRecord,
)

# Which exams heavily test each canonical Part A category
PART_A_EXAM_RELEVANCE: Dict[str, str] = {
    "Visualization & Spatial Ability": "CEED",
    "Observation, Patterns & Visual Counting": "CEED",
    "Analytical & Logical Reasoning": "BOTH",
    "Quantitative & Mathematical Ability": "BOTH",
    "Physics, Mechanics & Ergonomics": "CEED",
    "Materials, Manufacturing & Processes": "CEED",
    "Art, Design, Color & Typography": "BOTH",
    "Language, Verbal & Comprehension": "NIFT",
    "GK, Culture, Textiles & Current Affairs": "NIFT",
    "Environment, Society & Design Thinking": "CEED",
}

# Strategic ROI weightage for maximum GAT / Part A score per study hour
_PART_A_SCORE_WEIGHT: Dict[str, float] = {
    "Language, Verbal & Comprehension": 1.35,  # Huge share of NIFT GAT (passages + vocab)
    "Quantitative & Mathematical Ability": 1.25,  # High certainty +ve marks in NIFT & CEED NAT
    "Analytical & Logical Reasoning": 1.25,
    "GK, Culture, Textiles & Current Affairs": 1.20,  # Fastest seconds-per-mark gain in NIFT GAT
    "Visualization & Spatial Ability": 1.30,  # Core CEED +4 NAT/MSQ high-yield section
    "Observation, Patterns & Visual Counting": 1.20,  # Fast +4 NAT payoff in CEED
    "Art, Design, Color & Typography": 1.15,
    "Physics, Mechanics & Ergonomics": 1.05,
    "Materials, Manufacturing & Processes": 1.05,
    "Environment, Society & Design Thinking": 1.0,
}

# Canonical Part B / CAT sketching categories mapped to CEED Part B & NIFT CAT tracks
PART_B_PLAN_CATEGORIES: List[Dict[str, Any]] = [
    {
        "category": "Product sketch",
        "exam_relevance": "BOTH",
        "skill_hint": "Form Sensitivity (CEED B&W) / Product & Ergonomics (NIFT Colour)",
        "default_minutes": 30,
    },
    {
        "category": "Drawing",
        "exam_relevance": "BOTH",
        "skill_hint": "Unusual POV Sketching (CEED) / Scene & Perspective (NIFT)",
        "default_minutes": 30,
    },
    {
        "category": "Creativity",
        "exam_relevance": "BOTH",
        "skill_hint": "Visual Story & Twists (CEED) / Shape Kits & Type (NIFT)",
        "default_minutes": 25,
    },
    {
        "category": "Problem identification",
        "exam_relevance": "CEED",
        "skill_hint": "Stakeholder Pain Audit & Solution Sketches (CEED)",
        "default_minutes": 25,
    },
    {
        "category": "Logos, Symbols & Signs",
        "exam_relevance": "CEED",
        "skill_hint": "4 Consistent B&W Pictograms / Visual Identity (CEED)",
        "default_minutes": 20,
    },
    {
        "category": "Composition",
        "exam_relevance": "NIFT",
        "skill_hint": "Metaphor Poster, Repeat Pattern & Surface Colour (NIFT)",
        "default_minutes": 30,
    },
    {
        "category": "Storyboard",
        "exam_relevance": "NIFT",
        "skill_hint": "4-Stage Transformation & Visual Narrative (NIFT)",
        "default_minutes": 25,
    },
    {
        "category": "Design aptitude",
        "exam_relevance": "BOTH",
        "skill_hint": "Human-Centered Framing & Daily Life Critique",
        "default_minutes": 25,
    },
]

_DIFFICULTY_SCORE = {"Easy": 1.0, "Medium": 2.0, "Hard": 3.0, "Very Hard": 4.0}


def _days_until(iso_date: str, ref_date: date) -> Optional[int]:
    raw = (iso_date or "").strip()
    if not raw:
        return None
    try:
        target = date.fromisoformat(raw[:10])
        return (target - ref_date).days
    except ValueError:
        return None


def _matches_target(relevance: str, target_exams: str) -> bool:
    if target_exams == "both":
        return True
    if target_exams == "ceed":
        return relevance in ("CEED", "BOTH")
    if target_exams == "nift":
        return relevance in ("NIFT", "BOTH")
    return True


def _pick_exam_tag(relevance: str, target_exams: str, closer_exam: str) -> str:
    if target_exams == "ceed":
        return "CEED"
    if target_exams == "nift":
        return "NIFT"
    if relevance in ("CEED", "NIFT"):
        return relevance
    return closer_exam


def compute_section_readiness(
    part_a_progress: Dict[str, Dict[str, Any]],
    part_a_attempts: List[Dict[str, Any]],
    part_b_attempts: List[PracticeAttemptRecord],
    weak_areas: List[WeakAreaRecord],
    target_exams: str = "both",
    ceed_date: str = "",
    nift_date: str = "",
    today_iso: Optional[str] = None,
) -> Dict[str, Any]:
    """Evaluate per-topic readiness across Part A (10 topics) & Part B (8 categories)."""
    ref_day = date.fromisoformat(today_iso[:10]) if today_iso else date.today()
    days_ceed = _days_until(ceed_date, ref_day)
    days_nift = _days_until(nift_date, ref_day)

    manual_weak_names = {w.name.strip().lower() for w in weak_areas}

    # Aggregate marks lost & CBT question results per Part A category
    marks_lost_by_cat: Dict[str, float] = {cat: 0.0 for cat in PART_A_CATEGORIES}
    cbt_qids: Set[str] = set()
    for att in part_a_attempts or []:
        tb = att.get("topic_breakdown") or {}
        for cat, st in tb.items():
            if cat in marks_lost_by_cat:
                marks_lost_by_cat[cat] = round(
                    marks_lost_by_cat[cat] + float(st.get("marks_lost") or 0.0), 2
                )
        for qr in att.get("question_results") or []:
            qid = str(qr.get("question_id") or "")
            if qid:
                cbt_qids.add(qid)

    present_gk = build_present_gk_overview(part_a_progress or {})

    # Merge Part A progress map + any extra graded answers inside part_a_attempts
    merged_q: Dict[str, Dict[str, str]] = {}
    for qid, item in (part_a_progress or {}).items():
        merged_q[qid] = {
            "category": str(item.get("category") or ""),
            "status": str(item.get("status") or ""),
            "updated_at": str(item.get("updated_at") or ""),
        }
    for att in part_a_attempts or []:
        for qr in att.get("question_results") or []:
            qid = str(qr.get("question_id") or "")
            st = str(qr.get("status") or "")
            if qid and st in ("correct", "wrong") and qid not in merged_q:
                merged_q[qid] = {
                    "category": str(qr.get("category") or ""),
                    "status": st,
                    "updated_at": str(att.get("created_at") or ""),
                }

    mark_lookup = _part_a_mark_lookup()
    part_a_stats: Dict[str, Dict[str, int]] = {
        cat: {"correct": 0, "wrong": 0, "revealed": 0} for cat in PART_A_CATEGORIES
    }
    for qid, item in merged_q.items():
        cat = item.get("category", "")
        st = item.get("status", "")
        if cat in part_a_stats:
            if st == "correct":
                part_a_stats[cat]["correct"] += 1
            elif st == "wrong":
                part_a_stats[cat]["wrong"] += 1
                # Include missed/negative impact from standalone drills & Current GK in marks_lost
                if qid not in cbt_qids:
                    m, neg = mark_lookup.get(qid, (1.0, 0.25))
                    marks_lost_by_cat[cat] = round(marks_lost_by_cat[cat] + m + neg, 2)
            elif st == "revealed":
                part_a_stats[cat]["revealed"] += 1

    part_a_topics: List[TopicReadinessItem] = []
    for cat in PART_A_CATEGORIES:
        st = part_a_stats[cat]
        graded = st["correct"] + st["wrong"]
        acc = round((st["correct"] / graded) * 100.0, 1) if graded > 0 else None
        rel = PART_A_EXAM_RELEVANCE.get(cat, "BOTH")
        flagged_weak = cat.lower() in manual_weak_names

        if graded < 3:
            level = "unassessed"
            note = (
                f"{graded}/3 graded Qs — solve 10 past Qs under 10 mins to calibrate"
                if graded > 0
                else "Not tested yet — solve 10 past Qs under 10 mins to calibrate"
            )
        elif flagged_weak or (acc is not None and acc < 55.0):
            level = "weak"
            note = f"{acc:.0f}% accuracy across {graded} Qs — needs focused remediation"
        elif acc is not None and acc < 75.0:
            level = "moderate"
            note = f"{acc:.0f}% accuracy across {graded} Qs — build speed & consistency"
        else:
            level = "strong"
            note = f"{acc:.0f}% accuracy across {graded} Qs — light timed maintenance"

        part_a_topics.append(
            TopicReadinessItem(
                track="part_a",
                category=cat,
                exam_relevance=rel,
                level=level,
                attempted_count=graded,
                correct_count=st["correct"],
                wrong_count=st["wrong"],
                accuracy=acc,
                relevant_to_target=_matches_target(rel, target_exams),
                note=note,
            )
        )

    # Part B / Sketching aggregation
    completed_by_cat: Dict[str, List[PracticeAttemptRecord]] = {
        spec["category"]: [] for spec in PART_B_PLAN_CATEGORIES
    }
    for att in part_b_attempts:
        if att.status == "completed" and att.category in completed_by_cat:
            completed_by_cat[att.category].append(att)

    part_b_topics: List[TopicReadinessItem] = []
    for spec in PART_B_PLAN_CATEGORIES:
        cat = spec["category"]
        rel = spec["exam_relevance"]
        rows = completed_by_cat.get(cat, [])
        cnt = len(rows)
        flagged_weak = cat.lower() in manual_weak_names
        avg_diff = (
            sum(_DIFFICULTY_SCORE.get(r.self_difficulty, 2.0) for r in rows) / cnt
            if cnt > 0
            else 0.0
        )

        if cnt == 0:
            level = "unassessed"
            note = "0 sketches logged — complete 1 timed prompt to calibrate"
        elif flagged_weak or avg_diff >= 3.0 or (cnt == 1 and avg_diff >= 2.5):
            level = "weak"
            note = f"{cnt} sketch(es) logged (marked tough) — repeat timed drill"
        elif cnt < 3:
            level = "moderate"
            note = f"{cnt} sketch(es) logged — build exam speed & annotation polish"
        else:
            level = "strong"
            note = f"{cnt} sketches completed smoothly — periodic refinement"

        part_b_topics.append(
            TopicReadinessItem(
                track="part_b",
                category=cat,
                exam_relevance=rel,
                level=level,
                attempted_count=cnt,
                correct_count=cnt,
                wrong_count=0,
                accuracy=None,
                relevant_to_target=_matches_target(rel, target_exams),
                note=note,
            )
        )

    relevant_items = [t for t in (part_a_topics + part_b_topics) if t.relevant_to_target]
    summary = ReadinessSummary(
        strong_count=sum(1 for t in relevant_items if t.level == "strong"),
        moderate_count=sum(1 for t in relevant_items if t.level == "moderate"),
        weak_count=sum(1 for t in relevant_items if t.level == "weak"),
        unassessed_count=sum(1 for t in relevant_items if t.level == "unassessed"),
        part_a_unassessed=[t.category for t in part_a_topics if t.relevant_to_target and t.level == "unassessed"],
        part_b_unassessed=[t.category for t in part_b_topics if t.relevant_to_target and t.level == "unassessed"],
        days_to_ceed=days_ceed,
        days_to_nift=days_nift,
        calibration_needed=any(t.level == "unassessed" for t in relevant_items),
    )

    return {
        "part_a_topics": part_a_topics,
        "part_b_topics": part_b_topics,
        "summary": summary,
        "marks_lost_by_cat": marks_lost_by_cat,
        "present_gk": present_gk,
        "cbt_count": len(part_a_attempts or []),
        "manual_weak_names": sorted(manual_weak_names),
    }


def _resolve_closer_exam(target_exams: str, days_ceed: Optional[int], days_nift: Optional[int]) -> tuple[str, Optional[int]]:
    if target_exams == "ceed":
        return "CEED", days_ceed
    if target_exams == "nift":
        return "NIFT", days_nift
    if days_ceed is not None and days_nift is not None:
        if days_nift >= 0 and (days_ceed < 0 or days_nift <= days_ceed):
            return "NIFT", days_nift
        if days_ceed >= 0:
            return "CEED", days_ceed
    if days_nift is not None and days_nift >= 0:
        return "NIFT", days_nift
    if days_ceed is not None and days_ceed >= 0:
        return "CEED", days_ceed
    return "NIFT", None


def compute_insights_signature(
    profile: StudyPlanProfile,
    readiness: Dict[str, Any],
    plan_date: str,
) -> str:
    """Deterministic fingerprint of all readiness/insight signals driving Today's score-maximizing plan."""
    marks_lost = readiness.get("marks_lost_by_cat") or {}
    gk = readiness.get("present_gk") or {}
    payload = {
        "plan_date": plan_date[:10],
        "hours": round(float(profile.daily_hours or 3.0), 2),
        "target_exams": profile.target_exams or "both",
        "ceed_date": profile.ceed_date or "",
        "nift_date": profile.nift_date or "",
        "manual_weak": readiness.get("manual_weak_names") or [],
        "cbt_count": int(readiness.get("cbt_count") or 0),
        "part_a": [
            (
                t.category,
                t.level,
                t.attempted_count,
                t.correct_count,
                t.wrong_count,
                round(float(marks_lost.get(t.category, 0.0)), 1),
            )
            for t in readiness["part_a_topics"]
        ],
        "part_b": [
            (t.category, t.level, t.attempted_count) for t in readiness["part_b_topics"]
        ],
        "gk": (
            int(gk.get("practiced_count") or 0),
            int(gk.get("correct_count") or 0),
            [(c.get("cluster"), c.get("practiced"), c.get("correct")) for c in (gk.get("clusters") or [])],
        ),
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def compute_today_score_strategy(
    profile: StudyPlanProfile,
    readiness: Dict[str, Any],
) -> Dict[str, Any]:
    """Summarize exact GAT & CAT score-maximization levers for Today based on live Insights."""
    target_exams = profile.target_exams or "both"
    summary: ReadinessSummary = readiness["summary"]
    days_ceed = summary.days_to_ceed
    days_nift = summary.days_to_nift
    closer_exam, closer_days = _resolve_closer_exam(target_exams, days_ceed, days_nift)
    marks_lost_by_cat: Dict[str, float] = readiness.get("marks_lost_by_cat") or {}
    present_gk: Dict[str, Any] = readiness.get("present_gk") or {}

    part_a_topics: List[TopicReadinessItem] = [
        t for t in readiness["part_a_topics"] if t.relevant_to_target
    ]
    part_b_topics: List[TopicReadinessItem] = [
        t for t in readiness["part_b_topics"] if t.relevant_to_target
    ]

    def _exam_sort_boost(rel: str) -> int:
        if target_exams == "both":
            if rel == closer_exam:
                return 0
            if rel == "BOTH":
                return 1
            return 2
        return 0 if rel == target_exams.upper() else 1

    pa_weak = sorted(
        [t for t in part_a_topics if t.level == "weak"],
        key=lambda t: (-marks_lost_by_cat.get(t.category, 0.0), _exam_sort_boost(t.exam_relevance), t.accuracy if t.accuracy is not None else 0.0),
    )
    pa_unassessed = sorted(
        [t for t in part_a_topics if t.level == "unassessed"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), -_PART_A_SCORE_WEIGHT.get(t.category, 1.0), t.attempted_count),
    )
    pa_mod = sorted(
        [t for t in part_a_topics if t.level == "moderate"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), -_PART_A_SCORE_WEIGHT.get(t.category, 1.0), t.accuracy if t.accuracy is not None else 60.0),
    )
    pb_weak = sorted(
        [t for t in part_b_topics if t.level == "weak"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.attempted_count),
    )
    pb_unassessed = sorted(
        [t for t in part_b_topics if t.level == "unassessed"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.category),
    )
    pb_mod = sorted(
        [t for t in part_b_topics if t.level == "moderate"],
        key=lambda t: (t.attempted_count, _exam_sort_boost(t.exam_relevance)),
    )

    is_exam_day = (days_nift == 0 and target_exams in ("nift", "both")) or (
        days_ceed == 0 and target_exams in ("ceed", "both")
    )
    is_exam_eve = not is_exam_day and (
        (days_nift == 1 and target_exams in ("nift", "both"))
        or (days_ceed == 1 and target_exams in ("ceed", "both"))
    )

    if is_exam_day:
        phase = f"{closer_exam} Exam Day"
        headline = f"Protect Focus & Negative Marks for {closer_exam}"
    elif is_exam_eve:
        phase = "Final Revision & Taper"
        headline = f"{closer_exam} Exam Eve — Saved Mistakes & Light Polish"
    elif closer_days is not None and closer_days <= 10:
        phase = "Final High-Yield Sprint"
        headline = f"Max-Score Push ({closer_exam} in {closer_days}d): Plug Leaks & Lock GK/CAT"
    elif pa_weak:
        phase = "Weak-Area Remediation"
        headline = f"Recover Lost GAT Marks & Push Weak Topics Above 75%"
    elif pa_unassessed:
        phase = "Calibrate & Baseline"
        headline = f"Map {len(pa_unassessed)} Uncalibrated Section{'s' if len(pa_unassessed) != 1 else ''} in 10m Sprints"
    else:
        phase = "Competence & Speed"
        headline = "Convert 60–75% Sections into 80%+ Positive Net Score"

    # Concrete GAT lever
    top_pa = pa_weak[0] if pa_weak else (pa_unassessed[0] if pa_unassessed else (pa_mod[0] if pa_mod else None))
    gk_left = max(0, int(present_gk.get("total_present_gk") or 0) - int(present_gk.get("practiced_count") or 0))
    if is_exam_day:
        gat_focus = "Skim saved bookmarks only; skip doubtful MCQs to protect -0.25 / -1 negative marks."
    elif is_exam_eve:
        gat_focus = "Review Saved wrong answers + flash-scan Current GK (2026–27) without heavy drills."
    elif top_pa and top_pa.level == "weak":
        loss = marks_lost_by_cat.get(top_pa.category, 0.0)
        loss_txt = f" (-{loss} marks lost in CBT)" if loss > 0 else ""
        gat_focus = f"Prioritizing {top_pa.category} ({top_pa.accuracy:.0f}% acc{loss_txt}) + {gk_left} Current GK Qs left." if gk_left > 0 else f"Prioritizing {top_pa.category} ({top_pa.accuracy:.0f}% acc{loss_txt}) to turn negative leaks positive."
    elif top_pa and top_pa.level == "unassessed":
        gat_focus = f"Calibrate {top_pa.category} (10m) to remove blind spots" + (f" & capture {gk_left} high-yield Present GK Qs." if gk_left > 0 else ".")
    elif gk_left > 0 and target_exams in ("nift", "both"):
        gat_focus = f"Push Moderate topics above 80% + complete {gk_left} Current GK (2026–27) rapid-score Qs."
    elif top_pa:
        gat_focus = f"Sharpen {top_pa.category} ({top_pa.accuracy:.0f}% -> 80%+) under 80s exam pacing."
    else:
        gat_focus = "All calibrated GAT topics are >= 75%; maintain speed via timed 1-Hr CBT mocks."

    # Concrete CAT / Part B lever
    top_pb = pb_weak[0] if pb_weak else (pb_unassessed[0] if pb_unassessed else (pb_mod[0] if pb_mod else (part_b_topics[0] if part_b_topics else None)))
    if is_exam_day:
        cat_focus = "Warm up strokes for 5 mins; read prompt constraints twice & manage sheet time strictly."
    elif top_pb:
        spec_hint = next(
            (s["skill_hint"] for s in PART_B_PLAN_CATEGORIES if s["category"] == top_pb.category),
            "Clear perspective, proportions & 3 functional callouts",
        )
        cat_focus = f"Target {top_pb.category} ({spec_hint})."
    else:
        cat_focus = "Daily timed sheet + photo upload to lock speed and callout clarity."

    return {
        "phase": phase,
        "headline": headline,
        "gat_focus": gat_focus,
        "cat_focus": cat_focus,
        "closer_exam": closer_exam,
        "closer_days": closer_days,
    }


def generate_daily_tasks(
    profile: StudyPlanProfile,
    readiness: Dict[str, Any],
    plan_date: str,
    existing_reserved_minutes: int = 0,
    start_sort_order: int = 0,
    completed_keys: Optional[Set[str]] = None,
) -> List[StudyPlanTask]:
    """Build an insights-driven, score-maximizing daily checklist fitted to user hours & exam proximity."""
    target_exams = profile.target_exams or "both"
    summary: ReadinessSummary = readiness["summary"]
    days_ceed = summary.days_to_ceed
    days_nift = summary.days_to_nift
    closer_exam, closer_days = _resolve_closer_exam(target_exams, days_ceed, days_nift)

    marks_lost_by_cat: Dict[str, float] = readiness.get("marks_lost_by_cat") or {}
    present_gk: Dict[str, Any] = readiness.get("present_gk") or {}
    strategy = compute_today_score_strategy(profile, readiness)

    total_budget = max(30, int(round(profile.daily_hours * 60)))
    budget = max(15, total_budget - max(0, existing_reserved_minutes))

    done_keys = completed_keys or set()

    part_a_topics: List[TopicReadinessItem] = [
        t for t in readiness["part_a_topics"] if t.relevant_to_target
    ]
    part_b_topics: List[TopicReadinessItem] = [
        t for t in readiness["part_b_topics"] if t.relevant_to_target
    ]

    def _exam_sort_boost(rel: str) -> int:
        if target_exams == "both":
            if rel == closer_exam:
                return 0
            if rel == "BOTH":
                return 1
            return 2
        return 0 if rel == target_exams.upper() else 1

    def _roi_key_pa(t: TopicReadinessItem) -> float:
        w = _PART_A_SCORE_WEIGHT.get(t.category, 1.0)
        loss = float(marks_lost_by_cat.get(t.category, 0.0))
        acc_gap = max(0.0, 80.0 - (t.accuracy if t.accuracy is not None else 45.0))
        return -(loss * 4.0 + acc_gap * w)

    part_a_weak = sorted(
        [t for t in part_a_topics if t.level == "weak"],
        key=lambda t: (_roi_key_pa(t), _exam_sort_boost(t.exam_relevance)),
    )
    part_a_unassessed = sorted(
        [t for t in part_a_topics if t.level == "unassessed"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), -_PART_A_SCORE_WEIGHT.get(t.category, 1.0), t.attempted_count),
    )
    part_a_moderate = sorted(
        [t for t in part_a_topics if t.level == "moderate"],
        key=lambda t: (_roi_key_pa(t), _exam_sort_boost(t.exam_relevance)),
    )
    part_a_strong = sorted(
        [t for t in part_a_topics if t.level == "strong"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.attempted_count),
    )

    part_b_weak = sorted(
        [t for t in part_b_topics if t.level == "weak"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.attempted_count),
    )
    part_b_unassessed = sorted(
        [t for t in part_b_topics if t.level == "unassessed"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.category),
    )
    part_b_moderate = sorted(
        [t for t in part_b_topics if t.level == "moderate"],
        key=lambda t: (t.attempted_count, _exam_sort_boost(t.exam_relevance)),
    )

    now = datetime.utcnow().isoformat() + "Z"
    tasks: List[StudyPlanTask] = []
    used_categories: set[str] = set(done_keys)

    def _add(
        title: str,
        track: str,
        exam: str,
        category: str,
        minutes: int,
        questions: int,
        action_type: str,
        is_diagnostic: bool,
        notes: str,
    ) -> None:
        nonlocal budget
        tasks.append(
            StudyPlanTask(
                id=str(uuid.uuid4()),
                profile_code=profile.profile_code,
                plan_date=plan_date,
                title=title,
                track=track,
                exam=exam,
                category=category,
                target_minutes=minutes,
                target_questions=questions,
                action_type=action_type,
                is_diagnostic=is_diagnostic,
                status="pending",
                source="auto",
                sort_order=start_sort_order + len(tasks),
                notes=notes,
                created_at=now,
                updated_at=now,
            )
        )
        budget -= minutes
        if category:
            used_categories.add(f"{track}:{category}")

    is_exam_day = strategy["phase"].endswith("Exam Day")
    is_exam_eve = strategy["phase"] == "Final Revision & Taper"

    if is_exam_day:
        if "custom:Exam Readiness" not in used_categories:
            _add(
                title=f"15-Min Light Visual & Formula Warm-Up before {closer_exam}",
                track="custom",
                exam=closer_exam,
                category="Exam Readiness",
                minutes=15,
                questions=0,
                action_type="custom",
                is_diagnostic=False,
                notes="Zero cramming — skim Saved bookmarks, verify negative-marking cutoffs & keep your hand loose.",
            )
        return tasks

    if is_exam_eve:
        if "part_a:Saved Questions" not in used_categories and budget >= 20:
            _add(
                title="Review Saved Mistakes & High-Yield Formulas",
                track="part_a",
                exam=closer_exam,
                category="Saved Questions",
                minutes=min(30, budget),
                questions=15,
                action_type="part_a_drill",
                is_diagnostic=False,
                notes="Open Saved tab and eliminate repeat mistakes without fatiguing yourself before tomorrow.",
            )
        if closer_exam == "NIFT" and budget >= 15 and "gk:Present-Context GK" not in used_categories:
            _add(
                title="Current GK (2026–27) Rapid Flash Scan",
                track="gk",
                exam="NIFT",
                category="Present-Context GK",
                minutes=min(20, budget),
                questions=10,
                action_type="current_gk",
                is_diagnostic=False,
                notes="Final memory refresh of GI tags, recent UNESCO sites, literary/design awards & Summits.",
            )
        first_sketch = (part_b_weak + part_b_unassessed + part_b_moderate + part_b_topics)[0] if part_b_topics else None
        if first_sketch and budget >= 20 and f"part_b:{first_sketch.category}" not in used_categories:
            _add(
                title=f"Confidence Sketch ({closer_exam}): Light Warmup ({first_sketch.category})",
                track="part_b",
                exam=closer_exam,
                category=first_sketch.category,
                minutes=min(25, budget),
                questions=1,
                action_type="part_b_sketch",
                is_diagnostic=False,
                notes="1 clean, relaxed sheet focusing on line confidence & 3 legible callout labels.",
            )
        return tasks

    # Check if Present-Context GK still has unpracticed items (high-yield GAT marks!)
    gk_clusters = present_gk.get("clusters") or []
    gk_remaining = max(0, int(present_gk.get("total_present_gk") or 0) - int(present_gk.get("practiced_count") or 0))
    least_gk_cluster = (
        sorted(gk_clusters, key=lambda c: (int(c.get("practiced") or 0), -int(c.get("total") or 0)))[0]["cluster"]
        if gk_clusters
        else "Crafts & GI Tags"
    )

    # 1. Highest-ROI Leak Fix FIRST during Final Sprint or whenever Weak topics exist with high marks lost
    first_weak = next((t for t in part_a_weak if f"part_a:{t.category}" not in used_categories), None)
    first_unassessed = next((t for t in part_a_unassessed if f"part_a:{t.category}" not in used_categories), None)

    is_high_yield_sprint = closer_days is not None and closer_days <= 14

    if is_high_yield_sprint and first_weak and budget >= 20:
        ex = _pick_exam_tag(first_weak.exam_relevance, target_exams, closer_exam)
        loss = marks_lost_by_cat.get(first_weak.category, 0.0)
        loss_note = f"-{loss} marks lost in CBT. " if loss > 0 else ""
        _add(
            title=f"Fix Score Leak (10 Qs): {first_weak.category}",
            track="part_a",
            exam=ex,
            category=first_weak.category,
            minutes=20,
            questions=10,
            action_type="part_a_drill",
            is_diagnostic=False,
            notes=f"{loss_note}Accuracy is {first_weak.accuracy:.0f}%. Aim for >= 80% and skip doubtful guesses to convert negative marks into net gain.",
        )

    # 2. Calibrate top ROI unassessed Part A topic (strictly 10 past Qs under 10m)
    if first_unassessed and budget >= 10 and f"part_a:{first_unassessed.category}" not in used_categories:
        ex = _pick_exam_tag(first_unassessed.exam_relevance, target_exams, closer_exam)
        _add(
            title=f"Calibrate (10 Qs • 10m): {first_unassessed.category}",
            track="part_a",
            exam=ex,
            category=first_unassessed.category,
            minutes=10,
            questions=10,
            action_type="part_a_drill",
            is_diagnostic=True,
            notes=f"Unassessed ({first_unassessed.attempted_count}/3 graded Qs). Solve 10 non-2027 past Qs under 10 mins to unlock full score diagnostics.",
        )

    # 3. Non-sprint Weak Part A remediation (if not already added above)
    if not is_high_yield_sprint:
        rem_weak = next((t for t in part_a_weak if f"part_a:{t.category}" not in used_categories), None)
        if rem_weak and budget >= 20:
            ex = _pick_exam_tag(rem_weak.exam_relevance, target_exams, closer_exam)
            loss = marks_lost_by_cat.get(rem_weak.category, 0.0)
            loss_note = f"-{loss} marks lost in CBT. " if loss > 0 else ""
            _add(
                title=f"Strengthen Weak Topic (10 Qs): {rem_weak.category}",
                track="part_a",
                exam=ex,
                category=rem_weak.category,
                minutes=20,
                questions=10,
                action_type="part_a_drill",
                is_diagnostic=False,
                notes=f"{loss_note}Accuracy is {rem_weak.accuracy:.0f}%. Aim for >= 80% carefully reading explanations.",
            )

    # 4. Present-Context GK (2026-27) fast-score sprint when NIFT GAT matters & items remain
    if (
        target_exams in ("nift", "both")
        and gk_remaining > 0
        and budget >= 15
        and "gk:Present-Context GK" not in used_categories
    ):
        _add(
            title=f"Current GK (2026–27): {least_gk_cluster} ({min(10, gk_remaining)} Qs)",
            track="gk",
            exam="NIFT",
            category="Present-Context GK",
            minutes=15,
            questions=min(10, gk_remaining),
            action_type="current_gk",
            is_diagnostic=False,
            notes=f"{gk_remaining}/{present_gk.get('total_present_gk', 30)} current-context GK items left. Fastest free-marks ROI in NIFT GAT.",
        )

    # 5. Primary Part B / CAT Sketch Task (always include sketching + photo upload!)
    sketch_pool = part_b_weak + part_b_unassessed + part_b_moderate + part_b_topics
    first_sketch = next((t for t in sketch_pool if f"part_b:{t.category}" not in used_categories), None)
    if first_sketch and budget >= 25:
        sketch_min = 30 if budget >= 45 else 25
        ex = _pick_exam_tag(first_sketch.exam_relevance, target_exams, closer_exam)
        medium_note = "HB pencil linework, proportions & tonal shading" if ex == "CEED" else "dry colours, dynamic layout & 3 callout notes"
        status_reason = (
            "flagged weak — re-practice on paper and upload photo"
            if first_sketch.level == "weak"
            else "unassessed skill — sketch 1 prompt & upload photo to log baseline"
            if first_sketch.level == "unassessed"
            else "steady skill build — complete 1 timed sheet & upload photo"
        )
        _add(
            title=f"Sketch ({ex}): {first_sketch.category} + Upload Photo",
            track="part_b",
            exam=ex,
            category=first_sketch.category,
            minutes=sketch_min,
            questions=1,
            action_type="part_b_sketch",
            is_diagnostic=(first_sketch.level == "unassessed"),
            notes=f"CAT/Part B mark maximizer: use {medium_note}. {first_sketch.category} is {status_reason}.",
        )

    # 6. If budget >= 55m remaining (2+ hr sessions), include another high-ROI Weak/Moderate/Calibrate Part A drill
    if budget >= 55:
        second_pa = next(
            (
                t
                for t in (part_a_weak + part_a_unassessed + part_a_moderate)
                if f"part_a:{t.category}" not in used_categories
            ),
            None,
        )
        if second_pa:
            ex = _pick_exam_tag(second_pa.exam_relevance, target_exams, closer_exam)
            is_diag = second_pa.level == "unassessed"
            _add(
                title=(
                    f"Calibrate (10 Qs • 10m): {second_pa.category}"
                    if is_diag
                    else f"Push Above 80% (10 Qs): {second_pa.category}"
                ),
                track="part_a",
                exam=ex,
                category=second_pa.category,
                minutes=10 if is_diag else 15,
                questions=10,
                action_type="part_a_drill",
                is_diagnostic=is_diag,
                notes=second_pa.note,
            )

    # 7. For 2.5h+ sessions, add a 1-Hr CBT Mock (closer exam) for full scoring stamina
    if budget >= 75 and "cbt:Full Mock" not in used_categories:
        _add(
            title=f"1-Hr {closer_exam} Part A Timed CBT Mock",
            track="cbt",
            exam=closer_exam,
            category="Full Mock",
            minutes=60,
            questions=40 if closer_exam == "NIFT" else 44,
            action_type="part_a_cbt",
            is_diagnostic=False,
            notes=f"Exam stamina simulation under real {closer_exam} negative-marking rules (+1/-0.25 NIFT or CEED NAT/MSQ/MCQ).",
        )

    # 8. Second distinct sketch task (contrasting exam when target_exams == 'both')
    second_sketch = next(
        (
            t
            for t in (part_b_weak + part_b_unassessed + part_b_moderate + part_b_topics)
            if f"part_b:{t.category}" not in used_categories
            and (
                target_exams != "both"
                or t.exam_relevance != (first_sketch.exam_relevance if first_sketch else "")
            )
        ),
        next(
            (t for t in sketch_pool if f"part_b:{t.category}" not in used_categories),
            None,
        ),
    )
    if second_sketch and budget >= 25:
        ex = _pick_exam_tag(
            second_sketch.exam_relevance,
            target_exams,
            "NIFT" if closer_exam == "CEED" else "CEED",
        )
        _add(
            title=f"Sketch ({ex}): {second_sketch.category} + Upload Photo",
            track="part_b",
            exam=ex,
            category=second_sketch.category,
            minutes=min(30, max(20, budget)),
            questions=1,
            action_type="part_b_sketch",
            is_diagnostic=(second_sketch.level == "unassessed"),
            notes=f"Cross-exam sheet practice ({second_sketch.category}). Draw on paper and attach to your Sketchbook.",
        )

    # 9. Fill remaining >= 10m with next unassessed calibration or moderate/strong accuracy lock
    extra_pa = next(
        (
            t
            for t in (part_a_weak + part_a_unassessed + part_a_moderate + part_a_strong)
            if f"part_a:{t.category}" not in used_categories
        ),
        None,
    )
    if extra_pa and budget >= (10 if extra_pa.level == "unassessed" else 15):
        ex = _pick_exam_tag(extra_pa.exam_relevance, target_exams, closer_exam)
        is_diag = extra_pa.level == "unassessed"
        _add(
            title=(
                f"Calibrate (10 Qs • 10m): {extra_pa.category}"
                if is_diag
                else f"Speed Drill (10 Qs): {extra_pa.category}"
            ),
            track="part_a",
            exam=ex,
            category=extra_pa.category,
            minutes=10 if is_diag else 15,
            questions=10,
            action_type="part_a_drill",
            is_diagnostic=is_diag,
            notes=extra_pa.note,
        )

    return tasks


_PART_A_SHORT: Dict[str, str] = {
    "Visualization & Spatial Ability": "Spatial 3D",
    "Observation, Patterns & Visual Counting": "Observation",
    "Analytical & Logical Reasoning": "Analytical",
    "Quantitative & Mathematical Ability": "Quant & Math",
    "Physics, Mechanics & Ergonomics": "Mechanics",
    "Materials, Manufacturing & Processes": "Materials",
    "Art, Design, Color & Typography": "Art & Type",
    "Language, Verbal & Comprehension": "Verbal & RC",
    "GK, Culture, Textiles & Current Affairs": "GK & Textiles",
    "Environment, Society & Design Thinking": "Design & UX",
}

_PART_B_SHORT: Dict[str, str] = {
    "Product sketch": "Product",
    "Drawing": "Drawing",
    "Creativity": "Creativity",
    "Problem identification": "Problem ID",
    "Logos, Symbols & Signs": "Logos & Signs",
    "Composition": "Composition",
    "Storyboard": "Storyboard",
    "Design aptitude": "Aptitude",
}


def compute_readiness_insights(
    profile: StudyPlanProfile,
    part_a_progress: Dict[str, Dict[str, Any]],
    part_a_attempts: List[Dict[str, Any]],
    part_b_attempts: List[PracticeAttemptRecord],
    weak_areas: List[WeakAreaRecord],
    today_iso: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute deep analytics + EvilCharts datasets + day-by-day competence roadmap until exam dates."""
    ref_day = date.fromisoformat(today_iso[:10]) if today_iso else date.today()
    readiness = compute_section_readiness(
        part_a_progress=part_a_progress,
        part_a_attempts=part_a_attempts,
        part_b_attempts=part_b_attempts,
        weak_areas=weak_areas,
        target_exams=profile.target_exams or "both",
        ceed_date=profile.ceed_date or "",
        nift_date=profile.nift_date or "",
        today_iso=ref_day.isoformat(),
    )

    summary: ReadinessSummary = readiness["summary"]
    part_a_topics: List[TopicReadinessItem] = readiness["part_a_topics"]
    part_b_topics: List[TopicReadinessItem] = readiness["part_b_topics"]
    marks_lost_by_cat: Dict[str, float] = readiness["marks_lost_by_cat"]
    present_gk: Dict[str, Any] = readiness["present_gk"]

    # Chart rows for Part A & Part B
    part_a_chart = []
    for t in part_a_topics:
        acc_val = round(t.accuracy, 1) if t.accuracy is not None else 0.0
        part_a_chart.append(
            {
                "category": t.category,
                "short_label": _PART_A_SHORT.get(t.category, t.category[:12]),
                "accuracy": acc_val,
                "target_accuracy": 75.0,
                "gap": round(max(0.0, 75.0 - acc_val), 1),
                "attempted": t.attempted_count,
                "correct": t.correct_count,
                "wrong": t.wrong_count,
                "marks_lost": marks_lost_by_cat.get(t.category, 0.0),
                "level": t.level,
                "exam_relevance": t.exam_relevance,
                "relevant_to_target": t.relevant_to_target,
                "note": t.note,
            }
        )

    part_b_chart = []
    for t in part_b_topics:
        if t.level == "strong":
            comp_pct = 90
        elif t.level == "moderate":
            comp_pct = 65
        elif t.level == "weak":
            comp_pct = 40
        else:
            comp_pct = 0
        part_b_chart.append(
            {
                "category": t.category,
                "short_label": _PART_B_SHORT.get(t.category, t.category[:12]),
                "sketches": t.attempted_count,
                "competence_pct": comp_pct,
                "level": t.level,
                "exam_relevance": t.exam_relevance,
                "relevant_to_target": t.relevant_to_target,
                "note": t.note,
            }
        )

    # Strong, Needs Work, Weak, Unassessed area cards (focused on relevant tracks first)
    all_areas = [
        {
            "track": t.track,
            "category": t.category,
            "exam_relevance": t.exam_relevance,
            "level": t.level,
            "attempted_count": t.attempted_count,
            "correct_count": t.correct_count,
            "wrong_count": t.wrong_count,
            "accuracy": t.accuracy,
            "marks_lost": marks_lost_by_cat.get(t.category, 0.0) if t.track == "part_a" else 0.0,
            "relevant_to_target": t.relevant_to_target,
            "note": t.note,
        }
        for t in (part_a_topics + part_b_topics)
        if t.relevant_to_target
    ]

    strong_areas = [a for a in all_areas if a["level"] == "strong"]
    needs_work_areas = [a for a in all_areas if a["level"] == "moderate"]
    weak_areas_list = sorted(
        [a for a in all_areas if a["level"] == "weak"],
        key=lambda x: (x["accuracy"] if x["accuracy"] is not None else 25.0, -x["marks_lost"]),
    )
    unassessed_areas = [a for a in all_areas if a["level"] == "unassessed"]

    level_distribution = [
        {"status": "strong", "label": "Strong Areas", "count": len(strong_areas), "fill": "#16a34a"},
        {"status": "moderate", "label": "Needs Work", "count": len(needs_work_areas), "fill": "#d97706"},
        {"status": "weak", "label": "Weak Areas", "count": len(weak_areas_list), "fill": "#df2924"},
        {"status": "unassessed", "label": "Uncalibrated", "count": len(unassessed_areas), "fill": "#64748b"},
    ]

    # Chronological unified reflection trajectory across ALL practice modes:
    # 1) Submitted CBT & Calibration sessions (part_a_attempts)
    # 2) Standalone Part A Topic Prep, 80s Sprints & Current GK answers grouped by day
    # 3) Completed Part B / CAT Mock Tests & Sketching sessions
    raw_trend: List[Dict[str, Any]] = []
    cbt_qids_for_trend: Set[str] = set()
    for att in part_a_attempts or []:
        for qr in att.get("question_results") or []:
            qid = str(qr.get("question_id") or "")
            if qid:
                cbt_qids_for_trend.add(qid)
        tot_q = max(1, int(att.get("total_questions") or 1))
        att_q = max(1, int(att.get("attempted_count") or 0))
        corr_q = int(att.get("correct_count") or 0)
        max_sc = max(1.0, float(att.get("max_score") or 1.0))
        sc = float(att.get("score") or 0.0)
        score_pct = round(max(0.0, min(100.0, (sc / max_sc) * 100.0)), 1)
        acc_pct = round((corr_q / att_q) * 100.0, 1) if att.get("attempted_count") else 0.0
        dt = str(att.get("created_at") or "")[:10]
        raw_trend.append(
            {
                "_sort": str(att.get("created_at") or ""),
                "label": f"{att.get('exam', 'CBT')} • {dt[5:]}" if dt else str(att.get("exam") or "CBT"),
                "date": dt,
                "paper_title": str(att.get("paper_title") or ""),
                "score_pct": score_pct,
                "accuracy_pct": acc_pct,
                "attempted_pct": round((int(att.get("attempted_count") or 0) / tot_q) * 100.0, 1),
                "exam": str(att.get("exam") or "PART_A"),
            }
        )

    daily_drills: Dict[str, Dict[str, int]] = {}
    for qid, item in (part_a_progress or {}).items():
        if qid in cbt_qids_for_trend:
            continue
        st = str(item.get("status") or "")
        if st not in ("correct", "wrong"):
            continue
        dt = str(item.get("updated_at") or "")[:10] or ref_day.isoformat()
        bucket = daily_drills.setdefault(dt, {"correct": 0, "total": 0})
        bucket["total"] += 1
        if st == "correct":
            bucket["correct"] += 1

    for dt, b in daily_drills.items():
        acc_pct = round((b["correct"] / max(1, b["total"])) * 100.0, 1)
        raw_trend.append(
            {
                "_sort": f"{dt}T12:00:00Z",
                "label": f"Drills ({b['total']}Q) • {dt[5:]}",
                "date": dt,
                "paper_title": f"Topic Drills & Current GK ({b['correct']}/{b['total']})",
                "score_pct": acc_pct,
                "accuracy_pct": acc_pct,
                "attempted_pct": 100.0,
                "exam": "DRILL",
            }
        )

    pb_diff_pct = {"Easy": 90.0, "Medium": 76.0, "Hard": 58.0, "Very Hard": 44.0}
    pb_grouped: Dict[str, List[PracticeAttemptRecord]] = {}
    for pb_att in part_b_attempts:
        if pb_att.status != "completed":
            continue
        dt = str(pb_att.attempted_at or "")[:10] or ref_day.isoformat()
        grp_key = f"paper:{pb_att.exam_paper_id}" if pb_att.exam_paper_id else f"day:{dt}"
        pb_grouped.setdefault(grp_key, []).append(pb_att)

    for grp_key, rows in pb_grouped.items():
        dt = str(rows[0].attempted_at or "")[:10] or ref_day.isoformat()
        avg_sc = round(
            sum(pb_diff_pct.get(r.self_difficulty, 72.0) for r in rows) / max(1, len(rows)), 1
        )
        is_mock = grp_key.startswith("paper:")
        tag = f"CAT Mock ({len(rows)}Q)" if is_mock else f"Sketch ({len(rows)}Q)"
        raw_trend.append(
            {
                "_sort": max(str(r.attempted_at or "") for r in rows),
                "label": f"{tag} • {dt[5:]}",
                "date": dt,
                "paper_title": rows[0].question_title,
                "score_pct": avg_sc,
                "accuracy_pct": avg_sc,
                "attempted_pct": 100.0,
                "exam": "CAT" if is_mock else "SKETCH",
            }
        )

    attempt_trend = [
        {k: v for k, v in row.items() if k != "_sort"}
        for row in sorted(raw_trend, key=lambda r: r["_sort"])[-14:]
    ]

    # Overall competence score & tier
    total_pa_graded = sum(t.attempted_count for t in part_a_topics)
    total_pa_correct = sum(t.correct_count for t in part_a_topics)
    overall_pa_acc = round((total_pa_correct / total_pa_graded) * 100.0, 1) if total_pa_graded > 0 else 0.0
    total_pb_sketches = sum(t.attempted_count for t in part_b_topics)

    rel_pa = [t for t in part_a_topics if t.relevant_to_target]
    rel_pb = [t for t in part_b_topics if t.relevant_to_target]
    pa_readiness_avg = (
        sum((t.accuracy if t.accuracy is not None else 0.0) for t in rel_pa) / max(1, len(rel_pa))
    )
    pb_readiness_avg = (
        sum(
            (90.0 if t.level == "strong" else 65.0 if t.level == "moderate" else 40.0 if t.level == "weak" else 0.0)
            for t in rel_pb
        )
        / max(1, len(rel_pb))
    )
    gk_pct = (present_gk["practiced_count"] / max(1, present_gk["total_present_gk"])) * 100.0
    overall_competence_score = round(pa_readiness_avg * 0.55 + pb_readiness_avg * 0.30 + gk_pct * 0.15, 1)

    if len(unassessed_areas) >= max(4, len(all_areas) // 2):
        competence_tier = "Needs Calibration"
    elif overall_competence_score >= 75.0 and len(weak_areas_list) == 0:
        competence_tier = "Exam-Ready"
    elif overall_competence_score >= 55.0:
        competence_tier = "Competitive"
    else:
        competence_tier = "Building Momentum"

    # Determine horizon up to latest upcoming exam (capped 3..21 days)
    days_nift = _days_until(profile.nift_date or "", ref_day)
    days_ceed = _days_until(profile.ceed_date or "", ref_day)
    target_ex = (profile.target_exams or "both").lower()

    candidate_days: List[int] = []
    if target_ex in ("nift", "both") and days_nift is not None and days_nift >= 0:
        candidate_days.append(days_nift)
    if target_ex in ("ceed", "both") and days_ceed is not None and days_ceed >= 0:
        candidate_days.append(days_ceed)
    horizon_days = max(candidate_days) + 1 if candidate_days else 10
    horizon_days = max(5, min(21, horizon_days))

    closer_exam = "NIFT" if (
        target_ex == "nift" or (target_ex == "both" and days_nift is not None and days_nift >= 0 and (days_ceed is None or days_ceed < 0 or days_nift <= days_ceed))
    ) else "CEED"

    # Build Executive Insights (clear, quantitative diagnoses)
    executive_insights: List[Dict[str, str]] = []
    if weak_areas_list:
        top_weak = weak_areas_list[0]
        acc_str = f"{top_weak['accuracy']:.0f}% accuracy" if top_weak["accuracy"] is not None else "flagged weak"
        executive_insights.append(
            {
                "severity": "critical",
                "title": f"Top Priority Fix: {top_weak['category']}",
                "detail": f"Currently {acc_str}" + (f" with -{top_weak['marks_lost']} marks lost in CBT." if top_weak["marks_lost"] > 0 else ".") + " Run two 10-question targeted remediation sets in the next 48 hours.",
            }
        )
    if unassessed_areas:
        names = ", ".join(u["category"] for u in unassessed_areas[:3])
        extra = f" (+{len(unassessed_areas) - 3} more)" if len(unassessed_areas) > 3 else ""
        executive_insights.append(
            {
                "severity": "warning",
                "title": f"{len(unassessed_areas)} Uncalibrated Area{'s' if len(unassessed_areas) != 1 else ''}",
                "detail": f"Complete 10-min calibration checks on {names}{extra} first so the daily roadmap doesn't leave hidden exam blind spots.",
            }
        )
    if present_gk["practiced_count"] < present_gk["total_present_gk"]:
        rem_gk = present_gk["total_present_gk"] - present_gk["practiced_count"]
        executive_insights.append(
            {
                "severity": "info",
                "title": f"Present-Context GK Gap ({rem_gk} / {present_gk['total_present_gk']} Left)",
                "detail": "NIFT GAT tests GI-tagged weaves, recent UNESCO sites, Booker/Magsaysay/Jnanpith awards & sports milestones. Dedicate 15 mins/day in the new Current GK (2026–27) section.",
            }
        )
    if total_pb_sketches < 4:
        executive_insights.append(
            {
                "severity": "warning",
                "title": "Sketch Volume Needs Daily Output",
                "detail": f"You have {total_pb_sketches} logged sketch(es). Aim for at least 1 timed 30-min sheet + photo upload every day to lock Part B speed & callouts.",
            }
        )
    elif strong_areas:
        executive_insights.append(
            {
                "severity": "positive",
                "title": f"Strength Leverage: {strong_areas[0]['category']}",
                "detail": "Keep your strong topics warm with light 10-min timed speed drills rather than spending core study hours on them.",
            }
        )

    # Intelligent Day-by-Day Roadmap Until Exam Date
    budget_mins = max(45, int(round((profile.daily_hours or 3.0) * 60)))
    pa_cal_queue = [a["category"] for a in unassessed_areas if a["track"] == "part_a"]
    pa_weak_queue = [a["category"] for a in weak_areas_list if a["track"] == "part_a"]
    pa_mod_queue = [a["category"] for a in needs_work_areas if a["track"] == "part_a"]
    pa_strong_queue = [a["category"] for a in strong_areas if a["track"] == "part_a"]
    pb_queue = (
        [a["category"] for a in weak_areas_list if a["track"] == "part_b"]
        + [a["category"] for a in unassessed_areas if a["track"] == "part_b"]
        + [a["category"] for a in needs_work_areas if a["track"] == "part_b"]
        + [a["category"] for a in strong_areas if a["track"] == "part_b"]
    ) or ["Product sketch", "Drawing", "Composition", "Creativity"]
    gk_clusters = [c["cluster"] for c in present_gk["clusters"]] or ["Crafts & GI Tags", "Awards & Culture"]

    roadmap: List[Dict[str, Any]] = []
    strategy_today = compute_today_score_strategy(profile, readiness)
    cal_cursor = 0
    weak_cursor = 0
    mod_cursor = 0
    pb_cursor = 0
    gk_cursor = 0

    for d_idx in range(horizon_days):
        cur_day = ref_day + timedelta(days=d_idx)
        d_nift = (date.fromisoformat(profile.nift_date[:10]) - cur_day).days if profile.nift_date else None
        d_ceed = (date.fromisoformat(profile.ceed_date[:10]) - cur_day).days if profile.ceed_date else None

        active_exam = closer_exam
        if target_ex == "both":
            if d_nift is not None and d_nift < 0 and d_ceed is not None and d_ceed >= 0:
                active_exam = "CEED"
            elif d_nift is not None and d_nift >= 0 and (d_ceed is None or d_nift <= d_ceed):
                active_exam = "NIFT"

        is_nift_day = d_nift == 0 and target_ex in ("nift", "both")
        is_ceed_day = d_ceed == 0 and target_ex in ("ceed", "both")
        is_nift_eve = d_nift == 1 and target_ex in ("nift", "both")
        is_ceed_eve = d_ceed == 1 and target_ex in ("ceed", "both")

        blocks: List[Dict[str, Any]] = []
        rem = budget_mins

        if d_idx == 0:
            today_tasks = generate_daily_tasks(profile, readiness, cur_day.isoformat())
            phase = strategy_today["phase"]
            headline = strategy_today["headline"]
            goal = f"GAT: {strategy_today['gat_focus']} | CAT: {strategy_today['cat_focus']}"
            for t in today_tasks:
                blocks.append(
                    {
                        "track": t.track,
                        "exam": t.exam,
                        "category": t.category or t.title,
                        "title": t.title,
                        "minutes": t.target_minutes,
                        "action_hint": t.notes,
                    }
                )
                if t.track == "part_a" and t.is_diagnostic:
                    cal_cursor += 1
                elif t.track == "part_a":
                    weak_cursor += 1
                elif t.track == "part_b":
                    pb_cursor += 1
                elif t.track == "gk":
                    gk_cursor += 1
        elif is_nift_day or is_ceed_day:
            ex_name = "NIFT" if is_nift_day else "CEED"
            phase = f"{ex_name} Exam Day"
            headline = f"Execute Calmly: {ex_name} Test Day"
            goal = "Zero cramming — trust your calibrated pacing & skip negative-mark traps cleanly."
            blocks.append(
                {
                    "track": "custom",
                    "exam": ex_name,
                    "category": "Exam Readiness",
                    "title": f"10-Min Light Visual & Formula Warm-Up before {ex_name}",
                    "minutes": 15,
                    "action_hint": "Skim saved bookmarks only; keep hands loose & check negative-marking rules.",
                }
            )
        elif is_nift_eve or is_ceed_eve:
            ex_name = "NIFT" if is_nift_eve else "CEED"
            phase = "Final Revision & Taper"
            headline = f"{ex_name} Exam Eve — Saved Mistakes & Light Polish"
            goal = f"Lock confidence for {ex_name}: zero heavy mocks, sleep on time."
            blocks.append(
                {
                    "track": "part_a",
                    "exam": ex_name,
                    "category": "Saved Questions",
                    "title": "Review Saved Wrong Questions & Key Formulas",
                    "minutes": min(30, rem),
                    "action_hint": "Open Saved tab -> verify patterns behind your past mistakes.",
                }
            )
            rem = max(0, rem - 30)
            if ex_name == "NIFT" and rem >= 15:
                blocks.append(
                    {
                        "track": "gk",
                        "exam": "NIFT",
                        "category": "GK, Culture, Textiles & Current Affairs",
                        "title": "Rapid Present-Context GK Flash Scan (2025–26 Highlights)",
                        "minutes": 20,
                        "action_hint": "Quick scan of GI tags, UNESCO sites & major awards.",
                    }
                )
            elif rem >= 25:
                blocks.append(
                    {
                        "track": "part_b",
                        "exam": ex_name,
                        "category": pb_queue[0],
                        "title": f"Confidence Sketch ({ex_name}): Light Linework Warmup",
                        "minutes": 25,
                        "action_hint": "1 relaxed neat sheet, clean callouts — finish early & rest.",
                    }
                )
        else:
            # Normal prep day: prioritize Calibrate -> Weak Fix -> GK/Moderate -> Mock/Sketch
            if cal_cursor < len(pa_cal_queue) and rem >= 10:
                cat = pa_cal_queue[cal_cursor]
                cal_cursor += 1
                phase = "Calibrate & Baseline"
                blocks.append(
                    {
                        "track": "part_a",
                        "exam": active_exam,
                        "category": cat,
                        "title": f"10m Diagnostic Calibration: {cat}",
                        "minutes": 10,
                        "action_hint": "10 authentic past Qs under 10 mins to map your baseline.",
                    }
                )
                rem -= 10
            elif weak_cursor < len(pa_weak_queue) and rem >= 25:
                cat = pa_weak_queue[weak_cursor % len(pa_weak_queue)]
                weak_cursor += 1
                phase = "Weak-Area Remediation"
                blocks.append(
                    {
                        "track": "part_a",
                        "exam": active_exam,
                        "category": cat,
                        "title": f"Targeted Remediation (20 Qs): {cat}",
                        "minutes": 25,
                        "action_hint": "Solve untimed/80s drill reading every explanation to clear misconceptions.",
                    }
                )
                rem -= 25
            else:
                phase = "Competence & Speed"

            # Second slot: Current GK focus (especially strong before NIFT) or Weak/Moderate second drill
            if rem >= 20:
                if (active_exam == "NIFT" or d_idx % 2 == 0) and present_gk["practiced_count"] < present_gk["total_present_gk"]:
                    cl = gk_clusters[gk_cursor % len(gk_clusters)]
                    gk_cursor += 1
                    blocks.append(
                        {
                            "track": "gk",
                            "exam": "NIFT",
                            "category": "GK, Culture, Textiles & Current Affairs",
                            "title": f"Current GK (2026–27): {cl}",
                            "minutes": 20,
                            "action_hint": f"Master {cl} updates modeled on recurring NIFT/CEED GK patterns.",
                        }
                    )
                    rem -= 20
                elif pa_mod_queue or pa_weak_queue:
                    pool = pa_weak_queue if pa_weak_queue else (pa_mod_queue or pa_strong_queue or list(PART_A_CATEGORIES))
                    cat = pool[mod_cursor % len(pool)]
                    mod_cursor += 1
                    blocks.append(
                        {
                            "track": "part_a",
                            "exam": active_exam,
                            "category": cat,
                            "title": f"80s Speed Drill: {cat}",
                            "minutes": 20,
                            "action_hint": "Target >= 75% accuracy under strict 80s-per-question pacing.",
                        }
                    )
                    rem -= 20

            # Third slot: Timed CBT Mock every 2nd day or when budget allows >= 60m
            if rem >= 60 and d_idx % 2 == 1:
                blocks.append(
                    {
                        "track": "cbt",
                        "exam": active_exam,
                        "category": "Full Mock",
                        "title": f"1-Hr {active_exam} Part A Timed CBT Simulation",
                        "minutes": 60,
                        "action_hint": "Track negative marks & time spent per section.",
                    }
                )
                rem -= 60

            # Fourth slot: Daily Part B / CAT Sketching sheet
            if rem >= 25:
                sk_cat = pb_queue[pb_cursor % len(pb_queue)]
                pb_cursor += 1
                s_min = min(45, max(25, rem if rem < 50 else 35))
                blocks.append(
                    {
                        "track": "part_b",
                        "exam": active_exam,
                        "category": sk_cat,
                        "title": f"Timed Sketch ({active_exam}): {sk_cat} + Photo Upload",
                        "minutes": s_min,
                        "action_hint": "Focus on proportions, perspective lineweight & clear 3-callout annotations.",
                    }
                )
                rem -= s_min

            # Fifth slot: utilize remaining study hours cleanly with 1-Hr Mock / Extra Calibration / Second Sketch
            if rem >= 60 and not any(b["track"] == "cbt" for b in blocks):
                blocks.append(
                    {
                        "track": "cbt",
                        "exam": active_exam,
                        "category": "Full Mock",
                        "title": f"1-Hr {active_exam} Timed Mock Simulation",
                        "minutes": 60,
                        "action_hint": "Build speed under full exam conditions and track section timing.",
                    }
                )
                rem -= 60
            elif cal_cursor < len(pa_cal_queue) and rem >= 25:
                extra_cal = pa_cal_queue[cal_cursor]
                cal_cursor += 1
                blocks.append(
                    {
                        "track": "part_a",
                        "exam": active_exam,
                        "category": extra_cal,
                        "title": f"10m Diagnostic Calibration: {extra_cal}",
                        "minutes": 10,
                        "action_hint": "Uncover another baseline topic so your readiness radar fills out fast.",
                    }
                )
                rem -= 10

            if rem >= 20:
                top_cat = (pa_weak_queue + pa_mod_queue + pa_strong_queue or list(PART_A_CATEGORIES))[
                    (weak_cursor + mod_cursor) % max(1, len(pa_weak_queue + pa_mod_queue + pa_strong_queue) or 1)
                ]
                blocks.append(
                    {
                        "track": "part_a",
                        "exam": active_exam,
                        "category": top_cat,
                        "title": f"Accuracy Lock Set (10 Qs): {top_cat}",
                        "minutes": min(25, rem),
                        "action_hint": "Review flagged errors and push category mastery above 75%.",
                    }
                )

            headline = (
                f"Focus: {', '.join(b['category'] for b in blocks[:2])}"
                if blocks
                else f"Balanced {active_exam} Prep"
            )
            goal = f"Complete {len(blocks)} focused blocks ({sum(b['minutes'] for b in blocks)}m) toward 75%+ Part A competence."

        roadmap.append(
            {
                "date_iso": cur_day.isoformat(),
                "day_label": "Today" if d_idx == 0 else ("Tomorrow" if d_idx == 1 else cur_day.strftime("%a, %d %b")),
                "days_to_nift": d_nift,
                "days_to_ceed": d_ceed,
                "active_exam": active_exam,
                "phase": phase,
                "headline": headline,
                "competence_goal": goal,
                "allocated_minutes": sum(b["minutes"] for b in blocks),
                "blocks": blocks,
            }
        )

    return {
        "overview": {
            "overall_competence_score": overall_competence_score,
            "competence_tier": competence_tier,
            "gat_readiness_pct": round(pa_readiness_avg, 1),
            "cat_readiness_pct": round(pb_readiness_avg, 1),
            "part_a_calibrated_count": sum(1 for t in rel_pa if t.level != "unassessed"),
            "part_a_total_count": len(rel_pa),
            "part_b_calibrated_count": sum(1 for t in rel_pb if t.level != "unassessed"),
            "part_b_total_count": len(rel_pb),
            "strong_count": len(strong_areas),
            "needs_work_count": len(needs_work_areas),
            "weak_count": len(weak_areas_list),
            "unassessed_count": len(unassessed_areas),
            "days_to_nift": days_nift,
            "days_to_ceed": days_ceed,
            "target_exams": profile.target_exams or "both",
            "daily_hours": profile.daily_hours or 3.0,
            "total_part_a_graded": total_pa_graded,
            "overall_part_a_accuracy": overall_pa_acc,
            "total_part_b_sketches": total_pb_sketches,
            "present_gk_practiced": present_gk["practiced_count"],
            "present_gk_total": present_gk["total_present_gk"],
        },
        "executive_insights": executive_insights,
        "strong_areas": strong_areas,
        "needs_work_areas": needs_work_areas,
        "weak_areas": weak_areas_list,
        "unassessed_areas": unassessed_areas,
        "part_a_chart": part_a_chart,
        "part_b_chart": part_b_chart,
        "level_distribution": level_distribution,
        "attempt_trend": attempt_trend,
        "daily_roadmap": roadmap,
    }
