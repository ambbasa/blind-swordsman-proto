"""Blender 5.3 headless retargeter: SOMA / Mixamo / standard BVH -> Siman 18-bone monster/hero GLB.

Preserves 100% of existing meshes, UVs, WebP textures, skinning weights, and all OTHER
animation clips in the target GLB while replacing ONLY the requested --clip (e.g. Walk).

Usage (Windows PowerShell):
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background `
    --python scripts/blender/retarget_bvh_to_glb.py -- `
    --glb v2/assets/models/monsters/dokkaebi_boss.glb `
    --bvh scripts/blender/_mocap_bvh/zombie_walk.bvh `
    --clip Walk --fps 30
"""
import argparse
import sys
from pathlib import Path

# Mapping from our 18-bone Siman rig -> candidate source bone names (SOMA / Mixamo / BONES / CMU)
BONE_ALIASES = {
    "pelvis":     ["hips", "pelvis", "root_hips", "mixamorig:hips"],
    "spine":      ["spine", "spine1", "spine_01", "abdomen", "mixamorig:spine"],
    "chest":      ["spine2", "spine3", "chest", "upperchest", "spine_02", "mixamorig:spine2"],
    "neck":       ["neck", "neck1", "neck_01", "mixamorig:neck"],
    "head":       ["head", "mixamorig:head"],
    "thigh_l":    ["leftupleg", "l_hip", "left_hip", "thigh_l", "lthigh", "mixamorig:leftupleg"],
    "shin_l":     ["leftleg", "l_knee", "left_knee", "shin_l", "lshin", "mixamorig:leftleg"],
    "foot_l":     ["leftfoot", "l_ankle", "left_ankle", "foot_l", "lfoot", "mixamorig:leftfoot"],
    "thigh_r":    ["rightupleg", "r_hip", "right_hip", "thigh_r", "rthigh", "mixamorig:rightupleg"],
    "shin_r":     ["rightleg", "r_knee", "right_knee", "shin_r", "rshin", "mixamorig:rightleg"],
    "foot_r":     ["rightfoot", "r_ankle", "right_ankle", "foot_r", "rfoot", "mixamorig:rightfoot"],
    "upperarm_l": ["leftarm", "l_shoulder", "left_shoulder", "upperarm_l", "lshldr", "mixamorig:leftarm"],
    "forearm_l":  ["leftforearm", "l_elbow", "left_elbow", "forearm_l", "lforearm", "mixamorig:leftforearm"],
    "hand_l":     ["lefthand", "l_wrist", "left_wrist", "hand_l", "lhand", "mixamorig:lefthand"],
    "upperarm_r": ["rightarm", "r_shoulder", "right_shoulder", "upperarm_r", "rshldr", "mixamorig:rightarm"],
    "forearm_r":  ["rightforearm", "r_elbow", "right_elbow", "forearm_r", "rforearm", "mixamorig:rightforearm"],
    "hand_r":     ["righthand", "r_wrist", "right_wrist", "hand_r", "rhand", "mixamorig:righthand"],
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", required=True, help="Target Siman monster/hero .glb path")
    ap.add_argument("--bvh", required=True, help="Source SOMA/Mixamo .bvh motion file")
    ap.add_argument("--clip", default="Walk", help="Target clip name to replace (Idle/Walk/Attack/Hit/Die)")
    ap.add_argument("--out", default="", help="Output .glb path (defaults to overwriting --glb)")
    ap.add_argument("--fps", type=int, default=30, help="Bake FPS (default 30)")
    ap.add_argument("--start", type=int, default=1, help="Start frame in BVH")
    ap.add_argument("--end", type=int, default=0, help="End frame in BVH (0 = auto full length)")
    return ap.parse_args(argv)


def match_source_bone(src_names, aliases):
    low_map = {n.lower().replace(" ", "_"): n for n in src_names}
    for a in aliases:
        if a in low_map:
            return low_map[a]
    for a in aliases:
        for k, orig in low_map.items():
            if k.endswith(a):
                return orig
    return None


def main():
    import bpy

    args = parse_args()
    glb_path = Path(args.glb).resolve()
    bvh_path = Path(args.bvh).resolve()
    out_path = Path(args.out).resolve() if args.out else glb_path

    if not glb_path.exists():
        raise FileNotFoundError(f"GLB not found: {glb_path}")
    if not bvh_path.exists():
        raise FileNotFoundError(f"BVH not found: {bvh_path}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = args.fps

    # 1. Import target GLB (meshes + textures + existing actions)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    target_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not target_arm:
        raise RuntimeError(f"No armature found in {glb_path}")

    # Preserve existing actions on NLA tracks so glTF exporter keeps all untouched clips
    existing_actions = [a for a in list(bpy.data.actions) if a.name != args.clip]
    for a in list(bpy.data.actions):
        if a.name == args.clip:
            bpy.data.actions.remove(a)

    # 2. Import source BVH
    bpy.ops.import_anim.bvh(filepath=str(bvh_path), axis_forward="-Z", axis_up="Y", update_scene_fps=False, update_scene_duration=True)
    src_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE" and o != target_arm), None)
    if not src_arm:
        raise RuntimeError(f"Failed to import BVH armature from {bvh_path}")

    src_names = [b.name for b in src_arm.pose.bones]
    tgt_names = [b.name for b in target_arm.pose.bones]

    # 3. Bind Copy Rotation (world-space) + vertical pelvis bob constraint
    mapped = 0
    for tgt_b, aliases in BONE_ALIASES.items():
        if tgt_b not in tgt_names:
            continue
        src_b = match_source_bone(src_names, aliases)
        if not src_b:
            continue
        pb = target_arm.pose.bones[tgt_b]
        c = pb.constraints.new("COPY_ROTATION")
        c.target = src_arm
        c.subtarget = src_b
        c.target_space = "WORLD"
        c.owner_space = "WORLD"
        if tgt_b == "pelvis":
            cl = pb.constraints.new("COPY_LOCATION")
            cl.target = src_arm
            cl.subtarget = src_b
            cl.use_x = False
            cl.use_y = False
            cl.use_z = True
            cl.target_space = "WORLD"
            cl.owner_space = "WORLD"
            cl.use_offset = True
        mapped += 1
        print(f"  map: {src_b} -> {tgt_b}")

    if mapped == 0:
        raise RuntimeError(f"No matching bones found! Source bones: {src_names[:20]}")

    # 4. Bake new action onto target armature
    f_start = max(1, args.start)
    f_end = args.end if args.end > f_start else int(bpy.context.scene.frame_end)
    bpy.ops.object.select_all(action="DESELECT")
    target_arm.select_set(True)
    bpy.context.view_layer.objects.active = target_arm
    bpy.ops.nla.bake(
        frame_start=f_start,
        frame_end=f_end,
        only_selected=False,
        visual_keying=True,
        clear_constraints=True,
        bake_types={"POSE"},
    )
    new_act = target_arm.animation_data.action
    new_act.name = args.clip

    # Remove source BVH armature & its temporary action
    src_act = src_arm.animation_data.action if src_arm.animation_data else None
    bpy.data.objects.remove(src_arm, do_unlink=True)
    if src_act and src_act != new_act and src_act not in existing_actions:
        bpy.data.actions.remove(src_act)

    # Push all preserved actions + new action onto NLA tracks for multi-clip glTF export
    if not target_arm.animation_data:
        target_arm.animation_data_create()
    for tr in list(target_arm.animation_data.nla_tracks):
        target_arm.animation_data.nla_tracks.remove(tr)
    for act in existing_actions + [new_act]:
        tr = target_arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, int(act.frame_range[0]), act)
    target_arm.animation_data.action = None

    # 5. Export back to GLB preserving WebP textures & skinning
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_image_format="WEBP",
        export_materials="EXPORT",
    )
    print(f"[OK] Retargeted '{args.clip}' ({mapped} bones, frames {f_start}..{f_end}) -> {out_path}")


if __name__ == "__main__":
    main()
