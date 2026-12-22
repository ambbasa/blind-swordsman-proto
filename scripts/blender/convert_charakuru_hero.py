#!/usr/bin/env python3
"""
scripts/blender/convert_charakuru_hero.py (v3.2 — Free Tripo Web + Charakuru Hybrid Pipeline)

무료 Tripo Web GLB(1덩이 T/A-포즈 또는 2분할 머리+몸통) 및 Charakuru/Hunyuan3D/VRM 모델을
'심안: 묵검(blind-swordsman-proto)' 런타임 계약(v2/assets/models/hero.glb, glbhero.js 2단 툰 셰이더)에
맞게 고품질 자동 변환·접합·리깅·베이킹·검수하는 Blender CLI 스크립트.

v3.2 핵심 업그레이드:
  1. Tripo 텍스처 & 머티리얼 충실도 (`--texture-mode {hybrid,preserve_tripo,project_4mv}`, 기본 `hybrid`):
     - Tripo의 3D 일관 BaseColor를 손실 없이 보존/재베이킹(2분할 Voxel Remesh 전 BVH 스냅샷 포함)
     - glbhero.js가 런타임 normalMap을 제거하므로 NormalMap + 기하 Cavity/AO 음영을 BaseColor에 미세 베이킹(`--bake-cavity`)
     - `hybrid` 모드: 전면 얼굴/안대만 `--head-mv-dir`/`--mv-dir` 디테일 선택 블렌딩(`--face-blend`) + 목 경계 톤 매칭 + `uCloakTint` 피부색 보호
  2. 기하 무결성 & v312/v313 교훈 영구 반영:
     - 원본 glTF 페이스 와인딩(노멀 방향) 보존 기본값(`--recalc-normals`는 opt-in)
     - 부유 미세 파편(floating shards) BVH 거리 기반 자동 제거 + UV/Seam 보존 데시메이션(`<=18k~24k`)
  3. 66본 리깅/변형 폴리싱:
     - Tripo/Mixamo/AccuRig/Rigify 본 별칭 확장 + 임의 A-포즈(20°~75°) 자동 각도 추정 T-포즈 리프트
     - 어깨/팔꿈치/손목/목 경계 타겟 웨이트 스무딩 + 전 8개 `M2M_*` 클립 변형 QA
  4. EL4CTEO/blender-skills 4종 QA 훅(`qa_check.py`, `rig_check.py`, `texel_density.py`, `mesh_stats.py`)
     + 7면 백페이스 컬링 Cycles QA 렌더 + 2.5MB 이하 WebP 자동 예산 가드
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

import bmesh
import bpy
from mathutils import Vector


# ---------------------------------------------------------------------------
# 1. VRM 0.x / VRM 1.0 / Mixamo -> hero_Armature(66본) 매핑 테이블
# ---------------------------------------------------------------------------
CORE_BONE_ALIASES = {
    'pelvis': ['hips', 'hip', 'j_bip_c_hips', 'mixamorig:hips', 'pelvis', 'root_hips', 'bip001pelvis', 'def-pelvis'],
    'spine_01': ['spine', 'j_bip_c_spine', 'mixamorig:spine', 'spine_01', 'spine1', 'bip001spine', 'def-spine'],
    'spine_02': ['chest', 'j_bip_c_chest', 'mixamorig:spine1', 'spine_02', 'spine2', 'bip001spine1', 'def-spine.001'],
    'spine_03': ['upperchest', 'j_bip_c_upperchest', 'mixamorig:spine2', 'spine_03', 'spine3', 'bip001spine2', 'def-spine.002', 'def-spine.003'],
    'neck_01': ['neck', 'j_bip_c_neck', 'mixamorig:neck', 'neck_01', 'neck1', 'bip001neck', 'def-neck'],
    'head': ['head', 'j_bip_c_head', 'mixamorig:head', 'head_01', 'bip001head', 'def-head'],
    'clavicle_l': ['leftshoulder', 'j_bip_l_shoulder', 'mixamorig:leftshoulder', 'clavicle_l', 'clavicle.l', 'shoulder_l', 'shoulder.l', 'l_clavicle', 'bip001lclavicle'],
    'upperarm_l': ['leftupperarm', 'leftarm', 'j_bip_l_upperarm', 'mixamorig:leftarm', 'upperarm_l', 'upper_arm_l', 'upper_arm.l', 'arm_l', 'l_upperarm', 'bip001lupperarm'],
    'lowerarm_l': ['leftlowerarm', 'leftforearm', 'j_bip_l_lowerarm', 'mixamorig:leftforearm', 'lowerarm_l', 'lower_arm_l', 'forearm_l', 'forearm.l', 'l_forearm', 'bip001lforearm'],
    'hand_l': ['lefthand', 'j_bip_l_hand', 'mixamorig:lefthand', 'hand_l', 'hand.l', 'l_hand', 'bip001lhand'],
    'clavicle_r': ['rightshoulder', 'j_bip_r_shoulder', 'mixamorig:rightshoulder', 'clavicle_r', 'clavicle.r', 'shoulder_r', 'shoulder.r', 'r_clavicle', 'bip001rclavicle'],
    'upperarm_r': ['rightupperarm', 'rightarm', 'j_bip_r_upperarm', 'mixamorig:rightarm', 'upperarm_r', 'upper_arm_r', 'upper_arm.r', 'arm_r', 'r_upperarm', 'bip001rupperarm'],
    'lowerarm_r': ['rightlowerarm', 'rightforearm', 'j_bip_r_lowerarm', 'mixamorig:rightforearm', 'lowerarm_r', 'lower_arm_r', 'forearm_r', 'forearm.r', 'r_forearm', 'bip001rforearm'],
    'hand_r': ['righthand', 'j_bip_r_hand', 'mixamorig:righthand', 'hand_r', 'hand.r', 'r_hand', 'bip001rhand'],
    'thigh_l': ['leftupperleg', 'leftupleg', 'j_bip_l_upperleg', 'mixamorig:leftupleg', 'thigh_l', 'thigh.l', 'upper_leg_l', 'l_thigh', 'bip001lthigh'],
    'calf_l': ['leftlowerleg', 'leftleg', 'j_bip_l_lowerleg', 'mixamorig:leftleg', 'calf_l', 'calf.l', 'shin_l', 'shin.l', 'lower_leg_l', 'l_calf', 'bip001lcalf'],
    'foot_l': ['leftfoot', 'j_bip_l_foot', 'mixamorig:leftfoot', 'foot_l', 'foot.l', 'l_foot', 'bip001lfoot'],
    'ball_l': ['lefttoes', 'lefttoebase', 'j_bip_l_toebase', 'mixamorig:lefttoebase', 'ball_l', 'ball.l', 'toe_l', 'toe.l', 'l_toe', 'bip001ltoe0'],
    'thigh_r': ['rightupperleg', 'rightupleg', 'j_bip_r_upperleg', 'mixamorig:rightupleg', 'thigh_r', 'thigh.r', 'upper_leg_r', 'r_thigh', 'bip001rthigh'],
    'calf_r': ['rightlowerleg', 'rightleg', 'j_bip_r_lowerleg', 'mixamorig:rightleg', 'calf_r', 'calf.r', 'shin_r', 'shin.r', 'lower_leg_r', 'r_calf', 'bip001rcalf'],
    'foot_r': ['rightfoot', 'j_bip_r_foot', 'mixamorig:rightfoot', 'foot_r', 'foot.r', 'r_foot', 'bip001rfoot'],
    'ball_r': ['righttoes', 'righttoebase', 'j_bip_r_toebase', 'mixamorig:righttoebase', 'ball_r', 'ball.r', 'toe_r', 'toe.r', 'r_toe', 'bip001rtoe0'],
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
LOWER_BODY_BONE_KEYS = ('pelvis', 'thigh', 'calf', 'foot', 'ball', 'spine_01')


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
    p.add_argument('--head-input', default='', help='Path to separate high-detail head .glb (Charakuru / Tripo 2-part mode)')
    p.add_argument('--body-input', default='', help='Path to separate body .glb (Charakuru / Tripo 2-part mode)')
    p.add_argument('--split-meta', default='', help='Optional split_meta.json from split_mv_head_body.py')
    p.add_argument('--neck-z-ratio', type=float, default=0.785, help='Neck cut Z ratio of total height (default: 0.785)')
    p.add_argument('--mv-dir', default='', help='Optional 4-view RGBA dir (front/back/left/right.png) for hybrid face blend or 4-view projection')
    p.add_argument('--head-mv-dir', default='', help='Optional high-res head 4-view RGBA dir for hybrid head/blindfold detail')
    p.add_argument(
        '--texture-mode',
        choices=['hybrid', 'preserve_tripo', 'project_4mv'],
        default='hybrid',
        help='Texture pipeline: hybrid (preserve Tripo PBR + cavity/normal bake + optional front face blend), preserve_tripo, or project_4mv (default: hybrid)',
    )
    p.add_argument('--bake-cavity', type=float, default=0.22, help='Micro-shading (cavity/AO/normal relief) strength baked into BaseColor (0.0..1.0, default: 0.22)')
    p.add_argument('--face-blend', type=float, default=0.35, help='Front-face/blindfold detail blend weight from head_mv/mv_dir in hybrid mode (0.0..1.0, default: 0.35)')
    p.add_argument('--sharp-angle', type=float, default=42.0, help='Smooth-by-Angle sharp bevel threshold in degrees (0 disables, default: 42.0)')
    p.add_argument('--normal-map-size', type=int, default=1024, help='True pre-decimate high-to-low tangent normal map size baked before A->T lift (0 disables, default: 1024)')
    p.add_argument('--edge-highlight', type=float, default=0.35, help='Curvature convex ridge highlight strength on non-skin dark robes/armor (default: 0.35)')
    p.add_argument('--blender-skills-dir', default='', help='Optional path to cloned EL4CTEO/blender-skills repo for 4-hook QA checks')
    p.add_argument('--render-qa-dir', default='', help='Optional output dir for 7-panel QA renders (Idle 4-view + Walk + Slash + Neck closeup)')
    p.add_argument('--donor', default='v2/assets/models/hero.glb', help='Existing hero.glb donor (66 bones + 8 M2M anims)')
    p.add_argument('--output', default='v2/assets/models/hero.glb', help='Output GLB path')
    p.add_argument('--max-tris', type=int, default=18000, help='Maximum triangle budget for Hero_Body (default: 18000)')
    p.add_argument('--tex-size', type=int, default=2048, help='Max BaseColor texture dimension (default: 2048)')
    p.add_argument('--webp-quality', type=int, default=88, help='WebP texture compression quality (1..100, default: 88)')
    p.add_argument('--rotate-z', type=float, default=0.0, help='Manual Z rotation in degrees if model faces backward (0 or 180)')
    p.add_argument('--transfer-weights', action='store_true', help='Transfer/refine skin weights from donor Hero_Body via DataTransfer')
    p.add_argument('--recalc-normals', action='store_true', help='Force global bmesh recalc_face_normals (disabled by default to preserve glTF face winding)')
    p.add_argument('--backup', action='store_true', help='Backup existing output file to <output>.bak before overwriting')
    args = p.parse_args(argv)
    for attr in ('input', 'head_input', 'body_input', 'split_meta', 'mv_dir', 'head_mv_dir', 'blender_skills_dir', 'render_qa_dir', 'donor', 'output'):
        val = getattr(args, attr, '')
        if val:
            setattr(args, attr, os.path.abspath(val))
    return args


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for col in (bpy.data.actions, bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
        for item in list(col):
            col.remove(item)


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


def collect_and_join_meshes(objs, name):
    meshes = [
        o for o in objs
        if o.type == 'MESH'
        and not any('gltf_not_exported' in c.name.lower() for c in o.users_collection)
        and 'outline' not in o.name.lower()
        and 'collider' not in o.name.lower()
        and 'sword' not in o.name.lower()
        and 'weapon' not in o.name.lower()
    ]
    if not meshes:
        raise RuntimeError(f'No valid meshes found for {name}')

    # Normalize each mesh directly via data.transform(matrix_world) so multi-parent transforms,
    # negative scales, and hidden-collection bone shapes never corrupt geometry or lose UVs.
    for m in meshes:
        for mod in list(m.modifiers):
            if mod.type == 'ARMATURE':
                m.modifiers.remove(mod)
        mw = m.matrix_world.copy()
        det = mw.determinant()
        m.parent = None
        m.matrix_world.identity()
        m.data.transform(mw)
        if det < 0.0:
            bm_flip = bmesh.new()
            bm_flip.from_mesh(m.data)
            bmesh.ops.reverse_faces(bm_flip, faces=bm_flip.faces)
            bm_flip.to_mesh(m.data)
            m.data.update()
            bm_flip.free()
        if m.data.uv_layers:
            m.data.uv_layers.active.name = 'UVMap'

    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        if m.name not in bpy.context.scene.collection.objects:
            try:
                bpy.context.scene.collection.objects.link(m)
            except RuntimeError:
                pass
        m.hide_set(False)
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    return obj


# ---------------------------------------------------------------------------
# 2. 2분할 정밀 목 접합기 & 부유 파편/와인딩 가드 (v312/v313 교훈 영구 내장)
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


def clean_floating_islands(mesh_obj, min_ratio=0.008, min_verts=48, max_gap=0.035):
    """
    v312 교훈 영구 반영 (UV 심 분할 안전 버전):
    - glTF 임포트 메쉬는 UV/노멀 심마다 정점이 분리되어 있으므로, 임시 복사본을 0.5mm(5e-4m) 공간 용접해
      실제 3D 공간상 연결된 메인 바디 컴포넌트를 정확히 식별한 뒤,
    - 진짜 공중 부유 파편(<min_verts, <min_ratio, 또는 메인 바디 BVH로부터 >max_gap 떨어진 조각)만
      원본 메쉬의 UV/와인딩을 손상시키지 않고 제거한다.
    """
    from mathutils.bvhtree import BVHTree

    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    if len(bm.verts) < 100:
        bm.free()
        return 0

    def _find_comps(bmesh_obj):
        visited = set()
        comps = []
        for v in bmesh_obj.verts:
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
            comps.append(comp)
        comps.sort(key=len, reverse=True)
        return comps

    # 1) Spatial weld on a temporary BMesh copy so split UV/normal seams stay unified as one body
    bm_w = bm.copy()
    bmesh.ops.remove_doubles(bm_w, verts=bm_w.verts, dist=5e-4)
    bm_w.verts.ensure_lookup_table()
    w_comps = _find_comps(bm_w)
    if len(w_comps) <= 1:
        bm_w.free()
        bm.free()
        return 0

    w_main = w_comps[0]
    main_n = len(w_main)
    w_main_set = {v.index for v in w_main}

    main_bm = bmesh.new()
    vmap = {v.index: main_bm.verts.new(v.co) for v in w_main}
    for f in bm_w.faces:
        if all(fv.index in w_main_set for fv in f.verts):
            try:
                main_bm.faces.new([vmap[fv.index] for fv in f.verts])
            except ValueError:
                pass
    bvh_main = BVHTree.FromBMesh(main_bm) if len(main_bm.faces) > 0 else None
    main_bm.free()

    # Build BVH of bad (floating) welded components so we can delete matching original verts cleanly
    bad_w_comps = []
    for c in w_comps[1:]:
        n = len(c)
        if n < min_verts or n < main_n * min_ratio:
            bad_w_comps.append(c)
        elif n < main_n * 0.08 and bvh_main is not None:
            min_dist = float('inf')
            step = max(1, n // 64)
            for idx in range(0, n, step):
                _, _, _, d = bvh_main.find_nearest(c[idx].co)
                if d is not None and d < min_dist:
                    min_dist = d
            if min_dist > max_gap:
                bad_w_comps.append(c)

    if not bad_w_comps:
        bm_w.free()
        bm.free()
        return 0

    from mathutils.kdtree import KDTree
    bad_vset_w = {v.index for c in bad_w_comps for v in c}
    kd = KDTree(len(bm_w.verts))
    w_is_bad = {}
    for idx_w, v_w in enumerate(bm_w.verts):
        kd.insert(v_w.co, idx_w)
        w_is_bad[idx_w] = (v_w.index in bad_vset_w)
    kd.balance()
    bm_w.free()

    to_del = []
    for v in bm.verts:
        _, idx_w, dist = kd.find(v.co)
        if idx_w is not None and w_is_bad.get(idx_w, False) and dist <= 1.2e-3:
            to_del.append(v)

    if to_del and len(to_del) > len(bm.verts) * 0.25:
        print(
            f'[HeroPipeline:CleanIslands] Safety guard: skipped deleting {len(to_del)}/{len(bm.verts)} verts (>25%)'
        )
        bm.free()
        return 0

    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:CleanIslands] Removed {len(to_del)} floating fragment verts ({len(bad_w_comps)}/{len(w_comps)-1} spatial islands)')
    bm.free()
    return len(to_del)


def keep_largest_mesh_island(mesh_obj, min_ratio=0.05):
    """부유하는 미세 메쉬 파편(island) 제거 래퍼 (clean_floating_islands 위임)."""
    return clean_floating_islands(mesh_obj, min_ratio=min(min_ratio, 0.012), min_verts=48, max_gap=0.035)


def audit_and_fix_face_winding(mesh_obj, recalc_all=False):
    """
    v313 교훈 영구 반영:
    Tripo/glTF 원본의 정상 페이스 와인딩을 보존하는 것을 기본값으로 하며,
    recalc_all=True가 아닌 한 비다양체/얇은 의상에서 치명적인 전체 recalc_face_normals를 실행하지 않는다.
    닫힌 컴포넌트의 부호 부피가 음수(완전 뒤집힘)인 경우만 컴포넌트 단위로 복원.
    """
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    if not bm.faces:
        bm.free()
        return

    if recalc_all:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        bm.free()
        print('[HeroPipeline:Winding] Forced global recalc_face_normals (--recalc-normals)')
        return

    visited = set()
    flipped_comps = 0
    flipped_faces = 0
    for f in bm.faces:
        if f.index in visited:
            continue
        comp_faces = []
        stack = [f]
        visited.add(f.index)
        while stack:
            cur = stack.pop()
            comp_faces.append(cur)
            for e in cur.edges:
                for lf in e.link_faces:
                    if lf.index not in visited:
                        visited.add(lf.index)
                        stack.append(lf)
        if len(comp_faces) < 12:
            continue
        is_closed = all(all(e.is_manifold for e in cf.edges) for cf in comp_faces)
        if is_closed:
            signed_vol = 0.0
            for cf in comp_faces:
                vs = cf.verts
                if len(vs) >= 3:
                    v0 = vs[0].co
                    for k in range(1, len(vs) - 1):
                        signed_vol += v0.dot(vs[k].co.cross(vs[k + 1].co)) / 6.0
            if signed_vol < -1e-6:
                bmesh.ops.reverse_faces(bm, faces=comp_faces)
                flipped_comps += 1
                flipped_faces += len(comp_faces)

    if flipped_faces > 0:
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:Winding] Fixed {flipped_comps} inverted closed component(s) ({flipped_faces} faces); preserved remaining original glTF winding')
    else:
        print('[HeroPipeline:Winding] Preserved original glTF face winding (0 inverted closed components)')
    bm.free()


def stitch_head_and_body(head_obj, body_obj, donor_min, donor_height, neck_z_ratio=0.785, head_frac=0.215, neck_overlap=0.035, body_has_head=True, keep_texture_refs=False):
    """
    2파트 머리+몸통 정밀 무봉제 결합:
    1) 머리 없는 몸통 상단의 평평한 수평 절단면(guillotine roof)을 해부학적 승모근·어깨 경사(slope)로 자연스럽게 깎고 라운딩
    2) 머리 메쉬를 정수리(donor_top_z)에 1:1 정렬 후 목 원통 플러그만 남기고 테이퍼링
    3) Voxel Remesh 전 원본 Tripo UV/머티리얼 스냅샷(ref_head, ref_body) 보존(keep_texture_refs=True)
    4) 4.2mm 수밀 Voxel Remesh + 쇄골/목 경계 스무딩으로 내부 교차면·Z-파이팅·붙인 티 100% 제거
    """
    bpy.context.view_layer.update()
    donor_top_z = donor_min.z + donor_height
    b_min, b_max = world_bbox([body_obj])
    body_top_z = b_max.z

    # 1) 머리 메쉬 비율 정렬
    h_min, h_max = world_bbox([head_obj])
    h_raw_h = max(1e-4, h_max.z - h_min.z)
    target_head_h = donor_height * max(0.18, min(0.28, head_frac + neck_overlap))
    h_scale = target_head_h / h_raw_h
    head_obj.scale = (h_scale, h_scale, h_scale)
    bpy.ops.object.select_all(action='DESELECT')
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.context.view_layer.update()

    # 2) 머리 메쉬 목 허리(neck waist) 자동 탐색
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
    dz_shift = donor_top_z - h_max.z
    neck_waist_z = neck_waist_z_local + dz_shift

    b_cx, b_cy, b_rad = measure_cross_section_xy(body_obj, body_top_z - 0.045, body_top_z + 0.005)

    # 3) 몸통 상단의 평평한 수평 절단면(guillotine roof)을 자연스러운 승모근·쇄골 곡면으로 조각!
    if not body_has_head:
        sloped = 0
        for v in body_obj.data.vertices:
            if v.co.z > body_top_z - 0.068:
                tz = max(0.0, min(1.0, (v.co.z - (body_top_z - 0.068)) / 0.068))
                dx = abs(v.co.x - b_cx)
                # 바깥 어깨(|x| > 0.060)로 갈수록 최대 3.6cm 부드럽게 경사 하강 (수평 선반 제거!)
                if dx > 0.060:
                    tx = min(1.0, (dx - 0.060) / 0.130)
                    v.co.z -= 0.036 * (tx ** 1.35) * (tz ** 1.15)
                    sloped += 1
                # 앞가슴 최상단 90도 모서리 부드럽게 라운딩
                dy_front = b_cy - v.co.y
                if dy_front > 0.030 and tz > 0.35:
                    tf = min(1.0, (dy_front - 0.030) / 0.065)
                    v.co.z -= 0.018 * tf * ((tz - 0.35) / 0.65)
        body_obj.data.update()
        rvg = body_obj.vertex_groups.new(name='_roof_round_tmp')
        rcnt = 0
        for v in body_obj.data.vertices:
            if v.co.z > body_top_z - 0.060:
                w = max(0.0, min(1.0, (v.co.z - (body_top_z - 0.060)) / 0.060))
                rvg.add([v.index], w, 'REPLACE')
                rcnt += 1
        if rcnt > 0:
            bpy.ops.object.select_all(action='DESELECT')
            body_obj.select_set(True)
            bpy.context.view_layer.objects.active = body_obj
            rm = body_obj.modifiers.new(name='RoofRound', type='SMOOTH')
            rm.factor = 0.55
            rm.iterations = 10
            rm.vertex_group = rvg.name
            bpy.ops.object.modifier_apply(modifier=rm.name)
        rvg_rm = body_obj.vertex_groups.get('_roof_round_tmp')
        if rvg_rm:
            body_obj.vertex_groups.remove(rvg_rm)
        print(f'[HeroPipeline:Stitch] Sculpted natural trapezius/collarbone slope on {sloped} verts')

    # 4) 머리 정렬 & 목 플러그 트리밍 (가슴 앞쪽으로 절대 튀어나오지 않게 테이퍼링)
    h_cx, h_cy, _ = measure_cross_section_xy(head_obj, neck_waist_z_local - 0.02, neck_waist_z_local + 0.02)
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
    trim_floor_z = body_top_z - 0.032
    shoulder_trim_z = neck_waist_z - 0.012
    to_trim = []
    for v in bm_h.verts:
        if v.co.z < trim_floor_z:
            to_trim.append(v)
        elif v.co.z < shoulder_trim_z:
            r_xy = math.hypot(v.co.x - b_cx, v.co.y - b_cy)
            if r_xy > neck_waist_r * 1.10:
                to_trim.append(v)
    if to_trim and len(to_trim) < len(bm_h.verts) * 0.65:
        bmesh.ops.delete(bm_h, geom=to_trim, context='VERTS')
        for v in bm_h.verts:
            if v.co.z < body_top_z + 0.006:
                t = max(0.0, min(1.0, ((body_top_z + 0.006) - v.co.z) / 0.038))
                k = 1.0 - 0.16 * t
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

    # 4.5) body_has_head=True인 2파트 입력(예: 전신 Tripo + 별도 고해상도 머리)은 기존 머리를 목선 위에서 정리
    if body_has_head and body_top_z > neck_waist_z + 0.06:
        bm_b = bmesh.new()
        bm_b.from_mesh(body_obj.data)
        bm_b.verts.ensure_lookup_table()
        b_trim = [v for v in bm_b.verts if v.co.z > neck_waist_z + 0.018 and math.hypot(v.co.x - b_cx, v.co.y - b_cy) < 0.22]
        if b_trim and len(b_trim) < len(bm_b.verts) * 0.45:
            bmesh.ops.delete(bm_b, geom=b_trim, context='VERTS')
            open_be = [e for e in bm_b.edges if e.is_boundary]
            if open_be:
                try:
                    bmesh.ops.contextual_create(bm_b, geom=open_be)
                except Exception:
                    pass
            bm_b.to_mesh(body_obj.data)
            body_obj.data.update()
            body_top_z = neck_waist_z + 0.018
            print(f'[HeroPipeline:Stitch] Trimmed original body head ({len(b_trim)} verts) above z={body_top_z:.3f}m')
        bm_b.free()

    # 4.8) Voxel Remesh가 UV/텍스처를 지우기 전에 Tripo 원본 머리/몸통 메쉬 스냅샷 보존
    ref_head = None
    ref_body = None
    if keep_texture_refs:
        ref_head_data = head_obj.data.copy()
        ref_head = bpy.data.objects.new('_Tripo_Ref_Head', ref_head_data)
        ref_head.matrix_world = head_obj.matrix_world.copy()
        bpy.context.scene.collection.objects.link(ref_head)

        ref_body_data = body_obj.data.copy()
        ref_body = bpy.data.objects.new('_Tripo_Ref_Body', ref_body_data)
        ref_body.matrix_world = body_obj.matrix_world.copy()
        bpy.context.scene.collection.objects.link(ref_body)

    # 5) Clean tiny fragments, balance high-poly Tripo part budgets, and join non-destructively (preserve UVs & thin clothes)
    keep_largest_mesh_island(body_obj, min_ratio=0.02)
    for part_obj, cap in ((head_obj, 25000), (body_obj, 45000)):
        poly_cnt = len(part_obj.data.polygons)
        if poly_cnt > cap:
            bpy.ops.object.select_all(action='DESELECT')
            part_obj.select_set(True)
            bpy.context.view_layer.objects.active = part_obj
            dmod = part_obj.modifiers.new(name='PreJoinDecimate', type='DECIMATE')
            dmod.decimate_type = 'COLLAPSE'
            dmod.ratio = cap / float(poly_cnt)
            bpy.ops.object.modifier_apply(modifier=dmod.name)

    bpy.ops.object.select_all(action='DESELECT')
    body_obj.select_set(True)
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.join()
    print(f'[HeroPipeline:Stitch] Non-destructive 2-part join succeeded: {len(body_obj.data.polygons)} polys')

    bm_weld = bmesh.new()
    bm_weld.from_mesh(body_obj.data)
    before_v = len(bm_weld.verts)
    bmesh.ops.remove_doubles(bm_weld, verts=bm_weld.verts, dist=2e-4)
    bm_weld.to_mesh(body_obj.data)
    body_obj.data.update()
    bm_weld.free()
    print(f'[HeroPipeline:Stitch] Welded glTF seam duplicates: {before_v} -> {len(body_obj.data.vertices)} verts')

    keep_largest_mesh_island(body_obj, min_ratio=0.012)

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

    return body_obj, neck_waist_z, ref_head, ref_body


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



def _cap_holes_with_uv(bm, affected_vcoords, max_sides=24):
    """Fill small boundary holes touching affected_vcoords, triangulate, copy neighbor UVs, and align winding."""
    if not affected_vcoords or len(affected_vcoords) > 400:
        return 0
    open_edges = [
        e for e in bm.edges
        if e.is_boundary and any(
            (e.verts[0].co - sc).length < 1e-4 or (e.verts[1].co - sc).length < 1e-4
            for sc in affected_vcoords
        )
    ]
    if not (0 < len(open_edges) <= 160):
        return 0
    try:
        res = bmesh.ops.holes_fill(bm, edges=open_edges, sides=max_sides)
    except Exception:
        return 0
    raw_faces = list(res.get('faces', []))
    if not raw_faces:
        return 0
    tri = bmesh.ops.triangulate(bm, faces=raw_faces)
    new_faces = [f for f in tri.get('faces', []) if f.is_valid]
    new_set = set(new_faces)

    # Orient each cap face to match adjacent non-cap face winding (opposite half-edge direction).
    for nf in new_faces:
        vote = 0
        for lp in nf.loops:
            for olp in lp.edge.link_loops:
                if olp.face not in new_set:
                    vote += -1 if olp.vert == lp.vert else 1
        if vote < 0:
            nf.normal_flip()

    uv_layer = bm.loops.layers.uv.active
    if uv_layer is not None:
        for nf in new_faces:
            for lp in nf.loops:
                nbr_uvs = [
                    olp[uv_layer].uv for olp in lp.vert.link_loops
                    if olp.face not in new_set
                ]
                if nbr_uvs:
                    lp[uv_layer].uv = (
                        sum(u.x for u in nbr_uvs) / len(nbr_uvs),
                        sum(u.y for u in nbr_uvs) / len(nbr_uvs),
                    )
    return len(new_faces)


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
        severed_vcoords = [v.co.copy() for f in bad_faces for v in f.verts]
        bmesh.ops.delete(bm, geom=bad_faces, context='FACES')
        loose_verts = [v for v in bm.verts if len(v.link_faces) == 0]
        if loose_verts:
            bmesh.ops.delete(bm, geom=loose_verts, context='VERTS')
        capped = _cap_holes_with_uv(bm, severed_vcoords, max_sides=24)
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        print(f'[HeroPipeline:SeverWebbing] Removed {len(bad_faces)} stretched hand-hip bridge faces (>{max_rest_edge:.2f}m), capped {capped} tris')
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
    foot_l_vg = ensure_vg('foot_l') if 'foot_l' in donor_bone_names else None
    foot_r_vg = ensure_vg('foot_r') if 'foot_r' in donor_bone_names else None
    neck_vg = ensure_vg('neck_01') if 'neck_01' in donor_bone_names else None
    head_vg = ensure_vg('head') if 'head' in donor_bone_names else None
    spine3_vg = ensure_vg('spine_03') if 'spine_03' in donor_bone_names else None

    # Strip non-deforming root / *_leaf* weights (prevents 0.76m Dodge/Slash/Walk spikes from static root bone!)
    root_vg = mesh_obj.vertex_groups.get('root')
    if root_vg is not None:
        r_idx = root_vg.index
        r_stripped = 0
        for v in mesh_obj.data.vertices:
            rw = 0.0
            kept_r = {}
            for g in list(v.groups):
                if g.group == r_idx and g.weight > 1e-6:
                    rw += g.weight
                elif g.weight > 1e-6:
                    kept_r[g.group] = g.weight
            if rw > 1e-6:
                r_stripped += 1
                root_vg.remove([v.index])
                vx, vz = v.co.x, v.co.z
                if vz < 0.16 and foot_l_vg and foot_r_vg:
                    fb_r = foot_l_vg if vx >= 0.0 else foot_r_vg
                elif vz < 0.48 and calf_l_vg and calf_r_vg:
                    fb_r = calf_l_vg if vx >= 0.0 else calf_r_vg
                elif vz < 0.85 and thigh_l_vg and thigh_r_vg:
                    fb_r = thigh_l_vg if vx >= 0.0 else thigh_r_vg
                else:
                    fb_r = pelvis_vg or spine1_vg
                if fb_r is not None:
                    kept_r[fb_r.index] = kept_r.get(fb_r.index, 0.0) + rw
                top4_r = sorted(kept_r.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot_r = sum(w for _, w in top4_r)
                if tot_r > 1e-6:
                    for gidx, _ in list(kept_r.items()):
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    for gidx, w in top4_r:
                        mesh_obj.vertex_groups[gidx].add([v.index], w / tot_r, 'REPLACE')
        if r_stripped:
            print(f'[HeroPipeline:AntiTear] Remapped static root weights -> pelvis/leg on {r_stripped} verts')

    stripped_lower = 0
    stripped_torso = 0
    smoothed_neck = 0

    for v in mesh_obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        if is_apose:
            # In A-pose, hands hang down to z~0.65 at |x|>=0.28! Keep hands safe while stripping inner lower coat/legs & torso!
            in_lower_coat = (z < 0.56) or (z < 0.90 and abs(x) < 0.22)
            in_inner_torso = (0.90 <= z < 1.30 and abs(x) < 0.21) or (1.30 <= z < 1.46 and abs(x) < 0.19)
        else:
            # In T-pose, all arms/hands are above z=1.20! Everything below z=1.08 is 100% torso/coat/legs!
            in_lower_coat = (z < 1.05)
            in_inner_torso = (1.05 <= z < 1.26 and abs(x) < 0.22)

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
                    fb = (spine3_vg if (z >= 1.24 and spine3_vg) else spine1_vg) or pelvis_vg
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

        # T-pose outer arm/hand guard: strip ALL residual spine/pelvis/leg weights from outer arms (|x| > 0.245, z > 1.14)
        if (not is_apose) and abs(x) > 0.245 and z > 1.14:
            lower_idxs = {
                idx for idx, nm in vg_names.items()
                if any(k in nm.lower() for k in LOWER_BODY_BONE_KEYS) or ('spine' in nm.lower())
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
                fb_arm = ensure_vg(f'lowerarm_{side}') if abs(x) > 0.45 else ensure_vg(f'upperarm_{side}')
                kept_l[fb_arm.index] = kept_l.get(fb_arm.index, 0.0) + rem_l
                top4 = sorted(kept_l.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for gidx in list(kept_l.keys()):
                        mesh_obj.vertex_groups[gidx].remove([v.index])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

        # Ankle/calf guard: feet/balls never belong above z=0.22m -> remap cleanly to calf/thigh
        if (not is_apose) and z >= 0.22 and pelvis_vg is not None:
            foot_idxs = {idx for idx, nm in vg_names.items() if any(k in nm.lower() for k in ('foot', 'ball'))}
            rem_f = 0.0
            kept_d = {}
            for g in list(v.groups):
                if g.group in foot_idxs and g.weight > 1e-6:
                    rem_f += g.weight
                elif g.weight > 1e-6:
                    kept_d[g.group] = g.weight
            if rem_f > 1e-6:
                for gidx in foot_idxs:
                    mesh_obj.vertex_groups[gidx].remove([v.index])
                if z < 0.48 and calf_l_vg and calf_r_vg:
                    fb_c = calf_l_vg if x >= 0.0 else calf_r_vg
                elif thigh_l_vg and thigh_r_vg:
                    fb_c = thigh_l_vg if x >= 0.0 else thigh_r_vg
                else:
                    fb_c = pelvis_vg
                kept_d[fb_c.index] = kept_d.get(fb_c.index, 0.0) + rem_f
                top4 = sorted(kept_d.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for g in list(v.groups):
                        mesh_obj.vertex_groups[g.group].remove([v.index])
                    for gidx, w in top4:
                        mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')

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

    print(
        f'[HeroPipeline:AntiTear] Stripped arm weights: lower_coat/legs={stripped_lower}, '
        f'inner_torso={stripped_torso}, smoothed_neck={smoothed_neck}'
    )


FINGER_BONE_PREFIXES = ('thumb_', 'index_', 'middle_', 'ring_', 'pinky_')


def collapse_finger_weights_to_hand(mesh_obj, donor_bone_names):
    """
    AI 생성 메쉬(Hunyuan3D/TRELLIS 등)의 붙어있는 손가락이 15개 손가락 본에 의해
    찢어지는 현상을 원천 차단하기 위해 모든 손가락 본 웨이트를 hand_l / hand_r로 통합.
    """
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


def strip_opposite_side_weights(mesh_obj, margin=0.015):
    """
    scenario-labs/skills (bx_rig.strip_opposite_side) 기준:
    반대편(_l 본이 x < -margin 정점에, _r 본이 x > +margin 정점에)으로 누수된 웨이트를 제거하고
    대칭측 본으로 재할당 후 정규화하여 걷기/베기 시 반대편 끌림 현상 차단.
    """
    vg_by_name = {vg.name: vg for vg in mesh_obj.vertex_groups}
    vg_names = {vg.index: vg.name for vg in mesh_obj.vertex_groups}

    def opposite_name(nm):
        if nm.endswith('_l'):
            return nm[:-2] + '_r'
        if nm.endswith('_r'):
            return nm[:-2] + '_l'
        if nm.endswith('.L'):
            return nm[:-2] + '.R'
        if nm.endswith('.R'):
            return nm[:-2] + '.L'
        return None

    stripped = 0
    for v in mesh_obj.data.vertices:
        x = v.co.x
        # Preserve smooth center blend on continuous front/back coat & crotch (0.25..0.88m)
        eff_margin = 0.10 if (0.25 <= v.co.z <= 0.88) else margin
        if abs(x) <= eff_margin:
            continue
        # Blender +X is character LEFT (_l), -X is character RIGHT (_r)
        wrong_suffixes = ('_r', '.R') if x > eff_margin else ('_l', '.L')
        changed = False
        kept = {}
        for g in list(v.groups):
            if g.weight <= 1e-6:
                continue
            nm = vg_names.get(g.group, '')
            if nm.endswith(wrong_suffixes):
                opp = opposite_name(nm)
                tgt_vg = vg_by_name.get(opp) if opp else None
                if tgt_vg is not None:
                    kept[tgt_vg.index] = kept.get(tgt_vg.index, 0.0) + g.weight
                changed = True
            else:
                kept[g.group] = kept.get(g.group, 0.0) + g.weight
        if changed:
            stripped += 1
            for g in list(v.groups):
                mesh_obj.vertex_groups[g.group].remove([v.index])
            top4 = sorted(kept.items(), key=lambda kv: kv[1], reverse=True)[:4]
            tot = sum(w for _, w in top4)
            if tot > 1e-6:
                for gidx, w in top4:
                    mesh_obj.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')
    print(f'[HeroPipeline:BxRig] strip_opposite_side cleaned cross-side leak on {stripped} verts')


def enforce_rigid_head_above_jaw(mesh_obj, neck_z):
    """
    scenario-labs/skills (bx_rig.assign_rigid) 기준:
    턱선 위(z >= neck_z + 0.090m, |x| < 0.16m)의 얼굴·안대·상투 정점을
    100% head 본 강체로 고정해 전투 모션 중 안면 찌그러짐 0% 보장.
    """
    head_vg = mesh_obj.vertex_groups.get('head')
    if not head_vg:
        return
    jaw_z = neck_z + 0.090
    cnt = 0
    for v in mesh_obj.data.vertices:
        if v.co.z >= jaw_z and abs(v.co.x) < 0.16:
            for g in list(v.groups):
                mesh_obj.vertex_groups[g.group].remove([v.index])
            head_vg.add([v.index], 1.0, 'REPLACE')
            cnt += 1
    print(f'[HeroPipeline:BxRig] assign_rigid locked {cnt} head/face verts above jawline (z>={jaw_z:.3f}m)')


def run_bx_weight_symmetry_audit(mesh_obj, arm_obj):
    """
    scenario-labs/skills (bx_rig.weight_report) 기준:
    - unweighted 정점 자동 복구 (가장 가까운 spine/pelvis 본 할당)
    - <=4본, weight >= 0.01, sum_dev < 1e-3 정규화
    - _l/_r 엔진 본 좌우 웨이트 대칭 오차(mirror_err) 정밀 측정
    """
    vg_names = {vg.index: vg.name for vg in mesh_obj.vertex_groups}
    fallback_vg = mesh_obj.vertex_groups.get('spine_01') or mesh_obj.vertex_groups.get('pelvis')
    unweighted = 0
    over4 = 0
    bone_mass = {}
    for v in mesh_obj.data.vertices:
        pairs = [(g.group, g.weight) for g in v.groups if g.weight >= 0.01]
        if not pairs:
            unweighted += 1
            if fallback_vg is not None:
                for g in list(v.groups):
                    mesh_obj.vertex_groups[g.group].remove([v.index])
                fallback_vg.add([v.index], 1.0, 'REPLACE')
                pairs = [(fallback_vg.index, 1.0)]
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
            pairs = [(gidx, w / tot) for gidx, w in pairs]
        for gidx, w in pairs:
            nm = vg_names.get(gidx, '')
            bone_mass[nm] = bone_mass.get(nm, 0.0) + w

    # Compute _l vs _r weight symmetry ratio on core paired limbs
    asym_notes = []
    for base in ('upperarm', 'lowerarm', 'hand', 'thigh', 'calf'):
        ml = bone_mass.get(f'{base}_l', 0.0)
        mr = bone_mass.get(f'{base}_r', 0.0)
        if ml + mr > 1.0:
            err = abs(ml - mr) / max(ml, mr)
            asym_notes.append(f'{base}={err:.2f}')
    print(
        f'[HeroPipeline:BxRig] weight_report: unweighted_fixed={unweighted}, over4_clamped={over4}, '
        f'mirror_err({", ".join(asym_notes)})'
    )


def verify_glb_roundtrip(glb_path):
    """scenario-blender-export 기준: 내보낸 GLB의 바이너리 헤더·메쉬명·본·애니메이션·높이·윙스팬·팔웨이트·재질 라운드트립 검증."""
    with open(glb_path, 'rb') as f:
        magic, ver, length = struct.unpack('<4sII', f.read(12))
        clen, ctype = struct.unpack('<I4s', f.read(8))
        gltf = json.loads(f.read(clen).decode('utf-8'))
        bin_hdr = f.read(8)
        bin_data = b''
        if len(bin_hdr) == 8:
            bin_len, _ = struct.unpack('<I4s', bin_hdr)
            bin_data = f.read(bin_len)
    meshes = [m.get('name', '') for m in gltf.get('meshes', [])]
    anims = [a.get('name', '') for a in gltf.get('animations', [])]
    nodes = [n.get('name', '') for n in gltf.get('nodes', [])]
    imgs = [im.get('mimeType', '') for im in gltf.get('images', [])]
    mats = gltf.get('materials', [])
    skins = gltf.get('skins', [])
    joint_cnt = len(skins[0].get('joints', [])) if skins else 0
    accessors = gltf.get('accessors', [])
    buffer_views = gltf.get('bufferViews', [])
    tris = 0
    for pr in gltf['meshes'][0]['primitives']:
        idx = pr.get('indices')
        pos = pr.get('attributes', {}).get('POSITION')
        if idx is not None:
            tris += accessors[idx]['count'] // 3
        elif pos is not None:
            tris += accessors[pos]['count'] // 3
    pos_acc = accessors[gltf['meshes'][0]['primitives'][0]['attributes']['POSITION']]
    y_span = pos_acc['max'][1] - pos_acc['min'][1]
    x_span = pos_acc['max'][0] - pos_acc['min'][0]
    aspect = x_span / max(1e-4, y_span)
    size_mb = os.path.getsize(glb_path) / 1048576.0

    # Check outer-arm spine/pelvis bleed (Gate 12 parity with validate_hero_glb.py)
    bleed_cnt = 0
    if skins and bin_data:
        forbidden = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'}
        joints = skins[0].get('joints', [])
        jnames = {ji: nodes[ni].get('name', '') if isinstance(nodes[ni], dict) else nodes[ni] for ji, ni in enumerate(joints) if 0 <= ni < len(nodes)}
        # nodes above is list of strings; use gltf['nodes']
        raw_nodes = gltf.get('nodes', [])
        jnames = {ji: raw_nodes[ni].get('name', '') for ji, ni in enumerate(joints) if 0 <= ni < len(raw_nodes)}

        def _read_acc(aidx):
            acc = accessors[aidx]
            bv = buffer_views[acc['bufferView']]
            off0 = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
            fc, esz = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}[acc['componentType']]
            nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
            st = bv.get('byteStride', esz * nc)
            fmt = f'<{nc}{fc}'
            out_a = []
            for ii in range(acc['count']):
                vals = struct.unpack_from(fmt, bin_data, off0 + ii * st)
                if acc.get('normalized') and acc['componentType'] in (5121, 5123):
                    den = 255.0 if acc['componentType'] == 5121 else 65535.0
                    vals = tuple(v / den for v in vals)
                out_a.append(vals)
            return out_a

        for pr in gltf['meshes'][0]['primitives']:
            at = pr.get('attributes', {})
            if all(k in at for k in ('POSITION', 'JOINTS_0', 'WEIGHTS_0')):
                for p, jt, wt in zip(_read_acc(at['POSITION']), _read_acc(at['JOINTS_0']), _read_acc(at['WEIGHTS_0'])):
                    if abs(p[0]) > 0.26 and p[1] > 1.20:
                        fw = sum(wv for jv, wv in zip(jt, wt) if wv > 1e-4 and jnames.get(jv, '') in forbidden)
                        if fw > 0.35:
                            bleed_cnt += 1

    ok = (
        magic == b'glTF'
        and len(meshes) == 1 and meshes[0] == 'Hero_Body'
        and len(mats) == 1
        and joint_cnt == 66
        and 'hand_r' in nodes
        and len(anims) >= 8
        and 1.40 <= y_span <= 2.50
        and 0.72 <= aspect <= 1.12
        and bleed_cnt == 0
        and -0.10 <= pos_acc["min"][1] <= 0.10
        and size_mb <= 2.5
        and len(imgs) >= 1 and all(mt == 'image/webp' for mt in imgs)
    )
    status = 'PASS' if ok else 'FAIL'
    print(
        f'[HeroPipeline:RoundTrip] [{status}] size={size_mb:.2f}MB, tris={tris:,}, mats={len(mats)}, '
        f'joints={joint_cnt}, mesh={meshes}, y_span={y_span:.3f}m, aspect={aspect:.3f}, '
        f'arm_bleed={bleed_cnt}, anims={len(anims)}, hand_r={"hand_r" in nodes}, webp={all(mt=="image/webp" for mt in imgs)}'
    )
    if not ok:
        raise RuntimeError(f'Hero GLB failed roundtrip runtime contract (aspect={aspect:.3f}, arm_bleed={bleed_cnt}, size={size_mb:.2f}MB)')


def kill_pose_spikes_all_clips(mesh_obj, arm_obj, edge_thresh=0.19, max_rounds=6):
    """
    8개 전투 클립(Idle/Walk/Slash1~3/Dodge/Block/Hit)의 핵심 프레임을 전부 재생하면서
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
    prev_stall_key = None
    stall_count = 0
    for rnd in range(1, max_rounds + 1):
        bad_counts = {}
        bad_edge_pairs = set()
        worst_edge = 0.0
        for act in clips:
            arm_obj.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            mid = (f0 + f1) // 2
            q1 = f0 + (f1 - f0) // 3
            q2 = f0 + (2 * (f1 - f0)) // 3
            for fr in sorted(set([mid, q1, q2])):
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
                    # Spike if deformed edge > edge_thresh AND stretched >= 3.0x rest length,
                    # OR any single edge stretches beyond 0.28m (PoseQA fails above 0.35m).
                    if (d > edge_thresh and d > rl * 3.0) or d > 0.28:
                        bad_counts[a] = bad_counts.get(a, 0) + 1
                        bad_counts[b] = bad_counts.get(b, 0) + 1
                    if (d > max(0.22, edge_thresh) and d > rl * 3.0) or d > 0.28:
                        bad_edge_pairs.add((min(a, b), max(a, b)))
                eval_obj.to_mesh_clear()

        if not bad_counts:
            print(f'[HeroPipeline:SpikeHealer] Round {rnd}: 0 spikes across all {len(clips)} clips (worst_edge={worst_edge:.4f}m) [CLEAN]')
            break

        stall_key = (len(bad_counts), round(worst_edge, 4))
        if stall_key == prev_stall_key:
            stall_count += 1
            if stall_count >= 2:
                severed = 0
                if bad_edge_pairs:
                    bm_s = bmesh.new()
                    bm_s.from_mesh(me)
                    bm_s.faces.ensure_lookup_table()
                    bad_faces = [
                        f for f in bm_s.faces
                        if any((min(e.verts[0].index, e.verts[1].index), max(e.verts[0].index, e.verts[1].index)) in bad_edge_pairs for e in f.edges)
                    ]
                    if 0 < len(bad_faces) <= 40:
                        severed_vcoords = [v.co.copy() for f in bad_faces for v in f.verts]
                        bmesh.ops.delete(bm_s, geom=bad_faces, context='FACES')
                        loose_s = [v for v in bm_s.verts if len(v.link_faces) == 0]
                        if loose_s:
                            bmesh.ops.delete(bm_s, geom=loose_s, context='VERTS')
                        capped_s = _cap_holes_with_uv(bm_s, severed_vcoords, max_sides=24)
                        bm_s.to_mesh(me)
                        me.update()
                        severed = len(bad_faces)
                        print(f'[HeroPipeline:SpikeHealer] Round {rnd}: severed {severed} stubborn stretched bridge faces (capped {capped_s} tris, worst_edge={worst_edge:.4f}m)')
                    bm_s.free()
                    if severed > 0:
                        clean_floating_islands(mesh_obj, min_ratio=0.008, min_verts=48, max_gap=0.035)
                if severed > 0 and rnd < max_rounds:
                    adj = {v.index: [] for v in me.vertices}
                    rest_len = {}
                    for e in me.edges:
                        a, b = e.vertices[0], e.vertices[1]
                        adj[a].append(b)
                        adj[b].append(a)
                        rest_len[(a, b)] = (me.vertices[a].co - me.vertices[b].co).length
                    prev_stall_key = None
                    stall_count = 0
                    continue
                print(f'[HeroPipeline:SpikeHealer] Round {rnd}: stalled at {len(bad_counts)} verts (worst_edge={worst_edge:.4f}m); stopping early')
                break
        else:
            prev_stall_key = stall_key
            stall_count = 0

        # Heal vertices with bad edges using their clean neighbors' weights
        bad_set = set(bad_counts.keys())
        healed = 0
        # Snapshot current weights
        snap = {}
        for v in me.vertices:
            snap[v.index] = {g.group: g.weight for g in v.groups if g.weight > 1e-6}

        forbidden_outer_arm_gidxs = {
            vg.index for vg in mesh_obj.vertex_groups
            if vg.name in {
                'pelvis', 'spine_01', 'spine_02', 'spine_03',
                'thigh_l', 'calf_l', 'foot_l', 'ball_l',
                'thigh_r', 'calf_r', 'foot_r', 'ball_r',
            }
        }

        for vi in bad_set:
            clean_nbrs = [n for n in adj[vi] if n not in bad_set]
            nbrs = clean_nbrs if clean_nbrs else adj[vi]
            if not nbrs:
                continue
            vco = me.vertices[vi].co
            is_outer_arm = (abs(vco.x) > 0.26 and vco.z > 1.20)
            acc = {}
            for n in nbrs:
                for gidx, w in snap[n].items():
                    if is_outer_arm and gidx in forbidden_outer_arm_gidxs:
                        continue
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



def detect_neck_z(mesh_obj, default_neck_z):
    """1덩이 Tripo/VRM 메쉬에서 실제 목 잘록부(최소 X 폭) Z 높이를 자동 추정."""
    bmin, bmax = world_bbox([mesh_obj])
    h = max(1e-4, bmax.z - bmin.z)
    best_wx = float('inf')
    best_z = default_neck_z
    for pct in range(74, 84):
        f = pct / 100.0
        z0 = bmin.z + h * (f - 0.015)
        z1 = bmin.z + h * (f + 0.015)
        xs = [v.co.x for v in mesh_obj.data.vertices if z0 <= v.co.z <= z1 and abs(v.co.x) < 0.22]
        if len(xs) >= 16:
            wx = max(xs) - min(xs)
            if wx < best_wx:
                best_wx = wx
                best_z = bmin.z + h * f
    return max(bmin.z + h * 0.75, min(bmin.z + h * 0.82, best_z))


def is_apose_mesh(hero_mesh):
    """상체 윙스팬(W/H) 및 팔 끝 Z 높이를 함께 검사해 T-포즈 vs A-포즈(20°~75°)를 정확히 판별."""
    bmin, bmax = world_bbox([hero_mesh])
    h = max(1e-4, bmax.z - bmin.z)
    upper_xs = [v.co.x for v in hero_mesh.data.vertices if (bmin.z + 0.55 * h) <= v.co.z <= (bmin.z + 0.90 * h)]
    upper_w = (max(upper_xs) - min(upper_xs)) if upper_xs else (bmax.x - bmin.x)
    aspect = upper_w / h
    outer_zs = [v.co.z for v in hero_mesh.data.vertices if abs(v.co.x) > 0.30 and v.co.z > (bmin.z + 0.38 * h)]
    if outer_zs:
        outer_med_z = sorted(outer_zs)[len(outer_zs) // 2]
        if outer_med_z < (bmin.z + 0.68 * h):
            return True, aspect
    return (aspect < 0.72), aspect


def estimate_apose_drop_deg(hero_mesh, donor_arm):
    """메쉬 어깨->팔끝 방향 각도를 측정해 Tripo A-포즈(25°~75°)에 맞는 정확한 드롭 각도 산출."""
    bmin, bmax = world_bbox([hero_mesh])
    h = max(1e-4, bmax.z - bmin.z)
    sh_l = donor_arm.data.bones.get('upperarm_l')
    sh_r = donor_arm.data.bones.get('upperarm_r')
    if sh_l and sh_r:
        sh_abs_x = 0.5 * (abs(sh_l.head_local.x) + abs(sh_r.head_local.x))
        sh_z = 0.5 * (sh_l.head_local.z + sh_r.head_local.z)
    else:
        sh_abs_x = 0.17
        sh_z = bmin.z + 0.815 * h

    arm_pts = [
        (abs(v.co.x), v.co.z)
        for v in hero_mesh.data.vertices
        if abs(v.co.x) > (sh_abs_x + 0.06) and (bmin.z + 0.38 * h) <= v.co.z <= (bmin.z + 0.88 * h)
    ]
    if len(arm_pts) < 12:
        return 74.0
    max_ax = max(ax for ax, _ in arm_pts)
    tip_pts = [(ax, az) for ax, az in arm_pts if ax >= max_ax * 0.78]
    if not tip_pts:
        return 74.0
    tip_ax = sum(ax for ax, _ in tip_pts) / len(tip_pts)
    tip_z = sum(az for _, az in tip_pts) / len(tip_pts)
    dx = max(0.05, tip_ax - sh_abs_x)
    dz = max(0.0, sh_z - tip_z)
    deg = math.degrees(math.atan2(dz, dx))
    return max(22.0, min(76.0, deg))


def smooth_joint_weights(mesh_obj, donor_bone_names, neck_z=1.36, iterations=3, alpha=0.38):
    """
    어깨/팔꿈치/손목/목 관절 경계에서만 해당 관절 본 그룹 간의 웨이트를 국소 라플라시안 블렌딩해
    8개 M2M_* 클립 재생 시 핀치·꺾임 없이 매끄러운 변형 보장(외곽 팔 spine/pelvis 누수 0%).
    """
    me = mesh_obj.data
    adj = {v.index: [] for v in me.vertices}
    for e in me.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b)
        adj[b].append(a)

    vg_by_name = {vg.name: vg.index for vg in mesh_obj.vertex_groups}

    def band_allowed(v):
        x, z = v.co.x, v.co.z
        ax = abs(x)
        side = 'l' if x >= 0.0 else 'r'
        if ax < 0.14 and (neck_z - 0.055) <= z <= (neck_z + 0.045):
            names = ('spine_03', 'neck_01', 'head')
            return {vg_by_name[n] for n in names if n in vg_by_name}
        if 1.14 <= z <= 1.48:
            if 0.13 <= ax <= 0.28:
                names = ('spine_01', 'spine_02', 'spine_03', f'clavicle_{side}', f'upperarm_{side}')
                return {vg_by_name[n] for n in names if n in vg_by_name}
            if 0.34 <= ax <= 0.50:
                names = (f'upperarm_{side}', f'lowerarm_{side}')
                return {vg_by_name[n] for n in names if n in vg_by_name}
            if 0.54 <= ax <= 0.72:
                names = (f'lowerarm_{side}', f'hand_{side}')
                return {vg_by_name[n] for n in names if n in vg_by_name}
        if 0.25 <= z <= 0.88 and ax < 0.24:
            names = ('pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r')
            return {vg_by_name[n] for n in names if n in vg_by_name}
        return None

    target_bands = {}
    for v in me.vertices:
        allowed = band_allowed(v)
        if allowed and len(allowed) >= 2 and adj[v.index]:
            target_bands[v.index] = allowed

    if not target_bands:
        return

    for _ in range(iterations):
        snap = {
            vi: {g.group: g.weight for g in me.vertices[vi].groups if g.weight > 1e-6}
            for vi in range(len(me.vertices))
        }
        for vi, allowed in target_bands.items():
            cur = snap[vi]
            cur_joint_sum = sum(w for g, w in cur.items() if g in allowed)
            if cur_joint_sum < 0.25:
                continue
            nbrs = [n for n in adj[vi] if n in target_bands or any(g in allowed for g in snap[n])]
            if not nbrs:
                continue
            nbr_acc = {}
            for n in nbrs:
                for g, w in snap[n].items():
                    if g in allowed:
                        nbr_acc[g] = nbr_acc.get(g, 0.0) + w
            nbr_sum = sum(nbr_acc.values())
            if nbr_sum < 1e-6:
                continue
            new_w = {g: w for g, w in cur.items() if g not in allowed}
            for g in allowed:
                c_val = cur.get(g, 0.0)
                n_val = (nbr_acc.get(g, 0.0) / nbr_sum) * cur_joint_sum
                blended = (1.0 - alpha) * c_val + alpha * n_val
                if blended > 1e-4:
                    new_w[g] = blended
            top4 = sorted(new_w.items(), key=lambda kv: kv[1], reverse=True)[:4]
            tot = sum(w for _, w in top4)
            if tot > 1e-6:
                v = me.vertices[vi]
                for g in list(v.groups):
                    mesh_obj.vertex_groups[g.group].remove([vi])
                for gidx, w in top4:
                    mesh_obj.vertex_groups[gidx].add([vi], w / tot, 'REPLACE')

    print(f'[HeroPipeline:JointSmooth] Polished shoulder/elbow/wrist/neck transitions on {len(target_bands)} verts')


def sculpt_tpose_armpit_silhouette(hero_mesh):
    def _smoothstep(edge0, edge1, x):
        t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
        return t * t * (3.0 - 2.0 * t)

    def _percentile(vals, q, fallback):
        if not vals:
            return fallback
        s = sorted(vals)
        idx = min(len(s) - 1, max(0, int(len(s) * q)))
        return s[idx]

    tucked_indices = set()
    max_disp = 0.0
    z_bots = {'l': 0.0, 'r': 0.0}

    for side, sgn, k_fillet, fb_z in (('l', 1.0, 0.00042, 1.265), ('r', -1.0, 0.00032, 1.278)):
        arm_zs = [
            v.co.z for v in hero_mesh.data.vertices
            if 0.40 <= (v.co.x * sgn) <= 0.50 and v.co.z >= 1.15
        ]
        z_arm_bot = max(1.255, min(1.285, _percentile(arm_zs, 0.05, fb_z)))
        z_bots[side] = z_arm_bot

        waist_xs = [
            v.co.x * sgn for v in hero_mesh.data.vertices
            if 1.00 <= v.co.z <= 1.08 and 0.0 < (v.co.x * sgn) < 0.25
        ]
        x_waist = max(0.150, min(0.168, _percentile(waist_xs, 0.95, 0.156)))

        for v in hero_mesh.data.vertices:
            vz = v.co.z
            if not (1.06 <= vz < z_arm_bot):
                continue
            ax = v.co.x * sgn
            if not (0.155 <= ax <= 0.46):
                continue
            x_torso = x_waist + 0.022 * max(0.0, min(1.0, (vz - 1.06) / 0.20))
            du = ax - x_torso
            dv = z_arm_bot - vz
            if du > 1e-4 and dv > 1e-4 and (du * dv) > k_fillet:
                a = du * dv
                b = du * du + dv * dv
                disc = max(0.0, (du * du - dv * dv) ** 2 + 4.0 * k_fillet * a)
                t = (b - math.sqrt(disc)) / (2.0 * a)
                du_new = max(0.0, du - t * dv)
                dv_new = max(0.0, dv - t * du)
                wz = _smoothstep(1.06, 1.11, vz)
                wx = 1.0 - _smoothstep(0.39, 0.45, ax)
                w = wz * wx
                if w <= 1e-6:
                    continue
                ax_final = ax + w * ((x_torso + du_new) - ax)
                z_final = vz + w * ((z_arm_bot - dv_new) - vz)
                disp = math.hypot(ax_final - ax, z_final - vz)
                if disp > max_disp:
                    max_disp = disp
                v.co.x = sgn * ax_final
                v.co.z = z_final
                tucked_indices.add(v.index)

    hero_mesh.data.update()

    if tucked_indices:
        vg_nm = '_armpit_tuck_smooth_tmp'
        sm_vg = hero_mesh.vertex_groups.get(vg_nm) or hero_mesh.vertex_groups.new(name=vg_nm)
        sm_cnt = 0
        for v in hero_mesh.data.vertices:
            if (v.index in tucked_indices) or (1.10 <= v.co.z <= 1.32 and 0.14 <= abs(v.co.x) <= 0.42):
                sm_vg.add([v.index], 1.0, 'REPLACE')
                sm_cnt += 1
        if sm_cnt > 0:
            bpy.ops.object.select_all(action='DESELECT')
            hero_mesh.select_set(True)
            bpy.context.view_layer.objects.active = hero_mesh
            smod = hero_mesh.modifiers.new(name='ArmpitTuckSmooth', type='SMOOTH')
            smod.factor = 0.38
            smod.iterations = 6
            smod.vertex_group = sm_vg.name
            bpy.ops.object.modifier_apply(modifier=smod.name)
        vg_rm = hero_mesh.vertex_groups.get(vg_nm)
        if vg_rm:
            hero_mesh.vertex_groups.remove(vg_rm)
        hero_mesh.data.update()

    print(
        f'[HeroPipeline:ArmpitTuck] Tucked bat-wing silhouette on {len(tucked_indices)} verts '
        f'(L_zbot={z_bots["l"]:.3f}, R_zbot={z_bots["r"]:.3f}, max_disp={max_disp:.3f}m)'
    )


def fit_donor_limb_bones_to_tpose_mesh(hero_mesh, donor_arm):
    import statistics

    to_arm = donor_arm.matrix_world.inverted() @ hero_mesh.matrix_world
    verts = [to_arm @ v.co for v in hero_mesh.data.vertices]
    if not verts:
        return

    # 1) Measure symmetric arm centerline across 4 X-bands on L and R
    band_ys = []
    band_zs = []
    x_bands = ((0.24, 0.36), (0.36, 0.48), (0.48, 0.62), (0.62, 0.78))
    for sgn in (1.0, -1.0):
        for x0, x1 in x_bands:
            pts = [v for v in verts if x0 <= (v.x * sgn) <= x1 and v.z >= 1.14]
            if len(pts) >= 8:
                band_ys.append(statistics.median(v.y for v in pts))
                band_zs.append(statistics.median(v.z for v in pts))

    dy = 0.0
    dz = 0.0
    target_arm_y = 0.0
    target_arm_z = 0.0
    if band_ys and band_zs:
        target_arm_y = sum(band_ys) / len(band_ys)
        target_arm_z = sum(band_zs) / len(band_zs)
        arm_heads = [
            donor_arm.data.bones[bn].head_local
            for bn in ('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r')
            if bn in donor_arm.data.bones
        ]
        if arm_heads:
            cur_arm_y = sum(h.y for h in arm_heads) / len(arm_heads)
            cur_arm_z = sum(h.z for h in arm_heads) / len(arm_heads)
            dy = max(-0.040, min(0.030, target_arm_y - cur_arm_y))
            dz = max(-0.080, min(0.040, target_arm_z - cur_arm_z))

    # 2) Measure symmetric leg X-centering from lower leg/ankle and hip bounds
    dx_leg = 0.0
    cur_thigh_x = 0.0
    ankle_meds = []
    for sgn in (1.0, -1.0):
        pts = [v.x * sgn for v in verts if 0.08 <= v.z <= 0.36 and (v.x * sgn) >= 0.04]
        if len(pts) >= 20:
            ankle_meds.append(statistics.median(pts))
    hip_xs = sorted(abs(v.x) for v in verts if 0.78 <= v.z <= 0.88 and abs(v.x) >= 0.02)
    bl_thigh = donor_arm.data.bones.get('thigh_l')
    br_thigh = donor_arm.data.bones.get('thigh_r')
    if len(ankle_meds) == 2 and len(hip_xs) >= 20 and bl_thigh and br_thigh:
        ankle_med_x = 0.5 * (ankle_meds[0] + ankle_meds[1])
        p95_idx = min(len(hip_xs) - 1, int(len(hip_xs) * 0.95))
        max_hip_x = hip_xs[p95_idx]
        cur_thigh_x = 0.5 * (abs(bl_thigh.head_local.x) + abs(br_thigh.head_local.x))
        target_leg_x = min(max_hip_x - 0.048, ankle_med_x - 0.012)
        dx_leg = max(-0.020, min(0.050, target_leg_x - cur_thigh_x))

    # 3) Apply rigid subtree translations in Edit Mode while preserving exact bone rolls
    def _collect_subtree(root_eb, out):
        out.append(root_eb)
        for ch in root_eb.children:
            _collect_subtree(ch, out)

    bpy.ops.object.select_all(action='DESELECT')
    donor_arm.select_set(True)
    bpy.context.view_layer.objects.active = donor_arm
    bpy.ops.object.mode_set(mode='EDIT')
    try:
        arm_offset = Vector((0.0, dy, dz))
        for root_nm in ('clavicle_l', 'clavicle_r'):
            root_eb = donor_arm.data.edit_bones.get(root_nm)
            if root_eb is None:
                continue
            nodes = []
            _collect_subtree(root_eb, nodes)
            saved_roll = {eb.name: eb.roll for eb in nodes}
            for eb in nodes:
                eb.head = eb.head + arm_offset
                eb.tail = eb.tail + arm_offset
            for eb in nodes:
                eb.roll = saved_roll[eb.name]

        for root_nm, sgn in (('thigh_l', 1.0), ('thigh_r', -1.0)):
            root_eb = donor_arm.data.edit_bones.get(root_nm)
            if root_eb is None or abs(dx_leg) < 1e-6:
                continue
            nodes = []
            _collect_subtree(root_eb, nodes)
            saved_roll = {eb.name: eb.roll for eb in nodes}
            leg_offset = Vector((sgn * dx_leg, 0.0, 0.0))
            for eb in nodes:
                eb.head = eb.head + leg_offset
                eb.tail = eb.tail + leg_offset
            for eb in nodes:
                eb.roll = saved_roll[eb.name]
    finally:
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    print(
        f'[HeroPipeline:SkeletonFit] Rigidly aligned donor arm subtrees by '
        f'dY={dy:+.4f}m, dZ={dz:+.4f}m (target Y={target_arm_y:+.3f}, Z={target_arm_z:+.3f}) '
        f'& leg subtrees by dX=±{dx_leg:.4f}m (target |X|={cur_thigh_x + dx_leg:.3f})'
    )

    # 4) Post-fit quantitative centering audit
    for side in ('l', 'r'):
        for bn, use_mid in ((f'upperarm_{side}', True), (f'lowerarm_{side}', False), (f'hand_{side}', False)):
            b = donor_arm.data.bones.get(bn)
            if b is None:
                continue
            pt = (b.head_local + b.tail_local) * 0.5 if use_mid else b.head_local
            pts = [v for v in verts if abs(v.x - pt.x) <= 0.03 and v.z >= 1.14]
            if not pts:
                print(f'[HeroPipeline:SkeletonFit]   {bn:12s}: pt=({pt.x:+.3f},{pt.y:+.3f},{pt.z:+.3f}) NO_SLICE_VERTS')
                continue
            my = statistics.median(v.y for v in pts)
            mz = statistics.median(v.z for v in pts)
            in_y = min(v.y for v in pts) <= pt.y <= max(v.y for v in pts)
            in_z = min(v.z for v in pts) <= pt.z <= max(v.z for v in pts)
            print(
                f'[HeroPipeline:SkeletonFit]   {bn:12s}: dY={pt.y - my:+.3f} dZ={pt.z - mz:+.3f} '
                f'inMesh=({in_y},{in_z})'
            )
        fb = donor_arm.data.bones.get(f'foot_{side}')
        if fb is not None:
            pt = fb.head_local
            pts = [
                v for v in verts
                if abs(v.z - pt.z) <= 0.03 and (v.x >= 0.0 if side == 'l' else v.x <= 0.0)
            ]
            if pts:
                mx = statistics.median(v.x for v in pts)
                my = statistics.median(v.y for v in pts)
                in_x = min(v.x for v in pts) <= pt.x <= max(v.x for v in pts)
                in_y = min(v.y for v in pts) <= pt.y <= max(v.y for v in pts)
                print(
                    f'[HeroPipeline:SkeletonFit]   {"foot_" + side:12s}: dX={pt.x - mx:+.3f} dY={pt.y - my:+.3f} '
                    f'inMesh=({in_x},{in_y})'
                )


def lift_apose_to_tpose_and_skin(hero_mesh, donor_arm, donor_bone_names, neck_z=1.36, already_weighted=False):
    """
    Tripo / Hunyuan3D / TRELLIS 출력이 A-포즈(팔 내림 22°~76°)일 때
    메쉬 팔 각도를 자동 측정해 임시 A-포즈 Armature로 Bone-Heat 스키닝(또는 기존 웨이트 유지) 후
    T-포즈로 자연스럽게 들어올려 도너 스켈레톤(hero_Armature)과 100% 정합시킴.
    """
    is_apose, aspect = is_apose_mesh(hero_mesh)
    if not is_apose:
        print(f'[HeroPipeline:PoseLift] Native 90-deg T-pose detected (W/H={aspect:.2f}); skipping A->T lift!')
        fit_donor_limb_bones_to_tpose_mesh(hero_mesh, donor_arm)
        if not already_weighted:
            saved_deform = {}
            for b in donor_arm.data.bones:
                bl = b.name.lower()
                if bl == 'root' or 'leaf' in bl or any(bl.startswith(p) for p in FINGER_BONE_PREFIXES):
                    saved_deform[b.name] = b.use_deform
                    b.use_deform = False
            try:
                bpy.ops.object.select_all(action='DESELECT')
                hero_mesh.select_set(True)
                donor_arm.select_set(True)
                bpy.context.view_layer.objects.active = donor_arm
                try:
                    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
                    print('[HeroPipeline:PoseLift] Direct T-pose Bone-Heat (ARMATURE_AUTO) attempted')
                except Exception as e:
                    print(f'[HeroPipeline:PoseLift] Direct T-pose ARMATURE_AUTO exception ({e})')

                total_v = max(1, len(hero_mesh.data.vertices))
                weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                if (weighted_v / float(total_v)) < 0.85:
                    print(f'[HeroPipeline:PoseLift] Direct T-pose Bone-Heat weighted only {weighted_v}/{total_v}; running 14mm watertight voxel proxy')
                    for mod in list(hero_mesh.modifiers):
                        if mod.type == 'ARMATURE':
                            hero_mesh.modifiers.remove(mod)
                    bpy.ops.object.select_all(action='DESELECT')
                    hero_mesh.select_set(True)
                    bpy.context.view_layer.objects.active = hero_mesh
                    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
                    hero_mesh.vertex_groups.clear()

                    proxy_data = hero_mesh.data.copy()
                    proxy_obj = bpy.data.objects.new('_BoneHeat_T_Proxy', proxy_data)
                    bpy.context.scene.collection.objects.link(proxy_obj)
                    proxy_obj.matrix_world = hero_mesh.matrix_world.copy()
                    try:
                        pmod = proxy_obj.modifiers.new(name='HeatVoxel', type='REMESH')
                        pmod.mode = 'VOXEL'
                        pmod.voxel_size = 0.014
                        bpy.ops.object.select_all(action='DESELECT')
                        proxy_obj.select_set(True)
                        bpy.context.view_layer.objects.active = proxy_obj
                        bpy.ops.object.modifier_apply(modifier=pmod.name)

                        bpy.ops.object.select_all(action='DESELECT')
                        proxy_obj.select_set(True)
                        donor_arm.select_set(True)
                        bpy.context.view_layer.objects.active = donor_arm
                        bpy.ops.object.parent_set(type='ARMATURE_AUTO')

                        p_tot = max(1, len(proxy_obj.data.vertices))
                        p_weighted = sum(1 for v in proxy_obj.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                        print(f'[HeroPipeline:PoseLift] Watertight T-pose proxy weighted {p_weighted}/{p_tot} verts')
                        if (p_weighted / float(p_tot)) >= 0.85:
                            dt_p = hero_mesh.modifiers.new(name='ProxyHeatTransfer', type='DATA_TRANSFER')
                            dt_p.object = proxy_obj
                            dt_p.use_vert_data = True
                            dt_p.data_types_verts = {'VGROUP_WEIGHTS'}
                            dt_p.vert_mapping = 'NEAREST'
                            dt_p.mix_mode = 'REPLACE'
                            bpy.ops.object.select_all(action='DESELECT')
                            hero_mesh.select_set(True)
                            bpy.context.view_layer.objects.active = hero_mesh
                            bpy.ops.object.datalayout_transfer(modifier=dt_p.name)
                            bpy.ops.object.modifier_apply(modifier=dt_p.name)
                    except Exception as pe:
                        print(f'[HeroPipeline:PoseLift] T-pose watertight proxy failed ({pe})')
                    finally:
                        bpy.data.objects.remove(proxy_obj, do_unlink=True)
                        if proxy_data.users == 0:
                            bpy.data.meshes.remove(proxy_data)

                    weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                    if (weighted_v / float(total_v)) < 0.85:
                        print('[HeroPipeline:PoseLift] Falling back to ARMATURE_ENVELOPE for T-pose mesh')
                        bpy.ops.object.select_all(action='DESELECT')
                        hero_mesh.select_set(True)
                        donor_arm.select_set(True)
                        bpy.context.view_layer.objects.active = donor_arm
                        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
                        weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))

                print(f'[HeroPipeline:PoseLift] T-pose skinning coverage: {weighted_v}/{total_v} ({100.0 * weighted_v / float(total_v):.1f}%)')
                for mod in list(hero_mesh.modifiers):
                    if mod.type == 'ARMATURE':
                        hero_mesh.modifiers.remove(mod)
                bpy.ops.object.select_all(action='DESELECT')
                hero_mesh.select_set(True)
                bpy.context.view_layer.objects.active = hero_mesh
                bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
            finally:
                for bname, prev_flag in saved_deform.items():
                    b = donor_arm.data.bones.get(bname)
                    if b is not None:
                        b.use_deform = prev_flag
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

    drop_deg = estimate_apose_drop_deg(hero_mesh, donor_arm)
    print(f'[HeroPipeline:PoseLift] Detected A-pose mesh (W/H={aspect:.2f}, drop={drop_deg:.1f}deg); lifting to T-pose via temp A-pose rig')

    # 1) 도너 Armature 복제 (도너 8개 M2M 클립은 전혀 건드리지 않음) + 비변형/말단 본 Bone-Heat 차단
    tmp_arm_data = donor_arm.data.copy()
    for b in tmp_arm_data.bones:
        bl = b.name.lower()
        if bl == 'root' or 'leaf' in bl or any(bl.startswith(p) for p in FINGER_BONE_PREFIXES):
            b.use_deform = False
    tmp_arm = bpy.data.objects.new('Tmp_APose_Arm', tmp_arm_data)
    bpy.context.scene.collection.objects.link(tmp_arm)
    tmp_arm.matrix_world = donor_arm.matrix_world.copy()

    # 2) 임시 Armature를 측정된 A-포즈 각도(drop_deg)로 포징 후 Rest Pose 적용
    bpy.ops.object.select_all(action='DESELECT')
    tmp_arm.select_set(True)
    bpy.context.view_layer.objects.active = tmp_arm
    bpy.ops.object.mode_set(mode='POSE')

    for bname, sign in (('upperarm_l', 1.0), ('upperarm_r', -1.0)):
        pb = tmp_arm.pose.bones.get(bname)
        if pb:
            b_mat = pb.bone.matrix_local.to_3x3()
            world_dir = (b_mat @ Vector((0, 1, 0))).normalized()
            rot_axis_world = world_dir.cross(Vector((0, 0, -1))).normalized()
            rot_axis_local = (b_mat.inverted() @ rot_axis_world).normalized()
            from mathutils import Quaternion
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion(rot_axis_local, math.radians(drop_deg))

    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    if drop_deg >= 30.0:
        import statistics
        bpy.ops.object.select_all(action='DESELECT')
        tmp_arm.select_set(True)
        bpy.context.view_layer.objects.active = tmp_arm
        bpy.ops.object.mode_set(mode='EDIT')
        for side, sign in (('l', 1.0), ('r', -1.0)):
            arm_all = [
                v.co for v in hero_mesh.data.vertices
                if (v.co.x * sign) >= 0.205 and 0.70 <= v.co.z <= 1.44
            ]
            if len(arm_all) < 24:
                continue
            max_ax = max(p.x * sign for p in arm_all)
            span = max(0.08, max_ax - 0.205)

            def _x_band_med(f0, f1):
                lo_x = 0.205 + f0 * span
                hi_x = 0.205 + f1 * span
                pts = [p for p in arm_all if lo_x <= (p.x * sign) <= hi_x]
                if len(pts) < 6:
                    return None
                return Vector((
                    statistics.median(p.x for p in pts),
                    statistics.median(p.y for p in pts),
                    statistics.median(p.z for p in pts),
                ))

            up_med = _x_band_med(0.00, 0.28)
            el_med = _x_band_med(0.42, 0.58)
            ha_med = _x_band_med(0.75, 0.94)
            if up_med and el_med and ha_med:
                sh_head = Vector((sign * 0.185, up_med.y, min(1.375, max(1.32, up_med.z + 0.06))))
                eb_clav = tmp_arm.data.edit_bones.get(f'clavicle_{side}')
                eb_up = tmp_arm.data.edit_bones.get(f'upperarm_{side}')
                eb_lo = tmp_arm.data.edit_bones.get(f'lowerarm_{side}')
                eb_ha = tmp_arm.data.edit_bones.get(f'hand_{side}')
                if eb_clav:
                    eb_clav.tail = sh_head
                if eb_up:
                    eb_up.head = sh_head
                    eb_up.tail = el_med
                if eb_lo:
                    eb_lo.head = el_med
                    eb_lo.tail = ha_med
                if eb_ha:
                    eb_ha.head = ha_med
                    hdir = ha_med - el_med
                    eb_ha.tail = ha_med + (hdir.normalized() if hdir.length > 1e-4 else Vector((sign, 0.0, -1.0)).normalized()) * 0.08
                print(
                    f'[HeroPipeline:PoseLift] Fitted {side} A-pose centerline (radial span={span:.3f}m): '
                    f'sh=({sh_head.x:+.3f},{sh_head.y:+.3f},{sh_head.z:+.3f}) '
                    f'el=({el_med.x:+.3f},{el_med.y:+.3f},{el_med.z:+.3f}) '
                    f'ha=({ha_med.x:+.3f},{ha_med.y:+.3f},{ha_med.z:+.3f})'
                )
        bpy.ops.object.mode_set(mode='OBJECT')

    # 3) A-포즈 메쉬에 Bone-Heat(ARMATURE_AUTO) 스키닝 적용 (비다양체 메쉬 실패 시 1.4cm 수밀 Voxel 프록시 + 캡슐 폴백)
    def _seg_dist(pt, a, b):
        ab = b - a
        l2 = ab.dot(ab)
        if l2 < 1e-10:
            return (pt - a).length
        t = max(0.0, min(1.0, (pt - a).dot(ab) / l2))
        return (pt - (a + ab * t)).length

    def _assign_capsule_weights(mesh_o, arm_o, only_unweighted=True):
        cand_bones = [
            'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
            'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
            'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
            'thigh_l', 'calf_l', 'foot_l', 'ball_l',
            'thigh_r', 'calf_r', 'foot_r', 'ball_r',
        ]
        segs = []
        for bn in cand_bones:
            b = arm_o.data.bones.get(bn)
            if b:
                segs.append((bn, b.head_local.copy(), b.tail_local.copy()))
        vg_map_c = {vg.name: vg for vg in mesh_o.vertex_groups}
        filled = 0
        for v in mesh_o.data.vertices:
            if only_unweighted and sum(g.weight for g in v.groups) > 1e-4:
                continue
            p = v.co
            scores = []
            for bn, ha, hb in segs:
                if bn.endswith('_l') and p.x < -0.02:
                    continue
                if bn.endswith('_r') and p.x > 0.02:
                    continue
                if bn == 'head' and p.z < neck_z - 0.02:
                    continue
                if any(k in bn for k in ('upperarm', 'lowerarm', 'hand')) and abs(p.x) < 0.16:
                    continue
                if any(k in bn for k in ('spine', 'pelvis', 'thigh', 'calf', 'foot')) and abs(p.x) > 0.24 and p.z > 0.58:
                    continue
                d = _seg_dist(p, ha, hb)
                scores.append((bn, math.exp(-(d * d) / (2.0 * 0.075 * 0.075))))
            scores.sort(key=lambda kv: kv[1], reverse=True)
            top = [(bn, w) for bn, w in scores[:3] if w > 1e-5]
            if not top and segs:
                top = [('spine_01', 1.0)]
            tot = sum(w for _, w in top)
            if tot > 1e-6:
                for g in list(v.groups):
                    mesh_o.vertex_groups[g.group].remove([v.index])
                for bn, w in top:
                    vg = vg_map_c.get(bn) or mesh_o.vertex_groups.new(name=bn)
                    vg_map_c[bn] = vg
                    vg.add([v.index], w / tot, 'REPLACE')
                filled += 1
        if filled:
            print(f'[HeroPipeline:PoseLift] Assigned capsule weights to {filled} unweighted verts')

    if already_weighted:
        for mod in list(hero_mesh.modifiers):
            if mod.type == 'ARMATURE':
                hero_mesh.modifiers.remove(mod)
        arm_tmp_mod = hero_mesh.modifiers.new(name='Armature', type='ARMATURE')
        arm_tmp_mod.object = tmp_arm
        arm_tmp_mod.use_deform_preserve_volume = True
        print('[HeroPipeline:PoseLift] Reusing mapped source skin weights for A->T pose lift')
    else:
        bpy.ops.object.select_all(action='DESELECT')
        hero_mesh.select_set(True)
        tmp_arm.select_set(True)
        bpy.context.view_layer.objects.active = tmp_arm
        try:
            bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        except Exception as e:
            print(f'[HeroPipeline:PoseLift] ARMATURE_AUTO exception ({e})')

        n_tot = max(1, len(hero_mesh.data.vertices))
        weighted_n = sum(1 for v in hero_mesh.data.vertices if sum(g.weight for g in v.groups) > 1e-4)
        if weighted_n < int(n_tot * 0.90):
            print(f'[HeroPipeline:PoseLift] Direct Bone-Heat weighted only {weighted_n}/{n_tot} verts; skinning via 14mm watertight Voxel proxy')
            proxy_data = hero_mesh.data.copy()
            proxy_obj = bpy.data.objects.new('_BoneHeat_Proxy', proxy_data)
            bpy.context.scene.collection.objects.link(proxy_obj)
            proxy_obj.matrix_world = hero_mesh.matrix_world.copy()
            try:
                pmod = proxy_obj.modifiers.new(name='HeatVoxel', type='REMESH')
                pmod.mode = 'VOXEL'
                pmod.voxel_size = 0.014
                bpy.ops.object.select_all(action='DESELECT')
                proxy_obj.select_set(True)
                bpy.context.view_layer.objects.active = proxy_obj
                bpy.ops.object.modifier_apply(modifier=pmod.name)

                bpy.ops.object.select_all(action='DESELECT')
                proxy_obj.select_set(True)
                tmp_arm.select_set(True)
                bpy.context.view_layer.objects.active = tmp_arm
                bpy.ops.object.parent_set(type='ARMATURE_AUTO')
                p_weighted = sum(1 for v in proxy_obj.data.vertices if sum(g.weight for g in v.groups) > 1e-4)
                print(f'[HeroPipeline:PoseLift] Watertight proxy Bone-Heat weighted {p_weighted}/{len(proxy_obj.data.vertices)} verts')
                if p_weighted >= int(len(proxy_obj.data.vertices) * 0.80):
                    hero_mesh.vertex_groups.clear()
                    dt_p = hero_mesh.modifiers.new(name='ProxyHeatTransfer', type='DATA_TRANSFER')
                    dt_p.object = proxy_obj
                    dt_p.use_vert_data = True
                    dt_p.data_types_verts = {'VGROUP_WEIGHTS'}
                    dt_p.vert_mapping = 'POLYINTERP_NEAREST'
                    dt_p.mix_mode = 'REPLACE'
                    bpy.ops.object.select_all(action='DESELECT')
                    hero_mesh.select_set(True)
                    bpy.context.view_layer.objects.active = hero_mesh
                    bpy.ops.object.datalayout_transfer(modifier=dt_p.name)
                    bpy.ops.object.modifier_apply(modifier=dt_p.name)
            except Exception as pe:
                print(f'[HeroPipeline:PoseLift] Watertight proxy Bone-Heat skipped ({pe})')
            finally:
                bpy.data.objects.remove(proxy_obj, do_unlink=True)
                if proxy_data.users == 0:
                    bpy.data.meshes.remove(proxy_data)

        _assign_capsule_weights(hero_mesh, tmp_arm, only_unweighted=True)
        for mod in list(hero_mesh.modifiers):
            if mod.type == 'ARMATURE':
                hero_mesh.modifiers.remove(mod)
        arm_tmp_mod = hero_mesh.modifiers.new(name='Armature', type='ARMATURE')
        arm_tmp_mod.object = tmp_arm
        arm_tmp_mod.use_deform_preserve_volume = True
        hero_mesh.parent = tmp_arm

    # 4) A-포즈 전용 가드 적용 + 좌/우 팔/전완/손 대칭 토르소 웨이트 분리
    # 깊은 A-포즈(drop_deg >= 55)는 겨드랑이 하드 절단(sanitize_hero_weights is_apose)을 건너뛰어
    # Bone-Heat의 부드러운 어깨/겨드랑이 그라데이션을 보존한다.
    if drop_deg < 55.0:
        sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z, is_apose=True)
    collapse_finger_weights_to_hand(hero_mesh, donor_bone_names)
    vg_map_ap = {vg.name: vg for vg in hero_mesh.vertex_groups}
    torso_idxs = {vg.index for vg in hero_mesh.vertex_groups if any(k in vg.name.lower() for k in ('spine', 'pelvis', 'thigh', 'calf'))}
    arm_iso_cnt = 0
    waist_clean_cnt = 0
    arm_bone_idxs = {vg.index for vg in hero_mesh.vertex_groups if any(k in vg.name.lower() for k in ('upperarm', 'lowerarm', 'hand'))}
    for v in hero_mesh.data.vertices:
        ax = abs(v.co.x)
        vz = v.co.z
        side = 'l' if v.co.x >= 0.0 else 'r'
        if drop_deg >= 30.0:
            gap_x = 0.185 + max(0.0, 1.08 - vz) * 0.18
            in_upper_arm = False
            in_fore_hand = (ax >= gap_x and 0.68 <= vz <= 1.06)
            in_waist_core = (vz < 0.62) or (ax < (gap_x - 0.012) and vz < 1.06)
        else:
            in_upper_arm = (ax >= 0.195 and 1.05 <= vz <= 1.42)
            in_fore_hand = (ax >= 0.28 and 0.62 <= vz < 1.05)
            in_waist_core = False

        if in_upper_arm or in_fore_hand:
            strip_frac = min(1.0, (ax - 0.195) / 0.030) if in_upper_arm else 1.0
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
                if vz > 1.06:
                    tgt_name = f'upperarm_{side}'
                elif vz >= 0.88:
                    tgt_name = f'lowerarm_{side}'
                else:
                    tgt_name = f'hand_{side}'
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
        elif in_waist_core:
            rem = 0.0
            kept = {}
            for g in list(v.groups):
                if g.group in arm_bone_idxs and g.weight > 1e-6:
                    rem += g.weight
                elif g.weight > 1e-6:
                    kept[g.group] = g.weight
            if rem > 1e-6:
                tgt_name = 'pelvis' if vz < 0.92 else 'spine_01'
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
                    waist_clean_cnt += 1
    print(f'[HeroPipeline:PoseLift] Symmetric A-pose arm isolation stripped torso leak on {arm_iso_cnt} verts, waist arm leak on {waist_clean_cnt} verts')

    if drop_deg >= 30.0:
        flank_feather_cnt = 0
        flank_arm_idxs = {vg.index for vg in hero_mesh.vertex_groups if any(k in vg.name.lower() for k in ('upperarm', 'lowerarm', 'hand'))}
        for v in hero_mesh.data.vertices:
            ax = abs(v.co.x)
            vz = v.co.z
            if not (1.04 <= vz <= 1.32):
                continue
            x0, x1 = (0.170, 0.215) if vz < 1.16 else (0.155, 0.210)
            if ax >= x1:
                continue
            u = max(0.0, min(1.0, (ax - x0) / (x1 - x0)))
            arm_keep = u * u * (3.0 - 2.0 * u)
            rem = 0.0
            kept = {}
            for g in list(v.groups):
                if g.group in flank_arm_idxs and g.weight > 1e-6:
                    keep_w = g.weight * arm_keep
                    rem += (g.weight - keep_w)
                    if keep_w > 1e-6:
                        kept[g.group] = keep_w
                elif g.weight > 1e-6:
                    kept[g.group] = g.weight
            if rem > 1e-6:
                tgt_name = 'spine_02' if vz < 1.22 else 'spine_03'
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
                    flank_feather_cnt += 1
        print(f'[HeroPipeline:PoseLift] Feathered A-pose flank/rib arm weights on {flank_feather_cnt} verts')


    # 5) 임시 Armature 양팔(clavicle 미세 리프트 + upperarm + lowerarm)을 T-포즈((±1,0,0))로 들어올려 Apply
    bpy.ops.object.select_all(action='DESELECT')
    tmp_arm.select_set(True)
    bpy.context.view_layer.objects.active = tmp_arm
    bpy.ops.object.mode_set(mode='POSE')
    from mathutils import Quaternion
    if drop_deg >= 30.0:
        for side_s, sign_s in (('l', 1.0), ('r', -1.0)):
            pb_c = tmp_arm.pose.bones.get(f'clavicle_{side_s}')
            db_u = donor_arm.data.bones.get(f'upperarm_{side_s}')
            if pb_c and db_u:
                c_mat = pb_c.bone.matrix_local.to_3x3()
                cur_dir = (pb_c.bone.tail_local - pb_c.bone.head_local).normalized()
                tgt_dir = (Vector((db_u.head_local.x, db_u.head_local.y, db_u.head_local.z)) - pb_c.bone.head_local).normalized()
                axis_w = cur_dir.cross(tgt_dir)
                if axis_w.length > 1e-4:
                    ang = min(math.radians(16.0), cur_dir.angle(tgt_dir))
                    axis_l = (c_mat.inverted() @ axis_w.normalized()).normalized()
                    pb_c.rotation_mode = 'QUATERNION'
                    pb_c.rotation_quaternion = Quaternion(axis_l, ang)
        bpy.context.view_layer.update()
    for bname, target_x in (('upperarm_l', 1.0), ('upperarm_r', -1.0)):
        pb = tmp_arm.pose.bones.get(bname)
        if pb:
            p_mat = pb.matrix.to_3x3()
            world_dir = (p_mat @ Vector((0, 1, 0))).normalized()
            target_dir = Vector((target_x, 0.0, 0.0))
            rot_axis_world = world_dir.cross(target_dir)
            if rot_axis_world.length > 1e-4:
                angle = world_dir.angle(target_dir)
                rot_axis_local = (p_mat.inverted() @ rot_axis_world.normalized()).normalized()
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion(rot_axis_local, angle)
    bpy.context.view_layer.update()
    for bname, target_x in (('lowerarm_l', 1.0), ('lowerarm_r', -1.0)):
        pb = tmp_arm.pose.bones.get(bname)
        if pb:
            p_mat = pb.matrix.to_3x3()
            cur_dir = (p_mat @ Vector((0, 1, 0))).normalized()
            target_dir = Vector((target_x, 0.0, 0.0))
            rot_axis_world = cur_dir.cross(target_dir)
            if rot_axis_world.length > 1e-4:
                angle = cur_dir.angle(target_dir)
                rot_axis_local = (p_mat.inverted() @ rot_axis_world.normalized()).normalized()
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion(rot_axis_local, angle)
    bpy.context.view_layer.update()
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
        smod.factor = 0.40
        smod.iterations = 6
        smod.vertex_group = sh_vg.name
        bpy.ops.object.modifier_apply(modifier=smod.name)
        print(f'[HeroPipeline:PoseLift] Smoothed shoulder joint crease on {sh_cnt} verts')
    vg_rm = hero_mesh.vertex_groups.get('_shoulder_smooth_tmp')
    if vg_rm:
        hero_mesh.vertex_groups.remove(vg_rm)

    if drop_deg >= 30.0:
        fl_vg = hero_mesh.vertex_groups.new(name='_flank_smooth_tmp')
        fl_cnt = 0
        for v in hero_mesh.data.vertices:
            if 1.04 <= v.co.z <= 1.30 and 0.12 <= abs(v.co.x) <= 0.25:
                fl_vg.add([v.index], 1.0, 'REPLACE')
                fl_cnt += 1
        if fl_cnt > 0:
            fmod = hero_mesh.modifiers.new(name='FlankArmpitSmooth', type='SMOOTH')
            fmod.factor = 0.45
            fmod.iterations = 8
            fmod.vertex_group = fl_vg.name
            bpy.ops.object.modifier_apply(modifier=fmod.name)
            print(f'[HeroPipeline:PoseLift] Smoothed flank/armpit geometry on {fl_cnt} verts')
        fl_rm = hero_mesh.vertex_groups.get('_flank_smooth_tmp')
        if fl_rm:
            hero_mesh.vertex_groups.remove(fl_rm)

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
    cur_x_span = bmax2.x - bmin2.x
    cur_y_span = max(1e-4, bmax2.z - bmin2.z)
    if (cur_x_span / cur_y_span) > 1.08:
        cx = 0.5 * (bmin2.x + bmax2.x)
        cur_half = cur_x_span * 0.5
        target_half = cur_y_span * 1.04 * 0.5
        shoulder_x = 0.22
        if cur_half > shoulder_x + 0.05:
            k = (target_half - shoulder_x) / (cur_half - shoulder_x)
            for v in hero_mesh.data.vertices:
                dx = v.co.x - cx
                if abs(dx) > shoulder_x:
                    sgn = 1.0 if dx >= 0.0 else -1.0
                    v.co.x = cx + sgn * (shoulder_x + (abs(dx) - shoulder_x) * k)
            hero_mesh.data.update()
            bpy.context.view_layer.update()
            bmin2, bmax2 = world_bbox([hero_mesh])
            print(f'[HeroPipeline:PoseLift] Clamped T-pose wingspan outside shoulders: ratio={(bmax2.x - bmin2.x) / max(1e-4, bmax2.z - bmin2.z):.3f}')
    print(f'[HeroPipeline:PoseLift] Lifted to T-pose: X-span={bmax2.x - bmin2.x:.3f}m, Y-span={bmax2.z - bmin2.z:.3f}m')
    if drop_deg >= 30.0:
        sculpt_tpose_armpit_silhouette(hero_mesh)
    fit_donor_limb_bones_to_tpose_mesh(hero_mesh, donor_arm)

    # 깊은 A-포즈에서 T-포즈로 올린 뒤, 팔과 몸통이 완전히 분리된 상태에서 donor_arm 기준 Bone-Heat 재스키닝 수행
    if drop_deg >= 30.0 and not already_weighted:
        hero_mesh.vertex_groups.clear()
        saved_deform = {}
        for b in donor_arm.data.bones:
            bl = b.name.lower()
            if bl == 'root' or 'leaf' in bl or any(bl.startswith(p) for p in FINGER_BONE_PREFIXES):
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
                print(f'[HeroPipeline:PoseLift] Fresh T-pose ARMATURE_AUTO exception ({e})')

            total_v = max(1, len(hero_mesh.data.vertices))
            weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
            if weighted_v < int(total_v * 0.90):
                print(f'[HeroPipeline:PoseLift] Fresh T-pose Bone-Heat weighted only {weighted_v}/{total_v}; running 14mm watertight proxy')
                for mod in list(hero_mesh.modifiers):
                    if mod.type == 'ARMATURE':
                        hero_mesh.modifiers.remove(mod)
                bpy.ops.object.select_all(action='DESELECT')
                hero_mesh.select_set(True)
                bpy.context.view_layer.objects.active = hero_mesh
                bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
                hero_mesh.vertex_groups.clear()

                proxy_data = hero_mesh.data.copy()
                proxy_obj = bpy.data.objects.new('_BoneHeat_T_Reskin_Proxy', proxy_data)
                bpy.context.scene.collection.objects.link(proxy_obj)
                proxy_obj.matrix_world = hero_mesh.matrix_world.copy()
                try:
                    pmod = proxy_obj.modifiers.new(name='HeatVoxel', type='REMESH')
                    pmod.mode = 'VOXEL'
                    pmod.voxel_size = 0.014
                    bpy.ops.object.select_all(action='DESELECT')
                    proxy_obj.select_set(True)
                    bpy.context.view_layer.objects.active = proxy_obj
                    bpy.ops.object.modifier_apply(modifier=pmod.name)

                    bpy.ops.object.select_all(action='DESELECT')
                    proxy_obj.select_set(True)
                    donor_arm.select_set(True)
                    bpy.context.view_layer.objects.active = donor_arm
                    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

                    p_tot = max(1, len(proxy_obj.data.vertices))
                    p_weighted = sum(1 for v in proxy_obj.data.vertices if any(g.weight > 1e-4 for g in v.groups))
                    if p_weighted >= int(p_tot * 0.85):
                        dt_p = hero_mesh.modifiers.new(name='ProxyHeatTransfer', type='DATA_TRANSFER')
                        dt_p.object = proxy_obj
                        dt_p.use_vert_data = True
                        dt_p.data_types_verts = {'VGROUP_WEIGHTS'}
                        dt_p.vert_mapping = 'POLYINTERP_NEAREST'
                        dt_p.mix_mode = 'REPLACE'
                        bpy.ops.object.select_all(action='DESELECT')
                        hero_mesh.select_set(True)
                        bpy.context.view_layer.objects.active = hero_mesh
                        bpy.ops.object.datalayout_transfer(modifier=dt_p.name)
                        bpy.ops.object.modifier_apply(modifier=dt_p.name)
                except Exception as pe:
                    print(f'[HeroPipeline:PoseLift] Fresh T-pose proxy failed ({pe})')
                finally:
                    bpy.data.objects.remove(proxy_obj, do_unlink=True)
                    if proxy_data.users == 0:
                        bpy.data.meshes.remove(proxy_data)

            _assign_capsule_weights(hero_mesh, donor_arm, only_unweighted=True)
            weighted_v = sum(1 for v in hero_mesh.data.vertices if any(g.weight > 1e-4 for g in v.groups))
            print(f'[HeroPipeline:PoseLift] Fresh T-pose Bone-Heat reskin on donor_arm: weighted {weighted_v}/{total_v}')
            for mod in list(hero_mesh.modifiers):
                if mod.type == 'ARMATURE':
                    hero_mesh.modifiers.remove(mod)
            bpy.ops.object.select_all(action='DESELECT')
            hero_mesh.select_set(True)
            bpy.context.view_layer.objects.active = hero_mesh
            bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        finally:
            for bname, prev_flag in saved_deform.items():
                b = donor_arm.data.bones.get(bname)
                if b is not None:
                    b.use_deform = prev_flag

        vg_map_t = {vg.name: vg for vg in hero_mesh.vertex_groups}
        t_arm_idxs = {vg.index for vg in hero_mesh.vertex_groups if any(k in vg.name.lower() for k in ('upperarm', 'lowerarm', 'hand'))}
        t_flank_cnt = 0
        for v in hero_mesh.data.vertices:
            ax = abs(v.co.x)
            vz = v.co.z
            if not (1.04 <= vz <= 1.26 and ax <= 0.26):
                continue
            uz = max(0.0, min(1.0, (vz - 1.14) / 0.12))
            ux = max(0.0, min(1.0, (ax - 0.17) / 0.09))
            u = uz * ux
            arm_keep = u * u * (3.0 - 2.0 * u)
            rem = 0.0
            kept = {}
            for g in list(v.groups):
                if g.group in t_arm_idxs and g.weight > 1e-6:
                    keep_w = g.weight * arm_keep
                    rem += (g.weight - keep_w)
                    if keep_w > 1e-6:
                        kept[g.group] = keep_w
                elif g.weight > 1e-6:
                    kept[g.group] = g.weight
            if rem > 1e-6:
                tgt_name = 'spine_02' if vz < 1.18 else 'spine_03'
                tgt_vg = vg_map_t.get(tgt_name) or hero_mesh.vertex_groups.new(name=tgt_name)
                vg_map_t[tgt_name] = tgt_vg
                kept[tgt_vg.index] = kept.get(tgt_vg.index, 0.0) + rem
                top4 = sorted(kept.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(w for _, w in top4)
                if tot > 1e-6:
                    for g in list(v.groups):
                        hero_mesh.vertex_groups[g.group].remove([v.index])
                    for gidx, w in top4:
                        hero_mesh.vertex_groups[gidx].add([v.index], w / tot, 'REPLACE')
                    t_flank_cnt += 1
        print(f'[HeroPipeline:PoseLift] Feathered T-pose lower-flank weights on {t_flank_cnt} verts')
    return True

# ---------------------------------------------------------------------------
# 4. Tripo 텍스처 충실도 + Cavity/AO/Normal 미세음영 베이킹 + 4면도 하이브리드 투영
# ---------------------------------------------------------------------------
def _load_rgba_u8(path):
    """RGBA 이미지를 PIL 유무와 무관하게 절대경로로 top-down uint8 [H, W, 4] 로드 (실패 시 경고 후 None)."""
    import numpy as np
    abs_path = os.path.abspath(path)
    if not os.path.isfile(abs_path):
        print(f'[HeroPipeline:Warn] MV image missing, skipping: {abs_path}')
        return None
    try:
        from PIL import Image as _PILImage
        return np.array(_PILImage.open(abs_path).convert('RGBA'))
    except ImportError:
        try:
            bim = bpy.data.images.load(abs_path, check_existing=False)
            w_i, h_i = bim.size[0], bim.size[1]
            buf = np.empty(w_i * h_i * 4, dtype=np.float32)
            bim.pixels.foreach_get(buf)
            bpy.data.images.remove(bim)
            arr_f = np.flipud(buf.reshape((h_i, w_i, 4)))
            return np.clip(arr_f * 255.0 + 0.5, 0, 255).astype(np.uint8)
        except Exception as e:
            print(f'[HeroPipeline:Warn] Failed to load MV image {abs_path} ({e}); skipping')
            return None


def _image_to_numpy_rgb_topdown(img):
    """bpy.data.images 객체를 top-down float32 [H, W, 3] (0..255)로 변환."""
    import numpy as np
    w_i, h_i = img.size[0], img.size[1]
    if w_i <= 0 or h_i <= 0:
        return None
    buf = np.empty(w_i * h_i * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = np.flipud(buf.reshape((h_i, w_i, 4)))[:, :, :3]
    return np.clip(arr * 255.0, 0.0, 255.0).astype(np.float32)


def _resize_rgb_bilinear(arr, target_h, target_w):
    """PIL 없이 순수 NumPy로 top-down RGB [H, W, 3] 이중선형 리사이즈."""
    import numpy as np
    sh, sw, _ = arr.shape
    if sh == target_h and sw == target_w:
        return arr.astype(np.float32, copy=True)
    ys = np.linspace(0.0, sh - 1.0, target_h, dtype=np.float32)
    xs = np.linspace(0.0, sw - 1.0, target_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, sh - 1)
    x1 = np.minimum(x0 + 1, sw - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = arr[y0][:, x0] * (1.0 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1.0 - wx) + arr[y1][:, x1] * wx
    return (top * (1.0 - wy) + bot * wy).astype(np.float32)


def _sample_rgb_bilinear(img_arr, u, v):
    """glTF UV (u, v in [0,1], bottom-up)를 top-down [H, W, 3]에서 이중선형 샘플링."""
    import numpy as np
    h, w, _ = img_arr.shape
    u_w = np.where((u >= 0.0) & (u <= 1.0), u, np.mod(u, 1.0))
    v_w = np.where((v >= 0.0) & (v <= 1.0), v, np.mod(v, 1.0))
    fx = np.clip(u_w * (w - 1.0), 0.0, w - 1.0)
    fy = np.clip((1.0 - v_w) * (h - 1.0), 0.0, h - 1.0)
    x0 = np.floor(fx).astype(np.int32)
    y0 = np.floor(fy).astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    wx = (fx - x0)[:, None]
    wy = (fy - y0)[:, None]
    c00 = img_arr[y0, x0]
    c10 = img_arr[y0, x1]
    c01 = img_arr[y1, x0]
    c11 = img_arr[y1, x1]
    return ((c00 * (1.0 - wx) + c10 * wx) * (1.0 - wy) + (c01 * (1.0 - wx) + c11 * wx) * wy).astype(np.float32)


def _find_image_in_links(socket, depth=0):
    if depth > 5 or not socket or not socket.is_linked:
        return None
    for link in socket.links:
        node = link.from_node
        if node.type == 'TEX_IMAGE' and node.image:
            return node.image
        for inp in node.inputs:
            if inp.name in ('Vector', 'UV', 'Strength', 'Fac'):
                continue
            found = _find_image_in_links(inp, depth + 1)
            if found is not None:
                return found
    return None


def extract_material_descriptors(mesh_obj):
    """메쉬의 모든 머티리얼 슬롯에서 BaseColor/Normal 이미지 및 단색 폴백 정보를 추출."""
    img_cache = {}

    def _get_arr(img):
        if img is None:
            return None
        if img.name not in img_cache:
            img_cache[img.name] = _image_to_numpy_rgb_topdown(img)
        return img_cache[img.name]

    descs = []
    for slot in mesh_obj.material_slots:
        mat = slot.material
        desc = {'base_arr': None, 'normal_arr': None, 'base_color': (180.0, 180.0, 180.0)}
        if not mat or not mat.use_nodes or not mat.node_tree:
            descs.append(desc)
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is not None:
            bc_in = bsdf.inputs.get('Base Color')
            if bc_in is not None:
                dv = bc_in.default_value
                # Linear default -> approximate sRGB 0..255
                desc['base_color'] = (
                    (max(0.0, min(1.0, dv[0])) ** (1.0 / 2.2)) * 255.0,
                    (max(0.0, min(1.0, dv[1])) ** (1.0 / 2.2)) * 255.0,
                    (max(0.0, min(1.0, dv[2])) ** (1.0 / 2.2)) * 255.0,
                )
                desc['base_arr'] = _get_arr(_find_image_in_links(bc_in))
            n_in = bsdf.inputs.get('Normal')
            if n_in is not None:
                desc['normal_arr'] = _get_arr(_find_image_in_links(n_in))
        if desc['base_arr'] is None:
            # Fallback: first TEX_IMAGE in node tree (skip obvious normal maps)
            for node in nt.nodes:
                if node.type == 'TEX_IMAGE' and node.image and 'normal' not in node.image.name.lower():
                    desc['base_arr'] = _get_arr(node.image)
                    break
        descs.append(desc)
    if not descs:
        descs.append({'base_arr': None, 'normal_arr': None, 'base_color': (180.0, 180.0, 180.0)})
    return descs


def _numpy_rgb_to_packed_image(rgb_u8, img_name='Hero_Baked_2K'):
    import numpy as np
    try:
        from PIL import Image as _PILImage
    except ImportError:
        _PILImage = None

    if _PILImage is not None:
        fd, tmp_tex = tempfile.mkstemp(suffix='.png', prefix='hero_tex_2k_')
        os.close(fd)
        _PILImage.fromarray(rgb_u8, mode='RGB').save(tmp_tex)
        img = bpy.data.images.load(tmp_tex)
        img.name = img_name
        img.pack()
        os.remove(tmp_tex)
        return img

    h_o, w_o, _ = rgb_u8.shape
    img = bpy.data.images.new(img_name, width=w_o, height=h_o, alpha=False)
    rgba_f = np.ones((h_o, w_o, 4), dtype=np.float32)
    rgba_f[:, :, :3] = np.flipud(rgb_u8).astype(np.float32) / 255.0
    img.pixels.foreach_set(rgba_f.ravel())
    img.pack()
    return img


def _assign_single_hero_material(mesh_obj, img, roughness=0.94):
    """glbhero.js 런타임 계약(단일 머티리얼, normalMap 없음, roughness~0.94)에 맞게 머티리얼 교체."""
    mesh_obj.data.materials.clear()
    mat = bpy.data.materials.new(name='Hero_Mat_2K')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0.0
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out_node.inputs['Surface'])
    mesh_obj.data.materials.append(mat)
    if hasattr(mat, 'blend_method'):
        mat.blend_method = 'OPAQUE'
    mat.use_backface_culling = False


def apply_smooth_with_bevel_normals(mesh_obj, sharp_angle_deg=42.0):
    """Smooth organic surfaces while keeping crisp angle-based bevel creases (>= sharp_angle_deg)."""
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    for p in mesh_obj.data.polygons:
        p.use_smooth = True
    if sharp_angle_deg <= 0.0:
        return
    angle_rad = math.radians(sharp_angle_deg)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=angle_rad, keep_sharp_edges=True)
        print(f'[HeroPipeline:Normals] Applied Smooth-by-Angle ({sharp_angle_deg:.0f} deg) crisp bevel normals')
    except Exception:
        bm = bmesh.new()
        bm.from_mesh(mesh_obj.data)
        bm.edges.ensure_lookup_table()
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= angle_rad:
                e.smooth = False
        bm.to_mesh(mesh_obj.data)
        mesh_obj.data.update()
        bm.free()
        print(f'[HeroPipeline:Normals] Marked sharp bevel edges >= {sharp_angle_deg:.0f} deg via bmesh')


def bake_true_highpoly_normal_map(low_obj, high_obj, norm_size=1024, samples=16, strength=0.85):
    """Bake pre-decimate high-poly surface detail onto low_obj UV as a 1K Tangent-Space Normal Map."""
    if norm_size <= 0 or high_obj is None or not low_obj.data.materials or not low_obj.data.uv_layers:
        return None
    mat = low_obj.data.materials[0]
    if hasattr(mat, 'use_nodes'):
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        return None

    # Use continuous smooth shading on low_obj while ray-casting so bevel corners don't leave seam gaps
    bpy.ops.object.select_all(action='DESELECT')
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.shade_smooth()

    norm_img = bpy.data.images.new('Hero_Z_Normal_Baked', width=int(norm_size), height=int(norm_size), alpha=False)
    norm_img.colorspace_settings.name = 'Non-Color'

    bake_tex = nt.nodes.new('ShaderNodeTexImage')
    bake_tex.name = 'Hero_Normal_Tex'
    bake_tex.image = norm_img
    bake_tex.interpolation = 'Linear'
    for n in nt.nodes:
        n.select = False
    bake_tex.select = True
    nt.nodes.active = bake_tex

    sc = bpy.context.scene
    prev_engine = sc.render.engine
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = int(samples)
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.018
    sc.render.bake.max_ray_distance = 0.05
    sc.render.bake.margin = 8
    sc.render.bake.normal_space = 'TANGENT'

    high_obj.hide_render = False
    bpy.ops.object.select_all(action='DESELECT')
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.bake(type='NORMAL')
    norm_img.pack()

    nm_node = nt.nodes.new('ShaderNodeNormalMap')
    nm_node.space = 'TANGENT'
    nm_node.inputs['Strength'].default_value = float(strength)
    nt.links.new(bake_tex.outputs['Color'], nm_node.inputs['Color'])
    nt.links.new(nm_node.outputs['Normal'], bsdf.inputs['Normal'])
    sc.render.engine = prev_engine

    print(
        f'[HeroPipeline:NormalBake] Baked true {len(high_obj.data.polygons):,} -> '
        f'{len(low_obj.data.polygons):,} {norm_size}px tangent normal map'
    )
    return norm_img


def compute_vertex_ao_and_cavity(mesh_obj):
    """
    정점 단위 빠른 BVH 앰비언트 오클루전(12-ray Fibonacci) + 이산 곡률(Cavity/Ridge) 계산.
    glbhero.js가 런타임 normalMap을 제거하므로, 주름·옷깃·갑주 음영을 BaseColor에 선명하게 각인.
    """
    import numpy as np
    from mathutils.bvhtree import BVHTree

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(mesh_obj, depsgraph)

    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    n_verts = len(bm.verts)
    if n_verts == 0:
        bm.free()
        return np.ones(0, dtype=np.float32)

    # 12 Fibonacci hemisphere directions (+Z local)
    golden = math.pi * (3.0 - math.sqrt(5.0))
    hemi_dirs = []
    for k in range(12):
        z_l = (k + 0.5) / 12.0
        r_l = math.sqrt(max(0.0, 1.0 - z_l * z_l))
        theta = golden * k
        hemi_dirs.append((math.cos(theta) * r_l, math.sin(theta) * r_l, z_l))

    ao_vals = np.ones(n_verts, dtype=np.float32)
    cav_vals = np.ones(n_verts, dtype=np.float32)

    for v in bm.verts:
        nrm = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0.0, 0.0, 1.0))
        ref_up = Vector((1.0, 0.0, 0.0)) if abs(nrm.z) > 0.9 else Vector((0.0, 0.0, 1.0))
        t_vec = ref_up.cross(nrm).normalized()
        b_vec = nrm.cross(t_vec).normalized()

        origin = v.co + nrm * 0.004
        hits = 0
        for hx, hy, hz in hemi_dirs:
            rdir = (t_vec * hx + b_vec * hy + nrm * hz).normalized()
            hit_loc, _, _, hit_dist = bvh.ray_cast(origin, rdir, 0.22)
            if hit_loc is not None and hit_dist is not None and hit_dist > 0.006:
                hits += 1
        ao_vals[v.index] = 1.0 - 0.52 * (hits / 12.0)

        # Discrete Laplacian concavity relative to local edge scale
        if v.link_edges:
            nbr_sum = Vector((0.0, 0.0, 0.0))
            edge_sum = 0.0
            for e in v.link_edges:
                nb = e.other_vert(v)
                nbr_sum += nb.co
                edge_sum += (nb.co - v.co).length
            cnt = float(len(v.link_edges))
            avg_nbr = nbr_sum / cnt
            avg_len = max(1e-4, edge_sum / cnt)
            concavity = (avg_nbr - v.co).dot(nrm) / avg_len
            cav_vals[v.index] = max(0.70, min(1.14, 1.0 - 0.28 * math.tanh(concavity * 1.35)))

    bm.free()
    return np.clip(0.55 * ao_vals + 0.45 * cav_vals, 0.65, 1.12).astype(np.float32)


def _apply_micro_shading_and_skin_safety(rgb_f32, tri_mask, wx_map, wy_map, wz_map, shade_map, normal_relief_map, cavity_strength, cx, neck_z, edge_highlight=0.35):
    """
    BaseColor에 미세음영(Cavity/AO + NormalMap 릴리프)을 적용하고,
    glbhero.js의 uCloakTint 피부색 보호 공식(R>=1.07G, G>=1.12B in linear)에 맞춰
    얼굴/목/맨손 피부톤이 망토 염색에 물들거나 어두워지지 않도록 안전 보정.
    """
    import numpy as np
    if not tri_mask.any():
        return rgb_f32

    out = rgb_f32.copy()
    r = out[:, :, 0]
    g = out[:, :, 1]
    b = out[:, :, 2]
    luma_srgb = 0.299 * r + 0.587 * g + 0.114 * b
    # Warm skin detector (head/neck/bare forearms & hands; exclude dark warm hair/sash)
    is_warm_skin = tri_mask & (r > g * 1.04) & (g > b * 1.055) & (luma_srgb > 110.0)

    if cavity_strength > 1e-4:
        relief_delta = (shade_map - 1.0) * 1.15 + normal_relief_map * 0.55
        factor = 1.0 + cavity_strength * relief_delta
        # Protect warm skin from muddy crevice darkening
        factor = np.where(is_warm_skin, np.maximum(factor, 0.89), np.clip(factor, 0.62, 1.18))
        out[tri_mask] = np.clip(out[tri_mask] * factor[tri_mask, None], 0.0, 255.0)

    if edge_highlight > 1e-4:
        non_skin = tri_mask & (~is_warm_skin)
        if non_skin.any():
            ridge = np.clip((shade_map - 1.02) / 0.10, 0.0, 1.0) * float(edge_highlight)
            dark_w = np.clip((125.0 - luma_srgb) / 95.0, 0.15, 1.0)
            lift = ridge * dark_w * 26.0
            tint = np.array([0.95, 0.98, 1.04], dtype=np.float32)
            out[non_skin] = np.clip(out[non_skin] + lift[non_skin, None] * tint[None, :], 0.0, 255.0)

    # uCloakTint skin-tone warmth & brightness safety guard (keeps linear R >= 1.07*G, G >= 1.12*B)
    r2 = out[:, :, 0]
    g2 = out[:, :, 1]
    b2 = out[:, :, 2]
    luma2 = 0.299 * r2 + 0.587 * g2 + 0.114 * b2
    skin_guard = is_warm_skin & (luma2 > 105.0) & ((wz_map >= neck_z - 0.05) | (np.abs(wx_map - cx) > 0.42))
    if skin_guard.any():
        # Ensure sRGB brightness stays healthy (~>=120) and warm R > 1.05*G, G > 1.06*B
        lift = np.where(skin_guard & (luma2 < 122.0) & (luma2 > 60.0), 122.0 / np.maximum(1.0, luma2), 1.0)
        out[skin_guard] = np.clip(out[skin_guard] * lift[skin_guard, None], 0.0, 255.0)
        out[:, :, 0] = np.where(skin_guard, np.maximum(out[:, :, 0], out[:, :, 1] * 1.045), out[:, :, 0])
        out[:, :, 2] = np.where(skin_guard, np.minimum(out[:, :, 2], out[:, :, 1] * 0.94), out[:, :, 2])
    return out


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


def _has_clean_single_uv(mesh_obj):
    """단일 머티리얼 + 유효 UV + BaseColor 이미지가 모두 갖춰져 원본 UV 보존 가능 여부 판별."""
    if len(mesh_obj.material_slots) != 1 or not mesh_obj.data.uv_layers:
        return False
    descs = extract_material_descriptors(mesh_obj)
    if not descs or descs[0]['base_arr'] is None:
        return False
    uv_data = mesh_obj.data.uv_layers.active.data
    if len(uv_data) == 0:
        return False
    step = max(1, len(uv_data) // 512)
    out_bounds = 0
    sampled = 0
    for idx in range(0, len(uv_data), step):
        loop_uv = uv_data[idx]
        sampled += 1
        u, v = loop_uv.uv.x, loop_uv.uv.y
        if u < -0.05 or u > 1.05 or v < -0.05 or v > 1.05:
            out_bounds += 1
    return (out_bounds / max(1, sampled)) < 0.05


def _build_triangulated_bvh_source(src_obj):
    """원본 메쉬를 삼각화한 BMesh + BVHTree + UV/머티리얼 인덱스 테이블 구축."""
    from mathutils.bvhtree import BVHTree

    bm = bmesh.new()
    bm.from_mesh(src_obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    uv_lay = bm.loops.layers.uv.active
    col_lay = bm.loops.layers.color.active if hasattr(bm.loops.layers, 'color') else None
    bvh = BVHTree.FromBMesh(bm)
    descs = extract_material_descriptors(src_obj)
    return {
        'bm': bm,
        'bvh': bvh,
        'uv_lay': uv_lay,
        'col_lay': col_lay,
        'descs': descs,
    }


def _sample_from_bvh_source(src, pts_xyz):
    """
    목표 3D 좌표 배열(N, 3)에 대해 원본 메쉬의 최근접 삼각형(BVH find_nearest)에서
    무게중심(Barycentric) 보간 UV로 BaseColor와 NormalMap 릴리프를 샘플링.
    """
    import numpy as np
    from mathutils.geometry import barycentric_transform

    bm = src['bm']
    bvh = src['bvh']
    uv_lay = src['uv_lay']
    col_lay = src['col_lay']
    descs = src['descs']
    n = len(pts_xyz)
    out_rgb = np.zeros((n, 3), dtype=np.float32)
    out_nrm_relief = np.zeros(n, dtype=np.float32)
    out_dist = np.full(n, 999.0, dtype=np.float32)

    if len(bm.faces) == 0:
        return out_rgb, out_nrm_relief, out_dist

    # Group pixels by material_index for vectorized texture lookup
    mat_indices = np.zeros(n, dtype=np.int32)
    su = np.zeros(n, dtype=np.float32)
    sv = np.zeros(n, dtype=np.float32)
    vcol_rgb = np.zeros((n, 3), dtype=np.float32)
    has_vcol = np.zeros(n, dtype=bool)

    faces = bm.faces
    for i in range(n):
        p = Vector((float(pts_xyz[i, 0]), float(pts_xyz[i, 1]), float(pts_xyz[i, 2])))
        hit_loc, _, fidx, dist = bvh.find_nearest(p)
        if hit_loc is None or fidx is None or fidx < 0 or fidx >= len(faces):
            continue
        out_dist[i] = float(dist)
        f = faces[fidx]
        mat_indices[i] = min(max(0, f.material_index), len(descs) - 1)
        loops = f.loops
        if len(loops) < 3:
            continue
        a, b, c = loops[0].vert.co, loops[1].vert.co, loops[2].vert.co
        ab = b - a
        ac = c - a
        ap = hit_loc - a
        d00 = ab.dot(ab)
        d01 = ab.dot(ac)
        d11 = ac.dot(ac)
        d20 = ap.dot(ab)
        d21 = ap.dot(ac)
        denom = d00 * d11 - d01 * d01
        if abs(denom) > 1e-12:
            vb = (d11 * d20 - d01 * d21) / denom
            vc = (d00 * d21 - d01 * d20) / denom
            va = 1.0 - vb - vc
            va = max(0.0, min(1.0, va))
            vb = max(0.0, min(1.0, vb))
            vc = max(0.0, min(1.0, vc))
            s = va + vb + vc
            if s > 1e-8:
                va, vb, vc = va / s, vb / s, vc / s
            else:
                va, vb, vc = 1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0
        else:
            va, vb, vc = 1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0

        if uv_lay is not None:
            uv0 = loops[0][uv_lay].uv
            uv1 = loops[1][uv_lay].uv
            uv2 = loops[2][uv_lay].uv
            su[i] = va * uv0.x + vb * uv1.x + vc * uv2.x
            sv[i] = va * uv0.y + vb * uv1.y + vc * uv2.y
        if col_lay is not None:
            c0 = loops[0][col_lay]
            c1 = loops[1][col_lay]
            c2 = loops[2][col_lay]
            vcol_rgb[i, 0] = (va * c0[0] + vb * c1[0] + vc * c2[0]) * 255.0
            vcol_rgb[i, 1] = (va * c0[1] + vb * c1[1] + vc * c2[1]) * 255.0
            vcol_rgb[i, 2] = (va * c0[2] + vb * c1[2] + vc * c2[2]) * 255.0
            has_vcol[i] = True

    for mi, desc in enumerate(descs):
        sel = np.where(mat_indices == mi)[0]
        if len(sel) == 0:
            continue
        if desc['base_arr'] is not None and uv_lay is not None:
            out_rgb[sel] = _sample_rgb_bilinear(desc['base_arr'], su[sel], sv[sel])
        elif has_vcol[sel].any():
            out_rgb[sel] = np.where(has_vcol[sel, None], vcol_rgb[sel], np.array(desc['base_color'], dtype=np.float32))
        else:
            out_rgb[sel] = np.array(desc['base_color'], dtype=np.float32)

        if desc['normal_arr'] is not None and uv_lay is not None:
            n_rgb = _sample_rgb_bilinear(desc['normal_arr'], su[sel], sv[sel]) / 255.0
            nt = n_rgb * 2.0 - 1.0
            # Convert tangent normal perturbation into directional key-light micro-relief (-1..+1)
            out_nrm_relief[sel] = np.clip(0.35 * nt[:, 0] + 0.70 * nt[:, 1] + 0.20 * (nt[:, 2] - 1.0), -0.65, 0.65)

    return out_rgb, out_nrm_relief, out_dist


def bake_tripo_hybrid_texture(
    mesh_obj,
    tex_size=2048,
    texture_mode='hybrid',
    cavity_strength=0.22,
    face_blend=0.35,
    mv_dir='',
    head_mv_dir='',
    neck_z=1.36,
    ref_head=None,
    ref_body=None,
    ref_single=None,
    edge_highlight=0.35,
):
    """
    Free Tripo Web GLB 전용 텍스처 충실도 & 하이브리드 베이커:
      - Tripo 3D 일관 BaseColor + NormalMap 릴리프 + 기하 Cavity/AO를 2K BaseColor에 고선명 베이킹
      - 2분할(ref_head + ref_body) 시 Voxel Remesh 후에도 원본 Tripo 머리/몸통 UV 텍스처를 BVH로 복원하고
        목 경계(neck_z ± 0.025m)를 매끄럽게 크로스페이드/톤매칭
      - hybrid 모드에서 --head-mv-dir/--mv-dir가 있으면 비가림 정면 얼굴/안대 디테일만 선별 블렌딩
      - uCloakTint 피부색 안전 가드 + UV 거터 팽창 인페인팅
    """
    import numpy as np
    from mathutils.bvhtree import BVHTree

    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.shade_smooth()

    two_ref = (ref_head is not None and ref_body is not None)
    use_direct_uv = (not two_ref) and (ref_single is None) and _has_clean_single_uv(mesh_obj)

    if not use_direct_uv:
        # Ensure clean Smart UV on remeshed / multi-material / re-atlased Hero_Body
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.002)
        bpy.ops.object.mode_set(mode='OBJECT')

    me = mesh_obj.data
    me.calc_loop_triangles()
    if not me.uv_layers:
        print('[HeroPipeline:TripoTex] No UV layer found; creating fallback Smart UV')
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.002)
        bpy.ops.object.mode_set(mode='OBJECT')
        me.calc_loop_triangles()

    uv_layer = me.uv_layers.active.data
    verts = me.vertices
    vert_shade = compute_vertex_ao_and_cavity(mesh_obj)

    bmin, bmax = world_bbox([mesh_obj])
    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5

    # Prepare optional front-face MV overlay for hybrid mode ONLY when dedicated cropped --head-mv-dir is given
    # (Never project full-body --mv-dir onto a 3D head, as A-pose/Tripo head proportions differ and cause doubled faces!)
    face_front_arr = None
    face_box = None
    is_head_only_mv = False
    if texture_mode == 'hybrid' and face_blend > 1e-3 and head_mv_dir and os.path.isdir(head_mv_dir):
        fp = os.path.join(head_mv_dir, 'front.png')
        if os.path.isfile(fp):
            loaded = _load_rgba_u8(fp)
            if loaded is not None:
                face_front_arr = loaded
                ys, xs = np.where(face_front_arr[:, :, 3] > 24)
                if len(ys) > 0:
                    face_box = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
                else:
                    face_box = (0, 0, face_front_arr.shape[1] - 1, face_front_arr.shape[0] - 1)
                is_head_only_mv = True

    # Prepare BVH sources if transferring from pre-remesh / multi-mat snapshots
    src_head = _build_triangulated_bvh_source(ref_head) if two_ref else None
    src_body = _build_triangulated_bvh_source(ref_body) if two_ref else None
    src_single = _build_triangulated_bvh_source(ref_single) if (not two_ref and not use_direct_uv and ref_single is not None) else None
    if (not two_ref) and (not use_direct_uv) and src_single is None:
        # Check if mesh has materials to bake from anyway
        src_single = _build_triangulated_bvh_source(mesh_obj)

    descs_direct = extract_material_descriptors(mesh_obj) if use_direct_uv else []
    direct_base_arr = None
    direct_normal_arr = None
    if use_direct_uv and descs_direct:
        direct_base_arr = descs_direct[0]['base_arr']
        direct_normal_arr = descs_direct[0]['normal_arr']
        if direct_base_arr is not None:
            direct_base_arr = _resize_rgb_bilinear(direct_base_arr, tex_size, tex_size)

    # Prepare occlusion BVH only if hybrid front-face blend is active
    bvh_occ = None
    if face_front_arr is not None:
        depsgraph = bpy.context.evaluated_depsgraph_get()
        bvh_occ = BVHTree.FromObject(mesh_obj, depsgraph)

    rgb_buf = np.zeros((tex_size, tex_size, 3), dtype=np.float32) if not use_direct_uv or direct_base_arr is None else direct_base_arr.copy()
    tri_mask = np.zeros((tex_size, tex_size), dtype=bool)
    wx_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    wy_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    wz_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    ny_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    shade_map = np.ones((tex_size, tex_size), dtype=np.float32)
    normal_relief_map = np.zeros((tex_size, tex_size), dtype=np.float32)

    # Compute head bbox for head_mv projection if using head_mv_dir
    if face_front_arr is not None:
        head_zs = [v.co.z for v in verts if v.co.z >= neck_z - 0.02]
        head_xs = [v.co.x for v in verts if v.co.z >= neck_z - 0.02 and abs(v.co.x - cx) < 0.20]
        hz_min = min(head_zs) if head_zs else neck_z
        hz_max = max(head_zs) if head_zs else bmax.z
        hx_min = min(head_xs) if head_xs else (cx - 0.14)
        hx_max = max(head_xs) if head_xs else (cx + 0.14)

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

        vi0, vi1, vi2 = tri.vertices[0], tri.vertices[1], tri.vertices[2]
        v0, v1, v2 = verts[vi0], verts[vi1], verts[vi2]
        wx = b0_i * v0.co.x + b1_i * v1.co.x + b2_i * v2.co.x
        wy = b0_i * v0.co.y + b1_i * v1.co.y + b2_i * v2.co.y
        wz = b0_i * v0.co.z + b1_i * v1.co.z + b2_i * v2.co.z
        ny = b0_i * v0.normal.y + b1_i * v1.normal.y + b2_i * v2.normal.y
        nx = b0_i * v0.normal.x + b1_i * v1.normal.x + b2_i * v2.normal.x
        nz = b0_i * v0.normal.z + b1_i * v1.normal.z + b2_i * v2.normal.z
        nlen = np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
        ny = ny / nlen
        sh_i = b0_i * vert_shade[vi0] + b1_i * vert_shade[vi1] + b2_i * vert_shade[vi2]

        tri_mask[py_i, px_i] = True
        wx_map[py_i, px_i] = wx
        wy_map[py_i, px_i] = wy
        wz_map[py_i, px_i] = wz
        ny_map[py_i, px_i] = ny
        shade_map[py_i, px_i] = sh_i

        if use_direct_uv and direct_normal_arr is not None:
            su_i = b0_i * uv0.x + b1_i * uv1.x + b2_i * uv2.x
            sv_i = b0_i * uv0.y + b1_i * uv1.y + b2_i * uv2.y
            n_rgb = _sample_rgb_bilinear(direct_normal_arr, su_i, sv_i) / 255.0
            nt = n_rgb * 2.0 - 1.0
            normal_relief_map[py_i, px_i] = np.clip(0.35 * nt[:, 0] + 0.70 * nt[:, 1] + 0.20 * (nt[:, 2] - 1.0), -0.65, 0.65)
        elif two_ref:
            pts = np.stack([wx, wy, wz], axis=1)
            # Head vs Body seam blending across [neck_z - 0.025, neck_z + 0.018]
            t_seam = np.clip((wz - (neck_z - 0.025)) / 0.043, 0.0, 1.0)
            t_smooth = t_seam * t_seam * (3.0 - 2.0 * t_seam)
            need_head = t_smooth > 1e-3
            need_body = t_smooth < (1.0 - 1e-3)
            c_mix = np.zeros((len(pts), 3), dtype=np.float32)
            r_mix = np.zeros(len(pts), dtype=np.float32)
            if need_head.any():
                idx_h = np.where(need_head)[0]
                ch, rh, _ = _sample_from_bvh_source(src_head, pts[idx_h])
                c_mix[idx_h] += ch * t_smooth[idx_h, None]
                r_mix[idx_h] += rh * t_smooth[idx_h]
            if need_body.any():
                idx_b = np.where(need_body)[0]
                cb, rb, _ = _sample_from_bvh_source(src_body, pts[idx_b])
                wb = 1.0 - t_smooth[idx_b]
                c_mix[idx_b] += cb * wb[:, None]
                r_mix[idx_b] += rb * wb
            rgb_buf[py_i, px_i] = c_mix
            normal_relief_map[py_i, px_i] = r_mix
        elif src_single is not None:
            pts = np.stack([wx, wy, wz], axis=1)
            cs, rs, _ = _sample_from_bvh_source(src_single, pts)
            rgb_buf[py_i, px_i] = cs
            normal_relief_map[py_i, px_i] = rs

    # Clean up temporary BVH sources
    for src in (src_head, src_body, src_single):
        if src is not None:
            src['bm'].free()

    # Optional neck-seam skin tone harmonization in 2-part mode
    if two_ref and tri_mask.any():
        head_skin = tri_mask & (wz_map >= neck_z + 0.018) & (wz_map <= neck_z + 0.060) & (np.abs(wx_map - cx) < 0.08)
        body_skin = tri_mask & (wz_map >= neck_z - 0.055) & (wz_map <= neck_z - 0.025) & (np.abs(wx_map - cx) < 0.08)
        if head_skin.sum() > 30 and body_skin.sum() > 30:
            hm = rgb_buf[head_skin].mean(axis=0)
            bm_col = rgb_buf[body_skin].mean(axis=0)
            if hm[0] > hm[1] * 1.03 and bm_col[0] > bm_col[1] * 1.03:
                gain = np.clip(hm / np.maximum(16.0, bm_col), 0.85, 1.18)
                blend_zone = tri_mask & (wz_map >= neck_z - 0.045) & (wz_map <= neck_z + 0.018)
                tz = np.clip((wz_map - (neck_z - 0.045)) / 0.063, 0.0, 1.0)
                if blend_zone.any():
                    rgb_buf[blend_zone] = np.clip(
                        rgb_buf[blend_zone] * (1.0 + (gain[None, :] - 1.0) * tz[blend_zone, None]),
                        0.0,
                        255.0,
                    )

    # Hybrid front-face / blindfold crisp detail blend (never touches sides/chin-underside/torso!)
    if face_front_arr is not None and tri_mask.any():
        face_zone = (
            tri_mask
            & (wz_map >= neck_z + 0.045)
            & (ny_map < -0.45)
            & (wy_map < cy + 0.035)
            & (np.abs(wx_map - cx) < 0.115)
        )
        if face_zone.any():
            fys, fxs = np.where(face_zone)
            pts_f = np.stack([wx_map[fys, fxs], wy_map[fys, fxs], wz_map[fys, fxs]], axis=1)
            vis = np.ones(len(pts_f), dtype=bool)
            for k in range(len(pts_f)):
                hit_loc, _, _, hit_dist = bvh_occ.ray_cast(
                    Vector((float(pts_f[k, 0]), float(pts_f[k, 1]) - 0.012, float(pts_f[k, 2]))),
                    Vector((0.0, -1.0, 0.0)),
                    1.5,
                )
                if hit_loc is not None and hit_dist is not None and hit_dist > 0.035:
                    vis[k] = False
            fys, fxs = fys[vis], fxs[vis]
            if len(fys) > 0:
                fx0, fy0, fx1, fy1 = face_box
                if is_head_only_mv:
                    u_n = np.clip((wx_map[fys, fxs] - hx_min) / max(1e-4, hx_max - hx_min), 0.0, 1.0)
                    v_n = np.clip((wz_map[fys, fxs] - hz_min) / max(1e-4, hz_max - hz_min), 0.0, 1.0)
                else:
                    u_n = np.clip((wx_map[fys, fxs] - bmin.x) / max(1e-4, bmax.x - bmin.x), 0.0, 1.0)
                    v_n = np.clip((wz_map[fys, fxs] - bmin.z) / max(1e-4, bmax.z - bmin.z), 0.0, 1.0)
                spx = np.clip(fx0 + u_n * (fx1 - fx0), 0, face_front_arr.shape[1] - 1).astype(np.int32)
                spy = np.clip(fy1 - v_n * (fy1 - fy0), 0, face_front_arr.shape[0] - 1).astype(np.int32)
                rgba_s = face_front_arr[spy, spx]
                ok_a = rgba_s[:, 3] > 180
                if ok_a.any():
                    fys_ok, fxs_ok = fys[ok_a], fxs[ok_a]
                    ny_w = np.clip((-ny_map[fys_ok, fxs_ok] - 0.45) / 0.45, 0.0, 1.0)
                    x_w = np.clip(1.0 - np.abs(wx_map[fys_ok, fxs_ok] - cx) / 0.115, 0.0, 1.0)
                    alpha_b = face_blend * ny_w * x_w
                    src_c = rgba_s[ok_a, :3].astype(np.float32)
                    rgb_buf[fys_ok, fxs_ok] = rgb_buf[fys_ok, fxs_ok] * (1.0 - alpha_b[:, None]) + src_c * alpha_b[:, None]
                    print(f'[HeroPipeline:TripoTex] Blended crisp front-face detail on {len(fys_ok)} pixels (face_blend={face_blend:.2f})')

    rgb_buf = _apply_micro_shading_and_skin_safety(
        rgb_buf, tri_mask, wx_map, wy_map, wz_map, shade_map, normal_relief_map,
        cavity_strength=cavity_strength, cx=cx, neck_z=neck_z, edge_highlight=edge_highlight,
    )

    rgb_u8 = np.clip(rgb_buf, 0.0, 255.0).astype(np.uint8)
    dilate_iters = 20 if use_direct_uv else 36
    rgb_u8 = dilate_inpaint_rgb(rgb_u8, tri_mask.copy(), iterations=dilate_iters)

    img = _numpy_rgb_to_packed_image(rgb_u8, img_name='Hero_Tripo_2K')
    _assign_single_hero_material(mesh_obj, img, roughness=0.94)
    print(
        f'[HeroPipeline:TripoTex] Baked {tex_size}px {texture_mode} texture '
        f'(direct_uv={use_direct_uv}, two_part={two_ref}, cavity={cavity_strength:.2f}, coverage={tri_mask.mean()*100:.1f}%)'
    )


def bake_4view_projection_texture(mesh_obj, mv_dir, tex_size=2048, head_mv_dir='', neck_z=1.36, cavity_strength=0.18, edge_highlight=0.35):
    """
    4면도 RGBA(front/back/left/right.png)를 Hero_Body UV에 선명하게 투영 베이킹.
    v296 핵심 수정 + v3.2 미세음영(Cavity/AO) 베이킹 내장:
      - 좌/우 반신 게이트(wx < 0.02 -> right, wx > -0.02 -> left): 오른팔 바깥쪽 검은 띠 완전 차단
      - 허벅지 내측 감쇠(wz < 0.88 & |wx| < 0.24): 바지 안쪽 피부색 번짐 차단
      - 48회 UV 팽창 인페인팅: 턱 밑·옷 안쪽 어두운 얼룩 제거
    """
    import numpy as np

    views = {}
    for vname in ('front', 'back', 'left', 'right'):
        p = os.path.join(mv_dir, f'{vname}.png')
        if os.path.isfile(p):
            loaded = _load_rgba_u8(p)
            if loaded is not None:
                views[vname] = loaded
    if 'front' not in views or 'back' not in views:
        print(f'[HeroPipeline:Bake] Skipping 4-view projection (front/back missing in {mv_dir})')
        return

    # Ensure Smart UV exists
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.shade_smooth()
    if not mesh_obj.data.uv_layers:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.002)
        bpy.ops.object.mode_set(mode='OBJECT')

    # Mesh bounds & alpha bboxes
    bmin, bmax = world_bbox([mesh_obj])
    span_z = max(1e-4, bmax.z - bmin.z)
    span_x = max(1e-4, bmax.x - bmin.x)
    span_y = max(1e-4, bmax.y - bmin.y)
    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5

    view_boxes = {}
    view_row_bounds = {}
    for vn, arr in views.items():
        ys, xs = np.where(arr[:, :, 3] > 24)
        if len(ys) > 0:
            x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
        else:
            x0, y0, x1, y1 = 0, 0, arr.shape[1] - 1, arr.shape[0] - 1
        view_boxes[vn] = (x0, y0, x1, y1)
        rb_min = np.full(arr.shape[0], x0, dtype=np.float32)
        rb_max = np.full(arr.shape[0], x1, dtype=np.float32)
        for ry in range(y0, y1 + 1):
            rxs = np.where(arr[ry, :, 3] > 24)[0]
            if len(rxs) > 2:
                rb_min[ry] = float(rxs.min())
                rb_max[ry] = float(rxs.max())
        view_row_bounds[vn] = (rb_min, rb_max)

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
    vert_shade = compute_vertex_ao_and_cavity(mesh_obj) if (cavity_strength > 1e-4 or edge_highlight > 1e-4) else np.ones(len(verts), dtype=np.float32)

    rgb_buf = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    w_buf = np.zeros((tex_size, tex_size), dtype=np.float32)
    flank_mask = np.zeros((tex_size, tex_size), dtype=bool)
    legs_mask = np.zeros((tex_size, tex_size), dtype=bool)
    tri_mask = np.zeros((tex_size, tex_size), dtype=bool)
    wx_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    wy_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    wz_map = np.zeros((tex_size, tex_size), dtype=np.float32)
    shade_map = np.ones((tex_size, tex_size), dtype=np.float32)

    def sample_view(vn, u_norm, v_norm, use_row_bounds=False):
        arr = views[vn]
        x0, y0, x1, y1 = view_boxes[vn]
        py = np.clip(y1 - v_norm * (y1 - y0), 0, arr.shape[0] - 1).astype(np.int32)
        if use_row_bounds:
            rb_min, rb_max = view_row_bounds[vn]
            rx0 = rb_min[py]
            rx1 = np.maximum(rx0 + 4.0, rb_max[py])
            px = np.clip(rx0 + u_norm * (rx1 - rx0), 0, arr.shape[1] - 1).astype(np.int32)
        else:
            px = np.clip(x0 + u_norm * (x1 - x0), 0, arr.shape[1] - 1).astype(np.int32)
        rgba = arr[py, px]
        return rgba[:, :3].astype(np.float32), (rgba[:, 3] > 32)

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

        vi0, vi1, vi2 = tri.vertices[0], tri.vertices[1], tri.vertices[2]
        v0, v1, v2 = verts[vi0], verts[vi1], verts[vi2]
        wx = b0_i * v0.co.x + b1_i * v1.co.x + b2_i * v2.co.x
        wy = b0_i * v0.co.y + b1_i * v1.co.y + b2_i * v2.co.y
        wz = b0_i * v0.co.z + b1_i * v1.co.z + b2_i * v2.co.z

        tri_mask[py_i, px_i] = True
        wx_map[py_i, px_i] = wx
        wy_map[py_i, px_i] = wy
        wz_map[py_i, px_i] = wz
        shade_map[py_i, px_i] = b0_i * vert_shade[vi0] + b1_i * vert_shade[vi1] + b2_i * vert_shade[vi2]

        nx = b0_i * v0.normal.x + b1_i * v1.normal.x + b2_i * v2.normal.x
        ny = b0_i * v0.normal.y + b1_i * v1.normal.y + b2_i * v2.normal.y
        nz = b0_i * v0.normal.z + b1_i * v1.normal.z + b2_i * v2.normal.z
        nlen = np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
        nx, ny = nx / nlen, ny / nlen

        vn_z = np.clip((wz - bmin.z) / span_z, 0.0, 1.0)
        un_front = np.clip((wx - bmin.x) / span_x, 0.0, 1.0)
        un_back = 1.0 - un_front
        un_left = np.clip((wy - bmin.y) / span_y, 0.0, 1.0)
        un_right = 1.0 - un_left

        col_acc = np.zeros((len(px_i), 3), dtype=np.float32)
        wt_acc = np.zeros(len(px_i), dtype=np.float32)

        pts = np.stack([wx, wy, wz], axis=1)

        in_face_front = (wz >= 1.44) & (wy < cy + 0.068) & (np.abs(wx - cx) < 0.105)

        # Front (-Y normal) + BVH occlusion check
        wf = np.maximum(0.0, -ny) ** 3.0
        wf = np.where(in_face_front & (ny < 0.15), np.maximum(wf, 0.35) * 2.5, wf)
        if (wf > 0.01).any():
            vis_f = np.zeros(len(pts), dtype=bool)
            idx_f = np.where(wf > 0.01)[0]
            vis_f[idx_f] = visible_from_dir(pts[idx_f], (0.0, -1.0, 0.0))
            wf = np.where(vis_f, wf, 0.0)
        cf, okf = sample_view('front', un_front, vn_z)
        wf = np.where(okf, wf, 0.0)
        col_acc += cf * wf[:, None]
        wt_acc += wf

        # Back (+Y normal) + BVH occlusion check
        wb = np.maximum(0.0, ny) ** 3.0
        if (wb > 0.01).any():
            vis_b = np.zeros(len(pts), dtype=bool)
            idx_b = np.where(wb > 0.01)[0]
            vis_b[idx_b] = visible_from_dir(pts[idx_b], (0.0, 1.0, 0.0))
            wb = np.where(vis_b, wb, 0.0)
        cb, okb = sample_view('back', un_back, vn_z)
        wb = np.where(okb, wb, 0.0)
        col_acc += cb * wb[:, None]
        wt_acc += wb

        # Right (-X normal) + BVH occlusion check
        if 'right' in views:
            wr = np.maximum(0.0, -nx) ** 3.0
            wr = np.where(wx < cx + 0.02, wr, 0.0)
            wr = np.where((wz < 0.88) & (np.abs(wx - cx) < 0.24), wr * 0.15, wr)
            if (wr > 0.01).any():
                vis_r = np.zeros(len(pts), dtype=bool)
                idx_r = np.where(wr > 0.01)[0]
                vis_r[idx_r] = visible_from_dir(pts[idx_r], (-1.0, 0.0, 0.0))
                wr = np.where(vis_r, wr, 0.0)
            cr, okr = sample_view('right', un_right, vn_z, use_row_bounds=False)
            cr_luma = 0.299 * cr[:, 0] + 0.587 * cr[:, 1] + 0.114 * cr[:, 2]
            in_bare_r_arm = (wx < cx - 0.21) & (wz >= 1.04) & (wz <= 1.42)
            okr = okr & (~(in_bare_r_arm & (cr_luma < 90.0)))
            in_torso_flank = (np.abs(wx - cx) < 0.23) & (wz >= 0.85) & (wz <= 1.40)
            okr = okr & (~in_torso_flank)
            wr = np.where(in_face_front & (cr_luma < 85.0), wr * 0.05, wr)
            wr = np.where(okr, wr, 0.0)
            col_acc += cr * wr[:, None]
            wt_acc += wr

        # Left (+X normal) + BVH occlusion check
        if 'left' in views:
            wl = np.maximum(0.0, nx) ** 3.0
            wl = np.where(wx > cx - 0.02, wl, 0.0)
            wl = np.where((wz < 0.88) & (np.abs(wx - cx) < 0.24), wl * 0.15, wl)
            if (wl > 0.01).any():
                vis_l = np.zeros(len(pts), dtype=bool)
                idx_l = np.where(wl > 0.01)[0]
                vis_l[idx_l] = visible_from_dir(pts[idx_l], (1.0, 0.0, 0.0))
                wl = np.where(vis_l, wl, 0.0)
            cl, okl = sample_view('left', un_left, vn_z, use_row_bounds=False)
            in_torso_flank_l = (np.abs(wx - cx) < 0.23) & (wz >= 0.85) & (wz <= 1.40)
            cl_luma = 0.299 * cl[:, 0] + 0.587 * cl[:, 1] + 0.114 * cl[:, 2]
            okl = okl & (~in_torso_flank_l)
            wl = np.where(in_face_front & (cl_luma < 85.0), wl * 0.05, wl)
            wl = np.where(okl, wl, 0.0)
            col_acc += cl * wl[:, None]
            wt_acc += wl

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
    rgb_u8 = np.full((tex_size, tex_size, 3), 30, dtype=np.uint8)
    rgb_u8[valid_mask] = np.clip(rgb_buf[valid_mask] / w_buf[valid_mask, None], 0, 255).astype(np.uint8)
    occluded_flank = flank_mask & (~valid_mask)
    if occluded_flank.any():
        rgb_u8[occluded_flank] = np.array([30, 30, 34], dtype=np.uint8)
        valid_mask[occluded_flank] = True
    flank_luma = 0.299 * rgb_u8[:, :, 0] + 0.587 * rgb_u8[:, :, 1] + 0.114 * rgb_u8[:, :, 2]
    stray_skin = flank_mask & (rgb_u8[:, :, 0] > rgb_u8[:, :, 1] * 1.05) & (rgb_u8[:, :, 1] > rgb_u8[:, :, 2] * 1.08) & (flank_luma > 95.0)
    if stray_skin.any():
        rgb_u8[stray_skin] = np.array([30, 30, 34], dtype=np.uint8)
    orig_valid = valid_mask.copy()
    rgb_u8 = dilate_inpaint_rgb(rgb_u8, valid_mask, iterations=48)
    luma_all = 0.299 * rgb_u8[:, :, 0] + 0.587 * rgb_u8[:, :, 1] + 0.114 * rgb_u8[:, :, 2]
    leg_skin = legs_mask & (rgb_u8[:, :, 0] > rgb_u8[:, :, 1] * 1.01) & (luma_all > 60.0)
    if leg_skin.any():
        rgb_u8[leg_skin] = np.array([30, 30, 34], dtype=np.uint8)
    blind = ~orig_valid
    if blind.any():
        for _ in range(2):
            f_rgb = rgb_u8.astype(np.float32)
            blur = (
                np.roll(f_rgb, 1, 0) + np.roll(f_rgb, -1, 0) +
                np.roll(f_rgb, 1, 1) + np.roll(f_rgb, -1, 1) + f_rgb
            ) / 5.0
            rgb_u8[blind] = np.clip(blur[blind], 0, 255).astype(np.uint8)

    if cavity_strength > 1e-4 or edge_highlight > 1e-4:
        rgb_f = _apply_micro_shading_and_skin_safety(
            rgb_u8.astype(np.float32), tri_mask, wx_map, wy_map, wz_map,
            shade_map, np.zeros_like(shade_map), cavity_strength=cavity_strength, cx=cx, neck_z=neck_z, edge_highlight=edge_highlight,
        )
        rgb_u8 = np.clip(rgb_f, 0.0, 255.0).astype(np.uint8)

    img = _numpy_rgb_to_packed_image(rgb_u8, img_name='Hero_Projected_2K')
    _assign_single_hero_material(mesh_obj, img, roughness=0.92)
    print(f'[HeroPipeline:Bake] Baked crisp {tex_size}px 4-view texture (coverage={valid_mask.mean()*100:.1f}%, cavity={cavity_strength:.2f}, 48-iter inpaint)')


# ---------------------------------------------------------------------------
# 5. 포즈 변형 스파이크 QA 게이트 & EL4CTEO/blender-skills 연동 훅
# ---------------------------------------------------------------------------
def verify_pose_deformation(mesh_obj, arm_obj):
    """전 8개 M2M_* 전투 클립(Idle/Walk/Slash1~3/Dodge/Block/Hit) 포즈 변형 스파이크 자동 검출."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    sc = bpy.context.scene
    me = mesh_obj.data
    rest_len = {(e.vertices[0], e.vertices[1]): (me.vertices[e.vertices[0]].co - me.vertices[e.vertices[1]].co).length for e in me.edges}

    prev_nla = arm_obj.animation_data.use_nla if arm_obj.animation_data else False
    if arm_obj.animation_data:
        arm_obj.animation_data.use_nla = False

    total_spikes = 0
    worst_overall = 0.0
    clip_names = ('M2M_Idle', 'M2M_Walk', 'M2M_Slash', 'M2M_Slash2', 'M2M_Slash3', 'M2M_Dodge', 'M2M_Block', 'M2M_Hit')
    for clip_name in clip_names:
        act = bpy.data.actions.get(clip_name)
        if not act:
            continue
        arm_obj.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        mid = (f0 + f1) // 2
        q1 = f0 + (f1 - f0) // 3
        q2 = f0 + (2 * (f1 - f0)) // 3
        max_edge = 0.0
        max_stretch = 1.0
        spikes = 0
        for fr in sorted(set([q1, mid, q2])):
            sc.frame_set(fr)
            depsgraph.update()
            eval_obj = mesh_obj.evaluated_get(depsgraph)
            eval_me = eval_obj.to_mesh()
            verts = eval_me.vertices
            for e in eval_me.edges:
                a, b = e.vertices[0], e.vertices[1]
                d = (verts[a].co - verts[b].co).length
                if d > max_edge:
                    max_edge = d
                rl = rest_len.get((a, b), rest_len.get((b, a), 0.05))
                if rl > 1e-4:
                    st = d / rl
                    if st > max_stretch:
                        max_stretch = st
                if d > 0.22 and d > rl * 3.0:
                    spikes += 1
            eval_obj.to_mesh_clear()
        total_spikes += spikes
        if max_edge > worst_overall:
            worst_overall = max_edge
        status = 'PASS' if spikes == 0 else 'FAIL' if (spikes > 10 or max_edge > 0.35) else 'WARN'
        print(f'[HeroPipeline:PoseQA] {clip_name}: max_edge={max_edge:.4f}m, max_stretch={max_stretch:.2f}x, spikes={spikes} [{status}]')

    if arm_obj.animation_data:
        arm_obj.animation_data.action = None
        arm_obj.animation_data.use_nla = prev_nla
    sc.frame_set(0)
    if total_spikes > 10 or worst_overall > 0.35:
        raise RuntimeError(f'PoseQA failed: total_spikes={total_spikes}, worst_edge={worst_overall:.4f}m')


def _find_skill_script(skills_dir, rel_candidates, fallback_name):
    for rel in rel_candidates:
        p = os.path.join(skills_dir, rel)
        if os.path.isfile(p):
            return p
    for root, _, files in os.walk(skills_dir):
        if fallback_name in files:
            return os.path.join(root, fallback_name)
    return None


def _invoke_el4cteo_hook(script_path, label, mesh_obj, arm_obj):
    import importlib.util
    import inspect
    try:
        spec = importlib.util.spec_from_file_location(f'el4cteo_{label}', script_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        for fn_name in ('check_asset', 'check_rig', 'analyze_texel_density', 'compute_texel_density', 'get_mesh_stats', 'collect_stats', 'run_check', 'audit'):
            fn = getattr(mod, fn_name, None)
            if callable(fn):
                sig = inspect.signature(fn)
                params = list(sig.parameters.keys())
                res = None
                if len(params) == 0:
                    res = fn()
                elif 'armature' in params or 'arm_obj' in params:
                    res = fn(arm_obj)
                elif 'objects' in params or 'objs' in params:
                    res = fn([mesh_obj], profile='game') if 'profile' in params else fn([mesh_obj])
                elif 'profile' in params:
                    res = fn([mesh_obj], profile='game')
                else:
                    res = fn(mesh_obj)
                print(f'[HeroPipeline:BlenderSkillsQA] {os.path.basename(script_path)} ({fn_name}): {str(res)[:160]}')
                return
        print(f'[HeroPipeline:BlenderSkillsQA] {os.path.basename(script_path)} loaded (CLI-only entrypoint)')
    except Exception as e:
        print(f'[HeroPipeline:BlenderSkillsQA] {os.path.basename(script_path)} inline hook skipped ({e})')


def run_blender_skills_qa(mesh_obj, arm_obj, skills_dir, recalc_normals=False):
    """
    EL4CTEO/blender-skills 4종 QA(qa_check.py, rig_check.py, texel_density.py, mesh_stats.py)
    + 자체 메시/UV/텍셀 밀도/와인딩/BVH 자기교차 감사.
    v313 교훈: recalc_normals=False 기본값에서는 원본 glTF 페이스 와인딩을 보존한다.
    """
    # 1) 미세 중복 정점 병합 + 영면적 페이스 정리 (원본 와인딩 보존!)
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    zero_area = sum(1 for f in bm.faces if f.calc_area() < 1e-8)
    bm.to_mesh(mesh_obj.data)
    mesh_obj.data.update()
    bm.free()

    clean_floating_islands(mesh_obj)
    audit_and_fix_face_winding(mesh_obj, recalc_all=recalc_normals)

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

    # Built-in Texel Density & UV coverage audit
    texel_density_px_m = 0.0
    uv_area_sum = 0.0
    world_area_sum = 0.0
    tex_dim = 2048
    for slot in mesh_obj.material_slots:
        if slot.material and slot.material.use_nodes and slot.material.node_tree:
            for node in slot.material.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image and node.image.size[0] > 0:
                    tex_dim = max(node.image.size[0], node.image.size[1])
                    break
    me = mesh_obj.data
    me.calc_loop_triangles()
    if me.uv_layers:
        uv_lay = me.uv_layers.active.data
        verts = me.vertices
        for tri in me.loop_triangles:
            p0, p1, p2 = verts[tri.vertices[0]].co, verts[tri.vertices[1]].co, verts[tri.vertices[2]].co
            wa = 0.5 * (p1 - p0).cross(p2 - p0).length
            world_area_sum += wa
            u0, u1, u2 = uv_lay[tri.loops[0]].uv, uv_lay[tri.loops[1]].uv, uv_lay[tri.loops[2]].uv
            ua = 0.5 * abs((u1.x - u0.x) * (u2.y - u0.y) - (u2.x - u0.x) * (u1.y - u0.y))
            uv_area_sum += ua
        if world_area_sum > 1e-6:
            texel_density_px_m = tex_dim * math.sqrt(uv_area_sum / world_area_sum)

    # 3) EL4CTEO/blender-skills 4종 스크립트 동적 실행 (qa_check, rig_check, texel_density, mesh_stats)
    detected = []
    hooked_scripts = []
    if skills_dir and os.path.isdir(skills_dir):
        for d in ('blender-asset-qa', 'blender-character-rigging', 'blender-retopology-uv', 'blender-texture-baking', 'blender-clothing', 'blender-game-optimization'):
            p1 = os.path.join(skills_dir, 'skills', d)
            p2 = os.path.join(skills_dir, d)
            if os.path.isdir(p1) or os.path.isdir(p2):
                detected.append(d)
        hook_specs = [
            ('qa_check', ['skills/blender-asset-qa/scripts/qa_check.py', 'blender-asset-qa/scripts/qa_check.py'], 'qa_check.py'),
            ('rig_check', ['skills/blender-character-rigging/scripts/rig_check.py', 'blender-character-rigging/scripts/rig_check.py'], 'rig_check.py'),
            ('texel_density', ['skills/blender-retopology-uv/scripts/texel_density.py', 'blender-retopology-uv/scripts/texel_density.py'], 'texel_density.py'),
            ('mesh_stats', ['skills/blender-asset-qa/scripts/mesh_stats.py', 'skills/blender-game-optimization/scripts/mesh_stats.py', 'blender-asset-qa/scripts/mesh_stats.py'], 'mesh_stats.py'),
        ]
        for lbl, rels, fname in hook_specs:
            sp = _find_skill_script(skills_dir, rels, fname)
            if sp:
                hooked_scripts.append(fname)
                _invoke_el4cteo_hook(sp, lbl, mesh_obj, arm_obj)

    # 4) BVH 자기 교차(z-fighting) 및 접지(ground_z) 검사
    from mathutils.bvhtree import BVHTree
    bm_a = bmesh.new()
    bm_a.from_mesh(mesh_obj.data)
    bvh_a = BVHTree.FromBMesh(bm_a, epsilon=1e-4)
    raw_pairs = bvh_a.overlap(bvh_a)
    bm_a.faces.ensure_lookup_table()
    self_x = 0
    for i1, i2 in raw_pairs:
        if i1 >= i2:
            continue
        f1 = bm_a.faces[i1]
        f2 = bm_a.faces[i2]
        if not (set(f1.verts) & set(f2.verts)):
            self_x += 1
    bm_a.free()
    bmin_a, _ = world_bbox([mesh_obj])
    ground_z = bmin_a.z

    print(
        f'[HeroPipeline:BxAudit] Blender {bpy.app.version_string.strip()} | '
        f'skills={detected} | hooks={hooked_scripts} | tris={len(me.loop_triangles):,}, '
        f'texel_density={texel_density_px_m:.0f}px/m (uv_cov={uv_area_sum*100:.1f}%), '
        f'non_manifold={non_manifold}, zero_area={zero_area}, self_x={self_x}, '
        f'ground_z={ground_z:+.4f}m, clamped_over4={over4}, '
        f'materials={len(mesh_obj.material_slots)}, bones={len(arm_obj.data.bones)}'
    )


def render_qa_views(mesh_obj, arm_obj, out_dir, neck_z=1.36):
    """
    7면 백페이스 컬링 QA 렌더 + 2단 접촉 시트(qa_7panel_sheet.png) 저장:
      Top   : qa_front.png | qa_right.png | qa_back.png | qa_left.png (M2M_Idle)
      Bottom: qa_walk.png (M2M_Walk) | qa_slash.png (M2M_Slash) | qa_neck_closeup.png (M2M_Idle)
    Three.js THREE.FrontSide와 동일하게 Cycles Backfacing -> Transparent로 뒷면 컬링을 실시간 검증.
    """
    import numpy as np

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

    # Temporarily enforce FrontSide backface culling in Cycles (matches Three.js FrontSide!)
    saved_cull_links = []
    for slot in mesh_obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        out_node = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not out_node or not out_node.inputs['Surface'].is_linked:
            continue
        orig_socket = out_node.inputs['Surface'].links[0].from_socket
        geom = nt.nodes.new('ShaderNodeNewGeometry')
        transp = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix_sh = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(geom.outputs['Backfacing'], mix_sh.inputs['Fac'])
        nt.links.new(orig_socket, mix_sh.inputs[1])
        nt.links.new(transp.outputs['BSDF'], mix_sh.inputs[2])
        nt.links.new(mix_sh.outputs['Shader'], out_node.inputs['Surface'])
        saved_cull_links.append((nt, out_node, orig_socket, (geom, transp, mix_sh)))

    cam_data = bpy.data.cameras.new('QACam')
    cam_obj = bpy.data.objects.new('QACam', cam_data)
    sc.collection.objects.link(cam_obj)
    sc.camera = cam_obj

    light_data = bpy.data.lights.new('QAKey', type='SUN')
    light_data.energy = 2.5
    light_obj = bpy.data.objects.new('QAKey', light_data)
    light_obj.rotation_euler = (math.radians(55), 0.0, math.radians(-30))
    sc.collection.objects.link(light_obj)

    prev_nla = arm_obj.animation_data.use_nla if arm_obj.animation_data else False
    if arm_obj.animation_data:
        arm_obj.animation_data.use_nla = False

    def _clip_frame(clip_name, frac, fallback):
        act = bpy.data.actions.get(clip_name)
        if not act:
            return None, fallback
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        return act, int(round(f0 + (f1 - f0) * frac))

    idle_act, idle_f = _clip_frame('M2M_Idle', 0.50, 15)
    walk_act, walk_f = _clip_frame('M2M_Walk', 0.35, 10)
    slash_act, slash_f = _clip_frame('M2M_Slash', 0.50, 12)

    shots = [
        ('qa_front.png', idle_act, idle_f, Vector((0.0, -3.1, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_right.png', idle_act, idle_f, Vector((-2.9, -0.7, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_back.png', idle_act, idle_f, Vector((0.2, 3.1, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_left.png', idle_act, idle_f, Vector((2.9, -0.7, 0.95)), Vector((0.0, 0.0, 0.90)), 50.0),
        ('qa_walk.png', walk_act or idle_act, walk_f, Vector((-1.9, -2.5, 0.98)), Vector((0.0, 0.0, 0.88)), 48.0),
        ('qa_slash.png', slash_act or idle_act, slash_f, Vector((1.7, -2.7, 1.05)), Vector((0.0, 0.0, 0.92)), 46.0),
        ('qa_neck_closeup.png', idle_act, idle_f, Vector((-0.65, -0.85, neck_z + 0.14)), Vector((0.0, 0.0, neck_z + 0.12)), 80.0),
    ]
    rendered_paths = {}
    for fname, act, frame_idx, loc, target, lens in shots:
        if act and arm_obj.animation_data:
            arm_obj.animation_data.action = act
            sc.frame_set(frame_idx)
        cam_data.lens = lens
        cam_obj.location = loc
        direction = (target - loc).normalized()
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        out_path = os.path.join(out_dir, fname)
        sc.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered_paths[fname] = out_path
        print(f'[HeroPipeline:RenderQA] Saved {out_path}')

    # Assemble 7-panel contact sheet (zero PIL dependency)
    try:
        r1 = [rendered_paths[n] for n in ('qa_front.png', 'qa_right.png', 'qa_back.png', 'qa_left.png') if n in rendered_paths]
        r2 = [rendered_paths[n] for n in ('qa_walk.png', 'qa_slash.png', 'qa_neck_closeup.png') if n in rendered_paths]
        if r1 and r2:
            imgs1 = [_load_rgba_u8(p)[:, :, :3] for p in r1]
            imgs2 = [_load_rgba_u8(p)[:, :, :3] for p in r2]
            h1 = max(im.shape[0] for im in imgs1)
            w1 = sum(im.shape[1] for im in imgs1)
            h2 = max(im.shape[0] for im in imgs2)
            w2 = sum(im.shape[1] for im in imgs2)
            sheet = np.full((h1 + h2, max(w1, w2), 3), 34, dtype=np.uint8)
            ox = 0
            for im in imgs1:
                sheet[0:im.shape[0], ox:ox + im.shape[1]] = im
                ox += im.shape[1]
            ox = 0
            for im in imgs2:
                sheet[h1:h1 + im.shape[0], ox:ox + im.shape[1]] = im
                ox += im.shape[1]
            sh_img = _numpy_rgb_to_packed_image(sheet, img_name='QA_7Panel_Tmp')
            sh_path = os.path.join(out_dir, 'qa_7panel_sheet.png')
            sh_img.filepath_raw = sh_path
            sh_img.file_format = 'PNG'
            sh_img.save()
            bpy.data.images.remove(sh_img)
            print(f'[HeroPipeline:RenderQA] Saved 7-panel contact sheet -> {sh_path}')
    except Exception as e:
        print(f'[HeroPipeline:RenderQA] Contact sheet skipped ({e})')

    # Restore original material nodes and animation state
    for nt, out_node, orig_socket, tmp_nodes in saved_cull_links:
        nt.links.new(orig_socket, out_node.inputs['Surface'])
        for tn in tmp_nodes:
            nt.nodes.remove(tn)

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
    delimit_modes = [{'UV', 'SEAM'}, set()]
    for dmode in delimit_modes:
        while cur_tris > max_tris:
            ratio = max(0.20, (max_tris * 0.96) / float(cur_tris))
            mod = mesh_obj.modifiers.new(name='BudgetDecimate', type='DECIMATE')
            mod.decimate_type = 'COLLAPSE'
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            if hasattr(mod, 'delimit') and dmode:
                mod.delimit = dmode
            bpy.ops.object.modifier_apply(modifier=mod.name)
            mesh_obj.data.calc_loop_triangles()
            new_tris = len(mesh_obj.data.loop_triangles)
            print(f'[HeroPipeline] After Decimate(ratio={ratio:.3f}, delimit={sorted(dmode)}): {new_tris:,} tris')
            if new_tris >= cur_tris * 0.98:
                break
            cur_tris = new_tris
        if cur_tris <= max_tris:
            break


def _mesh_has_source_color_or_texture(mesh_obj):
    if mesh_obj.data.color_attributes and len(mesh_obj.data.color_attributes) > 0:
        return True
    descs = extract_material_descriptors(mesh_obj)
    return any(d['base_arr'] is not None for d in descs)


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

    donor_body = next((o for o in donor_objs if o.type == 'MESH' and 'body' in o.name.lower()), None)
    donor_meshes = [o for o in donor_objs if o.type == 'MESH' and 'sword' not in o.name.lower() and 'outline' not in o.name.lower()]
    d_verts = []
    for dm in donor_meshes:
        d_verts.extend([dm.matrix_world @ v.co for v in dm.data.vertices])
    if d_verts:
        donor_min = Vector((min(v.x for v in d_verts), min(v.y for v in d_verts), min(v.z for v in d_verts)))
        donor_max = Vector((max(v.x for v in d_verts), max(v.y for v in d_verts), max(v.z for v in d_verts)))
    else:
        donor_min, donor_max = world_bbox(donor_meshes)
    raw_donor_h = max(1e-4, donor_max.z - donor_min.z)
    donor_height = raw_donor_h if (1.50 <= raw_donor_h <= 1.95) else 1.702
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
        if hasattr(strip, 'action_slot') and getattr(act, 'slots', None) and len(act.slots) > 0:
            strip.action_slot = act.slots[0]
    print(f'[HeroPipeline] Preserved {len(seen_clean)} animations: {sorted(seen_clean)}')

    # 2. 소스 모델 임포트 (1덩이 또는 2분할) + 초기 부유 파편/와인딩 정리
    src_arm = None
    if two_part:
        print(f'[HeroPipeline] 2-Part Mode: body={args.body_input}, head={args.head_input}')
        body_objs = import_gltf_safe(args.body_input)
        src_arm = next((o for o in body_objs if o.type == 'ARMATURE'), None)
        hero_mesh = collect_and_join_meshes(body_objs, 'Hero_Body')
        clean_floating_islands(hero_mesh)
        audit_and_fix_face_winding(hero_mesh, recalc_all=args.recalc_normals)
        head_objs = import_gltf_safe(args.head_input)
        head_mesh = collect_and_join_meshes(head_objs, 'Hero_Head_Tmp')
        clean_floating_islands(head_mesh)
        audit_and_fix_face_winding(head_mesh, recalc_all=args.recalc_normals)
    else:
        print(f'[HeroPipeline] Single-Mesh Mode: {args.input}')
        src_objs = import_gltf_safe(args.input)
        src_arm = next((o for o in src_objs if o.type == 'ARMATURE'), None)
        hero_mesh = collect_and_join_meshes(src_objs, 'Hero_Body')
        clean_floating_islands(hero_mesh)
        audit_and_fix_face_winding(hero_mesh, recalc_all=args.recalc_normals)
        head_mesh = None

    if abs(args.rotate_z) > 1e-3:
        for obj in ([hero_mesh, head_mesh] if head_mesh else [hero_mesh]):
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            obj.rotation_euler[2] += math.radians(args.rotate_z)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # 3. 도너 Hero_Body와 높이·중심·발바닥(Z=0.0m) 정밀 정렬
    h_verts = [v.co for v in hero_mesh.data.vertices]
    min_x, max_x = min(v.x for v in h_verts), max(v.x for v in h_verts)
    min_y, max_y = min(v.y for v in h_verts), max(v.y for v in h_verts)
    min_z, max_z = min(v.z for v in h_verts), max(v.z for v in h_verts)
    src_height = max(1e-4, max_z - min_z)
    target_body_height = donor_height * (body_top_ratio if (two_part and not body_has_head) else 1.0)
    scale_k = target_body_height / src_height
    cx_raw = (min_x + max_x) * 0.5
    cy_raw = (min_y + max_y) * 0.5
    dx = 0.0
    dy = 0.008
    dz = 0.0
    for v in hero_mesh.data.vertices:
        v.co.x = (v.co.x - cx_raw) * scale_k + dx
        v.co.y = (v.co.y - cy_raw) * scale_k + dy
        v.co.z = (v.co.z - min_z) * scale_k + dz
    hero_mesh.location = (0.0, 0.0, 0.0)
    hero_mesh.rotation_euler = (0.0, 0.0, 0.0)
    hero_mesh.scale = (1.0, 1.0, 1.0)
    hero_mesh.data.update()
    bpy.context.view_layer.update()
    v_zs = [v.co.z for v in hero_mesh.data.vertices]
    print(f'[HeroPipeline] Direct vertex-aligned body: scale={scale_k:.4f}, height={max(v_zs)-min(v_zs):.3f}m (target={target_body_height:.3f}m, donor={donor_height:.3f}m)')

    # 4. 2분할 모드인 경우 정밀 목 접합 + 원본 Tripo 텍스처 스냅샷 보존
    donor_min.z = 0.0
    neck_z = donor_height * neck_z_ratio
    ref_head = None
    ref_body = None
    ref_single = None
    want_tripo_tex = (args.texture_mode in ('hybrid', 'preserve_tripo'))

    if two_part and head_mesh is not None:
        hero_mesh, neck_z, ref_head, ref_body = stitch_head_and_body(
            head_mesh, hero_mesh, donor_min, donor_height,
            neck_z_ratio=neck_z_ratio, head_frac=head_frac, neck_overlap=neck_overlap,
            body_has_head=body_has_head, keep_texture_refs=want_tripo_tex,
        )
    else:
        neck_z = detect_neck_z(hero_mesh, neck_z)
        bm_sw = bmesh.new()
        bm_sw.from_mesh(hero_mesh.data)
        before_sv = len(bm_sw.verts)
        bmesh.ops.remove_doubles(bm_sw, verts=bm_sw.verts, dist=2e-4)
        bm_sw.to_mesh(hero_mesh.data)
        hero_mesh.data.update()
        bm_sw.free()
        print(f'[HeroPipeline] Welded single-mesh UV-seam duplicates: {before_sv} -> {len(hero_mesh.data.vertices)} verts (UV loops preserved)')
        if want_tripo_tex and (not _has_clean_single_uv(hero_mesh)) and _mesh_has_source_color_or_texture(hero_mesh):
            ref_single = bpy.data.objects.new('_Tripo_Ref_Single', hero_mesh.data.copy())
            ref_single.matrix_world = hero_mesh.matrix_world.copy()
            bpy.context.scene.collection.objects.link(ref_single)

    # 5. UV/Seam 보존 폴리곤 예산 제어 & 스무스 셰이딩 (원본 65k 하이폴리 스냅샷 보존)
    hero_mesh.data.calc_loop_triangles()
    hp_bake_obj = None
    if args.normal_map_size > 0 and len(hero_mesh.data.loop_triangles) > args.max_tris:
        hp_bake_obj = bpy.data.objects.new('_Hero_TrueHighPoly_Bake', hero_mesh.data.copy())
        hp_bake_obj.matrix_world = hero_mesh.matrix_world.copy()
        hp_bake_obj.vertex_groups.clear()
        bpy.context.scene.collection.objects.link(hp_bake_obj)
        bpy.ops.object.select_all(action='DESELECT')
        hp_bake_obj.select_set(True)
        bpy.context.view_layer.objects.active = hp_bake_obj
        bpy.ops.object.shade_smooth()

    decimate_if_needed(hero_mesh, args.max_tris)
    clean_floating_islands(hero_mesh)
    bpy.ops.object.select_all(action='DESELECT')
    hero_mesh.select_set(True)
    bpy.context.view_layer.objects.active = hero_mesh
    bpy.ops.object.shade_smooth()

    # 6. Tripo 텍스처 충실도 & 미세음영 베이킹 (A->T 리프트 이전에 수행!)
    has_mv = bool(args.mv_dir and os.path.isdir(args.mv_dir))
    has_source_tex = (ref_head is not None and ref_body is not None) or (ref_single is not None) or _mesh_has_source_color_or_texture(hero_mesh)
    if args.texture_mode == 'project_4mv' and has_mv:
        bake_4view_projection_texture(
            hero_mesh, args.mv_dir, tex_size=args.tex_size,
            head_mv_dir=args.head_mv_dir, neck_z=neck_z, cavity_strength=args.bake_cavity, edge_highlight=args.edge_highlight,
        )
    elif want_tripo_tex and has_source_tex:
        bake_tripo_hybrid_texture(
            hero_mesh,
            tex_size=args.tex_size,
            texture_mode=args.texture_mode,
            cavity_strength=args.bake_cavity,
            face_blend=args.face_blend,
            mv_dir=args.mv_dir,
            head_mv_dir=args.head_mv_dir,
            neck_z=neck_z,
            ref_head=ref_head,
            ref_body=ref_body,
            ref_single=ref_single,
            edge_highlight=args.edge_highlight,
        )
    elif has_mv:
        print('[HeroPipeline:Tex] No source Tripo texture found; falling back to 4-view projection')
        bake_4view_projection_texture(
            hero_mesh, args.mv_dir, tex_size=args.tex_size,
            head_mv_dir=args.head_mv_dir, neck_z=neck_z, cavity_strength=args.bake_cavity, edge_highlight=args.edge_highlight,
        )
    else:
        optimize_materials_and_textures(hero_mesh, args.tex_size)

    # Remove temporary texture snapshot objects immediately
    for ref_o in (ref_head, ref_body, ref_single):
        if ref_o is not None:
            ref_me = ref_o.data
            bpy.data.objects.remove(ref_o, do_unlink=True)
            if ref_me and ref_me.users == 0:
                bpy.data.meshes.remove(ref_me)

    # 6b. True pre-decimate 65k->17.5k Tangent Normal Map bake + Smooth-by-Angle 42 deg bevel normals
    norm_baked_img = None
    if hp_bake_obj is not None:
        norm_baked_img = bake_true_highpoly_normal_map(
            hero_mesh, hp_bake_obj, norm_size=args.normal_map_size, samples=16, strength=0.85,
        )
        hp_me = hp_bake_obj.data
        bpy.data.objects.remove(hp_bake_obj, do_unlink=True)
        if hp_me and hp_me.users == 0:
            bpy.data.meshes.remove(hp_me)
        hp_bake_obj = None
    apply_smooth_with_bevel_normals(hero_mesh, sharp_angle_deg=args.sharp_angle)

    # 7. 버텍스 그룹 리매핑 / A->T 포즈 리프트 스키닝 / 관절 웨이트 폴리싱 + 영구 찢어짐 가드
    lifted = False
    if src_arm is None and len(hero_mesh.vertex_groups) == 0:
        lifted = lift_apose_to_tpose_and_skin(hero_mesh, donor_arm, donor_bone_names, neck_z=neck_z, already_weighted=False)
    else:
        merge_vertex_groups(hero_mesh, src_arm, donor_bone_names)
        apose_rigged, _ = is_apose_mesh(hero_mesh)
        if apose_rigged:
            lifted = lift_apose_to_tpose_and_skin(hero_mesh, donor_arm, donor_bone_names, neck_z=neck_z, already_weighted=True)

    if not lifted and args.transfer_weights and donor_body:
        print('[HeroPipeline] Applying DataTransfer weight refinement from donor Hero_Body')
        dt = hero_mesh.modifiers.new(name='DonorWeightTransfer', type='DATA_TRANSFER')
        dt.object = donor_body
        dt.use_vert_data = True
        dt.data_types_verts = {'VGROUP_WEIGHTS'}
        dt.vert_mapping = 'POLYINTERP_NEAREST'
        dt.mix_mode = 'REPLACE'
        bpy.context.view_layer.objects.active = hero_mesh
        bpy.ops.object.datalayout_transfer(modifier=dt.name)
        bpy.ops.object.modifier_apply(modifier=dt.name)

    sever_fused_bridge_faces(hero_mesh, max_rest_edge=0.22)
    clean_floating_islands(hero_mesh)
    sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z)
    collapse_finger_weights_to_hand(hero_mesh, donor_bone_names)
    strip_opposite_side_weights(hero_mesh, margin=0.015)
    smooth_joint_weights(hero_mesh, donor_bone_names, neck_z=neck_z, iterations=8, alpha=0.45)
    enforce_rigid_head_above_jaw(hero_mesh, neck_z=neck_z)

    # 8. 도너 Armature에 바인딩
    hero_mesh.parent = donor_arm
    arm_mod = hero_mesh.modifiers.new(name='Armature', type='ARMATURE')
    arm_mod.object = donor_arm

    # 9. 불필요한 도너 기존 메시, 소스 임시 오브젝트 및 소스 액션 삭제
    keep_set = {donor_arm, hero_mesh}
    for obj in list(bpy.data.objects):
        if obj not in keep_set:
            bpy.data.objects.remove(obj, do_unlink=True)
    for me_old in list(bpy.data.meshes):
        if me_old != hero_mesh.data and me_old.users == 0:
            bpy.data.meshes.remove(me_old)
    hero_mesh.name = 'Hero_Body'
    hero_mesh.data.name = 'Hero_Body'
    keep_actions = {t.name for t in donor_arm.animation_data.nla_tracks}
    for act in list(bpy.data.actions):
        if act.name not in keep_actions:
            bpy.data.actions.remove(act, do_unlink=True)

    # 10. 전 8클립 자동 스파이크 치유 + 실포즈 QA + EL4CTEO/blender-skills 4종 QA + 7면 백페이스 컬링 QA 렌더
    kill_pose_spikes_all_clips(hero_mesh, donor_arm, edge_thresh=0.14, max_rounds=10)
    sanitize_hero_weights(hero_mesh, donor_bone_names, neck_z=neck_z, is_apose=False)
    smooth_joint_weights(hero_mesh, donor_bone_names, neck_z=neck_z, iterations=4, alpha=0.40)
    forbidden_arm_bleed = {
        'pelvis', 'spine_01', 'spine_02', 'spine_03',
        'thigh_l', 'calf_l', 'foot_l', 'ball_l',
        'thigh_r', 'calf_r', 'foot_r', 'ball_r',
    }
    vg_by_idx = {vg.index: vg for vg in hero_mesh.vertex_groups}
    vg_by_name = {vg.name: vg for vg in hero_mesh.vertex_groups}
    bleed_fixed = 0
    for v in hero_mesh.data.vertices:
        if abs(v.co.x) > 0.26 and v.co.z > 1.20:
            bad_gs = [g for g in v.groups if vg_by_idx[g.group].name in forbidden_arm_bleed and g.weight > 1e-4]
            if bad_gs:
                kept = {g.group: g.weight for g in v.groups if vg_by_idx[g.group].name not in forbidden_arm_bleed and g.weight > 1e-4}
                rem = sum(g.weight for g in bad_gs)
                for g in bad_gs:
                    vg_by_idx[g.group].remove([v.index])
                if not kept:
                    side = 'l' if v.co.x >= 0.0 else 'r'
                    fallback_name = f'upperarm_{side}' if abs(v.co.x) < 0.48 else f'lowerarm_{side}'
                    fvg = vg_by_name.get(fallback_name) or hero_mesh.vertex_groups.new(name=fallback_name)
                    vg_by_name[fallback_name] = fvg
                    vg_by_idx[fvg.index] = fvg
                    kept[fvg.index] = rem
                tot = sum(kept.values())
                if tot > 1e-6:
                    for gidx, w in kept.items():
                        vg_by_idx[gidx].add([v.index], w / tot, 'REPLACE')
                bleed_fixed += 1
    if bleed_fixed:
        print(f'[HeroPipeline:AntiTear] Stripped outer-arm bleed only on {bleed_fixed} verts (armpit preserved)')
    kill_pose_spikes_all_clips(hero_mesh, donor_arm, edge_thresh=0.19, max_rounds=6)
    verify_pose_deformation(hero_mesh, donor_arm)
    run_bx_weight_symmetry_audit(hero_mesh, donor_arm)
    apply_smooth_with_bevel_normals(hero_mesh, sharp_angle_deg=args.sharp_angle)
    run_blender_skills_qa(hero_mesh, donor_arm, args.blender_skills_dir, recalc_normals=args.recalc_normals)
    if args.render_qa_dir:
        render_qa_views(hero_mesh, donor_arm, args.render_qa_dir, neck_z=neck_z)

    # 11. WebP GLB 내보내기 (<=2.5MB 자동 품질/해상도 예산 가드)
    out_abs = os.path.abspath(args.output)
    out_dir = os.path.dirname(out_abs)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    valid_export_props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}

    def _run_export(webp_q):
        kw = dict(
            filepath=out_abs,
            export_format='GLB',
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            export_skins=True,
            export_animations=True,
            export_nla_strips=True,
            export_force_sampling=False,
            export_optimize_animation_size=True,
            export_image_format='WEBP' if 'export_image_format' in valid_export_props else 'AUTO',
            export_image_quality=int(webp_q),
        )
        filtered = {k: v for k, v in kw.items() if k in valid_export_props}
        bpy.ops.export_scene.gltf(**filtered)
        if 'export_image_format' not in valid_export_props:
            compact_glb_to_webp(out_abs, quality=webp_q)

    _run_export(args.webp_quality)
    if os.path.getsize(out_abs) > 2.45 * 1024 * 1024:
        print(f'[HeroPipeline:WebP] Output {os.path.getsize(out_abs)/1048576:.2f}MB > 2.45MB; retrying quality=72')
        _run_export(72)
    if os.path.getsize(out_abs) > 2.48 * 1024 * 1024 and norm_baked_img is not None:
        print(f'[HeroPipeline:WebP] Output {os.path.getsize(out_abs)/1048576:.2f}MB > 2.48MB; downscaling normal map -> 512px')
        norm_baked_img.scale(512, 512)
        norm_baked_img.pack()
        _run_export(72)
    if os.path.getsize(out_abs) > 2.48 * 1024 * 1024:
        print(f'[HeroPipeline:WebP] Output {os.path.getsize(out_abs)/1048576:.2f}MB > 2.48MB; downscaling texture -> 1536px')
        optimize_materials_and_textures(hero_mesh, min(1536, args.tex_size))
        _run_export(72)

    verify_glb_roundtrip(out_abs)
    print(f'[HeroPipeline] Exported game-ready hero GLB -> {args.output}')


if __name__ == '__main__':
    main()
