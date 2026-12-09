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
        "label": "Personal Care -> Public Infrastructure (2-Part Escalation)",
        "category": "Problem identification",
        "inspired_by_2026": "2026 Q1 (A & B): Grandmother 5-6 hr travel + NHAI senior amenities",
        "nid_vs_ceed_note": (
            "Opens in an intimate human/family care scenario where you choose everyday comfort items, "
            "then scales up to real Indian civic guidelines or public infrastructure."
        ),
        "structure_guide": (
            "2-Part question (A and B) sharing ONE concrete human journey or care situation:\n"
            "- Scenario: 2 sentences placing the student in a real Indian family/caregiving/helping situation.\n"
            "- Subquestion A: Ask to list everyday personal/familiar items carried or arranged for comfort/dignity "
            "and draw ONE chosen item showing why it brings comfort.\n"
            "- Subquestion B: Connect the exact same scenario to a real Indian civic body/guideline (Indian Railways, "
            "Metro Rail, Municipal Parks, Sugamya Bharat, Disaster Relief Shelters, Government Hospitals, Airport "
            "Authority, State Bus Terminals, or Smart Cities Mission) — ask to list 5 public amenities/provisions "
            "for that user group and illustrate ONE across user + spatial context."
        ),
        "fresh_2027_seeds": [
            "accompanying a young deaf cousin on a 14-hour overnight sleeper train across India -> Indian Railways station & coach accessibility amenities",
            "visiting an elderly visually-impaired aunt for a 3-day checkup at a crowded government hospital -> Sugamya Bharat / hospital wayfinding & waiting amenities",
            "escorting a first-time rural visitor from a village to a major city metro interchange during evening rush -> Metro Rail inclusive commuter amenities",
            "staying with a pregnant sister in a coastal town during a 2-day cyclone alert and evacuation -> Municipal cyclone shelter family-care amenities",
            "taking a wheelchair-using school friend on an all-day visit to an open-air heritage monument complex -> ASI / heritage site universal access amenities",
            "waiting 4 hours with a restless 4-year-old sibling at an inter-state bus terminus during peak summer -> State Transport bus-stand child & family amenities",
            "helping a recovering post-surgery parent commute to weekly physiotherapy by suburban local train -> Urban suburban rail medical & seating amenities",
            "travelling with a diabetic grandfather for an early-morning spiritual pilgrimage / temple queue -> Temple trust / municipal pilgrimage queue amenities",
            "accompanying an elderly potter artisan selling clay lamps at a weekend urban haat during monsoon -> Municipal street-market vendor shelter & drainage amenities",
            "moving an ageing neighbour with severe arthritis into a temporary community flood-relief camp -> NDMA / civic relief camp senior & mobility amenities",
            "guiding a colour-blind classmate navigating a multi-building university campus on admission day -> Higher-education campus inclusive signage & sensory amenities",
            "spending an entire hot May afternoon outdoors with a father who drives an app-based delivery/cab shift -> Municipal city heat-action shelter & hydration station amenities",
            "travelling with an infant niece through a regional domestic airport during a 5-hour flight delay -> Airport Authority infant-care & sensory quiet-zone amenities",
            "supporting an elderly folk musician traveling to perform at a district cultural festival -> Public auditorium & transit green-room accessibility amenities",
        ],
    },
    "P2_CIVIC_CRISIS_INITIATIVES": {
        "pattern_id": "P2_CIVIC_CRISIS_INITIATIVES",
        "label": "Sudden Civic Moment -> Four Practical Initiatives",
        "category": "Design aptitude",
        "inspired_by_2026": "2026 Q2: Old man dizzy in public garden -> 4 initiatives & descriptions",
        "nid_vs_ceed_note": (
            "Places the student right inside a sudden, unscripted everyday Indian incident—testing "
            "quick situational empathy, non-obvious practical action, and visual compression in 4 frames."
        ),
        "structure_guide": (
            "Single continuous situational prompt with 1 core 4-part illustration/explanation task (split cleanly into "
            "Subquestion A: 4 visual initiatives in a 2x2 sequence, Subquestion B: short title + practical rationale for each):\n"
            "- Scenario: 2-3 vivid sentences putting 'you' directly on the spot when something unexpected happens in an "
            "Indian everyday public setting (NO dizzy old man in garden!).\n"
            "- Focus on 4 concrete, sequential, human-scale initiatives you actually take on the spot with what is around you."
        ),
        "fresh_2027_seeds": [
            "a 5-year-old child gets separated from parents inside a deafeningly crowded evening Diwali / local fairground",
            "a sudden monsoon cloudburst floods a neighbourhood underpass trapping an elderly scooterist and school kids",
            "a stray street puppy gets tightly entangled in discarded glass-coated kite manjha near a busy crosswalk",
            "an electric power blackout hits an evening municipal tuition hall just as elderly residents are climbing down narrow stairs",
            "a street fruit-vendor's overloaded wooden pushcart wheel snaps in half on a sloping market lane during peak traffic",
            "an elderly passenger drops their entire open pouch of loose daily medicines and prescription slips onto a crowded metro escalator landing",
            "a delivery rider suffers sudden heatstroke and disorientation outside your apartment gate at 2 PM in 45°C summer heat",
            "a loud minor kitchen gas smell / smoke alarm starts ringing from a locked neighbouring ground-floor flat where an elderly couple lives",
            "a blind commuter's folding white cane slips down into the gap between a train coach and a crowded suburban platform edge (before the train departs)",
            "a sudden beehive disturbance scatters panicked children outside a primary school gate at afternoon dispersal time",
            "a burst municipal water main starts flooding a basement community library full of textbooks and old newspapers",
            "an anxious out-of-state student faints or suffers a panic attack in a noisy college examination corridor 15 minutes before entry",
            "a monkey snatches a commuter's spectacles and medication pouch on a busy pedestrian footbridge",
            "a roadside potter's stacked clay pots start sliding off a parked tempo during sudden heavy gusty winds",
        ],
    },
    "P3_OPEN_CULTURAL_MYSTERY": {
        "pattern_id": "P3_OPEN_CULTURAL_MYSTERY",
        "label": "Unspoken Local Character Activity (Cultural Observation A/B/C)",
        "category": "Drawing",
        "inspired_by_2026": "2026 Q3: Chandru doing something interesting in the local market -> A/B/C",
        "nid_vs_ceed_note": (
            "Presents an evocative, open-ended local Indian vignette without naming the activity—forcing the "
            "candidate to draw from real cultural observation and articulate A) What, B) Why important, C) What's special."
        ),
        "structure_guide": (
            "Open mystery observational prompt + 3 crisp analytical subquestions (A, B, C):\n"
            "- Scenario: Name a grounded ordinary Indian character (NEVER Chandru!) doing something intriguing that "
            "doesn't happen every day in a specific Indian micro-setting (NOT 'the local market'!). Do NOT reveal what the activity is.\n"
            "- Subquestion A: Illustrate the full observational scene showing what [Name] is doing & state what they are doing.\n"
            "- Subquestion B: Explain why it is important to do this.\n"
            "- Subquestion C: Explain what makes this activity culturally, craft-wise, or socially special."
        ),
        "fresh_2027_seeds": [
            "Meenakshi at an early-morning riverside temple steps before dawn on a festival eve (e.g., hand-painting kolam/rangoli, floating clay lamps, weaving flower torans, cleaning brass bells with tamarind)",
            "Raghav on a flat residential rooftop terrace on a breezy late afternoon just before the monsoon arrives (e.g., drying papads/spices under cloth, repairing kite reels, waterproofing lime-surkhi cracks, checking rainwater drain nets)",
            "Savitri outside a narrow old-city courtyard workshop in winter sunlight (e.g., carding cotton for hand-stitched rajai quilts, spinning charkha yarn, boiling natural madder/indigo dye vats, hand-beating silver vark)",
            "Irfan near an old railway level-crossing gate during quiet twilight hours (e.g., hand-lighting signal oil lanterns, tightening wooden sleeper wedges, chalk-marking wagon routes, roasting spiced peanuts in hot sand)",
            "Babu beside a village banyan tree crossroads once every fortnight (e.g., mobile scissor/knife sharpening wheel emitting sparks, repairing broken brass umbrellas, hand-painting tin trunks, traditional ear-cleaning/lac bangle fitting)",
            "Kaveri along a rocky coastal harbour wall at low tide just after sunrise (e.g., hand-mending torn fishing nets with wooden shuttle, drying salted fish on bamboo racks, painting eye motifs on wooden boat bows)",
            "Harpreet at a quiet gurudwara / community langar verandah mid-morning (e.g., churning giant wooden mathani butter vessels, rolling rotis in rhythmic assembly, polishing copper deg vessels with ash)",
            "Devika inside a small neighbourhood verandah during hot May mornings (e.g., stitching old worn cotton sarees into layered kantha/godadi quilts, weaving khus grass cooling mats, curing clay surahis)",
            "Shankar in a sunlit timber alley behind old wooden houses (e.g., steam-bending bamboo strips over embers, carving wooden block-print stamps, hand-planing teak window jalis)",
            "Ananya on a quiet university hostel quadrangle after midnight (e.g., chalk-mapping shadow dials, binding handmade zines with thread, tuning clay ghatam percussion pots)",
            "Prakash near a rural bus-stand Banyan shade on harvest week (e.g., weaving bamboo winnowing trays/soops, repairing bullock cart wooden spokes, writing custom wedding wall-calligraphy)",
            "Lakshmi beside a stepped stone well (baori) on a quiet Sunday morning (e.g., desilting mossed steps with neighbours, measuring seasonal water depth marks, weaving palm-leaf baskets)",
            "Gopal in an old stationery-and-bookbinding lane before the new school term begins (e.g., hand-sewing ledger spines with awl and linen thread, marbling endpapers on water tray)",
            "Farida under an old verandah arch during the afternoon lull (e.g., resetting brass lock springs by hand, hand-darning delicate Pashmina tears, stringing jasmine veni garlands)",
        ],
    },
    "P4_OBJECT_EXTENSION_STORY": {
        "pattern_id": "P4_OBJECT_EXTENSION_STORY",
        "label": "Everyday Object Philosophy -> Real Scale (A) + Visual Extension (B)",
        "category": "Product sketch",
        "inspired_by_2026": "2026 Q4 (A & B): Extension of ourselves -> real-proportion study + personal visual collage",
        "nid_vs_ceed_note": (
            "Starts from a reflective truth about daily life and objects rather than naming a product. "
            "Part A tests real-world proportion, scale, and functional literacy; Part B tests metaphorical self-storytelling."
        ),
        "structure_guide": (
            "2-Part connected prompt (A and B) where the student chooses ONE real object from their own life:\n"
            "- Scenario: 2-3 thoughtful, plain-English sentences reflecting on a subtle human-object relationship "
            "(NEVER use the phrase 'extension of ourselves' or 'consumer driven world'!).\n"
            "- Subquestion A: Choose ONE such everyday object/tool from your own routine, draw it in accurate size "
            "and real-world proportion (with true dimensions & functional views), highlight how it works, and write why you chose it.\n"
            "- Subquestion B: Visually illustrate and show how this object reflects your habits, memory, patience, or daily rhythm—connecting its functionality to who you are."
        ),
        "fresh_2027_seeds": [
            "objects we instinctively keep repairing or adapting instead of throwing away—carrying visible scars of how long they have served us",
            "small quiet tools we touch first thing every morning before speaking to anyone else, anchoring the rhythm of our day",
            "unassuming objects tucked inside a daily pocket, pouch, or backpack that quietly save us in awkward everyday moments",
            "hand-me-down household implements passed across generations in a family that somehow fit better than brand-new replacements",
            "humble analog measuring, marking, or fastening instruments whose simple physical mechanism we still trust more than digital apps",
            "worn-in personal wearables or protective gear that slowly mold themselves to our body's unique posture, grip, or stride over months",
            "ordinary containers or vessels designed to hold things together—quietly protecting fragile items through chaotic daily commutes",
            "everyday sound-making or tactile objects (bells, keys, switches, latches) whose click or chime signals safety, transition, or home",
            "humble kitchen or desk tools that perform one tiny, overlooked action—yet without them a whole daily ritual stalls",
            "inexpensive everyday stationary, stitching, or craft tools that help translate invisible thoughts in our head into physical marks",
            "shared family objects kept near the entrance of a home that bridge outside chaos and indoor calm",
            "small makeshift juggad / improvised attachments people add to ordinary tools to make them uniquely theirs",
        ],
    },
    "P5_BEHAVIOURAL_SEMIOTICS": {
        "pattern_id": "P5_BEHAVIOURAL_SEMIOTICS",
        "label": "Shared-Space Friction -> 5 Behavioural Signages",
        "category": "Logos, Symbols & Signs",
        "inspired_by_2026": "2026 Q5: Narrow street conflict -> 5 named behavioural signages to alter user behaviour",
        "nid_vs_ceed_note": (
            "Asks for visual signs that change human attitude and empathy (named virtues/behaviours like "
            "Patience, Restraint, Consideration) rather than literal directional or prohibition icons."
        ),
        "structure_guide": (
            "Single focused prompt + 2 structured deliverables (A: 5 behavioural signs, B: title + description of behaviour altered):\n"
            "- Scenario: 2 sentences describing an everyday shared Indian space where competing habits create "
            "stress, selfishness, rush, or noise (NEVER narrow streets with pedestrians and cyclists!).\n"
            "- Task: Design 5 behavioural signages aimed at altering user behaviour in that space. Give a distinct "
            "behavioural title to each of the 5 signages showing the behaviour you are altering, and briefly describe each."
        ),
        "fresh_2027_seeds": [
            "a crowded urban metro/train doorway and elevator lobby where rushing boarders block exiting passengers and elderly riders",
            "a busy government hospital outpatient corridor where loud phone calls, crowd pushing, and littering heighten patient anxiety",
            "a shared multi-storey apartment staircase, lift, and wet-clothes terrace where neighbours clash over noise, footwear, and blocked landings",
            "a serene municipal public park / lakefront walkway shared at dawn by meditative elders, fast joggers, headphone-wearing youth, and dog walkers",
            "an overcrowded college canteen / hostel mess counter where queue-jumping, food wastage, and unreturned trays frustrate staff and students",
            "a coastal public beach / riverside ghat during weekend evenings where plastic snack waste, loud speakers, and careless wading endanger wildlife and cleanliness",
            "a busy public library / community study room where chair-hogging, speakerphone audio, and torn reference pages disturb focused learners",
            "a bustling neighbourhood rainwater-logged bus stop where wet umbrellas poke bystanders, puddles get splashed by impatient riders, and benches stay wet",
            "a crowded digital-payment counter at a small street shop where impatient customers honk, crowd personal PIN privacy, and rush elderly first-time UPI users",
            "a shared local train / AC sleeper compartment at night where bright phone screens, loudspeaker reels, and scattered luggage disrupt resting families",
            "a narrow heritage museum / craft exhibition gallery where flash photography, touching fragile surfaces, and selfie bottlenecks block viewing flow",
            "a chaotic urban school-gate pick-up zone where idling honking vehicles, double-parked scooters, and rushed parents endanger small children crossing",
            "a shared community rooftop / courtyard water-tap and washing zone in a high-density neighbourhood during summer water rationing",
            "a bustling co-working makerspace / shared studio workshop where borrowed tools disappear, dust isn't swept, and unsafe machines are left plugged in",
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
