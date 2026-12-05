#!/usr/bin/env python3
"""
심안: 묵검 — 주기적(Seamless) 보로노이 다각형 자연석 바닥 3D(Forma) -> Jolteon 64spp 물리 AO + 노멀맵 베이킹
"""
import os, subprocess, math
import numpy as np
from PIL import Image, ImageFilter

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

def clip_poly_halfplane(poly, px, py, nx, ny):
    if not poly:
        return []
    out = []
    n = len(poly)
    for i in range(n):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % n]
        da = (ax - px) * nx + (ay - py) * ny
        db = (bx - px) * nx + (by - py) * ny
        if da <= 0:
            out.append((ax, ay))
        if (da <= 0) != (db <= 0):
            t = da / (da - db + 1e-12)
            out.append((ax + (bx - ax) * t, ay + (by - ay) * t))
    return out

def build_voronoi_forma(out_forma):
    rng = np.random.default_rng(777)
    seeds = []
    for gy in range(5):
        for gx in range(5):
            sx = -2.0 + gx + rng.uniform(-0.34, 0.34)
            sy = -2.0 + gy + rng.uniform(-0.34, 0.34)
            seeds.append((sx, sy))
    all_pts = []
    for dy in (-5.0, 0.0, 5.0):
        for dx in (-5.0, 0.0, 5.0):
            for sx, sy in seeds:
                all_pts.append((sx + dx, sy + dy))

    lines = [
        '# 심안: 묵검 — 주기적 보로노이 자연 화강암 석판 바닥 (Forma v0.4.5)',
        'mortar = box(5.4, 5.4, 0.06) | align_z0(0) | mat("mortar", color=(0.055, 0.050, 0.050), roughness=0.96, metallic=0.02)',
    ]
    idx = 0
    for sx, sy in all_pts:
        if abs(sx) > 2.8 or abs(sy) > 2.8:
            continue
        poly = [(-3.5, -3.5), (3.5, -3.5), (3.5, 3.5), (-3.5, 3.5)]
        for ox, oy in all_pts:
            if abs(ox - sx) < 1e-6 and abs(oy - sy) < 1e-6:
                continue
            dx, dy = ox - sx, oy - sy
            if dx * dx + dy * dy > 6.5:
                continue
            L = math.hypot(dx, dy)
            nx, ny = dx / L, dy / L
            mx = (sx + ox) * 0.5 - nx * 0.026
            my = (sy + oy) * 0.5 - ny * 0.026
            poly = clip_poly_halfplane(poly, mx, my, nx, ny)
            if len(poly) < 3:
                break
        if len(poly) < 3:
            continue
        clean = []
        for vx, vy in poly:
            if not clean or math.hypot(vx - clean[-1][0], vy - clean[-1][1]) > 0.015:
                clean.append((vx, vy))
        if len(clean) >= 2 and math.hypot(clean[0][0] - clean[-1][0], clean[0][1] - clean[-1][1]) <= 0.015:
            clean.pop()
        if len(clean) < 3:
            continue
        pts_str = ','.join(f'({x:.3f},{y:.3f})' for x, y in clean)
        h = 0.108 + rng.uniform(-0.015, 0.020)
        tone = rng.uniform(0.18, 0.28)
        warm = rng.uniform(-0.016, 0.022)
        r_c = round(tone + warm, 3)
        g_c = round(tone + warm * 0.5, 3)
        b_c = round(tone - warm * 0.4, 3)
        lines.append(
            f's{idx} = extrude2d([{pts_str}], 0.05, {h:.3f}) | bevel("top_rim", 0.024, segs=1) '
            f'| mat("st{idx}", color=({r_c},{g_c},{b_c}), roughness={rng.uniform(0.82, 0.92):.2f}, metallic=0.04)'
        )
        idx += 1
    with open(out_forma, 'w', encoding='utf-8') as fp:
        fp.write('\n'.join(lines) + '\n')
    print(f'Generated Voronoi flagstone .forma with {idx} organic stones')

def build_normal_map(albedo_arr, strength=2.8):
    lum = 0.2126 * albedo_arr[..., 0] + 0.7152 * albedo_arr[..., 1] + 0.0722 * albedo_arr[..., 2]
    im_l = Image.fromarray((np.clip(lum, 0, 1) * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(radius=1.0))
    h = np.asarray(im_l, dtype=np.float32) / 255.0
    gx = (
        np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)
        + 0.5 * (np.roll(np.roll(h, -1, axis=1), -1, axis=0) - np.roll(np.roll(h, 1, axis=1), -1, axis=0))
        + 0.5 * (np.roll(np.roll(h, -1, axis=1), 1, axis=0) - np.roll(np.roll(h, 1, axis=1), 1, axis=0))
    ) * strength
    gy = (
        np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)
        + 0.5 * (np.roll(np.roll(h, -1, axis=0), -1, axis=1) - np.roll(np.roll(h, 1, axis=0), -1, axis=1))
        + 0.5 * (np.roll(np.roll(h, -1, axis=0), 1, axis=1) - np.roll(np.roll(h, 1, axis=0), 1, axis=1))
    ) * strength
    nx = -gx
    ny = -gy
    nz = np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    n_rgb = np.stack([(nx / norm) * 0.5 + 0.5, (ny / norm) * 0.5 + 0.5, (nz / norm) * 0.5 + 0.5], axis=-1)
    return Image.fromarray((np.clip(n_rgb, 0, 1) * 255).astype(np.uint8), 'RGB')

os.makedirs('/tmp/forma_previews', exist_ok=True)
if not os.path.exists('/tmp/forma_previews/stone_voronoi_pt.png'):
    build_voronoi_forma('tools/rust_3d_pipeline/stone_voronoi.forma')
    subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', '/tmp/forma_previews/stone_voronoi.glb', 'tools/rust_3d_pipeline/stone_voronoi.forma'], check=True)
    subprocess.run([
        JOLTEON, 'render', '/tmp/forma_previews/stone_voronoi.glb',
        '--mode', 'pt', '--spp', '64', '--res', '768x768',
        '--env', 'studio_soft', '--tone', 'agx', '--denoise', 'atrous',
        '--az', '0', '--el', '89.5', '--fill', '0.98',
        '-o', '/tmp/forma_previews/stone_voronoi_pt.png'
    ], check=True)

im = Image.open('/tmp/forma_previews/stone_voronoi_pt.png').convert('RGB')
w, h = im.size
# Shift vertical crop up 3.5% (y: 0.25..0.67, x: 0.29..0.71) to sit 100% inside the interlocking Voronoi stone field
x0, x1 = int(w * 0.29), int(w * 0.71)
y0, y1 = int(h * 0.25), int(h * 0.67)
tile = im.crop((x0, y0, x1, y1)).resize((512, 512), Image.Resampling.LANCZOS)
arr = np.asarray(tile, dtype=np.float32) / 255.0

rng = np.random.default_rng(411)
fine = rng.normal(0.0, 0.024, (512, 512, 1)).astype(np.float32)
mid = np.asarray(Image.fromarray(np.clip((rng.normal(0.5, 0.16, (128, 128)) * 255), 0, 255).astype(np.uint8)).resize((512, 512), Image.Resampling.BICUBIC), dtype=np.float32)[..., None] / 255.0 - 0.5
coarse = np.asarray(Image.fromarray(np.clip((rng.normal(0.5, 0.15, (48, 48)) * 255), 0, 255).astype(np.uint8)).resize((512, 512), Image.Resampling.BICUBIC), dtype=np.float32)[..., None] / 255.0 - 0.5
arr = np.clip(arr + fine + mid * 0.08 + coarse * 0.14, 0.0, 1.0)
arr = np.clip((arr - 0.5) * 1.14 + 0.5, 0.0, 1.0)

Image.fromarray((arr * 255).astype(np.uint8), 'RGB').save('/tmp/forma_previews/stone_voronoi_final.webp', 'WEBP', quality=92, method=6)
build_normal_map(arr, strength=2.8).save('/tmp/forma_previews/stone_voronoi_n.webp', 'WEBP', quality=92, method=6)
print('Saved cropped 100% stone Voronoi floor & normal map')
