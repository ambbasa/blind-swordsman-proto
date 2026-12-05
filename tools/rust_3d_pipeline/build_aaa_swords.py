#!/usr/bin/env python3
"""
심안: 묵검 — AAA 한국식 곡도(환도·장검) 8종 Forma 3D(.glb) + Jolteon 48spp 패스트레이싱 프리뷰(행별 배경 제거 + 고해상도 수묵·불꽃 합성)
"""
import os, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

SWORDS = [
    ('muk',     0.14, 0.105, (0.22,0.25,0.30), (0.06,0.22,0.18), (0.68,0.60,0.44), (48, 62, 68),   (175, 240, 220), 'ink'),
    ('seori',   0.11, 0.100, (0.58,0.88,0.98), (0.24,0.68,0.96), (0.76,0.86,0.95), (90, 200, 255), (210, 248, 255), 'frost'),
    ('hwa',     0.16, 0.135, (0.22,0.10,0.08), (0.98,0.36,0.08), (0.76,0.52,0.22), (255, 92, 28),  (255, 204, 96),  'flame'),
    ('maeng',   0.18, 0.115, (0.12,0.24,0.15), (0.14,0.82,0.38), (0.36,0.24,0.40), (62, 210, 110), (168, 255, 130), 'venom'),
    ('cheong',  0.07, 0.088, (0.18,0.82,0.72), (0.18,0.88,0.74), (0.84,0.74,0.44), (64, 235, 202), (210, 255, 242), 'wind'),
    ('gwi',     0.15, 0.120, (0.16,0.09,0.24), (0.62,0.20,0.98), (0.48,0.22,0.60), (156, 72, 255), (225, 168, 255), 'ghost'),
    ('thunder', 0.10, 0.105, (0.20,0.24,0.36), (0.98,0.84,0.28), (0.92,0.76,0.32), (255, 212, 72), (255, 250, 180), 'thunder'),
    ('breaker', 0.13, 0.175, (0.22,0.16,0.17), (0.94,0.24,0.14), (0.52,0.38,0.28), (235, 68, 44),  (255, 178, 110), 'heavy'),
]

def curved_blade_pts(curve, width, length=1.28, n=12):
    spine, edge = [], []
    for i in range(n + 1):
        u = i / n
        z = u * length
        cx = curve * (u ** 1.85)
        taper = 1.0 if u < 0.76 else max(0.05, 1.0 - ((u - 0.76) / 0.24) ** 1.35)
        w = width * (0.92 + 0.12 * math.sin(u * math.pi)) * taper
        spine.append((cx - w * 0.42, z))
        edge.append((cx + w * 0.58, z))
    tip = (curve * 1.04 + width * 0.12, length + 0.08)
    pts = spine + [tip] + list(reversed(edge))
    return ','.join(f'({x:.3f},{y:.3f})' for x, y in pts)

def make_curved_sword_forma(sid, curve, width, bc, be, gc, style):
    pts = curved_blade_pts(curve, width)
    extra = ''
    if style == 'flame':
        extra = f'ember_core = box({width*0.32:.3f}, 0.044, 0.84) | move(0.04, 0, 0.86) | mat("core", color=(1.0,0.68,0.22), emissive={be}, roughness=0.14, metallic=0.25)'
    elif style == 'frost':
        extra = f'frost_collar = cone(0.11, 0.01, 0.20, segs=4) | rot(0, 52, 0) | move(0.13, 0, 0.42) | mirror(x) | mat("fcol", color=(0.82,0.96,1.0), emissive={be}, roughness=0.12, metallic=0.35)'
    elif style == 'thunder':
        extra = f'coil1 = torus(0.12, 0.018) | move(0.02, 0, 0.54) | mat("c1", color={gc}, emissive={be}, roughness=0.18, metallic=0.92)\ncoil2 = torus(0.10, 0.016) | move(0.03, 0, 0.72) | mat("c2", color={gc}, emissive={be}, roughness=0.18, metallic=0.92)'
    elif style == 'ghost':
        extra = f'eye_orb = sphere(0.062) | move(0, -0.04, 0.40) | mat("eye", color=(0.86,0.48,1.0), emissive={be}, roughness=0.10, metallic=0.20)'

    return f"""# 심안: 묵검 — AAA 곡도 {sid} (Forma v0.4.5)
pommel_cap = cyl(0.052, 0.065, segs=12) | bevel("all", 0.012, segs=2) | align_z0(0)
  | mat("pommel", color={gc}, roughness=0.28, metallic=0.88)

hilt_core = cyl(0.034, 0.32, segs=12) | on(pommel_cap)
  | mat("hilt", color=(0.10, 0.09, 0.10), roughness=0.85, metallic=0.10)

wrap_rings = torus(0.038, 0.011) | move(0, 0, 0.09) | array(7, (0, 0, 0.040))
  | mat("wrap", color=(0.18, 0.14, 0.15), roughness=0.78, metallic=0.15)

_tsuba_cut = cyl(0.032, 0.08, segs=8) | move(0.078, 0, 0.40) | radial(4, axis="z")
tsuba = cyl(0.135, 0.032, segs=24) | bevel("all", 0.008, segs=1) | on(hilt_core) | cut(_tsuba_cut)
  | mat("tsuba", color={gc}, roughness=0.26, metallic=0.90)

habaki = box({width*0.95:.3f}, 0.056, 0.075) | bevel("all", 0.010, segs=1) | on(tsuba)
  | mat("habaki", color={gc}, roughness=0.22, metallic=0.92)

blade = extrude2d([{pts}], -0.018, 0.018) | rot(90, 0, 0) | move(0, 0, 0.44) | bevel("all", 0.006, segs=1)
  | mat("blade", color={bc}, emissive={be}, roughness=0.18, metallic=0.88)
{extra}
"""

def draw_korean_frame(im: Image.Image):
    w, h = im.size
    d = ImageDraw.Draw(im, 'RGBA')
    gold = (196, 166, 108, 185)
    gold_dim = (132, 110, 70, 125)
    d.rectangle([3, 3, w - 4, h - 4], outline=gold_dim, width=2)
    d.rectangle([8, 8, w - 9, h - 9], outline=gold, width=1)
    cs = 22
    for cx, cy, sx, sy in [(8, 8, 1, 1), (w - 9, 8, -1, 1), (8, h - 9, 1, -1), (w - 9, h - 9, -1, -1)]:
        pts = [
            (cx, cy + sy * cs), (cx + sx * 10, cy + sy * cs),
            (cx + sx * 10, cy + sy * 10), (cx + sx * cs, cy + sy * 10),
            (cx + sx * cs, cy)
        ]
        d.line(pts, fill=gold, width=2)
        x0, x1 = sorted((cx + sx * 3, cx + sx * 6))
        y0, y1 = sorted((cy + sy * 3, cy + sy * 6))
        d.rectangle([x0, y0, x1, y1], fill=gold)
    return im

def compose_aaa_icon(raw_png, out_webp, aura_rgb, spark_rgb, seed=1):
    raw = Image.open(raw_png).convert('RGB')
    arr = np.asarray(raw, dtype=np.float32) / 255.0
    # Exact per-row studio backdrop subtraction! Eliminates 100% of Jolteon's vertical studio gradient!
    edge_strips = np.concatenate([arr[:, :28, :], arr[:, -28:, :]], axis=1)
    row_bg = np.median(edge_strips, axis=1, keepdims=True)  # (H, 1, 3)
    dist_row = np.linalg.norm(arr - row_bg, axis=-1)
    fg_mask = np.clip((dist_row - 0.032) / 0.045, 0.0, 1.0)
    # Zero out outer 12px safety margin so stray edge noise never expands bbox
    fg_mask[:12, :] = 0.0
    fg_mask[-12:, :] = 0.0
    fg_mask[:, :12] = 0.0
    fg_mask[:, -12:] = 0.0

    rgba = np.dstack([np.clip(arr * 1.15, 0, 1), fg_mask])
    sword_im = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')
    bbox = sword_im.getbbox()
    if bbox:
        sword_im = sword_im.crop(bbox)
    sword_rot = sword_im.rotate(-42, resample=Image.Resampling.BICUBIC, expand=True)
    bbox2 = sword_rot.getbbox()
    if bbox2:
        sword_rot = sword_rot.crop(bbox2)

    S = 256
    target = int(S * 0.84)
    scale = min(target / max(1, sword_rot.width), target / max(1, sword_rot.height))
    nw, nh = max(1, int(sword_rot.width * scale)), max(1, int(sword_rot.height * scale))
    sword_rot = sword_rot.resize((nw, nh), Image.Resampling.LANCZOS)

    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx / (S - 1)) * 2.0 - 1.0
    ny = (yy / (S - 1)) * 2.0 - 1.0
    diag = np.abs(nx * 0.707 + ny * 0.707)
    rad = np.sqrt(nx * nx + ny * ny)
    aura_field = np.exp(-(diag ** 2) / 0.14) * np.exp(-(rad ** 2) / 0.92)
    rng = np.random.default_rng(seed * 97 + 13)
    smoke_lo = np.asarray(Image.fromarray(np.clip(rng.normal(128, 52, (24, 24)), 0, 255).astype(np.uint8)).resize((S, S), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    smoke_hi = np.asarray(Image.fromarray(np.clip(rng.normal(128, 42, (64, 64)), 0, 255).astype(np.uint8)).resize((S, S), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    wisp = np.clip((smoke_lo * 0.65 + smoke_hi * 0.35 - 0.36) * 2.1, 0.0, 1.0)

    base = np.zeros((S, S, 3), dtype=np.float32)
    base[..., 0] = 10.0 / 255.0
    base[..., 1] = 11.0 / 255.0
    base[..., 2] = 15.0 / 255.0
    ar = np.array(aura_rgb, dtype=np.float32) / 255.0
    glow = (aura_field * (0.38 + 0.62 * wisp))[..., None]
    base += ar[None, None, :] * glow * 0.85
    vig = np.clip(1.0 - np.clip((rad - 0.55) / 0.65, 0.0, 1.0) ** 1.6 * 0.72, 0.20, 1.0)[..., None]
    canvas = Image.fromarray((np.clip(base * vig, 0, 1) * 255).astype(np.uint8), 'RGB').convert('RGBA')

    # Soft elemental aura bloom tightly around the 3D sword silhouette
    px, py = (S - nw) // 2, (S - nh) // 2
    glow_layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    alpha_mask = sword_rot.split()[3]
    colored_sil = Image.new('RGBA', (nw, nh), (*aura_rgb, 175))
    glow_layer.paste(colored_sil, (px, py), alpha_mask)
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=10))
    canvas = Image.alpha_composite(canvas, glow_layer)

    canvas.paste(sword_rot, (px, py), sword_rot)

    # Soft radial glowing embers (antialiased Gaussian bloom + tiny crisp hot core, no chunky dots)
    sp_halo = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sp_core = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dh = ImageDraw.Draw(sp_halo, 'RGBA')
    dc = ImageDraw.Draw(sp_core, 'RGBA')
    for _ in range(22):
        t = rng.uniform(-0.68, 0.68)
        off = rng.normal(0.0, 0.14)
        sx = int(S * 0.5 + (t * 0.707 - off * 0.707) * S * 0.46)
        sy = int(S * 0.5 + (-t * 0.707 - off * 0.707) * S * 0.46)
        r = rng.uniform(1.2, 2.4)
        al = int(rng.uniform(110, 210))
        dh.ellipse([sx - r * 2.2, sy - r * 2.2, sx + r * 2.2, sy + r * 2.2], fill=(*aura_rgb, al))
        dc.ellipse([sx - r * 0.6, sy - r * 0.6, sx + r * 0.6, sy + r * 0.6], fill=(*spark_rgb, min(255, al + 35)))
    sp_halo = sp_halo.filter(ImageFilter.GaussianBlur(radius=2.2))
    sp_core = sp_core.filter(ImageFilter.GaussianBlur(radius=0.5))
    canvas = Image.alpha_composite(canvas, sp_halo)
    canvas = Image.alpha_composite(canvas, sp_core)

    canvas = draw_korean_frame(canvas)
    canvas.convert('RGB').save(out_webp, 'WEBP', quality=92, method=6)

os.makedirs('tools/rust_3d_pipeline/swords_aaa', exist_ok=True)
os.makedirs('/tmp/forma_previews/swords_aaa', exist_ok=True)
for idx, (sid, curve, width, bc, be, gc, aura_rgb, spark_rgb, style) in enumerate(SWORDS):
    fpath = f'tools/rust_3d_pipeline/swords_aaa/sword_{sid}.forma'
    with open(fpath, 'w', encoding='utf-8') as fp:
        fp.write(make_curved_sword_forma(sid, curve, width, bc, be, gc, style))
    glb = f'v2/assets/models/weapons/forma_sword_{sid}.glb'
    raw_png = f'/tmp/forma_previews/swords_aaa/{sid}.png'
    out_webp = f'/tmp/forma_previews/swords_aaa/sword_{sid}.webp'
    if not os.path.exists(raw_png) or sid == 'muk':
        subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', glb, fpath], check=True, stdout=subprocess.PIPE)
        subprocess.run([
            JOLTEON, 'render', glb, '--mode', 'pt', '--spp', '48', '--res', '512x512',
            '--env', 'studio_3point', '--tone', 'agx_punchy', '--denoise', 'atrous',
            '--az', '22', '--el', '12', '--fill', '0.84', '-o', raw_png
        ], check=True, stdout=subprocess.PIPE)
    compose_aaa_icon(raw_png, out_webp, aura_rgb, spark_rgb, seed=idx + 1)
    print(f'[AAA sword] {sid} -> {out_webp} ({os.path.getsize(out_webp)}B)')
