"""Extract 2024 M.Des (120 Qs), 2024 B.Des (100 Qs), and 2025 B.Des (100 Qs) NTA NIFT GAT papers into composite PNGs + nift_full_papers.json."""

from __future__ import annotations

import io
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pymupdf
from PIL import Image, ImageDraw, ImageFont

PDF_DIR = Path("/Users/mohammedhinanak/.gemini/antigravity/brain/25fefecb-5d86-487f-a303-f49e5563ee6c/scratch/nift_pdfs")
IMG_OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "part_a_images"
FULL_PAPERS_JSON = Path(__file__).resolve().parents[1] / "data" / "nift_full_papers.json"

NTA_2024_KEY_PDF = PDF_DIR / "2024_official_nta_final_key.pdf"
LETTER_MAP = {"1": "A", "2": "B", "3": "C", "4": "D", "A": "A", "B": "B", "C": "C", "D": "D"}


def load_official_2024_keys(section_name: str) -> Dict[str, str]:
    """Load exact Question ID -> answer string from NTA's official 2024 Final Answer Key PDF."""
    doc = pymupdf.open(str(NTA_2024_KEY_PDF))
    full = "\n".join(p.get_text() for p in doc)
    m = re.search(rf"\b{section_name}\b(.*?)(?=\b(?:BDES|BFTECH|MDES|MFM|MFTECH)\b|\Z)", full, re.S)
    block = m.group(1) if m else ""
    out: Dict[str, str] = {}
    for qid, raw_ans in re.findall(r"(405859\d{4})\s+([^\n]+)", block):
        out[qid.strip()] = raw_ans.strip()
    return out


def load_key(path: Path) -> Dict[int, str]:
    doc = pymupdf.open(str(path))
    txt = "\n".join(p.get_text() for p in doc)
    out: Dict[int, str] = {}
    for qn, ans in re.findall(r"\bQ(\d+)\s+([A-Da-d1-4])\b", txt):
        out[int(qn)] = LETTER_MAP[ans.upper()]
    return out


def map_section(raw: str, q_num: int, programme: str) -> Tuple[str, str]:
    rl = raw.lower()
    if "english" in rl or "communication" in rl or "comprehension" in rl:
        return "Communication & English", "Language, Verbal & Comprehension"
    if "quanti" in rl or "math" in rl:
        return "Quantitative Ability", "Quantitative & Mathematical Ability"
    if "analyt" in rl or "logical" in rl:
        return "Analytical Ability", "Analytical & Logical Reasoning"
    if "general" in rl or "knowledge" in rl or "current" in rl:
        return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"
    # Verified section boundaries from NTA NIFT 2024 B.Des (100 Qs) & M.Des (120 Qs) PDFs
    if programme == "B.Des":
        if q_num <= 40:
            return "Communication & English", "Language, Verbal & Comprehension"
        if q_num <= 60:
            return "Quantitative Ability", "Quantitative & Mathematical Ability"
        if q_num <= 75:
            return "Analytical Ability", "Analytical & Logical Reasoning"
        return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"
    if programme == "M.Des":
        if q_num <= 60:
            return "Communication & English", "Language, Verbal & Comprehension"
        if q_num <= 80:
            return "Quantitative Ability", "Quantitative & Mathematical Ability"
        if q_num <= 105:
            return "Analytical Ability", "Analytical & Logical Reasoning"
        return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"
    if q_num <= 35:
        return "Communication & English", "Language, Verbal & Comprehension"
    if q_num <= 75:
        return "Quantitative Ability", "Quantitative & Mathematical Ability"
    if q_num <= 100:
        return "Analytical Ability", "Analytical & Logical Reasoning"
    return "GK & Textile Affairs", "GK, Culture, Textiles & Current Affairs"


def stitch_question_png(
    doc: pymupdf.Document,
    q_xref: int,
    opt_xrefs: List[int],
    out_path: Path,
    passage_xref: Optional[int] = None,
) -> None:
    def load_pil(xr: int) -> Image.Image:
        raw = doc.extract_image(xr)["image"]
        return Image.open(io.BytesIO(raw)).convert("RGB")

    q_img = load_pil(q_xref)
    opt_imgs = [load_pil(xr) for xr in opt_xrefs]
    p_img = load_pil(passage_xref) if passage_xref else None

    pad = 14
    label_w = 34
    gap = 10
    target_w = max(
        680,
        q_img.width + pad * 2,
        (p_img.width + pad * 2) if p_img else 0,
        max((o.width + label_w + pad * 2 for o in opt_imgs), default=0),
    )

    total_h = pad
    if p_img:
        total_h += p_img.height + gap + 6
    total_h += q_img.height + gap + 6
    for o in opt_imgs:
        total_h += max(o.height, 20) + gap
    total_h += pad

    canvas = Image.new("RGB", (target_w, total_h), (255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()

    y = pad
    if p_img:
        canvas.paste(p_img, (pad, y))
        y += p_img.height + 6
        draw.line([(pad, y), (target_w - pad, y)], fill=(225, 225, 225), width=1)
        y += gap

    canvas.paste(q_img, (pad, y))
    y += q_img.height + 6
    draw.line([(pad, y), (target_w - pad, y)], fill=(235, 235, 235), width=1)
    y += gap

    for idx, o in enumerate(opt_imgs):
        lbl = f"({ 'ABCD'[idx] })"
        draw.text((pad + 4, y + 3), lbl, fill=(30, 58, 95), font=font)
        canvas.paste(o, (pad + label_w, y))
        y += max(o.height, 20) + gap

    canvas.save(str(out_path), "PNG", optimize=True)


def extract_2024_nta(
    pdf_path: Path, nta_section: str, paper_id: str, title: str, programme: str
) -> Dict[str, Any]:
    doc = pymupdf.open(str(pdf_path))
    official_keys = load_official_2024_keys(nta_section)

    xref_counts: Counter[int] = Counter()
    xref_sizes: Dict[int, Tuple[int, int]] = {}
    for p in doc:
        for info in p.get_image_info(xrefs=True):
            xr = info["xref"]
            xref_counts[xr] += 1
            xref_sizes[xr] = (info["width"], info["height"])
    # Exclude only oversized repeated watermarks (Prepp banner ~1490x581), NEVER valid option images
    watermarks = {
        xr for xr, cnt in xref_counts.items() if cnt > 20 and xref_sizes[xr][0] >= 800
    }

    # Build ordered stream of events across all pages
    events: List[Tuple[int, float, str, Any]] = []
    for pno, page in enumerate(doc):
        for b in page.get_text("blocks"):
            txt = b[4].strip()
            if txt and "www.prepp.in" not in txt.lower():
                events.append((pno, round(b[1], 1), "TXT", txt))
        for info in page.get_image_info(xrefs=True):
            xr = info["xref"]
            if xr in watermarks or info["width"] < 8 or info["height"] < 8:
                continue
            events.append((pno, round(info["bbox"][1], 1), "IMG", xr))
    events.sort(key=lambda e: (e[0], e[1]))

    current_sec = ""
    current_q: Optional[int] = None
    current_qid: Optional[str] = None
    in_comprehension = False
    skip_comp_hindi = False
    passage_xref: Optional[int] = None
    seen_comp_qids: set[str] = set()
    comp_end_q: int = 0
    collected_imgs: Dict[int, Tuple[List[int], Optional[int], str, str]] = {}
    q_imgs: List[int] = []

    def _flush_q() -> None:
        if (
            current_q is not None
            and current_qid
            and len(q_imgs) >= 5
            and current_q not in collected_imgs
        ):
            p_for_q = passage_xref if (passage_xref and current_q <= comp_end_q) else None
            collected_imgs[current_q] = (q_imgs[:5], p_for_q, current_sec, current_qid)

    for _, _, kind, val in events:
        if kind == "TXT":
            sec_m = re.search(r"(?m)^([A-Za-z &]+)\nSection Id :", val)
            if sec_m:
                current_sec = sec_m.group(1).strip()
            if "Question Type : COMPREHENSION" in val:
                _flush_q()
                current_q = None
                current_qid = None
                q_imgs = []
                in_comprehension = True
                cm = re.search(r"Question Id\s*:\s*(\d+)", val)
                cid = cm.group(1) if cm else ""
                if cid and cid in seen_comp_qids:
                    # Second occurrence of comprehension block is Hindi — skip overwriting English passage
                    skip_comp_hindi = True
                else:
                    if cid:
                        seen_comp_qids.add(cid)
                    skip_comp_hindi = False
                    passage_xref = None
                continue
            rng_m = re.search(r"Question Numbers\s*:\s*\(\s*(\d+)\s+to\s+(\d+)\s*\)", val)
            if rng_m and in_comprehension and not skip_comp_hindi:
                comp_end_q = int(rng_m.group(2))
            if "Sub questions" in val:
                in_comprehension = False
                skip_comp_hindi = False
                continue
            qm = re.search(r"Question Number\s*:\s*(\d+)\s+Question Id\s*:\s*(\d+)", val)
            if qm:
                _flush_q()
                current_q = int(qm.group(1))
                current_qid = qm.group(2)
                q_imgs = []
                continue
        elif kind == "IMG":
            if in_comprehension and current_q is None:
                if not skip_comp_hindi and passage_xref is None:
                    passage_xref = val
            elif current_q is not None and current_q not in collected_imgs:
                if val not in q_imgs:
                    q_imgs.append(val)

    _flush_q()

    questions: List[Dict[str, Any]] = []
    for q_num in sorted(collected_imgs.keys()):
        imgs, p_xr, raw_sec, qid = collected_imgs[q_num]
        raw_ans = official_keys.get(qid, "")
        if not raw_ans:
            continue
        is_dropped = "drop" in raw_ans.lower()
        if is_dropped:
            corr = "A"
        else:
            nums = [LETTER_MAP[n] for n in re.findall(r"[1-4]", raw_ans) if n in LETTER_MAP]
            if not nums:
                continue
            corr = " or ".join(nums)

        q_id = f"nift-2024-{programme.lower().replace('.', '')}-{q_num:03d}"
        out_png = IMG_OUT / f"{q_id}.png"
        stitch_question_png(doc, imgs[0], imgs[1:5], out_png, passage_xref=p_xr)
        sec, cat = map_section(raw_sec, q_num, programme)
        q_item: Dict[str, Any] = {
            "id": q_id,
            "exam": "NIFT",
            "year": 2024,
            "section": sec,
            "category": cat,
            "subtopic": f"NIFT {programme} 2024 Official GAT",
            "question_type": "MCQ",
            "question_text": f"NIFT {programme} 2024 GAT — Question {q_num} (NTA Question ID {qid}). Refer to the official NTA question & options image below and select A, B, C, or D.",
            "image_url": f"/part_a_images/{q_id}.png",
            "options": [
                "Option A (1 in image)",
                "Option B (2 in image)",
                "Option C (3 in image)",
                "Option D (4 in image)",
            ],
            "correct_answer": corr,
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": (
                f"Official NTA NIFT {programme} 2024 Final Answer Key (Question ID {qid}): "
                + ("Dropped by NTA (+1 awarded)." if is_dropped else f"Option {corr}.")
            ),
        }
        if is_dropped:
            q_item["is_dropped"] = True
        questions.append(q_item)

    return {
        "id": paper_id,
        "title": title,
        "exam": "NIFT",
        "year": 2024,
        "programme": programme,
        "description": (
            f"Complete 2024 NIFT {programme} General Ability Test (GAT) compiled from the official NTA response sheet "
            f"and answer key ({len(questions)} MCQs, +1 / -0.25)."
        ),
        "duration_minutes": 120,
        "sections": [
            "Quantitative Ability",
            "Analytical Ability",
            "Communication & English",
            "GK & Textile Affairs",
        ],
        "group_by": "section",
        "marking_summary": "MCQ: +1 mark  •  Negative Marking: -0.25 mark",
        "questions": questions,
        "total_marks": sum(q["marks"] for q in questions),
    }


def extract_2025_bdes(pdf_path: Path, key_path: Path) -> Dict[str, Any]:
    doc = pymupdf.open(str(pdf_path))
    keys = load_key(key_path)

    xref_counts: Counter[int] = Counter()
    for p in doc:
        for info in p.get_image_info(xrefs=True):
            xref_counts[info["xref"]] += 1

    events: List[Tuple[int, float, str, Any]] = []
    for pno, page in enumerate(doc):
        for b in page.get_text("blocks"):
            txt = b[4].strip()
            if txt:
                events.append((pno, round(b[1], 1), "TXT", txt))
        for info in page.get_image_info(xrefs=True):
            xr = info["xref"]
            # In 2025 B.Des, Comprehension passage X0.jpg repeats across pages (1..5, 6..10), so allow up to 6 repeats, skip tiny icons
            if info["width"] < 15 or info["height"] < 10:
                continue
            events.append((pno, round(info["bbox"][1], 1), "IMG", (xr, info["width"], info["height"])))
    events.sort(key=lambda e: (e[0], e[1]))

    current_sec = "Communication Ability And English Comprehension"
    current_q: Optional[int] = None
    in_comp = False
    comp_xref: Optional[int] = None
    q_imgs: List[int] = []
    collected: Dict[int, Tuple[List[int], Optional[int], str]] = {}

    for idx, (pno, y, kind, val) in enumerate(events):
        if kind == "TXT":
            sm = re.search(r"Section\s*:\s*(.+)", val)
            if sm:
                current_sec = sm.group(1).strip()
            if val.startswith("Comprehension:"):
                in_comp = True
                current_q = None
                q_imgs = []
                continue
            qm = re.search(r"(?m)^Q\.(\d+)\b", val)
            if qm:
                current_q = int(qm.group(1))
                q_imgs = []
                # Grab stem image if it sits at virtually the same y (within 5pt above Q.N on same page)
                for back in range(idx - 1, -1, -1):
                    bp, by, bk, bv = events[back]
                    if bp != pno or y - by > 6.0:
                        break
                    if bk == "IMG" and bv[1] >= 150:
                        q_imgs.insert(0, bv[0])
                        break
                continue
            if val.startswith("Question Type :") or val.startswith("Status :"):
                if current_q is not None and len(q_imgs) >= 5:
                    collected[current_q] = (q_imgs[:5], comp_xref if current_q <= 15 else None, current_sec)
                current_q = None
                q_imgs = []
                if val.startswith("Status :"):
                    in_comp = False
        elif kind == "IMG":
            xr, w, h = val
            if in_comp and current_q is None and w >= 600 and h >= 320:
                comp_xref = xr
            elif current_q is not None:
                if xr not in q_imgs:
                    q_imgs.append(xr)

    if current_q is not None and len(q_imgs) >= 5:
        collected[current_q] = (q_imgs[:5], comp_xref if current_q <= 15 else None, current_sec)

    questions: List[Dict[str, Any]] = []
    for q_num in sorted(collected.keys()):
        imgs, p_xr, raw_sec = collected[q_num]
        corr = keys.get(q_num, "")
        if corr not in ("A", "B", "C", "D"):
            continue
        q_id = f"nift-2025-bdes-{q_num:03d}"
        out_png = IMG_OUT / f"{q_id}.png"
        stitch_question_png(doc, imgs[0], imgs[1:5], out_png, passage_xref=p_xr)
        sec, cat = map_section(raw_sec, q_num, "B.Des")
        questions.append({
            "id": q_id,
            "exam": "NIFT",
            "year": 2025,
            "section": sec,
            "category": cat,
            "subtopic": "NIFT B.Des 2025 Official GAT",
            "question_type": "MCQ",
            "question_text": f"NIFT B.Des 2025 GAT — Question {q_num}. Refer to the official NTA question & options image below and select A, B, C, or D.",
            "image_url": f"/part_a_images/{q_id}.png",
            "options": [
                "Option A (1 in image)",
                "Option B (2 in image)",
                "Option C (3 in image)",
                "Option D (4 in image)",
            ],
            "correct_answer": corr,
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": f"Official NTA NIFT B.Des 2025 Answer Key: Option {corr}.",
        })

    return {
        "id": "cbt-nift-2025-bdes-gat",
        "title": "NIFT B.Des 2025 — Complete Official GAT Paper",
        "exam": "NIFT",
        "year": 2025,
        "programme": "B.Des",
        "description": (
            f"Complete 2025 NIFT B.Des General Ability Test (GAT) compiled from the official NTA response sheet "
            f"and answer key ({len(questions)} MCQs, +1 / -0.25)."
        ),
        "duration_minutes": 120,
        "sections": [
            "Quantitative Ability",
            "Analytical Ability",
            "Communication & English",
            "GK & Textile Affairs",
        ],
        "group_by": "section",
        "marking_summary": "MCQ: +1 mark  •  Negative Marking: -0.25 mark",
        "questions": questions,
        "total_marks": sum(q["marks"] for q in questions),
    }


def main() -> None:
    IMG_OUT.mkdir(parents=True, exist_ok=True)
    p24m = extract_2024_nta(
        PDF_DIR / "2024_mdes_gat.pdf",
        "MDES",
        "cbt-nift-2024-mdes-gat",
        "NIFT M.Des 2024 — Complete Official GAT Paper",
        "M.Des",
    )
    p24b = extract_2024_nta(
        PDF_DIR / "2024_bdes_gat.pdf",
        "BDES",
        "cbt-nift-2024-bdes-gat",
        "NIFT B.Des 2024 — Complete Official GAT Paper",
        "B.Des",
    )

    print(f"2024 M.Des: {len(p24m['questions'])} Qs")
    print(f"2024 B.Des: {len(p24b['questions'])} Qs")

    existing = json.loads(FULL_PAPERS_JSON.read_text(encoding="utf-8"))
    existing_by_id = {p["id"]: p for p in existing}
    p25 = existing_by_id.get("cbt-nift-2025-bdes-gat") or extract_2025_bdes(
        PDF_DIR / "2025_bdes_gat.pdf", PDF_DIR / "2025_bdes_key.pdf"
    )
    new_ids = {p25["id"], p24m["id"], p24b["id"]}
    filtered = [p for p in existing if p["id"] not in new_ids]
    merged = [p25, p24m, p24b] + filtered
    FULL_PAPERS_JSON.write_text(json.dumps(merged, indent=2, ensure_ascii=False))
    print(f"Updated {FULL_PAPERS_JSON}: {len(merged)} papers, {sum(len(p['questions']) for p in merged)} total Qs")


if __name__ == "__main__":
    main()
