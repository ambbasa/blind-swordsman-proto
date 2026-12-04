#!/usr/bin/env python3
"""
scripts/run_hero_3d_local.py (v5.0 - Windows Local PC Runner matching Colab v3.2 1:1)

Google Colab T4 런타임 없이 개인 Windows PC (RTX 3070 8GB+ / Blender 5.3)에서
Colab v3.2 노트북(`hero_3d_pipeline.ipynb`)과 1:1 동일한 무료 Tripo Web / 로컬 GPU
3D 히어로 파이프라인을 실행합니다.

지원 소스 모드:
  - tripo_web_2part (기본, 0원 최고 화질):
      1) tpose_4mv -> split_mv_head_body.py --tripo-matte (head_4mv + body_4mv 무헤일로 매트)
      2) build/hero_local/tripo_inputs/hero_head.glb + hero_body.glb 검증 & 프리플라이트
      3) Blender 5.3 2분할 목 접합 + hybrid 캐비티/얼굴 베이킹 + 66본 리깅 + 7패널 QA
      4) validate_hero_glb.py --json 12-Gate+ 스코어카드 저장
  - tripo_web_full (0원 크레딧 절약형): full_4mv -> hero_full.glb 1파트 변환
  - hunyuan2mv (100% 오프라인 로컬 RTX 3070 GPU): Hunyuan3D-2mv shape/paint -> Blender 5.3

사용 예시:
  python scripts/run_hero_3d_local.py --prep-only
  python scripts/run_hero_3d_local.py
  python scripts/run_hero_3d_local.py --source tripo_web_full
  python scripts/run_hero_3d_local.py --source hunyuan2mv
  python scripts/run_hero_3d_local.py --deploy
"""
import argparse
import glob
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORK = ROOT / "build" / "hero_local"
DEFAULT_TPOSE_MV = ROOT / "design" / "character-concepts" / "ember-eastern-mv" / "tpose_4mv"
DEFAULT_APOSE_MV = ROOT / "design" / "character-concepts" / "ember-eastern-mv" / "apose_4mv"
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


def write_tripo_checklist(split_dir: Path, tripo_inputs_dir: Path):
    """Write Free Tripo Web Multi-View upload checklist matching Colab v3.2."""
    checklist_path = split_dir / "TRIPO_FREE_CHECKLIST.txt"
    tripo_ready = split_dir / "tripo_ready"
    content = "\n".join([
        "=== Free Tripo Web Multi-View Checklist (Colab v3.2 / Local v5.0) ===",
        "",
        "Site : https://studio.tripo3d.ai  (Image to 3D -> Multi-View, 4 slots)",
        "Slot Order (CRITICAL - do NOT swap Left/Right!):",
        "  Slot 1 : front.png",
        "  Slot 2 : left.png",
        "  Slot 3 : back.png",
        "  Slot 4 : right.png",
        "",
        "[Mode A] tripo_web_2part (Default / Best Quality):",
        f"  1) Upload matte PNGs from : {tripo_ready / 'head_4mv'}",
        f"     Download GLB and save -> {tripo_inputs_dir / 'hero_head.glb'}",
        f"  2) Upload matte PNGs from : {tripo_ready / 'body_4mv'}",
        f"     Download GLB and save -> {tripo_inputs_dir / 'hero_body.glb'}",
        "  3) Run: .\\scripts\\run_hero_3d_local.ps1",
        "",
        "[Mode B] tripo_web_full (1-Part Credit Saver):",
        f"  1) Upload matte PNGs from : {tripo_ready / 'full_4mv'}",
        f"     Download GLB and save -> {tripo_inputs_dir / 'hero_full.glb'}",
        "  2) Run: .\\scripts\\run_hero_3d_local.ps1 -Source tripo_web_full",
        "",
        "Tip: Recommended Tripo settings: Smart Mesh ON (or default), Texture ON, GLB format.",
        "",
    ])
    checklist_path.parent.mkdir(parents=True, exist_ok=True)
    checklist_path.write_text(content, encoding="utf-8")
    return checklist_path


def inspect_glb_preflight(path: Path):
    """Pure-Python glTF 2.0 header preflight summary (size, meshes, tris, images, bounds)."""
    size_kb = path.stat().st_size / 1024.0
    try:
        with open(path, "rb") as fp:
            hdr = fp.read(12)
            if len(hdr) < 12:
                print(f"  [Preflight] {path.name}: {size_kb:.1f} KB (short header)")
                return
            magic, version, _ = struct.unpack("<4sII", hdr)
            if magic != b"glTF" or version != 2:
                print(f"  [Preflight] {path.name}: {size_kb:.1f} KB (non-GLB2 container; Blender will import)")
                return
            chunk_len, chunk_type = struct.unpack("<I4s", fp.read(8))
            if chunk_type != b"JSON":
                print(f"  [Preflight] {path.name}: {size_kb:.1f} KB (missing JSON chunk)")
                return
            gltf = json.loads(fp.read(chunk_len).decode("utf-8", errors="replace"))

        accessors = gltf.get("accessors", [])
        meshes = gltf.get("meshes", [])
        images = gltf.get("images", [])
        tri_count = 0
        min_xyz = [float("inf"), float("inf"), float("inf")]
        max_xyz = [float("-inf"), float("-inf"), float("-inf")]

        for m in meshes:
            for prim in m.get("primitives", []):
                idx_acc = prim.get("indices")
                pos_acc = prim.get("attributes", {}).get("POSITION")
                if idx_acc is not None and 0 <= idx_acc < len(accessors):
                    tri_count += accessors[idx_acc].get("count", 0) // 3
                elif pos_acc is not None and 0 <= pos_acc < len(accessors):
                    tri_count += accessors[pos_acc].get("count", 0) // 3
                if pos_acc is not None and 0 <= pos_acc < len(accessors):
                    acc = accessors[pos_acc]
                    mn = acc.get("min")
                    mx = acc.get("max")
                    if mn and mx and len(mn) >= 3 and len(mx) >= 3:
                        for i in range(3):
                            min_xyz[i] = min(min_xyz[i], float(mn[i]))
                            max_xyz[i] = max(max_xyz[i], float(mx[i]))

        if min_xyz[0] < float("inf"):
            dx = max_xyz[0] - min_xyz[0]
            dy = max_xyz[1] - min_xyz[1]
            dz = max_xyz[2] - min_xyz[2]
            bounds_str = f"bounds(W={dx:.3f}, H={dy:.3f}, D={dz:.3f})"
        else:
            bounds_str = "bounds=unknown"

        print(
            f"  [Preflight] {path.name}: {size_kb:.1f} KB | meshes={len(meshes)} | "
            f"tris={tri_count:,} | images={len(images)} | {bounds_str}"
        )
    except Exception as exc:
        print(f"  [Preflight] {path.name}: {size_kb:.1f} KB (warning: preflight skipped - {exc})")


def resolve_tripo_2part_inputs(args, tripo_inputs_dir: Path, work_dir: Path):
    """Resolve head_glb and body_glb with collision-safe matching inside tripo_inputs/."""
    head_glb = Path(args.head_glb).resolve() if args.head_glb else None
    body_glb = Path(args.body_glb).resolve() if args.body_glb else None

    claimed = set()
    if head_glb and head_glb.is_file():
        claimed.add(head_glb.resolve())
    if body_glb and body_glb.is_file():
        claimed.add(body_glb.resolve())

    if head_glb is None:
        cand = tripo_inputs_dir / "hero_head.glb"
        if cand.is_file():
            head_glb = cand.resolve()
            claimed.add(head_glb)

    if body_glb is None:
        cand = tripo_inputs_dir / "hero_body.glb"
        if cand.is_file() and cand.resolve() not in claimed:
            body_glb = cand.resolve()
            claimed.add(body_glb)

    if tripo_inputs_dir.is_dir():
        glbs = sorted(p.resolve() for p in tripo_inputs_dir.glob("*.glb") if p.is_file())
        if head_glb is None:
            for g in glbs:
                if g not in claimed and "head" in g.stem.lower():
                    head_glb = g
                    claimed.add(g)
                    break
        if body_glb is None:
            for g in glbs:
                if g not in claimed and "body" in g.stem.lower():
                    body_glb = g
                    claimed.add(g)
                    break

    if args.source == "tripo_files":
        if head_glb is None and (work_dir / "hero_head.glb").is_file():
            cand = (work_dir / "hero_head.glb").resolve()
            if cand not in claimed:
                head_glb = cand
                claimed.add(cand)
        if body_glb is None and (work_dir / "hero_body.glb").is_file():
            cand = (work_dir / "hero_body.glb").resolve()
            if cand not in claimed:
                body_glb = cand
                claimed.add(cand)

    return head_glb or (tripo_inputs_dir / "hero_head.glb"), body_glb or (tripo_inputs_dir / "hero_body.glb")


def resolve_tripo_full_input(args, tripo_inputs_dir: Path):
    """Resolve single full-body .glb/.vrm input."""
    if args.single_input:
        return Path(args.single_input).resolve()

    cand = tripo_inputs_dir / "hero_full.glb"
    if cand.is_file():
        return cand.resolve()

    if tripo_inputs_dir.is_dir():
        cands = sorted(
            p.resolve()
            for p in list(tripo_inputs_dir.glob("*.glb")) + list(tripo_inputs_dir.glob("*.vrm"))
            if p.is_file()
        )
        for p in cands:
            name = p.stem.lower()
            if "full" in name or "hero" in name:
                return p
        if len(cands) == 1:
            return cands[0]

    return cand


def print_waiting_tripo_guide(mode_name: str, split_dir: Path, tripo_inputs_dir: Path, missing_paths):
    tripo_ready = split_dir / "tripo_ready"
    missing_str = ", ".join(str(p.name) for p in missing_paths)
    print("\n" + "=" * 72)
    print("  [Waiting for Free Tripo Web GLBs]")
    print("=" * 72)
    print(f"  Missing GLB(s) : {missing_str}")
    print(f"  Matte Upload   : {tripo_ready}")
    if mode_name == "tripo_web_2part":
        print(f"    - Head PNGs  : {tripo_ready / 'head_4mv'} -> {tripo_inputs_dir / 'hero_head.glb'}")
        print(f"    - Body PNGs  : {tripo_ready / 'body_4mv'} -> {tripo_inputs_dir / 'hero_body.glb'}")
    else:
        print(f"    - Full PNGs  : {tripo_ready / 'full_4mv'} -> {tripo_inputs_dir / 'hero_full.glb'}")
    print("  Tripo Web URL  : https://studio.tripo3d.ai (Image to 3D -> Multi-View)")
    print("  Slot Order     : Slot1=front.png, Slot2=left.png, Slot3=back.png, Slot4=right.png")
    print(f"  Checklist      : {split_dir / 'TRIPO_FREE_CHECKLIST.txt'}")
    print("  Next Command   :")
    if mode_name == "tripo_web_2part":
        print("    .\\scripts\\run_hero_3d_local.ps1")
    else:
        print("    .\\scripts\\run_hero_3d_local.ps1 -Source tripo_web_full")
    print("=" * 72, flush=True)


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


def run_validation_scorecard(val_cmd, report_json_path: Path):
    """Run validate_hero_glb.py --json, save scorecard JSON, print concise summary, fail if nonzero."""
    argv = [str(x) for x in val_cmd]
    print("\n>>>", subprocess.list2cmdline(argv) if os.name == "nt" else " ".join(argv), flush=True)
    proc = subprocess.run(argv, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace")

    raw_stdout = (proc.stdout or "").strip()
    raw_stderr = (proc.stderr or "").strip()
    if not raw_stdout:
        tail = "\n".join(raw_stderr.splitlines()[-10:]) if raw_stderr else "(empty stdout/stderr)"
        raise RuntimeError(f"validate_hero_glb.py failed (exit {proc.returncode}):\n{tail}")

    try:
        report = json.loads(raw_stdout)
    except json.JSONDecodeError as exc:
        tail = "\n".join(raw_stderr.splitlines()[-10:]) if raw_stderr else raw_stdout[-300:]
        raise RuntimeError(f"Invalid JSON from validate_hero_glb.py (exit {proc.returncode}): {exc}\n{tail}") from exc

    report_json_path.parent.mkdir(parents=True, exist_ok=True)
    report_json_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    s = report.get("summary", {})
    print(
        f"  [12-Gate+] PASS={s.get('pass', 0)} | WARN={s.get('warn', 0)} | "
        f"FAIL={s.get('fail', 0)} | SKIP={s.get('skip', 0)} | "
        f"tris={s.get('tris', 0):,} | size={s.get('size_mb', 0):.3f} MB"
    )
    for w in report.get("warnings", []):
        print(f"    [WARN] {w}")
    for f in report.get("failures", []):
        print(f"    [FAIL] {f}")
    print(f"  [12-Gate+] Scorecard JSON -> {report_json_path}")

    if proc.returncode != 0 or s.get("fail", 0) > 0:
        raise RuntimeError(f"12-Gate+ validation failed (exit={proc.returncode}, fails={s.get('fail', 0)})")
    return report


def main():
    p = argparse.ArgumentParser(description="Local Windows PC 1:1 runner for Colab v3.2 hero_3d_pipeline.ipynb (v5.0)")
    p.add_argument(
        "--source",
        choices=("tripo_web_2part", "tripo_web_full", "hunyuan2mv", "tripo_files", "tripo_api", "single_vrm"),
        default="tripo_web_2part",
        help="3D mesh source (default: tripo_web_2part = Free Tripo Web 2-part matte kit + Blender 5.3)",
    )
    p.add_argument(
        "--mode",
        choices=("auto", "multipart_2part", "single_fullbody"),
        default="auto",
        help="Pipeline mode (default: auto from --source)",
    )
    p.add_argument("--pose", choices=("tpose", "apose"), default="tpose", help="4-view pose source (default: tpose)")
    p.add_argument("--mv-dir", default="", help="Override 4-view RGBA directory (default: auto from --pose)")
    p.add_argument("--work-dir", default=str(DEFAULT_WORK), help="Working output directory (default: build/hero_local)")
    p.add_argument("--donor", default=str(DEFAULT_DONOR), help="Donor hero.glb (66 bones + 8 M2M anims)")
    p.add_argument("--output", default="", help="Final GLB output path (default: <work-dir>/hero_final.glb)")

    # External input overrides
    p.add_argument("--head-glb", default="", help="Pre-generated hero_head.glb (2-part mode)")
    p.add_argument("--body-glb", default="", help="Pre-generated hero_body.glb (2-part mode)")
    p.add_argument("--single-input", default="", help="Single full-body .vrm/.glb (1-part mode)")
    p.add_argument("--tripo-api-key", default=os.environ.get("TRIPO_API_KEY", ""), help="Tripo OpenAPI key (tsk_...)")
    p.add_argument("--tripo-model-version", default="v2.5-20250123", choices=("v2.5-20250123", "v2.0-20240919"))

    # Colab v3.2 / Blender 5.3 parity parameters
    p.add_argument(
        "--texture-mode",
        choices=("hybrid", "preserve_tripo", "project_4mv"),
        default="hybrid",
        help="Texture mode passed to convert_charakuru_hero.py (default: hybrid)",
    )
    p.add_argument("--bake-cavity", type=float, default=0.22, help="AO/cavity micro-shading strength (default: 0.22)")
    p.add_argument("--face-blend", type=float, default=0.35, help="Front face/blindfold blend weight (default: 0.35)")
    p.add_argument("--neck-z-ratio", type=float, default=0.785, help="Neck cut Z ratio of total height (default: 0.785)")
    p.add_argument("--webp-quality", type=int, default=88, help="WebP compression quality (default: 88)")
    p.add_argument("--rotate-z", type=float, default=0.0, help="Manual Z rotation degrees if model faces backward")
    p.add_argument("--recalc-normals", action="store_true", help="Force global face normal recalc (OFF by default)")
    p.add_argument("--strict", action="store_true", help="Treat 12-Gate+ WARN checks as FAIL")
    p.add_argument("--prep-only", action="store_true", help="Generate split + Tripo matte kit only and stop")

    # Legacy tuning / Hunyuan3D-2mv parameters
    p.add_argument("--use-ai-paint", action="store_true", help="Enable Hunyuan3D AI 3D Paint phase")
    p.add_argument("--head-scale-mul", type=float, default=1.00, help="Deprecated legacy flag (logged only)")
    p.add_argument("--neck-z-offset", type=float, default=0.00, help="Deprecated legacy flag (logged only)")
    p.add_argument("--max-tris", type=int, default=18000, help="Maximum triangle budget (default: 18000)")
    p.add_argument("--tex-size", type=int, default=2048, help="Output texture dimension (default: 2048)")
    p.add_argument("--paint-res", type=int, default=1024, help="Hunyuan3D AI Paint resolution (default: 1024)")
    p.add_argument("--octree", type=int, default=384, help="Hunyuan3D-2mv octree resolution (default: 384)")
    p.add_argument("--steps", type=int, default=30, help="Hunyuan3D-2mv diffusion steps (default: 30)")
    p.add_argument("--seed", type=int, default=42, help="Hunyuan3D-2mv random seed (default: 42)")
    p.add_argument("--use-2d-bake", action="store_true", help="Legacy alias: sets --texture-mode project_4mv")
    p.add_argument("--use-voxel-remesh", action="store_true", help="Deprecated legacy flag")
    p.add_argument("--shape-only", action="store_true", help="Skip Hunyuan3D Paint + force --texture-mode project_4mv")
    p.add_argument("--no-bake", action="store_true", help="Legacy alias: sets --texture-mode preserve_tripo")
    p.add_argument("--no-qa-render", action="store_true", help="Skip Cycles 7-view QA render (faster iteration)")
    p.add_argument("--no-skills", action="store_true", help="Skip cloning/running EL4CTEO/blender-skills")

    # Local tool paths & workflow controls
    p.add_argument("--hy3d-python", default="", help="Override Hunyuan3D-2 venv python.exe")
    p.add_argument("--hy3d-dir", default="", help="Override Hunyuan3D-2 repo directory")
    p.add_argument("--blender", default="blender", help="Override Blender 5.3 executable path")
    p.add_argument("--force-ai", action="store_true", help="Regenerate Hunyuan3D meshes even if cached")
    p.add_argument("--pull", action="store_true", help="Run git pull --ff-only origin main before building (opt-in)")
    p.add_argument("--deploy", action="store_true", help="Backup and deploy verified hero_final.glb -> v2/assets/models/hero.glb")
    p.add_argument("--push", action="store_true", help="Commit and push deployed hero.glb (requires --deploy)")
    p.add_argument("--open-qa", action="store_true", help="Open generated 7-view QA sheet (or tripo_ready folder) on Windows")
    p.add_argument("--dry-run", action="store_true", help="Validate paths and print exact commands without running")
    args = p.parse_args()

    t_start = time.time()
    work_dir = Path(args.work_dir).resolve()
    mv_dir = Path(args.mv_dir).resolve() if args.mv_dir else (DEFAULT_APOSE_MV if args.pose == "apose" else DEFAULT_TPOSE_MV)
    split_dir = work_dir / "split"
    tripo_inputs_dir = work_dir / "tripo_inputs"
    qa_dir = work_dir / "qa_renders"
    skills_dir = work_dir / "blender-skills"
    donor_glb = Path(args.donor).resolve()
    final_glb = Path(args.output).resolve() if args.output else (work_dir / "hero_final.glb")
    report_json = work_dir / "validation_report.json"

    if args.mode == "auto":
        if args.source in ("tripo_web_2part", "tripo_files"):
            pipeline_mode = "multipart_2part"
        else:
            pipeline_mode = "single_fullbody"
    else:
        pipeline_mode = args.mode
    if args.source in ("tripo_web_full", "single_vrm"):
        pipeline_mode = "single_fullbody"
    elif args.source in ("tripo_web_2part", "tripo_files"):
        pipeline_mode = "multipart_2part"

    use_ai_paint = (args.source == "hunyuan2mv") and args.use_ai_paint and (not args.shape_only)

    effective_tex_mode = args.texture_mode
    if args.use_2d_bake or args.shape_only:
        effective_tex_mode = "project_4mv"
    elif args.no_bake:
        effective_tex_mode = "preserve_tripo"
    elif args.source == "hunyuan2mv" and (not use_ai_paint) and args.texture_mode == "hybrid":
        effective_tex_mode = "project_4mv"

    hy3d_py, hy3d_dir = find_hy3d_paths(args.hy3d_python, args.hy3d_dir)
    blender_bin = find_blender(args.blender)

    print("=" * 72)
    print("  SIMAN Local PC 3D Hero Pipeline (v5.0 - Colab v3.2 1:1 Mirror)")
    print("=" * 72)
    print(f"  Repo Root    : {ROOT}")
    print(f"  Work Dir     : {work_dir}")
    print(f"  Tripo Inputs : {tripo_inputs_dir}")
    print(f"  Source Mode  : {args.source} ({pipeline_mode})")
    print(f"  Texture Mode : {effective_tex_mode} (cavity={args.bake_cavity:.2f}, face_blend={args.face_blend:.2f}, webp_q={args.webp_quality})")
    print(f"  4-View Pose  : {args.pose} -> {mv_dir}")
    print(f"  Host Python  : {sys.executable}")
    print(f"  Hy3D Python  : {hy3d_py}")
    print(f"  Blender Bin  : {blender_bin}")
    print(f"  Budget       : {args.max_tris:,} tris | {args.tex_size}px WebP | neck_z_ratio={args.neck_z_ratio:.3f} | recalc_normals={args.recalc_normals}")
    print("=" * 72, flush=True)

    if args.pull:
        print("\n[Step 0] Syncing latest origin/main...")
        if not args.dry_run:
            run_live(["git", "pull", "--ff-only", "origin", "main"])

    if not donor_glb.is_file():
        raise FileNotFoundError(f"Donor hero.glb not found: {donor_glb}")
    for v in ("front", "right", "back", "left"):
        vp = mv_dir / f"{v}.png"
        if not vp.is_file():
            raise FileNotFoundError(f"Missing 4-view input image: {vp}")

    if not args.dry_run:
        work_dir.mkdir(parents=True, exist_ok=True)
        tripo_inputs_dir.mkdir(parents=True, exist_ok=True)

    # -----------------------------------------------------------------------
    # Step 1: Ensure EL4CTEO/blender-skills (4-hook QA)
    # -----------------------------------------------------------------------
    skills_arg = "" if args.no_skills else ensure_blender_skills(skills_dir, dry_run=args.dry_run)

    # -----------------------------------------------------------------------
    # Step 2: 4-view -> Charakuru 8-view + Tripo Matte Kit (--tripo-matte)
    # -----------------------------------------------------------------------
    need_split = (
        pipeline_mode == "multipart_2part"
        or args.source in ("tripo_web_2part", "tripo_web_full")
        or args.prep_only
    )
    if need_split:
        print("\n[Step 2] Splitting 4-view into Charakuru 8-view + Tripo matte kit (--tripo-matte)...")
        split_py = hy3d_py if os.path.isfile(hy3d_py) else sys.executable
        split_cmd = [
            split_py,
            ROOT / "scripts" / "split_mv_head_body.py",
            "--mv-dir", mv_dir,
            "--out-dir", split_dir,
            "--size", "1024",
            "--tripo-matte",
        ]
        if args.dry_run:
            print("  [DRY-RUN]", " ".join(map(str, split_cmd)))
        else:
            run_live(split_cmd)
            make_8view_review_sheet(split_dir, work_dir / "step2_8view_review.png")
            checklist_path = write_tripo_checklist(split_dir, tripo_inputs_dir)
            print(f"[Step 2] Tripo Matte Kit -> {split_dir / 'tripo_ready'}")
            print(f"[Step 2] Checklist       -> {checklist_path}")
    else:
        print(f"\n[Step 2] Using 4-view directly: {mv_dir}")

    if args.prep_only:
        print("\n[PrepOnly] Matte kit ready. Upload images from split/tripo_ready/ to https://studio.tripo3d.ai")
        print(f"           and save downloaded GLBs into: {tripo_inputs_dir}")
        if (not args.dry_run) and args.open_qa and os.name == "nt":
            ready_dir = split_dir / "tripo_ready"
            if ready_dir.is_dir():
                os.startfile(str(ready_dir))
        return

    # -----------------------------------------------------------------------
    # Step 3: Resolve / Generate 3D Mesh Inputs
    # -----------------------------------------------------------------------
    print(f"\n[Step 3] Resolving 3D mesh input(s) via --source {args.source} ({pipeline_mode})...")
    head_glb = tripo_inputs_dir / "hero_head.glb"
    body_glb = tripo_inputs_dir / "hero_body.glb"
    single_glb = tripo_inputs_dir / "hero_full.glb"

    if args.source in ("tripo_web_2part", "tripo_files"):
        head_glb, body_glb = resolve_tripo_2part_inputs(args, tripo_inputs_dir, work_dir)
        missing = [p for p in (head_glb, body_glb) if not p.is_file()]
        if missing:
            if args.dry_run:
                print(f"  [DRY-RUN] 2-part input targets: head={head_glb}, body={body_glb}")
            elif args.source == "tripo_web_2part":
                print_waiting_tripo_guide("tripo_web_2part", split_dir, tripo_inputs_dir, missing)
                if args.open_qa and os.name == "nt":
                    ready_dir = split_dir / "tripo_ready"
                    if ready_dir.is_dir():
                        os.startfile(str(ready_dir))
                return
            else:
                raise FileNotFoundError(
                    f"Missing Tripo GLB pair: head={head_glb} (exists={head_glb.is_file()}), "
                    f"body={body_glb} (exists={body_glb.is_file()})."
                )
        else:
            print(f"  [Tripo 2-Part] HEAD={head_glb}")
            print(f"  [Tripo 2-Part] BODY={body_glb}")
            inspect_glb_preflight(head_glb)
            inspect_glb_preflight(body_glb)

    elif args.source in ("tripo_web_full", "single_vrm"):
        single_glb = resolve_tripo_full_input(args, tripo_inputs_dir)
        if not single_glb.is_file():
            if args.dry_run:
                print(f"  [DRY-RUN] 1-part input target: single={single_glb}")
            elif args.source == "tripo_web_full":
                print_waiting_tripo_guide("tripo_web_full", split_dir, tripo_inputs_dir, [single_glb])
                if args.open_qa and os.name == "nt":
                    ready_dir = split_dir / "tripo_ready"
                    if ready_dir.is_dir():
                        os.startfile(str(ready_dir))
                return
            else:
                raise FileNotFoundError(f"Missing --single-input VRM/GLB: {single_glb}")
        else:
            print(f"  [Tripo 1-Part] INPUT={single_glb}")
            inspect_glb_preflight(single_glb)

    elif args.source == "hunyuan2mv":
        hy_env = build_hunyuan_env(hy3d_dir)
        head_glb = Path(args.head_glb).resolve() if args.head_glb else work_dir / ("hero_head_painted.glb" if use_ai_paint else "hero_head.glb")
        body_glb = Path(args.body_glb).resolve() if args.body_glb else work_dir / ("hero_body_painted.glb" if use_ai_paint else "hero_body.glb")
        single_glb = Path(args.single_input).resolve() if args.single_input else work_dir / ("hero_painted.glb" if use_ai_paint else "hero_shape.glb")
        hy_jobs = (
            [("1/1 Seamless T-Pose FULL-BODY", mv_dir, work_dir / "hero_shape.glb", single_glb, 65000)]
            if pipeline_mode == "single_fullbody"
            else [
                ("1/2 High-Detail HEAD", split_dir / "head_mv", work_dir / "hero_head.glb", head_glb, 35000),
                ("2/2 T-Pose BODY", split_dir / "body_mv", work_dir / "hero_body.glb", body_glb, 50000),
            ]
        )
        for label, part_dir, legacy_shape, out_part, max_faces in hy_jobs:
            if (not args.force_ai) and out_part.is_file() and out_part.stat().st_size > 10_000:
                print(f"  [Cache] Reusing {out_part} ({out_part.stat().st_size // 1024}KB) - pass --force-ai to regenerate")
                inspect_glb_preflight(out_part)
                continue

            if use_ai_paint:
                shape_file = legacy_shape
                has_cached_shape = (not args.force_ai) and shape_file.is_file() and shape_file.stat().st_size > 10_000
                phase = "paint" if has_cached_shape else "all"
                print(f"  >>> [{label}] Hunyuan3D-2mv ({phase}, {args.paint_res}px, 8GB VRAM subprocess)...")
                cmd_hy = [
                    hy3d_py,
                    ROOT / "scripts" / "local_hunyuan3d.py",
                    "--in", part_dir / "front.png",
                    "--mv-dir", part_dir,
                    "--shape-glb", shape_file,
                    "--out", out_part,
                    "--phase", phase,
                    "--seed", str(args.seed),
                    "--steps", str(args.steps),
                    "--octree", str(args.octree),
                    "--max-faces", str(max_faces),
                    "--tex-res", str(args.paint_res),
                    "--skip-delight",
                ]
            else:
                print(f"  >>> [{label}] Hunyuan3D-2mv Shape ({args.octree}, 8GB VRAM subprocess)...")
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
                if out_part.is_file():
                    inspect_glb_preflight(out_part)

    elif args.source == "tripo_api":
        head_glb = Path(args.head_glb).resolve() if args.head_glb else tripo_inputs_dir / "hero_head.glb"
        body_glb = Path(args.body_glb).resolve() if args.body_glb else tripo_inputs_dir / "hero_body.glb"
        single_glb = Path(args.single_input).resolve() if args.single_input else tripo_inputs_dir / "hero_full.glb"
        if not args.dry_run:
            if pipeline_mode == "single_fullbody":
                if args.force_ai or not single_glb.is_file():
                    tripo_api_generate_multiview(mv_dir, single_glb, args.tripo_api_key, args.tripo_model_version)
                inspect_glb_preflight(single_glb)
            else:
                if args.force_ai or not head_glb.is_file():
                    tripo_api_generate_multiview(split_dir / "head_mv", head_glb, args.tripo_api_key, args.tripo_model_version)
                if args.force_ai or not body_glb.is_file():
                    tripo_api_generate_multiview(split_dir / "body_mv", body_glb, args.tripo_api_key, args.tripo_model_version)
                inspect_glb_preflight(head_glb)
                inspect_glb_preflight(body_glb)
        else:
            print(f"  [DRY-RUN] Tripo OpenAPI ({args.tripo_model_version}, mode={pipeline_mode})")

    # -----------------------------------------------------------------------
    # Step 4: Blender 5.3 Conversion + Cavity/Face Hybrid Texture + 66-Bone Rig + QA
    # -----------------------------------------------------------------------
    print("\n[Step 4] Running Blender 5.3 conversion, 66-bone rig & 7-panel QA...")
    conv_cmd = [
        blender_bin,
        "--background",
        "--factory-startup",
        "--python-exit-code", "1",
        "--python", ROOT / "scripts" / "blender" / "convert_charakuru_hero.py",
        "--",
        "--donor", donor_glb,
        "--output", final_glb,
        "--mv-dir", mv_dir,
        "--texture-mode", effective_tex_mode,
        "--bake-cavity", f"{args.bake_cavity:.3f}",
        "--face-blend", f"{args.face_blend:.3f}",
        "--neck-z-ratio", f"{args.neck_z_ratio:.3f}",
        "--max-tris", str(args.max_tris),
        "--tex-size", str(args.tex_size),
        "--webp-quality", str(args.webp_quality),
        "--rotate-z", f"{args.rotate_z:.2f}",
        "--transfer-weights",
    ]
    if args.recalc_normals:
        conv_cmd += ["--recalc-normals"]
    if skills_arg:
        conv_cmd += ["--blender-skills-dir", skills_arg]
    if not args.no_qa_render:
        conv_cmd += ["--render-qa-dir", qa_dir]
    if pipeline_mode == "multipart_2part":
        conv_cmd += [
            "--head-input", head_glb,
            "--body-input", body_glb,
            "--split-meta", split_dir / "split_meta.json",
            "--head-mv-dir", split_dir / "head_mv",
        ]
    else:
        conv_cmd += ["--input", single_glb]

    val_cmd = [
        sys.executable,
        ROOT / "scripts" / "validate_hero_glb.py",
        final_glb,
        "--max-tris", "24000",
        "--max-mb", "2.5",
        "--json",
    ]
    if args.strict:
        val_cmd.append("--strict")

    if args.dry_run:
        print("  [DRY-RUN]", " ".join(map(str, conv_cmd)))
        print("  [DRY-RUN]", " ".join(map(str, val_cmd)))
        print("\n[DRY-RUN] All paths and commands verified cleanly!")
        return

    run_blender_with_retry(conv_cmd)

    # -----------------------------------------------------------------------
    # Step 5: 12-Gate+ JSON Scorecard + 7-Panel QA Sheet + Optional Deploy
    # -----------------------------------------------------------------------
    print("\n=== Running 12-Gate+ Runtime & Rig Contract Validation (v3.0 JSON) ===")
    run_validation_scorecard(val_cmd, report_json)

    qa_sheet = None
    if not args.no_qa_render:
        blender_sheet = qa_dir / "qa_7panel_sheet.png"
        target_sheet = work_dir / "qa_7panel_sheet.png"
        if blender_sheet.is_file():
            shutil.copy2(blender_sheet, target_sheet)
            qa_sheet = target_sheet
            print(f"[Step 5] Copied Blender 7-panel QA sheet -> {qa_sheet}")
        else:
            qa_sheet = make_7view_qa_sheet(qa_dir, target_sheet)

    size_mb = final_glb.stat().st_size / (1024 * 1024)
    elapsed = time.time() - t_start
    print("\n" + "=" * 72)
    print(f"  DONE in {elapsed:.1f}s -> {final_glb} ({size_mb:.2f} MB, 12-Gate+ PASS)")
    if qa_sheet:
        print(f"  7-View QA Sheet : {qa_sheet}")
    print(f"  Scorecard JSON  : {report_json}")
    print("=" * 72)

    if args.deploy:
        target = ROOT / "v2" / "assets" / "models" / "hero.glb"
        if target.is_file():
            bak_dir = work_dir / "backups"
            bak_dir.mkdir(parents=True, exist_ok=True)
            bak = bak_dir / "hero_prev.glb"
            shutil.copy2(target, bak)
            print(f"[Deploy] Backed up previous hero.glb -> {bak}")
        shutil.copy2(final_glb, target)
        print(f"[Deploy] Deployed {final_glb} -> {target}")
        run_validation_scorecard(
            [sys.executable, ROOT / "scripts" / "validate_hero_glb.py", target, "--max-tris", "24000", "--max-mb", "2.5", "--json"],
            work_dir / "validation_deployed.json",
        )
        if args.push:
            run_live(["git", "add", "v2/assets/models/hero.glb"])
            run_live(["git", "commit", "-m", "feat(hero): deploy local PC v5.0 hero.glb (12-Gate+ PASS)"])
            run_live(["git", "push", "origin", "main"])

    if args.open_qa and qa_sheet and qa_sheet.is_file() and os.name == "nt":
        os.startfile(str(qa_sheet))


if __name__ == "__main__":
    main()
