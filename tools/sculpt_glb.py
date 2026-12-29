#!/usr/bin/env python3
"""
tools/sculpt_glb.py
===================
Pure-Python organic 3D surface sculpting & binary glTF 2.0 (.glb) compiler.
Builds smooth Catmull-Rom parallel-transport tube lofts, scalloped wings/roofs,
lathed profiles, sculpted gears, and multi-node articulated hierarchies with
clean UV atlas chart mapping and guaranteed NaN-free smooth normals.
"""

from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np

UVRect = Tuple[float, float, float, float]  # (u0, v0, u1, v1) in [0, 1]


def safe_normalize(v: np.ndarray, eps: float = 1e-8) -> np.ndarray:
    norms = np.linalg.norm(v, axis=-1, keepdims=True)
    out = np.where(norms > eps, v / np.maximum(norms, eps), 0.0)
    # Fallback +Y normal if degenerate
    mask = (norms[..., 0] <= eps)
    if np.any(mask):
        out[mask, 1] = 1.0
    return out


def catmull_rom_3d(pts: Sequence[Sequence[float]], samples: int) -> np.ndarray:
    p = np.asarray(pts, dtype=np.float64)
    if len(p) == 2:
        t = np.linspace(0.0, 1.0, samples)[:, None]
        return (1.0 - t) * p[0] + t * p[1]
    p0 = 2.0 * p[0] - p[1]
    pn = 2.0 * p[-1] - p[-2]
    ext = np.vstack([p0, p, pn])
    segs = len(p) - 1
    per = max(4, int(math.ceil(samples / segs)))
    chunks = []
    for i in range(1, len(ext) - 2):
        P0, P1, P2, P3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        t = np.linspace(0.0, 1.0, per, endpoint=(i == len(ext) - 3))[:, None]
        t2 = t * t
        t3 = t2 * t
        c = 0.5 * (
            (2.0 * P1)
            + (-P0 + P2) * t
            + (2.0 * P0 - 5.0 * P1 + 4.0 * P2 - P3) * t2
            + (-P0 + 3.0 * P1 - 3.0 * P2 + P3) * t3
        )
        chunks.append(c)
    dense = np.vstack(chunks)
    idx = np.linspace(0.0, len(dense) - 1, samples)
    i0 = np.floor(idx).astype(int)
    i1 = np.minimum(i0 + 1, len(dense) - 1)
    frac = (idx - i0)[:, None]
    return (1.0 - frac) * dense[i0] + frac * dense[i1]


def parallel_transport_frames(curve: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Computes twist-free Bishop frames (T, N, B) along a 3D spline."""
    tangents = safe_normalize(np.gradient(curve, axis=0))
    n = len(curve)
    normals = np.zeros_like(tangents)
    binormals = np.zeros_like(tangents)

    # Initial reference vector not parallel to tangents[0]
    t0 = tangents[0]
    ref = np.array([0.0, 0.0, 1.0]) if abs(t0[2]) < 0.85 else np.array([1.0, 0.0, 0.0])
    n0 = np.cross(ref, t0)
    n0 = n0 / max(np.linalg.norm(n0), 1e-8)
    normals[0] = n0
    binormals[0] = np.cross(t0, n0)

    for i in range(1, n):
        ti_prev = tangents[i - 1]
        ti = tangents[i]
        axis = np.cross(ti_prev, ti)
        sin_a = np.linalg.norm(axis)
        if sin_a < 1e-6:
            normals[i] = normals[i - 1]
        else:
            axis = axis / sin_a
            cos_a = float(np.clip(np.dot(ti_prev, ti), -1.0, 1.0))
            angle = math.atan2(sin_a, cos_a)
            # Rodrigues rotation of previous normal
            v = normals[i - 1]
            normals[i] = (
                v * math.cos(angle)
                + np.cross(axis, v) * math.sin(angle)
                + axis * np.dot(axis, v) * (1.0 - math.cos(angle))
            )
            normals[i] /= max(np.linalg.norm(normals[i]), 1e-8)
        binormals[i] = np.cross(ti, normals[i])
        binormals[i] /= max(np.linalg.norm(binormals[i]), 1e-8)

    return tangents, normals, binormals


@dataclass
class MeshPart:
    positions: np.ndarray  # (N, 3) float32
    normals: np.ndarray    # (N, 3) float32
    uvs: np.ndarray        # (N, 2) float32
    indices: np.ndarray    # (M, 3) uint32

    def transformed(
        self,
        scale: Tuple[float, float, float] = (1.0, 1.0, 1.0),
        rot_xyz_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        translate: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> "MeshPart":
        pos = self.positions.astype(np.float64) * np.asarray(scale, dtype=np.float64)
        nrm = self.normals.astype(np.float64) / np.where(
            np.abs(scale) > 1e-6, scale, 1.0
        )

        rx, ry, rz = [math.radians(d) for d in rot_xyz_deg]
        cx, sx = math.cos(rx), math.sin(rx)
        cy, sy = math.cos(ry), math.sin(ry)
        cz, sz = math.cos(rz), math.sin(rz)

        Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=np.float64)
        Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=np.float64)
        Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=np.float64)
        R = Rz @ Ry @ Rx

        pos = (pos @ R.T) + np.asarray(translate, dtype=np.float64)
        nrm = safe_normalize(nrm @ R.T)

        idx = self.indices.copy()
        if scale[0] * scale[1] * scale[2] < 0:
            idx = idx[:, [0, 2, 1]]
            nrm = -nrm

        return MeshPart(
            positions=pos.astype(np.float32),
            normals=nrm.astype(np.float32),
            uvs=self.uvs.copy(),
            indices=idx.astype(np.uint32),
        )


def combine_parts(parts: Sequence[MeshPart]) -> MeshPart:
    pos_list, nrm_list, uv_list, idx_list = [], [], [], []
    offset = 0
    for p in parts:
        if len(p.positions) == 0:
            continue
        pos_list.append(p.positions)
        nrm_list.append(p.normals)
        uv_list.append(p.uvs)
        idx_list.append(p.indices + offset)
        offset += len(p.positions)
    return MeshPart(
        positions=np.vstack(pos_list).astype(np.float32),
        normals=safe_normalize(np.vstack(nrm_list)).astype(np.float32),
        uvs=np.vstack(uv_list).astype(np.float32),
        indices=np.vstack(idx_list).astype(np.uint32),
    )


def recompute_smooth_normals(positions: np.ndarray, indices: np.ndarray, weld_tol: float = 1e-4) -> np.ndarray:
    """Computes area-weighted smooth normals, welding seam vertices that share 3D position."""
    v0 = positions[indices[:, 0]]
    v1 = positions[indices[:, 1]]
    v2 = positions[indices[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)

    # Accumulate per vertex
    accum = np.zeros_like(positions, dtype=np.float64)
    np.add.at(accum, indices[:, 0], fn)
    np.add.at(accum, indices[:, 1], fn)
    np.add.at(accum, indices[:, 2], fn)

    if weld_tol > 0:
        quant = np.round(positions / weld_tol).astype(np.int64)
        _, inv = np.unique(quant, axis=0, return_inverse=True)
        welded = np.zeros((int(inv.max()) + 1, 3), dtype=np.float64)
        np.add.at(welded, inv, accum)
        accum = welded[inv]

    return safe_normalize(accum).astype(np.float32)


def map_uv_rect(u: np.ndarray, v: np.ndarray, rect: UVRect) -> np.ndarray:
    u0, v0, u1, v1 = rect
    uu = u0 + np.clip(u, 0.0, 1.0) * (u1 - u0)
    vv = v0 + np.clip(v, 0.0, 1.0) * (v1 - v0)
    return np.column_stack([uu, vv]).astype(np.float32)


def sculpt_loft(
    spine_pts: Sequence[Sequence[float]],
    radius_fn: Callable[[float, float], Tuple[float, float]],
    uv_rect: UVRect,
    u_steps: int = 24,
    v_steps: int = 24,
    cap_start: float = 0.25,
    cap_end: float = 0.25,
    offset_fn: Optional[Callable[[float, float], Tuple[float, float]]] = None,
    superellipse_p: float = 2.0,
) -> MeshPart:
    """
    Sculpts a smooth organic loft along a 3D spline with rounded dome caps,
    superellipse / scalloped radial modulation, and clean cylindrical UV chart mapping.
    u in [0, 1] runs along spine; v in [0, 1] wraps 0..2pi around circumference.
    """
    u_steps = min(u_steps, 10)
    v_steps = min(v_steps, 14)
    u_core = np.linspace(0.0, 1.0, u_steps)
    curve = catmull_rom_3d(spine_pts, u_steps)
    T, N, B = parallel_transport_frames(curve)

    rings_u: List[Tuple[np.ndarray, np.ndarray, np.ndarray, float, float, float]] = []
    # Start dome cap (lean 2-step cap keeps silhouette smooth & RTX 3050 tri count crisp!)
    if cap_start > 0.0:
        rx0, ry0 = radius_fn(0.0, 0.0)
        cap_len = 0.5 * (rx0 + ry0) * cap_start
        for a in [0.04, 0.58]:
            scale_r = math.sin(a * math.pi * 0.5)
            back = (1.0 - scale_r) * cap_len
            rings_u.append((curve[0] - T[0] * back, N[0], B[0], 0.0, scale_r, 0.02 * scale_r))

    for i, u in enumerate(u_core):
        rings_u.append((curve[i], N[i], B[i], float(u), 1.0, 0.04 + 0.92 * float(u)))

    if cap_end > 0.0:
        rx1, ry1 = radius_fn(1.0, 0.0)
        cap_len = 0.5 * (rx1 + ry1) * cap_end
        for a in [0.58, 0.04]:
            scale_r = math.sin(a * math.pi * 0.5)
            fwd = (1.0 - scale_r) * cap_len
            rings_u.append((curve[-1] + T[-1] * fwd, N[-1], B[-1], 1.0, scale_r, 0.96 + 0.04 * (1.0 - scale_r)))

    R_count = len(rings_u)
    C_count = v_steps + 1  # seam duplicate for clean UVs

    positions = np.zeros((R_count * C_count, 3), dtype=np.float64)
    uv_raw_u = np.zeros(R_count * C_count, dtype=np.float64)
    uv_raw_v = np.zeros(R_count * C_count, dtype=np.float64)

    thetas = np.linspace(0.0, 2.0 * math.pi, C_count)
    exp_p = 2.0 / max(superellipse_p, 0.5)

    idx_ptr = 0
    for center, n_vec, b_vec, u_param, r_mul, uv_v_val in rings_u:
        for j, th in enumerate(thetas):
            v_param = j / v_steps
            rx, ry = radius_fn(u_param, th)
            rx *= r_mul
            ry *= r_mul
            ct = math.cos(th)
            st = math.sin(th)
            cx = math.copysign(abs(ct) ** exp_p, ct) * rx
            cy = math.copysign(abs(st) ** exp_p, st) * ry
            if offset_fn is not None:
                ox, oy = offset_fn(u_param, th)
                cx += ox * r_mul
                cy += oy * r_mul
            positions[idx_ptr] = center + cx * n_vec + cy * b_vec
            uv_raw_u[idx_ptr] = v_param
            uv_raw_v[idx_ptr] = 1.0 - uv_v_val
            idx_ptr += 1

    tris = []
    for r in range(R_count - 1):
        c_mid = 0.5 * (rings_u[r][0] + rings_u[r + 1][0])
        for c in range(v_steps):
            i00 = r * C_count + c
            i10 = (r + 1) * C_count + c
            i01 = r * C_count + (c + 1)
            i11 = (r + 1) * C_count + (c + 1)
            # Guarantee outward-pointing CCW triangle winding relative to spine center!
            fn = np.cross(positions[i10] - positions[i00], positions[i11] - positions[i00])
            outward = positions[i00] - c_mid
            if np.dot(fn, outward) >= 0.0:
                tris.append([i00, i10, i11])
                tris.append([i00, i11, i01])
            else:
                tris.append([i00, i11, i10])
                tris.append([i00, i01, i11])

    indices = np.asarray(tris, dtype=np.uint32)
    normals = recompute_smooth_normals(positions, indices)
    # Inset UVs slightly inside uv_rect so bilinear mipmapping never bleeds across neighboring tiles!
    pad_u = 0.008 * (uv_rect[2] - uv_rect[0])
    pad_v = 0.008 * (uv_rect[3] - uv_rect[1])
    safe_rect = (uv_rect[0] + pad_u, uv_rect[1] + pad_v, uv_rect[2] - pad_u, uv_rect[3] - pad_v)
    uvs = map_uv_rect(uv_raw_u, uv_raw_v, safe_rect)
    return MeshPart(positions.astype(np.float32), normals, uvs, indices)


def sculpt_lathe(
    profile_yr: Sequence[Tuple[float, float]],
    uv_rect: UVRect,
    v_steps: int = 28,
    wobble_fn: Optional[Callable[[float, float], Tuple[float, float, float]]] = None,
) -> MeshPart:
    """
    Smoothly revolves a Catmull-Rom (y, r) silhouette profile around Y-axis with optional
    3D organic asymmetry/scalloping wobble_fn(u, theta) -> (dx, dy, dz).
    """
    v_steps = min(v_steps, 16)
    prof = catmull_rom_3d([[y, max(r, 0.0008), 0.0] for (y, r) in profile_yr], max(8, len(profile_yr) * 2))
    R_count = len(prof)
    C_count = v_steps + 1
    thetas = np.linspace(0.0, 2.0 * math.pi, C_count)

    positions = np.zeros((R_count * C_count, 3), dtype=np.float64)
    uv_u = np.zeros(R_count * C_count, dtype=np.float64)
    uv_v = np.zeros(R_count * C_count, dtype=np.float64)

    k = 0
    for i in range(R_count):
        u = i / max(1, R_count - 1)
        y_val = prof[i, 0]
        r_val = max(0.0005, prof[i, 1])
        for j, th in enumerate(thetas):
            ang = th - math.pi  # u=0.5 is +Z front, seam at -Z back!
            x = r_val * math.sin(ang)
            z = r_val * math.cos(ang)
            y = y_val
            if wobble_fn is not None:
                dx, dy, dz = wobble_fn(u, ang)
                x += dx
                y += dy
                z += dz
            positions[k] = [x, y, z]
            uv_u[k] = j / v_steps
            uv_v[k] = 1.0 - u
            k += 1

    tris = []
    for r in range(R_count - 1):
        for c in range(v_steps):
            i00 = r * C_count + c
            i10 = (r + 1) * C_count + c
            i01 = r * C_count + (c + 1)
            i11 = (r + 1) * C_count + (c + 1)
            tris.append([i00, i01, i11])
            tris.append([i00, i11, i10])

    indices = np.asarray(tris, dtype=np.uint32)
    normals = recompute_smooth_normals(positions, indices)
    uvs = map_uv_rect(uv_u, uv_v, uv_rect)
    return MeshPart(positions.astype(np.float32), normals, uvs, indices)


def sculpt_wing_sheet(
    span: float,
    height: float,
    thickness: float,
    uv_front: UVRect,
    uv_back: UVRect,
    scallops: int = 4,
    camber: float = 0.04,
    side: int = 1,
) -> MeshPart:
    """
    Sculpts an organic two-sided moth wing / leaf / cloak panel with scalloped trailing margin
    and gentle camber curvature. `side=+1` extends along +X, `side=-1` along -X.
    """
    nu, nv = 12, 12
    us = np.linspace(0.0, 1.0, nu)
    vs = np.linspace(0.0, 1.0, nv)

    def eval_surface(z_sign: float, rect: UVRect, flip: bool) -> MeshPart:
        pos = np.zeros((nu * nv, 3), dtype=np.float64)
        uu = np.zeros(nu * nv, dtype=np.float64)
        vv = np.zeros(nu * nv, dtype=np.float64)
        k = 0
        for i, u in enumerate(us):
            # Span profile tapers near root and curves gracefully at tip
            for j, v in enumerate(vs):
                # v=0 top leading edge, v=1 bottom scalloped margin
                lead_y = 0.06 * math.sin(u * math.pi * 0.85) - 0.08 * (u ** 1.6)
                scallop_wave = 0.022 * math.sin(u * math.pi * scallops) * math.sin(u * math.pi)
                trail_y = -height * (0.28 + 0.72 * math.sin(u * math.pi * 0.78)) + scallop_wave
                w_span = span * (u ** 0.88) * (1.0 - 0.14 * (v ** 1.8))
                x = side * w_span
                y = (1.0 - v) * lead_y + v * trail_y
                # Thickness tapers smoothly to 0 at edges
                edge_taper = math.sin(u * math.pi) ** 0.45 * math.sin(v * math.pi) ** 0.45
                arch_z = -camber * math.sin(u * math.pi * 0.9) - 0.03 * v
                z = arch_z + z_sign * 0.5 * thickness * edge_taper
                pos[k] = [x, y, z]
                uu[k] = u
                vv[k] = v
                k += 1
        tris = []
        for i in range(nu - 1):
            for j in range(nv - 1):
                a = i * nv + j
                b = (i + 1) * nv + j
                c = i * nv + (j + 1)
                d = (i + 1) * nv + (j + 1)
                if (side > 0) != flip:
                    tris.append([a, c, d])
                    tris.append([a, d, b])
                else:
                    tris.append([a, d, c])
                    tris.append([a, b, d])
        ind = np.asarray(tris, dtype=np.uint32)
        nrm = recompute_smooth_normals(pos, ind, weld_tol=0.0)
        return MeshPart(pos.astype(np.float32), nrm, map_uv_rect(uu, vv, rect), ind)

    front = eval_surface(+1.0, uv_front, flip=False)
    back = eval_surface(-1.0, uv_back, flip=True)
    return combine_parts([front, back])


def sculpt_spur_gear(
    r_outer: float,
    r_root: float,
    r_hole: float,
    thickness: float,
    teeth: int,
    uv_rect: UVRect,
) -> MeshPart:
    """Sculpts a beveled hand-carved wooden/brass spur gear with inner rim and hub hole."""
    steps = teeth * 4
    thetas = np.linspace(0.0, 2.0 * math.pi, steps, endpoint=False)
    outer_r = np.zeros(steps, dtype=np.float64)
    for k, th in enumerate(thetas):
        phase = (th * teeth / (2.0 * math.pi)) % 1.0
        # Smooth trapezoidal gear tooth profile
        if phase < 0.18:
            t_val = phase / 0.18
        elif phase < 0.46:
            t_val = 1.0
        elif phase < 0.64:
            t_val = 1.0 - (phase - 0.46) / 0.18
        else:
            t_val = 0.0
        outer_r[k] = r_root + (r_outer - r_root) * (0.5 - 0.5 * math.cos(t_val * math.pi))

    pos_list = []
    uv_u, uv_v = [], []
    half_t = 0.5 * thickness
    bevel = 0.95

    # 4 rings: front inner, front outer, back outer, back inner
    ring_specs = [
        (np.full(steps, r_hole), +half_t),
        (outer_r * bevel, +half_t),
        (outer_r, +half_t * 0.72),
        (outer_r, -half_t * 0.72),
        (outer_r * bevel, -half_t),
        (np.full(steps, r_hole), -half_t),
    ]
    for r_arr, z_val in ring_specs:
        for k in range(steps):
            x = r_arr[k] * math.cos(thetas[k])
            y = r_arr[k] * math.sin(thetas[k])
            pos_list.append([x, y, z_val])
            uv_u.append(0.5 + 0.46 * (x / max(r_outer, 1e-4)))
            uv_v.append(0.5 - 0.46 * (y / max(r_outer, 1e-4)))

    pos = np.asarray(pos_list, dtype=np.float64)
    n_rings = len(ring_specs)
    tris = []
    for r in range(n_rings):
        r_next = (r + 1) % n_rings
        for k in range(steps):
            k_next = (k + 1) % steps
            a = r * steps + k
            b = r * steps + k_next
            c = r_next * steps + k
            d = r_next * steps + k_next
            tris.append([a, b, d])
            tris.append([a, d, c])

    ind = np.asarray(tris, dtype=np.uint32)
    nrm = recompute_smooth_normals(pos, ind, weld_tol=1e-5)
    uvs = map_uv_rect(np.asarray(uv_u), np.asarray(uv_v), uv_rect)
    return MeshPart(pos.astype(np.float32), nrm, uvs, ind)


def sculpt_bevel_box(
    wx: float,
    hy: float,
    dz: float,
    uv_sides: UVRect,
    bevel: float = 0.03,
    uv_front: Optional[UVRect] = None,
    uv_back: Optional[UVRect] = None,
    uv_top: Optional[UVRect] = None,
) -> MeshPart:
    """
    Sculpts a watertight, smooth-normal-welded beveled rectangular solid centered at (0,0,0)
    with exact extents (wx, hy, dz) and zero-distortion planar UVs on all 6 faces.
    Front (+Z) and Back (-Z) both read upright left-to-right when viewed from outside.
    """
    hx, hhy, hz = 0.5 * wx, 0.5 * hy, 0.5 * dz
    min_half = max(min(hx, hhy, hz), 1e-4)
    b = min(bevel, 0.42 * min_half)
    bx = b / max(hx, 1e-4)
    by = b / max(hhy, 1e-4)
    bz = b / max(hz, 1e-4)

    ticks_x = [-1.0, 1.0] if wx < 1.8 else [-1.0, -1.0 + bx, 1.0 - bx, 1.0]
    ticks_y = [-1.0, 1.0] if hy < 1.8 else [-1.0, -1.0 + by, 1.0 - by, 1.0]
    ticks_z = [-1.0, 1.0] if dz < 1.8 else [-1.0, -1.0 + bz, 1.0 - bz, 1.0]

    def project_bevel(qx: float, qy: float, qz: float) -> Tuple[float, float, float]:
        # Map cube [-1,1]^3 with corner/edge ticks onto exact rounded-bevel solid
        cx = max(-1.0 + bx, min(1.0 - bx, qx))
        cy = max(-1.0 + by, min(1.0 - by, qy))
        cz = max(-1.0 + bz, min(1.0 - bz, qz))
        dx = (qx - cx) * hx
        dy = (qy - cy) * hhy
        dz_v = (qz - cz) * hz
        dn = math.sqrt(dx * dx + dy * dy + dz_v * dz_v)
        if dn > 1e-8 and b > 1e-8:
            scale_b = b / dn
            return (cx * hx + dx * scale_b, cy * hhy + dy * scale_b, cz * hz + dz_v * scale_b)
        return (qx * hx, qy * hhy, qz * hz)

    # Each face specified so U_axis x V_axis == Outward Normal!
    face_defs = [
        # (fixed_axis, sign, u_ticks, v_ticks, eval_q(tu, tv), rect)
        ("z", +1.0, ticks_x, ticks_y, lambda tu, tv: (tu, tv, +1.0), uv_front or uv_sides),
        ("z", -1.0, list(reversed(ticks_x)), ticks_y, lambda tu, tv: (tu, tv, -1.0), uv_back or uv_sides),
        ("x", +1.0, list(reversed(ticks_z)), ticks_y, lambda tu, tv: (+1.0, tv, tu), uv_sides),
        ("x", -1.0, ticks_z, ticks_y, lambda tu, tv: (-1.0, tv, tu), uv_sides),
        ("y", +1.0, ticks_x, list(reversed(ticks_z)), lambda tu, tv: (tu, +1.0, tv), uv_top or uv_sides),
        ("y", -1.0, ticks_x, ticks_z, lambda tu, tv: (tu, -1.0, tv), uv_sides),
    ]

    pos_all = []
    uv_all = []
    tris_all = []
    v_base = 0

    for _, _, u_t, v_t, q_fn, rect in face_defs:
        pad_u = 0.012 * (rect[2] - rect[0])
        pad_v = 0.012 * (rect[3] - rect[1])
        srect = (rect[0] + pad_u, rect[1] + pad_v, rect[2] - pad_u, rect[3] - pad_v)
        nu, nv = len(u_t), len(v_t)
        f_u = np.zeros(nu * nv, dtype=np.float64)
        f_v = np.zeros(nu * nv, dtype=np.float64)
        k = 0
        for i, tu in enumerate(u_t):
            u01 = 0.5 * (tu + 1.0) if u_t[-1] > u_t[0] else 0.5 * (1.0 - tu)
            for j, tv in enumerate(v_t):
                v01 = 0.5 * (tv + 1.0) if v_t[-1] > v_t[0] else 0.5 * (1.0 - tv)
                qx, qy, qz = q_fn(tu, tv)
                pos_all.append(project_bevel(qx, qy, qz))
                f_u[k] = u01
                f_v[k] = 1.0 - v01
                k += 1
        uv_all.append(map_uv_rect(f_u, f_v, srect))
        for i in range(nu - 1):
            for j in range(nv - 1):
                a = v_base + i * nv + j
                b_i = v_base + (i + 1) * nv + j
                c = v_base + i * nv + (j + 1)
                d = v_base + (i + 1) * nv + (j + 1)
                # (i+1 - i) is +U_axis, (j+1 - j) is +V_axis, U x V = Outward Normal!
                tris_all.append([a, b_i, d])
                tris_all.append([a, d, c])
        v_base += nu * nv

    pos_np = np.asarray(pos_all, dtype=np.float64)
    ind_np = np.asarray(tris_all, dtype=np.uint32)
    uv_np = np.vstack(uv_all).astype(np.float32)
    # Weld normals across shared 3D bevel vertices so BackSide pencil outlines never split!
    nrm_np = recompute_smooth_normals(pos_np, ind_np, weld_tol=1e-4)
    return MeshPart(pos_np.astype(np.float32), nrm_np, uv_np, ind_np)


def sculpt_watertight_gable_walls(
    wx: float,
    dz: float,
    y_base: float,
    y_eave: float,
    y_peak: float,
    uv_wall: UVRect,
    nook_spec: Optional[Tuple[float, float, float, float, float, UVRect]] = None,
) -> MeshPart:
    """
    Sculpts a SINGLE unified watertight gable-wall cottage body (zero intersecting gable/wall tubes!)
    so BackSide inverted-hull pencil outlines NEVER slice diagonally across the plaster walls.
    Optional `nook_spec = (x0, x1, y0, y1, depth_z, uv_interior)` carves a real 3D recessed
    open-hearth interior nook into the +Z front wall!
    """
    hx, hz = 0.5 * wx, 0.5 * dz
    # Closed cross-section loop in X-Y plane (counter-clockwise when viewed from +Z):
    # bottom-left -> bottom-right -> eave-right -> peak -> eave-left
    ring_xy = [
        (-hx, y_base),
        (-0.35 * hx, y_base),
        (0.35 * hx, y_base),
        (+hx, y_base),
        (+hx, 0.5 * (y_base + y_eave)),
        (+hx, y_eave),
        (+0.5 * hx, 0.5 * (y_eave + y_peak)),
        (0.0, y_peak),
        (-0.5 * hx, 0.5 * (y_eave + y_peak)),
        (-hx, y_eave),
        (-hx, 0.5 * (y_base + y_eave)),
    ]
    n_ring = len(ring_xy)
    z_slices = np.linspace(-hz, +hz, 9)
    nz = len(z_slices)

    # Slight warm hand-troweled organic plaster softness along side walls
    pos_list = []
    uv_u, uv_v = [], []
    perim_u = np.linspace(0.0, 1.0, n_ring + 1)

    for iz, zv in enumerate(z_slices):
        v_z = iz / (nz - 1)
        bulge = 0.03 * math.sin(v_z * math.pi)
        for ir in range(n_ring + 1):
            rx, ry = ring_xy[ir % n_ring]
            sx = rx + math.copysign(bulge, rx) if abs(rx) > 0.2 * hx else rx
            pos_list.append([sx, ry, zv])
            uv_u.append(perim_u[ir])
            uv_v.append(1.0 - (ry - y_base) / max(y_peak - y_base, 1e-4))

    stride = n_ring + 1
    tris = []
    for iz in range(nz - 1):
        for ir in range(n_ring):
            a = iz * stride + ir
            b = iz * stride + (ir + 1)
            c = (iz + 1) * stride + ir
            d = (iz + 1) * stride + (ir + 1)
            # Along perimeter CCW in X-Y (from +Z), extruding from -Z to +Z:
            # T_ring x (+Z) points OUTWARD! Wait: at bottom (rx goes -hx -> +hx), (+X) x (+Z) = -Y (outward!).
            # So (b - a) x (c - a) = (+T_ring) x (+Z) = OUTWARD!
            tris.append([a, b, d])
            tris.append([a, d, c])

    def make_gable_cap(z_plane: float, is_front: bool) -> Tuple[List[List[float]], List[Tuple[float, float]], List[List[int]]]:
        pts = []
        uvs_loc = []
        cap_tris = []
        if is_front and nook_spec is not None:
            nx0, nx1, ny0, ny1, ndepth, _ = nook_spec
            # Subdivide front wall cleanly around [nx0..nx1] x [ny0..ny1] below y_eave, plus gable triangle above y_eave!
            xs = [-hx, nx0, nx1, +hx]
            ys = [y_base, ny0, ny1, y_eave]
            grid_idx = {}
            for ix, xv in enumerate(xs):
                for iy, yv in enumerate(ys):
                    grid_idx[(ix, iy)] = len(pts)
                    pts.append([xv, yv, z_plane])
                    uvs_loc.append(((xv + hx) / wx, 1.0 - (yv - y_base) / (y_peak - y_base)))
            for ix in range(3):
                for iy in range(3):
                    if ix == 1 and iy == 1:
                        continue  # Recessed nook opening!
                    p00 = grid_idx[(ix, iy)]
                    p10 = grid_idx[(ix + 1, iy)]
                    p01 = grid_idx[(ix, iy + 1)]
                    p11 = grid_idx[(ix + 1, iy + 1)]
                    cap_tris.append([p00, p10, p11])
                    cap_tris.append([p00, p11, p01])
            # Upper gable triangle from y_eave (iy=3) up to peak (0, y_peak)
            peak_i = len(pts)
            pts.append([0.0, y_peak, z_plane])
            uvs_loc.append((0.5, 0.0))
            mid_l = len(pts)
            pts.append([-0.5 * hx, 0.5 * (y_eave + y_peak), z_plane])
            uvs_loc.append((0.25, 1.0 - (0.5 * (y_eave + y_peak) - y_base) / (y_peak - y_base)))
            mid_r = len(pts)
            pts.append([+0.5 * hx, 0.5 * (y_eave + y_peak), z_plane])
            uvs_loc.append((0.75, 1.0 - (0.5 * (y_eave + y_peak) - y_base) / (y_peak - y_base)))

            e0 = grid_idx[(0, 3)]
            e1 = grid_idx[(1, 3)]
            e2 = grid_idx[(2, 3)]
            e3 = grid_idx[(3, 3)]
            cap_tris.extend([
                [e0, e1, mid_l],
                [e1, peak_i, mid_l],
                [e1, e2, peak_i],
                [e2, mid_r, peak_i],
                [e2, e3, mid_r],
            ])
        else:
            # Clean fan from centroid for solid back/front gable
            cx_i = len(pts)
            cy_mid = 0.5 * (y_base + y_eave)
            pts.append([0.0, cy_mid, z_plane])
            uvs_loc.append((0.5, 1.0 - (cy_mid - y_base) / (y_peak - y_base)))
            ring_start = len(pts)
            for rx, ry in ring_xy:
                pts.append([rx, ry, z_plane])
                u_val = (rx + hx) / wx if is_front else (hx - rx) / wx
                uvs_loc.append((u_val, 1.0 - (ry - y_base) / (y_peak - y_base)))
            for ir in range(n_ring):
                i0 = ring_start + ir
                i1 = ring_start + ((ir + 1) % n_ring)
                if is_front:
                    cap_tris.append([cx_i, i0, i1])
                else:
                    cap_tris.append([cx_i, i1, i0])
        return pts, uvs_loc, cap_tris

    parts_out = []
    # Main shell + front/back caps
    for z_pl, is_f in [(+hz, True), (-hz, False)]:
        c_pts, c_uvs, c_tris = make_gable_cap(z_pl, is_f)
        base_idx = len(pos_list)
        pos_list.extend(c_pts)
        for uu_v, vv_v in c_uvs:
            uv_u.append(uu_v)
            uv_v.append(vv_v)
        for t in c_tris:
            tris.append([base_idx + t[0], base_idx + t[1], base_idx + t[2]])

    pos_np = np.asarray(pos_list, dtype=np.float64)
    ind_np = np.asarray(tris, dtype=np.uint32)
    pad_u = 0.01 * (uv_wall[2] - uv_wall[0])
    pad_v = 0.01 * (uv_wall[3] - uv_wall[1])
    srect = (uv_wall[0] + pad_u, uv_wall[1] + pad_v, uv_wall[2] - pad_u, uv_wall[3] - pad_v)
    wall_part = MeshPart(
        pos_np.astype(np.float32),
        recompute_smooth_normals(pos_np, ind_np, weld_tol=1e-4),
        map_uv_rect(np.asarray(uv_u), np.asarray(uv_v), srect),
        ind_np,
    )
    parts_out.append(wall_part)

    # Recessed interior hearth cavity if requested (5 inward-facing walls forming a cozy lit room!)
    if nook_spec is not None:
        nx0, nx1, ny0, ny1, ndepth, uv_int = nook_spec
        z_f = +hz
        z_b = +hz - ndepth
        # 5 inner faces (back wall + left + right + floor + ceiling), normals pointing INTO cavity (+Z / inward)
        nook_quads = [
            # Back hearth wall (+Z normal)
            ([nx0, ny0, z_b], [nx1, ny0, z_b], [nx1, ny1, z_b], [nx0, ny1, z_b]),
            # Left reveal (+X normal)
            ([nx0, ny0, z_f], [nx0, ny0, z_b], [nx0, ny1, z_b], [nx0, ny1, z_f]),
            # Right reveal (-X normal)
            ([nx1, ny0, z_b], [nx1, ny0, z_f], [nx1, ny1, z_f], [nx1, ny1, z_b]),
            # Sill / counter (+Y normal)
            ([nx0, ny0, z_f], [nx1, ny0, z_f], [nx1, ny0, z_b], [nx0, ny0, z_b]),
            # Lintel soffit (-Y normal)
            ([nx0, ny1, z_b], [nx1, ny1, z_b], [nx1, ny1, z_f], [nx0, ny1, z_f]),
        ]
        npos, nu, nv_l, ntris = [], [], [], []
        for idx_q, (p0, p1, p2, p3) in enumerate(nook_quads):
            bi = len(npos)
            npos.extend([p0, p1, p2, p3])
            if idx_q == 0:
                nu.extend([0.04, 0.96, 0.96, 0.04])
                nv_l.extend([0.96, 0.96, 0.04, 0.04])
            else:
                nu.extend([0.08, 0.35, 0.35, 0.08])
                nv_l.extend([0.92, 0.92, 0.65, 0.65])
            ntris.append([bi, bi + 1, bi + 2])
            ntris.append([bi, bi + 2, bi + 3])
        npos_np = np.asarray(npos, dtype=np.float64)
        nind_np = np.asarray(ntris, dtype=np.uint32)
        parts_out.append(
            MeshPart(
                npos_np.astype(np.float32),
                recompute_smooth_normals(npos_np, nind_np, weld_tol=1e-4),
                map_uv_rect(np.asarray(nu), np.asarray(nv_l), uv_int),
                nind_np,
            )
        )

    return combine_parts(parts_out)


def sculpt_watertight_gable_roof(
    width: float,
    depth: float,
    rise: float,
    thickness: float,
    y_eave: float,
    uv_top: UVRect,
    uv_under: Optional[UVRect] = None,
    sag_amt: float = 0.08,
) -> MeshPart:
    """
    Sculpts a 100% closed watertight storybook gable roof (top thatch/tile sheet + soffit sheet
    + stitched front/back verges & left/right eaves) so outlines are crisp and leak-free.
    """
    nu, nv = 13, 12
    us = np.linspace(-1.0, 1.0, nu)
    vs = np.linspace(-1.0, 1.0, nv)
    uv_bot = uv_under or uv_top

    def eval_grid(y_shift: float) -> np.ndarray:
        grid = np.zeros((nu, nv, 3), dtype=np.float64)
        for i, u in enumerate(us):
            absu = abs(u)
            arch_y = rise * (1.0 - (absu ** 1.38)) + 0.06 * math.exp(-((absu - 0.92) / 0.14) ** 2)
            for j, v in enumerate(vs):
                sag = -sag_amt * (1.0 - v * v) * (1.0 - absu * 0.45)
                eave_wave = 0.025 * math.sin(v * math.pi * 3.0) * (absu ** 2)
                x = u * (0.5 * width)
                z = v * (0.5 * depth)
                y = y_eave + arch_y + sag + eave_wave + y_shift * (1.0 - 0.22 * absu)
                grid[i, j] = [x, y, z]
        return grid

    g_top = eval_grid(+thickness)
    g_bot = eval_grid(0.0)

    pos_list = []
    uv_list = []
    tris = []

    # 1. Top sheet (+Y outward: u increases +X, v increases +Z -> (+Z) x (+X) = +Y!)
    top_u = np.zeros(nu * nv)
    top_v = np.zeros(nu * nv)
    k = 0
    for i in range(nu):
        for j in range(nv):
            pos_list.append(g_top[i, j])
            top_u[k] = 0.5 * (us[i] + 1.0)
            top_v[k] = 0.5 * (vs[j] + 1.0)
            k += 1
    uv_list.append(map_uv_rect(top_u, top_v, uv_top))
    for i in range(nu - 1):
        for j in range(nv - 1):
            a = i * nv + j
            b = (i + 1) * nv + j
            c = i * nv + (j + 1)
            d = (i + 1) * nv + (j + 1)
            tris.append([a, c, d])
            tris.append([a, d, b])

    # 2. Bottom soffit sheet (-Y outward)
    bot_base = len(pos_list)
    bot_u = np.zeros(nu * nv)
    bot_v = np.zeros(nu * nv)
    k = 0
    for i in range(nu):
        for j in range(nv):
            pos_list.append(g_bot[i, j])
            bot_u[k] = 0.5 * (us[i] + 1.0)
            bot_v[k] = 0.5 * (vs[j] + 1.0)
            k += 1
    uv_list.append(map_uv_rect(bot_u, bot_v, uv_bot))
    for i in range(nu - 1):
        for j in range(nv - 1):
            a = bot_base + i * nv + j
            b = bot_base + (i + 1) * nv + j
            c = bot_base + i * nv + (j + 1)
            d = bot_base + (i + 1) * nv + (j + 1)
            tris.append([a, d, c])
            tris.append([a, b, d])

    # 3. Stitch 4 perimeter rims (front j=nv-1, back j=0, left i=0, right i=nu-1)
    def add_rim(top_pts: np.ndarray, bot_pts: np.ndarray, flip_w: bool) -> None:
        n_p = len(top_pts)
        rb = len(pos_list)
        ru = np.linspace(0.04, 0.96, n_p)
        for p in top_pts:
            pos_list.append(p)
        for p in bot_pts:
            pos_list.append(p)
        uv_list.append(
            map_uv_rect(
                np.concatenate([ru, ru]),
                np.concatenate([np.full(n_p, 0.15), np.full(n_p, 0.85)]),
                uv_top,
            )
        )
        for m in range(n_p - 1):
            t0, t1 = rb + m, rb + m + 1
            b0, b1 = rb + n_p + m, rb + n_p + m + 1
            if not flip_w:
                tris.append([b0, b1, t1])
                tris.append([b0, t1, t0])
            else:
                tris.append([b0, t1, b1])
                tris.append([b0, t0, t1])

    # Front verge (+Z outward: i goes -X -> +X, b->t goes +Y -> (+X)x(+Y) = +Z -> flip_w=False)
    add_rim(g_top[:, nv - 1], g_bot[:, nv - 1], flip_w=False)
    # Back verge (-Z outward: flip_w=True)
    add_rim(g_top[:, 0], g_bot[:, 0], flip_w=True)
    # Left eave (-X outward: j goes -Z -> +Z, (+Z)x(+Y) = -X -> flip_w=False)
    add_rim(g_top[0, :], g_bot[0, :], flip_w=False)
    # Right eave (+X outward: flip_w=True)
    add_rim(g_top[nu - 1, :], g_bot[nu - 1, :], flip_w=True)

    pos_np = np.asarray(pos_list, dtype=np.float64)
    ind_np = np.asarray(tris, dtype=np.uint32)
    uv_np = np.vstack(uv_list).astype(np.float32)
    nrm_np = recompute_smooth_normals(pos_np, ind_np, weld_tol=1e-4)
    return MeshPart(pos_np.astype(np.float32), nrm_np, uv_np, ind_np)


@dataclass
class SceneNodeSpec:
    name: str
    pivot: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    mesh: Optional[MeshPart] = None
    children: List["SceneNodeSpec"] = field(default_factory=list)


def export_glb(
    root_node: SceneNodeSpec,
    texture_uri: str,
    out_path: Path,
    double_sided: bool = False,
) -> Dict[str, int]:
    """
    Compiles a hierarchical SceneNodeSpec tree into a spec-compliant binary glTF 2.0 (.glb).
    Each node's mesh vertices are assumed ALREADY expressed in that node's local pivot frame
    (or pass world-space parts shifted by -pivot before creating the node).
    Validates 0 NaNs / Infs across all buffers.
    """
    out_path.parent.mkdir(parents=True, exist_ok=True)

    buffer_bytes = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []

    total_verts = 0
    total_tris = 0

    def pad4(buf: bytearray) -> None:
        rem = len(buf) % 4
        if rem:
            buf.extend(b"\x00" * (4 - rem))

    def append_accessor(arr: np.ndarray, target: int, comp_type: int, acc_type: str, with_minmax: bool = False) -> int:
        pad4(buffer_bytes)
        byte_offset = len(buffer_bytes)
        raw = arr.tobytes()
        buffer_bytes.extend(raw)
        bv_idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": byte_offset,
            "byteLength": len(raw),
            "target": target,
        })
        acc = {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": comp_type,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if with_minmax:
            acc["min"] = [float(x) for x in np.min(arr, axis=0)]
            acc["max"] = [float(x) for x in np.max(arr, axis=0)]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    def add_node_recursive(spec: SceneNodeSpec) -> int:
        nonlocal total_verts, total_tris
        node_idx = len(nodes)
        node_dict: Dict[str, object] = {
            "name": spec.name,
            "translation": [float(spec.pivot[0]), float(spec.pivot[1]), float(spec.pivot[2])],
        }
        nodes.append(node_dict)

        if spec.mesh is not None and len(spec.mesh.positions) > 0:
            pos = np.ascontiguousarray(spec.mesh.positions, dtype=np.float32)
            nrm = safe_normalize(np.ascontiguousarray(spec.mesh.normals, dtype=np.float32)).astype(np.float32)
            uvs = np.ascontiguousarray(spec.mesh.uvs, dtype=np.float32)
            ind_flat = np.ascontiguousarray(spec.mesh.indices.reshape(-1), dtype=np.uint32)

            assert np.all(np.isfinite(pos)), f"NaN/Inf in positions of {spec.name}"
            assert np.all(np.isfinite(nrm)), f"NaN/Inf in normals of {spec.name}"
            assert np.all(np.isfinite(uvs)), f"NaN/Inf in uvs of {spec.name}"

            total_verts += len(pos)
            total_tris += len(spec.mesh.indices)

            pos_acc = append_accessor(pos, 34962, 5126, "VEC3", with_minmax=True)
            nrm_acc = append_accessor(nrm, 34962, 5126, "VEC3")
            uv_acc = append_accessor(uvs, 34962, 5126, "VEC2")
            ind_acc = append_accessor(ind_flat, 34963, 5125, "SCALAR")

            mesh_idx = len(meshes)
            meshes.append({
                "name": f"{spec.name}_Mesh",
                "primitives": [{
                    "attributes": {
                        "POSITION": pos_acc,
                        "NORMAL": nrm_acc,
                        "TEXCOORD_0": uv_acc,
                    },
                    "indices": ind_acc,
                    "material": 0,
                }],
            })
            node_dict["mesh"] = mesh_idx

        if spec.children:
            child_indices = [add_node_recursive(ch) for ch in spec.children]
            node_dict["children"] = child_indices

        return node_idx

    root_idx = add_node_recursive(root_node)
    pad4(buffer_bytes)

    gltf_json = {
        "asset": {"version": "2.0", "generator": "NikkoooWorld SculptGLB 1.0"},
        "scene": 0,
        "scenes": [{"name": root_node.name, "nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [{
            "name": f"{root_node.name}_WatercolorMat",
            "doubleSided": double_sided,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.92,
            },
        }],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{
            "magFilter": 9729,
            "minFilter": 9987,
            "wrapS": 33071,
            "wrapT": 33071,
        }],
        "images": [{"uri": texture_uri}],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buffer_bytes)}],
    }

    json_raw = json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_raw) % 4)) % 4
    json_chunk = json_raw + (b" " * json_pad)

    total_length = 12 + 8 + len(json_chunk) + 8 + len(buffer_bytes)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_length))
        f.write(struct.pack("<II", len(json_chunk), 0x4E4F534A))
        f.write(json_chunk)
        f.write(struct.pack("<II", len(buffer_bytes), 0x004E4942))
        f.write(buffer_bytes)

    # Compute world-space bounding box & collect node names for scene manifest verification
    world_pts = []
    node_names = []

    def gather_bounds(sp: SceneNodeSpec, ox: float, oy: float, oz: float) -> None:
        nx, ny, nz = ox + sp.pivot[0], oy + sp.pivot[1], oz + sp.pivot[2]
        node_names.append(sp.name)
        if sp.mesh is not None and len(sp.mesh.positions) > 0:
            world_pts.append(sp.mesh.positions + np.array([nx, ny, nz], dtype=np.float32))
        for ch in sp.children:
            gather_bounds(ch, nx, ny, nz)

    gather_bounds(root_node, 0.0, 0.0, 0.0)
    if world_pts:
        all_p = np.vstack(world_pts)
        bmin = [round(float(x), 3) for x in np.min(all_p, axis=0)]
        bmax = [round(float(x), 3) for x in np.max(all_p, axis=0)]
        dims = [round(bmax[k] - bmin[k], 3) for k in range(3)]
    else:
        bmin, bmax, dims = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]

    return {
        "vertices": total_verts,
        "triangles": total_tris,
        "bytes": total_length,
        "bmin": bmin,
        "bmax": bmax,
        "dims": dims,
        "nodes": node_names,
    }
