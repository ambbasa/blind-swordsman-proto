#!/usr/bin/env python3
"""
심안: 묵검 — Jolteon 패스트레이싱 + 수묵화(Sumi-e) 자동 후처리 파이프라인
1) jolteon --mode pt (AgX Punchy + À-Trous Denoise)로 3D GLB 렌더링
2) 수묵 톤 매핑 + Sobel 먹선 윤곽선 + 한지 종이결 + 옵시디언 비네트 합성
3) 256x256 WebP 아이콘 자동 저장
"""
import argparse, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image

JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

def sumie_postprocess(img_rgb: Image.Image, out_size: int = 256) -> Image.Image:
    arr = np.asarray(img_rgb.convert('RGB'), dtype=np.float32) / 255.0
    h, w, _ = arr.shape

    # 1) Luminance & Sobel ink-edge detection
    lum = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    p = np.pad(lum, 1, mode='edge')
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    edge = np.clip(np.hypot(gx, gy) * 1.45, 0.0, 1.0)
    # Soft dark-ink outline blend on strong silhouette/bevel edges
    ink_mask = np.clip((edge - 0.12) * 1.35, 0.0, 0.52)[..., None]

    # 2) Obsidian-Ink shadow crush + warm hanji highlight lift
    graded = np.power(np.clip(arr, 0.0, 1.0), 0.94)
    # Warm highlight bias on bright regions, obsidian (#07080d) floor on shadows
    bg_obs = np.array([7.0 / 255.0, 8.0 / 255.0, 13.0 / 255.0], dtype=np.float32)
    shadow_w = np.clip((0.10 - lum) / 0.10, 0.0, 1.0)[..., None]
    graded = graded * (1.0 - shadow_w * 0.65) + bg_obs * (shadow_w * 0.65)
    graded = graded * (1.0 - ink_mask) + bg_obs * ink_mask

    # 3) Subtle Hanji paper fiber micro-grain + obsidian radial vignette
    rng = np.random.default_rng(408)
    grain = (rng.normal(0.0, 0.011, (h, w, 1)).astype(np.float32))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx / max(1, w - 1)) * 2.0 - 1.0
    ny = (yy / max(1, h - 1)) * 2.0 - 1.0
    rad = np.sqrt(nx * nx + ny * ny)
    vig = np.clip(1.0 - np.clip((rad - 0.62) / 0.58, 0.0, 1.0) ** 1.8 * 0.72, 0.25, 1.0)[..., None]
    out = np.clip((graded + grain) * vig, 0.0, 1.0)

    im = Image.fromarray((out * 255.0).astype(np.uint8), 'RGB')
    if out_size and (im.width != out_size or im.height != out_size):
        im = im.resize((out_size, out_size), Image.Resampling.LANCZOS)
    return im

def render_one(glb_path: str, out_webp: str, spp: int = 32, size: int = 256, az: float = 34.0, el: float = 22.0):
    os.makedirs(os.path.dirname(os.path.abspath(out_webp)), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tf:
        raw_png = tf.name
    try:
        cmd = [
            JOLTEON, 'render', glb_path,
            '--mode', 'pt', '--spp', str(spp), '--res', '384x384',
            '--env', 'product_dark_rim', '--tone', 'agx_punchy', '--denoise', 'atrous',
            '--az', str(az), '--el', str(el), '--fill', '0.78',
            '-o', raw_png
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        raw_im = Image.open(raw_png)
        styled = sumie_postprocess(raw_im, out_size=size)
        styled.save(out_webp, 'WEBP', quality=90, method=6)
        print(f'[sumie_render] {glb_path} -> {out_webp} ({os.path.getsize(out_webp)}B)')
    finally:
        if os.path.exists(raw_png):
            os.remove(raw_png)

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('glb')
    ap.add_argument('out_webp')
    ap.add_argument('--spp', type=int, default=32)
    ap.add_argument('--size', type=int, default=256)
    ap.add_argument('--az', type=float, default=34.0)
    ap.add_argument('--el', type=float, default=22.0)
    args = ap.parse_args()
    render_one(args.glb, args.out_webp, args.spp, args.size, args.az, args.el)
