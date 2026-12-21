"""Extracts CEED 2025, 2022, 2021, 2020, and 2019 Part A questions as cropped JPEGs
into frontend/public/part_a_images/ and merges them into backend/data/ceed_visual_papers.json
alongside existing 2026, 2024, and 2023 papers.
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
    2025: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/4e50d001-ac44-45cf-ac52-423ef823fb7a/scratch/CEED_2025_Question_Paper.pdf",
        "start_page": 3,
        "end_page": 26,
        "max_q": 44,
        "use_blocks": True,
        "header_cut_y": 50,
        "footer_cut_y": 780,
        "title": "CEED 2025 Official Part A Paper (Complete with Diagrams)",
        "notes": "Official IIT Bombay CEED 2025 Part A — 44 questions cropped from the official PDF (Q.41 officially dropped, +3 awarded to all).",
        "marking_summary": "NAT: +4 / 0  •  MSQ: +4 / -1  •  MCQ: +3 / -0.5",
        "answers": {
            1: "2", 2: "10", 3: "9", 4: "11", 5: "48", 6: "96", 7: "30", 8: "41.4",
            9: "A, B, C", 10: "B, D", 11: "A, D", 12: "A, B", 13: "A, C, D",
            14: "A, C", 15: "B, C", 16: "B, D", 17: "A, D", 18: "C, D",
            19: "B", 20: "B", 21: "B", 22: "A", 23: "B", 24: "C", 25: "B", 26: "C",
            27: "B", 28: "B", 29: "A", 30: "B", 31: "B", 32: "D", 33: "D", 34: "A",
            35: "C", 36: "B", 37: "D", 38: "A", 39: "C", 40: "C", 41: "DROPPED",
            42: "C", 43: "C", 44: "A",
        },
    },
    2022: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/e2dc9f5b-7228-4ed5-97b0-8764f5d7a5f8/scratch/CEED_2022_QP.pdf",
        "start_page": 1,
        "end_page": 23,
        "max_q": 41,
        "use_blocks": False,
        "header_cut_y": 48,
        "footer_cut_y": 788,
        "title": "CEED 2022 Official Part A Paper (Complete with Diagrams)",
        "notes": "Official IIT Bombay CEED 2022 Part A — all 41 questions cropped from the official PDF with final answer key.",
        "marking_summary": "NAT: +3 / 0  •  MSQ: +3 / -0.2  •  MCQ: +2 / -0.5",
        "answers": {
            1: "27", 2: "3214765", 3: "5", 4: "0.5", 5: "112", 6: "7.2", 7: "420", 8: "14",
            9: "B, D", 10: "D", 11: "B, D", 12: "A, C, D", 13: "B, C",
            14: "A, B", 15: "B, C", 16: "C, D", 17: "A, C, D", 18: "A, C, D",
            19: "D", 20: "C", 21: "D", 22: "C", 23: "C", 24: "C", 25: "C", 26: "A",
            27: "D", 28: "C", 29: "B", 30: "C", 31: "C", 32: "D", 33: "C", 34: "A",
            35: "D", 36: "B", 37: "C", 38: "D", 39: "A", 40: "C", 41: "C",
        },
    },
    2021: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/e2dc9f5b-7228-4ed5-97b0-8764f5d7a5f8/scratch/CEED_2021_QP.pdf",
        "start_page": 2,
        "end_page": 23,
        "max_q": 41,
        "use_blocks": False,
        "header_cut_y": 48,
        "footer_cut_y": 788,
        "title": "CEED 2021 Official Part A Paper (Complete with Diagrams)",
        "notes": "Official IIT Bombay CEED 2021 Part A — all 41 questions cropped from the official PDF with final answer key.",
        "marking_summary": "NAT: +3 / 0  •  MSQ: +3 / -0.2  •  MCQ: +2 / -0.5",
        "answers": {
            1: "72", 2: "3", 3: "68", 4: "55", 5: "34", 6: "5", 7: "92.9 to 94.6", 8: "2.24 to 2.26",
            9: "A, D", 10: "A, C", 11: "A, C", 12: "A, C, D", 13: "A, C, D",
            14: "A, B, D", 15: "A, D", 16: "A", 17: "B, C", 18: "B, D",
            19: "C", 20: "D", 21: "C", 22: "B", 23: "D", 24: "A", 25: "A", 26: "A",
            27: "B", 28: "B", 29: "C", 30: "C", 31: "D", 32: "B", 33: "C", 34: "C",
            35: "B", 36: "B", 37: "D", 38: "C", 39: "D", 40: "B", 41: "A",
        },
    },
    2020: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/e2dc9f5b-7228-4ed5-97b0-8764f5d7a5f8/scratch/CEED_2020_QP.pdf",
        "start_page": 2,
        "end_page": 21,
        "max_q": 41,
        "use_blocks": False,
        "header_cut_y": 48,
        "footer_cut_y": 788,
        "title": "CEED 2020 Official Part A Paper (Complete with Diagrams)",
        "notes": "Official IIT Bombay CEED 2020 Part A — 41 questions cropped from the official PDF (Q.20 awarded full marks to all).",
        "marking_summary": "NAT: +3 / 0  •  MSQ: +3 / -0.2  •  MCQ: +2 / -0.5",
        "answers": {
            1: "14", 2: "6", 3: "20", 4: "28", 5: "18", 6: "8", 7: "1690", 8: "24",
            9: "A, B, D", 10: "A, D", 11: "C", 12: "B", 13: "C, D",
            14: "B", 15: "B, C", 16: "A, B, C, D", 17: "C, D", 18: "D",
            19: "C", 20: "DROPPED", 21: "C", 22: "C", 23: "C", 24: "C", 25: "A", 26: "A",
            27: "C", 28: "B", 29: "D", 30: "C", 31: "B", 32: "D", 33: "B", 34: "A",
            35: "C", 36: "D", 37: "C", 38: "D", 39: "A", 40: "D", 41: "B",
        },
    },
    2019: {
        "qp": "/Users/mohammedhinanak/.gemini/antigravity/brain/4e50d001-ac44-45cf-ac52-423ef823fb7a/scratch/CEED2019_QuestionPaper.pdf",
        "start_page": 2,
        "end_page": 20,
        "max_q": 45,
        "use_blocks": False,
        "header_cut_y": 48,
        "footer_cut_y": 788,
        "title": "CEED 2019 Official Part A Paper (Complete with Diagrams)",
        "notes": "Official IIT Bombay CEED 2019 Part A — all 45 questions cropped from the official PDF with final answer key.",
        "marking_summary": "NAT: +3 / 0  •  MSQ: +2 / 0  •  MCQ: +2 / -0.6",
        "answers": {
            1: "2440", 2: "7", 3: "17", 4: "329.7 to 330.3", 5: "10",
            6: "18", 7: "13.5", 8: "4.80 to 4.84", 9: "57", 10: "17",
            11: "B", 12: "A, C", 13: "C, D", 14: "A, B, C, D", 15: "B, C, D",
            16: "B", 17: "A, B, C", 18: "A, C", 19: "A, D", 20: "A, D",
            21: "B", 22: "A", 23: "B", 24: "D", 25: "C", 26: "C", 27: "A", 28: "A",
            29: "A", 30: "B", 31: "B", 32: "B", 33: "C", 34: "A", 35: "B", 36: "C",
            37: "B", 38: "B", 39: "B", 40: "D", 41: "B", 42: "D", 43: "B", 44: "C", 45: "B",
        },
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


def find_anchors_blocks(doc: pymupdf.Document, start_page: int, end_page: int, max_q: int) -> List[Tuple[int, int, float]]:
    anchors: List[Tuple[int, int, float]] = []
    seen_q = set()
    for pno in range(start_page, end_page):
        hits = []
        for b in doc[pno].get_text("blocks"):
            x0, y0 = b[0], b[1]
            txt = b[4]
            if b[6] == 0 and x0 < 120 and 60 < y0 < 775:
                cleaned = re.sub(r"\s+", "", txt[:18])
                m = re.match(r"^Q\.?0?(\d{1,2})", cleaned)
                if m:
                    qn = int(m.group(1))
                    if 1 <= qn <= max_q and qn not in seen_q:
                        hits.append((qn, pno, y0))
                        seen_q.add(qn)
        hits.sort(key=lambda t: t[2])
        anchors.extend(hits)
    anchors.sort(key=lambda t: (t[1], t[2]))
    return anchors


def find_anchors_words(doc: pymupdf.Document, start_page: int, end_page: int, max_q: int) -> List[Tuple[int, int, float]]:
    anchors: List[Tuple[int, int, float]] = []
    seen_q = set()
    for pno in range(start_page, end_page):
        words = doc[pno].get_text("words")
        hits = []
        for i, w in enumerate(words):
            x0, y0, _, _, txt = w[:5]
            if x0 < 130:
                m = re.match(r"^Q\.?(\d{1,2})\.?$", txt)
                if m:
                    qn = int(m.group(1))
                    if 1 <= qn <= max_q and qn not in seen_q:
                        hits.append((qn, pno, y0))
                        seen_q.add(qn)
                elif txt in ("Q", "Q.") and i + 1 < len(words):
                    m2 = re.match(r"^(\d{1,2})\.?$", words[i + 1][4])
                    if m2 and abs(words[i + 1][1] - y0) < 5:
                        qn = int(m2.group(1))
                        if 1 <= qn <= max_q and qn not in seen_q:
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


def quick_categorize(snippet: str) -> Tuple[str, str]:
    s = snippet.lower()
    if any(k in s for k in ["gear", "pulley", "lever", "hinge", "spring", "buoyancy", "float", "center of gravity", "pendulum", "bicycle", "pedal", "revolutions", "friction", "optics", "mirror", "lens", "shadow", "circuit", "ergonom", "seat", "chair", "height", "keyboard"]):
        return "Physics, Mechanics & Ergonomics", "Mechanics & Ergonomics"
    if any(k in s for k in ["material", "wood", "balsa", "mdf", "metal", "steel", "plastic", "mold", "mould", "cast", "ceramic", "clay", "glass", "rubber", "fabric", "weave", "loom", "knit", "joinery", "cutting", "manufacturing", "craft"]):
        return "Materials, Manufacturing & Processes", "Materials & Processes"
    if any(k in s for k in ["font", "typeface", "letter", "typography", "color", "colour", "rgb", "cmyk", "paint", "painting", "artist", "picasso", "logo", "brand", "animation", "frame", "squash", "camera", "aperture", "architect", "temple", "monument"]):
        return "Art, Design, Color & Typography", "Design & Visual Arts"
    if any(k in s for k in ["count", "how many", "triangles", "squares", "unique", "pattern", "spot", "difference", "hidden", "odd one", "font", "tiles", "jigsaw", "sequence"]):
        return "Observation, Patterns & Visual Counting", "Visual Counting & Patterns"
    if any(k in s for k in ["fold", "unfold", "cube", "solid", "perspective", "view", "isometric", "projection", "rotate", "rotation", "mirror image", "net", "cross-section", "revolved", "surface", "pyramid", "stacked", "shadow"]):
        return "Visualization & Spatial Ability", "Spatial Visualization"
    if any(k in s for k in ["puzzle", "slide", "seating", "relation", "coding", "direction", "series", "clock", "calendar", "true", "statement", "graph"]):
        return "Analytical & Logical Reasoning", "Logical Deduction"
    if any(k in s for k in ["area", "volume", "mass", "density", "diameter", "radius", "cm", "km", "speed", "distance", "percent", "%", "ratio", "price", "allowance", "average", "probability"]):
        return "Quantitative & Mathematical Ability", "Mensuration & Math"
    if any(k in s for k in ["recycle", "waste", "sustainab", "ecolog", "climate", "solar", "water", "wheelchair", "accessible", "blind", "braille"]):
        return "Environment, Society & Design Thinking", "Design & Sustainability"
    if any(k in s for k in ["word", "meaning", "idiom", "sentence", "proverb", "poem", "passage"]):
        return "Language, Verbal & Comprehension", "Verbal & Wordplay"
    return "Visualization & Spatial Ability", "Visual Reasoning"


def marking_for(year: int, qn: int) -> Tuple[str, float, float]:
    if year == 2025:
        if qn <= 8: return "NAT", 4, 0
        if qn <= 18: return "MSQ", 4, 1
        return "MCQ", 3, 0.5
    if year in (2022, 2021, 2020):
        if qn <= 8: return "NAT", 3, 0
        if qn <= 18: return "MSQ", 3, 0.2
        return "MCQ", 2, 0.5
    # 2019
    if qn <= 10: return "NAT", 3, 0
    if qn <= 20: return "MSQ", 2, 0
    return "MCQ", 2, 0.6


def main() -> None:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    existing = json.loads(OUT_JSON.read_text(encoding="utf-8")) if OUT_JSON.exists() else []
    by_year = {int(p["id"].split("-")[2]): p for p in existing}

    for year, cfg in SOURCES.items():
        doc = pymupdf.open(cfg["qp"])
        anchors = (
            find_anchors_blocks(doc, cfg["start_page"], cfg["end_page"], cfg["max_q"])
            if cfg["use_blocks"]
            else find_anchors_words(doc, cfg["start_page"], cfg["end_page"], cfg["max_q"])
        )
        print(f"CEED {year}: extracted anchors {len(anchors)}/{cfg['max_q']}")

        questions_list = []
        total_bytes = 0

        for idx, (qn, pno, y0) in enumerate(anchors):
            clip_y0 = max(cfg["header_cut_y"], y0 - 10)
            parts: List[Image.Image] = []

            if idx + 1 < len(anchors):
                _, next_pno, next_y0 = anchors[idx + 1]
                if next_pno == pno:
                    parts.append(render_clip(doc[pno], clip_y0, next_y0 - 8))
                else:
                    parts.append(render_clip(doc[pno], clip_y0, cfg["footer_cut_y"]))
                    for mid_p in range(pno + 1, next_pno):
                        parts.append(render_clip(doc[mid_p], cfg["header_cut_y"], cfg["footer_cut_y"]))
                    if next_y0 > cfg["header_cut_y"] + 45:
                        strip = render_clip(doc[next_pno], cfg["header_cut_y"], next_y0 - 10)
                        txt_strip = doc[next_pno].get_text(
                            clip=pymupdf.Rect(0, cfg["header_cut_y"], doc[next_pno].rect.width, next_y0 - 10)
                        ).strip()
                        has_imgs = any(
                            pymupdf.Rect(b["bbox"]).intersects(
                                pymupdf.Rect(0, cfg["header_cut_y"], doc[next_pno].rect.width, next_y0 - 10)
                            )
                            for b in doc[next_pno].get_text("dict")["blocks"]
                            if b.get("type") == 1
                        )
                        if has_imgs or (len(txt_strip) > 25 and not re.match(r"^SECTION\s*[–-]", txt_strip, re.I)):
                            parts.append(strip)
            else:
                parts.append(render_clip(doc[pno], clip_y0, cfg["footer_cut_y"]))

            trimmed_parts = [trim_whitespace(p, pad=10) for p in parts]
            trimmed_parts = [p for p in trimmed_parts if p.height > 20 and p.width > 50]
            if not trimmed_parts:
                trimmed_parts = parts[:1]
            final_img = stitch_vertical(trimmed_parts)

            if final_img.width > 960:
                ratio = 960 / final_img.width
                final_img = final_img.resize((960, int(final_img.height * ratio)), Image.Resampling.LANCZOS)

            fname = f"ceed_{year}_q{qn:02d}.jpg"
            out_file = IMG_DIR / fname
            final_img.save(out_file, "JPEG", quality=80, optimize=True)
            total_bytes += out_file.stat().st_size

            qtype, marks, neg = marking_for(year, qn)
            ans = cfg["answers"].get(qn, "")
            is_dropped = ans == "DROPPED"

            raw_txt = doc[pno].get_text(
                clip=pymupdf.Rect(0, clip_y0, doc[pno].rect.width, min(cfg["footer_cut_y"], clip_y0 + 200))
            )
            snippet = re.sub(r"\s+", " ", raw_txt).strip()[:220]
            cat, sub = quick_categorize(snippet)

            questions_list.append({
                "id": f"ceed-vis-{year}-{qn:02d}",
                "exam": "CEED",
                "year": year,
                "section": f"Section {'I (NAT)' if qtype == 'NAT' else ('II (MSQ)' if qtype == 'MSQ' else 'III (MCQ)')}",
                "category": cat,
                "subtopic": sub,
                "question_type": qtype,
                "question_text": snippet if snippet else f"CEED {year} Part A — Question {qn:02d}",
                "image_url": f"/part_a_images/{fname}",
                "options": [] if qtype == "NAT" else ["A", "B", "C", "D"],
                "correct_answer": ans,
                "marks": marks,
                "negative_marks": 0 if is_dropped else neg,
                "is_dropped": is_dropped,
                "explanation": (
                    f"Officially dropped / awarded +{marks} marks to all candidates by IIT Bombay."
                    if is_dropped
                    else f"Official IIT Bombay CEED {year} Final Answer Key: {ans}."
                ),
            })

        print(f"  Saved {len(questions_list)} images ({total_bytes / (1024*1024):.2f} MB)")
        by_year[year] = {
            "id": f"cbt-ceed-{year}-official-visual",
            "title": cfg["title"],
            "exam": "CEED",
            "description": cfg["notes"],
            "duration_minutes": 60,
            "sections": ["NAT", "MSQ", "MCQ"],
            "group_by": "question_type",
            "marking_summary": cfg["marking_summary"],
            "questions": questions_list,
            "total_marks": sum(q["marks"] for q in questions_list),
        }

    ordered = [by_year[yr] for yr in sorted(by_year.keys(), reverse=True)]
    OUT_JSON.write_text(json.dumps(ordered, indent=2, ensure_ascii=False), encoding="utf-8")
    total_q = sum(len(p["questions"]) for p in ordered)
    print(f"Merged {len(ordered)} visual CEED papers ({total_q} total diagram questions) -> {OUT_JSON}")


if __name__ == "__main__":
    main()
