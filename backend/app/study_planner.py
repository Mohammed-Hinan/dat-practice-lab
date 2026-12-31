"""Adaptive CEED + NIFT daily study planner & per-topic readiness engine."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional
import uuid

from .part_a_store import PART_A_CATEGORIES, build_present_gk_overview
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

    # Aggregate marks lost per Part A category across past CBT attempts
    marks_lost_by_cat: Dict[str, float] = {cat: 0.0 for cat in PART_A_CATEGORIES}
    for att in part_a_attempts or []:
        tb = att.get("topic_breakdown") or {}
        for cat, st in tb.items():
            if cat in marks_lost_by_cat:
                marks_lost_by_cat[cat] = round(marks_lost_by_cat[cat] + float(st.get("marks_lost") or 0.0), 2)

    present_gk = build_present_gk_overview(part_a_progress)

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

    # Chronological CBT + Mock trend
    attempt_trend = []
    for att in sorted(part_a_attempts or [], key=lambda x: str(x.get("created_at") or ""))[-12:]:
        tot_q = max(1, int(att.get("total_questions") or 1))
        att_q = max(1, int(att.get("attempted_count") or 0))
        corr_q = int(att.get("correct_count") or 0)
        max_sc = max(1.0, float(att.get("max_score") or 1.0))
        sc = float(att.get("score") or 0.0)
        score_pct = round(max(0.0, min(100.0, (sc / max_sc) * 100.0)), 1)
        acc_pct = round((corr_q / att_q) * 100.0, 1) if att.get("attempted_count") else 0.0
        dt = str(att.get("created_at") or "")[:10]
        attempt_trend.append(
            {
                "label": f"{att.get('exam', 'Part A')} • {dt[5:]}" if dt else str(att.get("exam") or "Mock"),
                "date": dt,
                "paper_title": str(att.get("paper_title") or ""),
                "score_pct": score_pct,
                "accuracy_pct": acc_pct,
                "attempted_pct": round((int(att.get("attempted_count") or 0) / tot_q) * 100.0, 1),
                "exam": str(att.get("exam") or "PART_A"),
            }
        )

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

        if is_nift_day or is_ceed_day:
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
