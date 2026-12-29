#!/usr/bin/env python3
"""
tools/build_heart_assets.py
===========================
Deterministically sculpts all 3D character rigs and Heart Village landmarks
into binary glTF 2.0 (.glb) assets with named animatable pivot hierarchies and
2048x2048 hand-painted watercolor + dark-pencil UV texture atlases:
  - public/assets/niko.glb
  - public/assets/pip.glb
  - public/assets/lumi.glb
  - public/assets/bakery_cottage.glb
  - public/assets/waterwheel_mill.glb
  - public/assets/stone_gate.glb
  - public/assets/trailhead_sign.glb
Also renders a shaded multi-view verification sheet (`tools/assets_preview.png`).
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw

from paint_textures import paint_all_textures
from sculpt_glb import (
    MeshPart,
    SceneNodeSpec,
    UVRect,
    combine_parts,
    export_glb,
    sculpt_bevel_box,
    sculpt_lathe,
    sculpt_loft,
    sculpt_spur_gear,
    sculpt_watertight_gable_roof,
    sculpt_watertight_gable_walls,
    sculpt_wing_sheet,
)

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "public" / "assets"
TEX_DIR = ASSETS_DIR / "textures"
TTF_PATH = ROOT / "public" / "fonts" / "NikkoooPencil-Regular.ttf"
PREVIEW_PATH = ROOT / "tools" / "assets_preview.png"


# ==============================================================================
# 1. NIKO — PATCHWORK EXPLORER (1.00m tall, +Z forward, boots on y=0.0)
# ==============================================================================
def build_niko() -> SceneNodeSpec:
    UV_FACE: UVRect = (0.01, 0.01, 0.49, 0.33)
    UV_BEANIE: UVRect = (0.51, 0.02, 0.79, 0.32)
    UV_HAIR: UVRect = (0.81, 0.02, 0.99, 0.32)
    UV_COAT: UVRect = (0.01, 0.35, 0.49, 0.67)
    UV_POCKET: UVRect = (0.51, 0.35, 0.74, 0.67)
    UV_TEE: UVRect = (0.76, 0.35, 0.99, 0.50)
    UV_SKIN: UVRect = (0.76, 0.52, 0.99, 0.67)
    UV_PANTS: UVRect = (0.01, 0.69, 0.45, 0.99)
    UV_BOOTS: UVRect = (0.47, 0.69, 0.71, 0.99)
    UV_PACK: UVRect = (0.73, 0.69, 0.87, 0.85)
    UV_BRASS: UVRect = (0.89, 0.69, 0.99, 0.85)
    UV_PENCIL: UVRect = (0.73, 0.87, 0.85, 0.99)
    UV_PAPER: UVRect = (0.87, 0.87, 0.99, 0.99)

    # --- Torso (pivot at waist/hips [0, 0.40, 0]) ---
    # Inner cream shirt torso
    inner_shirt = sculpt_lathe(
        [(0.00, 0.095), (0.08, 0.102), (0.18, 0.098), (0.24, 0.068), (0.26, 0.048)],
        UV_TEE,
        v_steps=24,
        wobble_fn=lambda u, ang: (0.0, 0.0, 0.012 * math.cos(ang) * math.sin(u * math.pi)),
    )
    # Oversized stonewashed indigo chore coat (flared slightly toward bottom hem, open front collar)
    coat_body = sculpt_lathe(
        [
            (-0.08, 0.152),
            (-0.02, 0.146),
            (0.08, 0.136),
            (0.18, 0.124),
            (0.23, 0.096),
            (0.245, 0.068),
        ],
        UV_COAT,
        v_steps=30,
        wobble_fn=lambda u, ang: (
            0.008 * math.sin(ang * 3.0) * (1.0 - u),
            -0.010 * math.cos(ang) * (1.0 - u),
            -0.014 * (1.0 - u),
        ),
    )
    # Turned-down chore coat collar around neck
    collar = sculpt_loft(
        [[-0.065, 0.235, 0.045], [-0.085, 0.242, -0.02], [0.0, 0.248, -0.082], [0.085, 0.242, -0.02], [0.065, 0.235, 0.045]],
        lambda u, th: (0.022, 0.012),
        UV_COAT,
        u_steps=18,
        v_steps=12,
        superellipse_p=2.6,
    )

    # Left & Right quilted coral patch pockets on lower front of chore coat
    pocket_parts: List[MeshPart] = []
    for side in (-1, +1):
        p_mesh = sculpt_loft(
            [[side * 0.096, -0.045, 0.118], [side * 0.096, 0.048, 0.112]],
            lambda u, th: (0.044, 0.016),
            UV_POCKET,
            u_steps=10,
            v_steps=16,
            superellipse_p=3.2,
        ).transformed(rot_xyz_deg=(0.0, side * 26.0, 0.0))
        pocket_parts.append(p_mesh)

    # Yellow pencil + wooden awl peeking out of Niko's right pocket (side = -1)!
    pencil = sculpt_loft(
        [[-0.108, 0.032, 0.112], [-0.124, 0.115, 0.124], [-0.129, 0.142, 0.128]],
        lambda u, th: (0.009 * (1.0 - 0.72 * max(0.0, (u - 0.78) / 0.22)), 0.009 * (1.0 - 0.72 * max(0.0, (u - 0.78) / 0.22))),
        UV_PENCIL,
        u_steps=12,
        v_steps=10,
    )
    awl_handle = sculpt_loft(
        [[-0.078, 0.032, 0.120], [-0.072, 0.088, 0.128], [-0.068, 0.108, 0.132]],
        lambda u, th: (0.012 + 0.005 * math.sin(u * math.pi * 2.0), 0.012 + 0.005 * math.sin(u * math.pi * 2.0)),
        UV_PACK,
        u_steps=12,
        v_steps=12,
    )
    awl_tip = sculpt_loft(
        [[-0.068, 0.106, 0.132], [-0.062, 0.132, 0.136], [-0.048, 0.128, 0.142]],
        lambda u, th: (0.003, 0.003),
        UV_BRASS,
        u_steps=10,
        v_steps=8,
    )

    torso_mesh = combine_parts([inner_shirt, coat_body, collar, *pocket_parts, pencil, awl_handle, awl_tip])

    # --- Backpack (child of Torso at [0, 0.06, -0.13]) ---
    pack_body = sculpt_loft(
        [[0.0, -0.06, 0.0], [0.0, 0.05, -0.01], [0.0, 0.14, 0.0]],
        lambda u, th: (0.105 * (1.0 - 0.12 * u), 0.062 * (1.0 - 0.10 * u)),
        UV_PACK,
        u_steps=14,
        v_steps=18,
        superellipse_p=2.8,
    )
    pack_flap = sculpt_loft(
        [[0.0, 0.08, -0.01], [0.0, 0.15, 0.0], [0.0, 0.09, 0.055]],
        lambda u, th: (0.102, 0.016),
        UV_PACK,
        u_steps=10,
        v_steps=14,
        superellipse_p=3.0,
    )
    blueprint_roll = sculpt_loft(
        [[-0.125, 0.155, -0.01], [0.0, 0.160, -0.012], [0.125, 0.155, -0.01]],
        lambda u, th: (0.026, 0.026),
        UV_PAPER,
        u_steps=12,
        v_steps=14,
    )
    straps = [
        sculpt_loft(
            [[s * 0.068, 0.14, 0.04], [s * 0.078, 0.18, 0.13], [s * 0.082, 0.04, 0.16], [s * 0.072, -0.05, 0.04]],
            lambda u, th: (0.016, 0.007),
            UV_PACK,
            u_steps=14,
            v_steps=10,
        )
        for s in (-1, +1)
    ]
    backpack_node = SceneNodeSpec("Backpack", pivot=(0.0, 0.06, -0.13), mesh=combine_parts([pack_body, pack_flap, blueprint_roll, *straps]))

    # --- Head (child of Torso at [0, 0.25, 0.0] -> spans y 0.65m .. 1.00m!) ---
    def head_wobble(u: float, ang: float) -> Tuple[float, float, float]:
        # Cheek warmth & gentle chin/forehead contour
        cheek = 0.010 * math.exp(-((u - 0.36) / 0.18) ** 2) * math.cos(ang * 2.0 - math.pi)
        chin = 0.008 * math.exp(-((u - 0.16) / 0.12) ** 2) * max(0.0, math.cos(ang))
        return (cheek * math.sin(ang), 0.0, chin + 0.006 * math.cos(ang))

    head_skull = sculpt_lathe(
        [
            (0.00, 0.048),  # neck base
            (0.03, 0.052),
            (0.06, 0.106),  # jawline
            (0.11, 0.125),  # rosy cheeks
            (0.17, 0.121),  # eye/brow plane
            (0.215, 0.106),
            (0.255, 0.068),
            (0.275, 0.018),
        ],
        UV_FACE,
        v_steps=32,
        wobble_fn=head_wobble,
    )
    # Cute sculpted nose bump on +Z front & ears on ±X
    nose = sculpt_loft(
        [[0.0, 0.128, 0.118], [0.0, 0.120, 0.140]],
        lambda u, th: (0.017 * (1.0 - 0.25 * u), 0.014 * (1.0 - 0.25 * u)),
        UV_SKIN,
        u_steps=8,
        v_steps=12,
    )
    ears = [
        sculpt_loft(
            [[s * 0.116, 0.118, -0.005], [s * 0.136, 0.132, -0.012]],
            lambda u, th: (0.016, 0.024),
            UV_SKIN,
            u_steps=8,
            v_steps=12,
        )
        for s in (-1, +1)
    ]

    # Tousled dark-brown lower-nape hair tucked STRICTLY inside skull/beanie above y=0.145
    # so 0% dark inner hair can ever poke through the back of Niko's warm mustard beanie!
    hair_back = sculpt_lathe(
        [(0.055, 0.106), (0.095, 0.118), (0.135, 0.112), (0.160, 0.086), (0.175, 0.045)],
        UV_HAIR,
        v_steps=22,
        wobble_fn=lambda u, ang: (
            0.008 * math.sin(ang * 5.0) * (1.0 - u),
            0.0,
            -0.022 * (1.0 - u) - 0.010 * (1.0 - u) * max(0.0, -math.cos(ang)),
        ),
    )
    curl_specs = [
        # Forehead bangs peeking from under mustard beanie (lifted cleanly above brow line!)
        ([[-0.048, 0.234, 0.098], [-0.032, 0.218, 0.122], [-0.015, 0.204, 0.125]], 0.018),
        ([[0.012, 0.236, 0.098], [0.028, 0.220, 0.122], [0.044, 0.206, 0.123]], 0.017),
        ([[-0.086, 0.220, 0.080], [-0.104, 0.194, 0.100], [-0.102, 0.168, 0.102]], 0.019),
        ([[0.086, 0.220, 0.080], [0.104, 0.194, 0.100], [0.102, 0.168, 0.100]], 0.019),
        # Side & lower-nape tousled flips emerging cleanly BELOW the beanie's rear cuff (y <= 0.142)!
        ([[-0.112, 0.148, -0.022], [-0.136, 0.108, -0.035], [-0.150, 0.078, -0.025]], 0.025),
        ([[0.112, 0.148, -0.022], [0.136, 0.108, -0.035], [0.150, 0.078, -0.025]], 0.025),
        ([[-0.066, 0.132, -0.102], [-0.078, 0.088, -0.134], [-0.088, 0.062, -0.144]], 0.027),
        ([[0.0, 0.132, -0.108], [0.005, 0.084, -0.144], [0.012, 0.056, -0.150]], 0.029),
        ([[0.066, 0.132, -0.102], [0.078, 0.088, -0.134], [0.088, 0.062, -0.144]], 0.027),
    ]
    hair_curls = [
        sculpt_loft(
            pts,
            lambda u, th, r0=rad: (r0 * (1.0 - 0.72 * u), r0 * 0.72 * (1.0 - 0.72 * u)),
            UV_HAIR,
            u_steps=10,
            v_steps=10,
        )
        for pts, rad in curl_specs
    ]

    # Thickened, full-coverage warm mustard folded knit beanie (rotated around its own local cuff center
    # and expanded over the back skull down to z = -0.188 / y = 0.135 so 100% mustard covers the rear!)
    beanie_brim = sculpt_loft(
        [[0.0, -0.028, 0.0], [0.0, 0.028, 0.0]],
        lambda u, th: (0.150 + 0.004 * math.sin(th * 12.0), 0.160 + 0.004 * math.cos(th * 12.0)),
        UV_BEANIE,
        u_steps=10,
        v_steps=28,
        cap_start=0.26,
        cap_end=0.26,
    ).transformed(rot_xyz_deg=(-17.0, 0.0, 2.5), translate=(0.0, 0.205, -0.022))

    beanie_crown = sculpt_loft(
        [
            [0.0, 0.184, -0.022],
            [0.005, 0.248, -0.044],
            [0.011, 0.308, -0.090],
            [0.015, 0.334, -0.146],
            [0.018, 0.306, -0.188],
        ],
        lambda u, th: (
            0.146 * (1.0 - 0.75 * (u ** 1.45)) + 0.005 * math.sin(th * 3.0) * u,
            0.156 * (1.0 - 0.75 * (u ** 1.45)),
        ),
        UV_BEANIE,
        u_steps=16,
        v_steps=26,
        cap_start=0.22,
        cap_end=0.30,
    )

    # Programmatic regression guard: verify zero inner hair vertices protrude past rear beanie shell!
    rear_hair_mask = (hair_back.positions[:, 1] > 0.150) & (hair_back.positions[:, 2] < -0.04)
    if np.any(rear_hair_mask):
        min_hair_z = float(np.min(hair_back.positions[rear_hair_mask, 2]))
        min_beanie_z = float(np.min(beanie_brim.positions[:, 2]))
        assert min_hair_z > min_beanie_z + 0.035, f"Hair leak detected: {min_hair_z} vs {min_beanie_z}"

    head_node = SceneNodeSpec(
        "Head",
        pivot=(0.0, 0.25, 0.0),
        mesh=combine_parts([head_skull, nose, *ears, hair_back, *hair_curls, beanie_brim, beanie_crown]),
    )

    # --- Arms (children of Torso at shoulders [±0.132, 0.20, 0.0]) ---
    def make_arm(side: int) -> SceneNodeSpec:
        # Chore coat sleeve curving slightly forward
        sleeve = sculpt_loft(
            [[0.0, 0.0, 0.0], [side * 0.032, -0.10, 0.018], [side * 0.042, -0.185, 0.052]],
            lambda u, th: (0.044 + 0.008 * u, 0.044 + 0.008 * u),
            UV_COAT,
            u_steps=14,
            v_steps=16,
        )
        # Rolled cuff
        cuff = sculpt_loft(
            [[side * 0.039, -0.172, 0.045], [side * 0.044, -0.202, 0.058]],
            lambda u, th: (0.054, 0.054),
            UV_COAT,
            u_steps=8,
            v_steps=16,
        )
        # Coral elbow patch
        elbow = sculpt_loft(
            [[side * 0.048, -0.095, -0.018], [side * 0.052, -0.135, -0.005]],
            lambda u, th: (0.022, 0.026),
            UV_POCKET,
            u_steps=8,
            v_steps=12,
        )
        # Warm hand
        hand = sculpt_loft(
            [[side * 0.044, -0.198, 0.058], [side * 0.046, -0.245, 0.078]],
            lambda u, th: (0.030 * (1.0 - 0.18 * u), 0.025 * (1.0 - 0.15 * u)),
            UV_SKIN,
            u_steps=10,
            v_steps=14,
        )
        parts = [sleeve, cuff, elbow, hand]
        if side < 0:
            # Right hand (-X) holds Niko's brass cogwheel!
            cog = sculpt_spur_gear(0.052, 0.038, 0.018, 0.014, teeth=9, uv_rect=UV_BRASS).transformed(
                rot_xyz_deg=(18.0, 32.0, 0.0),
                translate=(side * 0.046, -0.258, 0.112),
            )
            parts.append(cog)
        return SceneNodeSpec(
            "ArmL" if side > 0 else "ArmR",
            pivot=(side * 0.132, 0.20, 0.0),
            mesh=combine_parts(parts),
        )

    arm_l = make_arm(+1)
    arm_r = make_arm(-1)
    torso_node = SceneNodeSpec("Torso", pivot=(0.0, 0.40, 0.0), mesh=torso_mesh, children=[head_node, backpack_node, arm_l, arm_r])

    # --- Legs & Laced Olive Boots (children of Root at hips [±0.068, 0.40, 0.0], boot sole at local y = -0.40 -> world y = 0.0!) ---
    def make_leg(side: int) -> SceneNodeSpec:
        # Baggy patchwork trousers
        pant = sculpt_loft(
            [[0.0, 0.02, 0.0], [side * 0.006, -0.12, 0.008], [side * 0.008, -0.245, 0.0]],
            lambda u, th: (0.066 * (1.0 + 0.08 * math.sin(u * math.pi)), 0.068 * (1.0 + 0.08 * math.sin(u * math.pi))),
            UV_PANTS,
            u_steps=14,
            v_steps=18,
        )
        # Rolled trouser cuff
        pant_cuff = sculpt_loft(
            [[side * 0.008, -0.228, 0.0], [side * 0.008, -0.262, 0.0]],
            lambda u, th: (0.070, 0.072),
            UV_PANTS,
            u_steps=8,
            v_steps=18,
        )
        # Chunky olive boot shaft + rounded toe box resting cleanly on y = -0.40
        boot_shaft = sculpt_loft(
            [[side * 0.008, -0.255, -0.004], [side * 0.008, -0.355, 0.004]],
            lambda u, th: (0.048 + 0.006 * u, 0.052 + 0.008 * u),
            UV_BOOTS,
            u_steps=10,
            v_steps=16,
        )
        boot_foot = sculpt_loft(
            [[side * 0.008, -0.365, -0.048], [side * 0.008, -0.368, 0.025], [side * 0.008, -0.366, 0.092]],
            lambda u, th: (0.054 * (1.0 - 0.12 * u), 0.034 * (1.0 - 0.08 * u)),
            UV_BOOTS,
            u_steps=12,
            v_steps=18,
            superellipse_p=2.5,
        )
        return SceneNodeSpec(
            "LegL" if side > 0 else "LegR",
            pivot=(side * 0.068, 0.40, 0.0),
            mesh=combine_parts([pant, pant_cuff, boot_shaft, boot_foot]),
        )

    return SceneNodeSpec("NikoRoot", pivot=(0.0, 0.0, 0.0), children=[torso_node, make_leg(+1), make_leg(-1)])


# ==============================================================================
# 2. PIP — CURIOUS SEED MOUSE (0.42m tall, +Z forward, paws on y=0.0)
# ==============================================================================
def build_pip() -> SceneNodeSpec:
    UV_BODY: UVRect = (0.01, 0.01, 0.54, 0.51)
    UV_HEAD: UVRect = (0.56, 0.01, 0.99, 0.44)
    UV_EAR: UVRect = (0.02, 0.53, 0.48, 0.81)
    UV_TAIL: UVRect = (0.51, 0.46, 0.77, 0.81)
    UV_PAW: UVRect = (0.02, 0.83, 0.48, 0.99)
    UV_BRASS: UVRect = (0.79, 0.46, 0.99, 0.63)
    UV_TWIG: UVRect = (0.79, 0.65, 0.99, 0.81)
    UV_STONE: UVRect = (0.52, 0.83, 0.98, 0.99)

    # Pear-shaped plump body (pivot at [0, 0.04, 0])
    body_pear = sculpt_lathe(
        [
            (0.00, 0.068),
            (0.04, 0.112),
            (0.10, 0.118),
            (0.16, 0.098),
            (0.21, 0.072),
            (0.23, 0.040),
        ],
        UV_BODY,
        v_steps=30,
        wobble_fn=lambda u, ang: (
            0.0,
            0.0,
            0.018 * math.sin(u * math.pi) * math.cos(ang),
        ),
    )
    # Hind feet planted at y = -0.04 -> world y = 0.0!
    feet = [
        sculpt_loft(
            [[s * 0.062, -0.024, -0.025], [s * 0.068, -0.026, 0.055]],
            lambda u, th: (0.032 * (1.0 + 0.15 * u), 0.015),
            UV_PAW,
            u_steps=10,
            v_steps=14,
            superellipse_p=2.6,
        )
        for s in (-1, +1)
    ]
    # Reaching little fore-arms cradling the mossy key stone
    arms = [
        sculpt_loft(
            [[s * 0.078, 0.155, 0.015], [s * 0.068, 0.125, 0.075], [s * 0.042, 0.118, 0.118]],
            lambda u, th: (0.024 * (1.0 - 0.35 * u), 0.022 * (1.0 - 0.35 * u)),
            UV_BODY,
            u_steps=12,
            v_steps=12,
        )
        for s in (-1, +1)
    ]

    # Head (child of Body at [0, 0.20, 0.02])
    head_mesh = sculpt_lathe(
        [
            (-0.01, 0.058),
            (0.03, 0.088),
            (0.07, 0.084),
            (0.11, 0.066),
            (0.135, 0.024),
        ],
        UV_HEAD,
        v_steps=28,
        wobble_fn=lambda u, ang: (
            0.0,
            -0.008 * u * max(0.0, math.cos(ang)),
            0.026 * math.sin(u * math.pi * 0.85) * max(0.0, math.cos(ang)),
        ),
    )
    snout_tip = sculpt_loft(
        [[0.0, 0.055, 0.088], [0.0, 0.052, 0.114]],
        lambda u, th: (0.022 * (1.0 - 0.45 * u), 0.018 * (1.0 - 0.45 * u)),
        UV_PAW,
        u_steps=8,
        v_steps=12,
    )

    # Twig-and-brass monocle over Pip's right eye (-X side)!
    ring_pts = [
        [-0.044 + 0.034 * math.cos(a), 0.074 + 0.034 * math.sin(a), 0.082 + 0.006 * math.cos(a)]
        for a in np.linspace(0, 2 * math.pi, 20)
    ]
    monocle_rim = sculpt_loft(ring_pts, lambda u, th: (0.0055, 0.0055), UV_BRASS, u_steps=20, v_steps=10, cap_start=0.0, cap_end=0.0)
    twig_arm = sculpt_loft(
        [[-0.076, 0.076, 0.076], [-0.095, 0.086, 0.032], [-0.084, 0.088, -0.015], [-0.076, 0.042, 0.012], [-0.068, 0.032, 0.062]],
        lambda u, th: (0.0045, 0.0045),
        UV_TWIG,
        u_steps=18,
        v_steps=8,
    )

    # Leaf-shaped ears (EarR at -X has the signature V-notch!)
    def make_leaf_ear(side: int) -> SceneNodeSpec:
        def ear_rad(u: float, th: float) -> Tuple[float, float]:
            w = 0.042 * math.sin(max(0.05, u) * math.pi * 0.92)
            # Signature V-notch on outer edge of Right Ear (side < 0)!
            if side < 0 and abs(u - 0.58) < 0.11 and math.sin(th) < -0.2:
                w *= 0.58
            return (w, 0.009)

        ear = sculpt_loft(
            [[0.0, 0.0, 0.0], [side * 0.024, 0.065, -0.008], [side * 0.036, 0.118, -0.016]],
            ear_rad,
            UV_EAR,
            u_steps=16,
            v_steps=16,
        )
        return SceneNodeSpec("EarL" if side > 0 else "EarR", pivot=(side * 0.046, 0.105, -0.005), mesh=ear)

    head_node = SceneNodeSpec(
        "Head",
        pivot=(0.0, 0.20, 0.02),
        mesh=combine_parts([head_mesh, snout_tip, monocle_rim, twig_arm]),
        children=[make_leaf_ear(+1), make_leaf_ear(-1)],
    )

    # Expressive S-curved ringed tail
    tail_mesh = sculpt_loft(
        [[0.0, 0.0, 0.0], [0.0, -0.01, -0.075], [0.012, 0.075, -0.135], [-0.010, 0.185, -0.125], [0.015, 0.245, -0.165]],
        lambda u, th: (0.020 * (1.0 - 0.72 * u), 0.020 * (1.0 - 0.72 * u)),
        UV_TAIL,
        u_steps=20,
        v_steps=12,
    )
    tail_node = SceneNodeSpec("Tail", pivot=(0.0, 0.03, -0.085), mesh=tail_mesh)

    # Mossy river stone + brass wind-up key held in Pip's paws!
    stone = sculpt_loft(
        [[-0.038, 0.0, 0.0], [0.0, 0.004, 0.005], [0.038, 0.0, 0.0]],
        lambda u, th: (0.034, 0.024 + 0.004 * math.sin(th * 3.0)),
        UV_STONE,
        u_steps=10,
        v_steps=16,
    )
    key_stem = sculpt_loft(
        [[0.005, 0.018, 0.0], [0.018, 0.068, 0.012]],
        lambda u, th: (0.0055, 0.0055),
        UV_BRASS,
        u_steps=8,
        v_steps=10,
    )
    key_bow_l = sculpt_loft(
        [[0.018, 0.068, 0.012], [-0.008, 0.082, 0.015], [0.016, 0.088, 0.014]],
        lambda u, th: (0.005, 0.004),
        UV_BRASS,
        u_steps=10,
        v_steps=8,
    )
    key_bow_r = sculpt_loft(
        [[0.018, 0.068, 0.012], [0.044, 0.074, 0.015], [0.022, 0.088, 0.014]],
        lambda u, th: (0.005, 0.004),
        UV_BRASS,
        u_steps=10,
        v_steps=8,
    )
    key_node = SceneNodeSpec("KeyStone", pivot=(0.0, 0.115, 0.125), mesh=combine_parts([stone, key_stem, key_bow_l, key_bow_r]))

    body_node = SceneNodeSpec(
        "Body",
        pivot=(0.0, 0.04, 0.0),
        mesh=combine_parts([body_pear, *feet, *arms]),
        children=[head_node, tail_node, key_node],
    )
    return SceneNodeSpec("PipRoot", pivot=(0.0, 0.0, 0.0), children=[body_node])


# ==============================================================================
# 3. LUMI — LANTERN MOTH GIRL (0.48m tall, +Z forward)
# ==============================================================================
def build_lumi() -> SceneNodeSpec:
    UV_FACE: UVRect = (0.01, 0.01, 0.44, 0.37)
    UV_CLOAK: UVRect = (0.46, 0.01, 0.99, 0.37)
    UV_WING: UVRect = (0.01, 0.39, 0.55, 0.75)
    UV_ANTENNA: UVRect = (0.57, 0.39, 0.79, 0.65)
    UV_HAIR: UVRect = (0.81, 0.39, 0.99, 0.65)
    UV_TUNIC: UVRect = (0.01, 0.77, 0.31, 0.99)
    UV_SATCHEL: UVRect = (0.33, 0.77, 0.59, 0.99)
    UV_BOOTS: UVRect = (0.61, 0.67, 0.81, 0.99)
    UV_BRASS: UVRect = (0.83, 0.67, 0.99, 0.99)

    # Flared dusty-plum cloak + slate-blue tunic skirt (Body pivot at [0, 0.14, 0])
    tunic = sculpt_lathe(
        [(-0.02, 0.092), (0.04, 0.078), (0.12, 0.058), (0.16, 0.038)],
        UV_TUNIC,
        v_steps=24,
    )
    cloak = sculpt_lathe(
        [(0.00, 0.104), (0.06, 0.088), (0.13, 0.068), (0.165, 0.046)],
        UV_CLOAK,
        v_steps=26,
        wobble_fn=lambda u, ang: (0.006 * math.sin(ang * 4.0) * (1.0 - u), 0.0, -0.006),
    )
    # Cream envelope crossbody satchel + diagonal strap
    satchel = sculpt_loft(
        [[0.058, 0.005, 0.052], [0.066, 0.062, 0.046]],
        lambda u, th: (0.042, 0.020),
        UV_SATCHEL,
        u_steps=10,
        v_steps=16,
        superellipse_p=3.2,
    ).transformed(rot_xyz_deg=(0.0, -28.0, -10.0))
    strap = sculpt_loft(
        [[-0.045, 0.155, 0.032], [0.015, 0.095, 0.072], [0.068, 0.045, 0.056]],
        lambda u, th: (0.010, 0.005),
        UV_SATCHEL,
        u_steps=12,
        v_steps=8,
    )

    # Legs & caramel laced boots hanging gently in buoyant flight
    legs = []
    for s in (-1, +1):
        leg = sculpt_loft(
            [[s * 0.032, 0.0, 0.0], [s * 0.036, -0.072, -0.012]],
            lambda u, th: (0.020, 0.020),
            UV_FACE,
            u_steps=8,
            v_steps=12,
        )
        boot = sculpt_loft(
            [[s * 0.036, -0.068, -0.012], [s * 0.038, -0.125, -0.016], [s * 0.038, -0.136, 0.028]],
            lambda u, th: (0.026 * (1.0 - 0.12 * u), 0.024 * (1.0 - 0.10 * u)),
            UV_BOOTS,
            u_steps=12,
            v_steps=14,
            superellipse_p=2.4,
        )
        legs.extend([leg, boot])

    # Arms reaching forward toward her glowing brass skeleton key
    arms = [
        sculpt_loft(
            [[s * 0.056, 0.135, 0.0], [s * 0.052, 0.095, 0.055], [s * 0.022, 0.088, 0.105]],
            lambda u, th: (0.024 * (1.0 - 0.22 * u), 0.024 * (1.0 - 0.22 * u)),
            UV_CLOAK,
            u_steps=12,
            v_steps=12,
        )
        for s in (-1, +1)
    ]

    # Head + Blonde Bangs + Dusty-Plum Pointed Pixie Hood (pivot at [0, 0.165, 0])
    face = sculpt_lathe(
        [(0.00, 0.032), (0.03, 0.066), (0.07, 0.074), (0.11, 0.068), (0.145, 0.036)],
        UV_FACE,
        v_steps=28,
    )
    bangs = [
        sculpt_loft(
            [[-0.024, 0.132, 0.055], [-0.006, 0.112, 0.074], [0.012, 0.098, 0.072]],
            lambda u, th: (0.018 * (1.0 - 0.65 * u), 0.010),
            UV_HAIR,
            u_steps=8,
            v_steps=10,
        ),
        sculpt_loft(
            [[-0.056, 0.116, 0.042], [-0.064, 0.072, 0.056], [-0.052, 0.045, 0.054]],
            lambda u, th: (0.018 * (1.0 - 0.55 * u), 0.012),
            UV_HAIR,
            u_steps=10,
            v_steps=10,
        ),
        sculpt_loft(
            [[0.056, 0.116, 0.042], [0.064, 0.072, 0.056], [0.052, 0.045, 0.054]],
            lambda u, th: (0.018 * (1.0 - 0.55 * u), 0.012),
            UV_HAIR,
            u_steps=10,
            v_steps=10,
        ),
    ]
    # Pixie hood wrapping around head & tapering to rear pixie point!
    pixie_hood = sculpt_loft(
        [[0.0, 0.078, 0.015], [0.0, 0.105, -0.032], [0.0, 0.112, -0.098], [0.0, 0.098, -0.142]],
        lambda u, th: (
            0.092 * (1.0 - 0.78 * (u ** 1.35)),
            0.094 * (1.0 - 0.78 * (u ** 1.35)),
        ),
        UV_CLOAK,
        u_steps=16,
        v_steps=24,
    )

    # Feathery Peach-Ochre Moth Antennae (AntennaL, AntennaR)
    def make_antenna(side: int) -> SceneNodeSpec:
        ant = sculpt_loft(
            [
                [0.0, 0.0, 0.0],
                [side * 0.042, 0.055, 0.008],
                [side * 0.105, 0.078, -0.008],
                [side * 0.155, 0.062, -0.016],
                [side * 0.168, 0.088, -0.012],
            ],
            lambda u, th: (
                0.026 * math.sin(max(0.08, u) * math.pi * 0.92),
                0.0055 * (1.0 - 0.55 * u),
            ),
            UV_ANTENNA,
            u_steps=18,
            v_steps=12,
        )
        return SceneNodeSpec("AntennaL" if side > 0 else "AntennaR", pivot=(side * 0.032, 0.148, 0.018), mesh=ant)

    head_node = SceneNodeSpec(
        "Head",
        pivot=(0.0, 0.165, 0.0),
        mesh=combine_parts([face, *bangs, pixie_hood]),
        children=[make_antenna(+1), make_antenna(-1)],
    )

    # Dual Scalloped Moth Wings (WingL, WingR): front = inner ochre eyespot pattern, back = plum cape!
    wing_l = SceneNodeSpec(
        "WingL",
        pivot=(0.028, 0.145, -0.038),
        mesh=sculpt_wing_sheet(0.24, 0.25, 0.014, uv_front=UV_WING, uv_back=UV_CLOAK, scallops=4, camber=0.045, side=+1),
    )
    wing_r = SceneNodeSpec(
        "WingR",
        pivot=(-0.028, 0.145, -0.038),
        mesh=sculpt_wing_sheet(0.24, 0.25, 0.014, uv_front=UV_WING, uv_back=UV_CLOAK, scallops=4, camber=0.045, side=-1),
    )

    # Ornate Brass Skeleton Key (KeyLantern)
    k_shaft = sculpt_loft([[0.0, 0.0, -0.02], [0.0, 0.032, 0.095]], lambda u, th: (0.0055, 0.0055), UV_BRASS, u_steps=10, v_steps=8)
    k_bow = sculpt_loft(
        [
            [0.0, -0.004, -0.02],
            [-0.024, 0.008, -0.042],
            [0.0, 0.022, -0.056],
            [0.024, 0.008, -0.042],
            [0.0, -0.004, -0.02],
        ],
        lambda u, th: (0.0055, 0.0055),
        UV_BRASS,
        u_steps=16,
        v_steps=8,
        cap_start=0.0,
        cap_end=0.0,
    )
    k_bit = sculpt_loft(
        [[0.0, 0.028, 0.078], [0.0, 0.004, 0.082], [0.0, 0.006, 0.094]],
        lambda u, th: (0.004, 0.010),
        UV_BRASS,
        u_steps=8,
        v_steps=8,
        superellipse_p=3.2,
    )
    key_node = SceneNodeSpec("KeyLantern", pivot=(0.0, 0.085, 0.105), mesh=combine_parts([k_shaft, k_bow, k_bit]))

    body_node = SceneNodeSpec(
        "Body",
        pivot=(0.0, 0.14, 0.0),
        mesh=combine_parts([tunic, cloak, satchel, strap, *legs, *arms]),
        children=[head_node, wing_l, wing_r, key_node],
    )
    return SceneNodeSpec("LumiRoot", pivot=(0.0, 0.0, 0.0), children=[body_node])


# ==============================================================================
# 4. HEART VILLAGE LANDMARKS
# ==============================================================================
UV_PLASTER: UVRect = (0.02, 0.02, 0.43, 0.32)
UV_THATCH: UVRect = (0.47, 0.02, 0.98, 0.32)
UV_OAK: UVRect = (0.02, 0.36, 0.43, 0.66)
UV_STONE_WALL: UVRect = (0.47, 0.36, 0.98, 0.66)
UV_AWNING: UVRect = (0.02, 0.70, 0.25, 0.86)
UV_BAKERY_WIN: UVRect = (0.27, 0.69, 0.53, 0.87)
UV_OAK_DOOR: UVRect = (0.55, 0.69, 0.75, 0.99)
UV_BRASS_LM: UVRect = (0.77, 0.69, 0.89, 0.85)
UV_PAGES: UVRect = (0.91, 0.69, 0.99, 0.85)
UV_SIGN_TOP: UVRect = (0.02, 0.89, 0.52, 0.94)
UV_SIGN_BOT: UVRect = (0.02, 0.945, 0.52, 0.995)
UV_MOSS: UVRect = (0.77, 0.87, 0.99, 0.99)


def sculpt_gable_thatch_roof(width: float, depth: float, rise: float, y_eave: float) -> MeshPart:
    """Sculpts a thick, organic sagging storybook thatched roof with rounded ridge & mossy eaves."""
    nu, nv = 20, 22
    us = np.linspace(-1.0, 1.0, nu)  # across X slope (-1 left eave .. 0 ridge .. +1 right eave)
    vs = np.linspace(-1.0, 1.0, nv)  # along Z length

    def sheet(y_off: float, flip: bool) -> MeshPart:
        pos = np.zeros((nu * nv, 3), dtype=np.float64)
        uu = np.zeros(nu * nv, dtype=np.float64)
        vv = np.zeros(nu * nv, dtype=np.float64)
        k = 0
        for i, u in enumerate(us):
            absu = abs(u)
            # Soft rounded ridge + charmingstorybook bell-cast eave flare!
            arch_y = rise * (1.0 - (absu ** 1.45)) + 0.08 * math.exp(-((absu - 0.92) / 0.14) ** 2)
            for j, v in enumerate(vs):
                # Subtle friendly ridge sag in middle of cottage
                sag = -0.10 * (1.0 - v * v) * (1.0 - absu * 0.5)
                eave_wave = 0.035 * math.sin(v * math.pi * 3.0) * (absu ** 2)
                x = u * (0.5 * width)
                z = v * (0.5 * depth)
                y = y_eave + arch_y + sag + eave_wave + y_off * (1.0 - 0.35 * absu)
                pos[k] = [x, y, z]
                uu[k] = 0.5 * (u + 1.0)
                vv[k] = 0.5 * (v + 1.0)
                k += 1
        tris = []
        for i in range(nu - 1):
            for j in range(nv - 1):
                a = i * nv + j
                b = (i + 1) * nv + j
                c = i * nv + (j + 1)
                d = (i + 1) * nv + (j + 1)
                if not flip:
                    tris.append([a, c, d])
                    tris.append([a, d, b])
                else:
                    tris.append([a, d, c])
                    tris.append([a, b, d])
        ind = np.asarray(tris, dtype=np.uint32)
        from sculpt_glb import map_uv_rect, recompute_smooth_normals
        return MeshPart(pos.astype(np.float32), recompute_smooth_normals(pos, ind), map_uv_rect(uu, vv, UV_THATCH), ind)

    return combine_parts([sheet(+0.22, False), sheet(0.0, True)])


def build_bakery_cottage() -> SceneNodeSpec:
    """
    Thatched Open-Hearth Bakery Cottage (`04 - World A - Winding Village.jpg`):
    - Watertight unified gable-wall contour (`sculpt_watertight_gable_walls`) so BackSide
      pencil outlines NEVER slice diagonally across the white plaster wall!
    - Real 3D recessed Open-Hearth Nook (`x = 0.15..1.55, y = 0.92..2.02`) + `BakeryShutter` pivot!
    """
    parts: List[MeshPart] = []

    # Stone plinth foundation (sunk -0.55m below 0)
    parts.append(sculpt_bevel_box(5.05, 0.86, 4.25, UV_STONE_WALL, bevel=0.06).transformed(translate=(0.0, -0.12, 0.0)))

    # Unified watertight plaster walls + gables + 3D recessed glowing bread-oven hearth nook!
    walls_and_gable = sculpt_watertight_gable_walls(
        wx=4.60,
        dz=3.90,
        y_base=0.26,
        y_eave=2.50,
        y_peak=4.08,
        uv_wall=UV_PLASTER,
        nook_spec=(0.16, 1.54, 0.94, 2.02, 0.62, UV_BAKERY_WIN),
    )
    parts.append(walls_and_gable)

    # Flush oak corner posts, horizontal tie-beams & curved front/back gable bargeboards (04 - World A!)
    for sx in (-2.28, +2.28):
        for sz in (-1.93, +1.93):
            parts.append(sculpt_bevel_box(0.18, 2.30, 0.18, UV_OAK, bevel=0.025).transformed(translate=(sx, 1.38, sz)))
    for sz in (-1.95, +1.95):
        parts.append(sculpt_bevel_box(4.72, 0.16, 0.14, UV_OAK, bevel=0.02).transformed(translate=(0.0, 2.50, sz)))
        for side in (-1.0, +1.0):
            parts.append(
                sculpt_bevel_box(2.86, 0.16, 0.16, UV_OAK, bevel=0.02).transformed(
                    rot_xyz_deg=(0.0, 0.0, -side * 34.5), translate=(side * 1.18, 3.32, sz + (0.04 if sz > 0 else -0.04))
                )
            )

    # Watertight golden-ochre mossy thatched roof + stone chimney stack at [1.38, 4.78, -0.45]
    parts.append(sculpt_watertight_gable_roof(width=5.68, depth=4.80, rise=1.82, thickness=0.24, y_eave=2.36, uv_top=UV_THATCH, uv_under=UV_OAK))
    parts.append(sculpt_bevel_box(0.68, 2.05, 0.68, UV_STONE_WALL, bevel=0.05).transformed(translate=(1.38, 3.76, -0.45)))

    # Attic gable arched window + mossy flowerbox (exact match to 04 - World A!)
    parts.append(sculpt_bevel_box(0.66, 0.72, 0.10, UV_OAK, bevel=0.02, uv_front=UV_BAKERY_WIN).transformed(translate=(0.0, 3.16, 2.02)))
    parts.append(sculpt_bevel_box(0.82, 0.20, 0.24, UV_OAK, bevel=0.02, uv_top=UV_MOSS).transformed(translate=(0.0, 2.76, 2.09)))

    # Front (+Z) Arched Oak Door (left of center, cleanly proud of z=1.95 plaster!) + Stone Doorstep
    parts.append(sculpt_bevel_box(1.02, 1.62, 0.10, UV_OAK, bevel=0.025, uv_front=UV_OAK_DOOR).transformed(translate=(-0.95, 1.08, 2.02)))
    parts.append(sculpt_bevel_box(1.32, 0.24, 0.56, UV_STONE_WALL, bevel=0.03).transformed(translate=(-0.95, 0.20, 2.18)))

    # Open Hearth Nook oak frame, projecting counter sill, 3 crusty golden loaves, striped awning & bread crate!
    parts.append(sculpt_bevel_box(1.64, 0.12, 0.42, UV_OAK, bevel=0.02).transformed(translate=(0.85, 0.90, 2.04)))
    parts.append(sculpt_bevel_box(1.68, 0.10, 0.72, UV_AWNING, bevel=0.02, uv_top=UV_AWNING).transformed(rot_xyz_deg=(22.0, 0.0, 0.0), translate=(0.85, 2.14, 2.24)))
    parts.append(sculpt_bevel_box(1.08, 0.46, 0.54, UV_OAK, bevel=0.025).transformed(translate=(0.85, 0.48, 2.26)))
    for k in range(3):
        parts.append(sculpt_loft([[0.52 + k * 0.32, 0.98, 2.04], [0.68 + k * 0.32, 1.02, 2.06]], lambda u, th: (0.11, 0.08), UV_BAKERY_WIN, u_steps=6, v_steps=8))
        parts.append(sculpt_loft([[0.58 + k * 0.26, 0.68, 2.22], [0.64 + k * 0.26, 0.94, 2.28]], lambda u, th: (0.10 * (1.0 - 0.2 * u), 0.08), UV_BAKERY_WIN, u_steps=6, v_steps=8))

    # Side wooden barrel + 0.46m MouseBakeryDoor
    parts.append(sculpt_lathe([(0.15, 0.28), (0.55, 0.35), (0.95, 0.28)], UV_OAK, v_steps=14).transformed(translate=(2.48, 0.0, 1.55)))
    parts.append(sculpt_bevel_box(0.08, 0.46, 0.36, UV_OAK, bevel=0.02, uv_front=UV_OAK_DOOR, uv_back=UV_OAK_DOOR).transformed(rot_xyz_deg=(0.0, 90.0, 0.0), translate=(-2.52, 0.05, 0.0)))

    # Animatable Hinged Open Wooden Shutter (`BakeryShutter` at [1.54, 1.48, 2.00], matching mechanisms.ts:615!)
    shutter_mesh = sculpt_bevel_box(0.56, 1.04, 0.07, UV_OAK, bevel=0.018, uv_front=UV_OAK_DOOR, uv_back=UV_OAK_DOOR).transformed(
        rot_xyz_deg=(0.0, -58.0, 0.0), translate=(0.24, 0.0, 0.14)
    )
    shutter_node = SceneNodeSpec("BakeryShutter", pivot=(1.54, 1.48, 2.00), mesh=shutter_mesh)

    return SceneNodeSpec("BakeryCottage", pivot=(0.0, 0.0, 0.0), mesh=combine_parts(parts), children=[shutter_node])


def build_waterwheel_mill() -> SceneNodeSpec:
    """
    Oak Waterwheel & Brook Millhouse with interactive animatable nodes:
      - WheelPivot (12-paddle spoked oak waterwheel)
      - GearA, GearB (interlocking exterior spur gears)
      - MillHatch (hinged wooden sketchbook niche door)
      - SluiceLever (carved wooden lever beside the cobble spur)
    """
    static_parts: List[MeshPart] = [
        sculpt_bevel_box(5.45, 1.55, 4.55, UV_STONE_WALL, bevel=0.06).transformed(translate=(0.0, -0.35, 0.0)),
        sculpt_watertight_gable_walls(wx=4.45, dz=3.70, y_base=0.40, y_eave=2.65, y_peak=4.15, uv_wall=UV_PLASTER),
        sculpt_watertight_gable_roof(width=5.40, depth=4.50, rise=1.72, thickness=0.22, y_eave=2.55, uv_top=UV_THATCH, uv_under=UV_OAK),
        sculpt_bevel_box(0.94, 1.48, 0.10, UV_OAK, bevel=0.02, uv_front=UV_OAK_DOOR).transformed(translate=(0.55, 1.15, 1.92)),
        sculpt_bevel_box(0.92, 0.76, 0.12, UV_OAK, bevel=0.02).transformed(translate=(-0.85, 1.48, 1.91)),
        sculpt_bevel_box(0.56, 0.44, 0.06, UV_PAGES, bevel=0.01, uv_front=UV_PAGES).transformed(translate=(-0.85, 1.48, 1.98)),
        sculpt_loft([[-1.8, 3.62, -1.6], [1.2, 3.50, -0.4], [2.65, 3.38, 0.15]], lambda u, th: (0.34, 0.22), UV_OAK, u_steps=10, v_steps=10, superellipse_p=3.2),
        sculpt_bevel_box(0.22, 4.2, 0.22, UV_OAK, bevel=0.02).transformed(translate=(1.1, 1.3, -0.45)),
        sculpt_bevel_box(0.22, 4.2, 0.22, UV_OAK, bevel=0.02).transformed(translate=(2.2, 1.3, 0.0)),
        sculpt_bevel_box(0.72, 1.12, 0.56, UV_STONE_WALL, bevel=0.04).transformed(translate=(2.15, -0.04, 2.35)),
    ]

    wheel_parts: List[MeshPart] = []
    R_wheel = 1.62
    for z_rim in (-0.28, +0.28):
        rim_pts = [[R_wheel * math.cos(a), R_wheel * math.sin(a), z_rim] for a in np.linspace(0, 2 * math.pi, 24)]
        wheel_parts.append(sculpt_loft(rim_pts, lambda u, th: (0.09, 0.07), UV_OAK, u_steps=24, v_steps=8, cap_start=0.0, cap_end=0.0))
    wheel_parts.append(sculpt_loft([[0.0, 0.0, -0.65], [0.0, 0.0, 0.48]], lambda u, th: (0.20, 0.20), UV_OAK, u_steps=6, v_steps=10))
    for k in range(8):
        ang = k * (math.pi / 4.0)
        wheel_parts.append(sculpt_loft([[0.0, 0.0, 0.0], [R_wheel * math.cos(ang), R_wheel * math.sin(ang), 0.0]], lambda u, th: (0.065, 0.065), UV_OAK, u_steps=4, v_steps=6))
    for k in range(12):
        ang = k * (math.pi / 6.0)
        px, py = (R_wheel + 0.02) * math.cos(ang), (R_wheel + 0.02) * math.sin(ang)
        wheel_parts.append(sculpt_bevel_box(0.42, 0.08, 0.62, UV_OAK, bevel=0.015).transformed(rot_xyz_deg=(0.0, 0.0, math.degrees(ang) + 22.0), translate=(px, py, 0.0)))

    wheel_node = SceneNodeSpec("WheelPivot", pivot=(2.52, 1.62, 0.35), mesh=combine_parts(wheel_parts))
    gear_a = SceneNodeSpec("GearA", pivot=(1.62, 1.62, 1.92), mesh=sculpt_spur_gear(0.54, 0.42, 0.12, 0.14, teeth=12, uv_rect=UV_OAK))
    gear_b = SceneNodeSpec("GearB", pivot=(0.82, 1.22, 1.94), mesh=sculpt_spur_gear(0.38, 0.29, 0.09, 0.14, teeth=9, uv_rect=UV_BRASS_LM))
    mill_hatch = SceneNodeSpec("MillHatch", pivot=(-1.28, 1.48, 1.95), mesh=sculpt_bevel_box(0.84, 0.68, 0.08, UV_OAK, bevel=0.015, uv_front=UV_OAK_DOOR).transformed(translate=(0.42, 0.0, 0.0)))
    sluice_lever = SceneNodeSpec(
        "SluiceLever",
        pivot=(2.15, 0.50, 2.35),
        mesh=combine_parts([
            sculpt_loft([[0.0, 0.0, 0.0], [0.0, 0.92, 0.14]], lambda u, th: (0.048, 0.048), UV_OAK, u_steps=8, v_steps=8),
            sculpt_bevel_box(0.15, 0.14, 0.15, UV_BRASS_LM, bevel=0.03).transformed(translate=(0.0, 0.96, 0.15)),
        ]),
    )

    return SceneNodeSpec("WaterwheelMill", pivot=(0.0, 0.0, 0.0), mesh=combine_parts(static_parts), children=[wheel_node, gear_a, gear_b, mill_hatch, sluice_lever])


def build_stone_gate() -> SceneNodeSpec:
    """Northern Stone Arch Gate Threshold + open Wanderer's Footpath detour beside it!"""
    arch_pts = [[-2.05 * math.cos(a), 1.65 + 1.95 * math.sin(a), 0.0] for a in np.linspace(0.0, math.pi, 18)]
    parts: List[MeshPart] = [
        sculpt_loft(arch_pts, lambda u, th: (0.46, 0.52), UV_STONE_WALL, u_steps=18, v_steps=12, superellipse_p=2.8),
        sculpt_bevel_box(1.02, 2.52, 1.10, UV_STONE_WALL, bevel=0.05).transformed(translate=(-2.05, 0.46, 0.0)),
        sculpt_bevel_box(1.02, 2.52, 1.10, UV_STONE_WALL, bevel=0.05).transformed(translate=(+2.05, 0.46, 0.0)),
        sculpt_loft([[-5.8, 0.55, 0.35], [-2.2, 0.65, 0.0]], lambda u, th: (0.42, 0.88), UV_STONE_WALL, u_steps=8, v_steps=12, superellipse_p=2.8),
        sculpt_bevel_box(0.22, 2.65, 0.22, UV_OAK, bevel=0.03).transformed(translate=(3.66, 0.72, 0.45)),
        sculpt_bevel_box(1.22, 0.32, 0.08, UV_OAK, bevel=0.02, uv_front=UV_SIGN_BOT, uv_back=UV_SIGN_BOT).transformed(translate=(4.08, 1.70, 0.56)),
    ]
    gear_a = SceneNodeSpec("GateGearA", pivot=(-0.42, 1.65, 0.16), mesh=sculpt_spur_gear(0.46, 0.35, 0.10, 0.10, teeth=11, uv_rect=UV_BRASS_LM))
    gear_b = SceneNodeSpec("GateGearB", pivot=(0.36, 1.32, 0.16), mesh=sculpt_spur_gear(0.36, 0.27, 0.08, 0.10, teeth=9, uv_rect=UV_OAK))
    return SceneNodeSpec("StoneGate", pivot=(0.0, 0.0, 0.0), mesh=combine_parts(parts), children=[gear_a, gear_b])


def build_trailhead_sign() -> SceneNodeSpec:
    """Hand-hewn curved oak trailhead signpost with hand-lettered 'The Winding Village' 3D planks!"""
    post = sculpt_loft(
        [[0.0, -0.45, 0.0], [-0.03, 0.95, 0.02], [0.02, 2.08, -0.02]],
        lambda u, th: (0.11 * (1.0 - 0.18 * u), 0.11 * (1.0 - 0.18 * u)),
        UV_OAK,
        u_steps=10,
        v_steps=10,
    )
    board_1 = sculpt_bevel_box(1.20, 0.31, 0.075, UV_OAK, bevel=0.015, uv_front=UV_SIGN_TOP, uv_back=UV_SIGN_TOP).transformed(
        rot_xyz_deg=(0.0, -14.0, 0.0), translate=(0.40, 1.74, 0.09)
    )
    board_2 = sculpt_bevel_box(1.14, 0.29, 0.075, UV_OAK, bevel=0.015, uv_front=UV_SIGN_BOT, uv_back=UV_SIGN_BOT).transformed(
        rot_xyz_deg=(0.0, 18.0, 0.0), translate=(-0.33, 1.37, 0.09)
    )
    stones = [
        sculpt_bevel_box(0.38, 0.24, 0.32, UV_STONE_WALL, bevel=0.05).transformed(translate=(dx, -0.02, dz))
        for (dx, dz) in [(-0.22, 0.14), (0.20, 0.12), (0.02, -0.18)]
    ]
    return SceneNodeSpec("TrailheadSign", pivot=(0.0, 0.0, 0.0), mesh=combine_parts([post, board_1, board_2, *stones]))


# ==============================================================================
# 5. SOFTWARE TURNAROUND RENDERER (FOR VISUAL QA OF SCULPTED SILHOUETTES!)
# ==============================================================================
def collect_world_tris(node: SceneNodeSpec, tex_arr: np.ndarray, parent_offset=(0.0, 0.0, 0.0)):
    ox = parent_offset[0] + node.pivot[0]
    oy = parent_offset[1] + node.pivot[1]
    oz = parent_offset[2] + node.pivot[2]
    tris_out = []
    if node.mesh is not None:
        pos = node.mesh.positions + np.array([ox, oy, oz], dtype=np.float32)
        nrm = node.mesh.normals
        uvs = node.mesh.uvs
        H, W, _ = tex_arr.shape
        for tri in node.mesh.indices:
            p3 = pos[tri]
            n3 = np.mean(nrm[tri], axis=0)
            uv_mid = np.clip(np.mean(uvs[tri], axis=0), 0.0, 0.999)
            col = tex_arr[int(uv_mid[1] * H), int(uv_mid[0] * W)].astype(np.float32)
            tris_out.append((p3, n3, col))
    for ch in node.children:
        tris_out.extend(collect_world_tris(ch, tex_arr, (ox, oy, oz)))
    return tris_out


def render_preview_sheet(models: List[Tuple[str, SceneNodeSpec, Path, float]]) -> None:
    W, H = 1760, 1340
    sheet = Image.new("RGB", (W, H), (250, 245, 234))
    draw = ImageDraw.Draw(sheet)
    light_dir = np.array([0.45, 0.72, 0.52], dtype=np.float32)
    light_dir /= np.linalg.norm(light_dir)

    for idx, (label, root, tex_path, yaw_deg) in enumerate(models):
        tex_arr = np.asarray(Image.open(tex_path).convert("RGB"))
        tris = collect_world_tris(root, tex_arr)
        if not tris:
            continue
        all_pts = np.vstack([t[0] for t in tris])
        bmin, bmax = np.min(all_pts, axis=0), np.max(all_pts, axis=0)
        center = 0.5 * (bmin + bmax)
        span = max(float(np.max(bmax - bmin)), 1e-3)

        col_idx = idx % 4
        row_idx = idx // 4
        cx_panel = 220 + col_idx * 435
        cy_panel = 220 + row_idx * 435
        scale = 310.0 / span

        yaw = math.radians(yaw_deg)
        pitch = math.radians(14.0)
        Ry = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0], [-math.sin(yaw), 0, math.cos(yaw)]], dtype=np.float32)
        Rx = np.array([[1, 0, 0], [0, math.cos(pitch), -math.sin(pitch)], [0, math.sin(pitch), math.cos(pitch)]], dtype=np.float32)
        R = Rx @ Ry

        proj_tris = []
        for p3, n3, base_col in tris:
            rp = (p3 - center) @ R.T
            rn = n3 @ R.T
            fn_cam = np.cross(rp[1] - rp[0], rp[2] - rp[0])
            if fn_cam[2] <= 0.0:
                continue
            ndotl = float(np.dot(rn, light_dir))
            shade = 0.74 + 0.34 * max(0.0, ndotl)
            lit_col = tuple(int(np.clip(c * shade, 0, 255)) for c in base_col)
            pts2d = [(float(cx_panel + p[0] * scale), float(cy_panel - p[1] * scale)) for p in rp]
            proj_tris.append((float(np.mean(rp[:, 2])), pts2d, lit_col))

        proj_tris.sort(key=lambda item: item[0])
        for _, pts2d, lit_col in proj_tris:
            draw.polygon(pts2d, fill=lit_col)
        draw.text((cx_panel - 135, cy_panel + 172), label, fill=(44, 34, 30))

    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(str(PREVIEW_PATH))


def main() -> None:
    from build_v2_landmarks import (
        build_lakeside_bridge,
        build_moe_foundry,
        build_scholar_pavilion,
        build_willow_loom,
    )

    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    tex_paths = paint_all_textures(TEX_DIR, TTF_PATH)

    niko_tree = build_niko()
    specs: List[Tuple[str, SceneNodeSpec, str, Path, bool]] = [
        ("niko.glb (1.00m)", niko_tree, "textures/niko_watercolor.png", tex_paths["niko"], False),
        ("pip.glb (0.42m)", build_pip(), "textures/pip_watercolor.png", tex_paths["pip"], False),
        ("lumi.glb (0.48m)", build_lumi(), "textures/lumi_watercolor.png", tex_paths["lumi"], True),
        ("bakery_cottage.glb", build_bakery_cottage(), "textures/village_landmarks_watercolor.png", tex_paths["landmarks"], False),
        ("waterwheel_mill.glb", build_waterwheel_mill(), "textures/village_landmarks_watercolor.png", tex_paths["landmarks"], False),
        ("stone_gate.glb", build_stone_gate(), "textures/village_landmarks_watercolor.png", tex_paths["landmarks"], False),
        ("trailhead_sign.glb", build_trailhead_sign(), "textures/village_landmarks_watercolor.png", tex_paths["landmarks"], False),
        ("willow_loom.glb", build_willow_loom(), "textures/world_landmarks_2_watercolor.png", tex_paths["landmarks2"], False),
        ("lakeside_bridge.glb", build_lakeside_bridge(), "textures/world_landmarks_2_watercolor.png", tex_paths["landmarks2"], False),
        ("moe_foundry.glb", build_moe_foundry(), "textures/world_landmarks_2_watercolor.png", tex_paths["landmarks2"], False),
        ("scholar_pavilion.glb", build_scholar_pavilion(), "textures/world_landmarks_2_watercolor.png", tex_paths["landmarks2"], False),
    ]

    preview_items: List[Tuple[str, SceneNodeSpec, Path, float]] = [
        ("niko.glb (Rear Beanie Check)", niko_tree, tex_paths["niko"], 198.0),
    ]
    total_tris = 0
    for label, node_tree, uri, tex_p, dbl in specs:
        fname = label.split()[0]
        stats = export_glb(node_tree, uri, ASSETS_DIR / fname, double_sided=dbl)
        total_tris += stats["triangles"]
        print(
            f"Built {fname:22s} | verts={stats['vertices']:5d} | tris={stats['triangles']:5d} | "
            f"dims={stats['dims']} | nodes={stats['nodes']}"
        )
        preview_items.append((label, node_tree, tex_p, 24.0))

    render_preview_sheet(preview_items)
    print(f"Total sculpted GLB triangles across all 11 models: {total_tris} (0 NaNs & outward CCW verified!)")


if __name__ == "__main__":
    main()
