"""CEED Part B & NIFT CAT Tracks, Past Papers (2019-2026), and 2027 Core-Essence Engine."""

from __future__ import annotations

import json
import pathlib
import random
import uuid
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple

from .database import utc_now_iso
from .schemas import (
    ExamPaperRecord,
    RubricItem,
    StoredGeneratedQuestion,
    SubQuestion,
    TimeSplitItem,
)

DATA_PATH = pathlib.Path(__file__).resolve().parents[1] / "data" / "part_b_past_papers.json"

PART_B_CAT_SYSTEM_PROMPT = """You are an official paper-setter for IIT Bombay CEED Part B and NIFT CAT (Creative Ability Test) preparing probable 2027 questions.

STRICT VOICE & FORMAT FIDELITY:
1. Sound 100% like actual CEED Part B & NIFT CAT booklets — crisp, unpretentious, clear Indian English (`2-4` sentences total), NEVER academic or textbook-like.
2. ONE SINGLE CLEAR CHALLENGE: Never mash unrelated constraints together (for example, NEVER combine a geometric shape kit AND an action word in the same prompt, and NEVER force specific colours like "brass and terracotta tones" — let the student decide colours, materials, and aesthetics!).
3. SINGLE-TASK BY DEFAULT (`subquestions` length = 1):
   - In real CEED Part B (Q1-Q4) and almost all NIFT CAT questions, there is ONLY ONE direct question block (`label: "Task"`).
   - NEVER split one unified sketching/design task artificially into "Subquestion A: draw rough 2D layout" and "Subquestion B: draw rendered 3D perspective"! That is NOT how CEED or NIFT ask questions.
   - Use 2 subquestions (`A`, `B`) ONLY when the target skill genuinely separates two distinct deliverables (strictly `Problem Identification`: A = list/write problems or 'How can we...' statements, B = illustrate 2 problems or solutions).
4. MATCH MEDIUM RULES:
   - CEED Part B: strictly black / HB pencil or black pen drawing (`no colour` unless stated otherwise).
   - NIFT CAT: clean dry colours (`colour pencils / pastels`), neat visual presentation, brief short notes where specified.
5. Also output `visual_sketch_prompt` (18-30 plain visual words describing ONE concrete drawn example answering the prompt for reference sketch rendering).

Return ONLY one valid compact JSON object."""

PART_B_CAT_JSON_SCHEMA: Dict[str, object] = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "minLength": 6, "maxLength": 90},
        "scenario": {"type": "string", "minLength": 25, "maxLength": 420},
        "subquestions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 2,
            "items": {
                "type": "object",
                "properties": {
                    "label": {"type": "string", "enum": ["Task", "A", "B"]},
                    "instruction": {"type": "string", "minLength": 15, "maxLength": 420},
                    "marks": {"type": "integer", "enum": [5, 8, 10, 12, 15, 20, 25, 30, 35, 40]},
                    "deliverables": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 2,
                        "items": {"type": "string", "minLength": 4, "maxLength": 65},
                    },
                },
                "required": ["label", "instruction", "marks", "deliverables"],
                "additionalProperties": False,
            },
        },
        "constraints": {
            "type": "array",
            "minItems": 1,
            "maxItems": 3,
            "items": {"type": "string", "minLength": 6, "maxLength": 120},
        },
        "sketching_requirements": {
            "type": "array",
            "minItems": 1,
            "maxItems": 2,
            "items": {"type": "string", "minLength": 6, "maxLength": 120},
        },
        "visual_sketch_prompt": {"type": "string", "minLength": 25, "maxLength": 240},
    },
    "required": [
        "title",
        "scenario",
        "subquestions",
        "constraints",
        "sketching_requirements",
        "visual_sketch_prompt",
    ],
    "additionalProperties": False,
}

# Track Skill Catalogues
CEED_SKILLS: List[Dict[str, Any]] = [
    {
        "skill": "Sketching",
        "exam": "CEED",
        "category": "Drawing",
        "default_marks": 20,
        "summary": "Unusual POV scenes, character acting, anticipation & HB pencil linework.",
    },
    {
        "skill": "Creativity",
        "exam": "CEED",
        "category": "Creativity",
        "default_marks": 20,
        "summary": "4-frame visual stories with symbol constraints, cube-rule twists & titles.",
    },
    {
        "skill": "Visual Sensitivity",
        "exam": "CEED",
        "category": "Logos, Symbols & Signs",
        "default_marks": 20,
        "summary": "4 consistent black-and-white zero-text icons, logos & modular typography.",
    },
    {
        "skill": "Form Sensitivity",
        "exam": "CEED",
        "category": "Product sketch",
        "default_marks": 20,
        "summary": "Sculptural primitive/3D form deformation into functional everyday products.",
    },
    {
        "skill": "Problem Identification",
        "exam": "CEED",
        "category": "Problem identification",
        "default_marks": 20,
        "summary": "Multi-stakeholder audits & 'How can we...' statements + 2 solution sketches.",
    },
]

NIFT_SKILLS: List[Dict[str, Any]] = [
    {
        "skill": "Product & Ergonomics",
        "exam": "NIFT",
        "category": "Product sketch",
        "default_marks": 35,
        "summary": "Inspiration × User matrix, inclusive task tools, upcycling & dry colour callouts.",
    },
    {
        "skill": "Shape & Typography",
        "exam": "NIFT",
        "category": "Creativity",
        "default_marks": 30,
        "summary": "Mandatory geometric/numeral kits turned into functional form OR verb typography.",
    },
    {
        "skill": "Scene & Perspective",
        "exam": "NIFT",
        "category": "Drawing",
        "default_marks": 30,
        "summary": "Dynamic Indian market/transit scenes, extreme weather contrast & foreground framing.",
    },
    {
        "skill": "Poster & Surface Design",
        "exam": "NIFT",
        "category": "Composition",
        "default_marks": 30,
        "summary": "Dual-metaphor social posters, trophies/mementos & seamless luxury surface repeats.",
    },
    {
        "skill": "Sequential Storytelling",
        "exam": "NIFT",
        "category": "Storyboard",
        "default_marks": 30,
        "summary": "4-stage organic/weather metamorphosis, 3-panel cultural comics & proverb visuals.",
    },
]

SKILL_MAP: Dict[str, Dict[str, Any]] = {
    item["skill"]: item for item in (CEED_SKILLS + NIFT_SKILLS)
}

# ---------------------------------------------------------------------------
# 2027 Core-Essence Analysis (distilled from CEED 2020-2026 & NIFT 2019-2026)
# ---------------------------------------------------------------------------

ESSENCE_2027_SPEC: Dict[Tuple[str, str], Dict[str, Any]] = {
    ("CEED", "Sketching"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q1: Shifted from static character turnaround sheets "
            "(2020–21) to dramatic inanimate/animal POVs witnessing an Indian everyday moment "
            "(security camera 2023, fox POV 2025, chair POV 2026) or 4-frame physical weight studies (2024)."
        ),
        "single_task": True,
        "seed_prompts": [
            "POV Sketch (1 unified scene): Looking up from a fallen brass matka stand in a sunlit veranda as an elderly grandfather tries to catch a goat pulling clothes off a drying line.",
            "POV Sketch (1 unified scene): From the point of view of a chai kettle kept on a swaying train pantry trolley as a sudden brake makes two sleepy commuters grab their spilling cups.",
            "POV Sketch (1 unified scene): Looking from under a tailor's wooden sewing table as a playful kitten chases a rolling thread spool past the tailor's foot pedal while a customer watches.",
            "4-Frame Character Weight Sequence (like Chinnu 2024): Show a schoolboy carrying a brimming steel water bucket across a slippery rainy courtyard in 4 frames highlighting anticipation, balance, and surprise.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 20 marks).",
            "Write a short 2-3 sentence real-life moment naming characters and exact camera POV, then ask to sketch the scene.",
            "Constraints MUST specify: 'Use only black/HB-series pencils — do not use other colours.'",
        ],
        "rubric_items": [
            ("Character and Expressions", 5),
            ("Proportion and Composition", 5),
            ("Quality of Sketching", 5),
            ("Environment and Props", 5),
        ],
    },
    ("CEED", "Creativity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q2: Moved beyond isolated doodle grids (2020–21) "
            "to surreal transformation rules (Cube-head 2024) and constrained 4-frame "
            "symbol-combination visual stories with humour and title (2025–2026)."
        ),
        "single_task": True,
        "seed_prompts": [
            "4-Frame Symbol Story (2026 pattern): Give 6 concrete motifs (safety pin, crescent moon, paper boat, key, megaphone, umbrella); use any 2 per numbered frame (1-4), each motif once overall, to tell a funny story with a title.",
            "Surreal Physical Rule (2024 pattern): Imagine human footsteps visibly float upward like soap bubbles after sunset. Draw 4 titled black-ink boxes illustrating: (1) Street-commute, (2) Home, (3) Pets/Animals, (4) School.",
            "Pre-Seeded Twist Frames (2023/2025 pattern): Four frames each begin with the first word of a punchline title ('Oops...', 'Wait...', 'Almost...', 'Finally...') alongside a simple curve/triangle — complete 4 connected witty scenes.",
            "Inanimate Moods (conceptual rule): Imagine everyday kitchen utensils suddenly grow expressive eyes and posture when ignored. Draw 4 witty black-ink scenarios inside square boxes with crisp titles.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 20 marks).",
            "Enforce BLACK pencil/pen only inside neat frames with short titles — keep instructions crisp and direct.",
        ],
        "rubric_items": [
            ("Originality", 5),
            ("Graphical Narrative (Story Communication)", 5),
            ("Humour and Surprise", 5),
            ("Clarity and Neatness of Sketches", 5),
        ],
    },
    ("CEED", "Visual Sensitivity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q3: Consistently tests 4 cohesive BLACK-only "
            "wordless iconography sets for Indian public spaces (Hospital 2021, Mela 2022, Zoo 2025, "
            "Science Museum 2026), alternating with Indian visual identity (IWHA 2023) & display type (2024)."
        ),
        "single_task": True,
        "seed_prompts": [
            "Four Wordless B&W Icons (2026 pattern): Create 4 consistent black-and-white icons (NO text) for the new 'Indian Maritime Heritage Museum' representing: Ancient Boatbuilding, Monsoon Navigation, Lighthouse, and Deep-Sea Diving.",
            "Four Wordless B&W Wayfinding Icons (2025 pattern): A national ecological trail needs 4 uniform BLACK-only square icons for: Mountain Wildlife Trail, Herbal Plant Nursery, Plastic-Free Zone, and Viewpoint Tower.",
            "Original Visual Identity Logo (2023 pattern): Design an original emblem for the 'All India Community Library Network' cleanly integrating the abbreviation 'AICLN' without copying existing logos.",
            "Modular Display Typeface (2024 pattern): Design a cohesive geometric black-and-white display lettering treatment for the word 'Monsoon' (uppercase M, lowercase rest) evoking raindrops and tiled roofs.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 20 marks).",
            "For icon sets, explicitly instruct: 'Only BLACK & WHITE colours; DO NOT use text inside the icons; maintain a consistent visual language.'",
        ],
        "rubric_items": [
            ("Consistency of visual language", 5),
            ("Thematic appropriateness", 5),
            ("Effective communication", 5),
            ("Composition, Clarity and Neatness", 5),
        ],
    },
    ("CEED", "Form Sensitivity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q4: Progressed from matching sibling appliances (2020–21) "
            "and building/3D form translations (2022–24) to direct geometric primitive deformation (Sphere → "
            "Chair 2026) and character-inspired product redesign (Tea Flask 2025)."
        ),
        "single_task": True,
        "seed_prompts": [
            "Geometric Primitive Transformation (2026 pattern): Conceptualise and render a usable bedside reading lamp inspired by TWO intersected CYLINDERS (modify by cutting, hollowing, tilting, or repeating, while retaining cylinder essence).",
            "Character-Inspired Everyday Appliance (2025 pattern): Inspired by the alert posture and curved beak of an Indian Kingfisher bird, conceptualise and render an ergonomic cordless electric kettle.",
            "Geometric Primitive Furniture (2026 pattern): Conceptualise and render a usable compact hallway bench with storage inspired by a HOLLOW TRIANGULAR PRISM, modified via folding/slicing while retaining its geometry.",
            "Sibling Product Family Extension (2021/2020 pattern): Visualise a portable hand-blender and charging cradle styled around a stepped hexagonal faceted silhouette so both read as one cohesive kitchen product family.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 20 marks).",
            "Ask cleanly to 'Conceptualise and render...' ONE product — NEVER tell the student what colour tones to use or force a 'Part A: 2D layout / Part B: 3D view' split.",
        ],
        "rubric_items": [
            ("Uniqueness of the form", 5),
            ("Form-Function relevance and relationship", 5),
            ("Detailing", 5),
            ("Rendering quality", 5),
        ],
    },
    ("CEED", "Problem Identification"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q5: Shifted sharply in 2025–2026 from single-product flaw "
            "lists to dual-stakeholder empathy (5 Buyer + 5 Seller 2025) and 'How can we…' framing + "
            "2 distinct titled practical solution sketches (2026)."
        ),
        "single_task": False,
        "seed_prompts": [
            "How-Can-We + 2 Solutions (2026 pattern): A visually impaired student commutes daily from a hostel to campus using shared e-rickshaws and foot-overbridges during busy evening rush hours.",
            "How-Can-We + 2 Solutions (2026 pattern): A mobile rural eye-checkup and medicine van parks beside a crowded weekly haat market in summer heat serving elderly villagers.",
            "Dual-Stakeholder 5+5 Audit (2025 pattern): Observe a busy Indian railway station platform tea-and-snack stall at rush hour (contrast Vendor difficulties vs Travelling Passenger difficulties).",
            "Systemic Context 5+5 Audit (2025 pattern): Observe a cramped hostel laundry & clothes-drying courtyard shared by 60 students during continuous monsoon rains (contrast User vs Maintenance difficulties).",
        ],
        "format_rules": [
            "Use 2 clear exam subquestions (`A` [8 or 10 marks], `B` [12 or 10 marks]):",
            "- For 'How-Can-We' seeds: A asks to write FOUR problem statements starting with 'How can we...'; B asks to pick ONE and draw TWO titled potential design solutions.",
            "- For 'Dual-Stakeholder' seeds: A asks to list FIVE distinct problems for Stakeholder 1 and FIVE for Stakeholder 2; B asks to draw & visually explain ONE problem from each side.",
        ],
        "rubric_items": [
            ("Variety and uniqueness of problems", 5),
            ("Relevance to everyday context", 5),
            ("Practical feasibility / severity", 5),
            ("Clarity in visual communication", 5),
        ],
    },
    ("NIFT", "Product & Ergonomics"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2020–2026: Strongly favours Inspiration Object × User matrices "
            "(2026 stool/tap/bicycle), specialized task equipment for 1 of 3 user personas (2025 lighting), "
            "and practical textile/scrap upcycling with a brief 50-word feature note (2022)."
        ),
        "single_task": True,
        "seed_prompts": [
            "3-Persona Choice Prompt (2025 NIFT Q1 pattern): Design innovative portable comfort or work gear for any ONE of the following users and write a brief description highlighting its special features: (a) A roadside cobbler, (b) A traffic constable on summer duty, (c) A street flower weaver.",
            "Inspiration × User Matrix (2026 NIFT Q2 pattern): Pick any ONE everyday inspiration object (Bamboo Basket / Folding Umbrella / Sewing Scissors) and pair it with ONE user (Delivery Rider / Elderly Commuter / Street Vendor) to design an innovative product in dry colours with brief feature notes.",
            "Upcycling Utility (2022 NIFT Q2 pattern): Design a sturdy, useful everyday household organizer or seat using waste tailoring denim strips and discarded cardboard tubes. Render neatly in dry colours and include a 50–60 word note on construction and utility.",
            "Accessibility Redesign (2024 NIFT pattern): Redesign a standard Indian train foldable meal tray OR an ordinary household broom handle for an elderly user with stiff wrists, highlighting ergonomic improvements with clear dry-colour callouts.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 35 marks) keeping exact NIFT CAT prompt simplicity.",
            "Let the candidate pick their own materials, mechanism, and dry colours — NEVER dictate specific arbitrary hues.",
        ],
        "rubric_items": [
            ("User empathy & practical innovation", 12),
            ("Ergonomics, detailing & usability", 12),
            ("Dry colour rendering & written clarity", 11),
        ],
    },
    ("NIFT", "Shape & Typography"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2023–2026: Tests EITHER assembling a mandatory non-distorted "
            "shape/numeral kit into a functional product/space (2026 birdfeeder, 2024 digits 3,5,7) OR "
            "expressive verb/adjective typography (2023, 2025) — always as ONE clear standalone task."
        ),
        "single_task": True,
        "seed_prompts": [
            "Mandatory 5-Shape Product Kit (2026 NIFT Q1 pattern): Design a functional outdoor hanging lantern or desktop organizer using ALL five given shapes: Semicircle, Triangle, Hexagon, Oval, and Narrow Rectangle. You may scale or rotate them without distorting geometry; render in dry colours.",
            "Numeric Integration Space (2024 NIFT Q1 pattern): Creatively integrate the digits 2, 4, and 8 into a single conceptual dry-colour sketch of a public drinking-water fountain or bus-stop seating unit.",
            "Expressive Action Typography (2025 NIFT Q2 pattern): Choose ONE action word — 'STRETCH', 'RIPPLE', 'BALANCE', or 'TWIST' — and draw it inside a frame using dry colours so the letterforms visually dramatize the word's physical action.",
            "Sensory Word Visualization (2023 NIFT pattern): Pick ONE descriptive word — 'CRISP', 'TANGLED', or 'ECHO' — and compose an expressive hand-lettered typographic graphic in dry colours communicating its sensory feeling.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 30 marks).",
            "Pick ONLY ONE single task (either shape-kit product OR digits-to-space OR single-word typography). NEVER mix multiple constraint systems together and NEVER specify colours.",
        ],
        "rubric_items": [
            ("Creative fidelity to shape / word constraint", 10),
            ("Functional / conceptual clarity", 10),
            ("Dry colour rendering & presentation", 10),
        ],
    },
    ("NIFT", "Scene & Perspective"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2019–2026: Tests dynamic multi-figure Indian spaces with "
            "foreground framing (tree branches 2022, single window 2019, mezzanine bridge 2024) or "
            "seasonal weather contrasts (smog-to-monsoon 2023) rendered cleanly in dry colours."
        ),
        "single_task": True,
        "seed_prompts": [
            "Foreground-Framed Choice Scene (2022 NIFT pattern): Draw and colour a lively scene framed cleanly in the foreground by an archway or shop awning depicting ONE of the following: (a) Morning rush at a local tea-and-newspaper corner, (b) Children playing during an evening power cut, (c) A flower market before a festival.",
            "Elevated Perspective Urban Scene (2024 NIFT pattern): Draw and colour a crowded Indian railway platform or auto-rickshaw stand outside a gate as seen from an overhead footbridge, showing varied human postures and directional light.",
            "Weather / Season Contrast Scene (2023 NIFT pattern): Illustrate in dry colours how an ordinary neighbourhood street shifts suddenly from dusty afternoon heat into a heavy monsoon shower, showing human reactions and atmosphere.",
            "Single-Window Interior Scene (2019 NIFT pattern): Draw and colour the cluttered interior of a traditional bicycle repair shop OR a coastal pottery studio illuminated strongly through one open window.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 30 marks).",
            "Keep the scene natural and open to student composition using dry colours.",
        ],
        "rubric_items": [
            ("Perspective geometry & layered depth", 10),
            ("Human figures, scale & action", 10),
            ("Dry colour atmosphere & textures", 10),
        ],
    },
    ("NIFT", "Poster & Surface Design"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2021–2024: Pairs persuasive awareness/event posters with "
            "short original slogans (2023–24) alongside repeat surface/packaging patterns with colour "
            "rationale (2021–22) and commemorative trophies (2022)."
        ),
        "single_task": True,
        "seed_prompts": [
            "Social Awareness Poster (2024 NIFT Q2 pattern): Design an impactful awareness poster in dry colours on any ONE issue: (a) Turning off vehicle engines at red lights, (b) Noise pollution near hospitals & schools, (c) Neighbourhood repair & reuse. Include an original catchy slogan.",
            "Repeat Surface Pattern + Rationale (2021 NIFT pattern): Create a vibrant seamless repeat pattern for festive gift wrapping or cushion fabric inspired by ONE theme: (a) Coastal Monsoon, (b) Indian Street Food, (c) Desert Folk Music. Write a brief note justifying your colour choices.",
            "Event Poster (2023 NIFT pattern): Design a colourful poster inviting residents to a 'Sunday Neighbourhood Book Swap' OR a 'Zero-Plastic Farmers Market', combining illustration and clear hand lettering.",
            "Commemorative Memento / Trophy (2022 NIFT pattern): Design an original desk trophy or memento honouring community volunteer firefighters or tree planters, rendered clearly in dry colours.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 30 marks).",
            "Let the candidate choose their own colour palette and layout hierarchy.",
        ],
        "rubric_items": [
            ("Concept originality & visual metaphor / motif", 12),
            ("Composition, typography / repeat balance", 9),
            ("Dry colour discipline & neatness", 9),
        ],
    },
    ("NIFT", "Sequential Storytelling"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2019–2022 & 2024: Highlights 4-stage physical/weather "
            "transformations (wet T-shirt 2020, decomposing apple 2022), 3-panel cultural comics (2021), "
            "and Indian idiom illustrations (2019)."
        ),
        "single_task": True,
        "seed_prompts": [
            "4-Stage Transformation (2020/2022 NIFT pattern): Draw and colour 4 progressive stages showing an earthen clay pot from wet potter's clay on a spinning wheel to serving cool summer water, cracking slightly, and becoming a home balcony planter.",
            "4-Stage Everyday Metamorphosis (2022 NIFT pattern): Draw and colour 4 consecutive stages of a bright paper kite getting stuck in a neem tree during a sudden afternoon rainstorm and wind gust.",
            "3-Panel Cultural Comic (2021 NIFT pattern): Illustrate a humorous 3-panel comic strip showing an old brass alarm clock and a modern smartphone arguing over who wakes a sleeping college student on exam morning.",
            "Creative Idiom Visual (2019 NIFT pattern): Create an imaginative full-page dry-colour illustration depicting ONE proverb without using heavy text: (a) 'A blessing in disguise', (b) 'Actions speak louder than words', (c) 'Make hay while the sun shines'.",
        ],
        "format_rules": [
            "Output EXACTLY 1 subquestion (label 'Task', full 30 marks).",
            "Keep phrasing crisp and evocative — specify panel count (3 panels or 4 stages) clearly.",
        ],
        "rubric_items": [
            ("Sequential progression & storytelling", 10),
            ("Material texture, fabric/weather & lighting", 10),
            ("Creativity & dry colour finish", 10),
        ],
    },
}


@lru_cache(maxsize=1)
def load_part_b_past_papers() -> List[Dict[str, Any]]:
    if not DATA_PATH.exists():
        return []
    try:
        data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def resolve_track_skills(
    exam_track: str,
    focus_skills: List[str],
    fallback_categories: List[str],
) -> List[Tuple[str, str, str]]:
    """Returns list of (skill_exam, skill_name, canonical_category) eligible for generation/sampling."""
    pool: List[Dict[str, Any]] = []
    if exam_track == "ceed":
        pool = list(CEED_SKILLS)
    elif exam_track == "nift":
        pool = list(NIFT_SKILLS)
    elif exam_track == "both":
        for c_item, n_item in zip(CEED_SKILLS, NIFT_SKILLS):
            pool.append(c_item)
            pool.append(n_item)
    else:
        return []

    if focus_skills:
        selected = [item for item in pool if item["skill"] in focus_skills]
        if selected:
            return [(i["exam"], i["skill"], i["category"]) for i in selected]

    if fallback_categories:
        selected = [item for item in pool if item["category"] in fallback_categories]
        if selected:
            return [(i["exam"], i["skill"], i["category"]) for i in selected]

    return [(i["exam"], i["skill"], i["category"]) for i in pool]


def pick_past_part_b_question(
    exam_track: str,
    eligible_skills: List[Tuple[str, str, str]],
    difficulty: str,
    time_minutes: int,
    exclude_titles: List[str],
    preferred_exam: Optional[str] = None,
) -> Optional[StoredGeneratedQuestion]:
    """Selects an authentic past CEED Part B or NIFT CAT question matching track, skill, and exclusions."""
    all_past = load_part_b_past_papers()
    if not all_past:
        return None

    skill_names = {s for _, s, _ in eligible_skills}
    allowed_exams = {"CEED", "NIFT"} if exam_track == "both" else {exam_track.upper()}
    seen_lower = {t.strip().lower() for t in exclude_titles if t.strip()}

    candidates = [
        q for q in all_past
        if q.get("exam") in allowed_exams and q.get("skill") in skill_names
    ]
    if not candidates:
        candidates = [q for q in all_past if q.get("exam") in allowed_exams]
    if not candidates:
        return None

    unseen = [q for q in candidates if q["title"].strip().lower() not in seen_lower]
    pool = unseen if unseen else candidates

    if preferred_exam and any(q.get("exam") == preferred_exam for q in pool):
        pool = [q for q in pool if q.get("exam") == preferred_exam]

    if difficulty not in ("Random", "Mixed"):
        diff_pool = [q for q in pool if q.get("difficulty") == difficulty]
        if diff_pool:
            pool = diff_pool

    weights = [3.0 if q.get("year", 2020) >= 2023 else 1.5 for q in pool]
    chosen = random.choices(pool, weights=weights, k=1)[0]

    target_time = time_minutes if time_minutes > 0 else chosen["time_minutes"]
    split_a = max(2, round(target_time * 0.2))
    split_b = max(4, round(target_time * 0.55))
    split_c = max(2, target_time - split_a - split_b)

    return StoredGeneratedQuestion(
        id=str(uuid.uuid4()),
        title=chosen["title"],
        category=chosen["category"],
        programme_tags=chosen.get("programme_tags", ["Product Design"]),
        archetypes=chosen.get("archetypes", [chosen["skill"]]),
        competencies=chosen.get("competencies", [chosen["skill"], "Visual communication"]),
        difficulty=chosen.get("difficulty", "Medium"),
        time_minutes=target_time,
        total_marks=chosen.get("total_marks", 20),
        scenario=chosen["scenario"],
        subquestions=[SubQuestion(**sq) for sq in chosen["subquestions"]],
        constraints=chosen.get("constraints", []),
        sketching_requirements=chosen.get("sketching_requirements", []),
        visual_sketch_prompt=chosen.get("visual_sketch_prompt", ""),
        visual_negative_prompt=chosen.get("visual_negative_prompt", ""),
        evaluation_rubric=[RubricItem(**r) for r in chosen["evaluation_rubric"]],
        practice_priority=chosen.get("practice_priority", 5),
        priority_reason=chosen.get("priority_reason", f"Official {chosen['exam']} {chosen['year']} past paper prompt."),
        prediction_confidence="High",
        historical_pattern_references=chosen.get("historical_pattern_references", [chosen["paper_ref"]]),
        suggested_time_split=[
            TimeSplitItem(activity="Observation, thumbnail & composition layout", minutes=split_a),
            TimeSplitItem(activity="Primary sketching / form / scene execution", minutes=split_b),
            TimeSplitItem(activity="Shading, annotations & final clean-up", minutes=split_c),
        ],
        generation_mode="category",
        exam_paper_id=None,
        question_order=1,
        is_saved=False,
        model_used="official-past-archive",
        provider_used="archive",
        practice_priority_score=95.0,
        historical_evidence=[chosen["paper_ref"]],
        model_interpretation=f"Verbatim authentic prompt from {chosen['paper_ref']}.",
        low_confidence_warning=None,
        forecast_meta=None,
        image_url=chosen.get("image_url", ""),
        exam_tag=chosen["paper_ref"],
        source_type="past_paper",
        essence_note=f"Authentic Past Paper • {chosen['paper_ref']} ({chosen['skill']})",
        raw_llm_response="",
        created_at=utc_now_iso(),
    )


def build_2027_track_prompt(
    skill_exam: str,
    skill_name: str,
    category: str,
    difficulty: str,
    time_minutes: int,
    recent_titles: List[str],
    avoid_note: str = "",
) -> Tuple[str, Dict[str, Any]]:
    """Builds a crisp, single-focus 2027 prediction prompt modeled verbatim on CEED/NIFT past voice."""
    spec = ESSENCE_2027_SPEC.get((skill_exam, skill_name))
    if not spec:
        spec = ESSENCE_2027_SPEC[("CEED", "Form Sensitivity")]

    all_past = [
        q for q in load_part_b_past_papers()
        if q.get("exam") == skill_exam and q.get("skill") == skill_name
    ]
    anchor_samples = sorted(all_past, key=lambda x: x.get("year", 2020), reverse=True)[:3]
    anchors_text = "\n".join(
        f"- [{a['paper_ref']}] Context: {a['scenario']} | Task: {a['subquestions'][0]['instruction']}"
        for a in anchor_samples
    )

    chosen_seed = random.choice(spec["seed_prompts"])
    default_marks = SKILL_MAP.get(skill_name, {}).get("default_marks", 20 if skill_exam == "CEED" else 30)
    recent_line = ", ".join(recent_titles[:8]) if recent_titles else "None"

    exam_full = "CEED 2027 Part B (IIT Bombay)" if skill_exam == "CEED" else "NIFT 2027 CAT (Creative Ability Test)"
    rubric_items = [RubricItem(criterion=c, marks=m) for c, m in spec["rubric_items"]]
    rubric_sum = sum(r.marks for r in rubric_items)
    if rubric_sum != default_marks and rubric_items:
        scaled = [max(1, round(r.marks * default_marks / rubric_sum)) for r in rubric_items]
        scaled[0] = max(1, scaled[0] + default_marks - sum(scaled))
        rubric_items = [RubricItem(criterion=r.criterion, marks=m) for r, m in zip(rubric_items, scaled)]

    if spec.get("single_task", True):
        subq_rule = f'`subquestions`: EXACTLY ONE item (label "Task", marks {default_marks}) stating the full clear task in genuine {skill_exam} wording. NEVER split a single prompt into "Subquestion A: 2D layout / Subquestion B: 3D view".'
    else:
        half_m = max(8, round(default_marks * 0.4))
        rem_m = default_marks - half_m
        subq_rule = f'`subquestions`: EXACTLY TWO items — label "A" ({half_m} marks) and label "B" ({rem_m} marks) matching the 2-step {skill_exam} Problem Identification format.'

    user_prompt = f"""Write ONE original, exam-authentic {exam_full} question predicted for 2027 as compact JSON.
Target Pillar: {skill_name} (category field must be exact string "{category}")
Total Marks: {default_marks} | Time: {time_minutes} min | Difficulty: {difficulty}

HOW THIS EXAM ACTUALLY PHRASES QUESTIONS (Match this exact simplicity, brevity & openness — NEVER copy subjects):
{anchors_text}

SELECTED 2027 PATTERN TO WRITE A FRESH QUESTION FOR:
{chosen_seed}

STRICT FORMAT RULES FOR {skill_exam}:
- """ + "\n- ".join(spec["format_rules"]) + f"""
- {subq_rule}
- NEVER mash unrelated rules together (e.g., never combine shape kits AND action words; pick ONE clean challenge).
- NEVER force specific colours (like "brass and terracotta") or specific materials unless integral to an upcycling prompt — let the candidate choose freely.
- Avoid repeating recent titles: {recent_line}
{avoid_note}

JSON KEYS RULES:
- `title`: Crisp 4-8 word descriptive exam title.
- `scenario`: 1-2 short plain sentences introducing the setting cleanly.
- `subquestions`: Follow the exact rule above.
- `constraints`: 1-2 crisp exam instructions matching {skill_exam} ({'Use only black/HB-series pencils. Do not use other colours.' if skill_exam == 'CEED' else 'Render neatly using dry colours.'}).
- `sketching_requirements`: 1-2 concise expectations matching the task.
- `visual_sketch_prompt`: 18-28 plain visual words describing ONE concrete sketch example answering this question."""

    split_a = max(2, round(time_minutes * 0.2))
    split_b = max(4, round(time_minutes * 0.55))
    split_c = max(2, time_minutes - split_a - split_b)

    hydration_defaults: Dict[str, Any] = {
        "category": category,
        "programme_tags": ["Product Design"] if "Product" in skill_name or "Form" in skill_name else ["Communication Design"],
        "archetypes": [skill_name],
        "competencies": [skill_name, "2027 Exam Pattern", "Visual communication"],
        "difficulty": difficulty,
        "time_minutes": time_minutes,
        "total_marks": default_marks,
        "practice_priority": 5,
        "priority_reason": spec["essence_summary"],
        "prediction_confidence": "High",
        "historical_pattern_references": [a["paper_ref"] for a in anchor_samples],
        "suggested_time_split": [
            TimeSplitItem(activity="Analyse prompt & rough composition thumbnail", minutes=split_a),
            TimeSplitItem(activity="Execute main drawing / form / composition", minutes=split_b),
            TimeSplitItem(activity="Detailing, contrast, labels & final check", minutes=split_c),
        ],
        "evaluation_rubric": rubric_items,
        "exam_tag": f"{skill_exam} 2027 Predicted • {skill_name}",
        "source_type": "predicted_2027",
        "essence_note": spec["essence_summary"],
        "historical_evidence": [a["paper_ref"] for a in anchor_samples],
    }
    return user_prompt, hydration_defaults


def list_part_b_year_papers_meta() -> List[Dict[str, Any]]:
    """Summarize authentic year-wise Part B (CEED) and CAT (NIFT) sketching papers."""
    all_past = load_part_b_past_papers()
    grouped: Dict[Tuple[str, int], List[Dict[str, Any]]] = {}
    for q in all_past:
        ex = str(q.get("exam") or "").upper()
        yr = q.get("year")
        if ex in ("CEED", "NIFT") and isinstance(yr, int):
            grouped.setdefault((ex, yr), []).append(q)

    out: List[Dict[str, Any]] = []
    for (ex, yr), items in sorted(grouped.items(), key=lambda x: (x[0][0], -x[0][1])):
        total_mins = sum(int(i.get("time_minutes") or 25) for i in items)
        total_marks = sum(int(i.get("total_marks") or 20) for i in items)
        paper_label = "Part B (Drawing & Sketching)" if ex == "CEED" else "CAT (Creative Ability Test)"
        out.append(
            {
                "exam": ex,
                "year": yr,
                "title": f"{ex} {yr} — Official {paper_label}",
                "question_count": len(items),
                "duration_minutes": max(30, total_mins),
                "total_marks": total_marks,
                "categories": [str(i.get("category") or "Drawing") for i in items],
            }
        )
    return out


def build_part_b_year_paper_record(
    exam: str, year: int, paper_id: str
) -> Optional[ExamPaperRecord]:
    """Assemble a complete timed ExamPaperRecord from an authentic (exam, year) Part B/CAT paper."""
    ex = str(exam or "").upper()
    items = [
        q
        for q in load_part_b_past_papers()
        if str(q.get("exam") or "").upper() == ex and int(q.get("year") or 0) == int(year)
    ]
    if not items:
        return None

    now = utc_now_iso()
    questions: List[StoredGeneratedQuestion] = []
    total_mins = 0
    for idx, chosen in enumerate(items, start=1):
        q_mins = max(10, int(chosen.get("time_minutes") or 25))
        total_mins += q_mins
        split_a = max(2, round(q_mins * 0.2))
        split_b = max(4, round(q_mins * 0.55))
        split_c = max(2, q_mins - split_a - split_b)
        questions.append(
            StoredGeneratedQuestion(
                id=f"{paper_id}-q{idx}",
                title=chosen["title"],
                category=chosen["category"],
                programme_tags=chosen.get("programme_tags", ["Product Design"]),
                archetypes=chosen.get("archetypes", [chosen.get("skill", "Drawing")]),
                competencies=chosen.get("competencies", ["Visual communication"]),
                difficulty=chosen.get("difficulty", "Medium"),
                time_minutes=q_mins,
                total_marks=int(chosen.get("total_marks") or 20),
                scenario=chosen["scenario"],
                subquestions=[SubQuestion(**sq) for sq in chosen.get("subquestions", [])],
                constraints=chosen.get("constraints", []),
                sketching_requirements=chosen.get("sketching_requirements", []),
                visual_sketch_prompt=chosen.get("visual_sketch_prompt", ""),
                visual_negative_prompt=chosen.get("visual_negative_prompt", ""),
                evaluation_rubric=[RubricItem(**r) for r in chosen.get("evaluation_rubric", [])],
                practice_priority=int(chosen.get("practice_priority") or 5),
                priority_reason=chosen.get("priority_reason", f"Official {ex} {year} past paper prompt."),
                prediction_confidence="High",
                historical_pattern_references=chosen.get("historical_pattern_references", [chosen.get("paper_ref", f"{ex} {year}")]),
                suggested_time_split=[
                    TimeSplitItem(activity="Analyse prompt & thumbnail layout", minutes=split_a),
                    TimeSplitItem(activity="Primary perspective & human scale sketch", minutes=split_b),
                    TimeSplitItem(activity="Contrast shading, callouts & clean-up", minutes=split_c),
                ],
                generation_mode="category",
                exam_paper_id=paper_id,
                question_order=idx,
                is_saved=False,
                model_used="official-past-archive",
                provider_used="archive",
                practice_priority_score=95.0,
                historical_evidence=[chosen.get("paper_ref", f"{ex} {year}")],
                model_interpretation=f"Verbatim authentic prompt from {chosen.get('paper_ref', f'{ex} {year}')}.",
                low_confidence_warning=None,
                forecast_meta=None,
                image_url=chosen.get("image_url", ""),
                exam_tag=chosen.get("paper_ref", f"{ex} {year}"),
                source_type="past_paper",
                essence_note=f"Authentic Past Paper • {ex} {year} ({chosen.get('skill', 'Sketch')})",
                raw_llm_response="",
                created_at=now,
            )
        )

    paper_label = "Official Part B Paper" if ex == "CEED" else "Official CAT Paper"
    return ExamPaperRecord(
        id=paper_id,
        title=f"{ex} {year} — {paper_label}",
        num_questions=len(questions),
        total_time_minutes=max(30, total_mins),
        difficulty="Mixed",
        paper_strategy="authentic_cat_paper",
        historical_relevance="high",
        programme_focus=["Product Design"] if ex == "CEED" else ["Fashion & Communication"],
        questions=questions,
        status="not_started",
        elapsed_seconds=0,
        warnings=[],
        created_at=now,
    )
