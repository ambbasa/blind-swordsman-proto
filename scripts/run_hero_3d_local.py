#!/usr/bin/env python3
"""
scripts/run_hero_3d_local.py (v3.1 — Colab hero_3d_pipeline.ipynb 100% 동일 로컬 PC 실행기)

Colab T4 런타임 연결 없이 개인 PC (Windows RTX 3070 8GB+ / Blender 5.3)에서
`scripts/colab/hero_3d_pipeline.ipynb` (v3.1)와 완전히 동일한 5단계 파이프라인을
로컬 GPU로 끝까지 자동 실행합니다.

5단계 흐름 (Colab v3.1과 1:1 동일):
  Step 1: GPU / Hunyuan3D-2 .venv / Blender 5.3 / EL4CTEO/blender-skills 자동 감지
  Step 2: 90도 T-포즈 4면도(tpose_4mv) -> 2px 디헤일로 8면도(head_mv + body_mv) 분리 & 검수 시트 생성
  Step 3: 2분할 3D 생성 (기본: 로컬 Hunyuan3D-2mv fp16, 머리/몸통 별도 프로세스 분리로 8GB VRAM OOM 차단)
          * 이미 생성된 hero_head.glb / hero_body.glb가 있으면 재사용 (--force-ai로 강제 재생성)
          * --source tripo_files / tripo_api / single_vrm 모드도 동일 지원
  Step 4: Blender 5.3 + EL4CTEO/blender-skills 4종 QA + 무봉제 목 접합(bisect_plane + 4.2mm Remesh)
          + 2K & 1024px head_mv 이중선형 투영(측면 주먹 마스킹·구레나룻 보호·맨어깨 보호)
          + 66본 T-포즈 리깅 + 12-Gate 자동 검증 (Windows COM/fsmenu 크래시 4회 자동 재시도)
  Step 5: 7면 QA 2단 시트(Idle 4면 / Walk / Slash / 목·구레나룻 클로즈업) 생성 + 선택적 --deploy / --push

사용 예시:
  python scripts/run_hero_3d_local.py                      # 원클릭 전체 실행 (캐시 있으면 Blender만 고속 재실행)
  python scripts/run_hero_3d_local.py --force-ai           # Hunyuan3D-2mv부터 머리/몸통 새로 생성
  python scripts/run_hero_3d_local.py --force-ai --deploy  # 새로 생성 후 12-Gate 통과 시 v2/assets/models/hero.glb 배포
  python scripts/run_hero_3d_local.py --dry-run            # 실행 계획/경로만 사전 점검
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORK = ROOT / "build" / "hero_local"
DEFAULT_TPOSE_MV = ROOT / "design" / "character-concepts" / "ember-eastern-mv" / "tpose_4mv"
DEFAULT_DONOR = ROOT / "v2" / "assets" / "models" / "hero.glb"

BLENDER_RETRIES = 4
BLENDER_TIMEOUT = 600  # Cycles 7-view QA render + 2K bake can take 1~3 min on CPU


def find_hy3d_paths(hy3d_python_arg="", hy3d_dir_arg=""):
    """Locate local Hunyuan3D-2 repo directory and its venv python executable."""
    home = Path.home()
    dir_cands = []
    if hy3d_dir_arg:
        dir_cands.append(Path(hy3d_dir_arg))
    env_dir = os.environ.get("HUNYUAN3D_DIR")
    if env_dir:
        dir_cands.append(Path(env_dir))
    dir_cands.extend([
        Path(r"C:\Users\cheon\.gemini\tools\Hunyuan3D-2"),
        home / ".gemini" / "tools" / "Hunyuan3D-2",
        home / "Hunyuan3D-2",
        ROOT.parent / "Hunyuan3D-2",
    ])
    hy3d_dir = next((p for p in dir_cands if p.is_dir()), None)

    py_cands = []
    if hy3d_python_arg:
        py_cands.append(Path(hy3d_python_arg))
    if hy3d_dir:
        py_cands.extend([
            hy3d_dir / ".venv" / "Scripts" / "python.exe",
            hy3d_dir / ".venv" / "bin" / "python",
            hy3d_dir / "venv" / "Scripts" / "python.exe",
            hy3d_dir / "venv" / "bin" / "python",
        ])
    py_cands.extend([
        Path(r"C:\Users\cheon\.gemini\tools\Hunyuan3D-2\.venv\Scripts\python.exe"),
        home / ".gemini" / "tools" / "Hunyuan3D-2" / ".venv" / "Scripts" / "python.exe",
    ])
    hy3d_py = next((str(p) for p in py_cands if p.is_file()), sys.executable)

    # Infer hy3d_dir from venv python path if not found yet
    if hy3d_dir is None and hy3d_py != sys.executable:
        p = Path(hy3d_py).resolve()
        for anc in p.parents:
            if (anc / "hy3dgen").is_dir():
                hy3d_dir = anc
                break
    return hy3d_py, (str(hy3d_dir) if hy3d_dir else "")


def find_blender(blender_arg=""):
    """Locate Blender 5.3+ (or newest installed Blender) on Windows/Linux."""
    if blender_arg and blender_arg != "blender" and os.path.isfile(blender_arg):
        return blender_arg

    cands = [
        r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
    ]
    # Scan all installed Blender versions descending
    for pat in (
        r"C:\Program Files\Blender Foundation\Blender *\blender.exe",
        "/opt/blender*/blender",
        str(Path.home() / "tools" / "blender*" / "blender"),
    ):
        found = sorted(glob.glob(pat), reverse=True)
        cands.extend(found)

    for c in cands:
        if os.path.isfile(c):
            return c

    which = shutil.which(blender_arg or "blender")
    if which:
        return which
    return blender_arg or "blender"


def run_live(cmd, cwd=ROOT, env=None):
    """Run subprocess streaming stdout/stderr live."""
    argv = [str(x) for x in cmd]
    print("\n>>>", subprocess.list2cmdline(argv) if os.name == "nt" else " ".join(argv), flush=True)
    subprocess.run(argv, cwd=str(cwd), env=env, check=True)


def run_blender_with_retry(cmd, cwd=ROOT, retries=BLENDER_RETRIES, timeout=BLENDER_TIMEOUT):
    """
    Windows Blender 5.3 intermittently crashes (0xC0000005 in combase.dll/fsmenu_read_system)
    or deadlocks during WM_init before executing Python. Retry native crashes/timeouts,
    while failing fast on exit code 1 (Python script error from --python-exit-code 1).
    """
    argv = [str(x) for x in cmd]
    print("\n>>>", subprocess.list2cmdline(argv) if os.name == "nt" else " ".join(argv), flush=True)
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            res = subprocess.run(argv, cwd=str(cwd), check=False, timeout=timeout)
            if res.returncode == 0:
                return
            last_err = subprocess.CalledProcessError(res.returncode, argv)
            if res.returncode == 1 or attempt == retries:
                raise last_err
            print(
                f"[WARN] Blender native crash (exit {res.returncode}), retrying ({attempt + 1}/{retries})...",
                flush=True,
            )
        except subprocess.TimeoutExpired as exc:
            last_err = exc
            if attempt == retries:
                raise
            print(
                f"[WARN] Blender timed out after {timeout}s (COM/fsmenu startup deadlock), "
                f"retrying ({attempt + 1}/{retries})...",
                flush=True,
            )
    if last_err is not None:
        raise last_err


def ensure_blender_skills(skills_dir: Path, dry_run=False):
    if skills_dir.is_dir() and (skills_dir / "skills").is_dir():
        print(f"[Step 1] Using cached EL4CTEO/blender-skills -> {skills_dir}")
        return str(skills_dir)
    print(f"[Step 1] Cloning EL4CTEO/blender-skills (MIT) -> {skills_dir}")
    if dry_run:
        return str(skills_dir)
    skills_dir.parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(
            ["git", "clone", "--depth", "1", "https://github.com/EL4CTEO/blender-skills.git", str(skills_dir)],
            check=True,
        )
        return str(skills_dir)
    except Exception as e:
        print(f"[WARN] Could not clone EL4CTEO/blender-skills ({e}); continuing with built-in QA")
        return ""


def make_8view_review_sheet(split_dir: Path, out_png: Path):
    try:
        from PIL import Image
    except ImportError:
        print("[Step 2] Pillow not installed in host Python; skipping 8-view review sheet")
        return
    cell = 256
    sheet = Image.new("RGB", (cell * 4, cell * 2), (148, 152, 160))
    for r_i, part in enumerate(("head_mv", "body_mv")):
        for c_i, v in enumerate(("front", "back", "right", "left")):
            p = split_dir / part / f"{v}.png"
            if p.is_file():
                im = Image.open(p).convert("RGBA").resize((cell, cell), Image.LANCZOS)
                sheet.paste(im, (c_i * cell, r_i * cell), im)
    sheet.save(out_png)
    print(f"[Step 2] Saved 8-view review sheet -> {out_png}")


def make_7view_qa_sheet(qa_dir: Path, out_png: Path):
    try:
        from PIL import Image
    except ImportError:
        print("[Step 5] Pillow not installed in host Python; skipping 7-view QA contact sheet")
        return None
    row1 = ("qa_front.png", "qa_right.png", "qa_back.png", "qa_left.png")
    row2 = ("qa_walk.png", "qa_slash.png", "qa_neck_closeup.png")
    r1 = [Image.open(qa_dir / n) for n in row1 if (qa_dir / n).is_file()]
    r2 = [Image.open(qa_dir / n) for n in row2 if (qa_dir / n).is_file()]
    if not r1:
        return None
    w1 = sum(im.width for im in r1)
    h1 = max(im.height for im in r1)
    w2 = sum(im.width for im in r2) if r2 else 0
    h2 = max(im.height for im in r2) if r2 else 0
    sheet = Image.new("RGB", (max(w1, w2), h1 + h2), (34, 36, 42))
    ox = 0
    for im in r1:
        sheet.paste(im, (ox, 0))
        ox += im.width
    ox = 0
    for im in r2:
        sheet.paste(im, (ox, h1))
        ox += im.width
    sheet.save(out_png)
    print(f"[Step 5] Saved 7-view QA contact sheet -> {out_png}")
    return out_png


def tripo_api_generate_multiview(mv_dir: Path, out_glb: Path, api_key: str, model_version: str):
    import requests
    if not api_key or not api_key.startswith("tsk_"):
        raise ValueError("--tripo-api-key (tsk_...) is required for --source tripo_api")
    headers = {"Authorization": f"Bearer {api_key}"}
    base = "https://api.tripo3d.ai/v2/openapi"
    tokens = []
    for v in ("front", "left", "back", "right"):
        p = mv_dir / f"{v}.png"
        with open(p, "rb") as fp:
            r = requests.post(f"{base}/upload", headers=headers, files={"file": (f"{v}.png", fp, "image/png")}, timeout=60)
        r.raise_for_status()
        tok = r.json()["data"]["image_token"]
        tokens.append({"type": "png", "file_token": tok})
        print(f"  [TripoAPI] Uploaded {v}.png -> token={tok[:12]}...")
    payload = {
        "type": "multiview_to_model",
        "model_version": model_version,
        "files": tokens,
        "texture": True,
        "pbr": False,
        "auto_size": True,
    }
    r = requests.post(f"{base}/task", headers={**headers, "Content-Type": "application/json"}, json=payload, timeout=60)
    r.raise_for_status()
    task_id = r.json()["data"]["task_id"]
    print(f"  [TripoAPI] Created task {task_id} ({model_version})")
    for _ in range(180):
        time.sleep(3)
        st = requests.get(f"{base}/task/{task_id}", headers=headers, timeout=30).json()["data"]
        status = st.get("status")
        prog = st.get("progress", 0)
        print(f"    status={status} ({prog}%)", end="\r", flush=True)
        if status == "success":
            print()
            out_info = st.get("output") or {}
            dl_url = out_info.get("pbr_model") or out_info.get("model") or out_info.get("base_model")
            if not dl_url:
                raise RuntimeError(f"Tripo task succeeded without model URL: {out_info}")
            out_glb.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(dl_url, str(out_glb))
            print(f"  [TripoAPI] Downloaded -> {out_glb} ({out_glb.stat().st_size // 1024}KB)")
            return
        if status in ("failed", "cancelled", "unknown"):
            raise RuntimeError(f"Tripo task {task_id} failed: {st}")
    raise TimeoutError(f"Tripo task {task_id} timed out")


def build_hunyuan_env(hy3d_dir: str):
    env = os.environ.copy()
    if hy3d_dir:
        prev = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = hy3d_dir + (os.pathsep + prev if prev else "")
    env["USE_TF"] = "0"
    env["USE_FLAX"] = "0"
    env["TRANSFORMERS_NO_TF"] = "1"
    env["MALLOC_TRIM_THRESHOLD_"] = "65536"
    return env


def main():
    p = argparse.ArgumentParser(description="Local PC 1:1 runner for Colab hero_3d_pipeline.ipynb (v3.1)")
    p.add_argument(
        "--source",
        choices=("hunyuan2mv", "tripo_files", "tripo_api", "single_vrm"),
        default="hunyuan2mv",
        help="3D mesh source (default: hunyuan2mv = local GPU 2-part auto)",
    )
    p.add_argument("--mv-dir", default=str(DEFAULT_TPOSE_MV), help="90-deg T-pose 4-view RGBA directory")
    p.add_argument("--work-dir", default=str(DEFAULT_WORK), help="Working output directory (default: build/hero_local)")
    p.add_argument("--donor", default=str(DEFAULT_DONOR), help="Donor hero.glb (66 bones + 8 M2M anims)")
    p.add_argument("--output", default="", help="Final GLB output path (default: <work-dir>/hero_final.glb)")

    # External input overrides
    p.add_argument("--head-glb", default="", help="Pre-generated hero_head.glb (for --source tripo_files)")
    p.add_argument("--body-glb", default="", help="Pre-generated hero_body.glb (for --source tripo_files)")
    p.add_argument("--single-input", default="", help="Single full-body .vrm/.glb (for --source single_vrm)")
    p.add_argument("--tripo-api-key", default=os.environ.get("TRIPO_API_KEY", ""), help="Tripo OpenAPI key (tsk_...)")
    p.add_argument("--tripo-model-version", default="v2.5-20250123", choices=("v2.5-20250123", "v2.0-20240919"))

    # Colab v3.1 identical tuning parameters
    p.add_argument("--head-scale-mul", type=float, default=1.00, help="Charakuru Step 4 head scale multiplier (default: 1.00)")
    p.add_argument("--neck-z-offset", type=float, default=0.00, help="Charakuru Step 4 neck Z offset in meters (default: 0.00)")
    p.add_argument("--max-tris", type=int, default=18000, help="Maximum triangle budget (default: 18000)")
    p.add_argument("--tex-size", type=int, default=2048, help="2K 4-view bake resolution (default: 2048)")
    p.add_argument("--octree", type=int, default=384, help="Hunyuan3D-2mv octree resolution (default: 384; use 320 if tight VRAM)")
    p.add_argument("--steps", type=int, default=30, help="Hunyuan3D-2mv diffusion steps (default: 30)")
    p.add_argument("--seed", type=int, default=42, help="Hunyuan3D-2mv random seed (default: 42)")
    p.add_argument("--no-bake", action="store_true", help="Skip 2K 4-view + head_mv projection bake")
    p.add_argument("--no-qa-render", action="store_true", help="Skip Cycles 7-view QA render (faster iteration)")
    p.add_argument("--no-skills", action="store_true", help="Skip cloning/running EL4CTEO/blender-skills")

    # Local tool paths & workflow controls
    p.add_argument("--hy3d-python", default="", help="Override Hunyuan3D-2 venv python.exe")
    p.add_argument("--hy3d-dir", default="", help="Override Hunyuan3D-2 repo directory")
    p.add_argument("--blender", default="blender", help="Override Blender 5.3 executable path")
    p.add_argument("--force-ai", action="store_true", help="Regenerate hero_head.glb and hero_body.glb even if cached")
    p.add_argument("--pull", action="store_true", help="Run git pull --ff-only origin main before building")
    p.add_argument("--deploy", action="store_true", help="Backup and deploy 12-Gate verified hero_final.glb -> v2/assets/models/hero.glb")
    p.add_argument("--push", action="store_true", help="Commit and push deployed v2/assets/models/hero.glb (requires --deploy)")
    p.add_argument("--open-qa", action="store_true", help="Open generated 7-view QA contact sheet when done")
    p.add_argument("--dry-run", action="store_true", help="Validate paths and print exact commands without running")
    args = p.parse_args()

    t_start = time.time()
    work_dir = Path(args.work_dir).resolve()
    mv_dir = Path(args.mv_dir).resolve()
    split_dir = work_dir / "split"
    qa_dir = work_dir / "qa_renders"
    skills_dir = work_dir / "blender-skills"
    donor_glb = Path(args.donor).resolve()
    final_glb = Path(args.output).resolve() if args.output else (work_dir / "hero_final.glb")

    head_glb = Path(args.head_glb).resolve() if args.head_glb else (work_dir / "hero_head.glb")
    body_glb = Path(args.body_glb).resolve() if args.body_glb else (work_dir / "hero_body.glb")
    single_glb = Path(args.single_input).resolve() if args.single_input else (work_dir / "hero_shape.glb")

    hy3d_py, hy3d_dir = find_hy3d_paths(args.hy3d_python, args.hy3d_dir)
    blender_bin = find_blender(args.blender)
    pipeline_mode = "single_fullbody" if args.source == "single_vrm" else "multipart_2part"

    print("=" * 72)
    print("  SIMAN Local PC 3D Hero Pipeline (v3.1 — Colab 1:1 Parity)")
    print("=" * 72)
    print(f"  Repo Root   : {ROOT}")
    print(f"  Work Dir    : {work_dir}")
    print(f"  Source Mode : {args.source} ({pipeline_mode})")
    print(f"  T-Pose 4MV  : {mv_dir}")
    print(f"  Hy3D Python : {hy3d_py}")
    print(f"  Hy3D Dir    : {hy3d_dir or '(from venv site-packages)'}")
    print(f"  Blender Bin : {blender_bin}")
    print(f"  Budget      : {args.max_tris:,} tris | {args.tex_size}px WebP | octree={args.octree}, steps={args.steps}")
    print(f"  Proportion  : head_scale_mul={args.head_scale_mul:.2f}, neck_z_offset={args.neck_z_offset:+.3f}m")
    print("=" * 72, flush=True)

    if args.pull:
        print("\n[Step 0] Syncing latest origin/main...")
        if not args.dry_run:
            run_live(["git", "pull", "--ff-only", "origin", "main"])

    # Validate required input files
    if not donor_glb.is_file():
        raise FileNotFoundError(f"Donor hero.glb not found: {donor_glb}")
    for v in ("front", "right", "back", "left"):
        vp = mv_dir / f"{v}.png"
        if not vp.is_file():
            raise FileNotFoundError(f"Missing 90-deg T-pose view: {vp}")

    if not args.dry_run:
        work_dir.mkdir(parents=True, exist_ok=True)

    # -----------------------------------------------------------------------
    # Step 1: Ensure EL4CTEO/blender-skills (4-script QA)
    # -----------------------------------------------------------------------
    skills_arg = "" if args.no_skills else ensure_blender_skills(skills_dir, dry_run=args.dry_run)

    # -----------------------------------------------------------------------
    # Step 2: 90-deg T-pose 4-view -> Dehaloed 8-view Split (head_mv + body_mv)
    # -----------------------------------------------------------------------
    print("\n[Step 2] Splitting 90-deg T-pose 4-view into dehaloed Charakuru 8-view...")
    split_cmd = [
        hy3d_py if os.path.isfile(hy3d_py) else sys.executable,
        ROOT / "scripts" / "split_mv_head_body.py",
        "--mv-dir", mv_dir,
        "--out-dir", split_dir,
        "--size", "1024",
    ]
    if args.dry_run:
        print("  [DRY-RUN]", " ".join(map(str, split_cmd)))
    else:
        run_live(split_cmd)
        make_8view_review_sheet(split_dir, work_dir / "step2_8view_review.png")

    # -----------------------------------------------------------------------
    # Step 3: 3D Mesh Generation / Load (2-part Head + Body or Single VRM)
    # -----------------------------------------------------------------------
    print(f"\n[Step 3] Preparing 3D mesh(es) via {args.source}...")
    if args.source == "hunyuan2mv":
        hy_env = build_hunyuan_env(hy3d_dir)
        for label, part_dir, out_part, max_faces in (
            ("1/2 High-Detail HEAD", split_dir / "head_mv", head_glb, 35000),
            ("2/2 90-deg T-Pose BODY", split_dir / "body_mv", body_glb, 50000),
        ):
            if (not args.force_ai) and out_part.is_file() and out_part.stat().st_size > 10_000:
                print(f"  [Cache] Reusing {out_part} ({out_part.stat().st_size // 1024}KB) — pass --force-ai to regenerate")
                continue
            print(f"  >>> [{label}] Generating via Hunyuan3D-2mv (isolated subprocess for 8GB VRAM)...")
            cmd_hy = [
                hy3d_py,
                ROOT / "scripts" / "local_hunyuan3d.py",
                "--in", part_dir / "front.png",
                "--mv-dir", part_dir,
                "--shape-glb", out_part,
                "--out", out_part,
                "--phase", "shape",
                "--seed", str(args.seed),
                "--steps", str(args.steps),
                "--octree", str(args.octree),
                "--max-faces", str(max_faces),
            ]
            if args.dry_run:
                print("  [DRY-RUN]", " ".join(map(str, cmd_hy)))
            else:
                run_live(cmd_hy, env=hy_env)

    elif args.source == "tripo_api":
        if not args.dry_run:
            if args.force_ai or not head_glb.is_file():
                print("  >>> [1/2] Generating HEAD via Tripo OpenAPI...")
                tripo_api_generate_multiview(split_dir / "head_mv", head_glb, args.tripo_api_key, args.tripo_model_version)
            if args.force_ai or not body_glb.is_file():
                print("  >>> [2/2] Generating BODY via Tripo OpenAPI...")
                tripo_api_generate_multiview(split_dir / "body_mv", body_glb, args.tripo_api_key, args.tripo_model_version)
        else:
            print(f"  [DRY-RUN] Tripo OpenAPI ({args.tripo_model_version}) -> {head_glb}, {body_glb}")

    elif args.source == "tripo_files":
        if not args.dry_run:
            if not head_glb.is_file() or not body_glb.is_file():
                raise FileNotFoundError(
                    f"Missing Tripo GLB pair: head={head_glb} (exists={head_glb.is_file()}), "
                    f"body={body_glb} (exists={body_glb.is_file()}). Pass --head-glb and --body-glb."
                )
        print(f"  [TripoFiles] HEAD={head_glb} | BODY={body_glb}")

    elif args.source == "single_vrm":
        if not args.dry_run and not single_glb.is_file():
            raise FileNotFoundError(f"Missing --single-input VRM/GLB: {single_glb}")
        print(f"  [SingleVRM] INPUT={single_glb}")

    # -----------------------------------------------------------------------
    # Step 4: Blender 5.3 v3.1 Stitch + 2K/head_mv Bake + 66-Bone Rig + 12-Gate
    # -----------------------------------------------------------------------
    print("\n[Step 4] Running Blender 5.3 v3.1 conversion, 2K+head_mv bake, 66-bone rig & QA...")
    conv_cmd = [
        blender_bin,
        "--background",
        "--factory-startup",
        "--python-exit-code", "1",
        "--python", ROOT / "scripts" / "blender" / "convert_charakuru_hero.py",
        "--",
        "--donor", donor_glb,
        "--output", final_glb,
        "--head-scale-mul", str(args.head_scale_mul),
        "--neck-z-offset", str(args.neck_z_offset),
        "--max-tris", str(args.max_tris),
        "--tex-size", str(args.tex_size),
        "--transfer-weights",
    ]
    if skills_arg:
        conv_cmd += ["--blender-skills-dir", skills_arg]
    if not args.no_qa_render:
        conv_cmd += ["--render-qa-dir", qa_dir]
    if pipeline_mode == "multipart_2part":
        conv_cmd += ["--head-input", head_glb, "--body-input", body_glb, "--split-meta", split_dir / "split_meta.json"]
    else:
        conv_cmd += ["--input", single_glb]
    if not args.no_bake:
        conv_cmd += ["--mv-dir", mv_dir]
        if pipeline_mode == "multipart_2part":
            conv_cmd += ["--head-mv-dir", split_dir / "head_mv"]

    val_cmd = [sys.executable, ROOT / "scripts" / "validate_hero_glb.py", final_glb]

    if args.dry_run:
        print("  [DRY-RUN]", " ".join(map(str, conv_cmd)))
        print("  [DRY-RUN]", " ".join(map(str, val_cmd)))
        print("\n[DRY-RUN] All paths and commands verified cleanly!")
        return

    run_blender_with_retry(conv_cmd)
    print("\n=== Running 12-Gate Runtime & Rig Contract Validation (v2.1) ===")
    run_live(val_cmd)

    # -----------------------------------------------------------------------
    # Step 5: 7-View QA Sheet + Optional Deploy / Push
    # -----------------------------------------------------------------------
    qa_sheet = None
    if not args.no_qa_render:
        qa_sheet = make_7view_qa_sheet(qa_dir, work_dir / "qa_7view_sheet.png")

    size_mb = final_glb.stat().st_size / (1024 * 1024)
    elapsed = time.time() - t_start
    print("\n" + "=" * 72)
    print(f"  DONE in {elapsed:.1f}s -> {final_glb} ({size_mb:.2f} MB, 12-Gate PASS)")
    if qa_sheet:
        print(f"  7-View QA Sheet : {qa_sheet}")
    print("=" * 72)

    if args.deploy:
        target = ROOT / "v2" / "assets" / "models" / "hero.glb"
        if target.is_file():
            bak = target.with_suffix(".glb.bak")
            shutil.copy2(target, bak)
            print(f"[Deploy] Backed up previous hero.glb -> {bak}")
        shutil.copy2(final_glb, target)
        print(f"[Deploy] Deployed {final_glb} -> {target}")
        run_live([sys.executable, ROOT / "scripts" / "validate_hero_glb.py", target])
        if args.push:
            run_live(["git", "add", "v2/assets/models/hero.glb"])
            run_live(["git", "commit", "-m", "feat(hero): deploy local PC v3.1 2-part 90-deg T-pose hero.glb (12-Gate PASS)"])
            run_live(["git", "push", "origin", "main"])

    if args.open_qa and qa_sheet and qa_sheet.is_file() and os.name == "nt":
        os.startfile(str(qa_sheet))


if __name__ == "__main__":
    main()
