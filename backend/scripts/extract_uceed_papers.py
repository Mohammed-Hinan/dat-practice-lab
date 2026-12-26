"""Extract all 7 official IIT Bombay UCEED Part A papers (2020-2026, 444 Qs) as cropped JPEGs + backend/data/uceed_visual_papers.json."""

from __future__ import annotations

import json
import pathlib
import re
from typing import Any, Dict, List, Optional, Tuple

import pymupdf
from PIL import Image, ImageChops

PDF_DIR = pathlib.Path("/Users/mohammedhinanak/.gemini/antigravity/brain/25fefecb-5d86-487f-a303-f49e5563ee6c/scratch/uceed_pdfs")
REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
IMG_DIR = REPO_ROOT / "frontend" / "public" / "part_a_images"
OUT_JSON = REPO_ROOT / "backend" / "data" / "uceed_visual_papers.json"

YEAR_CONFIG: Dict[int, Dict[str, Any]] = {
    2026: {"max_q": 57, "nat_end": 14, "msq_end": 29, "duration": 120, "marking": "NAT: +4 / 0  •  MSQ: +4 / -1 (partial)  •  MCQ: +3 / -0.5"},
    2025: {"max_q": 57, "nat_end": 14, "msq_end": 29, "duration": 120, "marking": "NAT: +4 / 0  •  MSQ: +4 / -1 (partial)  •  MCQ: +3 / -0.5"},
    2024: {"max_q": 57, "nat_end": 14, "msq_end": 29, "duration": 120, "marking": "NAT: +4 / 0  •  MSQ: +4 / -1 (partial)  •  MCQ: +3 / -0.5"},
    2023: {"max_q": 68, "nat_end": 18, "msq_end": 36, "duration": 150, "marking": "NAT: +4 / 0  •  MSQ: +4 / -0.1 (partial)  •  MCQ: +3 / -0.5"},
    2022: {"max_q": 68, "nat_end": 18, "msq_end": 36, "duration": 150, "marking": "NAT: +4 / 0  •  MSQ: +4 / -0.1 (partial)  •  MCQ: +3 / -0.5"},
    2021: {"max_q": 68, "nat_end": 18, "msq_end": 36, "duration": 150, "marking": "NAT: +4 / 0  •  MSQ: +4 / -0.1 (partial)  •  MCQ: +3 / -0.5"},
    2020: {"max_q": 68, "nat_end": 18, "msq_end": 36, "duration": 150, "marking": "NAT: +4 / 0  •  MSQ: +4 / -0.1 (partial)  •  MCQ: +3 / -0.5"},
}


def normalize_uceed_answer(raw: str, qtype: str) -> Tuple[str, bool]:
    s = raw.strip()
    if "FULL MARKS" in s.upper() or "DROP" in s.upper():
        return "DROPPED", True

    if qtype == "NAT":
        # e.g. '16.12 (15.00~16.50)' -> '15.00 to 16.50'
        paren = re.search(r"\(([^)]+)\)", s)
        if paren and "~" in paren.group(1):
            lo, hi = [x.strip() for x in paren.group(1).split("~", 1)]
            return f"{lo} to {hi}", False
        # e.g. '470 - 480' or '615 – 645' -> '470 to 480'
        rng = re.match(r"^(-?\d+(?:\.\d+)?)\s*[-–~]\s*(-?\d+(?:\.\d+)?)$", s)
        if rng:
            return f"{rng.group(1)} to {rng.group(2)}", False
        # e.g. '12 OR 13' -> '12 or 13'
        s = re.sub(r"\s+OR\s+", " or ", s, flags=re.I)
        return s, False

    if qtype == "MSQ":
        # Fix typo 'B. D' -> 'B, D'
        s = s.replace(".", ",")
        parts = re.split(r"\s+or\s+", s, flags=re.I)
        norm_parts = []
        for p in parts:
            lets = [c.upper() for c in re.findall(r"[A-Da-d]", p)]
            norm_parts.append(", ".join(sorted(set(lets))))
        return " or ".join([x for x in norm_parts if x]), False

    # MCQ
    lets = [c.upper() for c in re.findall(r"[A-Da-d]", s)]
    return (lets[0] if lets else s), False


def parse_uceed_key(path: pathlib.Path, cfg: Dict[str, Any]) -> Dict[int, Tuple[str, bool]]:
    doc = pymupdf.open(str(path))
    ktxt = "\n".join(p.get_text() for p in doc)
    lines = [l.strip() for l in ktxt.splitlines() if l.strip()]
    raw_map: Dict[int, str] = {}
    i = 0
    while i < len(lines):
        if re.fullmatch(r"0?\d{1,2}", lines[i]) and i + 1 < len(lines):
            qn = int(lines[i])
            nxt = lines[i + 1]
            if not re.match(r"^(Q\.?\s*No|KEY|SECTION|UCEED|FINAL|PART|MODEL)", nxt, re.I):
                raw_map[qn] = nxt
                i += 2
                continue
        i += 1

    out: Dict[int, Tuple[str, bool]] = {}
    for qn, raw in raw_map.items():
        qtype = "NAT" if qn <= cfg["nat_end"] else ("MSQ" if qn <= cfg["msq_end"] else "MCQ")
        out[qn] = normalize_uceed_answer(raw, qtype)
    return out


def trim_whitespace(img: Image.Image, pad: int = 12) -> Image.Image:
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
    if any(k in s for k in ["gear", "pulley", "lever", "hinge", "spring", "buoyancy", "float", "center of gravity", "pendulum", "bicycle", "pedal", "revolutions", "friction", "optics", "mirror", "lens", "shadow", "circuit", "ergonom", "seat", "chair", "height", "keyboard", "fulcrum"]):
        return "Physics, Mechanics & Ergonomics", "Mechanics & Ergonomics"
    if any(k in s for k in ["material", "wood", "balsa", "mdf", "metal", "steel", "plastic", "mold", "mould", "cast", "ceramic", "clay", "glass", "rubber", "fabric", "weave", "loom", "knit", "joinery", "cutting", "manufacturing", "craft", "lost-wax", "dokra"]):
        return "Materials, Manufacturing & Processes", "Materials & Processes"
    if any(k in s for k in ["font", "typeface", "letter", "typography", "color", "colour", "rgb", "cmyk", "paint", "painting", "artist", "picasso", "logo", "brand", "animation", "frame", "squash", "camera", "aperture", "architect", "temple", "monument"]):
        return "Art, Design, Color & Typography", "Design & Visual Arts"
    if any(k in s for k in ["count", "how many", "triangles", "squares", "unique", "pattern", "spot", "difference", "hidden", "odd one", "tiles", "jigsaw", "sequence", "intersection"]):
        return "Observation, Patterns & Visual Counting", "Visual Counting & Patterns"
    if any(k in s for k in ["fold", "unfold", "cube", "solid", "perspective", "view", "isometric", "projection", "rotate", "rotation", "mirror image", "net", "cross-section", "revolved", "surface", "pyramid", "stacked"]):
        return "Visualization & Spatial Ability", "Spatial Visualization"
    if any(k in s for k in ["puzzle", "slide", "seating", "relation", "coding", "direction", "series", "clock", "calendar", "statement", "graph"]):
        return "Analytical & Logical Reasoning", "Logical Deduction"
    if any(k in s for k in ["area", "volume", "mass", "density", "diameter", "radius", "cm", "km", "speed", "distance", "percent", "%", "ratio", "price", "average", "probability"]):
        return "Quantitative & Mathematical Ability", "Mensuration & Math"
    if any(k in s for k in ["recycle", "waste", "sustainab", "ecolog", "climate", "solar", "water", "wheelchair", "accessible", "blind", "braille", "toilet"]):
        return "Environment, Society & Design Thinking", "Design & Sustainability"
    if any(k in s for k in ["word", "meaning", "idiom", "sentence", "proverb", "poem", "passage"]):
        return "Language, Verbal & Comprehension", "Verbal & Wordplay"
    return "Visualization & Spatial Ability", "Visual Reasoning"


def find_part_b_boundary(doc: pymupdf.Document) -> Tuple[int, float]:
    """Return (page_index, y0_of_part_b) where Part B begins."""
    for pi in range(5, len(doc)):
        for b in doc[pi].get_text("blocks"):
            if re.search(r"\bPART\s*[-–]?\s*B\b", b[4]):
                return pi, b[1]
    return len(doc) - 1, 780.0


def find_uceed_anchors(doc: pymupdf.Document, part_b_page: int, part_b_y: float, max_q: int) -> List[Tuple[int, int, float]]:
    anchors: List[Tuple[int, int, float]] = []
    seen = set()
    for pno in range(1, part_b_page + 1):
        y_limit = (part_b_y - 6) if pno == part_b_page else 810.0
        words = doc[pno].get_text("words")
        hits = []
        for i, w in enumerate(words):
            x0, y0, _, _, txt = w[:5]
            if x0 < 180 and 35 < y0 < y_limit:
                m = re.match(r"^Q\.?0?(\d{1,2})\.?$", txt)
                if m:
                    qn = int(m.group(1))
                    if 1 <= qn <= max_q and qn not in seen:
                        hits.append((qn, pno, y0))
                        seen.add(qn)
                elif txt in ("Q", "Q.") and i + 1 < len(words):
                    m2 = re.match(r"^0?(\d{1,2})\.?$", words[i + 1][4])
                    if m2 and abs(words[i + 1][1] - y0) < 6:
                        qn = int(m2.group(1))
                        if 1 <= qn <= max_q and qn not in seen:
                            hits.append((qn, pno, y0))
                            seen.add(qn)
        hits.sort(key=lambda t: t[2])
        anchors.extend(hits)
    anchors.sort(key=lambda t: (t[1], t[2]))
    return anchors


def extract_year(year: int, cfg: Dict[str, Any]) -> Dict[str, Any]:
    qp_path = PDF_DIR / f"UCEED_{year}_QP.pdf"
    key_path = PDF_DIR / f"UCEED_{year}_Key.pdf"
    doc = pymupdf.open(str(qp_path))
    keys = parse_uceed_key(key_path, cfg)

    part_b_page, part_b_y = find_part_b_boundary(doc)
    anchors = find_uceed_anchors(doc, part_b_page, part_b_y, cfg["max_q"])
    print(f"UCEED {year}: anchors={len(anchors)}/{cfg['max_q']} | keys={len(keys)}/{cfg['max_q']} | partB=p.{part_b_page+1}")

    header_cut_y = 48.0
    footer_cut_y = 788.0
    questions: List[Dict[str, Any]] = []
    total_bytes = 0

    for idx, (qn, pno, y0) in enumerate(anchors):
        clip_y0 = max(header_cut_y, y0 - 10)
        parts: List[Image.Image] = []

        if idx + 1 < len(anchors):
            _, next_pno, next_y0 = anchors[idx + 1]
            if next_pno == pno:
                parts.append(render_clip(doc[pno], clip_y0, next_y0 - 8))
            else:
                parts.append(render_clip(doc[pno], clip_y0, footer_cut_y))
                for mid_p in range(pno + 1, next_pno):
                    parts.append(render_clip(doc[mid_p], header_cut_y, footer_cut_y))
                if next_y0 > header_cut_y + 45:
                    strip = render_clip(doc[next_pno], header_cut_y, next_y0 - 10)
                    txt_strip = doc[next_pno].get_text(
                        clip=pymupdf.Rect(0, header_cut_y, doc[next_pno].rect.width, next_y0 - 10)
                    ).strip()
                    has_imgs = any(
                        pymupdf.Rect(b["bbox"]).intersects(
                            pymupdf.Rect(0, header_cut_y, doc[next_pno].rect.width, next_y0 - 10)
                        )
                        for b in doc[next_pno].get_text("dict")["blocks"]
                        if b.get("type") == 1
                    )
                    if has_imgs or (len(txt_strip) > 25 and not re.match(r"^SECTION\s*[–-]", txt_strip, re.I)):
                        parts.append(strip)
        else:
            # Last Part A question: clip before PART B if on the same page
            end_y = min(footer_cut_y, part_b_y - 10) if pno == part_b_page and part_b_y > clip_y0 + 30 else footer_cut_y
            parts.append(render_clip(doc[pno], clip_y0, end_y))

        trimmed = [trim_whitespace(p, pad=10) for p in parts]
        trimmed = [p for p in trimmed if p.height > 20 and p.width > 50]
        if not trimmed:
            trimmed = parts[:1]
        final_img = stitch_vertical(trimmed)
        if final_img.width > 960:
            ratio = 960 / final_img.width
            final_img = final_img.resize((960, int(final_img.height * ratio)), Image.Resampling.LANCZOS)

        fname = f"uceed_{year}_q{qn:02d}.jpg"
        out_file = IMG_DIR / fname
        final_img.save(out_file, "JPEG", quality=80, optimize=True)
        total_bytes += out_file.stat().st_size

        qtype = "NAT" if qn <= cfg["nat_end"] else ("MSQ" if qn <= cfg["msq_end"] else "MCQ")
        marks = 4 if qtype in ("NAT", "MSQ") else 3
        neg = 0 if qtype == "NAT" else ((1 if year >= 2024 else 0.1) if qtype == "MSQ" else 0.5)
        ans, is_dropped = keys.get(qn, ("", False))

        raw_txt = doc[pno].get_text(
            clip=pymupdf.Rect(0, clip_y0, doc[pno].rect.width, min(footer_cut_y, clip_y0 + 220))
        )
        snippet = re.sub(r"\s+", " ", raw_txt).strip()[:220]
        cat, sub = quick_categorize(snippet)

        questions.append({
            "id": f"uceed-vis-{year}-{qn:02d}",
            "exam": "UCEED",
            "year": year,
            "section": f"Section {'1 (NAT)' if qtype == 'NAT' else ('2 (MSQ)' if qtype == 'MSQ' else '3 (MCQ)')}",
            "category": cat,
            "subtopic": sub,
            "question_type": qtype,
            "question_text": snippet if snippet else f"UCEED {year} Part A — Question {qn:02d}",
            "image_url": f"/part_a_images/{fname}",
            "options": [] if qtype == "NAT" else ["A", "B", "C", "D"],
            "correct_answer": ans,
            "marks": marks,
            "negative_marks": 0 if is_dropped else neg,
            "is_dropped": is_dropped,
            "explanation": (
                f"Officially awarded +{marks} full marks to all candidates by IIT Bombay."
                if is_dropped
                else f"Official IIT Bombay UCEED {year} Final Answer Key: {ans}."
            ),
        })

    print(f"  Saved {len(questions)} JPEGs ({total_bytes / (1024 * 1024):.2f} MB)")
    return {
        "id": f"cbt-uceed-{year}-official-visual",
        "title": f"UCEED {year} Official Part A Paper (Complete with Diagrams)",
        "exam": "UCEED",
        "description": (
            f"Complete official IIT Bombay UCEED {year} Part A paper ({len(questions)} questions: "
            f"{cfg['nat_end']} NAT, {cfg['msq_end'] - cfg['nat_end']} MSQ, {len(questions) - cfg['msq_end']} MCQ) with official final answer key."
        ),
        "duration_minutes": cfg["duration"],
        "sections": ["NAT", "MSQ", "MCQ"],
        "group_by": "question_type",
        "marking_summary": cfg["marking"],
        "has_diagrams": True,
        "questions": questions,
        "total_marks": sum(q["marks"] for q in questions),
    }


def main() -> None:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    papers = [extract_year(yr, YEAR_CONFIG[yr]) for yr in sorted(YEAR_CONFIG.keys(), reverse=True)]
    OUT_JSON.write_text(json.dumps(papers, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved {len(papers)} official UCEED Part A papers ({sum(len(p['questions']) for p in papers)} total Qs) -> {OUT_JSON}")


if __name__ == "__main__":
    main()
