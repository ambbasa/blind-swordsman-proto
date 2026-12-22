#!/usr/bin/env python3
"""
Bake physically-based ORM (R=AO, G=Roughness, B=Metallic), selective Emissive,
and (where missing) Normal WebP maps directly into boss/midboss and rite-prop GLBs.
Preserves all existing bufferViews, accessors, meshes, skins, animations, and
EXT_meshopt_compression / KHR_mesh_quantization chunks byte-for-byte.
"""
import io
import json
import pathlib
import struct
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel

ROOT = pathlib.Path(__file__).resolve().parent.parent
MONSTERS_DIR = ROOT / 'v2' / 'assets' / 'models' / 'monsters'
PROPS_DIR = ROOT / 'v2' / 'assets' / 'models' / 'props'


def read_glb(path: pathlib.Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, f'Not a GLB: {path}'
    jlen, jtype = struct.unpack_from('<II', data, 12)
    assert jtype == 0x4E4F534A, f'First chunk not JSON: {path}'
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    bin_off = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, bin_off)
    assert btype == 0x004E4942, f'Second chunk not BIN: {path}'
    bin_data = bytearray(data[bin_off + 8:bin_off + 8 + blen])
    return gltf, bin_data


def write_glb(path: pathlib.Path, gltf: dict, bin_data: bytearray):
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(bin_data)
    jbytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(jbytes) % 4 != 0:
        jbytes += b' '
    total = 12 + 8 + len(jbytes) + 8 + len(bin_data)
    out = bytearray()
    out += struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<II', len(jbytes), 0x4E4F534A)
    out += jbytes
    out += struct.pack('<II', len(bin_data), 0x004E4942)
    out += bin_data
    path.write_bytes(bytes(out))


def get_texture_image_bytes(gltf: dict, bin_data: bytearray, tex_idx: int):
    tex = gltf['textures'][tex_idx]
    src_idx = tex.get('source')
    if src_idx is None:
        ext = tex.get('extensions', {}).get('EXT_texture_webp', {})
        src_idx = ext.get('source')
    if src_idx is None:
        return None
    img = gltf['images'][src_idx]
    bv = gltf['bufferViews'][img['bufferView']]
    off = bv.get('byteOffset', 0)
    ln = bv['byteLength']
    return bytes(bin_data[off:off + ln])


def append_webp_texture(gltf: dict, bin_data: bytearray, pil_img: Image.Image, name: str, quality: int = 84) -> int:
    buf = io.BytesIO()
    pil_img.save(buf, format='WEBP', quality=quality, method=4)
    raw = buf.getvalue()
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    offset = len(bin_data)
    bin_data.extend(raw)
    bv_idx = len(gltf['bufferViews'])
    gltf['bufferViews'].append({
        'buffer': 0,
        'byteOffset': offset,
        'byteLength': len(raw)
    })
    img_idx = len(gltf['images'])
    gltf['images'].append({
        'name': name,
        'mimeType': 'image/webp',
        'bufferView': bv_idx
    })
    tex_idx = len(gltf['textures'])
    sampler_idx = 0 if gltf.get('samplers') else None
    tex_obj = {'extensions': {'EXT_texture_webp': {'source': img_idx}}}
    if sampler_idx is not None:
        tex_obj['sampler'] = sampler_idx
    gltf['textures'].append(tex_obj)
    if 'EXT_texture_webp' not in gltf.setdefault('extensionsUsed', []):
        gltf['extensionsUsed'].append('EXT_texture_webp')
    return tex_idx


def rgb_to_hsv_np(rgb: np.ndarray):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    v = maxc
    deltac = maxc - minc
    s = np.where(maxc > 1e-5, deltac / np.maximum(maxc, 1e-5), 0.0)
    h = np.zeros_like(maxc)
    mask = deltac > 1e-5
    rc = np.where(mask, (maxc - r) / np.maximum(deltac, 1e-5), 0.0)
    gc = np.where(mask, (maxc - g) / np.maximum(deltac, 1e-5), 0.0)
    bc = np.where(mask, (maxc - b) / np.maximum(deltac, 1e-5), 0.0)
    h = np.where(mask & (r == maxc), bc - gc, h)
    h = np.where(mask & (g == maxc), 2.0 + rc - bc, h)
    h = np.where(mask & (b == maxc), 4.0 + gc - rc, h)
    h = (h / 6.0) % 1.0
    return h, s, v


def bake_maps(albedo_img: Image.Image, normal_img: Image.Image | None, mode: str = 'boss'):
    size = 512
    alb = albedo_img.convert('RGB').resize((size, size), Image.Resampling.LANCZOS)
    rgb = np.asarray(alb, dtype=np.float32) / 255.0
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    h, s, v = rgb_to_hsv_np(rgb)

    # 1) Ambient Occlusion (R): local crevice contrast + normal concavity
    local_avg = gaussian_filter(lum, sigma=10.0)
    crevice = np.clip((lum + 0.06) / (local_avg + 0.10), 0.45, 1.08)
    ao = np.clip(0.32 + 0.68 * crevice, 0.40, 1.0)
    if normal_img is not None:
        nrm = normal_img.convert('RGB').resize((size, size), Image.Resampling.LANCZOS)
        n_arr = (np.asarray(nrm, dtype=np.float32) / 255.0) * 2.0 - 1.0
        div = sobel(n_arr[..., 0], axis=1) + sobel(n_arr[..., 1], axis=0)
        concav = np.clip(1.0 - np.maximum(0.0, div) * 0.22, 0.55, 1.0)
        ao = np.clip(ao * concav, 0.38, 1.0)
    ao = gaussian_filter(ao, sigma=0.8)

    # 2) Metallic (B) & Roughness (G)
    if mode == 'censer':
        # Aged bronze censer: metallic bronze body, matte dark patina in crevices
        metallic = np.clip(0.20 + 0.62 * np.clip((lum - 0.12) / 0.45, 0.0, 1.0) * ao, 0.12, 0.82)
        roughness = np.clip(0.76 - 0.38 * metallic + (1.0 - ao) * 0.18, 0.30, 0.84)
        # Warm ember gold emissive in upper/bright accents
        em_mask = np.clip((lum - 0.34) / 0.35, 0.0, 1.0) ** 1.4
        em_rgb = np.stack([em_mask * 0.95, em_mask * 0.64, em_mask * 0.20], axis=-1)
    elif mode == 'pearl':
        # Jade/bloodstone pearl fragment: smooth crystalline facets + glowing jade veins
        metallic = np.clip(0.10 + 0.32 * np.clip((lum - 0.25) / 0.45, 0.0, 1.0), 0.08, 0.42)
        roughness = np.clip(0.62 - 0.36 * np.clip((lum - 0.18) / 0.50, 0.0, 1.0), 0.22, 0.72)
        hi = np.clip((lum - 0.26) / 0.38, 0.0, 1.0) ** 1.3
        em_rgb = np.stack([hi * 0.24, hi * 0.88, hi * 0.76], axis=-1)
    else:
        # Boss / Midboss: separate armor/metal trims, horns/scales, and matte cloth/skin
        # Cool steel/silver/dark-iron trims: low saturation + mid-to-high value
        steel_mask = np.clip((0.26 - s) / 0.22, 0.0, 1.0) * np.clip((v - 0.24) / 0.36, 0.0, 1.0)
        # Gold/bronze ornaments: hue ~0.07..0.16, med-high sat & value
        gold_hue = np.clip(1.0 - np.abs(h - 0.115) / 0.055, 0.0, 1.0)
        gold_mask = gold_hue * np.clip((s - 0.28) / 0.30, 0.0, 1.0) * np.clip((v - 0.32) / 0.32, 0.0, 1.0)
        # Jade/cyan crystalline scales/trims (e.g. Imugi): hue ~0.42..0.58
        jade_hue = np.clip(1.0 - np.abs(h - 0.49) / 0.09, 0.0, 1.0)
        jade_mask = jade_hue * np.clip((s - 0.22) / 0.32, 0.0, 1.0) * np.clip((v - 0.26) / 0.36, 0.0, 1.0)

        metallic = np.clip(steel_mask * 0.76 + gold_mask * 0.84 + jade_mask * 0.28, 0.0, 0.86)
        metallic = gaussian_filter(metallic, sigma=0.7)

        # Roughness: cloth/skin matte (0.74-0.86), horns/jade scales semi-gloss (0.42-0.56), metal armor (0.28-0.40)
        base_r = 0.80 - 0.46 * metallic - 0.24 * jade_mask + (1.0 - ao) * 0.14
        roughness = np.clip(base_r, 0.26, 0.88)

        # Selective emissive: ONLY bright saturated magical accents (eyes, jade pearls, fire runes)
        # Keep >94% of pixels pure 0 so normal skin/cloth/armor never glow!
        jade_glow = jade_hue * np.clip((s - 0.36) / 0.35, 0.0, 1.0) * np.clip((v - 0.54) / 0.32, 0.0, 1.0)
        fire_hue = np.maximum(np.clip(1.0 - h / 0.09, 0.0, 1.0), np.clip((h - 0.94) / 0.06, 0.0, 1.0))
        fire_glow = fire_hue * np.clip((s - 0.58) / 0.30, 0.0, 1.0) * np.clip((v - 0.62) / 0.28, 0.0, 1.0)
        glow_w = np.clip((jade_glow * 0.85 + fire_glow * 0.75) ** 1.35, 0.0, 1.0)
        # Dampen if too large a fraction of surface would glow
        if float(np.mean(glow_w > 0.08)) > 0.12:
            glow_w = np.clip((glow_w - 0.22) / 0.78, 0.0, 1.0)
        em_rgb = np.clip(rgb * glow_w[..., None] * 1.15, 0.0, 1.0)

    orm = np.stack([ao, roughness, metallic], axis=-1)
    orm_img = Image.fromarray(np.clip(orm * 255.0, 0, 255).astype(np.uint8), mode='RGB')
    em_img = Image.fromarray(np.clip(em_rgb * 255.0, 0, 255).astype(np.uint8), mode='RGB')

    gen_norm_img = None
    if normal_img is None:
        gx = sobel(lum, axis=1) * 2.2
        gy = sobel(lum, axis=0) * 2.2
        gz = np.ones_like(lum)
        inv = 1.0 / np.sqrt(gx * gx + gy * gy + gz * gz)
        nx = (-gx * inv * 0.5 + 0.5)
        ny = (-gy * inv * 0.5 + 0.5)
        nz = (gz * inv * 0.5 + 0.5)
        n_rgb = np.stack([nx, ny, nz], axis=-1)
        gen_norm_img = Image.fromarray(np.clip(n_rgb * 255.0, 0, 255).astype(np.uint8), mode='RGB')

    return orm_img, em_img, gen_norm_img


def process_glb(path: pathlib.Path, mode: str = 'boss'):
    gltf, bin_data = read_glb(path)
    mats = gltf.get('materials', [])
    updated = 0
    for mi, mat in enumerate(mats):
        pbr = mat.get('pbrMetallicRoughness')
        if not pbr or 'baseColorTexture' not in pbr:
            continue
        # Skip if already baked with our ORM tag
        if pbr.get('metallicRoughnessTexture') is not None and mat.get('occlusionTexture') is not None:
            continue
        alb_bytes = get_texture_image_bytes(gltf, bin_data, pbr['baseColorTexture']['index'])
        if not alb_bytes:
            continue
        alb_img = Image.open(io.BytesIO(alb_bytes))
        norm_img = None
        if 'normalTexture' in mat:
            n_bytes = get_texture_image_bytes(gltf, bin_data, mat['normalTexture']['index'])
            if n_bytes:
                norm_img = Image.open(io.BytesIO(n_bytes))
            mat['normalTexture']['scale'] = 0.90

        orm_img, em_img, gen_norm_img = bake_maps(alb_img, norm_img, mode=mode)
        stem = f'{path.stem}_m{mi}'
        orm_tex_idx = append_webp_texture(gltf, bin_data, orm_img, f'{stem}_ORM', quality=84)
        pbr['metallicRoughnessTexture'] = {'index': orm_tex_idx, 'texCoord': 0}
        pbr['roughnessFactor'] = 1.0
        pbr['metallicFactor'] = 1.0
        mat['occlusionTexture'] = {'index': orm_tex_idx, 'texCoord': 0, 'strength': 0.85}

        if np.asarray(em_img).max() > 14:
            em_tex_idx = append_webp_texture(gltf, bin_data, em_img, f'{stem}_Emissive', quality=80)
            mat['emissiveTexture'] = {'index': em_tex_idx, 'texCoord': 0}
            mat['emissiveFactor'] = [1.0, 1.0, 1.0]

        if gen_norm_img is not None and 'normalTexture' not in mat:
            n_tex_idx = append_webp_texture(gltf, bin_data, gen_norm_img, f'{stem}_Normal', quality=84)
            mat['normalTexture'] = {'index': n_tex_idx, 'texCoord': 0, 'scale': 0.85}

        # Remove KHR_materials_specular throttle (0.28) so true PBR metallic/roughness shines
        if 'extensions' in mat and 'KHR_materials_specular' in mat['extensions']:
            del mat['extensions']['KHR_materials_specular']
            if not mat['extensions']:
                del mat['extensions']
        updated += 1

    if updated > 0:
        # Clean unused KHR_materials_specular from extensionsUsed if no material references it
        still_spec = any('KHR_materials_specular' in m.get('extensions', {}) for m in mats)
        if not still_spec and 'KHR_materials_specular' in gltf.get('extensionsUsed', []):
            gltf['extensionsUsed'].remove('KHR_materials_specular')
        write_glb(path, gltf, bin_data)
    return updated


def main():
    targets = []
    for p in sorted(MONSTERS_DIR.glob('*.glb')):
        name = p.stem
        if name.endswith('_boss') or name.endswith('_midboss') or name.startswith('dungeon_'):
            targets.append((p, 'boss'))
    for fname, mode in [('bronzeCenser.glb', 'censer'), ('interactiveBloodstone.glb', 'pearl')]:
        fp = PROPS_DIR / fname
        if fp.exists():
            targets.append((fp, mode))

    total_updated = 0
    for path, mode in targets:
        before_kb = path.stat().st_size // 1024
        u = process_glb(path, mode=mode)
        after_kb = path.stat().st_size // 1024
        if u:
            total_updated += 1
            print(f'[OK] {path.name}: {u} mat(s) baked ({before_kb}KB -> {after_kb}KB)')
        else:
            print(f'[SKIP] {path.name}: already baked or no baseColorTexture')
    print(f'Done. Updated {total_updated}/{len(targets)} GLBs.')


if __name__ == '__main__':
    main()
