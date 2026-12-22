#!/usr/bin/env python3
"""Weld, smooth-shade, pack head-priority 2K UVs, and project 4-view cutouts onto hero GLB."""
from __future__ import annotations

import argparse
import sys
from collections import deque
from pathlib import Path

import bmesh
import bpy
import mathutils
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from project_mv_carved import (
    _bake_geom_map,
    _find_base_color_image,
    _load_view_rgba,
    _sample_bilinear,
    project_4view_onto_mesh,
)


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-glb", required=True)
    ap.add_argument("--mv-dir", required=True)
    ap.add_argument("--out-glb", required=True)
    ap.add_argument("--tex-size", type=int, default=2048)
    ap.add_argument("--head-uv-scale", type=float, default=2.2)
    ap.add_argument("--head-z-ratio", type=float, default=0.78)
    return ap.parse_args(argv)


def clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def compute_uv_area_stats(mesh_obj: bpy.types.Object, head_z_thresh: float) -> tuple[float, float, float]:
    mesh = mesh_obj.data
    uv_layer = mesh.uv_layers.active.data
    mw = mesh_obj.matrix_world
    total_area = 0.0
    head_area = 0.0
    for poly in mesh.polygons:
        if len(poly.loop_indices) < 3:
            continue
        uvs = [uv_layer[li].uv for li in poly.loop_indices]
        area = 0.0
        u0, v0 = uvs[0].x, uvs[0].y
        for i in range(1, len(uvs) - 1):
            u1, v1 = uvs[i].x - u0, uvs[i].y - v0
            u2, v2 = uvs[i + 1].x - u0, uvs[i + 1].y - v0
            area += 0.5 * abs(u1 * v2 - u2 * v1)
        total_area += area
        cz = (mw @ poly.center).z
        if cz >= head_z_thresh:
            head_area += area
    pct = (head_area / total_area * 100.0) if total_area > 1e-12 else 0.0
    return total_area, head_area, pct


def scale_head_uv_islands(mesh_obj: bpy.types.Object, head_z_thresh: float, scale: float) -> tuple[int, int]:
    mesh = mesh_obj.data
    uv_layer = mesh.uv_layers.active.data
    mw = mesh_obj.matrix_world

    # Group faces into UV islands by shared (vert_index, quantized_uv).
    vert_uv_to_polys: dict[tuple[int, int, int], list[int]] = {}
    poly_z = np.empty(len(mesh.polygons), dtype=np.float32)
    for pi, poly in enumerate(mesh.polygons):
        poly_z[pi] = (mw @ poly.center).z
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            uv = uv_layer[li].uv
            key = (vi, int(round(uv.x * 10000.0)), int(round(uv.y * 10000.0)))
            vert_uv_to_polys.setdefault(key, []).append(pi)

    visited = np.zeros(len(mesh.polygons), dtype=bool)
    islands: list[list[int]] = []
    for start in range(len(mesh.polygons)):
        if visited[start]:
            continue
        q = deque([start])
        visited[start] = True
        comp: list[int] = []
        while q:
            cur = q.popleft()
            comp.append(cur)
            poly = mesh.polygons[cur]
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                uv = uv_layer[li].uv
                key = (vi, int(round(uv.x * 10000.0)), int(round(uv.y * 10000.0)))
                for nxt in vert_uv_to_polys.get(key, ()):
                    if not visited[nxt]:
                        visited[nxt] = True
                        q.append(nxt)
        islands.append(comp)

    head_islands = 0
    for comp in islands:
        mean_z = float(poly_z[comp].mean())
        if mean_z < head_z_thresh:
            continue
        head_islands += 1
        us = []
        vs = []
        for pi in comp:
            for li in mesh.polygons[pi].loop_indices:
                uv = uv_layer[li].uv
                us.append(uv.x)
                vs.append(uv.y)
        cu = sum(us) / len(us)
        cv = sum(vs) / len(vs)
        for pi in comp:
            for li in mesh.polygons[pi].loop_indices:
                uv = uv_layer[li].uv
                uv.x = cu + (uv.x - cu) * scale
                uv.y = cv + (uv.y - cv) * scale

    mesh.update()
    return len(islands), head_islands


def pack_all_uv_islands(mesh_obj: bpy.types.Object) -> None:
    mesh = mesh_obj.data
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    mesh.uv_layers.active_index = 0
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.005, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_fallback_emit(orig_obj: bpy.types.Object, target_obj: bpy.types.Object, tex_size: int) -> tuple[bpy.types.Material, bpy.types.Image, bpy.types.Node, bpy.types.Node]:
    _, orig_img = _find_base_color_image(orig_obj)
    emit_mat = None
    orig_mats = list(orig_obj.data.materials)
    if orig_img is not None:
        emit_mat = bpy.data.materials.new("_tmp_orig_emit")
        emit_mat.use_nodes = True
        ent = emit_mat.node_tree
        ent.nodes.clear()
        htex = ent.nodes.new("ShaderNodeTexImage")
        htex.image = orig_img
        hemit = ent.nodes.new("ShaderNodeEmission")
        hout = ent.nodes.new("ShaderNodeOutputMaterial")
        ent.links.new(htex.outputs["Color"], hemit.inputs["Color"])
        ent.links.new(hemit.outputs["Emission"], hout.inputs["Surface"])
        orig_obj.data.materials.clear()
        orig_obj.data.materials.append(emit_mat)

    new_img = bpy.data.images.new(f"{target_obj.name}_ProjAlbedo", width=tex_size, height=tex_size, alpha=False)
    new_img.colorspace_settings.name = "sRGB"
    new_mat = bpy.data.materials.new(f"{target_obj.name}_ProjMat")
    new_mat.use_nodes = True
    nt = new_mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = new_img
    tex_node.select = True
    nt.nodes.active = tex_node

    target_obj.data.materials.clear()
    target_obj.data.materials.append(new_mat)

    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.02
    scene.render.bake.max_ray_distance = 0.05
    scene.render.bake.margin = 12

    bpy.ops.object.select_all(action="DESELECT")
    orig_obj.select_set(True)
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj
    bpy.ops.object.bake(type="EMIT" if emit_mat is not None else "DIFFUSE")
    new_img.pack()

    scene.render.engine = prev_engine
    if emit_mat is not None:
        orig_obj.data.materials.clear()
        for om in orig_mats:
            orig_obj.data.materials.append(om)
        bpy.data.materials.remove(emit_mat, do_unlink=True)

    return new_mat, new_img, tex_node, bsdf


def refine_head_projection(mesh_obj: bpy.types.Object, mv_dir: str, tex_size: int = 2048) -> None:
    mv_path = Path(mv_dir)
    _, base_img = _find_base_color_image(mesh_obj)
    if base_img is None:
        raise RuntimeError("Missing base image for head refinement")

    prev_smooth = [p.use_smooth for p in mesh_obj.data.polygons]
    for p in mesh_obj.data.polygons:
        p.use_smooth = True
    pos = _bake_geom_map(mesh_obj, "POS", size=tex_size)
    nrm = _bake_geom_map(mesh_obj, "NRM", size=tex_size)
    for p, sm in zip(mesh_obj.data.polygons, prev_smooth):
        p.use_smooth = sm

    cur_buf = np.empty(tex_size * tex_size * 4, dtype=np.float32)
    base_img.pixels.foreach_get(cur_buf)
    base_rgb = cur_buf.reshape((tex_size, tex_size, 4))[..., :3].copy()

    pts = np.array([mesh_obj.matrix_world @ v.co for v in mesh_obj.data.vertices], dtype=np.float32)
    xmin, ymin, zmin = pts.min(axis=0)
    xmax, ymax, zmax = pts.max(axis=0)
    dx = max(1e-4, float(xmax - xmin))
    dz = max(1e-4, float(zmax - zmin))

    head_pts = pts[pts[:, 2] >= zmin + 0.80 * dz]
    hy_min = float(head_pts[:, 1].min())
    hy_max = float(head_pts[:, 1].max())
    hdy = max(1e-4, hy_max - hy_min)
    print(f"[polish:head] 3D head Y=[{hy_min:.3f},{hy_max:.3f}] (full Y=[{ymin:.3f},{ymax:.3f}]), Z>={zmin + 0.80 * dz:.3f}")

    ux_front = (pos[..., 0] - xmin) / dx
    ux_back = (xmax - pos[..., 0]) / dx
    ux_right_head = (hy_max - pos[..., 1]) / hdy
    ux_left_head = (pos[..., 1] - hy_min) / hdy
    uz = (pos[..., 2] - zmin) / dz

    views = [
        ("front", ux_front, np.maximum(0.0, -nrm[..., 1]), False),
        ("back", ux_back, np.maximum(0.0, nrm[..., 1]), False),
        ("right", ux_right_head, np.maximum(0.0, -nrm[..., 0]), True),
        ("left", ux_left_head, np.maximum(0.0, nrm[..., 0]), True),
    ]

    acc_rgb = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    acc_w = np.zeros((tex_size, tex_size, 1), dtype=np.float32)

    for vname, u_coord, ndot, use_head_span in views:
        vpath = mv_path / f"{vname}.png"
        if not vpath.is_file():
            continue
        rgba, (ix0, ix1, iy0, iy1) = _load_view_rgba(vpath)
        sx0, sx1 = ix0, ix1
        if use_head_span:
            ih = iy1 - iy0
            # Blender bottom-up rows: top 20% of foreground height is [iy0 + 0.80*ih .. iy1].
            row_start = int(round(iy0 + 0.80 * ih))
            head_alpha = rgba[row_start : iy1 + 1, ix0 : ix1 + 1, 3] > 0.12
            _, hx_img = np.where(head_alpha)
            if len(hx_img) > 0:
                sx0 = ix0 + int(hx_img.min())
                sx1 = ix0 + int(hx_img.max())
            print(f"[polish:head] 2D {vname} head x=[{sx0},{sx1}] (full x=[{ix0},{ix1}], y=[{iy0},{iy1}], top20_row>={row_start})")

        fx = sx0 + u_coord * (sx1 - sx0)
        fy = iy0 + uz * (iy1 - iy0)
        samp = _sample_bilinear(rgba, fx, fy)
        alpha = samp[..., 3:4]
        valid = np.clip((alpha - 0.30) / 0.35, 0.0, 1.0)
        if use_head_span:
            side_face_fade = np.clip((nrm[..., 1] + 0.25) / 0.35, 0.0, 1.0)
            valid = valid * side_face_fade[..., None]
        w = (ndot[..., None] ** 3.5) * valid
        acc_rgb += samp[..., :3] * w
        acc_w += w

    proj_rgb = acc_rgb / np.maximum(acc_w, 1e-6)
    proj_blend = np.clip((acc_w - 0.04) / 0.14, 0.0, 1.0)
    head_mask = np.clip((uz - 0.78) / 0.04, 0.0, 1.0)[..., None]
    eff_blend = proj_blend * head_mask
    final_rgb = proj_rgb * eff_blend + base_rgb * (1.0 - eff_blend)

    uv_mask = np.linalg.norm(nrm, axis=-1) > 0.1
    if uv_mask.any() and not uv_mask.all():
        dil_rgb = final_rgb.copy()
        cur = uv_mask.copy()
        for _ in range(12):
            if cur.all():
                break
            acc = np.zeros_like(dil_rgb)
            cnt = np.zeros(cur.shape, dtype=np.float32)
            for dy, dx_step in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
                wt = 1.0 if (dy == 0 or dx_step == 0) else 0.707
                sm = np.roll(np.roll(cur, dy, axis=0), dx_step, axis=1)
                si = np.roll(np.roll(dil_rgb, dy, axis=0), dx_step, axis=1)
                if dy == 1:
                    sm[0, :] = False
                elif dy == -1:
                    sm[-1, :] = False
                if dx_step == 1:
                    sm[:, 0] = False
                elif dx_step == -1:
                    sm[:, -1] = False
                acc += si * (sm[..., None] * wt)
                cnt += sm * wt
            fill = (~cur) & (cnt > 0)
            dil_rgb[fill] = acc[fill] / cnt[fill][..., None]
            cur = cur | fill
        final_rgb = dil_rgb

    out = np.ones((tex_size, tex_size, 4), dtype=np.float32)
    out[..., :3] = np.clip(final_rgb, 0.0, 1.0)
    base_img.pixels.foreach_set(out.ravel())
    base_img.pack()
    head_cov = float(((proj_blend > 0.5) & (head_mask > 0.5)).sum() / max((uv_mask & (head_mask[..., 0] > 0.5)).sum(), 1) * 100.0)
    print(f"[polish:head] Refined head region ({head_cov:.1f}% head UV coverage)")


def main() -> int:
    args = parse_args()
    in_glb = str(Path(args.in_glb).resolve())
    mv_dir = str(Path(args.mv_dir).resolve())
    out_glb = Path(args.out_glb).resolve()
    out_glb.parent.mkdir(parents=True, exist_ok=True)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=in_glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects in {in_glb}")

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    hero_obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Duplicate original mesh + UV/texture strictly for occluded-pocket EMIT fallback baking.
    orig_obj = hero_obj.copy()
    orig_obj.data = hero_obj.data.copy()
    bpy.context.scene.collection.objects.link(orig_obj)

    orig_verts = len(hero_obj.data.vertices)
    bm = bmesh.new()
    bm.from_mesh(hero_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hero_obj.data)
    bm.free()
    hero_obj.data.update()

    for poly in hero_obj.data.polygons:
        poly.use_smooth = True

    if not hero_obj.data.uv_layers:
        raise RuntimeError("No UV layer preserved after remove_doubles")

    corners = [hero_obj.matrix_world @ mathutils.Vector(c) for c in hero_obj.bound_box]
    zs = [v.z for v in corners]
    zmin, zmax = min(zs), max(zs)
    head_z_thresh = zmin + args.head_z_ratio * (zmax - zmin)

    area_b, head_b, pct_b = compute_uv_area_stats(hero_obj, head_z_thresh)
    total_isl, head_isl = scale_head_uv_islands(hero_obj, head_z_thresh, args.head_uv_scale)
    pack_all_uv_islands(hero_obj)
    area_a, head_a, pct_a = compute_uv_area_stats(hero_obj, head_z_thresh)

    print(
        f"[polish] verts: {orig_verts:,} -> {len(hero_obj.data.vertices):,} | "
        f"tris: {sum(len(p.vertices) - 2 for p in hero_obj.data.polygons):,} | "
        f"islands: {total_isl} (head: {head_isl}) | "
        f"head_z>={head_z_thresh:.3f} (z=[{zmin:.3f},{zmax:.3f}])"
    )
    print(f"[polish] head UV share: {pct_b:.2f}% ({head_b:.4f}/{area_b:.4f}) -> {pct_a:.2f}% ({head_a:.4f}/{area_a:.4f})")

    new_mat, new_img, tex_node, bsdf = bake_fallback_emit(orig_obj, hero_obj, args.tex_size)

    bpy.data.objects.remove(orig_obj, do_unlink=True)

    # Link image node before 4-view projection only after fallback bake finishes.
    new_mat.node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    ok = project_4view_onto_mesh(hero_obj, mv_dir, tex_size=args.tex_size, skip_side_arms=True)
    if not ok:
        raise RuntimeError("project_4view_onto_mesh returned False")

    refine_head_projection(hero_obj, mv_dir, tex_size=args.tex_size)

    for poly in hero_obj.data.polygons:
        poly.use_smooth = True

    bpy.ops.object.select_all(action="DESELECT")
    hero_obj.select_set(True)
    bpy.context.view_layer.objects.active = hero_obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        use_selection=True,
        export_image_format="AUTO",
    )
    print(f"[polish] Exported {out_glb} ({out_glb.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
