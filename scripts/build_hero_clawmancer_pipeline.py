#!/usr/bin/env python3
"""
scripts/build_hero_clawmancer_pipeline.py
클로맨서(tools/weapon_pipeline/build_weapons_local.py)와 동일한 전처리/정규화 규격의
심안(blind-swordsman-proto) 주인공 4뷰 + 단독 옥검 3D 파이프라인 스크립트.

전체 흐름:
  1. 2D 원본 로드
     - 4뷰 턴어라운드: assets/concept_art/turnarounds_4view/hero_siman_4view.png
     - 단독 무기 원화: assets/concept_art/weapons_2d/hero_jade_sword.png
  2. 전처리 & 컷아웃 분할 (--dry-run으로 GPU 없이 즉시 검수 가능)
     - 좌/우 여백 골짜기 기준으로 4뷰(front, left, right, back) 자동 분할
     - #E0DED9 단색 배경 제거 + 우하단 작은 별 워터마크 영역 제외
     - 1024x1024 투명 RGBA PNG 저장 + manifest.json 생성
  3. 3D 메시 & PBR 생성 (--run-hunyuan 또는 외부 --from-glb 합류)
     - 로컬 GPU: scripts/local_hunyuan3d.py (Hunyuan3D-2mv, Delight 기본 활성화)
     - 외부 웹 GLB: Tripo / Meshy / Hunyuan Web 산출물을 --from-glb 로 동일 정규화 단계에 합류
  4. Blender 정규화 (--normalize-blender)
     - 무기: 최장축 1.0m 정규화, 피벗 손잡이 하단 20%(grip), +Y Up, Apply All Transforms
     - 캐릭터: 발바닥 중심 (0, 0, 0), +Y Up, Apply All Transforms

사용 예:
  # GPU 없이 컷아웃 & manifest.json 사전 검수
  python3 scripts/build_hero_clawmancer_pipeline.py --dry-run

  # 로컬 GPU (Hunyuan3D-2mv, delight 활성화)로 주인공 + 옥검 3D 생성
  python3 scripts/build_hero_clawmancer_pipeline.py --run-hunyuan --phase all --tex-res 2048

  # 외부 웹에서 뽑은 raw .glb 를 동일 정규화 단계에 합류
  python3 scripts/build_hero_clawmancer_pipeline.py --from-glb path/to/raw_sword.glb --asset-type weapon --normalize-blender
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import List, Tuple

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_4VIEW = REPO_ROOT / "assets/concept_art/turnarounds_4view/hero_siman_4view.png"
DEFAULT_WEAPON = REPO_ROOT / "assets/concept_art/weapons_2d/hero_jade_sword.png"
DEFAULT_OUT = REPO_ROOT / "scripts/clawmancer_out"

TARGET_SIZE = 1024
VIEW_NAMES = ("front", "left", "right", "back")
# 클로맨서 표준 배경색 (#E0DED9) 허용 오차
BG_DIST_THRESHOLD = 22.0


def detect_bg_color(rgb: np.ndarray) -> np.ndarray:
    """상단 좌/우 코너 중앙값으로 실제 단색 배경 RGB를 추정합니다."""
    patches = [
        rgb[:24, :24].reshape(-1, 3),
        rgb[:24, -24:].reshape(-1, 3),
    ]
    return np.median(np.concatenate(patches, axis=0), axis=0).astype(np.float32)


def cutout_rgba(rgb: np.ndarray, bg_rgb: np.ndarray, exclude_br_watermark: bool = True, pad_ratio: float = 0.06) -> Image.Image:
    """단색 배경 제거 후 1024x1024 중앙 정렬 RGBA PNG를 생성합니다."""
    work = rgb.copy()
    h, w, _ = work.shape
    if exclude_br_watermark:
        # 우하단 작은 별 워터마크 영역 제외
        wm_h = min(170, h // 5)
        wm_w = min(170, w // 5)
        work[h - wm_h : h, w - wm_w : w] = bg_rgb.astype(np.uint8)

    dist = np.linalg.norm(work.astype(np.float32) - bg_rgb, axis=2)
    alpha = np.clip((dist - (BG_DIST_THRESHOLD - 6.0)) / 14.0, 0.0, 1.0)
    mask = alpha > 0.15

    ys, xs = np.where(mask)
    if len(ys) == 0:
        return Image.new("RGBA", (TARGET_SIZE, TARGET_SIZE), (0, 0, 0, 0))

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., :3] = work
    rgba[..., 3] = (alpha * 255.0).astype(np.uint8)
    crop = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")

    cw, ch = crop.size
    inner = int(TARGET_SIZE * (1.0 - pad_ratio * 2.0))
    scale = min(inner / max(cw, 1), inner / max(ch, 1))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (TARGET_SIZE, TARGET_SIZE), (0, 0, 0, 0))
    ox = (TARGET_SIZE - nw) // 2
    oy = (TARGET_SIZE - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def split_turnaround_valleys(rgb: np.ndarray, bg_rgb: np.ndarray, expected: int = 4) -> List[Tuple[int, int]]:
    """세로 투영(컬럼별 전경 픽셀 합)의 빈 골짜기 기준으로 4뷰를 자동 분할합니다."""
    h, w, _ = rgb.shape
    work = rgb.copy()
    work[h - min(120, h // 6) : h, w - min(130, w // 6) : w] = bg_rgb.astype(np.uint8)
    fg = (np.linalg.norm(work.astype(np.float32) - bg_rgb, axis=2) > BG_DIST_THRESHOLD).astype(np.int32)
    col_sum = fg.sum(axis=0)

    segments: List[Tuple[int, int]] = []
    in_seg = False
    start = 0
    for x, v in enumerate(col_sum):
        if v > 2 and not in_seg:
            in_seg = True
            start = x
        elif v <= 2 and in_seg:
            if x - start >= 32:
                segments.append((start, x))
            in_seg = False
    if in_seg and w - start >= 32:
        segments.append((start, w))

    if len(segments) == expected:
        return segments

    # 폴백: 균등 분할
    q = w // expected
    return [(i * q, (i + 1) * q if i < expected - 1 else w) for i in range(expected)]


def build_cutouts(turnaround_path: Path, weapon_path: Path, out_dir: Path) -> dict:
    cutout_dir = out_dir / "cutouts"
    cutout_dir.mkdir(parents=True, exist_ok=True)
    manifest: dict = {
        "pipeline": "clawmancer-style-hunyuan3d-2mv",
        "background_hex": "#E0DED9",
        "target_size": TARGET_SIZE,
        "delight_enabled_by_default": True,
        "assets": {},
    }

    if turnaround_path.exists():
        rgb = np.array(Image.open(turnaround_path).convert("RGB"))
        bg = detect_bg_color(rgb)
        segs = split_turnaround_valleys(rgb, bg, expected=4)
        views = {}
        for name, (x0, x1) in zip(VIEW_NAMES, segs):
            out_img = cutout_rgba(rgb[:, x0:x1], bg, exclude_br_watermark=(name == "back"))
            out_file = cutout_dir / f"hero_siman_{name}.png"
            out_img.save(out_file, optimize=True)
            views[name] = {
                "path": str(out_file.relative_to(REPO_ROOT)),
                "source_x_range": [int(x0), int(x1)],
                "size": [TARGET_SIZE, TARGET_SIZE],
            }
        manifest["assets"]["hero_siman"] = {
            "type": "character_4view",
            "source": str(turnaround_path.relative_to(REPO_ROOT)),
            "bg_rgb": [int(round(c)) for c in bg],
            "views": views,
        }

    if weapon_path.exists():
        rgb = np.array(Image.open(weapon_path).convert("RGB"))
        bg = detect_bg_color(rgb)
        out_img = cutout_rgba(rgb, bg, exclude_br_watermark=True)
        out_file = cutout_dir / "hero_jade_sword.png"
        out_img.save(out_file, optimize=True)
        manifest["assets"]["hero_jade_sword"] = {
            "type": "weapon_single",
            "pivot_rule": "grip_bottom_20pct",
            "longest_axis_m": 1.0,
            "source": str(weapon_path.relative_to(REPO_ROOT)),
            "bg_rgb": [int(round(c)) for c in bg],
            "path": str(out_file.relative_to(REPO_ROOT)),
            "size": [TARGET_SIZE, TARGET_SIZE],
        }

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[clawmancer-pipeline] Saved cutouts & manifest: {manifest_path}")
    return manifest


def run_hunyuan_2mv(manifest: dict, out_dir: Path, phase: str, octree: int, tex_res: int, low_vram: bool, only: str = "all") -> None:
    worker = REPO_ROOT / "scripts/local_hunyuan3d.py"
    raw_dir = out_dir / "raw_glb"
    raw_dir.mkdir(parents=True, exist_ok=True)

    # 주의: 기본값으로 Delight를 활성화(--skip-delight 미지정)해 2D 음영이 baseColor에 구워지지 않도록 방지
    if only in ("all", "hero") and "hero_siman" in manifest["assets"]:
        mv_dir = out_dir / "mv_hero_siman"
        mv_dir.mkdir(parents=True, exist_ok=True)
        for vname in VIEW_NAMES:
            vinfo = manifest["assets"]["hero_siman"]["views"].get(vname)
            if vinfo:
                shutil.copy2(REPO_ROOT / vinfo["path"], mv_dir / f"{vname}.png")
        front = mv_dir / "front.png"
        out_glb = raw_dir / "hero_siman_raw.glb"
        cmd = [
            sys.executable, str(worker),
            "--in", str(front),
            "--mv-dir", str(mv_dir),
            "--out", str(out_glb),
            "--phase", phase,
            "--octree", str(octree),
            "--tex-res", str(tex_res),
        ]
        print("[clawmancer-pipeline] Running:", " ".join(cmd))
        subprocess.run(cmd, check=True)

    if only in ("all", "weapon") and "hero_jade_sword" in manifest["assets"]:
        mv_dir = out_dir / "mv_hero_jade_sword"
        mv_dir.mkdir(parents=True, exist_ok=True)
        sw_front = mv_dir / "front.png"
        shutil.copy2(REPO_ROOT / manifest["assets"]["hero_jade_sword"]["path"], sw_front)
        out_glb = raw_dir / "hero_jade_sword_raw.glb"
        cmd = [
            sys.executable, str(worker),
            "--in", str(sw_front),
            "--mv-dir", str(mv_dir),
            "--out", str(out_glb),
            "--phase", phase,
            "--octree", str(octree),
            "--tex-res", str(min(tex_res, 1024)),
        ]
        print("[clawmancer-pipeline] Running:", " ".join(cmd))
        subprocess.run(cmd, check=True)


BLENDER_NORMALIZE_SNIPPET = r"""
import bpy, mathutils, sys
argv = sys.argv[sys.argv.index('--') + 1:]
in_glb, out_glb, asset_type = argv[0], argv[1], argv[2]

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=in_glb)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('No mesh objects found in ' + in_glb)

bpy.ops.object.select_all(action='DESELECT')
for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

corners = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
xs = [v.x for v in corners]; ys = [v.y for v in corners]; zs = [v.z for v in corners]
dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5

if asset_type == 'weapon':
    # 최장축 1.0m 정규화 + 피벗 손잡이 하단 20% (grip)
    longest = max(dx, dy, dz, 1e-6)
    s = 1.0 / longest
    obj.scale = (s, s, s)
    bpy.ops.object.transform_apply(scale=True)
    corners = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
    zs = [v.z for v in corners]
    xs = [v.x for v in corners]; ys = [v.y for v in corners]
    grip_z = min(zs) + (max(zs) - min(zs)) * 0.20
    obj.location = (-(min(xs) + max(xs)) * 0.5, -(min(ys) + max(ys)) * 0.5, -grip_z)
else:
    # 캐릭터: 발바닥 중심 (0, 0, 0)
    obj.location = (-cx, -cy, -min(zs))

bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True)
print('[blender-normalize] Exported', out_glb)
"""


def normalize_with_blender(in_glb: Path, out_glb: Path, asset_type: str, blender_bin: str = "blender") -> None:
    if blender_bin == "blender" and shutil.which("blender") is None:
        win_blender = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
        if win_blender.exists():
            blender_bin = str(win_blender)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    tmp_py = out_glb.parent / "_tmp_normalize.py"
    tmp_py.write_text(BLENDER_NORMALIZE_SNIPPET, encoding="utf-8")
    try:
        cmd = [blender_bin, "--background", "--python-exit-code", "1", "--python", str(tmp_py), "--", str(in_glb), str(out_glb), asset_type]
        for attempt in range(1, 5):
            print(f"[clawmancer-pipeline] Running (attempt {attempt}):", " ".join(cmd))
            res = subprocess.run(cmd, check=False)
            if res.returncode == 0:
                return
            if res.returncode not in (3221225477, -1073741819) or attempt == 4:
                raise subprocess.CalledProcessError(res.returncode, cmd)
    finally:
        if tmp_py.exists():
            tmp_py.unlink()


def main() -> int:
    ap = argparse.ArgumentParser(description="Clawmancer-style 4-view & isolated weapon pipeline for Blind Swordsman")
    ap.add_argument("--turnaround", type=Path, default=DEFAULT_4VIEW)
    ap.add_argument("--weapon", type=Path, default=DEFAULT_WEAPON)
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--dry-run", action="store_true", help="GPU 없이 컷아웃 PNG 및 manifest.json만 생성")
    ap.add_argument("--run-hunyuan", action="store_true", help="local_hunyuan3d.py(2mv, delight 켜짐) 실행")
    ap.add_argument("--phase", choices=("shape", "paint", "all"), default="all")
    ap.add_argument("--octree", type=int, default=384)
    ap.add_argument("--tex-res", type=int, default=2048)
    ap.add_argument("--low-vram", action="store_true")
    ap.add_argument("--from-glb", type=Path, default=None, help="외부 웹 GLB를 정규화 단계에 합류")
    ap.add_argument("--asset-type", choices=("character", "weapon"), default="weapon")
    ap.add_argument("--normalize-blender", action="store_true")
    ap.add_argument("--blender-bin", default="blender")
    ap.add_argument("--only", choices=("all", "hero", "weapon"), default="all", help="실행 대상 선택 (all/hero/weapon)")
    args = ap.parse_args()

    if args.from_glb is not None:
        norm_out = args.out_dir / "normalized" / f"{args.from_glb.stem}_norm.glb"
        if args.normalize_blender:
            normalize_with_blender(args.from_glb, norm_out, args.asset_type, args.blender_bin)
        else:
            print(f"[clawmancer-pipeline] --from-glb 지정됨 ({args.from_glb}). 정규화하려면 --normalize-blender를 추가하세요.")
        return 0

    manifest = build_cutouts(args.turnaround, args.weapon, args.out_dir)

    if args.dry_run:
        print("[clawmancer-pipeline] DRY-RUN 완료 (GPU 미사용).")
        return 0

    if args.run_hunyuan:
        run_hunyuan_2mv(manifest, args.out_dir, args.phase, args.octree, args.tex_res, args.low_vram, only=args.only)

    if args.normalize_blender:
        raw_dir = args.out_dir / "raw_glb"
        norm_dir = args.out_dir / "normalized"
        targets = (("hero_siman", "character"), ("hero_jade_sword", "weapon"))
        if args.only == "hero":
            targets = (("hero_siman", "character"),)
        elif args.only == "weapon":
            targets = (("hero_jade_sword", "weapon"),)
        for name, atype in targets:
            src = raw_dir / f"{name}_raw.glb"
            if src.exists():
                normalize_with_blender(src, norm_dir / f"{name}_norm.glb", atype, args.blender_bin)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
