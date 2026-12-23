#!/usr/bin/env python3
"""
scripts/build_hero_clawmancer_pipeline.py
심안: 묵검 (blind-swordsman-proto) 원샷 2D -> 3D 주인공 + 옥검 통합 파이프라인.

전체 8단계 (--all 단일 명령으로 일괄 수행):
  1. 2D 컷아웃 분할 & 4뷰 정렬 진단 (mv_hero_siman / mv_hero_jade_sword 동기화)
  2. 로컬 GPU Hunyuan3D-2mv fp16 생성 (Delight 기본 활성화; --skip-hunyuan으로 생략 가능)
  3. Blender 정규화 (캐릭터 발바닥 원점 / 무기 그립 하단 20% 피벗)
  4. 2K 머리 우선 UV 패킹 + 4뷰 정교 투영 (scripts/blender/polish_hero_4view_texture.py)
  5. 주인공 리깅 (scripts/blender/convert_charakuru_hero.py: A->T 리프트, 쌍곡선 겨드랑이 정돈,
     팔/다리 본 강체 정중앙 정렬, Fresh T-pose Bone-Heat, 8종 M2M NLA action_slot 바인딩)
  6. 옥검 최종화 (scripts/blender/finalize_weapon_glb.py -> hero_jade_dao.glb)
  7. X-Ray & 옆구리/Slash2/무기 장착 QA 시트 렌더 + 정량 게이트 검증 (render_hero_qa_sheets.py)
  8. 12-Gate GLB 검증(validate_hero_glb.py) + 선택적 캐시 버스트(--bump-version) + Node/Seam 테스트

사용 예:
  # GPU 없이 컷아웃 & manifest.json 사전 검수
  python scripts/build_hero_clawmancer_pipeline.py --dry-run

  # 처음부터 끝까지 원샷 실행 (로컬 RTX GPU Hunyuan3D-2mv 포함)
  python scripts/build_hero_clawmancer_pipeline.py --all

  # 기존 raw_glb 재사용해 2K 텍스처~리깅~QA~검증까지 원샷 재빌드
  python scripts/build_hero_clawmancer_pipeline.py --all --skip-hunyuan

  # 주인공만 재빌드 (테스트 생략 가능: --skip-tests)
  python scripts/build_hero_clawmancer_pipeline.py --all --skip-hunyuan --only hero

  # 외부 웹(Tripo/Meshy/Hunyuan) raw .glb를 동일 후처리 파이프라인에 합류
  python scripts/build_hero_clawmancer_pipeline.py --from-glb path/to/raw_hero.glb --asset-type character --all
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import List, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_4VIEW = REPO_ROOT / "assets/concept_art/turnarounds_4view/hero_siman_4view.png"
DEFAULT_WEAPON = REPO_ROOT / "assets/concept_art/weapons_2d/hero_jade_sword.png"
DEFAULT_OUT = REPO_ROOT / "scripts/clawmancer_out"
DEFAULT_HERO_OUT = REPO_ROOT / "v2/assets/models/hero.glb"
DEFAULT_WEAPON_OUT = REPO_ROOT / "v2/assets/models/weapons/hero_jade_dao.glb"
DEFAULT_BOSS_OUT_DIR = REPO_ROOT / "v2/assets/models/monsters"
DEFAULT_DONOR_PRIMARY = REPO_ROOT / "build/hero_v593_backup.glb"
DEFAULT_DONOR_FALLBACK = REPO_ROOT / "build/hero_donor_backup.glb"

BLENDER_CRASH_CODES = (3221225477, -1073741819)
TARGET_SIZE = 1024
VIEW_NAMES = ("front", "left", "right", "back")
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

    q = w // expected
    return [(i * q, (i + 1) * q if i < expected - 1 else w) for i in range(expected)]


def _measure_silhouette_bounds(rgba_img: Image.Image) -> Tuple[int, int, int, int]:
    alpha = np.array(rgba_img)[..., 3] > 32
    ys, xs = np.where(alpha)
    if len(ys) == 0:
        return (0, 0, 0, 0)
    return (int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()))


def sync_mv_dirs(manifest: dict, out_dir: Path) -> None:
    """컷아웃 결과를 mv_hero_siman / mv_hero_jade_sword 디렉터리에 항상 동기화합니다."""
    assets = manifest.get("assets", {})
    if "hero_siman" in assets:
        mv_dir = out_dir / "mv_hero_siman"
        mv_dir.mkdir(parents=True, exist_ok=True)
        for vname in VIEW_NAMES:
            vinfo = assets["hero_siman"]["views"].get(vname)
            if vinfo:
                shutil.copy2(REPO_ROOT / vinfo["path"], mv_dir / f"{vname}.png")

    if "hero_jade_sword" in assets:
        mv_dir = out_dir / "mv_hero_jade_sword"
        mv_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO_ROOT / assets["hero_jade_sword"]["path"], mv_dir / "front.png")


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
        tops: List[int] = []
        bots: List[int] = []
        widths: dict[str, int] = {}
        for name, (x0, x1) in zip(VIEW_NAMES, segs):
            out_img = cutout_rgba(rgb[:, x0:x1], bg, exclude_br_watermark=(name == "back"))
            out_file = cutout_dir / f"hero_siman_{name}.png"
            out_img.save(out_file, optimize=True)
            bx0, bx1, by0, by1 = _measure_silhouette_bounds(out_img)
            widths[name] = max(0, bx1 - bx0 + 1)
            tops.append(by0)
            bots.append(by1)
            views[name] = {
                "path": str(out_file.relative_to(REPO_ROOT)),
                "source_x_range": [int(x0), int(x1)],
                "size": [TARGET_SIZE, TARGET_SIZE],
                "silhouette_bbox": [bx0, by0, bx1, by1],
            }
        top_drift = max(tops) - min(tops) if tops else 0
        bot_drift = max(bots) - min(bots) if bots else 0
        print(
            f"[clawmancer-pipeline] 4-view alignment: "
            f"widths(F={widths.get('front', 0)}, L={widths.get('left', 0)}, R={widths.get('right', 0)}, B={widths.get('back', 0)}), "
            f"top_drift={top_drift}px, bot_drift={bot_drift}px"
        )
        manifest["assets"]["hero_siman"] = {
            "type": "character_4view",
            "source": str(turnaround_path.relative_to(REPO_ROOT)),
            "bg_rgb": [int(round(c)) for c in bg],
            "alignment": {"top_drift_px": top_drift, "bot_drift_px": bot_drift, "widths": widths},
            "views": views,
        }

    if weapon_path.exists():
        rgb = np.array(Image.open(weapon_path).convert("RGB"))
        bg = detect_bg_color(rgb)
        out_img = cutout_rgba(rgb, bg, exclude_br_watermark=True)
        out_file = cutout_dir / "hero_jade_sword.png"
        out_img.save(out_file, optimize=True)
        bx0, bx1, by0, by1 = _measure_silhouette_bounds(out_img)
        print(f"[clawmancer-pipeline] weapon cutout bbox: x=[{bx0},{bx1}], y=[{by0},{by1}]")
        manifest["assets"]["hero_jade_sword"] = {
            "type": "weapon_single",
            "pivot_rule": "grip_bottom_20pct",
            "longest_axis_m": 1.0,
            "source": str(weapon_path.relative_to(REPO_ROOT)),
            "bg_rgb": [int(round(c)) for c in bg],
            "path": str(out_file.relative_to(REPO_ROOT)),
            "size": [TARGET_SIZE, TARGET_SIZE],
            "silhouette_bbox": [bx0, by0, bx1, by1],
        }

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sync_mv_dirs(manifest, out_dir)
    print(f"[clawmancer-pipeline] Saved cutouts, mv_dirs & manifest: {manifest_path}")
    return manifest


def resolve_blender_bin(blender_bin: str = "blender") -> str:
    if blender_bin == "blender" and shutil.which("blender") is None:
        win_blender = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
        if win_blender.exists():
            return str(win_blender)
    return blender_bin


def run_blender_with_retry(
    script_path: Path,
    script_args: Sequence[str],
    blender_bin: str = "blender",
    attempts: int = 4,
    timeout_sec: int = 360,
) -> None:
    resolved = resolve_blender_bin(blender_bin)
    cmd = [resolved, "--background", "--python-exit-code", "1", "--python", str(script_path), "--", *script_args]
    for attempt in range(1, attempts + 1):
        print(f"[clawmancer-pipeline] Blender (attempt {attempt}/{attempts}): {' '.join(cmd)}")
        try:
            res = subprocess.run(cmd, check=False, timeout=timeout_sec)
        except subprocess.TimeoutExpired:
            print(
                f"[clawmancer-pipeline] Blender timed out after {timeout_sec}s "
                f"(attempt {attempt}/{attempts})"
            )
            if attempt == attempts:
                raise
            continue
        if res.returncode == 0:
            return
        if res.returncode not in BLENDER_CRASH_CODES or attempt == attempts:
            raise subprocess.CalledProcessError(res.returncode, cmd)


def run_hunyuan_2mv(manifest: dict, out_dir: Path, phase: str, octree: int, tex_res: int, low_vram: bool, only: str = "all") -> None:
    worker = REPO_ROOT / "scripts/local_hunyuan3d.py"
    raw_dir = out_dir / "raw_glb"
    raw_dir.mkdir(parents=True, exist_ok=True)
    sync_mv_dirs(manifest, out_dir)

    if only in ("all", "hero") and "hero_siman" in manifest["assets"]:
        mv_dir = out_dir / "mv_hero_siman"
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
        sw_front = mv_dir / "front.png"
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
    obj.location = (-cx, -cy, -min(zs))

bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True)
print('[blender-normalize] Exported', out_glb)
"""


def normalize_with_blender(in_glb: Path, out_glb: Path, asset_type: str, blender_bin: str = "blender") -> None:
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    tmp_py = out_glb.parent / "_tmp_normalize.py"
    tmp_py.write_text(BLENDER_NORMALIZE_SNIPPET, encoding="utf-8")
    try:
        run_blender_with_retry(tmp_py, [str(in_glb), str(out_glb), asset_type], blender_bin=blender_bin)
    finally:
        if tmp_py.exists():
            tmp_py.unlink()


def polish_hero_texture(norm_glb: Path, mv_dir: Path, polished_glb: Path, tex_size: int, blender_bin: str) -> None:
    script = REPO_ROOT / "scripts/blender/polish_hero_4view_texture.py"
    if not norm_glb.exists():
        raise FileNotFoundError(f"Normalized hero GLB not found: {norm_glb}")
    if not mv_dir.is_dir():
        raise FileNotFoundError(f"4-view cutout directory not found: {mv_dir}")
    polished_glb.parent.mkdir(parents=True, exist_ok=True)
    run_blender_with_retry(
        script,
        [
            "--in-glb", str(norm_glb),
            "--mv-dir", str(mv_dir),
            "--out-glb", str(polished_glb),
            "--tex-size", str(tex_size),
            "--head-uv-scale", "2.2",
            "--head-z-ratio", "0.78",
        ],
        blender_bin=blender_bin,
    )


def resolve_donor_glb(explicit_donor: Path | None, hero_out: Path) -> Path:
    if explicit_donor is not None:
        donor = explicit_donor.resolve()
        if not donor.exists():
            raise FileNotFoundError(f"Donor GLB not found: {donor}")
        return donor
    if DEFAULT_DONOR_PRIMARY.exists():
        return DEFAULT_DONOR_PRIMARY
    if DEFAULT_DONOR_FALLBACK.exists():
        return DEFAULT_DONOR_FALLBACK
    if hero_out.exists():
        DEFAULT_DONOR_FALLBACK.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(hero_out, DEFAULT_DONOR_FALLBACK)
        print(f"[clawmancer-pipeline] Auto-backed up donor skeleton -> {DEFAULT_DONOR_FALLBACK}")
        return DEFAULT_DONOR_FALLBACK
    raise FileNotFoundError(
        f"No donor GLB found (checked {DEFAULT_DONOR_PRIMARY}, {DEFAULT_DONOR_FALLBACK}, and {hero_out}). Pass --donor explicitly."
    )


def rig_hero_with_blender(
    input_glb: Path,
    donor_glb: Path,
    hero_out: Path,
    max_tris: int,
    tex_size: int,
    qa_dir: Path,
    blender_bin: str,
) -> None:
    script = REPO_ROOT / "scripts/blender/convert_charakuru_hero.py"
    hero_out.parent.mkdir(parents=True, exist_ok=True)
    qa_dir.mkdir(parents=True, exist_ok=True)
    run_blender_with_retry(
        script,
        [
            "--input", str(input_glb),
            "--donor", str(donor_glb),
            "--output", str(hero_out),
            "--texture-mode", "preserve_tripo",
            "--bake-cavity", "0.0",
            "--face-blend", "0.0",
            "--max-tris", str(max_tris),
            "--tex-size", str(tex_size),
            "--normal-map-size", "1024",
            "--render-qa-dir", str(qa_dir),
        ],
        blender_bin=blender_bin,
    )


def finalize_weapon_with_blender(
    raw_weapon_glb: Path,
    concept_png: Path,
    weapon_out: Path,
    preview_png: Path,
    blender_bin: str,
) -> None:
    script = REPO_ROOT / "scripts/blender/finalize_weapon_glb.py"
    if not raw_weapon_glb.exists():
        raise FileNotFoundError(f"Raw weapon GLB not found: {raw_weapon_glb}")
    if not concept_png.exists():
        raise FileNotFoundError(f"Weapon concept cutout PNG not found: {concept_png}")
    weapon_out.parent.mkdir(parents=True, exist_ok=True)
    preview_png.parent.mkdir(parents=True, exist_ok=True)
    run_blender_with_retry(
        script,
        [
            "--in", str(raw_weapon_glb),
            "--concept", str(concept_png),
            "--out", str(weapon_out),
            "--key", "hero_jade_dao",
            "--length", "1.24",
            "--grip", "0.14",
            "--tris", "3200",
            "--rot-z", "-90.0",
            "--proj-blend", "0.88",
            "--preview", str(preview_png),
        ],
        blender_bin=blender_bin,
    )


def _stitch_sheet(frames_dir: Path, panels: Sequence[Tuple[str, str]], cols: int, rows: int, out_path: Path, title: str) -> None:
    pw, ph = 640, 640
    canvas = Image.new("RGB", (cols * pw, rows * ph + 44), (20, 22, 26))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), title, fill=(235, 240, 248))
    for idx, (fname, label) in enumerate(panels):
        c, r = idx % cols, idx // cols
        im = Image.open(frames_dir / fname).convert("RGB").resize((pw, ph))
        canvas.paste(im, (c * pw, r * ph + 44))
        draw.rectangle([c * pw + 8, r * ph + 52, c * pw + 260, r * ph + 80], fill=(12, 14, 18))
        draw.text((c * pw + 16, r * ph + 59), label, fill=(220, 245, 255))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)
    print(f"[clawmancer-pipeline] Saved QA sheet -> {out_path} ({canvas.size[0]}x{canvas.size[1]})")


def render_and_check_qa_sheets(hero_glb: Path, weapon_glb: Path, out_dir: Path, blender_bin: str) -> dict:
    script = REPO_ROOT / "scripts/blender/render_hero_qa_sheets.py"
    previews_dir = out_dir / "previews"
    frames_dir = previews_dir / "_qa_frames"
    metrics_json = previews_dir / "hero_qa_metrics.json"
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    frames_dir.mkdir(parents=True, exist_ok=True)
    try:
        qa_args = [
            "--hero-glb", str(hero_glb),
            "--frames-dir", str(frames_dir),
            "--metrics-json", str(metrics_json),
            "--res", "640",
            "--fail-on-gate",
        ]
        if weapon_glb.exists():
            qa_args.extend(["--weapon-glb", str(weapon_glb)])
        run_blender_with_retry(script, qa_args, blender_bin=blender_bin)

        _stitch_sheet(
            frames_dir,
            (
                ("xray_tpose_front.png", "X-Ray Front (T-Pose)"),
                ("xray_tpose_back.png", "X-Ray Back (T-Pose)"),
                ("xray_tpose_right.png", "X-Ray Right Side (T-Pose)"),
                ("xray_idle_front.png", "X-Ray Front (M2M_Idle)"),
            ),
            2,
            2,
            previews_dir / "hero_bones_xray.png",
            "hero.glb Skeleton Alignment X-Ray",
        )
        _stitch_sheet(
            frames_dir,
            (
                ("flank_idle_front.png", "Idle Front Flank"),
                ("flank_idle_back.png", "Idle Back Flank"),
                ("flank_idle_right.png", "Idle Right Flank"),
                ("flank_tpose_front.png", "T-Pose Front"),
                ("flank_slash2_f5.png", "M2M_Slash2 f5"),
                ("flank_armed_idle.png", "Armed M2M_Idle (Jade Dao)"),
            ),
            3,
            2,
            previews_dir / "hero_flank_qa.png",
            "hero.glb Flank, Armpit, Slash2 & Weapon QA",
        )
    finally:
        if frames_dir.exists():
            shutil.rmtree(frames_dir, ignore_errors=True)

    metrics = json.loads(metrics_json.read_text(encoding="utf-8"))
    print(f"[clawmancer-pipeline] QA metrics: ground_z={metrics['ground_z_rest']:+.4f}m, gates={metrics['gates']}")
    for bn, info in metrics.get("bone_centering", {}).items():
        print(f"  bone {bn:12s}: {info}")
    return metrics


def _run_cmd(cmd: Sequence[str]) -> None:
    print("[clawmancer-pipeline] Gate:", " ".join(cmd))
    subprocess.run(list(cmd), cwd=str(REPO_ROOT), check=True)


def run_validation_gates(
    hero_glb: Path,
    do_validate: bool,
    do_tests: bool,
    bump_version: str,
) -> None:
    if bump_version:
        _run_cmd([sys.executable, str(REPO_ROOT / "scripts/bump_version.py"), bump_version])
        node_bin = shutil.which("node") or "node"
        _run_cmd([node_bin, str(REPO_ROOT / "scripts/state_seam_verify.mjs"), "--update-ledger"])

    if do_validate and hero_glb.exists():
        _run_cmd([
            sys.executable,
            str(REPO_ROOT / "scripts/validate_hero_glb.py"),
            str(hero_glb),
            "--max-tris", "24000",
            "--max-mb", "2.5",
        ])

    if do_tests:
        node_bin = shutil.which("node") or "node"
        for rel in (
            "tests/unit/modules.test.mjs",
            "tests/unit/bossGlbContract.test.mjs",
            "tests/unit/runtime-smoke.test.mjs",
            "scripts/state_seam_verify.mjs",
        ):
            _run_cmd([node_bin, str(REPO_ROOT / rel)])


def main() -> int:
    ap = argparse.ArgumentParser(description="Unified one-shot 2D -> 3D hero & weapon pipeline for blind-swordsman-proto")
    ap.add_argument("--turnaround", type=Path, default=DEFAULT_4VIEW)
    ap.add_argument("--weapon", type=Path, default=DEFAULT_WEAPON)
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--all", action="store_true", help="전 단계 원샷 실행 (컷아웃->2mv->정규화->2K투영->리깅->무기->QA->검증)")
    ap.add_argument("--dry-run", action="store_true", help="GPU 없이 컷아웃 PNG 및 manifest.json만 생성")
    ap.add_argument("--run-hunyuan", action="store_true", help="local_hunyuan3d.py(2mv, delight 켜짐) 실행")
    ap.add_argument("--skip-hunyuan", action="store_true", help="--all 사용 시 기존 raw_glb 재사용 (GPU 생략)")
    ap.add_argument("--phase", choices=("shape", "paint", "all"), default="all")
    ap.add_argument("--octree", type=int, default=384)
    ap.add_argument("--tex-res", type=int, default=2048)
    ap.add_argument("--max-tris", type=int, default=17500)
    ap.add_argument("--low-vram", action="store_true")
    ap.add_argument("--from-glb", type=Path, default=None, help="외부 웹 GLB를 정규화/후처리 파이프라인에 합류")
    ap.add_argument("--asset-type", choices=("character", "weapon"), default="weapon")
    ap.add_argument("--normalize-blender", action="store_true")
    ap.add_argument("--polish-texture", action="store_true", help="2K 머리 우선 UV 패킹 + 4뷰 정교 투영 실행")
    ap.add_argument("--rig-hero", action="store_true", help="A->T 리프트/겨드랑이 정돈/본 정렬/8종 M2M 리깅 실행")
    ap.add_argument("--finalize-weapon", action="store_true", help="옥검(hero_jade_dao.glb) 최종화 실행")
    ap.add_argument("--render-qa", action="store_true", help="X-Ray & 옆구리/Slash2/무기 장착 QA 시트 + 게이트 실행")
    ap.add_argument("--validate", action="store_true", help="validate_hero_glb.py 12-Gate 검증 실행")
    ap.add_argument("--verify-tests", action="store_true", help="Node unit/contract/smoke/seam 테스트 실행")
    ap.add_argument("--skip-tests", action="store_true", help="--all 사용 시 Node/Seam 테스트만 생략")
    ap.add_argument("--donor", type=Path, default=None, help="66본/8클립 도너 hero GLB 경로 (미지정 시 자동 해석)")
    ap.add_argument("--hero-out", type=Path, default=DEFAULT_HERO_OUT)
    ap.add_argument("--weapon-out", type=Path, default=DEFAULT_WEAPON_OUT)
    ap.add_argument("--bump-version", default="", help="선택적 캐시 버스트 버전 (예: v595)")
    ap.add_argument("--blender-bin", default="blender")
    ap.add_argument("--only", choices=("all", "hero", "weapon", "bosses"), default="all", help="실행 대상 선택 (all/hero/weapon/bosses)")
    ap.add_argument("--include-bosses", action="store_true", help="--only all 실행 시 24종 보스 일괄 파이프라인까지 함께 실행")
    ap.add_argument("--boss-group", choices=("all", "finale", "midboss", "dungeon"), default="all", help="보스 그룹 필터")
    ap.add_argument("--boss", default="", help="쉼표 구분 보스 키 또는 턴어라운드 스템 필터")
    ap.add_argument("--boss-out-dir", type=Path, default=DEFAULT_BOSS_OUT_DIR, help="보스 최종 GLB 출력 디렉터리")
    ap.add_argument("--cutouts-dir", type=Path, default=None, help="기존 보스 컷아웃 PNG 디렉터리 지정 (선택)")
    ap.add_argument("--force-bosses", action="store_true", help="기존 raw/rigged GLB 캐시 무시하고 보스 전 단계 재실행")
    ap.add_argument("--force-cutouts", action="store_true", help="기존 컷아웃 PNG가 있어도 4뷰에서 다시 분할")
    ap.add_argument("--boss-tex-res", type=int, default=1024, help="보스 텍스처 해상도 (기본 1024)")
    ap.add_argument("--skip-delight", action="store_true", help="Hunyuan3D-2mv Paint 단계에서 Delight 생략")
    ap.add_argument("--boss-preview", action="store_true", help="보스별 Blender 프리뷰 PNG 생성")
    ap.add_argument("--rot-z-deg", type=float, default=0.0, help="보스 raw GLB 추가 Z축 회전 보정(도)")
    ap.add_argument("--no-normal-bake", action="store_true", help="보스 탄젠트 노멀맵 베이크 생략")
    ap.add_argument("--no-project", action="store_true", help="보스 4뷰 직교 텍스처 투영 생략")
    ap.add_argument("--force-project", action="store_true", help="복잡 실루엣 보스에도 4뷰 투영 강제 적용")
    ap.add_argument("--no-meshopt", action="store_true", help="gltf-transform meshopt 압축 생략")
    ap.add_argument("--fail-fast", action="store_true", help="보스 일괄 실행 중 실패 즉시 중단")
    args = ap.parse_args()

    out_dir = args.out_dir.resolve()
    hero_out = args.hero_out.resolve()
    weapon_out = args.weapon_out.resolve()
    boss_out_dir = args.boss_out_dir.resolve()
    raw_dir = out_dir / "raw_glb"
    norm_dir = out_dir / "normalized"

    if args.only == "bosses":
        script_dir = str(Path(__file__).resolve().parent)
        if script_dir not in sys.path:
            sys.path.insert(0, script_dir)
        from build_bosses_clawmancer_pipeline import parse_boss_filter, run_boss_pipeline

        return run_boss_pipeline(
            turnaround_dir=REPO_ROOT / "assets/concept_art/turnarounds_4view",
            out_dir=out_dir,
            boss_out_dir=boss_out_dir,
            cutouts_dir=args.cutouts_dir.resolve() if args.cutouts_dir else None,
            group=args.boss_group,
            only_keys=parse_boss_filter(args.boss),
            dry_run=args.dry_run,
            skip_hunyuan=args.skip_hunyuan,
            force=args.force_bosses,
            force_cutouts=args.force_cutouts,
            phase=args.phase,
            octree=args.octree,
            tex_res=args.boss_tex_res,
            skip_delight=args.skip_delight,
            preview=args.boss_preview,
            rot_z_deg=args.rot_z_deg,
            no_normal_bake=args.no_normal_bake,
            no_project=args.no_project,
            force_project=args.force_project,
            no_meshopt=args.no_meshopt,
            blender_bin=args.blender_bin,
            fail_fast=args.fail_fast,
            skip_tests=args.skip_tests or not (args.verify_tests or args.all),
            bump_version=args.bump_version,
        )

    do_hunyuan = args.run_hunyuan or (args.all and not args.skip_hunyuan and args.from_glb is None)
    do_normalize = args.normalize_blender or args.all
    do_polish = args.polish_texture or args.all
    do_rig = args.rig_hero or args.all
    do_weapon = args.finalize_weapon or args.all
    do_qa = args.render_qa or args.all
    do_validate = args.validate or args.all
    do_tests = (args.verify_tests or args.all) and not args.skip_tests

    # External GLB direct entry (--from-glb)
    if args.from_glb is not None:
        src_glb = args.from_glb.resolve()
        if not src_glb.exists():
            raise FileNotFoundError(f"--from-glb not found: {src_glb}")
        if args.asset_type == "character":
            manifest = build_cutouts(args.turnaround, args.weapon, out_dir)
            hero_norm = norm_dir / "hero_siman_norm.glb"
            if do_normalize:
                normalize_with_blender(src_glb, hero_norm, "character", args.blender_bin)
            else:
                norm_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_glb, hero_norm)
            rig_input = hero_norm
            if do_polish:
                hero_polished = norm_dir / "hero_siman_polished.glb"
                polish_hero_texture(hero_norm, out_dir / "mv_hero_siman", hero_polished, args.tex_res, args.blender_bin)
                rig_input = hero_polished
            if do_rig:
                donor_glb = resolve_donor_glb(args.donor, hero_out)
                rig_hero_with_blender(
                    rig_input, donor_glb, hero_out, args.max_tris, args.tex_res,
                    out_dir / "previews/hero_rigged_qa", args.blender_bin,
                )
            if do_qa:
                render_and_check_qa_sheets(hero_out, weapon_out, out_dir, args.blender_bin)
            if do_validate or do_tests or args.bump_version:
                run_validation_gates(hero_out, do_validate, do_tests, args.bump_version)
        else:
            norm_out = norm_dir / f"{src_glb.stem}_norm.glb"
            if do_normalize:
                normalize_with_blender(src_glb, norm_out, "weapon", args.blender_bin)
            else:
                print(f"[clawmancer-pipeline] --from-glb 지정됨 ({src_glb}). 정규화하려면 --normalize-blender를 추가하세요.")
            if do_weapon:
                manifest = build_cutouts(args.turnaround, args.weapon, out_dir)
                concept_png = REPO_ROOT / manifest["assets"]["hero_jade_sword"]["path"] if "hero_jade_sword" in manifest["assets"] else out_dir / "mv_hero_jade_sword/front.png"
                finalize_weapon_with_blender(src_glb, concept_png, weapon_out, out_dir / "previews/hero_jade_dao_final.png", args.blender_bin)
            if do_tests or args.bump_version:
                run_validation_gates(hero_out, False, do_tests, args.bump_version)
        return 0

    # Stage 1: Cutouts + mv_dirs sync + alignment diagnostics
    manifest = build_cutouts(args.turnaround, args.weapon, out_dir)
    if args.dry_run:
        print("[clawmancer-pipeline] DRY-RUN 완료 (GPU 미사용).")
        return 0

    want_hero = args.only in ("all", "hero")
    want_weapon = args.only in ("all", "weapon")

    # Stage 2: Local Hunyuan3D-2mv generation
    if do_hunyuan:
        run_hunyuan_2mv(manifest, out_dir, args.phase, args.octree, args.tex_res, args.low_vram, only=args.only)

    # Stage 3: Blender normalization
    hero_raw = raw_dir / "hero_siman_raw.glb"
    hero_norm = norm_dir / "hero_siman_norm.glb"
    weapon_raw = raw_dir / "hero_jade_sword_raw.glb"
    weapon_norm = norm_dir / "hero_jade_sword_norm.glb"
    if do_normalize:
        if want_hero and hero_raw.exists():
            normalize_with_blender(hero_raw, hero_norm, "character", args.blender_bin)
        if want_weapon and weapon_raw.exists():
            normalize_with_blender(weapon_raw, weapon_norm, "weapon", args.blender_bin)

    # Stage 4: Hero 2K head-priority UV packing + 4-view texture polish
    rig_input = hero_norm
    if want_hero and do_polish:
        hero_polished = norm_dir / "hero_siman_polished.glb"
        polish_hero_texture(hero_norm, out_dir / "mv_hero_siman", hero_polished, args.tex_res, args.blender_bin)
        rig_input = hero_polished

    # Stage 5: Hero rigging (A->T lift, armpit tuck, rigid skeleton alignment, 8 M2M clips)
    if want_hero and do_rig:
        donor_glb = resolve_donor_glb(args.donor, hero_out)
        rig_hero_with_blender(
            rig_input, donor_glb, hero_out, args.max_tris, args.tex_res,
            out_dir / "previews/hero_rigged_qa", args.blender_bin,
        )

    # Stage 6: Weapon finalization (hero_jade_dao.glb)
    if want_weapon and do_weapon:
        concept_png = (
            REPO_ROOT / manifest["assets"]["hero_jade_sword"]["path"]
            if "hero_jade_sword" in manifest.get("assets", {})
            else out_dir / "mv_hero_jade_sword/front.png"
        )
        finalize_weapon_with_blender(
            weapon_raw, concept_png, weapon_out,
            out_dir / "previews/hero_jade_dao_final.png", args.blender_bin,
        )

    # Stage 7: X-Ray & Flank/Slash2/Armed QA sheets + automated metrics gate
    if want_hero and do_qa:
        render_and_check_qa_sheets(hero_out, weapon_out, out_dir, args.blender_bin)

    # Optional Stage 7.5: 24-boss batch pipeline when --include-bosses is passed
    if args.include_bosses and args.only == "all":
        script_dir = str(Path(__file__).resolve().parent)
        if script_dir not in sys.path:
            sys.path.insert(0, script_dir)
        from build_bosses_clawmancer_pipeline import parse_boss_filter, run_boss_pipeline

        rc = run_boss_pipeline(
            turnaround_dir=REPO_ROOT / "assets/concept_art/turnarounds_4view",
            out_dir=out_dir,
            boss_out_dir=boss_out_dir,
            cutouts_dir=args.cutouts_dir.resolve() if args.cutouts_dir else None,
            group=args.boss_group,
            only_keys=parse_boss_filter(args.boss),
            dry_run=False,
            skip_hunyuan=args.skip_hunyuan,
            force=args.force_bosses,
            force_cutouts=args.force_cutouts,
            phase=args.phase,
            octree=args.octree,
            tex_res=args.boss_tex_res,
            skip_delight=args.skip_delight,
            preview=args.boss_preview,
            rot_z_deg=args.rot_z_deg,
            no_normal_bake=args.no_normal_bake,
            no_project=args.no_project,
            force_project=args.force_project,
            no_meshopt=args.no_meshopt,
            blender_bin=args.blender_bin,
            fail_fast=args.fail_fast,
            skip_tests=True,
            bump_version="",
        )
        if rc != 0:
            return rc

    # Stage 8: 12-Gate hero validator + optional version bump + Node/Seam gates
    if do_validate or do_tests or args.bump_version:
        run_validation_gates(hero_out, want_hero and do_validate, do_tests, args.bump_version)

    print("[clawmancer-pipeline] ALL REQUESTED STAGES COMPLETED!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
