#!/usr/bin/env python3
"""
심안: 묵검 v414 — 1000% 시네마틱 수묵·물리 VFX 플립북 4종 (Forma 3D 파편 + Jolteon 패스트레이싱 + 난류 연기·갈필 비산·백열 섬광 합성)
- vfx_impact_flipbook.webp        (보스 강타·화염 폭발: 3D 탄도 암석 파편 + 화염 난류 연기 + 방사형 백열 섬광)
- vfx_ink_burst_flipbook.webp     (영웅 일섬·참 수묵 비취 폭발: 3D 파편 + 회오리 먹물 갈필 + 청옥 섬광)
- vfx_frost_shatter_flipbook.webp (빙결 파쇄 16프레임: 3D 빙정 파편 + 서리 안개 + 6각 결정 섬광)
- vfx_blood_vortex_flipbook.webp  (보스 혈월·원혼 소용돌이 16프레임: 3D 혈수정 파편 + 진홍 먹물 회오리)
"""
import os, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

FX_OUT_DIR = 'v2/assets/fx-sumie'
TMP_DIR = '/tmp/forma_previews/vfx_v414'
os.makedirs(FX_OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

# Precompute 128x128 polar grids for fast cinematic volumetric smoke & ink splatter compositing
S = 128
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
nx = (xx / (S - 1)) * 2.0 - 1.0
ny = (yy / (S - 1)) * 2.0 - 1.0
RAD = np.sqrt(nx * nx + ny * ny)
ANG = np.arctan2(ny, nx)

def make_turbulent_noise(rng, size=128):
    n1 = np.asarray(Image.fromarray(np.clip(rng.normal(128, 60, (12, 12)), 0, 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    n2 = np.asarray(Image.fromarray(np.clip(rng.normal(128, 52, (28, 28)), 0, 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    n3 = np.asarray(Image.fromarray(np.clip(rng.normal(128, 42, (64, 64)), 0, 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    return np.clip(n1 * 0.50 + n2 * 0.34 + n3 * 0.16, 0.0, 1.0)

def render_cinematic_flipbook(kind, out_webp, palette, seed=1):
    """
    palette = (core_rgb, mid_rgb, dark_rgb, shard_col, shard_em, swirl_rate, rays)
    """
    core_rgb, mid_rgb, dark_rgb, shard_col, shard_em, swirl_rate, rays = palette
    atlas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    rng = np.random.default_rng(seed)

    # Pre-bake consistent base turbulence fields that expand & twist over the 16 frames
    base_noise = make_turbulent_noise(rng, S)
    # 16 ballistic 3D shard trajectories
    shards = []
    for k in range(16):
        a = (k / 16.0) * math.tau + rng.uniform(-0.18, 0.18)
        spd = rng.uniform(0.85, 1.85)
        sz = rng.uniform(0.11, 0.22)
        shards.append((a, spd, sz, rng.uniform(0.5, 1.5)))

    # 18 dry-brush ink/fire splatter streak angles
    streaks = [(rng.uniform(0, math.tau), rng.uniform(0.45, 0.92), rng.uniform(2.0, 5.5)) for _ in range(18)]

    for frame in range(16):
        t = (frame + 0.5) / 16.0
        fade = max(0.0, min(1.0, (1.0 - t) ** 1.15 * 1.45))
        expand = 0.20 + 0.78 * (t ** 0.58)

        # ── A. Rust Forma + Jolteon 3D Ballistic Shards Layer ──
        lines = [
            f'# Cinematic VFX {kind} f{frame}',
            'anchor_a = box(0.001,0.001,0.001) | move(-2.3,-2.3,0) | mat("a", color=(0,0,0), roughness=1, metallic=0)',
            'anchor_b = box(0.001,0.001,0.001) | move(2.3,2.3,0.2) | mat("a", color=(0,0,0), roughness=1, metallic=0)',
        ]
        for k, (a, spd, sz, vz) in enumerate(shards):
            ang = a + swirl_rate * t
            dist = 0.14 + spd * (t ** 0.68) * 1.22
            sc = sz * max(0.16, (1.0 - t * 0.72))
            x, y = math.cos(ang) * dist, math.sin(ang) * dist
            z = 0.08 + 0.45 * math.sin(t * math.pi)
            is_hot = (k % 2 == 0)
            col = shard_col if is_hot else (0.12, 0.11, 0.14)
            em = tuple(round(c * fade, 3) for c in shard_em) if is_hot else (0.04, 0.04, 0.05)
            lines.append(
                f's{k} = cone({sc:.3f}, {sc*0.10:.3f}, {sc*2.8:.3f}, segs=4) | rot({int(70+t*160+k*23)}, {int(t*120)}, {int(math.degrees(ang)+90)}) '
                f'| move({x:.3f}, {y:.3f}, {z:.3f}) | mat("m{k}", color={col}, emissive={em}, roughness=0.28, metallic=0.22)'
            )
        ff = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.forma')
        fg = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.glb')
        fp = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.png')
        with open(ff, 'w') as f:
            f.write('\n'.join(lines) + '\n')
        subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', fg, ff], check=False, stdout=subprocess.PIPE)
        subprocess.run([
            JOLTEON, 'render', fg, '--mode', 'pt', '--spp', '12', '--res', '160x160', '--no-strict',
            '--env', 'studio_3point', '--tone', 'agx_punchy', '--denoise', 'atrous',
            '--az', '0', '--el', '88', '--fill', '0.96', '-o', fp
        ], check=False, stdout=subprocess.PIPE)

        raw = Image.open(fp).convert('RGB')
        arr = np.asarray(raw, dtype=np.float32) / 255.0
        edge = np.concatenate([arr[:, :8, :], arr[:, -8:, :]], axis=1)
        row_bg = np.median(edge, axis=1, keepdims=True)
        dist_bg = np.linalg.norm(arr - row_bg, axis=-1)
        s_alpha = np.clip((dist_bg - 0.032) / 0.046, 0.0, 1.0) * fade
        s_alpha[:6, :] = 0; s_alpha[-6:, :] = 0; s_alpha[:, :6] = 0; s_alpha[:, -6:] = 0
        shard_rgba = Image.fromarray((np.dstack([np.clip(arr * 1.32, 0, 1), s_alpha]) * 255).astype(np.uint8), 'RGBA').resize((S, S), Image.Resampling.LANCZOS)

        # ── B. Cinematic Volumetric Sumi-e Smoke + Jagged Shockwave + Incandescent Core ──
        # Warp angle & radius smoothly with t for organic billow + swirl!
        tw_ang = ANG + swirl_rate * 0.75 * t + (base_noise - 0.5) * 1.25
        # Radial jagged wave lobes (breaks circular CAD look completely!)
        lobe = 1.0 + 0.24 * np.sin(tw_ang * rays + t * 5.0) + 0.16 * np.cos(tw_ang * (rays + 3) - t * 7.0)
        eff_r = RAD / np.maximum(0.35, expand * lobe)

        # Turbulent plume density (thick billowing smoke ring + irregular tendrils)
        plume_band = np.exp(-((eff_r - 0.72) ** 2) / (0.14 + 0.08 * t)) * (0.45 + 0.85 * base_noise)
        inner_fill = np.exp(-(eff_r ** 2) / (0.38 - 0.16 * t)) * max(0.0, 1.0 - t * 1.35)
        edge_clip = np.clip((0.96 - RAD) / 0.16, 0.0, 1.0)

        # Incandescent star-burst core flash in early frames (t < 0.48)
        star = (np.abs(np.cos(tw_ang * (rays * 0.5))) ** 6.0) * np.exp(-(eff_r ** 2) / 0.42) * max(0.0, 1.0 - t * 2.1)
        core_glow = np.clip(inner_fill * 1.15 + star * 0.85, 0.0, 1.0)

        # Color ramp: dark outer Sumi-e smoke -> mid elemental plasma -> white-hot core
        c_dark = np.array(dark_rgb, dtype=np.float32) / 255.0
        c_mid  = np.array(mid_rgb, dtype=np.float32) / 255.0
        c_core = np.array(core_rgb, dtype=np.float32) / 255.0

        smoke_a = np.clip((plume_band * 0.92 + inner_fill * 0.75) * fade * edge_clip, 0.0, 1.0)
        heat = np.clip(plume_band * 0.55 + core_glow * 1.2, 0.0, 1.0)[..., None]
        rgb = c_dark[None, None, :] * (1.0 - heat) + c_mid[None, None, :] * heat
        rgb = rgb * (1.0 - core_glow[..., None] * 0.85) + c_core[None, None, :] * (core_glow[..., None] * 0.95)
        vol_im = Image.fromarray((np.dstack([np.clip(rgb, 0, 1), smoke_a]) * 255).astype(np.uint8), 'RGBA')

        # ── C. Asymmetric Dry-Brush Splatter Streaks (먹물·불꽃 갈필 비산) ──
        streak_im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        sd = ImageDraw.Draw(streak_im, 'RGBA')
        for sa, slen, sw in streaks:
            a_now = sa + swirl_rate * 0.45 * t
            r0 = max(4.0, (expand * 0.30) * (S * 0.48))
            r1 = min(S * 0.47, (expand * slen * 1.12) * (S * 0.48))
            if r1 <= r0 + 2:
                continue
            x0, y0 = S * 0.5 + math.cos(a_now) * r0, S * 0.5 + math.sin(a_now) * r0
            x1, y1 = S * 0.5 + math.cos(a_now) * r1, S * 0.5 + math.sin(a_now) * r1
            al = int(215 * fade * (1.0 - t * 0.35))
            sd.line([(x0, y0), (x1, y1)], fill=(*mid_rgb, al), width=max(1, int(sw * (1.0 - t * 0.65))))
            # Tip spark dot
            sd.ellipse([x1 - 1.6, y1 - 1.6, x1 + 1.6, y1 + 1.6], fill=(*core_rgb, min(255, int(al * 1.15))))
        streak_im = streak_im.filter(ImageFilter.GaussianBlur(radius=0.8))

        # ── D. Composite All Layers: Volumetric Smoke + Dry-Brush Streaks + 3D Path-Traced Shards ──
        cell = Image.alpha_composite(vol_im, streak_im)
        # Soft bloom behind 3D shards
        sh_halo = Image.new('RGBA', (S, S), (*mid_rgb, 185))
        sh_halo.putalpha(shard_rgba.split()[3])
        sh_halo = sh_halo.filter(ImageFilter.GaussianBlur(radius=3.0))
        cell = Image.alpha_composite(cell, sh_halo)
        cell = Image.alpha_composite(cell, shard_rgba)

        atlas.paste(cell, ((frame % 4) * S, (frame // 4) * S))

    atlas.save(out_webp, 'WEBP', quality=90, method=6)
    print(f'[Cinematic Flipbook v414] {out_webp} ({os.path.getsize(out_webp)}B)')

# 4 Distinct Cinematic 16-Frame Flipbooks!
render_cinematic_flipbook(
    'impact', os.path.join(FX_OUT_DIR, 'vfx_impact_flipbook.webp'),
    palette=((255, 246, 198), (255, 114, 28), (44, 16, 12), (0.98, 0.44, 0.12), (1.0, 0.36, 0.06), 0.35, 7),
    seed=4141
)
render_cinematic_flipbook(
    'ink_burst', os.path.join(FX_OUT_DIR, 'vfx_ink_burst_flipbook.webp'),
    palette=((228, 255, 248), (42, 224, 192), (14, 20, 26), (0.28, 0.96, 0.84), (0.20, 0.95, 0.80), 1.45, 6),
    seed=4142
)
render_cinematic_flipbook(
    'frost_shatter', os.path.join(FX_OUT_DIR, 'vfx_frost_shatter_flipbook.webp'),
    palette=((242, 252, 255), (86, 204, 255), (16, 36, 64), (0.68, 0.94, 1.0), (0.36, 0.86, 1.0), 0.25, 6),
    seed=4143
)
render_cinematic_flipbook(
    'blood_vortex', os.path.join(FX_OUT_DIR, 'vfx_blood_vortex_flipbook.webp'),
    palette=((255, 204, 212), (228, 32, 68), (24, 8, 18), (0.96, 0.14, 0.28), (0.98, 0.12, 0.24), -1.85, 5),
    seed=4144
)
