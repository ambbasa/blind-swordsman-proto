"""Retarget Mesh2Motion 66-bone CC0 mocap clips (`M2M_*`) onto 18-bone Eastern humanoid monsters.

Preserves 100% of the target `.blend` mesh, 1K Normal Map, BaseColor + Curvature highlight,
horn/crown head-lock weights, and `hand_r` weapon socket while replacing procedural clips with
true world-space retargeted motion capture (`M2M_Idle`, `M2M_Walk`, `M2M_Attack`, `M2M_Slam`,
`M2M_Cast`, `M2M_Hit`, `M2M_Stagger`, `M2M_Death`).
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

# Ordered strictly parent -> child so parent pose matrices update cleanly per frame.
BONE_MAP = [
    ("pelvis", "pelvis", False),
    ("spine_01", "spine", False),
    ("spine_03", "chest", False),
    ("neck_01", "neck", False),
    ("head", "head", False),
    ("upperarm_l", "upperarm_l", True),
    ("lowerarm_l", "forearm_l", True),
    ("hand_l", "hand_l", True),
    ("upperarm_r", "upperarm_r", True),
    ("lowerarm_r", "forearm_r", True),
    ("hand_r", "hand_r", True),
    ("thigh_l", "thigh_l", True),
    ("calf_l", "shin_l", True),
    ("foot_l", "foot_l", True),
    ("thigh_r", "thigh_r", True),
    ("calf_r", "shin_r", True),
    ("foot_r", "foot_r", True),
]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--target-blend", required=True, help="Clean rigged monster .blend file")
    p.add_argument("--donor-glb", required=True, help="66-bone M2M donor GLB with M2M_* actions")
    p.add_argument("--out-glb", required=True, help="Output retargeted GLB path")
    p.add_argument("--clips", default="", help="Optional comma-separated action names (default: all M2M_*)")
    p.add_argument("--webp-quality", type=int, default=86)
    return p.parse_args(argv)


def bone_world_rest_rot(arm_obj, bone_name):
    b = arm_obj.data.bones[bone_name]
    return (arm_obj.matrix_world @ b.matrix_local).to_3x3().normalized()


def bone_world_pose_rot(arm_obj, pb_name):
    pb = arm_obj.pose.bones[pb_name]
    return (arm_obj.matrix_world @ pb.matrix).to_3x3().normalized()


def bone_world_dir(arm_obj, bone_name):
    b = arm_obj.data.bones[bone_name]
    v = arm_obj.matrix_world.to_3x3() @ (b.tail_local - b.head_local)
    return v.normalized() if v.length > 1e-6 else Vector((0.0, 1.0, 0.0))


def main():
    args = parse_args()
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.target_blend))

    target_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if target_arm is None:
        raise RuntimeError(f"No armature found in {args.target_blend}")
    target_meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == target_arm]
    if not target_meshes:
        raise RuntimeError("No child mesh parented to target armature")

    pre_objs = set(bpy.data.objects.keys())
    pre_acts = set(bpy.data.actions.keys())

    # Clear existing actions on target armature
    if target_arm.animation_data:
        target_arm.animation_data.action = None
        for tr in list(target_arm.animation_data.nla_tracks):
            target_arm.animation_data.nla_tracks.remove(tr)
    for act_name in list(pre_acts):
        bpy.data.actions.remove(bpy.data.actions[act_name], do_unlink=True)

    # Import donor GLB (in T-pose with 66 bones & M2M_* actions)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.donor_glb))
    donor_objs = [o for o in bpy.data.objects if o.name not in pre_objs]
    donor_arm = next((o for o in donor_objs if o.type == "ARMATURE"), None)
    if donor_arm is None:
        raise RuntimeError(f"No armature imported from {args.donor_glb}")

    # Collect donor actions matching filter
    want_clips = [c.strip() for c in args.clips.split(",") if c.strip()] if args.clips else []
    donor_actions = [
        a for a in bpy.data.actions
        if (a.name in want_clips if want_clips else a.name.startswith("M2M_"))
    ]
    if not donor_actions:
        raise RuntimeError(f"No matching actions found in {args.donor_glb}")
    donor_actions.sort(key=lambda a: a.name)

    # 1) Measure both armatures in REST pose
    target_arm.data.pose_position = "REST"
    donor_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Check L/R X-axis handedness (donor +X must map to target +X, -X to -X)
    swap_lr = False
    if "upperarm_l" in donor_arm.data.bones and "upperarm_l" in target_arm.data.bones:
        d_ul_x = (donor_arm.matrix_world @ donor_arm.data.bones["upperarm_l"].head_local).x
        t_ul_x = (target_arm.matrix_world @ target_arm.data.bones["upperarm_l"].head_local).x
        swap_lr = (d_ul_x * t_ul_x) < 0.0
        print(f"[Retarget] Handedness check: donor_ul_x={d_ul_x:.3f}, target_ul_x={t_ul_x:.3f} -> swap_lr={swap_lr}", flush=True)

    active_map = []
    R_d_rest = {}
    R_t_rest = {}
    R_align = {}
    for d_name, orig_t_name, align_limb in BONE_MAP:
        t_name = orig_t_name
        if swap_lr and (t_name.endswith("_l") or t_name.endswith("_r")):
            t_name = t_name[:-2] + ("_r" if t_name.endswith("_l") else "_l")
        if d_name not in donor_arm.data.bones or t_name not in target_arm.data.bones:
            continue
        active_map.append((d_name, t_name))
        rd = bone_world_rest_rot(donor_arm, d_name)
        rt = bone_world_rest_rot(target_arm, t_name)
        R_d_rest[d_name] = rd
        R_t_rest[t_name] = rt
        if align_limb:
            vd = bone_world_dir(donor_arm, d_name)
            vt = bone_world_dir(target_arm, t_name)
            q_diff = vt.rotation_difference(vd)
            R_align[t_name] = q_diff.to_matrix()
            print(f"[Retarget] align {d_name} -> {t_name}: {math.degrees(q_diff.angle):.1f} deg", flush=True)
        else:
            R_align[t_name] = Matrix.Identity(3)

    d_pelvis_rest_w = donor_arm.matrix_world @ donor_arm.data.bones["pelvis"].head_local
    t_pelvis_rest_w = target_arm.matrix_world @ target_arm.data.bones["pelvis"].head_local
    pelvis_scale = t_pelvis_rest_w.z / max(0.1, d_pelvis_rest_w.z)
    t_pelvis_mat_w = (target_arm.matrix_world @ target_arm.data.bones["pelvis"].matrix_local).to_3x3()
    t_pelvis_inv = t_pelvis_mat_w.inverted()

    # Precompute target parent rest matrices
    t_parent_rest = {}
    for _, t_name in active_map:
        tb = target_arm.data.bones[t_name]
        if tb.parent is not None:
            t_parent_rest[t_name] = bone_world_rest_rot(target_arm, tb.parent.name)
        else:
            t_parent_rest[t_name] = target_arm.matrix_world.to_3x3().normalized()

    # 2) Switch both armatures to POSE and retarget each donor clip
    target_arm.data.pose_position = "POSE"
    donor_arm.data.pose_position = "POSE"
    if not donor_arm.animation_data:
        donor_arm.animation_data_create()
    if not target_arm.animation_data:
        target_arm.animation_data_create()

    # Ensure clean rest state before keyframing
    for pb in target_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    # Also store inverse of world_scale for pelvis location
    t_arm_rot_inv = target_arm.matrix_world.to_3x3().normalized()  # unused direct, t_pelvis_mat_w includes arm scale
    arm_scale_z = max(1e-4, (target_arm.matrix_world.to_scale()).z)

    created_actions = []
    for src_act in donor_actions:
        orig_name = src_act.name
        donor_arm.animation_data.action = src_act
        f0 = int(round(src_act.frame_range[0]))
        f1 = max(f0 + 1, int(round(src_act.frame_range[1])))

        dst_act = bpy.data.actions.new(name=f"RETARGET_{orig_name}")
        target_arm.animation_data.action = dst_act

        for f in range(f0, f1 + 1):
            bpy.context.scene.frame_set(f)
            bpy.context.view_layer.update()

            for d_name, t_name in active_map:
                t_pb = target_arm.pose.bones[t_name]
                R_d_pose = bone_world_pose_rot(donor_arm, d_name)
                R_delta = R_d_pose @ R_d_rest[d_name].transposed()
                R_t_desired = R_delta @ R_align[t_name] @ R_t_rest[t_name]

                if t_pb.parent is not None:
                    R_parent_pose = bone_world_pose_rot(target_arm, t_pb.parent.name)
                else:
                    R_parent_pose = target_arm.matrix_world.to_3x3().normalized()

                R_rest_rel = t_parent_rest[t_name].transposed() @ R_t_rest[t_name]
                R_basis = R_rest_rel.transposed() @ R_parent_pose.transposed() @ R_t_desired

                t_pb.rotation_mode = "QUATERNION"
                t_pb.rotation_quaternion = R_basis.to_quaternion()
                t_pb.keyframe_insert("rotation_quaternion", frame=f)

                if t_name == "pelvis":
                    d_pb_pelvis = donor_arm.pose.bones[d_name]
                    d_pelvis_pose_w = donor_arm.matrix_world @ d_pb_pelvis.head
                    w_disp = (d_pelvis_pose_w - d_pelvis_rest_w) * pelvis_scale
                    # Clamp excessive vertical drop so model doesn't sink completely underground
                    if t_pelvis_rest_w.z + w_disp.z < 0.08:
                        w_disp.z = 0.08 - t_pelvis_rest_w.z
                    # Convert world displacement to pelvis pose-bone local space
                    t_pb.location = (t_pelvis_inv @ w_disp)
                    t_pb.keyframe_insert("location", frame=f)

                bpy.context.view_layer.update()

        dst_act.use_fake_user = True
        created_actions.append((dst_act, orig_name))
        print(f"[Retarget] {orig_name}: frames={f0}..{f1} ({len(active_map)} bones)", flush=True)

    # Remove donor objects and donor actions first so exact M2M_* names are free
    target_arm.animation_data.action = None
    for o in donor_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for src_act in list(bpy.data.actions):
        if src_act not in {a for a, _ in created_actions}:
            bpy.data.actions.remove(src_act, do_unlink=True)

    # Rename actions to exact M2M_* names and push as NLA tracks for glTF export
    for act, orig_name in created_actions:
        act.name = orig_name
        tr = target_arm.animation_data.nla_tracks.new()
        tr.name = orig_name
        st = tr.strips.new(orig_name, int(round(act.frame_range[0])), act)
        st.action = act
        st.name = orig_name
        tr.mute = False

    # Ensure packed textures remain embedded
    for img in bpy.data.images:
        if img.size[0] > 0 and img.packed_file is None:
            try:
                img.pack()
            except Exception:
                pass

    # Select only target armature + child mesh(es) and export
    bpy.ops.object.select_all(action="DESELECT")
    target_arm.select_set(True)
    for mo in target_meshes:
        mo.select_set(True)
    bpy.context.view_layer.objects.active = target_arm

    out_abs = os.path.abspath(args.out_glb)
    os.makedirs(os.path.dirname(out_abs), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_abs,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_all_influences=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_image_format="WEBP",
        export_image_quality=int(args.webp_quality),
    )
    sz_mb = os.path.getsize(out_abs) / (1024 * 1024)
    print(f"[Retarget] Exported -> {out_abs} ({sz_mb:.2f} MiB, {len(created_actions)} M2M clips)", flush=True)


if __name__ == "__main__":
    main()
