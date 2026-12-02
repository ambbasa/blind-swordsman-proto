#!/usr/bin/env python3
"""
scripts/validate_hero_glb.py (v2.1 — 12-Gate Runtime & Rig Validator)
심안: 묵검 주인공 GLB(v2/assets/models/hero.glb) 런타임 계약 및 리깅 무결성 자동 검증기.

v2.1 추가 게이트:
  - Gate 11: T-Pose Wingspan Ratio (X-span / Y-span in [0.72, 1.12]) — 박쥐 날개/미리프트 A-포즈 검출
  - Gate 12: Outer-Arm Torso/Pelvis Bleed Guard — 양팔 외곽(|x|>0.25, y>1.20) 정점의
             pelvis/thigh/spine_01~03 오배정 스파이크(어깨 수평 뿔 등) 원천 검출

사용법:
  python3 scripts/validate_hero_glb.py v2/assets/models/hero.glb
  python3 scripts/validate_hero_glb.py path/to/new_hero.glb --max-tris 24000 --max-mb 2.5
"""
import argparse
import json
import os
import struct
import sys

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
                gx, gy, gz = p
                if abs(gx) > 0.26 and gy > 1.20:
                    forbid_w = 0.0
                    for j_i, w_v in zip(jt, wt):
                        if w_v > 1e-4 and joint_name_by_idx.get(j_i, '') in FORBIDDEN_OUTER_ARM_BONES:
                            forbid_w += w_v
                    if forbid_w > 0.35:
                        bad_verts.append((vi, round(gx, 3), round(gy, 3), round(forbid_w, 3)))
    return len(bad_verts), bad_verts[:5]


def main():
    parser = argparse.ArgumentParser(description='Validate hero.glb against blind-swordsman-proto runtime contracts')
    parser.add_argument('glb_path', help='Path to hero GLB file')
    parser.add_argument('--max-tris', type=int, default=24000, help='Maximum triangle budget (default: 24000)')
    parser.add_argument('--max-mb', type=float, default=2.5, help='Maximum file size in MB (default: 2.5)')
    args = parser.parse_args()

    if not os.path.isfile(args.glb_path):
        print(f'[FAIL] File not found: {args.glb_path}')
        return 1

    fails = []
    warns = []

    def check(ok, label, detail, warn_only=False):
        if ok:
            print(f'[PASS] {label}: {detail}')
        elif warn_only:
            warns.append((label, detail))
            print(f'[WARN] {label}: {detail}')
        else:
            fails.append((label, detail))
            print(f'[FAIL] {label}: {detail}')

    try:
        gltf, bin_data, _ = load_glb_chunks(args.glb_path)
    except Exception as e:
        print(f'[FAIL] GLB Parse: {e}')
        return 1

    check(True, 'GLB Format', 'glTF 2.0 binary valid')

    # 1. File size
    size_mb = os.path.getsize(args.glb_path) / (1024 * 1024)
    check(size_mb <= args.max_mb, 'File Size', f'{size_mb:.2f} MB (limit {args.max_mb:.2f} MB)', warn_only=(size_mb <= 3.5))

    # 2. Meshes & Triangles & First Body Mesh & Weaponless contract
    meshes = gltf.get('meshes', [])
    accessors = gltf.get('accessors', [])
    total_tris = 0
    body_meshes = []
    embedded_swords = []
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
            body_meshes.append((mname, m_tris))

    check(total_tris > 0 and total_tris <= args.max_tris, 'Triangle Budget', f'{total_tris:,} tris (limit {args.max_tris:,})')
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

    print('-' * 60)
    print(f'Summary: {len(fails)} FAIL, {len(warns)} WARN')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
