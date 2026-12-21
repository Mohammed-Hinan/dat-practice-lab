"""Compiles all verified CEED & NIFT Part A questions from subagent outputs into backend/data/part_a_questions.json."""

from __future__ import annotations

import json
import pathlib
import re
from typing import Any, Dict, List

BRAIN_DIR = pathlib.Path("/Users/mohammedhinanak/.gemini/antigravity/brain")
OUT_PATH = pathlib.Path(__file__).resolve().parents[1] / "data" / "part_a_questions.json"


def extract_json_arrays_from_transcript(conv_id: str) -> List[Dict[str, Any]]:
    for fname in ("transcript_full.jsonl", "transcript.jsonl"):
        p = BRAIN_DIR / conv_id / ".system_generated" / "logs" / fname
        if not p.exists():
            continue
        results: List[Dict[str, Any]] = []
        for raw_line in p.read_text(encoding="utf-8").splitlines():
            if not raw_line.strip():
                continue
            try:
                obj = json.loads(raw_line)
            except Exception:
                continue
            # Check string fields recursively for ```json [ ... ] ```
            blob = json.dumps(obj)
            # Search in 'content' or 'text' fields
            def walk(node: Any) -> None:
                if isinstance(node, str):
                    for m in re.findall(r"```json\s*(\[[\s\S]*?\])\s*```", node):
                        try:
                            arr = json.loads(m)
                            if isinstance(arr, list):
                                results.extend([x for x in arr if isinstance(x, dict) and "question_text" in x])
                        except Exception:
                            pass
                elif isinstance(node, dict):
                    for v in node.values():
                        walk(v)
                elif isinstance(node, list):
                    for v in node:
                        walk(v)
            walk(obj)
        if results:
            return results
    return []


def main() -> None:
    all_qs: List[Dict[str, Any]] = []

    # 1. NIFT Quant & Analytical + CEED 2018/2019/2025/2026 (saved directly to scratch)
    nift_qa_path = BRAIN_DIR / "4bc35c22-e6b4-4875-921d-bb5b1c9e3d89" / "scratch" / "nift_gat_verified_questions.json"
    if nift_qa_path.exists():
        d = json.loads(nift_qa_path.read_text(encoding="utf-8"))
        print(f"Loaded NIFT Quant/Analytical: {len(d)}")
        all_qs.extend(d)

    ceed_extra_path = BRAIN_DIR / "4e50d001-ac44-45cf-ac52-423ef823fb7a" / "scratch" / "ceed_text_questions.json"
    if ceed_extra_path.exists():
        d2 = json.loads(ceed_extra_path.read_text(encoding="utf-8"))
        print(f"Loaded CEED 2018/2019/2025/2026: {len(d2)}")
        all_qs.extend(d2)

    # 2. Extract from subagent transcripts
    for cid, label in [
        ("975d2b70-4fc2-4f52-921b-c6000f1a0247", "CEED 2023-2024"),
        ("e2dc9f5b-7228-4ed5-97b0-8764f5d7a5f8", "CEED 2020-2022"),
        ("375b692c-4ae0-4ee5-a8ea-74feb9629796", "NIFT Verbal/GK"),
    ]:
        extracted = extract_json_arrays_from_transcript(cid)
        print(f"Extracted {label}: {len(extracted)}")
        all_qs.extend(extracted)

    # Deduplicate by normalized question_text and normalize schema
    seen = set()
    cleaned: List[Dict[str, Any]] = []
    counters: Dict[str, int] = {}

    for q in all_qs:
        q_text = (q.get("question_text") or "").strip()
        if not q_text:
            continue
        key = re.sub(r"\s+", " ", q_text.lower())[:120]
        if key in seen:
            continue
        seen.add(key)

        exam = (q.get("exam") or "CEED").upper()
        year = int(q.get("year") or 2024)
        qtype = (q.get("question_type") or "MCQ").upper()
        if qtype not in ("NAT", "MSQ", "MCQ"):
            qtype = "MCQ"

        # Normalize CEED NAT/MSQ marks uniformly to 4 / 0 if 3 was used
        marks = float(q.get("marks") or (4 if qtype in ("NAT", "MSQ") and exam == "CEED" else (3 if exam == "CEED" else 1)))
        neg = float(q.get("negative_marks") if q.get("negative_marks") is not None else (0.5 if exam == "CEED" and qtype == "MCQ" else (0.25 if exam == "NIFT" else 0)))

        prefix = f"{exam.lower()}-{year}"
        counters[prefix] = counters.get(prefix, 0) + 1
        qid = f"{prefix}-{counters[prefix]:03d}"

        cleaned.append({
            "id": qid,
            "exam": exam,
            "year": year,
            "section": q.get("section") or "General",
            "question_type": qtype,
            "question_text": q_text,
            "options": q.get("options") or [],
            "correct_answer": str(q.get("correct_answer") or "").strip(),
            "marks": int(marks) if marks.is_integer() else marks,
            "negative_marks": int(neg) if neg.is_integer() else neg,
            "explanation": (q.get("explanation") or "").strip(),
        })

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(cleaned, indent=2, ensure_ascii=False), encoding="utf-8")
    ceed_cnt = sum(1 for x in cleaned if x["exam"] == "CEED")
    nift_cnt = sum(1 for x in cleaned if x["exam"] == "NIFT")
    print(f"Wrote {len(cleaned)} total verified questions ({ceed_cnt} CEED, {nift_cnt} NIFT) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
