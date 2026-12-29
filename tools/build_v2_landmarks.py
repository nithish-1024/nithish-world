#!/usr/bin/env python3
"""
tools/build_v2_landmarks.py
===========================
Sculpts the 4 new hero .glb landmarks mapped to `world_landmarks_2_watercolor.png`:
  - willow_loom.glb      (05 - World B - Pattern Garden)
  - lakeside_bridge.glb  (06 - World C - Pastel Lakeside + MousePierDoor)
  - moe_foundry.glb      (MediaForge Four-Furnace MoE Foundry)
  - scholar_pavilion.glb (Sunlit Open-Archway Courtyard Pavilion)
"""

from __future__ import annotations

import math
from typing import List

import numpy as np

from sculpt_glb import (
    MeshPart,
    SceneNodeSpec,
    UVRect,
    combine_parts,
    map_uv_rect,
    recompute_smooth_normals,
    sculpt_bevel_box,
    sculpt_lathe,
    sculpt_loft,
    sculpt_watertight_gable_roof,
)

UV2_STONE: UVRect = (0.01, 0.01, 0.49, 0.33)
UV2_COBBLE: UVRect = (0.51, 0.01, 0.99, 0.33)
UV2_TIMBER: UVRect = (0.01, 0.35, 0.39, 0.66)
UV2_YARN_ALL: UVRect = (0.41, 0.35, 0.71, 0.66)
UV2_YARN_CORAL: UVRect = (0.41, 0.35, 0.50, 0.66)
UV2_YARN_GOLD: UVRect = (0.51, 0.35, 0.61, 0.66)
UV2_YARN_TEAL: UVRect = (0.62, 0.35, 0.71, 0.66)
UV2_ROOF_TILE: UVRect = (0.73, 0.35, 0.99, 0.66)
UV2_CREAM: UVRect = (0.01, 0.68, 0.27, 0.99)
UV2_GLOW: UVRect = (0.29, 0.68, 0.53, 0.99)
UV2_IRON: UVRect = (0.55, 0.68, 0.73, 0.84)
UV2_BRASS: UVRect = (0.75, 0.68, 0.99, 0.84)
UV2_MOUSE_DOOR: UVRect = (0.55, 0.86, 0.77, 0.99)
UV2_PEBBLE: UVRect = (0.79, 0.86, 0.99, 0.99)


def build_willow_loom() -> SceneNodeSpec:
    """
    Weeping-Willow Water-Loom (`05 - World B - Pattern Garden.jpg`):
    Timber loom frame straddling stream bank, top Coral/Mustard/Teal warp beam,
    side spoked handwheel, pebble sluice flume, spinning stream paddlewheel,
    and tensioned riverbank yarn pegs.
    """
    parts: List[MeshPart] = []

    # Mossy stream-bank stone foundation pads & timber sill beams
    for sx in (-1.28, +1.28):
        parts.append(sculpt_bevel_box(0.42, 0.48, 2.45, UV2_STONE, bevel=0.05).transformed(translate=(sx, -0.18, 0.0)))
        parts.append(sculpt_bevel_box(0.20, 0.18, 2.35, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 0.12, 0.0)))

    # 4 main oak uprights + tall rear gantry towers holding top yarn beam
    for sx in (-1.22, +1.22):
        # Front breast-beam posts
        parts.append(sculpt_bevel_box(0.18, 1.78, 0.18, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 0.98, 0.92)))
        # Tall main gantry posts
        parts.append(sculpt_bevel_box(0.20, 3.35, 0.20, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 1.76, -0.18)))
        # Rear brace posts + diagonal struts
        parts.append(sculpt_bevel_box(0.17, 1.95, 0.17, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 1.06, -0.98)))
        parts.append(sculpt_bevel_box(0.13, 0.15, 2.10, UV2_TIMBER, bevel=0.02).transformed(translate=(sx, 1.58, -0.02)))

    # Top heavy cap beam, breast beam, and rear beam
    parts.append(sculpt_bevel_box(2.88, 0.22, 0.26, UV2_TIMBER, bevel=0.03).transformed(translate=(0.0, 3.42, -0.18)))
    parts.append(sculpt_bevel_box(2.74, 0.16, 0.18, UV2_TIMBER, bevel=0.025).transformed(translate=(0.0, 1.62, 0.92)))
    parts.append(sculpt_bevel_box(2.74, 0.16, 0.18, UV2_TIMBER, bevel=0.025).transformed(translate=(0.0, 1.62, -0.98)))

    # Lower teal/mustard take-up spool inside frame
    lower_spool = sculpt_loft([[-1.08, 0.92, -0.22], [1.08, 0.92, -0.22]], lambda u, th: (0.24, 0.24), UV2_YARN_TEAL, u_steps=8, v_steps=14)
    for sx in (-1.02, +1.02):
        parts.append(sculpt_bevel_box(0.08, 0.68, 0.68, UV2_TIMBER, bevel=0.02).transformed(translate=(sx, 0.92, -0.22)))
    parts.append(lower_spool)

    # Sloped wooden pebble water-flume feeding the stream paddlewheel (+X side, matching 05 - World B!)
    flume_wood = sculpt_bevel_box(0.46, 0.22, 2.65, UV2_TIMBER, bevel=0.025, uv_top=UV2_PEBBLE).transformed(
        rot_xyz_deg=(16.0, 0.0, 0.0), translate=(1.78, 0.96, 1.12)
    )
    parts.append(flume_wood)
    for z_sup, h_sup in [(0.35, 1.25), (1.85, 0.78)]:
        parts.append(sculpt_bevel_box(0.12, h_sup, 0.12, UV2_TIMBER, bevel=0.02).transformed(translate=(1.78, 0.5 * h_sup - 0.15, z_sup)))
    # Stream wheel A-frame cradle
    for sx_w in (1.52, 2.04):
        parts.append(sculpt_bevel_box(0.09, 0.92, 0.12, UV2_TIMBER, bevel=0.015).transformed(rot_xyz_deg=(18.0, 0.0, 0.0), translate=(sx_w, 0.18, 2.42)))
        parts.append(sculpt_bevel_box(0.09, 0.92, 0.12, UV2_TIMBER, bevel=0.015).transformed(rot_xyz_deg=(-18.0, 0.0, 0.0), translate=(sx_w, 0.18, 2.72)))

    # Foreground riverbank wooden tension pegs & guide spools (`z = +2.85`)
    for px in (-0.95, -0.32, +0.32, +0.95):
        parts.append(sculpt_bevel_box(0.10, 0.78, 0.10, UV2_TIMBER, bevel=0.02).transformed(translate=(px, 0.22, 2.85)))
    parts.append(sculpt_loft([[-1.02, 0.42, 2.85], [1.02, 0.42, 2.85]], lambda u, th: (0.09, 0.09), UV2_TIMBER, u_steps=6, v_steps=10))

    # Miniature 0.45m Mouse-Door tucked into the mossy stone foundation!
    parts.append(sculpt_bevel_box(0.08, 0.46, 0.36, UV2_TIMBER, bevel=0.02, uv_front=UV2_MOUSE_DOOR, uv_back=UV2_MOUSE_DOOR).transformed(
        rot_xyz_deg=(0.0, 90.0, 0.0), translate=(-1.50, 0.05, 0.0)
    ))

    # --- Animatable Child Nodes ---
    # 1. WarpRollerTop (Coral/Mustard/Teal wound top yarn spool, spins around X)
    top_spool_parts = [
        sculpt_loft([[-1.06, 0.0, 0.0], [1.06, 0.0, 0.0]], lambda u, th: (0.31 + 0.015 * math.sin(u * math.pi * 6.0), 0.31), UV2_YARN_ALL, u_steps=12, v_steps=16),
        sculpt_loft([[-1.38, 0.0, 0.0], [1.38, 0.0, 0.0]], lambda u, th: (0.07, 0.07), UV2_TIMBER, u_steps=6, v_steps=10),
    ]
    for sx in (-1.04, +1.04):
        top_spool_parts.append(sculpt_lathe([(sx - 0.04, 0.08), (sx, 0.44), (sx + 0.04, 0.08)], UV2_TIMBER, v_steps=16).transformed(rot_xyz_deg=(0.0, 0.0, -90.0)))
    warp_roller = SceneNodeSpec("WarpRollerTop", pivot=(0.0, 2.74, -0.18), mesh=combine_parts(top_spool_parts))

    # 2. BeaterFrame (Heddle & reed comb bar, rocks around X)
    beater_parts = [
        sculpt_bevel_box(2.42, 0.12, 0.10, UV2_TIMBER, bevel=0.02).transformed(translate=(0.0, -0.45, 0.0)),
        sculpt_bevel_box(2.42, 0.10, 0.10, UV2_TIMBER, bevel=0.02).transformed(translate=(0.0, -0.82, 0.0)),
    ]
    for sx in (-1.12, +1.12):
        beater_parts.append(sculpt_bevel_box(0.07, 0.88, 0.07, UV2_TIMBER, bevel=0.015).transformed(translate=(sx, -0.42, 0.0)))
    for rx in np.linspace(-0.98, 0.98, 9):
        beater_parts.append(sculpt_bevel_box(0.025, 0.34, 0.03, UV2_BRASS, bevel=0.005).transformed(translate=(float(rx), -0.64, 0.0)))
    beater_node = SceneNodeSpec("BeaterFrame", pivot=(0.0, 2.38, 0.42), mesh=combine_parts(beater_parts))

    # 3. LoomPaddleWheel (Spoked wooden stream wheel in Y-Z plane, spins around X)
    pw_parts: List[MeshPart] = []
    R_pw = 0.62
    for x_off in (-0.18, +0.18):
        rim = [[x_off, R_pw * math.cos(a), R_pw * math.sin(a)] for a in np.linspace(0.0, 2.0 * math.pi, 20)]
        pw_parts.append(sculpt_loft(rim, lambda u, th: (0.045, 0.055), UV2_TIMBER, u_steps=20, v_steps=8, cap_start=0.0, cap_end=0.0))
    pw_parts.append(sculpt_loft([[-0.30, 0.0, 0.0], [0.30, 0.0, 0.0]], lambda u, th: (0.10, 0.10), UV2_TIMBER, u_steps=6, v_steps=10))
    for k in range(8):
        ang = k * (math.pi / 4.0)
        cy, cz = (R_pw + 0.02) * math.cos(ang), (R_pw + 0.02) * math.sin(ang)
        pw_parts.append(sculpt_bevel_box(0.38, 0.16, 0.035, UV2_TIMBER, bevel=0.008).transformed(
            rot_xyz_deg=(-math.degrees(ang), 0.0, 0.0), translate=(0.0, cy, cz)
        ))
    paddle_node = SceneNodeSpec("LoomPaddleWheel", pivot=(1.78, 0.36, 2.56), mesh=combine_parts(pw_parts))

    # 4. HandCrankWheel (Side spoked wooden wheel on +X gantry, spins around X)
    hw_rim = [[0.0, 0.52 * math.cos(a), 0.52 * math.sin(a)] for a in np.linspace(0.0, 2.0 * math.pi, 18)]
    hw_parts = [
        sculpt_loft(hw_rim, lambda u, th: (0.04, 0.05), UV2_TIMBER, u_steps=18, v_steps=8, cap_start=0.0, cap_end=0.0),
        sculpt_bevel_box(0.24, 0.06, 0.06, UV2_TIMBER, bevel=0.01).transformed(translate=(0.14, 0.36, 0.0)),
    ]
    for k in range(3):
        ang = k * (math.pi / 3.0)
        hw_parts.append(sculpt_bevel_box(0.05, 1.02, 0.05, UV2_TIMBER, bevel=0.01).transformed(rot_xyz_deg=(math.degrees(ang), 0.0, 0.0)))
    crank_node = SceneNodeSpec("HandCrankWheel", pivot=(1.44, 1.72, -0.35), mesh=combine_parts(hw_parts))

    # 5. ThreadSpans (Tensioned Coral, Mustard & Teal yarn ribbons stretching from breast-beam to pegs)
    span_parts = []
    for tx, uv_y in [(-0.82, UV2_YARN_CORAL), (-0.48, UV2_YARN_CORAL), (-0.15, UV2_YARN_GOLD), (0.18, UV2_YARN_GOLD), (0.52, UV2_YARN_TEAL), (0.84, UV2_YARN_TEAL)]:
        span_parts.append(
            sculpt_loft(
                [[tx, 0.0, 0.0], [tx, -0.62, 0.96], [tx, -1.18, 1.92]],
                lambda u, th: (0.045, 0.014),
                uv_y,
                u_steps=8,
                v_steps=8,
                superellipse_p=3.0,
            )
        )
    threads_node = SceneNodeSpec("ThreadSpans", pivot=(0.0, 1.64, 0.92), mesh=combine_parts(span_parts))

    return SceneNodeSpec(
        "WillowLoom",
        pivot=(0.0, 0.0, 0.0),
        mesh=combine_parts(parts),
        children=[warp_roller, beater_node, paddle_node, crank_node, threads_node],
    )


def build_lakeside_bridge() -> SceneNodeSpec:
    """
    Pastel Lakeside Arched Stone Bridge (`06 - World C - Pastel Lakeside.jpg`):
    - Exact walkable cobbled crown at local `y = +1.84m` (`z = 0`), deck ends at `y = +0.32m` (`z = ±4.55m`),
      matching `BRIDGE_SPANS[2]` in `terrain.ts` with 0.00m error!
    - Stone piers extend down to `y = -1.85m` (into `-1.20m` lakebed), leaving clear vaulted stone arch
      (`z = -2.15..+2.15`, arch soffit crown `y = +1.34m`).
    - Signature `0.48m` arched wooden `MousePierDoor` at `(+1.72, -1.06..-0.58, +1.40)` + mossy stepping stones
      at `y = -1.08m`, matching `bridge-pier-mouse` in `terrain.ts`!
    - Hanging wrought-iron & amber glass `BridgeLantern` beside the arch & mouse-door!
    """
    parts: List[MeshPart] = []
    half_len = 4.55
    half_w = 1.70
    arch_half = 1.82

    # Sculpt continuous arched cobbled roadway + mortared stone spandrel walls + vaulted arch soffit!
    nz = 23
    zs = np.linspace(-half_len, +half_len, nz)

    def deck_y(zv: float) -> float:
        u = zv / half_len
        return 0.32 + 1.52 * max(0.0, 1.0 - u * u)

    def soffit_y(zv: float) -> float:
        if abs(zv) >= arch_half:
            return -1.82
        ua = zv / arch_half
        return -1.08 + 2.42 * math.sqrt(max(0.0, 1.0 - ua * ua))

    # Build left (-X) & right (+X) stone spandrel faces, cobbled top deck, and arch soffit as 1 watertight bridge masonry body
    pos_b, uv_b, tris_b = [], [], []

    # 1. Cobbled Roadway Deck (+Y face, exact crown = 1.84m at z=0!)
    nx_d = 5
    xs_d = np.linspace(-half_w + 0.24, +half_w - 0.24, nx_d)
    d_base = len(pos_b)
    du, dv = [], []
    for ix, xv in enumerate(xs_d):
        for iz, zv in enumerate(zs):
            pos_b.append([xv, deck_y(zv), zv])
            du.append(ix / (nx_d - 1))
            dv.append((zv + half_len) / (2.0 * half_len))
    uv_b.append(map_uv_rect(np.asarray(du), np.asarray(dv), UV2_COBBLE))
    for ix in range(nx_d - 1):
        for iz in range(nz - 1):
            a = d_base + ix * nz + iz
            b = d_base + (ix + 1) * nz + iz
            c = d_base + ix * nz + (iz + 1)
            d = d_base + (ix + 1) * nz + (iz + 1)
            tris_b.extend([[a, c, d], [a, d, b]])

    # 2. Under-arch stone vault soffit (-Y/+Z/-Z inward arch ceiling) & pier undersides
    s_base = len(pos_b)
    su, sv = [], []
    xs_s = np.linspace(-half_w, +half_w, 5)
    for ix, xv in enumerate(xs_s):
        for iz, zv in enumerate(zs):
            pos_b.append([xv, soffit_y(zv), zv])
            su.append(ix / 4.0)
            sv.append((zv + half_len) / (2.0 * half_len))
    uv_b.append(map_uv_rect(np.asarray(su), np.asarray(sv), UV2_STONE))
    for ix in range(4):
        for iz in range(nz - 1):
            a = s_base + ix * nz + iz
            b = s_base + (ix + 1) * nz + iz
            c = s_base + ix * nz + (iz + 1)
            d = s_base + (ix + 1) * nz + (iz + 1)
            tris_b.extend([[a, d, c], [a, b, d]])

    # 3. East (+X) & West (-X) Mortared Stone Spandrel Walls + Curved Parapets (`+0.58m` above deck)
    for side in (-1.0, +1.0):
        xw = side * half_w
        w_base = len(pos_b)
        wu, wv = [], []
        for iz, zv in enumerate(zs):
            yt = deck_y(zv) + 0.56
            yb = soffit_y(zv)
            pos_b.append([xw, yb, zv])
            pos_b.append([xw, yt, zv])
            u_z = (zv + half_len) / (2.0 * half_len)
            wu.extend([u_z, u_z])
            wv.extend([0.96, 0.06])
        uv_b.append(map_uv_rect(np.asarray(wu), np.asarray(wv), UV2_STONE))
        for iz in range(nz - 1):
            b0, t0 = w_base + 2 * iz, w_base + 2 * iz + 1
            b1, t1 = w_base + 2 * (iz + 1), w_base + 2 * (iz + 1) + 1
            if side > 0:
                tris_b.extend([[b0, t0, t1], [b0, t1, b1]])
            else:
                tris_b.extend([[b0, t1, t0], [b0, b1, t1]])

        # Inner parapet wall facing roadway + limestone coping cap!
        xi = side * (half_w - 0.28)
        p_base = len(pos_b)
        pu, pv = [], []
        for iz, zv in enumerate(zs):
            yd = deck_y(zv) - 0.04
            yt = deck_y(zv) + 0.56
            pos_b.append([xi, yd, zv])
            pos_b.append([xi, yt, zv])
            pos_b.append([xw, yt, zv])
            u_z = (zv + half_len) / (2.0 * half_len)
            pu.extend([u_z, u_z, u_z])
            pv.extend([0.85, 0.45, 0.10])
        uv_b.append(map_uv_rect(np.asarray(pu), np.asarray(pv), UV2_STONE))
        for iz in range(nz - 1):
            i0, i1, i2 = p_base + 3 * iz, p_base + 3 * iz + 1, p_base + 3 * iz + 2
            j0, j1, j2 = p_base + 3 * (iz + 1), p_base + 3 * (iz + 1) + 1, p_base + 3 * (iz + 1) + 2
            if side > 0:
                # Inner face (-X normal) + Top coping (+Y normal)
                tris_b.extend([[i0, j1, i1], [i0, j0, j1], [i1, j2, i2], [i1, j1, j2]])
            else:
                tris_b.extend([[i0, i1, j1], [i0, j1, j0], [i1, i2, j2], [i1, j2, j1]])

        # Projecting dressed stone voussoir arch ring along arch opening!
        arch_pts = [
            [side * (half_w + 0.05), -1.04 + 2.44 * math.sin(a), arch_half * math.cos(a)]
            for a in np.linspace(0.06, math.pi - 0.06, 15)
        ]
        parts.append(sculpt_loft(arch_pts, lambda u, th: (0.08, 0.18), UV2_STONE, u_steps=15, v_steps=8, superellipse_p=3.0))

    # End abutment caps at z = ±half_len
    for end_s in (-1.0, +1.0):
        ze = end_s * half_len
        parts.append(sculpt_bevel_box(2.0 * half_w, 2.15, 0.24, UV2_STONE, bevel=0.03).transformed(translate=(0.0, -0.74, ze)))

    pos_np = np.asarray(pos_b, dtype=np.float64)
    ind_np = np.asarray(tris_b, dtype=np.uint32)
    parts.append(MeshPart(pos_np.astype(np.float32), recompute_smooth_normals(pos_np, ind_np, weld_tol=1e-4), np.vstack(uv_b).astype(np.float32), ind_np))

    # 4 Stout Square Capped End Pillars (`06 - World C` terminal piers!)
    for sx in (-1.56, +1.56):
        for sz in (-4.32, +4.32):
            py_top = deck_y(sz) + 0.78
            parts.append(sculpt_bevel_box(0.46, 0.88, 0.46, UV2_STONE, bevel=0.03).transformed(translate=(sx, py_top - 0.36, sz)))
            parts.append(sculpt_bevel_box(0.54, 0.14, 0.54, UV2_COBBLE, bevel=0.025).transformed(translate=(sx, py_top + 0.12, sz)))

    # Stone surround arch & 4 mossy shoreline stepping stones at the East Pier Mouse-Door (`+1.72, -1.06, +2.10` / world Z = -152.9..-153.6)!
    md_z = 2.10
    md_arch = [
        [half_w + 0.05, -1.06 + 0.50 * math.sin(a), md_z + 0.24 * math.cos(a)]
        for a in np.linspace(0.0, math.pi, 11)
    ]
    parts.append(sculpt_loft(md_arch, lambda u, th: (0.06, 0.07), UV2_STONE, u_steps=11, v_steps=8, superellipse_p=2.8))
    for st_x, st_z in [(1.98, 2.12), (2.26, 2.48), (2.48, 2.88), (2.12, 1.56)]:
        parts.append(sculpt_bevel_box(0.36, 0.12, 0.32, UV2_PEBBLE, bevel=0.04, uv_top=UV2_COBBLE).transformed(translate=(st_x, -1.10, st_z)))

    # --- Animatable Child Nodes ---
    # 1. MousePierDoor (`0.48m` tall arched honey-oak planked door set into the East Stone Pier right above `-1.20m` water!)
    door_mesh = sculpt_bevel_box(0.07, 0.48, 0.38, UV2_TIMBER, bevel=0.018, uv_front=UV2_MOUSE_DOOR, uv_back=UV2_MOUSE_DOOR).transformed(
        rot_xyz_deg=(0.0, 90.0, 0.0), translate=(0.02, 0.24, -0.19)
    )
    mouse_door_node = SceneNodeSpec("MousePierDoor", pivot=(half_w + 0.02, -1.06, md_z + 0.19), mesh=door_mesh)

    # 2. BridgeLantern (Warm wrought-iron & amber glass lantern hanging right between arch & MousePierDoor, exact match to 06 - World C!)
    lan_parts = [
        sculpt_bevel_box(0.28, 0.05, 0.05, UV2_IRON, bevel=0.01).transformed(translate=(-0.12, 0.04, 0.0)),
        sculpt_bevel_box(0.20, 0.28, 0.20, UV2_GLOW, bevel=0.025).transformed(translate=(0.0, -0.18, 0.0)),
        sculpt_bevel_box(0.26, 0.07, 0.26, UV2_IRON, bevel=0.015).transformed(translate=(0.0, -0.02, 0.0)),
    ]
    lantern_node = SceneNodeSpec("BridgeLantern", pivot=(half_w + 0.18, -0.26, 1.78), mesh=combine_parts(lan_parts))

    return SceneNodeSpec(
        "LakesideBridge",
        pivot=(0.0, 0.0, 0.0),
        mesh=combine_parts(parts),
        children=[mouse_door_node, lantern_node],
    )


def build_moe_foundry() -> SceneNodeSpec:
    """
    MediaForge Open-Front Timber Four-Furnace MoE Foundry (`moe_foundry.glb`):
    4 distinct glowing arched furnaces (`x = -1.65 + i * 1.10` matching `mechanisms.ts:670`),
    overhead `RouterChute`, `AdapterSlot` PEFT plate carriage, and `ForgeLever`.
    """
    parts: List[MeshPart] = []

    # Stone plinth foundation + cobbled foundry floor
    parts.append(sculpt_bevel_box(5.60, 0.76, 3.80, UV2_STONE, bevel=0.05, uv_top=UV2_COBBLE).transformed(translate=(0.0, -0.26, 0.0)))

    # Open-front heavy weathered-oak columns & tie beams
    for sx in (-2.55, +2.55):
        for sz in (-1.62, +1.62):
            parts.append(sculpt_bevel_box(0.24, 2.85, 0.24, UV2_TIMBER, bevel=0.03).transformed(translate=(sx, 1.52, sz)))
        parts.append(sculpt_bevel_box(0.20, 0.22, 3.55, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 2.86, 0.0)))
    parts.append(sculpt_bevel_box(5.45, 0.24, 0.24, UV2_TIMBER, bevel=0.03).transformed(translate=(0.0, 2.88, 1.62)))
    parts.append(sculpt_bevel_box(5.45, 0.24, 0.24, UV2_TIMBER, bevel=0.03).transformed(translate=(0.0, 2.88, -1.62)))

    # Back mortared stone forge wall + 4 Distinct Arched Expert Furnace Hoods & Flue Chimneys!
    parts.append(sculpt_bevel_box(5.15, 2.65, 0.34, UV2_STONE, bevel=0.03).transformed(translate=(0.0, 1.44, -1.48)))
    hearth_nodes: List[SceneNodeSpec] = []
    for i in range(4):
        hx = -1.65 + i * 1.10  # Exact alignment with mechanisms.ts:670!
        # Stone furnace body + arched firebrick mouth + rooftop copper-trimmed flue chimney
        parts.append(sculpt_bevel_box(0.88, 1.68, 0.86, UV2_STONE, bevel=0.04).transformed(translate=(hx, 0.96, -0.82)))
        arch_hood = [
            [hx - 0.34 * math.cos(a), 0.72 + 0.42 * math.sin(a), -0.36]
            for a in np.linspace(0.0, math.pi, 10)
        ]
        parts.append(sculpt_loft(arch_hood, lambda u, th: (0.07, 0.09), UV2_IRON, u_steps=10, v_steps=8, superellipse_p=2.8))
        parts.append(sculpt_bevel_box(0.38, 1.45, 0.38, UV2_STONE, bevel=0.03).transformed(translate=(hx, 3.65, -0.88)))
        parts.append(sculpt_bevel_box(0.46, 0.10, 0.46, UV2_BRASS, bevel=0.02).transformed(translate=(hx, 4.38, -0.88)))

        # Glowing hearth ember core node
        glow_core = sculpt_bevel_box(0.54, 0.68, 0.18, UV2_GLOW, bevel=0.04)
        hearth_nodes.append(SceneNodeSpec(f"ExpertHearth{i}", pivot=(hx, 0.56, -0.38), mesh=glow_core))

    # Watertight pitched foundry roof + side MouseFoundryDoor (`0.46m`)
    parts.append(sculpt_watertight_gable_roof(width=6.15, depth=4.25, rise=1.28, thickness=0.20, y_eave=2.76, uv_top=UV2_ROOF_TILE, uv_under=UV2_TIMBER, sag_amt=0.04))
    parts.append(sculpt_bevel_box(0.08, 0.46, 0.36, UV2_TIMBER, bevel=0.02, uv_front=UV2_MOUSE_DOOR, uv_back=UV2_MOUSE_DOOR).transformed(
        rot_xyz_deg=(0.0, 90.0, 0.0), translate=(2.82, 0.02, 0.45)
    ))

    # Animatable RouterChute, AdapterSlot, and ForgeLever (exact node names & pivots from mechanisms.ts:683-706!)
    chute_mesh = combine_parts([
        sculpt_lathe([(0.0, 0.14), (0.28, 0.28)], UV2_BRASS, v_steps=12).transformed(translate=(0.0, 0.04, 0.0)),
        sculpt_bevel_box(0.36, 0.14, 1.32, UV2_BRASS, bevel=0.02, uv_top=UV2_GLOW).transformed(rot_xyz_deg=(20.0, 0.0, 0.0), translate=(0.0, -0.10, 0.44)),
    ])
    router_node = SceneNodeSpec("RouterChute", pivot=(0.0, 2.05, -0.65), mesh=chute_mesh)

    adapter_mesh = combine_parts([
        sculpt_bevel_box(0.92, 0.26, 0.14, UV2_YARN_TEAL, bevel=0.02).transformed(translate=(-0.48, 0.0, 0.0)),
        sculpt_bevel_box(0.92, 0.26, 0.14, UV2_BRASS, bevel=0.02).transformed(translate=(+0.48, 0.0, 0.0)),
    ])
    adapter_node = SceneNodeSpec("AdapterSlot", pivot=(0.0, 2.38, 0.55), mesh=adapter_mesh)

    lever_mesh = combine_parts([
        sculpt_loft([[0.0, 0.0, 0.0], [0.0, 0.78, 0.12]], lambda u, th: (0.04, 0.04), UV2_TIMBER, u_steps=8, v_steps=8),
        sculpt_bevel_box(0.14, 0.12, 0.12, UV2_BRASS, bevel=0.03).transformed(translate=(0.0, 0.80, 0.13)),
    ])
    lever_node = SceneNodeSpec("ForgeLever", pivot=(2.18, 0.15, 1.32), mesh=lever_mesh)

    return SceneNodeSpec(
        "MoeFoundry",
        pivot=(0.0, 0.0, 0.0),
        mesh=combine_parts(parts),
        children=[*hearth_nodes, router_node, adapter_node, lever_node],
    )


def build_scholar_pavilion() -> SceneNodeSpec:
    """
    Sunlit Open-Archway Courtyard Pavilion (`scholar_pavilion.glb`) reusable across
    VNR VJIET, Sri Chaitanya Miyapur, and Jeevadan High School Kamareddy:
    - Open cream-and-oak courtyard arches, scalloped terracotta-moss roof,
      overhead belfry with animatable `PavilionBell`, and central `StudyWorkbench`.
    """
    parts: List[MeshPart] = []

    # Stepped sunlit sandstone terrace & welcoming front steps
    parts.append(sculpt_bevel_box(5.15, 0.72, 3.95, UV2_STONE, bevel=0.05, uv_top=UV2_COBBLE).transformed(translate=(0.0, -0.22, 0.0)))
    parts.append(sculpt_bevel_box(2.35, 0.20, 0.52, UV2_COBBLE, bevel=0.03).transformed(translate=(0.0, -0.02, 2.15)))

    # 6 Chamfered Cream-Plaster & Honey-Oak Columns + Graceful Sunlit Archways
    col_coords = [(-2.28, -1.65), (+2.28, -1.65), (-2.28, +1.65), (+2.28, +1.65), (-0.98, +1.65), (+0.98, +1.65)]
    for cx, cz in col_coords:
        parts.append(sculpt_bevel_box(0.32, 0.26, 0.32, UV2_STONE, bevel=0.03).transformed(translate=(cx, 0.26, cz)))
        parts.append(sculpt_bevel_box(0.22, 2.38, 0.22, UV2_CREAM, bevel=0.03).transformed(translate=(cx, 1.54, cz)))
        parts.append(sculpt_bevel_box(0.30, 0.18, 0.30, UV2_TIMBER, bevel=0.025).transformed(translate=(cx, 2.76, cz)))

    # Ring beams + graceful front central arch & back/side arch spandrels
    parts.append(sculpt_bevel_box(4.95, 0.22, 0.24, UV2_TIMBER, bevel=0.025).transformed(translate=(0.0, 2.90, +1.65)))
    parts.append(sculpt_bevel_box(4.95, 0.22, 0.24, UV2_TIMBER, bevel=0.025).transformed(translate=(0.0, 2.90, -1.65)))
    for sx in (-2.28, +2.28):
        parts.append(sculpt_bevel_box(0.24, 0.22, 3.55, UV2_TIMBER, bevel=0.025).transformed(translate=(sx, 2.90, 0.0)))

    front_arch = [[0.98 * math.cos(a), 2.18 + 0.62 * math.sin(a), 1.65] for a in np.linspace(0.0, math.pi, 13)]
    parts.append(sculpt_loft(front_arch, lambda u, th: (0.09, 0.11), UV2_CREAM, u_steps=13, v_steps=8, superellipse_p=2.8))

    # Low airy rear scholar balustrade + scalloped terracotta-moss roof + rooftop Bell-Arch belfry!
    parts.append(sculpt_bevel_box(4.35, 0.68, 0.16, UV2_CREAM, bevel=0.025).transformed(translate=(0.0, 0.48, -1.65)))
    parts.append(sculpt_watertight_gable_roof(width=5.65, depth=4.45, rise=1.22, thickness=0.20, y_eave=2.82, uv_top=UV2_ROOF_TILE, uv_under=UV2_TIMBER, sag_amt=0.04))

    # Front belfry posts & arch framing `PavilionBell` at `(0.0, 2.52, 1.25)` / rooftop belfry
    for bx in (-0.36, +0.36):
        parts.append(sculpt_bevel_box(0.09, 0.72, 0.09, UV2_TIMBER, bevel=0.015).transformed(translate=(bx, 2.56, 1.25)))
    parts.append(sculpt_bevel_box(0.92, 0.10, 0.16, UV2_TIMBER, bevel=0.02).transformed(translate=(0.0, 2.88, 1.25)))

    # Side MousePavilionDoor (`0.46m`)
    parts.append(sculpt_bevel_box(0.08, 0.46, 0.36, UV2_TIMBER, bevel=0.02, uv_front=UV2_MOUSE_DOOR, uv_back=UV2_MOUSE_DOOR).transformed(
        rot_xyz_deg=(0.0, 90.0, 0.0), translate=(2.58, 0.02, 0.0)
    ))

    # Animatable PavilionBell at `(0.0, 2.52, 1.25)` (exact match to mechanisms.ts:1265!)
    bell_mesh = combine_parts([
        sculpt_lathe([(-0.38, 0.24), (-0.24, 0.16), (-0.06, 0.10), (0.0, 0.04)], UV2_BRASS, v_steps=14),
        sculpt_lathe([(-0.45, 0.04), (-0.39, 0.065), (-0.33, 0.04)], UV2_IRON, v_steps=10),
    ])
    bell_node = SceneNodeSpec("PavilionBell", pivot=(0.0, 2.78, 1.25), mesh=bell_mesh)

    # Central StudyWorkbench (tabletop at world y = 1.04m, leaving center open for VNR/Chaitanya/Jeevadan props!)
    bench_parts = [
        sculpt_bevel_box(2.15, 0.10, 0.96, UV2_TIMBER, bevel=0.025, uv_top=UV2_CREAM).transformed(translate=(0.0, 0.86, 0.0)),
        sculpt_bevel_box(0.32, 0.14, 0.24, UV2_YARN_CORAL, bevel=0.02).transformed(translate=(-0.82, 0.98, -0.24)),
    ]
    for lx in (-0.92, +0.92):
        for lz in (-0.36, +0.36):
            bench_parts.append(sculpt_bevel_box(0.11, 0.82, 0.11, UV2_TIMBER, bevel=0.02).transformed(translate=(lx, 0.41, lz)))
    bench_node = SceneNodeSpec("StudyWorkbench", pivot=(0.0, 0.14, 0.05), mesh=combine_parts(bench_parts))

    return SceneNodeSpec(
        "ScholarPavilion",
        pivot=(0.0, 0.0, 0.0),
        mesh=combine_parts(parts),
        children=[bell_node, bench_node],
    )
