"""Blender 5.3 headless retargeter: SOMA / Mixamo / standard BVH -> Siman 18-bone monster/hero GLB.

Uses World-Space Bone-Vector Swing Alignment (computed from animated joint positions)
with automatic anatomical Left/Right mirror detection (via foot forward direction) so:
  - SOMA's +X-along-bone rest hierarchy never rotates or twists the rig
  - Rigs whose _l/_r labels are viewer-relative (-X/+X) automatically swap L<->R
    and align forward facing direction with zero moonwalking or backwards knees
  - Horizontal pelvis translation is locked in-place with height-scaled vertical bob
  - 100% of meshes, UVs, WebP textures, skinning, and untouched clips are preserved.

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
    "upperarm_r": ["rightarm", "r_shoulder", "right_shoulder", "upperarm_r", "rshldr", "mixamorig:rightarm"],
    "forearm_r":  ["rightforearm", "r_elbow", "right_elbow", "forearm_r", "rforearm", "mixamorig:rightforearm"],
    "hand_r":     ["righthand", "r_wrist", "right_wrist", "hand_r", "rhand", "mixamorig:righthand"],
}

SOMA_LEG_OVERRIDES = {
    "thigh_l": ["leftleg"],
    "shin_l":  ["leftshin"],
    "thigh_r": ["rightleg"],
    "shin_r":  ["rightshin"],
}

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
    "upperarm_r": "forearm_r",
    "forearm_r":  "hand_r",
}

SWAP_PAIRS = [
    ("thigh_l", "thigh_r"),
    ("shin_l", "shin_r"),
    ("foot_l", "foot_r"),
    ("toe_l", "toe_r"),
    ("upperarm_l", "upperarm_r"),
    ("forearm_l", "forearm_r"),
    ("hand_l", "hand_r"),
]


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
    ap.add_argument("--loop-blend", type=int, default=6, help="Frames to slerp-blend at end for seamless looping (0 to disable)")
    ap.add_argument("--speed", type=float, default=1.0, help="Playback speed multiplier (1.0 = exact real-time BVH speed)")
    ap.add_argument("--thigh-damp", type=float, default=0.82, help="Thigh swing damping (0.82 prevents loincloth clipping)")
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


def read_bvh_fps(bvh_path):
    try:
        with open(bvh_path, "r", encoding="utf-8", errors="ignore") as f:
            for _ in range(400):
                line = f.readline()
                if not line:
                    break
                if line.strip().lower().startswith("frame time:"):
                    ft = float(line.split(":")[1].strip())
                    if ft > 1e-6:
                        return 1.0 / ft
    except Exception:
        pass
    return 30.0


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
    from mathutils import Vector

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

    def get_tgt_rest_pos(bname):
        return (target_arm.matrix_world @ target_arm.data.bones[bname].head_local).copy()

    def get_tgt_rest_tail(bname):
        return (target_arm.matrix_world @ target_arm.data.bones[bname].tail_local).copy()

    # Detect whether target rig's _l/_r labels are viewer-mirrored relative to its foot forward axis.
    # For an anatomical character standing along +Z: up x (anatomical_right - anatomical_left) = BACKWARD (-fwd),
    # i.e. (anatomical_right - anatomical_left) x up = FORWARD (+fwd).
    tgt_fwd = Vector((0.0, -1.0, 0.0))  # default glTF +Z -> Blender -Y
    if "foot_l" in tgt_names:
        fv = get_tgt_rest_tail("foot_l") - get_tgt_rest_pos("foot_l")
        fv.z = 0.0
        if fv.length > 1e-4:
            tgt_fwd = fv.normalized()

    if "thigh_l" in tgt_names and "thigh_r" in tgt_names:
        tgt_lr_vec = get_tgt_rest_pos("thigh_r") - get_tgt_rest_pos("thigh_l")
        tgt_lr_vec.z = 0.0
        # Right-hand rule: anatomical_right x up (+Z) points FORWARD.
        # If (thigh_r - thigh_l) x +Z points OPPOSITE to tgt_fwd, then _l and _r are viewer-swapped!
        inferred_fwd = tgt_lr_vec.cross(Vector((0.0, 0.0, 1.0)))
        if inferred_fwd.dot(tgt_fwd) > 0.0:
            for a, b in SWAP_PAIRS:
                va = src_map.get(a)
                vb = src_map.get(b)
                if va is not None or vb is not None:
                    if vb is not None:
                        src_map[a] = vb
                    else:
                        src_map.pop(a, None)
                    if va is not None:
                        src_map[b] = va
                    else:
                        src_map.pop(b, None)
            print("[INFO] Auto-swapped L<->R mapping (target rig uses viewer-relative _l/_r)")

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

    # 3. Auto-align source BVH facing yaw to target GLB facing yaw using mean heading over f_start..f_end
    bvh_fps = read_bvh_fps(bvh_path)
    step = max(1.0, (bvh_fps / float(args.fps)) * max(0.25, args.speed))
    f_start = max(1, args.start)
    # If --end is given, treat it as OUTPUT frame count when bvh_fps > args.fps so clip duration matches ~2s
    raw_end = int(scene.frame_end)
    if args.end > f_start:
        span_src = int(round((args.end - f_start) * step))
        f_end = min(raw_end, f_start + span_src)
    else:
        f_end = raw_end
    sample_frames = []
    cur = float(f_start)
    while int(round(cur)) <= f_end:
        sample_frames.append(int(round(cur)))
        cur += step
    if len(sample_frames) < 4:
        sample_frames = list(range(f_start, min(raw_end, f_start + 30) + 1))
    print(f"[INFO] BVH native FPS={bvh_fps:.1f}, target={args.fps}fps, speed={args.speed}x -> {len(sample_frames)} output frames (src {sample_frames[0]}..{sample_frames[-1]})")
    fwd_accum = Vector((0.0, 0.0, 0.0))
    for f in sample_frames:
        scene.frame_set(f)
        bpy.context.view_layer.update()
        # Use pelvis + shoulder average forward (stable against single-foot toe rotation)
        p_lr = get_src_pos("thigh_r") - get_src_pos("thigh_l")
        p_lr.z = 0.0
        if p_lr.length > 1e-4:
            fwd_accum += p_lr.cross(Vector((0.0, 0.0, 1.0))).normalized()
    src_fwd = fwd_accum.normalized() if fwd_accum.length > 1e-4 else Vector((0.0, -1.0, 0.0))
    # Verify sign against toe_l if available on frame f_start
    scene.frame_set(f_start)
    bpy.context.view_layer.update()
    if "foot_l" in src_map and "toe_l" in src_map:
        sf = get_src_pos("toe_l") - get_src_pos("foot_l")
        sf.z = 0.0
        if sf.length > 1e-4 and sf.dot(src_fwd) < 0.0:
            src_fwd = -src_fwd

    src_ang = math.atan2(src_fwd.y, src_fwd.x)
    tgt_ang = math.atan2(tgt_fwd.y, tgt_fwd.x)
    auto_yaw = tgt_ang - src_ang + math.radians(args.yaw_deg)
    src_arm.rotation_euler[2] += auto_yaw
    bpy.context.view_layer.update()
    print(f"[INFO] Auto-aligned BVH mean yaw by {math.degrees(auto_yaw):.1f} deg (tgt_fwd={tuple(round(c,2) for c in tgt_fwd)})")

    # Sanity check height & compute vertical bob scale
    src_hips_z_samples = []
    for f in sample_frames:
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
            v = get_tgt_rest_tail(b) - get_tgt_rest_pos(b)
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

    for idx_f, f in enumerate(sample_frames):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        out_f = idx_f + 1

        sp = {k: get_src_pos(k) for k in src_map}

        for b in mapped_bones:
            tpb = target_arm.pose.bones[b]
            cur_world = target_arm.matrix_world @ tpb.matrix
            pos_world = cur_world.translation.copy()

            if b == "pelvis":
                src_frame = build_frame_matrix(sp["thigh_r"] - sp["thigh_l"], sp["spine"] - sp["pelvis"])
                r_delta = src_frame @ tgt_pelvis_rest_frame.transposed()
                r_pelvis_delta = r_delta
                r_desired = r_delta @ tgt_rest_rot[b]
                dz = (sp["pelvis"].z - src_hips_mean_z) * pelvis_scale
                pos_world = tgt_pelvis_rest_pos.copy()
                pos_world.z += dz
            elif b == "spine" and "upperarm_l" in sp and "upperarm_r" in sp and "neck" in sp:
                # Smoothly distribute torso twist 50/50 between pelvis and chest so waist never creases
                chest_frame = build_frame_matrix(sp["upperarm_r"] - sp["upperarm_l"], sp["neck"] - sp["chest"])
                r_chest_delta = chest_frame @ tgt_chest_rest_frame.transposed()
                q_mid = r_pelvis_delta.to_quaternion().slerp(r_chest_delta.to_quaternion(), 0.5)
                r_desired = q_mid.to_matrix() @ tgt_rest_rot[b]
            elif b == "chest" and "upperarm_l" in sp and "upperarm_r" in sp and "neck" in sp:
                src_frame = build_frame_matrix(sp["upperarm_r"] - sp["upperarm_l"], sp["neck"] - sp["chest"])
                r_delta = src_frame @ tgt_chest_rest_frame.transposed()
                r_desired = r_delta @ tgt_rest_rot[b]
            elif b in ("hand_l", "hand_r", "neck", "head"):
                # Keep hands aligned with forearm grip and head/horns upright without foreshortening
                tpb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
                tpb.keyframe_insert(data_path="rotation_quaternion", frame=out_f)
                continue
            else:
                child_key = AIM_CHILD.get(b)
                if child_key and child_key in sp and b in tgt_rest_dir:
                    v_src = sp[child_key] - sp[b]
                    if v_src.length > 1e-5:
                        q_swing = tgt_rest_dir[b].rotation_difference(v_src.normalized())
                        if b in ("thigh_l", "thigh_r") and args.thigh_damp < 0.999:
                            from mathutils import Quaternion
                            q_swing = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q_swing, max(0.3, min(1.0, args.thigh_damp)))
                        r_desired = q_swing.to_matrix() @ tgt_rest_rot[b]
                    else:
                        r_desired = cur_world.to_3x3().to_quaternion().to_matrix()
                else:
                    r_desired = cur_world.to_3x3().to_quaternion().to_matrix()

            m_desired = r_desired.to_4x4()
            m_desired.translation = pos_world
            tpb.matrix = tgt_world_inv @ m_desired
            bpy.context.view_layer.update()

            tpb.keyframe_insert(data_path="rotation_quaternion", frame=out_f)
            if b == "pelvis":
                tpb.keyframe_insert(data_path="location", frame=out_f)

    # Optional seamless loop blend on last N frames toward frame 1
    total_f = len(sample_frames)
    lb = max(0, min(args.loop_blend, total_f // 4))
    if lb >= 2:
        scene.frame_set(1)
        bpy.context.view_layer.update()
        f1_rot = {b: target_arm.pose.bones[b].rotation_quaternion.copy() for b in mapped_bones}
        f1_loc = target_arm.pose.bones["pelvis"].location.copy() if "pelvis" in mapped_bones else None
        for k in range(lb):
            frm = total_f - lb + 1 + k
            t = (k + 1) / float(lb)
            scene.frame_set(frm)
            bpy.context.view_layer.update()
            for b in mapped_bones:
                tpb = target_arm.pose.bones[b]
                tpb.rotation_quaternion = tpb.rotation_quaternion.slerp(f1_rot[b], t)
                tpb.keyframe_insert(data_path="rotation_quaternion", frame=frm)
                if b == "pelvis" and f1_loc is not None:
                    tpb.location = tpb.location.lerp(f1_loc, t)
                    tpb.keyframe_insert(data_path="location", frame=frm)

    src_act = src_arm.animation_data.action if src_arm.animation_data else None
    bpy.data.objects.remove(src_arm, do_unlink=True)
    if src_act and src_act != new_act and src_act not in existing_actions:
        bpy.data.actions.remove(src_act)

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
    print(f"[OK] Retargeted '{args.clip}' ({len(mapped_bones)} bones, {len(sample_frames)} frames @ {args.fps}fps) -> {out_path}")


if __name__ == "__main__":
    main()
