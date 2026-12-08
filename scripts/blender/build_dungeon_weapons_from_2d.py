"""Build 10 high-detail sculpted & WebP-textured 3D dungeon boss weapon GLBs
from 2D concept illustrations in `design/weapon-concepts/<key>.png`.

Two-stage execution:
  1) python3 scripts/blender/build_dungeon_weapons_from_2d.py --prep
     (uses PIL + scipy to remove background, compute distance-field relief & save .npz + _tex.png)
  2) blender --background --factory-startup --python-exit-code 1 --python scripts/blender/build_dungeon_weapons_from_2d.py -- --build
     (builds watertight 3D mesh, maps UVs, embeds WebP texture, decimates & meshopt-compresses)
"""
import os
import subprocess
import sys
from collections import deque
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CONCEPT_DIR = ROOT / "design" / "weapon-concepts"
OUT_DIR = ROOT / "v2" / "assets" / "models" / "weapons"
TMP_DIR = Path("/tmp/dungeon_weps_2d3d")
GLTF_TRANSFORM = str(Path.home() / ".local" / "bin" / "gltf-transform")

# key: (mode, flip_x, target_length, grip_ratio, max_half_thick_ratio, target_tris, grid_res)
# mode: "side" -> 2D +X (cutting edge) maps to Blender -Y (glTF +Z)
#       "front" -> 2D +X maps to Blender +X, front face maps to Blender ±Y (glTF ±Z)
WEAPONS = {
    "dungeon_wep_vault_mace":      ("front", False, 2.05, 0.24, 0.068, 3400, 220),
    "dungeon_wep_furnace_axe":     ("side",  False, 2.05, 0.22, 0.042, 3400, 230),
    "dungeon_wep_archive_glaive":  ("side",  True,  2.18, 0.34, 0.032, 3200, 230),
    "dungeon_wep_archive_mirror":  ("front", False, 0.54, 0.50, 0.065, 2800, 200),
    "dungeon_wep_flash_blade":     ("side",  False, 1.56, 0.14, 0.028, 3200, 230),
    "dungeon_wep_flame_fan":       ("front", False, 0.72, 0.20, 0.036, 3200, 220),
    "dungeon_wep_frost_scythe":    ("side",  False, 2.25, 0.34, 0.034, 3400, 230),
    "dungeon_wep_frost_crystal":   ("front", False, 0.44, 0.50, 0.140, 2200, 180),
    "dungeon_wep_poison_scythe":   ("side",  False, 2.22, 0.44, 0.034, 3400, 230),
    "dungeon_wep_shadow_dagger":   ("side",  False, 0.78, 0.18, 0.042, 2800, 210),
}


def prep_one(key: str, cfg):
    from PIL import Image
    from scipy import ndimage

    mode, flip_x, target_len, grip_ratio, max_thick_ratio, target_tris, grid_res = cfg
    concept_path = CONCEPT_DIR / f"{key}.png"
    if not concept_path.is_file():
        raise FileNotFoundError(f"Missing concept: {concept_path}")

    TMP_DIR.mkdir(parents=True, exist_ok=True)
    tex_png = TMP_DIR / f"{key}_tex.png"
    npz_path = TMP_DIR / f"{key}_geom.npz"

    im = Image.open(concept_path).convert("RGBA")
    if flip_x:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)

    cmin = rgb.min(axis=2)
    cmax = rgb.max(axis=2)
    is_bg_cand = (cmin > 228.0) & ((cmax - cmin) < 28.0)

    h, w = is_bg_cand.shape
    bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x]:
            bg[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            bg[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg_cand[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))

    fg = ~bg
    labeled, ncomp = ndimage.label(fg)
    if ncomp > 1:
        sizes = ndimage.sum(fg, labeled, range(1, ncomp + 1))
        for idx, sz in enumerate(sizes, start=1):
            if sz < 120:
                fg[labeled == idx] = False

    dist, indices = ndimage.distance_transform_edt(~fg, return_indices=True)
    dilated_rgb = arr[:, :, :3].copy()
    mask_dilate = (~fg) & (dist <= 16)
    dilated_rgb[mask_dilate] = arr[indices[0][mask_dilate], indices[1][mask_dilate], :3]

    out_rgba = np.zeros_like(arr)
    out_rgba[:, :, :3] = dilated_rgb
    out_rgba[:, :, 3] = np.where(fg, 255, 0).astype(np.uint8)
    Image.fromarray(out_rgba, "RGBA").save(tex_png)

    ys, xs = np.where(fg)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    box_h = max(1, y1 - y0 + 1)
    box_w = max(1, x1 - x0 + 1)

    y_grip_px = int(round(y1 - grip_ratio * box_h))
    band_y0 = max(y0, y_grip_px - max(4, box_h // 60))
    band_y1 = min(y1 + 1, y_grip_px + max(4, box_h // 60))
    band_xs = np.where(fg[band_y0:band_y1, :])[1]
    x_grip_px = float(np.median(band_xs)) if len(band_xs) > 0 else 0.5 * (x0 + x1)

    scale_to_m = target_len / float(box_h)
    gh = grid_res
    gw = max(16, int(round(grid_res * (box_w / float(box_h)))))

    fg_crop = fg[y0:y1 + 1, x0:x1 + 1]
    fg_grid_img = Image.fromarray((fg_crop.astype(np.uint8) * 255), "L").resize(
        (gw, gh), Image.Resampling.BILINEAR
    )
    fg_grid = np.array(fg_grid_img) > 110
    fg_grid = ndimage.binary_fill_holes(fg_grid)

    edt = ndimage.distance_transform_edt(fg_grid)
    ref_radius = max(4.0, 0.14 * gh)
    edt_norm = np.clip(edt / ref_radius, 0.0, 1.35)
    half_thick = (target_len * max_thick_ratio) * (np.power(edt_norm, 0.58))
    if mode == "side":
        half_thick = np.where(edt <= 1.2, half_thick * 0.45, half_thick)

    pad = np.zeros((gh + 2, gw + 2), dtype=bool)
    pad[1:-1, 1:-1] = fg_grid
    thick_pad = np.zeros((gh + 2, gw + 2), dtype=np.float32)
    thick_pad[1:-1, 1:-1] = half_thick

    np.savez_compressed(
        npz_path,
        pad=pad,
        thick_pad=thick_pad,
        gh=np.int32(gh),
        gw=np.int32(gw),
        x0=np.int32(x0),
        y0=np.int32(y0),
        box_w=np.int32(box_w),
        box_h=np.int32(box_h),
        x_grip_px=np.float32(x_grip_px),
        y_grip_px=np.float32(y_grip_px),
        scale_to_m=np.float32(scale_to_m),
    )
    print(f"[PREP] {key}: box=({box_w}x{box_h}), grid=({gw}x{gh}), grip=({x_grip_px:.1f},{y_grip_px})")


def build_one(key: str, cfg):
    import bpy
    import bmesh

    mode, flip_x, target_len, grip_ratio, max_thick_ratio, target_tris, grid_res = cfg
    tex_png = TMP_DIR / f"{key}_tex.png"
    npz_path = TMP_DIR / f"{key}_geom.npz"
    data = np.load(npz_path)
    pad = data["pad"]
    thick_pad = data["thick_pad"]
    gh = int(data["gh"])
    gw = int(data["gw"])
    x0 = int(data["x0"])
    y0 = int(data["y0"])
    box_w = int(data["box_w"])
    box_h = int(data["box_h"])
    x_grip_px = float(data["x_grip_px"])
    y_grip_px = float(data["y_grip_px"])
    scale_to_m = float(data["scale_to_m"])

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    vh, vw = gh + 3, gw + 3
    front_verts = [[None] * vw for _ in range(vh)]
    back_verts = [[None] * vw for _ in range(vh)]

    def corner_coords(vr, vc):
        u_crop = (vc - 1.0) / float(gw)
        v_crop = (vr - 1.0) / float(gh)
        px_x = x0 + u_crop * box_w
        px_y = y0 + v_crop * box_h

        mx = (px_x - x_grip_px) * scale_to_m
        my = (y_grip_px - px_y) * scale_to_m

        ts = []
        for dr in (-1, 0):
            for dc in (-1, 0):
                rr, cc = vr + dr, vc + dc
                if 0 <= rr < gh + 2 and 0 <= cc < gw + 2 and pad[rr, cc]:
                    ts.append(thick_pad[rr, cc])
        mz = float(np.mean(ts)) if ts else 0.0

        adj_solid = sum(
            1 for dr in (-1, 0) for dc in (-1, 0)
            if 0 <= vr + dr < gh + 2 and 0 <= vc + dc < gw + 2 and pad[vr + dr, vc + dc]
        )
        is_rim = (0 < adj_solid < 4)
        u_tex = float(np.clip(px_x / 1024.0, 0.001, 0.999))
        v_tex = float(np.clip(1.0 - px_y / 1024.0, 0.001, 0.999))
        return mx, my, mz, is_rim, (u_tex, v_tex)

    def to_blender_xyz(mx, my, mz):
        if mode == "side":
            return (mz, -mx, my)
        else:
            return (mx, -mz, my)

    corner_uvs = {}
    for vr in range(vh):
        for vc in range(vw):
            has_solid = any(
                0 <= vr + dr < gh + 2 and 0 <= vc + dc < gw + 2 and pad[vr + dr, vc + dc]
                for dr in (-1, 0) for dc in (-1, 0)
            )
            if not has_solid:
                continue
            mx, my, mz, is_rim, uv = corner_coords(vr, vc)
            if is_rim:
                v = bm.verts.new(to_blender_xyz(mx, my, 0.0))
                front_verts[vr][vc] = v
                back_verts[vr][vc] = v
                corner_uvs[v] = uv
            else:
                vf = bm.verts.new(to_blender_xyz(mx, my, +mz))
                vb = bm.verts.new(to_blender_xyz(mx, my, -mz))
                front_verts[vr][vc] = vf
                back_verts[vr][vc] = vb
                corner_uvs[vf] = uv
                corner_uvs[vb] = uv

    bm.verts.ensure_lookup_table()

    def make_face(verts_list):
        uniq = []
        for v in verts_list:
            if v is not None and (not uniq or uniq[-1] != v):
                uniq.append(v)
        if len(uniq) > 1 and uniq[0] == uniq[-1]:
            uniq.pop()
        if len(uniq) >= 3:
            try:
                f = bm.faces.new(uniq)
                for lp in f.loops:
                    lp[uv_layer].uv = corner_uvs[lp.vert]
            except ValueError:
                pass

    for r in range(1, gh + 1):
        for c in range(1, gw + 1):
            if not pad[r, c]:
                continue
            make_face([front_verts[r][c], front_verts[r][c + 1], front_verts[r + 1][c + 1], front_verts[r + 1][c]])
            make_face([back_verts[r][c], back_verts[r + 1][c], back_verts[r + 1][c + 1], back_verts[r][c + 1]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh_data = bpy.data.meshes.new(key)
    bm.to_mesh(mesh_data)
    bm.free()

    obj = bpy.data.objects.new(key, mesh_data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    bpy.ops.object.shade_smooth()
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris > target_tris:
        dec = obj.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = max(0.05, float(target_tris) / float(cur_tris))
        bpy.ops.object.modifier_apply(modifier=dec.name)

    mat = bpy.data.materials.new(name=f"Mat_{key}")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(str(tex_png))
        img.name = "Image_0"
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.34
        bsdf.inputs["Metallic"].default_value = 0.25 if mode == "side" else 0.15
    obj.data.materials.append(mat)

    raw_glb = TMP_DIR / f"{key}_raw.glb"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_glb = OUT_DIR / f"{key}.glb"

    bpy.ops.export_scene.gltf(
        filepath=str(raw_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format="WEBP",
        export_image_quality=88,
    )

    subprocess.run(
        [GLTF_TRANSFORM, "meshopt", str(raw_glb), str(out_glb), "--level", "high"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    final_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    kb = out_glb.stat().st_size / 1024.0
    print(f"[2D->3D WEAPON] {key}: tris={final_tris}, size={kb:.1f} KB, mode={mode}, flip_x={flip_x}")


def main():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = argv[1:]
    only = os.environ.get("ONLY_WEP", "").strip()
    keys = [only] if only else list(WEAPONS.keys())
    if "--prep" in argv:
        for k in keys:
            prep_one(k, WEAPONS[k])
    elif "--build" in argv:
        for k in keys:
            build_one(k, WEAPONS[k])
    else:
        print("Pass --prep or --build")


if __name__ == "__main__":
    main()
