#!/usr/bin/env python3
"""
scripts/author_boss_custom_clips.py — v677
4대 막 보스(dokkaebi_boss, gumiho_boss, jeoseung_boss, imugi_king_boss) GLB에
고유 커스텀 시네마틱 모션 클립 2종(PhaseRoar, ExecCollapse)을 순수 glTF 2.0 바이너리 레벨로 추가한다.
- Blender 없이 실행 가능, 기존 8클립(Idle/Walk/Attack/Slam/Hit/Stagger/Cast/Die)과 100% 호환.
- 각 보스의 기존 Idle 첫 프레임 쿼터니언(rest pose)을 기준으로 오일러 델타를 합성해 본 깨짐/역회전을 방지한다.
- 재실행 시 기존 PhaseRoar/ExecCollapse 클립을 중복 추가하지 않고 건너뛴다(멱등).
"""
import json
import math
import struct
from pathlib import Path

BOSS_SPECS = {
    "dokkaebi_boss": {
        "roar_crouch": 0.28, "roar_arch": -0.34, "roar_arm": 0.72, "roar_twist": 0.14,
        "collapse_bow": 0.42, "collapse_drop": 0.16, "collapse_twist": -0.18,
    },
    "gumiho_boss": {
        "roar_crouch": 0.20, "roar_arch": -0.40, "roar_arm": 0.86, "roar_twist": 0.28,
        "collapse_bow": 0.34, "collapse_drop": 0.12, "collapse_twist": 0.24,
    },
    "jeoseung_boss": {
        "roar_crouch": 0.16, "roar_arch": -0.28, "roar_arm": 0.94, "roar_twist": -0.12,
        "collapse_bow": 0.46, "collapse_drop": 0.14, "collapse_twist": -0.10,
    },
    "imugi_king_boss": {
        "roar_crouch": 0.30, "roar_arch": -0.44, "roar_arm": 0.82, "roar_twist": 0.32,
        "collapse_bow": 0.50, "collapse_drop": 0.18, "collapse_twist": 0.30,
    },
}

TARGET_BONES = [
    "mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2",
    "mixamorig:Neck", "mixamorig:Head",
    "mixamorig:LeftArm", "mixamorig:RightArm",
    "mixamorig:LeftForeArm", "mixamorig:RightForeArm",
]


def q_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def q_norm(q):
    x, y, z, w = q
    n = math.sqrt(x * x + y * y + z * z + w * w) or 1.0
    return (x / n, y / n, z / n, w / n)


def euler_xyz_to_quat(rx, ry, rz):
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    return q_norm((
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cz,
        cx * cy * cz - sx * sy * sz,
    ))


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, f"Not a valid GLB 2.0: {path}"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A, "Missing JSON chunk"
    gltf = json.loads(data[20:20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len
    if bin_off < len(data):
        bin_len, bin_type = struct.unpack_from("<II", data, bin_off)
        assert bin_type == 0x004E4942, "Invalid BIN chunk"
        bin_data = bytearray(data[bin_off + 8:bin_off + 8 + bin_len])
    else:
        bin_data = bytearray()
    return gltf, bin_data


def write_glb(path: Path, gltf: dict, bin_data: bytearray):
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_data)
    json_bytes = json.dumps(gltf, separators=(",", ":"), allow_nan=False).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total_len)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack("<II", len(bin_data), 0x004E4942)
    out += bin_data
    path.write_bytes(bytes(out))


def append_bytes(gltf: dict, bin_data: bytearray, raw: bytes) -> int:
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    off = len(bin_data)
    bin_data.extend(raw)
    bv_idx = len(gltf["bufferViews"])
    gltf["bufferViews"].append({
        "buffer": 0,
        "byteOffset": off,
        "byteLength": len(raw),
    })
    return bv_idx


def add_float_accessor(gltf: dict, bin_data: bytearray, values: list, acc_type: str) -> int:
    raw = struct.pack(f"<{len(values)}f", *values)
    bv_idx = append_bytes(gltf, bin_data, raw)
    if acc_type == "SCALAR":
        count = len(values)
        vmin = [min(values)]
        vmax = [max(values)]
    elif acc_type == "VEC4":
        count = len(values) // 4
        vmin = [min(values[i::4]) for i in range(4)]
        vmax = [max(values[i::4]) for i in range(4)]
    else:
        raise ValueError(acc_type)
    acc_idx = len(gltf["accessors"])
    gltf["accessors"].append({
        "bufferView": bv_idx,
        "componentType": 5126,  # FLOAT
        "count": count,
        "type": acc_type,
        "min": vmin,
        "max": vmax,
    })
    return acc_idx


def get_base_quats(gltf: dict, bin_data: bytearray, node_by_name: dict):
    base = {}
    for bname in TARGET_BONES:
        idx = node_by_name.get(bname)
        if idx is None:
            continue
        node = gltf["nodes"][idx]
        if "rotation" in node:
            base[bname] = tuple(float(x) for x in node["rotation"])
        else:
            base[bname] = (0.0, 0.0, 0.0, 1.0)
    # Sample first keyframe from Idle animation if present for natural rest pose
    idle = next((a for a in gltf.get("animations", []) if a.get("name", "").lower() == "idle"), None)
    if idle:
        for ch in idle.get("channels", []):
            tgt = ch.get("target", {})
            if tgt.get("path") != "rotation":
                continue
            n_idx = tgt.get("node")
            bname = gltf["nodes"][n_idx].get("name", "") if n_idx is not None else ""
            if bname not in base:
                continue
            samp = idle["samplers"][ch["sampler"]]
            acc = gltf["accessors"][samp["output"]]
            if acc.get("componentType") != 5126 or acc.get("type") != "VEC4":
                continue
            bv = gltf["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            q_sample = struct.unpack_from("<4f", bin_data, off)
            if all(math.isfinite(x) for x in q_sample):
                q_len = sum(x * x for x in q_sample)
                if 0.5 < q_len < 1.5:
                    base[bname] = q_norm(q_sample)
    return base


def make_clip(gltf, bin_data, name, duration, times, node_by_name, base_quats, delta_fn):
    t_acc = add_float_accessor(gltf, bin_data, times, "SCALAR")
    samplers = []
    channels = []
    for bname in TARGET_BONES:
        n_idx = node_by_name.get(bname)
        if n_idx is None or bname not in base_quats:
            continue
        bq = base_quats[bname]
        prev_q = None
        vals = []
        for t in times:
            u = t / duration if duration > 0 else 1.0
            rx, ry, rz = delta_fn(bname, u)
            q = q_norm(q_mul(bq, euler_xyz_to_quat(rx, ry, rz)))
            # Keep quaternion hemisphere continuous to prevent slerp flips
            if prev_q is not None:
                dot = sum(a * b for a, b in zip(prev_q, q))
                if dot < 0.0:
                    q = tuple(-x for x in q)
            prev_q = q
            vals.extend(q)
        out_acc = add_float_accessor(gltf, bin_data, vals, "VEC4")
        s_idx = len(samplers)
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": out_acc})
        channels.append({"sampler": s_idx, "target": {"node": n_idx, "path": "rotation"}})
    gltf["animations"].append({
        "name": name,
        "samplers": samplers,
        "channels": channels,
    })


def process_boss(species: str, spec: dict, root: Path):
    glb_path = root / "v2" / "assets" / "models" / "monsters" / f"{species}.glb"
    gltf, bin_data = read_glb(glb_path)
    existing = {a.get("name", "") for a in gltf.get("animations", [])}
    node_by_name = {n.get("name", ""): i for i, n in enumerate(gltf.get("nodes", [])) if n.get("name")}
    base_quats = get_base_quats(gltf, bin_data, node_by_name)
    added = []

    if "PhaseRoar" not in existing:
        dur = 1.25
        times = [round(dur * i / 10.0, 4) for i in range(11)]
        crouch = spec["roar_crouch"]
        arch = spec["roar_arch"]
        arm = spec["roar_arm"]
        twist = spec["roar_twist"]

        def roar_delta(bname, u):
            if u < 0.44:
                k = math.sin((u / 0.44) * math.pi * 0.5)
                pitch = crouch * k
                yaw = -twist * 0.4 * k
                arm_spread = -0.22 * k
            elif u < 0.78:
                ru = (u - 0.44) / 0.34
                k = math.sin(ru * math.pi * 0.5)
                pitch = crouch * (1.0 - k) + arch * k
                yaw = twist * math.sin(ru * math.pi)
                arm_spread = arm * k
            else:
                su = (u - 0.78) / 0.22
                k = 1.0 - (su * su * (3.0 - 2.0 * su))
                pitch = arch * k
                yaw = 0.0
                arm_spread = arm * k
            if bname == "mixamorig:Spine":
                return (pitch * 0.35, yaw * 0.35, 0.0)
            if bname == "mixamorig:Spine1":
                return (pitch * 0.45, yaw * 0.45, 0.0)
            if bname == "mixamorig:Spine2":
                return (pitch * 0.55, yaw * 0.55, 0.0)
            if bname == "mixamorig:Neck":
                return (pitch * 0.40, yaw * 0.30, 0.0)
            if bname == "mixamorig:Head":
                return (pitch * 0.65, yaw * 0.45, 0.0)
            if bname == "mixamorig:LeftArm":
                return (-arm_spread * 0.35, 0.0, -arm_spread * 0.70)
            if bname == "mixamorig:RightArm":
                return (-arm_spread * 0.35, 0.0, arm_spread * 0.70)
            if bname == "mixamorig:LeftForeArm":
                return (0.0, 0.0, -arm_spread * 0.25)
            if bname == "mixamorig:RightForeArm":
                return (0.0, 0.0, arm_spread * 0.25)
            return (0.0, 0.0, 0.0)

        make_clip(gltf, bin_data, "PhaseRoar", dur, times, node_by_name, base_quats, roar_delta)
        added.append("PhaseRoar")

    if "ExecCollapse" not in existing:
        dur = 1.40
        times = [round(dur * i / 10.0, 4) for i in range(11)]
        bow = spec["collapse_bow"]
        twist = spec["collapse_twist"]

        def collapse_delta(bname, u):
            if u < 0.28:
                k = math.sin((u / 0.28) * math.pi * 0.5)
                pitch = -0.26 * k
                yaw = twist * 0.5 * k
                arm_drop = 0.28 * k
            else:
                cu = (u - 0.28) / 0.72
                k = cu * cu * (3.0 - 2.0 * cu)
                pitch = -0.26 * (1.0 - k) + bow * k
                yaw = twist * (0.5 + 0.5 * k)
                arm_drop = 0.28 + 0.34 * k
            if bname == "mixamorig:Spine":
                return (pitch * 0.45, yaw * 0.35, 0.0)
            if bname == "mixamorig:Spine1":
                return (pitch * 0.55, yaw * 0.40, 0.0)
            if bname == "mixamorig:Spine2":
                return (pitch * 0.60, yaw * 0.45, 0.0)
            if bname == "mixamorig:Neck":
                return (pitch * 0.45, yaw * 0.25, 0.0)
            if bname == "mixamorig:Head":
                return (pitch * 0.70, yaw * 0.35, 0.0)
            if bname == "mixamorig:LeftArm":
                return (arm_drop * 0.65, 0.0, -arm_drop * 0.35)
            if bname == "mixamorig:RightArm":
                return (arm_drop * 0.65, 0.0, arm_drop * 0.35)
            return (0.0, 0.0, 0.0)

        make_clip(gltf, bin_data, "ExecCollapse", dur, times, node_by_name, base_quats, collapse_delta)
        added.append("ExecCollapse")

    if added:
        before_sz = glb_path.stat().st_size
        write_glb(glb_path, gltf, bin_data)
        after_sz = glb_path.stat().st_size
        print(f"[author_boss_custom_clips] {species}: added {added} ({before_sz//1024}KB -> {after_sz//1024}KB, total={len(gltf['animations'])} clips)")
    else:
        print(f"[author_boss_custom_clips] {species}: already up to date ({len(gltf['animations'])} clips)")


def main():
    root = Path(__file__).resolve().parent.parent
    for species, spec in BOSS_SPECS.items():
        process_boss(species, spec, root)


if __name__ == "__main__":
    main()
