"""Adaptive CEED + NIFT daily study planner & per-topic readiness engine."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional
import uuid

from .part_a_store import PART_A_CATEGORIES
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

    # Merge Part A progress map + any extra graded answers inside part_a_attempts
    merged_q: Dict[str, Dict[str, str]] = {}
    for qid, item in (part_a_progress or {}).items():
        merged_q[qid] = {
            "category": str(item.get("category") or ""),
            "status": str(item.get("status") or ""),
        }
    for att in part_a_attempts or []:
        for qr in att.get("question_results") or []:
            qid = str(qr.get("question_id") or "")
            st = str(qr.get("status") or "")
            if qid and st in ("correct", "wrong") and qid not in merged_q:
                merged_q[qid] = {
                    "category": str(qr.get("category") or ""),
                    "status": st,
                }

    part_a_stats: Dict[str, Dict[str, int]] = {
        cat: {"correct": 0, "wrong": 0, "revealed": 0} for cat in PART_A_CATEGORIES
    }
    for item in merged_q.values():
        cat = item.get("category", "")
        st = item.get("status", "")
        if cat in part_a_stats:
            if st == "correct":
                part_a_stats[cat]["correct"] += 1
            elif st == "wrong":
                part_a_stats[cat]["wrong"] += 1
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
    }


def generate_daily_tasks(
    profile: StudyPlanProfile,
    readiness: Dict[str, Any],
    plan_date: str,
    existing_reserved_minutes: int = 0,
    start_sort_order: int = 0,
) -> List[StudyPlanTask]:
    """Build a balanced, editable daily study checklist fitted to user hours & weak/unassessed topics."""
    target_exams = profile.target_exams or "both"
    summary: ReadinessSummary = readiness["summary"]
    days_ceed = summary.days_to_ceed
    days_nift = summary.days_to_nift

    # Decide which exam is closer / primary when target is "both"
    if target_exams == "ceed":
        closer_exam = "CEED"
    elif target_exams == "nift":
        closer_exam = "NIFT"
    else:
        if days_ceed is not None and days_nift is not None:
            if days_ceed >= 0 and (days_nift < 0 or days_ceed <= days_nift):
                closer_exam = "CEED"
            else:
                closer_exam = "NIFT"
        elif days_ceed is not None and days_ceed >= 0:
            closer_exam = "CEED"
        elif days_nift is not None and days_nift >= 0:
            closer_exam = "NIFT"
        else:
            closer_exam = "CEED"

    total_budget = max(30, int(round(profile.daily_hours * 60)))
    budget = max(25, total_budget - max(0, existing_reserved_minutes))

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

    part_a_unassessed = sorted(
        [t for t in part_a_topics if t.level == "unassessed"],
        key=lambda t: (_exam_sort_boost(t.exam_relevance), t.attempted_count),
    )
    part_a_weak = sorted(
        [t for t in part_a_topics if t.level == "weak"],
        key=lambda t: (t.accuracy if t.accuracy is not None else 0.0, _exam_sort_boost(t.exam_relevance)),
    )
    part_a_moderate = sorted(
        [t for t in part_a_topics if t.level == "moderate"],
        key=lambda t: (t.accuracy if t.accuracy is not None else 60.0, _exam_sort_boost(t.exam_relevance)),
    )
    part_a_strong = [t for t in part_a_topics if t.level == "strong"]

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
    used_categories: set[str] = set()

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

    # 1. Calibrate unassessed Part A topic (strictly 10 past Qs under 10m)
    if part_a_unassessed and budget >= 10:
        pick = part_a_unassessed[0]
        ex = _pick_exam_tag(pick.exam_relevance, target_exams, closer_exam)
        _add(
            title=f"Calibrate (10 Qs • 10m): {pick.category}",
            track="part_a",
            exam=ex,
            category=pick.category,
            minutes=10,
            questions=10,
            action_type="part_a_drill",
            is_diagnostic=True,
            notes=f"Unassessed ({pick.attempted_count}/3 graded Qs). Solve 10 non-2027 past-paper Qs under 10 mins for full calibration analysis.",
        )

    # 2. Weak Part A remediation drill (10 Qs)
    if part_a_weak and budget >= 20:
        pick = part_a_weak[0]
        ex = _pick_exam_tag(pick.exam_relevance, target_exams, closer_exam)
        _add(
            title=f"Strengthen Weak Topic (10 Qs): {pick.category}",
            track="part_a",
            exam=ex,
            category=pick.category,
            minutes=20,
            questions=10,
            action_type="part_a_drill",
            is_diagnostic=False,
            notes=f"Prioritized because accuracy is {pick.accuracy:.0f}%. Aim for >= 75% carefully reading explanations.",
        )

    # 3. Primary Part B / CAT Sketch Task (always include sketching + photo upload!)
    sketch_pool = part_b_weak + part_b_unassessed + part_b_moderate + part_b_topics
    first_sketch = sketch_pool[0] if sketch_pool else None
    if first_sketch and budget >= 25:
        sketch_min = 30 if budget >= 45 else 25
        ex = _pick_exam_tag(first_sketch.exam_relevance, target_exams, closer_exam)
        medium_note = "HB pencil linework & tonal shading" if ex == "CEED" else "dry colours & clear callout notes"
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
            notes=f"Use {medium_note}. {first_sketch.category} is {status_reason}.",
        )

    # 4. If budget >= 60m remaining (2+ hr sessions), include a second Part A calibration/drill
    if budget >= 60:
        second_pa = next(
            (
                t
                for t in (part_a_weak[1:] + part_a_unassessed[1:] + part_a_moderate)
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
                    else f"Topic Drill (10 Qs): {second_pa.category}"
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

    # 5. For 2.5h+ budgets, add a 1-Hr CBT Mock (closer exam) or Part B Mini-Mock
    if budget >= 75:
        _add(
            title=f"1-Hr {closer_exam} Part A Timed CBT Mock",
            track="cbt",
            exam=closer_exam,
            category="Full Mock",
            minutes=60,
            questions=40 if closer_exam == "NIFT" else 44,
            action_type="part_a_cbt",
            is_diagnostic=False,
            notes=f"Exam stamina simulation under real {closer_exam} marking & timer pressure.",
        )

    # 6. Second distinct sketch task (contrasting exam when target_exams == 'both')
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
            notes=f"Balanced cross-exam sheet practice ({second_sketch.category}). Draw on paper and attach to your Sketchbook.",
        )

    # 7. Fill remaining >= 15m with third unassessed calibration or strong speed review
    extra_pa = next(
        (
            t
            for t in (part_a_unassessed + part_a_moderate + part_a_strong)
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
