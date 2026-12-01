"""Build true 360-degree volumetric sculpted 3D GLBs in Blender for props that
single-view Hunyuan3D-2mini flattened into thin sheets:
  1. cheonyeo_flame.glb : 360-deg volumetric sculpted crystalline cyan-white spirit flame
     (inner pure-white diamond core + faceted twisted 3D cyan flame body + 3 curling 3D
      flame tongues around all 360 deg + 2 floating 3D embers, span ~ 0.30 x 0.46 x 0.30)
  2. mudang_bell.glb    : 360-deg volumetric twin antique-brass Korean temple bells hanging
     from a thick beveled 3D bronze torus ring (10-sided flared faceted bells, raised ribs,
     recessed dark rims, inner brass clappers, top hanging loops, span ~ 0.36 x 0.42 x 0.22)
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "v2", "assets", "models", "weapons")
PREV_DIR = os.path.join(ROOT, "build", "weapons", "previews")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_gradient_texture(name, color_fn, size=256):
    """Create a crisp packed 2D painterly gradient texture mapped by UV (u=angle/radial, v=height)."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    px = np.zeros((size, size, 4), dtype=np.float32)
    us = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    vs = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    r, g, b = color_fn(us, vs)
    px[:, :, 0] = np.clip(r, 0.0, 1.0)
    px[:, :, 1] = np.clip(g, 0.0, 1.0)
    px[:, :, 2] = np.clip(b, 0.0, 1.0)
    px[:, :, 3] = 1.0
    img.pixels[:] = px.ravel().tolist()
    img.pack()
    return img


def make_tex_mat(name, img, roughness=0.55, metallic=0.15):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def set_sharp_bevels(obj, deg=32.0):
    for p in obj.data.polygons:
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    ang = math.radians(deg)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= ang:
            e.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def assign_cyl_uv(obj, zmin, zmax, u_scale=1.0, u_off=0.0):
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers.active.data
    zspan = max(1e-5, zmax - zmin)
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            ang = (math.atan2(v.y, v.x) / (2.0 * math.pi)) + 0.5
            u = (ang * u_scale + u_off) % 1.0
            vv = max(0.01, min(0.99, (v.z - zmin) / zspan))
            uv_layer[li].uv = (u, vv)


def build_lathe_mesh(name, profile_rz, segs=10, twist_fn=None, offset_xy_fn=None, close_top=True, close_bot=True):
    """Build a crisp faceted 3D revolved/twisted mesh from (radius, z) profile rings."""
    bm = bmesh.new()
    rings = []
    for ri, (rad, z) in enumerate(profile_rz):
        t = ri / max(1, len(profile_rz) - 1)
        tw = twist_fn(t) if twist_fn else 0.0
        ox, oy = offset_xy_fn(t) if offset_xy_fn else (0.0, 0.0)
        if rad <= 1e-4:
            v = bm.verts.new((ox, oy, z))
            rings.append([v])
        else:
            ring = []
            for s in range(segs):
                a = (s / segs) * 2.0 * math.pi + tw
                # Slight organic faceted modulation so flame looks crystal-sculpted, not sterile cone
                ring.append(bm.verts.new((ox + math.cos(a) * rad, oy + math.sin(a) * rad, z)))
            rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        if len(r0) == 1 and len(r1) > 1:
            for s in range(len(r1)):
                bm.faces.new((r0[0], r1[(s + 1) % len(r1)], r1[s]))
        elif len(r0) > 1 and len(r1) == 1:
            for s in range(len(r0)):
                bm.faces.new((r0[s], r0[(s + 1) % len(r0)], r1[0]))
        elif len(r0) > 1 and len(r1) > 1:
            n = len(r0)
            for s in range(n):
                sn = (s + 1) % n
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if close_bot and len(rings[0]) > 2:
        bm.faces.new(list(reversed(rings[0])))
    if close_top and len(rings[-1]) > 2:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def export_and_preview(obj, out_glb, prev_png):
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        use_selection=True,
    )
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"[VolumetricGLB] {os.path.basename(out_glb)}: {tris:,} tris ({os.path.getsize(out_glb)/1024:.0f}KB)")

    # Quick 3/4 preview render
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    w = bpy.data.worlds.new("W")
    scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.09, 0.09, 0.11, 1.0)
    for loc, ener in (((2.5, -3.5, 3.0), 3.0), ((-2.5, 3.0, 2.0), 1.5)):
        ld = bpy.data.lights.new("L", "SUN")
        ld.energy = ener
        lo = bpy.data.objects.new("L", ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    pts = [obj.matrix_world @ Vector(b) for b in obj.bound_box]
    bmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    bmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (bmin + bmax) * 0.5
    rad = max(0.18, (bmax - bmin).length * 0.62)
    cd = bpy.data.cameras.new("C")
    cd.lens = 50
    co = bpy.data.objects.new("C", cd)
    co.location = ctr + Vector((rad * 1.4, -rad * 2.1, rad * 0.4))
    co.rotation_euler = (ctr - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co
    os.makedirs(os.path.dirname(prev_png), exist_ok=True)
    scene.render.filepath = prev_png
    bpy.ops.render.render(write_still=True)


def build_cheonyeo_flame():
    """Build a TRUE 360-degree volumetric faceted 3D cyan-white spirit flame (zero flat sheet!)."""
    clear_scene()

    # Painterly icy-cyan -> pure white-hot core gradient matching cheonyeo_ghost_concept.png
    # v=0..0.35: white-hot diamond core -> luminous cyan-aqua -> v=0.7..1.0: crisp sky-cyan tip
    def flame_col(u, v):
        # Facet shimmer bands along u + bright core near lower-center v=0.22..0.48
        core = np.exp(-((v - 0.30) / 0.22) ** 2)
        band = 0.07 * np.sin(u * 2.0 * np.pi * 6.0)
        r = 0.28 + 0.70 * core + 0.14 * (1.0 - v) + band * 0.5
        g = 0.80 + 0.20 * core + 0.08 * (1.0 - v) + band * 0.4
        b = 0.96 + 0.04 * core + band * 0.2
        return r, g, b

    img = make_gradient_texture("CheonyeoFlameTex", flame_col, size=256)
    mat = make_tex_mat("CheonyeoFlameMat", img, roughness=0.35, metallic=0.0)

    parts = []
    # 1) Main volumetric 3D faceted flame body (8-sided crystal teardrop twisting gently upward)
    main_prof = [
        (0.000, -0.02),
        (0.095,  0.04),
        (0.140,  0.12),
        (0.132,  0.20),
        (0.095,  0.29),
        (0.056,  0.37),
        (0.024,  0.43),
        (0.000,  0.48),
    ]
    main = build_lathe_mesh(
        "Flame_Main", main_prof, segs=8,
        twist_fn=lambda t: t * 0.85,
        offset_xy_fn=lambda t: (0.025 * math.sin(t * math.pi * 1.4), 0.018 * math.cos(t * math.pi * 1.2)),
    )
    assign_cyl_uv(main, -0.02, 0.48)
    parts.append(main)

    # 2) Three curling 3D flame tongues wrapping around all 360 deg (gives real volume from EVERY angle!)
    for i in range(3):
        ang0 = (i / 3.0) * 2.0 * math.pi + 0.3
        tongue_prof = [
            (0.000, 0.05),
            (0.052, 0.11),
            (0.062, 0.19),
            (0.042, 0.28),
            (0.018, 0.36),
            (0.000, 0.41 - i * 0.03),
        ]
        def mk_off(a0, rad0):
            def fn(t):
                a = a0 + t * 1.15
                r = rad0 * (1.0 - 0.55 * t) + 0.035 * math.sin(t * math.pi)
                return (math.cos(a) * r, math.sin(a) * r)
            return fn
        t_obj = build_lathe_mesh(
            f"Flame_Tongue_{i}", tongue_prof, segs=6,
            twist_fn=lambda t: t * 0.9,
            offset_xy_fn=mk_off(ang0, 0.095),
        )
        assign_cyl_uv(t_obj, 0.0, 0.46)
        parts.append(t_obj)

    # 3) Two crisp 3D faceted orbiting flame sparks above-sides
    for i, (px, py, pz, sc) in enumerate(((0.12, 0.06, 0.34, 0.038), (-0.11, -0.07, 0.38, 0.030))):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=sc, location=(px, py, pz))
        sp = bpy.context.active_object
        sp.scale = (0.75, 0.75, 1.55)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        assign_cyl_uv(sp, 0.0, 0.48)
        parts.append(sp)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.data.materials.append(mat)
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "Weapon_cheonyeo_flame"
    set_sharp_bevels(obj, deg=22.0)

    out_glb = os.path.join(OUT_DIR, "cheonyeo_flame.glb")
    prev_png = os.path.join(PREV_DIR, "cheonyeo_flame.png")
    export_and_preview(obj, out_glb, prev_png)


def build_mudang_bell():
    """Build TRUE 360-degree volumetric twin antique brass shaman bells hanging from a bronze ring."""
    clear_scene()

    # Painterly antique-brass / aged-bronze texture matching mudang_wraith_concept.png
    # v in [0, 1]: dark interior/bottom shadow -> warm antique gold bevels -> bright brass highlight bands
    def brass_col(u, v):
        # 10-sided faceted longitudinal light-dark shading + raised brass band highlights
        facet = np.floor(u * 10.0) / 10.0
        sun = 0.5 + 0.5 * np.cos((facet - 0.25) * 2.0 * np.pi)
        band = np.exp(-((v - 0.22) / 0.045) ** 2) * 0.22 + np.exp(-((v - 0.72) / 0.05) ** 2) * 0.16
        dark_rim = np.where(v < 0.08, 0.42, 1.0)
        base = (0.34 + 0.40 * sun + band) * dark_rim
        r = base * 1.02
        g = base * 0.86
        b = base * 0.48
        return r, g, b

    img = make_gradient_texture("MudangBellTex", brass_col, size=256)
    mat = make_tex_mat("MudangBellMat", img, roughness=0.42, metallic=0.52)

    parts = []

    # 1) Thick beveled 3D antique bronze grip ring (centered near z=0 where fingers hook through!)
    bpy.ops.mesh.primitive_torus_add(
        major_segments=16, minor_segments=8,
        major_radius=0.072, minor_radius=0.014,
        location=(0.0, 0.0, -0.02),
        rotation=(math.radians(90.0), 0.0, 0.0),
    )
    ring = bpy.context.active_object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    assign_cyl_uv(ring, -0.10, 0.06)
    parts.append(ring)

    # 2) Twin sculpted 10-sided flared antique brass Korean temple bells hanging symmetrically
    bell_prof = [
        (0.000, -0.175),  # inner clapper tip
        (0.022, -0.155),  # clapper sphere
        (0.010, -0.130),  # clapper stem inside hollow bell
        (0.074, -0.138),  # inner hollow rim
        (0.092, -0.150),  # flared bottom outer rim
        (0.088, -0.125),  # lower bevel rib
        (0.078, -0.065),  # mid tapered bell body
        (0.066, -0.015),  # upper shoulder band
        (0.048,  0.012),  # dome crown
        (0.016,  0.026),  # top boss
        (0.000,  0.032),
    ]
    for side, ang_deg, z_off, y_off in ((-1, -15.0, -0.145, 0.015), (1, 17.0, -0.152, -0.015)):
        bell = build_lathe_mesh(f"Bell_{side}", bell_prof, segs=10, close_top=True, close_bot=True)
        assign_cyl_uv(bell, -0.175, 0.032)

        # Small suspension loop connecting bell crown to the bronze ring
        bpy.ops.mesh.primitive_torus_add(
            major_segments=10, minor_segments=6,
            major_radius=0.024, minor_radius=0.008,
            location=(0.0, 0.0, 0.042),
            rotation=(0.0, math.radians(90.0), 0.0),
        )
        loop = bpy.context.active_object
        assign_cyl_uv(loop, 0.01, 0.07)

        # Join bell + its loop, then position & tilt hanging naturally off the bottom of the bronze ring
        bpy.ops.object.select_all(action="DESELECT")
        bell.select_set(True)
        loop.select_set(True)
        bpy.context.view_layer.objects.active = bell
        bpy.ops.object.join()
        b_obj = bpy.context.active_object
        b_obj.rotation_euler = Euler((0.0, math.radians(ang_deg), 0.0), "XYZ")
        b_obj.location = (side * 0.076, y_off, z_off)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        parts.append(b_obj)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.data.materials.append(mat)
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "Weapon_mudang_bell"
    set_sharp_bevels(obj, deg=28.0)

    out_glb = os.path.join(OUT_DIR, "mudang_bell.glb")
    prev_png = os.path.join(PREV_DIR, "mudang_bell.png")
    export_and_preview(obj, out_glb, prev_png)


def main():
    build_cheonyeo_flame()
    build_mudang_bell()


if __name__ == "__main__":
    main()
