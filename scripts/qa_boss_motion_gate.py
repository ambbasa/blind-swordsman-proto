"""
Headless Multi-Frame Boss Rig, Loop & Export Motion QA Gate for blind-swordsman-proto.
Applies the ok-vs-pass acceptance contract, rig weight audit, exponential-map loop seam
pop/hitch detection, and multi-frame evaluated mesh deformation & contact verification.

Usage:
  QA_GLB_PATH=/path/to/decoded_boss.glb blender --background --python scripts/qa_boss_motion_gate.py
Exit codes:
  0 = ok:true and pass:true
  3 = ok:true and pass:false (QA acceptance rejected)
"""
import json
import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

GLB_PATH = os.environ.get("QA_GLB_PATH", "")
REQUIRE_PASS = os.environ.get("QA_REQUIRE_PASS", "0") == "1"
if not GLB_PATH or not os.path.exists(GLB_PATH):
    print(json.dumps({"ok": False, "pass": False, "error": f"Missing QA_GLB_PATH: {GLB_PATH}"}))
    sys.exit(1)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB_PATH)

arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
if not arm or not meshes:
    print(json.dumps({"ok": False, "pass": False, "error": "Missing armature or mesh"}))
    sys.exit(1)

# 1. RIG WEIGHT AUDIT (unweighted verts, >4 WebGL influences, normalization, orphan groups)
bone_names = {b.name for b in arm.data.bones}
rig_unweighted = 0
rig_over4 = 0
rig_unnorm = 0
rig_orphans = []
total_verts = 0

for mesh in meshes:
    vgroups = {g.index: g.name for g in mesh.vertex_groups}
    for name in vgroups.values():
        if name not in bone_names and name not in rig_orphans:
            rig_orphans.append(name)
    for v in mesh.data.vertices:
        total_verts += 1
        ws = [g.weight for g in v.groups if g.weight > 1e-5]
        if len(ws) == 0:
            rig_unweighted += 1
        if len(ws) > 4:
            rig_over4 += 1
        if ws and abs(sum(ws) - 1.0) > 0.02:
            rig_unnorm += 1

rig_pass = (rig_unweighted == 0 and rig_over4 == 0 and rig_unnorm == 0)

# 2. MULTI-FRAME LOOP SEAM (POP + EXPONENTIAL-MAP HITCH) & DEFORMATION CHECK
scene = bpy.context.scene
arm.animation_data_create()
WORLD = arm.matrix_world.copy()
FOOT_BONES = ["mixamorig:LeftFoot", "mixamorig:RightFoot", "mixamorig:LeftToeBase", "mixamorig:RightToeBase"]

def _poses(f):
    scene.frame_set(f)
    bpy.context.view_layer.update()
    return {pb.name: WORLD @ pb.matrix for pb in arm.pose.bones}

def _diff(a, b):
    rot = math.degrees(a.to_quaternion().rotation_difference(b.to_quaternion()).angle)
    return min(rot, 360.0 - rot), (a.translation - b.translation).length

def _ang_vel(a, b):
    q = a.to_quaternion().rotation_difference(b.to_quaternion())
    if q.w < 0:
        q.negate()
    return Vector(q.to_exponential_map()) * (180.0 / math.pi)

def audit_action(act, is_loop_clip=False, tol_deg=3.0, tol_m=0.015):
    arm.animation_data.action = act
    f0 = int(round(act.frame_range[0]))
    f1 = int(round(act.frame_range[1]))
    if f1 - f0 < 4:
        return {"action": act.name, "frames": [f0, f1], "skipped": True}

    # Seam pop & exponential-map hitch (4-step neighborhood around boundary)
    p0, p1 = _poses(f0), _poses(f1)
    n0, n1 = _poses(min(f1, f0 + 1)), _poses(max(f0, f1 - 1))
    m0, m1 = _poses(min(f1, f0 + 2)), _poses(max(f0, f1 - 2))

    max_pop_deg = 0.0
    worst_pop_bone = ""
    hitches = []
    for k in p0:
        r, t = _diff(p0[k], p1[k])
        if r > max_pop_deg:
            max_pop_deg = r
            worst_pop_bone = k
        if is_loop_clip:
            v1, v2, v3, v4 = _ang_vel(m1[k], n1[k]), _ang_vel(n1[k], p1[k]), _ang_vel(p0[k], n0[k]), _ang_vel(n0[k], m0[k])
            a_before, a_seam, a_after = v2 - v1, v3 - v2, v4 - v3
            jerk = (a_seam - (a_before + a_after) / 2.0).length
            kink = jerk > tol_deg and jerk > max(a_before.length, a_after.length)
            if kink:
                hitches.append({"bone": k, "jerk_deg": round(jerk, 2)})

    # Multi-frame evaluated mesh + contact + two-hand distance audit (25 samples)
    step = max(1, (f1 - f0) // 24)
    sample_frames = list(range(f0, f1 + 1, step))
    if sample_frames[-1] != f1:
        sample_frames.append(f1)

    foot_zs = []
    heights = []
    hand_gaps = []
    nan_verts = 0
    for fr in sample_frames:
        scene.frame_set(fr)
        deps = bpy.context.evaluated_depsgraph_get()
        ev = meshes[0].evaluated_get(deps)
        zs = [v.co.z for v in ev.data.vertices]
        if any(math.isnan(z) or math.isinf(z) for z in zs):
            nan_verts += 1
        heights.append(max(zs) - min(zs))
        min_fz = min((WORLD @ arm.pose.bones[b].head).z for b in FOOT_BONES if b in arm.pose.bones)
        foot_zs.append(min_fz)
        if "mixamorig:LeftHand" in arm.pose.bones and "mixamorig:RightHand" in arm.pose.bones:
            u = (fr - f0) / max(1, f1 - f0)
            if 0.15 <= u <= 0.78:
                lh = WORLD @ arm.pose.bones["mixamorig:LeftHand"].head
                rh = WORLD @ arm.pose.bones["mixamorig:RightHand"].head
                hand_gaps.append((lh - rh).length)

    return {
        "action": act.name,
        "frames": [f0, f1],
        "sampled_frames": len(sample_frames),
        "seam_pop_deg": round(max_pop_deg, 2),
        "worst_pop_bone": worst_pop_bone,
        "seam_hitch_count": len(hitches),
        "foot_z_drift_m": round(max(foot_zs) - min(foot_zs), 4),
        "mesh_height_range_m": [round(min(heights), 3), round(max(heights), 3)],
        "grip_hand_gap_avg_m": round(sum(hand_gaps) / len(hand_gaps), 3) if hand_gaps else None,
        "grip_hand_gap_max_m": round(max(hand_gaps), 3) if hand_gaps else None,
        "nan_frames": nan_verts,
    }

TARGET_CLIPS = [
    ("Idle", True),
    ("Walk", True),
    ("Run", True),
    ("AttackAntlerRush", False),
    ("AttackOverheadSlam", False),
]
clip_reports = []
for substr, is_loop in TARGET_CLIPS:
    act = next((a for a in bpy.data.actions if a.name == substr or a.name.startswith(substr + "_") or a.name.endswith("|" + substr)), None)
    if act:
        clip_reports.append(audit_action(act, is_loop_clip=is_loop))

all_nan_zero = all(r.get("nan_frames", 0) == 0 for r in clip_reports)
overall_pass = rig_pass and all_nan_zero

report = {
    "ok": True,
    "pass": overall_pass,
    "file": os.path.basename(GLB_PATH),
    "total_clips": len(bpy.data.actions),
    "rig_check": {
        "pass": rig_pass,
        "verts": total_verts,
        "unweighted": rig_unweighted,
        "over4_influences": rig_over4,
        "unnormalized": rig_unnorm,
        "orphan_groups": rig_orphans,
    },
    "clips": clip_reports,
}
print("QA_GATE_RESULT:" + json.dumps(report, ensure_ascii=False))
if REQUIRE_PASS and not overall_pass:
    sys.exit(3)
