#!/usr/bin/env python3
"""
scripts/blender/convert_charakuru_hero.py

Charakuru(+Tripo P2.0)로 생성한 주인공 VRM/GLB를
'심안: 묵검(blind-swordsman-proto)' 런타임 계약(v2/assets/models/hero.glb)에 맞게
자동 변환하는 Blender CLI 파이프라인 스크립트.

주요 기능:
  1. 기존 v2/assets/models/hero.glb를 도너(Donor)로 임포트해
     66본 hero_Armature + 8개 전투 액션(M2M_Idle/Walk/Slash1~3/Dodge/Block/Hit) 보존
  2. Charakuru 출력(.vrm / .glb) 임포트 (VRM Add-on 없이 glTF 2.0 경로로 직접 임포트,
     구버전 Blender에서도 EXT_texture_webp 자동 폴백 지원)
  3. 아웃라인/더미/중복 검 메시 제거 및 단일 Hero_Body 메시 통합
  4. VRM 0.x(J_Bip_*) / VRM 1.0(camelCase) / Mixamo 버텍스 그룹을
     hero_Armature 66본 이름으로 자동 리매핑
  5. SpringBone(옷자락·머리카락) 등 미매핑 본의 웨이트를
     가장 가까운 매핑 가능 조상 본으로 합산 병합(붕 뜸 방지)
  6. 도너 Hero_Body 높이·발바닥(Z=0) 기준 정밀 스케일/원점 정렬
  7. 선택적 --transfer-weights 옵션으로 도너 메시 표면 웨이트 보강
  8. 폴리곤 예산(--max-tris) 제어, BaseColor 텍스처(--tex-size) 리사이즈,
     glbhero.js 2단 하드 툰 셰이더 최적화 PBR 정리 후 WebP GLB 내보내기

사용 예시:
  blender --background --python scripts/blender/convert_charakuru_hero.py -- \\
    --input /path/to/hero_charakuru.vrm \\
    --donor v2/assets/models/hero.glb \\
    --output v2/assets/models/hero.glb \\
    --max-tris 21000 \\
    --tex-size 2048 \\
    --backup
"""

import argparse
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile

import bpy
from mathutils import Vector


# ---------------------------------------------------------------------------
# 1. VRM 0.x / VRM 1.0 / Mixamo -> hero_Armature(66본) 매핑 테이블
# ---------------------------------------------------------------------------
CORE_BONE_ALIASES = {
    'pelvis': ['hips', 'j_bip_c_hips', 'mixamorig:hips', 'pelvis', 'root_hips'],
    'spine_01': ['spine', 'j_bip_c_spine', 'mixamorig:spine', 'spine_01', 'spine1'],
    'spine_02': ['chest', 'j_bip_c_chest', 'mixamorig:spine1', 'spine_02', 'spine2'],
    'spine_03': ['upperchest', 'j_bip_c_upperchest', 'mixamorig:spine2', 'spine_03', 'spine3'],
    'neck_01': ['neck', 'j_bip_c_neck', 'mixamorig:neck', 'neck_01'],
    'head': ['head', 'j_bip_c_head', 'mixamorig:head', 'head_01'],
    'clavicle_l': ['leftshoulder', 'j_bip_l_shoulder', 'mixamorig:leftshoulder', 'clavicle_l', 'shoulder_l'],
    'upperarm_l': ['leftupperarm', 'j_bip_l_upperarm', 'mixamorig:leftarm', 'upperarm_l', 'upper_arm_l'],
    'lowerarm_l': ['leftlowerarm', 'j_bip_l_lowerarm', 'mixamorig:leftforearm', 'lowerarm_l', 'lower_arm_l'],
    'hand_l': ['lefthand', 'j_bip_l_hand', 'mixamorig:lefthand', 'hand_l'],
    'clavicle_r': ['rightshoulder', 'j_bip_r_shoulder', 'mixamorig:rightshoulder', 'clavicle_r', 'shoulder_r'],
    'upperarm_r': ['rightupperarm', 'j_bip_r_upperarm', 'mixamorig:rightarm', 'upperarm_r', 'upper_arm_r'],
    'lowerarm_r': ['rightlowerarm', 'j_bip_r_lowerarm', 'mixamorig:rightforearm', 'lowerarm_r', 'lower_arm_r'],
    'hand_r': ['righthand', 'j_bip_r_hand', 'mixamorig:righthand', 'hand_r'],
    'thigh_l': ['leftupperleg', 'j_bip_l_upperleg', 'mixamorig:leftupleg', 'thigh_l', 'upper_leg_l'],
    'calf_l': ['leftlowerleg', 'j_bip_l_lowerleg', 'mixamorig:leftleg', 'calf_l', 'lower_leg_l'],
    'foot_l': ['leftfoot', 'j_bip_l_foot', 'mixamorig:leftfoot', 'foot_l'],
    'ball_l': ['lefttoes', 'j_bip_l_toebase', 'mixamorig:lefttoebase', 'ball_l', 'toe_l'],
    'thigh_r': ['rightupperleg', 'j_bip_r_upperleg', 'mixamorig:rightupleg', 'thigh_r', 'upper_leg_r'],
    'calf_r': ['rightlowerleg', 'j_bip_r_lowerleg', 'mixamorig:rightleg', 'calf_r', 'lower_leg_r'],
    'foot_r': ['rightfoot', 'j_bip_r_foot', 'mixamorig:rightfoot', 'foot_r'],
    'ball_r': ['righttoes', 'j_bip_r_toebase', 'mixamorig:righttoebase', 'ball_r', 'toe_r'],
}

FINGER_NAMES = [
    ('thumb', ['thumb']),
    ('index', ['index']),
    ('middle', ['middle']),
    ('ring', ['ring']),
    ('pinky', ['little', 'pinky']),
]
FINGER_SEGS = [
    ('01', ['proximal', 'metacarpal', '1']),
    ('02', ['intermediate', '2']),
    ('03', ['distal', '3']),
]


def build_alias_lookup():
    lookup = {}
    for target, aliases in CORE_BONE_ALIASES.items():
        lookup[target.lower()] = target
        for a in aliases:
            lookup[a.lower()] = target
            lookup[re.sub(r'[^a-z0-9]', '', a.lower())] = target

    for side_short, side_full, side_vroid in [('l', 'left', 'l'), ('r', 'right', 'r')]:
        for target_f, src_fs in FINGER_NAMES:
            for seg_num, seg_aliases in FINGER_SEGS:
                target_bone = f'{target_f}_{seg_num}_{side_short}'
                lookup[target_bone] = target_bone
                for sf in src_fs:
                    for sa in seg_aliases:
                        candidates = [
                            f'{side_full}{sf}{sa}',
                            f'j_bip_{side_vroid}_{sf}{sa}',
                            f'mixamorig:{side_full}hand{sf}{sa}',
                            f'{sf}_{seg_num}_{side_short}',
                        ]
                        for c in candidates:
                            lookup[c.lower()] = target_bone
                            lookup[re.sub(r'[^a-z0-9]', '', c.lower())] = target_bone
    return lookup


ALIAS_LOOKUP = build_alias_lookup()


def map_bone_name(raw_name, donor_bone_names):
    if raw_name in donor_bone_names:
        return raw_name
    low = raw_name.lower()
    if low in ALIAS_LOOKUP and ALIAS_LOOKUP[low] in donor_bone_names:
        return ALIAS_LOOKUP[low]
    norm = re.sub(r'[^a-z0-9]', '', low)
    if norm in ALIAS_LOOKUP and ALIAS_LOOKUP[norm] in donor_bone_names:
        return ALIAS_LOOKUP[norm]
    return None


def parse_args():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []

    p = argparse.ArgumentParser(description='Convert Charakuru VRM/GLB to blind-swordsman-proto hero.glb')
    p.add_argument('--input', required=True, help='Path to Charakuru output .vrm or .glb')
    p.add_argument('--donor', default='v2/assets/models/hero.glb', help='Existing hero.glb donor (66 bones + 8 M2M anims)')
    p.add_argument('--output', default='v2/assets/models/hero.glb', help='Output GLB path')
    p.add_argument('--max-tris', type=int, default=21000, help='Maximum triangle budget for Hero_Body (default: 21000)')
    p.add_argument('--tex-size', type=int, default=2048, help='Max BaseColor texture dimension (default: 2048)')
    p.add_argument('--rotate-z', type=float, default=0.0, help='Manual Z rotation in degrees if model faces backward (0 or 180)')
    p.add_argument('--transfer-weights', action='store_true', help='Fallback/blend skin weights from donor Hero_Body via DataTransfer')
    p.add_argument('--backup', action='store_true', help='Backup existing output file to <output>.bak before overwriting')
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def strip_webp_extension_to_temp_glb(src_path):
    """구버전 Blender(<3.6)에서 EXT_texture_webp GLB를 임포트할 때 안전하게 폴백하는 임시 GLB 생성."""
    with open(src_path, 'rb') as f:
        header = f.read(12)
        magic, version, _ = struct.unpack('<4sII', header)
        if magic != b'glTF':
            raise ValueError(f'Not a GLB file: {src_path}')
        clen, ctype = struct.unpack('<I4s', f.read(8))
        gltf = json.loads(f.read(clen).decode('utf-8'))
        rest = f.read()

    for key in ('extensionsUsed', 'extensionsRequired'):
        if key in gltf:
            gltf[key] = [e for e in gltf[key] if e != 'EXT_texture_webp']
            if not gltf[key]:
                del gltf[key]
    for tex in gltf.get('textures', []):
        exts = tex.get('extensions')
        if exts and 'EXT_texture_webp' in exts:
            src_idx = exts['EXT_texture_webp'].get('source')
            if src_idx is not None and 'source' not in tex:
                tex['source'] = src_idx
            del exts['EXT_texture_webp']
            if not exts:
                del tex['extensions']

    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b' ' * pad
    total_len = 12 + 8 + len(json_bytes) + len(rest)

    fd, tmp_path = tempfile.mkstemp(suffix='.glb', prefix='charakuru_nowebp_')
    with os.fdopen(fd, 'wb') as out:
        out.write(struct.pack('<4sII', b'glTF', version, total_len))
        out.write(struct.pack('<I4s', len(json_bytes), b'JSON'))
        out.write(json_bytes)
        out.write(rest)
    return tmp_path


def import_gltf_safe(filepath):
    """VRM 및 WebP GLB를 Blender 버전(3.4~5.2) 무관하게 안전하게 임포트."""
    tmp_paths = []
    load_path = os.path.abspath(filepath)
    if load_path.lower().endswith('.vrm'):
        fd, tmp_vrm = tempfile.mkstemp(suffix='.glb', prefix='charakuru_vrm_')
        os.close(fd)
        shutil.copy2(load_path, tmp_vrm)
        tmp_paths.append(tmp_vrm)
        load_path = tmp_vrm

    before = set(bpy.data.objects)
    try:
        try:
            bpy.ops.import_scene.gltf(filepath=load_path)
        except RuntimeError as e:
            if 'EXT_texture_webp' in str(e):
                print('[Charakuru] Blender <3.6 detected: stripping EXT_texture_webp flag for import')
                tmp_nowebp = strip_webp_extension_to_temp_glb(load_path)
                tmp_paths.append(tmp_nowebp)
                bpy.ops.import_scene.gltf(filepath=tmp_nowebp)
            else:
                raise
    finally:
        for tp in tmp_paths:
            if os.path.exists(tp):
                os.remove(tp)

    after = set(bpy.data.objects)
    return list(after - before)


def world_bbox(objs):
    mins = Vector((float('inf'), float('inf'), float('inf')))
    maxs = Vector((float('-inf'), float('-inf'), float('-inf')))
    found = False
    for o in objs:
        if o.type != 'MESH':
            continue
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            mins.x = min(mins.x, w.x)
            mins.y = min(mins.y, w.y)
            mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x)
            maxs.y = max(maxs.y, w.y)
            maxs.z = max(maxs.z, w.z)
            found = True
    return (mins, maxs) if found else (Vector((0, 0, 0)), Vector((0, 0, 1)))


def merge_vertex_groups(mesh_obj, src_armature, donor_bone_names):
    """VRM/SpringBone 버텍스 그룹을 hero_Armature 66본으로 리매핑·병합."""
    parent_map = {}
    if src_armature and src_armature.type == 'ARMATURE':
        for b in src_armature.data.bones:
            parent_map[b.name] = b.parent.name if b.parent else None

    def resolve_target_bone(vg_name):
        direct = map_bone_name(vg_name, donor_bone_names)
        if direct:
            return direct
        cur = parent_map.get(vg_name)
        visited = {vg_name}
        while cur and cur not in visited:
            visited.add(cur)
            mapped = map_bone_name(cur, donor_bone_names)
            if mapped:
                return mapped
            cur = parent_map.get(cur)
        low = vg_name.lower()
        if any(k in low for k in ('hair', 'hat', 'ear', 'eye', 'face', 'brow', 'jaw', 'head')):
            return 'head'
        if any(k in low for k in ('coat', 'skirt', 'cloth', 'hem', 'ribbon', 'tail')):
            return 'pelvis'
        if any(k in low for k in ('sleeve', 'cuff')):
            return 'lowerarm_l' if ('l' in low or 'left' in low) else 'lowerarm_r'
        return 'spine_01'

    vg_idx_to_target = {}
    mapped_count = 0
    fallback_count = 0
    for vg in mesh_obj.vertex_groups:
        direct = map_bone_name(vg.name, donor_bone_names)
        if direct:
            vg_idx_to_target[vg.index] = direct
            mapped_count += 1
        else:
            vg_idx_to_target[vg.index] = resolve_target_bone(vg.name)
            fallback_count += 1

    print(f'[Charakuru] Vertex groups mapped: {mapped_count} direct, {fallback_count} merged to parent core bones')

    vert_weights = {}
    for v in mesh_obj.data.vertices:
        acc = {}
        for g in v.groups:
            tgt = vg_idx_to_target.get(g.group)
            if not tgt or g.weight <= 1e-5:
                continue
            acc[tgt] = acc.get(tgt, 0.0) + g.weight
        if acc:
            top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            s = sum(w for _, w in top4)
            if s > 1e-6:
                vert_weights[v.index] = [(k, w / s) for k, w in top4]

    mesh_obj.vertex_groups.clear()
    new_groups = {}
    for v_idx, pairs in vert_weights.items():
        for bname, w in pairs:
            if bname not in new_groups:
                new_groups[bname] = mesh_obj.vertex_groups.new(name=bname)
            new_groups[bname].add([v_idx], w, 'REPLACE')


def optimize_materials_and_textures(mesh_obj, max_tex_size):
    """MToon/PBR 머티리얼을 glbhero.js 2단 하드 툰 셰이더에 최적화된 PBR로 정리."""
    seen_images = set()
    for slot in mesh_obj.material_slots:
        mat = slot.material
        if not mat:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        base_img = None

        for node in nt.nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                base_img = node.image
                break

        if base_img and base_img.name not in seen_images:
            seen_images.add(base_img.name)
            w, h = base_img.size[0], base_img.size[1]
            if w > max_tex_size or h > max_tex_size:
                scale = max_tex_size / float(max(w, h))
                nw = max(64, int(round(w * scale)))
                nh = max(64, int(round(h * scale)))
                print(f'[Charakuru] Resizing texture {base_img.name}: {w}x{h} -> {nw}x{nh}')
                base_img.scale(nw, nh)
                base_img.pack()

        nt.nodes.clear()
        out_node = nt.nodes.new('ShaderNodeOutputMaterial')
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        if 'Roughness' in bsdf.inputs:
            bsdf.inputs['Roughness'].default_value = 0.92
        if 'Metallic' in bsdf.inputs:
            bsdf.inputs['Metallic'].default_value = 0.0
        nt.links.new(bsdf.outputs['BSDF'], out_node.inputs['Surface'])

        if base_img:
            tex_node = nt.nodes.new('ShaderNodeTexImage')
            tex_node.image = base_img
            nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])

        mat.blend_method = 'OPAQUE'
        mat.use_backface_culling = False


def decimate_if_needed(mesh_obj, max_tris):
    bpy.context.view_layer.objects.active = mesh_obj
    mesh_obj.select_set(True)
    mesh_obj.data.calc_loop_triangles()
    cur_tris = len(mesh_obj.data.loop_triangles)
    print(f'[Charakuru] Current Hero_Body triangles: {cur_tris:,} (budget: {max_tris:,})')
    if cur_tris <= max_tris:
        return
    ratio = max(0.15, (max_tris * 0.96) / float(cur_tris))
    mod = mesh_obj.modifiers.new(name='BudgetDecimate', type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mesh_obj.data.calc_loop_triangles()
    print(f'[Charakuru] After Decimate(ratio={ratio:.3f}): {len(mesh_obj.data.loop_triangles):,} tris')


def main():
    args = parse_args()
    if not os.path.isfile(args.input):
        raise FileNotFoundError(f'Input file not found: {args.input}')
    if not os.path.isfile(args.donor):
        raise FileNotFoundError(f'Donor hero.glb not found: {args.donor}')

    if args.backup and os.path.isfile(args.output):
        bak_path = args.output + '.bak'
        shutil.copy2(args.output, bak_path)
        print(f'[Charakuru] Backed up existing hero.glb -> {bak_path}')

    clear_scene()

    # 1. 도너 hero.glb 임포트 (66본 hero_Armature + 8개 M2M_* 액션)
    print(f'[Charakuru] Importing donor: {args.donor}')
    donor_objs = import_gltf_safe(args.donor)
    donor_arm = next((o for o in donor_objs if o.type == 'ARMATURE'), None)
    if not donor_arm:
        raise RuntimeError('Donor hero.glb does not contain an Armature')

    donor_body = next((o for o in donor_objs if o.type == 'MESH' and 'body' in o.name.lower()), None)
    donor_meshes = [o for o in donor_objs if o.type == 'MESH' and 'sword' not in o.name.lower() and 'outline' not in o.name.lower()]
    donor_min, donor_max = world_bbox(donor_meshes)
    donor_height = max(1e-4, donor_max.z - donor_min.z)
    donor_center_xy = Vector(((donor_min.x + donor_max.x) * 0.5, (donor_min.y + donor_max.y) * 0.5, 0.0))
    donor_bone_names = {b.name for b in donor_arm.data.bones}
    print(f'[Charakuru] Donor Armature="{donor_arm.name}", bones={len(donor_bone_names)}, height={donor_height:.3f}m')

    # 도너 액션 모두 보존 (NLA 트랙에 등록해 glTF export 보장)
    donor_actions = [a for a in bpy.data.actions if a.name.startswith('M2M_') or len(a.fcurves) > 0]
    if not donor_arm.animation_data:
        donor_arm.animation_data_create()
    donor_arm.animation_data.action = None
    # 기존 NLA 트랙 정리 후 정확한 클립 이름(접미사 _hero_Armature 제거)으로 재등록
    for t in list(donor_arm.animation_data.nla_tracks):
        donor_arm.animation_data.nla_tracks.remove(t)
    arm_suffix = '_' + donor_arm.name
    seen_clean = set()
    for act in donor_actions:
        clean_name = act.name[:-len(arm_suffix)] if act.name.endswith(arm_suffix) else act.name
        clean_name = re.sub(r'\.\d{3}$', '', clean_name)
        if clean_name in seen_clean:
            continue
        seen_clean.add(clean_name)
        act.name = clean_name
        act.use_fake_user = True
        track = donor_arm.animation_data.nla_tracks.new()
        track.name = clean_name
        start_f = int(act.frame_range[0]) if act.frame_range else 0
        strip = track.strips.new(clean_name, start_f, act)
        strip.name = clean_name
    print(f'[Charakuru] Preserved {len(donor_actions)} animations: {[a.name for a in donor_actions]}')

    # 2. Charakuru VRM/GLB 임포트
    print(f'[Charakuru] Importing Charakuru model: {args.input}')
    src_objs = import_gltf_safe(args.input)
    src_arm = next((o for o in src_objs if o.type == 'ARMATURE'), None)
    src_meshes = [
        o for o in src_objs
        if o.type == 'MESH'
        and 'outline' not in o.name.lower()
        and 'collider' not in o.name.lower()
        and 'sword' not in o.name.lower()
        and 'weapon' not in o.name.lower()
    ]
    if not src_meshes:
        raise RuntimeError('No valid character meshes found in Charakuru input')

    # 3. 소스 메시 정리(기존 Armature 모디파이어 제거 + 단일 Hero_Body 병합)
    bpy.ops.object.select_all(action='DESELECT')
    for m in src_meshes:
        for mod in list(m.modifiers):
            if mod.type == 'ARMATURE':
                m.modifiers.remove(mod)
        m.select_set(True)
    bpy.context.view_layer.objects.active = src_meshes[0]
    if len(src_meshes) > 1:
        bpy.ops.object.join()
    hero_mesh = bpy.context.view_layer.objects.active
    hero_mesh.name = 'Hero_Body'
    hero_mesh.data.name = 'Hero_Body'

    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if abs(args.rotate_z) > 1e-3:
        hero_mesh.rotation_euler[2] += math.radians(args.rotate_z)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # 4. 도너 Hero_Body와 높이·중심·발바닥(Z=donor_min.z) 정밀 정렬
    src_min, src_max = world_bbox([hero_mesh])
    src_height = max(1e-4, src_max.z - src_min.z)
    scale_k = donor_height / src_height
    hero_mesh.scale = (scale_k, scale_k, scale_k)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    src_min, src_max = world_bbox([hero_mesh])
    src_center_xy = Vector(((src_min.x + src_max.x) * 0.5, (src_min.y + src_max.y) * 0.5, 0.0))
    hero_mesh.location.x += (donor_center_xy.x - src_center_xy.x)
    hero_mesh.location.y += (donor_center_xy.y - src_center_xy.y)
    hero_mesh.location.z += (donor_min.z - src_min.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    print(f'[Charakuru] Aligned Hero_Body scale={scale_k:.4f}, height={donor_height:.3f}m')

    # 5. 버텍스 그룹 리매핑 (VRM/SpringBone -> hero_Armature 66본)
    merge_vertex_groups(hero_mesh, src_arm, donor_bone_names)

    if args.transfer_weights and donor_body:
        print('[Charakuru] Applying DataTransfer weight refinement from donor Hero_Body')
        dt = hero_mesh.modifiers.new(name='DonorWeightTransfer', type='DATA_TRANSFER')
        dt.object = donor_body
        dt.use_vert_data = True
        dt.data_types_verts = {'VGROUP_WEIGHTS'}
        dt.vert_mapping = 'POLYINTERP_NEAREST'
        dt.mix_mode = 'REPLACE'
        bpy.context.view_layer.objects.active = hero_mesh
        bpy.ops.object.datalayout_transfer(modifier=dt.name)
        bpy.ops.object.modifier_apply(modifier=dt.name)

    # 6. 폴리곤 예산 제어 & 머티리얼/텍스처 최적화
    decimate_if_needed(hero_mesh, args.max_tris)
    optimize_materials_and_textures(hero_mesh, args.tex_size)

    # 7. 도너 Armature에 바인딩
    hero_mesh.parent = donor_arm
    arm_mod = hero_mesh.modifiers.new(name='Armature', type='ARMATURE')
    arm_mod.object = donor_arm

    # 8. 불필요한 도너 기존 메시, 소스 임시 오브젝트 및 소스 액션 삭제
    keep_set = {donor_arm, hero_mesh}
    for obj in list(bpy.data.objects):
        if obj not in keep_set:
            bpy.data.objects.remove(obj, do_unlink=True)
    keep_actions = {t.name for t in donor_arm.animation_data.nla_tracks}
    for act in list(bpy.data.actions):
        if act.name not in keep_actions:
            bpy.data.actions.remove(act, do_unlink=True)

    # 9. WebP GLB 내보내기
    out_dir = os.path.dirname(os.path.abspath(args.output))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    export_kwargs = dict(
        filepath=os.path.abspath(args.output),
        export_format='GLB',
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_optimize_animation_size=True,
    )
    try:
        bpy.ops.export_scene.gltf(export_image_format='WEBP', **export_kwargs)
    except TypeError:
        print('[Charakuru] WEBP export_image_format unsupported in this Blender version; falling back to AUTO')
        bpy.ops.export_scene.gltf(export_image_format='AUTO', **export_kwargs)

    print(f'[Charakuru] Exported game-ready hero GLB -> {args.output}')


if __name__ == '__main__':
    main()
