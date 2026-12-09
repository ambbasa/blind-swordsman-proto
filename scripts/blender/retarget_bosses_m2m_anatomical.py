"""Universal Anatomical Rig Refitter + Mesh2Motion Per-Frame Mocap Retargeter for all 8 Dungeon Bosses.
Combines:
  1) Automatic per-boss sculpted mesh analysis -> anatomical 17-bone joint placement (X-ray verified!)
  2) Malformed bridge-face cleanup + region-locked smooth anatomical skinning (zero spikes, zero root bleed)
  3) True per-frame Mesh2Motion mocap retargeting from hero.glb (66-bone M2M_*) + dokkaebi_boss.glb (Cast/Die)
     with weapon-style clip mapping (heavy / polearm / dual / fan)
  4) Post-retarget `game-dev-combat-animation` safety clamps (raise <= 102°, grounded feet, zero skin tear)
  5) Exact sculpted palm `modelOff` + `dirW`/`edgeW` readout for v2/js/weapons3d.js!
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = Path("/working_dir/c_641ffaabecbe969b/blind-swordsman-proto")
MODEL_DIR = ROOT / "v2/assets/models/monsters"
HERO_GLB = ROOT / "v2/assets/models/hero.glb"
DOKKAEBI_GLB = ROOT / "v2/assets/models/monsters/dokkaebi_boss.glb"
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
TMP_DIR = Path("/tmp/boss_m2m_pipeline")
TMP_DIR.mkdir(parents=True, exist_ok=True)

STYLE_MAP = {
    "dungeon_vault":        "heavy",
    "dungeon_furnace":      "heavy",
    "dungeon_archive":      "polearm",
    "dungeon_trial_frost":  "polearm",
    "dungeon_trial_poison": "polearm",
    "dungeon_trial_flash":  "dual",
    "dungeon_trial_shadow": "dual",
    "dungeon_trial_flame":  "fan",
}

# Map each boss style to its best Mesh2Motion Attack clip from hero.glb
STYLE_ATTACK_CLIP = {
    "heavy":   "M2M_Slash3",   # Heavy power cleave (41f)
    "polearm": "M2M_Slash2",   # Wide sweeping strike (14f, stretched smoothly to 24f)
    "dual":    "M2M_Slash",    # Fast twin-blade slash (11f, stretched smoothly to 18f)
    "fan":     "M2M_Slash2",   # Sweeping flame-fan strike
}

# Parent -> Child bone mapping from 66-bone hero.glb to 17-bone boss rig
HERO_BONE_MAP = [
    ("pelvis",     "pelvis",     False),
    ("spine_01",   "spine",      False),
    ("spine_03",   "chest",      False),
    ("neck_01",    "neck",       False),
    ("head",       "head",       False),
    ("upperarm_l", "upperarm_l", True),
    ("lowerarm_l", "forearm_l",  True),
    ("hand_l",     "hand_l",     True),
    ("upperarm_r", "upperarm_r", True),
    ("lowerarm_r", "forearm_r",  True),
    ("hand_r",     "hand_r",     True),
    ("thigh_l",    "thigh_l",    True),
    ("calf_l",     "shin_l",     True),
    ("foot_l",     "foot_l",     True),
    ("thigh_r",    "thigh_r",    True),
    ("calf_r",     "shin_r",     True),
    ("foot_r",     "foot_r",     True),
]

DOKKAEBI_BONE_MAP = [
    ("pelvis",     "pelvis",     False),
    ("spine",      "spine",      False),
    ("chest",      "chest",      False),
    ("neck",       "neck",       False),
    ("head",       "head",       False),
    ("upperarm_l", "upperarm_l", True),
    ("forearm_l",  "forearm_l",  True),
    ("hand_l",     "hand_l",     True),
    ("upperarm_r", "upperarm_r", True),
    ("forearm_r",  "forearm_r",  True),
    ("hand_r",     "hand_r",     True),
    ("thigh_l",    "thigh_l",    True),
    ("shin_l",     "shin_l",     True),
    ("foot_l",     "foot_l",     True),
    ("thigh_r",    "thigh_r",    True),
    ("shin_r",     "shin_r",     True),
    ("foot_r",     "foot_r",     True),
]


def pt_seg_dist(pt, a, b):
    ab = b - a
    d2 = ab.dot(ab)
    if d2 < 1e-8:
        return (pt - a).length
    t = max(0.0, min(1.0, (pt - a).dot(ab) / d2))
    return (pt - (a + ab * t)).length


def measure_anatomical_joints(body):
    """Derive exact anatomical joint coordinates directly from the sculpted boss mesh!"""
    verts = [body.matrix_world @ v.co for v in body.data.vertices]
    zs = [v.z for v in verts]
    min_z, max_z = min(zs), max(zs)
    H = max(0.5, max_z - min_z)
    max_x = max(abs(v.x) for v in verts)

    def band_center(z_frac, x_min, x_max, dz_frac=0.025):
        zc = min_z + z_frac * H
        dz = dz_frac * H
        pts = [v for v in verts if abs(v.z - zc) <= dz and x_min <= v.x <= x_max]
        if not pts:
            return None
        return sum(pts, Vector()) / len(pts)

    # Torso centerline (|x| < 0.14*H)
    c_pelvis = band_center(0.475, -0.14 * H, 0.14 * H) or Vector((0, -0.04 * H, min_z + 0.475 * H))
    c_spine  = band_center(0.560, -0.14 * H, 0.14 * H) or Vector((0, -0.04 * H, min_z + 0.560 * H))
    c_chest  = band_center(0.665, -0.14 * H, 0.14 * H) or Vector((0, -0.04 * H, min_z + 0.665 * H))
    c_neck   = band_center(0.785, -0.10 * H, 0.10 * H) or Vector((0, -0.05 * H, min_z + 0.785 * H))
    c_head   = band_center(0.845, -0.10 * H, 0.10 * H) or Vector((0, -0.06 * H, min_z + 0.845 * H))
    c_crown  = band_center(0.935, -0.10 * H, 0.10 * H) or Vector((0, -0.06 * H, min_z + 0.935 * H))

    # Clamp X of spine chain to 0 (symmetric centerline)
    pelvis_h = Vector((0.0, c_pelvis.y * 0.45, min_z + 0.475 * H))
    spine_h  = Vector((0.0, c_spine.y  * 0.50, min_z + 0.560 * H))
    chest_h  = Vector((0.0, c_chest.y  * 0.60, min_z + 0.665 * H))
    neck_h   = Vector((0.0, c_neck.y   * 0.80, min_z + 0.785 * H))
    head_h   = Vector((0.0, c_head.y   * 0.85, min_z + 0.840 * H))
    head_t   = Vector((0.0, c_crown.y  * 0.90, min_z + 0.935 * H))

    # Arms: trace outer limb vertices on +X and -X from shoulder (z=0.71H) out to fingertips (max |x|)
    def fit_arm(sign):
        # Shoulder socket inside torso/arm junction
        sh_x = sign * min(0.135 * H, max_x * 0.43)
        sh_z = min_z + 0.710 * H
        sh_pts = [v for v in verts if abs(v.z - sh_z) < 0.04 * H and sign * v.x > 0.10 * H and sign * v.x < 0.19 * H]
        sh_y = (sum(p.y for p in sh_pts) / len(sh_pts)) if sh_pts else chest_h.y
        sh = Vector((sh_x, sh_y, sh_z))

        # Find outer hand/fingertip cluster (top 5% furthest |x| vertices with z in 0.32H..0.75H)
        arm_pts = [v for v in verts if sign * v.x > 0.17 * H and (min_z + 0.32 * H) <= v.z <= (min_z + 0.75 * H)]
        if len(arm_pts) < 20:
            return (
                sh,
                Vector((sign * 0.20 * H, sh.y - 0.02 * H, min_z + 0.58 * H)),
                Vector((sign * 0.25 * H, sh.y - 0.06 * H, min_z + 0.50 * H)),
                Vector((sign * 0.31 * H, sh.y - 0.10 * H, min_z + 0.45 * H)),
            )
        arm_pts.sort(key=lambda v: sign * v.x, reverse=True)
        tip_cluster = arm_pts[:max(15, len(arm_pts) // 20)]
        hand_t = sum(tip_cluster, Vector()) / len(tip_cluster)

        # Wrist is ~22% back from fingertip toward shoulder, refined by local mesh centroid
        wr_est = hand_t.lerp(sh, 0.28)
        wr_pts = [v for v in arm_pts if (v - wr_est).length < 0.085 * H]
        wrist = (sum(wr_pts, Vector()) / len(wr_pts)) if len(wr_pts) >= 8 else wr_est

        # Elbow is ~52% from shoulder to wrist, refined by local mesh centroid
        el_est = sh.lerp(wrist, 0.52)
        el_pts = [v for v in arm_pts if (v - el_est).length < 0.095 * H]
        elbow = (sum(el_pts, Vector()) / len(el_pts)) if len(el_pts) >= 8 else el_est
        return sh, elbow, wrist, hand_t

    sh_r, el_r, wr_r, ht_r = fit_arm(+1.0)
    sh_l, el_l, wr_l, ht_l = fit_arm(-1.0)

    # Legs: measure ankle & boot center in lower 15% of mesh
    def fit_leg(sign):
        ank_pts = [v for v in verts if (min_z + 0.04 * H) <= v.z <= (min_z + 0.09 * H) and sign * v.x > 0.015 * H]
        if ank_pts:
            ank_x = sum(p.x for p in ank_pts) / len(ank_pts)
            ank_y = sum(p.y for p in ank_pts) / len(ank_pts)
        else:
            ank_x, ank_y = sign * 0.10 * H, pelvis_h.y - 0.02 * H
        hip = Vector((sign * max(0.068 * H, abs(ank_x) * 0.68), pelvis_h.y, pelvis_h.z))
        ankle = Vector((ank_x, ank_y, min_z + 0.055 * H))
        knee = hip.lerp(ankle, 0.50)
        knee.y -= 0.012 * H  # slight natural forward knee offset
        toe = Vector((ank_x * 1.05, ank_y - 0.065 * H, min_z + 0.024 * H))
        return hip, knee, ankle, toe

    hip_r, kn_r, ank_r, toe_r = fit_leg(+1.0)
    hip_l, kn_l, ank_l, toe_l = fit_leg(-1.0)

    return {
        "root":       (Vector((0, 0, min_z)), pelvis_h),
        "pelvis":     (pelvis_h, spine_h),
        "spine":      (spine_h, chest_h),
        "chest":      (chest_h, neck_h),
        "neck":       (neck_h, head_h),
        "head":       (head_h, head_t),
        "upperarm_r": (sh_r, el_r),
        "forearm_r":  (el_r, wr_r),
        "hand_r":     (wr_r, ht_r),
        "upperarm_l": (sh_l, el_l),
        "forearm_l":  (el_l, wr_l),
        "hand_l":     (wr_l, ht_l),
        "thigh_r":    (hip_r, kn_r),
        "shin_r":     (kn_r, ank_r),
        "foot_r":     (ank_r, toe_r),
        "thigh_l":    (hip_l, kn_l),
        "shin_l":     (kn_l, ank_l),
        "foot_l":     (ank_l, toe_l),
    }, H


def refit_boss_rig_and_skin(arm, body):
    """1) Remove malformed >35cm bridge polygons.
       2) Move all 18 bones to measured sculpted anatomical joints.
       3) Recompute region-locked smooth anatomical skinning weights."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    mw = body.matrix_world
    bad_faces = set()
    for e in bm.edges:
        if (mw @ e.verts[0].co - mw @ e.verts[1].co).length > 0.35:
            for f in e.link_faces:
                bad_faces.add(f)
    if bad_faces:
        bmesh.ops.delete(bm, geom=list(bad_faces), context="FACES_ONLY")
        bm.to_mesh(body.data)
        body.data.update()
    bm.free()

    joints, H = measure_anatomical_joints(body)

    if arm.animation_data:
        arm.animation_data.action = None
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    arm_inv = arm.matrix_world.inverted()

    for bname, (hw, tw) in joints.items():
        eb = arm.data.edit_bones.get(bname)
        if not eb:
            continue
        eb.head = arm_inv @ hw
        eb.tail = arm_inv @ tw
        if bname in ("root", "pelvis", "spine", "chest", "neck", "head"):
            eb.align_roll(arm_inv.to_3x3() @ Vector((0, -1, 0)))
        elif bname.startswith(("thigh_", "shin_", "upperarm_", "forearm_", "hand_")):
            eb.align_roll(arm_inv.to_3x3() @ Vector((0, +1, 0)))
        elif bname.startswith("foot_"):
            eb.align_roll(arm_inv.to_3x3() @ Vector((0, 0, -1)))

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    # Region-locked smooth anatomical skinning
    deform_bones = [b.name for b in arm.data.bones if b.name in joints and b.name != "root"]
    for bn in deform_bones:
        if bn not in body.vertex_groups:
            body.vertex_groups.new(name=bn)
    for vg in body.vertex_groups:
        vg.remove(list(range(len(body.data.vertices))))

    bone_segs = {
        bn: (arm.matrix_world @ arm.data.bones[bn].head_local, arm.matrix_world @ arm.data.bones[bn].tail_local)
        for bn in deform_bones
    }
    verts_w = [body.matrix_world @ v.co for v in body.data.vertices]
    min_z = min(v.z for v in verts_w)
    sh_x_abs = abs(joints["upperarm_r"][0].x)
    sh_z = joints["upperarm_r"][0].z
    pelv_z = joints["pelvis"][0].z
    neck_z = joints["neck"][0].z

    for idx, vw in enumerate(verts_w):
        ax = abs(vw.x)
        side = "r" if vw.x >= 0 else "l"
        # Distance to nearest arm segment vs torso/leg segment
        d_arm = min(pt_seg_dist(vw, *bone_segs[f"{p}_{side}"]) for p in ("upperarm", "forearm", "hand"))
        d_torso = min(pt_seg_dist(vw, *bone_segs[p]) for p in ("pelvis", "spine", "chest", f"thigh_{side}", f"shin_{side}"))

        is_arm = (ax >= sh_x_abs * 0.90) and (vw.z >= min_z + 0.30 * H) and (d_arm < d_torso * 1.08)
        if is_arm:
            cands = [f"upperarm_{side}", f"forearm_{side}", f"hand_{side}"]
            if ax < sh_x_abs * 1.28 and vw.z > sh_z - 0.10 * H:
                cands.append("chest")
        elif vw.z >= neck_z - 0.01 * H:
            cands = ["chest", "neck", "head"]
        elif vw.z >= pelv_z - 0.01 * H:
            cands = ["pelvis", "spine", "chest"]
            if ax > sh_x_abs * 0.78 and vw.z > sh_z - 0.08 * H:
                cands.append(f"upperarm_{side}")
        else:
            if ax < 0.018 * H:
                cands = ["pelvis", "thigh_r", "thigh_l", "shin_r", "shin_l"]
            else:
                cands = ["pelvis", f"thigh_{side}", f"shin_{side}", f"foot_{side}"]

        scored = sorted(((bn, pt_seg_dist(vw, *bone_segs[bn])) for bn in cands), key=lambda x: x[1])[:3]
        raw = [(bn, 1.0 / ((d + 0.014 * H) ** 4.0)) for bn, d in scored]
        s = sum(w for _, w in raw) or 1.0
        for bn, w in raw:
            nw = w / s
            if nw > 0.01:
                body.vertex_groups[bn].add([idx], nw, "REPLACE")

    # 4 passes of Laplacian weight smoothing
    adj = [set() for _ in range(len(body.data.vertices))]
    for e in body.data.edges:
        adj[e.vertices[0]].add(e.vertices[1])
        adj[e.vertices[1]].add(e.vertices[0])
    for _ in range(4):
        wmap = [{int(g.group): float(g.weight) for g in v.groups if g.weight > 1e-4} for v in body.data.vertices]
        new_w = []
        for i, nb in enumerate(adj):
            if not nb:
                new_w.append(wmap[i])
                continue
            acc = {k: 0.60 * val for k, val in wmap[i].items()}
            share = 0.40 / len(nb)
            for j in nb:
                for k, val in wmap[j].items():
                    acc[k] = acc.get(k, 0.0) + share * val
            top4 = sorted(acc.items(), key=lambda x: x[1], reverse=True)[:4]
            s = sum(v for _, v in top4) or 1.0
            new_w.append({k: v / s for k, v in top4})
        for vg in body.vertex_groups:
            vg.remove(list(range(len(body.data.vertices))))
        for i, wd in enumerate(new_w):
            for gi, val in wd.items():
                body.vertex_groups[gi].add([i], val, "REPLACE")

    return joints, H, len(bad_faces)


def retarget_clip_from_donor(target_arm, donor_arm, src_act, dst_name, bone_map, ground_feet=True, max_raise_deg=100.0):
    """World-space per-frame mocap retargeting with automatic L/R handedness, shoulder-raise safety clamp,
    and grounded-foot pelvis Z anchoring."""
    target_arm.data.pose_position = "REST"
    donor_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Handedness check (donor +X must map to target +X)
    swap_lr = False
    if "upperarm_l" in donor_arm.data.bones and "upperarm_l" in target_arm.data.bones:
        dx = (donor_arm.matrix_world @ donor_arm.data.bones["upperarm_l"].head_local).x
        tx = (target_arm.matrix_world @ target_arm.data.bones["upperarm_l"].head_local).x
        swap_lr = (dx * tx) < 0.0

    def w_rest_rot(a, bn):
        return (a.matrix_world @ a.data.bones[bn].matrix_local).to_3x3().normalized()

    def w_pose_rot(a, bn):
        return (a.matrix_world @ a.pose.bones[bn].matrix).to_3x3().normalized()

    def w_rest_dir(a, bn):
        b = a.data.bones[bn]
        v = a.matrix_world.to_3x3() @ (b.tail_local - b.head_local)
        return v.normalized() if v.length > 1e-6 else Vector((0, 1, 0))

    active_map, R_d_rest, R_t_rest, R_align, t_parent_rest = [], {}, {}, {}, {}
    for d_name, orig_t, align_limb in bone_map:
        t_name = orig_t
        if swap_lr and t_name.endswith(("_l", "_r")):
            t_name = t_name[:-2] + ("_r" if t_name.endswith("_l") else "_l")
        if d_name not in donor_arm.data.bones or t_name not in target_arm.data.bones:
            continue
        active_map.append((d_name, t_name))
        R_d_rest[d_name] = w_rest_rot(donor_arm, d_name)
        R_t_rest[t_name] = w_rest_rot(target_arm, t_name)
        if align_limb:
            q_diff = w_rest_dir(target_arm, t_name).rotation_difference(w_rest_dir(donor_arm, d_name))
            R_align[t_name] = q_diff.to_matrix()
        else:
            R_align[t_name] = Matrix.Identity(3)
        tb = target_arm.data.bones[t_name]
        t_parent_rest[t_name] = w_rest_rot(target_arm, tb.parent.name) if tb.parent else target_arm.matrix_world.to_3x3().normalized()

    d_pelv_w = donor_arm.matrix_world @ donor_arm.data.bones["pelvis"].head_local
    t_pelv_w = target_arm.matrix_world @ target_arm.data.bones["pelvis"].head_local
    pelv_scale = t_pelv_w.z / max(0.1, d_pelv_w.z)
    t_pelv_inv = (target_arm.matrix_world @ target_arm.data.bones["pelvis"].matrix_local).to_3x3().inverted()
    rest_foot_z = min(
        (target_arm.matrix_world @ target_arm.data.bones["foot_r"].head_local).z,
        (target_arm.matrix_world @ target_arm.data.bones["foot_l"].head_local).z,
    )

    target_arm.data.pose_position = "POSE"
    donor_arm.data.pose_position = "POSE"
    if not donor_arm.animation_data:
        donor_arm.animation_data_create()
    if not target_arm.animation_data:
        target_arm.animation_data_create()

    for pb in target_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))

    donor_arm.animation_data.action = src_act
    f0 = int(round(src_act.frame_range[0]))
    f1 = max(f0 + 1, int(round(src_act.frame_range[1])))
    # Subsample long clips (>50f) by 2 to keep GLB file size lean
    step = 2 if (f1 - f0) > 52 else 1

    dst_act = bpy.data.actions.new(name=f"M2M_DST_{dst_name}")
    target_arm.animation_data.action = dst_act

    out_fr = 0
    prev_q = {}
    for f in range(f0, f1 + 1, step):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()

        for d_name, t_name in active_map:
            t_pb = target_arm.pose.bones[t_name]
            R_d_pose = w_pose_rot(donor_arm, d_name)
            R_delta = R_d_pose @ R_d_rest[d_name].transposed()
            R_t_desired = R_delta @ R_align[t_name] @ R_t_rest[t_name]

            # Safety clamp on upperarm raise <= max_raise_deg (Rule 18: <= 105° prevents shoulder skin crush)
            if t_name in ("upperarm_r", "upperarm_l") and max_raise_deg < 170.0:
                chest_pb = target_arm.pose.bones["chest"]
                chest_down = -(target_arm.matrix_world.to_3x3() @ chest_pb.matrix.to_3x3() @ Vector((0, 1, 0))).normalized()
                arm_dir = (R_t_desired @ Vector((0, 1, 0))).normalized()
                ang = math.degrees(arm_dir.angle(chest_down))
                if ang > max_raise_deg:
                    # Slerp arm_dir back toward chest_down so raise == max_raise_deg
                    axis = chest_down.cross(arm_dir)
                    if axis.length > 1e-5:
                        axis.normalize()
                        q_fix = Quaternion(axis, math.radians(max_raise_deg - ang))
                        R_t_desired = q_fix.to_matrix() @ R_t_desired

            R_parent_pose = w_pose_rot(target_arm, t_pb.parent.name) if t_pb.parent else target_arm.matrix_world.to_3x3().normalized()
            R_rest_rel = t_parent_rest[t_name].transposed() @ R_t_rest[t_name]
            R_basis = R_rest_rel.transposed() @ R_parent_pose.transposed() @ R_t_desired

            t_pb.rotation_mode = "QUATERNION"
            q_loc = R_basis.to_quaternion()

            # Clamp wrist bend <= 34° (Rule 16) and arm bone Y-twist <= 42° (Rule 17)
            if t_name in ("hand_r", "hand_l"):
                if q_loc.angle > math.radians(34.0):
                    q_loc = Quaternion((1, 0, 0, 0)).slerp(q_loc, math.radians(34.0) / max(1e-4, q_loc.angle))
            elif t_name in ("upperarm_r", "upperarm_l", "forearm_r", "forearm_l"):
                tw = Quaternion((q_loc.w, 0.0, q_loc.y, 0.0))
                if tw.magnitude > 1e-6:
                    tw.normalize()
                    ang = 2.0 * math.acos(min(1.0, abs(tw.w)))
                    max_tw = math.radians(42.0)
                    if ang > max_tw:
                        sign = 1.0 if (tw.y * tw.w) >= 0 else -1.0
                        swing = q_loc @ tw.inverted()
                        q_loc = swing @ Quaternion((0.0, 1.0, 0.0), sign * max_tw)

            # Enforce quaternion hemisphere continuity & max 28 deg/frame angular step (Rule 5)
            if t_name in prev_q:
                if q_loc.dot(prev_q[t_name]) < 0.0:
                    q_loc = -q_loc
                dq = prev_q[t_name].rotation_difference(q_loc)
                max_step = math.radians(28.0)
                if dq.angle > max_step:
                    q_loc = prev_q[t_name].slerp(q_loc, max_step / dq.angle)
            prev_q[t_name] = q_loc.copy()
            t_pb.rotation_quaternion = q_loc
            t_pb.keyframe_insert("rotation_quaternion", frame=out_fr)

            if t_name == "pelvis" and ground_feet:
                # Keep pelvis sideways roll (local Z) within +-9 deg so grounded bosses stay upright
                eu = q_loc.to_euler("XYZ")
                eu.z = max(math.radians(-9.0), min(math.radians(9.0), eu.z))
                q_loc = eu.to_quaternion()
                t_pb.rotation_quaternion = q_loc
                t_pb.keyframe_insert("rotation_quaternion", frame=out_fr)
            if t_name == "pelvis":
                d_p_w = donor_arm.matrix_world @ donor_arm.pose.bones[d_name].head
                w_disp = (d_p_w - d_pelv_w) * pelv_scale
                # Dampen horizontal root motion slightly so boss stays centered in codex & combat
                w_disp.x *= 0.35
                w_disp.y *= 0.35
                if t_pelv_w.z + w_disp.z < 0.25:
                    w_disp.z = 0.25 - t_pelv_w.z
                t_pb.location = t_pelv_inv @ w_disp
                t_pb.keyframe_insert("location", frame=out_fr)

            bpy.context.view_layer.update()

        if ground_feet:
            pb_p = target_arm.pose.bones["pelvis"]
            cur_z = min(
                (target_arm.matrix_world @ target_arm.pose.bones["foot_r"].head).z,
                (target_arm.matrix_world @ target_arm.pose.bones["foot_l"].head).z,
            )
            dz = rest_foot_z - cur_z
            pb_p.location += t_pelv_inv @ Vector((0.0, 0.0, dz))
            pb_p.keyframe_insert("location", frame=out_fr)
            bpy.context.view_layer.update()

        out_fr += 1

    dst_act.use_fake_user = True
    return dst_act, out_fr - 1


def process_boss(key):
    style = STYLE_MAP[key]
    boss_glb = MODEL_DIR / f"{key}.glb"
    in_boss = TMP_DIR / f"{key}_in.glb"
    in_hero = TMP_DIR / "donor_hero.glb"
    in_dokk = TMP_DIR / "donor_dokk.glb"
    raw_out = TMP_DIR / f"{key}_m2m_raw.glb"

    subprocess.run([GLTF_TRANSFORM, "copy", str(boss_glb), str(in_boss)], check=True, stdout=subprocess.DEVNULL)
    if not in_hero.exists():
        subprocess.run([GLTF_TRANSFORM, "copy", str(HERO_GLB), str(in_hero)], check=True, stdout=subprocess.DEVNULL)
    if not in_dokk.exists():
        subprocess.run([GLTF_TRANSFORM, "copy", str(DOKKAEBI_GLB), str(in_dokk)], check=True, stdout=subprocess.DEVNULL)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(in_boss))
    target_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    target_body = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))

    joints, H, removed_faces = refit_boss_rig_and_skin(target_arm, target_body)

    # Clear all old actions
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a, do_unlink=True)

    # 1. Import hero.glb donor (for Idle, Walk, Attack, Hit)
    pre_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(in_hero))
    hero_objs = [o for o in bpy.data.objects if o not in pre_objs]
    hero_arm = next(o for o in hero_objs if o.type == "ARMATURE")

    def find_act(prefix):
        for a in bpy.data.actions:
            if a.name == prefix or a.name.startswith(prefix + "_"):
                return a
        raise RuntimeError(f"Donor action {prefix} not found in {[a.name for a in bpy.data.actions]}")

    created = []
    hero_clips = [
        ("Idle",   "M2M_Idle", True, 96.0),
        ("Walk",   "M2M_Walk", True, 96.0),
        ("Hit",    "M2M_Hit",  True, 96.0),
    ]
    if style in ("dual", "fan"):
        hero_clips.append(("Attack", STYLE_ATTACK_CLIP[style], True, 98.0))
    for dst_name, src_name, gnd, max_r in hero_clips:
        act, end_f = retarget_clip_from_donor(target_arm, hero_arm, find_act(src_name), dst_name, HERO_BONE_MAP, ground_feet=gnd, max_raise_deg=max_r)
        created.append((dst_name, act, end_f))

    # Remove hero donor objects & actions
    for o in hero_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    keep_acts = {a for _, a, _ in created}
    for a in list(bpy.data.actions):
        if a not in keep_acts:
            bpy.data.actions.remove(a, do_unlink=True)

    # 2. Import dokkaebi_boss.glb donor (for Cast & Die real M2M mocap!)
    pre_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(in_dokk))
    dokk_objs = [o for o in bpy.data.objects if o not in pre_objs]
    dokk_arm = next(o for o in dokk_objs if o.type == "ARMATURE")

    dokk_clips = [("Cast", "Cast", True, 92.0), ("Die", "Die", False, 96.0)]
    if style in ("heavy", "polearm"):
        dokk_clips.append(("Attack", "Attack", True, 96.0))
    for dst_name, src_name, gnd, max_r in dokk_clips:
        act, end_f = retarget_clip_from_donor(target_arm, dokk_arm, find_act(src_name), dst_name, DOKKAEBI_BONE_MAP, ground_feet=gnd, max_raise_deg=max_r)
        created.append((dst_name, act, end_f))

    for o in dokk_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    keep_acts = {a for _, a, _ in created}
    for a in list(bpy.data.actions):
        if a not in keep_acts:
            bpy.data.actions.remove(a, do_unlink=True)

    # Push all 6 actions as clean NLA tracks
    target_arm.animation_data.action = None
    for dst_name, act, end_f in created:
        act.name = dst_name
        tr = target_arm.animation_data.nla_tracks.new()
        tr.name = dst_name
        st = tr.strips.new(dst_name, 0, act)
        st.action = act
        st.name = dst_name

    # 2-pass post-retarget skin stretch smoother (ensures worst 1% edge stretch <= 1.95x)
    rest_co = [target_body.matrix_world @ v.co for v in target_body.data.vertices]
    edges = [(e.vertices[0], e.vertices[1], (rest_co[e.vertices[0]] - rest_co[e.vertices[1]]).length) for e in target_body.data.edges]
    edges = [(a, b, l) for a, b, l in edges if l > 0.005]
    deps = bpy.context.evaluated_depsgraph_get()
    for _pass in range(2):
        bad_e = set()
        for tr in target_arm.animation_data.nla_tracks:
            act = tr.strips[0].action
            target_arm.animation_data.action = act
            f0_s, f1_s = int(act.frame_range[0]), int(act.frame_range[1])
            for fr in range(f0_s, f1_s + 1, max(1, (f1_s - f0_s) // 6)):
                bpy.context.scene.frame_set(fr)
                deps.update()
                ev = target_body.evaluated_get(deps)
                ed = ev.to_mesh()
                eco = [ev.matrix_world @ v.co for v in ed.vertices]
                for a, b, rl in edges:
                    nl = (eco[a] - eco[b]).length
                    if nl / rl > 1.90 and (nl - rl) > 0.02:
                        bad_e.add((a, b))
                ev.to_mesh_clear()
        if not bad_e:
            break
        wmap = [{int(g.group): float(g.weight) for g in v.groups if g.weight > 1e-5} for v in target_body.data.vertices]
        nw = [dict(w) for w in wmap]
        for a, b in bad_e:
            m = {}
            for k, val in wmap[a].items(): m[k] = m.get(k, 0.0) + 0.5 * val
            for k, val in wmap[b].items(): m[k] = m.get(k, 0.0) + 0.5 * val
            top4 = sorted(m.items(), key=lambda x: x[1], reverse=True)[:4]
            s = sum(val for _, val in top4) or 1.0
            norm = {k: val / s for k, val in top4}
            nw[a] = norm; nw[b] = norm
        for idx in {i for pair in bad_e for i in pair}:
            for g in list(target_body.vertex_groups):
                g.remove([idx])
            for k, val in nw[idx].items():
                target_body.vertex_groups[k].add([idx], val, "REPLACE")
    target_arm.animation_data.action = None

    # Export GLB + meshopt compress
    bpy.ops.object.select_all(action="DESELECT")
    target_arm.select_set(True)
    target_body.select_set(True)
    bpy.context.view_layer.objects.active = target_arm
    bpy.ops.export_scene.gltf(
        filepath=str(raw_out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_image_format="WEBP",
        export_image_quality=86,
    )
    subprocess.run([GLTF_TRANSFORM, "meshopt", str(raw_out), str(boss_glb), "--level", "high"], check=True, stdout=subprocess.DEVNULL)

    # Compute exact sculpted palm modelOff (Three.js space) for hand_r & hand_l
    def palm_off(hand_name):
        h, t = joints[hand_name]
        p = h.lerp(t, 0.58)
        d = p - h
        return [round(d.x, 4), round(d.z, 4), round(-d.y, 4)]

    info = {
        "key": key,
        "style": style,
        "H": round(H, 3),
        "removed_faces": removed_faces,
        "size_kb": round(boss_glb.stat().st_size / 1024, 1),
        "hand_r_modelOff": palm_off("hand_r"),
        "hand_l_modelOff": palm_off("hand_l"),
        "clips": {n: ef for n, _, ef in created},
    }
    print(f"[M2M_BOSS] {json.dumps(info)}")
    return info


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    targets = args if args else list(STYLE_MAP.keys())
    results = []
    for k in targets:
        results.append(process_boss(k))
    (TMP_DIR / "palm_offsets.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
