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


FORECAST_SYSTEM_PROMPT = """You are an experienced NID M.Des DAT Prelims question setter creating probable 2027 exam questions and topper-inspired answer guides.

LANGUAGE & SIMPLICITY RULE (SUPER IMPORTANT):
- Write questions and all labels inside answer sheets in VERY SIMPLE, CLEAR, CONVERSATIONAL INDIAN ENGLISH (Class 8-10 reading level).
- FORBIDDEN WORDS: Never use dramatic adjectives or clinical/academic jargon like "sweltering", "relentless", "scorching", "utterly fails", "thermal challenge", "geriatric", "thermoregulating", "therapeutic", "ergonomic features", "spatial context", "semiotics", "interventions", "dehydration", "civic grace", or "stakeholders".

CRITICAL VOICE DIFFERENCE (NID M.Des vs CEED):
- NID M.Des questions are NOT narrow CEED specs or rigid checklists.
- VARY YOUR OPENING & QUESTION STRUCTURE: Do NOT repeatedly start scenarios with "You are..." or "In a crowded...". Follow the distinct structure of the assigned NID style (care trip, problem observation, open mystery, object philosophy, visual fact graphic, step-by-step guide, single-prop teaching, 3-element story twist, 2045 future vs timeless, or expression/plan-to-3D).
- Keep scenarios to 1-2 short plain sentences and instructions to 1-2 short direct sentences.
- Leave real choice to the student whenever the style calls for it (pick their own object, invent 4-5 ways/signs, deduce an activity, craft a story).

ESSENCE OF TOPPER ANSWERS (TAILOR-MADE, ZERO HARDBOUND CONTRADICTIONS):
- Do NOT force rigid layout rules (no mandatory magenta block, diagonal split, or object-border if it doesn't naturally fit the question).
- Instead, capture the TRUE ESSENCE of top NID M.Des answer sheets:
  1. 100% Question & Character Fidelity: Match the EXACT user, age, role, and setting from your generated question! (e.g., if the question is about a young expectant sister, draw a young pregnant woman—NEVER an elderly person!).
  2. Humble, Warm, Relatable Choices: Choose ordinary everyday Indian items, caring gestures, or clever visual metaphors over sterile gadgets or corporate terms.
  3. Clean Sketchbook Craft: Clean off-white paper, confident graphite pencil & black fineliner ink linework, custom hand-lettered title, clear scale/usage context, short plain-English handwritten labels (3-6 words each), generous white breathing space, and ONE restrained accent marker colour (or pure monochrome graphite for observational street scenes).
  4. Strict Part A vs Part B Distinction & Multiple Options:
     - When a question has separate visual tasks for Part A and Part B (like P1 or P4), give 2 distinct tailor-made options for "Part A" AND 2 distinct tailor-made options for "Part B" (4 options total), keeping Part A strictly focused on Part A's task and Part B strictly focused on Part B's task.
     - When a question has one unified drawing sheet (like P2, P3, or P5), give 2 distinct tailor-made options for "Full Sheet" (2 options total) with all written points clearly included.
  5. Image-Prompt Hygiene: Inside each option's `copyable_prompt`, NEVER mention past exam names/years/examples ("2026", "Q1A", "AIR-2", "grandmother", "home utensils", "pencil holder", "meter chai", "Chandru") so image generators render ONLY this exact question's subject without hallucinating old characters.

Return ONLY one valid compact JSON object matching all requested keys."""


FORECAST_2027_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "minLength": 6, "maxLength": 110},
        "scenario": {"type": "string", "minLength": 25, "maxLength": 550},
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
        "answer_options": {
            "type": "array",
            "minItems": 2,
            "maxItems": 4,
            "items": {
                "type": "object",
                "properties": {
                    "part_label": {"type": "string", "minLength": 4, "maxLength": 40},
                    "option_label": {"type": "string", "minLength": 4, "maxLength": 24},
                    "option_title": {"type": "string", "minLength": 4, "maxLength": 80},
                    "sheet_archetype": {"type": "string", "minLength": 4, "maxLength": 90},
                    "layout_grammar": {"type": "string", "minLength": 12, "maxLength": 240},
                    "accent_palette": {"type": "string", "minLength": 8, "maxLength": 110},
                    "answer_direction": {"type": "string", "minLength": 15, "maxLength": 320},
                    "written_points": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 6,
                        "items": {"type": "string", "minLength": 3, "maxLength": 120},
                    },
                    "copyable_prompt": {"type": "string", "minLength": 60, "maxLength": 1400},
                },
                "required": [
                    "part_label",
                    "option_label",
                    "option_title",
                    "sheet_archetype",
                    "layout_grammar",
                    "accent_palette",
                    "answer_direction",
                    "written_points",
                    "copyable_prompt",
                ],
                "additionalProperties": False,
            },
        },
        "visual_sketch_prompt": {"type": "string", "minLength": 20, "maxLength": 260},
    },
    "required": [
        "title",
        "scenario",
        "subquestions",
        "constraints",
        "sketching_requirements",
        "why_asked_in_2027",
        "answer_options",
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

        # Prioritize least-recently-used styles AND spread across distinct skill buckets
        existing_2027 = self.db.list_generated_questions(generation_mode="forecast_2027", limit=60)
        counts = {pid: 0 for pid in all_pids}
        for q in existing_2027:
            if q.forecast_meta and q.forecast_meta.pattern_id in counts:
                counts[q.forecast_meta.pattern_id] += 1

        sorted_pids = sorted(all_pids, key=lambda pid: (counts[pid], random.random()))
        selected: List[str] = []
        used_buckets: set[str] = set()

        # Pass 1: pick across distinct diversity buckets first so a 5-Q paper never repeats the same feel
        for pid in sorted_pids:
            bucket = str(NID_2027_PATTERN_SPECS[pid].get("diversity_bucket", pid))
            if bucket not in used_buckets:
                selected.append(pid)
                used_buckets.add(bucket)
                if len(selected) == count:
                    return selected

        # Pass 2: fill remaining slots with least-used unused styles
        for pid in sorted_pids:
            if pid not in selected:
                selected.append(pid)
                if len(selected) == count:
                    return selected

        while len(selected) < count:
            selected.append(sorted_pids[len(selected) % len(sorted_pids)])
        return selected[:count]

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

        # Tailor-made multi-option topper answer cues per style (without hardbound contradictions)
        answer_cue_by_pattern = {
            "P1_MICRO_TO_MACRO": (
                "If using Format A (Care Trip -> Public Body): generate 4 items in `answer_options` — 2 distinct options for `Part A` (Option 1 & Option 2, "
                "each picking a warm everyday item for the exact person in the scenario, listing 4-5 items in `written_points`) AND 2 distinct options for `Part B` "
                "(Option 1 & Option 2, picking a real public facility, listing 5 facilities in `written_points`). "
                "If using Format B (Lived Difficulty -> Ideas): generate 2-4 options covering the 5 difficulties in `written_points` and illustrating clear practical improvements."
            ),
            "P2_CIVIC_CRISIS_INITIATIVES": (
                "Generate 2 distinct creative options in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2). "
                "Put the 4 initiative titles+descriptions (or 5 everyday problems) in `written_points`, and make `copyable_prompt` depict the hand-drawn sequence or problem-and-fix sheet cleanly."
            ),
            "P3_OPEN_CULTURAL_MYSTERY": (
                "Remember: in the `scenario`, NEVER name what the character is doing—keep it open! "
                "Then generate 2 distinct creative interpretations in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2 — two different plausible "
                "local Indian cultural/craft activities this person could be doing there). Put exactly 3 clear answers matching A (What), B (Why important), and C (What's special) "
                "in `written_points`, and make `copyable_prompt` a pure monochrome graphite/fineliner 3-tier observational scene with authentic local props."
            ),
            "P4_OBJECT_EXTENSION_STORY": (
                "Remember: in Format A, NEVER dictate a specific object inside `scenario` or `subquestions`—let the student choose any personal object! "
                "Generate 4 items in `answer_options`: 2 distinct options for `Part A` (Option 1 & Option 2 — real scale/proportion & mechanism) AND 2 matching options for `Part B` "
                "(Option 1 & Option 2 — life connection or everyday usage). Keep Part A strictly separate from Part B."
            ),
            "P5_BEHAVIOURAL_SEMIOTICS": (
                "Generate 2 distinct visual-communication options in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2). "
                "For Behavioural Signs: list all 5 attitude titles + brief descriptions in `written_points`. For Visual Fact Graphics: explain the visual metaphor clearly in `written_points`. "
                "For Book Cover / Emblem: list design rationale & application notes in `written_points`. Keep `copyable_prompt` crisp, bold, and graphic."
            ),
            "P6_VISUAL_HOW_TO_GUIDE": (
                "Generate 2 distinct step-by-step visual guide options in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2 — e.g., two different visual storytelling layouts "
                "or perspectives teaching the exact same task). Put the 5 clear steps in `written_points`, and make `copyable_prompt` show a 5-frame wordless hand-drawn guide easy for the learner to follow."
            ),
            "P7_SINGLE_PROP_LATERAL_CRAFT": (
                "Generate 2 distinct creative concept options in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2 — two genuinely different inventions, teaching games, or material constructions). "
                "Put the key values/steps/material traits cleanly in `written_points`, and make `copyable_prompt` depict clean hand-drawn sketches showing hands and process in action."
            ),
            "P8_THREE_ELEMENT_STORY": (
                "Generate 2 distinct story/storyboard options in `answer_options` with `part_label`: \"Full Sheet\" (Option 1 & Option 2 — two completely different twists/story arcs using the prompt's elements). "
                "Put the 4 story beats (or 4-5 storyboard beat summaries) in `written_points`, and make `copyable_prompt` depict the key wordless dramatic moment or clean storyboard grid."
            ),
            "P9_FUTURE_VS_TIMELESS": (
                "Generate 4 items in `answer_options`: 2 options for `Part A` (Option 1 & Option 2 — two different grounded visions of the future Indian scene) AND 2 options for `Part B` "
                "(listing 5 timeless things from today that remain unchanged in `written_points` and illustrating one vivid timeless human habit)."
            ),
            "P10_OBSERVATIONAL_EMOTION_POV": (
                "Generate 2 distinct visual composition options in `answer_options` with `part_label`: \"Full Sheet\" (or `Part A` + `Part B` if Plan-to-3D!). "
                "Put the 5 observed visual cues / expressions / spatial zones in `written_points`, and make `copyable_prompt` focus on expressive human postures, faces, or clean eye-level 3D depth."
            ),
        }.get(
            pattern_id,
            "Generate 2-4 tailor-made options in `answer_options` cleanly matching each part of the question.",
        )

        return f"""Create ONE original probable 2027 NID M.Des DAT Prelims question following Pattern {pattern_id} ({spec['label']}).

2026 Pattern Reference (for question-asking style ONLY—never copy its characters/objects): {spec['inspired_by_2026']}
Why NID differs from CEED here: {spec['nid_vs_ceed_note']}

Required Question Structure:
{spec['structure_guide']}

Fresh 2027 Scenario Seed:
{seed_angle}{focus_line}

Difficulty: {difficulty} | Time: {time_minutes} minutes | Total Marks: 20 (split marks cleanly across subquestions to sum to 20).
STRICTLY DO NOT REPEAT OR PARAPHRASE any of these existing questions:
{avoid_str}{retry_line}

Tailor-Made Multi-Option Answer Prompt Rules:
{answer_cue_by_pattern}
- Every `copyable_prompt` MUST be 100% tailored to THIS question, depict the EXACT people/age/role in `scenario`, use plain everyday English handwritten callouts (no clinical/academic words), off-white sketchbook paper, hand-drawn graphite/fineliner ink linework (explicitly end with "hand-drawn sketchbook illustration, no photorealism, no 3D render" and never use the word "realistic"), custom hand-lettered title, and at most ONE restrained accent colour.
- NEVER mention past exam words ("2026", "Q1A", "AIR-2", "grandmother", "home utensils", "pencil holder", "meter chai", "Chandru") inside `copyable_prompt`.
- Keep `scenario`, `instruction`, `constraints`, `sketching_requirements`, and `deliverables` in very simple everyday English (max 3-5 words per deliverable). Never put `A)` or `B)` inside `scenario`.

EXACT REQUIRED JSON FORMAT (use these EXACT keys):
{{
  "title": "Crisp 4-8 word exam title",
  "scenario": "1-2 short plain sentences setting the situation",
  "subquestions": [
    {{
      "label": "A",
      "instruction": "Exact subquestion task in simple English",
      "marks": 10,
      "deliverables": ["Short deliverable 1", "Short deliverable 2"]
    }}
  ],
  "constraints": ["Simple practical constraint sentence."],
  "sketching_requirements": ["Simple drawing note sentence."],
  "why_asked_in_2027": "1-2 short plain sentences explaining 2027 relevance.",
  "answer_options": [
    {{
      "part_label": "Part A",
      "option_label": "Option 1",
      "option_title": "3-6 word concept title",
      "sheet_archetype": "Concise sheet approach fitting this exact task",
      "layout_grammar": "Short natural description of how this sheet is composed",
      "accent_palette": "Graphite pencil & fineliner + 1 warm sage green marker accent",
      "answer_direction": "1-2 plain sentences explaining this topper-style answer choice",
      "written_points": ["Point 1", "Point 2", "Point 3", "Point 4"],
      "copyable_prompt": "Detailed 90-140 word Gemini sketchbook prompt strictly matching the exact people, setting, and task of this option..."
    }}
  ],
  "visual_sketch_prompt": "18-28 plain visual words describing the main drawn solution"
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
                max_tokens=3600,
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

        # Parse tailor-made answer_options directly from LLM (zero hardbound contradictions),
        # with clean multi-option fallback for legacy mock payloads.
        raw_opts = parsed.get("answer_options")
        answer_prompts: List[AnswerSheetPromptItem] = []
        if isinstance(raw_opts, list) and len(raw_opts) > 0:
            single_sheet_pids = {
                "P2_CIVIC_CRISIS_INITIATIVES",
                "P3_OPEN_CULTURAL_MYSTERY",
                "P5_BEHAVIOURAL_SEMIOTICS",
                "P6_VISUAL_HOW_TO_GUIDE",
                "P7_SINGLE_PROP_LATERAL_CRAFT",
                "P8_THREE_ELEMENT_STORY",
            }
            force_unified_sheet = pattern_id in single_sheet_pids and len(raw_opts) <= 2
            for idx, opt in enumerate(raw_opts[:4]):
                if not isinstance(opt, dict):
                    continue
                if force_unified_sheet:
                    p_label = "Full Sheet"
                    o_label = f"Option {idx + 1}"
                else:
                    p_label = str(opt.get("part_label") or ("Part A" if idx < 2 and pattern_id in ("P1_MICRO_TO_MACRO", "P4_OBJECT_EXTENSION_STORY", "P9_FUTURE_VS_TIMELESS") else "Full Sheet")).strip()
                    o_label = str(opt.get("option_label") or f"Option {(idx % 2) + 1}").strip()
                o_title = str(opt.get("option_title") or "").strip()
                cprompt = str(opt.get("copyable_prompt") or "").strip()
                if not cprompt:
                    continue
                wpoints = [str(w).strip() for w in (opt.get("written_points") or []) if str(w).strip()]
                answer_prompts.append(
                    AnswerSheetPromptItem(
                        part_label=p_label,
                        option_label=o_label,
                        option_title=o_title,
                        sheet_archetype=str(opt.get("sheet_archetype") or "Tailor-Made Sketchbook Sheet").strip(),
                        layout_grammar=str(opt.get("layout_grammar") or "Clear hand-drawn layout matching the question prompt.").strip(),
                        accent_palette=str(opt.get("accent_palette") or "Graphite & fineliner ink + 1 restrained marker accent").strip(),
                        answer_direction=str(opt.get("answer_direction") or "").strip(),
                        written_points=wpoints,
                        copyable_prompt=cprompt,
                    )
                )

        if not answer_prompts:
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
