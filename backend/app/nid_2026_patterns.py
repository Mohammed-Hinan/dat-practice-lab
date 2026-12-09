"""NID M.Des 2026 Prelims Reference Corpus, Topper Answer Sheet Grammars, and 2027 Forecast Engine Helpers.

Grounded directly in the five real NID M.Des 2026 DAT Prelims questions (Q1-Q5) and
AIR-2 (Lokesh) answer sheets:
- Q1 (A+B): Micro-Personal Care (80yo grandmother 5-6hr journey) -> Macro-Civic Infrastructure (NHAI senior amenities)
- Q2: First-Person Sudden Human Crisis (old man dizzy & falls in public garden -> 4 initiatives)
- Q3: Open Cultural Mystery Observation (Chandru doing an unusual local market activity -> A/B/C)
- Q4 (A+B): Philosophical Human-Object Extension (real-scale functional study + personal visual metaphor extension)
- Q5: Shared-Space Social Friction -> 5 named Behavioural Signages altering user behaviour
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Set, Tuple


# ---------------------------------------------------------------------------
# 1. Authentic NID M.Des 2026 Questions & Topper Answer Sheet Analysis
# ---------------------------------------------------------------------------

NID_2026_BENCHMARK_QUESTIONS: List[Dict[str, Any]] = [
    {
        "q_num": "Q1 (A & B)",
        "pattern_id": "P1_MICRO_TO_MACRO",
        "title": "80-Year-Old Grandmother Highway Journey & NHAI Senior Amenities",
        "exact_prompt": (
            "You are traveling with your 80 yrs old grandmother and the journey is five to six hours long.\n"
            "A) List down daily-used items that you will carry with you for your grandmother's convenience. "
            "Draw any one object that you listed down.\n"
            "B) According to the National Highways Authority of India (NHAI), what amenities should be "
            "provided for senior citizens during highway travel? List any five such amenities designed for "
            "their convenience and illustrate any one of them."
        ),
        "why_nid_not_ceed": (
            "Instead of asking to 'invent an ergonomic elderly travel gadget', Part A asks you to notice "
            "ordinary daily-use items and pick one meaningful object, while Part B escalates the same trip "
            "into real Indian civic infrastructure (NHAI highway amenities)."
        ),
        "answer_concept": (
            "Part A chose 'HOME UTENSILS' (stainless-steel tiffin carrier + steel tumbler) because familiar "
            "home food and 'ghar ka paani' provide deep emotional comfort. Part B chose 'SUPPORTING HANDLES "
            "& RAILINGS FOR WASHROOMS' across highway lay-by, approach ramp, and interior toilet stall."
        ),
        "answer_visual_grammar": (
            "1A: Bold crimson/magenta backdrop block behind a large diagonal metallic-shaded tiffin + tumbler, "
            "warm portrait of grandmother, creative hand-lettered title ('H' drawn as a house), and 3 usage "
            "vignettes with brief emotional captions. 1B: Multi-scale spatial layout (car parked at ramp -> "
            "elder gripping corridor handrail -> interior commode grab bar) with one lime-yellow highlighter accent."
        ),
        "forbidden_overlap_terms": [
            "grandmother", "80 yrs", "five to six hours", "nhai", "national highways authority",
            "highway travel", "home utensils", "tiffin", "supporting handles", "washrooms",
        ],
    },
    {
        "q_num": "Q2",
        "pattern_id": "P2_CIVIC_CRISIS_INITIATIVES",
        "title": "Dizzy Old Man Collapses in Public Garden — Four Initiatives",
        "exact_prompt": (
            "In a public garden, an old man is walking in front of you. Suddenly he felt dizzy and fell down "
            "on the ground. Illustrate four initiatives that helped you to handle this situation effectively & "
            "describe each initiative."
        ),
        "why_nid_not_ceed": (
            "No product design brief or twist comic—drops the student into a real-life human emergency "
            "to test empathy, civic presence of mind, prioritisation, and visual storytelling."
        ),
        "answer_concept": (
            "1. QUICK MEDICAL ASSESSMENT (heartbeat, wrist pulse, eye check, breathing), "
            "2. WAKE UP ACTIONS (rubbing feet & splashing water), "
            "3. CONTACTING & MEDICAL (calling home & walking him to clinic), "
            "4. ELECTROLYTE SOLUTION (giving oral hydration)."
        ),
        "answer_visual_grammar": (
            "2x2 pencilled square boxes with corner tick overhangs. Panel 1 uses a 4-corner picture-in-picture "
            "multi-inset around the central collapsed figure. Panels 2 & 3 use diagonal slash splits to "
            "pack two simultaneous actions into one box. Panel 4 uses a close-up care shot + symbolic icons "
            "(lightning bolt, + +). ALL-CAPS coral-red underlined titles + 1-2 line captions."
        ),
        "forbidden_overlap_terms": [
            "public garden", "old man", "dizzy", "fell down", "quick medical assessment",
            "rubbing feet", "electrolyte", "wake up actions",
        ],
    },
    {
        "q_num": "Q3",
        "pattern_id": "P3_OPEN_CULTURAL_MYSTERY",
        "title": "Chandru in the Local Market — Rare Everyday Activity",
        "exact_prompt": (
            "Chandru is doing something interesting. This activity doesn't happen very often & You see this "
            "in the local market.\n"
            "A) What Chandru is doing?\n"
            "B) Why it is important do this?\n"
            "C) What's so special about this activity"
        ),
        "why_nid_not_ceed": (
            "Leaves a deliberate narrative mystery rather than spelling out a fixed scene. Tests cultural "
            "memory of Indian local streets, independent interpretation, and atmospheric drawing."
        ),
        "answer_concept": (
            "Chandru pulling long-arc aerated 'meter chai' between two steel tumblers at a bustling market tea stall—"
            "aerating/cooling boiling tea evenly while turning ordinary craft into kinetic street theatre."
        ),
        "answer_visual_grammar": (
            "Full-bleed monochrome graphite/fineliner vertical rectangular scene with rich 3-tier depth: "
            "foreground boy with fruit bag + street dog + painted counter, midground Chandru pulling a flowing "
            "S-curve arc of chai beside stove/kettle, background mesmerized bystanders, tarp canopy, "
            "nimbu-mirchi charm, and hanging price tags."
        ),
        "forbidden_overlap_terms": [
            "chandru", "local market", "meter chai", "tea stall", "pulling tea", "doesn't happen very often",
        ],
    },
    {
        "q_num": "Q4 (A & B)",
        "pattern_id": "P4_OBJECT_EXTENSION_STORY",
        "title": "Product as an Extension of Ourselves — Real Scale & Visual Connection",
        "exact_prompt": (
            "A) In a consumer driven world there are numerous products around us that we often use & interact with. "
            "These products come in different shapes, sizes & functionality. While interacting with these products "
            "they ultimately become an extension of ourselves in our life. Draw one such product in correct size and "
            "proportion that became an extension of you. Highlighting its functionality and writing down why this "
            "product you chose.\n"
            "B) Illustrated & visually show how this product became an extension of you. Highlighting it's "
            "functionality and how it connects with you."
        ),
        "why_nid_not_ceed": (
            "Reflective and deeply personal: lets the student choose any real everyday object from their life, "
            "proving honest physical scale in Part A and poetic/visual emotional connection in Part B."
        ),
        "answer_concept": (
            "Chose a humble PENCIL HOLDER (pencil extender, 6.5 inches) that extends worn-down pencil stubs so "
            "they aren't wasted. Part B connects its function (holding onto worn stubs) to the candidate's own "
            "habit of holding onto old childhood keepsakes as memoirs of his journey."
        ),
        "answer_visual_grammar": (
            "4A: Diagonal 3/4 hero with explicit real-world dimension arrows ('6.5 inches'), hollow block "
            "hand-lettered title with single mint/teal marker drop-shadow, ergonomic hand grip ('EASY TO HOLD'), "
            "orthographic elevation bar, standing view, and zoomed 'LOCKING MECHANISM' arrow + padlock icon. "
            "4B: Object-as-architecture collage—panel borders are literally drawn as interlocking pencil holders! "
            "Center self-portrait drawing at desk surrounded by 6 memory vignettes + bottom-right open palm holding "
            "tiny pencil stubs + 3-line personal reflection."
        ),
        "forbidden_overlap_terms": [
            "consumer driven world", "extension of ourselves", "extension of you", "pencil holder",
            "pencil extender", "6.5 inches", "locking mechanism", "pencil stubs",
        ],
    },
    {
        "q_num": "Q5",
        "pattern_id": "P5_BEHAVIOURAL_SEMIOTICS",
        "title": "Narrow Street Pedestrian–Cyclist Conflict — Five Behavioural Signages",
        "exact_prompt": (
            "In narrow streets, pedestrians and cyclists, often use the same pathway which leads to situations "
            "like conflict, confusion & chaos. Design five behavioural signages while being in transit. Aiming to "
            "alter the user behaviour. Give title to the 5 different behavioural signages that you're altering and "
            "describe it."
        ),
        "why_nid_not_ceed": (
            "Targets human attitude and value change ('Patience', 'Discipline', 'Respect', 'Mutual Understanding') "
            "rather than dry regulatory road arrows or speed numbers."
        ),
        "answer_concept": (
            "Five named signs: PATIENCE (cyclist riding on a snail to slow down), DISCIPLINE (no wheelie stunts), "
            "RESPECT (yield to elders & children), MUTUAL UNDERSTANDING (two people holding hands with empathy rings), "
            "KEEP LEFT (bicycle with directional arrow)."
        ),
        "answer_visual_grammar": (
            "Five pencilled square boxes with corner tick overhangs (2x2 top + 1 centered bottom). Inside each box, "
            "bold black ink silhouettes use clever visual metaphors inside standardized sign geometry (warning triangle / "
            "prohibition circle) drawn in ONE vibrant traffic-orange marker accent, with ALL-CAPS orange-underlined "
            "behavioural titles and 1-2 line descriptions below."
        ),
        "forbidden_overlap_terms": [
            "narrow streets", "pedestrians and cyclists", "same pathway", "conflict, confusion & chaos",
            "patience", "mutual understanding", "snail", "wheelie",
        ],
    },
]


# ---------------------------------------------------------------------------
# 2. Five Authentic NID M.Des 2027 Forecast Patterns + 70+ Fresh Scenario Seeds
# ---------------------------------------------------------------------------

NID_2027_PATTERN_SPECS: Dict[str, Dict[str, Any]] = {
    "P1_MICRO_TO_MACRO": {
        "pattern_id": "P1_MICRO_TO_MACRO",
        "diversity_bucket": "empathy_civic",
        "label": "Care Journey & Public Facilities (2-Part)",
        "category": "Problem identification",
        "inspired_by_2026": "2026 Q1 (Grandmother NHAI) & 2025 Women Public Transport Safety",
        "nid_vs_ceed_note": (
            "Connects personal care or everyday commuter experience to real Indian public facilities."
        ),
        "structure_guide": (
            "Choose ONE of these two formats naturally (vary across generations):\n"
            "Format A (Care Trip -> Public Body): 1-2 short plain sentences placing the student with a family member/friend -> "
            "Subquestion A: list daily items carried for convenience and draw any one; "
            "Subquestion B: ask what 5 facilities a real Indian public body (Indian Railways, Metro Rail, City Heat Plan, Airport, Hospital, Bus Stand) should provide, and draw one.\n"
            "Format B (Lived Difficulty -> Ideas): Subquestion A: from real-life observation, list 5 specific difficulties faced by a specific everyday group in public spaces; "
            "Subquestion B: illustrate 1-2 practical ideas that would improve their daily experience."
        ),
        "fresh_2027_seeds": [
            "going with a deaf cousin on an overnight sleeper train -> Indian Railways accessibility facilities",
            "taking a visually-impaired aunt to a busy government hospital -> hospital access facilities",
            "guiding a grandparent from a village through a big city metro station -> Metro Rail commuter facilities",
            "staying with an expectant sister in a cyclone warning shelter -> municipal relief shelter facilities",
            "visiting an old heritage monument with a friend in a wheelchair -> heritage site access facilities",
            "waiting four hours at a state bus stand with a small child in summer -> bus stand family facilities",
            "spending a hot May afternoon with a father driving a city cab -> city Heat-Action Plan worker facilities",
            "five everyday difficulties elderly shoppers face in crowded weekly street markets -> practical street improvements",
            "five difficulties late-shift nurses and women commuters face waiting for night buses -> safer transit ideas",
            "five difficulties school children with heavy bags face crossing busy suburban railway footbridges -> safe crossing ideas",
        ],
    },
    "P2_CIVIC_CRISIS_INITIATIVES": {
        "pattern_id": "P2_CIVIC_CRISIS_INITIATIVES",
        "diversity_bucket": "empathy_civic",
        "label": "Sudden Moment Initiatives / Everyday Friction Audit",
        "category": "Design aptitude",
        "inspired_by_2026": "2026 Q2 (Garden Collapse Initiatives) & 2019 Hot Mug Problems",
        "nid_vs_ceed_note": (
            "Tests presence of mind in an unscripted everyday moment OR sharp observation of hidden daily troubles."
        ),
        "structure_guide": (
            "Choose ONE of these two formats naturally:\n"
            "Format A (Sudden Moment): 2 short plain sentences putting 'you' in an unexpected everyday incident (NO dizzy old man in garden!) -> "
            "Subquestion A: illustrate 4 quick initiatives that helped handle the situation; Subquestion B: give a title and short description for each.\n"
            "Format B (Everyday Struggle Observation): Ask the student to picture someone doing a familiar daily action -> "
            "Subquestion A: sketch 5 distinct small problems they run into while doing it and describe each briefly; Subquestion B: sketch one clever low-cost fix."
        ),
        "fresh_2027_seeds": [
            "a five-year-old child gets separated from parents at a crowded evening festival fair (4 initiatives)",
            "sudden heavy rain floods a road underpass trapping a scooter rider and school kids (4 initiatives)",
            "a stray puppy gets tangled in leftover kite string near a busy road crossing (4 initiatives)",
            "a food delivery rider faints from summer heat outside your gate at 2 PM (4 initiatives)",
            "a blind commuter's folding cane falls into the gap on a crowded train platform (4 initiatives)",
            "a burst street water pipe starts flooding a small ground-floor neighbourhood library (4 initiatives)",
            "picture someone carrying three hot tea glasses and snacks through a crowded train coach -> 5 problems + 1 fix",
            "picture an elderly person trying to cut vegetables or open sealed medicine strips with wet hands -> 5 problems + 1 fix",
            "picture someone bathing a restless toddler or washing heavy blankets in a tiny bathroom -> 5 problems + 1 fix",
            "picture a street ironing vendor working through afternoon heat and tangled cords -> 5 problems + 1 fix",
        ],
    },
    "P3_OPEN_CULTURAL_MYSTERY": {
        "pattern_id": "P3_OPEN_CULTURAL_MYSTERY",
        "diversity_bucket": "observation_drawing",
        "label": "Unspoken Local Character Mystery (A / B / C)",
        "category": "Drawing",
        "inspired_by_2026": "2026 Q3 (Chandru in Local Market A/B/C)",
        "nid_vs_ceed_note": (
            "Leaves an intriguing mystery without naming the activity—forcing cultural recall, scene drawing, and meaning-making."
        ),
        "structure_guide": (
            "Open mystery prompt in plain English + 3 short subquestions (A, B, C):\n"
            "- Scenario: Name an ordinary Indian person (NEVER Chandru!) doing something interesting that doesn't happen often in a specific Indian place (NOT 'local market'!). Do NOT name the activity.\n"
            "- Subquestion A: Draw the scene and write what [Name] is doing.\n"
            "- Subquestion B: Why is it important to do this?\n"
            "- Subquestion C: What is so special about this activity?"
        ),
        "fresh_2027_seeds": [
            "Meenakshi on riverside temple steps early morning before a festival",
            "Raghav on a flat house terrace on a breezy afternoon right before monsoon rains",
            "Savitri outside a quiet old-city courtyard workshop on a winter morning",
            "Irfan near an old railway level-crossing gate during quiet evening hours",
            "Babu sitting under a village banyan tree once every two weeks",
            "Kaveri along a rocky coastal fishing harbour wall just after sunrise",
            "Harpreet inside a busy community kitchen verandah mid-morning",
            "Lakshmi beside an old stone stepwell on a quiet Sunday morning",
            "Shankar in a narrow carpentry alley behind old wooden houses",
            "Farida under an old verandah arch during a quiet afternoon lull",
        ],
    },
    "P4_OBJECT_EXTENSION_STORY": {
        "pattern_id": "P4_OBJECT_EXTENSION_STORY",
        "diversity_bucket": "object_craft",
        "label": "Personal Object Scale (A) + Life Connection / Form Study (B)",
        "category": "Product sketch",
        "inspired_by_2026": "2026 Q4 (Extension of You) & 2023-24 Proportion/Inspiration Studies",
        "nid_vs_ceed_note": (
            "Tests honest real-world proportion, functional understanding, and personal meaning or form inspiration without rigid engineering jargon."
        ),
        "structure_guide": (
            "Choose ONE of these formats naturally:\n"
            "Format A (Personal Object A+B): 2 plain sentences reflecting on everyday objects -> Subquestion A: pick ONE personal object from your routine, draw it in true size and proportion, show how it works, and why you chose it; Subquestion B: visually illustrate how it connects with your daily life or habits.\n"
            "Format B (Nature/Craft Form + Everyday Product): Ask to choose an everyday household or travel item and redesign it inspired by one traditional Indian craft or natural form -> Subquestion A: draw the inspired form in true proportion with functional details; Subquestion B: show it in everyday use."
        ),
        "fresh_2027_seeds": [
            "everyday objects we keep repairing instead of throwing away (student chooses object: scale + personal story)",
            "small ordinary things tucked inside a daily bag or pocket that quietly help us out (student chooses object)",
            "old family tools or kitchen items passed down that still feel better than new ones (student chooses object)",
            "simple analog tools for measuring, cutting, or marking that we still trust over apps (student chooses object)",
            "familiar objects near home doors—keys, bells, latches—that tell us we are home (student chooses object)",
            "humble tailoring, gardening, or repair hand tools that turn quiet effort into useful craft (student chooses object)",
            "a compact lunch box or water carrier inspired by traditional earthen pottery or folded banana leaves",
            "an easy-to-hold desk organizer or study lamp inspired by woven cane baskets or origami folds",
        ],
    },
    "P5_BEHAVIOURAL_SEMIOTICS": {
        "pattern_id": "P5_BEHAVIOURAL_SEMIOTICS",
        "diversity_bucket": "visual_comm",
        "label": "Behavioural Signages / Visual Fact Graphics / Book Covers",
        "category": "Logos, Symbols & Signs",
        "inspired_by_2026": "2026 Q5 (5 Behavioural Signages) & 2025 Graphic Fact / 2022 Book Cover",
        "nid_vs_ceed_note": (
            "Tests instant visual communication across language barriers—through behaviour-nudging signs, bold shape metaphors, or graphic covers."
        ),
        "structure_guide": (
            "Choose ONE of these 3 distinct visual-communication formats (NEVER repeat the same format twice in a row!):\n"
            "Format A (5 Behavioural Signages): 2 plain sentences about a shared space clash (NEVER pedestrians/cyclists!) -> A: design 5 behavioural signs to improve how people behave; B: name the attitude/behaviour each sign changes and describe it.\n"
            "Format B (Visual Fact Without Words): State one striking, real everyday contrast/fact in India (e.g., screen time vs outdoor play, overflowing dustbins vs repair culture, empty water pots vs leaking taps) -> Subquestion A: communicate this fact using ONLY simple shapes, diagrams, or graphics so anyone gets it at a glance; Subquestion B: write 2 sentences explaining your visual metaphor.\n"
            "Format C (Book Cover or Civic Emblem): Ask to design a full book cover (front, spine, back) OR a wordless emblem + 2 everyday applications for a local community initiative."
        ),
        "fresh_2027_seeds": [
            "a crowded metro train door where rushing boarders block people getting off (5 behavioural signs)",
            "a busy government hospital waiting hall where loud phone calls and litter upset patients (5 behavioural signs)",
            "a morning park walkway shared by slow elders, fast runners, and pet walkers (5 behavioural signs)",
            "a college canteen counter where line-cutting and food waste frustrate staff (5 behavioural signs)",
            "more homes own multiple glowing screens than bookshelves or indoor plants -> show this fact with simple shapes at a glance",
            "tons of repairable old appliances sit forgotten in drawers while streets fill with e-waste -> simple graphic metaphor",
            "millions of litres of clean drinking water used to wash vehicles while dry villages wait for tankers -> instant graphic contrast",
            "design a front, back, and spine book cover for 'Letters From a Small Railway Station' or 'The Repairman's Notebook'",
            "design a clean black-and-white emblem and 2 real uses for a neighbourhood seed-sharing and rooftop garden club",
        ],
    },
    "P6_VISUAL_HOW_TO_GUIDE": {
        "pattern_id": "P6_VISUAL_HOW_TO_GUIDE",
        "diversity_bucket": "story_process",
        "label": "Wordless Step-by-Step Visual Guide (4–6 Frames)",
        "category": "Storyboard",
        "inspired_by_2026": "2025 Paper Plane for 7-Year-Old & 2022 First-Time Online Guide",
        "nid_vs_ceed_note": (
            "Asks you to teach a practical physical or digital process purely through clear visual steps for a child, elder, or first-time user."
        ),
        "structure_guide": (
            "Direct, warm visual-instruction prompt:\n"
            "- Scenario: 1-2 short plain sentences naming who needs to learn an everyday task without reading long text.\n"
            "- Subquestion A: In 5 simple, engaging drawings, show step by step how to do it so they can follow completely on their own.\n"
            "- Subquestion B: Briefly note what visual cues (hands, arrows, size comparisons) make the steps unmistakable."
        ),
        "fresh_2027_seeds": [
            "show an eight-year-old child how to plant a sapling in an old earthen pot in five simple drawings without written help",
            "show a grandmother who has never used a smartphone how to send a voice note and photo to her grandchild in five clear steps",
            "show a first-time train traveller how to read a platform coach-position board and find their berth in five clear frames",
            "show a seven-year-old how to fold a simple newspaper cap or paper boat in five easy-to-follow visual steps",
            "show a small shopkeeper how to separate wet kitchen waste from dry paper/plastic at closing time in five wordless illustrations",
            "show a child how to tie a loose saree/cloth sling or simple reef knot safely to carry books in five visual steps",
            "show a first-time user at a public drinking-water ATM or bus ticket machine how to collect water/ticket in five simple frames",
            "show a teenager cooking a simple safe evening snack (like roasted poha or lemon water) step by step without using gas",
        ],
    },
    "P7_SINGLE_PROP_LATERAL_CRAFT": {
        "pattern_id": "P7_SINGLE_PROP_LATERAL_CRAFT",
        "diversity_bucket": "object_craft",
        "label": "Single-Prop Value Teaching / Material Craft / Wonder Material",
        "category": "Creativity",
        "inspired_by_2026": "2025 Saree as Grade-1 Prop, 2024 Terracotta/Bamboo, 2025 Wonder Material",
        "nid_vs_ceed_note": (
            "Classic NID lateral thinking: either teach abstract human values using ONE humble prop, craft something from 2 local materials, or invent from material properties."
        ),
        "structure_guide": (
            "Choose ONE of these 3 classic NID creativity formats:\n"
            "Format A (Single-Prop Teaching): You are teaching young kids/students. Using ONLY [one ordinary object] as a prop, illustrate activities that teach any two of these values: teamwork, courage, patience, honesty, kindness -> describe each activity simply.\n"
            "Format B (2 Local Materials + 6 Making Steps): From terracotta, bamboo, jute, cotton cloth, or tin, pick any two and design a useful everyday object -> A: draw it; B: show/explain how you would make it in 6 simple steps.\n"
            "Format C (Wonder Material): Imagine a material that has 3 unusual properties (e.g., bends like rubber, cools on contact, dissolves safely in soil) -> design a useful product making full use of those properties."
        ),
        "fresh_2027_seeds": [
            "teaching a Grade 2 class using ONLY an ordinary cotton dupatta as a prop to teach two values from: teamwork, patience, courage, sharing",
            "teaching outdoor summer camp kids using ONLY a stainless-steel tiffin box and rope to teach trust or problem-solving",
            "using ONLY a single sheet of daily newspaper in a workshop to teach two ideas from: balance, reuse, listening, unity",
            "choose any two from bamboo, terracotta clay, coir rope, and scrap wood -> design a useful balcony item and explain how to make it in 6 steps",
            "choose any two from handmade paper, brass wire, and old cotton sari cloth -> design a handy everyday item and explain 6 making steps",
            "imagine a natural material made from rice husk that is light as cork, waterproof, and smells faintly of warm straw -> design a product using these traits",
            "imagine a fabric woven from banana stem fiber that turns stiff when cold and soft when warm -> design a helpful product using both states",
            "a teacher for blind children wants to help them feel 4 seasons (summer breeze, monsoon rain, autumn dry leaves, winter fog) using textured objects",
        ],
    },
    "P8_THREE_ELEMENT_STORY": {
        "pattern_id": "P8_THREE_ELEMENT_STORY",
        "diversity_bucket": "story_process",
        "label": "3-Element Story Twist / Moving Social Storyboard",
        "category": "Storyboard",
        "inspired_by_2026": "2025 Astronauts+Drop+Swing Story, 2018 5-Object Story, 2025 Social Storyboard",
        "nid_vs_ceed_note": (
            "Combines unrelated everyday elements into a surprising narrative arc, or builds an emotional wordless storyboard."
        ),
        "structure_guide": (
            "Choose ONE of these 2 narrative formats:\n"
            "Format A (3 Unexpected Elements -> 4-Part Story + Draw Moment): Give 3 surprising elements -> Subquestion A: write a short story in 4 beats (setup, first twist, second twist, ending) connecting all 3; Subquestion B: draw the most memorable scene in pencil/ink with NO dialogue.\n"
            "Format B (Wordless Social Storyboard): Ask for a 4 to 6 frame wordless storyboard around a poignant everyday Indian encounter so the viewer feels an emotional shift."
        ),
        "fresh_2027_seeds": [
            "three elements: a retired postman's brass whistle, a half-melted ice-candy stick, and a pigeon nesting on a ceiling fan",
            "three elements: a cracked pocket mirror, a paper boat in a rain gutter, and a night watchman's lantern",
            "three elements: an empty clay piggy bank, a stray railway station ticket, and a grandmother's missing spectacles",
            "three elements: a kite stuck on a neem tree, a tailor's measuring tape, and an unexpected power cut",
            "wordless 5-frame storyboard showing how an overlooked neighbourhood stray dog helps a hurried delivery worker and a lonely child connect",
            "wordless 5-frame storyboard highlighting the silent daily dignity and morning work of an early-hour street sweeper before the city wakes",
            "wordless 4-frame story set inside a crowded rainy local train where one small misplaced object turns strangers into friends",
            "wordless 5-frame storyboard about a boy afraid of water discovering joy during the first monsoon puddles",
        ],
    },
    "P9_FUTURE_VS_TIMELESS": {
        "pattern_id": "P9_FUTURE_VS_TIMELESS",
        "diversity_bucket": "future_systems",
        "label": "Future India (2045) vs What Stays Timeless (2-Part)",
        "category": "Design aptitude",
        "inspired_by_2026": "2025 Vegetable Market in 2047 & 2022 Designer in 2035",
        "nid_vs_ceed_note": (
            "Asks students to imagine realistic future Indian daily life while critically noticing human habits and traditions that will NEVER disappear."
        ),
        "structure_guide": (
            "2-Part grounded future reflection:\n"
            "- Scenario: Ask the student to imagine a familiar Indian everyday place or day-in-the-life in the year 2045 or 2047.\n"
            "- Subquestion A: Draw the scene and briefly describe how everyday tools, energy, or interactions have changed.\n"
            "- Subquestion B: List 5 things about today's version of this place/activity that you believe will STILL stay the same, and explain why."
        ),
        "fresh_2027_seeds": [
            "imagine a neighbourhood Indian railway station platform in the year 2047 -> what changes vs 5 things that will stay timeless",
            "imagine a local primary school classroom in a small town in 2045 -> what changes vs 5 human habits that remain unchanged",
            "imagine a busy Indian family kitchen during a festival morning in 2047 -> what changes vs 5 rituals that will stay the same",
            "imagine a roadside tea and breakfast stall in 2045 -> what changes in sustainability/payment vs 5 social habits that remain",
            "imagine a public neighbourhood library or community park in 2047 -> what changes vs 5 enduring human needs",
            "you are a young designer in India in the year 2040 -> draw one ordinary morning in your studio/neighbourhood and describe what stayed simple",
            "imagine an inter-city bus journey through rural highways in 2045 -> what changed vs 5 sights and experiences still familiar",
            "imagine a local tailor and repair shop in an old Indian market lane in 2047 -> what evolved vs 5 timeless human touches",
        ],
    },
    "P10_OBSERVATIONAL_EMOTION_POV": {
        "pattern_id": "P10_OBSERVATIONAL_EMOTION_POV",
        "diversity_bucket": "observation_drawing",
        "label": "Human Expressions, Reaction Scene & Plan-to-3D",
        "category": "Drawing",
        "inspired_by_2026": "2024 Missing Shoe Roommate, 2017 Five Emotions, 2025 Neighbourhood Plan->3D",
        "nid_vs_ceed_note": (
            "Pure visual sensitivity: capturing raw human emotions, shared room comedy, hand gestures, or turning a flat plan into lived 3D space."
        ),
        "structure_guide": (
            "Choose ONE of these 3 pure drawing/observation formats:\n"
            "Format A (Two-Character Reaction Scene): Describe a funny or tense everyday domestic/street moment between 2-3 people -> draw the full scene showing body language, props, and both facial expressions clearly.\n"
            "Format B (Five Expressions / Hand Gestures): Pick 5 specific emotions, reactions, or hand grips in an everyday Indian moment -> draw all 5 clearly and label what visual cue sets each apart.\n"
            "Format C (Plan to 3D View): Subquestion A: draw a simple labelled top plan of a lively local corner showing where people move and stop; Subquestion B: turn one part of that plan into an eye-level 3D scene."
        ),
        "fresh_2027_seeds": [
            "in a cramped hostel room five minutes before an exam, one student searches frantically for a missing admit card while two roommates react",
            "at a noisy dining table, a toddler knocks over a steel tumbler of buttermilk while a grandparent laughs and a parent lunges to save the phone",
            "at a crowded auto stand during sudden rain, a commuter with two bursting grocery bags bargains with an unbothered driver",
            "draw 5 distinct facial expressions or hand postures of people waiting in a slow railway ticket queue in summer heat",
            "draw 5 natural hand postures or gestures of a traditional street cook, tailor, or potter at work and label each cue",
            "draw 5 expressive reactions of family members when the Wi-Fi and electricity suddenly go out during a cricket match finale",
            "draw a labelled top plan of a busy corner tea stall with benches and tree shade, then turn one side into an eye-level 3D view",
            "draw a labelled plan of a modest Indian home courtyard with drying clothes, tulsi pot, and bicycle, then sketch an eye-level 3D corner",
        ],
    },
}


# ---------------------------------------------------------------------------
# 3. Anti-Repetition & Similarity Scoring Utilities
# ---------------------------------------------------------------------------

_STOPWORDS: Set[str] = {
    "the", "and", "for", "with", "that", "this", "from", "your", "you", "are", "was", "were",
    "have", "has", "had", "into", "onto", "about", "while", "when", "where", "which", "what",
    "how", "why", "one", "two", "three", "four", "five", "six", "any", "such", "some", "each",
    "their", "them", "they", "there", "these", "those", "being", "been", "very", "often", "also",
    "make", "made", "take", "keep", "give", "show", "draw", "sketch", "illustrate", "design",
    "list", "down", "describe", "explain", "write", "highlight", "highlighting", "situation",
    "activity", "product", "products", "object", "objects", "everyday", "daily", "life", "people",
    "user", "users", "space", "public", "using", "used", "around", "through", "between", "during",
    "effectively", "convenience", "interesting", "something", "someone", "special", "important",
    "question", "part", "subquestion", "behaviour", "behavioural", "signage", "signages", "alter",
    "altering", "initiatives", "initiative", "amenities", "amenity",
}


def extract_content_tokens(text: str) -> Set[str]:
    """Extract normalized meaningful tokens for anti-similarity comparison."""
    words = re.findall(r"[a-z]{3,}", text.lower())
    return {w for w in words if w not in _STOPWORDS}


def extract_bigrams(text: str) -> Set[Tuple[str, str]]:
    """Extract content-word bigrams for phrase/structure overlap detection."""
    words = [w for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in _STOPWORDS]
    return {(words[i], words[i + 1]) for i in range(len(words) - 1)}


def check_similarity_against_corpus(
    candidate_title: str,
    candidate_scenario: str,
    candidate_subquestions: List[str],
    existing_items: List[Tuple[str, str]],  # [(label, full_text), ...]
) -> Tuple[bool, Optional[str], float]:
    """Check whether a candidate 2027 question is too similar to 2026 anchors or prior 2027 items.

    Returns (is_too_similar, rejection_reason, max_similarity_0_to_1).
    """
    cand_blob = f"{candidate_title} {candidate_scenario} {' '.join(candidate_subquestions)}"
    cand_lower = cand_blob.lower()
    cand_tokens = extract_content_tokens(cand_blob)
    cand_bigrams = extract_bigrams(cand_blob)
    title_tokens = extract_content_tokens(candidate_title)

    # 1. Explicit guard against cloning the 5 real 2026 NID questions verbatim/near-verbatim
    for bm in NID_2026_BENCHMARK_QUESTIONS:
        hits = [term for term in bm["forbidden_overlap_terms"] if term in cand_lower]
        if len(hits) >= 2:
            return (
                True,
                f"Cloned core 2026 {bm['q_num']} concepts ({', '.join(hits[:3])}).",
                0.85,
            )

    max_sim = 0.0
    for label, ref_text in existing_items:
        ref_tokens = extract_content_tokens(ref_text)
        ref_bigrams = extract_bigrams(ref_text)
        ref_title_tokens = extract_content_tokens(label)

        if not cand_tokens or not ref_tokens:
            continue

        jaccard = len(cand_tokens & ref_tokens) / len(cand_tokens | ref_tokens)
        bigram_sim = (
            len(cand_bigrams & ref_bigrams) / len(cand_bigrams | ref_bigrams)
            if cand_bigrams and ref_bigrams
            else 0.0
        )
        title_sim = (
            len(title_tokens & ref_title_tokens) / len(title_tokens | ref_title_tokens)
            if title_tokens and ref_title_tokens
            else 0.0
        )
        combined = max(jaccard, 0.7 * jaccard + 0.5 * bigram_sim)
        if combined > max_sim:
            max_sim = combined

        if label.strip().lower() == candidate_title.strip().lower() or title_sim >= 0.55:
            return (
                True,
                f"Title too close to '{label}' (title similarity {title_sim:.2f}).",
                max(combined, title_sim),
            )
        if jaccard >= 0.28 or bigram_sim >= 0.18:
            shared = sorted(cand_tokens & ref_tokens)[:5]
            return (
                True,
                f"Overlaps conceptually with '{label}' (shared terms: {', '.join(shared)}).",
                max(combined, jaccard),
            )

    return False, None, round(max_sim, 3)


def select_fresh_seed_for_pattern(
    pattern_id: str,
    existing_corpus_texts: List[str],
    custom_focus: Optional[str] = None,
) -> str:
    """Pick a 2027 seed angle with minimal lexical overlap against prior questions."""
    spec = NID_2027_PATTERN_SPECS[pattern_id]
    seeds: List[str] = list(spec["fresh_2027_seeds"])
    corpus_tokens_list = [extract_content_tokens(t) for t in existing_corpus_texts if t.strip()]

    scored: List[Tuple[float, int, str]] = []
    focus_tokens = extract_content_tokens(custom_focus or "")

    for idx, seed in enumerate(seeds):
        s_tokens = extract_content_tokens(seed)
        max_ov = 0.0
        for ct in corpus_tokens_list:
            if s_tokens and ct:
                ov = len(s_tokens & ct) / len(s_tokens | ct)
                if ov > max_ov:
                    max_ov = ov
        # Slight bonus if seed matches user's optional custom_focus
        focus_bonus = (
            -0.25 * (len(s_tokens & focus_tokens) / max(1, len(focus_tokens)))
            if focus_tokens
            else 0.0
        )
        scored.append((round(max_ov + focus_bonus, 4), idx, seed))

    scored.sort(key=lambda x: (x[0], x[1]))
    if focus_tokens and scored and scored[0][0] < 0:
        return scored[0][2]
    # Pick randomly among the top 3 lowest-overlap seeds so repeated clicks still vary unpredictably
    top_pool = [s[2] for s in scored[:3]] if len(scored) >= 3 else [s[2] for s in scored]
    import random
    return random.choice(top_pool)


# ---------------------------------------------------------------------------
# 4. Topper-Inspired Answer Sheet Prompt Builder (Derived from Q1-Q5 Answers)
# ---------------------------------------------------------------------------

def assemble_topper_answer_prompts(
    pattern_id: str,
    title: str,
    scenario: str,
    part_a_concept: str,
    part_b_concept: str,
    accent_color: str,
    custom_title_hint: str,
    micro_details: List[str],
) -> List[Dict[str, str]]:
    """Build concrete, Gemini-ready Answer Sheet Prompt(s) modeled on Lokesh's AIR-2 sheets."""
    details_joined = "; ".join(micro_details[:5]) if micro_details else part_a_concept
    accent = accent_color.strip() or "mint teal"

    if pattern_id == "P1_MICRO_TO_MACRO":
        prompt_a = (
            f"Create an authentic NID M.Des topper-style hand-drawn answer sheet on clean off-white paper "
            f"(inspired by AIR-2 Q1A 'HOME UTENSILS' sheet) for: \"{title}\".\n"
            f"Chosen Everyday Comfort Object: {part_a_concept}.\n"
            f"Sheet Layout & Composition:\n"
            f"- Centerpiece: A bold solid {accent} hand-shaded marker rectangle backing a large diagonal 3/4 view "
            f"of the chosen object rendered with crisp graphite/fineliner cylinder & surface shading.\n"
            f"- Human warmth anchor: A gentle portrait sketch of the care-recipient smiling beside/above the hero object.\n"
            f"- Display Typography: Bold hand-lettered block title \"{custom_title_hint or title.upper()}\" where one key "
            f"letter playfully turns into a mini thematic icon.\n"
            f"- Surrounding Story Vignettes: 3 small expressive usage vignettes around the hero showing real emotional comfort "
            f"in use ({details_joined}), each with a short 1-line handwritten note.\n"
            f"- Medium: Clean black fineliner & graphite pencil shading, generous white breathing space, ONE bold accent "
            f"marker block ({accent}) plus tiny warm highlights. No photorealism, no 3D CGI."
        )
        prompt_b = (
            f"Create an authentic NID M.Des topper-style multi-scale spatial answer sheet on clean white sketchbook paper "
            f"(inspired by AIR-2 Q1B 'SUPPORTING HANDLES & RAILINGS' sheet) for the public amenity part of: \"{title}\".\n"
            f"Chosen Public Infrastructure Amenity: {part_b_concept}.\n"
            f"Sheet Layout & Composition:\n"
            f"- Bottom macro context: Wide elevation view showing the public transport/civic entrance and how people arrive.\n"
            f"- Top-left approach vignette: The user interacting comfortably with the approach/guiding feature in natural posture.\n"
            f"- Top-right close-up ergonomic detail: Hands/body gripping or operating the specific amenity safely.\n"
            f"- Middle-right anchor title: Clean architectural hand-lettered block title uniting all three views.\n"
            f"- Bottom margin: Clean ruled border with a crisp 2-line handwritten explanation below.\n"
            f"- Medium: Clean graphite pencil & fineliner ink linework with soft slate shading and ONE subtle highlighter "
            f"glow ({accent}) behind the key human-amenity interaction points. No photorealism."
        )
        return [
            {
                "part_label": "Part A Sheet (Personal Comfort Object)",
                "sheet_archetype": "Emotional-Hero Object Sheet (2026 Q1A Grammar)",
                "layout_grammar": "Bold single-colour marker rectangle backing diagonal hero object + warm user portrait + iconic custom title + 3 emotional usage vignettes.",
                "accent_palette": f"Graphite/ink shading + 1 bold {accent} marker anchor block",
                "answer_direction": part_a_concept,
                "copyable_prompt": prompt_a,
            },
            {
                "part_label": "Part B Sheet (Civic Amenity Multi-Scale)",
                "sheet_archetype": "Multi-Scale Spatial Empathy Sheet (2026 Q1B Grammar)",
                "layout_grammar": "3 connected spatial scales (macro civic entrance at bottom -> user approach top-left -> close-up ergonomic grip top-right) + architectural block title.",
                "accent_palette": f"Clean pencil/ink linework + soft {accent} highlighter glow",
                "answer_direction": part_b_concept,
                "copyable_prompt": prompt_b,
            },
        ]

    if pattern_id == "P2_CIVIC_CRISIS_INITIATIVES":
        prompt = (
            f"Create an authentic NID M.Des topper-style 4-panel emergency-response answer sheet on clean white paper "
            f"(inspired by AIR-2 Q2 'Public Garden 4 Initiatives' sheet) for: \"{title}\".\n"
            f"Context: {scenario}\n"
            f"Four Sequential Initiatives to Illustrate: {part_a_concept}. Key visual actions: {details_joined}.\n"
            f"Sheet Layout & Compression Tricks:\n"
            f"- Draw a crisp 2x2 grid of 4 square pencilled boxes with slight corner tick overhangs and clean gutters.\n"
            f"- Panel 1 (Multi-Inset Picture-in-Picture): Central view of the affected person/situation surrounded by 4 tiny "
            f"corner inset boxes showing rapid situational/safety checks packed into one frame.\n"
            f"- Panel 2 (Diagonal Split-Action): Divide the square with a crisp diagonal slash showing two simultaneous "
            f"immediate helping actions in close-up.\n"
            f"- Panel 3 (Diagonal Split-Transition): Split diagonally between calling/coordinating help (hand holding phone "
            f"or signalling) above and guiding/shielding the affected person toward safety below.\n"
            f"- Panel 4 (Empathetic Close-Up + Symbolic Shorthand): Warm close-up resolution showing recovery/relief accented "
            f"with simple visual shorthand symbols (like energy/relief sparks).\n"
            f"- Typography & Medium: Below each box write an ALL-CAPS title underlined in {accent} marker + 1-2 lines of "
            f"neat handwritten explanation. Graphite ink shading + minimal semantic marker pops only. No photorealism."
        )
        return [
            {
                "part_label": "Full 4-Initiative Sheet",
                "sheet_archetype": "Multi-Inset & Diagonal-Split 2x2 Grid (2026 Q2 Grammar)",
                "layout_grammar": "2x2 pencilled square boxes with corner tick overhangs; Panel 1 uses 4-corner picture-in-picture insets; Panels 2 & 3 use diagonal split-actions; Panel 4 uses close-up + symbolic cues.",
                "accent_palette": f"Graphite/ink linework + {accent} underlines & minimal semantic pops",
                "answer_direction": f"{part_a_concept} | {part_b_concept}".strip(" |"),
                "copyable_prompt": prompt,
            }
        ]

    if pattern_id == "P3_OPEN_CULTURAL_MYSTERY":
        prompt = (
            f"Create an authentic NID M.Des topper-style full-bleed observational scene on clean white sketchbook paper "
            f"(inspired by AIR-2 Q3 'Chandru Pulling Meter Chai' sheet) for: \"{title}\".\n"
            f"Chosen Cultural Local Activity: {part_a_concept}\n"
            f"Why Important & What's Special: {part_b_concept}\n"
            f"Sheet Layout & Observational Richness:\n"
            f"- Draw ONE large rectangular framed vertical scene in pure monochrome graphite pencil and crisp fineliner ink "
            f"(3-tier line weight depth, ZERO distracting colour splashes).\n"
            f"- Foreground (bold dark line weight): Include a curious local child or bystander carrying everyday items and a "
            f"street animal/local prop looking toward the action, plus authentic painted surface lettering or regional props.\n"
            f"- Midground (hero focal point): Depict the central person completely absorbed in kinetic flow performing the rare "
            f"activity ({details_joined}), surrounded by authentic hand tools, vessels, or craft setup.\n"
            f"- Background (lighter hairline weight): Mesmerized bystanders with varied expressions, overhead tarp/canopy folds, "
            f"hanging price tags/charms/local vernacular signage grounding the Indian neighbourhood atmosphere.\n"
            f"- Beside or below the clean frame, leave tidy space for short bullet answers to A (What), B (Why important), "
            f"and C (What's special). Pure hand-drawn graphite/ink observational craft—no photorealism."
        )
        return [
            {
                "part_label": "Full Observational Scene + A/B/C Notes",
                "sheet_archetype": "Full-Bleed 3-Tier Monochrome Scene (2026 Q3 Grammar)",
                "layout_grammar": "Single full-bleed pencilled frame with 3-tier depth: bold foreground child/animal + local prop -> midground hero in kinetic flow -> light background crowd, canopy & regional signage.",
                "accent_palette": "Pure monochrome graphite pencil & crisp black fineliner (no marker splashes)",
                "answer_direction": f"{part_a_concept} — {part_b_concept}",
                "copyable_prompt": prompt,
            }
        ]

    if pattern_id == "P4_OBJECT_EXTENSION_STORY":
        prompt_a = (
            f"Create an authentic NID M.Des topper-style real-scale product study sheet on clean white paper "
            f"(inspired by AIR-2 Q4A 'PENCIL HOLDER 6.5 inches' sheet) for: \"{title}\".\n"
            f"Chosen Personal Everyday Product: {part_a_concept}.\n"
            f"Sheet Layout & Functional Clarity:\n"
            f"- Hero View: Large diagonal 3/4 perspective drawing across the center with explicit real-world dimension extension "
            f"lines and arrows showing exact size (e.g., actual inches/cm) to prove true proportion.\n"
            f"- Anchor Title: Bold hollow block hand-lettered title \"{custom_title_hint or title.upper()}\" in the lower-right "
            f"quadrant with a crisp single {accent} marker drop-shadow.\n"
            f"- Micro-Vignettes Surrounding Hero ({details_joined}): (1) Human hand holding/operating the product in natural "
            f"posture ('EASY TO HOLD'), (2) Close-up action tip/contact detail, (3) Flat 'ORTHOGRAPHIC VIEW' elevation bar, "
            f"and (4) Magnified circular/zoomed mechanism callout pointed to by a bold {accent} directional arrow + tiny functional icon.\n"
            f"- Medium: Clean graphite/fineliner linework on generous white paper with ONLY one restrained {accent} marker accent."
        )
        prompt_b = (
            f"Create an authentic NID M.Des topper-style personal visual-metaphor collage sheet on clean white paper "
            f"(inspired by AIR-2 Q4B 'Pencil-Holder Frame Collage' sheet) for Part B of: \"{title}\".\n"
            f"Personal & Functional Connection: {part_b_concept}.\n"
            f"Sheet Layout & Structural Metaphor:\n"
            f"- Object-as-Architecture Border: Draw the comic-grid panel borders and dividers OUT OF interlocking instances of "
            f"the chosen object itself!\n"
            f"- Central Anchor Panel: Portrait of yourself quietly focused at your desk/workspace actively using this object.\n"
            f"- 5-6 Surrounding Memory Vignettes: Personal life moments, worn childhood keepsakes, school/family memories that "
            f"echo what this object does for you.\n"
            f"- Bottom-Right Functional Punchline: Close-up open hand/vignette revealing the literal functional link (e.g., worn "
            f"remnants/details the object preserves so nothing meaningful is wasted).\n"
            f"- Bottom Reflection: 3 lines of heartfelt neat handwriting tying the object's mechanism to your own personality.\n"
            f"- Medium: Clean fineliner ink linework + restrained {accent} marker highlights uniting the object-frame, self-portrait, "
            f"and punchline vignette."
        )
        return [
            {
                "part_label": "Part A Sheet (Real-Scale Functional Study)",
                "sheet_archetype": "Measured Hero + Mechanism Callouts (2026 Q4A Grammar)",
                "layout_grammar": "Diagonal 3/4 hero with explicit dimension arrows + hollow block title + hand-grip vignette + orthographic bar + zoomed mechanism arrow & icon.",
                "accent_palette": f"Clean graphite/ink + 1 restrained {accent} marker shadow & arrow",
                "answer_direction": part_a_concept,
                "copyable_prompt": prompt_a,
            },
            {
                "part_label": "Part B Sheet (Visual Extension Collage)",
                "sheet_archetype": "Object-as-Architecture Life Collage (2026 Q4B Grammar)",
                "layout_grammar": "Panel dividers drawn directly out of the object itself; center self-in-action portrait surrounded by life memories + bottom-right functional punchline + 3-line personal reflection.",
                "accent_palette": f"Black fineliner ink + matching {accent} marker highlights",
                "answer_direction": part_b_concept,
                "copyable_prompt": prompt_b,
            },
        ]

    # P5_BEHAVIOURAL_SEMIOTICS
    prompt = (
        f"Create an authentic NID M.Des topper-style 5-sign behavioural semiotics sheet on clean white paper "
        f"(inspired by AIR-2 Q5 'PATIENCE / DISCIPLINE / RESPECT / MUTUAL UNDERSTANDING' sheet) for: \"{title}\".\n"
        f"Context: {scenario}\n"
        f"Five Named Behavioural Signages & Metaphors: {part_a_concept}. Specific sign ideas: {details_joined}.\n"
        f"Sheet Layout & Semiotic Grammar:\n"
        f"- Draw 5 crisp pencilled square construction boxes with slight corner tick overhangs arranged in a 2x2 top grid "
        f"plus 1 centered box on the bottom row.\n"
        f"- Inside each square box, draw a bold standardized sign shape (warning triangle, prohibition circle with diagonal slash, "
        f"or circular community emblem) rendered in ONE vibrant {accent} marker colour.\n"
        f"- Inside each sign, draw solid black ink silhouettes using clever visual metaphors (never dry literal arrows or "
        f"text inside the icon—think snail-paced speed, gentle shielding, shared empathy rings).\n"
        f"- Directly below each square frame, hand-letter the abstract behavioural title in ALL CAPS underlined in {accent} marker "
        f"(e.g., PATIENCE, CONSIDERATION, MINDFULNESS) followed by a crisp 1-2 line description of the behaviour being altered.\n"
        f"- Clean white paper, zero clutter, pure ink silhouette + single bold {accent} marker discipline."
    )
    return [
        {
            "part_label": "Full 5-Sign Behavioural Sheet",
            "sheet_archetype": "Square Construction Grid + Metaphor Signs (2026 Q5 Grammar)",
            "layout_grammar": "2x2 + 1 centered pencilled square frames with corner overhangs; standardized sign geometry in 1 bold semantic accent; black ink metaphorical silhouettes; ALL-CAPS underlined behaviour titles + short captions.",
            "accent_palette": f"Solid black ink silhouettes + 1 vibrant {accent} marker",
            "answer_direction": f"{part_a_concept} | {part_b_concept}".strip(" |"),
            "copyable_prompt": prompt,
        }
    ]
