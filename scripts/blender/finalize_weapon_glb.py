"""Finalize a raw Hunyuan3D-2 weapon GLB into a razor-sharp, watertight,
grip-aligned game-ready weapon GLB matching the 2D illustration 1:1.

Steps:
  1. Import raw Hunyuan3D-2 GLB, join meshes, weld watertight (remove_doubles 0.0015),
     recalculate normals.
  2. Before rotating, project the crisp 1024px 2D weapon concept onto front & back faces
     (weighted by |normal_y|, preserving Hunyuan3D-Paint 360-deg coverage on side bevels
     and dilating foreground pixels so zero white background fringe bleeds onto edges).
  3. Normalize scale to target length along Z (= glTF +Y), center grip pivot at (0, 0, 0)
     using the mesh centroid near grip_ratio * height, and apply rot_z_deg
     (-90 deg for profile blades so cutting edge faces glTF +Z; 0 deg for front-view props).
  4. UV-preserving Decimate to target tris + Smooth-by-Angle 42 deg + Ember & Blade BSDF.
  5. Export clean GLB + optional 2-angle studio preview PNG.
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="in_glb", required=True)
    p.add_argument("--concept", required=True)
    p.add_argument("--out", dest="out_glb", required=True)
    p.add_argument("--key", required=True)
    p.add_argument("--length", type=float, default=1.80)
    p.add_argument("--grip", type=float, default=0.16, help="Normalized grip height ratio from bottom [0..1]")
    p.add_argument("--tris", type=int, default=2800)
    p.add_argument("--rot-z", dest="rot_z", type=float, default=0.0)
    p.add_argument("--depth-scale", dest="depth_scale", type=float, default=1.0, help="Inflate thin Y depth axis before rot_z")
    p.add_argument("--proj-blend", dest="proj_blend", type=float, default=0.82)
    p.add_argument("--preview", default="")
    return p.parse_args(argv)


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def project_2d_concept_onto_uv(mesh_obj, concept_path, blend_strength=0.82):
    """Sharpen front & back faces in the weapon's existing UV texture using the exact 2D concept image."""
    if not concept_path or not os.path.isfile(concept_path) or blend_strength <= 0.0:
        return
    mat = mesh_obj.data.materials[0] if mesh_obj.data.materials else None
    if not mat or not mat.use_nodes:
        return
    img_node = None
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image is not None:
            img_node = n
            break
    if img_node is None:
        return

    tex_img = img_node.image
    tex_img.pack()
    tw, th = tex_img.size[0], tex_img.size[1]
    tex_px = np.array(tex_img.pixels[:], dtype=np.float32).reshape(th, tw, 4)

    # Load 2D concept image via Blender's native loader
    c_img = bpy.data.images.load(os.path.abspath(concept_path))
    cw, ch = c_img.size[0], c_img.size[1]
    c_px = np.array(c_img.pixels[:], dtype=np.float32).reshape(ch, cw, 4)
    # Note: Blender images are bottom-to-top (row 0 = bottom = minZ, row ch-1 = top = maxZ!)
    if float(c_px[:, :, 3].min()) < 0.95:
        fg = c_px[:, :, 3] > 0.15
    else:
        fg = (c_px[:, :, 0] < 0.94) | (c_px[:, :, 1] < 0.94) | (c_px[:, :, 2] < 0.94)
    ys, xs = np.where(fg)
    if len(xs) < 10:
        bpy.data.images.remove(c_img)
        return
    cx0, cx1 = int(xs.min()), int(xs.max())
    cy0, cy1 = int(ys.min()), int(ys.max())
    # Dilate foreground RGB outward by 6 pixels to prevent any white fringe on silhouettes
    c_rgb = c_px[:, :, :3].copy()
    cur_fg = fg.copy()
    for _ in range(6):
        acc = np.zeros_like(c_rgb)
        cnt = np.zeros((ch, cw), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_fg = np.roll(np.roll(cur_fg, dy, axis=0), dx, axis=1)
            shifted_rgb = np.roll(np.roll(c_rgb, dy, axis=0), dx, axis=1)
            m = (~cur_fg) & shifted_fg
            acc[m] += shifted_rgb[m]
            cnt[m] += 1.0
        upd = cnt > 0
        c_rgb[upd] = acc[upd] / cnt[upd, None]
        cur_fg |= upd

    # Compute mesh bounding box in current (unrotated Hunyuan3D) space: X = horizontal, Z = vertical, -Y = front
    me = mesh_obj.data
    uv_layer = me.uv_layers.active
    if not uv_layer:
        bpy.data.images.remove(c_img)
        return
    verts = np.array([v.co[:] for v in me.vertices], dtype=np.float32)
    xmin, xmax = float(verts[:, 0].min()), float(verts[:, 0].max())
    zmin, zmax = float(verts[:, 2].min()), float(verts[:, 2].max())
    xspan = max(1e-5, xmax - xmin)
    zspan = max(1e-5, zmax - zmin)

    # Detect which horizontal axis matches the 2D concept width (X vs Y)
    ymin, ymax = float(verts[:, 1].min()), float(verts[:, 1].max())
    yspan = max(1e-5, ymax - ymin)
    c_aspect = (cx1 - cx0 + 1) / max(1.0, (cy1 - cy0 + 1))
    # If mesh's Y extent matches concept aspect much closer than X extent, Hunyuan3D faced +X instead of -Y
    use_y_horiz = (abs((yspan / zspan) - c_aspect) + 0.08 < abs((xspan / zspan) - c_aspect))
    if use_y_horiz:
        print(f"[Project2D] Detected +X front orientation (yspan/z={yspan/zspan:.2f} vs xspan/z={xspan/zspan:.2f}, concept={c_aspect:.2f})")
        # Rotate +90 around Z so width is on X and front is on -Y!
        mesh_obj.rotation_euler = Euler((0.0, 0.0, math.radians(90.0)), "XYZ")
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        verts = np.array([v.co[:] for v in me.vertices], dtype=np.float32)
        xmin, xmax = float(verts[:, 0].min()), float(verts[:, 0].max())
        zmin, zmax = float(verts[:, 2].min()), float(verts[:, 2].max())
        xspan = max(1e-5, xmax - xmin)
        zspan = max(1e-5, zmax - zmin)

    # Rasterize triangles in UV space and blend 2D concept colors where |normal.y| > 0.28
    me.calc_loop_triangles()
    out_rgb = tex_px[:, :, :3].copy()
    w_buf = np.zeros((th, tw), dtype=np.float32)
    c_acc = np.zeros((th, tw, 3), dtype=np.float32)

    uvs = uv_layer.data
    for tri in me.loop_triangles:
        ny = abs(tri.normal.y)
        if ny < 0.26:
            continue
        w_tri = min(1.0, (ny - 0.26) / 0.34) * blend_strength
        l0, l1, l2 = tri.loops[0], tri.loops[1], tri.loops[2]
        v0, v1, v2 = me.vertices[tri.vertices[0]].co, me.vertices[tri.vertices[1]].co, me.vertices[tri.vertices[2]].co
        u0, u1, u2 = uvs[l0].uv, uvs[l1].uv, uvs[l2].uv

        px0, py0 = u0.x * (tw - 1), u0.y * (th - 1)
        px1, py1 = u1.x * (tw - 1), u1.y * (th - 1)
        px2, py2 = u2.x * (tw - 1), u2.y * (th - 1)

        ix0 = max(0, int(math.floor(min(px0, px1, px2))))
        ix1 = min(tw - 1, int(math.ceil(max(px0, px1, px2))))
        iy0 = max(0, int(math.floor(min(py0, py1, py2))))
        iy1 = min(th - 1, int(math.ceil(max(py0, py1, py2))))
        if ix1 < ix0 or iy1 < iy0:
            continue

        denom = (py1 - py2) * (px0 - px2) + (px2 - px1) * (py0 - py2)
        if abs(denom) < 1e-6:
            continue
        inv_d = 1.0 / denom

        xs_g = np.arange(ix0, ix1 + 1, dtype=np.float32)[None, :]
        ys_g = np.arange(iy0, iy1 + 1, dtype=np.float32)[:, None]
        b0 = ((py1 - py2) * (xs_g - px2) + (px2 - px1) * (ys_g - py2)) * inv_d
        b1 = ((py2 - py0) * (xs_g - px2) + (px0 - px2) * (ys_g - py2)) * inv_d
        b2 = 1.0 - b0 - b1
        inside = (b0 >= -0.02) & (b1 >= -0.02) & (b2 >= -0.02)
        if not np.any(inside):
            continue

        b0i, b1i, b2i = b0[inside], b1[inside], b2[inside]
        wx = b0i * v0.x + b1i * v1.x + b2i * v2.x
        wz = b0i * v0.z + b1i * v1.z + b2i * v2.z

        # Map world (wx, wz) -> concept pixel (cx, cy)
        nx = np.clip((wx - xmin) / xspan, 0.0, 1.0)
        nz = np.clip((wz - zmin) / zspan, 0.0, 1.0)
        cxi = np.clip(np.round(cx0 + nx * (cx1 - cx0)).astype(np.int32), 0, cw - 1)
        cyi = np.clip(np.round(cy0 + nz * (cy1 - cy0)).astype(np.int32), 0, ch - 1)

        valid = cur_fg[cyi, cxi]
        if not np.any(valid):
            continue
        gy, gx = np.where(inside)
        gy = gy[valid] + iy0
        gx = gx[valid] + ix0
        sampled = c_rgb[cyi[valid], cxi[valid]]
        c_acc[gy, gx] += sampled * w_tri
        w_buf[gy, gx] += w_tri

    hit = w_buf > 1e-4
    if np.any(hit):
        avg_c = c_acc[hit] / w_buf[hit, None]
        alpha = np.clip(w_buf[hit], 0.0, blend_strength)[:, None]
        out_rgb[hit] = out_rgb[hit] * (1.0 - alpha) + avg_c * alpha
        tex_px[:, :, :3] = out_rgb
        tex_img.pixels[:] = tex_px.ravel().tolist()
        tex_img.pack()
        print(f"[Project2D] Projected crisp 2D concept onto {int(hit.sum()):,} UV texels (blend={blend_strength:.2f})")

    bpy.data.images.remove(c_img)


def render_preview(mesh_obj, out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.09, 0.09, 0.10, 1.0)

    # Studio lights
    for loc, ener, col in (((3, -4, 4), 3.0, (1.0, 0.97, 0.92)), ((-3, 3, 2), 1.4, (0.80, 0.90, 1.0))):
        ld = bpy.data.lights.new("L", "SUN")
        ld.energy = ener
        ld.color = col
        lo = bpy.data.objects.new("L", ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    # Frame bounding box from 3/4 view
    pts = [mesh_obj.matrix_world @ Vector(b) for b in mesh_obj.bound_box]
    bmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    bmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (bmin + bmax) * 0.5
    rad = max(0.25, (bmax - bmin).length * 0.55)

    cam_d = bpy.data.cameras.new("C")
    cam_d.lens = 50
    cam_o = bpy.data.objects.new("C", cam_d)
    cam_o.location = ctr + Vector((rad * 1.4, -rad * 2.1, rad * 0.35))
    cam_o.rotation_euler = (ctr - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    clear_scene()

    bpy.ops.import_scene.gltf(filepath=args.in_glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh found in {args.in_glb}")

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = f"Weapon_{args.key}"
    # Clear any parent empties
    if obj.parent:
        mat_w = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = mat_w
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remove non-mesh objects
    for o in list(bpy.context.scene.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    # 1) Watertight weld BEFORE decimate
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # 2) Check tallest axis — make sure height is along Z!
    verts = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    spans = verts.max(0) - verts.min(0)
    if spans[1] > spans[2] * 1.15 and spans[1] >= spans[0]:
        obj.rotation_euler = Euler((math.radians(90.0), 0.0, 0.0), "XYZ")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    elif spans[0] > spans[2] * 1.15 and spans[0] > spans[1]:
        obj.rotation_euler = Euler((0.0, math.radians(90.0), 0.0), "XYZ")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # 3) Sharp 2D concept re-projection onto front & back faces
    project_2d_concept_onto_uv(obj, args.concept, blend_strength=args.proj_blend)

    # 3b) Optional depth inflation along Y (before rot_z) so thick clubs/blades never look paper-thin
    if abs(args.depth_scale - 1.0) > 1e-3:
        obj.scale = (1.0, args.depth_scale, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # 4) Scale to exact target length & shift grip center to (0, 0, 0)
    verts = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    zmin, zmax = float(verts[:, 2].min()), float(verts[:, 2].max())
    h = max(1e-5, zmax - zmin)
    s = args.length / h
    obj.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    verts = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float32)
    zmin, zmax = float(verts[:, 2].min()), float(verts[:, 2].max())
    z_grip = zmin + args.grip * (zmax - zmin)
    band = (verts[:, 2] >= z_grip - 0.045 * args.length) & (verts[:, 2] <= z_grip + 0.045 * args.length)
    if np.any(band):
        cx = float(verts[band, 0].mean())
        cy = float(verts[band, 1].mean())
    else:
        cx = float((verts[:, 0].min() + verts[:, 0].max()) * 0.5)
        cy = float((verts[:, 1].min() + verts[:, 1].max()) * 0.5)
    obj.location = (-cx, -cy, -z_grip)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # 5) Apply final Z rotation (e.g. -90 deg so profile blade edge faces Blender -Y -> glTF +Z!)
    if abs(args.rot_z) > 1e-3:
        obj.rotation_euler = Euler((0.0, 0.0, math.radians(args.rot_z)), "XYZ")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # 6) UV-preserving Decimate to crisp game-ready tri count
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris > args.tris:
        dec = obj.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = max(0.05, args.tris / float(cur_tris))
        dec.delimit = {"UV"}
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # 7) Smooth-by-Angle 42 deg crisp bevel shading
    for p in obj.data.polygons:
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    ang = math.radians(42.0)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= ang:
            e.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # 8) Clean Ember & Blade Principled BSDF (preserve crisp painted texture, no murky roughness)
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        for n in mat.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                if "Roughness" in n.inputs:
                    n.inputs["Roughness"].default_value = 0.55
                if "Metallic" in n.inputs:
                    n.inputs["Metallic"].default_value = 0.15

    final_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    os.makedirs(os.path.dirname(os.path.abspath(args.out_glb)), exist_ok=True)
    valid_export_props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    exp_kw = dict(
        filepath=args.out_glb,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP" if "export_image_format" in valid_export_props else "AUTO",
        export_image_quality=88,
    )
    bpy.ops.export_scene.gltf(**{k: v for k, v in exp_kw.items() if k in valid_export_props})
    print(f"[WeaponGLB] {args.key}: {final_tris:,} tris -> {args.out_glb} ({os.path.getsize(args.out_glb)/1024:.0f}KB)")

    if args.preview:
        render_preview(obj, args.preview)


if __name__ == "__main__":
    main()
