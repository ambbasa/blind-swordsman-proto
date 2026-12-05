#!/usr/bin/env python3
"""
심안: 묵검 — Rust(Forma v0.4.5 + Jolteon) 1000% VFX 파이프라인
1) 3D 커스텀 VFX 메쉬 3종 (.glb): 지면 강타 암반 파열(eruption), 갈래 뇌전 기둥(lightning), 곡면 검기 아크(slash_arc)
2) 16프레임(4x4) 물리 패스트레이싱 플립북 아틀라스 2종 (RGBA WebP 512x512):
   - vfx_impact_flipbook.webp (보스 지면 강타·화염 바위 폭발 16프레임)
   - vfx_ink_burst_flipbook.webp (영웅 일섬·참 수묵 비취 파편 폭발 16프레임)
"""
import os, subprocess, math
import numpy as np
from PIL import Image, ImageFilter

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

VFX_FORMA_DIR = 'tools/rust_3d_pipeline/vfx_aaa'
GLB_OUT_DIR = 'v2/assets/models/props'
FX_OUT_DIR = 'v2/assets/fx-sumie'
TMP_DIR = '/tmp/forma_previews/vfx_aaa'
os.makedirs(VFX_FORMA_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)
os.makedirs(FX_OUT_DIR, exist_ok=True)

# ── 1. 3D VFX GLB Meshes (Zero-overhead lightweight sculpted meshes < 50KB each) ──
FORMA_ERUPTION = """# 심안: 묵검 — 3D 지면 강타 암반 파열 메쉬 (Forma v0.4.5)
core_magma = cone(0.62, 0.08, 0.52, segs=8) | move(0, 0, 0.26)
  | mat("magma", color=(1.0, 0.42, 0.10), emissive=(1.0, 0.36, 0.06), roughness=0.14, metallic=0.15)
outer_spikes = cone(0.24, 0.012, 1.15, segs=5) | rot(36, 0, 0) | move(0, 0.88, 0.42) | radial(8, axis="z")
  | mat("basalt", color=(0.14, 0.13, 0.16), roughness=0.84, metallic=0.10)
inner_spikes = cone(0.16, 0.010, 0.82, segs=4) | rot(20, 0, 22) | move(0, 0.52, 0.38) | radial(6, axis="z")
  | mat("basalt_hot", color=(0.24, 0.12, 0.10), emissive=(0.42, 0.10, 0.02), roughness=0.70, metallic=0.14)
shock_ring = torus(1.08, 0.055) | move(0, 0, 0.14)
  | mat("shock", color=(1.0, 0.72, 0.26), emissive=(1.0, 0.62, 0.14), roughness=0.12, metallic=0.20)
"""

FORMA_LIGHTNING = """# 심안: 묵검 — 3D 갈래 뇌전 기둥 메쉬 (연속 지그재그 접합, Forma v0.4.5)
seg1 = cone(0.10, 0.085, 1.02, segs=6) | rot(12, 0, 0) | move(0.0, -0.08, 0.48)
  | mat("bolt", color=(0.84, 0.98, 1.0), emissive=(0.65, 0.95, 1.0), roughness=0.06, metallic=0.15)
seg2 = cone(0.088, 0.075, 1.04, segs=6) | rot(-16, 10, 0) | move(0.07, -0.05, 1.38)
  | mat("bolt", color=(0.88, 0.99, 1.0), emissive=(0.74, 0.97, 1.0), roughness=0.06, metallic=0.15)
seg3 = cone(0.078, 0.025, 1.04, segs=6) | rot(14, -12, 0) | move(0.04, -0.08, 2.28)
  | mat("bolt", color=(0.94, 1.0, 1.0), emissive=(0.84, 0.99, 1.0), roughness=0.06, metallic=0.15)
joint1 = sphere(0.095) | move(0.0, -0.17, 0.94) | mat("j1", color=(0.94,1.0,1.0), emissive=(0.82,0.98,1.0), roughness=0.06, metallic=0.10)
joint2 = sphere(0.085) | move(0.14, 0.06, 1.84) | mat("j2", color=(0.94,1.0,1.0), emissive=(0.82,0.98,1.0), roughness=0.06, metallic=0.10)
fork1 = cone(0.052, 0.008, 0.95, segs=5) | rot(48, 24, 0) | move(0.28, -0.30, 1.24)
  | mat("fork", color=(0.56, 0.90, 1.0), emissive=(0.42, 0.88, 1.0), roughness=0.08, metallic=0.15)
fork2 = cone(0.048, 0.008, 0.88, segs=5) | rot(-44, -26, 0) | move(-0.22, -0.04, 1.18)
  | mat("fork", color=(0.56, 0.90, 1.0), emissive=(0.42, 0.88, 1.0), roughness=0.08, metallic=0.15)
fork3 = cone(0.044, 0.008, 0.78, segs=5) | rot(40, -30, 0) | move(-0.08, -0.18, 2.08)
  | mat("fork", color=(0.66, 0.94, 1.0), emissive=(0.52, 0.92, 1.0), roughness=0.08, metallic=0.15)
ground_arc = torus(0.46, 0.038) | move(0, 0, 0.06)
  | mat("arc", color=(0.84, 0.98, 1.0), emissive=(0.64, 0.96, 1.0), roughness=0.08, metallic=0.15)
"""

def build_slash_arc_forma():
    # Curved crescent 3D blade-wave silhouette in XY plane
    outer, inner = [], []
    n = 16
    for i in range(n + 1):
        u = i / n
        ang = -1.25 + u * 2.50  # 143 deg sweep
        r_out = 1.65
        thick = 0.42 * math.sin(u * math.pi) ** 0.75
        r_in = max(0.95, r_out - thick)
        outer.append((math.cos(ang) * r_out, math.sin(ang) * r_out))
        inner.append((math.cos(ang) * r_in, math.sin(ang) * r_in))
    pts = outer + list(reversed(inner))
    pts_str = ','.join(f'({x:.3f},{y:.3f})' for x, y in pts)
    return f"""# 심안: 묵검 — 3D 곡면 검기 아크 메쉬 (Forma v0.4.5)
slash_wave = extrude2d([{pts_str}], -0.025, 0.025) | bevel("all", 0.012, segs=1)
  | mat("jade_wave", color=(0.38, 0.98, 0.86), emissive=(0.24, 0.96, 0.82), roughness=0.10, metallic=0.25)
"""

for name, src in [
    ('forma_vfx_eruption', FORMA_ERUPTION),
    ('forma_vfx_lightning', FORMA_LIGHTNING),
    ('forma_vfx_slash_arc', build_slash_arc_forma()),
]:
    fp = os.path.join(VFX_FORMA_DIR, f'{name}.forma')
    glb = os.path.join(GLB_OUT_DIR, f'{name}.glb')
    png = os.path.join(TMP_DIR, f'{name}.png')
    with open(fp, 'w', encoding='utf-8') as f:
        f.write(src)
    subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', glb, fp], check=False, stdout=subprocess.PIPE)
    subprocess.run([
        JOLTEON, 'render', glb, '--mode', 'pt', '--spp', '32', '--res', '384x384',
        '--env', 'studio_3point', '--tone', 'agx_punchy', '--denoise', 'atrous',
        '--az', '28', '--el', '26', '--fill', '0.84', '-o', png
    ], check=False, stdout=subprocess.PIPE)
    print(f'[VFX GLB] {name}.glb ({os.path.getsize(glb)}B)')

# ── 2. 16-Frame (4x4) Physical Path-Traced Flipbook Atlases (512x512 RGBA WebP) ──
def render_flipbook(kind, out_webp):
    atlas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    rng = np.random.default_rng(101 if kind == 'impact' else 202)
    # Pre-generate 12 ballistic chunk trajectories
    chunks = []
    for k in range(12):
        ang = (k / 12.0) * math.tau + rng.uniform(-0.2, 0.2)
        spd = rng.uniform(0.95, 1.75)
        vz = rng.uniform(1.1, 2.2)
        sz = rng.uniform(0.08, 0.16)
        chunks.append((ang, spd, vz, sz))

    for frame in range(16):
        t = (frame + 0.5) / 16.0  # 0.03 .. 0.97
        lines = [f'# Flipbook {kind} frame {frame}']
        # Invisible framing anchor bounds so Jolteon keeps camera 100% locked across all 16 frames!
        lines.append('anchor_a = box(0.001, 0.001, 0.001) | move(-2.2, -2.2, 0.0) | mat("anc", color=(0.0,0.0,0.0), roughness=1.0, metallic=0.0)')
        lines.append('anchor_b = box(0.001, 0.001, 0.001) | move(2.2, 2.2, 0.2) | mat("anc", color=(0.0,0.0,0.0), roughness=1.0, metallic=0.0)')

        if kind == 'impact':
            # Expanding shockwave ring + central magma flash + flying rock/fireball chunks
            r_ring = 0.28 + 1.75 * (t ** 0.65)
            th_ring = max(0.018, 0.14 * (1.0 - t) ** 1.1)
            fade = max(0.05, 1.0 - t ** 1.3)
            lines.append(
                f'ring = torus({r_ring:.3f}, {th_ring:.3f}) | move(0, 0, 0.08) '
                f'| mat("r", color=({1.0*fade:.2f},{0.58*fade:.2f},{0.14*fade:.2f}), emissive=({1.0*fade:.2f},{0.46*fade:.2f},{0.08*fade:.2f}), roughness=0.14, metallic=0.15)'
            )
            if t < 0.65:
                r_core = 0.72 * math.sin((t / 0.65) * math.pi)
                if r_core > 0.04:
                    lines.append(
                        f'core = sphere({r_core:.3f}) | move(0, 0, 0.18) '
                        f'| mat("c", color=(1.0,0.86,0.42), emissive=(1.0,0.68,0.18), roughness=0.10, metallic=0.10)'
                    )
            for k, (ang, spd, vz, sz) in enumerate(chunks):
                dist = 0.18 + spd * (t ** 0.75) * 1.15
                sc = sz * max(0.18, 1.0 - t * 0.75)
                x = math.cos(ang) * dist
                y = math.sin(ang) * dist
                z = max(0.05, vz * t - 1.6 * t * t)
                em = (0.95 * fade, 0.30 * fade, 0.06 * fade) if (k % 2 == 0) else (0.18 * fade, 0.05 * fade, 0.02 * fade)
                col = (0.95, 0.45, 0.14) if (k % 2 == 0) else (0.20, 0.16, 0.16)
                lines.append(
                    f'p{k} = cone({sc:.3f}, {sc*0.18:.3f}, {sc*2.2:.3f}, segs=5) | rot({int(t*220+k*37)}, {int(t*140)}, {int(math.degrees(ang))}) '
                    f'| move({x:.3f}, {y:.3f}, {z:.3f}) | mat("m{k}", color={col}, emissive={em}, roughness=0.45, metallic=0.15)'
                )
        else:
            # Hero Ink & Jade Calligraphic Burst (swirling obsidian + luminous jade shards)
            r_ring = 0.25 + 1.68 * (t ** 0.62)
            th_ring = max(0.016, 0.12 * (1.0 - t) ** 1.1)
            fade = max(0.05, 1.0 - t ** 1.25)
            lines.append(
                f'ring = torus({r_ring:.3f}, {th_ring:.3f}) | move(0, 0, 0.08) '
                f'| mat("r", color=({0.26*fade:.2f},{0.96*fade:.2f},{0.82*fade:.2f}), emissive=({0.18*fade:.2f},{0.95*fade:.2f},{0.80*fade:.2f}), roughness=0.12, metallic=0.20)'
            )
            if t < 0.55:
                r_core = 0.58 * math.sin((t / 0.55) * math.pi)
                if r_core > 0.04:
                    lines.append(
                        f'core = sphere({r_core:.3f}) | move(0, 0, 0.16) '
                        f'| mat("c", color=(0.78,1.0,0.95), emissive=(0.48,1.0,0.90), roughness=0.08, metallic=0.10)'
                    )
            for k, (ang, spd, vz, sz) in enumerate(chunks):
                swirl = ang + t * 1.45
                dist = 0.15 + spd * (t ** 0.72) * 1.12
                sc = sz * max(0.18, 1.0 - t * 0.78)
                x = math.cos(swirl) * dist
                y = math.sin(swirl) * dist
                z = 0.12 + 0.3 * math.sin(t * math.pi)
                is_jade = (k % 2 == 0)
                col = (0.30, 0.96, 0.84) if is_jade else (0.10, 0.12, 0.16)
                em = (0.22 * fade, 0.94 * fade, 0.80 * fade) if is_jade else (0.04 * fade, 0.16 * fade, 0.15 * fade)
                lines.append(
                    f'p{k} = cone({sc*0.85:.3f}, {sc*0.12:.3f}, {sc*2.6:.3f}, segs=4) | rot(78, 0, {int(math.degrees(swirl)+90)}) '
                    f'| move({x:.3f}, {y:.3f}, {z:.3f}) | mat("m{k}", color={col}, emissive={em}, roughness=0.22, metallic=0.25)'
                )

        ff = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.forma')
        fg = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.glb')
        fp = os.path.join(TMP_DIR, f'{kind}_{frame:02d}.png')
        with open(ff, 'w') as f:
            f.write('\n'.join(lines) + '\n')
        subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', fg, ff], check=False, stdout=subprocess.PIPE)
        subprocess.run([
            JOLTEON, 'render', fg, '--mode', 'pt', '--spp', '16', '--res', '192x192', '--no-strict',
            '--env', 'studio_3point', '--tone', 'agx_punchy', '--denoise', 'atrous',
            '--az', '0', '--el', '88', '--fill', '0.96', '-o', fp
        ], check=False, stdout=subprocess.PIPE)

        # Exact row-wise studio backdrop subtraction -> crisp RGBA cell (128x128)
        raw = Image.open(fp).convert('RGB')
        arr = np.asarray(raw, dtype=np.float32) / 255.0
        edge = np.concatenate([arr[:, :10, :], arr[:, -10:, :]], axis=1)
        row_bg = np.median(edge, axis=1, keepdims=True)
        dist = np.linalg.norm(arr - row_bg, axis=-1)
        alpha = np.clip((dist - 0.032) / 0.048, 0.0, 1.0)
        # Global frame fadeout near end of animation
        alpha *= max(0.0, min(1.0, (1.0 - t) * 3.8))
        # Mask out the 2 invisible anchor pixels near corners
        alpha[:8, :] = 0.0; alpha[-8:, :] = 0.0; alpha[:, :8] = 0.0; alpha[:, -8:] = 0.0
        rgba = np.dstack([np.clip(arr * 1.25, 0, 1), alpha])
        cell = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').resize((128, 128), Image.Resampling.LANCZOS)
        # Soft luminous elemental bloom halo behind each 3D frame cell
        glow_col = (255, 110, 32, 175) if kind == 'impact' else (48, 232, 198, 175)
        halo = Image.new('RGBA', (128, 128), glow_col)
        halo.putalpha(cell.split()[3])
        halo = halo.filter(ImageFilter.GaussianBlur(radius=4.5))
        cell = Image.alpha_composite(halo, cell)
        atlas.paste(cell, ((frame % 4) * 128, (frame // 4) * 128))

    atlas.save(out_webp, 'WEBP', quality=90, method=6)
    print(f'[VFX Flipbook] {out_webp} ({os.path.getsize(out_webp)}B)')

render_flipbook('impact', os.path.join(FX_OUT_DIR, 'vfx_impact_flipbook.webp'))
render_flipbook('ink_burst', os.path.join(FX_OUT_DIR, 'vfx_ink_burst_flipbook.webp'))
