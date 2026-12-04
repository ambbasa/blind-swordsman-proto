#!/usr/bin/env python3
"""
scripts/validate_hero_glb.py (v3.0 — Free-Tripo 12-Gate+ Runtime & Quality Validator)
심안: 묵검 주인공 GLB(v2/assets/models/hero.glb) 런타임 계약 및 Tripo 품질 게이트 자동 검증기.

Existing 12+ Gates (100% compatible):
  - GLB Format, File Size, Triangle Budget, Body Mesh Contract, Height Measure Guard,
    Weaponless Mesh Contract, Bounding Box Height, T-Pose Wingspan Ratio,
    Weapon Anchor Bone (hand_r), Core 15 Bones, Outer-Arm Spine/Pelvis Bleed Guard,
    Combat Animations (8 M2M clips), Single Material Contract, WebP Textures

v3.0 Free-Tripo Quality Gates:
  - Face Winding & Normal Consistency (v313 lesson: detects inverted normals / flipped winding)
  - Disconnected Micro-Shard / Floating Island Guard (v312 lesson: spatial-welded island check)
  - UV Integrity & Coverage + BaseColor WebP Resolution & Efficiency
  - uCloakTint Skin-Tone Protection Audit (v2/js/glbhero.js:161-167 warm skin separation)
  - Structured `--json` scorecard output & `--strict` mode for Colab Step 5

Usage:
  python scripts/validate_hero_glb.py v2/assets/models/hero.glb
  python scripts/validate_hero_glb.py path/to/new_hero.glb --max-tris 24000 --max-mb 2.5 --json
"""
import argparse
import base64
import io
import json
import math
import os
import struct
import sys

VALIDATOR_VERSION = '3.0'

REQUIRED_ANIMS = [
    'M2M_Idle',
    'M2M_Walk',
    'M2M_Slash',
    'M2M_Slash2',
    'M2M_Slash3',
    'M2M_Dodge',
    'M2M_Block',
    'M2M_Hit',
]

REQUIRED_CORE_BONES = [
    'pelvis',
    'spine_01',
    'head',
    'upperarm_l',
    'lowerarm_l',
    'hand_l',
    'upperarm_r',
    'lowerarm_r',
    'hand_r',
    'thigh_l',
    'calf_l',
    'foot_l',
    'thigh_r',
    'calf_r',
    'foot_r',
]

FORBIDDEN_OUTER_ARM_BONES = {
    'pelvis', 'spine_01', 'spine_02', 'spine_03',
    'thigh_l', 'calf_l', 'foot_l', 'ball_l',
    'thigh_r', 'calf_r', 'foot_r', 'ball_r',
}


def load_glb_chunks(path):
    """Parse GLB 2.0 header, JSON chunk, and BIN chunk."""
    with open(path, 'rb') as f:
        header = f.read(12)
        if len(header) < 12:
            raise ValueError('GLB header too short')
        magic, version, total_len = struct.unpack('<4sII', header)
        if magic != b'glTF':
            raise ValueError(f'Invalid GLB magic: {magic!r}')
        if version != 2:
            raise ValueError(f'Unsupported glTF version: {version}')
        chunk_len, chunk_type = struct.unpack('<I4s', f.read(8))
        if chunk_type != b'JSON':
            raise ValueError(f'First chunk is not JSON: {chunk_type!r}')
        gltf = json.loads(f.read(chunk_len).decode('utf-8'))
        bin_hdr = f.read(8)
        bin_data = b''
        if len(bin_hdr) == 8:
            bin_len, _ = struct.unpack('<I4s', bin_hdr)
            bin_data = f.read(bin_len)
    return gltf, bin_data, total_len


def read_accessor_tuples(gltf, bin_data, acc_idx):
    """Read a glTF accessor from the BIN buffer as a list of value tuples."""
    acc = gltf['accessors'][acc_idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    base_off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    count = acc['count']
    ctype = acc['componentType']
    fmt_char, elem_sz = {
        5120: ('b', 1),
        5121: ('B', 1),
        5122: ('h', 2),
        5123: ('H', 2),
        5125: ('I', 4),
        5126: ('f', 4),
    }[ctype]
    ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    stride = bv.get('byteStride', elem_sz * ncomp)
    unpack_fmt = f'<{ncomp}{fmt_char}'
    out = []
    for i in range(count):
        off = base_off + i * stride
        vals = struct.unpack_from(unpack_fmt, bin_data, off)
        if acc.get('normalized') and ctype in (5121, 5123):
            denom = 255.0 if ctype == 5121 else 65535.0
            vals = tuple(v / denom for v in vals)
        out.append(vals)
    return out


def inspect_outer_arm_bleed(gltf, bin_data):
    """양팔 외곽(|x|>0.26m, y_gltf>1.20m)에 몸통/하체 본 가중치가 지배적인 스파이크 정점 수 반환."""
    skins = gltf.get('skins', [])
    nodes = gltf.get('nodes', [])
    if not skins or not bin_data:
        return 0, []
    joints = skins[0].get('joints', [])
    joint_name_by_idx = {
        ji: nodes[ni].get('name', '')
        for ji, ni in enumerate(joints)
        if 0 <= ni < len(nodes)
    }
    bad_verts = []
    for m in gltf.get('meshes', []):
        low = m.get('name', '').lower()
        if 'sword' in low or 'outline' in low:
            continue
        for pr in m.get('primitives', []):
            attrs = pr.get('attributes', {})
            if not all(k in attrs for k in ('POSITION', 'JOINTS_0', 'WEIGHTS_0')):
                continue
            pos = read_accessor_tuples(gltf, bin_data, attrs['POSITION'])
            jts = read_accessor_tuples(gltf, bin_data, attrs['JOINTS_0'])
            wts = read_accessor_tuples(gltf, bin_data, attrs['WEIGHTS_0'])
            for vi, (p, jt, wt) in enumerate(zip(pos, jts, wts)):
                gx, gy, _gz = p
                if abs(gx) > 0.26 and gy > 1.20:
                    forbid_w = 0.0
                    for j_i, w_v in zip(jt, wt):
                        if w_v > 1e-4 and joint_name_by_idx.get(j_i, '') in FORBIDDEN_OUTER_ARM_BONES:
                            forbid_w += w_v
                    if forbid_w > 0.35:
                        bad_verts.append((vi, round(gx, 3), round(gy, 3), round(forbid_w, 3)))
    return len(bad_verts), bad_verts[:5]


def parse_image_dimensions(raw_bytes):
    """Parse (width, height) from WebP, PNG, or JPEG bytes using pure Python stdlib."""
    if len(raw_bytes) >= 25 and raw_bytes[:4] == b'RIFF' and raw_bytes[8:12] == b'WEBP':
        chunk_id = raw_bytes[12:16]
        if chunk_id == b'VP8X' and len(raw_bytes) >= 30:
            w = 1 + int.from_bytes(raw_bytes[24:27], 'little')
            h = 1 + int.from_bytes(raw_bytes[27:30], 'little')
            return w, h
        if chunk_id == b'VP8 ' and len(raw_bytes) >= 30 and raw_bytes[23:26] == b'\x9d\x01\x2a':
            w = struct.unpack_from('<H', raw_bytes, 26)[0] & 0x3FFF
            h = struct.unpack_from('<H', raw_bytes, 28)[0] & 0x3FFF
            return w, h
        if chunk_id == b'VP8L' and len(raw_bytes) >= 25 and raw_bytes[20] == 0x2F:
            bits = struct.unpack_from('<I', raw_bytes, 21)[0]
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if len(raw_bytes) >= 24 and raw_bytes[:8] == b'\x89PNG\r\n\x1a\n' and raw_bytes[12:16] == b'IHDR':
        return struct.unpack_from('>II', raw_bytes, 16)
    if len(raw_bytes) >= 4 and raw_bytes[:2] == b'\xff\xd8':
        pos = 2
        while pos + 9 < len(raw_bytes):
            if raw_bytes[pos] != 0xFF:
                pos += 1
                continue
            marker = raw_bytes[pos + 1]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3):
                h, w = struct.unpack_from('>HH', raw_bytes, pos + 5)
                return w, h
            if marker in (0xD8, 0xD9) or (0xD0 <= marker <= 0xD7):
                pos += 2
            else:
                if pos + 4 > len(raw_bytes):
                    break
                seg_len = struct.unpack_from('>H', raw_bytes, pos + 2)[0]
                pos += 2 + max(2, seg_len)
    return 0, 0


def extract_embedded_images(gltf, bin_data):
    """Return list of dicts with index, mimeType, bytes, width, height for all glTF images."""
    bvs = gltf.get('bufferViews', [])
    out = []
    for idx, img in enumerate(gltf.get('images', [])):
        raw = b''
        mime = img.get('mimeType', '')
        if 'bufferView' in img and 0 <= img['bufferView'] < len(bvs):
            bv = bvs[img['bufferView']]
            off = bv.get('byteOffset', 0)
            raw = bin_data[off:off + bv.get('byteLength', 0)]
        elif isinstance(img.get('uri'), str) and img['uri'].startswith('data:'):
            hdr, _, b64 = img['uri'].partition(',')
            if ';base64' in hdr:
                raw = base64.b64decode(b64)
            if not mime and ':' in hdr:
                mime = hdr.split(':', 1)[1].split(';', 1)[0]
        w, h = parse_image_dimensions(raw)
        out.append({'index': idx, 'mime': mime, 'raw': raw, 'width': w, 'height': h})
    return out


class _UnionFind:
    """Compact path-compressed union-find for spatial island detection."""

    def __init__(self, n):
        self.parent = list(range(n))

    def find(self, x):
        p = self.parent
        while p[x] != x:
            p[x] = p[p[x]]
            x = p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            if ra < rb:
                self.parent[rb] = ra
            else:
                self.parent[ra] = rb


def inspect_mesh_quality(gltf, bin_data, min_y, max_y):
    """
    Single-pass geometric & UV quality inspection on non-outline, non-sword meshes:
    - Face winding consistency (geometric normal vs vertex normal + signed volume)
    - Spatial-welded connected islands (0.5mm weld prevents UV-seam false positives)
    - UV coverage, degenerate UV tris, OOB UV verts, and upper-head UV sample coords
    """
    valid_tris = 0
    degen_tris = 0
    inv_normal_tris = 0
    signed_vol = 0.0
    has_normals = False

    has_uv = False
    uv_area_sum = 0.0
    degen_uv_tris = 0
    uv_tris_total = 0
    oob_uv_verts = 0
    total_uv_verts = 0
    face_uvs = []
    face_y_lo = min_y + 0.78 * max(1e-4, max_y - min_y)

    weld_map = {}
    weld_tris = []

    for m in gltf.get('meshes', []):
        low = m.get('name', '').lower()
        if 'sword' in low or 'weapon' in low or 'outline' in low:
            continue
        for pr in m.get('primitives', []):
            attrs = pr.get('attributes', {})
            if 'POSITION' not in attrs:
                continue
            pos = read_accessor_tuples(gltf, bin_data, attrs['POSITION'])
            nrm = read_accessor_tuples(gltf, bin_data, attrs['NORMAL']) if 'NORMAL' in attrs else None
            uvs = read_accessor_tuples(gltf, bin_data, attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs else None
            if nrm is not None:
                has_normals = True
            if uvs is not None:
                has_uv = True
                total_uv_verts += len(uvs)
                for u, v in uvs:
                    if u < -0.05 or u > 1.05 or v < -0.05 or v > 1.05:
                        oob_uv_verts += 1

            # Spatial weld at 0.5mm resolution so UV/normal splits don't fragment islands
            local_weld = [0] * len(pos)
            for vi, (px, py, pz) in enumerate(pos):
                key = (round(px * 2000), round(py * 2000), round(pz * 2000))
                wid = weld_map.get(key)
                if wid is None:
                    wid = len(weld_map)
                    weld_map[key] = wid
                local_weld[vi] = wid

            if 'indices' in pr and pr['indices'] is not None:
                indices = [t[0] for t in read_accessor_tuples(gltf, bin_data, pr['indices'])]
            else:
                indices = list(range(len(pos)))

            for ti in range(0, len(indices) - 2, 3):
                i0, i1, i2 = indices[ti], indices[ti + 1], indices[ti + 2]
                weld_tris.append((local_weld[i0], local_weld[i1], local_weld[i2]))

                x0, y0, z0 = pos[i0]
                x1, y1, z1 = pos[i1]
                x2, y2, z2 = pos[i2]
                ax, ay, az = x1 - x0, y1 - y0, z1 - z0
                bx, by, bz = x2 - x0, y2 - y0, z2 - z0
                fx = ay * bz - az * by
                fy = az * bx - ax * bz
                fz = ax * by - ay * bx
                flen = math.sqrt(fx * fx + fy * fy + fz * fz)

                cx12 = y1 * z2 - z1 * y2
                cy12 = z1 * x2 - x1 * z2
                cz12 = x1 * y2 - y1 * x2
                signed_vol += (x0 * cx12 + y0 * cy12 + z0 * cz12) / 6.0

                if flen < 1e-10:
                    degen_tris += 1
                else:
                    valid_tris += 1
                    if nrm is not None:
                        nx = nrm[i0][0] + nrm[i1][0] + nrm[i2][0]
                        ny = nrm[i0][1] + nrm[i1][1] + nrm[i2][1]
                        nz = nrm[i0][2] + nrm[i1][2] + nrm[i2][2]
                        nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
                        if nlen > 1e-10:
                            dot = (fx * nx + fy * ny + fz * nz) / (flen * nlen)
                            if dot < -0.1:
                                inv_normal_tris += 1

                if uvs is not None:
                    uv_tris_total += 1
                    u0, v0 = uvs[i0]
                    u1, v1 = uvs[i1]
                    u2, v2 = uvs[i2]
                    ua = 0.5 * abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0))
                    uv_area_sum += ua
                    if ua < 1e-8:
                        degen_uv_tris += 1
                    if (y0 + y1 + y2) / 3.0 >= face_y_lo:
                        face_uvs.append(((u0 + u1 + u2) / 3.0, (v0 + v1 + v2) / 3.0))

    # Connected spatial islands via union-find
    uf = _UnionFind(len(weld_map))
    for w0, w1, w2 in weld_tris:
        uf.union(w0, w1)
        uf.union(w0, w2)

    island_tris = {}
    for w0, _, _ in weld_tris:
        root = uf.find(w0)
        island_tris[root] = island_tris.get(root, 0) + 1

    sizes = sorted(island_tris.values(), reverse=True)
    micro_sizes = [s for s in sizes if s < 30]
    inv_pct = (inv_normal_tris / valid_tris * 100.0) if valid_tris else 0.0
    degen_uv_pct = (degen_uv_tris / uv_tris_total * 100.0) if uv_tris_total else 0.0
    oob_uv_pct = (oob_uv_verts / total_uv_verts * 100.0) if total_uv_verts else 0.0

    return {
        'valid_tris': valid_tris,
        'degen_tris': degen_tris,
        'has_normals': has_normals,
        'inv_normal_tris': inv_normal_tris,
        'inv_normal_pct': round(inv_pct, 3),
        'signed_vol': round(signed_vol, 4),
        'total_islands': len(sizes),
        'largest_island_tris': sizes[0] if sizes else 0,
        'micro_shards': len(micro_sizes),
        'micro_shard_tris': sum(micro_sizes),
        'has_uv': has_uv,
        'uv_coverage': round(uv_area_sum, 4),
        'degen_uv_tris': degen_uv_tris,
        'degen_uv_pct': round(degen_uv_pct, 3),
        'oob_uv_verts': oob_uv_verts,
        'oob_uv_pct': round(oob_uv_pct, 3),
        'face_uvs': face_uvs,
    }


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


# v2/js/glbhero.js:123 sets emissiveIntensity = 0.14 (emissive = 0xffffff * phys.map)
# v2/js/glbhero.js:162-163 checks cLum >= 0.18 on totalEmissiveRadiance (= 0.14 * linear texel)
RUNTIME_EMISSIVE_INTENSITY = 0.14
RUNTIME_SKIN_LUM_MIN = 0.18


def _tex_image_source(tex):
    src = tex.get('source')
    if src is None:
        src = tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source')
    return 0 if src is None else int(src)


def inspect_skin_tone_safety(gltf, images, face_uvs, has_separate_head):
    """
    Audit BaseColor pixels in the upper head/face region against glbhero.js:121-123,161-167
    runtime uCloakTint skin protection: cLum on (emissiveIntensity * linear_texel) >= 0.18
    and R >= 1.07*G, G >= 1.12*B.
    Returns (status, detail, measured_bool).
    """
    if has_separate_head:
        return 'PASS', 'separate head mesh bypasses uCloakTint (glbhero.js:157)', True
    if not face_uvs:
        return 'WARN', 'no upper-head UV coordinates available for skin-tone audit', True

    # Resolve primary BaseColor image index via material[0] -> textures -> images
    img_idx = 0
    mats = gltf.get('materials', [])
    texs = gltf.get('textures', [])
    if mats:
        bc_tex = mats[0].get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if bc_tex and 0 <= bc_tex.get('index', -1) < len(texs):
            img_idx = _tex_image_source(texs[bc_tex['index']])
    if not images or img_idx >= len(images) or not images[img_idx]['raw']:
        return 'WARN', 'no embedded BaseColor bytes for skin-tone audit', True

    try:
        from PIL import Image  # optional dependency (present in Colab / venv)
    except ImportError:
        return 'SKIP', 'Pillow unavailable; install PIL for pixel skin-tone check', False

    im = Image.open(io.BytesIO(images[img_idx]['raw'])).convert('RGB')
    w, h = im.size
    px = im.load()
    warm_cnt = 0
    runtime_skin_cnt = 0
    for u, v in face_uvs:
        ix = max(0, min(w - 1, int(u * w)))
        iy = max(0, min(h - 1, int(v * h)))
        sr, sg, sb = px[ix, iy]
        r = _srgb_to_linear(sr / 255.0)
        g = _srgb_to_linear(sg / 255.0)
        b = _srgb_to_linear(sb / 255.0)
        if r >= g * 1.07 and g >= b * 1.12:
            warm_cnt += 1
            c_lum_runtime = RUNTIME_EMISSIVE_INTENSITY * (0.299 * r + 0.587 * g + 0.114 * b)
            if c_lum_runtime >= RUNTIME_SKIN_LUM_MIN:
                runtime_skin_cnt += 1

    total = len(face_uvs)
    warm_pct = warm_cnt / total * 100.0
    runtime_skin_pct = runtime_skin_cnt / total * 100.0
    if runtime_skin_cnt == 0:
        return (
            'WARN',
            f'runtime isSkin unreachable at emissiveIntensity {RUNTIME_EMISSIVE_INTENSITY:.2f} - glbhero.js:163 needs coordinator fix (texel warm_sep={warm_pct:.1f}%)',
            True,
        )
    if runtime_skin_pct >= 5.0:
        return 'PASS', f'runtime_skin={runtime_skin_pct:.1f}%, warm_sep={warm_pct:.1f}% ({total} face tris)', True
    return 'WARN', f'low runtime skin protection ({runtime_skin_pct:.1f}% protected, {warm_pct:.1f}% warm); cloak tint may bleed onto face', True


def validate_glb(glb_path, max_tris=24000, max_mb=2.5, strict=False):
    """Run all 12+ runtime and Free-Tripo quality gates and return structured report dict."""
    gates = []
    warnings = []
    failures = []

    def record(status, label, detail):
        if strict and status == 'WARN':
            status = 'FAIL'
        gates.append({'name': label, 'status': status, 'detail': detail})
        if status == 'WARN':
            warnings.append({'name': label, 'detail': detail})
        elif status == 'FAIL':
            failures.append({'name': label, 'detail': detail})

    def check(ok, label, detail, warn_only=False):
        status = 'PASS' if ok else ('WARN' if warn_only else 'FAIL')
        record(status, label, detail)

    if not os.path.isfile(glb_path):
        record('FAIL', 'GLB Format', f'File not found: {glb_path}')
        return {
            'version': VALIDATOR_VERSION,
            'file': glb_path,
            'summary': {'pass': 0, 'warn': 0, 'skip': 0, 'fail': 1, 'tris': 0, 'size_mb': 0.0},
            'gates': gates,
            'warnings': warnings,
            'failures': failures,
        }

    try:
        gltf, bin_data, _ = load_glb_chunks(glb_path)
    except Exception as e:
        record('FAIL', 'GLB Format', f'GLB Parse error: {e}')
        return {
            'version': VALIDATOR_VERSION,
            'file': glb_path,
            'summary': {'pass': 0, 'warn': 0, 'skip': 0, 'fail': 1, 'tris': 0, 'size_mb': 0.0},
            'gates': gates,
            'warnings': warnings,
            'failures': failures,
        }

    check(True, 'GLB Format', 'glTF 2.0 binary valid')

    # 1. File size
    size_mb = os.path.getsize(glb_path) / (1024 * 1024)
    check(size_mb <= max_mb, 'File Size', f'{size_mb:.2f} MB (limit {max_mb:.2f} MB)', warn_only=(size_mb <= 3.5))

    # 2. Meshes & Triangles & First Body Mesh & Weaponless contract
    meshes = gltf.get('meshes', [])
    accessors = gltf.get('accessors', [])
    total_tris = 0
    body_meshes = []
    embedded_swords = []
    has_separate_head = False
    min_y, max_y = float('inf'), float('-inf')
    min_x, max_x = float('inf'), float('-inf')

    for m in meshes:
        mname = m.get('name', '')
        m_tris = 0
        for p in m.get('primitives', []):
            idx = p.get('indices')
            pos = p.get('attributes', {}).get('POSITION')
            if idx is not None:
                m_tris += accessors[idx]['count'] // 3
            elif pos is not None:
                m_tris += accessors[pos]['count'] // 3
            if pos is not None:
                acc = accessors[pos]
                if 'min' in acc and 'max' in acc and len(acc['min']) >= 3:
                    min_x = min(min_x, acc['min'][0])
                    max_x = max(max_x, acc['max'][0])
                    min_y = min(min_y, acc['min'][1])
                    max_y = max(max_y, acc['max'][1])
        total_tris += m_tris
        low = mname.lower()
        if 'sword' in low or 'weapon' in low:
            embedded_swords.append(mname)
        elif 'outline' not in low:
            if 'head' in low:
                has_separate_head = True
            body_meshes.append((mname, m_tris))

    check(0 < total_tris <= max_tris, 'Triangle Budget', f'{total_tris:,} tris (limit {max_tris:,})')
    check(len(body_meshes) >= 1, 'Body Mesh Contract', f'bodyMeshes[0]={body_meshes[0] if body_meshes else None}, count={len(body_meshes)}')
    if body_meshes:
        first_name = body_meshes[0][0].lower()
        check('head' not in first_name, 'Height Measure Guard', f'bodyMeshes[0]="{body_meshes[0][0]}" (must not be head-only mesh)')
    check(len(embedded_swords) == 0, 'Weaponless Mesh Contract', 'clean (external hero_jade_dao.glb)' if not embedded_swords else f'embedded={embedded_swords}', warn_only=True)

    # 3. Bounding box & T-Pose Wingspan Ratio (glTF Y-up height)
    if max_y > min_y:
        height = max_y - min_y
        width = max_x - min_x
        aspect = width / max(1e-4, height)
        check(1.4 <= height <= 2.5, 'Bounding Box Height', f'Y-span={height:.3f}m, X-span={width:.3f}m (expected 1.4~2.5m)')
        check(0.72 <= aspect <= 1.12, 'T-Pose Wingspan Ratio', f'X/Y={aspect:.3f} (expected 0.72~1.12)')
    else:
        check(False, 'Bounding Box Height', 'Could not read POSITION min/max')

    # 4. Bones & hand_r contract
    nodes = gltf.get('nodes', [])
    skins = gltf.get('skins', [])
    joint_names = set()
    for s in skins:
        for j in s.get('joints', []):
            if 0 <= j < len(nodes):
                joint_names.add(nodes[j].get('name', ''))

    check('hand_r' in joint_names, 'Weapon Anchor Bone (hand_r)', f'found={("hand_r" in joint_names)}, total_joints={len(joint_names)}')
    missing_bones = [b for b in REQUIRED_CORE_BONES if b not in joint_names]
    check(len(missing_bones) == 0, 'Core 15 Bones', 'all present' if not missing_bones else f'missing={missing_bones}')

    # 5. Outer-arm torso/pelvis weight bleed guard (catches shoulder spikes!)
    bleed_cnt, bleed_samples = inspect_outer_arm_bleed(gltf, bin_data)
    check(
        bleed_cnt == 0,
        'Outer-Arm Spine/Pelvis Bleed Guard',
        '0 spiked arm vertices' if bleed_cnt == 0 else f'{bleed_cnt} outer-arm verts bound to spine/pelvis: {bleed_samples}',
    )

    # 6. Animations contract
    anims = gltf.get('animations', [])
    anim_dur = {}
    for a in anims:
        nm = a.get('name', '')
        dur = 0.0
        for s in a.get('samplers', []):
            acc = accessors[s['input']]
            if acc.get('max'):
                dur = max(dur, float(acc['max'][0]))
        anim_dur[nm] = dur

    missing_anims = [a for a in REQUIRED_ANIMS if a not in anim_dur or anim_dur[a] <= 0.0]
    check(
        len(missing_anims) == 0,
        'Combat Animations (8 M2M clips)',
        f'{len(anims)} clips present' if not missing_anims else f'missing/empty={missing_anims}',
    )

    # 7. Materials & WebP texture check
    mats = gltf.get('materials', [])
    imgs = gltf.get('images', [])
    check(len(mats) == 1, 'Single Material Contract (glbhero.js)', f'{len(mats)} material(s) (1 required per mesh)', warn_only=(len(mats) <= 2))
    non_webp = [i.get('mimeType') for i in imgs if i.get('mimeType') != 'image/webp']
    check(len(imgs) >= 1 and len(non_webp) == 0, 'WebP Textures', f'{len(imgs)} images, non_webp={non_webp}')

    # 8. v3.0 Quality Gates: winding/normals, micro-shards, UVs, BaseColor resolution, skin safety
    mq = inspect_mesh_quality(gltf, bin_data, min_y if max_y > min_y else 0.0, max_y if max_y > min_y else 1.7)

    inv_pct = mq['inv_normal_pct']
    vol = mq['signed_vol']
    winding_hard_fail = (not mq['has_normals']) or inv_pct > 10.0 or (vol < -0.02 and inv_pct > 5.0)
    winding_ok = mq['has_normals'] and inv_pct <= 2.0 and vol >= -0.005
    check(
        winding_ok,
        'Face Winding & Normal Consistency',
        f'inv_normals={inv_pct:.2f}% ({mq["inv_normal_tris"]}/{mq["valid_tris"]}), signed_vol={vol:+.4f}, degen={mq["degen_tris"]}',
        warn_only=(not winding_hard_fail),
    )

    shards = mq['micro_shards']
    shard_tris = mq['micro_shard_tris']
    islands = mq['total_islands']
    island_hard_fail = shards >= 4 or shard_tris > 150
    island_ok = shards == 0 and 1 <= islands <= 3
    check(
        island_ok,
        'Floating Island / Micro-Shard Guard',
        f'islands={islands} (largest={mq["largest_island_tris"]:,} tris), micro_shards(<30t)={shards} ({shard_tris} tris)',
        warn_only=(not island_hard_fail),
    )

    uv_hard_fail = (not mq['has_uv']) or mq['uv_coverage'] < 0.05 or mq['degen_uv_pct'] > 15.0
    uv_ok = mq['has_uv'] and mq['uv_coverage'] >= 0.15 and mq['degen_uv_pct'] <= 5.0 and mq['oob_uv_pct'] <= 2.0
    check(
        uv_ok,
        'UV Integrity & Coverage',
        f'coverage={mq["uv_coverage"]:.3f}, degen_uv={mq["degen_uv_pct"]:.2f}%, oob_uv={mq["oob_uv_pct"]:.2f}%',
        warn_only=(not uv_hard_fail),
    )

    parsed_imgs = extract_embedded_images(gltf, bin_data)
    base_w, base_h, base_kb = 0, 0, 0.0
    if parsed_imgs:
        bc_img_idx = 0
        texs = gltf.get('textures', [])
        if mats:
            bc_tex = mats[0].get('pbrMetallicRoughness', {}).get('baseColorTexture')
            if bc_tex and 0 <= bc_tex.get('index', -1) < len(texs):
                bc_img_idx = _tex_image_source(texs[bc_tex['index']])
        if not (0 <= bc_img_idx < len(parsed_imgs)):
            bc_img_idx = 0
        base_w, base_h = parsed_imgs[bc_img_idx]['width'], parsed_imgs[bc_img_idx]['height']
        base_kb = len(parsed_imgs[bc_img_idx]['raw']) / 1024.0
    res_hard_fail = (base_w == 0 or base_h == 0 or min(base_w, base_h) < 512)
    res_ok = (1024 <= min(base_w, base_h) and max(base_w, base_h) <= 2048 and base_kb <= 1800.0)
    check(
        res_ok,
        'BaseColor Resolution & WebP Efficiency',
        f'{base_w}x{base_h}, {base_kb:.1f} KB' if base_w else 'unreadable image dimensions',
        warn_only=(not res_hard_fail),
    )

    skin_status, skin_detail, skin_measured = inspect_skin_tone_safety(gltf, parsed_imgs, mq['face_uvs'], has_separate_head)
    record(skin_status, 'uCloakTint Skin-Tone Protection', skin_detail)

    pass_cnt = sum(1 for g in gates if g['status'] == 'PASS')
    skip_cnt = sum(1 for g in gates if g['status'] == 'SKIP')
    return {
        'version': VALIDATOR_VERSION,
        'file': glb_path,
        'summary': {
            'pass': pass_cnt,
            'warn': len(warnings),
            'skip': skip_cnt,
            'fail': len(failures),
            'tris': total_tris,
            'size_mb': round(size_mb, 3),
            'bones': len(joint_names),
            'anims': len(anims),
            'islands': islands,
            'micro_shards': shards,
            'inverted_normal_pct': inv_pct,
            'uv_coverage': mq['uv_coverage'],
            'degen_uv_pct': mq['degen_uv_pct'],
            'basecolor_res': [base_w, base_h],
            'skin_audit_measured': skin_measured,
        },
        'gates': gates,
        'warnings': warnings,
        'failures': failures,
    }


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='replace')
    parser = argparse.ArgumentParser(description='Validate hero.glb against blind-swordsman-proto runtime contracts')
    parser.add_argument('glb_path', help='Path to hero GLB file')
    parser.add_argument('--max-tris', type=int, default=24000, help='Maximum triangle budget (default: 24000)')
    parser.add_argument('--max-mb', type=float, default=2.5, help='Maximum file size in MB (default: 2.5)')
    parser.add_argument('--json', action='store_true', help='Emit structured JSON scorecard to stdout')
    parser.add_argument('--strict', action='store_true', help='Treat quality WARN gates as FAIL (SKIP never fails)')
    args = parser.parse_args()

    report = validate_glb(args.glb_path, max_tris=args.max_tris, max_mb=args.max_mb, strict=args.strict)

    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        for g in report['gates']:
            print(f"[{g['status']}] {g['name']}: {g['detail']}")
        print('-' * 60)
        s = report['summary']
        print(f"Summary: {s['fail']} FAIL, {s['warn']} WARN, {s['skip']} SKIP ({s['pass']} PASS)")

    return 1 if report['summary']['fail'] else 0


if __name__ == '__main__':
    sys.exit(main())
