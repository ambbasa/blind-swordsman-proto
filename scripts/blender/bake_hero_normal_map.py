#!/usr/bin/env python3
"""
scripts/blender/bake_hero_normal_map.py (v1.0)
Bakes a Tangent-Space Normal Map onto an already validated/rigged hero.glb
(preserving 100% of existing BaseColor, 66 bones, vertex weights, and 8 M2M_* clips).

Usage:
  blender --background --factory-startup --python-exit-code 1 --python scripts/blender/bake_hero_normal_map.py -- \
    --input v2/assets/models/hero.glb \
    --high-poly build/hero_local/hero_shape.glb \
    --output build/hero_v316/hero_final.glb \
    --norm-size 1024 --webp-quality 85 --samples 16
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser(description='Bake smooth high-to-low tangent normal map onto rigged hero.glb')
    p.add_argument('--input', default='v2/assets/models/hero.glb', help='Input rigged hero GLB')
    p.add_argument('--high-poly', default='', help='Optional high-poly GLB; ignored cleanly if pose-mismatched (A vs T)')
    p.add_argument('--output', default='build/hero_v316/hero_final.glb', help='Output GLB path')
    p.add_argument('--norm-size', type=int, default=1024, help='Normal map texture resolution (default: 1024)')
    p.add_argument('--webp-quality', type=int, default=85, help='Initial WebP export quality (default: 85)')
    p.add_argument('--samples', type=int, default=16, help='Cycles normal bake samples (default: 16)')
    p.add_argument('--strength', type=float, default=0.85, help='NormalMap node strength (default: 0.85)')
    p.add_argument('--face-slim', type=float, default=0.0, help='Optional V-line jawline/cheek sculpt strength (default: 0.0)')
    p.add_argument('--qa-closeup', default='', help='Optional output PNG path for a 512x512 3/4 face close-up render')
    p.add_argument('--sharp-angle', type=float, default=42.0, help='Smooth-by-Angle sharp bevel crease threshold in degrees (0 disables)')
    p.add_argument('--edge-highlight', type=float, default=0.0, help='Optional Curvature convex ridge highlight baked onto non-skin BaseColor')
    return p.parse_args(argv)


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
        print(f'[HeroNormalBake] Applied Smooth-by-Angle ({sharp_angle_deg:.0f} deg) crisp bevel normals')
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
        print(f'[HeroNormalBake] Marked sharp bevel edges >= {sharp_angle_deg:.0f} deg via bmesh')


def apply_curvature_edge_highlight(mesh_obj, bsdf, strength=0.35):
    """Bake discrete Laplacian convex-ridge highlights onto non-skin dark robes/armor in BaseColor."""
    import numpy as np

    if strength <= 1e-4 or not mesh_obj.data.uv_layers:
        return
    base_tex = None
    bc_in = bsdf.inputs.get('Base Color')
    if bc_in and bc_in.links:
        frm = bc_in.links[0].from_node
        if frm.type == 'TEX_IMAGE' and frm.image is not None:
            base_tex = frm.image
    if base_tex is None:
        nt = mesh_obj.data.materials[0].node_tree
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE' and n.image is not None and n.image.name != 'Hero_Z_Normal_Baked':
                base_tex = n.image
                break
    if base_tex is None:
        print('[HeroNormalBake] BaseColor texture not found; skipping Curvature highlight')
        return

    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    ridge_v = np.zeros(len(bm.verts), dtype=np.float32)
    for v in bm.verts:
        if not v.link_edges:
            continue
        nrm = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0.0, 0.0, 1.0))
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
        ridge_v[v.index] = max(0.0, min(1.0, -concavity * 1.45))
    bm.free()

    W, H = int(base_tex.size[0]), int(base_tex.size[1])
    if W <= 0 or H <= 0:
        return
    ridge_sum = np.zeros((H, W), dtype=np.float32)
    ridge_cnt = np.zeros((H, W), dtype=np.float32)

    me = mesh_obj.data
    me.calc_loop_triangles()
    uv_data = me.uv_layers.active.data
    for tri in me.loop_triangles:
        li0, li1, li2 = tri.loops
        u0, v0 = uv_data[li0].uv.x, uv_data[li0].uv.y
        u1, v1 = uv_data[li1].uv.x, uv_data[li1].uv.y
        u2, v2 = uv_data[li2].uv.x, uv_data[li2].uv.y
        x0, y0 = u0 * (W - 1), v0 * (H - 1)
        x1, y1 = u1 * (W - 1), v1 * (H - 1)
        x2, y2 = u2 * (W - 1), v2 * (H - 1)
        min_x = max(0, int(math.floor(min(x0, x1, x2))))
        max_x = min(W - 1, int(math.ceil(max(x0, x1, x2))))
        min_y = max(0, int(math.floor(min(y0, y1, y2))))
        max_y = min(H - 1, int(math.ceil(max(y0, y1, y2))))
        if min_x > max_x or min_y > max_y:
            continue
        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            continue
        gx, gy = np.meshgrid(np.arange(min_x, max_x + 1), np.arange(min_y, max_y + 1))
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
        r_vals = b0[inside] * ridge_v[tri.vertices[0]] + b1[inside] * ridge_v[tri.vertices[1]] + b2[inside] * ridge_v[tri.vertices[2]]
        ridge_sum[py_i, px_i] += r_vals
        ridge_cnt[py_i, px_i] += 1.0

    valid = ridge_cnt > 0.0
    ridge_map = np.zeros((H, W), dtype=np.float32)
    ridge_map[valid] = ridge_sum[valid] / ridge_cnt[valid]

    px_arr = np.array(base_tex.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r = px_arr[:, :, 0]
    g = px_arr[:, :, 1]
    b = px_arr[:, :, 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    is_warm_skin = (r > g * 1.04) & (g > b * 1.055) & (luma > 0.42)
    non_skin = (ridge_map > 0.05) & (~is_warm_skin)
    if non_skin.any():
        dark_w = np.clip((0.50 - luma) / 0.38, 0.15, 1.0)
        lift = ridge_map * dark_w * float(strength) * 0.10
        tint = np.array([0.95, 0.98, 1.04], dtype=np.float32)
        px_arr[non_skin, :3] = np.clip(px_arr[non_skin, :3] + lift[non_skin, None] * tint[None, :], 0.0, 1.0)
        base_tex.pixels.foreach_set(px_arr.ravel())
        base_tex.update()
        base_tex.pack()
    print(f'[HeroNormalBake] Applied Curvature edge highlight (strength={strength:.2f}, px={int(non_skin.sum()):,})')


def _smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0))) if edge1 != edge0 else (1.0 if x >= edge1 else 0.0)
    return t * t * (3.0 - 2.0 * t)


def _head_frame(obj):
    mins, maxs, sz = world_span(obj)
    z0 = mins.z
    H = max(1e-4, sz.z)
    cx = 0.5 * (mins.x + maxs.x)
    mat = obj.matrix_world
    ys = []
    nose_ys = []
    for v in obj.data.vertices:
        w = mat @ v.co
        if z0 + 0.84 * H <= w.z <= z0 + 0.94 * H and abs(w.x - cx) < 0.12:
            ys.append(w.y)
            if z0 + 0.865 * H <= w.z <= z0 + 0.905 * H and abs(w.x - cx) < 0.04:
                nose_ys.append(w.y)
    cy_head = sum(ys) / max(1, len(ys)) if ys else 0.5 * (mins.y + maxs.y)
    if nose_ys:
        front_sign = -1.0 if abs(min(nose_ys) - cy_head) >= abs(max(nose_ys) - cy_head) else 1.0
    else:
        front_sign = -1.0
    return z0, H, cx, cy_head, front_sign


def sculpt_face_vline(low_obj, strength=1.0):
    """Apply subtle V-line cheek/jaw slimming and nose-bridge definition in REST pose."""
    z0, H, cx, cy_head, front_sign = _head_frame(low_obj)
    mat = low_obj.matrix_world
    inv = mat.inverted()
    z_lo = z0 + 0.835 * H
    z_mid = z0 + 0.870 * H
    z_hi = z0 + 0.918 * H

    edited = 0
    for v in low_obj.data.vertices:
        w = mat @ v.co
        wx, wy, wz = w.x, w.y, w.z
        d_fwd = front_sign * (wy - cy_head)  # positive toward face front
        if z_lo < wz < z_hi and abs(wx - cx) < 0.115 and d_fwd > -0.025:
            w_z = _smoothstep(z_lo, z_mid, wz) if wz <= z_mid else (1.0 - _smoothstep(z_mid, z_hi, wz))
            w_y = _smoothstep(-0.025, 0.010, d_fwd)
            ax = abs(wx - cx)
            if ax <= 0.068:
                w_x = _smoothstep(0.016, 0.068, ax)
            else:
                w_x = 1.0 - _smoothstep(0.095, 0.115, ax)
            weight = strength * w_z * w_y * w_x
            moved = False
            if weight > 1e-4:
                wx -= (wx - cx) * (0.12 * weight)
                if ax > 0.026 and d_fwd > 0.0:
                    wy += (cy_head - wy) * (0.065 * weight)
                moved = True
            if ax < 0.018 and (z0 + 0.878 * H) < wz < (z0 + 0.903 * H) and d_fwd > 0.035:
                wy += front_sign * (0.0025 * strength * (1.0 - ax / 0.018))
                moved = True
            if moved:
                v.co = inv @ Vector((wx, wy, wz))
                edited += 1

    low_obj.data.update()
    print(f'[HeroNormalBake] Applied V-line face sculpt (strength={strength:.2f}, front_sign={front_sign:+.0f}, verts={edited})')


def world_span(obj):
    mins = Vector((float('inf'), float('inf'), float('inf')))
    maxs = Vector((float('-inf'), float('-inf'), float('-inf')))
    for c in obj.bound_box:
        w = obj.matrix_world @ Vector(c)
        mins.x = min(mins.x, w.x)
        mins.y = min(mins.y, w.y)
        mins.z = min(mins.z, w.z)
        maxs.x = max(maxs.x, w.x)
        maxs.y = max(maxs.y, w.y)
        maxs.z = max(maxs.z, w.z)
    return mins, maxs, (maxs - mins)


def build_pose_matched_highpoly(low_obj, high_glb_path):
    """Return a pose-matched smooth high-poly mesh object aligned 1:1 with low_obj."""
    _, _, low_size = world_span(low_obj)
    low_aspect = low_size.x / max(1e-4, low_size.z)

    use_external = False
    ext_obj = None
    if high_glb_path and os.path.isfile(high_glb_path):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(high_glb_path))
        added = [o for o in bpy.data.objects if o not in before]
        ext_meshes = [o for o in added if o.type == 'MESH']
        if ext_meshes:
            cand = max(ext_meshes, key=lambda o: len(o.data.polygons))
            for o in added:
                if o != cand:
                    bpy.data.objects.remove(o, do_unlink=True)
            bpy.context.view_layer.update()
            _, _, ext_sz = world_span(cand)
            ext_aspect = ext_sz.x / max(1e-4, ext_sz.z)
            if abs(ext_aspect - low_aspect) <= 0.14:
                ext_obj = cand
                use_external = True
                print(f'[HeroNormalBake] Using pose-matched external high-poly (aspect={ext_aspect:.3f} vs low={low_aspect:.3f})')
            else:
                print(f'[HeroNormalBake] External high-poly pose mismatch (aspect={ext_aspect:.3f} vs low={low_aspect:.3f}); building pose-matched Subsurf+Relief high-poly from Hero_Body')
                bpy.data.objects.remove(cand, do_unlink=True)
        else:
            for o in added:
                bpy.data.objects.remove(o, do_unlink=True)

    if use_external and ext_obj is not None:
        high_obj = ext_obj
        low_min, _, low_sz = world_span(low_obj)
        h_min, _, h_sz = world_span(high_obj)
        sc = low_sz.z / max(1e-4, h_sz.z)
        high_obj.scale = (high_obj.scale.x * sc, high_obj.scale.y * sc, high_obj.scale.z * sc)
        bpy.context.view_layer.update()
        h_min2, h_max2, _ = world_span(high_obj)
        low_max = low_min + low_sz
        low_cx = 0.5 * (low_min.x + low_max.x)
        low_cy = 0.5 * (low_min.y + low_max.y)
        h_cx = 0.5 * (h_min2.x + h_max2.x)
        h_cy = 0.5 * (h_min2.y + h_max2.y)
        high_obj.location.x += (low_cx - h_cx)
        high_obj.location.y += (low_cy - h_cy)
        high_obj.location.z += (low_min.z - h_min2.z)
    else:
        hp_data = low_obj.data.copy()
        high_obj = bpy.data.objects.new('_Hero_HighPoly_Bake', hp_data)
        bpy.context.scene.collection.objects.link(high_obj)
        high_obj.matrix_world = low_obj.matrix_world.copy()
        high_obj.vertex_groups.clear()

        # Weld seams on temporary high-poly copy so Subsurf + Smooth yields clean continuous folds
        bm = bmesh.new()
        bm.from_mesh(high_obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
        bm.to_mesh(high_obj.data)
        high_obj.data.update()
        bm.free()

    bpy.ops.object.select_all(action='DESELECT')
    high_obj.select_set(True)
    bpy.context.view_layer.objects.active = high_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()

    sub = high_obj.modifiers.new(name='HPSubsurf', type='SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    bpy.ops.object.modifier_apply(modifier=sub.name)

    z0, H, cx, cy_head, front_sign = _head_frame(high_obj)
    vg = high_obj.vertex_groups.new(name='_body_only')
    h_mat = high_obj.matrix_world
    protected = 0
    z_face_min = z0 + 0.835 * H
    for v in high_obj.data.vertices:
        w = h_mat @ v.co
        d_fwd = front_sign * (w.y - cy_head)
        dz = _smoothstep(z_face_min - 0.02, z_face_min, w.z)
        dx = 1.0 - _smoothstep(0.095, 0.115, abs(w.x - cx))
        dy = _smoothstep(-0.030, -0.010, d_fwd)
        in_face = dz * dx * dy
        bw = max(0.0, min(1.0, 1.0 - in_face))
        if bw < 0.99:
            protected += 1
        vg.add([v.index], bw, 'REPLACE')
    print(f'[HeroNormalBake] Protected face vertices from Smooth & MicroRelief (count={protected})')

    sm = high_obj.modifiers.new(name='HPSmooth', type='SMOOTH')
    sm.factor = 0.35
    sm.iterations = 2
    sm.vertex_group = '_body_only'
    bpy.ops.object.modifier_apply(modifier=sm.name)

    # Subtle micro-relief displacement so tangent normal captures crisp crease shading
    tex = bpy.data.textures.new('_HeroMicroRelief', type='CLOUDS')
    tex.noise_scale = 0.08
    tex.noise_depth = 2
    disp = high_obj.modifiers.new(name='HPRelief', type='DISPLACE')
    disp.texture = tex
    disp.texture_coords = 'OBJECT'
    disp.strength = 0.0018
    disp.mid_level = 0.5
    disp.vertex_group = '_body_only'
    bpy.ops.object.modifier_apply(modifier=disp.name)
    bpy.ops.object.shade_smooth()

    print(f'[HeroNormalBake] High-poly ready: {len(high_obj.data.polygons):,} polys')
    return high_obj


def main():
    args = parse_args()
    in_abs = os.path.abspath(args.input)
    out_abs = os.path.abspath(args.output)
    hp_abs = os.path.abspath(args.high_poly) if args.high_poly else ''
    if not os.path.isfile(in_abs):
        raise FileNotFoundError(f'Input GLB not found: {in_abs}')

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_abs)

    low_obj = bpy.data.objects.get('Hero_Body') or next((o for o in bpy.data.objects if o.type == 'MESH'), None)
    arm_obj = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    if low_obj is None or arm_obj is None:
        raise RuntimeError('Input GLB missing Hero_Body mesh or Armature')
    if not low_obj.data.materials:
        raise RuntimeError('Hero_Body has no material')

    # Force Rest Pose (T-pose) while measuring bounds and baking normals
    if arm_obj.animation_data:
        prev_action = arm_obj.animation_data.action
        prev_nla = arm_obj.animation_data.use_nla
        arm_obj.animation_data.action = None
        arm_obj.animation_data.use_nla = False
    else:
        prev_action = None
        prev_nla = False
    prev_pose_pos = arm_obj.data.pose_position
    arm_obj.data.pose_position = 'REST'
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    # Smooth shade low-poly normals before bake so tangent space interpolates cleanly
    bpy.ops.object.select_all(action='DESELECT')
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    if float(args.face_slim) > 0.0:
        sculpt_face_vline(low_obj, strength=float(args.face_slim))
    bpy.ops.object.shade_smooth()

    high_obj = build_pose_matched_highpoly(low_obj, hp_abs)

    mat = low_obj.data.materials[0]
    if hasattr(mat, 'use_nodes'):
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        raise RuntimeError('Principled BSDF node not found on Hero_Body material')

    norm_size = int(args.norm_size)
    norm_img = bpy.data.images.new('Hero_Z_Normal_Baked', width=norm_size, height=norm_size, alpha=False)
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
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = int(args.samples)
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.035
    sc.render.bake.max_ray_distance = 0.08
    sc.render.bake.margin = 8
    sc.render.bake.normal_space = 'TANGENT'

    bpy.ops.object.select_all(action='DESELECT')
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    print(f'[HeroNormalBake] Baking {norm_size}x{norm_size} tangent normal map (samples={args.samples})...')
    bpy.ops.object.bake(type='NORMAL')

    norm_img.pack()
    bpy.data.objects.remove(high_obj, do_unlink=True)

    nm_node = nt.nodes.new('ShaderNodeNormalMap')
    nm_node.space = 'TANGENT'
    nm_node.inputs['Strength'].default_value = float(args.strength)
    nt.links.new(bake_tex.outputs['Color'], nm_node.inputs['Color'])
    nt.links.new(nm_node.outputs['Normal'], bsdf.inputs['Normal'])
    print('[HeroNormalBake] Connected baked NormalMap node to Principled BSDF')

    if float(args.edge_highlight) > 0.0:
        apply_curvature_edge_highlight(low_obj, bsdf, strength=float(args.edge_highlight))
    if float(args.sharp_angle) > 0.0:
        apply_smooth_with_bevel_normals(low_obj, sharp_angle_deg=float(args.sharp_angle))

    arm_obj.data.pose_position = prev_pose_pos
    if arm_obj.animation_data:
        arm_obj.animation_data.action = prev_action
        arm_obj.animation_data.use_nla = prev_nla

    out_dir = os.path.dirname(out_abs)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    valid_props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}

    def _export(webp_q):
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
            export_image_format='WEBP' if 'export_image_format' in valid_props else 'AUTO',
            export_image_quality=int(webp_q),
        )
        bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in valid_props})

    _export(args.webp_quality)
    sz = os.path.getsize(out_abs)
    if sz > 2.45 * 1024 * 1024:
        print(f'[HeroNormalBake] {sz / 1048576:.2f} MB > 2.45 MB; retrying WebP quality=72')
        _export(72)
        sz = os.path.getsize(out_abs)
    if sz > 2.48 * 1024 * 1024:
        print(f'[HeroNormalBake] {sz / 1048576:.2f} MB > 2.48 MB; downscaling normal map -> 512px')
        norm_img.scale(512, 512)
        norm_img.pack()
        _export(72)
        sz = os.path.getsize(out_abs)

    print(f'[HeroNormalBake] Exported -> {out_abs} ({sz / 1048576:.2f} MB)')

    if args.qa_closeup:
        qa_abs = os.path.abspath(args.qa_closeup)
        qa_dir = os.path.dirname(qa_abs)
        if qa_dir:
            os.makedirs(qa_dir, exist_ok=True)
        arm_obj.data.pose_position = 'REST'
        bpy.context.view_layer.update()
        z0, H, cx, cy_head, front_sign = _head_frame(low_obj)
        target = Vector((cx, cy_head, z0 + 0.880 * H))

        cam_data = bpy.data.cameras.new('_QACloseupCam')
        cam_data.lens = 68.0
        cam_obj = bpy.data.objects.new('_QACloseupCam', cam_data)
        sc.collection.objects.link(cam_obj)
        cam_obj.location = Vector((cx + 0.14, cy_head + front_sign * 0.44, z0 + 0.895 * H))
        cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam_obj

        key_data = bpy.data.lights.new('_QAKey', type='AREA')
        key_data.energy = 16.0
        key_data.size = 0.6
        key_obj = bpy.data.objects.new('_QAKey', key_data)
        sc.collection.objects.link(key_obj)
        key_obj.location = Vector((cx + 0.45, cy_head + front_sign * 0.65, z0 + 1.15 * H))
        key_obj.rotation_euler = (target - key_obj.location).to_track_quat('-Z', 'Y').to_euler()

        fill_data = bpy.data.lights.new('_QAFill', type='AREA')
        fill_data.energy = 9.0
        fill_data.size = 0.8
        fill_obj = bpy.data.objects.new('_QAFill', fill_data)
        sc.collection.objects.link(fill_obj)
        fill_obj.location = Vector((cx - 0.50, cy_head + front_sign * 0.55, z0 + 0.88 * H))
        fill_obj.rotation_euler = (target - fill_obj.location).to_track_quat('-Z', 'Y').to_euler()

        if sc.world is None:
            sc.world = bpy.data.worlds.new('_QAWorld')
        if sc.world.node_tree:
            bg = next((n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND'), None)
            if bg:
                bg.inputs['Color'].default_value = (0.14, 0.15, 0.18, 1.0)
                bg.inputs['Strength'].default_value = 1.0

        sc.cycles.samples = 24
        sc.render.resolution_x = 512
        sc.render.resolution_y = 512
        sc.render.image_settings.file_format = 'PNG'
        sc.render.filepath = qa_abs
        bpy.ops.render.render(write_still=True)
        print(f'[HeroNormalBake] Rendered face close-up -> {qa_abs}')


if __name__ == '__main__':
    main()
