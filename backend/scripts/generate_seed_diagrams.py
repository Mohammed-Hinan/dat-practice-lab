"""Generates mathematically exact, clean CEED/NIFT-style SVG diagrams for all visual
predicted questions in backend/data/part_a_generated_seed.json and saves them to
frontend/public/part_a_images/seed_<id>.svg.
"""

from __future__ import annotations

import json
import math
import pathlib
from typing import Dict

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SEED_JSON = REPO_ROOT / "backend" / "data" / "part_a_generated_seed.json"
IMG_DIR = REPO_ROOT / "frontend" / "public" / "part_a_images"


def svg_wrap(body: str, w: int = 620, h: int = 300) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
        f'width="{w}" height="{h}" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif">\n'
        f"{body}\n</svg>\n"
    )


def iso_cube_grid(n: int, side_label: str, fill_top: str = "#fca5a5", fill_left: str = "#ef4444", fill_right: str = "#dc2626") -> str:
    """Draws an isometric n x n x n cube with grid subdivisions."""
    cx, cy = 310, 120
    size = 92
    dx = size * math.cos(math.radians(30))
    dy = size * math.sin(math.radians(30))

    def pt(u: float, v: float, w: float):
        # u along top-right, v along top-left, w downward
        x = cx + (u - v) * dx
        y = cy + (u + v) * dy + w * size - size * 0.5
        return x, y

    lines = []
    # 3 visible faces
    # Top face: w=0, u in [0,1], v in [0,1]
    p00, p10, p11, p01 = pt(0, 0, 0), pt(1, 0, 0), pt(1, 1, 0), pt(0, 1, 0)
    lines.append(f'<polygon points="{p00[0]:.1f},{p00[1]:.1f} {p10[0]:.1f},{p10[1]:.1f} {p11[0]:.1f},{p11[1]:.1f} {p01[0]:.1f},{p01[1]:.1f}" fill="{fill_top}" stroke="#1f2937" stroke-width="1.6"/>')
    # Left face: v=1, u in [0,1], w in [0,1]
    q00, q10, q11, q01 = pt(0, 1, 0), pt(1, 1, 0), pt(1, 1, 1), pt(0, 1, 1)
    lines.append(f'<polygon points="{q00[0]:.1f},{q00[1]:.1f} {q10[0]:.1f},{q10[1]:.1f} {q11[0]:.1f},{q11[1]:.1f} {q01[0]:.1f},{q01[1]:.1f}" fill="{fill_left}" stroke="#1f2937" stroke-width="1.6"/>')
    # Right face: u=1, v in [0,1], w in [0,1]
    r00, r10, r11, r01 = pt(1, 1, 0), pt(1, 0, 0), pt(1, 0, 1), pt(1, 1, 1)
    lines.append(f'<polygon points="{r00[0]:.1f},{r00[1]:.1f} {r10[0]:.1f},{r10[1]:.1f} {r11[0]:.1f},{r11[1]:.1f} {r01[0]:.1f},{r01[1]:.1f}" fill="{fill_right}" stroke="#1f2937" stroke-width="1.6"/>')

    # Grid lines
    for i in range(1, n):
        t = i / n
        # Top
        a, b = pt(t, 0, 0), pt(t, 1, 0)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')
        a, b = pt(0, t, 0), pt(1, t, 0)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')
        # Left
        a, b = pt(t, 1, 0), pt(t, 1, 1)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')
        a, b = pt(0, 1, t), pt(1, 1, t)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')
        # Right
        a, b = pt(1, t, 0), pt(1, t, 1)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')
        a, b = pt(1, 0, t), pt(1, 1, t)
        lines.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#7f1d1d" stroke-width="0.7" opacity="0.65"/>')

    # Dimension labels
    lines.append(f'<text x="195" y="245" font-size="13" font-weight="bold" fill="#111827">{side_label}</text>')
    lines.append(f'<text x="415" y="245" font-size="13" font-weight="bold" fill="#111827">{side_label}</text>')
    lines.append(f'<text x="425" y="150" font-size="13" font-weight="bold" fill="#111827">{side_label}</text>')
    lines.append(f'<text x="310" y="284" text-anchor="middle" font-size="12" fill="#4b5563">Painted red on all 6 outer faces • Cut into {n}×{n}×{n} = {n**3} unit cubes</text>')
    return svg_wrap("\n".join(lines), 620, 300)


def build_diagrams() -> Dict[str, str]:
    out: Dict[str, str] = {}

    # 01: 10x10x10 red cube
    out["parta-seed-aa8b53eefc"] = iso_cube_grid(10, "10 cm")

    # 02: Square sheet folded twice along diagonals + circular hole at center
    out["parta-seed-d0f22a728b"] = svg_wrap(
        """
        <rect x="40" y="55" width="120" height="120" fill="#22c55e" fill-opacity="0.75" stroke="#14532d" stroke-width="2"/>
        <line x1="40" y1="55" x2="160" y2="175" stroke="#ffffff" stroke-width="2" stroke-dasharray="5,4"/>
        <text x="100" y="200" text-anchor="middle" font-size="12" fill="#374151">Step 1: Diagonal Fold</text>
        <path d="M175,115 L205,115" stroke="#374151" stroke-width="2" marker-end="url(#arr)"/>
        <polygon points="225,175 345,175 225,55" fill="#22c55e" fill-opacity="0.8" stroke="#14532d" stroke-width="2"/>
        <line x1="225" y1="175" x2="285" y2="115" stroke="#ffffff" stroke-width="2" stroke-dasharray="5,4"/>
        <text x="280" y="200" text-anchor="middle" font-size="12" fill="#374151">Step 2: Second Fold</text>
        <path d="M360,115 L390,115" stroke="#374151" stroke-width="2"/>
        <polygon points="415,175 535,175 475,115" fill="#16a34a" fill-opacity="0.85" stroke="#14532d" stroke-width="2"/>
        <circle cx="475" cy="153" r="10" fill="#ffffff" stroke="#111827" stroke-width="1.8" stroke-dasharray="3,2"/>
        <text x="475" y="200" text-anchor="middle" font-size="12" fill="#374151">Step 3: Center Punch</text>
        <text x="310" y="245" text-anchor="middle" font-size="12" fill="#4b5563">Unfold completely — which hole pattern appears?</text>
        """,
        620, 270,
    )

    # 03: Cylinder sliced by oblique plane
    out["parta-seed-c1f46580af"] = svg_wrap(
        """
        <ellipse cx="260" cy="65" rx="75" ry="22" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <path d="M185,65 L185,215 A75,22 0 0,0 335,215 L335,65" fill="#eff6ff" stroke="#1e3a5f" stroke-width="2"/>
        <ellipse cx="260" cy="215" rx="75" ry="22" fill="#bfdbfe" fill-opacity="0.5" stroke="#1e3a5f" stroke-width="1.5" stroke-dasharray="4,3"/>
        <polygon points="150,155 370,105 370,185 150,235" fill="#f59e0b" fill-opacity="0.22" stroke="#b45309" stroke-width="1.8" stroke-dasharray="5,3"/>
        <ellipse cx="260" cy="148" rx="77" ry="24" transform="rotate(-13 260 148)" fill="#f59e0b" fill-opacity="0.35" stroke="#b45309" stroke-width="2"/>
        <text x="360" y="140" font-size="12" font-weight="bold" fill="#1e3a5f">h = 10 cm</text>
        <text x="260" y="40" text-anchor="middle" font-size="12" font-weight="bold" fill="#1e3a5f">r = 5 cm</text>
        <text x="410" y="195" font-size="12" fill="#b45309" font-weight="bold">Cutting Plane</text>
        """,
        620, 270,
    )

    # 04: Rectangular block 8x6x4 inside wooden cube
    out["parta-seed-47f8f0047e"] = svg_wrap(
        """
        <rect x="210" y="40" width="170" height="170" fill="#fef3c7" fill-opacity="0.55" stroke="#78350f" stroke-width="2" stroke-dasharray="6,4"/>
        <polygon points="380,40 420,18 420,188 380,210" fill="#fde68a" fill-opacity="0.45" stroke="#78350f" stroke-width="1.5" stroke-dasharray="6,4"/>
        <polygon points="210,40 250,18 420,18 380,40" fill="#fef3c7" fill-opacity="0.45" stroke="#78350f" stroke-width="1.5" stroke-dasharray="6,4"/>
        <rect x="210" y="115" width="170" height="95" fill="#d97706" fill-opacity="0.35" stroke="#1f2937" stroke-width="2"/>
        <polygon points="210,115 242,96 412,96 380,115" fill="#f59e0b" fill-opacity="0.45" stroke="#1f2937" stroke-width="2"/>
        <polygon points="380,115 412,96 412,191 380,210" fill="#b45309" fill-opacity="0.4" stroke="#1f2937" stroke-width="2"/>
        <text x="295" y="232" text-anchor="middle" font-size="13" font-weight="bold" fill="#111827">8 cm</text>
        <text x="435" y="155" font-size="13" font-weight="bold" fill="#111827">4 cm</text>
        <text x="415" y="90" font-size="13" font-weight="bold" fill="#111827">6 cm</text>
        <text x="155" y="125" font-size="12" font-weight="bold" fill="#78350f">Cube: s × s × s</text>
        """,
        620, 260,
    )

    # 05: Transparent square pyramid + Top View
    out["parta-seed-9449527363"] = svg_wrap(
        """
        <polygon points="150,210 290,210 340,165 200,165" fill="#e0f2fe" fill-opacity="0.5" stroke="#0369a1" stroke-width="2"/>
        <line x1="245" y1="65" x2="150" y2="210" stroke="#0369a1" stroke-width="2"/>
        <line x1="245" y1="65" x2="290" y2="210" stroke="#0369a1" stroke-width="2"/>
        <line x1="245" y1="65" x2="340" y2="165" stroke="#0369a1" stroke-width="2"/>
        <line x1="245" y1="65" x2="200" y2="165" stroke="#0369a1" stroke-width="1.6" stroke-dasharray="5,4"/>
        <path d="M245,25 L245,52" stroke="#111827" stroke-width="2"/>
        <text x="245" y="20" text-anchor="middle" font-size="12" font-weight="bold" fill="#111827">Top View ↓</text>
        <text x="245" y="245" text-anchor="middle" font-size="12" fill="#4b5563">Transparent Glass Pyramid (Square Base)</text>
        <text x="455" y="135" text-anchor="middle" font-size="13" font-weight="bold" fill="#1e3a5f">Top View + Side View = ?</text>
        """,
        620, 265,
    )

    # 06: 8x8 Chessboard
    cells = []
    start_x, start_y, cs = 190, 22, 27
    for r in range(8):
        for c in range(8):
            fill = "#1f2937" if (r + c) % 2 == 1 else "#ffffff"
            cells.append(f'<rect x="{start_x + c*cs}" y="{start_y + r*cs}" width="{cs}" height="{cs}" fill="{fill}" stroke="#374151" stroke-width="0.8"/>')
    cells.append(f'<rect x="{start_x}" y="{start_y}" width="{8*cs}" height="{8*cs}" fill="none" stroke="#111827" stroke-width="2"/>')
    cells.append('<text x="300" y="262" text-anchor="middle" font-size="12" font-weight="bold" fill="#111827">8 × 8 Grid (Count squares of ALL sizes: 1×1 to 8×8)</text>')
    out["parta-seed-983f66e53e"] = svg_wrap("\n".join(cells), 620, 280)

    # 07: 4x4x4 red cube
    out["parta-seed-e8fb6c440f"] = iso_cube_grid(4, "4 cm")

    # 08: Regular Pentagon + Inscribed Pentagram
    cx, cy, R = 310, 145, 108
    pts = [(cx + R * math.cos(math.radians(-90 + i * 72)), cy + R * math.sin(math.radians(-90 + i * 72))) for i in range(5)]
    poly_str = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    diags = []
    for i in range(5):
        a, b = pts[i], pts[(i + 2) % 5]
        diags.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#1e3a5f" stroke-width="2"/>')
    out["parta-seed-b52a9a4e14"] = svg_wrap(
        f'<polygon points="{poly_str}" fill="#f8fafc" stroke="#111827" stroke-width="2.2"/>\n'
        + "\n".join(diags)
        + '\n<text x="310" y="275" text-anchor="middle" font-size="12" fill="#4b5563">Regular Pentagon with all internal diagonals (Pentagram)</text>',
        620, 290,
    )

    # 09: Tessellation candidates
    out["parta-seed-688c1179ad"] = svg_wrap(
        """
        <polygon points="85,155 155,155 120,95" fill="#dbeafe" stroke="#1e3a5f" stroke-width="2"/>
        <text x="120" y="185" text-anchor="middle" font-size="12" font-weight="bold">Equilateral Δ</text>
        <rect x="200" y="95" width="60" height="60" fill="#dcfce7" stroke="#166534" stroke-width="2"/>
        <text x="230" y="185" text-anchor="middle" font-size="12" font-weight="bold">Square</text>
        <polygon points="345,92 378,116 365,155 325,155 312,116" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
        <text x="345" y="185" text-anchor="middle" font-size="12" font-weight="bold">Pentagon</text>
        <polygon points="465,92 496,110 496,144 465,162 434,144 434,110" fill="#fce7f3" stroke="#9d174d" stroke-width="2"/>
        <text x="465" y="185" text-anchor="middle" font-size="12" font-weight="bold">Hexagon</text>
        """,
        620, 230,
    )

    # 10: Wireframe Tetrahedron
    out["parta-seed-4047b3b88c"] = svg_wrap(
        """
        <polygon points="310,45 190,210 385,225" fill="none" stroke="#111827" stroke-width="2.4"/>
        <line x1="310" y1="45" x2="430" y2="175" stroke="#111827" stroke-width="2.4"/>
        <line x1="385" y1="225" x2="430" y2="175" stroke="#111827" stroke-width="2.4"/>
        <line x1="190" y1="210" x2="430" y2="175" stroke="#6b7280" stroke-width="2" stroke-dasharray="6,4"/>
        <circle cx="310" cy="45" r="4.5" fill="#1e3a5f"/>
        <circle cx="190" cy="210" r="4.5" fill="#1e3a5f"/>
        <circle cx="385" cy="225" r="4.5" fill="#1e3a5f"/>
        <circle cx="430" cy="175" r="4.5" fill="#1e3a5f"/>
        <text x="310" y="258" text-anchor="middle" font-size="12" fill="#4b5563">Wireframe Triangular Pyramid (Tetrahedron)</text>
        """,
        620, 275,
    )

    # 11: Compass & Walking Path
    out["parta-seed-ab78558a05"] = svg_wrap(
        """
        <circle cx="95" cy="80" r="32" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
        <text x="95" y="42" text-anchor="middle" font-size="11" font-weight="bold">N</text>
        <text x="95" y="124" text-anchor="middle" font-size="11" font-weight="bold">S</text>
        <text x="54" y="84" text-anchor="middle" font-size="11" font-weight="bold">W</text>
        <text x="136" y="84" text-anchor="middle" font-size="11" font-weight="bold">E</text>
        <line x1="95" y1="54" x2="95" y2="106" stroke="#64748b" stroke-width="1.2"/>
        <line x1="69" y1="80" x2="121" y2="80" stroke="#64748b" stroke-width="1.2"/>
        <polyline points="280,210 280,105 360,105 315,150" fill="none" stroke="#1e3a5f" stroke-width="2.5"/>
        <circle cx="280" cy="210" r="5" fill="#16a34a"/>
        <text x="258" y="215" font-size="11" font-weight="bold" fill="#16a34a">Start</text>
        <text x="250" y="160" font-size="11" font-weight="bold">15m</text>
        <text x="320" y="96" font-size="11" font-weight="bold">10m</text>
        <text x="368" y="138" font-size="11" font-weight="bold" fill="#b45309">135° CW → 14m</text>
        """,
        620, 245,
    )

    # 12: Regular Hexagon Exhibition Hall with 6 vertex pillars
    cx, cy, R = 310, 140, 95
    hpts = [(cx + R * math.cos(math.radians(i * 60)), cy + R * math.sin(math.radians(i * 60))) for i in range(6)]
    hstr = " ".join(f"{x:.1f},{y:.1f}" for x, y in hpts)
    pillars = "\n".join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="7" fill="#1e3a5f" stroke="#ffffff" stroke-width="1.5"/>' for x, y in hpts)
    out["parta-seed-f2dab0e05f"] = svg_wrap(
        f'<polygon points="{hstr}" fill="#f1f5f9" stroke="#1e3a5f" stroke-width="2.5"/>\n{pillars}\n'
        '<text x="310" y="265" text-anchor="middle" font-size="12" fill="#4b5563">Regular Hexagon Exhibition Hall • 6 Vertex Pillars</text>',
        620, 280,
    )

    # 20: Sheet metal blank 100mm -> cup 50mm
    out["parta-seed-6091f4059e"] = svg_wrap(
        """
        <circle cx="165" cy="135" r="72" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
        <line x1="93" y1="135" x2="237" y2="135" stroke="#1e3a5f" stroke-width="1.5" stroke-dasharray="4,3"/>
        <text x="165" y="128" text-anchor="middle" font-size="12" font-weight="bold">Ø 100 mm Blank</text>
        <text x="295" y="140" font-size="22" font-weight="bold" fill="#1e3a5f">→</text>
        <path d="M385,75 L385,185 A55,14 0 0,0 495,185 L495,75" fill="#e2e8f0" stroke="#334155" stroke-width="2"/>
        <ellipse cx="440" cy="75" rx="55" ry="14" fill="#f8fafc" stroke="#334155" stroke-width="2"/>
        <text x="440" y="102" text-anchor="middle" font-size="12" font-weight="bold">Ø 50 mm</text>
        <text x="520" y="140" font-size="12" font-weight="bold" fill="#b45309">h = ? mm</text>
        """,
        620, 250,
    )

    # 21: RYB 12-Color Wheel
    colors = ["#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6", "#6366f1", "#a855f7", "#ec4899"]
    cx, cy, R1, R2 = 310, 140, 48, 102
    segs = []
    for i, col in enumerate(colors):
        a0 = math.radians(-90 + i * 30 - 15)
        a1 = math.radians(-90 + i * 30 + 15)
        x1, y1 = cx + R1 * math.cos(a0), cy + R1 * math.sin(a0)
        x2, y2 = cx + R2 * math.cos(a0), cy + R2 * math.sin(a0)
        x3, y3 = cx + R2 * math.cos(a1), cy + R2 * math.sin(a1)
        x4, y4 = cx + R1 * math.cos(a1), cy + R1 * math.sin(a1)
        segs.append(f'<path d="M{x1:.1f},{y1:.1f} L{x2:.1f},{y2:.1f} A{R2},{R2} 0 0,1 {x3:.1f},{y3:.1f} L{x4:.1f},{y4:.1f} A{R1},{R1} 0 0,0 {x1:.1f},{y1:.1f} Z" fill="{col}" stroke="#ffffff" stroke-width="1.5"/>')
    # Triangle pointer showing base + two adjacent to complement
    segs.append(f'<polygon points="{cx},{cy-R1+5} {cx-28},{cy+R1-10} {cx+28},{cy+R1-10}" fill="none" stroke="#111827" stroke-width="2" stroke-dasharray="3,2"/>')
    segs.append('<text x="310" y="270" text-anchor="middle" font-size="12" fill="#4b5563">Base hue + two hues adjacent to its complement</text>')
    out["parta-seed-9e0ef1571f"] = svg_wrap("\n".join(segs), 620, 285)

    # 22: Typography Anatomy
    out["parta-seed-39b0019fb2"] = svg_wrap(
        """
        <line x1="70" y1="80" x2="550" y2="80" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5,4"/>
        <line x1="70" y1="190" x2="550" y2="190" stroke="#94a3b8" stroke-width="1.2"/>
        <text x="545" y="75" text-anchor="end" font-size="11" fill="#64748b">Cap Height</text>
        <text x="545" y="205" text-anchor="end" font-size="11" fill="#64748b">Baseline</text>
        <text x="275" y="190" text-anchor="middle" font-size="150" font-family="Georgia,serif" fill="#1e293b">T</text>
        <circle cx="275" cy="190" r="18" fill="none" stroke="#dc2626" stroke-width="2.2"/>
        <line x1="292" y1="196" x2="365" y2="232" stroke="#dc2626" stroke-width="1.8"/>
        <text x="372" y="238" font-size="13" font-weight="bold" fill="#dc2626">? (Decorative stroke)</text>
        """,
        620, 260,
    )

    # 24: Gestalt Principles
    out["parta-seed-cc7280413f"] = svg_wrap(
        """
        <g fill="#1e3a5f">
          <circle cx="75" cy="85" r="7"/><circle cx="95" cy="85" r="7"/><circle cx="75" cy="105" r="7"/><circle cx="95" cy="105" r="7"/>
          <circle cx="145" cy="85" r="7"/><circle cx="165" cy="85" r="7"/><circle cx="145" cy="105" r="7"/><circle cx="165" cy="105" r="7"/>
        </g>
        <text x="120" y="150" text-anchor="middle" font-size="12" font-weight="bold">Grouping A</text>
        <g>
          <circle cx="275" cy="85" r="7" fill="#1e3a5f"/><rect x="292" y="78" width="14" height="14" fill="#f59e0b"/>
          <circle cx="325" cy="85" r="7" fill="#1e3a5f"/><rect x="342" y="78" width="14" height="14" fill="#f59e0b"/>
        </g>
        <text x="315" y="150" text-anchor="middle" font-size="12" font-weight="bold">Grouping B</text>
        <path d="M470,70 A35,35 0 1,1 445,120" fill="none" stroke="#1e3a5f" stroke-width="5" stroke-dasharray="14,10"/>
        <text x="480" y="150" text-anchor="middle" font-size="12" font-weight="bold">Grouping C</text>
        """,
        620, 190,
    )

    # 25: 10" x 5" Poster at 300 PPI
    out["parta-seed-cd218dbbf5"] = svg_wrap(
        """
        <rect x="140" y="50" width="340" height="170" fill="#f8fafc" stroke="#1e3a5f" stroke-width="2.5"/>
        <line x1="140" y1="50" x2="480" y2="220" stroke="#cbd5e1" stroke-width="1"/>
        <line x1="480" y1="50" x2="140" y2="220" stroke="#cbd5e1" stroke-width="1"/>
        <text x="310" y="38" text-anchor="middle" font-size="13" font-weight="bold" fill="#1e3a5f">10 inches</text>
        <text x="505" y="140" font-size="13" font-weight="bold" fill="#1e3a5f">5 inches</text>
        <text x="310" y="140" text-anchor="middle" font-size="14" font-weight="bold" fill="#111827">300 PPI</text>
        <text x="310" y="252" text-anchor="middle" font-size="12" fill="#4b5563">Total Pixels = ?</text>
        """,
        620, 270,
    )

    # 31: Pipes & Tank
    out["parta-seed-4b6868a95e"] = svg_wrap(
        """
        <rect x="210" y="75" width="200" height="145" fill="#e0f2fe" stroke="#1e3a5f" stroke-width="2.5"/>
        <path d="M120,65 L230,65 L230,85" fill="none" stroke="#16a34a" stroke-width="6"/>
        <text x="145" y="50" font-size="12" font-weight="bold" fill="#16a34a">Pipe A (Fill: 12 hr) →</text>
        <path d="M410,200 L495,200" fill="none" stroke="#dc2626" stroke-width="6"/>
        <text x="455" y="185" font-size="12" font-weight="bold" fill="#dc2626">→ Pipe B (Empty: 18 hr)</text>
        <text x="310" y="155" text-anchor="middle" font-size="13" font-weight="bold" fill="#1e3a5f">Tank</text>
        """,
        620, 250,
    )

    # 34: Venn Diagram (100 students)
    out["parta-seed-e4b4018006"] = svg_wrap(
        """
        <rect x="110" y="30" width="400" height="205" fill="#f8fafc" stroke="#64748b" stroke-width="1.8"/>
        <text x="498" y="50" text-anchor="end" font-size="12" font-weight="bold" fill="#334155">Total = 100</text>
        <circle cx="255" cy="135" r="72" fill="#ef4444" fill-opacity="0.22" stroke="#dc2626" stroke-width="2"/>
        <circle cx="365" cy="135" r="72" fill="#3b82f6" fill-opacity="0.22" stroke="#2563eb" stroke-width="2"/>
        <text x="220" y="138" text-anchor="middle" font-size="13" font-weight="bold" fill="#991b1b">Red (60)</text>
        <text x="400" y="138" text-anchor="middle" font-size="13" font-weight="bold" fill="#1e40af">Blue (50)</text>
        <text x="310" y="138" text-anchor="middle" font-size="13" font-weight="bold" fill="#111827">30</text>
        """,
        620, 255,
    )

    # 46: Kitchen Overhead Shelf Vertical Reach
    out["parta-seed-fd0185a2f2"] = svg_wrap(
        """
        <line x1="80" y1="240" x2="540" y2="240" stroke="#334155" stroke-width="2"/>
        <rect x="330" y="160" width="120" height="80" fill="#e2e8f0" stroke="#475569" stroke-width="1.8"/>
        <rect x="345" y="50" width="105" height="45" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>
        <text x="397" y="77" text-anchor="middle" font-size="11" font-weight="bold" fill="#92400e">Overhead Shelf</text>
        <circle cx="250" cy="112" r="16" fill="none" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="250" y1="128" x2="250" y2="188" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="250" y1="188" x2="236" y2="240" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="250" y1="188" x2="264" y2="240" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="250" y1="140" x2="345" y2="75" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="180" y1="75" x2="180" y2="240" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="4,3"/>
        <text x="172" y="160" text-anchor="end" font-size="11" font-weight="bold" fill="#dc2626">Reach Height?</text>
        """,
        620, 265,
    )

    # 47: Sculpture Display Stand CoG & Base
    out["parta-seed-f6b5915d72"] = svg_wrap(
        """
        <line x1="80" y1="230" x2="540" y2="230" stroke="#334155" stroke-width="2"/>
        <rect x="240" y="150" width="140" height="80" fill="#e2e8f0" stroke="#1e3a5f" stroke-width="2"/>
        <polygon points="280,150 340,150 325,65 295,65" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
        <circle cx="310" cy="145" r="7" fill="#dc2626"/>
        <text x="325" y="142" font-size="11" font-weight="bold" fill="#dc2626">Center of Gravity (CoG)</text>
        <line x1="240" y1="245" x2="380" y2="245" stroke="#16a34a" stroke-width="2"/>
        <text x="310" y="262" text-anchor="middle" font-size="11" font-weight="bold" fill="#16a34a">Support Base Width</text>
        """,
        620, 275,
    )

    # 48: Concave Mirror Optics (C, F, P)
    out["parta-seed-8ac579bccd"] = svg_wrap(
        """
        <line x1="60" y1="145" x2="540" y2="145" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5,4"/>
        <path d="M460,55 Q510,145 460,235" fill="none" stroke="#1e3a5f" stroke-width="4"/>
        <circle cx="220" cy="145" r="4" fill="#111827"/><text x="220" y="165" text-anchor="middle" font-size="12" font-weight="bold">C</text>
        <circle cx="355" cy="145" r="4" fill="#111827"/><text x="355" y="165" text-anchor="middle" font-size="12" font-weight="bold">F</text>
        <circle cx="485" cy="145" r="4" fill="#111827"/><text x="498" y="165" font-size="12" font-weight="bold">P</text>
        <line x1="150" y1="145" x2="150" y2="95" stroke="#dc2626" stroke-width="3"/>
        <path d="M165,115 L315,115" stroke="#dc2626" stroke-width="2" stroke-dasharray="4,3"/>
        <text x="240" y="102" text-anchor="middle" font-size="11" font-weight="bold" fill="#dc2626">User moves C → F</text>
        """,
        620, 260,
    )

    # 49: Lever & Fulcrum (100 kg at 0.5m, effort at 2m)
    out["parta-seed-6d0fecfb32"] = svg_wrap(
        """
        <line x1="90" y1="135" x2="530" y2="135" stroke="#1e3a5f" stroke-width="6" stroke-linecap="round"/>
        <polygon points="210,138 190,185 230,185" fill="#64748b" stroke="#111827" stroke-width="1.8"/>
        <text x="210" y="205" text-anchor="middle" font-size="11" font-weight="bold">Fulcrum</text>
        <rect x="105" y="85" width="55" height="47" fill="#fca5a5" stroke="#991b1b" stroke-width="2"/>
        <text x="132" y="113" text-anchor="middle" font-size="12" font-weight="bold" fill="#7f1d1d">100 kg</text>
        <line x1="132" y1="155" x2="210" y2="155" stroke="#334155" stroke-width="1.5"/>
        <text x="171" y="170" text-anchor="middle" font-size="11" font-weight="bold">0.5 m</text>
        <line x1="210" y1="155" x2="500" y2="155" stroke="#334155" stroke-width="1.5"/>
        <text x="355" y="170" text-anchor="middle" font-size="11" font-weight="bold">2.0 m</text>
        <path d="M500,85 L500,128" stroke="#16a34a" stroke-width="3"/>
        <text x="500" y="75" text-anchor="middle" font-size="12" font-weight="bold" fill="#16a34a">Effort = ? kg</text>
        """,
        620, 230,
    )

    # 50: Monitor Ergonomics
    out["parta-seed-f597395502"] = svg_wrap(
        """
        <line x1="70" y1="240" x2="550" y2="240" stroke="#334155" stroke-width="2"/>
        <rect x="330" y="160" width="160" height="12" fill="#cbd5e1" stroke="#475569" stroke-width="1.5"/>
        <rect x="415" y="70" width="14" height="82" fill="#1e3a5f"/>
        <line x1="422" y1="152" x2="422" y2="160" stroke="#1e3a5f" stroke-width="4"/>
        <circle cx="235" cy="82" r="16" fill="none" stroke="#1e3a5f" stroke-width="2.2"/>
        <path d="M235,98 L235,165 L285,165 L285,240" fill="none" stroke="#1e3a5f" stroke-width="2.2"/>
        <line x1="251" y1="82" x2="415" y2="82" stroke="#16a34a" stroke-width="1.6" stroke-dasharray="5,4"/>
        <text x="335" y="68" text-anchor="middle" font-size="11" font-weight="bold" fill="#16a34a">Eye Level Line</text>
        """,
        620, 265,
    )

    return out


def main() -> None:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    seed_qs = json.loads(SEED_JSON.read_text(encoding="utf-8"))
    diagrams = build_diagrams()

    attached = 0
    for q in seed_qs:
        qid = q["id"]
        if qid in diagrams:
            fname = f"seed_{qid}.svg"
            (IMG_DIR / fname).write_text(diagrams[qid], encoding="utf-8")
            q["image_url"] = f"/part_a_images/{fname}"
            attached += 1

    SEED_JSON.write_text(json.dumps(seed_qs, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Generated {attached} exact SVG diagrams and updated {SEED_JSON}")


if __name__ == "__main__":
    main()
