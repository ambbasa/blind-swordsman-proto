"""Build 10 high-detail, portrait-matched 3D weapon GLBs for the 8 daily dungeon bosses.

All weapons are sculpted in Blender with grip pivot at (0, 0, 0) and main axis along +Z (glTF +Y),
using smooth curved lofted blades, radial pleated fans, beveled octagonal mirrors, and multi-material PBR.
"""
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


OUT_DIR = Path("v2/assets/models/weapons")
PREV_DIR = Path("/working_dir/c_c3ae47bf1a5655aa/dungeon_3d/weapon_previews")
OUT_DIR.mkdir(parents=True, exist_ok=True)
PREV_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, emissive=(0.0, 0.0, 0.0), metallic=0.2, roughness=0.45):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0 if sum(emissive) > 0.01 else 0.0
    elif "Emission" in bsdf.inputs:
        bsdf.inputs["Emission"].default_value = (*emissive, 1.0)
    return m


def new_mesh_obj(name):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def add_mat_slot(obj, mat):
    obj.data.materials.append(mat)
    return len(obj.data.materials) - 1


def bm_assign_mat(faces, mat_idx):
    for f in faces:
        f.material_index = mat_idx
        f.smooth = True


def add_cylinder(bm, r1, r2, z0, z1, segs=12, mat_idx=0, center_xy=(0.0, 0.0)):
    cx, cy = center_xy
    ring0 = []
    ring1 = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring0.append(bm.verts.new((cx + ca * r1, cy + sa * r1, z0)))
        ring1.append(bm.verts.new((cx + ca * r2, cy + sa * r2, z1)))
    faces = []
    for i in range(segs):
        ni = (i + 1) % segs
        faces.append(bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i])))
    if r1 > 1e-5:
        faces.append(bm.faces.new(tuple(reversed(ring0))))
    if r2 > 1e-5:
        faces.append(bm.faces.new(tuple(ring1)))
    bm_assign_mat(faces, mat_idx)
    return faces


def add_box(bm, sx, sy, sz, loc=(0, 0, 0), rot_deg=(0, 0, 0), mat_idx=0, bevel=0.0):
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    mat_t = (
        Matrix.Translation(loc)
        @ Matrix.Rotation(math.radians(rot_deg[2]), 4, "Z")
        @ Matrix.Rotation(math.radians(rot_deg[1]), 4, "Y")
        @ Matrix.Rotation(math.radians(rot_deg[0]), 4, "X")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    bmesh.ops.transform(bm, matrix=mat_t, verts=verts)
    faces = list({f for v in verts for f in v.link_faces})
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        b_res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
        faces = [f for f in set(faces) | set(b_res.get("faces", [])) if f.is_valid]
    bm_assign_mat(faces, mat_idx)
    return faces


def add_lofted_blade(bm, spine_pts, mat_spine, mat_edge, y_thick=0.016):
    """Loft a smooth curved single-edged blade from a list of (x_back, x_edge, z, width_scale) tuples."""
    rings = []
    for xb, xe, z, ws in spine_pts:
        yt = y_thick * ws
        xm = 0.5 * (xb + xe)
        # 4-point diamond-bevel cross-section: back_l, back_r, mid_l, mid_r, sharp edge
        # Clean 4-vert diamond cross-section for crisp bevel shading:
        v_back = bm.verts.new((xb, 0.0, z))
        v_top = bm.verts.new((xm, yt, z))
        v_edge = bm.verts.new((xe, 0.0, z))
        v_bot = bm.verts.new((xm, -yt, z))
        rings.append((v_back, v_top, v_edge, v_bot))

    faces_s = []
    faces_e = []
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        # Back-to-mid ridge (spine material)
        faces_s.append(bm.faces.new((r0[0], r0[1], r1[1], r1[0])))
        faces_s.append(bm.faces.new((r0[3], r0[0], r1[0], r1[3])))
        # Mid-to-edge bevel (edge material)
        faces_e.append(bm.faces.new((r0[1], r0[2], r1[2], r1[1])))
        faces_e.append(bm.faces.new((r0[2], r0[3], r1[3], r1[2])))

    # Cap bottom & collapse/cap tip
    r_b = rings[0]
    faces_s.append(bm.faces.new((r_b[0], r_b[3], r_b[2], r_b[1])))
    r_t = rings[-1]
    faces_e.append(bm.faces.new((r_t[0], r_t[1], r_t[2], r_t[3])))
    bm_assign_mat(faces_s, mat_spine)
    bm_assign_mat(faces_e, mat_edge)


def add_diamond_gem(bm, r_xy, r_z, loc, mat_idx, y_scale=1.0):
    v_top = bm.verts.new((loc[0], loc[1], loc[2] + r_z))
    v_bot = bm.verts.new((loc[0], loc[1], loc[2] - r_z))
    v_l = bm.verts.new((loc[0] - r_xy, loc[1], loc[2]))
    v_r = bm.verts.new((loc[0] + r_xy, loc[1], loc[2]))
    v_f = bm.verts.new((loc[0], loc[1] - r_xy * y_scale, loc[2]))
    v_b = bm.verts.new((loc[0], loc[1] + r_xy * y_scale, loc[2]))
    faces = [
        bm.faces.new((v_top, v_f, v_r)), bm.faces.new((v_top, v_r, v_b)),
        bm.faces.new((v_top, v_b, v_l)), bm.faces.new((v_top, v_l, v_f)),
        bm.faces.new((v_bot, v_r, v_f)), bm.faces.new((v_bot, v_b, v_r)),
        bm.faces.new((v_bot, v_l, v_b)), bm.faces.new((v_bot, v_f, v_l)),
    ]
    bm_assign_mat(faces, mat_idx)


def finalize_and_export(obj, out_path, sharp_deg=38.0):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    angle_rad = math.radians(sharp_deg)
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= angle_rad)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
    )


def build_vault_mace():
    clear_scene()
    obj = new_mesh_obj("Vault_Key_Mace")
    m_shaft = add_mat_slot(obj, make_mat("DarkShaft", (0.11, 0.10, 0.12), metallic=0.35, roughness=0.55))
    m_wrap  = add_mat_slot(obj, make_mat("RedWrap", (0.52, 0.11, 0.11), metallic=0.10, roughness=0.70))
    m_gold  = add_mat_slot(obj, make_mat("GoldTrim", (0.90, 0.71, 0.24), emissive=(0.18, 0.11, 0.02), metallic=0.88, roughness=0.26))
    m_iron  = add_mat_slot(obj, make_mat("BlackIron", (0.15, 0.14, 0.17), metallic=0.84, roughness=0.34))
    m_gem   = add_mat_slot(obj, make_mat("CrimsonGem", (0.98, 0.16, 0.14), emissive=(0.98, 0.22, 0.12), metallic=0.15, roughness=0.12))

    bm = bmesh.new()
    # Shaft & red grip wrap centered at (0,0,0)
    add_cylinder(bm, 0.026, 0.028, -0.34, 1.26, 12, m_shaft)
    add_cylinder(bm, 0.032, 0.032, -0.22, 0.22, 12, m_wrap)
    # Gold grip rings
    for z in (-0.23, -0.08, 0.08, 0.23):
        add_cylinder(bm, 0.035, 0.035, z - 0.015, z + 0.015, 12, m_gold)
    # Octagonal gold coin pommel
    add_cylinder(bm, 0.075, 0.075, -0.44, -0.34, 8, m_gold)
    add_box(bm, 0.04, 0.10, 0.04, (0, 0, -0.39), (0, 0, 0), m_shaft)
    # Flared gold collar
    add_cylinder(bm, 0.034, 0.088, 1.18, 1.36, 8, m_gold)
    add_cylinder(bm, 0.098, 0.098, 1.36, 1.40, 8, m_gold)
    # Heavy dark iron mace body + beveled gold cap & spike
    add_box(bm, 0.21, 0.21, 0.40, (0, 0, 1.60), (0, 0, 0), m_iron, bevel=0.022)
    add_box(bm, 0.23, 0.23, 0.05, (0, 0, 1.81), (0, 0, 0), m_gold, bevel=0.010)
    add_cylinder(bm, 0.08, 0.004, 1.835, 2.00, 4, m_gold)
    # 4-sided glowing crimson diamond cores
    add_diamond_gem(bm, 0.068, 0.095, (0, -0.105, 1.60), m_gem, y_scale=0.35)
    add_diamond_gem(bm, 0.068, 0.095, (0, 0.105, 1.60), m_gem, y_scale=0.35)
    add_diamond_gem(bm, 0.068, 0.095, (0.105, 0, 1.60), m_gem, y_scale=0.35)
    add_diamond_gem(bm, 0.068, 0.095, (-0.105, 0, 1.60), m_gem, y_scale=0.35)
    # Symmetric ornate golden key-teeth flanges on both sides
    for sx in (-1.0, 1.0):
        add_box(bm, 0.11, 0.045, 0.34, (sx * 0.15, 0, 1.60), (0, 0, 0), m_gold, bevel=0.008)
        add_box(bm, 0.09, 0.045, 0.075, (sx * 0.22, 0, 1.72), (0, 0, 0), m_gold, bevel=0.006)
        add_box(bm, 0.07, 0.045, 0.065, (sx * 0.21, 0, 1.60), (0, 0, 0), m_gold, bevel=0.006)
        add_box(bm, 0.09, 0.045, 0.075, (sx * 0.22, 0, 1.48), (0, 0, 0), m_gold, bevel=0.006)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_vault_mace.glb")


def build_furnace_axe():
    clear_scene()
    obj = new_mesh_obj("Furnace_Molten_Axe")
    m_shaft = add_mat_slot(obj, make_mat("IronShaft", (0.13, 0.12, 0.14), metallic=0.65, roughness=0.48))
    m_steel = add_mat_slot(obj, make_mat("DarkSteel", (0.20, 0.19, 0.22), metallic=0.86, roughness=0.32))
    m_edge  = add_mat_slot(obj, make_mat("MoltenEdge", (1.00, 0.48, 0.12), emissive=(1.00, 0.38, 0.06), metallic=0.35, roughness=0.20))
    m_core  = add_mat_slot(obj, make_mat("LavaCore", (1.00, 0.56, 0.16), emissive=(1.00, 0.45, 0.08), metallic=0.10, roughness=0.14))

    bm = bmesh.new()
    add_cylinder(bm, 0.028, 0.030, -0.38, 1.62, 10, m_shaft)
    add_cylinder(bm, 0.034, 0.034, -0.18, 0.20, 10, m_steel)
    add_cylinder(bm, 0.050, 0.010, -0.38, -0.52, 6, m_steel)
    # Axe hub + glowing lava diamond
    add_box(bm, 0.15, 0.10, 0.20, (0, 0, 1.38), (0, 0, 0), m_steel, bevel=0.015)
    add_diamond_gem(bm, 0.055, 0.065, (0, 0, 1.38), m_core, y_scale=1.15)
    # Curved lofted crescent axe blade (+X side) with molten cutting edge
    blade_pts = []
    for i in range(9):
        u = i / 8.0
        z = 1.04 + u * 0.68
        arc = math.sin(u * math.pi)
        xb = 0.06 + (1.0 - arc) * 0.08
        xe = 0.24 + arc * 0.24
        blade_pts.append((xb, xe, z, 0.65 + 0.55 * arc))
    add_lofted_blade(bm, blade_pts, m_steel, m_edge, y_thick=0.026)
    # Sharp back pick (-X) & top spear spike (+Z)
    add_box(bm, 0.26, 0.045, 0.08, (-0.18, 0, 1.40), (0, -12, 0), m_steel, bevel=0.008)
    add_diamond_gem(bm, 0.035, 0.13, (-0.31, 0, 1.43), m_steel, y_scale=0.6)
    add_cylinder(bm, 0.055, 0.004, 1.56, 1.82, 4, m_steel)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_furnace_axe.glb")


def build_archive_glaive():
    clear_scene()
    obj = new_mesh_obj("Archive_Jade_Glaive")
    m_shaft = add_mat_slot(obj, make_mat("EbonyShaft", (0.10, 0.11, 0.13), metallic=0.45, roughness=0.46))
    m_obs   = add_mat_slot(obj, make_mat("Obsidian", (0.14, 0.16, 0.18), metallic=0.84, roughness=0.28))
    m_jade  = add_mat_slot(obj, make_mat("JadeEdge", (0.48, 0.98, 0.88), emissive=(0.24, 0.84, 0.72), metallic=0.35, roughness=0.14))
    m_core  = add_mat_slot(obj, make_mat("CrimsonCore", (0.98, 0.18, 0.22), emissive=(0.95, 0.16, 0.18), metallic=0.15, roughness=0.12))

    bm = bmesh.new()
    add_cylinder(bm, 0.022, 0.024, -0.36, 1.38, 10, m_shaft)
    add_cylinder(bm, 0.040, 0.004, -0.36, -0.54, 4, m_obs)
    # Ornate blade collar with glowing crimson diamond
    add_box(bm, 0.09, 0.052, 0.24, (0, 0, 1.40), (0, 0, 0), m_obs, bevel=0.010)
    add_diamond_gem(bm, 0.032, 0.072, (0, 0, 1.44), m_core, y_scale=1.05)
    # Curved broad glaive blade (Guandao / Naginata silhouette from portrait)
    pts = [
        (-0.02, 0.05, 1.50, 0.9),
        (-0.02, 0.09, 1.72, 1.0),
        (-0.01, 0.13, 1.94, 1.0),
        ( 0.01, 0.15, 2.12, 0.95),
        ( 0.04, 0.13, 2.26, 0.75),
        ( 0.08, 0.09, 2.38, 0.35),
    ]
    add_lofted_blade(bm, pts, m_obs, m_jade, y_thick=0.016)
    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_archive_glaive.glb")


def build_archive_mirror():
    clear_scene()
    obj = new_mesh_obj("Archive_Bagua_Mirror")
    m_frame = add_mat_slot(obj, make_mat("DarkFrame", (0.14, 0.16, 0.18), metallic=0.78, roughness=0.34))
    m_mir   = add_mat_slot(obj, make_mat("JadeMirror", (0.76, 0.98, 0.94), emissive=(0.30, 0.76, 0.70), metallic=0.55, roughness=0.08))
    m_shard = add_mat_slot(obj, make_mat("JadeShard", (0.56, 1.00, 0.90), emissive=(0.38, 0.94, 0.82), metallic=0.25, roughness=0.12))

    bm = bmesh.new()
    # Octagonal mirror frame centered at (0, 0, 0.34) facing Z/Y
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.27, radius2=0.27, depth=0.055,
                          matrix=Matrix.Translation((0, 0, 0.34)) @ Matrix.Rotation(math.radians(90), 4, "X"))
    bm_assign_mat(bm.faces[:], m_frame)
    prev_n = len(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.19, radius2=0.19, depth=0.062,
                          matrix=Matrix.Translation((0, 0, 0.34)) @ Matrix.Rotation(math.radians(90), 4, "X"))
    bm_assign_mat(bm.faces[prev_n:], m_mir)
    # 8 radial bagua trigram bars
    for i in range(8):
        a = i * math.pi / 4.0
        px = math.cos(a) * 0.228
        pz = 0.34 + math.sin(a) * 0.228
        add_box(bm, 0.045, 0.068, 0.016, (px, 0, pz), (0, math.degrees(a) + 90, 0), m_shard)
    # 4 floating crystal shards (top, bottom, left, right)
    add_diamond_gem(bm, 0.042, 0.095, (0, 0, 0.70), m_shard)
    add_diamond_gem(bm, 0.042, 0.095, (0, 0, -0.02), m_shard)
    add_diamond_gem(bm, 0.085, 0.042, (0.36, 0, 0.34), m_shard)
    add_diamond_gem(bm, 0.085, 0.042, (-0.36, 0, 0.34), m_shard)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_archive_mirror.glb")


def build_flash_blade():
    clear_scene()
    obj = new_mesh_obj("Flash_Lightning_Hwando")
    m_wrap  = add_mat_slot(obj, make_mat("TsukaWrap", (0.14, 0.16, 0.22), metallic=0.15, roughness=0.72))
    m_guard = add_mat_slot(obj, make_mat("SteelGuard", (0.36, 0.44, 0.54), metallic=0.88, roughness=0.28))
    m_blade = add_mat_slot(obj, make_mat("SilverBlade", (0.72, 0.84, 0.94), emissive=(0.12, 0.30, 0.45), metallic=0.92, roughness=0.18))
    m_edge  = add_mat_slot(obj, make_mat("LightningEdge", (0.80, 0.97, 1.00), emissive=(0.56, 0.92, 1.00), metallic=0.20, roughness=0.10))

    bm = bmesh.new()
    add_cylinder(bm, 0.020, 0.022, -0.18, 0.13, 8, m_wrap)
    add_cylinder(bm, 0.068, 0.068, 0.13, 0.152, 12, m_guard)
    # Flowing white-cyan ribbon tail from pommel (matches portrait!)
    add_box(bm, 0.028, 0.008, 0.24, (-0.03, 0, -0.28), (0, 18, 0), m_edge)
    # Gently curved Korean Hwando blade (10-station loft!)
    pts = []
    for i in range(11):
        u = i / 10.0
        z = 0.155 + u * 1.18
        curve = (u ** 1.85) * 0.085
        taper = 1.0 - 0.62 * (u ** 2.2)
        w = 0.056 * taper
        pts.append((-curve - 0.012 * taper, -curve + w, z, max(0.35, taper)))
    add_lofted_blade(bm, pts, m_blade, m_edge, y_thick=0.011)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_flash_blade.glb")


def build_flame_fan():
    clear_scene()
    obj = new_mesh_obj("Flame_Vermilion_Fan")
    m_rib   = add_mat_slot(obj, make_mat("ObsidianRib", (0.11, 0.09, 0.10), metallic=0.72, roughness=0.38))
    m_silk  = add_mat_slot(obj, make_mat("CrimsonSilk", (0.82, 0.14, 0.09), emissive=(0.50, 0.10, 0.03), metallic=0.12, roughness=0.46))
    m_gold  = add_mat_slot(obj, make_mat("FlameGold", (1.00, 0.62, 0.14), emissive=(0.98, 0.44, 0.08), metallic=0.22, roughness=0.22))

    bm = bmesh.new()
    # Pivot pin & handle base at (0, 0, 0)
    add_cylinder(bm, 0.024, 0.024, -0.02, 0.08, 8, m_rib)
    # 11 radial black ribs spanning -58 deg to +58 deg
    n_ribs = 11
    span = math.radians(116.0)
    for i in range(n_ribs):
        a = -0.5 * span + (i / (n_ribs - 1)) * span
        # Rib length 0.56m from pivot
        cx = math.sin(a) * 0.28
        cz = math.cos(a) * 0.28
        add_box(bm, 0.016, 0.016, 0.56, (cx, 0, cz), (0, math.degrees(a), 0), m_rib)

    # Curved pleated silk fan arc (inner crimson band + outer flame-gold band + jagged feather tips)
    n_arc = 20
    r_in, r_mid, r_out = 0.22, 0.46, 0.58
    for i in range(n_arc):
        a0 = -0.5 * span + (i / n_arc) * span
        a1 = -0.5 * span + ((i + 1) / n_arc) * span
        am = 0.5 * (a0 + a1)
        pleat = 0.010 if (i % 2 == 0) else -0.010
        # Inner crimson quad
        v0 = bm.verts.new((math.sin(a0) * r_in,  pleat, math.cos(a0) * r_in))
        v1 = bm.verts.new((math.sin(a1) * r_in, -pleat, math.cos(a1) * r_in))
        v2 = bm.verts.new((math.sin(a1) * r_mid,-pleat, math.cos(a1) * r_mid))
        v3 = bm.verts.new((math.sin(a0) * r_mid, pleat, math.cos(a0) * r_mid))
        f_in = bm.faces.new((v0, v1, v2, v3))
        bm_assign_mat([f_in], m_silk)
        # Outer flame-gold jagged feather triangle
        v4 = bm.verts.new((math.sin(am) * (r_out + 0.09), 0.0, math.cos(am) * (r_out + 0.09)))
        f_out = bm.faces.new((v3, v2, v4))
        bm_assign_mat([f_out], m_gold)
    # Solidify/double-side silk via back faces
    for f in list(bm.faces):
        if f.material_index in (m_silk, m_gold):
            bm.faces.new(tuple(reversed(f.verts))).material_index = f.material_index

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_flame_fan.glb")


def build_frost_scythe():
    clear_scene()
    obj = new_mesh_obj("Frost_Crystal_Scythe")
    m_shaft = add_mat_slot(obj, make_mat("FrostSteel", (0.16, 0.20, 0.28), metallic=0.82, roughness=0.34))
    m_ice   = add_mat_slot(obj, make_mat("IceBlade", (0.64, 0.90, 1.00), emissive=(0.24, 0.68, 0.92), metallic=0.35, roughness=0.14))
    m_core  = add_mat_slot(obj, make_mat("IceCore", (0.80, 0.98, 1.00), emissive=(0.52, 0.94, 1.00), metallic=0.15, roughness=0.08))

    bm = bmesh.new()
    add_cylinder(bm, 0.022, 0.024, -0.38, 1.48, 10, m_shaft)
    add_cylinder(bm, 0.042, 0.004, -0.38, -0.58, 4, m_shaft)
    add_cylinder(bm, 0.042, 0.004, 1.48, 1.72, 4, m_shaft)
    # Crystal socket hub
    add_box(bm, 0.11, 0.065, 0.16, (0, 0, 1.42), (0, 0, 0), m_shaft, bevel=0.012)
    add_diamond_gem(bm, 0.048, 0.062, (0, 0, 1.42), m_core, y_scale=1.1)
    # Smooth sweeping crescent scythe blade (12 stations!)
    pts = []
    for i in range(12):
        u = i / 11.0
        ang = u * math.radians(108.0)
        # Sweep out in +X and curve down in Z
        rx_out = 0.05 + math.sin(ang) * 0.66
        rz_out = 1.46 + math.cos(ang) * 0.14 - (u ** 1.7) * 0.54
        w = 0.14 * (1.0 - 0.65 * (u ** 1.8))
        pts.append((rx_out, rx_out - w * 0.45, rz_out, max(0.35, 1.0 - 0.55 * u)))
    # Build proper curved scythe ribbon
    rings = []
    for i in range(12):
        u = i / 11.0
        ang = u * math.radians(112.0)
        cx = 0.04 + math.sin(ang) * 0.64
        cz = 1.44 + math.sin(u * math.pi * 0.55) * 0.14 - (u ** 1.9) * 0.62
        w = 0.15 * (1.0 - 0.68 * (u ** 1.8))
        yt = 0.016 * (1.0 - 0.5 * u)
        # Outer spine vs inner cutting edge
        nx = math.sin(ang)
        nz = math.cos(ang)
        v_back = bm.verts.new((cx + nx * w * 0.35, 0.0, cz + nz * w * 0.35))
        v_top  = bm.verts.new((cx, yt, cz))
        v_edge = bm.verts.new((cx - nx * w * 0.65, 0.0, cz - nz * w * 0.65))
        v_bot  = bm.verts.new((cx, -yt, cz))
        rings.append((v_back, v_top, v_edge, v_bot))
    fs, fe = [], []
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        fs.append(bm.faces.new((r0[0], r0[1], r1[1], r1[0])))
        fs.append(bm.faces.new((r0[3], r0[0], r1[0], r1[3])))
        fe.append(bm.faces.new((r0[1], r0[2], r1[2], r1[1])))
        fe.append(bm.faces.new((r0[2], r0[3], r1[3], r1[2])))
    fe.append(bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3])))
    bm_assign_mat(fs, m_shaft)
    bm_assign_mat(fe, m_ice)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_frost_scythe.glb")


def build_frost_crystal():
    clear_scene()
    obj = new_mesh_obj("Frost_Floating_Crystal")
    m_ice = add_mat_slot(obj, make_mat("IceCore", (0.78, 0.97, 1.00), emissive=(0.48, 0.90, 1.00), metallic=0.20, roughness=0.08))
    bm = bmesh.new()
    add_diamond_gem(bm, 0.085, 0.18, (0, 0, 0.16), m_ice)
    add_diamond_gem(bm, 0.036, 0.09, (0.11, 0.03, 0.24), m_ice)
    add_diamond_gem(bm, 0.032, 0.08, (-0.10, -0.02, 0.20), m_ice)
    add_diamond_gem(bm, 0.025, 0.06, (0.04, 0.09, 0.08), m_ice)
    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_frost_crystal.glb")


def build_poison_scythe():
    clear_scene()
    obj = new_mesh_obj("Poison_Centipede_Scythe")
    m_chi = add_mat_slot(obj, make_mat("Chitin", (0.16, 0.13, 0.18), metallic=0.58, roughness=0.42))
    m_ven = add_mat_slot(obj, make_mat("VenomEdge", (0.48, 1.00, 0.24), emissive=(0.42, 0.98, 0.18), metallic=0.18, roughness=0.14))

    bm = bmesh.new()
    add_cylinder(bm, 0.024, 0.026, -0.46, 1.42, 10, m_chi)
    add_box(bm, 0.11, 0.065, 0.16, (0, 0, 1.38), (0, 0, 0), m_chi, bevel=0.012)
    add_diamond_gem(bm, 0.048, 0.060, (0, 0, 1.38), m_ven, y_scale=1.1)

    def make_scythe_arc(sign_x, z_base, scale_r, ang_deg):
        rings = []
        for i in range(11):
            u = i / 10.0
            ang = u * math.radians(ang_deg)
            cx = sign_x * (0.04 + math.sin(ang) * scale_r)
            dz = (math.sin(u * math.pi * 0.5) * 0.10 - (u ** 1.9) * scale_r * 0.85) * (1.0 if sign_x > 0 else -1.0)
            cz = z_base + dz
            w = 0.12 * scale_r * 1.4 * (1.0 - 0.65 * (u ** 1.8))
            yt = 0.014 * (1.0 - 0.45 * u)
            nx = sign_x * math.sin(ang)
            nz = math.cos(ang) * (1.0 if sign_x > 0 else -1.0)
            v_back = bm.verts.new((cx + nx * w * 0.35, 0.0, cz + nz * w * 0.35))
            v_top  = bm.verts.new((cx, yt, cz))
            v_edge = bm.verts.new((cx - nx * w * 0.65, 0.0, cz - nz * w * 0.65))
            v_bot  = bm.verts.new((cx, -yt, cz))
            rings.append((v_back, v_top, v_edge, v_bot))
        fs, fe = [], []
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            fs.append(bm.faces.new((r0[0], r0[1], r1[1], r1[0])))
            fs.append(bm.faces.new((r0[3], r0[0], r1[0], r1[3])))
            fe.append(bm.faces.new((r0[1], r0[2], r1[2], r1[1])))
            fe.append(bm.faces.new((r0[2], r0[3], r1[3], r1[2])))
        fe.append(bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3])))
        bm_assign_mat(fs, m_chi)
        bm_assign_mat(fe, m_ven)

    # Large upper scythe blade (+X) + smaller reverse lower scythe blade (-X)
    make_scythe_arc(1.0, 1.40, 0.62, 110.0)
    make_scythe_arc(-1.0, -0.44, 0.38, 100.0)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_poison_scythe.glb")


def build_shadow_dagger():
    clear_scene()
    obj = new_mesh_obj("Shadow_Ink_Dagger")
    m_grip  = add_mat_slot(obj, make_mat("InkGrip", (0.11, 0.10, 0.15), metallic=0.25, roughness=0.68))
    m_metal = add_mat_slot(obj, make_mat("VioletMetal", (0.28, 0.18, 0.40), metallic=0.84, roughness=0.30))
    m_glow  = add_mat_slot(obj, make_mat("ShadowGlow", (0.78, 0.46, 1.00), emissive=(0.66, 0.28, 0.98), metallic=0.25, roughness=0.14))

    bm = bmesh.new()
    add_cylinder(bm, 0.018, 0.020, -0.13, 0.10, 8, m_grip)
    add_diamond_gem(bm, 0.030, 0.042, (0, 0, -0.15), m_metal)
    # Swept violet crossguard
    add_box(bm, 0.15, 0.032, 0.032, (0, 0, 0.105), (0, 0, 0), m_metal, bevel=0.006)
    # Recurved kukri-style shadow blade (matches portrait!)
    pts = [
        (-0.015, 0.045, 0.12, 0.95),
        (-0.010, 0.058, 0.25, 1.00),
        ( 0.005, 0.068, 0.38, 0.95),
        ( 0.025, 0.062, 0.50, 0.75),
        ( 0.055, 0.040, 0.62, 0.35),
    ]
    add_lofted_blade(bm, pts, m_metal, m_glow, y_thick=0.012)

    bm.to_mesh(obj.data)
    bm.free()
    finalize_and_export(obj, OUT_DIR / "dungeon_wep_shadow_dagger.glb")


BUILDERS = [
    ("vault_mace",      build_vault_mace),
    ("furnace_axe",     build_furnace_axe),
    ("archive_glaive",  build_archive_glaive),
    ("archive_mirror",  build_archive_mirror),
    ("flash_blade",     build_flash_blade),
    ("flame_fan",       build_flame_fan),
    ("frost_scythe",    build_frost_scythe),
    ("frost_crystal",   build_frost_crystal),
    ("poison_scythe",   build_poison_scythe),
    ("shadow_dagger",   build_shadow_dagger),
]

for name, fn in BUILDERS:
    fn()
    print(f"[HQ WEAPON BUILT] dungeon_wep_{name}.glb", flush=True)
