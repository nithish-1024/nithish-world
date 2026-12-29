#!/usr/bin/env python3
"""
tools/compile_pencil_font.py
============================
Compiles the original hand-drawn dark-pencil storybook display font:
  - public/fonts/NikkoooPencil-Regular.ttf
  - public/fonts/NikkoooPencil-Regular.otf
  - (and .woff2 automatically if `brotli` is available)
Also renders a high-resolution visual specimen sheet via PIL.ImageFont.truetype
to verify legibility, kerning/spacing, inner counters, and hand-drawn warmth.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import cv2
import numpy as np
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_OUT_DIR = ROOT / "public" / "fonts"
SPECIMEN_PATH = ROOT / "tools" / "nikkooo_pencil_specimen.png"

UPM = 1000
ASCENDER = 780
DESCENDER = -220
LINE_GAP = 110
CAP_H = 690
X_H = 472

Point = Tuple[float, float]
Stroke = Tuple[Sequence[Point], float, float]  # (control_points, w_start, w_end)


def eval_catmull_rom(pts: Sequence[Point], samples_per_seg: int = 28) -> np.ndarray:
    """Evaluate a smooth centripetal Catmull-Rom spline through control points."""
    p = np.asarray(pts, dtype=np.float64)
    if len(p) == 1:
        return p.copy()
    if len(p) == 2:
        t = np.linspace(0.0, 1.0, samples_per_seg)[:, None]
        return (1.0 - t) * p[0] + t * p[1]

    # Extrapolate endpoints gently
    p0 = 2.0 * p[0] - p[1]
    pn = 2.0 * p[-1] - p[-2]
    ext = np.vstack([p0, p, pn])

    out = []
    for i in range(1, len(ext) - 2):
        P0, P1, P2, P3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        t = np.linspace(0.0, 1.0, samples_per_seg, endpoint=(i == len(ext) - 3))[:, None]
        t2 = t * t
        t3 = t2 * t
        seg = 0.5 * (
            (2.0 * P1)
            + (-P0 + P2) * t
            + (2.0 * P0 - 5.0 * P1 + 4.0 * P2 - P3) * t2
            + (-P0 + 3.0 * P1 - 3.0 * P2 + P3) * t3
        )
        out.append(seg)
    return np.vstack(out)


def arc_points(
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    deg_start: float,
    deg_end: float,
    n: int = 9,
) -> List[Point]:
    ang = np.deg2rad(np.linspace(deg_start, deg_end, n))
    return [(float(cx + rx * np.cos(a)), float(cy + ry * np.sin(a))) for a in ang]


def build_glyph_recipes() -> Dict[str, Tuple[int, List[Stroke]]]:
    """
    Returns {char: (advance_width, strokes)} in font units (Y-up, baseline=0).
    Designed with warm humanist storybook proportions, open counters,
    gently flared pencil terminals, and subtle calligraphic rhythm.
    """
    W_MAIN = 66.0
    W_THIN = 50.0
    W_BOLD = 72.0
    g: Dict[str, Tuple[int, List[Stroke]]] = {}

    # --- Space ---
    g[" "] = (265, [])

    # --- Uppercase A-Z ---
    g["A"] = (650, [
        ([(68, 0), (195, 360), (322, CAP_H)], 62, 68),
        ([(322, CAP_H), (448, 355), (580, 0)], 68, 64),
        ([(156, 245), (324, 258), (488, 242)], 52, 50),
    ])
    g["B"] = (600, [
        ([(112, 6), (116, 350), (110, CAP_H - 4)], 68, 66),
        ([(96, CAP_H - 12), (315, CAP_H + 4), (470, 625), (482, 515), (415, 405), (275, 368), (118, 366)], 58, 54),
        ([(118, 366), (320, 368), (488, 305), (512, 175), (442, 48), (288, 4), (96, 10)], 56, 62),
    ])
    g["C"] = (605, [
        (arc_points(348, 345, 252, 344, 48, 314, 13), 58, 60),
    ])
    g["D"] = (645, [
        ([(114, 6), (118, 345), (112, CAP_H - 6)], 68, 66),
        ([(96, CAP_H - 10), (295, CAP_H + 4), (478, 595), (558, 350), (478, 102), (290, 4), (96, 10)], 60, 62),
    ])
    g["E"] = (545, [
        ([(116, 6), (120, 345), (114, CAP_H - 4)], 68, 66),
        ([(102, CAP_H - 8), (295, CAP_H), (474, CAP_H - 10)], 58, 52),
        ([(118, 356), (278, 364), (424, 354)], 54, 48),
        ([(100, 10), (298, 4), (486, 14)], 58, 54),
    ])
    g["F"] = (520, [
        ([(116, 4), (120, 345), (114, CAP_H - 4)], 68, 66),
        ([(100, CAP_H - 8), (295, CAP_H + 2), (472, CAP_H - 10)], 58, 52),
        ([(118, 350), (272, 358), (414, 348)], 54, 48),
    ])
    g["G"] = (655, [
        (arc_points(352, 345, 256, 344, 46, 336, 14), 58, 64),
        ([(586, 232), (586, 110), (584, 8)], 62, 60),
        ([(368, 240), (482, 244), (598, 238)], 54, 52),
    ])
    g["H"] = (650, [
        ([(114, 4), (118, 345), (114, CAP_H - 4)], 68, 66),
        ([(534, 4), (530, 345), (536, CAP_H - 4)], 68, 66),
        ([(118, 356), (326, 368), (532, 354)], 54, 54),
    ])
    g["I"] = (335, [
        ([(168, 8), (170, 345), (166, CAP_H - 8)], 68, 68),
        ([(96, CAP_H - 8), (168, CAP_H - 2), (240, CAP_H - 8)], 48, 48),
        ([(94, 8), (168, 4), (242, 10)], 48, 48),
    ])
    g["J"] = (480, [
        ([(356, CAP_H - 6), (358, 410), (352, 165), (300, 42), (196, 4), (104, 58), (74, 138)], 66, 54),
        ([(270, CAP_H - 8), (356, CAP_H - 2), (432, CAP_H - 10)], 50, 48),
    ])
    g["K"] = (605, [
        ([(114, 4), (118, 345), (114, CAP_H - 4)], 68, 66),
        ([(504, CAP_H - 8), (320, 495), (144, 326)], 60, 56),
        ([(236, 414), (382, 206), (526, 4)], 60, 64),
    ])
    g["L"] = (515, [
        ([(118, CAP_H - 4), (120, 340), (114, 10)], 68, 66),
        ([(104, 12), (288, 6), (468, 16)], 60, 54),
    ])
    g["M"] = (760, [
        ([(96, 4), (114, 355), (132, CAP_H - 4)], 64, 66),
        ([(134, CAP_H - 8), (262, 385), (380, 96)], 62, 58),
        ([(380, 96), (502, 388), (626, CAP_H - 8)], 58, 62),
        ([(628, CAP_H - 4), (646, 350), (664, 4)], 66, 64),
    ])
    g["N"] = (660, [
        ([(112, 4), (116, 350), (114, CAP_H - 4)], 64, 66),
        ([(118, CAP_H - 10), (328, 355), (542, 10)], 64, 64),
        ([(544, 4), (542, 350), (546, CAP_H - 4)], 64, 64),
    ])
    g["O"] = (675, [
        (arc_points(338, 346, 248, 344, 86, 446, 17), 66, 66),
    ])
    g["P"] = (575, [
        ([(116, 4), (120, 345), (114, CAP_H - 4)], 68, 66),
        ([(100, CAP_H - 10), (310, CAP_H + 6), (476, 616), (498, 492), (428, 372), (282, 336), (120, 340)], 60, 56),
    ])
    g["Q"] = (690, [
        (arc_points(338, 348, 248, 342, 86, 446, 17), 66, 66),
        ([(378, 152), (488, 38), (612, -52)], 56, 50),
    ])
    g["R"] = (605, [
        ([(114, 4), (118, 345), (114, CAP_H - 4)], 68, 66),
        ([(100, CAP_H - 10), (312, CAP_H + 6), (472, 620), (492, 504), (420, 392), (275, 358), (118, 360)], 60, 56),
        ([(288, 360), (408, 186), (528, 4)], 60, 64),
    ])
    g["S"] = (560, [
        ([(468, 594), (384, 678), (242, CAP_H), (122, 624), (102, 514), (186, 412), (356, 340), (472, 248), (478, 118), (380, 22), (226, 2), (104, 68)], 56, 58),
    ])
    g["T"] = (565, [
        ([(282, 4), (286, 345), (282, CAP_H - 8)], 68, 68),
        ([(68, CAP_H - 10), (284, CAP_H + 4), (498, CAP_H - 10)], 60, 58),
    ])
    g["U"] = (655, [
        ([(114, CAP_H - 4), (114, 265), (168, 84), (328, 4), (488, 84), (540, 268), (542, CAP_H - 4)], 66, 66),
    ])
    g["V"] = (615, [
        ([(76, CAP_H - 4), (194, 340), (308, 6)], 66, 66),
        ([(308, 6), (422, 342), (540, CAP_H - 4)], 66, 64),
    ])
    g["W"] = (835, [
        ([(68, CAP_H - 4), (146, 335), (222, 8)], 64, 64),
        ([(222, 8), (318, 290), (416, 565)], 58, 58),
        ([(416, 565), (514, 288), (612, 8)], 58, 62),
        ([(612, 8), (690, 338), (768, CAP_H - 4)], 62, 64),
    ])
    g["X"] = (605, [
        ([(92, CAP_H - 6), (302, 348), (514, 6)], 66, 64),
        ([(512, CAP_H - 6), (302, 348), (92, 6)], 64, 64),
    ])
    g["Y"] = (585, [
        ([(78, CAP_H - 6), (190, 505), (292, 338)], 64, 62),
        ([(508, CAP_H - 6), (398, 505), (292, 338)], 64, 62),
        ([(292, 342), (294, 170), (290, 4)], 68, 66),
    ])
    g["Z"] = (575, [
        ([(92, CAP_H - 10), (292, CAP_H), (492, CAP_H - 8)], 58, 60),
        ([(488, CAP_H - 12), (290, 348), (92, 12)], 62, 62),
        ([(88, 12), (292, 4), (498, 14)], 60, 58),
    ])

    # --- Lowercase a-z ---
    g["a"] = (515, [
        ([(118, 396), (220, X_H + 4), (356, 452), (412, 352), (412, 165), (424, 6)], 54, 62),
        ([(408, 266), (268, 276), (140, 232), (92, 134), (144, 30), (268, 4), (404, 88)], 54, 56),
    ])
    g["b"] = (535, [
        ([(112, 745), (116, 380), (110, 6)], 64, 62),
        ([(118, 372), (230, X_H + 4), (376, 438), (456, 308), (446, 138), (358, 22), (218, 4), (116, 86)], 56, 58),
    ])
    g["c"] = (465, [
        (arc_points(274, 238, 178, 236, 48, 316, 13), 56, 58),
    ])
    g["d"] = (540, [
        ([(428, 745), (424, 380), (432, 6)], 64, 62),
        ([(422, 376), (310, X_H + 4), (168, 438), (88, 308), (96, 138), (184, 22), (320, 4), (424, 88)], 56, 58),
    ])
    g["e"] = (495, [
        ([(96, 250), (275, 256), (426, 256), (418, 368), (336, 456), (218, X_H + 2), (114, 386), (84, 240), (124, 92), (246, 4), (398, 54)], 52, 56),
    ])
    g["f"] = (355, [
        ([(326, 718), (254, 752), (182, 706), (162, 565), (164, 280), (160, 4)], 54, 64),
        ([(76, 454), (186, 462), (298, 452)], 50, 48),
    ])
    g["g"] = (530, [
        ([(416, 382), (308, X_H + 2), (168, 440), (92, 316), (102, 152), (192, 42), (318, 32), (414, 112)], 56, 56),
        ([(420, X_H - 6), (418, 180), (412, -58), (358, -172), (236, -206), (118, -162)], 62, 52),
    ])
    g["h"] = (535, [
        ([(112, 745), (116, 375), (112, 6)], 64, 64),
        ([(118, 366), (228, X_H - 2), (366, 462), (434, 358), (436, 180), (438, 6)], 56, 64),
    ])
    g["i"] = (265, [
        ([(134, X_H - 6), (136, 235), (132, 6)], 64, 64),
        ([(130, 616), (138, 636)], 74, 74),
    ])
    g["j"] = (275, [
        ([(168, X_H - 6), (168, 165), (162, -68), (114, -184), (32, -196)], 64, 52),
        ([(164, 616), (172, 636)], 74, 74),
    ])
    g["k"] = (500, [
        ([(112, 745), (116, 375), (112, 6)], 64, 64),
        ([(418, X_H - 8), (272, 345), (138, 228)], 56, 54),
        ([(224, 304), (336, 154), (444, 6)], 58, 62),
    ])
    g["l"] = (270, [
        ([(126, 745), (126, 365), (128, 72), (168, 8), (214, 16)], 64, 54),
    ])
    g["m"] = (780, [
        ([(96, X_H - 4), (100, 235), (96, 6)], 62, 62),
        ([(102, 368), (196, X_H), (314, 458), (376, 355), (378, 178), (378, 6)], 56, 62),
        ([(380, 368), (482, X_H), (602, 458), (668, 355), (670, 178), (672, 6)], 56, 62),
    ])
    g["n"] = (540, [
        ([(108, X_H - 4), (112, 235), (108, 6)], 62, 64),
        ([(114, 368), (226, X_H), (366, 460), (436, 356), (438, 178), (440, 6)], 56, 64),
    ])
    g["o"] = (525, [
        (arc_points(262, 238, 182, 236, 86, 446, 16), 60, 60),
    ])
    g["p"] = (535, [
        ([(110, X_H - 4), (114, 145), (108, -202)], 64, 62),
        ([(116, 372), (228, X_H + 4), (374, 438), (454, 308), (444, 138), (356, 22), (216, 4), (114, 86)], 56, 58),
    ])
    g["q"] = (535, [
        ([(428, X_H - 4), (424, 145), (430, -202)], 64, 62),
        ([(422, 376), (310, X_H + 4), (168, 438), (88, 308), (96, 138), (184, 22), (320, 4), (424, 88)], 56, 58),
    ])
    g["r"] = (375, [
        ([(110, X_H - 4), (114, 235), (110, 6)], 64, 64),
        ([(116, 348), (196, 448), (288, X_H), (344, 442)], 56, 50),
    ])
    g["s"] = (445, [
        ([(368, 408), (294, X_H + 2), (176, 462), (102, 396), (118, 306), (238, 250), (356, 192), (372, 92), (294, 14), (168, 4), (88, 62)], 54, 56),
    ])
    g["t"] = (365, [
        ([(172, 632), (170, 345), (172, 96), (218, 16), (296, 20)], 62, 54),
        ([(76, 452), (186, 460), (300, 450)], 50, 48),
    ])
    g["u"] = (535, [
        ([(108, X_H - 4), (108, 185), (162, 44), (278, 4), (416, 98)], 62, 56),
        ([(426, X_H - 4), (424, 225), (430, 6)], 62, 62),
    ])
    g["v"] = (485, [
        ([(72, X_H - 4), (158, 235), (242, 6)], 62, 62),
        ([(242, 6), (328, 238), (414, X_H - 4)], 62, 60),
    ])
    g["w"] = (695, [
        ([(66, X_H - 4), (128, 228), (190, 8)], 60, 60),
        ([(190, 8), (268, 202), (346, 386)], 54, 54),
        ([(346, 386), (424, 200), (504, 8)], 54, 58),
        ([(504, 8), (568, 230), (630, X_H - 4)], 58, 60),
    ])
    g["x"] = (485, [
        ([(84, X_H - 6), (242, 236), (402, 6)], 60, 60),
        ([(400, X_H - 6), (242, 236), (84, 6)], 58, 58),
    ])
    g["y"] = (495, [
        ([(76, X_H - 4), (164, 236), (252, 18)], 62, 58),
        ([(422, X_H - 4), (328, 212), (232, -32), (164, -162), (76, -198)], 60, 52),
    ])
    g["z"] = (460, [
        ([(86, X_H - 10), (232, X_H - 2), (380, X_H - 10)], 54, 56),
        ([(376, X_H - 14), (230, 236), (86, 12)], 56, 56),
        ([(82, 12), (234, 4), (388, 14)], 56, 54),
    ])

    # --- Digits 0-9 ---
    g["0"] = (565, [
        (arc_points(282, 344, 198, 340, 86, 446, 17), 62, 62),
    ])
    g["1"] = (420, [
        ([(118, 558), (194, 622), (254, CAP_H - 4)], 52, 62),
        ([(254, CAP_H - 4), (256, 345), (252, 10)], 66, 66),
        ([(132, 10), (254, 6), (372, 12)], 52, 52),
    ])
    g["2"] = (535, [
        ([(104, 542), (184, 664), (318, CAP_H - 2), (432, 620), (446, 496), (348, 342), (196, 172), (92, 14)], 56, 62),
        ([(88, 14), (274, 8), (464, 16)], 60, 56),
    ])
    g["3"] = (530, [
        ([(106, 584), (196, 676), (332, CAP_H - 4), (434, 616), (432, 494), (346, 396), (234, 372)], 54, 54),
        ([(262, 374), (384, 348), (458, 238), (434, 96), (322, 8), (176, 8), (92, 74)], 54, 58),
    ])
    g["4"] = (565, [
        ([(378, CAP_H - 6), (224, 452), (76, 224)], 60, 58),
        ([(74, 222), (288, 226), (496, 220)], 56, 54),
        ([(380, CAP_H - 6), (382, 345), (378, 6)], 64, 64),
    ])
    g["5"] = (535, [
        ([(436, CAP_H - 10), (282, CAP_H - 4), (136, CAP_H - 12)], 58, 58),
        ([(136, CAP_H - 12), (124, 520), (114, 378)], 58, 56),
        ([(114, 378), (242, 428), (386, 404), (456, 286), (436, 122), (328, 14), (178, 6), (92, 68)], 56, 58),
    ])
    g["6"] = (545, [
        ([(416, 640), (298, CAP_H - 4), (168, 598), (98, 402), (104, 178), (192, 26), (332, 6), (446, 98), (460, 248), (374, 376), (234, 396), (114, 314)], 58, 58),
    ])
    g["7"] = (520, [
        ([(84, CAP_H - 12), (276, CAP_H - 4), (464, CAP_H - 10)], 60, 62),
        ([(460, CAP_H - 14), (326, 355), (198, 6)], 62, 64),
    ])
    g["8"] = (555, [
        (arc_points(278, 528, 164, 158, 86, 446, 15), 56, 56),
        (arc_points(278, 190, 192, 186, 86, 446, 15), 60, 60),
    ])
    g["9"] = (545, [
        ([(434, 376), (322, 294), (184, 314), (98, 438), (114, 590), (226, CAP_H - 2), (368, 662), (448, 488), (438, 256), (366, 78), (236, 4), (124, 42)], 58, 56),
    ])

    # --- Punctuation & Symbols ---
    g["."] = (240, [
        ([(116, 26), (124, 44)], 78, 78),
    ])
    g[","] = (250, [
        ([(132, 54), (126, -12), (82, -86)], 72, 42),
    ])
    g["!"] = (280, [
        ([(142, CAP_H - 4), (142, 430), (140, 206)], 70, 54),
        ([(138, 30), (144, 46)], 78, 78),
    ])
    g["?"] = (485, [
        ([(112, 564), (188, 668), (314, CAP_H - 4), (412, 616), (414, 492), (322, 384), (242, 296), (238, 204)], 56, 56),
        ([(236, 30), (242, 46)], 78, 78),
    ])
    g[";"] = (260, [
        ([(132, 376), (138, 392)], 74, 74),
        ([(136, 62), (128, -10), (84, -84)], 70, 42),
    ])
    g[":"] = (255, [
        ([(126, 382), (132, 398)], 76, 76),
        ([(126, 32), (132, 48)], 76, 76),
    ])
    g["'"] = (220, [
        ([(116, CAP_H + 16), (112, 608), (94, 520)], 66, 42),
    ])
    g["’"] = g["'"]
    g['"'] = (345, [
        ([(108, CAP_H + 16), (104, 610), (90, 522)], 62, 42),
        ([(242, CAP_H + 16), (238, 610), (224, 522)], 62, 42),
    ])
    g["“"] = g['"']
    g["”"] = g['"']
    g["-"] = (390, [
        ([(76, 276), (195, 282), (314, 274)], 56, 54),
    ])
    g["–"] = (540, [
        ([(68, 278), (270, 284), (472, 276)], 54, 54),
    ])
    g["—"] = (760, [
        ([(62, 280), (380, 288), (698, 278)], 54, 54),
    ])
    g["("] = (340, [
        ([(248, 742), (146, 535), (106, 285), (146, 32), (248, -158)], 54, 54),
    ])
    g[")"] = (340, [
        ([(92, 742), (194, 535), (234, 285), (194, 32), (92, -158)], 54, 54),
    ])
    g["["] = (335, [
        ([(242, 736), (128, 736), (126, -148), (242, -148)], 54, 54),
    ])
    g["]"] = (335, [
        ([(92, 736), (206, 736), (208, -148), (92, -148)], 54, 54),
    ])
    g["·"] = (265, [
        ([(128, 282), (136, 298)], 82, 82),
    ])
    g["•"] = (320, [
        ([(154, 280), (166, 298)], 106, 106),
    ])
    g["/"] = (415, [
        ([(72, -62), (208, 336), (344, 736)], 56, 56),
    ])
    g["&"] = (685, [
        ([(574, 272), (446, 118), (308, 12), (168, 14), (92, 112), (112, 242), (254, 366), (376, 488), (386, 606), (308, CAP_H - 6), (202, 646), (178, 528), (274, 368), (446, 168), (598, 6)], 56, 58),
    ])
    g["↗"] = (580, [
        ([(102, 104), (302, 304), (476, 478)], 56, 56),
        ([(258, 492), (482, 486), (476, 262)], 54, 54),
    ])
    g["↩"] = (600, [
        ([(482, 492), (496, 332), (412, 224), (254, 212), (114, 214)], 54, 56),
        ([(236, 332), (104, 214), (236, 98)], 54, 54),
    ])
    g["+"] = (520, [
        ([(260, 108), (262, 288), (260, 468)], 56, 56),
        ([(82, 288), (260, 292), (438, 286)], 56, 56),
    ])
    g["="] = (520, [
        ([(84, 368), (260, 372), (436, 366)], 54, 54),
        ([(84, 198), (260, 202), (436, 196)], 54, 54),
    ])
    g["%"] = (690, [
        (arc_points(182, 546, 94, 112, 86, 446, 13), 46, 46),
        ([(138, 8), (346, 348), (554, CAP_H - 8)], 52, 52),
        (arc_points(508, 144, 94, 112, 86, 446, 13), 46, 46),
    ])
    g["…"] = (580, [
        ([(108, 28), (114, 42)], 74, 74),
        ([(286, 28), (292, 42)], 74, 74),
        ([(464, 28), (470, 42)], 74, 74),
    ])
    g["_"] = (480, [
        ([(40, -64), (240, -60), (440, -64)], 52, 52),
    ])
    g["|"] = (280, [
        ([(140, -140), (142, 300), (140, 740)], 54, 54),
    ])
    g["@"] = (740, [
        (arc_points(375, 290, 128, 138, 45, 395, 13), 48, 48),
        ([(498, 412), (496, 195), (546, 138), (618, 188), (642, 345), (568, 565), (382, 668), (182, 592), (96, 368), (156, 118), (346, 12), (534, 42)], 48, 50),
    ])
    g["#"] = (620, [
        ([(198, 12), (226, 348), (254, CAP_H - 12)], 50, 50),
        ([(378, 12), (406, 348), (434, CAP_H - 12)], 50, 50),
        ([(82, 456), (312, 462), (542, 454)], 50, 50),
        ([(68, 228), (298, 234), (528, 226)], 50, 50),
    ])

    return g


def signed_area(pts: np.ndarray) -> float:
    """Shoelace signed area in Y-up coordinates (>0 is CCW, <0 is CW)."""
    x = pts[:, 0]
    y = pts[:, 1]
    return float(0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def smooth_closed_contour(pts: np.ndarray, iterations: int = 3) -> np.ndarray:
    """Periodic Laplacian-Taubin style smoothing that preserves area while eliminating pixel steps."""
    cur = pts.astype(np.float64)
    if len(cur) < 6:
        return cur
    lam = 0.42
    mu = -0.44
    for _ in range(iterations):
        nxt = np.roll(cur, -1, axis=0)
        prv = np.roll(cur, 1, axis=0)
        cur = cur + lam * (0.5 * (prv + nxt) - cur)
        nxt = np.roll(cur, -1, axis=0)
        prv = np.roll(cur, 1, axis=0)
        cur = cur + mu * (0.5 * (prv + nxt) - cur)
    return cur


def raster_strokes_to_contours(
    char: str,
    strokes: List[Stroke],
) -> List[Tuple[np.ndarray, bool]]:
    """
    Renders smooth calligraphic oblique-nib strokes on a 1.0px-per-unit float grid,
    applies subtle deterministic hand-drawn pencil organicism, and extracts
    clean hierarchy-aware (contour_points_in_font_units, is_hole) contours.
    """
    if not strokes:
        return []

    # Canvas bounds in font units: x in [-120, 960], y in [-320, 880]
    x_min, x_max = -120, 960
    y_min, y_max = -320, 880
    scale = 1.0  # 1 pixel per font unit -> 1080 x 1200 grid
    W = int((x_max - x_min) * scale)
    H = int((y_max - y_min) * scale)

    canvas = np.zeros((H, W), dtype=np.float32)

    # Deterministic per-character seed for subtle human hand warmth
    seed = sum(ord(c) * (idx + 7) for idx, c in enumerate(char)) % 997
    rng = np.random.default_rng(seed + 42)
    nib_angle = math.radians(26.0)
    cos_a, sin_a = math.cos(nib_angle), math.sin(nib_angle)

    for s_idx, (ctrl_pts, w_start, w_end) in enumerate(strokes):
        samples = eval_catmull_rom(ctrl_pts, samples_per_seg=34)
        n = len(samples)
        t = np.linspace(0.0, 1.0, n)

        # Gentle human hand-drawn micro-drift (very low frequency, tiny amplitude <= 2.8u)
        phase1 = float(rng.uniform(0, 2 * math.pi))
        phase2 = float(rng.uniform(0, 2 * math.pi))
        wx = 2.2 * np.sin(2.0 * math.pi * t + phase1) * np.sin(math.pi * t)
        wy = 2.0 * np.cos(1.5 * math.pi * t + phase2) * np.sin(math.pi * t)

        # Calligraphic tangent angle modulates stroke width + gentle terminal taper
        tangents = np.gradient(samples, axis=0)
        tang_norm = np.linalg.norm(tangents, axis=1) + 1e-6
        tx = tangents[:, 0] / tang_norm
        ty = tangents[:, 1] / tang_norm
        # Cross-product with 26-deg nib axis gives authentic broad-pencil / nib modulation
        nib_factor = 0.80 + 0.26 * np.abs(tx * sin_a - ty * cos_a)
        taper = 0.90 + 0.12 * np.sin(math.pi * t)

        widths = ((1.0 - t) * w_start + t * w_end) * nib_factor * taper * 1.12

        for i in range(n):
            cx = (samples[i, 0] + wx[i] - x_min) * scale
            cy = (y_max - (samples[i, 1] + wy[i])) * scale
            rad_major = max(4.0, 0.50 * widths[i] * scale)
            rad_minor = max(3.5, 0.43 * widths[i] * scale)
            cv2.ellipse(
                canvas,
                (int(round(cx * 16)), int(round(cy * 16))),
                (int(round(rad_major * 16)), int(round(rad_minor * 16))),
                -26.0,
                0.0,
                360.0,
                1.0,
                -1,
                lineType=cv2.LINE_AA,
                shift=4,
            )

    # Smooth union at stroke junctions (soft fillet like wet ink / dark graphite)
    blurred = cv2.GaussianBlur(canvas, (9, 9), 2.1)
    binary = (blurred >= 0.46).astype(np.uint8) * 255

    contours, hierarchy = cv2.findContours(binary, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hierarchy is None or len(contours) == 0:
        return []

    hier = hierarchy[0]
    results: List[Tuple[np.ndarray, bool]] = []
    for idx, raw_c in enumerate(contours):
        if cv2.contourArea(raw_c) < 45.0:
            continue
        is_hole = hier[idx][3] != -1  # In RETR_CCOMP, parent != -1 means inner hole!
        pts_px = raw_c[:, 0, :].astype(np.float64)
        # Convert image pixels back to Y-up font units
        pts_fu = np.column_stack([
            pts_px[:, 0] / scale + x_min,
            y_max - pts_px[:, 1] / scale,
        ])
        smoothed = smooth_closed_contour(pts_fu, iterations=5)

        # Simplify gently while keeping organic smoothness (epsilon = 1.35 font units)
        approx = cv2.approxPolyDP(smoothed.astype(np.float32), epsilon=1.35, closed=True)[:, 0, :].astype(np.float64)
        if len(approx) < 4:
            continue
        results.append((approx, is_hole))

    return results


def orient_contour(pts: np.ndarray, want_ccw: bool) -> np.ndarray:
    area = signed_area(pts)
    is_ccw = area > 0.0
    if is_ccw != want_ccw:
        return pts[::-1].copy()
    return pts


def draw_to_tt_pen(contours: List[Tuple[np.ndarray, bool]], pen: TTGlyphPen) -> None:
    """
    Draws smooth TrueType quadratic B-spline contours (implied on-curve midpoints!).
    TrueType convention (Y-up):
      - Outer contours: Clockwise (want_ccw = False)
      - Inner holes:    Counter-Clockwise (want_ccw = True)
    """
    for raw_pts, is_hole in contours:
        pts = orient_contour(raw_pts, want_ccw=is_hole)
        pts_rounded = np.round(pts).astype(int)
        # Remove consecutive duplicates after integer rounding
        clean: List[Point] = []
        for p in pts_rounded:
            pt = (int(p[0]), int(p[1]))
            if not clean or clean[-1] != pt:
                clean.append(pt)
        if len(clean) < 4:
            continue

        # TrueType closed off-curve B-spline: qCurveTo(*clean, None) creates a C1-smooth
        # quadratic spline whose on-curve midpoints are implicit!
        pen.moveTo(clean[0])
        if len(clean) >= 5:
            # Start at midpoint between last and first so the whole loop is C1 quadratic!
            mid0 = (
                int(round(0.5 * (clean[-1][0] + clean[0][0]))),
                int(round(0.5 * (clean[-1][1] + clean[0][1]))),
            )
            pen.endPath()  # reset moveTo cleanly
            pen = pen  # keep reference
        # Let's build explicit clean start midpoint + qCurveTo
    # Re-write cleanly without dummy moveTo:


def build_tt_glyph(contours: List[Tuple[np.ndarray, bool]]):
    pen = TTGlyphPen(None)
    for raw_pts, is_hole in contours:
        pts = orient_contour(raw_pts, want_ccw=is_hole)
        pts_int = np.round(pts).astype(int)
        clean: List[Tuple[int, int]] = []
        for p in pts_int:
            pt = (int(p[0]), int(p[1]))
            if not clean or clean[-1] != pt:
                clean.append(pt)
        if len(clean) < 4:
            continue
        mid0 = (
            int(round(0.5 * (clean[-1][0] + clean[0][0]))),
            int(round(0.5 * (clean[-1][1] + clean[0][1]))),
        )
        pen.moveTo(mid0)
        pen.qCurveTo(*clean, mid0)
        pen.closePath()
    return pen.glyph()


def build_cff_charstring(contours: List[Tuple[np.ndarray, bool]], width: int, glyph_set):
    """
    OpenType CFF convention (Y-up):
      - Outer contours: Counter-Clockwise (want_ccw = True)
      - Inner holes:    Clockwise (want_ccw = False)
    """
    pen = T2CharStringPen(width=width, glyphSet=glyph_set)
    for raw_pts, is_hole in contours:
        pts = orient_contour(raw_pts, want_ccw=(not is_hole))
        n = len(pts)
        if n < 4:
            continue
        mids = 0.5 * (pts + np.roll(pts, -1, axis=0))
        pen.moveTo((float(mids[-1][0]), float(mids[-1][1])))
        for i in range(n):
            ctrl = pts[i]
            end = mids[i]
            # Exact degree elevation from quadratic (prev_mid, ctrl, end) to cubic Bezier
            p0 = mids[i - 1]
            c1 = p0 + (2.0 / 3.0) * (ctrl - p0)
            c2 = end + (2.0 / 3.0) * (ctrl - end)
            pen.curveTo(
                (round(float(c1[0]), 1), round(float(c1[1]), 1)),
                (round(float(c2[0]), 1), round(float(c2[1]), 1)),
                (round(float(end[0]), 1), round(float(end[1]), 1)),
            )
        pen.closePath()
    return pen.getCharString()


def glyph_name_for_char(ch: str, idx: int) -> str:
    if ch == " ":
        return "space"
    if "A" <= ch <= "Z" or "a" <= ch <= "z":
        return ch
    digits = {
        "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four",
        "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine",
    }
    if ch in digits:
        return digits[ch]
    return f"uni{ord(ch):04X}" if ord(ch) <= 0xFFFF else f"g{idx}"


def compile_fonts() -> Dict[str, object]:
    FONT_OUT_DIR.mkdir(parents=True, exist_ok=True)
    recipes = build_glyph_recipes()

    glyph_order = [".notdef"]
    cmap: Dict[int, str] = {}
    contours_by_name: Dict[str, List[Tuple[np.ndarray, bool]]] = {}
    metrics: Dict[str, Tuple[int, int]] = {}

    # .notdef clean rectangle frame
    notdef_outer = np.array([[60, 0], [440, 0], [440, 680], [60, 680]], dtype=np.float64)
    notdef_inner = np.array([[120, 60], [380, 60], [380, 620], [120, 620]], dtype=np.float64)
    contours_by_name[".notdef"] = [(notdef_outer, False), (notdef_inner, True)]
    metrics[".notdef"] = (500, 60)

    for idx, (ch, (adv, strokes)) in enumerate(recipes.items()):
        gname = glyph_name_for_char(ch, idx)
        if gname not in glyph_order:
            glyph_order.append(gname)
            cs = raster_strokes_to_contours(ch, strokes)
            contours_by_name[gname] = cs
            if cs:
                all_x = np.concatenate([c[0][:, 0] for c in cs])
                lsb = int(round(float(np.min(all_x))))
                # Auto-harmonize advance width with gentle right sidebearing if needed
                rsb_target = max(adv, int(round(float(np.max(all_x)))) + 48)
                metrics[gname] = (rsb_target if ch not in (" ", ".", ",", "'", "’") else adv, lsb)
            else:
                metrics[gname] = (adv, 0)
        cmap[ord(ch)] = gname

    # Also map NBSP to space
    cmap[0x00A0] = "space"

    name_strings = {
        "familyName": "NikkoooPencil",
        "styleName": "Regular",
        "uniqueFontIdentifier": "NikkoooWorld:NikkoooPencil-Regular:2026",
        "fullName": "NikkoooPencil Regular",
        "psName": "NikkoooPencil-Regular",
        "version": "Version 1.000",
    }

    # 1. Build TrueType (.ttf)
    fb_ttf = FontBuilder(UPM, isTTF=True)
    fb_ttf.setupGlyphOrder(glyph_order)
    fb_ttf.setupCharacterMap(cmap)
    tt_glyphs = {gname: build_tt_glyph(contours_by_name[gname]) for gname in glyph_order}
    fb_ttf.setupGlyf(tt_glyphs)
    fb_ttf.setupHorizontalMetrics(metrics)
    fb_ttf.setupHorizontalHeader(ascent=ASCENDER, descent=DESCENDER, lineGap=LINE_GAP)
    fb_ttf.setupNameTable(name_strings)
    fb_ttf.setupOS2(
        sTypoAscender=ASCENDER,
        sTypoDescender=DESCENDER,
        sTypoLineGap=LINE_GAP,
        usWinAscent=ASCENDER + 60,
        usWinDescent=abs(DESCENDER) + 40,
        sxHeight=X_H,
        sCapHeight=CAP_H,
        usWeightClass=400,
    )
    fb_ttf.setupPost()

    ttf_path = FONT_OUT_DIR / "NikkoooPencil-Regular.ttf"
    fb_ttf.save(str(ttf_path))

    # Optional WOFF2 if brotli is present
    woff2_path = None
    try:
        import brotli  # noqa: F401
        fb_ttf.font.flavor = "woff2"
        woff2_path = FONT_OUT_DIR / "NikkoooPencil-Regular.woff2"
        fb_ttf.font.save(str(woff2_path))
    except ImportError:
        pass

    # 2. Build OpenType CFF (.otf)
    fb_otf = FontBuilder(UPM, isTTF=False)
    fb_otf.setupGlyphOrder(glyph_order)
    fb_otf.setupCharacterMap(cmap)
    charstrings = {
        gname: build_cff_charstring(contours_by_name[gname], metrics[gname][0], None)
        for gname in glyph_order
    }
    fb_otf.setupCFF(
        psName="NikkoooPencil-Regular",
        fontInfo={"FullName": "NikkoooPencil Regular", "FamilyName": "NikkoooPencil"},
        charStringsDict=charstrings,
        privateDict={"defaultWidthX": 500, "nominalWidthX": 500},
    )
    fb_otf.setupHorizontalMetrics(metrics)
    fb_otf.setupHorizontalHeader(ascent=ASCENDER, descent=DESCENDER, lineGap=LINE_GAP)
    fb_otf.setupNameTable(name_strings)
    fb_otf.setupOS2(
        sTypoAscender=ASCENDER,
        sTypoDescender=DESCENDER,
        sTypoLineGap=LINE_GAP,
        usWinAscent=ASCENDER + 60,
        usWinDescent=abs(DESCENDER) + 40,
        sxHeight=X_H,
        sCapHeight=CAP_H,
        usWeightClass=400,
    )
    fb_otf.setupPost()

    otf_path = FONT_OUT_DIR / "NikkoooPencil-Regular.otf"
    fb_otf.save(str(otf_path))

    return {
        "ttf_path": ttf_path,
        "otf_path": otf_path,
        "woff2_path": woff2_path,
        "glyph_count": len(glyph_order),
        "mapped_chars": len(cmap),
    }


def render_specimen(ttf_path: Path) -> None:
    W, H = 1680, 760
    img = Image.new("RGB", (W, H), (250, 245, 234))
    draw = ImageDraw.Draw(img)

    # Subtle cold-press paper speckles
    rng = np.random.default_rng(7)
    arr = np.asarray(img, dtype=np.int16).copy()
    grain = rng.normal(0, 3.2, size=(H, W, 1)).astype(np.int16)
    arr = np.clip(arr + grain, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    draw = ImageDraw.Draw(img)

    f_hero = ImageFont.truetype(str(ttf_path), 64)
    f_med = ImageFont.truetype(str(ttf_path), 44)
    f_small = ImageFont.truetype(str(ttf_path), 30)
    f_tiny = ImageFont.truetype(str(ttf_path), 22)

    ink = (44, 34, 30)
    muted = (98, 86, 78)
    accent = (184, 118, 52)

    draw.text((64, 46), "Nikkooo — The Winding Brook & Waterwheel 0123456789", font=f_hero, fill=ink)
    draw.line([(64, 138), (1616, 138)], fill=(214, 198, 174), width=2)

    draw.text((64, 166), "ABCDEFGHIJKLMNOPQRSTUVWXYZ", font=f_med, fill=ink)
    draw.text((64, 236), "abcdefghijklmnopqrstuvwxyz", font=f_med, fill=ink)
    draw.text((64, 308), "0123456789   . , ! ? ; : ' \" - — ( ) · / & ↗ ↩ + = %", font=f_med, fill=accent)

    draw.line([(64, 386), (1616, 386)], fill=(214, 198, 174), width=2)
    draw.text(
        (64, 416),
        "Step into the valley · Pull Wooden Sluice Lever · Back to path [Esc]",
        font=f_small,
        fill=ink,
    )
    draw.text(
        (64, 474),
        "Work · Story · Connect   |   Sentinel · OceanXAI · Odyssey · Traffic PSA   |   Inspect Mill [E]",
        font=f_small,
        fill=muted,
    )
    draw.text(
        (64, 540),
        "Small UI Scale (22px): Use WASD or arrows to walk, drag to look around. Hear the oak waterwheel?",
        font=f_tiny,
        fill=ink,
    )
    draw.text(
        (64, 595),
        "Pangram Check (30px): Pack my box with five dozen liquor jugs! Quick brown fox jumps over lazy dog.",
        font=f_small,
        fill=ink,
    )

    SPECIMEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    img.save(str(SPECIMEN_PATH))


if __name__ == "__main__":
    info = compile_fonts()
    render_specimen(info["ttf_path"])
    print(
        f"Compiled NikkoooPencil-Regular: {info['glyph_count']} glyphs ({info['mapped_chars']} codepoints) -> "
        f"TTF={info['ttf_path'].stat().st_size}B, OTF={info['otf_path'].stat().st_size}B, "
        f"WOFF2={info['woff2_path']}"
    )
