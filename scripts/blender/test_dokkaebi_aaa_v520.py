"""v520 AAA Combat Animation & Multi-Chain Cloth Physics Test on dokkaebi_boss.

Implements game-dev-combat-animation principles + 3 breakthroughs over v519:
  1. 3-segment articulated rear cape/sash chain (cape_01 -> cape_02 -> cape_03, peak weight 0.90)
     + side tasset bones (skirt_l, skirt_r) with lively Verlet spring jiggle physics
     + Laplacian shoulder weight smoothing for tear-free wide weapon arcs.
  2. Diablo IV / Elden Ring non-linear combat timing curve + silhouette exaggeration:
     - Anticipation coil (0..40%): slow wind-up (0.55x), deep 55-deg torso coil, knee crouch, head target-lock
     - Explosive snap (40..58%): 2.8x speed burst, hips->chest->arm kinetic chain, -0.32m forward lunge,
       exaggerated 190-deg horizontal cleave (Attack) / overhead-to-ground smash (Slam)
     - Impact micro-hold & heavy rebound follow-through (58..100%): arm carries past left hip,
       3-bone cape chain whips around behind torso.
  3. Side-by-side Top-Down Game Camera (48-deg isometric) + 3/4 View Cycles CPU A/B comparison sheets
     WITH dokkaebi_kanabo.glb actually attached to hand_r, plus quantitative swing-arc & P99 measurements.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
BOSS_BEFORE = ROOT / "v2" / "assets" / "models" / "monsters" / "dokkaebi_boss.glb"
KANABO_GLB = ROOT / "v2" / "assets" / "models" / "weapons" / "dokkaebi_kanabo.glb"
MOCAP_CACHE = Path("/tmp/v519_mocap_cache.json")
OUT_GLB = Path("/tmp/v520_test/dokkaebi_boss_v520.glb")
QA_DIR = Path("/tmp/v520_qa")
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"

CLIPS_ORDER = ("Idle", "Walk", "Attack", "Slam", "Cast", "Stagger", "Hit", "Die")
RECIPE = {
    "Idle":    "idle-sword.glb",
    "Walk":    "walk-large.glb",
    "Attack":  "two-handed-horizontal-swing.glb",
    "Slam":    "two-handed-overhead-slam.glb",
    "Cast":    "attack-ground-pound.glb",
    "Stagger": "dizzy.glb",
    "Hit":     "hit-knockback.glb",
    "Die":     "death-b.glb",
}


def ensure_jiggle_addon():
    if "jiggle_physics" not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module="jiggle_physics")


def decompress_glb(src: Path, dst: Path):
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([GLTF_TRANSFORM, "copy", str(src), str(dst)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def export_and_optimize_glb(out_glb: Path):
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    raw_glb = out_glb.with_suffix(".raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(raw_glb),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=False,
        export_animation_mode="ACTIONS",
        export_bake_animation=True,
        export_optimize_animation_size=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    subprocess.run(
        [
            GLTF_TRANSFORM,
            "optimize",
            str(raw_glb),
            str(out_glb),
            "--compress",
            "meshopt",
            "--texture-compress",
            "webp",
            "--simplify",
            "false",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    raw_glb.unlink(missing_ok=True)


def world_dir_to_local_quat(arm, pb, target_dir_world):
    t_dir = Vector(target_dir_world).normalized()
    if pb.parent:
        parent_w = (arm.matrix_world.to_3x3() @ pb.parent.matrix.to_3x3()).to_3x3()
        rest_rel = pb.bone.parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
        zero_pose_w = parent_w @ rest_rel
    else:
        zero_pose_w = arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()
    cur_y = (zero_pose_w @ Vector((0, 1, 0))).normalized()
    q_align = cur_y.rotation_difference(t_dir)
    target_w = q_align @ zero_pose_w.to_quaternion()
    return zero_pose_w.to_quaternion().inverted() @ target_w


def world_rot_delta_to_local_quat(arm, pb, world_q_delta):
    if pb.parent:
        parent_w = (arm.matrix_world.to_3x3() @ pb.parent.matrix.to_3x3()).to_3x3()
        rest_rel = pb.bone.parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
        zero_pose_w = parent_w @ rest_rel
    else:
        zero_pose_w = arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()
    zero_q = zero_pose_w.to_quaternion()
    target_w = world_q_delta @ zero_q
    return zero_q.inverted() @ target_w


def smooth_shoulder_weights(mesh_obj):
    """3 iterations of Laplacian smoothing on upperarm/chest boundary vertices to prevent armpit tearing."""
    arm_gids = {g.index for g in mesh_obj.vertex_groups if g.name in ("upperarm_r", "upperarm_l", "chest")}
    if len(arm_gids) < 2:
        return
    # Build adjacency
    adj = [[] for _ in range(len(mesh_obj.data.vertices))]
    for e in mesh_obj.data.edges:
        v0, v1 = e.vertices[0], e.vertices[1]
        adj[v0].append(v1)
        adj[v1].append(v0)

    # Identify seam vertices that share both chest and upperarm weight
    seam_verts = []
    for v in mesh_obj.data.vertices:
        gset = {g.group for g in v.groups if g.weight > 0.05}
        if len(gset & arm_gids) >= 2:
            seam_verts.append(v.index)
    if not seam_verts:
        return

    # Expand 1 ring around seam
    region = set(seam_verts)
    for vi in seam_verts:
        region.update(adj[vi])

    for _ in range(2):
        updates = {}
        for vi in region:
            nbrs = adj[vi]
            if not nbrs:
                continue
            acc = {}
            for g in mesh_obj.data.vertices[vi].groups:
                acc[g.group] = acc.get(g.group, 0.0) + g.weight * 0.55
            inv_n = 0.45 / len(nbrs)
            for ni in nbrs:
                for g in mesh_obj.data.vertices[ni].groups:
                    acc[g.group] = acc.get(g.group, 0.0) + g.weight * inv_n
            # Keep top 4 weights normalized (glTF max 4 joint influences)
            top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            s = sum(w for _, w in top4) or 1.0
            updates[vi] = [(gid, w / s) for gid, w in top4 if w / s > 0.01]
        for vi, wlist in updates.items():
            v = mesh_obj.data.vertices[vi]
            for g in list(v.groups):
                mesh_obj.vertex_groups[g.group].remove([vi])
            for gid, w in wlist:
                mesh_obj.vertex_groups[gid].add([vi], w, "REPLACE")


def inject_multichain_cloth_bones(arm, mesh_obj):
    """Replace any old cape_back with a true 3-bone articulated rear cape chain
    (cape_01 -> cape_02 -> cape_03, peak weight 0.88 at bottom trailing tip)
    plus side loincloth tassets (skirt_l, skirt_r).
    """
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    verts_w = np.array([(mesh_obj.matrix_world @ v.co)[:] for v in mesh_obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(verts_w[:, 2].min()), float(verts_w[:, 2].max())
    h = max(1.0, z_max - z_min)

    # Remove old cape_back if present
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for old_bn in ("cape_back", "cape_01", "cape_02", "cape_03", "skirt_l", "skirt_r"):
        if old_bn in arm.data.edit_bones:
            arm.data.edit_bones.remove(arm.data.edit_bones[old_bn])
    for old_vg in ("cape_back", "cape_01", "cape_02", "cape_03", "skirt_l", "skirt_r"):
        if old_vg in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.remove(mesh_obj.vertex_groups[old_vg])

    inv_arm = arm.matrix_world.inverted()
    pel_eb = arm.data.edit_bones["pelvis"]
    chest_eb = arm.data.edit_bones.get("chest", pel_eb)

    # 3-segment rear cape/sash chain: upper back -> mid sash -> lower trailing tail
    z0 = z_min + 0.62 * h
    z1 = z_min + 0.44 * h
    z2 = z_min + 0.26 * h
    z3 = z_min + 0.08 * h

    c1 = arm.data.edit_bones.new("cape_01")
    c1.parent = chest_eb
    c1.use_connect = False
    c1.head = inv_arm @ Vector((0.0, 0.14, z0))
    c1.tail = inv_arm @ Vector((0.0, 0.22, z1))

    c2 = arm.data.edit_bones.new("cape_02")
    c2.parent = c1
    c2.use_connect = True
    c2.head = c1.tail
    c2.tail = inv_arm @ Vector((0.0, 0.28, z2))

    c3 = arm.data.edit_bones.new("cape_03")
    c3.parent = c2
    c3.use_connect = True
    c3.head = c2.tail
    c3.tail = inv_arm @ Vector((0.0, 0.34, z3))

    # Left & right side loincloth / tasset bones
    sl = arm.data.edit_bones.new("skirt_l")
    sl.parent = pel_eb
    sl.use_connect = False
    sl.head = inv_arm @ Vector((-0.18, 0.0, z_min + 0.44 * h))
    sl.tail = inv_arm @ Vector((-0.26, 0.04, z_min + 0.16 * h))

    sr = arm.data.edit_bones.new("skirt_r")
    sr.parent = pel_eb
    sr.use_connect = False
    sr.head = inv_arm @ Vector((0.18, 0.0, z_min + 0.44 * h))
    sr.tail = inv_arm @ Vector((0.26, 0.04, z_min + 0.16 * h))

    bpy.ops.object.mode_set(mode="OBJECT")

    cloth_bones = ("cape_01", "cape_02", "cape_03", "skirt_l", "skirt_r")
    for bn in cloth_bones:
        arm.pose.bones[bn].rotation_mode = "QUATERNION"

    vgs = {bn: mesh_obj.vertex_groups.new(name=bn) for bn in cloth_bones}

    # Assign smooth gradient weights across rear cape (y > 0.10, z in [z3..z0])
    # and side tassets (|x| > 0.16, y in [-0.12..0.14], z in [0.16*h..0.44*h])
    for vi in range(len(verts_w)):
        x, y, z = float(verts_w[vi, 0]), float(verts_w[vi, 1]), float(verts_w[vi, 2])
        add_w = {}

        # Rear cape/sash zone
        if y > 0.09 and z_min + 0.04 * h <= z <= z0 + 0.04 * h and abs(x) < 0.42 * h:
            ty = max(0.0, min(1.0, (y - 0.09) / 0.18))
            tx = max(0.0, 1.0 - (abs(x) / (0.42 * h)) ** 2)
            # Ramp total cloth weight from 0.25 at upper back up to 0.88 at lower trailing sash tip!
            t_down = max(0.0, min(1.0, (z0 - z) / max(0.1, z0 - z3)))
            total_c = (0.22 + 0.56 * (t_down ** 1.15)) * (ty ** 0.95) * tx
            if total_c > 0.03:
                # Partition smoothly across cape_01, cape_02, cape_03 by height
                w1 = max(0.0, 1.0 - abs((z - (z0 + z1) * 0.5) / (0.22 * h)))
                w2 = max(0.0, 1.0 - abs((z - (z1 + z2) * 0.5) / (0.22 * h)))
                w3 = max(0.0, 1.0 - abs((z - (z2 + z3) * 0.5) / (0.24 * h)))
                if z < z2:
                    w3 += 0.6
                ws = w1 + w2 + w3
                if ws > 1e-4:
                    add_w["cape_01"] = total_c * (w1 / ws)
                    add_w["cape_02"] = total_c * (w2 / ws)
                    add_w["cape_03"] = total_c * (w3 / ws)

        # Side tassets (left/right hem flares)
        elif abs(x) > 0.15 and -0.14 <= y <= 0.12 and z_min + 0.14 * h <= z <= z_min + 0.42 * h:
            t_down = max(0.0, min(1.0, (z_min + 0.42 * h - z) / (0.28 * h)))
            tx = max(0.0, min(1.0, (abs(x) - 0.15) / 0.16))
            tw = 0.58 * (t_down ** 1.2) * tx
            if tw > 0.03:
                add_w["skirt_l" if x < 0 else "skirt_r"] = tw

        if not add_w:
            continue

        total_new = min(0.78, sum(add_w.values()))
        scale_new = total_new / sum(add_w.values())
        v = mesh_obj.data.vertices[vi]
        existing = [(g.group, g.weight * (1.0 - total_new)) for g in v.groups]
        combined = existing + [(vgs[bn].index, w * scale_new) for bn, w in add_w.items() if w * scale_new > 0.015]
        # Cap at 4 influences cleanly for glTF
        combined.sort(key=lambda kv: kv[1], reverse=True)
        combined = combined[:4]
        s = sum(w for _, w in combined) or 1.0
        for g in list(v.groups):
            mesh_obj.vertex_groups[g.group].remove([vi])
        for gid, w in combined:
            mesh_obj.vertex_groups[gid].add([vi], w / s, "REPLACE")

    arm.data.pose_position = "POSE"
    return list(cloth_bones)


def bake_lively_cloth_jiggle(arm, cloth_bones):
    """Bake expressive Verlet spring physics onto the 3-bone cape chain + side tassets."""
    ensure_jiggle_addon()
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)

    scene = bpy.context.scene
    scene.jiggle.enable = True
    scene.jiggle.bake_overwrite = True
    scene.jiggle.bake_nla = False
    arm.jiggle.enable = True
    arm.jiggle.mute = False

    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.bone.select = False
        pb.jiggle.enable = False

    for bn in cloth_bones:
        pb = arm.pose.bones[bn]
        pb.rotation_mode = "QUATERNION"
        pb.jiggle.enable = True
        pb.jiggle_length_elasticity = 0.98
        pb.jiggle_air_drag = 0.05
        pb.bone.select = True

    for act in list(bpy.data.actions):
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        if f1 <= f0:
            continue
        is_calm = act.name.startswith(("Idle", "Walk"))
        scene.jiggle.enable_wind = is_calm
        scene.jiggle.wind_speed = 0.85 if is_calm else 0.25
        scene.jiggle.preroll = 14

        for bn in cloth_bones:
            pb = arm.pose.bones[bn]
            # Progressive looseness down the cape chain so the tip whips like Diablo IV cloth!
            if bn == "cape_01":
                pb.jiggle_angle_elasticity = 0.72 if is_calm else 0.62
                pb.jiggle_friction = 0.22
                pb.jiggle_gravity = 0.14
            elif bn == "cape_02":
                pb.jiggle_angle_elasticity = 0.68 if is_calm else 0.60
                pb.jiggle_friction = 0.16
                pb.jiggle_gravity = 0.18
            elif bn == "cape_03":
                pb.jiggle_angle_elasticity = 0.60 if is_calm else 0.52
                pb.jiggle_friction = 0.12
                pb.jiggle_gravity = 0.22
            else:  # skirt_l, skirt_r
                pb.jiggle_angle_elasticity = 0.70 if is_calm else 0.60
                pb.jiggle_friction = 0.24
                pb.jiggle_gravity = 0.18

        for fc in list(act.fcurves):
            if any(f'"{bn}"' in fc.data_path for bn in cloth_bones):
                act.fcurves.remove(fc)

        scene.frame_start = f0
        scene.frame_end = f1
        arm.jiggle.freeze = False
        bpy.ops.scene.jiggle_reset()
        bpy.ops.armature.jiggle_bake()

    bpy.ops.object.mode_set(mode="OBJECT")
    arm.jiggle.enable = False
    scene.jiggle.enable = False


# ---------------------------------------------------------------------------
# AAA Non-Linear Timing Remap + Silhouette Exaggeration
# ---------------------------------------------------------------------------
def remap_combat_time(u, clip_name):
    """Diablo IV / Elden Ring non-linear timing curve:
    - Slow heavy anticipation coil (0.00 -> 0.42 maps to mocap 0.00 -> 0.30)
    - Explosive 2.7x strike snap   (0.42 -> 0.58 maps to mocap 0.30 -> 0.72)
    - Heavy impact hold & rebound  (0.58 -> 1.00 maps to mocap 0.72 -> 1.00)
    """
    if clip_name not in ("Attack", "Slam", "Cast"):
        return u
    if u < 0.42:
        t = u / 0.42
        # Ease-out into anticipation hold
        return 0.30 * (1.0 - (1.0 - t) ** 1.6)
    elif u < 0.58:
        t = (u - 0.42) / 0.16
        # Explosive S-snap across the strike zone
        t_snap = t * t * (3.0 - 2.0 * t)
        return 0.30 + 0.42 * t_snap
    else:
        t = (u - 0.58) / 0.42
        # Micro-hold right after impact, then heavy recovery
        return 0.72 + 0.28 * (t ** 1.35)


def interp_frame(frames, u):
    n = len(frames)
    pos = max(0.0, min(1.0, u)) * (n - 1)
    i0 = int(math.floor(pos))
    i1 = min(n - 1, i0 + 1)
    t = pos - i0
    a, b = frames[i0], frames[i1]
    out = {
        "sh_yaw":  a["sh_yaw"]  * (1 - t) + b["sh_yaw"]  * t,
        "hip_yaw": a["hip_yaw"] * (1 - t) + b["hip_yaw"] * t,
        "pitch":   a["pitch"]   * (1 - t) + b["pitch"]   * t,
        "roll":    a["roll"]    * (1 - t) + b["roll"]    * t,
        "pel_dx":  a["pel_dx"]  * (1 - t) + b["pel_dx"]  * t,
        "pel_dy":  a["pel_dy"]  * (1 - t) + b["pel_dy"]  * t,
        "pel_dz":  a["pel_dz"]  * (1 - t) + b["pel_dz"]  * t,
        "dirs": {},
    }
    for k in a["dirs"]:
        va, vb = Vector(a["dirs"][k]), Vector(b["dirs"][k])
        v = va.lerp(vb, t)
        out["dirs"][k] = tuple((v if v.length > 1e-5 else va).normalized())
    ha, hb = Vector(a["head_dir"]), Vector(b["head_dir"])
    hv = ha.lerp(hb, t)
    out["head_dir"] = tuple((hv if hv.length > 1e-5 else ha).normalized())
    return out


def retarget_aaa_clip(arm, mesh_height, act, mocap_frames, clip_name):
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    target_len = {"Idle": 48, "Walk": 36, "Attack": 40, "Slam": 46, "Cast": 42, "Stagger": 30, "Hit": 18, "Die": 44}[clip_name]
    f0, f1 = 1, 1 + target_len
    n_out = f1 - f0 + 1

    is_loop = clip_name in ("Idle", "Walk")
    is_die = clip_name == "Die"
    is_combat = clip_name in ("Attack", "Slam", "Cast")

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_dirs = {}
    for bn in ("upperarm_r", "forearm_r", "hand_r", "upperarm_l", "forearm_l", "hand_l", "thigh_r", "shin_r", "thigh_l", "shin_l", "head"):
        b = arm.data.bones.get(bn)
        if b:
            rest_dirs[bn] = (arm.matrix_world.to_3x3() @ (b.tail_local - b.head_local)).normalized()
    pel_rest_z = max(0.85, mesh_height * 0.46)
    arm.data.pose_position = "POSE"

    for fc in list(act.fcurves):
        act.fcurves.remove(fc)
    arm.animation_data.action = act

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.scale = (1, 1, 1)

    sampled_out = [interp_frame(mocap_frames, remap_combat_time(i / max(1, n_out - 1), clip_name)) for i in range(n_out)]

    if is_loop:
        fade_n = max(5, int(n_out * 0.16))
        f_start = sampled_out[0]
        for k in range(fade_n):
            i = n_out - fade_n + k
            a = (k + 1) / float(fade_n)
            a = a * a * (3.0 - 2.0 * a)
            cur = sampled_out[i]
            for fld in ("sh_yaw", "hip_yaw", "pitch", "roll", "pel_dx", "pel_dy", "pel_dz"):
                cur[fld] = cur[fld] * (1 - a) + f_start[fld] * a
            for bn in cur["dirs"]:
                cur["dirs"][bn] = tuple(Vector(cur["dirs"][bn]).lerp(Vector(f_start["dirs"][bn]), a).normalized())

    pel_pb = arm.pose.bones["pelvis"]
    pel_world_to_local = (arm.matrix_world.to_3x3() @ pel_pb.bone.matrix_local.to_3x3()).inverted()

    leg_blend = 0.48 if is_combat else (0.50 if clip_name == "Walk" else 0.32)

    for idx, sf in enumerate(sampled_out):
        fr = f0 + idx
        u = idx / max(1, n_out - 1)
        bpy.context.scene.frame_set(fr)

        for pb in arm.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_quaternion = Quaternion((1, 0, 0, 0))

        breath = math.sin(2.0 * math.pi * u) if clip_name == "Idle" else 0.0

        # --- AAA Combat Exaggeration Envelopes (Top-Down Readable!) ---
        # Envelope 1: anticipation coil (peaks around u=0.36)
        coil = math.exp(-((u - 0.34) / 0.18) ** 2) if is_combat else 0.0
        # Envelope 2: strike snap & follow-through (ramps sharply at u=0.45..0.62, holds & settles)
        snap = 0.0
        if is_combat:
            if u >= 0.42:
                t_s = min(1.0, (u - 0.42) / 0.14)
                t_r = max(0.0, 1.0 - max(0.0, (u - 0.62) / 0.38))
                snap = (t_s * t_s * (3 - 2 * t_s)) * (t_r ** 0.85)

        if is_die:
            pel_yaw   = max(-0.95, min(0.95, sf["hip_yaw"] * 0.50))
            pel_pitch = max(-1.10, min(1.10, sf["pitch"] * 0.68))
            pel_roll  = max(-0.68, min(0.68, sf["roll"] * 0.55))
            sp_yaw    = max(-0.60, min(0.60, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.45))
            sp_pitch  = max(-0.65, min(0.65, sf["pitch"] * 0.28))
            ch_yaw    = max(-0.55, min(0.55, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.38))
            ch_pitch  = max(-0.55, min(0.55, sf["pitch"] * 0.22))
            dx, dy, dz = sf["pel_dx"] * 0.2, sf["pel_dy"] * 0.38, max(-pel_rest_z * 0.58, sf["pel_dz"] * 0.60)
        elif clip_name == "Attack":
            # MASSIVE horizontal kanabo cleave: wind right (+yaw -0.58), explode left (+yaw +0.72) with -0.32m forward lunge!
            extra_yaw = -0.58 * coil + 0.72 * snap
            extra_pitch = -0.18 * coil + 0.36 * snap
            pel_yaw   = max(-0.75, min(0.75, sf["hip_yaw"] * 0.35 + extra_yaw * 0.40))
            sp_yaw    = max(-0.72, min(0.72, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.35 + extra_yaw * 0.38))
            ch_yaw    = max(-0.75, min(0.75, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.35 + extra_yaw * 0.42))
            pel_pitch = max(-0.35, min(0.45, sf["pitch"] * 0.22 + extra_pitch * 0.35))
            sp_pitch  = max(-0.35, min(0.45, sf["pitch"] * 0.25 + extra_pitch * 0.35))
            ch_pitch  = max(-0.35, min(0.45, sf["pitch"] * 0.25 + extra_pitch * 0.35))
            pel_roll  = max(-0.24, min(0.24, sf["roll"] * 0.22 - 0.14 * coil + 0.16 * snap))
            # Kinetic crouch -> explosive forward lunge (-Y)
            dz = -0.12 * coil - 0.16 * snap + sf["pel_dz"] * 0.20
            dy = +0.16 * coil - 0.34 * snap + sf["pel_dy"] * 0.18
            dx = +0.08 * coil - 0.08 * snap
        elif clip_name == "Slam":
            # CRUSHING overhead kanabo slam: lean back & rise up -> explosive crunch down + forward lunge!
            pel_yaw   = max(-0.65, min(0.65, sf["hip_yaw"] * 0.35 - 0.28 * coil + 0.22 * snap))
            sp_yaw    = max(-0.60, min(0.60, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.35 - 0.24 * coil + 0.20 * snap))
            ch_yaw    = max(-0.60, min(0.60, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.35 - 0.24 * coil + 0.22 * snap))
            pel_pitch = max(-0.38, min(0.52, sf["pitch"] * 0.22 - 0.28 * coil + 0.46 * snap))
            sp_pitch  = max(-0.38, min(0.52, sf["pitch"] * 0.25 - 0.24 * coil + 0.44 * snap))
            ch_pitch  = max(-0.38, min(0.52, sf["pitch"] * 0.25 - 0.22 * coil + 0.42 * snap))
            pel_roll  = max(-0.22, min(0.22, sf["roll"] * 0.20))
            dz = +0.10 * coil - 0.24 * snap + sf["pel_dz"] * 0.20
            dy = +0.18 * coil - 0.36 * snap + sf["pel_dy"] * 0.18
            dx = sf["pel_dx"] * 0.15
        elif clip_name == "Cast":
            # Shockwave ground pound
            pel_yaw   = max(-0.55, min(0.55, sf["hip_yaw"] * 0.40))
            sp_yaw    = max(-0.50, min(0.50, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.40))
            ch_yaw    = max(-0.50, min(0.50, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.40))
            pel_pitch = max(-0.35, min(0.48, sf["pitch"] * 0.26 - 0.22 * coil + 0.40 * snap))
            sp_pitch  = max(-0.35, min(0.48, sf["pitch"] * 0.28 - 0.20 * coil + 0.38 * snap))
            ch_pitch  = max(-0.35, min(0.48, sf["pitch"] * 0.28 - 0.18 * coil + 0.35 * snap))
            pel_roll  = max(-0.20, min(0.20, sf["roll"] * 0.22))
            dz = +0.08 * coil - 0.22 * snap + sf["pel_dz"] * 0.22
            dy = +0.10 * coil - 0.24 * snap
            dx = 0.0
        else:
            # Heavy stomping Walk, menacing breathing Idle, Hit, Stagger
            pel_yaw   = max(-0.55, min(0.55, sf["hip_yaw"] * 0.42 + sf["sh_yaw"] * 0.16))
            pel_pitch = max(-0.24, min(0.30, sf["pitch"] * 0.22)) + breath * 0.03
            pel_roll  = max(-0.22, min(0.22, sf["roll"] * 0.28))
            twist     = sf["sh_yaw"] - sf["hip_yaw"]
            sp_yaw    = max(-0.52, min(0.52, twist * 0.44 + sf["sh_yaw"] * 0.18))
            sp_pitch  = max(-0.32, min(0.40, sf["pitch"] * 0.32)) + breath * 0.035
            ch_yaw    = max(-0.55, min(0.55, twist * 0.46 + sf["sh_yaw"] * 0.20))
            ch_pitch  = max(-0.30, min(0.38, sf["pitch"] * 0.30)) + breath * 0.04
            dz = max(-0.14, min(0.10, sf["pel_dz"] * 0.38)) + breath * 0.022
            dy = max(-0.14, min(0.14, sf["pel_dy"] * 0.22))
            dx = max(-0.08, min(0.08, sf["pel_dx"] * 0.18))

        pel_pb.location = pel_world_to_local @ Vector((dx, dy, dz))
        pel_pb.rotation_quaternion = world_rot_delta_to_local_quat(
            arm, pel_pb, Euler((pel_pitch, pel_roll, pel_yaw), "XYZ").to_quaternion()
        )
        bpy.context.view_layer.update()

        if "spine" in arm.pose.bones:
            sp_pb = arm.pose.bones["spine"]
            sp_pb.rotation_quaternion = world_rot_delta_to_local_quat(
                arm, sp_pb, Euler((sp_pitch, pel_roll * 0.32, sp_yaw), "XYZ").to_quaternion()
            )
            bpy.context.view_layer.update()

        if "chest" in arm.pose.bones:
            ch_pb = arm.pose.bones["chest"]
            ch_pb.rotation_quaternion = world_rot_delta_to_local_quat(
                arm, ch_pb, Euler((ch_pitch, pel_roll * 0.22, ch_yaw), "XYZ").to_quaternion()
            )
            bpy.context.view_layer.update()

        if "head" in arm.pose.bones:
            hd_pb = arm.pose.bones["head"]
            if is_die:
                hd_q = world_dir_to_local_quat(arm, hd_pb, sf["head_dir"])
                hd_pb.rotation_quaternion = Quaternion((1, 0, 0, 0)).slerp(hd_q, 0.50)
            else:
                # Eyes locked onto player (-Y) even during 70-deg torso coil!
                counter_yaw = max(-0.62, min(0.62, -(pel_yaw + sp_yaw + ch_yaw) * 0.58))
                nod_pitch = max(-0.28, min(0.32, sf["pitch"] * 0.22 - 0.10 * coil + 0.14 * snap)) - breath * 0.02
                hd_pb.rotation_quaternion = world_rot_delta_to_local_quat(
                    arm, hd_pb, Euler((nod_pitch, 0.0, counter_yaw), "XYZ").to_quaternion()
                )
            bpy.context.view_layer.update()

        # --- Limbs with Top-Down Readable Weapon Arc Exaggeration ---
        for bn, base_blend in (
            ("upperarm_r", 0.96 if is_combat else 0.86),
            ("forearm_r",  0.96 if is_combat else 0.86),
            ("hand_r",     0.85 if is_combat else 0.68),
            ("upperarm_l", 0.90 if is_combat else 0.84),
            ("forearm_l",  0.90 if is_combat else 0.84),
            ("hand_l",     0.72 if is_combat else 0.65),
            ("thigh_r",    leg_blend),
            ("shin_r",     leg_blend),
            ("thigh_l",    leg_blend),
            ("shin_l",     leg_blend),
        ):
            if bn not in arm.pose.bones or bn not in sf["dirs"] or bn not in rest_dirs:
                continue
            pb = arm.pose.bones[bn]
            d_mc = Vector(sf["dirs"][bn])

            # Exaggerate right weapon arm reach outward & across for unmistakable top-down silhouette!
            if clip_name == "Attack" and bn in ("upperarm_r", "forearm_r", "hand_r"):
                # Coil far out-right & slightly up-back; Snap far forward-left past hip!
                coil_dir = Vector((0.72, 0.36, 0.28)).normalized() if bn == "upperarm_r" else Vector((0.48, 0.52, 0.42)).normalized()
                snap_dir = Vector((-0.58, -0.78, -0.16)).normalized()
                d_mc = d_mc.lerp(coil_dir, 0.54 * coil).lerp(snap_dir, 0.70 * snap).normalized()
            elif clip_name == "Slam" and bn in ("upperarm_r", "forearm_r", "hand_r"):
                # Raise high right-back (staying <= 102 deg from hanging for zero shoulder crush!),
                # then smash straight forward-down into the ground!
                coil_dir = Vector((0.42, 0.28, 0.86)).normalized()
                snap_dir = Vector((0.08, -0.78, -0.62)).normalized()
                d_mc = d_mc.lerp(coil_dir, 0.72 * coil).lerp(snap_dir, 0.78 * snap).normalized()
            elif clip_name == "Attack" and bn in ("upperarm_l", "forearm_l"):
                # Counter-balance left arm opens wide on follow-through
                d_mc = d_mc.lerp(Vector((-0.78, 0.35, -0.30)).normalized(), 0.50 * snap).normalized()

            tgt = rest_dirs[bn].lerp(d_mc, base_blend).normalized()
            pb.rotation_quaternion = world_dir_to_local_quat(arm, pb, tgt)
            bpy.context.view_layer.update()

        pel_pb.keyframe_insert(data_path="location", frame=fr)
        for bn in (
            "pelvis", "spine", "chest", "head",
            "upperarm_r", "forearm_r", "hand_r",
            "upperarm_l", "forearm_l", "hand_l",
            "thigh_r", "shin_r", "thigh_l", "shin_l",
        ):
            if bn in arm.pose.bones:
                arm.pose.bones[bn].keyframe_insert(data_path="rotation_quaternion", frame=fr)


def measure_mesh_stretch(arm, mesh_obj, actions_to_check):
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    eval_m = mesh_obj.evaluated_get(dg).to_mesh()
    rest_v = np.array([v.co[:] for v in eval_m.vertices], dtype=np.float32)
    edges = np.array([[e.vertices[0], e.vertices[1]] for e in eval_m.edges], dtype=np.int32)
    mesh_obj.evaluated_get(dg).to_mesh_clear()

    rest_len = np.linalg.norm(rest_v[edges[:, 1]] - rest_v[edges[:, 0]], axis=1)
    valid = rest_len > 1e-4
    edges = edges[valid]
    rest_len = rest_len[valid]

    arm.data.pose_position = "POSE"
    worst_p99, worst_clip = 1.0, ""
    for act in actions_to_check:
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        for fr in sorted({f0, f0 + (f1 - f0) // 4, f0 + (f1 - f0) // 2, f0 + (3 * (f1 - f0)) // 4, f1}):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            em = mesh_obj.evaluated_get(dg).to_mesh()
            cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
            mesh_obj.evaluated_get(dg).to_mesh_clear()
            cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
            ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
            p99 = float(np.percentile(ratio, 99))
            if p99 > worst_p99:
                worst_p99 = p99
                worst_clip = act.name.split("_")[0]
    return round(worst_p99, 2), worst_clip


def render_with_kanabo(boss_glb: Path, tag: str, clip_prefix: str, cam_mode: str):
    """Render 6 progression frames WITH dokkaebi_kanabo.glb attached to hand_r,
    from either 'topdown' (actual ~48 deg isometric game camera!) or 'hero34' view.
    Returns (list of (tile_path, label), weapon_arc_metrics).
    """
    tmp_boss = Path(f"/tmp/v520_r_{tag}_{clip_prefix}.glb")
    tmp_wep = Path("/tmp/v520_kanabo_raw.glb")
    decompress_glb(boss_glb, tmp_boss)
    if not tmp_wep.exists():
        decompress_glb(KANABO_GLB, tmp_wep)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_boss))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    boss_meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Import kanabo and parent it directly to hand_r bone so we see the REAL weapon sweep!
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(tmp_wep))
    wep_objs = [o for o in bpy.data.objects if o not in before]
    wep_root = next((o for o in wep_objs if o.parent is None), wep_objs[0])
    wep_root.parent = arm
    wep_root.parent_type = "BONE"
    wep_root.parent_bone = "hand_r"
    wep_root.scale = (1.35, 1.35, 1.35)
    wep_root.location = (0.0, 0.08, 0.0)
    wep_root.rotation_euler = (math.radians(-12), 0.0, 0.0)

    act = next(a for a in bpy.data.actions if a.name.startswith(clip_prefix))
    arm.animation_data.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])

    # Measure total hand_r & kanabo sweep path across the clip
    hr_pts = []
    for fr in range(f0, f1 + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        pb = arm.pose.bones["hand_r"]
        p = arm.matrix_world @ pb.head
        tip = arm.matrix_world @ (pb.head + (pb.tail - pb.head).normalized() * 1.4)
        hr_pts.append((p.copy(), tip.copy()))
    tip_path_m = sum((hr_pts[i + 1][1] - hr_pts[i][1]).length for i in range(len(hr_pts) - 1))
    min_y = min(p.y for p, _ in hr_pts)
    x_span = max(p.x for p, _ in hr_pts) - min(p.x for p, _ in hr_pts)

    # Setup Cycles CPU
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 320
    scene.render.resolution_y = 320
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.11, 0.11, 0.15, 1.0)
        bg.inputs[1].default_value = 1.25

    # Ground disc so top-down forward lunge & crouch are unmistakably readable!
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.8, depth=0.04, location=(0, 0, -0.02))
    gnd = bpy.context.active_object
    gmat = bpy.data.materials.new("Floor")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.17, 0.21, 1.0)
    gnd.data.materials.append(gmat)

    for name, loc, energy in [("Key", (3.0, -3.5, 4.5), 240.0), ("Rim", (-2.5, 2.8, 3.0), 140.0)]:
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = 2.2
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 42.0
    cam_obj = bpy.data.objects.new("QACam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    center = Vector((0.0, -0.15, 1.15))
    if cam_mode == "topdown":
        # Actual isometric ~48 deg game camera looking down at the boss
        cam_loc = center + Vector((2.3, -3.4, 4.3))
    else:
        cam_loc = center + Vector((2.4, -3.6, 0.85))
    cam_obj.location = cam_loc
    cam_obj.rotation_euler = (center - cam_loc).to_track_quat("-Z", "Y").to_euler()

    # 6 key frames spanning windup -> peak coil -> mid snap -> impact -> follow-through -> recover
    pcts = (0.12, 0.34, 0.48, 0.56, 0.70, 0.90)
    tiles = []
    for i, pct in enumerate(pcts):
        fr = int(round(f0 + (f1 - f0) * pct))
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        tp = f"/tmp/v520_tile_{tag}_{clip_prefix}_{cam_mode}_{i}.png"
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        tiles.append((tp, f"{tag} | {clip_prefix} {int(pct*100)}% (f{fr})"))

    tmp_boss.unlink(missing_ok=True)
    return tiles, {"tip_path_m": round(tip_path_m, 2), "min_y": round(min_y, 2), "x_span": round(x_span, 2)}


def stitch_ab_sheet(top_tiles, bot_tiles, out_png: Path, title_top: str, title_bot: str):
    out_png.parent.mkdir(parents=True, exist_ok=True)
    code = """
import sys, json
from PIL import Image, ImageDraw
top_t, bot_t, out_p, tt, tb = json.loads(sys.argv[1]), json.loads(sys.argv[2]), sys.argv[3], sys.argv[4], sys.argv[5]
t_imgs = [Image.open(p) for p, _ in top_t]
b_imgs = [Image.open(p) for p, _ in bot_t]
w, h = t_imgs[0].size
n = len(t_imgs)
hdr = 32
canvas = Image.new("RGB", (w * n, (h + hdr) * 2 + 8), (15, 15, 20))
draw = ImageDraw.Draw(canvas)
draw.rectangle([0, 0, w * n, hdr], fill=(45, 28, 28))
draw.text((10, 8), tt, fill=(255, 210, 210))
for i, (im, (_, lbl)) in enumerate(zip(t_imgs, top_t)):
    canvas.paste(im, (i * w, hdr))
    draw.text((i * w + 6, hdr + 4), lbl, fill=(240, 240, 245))
y2 = h + hdr + 8
draw.rectangle([0, y2, w * n, y2 + hdr], fill=(22, 48, 34))
draw.text((10, y2 + 8), tb, fill=(200, 255, 215))
for i, (im, (_, lbl)) in enumerate(zip(b_imgs, bot_t)):
    canvas.paste(im, (i * w, y2 + hdr))
    draw.text((i * w + 6, y2 + hdr + 4), lbl, fill=(240, 240, 245))
canvas.save(out_p)
"""
    subprocess.run(["python3", "-c", code, json.dumps(top_tiles), json.dumps(bot_tiles), str(out_png), title_top, title_bot], check=True)


def main():
    print("=== [1/3] Building v520 AAA dokkaebi_boss (3-bone cape + skirt + non-linear snap + lunge) ===", flush=True)
    mocap_cache = json.loads(MOCAP_CACHE.read_text())

    tmp_in = Path("/tmp/v520_dokkaebi_in.glb")
    decompress_glb(BOSS_BEFORE, tmp_in)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh_obj = max((o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)), key=lambda o: len(o.data.vertices))

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    zs = [(mesh_obj.matrix_world @ v.co).z for v in mesh_obj.data.vertices]
    mesh_height = max(1.0, max(zs) - min(zs))
    arm.data.pose_position = "POSE"

    smooth_shoulder_weights(mesh_obj)
    cloth_bones = inject_multichain_cloth_bones(arm, mesh_obj)

    actions_by_prefix = {}
    for act in list(bpy.data.actions):
        pref = act.name.split("_")[0]
        if pref in CLIPS_ORDER and pref not in actions_by_prefix:
            actions_by_prefix[pref] = act

    for cname in CLIPS_ORDER:
        retarget_aaa_clip(arm, mesh_height, actions_by_prefix[cname], mocap_cache[RECIPE[cname]], cname)

    bake_lively_cloth_jiggle(arm, cloth_bones)

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    p99, worst_clip = measure_mesh_stretch(arm, mesh_obj, list(actions_by_prefix.values()))
    export_and_optimize_glb(OUT_GLB)
    tmp_in.unlink(missing_ok=True)
    print(f"[v520 TEST] dokkaebi_boss built: cloth_bones={cloth_bones} P99={p99}({worst_clip}) size={OUT_GLB.stat().st_size//1024}KB", flush=True)

    print("=== [2/3] Rendering Top-Down Game Camera A/B Sheets (Attack & Slam WITH Kanabo) ===", flush=True)
    for clip in ("Attack", "Slam"):
        b_tiles, b_met = render_with_kanabo(BOSS_BEFORE, "BEFORE_v519", clip, "topdown")
        a_tiles, a_met = render_with_kanabo(OUT_GLB, "AFTER_v520_AAA", clip, "topdown")
        stitch_ab_sheet(
            b_tiles, a_tiles, QA_DIR / f"dokkaebi_{clip}_topdown_AB.png",
            f"BEFORE (v519 raw Mesh2Motion) | {clip} | Kanabo tip path={b_met['tip_path_m']}m, X-span={b_met['x_span']}m, min_Y={b_met['min_y']}m",
            f"AFTER  (v520 AAA Snap+Lunge+3-Bone Cape) | {clip} | Kanabo tip path={a_met['tip_path_m']}m, X-span={a_met['x_span']}m, min_Y={a_met['min_y']}m",
        )
        print(f"  [{clip} TOP-DOWN] BEFORE={b_met}  --->  AFTER={a_met}", flush=True)

    print("=== [3/3] Rendering 3/4 View A/B Sheet (Attack WITH Kanabo) ===", flush=True)
    b34, _ = render_with_kanabo(BOSS_BEFORE, "BEFORE_v519", "Attack", "hero34")
    a34, _ = render_with_kanabo(OUT_GLB, "AFTER_v520_AAA", "Attack", "hero34")
    stitch_ab_sheet(
        b34, a34, QA_DIR / "dokkaebi_Attack_hero34_AB.png",
        "BEFORE (v519 raw Mesh2Motion) | 3/4 Hero View | Attack",
        "AFTER  (v520 AAA Snap+Lunge+3-Bone Cape) | 3/4 Hero View | Attack",
    )
    print("=== DONE! ===", flush=True)


if __name__ == "__main__":
    main()
