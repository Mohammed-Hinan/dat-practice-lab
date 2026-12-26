"""CEED Part B & NIFT CAT Tracks, Past Papers (2019-2026), and 2027 Core-Essence Engine."""

from __future__ import annotations

import json
import pathlib
import random
import uuid
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple

from .database import utc_now_iso
from .schemas import RubricItem, StoredGeneratedQuestion, SubQuestion, TimeSplitItem

DATA_PATH = pathlib.Path(__file__).resolve().parents[1] / "data" / "part_b_past_papers.json"

# Track Skill Catalogues: skill name -> canonical category + exam metadata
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
        "summary": "Mandatory geometric/numeral kits turned into functional form & verb typography.",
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
            "Distilled from CEED 2020–2026 Q1: IIT Bombay shifted from static character sheets "
            "(2020–21) to dramatic inanimate/animal POVs witnessing an Indian everyday reaction "
            "(security camera 2023, fox POV 2025, chair POV 2026) or 4-frame weight anticipation (2024)."
        ),
        "design_patterns": [
            "Specific low or awkward inanimate/pet POV inside an authentic Indian home, train compartment, craft workshop, or neighbourhood courtyard catching 2–3 characters in a sudden moment of surprise, hurry, or affection.",
            "4-frame character action sequence (like Chinnu 2024) highlighting weight lifting, slippery balance recovery, anticipation, exaggeration, and comic payoff using consistent everyday Indian character design.",
        ],
        "seed_contexts": [
            "Looking up from an overturned earthen matka stand in a dusty veranda as a grandfather tries catching a mischievous goat pulling laundry off a rope.",
            "From the perspective of a brass chai kettle on a train pantry trolley as a sudden brake tilts cups while two sleepy passengers lunge to save their phones.",
            "POV of a potted tulsi plant on a narrow apartment balcony ledge watching two siblings secretly rescue a stuck kite while their grandmother steps out.",
            "Four progressive frames showing an elderly street cobbler trying to thread heavy monsoon tarpaulin onto his rusted umbrella stand during the first gust of wind.",
            "From under a wooden tailor's sewing table looking out as a cat chases a rolling red thread spool across the tailor's ankles while a bride awaits her blouse fitting.",
        ],
        "mandatory_rules": [
            "STRICT CEED MEDIUM RULE: Explicitly instruct 'Use only black/HB-series pencils — no colours allowed'.",
            "State the exact unconventional POV OR 4-frame physical weight constraint unambiguously.",
            "Subquestion A defines the perspective/composition & figure interactions; Subquestion B highlights expressions, proportions & immediate prop context.",
        ],
        "rubric_items": [
            ("POV Perspective, Proportion & Composition", 5),
            ("Character Acting & Facial Expressions", 5),
            ("HB Pencil Line Quality & Tonal Control", 5),
            ("Everyday Environmental Storytelling & Props", 5),
        ],
    },
    ("CEED", "Creativity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q2: Moved beyond simple 10-doodle pages (2020–21) "
            "to rigid surreal transformation rules (Cube-head 2024) and constrained 4-frame "
            "symbol-combination visual stories delivering humour and surprise (2025–2026)."
        ),
        "design_patterns": [
            "Give 6 concrete everyday/geometric visual symbols (e.g., paperclip, half-moon, ladder rung, teacup handle, lightning bolt, megaphone) inside 4 numbered frames; candidates combine specific constraints per frame to narrate a punchy story with title.",
            "Impose ONE playful surreal physical law across human daily life (e.g., shadows detach after 6 PM, or every whisper turns into a floating geometric block) and illustrate 4 diverse titled boxes (Home, Transit, Nature, Street).",
        ],
        "seed_contexts": [
            "4-frame continuous visual story combining 6 bold everyday motifs (safety pin, crescent moon, folded paper boat, key, megaphone, spectacles) using 2 per frame with no repeats and a surprise twist title.",
            "What if human laughter inflated shoes like balloons? Draw 4 distinct titled black-ink vignettes across Human-Human, Human-Pet, Commute, and Classroom situations.",
            "Complete four pre-seeded frames each starting with ONE incomplete geometric curve paired with the mandatory opening word of its punchline title ('Oops...', 'Wait...', 'Almost...', 'Finally...').",
            "What if everyday household appliances had visible moods shaped by simple eyebrows and outlets? Illustrate 4 witty black-ink scenarios in a morning Indian kitchen.",
        ],
        "mandatory_rules": [
            "Use ONLY BLACK pencil/pen; keep all 4 visuals strictly inside neat frames with mandatory crisp titles.",
            "Highlight Originality, Graphical Narrative, and Humour/Surprise — NEVER ask product ergonomics questions here.",
        ],
        "rubric_items": [
            ("Originality & Conceptual Surprise", 5),
            ("Graphical Storytelling & Frame Continuity", 5),
            ("Wit, Humour & Title Punch", 5),
            ("Bold B&W Clarity & Neatness", 5),
        ],
    },
    ("CEED", "Visual Sensitivity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q3: Highly consistent focus on 4 cohesive BLACK-only "
            "wordless iconography sets for Indian public spaces (Hospital 2021, Mela 2022, Zoo 2025, "
            "Science Museum 2026), alternating occasionally with Indian brand identity (IWHA 2023) & display type (2024)."
        ),
        "design_patterns": [
            "Create 4 zero-text, high-contrast BLACK & WHITE icons for a contemporary Indian public institution sharing strict stroke weight, corner radius, and silhouette density.",
            "Design an original visual identity emblem integrating an abbreviation OR render a 6-letter Indian cultural word in a bespoke modular geometric display style.",
        ],
        "seed_contexts": [
            "Indian Maritime Heritage Museum — four zero-text B&W icons for: Ancient Boatbuilding, Monsoon Navigation, Lighthouse Optics, and Underwater Archaeology.",
            "National Mountain Ecology Centre (Himalayas) — four consistent B&W signage icons for: Avalanche Alert Zone, Glacier Melt Observatory, Snow Leopard Habitat Trail, and Herbal Medicinal Flora.",
            "Create an original clean monogram and symbol mark incorporating 'ISLA' for the 'Indian Sign Language Archive', explaining visual resonance briefly.",
            "Construct the word 'Monsoon' (capital M, lowercase rest) using a unified ribbon-fold black-and-white modular geometric display script.",
        ],
        "mandatory_rules": [
            "Enforce strictly BLACK & WHITE icon discipline ('DO NOT use text inside the icons' for icon sets).",
            "Subquestion A specifies the exact 4 icon concepts / emblem + constraints; Subquestion B tests visual consistency & tiny-scale legibility checks.",
        ],
        "rubric_items": [
            ("Consistency of Visual Language & Stroke Weight", 5),
            ("Instant Wordless Communication", 5),
            ("Indian Cultural / Thematic Appropriateness", 5),
            ("Composition, Contrast & Precision", 5),
        ],
    },
    ("CEED", "Form Sensitivity"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q4: Evolved from matching sibling appliances (2020–21) "
            "and sculptural references (2022–24) to direct geometric primitive transformation (Sphere → "
            "Living Room Chair 2026) and playful product characterization (Tea Flask 2025)."
        ),
        "design_patterns": [
            "Transform ONE pure 3D primitive (Hollow Cylinder, Intersecting Cones, Folded Ribbons, Cantilevered Wedge, or Sliced Hemisphere) via cut/deform/repeat rules into a usable domestic appliance or seating piece while preserving primitive essence.",
            "Translate an expressive animal/character posture (e.g., perched kingfisher, curled pangolin, poised heron) or classic brass utensil silhouette into a coherent cordless kitchen gadget or desk task lamp.",
        ],
        "seed_contexts": [
            "Sculpt a cantilevered bedside reading lamp & tray unit starting strictly from TWO intersected Cylinders (modified only by angled slicing, hollowing, and slotting) retaining cylinder essence.",
            "Conceptualise and render an ergonomic portable induction chai kettle inspired by a poised Indian crane silhouette — balancing beak spout pouring, handle grip balance, and stable heating base.",
            "Transform a continuous folded Mobius-style bent plywood ribbon into a compact entryway shoe-changing bench with integrated umbrella slot.",
            "Visualise a matching cordless hand-mixer + countertop dock pairing whose chamfered bevels and vents continue cleanly from a sculptural faceted citrus juicer.",
        ],
        "mandatory_rules": [
            "Specify the exact form source/primitive AND transformation operations allowed (cut, subtract, repeat, taper).",
            "Must test BOTH sculptural aesthetics AND realistic functional usability (switches, grip, stability, tonal shading).",
        ],
        "rubric_items": [
            ("Primitive / Form Essence Fidelity", 5),
            ("Form-Function Integration & Usability", 5),
            ("Component Detailing (Grip, Joint, Controls)", 5),
            ("3D Perspective & Surface Tonal Shading", 5),
        ],
    },
    ("CEED", "Problem Identification"): {
        "essence_summary": (
            "Distilled from CEED 2020–2026 Q5: Shifted sharply in 2025–2026 from listing generic "
            "product flaws (2020 toothbrush) to dual-stakeholder empathy (5 Buyer + 5 Seller 2025) "
            "and structured 'How can we…' framing + 2 distinct practical solution sketches (2026)."
        ),
        "design_patterns": [
            "Present a multi-step Indian everyday journey or civic facility (senior transit, municipal vaccination van, flooded polling booth, street cobbler kiosk) and require 4 'How can we…' statements + pick 1 to draw 2 titled practical solutions.",
            "Dual-stakeholder field breakdown (5 problems for primary worker + 5 for customer/patient/passenger) in a cramped Indian service setting, visually illustrating 2 urgent pain points cleanly.",
        ],
        "seed_contexts": [
            "A visually impaired college student travels daily between her hostel and campus using shared e-rickshaws and foot-overbridges during busy evening rush hours. Write 4 'How can we…' statements + sketch 2 titled solutions for 1 problem.",
            "An elderly street-side flower garland weaver works cross-legged beside a humid temple gate from 5 AM to noon while buyers rush past on scooters. Identify 5 seller problems + 5 buyer problems and illustrate 1 each.",
            "A mobile rural pathology & eye-screening van sets up outside weekly haat bazaars in summer heat. Write 4 'How can we…' statements around privacy, queue shade, sample hygiene, and signage + draw 2 titled fixes.",
            "Students sharing a cramped hostel laundry courtyard during continuous monsoon downpours. Identify 5 distinct systemic bottlenecks visually with crisp diagnostic arrows (solutions not required OR focused on 2 titled interventions).",
        ],
        "mandatory_rules": [
            "For 'How can we...' prompts (2026 style), Subquestion A requires 4 'How can we...' statements; Subquestion B requires picking 1 and drawing 2 titled practical solutions.",
            "Keep stakeholder conflict concrete, Indian, and physical (reach, weight, glare, queue, moisture, language).",
        ],
        "rubric_items": [
            ("Depth & Diversity of Human Insights", 5),
            ("Clarity of 'How Can We' / Stakeholder Framing", 5),
            ("Practical Feasibility of Illustrated Sketches", 5),
            ("Visual Communication & Neat Annotations", 5),
        ],
    },
    ("NIFT", "Product & Ergonomics"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2020–2026: Moved decisively toward combinatorial 'Object × User' "
            "matrices (2026 stool/tap/bicycle × elderly/vendor/police), specialized Indian craft/task "
            "lighting (2025 embroiderer/bed-reader), and circular upcycling from textile scraps (2022)."
        ),
        "design_patterns": [
            "Choose ONE everyday inspiration object (e.g., Origami Fan / Tailor Scissors / Bamboo Basket) and pair with ONE specialized Indian user (Street Potter / Night Watchman / Expectant Mother) in dry colours with exploded callouts.",
            "Design specialized portable work/comfort equipment for 1 of 3 vivid Indian personas OR upcycle post-consumer garment offcuts into structural non-bag home/travel utility with a 50-word rationale.",
        ],
        "seed_contexts": [
            "Pick ONE inspiration (Accordion Shutter / Coconut Scraper / Fishing Net) × ONE user (Monsoon Delivery Rider / Classical Musician Travelling by Train / Postpartum New Mother) and render a functional dry-colour product.",
            "Specialized portable work/seating gear for ONE user: (a) A saree block-printer standing 6 hours at wooden tables, (b) A night-shift toll/hospital security attendant, OR (c) A street corn roaster handling hot charcoal.",
            "Upcycle knotted denim selvedge strips and discarded umbrella spokes into a collapsible modular market organizer or pet shelter — coloured hero view + joinery zoom + 50-word note.",
            "Redesign a roadside sugarcane juice cart / coconut seller push-tool focusing on hygiene, ergonomic pressing lever mechanics, and crisp shading in dry colours.",
        ],
        "mandatory_rules": [
            "Encourage vibrant, controlled dry colours (colour pencils/pastels), clear exploded/callout bubbles, and a short 40–60 word feature rationale.",
            "Ground firmly in realistic mechanical details (no magic electronics).",
        ],
        "rubric_items": [
            ("User Empathy & Inspiration Translation", 12),
            ("Ergonomic Comfort, Joinery & Practicality", 12),
            ("Dry Colour Rendering, Callouts & Feature Note", 11),
        ],
    },
    ("NIFT", "Shape & Typography"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2023–2026: Signature NIFT challenge combining strict non-distorted "
            "2D shape kits (2026 5-shape birdfeeder) or alphanumeric integration (2024 digits 3, 5, 7) "
            "with expressive action typography (2023 adjectives, 2025 verb morphing)."
        ),
        "design_patterns": [
            "Mandatory Geometric Kit (e.g., Semicircle, Equi-triangle, Ring/Donut, Rhombus, Tapered Ribbon) assembled WITHOUT distorting core shapes into a functional desk organizer, planter, or festival lantern in colour.",
            "Expressive Action Typography: Dramatize ONE dynamic physical/sensory verb ('MELT', 'BOUNCE', 'WEAVE', 'SNAP', 'BREATHE') or integrate digits (e.g. '2, 4, 8') into a themed public shelter or café kiosk.",
        ],
        "seed_contexts": [
            "Use ALL 5 exact geometric shapes (Semicircle, Right Triangle, Hexagon ring, Narrow Rectangle, Teardrop) rotated/scaled without distorting geometry to design a desktop stationery & phone station in dry colours.",
            "Creatively integrate numerals 2, 4, and 8 into a shaded colour design of an interactive public drinking-water fountain & dog bowl kiosk in a sunny municipal park.",
            "Visually dramatize the word 'STRETCH' OR 'BALANCE' OR 'RUSTLE' in dry colours so typography mechanics directly communicate tension, weight, and material texture.",
            "Fuse two Indian punctuation/script glyphs with three circles to conceptualize a boutique jewellery display stand in polished brass and terracotta colour tones.",
        ],
        "mandatory_rules": [
            "State clearly whether scaling/rotation is allowed and enforce that shapes/numerals remain visually recognizable.",
            "Require colour pencil rendering showing depth, shadow, and callouts.",
        ],
        "rubric_items": [
            ("Fidelity to Shape / Numeral Constraints", 10),
            ("Structural / Conceptual Cleverness", 10),
            ("Colour Contrast & Execution Crispness", 10),
        ],
    },
    ("NIFT", "Scene & Perspective"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2019–2026: Focuses on lively multi-figure Indian spaces with "
            "structural/natural framing devices (tree branches 2022, single window beam 2019, mezzanine bridge "
            "2024) or atmospheric seasonal contrast (smog-to-monsoon 2023)."
        ),
        "design_patterns": [
            "Draw and colour a bustling Indian cultural/transit environment seen through a clear architectural or natural foreground frame (train window, temple archway, bangle stall rack, or metro escalator) with 4+ distinct figures.",
            "Contrast two opposite moods/micro-climates in one panoramic street composition using bold warm-vs-cool dry colour transitions and clear ground shadows.",
        ],
        "seed_contexts": [
            "Seen from inside an anchored wooden boat looking toward the ghats during early morning winter mist as flower sellers, tea vendors, and bathers move across sunlit stone steps.",
            "View through the open shutter window of a local tea-and-bakery corner on a rainy afternoon — warm steaming kettle inside contrasting cool blue wet street umbrellas outside.",
            "An elevated view from the upper terrace of a traditional Rajasthani block-printing courtyard showing wet dyed fabric banners drying overhead while artisans stir indigo vats below.",
            "Peak-hour auto-rickshaw stand outside a bustling hospital gate seen from a pedestrian foot-overbridge, capturing diverse body postures, light direction, and urban textures.",
        ],
        "mandatory_rules": [
            "Require at least 4 distinct active human figures with believable scale across foreground, midground, and background.",
            "Emphasize dry-colour light temperature, textures, and directional cast shadows.",
        ],
        "rubric_items": [
            ("Perspective Geometry & 3-Layer Depth", 10),
            ("Human Proportions, Poses & Action", 10),
            ("Colour Mood, Directional Light & Textures", 10),
        ],
    },
    ("NIFT", "Poster & Surface Design"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2021–2024: Combines persuasive dual-metaphor awareness posters "
            "with short slogans (2023–24), repeat luxury packaging/apparel surface patterns (2021–22), "
            "and commemorative object/trophy styling (2022)."
        ),
        "design_patterns": [
            "Social / Behavioural Campaign Poster combining a disciplined 3-colour visual metaphor + punchy 5-word slogan targeting real Indian urban challenges (microplastics, urban heat trees, helmet apathy, noisy streets).",
            "Seamless Repeat Surface/Packaging Pattern for an artisanal Indian craft/tea/homeware brand + small 3D product wrap thumbnail + palette justification note.",
        ],
        "seed_contexts": [
            "Design a limited-palette awareness poster for 'Turn Off Idling Engines at Red Lights' merging an iconic traffic/exhaust visual metaphor with crisp hand-lettered slogan.",
            "Create a seamless botanical-geometric repeat pattern for reusable festive tin packaging of Assam orthodox tea, showing a flat pattern square + wrapped hexagonal tin preview + palette note.",
            "Sculptural desk trophy / memento in dry colours honouring 'Community Tree Protectors & Urban Gardeners', blending warm wood, copper/brass sheen, and organic leaf symmetry.",
            "Design a lively weekend 'Repair & Swap Fair' neighbourhood poster showcasing household items getting second lives through bright graphic iconography.",
        ],
        "mandatory_rules": [
            "Enforce disciplined colour count (3–4 deliberate hues), clear focal hierarchy, and original headline/metaphor (ban generic Earth-in-hands clichés).",
        ],
        "rubric_items": [
            ("Originality of Metaphor / Motif System", 12),
            ("Layout Hierarchy, Repeat & Lettering", 9),
            ("Colour Discipline & Presentation Craft", 9),
        ],
    },
    ("NIFT", "Sequential Storytelling"): {
        "essence_summary": (
            "Distilled from NIFT CAT 2019–2022 & 2024: Emphasizes time-lapse organic/material/fabric "
            "metamorphosis (4 stages: apple rot 2022, wet T-shirt drying 2020), satirical 3-panel comics "
            "(monuments 2021), and rich Indian proverb illustrations (2019)."
        ),
        "design_patterns": [
            "4-Stage Material/Natural Transformation showing physical texture, colour shift, moisture/smoke, and lighting progression across a fixed object and environment.",
            "3-Panel Cultural Twist / Proverb Scene rendering an Indian idiom or unexpected object viewpoint across tight visual panels with expressive character pacing.",
        ],
        "seed_contexts": [
            "Four consecutive colour panels tracking an earthen clay kulhad cup's journey — wet spinning grey potter's clay → kiln-fired glowing terracotta → steaming masala chai in winter hands → crushed back into garden soil.",
            "Four sequential scenes showing a crisp folded cotton kite caught high in a neem tree weathering bright afternoon sun, evening breeze, monsoon drizzle, and playful bird nesting.",
            "Three-panel comic sequence depicting an antique brass alarm clock and a sleek smartwatch competing over one sleepy college student during exam week.",
            "Full-page imaginative colour scene illustrating 'Out of Sight, Out of Mind' OR 'Necessity is the Mother of Invention' inside a bustling Indian railway sleeper coach.",
        ],
        "mandatory_rules": [
            "Specify exact panel count (3 panels or 4 stages) and track clear visual/textural shift from panel to panel.",
        ],
        "rubric_items": [
            ("Visual Transformation / Narrative Flow", 10),
            ("Material Texture, Light & Colour Shifts", 10),
            ("Creativity, Climax & Neatness", 10),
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
        # Interleave CEED and NIFT evenly so balanced batches naturally alternate exams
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

    # Slightly favor recent papers (2022-2026) while keeping full 2019-2026 diversity
    weights = [3.0 if q.get("year", 2020) >= 2023 else 1.5 for q in pool]
    chosen = random.choices(pool, weights=weights, k=1)[0]

    # Adapt time split smoothly if candidate chose a custom sprint duration (e.g. 15 min)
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
    """Builds a high-precision 2027 exam prediction prompt grounded on CEED/NIFT 2019-2026 core essence."""
    spec = ESSENCE_2027_SPEC.get((skill_exam, skill_name))
    if not spec:
        spec = ESSENCE_2027_SPEC[("CEED", "Form Sensitivity")]

    all_past = [
        q for q in load_part_b_past_papers()
        if q.get("exam") == skill_exam and q.get("skill") == skill_name
    ]
    anchor_samples = sorted(all_past, key=lambda x: x.get("year", 2020), reverse=True)[:3]
    anchors_text = "\n".join(
        f"- {a['paper_ref']}: {a['title']} — {a['scenario'][:130]}"
        for a in anchor_samples
    )

    chosen_pattern = random.choice(spec["design_patterns"])
    chosen_seed = random.choice(spec["seed_contexts"])
    default_marks = SKILL_MAP.get(skill_name, {}).get("default_marks", 20 if skill_exam == "CEED" else 30)
    half_marks = max(5, default_marks // 2)
    rem_marks = max(5, default_marks - half_marks)
    recent_line = ", ".join(recent_titles[:8]) if recent_titles else "None"

    exam_full = "CEED 2027 Part B (IIT Bombay)" if skill_exam == "CEED" else "NIFT 2027 CAT (Creative Ability Test)"
    rubric_items = [RubricItem(criterion=c, marks=m) for c, m in spec["rubric_items"]]
    rubric_sum = sum(r.marks for r in rubric_items)
    if rubric_sum != default_marks and rubric_items:
        scaled = [max(1, round(r.marks * default_marks / rubric_sum)) for r in rubric_items]
        scaled[0] = max(1, scaled[0] + default_marks - sum(scaled))
        rubric_items = [RubricItem(criterion=r.criterion, marks=m) for r, m in zip(rubric_items, scaled)]

    user_prompt = f"""Write ONE authentic, highly probable {exam_full} examination question predicted for 2027, returned as compact JSON.
Target Pillar: {skill_name} (exact category field string: "{category}")
2027 Core Essence Trend: {spec['essence_summary']}
Chosen 2027 Structural Pattern: {chosen_pattern}
Concrete Fresh Indian / Universal Topic Seed: {chosen_seed}
Recent Past-Year Anchors (Assess their essence & voice ONLY — NEVER copy their characters, objects, or stories):
{anchors_text}
Time: {time_minutes} min | Marks: {default_marks} (Part A: {half_marks} marks, Part B: {rem_marks} marks) | Difficulty: {difficulty}
Mandatory Exam Rules for {skill_exam} ({skill_name}):
- """ + "\n- ".join(spec["mandatory_rules"]) + f"""
Avoid repeating recent titles: {recent_line}
{avoid_note}

OUTPUT JSON RULES:
- `title`: Crisp 4-8 word descriptive exam title matching this topic.
- `scenario`: 1-3 vivid plain-English sentences setting up the fresh context (ZERO cliché adjectives like "sweltering", "relentless", "stakeholder optimization").
- `subquestions`: Exactly 2 parts (label "A" [{half_marks} marks], label "B" [{rem_marks} marks]) reflecting the exact {skill_exam} question format above.
- `constraints`: 2 crisp exam constraints strictly matching {skill_exam} ({'black/HB pencil only, no colour' if skill_exam == 'CEED' else 'dry colours & presentation clarity'}).
- `sketching_requirements`: 2 specific drawing requirements for this exact task.
- `visual_sketch_prompt`: 18-30 plain visual words describing ONLY one drawn solution/scene answering this question (exact objects, camera angle, posture, medium)."""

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
            TimeSplitItem(activity="Analyse prompt essence & rough thumbnail", minutes=split_a),
            TimeSplitItem(activity="Execute main sketch / form / composition", minutes=split_b),
            TimeSplitItem(activity="Detailing, contrast, labels & final check", minutes=split_c),
        ],
        "evaluation_rubric": rubric_items,
        "exam_tag": f"{skill_exam} 2027 Predicted • {skill_name}",
        "source_type": "predicted_2027",
        "essence_note": spec["essence_summary"],
        "historical_evidence": [a["paper_ref"] for a in anchor_samples],
    }
    return user_prompt, hydration_defaults
