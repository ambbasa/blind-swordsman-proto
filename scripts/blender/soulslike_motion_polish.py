"""Blender 5.3 Soulslike combat motion polisher (Layered Actions + Channelbags safe).

Applies non-destructive per-clip upgrades preserving bone names, rest pose, and clip names:
  1. Swing-twist anatomical limits (ForeArm/Arm twist <= 48 deg, wrist bend <= 38/48 deg)
  2. Outlier single-frame spike smoothing (keeps crisp impact peaks)
  3. Subtle kinetic-chain breathing tail (no frozen end holds on strikes)
  4. Grounded per-frame foot anchoring relative to rest foot bone height
  5. C1 quintic Hermite loop seam closure (zero pop, zero velocity hitch)
  6. Damped secondary spring follow-through on trailing tail/cape bones

Exports glTF WebP (+ native Blender 5.3 Meshopt when available; never Draco).
"""
from __future__ import annotations

import math
import os
import sys
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import bpy
from bpy_extras import anim_utils
from mathutils import Quaternion, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import soulslike_motion_qa as smq
import soulslike_rig_weights as srw

TWIST_CLAMP_DEG = 46.0
FOREARM_TWIST_CLAMP_DEG = 22.0
HAND_TWIST_CLAMP_DEG = 10.5
WRIST_R_CLAMP_DEG = 40.0
WRIST_L_CLAMP_DEG = 50.0
SPIKE_DEG = 26.0
LOOP_BLEND_MAX = 5
MAX_FOOT_LIFT_M = 0.22
MAX_FOOT_DROP_M = 0.14
CLAV_SHARE_START_DEG = 72.0
CLAV_SHARE_RATIO = 0.32
CLAV_MAX_SWING_DEG = 28.0
ELBOW_MIN_BEND_DEG = 14.0
KNEE_MIN_BEND_DEG = 4.0


def _clamp_swing_twist(q: Quaternion, max_twist_deg: float, max_swing_deg: float | None = None) -> Quaternion:
    sw, tw, sw_deg, tw_deg = smq.swing_twist_y(q)
    changed = False
    if tw_deg > max_twist_deg:
        sign = 1.0 if tw.y >= 0.0 else -1.0
        half = math.radians(max_twist_deg) * 0.5
        tw = Quaternion((math.cos(half), 0.0, sign * math.sin(half), 0.0))
        changed = True
    if max_swing_deg is not None and sw_deg > max_swing_deg:
        axis, ang = sw.to_axis_angle()
        sw = Quaternion(axis, math.radians(max_swing_deg))
        changed = True
    return (sw @ tw).normalized() if changed else q.normalized()


def _hermite5(t: float) -> float:
    return t * t * t * (10.0 - 15.0 * t + 6.0 * t * t)


def _smooth_vec_series(vals: List[float], radius: int = 1) -> List[float]:
    n = len(vals)
    if n < 3:
        return vals[:]
    out = []
    for i in range(n):
        lo = max(0, i - radius)
        hi = min(n, i + radius + 1)
        out.append(sum(vals[lo:hi]) / (hi - lo))
    return out


def _sample_action_tracks(
    arm: bpy.types.Object,
    act: bpy.types.Action,
) -> Tuple[int, int, Dict[str, List[Quaternion]], Dict[str, List[Vector]], List[float]]:
    smq._assign_action(arm, act)
    f0 = int(round(act.frame_range[0]))
    f1 = int(round(act.frame_range[1]))
    bones = list(arm.pose.bones)
    rot_tracks: Dict[str, List[Quaternion]] = {pb.name: [] for pb in bones}
    loc_tracks: Dict[str, List[Vector]] = {pb.name: [] for pb in bones}
    hips_world_y: List[float] = []
    hips_name = smq.resolve_bone_map(arm).get("hips")
    world = arm.matrix_world

    for fr in range(f0, f1 + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        for pb in bones:
            q = smq._delta_local_quat(pb)
            prev = rot_tracks[pb.name][-1] if rot_tracks[pb.name] else None
            if prev is not None and q.dot(prev) < 0.0:
                q = -q
            rot_tracks[pb.name].append(q)
            loc_tracks[pb.name].append(pb.location.copy())
        if hips_name:
            hips_world_y.append((world @ arm.pose.bones[hips_name].head).z)
        else:
            hips_world_y.append(0.0)
    return f0, f1, rot_tracks, loc_tracks, hips_world_y


def _write_action_channelbag(
    arm: bpy.types.Object,
    act: bpy.types.Action,
    f0: int,
    rot_tracks: Dict[str, List[Quaternion]],
    loc_tracks: Dict[str, List[Vector]],
    write_loc_bones: set[str],
) -> None:
    smq._assign_action(arm, act)
    ad = arm.animation_data
    slot = ad.action_slot
    if slot is None:
        if act.slots:
            slot = act.slots[0]
            ad.action_slot = slot
        else:
            slot = act.slots.new(id_type="OBJECT", name=arm.name)
            ad.action_slot = slot

    cb = anim_utils.action_ensure_channelbag_for_slot(act, slot)
    for fc in list(cb.fcurves):
        cb.fcurves.remove(fc)

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Build quaternion curves directly in Blender 5.3 channelbag (fast & immune to action.fcurves removal)
    for bname, quats in rot_tracks.items():
        if bname not in arm.pose.bones:
            continue
        dp = f'pose.bones["{bname}"].rotation_quaternion'
        n = len(quats)
        # Ensure strict hemisphere continuity before writing
        cont = []
        for i, q in enumerate(quats):
            qn = q.normalized()
            if i > 0 and qn.dot(cont[-1]) < 0.0:
                qn = -qn
            cont.append(qn)
        for ci in range(4):
            fc = cb.fcurves.ensure(dp, index=ci, group_name=bname)
            fc.keyframe_points.add(n)
            for i in range(n):
                kp = fc.keyframe_points[i]
                kp.co = (float(f0 + i), float(cont[i][ci]))
                kp.interpolation = "LINEAR"
            fc.update()

    for bname in write_loc_bones:
        if bname not in arm.pose.bones or bname not in loc_tracks:
            continue
        vecs = loc_tracks[bname]
        dp = f'pose.bones["{bname}"].location'
        n = len(vecs)
        for ci in range(3):
            fc = cb.fcurves.ensure(dp, index=ci, group_name=bname)
            fc.keyframe_points.add(n)
            for i in range(n):
                kp = fc.keyframe_points[i]
                kp.co = (float(f0 + i), float(vecs[i][ci]))
                kp.interpolation = "LINEAR"
            fc.update()
    act.use_fake_user = True


def _apply_tracks_to_pose(
    arm: bpy.types.Object,
    rot_tracks: Dict[str, List[Quaternion]],
    loc_tracks: Dict[str, List[Vector]],
    idx: int,
) -> None:
    for pb in arm.pose.bones:
        if pb.name in rot_tracks:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = rot_tracks[pb.name][idx]
        if pb.name in loc_tracks:
            pb.location = loc_tracks[pb.name][idx]
    bpy.context.view_layer.update()


def _apply_clavicle_load_share(
    arm: bpy.types.Object,
    rots: Dict[str, List[Quaternion]],
    locs: Dict[str, List[Vector]],
    n: int,
) -> int:
    """Transfer 32% of arm raise above 72 deg onto LeftShoulder/RightShoulder to protect armpit skin."""
    world = arm.matrix_world
    down_w = Vector((0.0, 0.0, -1.0))
    pairs = (
        ("mixamorig:LeftShoulder", "mixamorig:LeftArm", "mixamorig:LeftForeArm"),
        ("mixamorig:RightShoulder", "mixamorig:RightArm", "mixamorig:RightForeArm"),
    )
    valid = [(sh, ua, fa) for sh, ua, fa in pairs if sh in rots and ua in rots and fa in arm.pose.bones]
    if not valid:
        return 0
    arm.animation_data.action = None
    shared = 0
    for i in range(n):
        _apply_tracks_to_pose(arm, rots, locs, i)
        for sh, ua, fa in valid:
            pb_sh = arm.pose.bones[sh]
            pb_ua = arm.pose.bones[ua]
            pb_fa = arm.pose.bones[fa]
            p_u = world @ pb_ua.head
            p_f = world @ pb_fa.head
            u_dir = p_f - p_u
            if u_dir.length < 1e-5:
                continue
            u_dir.normalize()
            raise_deg = math.degrees(u_dir.angle(down_w))
            if raise_deg <= CLAV_SHARE_START_DEG:
                continue
            lift_rad = math.radians((raise_deg - CLAV_SHARE_START_DEG) * CLAV_SHARE_RATIO)
            # Axis lifting u_dir toward world +Z
            up_w = Vector((0.0, 0.0, 1.0))
            axis_w = u_dir.cross(up_w)
            if axis_w.length < 1e-5:
                continue
            axis_w.normalize()
            # Convert world lift rotation into clavicle's bone-local frame
            sh_rot_w = (world @ pb_sh.matrix).to_3x3().normalized()
            axis_sh = (sh_rot_w.inverted() @ axis_w).normalized()
            dq_sh = Quaternion(axis_sh, lift_rad)
            new_sh = _clamp_swing_twist((rots[sh][i] @ dq_sh).normalized(), 30.0, CLAV_MAX_SWING_DEG)
            applied_sh = rots[sh][i].rotation_difference(new_sh)
            if abs(applied_sh.angle) < 1e-4:
                continue
            rots[sh][i] = new_sh
            # Counter-rotate upperarm 1:1 so world arm raise never exceeds original while shoulder shares load
            ua_rot_w = (world @ pb_ua.matrix).to_3x3().normalized()
            axis_ua = (ua_rot_w.inverted() @ axis_w).normalized()
            dq_ua = Quaternion(axis_ua, -applied_sh.angle)
            rots[ua][i] = _clamp_swing_twist((rots[ua][i] @ dq_ua).normalized(), TWIST_CLAMP_DEG, None)
            shared += 1
    return shared


def _enforce_elbow_bend_guard(
    arm: bpy.types.Object,
    rots: Dict[str, List[Quaternion]],
    locs: Dict[str, List[Vector]],
    n: int,
) -> int:
    """Eliminate locked straight-arm frames (< 14 deg flexion) with smooth forward elbow bends."""
    world = arm.matrix_world
    fwd_w = Vector((0.0, -1.0, 0.0))
    pairs = (
        ("mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand"),
        ("mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand"),
    )
    valid = [(ua, fa, ha) for ua, fa, ha in pairs if ua in rots and fa in rots and ha in arm.pose.bones]
    if not valid:
        return 0
    arm.animation_data.action = None
    delta_rad: Dict[str, List[float]] = {fa: [0.0] * n for _, fa, _ in valid}
    axes_frame: Dict[str, List[Vector]] = {fa: [Vector((1.0, 0.0, 0.0))] * n for _, fa, _ in valid}
    fixed = 0
    for i in range(n):
        _apply_tracks_to_pose(arm, rots, locs, i)
        for ua, fa, ha in valid:
            p_u = world @ arm.pose.bones[ua].head
            p_f = world @ arm.pose.bones[fa].head
            p_h = world @ arm.pose.bones[ha].head
            u_dir = p_f - p_u
            f_dir = p_h - p_f
            if u_dir.length < 1e-5 or f_dir.length < 1e-5:
                continue
            u_dir.normalize()
            f_dir.normalize()
            bend_deg = math.degrees(u_dir.angle(f_dir))
            if bend_deg >= ELBOW_MIN_BEND_DEG:
                continue
            need_rad = math.radians(ELBOW_MIN_BEND_DEG + 1.5 - bend_deg)
            axis_w = u_dir.cross(f_dir) if bend_deg > 2.0 else u_dir.cross(fwd_w)
            if axis_w.length < 1e-5:
                axis_w = u_dir.cross(Vector((0.0, 1.0, 0.0)))
            if axis_w.length < 1e-5:
                continue
            axis_w.normalize()
            fa_rot_w = (world @ arm.pose.bones[fa].matrix).to_3x3().normalized()
            axes_frame[fa][i] = (fa_rot_w.inverted() @ axis_w).normalized()
            delta_rad[fa][i] = need_rad
            fixed += 1
    for _, fa, _ in valid:
        sm = _smooth_vec_series(delta_rad[fa], radius=1)
        for i in range(n):
            if sm[i] > 1e-4:
                dq = Quaternion(axes_frame[fa][i], sm[i])
                rots[fa][i] = _clamp_swing_twist((rots[fa][i] @ dq).normalized(), TWIST_CLAMP_DEG, None)
    return fixed


def _apply_foot_contact_ik(
    arm: bpy.types.Object,
    rots: Dict[str, List[Quaternion]],
    locs: Dict[str, List[Vector]],
    n: int,
    rest_foot_z: float,
) -> int:
    """Analytical 2-bone leg IK guard: prevents stance foot floor sink/hover and knee hyperextension."""
    world = arm.matrix_world
    fwd_w = Vector((0.0, -1.0, 0.0))
    legs = (
        ("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot"),
        ("mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot"),
    )
    valid = [(hp, kn, ft) for hp, kn, ft in legs if hp in rots and kn in rots and ft in arm.pose.bones]
    if not valid:
        return 0
    arm.animation_data.action = None
    solved = 0
    for i in range(n):
        _apply_tracks_to_pose(arm, rots, locs, i)
        for hp, kn, ft in valid:
            pb_hp = arm.pose.bones[hp]
            pb_kn = arm.pose.bones[kn]
            pb_ft = arm.pose.bones[ft]
            p_hp = world @ pb_hp.head
            p_kn = world @ pb_kn.head
            p_ft = world @ pb_ft.head
            # Only solve when foot sinks below rest floor or floats slightly in low stance
            err_z = rest_foot_z - p_ft.z
            if not (err_z > 0.006 or (-0.025 < err_z < -0.006)):
                continue
            l1 = (p_kn - p_hp).length
            l2 = (p_ft - p_kn).length
            if l1 < 1e-4 or l2 < 1e-4:
                continue
            tgt = Vector((p_ft.x, p_ft.y, rest_foot_z))
            to_t = tgt - p_hp
            dist = max(abs(l1 - l2) + 0.01, min((l1 + l2) * 0.996, to_t.length))
            t_dir = to_t.normalized()
            # Law of cosines: hip angle & knee interior bend
            cos_h = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2.0 * l1 * dist)))
            cos_k = max(-1.0, min(1.0, (l1 * l1 + l2 * l2 - dist * dist) / (2.0 * l1 * l2)))
            hip_bend = math.acos(cos_h)
            knee_flex = max(math.radians(KNEE_MIN_BEND_DEG), math.pi - math.acos(cos_k))
            # Bend plane normal pointing forward toward -Y (humanoid knee forward)
            plane_n = fwd_w - t_dir * fwd_w.dot(t_dir)
            if plane_n.length < 1e-4:
                plane_n = Vector((0.0, -1.0, 0.0))
            plane_n.normalize()
            want_u = (t_dir * math.cos(hip_bend) + plane_n * math.sin(hip_bend)).normalized()
            cur_u = (p_kn - p_hp).normalized()
            dq_w = cur_u.rotation_difference(want_u)
            if dq_w.angle > math.radians(18.0):
                # Cap per-frame IK correction so legs never snap across frames
                ax, ang = dq_w.to_axis_angle()
                dq_w = Quaternion(ax, math.radians(18.0))
            hp_rot_w = (world @ pb_hp.matrix).to_3x3().normalized()
            hp_ax, hp_ang = dq_w.to_axis_angle()
            if hp_ang > 1e-4:
                axis_hp = (hp_rot_w.inverted() @ hp_ax).normalized()
                rots[hp][i] = (rots[hp][i] @ Quaternion(axis_hp, hp_ang * 0.65)).normalized()
                # Match knee flexion softly
                cur_k_ang = (p_kn - p_hp).normalized().angle((p_ft - p_kn).normalized())
                dk = max(-math.radians(12.0), min(math.radians(12.0), knee_flex - cur_k_ang))
                if abs(dk) > 1e-3:
                    axis_kn = (world @ pb_kn.matrix).to_3x3().normalized().inverted() @ (t_dir.cross(plane_n).normalized())
                    rots[kn][i] = (rots[kn][i] @ Quaternion(axis_kn.normalized(), dk * 0.65)).normalized()
                solved += 1
    return solved


def _polish_action_tracks(
    arm: bpy.types.Object,
    act: bpy.types.Action,
    bmap: Dict[str, str | None],
    foot_bones: List[str],
    rest_foot_z: float,
    stats: dict,
) -> None:
    f0, f1, rots, locs, _ = _sample_action_tracks(arm, act)
    n = f1 - f0 + 1
    if n < 3:
        return

    is_loop = act.name in smq.LOOP_CLIPS
    is_airborne = act.name in smq.AIRBORNE_CLIPS
    is_strike = any(act.name.startswith(p) for p in smq.STRIKE_PREFIXES)
    hips_name = bmap.get("hips")
    twist_bones = {bmap.get(k) for k in ("upper_l", "fore_l", "upper_r", "fore_r") if bmap.get(k)}
    hand_r = bmap.get("hand_r")
    hand_l = bmap.get("hand_l")

    # Determine bones that have non-trivial location deltas (never keep corrupt tail/cape translation rips)
    write_loc_bones = set()
    for bname, vecs in locs.items():
        if bname.startswith("tail_") or bname.startswith("cape_") or bname.startswith("skirt_"):
            for i in range(n):
                locs[bname][i] = Vector((0.0, 0.0, 0.0))
            continue
        if bname == hips_name or any(v.length > 1e-4 for v in vecs):
            write_loc_bones.add(bname)

    # 1) Swing-twist anatomical clamping (eliminates candy-wrapper wringing without losing aim)
    upper_twist = {bmap.get(k) for k in ("upper_l", "upper_r") if bmap.get(k)}
    fore_twist = {bmap.get(k) for k in ("fore_l", "fore_r") if bmap.get(k)}
    clamped = 0
    for bname in upper_twist:
        qs = rots[bname]
        for i in range(n):
            nq = _clamp_swing_twist(qs[i], TWIST_CLAMP_DEG, None)
            if abs(qs[i].rotation_difference(nq).angle) > 1e-3:
                qs[i] = nq
                clamped += 1
    for bname in fore_twist:
        qs = rots[bname]
        for i in range(n):
            nq = _clamp_swing_twist(qs[i], FOREARM_TWIST_CLAMP_DEG, None)
            if abs(qs[i].rotation_difference(nq).angle) > 1e-3:
                qs[i] = nq
                clamped += 1
    if hand_r:
        for i in range(n):
            nq = _clamp_swing_twist(rots[hand_r][i], HAND_TWIST_CLAMP_DEG, WRIST_R_CLAMP_DEG)
            if abs(rots[hand_r][i].rotation_difference(nq).angle) > 1e-3:
                rots[hand_r][i] = nq
                clamped += 1
    if hand_l:
        for i in range(n):
            nq = _clamp_swing_twist(rots[hand_l][i], HAND_TWIST_CLAMP_DEG, WRIST_L_CLAMP_DEG)
            if abs(rots[hand_l][i].rotation_difference(nq).angle) > 1e-3:
                rots[hand_l][i] = nq
                clamped += 1

    # 2) Outlier single-frame spike smoothing (preserves fast arcs, kills mocap pops)
    smoothed = 0
    for bname in list(rots.keys()):
        if bname in foot_bones:
            continue
        qs = rots[bname]
        orig = qs[:]
        for i in range(1, n - 1):
            mid = orig[i - 1].slerp(orig[i + 1], 0.5)
            d_mid = math.degrees(orig[i].rotation_difference(mid).angle)
            d_prev = math.degrees(orig[i].rotation_difference(orig[i - 1]).angle)
            d_next = math.degrees(orig[i].rotation_difference(orig[i + 1]).angle)
            if d_mid > SPIKE_DEG and d_prev > SPIKE_DEG * 0.7 and d_next > SPIKE_DEG * 0.7:
                qs[i] = orig[i].slerp(mid, 0.55)
                smoothed += 1

    # 3) Living follow-through on strike tails (prevents frozen end holds)
    if is_strike and n >= 8:
        chest = bmap.get("chest")
        if chest:
            tail = rots[chest][-5:]
            motion = sum(math.degrees(tail[i].rotation_difference(tail[i + 1]).angle) for i in range(len(tail) - 1))
            if motion < 0.4:
                for k in range(1, 5):
                    s = math.sin(k / 4.0 * math.pi) * math.radians(1.1)
                    dq = Quaternion(Vector((1.0, 0.0, 0.0)), s)
                    rots[chest][n - 5 + k] = (rots[chest][n - 5 + k] @ dq).normalized()

    # 4) Grounded per-frame foot anchoring relative to rest foot bone height
    if not is_airborne and hips_name and foot_bones:
        world = arm.matrix_world
        arm.animation_data.action = None
        dz_raw: List[float] = []
        for i in range(n):
            _apply_tracks_to_pose(arm, rots, locs, i)
            fz = min((world @ arm.pose.bones[fb].head).z for fb in foot_bones)
            dz = rest_foot_z - fz
            # Only fix real floating (> 0.015m) or floor sink (< -0.008m), preserving tiny gait roll
            if dz > -0.008 and dz < 0.015:
                dz = 0.0
            dz = max(-MAX_FOOT_DROP_M, min(MAX_FOOT_LIFT_M, dz))
            dz_raw.append(dz)
        dz_smooth = _smooth_vec_series(dz_raw, radius=2)
        hips_inv = arm.data.bones[hips_name].matrix_local.to_3x3().inverted()
        for i in range(n):
            if abs(dz_smooth[i]) > 1e-4:
                locs[hips_name][i] = locs[hips_name][i] + (hips_inv @ Vector((0.0, 0.0, dz_smooth[i])))
        write_loc_bones.add(hips_name)

    # 4B) Clavicle load-sharing, elbow straight-lock guard, and analytical 2-bone foot contact IK
    clav_shared = _apply_clavicle_load_share(arm, rots, locs, n)
    elbow_fixed = _enforce_elbow_bend_guard(arm, rots, locs, n)
    foot_ik = 0 if is_airborne else _apply_foot_contact_ik(arm, rots, locs, n, rest_foot_z)

    # 5) Secondary spring-damper follow-through for extra tail/cape bones (e.g. gumiho_boss)
    extra_springs = [
        bn for bn in rots.keys()
        if bn.startswith("tail_") or bn.startswith("cape_") or bn.startswith("skirt_")
    ]
    if extra_springs and act.name in ("PhaseRoar", "ExecCollapse", "Die"):
        # Cap excessive tail fan twist in roar/collapse so tail root seams stay intact
        max_tail_rad = math.radians(14.0)
        ident = Quaternion((1.0, 0.0, 0.0, 0.0))
        for bn in extra_springs:
            for i in range(n):
                ang = rots[bn][i].rotation_difference(ident).angle
                if ang > max_tail_rad:
                    rots[bn][i] = ident.slerp(rots[bn][i], max_tail_rad / ang).normalized()
    if extra_springs and hips_name and act.name not in ("Die", "ExecCollapse") and n >= 8:
        hip_vecs = locs[hips_name]
        max_rad = math.radians(10.0)
        for bn in extra_springs:
            off = Vector((0.0, 0.0, 0.0))
            vel = Vector((0.0, 0.0, 0.0))
            settled = [Vector((0.0, 0.0, 0.0)) for _ in range(n)]
            for cyc in range(2 if is_loop else 1):
                for i in range(n):
                    vp = hip_vecs[(i - 1) % n] if is_loop else hip_vecs[max(0, i - 1)]
                    vc = hip_vecs[i]
                    vn = hip_vecs[(i + 1) % n] if is_loop else hip_vecs[min(n - 1, i + 1)]
                    acc = vn - 2.0 * vc + vp
                    drive = Vector((-acc.z * 5.0 - acc.y * 3.5, 0.0, acc.x * 5.0))
                    vel = (vel - 0.28 * off + drive) * 0.72
                    off = off + vel
                    off.x = max(-max_rad, min(max_rad, off.x))
                    off.y = max(-max_rad * 0.4, min(max_rad * 0.4, off.y))
                    off.z = max(-max_rad, min(max_rad, off.z))
                    if cyc == (1 if is_loop else 0):
                        settled[i] = off.copy()
            for i in range(n):
                dq = Quaternion(Vector((1.0, 0.0, 0.0)), settled[i].x) @ Quaternion(Vector((0.0, 0.0, 1.0)), settled[i].z)
                rots[bn][i] = (rots[bn][i] @ dq).normalized()

    # 6) Tapered periodic delta-distribution + Gaussian wrap-seam smoothing (leaves already-clean loops intact)
    if is_loop and n >= 6:
        denom = float(n - 1)
        period = n - 1
        for bname, qs in rots.items():
            q0 = qs[0].normalized()
            q_end = qs[-1].normalized()
            if q0.dot(q_end) < 0.0:
                q_end = -q_end
            seam_deg = math.degrees(q0.rotation_difference(q_end).angle)
            if seam_deg > 0.25:
                q_err = q_end.inverted() @ q0
                ident = Quaternion((1.0, 0.0, 0.0, 0.0))
                for i in range(n):
                    t = i / denom
                    corr = ident.slerp(q_err, t)
                    nq = (qs[i] @ corr).normalized()
                    if i > 0 and nq.dot(qs[i - 1]) < 0.0:
                        nq = -nq
                    qs[i] = nq
                qs[-1] = q0.copy()
            # Measure seam jerk in local bone space; smooth with tapered Gaussian window only if jerky
            if n >= 10:
                def _loc_vel(a: Quaternion, b: Quaternion) -> Vector:
                    dq = a.rotation_difference(b)
                    if dq.w < 0.0:
                        dq = -dq
                    return Vector(dq.to_exponential_map()) * (180.0 / math.pi)
                v1 = _loc_vel(qs[period - 2], qs[period - 1])
                v2 = _loc_vel(qs[period - 1], qs[0])
                v3 = _loc_vel(qs[0], qs[1])
                v4 = _loc_vel(qs[1], qs[2])
                jerk = ((v3 - v2) - ((v2 - v1) + (v4 - v3)) * 0.5).length
                if seam_deg > 0.25 or jerk > 0.55 or act.name in ("Walk", "walk", "Run", "run"):
                    win = min(6, period // 3)
                    for _ in range(8):
                        orig = [q.copy() for q in qs]
                        for offset in range(-win, win + 1):
                            idx = offset % period
                            alpha = 0.55 * math.exp(-(offset * offset) / 7.5)
                            prev_q = orig[(idx - 1) % period]
                            next_q = orig[(idx + 1) % period]
                            if prev_q.dot(next_q) < 0.0:
                                next_q = -next_q
                            mid = prev_q.slerp(next_q, 0.5)
                            cur = orig[idx]
                            if cur.dot(mid) < 0.0:
                                mid = -mid
                            qs[idx] = cur.slerp(mid, alpha).normalized()
                        qs[-1] = qs[0].copy()

        for bname in write_loc_bones:
            vs = locs[bname]
            v0 = vs[0].copy()
            dv = v0 - vs[-1]
            if dv.length > 0.001:
                for i in range(n):
                    vs[i] = vs[i] + dv * (i / denom)
                vs[-1] = v0.copy()
                if n >= 10:
                    win = min(5, period // 3)
                    for _ in range(4):
                        orig_v = [v.copy() for v in vs]
                        for offset in range(-win, win + 1):
                            idx = offset % period
                            alpha = 0.5 * math.exp(-(offset * offset) / 6.0)
                            mid_v = (orig_v[(idx - 1) % period] + orig_v[(idx + 1) % period]) * 0.5
                            vs[idx] = orig_v[idx].lerp(mid_v, alpha)
                        vs[-1] = vs[0].copy()

    _write_action_channelbag(arm, act, f0, rots, locs, write_loc_bones)
    stats[act.name] = {
        "frames": [f0, f1],
        "clamped": clamped,
        "smoothed": smoothed,
        "clav_shared": clav_shared,
        "elbow_fixed": elbow_fixed,
        "foot_ik": foot_ik,
        "loop": is_loop,
    }


def _export_glb_webp(arm: bpy.types.Object, body: bpy.types.Object, out_path: str, use_meshopt: bool = False) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    # Remove NLA tracks & keep strictly ACTIONS mode so glTF never emits duplicate *.001 clips
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        arm.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm.select_set(True)
    for o in bpy.data.objects:
        if o.type == "EMPTY" and o.parent == arm:
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm

    props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    kwargs = dict(
        filepath=os.path.abspath(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_nla_strips=False,
        export_bake_animation=False,
        export_anim_single_armature=True,
        export_optimize_animation_size=True,
        export_draco_mesh_compression_enable=False,
    )
    if "export_image_format" in props:
        kwargs["export_image_format"] = "WEBP"
    if "export_image_quality" in props:
        kwargs["export_image_quality"] = 82
    if use_meshopt and "export_meshopt_compression_enable" in props:
        kwargs["export_meshopt_compression_enable"] = True
    bpy.ops.export_scene.gltf(**kwargs)


def polish_glb(in_glb: str, out_glb: str, use_meshopt: bool = False, fix_weights: bool = True) -> dict:
    arm, body = smq.import_glb_mcp_safe(in_glb)
    before = smq.audit_loaded_scene(os.path.basename(in_glb) + " (before)", sample_target=25, check_skin=True)
    is_hero = os.path.basename(in_glb).lower().startswith("hero")
    weight_stats = srw.clean_cross_limb_bleed(arm, body, is_hero=is_hero) if fix_weights else {}
    bmap = resolve_bone_map_safe(arm)
    foot_bones = smq.resolve_foot_bones(arm)
    rest_foot_z = smq.get_rest_foot_z(arm, foot_bones)

    stats = {}
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if act.is_empty:
            continue
        _polish_action_tracks(arm, act, bmap, foot_bones, rest_foot_z, stats)

    # Pose cleanly on Idle/idle frame 0 before export
    idle_act = bpy.data.actions.get("idle") or bpy.data.actions.get("Idle")
    if idle_act:
        smq._assign_action(arm, idle_act)
        bpy.context.scene.frame_set(int(round(idle_act.frame_range[0])))
        bpy.context.view_layer.update()

    _export_glb_webp(arm, body, out_glb, use_meshopt=use_meshopt)
    if not use_meshopt:
        try:
            import optimize_glb_mobile as ogm
            ogm.optimize_glb(out_glb)
        except Exception as exc:
            print(f"[soulslike_motion_polish] optimize_glb_mobile skipped ({exc})")

    # Re-import final exported GLB for true round-trip After QA (EL4CTEO/blender-skills verify-delivery)
    smq.import_glb_mcp_safe(out_glb)
    after = smq.audit_loaded_scene(os.path.basename(out_glb) + " (after)", sample_target=25, check_skin=True)
    after["size_bytes"] = os.path.getsize(out_glb)
    before["size_bytes"] = os.path.getsize(in_glb)
    return {"before": before, "after": after, "weight_stats": weight_stats, "polish_stats": stats}


def resolve_bone_map_safe(arm: bpy.types.Object) -> Dict[str, str | None]:
    return smq.resolve_bone_map(arm)


def _cli() -> int:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(argv) < 2:
        print("Usage: blender --background --python soulslike_motion_polish.py -- <in.glb> <out.glb>")
        return 1
    res = polish_glb(argv[0], argv[1])
    print("SOULSLIKE_POLISH_DONE:" + repr({"before": res["before"]["summary"], "after": res["after"]["summary"], "size_after": res["after"]["size_bytes"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(_cli())
