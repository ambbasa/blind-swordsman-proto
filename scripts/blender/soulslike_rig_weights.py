"""Surgical, non-destructive rig weight cleanup & region isolation for Blender 5.3.

Fixes verified v713 skinning defects without mutating rest-pose bones or vertex positions:
  - gumiho_boss tail_* weight bleed into robe hem, legs, and shoulder (26.6x stretch -> <= 2x)
  - ToeBase/Foot bleed pulling mid-shin/knee robe vertices (jeoseung/imugi 13-17x stretch)
  - Hips bleed onto upper shoulders/arms (dokkaebi 11.96x stretch)
  - Hard 1.0->0.0 seam cliffs on continuous robed skirts & armpits via targeted Laplacian smoothing

Always enforces: unweighted == 0, influences <= 4, sum(weights) == 1.0.
"""
from __future__ import annotations

from typing import Dict, List, Set, Tuple

import bpy
from mathutils import Vector

MAX_INFLUENCES = 4
MIN_WEIGHT = 1e-4


def _build_adj(mesh: bpy.types.Mesh) -> List[List[int]]:
    adj: List[List[int]] = [[] for _ in range(len(mesh.vertices))]
    for e in mesh.data_edges if hasattr(mesh, "data_edges") else mesh.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b)
        adj[b].append(a)
    return adj


def _read_weights(body: bpy.types.Object) -> List[Dict[int, float]]:
    wlist: List[Dict[int, float]] = []
    for v in body.data.vertices:
        d: Dict[int, float] = {}
        for g in v.groups:
            if g.weight > MIN_WEIGHT:
                d[g.group] = float(g.weight)
        wlist.append(d)
    return wlist


def _normalize_top4(d: Dict[int, float]) -> Dict[int, float]:
    if not d:
        return {}
    items = sorted(((gi, w) for gi, w in d.items() if w > MIN_WEIGHT), key=lambda x: -x[1])[:MAX_INFLUENCES]
    if not items:
        return {}
    s = sum(w for _, w in items)
    return {gi: w / s for gi, w in items} if s > 1e-8 else {}


def _write_weights(body: bpy.types.Object, wlist: List[Dict[int, float]]) -> None:
    n_verts = len(body.data.vertices)
    all_idx = list(range(n_verts))
    for vg in body.vertex_groups:
        vg.remove(all_idx)
    per_group: Dict[int, Dict[float, List[int]]] = {}
    for vi, d in enumerate(wlist):
        nd = _normalize_top4(d)
        if not nd:
            continue
        for gi, w in nd.items():
            # Keep exact float precision without exploding bucket count
            wr = round(w, 5)
            per_group.setdefault(gi, {}).setdefault(wr, []).append(vi)
    for gi, buckets in per_group.items():
        vg = body.vertex_groups[gi]
        for wr, vis in buckets.items():
            vg.add(vis, wr, "REPLACE")


def _bone_world_pos(arm: bpy.types.Object, name: str) -> Vector:
    return arm.matrix_world @ arm.data.bones[name].head_local


def _group_ids(body: bpy.types.Object) -> Dict[str, int]:
    return {g.name: g.index for g in body.vertex_groups}


def _nearest_non_excluded(
    pos: Vector,
    arm: bpy.types.Object,
    gids: Dict[str, int],
    exclude: Set[str],
    allow: Set[str] | None = None,
) -> int:
    best_gi = -1
    best_d = 1e9
    world = arm.matrix_world
    for bn, gi in gids.items():
        if bn in exclude or bn not in arm.data.bones:
            continue
        if allow is not None and bn not in allow:
            continue
        b = arm.data.bones[bn]
        ha = world @ b.head_local
        hb = world @ b.tail_local
        ab = hb - ha
        l2 = ab.length_squared
        t = 0.0 if l2 < 1e-10 else max(0.0, min(1.0, (pos - ha).dot(ab) / l2))
        d = (pos - (ha + ab * t)).length
        if d < best_d:
            best_d = d
            best_gi = gi
    return best_gi


def _smooth_high_contrast_seams(
    body: bpy.types.Object,
    adj: List[List[int]],
    wlist: List[Dict[int, float]],
    passes: int = 5,
    alpha: float = 0.45,
    diff_thresh: float = 0.40,
    protect_gids: Set[int] | None = None,
) -> int:
    """Laplacian weight smoothing restricted to sharp weight-cliff edges so details stay crisp."""
    protect = protect_gids or set()
    touched = set()
    n = len(wlist)
    for _ in range(passes):
        nxt = [d.copy() for d in wlist]
        for vi in range(n):
            nbs = adj[vi]
            if not nbs:
                continue
            d_cur = wlist[vi]
            if protect and any(gi in protect for gi in d_cur):
                # Keep tail fan completely isolated from body smoothing
                continue
            # Only smooth vertices sitting on a steep neighbor weight transition
            max_diff = 0.0
            for ni in nbs:
                dn = wlist[ni]
                if protect and any(gi in protect for gi in dn):
                    continue
                for gi in set(d_cur.keys()) | set(dn.keys()):
                    max_diff = max(max_diff, abs(d_cur.get(gi, 0.0) - dn.get(gi, 0.0)))
            if max_diff < diff_thresh:
                continue
            acc: Dict[int, float] = {}
            valid_nbs = 0
            for ni in nbs:
                dn = wlist[ni]
                if protect and any(gi in protect for gi in dn):
                    continue
                valid_nbs += 1
                for gi, w in dn.items():
                    acc[gi] = acc.get(gi, 0.0) + w
            if valid_nbs == 0:
                continue
            inv = 1.0 / valid_nbs
            merged: Dict[int, float] = {}
            for gi in set(d_cur.keys()) | set(acc.keys()):
                merged[gi] = d_cur.get(gi, 0.0) * (1.0 - alpha) + acc.get(gi, 0.0) * inv * alpha
            nxt[vi] = _normalize_top4(merged)
            touched.add(vi)
        wlist[:] = nxt
    return len(touched)


def isolate_gumiho_tails(
    arm: bpy.types.Object,
    body: bpy.types.Object,
    wlist: List[Dict[int, float]],
    gids: Dict[str, int],
) -> dict:
    tail_names = [n for n in ("tail_l", "tail_mid", "tail_r") if n in gids and n in arm.data.bones]
    if not tail_names:
        return {"tail_fixed": 0, "body_stripped": 0}
    tail_gids = {gids[n] for n in tail_names}
    hips_gid = gids.get("mixamorig:Hips", gids.get("pelvis", -1))
    hips_w = _bone_world_pos(arm, "mixamorig:Hips" if "mixamorig:Hips" in arm.data.bones else "pelvis")
    tail_ys = [_bone_world_pos(arm, n).y for n in tail_names]
    tail_y_ref = sum(tail_ys) / len(tail_ys)
    # In Blender world, gumiho faces -Y; hips_w.y ~ -0.223m, tail_y_ref ~ +0.188m -> isolate legs/arms/front-body
    rear_thresh_y = hips_w.y + 0.16
    min_tail_z = max(0.45, hips_w.z * 0.42)
    body_only_exclude = set(tail_names)
    limb_bleed_gids = {
        gi for bn, gi in gids.items()
        if any(k in bn for k in ("UpLeg", "Leg", "Foot", "Toe", "Arm", "ForeArm", "Hand", "Shoulder"))
    }

    mw = body.matrix_world
    tail_fixed = 0
    body_stripped = 0
    for vi, v in enumerate(body.data.vertices):
        d = wlist[vi]
        if not any(gi in tail_gids for gi in d):
            continue
        pw = mw @ v.co
        # Genuine tail vertex sits well behind torso (+Y) and above lower hem
        is_tail_vert = (pw.y >= rear_thresh_y) and (pw.z >= min_tail_z)
        if not is_tail_vert:
            for tg in tail_gids:
                d.pop(tg, None)
            if not d:
                fb = _nearest_non_excluded(pw, arm, gids, body_only_exclude)
                if fb >= 0:
                    d[fb] = 1.0
            wlist[vi] = _normalize_top4(d)
            body_stripped += 1
        else:
            # Remove leg/arm/shoulder cross-bleed from genuine tail-fan vertices
            had_bleed = False
            for lg in list(d.keys()):
                if lg in limb_bleed_gids:
                    d.pop(lg, None)
                    had_bleed = True
            # Near root junction, allow gentle Hips anchor so tail roots move seamlessly with pelvis
            if pw.y < tail_y_ref - 0.10 and hips_gid >= 0:
                t_root = max(0.0, min(1.0, (tail_y_ref - 0.10 - pw.y) / 0.14))
                for tg in list(d.keys()):
                    if tg in tail_gids:
                        d[tg] *= (1.0 - 0.5 * t_root)
                d[hips_gid] = d.get(hips_gid, 0.0) + 0.5 * t_root
            if not d:
                fb = gids[min(tail_names, key=lambda n: (pw - _bone_world_pos(arm, n)).length)]
                d[fb] = 1.0
            wlist[vi] = _normalize_top4(d)
            if had_bleed:
                tail_fixed += 1
    return {"tail_fixed": tail_fixed, "body_stripped": body_stripped}


def clean_cross_limb_bleed(
    arm: bpy.types.Object,
    body: bpy.types.Object,
    is_hero: bool = False,
) -> dict:
    gids = _group_ids(body)
    adj = _build_adj(body.data)
    wlist = _read_weights(body)
    mw = body.matrix_world

    hips_name = "mixamorig:Hips" if "mixamorig:Hips" in arm.data.bones else "pelvis"
    hips_w = _bone_world_pos(arm, hips_name)
    hips_gid = gids.get(hips_name, -1)
    foot_names = [b for b in ("mixamorig:LeftFoot", "mixamorig:RightFoot") if b in arm.data.bones]
    ankle_z = max((_bone_world_pos(arm, b).z for b in foot_names), default=0.14)

    tail_stats = isolate_gumiho_tails(arm, body, wlist, gids)
    tail_gids = {gids[n] for n in ("tail_l", "tail_mid", "tail_r") if n in gids}

    toe_foot_gids = {gi for bn, gi in gids.items() if ("Toe" in bn or "Foot" in bn)}
    toe_gids = {gi for bn, gi in gids.items() if "Toe" in bn}
    arm_gids = {gi for bn, gi in gids.items() if any(k in bn for k in ("Arm", "ForeArm", "Hand"))}
    left_leg_gids = {gi for bn, gi in gids.items() if bn.startswith("mixamorig:Left") and any(k in bn for k in ("UpLeg", "Leg", "Foot", "Toe"))}
    right_leg_gids = {gi for bn, gi in gids.items() if bn.startswith("mixamorig:Right") and any(k in bn for k in ("UpLeg", "Leg", "Foot", "Toe"))}
    spine_upper_names = {bn for bn in ("mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Neck", "mixamorig:LeftShoulder", "mixamorig:RightShoulder") if bn in gids}

    stripped_toe = 0
    stripped_hips = 0
    stripped_leg_cross = 0
    repaired_empty = 0

    for vi, v in enumerate(body.data.vertices):
        d = wlist[vi]
        pw = mw @ v.co
        # 1) Strip Toe/Foot bleed from mid-shin / knee / thigh robe vertices (jeoseung/imugi hem tearing)
        if pw.z > ankle_z + 0.13:
            removed = False
            for tg in list(d.keys()):
                if tg in toe_gids or (pw.z > ankle_z + 0.22 and tg in toe_foot_gids):
                    d.pop(tg, None)
                    removed = True
            if removed:
                stripped_toe += 1

        # 2) Strip Hips bleed from shoulder / upper-arm zone (dokkaebi armpit tearing)
        if not is_hero and hips_gid >= 0 and hips_gid in d and pw.z > hips_w.z + 0.22:
            if any(ag in d for ag in arm_gids):
                d.pop(hips_gid, None)
                stripped_hips += 1

        # 3) On continuous robed skirts (bosses only), prevent extreme opposite-leg grabs near midline
        if not is_hero and abs(pw.x) < 0.08 and pw.z < hips_w.z * 0.85:
            ll_w = sum(d.get(g, 0.0) for g in left_leg_gids)
            rl_w = sum(d.get(g, 0.0) for g in right_leg_gids)
            if ll_w > 0.0 and rl_w > 0.0 and pw.z < ankle_z + 0.20:
                # Blend ankle-hem seam gently instead of hard opposite-toe snap
                continue

        # 4) Strip far-side leg bleed on outer leg (|x| > 0.22m)
        if pw.z < hips_w.z * 0.88:
            if pw.x > 0.22 and any(g in d for g in right_leg_gids):
                for g in right_leg_gids:
                    d.pop(g, None)
                stripped_leg_cross += 1
            elif pw.x < -0.22 and any(g in d for g in left_leg_gids):
                for g in left_leg_gids:
                    d.pop(g, None)
                stripped_leg_cross += 1

        if not d:
            exclude = set(gids.keys()) - spine_upper_names if pw.z > hips_w.z + 0.22 else set(tail_gids and ("tail_l", "tail_mid", "tail_r") or ())
            fb = _nearest_non_excluded(pw, arm, gids, exclude)
            if fb < 0:
                fb = _nearest_non_excluded(pw, arm, gids, set())
            if fb >= 0:
                d[fb] = 1.0
                repaired_empty += 1
        wlist[vi] = _normalize_top4(d)

    # 5) Targeted Laplacian smoothing strictly across steep cliffs (never touches genuine tail fan)
    if is_hero:
        smoothed_verts = _smooth_high_contrast_seams(
            body, adj, wlist, passes=3, alpha=0.40, diff_thresh=0.48, protect_gids=tail_gids
        )
    else:
        smoothed_verts = _smooth_high_contrast_seams(
            body, adj, wlist, passes=6, alpha=0.48, diff_thresh=0.35, protect_gids=tail_gids
        )

    _write_weights(body, wlist)
    return {
        **tail_stats,
        "stripped_toe": stripped_toe,
        "stripped_hips": stripped_hips,
        "stripped_leg_cross": stripped_leg_cross,
        "repaired_empty": repaired_empty,
        "smoothed_verts": smoothed_verts,
    }
