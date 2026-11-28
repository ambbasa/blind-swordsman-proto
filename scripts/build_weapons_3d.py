"""Batch-build all 10 high-detail sculpted & hand-painted 3D weapon GLBs from
`design/weapon-concepts/<key>.png` via local Hunyuan3D-2mini + Paint + Blender finalize + WebP optimize.
"""
import argparse
import os
import subprocess
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CONCEPT_DIR = ROOT / "design" / "weapon-concepts"
BUILD_RAW = ROOT / "build" / "weapons" / "raw"
BUILD_PREV = ROOT / "build" / "weapons" / "previews"
OUT_DIR = ROOT / "v2" / "assets" / "models" / "weapons"
HY3D_PY = Path(r"C:\Users\cheon\.gemini\tools\Hunyuan3D-2\.venv\Scripts\python.exe")

# key: (target_length, grip_ratio, target_tris, rot_z_deg, proj_blend)
# rot_z = -90 deg for side-profile blades (cutting edge -> Blender -Y -> glTF +Z)
# rot_z = 0 deg for front-view props (front painted face -> Blender -Y -> glTF +Z)
WEAPONS = {
    "hero_jade_dao":   (1.68, 0.14, 3200, -90.0, 0.96),
    "dokkaebi_kanabo": (2.05, 0.16, 3600,   0.0, 0.94),
    "jeoseung_scythe": (2.35, 0.34, 3400, -90.0, 0.96),
    "imugi_trident":   (2.15, 0.34, 3400,   0.0, 0.96),
    "baekgol_glaive":  (2.10, 0.36, 3000, -90.0, 0.96),
    "susal_spear":     (2.10, 0.36, 3000,   0.0, 0.96),
    "cheonyeo_flame":  (0.46, 0.10, 2000,   0.0, 0.95),
    "mudang_fan":      (0.68, 0.08, 2400,   0.0, 0.96),
    "mudang_bell":     (0.42, 0.84, 2600,   0.0, 0.94),
    "gwibul_talisman": (0.44, 0.78, 1400,   0.0, 0.98),
}


def find_blender():
    for cand in (
        r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 5.0\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.3\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
    ):
        if os.path.isfile(cand):
            return cand
    return "blender"


def run_cmd(cmd):
    cmd = list(map(str, cmd))
    print(">>", subprocess.list2cmdline(cmd), flush=True)
    rc = subprocess.run(cmd, check=False).returncode
    if rc != 0:
        raise RuntimeError(f"Command failed (rc={rc}): {cmd[0]}")


def build_one(key, args, blender):
    length, grip, tris, rot_z, proj = WEAPONS[key]
    concept = CONCEPT_DIR / f"{key}.png"
    raw_glb = BUILD_RAW / f"{key}.glb"
    out_glb = OUT_DIR / f"{key}.glb"
    prev_png = BUILD_PREV / f"{key}.png"

    if not args.skip_hy3d and (args.force or not raw_glb.is_file()):
        BUILD_RAW.mkdir(parents=True, exist_ok=True)
        run_cmd([
            HY3D_PY, ROOT / "scripts" / "local_hunyuan3d.py",
            "--in", concept,
            "--out", raw_glb,
            "--phase", "all",
            "--steps", str(args.steps),
            "--octree", str(args.octree),
            "--tex-res", "1024",
            "--skip-delight",
        ])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    BUILD_PREV.mkdir(parents=True, exist_ok=True)
    run_cmd([
        blender, "--background", "--factory-startup", "--python-exit-code", "1",
        "--python", ROOT / "scripts" / "blender" / "finalize_weapon_glb.py",
        "--",
        "--in", raw_glb,
        "--concept", concept,
        "--out", out_glb,
        "--key", key,
        "--length", str(length),
        "--grip", str(grip),
        "--tris", str(tris),
        "--rot-z", str(rot_z),
        "--proj-blend", str(proj),
        "--preview", prev_png,
    ])

    # Compress embedded PNG texture -> WebP via optimize_glb_mobile.py
    run_cmd([
        HY3D_PY, "-c",
        f"import sys; sys.path.insert(0, r'{ROOT / 'scripts' / 'blender'}'); "
        f"from optimize_glb_mobile import optimize_glb; optimize_glb(r'{out_glb}')"
    ])


def stitch_previews():
    thumbs = []
    for key in WEAPONS:
        p = BUILD_PREV / f"{key}.png"
        if p.is_file():
            thumbs.append((key, Image.open(p).convert("RGB")))
    if not thumbs:
        return
    tw, th = 320, 320
    sheet = Image.new("RGB", (tw * 5, th * 2), (24, 24, 28))
    for i, (_, im) in enumerate(thumbs):
        r, c = divmod(i, 5)
        sheet.paste(im.resize((tw, th), Image.Resampling.LANCZOS), (c * tw, r * th))
    out = Path(r"C:\Users\cheon\.gemini\antigravity\brain\e1e99e35-5426-4749-bf87-6622e7e9b164\scratch\weapons_3d_previews_10.jpg")
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=92)
    print(f"[SHEET] Saved 3D weapon preview sheet -> {out}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--only", choices=list(WEAPONS.keys()), default="")
    p.add_argument("--steps", type=int, default=25)
    p.add_argument("--octree", type=int, default=320)
    p.add_argument("--skip-hy3d", action="store_true")
    p.add_argument("--force", action="store_true")
    args = p.parse_args()

    blender = find_blender()
    keys = [args.only] if args.only else list(WEAPONS.keys())
    for k in keys:
        print(f"\n================ BUILD WEAPON: {k} ================", flush=True)
        build_one(k, args, blender)
    stitch_previews()


if __name__ == "__main__":
    main()
