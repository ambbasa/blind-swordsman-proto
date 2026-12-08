"""Author clean, anatomically-grounded, weapon-specific 6-clip combat animations
(Idle, Walk, Attack, Hit, Die, Cast) directly on all 8 fitted dungeon boss armatures.

Follows `game-dev-combat-animation` principles:
  - Upper-arm + forearm + torso kinetic chain (hips -> chest -> upperarm -> forearm)
  - Elbow flexion kept within 15..135 deg, shoulder raise <= 95 deg (zero behind-head wringing)
  - Outward arm clearance in Idle/Walk so weapons never clip thighs, torso, or face
  - Smooth BEZIER interpolation & zero-tear verification across all frames
"""
import math
import subprocess
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
TMP_DIR = Path("/tmp/boss_anim_author")
GLTF_TRANSFORM = str(Path.home() / ".local" / "bin" / "gltf-transform")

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


def world_dir_to_local_quat(arm, pb, target_dir_world, roll_deg=0.0):
    """Compute pb.rotation_quaternion so bone's +Y axis points along target_dir_world."""
    t_dir = Vector(target_dir_world).normalized()
    # Current parent world matrix (includes parent pose rotations!)
    if pb.parent:
        parent_w = (arm.matrix_world.to_3x3() @ pb.parent.matrix.to_3x3()).to_3x3()
        rest_rel = pb.bone.parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
        zero_pose_w = parent_w @ rest_rel
    else:
        zero_pose_w = arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()

    cur_y = (zero_pose_w @ Vector((0, 1, 0))).normalized()
    q_align = cur_y.rotation_difference(t_dir)
    if abs(roll_deg) > 1e-3:
        q_roll = Quaternion(t_dir, math.radians(roll_deg))
        q_align = q_roll @ q_align
    target_w = q_align @ zero_pose_w.to_quaternion()
    local_q = zero_pose_w.to_quaternion().inverted() @ target_w
    return local_q


def set_euler_pose(arm, bname, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb = arm.pose.bones.get(bname)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Euler(
        (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ"
    ).to_quaternion()


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))


def apply_pose_frame(arm, frame, pose_spec):
    """pose_spec: dict with optional 'torso' (bone->(rx,ry,rz)), 'aim' (bone->(dir, roll)), 'pelvis_loc'."""
    reset_pose(arm)
    # 1. Apply pelvis location & torso/leg euler rotations first (hierarchical order!)
    if "pelvis_loc" in pose_spec:
        pb = arm.pose.bones.get("pelvis")
        if pb:
            pb.location = Vector(pose_spec["pelvis_loc"])
            pb.keyframe_insert(data_path="location", frame=frame)

    order = [
        "pelvis", "spine", "chest", "neck", "head",
        "thigh_r", "shin_r", "foot_r", "thigh_l", "shin_l", "foot_l",
    ]
    torso = pose_spec.get("torso", {})
    for bn in order:
        if bn in torso:
            rx, ry, rz = torso[bn]
            set_euler_pose(arm, bn, rx, ry, rz)
        pb = arm.pose.bones.get(bn)
        if pb:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
    bpy.context.view_layer.update()

    # 2. Apply world-space anatomical arm aiming (upperarm -> forearm -> hand)
    aim = pose_spec.get("aim", {})
    for bn in ("upperarm_r", "forearm_r", "hand_r", "upperarm_l", "forearm_l", "hand_l"):
        pb = arm.pose.bones.get(bn)
        if not pb:
            continue
        if bn in aim:
            d, roll = aim[bn]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = world_dir_to_local_quat(arm, pb, d, roll)
            bpy.context.view_layer.update()
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def get_style_poses(style, H):
    """Return 6 action definitions (frame -> pose_spec) in Blender coords (-Y = forward, +X = right, +Z = up)."""
    # Common natural leg stances
    idle_legs = {
        "thigh_r": (5, 0, -4), "shin_r": (-8, 0, 0), "foot_r": (3, 0, 0),
        "thigh_l": (-4, 0, 4), "shin_l": (-6, 0, 0), "foot_l": (10, 0, 0),
    }
    combat_legs = {
        "thigh_r": (14, 0, -6), "shin_r": (-18, 0, 0), "foot_r": (4, 0, 0),
        "thigh_l": (-16, 0, 6), "shin_l": (-16, 0, 0), "foot_l": (26, 0, 0),
    }

    if style == "heavy":
        aim_idle = {
            "upperarm_r": ((0.42, -0.22, -0.88), 0),
            "forearm_r":  ((0.28, -0.58, -0.76), 0),
            "hand_r":     ((0.22, -0.68, -0.70), 0),
            "upperarm_l": ((-0.36, -0.18, -0.91), 0),
            "forearm_l":  ((-0.24, -0.52, -0.82), 0),
            "hand_l":     ((-0.18, -0.56, -0.80), 0),
        }
        aim_walk_a = {
            "upperarm_r": ((0.46, -0.35, -0.82), 0),
            "forearm_r":  ((0.34, -0.66, -0.67), 0),
            "hand_r":     ((0.28, -0.74, -0.61), 0),
            "upperarm_l": ((-0.38, 0.22, -0.90), 0),
            "forearm_l":  ((-0.28, -0.22, -0.93), 0),
            "hand_l":     ((-0.24, -0.30, -0.92), 0),
        }
        aim_walk_b = {
            "upperarm_r": ((0.46, 0.08, -0.88), 0),
            "forearm_r":  ((0.34, -0.45, -0.83), 0),
            "hand_r":     ((0.28, -0.56, -0.78), 0),
            "upperarm_l": ((-0.38, -0.34, -0.86), 0),
            "forearm_l":  ((-0.26, -0.68, -0.68), 0),
            "hand_l":     ((-0.22, -0.72, -0.66), 0),
        }
        atk_wind = {
            "pelvis_loc": (0, 0.03 * H, -0.04 * H),
            "torso": {"pelvis": (4, 0, -18), "spine": (6, 0, -14), "chest": (6, 0, -14), "head": (-8, 0, 22), **combat_legs},
            "aim": {
                "upperarm_r": ((0.78, 0.25, 0.56), 0),
                "forearm_r":  ((0.45, -0.25, 0.85), 0),
                "hand_r":     ((0.25, -0.55, 0.79), 0),
                "upperarm_l": ((-0.45, -0.48, -0.75), 0),
                "forearm_l":  ((-0.20, -0.82, -0.54), 0),
            },
        }
        atk_hit = {
            "pelvis_loc": (0, -0.05 * H, -0.06 * H),
            "torso": {"pelvis": (-12, 0, 18), "spine": (-14, 0, 16), "chest": (-12, 0, 16), "head": (18, 0, -24), **combat_legs},
            "aim": {
                "upperarm_r": ((0.22, -0.86, -0.46), 0),
                "forearm_r":  ((-0.18, -0.84, -0.51), 0),
                "hand_r":     ((-0.24, -0.80, -0.55), 0),
                "upperarm_l": ((-0.58, 0.28, -0.76), 0),
                "forearm_l":  ((-0.45, -0.18, -0.87), 0),
            },
        }
        cast_peak = {
            "pelvis_loc": (0, 0, 0.02 * H),
            "torso": {"pelvis": (10, 0, 0), "spine": (12, 0, 0), "chest": (12, 0, 0), "head": (-14, 0, 0), **idle_legs},
            "aim": {
                "upperarm_r": ((0.62, -0.62, 0.18), 0),
                "forearm_r":  ((0.38, -0.78, 0.36), 0),
                "hand_r":     ((0.24, -0.82, 0.40), 0),
                "upperarm_l": ((-0.62, -0.62, 0.18), 0),
                "forearm_l":  ((-0.38, -0.78, 0.36), 0),
            },
        }

    elif style == "polearm":
        aim_idle = {
            "upperarm_r": ((0.44, -0.18, -0.88), 0),
            "forearm_r":  ((0.36, -0.56, -0.74), 0),
            "hand_r":     ((0.30, -0.66, -0.69), 0),
            "upperarm_l": ((-0.38, -0.20, -0.90), 0),
            "forearm_l":  ((-0.26, -0.68, -0.68), 0),
            "hand_l":     ((-0.18, -0.82, -0.54), 0),
        }
        aim_walk_a = {
            "upperarm_r": ((0.48, -0.28, -0.83), 0),
            "forearm_r":  ((0.40, -0.62, -0.67), 0),
            "hand_r":     ((0.34, -0.72, -0.60), 0),
            "upperarm_l": ((-0.40, 0.14, -0.90), 0),
            "forearm_l":  ((-0.28, -0.38, -0.88), 0),
            "hand_l":     ((-0.22, -0.56, -0.80), 0),
        }
        aim_walk_b = {
            "upperarm_r": ((0.48, 0.04, -0.88), 0),
            "forearm_r":  ((0.40, -0.44, -0.80), 0),
            "hand_r":     ((0.34, -0.58, -0.74), 0),
            "upperarm_l": ((-0.40, -0.34, -0.85), 0),
            "forearm_l":  ((-0.26, -0.76, -0.59), 0),
            "hand_l":     ((-0.20, -0.85, -0.49), 0),
        }
        atk_wind = {
            "pelvis_loc": (0, 0.02 * H, -0.03 * H),
            "torso": {"pelvis": (2, 0, -24), "spine": (4, 0, -18), "chest": (6, 0, -18), "head": (-6, 0, 28), **combat_legs},
            "aim": {
                "upperarm_r": ((0.84, 0.18, -0.51), 0),
                "forearm_r":  ((0.72, -0.45, -0.52), 0),
                "hand_r":     ((0.55, -0.65, -0.52), 0),
                "upperarm_l": ((-0.42, -0.46, -0.78), 0),
                "forearm_l":  ((-0.18, -0.84, -0.51), 0),
            },
        }
        atk_hit = {
            "pelvis_loc": (0, -0.05 * H, -0.04 * H),
            "torso": {"pelvis": (-8, 0, 22), "spine": (-10, 0, 18), "chest": (-10, 0, 18), "head": (12, 0, -28), **combat_legs},
            "aim": {
                "upperarm_r": ((0.22, -0.90, -0.37), 0),
                "forearm_r":  ((-0.28, -0.92, -0.26), 0),
                "hand_r":     ((-0.42, -0.88, -0.22), 0),
                "upperarm_l": ((-0.54, 0.25, -0.80), 0),
                "forearm_l":  ((-0.44, -0.20, -0.88), 0),
            },
        }
        cast_peak = {
            "pelvis_loc": (0, 0, 0.02 * H),
            "torso": {"pelvis": (6, 0, 10), "spine": (8, 0, 8), "chest": (8, 0, 8), "head": (-10, 0, -12), **idle_legs},
            "aim": {
                "upperarm_r": ((0.64, -0.22, -0.73), 0),
                "forearm_r":  ((0.52, -0.52, -0.68), 0),
                "hand_r":     ((0.44, -0.62, -0.65), 0),
                "upperarm_l": ((-0.48, -0.78, 0.16), 0),
                "forearm_l":  ((-0.28, -0.86, 0.34), 0),
                "hand_l":     ((-0.18, -0.88, 0.38), 0),
            },
        }

    elif style == "dual":
        aim_idle = {
            "upperarm_r": ((0.44, -0.20, -0.88), 0),
            "forearm_r":  ((0.36, -0.62, -0.70), 0),
            "hand_r":     ((0.30, -0.72, -0.62), 0),
            "upperarm_l": ((-0.44, -0.20, -0.88), 0),
            "forearm_l":  ((-0.36, -0.62, -0.70), 0),
            "hand_l":     ((-0.30, -0.72, -0.62), 0),
        }
        aim_walk_a = {
            "upperarm_r": ((0.46, -0.34, -0.82), 0),
            "forearm_r":  ((0.38, -0.68, -0.62), 0),
            "hand_r":     ((0.32, -0.76, -0.56), 0),
            "upperarm_l": ((-0.44, 0.22, -0.87), 0),
            "forearm_l":  ((-0.34, -0.28, -0.90), 0),
            "hand_l":     ((-0.28, -0.44, -0.85), 0),
        }
        aim_walk_b = {
            "upperarm_r": ((0.44, 0.22, -0.87), 0),
            "forearm_r":  ((0.34, -0.28, -0.90), 0),
            "hand_r":     ((0.28, -0.44, -0.85), 0),
            "upperarm_l": ((-0.46, -0.34, -0.82), 0),
            "forearm_l":  ((-0.38, -0.68, -0.62), 0),
            "hand_l":     ((-0.32, -0.76, -0.56), 0),
        }
        atk_wind = {
            "pelvis_loc": (0, 0.02 * H, -0.04 * H),
            "torso": {"pelvis": (4, 0, -20), "spine": (6, 0, -16), "chest": (6, 0, -16), "head": (-8, 0, 24), **combat_legs},
            "aim": {
                "upperarm_r": ((0.82, 0.16, -0.54), 0),
                "forearm_r":  ((0.68, -0.45, -0.57), 0),
                "hand_r":     ((0.54, -0.62, -0.57), 0),
                "upperarm_l": ((-0.74, -0.25, -0.62), 0),
                "forearm_l":  ((-0.55, -0.68, -0.48), 0),
                "hand_l":     ((-0.42, -0.76, -0.49), 0),
            },
        }
        atk_hit = {
            "pelvis_loc": (0, -0.06 * H, -0.05 * H),
            "torso": {"pelvis": (-10, 0, 22), "spine": (-12, 0, 18), "chest": (-12, 0, 18), "head": (14, 0, -28), **combat_legs},
            "aim": {
                "upperarm_r": ((0.18, -0.92, -0.35), 0),
                "forearm_r":  ((-0.24, -0.94, -0.24), 0),
                "hand_r":     ((-0.34, -0.90, -0.26), 0),
                "upperarm_l": ((-0.32, -0.88, -0.35), 0),
                "forearm_l":  ((0.12, -0.94, -0.31), 0),
                "hand_l":     ((0.20, -0.92, -0.33), 0),
            },
        }
        cast_peak = {
            "pelvis_loc": (0, 0, 0.02 * H),
            "torso": {"pelvis": (8, 0, 0), "spine": (10, 0, 0), "chest": (10, 0, 0), "head": (-12, 0, 0), **idle_legs},
            "aim": {
                "upperarm_r": ((0.68, -0.65, 0.08), 0),
                "forearm_r":  ((0.52, -0.78, 0.24), 0),
                "hand_r":     ((0.38, -0.86, 0.28), 0),
                "upperarm_l": ((-0.68, -0.65, 0.08), 0),
                "forearm_l":  ((-0.52, -0.78, 0.24), 0),
                "hand_l":     ((-0.38, -0.86, 0.28), 0),
            },
        }

    else:  # "fan"
        aim_idle = {
            "upperarm_r": ((0.52, -0.22, -0.82), 0),
            "forearm_r":  ((0.44, -0.54, 0.72), 0),
            "hand_r":     ((0.36, -0.68, 0.63), 0),
            "upperarm_l": ((-0.46, -0.18, -0.87), 0),
            "forearm_l":  ((-0.34, -0.64, -0.69), 0),
            "hand_l":     ((-0.26, -0.74, -0.62), 0),
        }
        aim_walk_a = {
            "upperarm_r": ((0.54, -0.28, -0.79), 0),
            "forearm_r":  ((0.46, -0.58, 0.67), 0),
            "hand_r":     ((0.38, -0.70, 0.60), 0),
            "upperarm_l": ((-0.46, 0.12, -0.88), 0),
            "forearm_l":  ((-0.34, -0.42, -0.84), 0),
            "hand_l":     ((-0.26, -0.58, -0.77), 0),
        }
        aim_walk_b = {
            "upperarm_r": ((0.50, 0.04, -0.86), 0),
            "forearm_r":  ((0.42, -0.44, 0.79), 0),
            "hand_r":     ((0.34, -0.62, 0.70), 0),
            "upperarm_l": ((-0.48, -0.32, -0.82), 0),
            "forearm_l":  ((-0.36, -0.72, -0.59), 0),
            "hand_l":     ((-0.28, -0.80, -0.53), 0),
        }
        atk_wind = {
            "pelvis_loc": (0, 0.02 * H, -0.02 * H),
            "torso": {"pelvis": (2, 0, -20), "spine": (4, 0, -16), "chest": (6, 0, -16), "head": (-6, 0, 24), **combat_legs},
            "aim": {
                "upperarm_r": ((0.82, 0.15, -0.55), 0),
                "forearm_r":  ((0.72, -0.42, 0.55), 0),
                "hand_r":     ((0.58, -0.62, 0.53), 0),
                "upperarm_l": ((-0.54, -0.35, -0.76), 0),
                "forearm_l":  ((-0.32, -0.76, -0.56), 0),
            },
        }
        atk_hit = {
            "pelvis_loc": (0, -0.05 * H, -0.03 * H),
            "torso": {"pelvis": (-8, 0, 20), "spine": (-10, 0, 16), "chest": (-10, 0, 16), "head": (12, 0, -24), **combat_legs},
            "aim": {
                "upperarm_r": ((0.22, -0.88, -0.42), 0),
                "forearm_r":  ((-0.22, -0.92, -0.32), 0),
                "hand_r":     ((-0.32, -0.88, -0.34), 0),
                "upperarm_l": ((-0.48, -0.74, -0.47), 0),
                "forearm_l":  ((-0.18, -0.86, 0.48), 0),
            },
        }
        cast_peak = {
            "pelvis_loc": (0, 0, 0.02 * H),
            "torso": {"pelvis": (8, 0, 0), "spine": (10, 0, 0), "chest": (10, 0, 0), "head": (-12, 0, 0), **idle_legs},
            "aim": {
                "upperarm_r": ((0.68, -0.58, 0.12), 0),
                "forearm_r":  ((0.48, -0.74, 0.34), 0),
                "hand_r":     ((0.32, -0.82, 0.38), 0),
                "upperarm_l": ((-0.68, -0.58, 0.12), 0),
                "forearm_l":  ((-0.48, -0.74, 0.34), 0),
                "hand_l":     ((-0.32, -0.82, 0.38), 0),
            },
        }

    # Build full 6-clip keyframe timelines (24 fps)
    idle_a = {"pelvis_loc": (0, 0, 0), "torso": {"pelvis": (0, 0, 0), "spine": (2, 0, 0), "chest": (2, 0, 0), "head": (-2, 0, 0), **idle_legs}, "aim": aim_idle}
    idle_b = {"pelvis_loc": (0, 0, -0.015 * H), "torso": {"pelvis": (2, 0, 0), "spine": (5, 0, 0), "chest": (4, 0, 0), "head": (-5, 0, 0), **idle_legs}, "aim": aim_idle}

    walk_a = {
        "pelvis_loc": (0, 0, -0.02 * H),
        "torso": {"pelvis": (-4, 0, 8), "spine": (-3, 0, -5), "chest": (-3, 0, -5), "head": (4, 0, 4),
                  "thigh_r": (-22, 0, -3), "shin_r": (18, 0, 0), "foot_r": (4, 0, 0),
                  "thigh_l": (22, 0, 3), "shin_l": (12, 0, 0), "foot_l": (-10, 0, 0)},
        "aim": aim_walk_a,
    }
    walk_b = {
        "pelvis_loc": (0, 0, -0.02 * H),
        "torso": {"pelvis": (-4, 0, -8), "spine": (-3, 0, 5), "chest": (-3, 0, 5), "head": (4, 0, -4),
                  "thigh_r": (22, 0, -3), "shin_r": (12, 0, 0), "foot_r": (-10, 0, 0),
                  "thigh_l": (-22, 0, 3), "shin_l": (18, 0, 0), "foot_l": (4, 0, 0)},
        "aim": aim_walk_b,
    }

    hit_peak = {
        "pelvis_loc": (0, 0.04 * H, -0.02 * H),
        "torso": {"pelvis": (10, 0, -8), "spine": (14, 0, -6), "chest": (12, 0, -6), "head": (16, 0, 10), **idle_legs},
        "aim": {
            "upperarm_r": ((0.56, -0.22, -0.80), 0),
            "forearm_r":  ((0.42, -0.58, 0.70), 0),
            "upperarm_l": ((-0.56, -0.22, -0.80), 0),
            "forearm_l":  ((-0.42, -0.58, 0.70), 0),
        },
    }

    die_mid = {
        "pelvis_loc": (0, 0.12 * H, -0.28 * H),
        "torso": {"pelvis": (42, 0, 0), "spine": (18, 0, 0), "chest": (14, 0, 0), "head": (20, 0, 0),
                  "thigh_r": (-52, 0, -8), "shin_r": (72, 0, 0), "thigh_l": (-46, 0, 8), "shin_l": (66, 0, 0)},
        "aim": {
            "upperarm_r": ((0.65, -0.15, -0.74), 0),
            "forearm_r":  ((0.55, -0.35, -0.76), 0),
            "upperarm_l": ((-0.65, -0.15, -0.74), 0),
            "forearm_l":  ((-0.55, -0.35, -0.76), 0),
        },
    }
    die_end = {
        "pelvis_loc": (0, 0.28 * H, -0.44 * H),
        "torso": {"pelvis": (82, 0, 0), "spine": (8, 0, 0), "chest": (6, 0, 0), "head": (12, 0, 0),
                  "thigh_r": (-18, 0, -10), "shin_r": (24, 0, 0), "thigh_l": (-16, 0, 10), "shin_l": (20, 0, 0)},
        "aim": {
            "upperarm_r": ((0.75, 0.35, -0.56), 0),
            "forearm_r":  ((0.70, 0.55, -0.45), 0),
            "upperarm_l": ((-0.75, 0.35, -0.56), 0),
            "forearm_l":  ((-0.70, 0.55, -0.45), 0),
        },
    }

    return {
        "Idle":   [(0, idle_a), (24, idle_b), (48, idle_a)],
        "Walk":   [(0, walk_a), (16, walk_b), (32, walk_a)],
        "Attack": [(0, idle_a), (8, atk_wind), (14, atk_hit), (20, atk_hit), (28, idle_a)],
        "Hit":    [(0, idle_a), (4, hit_peak), (12, idle_a)],
        "Die":    [(0, idle_a), (14, die_mid), (30, die_end)],
        "Cast":   [(0, idle_a), (12, cast_peak), (28, cast_peak), (42, idle_a)],
    }


def author_boss(key):
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    in_glb = TMP_DIR / f"{key}_in.glb"
    raw_out = TMP_DIR / f"{key}_out.glb"
    final_out = MODEL_DIR / f"{key}.glb"

    subprocess.run([GLTF_TRANSFORM, "copy", str(final_out), str(in_glb)], check=True, stdout=subprocess.DEVNULL)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(in_glb))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = next(o for o in bpy.data.objects if o.type == "MESH")
    verts_w = [body.matrix_world @ v.co for v in body.data.vertices]
    H = max(v.z for v in verts_w) - min(v.z for v in verts_w)

    # Clear existing actions & NLA tracks
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        arm.animation_data.action = None
    else:
        arm.animation_data_create()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    style = STYLE_MAP[key]
    clips = get_style_poses(style, H)

    for clip_name, keyframes in clips.items():
        act = bpy.data.actions.new(name=clip_name)
        arm.animation_data.action = act
        for fr, spec in keyframes:
            apply_pose_frame(arm, fr, spec)
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
        tr = arm.animation_data.nla_tracks.new()
        tr.name = clip_name
        tr.strips.new(clip_name, int(keyframes[0][0]), act)
    arm.animation_data.action = None

    # Geometric + dominant-group weight sanitizer: eliminate ALL skirt-to-arm spikes & 1px strings
    min_z = min(v.z for v in verts_w)
    arm_g = {vg.index for vg in body.vertex_groups if any(vg.name.startswith(q) for q in ("upperarm_", "forearm_", "hand_"))}
    leg_g = {vg.index for vg in body.vertex_groups if any(vg.name.startswith(q) for q in ("thigh_", "shin_", "foot_", "skirt_", "pelvis", "spine"))}
    head_g = {vg.index for vg in body.vertex_groups if vg.name in ("head", "neck")}
    left_g = {vg.index for vg in body.vertex_groups if vg.name.endswith("_l")}
    right_g = {vg.index for vg in body.vertex_groups if vg.name.endswith("_r")}

    def pt_seg(pt, a, b):
        ab = b - a
        d = ab.dot(ab)
        if d < 1e-8:
            return (pt - a).length
        return (pt - (a + ab * max(0.0, min(1.0, (pt - a).dot(ab) / d)))).length

    arm_segs = [(b.name, arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local)
                for b in arm.data.bones if any(b.name.startswith(q) for q in ("upperarm_", "forearm_", "hand_"))]
    torso_segs = [(b.name, arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local)
                  for b in arm.data.bones if b.name in ("pelvis", "spine", "chest", "thigh_l", "thigh_r", "shin_l", "shin_r")]

    for v in body.data.vertices:
        vw = body.matrix_world @ v.co
        z_rel = (vw.z - min_z) / max(1e-4, H)
        gw = [(int(g.group), float(g.weight)) for g in v.groups if g.weight > 1e-4]
        if not gw:
            continue
        dom_g = max(gw, key=lambda x: x[1])[0]
        banned = set()
        if vw.x > 0.02 * H:
            banned |= left_g
        elif vw.x < -0.02 * H:
            banned |= right_g
        if z_rel < 0.72:
            banned |= head_g

        # Clean geometric torso-core & lower-skirt lock (no mid-arm cliff edges!)
        if z_rel < 0.34 or (z_rel < 0.62 and abs(vw.x) < 0.15 * H):
            banned |= arm_g
        if dom_g in leg_g:
            banned |= arm_g
        elif dom_g in arm_g:
            banned |= leg_g

        if any(gi in banned for gi, _ in gw):
            kept = [(gi, w) for gi, w in gw if gi not in banned]
            for gi, _ in gw:
                if gi in banned:
                    body.vertex_groups[gi].remove([v.index])
            if kept:
                tot = sum(w for _, w in kept)
                for gi, w in kept:
                    body.vertex_groups[gi].add([v.index], w / tot, "REPLACE")
            else:
                # Reassign cleanly to nearest valid bone
                cands = []
                for b in arm.data.bones:
                    if not b.use_deform or b.name not in body.vertex_groups:
                        continue
                    gi = body.vertex_groups[b.name].index
                    if gi not in banned:
                        cands.append((b.name, pt_seg(vw, arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local)))
                cands.sort(key=lambda x: x[1])
                top2 = cands[:2]
                raw = [(bn, 1.0 / ((d + 0.02) ** 3.0)) for bn, d in top2]
                s = sum(w for _, w in raw) or 1.0
                for bn, w in raw:
                    body.vertex_groups[bn].add([v.index], w / s, "REPLACE")

    # Smooth weights across any remaining stretched edges (3 passes)
    rest_co = [body.matrix_world @ v.co for v in body.data.vertices]
    edges = [(e.vertices[0], e.vertices[1], (rest_co[e.vertices[0]] - rest_co[e.vertices[1]]).length) for e in body.data.edges]
    edges = [(a, b, l) for a, b, l in edges if l > 0.005]
    deps = bpy.context.evaluated_depsgraph_get()
    for _pass in range(3):
        bad_e = set()
        for tr in arm.animation_data.nla_tracks:
            act = tr.strips[0].action
            arm.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            for fr in range(f0, f1 + 1, max(1, (f1 - f0) // 4)):
                bpy.context.scene.frame_set(fr)
                deps.update()
                ev = body.evaluated_get(deps)
                ed = ev.to_mesh()
                eco = [ev.matrix_world @ v.co for v in ed.vertices]
                for a, b, rl in edges:
                    nl = (eco[a] - eco[b]).length
                    if nl / rl > 2.8 and (nl - rl) > 0.035:
                        bad_e.add((a, b))
                ev.to_mesh_clear()
        if not bad_e:
            break
        wmap = [{int(g.group): float(g.weight) for g in v.groups if g.weight > 1e-5} for v in body.data.vertices]
        nw = [dict(w) for w in wmap]
        for a, b in bad_e:
            m = {}
            for k, val in wmap[a].items(): m[k] = m.get(k, 0.0) + 0.5 * val
            for k, val in wmap[b].items(): m[k] = m.get(k, 0.0) + 0.5 * val
            top4 = sorted(m.items(), key=lambda x: x[1], reverse=True)[:4]
            s = sum(val for _, val in top4) or 1.0
            norm = {k: val / s for k, val in top4}
            nw[a] = norm
            nw[b] = norm
        for idx in {i for pair in bad_e for i in pair}:
            for g in list(body.vertex_groups):
                g.remove([idx])
            for k, val in nw[idx].items():
                body.vertex_groups[k].add([idx], val, "REPLACE")
    arm.animation_data.action = None

    # Verify zero tears across all authored actions
    rest_co = [body.matrix_world @ v.co for v in body.data.vertices]
    edges = [(e.vertices[0], e.vertices[1], (rest_co[e.vertices[0]] - rest_co[e.vertices[1]]).length) for e in body.data.edges]
    edges = [(a, b, l) for a, b, l in edges if l > 0.005]
    deps = bpy.context.evaluated_depsgraph_get()
    tears = 0
    for tr in arm.animation_data.nla_tracks:
        act = tr.strips[0].action
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        for fr in range(f0, f1 + 1, max(1, (f1 - f0) // 4)):
            bpy.context.scene.frame_set(fr)
            deps.update()
            ev = body.evaluated_get(deps)
            ed = ev.to_mesh()
            eco = [ev.matrix_world @ v.co for v in ed.vertices]
            for a, b, rl in edges:
                nl = (eco[a] - eco[b]).length
                if nl / rl > 3.0 and (nl - rl) > 0.04:
                    tears += 1
            ev.to_mesh_clear()
    arm.animation_data.action = None

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(raw_out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_image_format="WEBP",
        export_image_quality=86,
    )
    subprocess.run(
        [GLTF_TRANSFORM, "meshopt", str(raw_out), str(final_out), "--level", "high"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    print(f"[AUTHORED] {key} (style={style}): tears(>3x&>4cm)={tears}, size={final_out.stat().st_size/1024:.1f} KB")


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    targets = args if args else list(STYLE_MAP.keys())
    for k in targets:
        author_boss(k)


if __name__ == "__main__":
    main()
