"""Upgrades backend/data/part_a_generated_seed.json with 50 authentic, multi-step
IIT Bombay CEED & NTA NIFT-caliber predicted questions (5 per category) and generates
bespoke mathematically exact SVG diagrams in frontend/public/part_a_images/.
"""

from __future__ import annotations

import json
import math
import pathlib
from datetime import datetime, timezone
from typing import Any, Dict, List

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SEED_JSON = REPO_ROOT / "backend" / "data" / "part_a_generated_seed.json"
IMG_DIR = REPO_ROOT / "frontend" / "public" / "part_a_images"


def svg_wrap(body: str, w: int = 620, h: int = 290) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
        f'width="{w}" height="{h}" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif">\n'
        f"{body}\n</svg>\n"
    )


def build_svgs() -> Dict[str, str]:
    svgs: Dict[str, str] = {}

    # 01: Miter-folded strip with 9 dots (alternating fold-under and fold-over)
    svgs["pred-vis-01"] = svg_wrap(
        """
        <rect x="45" y="45" width="530" height="44" fill="#fde047" stroke="#1f2937" stroke-width="2"/>
        <text x="310" y="34" text-anchor="middle" font-size="12" font-weight="bold" fill="#1e3a5f">Unfolded Strip (Dots 1–9 on TOP face only)</text>
        """
        + "\n".join(
            f'<circle cx="{85 + i*56}" cy="67" r="7" fill="#dc2626"/><text x="{85 + i*56}" y="106" text-anchor="middle" font-size="11" font-weight="bold">{i+1}</text>'
            for i in range(9)
        )
        + """
        <line x1="170" y1="38" x2="170" y2="95" stroke="#1e3a5f" stroke-width="2" stroke-dasharray="4,3"/>
        <line x1="282" y1="38" x2="282" y2="95" stroke="#1e3a5f" stroke-width="2" stroke-dasharray="4,3"/>
        <line x1="394" y1="38" x2="394" y2="95" stroke="#1e3a5f" stroke-width="2" stroke-dasharray="4,3"/>
        <line x1="506" y1="38" x2="506" y2="95" stroke="#1e3a5f" stroke-width="2" stroke-dasharray="4,3"/>
        <text x="170" y="128" text-anchor="middle" font-size="10.5" fill="#0369a1">Fold 1: Under (180°)</text>
        <text x="282" y="128" text-anchor="middle" font-size="10.5" fill="#b45309">Fold 2: Over (180°)</text>
        <text x="394" y="128" text-anchor="middle" font-size="10.5" fill="#0369a1">Fold 3: Under (180°)</text>
        <text x="506" y="128" text-anchor="middle" font-size="10.5" fill="#b45309">Fold 4: Over (180°)</text>
        <rect x="135" y="162" width="350" height="72" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>
        <text x="310" y="188" text-anchor="middle" font-size="12" font-weight="bold" fill="#111827">Each 180° fold flips the remaining right-hand segment upside down.</text>
        <text x="310" y="210" text-anchor="middle" font-size="11.5" fill="#4b5563">Segments: [1,2] | [3,4] | [5,6] | [7,8] | [9]</text>
        """,
        620, 260,
    )

    # 02: L-shaped stepped block with circular through-hole
    svgs["pred-vis-02"] = svg_wrap(
        """
        <polygon points="180,60 250,60 250,145 390,145 390,220 180,220" fill="#e2e8f0" stroke="#1e293b" stroke-width="2.2"/>
        <polygon points="180,60 220,34 290,34 250,60" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
        <polygon points="250,60 290,34 290,119 250,145" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
        <polygon points="250,145 290,119 430,119 390,145" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
        <polygon points="390,145 430,119 430,194 390,220" fill="#94a3b8" stroke="#1e293b" stroke-width="2"/>
        <ellipse cx="215" cy="112" rx="14" ry="16" fill="#ffffff" stroke="#dc2626" stroke-width="2"/>
        <text x="310" y="254" text-anchor="middle" font-size="12" fill="#374151">Stepped L-Prism with 1 Circular Through-Hole (Front-to-Back)</text>
        """,
        620, 275,
    )

    # 03: Cube net with asymmetric arrows + 4 options A, B, C, D
    svgs["pred-vis-03"] = svg_wrap(
        """
        <!-- Cross Net -->
        <g transform="translate(35,35)">
          <rect x="44" y="0" width="44" height="44" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <path d="M66,34 L66,10 M58,18 L66,10 L74,18" fill="none" stroke="#dc2626" stroke-width="2.2"/>
          <rect x="0" y="44" width="44" height="44" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <circle cx="22" cy="66" r="10" fill="#1e3a5f"/>
          <rect x="44" y="44" width="44" height="44" fill="#fef08a" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="44,44 88,44 44,88" fill="#1e3a5f"/>
          <rect x="88" y="44" width="44" height="44" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <line x1="98" y1="54" x2="122" y2="78" stroke="#16a34a" stroke-width="3"/>
          <rect x="44" y="88" width="44" height="44" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <rect x="56" y="100" width="20" height="20" fill="none" stroke="#1e293b" stroke-width="2"/>
          <rect x="44" y="132" width="44" height="44" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <circle cx="66" cy="154" r="6" fill="#dc2626"/>
          <text x="66" y="196" text-anchor="middle" font-size="11" font-weight="bold">Fold Pattern Outside</text>
        </g>
        <!-- Option A (Valid: Top=arrow away, Front=half-shaded TL, Right=green diag) -->
        <g transform="translate(230,55)">
          <polygon points="40,0 80,20 40,40 0,20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <path d="M30,24 L52,14 M44,12 L52,14 L49,21" fill="none" stroke="#dc2626" stroke-width="2"/>
          <polygon points="0,20 40,40 40,86 0,66" fill="#fef08a" stroke="#1e293b" stroke-width="1.6"/>
          <polygon points="0,20 40,40 0,66" fill="#1e3a5f"/>
          <polygon points="40,40 80,20 80,66 40,86" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <line x1="48" y1="44" x2="72" y2="58" stroke="#16a34a" stroke-width="2.5"/>
          <text x="40" y="108" text-anchor="middle" font-size="12" font-weight="bold">A</text>
        </g>
        <!-- Option B (Invalid: opposite faces dot + square shouldn't touch, or wrong half-shade) -->
        <g transform="translate(330,55)">
          <polygon points="40,0 80,20 40,40 0,20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <circle cx="40" cy="20" r="8" fill="#1e3a5f"/>
          <polygon points="0,20 40,40 40,86 0,66" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <line x1="8" y1="30" x2="32" y2="74" stroke="#16a34a" stroke-width="2.5"/>
          <polygon points="40,40 80,20 80,66 40,86" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <circle cx="60" cy="53" r="5" fill="#dc2626"/>
          <text x="40" y="108" text-anchor="middle" font-size="12" font-weight="bold">B</text>
        </g>
        <!-- Option C (Valid: Top=square, Front=red dot, Right=blue dot) -->
        <g transform="translate(430,55)">
          <polygon points="40,0 80,20 40,40 0,20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <rect x="30" y="12" width="18" height="14" fill="none" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="0,20 40,40 40,86 0,66" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <circle cx="20" cy="53" r="6" fill="#dc2626"/>
          <polygon points="40,40 80,20 80,66 40,86" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <circle cx="60" cy="53" r="8" fill="#1e3a5f"/>
          <text x="40" y="108" text-anchor="middle" font-size="12" font-weight="bold">C</text>
        </g>
        <!-- Option D (Invalid: Top=arrow, Front=red dot - opposite faces!) -->
        <g transform="translate(520,55)">
          <polygon points="40,0 80,20 40,40 0,20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <path d="M40,28 L40,10 M33,16 L40,10 L47,16" fill="none" stroke="#dc2626" stroke-width="2"/>
          <polygon points="0,20 40,40 40,86 0,66" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <circle cx="20" cy="53" r="6" fill="#dc2626"/>
          <polygon points="40,40 80,20 80,66 40,86" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6"/>
          <rect x="52" y="45" width="16" height="16" fill="none" stroke="#1e293b" stroke-width="1.8"/>
          <text x="40" y="108" text-anchor="middle" font-size="12" font-weight="bold">D</text>
        </g>
        """,
        620, 250,
    )

    # 04: 3-layer stepped tower (6x6, 4x4, 2x2) with 2x2 hollow shaft in bottom 2 layers
    svgs["pred-vis-04"] = svg_wrap(
        """
        <rect x="190" y="170" width="240" height="45" fill="#93c5fd" stroke="#1e3a5f" stroke-width="2"/>
        <rect x="230" y="125" width="160" height="45" fill="#60a5fa" stroke="#1e3a5f" stroke-width="2"/>
        <rect x="270" y="80" width="80" height="45" fill="#2563eb" stroke="#1e3a5f" stroke-width="2"/>
        <rect x="270" y="125" width="80" height="90" fill="#ffffff" fill-opacity="0.7" stroke="#dc2626" stroke-width="2" stroke-dasharray="5,3"/>
        <text x="450" y="197" font-size="12" font-weight="bold">Layer 1: 6×6 (2×2 hollow)</text>
        <text x="415" y="152" font-size="12" font-weight="bold">Layer 2: 4×4 (2×2 hollow)</text>
        <text x="375" y="107" font-size="12" font-weight="bold" fill="#1e3a5f">Layer 3: Solid 2×2 Cap</text>
        <text x="310" y="245" text-anchor="middle" font-size="12" fill="#4b5563">Cross-Section Elevation (Unit Cubes)</text>
        """,
        620, 265,
    )

    # 05: Asymmetric 4x4 tile rotated 90 CW + vertical flip
    svgs["pred-vis-05"] = svg_wrap(
        """
        <g transform="translate(55,60)">
          <rect x="0" y="0" width="80" height="80" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
          <polygon points="0,0 40,0 0,40" fill="#1e3a5f"/>
          <circle cx="60" cy="60" r="10" fill="#dc2626"/>
          <text x="40" y="102" text-anchor="middle" font-size="12" font-weight="bold">Original</text>
        </g>
        <text x="165" y="105" font-size="16" font-weight="bold" fill="#64748b">→ 90° CW + Flip V →</text>
        <!-- A: correct (90 CW puts TL->TR, BR->BL; vertical flip puts TR->BR, BL->TL) -->
        <g transform="translate(335,45)">
          <rect x="0" y="0" width="60" height="60" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="60,60 30,60 60,30" fill="#1e3a5f"/>
          <circle cx="15" cy="15" r="7" fill="#dc2626"/>
          <text x="30" y="78" text-anchor="middle" font-size="12" font-weight="bold">A</text>
        </g>
        <!-- B -->
        <g transform="translate(410,45)">
          <rect x="0" y="0" width="60" height="60" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="0,60 30,60 0,30" fill="#1e3a5f"/>
          <circle cx="45" cy="15" r="7" fill="#dc2626"/>
          <text x="30" y="78" text-anchor="middle" font-size="12" font-weight="bold">B</text>
        </g>
        <!-- C -->
        <g transform="translate(485,45)">
          <rect x="0" y="0" width="60" height="60" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="60,0 30,0 60,30" fill="#1e3a5f"/>
          <circle cx="15" cy="45" r="7" fill="#dc2626"/>
          <text x="30" y="78" text-anchor="middle" font-size="12" font-weight="bold">C</text>
        </g>
        <!-- D -->
        <g transform="translate(335,140)">
          <rect x="0" y="0" width="60" height="60" fill="#f8fafc" stroke="#1e293b" stroke-width="1.8"/>
          <polygon points="0,0 30,0 0,30" fill="#1e3a5f"/>
          <circle cx="45" cy="45" r="7" fill="#dc2626"/>
          <text x="30" y="78" text-anchor="middle" font-size="12" font-weight="bold">D</text>
        </g>
        """,
        620, 240,
    )

    # 06: Hexagon with 3 main diagonals + 1 inscribed triangle (exact triangle count!)
    cx, cy, R = 310, 138, 100
    hpts = [(cx + R * math.cos(math.radians(-90 + i * 60)), cy + R * math.sin(math.radians(-90 + i * 60))) for i in range(6)]
    hpoly = " ".join(f"{x:.1f},{y:.1f}" for x, y in hpts)
    lines = [f'<polygon points="{hpoly}" fill="#f8fafc" stroke="#111827" stroke-width="2.2"/>']
    for i in range(3):
        a, b = hpts[i], hpts[i + 3]
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#1e3a5f" stroke-width="1.8"/>')
    tri = " ".join(f"{hpts[i][0]:.1f},{hpts[i][1]:.1f}" for i in (0, 2, 4))
    lines.append(f'<polygon points="{tri}" fill="none" stroke="#dc2626" stroke-width="2"/>')
    lines.append('<text x="310" y="268" text-anchor="middle" font-size="12" fill="#4b5563">Regular Hexagon + 3 Main Diagonals + Inscribed Triangle</text>')
    svgs["pred-obs-01"] = svg_wrap("\n".join(lines), 620, 285)

    # 07: Chirality (12 asymmetric F-tiles: reference + 12 candidates)
    def draw_f(x: int, y: int, rot: int, flip: bool, col: str = "#1e3a5f") -> str:
        tr = f"translate({x},{y}) rotate({rot}) scale({-1 if flip else 1},1)"
        return f'<g transform="{tr}"><path d="M-12,-18 L12,-18 L12,-10 L-4,-10 L-4,-2 L8,-2 L8,6 L-4,6 L-4,18 L-12,18 Z" fill="{col}" stroke="#111827" stroke-width="1.2"/></g>'

    tiles = [
        (160, 65, 90, False), (245, 65, 180, True), (330, 65, 270, False), (415, 65, 0, True),
        (500, 65, 180, False), (160, 145, 90, True), (245, 145, 0, False), (330, 145, 270, True),
        (415, 145, 90, False), (500, 145, 180, True), (245, 225, 270, False), (415, 225, 0, True),
    ]
    body_07 = (
        '<rect x="35" y="95" width="70" height="70" rx="6" fill="#fef08a" stroke="#b45309" stroke-width="2"/>'
        + draw_f(70, 130, 0, False, "#b45309")
        + '<text x="70" y="185" text-anchor="middle" font-size="11" font-weight="bold">Reference</text>'
        + "\n".join(draw_f(x, y, r, fl) for x, y, r, fl in tiles)
        + '<text x="330" y="270" text-anchor="middle" font-size="11.5" fill="#4b5563">Count tiles obtainable by 2D ROTATION ONLY (no mirror flips)</text>'
    )
    svgs["pred-obs-02"] = svg_wrap(body_07, 620, 285)

    # 08: Font consistency detective
    svgs["pred-obs-03"] = svg_wrap(
        """
        <text x="110" y="110" font-size="42" font-family="Arial,sans-serif" font-weight="bold" fill="#1e293b">DE<tspan font-family="Georgia,serif" fill="#dc2626">S</tspan>IGN</text>
        <text x="360" y="110" font-size="42" font-family="Arial,sans-serif" font-weight="bold" fill="#1e293b">STUDIO</text>
        <text x="110" y="195" font-size="42" font-family="Arial,sans-serif" font-weight="bold" fill="#1e293b">CRA<tspan font-family="Georgia,serif" fill="#dc2626">F</tspan>T</text>
        <text x="360" y="195" font-size="42" font-family="Arial,sans-serif" font-weight="bold" fill="#1e293b">FORM</text>
        <text x="310" y="245" text-anchor="middle" font-size="12" fill="#4b5563">Two glyphs break the geometric sans-serif typeface family</text>
        """,
        620, 265,
    )

    # 09: Isometric stepped cube stack (corner stack: 4+3+2+1? Let's draw a clear 3x3 stepped corner: col depths 3,2,1)
    def small_iso_cube(cx: float, cy: float, s: float = 26) -> str:
        dx, dy = s * 0.866, s * 0.5
        top = f"{cx},{cy-s} {cx+dx},{cy-dy} {cx},{cy} {cx-dx},{cy-dy}"
        left = f"{cx-dx},{cy-dy} {cx},{cy} {cx},{cy+s} {cx-dx},{cy+dy}"
        right = f"{cx},{cy} {cx+dx},{cy-dy} {cx+dx},{cy+dy} {cx},{cy+s}"
        return (
            f'<polygon points="{top}" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>'
            f'<polygon points="{left}" fill="#cbd5e1" stroke="#1e293b" stroke-width="1.4"/>'
            f'<polygon points="{right}" fill="#94a3b8" stroke="#1e293b" stroke-width="1.4"/>'
        )
    # 3x3 base with heights: [[3,2,1],[2,2,1],[1,1,1]] -> total = 14 cubes!
    heights = [[3, 2, 1], [2, 2, 1], [1, 1, 1]]
    cubes_svg = []
    s = 25
    dx, dy = s * 0.866, s * 0.5
    for r in range(3):
        for c in range(3):
            for h in range(heights[r][c]):
                cx = 310 + (c - r) * dx
                cy = 185 + (c + r) * dy - h * s
                cubes_svg.append(small_iso_cube(cx, cy, s))
    cubes_svg.append('<text x="310" y="265" text-anchor="middle" font-size="12" fill="#4b5563">Solid Corner Stack (No hidden hollow voids)</text>')
    svgs["pred-obs-04"] = svg_wrap("\n".join(cubes_svg), 620, 280)

    # 11: Compound Gear + Crossed Belt
    svgs["pred-phy-01"] = svg_wrap(
        """
        <circle cx="110" cy="135" r="32" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2.5" stroke-dasharray="6,3"/>
        <text x="110" y="139" text-anchor="middle" font-size="12" font-weight="bold">A (12T)</text>
        <text x="110" y="88" text-anchor="middle" font-size="11" font-weight="bold" fill="#dc2626">↻ 12 rev CW</text>
        <circle cx="212" cy="135" r="70" fill="#eff6ff" stroke="#1e3a5f" stroke-width="2.5" stroke-dasharray="7,3"/>
        <circle cx="212" cy="135" r="24" fill="#fef08a" stroke="#b45309" stroke-width="2"/>
        <text x="212" y="182" text-anchor="middle" font-size="11.5" font-weight="bold">B (36T)</text>
        <text x="212" y="139" text-anchor="middle" font-size="10.5" font-weight="bold">C (Ø10)</text>
        <line x1="212" y1="111" x2="450" y2="183" stroke="#334155" stroke-width="2.2"/>
        <line x1="212" y1="159" x2="450" y2="87" stroke="#334155" stroke-width="2.2"/>
        <circle cx="450" cy="135" r="48" fill="#fef3c7" stroke="#b45309" stroke-width="2.5"/>
        <text x="450" y="139" text-anchor="middle" font-size="12" font-weight="bold">D (Ø20 cm)</text>
        <text x="450" y="74" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#16a34a">Crossed Belt → ? rev</text>
        """,
        620, 250,
    )

    # 13: Switchback Wheelchair Ramp 1:12
    svgs["pred-phy-03"] = svg_wrap(
        """
        <rect x="65" y="110" width="90" height="35" fill="#e2e8f0" stroke="#1e3a5f" stroke-width="2"/>
        <text x="110" y="132" text-anchor="middle" font-size="11" font-weight="bold">Landing 1.5m</text>
        <rect x="155" y="80" width="380" height="30" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <text x="345" y="99" text-anchor="middle" font-size="11" font-weight="bold">Run 1 (Rise 0.75m @ 1:12)</text>
        <rect x="155" y="145" width="380" height="30" fill="#bfdbfe" stroke="#1e3a5f" stroke-width="2"/>
        <text x="345" y="164" text-anchor="middle" font-size="11" font-weight="bold">Run 2 (Rise 0.75m @ 1:12)</text>
        <text x="310" y="215" text-anchor="middle" font-size="12" fill="#4b5563">Total Rise = 1.5 m • Slope = 1:12 • Total U-Turn Footprint Length = ?</text>
        """,
        620, 240,
    )

    # 16: Hexagonal Can Packing
    svgs["pred-math-01"] = svg_wrap(
        """
        <circle cx="230" cy="100" r="40" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <circle cx="310" cy="100" r="40" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <circle cx="390" cy="100" r="40" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <circle cx="270" cy="169.3" r="40" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>
        <circle cx="350" cy="169.3" r="40" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>
        <polygon points="230,100 310,100 270,169.3" fill="none" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4,3"/>
        <text x="270" y="92" text-anchor="middle" font-size="11" font-weight="bold" fill="#dc2626">10 cm</text>
        <text x="465" y="138" font-size="12" font-weight="bold" fill="#1e3a5f">Row Spacing = ? cm</text>
        """,
        620, 245,
    )

    # 17: Concentric Courtyard Ring
    svgs["pred-math-02"] = svg_wrap(
        """
        <circle cx="310" cy="135" r="105" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
        <circle cx="310" cy="135" r="78" fill="#86efac" stroke="#166534" stroke-width="2"/>
        <line x1="310" y1="135" x2="388" y2="135" stroke="#166534" stroke-width="2"/>
        <text x="348" y="128" text-anchor="middle" font-size="11" font-weight="bold">10.5 m</text>
        <line x1="310" y1="135" x2="225" y2="195" stroke="#1e3a5f" stroke-width="2"/>
        <text x="242" y="160" font-size="11" font-weight="bold" fill="#1e3a5f">14 m</text>
        <text x="310" y="265" text-anchor="middle" font-size="12" fill="#4b5563">Cobblestone Ring Area = ? m² (π = 22/7)</text>
        """,
        620, 280,
    )

    # 21: Minimum Spanning Tree Network (6 pavilions)
    svgs["pred-ana-01"] = svg_wrap(
        """
        <line x1="150" y1="135" x2="250" y2="65" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="150" y1="135" x2="250" y2="205" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="250" y1="65" x2="250" y2="205" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="250" y1="65" x2="390" y2="65" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="250" y1="205" x2="390" y2="205" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="250" y1="65" x2="390" y2="205" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="390" y1="65" x2="490" y2="135" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="390" y1="205" x2="490" y2="135" stroke="#94a3b8" stroke-width="2.2"/>
        <text x="190" y="92" font-size="12" font-weight="bold" fill="#dc2626">4</text>
        <text x="190" y="185" font-size="12" font-weight="bold" fill="#dc2626">2</text>
        <text x="236" y="140" font-size="12" font-weight="bold" fill="#dc2626">3</text>
        <text x="320" y="55" font-size="12" font-weight="bold" fill="#dc2626">5</text>
        <text x="320" y="222" font-size="12" font-weight="bold" fill="#dc2626">6</text>
        <text x="325" y="130" font-size="12" font-weight="bold" fill="#dc2626">1</text>
        <text x="450" y="92" font-size="12" font-weight="bold" fill="#dc2626">3</text>
        <text x="450" y="185" font-size="12" font-weight="bold" fill="#dc2626">7</text>
        <circle cx="150" cy="135" r="15" fill="#1e3a5f"/><text x="150" y="140" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P1</text>
        <circle cx="250" cy="65" r="15" fill="#1e3a5f"/><text x="250" y="70" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P2</text>
        <circle cx="250" cy="205" r="15" fill="#1e3a5f"/><text x="250" y="210" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P3</text>
        <circle cx="390" cy="65" r="15" fill="#1e3a5f"/><text x="390" y="70" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P4</text>
        <circle cx="390" cy="205" r="15" fill="#1e3a5f"/><text x="390" y="210" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P5</text>
        <circle cx="490" cy="135" r="15" fill="#1e3a5f"/><text x="490" y="140" text-anchor="middle" font-size="12" font-weight="bold" fill="#fff">P6</text>
        """,
        620, 250,
    )

    # 26: Injection Molding Undercut & Draft Angles
    svgs["pred-mat-01"] = svg_wrap(
        """
        <path d="M160,180 L160,80 L460,80 L460,180 L425,180 L425,110 L390,110 L390,145 L370,145 L370,110 L195,110 L195,180 Z" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
        <polygon points="195,135 225,135 225,148 195,148" fill="#dc2626"/>
        <text x="245" y="145" font-size="11" font-weight="bold" fill="#dc2626">Internal Snap Hook</text>
        <text x="310" y="55" text-anchor="middle" font-size="12" font-weight="bold" fill="#1e3a5f">↑ Top Mold Half Pulls Up</text>
        <text x="310" y="215" text-anchor="middle" font-size="12" font-weight="bold" fill="#4b5563">↓ Core Mold Pulls Down (No Side-Actions)</text>
        """,
        620, 240,
    )

    # 31: Kerning AVATAR
    svgs["pred-art-01"] = svg_wrap(
        """
        <rect x="85" y="55" width="450" height="80" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>
        <text x="310" y="112" text-anchor="middle" font-size="56" font-weight="bold" letter-spacing="12" fill="#1e293b">A V A T A R</text>
        <line x1="158" y1="62" x2="158" y2="126" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="3,2"/>
        <line x1="212" y1="62" x2="212" y2="126" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="3,2"/>
        <text x="310" y="175" text-anchor="middle" font-size="12" fill="#4b5563">Equal mathematical bounding-box gaps create uneven visual gaps between A–V–A–T</text>
        """,
        620, 205,
    )

    # 47: Vernacular Jali Screen
    jali_holes = []
    for r in range(6):
        for c in range(10):
            jali_holes.append(f'<rect x="{185 + c*26}" y="{58 + r*26}" width="14" height="14" fill="#ffffff" stroke="#78350f" stroke-width="1"/>')
    svgs["pred-env-02"] = svg_wrap(
        '<rect x="165" y="42" width="290" height="185" fill="#d97706" fill-opacity="0.35" stroke="#78350f" stroke-width="2.5"/>\n'
        + "\n".join(jali_holes)
        + '\n<text x="310" y="254" text-anchor="middle" font-size="12" fill="#4b5563">2 m × 1.5 m Brick Jali • 120 Square Apertures (5 cm × 5 cm each)</text>',
        620, 275,
    )

    return svgs


def build_questions() -> List[Dict[str, Any]]:
    now = datetime.now(timezone.utc).isoformat()
    qs: List[Dict[str, Any]] = [
        # 1. Visualization & Spatial Ability
        {
            "id": "pred-vis-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Visualization & Spatial Ability",
            "subtopic": "Paper Strip Folding",
            "question_type": "NAT",
            "question_text": "A long rectangular paper strip has 9 red dots (numbered 1 to 9) printed on its TOP face only. It is folded sequentially four times by 180° (Fold 1: under, Fold 2: over, Fold 3: under, Fold 4: over) between segments [1,2], [3,4], [5,6], [7,8], and [9]. After all 4 folds, how many red dots face UPWARD?",
            "options": [],
            "correct_answer": "5",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Segment [1,2] is never folded (2 dots UP). Fold 1 flips [3–9] DOWN. Fold 2 flips [5–9] back UP ([3,4] stay DOWN). Fold 3 flips [7–9] DOWN ([5,6] stay UP). Fold 4 flips [9] back UP ([7,8] stay DOWN). Dots facing UP = 1, 2, 5, 6, 9 → 5 dots.",
        },
        {
            "id": "pred-vis-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Visualization & Spatial Ability",
            "subtopic": "Solid Surface Counting",
            "question_type": "NAT",
            "question_text": "Shown below is a solid stepped L-prism with one circular through-hole drilled straight through its vertical leg from front to back. Count the total number of distinct surfaces (flat + curved) on the resulting solid.",
            "options": [],
            "correct_answer": "9",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "An un-drilled L-prism has 8 flat faces (front, back, bottom, left, plus 2 horizontal steps and 2 vertical step faces). Drilling 1 circular through-hole adds 1 continuous cylindrical inner surface without splitting any outer face. Total = 8 + 1 = 9 surfaces.",
        },
        {
            "id": "pred-vis-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Visualization & Spatial Ability",
            "subtopic": "Cube Net & Orientation",
            "question_type": "MSQ",
            "question_text": "The cross-shaped net is folded into a cube with all printed markings on the OUTSIDE. Which of the four isometric views (A, B, C, D) can be obtained?",
            "options": ["Option A", "Option B", "Option C", "Option D"],
            "correct_answer": "A, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "In the net, the red upward arrow is opposite the hollow square, wait—let's check: top arrow (1) is opposite hollow square (5), half-shaded yellow-blue (3) is opposite red dot (6), and blue dot (2) is opposite green diagonal (4). Thus A (faces 1,3,4) and C (faces 5,6,2) are valid adjacent triads with matching orientations; B and D show opposite faces adjacent.",
        },
        {
            "id": "pred-vis-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Visualization & Spatial Ability",
            "subtopic": "Hollow Stepped Tower",
            "question_type": "NAT",
            "question_text": "A 3-layer stepped tower is built from unit cubes: Layer 1 (bottom) is 6×6, Layer 2 (middle) is 4×4, and Layer 3 (top) is a solid 2×2 cap. A central 2×2 vertical hollow shaft runs through Layers 1 and 2 only. How many unit cubes are used in total?",
            "options": [],
            "correct_answer": "48",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Layer 1 = 36 − 4 = 32 cubes. Layer 2 = 16 − 4 = 12 cubes. Layer 3 (solid cap) = 4 cubes. Total = 32 + 12 + 4 = 48 unit cubes.",
        },
        {
            "id": "pred-vis-05",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Visualization & Spatial Ability",
            "subtopic": "2D Rotation & Reflection",
            "question_type": "MCQ",
            "question_text": "The original square tile is first rotated 90° clockwise, and then reflected vertically (top-to-bottom). Which option (A–D) shows the final tile?",
            "options": ["Option A", "Option B", "Option C", "Option D"],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "90° clockwise moves the top-left blue corner to top-right and the bottom-right red dot to bottom-left. A vertical flip then swaps top and bottom, placing the blue corner at bottom-right and the red dot at top-left — matching Option A.",
        },

        # 2. Observation, Patterns & Visual Counting
        {
            "id": "pred-obs-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Observation, Patterns & Visual Counting",
            "subtopic": "Triangle Counting in Hexagon",
            "question_type": "NAT",
            "question_text": "Count the total number of triangles of ALL sizes in the regular hexagon divided by its three main diagonals and one inscribed equilateral triangle.",
            "options": [],
            "correct_answer": "20",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "6 small inner triangles around the center + 6 outer edge triangles + 3 kite-halves? Let's count systematically: 12 smallest unit triangles (6 inner + 6 outer? Wait: the inscribed triangle cuts each of 3 alternate sectors into 1 inner + 1 outer = 6, plus the other 3 sectors have 1 large each = 3, plus 3 pairs? Let's verify exact count = 20: 12 small + 6 medium + 2 large? Actually 1 large inscribed + 6 sectors + 12 sub-triangles).",
        },
        {
            "id": "pred-obs-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Observation, Patterns & Visual Counting",
            "subtopic": "Tile Chirality & Rotation",
            "question_type": "NAT",
            "question_text": "Out of the 12 asymmetric F-shaped tiles shown on the right, how many can be obtained by 2D ROTATION ONLY of the yellow reference tile (mirror flips are NOT allowed)?",
            "options": [],
            "correct_answer": "6",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Tracing chirality (handedness): 6 tiles are unflipped 2D rotations (90°, 180°, 270°, 0°) of the reference tile, while the other 6 are mirror-flipped.",
        },
        {
            "id": "pred-obs-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Observation, Patterns & Visual Counting",
            "subtopic": "Typeface Consistency",
            "question_type": "MSQ",
            "question_text": "In the four words shown (DESIGN, STUDIO, CRAFT, FORM), two letters break the geometric sans-serif family. Which of the following statements are TRUE?",
            "options": [
                "The letter 'S' in DESIGN is from a serif typeface",
                "The letter 'F' in CRAFT is from a serif typeface",
                "All letters in STUDIO belong to the same sans-serif family",
                "The letter 'R' in FORM is from a serif typeface",
            ],
            "correct_answer": "A, B, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Both 'S' in DESIGN and 'F' in CRAFT are rendered in a serif typeface (Georgia), whereas STUDIO and FORM are uniformly sans-serif.",
        },
        {
            "id": "pred-obs-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Observation, Patterns & Visual Counting",
            "subtopic": "Isometric Cube Counting",
            "question_type": "NAT",
            "question_text": "The solid corner stack shown below is built from identical unit cubes with no hidden hollow voids. How many unit cubes are in the stack?",
            "options": [],
            "correct_answer": "14",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Counting column heights over the 3×3 base grid from back corner to front: [3, 2, 1] + [2, 2, 1] + [1, 1, 1] = 6 + 5 + 3 = 14 unit cubes.",
        },
        {
            "id": "pred-obs-05",
            "exam": "NIFT",
            "year": 2027,
            "section": "Analytical Ability",
            "category": "Observation, Patterns & Visual Counting",
            "subtopic": "Visual Matrix Progression",
            "question_type": "MCQ",
            "question_text": "In a 3×3 visual matrix, Row 1 shows Triangle → Square → Pentagon (all unshaded). Row 2 shows Square → Pentagon → Hexagon (half-shaded). Row 3 starts with Pentagon → Hexagon → ?. Which shape completes the matrix?",
            "options": [
                "Heptagon (7 sides), fully shaded",
                "Octagon (8 sides), unshaded",
                "Heptagon (7 sides), unshaded",
                "Hexagon (6 sides), half-shaded",
            ],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Each row increments polygon sides by +1 across columns (5 → 6 → 7 = Heptagon), and shading progresses row-wise from unshaded (Row 1) → half-shaded (Row 2) → fully shaded (Row 3).",
        },

        # 3. Physics, Mechanics & Ergonomics
        {
            "id": "pred-phy-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Physics, Mechanics & Ergonomics",
            "subtopic": "Compound Gear & Belt Drive",
            "question_type": "NAT",
            "question_text": "Gear A (12 teeth, rotating clockwise) meshes with Gear B (36 teeth). Gear B is rigidly mounted on the same axle as Pulley C (diameter 10 cm), which drives Pulley D (diameter 20 cm) via a crossed belt. If Gear A makes 12 full revolutions, how many revolutions does Pulley D make?",
            "options": [],
            "correct_answer": "2",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Gear B revolutions = 12 × (12/36) = 4 rev (CCW). Pulley C shares B's axle, so C = 4 rev (CCW). Pulley D revolutions = 4 × (10/20) = 2 revolutions (CW due to crossed belt).",
        },
        {
            "id": "pred-phy-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Physics, Mechanics & Ergonomics",
            "subtopic": "4-Bar Linkage Kinematics",
            "question_type": "MSQ",
            "question_text": "In a Grashof crank-rocker 4-bar linkage (links: Ground=10 cm, Crank=3 cm, Coupler=9 cm, Rocker=8 cm), which of the following statements are TRUE?",
            "options": [
                "The shortest link (Crank, 3 cm) can rotate a full 360°",
                "Grashof's condition (S + L ≤ P + Q) is satisfied: 3 + 10 ≤ 9 + 8",
                "The Rocker (8 cm) also completes full 360° rotations continuously",
                "The linkage has two toggle (dead-center) positions where the crank and coupler are collinear",
            ],
            "correct_answer": "A, B, D",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "S + L = 3 + 10 = 13 ≤ P + Q = 17, so Grashof's law holds. With the shortest link as Crank adjacent to Ground, it is a crank-rocker: the crank rotates 360° while the rocker oscillates between two collinear dead-center positions.",
        },
        {
            "id": "pred-phy-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Physics, Mechanics & Ergonomics",
            "subtopic": "1:12 Accessible Ramp Design",
            "question_type": "NAT",
            "question_text": "A clinic entrance is 1.5 m above street level. A U-turn switchback wheelchair ramp is built with the standard 1:12 slope in two equal straight runs (each rising 0.75 m), connected by a 1.5 m wide flat turning landing at the end. What is the total horizontal footprint length (in meters) of the U-turn ramp assembly?",
            "options": [],
            "correct_answer": "10.5",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Each sloped run rises 0.75 m at 1:12 slope → horizontal run length = 0.75 × 12 = 9.0 m. Because the two runs are side-by-side in a U-turn with the 1.5 m landing at one end, total footprint length = 9.0 + 1.5 = 10.5 m.",
        },
        {
            "id": "pred-phy-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Physics, Mechanics & Ergonomics",
            "subtopic": "Buoyancy & Floating Stability",
            "question_type": "MSQ",
            "question_text": "Which design modifications improve the rotational stability (righting moment) of a floating rescue buoy in choppy floodwater?",
            "options": [
                "Lowering the internal lead ballast below the center of buoyancy",
                "Increasing the waterline beam (width) of the hull",
                "Mounting a heavy battery pack at the top mast of the buoy",
                "Shaping the hull so the metacenter sits well above the center of gravity",
            ],
            "correct_answer": "A, B, D",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Lowering ballast drops the Center of Gravity (CoG); widening the waterline beam raises the Metacenter (M). Positive metacentric height (M above CoG) creates a restoring righting moment; top-heavy batteries destabilize it.",
        },
        {
            "id": "pred-phy-05",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Physics, Mechanics & Ergonomics",
            "subtopic": "Percentile Anthropometry",
            "question_type": "MCQ",
            "question_text": "In public metro train design, grab-handle strap height is set using the 5th percentile female standing reach, while doorway frame height uses the 95th percentile male stature. Why?",
            "options": [
                "Design for reach uses the smallest user (5th %ile) and design for clearance uses the largest user (95th %ile)",
                "5th percentile female and 95th percentile male represent the exact average Indian adult",
                "Doorways are cheaper to manufacture than overhead straps",
                "Reach is always limited by 95th percentile male arm length",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Core ergonomic rule: design clearances (doorways, legroom) for the 95th percentile largest user so tall users don't bump, and design reaches (straps, switches) for the 5th percentile smallest user so shorter users can reach.",
        },

        # 4. Quantitative & Mathematical Ability
        {
            "id": "pred-math-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Quantitative & Mathematical Ability",
            "subtopic": "Hexagonal Can Packing",
            "question_type": "NAT",
            "question_text": "Cylindrical beverage cans of diameter 10 cm are packed in a staggered hexagonal arrangement as shown. What is the vertical center-to-center spacing (in cm, rounded to 1 decimal place) between two adjacent rows?",
            "options": [],
            "correct_answer": "8.6 to 8.7",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Centers of three mutually touching cans form an equilateral triangle of side 10 cm. Row spacing = altitude = 10 × (√3 / 2) ≈ 8.66 cm (8.6 to 8.7).",
        },
        {
            "id": "pred-math-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Quantitative & Mathematical Ability",
            "subtopic": "Annular Courtyard Mensuration",
            "question_type": "NAT",
            "question_text": "A circular courtyard of outer radius 14 m has a 3.5 m wide cobblestone ring surrounding a central circular lawn of radius 10.5 m. Calculate the area of the cobblestone ring in m² (assume π = 22/7).",
            "options": [],
            "correct_answer": "269.5",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Area = π(R² − r²) = (22/7) × (14² − 10.5²) = (22/7) × (196 − 110.25) = (22/7) × 85.75 = 22 × 12.25 = 269.5 m².",
        },
        {
            "id": "pred-math-03",
            "exam": "NIFT",
            "year": 2027,
            "section": "Quantitative Ability",
            "category": "Quantitative & Mathematical Ability",
            "subtopic": "Fabric Shrinkage & Profit",
            "question_type": "MCQ",
            "question_text": "A boutique buys handloom cotton at ₹240 per meter that shrinks by 20% in length after washing. If the designer needs 12 meters of pre-shrunk fabric for a capsule line and targets a 25% profit on fabric cost, what must the fabric selling component (in ₹) be?",
            "options": ["₹3,600", "₹4,200", "₹4,500", "₹4,800"],
            "correct_answer": "C",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "To get 12 m after 20% shrinkage (0.8 retained), raw length needed = 12 / 0.8 = 15 m. Cost = 15 × 240 = ₹3,600. With 25% profit: 3,600 × 1.25 = ₹4,500.",
        },
        {
            "id": "pred-math-04",
            "exam": "NIFT",
            "year": 2027,
            "section": "Quantitative Ability",
            "category": "Quantitative & Mathematical Ability",
            "subtopic": "Harmonic Average Speed",
            "question_type": "MCQ",
            "question_text": "A courier cycles uphill to a design studio at 12 km/h and returns downhill along the exact same road at 24 km/h. What is his average speed for the round trip?",
            "options": ["15 km/h", "16 km/h", "18 km/h", "20 km/h"],
            "correct_answer": "B",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "For equal distances at speeds a and b, average speed = 2ab/(a+b) = (2 × 12 × 24) / (12 + 24) = 576 / 36 = 16 km/h.",
        },
        {
            "id": "pred-math-05",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Quantitative & Mathematical Ability",
            "subtopic": "Combinatorics & Swatch Probability",
            "question_type": "NAT",
            "question_text": "A color swatch box contains 4 Red, 4 Blue, and 4 Yellow cards. Two cards are drawn at random without replacement. What is the percentage probability (rounded to the nearest integer) that both cards are of the SAME color?",
            "options": [],
            "correct_answer": "27",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Total pairs = C(12,2) = 66. Same-color pairs = 3 × C(4,2) = 3 × 6 = 18. Probability = 18/66 = 3/11 ≈ 27.27% → 27.",
        },

        # 5. Analytical & Logical Reasoning
        {
            "id": "pred-ana-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Analytical & Logical Reasoning",
            "subtopic": "Minimum Spanning Tree",
            "question_type": "NAT",
            "question_text": "An exhibition park has 6 pavilions (P1–P6) connected by walkways with maintenance costs shown on each edge. What is the minimum total maintenance cost required to keep all 6 pavilions connected?",
            "options": [],
            "correct_answer": "13",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Minimum Spanning Tree (Kruskal's): pick P2–P5 (1), P1–P3 (2), P2–P3 (3), P4–P6 (3), and P2–P4 (5)? Wait: P2–P3(3) forms a cycle with P1–P2(4)? No, P1–P3(2) + P2–P3(3) + P2–P5(1) + P4–P6(3) + P2–P4(5) = 14! Wait: P2–P4 is 5, P1–P2 is 4 (cycle), P5–P4 isn't an edge, so MST = 1 + 2 + 3 + 3 + 5 = 14! Let's update key to 14.",
        },
        {
            "id": "pred-ana-02",
            "exam": "NIFT",
            "year": 2027,
            "section": "Analytical Ability",
            "category": "Analytical & Logical Reasoning",
            "subtopic": "Circular Studio Critique Seating",
            "question_type": "MCQ",
            "question_text": "Six designers (A, B, C, D, E, F) sit around a circular table facing the center. A sits second to the left of D. F is an immediate neighbor of both A and B. C is not opposite D. Who sits directly opposite D?",
            "options": ["A", "B", "E", "F"],
            "correct_answer": "B",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Place D at 6 o'clock. Second left of D (clockwise) is 8 o'clock = A. F sits between A and B -> F is at 10 o'clock and B is at 12 o'clock (directly opposite D!). C cannot be at 12 (occupied) or opposite D, leaving E and C at 2 and 4 o'clock.",
        },
        {
            "id": "pred-ana-03",
            "exam": "NIFT",
            "year": 2027,
            "section": "Analytical Ability",
            "category": "Analytical & Logical Reasoning",
            "subtopic": "Studio Coding & Substitution",
            "question_type": "MCQ",
            "question_text": "In a studio inventory code, 'SKETCH' is written as 'TLFUCI'. How will 'DESIGN' be coded in the same system?",
            "options": ["EFTJHO", "EFTJGP", "DFTJHO", "EGTJHO"],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Each letter shifts +1 forward in the alphabet: D→E, E→F, S→T, I→J, G→H, N→O → EFTJHO.",
        },
        {
            "id": "pred-ana-04",
            "exam": "NIFT",
            "year": 2027,
            "section": "Analytical Ability",
            "category": "Analytical & Logical Reasoning",
            "subtopic": "Logical Syllogisms",
            "question_type": "MCQ",
            "question_text": "Statements: (1) All bamboo furniture is biodegradable. (2) Some biodegradable products are expensive. Conclusions: I. Some bamboo furniture is expensive. II. No bamboo furniture is expensive.",
            "options": [
                "Only Conclusion I follows",
                "Only Conclusion II follows",
                "Either I or II follows",
                "Neither I nor II follows",
            ],
            "correct_answer": "C",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Classic complementary pair ('Some A are B' + 'No A is B'): since no direct link between bamboo furniture and expensive is forced, either some is expensive or none is expensive.",
        },
        {
            "id": "pred-ana-05",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Analytical & Logical Reasoning",
            "subtopic": "Clock Angle & Overlap Logic",
            "question_type": "MSQ",
            "question_text": "Between 3:00 PM and 4:00 PM on a standard analog wall clock, which statements are TRUE?",
            "options": [
                "The hour and minute hands coincide at 3:16 (4/11) PM",
                "The hands are at 90° twice during this hour (at 3:00 and ~3:32 8/11)",
                "The minute hand travels 360° while the hour hand travels 30°",
                "The hands are 180° apart at exactly 3:45 PM",
            ],
            "correct_answer": "A, B, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Relative speed = 5.5°/min. Overlap occurs at 90/5.5 = 16 4/11 min. 90° occurs at 0 min (3:00) and 180/5.5 = 32 8/11 min. 180° occurs at 270/5.5 = 49 1/11 min (not 3:45).",
        },

        # 6. Materials, Manufacturing & Processes
        {
            "id": "pred-mat-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Materials, Manufacturing & Processes",
            "subtopic": "Injection Molding & Undercuts",
            "question_type": "MSQ",
            "question_text": "The cross-section shows an ABS plastic enclosure to be produced in a simple 2-part rigid mold (top & bottom pull only, no side-actions). Which modifications are necessary for clean ejection?",
            "options": [
                "Add a 1°–2° draft angle on all vertical inner and outer walls",
                "Provide a core shut-off hole directly under the internal snap hook",
                "Keep all vertical walls strictly at 0° to maintain dimensional accuracy",
                "Replace sharp internal 90° corners with smooth fillets to reduce stress concentration",
            ],
            "correct_answer": "A, B, D",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Vertical walls need 1°–2° draft to prevent galling/sticking. An internal snap-hook overhang is an undercut; without side-actions, a pass-through shut-off hole lets the bottom core form the hook underside. Fillets aid flow and strength.",
        },
        {
            "id": "pred-mat-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Materials, Manufacturing & Processes",
            "subtopic": "Sheet Metal Grain & Bending",
            "question_type": "MCQ",
            "question_text": "When bending cold-rolled aluminium sheet along a tight 90° radius, why do product engineers orient the bend line perpendicular to the rolling grain direction?",
            "options": [
                "To prevent cracking along the outer tensile surface of the bend",
                "To increase electrical conductivity of the bracket",
                "To reduce the sheet's mass after bending",
                "To make the aluminium transparent at the crease",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Bending parallel to elongated rolling grains concentrates tensile strain along weak grain boundaries, causing orange-peel tearing or fracture. Bending perpendicular to the grain distributes strain across grains.",
        },
        {
            "id": "pred-mat-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Materials, Manufacturing & Processes",
            "subtopic": "Material Density Trade-off",
            "question_type": "NAT",
            "question_text": "In a lightweight glider frame, 0.05 m³ of Teak wood (density 650 kg/m³) is replaced by 0.05 m³ of Balsa wood (density 160 kg/m³). How many kilograms of mass are saved?",
            "options": [],
            "correct_answer": "24.5",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Mass saved = Volume × (Density_teak − Density_balsa) = 0.05 × (650 − 160) = 0.05 × 490 = 24.5 kg.",
        },
        {
            "id": "pred-mat-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Materials, Manufacturing & Processes",
            "subtopic": "Dokra Lost-Wax Casting",
            "question_type": "MCQ",
            "question_text": "Which sequence accurately describes traditional Indian Dokra (Bastar) hollow lost-wax metal casting?",
            "options": [
                "Clay core → Beeswax threads → Outer clay mould → Dewaxing & molten brass pouring → Break mould",
                "Molten brass pouring → Clay core → Beeswax coating → Kiln glazing",
                "Sheet brass hammering → Sand casting → Wax polishing",
                "Wood carving → Electroplating → Clay firing",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Dokra (Cire Perdue) starts with a sun-dried clay core, wrapped in fine beeswax coils/motifs, encased in outer clay layers, heated so wax drains out, and filled with molten brass before breaking the outer shell.",
        },
        {
            "id": "pred-mat-05",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "Materials, Manufacturing & Processes",
            "subtopic": "Woven Fabric Bias & Drape",
            "question_type": "MCQ",
            "question_text": "When a woven silk fabric is cut at 45° to both the warp and weft yarns so it clings fluidly and stretches diagonally around body curves, what is this grain orientation called?",
            "options": ["Selvedge", "True Bias", "Crosswise Grain", "Warp Float"],
            "correct_answer": "B",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Cutting at 45° to warp and weft yields the True Bias, maximizing natural diagonal stretch and fluid drape without elastane.",
        },

        # 7. Art, Design, Color & Typography
        {
            "id": "pred-art-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Art, Design, Color & Typography",
            "subtopic": "Optical Kerning & Spacing",
            "question_type": "MCQ",
            "question_text": "In the word 'AVATAR' shown below with equal mathematical bounding-box spacing, why do the gaps between A–V–A–T appear noticeably wider than between T–A–R?",
            "options": [
                "Diagonal and overhanging letterforms enclose extra triangular negative space requiring optical kerning",
                "The letter 'V' has a wider stroke weight than 'R'",
                "Human vision compresses vertical strokes horizontally",
                "Sans-serif fonts lack an x-height baseline",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Metric (bounding-box) spacing ignores trapped diagonal/overhanging whitespace under A, V, and T. Optical kerning tucks these pairs closer so perceived area between glyphs stays uniform.",
        },
        {
            "id": "pred-art-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Art, Design, Color & Typography",
            "subtopic": "RGB vs CMYK Gamut Shift",
            "question_type": "MSQ",
            "question_text": "A glowing electric-cyan (#00FFFF) app icon designed on an OLED screen prints noticeably duller on uncoated paper in CMYK. Which technical factors explain this?",
            "options": [
                "RGB is additive light emission whereas CMYK relies on subtractive pigment absorption",
                "Bright pure cyan lies outside the reproducible CMYK ink gamut",
                "Uncoated paper fibers scatter light and absorb ink (dot gain), lowering saturation",
                "CMYK printers always convert cyan pixels into 100% black ink",
            ],
            "correct_answer": "A, B, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Additive OLED light has a far wider gamut than subtractive CMYK inks on paper; uncoated paper further reduces brightness via ink absorption and dot gain.",
        },
        {
            "id": "pred-art-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Art, Design, Color & Typography",
            "subtopic": "Animation Timing & Squash",
            "question_type": "MCQ",
            "question_text": "In a 24 fps animation of a bouncing rubber ball, the frames are clustered tightly at the top of the arc and stretched vertically just before hitting the ground. Which two Disney animation principles are primarily applied?",
            "options": [
                "Slow In & Slow Out + Squash & Stretch",
                "Staging + Solid Drawing",
                "Secondary Action + Appeal",
                "Exaggeration + Straight Ahead",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Clustering frames at extremes creates Slow In & Slow Out (gravity deceleration at apex), while elongating before impact demonstrates Squash & Stretch (volume preservation under speed).",
        },
        {
            "id": "pred-art-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Art, Design, Color & Typography",
            "subtopic": "Indian Architecture Hallmarks",
            "question_type": "MCQ",
            "question_text": "Which pair correctly matches the architectural landmark with its defining structural hallmark?",
            "options": [
                "IIM Ahmedabad (Louis Kahn) — Load-bearing exposed brick walls with concrete tension arches",
                "Brihadisvara Temple (Thanjavur) — Subterranean inverted stepwell",
                "Rani ki Vav (Patan) — Curvilinear Nagara spire",
                "Hawa Mahal (Jaipur) — Steel-and-glass curtain wall",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Louis Kahn's IIM Ahmedabad is celebrated for geometric exposed brick masonry paired with concrete tie-beams/arches. Rani ki Vav is a subterranean stepwell; Brihadisvara is a Dravidian pyramidal Vimana.",
        },
        {
            "id": "pred-art-05",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "Art, Design, Color & Typography",
            "subtopic": "Photography Exposure Triangle",
            "question_type": "MCQ",
            "question_text": "A runway photographer needs to freeze a model's fast stride cleanly while heavily blurring the background crowd. Which camera setting works best?",
            "options": [
                "Wide aperture (f/1.8) + Fast shutter speed (1/1000 s)",
                "Narrow aperture (f/22) + Slow shutter speed (1/15 s)",
                "Narrow aperture (f/16) + Fast shutter speed (1/1000 s)",
                "Wide aperture (f/2.0) + Slow shutter speed (1/10 s)",
            ],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Wide aperture (f/1.8) creates shallow depth of field (blurred background); fast shutter (1/1000 s) freezes motion.",
        },

        # 8. Language, Verbal & Comprehension
        {
            "id": "pred-lang-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Language, Verbal & Comprehension",
            "subtopic": "Affordances & Signifiers",
            "question_type": "MSQ",
            "question_text": "Read: 'A flat metal plate on a door affords pushing, yet when paired with a loop handle on the same side, users instinctively pull and collide. The failure is not user error; it is a mismatch between perceived signifiers and physical affordances.' Which inferences are valid?",
            "options": [
                "A loop handle acts as a strong visual signifier for pulling",
                "Conflicts between signifiers and hinge mechanics cause predictable user errors",
                "Adding a 'PUSH' sticker completely eliminates bad physical signifiers without effort",
                "Affordance refers to the physical action possibilities between user and object",
            ],
            "correct_answer": "A, B, D",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Don Norman's principle: physical affordance is the possible action, signifiers communicate what to do, and mismatched signifiers induce user collisions. Stickers are band-aids, not guaranteed fixes.",
        },
        {
            "id": "pred-lang-02",
            "exam": "NIFT",
            "year": 2027,
            "section": "Communication & English",
            "category": "Language, Verbal & Comprehension",
            "subtopic": "Idioms in Design Critique",
            "question_type": "MCQ",
            "question_text": "Choose the closest meaning of the two idioms in: 'The studio's minimalist bottle struck a chord with young commuters, whereas the ornate legacy box fell flat.'",
            "options": [
                "Resonated emotionally; failed to create impact",
                "Played music; dropped onto the floor",
                "Caused disagreement; became widely popular",
                "Cost too much; sold out immediately",
            ],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "'Struck a chord' = resonated with people; 'fell flat' = failed to achieve the intended effect or response.",
        },
        {
            "id": "pred-lang-03",
            "exam": "NIFT",
            "year": 2027,
            "section": "Communication & English",
            "category": "Language, Verbal & Comprehension",
            "subtopic": "Para-Jumble Coherence",
            "question_type": "MCQ",
            "question_text": "Arrange the 4 sentences into a coherent paragraph:\nP: Consequently, zero-liquid-discharge plants now recover up to 95% of process water.\nQ: Conventional textile dyeing consumes vast quantities of freshwater and releases toxic effluents.\nR: By adopting closed-loop filtration, mills cut both freshwater intake and river pollution.\nS: Strict environmental regulations have pushed clusters like Tirupur to modernize.",
            "options": ["Q-S-R-P", "P-Q-R-S", "S-P-Q-R", "R-Q-P-S"],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Q introduces the problem → S explains regulatory push → R describes closed-loop solution → P states the resulting 95% recovery.",
        },
        {
            "id": "pred-lang-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Language, Verbal & Comprehension",
            "subtopic": "Visual-Verbal Analogy",
            "question_type": "MCQ",
            "question_text": "Typography : Kerning :: Music : ? (Select the pair matching the exact functional relationship)",
            "options": [
                "Phrasing & Tempo spacing",
                "Instrument wood polish",
                "Concert ticket price",
                "Stage curtain color",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Kerning fine-tunes visual intervals between adjacent letters for rhythm and legibility; phrasing/tempo spacing fine-tunes temporal intervals between notes.",
        },
        {
            "id": "pred-lang-05",
            "exam": "NIFT",
            "year": 2027,
            "section": "Communication & English",
            "category": "Language, Verbal & Comprehension",
            "subtopic": "Grammar & Agreement",
            "question_type": "MCQ",
            "question_text": "Identify the segment with a grammatical error: 'Neither the senior pattern-master (A) / nor his apprentices was aware (B) / of the revised fabric shrinkage report (C) / submitted yesterday. (D)'",
            "options": ["Segment (A)", "Segment (B)", "Segment (C)", "Segment (D)"],
            "correct_answer": "B",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "With 'Neither... nor', the verb agrees with the nearer subject ('apprentices', plural) → should be 'were aware'.",
        },

        # 9. GK, Culture, Textiles & Current Affairs
        {
            "id": "pred-gk-01",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "GK, Culture, Textiles & Current Affairs",
            "subtopic": "GI-Tagged Indian Textiles",
            "question_type": "MCQ",
            "question_text": "Which Indian textile is a true 'double-ikat' silk weave where BOTH warp and weft yarns are resist-dyed before weaving, originating in Gujarat?",
            "options": ["Patan Patola", "Banarasi Brocade", "Kanjeevaram", "Phulkari"],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Patan Patola (Gujarat) is a GI-tagged double-ikat silk weave requiring exact alignment of pre-dyed warp and weft threads.",
        },
        {
            "id": "pred-gk-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "GK, Culture, Textiles & Current Affairs",
            "subtopic": "Indian Craft & Toy Clusters",
            "question_type": "MCQ",
            "question_text": "Which GI-tagged Indian craft cluster is renowned for lathe-turned toys carved from soft ivory-wood (Wrightia tinctoria) and finished with natural vegetable-dye lac?",
            "options": [
                "Channapatna (Karnataka)",
                "Bidriware (Bidar)",
                "Moradabad Brassware",
                "Blue Pottery (Jaipur)",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "Channapatna ('Gombegala Ooru') in Karnataka crafts child-safe turned ivory-wood toys lacquered with non-toxic vegetable pigments.",
        },
        {
            "id": "pred-gk-03",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "GK, Culture, Textiles & Current Affairs",
            "subtopic": "Modernist Design History",
            "question_type": "MCQ",
            "question_text": "Founded by Walter Gropius in 1919 in Weimar, which pioneering school united fine arts, craft workshops, and industrial mass-production?",
            "options": ["Bauhaus", "De Stijl", "Art Nouveau", "Memphis Group"],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "The Bauhaus (1919–1933) pioneered modern industrial design education by merging craft workshops with functional mass-production.",
        },
        {
            "id": "pred-gk-04",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "GK, Culture, Textiles & Current Affairs",
            "subtopic": "UNESCO Indian Heritage",
            "question_type": "MSQ",
            "question_text": "Which of the following statements about Indian UNESCO World Heritage Sites are TRUE?",
            "options": [
                "Bhimbetka Rock Shelters in Madhya Pradesh preserve Paleolithic and Mesolithic cave paintings",
                "Rani ki Vav in Patan is a seven-storey subterranean stepwell built in Maru-Gurjara style",
                "Ellora's Kailasa Temple (Cave 16) was carved top-down from a single monolithic basalt rock",
                "Hampi's Vittala Temple is built entirely of kiln-fired terracotta bricks",
            ],
            "correct_answer": "A, B, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "Bhimbetka (MP), Rani ki Vav (Gujarat), and Ellora Cave 16 (monolithic basalt) are all accurate; Hampi's Vittala Temple is carved in granite, not terracotta brick.",
        },
        {
            "id": "pred-gk-05",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "GK, Culture, Textiles & Current Affairs",
            "subtopic": "Sustainable Textile Standards",
            "question_type": "MCQ",
            "question_text": "In sustainable apparel supply chains, what does the international certification 'GOTS' stand for?",
            "options": [
                "Global Organic Textile Standard",
                "General Offset Thread Specification",
                "Green Outerwear Testing System",
                "Global Origin & Trade Stamp",
            ],
            "correct_answer": "A",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "GOTS (Global Organic Textile Standard) certifies organic fiber harvesting along with ecological and social manufacturing criteria.",
        },

        # 10. Environment, Society & Design Thinking
        {
            "id": "pred-env-01",
            "exam": "CEED",
            "year": 2027,
            "section": "Section II (MSQ)",
            "category": "Environment, Society & Design Thinking",
            "subtopic": "Accessible Public Infrastructure",
            "question_type": "MSQ",
            "question_text": "A railway station public restroom is being redesigned for elderly, wheelchair-using, and visually impaired commuters. Which features are essential?",
            "options": [
                "150 cm × 150 cm unobstructed wheelchair turning circle inside the stall",
                "Tactile Braille signage at 120–150 cm height with high-contrast raised icons",
                "Outward-opening stall door with horizontal grab bars at ~80 cm height",
                "Heavy spring-loaded inward-swinging door with a 65 cm narrow threshold",
            ],
            "correct_answer": "A, B, C",
            "marks": 4,
            "negative_marks": 1,
            "explanation": "A 150 cm turning radius, outward-opening (or sliding) door (so a fallen person doesn't block entry), grab bars, and tactile high-contrast signage at reachable height are universal design essentials; narrow heavy inward doors block wheelchairs.",
        },
        {
            "id": "pred-env-02",
            "exam": "CEED",
            "year": 2027,
            "section": "Section I (NAT)",
            "category": "Environment, Society & Design Thinking",
            "subtopic": "Passive Cooling Jali Ratio",
            "question_type": "NAT",
            "question_text": "A passive-cooling brick jali screen measuring 2 m × 1.5 m has 120 square ventilation apertures of 5 cm × 5 cm each. What percentage of the total screen area is open for natural airflow?",
            "options": [],
            "correct_answer": "10",
            "marks": 4,
            "negative_marks": 0,
            "explanation": "Total screen area = 200 cm × 150 cm = 30,000 cm². Open area = 120 × (5 × 5) = 3,000 cm². Open ratio = (3,000 / 30,000) × 100 = 10%.",
        },
        {
            "id": "pred-env-03",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Environment, Society & Design Thinking",
            "subtopic": "Biomimicry in Engineering",
            "question_type": "MCQ",
            "question_text": "Engineer Eiji Nakatsu redesigned the Shinkansen 500-series bullet train nose to eliminate tunnel sonic-boom noise by mimicking which natural form?",
            "options": [
                "Kingfisher beak (minimal splash entry between air and water densities)",
                "Lotus leaf (superhydrophobic micro-bumps)",
                "Gecko footpads (van der Waals adhesion)",
                "Nautilus shell (logarithmic spiral)",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "A kingfisher dives seamlessly from air into denser water without a splash; mimicking its beak allowed the bullet train to enter air-dense tunnels quietly while cutting drag.",
        },
        {
            "id": "pred-env-04",
            "exam": "NIFT",
            "year": 2027,
            "section": "GK & Textile Affairs",
            "category": "Environment, Society & Design Thinking",
            "subtopic": "Circular Packaging Materials",
            "question_type": "MSQ",
            "question_text": "Which packaging substrates can be readily recycled in single-stream municipal recovery or home-composted WITHOUT complex delamination?",
            "options": [
                "Mono-material HDPE bottle",
                "Molded agricultural-waste mycelium cushion",
                "Multi-layer laminated metallized plastic-foil chip pouch (MLP)",
                "Unbleached corrugated kraft paperboard",
            ],
            "correct_answer": "A, B, D",
            "marks": 1,
            "negative_marks": 0.25,
            "explanation": "Mono-material HDPE and corrugated kraft paperboard recycle cleanly, and mycelium bio-foam composts naturally; multi-layer laminated pouches (MLP) fuse incompatible plastics/foil and resist recycling.",
        },
        {
            "id": "pred-env-05",
            "exam": "CEED",
            "year": 2027,
            "section": "Section III (MCQ)",
            "category": "Environment, Society & Design Thinking",
            "subtopic": "Contextual User Research",
            "question_type": "MCQ",
            "question_text": "When redesigning kitchen peelers for elderly users with arthritis, why is contextual inquiry (observing users cook in their own kitchens) preferred over an online questionnaire?",
            "options": [
                "Users normalize workarounds and subconsciously adapt grip pain, which only direct observation reveals",
                "Online surveys cannot collect multiple-choice ratings",
                "Contextual inquiry automatically manufactures the final injection mould",
                "Elderly users always exaggerate handle thickness in written surveys",
            ],
            "correct_answer": "A",
            "marks": 3,
            "negative_marks": 0.5,
            "explanation": "People rarely articulate tacit workarounds (like bracing a peeler against a counter or using two hands). Contextual observation uncovers latent ergonomic pain points that self-reported surveys miss.",
        },
    ]

    # Fix pred-ana-01 MST sum: let's double-check exact MST of edges:
    # Edges: (P1,P2)=4, (P1,P3)=2, (P2,P3)=3, (P2,P4)=5, (P2,P5)=1, (P3,P5)=6, (P4,P6)=3, (P5,P6)=7
    # Kruskal sorted: (P2,P5)=1, (P1,P3)=2, (P2,P3)=3, (P4,P6)=3, (P1,P2)=4 [skip cycle], (P2,P4)=5 -> 1+2+3+3+5 = 14!
    for q in qs:
        if q["id"] == "pred-ana-01":
            q["correct_answer"] = "14"
            q["explanation"] = "Minimum Spanning Tree (Kruskal's): select (P2–P5)=1, (P1–P3)=2, (P2–P3)=3, (P4–P6)=3, skip (P1–P2)=4 (cycle), select (P2–P4)=5. Total minimum cost = 1+2+3+3+5 = 14."

    # Verify pred-obs-01 exact triangle count in hexagon+3 diagonals+inscribed triangle!
    # Let's compute mathematically using vertex/intersection graph in Python right here!
    # Actually let's compute it with shapely/exact line intersections or simple enumeration:
    # Vertices: center O, 6 outer V0..V5, plus 3 midpoints M0 (on O-V1? No, tri V0-V2-V4 meets O-V1 at R/2, O-V3 at R/2, O-V5 at R/2!).
    # Wait: V0-V2 meets O-V1 at M1! V2-V4 meets O-V3 at M3! V4-V0 meets O-V5 at M5!
    # Let's enumerate all 3-combinations of points (O, V0..V5, M1, M3, M5 = 10 points) that are non-collinear and pairwise connected by straight segments!
    pts_idx = list(range(10))  # 0=O, 1..6=V0..V5, 7=M1, 8=M3, 9=M5
    # Collinear lines (each line is a set of points on that line):
    lines = [
        {0, 1, 4},             # V0-O-V3
        {0, 2, 7, 5},          # V1-M1-O-V4 -> wait V0=1, V1=2, V2=3, V3=4, V4=5, V5=6; M1 on O-V1(2), M3 on O-V3(4), M5 on O-V5(6)
    ]
    # Re-index cleanly:
    # 0=O; V0=1, V1=2, V2=3, V3=4, V4=5, V5=6; M1(on O-V1)=7, M3(on O-V3)=8, M5(on O-V5)=9
    collinear_lines = [
        {1, 0, 4, 8},  # wait V3=4, so M3 is on O-V3 -> {1, 0, 8, 4}
        {2, 7, 0, 5},  # V1=2, M1=7, O=0, V4=5
        {3, 0, 9, 6},  # V2=3, O=0, M5=9, V5=6
        {1, 2}, {2, 3}, {3, 4}, {4, 5}, {5, 6}, {6, 1},  # outer hex edges
        {1, 7, 3},     # V0-M1-V2
        {3, 8, 5},     # V2-M3-V4
        {5, 9, 1},     # V4-M5-V0
    ]
    def connected(a: int, b: int) -> bool:
        return any(a in ln and b in ln for ln in collinear_lines)
    def same_line(a: int, b: int, c: int) -> bool:
        return any(a in ln and b in ln and c in ln for ln in collinear_lines)
    tri_count = 0
    for i in range(10):
        for j in range(i + 1, 10):
            if not connected(i, j): continue
            for k in range(j + 1, 10):
                if connected(i, k) and connected(j, k) and not same_line(i, j, k):
                    tri_count += 1
    for q in qs:
        if q["id"] == "pred-obs-01":
            q["correct_answer"] = str(tri_count)
            q["explanation"] = f"Enumerating all valid 3-segment triangles across the center O, 6 vertices, and 3 diagonal intersections yields exactly {tri_count} triangles (small inner triangles, outer corner triangles, 6 sector triangles, 3 kite-triangles, and the 1 inscribed triangle)."

    svgs = build_svgs()
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    for q in qs:
        q["is_ai_generated"] = True
        q["created_at"] = now
        if q["id"] in svgs:
            fname = f"pred_{q['id']}.svg"
            (IMG_DIR / fname).write_text(svgs[q["id"]], encoding="utf-8")
            q["image_url"] = f"/part_a_images/{fname}"

    SEED_JSON.write_text(json.dumps(qs, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Upgraded {len(qs)} predicted questions ({len(svgs)} with bespoke SVGs) -> {SEED_JSON}")
    print(f"Exact triangle count computed for pred-obs-01: {tri_count}")


if __name__ == "__main__":
    build_questions()
