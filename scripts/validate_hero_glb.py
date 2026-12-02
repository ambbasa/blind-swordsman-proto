#!/usr/bin/env python3
"""
scripts/validate_hero_glb.py
심안: 묵검 주인공 GLB(v2/assets/models/hero.glb) 런타임 계약 자동 검증기.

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


def load_glb_json(path):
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
    return gltf, total_len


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
        gltf, _ = load_glb_json(args.glb_path)
    except Exception as e:
        print(f'[FAIL] GLB Parse: {e}')
        return 1

    check(True, 'GLB Format', 'glTF 2.0 binary valid')

    # 1. File size
    size_mb = os.path.getsize(args.glb_path) / (1024 * 1024)
    check(size_mb <= args.max_mb, 'File Size', f'{size_mb:.2f} MB (limit {args.max_mb:.2f} MB)', warn_only=(size_mb <= 3.5))

    # 2. Meshes & Triangles & First Body Mesh contract
    meshes = gltf.get('meshes', [])
    accessors = gltf.get('accessors', [])
    total_tris = 0
    body_meshes = []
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
        if 'outline' not in low and 'sword' not in low:
            body_meshes.append((mname, m_tris))

    check(total_tris > 0 and total_tris <= args.max_tris, 'Triangle Budget', f'{total_tris:,} tris (limit {args.max_tris:,})')
    check(len(body_meshes) >= 1, 'Body Mesh Contract', f'bodyMeshes[0]={body_meshes[0] if body_meshes else None}, count={len(body_meshes)}')
    if body_meshes:
        first_name = body_meshes[0][0].lower()
        check('head' not in first_name, 'Height Measure Guard', f'bodyMeshes[0]="{body_meshes[0][0]}" (must not be head-only mesh)')

    # 3. Bounding box sanity (glTF Y-up height)
    if max_y > min_y:
        height = max_y - min_y
        width = max_x - min_x
        check(0.5 <= height <= 5.0, 'Bounding Box Height', f'Y-span={height:.3f}m, X-span={width:.3f}m (expected 0.5~5.0m)', warn_only=True)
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

    # 5. Animations contract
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

    # 6. Materials & WebP texture check
    mats = gltf.get('materials', [])
    imgs = gltf.get('images', [])
    check(len(mats) <= 6, 'Material Count', f'{len(mats)} materials (recommended <= 6)', warn_only=True)
    non_webp = [i.get('mimeType') for i in imgs if i.get('mimeType') != 'image/webp']
    check(len(imgs) >= 1 and len(non_webp) == 0, 'WebP Textures', f'{len(imgs)} images, non_webp={non_webp}', warn_only=(len(imgs) >= 1))

    print('-' * 60)
    print(f'Summary: {len(fails)} FAIL, {len(warns)} WARN')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
