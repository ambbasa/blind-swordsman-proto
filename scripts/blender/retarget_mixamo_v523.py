"""v523 Mixamo Mocap Retargeter + Size-Scaled Timing + Verlet Cloth/Tail Jiggle + Full QA.

Retargets the 5 user-provided Mixamo FBX animations onto all 24 bosses in
v2/assets/models/monsters/ while preserving Idle, Cast, Stagger, Hit, Die
(and bow Attack/Slam) from v522:

  - Walk (all 24 bosses):
      * Mutant Walking.fbx  -> heavy, colossal (eff_H >= 2.35 & legged/heavy), imugi_king_boss, gnarled_treant, bell_pagoda
      * Walking.fbx         -> nimble / robed / dual / bow / fan / caster / compact bosses
  - Attack (23 melee/caster bosses; bow keeps native bow shot):
      * Great Sword Slash.fbx              -> heavy, greatsword, polearm
      * Standing Torch Melee Attack 02.fbx -> dual, fan, caster (with pelvis yaw damped for zero-spin)
  - Slam (heavy, greatsword, polearm — 16 bosses):
      * Standing Melee Attack Downward.fbx -> overhead downward smash

Features:
  - Exact X-mirroring so Mixamo Right (-X) drives Boss _r (+X, weapon hand)
  - Automatic T-pose -> A-pose arm rest compensation per boss
  - Size-scaled pendulum Walk duration & capped pelvis bob/lunge from BOSS_SPECS
  - Seamless Walk loop closure & Attack/Slam start/end centering
  - Verlet spring jiggle re-bake on all 8 cloth/tail bosses
  - Final meshopt+webp optimization, re-import 192-clip QA + P99 stretch check, and Cycles Top-Down sheets
"""
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "blender"))
from build_v522_sized_native_all24 import BOSS_SPECS, compute_physics_params

GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
MONSTERS_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
FBX_DIR = Path("/working_dir/c_7bf993ac3b5eecd6/user_uploaded_files/ttl=63d/user_uploaded")
OUT_DIR = Path("/tmp/v523_out")
QA_DIR = Path("/tmp/v523_qa")
OUT_DIR.mkdir(parents=True, exist_ok=True)
QA_DIR.mkdir(parents=True, exist_ok=True)

EXPECTED_CLIPS = ("Idle", "Walk", "Attack", "Slam", "Cast", "Stagger", "Hit", "Die")

# Mixamo -> Boss bone map (with X-mirroring so Mixamo Right [-X] drives Boss _r [+X])
BONE_MAP = [
    ("pelvis",     "mixamorig:Hips"),
    ("spine",      "mixamorig:Spine1"),
    ("chest",      "mixamorig:Spine2"),
    ("neck",       "mixamorig:Neck"),
    ("head",       "mixamorig:Head"),
    ("upperarm_r", "mixamorig:RightArm"),
    ("forearm_r",  "mixamorig:RightForeArm"),
    ("hand_r",     "mixamorig:RightHand"),
    ("upperarm_l", "mixamorig:LeftArm"),
    ("forearm_l",  "mixamorig:LeftForeArm"),
    ("hand_l",     "mixamorig:LeftHand"),
    ("thigh_r",    "mixamorig:RightUpLeg"),
    ("shin_r",     "mixamorig:RightLeg"),
    ("foot_r",     "mixamorig:RightFoot"),
    ("thigh_l",    "mixamorig:LeftUpLeg"),
    ("shin_l",     "mixamorig:LeftLeg"),
    ("foot_l",     "mixamorig:LeftFoot"),
]

ARM_BONES_R = {"upperarm_r", "forearm_r", "hand_r"}
ARM_BONES_L = {"upperarm_l", "forearm_l", "hand_l"}
LEG_BONES = {"thigh_r", "shin_r", "foot_r", "thigh_l", "shin_l", "foot_l"}

MUTANT_WALK_BOSSES = {
    "dungeon_furnace",
    "dokkaebi_boss",
    "dungeon_vault",
    "dungeon_trial_poison",
    "gnarled_treant_midboss",
    "bell_pagoda_midboss",
    "imugi_king_boss",
}


def mirror_quat_x(q: Quaternion) -> Quaternion:
    """Mirror a world-space rotation quaternion across the X=0 plane: (w, x, -y, -z)."""
    return Quaternion((q.w, q.x, -q.y, -q.z)).normalized()


def damp_quat_z_yaw(q: Quaternion, factor: float = 0.5, max_deg: float = 36.0) -> Quaternion:
    """Damp/clamp Z-axis (yaw) component of a world delta quaternion to enforce zero-spin."""
    e = q.to_euler("XYZ")
    z = e.z * factor
    lim = math.radians(max_deg)
    e.z = max(-lim, min(lim, z))
    return e.to_quaternion().normalized()


def scale_quat_angle(q: Quaternion, scale: float) -> Quaternion:
    """Scale rotation angle of quaternion toward identity."""
    return Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, scale).normalized()


def load_mixamo_library():
    """Import all 5 Mixamo FBX files once and extract mirrored world-space delta rotations + hips offsets."""
    files = {
        "mutant_walk": FBX_DIR / "Mutant Walking.fbx",
        "walk":        FBX_DIR / "Walking.fbx",
        "gs_slash":    FBX_DIR / "Great Sword Slash.fbx",
        "down_slam":   FBX_DIR / "Standing Melee Attack Downward.fbx",
        "torch_atk":   FBX_DIR / "Standing Torch Melee Attack 02.fbx",
    }
    lib = {}
    for key, fpath in files.items():
        if not fpath.exists():
            raise FileNotFoundError(f"Missing Mixamo FBX: {fpath}")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        bpy.ops.import_scene.fbx(filepath=str(fpath))
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        act = arm.animation_data.action
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))

        arm_world = arm.matrix_world.copy()
        arm_rot = arm_world.to_3x3().normalized()

        # Rest world rotation for each needed Mixamo bone
        rest_rot_inv = {}
        for _, src_bn in BONE_MAP:
            b = arm.data.bones[src_bn]
            r_rest = (arm_rot @ b.matrix_local.to_3x3()).to_quaternion().normalized()
            rest_rot_inv[src_bn] = r_rest.inverted()

        hips_rest_pos = arm_world @ arm.data.bones["mixamorig:Hips"].head_local

        frames_rot = {boss_bn: [] for boss_bn, _ in BONE_MAP}
        frames_hips_disp = []

        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            for boss_bn, src_bn in BONE_MAP:
                pb = arm.pose.bones[src_bn]
                r_pose = (arm_rot @ pb.matrix.to_3x3()).to_quaternion().normalized()
                dq = (r_pose @ rest_rot_inv[src_bn]).normalized()
                dq_m = mirror_quat_x(dq)
                # Keep continuity across frames
                if frames_rot[boss_bn] and dq_m.dot(frames_rot[boss_bn][-1]) < 0.0:
                    dq_m = -dq_m
                frames_rot[boss_bn].append(dq_m)

            hp = arm_world @ arm.pose.bones["mixamorig:Hips"].head
            disp = hp - hips_rest_pos
            # Mirror X displacement across X=0
            frames_hips_disp.append(Vector((-disp.x, disp.y, disp.z)))

        # Center X/Y for walks (pure In Place), and anchor frame-0 X/Y to 0 for attacks
        if key in ("walk", "mutant_walk"):
            mean_x = sum(v.x for v in frames_hips_disp) / len(frames_hips_disp)
            mean_y = sum(v.y for v in frames_hips_disp) / len(frames_hips_disp)
            mean_z = sum(v.z for v in frames_hips_disp) / len(frames_hips_disp)
            frames_hips_disp = [Vector((v.x - mean_x, v.y - mean_y, v.z - mean_z)) for v in frames_hips_disp]
        else:
            v0 = frames_hips_disp[0].copy()
            frames_hips_disp = [Vector((v.x - v0.x, v.y - v0.y, v.z - v0.z)) for v in frames_hips_disp]

        lib[key] = {
            "n_frames": len(frames_hips_disp),
            "rots": frames_rot,
            "hips_disp": frames_hips_disp,
        }
        print(f"  [MIXAMO LOADED] {key:12s} ({fpath.name}) frames={len(frames_hips_disp)}")
    return lib


def sample_clip_at_u(clip_data: dict, u: float):
    """Smoothly sample mirrored world delta rotations & hips disp at normalized u in [0, 1]."""
    n = clip_data["n_frames"]
    pos = max(0.0, min(1.0, u)) * (n - 1)
    i0 = int(math.floor(pos))
    i1 = min(n - 1, i0 + 1)
    t = pos - i0

    rots = {}
    for bn, qlist in clip_data["rots"].items():
        rots[bn] = qlist[i0].slerp(qlist[i1], t).normalized()

    d0 = clip_data["hips_disp"][i0]
    d1 = clip_data["hips_disp"][i1]
    disp = d0.lerp(d1, t)
    return rots, disp


def ensure_jiggle_addon():
    if "jiggle_physics" not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module="jiggle_physics")


def match_clip_actions():
    found = {}
    for act in list(bpy.data.actions):
        for cname in EXPECTED_CLIPS:
            if act.name == cname or act.name.startswith(cname + "_") or act.name.startswith(cname + "."):
                found[cname] = act
                break
    return found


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
            GLTF_TRANSFORM, "optimize", str(raw_glb), str(out_glb),
            "--compress", "meshopt", "--texture-compress", "webp", "--simplify", "false",
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    raw_glb.unlink(missing_ok=True)


def retarget_clip_onto_action(
    arm,
    action_name: str,
    clip_data: dict,
    target_dur: float,
    spec: dict,
    is_loop: bool,
    damp_yaw: bool = False,
):
    """Replace action_name on arm with retargeted Mixamo motion."""
    H = spec["H"]
    robed = (spec["body"] == "robed")

    # Remove old action if present and create fresh one
    old = bpy.data.actions.get(action_name)
    if old is not None:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name=action_name)
    act.use_fake_user = True
    arm.animation_data.action = act

    # Reset all pose bones to rest
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    arm_world = arm.matrix_world.copy()
    arm_rot = arm_world.to_3x3().normalized()

    # Precompute rest world rotations & T-pose -> A-pose compensation for arms
    rest_world_q = {}
    t_to_a_inv = {}
    for bn, _ in BONE_MAP:
        if bn not in arm.data.bones:
            continue
        b = arm.data.bones[bn]
        rw = (arm_rot @ b.matrix_local.to_3x3()).to_quaternion().normalized()
        rest_world_q[bn] = rw

        if bn in ARM_BONES_R or bn in ARM_BONES_L:
            v_rest = (arm_world @ b.tail_local) - (arm_world @ b.head_local)
            if v_rest.length > 1e-5:
                v_rest.normalize()
                v_tpose = Vector((1.0, 0.0, 0.0)) if bn in ARM_BONES_R else Vector((-1.0, 0.0, 0.0))
                q_ta = v_tpose.rotation_difference(v_rest).normalized()
                t_to_a_inv[bn] = q_ta.inverted()
            else:
                t_to_a_inv[bn] = Quaternion((1.0, 0.0, 0.0, 0.0))

    n_out = max(12, int(round(target_dur * 30.0)))
    # Scale factors for hips displacement
    h_scale = min(H / 1.80, 1.15)
    max_z = 0.085 if is_loop else 0.16
    max_xy = 0.05 if is_loop else 0.22

    # For seamless loop, sample frame 0 once so we can blend tail into frame 0
    rots_0, disp_0 = sample_clip_at_u(clip_data, 0.0)

    # Top-down bone order (already topological in BONE_MAP)
    ordered_bones = [bn for bn, _ in BONE_MAP if bn in arm.pose.bones]

    # Precompute pelvis local-space basis for translation conversion
    pelvis_b = arm.data.bones["pelvis"]
    pelvis_rest_rot_inv = (arm_rot @ pelvis_b.matrix_local.to_3x3()).inverted()

    for fr in range(0, n_out + 1):
        u = fr / float(n_out)
        rots, disp = sample_clip_at_u(clip_data, u)

        # Seamless loop closure over last 12% of Walk
        if is_loop and u > 0.88:
            w = (u - 0.88) / 0.12
            w = w * w * (3.0 - 2.0 * w)  # smoothstep
            for bn in rots:
                rots[bn] = rots[bn].slerp(rots_0[bn], w).normalized()
            disp = disp.lerp(disp_0, w)

        # Return attacks cleanly to neutral X/Y at end
        if not is_loop and u > 0.85:
            w = (u - 0.85) / 0.15
            w = w * w * (3.0 - 2.0 * w)
            disp = Vector((disp.x * (1.0 - w), disp.y * (1.0 - w), disp.z * (1.0 - w)))

        # Apply pelvis translation (scaled & capped)
        dx = max(-max_xy, min(max_xy, disp.x * h_scale))
        dy = max(-max_xy, min(max_xy, disp.y * h_scale))
        dz = max(-max_z, min(max_z, disp.z * h_scale))
        if robed and is_loop:
            dz *= 0.78
        world_disp = Vector((dx, dy, dz))
        local_disp = pelvis_rest_rot_inv @ world_disp
        pb_pelvis = arm.pose.bones["pelvis"]
        pb_pelvis.location = local_disp
        pb_pelvis.keyframe_insert(data_path="location", frame=fr)

        # Solve world-space rotations top-down into each bone's local rotation_quaternion
        solved_world_q = {}
        for bn in ordered_bones:
            dq = rots[bn]

            # Zero-spin yaw damping on wide attacks (e.g. Standing Torch Melee Attack 02)
            if damp_yaw and bn in ("pelvis", "spine", "chest"):
                if bn == "pelvis":
                    dq = damp_quat_z_yaw(dq, factor=0.35, max_deg=26.0)
                elif bn == "spine":
                    dq = damp_quat_z_yaw(dq, factor=0.45, max_deg=34.0)
                else:
                    dq = damp_quat_z_yaw(dq, factor=0.55, max_deg=44.0)

            # Protect robed lower-body skirt & armpit P99 stretch
            if robed:
                if bn in LEG_BONES:
                    dq = scale_quat_angle(dq, 0.78)
                elif bn in ("upperarm_r", "upperarm_l") and not is_loop:
                    # Slightly tame extreme overhead lifts on robed meshes to protect armpit P99
                    dq = scale_quat_angle(dq, 0.84 if action_name == "Slam" else 0.90)

            # Compute desired world orientation of this bone
            if bn in t_to_a_inv:
                target_wq = (dq @ t_to_a_inv[bn] @ rest_world_q[bn]).normalized()
            else:
                target_wq = (dq @ rest_world_q[bn]).normalized()

            solved_world_q[bn] = target_wq

            # Convert target_wq to local pose_bone.rotation_quaternion:
            # Since world_pose_q = parent_world_pose_q * (parent_rest_inv * child_rest) * local_q
            # => local_q = (parent_world_pose_q * parent_rest_inv * child_rest).inv * target_wq
            b = arm.data.bones[bn]
            if b.parent and b.parent.name in solved_world_q:
                parent_wq = solved_world_q[b.parent.name]
                parent_rw = rest_world_q[b.parent.name]
            elif b.parent:
                parent_rw = (arm_rot @ b.parent.matrix_local.to_3x3()).to_quaternion().normalized()
                parent_wq = parent_rw
            else:
                parent_rw = Quaternion((1.0, 0.0, 0.0, 0.0))
                parent_wq = parent_rw

            # Base orientation of child before its own local pose rotation
            base_wq = (parent_wq @ parent_rw.inverted() @ rest_world_q[bn]).normalized()
            local_q = (base_wq.inverted() @ target_wq).normalized()

            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = local_q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)

    return n_out


def bake_jiggle_bones(arm, extra_bones: list[str]):
    """Re-bake Verlet spring jiggle physics on extra cloth/tail bones across all 8 clips."""
    ensure_jiggle_addon()
    if hasattr(bpy.context.scene, "jiggle"):
        bpy.context.scene.jiggle.enable = True
        bpy.context.scene.jiggle.substeps = 2

    jiggle_pbs = []
    for bn in extra_bones:
        if bn not in arm.pose.bones:
            continue
        pb = arm.pose.bones[bn]
        if not hasattr(pb, "jiggle"):
            continue
        pb.jiggle.enable = True
        if bn.startswith("tail"):
            pb.jiggle.stiffness = 0.22
            pb.jiggle.dampening = 0.14
            pb.jiggle.gravity = 0.18
            pb.jiggle.air_drag = 0.08
        elif bn == "cape_01":
            pb.jiggle.stiffness = 0.34
            pb.jiggle.dampening = 0.16
            pb.jiggle.gravity = 0.30
            pb.jiggle.air_drag = 0.10
        elif bn == "cape_02":
            pb.jiggle.stiffness = 0.22
            pb.jiggle.dampening = 0.13
            pb.jiggle.gravity = 0.36
            pb.jiggle.air_drag = 0.12
        elif bn == "cape_03":
            pb.jiggle.stiffness = 0.15
            pb.jiggle.dampening = 0.11
            pb.jiggle.gravity = 0.42
            pb.jiggle.air_drag = 0.14
        else:
            pb.jiggle.stiffness = 0.26
            pb.jiggle.dampening = 0.15
            pb.jiggle.gravity = 0.32
            pb.jiggle.air_drag = 0.10
        jiggle_pbs.append(pb)

    if not jiggle_pbs:
        return

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)

    for cname in EXPECTED_CLIPS:
        act = bpy.data.actions[cname]
        arm.animation_data.action = act
        f0 = int(round(act.frame_range[0]))
        f1 = int(round(act.frame_range[1]))

        # Remove any stale keyframes on jiggle bones first so physics runs fresh
        for fc in list(act.fcurves):
            for pb in jiggle_pbs:
                if f'pose.bones["{pb.name}"]' in fc.data_path:
                    act.fcurves.remove(fc)
                    break

        bpy.context.scene.frame_set(f0)
        bpy.context.view_layer.update()
        if hasattr(bpy.ops.jiggle, "reset"):
            try:
                bpy.ops.jiggle.reset()
            except Exception:
                pass
        for _ in range(8):
            bpy.context.scene.frame_set(f0)
            bpy.context.view_layer.update()

        recorded = {pb.name: [] for pb in jiggle_pbs}
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            for pb in jiggle_pbs:
                recorded[pb.name].append((fr, pb.rotation_quaternion.copy()))

        for pb in jiggle_pbs:
            pb.jiggle.enable = False
        for pb in jiggle_pbs:
            for fr, q in recorded[pb.name]:
                pb.rotation_quaternion = q
                pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
        for pb in jiggle_pbs:
            pb.jiggle.enable = True

    for pb in jiggle_pbs:
        pb.jiggle.enable = False
    if hasattr(bpy.context.scene, "jiggle"):
        bpy.context.scene.jiggle.enable = False


def process_boss(boss_name: str, mixamo_lib: dict):
    spec = BOSS_SPECS[boss_name]
    phys = compute_physics_params(spec)
    arch = spec["arch"]

    src_glb = MONSTERS_DIR / f"{boss_name}.glb"
    tmp_dec = Path(f"/tmp/v523_dec_{boss_name}.glb")
    subprocess.run([GLTF_TRANSFORM, "copy", str(src_glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
    tmp_dec.unlink(missing_ok=True)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Normalize existing 8 action names
    clip_map = match_clip_actions()
    if len(clip_map) != len(EXPECTED_CLIPS):
        raise RuntimeError(f"{boss_name}: expected 8 clips, got {sorted(clip_map.keys())}")
    for cname, act in clip_map.items():
        act.name = cname
        act.use_fake_user = True
    for act in list(bpy.data.actions):
        if act.name not in EXPECTED_CLIPS:
            bpy.data.actions.remove(act)

    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)

    # 1. Walk (all 24 bosses)
    walk_key = "mutant_walk" if boss_name in MUTANT_WALK_BOSSES else "walk"
    retarget_clip_onto_action(
        arm, "Walk", mixamo_lib[walk_key], phys["walk_dur"], spec, is_loop=True, damp_yaw=False
    )

    # 2. Attack (all melee/caster bosses; bow keeps native bow shot)
    atk_key = None
    if arch in ("heavy", "greatsword", "polearm"):
        atk_key = "gs_slash"
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], phys["atk_dur"], spec, is_loop=False, damp_yaw=False
        )
    elif arch in ("dual", "fan", "caster"):
        atk_key = "torch_atk"
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], phys["atk_dur"], spec, is_loop=False, damp_yaw=True
        )

    # 3. Slam (heavy, greatsword, polearm)
    slam_key = None
    if arch in ("heavy", "greatsword", "polearm"):
        slam_key = "down_slam"
        retarget_clip_onto_action(
            arm, "Slam", mixamo_lib[slam_key], phys["slam_dur"], spec, is_loop=False, damp_yaw=False
        )

    # 4. Re-bake Verlet jiggle on extra cloth/tail bones if present
    if spec["extra"]:
        bake_jiggle_bones(arm, spec["extra"])

    # Ensure Idle is active default before export
    arm.animation_data.action = bpy.data.actions["Idle"]
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    dst_glb = OUT_DIR / f"{boss_name}.glb"
    export_and_optimize_glb(dst_glb)
    print(
        f"  [RETARGET] {boss_name:26s} H={spec['H']:.2f}m arch={arch:10s} "
        f"Walk={walk_key}({phys['walk_dur']:.2f}s) Atk={atk_key or 'native'} Slam={slam_key or 'native'} "
        f"jiggle={len(spec['extra'])} -> {dst_glb.stat().st_size // 1024}KB"
    )


def verify_glbs(boss_names: list[str]):
    print(f"\n[v523 QA] Re-importing {len(boss_names)} optimized GLBs ({len(boss_names)*8} clips)...")
    total_clips = 0
    moving_clips = 0
    failures = []
    worst_p99 = 1.0
    worst_boss = ""
    report = {}

    for boss_name in boss_names:
        glb = OUT_DIR / f"{boss_name}.glb"
        tmp_dec = Path(f"/tmp/v523_verify_{boss_name}.glb")
        subprocess.run([GLTF_TRANSFORM, "copy", str(glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
        tmp_dec.unlink(missing_ok=True)

        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        mesh_obj = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))

        arm.data.pose_position = "REST"
        bpy.context.view_layer.update()
        rest_v = np.array([v.co[:] for v in mesh_obj.data.vertices], dtype=np.float32)
        edges = np.array([(e.vertices[0], e.vertices[1]) for e in mesh_obj.data.edges], dtype=np.int32)
        rest_len = np.maximum(np.linalg.norm(rest_v[edges[:, 1]] - rest_v[edges[:, 0]], axis=1), 1e-5)

        arm.data.pose_position = "POSE"
        found = match_clip_actions()
        boss_p99 = 1.0
        boss_p99_clip = ""
        clip_stats = {}

        for cname in EXPECTED_CLIPS:
            total_clips += 1
            act = found.get(cname)
            if act is None:
                failures.append(f"{boss_name}:{cname} MISSING")
                continue
            arm.animation_data.action = act
            f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
            sample_frs = sorted({f0, f0 + (f1 - f0) // 4, f0 + (f1 - f0) // 2, f0 + (3 * (f1 - f0)) // 4, f1})

            bone_pts = {pb.name: [] for pb in arm.pose.bones}
            for fr in sample_frs:
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                for pb in arm.pose.bones:
                    bone_pts[pb.name].append((arm.matrix_world @ pb.head).copy())
                if cname in ("Walk", "Attack", "Slam"):
                    dg = bpy.context.evaluated_depsgraph_get()
                    em = mesh_obj.evaluated_get(dg).to_mesh()
                    cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
                    mesh_obj.evaluated_get(dg).to_mesh_clear()
                    cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
                    ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
                    p99 = float(np.percentile(ratio, 99))
                    if p99 > boss_p99:
                        boss_p99 = p99
                        boss_p99_clip = cname

            spans = [max((p - pts[0]).length for p in pts) for pts in bone_pts.values()]
            mov_n = sum(1 for s in spans if s > 0.005)
            max_span = max(spans) if spans else 0.0
            dur_s = round((f1 - f0) / 30.0, 2)
            clip_stats[cname] = {"dur": dur_s, "mov": mov_n, "span": round(max_span, 3)}
            if mov_n >= 6 and max_span > 0.02:
                moving_clips += 1
            else:
                failures.append(f"{boss_name}:{cname} LOW_MOTION(mov={mov_n},span={max_span:.3f})")

        if boss_p99 > worst_p99:
            worst_p99 = boss_p99
            worst_boss = f"{boss_name}:{boss_p99_clip}"

        report[boss_name] = {
            "kb": glb.stat().st_size // 1024,
            "p99": round(boss_p99, 2),
            "p99_clip": boss_p99_clip,
            "walk_dur": clip_stats.get("Walk", {}).get("dur", 0),
            "atk_dur": clip_stats.get("Attack", {}).get("dur", 0),
            "slam_dur": clip_stats.get("Slam", {}).get("dur", 0),
        }
        print(
            f"  OK {boss_name:26s} {glb.stat().st_size // 1024:4d}KB  P99={boss_p99:.2f}({boss_p99_clip:6s})  "
            f"Walk={clip_stats['Walk']['dur']:.2f}s  Atk={clip_stats['Attack']['dur']:.2f}s  Slam={clip_stats['Slam']['dur']:.2f}s"
        )

    print(f"\n[v523 QA SUMMARY] Moving Clips: {moving_clips}/{total_clips} | Worst P99: {worst_p99:.2f} ({worst_boss})")
    if failures:
        print("FAILURES:", failures)
        raise RuntimeError(f"QA failed: {failures}")
    Path("/tmp/v523_qa_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


def render_qa_sheets(showcase: list[tuple[str, str]]):
    from PIL import Image, ImageDraw

    for clip_name, fracs, out_name in [
        ("Walk",   [0.0, 0.25, 0.50, 0.75], "sheet_walk_mixamo.png"),
        ("Attack", [0.0, 0.30, 0.50, 0.72], "sheet_attack_mixamo.png"),
        ("Slam",   [0.0, 0.32, 0.55, 0.78], "sheet_slam_mixamo.png"),
    ]:
        rows = []
        for boss_name, subtitle in showcase:
            glb = OUT_DIR / f"{boss_name}.glb"
            tmp_dec = Path(f"/tmp/v523_r_{boss_name}.glb")
            subprocess.run([GLTF_TRANSFORM, "copy", str(glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.context.scene.render.fps = 30
            bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
            tmp_dec.unlink(missing_ok=True)

            arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
            act = match_clip_actions()[clip_name]
            arm.animation_data.action = act
            f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))

            scene = bpy.context.scene
            scene.render.engine = "CYCLES"
            scene.cycles.device = "CPU"
            scene.cycles.samples = 12
            scene.cycles.use_denoising = False
            scene.render.resolution_x = 280
            scene.render.resolution_y = 280
            scene.view_settings.view_transform = "Standard"
            scene.view_settings.look = "None"
            scene.world = bpy.data.worlds.new("W")
            scene.world.use_nodes = True
            bg = scene.world.node_tree.nodes.get("Background")
            if bg:
                bg.inputs[0].default_value = (0.12, 0.12, 0.16, 1.0)
                bg.inputs[1].default_value = 1.25

            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1.7, depth=0.04, location=(0, 0, -0.02))
            gnd = bpy.context.active_object
            gmat = bpy.data.materials.new("Floor")
            gmat.use_nodes = True
            gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.19, 0.23, 1.0)
            gnd.data.materials.append(gmat)

            for nm, loc, en in [("Key", (3.0, -3.5, 4.5), 240.0), ("Rim", (-2.5, 2.8, 3.0), 140.0)]:
                ld = bpy.data.lights.new(nm, type="AREA")
                ld.energy = en
                ld.size = 2.0
                lo = bpy.data.objects.new(nm, ld)
                scene.collection.objects.link(lo)
                lo.location = loc
                lo.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

            H = BOSS_SPECS[boss_name]["H"]
            center = Vector((0.0, 0.0, H * 0.48))
            cd = bpy.data.cameras.new("Cam")
            cd.lens = 42.0
            co = bpy.data.objects.new("Cam", cd)
            scene.collection.objects.link(co)
            scene.camera = co
            co.location = center + Vector((2.1 * (H / 2.2), -3.1 * (H / 2.2), 3.6 * (H / 2.2)))
            co.rotation_euler = (center - co.location).to_track_quat("-Z", "Y").to_euler()

            tiles = []
            for idx, u in enumerate(fracs):
                fr = int(round(f0 + u * (f1 - f0)))
                scene.frame_set(fr)
                bpy.context.view_layer.update()
                fp = QA_DIR / f"{boss_name}_{clip_name}_{idx}.png"
                scene.render.filepath = str(fp)
                bpy.ops.render.render(write_still=True)
                tiles.append((fp, f"{int(u * 100)}%"))
            rows.append((subtitle, tiles))

        tw, th = 280, 280
        pad, hdr = 6, 26
        W_img = 4 * tw + 5 * pad
        H_img = len(rows) * (th + hdr) + (len(rows) + 1) * pad
        sheet = Image.new("RGB", (W_img, H_img), (22, 22, 28))
        draw = ImageDraw.Draw(sheet)
        for ri, (subtitle, tiles) in enumerate(rows):
            y0 = pad + ri * (th + hdr + pad)
            draw.text((pad + 4, y0 + 5), f"{clip_name} | {subtitle}", fill=(240, 235, 220))
            for ci, (fp, lbl) in enumerate(tiles):
                x0 = pad + ci * (tw + pad)
                im = Image.open(fp).convert("RGB")
                sheet.paste(im, (x0, y0 + hdr))
                draw.text((x0 + 6, y0 + hdr + 6), lbl, fill=(255, 220, 120))
        out_path = QA_DIR / out_name
        sheet.save(out_path)
        print(f"[v523 RENDER] Saved {out_path}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bosses", nargs="*", default=None, help="Subset of boss names (default: all 24)")
    ap.add_argument("--skip-render", action="store_true")
    args = ap.parse_args(argv)

    boss_list = args.bosses if args.bosses else list(BOSS_SPECS.keys())
    print(f"[v523] Loading 5 Mixamo FBX clips for {len(boss_list)} bosses...")
    mixamo_lib = load_mixamo_library()

    for b in boss_list:
        process_boss(b, mixamo_lib)

    verify_glbs(boss_list)

    if not args.skip_render:
        showcase = [
            ("dokkaebi_boss",   "dokkaebi (2.65m Heavy+5Cloth, MutantWalk+GS+DownSlam)"),
            ("dungeon_furnace", "furnace (2.75m Legged Heavy, MutantWalk+GS+DownSlam)"),
            ("jeoseung_boss",   "jeoseung (2.45m Robed GS+Cape, Walk+GS+DownSlam)"),
            ("gumiho_boss",     "gumiho (2.35m Robed Fan+3Tails, Walk+TorchAtk)"),
        ]
        showcase = [s for s in showcase if s[0] in boss_list]
        if showcase:
            render_qa_sheets(showcase)

    print("[v523] DONE!")


if __name__ == "__main__":
    main()
