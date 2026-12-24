"""Parse complete NIFT GAT past question papers (2016-2023) + answer keys + diagrams into backend/data/nift_full_papers.json."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pypdf

PDF_DIR = Path("/Users/mohammedhinanak/.gemini/antigravity/brain/25fefecb-5d86-487f-a303-f49e5563ee6c/scratch/nift_pdfs")
OUT_PATH = Path(__file__).resolve().parents[1] / "data" / "nift_full_papers.json"

LETTER_MAP = {"1": "A", "2": "B", "3": "C", "4": "D", "A": "A", "B": "B", "C": "C", "D": "D"}

IMAGE_MAP: Dict[str, str] = {
    "nift-2023-mdes-079": "/part_a_images/nift_2023_mdes_q79.png",
    "nift-2023-mdes-086": "/part_a_images/nift_2023_mdes_q86.png",
    "nift-2023-mdes-089": "/part_a_images/nift_2023_mdes_q89.png",
    "nift-2023-mdes-091": "/part_a_images/nift_2023_mdes_q91.png",
    "nift-2023-mdes-105": "/part_a_images/nift_2023_mdes_q105.png",
    "nift-2023-bdes-067": "/part_a_images/nift_2023_bdes_q67.png",
    "nift-2023-bdes-075": "/part_a_images/nift_2023_bdes_q75.png",
}

UNSOLVABLE_WITHOUT_IMAGE_RE = re.compile(
    r"(\bvenn diagram\b|\badjoining figure\b|\bgiven figure\b|\bfigure given below\b|\bfigure below\b|\bfollowing figure\b|\babove figure\b|"
    r"\bfrom the third target\b|\bshaded region\b|\bshaded area\b|\bfollowing graph\b|\bgiven graph\b|\bbar graph\b|\bpie chart\b|"
    r"\btable given below\b|\bfollowing table\b|\bmirror image\b|\bwater image\b|\bpaper folding\b|"
    r"^find the missing number\??$|^what is the number missing)",
    re.I,
)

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
    # Strip Devanagari/Hindi & Private Use Area PDF glyphs
    s = re.sub(r"[\u0900-\u097F]+", "", s)
    s = re.sub(r"[\uf000-\uf8ff]+", "", s)
    s = s.replace("\xa0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def is_valid_question(q_id: str, q_text: str, opts: List[str]) -> bool:
    if len(q_text) < 8:
        return False
    if q_text.lower().rstrip(":").endswith(("find the value of", "simplify", "solve", "equal to")):
        return False
    if any(len(o) == 0 for o in opts):
        return False
    if q_id not in IMAGE_MAP and UNSOLVABLE_WITHOUT_IMAGE_RE.search(q_text):
        return False
    return True


SECTION_CAT_MAP: Dict[str, str] = {
    "Communication & English": "Language, Verbal & Comprehension",
    "Quantitative Ability": "Quantitative & Mathematical Ability",
    "Analytical Ability": "Analytical & Logical Reasoning",
    "GK & Textile Affairs": "GK, Culture, Textiles & Current Affairs",
}

PAPER_SECTION_RANGES: Dict[str, List[Tuple[int, int, str]]] = {
    "cbt-nift-2023-mdes-gat": [
        (1, 60, "Communication & English"),
        (61, 80, "Quantitative Ability"),
        (81, 105, "Analytical Ability"),
        (106, 120, "GK & Textile Affairs"),
    ],
    "cbt-nift-2023-bdes-gat": [
        (1, 50, "Communication & English"),
        (51, 70, "Quantitative Ability"),
        (71, 85, "Analytical Ability"),
        (86, 100, "GK & Textile Affairs"),
    ],
    "cbt-nift-2022-mdes-gat": [
        (1, 20, "Quantitative Ability"),
        (21, 42, "Analytical Ability"),
        (43, 57, "GK & Textile Affairs"),
        (58, 60, "Quantitative Ability"),
        (61, 120, "Communication & English"),
    ],
    "cbt-nift-2022-bdes-gat": [
        (1, 20, "Quantitative Ability"),
        (21, 35, "Analytical Ability"),
        (36, 50, "GK & Textile Affairs"),
        (51, 100, "Communication & English"),
    ],
    "cbt-nift-2021-bdes-gat": [
        (1, 50, "Communication & English"),
        (51, 70, "Quantitative Ability"),
        (71, 85, "Analytical Ability"),
        (86, 100, "GK & Textile Affairs"),
    ],
    "cbt-nift-2020-bdes-gat": [
        (1, 50, "Communication & English"),
        (51, 70, "Quantitative Ability"),
        (71, 85, "Analytical Ability"),
        (86, 100, "GK & Textile Affairs"),
    ],
    "cbt-nift-2018-bdes-gat": [
        (1, 50, "Communication & English"),
        (51, 65, "Analytical Ability"),
        (66, 85, "Quantitative Ability"),
        (86, 100, "GK & Textile Affairs"),
    ],
    "cbt-nift-2017-bdes-gat": [
        (1, 15, "Analytical Ability"),
        (16, 30, "GK & Textile Affairs"),
        (31, 55, "Communication & English"),
        (56, 75, "Quantitative Ability"),
        (76, 100, "Communication & English"),
    ],
    "cbt-nift-2016-bdes-gat": [
        (1, 20, "Quantitative Ability"),
        (21, 65, "Communication & English"),
        (66, 85, "Analytical Ability"),
        (86, 100, "GK & Textile Affairs"),
    ],
}


def infer_section_and_category(paper_id: str, q_num: int) -> Tuple[str, str]:
    for lo, hi, sec in PAPER_SECTION_RANGES.get(paper_id, []):
        if lo <= q_num <= hi:
            return sec, SECTION_CAT_MAP[sec]
    return "GK & Textile Affairs", SECTION_CAT_MAP["GK & Textile Affairs"]


def build_q(meta: Dict[str, Any], q_num: int, q_text: str, opts: List[str], corr_letter: str) -> Optional[Dict[str, Any]]:
    q_id = f"nift-{meta['year']}-{meta['programme'].lower().replace('.', '')}-{q_num:03d}"
    q_text = clean_text(q_text)
    opts = [clean_text(o) for o in opts]
    if not is_valid_question(q_id, q_text, opts):
        return None
    sec, cat = infer_section_and_category(meta["id"], q_num)
    item: Dict[str, Any] = {
        "id": q_id,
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
    }
    if q_id in IMAGE_MAP:
        item["image_url"] = IMAGE_MAP[q_id]
    return item


def parse_2023(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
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
        corr_letter = keys.get(q_num, "")
        if not corr_letter and ans_m:
            ans_txt = ans_m.group(1).strip().lower()
            for idx, o in enumerate(opts):
                if o.strip().lower() == ans_txt:
                    corr_letter = "ABCD"[idx]
                    break
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        item = build_q(meta, q_num, q_text, opts, corr_letter)
        if item:
            questions.append(item)
    return questions


def parse_2022(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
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
        corr_letter = keys.get(q_num, "")
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        item = build_q(meta, q_num, q_text, opts, corr_letter)
        if item:
            questions.append(item)
    return questions


def extract_passages(cleaned_txt: str) -> List[Tuple[int, str]]:
    """Find (char_pos, passage_text) pairs for Passage blocks in 2016-2021 PDFs."""
    passages: List[Tuple[int, str]] = []
    for m in re.finditer(r"(?:Passage\s*[-–:]?\s*[IVX0-9]*\s*[:\n])(.+?)(?=\n\s*\d{1,3}\.\s+)", cleaned_txt, flags=re.S | re.I):
        p_txt = re.sub(r"\s+", " ", m.group(1)).strip()
        if len(p_txt) >= 120:
            passages.append((m.start(), p_txt[:1600]))
    return passages


def parse_numbered(txt: str, keys: Dict[int, str], meta: Dict[str, Any]) -> List[Dict[str, Any]]:
    cleaned = clean_text(txt)
    passages = extract_passages(cleaned)
    questions: List[Dict[str, Any]] = []
    seen = set()

    matches = list(re.finditer(r"(?m)^(\d{1,3})\.\s+", cleaned))
    for idx, m in enumerate(matches):
        q_num = int(m.group(1))
        if q_num in seen or q_num < 1 or q_num > 105:
            continue
        seen.add(q_num)
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(cleaned)
        body = cleaned[start:end].strip()
        body = re.split(r"(?m)^(?:SECTION\s+\d+|Directions?\s*[\(:]|Instructions?\s*[\(:]|Passage\s*[-–:])", body)[0].strip()
        body = re.split(r"\s+(?:Instructions?\s*[:\(]|Directions?\s*[:\(]|Passage\s*\d*\s*[:\(]|\bPassage\s+\d+\b)", body)[0].strip()

        opt_match = None
        for pat in [
            r"\(a\)\s*(.+?)\s*\(b\)\s*(.+?)\s*\(c\)\s*(.+?)\s*\(d\)\s*(.+)$",
            r"(?:^|\s)a\)\s*(.+?)\s+b\)\s*(.+?)\s+c\)\s*(.+?)\s+d\)\s*(.+)$",
            r"\(1\)\s*(.+?)\s*\(2\)\s*(.+?)\s*\(3\)\s*(.+?)\s*\(4\)\s*(.+)$",
        ]:
            om = re.search(pat, body, flags=re.S | re.I)
            if om:
                opt_match = om
                break
        if not opt_match:
            continue
        q_text = re.sub(r"\s+", " ", body[:opt_match.start()]).strip()
        opts = [re.sub(r"\s+", " ", opt_match.group(k)).strip() for k in range(1, 5)]

        # Attach nearest preceding Passage if this question is in the comprehension range (Q1-Q25) or mentions passage/author
        if q_num <= 25 or any(w in q_text.lower() for w in ["passage", "author", "writer", "paragraph"]):
            nearest_p = None
            for p_pos, p_txt in passages:
                if p_pos < m.start():
                    nearest_p = p_txt
            if nearest_p:
                q_text = f"[Passage] {nearest_p}\n\n{q_text}"

        corr_letter = keys.get(q_num, "")
        if corr_letter not in ("A", "B", "C", "D"):
            continue
        item = build_q(meta, q_num, q_text, opts, corr_letter)
        if item:
            questions.append(item)
    return questions


def main() -> None:
    papers_out: List[Dict[str, Any]] = []
    total_qs = 0
    for meta in PAPERS_META:
        pdf_path = PDF_DIR / meta["pdf"]
        key_path = PDF_DIR / meta["key"]
        if not pdf_path.exists() or not key_path.exists():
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
        with_img = sum(1 for q in qs if q.get("image_url"))
        print(f"{meta['id']:26s} | clean={len(qs):3d} | with_img={with_img}")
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

    preserved: List[Dict[str, Any]] = []
    if OUT_PATH.exists():
        try:
            existing = json.loads(OUT_PATH.read_text(encoding="utf-8"))
            parsed_ids = {m["id"] for m in PAPERS_META}
            preserved = [p for p in existing if p.get("id") not in parsed_ids]
        except Exception:
            preserved = []

    merged = preserved + papers_out
    OUT_PATH.write_text(json.dumps(merged, indent=2, ensure_ascii=False))
    print(f"\nSaved {len(merged)} complete NIFT GAT papers ({sum(len(p['questions']) for p in merged)} total questions) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
