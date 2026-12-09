"""NID M.Des 2027 Forecast Question Generator & Anti-Similarity Guard.

Generates authentic NID M.Des DAT Prelims probable questions modeled directly on the
open-ended, human-centred 2026 Q1-Q5 style (never CEED-style engineering checklists),
rejects repetitive or lookalike questions against both 2026 anchors and saved 2027
questions, and synthesizes Topper-Inspired Answer Sheet Prompts modeled on AIR-2 sheets.
"""

from __future__ import annotations

import asyncio
import random
import re
import uuid
from typing import Any, Dict, List, Optional, Tuple

from .database import Database, utc_now_iso
from .drawthings_service import default_negative_for_category
from .historical_analyser import classify_question_text
from .llm_service import LLMService
from .nid_2026_patterns import (
    NID_2026_BENCHMARK_QUESTIONS,
    NID_2027_PATTERN_SPECS,
    assemble_topper_answer_prompts,
    check_similarity_against_corpus,
    select_fresh_seed_for_pattern,
)
from .question_generator import (
    _build_category_rubric,
    _build_category_time_split,
    sanitize_complete_sentence,
)
from .schemas import (
    AnswerSheetPromptItem,
    AppSettings,
    Forecast2027GenerateRequest,
    Forecast2027GenerateResponse,
    ForecastMetadata,
    GeneratedQuestionPayload,
    StoredGeneratedQuestion,
)


FORECAST_SYSTEM_PROMPT = """You are an experienced NID M.Des DAT Prelims question setter creating probable 2027 exam questions.

LANGUAGE & SIMPLICITY RULE (SUPER IMPORTANT):
- Write in VERY SIMPLE, CLEAR, CONVERSATIONAL INDIAN ENGLISH (Class 8-10 reading level).
- Real NID questions are short, plain, and natural—NEVER dramatic, literary, or academic.
- FORBIDDEN WORDS: Never use dramatic adjectives or heavy academic/design jargon like "sweltering", "relentless", "scorching", "utterly fails", "thermal challenge", "ergonomic features", "spatial context", "semiotics", "interventions", "dehydration", "civic grace", "non-electronic items in a canvas bag", "cognitive", or "stakeholders".
- Compare style:
  * BAD (too heavy/wordy): "You are spending an entire sweltering May afternoon alongside your father... observing how urban public infrastructure utterly fails outdoor workers. List 4 personal non-electronic items in a canvas bag... highlighting physical ergonomic features."
  * GOOD (real NID voice): "You are spending a hot May afternoon sitting with your father while he drives his cab in busy traffic. A) List down daily-use items you will carry for his comfort. Draw any one item you listed. B) According to city Heat-Action Plans, what facilities should be provided at busy junctions for outdoor workers? List any five such facilities and draw any one of them."

CRITICAL VOICE DIFFERENCE (NID M.Des vs CEED):
- NID M.Des questions are NOT narrow CEED specs or rigid checklists.
- Keep scenarios to 1-2 short plain sentences and instructions to 1-2 short direct sentences.
- Leave real choice to the student: let them pick an everyday object from their own life (P1/P4), deduce what a local person is doing (P3), think of 4 practical actions on the spot (P2), or invent 5 behavioural signages with simple attitude titles (P5).
- ALSO design a topper-calibre conceptual answer direction inspired by AIR-2 sheets: humble, emotionally observant, culturally authentic Indian choices (familiar comforting home items instead of gadgets, lived personal objects with real dimensions, atmospheric street crafts, 4-in-1 + split-panel civic actions, or witty 2D silhouette metaphors). NEVER reuse exact 2026 answer examples (no pencil holders/extenders, no meter-chai, no snail cyclists, no steel tiffins).

Return ONLY one valid compact JSON object matching all requested keys."""


FORECAST_2027_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "minLength": 6, "maxLength": 110},
        "scenario": {"type": "string", "minLength": 35, "maxLength": 550},
        "subquestions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 3,
            "items": {
                "type": "object",
                "properties": {
                    "label": {"type": "string", "minLength": 1, "maxLength": 16},
                    "instruction": {"type": "string", "minLength": 12, "maxLength": 380},
                    "marks": {"type": "integer"},
                    "deliverables": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 3,
                        "items": {"type": "string", "minLength": 3, "maxLength": 65},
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
            "items": {"type": "string", "minLength": 8, "maxLength": 140},
        },
        "sketching_requirements": {
            "type": "array",
            "minItems": 1,
            "maxItems": 3,
            "items": {"type": "string", "minLength": 8, "maxLength": 140},
        },
        "why_asked_in_2027": {"type": "string", "minLength": 20, "maxLength": 340},
        "part_a_answer_concept": {"type": "string", "minLength": 20, "maxLength": 340},
        "part_b_answer_concept": {"type": "string", "minLength": 10, "maxLength": 340},
        "accent_color": {"type": "string", "minLength": 3, "maxLength": 35},
        "custom_title_hint": {"type": "string", "minLength": 2, "maxLength": 45},
        "micro_details": {
            "type": "array",
            "minItems": 2,
            "maxItems": 5,
            "items": {"type": "string", "minLength": 4, "maxLength": 90},
        },
        "visual_sketch_prompt": {"type": "string", "minLength": 25, "maxLength": 260},
    },
    "required": [
        "title",
        "scenario",
        "subquestions",
        "constraints",
        "sketching_requirements",
        "why_asked_in_2027",
        "part_a_answer_concept",
        "part_b_answer_concept",
        "accent_color",
        "custom_title_hint",
        "micro_details",
        "visual_sketch_prompt",
    ],
    "additionalProperties": False,
}


class Forecast2027Engine:
    """Generates non-repetitive 2027 NID M.Des questions & topper-inspired answer prompts."""

    def __init__(self, db: Database, llm_service: LLMService) -> None:
        self.db = db
        self.llm = llm_service

    def _collect_existing_corpus(self) -> List[Tuple[str, str]]:
        """Gather 2026 benchmark questions + existing 2027 forecasts + recent generated titles/scenarios."""
        corpus: List[Tuple[str, str]] = []
        for bm in NID_2026_BENCHMARK_QUESTIONS:
            corpus.append((f"2026 {bm['q_num']}: {bm['title']}", bm["exact_prompt"]))

        existing_2027 = self.db.list_generated_questions(generation_mode="forecast_2027", limit=120)
        for q in existing_2027:
            sq_txt = " ".join(sq.instruction for sq in q.subquestions)
            corpus.append((q.title, f"{q.title} {q.scenario} {sq_txt}"))

        recent_general = self.db.list_generated_questions(limit=40)
        seen_ids = {q.id for q in existing_2027}
        for q in recent_general:
            if q.id not in seen_ids:
                corpus.append((q.title, f"{q.title} {q.scenario[:160]}"))
        return corpus

    def _choose_pattern_sequence(self, requested_pattern: Optional[str], count: int) -> List[str]:
        all_pids = list(NID_2027_PATTERN_SPECS.keys())
        if requested_pattern and requested_pattern in NID_2027_PATTERN_SPECS:
            return [requested_pattern] * count

        # Prioritize least-recently-used patterns across persisted 2027 questions
        existing_2027 = self.db.list_generated_questions(generation_mode="forecast_2027", limit=50)
        counts = {pid: 0 for pid in all_pids}
        for q in existing_2027:
            if q.forecast_meta and q.forecast_meta.pattern_id in counts:
                counts[q.forecast_meta.pattern_id] += 1

        if count >= len(all_pids):
            return [all_pids[i % len(all_pids)] for i in range(count)]

        sorted_pids = sorted(all_pids, key=lambda pid: (counts[pid], random.random()))
        return sorted_pids[:count]

    def _build_user_prompt(
        self,
        pattern_id: str,
        seed_angle: str,
        difficulty: str,
        time_minutes: int,
        avoid_items: List[Tuple[str, str]],
        custom_focus: Optional[str] = None,
        retry_reason: Optional[str] = None,
    ) -> str:
        spec = NID_2027_PATTERN_SPECS[pattern_id]
        recent_avoid = [label for label, _ in avoid_items[:14]]
        avoid_str = "; ".join(recent_avoid)
        focus_line = f"\nOptional Student Theme Nudge: {custom_focus.strip()}" if custom_focus and custom_focus.strip() else ""
        retry_line = (
            f"\nIMPORTANT RETRY CORRECTION: Your previous draft was REJECTED because: {retry_reason} "
            "Pick a completely fresh setting, user, object, and idea with zero overlap."
            if retry_reason
            else ""
        )

        # Concrete pattern-specific answer-blueprint cues
        answer_cue_by_pattern = {
            "P1_MICRO_TO_MACRO": (
                "For `part_a_answer_concept`, pick ONE deeply relatable, emotionally comforting everyday Indian item (not a generic medical gadget) "
                "and state why it brings comfort. For `part_b_answer_concept`, name ONE specific civic/infrastructure amenity from the real guideline "
                "and describe how it works across macro entrance -> approach -> close-up use. Give 3 warm `micro_details` for Part A vignettes."
            ),
            "P2_CIVIC_CRISIS_INITIATIVES": (
                "For `part_a_answer_concept`, list 4 concrete, logical, sequential human initiatives (each with a crisp 2-4 word ALL-CAPS title) "
                "using realistic immediate actions. For `part_b_answer_concept`, summarize how those 4 initiatives resolve the crisis safely. "
                "In `micro_details`, specify 4 visual panel actions (Panel 1 multi-inset checks, Panel 2 diagonal split action, Panel 3 phone/guiding transition, Panel 4 empathetic recovery)."
            ),
            "P3_OPEN_CULTURAL_MYSTERY": (
                "Remember: in the `scenario`, NEVER name what the character is actually doing—keep it intriguing and open-ended! "
                "Then in `part_a_answer_concept`, reveal a richly observant, authentic Indian craft/cultural activity that fits the setting. "
                "In `part_b_answer_concept`, explain why it matters & what makes it culturally/sensorially special. "
                "In `micro_details`, list 4 foreground/midground/background visual storytelling props (e.g., child/bystander, street animal, tools, hanging tags)."
            ),
            "P4_OBJECT_EXTENSION_STORY": (
                "Remember: NEVER dictate which object the student must draw in the `scenario` or `subquestions`—let the student choose any personal object! "
                "Then in `part_a_answer_concept`, propose a FRESH humble real-world object choice (NEVER a pencil holder/extender!) with approximate true size (in inches/cm) & functional mechanism. "
                "In `part_b_answer_concept`, propose the poetic/personal visual-metaphor connection tying its physical function to a memory/habit. "
                "In `micro_details`, list 4 callout vignettes (hand grip, active usage tip, orthographic view, mechanism zoom)."
            ),
            "P5_BEHAVIOURAL_SEMIOTICS": (
                "For `part_a_answer_concept`, invent 5 distinct 2D VISUAL SIGNAGES (NOT physical gadgets, furniture, or floor tiles!) with abstract human attitude/virtue titles "
                "(like CONSIDERATION, MINDFULNESS, RESTRAINT, SOLIDARITY, EMPATHY—never dry words like 'No Parking') each paired with a clever flat silhouette visual metaphor. "
                "For `part_b_answer_concept`, explain the shared-space human tension these 5 signs gently shift. "
                "In `micro_details`, list the 5 flat 2D sign metaphor silhouettes."
            ),
        }[pattern_id]

        return f"""Create ONE original probable 2027 NID M.Des DAT Prelims question following Pattern {pattern_id} ({spec['label']}).

2026 Pattern Inspiration: {spec['inspired_by_2026']}
Why NID differs from CEED here: {spec['nid_vs_ceed_note']}

Required Question Structure:
{spec['structure_guide']}

Fresh 2027 Scenario Seed (invent an original question grounded in this domain, completely distinct from 2026 Q1-Q5):
{seed_angle}{focus_line}

Difficulty: {difficulty} | Time: {time_minutes} minutes | Total Marks: 20 (split marks cleanly across subquestions to sum to 20).
STRICTLY DO NOT REPEAT OR PARAPHRASE any of these existing questions:
{avoid_str}{retry_line}

Topper-Inspired Answer Direction Rules:
{answer_cue_by_pattern}
- `accent_color`: pick ONE simple marker colour (e.g., "mint teal", "traffic orange", "crimson magenta", "coral red", "warm lime", or "monochrome graphite only" for P3).
- `custom_title_hint`: a punchy 2-5 word hand-lettered sheet title (e.g., "COOLING CLOTH", "PATIENCE & CARE", "CHALK & THREAD").
- `why_asked_in_2027`: 1-2 short plain sentences explaining why this fits 2027 NID M.Des preparation.
- `visual_sketch_prompt`: 18-30 plain visual words describing the hand-drawn solution scene (never write "exam sheet", "realistic", or "20 minutes").
- Keep `scenario`, `instruction`, `constraints`, `sketching_requirements`, and `deliverables` written in plain, everyday English (max 3-5 words per deliverable, zero academic jargon!).
- Keep `scenario` strictly as the 1-2 sentence situation setup (never put `A)` or `B)` task instructions inside `scenario`—put tasks inside `subquestions`).

EXACT REQUIRED JSON FORMAT (use these EXACT top-level and nested key names, no nesting inside extra wrappers):
{{
  "title": "Crisp 4-8 word exam title",
  "scenario": "Vivid 2-3 sentence NID-style everyday human scenario",
  "subquestions": [
    {{
      "label": "A",
      "instruction": "Exact subquestion task in plain English",
      "marks": 10,
      "deliverables": ["Short deliverable 1", "Short deliverable 2"]
    }}
  ],
  "constraints": ["Complete grammatical constraint sentence 1."],
  "sketching_requirements": ["Concrete drawing expectation 1."],
  "why_asked_in_2027": "1-2 sentences explaining 2027 relevance.",
  "part_a_answer_concept": "Topper-calibre concrete answer choice & reasoning for Part A or full question.",
  "part_b_answer_concept": "Topper-calibre Part B connection/rationale (or overall summary if single part).",
  "accent_color": "mint teal",
  "custom_title_hint": "BOLD SHEET TITLE",
  "micro_details": ["Visual detail 1", "Visual detail 2", "Visual detail 3"],
  "visual_sketch_prompt": "18-30 plain visual words of the hand-drawn sheet"
}}"""

    async def _generate_one_slot(
        self,
        settings: AppSettings,
        pattern_id: str,
        seed_angle: str,
        difficulty: str,
        time_minutes: int,
        corpus: List[Tuple[str, str]],
        custom_focus: Optional[str],
        question_order: int,
    ) -> Tuple[StoredGeneratedQuestion, int]:
        spec = NID_2027_PATTERN_SPECS[pattern_id]
        category = str(spec["category"])
        rejected_count = 0
        retry_reason: Optional[str] = None
        parsed: Dict[str, Any] = {}
        raw_response = ""
        model_used = ""
        max_sim = 0.0

        # Try up to 3 attempts (initial + 2 anti-similarity regenerations)
        for attempt_idx in range(3):
            user_prompt = self._build_user_prompt(
                pattern_id=pattern_id,
                seed_angle=seed_angle,
                difficulty=difficulty,
                time_minutes=time_minutes,
                avoid_items=corpus,
                custom_focus=custom_focus,
                retry_reason=retry_reason,
            )
            parsed, raw_response, model_used = await self.llm.generate_custom_json(
                settings=settings,
                system_prompt=FORECAST_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                json_schema=FORECAST_2027_JSON_SCHEMA,
                max_tokens=2400,
            )

            cand_title = str(parsed.get("title") or "").strip()
            cand_scenario = str(parsed.get("scenario") or "").strip()
            cand_sqs = [
                str(sq.get("instruction") or "")
                for sq in (parsed.get("subquestions") or [])
                if isinstance(sq, dict)
            ]

            too_similar, reason, sim_val = check_similarity_against_corpus(
                candidate_title=cand_title,
                candidate_scenario=cand_scenario,
                candidate_subquestions=cand_sqs,
                existing_items=corpus,
            )
            max_sim = sim_val
            if not too_similar:
                break

            rejected_count += 1
            retry_reason = reason or f"Too close to an earlier question (similarity {sim_val:.2f})."
            corpus.append((cand_title, f"{cand_title} {cand_scenario}"))
            # Switch to an even fresher seed on retry
            seed_angle = select_fresh_seed_for_pattern(
                pattern_id, [t for _, t in corpus], custom_focus=custom_focus
            )

        # Unwrap nested topper wrapper if any model outputs it, and normalize fields strictly
        topper_nested = parsed.get("topper_inspired_answer")
        if isinstance(topper_nested, dict):
            for k in ("part_a_answer_concept", "part_b_answer_concept", "micro_details", "object_choice"):
                if k in topper_nested and not parsed.get(k):
                    parsed[k] = topper_nested[k]
        if not parsed.get("part_a_answer_concept") and parsed.get("object_choice"):
            parsed["part_a_answer_concept"] = str(parsed["object_choice"])

        raw_sqs = parsed.get("subquestions") or []
        norm_sqs: List[Dict[str, Any]] = []
        for idx, sq in enumerate(raw_sqs[:3]):
            if not isinstance(sq, dict):
                continue
            label = str(sq.get("label") or sq.get("part") or chr(65 + idx)).strip()[:16]
            raw_inst = sq.get("instruction") or sq.get("prompt") or sq.get("task") or ""
            inst = sanitize_complete_sentence(str(raw_inst).strip())
            if len(inst) < 10:
                inst = f"{inst} Provide clear visual annotations."
            raw_m = sq.get("marks")
            marks = int(raw_m) if isinstance(raw_m, (int, float)) else 10
            marks = max(2, min(30, marks))
            delivs = []
            for d in (sq.get("deliverables") or []):
                clean_d = re.sub(r"\s+", " ", str(d)).strip()
                if not clean_d:
                    continue
                if len(clean_d) > 60:
                    clean_d = clean_d[:60].rsplit(" ", 1)[0]
                delivs.append(clean_d)
            norm_sqs.append({
                "label": label,
                "instruction": inst,
                "marks": marks,
                "deliverables": delivs or ["Annotated sketch"],
            })
        if not norm_sqs:
            norm_sqs = [{
                "label": "A",
                "instruction": "Illustrate and describe your complete visual response clearly.",
                "marks": 20,
                "deliverables": ["Annotated concept sheet"],
            }]

        total_marks = sum(s["marks"] for s in norm_sqs)
        if total_marks < 5:
            norm_sqs[0]["marks"] += 20 - total_marks
            total_marks = 20

        raw_title = str(parsed.get("title") or "").strip()
        if not raw_title or raw_title == "2027 NID Practice Prompt":
            hint = str(parsed.get("custom_title_hint") or "").strip()
            if hint and len(hint) >= 5:
                raw_title = hint.title()
            else:
                raw_title = f"{spec['label'].split('(')[0].strip()}"
        title_clean = raw_title[:175]
        scenario_clean = sanitize_complete_sentence(str(parsed.get("scenario") or "").strip())
        if len(scenario_clean) < 25:
            scenario_clean = f"{scenario_clean} Observe the everyday human situation carefully and respond visually."

        constraints_clean = [
            sanitize_complete_sentence(str(c))
            for c in (parsed.get("constraints") or [])
            if len(str(c).strip()) > 6
        ] or ["Keep drawings grounded in realistic everyday proportions and human empathy."]

        sketch_reqs_clean = [
            sanitize_complete_sentence(str(sr))
            for sr in (parsed.get("sketching_requirements") or [])
            if len(str(sr).strip()) > 6
        ] or ["Use crisp pencil/fineliner linework with concise handwritten captions."]

        full_blob = f"{title_clean} {scenario_clean} " + " ".join(s["instruction"] for s in norm_sqs)
        inferred = classify_question_text(full_blob, explicit_category=category)

        # Build topper-inspired answer sheet prompts
        answer_prompts_raw = assemble_topper_answer_prompts(
            pattern_id=pattern_id,
            title=title_clean,
            scenario=scenario_clean,
            part_a_concept=str(parsed.get("part_a_answer_concept") or ""),
            part_b_concept=str(parsed.get("part_b_answer_concept") or ""),
            accent_color=str(parsed.get("accent_color") or "mint teal"),
            custom_title_hint=str(parsed.get("custom_title_hint") or title_clean.upper()),
            micro_details=[str(m) for m in (parsed.get("micro_details") or []) if str(m).strip()],
        )
        answer_prompts = [AnswerSheetPromptItem(**ap) for ap in answer_prompts_raw]

        novelty_score = round(max(0.0, (1.0 - max_sim) * 100.0), 1)
        forecast_meta = ForecastMetadata(
            pattern_id=pattern_id,
            pattern_label=str(spec["label"]),
            inspired_by_2026=str(spec["inspired_by_2026"]),
            why_asked_in_2027=sanitize_complete_sentence(str(parsed.get("why_asked_in_2027") or "")),
            nid_vs_ceed_note=str(spec["nid_vs_ceed_note"]),
            novelty_score=novelty_score,
            similarity_checked_against=len(corpus),
            answer_prompts=answer_prompts,
        )

        payload = GeneratedQuestionPayload(
            title=title_clean,
            category=category,
            programme_tags=inferred.get("programme_tags") or ["Product Design", "Universal Design"],
            archetypes=inferred.get("archetypes") or ["Human-centred design", "Visual communication"],
            competencies=inferred.get("competencies") or ["Observation", "Empathy", "Visual storytelling"],
            difficulty=difficulty if difficulty in ("Easy", "Medium", "Hard") else "Medium",
            time_minutes=time_minutes,
            total_marks=total_marks,
            scenario=scenario_clean,
            subquestions=norm_sqs,
            constraints=constraints_clean,
            sketching_requirements=sketch_reqs_clean,
            visual_sketch_prompt=str(parsed.get("visual_sketch_prompt") or "")[:300],
            visual_negative_prompt=default_negative_for_category(category),
            evaluation_rubric=_build_category_rubric(category, total_marks),
            practice_priority=5,
            priority_reason=forecast_meta.why_asked_in_2027,
            prediction_confidence="Medium",
            historical_pattern_references=[str(spec["inspired_by_2026"])],
            suggested_time_split=_build_category_time_split(category, time_minutes),
        )

        stored = StoredGeneratedQuestion(
            **payload.model_dump(),
            id=str(uuid.uuid4()),
            generation_mode="forecast_2027",
            exam_paper_id=None,
            question_order=question_order,
            is_saved=False,
            model_used=model_used,
            provider_used=settings.provider,
            practice_priority_score=novelty_score,
            historical_evidence=[str(spec["inspired_by_2026"])],
            model_interpretation=forecast_meta.why_asked_in_2027,
            low_confidence_warning=None,
            forecast_meta=forecast_meta,
            raw_llm_response=raw_response,
            created_at=utc_now_iso(),
        )
        self.db.save_generated_question(stored)
        corpus.append((stored.title, f"{stored.title} {stored.scenario}"))
        return stored, rejected_count

    async def generate(self, req: Forecast2027GenerateRequest) -> Forecast2027GenerateResponse:
        settings = self.db.get_settings()
        corpus = self._collect_existing_corpus()
        pattern_seq = self._choose_pattern_sequence(req.pattern_id, req.count)

        # Pick distinct non-overlapping seeds up-front for every slot in this batch
        chosen_seeds: List[str] = []
        corpus_texts = [t for _, t in corpus]
        for pid in pattern_seq:
            seed = select_fresh_seed_for_pattern(pid, corpus_texts + chosen_seeds, custom_focus=req.custom_focus)
            chosen_seeds.append(seed)

        results: List[StoredGeneratedQuestion] = []
        total_rejected = 0
        warnings: List[str] = []

        # Run sequentially so each slot strictly checks anti-similarity against earlier slots in the same batch!
        for idx, (pid, seed) in enumerate(zip(pattern_seq, chosen_seeds), start=1):
            target_diff = req.difficulty
            if target_diff in ("Mixed", "Random"):
                target_diff = random.choice(["Easy", "Medium", "Hard"])

            q, rej = await self._generate_one_slot(
                settings=settings,
                pattern_id=pid,
                seed_angle=seed,
                difficulty=target_diff,
                time_minutes=req.time_minutes,
                corpus=corpus,
                custom_focus=req.custom_focus,
                question_order=idx,
            )
            results.append(q)
            total_rejected += rej

        if total_rejected > 0:
            warnings.append(
                f"Anti-similarity filter automatically caught and regenerated {total_rejected} overlapping draft(s) "
                "to prevent repetition against 2026 questions and prior 2027 prompts."
            )

        return Forecast2027GenerateResponse(
            questions=results,
            rejected_duplicates_count=total_rejected,
            warnings=warnings,
        )
