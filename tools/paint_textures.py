#!/usr/bin/env python3
"""
tools/paint_textures.py
=======================
Synthesizes rich 2048x2048 cold-press watercolor + dark-pencil (#2C221E) UV texture
atlases for Niko, Pip, Lumi, the Heart Village Landmarks, Terrain, and Seamless Paper Grain.
Every UV tile has multi-frequency wet-on-wet watercolor mottling, edge pigment pooling,
and crisp hand-drawn dark-pencil stitches, eyes, catchlights, eyespots, cobbles, and loaves.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

RGB = Tuple[int, int, int]
INK: RGB = (44, 34, 30)
INK_SOFT: RGB = (72, 58, 50)


def hex_rgb(h: str) -> RGB:
    s = h.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def multi_octave_watercolor_field(size: int, seed: int) -> Tuple[np.ndarray, np.ndarray]:
    """
    Returns (wash_mottle, paper_tooth) in [-1, +1] at (size, size), tileable via periodic FFT/upsampling.
    """
    rng = np.random.default_rng(seed)
    wash = np.zeros((size, size), dtype=np.float32)
    for grid, weight in [(8, 0.48), (18, 0.30), (42, 0.15), (96, 0.07)]:
        small = rng.normal(0.0, 1.0, (grid, grid)).astype(np.float32)
        # Tile borders for seamlessness
        pad = np.pad(small, 2, mode="wrap")
        up = cv2.resize(pad, (int(size * (grid + 4) / grid), int(size * (grid + 4) / grid)), interpolation=cv2.INTER_CUBIC)
        margin = int(size * 2 / grid)
        wash += weight * up[margin : margin + size, margin : margin + size]

    wash = np.clip(wash / (np.std(wash) * 2.1 + 1e-6), -1.0, 1.0)

    # Fine cold-press cotton tooth
    tooth_raw = rng.normal(0.0, 1.0, (size // 2, size // 2)).astype(np.float32)
    tooth = cv2.resize(tooth_raw, (size, size), interpolation=cv2.INTER_LINEAR)
    tooth = cv2.GaussianBlur(tooth, (3, 3), 0.7)
    tooth = np.clip(tooth / (np.std(tooth) * 2.4 + 1e-6), -1.0, 1.0)
    return wash, tooth


def fill_watercolor_tile(
    canvas: np.ndarray,
    wash_field: np.ndarray,
    tooth_field: np.ndarray,
    rect_uv: Tuple[float, float, float, float],
    base_hex: str,
    shade_hex: str,
    mottle_amp: float = 0.16,
    edge_pool: float = 0.18,
) -> Tuple[int, int, int, int]:
    """Paints a rectangular UV chart with wet-on-wet watercolor pigment & edge pooling."""
    H, W, _ = canvas.shape
    x0 = max(0, int(round(rect_uv[0] * W)))
    y0 = max(0, int(round(rect_uv[1] * H)))
    x1 = min(W, int(round(rect_uv[2] * W)))
    y1 = min(H, int(round(rect_uv[3] * H)))
    if x1 <= x0 or y1 <= y0:
        return (x0, y0, x1, y1)

    base = np.asarray(hex_rgb(base_hex), dtype=np.float32)
    shade = np.asarray(hex_rgb(shade_hex), dtype=np.float32)

    w_sub = wash_field[y0:y1, x0:x1, None]
    t_sub = tooth_field[y0:y1, x0:x1, None]

    # Subtle watercolor edge darkening near tile vertical/horizontal extremes
    yy = np.linspace(-1.0, 1.0, y1 - y0)[:, None, None]
    xx = np.linspace(-1.0, 1.0, x1 - x0)[None, :, None]
    rim = np.clip((xx * xx * 0.45 + yy * yy * 0.55), 0.0, 1.0)

    mix_t = np.clip(0.32 + mottle_amp * w_sub + edge_pool * rim + 0.05 * t_sub, 0.0, 1.0)
    col = (1.0 - mix_t) * base + mix_t * shade
    # Warm cold-press paper highlight lift
    col += 5.5 * t_sub
    canvas[y0:y1, x0:x1] = np.clip(col, 0, 255).astype(np.uint8)
    return (x0, y0, x1, y1)


def draw_dashed_line(
    draw: ImageDraw.ImageDraw,
    p0: Tuple[float, float],
    p1: Tuple[float, float],
    color: RGB,
    width: int = 3,
    dash: float = 14.0,
    gap: float = 10.0,
) -> None:
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    dist = math.hypot(dx, dy)
    if dist < 1e-3:
        return
    ux, uy = dx / dist, dy / dist
    s = 0.0
    while s < dist:
        e = min(dist, s + dash)
        draw.line([(p0[0] + ux * s, p0[1] + uy * s), (p0[0] + ux * e, p0[1] + uy * e)], fill=color, width=width)
        s += dash + gap


def paint_niko_atlas(out_dir: Path, wash: np.ndarray, tooth: np.ndarray) -> Path:
    """
    2048x2048 UV layout for Niko (Patchwork Explorer):
      Row 0 (v 0.00..0.34): Face [0.00..0.50], Beanie [0.50..0.80], Hair [0.80..1.00]
      Row 1 (v 0.34..0.68): Chore Coat [0.00..0.50], Coral Pocket [0.50..0.75], Shirt/Skin [0.75..1.00]
      Row 2 (v 0.68..1.00): Patchwork Pants [0.00..0.46], Olive Boots [0.46..0.72], Backpack/Tools/Brass [0.72..1.00]
    """
    S = 2048
    canvas = np.full((S, S, 3), hex_rgb("#F3E8D4"), dtype=np.uint8)

    # 1. Face (warm golden-tan skin, clean luminous finish)
    fx0, fy0, fx1, fy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.0, 0.50, 0.34), "#EBB68C", "#D4966A", 0.09, 0.08)
    # 2. Bright Warm Mustard Folded Beanie (#E8AD43 crown, #D19229 ribbed brim!)
    bx0, by0, bx1, by1 = fill_watercolor_tile(canvas, wash, tooth, (0.50, 0.0, 0.80, 0.34), "#EEB448", "#D4942A", 0.12, 0.10)
    # 3. Tousled Dark-Brown Hair
    hx0, hy0, hx1, hy1 = fill_watercolor_tile(canvas, wash, tooth, (0.80, 0.0, 1.00, 0.34), "#462E22", "#2C1B14", 0.14, 0.12)
    # 4. Stonewashed Indigo Chore Coat
    cx0, cy0, cx1, cy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.34, 0.50, 0.68), "#4B739B", "#335376", 0.16, 0.14)
    # 5. Vibrant Quilted Coral Patch Pocket
    px0, py0, px1, py1 = fill_watercolor_tile(canvas, wash, tooth, (0.50, 0.34, 0.75, 0.68), "#EC8575", "#CC6355", 0.12, 0.12)
    # 6. Cream Tee + Warm Hands
    fill_watercolor_tile(canvas, wash, tooth, (0.75, 0.34, 1.00, 0.51), "#F3EAD6", "#D6C4A6", 0.12, 0.14)
    fill_watercolor_tile(canvas, wash, tooth, (0.75, 0.51, 1.00, 0.68), "#E2A376", "#C27E54", 0.12, 0.14)
    # 7. Patchwork Rolled-Cuff Trousers
    tx0, ty0, tx1, ty1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.68, 0.46, 1.00), "#CBB693", "#9F8867", 0.18, 0.16)
    # 8. Olive Laced Boots
    ox0, oy0, ox1, oy1 = fill_watercolor_tile(canvas, wash, tooth, (0.46, 0.68, 0.72, 1.00), "#68784E", "#465334", 0.18, 0.22)
    # 9. Backpack, Pencil, Wood Awl, Brass Cogwheel
    fill_watercolor_tile(canvas, wash, tooth, (0.72, 0.68, 0.88, 0.86), "#8D6843", "#64462A", 0.18, 0.20)
    fill_watercolor_tile(canvas, wash, tooth, (0.88, 0.68, 1.00, 0.86), "#DFB353", "#A97D2B", 0.16, 0.18)
    fill_watercolor_tile(canvas, wash, tooth, (0.72, 0.86, 0.86, 1.00), "#ECC444", "#C69824", 0.12, 0.14)
    fill_watercolor_tile(canvas, wash, tooth, (0.86, 0.86, 1.00, 1.00), "#F5ECD8", "#D5C5A8", 0.10, 0.12)

    img = Image.fromarray(canvas)
    draw = ImageDraw.Draw(img, "RGBA")

    # --- Face Details (centered at u=0.5 of Face tile -> x = fx0 + 0.5*(fx1-fx0)) ---
    fcx = 0.5 * (fx0 + fx1)
    fw = fx1 - fx0
    fh = fy1 - fy0
    eye_y = fy0 + 0.47 * fh
    eye_dx = 0.105 * fw

    # Rosy watercolor cheek blushes + subtle diagonal blush hatch lines (like final/01.jpg!)
    for sign in (-1, +1):
        bx = fcx + sign * 0.145 * fw
        by = fy0 + 0.58 * fh
        draw.ellipse([bx - 56, by - 32, bx + 56, by + 32], fill=(224, 108, 92, 96))
        draw.ellipse([bx - 38, by - 20, bx + 38, by + 20], fill=(224, 98, 84, 72))
        for k in range(-2, 3):
            draw.line(
                [(bx + k * 12 - 5, by + 10), (bx + k * 12 + 6, by - 8)],
                fill=(186, 78, 66, 130),
                width=3,
            )

    # Expressive arched dark-brown eyebrows, warm chestnut eyes, white catchlights
    for sign in (-1, +1):
        ex = fcx + sign * eye_dx
        # Brow
        draw.arc(
            [ex - 42, eye_y - 78, ex + 42, eye_y - 18],
            start=200 if sign < 0 else 190,
            end=350 if sign < 0 else 340,
            fill=(52, 34, 26, 245),
            width=10,
        )
        # Sclera warm cream rim
        draw.ellipse([ex - 31, eye_y - 36, ex + 31, eye_y + 36], fill=(252, 246, 236, 255))
        # Iris warm dark chestnut
        ix = ex - sign * 3
        draw.ellipse([ix - 23, eye_y - 30, ix + 23, eye_y + 30], fill=(64, 38, 26, 255))
        draw.ellipse([ix - 14, eye_y - 19, ix + 14, eye_y + 19], fill=(32, 18, 14, 255))
        # Crisp dual catchlights
        draw.ellipse([ix - 12, eye_y - 20, ix - 1, eye_y - 8], fill=(255, 253, 248, 255))
        draw.ellipse([ix + 4, eye_y + 6, ix + 11, eye_y + 13], fill=(255, 250, 240, 215))
        # Upper lash pencil line
        draw.arc([ex - 34, eye_y - 38, ex + 34, eye_y + 24], start=192, end=348, fill=(38, 24, 20, 255), width=7)

    # Cute nose bridge warm shadow & gentle confident smile
    ny = fy0 + 0.56 * fh
    draw.arc([fcx - 18, ny - 8, fcx + 18, ny + 18], start=15, end=165, fill=(162, 98, 68, 210), width=5)
    sy = fy0 + 0.67 * fh
    draw.arc([fcx - 46, sy - 26, fcx + 48, sy + 22], start=14, end=164, fill=(68, 38, 30, 245), width=6)

    # --- Beanie ribbed knit lines ---
    for x in range(bx0 + 24, bx1 - 16, 26):
        draw.line([(x, by0 + int(0.56 * (by1 - by0))), (x + 4, by1 - 12)], fill=(142, 88, 24, 155), width=4)
    draw.line([(bx0 + 8, by0 + int(0.56 * (by1 - by0))), (bx1 - 8, by0 + int(0.56 * (by1 - by0)))], fill=(92, 56, 18, 210), width=6)

    # --- Hair strand ink strokes ---
    for x in range(hx0 + 16, hx1 - 12, 20):
        draw.line([(x, hy0 + 16), (x - 8, hy1 - 16)], fill=(28, 18, 14, 190), width=4)

    # --- Chore Coat seams, buttons & rolled cuff ---
    ccx = 0.5 * (cx0 + cx1)
    # Front placket opening & horn buttons
    draw.rectangle([ccx - 36, cy0 + 24, ccx + 36, cy1 - 12], fill=(240, 230, 208, 235))
    draw.line([(ccx - 38, cy0 + 20), (ccx - 38, cy1 - 12)], fill=(38, 30, 28, 230), width=5)
    draw.line([(ccx + 38, cy0 + 20), (ccx + 38, cy1 - 12)], fill=(38, 30, 28, 230), width=5)
    draw_dashed_line(draw, (ccx - 52, cy0 + 28), (ccx - 52, cy1 - 20), (36, 48, 66), width=3)
    draw_dashed_line(draw, (ccx + 52, cy0 + 28), (ccx + 52, cy1 - 20), (36, 48, 66), width=3)
    for by in np.linspace(cy0 + 130, cy1 - 95, 4):
        draw.ellipse([ccx - 62, by - 11, ccx - 40, by + 11], fill=(96, 68, 44, 255), outline=(38, 28, 24, 255), width=3)
    # Bottom stitched hem
    draw_dashed_line(draw, (cx0 + 12, cy1 - 28), (cx1 - 12, cy1 - 28), (32, 44, 62), width=4)

    # --- Coral Quilted Diamond Pocket ---
    step_q = 44
    for d in range(-400, 600, step_q):
        draw.line([(px0 + max(0, d), py0), (px0 + min(px1 - px0, d + 340), py1)], fill=(152, 66, 58, 175), width=3)
        draw.line([(px0 + max(0, d), py1), (px0 + min(px1 - px0, d + 340), py0)], fill=(152, 66, 58, 175), width=3)
    draw.rectangle([px0 + 10, py0 + 10, px1 - 10, py1 - 10], outline=(62, 36, 32, 210), width=5)

    # --- Patchwork Trousers (authentic plaid blue, coral, olive-sage & tan patches with hand-stitches!) ---
    tw, th_p = tx1 - tx0, ty1 - ty0
    patches = [
        (tx0 + int(0.06 * tw), ty0 + int(0.10 * th_p), tx0 + int(0.46 * tw), ty0 + int(0.48 * th_p), (108, 138, 162, 235), True),
        (tx0 + int(0.52 * tw), ty0 + int(0.14 * th_p), tx0 + int(0.92 * tw), ty0 + int(0.50 * th_p), (222, 126, 114, 235), False),
        (tx0 + int(0.14 * tw), ty0 + int(0.44 * th_p), tx0 + int(0.54 * tw), ty0 + int(0.78 * th_p), (138, 154, 104, 235), False),
        (tx0 + int(0.56 * tw), ty0 + int(0.52 * th_p), tx0 + int(0.90 * tw), ty0 + int(0.80 * th_p), (112, 142, 166, 235), True),
    ]
    for xA, yA, xB, yB, col, is_plaid in patches:
        draw.rounded_rectangle([xA, yA, xB, yB], radius=12, fill=col, outline=(52, 42, 36, 225), width=4)
        if is_plaid:
            for gx in range(xA + 22, xB, 30):
                draw.line([(gx, yA + 4), (gx, yB - 4)], fill=(68, 92, 116, 130), width=4)
            for gy in range(yA + 22, yB, 30):
                draw.line([(xA + 4, gy), (xB - 4, gy)], fill=(68, 92, 116, 130), width=4)
        # Hand-sewn cross stitches around patch edges
        for sx in range(xA + 18, xB - 12, 28):
            draw.line([(sx, yA - 6), (sx, yA + 7)], fill=(52, 38, 32, 220), width=3)
            draw.line([(sx, yB - 7), (sx, yB + 6)], fill=(52, 38, 32, 220), width=3)
    # Rolled lighter-tan trouser cuff at bottom
    draw.rectangle([tx0, ty1 - int(0.15 * th_p), tx1, ty1], fill=(224, 206, 176, 245), outline=(58, 46, 38, 230), width=4)

    # --- Olive Laced Boots ---
    ocx = 0.5 * (ox0 + ox1)
    for ly in range(oy0 + 70, oy1 - 120, 42):
        draw.line([(ocx - 42, ly), (ocx + 42, ly + 26)], fill=(44, 36, 28, 240), width=5)
        draw.line([(ocx + 42, ly), (ocx - 42, ly + 26)], fill=(44, 36, 28, 240), width=5)
        draw.ellipse([ocx - 48, ly - 5, ocx - 36, ly + 7], fill=(36, 30, 24, 255))
        draw.ellipse([ocx + 36, ly - 5, ocx + 48, ly + 7], fill=(36, 30, 24, 255))
    draw.rectangle([ox0, oy1 - 54, ox1, oy1], fill=(64, 72, 50, 255), outline=(38, 32, 26, 245), width=4)

    out_path = out_dir / "niko_watercolor.png"
    img.save(str(out_path))
    return out_path


def paint_pip_atlas(out_dir: Path, wash: np.ndarray, tooth: np.ndarray) -> Path:
    """
    2048x2048 UV layout for Pip (Curious Seed Mouse):
      - Body [0.00, 0.00, 0.55, 0.52]: sage-teal dorsal + soft cream belly + terracotta/ochre spots!
      - Head [0.55, 0.00, 1.00, 0.45]: sage-teal + cream muzzle + expressive eyes + pink nose + forehead spots!
      - Leaf Ears [0.00, 0.52, 0.50, 0.82]: botanical leaf venation (peach inner, sage outer)
      - Ringed Tail [0.50, 0.45, 0.78, 0.82]: warm rosy-tan with ringed ink bands
      - Monocle/Brass/Mossy Stone [0.78, 0.45, 1.00, 1.00] & Paws [0.00, 0.82, 0.50, 1.00]
    """
    S = 2048
    canvas = np.full((S, S, 3), hex_rgb("#78A296"), dtype=np.uint8)

    bx0, by0, bx1, by1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.0, 0.55, 0.52), "#7EA89C", "#567E74", 0.20, 0.16)
    hx0, hy0, hx1, hy1 = fill_watercolor_tile(canvas, wash, tooth, (0.55, 0.0, 1.00, 0.45), "#82ACA0", "#5A8278", 0.18, 0.14)
    ex0, ey0, ex1, ey1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.52, 0.50, 0.82), "#9BB382", "#6F885A", 0.18, 0.18)
    rx0, ry0, rx1, ry1 = fill_watercolor_tile(canvas, wash, tooth, (0.50, 0.45, 0.78, 0.82), "#DCB6A0", "#B28772", 0.14, 0.16)
    # Paws, twig, brass, glass lens, mossy stone
    fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.82, 0.50, 1.00), "#DFB29E", "#B68572", 0.14, 0.16)
    fill_watercolor_tile(canvas, wash, tooth, (0.78, 0.45, 1.00, 0.64), "#DFB452", "#A97E2A", 0.16, 0.18)  # Brass
    fill_watercolor_tile(canvas, wash, tooth, (0.78, 0.64, 1.00, 0.82), "#7C583A", "#523822", 0.18, 0.18)  # Twig
    sx0, sy0, sx1, sy1 = fill_watercolor_tile(canvas, wash, tooth, (0.50, 0.82, 1.00, 1.00), "#9BA090", "#6C7264", 0.20, 0.20)  # Moss stone

    img = Image.fromarray(canvas)
    draw = ImageDraw.Draw(img, "RGBA")

    # Soft spotless warm cream belly centered at front (u = 0.5 of Body tile!)
    bcx = 0.5 * (bx0 + bx1)
    bw, bh = bx1 - bx0, by1 - by0
    for r_scale, alpha in [(1.0, 140), (0.88, 210), (0.76, 255)]:
        draw.ellipse(
            [
                bcx - 0.26 * bw * r_scale,
                by0 + 0.10 * bh,
                bcx + 0.26 * bw * r_scale,
                by1 - 0.02 * bh,
            ],
            fill=(248, 240, 220, alpha),
        )

    # Terracotta & ochre spots strictly on Pip's dorsal back (near u=0.08 and u=0.92, far from belly!)
    spots = [
        (bx0 + 0.08 * bw, by0 + 0.34 * bh, 64, 96, (216, 112, 72, 225)),
        (bx1 - 0.08 * bw, by0 + 0.38 * bh, 62, 92, (216, 112, 72, 225)),
        (bx0 + 0.13 * bw, by0 + 0.62 * bh, 42, 52, (236, 174, 66, 220)),
        (bx1 - 0.13 * bw, by0 + 0.60 * bh, 40, 50, (216, 112, 72, 220)),
    ]
    for sx, sy, rx, ry, col in spots:
        draw.ellipse([sx - rx, sy - ry, sx + rx, sy + ry], fill=col, outline=(96, 62, 46, 130), width=3)

    # Pip's Head: cream cheeks/muzzle + terracotta forehead blaze + dark curious eyes + pink nose
    hcx = 0.5 * (hx0 + hx1)
    hw, hh = hx1 - hx0, hy1 - hy0
    draw.ellipse([hcx - 0.24 * hw, hy0 + 0.46 * hh, hcx + 0.24 * hw, hy1 - 0.04 * hh], fill=(246, 236, 214, 235))
    # Forehead terracotta & ochre spots
    draw.ellipse([hcx - 48, hy0 + 0.12 * hh, hcx + 48, hy0 + 0.30 * hh], fill=(216, 114, 74, 225))
    draw.ellipse([hcx - 88, hy0 + 0.25 * hh, hcx - 56, hy0 + 0.33 * hh], fill=(234, 174, 68, 220))
    draw.ellipse([hcx + 56, hy0 + 0.25 * hh, hcx + 88, hy0 + 0.33 * hh], fill=(234, 174, 68, 220))

    # Eyes & rosy blushes
    ey = hy0 + 0.48 * hh
    for sign in (-1, +1):
        ex = hcx + sign * 0.125 * hw
        draw.ellipse([ex - 42, ey + 18, ex + 42, ey + 56], fill=(228, 138, 120, 110))
        draw.ellipse([ex - 30, ey - 32, ex + 30, ey + 32], fill=(252, 248, 238, 255))
        draw.ellipse([ex - 21, ey - 24, ex + 21, ey + 24], fill=(42, 28, 24, 255))
        draw.ellipse([ex - 11, ey - 16, ex + 1, ey - 4], fill=(255, 254, 248, 255))
        draw.ellipse([ex + 4, ey + 5, ex + 10, ey + 11], fill=(255, 250, 240, 210))

    # Cute pink nose & mouth
    ny = hy0 + 0.60 * hh
    draw.polygon([(hcx - 22, ny - 10), (hcx + 22, ny - 10), (hcx, ny + 14)], fill=(222, 136, 128, 255), outline=(78, 48, 44, 235))
    draw.line([(hcx, ny + 14), (hcx, ny + 34)], fill=(72, 46, 42, 230), width=4)
    draw.arc([hcx - 28, ny + 16, hcx + 28, ny + 48], start=20, end=160, fill=(72, 46, 42, 230), width=4)

    # Botanical Leaf Ears (warm peachy inner + midrib & lateral leaf veins!)
    ecx = 0.5 * (ex0 + ex1)
    ew, eh = ex1 - ex0, ey1 - ey0
    draw.ellipse([ecx - 0.28 * ew, ey0 + 0.14 * eh, ecx + 0.28 * ew, ey1 - 0.08 * eh], fill=(232, 192, 158, 215))
    draw.line([(ecx, ey1 - 24), (ecx, ey0 + 28)], fill=(116, 98, 68, 215), width=6)
    for k in range(1, 6):
        vy = ey1 - k * (eh * 0.15)
        draw.line([(ecx, vy), (ecx - 115, vy - 56)], fill=(124, 106, 74, 180), width=4)
        draw.line([(ecx, vy), (ecx + 115, vy - 56)], fill=(124, 106, 74, 180), width=4)

    # Ringed Tail ink bands
    for ty in range(ry0 + 24, ry1 - 18, 30):
        draw.arc([rx0 + 12, ty - 8, rx1 - 12, ty + 14], start=10, end=170, fill=(116, 78, 64, 175), width=4)

    # Lush green moss patch on river stone
    scx, scy = 0.5 * (sx0 + sx1), 0.5 * (sy0 + sy1)
    for dx, dy, r_m in [(-45, -20, 68), (30, -28, 56), (0, 16, 62)]:
        draw.ellipse([scx + dx - r_m, scy + dy - r_m, scx + dx + r_m, scy + dy + r_m], fill=(112, 146, 72, 225))

    out_path = out_dir / "pip_watercolor.png"
    img.save(str(out_path))
    return out_path


def paint_lumi_atlas(out_dir: Path, wash: np.ndarray, tooth: np.ndarray) -> Path:
    """
    2048x2048 UV layout for Lumi (Lantern Moth Girl):
      - Rosy Freckled Face [0.00, 0.00, 0.45, 0.34]
      - Dusty-Plum Pixie Hood & Cloak [0.45, 0.00, 1.00, 0.38]
      - Moth Wing Inner Artwork (ochre-amber + eyespots + slate-blue scalloped margin!) [0.00, 0.38, 0.56, 0.76]
      - Feathery Peach Antennae & Blonde Hair [0.56, 0.38, 1.00, 0.66]
      - Slate-Blue Tunic, Cream Envelope Satchel, Caramel Boots, Glowing Brass Key [v 0.66..1.00]
    """
    S = 2048
    canvas = np.full((S, S, 3), hex_rgb("#7D5A75"), dtype=np.uint8)

    fx0, fy0, fx1, fy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.0, 0.45, 0.38), "#F6CEAC", "#DBA480", 0.12, 0.12)
    px0, py0, px1, py1 = fill_watercolor_tile(canvas, wash, tooth, (0.45, 0.0, 1.00, 0.38), "#835E7A", "#5B3E54", 0.20, 0.20)
    wx0, wy0, wx1, wy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.38, 0.56, 0.76), "#EEA85B", "#C87838", 0.20, 0.16)
    ax0, ay0, ax1, ay1 = fill_watercolor_tile(canvas, wash, tooth, (0.56, 0.38, 0.80, 0.66), "#E89E7B", "#BF6E50", 0.16, 0.16)
    fill_watercolor_tile(canvas, wash, tooth, (0.80, 0.38, 1.00, 0.66), "#E4BE78", "#B88E4A", 0.16, 0.16)  # Blonde bangs
    # Slate-blue tunic, Cream satchel, Caramel laced boots, Ornate brass key
    fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.76, 0.32, 1.00), "#5F7E96", "#3E586E", 0.18, 0.18)
    sx0, sy0, sx1, sy1 = fill_watercolor_tile(canvas, wash, tooth, (0.32, 0.76, 0.60, 1.00), "#F2E6CA", "#CEBC98", 0.14, 0.16)
    bx0, by0, bx1, by1 = fill_watercolor_tile(canvas, wash, tooth, (0.60, 0.66, 0.82, 1.00), "#CB7335", "#964C1E", 0.18, 0.20)
    fill_watercolor_tile(canvas, wash, tooth, (0.82, 0.66, 1.00, 1.00), "#ECC054", "#B88928", 0.14, 0.16)

    img = Image.fromarray(canvas)
    draw = ImageDraw.Draw(img, "RGBA")

    # --- Lumi's Face: warm amber eyes, freckles across nose/cheeks, cheerful smile ---
    fcx = 0.5 * (fx0 + fx1)
    fw, fh = fx1 - fx0, fy1 - fy0
    ey = fy0 + 0.47 * fh
    for sign in (-1, +1):
        ex = fcx + sign * 0.11 * fw
        draw.ellipse([ex - 52, ey + 20, ex + 52, ey + 56], fill=(232, 128, 108, 95))
        draw.arc([ex - 38, ey - 68, ex + 38, ey - 16], start=198, end=342, fill=(124, 82, 42, 235), width=8)
        draw.ellipse([ex - 30, ey - 33, ex + 30, ey + 33], fill=(254, 249, 240, 255))
        draw.ellipse([ex - 21, ey - 25, ex + 21, ey + 25], fill=(138, 86, 38, 255))
        draw.ellipse([ex - 12, ey - 15, ex + 12, ey + 15], fill=(42, 24, 18, 255))
        draw.ellipse([ex - 11, ey - 17, ex - 1, ey - 6], fill=(255, 254, 248, 255))
        draw.arc([ex - 32, ey - 35, ex + 32, ey + 22], start=190, end=350, fill=(46, 28, 24, 255), width=6)

    # Cute nose & freckles
    rng = np.random.default_rng(19)
    for _ in range(28):
        fx_pt = fcx + float(rng.uniform(-0.18 * fw, 0.18 * fw))
        fy_pt = ey + float(rng.uniform(18, 54))
        draw.ellipse([fx_pt - 3, fy_pt - 3, fx_pt + 3, fy_pt + 3], fill=(182, 106, 72, 185))
    sy = fy0 + 0.66 * fh
    draw.chord([fcx - 38, sy - 20, fcx + 38, sy + 28], start=8, end=172, fill=(198, 94, 82, 235), outline=(64, 36, 32, 245), width=5)

    # --- Dusty-Plum Cloak folkloric trim & slate-blue hem ---
    draw.rectangle([px0, py1 - 56, px1, py1], fill=(96, 126, 150, 235))
    for mx in range(px0 + 48, px1 - 48, 92):
        draw.ellipse([mx - 22, py1 - 120, mx + 22, py1 - 72], outline=(188, 146, 166, 165), width=4)

    # --- Moth Wing Inner Pattern (concentric eyespots, dark veins, slate-blue scalloped border!) ---
    ww, wh = wx1 - wx0, wy1 - wy0
    # Slate-blue bottom trailing margin (v near 1.0 of wing tile)
    draw.rectangle([wx0, wy1 - int(0.18 * wh), wx1, wy1], fill=(92, 122, 146, 245))
    draw.line([(wx0, wy1 - int(0.18 * wh)), (wx1, wy1 - int(0.18 * wh))], fill=(58, 44, 42, 220), width=6)
    # Wing veins radiating from root (wx0, wy0)
    for target_u in [0.25, 0.48, 0.70, 0.90]:
        draw.line(
            [(wx0 + 18, wy0 + 24), (wx0 + int(target_u * ww), wy1 - int(0.18 * wh))],
            fill=(96, 58, 44, 175),
            width=5,
        )
    # Two iconic emperor-moth eyespots
    for eu, ev, rad in [(0.42, 0.46, 86), (0.74, 0.54, 72)]:
        ex_pt = wx0 + eu * ww
        ey_pt = wy0 + ev * wh
        draw.ellipse([ex_pt - rad, ey_pt - rad, ex_pt + rad, ey_pt + rad], fill=(92, 66, 78, 225))
        draw.ellipse([ex_pt - rad * 0.72, ey_pt - rad * 0.72, ex_pt + rad * 0.72, ey_pt + rad * 0.72], fill=(242, 214, 166, 240))
        draw.ellipse([ex_pt - rad * 0.44, ey_pt - rad * 0.44, ex_pt + rad * 0.44, ey_pt + rad * 0.44], fill=(56, 38, 42, 250))
        draw.ellipse([ex_pt - rad * 0.22, ey_pt - rad * 0.22, ex_pt - 2, ey_pt - 2], fill=(255, 248, 232, 245))

    # --- Feathery Moth Antenna herringbone strokes ---
    acx = 0.5 * (ax0 + ax1)
    draw.line([(acx, ay1 - 16), (acx, ay0 + 16)], fill=(122, 68, 48, 230), width=8)
    for fy in range(ay0 + 28, ay1 - 24, 24):
        draw.line([(acx, fy), (ax0 + 24, fy - 22)], fill=(138, 78, 56, 195), width=4)
        draw.line([(acx, fy), (ax1 - 24, fy - 22)], fill=(138, 78, 56, 195), width=4)

    # --- Cream Envelope Satchel flap & clasp ---
    scx = 0.5 * (sx0 + sx1)
    draw.polygon([(sx0 + 18, sy0 + 24), (sx1 - 18, sy0 + 24), (scx, sy0 + int(0.56 * (sy1 - sy0)))], outline=(78, 62, 46, 235), width=5)
    draw.polygon([(scx - 16, sy0 + int(0.48 * (sy1 - sy0))), (scx + 16, sy0 + int(0.48 * (sy1 - sy0))), (scx, sy0 + int(0.58 * (sy1 - sy0)))], fill=(218, 174, 82, 255), outline=(68, 50, 34, 235))

    # --- Caramel Laced Boots ---
    bcx = 0.5 * (bx0 + bx1)
    for ly in range(by0 + 80, by1 - 120, 42):
        draw.line([(bcx - 38, ly), (bcx + 38, ly + 24)], fill=(58, 34, 22, 240), width=5)
        draw.line([(bcx + 38, ly), (bcx - 38, ly + 24)], fill=(58, 34, 22, 240), width=5)

    out_path = out_dir / "lumi_watercolor.png"
    img.save(str(out_path))
    return out_path


def paint_landmarks_atlas(out_dir: Path, wash: np.ndarray, tooth: np.ndarray, ttf_path: Path) -> Path:
    """
    2048x2048 UV atlas shared across Bakery Cottage, Waterwheel Mill, Stone Arch Gate, and Trailhead Sign:
      - Cream Plaster Wall [0.00, 0.00, 0.45, 0.34]
      - Golden-Ochre Mossy Thatch Roof [0.45, 0.00, 1.00, 0.34]
      - Weathered Oak Timber & Wet Paddle Wood [0.00, 0.34, 0.45, 0.68]
      - Mortared Dry-Stone Masonry [0.45, 0.34, 1.00, 0.68]
      - Striped Bakery Awning [0.00, 0.68, 0.26, 0.86]
      - Warm Glowing Bakery Window & Golden Loaves [0.26, 0.68, 0.54, 0.88]
      - Arched Oak Door & Wrought Hinges [0.54, 0.68, 0.76, 1.00]
      - Brass/Copper/Sketchbook Pages [0.76, 0.68, 1.00, 0.86]
      - Hand-Lettered Wooden Signboards [0.00, 0.88, 0.54, 1.00] & [0.76, 0.86, 1.00, 1.00]
    """
    S = 2048
    canvas = np.full((S, S, 3), hex_rgb("#F3E7D3"), dtype=np.uint8)

    pl0, pt0, pl1, pt1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.0, 0.45, 0.34), "#FBF3E2", "#E8D8BC", 0.14, 0.10)
    th0, ty0, th1, ty1 = fill_watercolor_tile(canvas, wash, tooth, (0.45, 0.0, 1.00, 0.34), "#DBA058", "#AE7436", 0.18, 0.14)
    wk0, wy0, wk1, wy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.34, 0.45, 0.68), "#A47147", "#7D5230", 0.16, 0.12)
    st0, sy0, st1, sy1 = fill_watercolor_tile(canvas, wash, tooth, (0.45, 0.34, 1.00, 0.68), "#CFC7B6", "#A99F8E", 0.14, 0.10)
    aw0, ay0, aw1, ay1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.68, 0.26, 0.88), "#FAF2E0", "#EADBC0", 0.10, 0.08)
    bw0, by0, bw1, by1 = fill_watercolor_tile(canvas, wash, tooth, (0.26, 0.68, 0.54, 0.88), "#FFE6A3", "#E8AA50", 0.12, 0.12)
    dr0, dy0, dr1, dy1 = fill_watercolor_tile(canvas, wash, tooth, (0.54, 0.68, 0.76, 1.00), "#A8764B", "#7C5230", 0.14, 0.14)
    fill_watercolor_tile(canvas, wash, tooth, (0.76, 0.68, 0.90, 0.86), "#DFB250", "#A57928", 0.16, 0.18)  # Brass/copper
    fill_watercolor_tile(canvas, wash, tooth, (0.90, 0.68, 1.00, 0.86), "#FAF2E0", "#DFD0B4", 0.10, 0.12)  # Sketchbook pages
    sg0, sgy0, sg1, sgy1 = fill_watercolor_tile(canvas, wash, tooth, (0.0, 0.88, 0.54, 1.00), "#BA9162", "#8D663E", 0.16, 0.18)
    sg2x0, sg2y0, sg2x1, sg2y1 = fill_watercolor_tile(canvas, wash, tooth, (0.76, 0.86, 1.00, 1.00), "#789656", "#506A38", 0.18, 0.18)  # Foliage/moss accent

    img = Image.fromarray(canvas)
    draw = ImageDraw.Draw(img, "RGBA")
    rng = np.random.default_rng(104)

    # Plaster subtle exposed stone patches
    for _ in range(18):
        rx = int(rng.integers(pl0 + 40, pl1 - 80))
        ry = int(rng.integers(pt0 + 40, pt1 - 60))
        draw.rounded_rectangle([rx, ry, rx + 58, ry + 30], radius=10, fill=(202, 186, 162, 135), outline=(120, 104, 88, 110), width=2)

    # Golden Thatch straw strokes + mossy eaves patches!
    for _ in range(520):
        sx = int(rng.integers(th0 + 8, th1 - 8))
        sy = int(rng.integers(ty0 + 8, ty1 - 32))
        col = (122, 78, 36, 155) if rng.random() > 0.3 else (232, 182, 108, 145)
        draw.line([(sx, sy), (sx + int(rng.integers(-8, 9)), sy + 36)], fill=col, width=3)
    for _ in range(14):
        mx = int(rng.integers(th0 + 60, th1 - 60))
        my = int(rng.integers(ty0 + 40, ty1 - 60))
        mr = int(rng.integers(36, 84))
        draw.ellipse([mx - mr, my - mr * 0.6, mx + mr, my + mr * 0.6], fill=(116, 148, 76, 195))

    # Oak Timber planks & grain lines + dark water-moss stain along bottom
    draw.rectangle([wk0, wy1 - 110, wk1, wy1], fill=(68, 86, 70, 115))
    for px in range(wk0 + 64, wk1, 74):
        draw.line([(px, wy0), (px, wy1)], fill=(48, 32, 20, 205), width=4)
    for _ in range(180):
        gx = int(rng.integers(wk0 + 6, wk1 - 6))
        gy = int(rng.integers(wy0 + 10, wy1 - 70))
        draw.line([(gx, gy), (gx + 2, gy + 58)], fill=(66, 44, 28, 130), width=2)

    # Mortared Warm Sandstone/Limestone Wall cobbles (soft taupe mortar, zero harsh black!)
    row_h = 56
    row_idx = 0
    for cy in range(sy0 + 12, sy1 - 24, row_h):
        offset_x = 44 if (row_idx % 2) else 0
        row_idx += 1
        cx = st0 + 12 + offset_x
        while cx < st1 - 58:
            cw = int(rng.integers(72, 132))
            tone = int(rng.integers(-14, 18))
            scol = (206 + tone, 198 + tone, 184 + tone, 240)
            draw.rounded_rectangle(
                [cx, cy, min(st1 - 12, cx + cw), cy + row_h - 7],
                radius=15,
                fill=scol,
                outline=(138, 128, 114, 210),
                width=3,
            )
            cx += cw + 8

    # Striped Coral-and-Cream Bakery Awning
    stripe_w = 54
    for i, sx in enumerate(range(aw0, aw1, stripe_w)):
        if i % 2 == 0:
            draw.rectangle([sx, ay0, min(aw1, sx + stripe_w), ay1], fill=(214, 104, 84, 235))
    draw.line([(aw0, ay1 - 14), (aw1, ay1 - 14)], fill=(58, 38, 34, 220), width=5)

    # Glowing Bakery Hearth Oven + Golden Bread Loaves + Warm Firebrick Arch
    bww, bwh = bw1 - bw0, by1 - by0
    # Warm firebrick arch surround + incandescent amber-gold bread-oven glow!
    draw.rectangle([bw0, by0, bw1, by1], fill=(138, 72, 44, 255))
    for by_row in range(by0 + 10, by1 - 10, 34):
        for bx_col in range(bw0 + 10, bw1 - 40, 68):
            draw.rounded_rectangle([bx_col, by_row, bx_col + 60, by_row + 26], radius=6, fill=(166, 86, 52, 220), outline=(88, 44, 28, 210), width=2)
    draw.chord([bw0 + 26, by0 + 18, bw1 - 26, by1 + 90], start=180, end=360, fill=(246, 162, 66, 255), outline=(76, 42, 26, 255), width=8)
    draw.ellipse([bw0 + 58, by0 + 44, bw1 - 58, by1 - 24], fill=(255, 232, 148, 245))
    draw.ellipse([bw0 + 96, by0 + 78, bw1 - 96, by1 - 36], fill=(255, 248, 204, 245))
    # Oak baker's shelf & crusty golden scored loaves visible inside hearth nook
    shelf_y = by0 + int(0.74 * bwh)
    draw.rectangle([bw0 + 18, shelf_y, bw1 - 18, shelf_y + 22], fill=(118, 74, 42, 255), outline=(58, 36, 22, 245), width=3)
    for lx in [bw0 + int(0.24 * bww), bw0 + int(0.50 * bww), bw0 + int(0.76 * bww)]:
        draw.ellipse([lx - 56, shelf_y - 52, lx + 56, shelf_y + 8], fill=(226, 148, 58, 255), outline=(68, 42, 26, 245), width=4)
        draw.line([(lx - 24, shelf_y - 36), (lx - 8, shelf_y - 20)], fill=(138, 76, 26, 230), width=4)
        draw.line([(lx + 4, shelf_y - 38), (lx + 20, shelf_y - 22)], fill=(138, 76, 26, 230), width=4)

    # Arched Oak Door planks, iron strap hinges & brass ring handle
    for px in range(dr0 + 52, dr1 - 16, 56):
        draw.line([(px, dy0 + 12), (px, dy1 - 12)], fill=(52, 34, 22, 225), width=4)
    for hy in [dy0 + 130, dy1 - 150]:
        draw.rounded_rectangle([dr0 + 14, hy - 12, dr0 + 210, hy + 12], radius=6, fill=(56, 52, 50, 245))
    draw.ellipse([dr1 - 88, 0.5 * (dy0 + dy1) - 18, dr1 - 52, 0.5 * (dy0 + dy1) + 18], outline=(222, 178, 82, 255), width=7)

    # Hand-Lettered Carved Honey-Oak Signboards ("The Winding Village" & "Projects · Curiosity · Lake ->")!
    # UV_SIGN_TOP = (0.02, 0.89, 0.52, 0.94), UV_SIGN_BOT = (0.02, 0.945, 0.52, 0.995)
    top_box = (int(0.02 * S), int(0.89 * S), int(0.52 * S), int(0.94 * S))
    bot_box = (int(0.02 * S), int(0.945 * S), int(0.52 * S), int(0.995 * S))
    draw.rectangle([sg0, sgy0, sg1, sgy1], fill=(214, 176, 126, 255))
    for gy in range(sgy0 + 10, sgy1 - 8, 16):
        draw.line([(sg0 + 8, gy), (sg1 - 8, gy)], fill=(156, 114, 72, 110), width=2)

    try:
        font_top = ImageFont.truetype(str(ttf_path), 56)
        font_bot = ImageFont.truetype(str(ttf_path), 40)
    except Exception:
        font_top = ImageFont.load_default()
        font_bot = ImageFont.load_default()

    for (bx0, by0_s, bx1, by1_s), label_txt, fnt in [
        (top_box, "The Winding Village", font_top),
        (bot_box, "Projects  Curiosity  Study  Lake", font_bot),
    ]:
        draw.rounded_rectangle([bx0 + 6, by0_s + 5, bx1 - 6, by1_s - 5], radius=10, fill=(226, 190, 138, 245), outline=(84, 54, 32, 235), width=4)
        for rx_nail in (bx0 + 22, bx1 - 22):
            for ry_nail in (by0_s + 18, by1_s - 18):
                draw.ellipse([rx_nail - 5, ry_nail - 5, rx_nail + 5, ry_nail + 5], fill=(92, 64, 38, 245))
        bbox = draw.textbbox((0, 0), label_txt, font=fnt)
        tw_txt = bbox[2] - bbox[0]
        th_txt = bbox[3] - bbox[1]
        tx_pos = 0.5 * (bx0 + bx1) - 0.5 * tw_txt - bbox[0]
        ty_pos = 0.5 * (by0_s + by1_s) - 0.5 * th_txt - bbox[1]
        # Subtle warm carved chisel highlight + crisp #2C221E dark-pencil ink!
        draw.text((tx_pos + 2, ty_pos + 2), label_txt, font=fnt, fill=(248, 226, 186, 190))
        draw.text((tx_pos, ty_pos), label_txt, font=fnt, fill=(44, 34, 30, 255))

    # Foliage & blossom dots on UV_MOSS
    for _ in range(40):
        fx_d = int(rng.integers(sg2x0 + 14, sg2x1 - 14))
        fy_d = int(rng.integers(sg2y0 + 14, sg2y1 - 14))
        col_f = (238, 132, 112, 225) if rng.random() > 0.45 else (250, 214, 96, 225)
        draw.ellipse([fx_d - 8, fy_d - 8, fx_d + 8, fy_d + 8], fill=col_f)

    out_path = out_dir / "village_landmarks_watercolor.png"
    img.save(str(out_path))
    return out_path


def paint_world_landmarks_2_atlas(out_dir: Path, wash: np.ndarray, tooth: np.ndarray) -> Path:
    """
    2048x2048 Cold-Press Watercolor + Dark-Pencil UV Atlas for the 4 Hero Landmarks:
      - willow_loom.glb (05 - World B - Pattern Garden)
      - lakeside_bridge.glb (06 - World C - Pastel Lakeside)
      - moe_foundry.glb (MediaForge Four-Furnace MoE Foundry)
      - scholar_pavilion.glb (3x Education Courtyard Pavilions)

    Exact UV Chart Layout:
      - [0.00, 0.00, 0.50, 0.34] Bridge & Foundry Mortared Ashlar Stone (Pastel Lakeside dove-limestone + moss)
      - [0.50, 0.00, 1.00, 0.34] Sunlit Cobbled Bridge Deck & Courtyard Flagstones
      - [0.00, 0.34, 0.40, 0.67] Seasoned Oak & Walnut Loom/Foundry/Pavilion Timber
      - [0.40, 0.34, 0.72, 0.67] 3-Band Spun Yarn & Warp Threads (Coral | Mustard | Sage-Teal!)
      - [0.72, 0.34, 1.00, 0.67] Scalloped Terracotta-Rose & Mossy Scholar Roof Tiles
      - [0.00, 0.67, 0.28, 1.00] Sunlit Ivory-Cream Courtyard Arch Plaster
      - [0.28, 0.67, 0.54, 1.00] Incandescent MoE Furnace Hearth & Warm Amber Lantern Glass
      - [0.54, 0.67, 0.74, 0.85] Forged Charcoal-Umber Wrought Iron & Slate
      - [0.74, 0.67, 1.00, 0.85] Burnished Brass Bell, Chute & Adapter Hardware
      - [0.54, 0.85, 0.78, 1.00] Signature Miniature Arched Wooden Mouse-Door (06 - World C!)
      - [0.78, 0.85, 1.00, 1.00] River Pebbles in Stream Wash & Mossy Stepping Stones
    """
    S = 2048
    canvas = np.full((S, S, 3), hex_rgb("#F4EAD6"), dtype=np.uint8)
    rng = np.random.default_rng(2027)

    st0, sty0, st1, sty1 = fill_watercolor_tile(canvas, wash, tooth, (0.00, 0.00, 0.50, 0.34), "#D5CEC4", "#ACA298", 0.15, 0.12)
    cb0, cby0, cb1, cby1 = fill_watercolor_tile(canvas, wash, tooth, (0.50, 0.00, 1.00, 0.34), "#ECDCC0", "#C8B18E", 0.14, 0.12)
    tm0, tmy0, tm1, tmy1 = fill_watercolor_tile(canvas, wash, tooth, (0.00, 0.34, 0.40, 0.67), "#A67349", "#794E2D", 0.16, 0.14)
    # 3-band spun yarn tile: Coral [0.40..0.507], Mustard [0.507..0.613], Sage-Teal [0.613..0.72]
    yc0, ycy0, yc1, ycy1 = fill_watercolor_tile(canvas, wash, tooth, (0.40, 0.34, 0.507, 0.67), "#EA806C", "#C45B49", 0.12, 0.10)
    ym0, ymy0, ym1, ymy1 = fill_watercolor_tile(canvas, wash, tooth, (0.507, 0.34, 0.613, 0.67), "#F0C355", "#C8952C", 0.12, 0.10)
    yt0, yty0, yt1, yty1 = fill_watercolor_tile(canvas, wash, tooth, (0.613, 0.34, 0.72, 0.67), "#72A89E", "#4D7E75", 0.12, 0.10)
    rf0, rfy0, rf1, rfy1 = fill_watercolor_tile(canvas, wash, tooth, (0.72, 0.34, 1.00, 0.67), "#DA8460", "#AD5B3D", 0.18, 0.14)
    cr0, cry0, cr1, cry1 = fill_watercolor_tile(canvas, wash, tooth, (0.00, 0.67, 0.28, 1.00), "#FCF4E4", "#E5D5B8", 0.12, 0.10)
    fg0, fgy0, fg1, fgy1 = fill_watercolor_tile(canvas, wash, tooth, (0.28, 0.67, 0.54, 1.00), "#FFDF85", "#E47A38", 0.14, 0.16)
    ir0, iry0, ir1, iry1 = fill_watercolor_tile(canvas, wash, tooth, (0.54, 0.67, 0.74, 0.85), "#5A504B", "#39322E", 0.14, 0.16)
    br0, bry0, br1, bry1 = fill_watercolor_tile(canvas, wash, tooth, (0.74, 0.67, 1.00, 0.85), "#F0C65E", "#B6852A", 0.14, 0.16)
    md0, mdy0, md1, mdy1 = fill_watercolor_tile(canvas, wash, tooth, (0.54, 0.85, 0.78, 1.00), "#BA8352", "#885932", 0.14, 0.14)
    pb0, pby0, pb1, pby1 = fill_watercolor_tile(canvas, wash, tooth, (0.78, 0.85, 1.00, 1.00), "#8BB6AE", "#628E88", 0.16, 0.14)

    img = Image.fromarray(canvas)
    draw = ImageDraw.Draw(img, "RGBA")

    # 1. Pastel Lakeside Mortared Stone Ashlar (warm dove-grey, lilac-taupe & buff stone blocks + mossy water-line)
    row_h = 54
    for r_i, cy in enumerate(range(sty0 + 10, sty1 - 22, row_h)):
        cx = st0 + 10 + (46 if (r_i % 2) else 0)
        while cx < st1 - 54:
            cw = int(rng.integers(76, 144))
            tint = int(rng.integers(-14, 16))
            lavender = int(rng.integers(-4, 8))
            scol = (208 + tint, 200 + tint, 194 + tint + lavender, 240)
            draw.rounded_rectangle(
                [cx, cy, min(st1 - 10, cx + cw), cy + row_h - 7],
                radius=12,
                fill=scol,
                outline=(124, 114, 106, 215),
                width=3,
            )
            cx += cw + 8
    draw.rectangle([st0, sty1 - 68, st1, sty1], fill=(104, 134, 82, 125))

    # 2. Sunlit Cobbled Bridge Deck & Courtyard Flagstones
    for r_i, cy in enumerate(range(cby0 + 12, cby1 - 24, 62)):
        cx = cb0 + 12 + (38 if (r_i % 2) else 0)
        while cx < cb1 - 56:
            cw = int(rng.integers(82, 138))
            tone = int(rng.integers(-12, 16))
            fcol = (234 + tone, 216 + tone, 184 + tone, 235)
            draw.rounded_rectangle(
                [cx, cy, min(cb1 - 12, cx + cw), cy + 54],
                radius=16,
                fill=fcol,
                outline=(148, 126, 98, 200),
                width=3,
            )
            cx += cw + 8

    # 3. Hand-Hewn Loom/Foundry/Pavilion Timber planks, wood grain & mortise pegs
    for px in range(tm0 + 68, tm1 - 16, 76):
        draw.line([(px, tmy0), (px, tmy1)], fill=(54, 36, 22, 210), width=4)
    for _ in range(210):
        gx = int(rng.integers(tm0 + 8, tm1 - 8))
        gy = int(rng.integers(tmy0 + 8, tmy1 - 64))
        draw.line([(gx, gy), (gx + int(rng.integers(-3, 4)), gy + 58)], fill=(68, 44, 26, 135), width=2)
    for py_peg in [tmy0 + 90, tmy1 - 90]:
        for px_peg in range(tm0 + 36, tm1 - 24, 76):
            draw.ellipse([px_peg - 8, py_peg - 8, px_peg + 8, py_peg + 8], fill=(122, 84, 50, 240), outline=(52, 34, 22, 230), width=3)

    # 4. Spun Yarn Spool & Warp Threads (fine spun-fiber pencil lines across Coral, Mustard & Sage-Teal!)
    for (xA, yA, xB, yB, ink_c) in [
        (yc0, ycy0, yc1, ycy1, (138, 52, 42, 185)),
        (ym0, ymy0, ym1, ymy1, (148, 102, 24, 185)),
        (yt0, yty0, yt1, yty1, (44, 86, 80, 185)),
    ]:
        for ty_line in range(yA + 8, yB - 8, 12):
            draw.line([(xA + 3, ty_line), (xB - 3, ty_line)], fill=ink_c, width=2)
        for tx_line in range(xA + 12, xB - 8, 18):
            draw.line([(tx_line, yA + 4), (tx_line, yB - 4)], fill=(44, 34, 30, 85), width=2)

    # 5. Scalloped Terracotta-Rose & Mossy Scholar Roof Tiles
    for r_i, ry_t in enumerate(range(rfy0 + 12, rfy1 - 36, 46)):
        rx_off = 28 if (r_i % 2) else 0
        for rx_t in range(rf0 + 10 + rx_off, rf1 - 38, 56):
            draw.arc([rx_t, ry_t, rx_t + 54, ry_t + 52], start=0, end=180, fill=(92, 46, 32, 210), width=4)
    for _ in range(10):
        mx = int(rng.integers(rf0 + 48, rf1 - 48))
        my = int(rng.integers(rfy0 + 42, rfy1 - 48))
        mr = int(rng.integers(28, 62))
        draw.ellipse([mx - mr, my - int(mr * 0.6), mx + mr, my + int(mr * 0.6)], fill=(122, 152, 82, 185))

    # 6. Sunlit Ivory-Cream Courtyard Plaster subtle trim border
    draw.rectangle([cr0 + 18, cry0 + 18, cr1 - 18, cry1 - 18], outline=(196, 178, 148, 180), width=5)

    # 7. Incandescent MoE Furnace Hearth & Warm Amber Lantern Core
    fcx, fcy = 0.5 * (fg0 + fg1), 0.5 * (fgy0 + fgy1)
    fw_g, fh_g = fg1 - fg0, fgy1 - fgy0
    draw.ellipse([fcx - 0.42 * fw_g, fcy - 0.42 * fh_g, fcx + 0.42 * fw_g, fcy + 0.44 * fh_g], fill=(255, 196, 84, 235))
    draw.ellipse([fcx - 0.28 * fw_g, fcy - 0.28 * fh_g, fcx + 0.28 * fw_g, fcy + 0.34 * fh_g], fill=(255, 238, 156, 245))
    draw.ellipse([fcx - 0.16 * fw_g, fcy - 0.14 * fh_g, fcx + 0.16 * fw_g, fcy + 0.24 * fh_g], fill=(255, 252, 224, 255))
    draw.rectangle([fg0 + 10, fgy0 + 10, fg1 - 10, fgy1 - 10], outline=(76, 46, 34, 220), width=8)

    # 8. Wrought Iron & Burnished Brass rivets/bands
    for rx_r in range(ir0 + 28, ir1 - 20, 56):
        draw.ellipse([rx_r - 6, iry0 + 24, rx_r + 6, iry0 + 36], fill=(96, 88, 82, 235))
        draw.ellipse([rx_r - 6, iry1 - 36, rx_r + 6, iry1 - 24], fill=(96, 88, 82, 235))
    draw.line([(br0 + 12, bry0 + int(0.72 * (bry1 - bry0))), (br1 - 12, bry0 + int(0.72 * (bry1 - bry0)))], fill=(124, 84, 24, 215), width=6)
    draw.line([(br0 + 12, bry0 + int(0.82 * (bry1 - bry0))), (br1 - 12, bry0 + int(0.82 * (bry1 - bry0)))], fill=(255, 236, 168, 210), width=5)

    # 9. Signature Miniature Arched Wooden Mouse-Door (06 - World C!)
    mdw, mdh = md1 - md0, mdy1 - mdy0
    for px in range(md0 + 44, md1 - 18, 48):
        draw.line([(px, mdy0 + 16), (px, mdy1 - 10)], fill=(54, 34, 20, 225), width=4)
    # Iron strap hinges + tiny brass ring handle + warm amber crack of light at threshold!
    for hy_m in [mdy0 + int(0.32 * mdh), mdy0 + int(0.72 * mdh)]:
        draw.rounded_rectangle([md0 + 12, hy_m - 9, md0 + int(0.46 * mdw), hy_m + 9], radius=5, fill=(52, 46, 44, 245))
    kh_x, kh_y = md1 - int(0.22 * mdw), mdy0 + int(0.54 * mdh)
    draw.ellipse([kh_x - 16, kh_y - 16, kh_x + 16, kh_y + 16], outline=(238, 194, 86, 255), width=6)
    draw.rectangle([md0 + 10, mdy1 - 18, md1 - 10, mdy1 - 4], fill=(255, 224, 132, 225))
    draw.rounded_rectangle([md0 + 6, mdy0 + 6, md1 - 6, mdy1 - 4], radius=24, outline=(52, 34, 22, 245), width=6)

    # 10. Smooth River Pebbles & Stream Moss (05 - World B flume & 06 - World C stepping stones!)
    for _ in range(42):
        px_p = int(rng.integers(pb0 + 24, pb1 - 24))
        py_p = int(rng.integers(pby0 + 22, pby1 - 22))
        prx = int(rng.integers(16, 32))
        pry = int(rng.integers(12, 24))
        ptone = int(rng.integers(-16, 20))
        pcol = (206 + ptone, 198 + ptone, 184 + ptone, 245)
        draw.ellipse([px_p - prx, py_p - pry, px_p + prx, py_p + pry], fill=pcol, outline=(74, 66, 58, 220), width=3)

    out_path = out_dir / "world_landmarks_2_watercolor.png"
    img.save(str(out_path))
    return out_path


def paint_paper_grain(out_dir: Path) -> Path:
    """Seamless 512x512 cold-press watercolor paper grain texture for viewport & terrain."""
    S = 512
    wash, tooth = multi_octave_watercolor_field(S, seed=313)
    val = np.clip(242.0 + 9.5 * wash + 7.5 * tooth, 210, 255).astype(np.uint8)
    rgb = np.stack([val, np.clip(val - 3, 0, 255), np.clip(val - 9, 0, 255)], axis=-1)
    out_path = out_dir / "paper_grain.png"
    Image.fromarray(rgb).save(str(out_path))
    return out_path


def paint_all_textures(tex_dir: Path, ttf_path: Path) -> dict:
    tex_dir.mkdir(parents=True, exist_ok=True)
    wash, tooth = multi_octave_watercolor_field(2048, seed=2026)
    return {
        "niko": paint_niko_atlas(tex_dir, wash, tooth),
        "pip": paint_pip_atlas(tex_dir, wash, tooth),
        "lumi": paint_lumi_atlas(tex_dir, wash, tooth),
        "landmarks": paint_landmarks_atlas(tex_dir, wash, tooth, ttf_path),
        "landmarks2": paint_world_landmarks_2_atlas(tex_dir, wash, tooth),
        "paper": paint_paper_grain(tex_dir),
    }
