"""v525 Playtest-Tuned 192/192 Mixamo Mocap Retargeter across all 24 bosses + Verlet Jiggle + Full QA.

Applies v524 in-game playtest feedback:
  1. Mutant Walking & Mutant Breathing Idle restricted ONLY to dungeon_furnace (화로귀, hunched beast).
     All other 23 upright bosses use Walking.fbx + Great Sword Idle.fbx.
  2. Exact weapon-hand alignment (every single-weapon boss holds its weapon in hand_r [+X]):
     - Left-dominant Mixamo clips (Mutant Swiping, Standing Torch Melee Attack 02) use mirror_x=False
       so Mixamo LeftArm (+X) directly drives Boss upperarm_r/hand_r (+X, weapon hand!).
     - Right-dominant Mixamo clips (Great Sword Slash, Downward Slam, Melee Combo, Draw Arrow) use
       mirror_x=True so Mixamo RightArm (-X) mirrors onto Boss upperarm_r/hand_r (+X, weapon hand!).
  3. Bayonet Stab removed (unfitting thrust); polearm bosses use Great Sword Slash (Attack) + Downward Slam.
  4. Size-tuned Walk parameters (stride, arm swing, torso poise, bob, pendulum tempo) per boss height/width,
     plus Gumiho's graceful Walk profile applied to all 4 female bosses:
     gumiho_boss, dungeon_trial_shadow, dungeon_trial_flame, dungeon_trial_frost.
"""
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "blender"))
from build_v522_sized_native_all24 import BOSS_SPECS, compute_physics_params

GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
MONSTERS_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
FBX_DIR = Path("/working_dir/c_7bf993ac3b5eecd6/user_uploaded_files/ttl=63d/user_uploaded")
OUT_DIR = Path("/tmp/v525_out")
QA_DIR = Path("/tmp/v525_qa")
OUT_DIR.mkdir(parents=True, exist_ok=True)
QA_DIR.mkdir(parents=True, exist_ok=True)

EXPECTED_CLIPS = ("Idle", "Walk", "Attack", "Slam", "Cast", "Stagger", "Hit", "Die")

# Mirrored map (mirror_x=True): Mixamo Right (-X) -> Boss _r (+X, weapon hand)
BONE_MAP_MIRROR = [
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

# Direct world-side map (mirror_x=False): Mixamo Left (+X) -> Boss _r (+X, weapon hand)
BONE_MAP_DIRECT = [
    ("pelvis",     "mixamorig:Hips"),
    ("spine",      "mixamorig:Spine1"),
    ("chest",      "mixamorig:Spine2"),
    ("neck",       "mixamorig:Neck"),
    ("head",       "mixamorig:Head"),
    ("upperarm_r", "mixamorig:LeftArm"),
    ("forearm_r",  "mixamorig:LeftForeArm"),
    ("hand_r",     "mixamorig:LeftHand"),
    ("upperarm_l", "mixamorig:RightArm"),
    ("forearm_l",  "mixamorig:RightForeArm"),
    ("hand_l",     "mixamorig:RightHand"),
    ("thigh_r",    "mixamorig:LeftUpLeg"),
    ("shin_r",     "mixamorig:LeftLeg"),
    ("foot_r",     "mixamorig:LeftFoot"),
    ("thigh_l",    "mixamorig:RightUpLeg"),
    ("shin_l",     "mixamorig:RightLeg"),
    ("foot_l",     "mixamorig:RightFoot"),
]

ARM_BONES_R = {"upperarm_r", "forearm_r", "hand_r"}
ARM_BONES_L = {"upperarm_l", "forearm_l", "hand_l"}
LEG_BONES = {"thigh_r", "shin_r", "foot_r", "thigh_l", "shin_l", "foot_l"}
TORSO_BONES = {"pelvis", "spine", "chest", "neck", "head"}

# Only dungeon_furnace (화로귀) has a hunched beast silhouette suited to Mutant Walk & Mutant Idle
HUNCHED_BOSSES = {"dungeon_furnace"}

# Heavy/Colossal bosses still use Mutant Dying & Mutant Roaring (dramatic heavy collapse & roar)
HEAVY_ROAR_DIE_BOSSES = {
    "dungeon_furnace",
    "dokkaebi_boss",
    "dungeon_vault",
    "dungeon_trial_poison",
    "gnarled_treant_midboss",
    "bell_pagoda_midboss",
    "imugi_king_boss",
}

ROAR_CAST_BOSSES = HEAVY_ROAR_DIE_BOSSES | {
    "dungeon_trial_flash",
    "dungeon_trial_shadow",
    "bamboo_wailer_midboss",
}

# All 4 female bosses -> use Gumiho's graceful Walk profile
FEMALE_BOSSES = {
    "gumiho_boss",
    "dungeon_trial_shadow",
    "dungeon_trial_flame",
    "dungeon_trial_frost",
}

# (filename, mirror_x)
# Left-dominant Mixamo attacks use mirror_x=False so LeftArm (+X) drives Boss hand_r (+X, weapon hand)
MIXAMO_SPECS = {
    "mutant_idle": ("Mutant Breathing Idle.fbx",              True),
    "gs_idle":     ("Great Sword Idle.fbx",                   True),
    "mutant_walk": ("Mutant Walking.fbx",                     True),
    "walk":        ("Walking.fbx",                            True),
    "mutant_swipe":("Mutant Swiping.fbx",                     False),  # LeftArm dominant -> direct to hand_r!
    "gs_slash":    ("Great Sword Slash.fbx",                  True),   # RightArm dominant -> mirrored to hand_r!
    "melee_combo": ("Standing Melee Combo Attack Ver. 2.fbx", True),   # RightArm dominant -> mirrored to hand_r!
    "draw_arrow":  ("Standing Draw Arrow.fbx",                True),   # LeftArm holds bow (hand_l), RightArm draws (hand_r)!
    "torch_atk":   ("Standing Torch Melee Attack 02.fbx",     False),  # LeftArm dominant -> direct to hand_r!
    "down_slam":   ("Standing Melee Attack Downward.fbx",     True),   # RightArm dominant -> mirrored to hand_r!
    "magic_2h":    ("Standing 2H Magic Attack 01.fbx",        True),
    "mutant_roar": ("Mutant Roaring.fbx",                     True),
    "dizzy":       ("Dizzy Idle.fbx",                         True),
    "hit_small":   ("Standing React Small From Headshot.fbx", True),
    "mutant_die":  ("Mutant Dying.fbx",                       True),
    "react_die":   ("Standing React Death Right.fbx",         True),
}


def mirror_quat_x(q: Quaternion) -> Quaternion:
    return Quaternion((q.w, q.x, -q.y, -q.z)).normalized()


def damp_quat_z_yaw(q: Quaternion, factor: float = 0.5, max_deg: float = 36.0) -> Quaternion:
    e = q.to_euler("XYZ")
    z = e.z * factor
    lim = math.radians(max_deg)
    e.z = max(-lim, min(lim, z))
    return e.to_quaternion().normalized()


def scale_quat_angle(q: Quaternion, scale: float) -> Quaternion:
    return Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, scale).normalized()


def load_mixamo_library():
    lib = {}
    for key, (fname, mirror_x) in MIXAMO_SPECS.items():
        fpath = FBX_DIR / fname
        if not fpath.exists():
            raise FileNotFoundError(f"Missing Mixamo FBX: {fpath}")
        bmap = BONE_MAP_MIRROR if mirror_x else BONE_MAP_DIRECT

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        bpy.ops.import_scene.fbx(filepath=str(fpath))
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        act = arm.animation_data.action
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))

        arm_world = arm.matrix_world.copy()
        arm_rot = arm_world.to_3x3().normalized()

        rest_rot_inv = {}
        for _, src_bn in bmap:
            b = arm.data.bones[src_bn]
            r_rest = (arm_rot @ b.matrix_local.to_3x3()).to_quaternion().normalized()
            rest_rot_inv[src_bn] = r_rest.inverted()

        hips_rest_pos = arm_world @ arm.data.bones["mixamorig:Hips"].head_local
        frames_rot = {boss_bn: [] for boss_bn, _ in bmap}
        frames_hips_disp = []

        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            for boss_bn, src_bn in bmap:
                pb = arm.pose.bones[src_bn]
                r_pose = (arm_rot @ pb.matrix.to_3x3()).to_quaternion().normalized()
                dq = (r_pose @ rest_rot_inv[src_bn]).normalized()
                dq_out = mirror_quat_x(dq) if mirror_x else dq
                if frames_rot[boss_bn] and dq_out.dot(frames_rot[boss_bn][-1]) < 0.0:
                    dq_out = -dq_out
                frames_rot[boss_bn].append(dq_out)

            hp = arm_world @ arm.pose.bones["mixamorig:Hips"].head
            disp = hp - hips_rest_pos
            if mirror_x:
                frames_hips_disp.append(Vector((-disp.x, disp.y, disp.z)))
            else:
                frames_hips_disp.append(Vector((disp.x, disp.y, disp.z)))

        if key in ("walk", "mutant_walk", "mutant_idle", "gs_idle", "dizzy"):
            mx = sum(v.x for v in frames_hips_disp) / len(frames_hips_disp)
            my = sum(v.y for v in frames_hips_disp) / len(frames_hips_disp)
            mz = sum(v.z for v in frames_hips_disp) / len(frames_hips_disp)
            frames_hips_disp = [Vector((v.x - mx, v.y - my, v.z - mz)) for v in frames_hips_disp]
        else:
            v0 = frames_hips_disp[0].copy()
            frames_hips_disp = [Vector((v.x - v0.x, v.y - v0.y, v.z - v0.z)) for v in frames_hips_disp]

        lib[key] = {
            "n_frames": len(frames_hips_disp),
            "rots": frames_rot,
            "hips_disp": frames_hips_disp,
            "mirror_x": mirror_x,
        }
        print(f"  [MIXAMO] {key:14s} mirror={str(mirror_x):5s} ({fname}) frames={len(frames_hips_disp)}")
    return lib


def sample_clip_at_u(clip_data: dict, u: float):
    n = clip_data["n_frames"]
    pos = max(0.0, min(1.0, u)) * (n - 1)
    i0 = int(math.floor(pos))
    i1 = min(n - 1, i0 + 1)
    t = pos - i0
    rots = {bn: qlist[i0].slerp(qlist[i1], t).normalized() for bn, qlist in clip_data["rots"].items()}
    disp = clip_data["hips_disp"][i0].lerp(clip_data["hips_disp"][i1], t)
    return rots, disp


def compute_walk_tuning(boss_name: str, spec: dict, phys: dict) -> dict:
    """Compute natural size- & silhouette-tuned Walk parameters for each boss."""
    eff_H = spec["eff_H"]
    W = spec["W"]
    robed = (spec["body"] == "robed")

    if boss_name in HUNCHED_BOSSES:
        # 화로귀: hunched beastly stomp (Mutant Walking)
        return {
            "clip": "mutant_walk",
            "dur": phys["walk_dur"],
            "leg_scale": 0.92,
            "arm_scale": 0.90,
            "torso_scale": 0.92,
            "bob_scale": 0.90,
        }

    if boss_name in FEMALE_BOSSES:
        # Gumiho graceful walk profile applied to all 4 female bosses
        dur = round(max(1.12, min(1.22, 1.19 * math.sqrt(eff_H / 2.35))), 2)
        return {
            "clip": "walk",
            "dur": dur,
            "leg_scale": 0.76,
            "arm_scale": 0.78,
            "torso_scale": 0.80,
            "bob_scale": 0.72,
        }

    # Upright male / monster / knight / monk bosses: scale stride, poise, and bob smoothly by size
    # sz: 0.0 (1.64m compact) -> 1.0 (2.95m colossal)
    sz = max(0.0, min(1.0, (eff_H - 1.64) / 1.31))
    wide = max(0.0, min(1.0, (W - 1.25) / 0.65))

    # Deliberate grounded tempo for giants, crisp nimble tempo for compact bosses
    dur = round(max(0.94, min(1.34, phys["walk_dur"] * (1.0 + 0.04 * sz))), 2)

    # Larger or wider bosses take controlled grounded strides instead of jaunty human swings
    leg_scale = (0.86 - 0.14 * sz - 0.05 * wide) * (0.90 if robed else 1.00)
    arm_scale = 0.88 - 0.14 * sz - 0.06 * wide
    torso_scale = 0.88 - 0.14 * sz
    bob_scale = (0.88 - 0.16 * sz) * (0.82 if robed else 1.00)

    return {
        "clip": "walk",
        "dur": dur,
        "leg_scale": round(leg_scale, 3),
        "arm_scale": round(arm_scale, 3),
        "torso_scale": round(torso_scale, 3),
        "bob_scale": round(bob_scale, 3),
    }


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
    *,
    u_start: float = 0.0,
    u_end: float = 1.0,
    is_loop: bool = False,
    is_death: bool = False,
    rezero_yaw: bool = False,
    damp_yaw: bool = False,
    arm_scale_robed: float = 0.90,
    leg_scale: float = None,
    arm_scale: float = None,
    torso_scale: float = None,
    bob_scale: float = 1.0,
):
    H = spec["H"]
    robed = (spec["body"] == "robed")

    old = bpy.data.actions.get(action_name)
    if old is not None:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name=action_name)
    act.use_fake_user = True
    arm.animation_data.action = act

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    arm_world = arm.matrix_world.copy()
    arm_rot = arm_world.to_3x3().normalized()

    rest_world_q = {}
    t_to_a_inv = {}
    ordered_bones = [bn for bn, _ in BONE_MAP_MIRROR if bn in arm.pose.bones]
    for bn in ordered_bones:
        b = arm.data.bones[bn]
        rw = (arm_rot @ b.matrix_local.to_3x3()).to_quaternion().normalized()
        rest_world_q[bn] = rw
        if bn in ARM_BONES_R or bn in ARM_BONES_L:
            v_rest = (arm_world @ b.tail_local) - (arm_world @ b.head_local)
            if v_rest.length > 1e-5:
                v_rest.normalize()
                v_tpose = Vector((1.0, 0.0, 0.0)) if bn in ARM_BONES_R else Vector((-1.0, 0.0, 0.0))
                t_to_a_inv[bn] = v_tpose.rotation_difference(v_rest).normalized().inverted()
            else:
                t_to_a_inv[bn] = Quaternion((1.0, 0.0, 0.0, 0.0))

    n_out = max(12, int(round(target_dur * 30.0)))
    h_scale = min(H / 1.80, 1.15)
    if is_death:
        max_z = 1.25 * h_scale
        max_xy = 1.40 * h_scale
    elif is_loop:
        max_z = 0.075
        max_xy = 0.042
    else:
        max_z = 0.17
        max_xy = 0.24

    rots_0, disp_0 = sample_clip_at_u(clip_data, u_start)
    yaw_fix_q = Quaternion((1.0, 0.0, 0.0, 0.0))
    if rezero_yaw:
        yaw0 = rots_0["pelvis"].to_euler("XYZ").z
        yaw_fix_q = Quaternion((0.0, 0.0, 1.0), -yaw0)
        rots_0 = {bn: (yaw_fix_q @ q).normalized() for bn, q in rots_0.items()}
        disp_0 = yaw_fix_q @ disp_0

    pelvis_b = arm.data.bones["pelvis"]
    pelvis_rest_rot_inv = (arm_rot @ pelvis_b.matrix_local.to_3x3()).inverted()

    for fr in range(0, n_out + 1):
        frac = fr / float(n_out)
        u = u_start + frac * (u_end - u_start)
        rots, disp = sample_clip_at_u(clip_data, u)

        if rezero_yaw:
            rots = {bn: (yaw_fix_q @ q).normalized() for bn, q in rots.items()}
            disp = yaw_fix_q @ disp

        if is_loop and frac > 0.88:
            w = (frac - 0.88) / 0.12
            w = w * w * (3.0 - 2.0 * w)
            for bn in rots:
                rots[bn] = rots[bn].slerp(rots_0[bn], w).normalized()
            disp = disp.lerp(disp_0, w)

        if (not is_loop) and (not is_death) and frac > 0.85:
            w = (frac - 0.85) / 0.15
            w = w * w * (3.0 - 2.0 * w)
            disp = Vector((disp.x * (1.0 - w), disp.y * (1.0 - w), disp.z * (1.0 - w)))

        dx = max(-max_xy, min(max_xy, disp.x * h_scale * bob_scale))
        dy = max(-max_xy, min(max_xy, disp.y * h_scale * bob_scale))
        dz = max(-max_z, min(max_z, disp.z * h_scale * bob_scale))
        pb_pelvis = arm.pose.bones["pelvis"]
        pb_pelvis.location = pelvis_rest_rot_inv @ Vector((dx, dy, dz))
        pb_pelvis.keyframe_insert(data_path="location", frame=fr)

        solved_world_q = {}
        for bn in ordered_bones:
            dq = rots[bn]

            if damp_yaw and bn in ("pelvis", "spine", "chest"):
                if bn == "pelvis":
                    dq = damp_quat_z_yaw(dq, factor=0.35, max_deg=28.0)
                elif bn == "spine":
                    dq = damp_quat_z_yaw(dq, factor=0.45, max_deg=36.0)
                else:
                    dq = damp_quat_z_yaw(dq, factor=0.55, max_deg=46.0)

            # Fine-grained Walk / size-tuning scales
            if torso_scale is not None and bn in TORSO_BONES:
                dq = scale_quat_angle(dq, torso_scale)
            if leg_scale is not None and bn in LEG_BONES:
                dq = scale_quat_angle(dq, leg_scale)
            elif robed and not is_death and bn in LEG_BONES:
                dq = scale_quat_angle(dq, 0.78)

            if arm_scale is not None and (bn in ARM_BONES_R or bn in ARM_BONES_L):
                # Scale relative to the A-pose rest, not T-pose!
                # First convert dq into boss-rest delta, scale it, then apply to rest_world_q
                boss_dq = (dq @ t_to_a_inv[bn]).normalized()
                boss_dq = scale_quat_angle(boss_dq, arm_scale)
                target_wq = (boss_dq @ rest_world_q[bn]).normalized()
            elif bn in t_to_a_inv:
                if robed and not is_death and (bn in ("upperarm_r", "upperarm_l")) and not is_loop:
                    boss_dq = (dq @ t_to_a_inv[bn]).normalized()
                    boss_dq = scale_quat_angle(boss_dq, arm_scale_robed)
                    target_wq = (boss_dq @ rest_world_q[bn]).normalized()
                else:
                    target_wq = (dq @ t_to_a_inv[bn] @ rest_world_q[bn]).normalized()
            else:
                target_wq = (dq @ rest_world_q[bn]).normalized()

            solved_world_q[bn] = target_wq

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

            base_wq = (parent_wq @ parent_rw.inverted() @ rest_world_q[bn]).normalized()
            local_q = (base_wq.inverted() @ target_wq).normalized()

            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = local_q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)

    return n_out


def bake_jiggle_bones(arm, extra_bones: list[str]):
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
            pb.jiggle.stiffness, pb.jiggle.dampening, pb.jiggle.gravity, pb.jiggle.air_drag = 0.22, 0.14, 0.18, 0.08
        elif bn == "cape_01":
            pb.jiggle.stiffness, pb.jiggle.dampening, pb.jiggle.gravity, pb.jiggle.air_drag = 0.34, 0.16, 0.30, 0.10
        elif bn == "cape_02":
            pb.jiggle.stiffness, pb.jiggle.dampening, pb.jiggle.gravity, pb.jiggle.air_drag = 0.22, 0.13, 0.36, 0.12
        elif bn == "cape_03":
            pb.jiggle.stiffness, pb.jiggle.dampening, pb.jiggle.gravity, pb.jiggle.air_drag = 0.15, 0.11, 0.42, 0.14
        else:
            pb.jiggle.stiffness, pb.jiggle.dampening, pb.jiggle.gravity, pb.jiggle.air_drag = 0.26, 0.15, 0.32, 0.10
        jiggle_pbs.append(pb)

    if not jiggle_pbs:
        return

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)

    for cname in EXPECTED_CLIPS:
        act = bpy.data.actions[cname]
        arm.animation_data.action = act
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))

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
    size_t = math.sqrt(spec["eff_H"] / 2.15)
    is_hunched = boss_name in HUNCHED_BOSSES
    is_heavy_die = boss_name in HEAVY_ROAR_DIE_BOSSES

    src_glb = MONSTERS_DIR / f"{boss_name}.glb"
    tmp_dec = Path(f"/tmp/v525_dec_{boss_name}.glb")
    subprocess.run([GLTF_TRANSFORM, "copy", str(src_glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
    tmp_dec.unlink(missing_ok=True)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
    else:
        arm.animation_data_create()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    # 1. Idle (Mutant Breathing Idle ONLY on 화로귀 dungeon_furnace; upright Great Sword Idle on all other 23)
    if is_hunched:
        idle_key = "mutant_idle"
        retarget_clip_onto_action(
            arm, "Idle", mixamo_lib[idle_key], round(2.35 * size_t, 2), spec,
            u_start=0.0, u_end=0.60, is_loop=True,
        )
    else:
        idle_key = "gs_idle"
        retarget_clip_onto_action(
            arm, "Idle", mixamo_lib[idle_key], round(1.95 * size_t, 2), spec,
            u_start=0.0, u_end=1.0, is_loop=True, rezero_yaw=True,
        )

    # 2. Walk (size-tuned upright Walk; Mutant Walk ONLY on 화로귀; Gumiho graceful Walk on all 4 female bosses)
    wt = compute_walk_tuning(boss_name, spec, phys)
    walk_key = wt["clip"]
    retarget_clip_onto_action(
        arm, "Walk", mixamo_lib[walk_key], wt["dur"], spec,
        is_loop=True,
        leg_scale=wt["leg_scale"],
        arm_scale=wt["arm_scale"],
        torso_scale=wt["torso_scale"],
        bob_scale=wt["bob_scale"],
    )

    # 3. Attack (ALL single-weapon bosses swing hand_r [+X] weapon hand! Bayonet Stab removed!)
    if arch == "heavy":
        atk_key = "mutant_swipe"  # mirror_x=False -> LeftArm (+X) drives hand_r (+X, weapon hand!)
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], round(phys["atk_dur"] * 1.05, 2), spec,
            u_start=0.0, u_end=0.80, damp_yaw=True, arm_scale_robed=0.88,
        )
    elif arch in ("greatsword", "polearm"):
        atk_key = "gs_slash"  # mirror_x=True -> RightArm (-X) mirrors to hand_r (+X, weapon hand!)
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], phys["atk_dur"], spec,
            arm_scale_robed=0.90,
        )
    elif arch == "dual":
        atk_key = "melee_combo"
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], round(phys["atk_dur"] * 1.15, 2), spec,
            u_start=0.0, u_end=0.55, damp_yaw=True, arm_scale_robed=0.80,
        )
    elif arch == "bow":
        atk_key = "draw_arrow"
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], phys["atk_dur"], spec,
            rezero_yaw=True, arm_scale_robed=0.90,
        )
    else:  # fan / caster -> torch_atk (mirror_x=False -> LeftArm (+X) drives hand_r (+X, weapon hand!))
        atk_key = "torch_atk"
        retarget_clip_onto_action(
            arm, "Attack", mixamo_lib[atk_key], phys["atk_dur"], spec,
            damp_yaw=True, arm_scale_robed=0.88,
        )

    # 4. Slam
    if arch in ("heavy", "greatsword", "polearm"):
        slam_key = "down_slam"  # mirror_x=True -> RightArm (-X) mirrors to hand_r (+X, weapon hand!)
        retarget_clip_onto_action(
            arm, "Slam", mixamo_lib[slam_key], phys["slam_dur"], spec,
            arm_scale_robed=0.86,
        )
    elif arch == "dual":
        slam_key = "melee_combo"
        retarget_clip_onto_action(
            arm, "Slam", mixamo_lib[slam_key], round(phys["slam_dur"] * 1.20, 2), spec,
            u_start=0.0, u_end=0.82, damp_yaw=True, arm_scale_robed=0.80,
        )
    elif arch == "bow":
        slam_key = "draw_arrow"
        retarget_clip_onto_action(
            arm, "Slam", mixamo_lib[slam_key], round(phys["slam_dur"] * 1.05, 2), spec,
            rezero_yaw=True, arm_scale_robed=0.90,
        )
    else:
        slam_key = "magic_2h"
        retarget_clip_onto_action(
            arm, "Slam", mixamo_lib[slam_key], round(phys["slam_dur"] * 1.10, 2), spec,
            rezero_yaw=True, arm_scale_robed=0.86,
        )

    # 5. Cast
    if boss_name in ROAR_CAST_BOSSES:
        cast_key = "mutant_roar"
        retarget_clip_onto_action(
            arm, "Cast", mixamo_lib[cast_key], round(phys["cast_dur"] * 1.18, 2), spec,
            u_start=0.04, u_end=0.68, arm_scale_robed=0.88,
        )
    else:
        cast_key = "magic_2h"
        retarget_clip_onto_action(
            arm, "Cast", mixamo_lib[cast_key], round(phys["cast_dur"] * 1.08, 2), spec,
            rezero_yaw=True, arm_scale_robed=0.86,
        )

    # 6. Stagger
    retarget_clip_onto_action(
        arm, "Stagger", mixamo_lib["dizzy"], round(1.50 * size_t, 2), spec,
        u_start=0.0, u_end=0.50, is_loop=True,
    )

    # 7. Hit
    retarget_clip_onto_action(
        arm, "Hit", mixamo_lib["hit_small"], round(max(0.42, min(0.58, 0.48 * size_t)), 2), spec,
        rezero_yaw=True,
    )

    # 8. Die
    die_key = "mutant_die" if is_heavy_die else "react_die"
    retarget_clip_onto_action(
        arm, "Die", mixamo_lib[die_key], round((1.85 if is_heavy_die else 1.65) * size_t, 2), spec,
        is_death=True, rezero_yaw=(not is_heavy_die),
    )

    if spec["extra"]:
        bake_jiggle_bones(arm, spec["extra"])

    arm.animation_data.action = bpy.data.actions["Idle"]
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    dst_glb = OUT_DIR / f"{boss_name}.glb"
    export_and_optimize_glb(dst_glb)
    tag = "FEMALE" if boss_name in FEMALE_BOSSES else ("HUNCH " if is_hunched else "UPRGHT")
    print(
        f"  [v525] {boss_name:26s} [{tag}] {arch:10s} Walk={walk_key:11s}({wt['dur']:.2f}s,L={wt['leg_scale']:.2f},A={wt['arm_scale']:.2f}) "
        f"Atk={atk_key:12s} -> {dst_glb.stat().st_size // 1024}KB"
    )


def verify_glbs(boss_names: list[str]):
    print(f"\n[v525 QA] Re-importing {len(boss_names)} optimized GLBs ({len(boss_names)*8} clips)...")
    total_clips = 0
    moving_clips = 0
    failures = []
    worst_p99 = 1.0
    worst_boss = ""
    report = {}

    for boss_name in boss_names:
        glb = OUT_DIR / f"{boss_name}.glb"
        tmp_dec = Path(f"/tmp/v525_verify_{boss_name}.glb")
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
                if cname in ("Walk", "Attack", "Slam", "Cast"):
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
            "clips": {k: v["dur"] for k, v in clip_stats.items()},
        }
        print(
            f"  OK {boss_name:26s} {glb.stat().st_size // 1024:4d}KB  P99={boss_p99:.2f}({boss_p99_clip:6s})  "
            f"Walk={clip_stats['Walk']['dur']:.2f}s  Atk={clip_stats['Attack']['dur']:.2f}s"
        )

    print(f"\n[v525 QA SUMMARY] Moving Clips: {moving_clips}/{total_clips} | Worst P99: {worst_p99:.2f} ({worst_boss})")
    if failures:
        print("FAILURES:", failures)
        raise RuntimeError(f"QA failed: {failures}")
    Path("/tmp/v525_qa_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bosses", nargs="*", default=None)
    args = ap.parse_args(argv)

    boss_list = args.bosses if args.bosses else list(BOSS_SPECS.keys())
    print(f"[v525] Loading 16 Mixamo FBX clips for {len(boss_list)} bosses...")
    mixamo_lib = load_mixamo_library()

    for b in boss_list:
        process_boss(b, mixamo_lib)

    verify_glbs(boss_list)
    print("[v525] ALL 192 CLIPS COMPLETE!")


if __name__ == "__main__":
    main()
