"""v522 Size-Scaled Native 4-Beat Gait + 7-Archetype Zero-Spin Combat Strikes + Verlet Jiggle Across ALL 24 Bosses.

Phase 1 (Python/NumPy):
  - Scales Walk tempo (T ~ sqrt(eff_H / 1.48)), stride angle, knee lift, capped pelvis bob,
    and Attack/Slam/Cast timing directly from each boss's measured 3D height H, width W,
    in-game scale eff_H, lower-body type (legged/robed), and weapon archetype.
  - Authors all 8 clips (Idle, Walk, Attack, Slam, Cast, Stagger, Hit, Die) natively at 30fps
    using upgrade_monster_animations.py's world-space Catmull-Rom + 0.038s secondary lag engine.
  - Zero spinning (pelvis & gaze locked forward), clean armpits (shoulder raise <= 100deg).
"""
import json
import math
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import upgrade_monster_animations as uma

GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
MONSTERS_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
RAW_DIR = Path("/tmp/v522_raw")
ANIM_DIR = Path("/tmp/v522_anim")
OUT_DIR = Path("/tmp/v522_out")

# Measured 3D REST-pose dimensions (H, W) in meters, effective in-game height eff_H,
# lower-body class (legged/robed), weapon archetype, and existing Verlet jiggle bones.
BOSS_SPECS = {
    # --- Colossal / Heavy Giants (H = 2.55 - 2.75m) ---
    "dungeon_furnace":           {"H": 2.75, "W": 1.72, "eff_H": 2.75, "body": "legged", "arch": "heavy",      "extra": []},
    "dokkaebi_boss":             {"H": 2.65, "W": 1.41, "eff_H": 2.65, "body": "robed",  "arch": "heavy",      "extra": ["cape_01", "cape_02", "cape_03", "skirt_l", "skirt_r"]},
    "dungeon_vault":             {"H": 2.65, "W": 1.49, "eff_H": 2.65, "body": "legged", "arch": "heavy",      "extra": []},
    "dungeon_trial_flash":       {"H": 2.60, "W": 1.26, "eff_H": 2.60, "body": "legged", "arch": "dual",       "extra": []},
    "dungeon_trial_poison":      {"H": 2.55, "W": 1.36, "eff_H": 2.55, "body": "robed",  "arch": "greatsword", "extra": []},

    # --- Tall Act & Trial Bosses (H = 2.35 - 2.45m) ---
    "jeoseung_boss":             {"H": 2.45, "W": 1.28, "eff_H": 2.45, "body": "robed",  "arch": "greatsword", "extra": ["cape_back"]},
    "dungeon_archive":           {"H": 2.45, "W": 1.28, "eff_H": 2.45, "body": "robed",  "arch": "polearm",    "extra": []},
    "dungeon_trial_shadow":      {"H": 2.40, "W": 1.13, "eff_H": 2.40, "body": "legged", "arch": "dual",       "extra": []},
    "dungeon_trial_flame":       {"H": 2.38, "W": 1.27, "eff_H": 2.38, "body": "robed",  "arch": "fan",        "extra": []},
    "dungeon_trial_frost":       {"H": 2.38, "W": 1.13, "eff_H": 2.38, "body": "robed",  "arch": "caster",     "extra": []},
    "gumiho_boss":               {"H": 2.35, "W": 1.75, "eff_H": 2.35, "body": "robed",  "arch": "fan",        "extra": ["tail_mid", "tail_l", "tail_r"]},

    # --- Medium-Tall Midbosses (H = 2.04 - 2.19m) ---
    "gnarled_treant_midboss":    {"H": 2.19, "W": 1.64, "eff_H": 2.35, "body": "legged", "arch": "greatsword", "extra": []},
    "bamboo_wailer_midboss":     {"H": 2.15, "W": 1.35, "eff_H": 2.15, "body": "robed",  "arch": "dual",       "extra": ["cape_back"]},
    "bell_pagoda_midboss":       {"H": 2.15, "W": 1.95, "eff_H": 2.40, "body": "robed",  "arch": "heavy",      "extra": []},
    "bloodmoon_archer_midboss":  {"H": 2.15, "W": 1.51, "eff_H": 2.15, "body": "robed",  "arch": "bow",        "extra": ["cape_back"]},
    "bloodstone_priest_midboss": {"H": 2.12, "W": 1.47, "eff_H": 2.12, "body": "robed",  "arch": "polearm",    "extra": []},
    "bone_ferryman_midboss":     {"H": 2.10, "W": 1.75, "eff_H": 2.18, "body": "robed",  "arch": "polearm",    "extra": []},
    "gate_wraith_midboss":       {"H": 2.09, "W": 1.27, "eff_H": 2.09, "body": "robed",  "arch": "greatsword", "extra": ["cape_back"]},
    # imugi_king_boss renders at height * 1.45 in glbboss.js:321 -> treat effective mass as colossal (~2.95m)
    "imugi_king_boss":           {"H": 2.05, "W": 1.15, "eff_H": 2.95, "body": "legged", "arch": "polearm",    "extra": []},
    "ash_gatekeeper_midboss":    {"H": 2.04, "W": 1.47, "eff_H": 2.04, "body": "robed",  "arch": "polearm",    "extra": []},

    # --- Compact / Nimble Bosses (H = 1.64 - 1.96m) ---
    "frost_monk_midboss":        {"H": 1.96, "W": 1.60, "eff_H": 1.96, "body": "robed",  "arch": "polearm",    "extra": []},
    "abyss_warden_midboss":      {"H": 1.85, "W": 1.37, "eff_H": 1.85, "body": "robed",  "arch": "greatsword", "extra": ["cape_back"]},
    "obsidian_general_midboss":  {"H": 1.84, "W": 1.20, "eff_H": 1.84, "body": "robed",  "arch": "polearm",    "extra": ["cape_back"]},
    "oblivion_oar_midboss":      {"H": 1.64, "W": 1.15, "eff_H": 1.64, "body": "robed",  "arch": "caster",     "extra": []},
}


def compute_physics_params(spec: dict) -> dict:
    """Compute physically scaled stride, tempo, bob, and combat timing from 3D dimensions."""
    H = spec["H"]
    W = spec["W"]
    eff_H = spec["eff_H"]
    robed = (spec["body"] == "robed")
    arch = spec["arch"]

    # Pendulum period T ~ sqrt(L): gwibul (1.48m) = 0.88s, colossal (2.75m) = ~1.20-1.28s
    walk_dur = 0.88 * math.sqrt(eff_H / 1.48)
    if arch == "heavy" or W >= 1.64:
        walk_dur *= 1.07
    elif arch == "dual":
        walk_dur *= 0.92
    elif arch in ("fan", "caster"):
        walk_dur *= 0.97
    walk_dur = round(max(0.90, min(1.30, walk_dur)), 2)

    # Larger bosses take deliberate grounded strides (lower knee pump), smaller bosses stay nimble
    # Normalized size factor: 0.0 at 1.60m -> 1.0 at 2.80m
    sz = max(0.0, min(1.0, (eff_H - 1.60) / 1.20))
    st = 0.88 - 0.16 * sz          # 0.88 (compact) -> 0.72 (colossal)
    kn = 0.88 - 0.20 * sz          # 0.88 (compact) -> 0.68 (colossal)
    ar = 0.88 - 0.14 * sz          # 0.88 (compact) -> 0.74 (colossal)

    if robed:
        st *= 0.86
        kn *= 0.84
    if arch == "dual":
        st *= 1.08
        kn *= 1.06
        ar *= 1.05
    elif arch == "heavy":
        st *= 0.94
        kn *= 0.92
    elif arch in ("fan", "caster"):
        st *= 0.88
        kn *= 0.82
        ar *= 0.85

    # Vertical pelvis bob capped in meters so giants stomp heavily instead of hopping like goblins
    bob_down = min(0.044 * H * st, 0.072)
    bob_mid  = min(0.018 * H * st, 0.028)
    bob_up   = min(0.018 * H * st, 0.028)
    lean = 4.5 + 3.0 * (1.0 - sz)  # smaller nimble bosses lean forward more; giants stand taller
    if arch == "heavy":
        lean += 2.0
    elif arch in ("fan", "caster"):
        lean -= 1.5

    # Combat timing scaled smoothly with effective height and weapon weight
    size_t = math.sqrt(eff_H / 2.15)
    base_atk = {
        "heavy": 1.04, "greatsword": 0.98, "polearm": 0.94,
        "dual": 0.84, "bow": 0.94, "fan": 0.88, "caster": 0.94,
    }[arch]
    base_slam = {
        "heavy": 1.16, "greatsword": 1.08, "polearm": 1.04,
        "dual": 0.94, "bow": 1.04, "fan": 0.98, "caster": 1.04,
    }[arch]
    atk_dur = round(max(0.78, min(1.22, base_atk * size_t)), 2)
    slam_dur = round(max(0.88, min(1.34, base_slam * size_t)), 2)
    cast_dur = round(max(0.94, min(1.26, 1.04 * size_t)), 2)

    # Cap crouch/lunge translations in real meters so huge models don't teleport
    crouch = min(0.075 * H, 0.16)
    lunge = min(0.095 * H, 0.21)

    return {
        "H": H, "W": W, "eff_H": eff_H, "robed": robed, "arch": arch,
        "walk_dur": walk_dur, "st": st, "kn": kn, "ar": ar,
        "bob_down": bob_down, "bob_mid": bob_mid, "bob_up": bob_up, "lean": lean,
        "atk_dur": atk_dur, "slam_dur": slam_dur, "cast_dur": cast_dur,
        "crouch": crouch, "lunge": lunge,
    }


def scale_clip_times(frames, target_dur: float):
    """Uniformly rescale keyframe timestamps of a clip to target_dur."""
    orig_dur = frames[-1][0]
    if orig_dur <= 1e-6:
        return frames
    ratio = target_dur / orig_dur
    return [(round(t * ratio, 4), rots, locs) for t, rots, locs in frames]


def build_sized_idle(p: dict):
    """Size-scaled breathing idle with weapon-appropriate stance."""
    H = p["H"]
    arch = p["arch"]
    dur = round(1.55 + 0.45 * min(1.0, (p["eff_H"] - 1.6) / 1.2), 2)
    breath = min(0.012 * H, 0.024)

    # Distinct ready guard pose per weapon archetype
    if arch == "bow":
        arm_pose = {"upperarm_l": (-18, 8, -12), "forearm_l": (-26, 0, 0),
                    "upperarm_r": (-8, -6, 12), "forearm_r": (-34, 0, 0)}
    elif arch == "dual":
        arm_pose = {"upperarm_l": (-12, 8, -16), "forearm_l": (-40, 0, 0),
                    "upperarm_r": (-12, -8, 16), "forearm_r": (-40, 0, 0)}
    elif arch == "fan":
        arm_pose = {"upperarm_l": (-10, 10, -18), "forearm_l": (-34, 0, 0),
                    "upperarm_r": (-16, -10, 18), "forearm_r": (-38, 0, 0)}
    elif arch == "polearm":
        arm_pose = {"upperarm_l": (-8, 6, -10), "forearm_l": (-28, 0, 0),
                    "upperarm_r": (-14, -6, 12), "forearm_r": (-34, 0, 0)}
    elif arch == "caster":
        arm_pose = {"upperarm_l": (-12, 8, -12), "forearm_l": (-32, 0, 0),
                    "upperarm_r": (-16, -8, 12), "forearm_r": (-36, 0, 0)}
    else:  # heavy / greatsword
        arm_pose = {"upperarm_l": (4, 0, -10), "forearm_l": (-24, 0, 0),
                    "upperarm_r": (-6, 4, 12), "forearm_r": (-30, 0, 0)}

    def frame(chest_x, head_x, hip_y, sway_z, arm_dx):
        r = {
            "pelvis": (3, sway_z * 0.6, sway_z * 0.5),
            "spine": (2, 0, 0),
            "chest": (chest_x, -sway_z * 0.5, -sway_z * 0.4),
            "head": (head_x, sway_z * 0.4, 0),
            "thigh_l": (-6, 0, 0), "shin_l": (12, 0, 0),
            "thigh_r": (-6, 0, 0), "shin_r": (12, 0, 0),
        }
        for k, (ax, ay, az) in arm_pose.items():
            r[k] = (ax + arm_dx, ay, az)
        return r, {"pelvis": (0.0, hip_y, 0.0)}

    r0, l0 = frame(3.0, -2.0, -breath * 0.5, -1.5, 0.0)
    r1, l1 = frame(0.5, -4.0,  breath * 0.8,  1.5, -3.5)
    r2, l2 = frame(3.5, -1.5, -breath * 0.7,  1.0,  2.0)
    return [
        (0.00, r0, l0),
        (round(dur * 0.48, 3), r1, l1),
        (round(dur * 0.78, 3), r2, l2),
        (dur, r0, l0),
    ]


def build_sized_walk(p: dict):
    """4-beat native Walk scaled directly to the boss's physical size, weight, and robe class."""
    T = p["walk_dur"]
    st, kn, ar = p["st"], p["kn"], p["ar"]
    bd, bm, bu = p["bob_down"], p["bob_mid"], p["bob_up"]
    ln = p["lean"]
    arch = p["arch"]

    # Weapon-aware arm offsets during Walk (e.g., bow stays steadier, heavy swings heavier)
    if arch == "bow":
        ar_l, ar_r = ar * 0.45, ar * 0.65
        base_ul, base_ur = (-14, 6, -10), (4, 0, 10)
    elif arch == "heavy":
        ar_l, ar_r = ar * 0.85, ar * 0.70
        base_ul, base_ur = (2, 0, -10), (-4, 0, 12)
    elif arch == "fan":
        ar_l, ar_r = ar * 0.75, ar * 0.75
        base_ul, base_ur = (-6, 4, -14), (-6, -4, 14)
    else:
        ar_l, ar_r = ar, ar
        base_ul, base_ur = (0, 0, -8), (0, 0, 8)

    def add3(a, b):
        return (a[0] + b[0], a[1] + b[1], a[2] + b[2])

    # 8 phases over 1 full cycle [0 .. T]
    walk = [
        (0.000 * T, {
            "pelvis": (ln * 0.8, 7 * st, 2.0 * st), "spine": (ln * 0.5, -3.5 * st, 0),
            "chest": (ln * 0.8, -8 * st, -2.0 * st), "head": (-ln * 0.7, 4.5 * st, 0),
            "thigh_l": (-32 * st, 0, 0), "shin_l": (12 * kn, 0, 0), "foot_l": (-9 * st, 0, 0),
            "thigh_r": (24 * st, 0, 0),  "shin_r": (24 * kn, 0, 0), "foot_r": (16 * st, 0, 0),
            "upperarm_l": add3(base_ul, (20 * ar_l, 0, 0)),  "forearm_l": (-22 * ar_l, 0, 0),
            "upperarm_r": add3(base_ur, (-22 * ar_r, 0, 0)), "forearm_r": (-34 * ar_r, 0, 0),
        }, {"pelvis": (0.0, -bm, 0.0)}),

        (0.125 * T, {
            "pelvis": (ln * 1.05, 4.5 * st, 2.8 * st), "spine": (ln * 0.6, -2 * st, 0),
            "chest": (ln * 1.0, -5.5 * st, -2.0 * st), "head": (-ln * 0.8, 3 * st, 0),
            "thigh_l": (-22 * st, 0, 0), "shin_l": (30 * kn, 0, 0), "foot_l": (-7 * st, 0, 0),
            "thigh_r": (26 * st, 0, 0),  "shin_r": (44 * kn, 0, 0), "foot_r": (20 * st, 0, 0),
            "upperarm_l": add3(base_ul, (14 * ar_l, 0, -1)), "forearm_l": (-26 * ar_l, 0, 0),
            "upperarm_r": add3(base_ur, (-14 * ar_r, 0, 1)), "forearm_r": (-38 * ar_r, 0, 0),
        }, {"pelvis": (0.0, -bd, 0.0)}),

        (0.250 * T, {
            "pelvis": (ln * 0.7, 0, 1.0 * st), "spine": (ln * 0.4, 0, 0),
            "chest": (ln * 0.7, 0, 0), "head": (-ln * 0.55, 0, 0),
            "thigh_l": (-6 * st, 0, 0),  "shin_l": (10 * kn, 0, 0), "foot_l": (-3 * st, 0, 0),
            "thigh_r": (-12 * st, 0, 0), "shin_r": (62 * kn, 0, 0), "foot_r": (11 * st, 0, 0),
            "upperarm_l": add3(base_ul, (2 * ar_l, 0, -1)),  "forearm_l": (-28 * ar_l, 0, 0),
            "upperarm_r": add3(base_ur, (-2 * ar_r, 0, 1)),  "forearm_r": (-30 * ar_r, 0, 0),
        }, {"pelvis": (0.0, bu * 0.65, 0.0)}),

        (0.375 * T, {
            "pelvis": (ln * 0.7, -4.5 * st, -1.0 * st), "spine": (ln * 0.4, 2 * st, 0),
            "chest": (ln * 0.7, 5.5 * st, 1.0 * st), "head": (-ln * 0.55, -3 * st, 0),
            "thigh_l": (14 * st, 0, 0),  "shin_l": (12 * kn, 0, 0), "foot_l": (5 * st, 0, 0),
            "thigh_r": (-34 * st, 0, 0), "shin_r": (32 * kn, 0, 0), "foot_r": (-6 * st, 0, 0),
            "upperarm_l": add3(base_ul, (-15 * ar_l, 0, 0)), "forearm_l": (-34 * ar_l, 0, 0),
            "upperarm_r": add3(base_ur, (13 * ar_r, 0, 0)),  "forearm_r": (-24 * ar_r, 0, 0),
        }, {"pelvis": (0.0, bu, 0.0)}),

        (0.500 * T, {
            "pelvis": (ln * 0.8, -7 * st, -2.0 * st), "spine": (ln * 0.5, 3.5 * st, 0),
            "chest": (ln * 0.8, 8 * st, 2.0 * st), "head": (-ln * 0.7, -4.5 * st, 0),
            "thigh_r": (-32 * st, 0, 0), "shin_r": (12 * kn, 0, 0), "foot_r": (-9 * st, 0, 0),
            "thigh_l": (24 * st, 0, 0),  "shin_l": (24 * kn, 0, 0), "foot_l": (16 * st, 0, 0),
            "upperarm_r": add3(base_ur, (20 * ar_r, 0, 0)),  "forearm_r": (-22 * ar_r, 0, 0),
            "upperarm_l": add3(base_ul, (-22 * ar_l, 0, 0)), "forearm_l": (-34 * ar_l, 0, 0),
        }, {"pelvis": (0.0, -bm, 0.0)}),

        (0.625 * T, {
            "pelvis": (ln * 1.05, -4.5 * st, -2.8 * st), "spine": (ln * 0.6, 2 * st, 0),
            "chest": (ln * 1.0, 5.5 * st, 2.0 * st), "head": (-ln * 0.8, -3 * st, 0),
            "thigh_r": (-22 * st, 0, 0), "shin_r": (30 * kn, 0, 0), "foot_r": (-7 * st, 0, 0),
            "thigh_l": (26 * st, 0, 0),  "shin_l": (44 * kn, 0, 0), "foot_l": (20 * st, 0, 0),
            "upperarm_r": add3(base_ur, (14 * ar_r, 0, 1)),  "forearm_r": (-26 * ar_r, 0, 0),
            "upperarm_l": add3(base_ul, (-14 * ar_l, 0, -1)), "forearm_l": (-38 * ar_l, 0, 0),
        }, {"pelvis": (0.0, -bd, 0.0)}),

        (0.750 * T, {
            "pelvis": (ln * 0.7, 0, -1.0 * st), "spine": (ln * 0.4, 0, 0),
            "chest": (ln * 0.7, 0, 0), "head": (-ln * 0.55, 0, 0),
            "thigh_r": (-6 * st, 0, 0),  "shin_r": (10 * kn, 0, 0), "foot_r": (-3 * st, 0, 0),
            "thigh_l": (-12 * st, 0, 0), "shin_l": (62 * kn, 0, 0), "foot_l": (11 * st, 0, 0),
            "upperarm_r": add3(base_ur, (2 * ar_r, 0, 1)),   "forearm_r": (-28 * ar_r, 0, 0),
            "upperarm_l": add3(base_ul, (-2 * ar_l, 0, -1)), "forearm_l": (-30 * ar_l, 0, 0),
        }, {"pelvis": (0.0, bu * 0.65, 0.0)}),

        (0.875 * T, {
            "pelvis": (ln * 0.7, 4.5 * st, 1.0 * st), "spine": (ln * 0.4, -2 * st, 0),
            "chest": (ln * 0.7, -5.5 * st, -1.0 * st), "head": (-ln * 0.55, 3 * st, 0),
            "thigh_r": (14 * st, 0, 0),  "shin_r": (12 * kn, 0, 0), "foot_r": (5 * st, 0, 0),
            "thigh_l": (-34 * st, 0, 0), "shin_l": (32 * kn, 0, 0), "foot_l": (-6 * st, 0, 0),
            "upperarm_r": add3(base_ur, (-15 * ar_r, 0, 0)), "forearm_r": (-34 * ar_r, 0, 0),
            "upperarm_l": add3(base_ul, (13 * ar_l, 0, 0)),  "forearm_l": (-24 * ar_l, 0, 0),
        }, {"pelvis": (0.0, bu, 0.0)}),

        (1.000 * T, {
            "pelvis": (ln * 0.8, 7 * st, 2.0 * st), "spine": (ln * 0.5, -3.5 * st, 0),
            "chest": (ln * 0.8, -8 * st, -2.0 * st), "head": (-ln * 0.7, 4.5 * st, 0),
            "thigh_l": (-32 * st, 0, 0), "shin_l": (12 * kn, 0, 0), "foot_l": (-9 * st, 0, 0),
            "thigh_r": (24 * st, 0, 0),  "shin_r": (24 * kn, 0, 0), "foot_r": (16 * st, 0, 0),
            "upperarm_l": add3(base_ul, (20 * ar_l, 0, 0)),  "forearm_l": (-22 * ar_l, 0, 0),
            "upperarm_r": add3(base_ur, (-22 * ar_r, 0, 0)), "forearm_r": (-34 * ar_r, 0, 0),
        }, {"pelvis": (0.0, -bm, 0.0)}),
    ]
    return walk


def build_archetype_combat(p: dict, idle_r0: dict, idle_l0: dict):
    """Build Attack, Slam, Cast tailored to each of the 7 weapon archetypes.
    All strikes keep pelvis/gaze aimed forward (zero spinning) and clean shoulder angles.
    """
    arch = p["arch"]
    cr = p["crouch"]
    lg = p["lunge"]
    tA = p["atk_dur"]
    tS = p["slam_dur"]
    tC = p["cast_dur"]
    robed = p["robed"]
    # Keep shoulder lift slightly tighter on robed models to protect armpit P99
    sh = 0.88 if robed else 1.00

    # --- 1. ATTACK ---
    if arch == "heavy":
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.26 * tA, {"pelvis": (8, 14, -3), "spine": (0, 10, 0), "chest": (-6, 18, -4), "head": (4, -24, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-14, 0, 0), "shin_r": (30, 0, 0),
                         "upperarm_r": (-74 * sh, 22, 34), "forearm_r": (-44, 0, 0),
                         "upperarm_l": (-34 * sh, -14, -18), "forearm_l": (-48, 0, 0)},
                        {"pelvis": (0, -cr * 0.85, -lg * 0.40)}),
            (0.40 * tA, {"pelvis": (10, 16, -4), "spine": (-2, 12, 0), "chest": (-8, 22, -5), "head": (6, -28, 0),
                         "thigh_l": (-22, 0, 0), "shin_l": (42, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (34, 0, 0),
                         "upperarm_r": (-86 * sh, 26, 38), "forearm_r": (-50, 0, 0),
                         "upperarm_l": (-40 * sh, -16, -20), "forearm_l": (-52, 0, 0)},
                        {"pelvis": (0, -cr, -lg * 0.48)}),
            (0.55 * tA, {"pelvis": (18, -16, 4), "spine": (10, -12, 0), "chest": (20, -22, 5), "head": (-12, 24, 0),
                         "thigh_l": (-34, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (22, 0, 0), "shin_r": (20, 0, 0),
                         "upperarm_r": (-50 * sh, -44, -20), "forearm_r": (-16, 0, 0),
                         "upperarm_l": (28, 14, -22), "forearm_l": (-30, 0, 0)},
                        {"pelvis": (0, -cr * 1.05, lg)}),
            (0.70 * tA, {"pelvis": (15, -18, 3), "spine": (8, -10, 0), "chest": (16, -20, 4), "head": (-10, 22, 0),
                         "thigh_l": (-30, 0, 0), "shin_l": (40, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_r": (-32 * sh, -48, -22), "forearm_r": (-22, 0, 0),
                         "upperarm_l": (24, 12, -18), "forearm_l": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 0.90, lg * 0.85)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    elif arch == "greatsword":
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.25 * tA, {"pelvis": (6, 16, -3), "spine": (2, 10, 0), "chest": (-4, 20, -3), "head": (2, -26, 0),
                         "thigh_l": (-16, 0, 0), "shin_l": (32, 0, 0), "thigh_r": (-12, 0, 0), "shin_r": (26, 0, 0),
                         "upperarm_r": (-64 * sh, 30, 32), "forearm_r": (-38, 0, 0),
                         "upperarm_l": (-30 * sh, -14, -18), "forearm_l": (-46, 0, 0)},
                        {"pelvis": (0, -cr * 0.75, -lg * 0.35)}),
            (0.38 * tA, {"pelvis": (8, 18, -4), "spine": (0, 12, 0), "chest": (-6, 24, -4), "head": (4, -30, 0),
                         "thigh_l": (-20, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (-14, 0, 0), "shin_r": (30, 0, 0),
                         "upperarm_r": (-76 * sh, 34, 36), "forearm_r": (-44, 0, 0),
                         "upperarm_l": (-36 * sh, -16, -20), "forearm_l": (-50, 0, 0)},
                        {"pelvis": (0, -cr * 0.90, -lg * 0.45)}),
            (0.53 * tA, {"pelvis": (14, -18, 3), "spine": (8, -12, 0), "chest": (16, -24, 4), "head": (-8, 26, 0),
                         "thigh_l": (-30, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (20, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_r": (-44 * sh, -48, -18), "forearm_r": (-14, 0, 0),
                         "upperarm_l": (26, 16, -20), "forearm_l": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 0.95, lg * 0.95)}),
            (0.68 * tA, {"pelvis": (12, -20, 2), "spine": (6, -10, 0), "chest": (14, -22, 3), "head": (-6, 24, 0),
                         "thigh_l": (-26, 0, 0), "shin_l": (34, 0, 0), "thigh_r": (16, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-28 * sh, -52, -20), "forearm_r": (-20, 0, 0),
                         "upperarm_l": (22, 12, -16), "forearm_l": (-26, 0, 0)},
                        {"pelvis": (0, -cr * 0.80, lg * 0.80)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    elif arch == "dual":
        # Fast alternating Right -> Left twin-blade cross slash!
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.20 * tA, {"pelvis": (10, 14, -2), "spine": (6, 8, 0), "chest": (6, 16, -2), "head": (-4, -20, 0),
                         "thigh_l": (-20, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (-14, 0, 0), "shin_r": (30, 0, 0),
                         "upperarm_r": (-66 * sh, 24, 30), "forearm_r": (-44, 0, 0),
                         "upperarm_l": (16, -10, -18), "forearm_l": (-40, 0, 0)},
                        {"pelvis": (0, -cr * 0.80, -lg * 0.25)}),
            # Strike 1: Right slash
            (0.38 * tA, {"pelvis": (14, -14, 3), "spine": (8, -10, 0), "chest": (14, -18, 3), "head": (-8, 20, 0),
                         "thigh_l": (-30, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_r": (-46 * sh, -40, -16), "forearm_r": (-16, 0, 0),
                         "upperarm_l": (-66 * sh, -24, -30), "forearm_l": (-46, 0, 0)},
                        {"pelvis": (0, -cr * 0.90, lg * 0.70)}),
            # Strike 2: Left cross slash
            (0.60 * tA, {"pelvis": (16, 14, -3), "spine": (8, 10, 0), "chest": (16, 18, -3), "head": (-8, -20, 0),
                         "thigh_r": (-32, 0, 0), "shin_r": (40, 0, 0), "thigh_l": (20, 0, 0), "shin_l": (18, 0, 0),
                         "upperarm_l": (-48 * sh, 40, 16), "forearm_l": (-16, 0, 0),
                         "upperarm_r": (24, 16, 22), "forearm_r": (-32, 0, 0)},
                        {"pelvis": (0, -cr * 0.95, lg * 1.00)}),
            (0.76 * tA, {"pelvis": (12, 10, -2), "spine": (6, 6, 0), "chest": (10, 12, -2), "head": (-6, -14, 0),
                         "thigh_r": (-26, 0, 0), "shin_r": (34, 0, 0), "thigh_l": (14, 0, 0), "shin_l": (16, 0, 0),
                         "upperarm_l": (-32 * sh, 36, 14), "forearm_l": (-24, 0, 0),
                         "upperarm_r": (18, 12, 18), "forearm_r": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 0.75, lg * 0.75)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    elif arch == "polearm":
        # Long piercing forward spear / glaive / trident thrust!
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.24 * tA, {"pelvis": (6, 16, -2), "spine": (2, 8, 0), "chest": (2, 16, -2), "head": (-2, -22, 0),
                         "thigh_l": (-16, 0, 0), "shin_l": (30, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (34, 0, 0),
                         "upperarm_r": (24, 14, 22), "forearm_r": (-64, 0, 0),
                         "upperarm_l": (-36 * sh, -10, -14), "forearm_l": (-36, 0, 0)},
                        {"pelvis": (0, -cr * 0.70, -lg * 0.55)}),
            (0.38 * tA, {"pelvis": (8, 18, -3), "spine": (2, 10, 0), "chest": (2, 18, -3), "head": (-2, -24, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (34, 0, 0), "thigh_r": (-22, 0, 0), "shin_r": (38, 0, 0),
                         "upperarm_r": (30, 16, 26), "forearm_r": (-70, 0, 0),
                         "upperarm_l": (-42 * sh, -12, -16), "forearm_l": (-40, 0, 0)},
                        {"pelvis": (0, -cr * 0.80, -lg * 0.65)}),
            # Explosive linear thrust forward
            (0.52 * tA, {"pelvis": (16, -12, 2), "spine": (8, -8, 0), "chest": (16, -14, 2), "head": (-10, 16, 0),
                         "thigh_l": (-34, 0, 0), "shin_l": (40, 0, 0), "thigh_r": (24, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-78 * sh, -10, 6), "forearm_r": (-10, 0, 0),
                         "upperarm_l": (22, 12, -18), "forearm_l": (-32, 0, 0)},
                        {"pelvis": (0, -cr * 0.90, lg * 1.15)}),
            (0.68 * tA, {"pelvis": (14, -10, 2), "spine": (6, -6, 0), "chest": (12, -12, 2), "head": (-8, 14, 0),
                         "thigh_l": (-28, 0, 0), "shin_l": (34, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-66 * sh, -8, 6), "forearm_r": (-16, 0, 0),
                         "upperarm_l": (18, 10, -16), "forearm_l": (-30, 0, 0)},
                        {"pelvis": (0, -cr * 0.78, lg * 0.92)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    elif arch == "bow":
        # Left hand holds bow straight forward; right hand draws string to cheek & releases!
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.28 * tA, {"pelvis": (4, 18, 0), "spine": (2, 10, 0), "chest": (0, 20, 0), "head": (0, -28, 0),
                         "thigh_l": (-14, 0, 0), "shin_l": (24, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_l": (-76 * sh, 12, -8), "forearm_l": (-12, 0, 0),
                         "upperarm_r": (-68 * sh, 28, 36), "forearm_r": (-76, 0, 0)},
                        {"pelvis": (0, -cr * 0.50, -lg * 0.25)}),
            # Full tension draw hold
            (0.48 * tA, {"pelvis": (5, 20, 0), "spine": (2, 12, 0), "chest": (-2, 22, 0), "head": (0, -32, 0),
                         "thigh_l": (-16, 0, 0), "shin_l": (28, 0, 0), "thigh_r": (12, 0, 0), "shin_r": (20, 0, 0),
                         "upperarm_l": (-80 * sh, 14, -8), "forearm_l": (-10, 0, 0),
                         "upperarm_r": (-72 * sh, 34, 42), "forearm_r": (-86, 0, 0)},
                        {"pelvis": (0, -cr * 0.58, -lg * 0.30)}),
            # Crisp release recoil!
            (0.58 * tA, {"pelvis": (2, 14, 0), "spine": (0, 8, 0), "chest": (-6, 14, 0), "head": (2, -20, 0),
                         "thigh_l": (-14, 0, 0), "shin_l": (24, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_l": (-84 * sh, 10, -10), "forearm_l": (-14, 0, 0),
                         "upperarm_r": (-52 * sh, 44, 52), "forearm_r": (-34, 0, 0)},
                        {"pelvis": (0, -cr * 0.45, -lg * 0.45)}),
            (0.74 * tA, {"pelvis": (3, 12, 0), "spine": (1, 6, 0), "chest": (-2, 12, 0), "head": (0, -18, 0),
                         "thigh_l": (-12, 0, 0), "shin_l": (22, 0, 0), "thigh_r": (8, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_l": (-68 * sh, 8, -10), "forearm_l": (-18, 0, 0),
                         "upperarm_r": (-36 * sh, 28, 36), "forearm_r": (-32, 0, 0)},
                        {"pelvis": (0, -cr * 0.35, -lg * 0.28)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    elif arch == "fan":
        # Graceful sweeping twin-fan wave!
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.26 * tA, {"pelvis": (4, 16, -2), "spine": (0, 10, 0), "chest": (-4, 18, -3), "head": (2, -24, 0),
                         "thigh_l": (-14, 0, 0), "shin_l": (26, 0, 0), "thigh_r": (-10, 0, 0), "shin_r": (20, 0, 0),
                         "upperarm_r": (-66 * sh, 26, 36), "forearm_r": (-36, 0, 0),
                         "upperarm_l": (-44 * sh, -16, -28), "forearm_l": (-40, 0, 0)},
                        {"pelvis": (0, -cr * 0.55, -lg * 0.25)}),
            (0.46 * tA, {"pelvis": (10, -16, 3), "spine": (6, -10, 0), "chest": (12, -20, 3), "head": (-6, 24, 0),
                         "thigh_l": (-24, 0, 0), "shin_l": (30, 0, 0), "thigh_r": (16, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-52 * sh, -40, -16), "forearm_r": (-14, 0, 0),
                         "upperarm_l": (-58 * sh, -22, -32), "forearm_l": (-34, 0, 0)},
                        {"pelvis": (0, -cr * 0.65, lg * 0.72)}),
            (0.68 * tA, {"pelvis": (10, 14, -2), "spine": (6, 8, 0), "chest": (12, 16, -2), "head": (-6, -20, 0),
                         "thigh_r": (-24, 0, 0), "shin_r": (30, 0, 0), "thigh_l": (14, 0, 0), "shin_l": (16, 0, 0),
                         "upperarm_l": (-54 * sh, 38, 16), "forearm_l": (-14, 0, 0),
                         "upperarm_r": (-28 * sh, -24, 18), "forearm_r": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 0.60, lg * 0.82)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]
    else:  # caster
        attack = [
            (0.00 * tA, idle_r0, idle_l0),
            (0.30 * tA, {"pelvis": (-4, 12, 0), "spine": (-4, 8, 0), "chest": (-8, 14, 0), "head": (-4, -18, 0),
                         "thigh_l": (-12, 0, 0), "shin_l": (22, 0, 0), "thigh_r": (-12, 0, 0), "shin_r": (22, 0, 0),
                         "upperarm_r": (-76 * sh, 16, 26), "forearm_r": (-44, 0, 0),
                         "upperarm_l": (-48 * sh, -12, -20), "forearm_l": (-38, 0, 0)},
                        {"pelvis": (0, -cr * 0.45, -lg * 0.25)}),
            (0.50 * tA, {"pelvis": (12, -10, 0), "spine": (8, -6, 0), "chest": (14, -12, 0), "head": (-8, 14, 0),
                         "thigh_l": (-22, 0, 0), "shin_l": (28, 0, 0), "thigh_r": (14, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-72 * sh, -18, 6), "forearm_r": (-12, 0, 0),
                         "upperarm_l": (-38 * sh, 12, -16), "forearm_l": (-24, 0, 0)},
                        {"pelvis": (0, -cr * 0.55, lg * 0.70)}),
            (0.70 * tA, {"pelvis": (8, -8, 0), "spine": (4, -4, 0), "chest": (10, -8, 0), "head": (-6, 10, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (24, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (14, 0, 0),
                         "upperarm_r": (-58 * sh, -14, 8), "forearm_r": (-18, 0, 0),
                         "upperarm_l": (-30 * sh, 8, -14), "forearm_l": (-26, 0, 0)},
                        {"pelvis": (0, -cr * 0.45, lg * 0.55)}),
            (1.00 * tA, idle_r0, idle_l0),
        ]

    # --- 2. SLAM (Heavy signature power attack per archetype) ---
    if arch in ("heavy", "greatsword"):
        # Towering overhead crater smash (clean <= 104deg shoulder raise)
        ov = -96 if not robed else -72
        slam = [
            (0.00 * tS, idle_r0, idle_l0),
            (0.28 * tS, {"pelvis": (-6, 6, 0), "spine": (-8, 4, 0), "chest": (-14, 6, 0), "head": (-10, -6, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-14, 0, 0), "shin_r": (28, 0, 0),
                         "upperarm_r": (ov * 0.90, 8, 18), "forearm_r": (-42, 0, 0),
                         "upperarm_l": (ov * 0.84, -8, -18), "forearm_l": (-46, 0, 0)},
                        {"pelvis": (0, -cr * 0.70, -lg * 0.35)}),
            (0.42 * tS, {"pelvis": (-8, 8, 0), "spine": (-10, 6, 0), "chest": (-16, 8, 0), "head": (-12, -8, 0),
                         "thigh_l": (-22, 0, 0), "shin_l": (42, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (32, 0, 0),
                         "upperarm_r": (ov, 10, 20), "forearm_r": (-46, 0, 0),
                         "upperarm_l": (ov * 0.94, -10, -20), "forearm_l": (-50, 0, 0)},
                        {"pelvis": (0, -cr * 0.85, -lg * 0.45)}),
            # Explosive downward crater smash!
            (0.56 * tS, {"pelvis": (24, -6, 0), "spine": (14, -4, 0), "chest": (26, -6, 0), "head": (-16, 6, 0),
                         "thigh_l": (-38, 0, 0), "shin_l": (52, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (22, 0, 0),
                         "upperarm_r": (-34, -14, 8), "forearm_r": (-12, 0, 0),
                         "upperarm_l": (-28, 14, -12), "forearm_l": (-16, 0, 0)},
                        {"pelvis": (0, -cr * 1.35, lg * 1.05)}),
            # Impact crater hold
            (0.72 * tS, {"pelvis": (22, -6, 0), "spine": (12, -4, 0), "chest": (22, -6, 0), "head": (-14, 6, 0),
                         "thigh_l": (-34, 0, 0), "shin_l": (48, 0, 0), "thigh_r": (16, 0, 0), "shin_r": (20, 0, 0),
                         "upperarm_r": (-26, -12, 10), "forearm_r": (-18, 0, 0),
                         "upperarm_l": (-22, 12, -14), "forearm_l": (-22, 0, 0)},
                        {"pelvis": (0, -cr * 1.20, lg * 0.92)}),
            (1.00 * tS, idle_r0, idle_l0),
        ]
    elif arch == "dual":
        # Double X-scissor forward lunge
        slam = [
            (0.00 * tS, idle_r0, idle_l0),
            (0.32 * tS, {"pelvis": (14, 0, 0), "spine": (8, 0, 0), "chest": (10, 0, 0), "head": (-12, 0, 0),
                         "thigh_l": (-26, 0, 0), "shin_l": (48, 0, 0), "thigh_r": (-26, 0, 0), "shin_r": (48, 0, 0),
                         "upperarm_r": (-64 * sh, 30, 40), "forearm_r": (-44, 0, 0),
                         "upperarm_l": (-64 * sh, -30, -40), "forearm_l": (-44, 0, 0)},
                        {"pelvis": (0, -cr * 1.15, -lg * 0.45)}),
            (0.50 * tS, {"pelvis": (20, 0, 0), "spine": (12, 0, 0), "chest": (22, 0, 0), "head": (-14, 0, 0),
                         "thigh_l": (-36, 0, 0), "shin_l": (42, 0, 0), "thigh_r": (24, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_r": (-46 * sh, -42, -16), "forearm_r": (-14, 0, 0),
                         "upperarm_l": (-46 * sh, 42, 16), "forearm_l": (-14, 0, 0)},
                        {"pelvis": (0, -cr * 1.05, lg * 1.25)}),
            (0.70 * tS, {"pelvis": (16, 0, 0), "spine": (8, 0, 0), "chest": (16, 0, 0), "head": (-10, 0, 0),
                         "thigh_l": (-30, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-30 * sh, -36, -12), "forearm_r": (-22, 0, 0),
                         "upperarm_l": (-30 * sh, 36, 12), "forearm_l": (-22, 0, 0)},
                        {"pelvis": (0, -cr * 0.85, lg * 0.95)}),
            (1.00 * tS, idle_r0, idle_l0),
        ]
    elif arch == "polearm":
        # Wide sweeping horizontal polearm cleave!
        slam = [
            (0.00 * tS, idle_r0, idle_l0),
            (0.34 * tS, {"pelvis": (8, 20, -3), "spine": (2, 12, 0), "chest": (-2, 24, -4), "head": (2, -32, 0),
                         "thigh_l": (-20, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (30, 0, 0),
                         "upperarm_r": (-66 * sh, 34, 38), "forearm_r": (-34, 0, 0),
                         "upperarm_l": (-36 * sh, -16, -18), "forearm_l": (-46, 0, 0)},
                        {"pelvis": (0, -cr * 0.85, -lg * 0.40)}),
            (0.52 * tS, {"pelvis": (16, -20, 3), "spine": (8, -14, 0), "chest": (18, -26, 4), "head": (-10, 32, 0),
                         "thigh_l": (-34, 0, 0), "shin_l": (42, 0, 0), "thigh_r": (22, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_r": (-50 * sh, -52, -18), "forearm_r": (-12, 0, 0),
                         "upperarm_l": (28, 16, -20), "forearm_l": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 1.00, lg * 1.05)}),
            (0.70 * tS, {"pelvis": (12, -18, 2), "spine": (6, -12, 0), "chest": (14, -22, 3), "head": (-8, 26, 0),
                         "thigh_l": (-28, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-34 * sh, -48, -16), "forearm_r": (-18, 0, 0),
                         "upperarm_l": (22, 12, -16), "forearm_l": (-26, 0, 0)},
                        {"pelvis": (0, -cr * 0.82, lg * 0.85)}),
            (1.00 * tS, idle_r0, idle_l0),
        ]
    elif arch == "bow":
        # Deep crouched charged power shot!
        slam = [
            (0.00 * tS, idle_r0, idle_l0),
            (0.42 * tS, {"pelvis": (10, 22, 0), "spine": (4, 12, 0), "chest": (0, 24, 0), "head": (-2, -34, 0),
                         "thigh_l": (-24, 0, 0), "shin_l": (40, 0, 0), "thigh_r": (16, 0, 0), "shin_r": (26, 0, 0),
                         "upperarm_l": (-82 * sh, 16, -8), "forearm_l": (-8, 0, 0),
                         "upperarm_r": (-74 * sh, 38, 46), "forearm_r": (-92, 0, 0)},
                        {"pelvis": (0, -cr * 0.90, -lg * 0.45)}),
            (0.56 * tS, {"pelvis": (2, 14, 0), "spine": (-4, 8, 0), "chest": (-10, 14, 0), "head": (4, -20, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (30, 0, 0), "thigh_r": (12, 0, 0), "shin_r": (20, 0, 0),
                         "upperarm_l": (-88 * sh, 10, -12), "forearm_l": (-14, 0, 0),
                         "upperarm_r": (-48 * sh, 48, 56), "forearm_r": (-28, 0, 0)},
                        {"pelvis": (0, -cr * 0.65, -lg * 0.68)}),
            (0.74 * tS, {"pelvis": (4, 12, 0), "spine": (0, 6, 0), "chest": (-4, 12, 0), "head": (0, -18, 0),
                         "thigh_l": (-14, 0, 0), "shin_l": (24, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_l": (-66 * sh, 8, -10), "forearm_l": (-18, 0, 0),
                         "upperarm_r": (-34 * sh, 28, 34), "forearm_r": (-30, 0, 0)},
                        {"pelvis": (0, -cr * 0.45, -lg * 0.40)}),
            (1.00 * tS, idle_r0, idle_l0),
        ]
    else:  # fan / caster: two-hand forward wave burst
        slam = [
            (0.00 * tS, idle_r0, idle_l0),
            (0.36 * tS, {"pelvis": (-6, 0, 0), "spine": (-8, 0, 0), "chest": (-12, 0, 0), "head": (-8, 0, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (34, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (34, 0, 0),
                         "upperarm_r": (-76 * sh, 22, 34), "forearm_r": (-52, 0, 0),
                         "upperarm_l": (-76 * sh, -22, -34), "forearm_l": (-52, 0, 0)},
                        {"pelvis": (0, -cr * 0.75, -lg * 0.35)}),
            (0.54 * tS, {"pelvis": (16, 0, 0), "spine": (10, 0, 0), "chest": (18, 0, 0), "head": (-10, 0, 0),
                         "thigh_l": (-28, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (18, 0, 0), "shin_r": (16, 0, 0),
                         "upperarm_r": (-74 * sh, -16, 10), "forearm_r": (-12, 0, 0),
                         "upperarm_l": (-74 * sh, 16, -10), "forearm_l": (-12, 0, 0)},
                        {"pelvis": (0, -cr * 0.85, lg * 0.90)}),
            (0.72 * tS, {"pelvis": (12, 0, 0), "spine": (6, 0, 0), "chest": (12, 0, 0), "head": (-8, 0, 0),
                         "thigh_l": (-22, 0, 0), "shin_l": (30, 0, 0), "thigh_r": (14, 0, 0), "shin_r": (14, 0, 0),
                         "upperarm_r": (-58 * sh, -12, 12), "forearm_r": (-18, 0, 0),
                         "upperarm_l": (-58 * sh, 12, -12), "forearm_l": (-18, 0, 0)},
                        {"pelvis": (0, -cr * 0.65, lg * 0.70)}),
            (1.00 * tS, idle_r0, idle_l0),
        ]

    # --- 3. CAST ---
    ov_c = -88 if not robed else -82
    if arch == "bow":
        # Skyward arrow-rain volley!
        cast = [
            (0.00 * tC, idle_r0, idle_l0),
            (0.34 * tC, {"pelvis": (-8, 16, 0), "spine": (-10, 8, 0), "chest": (-18, 16, 0), "head": (-22, -24, 0),
                         "thigh_l": (-14, 0, 0), "shin_l": (26, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_l": (ov_c, 10, -10), "forearm_l": (-10, 0, 0),
                         "upperarm_r": (-66 * sh, 28, 36), "forearm_r": (-84, 0, 0)},
                        {"pelvis": (0, -cr * 0.55, -lg * 0.25)}),
            (0.56 * tC, {"pelvis": (-10, 12, 0), "spine": (-12, 6, 0), "chest": (-20, 12, 0), "head": (-26, -18, 0),
                         "thigh_l": (-16, 0, 0), "shin_l": (28, 0, 0), "thigh_r": (10, 0, 0), "shin_r": (18, 0, 0),
                         "upperarm_l": (ov_c - 6, 8, -12), "forearm_l": (-12, 0, 0),
                         "upperarm_r": (-44 * sh, 40, 48), "forearm_r": (-32, 0, 0)},
                        {"pelvis": (0, -cr * 0.60, -lg * 0.35)}),
            (1.00 * tC, idle_r0, idle_l0),
        ]
    else:
        cast = [
            (0.00 * tC, idle_r0, idle_l0),
            (0.28 * tC, {"pelvis": (-6, 0, 0), "spine": (-8, 0, 0), "chest": (-14, 0, 0), "head": (-18, 0, 0),
                         "thigh_l": (-16, 0, 0), "shin_l": (32, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (32, 0, 0),
                         "upperarm_r": (ov_c * 0.92, 12, 26), "forearm_r": (-42, 0, 0),
                         "upperarm_l": (ov_c * 0.88, -12, -26), "forearm_l": (-46, 0, 0)},
                        {"pelvis": (0, -cr * 0.72, -lg * 0.28)}),
            (0.46 * tC, {"pelvis": (-8, 0, 0), "spine": (-10, 0, 0), "chest": (-16, 0, 0), "head": (-22, 0, 0),
                         "thigh_l": (-18, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (36, 0, 0),
                         "upperarm_r": (ov_c, 14, 30), "forearm_r": (-46, 0, 0),
                         "upperarm_l": (ov_c * 0.95, -14, -30), "forearm_l": (-50, 0, 0)},
                        {"pelvis": (0, -cr * 0.80, -lg * 0.32)}),
            (0.62 * tC, {"pelvis": (18, 0, 0), "spine": (12, 0, 0), "chest": (20, 0, 0), "head": (-12, 0, 0),
                         "thigh_l": (-30, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (-24, 0, 0), "shin_r": (38, 0, 0),
                         "upperarm_r": (-28, -14, 16), "forearm_r": (-18, 0, 0),
                         "upperarm_l": (-28, 14, -16), "forearm_l": (-18, 0, 0)},
                        {"pelvis": (0, -cr * 1.15, lg * 0.75)}),
            (0.78 * tC, {"pelvis": (14, 0, 0), "spine": (8, 0, 0), "chest": (14, 0, 0), "head": (-8, 0, 0),
                         "thigh_l": (-24, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-20, 0, 0), "shin_r": (32, 0, 0),
                         "upperarm_r": (-20, -10, 14), "forearm_r": (-22, 0, 0),
                         "upperarm_l": (-20, 10, -14), "forearm_l": (-22, 0, 0)},
                        {"pelvis": (0, -cr * 0.95, lg * 0.55)}),
            (1.00 * tC, idle_r0, idle_l0),
        ]

    return attack, slam, cast


def build_boss_8clips(boss_name: str, spec: dict):
    p = compute_physics_params(spec)
    H = p["H"]
    base = uma.get_clips(boss_name, "humanoid", H)

    idle = build_sized_idle(p)
    walk = build_sized_walk(p)
    attack, slam, cast = build_archetype_combat(p, idle[0][1], idle[0][2])

    # Scale Stagger, Hit, Die duration gently with boss size
    size_t = math.sqrt(p["eff_H"] / 2.15)
    cr = p["crouch"]
    stagger_dur = round(max(1.00, min(1.30, 1.12 * size_t)), 2)
    stagger = [
        (0.00, {"pelvis": (15, -6, 4), "spine": (9, -4, 3), "chest": (13, -6, 4), "head": (16, 8, -4),
                "thigh_l": (-20, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (32, 0, 0),
                "upperarm_l": (14, 0, -16), "forearm_l": (-20, 0, 0), "upperarm_r": (14, 0, 16), "forearm_r": (-20, 0, 0)},
               {"pelvis": (0, -cr * 0.95, 0)}),
        (round(stagger_dur * 0.5, 3), {"pelvis": (17, 6, -4), "spine": (11, 4, -3), "chest": (15, 6, -4), "head": (18, -8, 4),
                "thigh_l": (-16, 0, 0), "shin_l": (32, 0, 0), "thigh_r": (-20, 0, 0), "shin_r": (38, 0, 0),
                "upperarm_l": (18, 0, -20), "forearm_l": (-24, 0, 0), "upperarm_r": (18, 0, 20), "forearm_r": (-24, 0, 0)},
               {"pelvis": (0, -cr * 1.05, 0)}),
        (stagger_dur, {"pelvis": (15, -6, 4), "spine": (9, -4, 3), "chest": (13, -6, 4), "head": (16, 8, -4),
                "thigh_l": (-20, 0, 0), "shin_l": (38, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (32, 0, 0),
                "upperarm_l": (14, 0, -16), "forearm_l": (-20, 0, 0), "upperarm_r": (14, 0, 16), "forearm_r": (-20, 0, 0)},
               {"pelvis": (0, -cr * 0.95, 0)}),
    ]

    hit = scale_clip_times(base["Hit"], round(max(0.36, min(0.52, 0.42 * size_t)), 2))
    die = scale_clip_times(base["Die"], round(max(1.05, min(1.45, 1.20 * size_t)), 2))

    return {
        "Idle": idle,
        "Walk": walk,
        "Attack": attack,
        "Slam": slam,
        "Cast": cast,
        "Stagger": stagger,
        "Hit": hit,
        "Die": die,
    }, p


def write_8clips_into_glb(src_raw_glb: Path, dst_anim_glb: Path, clips_spec: dict):
    data = src_raw_glb.read_bytes()
    magic, ver, total_len = struct.unpack_from("<III", data, 0)
    jlen, jtype = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, bin_off)
    buf = bytearray(data[bin_off + 8 : bin_off + 8 + blen])

    nodes = gltf["nodes"]
    name_to_idx = {n.get("name", ""): i for i, n in enumerate(nodes)}
    parent_of = {}
    for pi, n in enumerate(nodes):
        for ci in n.get("children", []):
            parent_of[ci] = pi

    def get_world_q(idx):
        chain = []
        cur = idx
        while cur is not None:
            chain.append(cur)
            cur = parent_of.get(cur)
        q = (0.0, 0.0, 0.0, 1.0)
        for ci in reversed(chain):
            r = nodes[ci].get("rotation", [0.0, 0.0, 0.0, 1.0])
            q = uma.q_mul(q, tuple(r))
        return uma.q_norm(q)

    def append_accessor(arr, comp_type, acc_type, compute_minmax=False):
        while len(buf) % 4 != 0:
            buf.append(0)
        byte_off = len(buf)
        raw = arr.tobytes()
        buf.extend(raw)
        bv_idx = len(gltf["bufferViews"])
        gltf["bufferViews"].append({
            "buffer": 0,
            "byteOffset": byte_off,
            "byteLength": len(raw),
        })
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": len(arr),
            "type": acc_type,
        }
        if compute_minmax:
            acc["min"] = [float(np.min(arr))]
            acc["max"] = [float(np.max(arr))]
        acc_idx = len(gltf["accessors"])
        gltf["accessors"].append(acc)
        return acc_idx

    new_anims = []
    for clip_name, raw_frames in clips_spec.items():
        dense_frames = uma.resample_smooth_clip(raw_frames, clip_name, fps=30)
        times = np.array([f[0] for f in dense_frames], dtype=np.float32)
        t_acc = append_accessor(times, 5126, "SCALAR", compute_minmax=True)

        samplers = []
        channels = []
        rot_bones = set()
        loc_bones = set()
        for _, rots, locs in dense_frames:
            rot_bones.update(rots.keys())
            loc_bones.update(locs.keys())

        for bn in sorted(rot_bones):
            if bn not in name_to_idx:
                continue
            ni = name_to_idx[bn]
            q_rest = tuple(nodes[ni].get("rotation", [0.0, 0.0, 0.0, 1.0]))
            q_world_rest = get_world_q(ni)
            q_arr = np.zeros((len(dense_frames), 4), dtype=np.float32)
            prev_q = None
            for fi, (_, rots, _) in enumerate(dense_frames):
                rx, ry, rz = rots.get(bn, (0.0, 0.0, 0.0))
                q = uma.world_delta_to_local_quat(q_rest, q_world_rest, rx, ry, rz)
                if prev_q is not None and sum(a * b for a, b in zip(q, prev_q)) < 0:
                    q = tuple(-x for x in q)
                prev_q = q
                q_arr[fi] = q
            v_acc = append_accessor(q_arr, 5126, "VEC4")
            s_idx = len(samplers)
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": v_acc})
            channels.append({"sampler": s_idx, "target": {"node": ni, "path": "rotation"}})

        for bn in sorted(loc_bones):
            if bn not in name_to_idx:
                continue
            ni = name_to_idx[bn]
            t_rest = np.array(nodes[ni].get("translation", [0.0, 0.0, 0.0]), dtype=np.float32)
            pi = parent_of.get(ni)
            pwq = get_world_q(pi) if pi is not None else (0.0, 0.0, 0.0, 1.0)
            p_arr = np.zeros((len(dense_frames), 3), dtype=np.float32)
            for fi, (_, _, locs) in enumerate(dense_frames):
                off = locs.get(bn, (0.0, 0.0, 0.0))
                dloc = uma.world_offset_to_parent_local(pwq, off)
                p_arr[fi] = t_rest + np.array(dloc, dtype=np.float32)
            v_acc = append_accessor(p_arr, 5126, "VEC3")
            s_idx = len(samplers)
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": v_acc})
            channels.append({"sampler": s_idx, "target": {"node": ni, "path": "translation"}})

        new_anims.append({"name": clip_name, "channels": channels, "samplers": samplers})

    gltf["animations"] = new_anims
    while len(buf) % 4 != 0:
        buf.append(0)
    gltf["buffers"][0]["byteLength"] = len(buf)

    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "

    out = bytearray()
    total = 12 + 8 + len(jbytes) + 8 + len(buf)
    out.extend(struct.pack("<III", 0x46546C67, 2, total))
    out.extend(struct.pack("<II", len(jbytes), 0x4E4F534A))
    out.extend(jbytes)
    out.extend(struct.pack("<II", len(buf), 0x004E4942))
    out.extend(buf)
    dst_anim_glb.write_bytes(out)


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    ANIM_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    summary = {}
    print(f"[v522 Phase 1] Building size-scaled native 8-clip animations for {len(BOSS_SPECS)} bosses...")
    for boss_name, spec in BOSS_SPECS.items():
        src = MONSTERS_DIR / f"{boss_name}.glb"
        if not src.exists():
            raise FileNotFoundError(f"Missing boss GLB: {src}")
        raw_glb = RAW_DIR / f"{boss_name}.glb"
        anim_glb = ANIM_DIR / f"{boss_name}.glb"
        out_glb = OUT_DIR / f"{boss_name}.glb"

        subprocess.run([GLTF_TRANSFORM, "copy", str(src), str(raw_glb)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        clips_spec, params = build_boss_8clips(boss_name, spec)
        write_8clips_into_glb(raw_glb, anim_glb, clips_spec)

        # Bosses without extra jiggle bones go straight to optimized output
        if not spec["extra"]:
            subprocess.run(
                [
                    GLTF_TRANSFORM, "optimize", str(anim_glb), str(out_glb),
                    "--compress", "meshopt", "--texture-compress", "webp", "--simplify", "false",
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )

        summary[boss_name] = {
            "H": spec["H"], "eff_H": spec["eff_H"], "arch": spec["arch"], "body": spec["body"],
            "walk_dur": params["walk_dur"], "atk_dur": params["atk_dur"], "slam_dur": params["slam_dur"],
            "st": round(params["st"], 2), "kn": round(params["kn"], 2),
            "bob_down": round(params["bob_down"], 3), "extra": spec["extra"],
        }
        tag = f"JIGGLE({len(spec['extra'])})" if spec["extra"] else "OPT_DONE"
        print(f"  {boss_name:26s} H={spec['H']:.2f}(eff={spec['eff_H']:.2f}) {spec['arch']:10s} "
              f"Walk={params['walk_dur']:.2f}s(st={params['st']:.2f},kn={params['kn']:.2f},bob={params['bob_down']:.3f}m) "
              f"Atk={params['atk_dur']:.2f}s Slam={params['slam_dur']:.2f}s [{tag}]")

    Path("/tmp/v522_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("[v522 Phase 1] Complete! Saved /tmp/v522_summary.json")


if __name__ == "__main__":
    main()
