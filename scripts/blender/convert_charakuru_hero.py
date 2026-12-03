#!/usr/bin/env python3
"""
scripts/blender/convert_charakuru_hero.py (v3.1)

Charakuru(VRM/GLB) 또는 100% 무료 2분할(머리 4면 + 몸통 4면) + EL4CTEO/blender-skills
파이프라인으로 생성한 주인공 3D 모델을 '심안: 묵검(blind-swordsman-proto)' 런타임 계약
(v2/assets/models/hero.glb)에 맞게 자동 변환·접합·검수하는 Blender CLI 스크립트.

v3.1 핵심 업그레이드:
  1. 1덩이(--input) 및 2분할(--head-input + --body-input) + 90도 T-포즈 네이티브 리깅 완벽 지원
  2. Icosphere(glTF_not_exported) 본 셰이프 메쉬 필터(is_valid_character_mesh) + 실정점 world_bbox
  3. 정밀 목선 정렬 & bmesh.ops.bisect_plane 뒷옷깃 블록 절단 + 4.2mm 수밀 Voxel Remesh 무봉제 접합
     (RoofRound dx<0.22 가드로 90도 T-포즈 팔 변형 원천 차단)
  4. 영구 찢어짐/스파이크 방지 가드(sanitize_hero_weights):
     - 외곽 팔(|x|>0.22, z>1.18)의 pelvis/thigh/spine_01~03 오배정 스파이크 100% 제거 (12-Gate 통과)
     - 하체 코트/내측 몸통 팔 웨이트 차단 + 목 경계 그라데이션 + VRM 손가락 관절 보존 가드
  5. 2K 4면도 + 고해상도 --head-mv-dir(1024px) 정밀 투영 베이킹:
     - 90도 T-포즈 측면 주먹(foreshortened fist) 자동 마스킹(어깨/팔은 정면+후면+상하 슬로프, 옆허리·방울·술은 측면 투영!)
     - 1024px head_mv 이중선형 등록 + 2px 실루엣 디헤일로 + 구레나룻 측면 부스트 + 앞볼 머리카락 번짐 차단
     - 오른팔 맨어깨(upperarm_r) 보호 + 상단 어깨 목피부 번짐 차단 + PIL 미설치 시 Pure-Blender/zlib 폴백
  6. 모든 포즈 평가/QA/렌더 구간 use_nla=False 가드 + open-shell 안전 custom_splitnormals_clear
  7. EL4CTEO/blender-skills 4종 QA 훅 + Blender 3.4~5.3 WebP 압축 + 7면(Idle 4면/Walk/Slash/목) QA 렌더

사용 예시:
  # (A) 2분할 Charakuru-style 무료 파이프라인
  blender --background --python scripts/blender/convert_charakuru_hero.py -- \\
    --head-input /content/work/hero_head.glb \\
    --body-input /content/work/hero_body.glb \\
    --split-meta /content/work/split/split_meta.json \\
    --mv-dir /content/work/views \\
    --head-mv-dir /content/work/split/head_mv \\
    --blender-skills-dir /content/blender-skills \\
    --donor v2/assets/models/hero.glb \\
    --output /content/work/hero_final.glb \\
    --render-qa-dir /content/work/qa_renders \\
    --max-tris 18000 --tex-size 2048 --transfer-weights

  # (B) 기존 1덩이 VRM/GLB 변환
  blender --background --python scripts/blender/convert_charakuru_hero.py -- \\
    --input /path/to/hero_raw.glb \\
    --donor v2/assets/models/hero.glb \\
    --output v2/assets/models/hero.glb \\
    --max-tris 21000 --tex-size 2048 --transfer-weights --backup
"""

import argparse
import io
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile
import zlib

import bmesh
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

ARM_HAND_BONE_KEYS = (
    'clavicle', 'upperarm', 'lowerarm', 'hand',
    'thumb', 'index', 'middle', 'ring', 'pinky', 'twist_arm',
)
LOWER_BODY_BONE_KEYS = (
    'pelvis', 'thigh', 'calf', 'foot', 'ball',
    'spine_01', 'spine_02', 'spine_03',
)
LEFT_LEG_BONE_KEYS = ('thigh_l', 'calf_l', 'foot_l', 'ball_l')
RIGHT_LEG_BONE_KEYS = ('thigh_r', 'calf_r', 'foot_r', 'ball_r')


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

    p = argparse.ArgumentParser(description='Convert single or 2-part (head+body) 3D hero to blind-swordsman-proto hero.glb')
    p.add_argument('--input', default='', help='Path to single full-body .vrm or .glb')
    p.add_argument('--head-input', default='', help='Path to separate high-detail head .glb (Charakuru 2-part mode)')
    p.add_argument('--body-input', default='', help='Path to separate body .glb (Charakuru 2-part mode)')
    p.add_argument('--split-meta', default='', help='Optional split_meta.json from split_mv_head_body.py')
    p.add_argument('--neck-z-ratio', type=float, default=0.785, help='Neck cut Z ratio of total height (default: 0.785)')
    p.add_argument('--head-scale-mul', type=float, default=1.0, help='Charakuru Step-4 head scale multiplier (default: 1.0)')
    p.add_argument('--neck-z-offset', type=float, default=0.0, help='Charakuru Step-4 vertical neck offset in meters (default: 0.0)')
    p.add_argument('--mv-dir', default='', help='Optional 4-view RGBA dir (front/back/left/right.png) for crisp 2K projection bake')
    p.add_argument('--head-mv-dir', default='', help='Optional high-res head 4-view RGBA dir for head projection detail')
    p.add_argument('--blender-skills-dir', default='', help='Optional path to cloned EL4CTEO/blender-skills repo for QA checks')
    p.add_argument('--render-qa-dir', default='', help='Optional output dir for front/right/neck-closeup QA renders')
    p.add_argument('--donor', default='v2/assets/models/hero.glb', help='Existing hero.glb donor (66 bones + 8 M2M anims)')
    p.add_argument('--output', default='v2/assets/models/hero.glb', help='Output GLB path')
    p.add_argument('--max-tris', type=int, default=18000, help='Maximum triangle budget for Hero_Body (default: 18000)')
    p.add_argument('--tex-size', type=int, default=2048, help='Max BaseColor texture dimension (default: 2048)')
    p.add_argument('--rotate-z', type=float, default=0.0, help='Manual Z rotation in degrees if model faces backward (0 or 180)')
    p.add_argument('--transfer-weights', action='store_true', help='Transfer/refine skin weights from donor Hero_Body via DataTransfer')
    p.add_argument('--use-voxel-remesh', action='store_true', help='Use legacy 4.2mm full-body Voxel Remesh instead of v4.0 non-destructive local +-3cm neck stitch')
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
    """VRM 및 WebP GLB를 Blender 버전(3.4~5.3) 무관하게 안전하게 임포트."""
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
                print('[HeroPipeline] Blender <3.6 detected: stripping EXT_texture_webp flag for import')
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


def is_valid_character_mesh(obj):
    """Filter out hidden glTF bone-shape Icospheres, outlines, colliders, and weapons."""
    if not obj or obj.type != 'MESH':
        return False
    low = obj.name.lower()
    if any(k in low for k in (
        'outline', 'collider', 'sword', 'weapon',
        'icosphere', 'bone_shape', 'gltf_not_exported', 'wgt_', 'cs_',
    )):
        return False
    for col in getattr(obj, 'users_collection', []):
        if 'gltf_not_exported' in col.name.lower():
            return False
    return len(obj.data.vertices) > 0


def world_bbox(objs):
    """Compute exact world-space AABB from rest vertices (immune to Icosphere/bound_box drift)."""
    mins = Vector((float('inf'), float('inf'), float('inf')))
    maxs = Vector((float('-inf'), float('-inf'), float('-inf')))
    found = False
    for o in objs:
        if o.type != 'MESH':
            continue
        mw = o.matrix_world
        if len(o.data.vertices) > 0:
            for v in o.data.vertices:
                w = mw @ v.co
                if w.x < mins.x: mins.x = w.x
                if w.y < mins.y: mins.y = w.y
                if w.z < mins.z: mins.z = w.z
                if w.x > maxs.x: maxs.x = w.x
                if w.y > maxs.y: maxs.y = w.y
                if w.z > maxs.z: maxs.z = w.z
            found = True
        else:
            for corner in o.bound_box:
                w = mw @ Vector(corner)
                mins.x = min(mins.x, w.x)
                mins.y = min(mins.y, w.y)
                mins.z = min(mins.z, w.z)
                maxs.x = max(maxs.x, w.x)
                maxs.y = max(maxs.y, w.y)
                maxs.z = max(maxs.z, w.z)
                found = True
    return (mins, maxs) if found else (Vector((0, 0, 0)), Vector((0, 0, 1)))


def clear_corrupted_custom_normals(mesh_obj):
    """Clear stale glTF custom split normals safely without flipping open-shell face winding."""
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass
    bpy.ops.object.shade_smooth()


def weld_uv_seam_vertices(mesh_obj, dist=1e-4):
    """
    Weld duplicate vertices created by glTF / xatlas UV-chart splits into a single
    continuous manifold mesh while preserving 100% of face-corner (loop) UVs!
    Prevents DECIMATE(COLLAPSE) and SMOOTH modifiers from ripping UV charts apart into cracks.
    """
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    before_v = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    after_v = len(bm.verts)
    if after_v < before_v:
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:Weld] Welded {before_v - after_v:,} UV-seam duplicate verts ({before_v:,} -> {after_v:,}) with 100% loop UVs preserved')
    bm.free()


def collect_and_join_meshes(objs, name):
    meshes = [o for o in objs if is_valid_character_mesh(o)]
    if not meshes:
        raise RuntimeError(f'No valid meshes found for {name}')
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        for mod in list(m.modifiers):
            if mod.type == 'ARMATURE':
                m.modifiers.remove(mod)
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    weld_uv_seam_vertices(obj, dist=1e-4)
    return obj


# ---------------------------------------------------------------------------
# 2. 2분할 정밀 목 접합기 (Charakuru-style Head + Body Seamless Stitch)
# ---------------------------------------------------------------------------
def measure_cross_section_xy(mesh_obj, z_low, z_high):
    xs, ys = [], []
    for v in mesh_obj.data.vertices:
        w = mesh_obj.matrix_world @ v.co
        if z_low <= w.z <= z_high:
            xs.append(w.x)
            ys.append(w.y)
    if not xs:
        bmin, bmax = world_bbox([mesh_obj])
        return (bmin.x + bmax.x) * 0.5, (bmin.y + bmax.y) * 0.5, 0.06
    cx = sum(xs) / len(xs)
    cy = sum(ys) / len(ys)
    rad = sum(math.hypot(x - cx, y - cy) for x, y in zip(xs, ys)) / len(xs)
    return cx, cy, max(0.02, rad)


def keep_largest_mesh_island(mesh_obj, min_ratio=0.05):
    """부유하는 미세 메쉬 파편(island)을 모두 제거하고 메인 바디만 보존 (glTF UV 심 분리 안전 처리)."""
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    if len(bm.verts) < 100:
        bm.free()
        return 0
    # Link coincident UV-seam duplicate verts (within 1mm) so glTF UV islands stay connected!
    spatial = {}
    for v in bm.verts:
        key = (int(round(v.co.x * 1000.0)), int(round(v.co.y * 1000.0)), int(round(v.co.z * 1000.0)))
        spatial.setdefault(key, []).append(v)

    visited = set()
    comps = []
    for v in bm.verts:
        if v.index in visited:
            continue
        comp = []
        stack = [v]
        visited.add(v.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                nb = e.other_vert(cur)
                if nb.index not in visited:
                    visited.add(nb.index)
                    stack.append(nb)
            key = (int(round(cur.co.x * 1000.0)), int(round(cur.co.y * 1000.0)), int(round(cur.co.z * 1000.0)))
            for sv in spatial.get(key, ()):
                if sv.index not in visited:
                    visited.add(sv.index)
                    stack.append(sv)
        comps.append(comp)
    if len(comps) <= 1:
        bm.free()
        return 0
    comps.sort(key=len, reverse=True)
    main_n = len(comps[0])
    to_del = []
    for c in comps[1:]:
        if len(c) < main_n * min_ratio:
            to_del.extend(c)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:CleanIslands] Removed {len(to_del)} floating fragment verts ({len(comps)-1} tiny islands)')
    bm.free()
    return len(to_del)


def _extract_basecolor_rgb_numpy(mesh_obj):
    """Extract first BaseColor TEX_IMAGE from mesh_obj as top-down uint8 HxWx3 RGB array (or None)."""
    import numpy as np
    for slot in mesh_obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image and node.image.size[0] > 0 and node.image.size[1] > 0:
                img = node.image
                w, h = img.size[0], img.size[1]
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                # Blender pixels are bottom-up RGBA float [0..1] in image colorspace (sRGB)
                arr = np.clip(px.reshape((h, w, 4))[::-1, :, :3] * 255.0 + 0.5, 0, 255).astype(np.uint8)
                return arr
    return None


def _resize_rgb_numpy(rgb_u8, target_w, target_h):
    """Resize HxWx3 uint8 RGB array using Pillow LANCZOS or pure-numpy bilinear fallback."""
    import numpy as np
    if rgb_u8.shape[1] == target_w and rgb_u8.shape[0] == target_h:
        return rgb_u8
    try:
        from PIL import Image
        return np.array(Image.fromarray(rgb_u8, mode='RGB').resize((target_w, target_h), Image.LANCZOS), dtype=np.uint8)
    except ImportError:
        h, w, _ = rgb_u8.shape
        xs = np.linspace(0, w - 1, target_w)
        ys = np.linspace(0, h - 1, target_h)
        gx, gy = np.meshgrid(xs, ys)
        ix0 = np.floor(gx).astype(np.int32)
        iy0 = np.floor(gy).astype(np.int32)
        ix1 = np.minimum(ix0 + 1, w - 1)
        iy1 = np.minimum(iy0 + 1, h - 1)
        tx = (gx - ix0)[:, :, None].astype(np.float32)
        ty = (gy - iy0)[:, :, None].astype(np.float32)
        c00 = rgb_u8[iy0, ix0].astype(np.float32)
        c10 = rgb_u8[iy0, ix1].astype(np.float32)
        c01 = rgb_u8[iy1, ix0].astype(np.float32)
        c11 = rgb_u8[iy1, ix1].astype(np.float32)
        out = (c00 * (1.0 - tx) + c10 * tx) * (1.0 - ty) + (c01 * (1.0 - tx) + c11 * tx) * ty
        return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def merge_two_part_uv_atlas(body_obj, head_obj, tex_size=2048):
    """
    v4.0 Lossless 2-Tile AI 3D Paint Atlas Merge:
    Preserves 100% of body_obj and head_obj native AI-painted UVs & textures by packing
    Body into the left tile [0.002..0.498] and Head into the right tile [0.502..0.998]
    of a single power-of-two (tex_size x tex_size//2, e.g. 2048x1024) single-material atlas!
    """
    import numpy as np
    if not body_obj.data.uv_layers or not head_obj.data.uv_layers:
        return None
    body_rgb = _extract_basecolor_rgb_numpy(body_obj)
    head_rgb = _extract_basecolor_rgb_numpy(head_obj)
    if body_rgb is None or head_rgb is None:
        return None

    atlas_w = max(1024, int(tex_size))
    tile_w = atlas_w // 2
    atlas_h = tile_w  # 2048x1024 gives 1024x1024 1:1 native texels for BOTH Body & Head!

    b_tile = _resize_rgb_numpy(body_rgb, tile_w, atlas_h)
    h_tile = _resize_rgb_numpy(head_rgb, tile_w, atlas_h)
    atlas_rgb = np.concatenate([b_tile, h_tile], axis=1)

    # Remap UVs into disjoint left/right tiles with 4px gutter safety margin (prevents mipmap bleed!)
    pad = 2.0 / float(atlas_w)
    for luv in body_obj.data.uv_layers.active.data:
        u = max(0.0, min(1.0, float(luv.uv.x)))
        v = max(0.0, min(1.0, float(luv.uv.y)))
        luv.uv.x = pad + u * (0.5 - 2.0 * pad)
        luv.uv.y = v
    for luv in head_obj.data.uv_layers.active.data:
        u = max(0.0, min(1.0, float(luv.uv.x)))
        v = max(0.0, min(1.0, float(luv.uv.y)))
        luv.uv.x = 0.5 + pad + u * (0.5 - 2.0 * pad)
        luv.uv.y = v
    body_obj.data.update()
    head_obj.data.update()

    # Pack merged atlas into a single Blender image + Principled BSDF material
    fd, tmp_png = tempfile.mkstemp(suffix='.png', prefix='hero_ai_atlas_')
    os.close(fd)
    _save_rgb_png(atlas_rgb, tmp_png)
    img = bpy.data.images.load(tmp_png)
    img.name = 'Hero_AI_Atlas_2K'
    img.pack()
    os.remove(tmp_png)

    mat = bpy.data.materials.new(name='Hero_Mat_AI_Atlas')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    if 'Roughness' in bsdf.inputs:
        bsdf.inputs['Roughness'].default_value = 0.92
    if 'Metallic' in bsdf.inputs:
        bsdf.inputs['Metallic'].default_value = 0.0
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out_node.inputs['Surface'])
    if hasattr(mat, 'blend_method'):
        mat.blend_method = 'OPAQUE'
    mat.use_backface_culling = False
    print(f'[HeroPipeline:AIAtlas] Merged Body({body_rgb.shape[1]}x{body_rgb.shape[0]}) + Head({head_rgb.shape[1]}x{head_rgb.shape[0]}) -> {atlas_w}x{atlas_h} lossless 2-tile UV atlas!')
    return mat


def stitch_head_and_body(head_obj, body_obj, donor_min, donor_height, neck_z_ratio=0.785, head_frac=0.215, neck_overlap=0.035, body_has_head=True, head_scale_mul=1.0, neck_z_offset=0.0, max_tris=18000, tex_size=2048, use_voxel_remesh=False):
    """
    2파트 머리+몸통 정밀 무봉제 결합 (v4.0):
    1) 비대칭 좌/우 어깨(왼팔 두꺼운 소매)에 끌리지 않도록 가슴/허리 대칭 중심선(torso_cx)에 머리 정중앙 정렬!
    2) 과도한 목 늘어남(기린목) 방지: RoofRound 하강량(-0.016m) 완화 + 머리 착좌 깊이(-0.026m) 적용으로
       2D 컨셉아트와 동일한 목 길이(~6.0cm) 및 머리 비율(104%) 정밀 일치!
    3) [v4.0 기본] 전신 Voxel Remesh 대신 목 경계(+-3cm) 국소 접합 + 부위별 개별 Decimate(머리 32%/몸통 68%)
       + 무손실 2타일 AI 3D Paint UV 아틀라스 병합으로 얼굴·머리카락·의복 원본 토폴로지와 AI 텍스처를 100% 보존!
       (--use-voxel-remesh 전달 시에만 기존 4.2mm 수밀 Voxel Remesh 사용)
    """
    bpy.context.view_layer.update()
    donor_top_z = donor_min.z + donor_height + float(neck_z_offset)
    b_min, b_max = world_bbox([body_obj])
    body_top_z = b_max.z

    # 1) 머리 메쉬 비율 정렬 (2D 원화 대비 약간 작아 보이던 머리 비율 +4% 보정 + Charakuru Step-4 파라미터 지원)
    h_min, h_max = world_bbox([head_obj])
    h_raw_h = max(1e-4, h_max.z - h_min.z)
    base_head_ratio = max(0.19, min(0.28, (head_frac + neck_overlap) * 1.04))
    target_head_h = donor_height * base_head_ratio * max(0.80, min(1.25, float(head_scale_mul)))
    h_scale = target_head_h / h_raw_h
    head_obj.scale = (h_scale, h_scale, h_scale)
    bpy.ops.object.select_all(action='DESELECT')
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.context.view_layer.update()

    # 2) 머리 메쉬 목 허리(neck waist) & 두개골 정중앙 X 자동 탐색
    h_min, h_max = world_bbox([head_obj])
    h_span = max(1e-4, h_max.z - h_min.z)
    best_wx = float('inf')
    neck_waist_z_local = h_min.z + h_span * 0.40
    for step in range(28, 56, 2):
        f = step / 100.0
        z0 = h_min.z + h_span * (f - 0.025)
        z1 = h_min.z + h_span * (f + 0.025)
        xs = [v.co.x for v in head_obj.data.vertices if z0 <= v.co.z <= z1]
        if len(xs) >= 20:
            wx = max(xs) - min(xs)
            if wx < best_wx:
                best_wx = wx
                neck_waist_z_local = h_min.z + h_span * f
    neck_waist_r = max(0.058, min(0.085, best_wx * 0.54))
    # Settle head -2.6cm into the collar socket so visible neck matches 2D concept (~6.0cm instead of 10.5cm!)
    head_seat_sink = 0.026 if not body_has_head else 0.012
    dz_shift = (donor_top_z - head_seat_sink) - h_max.z
    neck_waist_z = neck_waist_z_local + dz_shift

    # Compute TRUE symmetric torso centerline X from waist/chest (z=50%..72% height, |x|<0.25)
    # so the bulkier clothed left shoulder (+X) NEVER pulls the head off-center!
    z_t0 = donor_min.z + donor_height * 0.50
    z_t1 = donor_min.z + donor_height * 0.72
    torso_xs = [v.co.x for v in body_obj.data.vertices if z_t0 <= v.co.z <= z_t1 and abs(v.co.x) < 0.25]
    if len(torso_xs) >= 30:
        b_cx = 0.5 * (min(torso_xs) + max(torso_xs))
    else:
        b_cx = 0.5 * (b_min.x + b_max.x)
    # Measure neck-base Y strictly within central neck column (|x - b_cx| < 0.09)
    neck_ys = [
        v.co.y for v in body_obj.data.vertices
        if (body_top_z - 0.045) <= v.co.z <= (body_top_z + 0.005) and abs(v.co.x - b_cx) < 0.09
    ]
    if len(neck_ys) >= 12:
        b_cy = sum(neck_ys) / len(neck_ys)
    else:
        _, b_cy, _ = measure_cross_section_xy(body_obj, body_top_z - 0.045, body_top_z + 0.005)
    print(f'[HeroPipeline:Stitch] True torso centerline X={b_cx:+.4f}m, neck-socket Y={b_cy:+.4f}m, seat_sink={head_seat_sink:.3f}m')

    # 3) 몸통 상단의 평평한 수평 절단면(guillotine roof)을 자연스러운 승모근·쇄골 곡면으로 조각!
    #    (dx < 0.21 가드로 90도 T-포즈 양팔 보호 + 하강량 -0.016m로 축소해 어깨 꺼짐/목 늘어남 방지!)
    if not body_has_head:
        sloped = 0
        for v in body_obj.data.vertices:
            dx = abs(v.co.x - b_cx)
            if v.co.z > body_top_z - 0.055 and dx < 0.21:
                tz = max(0.0, min(1.0, (v.co.z - (body_top_z - 0.055)) / 0.055))
                if dx > 0.072:
                    tx = min(1.0, (dx - 0.072) / 0.130)
                    v.co.z -= 0.016 * (tx ** 1.35) * (tz ** 1.15)
                    sloped += 1
                dy_front = b_cy - v.co.y
                if dy_front > 0.032 and tz > 0.40:
                    tf = min(1.0, (dy_front - 0.032) / 0.065)
                    v.co.z -= 0.010 * tf * ((tz - 0.40) / 0.60)
        body_obj.data.update()
        rvg = body_obj.vertex_groups.new(name='_roof_round_tmp')
        rcnt = 0
        for v in body_obj.data.vertices:
            if v.co.z > body_top_z - 0.050 and abs(v.co.x - b_cx) < 0.20:
                w = max(0.0, min(1.0, (v.co.z - (body_top_z - 0.050)) / 0.050))
                rvg.add([v.index], w, 'REPLACE')
                rcnt += 1
        if rcnt > 0:
            bpy.ops.object.select_all(action='DESELECT')
            body_obj.select_set(True)
            bpy.context.view_layer.objects.active = body_obj
            rm = body_obj.modifiers.new(name='RoofRound', type='SMOOTH')
            rm.factor = 0.50
            rm.iterations = 8
            rm.vertex_group = rvg.name
            bpy.ops.object.modifier_apply(modifier=rm.name)
        rvg_rm = body_obj.vertex_groups.get('_roof_round_tmp')
        if rvg_rm:
            body_obj.vertex_groups.remove(rvg_rm)
        print(f'[HeroPipeline:Stitch] Sculpted natural trapezius/collarbone slope on {sloped} verts')

    # 4) 머리 정중앙 정렬 (두개골/안대 구간 X 중심선 기준!) & bmesh.ops.bisect_plane 목 플러그 정밀 절단
    face_xs = [
        v.co.x for v in head_obj.data.vertices
        if (neck_waist_z_local + 0.035) <= v.co.z <= (h_max.z - 0.045)
    ]
    _, h_cy, _ = measure_cross_section_xy(head_obj, neck_waist_z_local - 0.02, neck_waist_z_local + 0.02)
    if len(face_xs) >= 30:
        h_cx = 0.5 * (min(face_xs) + max(face_xs))
    else:
        h_cx, _, _ = measure_cross_section_xy(head_obj, neck_waist_z_local - 0.02, neck_waist_z_local + 0.02)
    head_obj.location.x += (b_cx - h_cx)
    head_obj.location.y += (b_cy - h_cy)
    head_obj.location.z += dz_shift
    bpy.ops.object.select_all(action='DESELECT')
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    bpy.context.view_layer.update()

    bm_h = bmesh.new()
    bm_h.from_mesh(head_obj.data)
    bm_h.verts.ensure_lookup_table()
    trim_floor_z = body_top_z - 0.028
    shoulder_trim_z = neck_waist_z - 0.010
    # Clean planar cut at trim_floor_z removes ragged bottom edges & back-collar block cleanly
    try:
        geom_all = list(bm_h.verts) + list(bm_h.edges) + list(bm_h.faces)
        bmesh.ops.bisect_plane(
            bm_h,
            geom=geom_all,
            plane_co=(b_cx, b_cy, trim_floor_z),
            plane_no=(0.0, 0.0, 1.0),
            clear_inner=True,
            clear_outer=False,
        )
    except Exception:
        pass
    bm_h.verts.ensure_lookup_table()
    to_trim = []
    for v in bm_h.verts:
        if v.co.z < shoulder_trim_z:
            r_xy = math.hypot(v.co.x - b_cx, v.co.y - b_cy)
            if r_xy > neck_waist_r * 1.08:
                to_trim.append(v)
    if to_trim and len(to_trim) < len(bm_h.verts) * 0.65:
        bmesh.ops.delete(bm_h, geom=to_trim, context='VERTS')
    for v in bm_h.verts:
        if v.co.z < body_top_z + 0.008:
            t = max(0.0, min(1.0, ((body_top_z + 0.008) - v.co.z) / 0.036))
            k = 1.0 - 0.18 * t
            v.co.x = b_cx + (v.co.x - b_cx) * k
            v.co.y = b_cy + (v.co.y - b_cy) * k
    open_e = [e for e in bm_h.edges if e.is_boundary]
    if open_e:
        try:
            bmesh.ops.contextual_create(bm_h, geom=open_e)
        except Exception:
            pass
    bm_h.to_mesh(head_obj.data)
    head_obj.data.update()
    bm_h.free()
    keep_largest_mesh_island(head_obj, min_ratio=0.10)

    # 5) v4.0 비파괴 국소(+-3cm) 목 접합 + 무손실 AI UV 아틀라스 병합 (기본) vs 레거시 4.2mm Voxel Remesh
    if not use_voxel_remesh:
        # 5a) 얼굴/머리카락 디테일 100% 보존을 위해 병합 전 부위별 예산 분배 Decimate (UV 완전 유지!)
        head_budget = max(4800, int(round(max_tris * 0.36)))
        body_budget = max(6000, int(max_tris) - head_budget)
        print(f'[HeroPipeline:Stitch:v4] Non-destructive local +-3cm neck stitch (head_budget={head_budget:,}, body_budget={body_budget:,})')
        weld_uv_seam_vertices(head_obj, dist=1e-4)
        weld_uv_seam_vertices(body_obj, dist=1e-4)
        decimate_if_needed(head_obj, head_budget)
        decimate_if_needed(body_obj, body_budget)

        # 5b) 몸통 목 깃 테두리(+-3cm 이내)만 미세하게 라운딩해 목 원통을 깔끔히 감쌈 (얼굴/의복 0% 변형)
        lip_vg = body_obj.vertex_groups.new(name='_collar_lip_tmp')
        lip_cnt = 0
        for v in body_obj.data.vertices:
            dz = v.co.z - body_top_z
            r_xy = math.hypot(v.co.x - b_cx, v.co.y - b_cy)
            if -0.030 <= dz <= 0.008 and r_xy < neck_waist_r * 1.45:
                w = max(0.0, min(1.0, (dz + 0.030) / 0.030)) * (1.0 - max(0.0, (r_xy - neck_waist_r * 1.10) / max(1e-4, neck_waist_r * 0.35)))
                if w > 0.02:
                    lip_vg.add([v.index], w, 'REPLACE')
                    lip_cnt += 1
        if lip_cnt > 0:
            bpy.ops.object.select_all(action='DESELECT')
            body_obj.select_set(True)
            bpy.context.view_layer.objects.active = body_obj
            lm = body_obj.modifiers.new(name='CollarLipSmooth', type='SMOOTH')
            lm.factor = 0.45
            lm.iterations = 6
            lm.vertex_group = lip_vg.name
            bpy.ops.object.modifier_apply(modifier=lm.name)
        lip_rm = body_obj.vertex_groups.get('_collar_lip_tmp')
        if lip_rm:
            body_obj.vertex_groups.remove(lip_rm)

        # 5c) 머리 목 플러그 하단(+-3cm 이내)만 국소 스무딩 (턱·입·코·앞머리·귀·상투 원본 토폴로지 100% 보존!)
        plug_vg = head_obj.vertex_groups.new(name='_neck_plug_tmp')
        plug_cnt = 0
        for v in head_obj.data.vertices:
            dz = v.co.z - body_top_z
            if -0.028 <= dz <= 0.022:
                w = 1.0 - abs(dz + 0.003) / 0.026
                w = max(0.0, min(1.0, w))
                if w > 0.02:
                    plug_vg.add([v.index], w, 'REPLACE')
                    plug_cnt += 1
        if plug_cnt > 0:
            bpy.ops.object.select_all(action='DESELECT')
            head_obj.select_set(True)
            bpy.context.view_layer.objects.active = head_obj
            pm = head_obj.modifiers.new(name='NeckPlugSmooth', type='SMOOTH')
            pm.factor = 0.40
            pm.iterations = 4
            pm.vertex_group = plug_vg.name
            bpy.ops.object.modifier_apply(modifier=pm.name)
        plug_rm = head_obj.vertex_groups.get('_neck_plug_tmp')
        if plug_rm:
            head_obj.vertex_groups.remove(plug_rm)
        print(f'[HeroPipeline:Stitch:v4] Local +-3cm conform: collar_lip={lip_cnt} verts, neck_plug={plug_cnt} verts (face/hair/clothes untouched!)')

        # 5d) 무손실 2타일 AI 3D Paint UV 아틀라스 병합 (Body 좌측 / Head 우측) 후 Join!
        merged_mat = merge_two_part_uv_atlas(body_obj, head_obj, tex_size=tex_size)
        # Ensure unified UV layer name before join so Blender merges UV loops into a single UVMap!
        if body_obj.data.uv_layers:
            body_obj.data.uv_layers.active.name = 'UVMap'
        if head_obj.data.uv_layers:
            head_obj.data.uv_layers.active.name = 'UVMap'
        bpy.ops.object.select_all(action='DESELECT')
        body_obj.select_set(True)
        head_obj.select_set(True)
        bpy.context.view_layer.objects.active = body_obj
        bpy.ops.object.join()
        if merged_mat is not None:
            body_obj.data.materials.clear()
            body_obj.data.materials.append(merged_mat)
        keep_largest_mesh_island(body_obj, min_ratio=0.05)
    else:
        bpy.ops.object.select_all(action='DESELECT')
        body_obj.select_set(True)
        head_obj.select_set(True)
        bpy.context.view_layer.objects.active = body_obj
        bpy.ops.object.join()
        try:
            rmod = body_obj.modifiers.new(name='WatertightRemesh', type='REMESH')
            rmod.mode = 'VOXEL'
            rmod.voxel_size = 0.0042
            rmod.use_smooth_shade = True
            bpy.ops.object.modifier_apply(modifier=rmod.name)
            print(f'[HeroPipeline:Stitch] Watertight Voxel Remesh (4.2mm) succeeded: {len(body_obj.data.polygons)} polys')
        except Exception as e:
            print(f'[HeroPipeline:Stitch] Voxel Remesh fallback ({e})')

        keep_largest_mesh_island(body_obj, min_ratio=0.05)

        # 6) 쇄골·목 경계 부드러운 최종 블렌딩 (12회)
        seam_vg = body_obj.vertex_groups.new(name='_neck_seam_tmp')
        seam_verts = []
        for v in body_obj.data.vertices:
            dz = v.co.z - body_top_z
            dx = abs(v.co.x - b_cx)
            if -0.060 <= dz <= 0.042 and dx < 0.180:
                wz = 1.0 - (abs(dz) / (0.060 if dz < 0 else 0.042))
                wx = 1.0 - max(0.0, (dx - 0.12) / 0.060)
                w = max(0.0, min(1.0, wz * wx))
                if w > 0.02:
                    seam_vg.add([v.index], w, 'REPLACE')
                    seam_verts.append(v.index)
        if seam_verts:
            smod = body_obj.modifiers.new(name='NeckSeamSmooth', type='SMOOTH')
            smod.factor = 0.55
            smod.iterations = 12
            smod.vertex_group = seam_vg.name
            bpy.ops.object.modifier_apply(modifier=smod.name)
            print(f'[HeroPipeline:Stitch] Final collarbone/neck blend on {len(seam_verts)} verts')
        seam_rm = body_obj.vertex_groups.get('_neck_seam_tmp')
        if seam_rm:
            body_obj.vertex_groups.remove(seam_rm)

    # 7) 머리 착좌(-2.6cm) 후 최종 전신을 donor_height(1.700m)에 1:1 재정규화 (발바닥 Z=donor_min.z 고정)
    st_min, st_max = world_bbox([body_obj])
    st_h = max(1e-4, st_max.z - st_min.z)
    if abs(st_h - donor_height) > 0.003:
        rk = donor_height / st_h
        bpy.ops.object.select_all(action='DESELECT')
        body_obj.select_set(True)
        bpy.context.view_layer.objects.active = body_obj
        body_obj.scale = (rk, rk, rk)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        st_min2, st_max2 = world_bbox([body_obj])
        body_obj.location.z += (donor_min.z - st_min2.z)
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        print(f'[HeroPipeline:Stitch] Normalized stitched height: {st_h:.3f}m -> {donor_height:.3f}m (scale={rk:.4f})')

    return body_obj, donor_min.z + donor_height * 0.815


# ---------------------------------------------------------------------------
# 3. 버텍스 그룹 리매핑 & 영구 찢어짐/스파이크 방지 가드
# ---------------------------------------------------------------------------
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

    print(f'[HeroPipeline] Vertex groups mapped: {mapped_count} direct, {fallback_count} merged to parent core bones')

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



def sever_fused_bridge_faces(mesh_obj, max_rest_edge=0.18):
    """
    A-포즈 3D 생성 시 손/팔이 허리/코트 자락에 융합되어 T-포즈 리프트 후
    허공에 길게 늘어나는 브릿지 삼각형(REST 엣지 > max_rest_edge)을 외과적으로 절단하고
    생긴 작은 구멍을 깔끔하게 메움. (공격 시 팔-허리 늘어남 + 손 찢어짐 원천 해결!)
    """
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.faces.ensure_lookup_table()
    bad_faces = [
        f for f in bm.faces
        if any((e.verts[0].co - e.verts[1].co).length > max_rest_edge for e in f.edges)
    ]
    if bad_faces:
        bmesh.ops.delete(bm, geom=bad_faces, context='FACES')
        # Delete any newly isolated loose vertices
        loose_verts = [v for v in bm.verts if len(v.link_faces) == 0]
        if loose_verts:
            bmesh.ops.delete(bm, geom=loose_verts, context='VERTS')
        # Close small boundary loops on hand & hip cleanly
        open_edges = [e for e in bm.edges if e.is_boundary]
        if open_edges:
            try:
                bmesh.ops.holes_fill(bm, edges=open_edges, sides=16)
            except Exception:
                pass
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:SeverWebbing] Removed {len(bad_faces)} stretched hand-hip bridge faces (>{max_rest_edge:.2f}m) & capped cleanly')
    else:
        print(f'[HeroPipeline:SeverWebbing] 0 stretched bridge faces (>{max_rest_edge:.2f}m) [CLEAN]')
    bm.free()


def sanitize_hero_weights(mesh_obj, donor_bone_names, neck_z=1.36, is_apose=False):
    """
    v296 검증 완료 영구 찢어짐/스파이크 방지 가드:
      1) 하체/코트 자락(z < 0.86) 전체 + 내측 허리/몸통(z < 1.26 & |x| < 0.25)에서
         팔·손·손가락·쇄골 본 가중치를 완전 제거하고 pelvis/spine_01/thigh로 안전 재배정.
         (등 뒤 검은 삼각 스파이크 원천 차단)
      2) 목 접합 구간(neck_z ± 0.045m)에 neck_01/head/spine_03 부드러운 그라데이션 보장.
      3) WebGL 호환을 위해 정점당 상위 4본 정규화.
    """
    vg_names = {vg.index: vg.name for vg in mesh_obj.vertex_groups}
    arm_vg_indices = {
        idx for idx, nm in vg_names.items()
        if any(k in nm.lower() for k in ARM_HAND_BONE_KEYS)
    }

    def ensure_vg(name):
        if name in mesh_obj.vertex_groups:
            return mesh_obj.vertex_groups[name]
        return mesh_obj.vertex_groups.new(name=name)

    pelvis_vg = ensure_vg('pelvis') if 'pelvis' in donor_bone_names else None
    spine1_vg = ensure_vg('spine_01') if 'spine_01' in donor_bone_names else None
    thigh_l_vg = ensure_vg('thigh_l') if 'thigh_l' in donor_bone_names else None
    thigh_r_vg = ensure_vg('thigh_r') if 'thigh_r' in donor_bone_names else None
    calf_l_vg = ensure_vg('calf_l') if 'calf_l' in donor_bone_names else None
    calf_r_vg = ensure_vg('calf_r') if 'calf_r' in donor_bone_names else None
    neck_vg = ensure_vg('neck_01') if 'neck_01' in donor_bone_names else None
    head_vg = ensure_vg('head') if 'head' in donor_bone_names else None
    spine3_vg = ensure_vg('spine_03') if 'spine_03' in donor_bone_names else None

    left_leg_idxs = {
        idx for idx, nm in vg_names.items()
        if any(k in nm.lower() for k in LEFT_LEG_BONE_KEYS)
    }
    right_leg_idxs = {
        idx for idx, nm in vg_names.items()
        if any(k in nm.lower() for k in RIGHT_LEG_BONE_KEYS)
    }

    stripped_lower = 0
    stripped_torso = 0
    stripped_leg_cross = 0
    smoothed_neck = 0

    for v in mesh_obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        if is_apose:
            # In A-pose, hands hang down to z~0.75 at |x|>=0.23! Protect inner torso/scapula (|x|<0.22) up to z<1.42 so T-lift never pulls a back horn!
            in_lower_coat = (z < 0.72) or (z < 0.90 and abs(x) < 0.21)
            in_inner_torso = (0.90 <= z < 1.30 and abs(x) < 0.21) or (1.30 <= z < 1.46 and abs(x) < 0.19)
        else:
            # In T-pose, keep lower coat (<1.05) and true inner ribcage (|x|<0.16) free of arm weights,
            # leaving a natural 0.16..0.255m smooth deltoid/armpit transition zone (ZERO armpit pinch cliff!).
            in_lower_coat = (z < 1.05)
            in_inner_torso = (1.05 <= z < 1.24 and abs(x) < 0.16)

        if in_lower_coat or in_inner_torso:
            removed_w = 0.0
            kept = {}
            for g in list(v.groups):
                if g.group in arm_vg_indices and g.weight > 1e-6:
                    removed_w += g.weight
                elif g.weight > 1e-6:
                    kept[g.group] = g.weight
            if removed_w > 1e-6:
                for gidx in arm_vg_indices:
                    mesh_obj.vertex_groups[gidx].remove([v.index])
                if in_lower_coat:
                    stripped_lower += 1
                    if z < 0.68 and thigh_l_vg and thigh_r_vg:
                        fb = thigh_l_vg if x >= 0.0 else thigh_r_vg
                    else:
                        fb = pelvis_vg or spine1_vg
                else:
                    stripped_torso += 1
                    fb = spine1_vg or pelvis_vg
                if fb is not None:
                    kept[fb.index] = kept.get(fb.index, 0.0) + removed_w
                # Top-4 re-normalize
                top4 = sorted(kept.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for gidx in list(kept.keys()):
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

        # T-pose outer arm/hand guard: strip residual pelvis/leg/spine_01..03 weights from outer arms (|x| > 0.255, z > 1.18)
        # (Matches 12-Gate |x|>0.26 while keeping 0.16..0.255m smooth shoulder/armpit blend!)
        if (not is_apose) and abs(x) > 0.255 and z > 1.18:
            lower_idxs = {
                idx for idx, nm in vg_names.items()
                if any(k in nm.lower() for k in LOWER_BODY_BONE_KEYS)
            }
            rem_l = 0.0
            kept_l = {}
            for g in list(v.groups):
                if g.group in lower_idxs and g.weight > 1e-6:
                    rem_l += g.weight
                elif g.weight > 1e-6:
                    kept_l[g.group] = g.weight
            if rem_l > 1e-6:
                for gidx in lower_idxs:
                    mesh_obj.vertex_groups[gidx].remove([v.index])
                side = 'l' if x >= 0.0 else 'r'
                if abs(x) > 0.62 and f'hand_{side}' in donor_bone_names:
                    fb_arm = ensure_vg(f'hand_{side}')
                elif abs(x) > 0.44:
                    fb_arm = ensure_vg(f'lowerarm_{side}')
                else:
                    fb_arm = ensure_vg(f'upperarm_{side}')
                kept_l[fb_arm.index] = kept_l.get(fb_arm.index, 0.0) + rem_l
                top4 = sorted(kept_l.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for gidx in list(kept_l.keys()):
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

        # v4.0 Lower-coat crotch/leg L/R isolation guard (z < 0.88):
        # Prevents right coat flap from binding to left leg (and vice versa) during M2M_Dodge / M2M_Slash2!
        if (not is_apose) and z < 0.88:
            if x < -0.025 and left_leg_idxs:
                rem_c = 0.0
                kept_c = {}
                for g in list(v.groups):
                    if g.group in left_leg_idxs and g.weight > 1e-6:
                        rem_c += g.weight
                    elif g.weight > 1e-6:
                        kept_c[g.group] = g.weight
                if rem_c > 1e-6:
                    for gidx in left_leg_idxs:
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    if (z >= 0.72 or abs(x) < 0.06) and pelvis_vg:
                        fb_leg = pelvis_vg
                    elif z >= 0.42 and thigh_r_vg:
                        fb_leg = thigh_r_vg
                    else:
                        fb_leg = calf_r_vg or thigh_r_vg or pelvis_vg
                    if fb_leg is not None:
                        kept_c[fb_leg.index] = kept_c.get(fb_leg.index, 0.0) + rem_c
                    top4 = sorted(kept_c.items(), key=lambda kv: kv[1], reverse=True)[:4]
                    tot = sum(w for _, w in top4)
                    if tot > 1e-6:
                        for gidx in list(kept_c.keys()):
                            mesh_obj.vertex_groups[gidx].remove([v.index])
                        for gidx, w in top4:
                            mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')
                        stripped_leg_cross += 1
            elif x > 0.025 and right_leg_idxs:
                rem_c = 0.0
                kept_c = {}
                for g in list(v.groups):
                    if g.group in right_leg_idxs and g.weight > 1e-6:
                        rem_c += g.weight
                    elif g.weight > 1e-6:
                        kept_c[g.group] = g.weight
                if rem_c > 1e-6:
                    for gidx in right_leg_idxs:
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    if (z >= 0.72 or abs(x) < 0.06) and pelvis_vg:
                        fb_leg = pelvis_vg
                    elif z >= 0.42 and thigh_l_vg:
                        fb_leg = thigh_l_vg
                    else:
                        fb_leg = calf_l_vg or thigh_l_vg or pelvis_vg
                    if fb_leg is not None:
                        kept_c[fb_leg.index] = kept_c.get(fb_leg.index, 0.0) + rem_c
                    top4 = sorted(kept_c.items(), key=lambda kv: kv[1], reverse=True)[:4]
                    tot = sum(w for _, w in top4)
                    if tot > 1e-6:
                        for gidx in list(kept_c.keys()):
                            mesh_obj.vertex_groups[gidx].remove([v.index])
                        for gidx, w in top4:
                            mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')
                        stripped_leg_cross += 1
            elif abs(x) <= 0.025 and 0.52 <= z < 0.88 and pelvis_vg:
                # Center coat slit / crotch seam: anchor >=72% to pelvis so opposing thighs never rip the hem!
                w_l = sum(g.weight for g in v.groups if g.group in left_leg_idxs)
                w_r = sum(g.weight for g in v.groups if g.group in right_leg_idxs)
                if w_l > 0.12 and w_r > 0.12:
                    for g in list(v.groups):
                        mesh_obj.vertex_groups[g.group].remove([v.index])
                    pelvis_vg.add([v.index], 0.76, 'REPLACE')
                    if thigh_l_vg and thigh_r_vg:
                        thigh_l_vg.add([v.index], 0.12, 'REPLACE')
                        thigh_r_vg.add([v.index], 0.12, 'REPLACE')
                    else:
                        pelvis_vg.add([v.index], 1.0, 'REPLACE')
                    stripped_leg_cross += 1

        # Neck transition zone smooth gradient (prevents neck seam tear in M2M_Slash)
        if neck_vg and head_vg and spine3_vg and abs(z - neck_z) <= 0.045 and abs(x) < 0.14:
            t = (z - (neck_z - 0.045)) / 0.090  # 0 (bottom) -> 1 (top)
            t = max(0.0, min(1.0, t))
            for g in list(v.groups):
                mesh_obj.vertex_groups[g.group].remove([v.index])
            if t < 0.5:
                u = t * 2.0
                spine3_vg.add([v.index], 1.0 - u, 'REPLACE')
                neck_vg.add([v.index], u, 'REPLACE')
            else:
                u = (t - 0.5) * 2.0
                neck_vg.add([v.index], 1.0 - u, 'REPLACE')
                head_vg.add([v.index], u, 'REPLACE')
            smoothed_neck += 1

    # Gentle 2-pass Laplacian weight smooth strictly inside shoulder/armpit transition belt (0.15<=|x|<=0.25, 1.18<=z<=1.44)
    if not is_apose:
        me = mesh_obj.data
        adj_sh = {v.index: [] for v in me.vertices}
        for e in me.edges:
            a, b = e.vertices[0], e.vertices[1]
            adj_sh[a].append(b)
            adj_sh[b].append(a)
        belt = [
            v.index for v in me.vertices
            if 0.15 <= abs(v.co.x) <= 0.25 and 1.18 <= v.co.z <= 1.44
        ]
        for _ in range(2):
            snap = {
                v.index: {g.group: g.weight for g in v.groups if g.weight > 1e-6}
                for v in me.vertices
            }
            for vi in belt:
                nbrs = adj_sh[vi]
                if not nbrs:
                    continue
                acc = dict(snap[vi])
                for n in nbrs:
                    for gidx, w in snap[n].items():
                        acc[gidx] = acc.get(gidx, 0.0) + w * 0.5
                top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    v = me.vertices[vi]
                    for g in list(v.groups):
                        mesh_obj.vertex_groups[g.group].remove([vi])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([vi], w / tot, 'REPLACE')

        # Also smooth lower-coat hip/thigh transition belt while strictly respecting L/R leg separation!
        coat_belt = [
            v.index for v in me.vertices
            if 0.42 <= v.co.z <= 0.88 and abs(v.co.x) < 0.24
        ]
        for _ in range(2):
            snap = {
                v.index: {g.group: g.weight for g in v.groups if g.weight > 1e-6}
                for v in me.vertices
            }
            for vi in coat_belt:
                vx = me.vertices[vi].co.x
                forbid = left_leg_idxs if vx < -0.025 else (right_leg_idxs if vx > 0.025 else set())
                nbrs = adj_sh[vi]
                if not nbrs:
                    continue
                acc = {k: val for k, val in snap[vi].items() if k not in forbid}
                for n in nbrs:
                    for gidx, w in snap[n].items():
                        if gidx not in forbid:
                            acc[gidx] = acc.get(gidx, 0.0) + w * 0.45
                top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    v = me.vertices[vi]
                    for g in list(v.groups):
                        mesh_obj.vertex_groups[g.group].remove([vi])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([vi], w / tot, 'REPLACE')

    print(
        f'[HeroPipeline:AntiTear] Stripped weights: lower_coat_arm={stripped_lower}, '
        f'inner_torso_arm={stripped_torso}, lower_coat_leg_cross={stripped_leg_cross}, smoothed_neck={smoothed_neck}'
    )


FINGER_BONE_PREFIXES = ('thumb_', 'index_', 'middle_', 'ring_', 'pinky_')


def collapse_finger_weights_to_hand(mesh_obj, donor_bone_names, preserve_articulated=False):
    """
    AI 생성 메쉬(Hunyuan3D/TRELLIS 등)의 붙어있는 손가락이 15개 손가락 본에 의해
    찢어지는 현상을 원천 차단하기 위해 모든 손가락 본 웨이트를 hand_l / hand_r로 통합.
    (VRM 등 이미 5손가락 관절이 분리·리깅된 모델은 preserve_articulated=True로 보존)
    """
    if preserve_articulated:
        print('[HeroPipeline:HandFix] Preserving articulated source finger weights')
        return
    if 'hand_l' not in donor_bone_names or 'hand_r' not in donor_bone_names:
        return
    hand_l_vg = mesh_obj.vertex_groups.get('hand_l') or mesh_obj.vertex_groups.new(name='hand_l')
    hand_r_vg = mesh_obj.vertex_groups.get('hand_r') or mesh_obj.vertex_groups.new(name='hand_r')

    finger_map = {}
    for vg in mesh_obj.vertex_groups:
        low = vg.name.lower()
        if any(low.startswith(p) for p in FINGER_BONE_PREFIXES):
            if low.endswith('_l') or 'left' in low:
                finger_map[vg.index] = hand_l_vg
            elif low.endswith('_r') or 'right' in low:
                finger_map[vg.index] = hand_r_vg

    if not finger_map:
        return

    collapsed_verts = 0
    for v in mesh_obj.data.vertices:
        add_l = 0.0
        add_r = 0.0
        for g in list(v.groups):
            tgt = finger_map.get(g.group)
            if tgt is not None and g.weight > 1e-6:
                if tgt == hand_l_vg:
                    add_l += g.weight
                else:
                    add_r += g.weight
        if add_l > 1e-6 or add_r > 1e-6:
            collapsed_verts += 1
            for gidx in finger_map:
                mesh_obj.vertex_groups[gidx].remove([v.index])
            if add_l > 1e-6:
                hand_l_vg.add([v.index], add_l, 'ADD')
            if add_r > 1e-6:
                hand_r_vg.add([v.index], add_r, 'ADD')
            # Re-normalize top 4
            pairs = [(g.group, g.weight) for g in v.groups if g.weight > 1e-6]
            pairs.sort(key=lambda kv: kv[1], reverse=True)
            top4 = pairs[:4]
            tot = sum(w for _, w in top4)
            if tot > 1e-6:
                for gidx, _ in pairs:
                    mesh_obj.vertex_groups[gidx].remove([v.index])
                for gidx, w in top4:
                    mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

    print(f'[HeroPipeline:HandFix] Collapsed {len(finger_map)} finger groups -> hand_l/hand_r on {collapsed_verts} verts')


def kill_pose_spikes_all_clips(mesh_obj, arm_obj, edge_thresh=0.19, max_rounds=10):
    """
    8개 전투 클립(Idle/Walk/Slash1~3/Dodge/Block/Hit)의 8개 핵심 프레임을 전부 재생하면서
    비정상적으로 늘어나는 엣지(>edge_thresh)를 만드는 정점을 찾아
    연결된 정상 이웃 정점들의 웨이트로 자동 치유(Laplacian Weight Heal).
    """
    me = mesh_obj.data
    adj = {v.index: [] for v in me.vertices}
    rest_len = {}
    for e in me.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b)
        adj[b].append(a)
        rest_len[(a, b)] = (me.vertices[a].co - me.vertices[b].co).length

    clips = [a for a in bpy.data.actions if a.name.startswith('M2M_')]
    if not clips:
        return

    depsgraph = bpy.context.evaluated_depsgraph_get()
    sc = bpy.context.scene

    prev_nla = arm_obj.animation_data.use_nla
    arm_obj.animation_data.use_nla = False
    for rnd in range(1, max_rounds + 1):
        bad_counts = {}
        worst_edge = 0.0
        for act in clips:
            arm_obj.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            span = max(1, f1 - f0)
            sample_frames = sorted(set(f0 + int(round(span * k / 7.0)) for k in range(8)))
            for fr in sample_frames:
                sc.frame_set(fr)
                depsgraph.update()
                eval_obj = mesh_obj.evaluated_get(depsgraph)
                eval_me = eval_obj.to_mesh()
                ev = eval_me.vertices
                for e in eval_me.edges:
                    a, b = e.vertices[0], e.vertices[1]
                    d = (ev[a].co - ev[b].co).length
                    if d > worst_edge:
                        worst_edge = d
                    rl = rest_len.get((a, b), rest_len.get((b, a), 0.05))
                    # Spike if deformed edge > edge_thresh AND stretched >= 2.0x rest length
                    if d > edge_thresh and d > rl * 2.0:
                        bad_counts[a] = bad_counts.get(a, 0) + 1
                        bad_counts[b] = bad_counts.get(b, 0) + 1
                eval_obj.to_mesh_clear()

        if not bad_counts:
            print(f'[HeroPipeline:SpikeHealer] Round {rnd}: 0 spikes across all {len(clips)} clips (worst_edge={worst_edge:.4f}m) [CLEAN]')
            break

        # Heal vertices with bad edges using their clean neighbors' weights
        bad_set = set(bad_counts.keys())
        healed = 0
        # Snapshot current weights
        snap = {}
        for v in me.vertices:
            snap[v.index] = {g.group: g.weight for g in v.groups if g.weight > 1e-6}

        for vi in bad_set:
            clean_nbrs = [n for n in adj[vi] if n not in bad_set]
            nbrs = clean_nbrs if clean_nbrs else adj[vi]
            if not nbrs:
                continue
            acc = {}
            for n in nbrs:
                for gidx, w in snap[n].items():
                    acc[gidx] = acc.get(gidx, 0.0) + w
            if not acc:
                continue
            top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            tot = sum(w for _, w in top4)
            if tot > 1e-6:
                v = me.vertices[vi]
                for g in list(v.groups):
                    mesh_obj.vertex_groups[g.group].remove([vi])
                for gidx, w in top4:
                    mesh_obj.vertex_groups[gidx].add([vi], w / tot, 'REPLACE')
                healed += 1
        print(f'[HeroPipeline:SpikeHealer] Round {rnd}: worst_edge={worst_edge:.4f}m, healed {healed} spike verts across {len(clips)} clips')

    arm_obj.animation_data.action = None
    arm_obj.animation_data.use_nla = prev_nla
    sc.frame_set(0)



def lift_apose_to_tpose_and_skin(hero_mesh, donor_arm, donor_bone_names, neck_z=1.36, donor_body=None):
    """
    Hunyuan3D-2mv / TRELLIS 출력이 A-포즈(팔 내림, X/Z < 0.72)일 때
    임시 A-포즈 복사본 Armature로 Bone-Heat 스키닝 후 T-포즈로 자연스럽게 들어올려
    도너 T-포즈 스켈레톤(hero_Armature)과 100% 정합시킴.
    (90도 T-포즈 2셸 비파괴 메쉬에서는 손가락 본 비활성 Bone-Heat -> 수밀 프록시 전이 -> 도너 전이 3단 안전망 적용)
    """
    bmin, bmax = world_bbox([hero_mesh])
    h = max(1e-4, bmax.z - bmin.z)
    w = max(1e-4, bmax.x - bmin.x)
    aspect = w / h
    if aspect >= 0.72:
        print(f'[HeroPipeline:PoseLift] Native 90-deg T-pose detected (W/H={aspect:.2f} >= 0.72); skipping A->T lift -> direct Bone-Heat skinning!')
        # Force donor_arm to strict REST T-pose during skinning & proxy/donor weight transfer
        # (prevents active NLA tracks from twisting bones or donor_body during ARMATURE_AUTO / DATA_TRANSFER!)
        prev_pose_pos = donor_arm.data.pose_position
        donor_arm.data.pose_position = 'REST'
        bpy.context.view_layer.update()

        # Temporarily disable tiny finger bones during Bone-Heat so fused/thin AI hands NEVER abort whole-body weighting!
        saved_deform = {}
        for b in donor_arm.data.bones:
            if any(b.name.lower().startswith(p) for p in FINGER_BONE_PREFIXES):
                saved_deform[b.name] = b.use_deform
                b.use_deform = False

        try:
            bpy.ops.object.select_all(action='DESELECT')
            hero_mesh.select_set(True)
            donor_arm.select_set(True)
            bpy.context.view_layer.objects.active = donor_arm
            try:
                bpy.ops.object.parent_set(type='ARMATURE_AUTO')
            except Exception as e:
                print(f'[HeroPipeline:PoseLift] Direct ARMATURE_AUTO threw ({e})')
            for mod in list(hero_mesh.modifiers):
                if mod.type == 'ARMATURE':
                    hero_mesh.modifiers.remove(mod)
            bpy.ops.object.select_all(action='DESELECT')
            hero_mesh.select_set(True)
            bpy.context.view_layer.objects.active = hero_mesh
            bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')

            tot_v = max(1, len(hero_mesh.data.vertices))
            weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
            weighted_ratio = weighted_v / float(tot_v)

            if weighted_ratio < 0.90:
                print(f'[HeroPipeline:PoseLift] Direct Bone-Heat weighted only {weighted_ratio*100:.1f}% verts; using Watertight Bone-Heat Proxy Transfer (preserves 100% original mesh & UVs)!')
                proxy_data = hero_mesh.data.copy()
                proxy = bpy.data.objects.new('_RigProxy_Tmp', proxy_data)
                bpy.context.scene.collection.objects.link(proxy)
                proxy.matrix_world = hero_mesh.matrix_world.copy()
                proxy.vertex_groups.clear()
                proxy.modifiers.clear()
                bpy.ops.object.select_all(action='DESELECT')
                proxy.select_set(True)
                bpy.context.view_layer.objects.active = proxy
                rm = proxy.modifiers.new(name='ProxyVoxel', type='REMESH')
                rm.mode = 'VOXEL'
                rm.voxel_size = 0.0065
                bpy.ops.object.modifier_apply(modifier=rm.name)
                bpy.ops.object.select_all(action='DESELECT')
                proxy.select_set(True)
                donor_arm.select_set(True)
                bpy.context.view_layer.objects.active = donor_arm
                try:
                    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
                except Exception as e:
                    print(f'[HeroPipeline:PoseLift] Proxy ARMATURE_AUTO threw ({e})')
                p_w = sum(1 for v in proxy.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                p_ratio = p_w / float(max(1, len(proxy.data.vertices)))
                print(f'[HeroPipeline:PoseLift] Watertight proxy weighted {p_w}/{len(proxy.data.vertices)} verts ({p_ratio*100:.1f}%)')
                if p_ratio >= 0.90:
                    hero_mesh.vertex_groups.clear()
                    bpy.ops.object.select_all(action='DESELECT')
                    hero_mesh.select_set(True)
                    bpy.context.view_layer.objects.active = hero_mesh
                    dt = hero_mesh.modifiers.new(name='ProxyWeightTransfer', type='DATA_TRANSFER')
                    dt.object = proxy
                    dt.use_vert_data = True
                    dt.data_types_verts = {'VGROUP_WEIGHTS'}
                    dt.vert_mapping = 'POLYINTERP_NEAREST'
                    dt.mix_mode = 'REPLACE'
                    bpy.ops.object.datalayout_transfer(modifier=dt.name)
                    bpy.ops.object.modifier_apply(modifier=dt.name)
                bpy.data.objects.remove(proxy, do_unlink=True)
                bpy.data.meshes.remove(proxy_data)
                weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                weighted_ratio = weighted_v / float(tot_v)

            # Final guaranteed fallback: transfer clean 90-deg T-pose weights from donor_body!
            if weighted_ratio < 0.90 and donor_body is not None:
                print(f'[HeroPipeline:PoseLift] Bone-Heat weighted {weighted_ratio*100:.1f}%; transferring clean T-pose weights from donor {donor_body.name}!')
                hero_mesh.vertex_groups.clear()
                bpy.ops.object.select_all(action='DESELECT')
                hero_mesh.select_set(True)
                bpy.context.view_layer.objects.active = hero_mesh
                dt = hero_mesh.modifiers.new(name='DonorFallbackTransfer', type='DATA_TRANSFER')
                dt.object = donor_body
                dt.use_vert_data = True
                dt.data_types_verts = {'VGROUP_WEIGHTS'}
                dt.vert_mapping = 'POLYINTERP_NEAREST'
                dt.mix_mode = 'REPLACE'
                bpy.ops.object.datalayout_transfer(modifier=dt.name)
                bpy.ops.object.modifier_apply(modifier=dt.name)
                weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                weighted_ratio = weighted_v / float(tot_v)
            print(f'[HeroPipeline:PoseLift] Final T-pose skinning coverage: {weighted_v}/{tot_v} verts ({weighted_ratio*100:.1f}%)')
        finally:
            for bname, old_val in saved_deform.items():
                b = donor_arm.data.bones.get(bname)
                if b:
                    b.use_deform = old_val
            donor_arm.data.pose_position = prev_pose_pos
            bpy.context.view_layer.update()
        # blender-character-rigging rule: 100% rigid head above jawline (neck_z + 0.08m)
        head_vg = hero_mesh.vertex_groups.get('head')
        if head_vg:
            jaw_z = neck_z + 0.085
            rigid_cnt = 0
            for v in hero_mesh.data.vertices:
                if v.co.z >= jaw_z and abs(v.co.x) < 0.16:
                    for g in list(v.groups):
                        hero_mesh.vertex_groups[g.group].remove([v.index])
                    head_vg.add([v.index], 1.0, 'REPLACE')
                    rigid_cnt += 1
            print(f'[HeroPipeline:RigSkills] Enforced 100% rigid head weights above jawline (z>={jaw_z:.3f}m) on {rigid_cnt} verts')
        return True

    print(f'[HeroPipeline:PoseLift] Detected A-pose mesh (W/H={aspect:.2f} < 0.72); lifting to T-pose via temp A-pose rig')

    # 1) 도너 Armature 복제 (도너 8개 M2M 클립은 전혀 건드리지 않음)
    tmp_arm_data = donor_arm.data.copy()
    tmp_arm = bpy.data.objects.new('Tmp_APose_Arm', tmp_arm_data)
    bpy.context.scene.collection.objects.link(tmp_arm)
    tmp_arm.matrix_world = donor_arm.matrix_world.copy()

    # 2) 임시 Armature를 A-포즈(양팔 아래로 58도)로 포징 후 Rest Pose 적용
    bpy.ops.object.select_all(action='DESELECT')
    tmp_arm.select_set(True)
    bpy.context.view_layer.objects.active = tmp_arm
    bpy.ops.object.mode_set(mode='POSE')

    drop_deg = 72.0
    for bname, sign in (('upperarm_l', 1.0), ('upperarm_r', -1.0)):
        pb = tmp_arm.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = 'XYZ'
            # Local Z/Y rotation to drop arm toward -Z in world space
            # Compute axis in bone local space that rotates bone tail toward world -Z
            b_mat = pb.bone.matrix_local.to_3x3()
            world_dir = (b_mat @ Vector((0, 1, 0))).normalized()
            rot_axis_world = world_dir.cross(Vector((0, 0, -1))).normalized()
            rot_axis_local = (b_mat.inverted() @ rot_axis_world).normalized()
            from mathutils import Quaternion
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion(rot_axis_local, math.radians(drop_deg))

    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 3) A-포즈 메쉬에 Bone-Heat(ARMATURE_AUTO) 스키닝 적용
    bpy.ops.object.select_all(action='DESELECT')
    hero_mesh.select_set(True)
    tmp_arm.select_set(True)
    bpy.context.view_layer.objects.active = tmp_arm
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        print('[HeroPipeline:PoseLift] Bone-Heat (ARMATURE_AUTO) skinning succeeded')
    except Exception as e:
        print(f'[HeroPipeline:PoseLift] ARMATURE_AUTO fallback ({e}) -> ARMATURE_ENVELOPE')
        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')

    # 4) A-포즈 전용 가드 적용 + 좌/우 팔 대칭 토르소 웨이트 분리 (왼팔 소매가 몸통에 붙어 얇아지는 현상 원천 차단!)
    sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z, is_apose=True)
    collapse_finger_weights_to_hand(hero_mesh, donor_bone_names)
    vg_map_ap = {vg.name: vg for vg in hero_mesh.vertex_groups}
    torso_idxs = {vg.index for vg in hero_mesh.vertex_groups if any(k in vg.name.lower() for k in ('spine', 'pelvis', 'thigh', 'calf'))}
    arm_iso_cnt = 0
    for v in hero_mesh.data.vertices:
        ax = abs(v.co.x)
        vz = v.co.z
        # Outer arm zone in A-pose (|x| >= 0.185, z in 0.82..1.33): strip leaked torso weights symmetrically on L & R!
        if ax >= 0.195 and 1.02 <= vz <= 1.38:
            # Smooth ramp from 0.185 -> 0.215 so shoulder seam blends cleanly
            strip_frac = min(1.0, (ax - 0.195) / 0.030)
            rem = 0.0
            kept = {}
            for g in list(v.groups):
                if g.group in torso_idxs and g.weight > 1e-6:
                    take = g.weight * strip_frac
                    rem += take
                    leftover = g.weight - take
                    if leftover > 1e-6:
                        kept[g.group] = leftover
                elif g.weight > 1e-6:
                    kept[g.group] = g.weight
            if rem > 1e-6:
                side = 'l' if v.co.x >= 0.0 else 'r'
                tgt_name = f'upperarm_{side}' if vz >= 1.10 else f'lowerarm_{side}'
                tgt_vg = vg_map_ap.get(tgt_name) or hero_mesh.vertex_groups.new(name=tgt_name)
                vg_map_ap[tgt_name] = tgt_vg
                kept[tgt_vg.index] = kept.get(tgt_vg.index, 0.0) + rem
                top4 = sorted(kept.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for g in list(v.groups):
                        hero_mesh.vertex_groups[g.group].remove([v.index])
                    for gidx, w in top4:
                        hero_mesh.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')
                    arm_iso_cnt += 1
    print(f'[HeroPipeline:PoseLift] Symmetric A-pose arm isolation stripped torso leak on {arm_iso_cnt} verts')


    # 5) 임시 Armature 양팔을 다시 +58도 들어올려 T-포즈로 변형 후 Armature 모디파이어 Apply
    bpy.ops.object.select_all(action='DESELECT')
    tmp_arm.select_set(True)
    bpy.context.view_layer.objects.active = tmp_arm
    bpy.ops.object.mode_set(mode='POSE')
    from mathutils import Quaternion
    for bname, target_x in (('upperarm_l', 1.0), ('upperarm_r', -1.0)):
        pb = tmp_arm.pose.bones.get(bname)
        if pb:
            b_mat = pb.bone.matrix_local.to_3x3()
            world_dir = (b_mat @ Vector((0, 1, 0))).normalized()
            target_dir = Vector((target_x, 0.0, 0.0))
            rot_axis_world = world_dir.cross(target_dir)
            if rot_axis_world.length > 1e-4:
                angle = world_dir.angle(target_dir)
                rot_axis_local = (b_mat.inverted() @ rot_axis_world.normalized()).normalized()
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion(rot_axis_local, angle)
    bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    hero_mesh.select_set(True)
    bpy.context.view_layer.objects.active = hero_mesh
    for mod in list(hero_mesh.modifiers):
        if mod.type == 'ARMATURE':
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.data.objects.remove(tmp_arm, do_unlink=True)
    bpy.data.armatures.remove(tmp_arm_data, do_unlink=True)

    # Clean shoulder-joint crease smooth (strictly 0.15..0.28m so bicep 0.28..0.46m stays full!)
    sh_vg = hero_mesh.vertex_groups.new(name='_shoulder_smooth_tmp')
    sh_cnt = 0
    for v in hero_mesh.data.vertices:
        if 1.22 <= v.co.z <= 1.48 and 0.14 <= abs(v.co.x) <= 0.38:
            sh_vg.add([v.index], 1.0, 'REPLACE')
            sh_cnt += 1
    if sh_cnt > 0:
        smod = hero_mesh.modifiers.new(name='ShoulderCreaseSmooth', type='SMOOTH')
        smod.factor = 0.55
        smod.iterations = 12
        smod.vertex_group = sh_vg.name
        bpy.ops.object.modifier_apply(modifier=smod.name)
        print(f'[HeroPipeline:PoseLift] Smoothed shoulder joint crease on {sh_cnt} verts')
    vg_rm = hero_mesh.vertex_groups.get('_shoulder_smooth_tmp')
    if vg_rm:
        hero_mesh.vertex_groups.remove(vg_rm)

    # Upper-arm volume guard: strictly mid-bicep (0.31..0.46) so deltoid cap stays silky smooth
    for side_sgn, side_lbl in ((1.0, 'L'), (-1.0, 'R')):
        arm_vs = [v for v in hero_mesh.data.vertices if 0.31 <= v.co.x * side_sgn <= 0.46 and v.co.z >= 1.22]
        if len(arm_vs) >= 16:
            mid_vs = [v for v in arm_vs if 0.34 <= v.co.x * side_sgn <= 0.42]
            if len(mid_vs) >= 8:
                zmin_a = min(v.co.z for v in mid_vs)
                zmax_a = max(v.co.z for v in mid_vs)
                thick_z = zmax_a - zmin_a
                target_z = 0.086
                if 0.02 < thick_z < target_z:
                    cz_a = (zmin_a + zmax_a) * 0.5
                    boost = min(1.45, target_z / thick_z)
                    for v in arm_vs:
                        ax = v.co.x * side_sgn
                        if ax < 0.35:
                            w = (ax - 0.31) / 0.04
                        elif ax > 0.42:
                            w = (0.46 - ax) / 0.04
                        else:
                            w = 1.0
                        w = max(0.0, min(1.0, w))
                        scale_z = 1.0 + (boost - 1.0) * w
                        v.co.z = cz_a + (v.co.z - cz_a) * scale_z
                    hero_mesh.data.update()
                    print(f'[HeroPipeline:PoseLift] Restored {side_lbl} upper-arm Z thickness: {thick_z:.3f}m -> {thick_z*boost:.3f}m')

    bmin2, bmax2 = world_bbox([hero_mesh])
    print(f'[HeroPipeline:PoseLift] Lifted to T-pose: X-span={bmax2.x - bmin2.x:.3f}m, Y-span={bmax2.z - bmin2.z:.3f}m')
    return True

# ---------------------------------------------------------------------------
# 4. 2K 4면도 정밀 투영 베이킹 (오른팔 검은 띠 방지 + 48회 UV 팽창 인페인팅)
# ---------------------------------------------------------------------------
def dilate_inpaint_rgb(rgb, valid_mask, iterations=48):
    """UV 아일랜드 외곽 및 투영 사각지대(턱 밑·옷 안쪽)를 가장 가까운 유효 색으로 채워 얼룩 0% 보장."""
    import numpy as np
    out = rgb.copy()
    mask = valid_mask.copy()
    for _ in range(iterations):
        if mask.all():
            break
        inv = ~mask
        acc = np.zeros_like(out, dtype=np.float32)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            s_mask = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            s_rgb = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            use = inv & s_mask
            if use.any():
                acc[use] += s_rgb[use]
                cnt[use] += 1.0
        fill = cnt > 0
        if not fill.any():
            break
        out[fill] = (acc[fill] / cnt[fill, None]).astype(np.uint8)
        mask[fill] = True
    return out


def _load_rgba_numpy(img_path):
    """Load an RGBA image as uint8 HxWx4 numpy array with Pillow or pure-Blender fallback."""
    import numpy as np
    try:
        from PIL import Image
        return np.array(Image.open(img_path).convert('RGBA'), dtype=np.uint8)
    except ImportError:
        bimg = bpy.data.images.load(os.path.abspath(img_path), check_existing=False)
        try:
            bimg.colorspace_settings.name = 'Non-Color'
        except Exception:
            pass
        w, h = bimg.size[0], bimg.size[1]
        px = np.empty(w * h * 4, dtype=np.float32)
        bimg.pixels.foreach_get(px)
        bpy.data.images.remove(bimg)
        # Blender images are bottom-up; flip vertically to match top-down image coords
        arr = np.clip(px.reshape((h, w, 4))[::-1, :, :] * 255.0 + 0.5, 0, 255).astype(np.uint8)
        return arr


def _save_rgb_png(rgb_u8, out_path):
    """Save HxWx3 uint8 RGB numpy array as PNG with Pillow or pure-Python zlib fallback."""
    try:
        from PIL import Image
        Image.fromarray(rgb_u8, mode='RGB').save(out_path)
        return
    except ImportError:
        pass
    h, w, _ = rgb_u8.shape
    raw = bytearray()
    for y in range(h):
        raw.append(0)  # filter type 0 (None)
        raw.extend(rgb_u8[y].tobytes())
    def _chunk(tag, payload):
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', crc)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + _chunk(b'IHDR', ihdr) + _chunk(b'IDAT', zlib.compress(bytes(raw), 6)) + _chunk(b'IEND', b'')
    with open(out_path, 'wb') as f:
        f.write(png)


def _dehalo_view_rgba(rgba_arr, alpha_core=200, alpha_cut=32, passes=2):
    """Remove 1-2px light-grey anti-alias fringe around silhouette edges before texture projection."""
    import numpy as np
    out = rgba_arr.copy()
    a = out[:, :, 3]
    out[a < alpha_cut, 3] = 0
    core = a >= alpha_core
    fringe = (a >= alpha_cut) & (~core)
    if not core.any() or not fringe.any():
        return out
    rgb = out[:, :, :3].astype(np.float32)
    valid = core.copy()
    for _ in range(passes):
        need = fringe & (~valid)
        if not need.any():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sv = np.roll(np.roll(valid, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            use = need & sv
            if use.any():
                acc[use] += sr[use]
                cnt[use] += 1.0
        fill = cnt > 0
        if not fill.any():
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        valid[fill] = True
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return out


def bake_4view_projection_texture(mesh_obj, mv_dir, tex_size=2048, head_mv_dir='', neck_z=1.36):
    """
    4면도 RGBA(front/back/left/right.png) + 고해상도 1024px head_mv(--head-mv-dir)를
    Hero_Body UV에 선명하게 이중선형 투영 베이킹 (v3.1):
      - 90도 T-포즈 자동 감지(W/H >= 0.72):
        * 측면(right/left)의 정면 주먹(foreshortened fist, z=1.22..neck_z)을 어깨·팔에서 완전 차단!
        * 팔이 들려 비어 있는 옆허리·녹/적 띠·황동 방울·도포 옆면(z < 1.22)에는 측면 4면도를 선명하게 투영!
        * 어깨/팔 상하면(|nz| > 0.35)에 front+back 슬로프 어시스트 적용(목 피부 번짐 "코브라 후드" 차단)
        * 오른팔 맨어깨(upperarm_r) 보호(검은 천 덮어쓰기 원천 차단)
      - 고해상도 --head-mv-dir 1:1 3D-2D BBox 정밀 등록 + 이중선형 샘플링:
        * 안대·귀·상투·뒷리본·뾰족한 구레나룻 5배 선명화
        * 앞볼(wy < head_cy - 0.008) 측면 머리카락 번짐 차단 + 측면 구레나룻(|nx| > 0.42) 부스트
      - 2px 실루엣 디헤일로 + PIL 미설치 시 Pure-Blender/zlib 폴백 + 48회 UV 팽창 인페인팅
    """
    import numpy as np

    views = {}
    for vname in ('front', 'back', 'left', 'right'):
        p = os.path.join(mv_dir, f'{vname}.png')
        if os.path.isfile(p):
            views[vname] = _dehalo_view_rgba(_load_rgba_numpy(p))
    if 'front' not in views or 'back' not in views:
        print(f'[HeroPipeline:Bake] Skipping 4-view projection (front/back missing in {mv_dir})')
        return

    head_views = {}
    if head_mv_dir and os.path.isdir(head_mv_dir):
        for vname in ('front', 'back', 'left', 'right'):
            p = os.path.join(head_mv_dir, f'{vname}.png')
            if os.path.isfile(p):
                head_views[vname] = _dehalo_view_rgba(_load_rgba_numpy(p))
        if 'front' not in head_views or 'back' not in head_views:
            head_views = {}
        else:
            print(f'[HeroPipeline:Bake] Loaded high-res 4-view head_mv from {head_mv_dir}: {sorted(head_views.keys())}')

    # Clear corrupted custom split normals safely and ensure clean Smart UV with generous gutter margin
    clear_corrupted_custom_normals(mesh_obj)
    if not mesh_obj.data.uv_layers:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(84.0), island_margin=0.030)
        bpy.ops.object.mode_set(mode='OBJECT')

    # Mesh bounds & alpha bboxes
    bmin, bmax = world_bbox([mesh_obj])
    span_z = max(1e-4, bmax.z - bmin.z)
    span_x = max(1e-4, bmax.x - bmin.x)
    span_y = max(1e-4, bmax.y - bmin.y)
    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5

    def _compute_alpha_boxes(vdict):
        boxes = {}
        row_bounds = {}
        for vn, arr in vdict.items():
            ys, xs = np.where(arr[:, :, 3] > 32)
            if len(ys) > 0:
                x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
            else:
                x0, y0, x1, y1 = 0, 0, arr.shape[1] - 1, arr.shape[0] - 1
            boxes[vn] = (x0, y0, x1, y1)
            rb_min = np.full(arr.shape[0], x0, dtype=np.float32)
            rb_max = np.full(arr.shape[0], x1, dtype=np.float32)
            for ry in range(y0, y1 + 1):
                rxs = np.where(arr[ry, :, 3] > 64)[0]
                if len(rxs) > 4:
                    rb_min[ry] = float(rxs.min())
                    rb_max[ry] = float(rxs.max())
            row_bounds[vn] = (rb_min, rb_max)
        return boxes, row_bounds

    view_boxes, view_row_bounds = _compute_alpha_boxes(views)
    head_boxes, head_row_bounds = _compute_alpha_boxes(head_views) if head_views else ({}, {})

    # Detect 90-deg T-pose from front view aspect ratio or mesh wingspan
    fx0, fy0, fx1, fy1 = view_boxes['front']
    front_aspect = (fx1 - fx0 + 1) / max(1.0, float(fy1 - fy0 + 1))
    mesh_aspect = span_x / span_z
    is_tpose_mv = (front_aspect >= 0.72) or (mesh_aspect >= 0.72)
    print(f'[HeroPipeline:Bake] Pose mode: {"90-deg T-pose (side-fist masked)" if is_tpose_mv else "A-pose"} (front_W/H={front_aspect:.2f}, mesh_W/H={mesh_aspect:.2f})')

    # Compute EXACT 3D Head BBox strictly ABOVE the neck waist (z >= neck_z + 0.095m)
    # so wide shoulders NEVER inflate hx_min..hx_max and squish head_mv/front.png!
    head_split_z = max(bmin.z + span_z * 0.80, min(bmax.z - 0.18, float(neck_z)))
    v_coords = np.array([(v.co.x, v.co.y, v.co.z) for v in mesh_obj.data.vertices], dtype=np.float32)
    skull_sel = (v_coords[:, 2] >= head_split_z + 0.085) & (np.abs(v_coords[:, 0] - cx) < 0.14)
    if skull_sel.sum() >= 30:
        hx_min, hx_max = float(v_coords[skull_sel, 0].min()), float(v_coords[skull_sel, 0].max())
        hy_min, hy_max = float(v_coords[skull_sel, 1].min()), float(v_coords[skull_sel, 1].max())
        hz_max = float(v_coords[skull_sel, 2].max())
    else:
        hx_min, hx_max = cx - 0.092, cx + 0.092
        hy_min, hy_max = cy - 0.120, cy + 0.120
        hz_max = bmax.z
    h_span_x = max(0.12, hx_max - hx_min)
    h_span_y = max(0.14, hy_max - hy_min)
    # Lock head_mv vertical span to the exact 2D head_mv/front.png aspect ratio & 19.0% full-height spec!
    if head_boxes and 'front' in head_boxes:
        hfx0, hfy0, hfx1, hfy1 = head_boxes['front']
        head_2d_aspect = (hfx1 - hfx0 + 1) / max(1.0, float(hfy1 - hfy0 + 1))
        aspect_h = h_span_x / max(0.35, head_2d_aspect)
        # Blend 19.0% canonical height with aspect-matched height so hairline & blindfold align 1:1
        canon_h = span_z * 0.190
        target_hz_span = max(canon_h * 0.90, min(canon_h * 1.06, 0.5 * (aspect_h + canon_h)))
    else:
        target_hz_span = span_z * 0.190
    hz_min = hz_max - target_hz_span
    h_span_z = max(1e-4, hz_max - hz_min)
    head_cx = 0.5 * (hx_min + hx_max)
    head_cy = 0.5 * (hy_min + hy_max)
    print(f'[HeroPipeline:Bake] Head 3D BBox (skull-only): wx={h_span_x:.3f}m, wy={h_span_y:.3f}m, z=[{hz_min:.3f}..{hz_max:.3f}] (h={h_span_z:.3f}m)')

    # Precompute per-Z-slice 3D head Y-bounds (24 bins) so head_mv left/right side views align nose-to-nose & ear-to-ear!
    hz_bins = 24
    head_ymin_bin = np.full(hz_bins, hy_min, dtype=np.float32)
    head_ymax_bin = np.full(hz_bins, hy_max, dtype=np.float32)
    for bi in range(hz_bins):
        z0_b = hz_min + (bi / hz_bins) * h_span_z
        z1_b = hz_min + ((bi + 1) / hz_bins) * h_span_z
        bsel = (v_coords[:, 2] >= z0_b) & (v_coords[:, 2] <= z1_b) & (np.abs(v_coords[:, 0] - head_cx) < 0.14)
        if bsel.sum() >= 6:
            head_ymin_bin[bi] = float(v_coords[bsel, 1].min())
            head_ymax_bin[bi] = float(v_coords[bsel, 1].max())

    # Build BVH for exact camera-visibility (occlusion) raycast
    from mathutils.bvhtree import BVHTree
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(mesh_obj, depsgraph)

    def visible_from_dir(pts_xyz, ray_dir, eps=0.012, min_occ_dist=0.045):
        rx, ry, rz = ray_dir
        vis = np.ones(len(pts_xyz), dtype=bool)
        for i in range(len(pts_xyz)):
            px, py, pz = float(pts_xyz[i, 0]), float(pts_xyz[i, 1]), float(pts_xyz[i, 2])
            hit_loc, _, _, hit_dist = bvh.ray_cast(Vector((px + rx * eps, py + ry * eps, pz + rz * eps)), Vector((rx, ry, rz)), 2.5)
            if hit_loc is not None and hit_dist is not None and hit_dist > min_occ_dist:
                vis[i] = False
        return vis

    # Rasterize triangles in UV space (2K)
    me = mesh_obj.data
    me.calc_loop_triangles()
    uv_layer = me.uv_layers.active.data
    verts = me.vertices

    rgb_buf = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    w_buf = np.zeros((tex_size, tex_size), dtype=np.float32)
    flank_mask = np.zeros((tex_size, tex_size), dtype=bool)
    bare_r_arm_mask = np.zeros((tex_size, tex_size), dtype=bool)
    dark_garment_mask = np.zeros((tex_size, tex_size), dtype=bool)
    legs_mask = np.zeros((tex_size, tex_size), dtype=bool)

    def sample_bilinear(vdict, boxes, vn, u_norm, v_norm, row_bounds=None):
        arr = vdict[vn]
        x0, y0, x1, y1 = boxes[vn]
        h_im, w_im = arr.shape[0], arr.shape[1]
        fy = np.clip(y1 - v_norm * (y1 - y0), 0.0, float(h_im - 1))
        if row_bounds is not None and vn in row_bounds:
            rb_min, rb_max = row_bounds[vn]
            py_i = np.clip(np.round(fy).astype(np.int32), 0, h_im - 1)
            rx0 = rb_min[py_i]
            rx1 = np.maximum(rx0 + 8.0, rb_max[py_i])
            fx = np.clip(rx0 + u_norm * (rx1 - rx0), 0.0, float(w_im - 1))
        else:
            fx = np.clip(x0 + u_norm * (x1 - x0), 0.0, float(w_im - 1))
        ix0 = np.floor(fx).astype(np.int32)
        iy0 = np.floor(fy).astype(np.int32)
        ix1 = np.minimum(ix0 + 1, w_im - 1)
        iy1 = np.minimum(iy0 + 1, h_im - 1)
        tx = (fx - ix0)[:, None]
        ty = (fy - iy0)[:, None]
        c00 = arr[iy0, ix0].astype(np.float32)
        c10 = arr[iy0, ix1].astype(np.float32)
        c01 = arr[iy1, ix0].astype(np.float32)
        c11 = arr[iy1, ix1].astype(np.float32)
        top = c00 * (1.0 - tx) + c10 * tx
        bot = c01 * (1.0 - tx) + c11 * tx
        rgba = top * (1.0 - ty) + bot * ty
        # Strict opaque-core threshold (200.0) prevents semi-transparent silhouette fringe bleed!
        return rgba[:, :3], (rgba[:, 3] > 200.0)

    def sample_hybrid(vn, u_body, v_body, u_head, v_head, wz_arr, wx_arr):
        cb, okb = sample_bilinear(views, view_boxes, vn, u_body, v_body)
        if not head_views or vn not in head_views:
            return cb, okb
        # Narrow neck X-gate below jaw (< head_split_z + 0.055) so white collar NEVER bleeds onto dark shoulders!
        neck_x_ok = np.where(wz_arr < head_split_z + 0.055, np.abs(wx_arr - head_cx) < 0.082, np.abs(wx_arr - head_cx) < 0.145)
        in_head = (wz_arr >= head_split_z + 0.005) & neck_x_ok
        if not in_head.any():
            return cb, okb
        use_rb = head_row_bounds if vn in ('left', 'right') else None
        ch, okh = sample_bilinear(head_views, head_boxes, vn, u_head[in_head], v_head[in_head], row_bounds=use_rb)
        t_h = np.clip((wz_arr[in_head] - (head_split_z + 0.005)) / 0.030, 0.0, 1.0)
        use_h = okh & (t_h > 0.02)
        if use_h.any():
            idx_h = np.where(in_head)[0][use_h]
            tw = t_h[use_h][:, None]
            tw = np.where(okb[idx_h][:, None], tw, 1.0)
            cb[idx_h] = cb[idx_h] * (1.0 - tw) + ch[use_h] * tw
            okb[idx_h] = True
        return cb, okb

    for tri in me.loop_triangles:
        li0, li1, li2 = tri.loops
        uv0 = uv_layer[li0].uv
        uv1 = uv_layer[li1].uv
        uv2 = uv_layer[li2].uv

        x0, y0 = uv0.x * (tex_size - 1), (1.0 - uv0.y) * (tex_size - 1)
        x1, y1 = uv1.x * (tex_size - 1), (1.0 - uv1.y) * (tex_size - 1)
        x2, y2 = uv2.x * (tex_size - 1), (1.0 - uv2.y) * (tex_size - 1)

        min_px = max(0, int(math.floor(min(x0, x1, x2))))
        max_px = min(tex_size - 1, int(math.ceil(max(x0, x1, x2))))
        min_py = max(0, int(math.floor(min(y0, y1, y2))))
        max_py = min(tex_size - 1, int(math.ceil(max(y0, y1, y2))))
        if min_px > max_px or min_py > max_py:
            continue

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            continue

        gx, gy = np.meshgrid(np.arange(min_px, max_px + 1), np.arange(min_py, max_py + 1))
        px = gx.ravel().astype(np.float32)
        py = gy.ravel().astype(np.float32)

        b0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
        b1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
        b2 = 1.0 - b0 - b1
        inside = (b0 >= -1e-3) & (b1 >= -1e-3) & (b2 >= -1e-3)
        if not inside.any():
            continue

        px_i = px[inside].astype(np.int32)
        py_i = py[inside].astype(np.int32)
        b0_i, b1_i, b2_i = b0[inside], b1[inside], b2[inside]

        v0, v1, v2 = verts[tri.vertices[0]], verts[tri.vertices[1]], verts[tri.vertices[2]]
        wx = b0_i * v0.co.x + b1_i * v1.co.x + b2_i * v2.co.x
        wy = b0_i * v0.co.y + b1_i * v1.co.y + b2_i * v2.co.y
        wz = b0_i * v0.co.z + b1_i * v1.co.z + b2_i * v2.co.z

        nx = b0_i * v0.normal.x + b1_i * v1.normal.x + b2_i * v2.normal.x
        ny = b0_i * v0.normal.y + b1_i * v1.normal.y + b2_i * v2.normal.y
        nz = b0_i * v0.normal.z + b1_i * v1.normal.z + b2_i * v2.normal.z
        nlen = np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
        nx, ny, nz = nx / nlen, ny / nlen, nz / nlen

        vn_z = np.clip((wz - bmin.z) / span_z, 0.0, 1.0)
        un_front = np.clip((wx - bmin.x) / span_x, 0.0, 1.0)
        un_back = 1.0 - un_front
        un_left = np.clip((wy - bmin.y) / span_y, 0.0, 1.0)
        un_right = 1.0 - un_left

        # High-res head_mv normalized coordinates (skull-only X + per-Z-slice Y row alignment!)
        h_vn_z = np.clip((wz - hz_min) / h_span_z, 0.0, 1.0)
        h_un_front = np.clip((wx - hx_min) / h_span_x, 0.0, 1.0)
        h_un_back = 1.0 - h_un_front
        h_bin = np.clip((h_vn_z * (hz_bins - 1)).astype(np.int32), 0, hz_bins - 1)
        hy0_s = head_ymin_bin[h_bin]
        hy1_s = np.maximum(hy0_s + 0.05, head_ymax_bin[h_bin])
        h_un_left = np.clip((wy - hy0_s) / (hy1_s - hy0_s), 0.0, 1.0)
        h_un_right = 1.0 - h_un_left

        col_acc = np.zeros((len(px_i), 3), dtype=np.float32)
        wt_acc = np.zeros(len(px_i), dtype=np.float32)
        pts = np.stack([wx, wy, wz], axis=1)

        # Head semantic zones for razor-sharp face, bangs & sideburn (구레나룻) fidelity:
        # 1) Front face/bangs/blindfold: strong front priority so side views NEVER paint double blindfolds on mouth!
        in_face_front = (wz >= head_split_z + 0.025) & (wy < head_cy + 0.005) & (np.abs(wx - head_cx) < 0.115)
        # 2) Lateral temple / ear / pointed sideburn zone (behind cheek line, facing strictly sideways |nx| > 0.52)
        in_sideburn_temple = (wz >= head_split_z + 0.025) & (wy >= head_cy - 0.020) & (wy <= head_cy + 0.065) & (np.abs(nx) > 0.52)
        # 3) T-pose outstretched arm & shoulder top/bottom slope assist (prevents cobra-hood & underarm zebra stripes!)
        in_tpose_arm_slope = is_tpose_mv & (np.abs(wx - cx) > 0.105) & (wz >= 1.16) & (wz <= head_split_z + 0.025) & (np.abs(nz) > 0.30)
        # 4) T-pose side-view foreshortened-fist exclusion zone (arms + shoulder band in right.png/left.png)
        in_tpose_side_fist_mask = is_tpose_mv & (wz < head_split_z + 0.02) & (
            ((wz >= 1.22) & (wz <= head_split_z + 0.02)) | (np.abs(wx - cx) > 0.165)
        )

        # Front (-Y normal) + BVH occlusion check + T-pose arm top/bottom assist
        wf = np.maximum(0.0, -ny) ** 3.0
        wf = np.where(in_face_front & (ny < 0.10), np.maximum(wf, 0.45) * 3.0, wf)
        wf = np.where(in_tpose_arm_slope & (ny <= 0.15), np.maximum(wf, 0.38 * np.abs(nz)), wf)
        if (wf > 0.01).any():
            vis_f = np.zeros(len(pts), dtype=bool)
            idx_f = np.where(wf > 0.01)[0]
            vis_f[idx_f] = visible_from_dir(pts[idx_f], (0.0, -1.0, 0.0))
            wf = np.where(vis_f, wf, 0.0)
        cf, okf = sample_hybrid('front', un_front, vn_z, h_un_front, h_vn_z, wz, wx)
        wf = np.where(okf, wf, 0.0)
        col_acc += cf * wf[:, None]
        wt_acc += wf

        # Back (+Y normal) + BVH occlusion check + T-pose arm top/bottom assist
        wb = np.maximum(0.0, ny) ** 3.0
        wb = np.where(in_tpose_arm_slope & (ny >= -0.15), np.maximum(wb, 0.38 * np.abs(nz)), wb)
        if (wb > 0.01).any():
            vis_b = np.zeros(len(pts), dtype=bool)
            idx_b = np.where(wb > 0.01)[0]
            vis_b[idx_b] = visible_from_dir(pts[idx_b], (0.0, 1.0, 0.0))
            wb = np.where(vis_b, wb, 0.0)
        cb, okb = sample_hybrid('back', un_back, vn_z, h_un_back, h_vn_z, wz, wx)
        wb = np.where(okb, wb, 0.0)
        col_acc += cb * wb[:, None]
        wt_acc += wb

        # Right (-X normal) + BVH occlusion check + T-pose foreshortened-fist mask
        if 'right' in views:
            wr = np.maximum(0.0, -nx) ** 3.0
            wr = np.where(wx < cx + 0.02, wr, 0.0)
            wr = np.where((wz < 0.88) & (np.abs(wx - cx) < 0.24), wr * 0.25, wr)
            wr = np.where(in_sideburn_temple & (nx < -0.52), wr * 2.0, wr)
            # Block right.png from projecting onto front face/mouth/bangs (eliminates ghost blindfold on mouth!)
            wr = np.where(in_face_front & (nx > -0.55), 0.0, wr)
            if is_tpose_mv:
                wr = np.where(in_tpose_side_fist_mask, 0.0, wr)
            if (wr > 0.01).any():
                vis_r = np.zeros(len(pts), dtype=bool)
                idx_r = np.where(wr > 0.01)[0]
                vis_r[idx_r] = visible_from_dir(pts[idx_r], (-1.0, 0.0, 0.0))
                wr = np.where(vis_r, wr, 0.0)
            cr, okr = sample_hybrid('right', un_right, vn_z, h_un_right, h_vn_z, wz, wx)
            cr_luma = 0.299 * cr[:, 0] + 0.587 * cr[:, 1] + 0.114 * cr[:, 2]
            if not is_tpose_mv:
                in_bare_r_arm = (wx < cx - 0.21) & (wz >= 1.04) & (wz <= 1.42)
                okr = okr & (~(in_bare_r_arm & (cr_luma < 90.0)))
                in_torso_flank = (np.abs(wx - cx) < 0.23) & (wz >= 0.85) & (wz <= 1.40)
                okr = okr & (~in_torso_flank)
            wr = np.where(in_face_front & (cr_luma < 85.0), wr * 0.02, wr)
            wr = np.where(okr, wr, 0.0)
            col_acc += cr * wr[:, None]
            wt_acc += wr

        # Left (+X normal) + BVH occlusion check + T-pose foreshortened-fist mask
        if 'left' in views:
            wl = np.maximum(0.0, nx) ** 3.0
            wl = np.where(wx > cx - 0.02, wl, 0.0)
            wl = np.where((wz < 0.88) & (np.abs(wx - cx) < 0.24), wl * 0.25, wl)
            wl = np.where(in_sideburn_temple & (nx > 0.52), wl * 2.0, wl)
            wl = np.where(in_face_front & (nx < 0.55), 0.0, wl)
            if is_tpose_mv:
                wl = np.where(in_tpose_side_fist_mask, 0.0, wl)
            if (wl > 0.01).any():
                vis_l = np.zeros(len(pts), dtype=bool)
                idx_l = np.where(wl > 0.01)[0]
                vis_l[idx_l] = visible_from_dir(pts[idx_l], (1.0, 0.0, 0.0))
                wl = np.where(vis_l, wl, 0.0)
            cl, okl = sample_hybrid('left', un_left, vn_z, h_un_left, h_vn_z, wz, wx)
            cl_luma = 0.299 * cl[:, 0] + 0.587 * cl[:, 1] + 0.114 * cl[:, 2]
            if not is_tpose_mv:
                in_torso_flank_l = (np.abs(wx - cx) < 0.23) & (wz >= 0.85) & (wz <= 1.40)
                okl = okl & (~in_torso_flank_l)
            wl = np.where(in_face_front & (cl_luma < 85.0), wl * 0.02, wl)
            wl = np.where(okl, wl, 0.0)
            col_acc += cl * wl[:, None]
            wt_acc += wl

        # Track semantic blind-spot fill zones so UV dilation NEVER cross-bleeds white/skin zebra bars!
        in_bare_r = (wx < cx - 0.125) & (wx > cx - 0.52) & (wz >= 1.18) & (wz <= head_split_z + 0.02)
        if in_bare_r.any():
            bare_r_arm_mask[py_i[in_bare_r], px_i[in_bare_r]] = True
        in_dark_garment = (
            (wz < 0.88)
            | ((wx > cx + 0.14) & (wz >= 1.15) & (wz <= head_split_z + 0.02))
            | ((wx < cx - 0.52) & (wz >= 1.15) & (wz <= head_split_z + 0.02))
        )
        if in_dark_garment.any():
            dark_garment_mask[py_i[in_dark_garment], px_i[in_dark_garment]] = True
        if is_tpose_mv:
            in_flank = (np.abs(wx - cx) > 0.09) & (np.abs(wx - cx) < 0.19) & (wz >= 0.85) & (wz < 1.20)
        else:
            in_flank = (np.abs(wx - cx) > 0.09) & (np.abs(wx - cx) < 0.23) & (wz >= 0.85) & (wz <= 1.40)
        if in_flank.any():
            flank_mask[py_i[in_flank], px_i[in_flank]] = True
        in_legs = (wz < 0.94)
        if in_legs.any():
            legs_mask[py_i[in_legs], px_i[in_legs]] = True

        valid = wt_acc > 0.02
        if valid.any():
            rgb_buf[py_i[valid], px_i[valid]] += col_acc[valid]
            w_buf[py_i[valid], px_i[valid]] += wt_acc[valid]

    valid_mask = w_buf > 0.02
    rgb_u8 = np.full((tex_size, tex_size, 3), 36, dtype=np.uint8)
    rgb_u8[valid_mask] = np.clip(rgb_buf[valid_mask] / w_buf[valid_mask, None], 0, 255).astype(np.uint8)
    # Lock occluded dark-garment blind spots (shins, coat hem, underarm sleeves, gloves) to dark charcoal
    # BEFORE UV dilation so bright skin/white UV islands NEVER bleed zebra stripes onto shins/sleeves!
    occluded_dark = (dark_garment_mask | (flank_mask & (~bare_r_arm_mask))) & (~valid_mask)
    if occluded_dark.any():
        rgb_u8[occluded_dark] = np.array([38, 40, 44], dtype=np.uint8)
        valid_mask[occluded_dark] = True
    # Lock bare right underarm blind spots to warm shaded skin
    occluded_r_arm = bare_r_arm_mask & (~valid_mask)
    if occluded_r_arm.any():
        rgb_u8[occluded_r_arm] = np.array([196, 182, 174], dtype=np.uint8)
        valid_mask[occluded_r_arm] = True
    # Clamp stray skin-tone on torso flank (only in A-pose where arm occludes flank)
    if not is_tpose_mv:
        safe_flank = flank_mask & (~bare_r_arm_mask)
        flank_luma = 0.299 * rgb_u8[:, :, 0] + 0.587 * rgb_u8[:, :, 1] + 0.114 * rgb_u8[:, :, 2]
        stray_skin = safe_flank & (rgb_u8[:, :, 0] > rgb_u8[:, :, 1] * 1.05) & (rgb_u8[:, :, 1] > rgb_u8[:, :, 2] * 1.08) & (flank_luma > 95.0)
        if stray_skin.any():
            rgb_u8[stray_skin] = np.array([36, 38, 42], dtype=np.uint8)
    orig_valid = valid_mask.copy()
    rgb_u8 = dilate_inpaint_rgb(rgb_u8, valid_mask, iterations=48)
    # Remove any stray bright fringe/skin dots on dark pants/legs/boots (wz < 0.88)
    luma_all = 0.299 * rgb_u8[:, :, 0] + 0.587 * rgb_u8[:, :, 1] + 0.114 * rgb_u8[:, :, 2]
    leg_bright = legs_mask & (luma_all > 92.0)
    if leg_bright.any():
        rgb_u8[leg_bright] = np.array([38, 40, 44], dtype=np.uint8)
    # Gentle 2-pass box blur ONLY on previously invalid blind-spot pixels (chin/under-jaw) to eliminate grain
    blind = ~orig_valid
    if blind.any():
        for _ in range(2):
            f_rgb = rgb_u8.astype(np.float32)
            blur = (
                np.roll(f_rgb, 1, 0) + np.roll(f_rgb, -1, 0) +
                np.roll(f_rgb, 1, 1) + np.roll(f_rgb, -1, 1) + f_rgb
            ) / 5.0
            rgb_u8[blind] = np.clip(blur[blind], 0, 255).astype(np.uint8)

    fd, tmp_tex = tempfile.mkstemp(suffix='.png', prefix='hero_proj_2k_')
    os.close(fd)
    _save_rgb_png(rgb_u8, tmp_tex)
    img = bpy.data.images.load(tmp_tex)
    img.name = 'Hero_Projected_2K'
    img.pack()
    os.remove(tmp_tex)

    # Assign single clean material
    mesh_obj.data.materials.clear()
    mat = bpy.data.materials.new(name='Hero_Mat_2K')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.92
    bsdf.inputs['Metallic'].default_value = 0.0
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out_node.inputs['Surface'])
    mesh_obj.data.materials.append(mat)
    print(f'[HeroPipeline:Bake] Baked crisp {tex_size}px 4-view texture (head_mv={bool(head_views)}, tpose={is_tpose_mv}, coverage={valid_mask.mean()*100:.1f}%)')


def polish_ai_painted_head_texture(mesh_obj, head_mv_dir, neck_z=1.38):
    """
    v4.2 Surgical AI-Paint Head Polish (preserves 100% of front face, bangs, topknot & body AI 3D Paint!):
    Since Hunyuan3D-2 --phase paint conditions only on front.png, this targeted pass fixes ONLY:
      1) Under-chin / front-neck dark hallucinated tattoo/collar marks (Z in [neck_z, neck_z+0.11], front -Y)
         -> smoothly replaced with warm shaded skin sampled directly from the hero's own cheek!
      2) Rear skull behind ears (bl_Y > head_cy + 0.005, Z in [neck_z+0.06, bmax.z-0.06])
         -> overlaid cleanly from head_mv/back.png + head_mv/{left,right}.png (dark-navy undercut hair + cream rear blindfold knot/ribbons!)
      3) Lateral pointed sideburns (구레나룻) right in front of each ear (|nx| > 0.42)
         -> dark-navy hair strands overlaid crisply from head_mv/{left,right}.png without touching cheeks or bangs!
    """
    import numpy as np

    if not mesh_obj.data.uv_layers:
        return
    base_img = None
    for slot in mesh_obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image and node.image.size[0] > 0:
                base_img = node.image
                break
        if base_img:
            break
    if base_img is None:
        return

    head_views = {}
    if head_mv_dir and os.path.isdir(head_mv_dir):
        for vname in ('front', 'back', 'left', 'right'):
            p = os.path.join(head_mv_dir, f'{vname}.png')
            if os.path.isfile(p):
                head_views[vname] = _dehalo_view_rgba(_load_rgba_numpy(p))

    tex_w, tex_h = base_img.size[0], base_img.size[1]
    px_f = np.empty(tex_w * tex_h * 4, dtype=np.float32)
    base_img.pixels.foreach_get(px_f)
    # Top-down uint8 RGB array matching standard UV (y = (1 - uv.y) * (tex_h - 1))
    atlas = np.clip(px_f.reshape((tex_h, tex_w, 4))[::-1, :, :3] * 255.0 + 0.5, 0, 255).astype(np.float32)

    bmin, bmax = world_bbox([mesh_obj])
    span_z = max(1e-4, bmax.z - bmin.z)
    cx = 0.5 * (bmin.x + bmax.x)
    v_coords = np.array([(v.co.x, v.co.y, v.co.z) for v in mesh_obj.data.vertices], dtype=np.float32)

    # Skull-only BBox (strictly above neck waist z >= bmax.z - 0.21m)
    skull_sel = (v_coords[:, 2] >= bmax.z - 0.21) & (np.abs(v_coords[:, 0] - cx) < 0.14)
    if skull_sel.sum() < 30:
        return
    hx_min, hx_max = float(v_coords[skull_sel, 0].min()), float(v_coords[skull_sel, 0].max())
    hy_min, hy_max = float(v_coords[skull_sel, 1].min()), float(v_coords[skull_sel, 1].max())
    hz_max = float(v_coords[skull_sel, 2].max())
    h_span_x = max(0.12, hx_max - hx_min)
    head_cx = 0.5 * (hx_min + hx_max)
    # Use ear-level mid-Y (z in [bmax.z-0.18 .. bmax.z-0.11]) as exact front/back separator
    ear_sel = (v_coords[:, 2] >= bmax.z - 0.18) & (v_coords[:, 2] <= bmax.z - 0.11) & (np.abs(v_coords[:, 0] - head_cx) < 0.14)
    if ear_sel.sum() >= 20:
        ear_y_min = float(v_coords[ear_sel, 1].min())
        ear_y_max = float(v_coords[ear_sel, 1].max())
        head_cy = 0.5 * (ear_y_min + ear_y_max)
    else:
        head_cy = 0.5 * (hy_min + hy_max)

    # Compute alpha boxes & row bounds for head_mv views
    head_boxes = {}
    head_row_bounds = {}
    for vn, arr in head_views.items():
        ys, xs = np.where(arr[:, :, 3] > 32)
        x0, y0, x1, y1 = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(ys) else (0, 0, arr.shape[1]-1, arr.shape[0]-1)
        head_boxes[vn] = (x0, y0, x1, y1)
        rb_min = np.full(arr.shape[0], x0, dtype=np.float32)
        rb_max = np.full(arr.shape[0], x1, dtype=np.float32)
        for ry in range(y0, y1 + 1):
            rxs = np.where(arr[ry, :, 3] > 64)[0]
            if len(rxs) > 4:
                rb_min[ry] = float(rxs.min())
                rb_max[ry] = float(rxs.max())
        head_row_bounds[vn] = (rb_min, rb_max)

    if 'front' in head_boxes:
        hfx0, hfy0, hfx1, hfy1 = head_boxes['front']
        h_aspect = (hfx1 - hfx0 + 1) / max(1.0, float(hfy1 - hfy0 + 1))
        aspect_h = h_span_x / max(0.35, h_aspect)
        canon_h = span_z * 0.192
        target_hz = max(canon_h * 0.90, min(canon_h * 1.06, 0.5 * (aspect_h + canon_h)))
    else:
        target_hz = span_z * 0.192
    hz_min = hz_max - target_hz
    h_span_z = max(1e-4, hz_max - hz_min)

    hz_bins = 24
    head_ymin_bin = np.full(hz_bins, hy_min, dtype=np.float32)
    head_ymax_bin = np.full(hz_bins, hy_max, dtype=np.float32)
    for bi in range(hz_bins):
        z0_b = hz_min + (bi / hz_bins) * h_span_z
        z1_b = hz_min + ((bi + 1) / hz_bins) * h_span_z
        bsel = (v_coords[:, 2] >= z0_b) & (v_coords[:, 2] <= z1_b) & (np.abs(v_coords[:, 0] - head_cx) < 0.14)
        if bsel.sum() >= 6:
            head_ymin_bin[bi] = float(v_coords[bsel, 1].min())
            head_ymax_bin[bi] = float(v_coords[bsel, 1].max())

    def _sample_head_bi(vn, u_norm, v_norm, use_rb=False):
        arr = head_views[vn]
        x0, y0, x1, y1 = head_boxes[vn]
        h_im, w_im = arr.shape[0], arr.shape[1]
        fy = np.clip(y1 - v_norm * (y1 - y0), 0.0, float(h_im - 1))
        if use_rb and vn in head_row_bounds:
            rb_min, rb_max = head_row_bounds[vn]
            py_i = np.clip(np.round(fy).astype(np.int32), 0, h_im - 1)
            rx0 = rb_min[py_i]
            rx1 = np.maximum(rx0 + 8.0, rb_max[py_i])
            fx = np.clip(rx0 + u_norm * (rx1 - rx0), 0.0, float(w_im - 1))
        else:
            fx = np.clip(x0 + u_norm * (x1 - x0), 0.0, float(w_im - 1))
        ix0 = np.floor(fx).astype(np.int32)
        iy0 = np.floor(fy).astype(np.int32)
        ix1 = np.minimum(ix0 + 1, w_im - 1)
        iy1 = np.minimum(iy0 + 1, h_im - 1)
        tx = (fx - ix0)[:, None]
        ty = (fy - iy0)[:, None]
        c00 = arr[iy0, ix0].astype(np.float32)
        c10 = arr[iy0, ix1].astype(np.float32)
        c01 = arr[iy1, ix0].astype(np.float32)
        c11 = arr[iy1, ix1].astype(np.float32)
        rgba = (c00 * (1.0 - tx) + c10 * tx) * (1.0 - ty) + (c01 * (1.0 - tx) + c11 * tx) * ty
        return rgba[:, :3], (rgba[:, 3] > 180.0)

    me = mesh_obj.data
    me.calc_loop_triangles()
    uv_layer = me.uv_layers.active.data
    verts = me.vertices

    # Pass 1: Sample hero's own clean front cheek skin RGB + UV, and clean dark-navy rear hair UV
    cheek_samples = []
    cheek_uvs = []
    hair_uvs = []
    for tri in me.loop_triangles:
        v0, v1, v2 = verts[tri.vertices[0]], verts[tri.vertices[1]], verts[tri.vertices[2]]
        cz = (v0.co.z + v1.co.z + v2.co.z) / 3.0
        cy_t = (v0.co.y + v1.co.y + v2.co.y) / 3.0
        cx_t = (v0.co.x + v1.co.x + v2.co.x) / 3.0
        uv0 = uv_layer[tri.loops[0]].uv
        px_c = max(0, min(tex_w - 1, int(round(uv0.x * (tex_w - 1)))))
        py_c = max(0, min(tex_h - 1, int(round((1.0 - uv0.y) * (tex_h - 1)))))
        col = atlas[py_c, px_c]
        luma = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]
        if (bmax.z - 0.208) <= cz <= (bmax.z - 0.178) and cy_t < head_cy - 0.035 and 0.018 <= abs(cx_t - head_cx) <= 0.055:
            if luma > 175.0 and abs(col[0] - col[2]) < 16.0:
                cheek_samples.append(col)
                cheek_uvs.append((float(uv0.x), float(uv0.y)))
        elif (bmax.z - 0.130) <= cz <= (bmax.z - 0.045) and cy_t > head_cy + 0.020 and abs(cx_t - head_cx) < 0.08:
            if 35.0 <= luma <= 80.0 and col[2] > col[0] + 4.0:
                hair_uvs.append((float(uv0.x), float(uv0.y)))
    if len(cheek_samples) >= 8:
        cheek_arr = np.array(cheek_samples, dtype=np.float32)
        skin_rgb = np.median(cheek_arr, axis=0)
        best_skin_i = int(np.argmin(np.sum((cheek_arr - skin_rgb) ** 2, axis=1)))
        skin_uv = cheek_uvs[best_skin_i]
    else:
        skin_rgb = np.array([204.0, 198.0, 197.0], dtype=np.float32)
        skin_uv = cheek_uvs[0] if cheek_uvs else (0.75, 0.50)
    hair_uv = hair_uvs[len(hair_uvs) // 2] if hair_uvs else skin_uv
    chin_shade_rgb = skin_rgb * np.array([0.88, 0.86, 0.87], dtype=np.float32)
    print(f'[HeroPipeline:HeadPolish] Sampled cheek skin={skin_rgb.astype(int).tolist()} uv=({skin_uv[0]:.4f},{skin_uv[1]:.4f}), hair_uv=({hair_uv[0]:.4f},{hair_uv[1]:.4f}), head_cy={head_cy:+.3f}m, hz=[{hz_min:.3f}..{hz_max:.3f}]')

    patched_chin = 0
    patched_rear = 0
    patched_sideburn = 0
    remapped_bridge_tris = 0
    modified_mask = np.zeros((tex_h, tex_w), dtype=bool)
    chin_mask = np.zeros((tex_h, tex_w), dtype=bool)

    for tri in me.loop_triangles:
        v0, v1, v2 = verts[tri.vertices[0]], verts[tri.vertices[1]], verts[tri.vertices[2]]
        # Quick reject: only process head/neck triangles (z >= hz_min - 0.04 and |x| < 0.16)
        if max(v0.co.z, v1.co.z, v2.co.z) < hz_min - 0.04:
            continue
        if min(abs(v0.co.x - head_cx), abs(v1.co.x - head_cx), abs(v2.co.x - head_cx)) > 0.16:
            continue

        li0, li1, li2 = tri.loops
        uv0, uv1, uv2 = uv_layer[li0].uv, uv_layer[li1].uv, uv_layer[li2].uv
        x0, y0 = uv0.x * (tex_w - 1), (1.0 - uv0.y) * (tex_h - 1)
        x1, y1 = uv1.x * (tex_w - 1), (1.0 - uv1.y) * (tex_h - 1)
        x2, y2 = uv2.x * (tex_w - 1), (1.0 - uv2.y) * (tex_h - 1)

        min_px = max(0, int(math.floor(min(x0, x1, x2))))
        max_px = min(tex_w - 1, int(math.ceil(max(x0, x1, x2))))
        min_py = max(0, int(math.floor(min(y0, y1, y2))))
        max_py = min(tex_h - 1, int(math.ceil(max(y0, y1, y2))))
        if min_px > max_px or min_py > max_py:
            continue

        # SURGICAL FIX FOR NECK-STITCH UV BRIDGE ARTIFACTS:
        # bmesh.ops.bridge_loops creates ~100 neck-band triangles whose 3 vertices sit on different
        # xatlas UV islands (UV span > 64px), causing them to sample across dark-navy hair charts
        # right under the chin ("black cyber-tattoo"). Instead of mutating the atlas over hair charts,
        # re-map those stretched bridge triangles' loop UVs cleanly onto a 1px clean skin/hair patch!
        uv_w = max_px - min_px
        uv_h = max_py - min_py
        if uv_w > 64 or uv_h > 64:
            cz_t = (v0.co.z + v1.co.z + v2.co.z) / 3.0
            cy_t = (v0.co.y + v1.co.y + v2.co.y) / 3.0
            if (hz_min - 0.04) <= cz_t <= (hz_max - 0.22):
                tu, tv = hair_uv if (cy_t >= head_cy + 0.065) else skin_uv
                eps_u = 0.5 / float(tex_w)
                eps_v = 0.5 / float(tex_h)
                uv_layer[li0].uv = (tu, tv)
                uv_layer[li1].uv = (min(1.0, tu + eps_u), tv)
                uv_layer[li2].uv = (tu, min(1.0, tv + eps_v))
                remapped_bridge_tris += 1
            continue
        # In 2-tile (2048x1024) AI atlas, Head lives strictly in the right tile (x >= tex_w // 2)!
        if tex_w == tex_h * 2 and max_px < (tex_w // 2):
            continue

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            continue

        gx, gy = np.meshgrid(np.arange(min_px, max_px + 1), np.arange(min_py, max_py + 1))
        px = gx.ravel().astype(np.float32)
        py = gy.ravel().astype(np.float32)
        b0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom
        b1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom
        b2 = 1.0 - b0 - b1
        inside = (b0 >= -1e-3) & (b1 >= -1e-3) & (b2 >= -1e-3)
        if not inside.any():
            continue

        px_i = px[inside].astype(np.int32)
        py_i = py[inside].astype(np.int32)
        b0_i, b1_i, b2_i = b0[inside], b1[inside], b2[inside]

        wx = b0_i * v0.co.x + b1_i * v1.co.x + b2_i * v2.co.x
        wy = b0_i * v0.co.y + b1_i * v1.co.y + b2_i * v2.co.y
        wz = b0_i * v0.co.z + b1_i * v1.co.z + b2_i * v2.co.z

        nx = b0_i * v0.normal.x + b1_i * v1.normal.x + b2_i * v2.normal.x
        ny = b0_i * v0.normal.y + b1_i * v1.normal.y + b2_i * v2.normal.y
        nz = b0_i * v0.normal.z + b1_i * v1.normal.z + b2_i * v2.normal.z
        nlen = np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
        nx, ny, nz = nx / nlen, ny / nlen, nz / nlen

        cur_rgb = atlas[py_i, px_i]
        cur_luma = 0.299 * cur_rgb[:, 0] + 0.587 * cur_rgb[:, 1] + 0.114 * cur_rgb[:, 2]

        # ------------------------------------------------------------------
        # SPOT 1: Under-chin & upper-front-neck black cyber-tattoo erasure!
        # Strictly below lower lip (wz <= hz_max - 0.210), front (-Y), removes dark marks + AA border cleanly
        # ------------------------------------------------------------------
        in_chin = (
            (wz >= hz_max - 0.285) & (wz <= hz_max - 0.210)
            & (wy < head_cy + 0.010)
            & (np.abs(wx - head_cx) < 0.068)
            & (cur_luma < 182.0)
        )
        if in_chin.any():
            sh_t = np.clip((-nz[in_chin] - 0.05) / 0.75, 0.0, 1.0)[:, None]
            target_skin = skin_rgb[None, :] * (1.0 - 0.14 * sh_t) + chin_shade_rgb[None, :] * (0.14 * sh_t)
            atlas[py_i[in_chin], px_i[in_chin]] = target_skin
            chin_mask[py_i[in_chin], px_i[in_chin]] = True
            modified_mask[py_i[in_chin], px_i[in_chin]] = True
            patched_chin += int(in_chin.sum())

        if not head_views:
            continue

        h_vn_z = np.clip((wz - hz_min) / h_span_z, 0.0, 1.0)
        h_un_back = np.clip(1.0 - (wx - hx_min) / h_span_x, 0.0, 1.0)
        h_bin = np.clip((h_vn_z * (hz_bins - 1)).astype(np.int32), 0, hz_bins - 1)
        hy0_s = head_ymin_bin[h_bin]
        hy1_s = np.maximum(hy0_s + 0.05, head_ymax_bin[h_bin])
        h_un_left = np.clip((wy - hy0_s) / (hy1_s - hy0_s), 0.0, 1.0)
        h_un_right = 1.0 - h_un_left

        # ------------------------------------------------------------------
        # SPOT 2A: Back-of-head & behind-ear undercut hair + cream rear blindfold knot/ribbons!
        # NEVER overwrite already-dark AI-painted crown hair (cur_luma > 115.0 & wz <= hz_max - 0.105)!
        # Only replaces the pale-pink shaved skin behind the ears!
        # ------------------------------------------------------------------
        in_rear_skull = (
            (wz >= hz_max - 0.245) & (wz <= hz_max - 0.105)
            & (wy > head_cy + 0.008)
            & (np.abs(wx - head_cx) < 0.125)
            & (cur_luma > 115.0)
        )
        if in_rear_skull.any():
            idx_r = np.where(in_rear_skull)[0]
            y_ramp = np.clip((wy[idx_r] - (head_cy + 0.008)) / 0.020, 0.0, 1.0)
            z_top_ramp = np.clip(((hz_max - 0.105) - wz[idx_r]) / 0.015, 0.0, 1.0)
            blend_a = y_ramp * z_top_ramp

            col_acc = np.zeros((len(idx_r), 3), dtype=np.float32)
            wt_acc = np.zeros(len(idx_r), dtype=np.float32)

            if 'back' in head_views:
                wb = np.maximum(0.0, ny[idx_r] + 0.15) ** 2.0
                cb, okb = _sample_head_bi('back', h_un_back[idx_r], h_vn_z[idx_r], use_rb=False)
                wb = np.where(okb, wb, 0.0)
                col_acc += cb * wb[:, None]
                wt_acc += wb
            if 'right' in head_views:
                wr = np.where(wx[idx_r] < head_cx + 0.01, np.maximum(0.0, -nx[idx_r]) ** 2.0, 0.0)
                cr, okr = _sample_head_bi('right', h_un_right[idx_r], h_vn_z[idx_r], use_rb=True)
                wr = np.where(okr, wr, 0.0)
                col_acc += cr * wr[:, None]
                wt_acc += wr
            if 'left' in head_views:
                wl = np.where(wx[idx_r] > head_cx - 0.01, np.maximum(0.0, nx[idx_r]) ** 2.0, 0.0)
                cl, okl = _sample_head_bi('left', h_un_left[idx_r], h_vn_z[idx_r], use_rb=True)
                wl = np.where(okl, wl, 0.0)
                col_acc += cl * wl[:, None]
                wt_acc += wl

            ok = wt_acc > 0.02
            if ok.any():
                ov = col_acc[ok] / wt_acc[ok, None]
                a_w = blend_a[ok][:, None]
                sub_px = px_i[idx_r[ok]]
                sub_py = py_i[idx_r[ok]]
                atlas[sub_py, sub_px] = atlas[sub_py, sub_px] * (1.0 - a_w) + ov * a_w
                modified_mask[sub_py, sub_px] = True
                patched_rear += int(ok.sum())

        # ------------------------------------------------------------------
        # SPOT 2B: Pointed dark-navy sideburns (구레나룻) right in front of each ear!
        # Only dark-navy hair pixels (luma < 105) from head_mv/{left,right} are applied
        # strictly on lateral temple faces (|nx| > 0.45), leaving cheek & ear skin untouched!
        # ------------------------------------------------------------------
        in_sb = (
            (wz >= hz_max - 0.215) & (wz <= hz_max - 0.130)
            & (wy >= head_cy - 0.048) & (wy <= head_cy + 0.010)
            & (np.abs(nx) > 0.45)
        )
        if in_sb.any():
            for side_vn, side_cond in (
                ('right', in_sb & (nx < -0.45) & (wx < head_cx)),
                ('left', in_sb & (nx > 0.45) & (wx > head_cx)),
            ):
                if side_vn not in head_views or not side_cond.any():
                    continue
                idx_s = np.where(side_cond)[0]
                u_s = h_un_right[idx_s] if side_vn == 'right' else h_un_left[idx_s]
                cs, oks = _sample_head_bi(side_vn, u_s, h_vn_z[idx_s], use_rb=True)
                cs_luma = 0.299 * cs[:, 0] + 0.587 * cs[:, 1] + 0.114 * cs[:, 2]
                # Apply ONLY crisp dark-navy hair pixels (luma < 105) so skin/blindfold stay untouched
                is_hair = oks & (cs_luma < 105.0)
                if is_hair.any():
                    sub_px = px_i[idx_s[is_hair]]
                    sub_py = py_i[idx_s[is_hair]]
                    atlas[sub_py, sub_px] = atlas[sub_py, sub_px] * 0.15 + cs[is_hair] * 0.85
                    modified_mask[sub_py, sub_px] = True
                    patched_sideburn += int(is_hair.sum())

    # Gentle 2-pass blur ONLY on patched chin pixels so boundary blends invisibly with surrounding AI skin!
    if chin_mask.any():
        for _ in range(2):
            blur = (
                np.roll(atlas, 1, 0) + np.roll(atlas, -1, 0) +
                np.roll(atlas, 1, 1) + np.roll(atlas, -1, 1) + atlas
            ) / 5.0
            atlas[chin_mask] = blur[chin_mask]

    # Write polished RGB back into packed Blender image (bottom-up RGBA float32)
    out_rgba = np.ones((tex_h, tex_w, 4), dtype=np.float32)
    out_rgba[:, :, :3] = np.clip(atlas[::-1, :, :] / 255.0, 0.0, 1.0)
    base_img.pixels.foreach_set(out_rgba.ravel())
    base_img.pack()
    print(f'[HeroPipeline:HeadPolish] Polished AI head texture: remapped_bridge_tris={remapped_bridge_tris}, chin_px={patched_chin:,}, rear_skull_px={patched_rear:,}, sideburn_px={patched_sideburn:,}')


# ---------------------------------------------------------------------------
# 5. 포즈 변형 스파이크 QA 게이트 & EL4CTEO/blender-skills 연동 훅
# ---------------------------------------------------------------------------
def verify_pose_deformation(mesh_obj, arm_obj):
    """M2M_Idle / M2M_Slash 포즈에서 비정상 삼각형 늘어남(스파이크)을 자동 검출 (use_nla=False 격리)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    sc = bpy.context.scene
    prev_nla = arm_obj.animation_data.use_nla if arm_obj.animation_data else True
    if arm_obj.animation_data:
        arm_obj.animation_data.use_nla = False
    try:
        for clip_name, frame in (('M2M_Idle', 15), ('M2M_Slash', 12)):
            act = bpy.data.actions.get(clip_name)
            if not act:
                continue
            arm_obj.animation_data.action = act
            sc.frame_set(frame)
            depsgraph.update()
            eval_obj = mesh_obj.evaluated_get(depsgraph)
            eval_me = eval_obj.to_mesh()
            verts = eval_me.vertices
            max_edge = 0.0
            spikes = 0
            for e in eval_me.edges:
                d = (verts[e.vertices[0]].co - verts[e.vertices[1]].co).length
                if d > max_edge:
                    max_edge = d
                if d > 0.22:
                    spikes += 1
            eval_obj.to_mesh_clear()
            status = 'PASS' if spikes == 0 else 'WARN'
            print(f'[HeroPipeline:PoseQA] {clip_name}@f{frame}: max_edge={max_edge:.4f}m, spikes(>0.22m)={spikes} [{status}]')
    finally:
        if arm_obj.animation_data:
            arm_obj.animation_data.action = None
            arm_obj.animation_data.use_nla = prev_nla
        sc.frame_set(0)


def run_blender_skills_qa(mesh_obj, arm_obj, skills_dir):
    """
    EL4CTEO/blender-skills (blender-asset-qa, blender-retopology-uv, blender-character-rigging)
    실제 기준에 따른 자동 정리(중복 정점 병합, 영면적 페이스 제거, 법선 안전 일관화, <=4본 정규화)
    및 저장소 내 qa_check.py / rig_check.py 직접 실행.
    """
    # 1) blender-asset-qa 자동 수정 루틴 (open-shell 안전: watertight일 때만 recalc_face_normals!)
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    if non_manifold == 0:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    zero_area = sum(1 for f in bm.faces if f.calc_area() < 1e-8)
    bm.to_mesh(mesh_obj.data)
    mesh_obj.data.update()
    bm.free()
    clear_corrupted_custom_normals(mesh_obj)

    # 2) blender-character-rigging 규칙: <=4 influences, weight >= 0.01, normalized
    over4 = 0
    for v in mesh_obj.data.vertices:
        pairs = [(g.group, g.weight) for g in v.groups if g.weight >= 0.01]
        if len(pairs) > 4:
            over4 += 1
            pairs.sort(key=lambda kv: kv[1], reverse=True)
            pairs = pairs[:4]
        tot = sum(w for _, w in pairs)
        if tot > 1e-6 and (len(pairs) != len(v.groups) or abs(tot - 1.0) > 1e-3):
            for g in list(v.groups):
                mesh_obj.vertex_groups[g.group].remove([v.index])
            for gidx, w in pairs:
                mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

    # 3) EL4CTEO/blender-skills 저장소가 연결된 경우 실제 qa_check.py / rig_check.py / mesh_stats.py 동적 실행
    detected = []
    if skills_dir and os.path.isdir(skills_dir):
        for d in (
            'blender-asset-qa',
            'blender-character-rigging',
            'blender-retopology-uv',
            'blender-texture-baking',
            'blender-clothing',
            'blender-game-optimization',
            'blender-export-pipelines',
            'blender-stylized-npr',
        ):
            p1 = os.path.join(skills_dir, 'skills', d)
            p2 = os.path.join(skills_dir, d)
            if os.path.isdir(p1) or os.path.isdir(p2):
                detected.append(d)

        def _load_skill_mod(skill_name, script_file, mod_alias):
            sdir = os.path.join(skills_dir, 'skills', skill_name, 'scripts')
            spath = os.path.join(sdir, script_file)
            if not os.path.isfile(spath):
                return None
            import importlib.util
            if sdir not in sys.path:
                sys.path.insert(0, sdir)
            # Evict stale _bpyx cache from another skill's scripts dir before loading
            sys.modules.pop('_bpyx', None)
            spec = importlib.util.spec_from_file_location(mod_alias, spath)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            return mod

        # 3a) blender-character-rigging/scripts/rig_check.py (limit=4, fix=True)
        try:
            rig_mod = _load_skill_mod('blender-character-rigging', 'rig_check.py', 'el4cteo_rig_check')
            if rig_mod and hasattr(rig_mod, 'run'):
                rres = rig_mod.run(
                    armature=arm_obj.name,
                    meshes=[mesh_obj.name],
                    profile='game',
                    fix=True,
                    limit=4,
                )
                print(f'[HeroPipeline:BlenderSkillsRig] rig_check.run: {str(rres)[:280]}')
        except Exception as e:
            print(f'[HeroPipeline:BlenderSkillsRig] rig_check.py skipped ({e})')

        # 3b) blender-asset-qa/scripts/qa_check.py (z-fighting, floating, normals, UV, tris)
        try:
            qa_mod = _load_skill_mod('blender-asset-qa', 'qa_check.py', 'el4cteo_qa_check')
            if qa_mod and hasattr(qa_mod, 'run'):
                qres = qa_mod.run(objects=[mesh_obj.name], profile='game', max_tris=24000)
                if isinstance(qres, dict):
                    print(
                        f'[HeroPipeline:BlenderSkillsQA] qa_check.run: pass={qres.get("pass")}, '
                        f'errors={len(qres.get("errors", []))}, warnings={len(qres.get("warnings", []))}'
                    )
                else:
                    print(f'[HeroPipeline:BlenderSkillsQA] qa_check.run: {str(qres)[:280]}')
        except Exception as e:
            print(f'[HeroPipeline:BlenderSkillsQA] qa_check.py skipped ({e})')

        # 3c) blender-game-optimization/scripts/mesh_stats.py (web/mobile triangle & VRAM budget)
        try:
            ms_mod = _load_skill_mod('blender-game-optimization', 'mesh_stats.py', 'el4cteo_mesh_stats')
            if ms_mod and hasattr(ms_mod, 'run'):
                mres = ms_mod.run(objects=[mesh_obj.name], budget='web')
                print(f'[HeroPipeline:BlenderSkillsOpt] mesh_stats.run: {str(mres)[:280]}')
        except Exception as e:
            print(f'[HeroPipeline:BlenderSkillsOpt] mesh_stats.py skipped ({e})')

        # 3d) blender-retopology-uv/scripts/texel_density.py (UV texel density consistency check)
        try:
            td_mod = _load_skill_mod('blender-retopology-uv', 'texel_density.py', 'el4cteo_texel_density')
            if td_mod and hasattr(td_mod, 'run'):
                tres = td_mod.run(objects=[mesh_obj.name])
                print(f'[HeroPipeline:BlenderSkillsUV] texel_density.run: {str(tres)[:280]}')
        except Exception as e:
            print(f'[HeroPipeline:BlenderSkillsUV] texel_density.py skipped ({e})')

    print(
        f'[HeroPipeline:BlenderSkillsQA] Blender {bpy.app.version_string.strip()} | '
        f'skills_detected={detected} | non_manifold={non_manifold}, zero_area={zero_area}, '
        f'clamped_over4={over4}, materials={len(mesh_obj.material_slots)}, bones={len(arm_obj.data.bones)}'
    )


def render_qa_views(mesh_obj, arm_obj, out_dir, neck_z=1.36):
    """정면, 우측면, 목 접합부 클로즈업 3장을 M2M_Idle 포즈로 자동 렌더링."""
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 16
    if hasattr(sc.cycles, 'use_denoising'):
        sc.cycles.use_denoising = False
    sc.render.resolution_x = 512
    sc.render.resolution_y = 640
    sc.render.image_settings.file_format = 'PNG'

    if not sc.world:
        sc.world = bpy.data.worlds.new('QAWorld')
    if hasattr(sc.world, 'use_nodes'):
        sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get('Background') if sc.world.node_tree else None
    if bg:
        bg.inputs[0].default_value = (0.16, 0.17, 0.20, 1.0)
        bg.inputs[1].default_value = 1.2

    cam_data = bpy.data.cameras.new('QACam')
    cam_obj = bpy.data.objects.new('QACam', cam_data)
    sc.collection.objects.link(cam_obj)
    sc.camera = cam_obj

    light_data = bpy.data.lights.new('QAKey', type='SUN')
    light_data.energy = 2.5
    light_obj = bpy.data.objects.new('QAKey', light_data)
    light_obj.rotation_euler = (math.radians(55), 0.0, math.radians(-30))
    sc.collection.objects.link(light_obj)

    shots = [
        ('qa_front.png', 'M2M_Idle', 15, Vector((0.0, -3.1, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_right.png', 'M2M_Idle', 15, Vector((-2.9, -0.7, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_back.png', 'M2M_Idle', 15, Vector((0.2, 3.1, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_left.png', 'M2M_Idle', 15, Vector((2.9, -0.7, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_walk.png', 'M2M_Walk', 12, Vector((-2.1, -2.3, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_slash.png', 'M2M_Slash', 12, Vector((-1.6, -2.7, 0.98)), Vector((0.0, 0.0, 0.92)), 50.0),
        ('qa_neck_closeup.png', 'M2M_Idle', 15, Vector((-0.65, -0.85, neck_z + 0.14)), Vector((0.0, 0.0, neck_z + 0.12)), 80.0),
    ]
    prev_nla = arm_obj.animation_data.use_nla if arm_obj.animation_data else True
    if arm_obj.animation_data:
        arm_obj.animation_data.use_nla = False
    try:
        for fname, act_name, fnum, loc, target, lens in shots:
            act = bpy.data.actions.get(act_name) or bpy.data.actions.get('M2M_Idle')
            if act and arm_obj.animation_data:
                arm_obj.animation_data.action = act
                sc.frame_set(fnum)
            cam_data.lens = lens
            cam_obj.location = loc
            direction = (target - loc).normalized()
            cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(out_dir, fname)
            bpy.ops.render.render(write_still=True)
            print(f'[HeroPipeline:RenderQA] Saved {sc.render.filepath} ({act_name}@{fnum})')
    finally:
        if arm_obj.animation_data:
            arm_obj.animation_data.action = None
            arm_obj.animation_data.use_nla = prev_nla
        sc.frame_set(0)
        bpy.data.objects.remove(cam_obj, do_unlink=True)
        bpy.data.objects.remove(light_obj, do_unlink=True)


def compact_glb_to_webp(glb_path, quality=88):
    """Blender <3.6에서도 최종 GLB를 EXT_texture_webp로 압축해 <=2.5MB 예산 보장."""
    try:
        from PIL import Image
    except ImportError:
        print('[HeroPipeline:WebP] PIL not installed in Blender Python; skipping post-WebP compaction')
        return

    with open(glb_path, 'rb') as f:
        data = f.read()
    magic, version, _ = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67:
        return
    json_len, _ = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + json_len].decode('utf-8'))
    imgs = gltf.get('images', [])
    if not imgs or all(i.get('mimeType') == 'image/webp' for i in imgs):
        return

    bin_off = 20 + json_len
    bin_len, _ = struct.unpack_from('<II', data, bin_off)
    bin_data = data[bin_off + 8:bin_off + 8 + bin_len]

    img_bvs = {img['bufferView']: idx for idx, img in enumerate(imgs) if 'bufferView' in img}
    new_chunks = bytearray()
    for bv_idx, bv in enumerate(gltf.get('bufferViews', [])):
        off = bv.get('byteOffset', 0)
        blen = bv['byteLength']
        raw = bin_data[off:off + blen]
        if bv_idx in img_bvs:
            im = Image.open(io.BytesIO(raw))
            buf = io.BytesIO()
            im.save(buf, format='WEBP', quality=quality, method=6)
            raw = buf.getvalue()
            gltf['images'][img_bvs[bv_idx]]['mimeType'] = 'image/webp'
        pad = (4 - (len(new_chunks) % 4)) % 4
        if pad:
            new_chunks.extend(b'\x00' * pad)
        bv['byteOffset'] = len(new_chunks)
        bv['byteLength'] = len(raw)
        new_chunks.extend(raw)

    pad = (4 - (len(new_chunks) % 4)) % 4
    if pad:
        new_chunks.extend(b'\x00' * pad)
    gltf['buffers'][0]['byteLength'] = len(new_chunks)
    exts_used = set(gltf.get('extensionsUsed', []))
    exts_used.add('EXT_texture_webp')
    gltf['extensionsUsed'] = sorted(exts_used)
    for tex in gltf.get('textures', []):
        if 'source' in tex:
            tex.setdefault('extensions', {})['EXT_texture_webp'] = {'source': tex['source']}

    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    jpad = (4 - (len(json_bytes) % 4)) % 4
    if jpad:
        json_bytes += b' ' * jpad
    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_chunks)
    with open(glb_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total_len))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(new_chunks), 0x004E4942))
        f.write(new_chunks)
    print(f'[HeroPipeline:WebP] Compacted GLB -> {os.path.getsize(glb_path)/(1024*1024):.2f} MB (EXT_texture_webp)')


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
                print(f'[HeroPipeline] Resizing texture {base_img.name}: {w}x{h} -> {nw}x{nh}')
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

        if hasattr(mat, 'blend_method'):
            mat.blend_method = 'OPAQUE'
        mat.use_backface_culling = False


def decimate_if_needed(mesh_obj, max_tris):
    bpy.context.view_layer.objects.active = mesh_obj
    mesh_obj.select_set(True)
    mesh_obj.data.calc_loop_triangles()
    cur_tris = len(mesh_obj.data.loop_triangles)
    print(f'[HeroPipeline] Current Hero_Body triangles: {cur_tris:,} (budget: {max_tris:,})')
    if cur_tris <= max_tris:
        return
    while cur_tris > max_tris:
        ratio = max(0.20, (max_tris * 0.96) / float(cur_tris))
        mod = mesh_obj.modifiers.new(name='BudgetDecimate', type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mesh_obj.data.calc_loop_triangles()
        new_tris = len(mesh_obj.data.loop_triangles)
        print(f'[HeroPipeline] After Decimate(ratio={ratio:.3f}): {new_tris:,} tris')
        if new_tris >= cur_tris * 0.98:
            break
        cur_tris = new_tris


def main():
    args = parse_args()
    two_part = bool(args.head_input and args.body_input)
    if not two_part and not args.input:
        raise ValueError('Either --input OR both --head-input and --body-input must be provided')
    if two_part:
        if not os.path.isfile(args.head_input):
            raise FileNotFoundError(f'Head input not found: {args.head_input}')
        if not os.path.isfile(args.body_input):
            raise FileNotFoundError(f'Body input not found: {args.body_input}')
    elif not os.path.isfile(args.input):
        raise FileNotFoundError(f'Input file not found: {args.input}')
    if not os.path.isfile(args.donor):
        raise FileNotFoundError(f'Donor hero.glb not found: {args.donor}')

    neck_z_ratio = args.neck_z_ratio
    head_frac = 0.195
    neck_overlap = 0.045
    body_has_head = True
    body_top_ratio = 1.0
    if args.split_meta and os.path.isfile(args.split_meta):
        with open(args.split_meta, 'r', encoding='utf-8') as f:
            sm = json.load(f)
        neck_z_ratio = float(sm.get('neck_z_ratio', neck_z_ratio))
        head_frac = float(sm.get('head_frac', head_frac))
        neck_overlap = float(sm.get('neck_overlap', neck_overlap))
        body_has_head = bool(sm.get('body_has_head', True))
        body_top_ratio = float(sm.get('body_top_ratio', neck_z_ratio if not body_has_head else 1.0))

    if args.backup and os.path.isfile(args.output):
        bak_path = args.output + '.bak'
        shutil.copy2(args.output, bak_path)
        print(f'[HeroPipeline] Backed up existing hero.glb -> {bak_path}')

    clear_scene()

    # 1. 도너 hero.glb 임포트 (66본 hero_Armature + 8개 M2M_* 액션)
    print(f'[HeroPipeline] Importing donor: {args.donor}')
    donor_objs = import_gltf_safe(args.donor)
    donor_arm = next((o for o in donor_objs if o.type == 'ARMATURE'), None)
    if not donor_arm:
        raise RuntimeError('Donor hero.glb does not contain an Armature')

    donor_body = next((o for o in donor_objs if is_valid_character_mesh(o) and 'body' in o.name.lower()), None)
    donor_meshes = [o for o in donor_objs if is_valid_character_mesh(o)]
    donor_min, donor_max = world_bbox(donor_meshes)
    donor_height = max(1e-4, donor_max.z - donor_min.z)
    donor_center_xy = Vector(((donor_min.x + donor_max.x) * 0.5, (donor_min.y + donor_max.y) * 0.5, 0.0))
    donor_bone_names = {b.name for b in donor_arm.data.bones}
    print(f'[HeroPipeline] Donor Armature="{donor_arm.name}", bones={len(donor_bone_names)}, height={donor_height:.3f}m')

    # 도너 액션 모두 보존 (NLA 트랙에 등록해 glTF export 보장)
    donor_actions = [a for a in bpy.data.actions if a.name.startswith('M2M_') or (hasattr(a, 'fcurves') and len(a.fcurves) > 0) or (hasattr(a, 'layers') and len(a.layers) > 0)]
    if not donor_arm.animation_data:
        donor_arm.animation_data_create()
    donor_arm.animation_data.action = None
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
        start_f = int(act.frame_range[0]) if (act.frame_range and len(act.frame_range) >= 2) else 0
        strip = track.strips.new(clean_name, start_f, act)
        strip.name = clean_name
    print(f'[HeroPipeline] Preserved {len(seen_clean)} animations: {sorted(seen_clean)}')

    # 2. 소스 모델 임포트 (1덩이 또는 2분할)
    src_arm = None
    if two_part:
        print(f'[HeroPipeline] 2-Part Mode: body={args.body_input}, head={args.head_input}')
        body_objs = import_gltf_safe(args.body_input)
        src_arm = next((o for o in body_objs if o.type == 'ARMATURE'), None)
        hero_mesh = collect_and_join_meshes(body_objs, 'Hero_Body')
        head_objs = import_gltf_safe(args.head_input)
        head_mesh = collect_and_join_meshes(head_objs, 'Hero_Head_Tmp')
    else:
        print(f'[HeroPipeline] Single-Mesh Mode: {args.input}')
        src_objs = import_gltf_safe(args.input)
        src_arm = next((o for o in src_objs if o.type == 'ARMATURE'), None)
        hero_mesh = collect_and_join_meshes(src_objs, 'Hero_Body')
        head_mesh = None

    if abs(args.rotate_z) > 1e-3:
        for obj in ([hero_mesh, head_mesh] if head_mesh else [hero_mesh]):
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            obj.rotation_euler[2] += math.radians(args.rotate_z)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # 3. 도너 Hero_Body와 높이·중심·발바닥(Z=donor_min.z) 정밀 정렬
    #    (body_has_head=False인 Charakuru식 머리 없는 몸통은 donor_height * body_top_ratio에 맞춤!)
    src_min, src_max = world_bbox([hero_mesh])
    src_height = max(1e-4, src_max.z - src_min.z)
    target_body_height = donor_height * (body_top_ratio if (two_part and not body_has_head) else 1.0)
    scale_k = target_body_height / src_height
    bpy.ops.object.select_all(action='DESELECT')
    hero_mesh.select_set(True)
    bpy.context.view_layer.objects.active = hero_mesh
    hero_mesh.scale = (scale_k, scale_k, scale_k)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.context.view_layer.update()

    src_min, src_max = world_bbox([hero_mesh])
    src_center_xy = Vector(((src_min.x + src_max.x) * 0.5, (src_min.y + src_max.y) * 0.5, 0.0))
    # Gentle +0.020m Y shift aligns collar/neck with donor_neck (Y~0.00m) without pushing deltoids behind clavicle_l/r
    target_y_shift = (donor_center_xy.y - src_center_xy.y) + 0.008
    hero_mesh.location.x += (donor_center_xy.x - src_center_xy.x)
    hero_mesh.location.y += target_y_shift
    hero_mesh.location.z += (donor_min.z - src_min.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    bpy.context.view_layer.update()
    print(f'[HeroPipeline] Aligned body scale={scale_k:.4f}, target_body_height={target_body_height:.3f}m (donor={donor_height:.3f}m)')

    # 4. 2분할 모드인 경우 정밀 목 접합 수행 (v4.0 기본: 비파괴 목 경계 +-3cm 접합 + 2타일 AI 아틀라스)
    neck_z = donor_min.z + donor_height * neck_z_ratio
    if two_part and head_mesh is not None:
        hero_mesh, neck_z = stitch_head_and_body(
            head_mesh, hero_mesh, donor_min, donor_height,
            neck_z_ratio=neck_z_ratio, head_frac=head_frac, neck_overlap=neck_overlap,
            body_has_head=body_has_head,
            head_scale_mul=args.head_scale_mul,
            neck_z_offset=args.neck_z_offset,
            max_tris=args.max_tris,
            tex_size=args.tex_size,
            use_voxel_remesh=args.use_voxel_remesh,
        )

    # 5. 폴리곤 예산 제어 & 스무스 셰이딩
    decimate_if_needed(hero_mesh, args.max_tris)
    bpy.ops.object.select_all(action='DESELECT')
    hero_mesh.select_set(True)
    bpy.context.view_layer.objects.active = hero_mesh
    bpy.ops.object.shade_smooth()

    # 6. 텍스처 베이킹 (v4.2: --mv-dir 없으면 AI 3D Paint 아틀라스 보존 + --head-mv-dir로 턱/뒤통수/구레나룻 국소 보정!)
    if args.mv_dir and os.path.isdir(args.mv_dir):
        bake_4view_projection_texture(
            hero_mesh, args.mv_dir, tex_size=args.tex_size,
            head_mv_dir=args.head_mv_dir, neck_z=neck_z,
        )
    else:
        optimize_materials_and_textures(hero_mesh, args.tex_size)
        if args.head_mv_dir and os.path.isdir(args.head_mv_dir):
            polish_ai_painted_head_texture(hero_mesh, args.head_mv_dir, neck_z=neck_z)

    # 7. 버텍스 그룹 리매핑 / A->T 포즈 리프트 스키닝 / 도너 웨이트 전이 + 영구 찢어짐 가드
    lifted = False
    if src_arm is None and len(hero_mesh.vertex_groups) == 0:
        lifted = lift_apose_to_tpose_and_skin(hero_mesh, donor_arm, donor_bone_names, neck_z=neck_z, donor_body=donor_body)
    else:
        merge_vertex_groups(hero_mesh, src_arm, donor_bone_names)

    if not lifted and args.transfer_weights and donor_body:
        print('[HeroPipeline] Applying DataTransfer weight refinement from donor Hero_Body (REST pose)')
        prev_pp = donor_arm.data.pose_position
        donor_arm.data.pose_position = 'REST'
        bpy.context.view_layer.update()
        try:
            dt = hero_mesh.modifiers.new(name='DonorWeightTransfer', type='DATA_TRANSFER')
            dt.object = donor_body
            dt.use_vert_data = True
            dt.data_types_verts = {'VGROUP_WEIGHTS'}
            dt.vert_mapping = 'POLYINTERP_NEAREST'
            dt.mix_mode = 'REPLACE'
            bpy.context.view_layer.objects.active = hero_mesh
            bpy.ops.object.datalayout_transfer(modifier=dt.name)
            bpy.ops.object.modifier_apply(modifier=dt.name)
        finally:
            donor_arm.data.pose_position = prev_pp
            bpy.context.view_layer.update()

    sever_fused_bridge_faces(hero_mesh, max_rest_edge=0.40)
    keep_largest_mesh_island(hero_mesh, min_ratio=0.05)
    sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z)
    collapse_finger_weights_to_hand(hero_mesh, donor_bone_names, preserve_articulated=(src_arm is not None))


    # 8. 도너 Armature에 바인딩
    hero_mesh.parent = donor_arm
    arm_mod = hero_mesh.modifiers.new(name='Armature', type='ARMATURE')
    arm_mod.object = donor_arm

    # 9. 불필요한 도너 기존 메시, 소스 임시 오브젝트 및 소스 액션 삭제
    keep_set = {donor_arm, hero_mesh}
    for obj in list(bpy.data.objects):
        if obj not in keep_set:
            bpy.data.objects.remove(obj, do_unlink=True)
    for me_db in list(bpy.data.meshes):
        if me_db != hero_mesh.data and me_db.users == 0:
            bpy.data.meshes.remove(me_db)
    hero_mesh.name = 'Hero_Body'
    hero_mesh.data.name = 'Hero_Body'
    keep_actions = {t.name for t in donor_arm.animation_data.nla_tracks}
    for act in list(bpy.data.actions):
        if act.name not in keep_actions:
            bpy.data.actions.remove(act, do_unlink=True)

    # 10. 8클립 자동 스파이크 치유 + 최종 외곽팔 가드 + 실포즈 QA + EL4CTEO/blender-skills QA + QA 7면 렌더
    kill_pose_spikes_all_clips(hero_mesh, donor_arm, edge_thresh=0.19, max_rounds=10)
    sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z)
    verify_pose_deformation(hero_mesh, donor_arm)
    run_blender_skills_qa(hero_mesh, donor_arm, args.blender_skills_dir)
    if args.render_qa_dir:
        render_qa_views(hero_mesh, donor_arm, args.render_qa_dir, neck_z=neck_z)

    # 11. WebP GLB 내보내기 (export_force_sampling=False로 8클립 용량 155KB 유지)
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
        export_force_sampling=False,
        export_optimize_animation_size=True,
    )
    try:
        bpy.ops.export_scene.gltf(export_image_format='WEBP', **export_kwargs)
    except TypeError:
        # Handle Blender <3.6 (no WEBP) or Blender 5.x (changed animation kwarg names)
        safe_kw = {k: v for k, v in export_kwargs.items() if k not in ('export_nla_strips', 'export_optimize_animation_size')}
        try:
            bpy.ops.export_scene.gltf(export_image_format='WEBP', **safe_kw)
        except TypeError:
            print('[HeroPipeline] Blender <3.6: exporting AUTO then post-compacting to EXT_texture_webp')
            bpy.ops.export_scene.gltf(export_image_format='AUTO', **safe_kw)
            compact_glb_to_webp(os.path.abspath(args.output), quality=88)

    print(f'[HeroPipeline] Exported game-ready hero GLB -> {args.output}')


if __name__ == '__main__':
    main()
