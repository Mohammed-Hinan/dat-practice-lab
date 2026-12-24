"""Verify all 99 NIFT B.Des 2025 PNG questions using Gemini Vision (gemini-3.5-flash-lite) and update nift_full_papers.json."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import re
from pathlib import Path
from typing import Any, Dict

import httpx

ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / "backend" / ".env"
IMG_DIR = ROOT / "frontend" / "public"
PAPERS_PATH = ROOT / "backend" / "data" / "nift_full_papers.json"


def load_gemini_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text().splitlines():
            if line.startswith("GEMINI_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError("GEMINI_API_KEY not found")


PROMPT = """You are an expert NIFT GAT examiner solving the multiple-choice question shown in the attached image.
Read the question, any passage/table, and all four labeled options (A), (B), (C), (D) carefully.
Compute/verify the answer step-by-step and output STRICT JSON (no markdown fences):
{"correct_answer": "A"|"B"|"C"|"D", "explanation": "Concise 1-3 sentence explanation stating why that option is correct and quoting its text."}"""


async def solve_one(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    api_key: str,
    q: Dict[str, Any],
) -> tuple[str, Dict[str, str]]:
    img_rel = q["image_url"].lstrip("/")
    img_path = IMG_DIR / img_rel
    b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
    url = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    payload = {
        "model": "gemini-3.5-flash-lite",
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                ],
            }
        ],
        "temperature": 0.1,
        "max_tokens": 500,
        "response_format": {"type": "json_object"},
    }
    async with sem:
        for attempt in range(6):
            try:
                resp = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {api_key}"},
                    json=payload,
                    timeout=45.0,
                )
                if resp.status_code in (429, 503):
                    await asyncio.sleep(3.5 * (attempt + 1))
                    continue
                resp.raise_for_status()
                data = resp.json()
                raw = data["choices"][0]["message"]["content"].strip()
                m_obj = re.search(r"\{.*\}", raw, re.S)
                if m_obj:
                    raw = m_obj.group(0)
                parsed = json.loads(raw)
                ans = str(parsed.get("correct_answer", "")).strip().upper()
                exp = str(parsed.get("explanation", "")).strip()
                if ans in ("A", "B", "C", "D") and exp:
                    return q["id"], {"correct_answer": ans, "explanation": exp}
            except Exception as e:
                if attempt == 5:
                    print(f"ERR {q['id']}: {e}")
                await asyncio.sleep(2.0 * (attempt + 1))
    return q["id"], {}


async def main() -> None:
    api_key = load_gemini_key()
    papers = json.loads(PAPERS_PATH.read_text(encoding="utf-8"))
    p25 = next(p for p in papers if p["id"] == "cbt-nift-2025-bdes-gat")

    todo = [q for q in p25["questions"] if not q.get("explanation", "").startswith("NIFT B.Des 2025 GAT — ")]
    print(f"Remaining to verify: {len(todo)}")
    sem = asyncio.Semaphore(4)
    async with httpx.AsyncClient() as client:
        results = await asyncio.gather(
            *(solve_one(client, sem, api_key, q) for q in todo)
        )

    res_map = dict(results)
    updated = 0
    for q in p25["questions"]:
        r = res_map.get(q["id"])
        if r:
            q["correct_answer"] = r["correct_answer"]
            q["explanation"] = f"NIFT B.Des 2025 GAT — {r['explanation']}"
            updated += 1

    PAPERS_PATH.write_text(json.dumps(papers, indent=2, ensure_ascii=False))
    print(f"Verified {updated}/{len(p25['questions'])} NIFT 2025 B.Des questions via Gemini Vision.")


if __name__ == "__main__":
    asyncio.run(main())
