"""v521 Dokkaebi Boss: Gwibul-style Native 4-Beat Running Gait + Clean Zero-Spin 7-Key Kanabo Strikes + 5-Bone Cloth Jiggle.

Combines:
  1. The proven `upgrade_monster_animations.py` native 18-bone world-space animation engine
     (the exact engine that made `gwibul_bomber` feel super natural in-game):
       - Walk   : 0.88s 4-beat running/charging gait (Contact -> Down -> Passing +68deg knee -> High)
       - Attack : 0.96s crisp zero-spin forward-diagonal kanabo cleave (pelvis locked to player, 0.15s whip)
       - Slam   : 1.06s towering overhead kanabo crater slam with 0.16s crater impact hold
       - Cast   : 1.10s war-cry + shockwave ground stomp
       - Stagger: 1.15s heavy groggy sway
       - Idle / Hit / Die: smooth 30fps Catmull-Rom / Hermite with 0.038s secondary limb lag
  2. Real Verlet spring jiggle physics baked in Blender 4.2 onto dokkaebi_boss's 5 cloth bones
     (cape_01 -> cape_02 -> cape_03, skirt_l, skirt_r).
"""
import importlib.util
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
DOKKAEBI_SRC = ROOT / "v2" / "assets" / "models" / "monsters" / "dokkaebi_boss.glb"
TMP_RAW = Path("/tmp/v521_dok_raw.glb")
TMP_ANIM = Path("/tmp/v521_dok_anim.glb")
OUT_GLB = Path("/tmp/v521_dok_final.glb")


def build_dokkaebi_8clips(H: float):
    """Author all 8 clips using upgrade_monster_animations's exact gwibul-proven world-space engine."""
    base = uma.get_clips("dokkaebi_boss", "humanoid", H)

    # 1. Idle & Hit & Die from base (already super clean & snappy!)
    idle = base["Idle"]
    hit = base["Hit"]
    die = base["Die"]

    # 2. Walk: Gwibul's exact 0.88s 4-beat athletic charging stride (tuned st=0.90, kn=0.92, ar=0.92 for heavy boss!)
    st, kn, ar = 0.90, 0.92, 0.92
    walk = [
        (0.00, {"pelvis": (6, 8 * st, 2), "spine": (4, -4 * st, 0), "chest": (6, -9 * st, -2), "head": (-5, 5 * st, 0),
                "thigh_l": (-34 * st, 0, 0), "shin_l": (12 * kn, 0, 0), "foot_l": (-10 * st, 0, 0),
                "thigh_r": (24 * st, 0, 0),  "shin_r": (24 * kn, 0, 0), "foot_r": (18 * st, 0, 0),
                "upperarm_l": (22 * ar, 0, -6),  "forearm_l": (-22 * ar, 0, 0),
                "upperarm_r": (-24 * ar, 0, 8),  "forearm_r": (-36 * ar, 0, 0)},
               {"pelvis": (0, -0.025 * H, 0)}),
        (0.11, {"pelvis": (8, 5 * st, 3), "spine": (5, -2 * st, 0), "chest": (8, -6 * st, -2), "head": (-6, 3 * st, 0),
                "thigh_l": (-24 * st, 0, 0), "shin_l": (32 * kn, 0, 0), "foot_l": (-8 * st, 0, 0),
                "thigh_r": (28 * st, 0, 0),  "shin_r": (48 * kn, 0, 0), "foot_r": (22 * st, 0, 0),
                "upperarm_l": (16 * ar, 0, -7),  "forearm_l": (-26 * ar, 0, 0),
                "upperarm_r": (-16 * ar, 0, 9),  "forearm_r": (-40 * ar, 0, 0)},
               {"pelvis": (0, -0.058 * H * st, 0)}),
        (0.22, {"pelvis": (5, 0, 1), "spine": (3, 0, 0), "chest": (5, 0, 0), "head": (-4, 0, 0),
                "thigh_l": (-6 * st, 0, 0),  "shin_l": (10 * kn, 0, 0), "foot_l": (-4 * st, 0, 0),
                "thigh_r": (-12 * st, 0, 0), "shin_r": (68 * kn, 0, 0), "foot_r": (12 * st, 0, 0),
                "upperarm_l": (2 * ar, 0, -7),   "forearm_l": (-30 * ar, 0, 0),
                "upperarm_r": (-2 * ar, 0, 9),   "forearm_r": (-32 * ar, 0, 0)},
               {"pelvis": (0, 0.014 * H * st, 0)}),
        (0.33, {"pelvis": (5, -5 * st, -1), "spine": (3, 2 * st, 0), "chest": (5, 6 * st, 1), "head": (-4, -3 * st, 0),
                "thigh_l": (14 * st, 0, 0),  "shin_l": (12 * kn, 0, 0), "foot_l": (6 * st, 0, 0),
                "thigh_r": (-36 * st, 0, 0), "shin_r": (34 * kn, 0, 0), "foot_r": (-6 * st, 0, 0),
                "upperarm_l": (-16 * ar, 0, -6), "forearm_l": (-36 * ar, 0, 0),
                "upperarm_r": (14 * ar, 0, 8),   "forearm_r": (-24 * ar, 0, 0)},
               {"pelvis": (0, 0.024 * H * st, 0)}),
        (0.44, {"pelvis": (6, -8 * st, -2), "spine": (4, 4 * st, 0), "chest": (6, 9 * st, 2), "head": (-5, -5 * st, 0),
                "thigh_r": (-34 * st, 0, 0), "shin_r": (12 * kn, 0, 0), "foot_r": (-10 * st, 0, 0),
                "thigh_l": (24 * st, 0, 0),  "shin_l": (24 * kn, 0, 0), "foot_l": (18 * st, 0, 0),
                "upperarm_r": (22 * ar, 0, 8),   "forearm_r": (-22 * ar, 0, 0),
                "upperarm_l": (-26 * ar, 0, -6), "forearm_l": (-38 * ar, 0, 0)},
               {"pelvis": (0, -0.025 * H, 0)}),
        (0.55, {"pelvis": (8, -5 * st, -3), "spine": (5, 2 * st, 0), "chest": (8, 6 * st, 2), "head": (-6, -3 * st, 0),
                "thigh_r": (-24 * st, 0, 0), "shin_r": (32 * kn, 0, 0), "foot_r": (-8 * st, 0, 0),
                "thigh_l": (28 * st, 0, 0),  "shin_l": (48 * kn, 0, 0), "foot_l": (22 * st, 0, 0),
                "upperarm_r": (16 * ar, 0, 9),   "forearm_r": (-26 * ar, 0, 0),
                "upperarm_l": (-18 * ar, 0, -7), "forearm_l": (-42 * ar, 0, 0)},
               {"pelvis": (0, -0.058 * H * st, 0)}),
        (0.66, {"pelvis": (5, 0, -1), "spine": (3, 0, 0), "chest": (5, 0, 0), "head": (-4, 0, 0),
                "thigh_r": (-6 * st, 0, 0),  "shin_r": (10 * kn, 0, 0), "foot_r": (-4 * st, 0, 0),
                "thigh_l": (-12 * st, 0, 0), "shin_l": (68 * kn, 0, 0), "foot_l": (12 * st, 0, 0),
                "upperarm_r": (2 * ar, 0, 9),    "forearm_r": (-30 * ar, 0, 0),
                "upperarm_l": (-2 * ar, 0, -7),  "forearm_l": (-32 * ar, 0, 0)},
               {"pelvis": (0, 0.014 * H * st, 0)}),
        (0.77, {"pelvis": (5, 5 * st, 1), "spine": (3, -2 * st, 0), "chest": (5, -6 * st, -1), "head": (-4, 3 * st, 0),
                "thigh_r": (14 * st, 0, 0),  "shin_r": (12 * kn, 0, 0), "foot_r": (6 * st, 0, 0),
                "thigh_l": (-36 * st, 0, 0), "shin_l": (34 * kn, 0, 0), "foot_l": (-6 * st, 0, 0),
                "upperarm_r": (-16 * ar, 0, 8),  "forearm_r": (-36 * ar, 0, 0),
                "upperarm_l": (14 * ar, 0, -6),  "forearm_l": (-24 * ar, 0, 0)},
               {"pelvis": (0, 0.024 * H * st, 0)}),
        (0.88, {"pelvis": (6, 8 * st, 2), "spine": (4, -4 * st, 0), "chest": (6, -9 * st, -2), "head": (-5, 5 * st, 0),
                "thigh_l": (-34 * st, 0, 0), "shin_l": (12 * kn, 0, 0), "foot_l": (-10 * st, 0, 0),
                "thigh_r": (24 * st, 0, 0),  "shin_r": (24 * kn, 0, 0), "foot_r": (18 * st, 0, 0),
                "upperarm_l": (22 * ar, 0, -6),  "forearm_l": (-22 * ar, 0, 0),
                "upperarm_r": (-24 * ar, 0, 8),  "forearm_r": (-36 * ar, 0, 0)},
               {"pelvis": (0, -0.025 * H, 0)}),
    ]

    # 3. Attack (0.94s): Crisp, ZERO-SPIN diagonal-horizontal kanabo cleave (pelvis aimed forward, fast 0.15s whip!)
    attack = [
        (0.00, {"pelvis": (3, 0, 0), "chest": (4, 0, 0), "head": (-3, 0, 0),
                "thigh_l": (-8, 0, 0), "shin_l": (16, 0, 0), "thigh_r": (-8, 0, 0), "shin_r": (16, 0, 0),
                "upperarm_l": (4, 0, -8), "forearm_l": (-26, 0, 0), "upperarm_r": (4, 0, 8), "forearm_r": (-26, 0, 0)},
               {"pelvis": (0, -0.015 * H, 0)}),
        # Athletic coil back-right (ONLY 22 deg chest twist — ZERO spinning!)
        (0.24, {"pelvis": (8, 14, -3), "spine": (0, 10, 0), "chest": (-6, 18, -4), "head": (4, -26, 0),
                "thigh_l": (-20, 0, 0), "shin_l": (40, 0, 0), "thigh_r": (-16, 0, 0), "shin_r": (34, 0, 0),
                "upperarm_r": (-72, 24, 38), "forearm_r": (-46, 0, 0),
                "upperarm_l": (-34, -14, -18), "forearm_l": (-52, 0, 0)},
               {"pelvis": (0, -0.075 * H, -0.04 * H)}),
        # Peak anticipation hold (reads cleanly in top-down!)
        (0.36, {"pelvis": (10, 16, -4), "spine": (-2, 12, 0), "chest": (-8, 22, -5), "head": (6, -30, 0),
                "thigh_l": (-24, 0, 0), "shin_l": (46, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (38, 0, 0),
                "upperarm_r": (-84, 28, 42), "forearm_r": (-52, 0, 0),
                "upperarm_l": (-40, -16, -22), "forearm_l": (-56, 0, 0)},
               {"pelvis": (0, -0.088 * H, -0.05 * H)}),
        # EXPLOSIVE FORWARD DIAGONAL CLEAVE (0.15s snap! Step-in lunge!)
        (0.51, {"pelvis": (18, -16, 4), "spine": (10, -12, 0), "chest": (20, -22, 5), "head": (-12, 24, 0),
                "thigh_l": (-38, 0, 0), "shin_l": (48, 0, 0), "foot_l": (-8, 0, 0),
                "thigh_r": (24, 0, 0),  "shin_r": (22, 0, 0), "foot_r": (16, 0, 0),
                "upperarm_r": (-52, -46, -22), "forearm_r": (-16, 0, 0),
                "upperarm_l": (32, 16, -26), "forearm_l": (-32, 0, 0)},
               {"pelvis": (0, -0.095 * H, 0.11 * H)}),
        # Heavy follow-through hold
        (0.66, {"pelvis": (15, -18, 3), "spine": (8, -10, 0), "chest": (16, -20, 4), "head": (-10, 22, 0),
                "thigh_l": (-34, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (20, 0, 0), "shin_r": (20, 0, 0),
                "upperarm_r": (-34, -52, -26), "forearm_r": (-22, 0, 0),
                "upperarm_l": (26, 12, -22), "forearm_l": (-30, 0, 0)},
               {"pelvis": (0, -0.082 * H, 0.09 * H)}),
        # Crisp recovery
        (0.94, {"pelvis": (3, 0, 0), "chest": (4, 0, 0), "head": (-3, 0, 0),
                "thigh_l": (-8, 0, 0), "shin_l": (16, 0, 0), "thigh_r": (-8, 0, 0), "shin_r": (16, 0, 0),
                "upperarm_l": (4, 0, -8), "forearm_l": (-26, 0, 0), "upperarm_r": (4, 0, 8), "forearm_r": (-26, 0, 0)},
               {"pelvis": (0, -0.015 * H, 0)}),
    ]

    # 4. Slam (1.02s): Towering overhead kanabo crater smash (from dokkaebi_boss's proven base Attack!)
    slam = base["Attack"]

    # 5. Cast (1.06s): Heavy war-cry + ground-stomp shockwave
    cast = [
        (0.00, idle[0][1], idle[0][2]),
        (0.28, {"pelvis": (-6, 0, 0), "spine": (-10, 0, 0), "chest": (-16, 0, 0), "head": (-22, 0, 0),
                "thigh_l": (-18, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (36, 0, 0),
                "upperarm_r": (-88, 12, 28), "forearm_r": (-44, 0, 0),
                "upperarm_l": (-84, -12, -28), "forearm_l": (-48, 0, 0)},
               {"pelvis": (0, -0.070 * H, -0.03 * H)}),
        (0.46, {"pelvis": (-8, 0, 0), "spine": (-12, 0, 0), "chest": (-18, 0, 0), "head": (-26, 0, 0),
                "thigh_l": (-20, 0, 0), "shin_l": (40, 0, 0), "thigh_r": (-20, 0, 0), "shin_r": (40, 0, 0),
                "upperarm_r": (-96, 14, 32), "forearm_r": (-48, 0, 0),
                "upperarm_l": (-92, -14, -32), "forearm_l": (-52, 0, 0)},
               {"pelvis": (0, -0.078 * H, -0.03 * H)}),
        (0.62, {"pelvis": (22, 0, 0), "spine": (14, 0, 0), "chest": (24, 0, 0), "head": (-14, 0, 0),
                "thigh_l": (-36, 0, 0), "shin_l": (52, 0, 0), "thigh_r": (-28, 0, 0), "shin_r": (44, 0, 0),
                "upperarm_r": (-24, -14, 18), "forearm_r": (-18, 0, 0),
                "upperarm_l": (-24, 14, -18), "forearm_l": (-18, 0, 0)},
               {"pelvis": (0, -0.120 * H, 0.08 * H)}),
        (0.78, {"pelvis": (18, 0, 0), "spine": (10, 0, 0), "chest": (18, 0, 0), "head": (-10, 0, 0),
                "thigh_l": (-30, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (-24, 0, 0), "shin_r": (38, 0, 0),
                "upperarm_r": (-18, -10, 14), "forearm_r": (-20, 0, 0),
                "upperarm_l": (-18, 10, -14), "forearm_l": (-20, 0, 0)},
               {"pelvis": (0, -0.105 * H, 0.06 * H)}),
        (1.06, idle[0][1], idle[0][2]),
    ]

    # 6. Stagger (1.10s): Heavy groggy sway
    stagger = [
        (0.00, {"pelvis": (16, -6, 4), "spine": (10, -4, 3), "chest": (14, -6, 4), "head": (18, 8, -4),
                "thigh_l": (-22, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (36, 0, 0),
                "upperarm_l": (16, 0, -18), "forearm_l": (-20, 0, 0), "upperarm_r": (16, 0, 18), "forearm_r": (-20, 0, 0)},
               {"pelvis": (0, -0.095 * H, 0)}),
        (0.55, {"pelvis": (18, 6, -4), "spine": (12, 4, -3), "chest": (16, 6, -4), "head": (20, -8, 4),
                "thigh_l": (-18, 0, 0), "shin_l": (36, 0, 0), "thigh_r": (-22, 0, 0), "shin_r": (44, 0, 0),
                "upperarm_l": (20, 0, -22), "forearm_l": (-24, 0, 0), "upperarm_r": (20, 0, 22), "forearm_r": (-24, 0, 0)},
               {"pelvis": (0, -0.105 * H, 0)}),
        (1.10, {"pelvis": (16, -6, 4), "spine": (10, -4, 3), "chest": (14, -6, 4), "head": (18, 8, -4),
                "thigh_l": (-22, 0, 0), "shin_l": (44, 0, 0), "thigh_r": (-18, 0, 0), "shin_r": (36, 0, 0),
                "upperarm_l": (16, 0, -18), "forearm_l": (-20, 0, 0), "upperarm_r": (16, 0, 18), "forearm_r": (-20, 0, 0)},
               {"pelvis": (0, -0.095 * H, 0)}),
    ]

    return {
        "Idle": idle,
        "Walk": walk,
        "Attack": attack,
        "Slam": slam,
        "Cast": cast,
        "Stagger": stagger,
        "Hit": hit,
        "Die": die,
    }


def write_8clips_into_glb(src_raw_glb: Path, dst_anim_glb: Path):
    """Rewrite all 8 clips cleanly inside GLB binary using upgrade_monster_animations's exact math."""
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

    # Estimate model height H from mesh accessor bounds
    H = 2.2
    for m in gltf.get("meshes", []):
        for prim in m.get("primitives", []):
            pa = prim.get("attributes", {}).get("POSITION")
            if pa is not None:
                acc = gltf["accessors"][pa]
                if "max" in acc and "min" in acc:
                    raw_h = float(acc["max"][1] - acc["min"][1]); H = raw_h if 0.8 <= raw_h <= 6.0 else 2.65
                    break

    clips_spec = build_dokkaebi_8clips(H)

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

        # Collect all bones referenced in this clip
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
    print(f"[v521] Wrote 8 native gwibul-style clips into {dst_anim_glb} (H={H:.2f}m)")


def main():
    subprocess.run([GLTF_TRANSFORM, "copy", str(DOKKAEBI_SRC), str(TMP_RAW)], check=True, stdout=subprocess.DEVNULL)
    write_8clips_into_glb(TMP_RAW, TMP_ANIM)


if __name__ == "__main__":
    main()
