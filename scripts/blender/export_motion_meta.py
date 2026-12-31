"""Blender 5.3 SSOT motion metadata extractor for 심안: 묵검.

Samples hero.glb and all 24 boss GLBs discovered from v2/js/glbboss.js EASTERN_KEYS
and emits v2/js/data/motionMeta.generated.js with:
  - hero.clips: dur, root-motion curve (fwd, peakFwdM), plus windEnd/hit on slash*/exec*
  - bossClipMarks: windEnd, hit, dur, peakFwdM, fwd per attack/slam clip
  - walkStanceLocal: planted-foot horizontal stance speed (m/s in GLB local units)

Safe inside live Blender MCP and headless CLI.
"""
from __future__ import annotations

import json
import math
import re
import statistics
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import soulslike_motion_qa as smq  # noqa: E402

GLBBOSS_PATH = REPO_ROOT / "v2" / "js" / "glbboss.js"
MONSTERS_DIR = REPO_ROOT / "v2" / "assets" / "models" / "monsters"
HERO_GLB_PATH = REPO_ROOT / "v2" / "assets" / "models" / "hero.glb"
RESOLVER_PATH = REPO_ROOT / "v2" / "js" / "modules" / "bossMotionResolver.js"
FOOTSYNC_PATH = REPO_ROOT / "v2" / "js" / "modules" / "bossFootstepSync.js"
OUT_JS_PATH = REPO_ROOT / "v2" / "js" / "data" / "motionMeta.generated.js"

SAMPLE_COUNT = 48
CURVE_INDICES = [round(i * (SAMPLE_COUNT - 1) / 8.0) for i in range(9)]
SLAM_CLIPS = {"slam", "attackleapslam", "attackoverheadslam"}
WALK_CLAMP_MIN = 0.20
WALK_CLAMP_MAX = 6.80


def discover_boss_keys() -> List[str]:
    src = GLBBOSS_PATH.read_text(encoding="utf-8")
    m = re.search(r"const\s+EASTERN_KEYS\s*=\s*\[([\s\S]*?)\];", src)
    if not m:
        raise RuntimeError(f"Could not locate EASTERN_KEYS in {GLBBOSS_PATH}")
    keys = re.findall(r"'([a-z0-9_]+)'", m.group(1))
    boss_keys = sorted(
        k for k in keys if k.endswith("_boss") or k.endswith("_midboss") or k.startswith("dungeon_")
    )
    if len(boss_keys) < 24:
        raise RuntimeError(f"Expected >= 24 boss keys, found {len(boss_keys)}")
    return boss_keys


def _parse_prev_walk_stance() -> Dict[str, float]:
    src = FOOTSYNC_PATH.read_text(encoding="utf-8")
    m = re.search(r"export const WALK_STANCE_LOCAL = Object\.freeze\(\{([\s\S]*?)\}\);", src)
    if not m:
        return {}
    return {k: float(v) for k, v in re.findall(r"([a-z0-9_]+)\s*:\s*([0-9.]+)", m.group(1))}


def _parse_prev_boss_marks() -> Dict[str, Dict[str, Tuple[float, float]]]:
    src = RESOLVER_PATH.read_text(encoding="utf-8")
    m = re.search(r"export const BOSS_CLIP_MARKS = Object\.freeze\(\{([\s\S]*?)\n\}\);", src)
    if not m:
        return {}
    out: Dict[str, Dict[str, Tuple[float, float]]] = {}
    for line in m.group(1).splitlines():
        bm = re.match(r"\s*([a-z0-9_]+)\s*:\s*\{(.*)\}", line)
        if not bm:
            continue
        bkey = bm.group(1)
        clips: Dict[str, Tuple[float, float]] = {}
        for cm in re.finditer(r"([a-z0-9_]+)\s*:\s*\{\s*windEnd\s*:\s*([0-9.]+)\s*,\s*hit\s*:\s*([0-9.]+)\s*\}", bm.group(2)):
            clips[cm.group(1)] = (float(cm.group(2)), float(cm.group(3)))
        if clips:
            out[bkey] = clips
    return out


def _pick_bone(arm: bpy.types.Object, candidates: Tuple[str, ...]) -> Optional[str]:
    names = set(arm.data.bones.keys())
    return next((c for c in candidates if c in names), None)


def _world_pos(arm: bpy.types.Object, pb: bpy.types.PoseBone) -> Vector:
    return (arm.matrix_world @ pb.matrix.translation).copy()


def _tip_pos(arm: bpy.types.Object, pb: bpy.types.PoseBone, offset_len: float = 0.35) -> Vector:
    base = arm.matrix_world @ pb.matrix.translation
    rot = arm.matrix_world.to_3x3() @ pb.matrix.to_3x3()
    return (base + rot @ Vector((0.0, offset_len, 0.0))).copy()


def _speeds(positions: List[Vector], dt: float) -> List[float]:
    n = len(positions)
    if n < 2 or dt <= 1e-6:
        return [0.0] * n
    out = [0.0] * n
    out[0] = (positions[1] - positions[0]).length / dt
    out[n - 1] = (positions[n - 1] - positions[n - 2]).length / dt
    for i in range(1, n - 1):
        out[i] = (positions[i + 1] - positions[i - 1]).length / (2.0 * dt)
    return out


def _smooth3(vals: List[float]) -> List[float]:
    n = len(vals)
    if n < 3:
        return list(vals)
    out = [0.0] * n
    out[0] = vals[0]
    out[n - 1] = vals[n - 1]
    for i in range(1, n - 1):
        out[i] = 0.25 * vals[i - 1] + 0.5 * vals[i] + 0.25 * vals[i + 1]
    return out


def _r3(v: float) -> float:
    rv = round(float(v), 3)
    return 0.0 if rv == 0.0 else rv


def _root_motion_curve(hips_pos: List[Vector]) -> Tuple[List[float], float]:
    if not hips_pos:
        return [0.0] * 9, 0.0
    y0 = hips_pos[0].y
    fwd_all = [-(p.y - y0) for p in hips_pos]
    curve = [_r3(fwd_all[idx]) for idx in CURVE_INDICES]
    peak = _r3(max(abs(v) for v in fwd_all))
    return curve, peak


def _compute_walk_stance_speed(
    hips_pos: List[Vector],
    feet_pos: List[List[Vector]],
    dt: float,
) -> float:
    if dt <= 1e-6 or not feet_pos or len(hips_pos) < 2:
        return WALK_CLAMP_MIN
    stance_speeds: List[float] = []
    all_speeds: List[float] = []
    for fpos in feet_pos:
        if len(fpos) != len(hips_pos):
            continue
        fzs = [p.z for p in fpos]
        z_min = min(fzs)
        z_range = max(fzs) - z_min
        thresh = z_min + max(0.015, 0.12 * z_range)
        stance_mask = [z <= thresh for z in fzs]
        if sum(1 for s in stance_mask if s) < 4:
            cutoff = sorted(fzs)[max(0, int(0.35 * (len(fzs) - 1)))]
            stance_mask = [z <= cutoff for z in fzs]
        for i in range(1, len(fpos)):
            rel_prev = (fpos[i - 1] - hips_pos[i - 1]).xy
            rel_cur = (fpos[i] - hips_pos[i]).xy
            spd = (rel_cur - rel_prev).length / dt
            if math.isfinite(spd):
                all_speeds.append(spd)
                if stance_mask[i] and stance_mask[i - 1]:
                    stance_speeds.append(spd)
    samples = stance_speeds if stance_speeds else all_speeds
    if not samples:
        return WALK_CLAMP_MIN
    med = float(statistics.median(samples))
    return _r3(max(WALK_CLAMP_MIN, min(WALK_CLAMP_MAX, med)))


def _compute_attack_marks(
    clip_key: str,
    speed_series: List[float],
    hand_z: List[float],
) -> Tuple[float, float]:
    n = len(speed_series)
    sm = _smooth3(speed_series)
    denom = float(max(1, n - 1))
    lo_hit = max(1, math.ceil(0.10 * denom))
    hi_hit = min(n - 2, math.floor(0.88 * denom))
    if hi_hit < lo_hit:
        lo_hit, hi_hit = 1, max(1, n - 2)
    hit_idx = max(range(lo_hit, hi_hit + 1), key=lambda i: sm[i])
    hit = _r3(min(0.90, max(0.10, hit_idx / denom)))

    hi_w_u = max(0.05, hit - 0.04)
    lo_w_u = max(0.05, min(hi_w_u, hit - 0.28))
    lo_w = max(1, math.ceil(lo_w_u * denom))
    hi_w = max(lo_w, min(n - 2, math.floor(hi_w_u * denom)))

    if clip_key in SLAM_CLIPS and len(hand_z) == n:
        wind_idx = max(range(lo_w, hi_w + 1), key=lambda i: hand_z[i])
    else:
        local_mins = [
            i for i in range(lo_w, hi_w + 1)
            if 0 < i < n - 1 and sm[i] <= sm[i - 1] and sm[i] <= sm[i + 1]
        ]
        if local_mins:
            wind_idx = local_mins[-1]
        else:
            lo_fb = max(1, math.ceil(max(0.05, min(hi_w_u, hit - 0.24)) * denom))
            wind_idx = min(range(lo_fb, hi_w + 1), key=lambda i: sm[i])

    max_wind = _r3(hit - 0.04)
    wind_end = _r3(max(0.05, min(max_wind, wind_idx / denom)))
    if wind_end >= hit:
        wind_end = _r3(max(0.05, hit - 0.04))
    return wind_end, hit


def _sample_action(
    arm: bpy.types.Object,
    act: bpy.types.Action,
    fps: float,
    bmap: Dict[str, Optional[str]],
    foot_pairs: List[str],
    is_archer: bool,
    want_marks: bool,
    want_walk: bool,
) -> Dict[str, object]:
    smq._assign_action(arm, act)
    f0 = float(act.frame_range[0])
    f1 = float(act.frame_range[1])
    if f1 <= f0:
        f1 = f0 + 1.0
    span = f1 - f0
    dur_raw = span / fps
    dt = dur_raw / float(SAMPLE_COUNT - 1)
    scene = bpy.context.scene
    vl = bpy.context.view_layer
    pbs = arm.pose.bones

    hips_pb = pbs.get(bmap["hips"]) if bmap.get("hips") else None
    hand_r_name = _pick_bone(arm, ("hand_r", "mixamorig:RightHand", "hand_l", "mixamorig:LeftHand"))
    hand_l_name = _pick_bone(arm, ("hand_l", "mixamorig:LeftHand"))
    chest_name = bmap.get("chest") or bmap.get("spine")
    hand_r_pb = pbs.get(hand_r_name) if hand_r_name else None
    hand_l_pb = pbs.get(hand_l_name) if hand_l_name else None
    chest_pb = pbs.get(chest_name) if chest_name else None
    foot_pbs = [pbs[n] for n in foot_pairs if n in pbs] if want_walk else []

    hips_pos: List[Vector] = []
    hand_r_pos: List[Vector] = []
    hand_r_tip: List[Vector] = []
    hand_l_pos: List[Vector] = []
    chest_pos: List[Vector] = []
    feet_pos: List[List[Vector]] = [[] for _ in foot_pbs]

    for i in range(SAMPLE_COUNT):
        u = i / float(SAMPLE_COUNT - 1)
        f = f0 + span * u
        fi = int(math.floor(f))
        scene.frame_set(fi, subframe=f - fi)
        vl.update()
        if hips_pb is not None:
            hips_pos.append(_world_pos(arm, hips_pb))
        if want_marks:
            if hand_r_pb is not None:
                hand_r_pos.append(_world_pos(arm, hand_r_pb))
                hand_r_tip.append(_tip_pos(arm, hand_r_pb))
            if is_archer:
                if hand_l_pb is not None:
                    hand_l_pos.append(_world_pos(arm, hand_l_pb))
                if chest_pb is not None:
                    chest_pos.append(_world_pos(arm, chest_pb))
        if want_walk:
            for fi_idx, fpb in enumerate(foot_pbs):
                feet_pos[fi_idx].append(_world_pos(arm, fpb))

    fwd, peak_fwd = _root_motion_curve(hips_pos)
    entry: Dict[str, object] = {
        "dur": _r3(dur_raw),
        "peakFwdM": peak_fwd,
        "fwd": fwd,
    }
    if want_marks:
        if is_archer and hand_r_pos and hand_l_pos and chest_pos:
            sr = _speeds(hand_r_pos, dt)
            sl = _speeds(hand_l_pos, dt)
            sc = _speeds(chest_pos, dt)
            sp = [(sr[i] + sl[i] + sc[i]) / 3.0 for i in range(SAMPLE_COUNT)]
        elif hand_r_pos:
            sh = _speeds(hand_r_pos, dt)
            st = _speeds(hand_r_tip, dt)
            sp = [0.5 * (sh[i] + st[i]) for i in range(SAMPLE_COUNT)]
        else:
            sp = [0.0] * SAMPLE_COUNT
        hz = [p.z for p in hand_r_pos] if hand_r_pos else []
        clip_key = act.name.lower()
        wind_end, hit = _compute_attack_marks(clip_key, sp, hz)
        entry["windEnd"] = wind_end
        entry["hit"] = hit

    if want_walk:
        entry["_walkStanceLocal"] = _compute_walk_stance_speed(hips_pos, feet_pos, dt)
    return entry


def _select_walk_foot_bones(arm: bpy.types.Object) -> List[str]:
    names = set(arm.data.bones.keys())
    for pair in (
        ("mixamorig:LeftFoot", "mixamorig:RightFoot"),
        ("foot_l", "foot_r"),
        ("mixamorig:LeftToeBase", "mixamorig:RightToeBase"),
    ):
        found = [b for b in pair if b in names]
        if len(found) == 2:
            return found
    return smq.resolve_foot_bones(arm)[:2]


def _extract_glb(glb_path: Path, is_hero: bool, boss_key: str = "") -> Dict[str, object]:
    arm, _body = smq.import_glb_mcp_safe(str(glb_path))
    scene = bpy.context.scene
    fps = float(scene.render.fps) / float(scene.render.fps_base or 1.0) if scene.render.fps else 30.0
    bmap = smq.resolve_bone_map(arm)
    foot_bones = _select_walk_foot_bones(arm)
    actions = sorted(list(bpy.data.actions), key=lambda a: a.name.lower())
    is_archer = boss_key == "bloodmoon_archer_midboss"

    clips_out: Dict[str, Dict[str, object]] = {}
    walk_speed = WALK_CLAMP_MIN
    for act in actions:
        ckey = act.name.lower()
        if is_hero:
            want_marks = ckey.startswith("slash") or ckey.startswith("exec")
        else:
            want_marks = ckey == "attack" or ckey == "slam" or ckey.startswith("attack")
        want_walk = (not is_hero) and (ckey == "walk")
        data = _sample_action(arm, act, fps, bmap, foot_bones, is_archer, want_marks, want_walk)
        if want_walk:
            walk_speed = float(data.pop("_walkStanceLocal"))
        if is_hero or want_marks:
            clips_out[ckey] = data

    return {"clips": clips_out, "walkStanceLocal": walk_speed}


def _fmt_num(v: float) -> str:
    s = f"{float(v):.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("", "-0") else s


def _fmt_fwd(vals: List[float]) -> str:
    return "[" + ",".join(_fmt_num(v) for v in vals) + "]"


def _render_js(
    hero_clips: Dict[str, Dict[str, object]],
    boss_marks: Dict[str, Dict[str, Dict[str, object]]],
    walk_stance: Dict[str, float],
) -> str:
    lines: List[str] = [
        "// Generated by scripts/blender/export_motion_meta.py (Blender 5.3 GLB SSOT).",
        "// Do not hand-edit; re-run export_motion_meta.py after changing hero or boss GLBs.",
        "export const MOTION_META = Object.freeze({",
        "  schemaVersion: 1,",
        "  hero: Object.freeze({",
        "    clips: Object.freeze({",
    ]
    for ck in sorted(hero_clips.keys()):
        c = hero_clips[ck]
        parts = [f"dur: {_fmt_num(c['dur'])}"]
        if "windEnd" in c and "hit" in c:
            parts.append(f"windEnd: {_fmt_num(c['windEnd'])}")
            parts.append(f"hit: {_fmt_num(c['hit'])}")
        parts.append(f"peakFwdM: {_fmt_num(c['peakFwdM'])}")
        parts.append(f"fwd: Object.freeze({_fmt_fwd(c['fwd'])})")
        lines.append(f"      {ck}: Object.freeze({{ {', '.join(parts)} }}),")
    lines.append("    }),")
    lines.append("  }),")
    lines.append("  bossClipMarks: Object.freeze({")
    for bk in sorted(boss_marks.keys()):
        clip_strs = []
        for ck in sorted(boss_marks[bk].keys()):
            c = boss_marks[bk][ck]
            clip_strs.append(
                f"{ck}: Object.freeze({{ windEnd: {_fmt_num(c['windEnd'])}, hit: {_fmt_num(c['hit'])}, "
                f"dur: {_fmt_num(c['dur'])}, peakFwdM: {_fmt_num(c['peakFwdM'])}, fwd: Object.freeze({_fmt_fwd(c['fwd'])}) }})"
            )
        lines.append(f"    {bk}: Object.freeze({{ {', '.join(clip_strs)} }}),")
    lines.append("  }),")
    lines.append("  walkStanceLocal: Object.freeze({")
    bkeys = sorted(walk_stance.keys())
    for i in range(0, len(bkeys), 4):
        chunk = [f"{k}: {_fmt_num(walk_stance[k])}" for k in bkeys[i : i + 4]]
        lines.append(f"    {', '.join(chunk)},")
    lines.append("  }),")
    lines.append("});")
    lines.append("")
    return "\n".join(lines)


def export_all(out_path: Path = OUT_JS_PATH) -> Dict[str, object]:
    boss_keys = discover_boss_keys()
    prev_walk = _parse_prev_walk_stance()
    prev_marks = _parse_prev_boss_marks()

    hero_res = _extract_glb(HERO_GLB_PATH, is_hero=True)
    hero_clips = hero_res["clips"]

    boss_marks: Dict[str, Dict[str, Dict[str, object]]] = {}
    walk_stance: Dict[str, float] = {}
    for bk in boss_keys:
        glb_path = MONSTERS_DIR / f"{bk}.glb"
        if not glb_path.exists():
            raise FileNotFoundError(f"Missing boss GLB: {glb_path}")
        res = _extract_glb(glb_path, is_hero=False, boss_key=bk)
        boss_marks[bk] = res["clips"]
        walk_stance[bk] = res["walkStanceLocal"]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    js_src = _render_js(hero_clips, boss_marks, walk_stance)
    out_path.write_text(js_src, encoding="utf-8")

    print(f"[export_motion_meta] Wrote {out_path.relative_to(REPO_ROOT)} ({len(js_src.splitlines())} lines, hero={len(hero_clips)} clips, bosses={len(boss_keys)})")
    print("[export_motion_meta] WALK_STANCE_LOCAL comparison (prev -> new):")
    for bk in boss_keys:
        old_v = prev_walk.get(bk)
        new_v = walk_stance[bk]
        old_s = f"{old_v:.3f}" if old_v is not None else "n/a"
        print(f"  {bk}: {old_s} -> {new_v:.3f}")
    print("[export_motion_meta] BOSS attack/slam comparison (prev -> new):")
    for bk in boss_keys:
        parts = []
        for ck in ("attack", "slam"):
            if ck not in boss_marks[bk]:
                continue
            nc = boss_marks[bk][ck]
            oc = prev_marks.get(bk, {}).get(ck)
            old_s = f"({oc[0]:.3f},{oc[1]:.3f})" if oc else "n/a"
            parts.append(f"{ck}:{old_s}->({nc['windEnd']:.3f},{nc['hit']:.3f})")
        print(f"  {bk}: " + "  ".join(parts))

    return {
        "out_path": str(out_path),
        "lines": len(js_src.splitlines()),
        "hero_clips": len(hero_clips),
        "boss_count": len(boss_keys),
        "walk_stance": walk_stance,
        "boss_marks_summary": {
            bk: {ck: (v["windEnd"], v["hit"]) for ck, v in boss_marks[bk].items()}
            for bk in boss_keys
        },
    }


if __name__ == "__main__":
    export_all()
