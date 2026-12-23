#!/usr/bin/env python3
"""
scripts/build_bosses_clawmancer_pipeline.py
심안: 묵검 (blind-swordsman-proto) 원샷 2D -> 3D 보스 24종 일괄 파이프라인.

인자 없이 실행하면 assets/concept_art/turnarounds_4view/ 의 모든 보스 4뷰 이미지를
자동 탐색하여 6단계를 이어받기(resume) 지원 상태로 일괄 수행합니다:
  1. 컷아웃 확보/분할 & mv_bosses/<boss_key>/{front,left,right,back}.png 동기화 + boss_manifest.json 기록
  2. 로컬 GPU Hunyuan3D-2mv fp16 생성 (scripts/local_hunyuan3d.py)
  3. Blender 리깅 + 4뷰 직교 투영 + 42° Smooth-by-Angle + 1024px 노멀 베이크 (rig_eastern_monster.py)
  4. 체급·무기 비례 8클립(Idle/Walk/Attack/Slam/Cast/Stagger/Hit/Die) 순수 Python 합성 (build_v522_sized_native_all24.py)
  5. 모바일 WebP 경량화 + 상수 채널 제거 (+ gltf-transform meshopt 설치 시 고압축) (optimize_glb_mobile.py)
  6. 보스별 GLB 계약 게이트 즉시 검증 (tests/unit/bossGlbContract.test.mjs --file) + boss_batch_report.json 저장

사용 예:
  # 전체 24종 원샷 실행 (기본값)
  python scripts/build_bosses_clawmancer_pipeline.py

  # GPU 없이 24종 매핑/컷아웃/정렬 진단만 수행
  python scripts/build_bosses_clawmancer_pipeline.py --dry-run

  # 그룹/개별 보스만 실행
  python scripts/build_bosses_clawmancer_pipeline.py --group finale
  python scripts/build_bosses_clawmancer_pipeline.py --boss dokkaebi_boss,dungeon_archive

  # 기존 raw GLB 재사용(GPU 생략)
  python scripts/build_bosses_clawmancer_pipeline.py --skip-hunyuan
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
BLENDER_DIR = SCRIPT_DIR / "blender"
for _p in (SCRIPT_DIR, BLENDER_DIR):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

from build_hero_clawmancer_pipeline import (
    DEFAULT_OUT,
    REPO_ROOT,
    TARGET_SIZE,
    VIEW_NAMES,
    _measure_silhouette_bounds,
    cutout_rgba,
    detect_bg_color,
    run_blender_with_retry,
    split_turnaround_valleys,
)
from build_v522_sized_native_all24 import (
    BOSS_SPECS,
    build_boss_8clips,
    write_8clips_into_glb,
)
from optimize_glb_mobile import optimize_glb

DEFAULT_TURNAROUND_DIR = REPO_ROOT / "assets/concept_art/turnarounds_4view"
DEFAULT_BOSS_OUT_DIR = REPO_ROOT / "v2/assets/models/monsters"
FALLBACK_BOSS_SPEC = {
    "H": 2.20,
    "W": 1.40,
    "eff_H": 2.20,
    "body": "robed",
    "arch": "heavy",
    "extra": [],
}
GROUP_ORDER = {"finale": 0, "dungeon": 1, "midboss": 2}
MIN_VALID_GLB_BYTES = 10_000


@dataclass(frozen=True)
class BossTarget:
    boss_key: str
    stem: str
    group: str
    turnaround_path: Path
    archetype: str
    tris: int
    spec: dict


def _rel_or_str(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(REPO_ROOT))
    except ValueError:
        return str(path.resolve())


def turnaround_stem_to_boss_key(stem: str) -> str:
    if stem.endswith("_dungeon_boss"):
        return "dungeon_" + stem[: -len("_dungeon_boss")]
    return stem


def classify_boss_group(boss_key: str) -> str:
    if boss_key.startswith("dungeon_"):
        return "dungeon"
    if boss_key.endswith("_midboss"):
        return "midboss"
    return "finale"


def parse_boss_filter(raw: str) -> Tuple[str, ...]:
    if not raw.strip():
        return ()
    return tuple(tok.strip() for tok in raw.split(",") if tok.strip())


def discover_boss_targets(
    turnaround_dir: Path,
    group: str = "all",
    only_keys: Sequence[str] = (),
) -> List[BossTarget]:
    if not turnaround_dir.is_dir():
        raise FileNotFoundError(f"Turnaround directory not found: {turnaround_dir}")

    requested = {k.strip() for k in only_keys if k.strip()}
    targets: List[BossTarget] = []
    matched_tokens = set()

    for img_path in sorted(turnaround_dir.glob("*_4view.png")):
        if img_path.name == "hero_siman_4view.png":
            continue
        stem = img_path.name[: -len("_4view.png")]
        boss_key = turnaround_stem_to_boss_key(stem)
        boss_group = classify_boss_group(boss_key)
        if group != "all" and boss_group != group:
            continue
        if requested:
            hit = False
            if boss_key in requested:
                matched_tokens.add(boss_key)
                hit = True
            if stem in requested:
                matched_tokens.add(stem)
                hit = True
            if not hit:
                continue

        spec = dict(BOSS_SPECS.get(boss_key, FALLBACK_BOSS_SPEC))
        archetype = "humanoid" if spec["body"] == "legged" else "robe"
        tris = 13500 if boss_group == "finale" else 12000
        targets.append(
            BossTarget(
                boss_key=boss_key,
                stem=stem,
                group=boss_group,
                turnaround_path=img_path,
                archetype=archetype,
                tris=tris,
                spec=spec,
            )
        )

    targets.sort(key=lambda t: (GROUP_ORDER.get(t.group, 9), t.boss_key))
    if requested:
        unknown = sorted(requested - matched_tokens)
        if unknown:
            raise ValueError(f"Unknown boss filter token(s): {', '.join(unknown)}")
    return targets


def _resolve_existing_cutouts(
    target: BossTarget,
    out_dir: Path,
    cutouts_dir: Optional[Path],
) -> Optional[Dict[str, Path]]:
    search_dirs: List[Path] = []
    if cutouts_dir is not None:
        search_dirs.append(cutouts_dir)
    else:
        search_dirs.append(out_dir / "cutouts")
        default_cutouts = DEFAULT_OUT / "cutouts"
        if out_dir.resolve() != DEFAULT_OUT.resolve():
            search_dirs.append(default_cutouts)

    for base in search_dirs:
        paths = {v: base / f"{target.stem}_{v}.png" for v in VIEW_NAMES}
        if all(p.is_file() for p in paths.values()):
            return paths
    return None


def prepare_boss_cutouts(
    targets: Sequence[BossTarget],
    out_dir: Path,
    cutouts_dir: Optional[Path] = None,
    force_cutouts: bool = False,
) -> dict:
    local_cutouts = out_dir / "cutouts"
    mv_root = out_dir / "mv_bosses"
    manifest: dict = {
        "pipeline": "clawmancer-bosses-hunyuan3d-2mv",
        "target_size": TARGET_SIZE,
        "count": len(targets),
        "bosses": {},
    }

    for target in targets:
        mv_dir = mv_root / target.boss_key
        mv_dir.mkdir(parents=True, exist_ok=True)
        existing = None if force_cutouts else _resolve_existing_cutouts(target, out_dir, cutouts_dir)

        views_meta: dict = {}
        tops: List[int] = []
        bots: List[int] = []
        widths: Dict[str, int] = {}
        reused = existing is not None

        if existing is not None:
            for vname in VIEW_NAMES:
                src = existing[vname]
                dst = mv_dir / f"{vname}.png"
                shutil.copy2(src, dst)
                with Image.open(dst) as im:
                    rgba = im.convert("RGBA")
                bx0, bx1, by0, by1 = _measure_silhouette_bounds(rgba)
                widths[vname] = max(0, bx1 - bx0 + 1)
                tops.append(by0)
                bots.append(by1)
                views_meta[vname] = {
                    "source_cutout": _rel_or_str(src),
                    "mv_path": _rel_or_str(dst),
                    "silhouette_bbox": [bx0, by0, bx1, by1],
                }
        else:
            local_cutouts.mkdir(parents=True, exist_ok=True)
            rgb = np.array(Image.open(target.turnaround_path).convert("RGB"))
            bg = detect_bg_color(rgb)
            segs = split_turnaround_valleys(rgb, bg, expected=4)
            for vname, (x0, x1) in zip(VIEW_NAMES, segs):
                out_img = cutout_rgba(rgb[:, x0:x1], bg, exclude_br_watermark=(vname == "back"))
                cut_path = local_cutouts / f"{target.stem}_{vname}.png"
                out_img.save(cut_path, optimize=True)
                mv_path = mv_dir / f"{vname}.png"
                shutil.copy2(cut_path, mv_path)
                bx0, bx1, by0, by1 = _measure_silhouette_bounds(out_img)
                widths[vname] = max(0, bx1 - bx0 + 1)
                tops.append(by0)
                bots.append(by1)
                views_meta[vname] = {
                    "source_cutout": _rel_or_str(cut_path),
                    "mv_path": _rel_or_str(mv_path),
                    "source_x_range": [int(x0), int(x1)],
                    "silhouette_bbox": [bx0, by0, bx1, by1],
                }

        top_drift = max(tops) - min(tops) if tops else 0
        bot_drift = max(bots) - min(bots) if bots else 0
        manifest["bosses"][target.boss_key] = {
            "stem": target.stem,
            "group": target.group,
            "archetype": target.archetype,
            "height_m": target.spec["H"],
            "tris": target.tris,
            "reused_cutouts": reused,
            "source_4view": _rel_or_str(target.turnaround_path),
            "mv_dir": _rel_or_str(mv_dir),
            "alignment": {"top_drift_px": top_drift, "bot_drift_px": bot_drift, "widths": widths},
            "views": views_meta,
        }

    manifest_path = out_dir / "boss_manifest.json"
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[boss-pipeline] Prepared {len(targets)} boss cutout sets -> {manifest_path}")
    return manifest


def _print_plan_table(targets: Sequence[BossTarget], manifest: dict) -> None:
    print(f"\n{'BOSS KEY':28s} {'GROUP':8s} {'ARCH':9s} {'H(m)':>5s} {'TRIS':>6s} {'CUTOUT':7s} {'DRIFT(T/B)'}")
    print("-" * 82)
    for t in targets:
        info = manifest["bosses"][t.boss_key]
        al = info["alignment"]
        cut_src = "reuse" if info["reused_cutouts"] else "sliced"
        print(
            f"{t.boss_key:28s} {t.group:8s} {t.archetype:9s} "
            f"{t.spec['H']:5.2f} {t.tris:6d} {cut_src:7s} {al['top_drift_px']}/{al['bot_drift_px']}px"
        )
    print()


def _write_report(report_path: Path, report: dict) -> None:
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _run_node(args: Sequence[str]) -> None:
    node_bin = shutil.which("node") or "node"
    cmd = [node_bin, *args]
    print("[boss-pipeline] Gate:", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=str(REPO_ROOT), check=True)


def run_boss_pipeline(
    turnaround_dir: Path = DEFAULT_TURNAROUND_DIR,
    out_dir: Path = DEFAULT_OUT,
    boss_out_dir: Path = DEFAULT_BOSS_OUT_DIR,
    cutouts_dir: Optional[Path] = None,
    group: str = "all",
    only_keys: Sequence[str] = (),
    dry_run: bool = False,
    skip_hunyuan: bool = False,
    force: bool = False,
    force_cutouts: bool = False,
    phase: str = "all",
    octree: int = 384,
    tex_res: int = 1024,
    skip_delight: bool = False,
    preview: bool = False,
    rot_z_deg: float = 0.0,
    no_normal_bake: bool = False,
    no_project: bool = False,
    force_project: bool = False,
    no_meshopt: bool = False,
    blender_bin: str = "blender",
    fail_fast: bool = False,
    skip_tests: bool = False,
    sync_weapons: bool = True,
    bump_version: str = "",
) -> int:
    out_dir = out_dir.resolve()
    boss_out_dir = boss_out_dir.resolve()
    targets = discover_boss_targets(turnaround_dir, group=group, only_keys=only_keys)
    if not targets:
        print("[boss-pipeline] No matching boss targets found.")
        return 1

    # Stage 1: Cutouts & mv_bosses sync
    manifest = prepare_boss_cutouts(targets, out_dir, cutouts_dir=cutouts_dir, force_cutouts=force_cutouts)
    _print_plan_table(targets, manifest)
    if dry_run:
        print("[boss-pipeline] DRY-RUN 완료 (GPU/Blender 미사용).")
        return 0

    raw_dir = out_dir / "raw_glb"
    rigged_dir = out_dir / "boss_rigged"
    blend_dir = out_dir / "boss_blend"
    anim_dir = out_dir / "boss_anim"
    preview_dir = out_dir / "previews/bosses"
    report_path = out_dir / "boss_batch_report.json"

    for d in (raw_dir, rigged_dir, blend_dir, anim_dir, boss_out_dir):
        d.mkdir(parents=True, exist_ok=True)
    if preview:
        preview_dir.mkdir(parents=True, exist_ok=True)

    hy_worker = REPO_ROOT / "scripts/local_hunyuan3d.py"
    rig_script = REPO_ROOT / "scripts/blender/rig_eastern_monster.py"
    contract_test = str(REPO_ROOT / "tests/unit/bossGlbContract.test.mjs")
    gltf_transform = None if no_meshopt else shutil.which("gltf-transform")
    if not no_meshopt and not gltf_transform:
        print("[boss-pipeline] gltf-transform not found on PATH; skipping meshopt compression (WebP repack still runs).")

    report: dict = {
        "pipeline": "clawmancer-bosses-hunyuan3d-2mv",
        "group": group,
        "total": len(targets),
        "completed": 0,
        "failed": 0,
        "results": {},
    }

    any_failed = False
    for idx, target in enumerate(targets, start=1):
        t0 = time.monotonic()
        key = target.boss_key
        mv_dir = out_dir / "mv_bosses" / key
        raw_glb = raw_dir / f"{key}_raw.glb"
        rigged_glb = rigged_dir / f"{key}_rigged.glb"
        blend_path = blend_dir / f"{key}.blend"
        anim_glb = anim_dir / f"{key}_anim.glb"
        final_glb = boss_out_dir / f"{key}.glb"
        print(f"\n=== [{idx}/{len(targets)}] {key} ({target.group}, {target.archetype}, H={target.spec['H']:.2f}m, {target.tris} tris) ===", flush=True)

        entry: dict = {"status": "running", "group": target.group, "archetype": target.archetype, "stages": {}}
        try:
            # Stage 2: Hunyuan3D-2mv fp16
            if skip_hunyuan:
                if not raw_glb.is_file() or raw_glb.stat().st_size <= MIN_VALID_GLB_BYTES:
                    raise FileNotFoundError(f"--skip-hunyuan specified, but raw GLB missing/invalid: {raw_glb}")
                entry["stages"]["hunyuan3d"] = "skipped"
                print(f"[boss-pipeline] Stage 2 skipped (reusing {raw_glb.name})", flush=True)
            elif not force and raw_glb.is_file() and raw_glb.stat().st_size > MIN_VALID_GLB_BYTES:
                entry["stages"]["hunyuan3d"] = "resumed"
                print(f"[boss-pipeline] Stage 2 resumed ({raw_glb.name}, {raw_glb.stat().st_size:,} bytes)", flush=True)
            else:
                hy_cmd = [
                    sys.executable, str(hy_worker),
                    "--in", str(mv_dir / "front.png"),
                    "--mv-dir", str(mv_dir),
                    "--out", str(raw_glb),
                    "--phase", phase,
                    "--octree", str(octree),
                    "--tex-res", str(tex_res),
                ]
                if skip_delight:
                    hy_cmd.append("--skip-delight")
                print("[boss-pipeline] Stage 2:", " ".join(hy_cmd), flush=True)
                subprocess.run(hy_cmd, cwd=str(REPO_ROOT), check=True)
                entry["stages"]["hunyuan3d"] = "built"

            # Stage 3: Blender rig + 4-view projection + 42° normals + normal bake
            rig_fresh = (
                not force
                and rigged_glb.is_file()
                and rigged_glb.stat().st_size > MIN_VALID_GLB_BYTES
                and rigged_glb.stat().st_mtime >= raw_glb.stat().st_mtime
            )
            if rig_fresh:
                entry["stages"]["rig"] = "resumed"
                print(f"[boss-pipeline] Stage 3 resumed ({rigged_glb.name})", flush=True)
            else:
                rig_args = [
                    "--in", str(raw_glb),
                    "--out", str(rigged_glb),
                    "--blend", str(blend_path),
                    "--mv-dir", str(mv_dir),
                    "--key", key,
                    "--archetype", target.archetype,
                    "--height", f"{target.spec['H']:.2f}",
                    "--tris", str(target.tris),
                    "--tex-size", str(tex_res),
                    "--sharp-angle", "42.0",
                    "--edge-highlight", "0.35",
                    "--rot-z-deg", str(rot_z_deg),
                ]
                if no_normal_bake:
                    rig_args.append("--no-normal-bake")
                if no_project:
                    rig_args.append("--no-project")
                if force_project:
                    rig_args.append("--force-project")
                if preview:
                    rig_args.extend(["--preview-out", str(preview_dir / f"{key}_preview.png")])
                run_blender_with_retry(rig_script, rig_args, blender_bin=blender_bin, attempts=4, timeout_sec=360)
                entry["stages"]["rig"] = "built"

            # Stage 4: Pure Python/NumPy 8-clip weapon-matched animation synthesis
            clips_spec, params = build_boss_8clips(key, target.spec)
            write_8clips_into_glb(rigged_glb, anim_glb, clips_spec)
            entry["stages"]["anim_8clips"] = f"built(walk={params['walk_dur']:.2f}s)"
            print(f"[boss-pipeline] Stage 4 built 8 clips -> {anim_glb.name} (walk={params['walk_dur']:.2f}s)", flush=True)

            # Stage 5: Mobile WebP repack + optional meshopt compression
            shutil.copy2(anim_glb, final_glb)
            optimize_glb(str(final_glb))
            if gltf_transform:
                tmp_opt = final_glb.with_suffix(".meshopt.tmp.glb")
                try:
                    subprocess.run(
                        [gltf_transform, "meshopt", str(final_glb), str(tmp_opt), "--level", "high"],
                        check=True,
                    )
                    tmp_opt.replace(final_glb)
                    entry["stages"]["optimize"] = "webp+meshopt"
                finally:
                    if tmp_opt.exists():
                        tmp_opt.unlink()
            else:
                entry["stages"]["optimize"] = "webp"

            # Stage 6: Immediate per-boss contract gate
            _run_node([contract_test, "--file", str(final_glb), key])
            entry["stages"]["contract"] = "pass"
            entry["status"] = "pass"
            entry["size_bytes"] = final_glb.stat().st_size
            report["completed"] += 1
        except Exception as exc:
            any_failed = True
            entry["status"] = "failed"
            entry["error"] = f"{type(exc).__name__}: {exc}"
            report["failed"] += 1
            print(f"[boss-pipeline] ERROR ({key}): {entry['error']}", file=sys.stderr, flush=True)
            if fail_fast:
                entry["elapsed_sec"] = round(time.monotonic() - t0, 2)
                report["results"][key] = entry
                _write_report(report_path, report)
                return 1

        entry["elapsed_sec"] = round(time.monotonic() - t0, 2)
        report["results"][key] = entry
        _write_report(report_path, report)

    print(
        f"\n[boss-pipeline] Batch finished: {report['completed']}/{report['total']} passed, "
        f"{report['failed']} failed -> {report_path}"
    )

    if any_failed:
        return 1

    if sync_weapons and group == "all" and not only_keys:
        subprocess.run(
            [sys.executable, str(REPO_ROOT / "scripts/sync_boss_weapon_offsets.py")],
            cwd=str(REPO_ROOT),
            check=True,
        )

    if bump_version:
        subprocess.run([sys.executable, str(REPO_ROOT / "scripts/bump_version.py"), bump_version], cwd=str(REPO_ROOT), check=True)
        _run_node([str(REPO_ROOT / "scripts/state_seam_verify.mjs"), "--update-ledger"])

    if not skip_tests:
        for rel in (
            "tests/unit/bossGlbContract.test.mjs",
            "tests/unit/modules.test.mjs",
            "tests/unit/runtime-smoke.test.mjs",
            "scripts/state_seam_verify.mjs",
        ):
            _run_node([str(REPO_ROOT / rel)])

    print("[boss-pipeline] ALL REQUESTED BOSS STAGES COMPLETED!")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="One-shot 2D -> 3D batch pipeline for all 24 bosses in blind-swordsman-proto")
    ap.add_argument("--turnaround-dir", type=Path, default=DEFAULT_TURNAROUND_DIR)
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--boss-out-dir", type=Path, default=DEFAULT_BOSS_OUT_DIR)
    ap.add_argument("--cutouts-dir", type=Path, default=None)
    ap.add_argument("--group", choices=("all", "finale", "midboss", "dungeon"), default="all")
    ap.add_argument("--boss", default="", help="쉼표 구분 보스 키 또는 턴어라운드 스템 필터")
    ap.add_argument("--dry-run", action="store_true", help="GPU/Blender 없이 컷아웃 및 매니페스트 검증만 수행")
    ap.add_argument("--skip-hunyuan", action="store_true", help="기존 raw_glb 재사용 (GPU 생략)")
    ap.add_argument("--force", action="store_true", help="캐시된 raw/rigged GLB 무시하고 전 단계 재실행")
    ap.add_argument("--force-cutouts", action="store_true", help="기존 컷아웃 PNG 무시하고 4뷰에서 다시 분할")
    ap.add_argument("--phase", choices=("shape", "paint", "all"), default="all")
    ap.add_argument("--octree", type=int, default=384)
    ap.add_argument("--tex-res", type=int, default=1024)
    ap.add_argument("--skip-delight", action="store_true")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--rot-z-deg", type=float, default=0.0)
    ap.add_argument("--no-normal-bake", action="store_true")
    ap.add_argument("--no-project", action="store_true")
    ap.add_argument("--force-project", action="store_true")
    ap.add_argument("--no-meshopt", action="store_true")
    ap.add_argument("--blender-bin", default="blender")
    ap.add_argument("--fail-fast", action="store_true")
    ap.add_argument("--skip-tests", action="store_true")
    ap.add_argument("--no-sync-weapons", action="store_true", help="전체 24종 배치 완료 후 weapons3d.js modelOff 자동 동기화 생략")
    ap.add_argument("--bump-version", default="")
    args = ap.parse_args()

    return run_boss_pipeline(
        turnaround_dir=args.turnaround_dir,
        out_dir=args.out_dir,
        boss_out_dir=args.boss_out_dir,
        cutouts_dir=args.cutouts_dir,
        group=args.group,
        only_keys=parse_boss_filter(args.boss),
        dry_run=args.dry_run,
        skip_hunyuan=args.skip_hunyuan,
        force=args.force,
        force_cutouts=args.force_cutouts,
        phase=args.phase,
        octree=args.octree,
        tex_res=args.tex_res,
        skip_delight=args.skip_delight,
        preview=args.preview,
        rot_z_deg=args.rot_z_deg,
        no_normal_bake=args.no_normal_bake,
        no_project=args.no_project,
        force_project=args.force_project,
        no_meshopt=args.no_meshopt,
        blender_bin=args.blender_bin,
        fail_fast=args.fail_fast,
        skip_tests=args.skip_tests,
        sync_weapons=not args.no_sync_weapons,
        bump_version=args.bump_version,
    )


if __name__ == "__main__":
    raise SystemExit(main())
