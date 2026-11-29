"""Blender 5.3 headless retargeter: SOMA / Mixamo / standard BVH -> Siman 18-bone monster/hero GLB.

Uses Rest-Pose-Compensated World-Delta Retargeting (top-down hierarchy) so A-pose vs T-pose
and differing bone rolls never twist arms or invert knees, and locks horizontal pelvis root
motion in-place (preserving height-scaled vertical bob) for top-down game locomotion.

Preserves 100% of existing meshes, UVs, WebP textures, skinning weights, and all OTHER
animation clips in the target GLB while replacing ONLY the requested --clip (e.g. Walk).

Usage (Windows PowerShell):
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background `
    --python scripts/blender/retarget_bvh_to_glb.py -- `
    --glb v2/assets/models/monsters/dokkaebi_boss.glb `
    --bvh C:\\Users\\cheon\\.gemini\\tools\\motionbricks\\assets\\motions\\soma\\locomotion\\bs_1d_linear\\Neutral_walk_forward_002__A057.bvh `
    --clip Walk --start 1 --end 60 --fps 30
"""
import argparse
import sys
from pathlib import Path

# Top-down bone order for our 18-bone Siman humanoid rig
HIERARCHY_ORDER = [
    "pelvis",
    "spine", "chest", "neck", "head",
    "thigh_l", "shin_l", "foot_l",
    "thigh_r", "shin_r", "foot_r",
    "upperarm_l", "forearm_l", "hand_l",
    "upperarm_r", "forearm_r", "hand_r",
]

# Standard (Mixamo / CMU / generic) aliases
MIXAMO_ALIASES = {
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

# NVIDIA SOMA (MotionBricks / Kimodo) uses LeftLeg=thigh and LeftShin=shin
SOMA_LEG_OVERRIDES = {
    "thigh_l": ["leftleg"],
    "shin_l":  ["leftshin"],
    "thigh_r": ["rightleg"],
    "shin_r":  ["rightshin"],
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
    ap.add_argument("--yaw-deg", type=float, default=0.0, help="Extra yaw offset in degrees for source BVH")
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
    import math
    import bpy
    from mathutils import Euler, Matrix

    args = parse_args()
    glb_path = Path(args.glb).resolve()
    bvh_path = Path(args.bvh).resolve()
    out_path = Path(args.out).resolve() if args.out else glb_path

    if not glb_path.exists():
        raise FileNotFoundError(f"GLB not found: {glb_path}")
    if not bvh_path.exists():
        raise FileNotFoundError(f"BVH not found: {bvh_path}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = args.fps

    # 1. Import target GLB (meshes + textures + existing actions)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    target_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not target_arm:
        raise RuntimeError(f"No armature found in {glb_path}")

    # Preserve all untouched actions
    existing_actions = [a for a in list(bpy.data.actions) if a.name != args.clip]
    for a in list(bpy.data.actions):
        if a.name == args.clip:
            bpy.data.actions.remove(a)
    if target_arm.animation_data:
        target_arm.animation_data.action = None
        for tr in list(target_arm.animation_data.nla_tracks):
            target_arm.animation_data.nla_tracks.remove(tr)

    # Reset target pose to rest
    for pb in target_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    # 2. Import source BVH
    bpy.ops.import_anim.bvh(
        filepath=str(bvh_path),
        axis_forward="-Z",
        axis_up="Y",
        update_scene_fps=False,
        update_scene_duration=True,
    )
    src_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE" and o != target_arm), None)
    if not src_arm:
        raise RuntimeError(f"Failed to import BVH armature from {bvh_path}")

    if abs(args.yaw_deg) > 1e-4:
        src_arm.rotation_euler[2] += math.radians(args.yaw_deg)
        bpy.context.view_layer.update()

    src_names = [b.name for b in src_arm.pose.bones]
    tgt_names = [b.name for b in target_arm.pose.bones]
    src_low = {n.lower().replace(" ", "_") for n in src_names}

    # Detect SOMA skeleton (LeftShin / RightShin present)
    is_soma = "leftshin" in src_low or "rightshin" in src_low
    aliases_map = dict(MIXAMO_ALIASES)
    if is_soma:
        aliases_map.update(SOMA_LEG_OVERRIDES)
        print("[INFO] Detected NVIDIA SOMA skeleton (LeftLeg=thigh, LeftShin=shin)")

    bone_pairs = []
    for tgt_b in HIERARCHY_ORDER:
        if tgt_b not in tgt_names:
            continue
        src_b = match_source_bone(src_names, aliases_map[tgt_b])
        if not src_b:
            continue
        bone_pairs.append((src_b, tgt_b))
        print(f"  map: {src_b} -> {tgt_b}")

    if not bone_pairs:
        raise RuntimeError(f"No matching bones found! Source bones: {src_names[:20]}")

    # 3. Precompute rest-pose world rotation matrices for rest-pose-compensated delta retargeting
    src_world_3 = src_arm.matrix_world.to_3x3()
    tgt_world_3 = target_arm.matrix_world.to_3x3()
    tgt_world_inv = target_arm.matrix_world.inverted()

    src_rest_world = {}
    tgt_rest_world = {}
    for src_b, tgt_b in bone_pairs:
        src_rest_world[src_b] = (src_world_3 @ src_arm.data.bones[src_b].matrix_local.to_3x3()).normalized()
        tgt_rest_world[tgt_b] = (tgt_world_3 @ target_arm.data.bones[tgt_b].matrix_local.to_3x3()).normalized()

    # Pelvis vertical bob scale (height ratio between target and source)
    pelvis_pair = next(((s, t) for s, t in bone_pairs if t == "pelvis"), None)
    pelvis_scale = 1.0
    src_pelvis_rest_z = 0.0
    if pelvis_pair:
        sp, tp = pelvis_pair
        src_pelvis_rest_z = (src_arm.matrix_world @ src_arm.data.bones[sp].head_local).z
        tgt_pelvis_rest_z = (target_arm.matrix_world @ target_arm.data.bones[tp].head_local).z
        if src_pelvis_rest_z > 0.05:
            pelvis_scale = max(0.4, min(2.5, tgt_pelvis_rest_z / src_pelvis_rest_z))

    # 4. Create new action and keyframe every frame with exact rest-compensated world deltas
    f_start = max(1, args.start)
    f_end = args.end if args.end > f_start else int(scene.frame_end)

    if not target_arm.animation_data:
        target_arm.animation_data_create()
    new_act = bpy.data.actions.new(name=args.clip)
    target_arm.animation_data.action = new_act

    for f in range(f_start, f_end + 1):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        out_f = f - f_start + 1

        for src_b, tgt_b in bone_pairs:
            spb = src_arm.pose.bones[src_b]
            tpb = target_arm.pose.bones[tgt_b]

            # World-space rotation delta of source bone relative to its rest pose
            r_src_pose = (src_arm.matrix_world @ spb.matrix).to_3x3().normalized()
            r_delta = r_src_pose @ src_rest_world[src_b].inverted()

            # Apply exact world delta to target bone's rest orientation
            r_tgt_desired_world = r_delta @ tgt_rest_world[tgt_b]

            # Keep current bone head position in armature space, update only rotation
            cur_world = target_arm.matrix_world @ tpb.matrix
            pos_world = cur_world.translation.copy()

            if tgt_b == "pelvis":
                src_pelvis_z = (src_arm.matrix_world @ spb.head).z
                dz = (src_pelvis_z - src_pelvis_rest_z) * pelvis_scale
                # Lock horizontal (X, Y) in-place, apply only height-scaled vertical bob (Z)
                rest_pos = target_arm.matrix_world @ target_arm.data.bones[tgt_b].head_local
                pos_world = rest_pos.copy()
                pos_world.z += dz

            m_desired_world = r_tgt_desired_world.to_4x4()
            m_desired_world.translation = pos_world
            tpb.matrix = tgt_world_inv @ m_desired_world
            bpy.context.view_layer.update()

            tpb.keyframe_insert(data_path="rotation_quaternion", frame=out_f)
            if tgt_b == "pelvis":
                tpb.keyframe_insert(data_path="location", frame=out_f)

    # Remove source BVH armature & its temporary action
    src_act = src_arm.animation_data.action if src_arm.animation_data else None
    bpy.data.objects.remove(src_arm, do_unlink=True)
    if src_act and src_act != new_act and src_act not in existing_actions:
        bpy.data.actions.remove(src_act)

    # Push all preserved actions + new action onto NLA tracks for multi-clip glTF export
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
    print(f"[OK] Retargeted '{args.clip}' ({len(bone_pairs)} bones, frames {f_start}..{f_end}) -> {out_path}")


if __name__ == "__main__":
    main()
