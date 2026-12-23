"""Parse complete NIFT GAT past question papers (2016-2023) + answer keys into backend/data/nift_full_papers.json."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pypdf

PDF_DIR = Path("/Users/mohammedhinanak/.gemini/antigravity/brain/25fefecb-5d86-487f-a303-f49e5563ee6c/scratch/nift_pdfs")
OUT_PATH = Path(__file__).resolve().parents[1] / "data" / "nift_full_papers.json"

LETTER_MAP = {"1": "A", "2": "B", "3": "C", "4": "D", "A": "A", "B": "B", "C": "C", "D": "D"}

PAPERS_META = [
    {
        "id": "cbt-nift-2023-mdes-gat",
        "title": "NIFT M.Des 2023 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2023,
        "programme": "M.Des",
        "duration_minutes": 120,
        "pdf": "2023_mdes_gat.pdf",
        "key": "2023_mdes_key.pdf",
        "parser": "2023",
    },
    {
        "id": "cbt-nift-2023-bdes-gat",
        "title": "NIFT B.Des 2023 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2023,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2023_bdes_gat.pdf",
        "key": "2023_bdes_key.pdf",
        "parser": "2023",
    },
    {
        "id": "cbt-nift-2022-mdes-gat",
        "title": "NIFT M.Des 2022 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2022,
        "programme": "M.Des",
        "duration_minutes": 120,
        "pdf": "2022_mdes_gat.pdf",
        "key": "2022_mdes_key.pdf",
        "parser": "2022",
    },
    {
        "id": "cbt-nift-2022-bdes-gat",
        "title": "NIFT B.Des 2022 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2022,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2022_bdes_gat.pdf",
        "key": "2022_bdes_key.pdf",
        "parser": "2022",
    },
    {
        "id": "cbt-nift-2021-bdes-gat",
        "title": "NIFT B.Des 2021 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2021,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2021_bdes_gat.pdf",
        "key": "2021_bdes_key.pdf",
        "parser": "numbered",
    },
    {
        "id": "cbt-nift-2020-bdes-gat",
        "title": "NIFT B.Des 2020 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2020,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2020_bdes_gat.pdf",
        "key": "2020_bdes_key.pdf",
        "parser": "numbered",
    },
    {
        "id": "cbt-nift-2018-bdes-gat",
        "title": "NIFT B.Des 2018 — Complete Official GAT Sample Paper",
        "exam": "NIFT",
        "year": 2018,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2018_bdes_gat.pdf",
        "key": "2018_bdes_key.pdf",
        "parser": "numbered",
    },
    {
        "id": "cbt-nift-2017-bdes-gat",
        "title": "NIFT B.Des 2017 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2017,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2017_bdes_gat.pdf",
        "key": "2017_bdes_key.pdf",
        "parser": "numbered",
    },
    {
        "id": "cbt-nift-2016-bdes-gat",
        "title": "NIFT B.Des 2016 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2016,
        "programme": "B.Des",
        "duration_minutes": 120,
        "pdf": "2016_bdes_gat.pdf",
        "key": "2016_bdes_key.pdf",
        "parser": "numbered",
    },
]


def load_key(path: Path) -> Dict[int, str]:
    r = pypdf.PdfReader(str(path))
    txt = "\n".join(p.extract_text() or "" for p in r.pages)
    out: Dict[int, str] = {}
    for qn, ans in re.findall(r"\bQ(\d+)\s+([A-Da-d1-4])\b", txt):
        out[int(qn)] = LETTER_MAP[ans.upper()]
    return out


def clean_text(s: str) -> str:
    s = re.sub(r"www\.prepp\.in", "", s, flags=re.I)
    s = re.sub(r"\(1 mark,\s*negative marking\)", "", s, flags=re.I)
    s = re.sub(r"\bPage\s+\d+\b", "", s, flags=re.I)
    s = s.replace("\xa0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def infer_section_and_category(q_text: str, q_num: int, programme: str) -> Tuple[str, str]:
    tl = q_text.lower()
    if any(k in tl for k in ["passage", "synonym", "antonym", "opposite", "best expresses", "idiom", "spelt", "grammatically", "fill in the blank", "preposition", "italicized", "nearest in meaning"]):
        return "Communication & English", "Language, Verbal & Comprehension"
    if any(k in tl for k in ["series", "odd one", "does not belong", "coded", "coding", "direction", "facing", "brother", "sister", "father", "mother", "syllogism", "statement", "conclusion", "mirror", "clock", "ranking", "sitting"]):
        return "Analytical Ability", "Analytical & Logical Reasoning"
    if any(k in tl for k in ["rs.", "percent", "%", "ratio", "average", "profit", "loss", "interest", "speed", "train", "km/hr", "days", "pumps", "age", "ages", "triangle", "circle", "area", "volume", "value of", "x =", "equation", "lcm", "hcf", "probability"]):
        return "Quantitative Ability", "Quantitative & Mathematical Ability"
    if any(k in tl for k in ["india", "minister", "award", "brand", "textile", "fabric", "cotton", "silk", "designer", "fashion", "constitution", "article", "river", "capital", "headquarters", "founded", "olympic", "nobel", "film", "author", "book", "tagore", "unesco", "gst", "rbi"]):
        return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"
    # Fallback by typical NIFT GAT ordering
    if q_num <= 30:
        return "Communication & English", "Language, Verbal & Comprehension"
    if q_num <= 60:
        return "Quantitative Ability", "Quantitative & Mathematical Ability"
    if q_num <= 90:
        return "Analytical Ability", "Analytical & Logical Reasoning"
    return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"


def parse_2023(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
    # Format: Q1. ... \n opt1 \n opt2 \n opt3 \n opt4 \n Answer of above question: ...
    blocks = re.split(r"(?m)^Q(\d+)\.\s*", txt)
    questions: List[Dict[str, Any]] = []
    for i in range(1, len(blocks), 2):
        q_num = int(blocks[i])
        body = clean_text(blocks[i + 1])
        ans_m = re.search(r"Answer of above question:\s*(.+?)(?:\n|$)", body, re.I)
        body_no_ans = re.sub(r"Answer of above question:.*$", "", body, flags=re.I | re.S).strip()
        lines = [ln.strip() for ln in body_no_ans.splitlines() if ln.strip()]
        if len(lines) < 5:
            continue
        opts = lines[-4:]
        q_text = " ".join(lines[:-4]).strip()
        if not q_text or any(len(o) == 0 for o in opts):
            continue
        corr_letter = keys.get(q_num, "")
        if not corr_letter and ans_m:
            ans_txt = ans_m.group(1).strip().lower()
            for idx, o in enumerate(opts):
                if o.strip().lower() == ans_txt:
                    corr_letter = "ABCD"[idx]
                    break
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        sec, cat = infer_section_and_category(q_text, q_num, meta["programme"])
        questions.append({
            "id": f"nift-{meta['year']}-{meta['programme'].lower().replace('.', '')}-{q_num:03d}",
            "exam": "NIFT",
            "year": meta["year"],
            "section": sec,
            "category": cat,
            "subtopic": f"NIFT {meta['programme']} {meta['year']} GAT",
            "question_type": "MCQ",
            "question_text": q_text,
            "options": opts,
            "correct_answer": corr_letter,
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": f"Official NIFT {meta['programme']} {meta['year']} GAT Answer Key: Option {corr_letter} ({opts['ABCD'.index(corr_letter)]}).",
        })
    return questions


def parse_2022(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
    # Format: 1. ... \n opt1 \n opt2 \n opt3 \n opt4 \n (1 mark, negative marking)
    txt = re.sub(r"Master of Design \(GAT\) - SA|Bachelor of Design \(GAT\) - SA", "", txt)
    blocks = re.split(r"(?m)^(\d{1,3})\.\s*", txt)
    questions: List[Dict[str, Any]] = []
    seen = set()
    for i in range(1, len(blocks), 2):
        q_num = int(blocks[i])
        if q_num in seen or q_num < 1 or q_num > 125:
            continue
        seen.add(q_num)
        body = clean_text(blocks[i + 1])
        lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
        if len(lines) < 5:
            continue
        opts = lines[-4:]
        q_text = " ".join(lines[:-4]).strip()
        if len(q_text) < 8 or q_text.lower().rstrip(":").endswith(("find the value of", "simplify", "solve")) or any(len(o) == 0 for o in opts):
            continue
        corr_letter = keys.get(q_num, "")
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        sec, cat = infer_section_and_category(q_text, q_num, meta["programme"])
        questions.append({
            "id": f"nift-{meta['year']}-{meta['programme'].lower().replace('.', '')}-{q_num:03d}",
            "exam": "NIFT",
            "year": meta["year"],
            "section": sec,
            "category": cat,
            "subtopic": f"NIFT {meta['programme']} {meta['year']} GAT",
            "question_type": "MCQ",
            "question_text": q_text,
            "options": opts,
            "correct_answer": corr_letter,
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": f"Official NIFT {meta['programme']} {meta['year']} GAT Answer Key: Option {corr_letter} ({opts['ABCD'.index(corr_letter)]}).",
        })
    return questions


def parse_numbered(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
    # Format: 1. question text ... a) ... b) ... c) ... d) ... OR (a)/(1)
    cleaned = clean_text(txt)
    # Split on question start: newline + 1..100 + .
    blocks = re.split(r"(?m)^(\d{1,3})\.\s+", cleaned)
    questions: List[Dict[str, Any]] = []
    seen = set()
    for i in range(1, len(blocks), 2):
        q_num = int(blocks[i])
        if q_num in seen or q_num < 1 or q_num > 105:
            continue
        seen.add(q_num)
        body = blocks[i + 1].strip()
        # Trim trailing Section headers or next Directions/Passage/Instructions headers
        body = re.split(r"(?m)^(?:SECTION\s+\d+|Directions?\s*[\(:]|Instructions?\s*[\(:]|Passage\s*[-–:])", body)[0].strip()
        body = re.split(r"\s+(?:Instructions?\s*[:\(]|Directions?\s*[:\(])", body)[0].strip()

        # Try (a)/(b)/(c)/(d) or a)/b)/c)/d) or (1)/(2)/(3)/(4)
        opt_match = None
        for pat in [
            r"\(a\)\s*(.+?)\s*\(b\)\s*(.+?)\s*\(c\)\s*(.+?)\s*\(d\)\s*(.+)$",
            r"(?:^|\s)a\)\s*(.+?)\s+b\)\s*(.+?)\s+c\)\s*(.+?)\s+d\)\s*(.+)$",
            r"\(1\)\s*(.+?)\s*\(2\)\s*(.+?)\s*\(3\)\s*(.+?)\s*\(4\)\s*(.+)$",
        ]:
            m = re.search(pat, body, flags=re.S | re.I)
            if m:
                opt_match = m
                break
        if not opt_match:
            continue
        q_text = re.sub(r"\s+", " ", body[:opt_match.start()]).strip()
        opts = [re.sub(r"\s+", " ", opt_match.group(k)).strip() for k in range(1, 5)]
        if len(q_text) < 5 or any(len(o) == 0 for o in opts):
            continue
        corr_letter = keys.get(q_num, "")
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        sec, cat = infer_section_and_category(q_text, q_num, meta["programme"])
        questions.append({
            "id": f"nift-{meta['year']}-{meta['programme'].lower().replace('.', '')}-{q_num:03d}",
            "exam": "NIFT",
            "year": meta["year"],
            "section": sec,
            "category": cat,
            "subtopic": f"NIFT {meta['programme']} {meta['year']} GAT",
            "question_type": "MCQ",
            "question_text": q_text,
            "options": opts,
            "correct_answer": corr_letter,
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": f"Official NIFT {meta['programme']} {meta['year']} GAT Answer Key: Option {corr_letter} ({opts['ABCD'.index(corr_letter)]}).",
        })
    return questions


def main() -> None:
    papers_out: List[Dict[str, Any]] = []
    total_qs = 0
    for meta in PAPERS_META:
        pdf_path = PDF_DIR / meta["pdf"]
        key_path = PDF_DIR / meta["key"]
        if not pdf_path.exists() or not key_path.exists():
            print(f"SKIP {meta['id']}: missing file")
            continue
        r = pypdf.PdfReader(str(pdf_path))
        full_txt = "\n".join((p.extract_text() or "") for p in r.pages)
        keys = load_key(key_path)

        if meta["parser"] == "2023":
            qs = parse_2023(full_txt, keys, meta)
        elif meta["parser"] == "2022":
            qs = parse_2022(full_txt, keys, meta)
        else:
            qs = parse_numbered(full_txt, keys, meta)

        total_qs += len(qs)
        print(f"{meta['id']:26s} | extracted={len(qs):3d} / keys={len(keys):3d}")
        if qs:
            papers_out.append({
                "id": meta["id"],
                "title": meta["title"],
                "exam": "NIFT",
                "year": meta["year"],
                "programme": meta["programme"],
                "description": (
                    f"Complete {meta['year']} NIFT {meta['programme']} General Ability Test (GAT) compiled from the "
                    f"archived question paper and official answer key ({len(qs)} MCQs, +1 / -0.25)."
                ),
                "duration_minutes": meta["duration_minutes"],
                "sections": [
                    "Quantitative Ability",
                    "Analytical Ability",
                    "Communication & English",
                    "GK & Textile Affairs",
                ],
                "group_by": "section",
                "marking_summary": "MCQ: +1 mark  •  Negative Marking: -0.25 mark",
                "questions": qs,
                "total_marks": sum(q["marks"] for q in qs),
            })

    OUT_PATH.write_text(json.dumps(papers_out, indent=2, ensure_ascii=False))
    print(f"\nSaved {len(papers_out)} complete NIFT GAT papers ({total_qs} total questions) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
