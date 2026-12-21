"""Extracts every individual official CEED 2026 and CEED 2024 Part A question (Q.01-Q.44)
as a crisp cropped JPEG image into frontend/public/part_a_images/ and writes
backend/data/ceed_visual_papers.json with exact official IIT Bombay answer keys.
"""

from __future__ import annotations

import json
import pathlib
import re
from typing import Dict, List, Tuple

import pymupdf
from PIL import Image, ImageChops

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
IMG_DIR = REPO_ROOT / "frontend" / "public" / "part_a_images"
OUT_JSON = REPO_ROOT / "backend" / "data" / "ceed_visual_papers.json"

SOURCES = {
    2026: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/4e50d001-ac44-45cf-ac52-423ef823fb7a/scratch/CEED_2026_Question_Paper.pdf",
        "start_page": 3,   # 0-indexed (p4)
        "end_page": 24,    # exclusive (p24 inclusive)
        "header_cut_y": 50,
        "footer_cut_y": 792,
        "answers": {
            1: "6 to 6.5", 2: "126 to 128", 3: "24.0 to 25.5", 4: "18",
            5: "19", 6: "4", 7: "2", 8: "15",
            9: "A, B, C", 10: "C, D", 11: "A, D", 12: "B, D", 13: "A, C",
            14: "A, B, C", 15: "A, B, C", 16: "A, B, C", 17: "D", 18: "B, D",
            19: "A", 20: "B", 21: "C", 22: "D", 23: "C", 24: "D", 25: "D",
            26: "C", 27: "D", 28: "D", 29: "B", 30: "D", 31: "A", 32: "B",
            33: "D", 34: "B", 35: "B", 36: "B", 37: "D", 38: "D", 39: "B",
            40: "A", 41: "C", 42: "B", 43: "B", 44: "B",
        },
        "title": "CEED 2026 Official Part A Paper (Complete with Diagrams)",
        "duration_minutes": 60,
        "notes": "Official IIT Bombay CEED 2026 Part A — all 44 questions cropped straight from the official question paper PDF with final answer key.",
    },
    2024: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/975d2b70-4fc2-4f52-921b-c6000f1a0247/scratch/CEED_2024_Question_Paper.pdf",
        "start_page": 3,   # 0-indexed (p4)
        "end_page": 22,    # exclusive (p22 inclusive)
        "header_cut_y": 50,
        "footer_cut_y": 745,
        "answers": {
            1: "25", 2: "7 or 9", 3: "10", 4: "3",
            5: "16", 6: "162", 7: "4", 8: "1 or 2",
            9: "C, D", 10: "A, C", 11: "C, D", 12: "B or B, C", 13: "A, C",
            14: "DROPPED", 15: "A, B, D", 16: "B, C", 17: "A, B", 18: "C, D",
            19: "C", 20: "B", 21: "D", 22: "B", 23: "C", 24: "D", 25: "B",
            26: "A", 27: "A", 28: "C", 29: "B", 30: "A", 31: "B", 32: "D",
            33: "A", 34: "A", 35: "C", 36: "B", 37: "C", 38: "C", 39: "B",
            40: "D", 41: "D", 42: "C", 43: "A", 44: "D",
        },
        "title": "CEED 2024 Official Part A Paper (Complete with Diagrams)",
        "duration_minutes": 60,
        "notes": "Official IIT Bombay CEED 2024 Part A — 44 questions cropped straight from the official question paper PDF (Q.14 was officially dropped, +4 awarded to all).",
    },
    2023: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/975d2b70-4fc2-4f52-921b-c6000f1a0247/scratch/CEED_2023_Question_Paper.pdf",
        "start_page": 2,   # 0-indexed (p3)
        "end_page": 24,    # exclusive (p24 inclusive)
        "header_cut_y": 48,
        "footer_cut_y": 790,
        "answers": {
            1: "8", 2: "13", 3: "16", 4: "3", 5: "20", 6: "42", 7: "13", 8: "2",
            9: "A, B, C", 10: "A, B, D", 11: "B, C", 12: "C, D", 13: "A, B, C",
            14: "A, B, C, D", 15: "A, B, D", 16: "B or B, D", 17: "B, C", 18: "A, D",
            19: "D", 20: "D", 21: "A", 22: "A", 23: "C", 24: "A", 25: "D", 26: "C",
            27: "C", 28: "C", 29: "B", 30: "A", 31: "C", 32: "C", 33: "B", 34: "C",
            35: "B", 36: "C", 37: "C", 38: "B", 39: "A", 40: "C", 41: "A",
        },
        "title": "CEED 2023 Official Part A Paper (Complete with Diagrams)",
        "duration_minutes": 60,
        "notes": "Official IIT Bombay CEED 2023 Part A — all 41 questions cropped straight from the official question paper PDF with final answer key.",
    },
}


def trim_whitespace(img: Image.Image, pad: int = 14) -> Image.Image:
    bg = Image.new(img.mode, img.size, (255, 255, 255))
    diff = ImageChops.difference(img, bg)
    bbox = diff.getbbox()
    if not bbox:
        return img
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(img.width, bbox[2] + pad)
    y1 = min(img.height, bbox[3] + pad)
    return img.crop((x0, y0, x1, y1))


def find_question_anchors(doc: pymupdf.Document, start_page: int, end_page: int) -> List[Tuple[int, int, float]]:
    """Returns list of (q_num, page_idx, y0) sorted in order."""
    anchors: List[Tuple[int, int, float]] = []
    seen_q = set()
    for pno in range(start_page, end_page):
        page = doc[pno]
        words = page.get_text("words")
        hits = []
        for i, w in enumerate(words):
            x0, y0, x1, y1, txt = w[:5]
            if x0 < 130:
                m = re.match(r"^Q\.?(\d{1,2})\.?$", txt)
                if m:
                    qn = int(m.group(1))
                    if 1 <= qn <= 44 and qn not in seen_q:
                        hits.append((qn, pno, y0))
                        seen_q.add(qn)
                elif txt in ("Q", "Q.") and i + 1 < len(words):
                    m2 = re.match(r"^(\d{1,2})\.?$", words[i + 1][4])
                    if m2 and abs(words[i + 1][1] - y0) < 5:
                        qn = int(m2.group(1))
                        if 1 <= qn <= 44 and qn not in seen_q:
                            hits.append((qn, pno, y0))
                            seen_q.add(qn)
        hits.sort(key=lambda t: t[2])
        anchors.extend(hits)
    anchors.sort(key=lambda t: (t[1], t[2]))
    return anchors


def render_clip(page: pymupdf.Page, y0: float, y1: float, zoom: float = 1.6) -> Image.Image:
    rect = pymupdf.Rect(0, max(0, y0), page.rect.width, min(page.rect.height, y1))
    pix = page.get_pixmap(clip=rect, matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
    return Image.frombytes("RGB", [pix.width, pix.height], pix.samples)


def stitch_vertical(imgs: List[Image.Image]) -> Image.Image:
    if len(imgs) == 1:
        return imgs[0]
    w = max(im.width for im in imgs)
    total_h = sum(im.height for im in imgs)
    out = Image.new("RGB", (w, total_h), (255, 255, 255))
    y = 0
    for im in imgs:
        out.paste(im, (0, y))
        y += im.height
    return out


def main() -> None:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    papers_out = []

    for year, cfg in SOURCES.items():
        doc = pymupdf.open(cfg["qp"])
        anchors = find_question_anchors(doc, cfg["start_page"], cfg["end_page"])
        print(f"CEED {year}: found {len(anchors)} questions")

        # For safety, remove section headings right above a question start when stitching
        questions_list = []
        total_bytes = 0

        for idx, (qn, pno, y0) in enumerate(anchors):
            # Start slightly above the Q.XX line
            clip_y0 = max(cfg["header_cut_y"], y0 - 10)
            parts: List[Image.Image] = []

            if idx + 1 < len(anchors):
                _, next_pno, next_y0 = anchors[idx + 1]
                if next_pno == pno:
                    parts.append(render_clip(doc[pno], clip_y0, next_y0 - 8))
                else:
                    # Finish current page
                    parts.append(render_clip(doc[pno], clip_y0, cfg["footer_cut_y"]))
                    # Any intermediate full pages
                    for mid_p in range(pno + 1, next_pno):
                        parts.append(render_clip(doc[mid_p], cfg["header_cut_y"], cfg["footer_cut_y"]))
                    # Top strip of next_pno if next question doesn't start right at the top
                    if next_y0 > cfg["header_cut_y"] + 45:
                        strip = render_clip(doc[next_pno], cfg["header_cut_y"], next_y0 - 10)
                        # Only append strip if it actually has non-white content (skip empty / section-header-only strips)
                        txt_strip = doc[next_pno].get_text(clip=pymupdf.Rect(0, cfg["header_cut_y"], doc[next_pno].rect.width, next_y0 - 10)).strip()
                        has_imgs = any(
                            pymupdf.Rect(b["bbox"]).intersects(pymupdf.Rect(0, cfg["header_cut_y"], doc[next_pno].rect.width, next_y0 - 10))
                            for b in doc[next_pno].get_text("dict")["blocks"] if b.get("type") == 1
                        )
                        if has_imgs or (len(txt_strip) > 25 and not re.match(r"^SECTION\s*[–-]", txt_strip, re.I)):
                            parts.append(strip)
            else:
                parts.append(render_clip(doc[pno], clip_y0, cfg["footer_cut_y"]))

            trimmed_parts = [trim_whitespace(p, pad=10) for p in parts]
            # Filter tiny accidental slivers
            trimmed_parts = [p for p in trimmed_parts if p.height > 20 and p.width > 50]
            if not trimmed_parts:
                trimmed_parts = parts[:1]
            final_img = stitch_vertical(trimmed_parts)

            # Cap width to 960px for crisp fast web display
            if final_img.width > 960:
                ratio = 960 / final_img.width
                final_img = final_img.resize((960, int(final_img.height * ratio)), Image.Resampling.LANCZOS)

            fname = f"ceed_{year}_q{qn:02d}.jpg"
            out_file = IMG_DIR / fname
            final_img.save(out_file, "JPEG", quality=80, optimize=True)
            total_bytes += out_file.stat().st_size

            if qn <= 8:
                qtype, marks, neg = ("NAT", 3, 0) if year == 2023 else ("NAT", 4, 0)
            elif qn <= 18:
                qtype, marks, neg = ("MSQ", 3, 0.2) if year == 2023 else ("MSQ", 4, 1)
            else:
                qtype, marks, neg = ("MCQ", 2, 0.5) if year == 2023 else ("MCQ", 3, 0.5)

            ans = cfg["answers"].get(qn, "")
            is_dropped = ans == "DROPPED"

            # Pull a brief plain-text snippet for Question Paper preview / search
            raw_txt = doc[pno].get_text(
                clip=pymupdf.Rect(0, clip_y0, doc[pno].rect.width, min(cfg["footer_cut_y"], clip_y0 + 180))
            )
            snippet = re.sub(r"\s+", " ", raw_txt).strip()[:200]

            questions_list.append({
                "id": f"ceed-vis-{year}-{qn:02d}",
                "exam": "CEED",
                "year": year,
                "section": f"Section {'I (NAT)' if qtype == 'NAT' else ('II (MSQ)' if qtype == 'MSQ' else 'III (MCQ)')}",
                "question_type": qtype,
                "question_text": snippet if snippet else f"CEED {year} Part A — Question {qn:02d}",
                "image_url": f"/part_a_images/{fname}",
                "options": [] if qtype == "NAT" else ["A", "B", "C", "D"],
                "correct_answer": ans,
                "marks": marks,
                "negative_marks": 0 if is_dropped else neg,
                "is_dropped": is_dropped,
                "explanation": (
                    "This question was officially dropped by IIT Bombay; +4 marks awarded to all candidates."
                    if is_dropped
                    else f"Official IIT Bombay CEED {year} Final Answer Key: {ans}."
                    + (" (Note: Original exam included an animated GIF.)" if (year == 2024 and qn == 28) else "")
                ),
            })

        print(f"  Saved {len(questions_list)} images ({total_bytes / (1024*1024):.2f} MB total)")
        papers_out.append({
            "id": f"cbt-ceed-{year}-official-visual",
            "title": cfg["title"],
            "exam": "CEED",
            "description": cfg["notes"],
            "duration_minutes": cfg["duration_minutes"],
            "sections": ["NAT", "MSQ", "MCQ"],
            "group_by": "question_type",
            "marking_summary": (
                "NAT: +3 / 0  •  MSQ: +3 / -0.2  •  MCQ: +2 / -0.5"
                if year == 2023
                else "NAT: +4 / 0  •  MSQ: +4 / -1  •  MCQ: +3 / -0.5"
            ),
            "questions": questions_list,
            "total_marks": sum(q["marks"] for q in questions_list),
        })

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(papers_out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(papers_out)} complete visual CEED papers -> {OUT_JSON}")


if __name__ == "__main__":
    main()
