"""Blender 3.4+/5.x archetype-specific rigging, Ember & Blade visual styling & animation builder
for all 15 Korean monsters/bosses.

Integrates the exact Ember & Blade visual pipeline used by the shipped hero (`build_ember_eastern_m2m.py`):
  1. High-poly -> Low-poly Decimate with `delimit={'UV'}` (UV seam preservation)
  2. Smooth-by-Angle (42 deg) crisp bevel normals
  3. 4-view orthographic re-projection (`project_4view_onto_mesh`) + edge-preserving
     Base Color pigment plane cleanup (`clean_pigment_planes`)
  4. Lossless tangent-space Normal Map bake (1024px, strength 0.32, zero AO noise)
  5. Matte painterly Principled BSDF (Roughness 0.92, Metallic 0.0, Specular IOR 0.14)

Rigging & Animation features (6 dedicated archetypes):
  - humanoid  : 19-bone bipedal rig (skeleton, jangseung, bomber, dokkaebi, susal, bulgasari)
  - float     : 13-bone floating robe/ghost rig (zero leg tearing; skirt chain + hover sway)
  - robe      : 19-bone long-robe rig (+ 3 tail fan bones for `gumiho_boss` -> 22 bones)
  - avian     : 12-bone winged bird rig (samjoko wingbeats + talon rake)
  - serpent   : 15-bone serpent-tail + bipedal torso rig (imugi S-wave slither + upper strike)
  - quadruped : 18-bone four-legged feline rig (jangsanbeom prowl/gallop + lunge)
  - Welded-proxy Bone Heat weighting + Data Transfer (preserves UV seam vertices on glTF meshes)
  - Horn/crown/tall-hat head lock + Gumiho tail fan isolation (zero tearing/scattering)
  - Automated export verification (`verify_export`) + optional `--preview` render sheet.
"""
import argparse
import math
import os
import statistics
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

try:
    from build_ember_eastern_m2m import (
        apply_smooth_with_bevel_normals,
        bake_clean_normal_map,
        clean_pigment_planes,
        configure_matte_painterly_material,
    )
    from project_mv_carved import project_4view_onto_mesh
except Exception as _imp_err:
    print(f"[WARN] Could not import hero visual helpers: {_imp_err}", flush=True)
    apply_smooth_with_bevel_normals = None
    bake_clean_normal_map = None
    clean_pigment_planes = None
    configure_matte_painterly_material = None
    project_4view_onto_mesh = None

try:
    from bake_hero_normal_map import apply_curvature_edge_highlight
except Exception as _curv_err:
    print(f"[WARN] Could not import Curvature highlight helper: {_curv_err}", flush=True)
    apply_curvature_edge_highlight = None

HEAD_LOCK_KEYS = {
    "dokkaebi_boss",
    "imugi_king_boss",
    "gwibul_bomber",
    "mudang_wraith",
    "jeoseung_boss",
    "dungeon_vault",
    "dungeon_furnace",
    "dungeon_archive",
    "dungeon_trial_flash",
    "dungeon_trial_flame",
    "dungeon_trial_frost",
    "dungeon_trial_poison",
    "dungeon_trial_shadow",
}

# Non-humanoid / multi-tail silhouettes suffer self-occlusion artifacts under 4-view planar projection;
# preserve clean Hunyuan3D native UV textures on these unless --force-project is passed.
SKIP_4VIEW_ARCHETYPES = {"quadruped", "avian", "serpent"}
SKIP_4VIEW_KEYS = {"gumiho_boss"}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="in_glb", required=True)
    p.add_argument("--out", dest="out_glb", required=True)
    p.add_argument("--blend", dest="out_blend", default="")
    p.add_argument("--mv-dir", dest="mv_dir", default="", help="4-view PNG folder for orthographic re-projection")
    p.add_argument("--key", required=True)
    p.add_argument("--archetype", choices=["humanoid", "float", "robe", "avian", "serpent", "quadruped"], required=True)
    p.add_argument("--height", type=float, default=1.85)
    p.add_argument("--tris", type=int, default=8500)
    p.add_argument("--tex-size", type=int, default=1024)
    p.add_argument("--sharp-angle", type=float, default=42.0)
    p.add_argument("--pigment-clean", type=float, default=0.35)
    p.add_argument("--edge-highlight", type=float, default=0.30, help="Curvature convex-ridge highlight strength on BaseColor")
    p.add_argument("--no-normal-bake", action="store_true")
    p.add_argument("--no-project", action="store_true")
    p.add_argument("--force-project", action="store_true", help="Force 4-view projection even on non-humanoid/multi-tail models")
    p.add_argument("--rot-z-deg", type=float, default=0.0, help="Extra Z rotation if Hunyuan3D faces another axis")
    p.add_argument("--preview-out", default="", help="Optional preview render PNG path")
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _fallback_smooth_bevel(mesh_obj, sharp_angle_deg=42.0):
    for p in mesh_obj.data.polygons:
        p.use_smooth = True
    if sharp_angle_deg > 0:
        bm = bmesh.new()
        bm.from_mesh(mesh_obj.data)
        angle_rad = math.radians(sharp_angle_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= angle_rad:
                e.smooth = False
        bm.to_mesh(mesh_obj.data)
        bm.free()
    mesh_obj.data.update()


def _fallback_matte_material(mesh_obj):
    for mat in mesh_obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                if "Roughness" in node.inputs and not node.inputs["Roughness"].is_linked:
                    node.inputs["Roughness"].default_value = 0.92
                if "Metallic" in node.inputs and not node.inputs["Metallic"].is_linked:
                    node.inputs["Metallic"].default_value = 0.0
                if "Specular IOR Level" in node.inputs and not node.inputs["Specular IOR Level"].is_linked:
                    node.inputs["Specular IOR Level"].default_value = 0.14


def import_and_prepare_mesh(args):
    bpy.ops.import_scene.gltf(filepath=args.in_glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {args.in_glb}")

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = f"{args.key}_Mesh"

    # Remove non-mesh leftovers (empty parents, cameras, lights, imported armatures)
    for o in list(bpy.context.scene.objects):
        if o != body:
            bpy.data.objects.remove(o, do_unlink=True)

    # Clear any inherited vertex groups / armature modifiers from input GLB
    body.vertex_groups.clear()
    for mod in list(body.modifiers):
        body.modifiers.remove(mod)

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(args.rot_z_deg) > 1e-3:
        body.rotation_euler = Euler((0.0, 0.0, math.radians(args.rot_z_deg)), "XYZ")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Measure world bbox, center X/Y, ground Z=0, scale uniformly to target_h
    xs = [v.co.x for v in body.data.vertices]
    ys = [v.co.y for v in body.data.vertices]
    zs = [v.co.z for v in body.data.vertices]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    cur_h = max(1e-4, max(zs) - min_z)
    sc = args.height / cur_h

    for v in body.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    body.data.update()

    # Weld unwelded glTF UV-seam vertices BEFORE Decimate so UV boundaries never tear open into holes
    bm = bmesh.new()
    bm.from_mesh(body.data)
    b_before = sum(1 for e in bm.edges if e.is_boundary)
    v_before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    b_after = sum(1 for e in bm.edges if e.is_boundary)
    v_after = len(bm.verts)
    bm.to_mesh(body.data)
    bm.free()
    body.data.update()
    print(f"[{args.key}] Welded glTF seams before decimate: verts {v_before:,}->{v_after:,}, boundary {b_before:,}->{b_after:,}")

    # Keep a high-poly duplicate before Decimate for tangent-space normal map baking
    orig_tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    high_obj = None
    want_bake = (
        not args.no_normal_bake
        and bake_clean_normal_map is not None
        and orig_tris > args.tris
    )
    if want_bake:
        high_obj = body.copy()
        high_obj.data = body.data.copy()
        high_obj.name = f"{args.key}_HighPolyTmp"
        bpy.context.collection.objects.link(high_obj)

    # Decimate to mobile triangle budget while preserving UV seams when present
    if orig_tris > args.tris:
        dec = body.modifiers.new("DecimateMobile", "DECIMATE")
        dec.ratio = max(0.005, min(1.0, args.tris / max(1, orig_tris)))
        if len(body.data.uv_layers) > 0:
            try:
                dec.delimit = {"UV"}
            except Exception:
                pass
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=dec.name)
    final_tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    print(f"[{args.key}] Mesh prepared: H={args.height:.2f}m, tris {orig_tris:,} -> {final_tris:,}")

    # Auto-unwrap & create blank albedo material when input GLB is a pure shape mesh (e.g. Hunyuan3D-2mv /shape_generation)
    if len(body.data.uv_layers) == 0:
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        print(f"[{args.key}] Generated Smart UV Project for untextured shape mesh")
    if len(body.data.materials) == 0 or not any(
        n.type == "TEX_IMAGE" and n.image is not None
        for m in body.data.materials if m and m.use_nodes
        for n in m.node_tree.nodes
    ):
        mat = bpy.data.materials.new(name=f"{args.key}_Mat")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        img = bpy.data.images.new(name="Image_0", width=args.tex_size, height=args.tex_size, alpha=False)
        img.pixels.foreach_set([0.0, 0.0, 0.0, 1.0] * (args.tex_size * args.tex_size))
        img.pack()
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        if bsdf is not None:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        body.data.materials.clear()
        body.data.materials.append(mat)
        print(f"[{args.key}] Created fresh {args.tex_size}px BaseColor material for 4-view projection")

    # 1) Smooth-by-Angle crisp bevel normals (identical to hero.glb)
    if apply_smooth_with_bevel_normals is not None:
        apply_smooth_with_bevel_normals(body, sharp_angle_deg=args.sharp_angle)
    else:
        _fallback_smooth_bevel(body, sharp_angle_deg=args.sharp_angle)

    # 2) Optional 4-view orthographic re-projection (A-pose arm occlusion safe) + Base Color pigment cleanup
    can_project = (
        args.mv_dir
        and not args.no_project
        and project_4view_onto_mesh is not None
        and os.path.isdir(args.mv_dir)
    )
    skip_complex = (
        not args.force_project
        and (args.archetype in SKIP_4VIEW_ARCHETYPES or args.key in SKIP_4VIEW_KEYS)
    )
    if can_project and not skip_complex:
        if len(body.data.uv_layers) > 0 and len(body.data.materials) > 0:
            try:
                project_4view_onto_mesh(
                    body,
                    args.mv_dir,
                    tex_size=args.tex_size,
                    skip_side_arms=True,
                )
                print(f"  + Projected 4-view orthographic art from {args.mv_dir} (skip_side_arms=True)")
            except Exception as exc:
                print(f"  [WARN] 4-view projection skipped ({exc}); keeping Hunyuan3D texture")
    elif can_project and skip_complex:
        print(f"  + Keeping native Hunyuan3D texture for {args.key} ({args.archetype}; pass --force-project to override)")

    # For white-fur jangsanbeom: keep crisp native Hunyuan3D face/mane/body, project side/back stripes onto the
    # rear tail (never front.png!) and lift dark/black underbelly, inner-leg & tail-underside shadows to clean ivory fur.
    if args.key == "jangsanbeom" and len(body.data.uv_layers) > 0 and len(body.data.materials) > 0:
        try:
            from project_mv_carved import _bake_geom_map, _find_base_color_image, _load_view_rgba, _sample_bilinear
            import numpy as np
            from pathlib import Path
            _, base_img = _find_base_color_image(body)
            if base_img is not None:
                sz = base_img.size[0]
                pos = _bake_geom_map(body, "POS", size=sz)
                nrm = _bake_geom_map(body, "NRM", size=sz)
                buf = np.empty(sz * sz * 4, dtype=np.float32)
                base_img.pixels.foreach_get(buf)
                rgba = buf.reshape((sz, sz, 4))
                rgb = rgba[..., :3]
                valid_uv = np.linalg.norm(nrm, axis=-1) > 0.1

                pts = np.array([body.matrix_world @ v.co for v in body.data.vertices], dtype=np.float32)
                xmin, ymin, zmin = pts.min(axis=0)
                xmax, ymax, zmax = pts.max(axis=0)
                dx = max(1e-4, float(xmax - xmin))
                dy = max(1e-4, float(ymax - ymin))
                dz = max(1e-4, float(zmax - zmin))

                # 1) Project crisp white/black tiger stripes from left.png + right.png + back.png onto ONLY the tail zone
                #    (rear 30% of Y length, never front.png so the cyan forehead rune NEVER stamps onto the tail!)
                if args.mv_dir and os.path.isdir(args.mv_dir):
                    mv_p = Path(args.mv_dir)
                    ux_back = (xmax - pos[..., 0]) / dx
                    ux_right = (ymax - pos[..., 1]) / dy
                    ux_left = (pos[..., 1] - ymin) / dy
                    uz = (pos[..., 2] - zmin) / dz
                    # Tail mask: rear portion (y > ymin + 0.68*dy) OR high tail rising behind back (y > ymin + 0.52*dy & z > zmin + 0.62*dz)
                    tail_y = np.clip((pos[..., 1] - (ymin + 0.64 * dy)) / (0.10 * dy), 0.0, 1.0)
                    tail_hi = np.clip((pos[..., 1] - (ymin + 0.48 * dy)) / (0.08 * dy), 0.0, 1.0) * np.clip((pos[..., 2] - (zmin + 0.58 * dz)) / (0.08 * dz), 0.0, 1.0)
                    tail_mask = np.maximum(tail_y, tail_hi) * valid_uv.astype(np.float32)

                    acc_rgb = np.zeros((sz, sz, 3), dtype=np.float32)
                    acc_w = np.zeros((sz, sz, 1), dtype=np.float32)
                    for vname, u_coord, ndot in (
                        ("left",  ux_left,  np.maximum(0.0,  nrm[..., 0])),
                        ("right", ux_right, np.maximum(0.0, -nrm[..., 0])),
                        ("back",  ux_back,  np.maximum(0.0,  nrm[..., 1])),
                    ):
                        vp = mv_p / f"{vname}.png"
                        if not vp.is_file():
                            continue
                        v_rgba, (ix0, ix1, iy0, iy1) = _load_view_rgba(vp)
                        fx = ix0 + u_coord * (ix1 - ix0)
                        fy = iy0 + uz * (iy1 - iy0)
                        samp = _sample_bilinear(v_rgba, fx, fy)
                        # Use looser alpha (>0.35) on thin tail so the entire tail tube gets clean striped paint
                        v_ok = (samp[..., 3:4] > 0.35).astype(np.float32)
                        w = (np.maximum(ndot, 0.15)[..., None] ** 2.0) * v_ok * samp[..., 3:4]
                        acc_rgb += samp[..., :3] * w
                        acc_w += w
                    proj_tail = acc_rgb / np.maximum(acc_w, 1e-6)
                    proj_ok = (acc_w > 0.02).astype(np.float32)
                    # Blend projected stripes onto tail; on occluded front-of-tail pixels that missed side views,
                    # sample pale ivory fur if Hunyuan3D painted them black!
                    t_blend = tail_mask[..., None] * proj_ok
                    rgb = rgb * (1.0 - t_blend) + proj_tail * t_blend
                    tail_lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
                    tail_dark_miss = tail_mask[..., None] * (1.0 - proj_ok) * np.clip((0.30 - tail_lum) / 0.22, 0.0, 1.0)[..., None]
                    tail_ivory = np.array([0.82, 0.81, 0.78], dtype=np.float32)
                    rgb = rgb * (1.0 - tail_dark_miss * 0.92) + tail_ivory * (tail_dark_miss * 0.92)
                    # Neutralize any stray cyan/blue artifact on the tail tube (from Hunyuan3D hallucinating the chest rune)
                    tail_cyan = tail_mask * np.clip(((rgb[..., 2] - rgb[..., 0]) - 0.10) / 0.12, 0.0, 1.0)
                    tl = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None]
                    rgb = rgb * (1.0 - tail_cyan[..., None]) + np.repeat(tl, 3, axis=-1) * tail_cyan[..., None]

                # 2) Downward-facing belly / chest-under / inner-leg / tail-underside faces (nrm.z < -0.10)
                #    where Hunyuan3D painted pitch-black occluded shadow -> lift to warm pale ivory-white tiger belly fur
                lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
                under_w = np.clip((-nrm[..., 2] - 0.08) / 0.32, 0.0, 1.0)
                dark_under = np.clip((0.38 - lum) / 0.26, 0.0, 1.0)
                lift_under = (under_w * dark_under * valid_uv.astype(np.float32))[..., None]
                belly_fur = np.array([0.82, 0.81, 0.79], dtype=np.float32)
                rgb = rgb * (1.0 - lift_under * 0.92) + belly_fur * (lift_under * 0.92)

                # 3) Inner thighs / inner hind legs & lower belly flanks (low z < 0.58 * H, dark shadow < 0.26)
                inward_x = (pos[..., 0] * nrm[..., 0]) < -0.01
                inner_leg = valid_uv & (pos[..., 2] < zmin + 0.58 * dz) & (np.abs(pos[..., 0]) < 0.32 * dx) & inward_x
                lum2 = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
                dark_leg = np.clip((0.30 - lum2) / 0.20, 0.0, 1.0) * inner_leg.astype(np.float32)
                inner_fur = np.array([0.76, 0.75, 0.76], dtype=np.float32)
                rgb = rgb * (1.0 - dark_leg[..., None] * 0.90) + inner_fur * (dark_leg[..., None] * 0.90)

                rgba[..., :3] = np.clip(rgb, 0.0, 1.0)
                base_img.pixels.foreach_set(rgba.ravel())
                base_img.pack()
                print(
                    f"  + Restored striped tail & lifted dark underbelly/inner-leg fur on jangsanbeom "
                    f"(under={(lift_under > 0.2).mean()*100:.1f}%, inner_leg={(dark_leg > 0.2).mean()*100:.1f}%)"
                )
        except Exception as exc:
            print(f"  [WARN] jangsanbeom tail/underside polish skipped ({exc})")
    if args.pigment_clean > 0.0 and clean_pigment_planes is not None:
        try:
            clean_pigment_planes(body, strength=args.pigment_clean, sigma_color=0.11)
        except Exception as exc:
            print(f"  [WARN] Pigment cleanup skipped ({exc})")

    if args.edge_highlight > 0.0 and apply_curvature_edge_highlight is not None and body.data.materials:
        try:
            mat0 = body.data.materials[0]
            bsdf0 = next((n for n in mat0.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if (mat0 and mat0.use_nodes) else None
            if bsdf0 is not None:
                apply_curvature_edge_highlight(body, bsdf0, strength=args.edge_highlight)
        except Exception as exc:
            print(f"  [WARN] Curvature edge highlight skipped ({exc})")

    # 3) Clean tangent-space Normal Map bake from high-poly to decimated low-poly
    if high_obj is not None:
        try:
            bake_clean_normal_map(high_obj, body, f"{args.key}_Normal", size=args.tex_size, strength=0.32)
        except Exception as exc:
            print(f"  [WARN] Normal map bake skipped ({exc})")
        bpy.data.objects.remove(high_obj, do_unlink=True)

    # 4) Matte painterly Principled BSDF (identical to hero.glb)
    if configure_matte_painterly_material is not None:
        configure_matte_painterly_material(body)
    else:
        _fallback_matte_material(body)

    xs = [v.co.x for v in body.data.vertices]
    ys = [v.co.y for v in body.data.vertices]
    zs = [v.co.z for v in body.data.vertices]
    bbox = {
        "min_x": min(xs), "max_x": max(xs), "w": max(xs) - min(xs),
        "min_y": min(ys), "max_y": max(ys), "d": max(ys) - min(ys),
        "min_z": min(zs), "max_z": max(zs), "h": max(zs) - min(zs),
    }

    # Arm span: measure only the hand-to-shoulder band on the front half of the body, so
    # antlers (above), tails/sleeves trailing behind and robe hems (below) don't push the
    # arm bones outward past the real hands. 98th percentile ignores stray spike verts.
    h = bbox["h"]
    band = [v.co for v in body.data.vertices if 0.45 * h <= v.co.z - bbox["min_z"] <= 0.82 * h]
    mid_y = sorted(c.y for c in band)[len(band) // 2] if band else 0.0
    front_x = sorted(abs(c.x) for c in band if c.y <= mid_y)
    bbox["arm_w"] = 2.0 * front_x[int(0.98 * (len(front_x) - 1))] if front_x else bbox["w"]
    print(f"[{args.key}] Arm span {bbox['arm_w']:.2f}m (full bbox width {bbox['w']:.2f}m)")
    return body, bbox


def add_bone(ebones, name, head, tail, parent=None, deform=True):
    b = ebones.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    if (b.tail - b.head).length < 1e-4:
        b.tail = b.head + Vector((0, 0, 0.05))
    b.use_deform = deform
    if parent:
        b.parent = ebones[parent]
    return b


def build_armature(key, archetype, bbox):
    arm_data = bpy.data.armatures.new(f"{key}_Rig")
    arm_obj = bpy.data.objects.new(f"{key}_Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    H = bbox["h"]
    W = bbox["w"]
    AW = bbox["arm_w"]  # torso/arm band width; W stays for wings & quadruped legs
    D = bbox["d"]

    if archetype in ("humanoid", "robe"):
        sh_x = max(0.14 * H, min(0.24 * H, AW * 0.24))
        arm_x = max(sh_x + 0.18 * H, AW * 0.44)
        hip_x = sh_x * 0.48
        add_bone(eb, "root", (0, 0, 0), (0, 0, 0.12 * H), None, deform=False)
        add_bone(eb, "pelvis", (0, 0, 0.50 * H), (0, 0, 0.58 * H), "root")
        add_bone(eb, "spine", (0, 0, 0.58 * H), (0, 0, 0.70 * H), "pelvis")
        add_bone(eb, "chest", (0, 0, 0.70 * H), (0, 0, 0.82 * H), "spine")
        add_bone(eb, "neck", (0, 0, 0.82 * H), (0, 0, 0.87 * H), "chest")
        add_bone(eb, "head", (0, 0, 0.87 * H), (0, 0, 1.00 * H), "neck")
        for s, tag in ((-1, "l"), (1, "r")):
            add_bone(eb, f"upperarm_{tag}", (s * sh_x, 0, 0.79 * H), (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.65 * H), "chest")
            add_bone(eb, f"forearm_{tag}", (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.65 * H), (s * arm_x, 0, 0.51 * H), f"upperarm_{tag}")
            add_bone(eb, f"hand_{tag}", (s * arm_x, 0, 0.51 * H), (s * (arm_x + 0.05 * H), 0, 0.45 * H), f"forearm_{tag}")
            add_bone(eb, f"thigh_{tag}", (s * hip_x, 0, 0.50 * H), (s * hip_x, 0, 0.27 * H), "pelvis")
            add_bone(eb, f"shin_{tag}", (s * hip_x, 0, 0.27 * H), (s * hip_x, 0, 0.05 * H), f"thigh_{tag}")
            add_bone(eb, f"foot_{tag}", (s * hip_x, 0, 0.05 * H), (s * hip_x, -0.09 * H, 0.01 * H), f"shin_{tag}")
        if key == "gumiho_boss":
            # 3-bone fan for the nine tails behind the robe (22 bones total; prevents arm/leg tearing)
            ty = max(0.14 * H, 0.30 * D)
            add_bone(eb, "tail_mid", (0, 0.08 * H, 0.46 * H), (0, ty * 1.45, 0.78 * H), "pelvis")
            add_bone(eb, "tail_l", (-0.08 * H, 0.08 * H, 0.46 * H), (-0.34 * W, ty * 1.30, 0.70 * H), "pelvis")
            add_bone(eb, "tail_r", (0.08 * H, 0.08 * H, 0.46 * H), (0.34 * W, ty * 1.30, 0.70 * H), "pelvis")

    elif archetype == "float":
        sh_x = max(0.13 * H, min(0.22 * H, AW * 0.24))
        arm_x = max(sh_x + 0.18 * H, AW * 0.44)
        add_bone(eb, "root", (0, 0, 0), (0, 0, 0.12 * H), None, deform=False)
        add_bone(eb, "pelvis", (0, 0, 0.50 * H), (0, 0, 0.58 * H), "root")
        add_bone(eb, "skirt_mid", (0, 0, 0.50 * H), (0, 0, 0.26 * H), "pelvis")
        add_bone(eb, "skirt_hem", (0, 0, 0.26 * H), (0, 0, 0.03 * H), "skirt_mid")
        add_bone(eb, "spine", (0, 0, 0.58 * H), (0, 0, 0.71 * H), "pelvis")
        add_bone(eb, "chest", (0, 0, 0.71 * H), (0, 0, 0.83 * H), "spine")
        add_bone(eb, "head", (0, 0, 0.83 * H), (0, 0, 0.99 * H), "chest")
        for s, tag in ((-1, "l"), (1, "r")):
            add_bone(eb, f"upperarm_{tag}", (s * sh_x, 0, 0.79 * H), (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.65 * H), "chest")
            add_bone(eb, f"forearm_{tag}", (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.65 * H), (s * arm_x, 0, 0.51 * H), f"upperarm_{tag}")
            add_bone(eb, f"hand_{tag}", (s * arm_x, 0, 0.51 * H), (s * (arm_x + 0.05 * H), 0, 0.45 * H), f"forearm_{tag}")

    elif archetype == "avian":
        wing_mid = max(0.24 * H, W * 0.28)
        wing_tip = max(0.45 * H, W * 0.48)
        add_bone(eb, "root", (0, 0, 0), (0, 0, 0.10 * H), None, deform=False)
        add_bone(eb, "body", (0, 0, 0.50 * H), (0, -0.05 * H, 0.68 * H), "root")
        add_bone(eb, "head", (0, -0.05 * H, 0.68 * H), (0, -0.14 * H, 0.80 * H), "body")
        add_bone(eb, "tail_1", (0, 0.04 * H, 0.46 * H), (0, 0.14 * H, 0.25 * H), "body")
        add_bone(eb, "tail_2", (0, 0.14 * H, 0.25 * H), (0, 0.22 * H, 0.04 * H), "tail_1")
        for s, tag in ((-1, "l"), (1, "r")):
            add_bone(eb, f"wing_in_{tag}", (s * 0.08 * H, 0, 0.62 * H), (s * wing_mid, 0, 0.76 * H), "body")
            add_bone(eb, f"wing_out_{tag}", (s * wing_mid, 0, 0.76 * H), (s * wing_tip, 0, 0.94 * H), f"wing_in_{tag}")
            add_bone(eb, f"talon_{tag}", (s * 0.07 * H, -0.04 * H, 0.44 * H), (s * 0.08 * H, -0.08 * H, 0.24 * H), "body")

    elif archetype == "serpent":
        sh_x = max(0.14 * H, min(0.24 * H, AW * 0.24))
        arm_x = max(sh_x + 0.18 * H, AW * 0.44)
        add_bone(eb, "root", (0, 0, 0), (0, 0, 0.12 * H), None, deform=False)
        add_bone(eb, "pelvis", (0, 0, 0.48 * H), (0, 0, 0.56 * H), "root")
        add_bone(eb, "tail_1", (0, 0, 0.48 * H), (0, 0.06 * H, 0.34 * H), "pelvis")
        add_bone(eb, "tail_2", (0, 0.06 * H, 0.34 * H), (0, 0.12 * H, 0.18 * H), "tail_1")
        add_bone(eb, "tail_3", (0, 0.12 * H, 0.18 * H), (0, 0.16 * H, 0.04 * H), "tail_2")
        add_bone(eb, "spine", (0, 0, 0.56 * H), (0, 0, 0.69 * H), "pelvis")
        add_bone(eb, "chest", (0, 0, 0.69 * H), (0, 0, 0.80 * H), "spine")
        add_bone(eb, "neck", (0, 0, 0.80 * H), (0, 0, 0.88 * H), "chest")
        add_bone(eb, "head", (0, 0, 0.88 * H), (0, -0.06 * H, 0.99 * H), "neck")
        for s, tag in ((-1, "l"), (1, "r")):
            add_bone(eb, f"upperarm_{tag}", (s * sh_x, 0, 0.77 * H), (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.64 * H), "chest")
            add_bone(eb, f"forearm_{tag}", (s * (sh_x + (arm_x - sh_x) * 0.55), 0, 0.64 * H), (s * arm_x, 0, 0.52 * H), f"upperarm_{tag}")
            add_bone(eb, f"hand_{tag}", (s * arm_x, 0, 0.52 * H), (s * (arm_x + 0.05 * H), 0, 0.47 * H), f"forearm_{tag}")

    elif archetype == "quadruped":
        fy = -max(0.28 * H, D * 0.30)
        by = max(0.28 * H, D * 0.30)
        lx = max(0.14 * H, W * 0.24)
        add_bone(eb, "root", (0, 0, 0), (0, 0, 0.10 * H), None, deform=False)
        add_bone(eb, "spine_mid", (0, 0, 0.60 * H), (0, fy * 0.45, 0.64 * H), "root")
        add_bone(eb, "spine_front", (0, fy * 0.45, 0.64 * H), (0, fy * 0.95, 0.68 * H), "spine_mid")
        add_bone(eb, "neck", (0, fy * 0.95, 0.68 * H), (0, fy * 1.25, 0.78 * H), "spine_front")
        add_bone(eb, "head", (0, fy * 1.25, 0.78 * H), (0, fy * 1.60, 0.76 * H), "neck")
        add_bone(eb, "spine_back", (0, 0, 0.60 * H), (0, by * 0.90, 0.58 * H), "spine_mid")
        add_bone(eb, "tail_1", (0, by * 0.90, 0.58 * H), (0, by * 1.35, 0.40 * H), "spine_back")
        add_bone(eb, "tail_2", (0, by * 1.35, 0.40 * H), (0, by * 1.55, 0.18 * H), "tail_1")
        for s, tag in ((-1, "l"), (1, "r")):
            add_bone(eb, f"leg_f{tag}_up", (s * lx, fy * 0.75, 0.58 * H), (s * lx, fy * 0.75, 0.30 * H), "spine_front")
            add_bone(eb, f"leg_f{tag}_lo", (s * lx, fy * 0.75, 0.30 * H), (s * lx, fy * 0.78, 0.03 * H), f"leg_f{tag}_up")
            add_bone(eb, f"leg_b{tag}_up", (s * lx, by * 0.75, 0.56 * H), (s * lx, by * 0.82, 0.28 * H), "spine_back")
            add_bone(eb, f"leg_b{tag}_lo", (s * lx, by * 0.82, 0.28 * H), (s * lx, by * 0.78, 0.03 * H), f"leg_b{tag}_up")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def fit_arm_bones_to_mesh(body, arm_obj, key, archetype, bbox):
    """Fit upperarm/forearm/hand bones directly onto the sculpted A-pose/T-pose arm centerline."""
    if archetype not in ("humanoid", "robe", "float", "serpent"):
        return

    H = bbox["h"]
    D = bbox["d"]
    verts = [v.co for v in body.data.vertices]
    if not verts:
        return

    def _med_vec(pts):
        return Vector((
            statistics.median(p.x for p in pts),
            statistics.median(p.y for p in pts),
            statistics.median(p.z for p in pts),
        ))

    fitted = {}
    sh_xs = []
    for s, tag in ((-1.0, "l"), (1.0, "r")):
        arm_pts = [
            p for p in verts
            if (p.x * s) >= 0.16 * H and 0.38 * H <= p.z <= 0.85 * H
            and (key != "gumiho_boss" or p.y <= 0.08 * D)
        ]
        if len(arm_pts) < 24:
            continue
        max_ax = max(p.x * s for p in arm_pts)
        sh_x = max(0.14 * H, min(0.22 * H, max_ax * 0.36))
        span = max_ax - sh_x
        if span < 0.12 * H:
            continue

        def _band(f0, f1):
            lo = sh_x + f0 * span
            hi = sh_x + f1 * span
            return [p for p in arm_pts if lo <= (p.x * s) <= hi]

        sh_band = _band(0.00, 0.24)
        el_band = _band(0.42, 0.58)
        palm_lo = max_ax - min(0.095, 0.20 * span)
        palm_hi = max_ax - 0.012
        palm_band = [p for p in arm_pts if palm_lo <= (p.x * s) <= palm_hi]
        if len(palm_band) < 6:
            palm_band = _band(0.78, 0.96)
        if len(sh_band) < 4 or len(el_band) < 4 or len(palm_band) < 4:
            continue

        sh_m = _med_vec(sh_band)
        el_m = _med_vec(el_band)
        pa_m = _med_vec(palm_band)

        sh = Vector((
            s * sh_x,
            max(-0.10 * H, min(0.10 * H, sh_m.y)),
            max(0.73 * H, min(0.82 * H, sh_m.z + 0.025 * H)),
        ))
        el = Vector((
            el_m.x,
            max(-0.16 * H, min(0.16 * H, el_m.y)),
            max(0.52 * H, min(0.76 * H, el_m.z)),
        ))
        pa = Vector((
            pa_m.x,
            max(-0.20 * H, min(0.20 * H, pa_m.y)),
            max(0.38 * H, min(0.74 * H, pa_m.z)),
        ))
        fdir = pa - el
        if fdir.length < 1e-4:
            fdir = Vector((s, 0.0, -0.3))
        fdir.normalize()
        ha_tail = pa + fdir * (0.045 * H)
        fitted[tag] = (sh, el, pa, ha_tail)
        sh_xs.append(sh_x)

    if not fitted:
        return

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_obj.data.edit_bones
    try:
        for tag, (sh, el, pa, ha_tail) in fitted.items():
            b_up = eb.get(f"upperarm_{tag}")
            b_fo = eb.get(f"forearm_{tag}")
            b_ha = eb.get(f"hand_{tag}")
            if b_up is not None:
                b_up.head = sh
                b_up.tail = el
            if b_fo is not None:
                b_fo.head = el
                b_fo.tail = pa
            if b_ha is not None:
                b_ha.head = pa
                b_ha.tail = ha_tail
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    avg_sh = sum(sh_xs) / len(sh_xs)
    lp = fitted["l"][2] if "l" in fitted else None
    rp = fitted["r"][2] if "r" in fitted else None
    ls = f"({lp.x:+.3f},{lp.y:+.3f},{lp.z:+.3f})" if lp else "skip"
    rs = f"({rp.x:+.3f},{rp.y:+.3f},{rp.z:+.3f})" if rp else "skip"
    print(f"  + [FitArms] {key}: sh_x={avg_sh:.3f}, L_palm={ls}, R_palm={rs}")


def point_seg_dist(p, a, b):
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length


def _try_welded_bone_heat(body, arm_obj):
    """Run Blender Bone Heat on a temporary welded copy (fixing glTF UV-split seams),
    then Data-Transfer vertex weights back onto the UV-intact original mesh."""
    proxy = body.copy()
    proxy.data = body.data.copy()
    proxy.name = f"{body.name}_HeatProxy"
    bpy.context.collection.objects.link(proxy)

    bm = bmesh.new()
    bm.from_mesh(proxy.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0006)
    bm.to_mesh(proxy.data)
    bm.free()
    proxy.data.update()

    # Scale proxy + armature 10x during ARMATURE_AUTO so Blender's Bone Heat solver never fails on metric scale
    proxy.scale = (10.0, 10.0, 10.0)
    arm_obj.scale = (10.0, 10.0, 10.0)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    heat_ok = False
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        weighted = sum(1 for v in proxy.data.vertices if sum(g.weight for g in v.groups) > 1e-4)
        heat_ok = weighted > 0.5 * max(1, len(proxy.data.vertices))
    except Exception:
        heat_ok = False

    arm_obj.scale = (1.0, 1.0, 1.0)
    proxy.parent = None
    proxy.matrix_world.identity()
    bpy.context.view_layer.update()

    if heat_ok:
        # Ensure original body has armature parent + matching vertex groups, then transfer
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.object.parent_set(type="ARMATURE_NAME")
        for vg in proxy.vertex_groups:
            if vg.name not in body.vertex_groups:
                body.vertex_groups.new(name=vg.name)

        dt = body.modifiers.new("HeatWeightTransfer", "DATA_TRANSFER")
        dt.object = proxy
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "NEAREST"
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=dt.name)

    bpy.data.objects.remove(proxy, do_unlink=True)
    return heat_ok


def skin_mesh_to_armature(body, arm_obj, key, archetype, bbox):
    heat_ok = _try_welded_bone_heat(body, arm_obj)
    if not heat_ok:
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except Exception:
            bpy.ops.object.parent_set(type="ARMATURE_NAME")

    deform_bones = [(b.name, b.head_local.copy(), b.tail_local.copy())
                    for b in arm_obj.data.bones if b.use_deform]
    for bname, _, _ in deform_bones:
        if bname not in body.vertex_groups:
            body.vertex_groups.new(name=bname)

    unweighted = 0
    sharpness = 2.6 if archetype == "robe" else 3.8
    for v in body.data.vertices:
        total = sum(g.weight for g in v.groups)
        if total < 1e-4:
            unweighted += 1
            dists = [(bname, point_seg_dist(v.co, a, b)) for bname, a, b in deform_bones]
            dists.sort(key=lambda it: it[1])
            top = dists[:3]
            raw = [(bn, 1.0 / ((d + 0.035) ** sharpness)) for bn, d in top]
            s = sum(w for _, w in raw) or 1.0
            for bn, w in raw:
                body.vertex_groups[bn].add([v.index], w / s, "REPLACE")

    # Smooth weights before rigid overrides
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    iters = 6 if archetype in ("robe", "float") else 3
    try:
        bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.55, repeat=iters)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    except Exception:
        pass
    bpy.ops.object.mode_set(mode="OBJECT")

    # Specialized anatomical locks to prevent tail tearing & horn/antler scattering
    H = bbox["h"]
    D = bbox["d"]
    min_z = bbox["min_z"]

    def _is_gumiho_tail(co):
        if key != "gumiho_boss":
            return False
        return (
            (co.y > 0.04 * D and 0.08 * H <= co.z <= 0.99 * H)
            or (abs(co.x) > 0.14 * H and co.y > 0.005 * D and 0.14 * H <= co.z <= 0.99 * H)
            or (abs(co.x) > 0.13 * H and co.z > min_z + 0.85 * H)
        )

    # Helper to clamp a vertex to top-4 normalized bone weights
    def _set_vertex_top4(vidx, weight_dict):
        items = [(gi, w) for gi, w in weight_dict.items() if w > 1e-5]
        items.sort(key=lambda kv: kv[1], reverse=True)
        top4 = items[:4]
        tot = sum(w for _, w in top4)
        v = body.data.vertices[vidx]
        for g in list(v.groups):
            body.vertex_groups[g.group].remove([vidx])
        if tot > 1e-6:
            for gi, w in top4:
                body.vertex_groups[gi].add([vidx], w / tot, "REPLACE")

    sh_x_est = 0.18 * H
    up_r = arm_obj.data.bones.get("upperarm_r")
    if up_r is not None:
        sh_x_est = max(0.12 * H, abs(up_r.head_local.x))

    tail_bones_g = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones
        if b.name in ("tail_mid", "tail_l", "tail_r")
    ]
    if key == "gumiho_boss" and tail_bones_g and "tail_mid" in body.vertex_groups:
        tail_locked = 0
        for v in body.data.vertices:
            if _is_gumiho_tail(v.co):
                wdict = {}
                for bn, a, b in tail_bones_g:
                    vg = body.vertex_groups.get(bn)
                    if vg is not None:
                        wdict[vg.index] = 1.0 / ((point_seg_dist(v.co, a, b) + 0.04) ** 2.8)
                _set_vertex_top4(v.index, wdict)
                tail_locked += 1
        print(f"  + Isolated Gumiho tail fan vertices ({tail_locked} verts -> tail_mid/l/r)")

    # Distance-based & anatomical arm vs torso/skirt/leg/tail isolation
    # NOTE: rig_eastern_monster.py places _l bones on -X and _r bones on +X!
    if archetype in ("humanoid", "robe", "float", "serpent"):
        arm_bone_names = ("upperarm_l", "forearm_l", "hand_l", "upperarm_r", "forearm_r", "hand_r")
        leg_bone_names = ("thigh_l", "thigh_r", "shin_l", "shin_r", "foot_l", "foot_r")
        body_bone_names = (
            "pelvis", "spine", "chest",
            *leg_bone_names,
            "skirt_mid", "skirt_hem",
            "tail_mid", "tail_l", "tail_r", "tail_1", "tail_2", "tail_3",
        )
        arm_l_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.name in ("upperarm_l", "forearm_l", "hand_l")]
        arm_r_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.name in ("upperarm_r", "forearm_r", "hand_r")]
        body_bone_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.name in body_bone_names]
        arm_groups = {vg.index for vg in body.vertex_groups if vg.name in arm_bone_names}
        leg_groups = {vg.index for vg in body.vertex_groups if vg.name in leg_bone_names}
        body_groups = {vg.index for vg in body.vertex_groups if vg.name in body_bone_names}
        pelvis_vg = body.vertex_groups.get("pelvis")
        spine_vg = body.vertex_groups.get("spine") or pelvis_vg
        chest_vg = body.vertex_groups.get("chest") or spine_vg
        neck_vg = body.vertex_groups.get("neck") or chest_vg
        head_vg = body.vertex_groups.get("head") or neck_vg
        thigh_l_vg = body.vertex_groups.get("thigh_l")
        thigh_r_vg = body.vertex_groups.get("thigh_r")

        def _same_side_arm_weights(co):
            segs = arm_r_segs if co.x >= 0.0 else arm_l_segs
            wdict = {}
            for bn, a, b in segs:
                vg = body.vertex_groups.get(bn)
                if vg is not None:
                    d = point_seg_dist(co, a, b)
                    wdict[vg.index] = 1.0 / ((d + 0.05) ** 2.6)
            return wdict

        def _torso_fallback_vg(z_rel, vx):
            if z_rel < 0.46 and abs(vx) <= sh_x_est * 1.15 and thigh_l_vg and thigh_r_vg:
                return thigh_r_vg if vx >= 0.0 else thigh_l_vg
            if z_rel < 0.56:
                return pelvis_vg
            if z_rel < 0.70:
                return spine_vg
            if z_rel < 0.84:
                return chest_vg
            return head_vg

        # Dynamic arm floor & rear-cape Y bound from fitted arm bones
        outer_arm_segs = [(n, a, b) for n, a, b in (arm_l_segs + arm_r_segs) if n.startswith(("forearm_", "hand_"))]
        arm_all_segs = arm_l_segs + arm_r_segs
        palm_zs = [arm_obj.data.bones[bn].head_local.z for bn in ("hand_l", "hand_r") if bn in arm_obj.data.bones]
        min_palm_z_rel = ((min(palm_zs) - min_z) / max(1e-4, H)) if palm_zs else 0.42
        arm_ys = [
            arm_obj.data.bones[bn].head_local.y
            for bn in ("upperarm_l", "upperarm_r", "forearm_l", "forearm_r", "hand_l", "hand_r")
            if bn in arm_obj.data.bones
        ]
        arm_max_y = max(arm_ys) if arm_ys else 0.0
        outer_arm_ys = [
            arm_obj.data.bones[bn].head_local.y
            for bn in ("forearm_l", "forearm_r", "hand_l", "hand_r")
            if bn in arm_obj.data.bones
        ]
        outer_arm_y = max(outer_arm_ys) if outer_arm_ys else arm_max_y
        if key == "gumiho_boss":
            z_min_arm = 0.47
        elif key == "gate_wraith_midboss":
            z_min_arm = 0.30
        else:
            z_min_arm = max(0.35, min(0.45, min_palm_z_rel - 0.055))
        cape_y_limit = 0.005 * D if key == "gumiho_boss" else max(0.0, outer_arm_y) + 0.052 * H

        def _dist_outer_arm(co):
            return min((point_seg_dist(co, a, b) for _, a, b in outer_arm_segs), default=99.0)

        def _dist_all_arm(co):
            return min((point_seg_dist(co, a, b) for _, a, b in arm_all_segs), default=99.0)

        from collections import deque
        n_v = len(body.data.vertices)
        adj = [[] for _ in range(n_v)]
        for e in body.data.edges:
            a_i, b_i = e.vertices[0], e.vertices[1]
            adj[a_i].append(b_i)
            adj[b_i].append(a_i)

        skirt_connected = set()
        _sq = deque()
        for v in body.data.vertices:
            if _is_gumiho_tail(v.co):
                continue
            if ((v.co.z - min_z) / max(1e-4, H)) < 0.30:
                skirt_connected.add(v.index)
                _sq.append(v.index)
        while _sq:
            ui = _sq.popleft()
            for ni in adj[ui]:
                if ni in skirt_connected:
                    continue
                cn = body.data.vertices[ni].co
                if _is_gumiho_tail(cn):
                    continue
                if ((cn.z - min_z) / max(1e-4, H)) < 0.46 and _dist_all_arm(cn) >= 0.068 * H:
                    skirt_connected.add(ni)
                    _sq.append(ni)

        midline_bridge_verts = set()
        for e in body.data.edges:
            a_i, b_i = e.vertices[0], e.vertices[1]
            ca, cb = body.data.vertices[a_i].co, body.data.vertices[b_i].co
            if (
                ca.x * cb.x <= 0.0
                and (ca - cb).length < 0.15 * H
                and ((ca.z - min_z) / max(1e-4, H)) < 0.45
                and ((cb.z - min_z) / max(1e-4, H)) < 0.45
            ):
                midline_bridge_verts.add(a_i)
                midline_bridge_verts.add(b_i)
        _frontier = set(midline_bridge_verts)
        for _ in range(2):
            _nxt = set()
            for ui in _frontier:
                for ni in adj[ui]:
                    if ni not in midline_bridge_verts:
                        cn = body.data.vertices[ni].co
                        if abs(cn.x) < 0.11 * H and ((cn.z - min_z) / max(1e-4, H)) < 0.45:
                            midline_bridge_verts.add(ni)
                            _nxt.add(ni)
            _frontier = _nxt

        def _in_outer_arm_zone(co, z_rel, d_outer=None, vi=None):
            if (vi is not None and vi in skirt_connected) or _is_gumiho_tail(co) or co.y > cape_y_limit or z_rel > 0.85:
                return False
            d_o = d_outer if d_outer is not None else _dist_outer_arm(co)
            return (
                (abs(co.x) > sh_x_est + 0.04 * H and z_rel >= z_min_arm)
                or (d_o < 0.095 * H and abs(co.x) > sh_x_est)
            )

        # 1) Hard anatomical caps: preserve wide-stance boots below 0.36*H; protect rear capes; no arms above 0.85*H
        cap_leg = 0
        cap_arm_top = 0
        cleaned_body = 0
        cleaned_arm = 0
        for v in body.data.vertices:
            if _is_gumiho_tail(v.co):
                continue
            z_rel = (v.co.z - min_z) / max(1e-4, H)
            d_outer = _dist_outer_arm(v.co)
            d_all_arm = _dist_all_arm(v.co)
            wmap = {g.group: g.weight for g in v.groups if g.weight > 1e-4}
            changed = False

            # Cap leg bones strictly above pelvis or high wide sleeves (never strip boots/toes below 0.36*H)
            if (z_rel > 0.50 or (z_rel > 0.36 and abs(v.co.x) > sh_x_est * 1.15)) and any(gi in leg_groups for gi in wmap):
                rem = sum(w for gi, w in wmap.items() if gi in leg_groups)
                wmap = {gi: w for gi, w in wmap.items() if gi not in leg_groups}
                if _in_outer_arm_zone(v.co, z_rel, d_outer, v.index):
                    for gi, w in _same_side_arm_weights(v.co).items():
                        wmap[gi] = wmap.get(gi, 0.0) + w * rem
                else:
                    fb = _torso_fallback_vg(max(0.50, z_rel), v.co.x)
                    if fb is not None:
                        wmap[fb.index] = wmap.get(fb.index, 0.0) + rem
                cap_leg += 1
                changed = True

            # Cap arm bones strictly below head/ears zone (z_rel <= 0.85)
            if z_rel > 0.85 and any(gi in arm_groups for gi in wmap):
                rem = sum(w for gi, w in wmap.items() if gi in arm_groups)
                wmap = {gi: w for gi, w in wmap.items() if gi not in arm_groups}
                if key == "gumiho_boss" and tail_bones_g and (abs(v.co.x) > 0.13 * H or v.co.y > 0.03 * D):
                    for bn, a, b in tail_bones_g:
                        vg = body.vertex_groups.get(bn)
                        if vg is not None:
                            wmap[vg.index] = wmap.get(vg.index, 0.0) + 1.0 / ((point_seg_dist(v.co, a, b) + 0.04) ** 2.8)
                elif head_vg is not None:
                    wmap[head_vg.index] = wmap.get(head_vg.index, 0.0) + rem
                cap_arm_top += 1
                changed = True

            # Outer arm & hanging sleeve zone: 100% same-side arm chain (rear capes excluded)
            if _in_outer_arm_zone(v.co, z_rel, d_outer, v.index):
                if any(gi in body_groups for gi in wmap):
                    wmap = {gi: w for gi, w in wmap.items() if gi not in body_groups}
                    if not wmap:
                        wmap = _same_side_arm_weights(v.co)
                    cleaned_arm += 1
                    changed = True
            # Core torso / lower skirt hem / rear cape zone: strip arm leaks
            elif (
                v.index in skirt_connected
                or abs(v.co.x) < sh_x_est - 0.02 * H
                or (z_rel < z_min_arm and d_outer >= 0.11 * H)
                or (v.co.y > cape_y_limit and z_rel < 0.72 and d_all_arm >= 0.08 * H)
            ) and z_rel <= 0.85:
                if any(gi in arm_groups for gi in wmap):
                    wmap = {gi: w for gi, w in wmap.items() if gi not in arm_groups}
                    if not wmap:
                        fb = _torso_fallback_vg(z_rel if z_rel <= 0.46 else max(0.50, z_rel), v.co.x)
                        if fb is not None:
                            wmap[fb.index] = 1.0
                    cleaned_body += 1
                    changed = True

            if changed:
                _set_vertex_top4(v.index, wmap)

        print(
            f"  + Isolated arm/body weights (z_min_arm={z_min_arm:.2f}, cape_y={cape_y_limit:+.2f}, "
            f"cap_leg={cap_leg}, cap_arm_top={cap_arm_top}, body_cleaned={cleaned_body}, arm_cleaned={cleaned_arm})"
        )

        # 2) Strict opposite-side L/R strip (_l sits on -X, _r sits on +X)
        left_groups = {vg.index for vg in body.vertex_groups if vg.name.endswith("_l")}
        right_groups = {vg.index for vg in body.vertex_groups if vg.name.endswith("_r")}
        same_l_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.use_deform and not b.name.endswith("_r")]
        same_r_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.use_deform and not b.name.endswith("_l")]
        lr_cleaned = 0
        for v in body.data.vertices:
            if v.co.x > 0.02 * H:
                bad_groups = left_groups
                segs = same_r_segs
            elif v.co.x < -0.02 * H:
                bad_groups = right_groups
                segs = same_l_segs
            else:
                continue
            z_rel = (v.co.z - min_z) / max(1e-4, H)
            if (v.index in midline_bridge_verts) or (archetype == "robe" and z_rel < 0.45 and abs(v.co.x) < 0.09 * H):
                bad_groups = bad_groups - leg_groups
            if any(g.group in bad_groups and g.weight > 1e-4 for g in v.groups):
                kept = {g.group: g.weight for g in v.groups if g.group not in bad_groups and g.weight > 1e-4}
                if not kept and segs:
                    cands = [it for it in segs if not ((z_rel > 0.50 or (z_rel > 0.36 and abs(v.co.x) > sh_x_est * 1.15)) and it[0] in leg_bone_names)]
                    cands = [it for it in cands if not (z_rel > 0.85 and it[0] in arm_bone_names)] or segs
                    best_bn = min(cands, key=lambda it: point_seg_dist(v.co, it[1], it[2]))[0]
                    best_vg = body.vertex_groups.get(best_bn)
                    if best_vg is not None:
                        kept[best_vg.index] = 1.0
                _set_vertex_top4(v.index, kept)
                lr_cleaned += 1
        print(f"  + Stripped opposite-side L/R leaks ({lr_cleaned} verts)")

        # 3) Guaranteed palm skinning so sculpted hands always follow hand_l/hand_r firmly
        palm_fixed = 0
        for sgn, tag in ((-1.0, "l"), (1.0, "r")):
            hb = arm_obj.data.bones.get(f"hand_{tag}")
            hvg = body.vertex_groups.get(f"hand_{tag}")
            fvg = body.vertex_groups.get(f"forearm_{tag}")
            if hb is None or hvg is None:
                continue
            ha, hb_t = hb.head_local.copy(), hb.tail_local.copy()
            r_palm = 0.065 * H
            for v in body.data.vertices:
                if (v.co.x * sgn) <= 0.05 * H or _is_gumiho_tail(v.co):
                    continue
                d_h = point_seg_dist(v.co, ha, hb_t)
                if d_h > r_palm:
                    continue
                d_b = min((point_seg_dist(v.co, a, b) for _, a, b in body_bone_segs), default=99.0)
                if d_h >= d_b:
                    continue
                t = max(0.0, min(1.0, 1.0 - d_h / r_palm))
                hw = 0.50 + 0.50 * t
                cur_hw = 0.0
                for g in v.groups:
                    if g.group == hvg.index:
                        cur_hw = g.weight
                        break
                if cur_hw < hw - 0.02:
                    kept = {hvg.index: hw}
                    if fvg is not None and (1.0 - hw) > 1e-4:
                        kept[fvg.index] = 1.0 - hw
                    _set_vertex_top4(v.index, kept)
                    palm_fixed += 1
        print(f"  + Guaranteed palm skinning ({palm_fixed} hand verts reinforced)")

        # 4) 4-pass topological 1-ring diffusion on the shoulder/armpit/sleeve transition band
        band_verts = []
        for v in body.data.vertices:
            if not adj[v.index] or _is_gumiho_tail(v.co):
                continue
            z_rel = (v.co.z - min_z) / max(1e-4, H)
            ax = abs(v.co.x)
            if (
                ((sh_x_est - 0.06 * H) <= ax <= (sh_x_est + 0.08 * H) and 0.26 <= z_rel <= 0.84)
                or (abs(z_rel - z_min_arm) <= 0.06 and ax > sh_x_est - 0.04 * H and v.co.y <= cape_y_limit + 0.08 * H)
                or (abs(v.co.y - cape_y_limit) <= 0.06 * H and 0.25 <= z_rel <= 0.75 and ax > sh_x_est - 0.04 * H)
                or (archetype == "robe" and z_rel < 0.45 and ax < 0.10 * H)
                or (v.index in midline_bridge_verts)
            ):
                band_verts.append(v.index)
        vg_names_all = {vg.index: vg.name for vg in body.vertex_groups}
        for _ in range(4):
            snap = [{g.group: g.weight for g in body.data.vertices[vi].groups if g.weight > 1e-5} for vi in range(n_v)]
            updates = {}
            for vi in band_verts:
                co = body.data.vertices[vi].co
                z_rel = (co.z - min_z) / max(1e-4, H)
                bad_suf = "_l" if co.x > 0.02 * H else ("_r" if co.x < -0.02 * H else "")
                robe_mid = (vi in midline_bridge_verts) or (archetype == "robe" and z_rel < 0.45 and abs(co.x) < 0.10 * H)
                acc = {}
                for ni in adj[vi]:
                    if _is_gumiho_tail(body.data.vertices[ni].co):
                        continue
                    for gi, w in snap[ni].items():
                        gnm = vg_names_all.get(gi, "")
                        if bad_suf and gnm.endswith(bad_suf) and not (robe_mid and gnm in leg_bone_names):
                            continue
                        if (z_rel > 0.50 or (z_rel > 0.36 and abs(co.x) > sh_x_est * 1.15)) and gnm in leg_bone_names:
                            continue
                        if z_rel > 0.85 and gnm in arm_bone_names:
                            continue
                        acc[gi] = acc.get(gi, 0.0) + w
                if not acc:
                    continue
                acc_sum = sum(acc.values())
                cur = snap[vi]
                blended = {}
                for gi in set(cur.keys()) | set(acc.keys()):
                    gnm = vg_names_all.get(gi, "")
                    if bad_suf and gnm.endswith(bad_suf) and not (robe_mid and gnm in leg_bone_names):
                        continue
                    if (z_rel > 0.50 or (z_rel > 0.36 and abs(co.x) > sh_x_est * 1.15)) and gnm in leg_bone_names:
                        continue
                    if z_rel > 0.85 and gnm in arm_bone_names:
                        continue
                    blended[gi] = 0.45 * cur.get(gi, 0.0) + 0.55 * (acc.get(gi, 0.0) / acc_sum)
                if blended:
                    updates[vi] = blended
            for vi, bm_w in updates.items():
                _set_vertex_top4(vi, bm_w)
        print(f"  + Diffused shoulder/armpit transition band (4 passes, {len(band_verts)} verts)")

    # Final global Top-4 bone influence clamp + normalization
    for v in body.data.vertices:
        wmap = {g.group: g.weight for g in v.groups if g.weight > 1e-5}
        if len(wmap) > 4 or abs(sum(wmap.values()) - 1.0) > 1e-3:
            _set_vertex_top4(v.index, wmap)

    if key in HEAD_LOCK_KEYS and "head" in body.vertex_groups:
        z_cut = 0.87 * H
        head_locked = 0
        for v in body.data.vertices:
            if _is_gumiho_tail(v.co):
                continue
            if v.co.z >= z_cut:
                for vg in list(body.vertex_groups):
                    vg.remove([v.index])
                body.vertex_groups["head"].add([v.index], 1.0, "REPLACE")
                head_locked += 1
        print(f"  + Locked horns/crown/hat vertices ({head_locked} verts -> head)")

    print(
        f"  + Skinned ({archetype}, {len(deform_bones)} deform bones, "
        f"welded_heat={heat_ok}, fallback_verts={unweighted}, smooth_iters={iters})"
    )


def heal_boss_pose_spikes(body, arm_obj, key, archetype, bbox):
    """Stress-test extreme Cast/Slam/Attack poses and heal stretched spike vertices."""
    if archetype not in ("humanoid", "robe", "float", "serpent"):
        return

    H = bbox["h"]
    D = bbox["d"]
    min_z = bbox["min_z"]
    me = body.data
    n_verts = len(me.vertices)
    if n_verts == 0:
        return

    sh_x_est = 0.18 * H
    up_r = arm_obj.data.bones.get("upperarm_r")
    if up_r is not None:
        sh_x_est = max(0.12 * H, abs(up_r.head_local.x))

    def _is_gumiho_tail(co):
        if key != "gumiho_boss":
            return False
        return (
            (co.y > 0.04 * D and 0.08 * H <= co.z <= 0.99 * H)
            or (abs(co.x) > 0.14 * H and co.y > 0.005 * D and 0.14 * H <= co.z <= 0.99 * H)
            or (abs(co.x) > 0.13 * H and co.z > min_z + 0.85 * H)
        )

    adj = [[] for _ in range(n_verts)]
    rest_edges = []
    for e in me.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b)
        adj[b].append(a)
        rl = (me.vertices[a].co - me.vertices[b].co).length
        if rl >= 0.005:
            rest_edges.append((a, b, rl))

    stress_poses = [
        (
            {
                "upperarm_r": (-92, 14, 30), "forearm_r": (-46, 0, 0),
                "upperarm_l": (-90, -14, -30), "forearm_l": (-48, 0, 0),
                "chest": (-16, 0, 0),
            },
            {"pelvis": (0.0, 0.0, -0.06 * H)},
        ),
        (
            {
                "upperarm_r": (-86, 26, 38), "forearm_r": (-50, 0, 0),
                "upperarm_l": (-30, -18, -12), "chest": (-12, 22, 0),
                "thigh_l": (-24, 0, 0), "shin_l": (40, 0, 0),
            },
            {},
        ),
        (
            {
                "upperarm_r": (48, -44, -20), "forearm_r": (-20, 0, 0),
                "upperarm_l": (-45, 22, -24), "chest": (18, -22, 0),
            },
            {},
        ),
        (
            {
                "thigh_l": (32, 0, 0), "shin_l": (-40, 0, 0),
                "thigh_r": (-28, 0, 0), "shin_r": (-15, 0, 0),
                "upperarm_l": (-22, 0, -10), "upperarm_r": (24, 0, 10),
            },
            {},
        ),
    ]

    arm_bone_names = ("upperarm_l", "forearm_l", "hand_l", "upperarm_r", "forearm_r", "hand_r")
    leg_bone_names = ("thigh_l", "thigh_r", "shin_l", "shin_r", "foot_l", "foot_r")
    body_bone_names = (
        "pelvis", "spine", "chest",
        *leg_bone_names,
        "skirt_mid", "skirt_hem",
        "tail_mid", "tail_l", "tail_r", "tail_1", "tail_2", "tail_3",
    )
    deform_segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_obj.data.bones if b.use_deform]
    arm_segs = [(n, a, b) for n, a, b in deform_segs if n in arm_bone_names]
    body_segs = [(n, a, b) for n, a, b in deform_segs if n in body_bone_names]
    tail_segs = [(n, a, b) for n, a, b in deform_segs if n in ("tail_mid", "tail_l", "tail_r")]
    vg_name_by_idx = {vg.index: vg.name for vg in body.vertex_groups}

    outer_arm_segs_h = [(n, a, b) for n, a, b in arm_segs if n.startswith(("forearm_", "hand_"))]
    palm_zs = [arm_obj.data.bones[bn].head_local.z for bn in ("hand_l", "hand_r") if bn in arm_obj.data.bones]
    min_palm_z_rel = ((min(palm_zs) - min_z) / max(1e-4, H)) if palm_zs else 0.42
    arm_ys = [
        arm_obj.data.bones[bn].head_local.y
        for bn in ("upperarm_l", "upperarm_r", "forearm_l", "forearm_r", "hand_l", "hand_r")
        if bn in arm_obj.data.bones
    ]
    arm_max_y = max(arm_ys) if arm_ys else 0.0
    outer_arm_ys_h = [
        arm_obj.data.bones[bn].head_local.y
        for bn in ("forearm_l", "forearm_r", "hand_l", "hand_r")
        if bn in arm_obj.data.bones
    ]
    outer_arm_y_h = max(outer_arm_ys_h) if outer_arm_ys_h else arm_max_y
    if key == "gumiho_boss":
        z_min_arm_h = 0.47
    elif key == "gate_wraith_midboss":
        z_min_arm_h = 0.30
    else:
        z_min_arm_h = max(0.35, min(0.45, min_palm_z_rel - 0.055))
    cape_y_limit_h = 0.005 * D if key == "gumiho_boss" else max(0.0, outer_arm_y_h) + 0.052 * H

    from collections import deque
    skirt_connected_h = set()
    _sq_h = deque()
    for vi_h, v_h in enumerate(me.vertices):
        if _is_gumiho_tail(v_h.co):
            continue
        if ((v_h.co.z - min_z) / max(1e-4, H)) < 0.30:
            skirt_connected_h.add(vi_h)
            _sq_h.append(vi_h)
    while _sq_h:
        ui_h = _sq_h.popleft()
        for ni_h in adj[ui_h]:
            if ni_h in skirt_connected_h:
                continue
            cn_h = me.vertices[ni_h].co
            if _is_gumiho_tail(cn_h):
                continue
            d_all_h = min((point_seg_dist(cn_h, a, b) for _, a, b in arm_segs), default=99.0)
            if ((cn_h.z - min_z) / max(1e-4, H)) < 0.46 and d_all_h >= 0.068 * H:
                skirt_connected_h.add(ni_h)
                _sq_h.append(ni_h)

    midline_bridge_h = set()
    for e_h in me.edges:
        a_h, b_h = e_h.vertices[0], e_h.vertices[1]
        ca_h, cb_h = me.vertices[a_h].co, me.vertices[b_h].co
        if (
            ca_h.x * cb_h.x <= 0.0
            and (ca_h - cb_h).length < 0.15 * H
            and ((ca_h.z - min_z) / max(1e-4, H)) < 0.45
            and ((cb_h.z - min_z) / max(1e-4, H)) < 0.45
        ):
            midline_bridge_h.add(a_h)
            midline_bridge_h.add(b_h)
    _fr_h = set(midline_bridge_h)
    for _ in range(2):
        _nx_h = set()
        for ui_h in _fr_h:
            for ni_h in adj[ui_h]:
                if ni_h not in midline_bridge_h:
                    cn_h = me.vertices[ni_h].co
                    if abs(cn_h.x) < 0.11 * H and ((cn_h.z - min_z) / max(1e-4, H)) < 0.45:
                        midline_bridge_h.add(ni_h)
                        _nx_h.add(ni_h)
        _fr_h = _nx_h

    def _in_outer_arm_zone_h(co, z_rel, d_outer, vi=None):
        if (vi is not None and vi in skirt_connected_h) or _is_gumiho_tail(co) or co.y > cape_y_limit_h or z_rel > 0.85:
            return False
        return (abs(co.x) > sh_x_est + 0.04 * H and z_rel >= z_min_arm_h) or (d_outer < 0.095 * H and abs(co.x) > sh_x_est)

    def _allowed_bone(gnm, co, z_rel, bad_suf, d_outer, d_all_arm, vi):
        robe_mid = (vi in midline_bridge_h) or (archetype == "robe" and z_rel < 0.45 and abs(co.x) < 0.10 * H)
        if bad_suf and gnm.endswith(bad_suf) and not (robe_mid and gnm in leg_bone_names):
            return False
        if vi in skirt_connected_h and gnm in arm_bone_names:
            return False
        if (z_rel > 0.50 or (z_rel > 0.36 and abs(co.x) > sh_x_est * 1.15)) and gnm in leg_bone_names:
            return False
        if (z_rel > 0.85 or _is_gumiho_tail(co)) and gnm in arm_bone_names:
            return False
        if (not _is_gumiho_tail(co)) and gnm in body_bone_names and (
            (d_outer < 0.055 * H and abs(co.x) > sh_x_est and co.y <= cape_y_limit_h)
            or (abs(co.x) > sh_x_est + 0.09 * H and z_min_arm_h + 0.06 <= z_rel <= 0.85 and co.y <= cape_y_limit_h - 0.04 * H)
        ):
            return False
        if (not _is_gumiho_tail(co)) and gnm in arm_bone_names and (
            (z_rel < z_min_arm_h - 0.09 and d_outer >= 0.12 * H)
            or (co.y > cape_y_limit_h + 0.05 * H and z_rel < 0.72 and d_all_arm >= 0.09 * H)
        ):
            return False
        return True

    def _reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)
            pb.matrix_basis.identity()
        bpy.context.view_layer.update()

    def _apply_pose(rot_map, loc_map):
        _reset_pose()
        for pb in arm_obj.pose.bones:
            if pb.name in rot_map:
                rx, ry, rz = rot_map[pb.name]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
            if pb.name in loc_map:
                pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(loc_map[pb.name])
        bpy.context.view_layer.update()

    def _set_v_top4(vi, wmap):
        items = [(gi, w) for gi, w in wmap.items() if w > 1e-5]
        items.sort(key=lambda kv: kv[1], reverse=True)
        top4 = items[:4]
        tot = sum(w for _, w in top4)
        for g in list(me.vertices[vi].groups):
            body.vertex_groups[g.group].remove([vi])
        if tot > 1e-6:
            for gi, w in top4:
                body.vertex_groups[gi].add([vi], w / tot, "REPLACE")

    if arm_obj.animation_data:
        arm_obj.animation_data.action = None

    final_worst = 0.0
    final_worst_st = 0.0
    final_cnt = 0
    edge_cap = 0.11 * H

    for _rnd in range(14):
        spiked_verts = set()
        spiked_edges = 0
        worst = 0.0
        worst_st = 0.0
        for rot_map, loc_map in stress_poses:
            _apply_pose(rot_map, loc_map)
            deps = bpy.context.evaluated_depsgraph_get()
            ev = body.evaluated_get(deps)
            ev_me = ev.to_mesh()
            vcos = [v.co.copy() for v in ev_me.vertices]
            for a, b, rl in rest_edges:
                el = (vcos[a] - vcos[b]).length
                st = el / rl
                if el > worst:
                    worst = el
                    worst_st = st
                if el > max(edge_cap, 2.6 * rl):
                    spiked_edges += 1
                    spiked_verts.add(a)
                    spiked_verts.add(b)
            ev.to_mesh_clear()

        final_worst = worst
        final_worst_st = worst_st
        final_cnt = spiked_edges
        if not spiked_verts:
            break

        band = set(spiked_verts)
        for vi in list(spiked_verts):
            band.update(adj[vi])

        snap = {vi: {g.group: g.weight for g in me.vertices[vi].groups if g.weight > 1e-5} for vi in band}
        for vi in band:
            for ni in adj[vi]:
                if ni not in snap:
                    snap[ni] = {g.group: g.weight for g in me.vertices[ni].groups if g.weight > 1e-5}

        updates = {}
        for vi in band:
            co = me.vertices[vi].co
            z_rel = (co.z - min_z) / max(1e-4, H)
            bad_suf = "_l" if co.x > 0.02 * H else ("_r" if co.x < -0.02 * H else "")
            d_outer = min((point_seg_dist(co, a, b) for _, a, b in outer_arm_segs_h), default=99.0)
            d_all_arm = min((point_seg_dist(co, a, b) for _, a, b in arm_segs), default=99.0)
            nbr_acc = {}
            for ni in adj[vi]:
                for gi, w in snap[ni].items():
                    if _allowed_bone(vg_name_by_idx.get(gi, ""), co, z_rel, bad_suf, d_outer, d_all_arm, vi):
                        nbr_acc[gi] = nbr_acc.get(gi, 0.0) + w
            if nbr_acc:
                nsum = sum(nbr_acc.values())
                if vi in spiked_verts:
                    w_out = {gi: w / nsum for gi, w in nbr_acc.items()}
                else:
                    cur = {gi: w for gi, w in snap[vi].items() if _allowed_bone(vg_name_by_idx.get(gi, ""), co, z_rel, bad_suf, d_outer, d_all_arm, vi)}
                    csum = sum(cur.values()) or 1.0
                    keys_all = set(cur.keys()) | set(nbr_acc.keys())
                    w_out = {gi: 0.45 * (cur.get(gi, 0.0) / csum) + 0.55 * (nbr_acc.get(gi, 0.0) / nsum) for gi in keys_all}
            else:
                if _is_gumiho_tail(co) and tail_segs:
                    cands = tail_segs
                elif _in_outer_arm_zone_h(co, z_rel, d_outer, vi):
                    cands = [it for it in arm_segs if not (bad_suf and it[0].endswith(bad_suf))]
                else:
                    d_body = min((point_seg_dist(co, a, b) for _, a, b in body_segs), default=99.0)
                    base_cands = arm_segs if (d_all_arm < d_body * 0.92 and z_rel <= 0.85 and not _is_gumiho_tail(co)) else body_segs
                    cands = [it for it in base_cands if _allowed_bone(it[0], co, z_rel, bad_suf, d_outer, d_all_arm, vi)] or [it for it in deform_segs if _allowed_bone(it[0], co, z_rel, bad_suf, d_outer, d_all_arm, vi)] or deform_segs
                best_bn = min(cands, key=lambda it: point_seg_dist(co, it[1], it[2]))[0]
                best_vg = body.vertex_groups.get(best_bn)
                w_out = {best_vg.index: 1.0} if best_vg is not None else {}
            if w_out:
                updates[vi] = w_out

        for vi, w_out in updates.items():
            _set_v_top4(vi, w_out)

    _reset_pose()
    print(f"  + [SpikeHealer] {key}: final_worst_edge={final_worst:.3f}m ({final_worst_st:.1f}x), remaining_spiked_edges={final_cnt}")


def set_pose_key(arm_obj, frame, rot_map, loc_map=None):
    bpy.context.scene.frame_set(frame)
    loc_map = loc_map or {}
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        if pb.name in rot_map:
            rx, ry, rz = rot_map[pb.name]
            pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name in loc_map:
            # loc_map offsets are authored in world/armature axes (z = up, -y = forward);
            # pose-bone location is in the bone's own rest axes, so rotate into bone space.
            pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(loc_map[pb.name])
            pb.keyframe_insert(data_path="location", frame=frame)


def build_action(arm_obj, name, frames_data):
    action = bpy.data.actions.new(name=name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    for frame, rot_map, loc_map in frames_data:
        set_pose_key(arm_obj, frame, rot_map, loc_map)
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    start_f = frames_data[0][0]
    strip = track.strips.new(name, start_f, action)
    strip.name = name
    if hasattr(strip, "action_slot") and getattr(action, "slots", None) and len(action.slots) > 0:
        strip.action_slot = action.slots[0]
    arm_obj.animation_data.action = None


def create_archetype_animations(arm_obj, key, archetype, H):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    bpy.context.scene.render.fps = 30
    has_gumiho_tails = key == "gumiho_boss" and "tail_mid" in arm_obj.pose.bones

    if archetype in ("humanoid", "robe"):
        stride = 14.0 if archetype == "robe" else 30.0
        knee = 12.0 if archetype == "robe" else 28.0
        arm_sw = 18.0 if archetype == "robe" else 26.0
        t_idle_a = {"tail_mid": (0, 0, 5), "tail_l": (4, 0, 8), "tail_r": (4, 0, -8)} if has_gumiho_tails else {}
        t_idle_b = {"tail_mid": (0, 0, -5), "tail_l": (-4, 0, -6), "tail_r": (-4, 0, 6)} if has_gumiho_tails else {}
        t_walk_a = {"tail_mid": (4, 0, 8), "tail_l": (6, 0, 10), "tail_r": (-4, 0, 6)} if has_gumiho_tails else {}
        t_walk_b = {"tail_mid": (4, 0, -8), "tail_l": (-4, 0, -6), "tail_r": (6, 0, -10)} if has_gumiho_tails else {}
        t_atk_a = {"tail_mid": (-8, 0, 0), "tail_l": (-10, 0, 14), "tail_r": (-10, 0, -14)} if has_gumiho_tails else {}
        t_atk_b = {"tail_mid": (10, 0, 0), "tail_l": (8, 0, -8), "tail_r": (8, 0, 8)} if has_gumiho_tails else {}

        build_action(arm_obj, "Idle", [
            (1,  {"chest": (0, 0, 0), "head": (0, 0, 0), "upperarm_l": (0, 0, -6), "upperarm_r": (0, 0, 6), **t_idle_a}, {"pelvis": (0, 0, 0)}),
            (20, {"chest": (3, 0, 0), "head": (-2, 0, 0), "upperarm_l": (2, 0, -8), "upperarm_r": (2, 0, 8), **t_idle_b}, {"pelvis": (0, 0, 0.015 * H)}),
            (40, {"chest": (0, 0, 0), "head": (0, 0, 0), "upperarm_l": (0, 0, -6), "upperarm_r": (0, 0, 6), **t_idle_a}, {"pelvis": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Walk", [
            (1,  {"pelvis": (0, 0, 3), "chest": (4, 0, -4), "thigh_l": (stride, 0, 0), "shin_l": (-knee * 0.4, 0, 0), "thigh_r": (-stride, 0, 0), "shin_r": (-knee, 0, 0), "upperarm_l": (-arm_sw, 0, -5), "upperarm_r": (arm_sw, 0, 5), **t_walk_a}, {"pelvis": (0, 0, 0.01 * H)}),
            (13, {"pelvis": (0, 0, -3), "chest": (4, 0, 4), "thigh_l": (-stride, 0, 0), "shin_l": (-knee, 0, 0), "thigh_r": (stride, 0, 0), "shin_r": (-knee * 0.4, 0, 0), "upperarm_l": (arm_sw, 0, -5), "upperarm_r": (-arm_sw, 0, 5), **t_walk_b}, {"pelvis": (0, 0, 0.01 * H)}),
            (25, {"pelvis": (0, 0, 3), "chest": (4, 0, -4), "thigh_l": (stride, 0, 0), "shin_l": (-knee * 0.4, 0, 0), "thigh_r": (-stride, 0, 0), "shin_r": (-knee, 0, 0), "upperarm_l": (-arm_sw, 0, -5), "upperarm_r": (arm_sw, 0, 5), **t_walk_a}, {"pelvis": (0, 0, 0.01 * H)}),
        ])
        # Moderated Attack twist & Hit head snapback (per QA report)
        build_action(arm_obj, "Attack", [
            (1,  {"chest": (0, 0, 0), "upperarm_r": (0, 0, 6), "forearm_r": (0, 0, 0), **t_idle_a}, {"pelvis": (0, 0, 0)}),
            (9,  {"chest": (-10, 0, -16), "upperarm_r": (-72, 0, 26), "forearm_r": (-32, 0, 0), "upperarm_l": (16, 0, -16), **t_atk_a}, {"pelvis": (0, 0, -0.02 * H)}),
            (15, {"chest": (16, 0, 20), "upperarm_r": (48, 0, -14), "forearm_r": (-14, 0, 0), "upperarm_l": (-22, 0, -12), **t_atk_b}, {"pelvis": (0, -0.05 * H, -0.03 * H)}),
            (26, {"chest": (0, 0, 0), "upperarm_r": (0, 0, 6), "forearm_r": (0, 0, 0), **t_idle_a}, {"pelvis": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Hit", [
            (1,  {"chest": (0, 0, 0), "head": (0, 0, 0)}, {}),
            (5,  {"chest": (-14, 0, 6), "head": (-10, 0, 0), "upperarm_l": (-16, 0, -16), "upperarm_r": (-16, 0, 16)}, {}),
            (13, {"chest": (0, 0, 0), "head": (0, 0, 0)}, {}),
        ])
        build_action(arm_obj, "Die", [
            (1,  {"pelvis": (0, 0, 0), "chest": (0, 0, 0)}, {"pelvis": (0, 0, 0)}),
            (18, {"pelvis": (-78, 0, 0), "chest": (-12, 0, 0), "upperarm_l": (-35, 0, -35), "upperarm_r": (-35, 0, 35)}, {"pelvis": (0, 0, -0.44 * H)}),
        ])

    elif archetype == "float":
        build_action(arm_obj, "Idle", [
            (1,  {"chest": (0, 0, 0), "skirt_mid": (4, 0, 0), "skirt_hem": (6, 0, 0), "upperarm_l": (10, 0, -12), "upperarm_r": (10, 0, 12)}, {"pelvis": (0, 0, 0.02 * H)}),
            (20, {"chest": (4, 0, 0), "skirt_mid": (-5, 0, 0), "skirt_hem": (-8, 0, 0), "upperarm_l": (16, 0, -16), "upperarm_r": (16, 0, 16)}, {"pelvis": (0, 0, 0.08 * H)}),
            (40, {"chest": (0, 0, 0), "skirt_mid": (4, 0, 0), "skirt_hem": (6, 0, 0), "upperarm_l": (10, 0, -12), "upperarm_r": (10, 0, 12)}, {"pelvis": (0, 0, 0.02 * H)}),
        ])
        build_action(arm_obj, "Walk", [
            (1,  {"chest": (12, 0, 0), "skirt_mid": (16, 0, 5), "skirt_hem": (22, 0, 8), "upperarm_l": (28, 0, -10), "upperarm_r": (28, 0, 10)}, {"pelvis": (0, 0, 0.05 * H)}),
            (13, {"chest": (14, 0, 0), "skirt_mid": (12, 0, -5), "skirt_hem": (18, 0, -8), "upperarm_l": (32, 0, -12), "upperarm_r": (32, 0, 12)}, {"pelvis": (0, 0, 0.11 * H)}),
            (25, {"chest": (12, 0, 0), "skirt_mid": (16, 0, 5), "skirt_hem": (22, 0, 8), "upperarm_l": (28, 0, -10), "upperarm_r": (28, 0, 10)}, {"pelvis": (0, 0, 0.05 * H)}),
        ])
        build_action(arm_obj, "Attack", [
            (1,  {"chest": (0, 0, 0), "upperarm_l": (10, 0, -12), "upperarm_r": (10, 0, 12)}, {"pelvis": (0, 0, 0.04 * H)}),
            (8,  {"chest": (-14, 0, 0), "upperarm_l": (-52, 0, -24), "upperarm_r": (-52, 0, 24), "skirt_mid": (-12, 0, 0)}, {"pelvis": (0, 0, 0.11 * H)}),
            (15, {"chest": (20, 0, 0), "upperarm_l": (62, 0, -8), "upperarm_r": (62, 0, 8), "skirt_mid": (22, 0, 0)}, {"pelvis": (0, -0.07 * H, 0.02 * H)}),
            (25, {"chest": (0, 0, 0), "upperarm_l": (10, 0, -12), "upperarm_r": (10, 0, 12)}, {"pelvis": (0, 0, 0.04 * H)}),
        ])
        build_action(arm_obj, "Hit", [
            (1,  {"chest": (0, 0, 0)}, {}),
            (5,  {"chest": (-18, 0, 0), "head": (-10, 0, 0), "skirt_mid": (-12, 0, 0)}, {}),
            (13, {"chest": (0, 0, 0)}, {}),
        ])
        build_action(arm_obj, "Die", [
            (1,  {"pelvis": (0, 0, 0)}, {"pelvis": (0, 0, 0.04 * H)}),
            (18, {"pelvis": (-70, 0, 0), "skirt_mid": (28, 0, 0)}, {"pelvis": (0, 0, -0.45 * H)}),
        ])

    elif archetype == "avian":
        build_action(arm_obj, "Idle", [
            (1,  {"wing_in_l": (0, 18, 0), "wing_out_l": (0, 12, 0), "wing_in_r": (0, -18, 0), "wing_out_r": (0, -12, 0), "tail_1": (6, 0, 0)}, {"body": (0, 0, 0.02 * H)}),
            (12, {"wing_in_l": (0, -34, 0), "wing_out_l": (0, -24, 0), "wing_in_r": (0, 34, 0), "wing_out_r": (0, 24, 0), "tail_1": (-8, 0, 0)}, {"body": (0, 0, 0.12 * H)}),
            (24, {"wing_in_l": (0, 18, 0), "wing_out_l": (0, 12, 0), "wing_in_r": (0, -18, 0), "wing_out_r": (0, -12, 0), "tail_1": (6, 0, 0)}, {"body": (0, 0, 0.02 * H)}),
        ])
        build_action(arm_obj, "Walk", [
            (1,  {"body": (14, 0, 0), "wing_in_l": (0, 26, 0), "wing_out_l": (0, 20, 0), "wing_in_r": (0, -26, 0), "wing_out_r": (0, -20, 0)}, {"body": (0, 0, 0.04 * H)}),
            (9,  {"body": (14, 0, 0), "wing_in_l": (0, -45, 0), "wing_out_l": (0, -32, 0), "wing_in_r": (0, 45, 0), "wing_out_r": (0, 32, 0)}, {"body": (0, 0, 0.14 * H)}),
            (18, {"body": (14, 0, 0), "wing_in_l": (0, 26, 0), "wing_out_l": (0, 20, 0), "wing_in_r": (0, -26, 0), "wing_out_r": (0, -20, 0)}, {"body": (0, 0, 0.04 * H)}),
        ])
        build_action(arm_obj, "Attack", [
            (1,  {"body": (0, 0, 0), "talon_l": (0, 0, 0), "talon_r": (0, 0, 0)}, {"body": (0, 0, 0.06 * H)}),
            (8,  {"body": (-20, 0, 0), "wing_in_l": (0, 38, 0), "wing_in_r": (0, -38, 0), "talon_l": (35, 0, 0), "talon_r": (35, 0, 0)}, {"body": (0, 0, 0.16 * H)}),
            (15, {"body": (30, 0, 0), "wing_in_l": (0, -30, 0), "wing_in_r": (0, 30, 0), "talon_l": (-28, 0, 0), "talon_r": (-28, 0, 0)}, {"body": (0, -0.10 * H, -0.02 * H)}),
            (24, {"body": (0, 0, 0), "talon_l": (0, 0, 0), "talon_r": (0, 0, 0)}, {"body": (0, 0, 0.06 * H)}),
        ])
        build_action(arm_obj, "Hit", [
            (1,  {"body": (0, 0, 0)}, {}),
            (5,  {"body": (-18, 0, 8), "head": (-10, 0, 0)}, {}),
            (12, {"body": (0, 0, 0)}, {}),
        ])
        build_action(arm_obj, "Die", [
            (1,  {"body": (0, 0, 0)}, {"body": (0, 0, 0.06 * H)}),
            (18, {"body": (85, 0, 20), "wing_in_l": (0, -50, 0), "wing_in_r": (0, 50, 0)}, {"body": (0, 0, -0.45 * H)}),
        ])

    elif archetype == "serpent":
        build_action(arm_obj, "Idle", [
            (1,  {"spine": (0, 0, 6), "chest": (0, 0, -6), "tail_1": (0, 0, 12), "tail_2": (0, 0, -16), "tail_3": (0, 0, 12)}, {"pelvis": (0, 0, 0)}),
            (20, {"spine": (0, 0, -6), "chest": (0, 0, 6), "tail_1": (0, 0, -12), "tail_2": (0, 0, 16), "tail_3": (0, 0, -12)}, {"pelvis": (0, 0, 0.02 * H)}),
            (40, {"spine": (0, 0, 6), "chest": (0, 0, -6), "tail_1": (0, 0, 12), "tail_2": (0, 0, -16), "tail_3": (0, 0, 12)}, {"pelvis": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Walk", [
            (1,  {"pelvis": (0, 0, 12), "spine": (6, 0, -10), "tail_1": (0, 0, 22), "tail_2": (0, 0, -28), "tail_3": (0, 0, 24)}, {"pelvis": (0, 0, 0)}),
            (13, {"pelvis": (0, 0, -12), "spine": (6, 0, 10), "tail_1": (0, 0, -22), "tail_2": (0, 0, 28), "tail_3": (0, 0, -24)}, {"pelvis": (0, 0, 0)}),
            (25, {"pelvis": (0, 0, 12), "spine": (6, 0, -10), "tail_1": (0, 0, 22), "tail_2": (0, 0, -28), "tail_3": (0, 0, 24)}, {"pelvis": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Attack", [
            (1,  {"spine": (0, 0, 0), "chest": (0, 0, 0), "upperarm_r": (0, 0, 8)}, {"pelvis": (0, 0, 0)}),
            (10, {"spine": (-14, 0, -14), "chest": (-10, 0, -10), "upperarm_r": (-68, 0, 22), "upperarm_l": (-30, 0, -20)}, {"pelvis": (0, 0.05 * H, 0.04 * H)}),
            (16, {"spine": (22, 0, 14), "chest": (16, 0, 12), "upperarm_r": (55, 0, -14), "upperarm_l": (35, 0, 12)}, {"pelvis": (0, -0.09 * H, -0.02 * H)}),
            (28, {"spine": (0, 0, 0), "chest": (0, 0, 0), "upperarm_r": (0, 0, 8)}, {"pelvis": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Hit", [
            (1,  {"chest": (0, 0, 0)}, {}),
            (5,  {"chest": (-16, 0, 8), "head": (-10, 0, 0)}, {}),
            (13, {"chest": (0, 0, 0)}, {}),
        ])
        build_action(arm_obj, "Die", [
            (1,  {"pelvis": (0, 0, 0), "spine": (0, 0, 0)}, {"pelvis": (0, 0, 0)}),
            (20, {"pelvis": (72, 0, 0), "spine": (18, 0, 0)}, {"pelvis": (0, 0, -0.40 * H)}),
        ])

    elif archetype == "quadruped":
        build_action(arm_obj, "Idle", [
            (1,  {"spine_front": (0, 0, 0), "head": (0, 0, 0), "tail_1": (0, 0, 14), "tail_2": (0, 0, 18)}, {"spine_mid": (0, 0, 0)}),
            (20, {"spine_front": (3, 0, 0), "head": (-4, 0, 0), "tail_1": (0, 0, -14), "tail_2": (0, 0, -18)}, {"spine_mid": (0, 0, -0.02 * H)}),
            (40, {"spine_front": (0, 0, 0), "head": (0, 0, 0), "tail_1": (0, 0, 14), "tail_2": (0, 0, 18)}, {"spine_mid": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Walk", [
            (1,  {"spine_mid": (6, 0, 0), "leg_fl_up": (32, 0, 0), "leg_fl_lo": (-22, 0, 0), "leg_fr_up": (-26, 0, 0), "leg_bl_up": (-28, 0, 0), "leg_br_up": (30, 0, 0), "tail_1": (0, 0, 12)}, {"spine_mid": (0, 0, 0.03 * H)}),
            (11, {"spine_mid": (-6, 0, 0), "leg_fl_up": (-26, 0, 0), "leg_fl_lo": (-10, 0, 0), "leg_fr_up": (32, 0, 0), "leg_bl_up": (30, 0, 0), "leg_br_up": (-28, 0, 0), "tail_1": (0, 0, -12)}, {"spine_mid": (0, 0, -0.02 * H)}),
            (21, {"spine_mid": (6, 0, 0), "leg_fl_up": (32, 0, 0), "leg_fl_lo": (-22, 0, 0), "leg_fr_up": (-26, 0, 0), "leg_bl_up": (-28, 0, 0), "leg_br_up": (30, 0, 0), "tail_1": (0, 0, 12)}, {"spine_mid": (0, 0, 0.03 * H)}),
        ])
        build_action(arm_obj, "Attack", [
            (1,  {"spine_mid": (0, 0, 0), "leg_fl_up": (0, 0, 0), "leg_fr_up": (0, 0, 0)}, {"spine_mid": (0, 0, 0)}),
            (8,  {"spine_mid": (-22, 0, 0), "leg_fl_up": (42, 0, 0), "leg_fr_up": (42, 0, 0), "head": (12, 0, 0)}, {"spine_mid": (0, 0, 0.14 * H)}),
            (15, {"spine_mid": (16, 0, 0), "leg_fl_up": (-35, 0, 0), "leg_fr_up": (-35, 0, 0), "head": (-10, 0, 0)}, {"spine_mid": (0, -0.14 * H, -0.04 * H)}),
            (24, {"spine_mid": (0, 0, 0), "leg_fl_up": (0, 0, 0), "leg_fr_up": (0, 0, 0)}, {"spine_mid": (0, 0, 0)}),
        ])
        build_action(arm_obj, "Hit", [
            (1,  {"spine_front": (0, 0, 0)}, {}),
            (5,  {"spine_front": (-16, 0, 0)}, {}),
            (12, {"spine_front": (0, 0, 0)}, {}),
        ])
        build_action(arm_obj, "Die", [
            (1,  {"spine_mid": (0, 0, 0)}, {"spine_mid": (0, 0, 0)}),
            (18, {"spine_mid": (0, 82, 0)}, {"spine_mid": (0, 0, -0.42 * H)}),
        ])

    # Reset timeline to frame 1 & clear residual Die pose so .blend / preview / export start standing upright
    bpy.context.scene.frame_set(1)
    for pb in arm_obj.pose.bones:
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()


# Secondary spring-damper chains baked into Idle/Walk/Attack/Hit (mirrors Blender Spring Bones addon in CLI builds)
SPRING_CHAINS = {
    "float":     [("skirt_mid", 0.34, 0.72, 0.42), ("skirt_hem", 0.24, 0.68, 0.58)],
    "robe":      [("tail_mid",  0.30, 0.70, 0.50), ("tail_l",    0.26, 0.68, 0.55), ("tail_r", 0.26, 0.68, 0.55)],
    "serpent":   [("tail_1",    0.36, 0.74, 0.35), ("tail_2",    0.28, 0.70, 0.48), ("tail_3", 0.22, 0.66, 0.60)],
    "quadruped": [("tail_1",    0.34, 0.72, 0.45), ("tail_2",    0.24, 0.68, 0.62)],
    "avian":     [("tail_1",    0.34, 0.72, 0.45), ("tail_2",    0.24, 0.68, 0.62)],
}


def apply_spring_bone_physics(arm_obj, archetype, key):
    """Simulate damped spring follow-through on trailing tails/skirts and bake into each NLA action."""
    chains = SPRING_CHAINS.get(archetype, [])
    active_chains = [(bn, k, d, amp) for bn, k, d, amp in chains if bn in arm_obj.pose.bones]
    if not active_chains or not arm_obj.animation_data:
        return

    scene = bpy.context.scene
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    baked_clips = 0
    for track in arm_obj.animation_data.nla_tracks:
        if track.name == "Die" or not track.strips:
            continue
        action = track.strips[0].action
        f_start = int(round(action.frame_range[0]))
        f_end = int(round(action.frame_range[1]))
        n_frames = f_end - f_start + 1
        if n_frames < 4:
            continue

        # Temporarily evaluate only this action so parent bone world velocities are isolated
        prev_mutes = [(t, t.mute) for t in arm_obj.animation_data.nla_tracks]
        for t, _ in prev_mutes:
            t.mute = True
        arm_obj.animation_data.action = action

        # Record parent world positions and authored base local rotations per frame
        parent_pos = {bn: [] for bn, _, _, _ in active_chains}
        base_rot = {bn: [] for bn, _, _, _ in active_chains}
        for f in range(f_start, f_end + 1):
            scene.frame_set(f)
            bpy.context.view_layer.update()
            for bn, _, _, _ in active_chains:
                pb = arm_obj.pose.bones[bn]
                pb.rotation_mode = "XYZ"
                par = pb.parent
                p_world = arm_obj.matrix_world @ (par.matrix @ Vector((0, 0, 0)) if par else pb.head)
                parent_pos[bn].append(p_world.copy())
                base_rot[bn].append(Vector((pb.rotation_euler.x, pb.rotation_euler.y, pb.rotation_euler.z)))

        # Run 2 full cycles of damped spring-damper so looping clips (Idle/Walk) settle seamlessly
        max_rad = math.radians(16.0)
        spring_offsets = {bn: [Vector((0.0, 0.0, 0.0)) for _ in range(n_frames)] for bn, _, _, _ in active_chains}
        for bn, stiffness, damping, coupling in active_chains:
            pos_list = parent_pos[bn]
            off = Vector((0.0, 0.0, 0.0))
            vel = Vector((0.0, 0.0, 0.0))
            for cycle in range(2):
                for i in range(n_frames):
                    p_prev = pos_list[(i - 1) % n_frames]
                    p_cur = pos_list[i]
                    p_next = pos_list[(i + 1) % n_frames]
                    # Linear acceleration of parent root drives pitch (X) and yaw/sway (Z) follow-through
                    p_acc = (p_next - 2.0 * p_cur + p_prev)
                    # Gentle secondary inertial drive from parent vertical/horizontal motion
                    drive = Vector((
                        -p_acc.z * 6.5 - p_acc.y * 5.0,
                        0.0,
                        p_acc.x * 6.5,
                    )) * coupling
                    force = -stiffness * off + drive
                    vel = (vel + force) * damping
                    off = off + vel
                    off.x = max(-max_rad, min(max_rad, off.x))
                    off.y = max(-max_rad * 0.5, min(max_rad * 0.5, off.y))
                    off.z = max(-max_rad, min(max_rad, off.z))
                    if cycle == 1:
                        spring_offsets[bn][i] = off.copy()

        # Bake spring offsets cleanly onto every 2nd frame (plus start/end) to keep GLB keyframes compact
        sample_idx = sorted(set(list(range(0, n_frames, 2)) + [n_frames - 1]))
        for i in sample_idx:
            f = f_start + i
            scene.frame_set(f)
            for bn, _, _, _ in active_chains:
                pb = arm_obj.pose.bones[bn]
                pb.rotation_mode = "XYZ"
                r = base_rot[bn][i] + spring_offsets[bn][i]
                pb.rotation_euler = Euler((r.x, r.y, r.z), "XYZ")
                pb.keyframe_insert(data_path="rotation_euler", frame=f)

        arm_obj.animation_data.action = None
        for t, was_m in prev_mutes:
            t.mute = was_m
        baked_clips += 1

    scene.frame_set(1)
    for pb in arm_obj.pose.bones:
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    print(f"  + Baked Spring Bone follow-through physics ({len(active_chains)} bones across {baked_clips} clips)")


def verify_export(body, arm_obj, key):
    """Sanity-check triangle budget, deform bones, weights, and all 5 NLA clips."""
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    deform_bones = [b.name for b in arm_obj.data.bones if b.use_deform]
    unweighted = sum(1 for v in body.data.vertices if sum(g.weight for g in v.groups) < 1e-4)
    tracks = [t.name for t in (arm_obj.animation_data.nla_tracks if arm_obj.animation_data else [])]
    expected = {"Idle", "Walk", "Attack", "Hit", "Die"}
    missing = sorted(expected - set(tracks))
    print(
        f"[{key}] VERIFY: tris={tris:,}, deform_bones={len(deform_bones)}, "
        f"unweighted={unweighted}, clips={tracks}"
    )
    if missing:
        raise RuntimeError(f"[{key}] Missing required NLA clips: {missing}")
    if unweighted > 0:
        raise RuntimeError(f"[{key}] Found {unweighted} unweighted vertices")


def render_preview(body, arm_obj, bbox, preview_path):
    """Render a clean, denoised 3/4 studio check matching hero_preview.png (Idle stance + 3-point sun + white rim)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        pass

    prev_world = scene.world
    world = bpy.data.worlds.new("_PreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.11, 0.115, 0.145, 1.0)
        bg.inputs["Strength"].default_value = 1.10
    scene.world = world

    def add_sun(name, energy, rot_deg, color=(1, 1, 1), angle_deg=18.0):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        ld.angle = math.radians(angle_deg)
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        bpy.context.collection.objects.link(lo)
        return lo

    lights = [
        add_sun("_KeySun", 1.8, (22, 0, -24), (1.0, 0.98, 0.96), 24.0),
        add_sun("_FillSun", 0.9, (12, 0, 38), (0.86, 0.90, 1.0), 40.0),
        add_sun("_RimSun", 4.5, (14, 0, 132), (0.96, 0.99, 1.0), 6.0),
    ]

    H = bbox["h"]
    span = max(H, bbox["w"], bbox["d"])
    dist = max(2.2, span * 1.72)
    cam_data = bpy.data.cameras.new("_PreviewCam")
    cam_data.lens = 55
    cam_obj = bpy.data.objects.new("_PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    target = Vector((0.0, 0.0, H * 0.51))
    cam_pos = Vector((-dist * 0.48, -dist * 0.86, H * 0.58))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    # Isolate standing Idle pose (frame 10) so Die/Walk/Attack NLA tracks never flatten the preview
    anim = arm_obj.animation_data
    prev_action = anim.action if anim else None
    prev_mutes = []
    if anim:
        prev_mutes = [(tr, tr.mute) for tr in anim.nla_tracks]
        idle_track = next((tr for tr in anim.nla_tracks if tr.name == "Idle"), None)
        for tr, _ in prev_mutes:
            tr.mute = True
        if idle_track and idle_track.strips:
            anim.action = idle_track.strips[0].action
            scene.frame_set(10)
        else:
            anim.action = None
            scene.frame_set(1)
        bpy.context.view_layer.update()

    os.makedirs(os.path.dirname(os.path.abspath(preview_path)), exist_ok=True)
    scene.render.filepath = os.path.abspath(preview_path)
    bpy.ops.render.render(write_still=True)
    print(f"  + Rendered 3/4 Idle preview (hero parity): {preview_path}")

    # Restore NLA tracks, timeline frame 1, and clean rest pose before saving .blend / exporting GLB
    if anim:
        anim.action = prev_action
        for tr, was_muted in prev_mutes:
            tr.mute = was_muted
    scene.frame_set(1)
    for pb in arm_obj.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()

    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    scene.world = prev_world
    bpy.data.worlds.remove(world, do_unlink=True)


def main():
    args = parse_args()
    clear_scene()
    body, bbox = import_and_prepare_mesh(args)
    arm_obj = build_armature(args.key, args.archetype, bbox)
    fit_arm_bones_to_mesh(body, arm_obj, args.key, args.archetype, bbox)
    skin_mesh_to_armature(body, arm_obj, args.key, args.archetype, bbox)
    heal_boss_pose_spikes(body, arm_obj, args.key, args.archetype, bbox)
    create_archetype_animations(arm_obj, args.key, args.archetype, bbox["h"])
    apply_spring_bone_physics(arm_obj, args.archetype, args.key)
    verify_export(body, arm_obj, args.key)

    if args.preview_out:
        render_preview(body, arm_obj, bbox, args.preview_out)

    # Guarantee upright frame 1 before saving editable .blend and exporting GLB
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    # Pack textures & save editable .blend so user can fine-tune bones/weights/keyframes in Blender UI
    if args.out_blend:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_blend)), exist_ok=True)
        try:
            bpy.ops.file.pack_all()
        except Exception:
            pass
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.out_blend))
        print(f"[{args.key}] Saved editable Blender file: {args.out_blend}")

    # Export clean GLB with NLA tracks
    os.makedirs(os.path.dirname(os.path.abspath(args.out_glb)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    export_kwargs = dict(
        filepath=os.path.abspath(args.out_glb),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_skins=True,
        export_materials="EXPORT",
    )
    if bpy.app.version >= (4, 0, 0):
        export_kwargs["export_animation_mode"] = "NLA_TRACKS"
        export_kwargs["export_image_format"] = "WEBP"
    else:
        export_kwargs["export_nla_strips"] = True
        export_kwargs["export_image_format"] = "AUTO"
    bpy.ops.export_scene.gltf(**export_kwargs)
    print(f"[{args.key}] Exported rigged GLB: {args.out_glb}")


if __name__ == "__main__":
    main()
