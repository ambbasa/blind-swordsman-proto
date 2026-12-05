#!/usr/bin/env python3
"""
심안: 묵검 — 영웅 검 8종 Forma v0.4.5 3D GLB + Jolteon 패스트레이싱 수묵 아이콘 일괄 생성기
"""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sumie_render import render_one

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
OUT_GLB_DIR = 'v2/assets/models/weapons'
OUT_ICON_DIR = 'v2/assets/icons'
SRC_DIR = 'tools/rust_3d_pipeline/swords'
os.makedirs(OUT_GLB_DIR, exist_ok=True)
os.makedirs(OUT_ICON_DIR, exist_ok=True)
os.makedirs(SRC_DIR, exist_ok=True)

SWORDS = [
    # id, blade_w, blade_len, blade_col, blade_em, guard_col, guard_em, accent_col, style
    ('muk',     0.11, 1.38, (0.14,0.16,0.20), (0.04,0.18,0.16), (0.78,0.62,0.28), (0.20,0.14,0.04), (0.22,0.92,0.74), 'classic'),
    ('seori',   0.10, 1.42, (0.58,0.88,0.98), (0.28,0.72,0.96), (0.78,0.86,0.94), (0.18,0.34,0.48), (0.82,0.96,1.00), 'frost'),
    ('hwa',     0.15, 1.36, (0.24,0.10,0.08), (0.96,0.34,0.10), (0.88,0.64,0.22), (0.45,0.22,0.04), (1.00,0.52,0.14), 'flame'),
    ('maeng',   0.12, 1.34, (0.12,0.22,0.16), (0.16,0.78,0.42), (0.24,0.20,0.26), (0.26,0.10,0.42), (0.52,0.96,0.38), 'venom'),
    ('cheong',  0.085,1.48, (0.20,0.82,0.72), (0.20,0.88,0.76), (0.86,0.78,0.46), (0.24,0.22,0.08), (0.64,1.00,0.90), 'wind'),
    ('gwi',     0.13, 1.40, (0.14,0.08,0.20), (0.62,0.22,0.96), (0.36,0.14,0.46), (0.52,0.18,0.84), (0.84,0.46,1.00), 'ghost'),
    ('thunder', 0.11, 1.44, (0.20,0.24,0.36), (0.98,0.82,0.26), (0.94,0.78,0.32), (0.55,0.42,0.08), (1.00,0.94,0.52), 'thunder'),
    ('breaker', 0.19, 1.32, (0.22,0.18,0.18), (0.92,0.24,0.14), (0.42,0.32,0.26), (0.36,0.12,0.06), (1.00,0.42,0.24), 'heavy'),
]

for sid, bw, bl, bc, be, gc, ge, ac, style in SWORDS:
    extra = ''
    if style == 'frost':
        extra = f"""
ice_wings = cone(0.08, 0.01, 0.24, segs=4) | rot(0, 58, 0) | move(0.14, 0, 0.42) | mirror(x)
  | mat("frost_wings", color={ac}, emissive={be}, roughness=0.14, metallic=0.30)
"""
    elif style == 'flame':
        extra = f"""
flame_teeth = cone(0.055, 0.008, 0.18, segs=4) | rot(0, 72, 0) | move({bw*0.52:.3f}, 0, 0.68) | array(4, (0, 0, 0.24))
  | mat("flame_teeth", color={ac}, emissive={be}, roughness=0.18, metallic=0.40)
"""
    elif style == 'wind':
        extra = f"""
wind_guard = box(0.38, 0.045, 0.065) | bevel("all", 0.012, segs=1) | move(0, 0, 0.40)
  | mat("wind_guard", color={gc}, emissive={ge}, roughness=0.22, metallic=0.88)
"""
    elif style == 'ghost':
        extra = f"""
soul_eye = sphere(0.068) | scale(1.0, 0.72, 1.25) | move(0, 0, 0.41)
  | mat("soul_eye", color={ac}, emissive={be}, roughness=0.12, metallic=0.20)
"""
    elif style == 'thunder':
        extra = f"""
coil_ring = torus(0.13, 0.020) | move(0, 0, 0.56) | array(2, (0, 0, 0.22))
  | mat("thunder_coils", color={gc}, emissive={ge}, roughness=0.20, metallic=0.92)
"""
    elif style == 'heavy':
        extra = f"""
heavy_ribs = box({bw*1.12:.3f}, 0.075, 0.08) | bevel("all", 0.012, segs=1) | move(0, 0, 0.66) | array(3, (0, 0, 0.30))
  | mat("heavy_ribs", color={gc}, emissive={ge}, roughness=0.40, metallic=0.82)
"""
    elif style == 'venom':
        extra = f"""
venom_gems = sphere(0.038) | move(0, -0.026, 0.66) | array(3, (0, 0, 0.26)) | mirror(y)
  | mat("venom_gems", color={ac}, emissive={be}, roughness=0.14, metallic=0.25)
"""

    code = f"""# 심안: 묵검 — {sid} 검 (Forma v0.4.5)
pommel = sphere(0.052) | scale(1.0, 0.88, 1.15) | align_z0(0)
  | mat("pommel", color={gc}, emissive={ge}, roughness=0.26, metallic=0.88)

grip = cyl(0.032, 0.30, segs=8) | on(pommel)
  | mat("grip", color=(0.12, 0.10, 0.12), roughness=0.82, metallic=0.12)

guard = box(0.28, 0.075, 0.055) | bevel("all", 0.014, segs=2) | on(grip)
  | mat("guard", color={gc}, emissive={ge}, roughness=0.25, metallic=0.86)

blade_body = box({bw:.3f}, 0.036, {bl*0.78:.3f}) | bevel("vertical", 0.014, segs=1) | on(guard)
  | mat("blade_body", color={bc}, emissive={be}, roughness=0.20, metallic=0.78)

blade_tip = cone({bw*0.52:.3f}, 0.006, {bl*0.24:.3f}, segs=4) | rot(0, 0, 45) | scale(1.15, 0.42, 1.0) | on(blade_body)
  | mat("blade_tip", color={ac}, emissive={be}, roughness=0.16, metallic=0.82)

fuller_core = box({bw*0.28:.3f}, 0.042, {bl*0.64:.3f}) | bevel("all", 0.005, segs=1) | move(0, 0, {0.42 + bl*0.36:.3f})
  | mat("fuller_core", color={ac}, emissive={be}, roughness=0.14, metallic=0.35)
{extra}
"""
    fpath = os.path.join(SRC_DIR, f'sword_{sid}.forma')
    with open(fpath, 'w', encoding='utf-8') as fp:
        fp.write(code)
    glb_out = os.path.join(OUT_GLB_DIR, f'forma_sword_{sid}.glb')
    subprocess.run([FORMA, 'eval', '--scene', '--strict', '--out', glb_out, fpath], check=True, stdout=subprocess.PIPE)
    webp_out = os.path.join(OUT_ICON_DIR, f'sword_{sid}.webp')
    render_one(glb_out, webp_out, spp=40, size=256, az=38.0, el=18.0)

print('All 8 Forma swords built & Jolteon+Sumi-e icons rendered!')
