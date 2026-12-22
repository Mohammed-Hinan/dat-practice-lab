"""Part A (CEED Part A & NIFT GAT) Question Bank, Curated CBT Papers, and Study Prep Notes."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "part_a_questions.json"
VISUAL_PAPERS_PATH = Path(__file__).resolve().parents[1] / "data" / "ceed_visual_papers.json"
SEED_GEN_PATH = Path(__file__).resolve().parents[1] / "data" / "part_a_generated_seed.json"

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


def load_part_a_generated_seed() -> List[Dict[str, Any]]:
    if not SEED_GEN_PATH.exists():
        return []
    with open(SEED_GEN_PATH, "r", encoding="utf-8") as f:
        items = json.load(f)
    for item in items:
        item.setdefault("is_ai_generated", True)
    return items


def filter_part_a_questions(
    exam: Optional[str] = None,
    section: Optional[str] = None,
    question_type: Optional[str] = None,
    year: Optional[int] = None,
    category: Optional[str] = None,
    include_visual: bool = True,
    generated_questions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    qs: List[Dict[str, Any]] = []
    if generated_questions:
        qs.extend(generated_questions)
    qs.extend(load_part_a_generated_seed())
    if include_visual:
        for paper in load_ceed_visual_papers():
            qs.extend(paper.get("questions", []))
    qs.extend(load_part_a_questions())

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
        "Your job is to create brand-new, original, self-contained Part A practice questions "
        "modeled strictly on the style, rigor, and traps of the provided real past exam exemplars. "
        "CRITICAL RULES:\n"
        "1. Every question MUST be solvable cleanly. For visual, spatial, geometry, counting, mechanics, or design questions, include a crisp, clean `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 260' style='background:#ffffff'>...</svg>` in `diagram_svg` illustrating the setup without giving away the answer; leave `diagram_svg` empty `\"\"` for pure verbal/GK questions.\n"
        "2. Double-check every calculation and logical deduction so `correct_answer` is unambiguously right.\n"
        "3. For MCQ: provide 4 options (text only, no 'A)' prefix) and `correct_answer` as a single letter ('A', 'B', 'C', or 'D').\n"
        "4. For MSQ: provide 4 options and `correct_answer` as comma-separated letters like 'A, C'.\n"
        "5. For NAT: provide `options: []` and `correct_answer` as a clean number or range like '14' or '12.5'.\n"
        "6. Return ONLY a single JSON object with a top-level `questions` array: "
        '`{"questions": [{"exam": "CEED"|"NIFT", "section": "...", "subtopic": "...", "question_type": "NAT"|"MSQ"|"MCQ", "question_text": "...", "options": [...], "correct_answer": "...", "explanation": "..."}]}`.'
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


def build_part_a_cbt_papers() -> List[Dict[str, Any]]:
    """Assemble authentic timed CBT mock papers from real past CEED & NIFT Part A questions."""
    papers: List[Dict[str, Any]] = []

    # 1. Prepend complete official IIT Bombay CEED visual papers (with cropped PDF diagrams)
    papers.extend(load_ceed_visual_papers())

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
