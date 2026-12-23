#!/usr/bin/env python3
"""Measure sculpted hand palm centers in all 24 boss GLBs and sync modelOff in v2/js/weapons3d.js."""
from __future__ import annotations

import argparse
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MONSTERS_DIR = REPO_ROOT / "v2/assets/models/monsters"
DEFAULT_WEAPONS_JS = REPO_ROOT / "v2/js/weapons3d.js"


def is_boss_key(key: str) -> bool:
    return key.endswith("_boss") or key.endswith("_midboss") or key.startswith("dungeon_")


def parse_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"Not a valid GLB file: {path}")
    jlen, _ = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    b_off = 20 + jlen
    blen, _ = struct.unpack_from("<II", raw, b_off)
    return gltf, raw[b_off + 8 : b_off + 8 + blen]


def read_accessor(gltf: dict, bin_buf: bytes, idx: int) -> np.ndarray:
    acc = gltf["accessors"][idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype = {
        5120: np.int8,
        5121: np.uint8,
        5122: np.int16,
        5123: np.uint16,
        5125: np.uint32,
        5126: np.float32,
    }[acc["componentType"]]
    dims = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    stride = bv.get("byteStride", 0)
    cnt = acc["count"]
    item_sz = np.dtype(ctype).itemsize * dims
    if stride and stride != item_sz:
        out = np.empty((cnt, dims), dtype=ctype)
        for i in range(cnt):
            out[i] = np.frombuffer(bin_buf, dtype=ctype, count=dims, offset=off + i * stride)
        return out
    arr = np.frombuffer(bin_buf, dtype=ctype, count=cnt * dims, offset=off)
    return arr.reshape(cnt, dims) if dims > 1 else arr


def compute_node_worlds(gltf: dict) -> list[np.ndarray]:
    nodes = gltf.get("nodes", [])
    n = len(nodes)
    parents = [-1] * n
    for i, nd in enumerate(nodes):
        for ch in nd.get("children", []):
            parents[ch] = i
    locals_m: list[np.ndarray] = []
    for nd in nodes:
        if "matrix" in nd:
            m = np.array(nd["matrix"], dtype=np.float64).reshape(4, 4).T
        else:
            t = nd.get("translation", [0.0, 0.0, 0.0])
            x, y, z, w = nd.get("rotation", [0.0, 0.0, 0.0, 1.0])
            s = nd.get("scale", [1.0, 1.0, 1.0])
            rot = np.array(
                [
                    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
                    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
                    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
                    [0.0, 0.0, 0.0, 1.0],
                ],
                dtype=np.float64,
            )
            scl = np.diag([s[0], s[1], s[2], 1.0])
            trn = np.eye(4, dtype=np.float64)
            trn[:3, 3] = t
            m = trn @ rot @ scl
        locals_m.append(m)

    worlds: list[np.ndarray | None] = [None] * n

    def get_w(i: int) -> np.ndarray:
        if worlds[i] is None:
            worlds[i] = locals_m[i] if parents[i] == -1 else get_w(parents[i]) @ locals_m[i]
        return worlds[i]

    return [get_w(i) for i in range(n)]


def measure_boss_palm_offsets(glb_path: Path, boss_key: str) -> dict[str, tuple[np.ndarray, str]]:
    gltf, bin_buf = parse_glb(glb_path)
    if "EXT_meshopt_compression" in gltf.get("extensionsUsed", []):
        raise RuntimeError(f"{glb_path.name} uses EXT_meshopt_compression; decode before measuring offsets.")

    nodes = gltf.get("nodes", [])
    worlds = compute_node_worlds(gltf)
    name_to_idx = {nd.get("name", ""): i for i, nd in enumerate(nodes)}
    skins = gltf.get("skins", [])
    if not skins or not gltf.get("meshes"):
        raise RuntimeError(f"Missing skin/mesh in {glb_path}")

    # Pick largest mesh primitive (skips tiny glTF display helper meshes)
    best_mesh_idx = 0
    best_cnt = -1
    for mi, m in enumerate(gltf["meshes"]):
        p0 = m["primitives"][0]
        cnt = gltf["accessors"][p0["attributes"]["POSITION"]]["count"]
        if cnt > best_cnt:
            best_cnt = cnt
            best_mesh_idx = mi

    prim = gltf["meshes"][best_mesh_idx]["primitives"][0]
    attrs = prim["attributes"]
    pos = read_accessor(gltf, bin_buf, attrs["POSITION"]).astype(np.float64)
    mesh_nidx = next((i for i, nd in enumerate(nodes) if nd.get("mesh") == best_mesh_idx), None)
    if mesh_nidx is not None:
        mw = worlds[mesh_nidx]
        pos = (pos @ mw[:3, :3].T) + mw[:3, 3]

    H = float(pos[:, 1].max() - pos[:, 1].min())
    j0 = read_accessor(gltf, bin_buf, attrs["JOINTS_0"]) if "JOINTS_0" in attrs else None
    w0 = read_accessor(gltf, bin_buf, attrs["WEIGHTS_0"]) if "WEIGHTS_0" in attrs else None
    skin_joints = skins[0]["joints"]

    out: dict[str, tuple[np.ndarray, str]] = {}
    for hname in ("hand_r", "hand_l"):
        if hname not in name_to_idx:
            continue
        bpos = worlds[name_to_idx[hname]][:3, 3]
        sgn = 1.0 if bpos[0] >= 0.0 else -1.0

        # Outer-arm reference band in glTF Y-up space
        arm_mask = (pos[:, 0] * sgn > 0.18 * H) & (pos[:, 1] >= 0.36 * H) & (pos[:, 1] <= 0.85 * H)
        if boss_key == "gumiho_boss":
            # Exclude rear tail fan (-Z is back in Blender? No: Blender +Y back -> glTF -Z back!)
            arm_mask = arm_mask & (pos[:, 2] >= -0.05 * H)
        arm_pts = pos[arm_mask]
        outer_pts = None
        if len(arm_pts) >= 12:
            max_ax = float((arm_pts[:, 0] * sgn).max())
            outer_pts = arm_pts[(arm_pts[:, 0] * sgn) >= (max_ax - 0.095)]

        skin_pts = None
        if j0 is not None and w0 is not None and name_to_idx[hname] in skin_joints:
            jidx = skin_joints.index(name_to_idx[hname])
            smask = ((j0 == jidx) & (w0 >= 0.35)).any(axis=1)
            if smask.sum() >= 3:
                cand = pos[smask]
                if outer_pts is not None and len(outer_pts) >= 4:
                    max_ax = float((arm_pts[:, 0] * sgn).max())
                    cand_outer = cand[(cand[:, 0] * sgn) >= (max_ax - 0.11)]
                    skin_pts = cand_outer if len(cand_outer) >= 3 else cand
                else:
                    skin_pts = cand

        if skin_pts is not None:
            palm = np.median(skin_pts, axis=0)
            src = f"skin({len(skin_pts)})"
        elif outer_pts is not None and len(outer_pts) >= 3:
            palm = np.median(outer_pts, axis=0)
            src = f"band({len(outer_pts)})"
        else:
            palm = bpos.copy()
            src = "bone"

        out[hname] = (palm - bpos, src)
    return out


def sync_weapons_js(
    monsters_dir: Path,
    weapons_js: Path,
    dry_run: bool = False,
    check: bool = False,
    max_drift_cm: float = 8.0,
) -> int:
    text = weapons_js.read_text(encoding="utf-8")
    lines = text.splitlines(keepends=True)

    cur_key: str | None = None
    cur_hand: str | None = None
    cur_wid: str | None = None
    cache: dict[str, dict[str, tuple[np.ndarray, str]]] = {}
    updates: list[dict] = []
    out_lines: list[str] = []

    for line in lines:
        m_key = re.match(r"^\s{2}([a-z0-9_]+):\s*\[", line)
        if m_key:
            cur_key = m_key.group(1)
            cur_hand = None
            cur_wid = None
            out_lines.append(line)
            continue
        if cur_key and re.match(r"^\s{2}\]", line):
            cur_key = None
            cur_hand = None
            cur_wid = None
            out_lines.append(line)
            continue

        if cur_key and is_boss_key(cur_key):
            m_wh = re.search(r"weaponId:\s*'([^']+)',\s*hand:\s*'([^']+)'", line)
            if m_wh:
                cur_wid, cur_hand = m_wh.group(1), m_wh.group(2)
                out_lines.append(line)
                continue

            m_mo = re.match(r"^(\s*modelOff:\s*\[\s*)([-\d.]+)(\s*,\s*)([-\d.]+)(\s*,\s*)([-\d.]+)(\s*\].*)$", line, re.DOTALL)
            if m_mo and cur_hand:
                if cur_key not in cache:
                    glb = monsters_dir / f"{cur_key}.glb"
                    if not glb.is_file():
                        raise FileNotFoundError(f"Boss GLB missing: {glb}")
                    cache[cur_key] = measure_boss_palm_offsets(glb, cur_key)
                if cur_hand not in cache[cur_key]:
                    raise KeyError(f"{cur_key}.glb missing bone {cur_hand}")

                old_off = np.array([float(m_mo.group(2)), float(m_mo.group(4)), float(m_mo.group(6))], dtype=np.float64)
                new_off, src = cache[cur_key][cur_hand]
                drift_cm = float(np.linalg.norm(new_off - old_off) * 100.0)
                updates.append({
                    "boss": cur_key,
                    "hand": cur_hand,
                    "weapon": cur_wid,
                    "src": src,
                    "old": [round(float(v), 4) for v in old_off],
                    "new": [round(float(v), 4) for v in new_off],
                    "drift_cm": round(drift_cm, 2),
                })
                new_line = (
                    f"{m_mo.group(1)}{new_off[0]:.4f}{m_mo.group(3)}"
                    f"{new_off[1]:.4f}{m_mo.group(5)}{new_off[2]:.4f}{m_mo.group(7)}"
                )
                out_lines.append(new_line if not (dry_run or check) else line)
                cur_hand = None
                continue

        out_lines.append(line)

    print(f"[sync-weapons] Audited {len(updates)} boss weapon slots across {len(cache)} bosses")
    over = 0
    for u in updates:
        flag = " DRIFT!" if u["drift_cm"] > max_drift_cm else ""
        if flag:
            over += 1
        print(
            f"  {u['boss']:26s} {u['hand']} ({u['weapon']:28s}) [{u['src']:9s}] "
            f"drift={u['drift_cm']:5.1f}cm  {u['old']} -> {u['new']}{flag}"
        )

    if check:
        if over:
            print(f"[sync-weapons] CHECK FAIL: {over}/{len(updates)} slots exceed {max_drift_cm:.1f}cm drift", file=sys.stderr)
            return 1
        print(f"[sync-weapons] CHECK PASS: all {len(updates)} slots within {max_drift_cm:.1f}cm")
        return 0

    if not dry_run:
        weapons_js.write_text("".join(out_lines), encoding="utf-8")
        print(f"[sync-weapons] Updated {weapons_js} ({len(updates)} boss weapon slots synced, {over} previously > {max_drift_cm:.1f}cm)")
    else:
        print(f"[sync-weapons] DRY-RUN complete ({over}/{len(updates)} slots would change > {max_drift_cm:.1f}cm)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Sync boss modelOff offsets in v2/js/weapons3d.js from rigged GLBs")
    ap.add_argument("--monsters-dir", type=Path, default=DEFAULT_MONSTERS_DIR)
    ap.add_argument("--weapons-js", type=Path, default=DEFAULT_WEAPONS_JS)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--max-drift-cm", type=float, default=8.0)
    args = ap.parse_args()
    return sync_weapons_js(args.monsters_dir.resolve(), args.weapons_js.resolve(), args.dry_run, args.check, args.max_drift_cm)


if __name__ == "__main__":
    raise SystemExit(main())
