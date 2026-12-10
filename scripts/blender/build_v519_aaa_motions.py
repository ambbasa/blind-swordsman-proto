"""v519 AAA Full-Body Motion Overhaul Pipeline (Headless Blender 4.2 + Mesh2Motion + Jiggle Physics).

Replaces procedural boss keyframes across ALL 24 bosses (192 clips total) with:
  1. Weapon-matched real human mocap from scottpetrovic/mesh2motion-app (/tmp/m2m_mocap_raw/*.glb)
  2. Evaluated POSE-space world-direction retargeting in pure QUATERNION mode:
     - X-mirror (M2M -X right hand -> Boss +X weapon hand_r; M2M +X left hand -> Boss -X hand_l)
     - Shared -Y forward facing (zero backward-swing flip)
     - 3-segment spine cascade (pelvis -> spine -> chest) + head target lock
     - Real kinetic weight transfer (pelvis vertical knee-dip + subtle forward lunge + Die ground drop)
     - Seamless loop cross-fade on Idle & Walk
     - Adaptive leg blend (legged/armored vs long-robed bosses) + automatic P99 <= 2.60 safety guard
  3. Real Verlet spring secondary motion via naelstrof/blender-jiggle-physics:
     - gumiho_boss: all 3 tail bones (tail_mid, tail_l, tail_r)
     - Showcase cloaked bosses: smooth-weighted cape_back secondary bone anchored at true waist height
       (z_min + 0.48 * mesh_height) with automatic P99 guard
  4. Strict quantitative QA (re-import verification of 8/8 moving clips, forward hand reach, P99 <= 2.65)
     + Cycles CPU 4-frame progression contact sheets.
"""
import argparse
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
MOCAP_DIR = Path("/tmp/m2m_mocap_raw")
OUT_DIR = Path("/tmp/v519_out")
QA_DIR = Path("/tmp/v519_qa")
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"

CLIPS_ORDER = ("Idle", "Walk", "Attack", "Slam", "Cast", "Stagger", "Hit", "Die")

# ---------------------------------------------------------------------------
# 1. Exact 7 Weapon Archetypes -> 8-Clip Mesh2Motion Mocap Recipes
#    (Every clip verified dynamic — zero static hold poses!)
# ---------------------------------------------------------------------------
ARCHETYPE_RECIPES = {
    "heavy": {
        "Idle":    "idle-sword.glb",
        "Walk":    "walk-large.glb",
        "Attack":  "two-handed-horizontal-swing.glb",
        "Slam":    "two-handed-overhead-slam.glb",
        "Cast":    "attack-ground-pound.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-knockback.glb",
        "Die":     "death-b.glb",
    },
    "greatsword": {
        "Idle":    "idle-sword.glb",
        "Walk":    "walk-cautious.glb",
        "Attack":  "sword-regular-a.glb",
        "Slam":    "sword-attack-air-vertical.glb",
        "Cast":    "power-burst.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-chest.glb",
        "Die":     "death-a.glb",
    },
    "dual": {
        "Idle":    "fighting-idle.glb",
        "Walk":    "walk-stealth.glb",
        "Attack":  "dual-wield-combo.glb",
        "Slam":    "dual-wield-cross-slash.glb",
        "Cast":    "dagger-stab.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-head.glb",
        "Die":     "death-c.glb",
    },
    "polearm": {
        "Idle":    "fighting-idle.glb",
        "Walk":    "walk-formal.glb",
        "Attack":  "staff-combo.glb",
        "Slam":    "two-handed-overhead-slam.glb",
        "Cast":    "spear-thrust.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-chest.glb",
        "Die":     "death-d.glb",
    },
    "bow": {
        "Idle":    "fighting-idle.glb",
        "Walk":    "walk-cautious.glb",
        "Attack":  "bow-pull.glb",
        "Slam":    "two-hand-blast.glb",
        "Cast":    "power-burst.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-chest.glb",
        "Die":     "death-a.glb",
    },
    "fan": {
        "Idle":    "spell-simple-idle.glb",
        "Walk":    "walk-female.glb",
        "Attack":  "dual-wield-cross-slash.glb",
        "Slam":    "two-hand-blast.glb",
        "Cast":    "spell-simple-shoot.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-head.glb",
        "Die":     "death-c.glb",
    },
    "caster": {
        "Idle":    "spell-simple-idle.glb",
        "Walk":    "walk-formal.glb",
        "Attack":  "one-hand-slash-combo.glb",
        "Slam":    "two-hand-blast.glb",
        "Cast":    "power-up.glb",
        "Stagger": "dizzy.glb",
        "Hit":     "hit-chest.glb",
        "Die":     "death-b.glb",
    },
}

# Exact 24-boss configuration verified against v2/js/weapons3d.js & visual silhouettes
BOSS_CONFIG = {
    # Heavy (4)
    "dokkaebi_boss":             {"arch": "heavy",      "body": "robed",  "jiggle": "cape"},
    "bell_pagoda_midboss":       {"arch": "heavy",      "body": "robed",  "jiggle": None},
    "dungeon_vault":             {"arch": "heavy",      "body": "legged", "jiggle": None},
    "dungeon_furnace":           {"arch": "heavy",      "body": "legged", "jiggle": None},
    # Greatsword / Scythe (5)
    "gate_wraith_midboss":       {"arch": "greatsword", "body": "robed",  "jiggle": "cape"},
    "abyss_warden_midboss":      {"arch": "greatsword", "body": "robed",  "jiggle": "cape"},
    "jeoseung_boss":             {"arch": "greatsword", "body": "robed",  "jiggle": "cape"},
    "gnarled_treant_midboss":    {"arch": "greatsword", "body": "legged", "jiggle": None},
    "dungeon_trial_poison":      {"arch": "greatsword", "body": "robed",  "jiggle": None},
    # Dual-Wield (3)
    "bamboo_wailer_midboss":     {"arch": "dual",       "body": "robed",  "jiggle": "cape"},
    "dungeon_trial_flash":       {"arch": "dual",       "body": "legged", "jiggle": None},
    "dungeon_trial_shadow":      {"arch": "dual",       "body": "legged", "jiggle": None},
    # Polearm / Glaive / Trident / Spear / Staff / Oar (7)
    "obsidian_general_midboss":  {"arch": "polearm",    "body": "robed",  "jiggle": "cape"},
    "imugi_king_boss":           {"arch": "polearm",    "body": "legged", "jiggle": None},
    "bloodstone_priest_midboss": {"arch": "polearm",    "body": "robed",  "jiggle": None},
    "ash_gatekeeper_midboss":    {"arch": "polearm",    "body": "robed",  "jiggle": None},
    "bone_ferryman_midboss":     {"arch": "polearm",    "body": "robed",  "jiggle": None},
    "frost_monk_midboss":        {"arch": "polearm",    "body": "robed",  "jiggle": None},
    "dungeon_archive":           {"arch": "polearm",    "body": "robed",  "jiggle": None},
    # Bow (1)
    "bloodmoon_archer_midboss":  {"arch": "bow",        "body": "robed",  "jiggle": "cape"},
    # Fan (2)
    "gumiho_boss":               {"arch": "fan",        "body": "robed",  "jiggle": "tails"},
    "dungeon_trial_flame":       {"arch": "fan",        "body": "robed",  "jiggle": None},
    # Caster / Lantern / Frost Scythe+Crystal (2)
    "oblivion_oar_midboss":      {"arch": "caster",     "body": "robed",  "jiggle": None},
    "dungeon_trial_frost":       {"arch": "caster",     "body": "robed",  "jiggle": None},
}


def ensure_jiggle_addon():
    if "jiggle_physics" not in bpy.context.preferences.addons:
        try:
            bpy.ops.preferences.addon_enable(module="jiggle_physics")
        except Exception as e:
            print(f"[WARN] Could not enable jiggle_physics addon: {e}")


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


# ---------------------------------------------------------------------------
# 2. Sample & Cache Mesh2Motion Mocap Library in Evaluated POSE Space
# ---------------------------------------------------------------------------
LIMB_MAP = [
    ("upperarm_r", "upperarm_r"),
    ("lowerarm_r", "forearm_r"),
    ("hand_r",     "hand_r"),
    ("upperarm_l", "upperarm_l"),
    ("lowerarm_l", "forearm_l"),
    ("hand_l",     "hand_l"),
    ("thigh_r",    "thigh_r"),
    ("calf_r",     "shin_r"),
    ("thigh_l",    "thigh_l"),
    ("calf_l",     "shin_l"),
]


def sample_mocap_file(glb_path: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    act = bpy.data.actions[0]
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])

    bpy.context.scene.frame_set(f0)
    bpy.context.view_layer.update()

    def sh_yaw():
        l_sh = arm.matrix_world @ arm.pose.bones["upperarm_l"].head
        r_sh = arm.matrix_world @ arm.pose.bones["upperarm_r"].head
        v = l_sh - r_sh
        return math.atan2(v.y, v.x)

    def hip_yaw():
        l_h = arm.matrix_world @ arm.pose.bones["thigh_l"].head
        r_h = arm.matrix_world @ arm.pose.bones["thigh_r"].head
        v = l_h - r_h
        return math.atan2(v.y, v.x)

    def spine_pitch_roll():
        p0 = arm.matrix_world @ arm.pose.bones["pelvis"].head
        p1 = arm.matrix_world @ arm.pose.bones["spine_03"].tail
        v = (p1 - p0).normalized()
        pitch = math.atan2(-v.y, max(0.12, v.z))
        roll = math.atan2(v.x, max(0.12, v.z))
        return pitch, roll

    p0_ref = arm.matrix_world @ arm.pose.bones["pelvis"].head
    ref_pelvis_z = max(0.85, p0_ref.z)
    ref_pelvis_y = p0_ref.y
    ref_pelvis_x = p0_ref.x

    frames = []
    for fr in range(f0, f1 + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()

        sy = (sh_yaw() + math.pi) % (2 * math.pi) - math.pi
        hy = (hip_yaw() + math.pi) % (2 * math.pi) - math.pi
        sp, sr = spine_pitch_roll()

        pel_pos = arm.matrix_world @ arm.pose.bones["pelvis"].head
        dz = pel_pos.z - ref_pelvis_z
        dy = pel_pos.y - ref_pelvis_y
        dx = -(pel_pos.x - ref_pelvis_x)

        dirs = {}
        for s_bn, d_bn in LIMB_MAP:
            pb = arm.pose.bones.get(s_bn)
            if not pb:
                continue
            h = arm.matrix_world @ pb.head
            t = arm.matrix_world @ pb.tail
            d = (t - h).normalized()
            dirs[d_bn] = (-d.x, d.y, d.z)

        hd = arm.pose.bones.get("head")
        head_dir = (0.0, 0.0, 1.0)
        if hd:
            h = arm.matrix_world @ hd.head
            t = arm.matrix_world @ hd.tail
            d = (t - h).normalized()
            head_dir = (-d.x, d.y, d.z)

        frames.append({
            "frame": fr,
            "sh_yaw": -sy,
            "hip_yaw": -hy,
            "pitch": sp,
            "roll": -sr,
            "pel_dx": dx,
            "pel_dy": dy,
            "pel_dz": dz,
            "dirs": dirs,
            "head_dir": head_dir,
        })
    return frames


def load_or_build_mocap_cache(needed_files):
    cache_path = Path("/tmp/v519_mocap_cache.json")
    cache = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text())
        except Exception:
            cache = {}
    dirty = False
    for fn in sorted(needed_files):
        if fn in cache:
            continue
        p = MOCAP_DIR / fn
        if not p.exists():
            raise FileNotFoundError(f"Missing mocap GLB: {p}")
        print(f"  [MOCAP SAMPLE] {fn} ...", flush=True)
        cache[fn] = sample_mocap_file(p)
        dirty = True
    if dirty:
        cache_path.write_text(json.dumps(cache))
    return cache


# ---------------------------------------------------------------------------
# 3. Inject Smooth-Weighted cape_back Secondary Bone (True Waist-Height Anchor)
# ---------------------------------------------------------------------------
def inject_cape_bone(arm, mesh_obj):
    """Add a single tear-free cape_back bone parented to pelvis with smooth gradient weights
    on rear lower cloak/hem vertices (+Y behind torso, z from 3% to 48% of true mesh height).
    """
    if "cape_back" in arm.data.bones:
        return True

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    verts_w = np.array([(mesh_obj.matrix_world @ v.co)[:] for v in mesh_obj.data.vertices], dtype=np.float32)
    z_min, z_max = float(verts_w[:, 2].min()), float(verts_w[:, 2].max())
    height = max(0.8, z_max - z_min)
    waist_z = z_min + 0.48 * height
    hem_bot = z_min + 0.03 * height

    mask = (
        (verts_w[:, 1] > 0.08)
        & (verts_w[:, 2] >= hem_bot)
        & (verts_w[:, 2] <= waist_z)
        & (np.abs(verts_w[:, 0]) < 0.44 * height)
    )
    idxs = np.where(mask)[0]
    if len(idxs) < 120:
        return False

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones.new("cape_back")
    eb.parent = arm.data.edit_bones["pelvis"]
    eb.use_connect = False
    inv_arm = arm.matrix_world.inverted()
    head_w = Vector((0.0, 0.12, waist_z))
    tail_w = Vector((0.0, 0.28, z_min + 0.12 * height))
    eb.head = inv_arm @ head_w
    eb.tail = inv_arm @ tail_w
    bpy.ops.object.mode_set(mode="OBJECT")

    arm.pose.bones["cape_back"].rotation_mode = "QUATERNION"

    vg = mesh_obj.vertex_groups.new(name="cape_back")
    y_max = float(np.percentile(verts_w[idxs, 1], 95))
    y_span = max(0.08, y_max - 0.08)

    for vi in idxs:
        x, y, z = float(verts_w[vi, 0]), float(verts_w[vi, 1]), float(verts_w[vi, 2])
        tz = max(0.0, min(1.0, (waist_z - z) / max(0.05, waist_z - hem_bot)))
        ty = max(0.0, min(1.0, (y - 0.08) / y_span))
        tx = max(0.0, 1.0 - (abs(x) / (0.44 * height)) ** 2)
        # Smooth peak weight 0.50 at bottom trailing hem so cloak sways vividly with zero seam tearing
        w = 0.50 * (tz ** 1.35) * (ty ** 1.1) * tx
        if w < 0.02:
            continue
        v = mesh_obj.data.vertices[int(vi)]
        for g in v.groups:
            if g.group != vg.index:
                old_w = g.weight
                mesh_obj.vertex_groups[g.group].add([int(vi)], old_w * (1.0 - w), "REPLACE")
        vg.add([int(vi)], w, "REPLACE")

    arm.data.pose_position = "POSE"
    return True


def bake_jiggle_bones(arm, jiggle_bones, is_cape=False):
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

    for bn in jiggle_bones:
        if bn not in arm.pose.bones:
            continue
        pb = arm.pose.bones[bn]
        pb.rotation_mode = "QUATERNION"
        pb.jiggle.enable = True
        pb.jiggle_length_elasticity = 0.99 if is_cape else 0.98
        pb.jiggle_air_drag = 0.09 if is_cape else 0.06
        pb.bone.select = True

    for act in list(bpy.data.actions):
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        if f1 <= f0:
            continue
        is_calm = act.name.startswith(("Idle", "Walk"))
        scene.jiggle.enable_wind = is_calm
        scene.jiggle.wind_speed = 0.55 if is_calm else 0.0
        scene.jiggle.preroll = 12

        for bn in jiggle_bones:
            if bn not in arm.pose.bones:
                continue
            pb = arm.pose.bones[bn]
            if is_cape:
                pb.jiggle_angle_elasticity = 0.80 if is_calm else 0.72
                pb.jiggle_friction = 0.32 if is_calm else 0.26
                pb.jiggle_gravity = 0.12 if is_calm else 0.16
            else:
                pb.jiggle_angle_elasticity = 0.70 if is_calm else 0.60
                pb.jiggle_friction = 0.24 if is_calm else 0.18
                pb.jiggle_gravity = 0.10 if is_calm else 0.16

        for fc in list(act.fcurves):
            if any(f'"{bn}"' in fc.data_path for bn in jiggle_bones):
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
# 4. Core Retargeting Engine (All 8 Clips onto One Boss)
# ---------------------------------------------------------------------------
def interp_frame(frames, u):
    n = len(frames)
    if n == 1:
        return frames[0]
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
        va = Vector(a["dirs"][k])
        vb = Vector(b["dirs"][k])
        v = va.lerp(vb, t)
        if v.length < 1e-5:
            v = va
        out["dirs"][k] = tuple(v.normalized())
    ha = Vector(a["head_dir"])
    hb = Vector(b["head_dir"])
    hv = ha.lerp(hb, t)
    out["head_dir"] = tuple(hv.normalized() if hv.length > 1e-5 else ha)
    return out


def retarget_clip(arm, mesh_height, act, mocap_frames, clip_name, body_type, damping=1.0):
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    if f1 <= f0:
        f0, f1 = 1, 36
    min_len = {"Hit": 18, "Stagger": 30, "Attack": 34, "Slam": 42, "Cast": 40, "Walk": 36, "Idle": 48, "Die": 44}.get(clip_name, 32)
    if (f1 - f0) < min_len:
        f1 = f0 + min_len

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
    # True waist/pelvis height from mesh bounds (since armature pelvis.head sits at z=0)
    pel_rest_z = max(0.80, mesh_height * 0.46)
    arm.data.pose_position = "POSE"

    for fc in list(act.fcurves):
        act.fcurves.remove(fc)

    arm.animation_data.action = act

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)

    leg_blend = (0.58 if body_type == "legged" else 0.36) * damping
    if is_die:
        leg_blend = (0.52 if body_type == "legged" else 0.38) * damping
    elif clip_name == "Idle":
        leg_blend = (0.42 if body_type == "legged" else 0.24) * damping

    arm_scale = damping if damping < 0.85 else min(1.0, damping + 0.08)
    arm_blend = (0.94 if is_combat else (0.88 if clip_name in ("Hit", "Stagger", "Die") else 0.85)) * arm_scale
    hand_blend = (0.78 if is_combat else 0.65) * arm_scale

    n_out = f1 - f0 + 1
    sampled_out = [interp_frame(mocap_frames, idx / max(1, n_out - 1)) for idx in range(n_out)]

    if is_loop and n_out >= 12:
        fade_n = max(4, int(n_out * 0.15))
        f_start = sampled_out[0]
        for k in range(fade_n):
            i = n_out - fade_n + k
            a = (k + 1) / float(fade_n)
            a = a * a * (3.0 - 2.0 * a)
            cur = sampled_out[i]
            for fld in ("sh_yaw", "hip_yaw", "pitch", "roll", "pel_dx", "pel_dy", "pel_dz"):
                cur[fld] = cur[fld] * (1.0 - a) + f_start[fld] * a
            for bn in cur["dirs"]:
                cur["dirs"][bn] = tuple(Vector(cur["dirs"][bn]).lerp(Vector(f_start["dirs"][bn]), a).normalized())
            cur["head_dir"] = tuple(Vector(cur["head_dir"]).lerp(Vector(f_start["head_dir"]), a).normalized())

    pel_pb = arm.pose.bones["pelvis"]
    pel_world_to_local = (arm.matrix_world.to_3x3() @ pel_pb.bone.matrix_local.to_3x3()).inverted()

    for idx, sf in enumerate(sampled_out):
        fr = f0 + idx
        bpy.context.scene.frame_set(fr)

        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))

        # Subtle Idle breathing guarantee so even calm mocap has alive chest/pelvis micro-motion
        breath = math.sin(2.0 * math.pi * idx / max(1, n_out - 1)) if clip_name == "Idle" else 0.0

        if is_die:
            pel_yaw   = max(-0.95, min(0.95, sf["hip_yaw"] * 0.48 * damping))
            pel_pitch = max(-1.10, min(1.10, sf["pitch"] * 0.65 * damping))
            pel_roll  = max(-0.68, min(0.68, sf["roll"] * 0.55 * damping))
            sp_yaw    = max(-0.60, min(0.60, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.45 * damping))
            sp_pitch  = max(-0.65, min(0.65, sf["pitch"] * 0.28 * damping))
            ch_yaw    = max(-0.55, min(0.55, (sf["sh_yaw"] - sf["hip_yaw"]) * 0.38 * damping))
            ch_pitch  = max(-0.55, min(0.55, sf["pitch"] * 0.22 * damping))
        else:
            pel_yaw   = max(-0.62, min(0.62, (sf["hip_yaw"] * 0.40 + sf["sh_yaw"] * 0.15) * damping))
            pel_pitch = max(-0.30, min(0.38, sf["pitch"] * 0.26 * damping)) + breath * 0.025
            pel_roll  = max(-0.20, min(0.20, sf["roll"] * 0.22 * damping))
            twist     = sf["sh_yaw"] - sf["hip_yaw"]
            sp_yaw    = max(-0.58, min(0.58, (twist * 0.42 + sf["sh_yaw"] * 0.18) * damping))
            sp_pitch  = max(-0.34, min(0.42, sf["pitch"] * 0.32 * damping)) + breath * 0.030
            ch_yaw    = max(-0.62, min(0.62, (twist * 0.44 + sf["sh_yaw"] * 0.20) * damping))
            ch_pitch  = max(-0.32, min(0.40, sf["pitch"] * 0.30 * damping)) + breath * 0.035

        # Pelvis kinetic weight transfer (vertical knee-dip + subtle forward lunge)
        dz_scale = (0.58 if is_die else (0.42 if body_type == "legged" else 0.26)) * damping
        dy_scale = (0.38 if is_die else (0.28 if is_combat else 0.16)) * damping
        dx_scale = (0.20 if is_combat else 0.14) * damping
        dz = max(-pel_rest_z * (0.58 if is_die else 0.16), min(0.12, sf["pel_dz"] * dz_scale)) + breath * 0.018
        dy = max(-0.16, min(0.14, sf["pel_dy"] * dy_scale))
        dx = max(-0.09, min(0.09, sf["pel_dx"] * dx_scale))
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

        if "head" in arm.pose.bones and "head" in rest_dirs:
            hd_pb = arm.pose.bones["head"]
            if is_die:
                hd_q = world_dir_to_local_quat(arm, hd_pb, sf["head_dir"])
                hd_pb.rotation_quaternion = Quaternion((1, 0, 0, 0)).slerp(hd_q, 0.50 * damping)
            else:
                counter_yaw = max(-0.52, min(0.52, -(pel_yaw + sp_yaw + ch_yaw) * 0.45))
                nod_pitch = max(-0.28, min(0.30, sf["pitch"] * 0.24)) - breath * 0.02
                hd_pb.rotation_quaternion = world_rot_delta_to_local_quat(
                    arm, hd_pb, Euler((nod_pitch, 0.0, counter_yaw), "XYZ").to_quaternion()
                )
            bpy.context.view_layer.update()

        for bn, blend in (
            ("upperarm_r", arm_blend),
            ("forearm_r",  arm_blend),
            ("hand_r",     hand_blend),
            ("upperarm_l", arm_blend),
            ("forearm_l",  arm_blend),
            ("hand_l",     hand_blend),
            ("thigh_r",    leg_blend),
            ("shin_r",     leg_blend),
            ("thigh_l",    leg_blend),
            ("shin_l",     leg_blend),
        ):
            if bn not in arm.pose.bones or bn not in sf["dirs"] or bn not in rest_dirs:
                continue
            pb = arm.pose.bones[bn]
            tgt = rest_dirs[bn].lerp(Vector(sf["dirs"][bn]), blend).normalized()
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


# ---------------------------------------------------------------------------
# 5. Quantitative QA: Mesh Stretch + Re-Import Audit
# ---------------------------------------------------------------------------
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
    worst_p99, worst_max, worst_clip = 1.0, 1.0, ""
    for act in actions_to_check:
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        for fr in sorted({f0, f0 + (f1 - f0) // 3, f0 + (2 * (f1 - f0)) // 3, f1}):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            em = mesh_obj.evaluated_get(dg).to_mesh()
            cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
            mesh_obj.evaluated_get(dg).to_mesh_clear()
            cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
            ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
            p99 = float(np.percentile(ratio, 99))
            mx = float(np.max(ratio))
            if p99 > worst_p99:
                worst_p99 = p99
                worst_clip = act.name.split("_")[0]
            if mx > worst_max:
                worst_max = mx
    return round(worst_p99, 2), round(worst_max, 2), worst_clip


def verify_reimported_glb(glb_path: Path):
    tmp_chk = Path(f"/tmp/v519_chk_{glb_path.stem}.glb")
    decompress_glb(glb_path, tmp_chk)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_chk))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    clip_stats = {}
    for act in bpy.data.actions:
        cname = act.name.split("_")[0]
        if cname not in CLIPS_ORDER:
            continue
        moving = set()
        max_span = 0.0
        for fc in act.fcurves:
            if "pose.bones" not in fc.data_path or "rotation" not in fc.data_path:
                continue
            vals = [k.co[1] for k in fc.keyframe_points]
            if not vals:
                continue
            sp = max(vals) - min(vals)
            if sp > 0.01:
                bn = fc.data_path.split('"')[1]
                moving.add(bn)
                if sp > max_span:
                    max_span = sp
        min_hr_y, min_hl_y = 0.0, 0.0
        if cname in ("Attack", "Slam"):
            arm.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            for fr in range(f0, f1 + 1, max(1, (f1 - f0) // 10)):
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                if "hand_r" in arm.pose.bones:
                    min_hr_y = min(min_hr_y, (arm.matrix_world @ arm.pose.bones["hand_r"].head).y)
                if "hand_l" in arm.pose.bones:
                    min_hl_y = min(min_hl_y, (arm.matrix_world @ arm.pose.bones["hand_l"].head).y)
        clip_stats[cname] = {
            "moving_bones": len(moving),
            "max_span": round(max_span, 3),
            "min_hr_y": round(min_hr_y, 2),
            "min_hl_y": round(min_hl_y, 2),
        }
    tmp_chk.unlink(missing_ok=True)
    return clip_stats


# ---------------------------------------------------------------------------
# 6. Cycles CPU 4-Frame Progression Contact Sheet Renderer
# ---------------------------------------------------------------------------
def render_progression_sheet(glb_path: Path, out_png: Path, clip_prefix="Attack"):
    tmp_in = Path(f"/tmp/v519_qa_{glb_path.stem}_{clip_prefix}.glb")
    decompress_glb(glb_path, tmp_in)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    act = next((a for a in bpy.data.actions if a.name.startswith(clip_prefix)), bpy.data.actions[0])
    arm.animation_data.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 360
    scene.render.resolution_y = 360
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.14, 0.18, 1.0)
        bg.inputs[1].default_value = 1.15

    for name, loc, energy in [("Key", (2.6, -3.2, 3.2), 190.0), ("Rim", (-2.2, 2.5, 2.5), 115.0)]:
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = 2.0
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector((0, 0, 1.0)) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    bpy.context.scene.frame_set(f0)
    bpy.context.view_layer.update()
    pts = []
    for m in meshes:
        for b in m.bound_box:
            pts.append(m.matrix_world @ Vector(b))
    c_min = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    c_max = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    center = (c_min + c_max) * 0.5
    radius = max(0.8, (c_max - c_min).length * 0.55)

    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("QACam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_loc = center + Vector((radius * 1.65, -radius * 2.15, radius * 0.45))
    cam_obj.location = cam_loc
    cam_obj.rotation_euler = (center - cam_loc).to_track_quat("-Z", "Y").to_euler()

    pcts = (0.18, 0.42, 0.65, 0.88)
    tiles = []
    for i, pct in enumerate(pcts):
        fr = int(round(f0 + (f1 - f0) * pct))
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        tile_path = f"/tmp/v519_tile_{glb_path.stem}_{clip_prefix}_{i}.png"
        scene.render.filepath = tile_path
        bpy.ops.render.render(write_still=True)
        tiles.append((tile_path, f"{glb_path.stem} | {clip_prefix} f{fr}/{f1} ({int(pct*100)}%)"))

    out_png.parent.mkdir(parents=True, exist_ok=True)
    stitch = """
import sys, json
from PIL import Image, ImageDraw
tiles = json.loads(sys.argv[1])
out_p = sys.argv[2]
imgs = [Image.open(p) for p, _ in tiles]
w, h = imgs[0].size
canvas = Image.new("RGB", (w * 4, h + 28), (18, 18, 24))
draw = ImageDraw.Draw(canvas)
for i, (im, (_, label)) in enumerate(zip(imgs, tiles)):
    canvas.paste(im, (i * w, 28))
    draw.text((i * w + 8, 7), label, fill=(235, 235, 245))
canvas.save(out_p)
"""
    subprocess.run(["python3", "-c", stitch, json.dumps(tiles), str(out_png)], check=True)
    tmp_in.unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# 7. Process Single Boss End-to-End (with Automatic P99 Safety Guard)
# ---------------------------------------------------------------------------
def process_boss(boss_key: str, mocap_cache: dict, render_qa=False):
    cfg = BOSS_CONFIG[boss_key]
    arch = cfg["arch"]
    body = cfg["body"]
    jiggle_mode = cfg["jiggle"]
    recipe = ARCHETYPE_RECIPES[arch]

    src_glb = MODEL_DIR / f"{boss_key}.glb"
    tmp_in = Path(f"/tmp/v519_in_{boss_key}.glb")
    decompress_glb(src_glb, tmp_in)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh_obj = max(
        (o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)),
        key=lambda o: len(o.data.vertices),
    )

    # Measure true mesh height in REST pose
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    zs = [(mesh_obj.matrix_world @ v.co).z for v in mesh_obj.data.vertices]
    mesh_height = max(0.8, max(zs) - min(zs))
    arm.data.pose_position = "POSE"

    actions_by_prefix = {}
    for act in list(bpy.data.actions):
        pref = act.name.split("_")[0]
        if pref in CLIPS_ORDER and pref not in actions_by_prefix:
            actions_by_prefix[pref] = act
    for cname in CLIPS_ORDER:
        if cname not in actions_by_prefix:
            actions_by_prefix[cname] = bpy.data.actions.new(name=f"{cname}_Armature")

    # Retarget all 8 clips
    for cname in CLIPS_ORDER:
        retarget_clip(arm, mesh_height, actions_by_prefix[cname], mocap_cache[recipe[cname]], cname, body, damping=1.0)

    # Automatic per-clip P99 <= 2.58 guard (eases only the offending clip if stretch exceeds threshold)
    for cname in CLIPS_ORDER:
        act = actions_by_prefix[cname]
        cp99, _, _ = measure_mesh_stretch(arm, mesh_obj, [act])
        for damp in (0.76, 0.58, 0.44):
            if cp99 <= 2.58:
                break
            retarget_clip(arm, mesh_height, act, mocap_cache[recipe[cname]], cname, "robed", damping=damp)
            cp99, _, _ = measure_mesh_stretch(arm, mesh_obj, [act])

    # Secondary-motion Jiggle Physics
    jiggle_applied = "none"
    if jiggle_mode == "tails":
        tail_bones = [bn for bn in ("tail_mid", "tail_l", "tail_r") if bn in arm.pose.bones]
        if tail_bones:
            bake_jiggle_bones(arm, tail_bones, is_cape=False)
            jiggle_applied = f"tails({len(tail_bones)})"
    elif jiggle_mode == "cape":
        p99_pre, _, _ = measure_mesh_stretch(arm, mesh_obj, list(actions_by_prefix.values()))
        if inject_cape_bone(arm, mesh_obj):
            bake_jiggle_bones(arm, ["cape_back"], is_cape=True)
            p99_post, _, _ = measure_mesh_stretch(arm, mesh_obj, list(actions_by_prefix.values()))
            if p99_post <= 2.65:
                jiggle_applied = f"cape(P99:{p99_pre}->{p99_post})"
            else:
                for act in actions_by_prefix.values():
                    for fc in list(act.fcurves):
                        if '"cape_back"' in fc.data_path:
                            act.fcurves.remove(fc)
                arm.pose.bones["cape_back"].rotation_quaternion = Quaternion((1, 0, 0, 0))
                jiggle_applied = f"cape_rolled_back(P99:{p99_post})"

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    p99, mx, worst_clip = measure_mesh_stretch(arm, mesh_obj, list(actions_by_prefix.values()))

    out_glb = OUT_DIR / f"{boss_key}.glb"
    export_and_optimize_glb(out_glb)
    tmp_in.unlink(missing_ok=True)

    stats = verify_reimported_glb(out_glb)
    moving_ok = sum(1 for c in CLIPS_ORDER if stats.get(c, {}).get("moving_bones", 0) >= 6 and stats.get(c, {}).get("max_span", 0) > 0.02)
    atk_hr_y = stats.get("Attack", {}).get("min_hr_y", 0.0)
    atk_hl_y = stats.get("Attack", {}).get("min_hl_y", 0.0)

    if render_qa:
        render_progression_sheet(out_glb, QA_DIR / f"{boss_key}_Attack.png", "Attack")
        render_progression_sheet(out_glb, QA_DIR / f"{boss_key}_Slam.png", "Slam")

    res = {
        "boss": boss_key,
        "arch": arch,
        "body": body,
        "jiggle": jiggle_applied,
        "p99": p99,
        "worst_clip": worst_clip,
        "max_stretch": mx,
        "moving_clips": f"{moving_ok}/8",
        "atk_hr_y": atk_hr_y,
        "atk_hl_y": atk_hl_y,
        "size_kb": out_glb.stat().st_size // 1024,
        "clips": stats,
    }
    print(
        f"[v519] {boss_key:26s} arch={arch:10s} jiggle={jiggle_applied:22s} "
        f"clips={moving_ok}/8 P99={p99:4.2f}({worst_clip:7s}) hr_y={atk_hr_y:5.2f} hl_y={atk_hl_y:5.2f} {res['size_kb']}KB",
        flush=True,
    )
    return res


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bosses", nargs="+", default=None, help="Subset of boss keys (default: all 24)")
    ap.add_argument("--qa-bosses", nargs="+", default=[], help="Boss keys to render Cycles CPU QA strips for")
    args = ap.parse_args(argv)

    target_bosses = args.bosses if args.bosses else list(BOSS_CONFIG.keys())
    qa_set = set(args.qa_bosses)

    needed_mocap = set()
    for bk in target_bosses:
        arch = BOSS_CONFIG[bk]["arch"]
        needed_mocap.update(ARCHETYPE_RECIPES[arch].values())

    print(f"=== v519 AAA Motion Pipeline: {len(target_bosses)} bosses, {len(needed_mocap)} unique mocap clips ===", flush=True)
    mocap_cache = load_or_build_mocap_cache(needed_mocap)

    results = []
    for bk in target_bosses:
        results.append(process_boss(bk, mocap_cache, render_qa=(bk in qa_set)))

    summary_path = OUT_DIR / "v519_report.json"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(results, indent=2))
    bad = [r for r in results if r["moving_clips"] != "8/8" or r["p99"] > 2.65]
    print(f"=== DONE: {len(results)} bosses processed, {len(bad)} warnings/failures ===", flush=True)
    for b in bad:
        print("  WARN:", b["boss"], b["moving_clips"], "P99=", b["p99"])


if __name__ == "__main__":
    main()
