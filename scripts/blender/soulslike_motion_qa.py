"""Blender 5.3 multi-frame Soulslike animation, rig, grounding & loop-seam QA engine.

Implements EL4CTEO/blender-skills (ok vs pass, 4-step exponential-map loop hitch)
and game-dev-combat-animation Rules 1-22 (twist, raise, elbow, wrist, P99 skin stretch/crush).
Safe inside live Blender MCP (no factory reset) and headless CLI.
"""
from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Matrix, Quaternion, Vector

LOOP_CLIPS = {"idle", "walk", "run", "Idle", "Walk", "Run"}
AIRBORNE_CLIPS = {"dodge", "Die", "die", "ExecCollapse", "execcollapse", "AttackLeapSlam", "AttackWhirlwind"}
STRIKE_PREFIXES = ("slash", "exec", "Attack", "Slam")

LIMITS = {
    "twist_deg": 52.0,
    "raise_deg": 105.0,
    "elbow_min_deg": 10.0,
    "elbow_max_deg": 152.0,
    "wrist_r_deg": 45.0,
    "wrist_l_deg": 55.0,
    "loop_pop_deg": 2.0,
    "loop_pop_m": 0.012,
    "p99_stretch": 2.0,
    "p99_crush": 3.0,
    "foot_sink_tol_m": 0.030,
    "step_warn_deg": 35.0,
}

BONE_ALIASES = {
    "hips": ("mixamorig:Hips", "pelvis", "Hips"),
    "spine": ("mixamorig:Spine", "spine"),
    "chest": ("mixamorig:Spine2", "mixamorig:Spine1", "chest"),
    "upper_l": ("mixamorig:LeftArm", "upperarm_l"),
    "fore_l": ("mixamorig:LeftForeArm", "forearm_l"),
    "hand_l": ("mixamorig:LeftHand", "hand_l"),
    "upper_r": ("mixamorig:RightArm", "upperarm_r"),
    "fore_r": ("mixamorig:RightForeArm", "forearm_r"),
    "hand_r": ("mixamorig:RightHand", "hand_r"),
    "feet": (
        "mixamorig:LeftFoot",
        "mixamorig:RightFoot",
        "mixamorig:LeftToeBase",
        "mixamorig:RightToeBase",
        "foot_l",
        "foot_r",
    ),
}


def clear_scene_mcp_safe() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in (
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for item in list(col):
            if hasattr(item, "use_fake_user"):
                item.use_fake_user = False
            col.remove(item)


def import_glb_mcp_safe(filepath: str) -> Tuple[bpy.types.Object, bpy.types.Object]:
    clear_scene_mcp_safe()
    win = bpy.context.window
    area = next((a for a in win.screen.areas if a.type == "VIEW_3D"), None) if win and win.screen else None
    if area is not None:
        with bpy.context.temp_override(window=win, area=area):
            bpy.ops.import_scene.gltf(filepath=filepath)
    else:
        bpy.ops.import_scene.gltf(filepath=filepath)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Icosphere"]
    if arm is None or not meshes:
        raise RuntimeError(f"Missing armature or character mesh in {filepath}")
    body = max(meshes, key=lambda o: len(o.data.vertices))
    return arm, body


def resolve_bone_map(arm: bpy.types.Object) -> Dict[str, Optional[str]]:
    bnames = set(arm.data.bones.keys())
    out: Dict[str, Optional[str]] = {}
    for role, cands in BONE_ALIASES.items():
        if role == "feet":
            continue
        out[role] = next((c for c in cands if c in bnames), None)
    return out


def resolve_foot_bones(arm: bpy.types.Object) -> List[str]:
    bnames = set(arm.data.bones.keys())
    return [b for b in BONE_ALIASES["feet"] if b in bnames]


def swing_twist_y(q: Quaternion) -> Tuple[Quaternion, Quaternion, float, float]:
    """Decompose local quaternion into (swing, twist_around_local_Y, swing_deg, twist_deg)."""
    qn = q.normalized()
    if qn.w < 0.0:
        qn = -qn
    tw = Quaternion((qn.w, 0.0, qn.y, 0.0))
    if tw.magnitude < 1e-8:
        tw = Quaternion((1.0, 0.0, 0.0, 0.0))
    else:
        tw.normalize()
    sw = (qn @ tw.inverted()).normalized()
    if sw.w < 0.0:
        sw = -sw
    twist_angle = 2.0 * math.atan2(tw.y, tw.w)
    if twist_angle > math.pi:
        twist_angle -= 2.0 * math.pi
    elif twist_angle < -math.pi:
        twist_angle += 2.0 * math.pi
    swing_angle = 2.0 * math.acos(max(-1.0, min(1.0, sw.w)))
    return sw, tw, math.degrees(swing_angle), math.degrees(abs(twist_angle))


def _pose_matrices(arm: bpy.types.Object, world: Matrix, frame: int) -> Dict[str, Matrix]:
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    return {pb.name: (world @ pb.matrix).copy() for pb in arm.pose.bones}


def _mat_diff(a: Matrix, b: Matrix) -> Tuple[float, float]:
    ang = math.degrees(a.to_quaternion().rotation_difference(b.to_quaternion()).angle)
    return min(ang, 360.0 - ang), (a.translation - b.translation).length


def _ang_vel(a: Matrix, b: Matrix) -> Vector:
    q = a.to_quaternion().rotation_difference(b.to_quaternion())
    if q.w < 0.0:
        q.negate()
    return Vector(q.to_exponential_map()) * (180.0 / math.pi)


def _assign_action(arm: bpy.types.Object, act: bpy.types.Action) -> None:
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act
    slots = getattr(act, "slots", None)
    if slots and len(slots) > 0:
        try:
            arm.animation_data.action_slot = slots[0]
        except Exception:
            pass


def _audit_rig_weights(arm: bpy.types.Object, body: bpy.types.Object) -> dict:
    bone_names = set(arm.data.bones.keys())
    vgroups = {g.index: g.name for g in body.vertex_groups}
    orphans = sorted({n for n in vgroups.values() if n not in bone_names})
    unweighted = over4 = unnorm = 0
    for v in body.data.vertices:
        ws = [g.weight for g in v.groups if g.weight > 1e-5]
        if not ws:
            unweighted += 1
        if len(ws) > 4:
            over4 += 1
        if ws and abs(sum(ws) - 1.0) > 0.02:
            unnorm += 1
    return {
        "pass": unweighted == 0 and over4 == 0 and unnorm == 0,
        "verts": len(body.data.vertices),
        "tris": sum(max(0, len(p.vertices) - 2) for p in body.data.polygons),
        "bones": len(bone_names),
        "unweighted": unweighted,
        "over4": over4,
        "unnormalized": unnorm,
        "orphan_groups": orphans[:8],
    }


def _sample_rest_edges(arm: bpy.types.Object, body: bpy.types.Object, max_edges: int = 1600) -> List[Tuple[int, int, float]]:
    prev_action = arm.animation_data.action if arm.animation_data else None
    prev_slot = arm.animation_data.action_slot if arm.animation_data else None
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    mw = body.matrix_world
    rest_co = [mw @ v.co for v in body.data.vertices]
    edges = []
    stride = max(1, len(body.data.edges) // max_edges)
    for idx in range(0, len(body.data.edges), stride):
        e = body.data.edges[idx]
        a, b = e.vertices[0], e.vertices[1]
        l0 = (rest_co[a] - rest_co[b]).length
        if l0 > 0.008:
            edges.append((a, b, l0))
    if arm.animation_data:
        arm.animation_data.action = prev_action
        if prev_slot is not None:
            try:
                arm.animation_data.action_slot = prev_slot
            except Exception:
                pass
    return edges


def get_rest_foot_z(arm: bpy.types.Object, foot_bones: List[str]) -> float:
    prev_action = arm.animation_data.action if arm.animation_data else None
    prev_slot = arm.animation_data.action_slot if arm.animation_data else None
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    world = arm.matrix_world
    zs = [(world @ arm.pose.bones[bn].head).z for bn in foot_bones]
    rest_z = min(zs) if zs else 0.0
    if arm.animation_data:
        arm.animation_data.action = prev_action
        if prev_slot is not None:
            try:
                arm.animation_data.action_slot = prev_slot
            except Exception:
                pass
    return rest_z


def _percentile(vals: List[float], pct: float) -> float:
    if not vals:
        return 1.0
    s = sorted(vals)
    idx = max(0, min(len(s) - 1, int(round((len(s) - 1) * pct))))
    return s[idx]


def _delta_local_quat(pb: bpy.types.PoseBone) -> Quaternion:
    if pb.rotation_mode == "QUATERNION":
        return pb.rotation_quaternion.normalized()
    if pb.rotation_mode == "AXIS_ANGLE":
        aa = pb.rotation_axis_angle
        return Quaternion(Vector(aa[1:4]), aa[0]).normalized()
    return pb.rotation_euler.to_quaternion().normalized()


def audit_loaded_scene(label: str, sample_target: int = 25, check_skin: bool = True) -> dict:
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Icosphere"]
    if arm is None or not meshes:
        return {"ok": False, "pass": False, "error": "Missing armature or mesh"}
    body = max(meshes, key=lambda o: len(o.data.vertices))
    scene = bpy.context.scene
    world = arm.matrix_world.copy()
    bmap = resolve_bone_map(arm)
    foot_bones = resolve_foot_bones(arm)
    rig_check = _audit_rig_weights(arm, body)
    rest_foot_z = get_rest_foot_z(arm, foot_bones)
    rest_edges = _sample_rest_edges(arm, body) if check_skin else []

    prev_action = arm.animation_data.action if arm.animation_data else None
    prev_slot = arm.animation_data.action_slot if arm.animation_data else None
    prev_frame = scene.frame_current
    down = Vector((0.0, 0.0, -1.0))

    clip_reports = []
    worst_twist = 0.0
    worst_raise = 0.0
    worst_p99_stretch = 1.0
    worst_p99_crush = 1.0
    worst_loop_pop = 0.0
    total_loop_hitches = 0
    total_foot_sink = 0.0
    elbow_violations = 0
    wrist_violations = 0
    twist_violations = 0
    raise_violations = 0
    loop_failures = 0

    try:
        for act in sorted(bpy.data.actions, key=lambda a: a.name):
            if act.is_empty:
                continue
            _assign_action(arm, act)
            f0 = int(round(act.frame_range[0]))
            f1 = int(round(act.frame_range[1]))
            if f1 - f0 < 2:
                continue
            is_loop = act.name in LOOP_CLIPS
            is_airborne = act.name in AIRBORNE_CLIPS

            # 4-step exponential-map loop seam check (EL4CTEO/blender-skills)
            seam_pop_deg = 0.0
            seam_pop_m = 0.0
            hitches = 0
            if is_loop and (f1 - f0) >= 4:
                p0 = _pose_matrices(arm, world, f0)
                p1 = _pose_matrices(arm, world, f1)
                n0 = _pose_matrices(arm, world, f0 + 1)
                n1 = _pose_matrices(arm, world, f1 - 1)
                m0 = _pose_matrices(arm, world, min(f1, f0 + 2))
                m1 = _pose_matrices(arm, world, max(f0, f1 - 2))
                for k in p0:
                    rd, td = _mat_diff(p0[k], p1[k])
                    seam_pop_deg = max(seam_pop_deg, rd)
                    seam_pop_m = max(seam_pop_m, td)
                    v1, v2 = _ang_vel(m1[k], n1[k]), _ang_vel(n1[k], p1[k])
                    v3, v4 = _ang_vel(p0[k], n0[k]), _ang_vel(n0[k], m0[k])
                    ab, a_seam, aa = v2 - v1, v3 - v2, v4 - v3
                    jerk = (a_seam - (ab + aa) * 0.5).length
                    kink = jerk > LIMITS["loop_pop_deg"] and jerk > max(ab.length, aa.length)
                    same_dir = v1.dot(v2) > 0 and v2.dot(v3) > 0 and v3.dot(v4) > 0
                    lo, hi = min(v2.length, v3.length), min(v1.length, v4.length)
                    dip = same_dir and (hi - lo) > LIMITS["loop_pop_deg"] and lo < 0.5 * hi
                    if kink or dip:
                        hitches += 1
                worst_loop_pop = max(worst_loop_pop, seam_pop_deg)
                total_loop_hitches += hitches
                if seam_pop_deg > LIMITS["loop_pop_deg"] or seam_pop_m > LIMITS["loop_pop_m"] or hitches > 0:
                    loop_failures += 1

            step = max(1, (f1 - f0) // max(1, sample_target - 1))
            frames = list(range(f0, f1 + 1, step))
            if frames[-1] != f1:
                frames.append(f1)

            max_twist = 0.0
            max_raise = 0.0
            min_elbow = 180.0
            max_elbow = 0.0
            max_wrist_r = 0.0
            max_wrist_l = 0.0
            max_step = 0.0
            foot_zs = []
            clip_p99_stretch = 1.0
            clip_p99_crush = 1.0
            prev_pose = None
            nan_frames = 0

            for fr in frames:
                scene.frame_set(fr)
                bpy.context.view_layer.update()
                cur_pose = {}
                for role in ("upper_l", "fore_l", "hand_l", "upper_r", "fore_r", "hand_r"):
                    bn = bmap.get(role)
                    if bn:
                        pb = arm.pose.bones[bn]
                        cur_pose[role] = (world @ pb.matrix).to_quaternion()
                        _, _, sw_deg, tw_deg = swing_twist_y(_delta_local_quat(pb))
                        if role in ("upper_l", "fore_l", "upper_r", "fore_r"):
                            max_twist = max(max_twist, tw_deg)
                        elif role == "hand_r":
                            max_wrist_r = max(max_wrist_r, sw_deg)
                        elif role == "hand_l":
                            max_wrist_l = max(max_wrist_l, sw_deg)

                if prev_pose is not None:
                    for role, q in cur_pose.items():
                        if role in prev_pose:
                            d = math.degrees(prev_pose[role].rotation_difference(q).angle)
                            max_step = max(max_step, min(d, 360.0 - d))
                prev_pose = cur_pose

                for side in ("l", "r"):
                    ub, fb, hb = bmap.get(f"upper_{side}"), bmap.get(f"fore_{side}"), bmap.get(f"hand_{side}")
                    if ub and fb:
                        p_u = world @ arm.pose.bones[ub].head
                        p_f = world @ arm.pose.bones[fb].head
                        u_dir = p_f - p_u
                        if u_dir.length > 1e-5:
                            u_dir.normalize()
                            max_raise = max(max_raise, math.degrees(u_dir.angle(down)))
                        if hb:
                            p_h = world @ arm.pose.bones[hb].head
                            f_dir = p_h - p_f
                            if u_dir.length > 1e-5 and f_dir.length > 1e-5:
                                f_dir.normalize()
                                bend = math.degrees(u_dir.angle(f_dir))
                                min_elbow = min(min_elbow, bend)
                                max_elbow = max(max_elbow, bend)

                if foot_bones:
                    fz = min((world @ arm.pose.bones[bn].head).z for bn in foot_bones)
                    foot_zs.append(fz)

                if rest_edges and (fr == frames[0] or fr == frames[-1] or fr % max(1, step * 3) == 0):
                    deps = bpy.context.evaluated_depsgraph_get()
                    ev = body.evaluated_get(deps)
                    mw_ev = ev.matrix_world
                    ev_co = ev.data.vertices
                    ratios = []
                    bad_nan = False
                    for a, b, l0 in rest_edges:
                        pa = mw_ev @ ev_co[a].co
                        pb_v = mw_ev @ ev_co[b].co
                        if math.isnan(pa.z) or math.isinf(pa.z) or math.isnan(pb_v.z) or math.isinf(pb_v.z):
                            bad_nan = True
                            break
                        ratios.append((pa - pb_v).length / l0)
                    if bad_nan:
                        nan_frames += 1
                    elif ratios:
                        p99 = _percentile(ratios, 0.99)
                        p01 = max(1e-4, _percentile(ratios, 0.01))
                        clip_p99_stretch = max(clip_p99_stretch, p99)
                        clip_p99_crush = max(clip_p99_crush, 1.0 / p01)

            foot_min_delta = (min(foot_zs) - rest_foot_z) if foot_zs else 0.0
            foot_drift = (max(foot_zs) - min(foot_zs)) if foot_zs else 0.0
            if not is_airborne and foot_min_delta < -LIMITS["foot_sink_tol_m"]:
                total_foot_sink = min(total_foot_sink, foot_min_delta)

            if max_twist > LIMITS["twist_deg"]:
                twist_violations += 1
            if max_raise > LIMITS["raise_deg"]:
                raise_violations += 1
            if min_elbow < LIMITS["elbow_min_deg"] or max_elbow > LIMITS["elbow_max_deg"]:
                elbow_violations += 1
            if max_wrist_r > LIMITS["wrist_r_deg"] or max_wrist_l > LIMITS["wrist_l_deg"]:
                wrist_violations += 1

            worst_twist = max(worst_twist, max_twist)
            worst_raise = max(worst_raise, max_raise)
            worst_p99_stretch = max(worst_p99_stretch, clip_p99_stretch)
            worst_p99_crush = max(worst_p99_crush, clip_p99_crush)

            clip_reports.append({
                "clip": act.name,
                "frames": [f0, f1],
                "is_loop": is_loop,
                "seam_pop_deg": round(seam_pop_deg, 2),
                "seam_pop_m": round(seam_pop_m, 4),
                "seam_hitches": hitches,
                "max_twist_deg": round(max_twist, 1),
                "max_raise_deg": round(max_raise, 1),
                "elbow_deg": [round(min_elbow, 1), round(max_elbow, 1)],
                "wrist_deg": [round(max_wrist_r, 1), round(max_wrist_l, 1)],
                "max_step_deg": round(max_step, 1),
                "foot_min_delta_m": round(foot_min_delta, 4),
                "foot_z_drift_m": round(foot_drift, 4),
                "p99_stretch": round(clip_p99_stretch, 2),
                "p99_crush": round(clip_p99_crush, 2),
                "nan_frames": nan_frames,
            })
    finally:
        if arm.animation_data:
            arm.animation_data.action = prev_action
            if prev_slot is not None:
                try:
                    arm.animation_data.action_slot = prev_slot
                except Exception:
                    pass
        scene.frame_set(prev_frame)
        bpy.context.view_layer.update()

    passed = (
        rig_check["pass"]
        and loop_failures == 0
        and twist_violations == 0
        and raise_violations == 0
        and elbow_violations == 0
        and worst_p99_stretch <= LIMITS["p99_stretch"]
        and worst_p99_crush <= LIMITS["p99_crush"]
        and all(c["nan_frames"] == 0 for c in clip_reports)
    )
    return {
        "ok": True,
        "pass": passed,
        "label": label,
        "rig_check": rig_check,
        "rest_foot_z": round(rest_foot_z, 4),
        "summary": {
            "clips": len(clip_reports),
            "loop_failures": loop_failures,
            "worst_loop_pop_deg": round(worst_loop_pop, 2),
            "total_loop_hitches": total_loop_hitches,
            "twist_violations": twist_violations,
            "worst_twist_deg": round(worst_twist, 1),
            "raise_violations": raise_violations,
            "worst_raise_deg": round(worst_raise, 1),
            "elbow_violations": elbow_violations,
            "wrist_violations": wrist_violations,
            "worst_foot_sink_m": round(total_foot_sink, 4),
            "worst_p99_stretch": round(worst_p99_stretch, 2),
            "worst_p99_crush": round(worst_p99_crush, 2),
        },
        "clips": clip_reports,
    }


def audit_glb(glb_path: str, sample_target: int = 25, check_skin: bool = True) -> dict:
    import_glb_mcp_safe(glb_path)
    report = audit_loaded_scene(os.path.basename(glb_path), sample_target=sample_target, check_skin=check_skin)
    report["size_bytes"] = os.path.getsize(glb_path)
    return report


def _cli() -> int:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if not argv:
        print(json.dumps({"ok": False, "pass": False, "error": "Pass GLB path after --"}))
        return 1
    out = audit_glb(argv[0])
    print("SOULSLIKE_QA:" + json.dumps(out, ensure_ascii=False))
    return 0 if out.get("pass") else 3


if __name__ == "__main__":
    raise SystemExit(_cli())
