"""Part A (CEED Part A & NIFT GAT) Question Bank, Curated CBT Papers, and Study Prep Notes."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "part_a_questions.json"
VISUAL_PAPERS_PATH = Path(__file__).resolve().parents[1] / "data" / "ceed_visual_papers.json"
UCEED_PAPERS_PATH = Path(__file__).resolve().parents[1] / "data" / "uceed_visual_papers.json"
SEED_GEN_PATH = Path(__file__).resolve().parents[1] / "data" / "part_a_generated_seed.json"
NIFT_FULL_PAPERS_PATH = Path(__file__).resolve().parents[1] / "data" / "nift_full_papers.json"
PRESENT_GK_PATH = Path(__file__).resolve().parents[1] / "data" / "present_context_gk.json"

PART_A_CATEGORIES: List[str] = [
    "Visualization & Spatial Ability",
    "Observation, Patterns & Visual Counting",
    "Analytical & Logical Reasoning",
    "Quantitative & Mathematical Ability",
    "Physics, Mechanics & Ergonomics",
    "Materials, Manufacturing & Processes",
    "Art, Design, Color & Typography",
    "Language, Verbal & Comprehension",
    "GK, Culture, Textiles & Current Affairs",
    "Environment, Society & Design Thinking",
]


def load_part_a_questions() -> List[Dict[str, Any]]:
    if not DATA_PATH.exists():
        return []
    with open(DATA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def load_ceed_visual_papers() -> List[Dict[str, Any]]:
    if not VISUAL_PAPERS_PATH.exists():
        return []
    with open(VISUAL_PAPERS_PATH, "r", encoding="utf-8") as f:
        papers = json.load(f)
    for p in papers:
        p.setdefault("has_diagrams", True)
        if "total_marks" not in p:
            p["total_marks"] = sum(q["marks"] for q in p.get("questions", []))
    return papers


def load_uceed_visual_papers() -> List[Dict[str, Any]]:
    if not UCEED_PAPERS_PATH.exists():
        return []
    with open(UCEED_PAPERS_PATH, "r", encoding="utf-8") as f:
        papers = json.load(f)
    for p in papers:
        p.setdefault("has_diagrams", True)
        if "total_marks" not in p:
            p["total_marks"] = sum(q["marks"] for q in p.get("questions", []))
    return papers


def load_nift_full_papers() -> List[Dict[str, Any]]:
    if not NIFT_FULL_PAPERS_PATH.exists():
        return []
    with open(NIFT_FULL_PAPERS_PATH, "r", encoding="utf-8") as f:
        papers = json.load(f)
    return papers if isinstance(papers, list) else []


def load_part_a_generated_seed() -> List[Dict[str, Any]]:
    if not SEED_GEN_PATH.exists():
        return []
    with open(SEED_GEN_PATH, "r", encoding="utf-8") as f:
        items = json.load(f)
    for item in items:
        item.setdefault("is_ai_generated", True)
    return items


def load_present_context_gk() -> List[Dict[str, Any]]:
    if not PRESENT_GK_PATH.exists():
        return []
    with open(PRESENT_GK_PATH, "r", encoding="utf-8") as f:
        items = json.load(f)
    for item in items:
        item.setdefault("is_present_context", True)
    return items


def filter_part_a_questions(
    exam: Optional[str] = None,
    section: Optional[str] = None,
    question_type: Optional[str] = None,
    year: Optional[int] = None,
    category: Optional[str] = None,
    include_visual: bool = True,
    authentic_only: bool = False,
    generated_questions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    qs: List[Dict[str, Any]] = []
    if not authentic_only:
        if generated_questions:
            qs.extend(generated_questions)
        qs.extend(load_present_context_gk())
        qs.extend(load_part_a_generated_seed())
    if include_visual:
        for paper in load_ceed_visual_papers():
            qs.extend(paper.get("questions", []))
        for paper in load_uceed_visual_papers():
            qs.extend(paper.get("questions", []))
    for paper in load_nift_full_papers():
        qs.extend(paper.get("questions", []))
    qs.extend(load_part_a_questions())

    if authentic_only:
        qs = [
            q
            for q in qs
            if not q.get("is_ai_generated")
            and (q.get("year") is None or int(q.get("year") or 0) < 2027)
            and not str(q.get("id") or "").startswith(("pred-", "parta-ai-"))
        ]

    if exam and exam.upper() != "ALL":
        qs = [q for q in qs if q["exam"].upper() == exam.upper()]
    if category and category.lower() != "all":
        qs = [q for q in qs if (q.get("category") or "").lower() == category.lower()]
    if section and section.lower() != "all":
        qs = [q for q in qs if q["section"].lower() == section.lower()]
    if question_type and question_type.upper() != "ALL":
        qs = [q for q in qs if q["question_type"].upper() == question_type.upper()]
    if year:
        qs = [q for q in qs if q.get("year") == year]
    return qs


def build_part_a_category_summary(
    generated_questions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Aggregate counts across all Part A questions (generated + visual + text) by canonical category."""
    all_qs = filter_part_a_questions(include_visual=True, generated_questions=generated_questions)
    buckets: Dict[str, Dict[str, Any]] = {
        cat: {
            "category": cat,
            "total": 0,
            "ceed": 0,
            "uceed": 0,
            "nift": 0,
            "with_diagrams": 0,
            "ai_generated": 0,
            "nat": 0,
            "msq": 0,
            "mcq": 0,
            "subtopics": [],
        }
        for cat in PART_A_CATEGORIES
    }
    subtopic_sets: Dict[str, set] = {cat: set() for cat in PART_A_CATEGORIES}

    for q in all_qs:
        cat = q.get("category") or "Analytical & Logical Reasoning"
        if cat not in buckets:
            buckets[cat] = {
                "category": cat,
                "total": 0,
                "ceed": 0,
                "uceed": 0,
                "nift": 0,
                "with_diagrams": 0,
                "ai_generated": 0,
                "nat": 0,
                "msq": 0,
                "mcq": 0,
                "subtopics": [],
            }
            subtopic_sets[cat] = set()
        b = buckets[cat]
        b["total"] += 1
        if q.get("exam") == "CEED":
            b["ceed"] += 1
        elif q.get("exam") == "UCEED":
            b["uceed"] += 1
        elif q.get("exam") == "NIFT":
            b["nift"] += 1
        if q.get("image_url"):
            b["with_diagrams"] += 1
        if q.get("is_ai_generated"):
            b["ai_generated"] += 1
        qt = (q.get("question_type") or "").upper()
        if qt == "NAT":
            b["nat"] += 1
        elif qt == "MSQ":
            b["msq"] += 1
        elif qt == "MCQ":
            b["mcq"] += 1
        st = (q.get("subtopic") or "").strip()
        if st:
            subtopic_sets[cat].add(st)

    result: List[Dict[str, Any]] = []
    for cat in PART_A_CATEGORIES:
        b = buckets[cat]
        b["subtopics"] = sorted(subtopic_sets[cat])
        result.append(b)
    return result


PART_A_BATCH_JSON_SCHEMA: Dict[str, object] = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 8,
            "items": {
                "type": "object",
                "properties": {
                    "exam": {"type": "string", "enum": ["CEED", "NIFT"]},
                    "section": {"type": "string"},
                    "subtopic": {"type": "string"},
                    "question_type": {"type": "string", "enum": ["NAT", "MSQ", "MCQ"]},
                    "question_text": {"type": "string", "minLength": 20},
                    "diagram_svg": {"type": "string"},
                    "options": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "correct_answer": {"type": "string"},
                    "explanation": {"type": "string", "minLength": 15},
                },
                "required": [
                    "exam",
                    "section",
                    "subtopic",
                    "question_type",
                    "question_text",
                    "options",
                    "correct_answer",
                    "explanation",
                ],
            },
        }
    },
    "required": ["questions"],
}


def build_part_a_generation_prompts(
    category: Optional[str] = None,
    exam: str = "ALL",
    count: int = 5,
) -> Tuple[str, str, str]:
    """Sample real past questions from the bank as few-shot exemplars and build LLM prompts."""
    chosen_category = (
        category
        if category and category != "ALL" and category in PART_A_CATEGORIES
        else random.choice(PART_A_CATEGORIES)
    )
    pool = filter_part_a_questions(
        exam=None if exam in ("ALL", "MIXED") else exam,
        category=chosen_category,
        include_visual=False,
    )
    if not pool:
        pool = filter_part_a_questions(category=chosen_category, include_visual=True)
    if not pool:
        pool = load_part_a_questions()

    exemplars = random.sample(pool, min(4, len(pool)))
    exemplar_lines = []
    for i, ex in enumerate(exemplars, 1):
        opts_str = " | ".join(f"{chr(65 + j)}) {o}" for j, o in enumerate(ex.get("options", [])[:4]))
        exemplar_lines.append(
            f"Exemplar {i} [{ex['exam']} {ex['year']} • {ex['question_type']} • {ex.get('subtopic', '')}]:\n"
            f"Q: {ex['question_text'][:280]}\n"
            + (f"Options: {opts_str}\n" if opts_str else "")
            + f"Key: {ex['correct_answer']}\n"
        )

    exam_guidance = (
        "Generate CEED Part A style questions (NAT, MSQ, or MCQ)."
        if exam == "CEED"
        else "Generate NIFT GAT style MCQ questions (4 options)."
        if exam == "NIFT"
        else "Mix CEED Part A (NAT/MSQ/MCQ) and NIFT GAT (MCQ) styles appropriately for the category."
    )

    system_prompt = (
        "You are an expert IIT Bombay CEED & NTA NIFT GAT question setter. "
        "Your job is to create brand-new, original, design-grounded Part A practice questions "
        "at the exact rigor, twist, and visual intelligence of real IIT Bombay CEED & NIFT papers.\n"
        "STRICT QUALITY / ANTI-CLICHE RULES:\n"
        "1. NEVER generate generic schoolbook problems (NO basic AP/GP nth-term, NO pipe-and-cistern, NO generic 10x10x10 painted cube, NO trivial 1-word synonym lookups like 'ephemeral').\n"
        "2. CEED questions must test multi-step spatial folding/surface-counting/kinematics/compound gears/ergonomic percentiles/draft angles/optical kerning/biomimicry/visual logic.\n"
        "3. NIFT questions must test design-retail shrinkage/costing, multi-constraint seating/coding, editorial reading inference, GI-tagged Indian textiles/crafts, or apparel science.\n"
        "4. For visual, spatial, geometry, counting, mechanics, or design questions, include a crisp `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 260' style='background:#ffffff'>...</svg>` in `diagram_svg` illustrating the setup without giving away the answer; leave `diagram_svg` empty `\"\"` for pure verbal/GK questions.\n"
        "5. Double-check every calculation and logical deduction so `correct_answer` is unambiguously right.\n"
        "6. For MCQ: provide 4 options (text only, no 'A)' prefix) and `correct_answer` as a single letter ('A', 'B', 'C', or 'D').\n"
        "7. For MSQ: provide 4 options and `correct_answer` as comma-separated letters like 'A, C'.\n"
        "8. For NAT: provide `options: []` and `correct_answer` as a clean number or range like '14' or '8.6 to 8.7'.\n"
        "9. Return ONLY a single JSON object with a top-level `questions` array: "
        '`{"questions": [{"exam": "CEED"|"NIFT", "section": "...", "subtopic": "...", "question_type": "NAT"|"MSQ"|"MCQ", "question_text": "...", "diagram_svg": "...", "options": [...], "correct_answer": "...", "explanation": "..."}]}`.'
    )

    user_prompt = (
        f"Target Category: {chosen_category}\n"
        f"Question Count: {count}\n"
        f"Exam Style: {exam_guidance}\n\n"
        f"Real Past Exam Exemplars from '{chosen_category}' (study their difficulty & phrasing, DO NOT copy them):\n"
        + "\n".join(exemplar_lines)
        + f"\n\nGenerate {count} brand-new, original, verified practice questions in JSON."
    )

    return system_prompt, user_prompt, chosen_category


def build_predicted_part_a_mock(
    exam: str = "CEED",
    generated_questions: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Assemble an instant 1-Hour Predicted Mock matching the exact CEED or NIFT blueprint.
    Prioritizes AI-Modeled questions first, then fills remaining slots from 2019-2026 real questions.
    """
    ex = "NIFT" if exam.upper() == "NIFT" else "CEED"
    all_qs = filter_part_a_questions(include_visual=True, generated_questions=generated_questions)

    if ex == "CEED":
        # Exact IIT Bombay CEED Part A blueprint: 8 NAT + 10 MSQ + 26 MCQ = 44 Qs (150 Marks, 60 min)
        targets = [("NAT", 8), ("MSQ", 10), ("MCQ", 26)]
        selected: List[Dict[str, Any]] = []
        used_ids = set()

        for qt, needed in targets:
            ai_pool = [
                q for q in all_qs
                if q.get("is_ai_generated") and q.get("question_type") == qt and q["id"] not in used_ids
            ]
            real_pool = [
                q for q in all_qs
                if not q.get("is_ai_generated") and q.get("exam") == "CEED" and q.get("question_type") == qt and q["id"] not in used_ids
            ]
            random.shuffle(ai_pool)
            random.shuffle(real_pool)
            picked = (ai_pool + real_pool)[:needed]
            for q in picked:
                used_ids.add(q["id"])
                q_copy = dict(q)
                q_copy["exam"] = "CEED"
                if qt in ("NAT", "MSQ"):
                    q_copy["marks"] = 4
                    q_copy["negative_marks"] = 0 if qt == "NAT" else 1
                else:
                    q_copy["marks"] = 3
                    q_copy["negative_marks"] = 0.5
                selected.append(q_copy)

        return {
            "id": f"predicted-ceed-{random.randint(1000, 9999)}",
            "title": "CEED 2027 Predicted Part A Mock (60m)",
            "exam": "CEED",
            "description": "Hybrid predicted mock following exact CEED Part A weights (8 NAT, 10 MSQ, 26 MCQ) blending AI-modeled and 2019–2026 patterns.",
            "duration_minutes": 60,
            "sections": ["NAT", "MSQ", "MCQ"],
            "group_by": "question_type",
            "marking_summary": "NAT: +4 / 0  •  MSQ: +4 / -1  •  MCQ: +3 / -0.5",
            "has_diagrams": any(bool(q.get("image_url")) for q in selected),
            "questions": selected,
            "total_marks": sum(q["marks"] for q in selected),
        }

    # NIFT GAT Blueprint: 10 per section across 4 core sections = 40 Qs (40 Marks, 60 min)
    nift_sections = [
        ("Quantitative Ability", ["Quantitative & Mathematical Ability"]),
        ("Analytical Ability", ["Analytical & Logical Reasoning", "Visualization & Spatial Ability", "Observation, Patterns & Visual Counting"]),
        ("Communication & English", ["Language, Verbal & Comprehension"]),
        ("GK & Textile Affairs", ["GK, Culture, Textiles & Current Affairs", "Art, Design, Color & Typography", "Materials, Manufacturing & Processes", "Environment, Society & Design Thinking"]),
    ]
    selected_nift: List[Dict[str, Any]] = []
    used_ids = set()

    for sec_name, mapped_cats in nift_sections:
        ai_pool = [
            q for q in all_qs
            if q.get("is_ai_generated") and q.get("question_type") == "MCQ" and q.get("category") in mapped_cats and q["id"] not in used_ids
        ]
        real_pool = [
            q for q in all_qs
            if not q.get("is_ai_generated") and q.get("exam") == "NIFT" and q.get("section") == sec_name and q["id"] not in used_ids
        ]
        random.shuffle(ai_pool)
        random.shuffle(real_pool)
        picked = (ai_pool + real_pool)[:10]
        for q in picked:
            used_ids.add(q["id"])
            q_copy = dict(q)
            q_copy["exam"] = "NIFT"
            q_copy["section"] = sec_name
            q_copy["question_type"] = "MCQ"
            q_copy["marks"] = 1
            q_copy["negative_marks"] = 0.25
            selected_nift.append(q_copy)

    return {
        "id": f"predicted-nift-{random.randint(1000, 9999)}",
        "title": "NIFT 2027 Predicted GAT Mock (60m)",
        "exam": "NIFT",
        "description": "Hybrid predicted NIFT GAT mock across Quantitative, Analytical, Communication & English, and GK & Textile Affairs.",
        "duration_minutes": 60,
        "sections": [s[0] for s in nift_sections],
        "group_by": "section",
        "marking_summary": "MCQ: +1 / -0.25",
        "has_diagrams": any(bool(q.get("image_url")) for q in selected_nift),
        "questions": selected_nift,
        "total_marks": sum(q["marks"] for q in selected_nift),
    }


def build_predicted_sprint_prompts(exam: str = "CEED") -> List[Dict[str, Any]]:
    """Build 3 compact LLM batch specs for an on-demand 15-Q Predicted Sprint (~10k tokens total)."""
    all_real = filter_part_a_questions(include_visual=False)
    ex = "NIFT" if exam.upper() == "NIFT" else "CEED"

    if ex == "CEED":
        specs = [
            {
                "label": "NAT",
                "exam": "CEED",
                "qtype": "NAT",
                "count": 3,
                "section": "Section I (NAT)",
                "categories": ["Visualization & Spatial Ability", "Observation, Patterns & Visual Counting", "Quantitative & Mathematical Ability", "Physics, Mechanics & Ergonomics"],
            },
            {
                "label": "MSQ",
                "exam": "CEED",
                "qtype": "MSQ",
                "count": 4,
                "section": "Section II (MSQ)",
                "categories": ["Visualization & Spatial Ability", "Materials, Manufacturing & Processes", "Environment, Society & Design Thinking", "Physics, Mechanics & Ergonomics"],
            },
            {
                "label": "MCQ",
                "exam": "CEED",
                "qtype": "MCQ",
                "count": 8,
                "section": "Section III (MCQ)",
                "categories": ["Art, Design, Color & Typography", "Analytical & Logical Reasoning", "Language, Verbal & Comprehension", "GK, Culture, Textiles & Current Affairs", "Observation, Patterns & Visual Counting"],
            },
        ]
    else:
        specs = [
            {
                "label": "Quantitative Ability",
                "exam": "NIFT",
                "qtype": "MCQ",
                "count": 4,
                "section": "Quantitative Ability",
                "categories": ["Quantitative & Mathematical Ability"],
            },
            {
                "label": "Analytical Ability",
                "exam": "NIFT",
                "qtype": "MCQ",
                "count": 4,
                "section": "Analytical Ability",
                "categories": ["Analytical & Logical Reasoning"],
            },
            {
                "label": "Communication & GK",
                "exam": "NIFT",
                "qtype": "MCQ",
                "count": 7,
                "section": "Communication & English",
                "categories": ["Language, Verbal & Comprehension", "GK, Culture, Textiles & Current Affairs"],
            },
        ]

    batches: List[Dict[str, Any]] = []
    for sp in specs:
        pool = [
            q for q in all_real
            if q.get("category") in sp["categories"]
            and (q.get("question_type") == sp["qtype"] or ex == "CEED")
        ]
        if not pool:
            pool = all_real
        exemplars = random.sample(pool, min(4, len(pool)))
        ex_txt = "\n".join(
            f"- [{e['exam']} {e['year']} • {e.get('category', '')}]: {e['question_text'][:220]} (Key: {e['correct_answer']})"
            for e in exemplars
        )
        sys_p = (
            f"You are an expert {'IIT Bombay CEED Part A' if ex == 'CEED' else 'NTA NIFT GAT'} exam setter. "
            f"Generate {sp['count']} brand-new, original, high-rigor {sp['qtype']} questions for 2027 modeled on the exemplars. "
            "NEVER generate generic textbook clichés (no simple AP/GP, no pipe-and-cistern, no generic painted cube, no trivial 1-word synonyms). "
            "Every question must test real multi-step design, spatial, mechanical, ergonomic, textile, or visual reasoning. "
            "Include a crisp `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 260' style='background:#ffffff'>...</svg>` in `diagram_svg` for visual/spatial/geometry/mechanics questions, or `\"\"` for pure text/verbal/GK. "
            f"All questions MUST have `question_type`: \"{sp['qtype']}\" and `exam`: \"{ex}\". "
            "For MCQ: 4 options (no A) prefix) & single letter `correct_answer`. For MSQ: 4 options & comma-separated letters like 'A, C'. For NAT: `options: []` & numeric `correct_answer`. "
            'Return ONLY JSON: `{"questions": [{"exam": "...", "section": "...", "subtopic": "...", "question_type": "...", "question_text": "...", "diagram_svg": "...", "options": [...], "correct_answer": "...", "explanation": "..."}]}`.'
        )
        usr_p = (
            f"Target Section: {sp['section']} ({sp['count']} {sp['qtype']} questions)\n"
            f"Categories: {', '.join(sp['categories'])}\n\n"
            f"Real Past Exemplars:\n{ex_txt}\n\nGenerate {sp['count']} fresh, verified questions now."
        )
        batches.append({**sp, "system_prompt": sys_p, "user_prompt": usr_p})
    return batches


def build_part_a_cbt_papers() -> List[Dict[str, Any]]:
    """Assemble authentic timed CBT mock papers from real past CEED & NIFT Part A questions."""
    papers: List[Dict[str, Any]] = []

    # 1. Prepend complete official IIT Bombay CEED & UCEED visual papers (with cropped PDF diagrams)
    papers.extend(load_ceed_visual_papers())
    papers.extend(load_uceed_visual_papers())

    all_qs = load_part_a_questions()
    ceed_qs = [q for q in all_qs if q["exam"] == "CEED"]
    nift_qs = [q for q in all_qs if q["exam"] == "NIFT"]

    # Sort CEED questions in authentic CBT section order: NAT -> MSQ -> MCQ
    type_order = {"NAT": 0, "MSQ": 1, "MCQ": 2}
    ceed_sorted = sorted(ceed_qs, key=lambda q: (type_order.get(q["question_type"], 3), -q["year"]))

    # Sort NIFT questions by section order
    nift_sec_order = {
        "Quantitative Ability": 0,
        "Analytical Ability": 1,
        "Communication & English": 2,
        "GK & Textile Affairs": 3,
    }
    nift_sorted = sorted(nift_qs, key=lambda q: (nift_sec_order.get(q["section"], 4), -q["year"]))

    if ceed_sorted:
        papers.append({
            "id": "cbt-ceed-part-a-official-archive",
            "title": "CEED Part A — Official IIT Bombay Past Paper CBT Mock",
            "exam": "CEED",
            "description": (
                "Authentic IIT Bombay CEED Part A computer-based test featuring real NAT (Numerical Answer Type), "
                "MSQ (Multiple Select), and MCQ (Multiple Choice) questions from 2020–2026 official papers."
            ),
            "duration_minutes": 60,
            "sections": ["NAT", "MSQ", "MCQ"],
            "group_by": "question_type",
            "marking_summary": "NAT: +4 / 0  •  MSQ: +4 / 0  •  MCQ: +3 / -0.5",
            "questions": ceed_sorted,
            "total_marks": sum(q["marks"] for q in ceed_sorted),
        })

        ceed_23_24 = [q for q in ceed_sorted if q["year"] >= 2023]
        if ceed_23_24:
            papers.append({
                "id": "cbt-ceed-recent-sprint",
                "title": "CEED Part A — Recent Years Speed Drill (2023–2026)",
                "exam": "CEED",
                "description": "Focused timed sprint of recent IIT Bombay CEED Part A NAT, MSQ, and MCQ questions.",
                "duration_minutes": 30,
                "sections": ["NAT", "MSQ", "MCQ"],
                "group_by": "question_type",
                "marking_summary": "NAT: +4 / 0  •  MSQ: +4 / 0  •  MCQ: +3 / -0.5",
                "questions": ceed_23_24,
                "total_marks": sum(q["marks"] for q in ceed_23_24),
            })

    if nift_sorted:
        papers.append({
            "id": "cbt-nift-gat-full-archive",
            "title": "NIFT GAT (Part A) — Full Past Paper CBT Mock",
            "exam": "NIFT",
            "description": (
                "Complete NIFT General Ability Test (GAT) computer-based mock compiled from 2021–2024 papers across "
                "Quantitative Ability, Analytical Ability, Communication & English, and GK & Textile Affairs."
            ),
            "duration_minutes": 90,
            "sections": [
                "Quantitative Ability",
                "Analytical Ability",
                "Communication & English",
                "GK & Textile Affairs",
            ],
            "group_by": "section",
            "marking_summary": "MCQ: +1 mark  •  Negative Marking: -0.25 mark",
            "questions": nift_sorted,
            "total_marks": sum(q["marks"] for q in nift_sorted),
        })

        # Balanced 40-question NIFT speed mock (10 per section)
        nift_sprint: List[Dict[str, Any]] = []
        for sec in ["Quantitative Ability", "Analytical Ability", "Communication & English", "GK & Textile Affairs"]:
            nift_sprint.extend([q for q in nift_sorted if q["section"] == sec][:10])
        if nift_sprint:
            papers.append({
                "id": "cbt-nift-gat-40q-sprint",
                "title": "NIFT GAT — 40-Question Balanced Section Sprint",
                "exam": "NIFT",
                "description": "40-minute timed NIFT GAT drill with 10 real past questions from each of the 4 core sections.",
                "duration_minutes": 40,
                "sections": [
                    "Quantitative Ability",
                    "Analytical Ability",
                    "Communication & English",
                    "GK & Textile Affairs",
                ],
                "group_by": "section",
                "marking_summary": "MCQ: +1 mark  •  Negative Marking: -0.25 mark",
                "questions": nift_sprint,
                "total_marks": sum(q["marks"] for q in nift_sprint),
            })

    papers.extend(load_nift_full_papers())

    return papers


STUDY_PREP_GUIDES: List[Dict[str, Any]] = [
    {
        "id": "ceed-nat-spatial-mechanics",
        "exam": "CEED",
        "title": "Spatial Visualization, Cube Dissection & Mechanics",
        "badge": "CEED NAT High-Yield",
        "key_concepts": [
            "Cube Dissection: If a cube is cut by m, n, k planes along X, Y, Z axes, total pieces = (m+1)(n+1)(k+1). Only blocks with equal side lengths along all 3 axes are true cubes.",
            "Pyramid / Sphere Stacking: A 2x2 base pyramid layer reduces by 1 in each dimension per level: sum of (R - i) * (C - i) for i = 0..min(R,C)-1.",
            "Wheelchair Ramp Slope (NBC India / CEED): Standard accessible ramp slope is 1:12 (Horizontal Run = 12 × Vertical Rise).",
            "Thermal Expansion (Shrink-Fitting): Metals expand on heating and contract on cooling (bullock cart rim fitting).",
            "Ergonomic Fixture Height: Always design reach/washbasin heights for the 5th percentile female (shortest 5% adult female) so almost everyone can reach comfortably.",
        ],
    },
    {
        "id": "ceed-design-art-color",
        "exam": "CEED",
        "title": "Color Theory, Animation Principles & Material Science",
        "badge": "CEED MCQ / MSQ",
        "key_concepts": [
            "Color Harmonies: Analogous = adjacent hues on wheel (e.g., Picasso's Blue Period). Complementary = opposite hues. Split-complementary = base + two adjacent to its complement.",
            "12 Principles of Animation (Disney): Slow In & Slow Out (pendulum easing at extremes), Squash & Stretch (volume preservation), Anticipation, Follow-through & Overlapping Action.",
            "Lightweight Sheet/Wood Densities: Balsa wood (~150 kg/m³) & dried jute stem are ultra-lightweight for gliders; Particle board (~650 kg/m³) is lighter than MDF (~750–850 kg/m³) and Teak.",
            "Cut-out Animation Joints: Eyelet rivets & nylon wire give repeatable low-friction pivots; clay/chalk fail under repeated frame manipulation.",
        ],
    },
    {
        "id": "nift-quant-formulas",
        "exam": "NIFT",
        "title": "Quantitative Ability — High-Frequency NIFT Formulas",
        "badge": "NIFT Quant",
        "key_concepts": [
            "Profit & Loss: Profit% = ((SP - CP) / CP) × 100. Discount% = ((MP - SP) / MP) × 100. If profit on selling N items equals SP of k items, then (N - k) × SP = N × CP.",
            "Average Speed over Equal Distances: Harmonic mean! For 3 equal segments at speeds a, b, c: Avg Speed = 3 / (1/a + 1/b + 1/c).",
            "Trains & Relative Speed: Convert km/h to m/s by multiplying by 5/18. Time to cross a stationary train = (L1 + L2) / Speed.",
            "Rhombus Area: Area = 1/2 × d1 × d2, where half-diagonals and side satisfy (d1/2)² + (d2/2)² = side².",
            "Alligation & Mixtures: Always track the constant quantity (e.g. pure alcohol stays constant when adding water).",
        ],
    },
    {
        "id": "nift-analytical-verbal-gk",
        "exam": "NIFT",
        "title": "Analytical Shortcuts, Verbal Idioms & Textile/Craft GK",
        "badge": "NIFT Analytical & GK",
        "key_concepts": [
            "Circular Seating: Facing center -> 'Left' is clockwise, 'Right' is anti-clockwise. Always anchor the person with the most constraints first.",
            "Direction & Rotation: 270° anticlockwise = 90° clockwise; 270° clockwise = 90° anticlockwise.",
            "High-Yield NIFT Vocabulary: Approbation (consent), Zany (clown), Abstemious (temperate), Impeccable (flawless), Imbroglio (entanglement/dispute), Pernicious (baneful/harmful), In weal and woe (prosperity & adversity).",
            "Indian Heritage & Textiles: Bhimbetka (Madhya Pradesh UNESCO caves), Mumbai cotton hub (humid climate + port + labour), Asiatic Society Kolkata (15 Jan 1784).",
        ],
    },
]


def _classify_past_gk_dna(text: str) -> str:
    t = text.lower()
    if any(k in t for k in ("silk", "cotton", "fabric", "textile", "embroid", "handloom", "visionnxt", "weave", "ikat", "malmal", "zardozi", "fibre", "loom", "gi tag", "saree")):
        return "Crafts, Textiles & GI Tags"
    if any(k in t for k in ("unesco", "temple", "cave", "monument", "sculpture", "painting", "dance", "museum", "bhimbetka", "khajuraho", "statue", "vijaynagara", "vedic", "tripitaka")):
        return "Indian Heritage, Art & Monuments"
    if any(k in t for k in ("award", "prize", "booker", "nobel", "magsaysay", "jnanpith", "oscar", "phalke", "padma", "author", "novel", "film")):
        return "Awards, Literature & Cinema"
    if any(k in t for k in ("brand", "logo", "company", "fashion", "colour", "color", "font", "typography", "furniture", "ajio", "arvind")):
        return "Brands, Design & Visual Culture"
    if any(k in t for k in ("constitution", "article", "g20", "un ", "cop", "president", "governor", "olympic", "world cup", "championship", "hockey", "cricket", "chess", "rbi")):
        return "Governance, Sports & Global Affairs"
    return "Science, Environment & Geography"


def build_present_gk_overview(progress_by_qid: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, Any]:
    """Analyze historical GK DNA (189 past Qs) and bundle 2025-2026 Present-Context GK questions."""
    past_gk = filter_part_a_questions(
        category="GK, Culture, Textiles & Current Affairs",
        include_visual=True,
        authentic_only=True,
    )
    dna_counts: Dict[str, int] = {}
    for q in past_gk:
        blob = f"{q.get('question_text') or ''} {q.get('explanation') or ''} {q.get('subtopic') or ''}"
        bucket = _classify_past_gk_dna(blob)
        dna_counts[bucket] = dna_counts.get(bucket, 0) + 1

    past_gk_dna = [
        {
            "theme": theme,
            "past_count": cnt,
            "share_pct": round((cnt / max(1, len(past_gk))) * 100.0, 1),
        }
        for theme, cnt in sorted(dna_counts.items(), key=lambda x: -x[1])
    ]

    present_qs = load_present_context_gk()
    prog = progress_by_qid or {}
    cluster_map: Dict[str, Dict[str, int]] = {}
    for q in present_qs:
        cl = q.get("gk_cluster") or "General Context"
        st = cluster_map.setdefault(cl, {"total": 0, "practiced": 0, "correct": 0})
        st["total"] += 1
        p_item = prog.get(q["id"])
        if p_item:
            st["practiced"] += 1
            if p_item.get("status") == "correct":
                st["correct"] += 1

    clusters = [
        {
            "cluster": cl,
            "total": st["total"],
            "practiced": st["practiced"],
            "correct": st["correct"],
        }
        for cl, st in cluster_map.items()
    ]

    total_practiced = sum(c["practiced"] for c in clusters)
    total_correct = sum(c["correct"] for c in clusters)
    return {
        "total_past_gk": len(past_gk),
        "total_present_gk": len(present_qs),
        "practiced_count": total_practiced,
        "correct_count": total_correct,
        "past_gk_dna": past_gk_dna,
        "clusters": clusters,
        "questions": present_qs,
    }
