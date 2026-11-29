"""Blender 5.3 headless retargeter: SOMA / Mixamo / standard BVH -> Siman 18-bone monster/hero GLB.

Uses World-Space Bone-Vector Swing Alignment (computed from animated joint positions)
instead of raw BVH rest-pose deltas. This is 100% immune to:
  - SOMA's +X-along-bone rest hierarchy (which has a 90-deg Hips offset in every frame)
  - A-pose vs T-pose rest differences
  - Differing bone rolls between BVH and glTF skeletons

Locks horizontal pelvis translation in-place while preserving height-scaled vertical bob,
and preserves 100% of existing meshes, UVs, WebP textures, skinning weights, and all OTHER
animation clips in the target GLB while replacing ONLY --clip.

Usage (Windows PowerShell):
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background `
    --python scripts/blender/retarget_bvh_to_glb.py -- `
    --glb v2/assets/models/monsters/dokkaebi_boss.glb `
    --bvh C:\\Users\\cheon\\.gemini\\tools\\motionbricks\\assets\\motions\\soma\\locomotion\\bs_1d_linear\\Neutral_walk_forward_002__A057.bvh `
    --clip Walk --start 1 --end 60 --fps 30
"""
import argparse
import math
import sys
from pathlib import Path

HIERARCHY_ORDER = [
    "pelvis",
    "spine", "chest", "neck", "head",
    "thigh_l", "shin_l", "foot_l",
    "thigh_r", "shin_r", "foot_r",
    "upperarm_l", "forearm_l", "hand_l",
    "upperarm_r", "forearm_r", "hand_r",
]

MIXAMO_ALIASES = {
    "pelvis":     ["hips", "pelvis", "root_hips", "mixamorig:hips"],
    "spine":      ["spine", "spine1", "spine_01", "abdomen", "mixamorig:spine"],
    "chest":      ["chest", "spine2", "spine3", "upperchest", "spine_02", "mixamorig:spine2"],
    "neck":       ["neck", "neck1", "neck_01", "mixamorig:neck"],
    "head":       ["head", "mixamorig:head"],
    "head_end":   ["headend", "headtop_end", "head_end"],
    "thigh_l":    ["leftupleg", "l_hip", "left_hip", "thigh_l", "lthigh", "mixamorig:leftupleg"],
    "shin_l":     ["leftleg", "l_knee", "left_knee", "shin_l", "lshin", "mixamorig:leftleg"],
    "foot_l":     ["leftfoot", "l_ankle", "left_ankle", "foot_l", "lfoot", "mixamorig:leftfoot"],
    "toe_l":      ["lefttoebase", "lefttoe", "lefttoeend", "l_toe", "mixamorig:lefttoebase"],
    "thigh_r":    ["rightupleg", "r_hip", "right_hip", "thigh_r", "rthigh", "mixamorig:rightupleg"],
    "shin_r":     ["rightleg", "r_knee", "right_knee", "shin_r", "rshin", "mixamorig:rightleg"],
    "foot_r":     ["rightfoot", "r_ankle", "right_ankle", "foot_r", "rfoot", "mixamorig:rightfoot"],
    "toe_r":      ["righttoebase", "righttoe", "righttoeend", "r_toe", "mixamorig:righttoebase"],
    "upperarm_l": ["leftarm", "l_shoulder", "left_shoulder", "upperarm_l", "lshldr", "mixamorig:leftarm"],
    "forearm_l":  ["leftforearm", "l_elbow", "left_elbow", "forearm_l", "lforearm", "mixamorig:leftforearm"],
    "hand_l":     ["lefthand", "l_wrist", "left_wrist", "hand_l", "lhand", "mixamorig:lefthand"],
    "hand_l_end": ["lefthandmiddle1", "lefthandmiddle", "lefthandindex1"],
    "upperarm_r": ["rightarm", "r_shoulder", "right_shoulder", "upperarm_r", "rshldr", "mixamorig:rightarm"],
    "forearm_r":  ["rightforearm", "r_elbow", "right_elbow", "forearm_r", "rforearm", "mixamorig:rightforearm"],
    "hand_r":     ["righthand", "r_wrist", "right_wrist", "hand_r", "rhand", "mixamorig:righthand"],
    "hand_r_end": ["righthandmiddle1", "righthandmiddle", "righthandindex1"],
}

SOMA_LEG_OVERRIDES = {
    "thigh_l": ["leftleg"],
    "shin_l":  ["leftshin"],
    "thigh_r": ["rightleg"],
    "shin_r":  ["rightshin"],
}

# Child landmark used to define each bone's anatomical direction vector
AIM_CHILD = {
    "spine":      "chest",
    "chest":      "neck",
    "neck":       "head",
    "head":       "head_end",
    "thigh_l":    "shin_l",
    "shin_l":     "foot_l",
    "foot_l":     "toe_l",
    "thigh_r":    "shin_r",
    "shin_r":     "foot_r",
    "foot_r":     "toe_r",
    "upperarm_l": "forearm_l",
    "forearm_l":  "hand_l",
    "hand_l":     "hand_l_end",
    "upperarm_r": "forearm_r",
    "forearm_r":  "hand_r",
    "hand_r":     "hand_r_end",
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
    ap.add_argument("--yaw-deg", type=float, default=0.0, help="Extra manual yaw offset in degrees")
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


def build_frame_matrix(right_v, up_v):
    """Build an orthonormal 3x3 basis [right, forward, up] from approximate right & up vectors."""
    from mathutils import Matrix
    u = up_v.normalized()
    f = u.cross(right_v)
    if f.length < 1e-6:
        return Matrix.Identity(3)
    f.normalize()
    r = f.cross(u).normalized()
    return Matrix((
        (r.x, f.x, u.x),
        (r.y, f.y, u.y),
        (r.z, f.z, u.z),
    ))


def main():
    import bpy
    from mathutils import Matrix, Vector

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

    # 1. Import target GLB
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    target_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not target_arm:
        raise RuntimeError(f"No armature found in {glb_path}")

    existing_actions = [a for a in list(bpy.data.actions) if a.name != args.clip]
    for a in list(bpy.data.actions):
        if a.name == args.clip:
            bpy.data.actions.remove(a)
    if target_arm.animation_data:
        target_arm.animation_data.action = None
        for tr in list(target_arm.animation_data.nla_tracks):
            target_arm.animation_data.nla_tracks.remove(tr)

    for pb in target_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    # 2. Import source BVH (Y-up -> Blender Z-up)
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

    src_names = [b.name for b in src_arm.pose.bones]
    tgt_names = [b.name for b in target_arm.pose.bones]
    src_low = {n.lower().replace(" ", "_") for n in src_names}

    is_soma = "leftshin" in src_low or "rightshin" in src_low
    aliases_map = dict(MIXAMO_ALIASES)
    if is_soma:
        aliases_map.update(SOMA_LEG_OVERRIDES)
        print("[INFO] Detected NVIDIA SOMA skeleton (LeftLeg=thigh, LeftShin=shin)")

    src_map = {}
    for key, aliases in aliases_map.items():
        sb = match_source_bone(src_names, aliases)
        if sb:
            src_map[key] = sb

    mapped_bones = [b for b in HIERARCHY_ORDER if b in tgt_names and b in src_map]
    for b in mapped_bones:
        print(f"  map: {src_map[b]} -> {b}")
    if len(mapped_bones) < 10:
        raise RuntimeError(f"Too few matched bones ({len(mapped_bones)}). Source bones: {src_names[:20]}")

    def get_src_pos(key):
        sb = src_map.get(key)
        if not sb:
            return None
        return (src_arm.matrix_world @ src_arm.pose.bones[sb].head).copy()

    def get_tgt_rest_pos(bname):
        return (target_arm.matrix_world @ target_arm.data.bones[bname].head_local).copy()

    # 3. Auto-align source BVH facing yaw to target GLB facing yaw using frame f_start
    f_start = max(1, args.start)
    f_end = args.end if args.end > f_start else int(scene.frame_end)
    scene.frame_set(f_start)
    bpy.context.view_layer.update()

    src_lr = (get_src_pos("thigh_r") - get_src_pos("thigh_l"))
    src_lr.z = 0.0
    tgt_lr = (get_tgt_rest_pos("thigh_r") - get_tgt_rest_pos("thigh_l"))
    tgt_lr.z = 0.0
    if src_lr.length > 1e-5 and tgt_lr.length > 1e-5:
        src_ang = math.atan2(src_lr.y, src_lr.x)
        tgt_ang = math.atan2(tgt_lr.y, tgt_lr.x)
        auto_yaw = tgt_ang - src_ang + math.radians(args.yaw_deg)
        src_arm.rotation_euler[2] += auto_yaw
        bpy.context.view_layer.update()
        print(f"[INFO] Auto-aligned BVH yaw by {math.degrees(auto_yaw):.1f} deg")

    # Sanity check height & compute vertical bob scale
    src_hips_z_samples = []
    for f in range(f_start, f_end + 1):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        src_hips_z_samples.append(get_src_pos("pelvis").z)
    src_hips_mean_z = sum(src_hips_z_samples) / max(1, len(src_hips_z_samples))

    scene.frame_set(f_start)
    bpy.context.view_layer.update()
    src_height = get_src_pos("head").z - min(get_src_pos("foot_l").z, get_src_pos("foot_r").z)
    tgt_height = get_tgt_rest_pos("head").z - min(get_tgt_rest_pos("foot_l").z, get_tgt_rest_pos("foot_r").z)
    pelvis_scale = max(0.002, min(3.0, tgt_height / max(abs(src_height), 0.05)))
    print(f"[INFO] Height check: src={src_height:.3f}, tgt={tgt_height:.3f}, bob_scale={pelvis_scale:.4f}")

    # 4. Precompute target rest-pose world matrices & anatomical bone vectors
    tgt_world_3 = target_arm.matrix_world.to_3x3()
    tgt_world_inv = target_arm.matrix_world.inverted()
    tgt_rest_rot = {}
    tgt_rest_dir = {}
    for b in mapped_bones:
        tgt_rest_rot[b] = (tgt_world_3 @ target_arm.data.bones[b].matrix_local.to_3x3()).to_quaternion().to_matrix()
        child_key = AIM_CHILD.get(b)
        if child_key and child_key in tgt_names:
            v = get_tgt_rest_pos(child_key) - get_tgt_rest_pos(b)
            if v.length > 1e-5:
                tgt_rest_dir[b] = v.normalized()
        else:
            b_data = target_arm.data.bones[b]
            v = (target_arm.matrix_world @ b_data.tail_local) - (target_arm.matrix_world @ b_data.head_local)
            if v.length > 1e-5:
                tgt_rest_dir[b] = v.normalized()

    tgt_pelvis_rest_frame = build_frame_matrix(
        get_tgt_rest_pos("thigh_r") - get_tgt_rest_pos("thigh_l"),
        get_tgt_rest_pos("spine") - get_tgt_rest_pos("pelvis"),
    )
    tgt_chest_rest_frame = build_frame_matrix(
        get_tgt_rest_pos("upperarm_r") - get_tgt_rest_pos("upperarm_l"),
        get_tgt_rest_pos("neck") - get_tgt_rest_pos("chest"),
    )
    tgt_pelvis_rest_pos = get_tgt_rest_pos("pelvis")

    # 5. Retarget frame-by-frame using pure world-space anatomical vectors (top-down)
    if not target_arm.animation_data:
        target_arm.animation_data_create()
    new_act = bpy.data.actions.new(name=args.clip)
    target_arm.animation_data.action = new_act

    for f in range(f_start, f_end + 1):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        out_f = f - f_start + 1

        # Snapshot all source joint world positions for this frame
        sp = {k: get_src_pos(k) for k in src_map}

        for b in mapped_bones:
            tpb = target_arm.pose.bones[b]
            cur_world = target_arm.matrix_world @ tpb.matrix
            pos_world = cur_world.translation.copy()

            if b == "pelvis":
                src_frame = build_frame_matrix(sp["thigh_r"] - sp["thigh_l"], sp["spine"] - sp["pelvis"])
                r_delta = src_frame @ tgt_pelvis_rest_frame.transposed()
                r_desired = r_delta @ tgt_rest_rot[b]
                dz = (sp["pelvis"].z - src_hips_mean_z) * pelvis_scale
                pos_world = tgt_pelvis_rest_pos.copy()
                pos_world.z += dz
            elif b == "chest" and "upperarm_l" in sp and "upperarm_r" in sp and "neck" in sp:
                src_frame = build_frame_matrix(sp["upperarm_r"] - sp["upperarm_l"], sp["neck"] - sp["chest"])
                r_delta = src_frame @ tgt_chest_rest_frame.transposed()
                r_desired = r_delta @ tgt_rest_rot[b]
            else:
                child_key = AIM_CHILD.get(b)
                if child_key and child_key in sp and b in tgt_rest_dir:
                    v_src = sp[child_key] - sp[b]
                    if v_src.length > 1e-5:
                        q_swing = tgt_rest_dir[b].rotation_difference(v_src.normalized())
                        r_desired = q_swing.to_matrix() @ tgt_rest_rot[b]
                    else:
                        r_desired = cur_world.to_3x3().to_quaternion().to_matrix()
                else:
                    # End effectors (head/hands/feet without tip): inherit parent cleanly
                    r_desired = cur_world.to_3x3().to_quaternion().to_matrix()

            m_desired = r_desired.to_4x4()
            m_desired.translation = pos_world
            tpb.matrix = tgt_world_inv @ m_desired
            bpy.context.view_layer.update()

            tpb.keyframe_insert(data_path="rotation_quaternion", frame=out_f)
            if b == "pelvis":
                tpb.keyframe_insert(data_path="location", frame=out_f)

    # Remove source BVH armature & temporary action
    src_act = src_arm.animation_data.action if src_arm.animation_data else None
    bpy.data.objects.remove(src_arm, do_unlink=True)
    if src_act and src_act != new_act and src_act not in existing_actions:
        bpy.data.actions.remove(src_act)

    # Push all preserved actions + new action onto NLA tracks
    for tr in list(target_arm.animation_data.nla_tracks):
        target_arm.animation_data.nla_tracks.remove(tr)
    for act in existing_actions + [new_act]:
        tr = target_arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, int(act.frame_range[0]), act)
    target_arm.animation_data.action = None

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_image_format="WEBP",
        export_materials="EXPORT",
    )
    print(f"[OK] Retargeted '{args.clip}' ({len(mapped_bones)} bones, frames {f_start}..{f_end}) -> {out_path}")


if __name__ == "__main__":
    main()
