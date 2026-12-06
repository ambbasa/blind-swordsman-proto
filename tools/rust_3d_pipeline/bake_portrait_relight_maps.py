#!/usr/bin/env python3
"""
심안: 묵검 v417 — 초상화 5종 2.5D 실시간 리라이팅용 Depth / Tangent Normal / Roughness 맵 베이킹
(relight-painted-surfaces 스킬 기반)
"""
import os
import numpy as np
from PIL import Image, ImageFilter

PORTRAIT_DIR = 'v2/assets/portraits'
PORTRAITS = ['portrait_hero', 'portrait_dokkaebi', 'portrait_gumiho', 'portrait_jeoseung', 'portrait_imugi']

def bake_maps(name):
    src_path = os.path.join(PORTRAIT_DIR, f'{name}.webp')
    im = Image.open(src_path).convert('RGBA')
    # Cap map size to 384px max dimension for ultra-fast mobile GPU upload & tiny footprint
    scale = min(1.0, 384.0 / max(im.width, im.height))
    w, h = max(64, int(im.width * scale)), max(64, int(im.height * scale))
    im_s = im.resize((w, h), Image.Resampling.LANCZOS)
    arr = np.asarray(im_s, dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    sat = rgb.max(axis=-1) - rgb.min(axis=-1)

    # 1) Multi-scale Depth Map (white = nearer viewer):
    # Combines soft portrait dome (center/upper-center closer) + large-form luminance relief
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx / (w - 1)) * 2.0 - 1.0
    ny = (yy / (h - 1)) * 2.0 - 1.0
    dome = np.clip(1.0 - (nx * nx * 0.75 + (ny + 0.12) ** 2 * 0.65), 0.0, 1.0) ** 0.75

    lum_img = Image.fromarray((np.clip(lum, 0, 1) * 255).astype(np.uint8), 'L')
    coarse = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=9.0)), dtype=np.float32) / 255.0
    mid = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=2.8)), dtype=np.float32) / 255.0
    depth = np.clip((dome * 0.56 + coarse * 0.28 + mid * 0.16) * np.clip(alpha * 1.15, 0, 1), 0.0, 1.0)
    depth_img = Image.fromarray((depth * 255).astype(np.uint8), 'L')
    depth_out = os.path.join(PORTRAIT_DIR, f'{name}_depth.webp')
    depth_img.save(depth_out, 'WEBP', quality=86, method=6)

    # 2) Tangent-Space Normal Map (+Y up, neutral 128,128,255):
    # Blend broad rounded volume gradient + fine brushwork/armor bevel detail
    broad_h = np.asarray(depth_img.filter(ImageFilter.GaussianBlur(radius=3.5)), dtype=np.float32) / 255.0
    detail_h = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=1.0)), dtype=np.float32) / 255.0
    h_field = broad_h * 0.72 + detail_h * 0.28

    gx = (np.roll(h_field, -1, axis=1) - np.roll(h_field, 1, axis=1)) * 3.8
    gy = (np.roll(h_field, -1, axis=0) - np.roll(h_field, 1, axis=0)) * 3.8
    # +Y up in OpenGL/Three tangent space -> ny = +gy (since image Y grows downward, slope upward is +gy)
    vnx = -gx
    vny = gy
    vnz = np.ones_like(h_field) * 0.82
    nlen = np.sqrt(vnx * vnx + vny * vny + vnz * vnz) + 1e-8
    n_rgb = np.stack([(vnx / nlen) * 0.5 + 0.5, (vny / nlen) * 0.5 + 0.5, (vnz / nlen) * 0.5 + 0.5], axis=-1)
    norm_out = os.path.join(PORTRAIT_DIR, f'{name}_normal.webp')
    Image.fromarray((np.clip(n_rgb, 0, 1) * 255).astype(np.uint8), 'RGB').save(norm_out, 'WEBP', quality=88, method=6)

    # 3) Roughness Map (white = matte cloth/ink, dark = glossy metal/blade/eyes/gold):
    # High-luminance or saturated-gold highlights get lower roughness so directional light sweeps catch specular glints!
    gloss_signal = np.clip((lum - 0.42) * 1.45 + sat * 0.35, 0.0, 1.0)
    rough = np.clip(0.84 - gloss_signal * 0.56, 0.18, 0.92)
    rough_out = os.path.join(PORTRAIT_DIR, f'{name}_rough.webp')
    Image.fromarray((rough * 255).astype(np.uint8), 'L').save(rough_out, 'WEBP', quality=86, method=6)

    print(f'[Relight Maps] {name}: depth={os.path.getsize(depth_out)}B, normal={os.path.getsize(norm_out)}B, rough={os.path.getsize(rough_out)}B')

for p in PORTRAITS:
    bake_maps(p)
