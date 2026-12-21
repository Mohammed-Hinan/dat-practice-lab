"""Categorizes newly extracted CEED 2019-2025 questions using the configured LLM
and generates a 50-question pattern-trained seed bank (5 per category) into
backend/data/part_a_generated_seed.json.
"""

from __future__ import annotations

import asyncio
import json
import pathlib
import re
import sys
import uuid

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app.database import Database, utc_now_iso
from app.llm_service import LLMService
from app.part_a_store import (
    PART_A_BATCH_JSON_SCHEMA,
    PART_A_CATEGORIES,
    build_part_a_generation_prompts,
)

VISUAL_JSON = REPO_ROOT / "backend" / "data" / "ceed_visual_papers.json"
SEED_JSON = REPO_ROOT / "backend" / "data" / "part_a_generated_seed.json"

CAT_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "category": {"type": "string", "enum": PART_A_CATEGORIES},
                    "subtopic": {"type": "string"},
                },
                "required": ["id", "category", "subtopic"],
            },
        }
    },
    "required": ["items"],
}


async def categorize_new_years() -> None:
    db = Database()
    settings = db.get_settings()
    llm = LLMService()

    papers = json.loads(VISUAL_JSON.read_text(encoding="utf-8"))
    target_years = {2025, 2022, 2021, 2020, 2019}
    to_classify = []
    q_map = {}
    for p in papers:
        for q in p["questions"]:
            if q["year"] in target_years:
                q_map[q["id"]] = q
                to_classify.append({
                    "id": q["id"],
                    "type": q["question_type"],
                    "text": q["question_text"],
                })

    print(f"Classifying {len(to_classify)} CEED 2019-2025 questions...")
    sys_p = (
        "You are a CEED Part A syllabus classifier. Classify each question into EXACTLY one of these 10 categories:\n"
        + "\n".join(f"- {c}" for c in PART_A_CATEGORIES)
        + '\nReturn ONLY JSON: {"items": [{"id": "...", "category": "...", "subtopic": "2-4 word subtopic"}]}.'
    )

    batch_size = 36
    updated = 0
    for i in range(0, len(to_classify), batch_size):
        chunk = to_classify[i : i + batch_size]
        usr_p = "Classify these CEED Part A questions:\n" + json.dumps(chunk, ensure_ascii=False)
        try:
            data, _, _ = await llm.generate_custom_json(
                settings=settings,
                system_prompt=sys_p,
                user_prompt=usr_p,
                json_schema=CAT_SCHEMA,
                max_tokens=2600,
            )
            items = data.get("items") if isinstance(data, dict) else []
            for it in items or []:
                qid = it.get("id")
                cat = it.get("category")
                sub = (it.get("subtopic") or "").strip()
                if qid in q_map and cat in PART_A_CATEGORIES:
                    q_map[qid]["category"] = cat
                    if sub:
                        q_map[qid]["subtopic"] = sub
                    updated += 1
        except Exception as exc:
            print(f"  Batch {i//batch_size + 1} warning: {exc}")

    VISUAL_JSON.write_text(json.dumps(papers, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Updated {updated}/{len(to_classify)} questions in {VISUAL_JSON}")


async def generate_seed_bank() -> None:
    db = Database()
    settings = db.get_settings()
    llm = LLMService()

    all_seed: list = []
    for cat in PART_A_CATEGORIES:
        print(f"Generating 5 pattern-trained questions for: {cat}...")
        sys_p, usr_p, resolved_cat = build_part_a_generation_prompts(
            category=cat,
            exam="ALL",
            count=5,
        )
        try:
            data, raw_text, _ = await llm.generate_custom_json(
                settings=settings,
                system_prompt=sys_p,
                user_prompt=usr_p,
                json_schema=PART_A_BATCH_JSON_SCHEMA,
                max_tokens=2800,
            )
            raw_qs = data.get("questions") if isinstance(data, dict) else None
            if not isinstance(raw_qs, list) or not raw_qs:
                stripped = raw_text.strip().strip("`")
                if stripped.startswith("json"):
                    stripped = stripped[4:].strip()
                parsed_raw = json.loads(stripped)
                if isinstance(parsed_raw, list):
                    raw_qs = parsed_raw
                elif isinstance(parsed_raw, dict) and isinstance(parsed_raw.get("questions"), list):
                    raw_qs = parsed_raw["questions"]

            count_added = 0
            for q in (raw_qs or [])[:5]:
                qt = str(q.get("question_type") or "MCQ").upper()
                if qt not in ("NAT", "MSQ", "MCQ"):
                    qt = "MCQ"
                ex = str(q.get("exam") or "CEED").upper()
                ex = "NIFT" if "NIFT" in ex else "CEED"
                marks = 4 if (ex == "CEED" and qt in ("NAT", "MSQ")) else (3 if ex == "CEED" else 1)
                neg = 1 if (ex == "CEED" and qt == "MSQ") else (0.5 if (ex == "CEED" and qt == "MCQ") else (0.25 if ex == "NIFT" else 0))
                opts = q.get("options") if isinstance(q.get("options"), list) else []
                if qt == "NAT":
                    opts = []
                else:
                    opts = [re.sub(r"^\s*\(?[A-Da-d]\)?[\.\)\:]\s*", "", str(o)).strip() for o in opts]
                q_txt = str(q.get("question_text") or q.get("question") or "").strip()
                if not q_txt:
                    continue
                all_seed.append({
                    "id": f"parta-seed-{uuid.uuid4().hex[:10]}",
                    "exam": ex,
                    "year": 2027,
                    "section": str(q.get("section") or resolved_cat),
                    "category": resolved_cat,
                    "subtopic": str(q.get("subtopic") or "AI Practice"),
                    "question_type": qt,
                    "question_text": q_txt,
                    "options": opts,
                    "correct_answer": str(q.get("correct_answer") or "").strip(),
                    "marks": marks,
                    "negative_marks": neg,
                    "explanation": str(q.get("explanation") or "").strip(),
                    "is_ai_generated": True,
                    "created_at": utc_now_iso(),
                })
                count_added += 1
            print(f"  -> added {count_added} questions")
        except Exception as exc:
            print(f"  -> error for {cat}: {exc}")

    SEED_JSON.write_text(json.dumps(all_seed, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved {len(all_seed)} pattern-trained questions -> {SEED_JSON}")


async def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode in ("categorize", "all"):
        await categorize_new_years()
    if mode in ("seed", "all"):
        await generate_seed_bank()


if __name__ == "__main__":
    asyncio.run(main())
