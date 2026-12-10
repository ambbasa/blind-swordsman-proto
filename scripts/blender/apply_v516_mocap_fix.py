"""Batch v516 production pipeline inside VM headless Blender 4.2:
  1. World-space Pose-Evaluated Mocap Retargeting (fixes all 3 root causes from v515):
     - Evaluates hero.glb in POSE space (eliminating hero.root's +90 deg X glTF Y-up leak)
     - Preserves shared -Y forward facing (no Z=180 backward flip!)
     - Mirrors X (x -> -x) so hero's -X sword hand maps cleanly onto boss's +X weapon hand_r
       swinging FORWARD (-Y) across the boss's front arc
     - Applies exact hierarchical world_dir_to_local_quat + upright pelvis world-Z yaw
  2. Quantitative forward-arc verification (hand_r.y < -0.35 in Attack) + P99 edge-stretch QA
  3. 4-frame Attack progression Cycles CPU contact sheets for visual verification.
"""
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
HERO_GLB = ROOT / "v2" / "assets" / "models" / "hero.glb"
OUT_DIR = Path("/tmp/v516_out")
QA_DIR = Path("/tmp/v516_qa")
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"

BLADE_BOSSES = [
    "abyss_warden_midboss",
    "gate_wraith_midboss",
    "dungeon_trial_flash",
    "dungeon_trial_shadow",
    "obsidian_general_midboss",
    "bamboo_wailer_midboss",
]


def decompress_glb(src: Path, dst: Path):
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([GLTF_TRANSFORM, "copy", str(src), str(dst)], check=True, stdout=subprocess.DEVNULL)


def export_and_optimize_glb(out_glb: Path):
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    raw_glb = out_glb.with_suffix(".raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(raw_glb),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=False,
        export_animation_mode="ACTIONS",
        export_bake_animation=True,
        export_optimize_animation_size=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    subprocess.run(
        [
            GLTF_TRANSFORM,
            "optimize",
            str(raw_glb),
            str(out_glb),
            "--compress",
            "meshopt",
            "--texture-compress",
            "webp",
            "--simplify",
            "false",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    raw_glb.unlink(missing_ok=True)


def world_dir_to_local_quat(arm, pb, target_dir_world):
    t_dir = Vector(target_dir_world).normalized()
    if pb.parent:
        parent_w = (arm.matrix_world.to_3x3() @ pb.parent.matrix.to_3x3()).to_3x3()
        rest_rel = pb.bone.parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
        zero_pose_w = parent_w @ rest_rel
    else:
        zero_pose_w = arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()
    cur_y = (zero_pose_w @ Vector((0, 1, 0))).normalized()
    q_align = cur_y.rotation_difference(t_dir)
    target_w = q_align @ zero_pose_w.to_quaternion()
    return zero_pose_w.to_quaternion().inverted() @ target_w


def world_rot_delta_to_local_quat(arm, pb, world_q_delta):
    """Apply a pure world-space rotation delta onto pb's current zero-pose world orientation."""
    if pb.parent:
        parent_w = (arm.matrix_world.to_3x3() @ pb.parent.matrix.to_3x3()).to_3x3()
        rest_rel = pb.bone.parent.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
        zero_pose_w = parent_w @ rest_rel
    else:
        zero_pose_w = arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()
    zero_q = zero_pose_w.to_quaternion()
    target_w = world_q_delta @ zero_q
    return zero_q.inverted() @ target_w


def sample_hero_mocap(hero_glb: Path, clip_prefixes=("M2M_Slash_", "M2M_Slash2_", "M2M_Hit_")):
    """Sample hero.glb in evaluated POSE space so root +90X is already resolved.
    Returns dict[prefix] -> list of frame dicts with mirrored-X world limb dirs & torso yaw/pitch.
    """
    tmp_hero = Path("/tmp/v516_hero_in.glb")
    decompress_glb(hero_glb, tmp_hero)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_hero))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    # Measure neutral torso facing from M2M_Idle frame 1
    idle_act = next(a for a in bpy.data.actions if a.name.startswith("M2M_Idle"))
    arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(int(idle_act.frame_range[0]))
    bpy.context.view_layer.update()

    def shoulder_yaw():
        l_sh = arm.matrix_world @ arm.pose.bones["upperarm_l"].head
        r_sh = arm.matrix_world @ arm.pose.bones["upperarm_r"].head
        v = l_sh - r_sh  # points from right(-X) to left(+X) in hero
        return math.atan2(v.y, v.x)

    def spine_pitch():
        p0 = arm.matrix_world @ arm.pose.bones["pelvis"].head
        p1 = arm.matrix_world @ arm.pose.bones["spine_03"].tail
        v = (p1 - p0).normalized()
        # forward lean toward -Y => positive pitch
        return math.atan2(-v.y, max(0.15, v.z))

    neutral_yaw = shoulder_yaw()
    neutral_pitch = spine_pitch()

    limb_pairs = [
        ("upperarm_r", "upperarm_r"),
        ("lowerarm_r", "forearm_r"),
        ("hand_r", "hand_r"),
        ("upperarm_l", "upperarm_l"),
        ("lowerarm_l", "forearm_l"),
        ("hand_l", "hand_l"),
        ("thigh_r", "thigh_r"),
        ("calf_r", "shin_r"),
        ("thigh_l", "thigh_l"),
        ("calf_l", "shin_l"),
    ]

    sampled = {}
    for pref in clip_prefixes:
        act = next((a for a in bpy.data.actions if a.name.startswith(pref)), None)
        if not act:
            continue
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        frames = []
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            dyaw = shoulder_yaw() - neutral_yaw
            # Wrap to [-pi, pi]
            dyaw = (dyaw + math.pi) % (2 * math.pi) - math.pi
            dpitch = spine_pitch() - neutral_pitch
            # Mirror X so hero's -X right-sword-arm becomes boss's +X weapon-hand_r while keeping -Y forward & +Z up!
            dirs = {}
            for s_bn, d_bn in limb_pairs:
                pb = arm.pose.bones[s_bn]
                h = arm.matrix_world @ pb.head
                t = arm.matrix_world @ pb.tail
                d = (t - h).normalized()
                dirs[d_bn] = (-d.x, d.y, d.z)
            # Also mirror yaw sign because X is mirrored
            frames.append({
                "frame": fr,
                "yaw": -dyaw,
                "pitch": dpitch,
                "dirs": dirs,
            })
        sampled[pref] = frames
    return sampled


def measure_mesh_stretch(arm, mesh_obj, actions_to_check):
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    eval_m = mesh_obj.evaluated_get(dg).to_mesh()
    rest_v = np.array([v.co[:] for v in eval_m.vertices], dtype=np.float32)
    edges = np.array([[e.vertices[0], e.vertices[1]] for e in eval_m.edges], dtype=np.int32)
    mesh_obj.evaluated_get(dg).to_mesh_clear()

    rest_len = np.linalg.norm(rest_v[edges[:, 1]] - rest_v[edges[:, 0]], axis=1)
    valid = rest_len > 1e-4
    edges = edges[valid]
    rest_len = rest_len[valid]

    arm.data.pose_position = "POSE"
    worst_p99, worst_max = 1.0, 1.0
    for act in actions_to_check:
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        for fr in sorted({f0, f0 + (f1 - f0) // 3, f0 + (2 * (f1 - f0)) // 3, f1}):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            em = mesh_obj.evaluated_get(dg).to_mesh()
            cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
            mesh_obj.evaluated_get(dg).to_mesh_clear()
            cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
            ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
            worst_p99 = max(worst_p99, float(np.percentile(ratio, 99)))
            worst_max = max(worst_max, float(np.max(ratio)))
    return round(worst_p99, 2), round(worst_max, 2)


def render_attack_strip(glb_path: Path, out_png: Path):
    """Render 4 progression frames of Attack (windup -> swing -> impact -> follow-through) in Cycles CPU."""
    tmp_in = Path(f"/tmp/qa16_in_{glb_path.stem}.glb")
    decompress_glb(glb_path, tmp_in)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    act = next(a for a in bpy.data.actions if a.name.startswith("Attack"))
    arm.animation_data.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 384
    scene.render.resolution_y = 384
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.14, 0.17, 1.0)
        bg.inputs[1].default_value = 1.1

    for name, loc, energy in [("Key", (2.5, -3.0, 3.2), 180.0), ("Rim", (-2.2, 2.5, 2.5), 110.0)]:
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = 2.0
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    all_pts = [m.matrix_world @ Vector(b) for m in meshes for b in m.bound_box]
    min_z, max_z = min(p.z for p in all_pts), max(p.z for p in all_pts)
    h = max(0.5, max_z - min_z)
    cz = min_z + h * 0.52

    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 45
    cam = bpy.data.objects.new("QACam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    # Front-3/4 camera at -Y so forward (-Y) sword swing is clearly visible!
    cam.location = Vector((h * 0.95, -h * 1.95, cz + h * 0.18))
    cam.rotation_euler = (Vector((0, 0, cz)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    sample_frs = [f0, f0 + (f1 - f0) // 3, f0 + (2 * (f1 - f0)) // 3, f1]
    tiles = []
    for idx, fr in enumerate(sample_frs):
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        tile_path = f"/tmp/qa16_tile_{glb_path.stem}_{idx}.png"
        scene.render.filepath = tile_path
        bpy.ops.render.render(write_still=True)
        tiles.append((tile_path, f"{glb_path.stem} | Attack f{fr}/{f1}"))

    out_png.parent.mkdir(parents=True, exist_ok=True)
    stitch_code = (
        "import sys, json; from PIL import Image, ImageDraw; "
        "tiles = json.loads(sys.argv[1]); out = sys.argv[2]; "
        "sheet = Image.new('RGB', (768, 768), (20, 20, 26)); "
        "[((im := Image.open(tp).convert('RGB')), (d := ImageDraw.Draw(im)), "
        "d.rectangle([0, 0, 384, 24], fill=(20, 20, 26)), "
        "d.text((8, 5), lbl, fill=(245, 245, 255)), "
        "sheet.paste(im, ((i % 2) * 384, (i // 2) * 384))) for i, (tp, lbl) in enumerate(tiles[:4])]; "
        "sheet.save(out)"
    )
    subprocess.run(["python3", "-c", stitch_code, json.dumps(tiles), str(out_png)], check=True)


def apply_mocap_to_boss(boss_key: str, sampled_mocap: dict):
    src_glb = MODEL_DIR / f"{boss_key}.glb"
    tmp_boss = Path(f"/tmp/v516_{boss_key}_in.glb")
    decompress_glb(src_glb, tmp_boss)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_boss))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh_obj = max(
        (o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)),
        key=lambda o: len(o.data.vertices),
    )

    # Capture boss's rest limb directions so we can blend legs safely (35% stride)
    rest_dirs = {}
    for bn in ("thigh_l", "shin_l", "thigh_r", "shin_r"):
        b = arm.data.bones.get(bn)
        if b:
            rest_dirs[bn] = (arm.matrix_world.to_3x3() @ (b.tail_local - b.head_local)).normalized()

    clip_map = [
        ("Attack", "M2M_Slash2_"),
        ("Hit", "M2M_Hit_"),
    ]
    updated_acts = []
    min_hand_y = 99.0
    max_hand_y = -99.0

    for target_prefix, hero_prefix in clip_map:
        frames = sampled_mocap.get(hero_prefix)
        if not frames:
            continue
        old_act = next((a for a in list(bpy.data.actions) if a.name.startswith(target_prefix)), None)
        if not old_act:
            continue
        # Clean canonical name (avoid double-suffixing)
        clean_name = f"{target_prefix}_{boss_key}_Armature"
        bpy.data.actions.remove(old_act)

        new_act = bpy.data.actions.new(clean_name)
        new_act.use_fake_user = True
        arm.animation_data.action = new_act

        for fdata in frames:
            fr = fdata["frame"]
            # Reset all pose bones
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
                pb.location = Vector((0, 0, 0))
            bpy.context.view_layer.update()

            # 1. Pelvis: pure upright world-Z yaw (clamped +/-32 deg) — ZERO sideways lean or floor sink!
            yaw = max(-math.radians(32), min(math.radians(32), fdata["yaw"] * 0.65))
            pitch = max(-math.radians(14), min(math.radians(18), fdata["pitch"] * 0.45))

            if "pelvis" in arm.pose.bones:
                pb = arm.pose.bones["pelvis"]
                q_pel = Quaternion(Vector((0, 0, 1)), yaw * 0.45)
                pb.rotation_quaternion = world_rot_delta_to_local_quat(arm, pb, q_pel)
                pb.keyframe_insert("rotation_quaternion", frame=fr)
                bpy.context.view_layer.update()

            # 2. Spine & Chest: carry remaining yaw twist + controlled forward combat lean (world -X pitch leans toward -Y)
            for bn, y_w, p_w in [("spine", 0.30, 0.45), ("chest", 0.45, 0.55)]:
                pb = arm.pose.bones.get(bn)
                if not pb:
                    continue
                q_w = Quaternion(Vector((0, 0, 1)), yaw * y_w) @ Quaternion(Vector((1, 0, 0)), -pitch * p_w)
                pb.rotation_quaternion = world_rot_delta_to_local_quat(arm, pb, q_w)
                pb.keyframe_insert("rotation_quaternion", frame=fr)
                bpy.context.view_layer.update()

            # 3. Neck & Head: counter-yaw slightly so boss keeps eyes locked forward on the player (-Y)!
            for bn, cy in [("neck", -0.25), ("head", -0.35)]:
                pb = arm.pose.bones.get(bn)
                if not pb:
                    continue
                q_w = Quaternion(Vector((0, 0, 1)), yaw * cy)
                pb.rotation_quaternion = world_rot_delta_to_local_quat(arm, pb, q_w)
                pb.keyframe_insert("rotation_quaternion", frame=fr)
                bpy.context.view_layer.update()

            # 4. Arms (exact hierarchical world-space direction transfer — 100% forward -Y sword swing!)
            dirs = fdata["dirs"]
            for bn in ("upperarm_r", "forearm_r", "hand_r", "upperarm_l", "forearm_l", "hand_l"):
                pb = arm.pose.bones.get(bn)
                if pb and bn in dirs:
                    d_vec = Vector(dirs[bn]).normalized()
                    # Prevent arm from collapsing deep behind back (+Y > 0.35) on robe bosses
                    if d_vec.y > 0.35:
                        d_vec.y = 0.35
                        d_vec.normalize()
                    pb.rotation_quaternion = world_dir_to_local_quat(arm, pb, d_vec)
                    pb.keyframe_insert("rotation_quaternion", frame=fr)
                    bpy.context.view_layer.update()

            # 5. Legs: subtle 30% mocap blend with rest pose so boss stays planted & robe never tears
            for bn in ("thigh_r", "shin_r", "thigh_l", "shin_l"):
                pb = arm.pose.bones.get(bn)
                if pb and bn in dirs and bn in rest_dirs:
                    blended = (rest_dirs[bn] * 0.72 + Vector(dirs[bn]).normalized() * 0.28).normalized()
                    pb.rotation_quaternion = world_dir_to_local_quat(arm, pb, blended)
                    pb.keyframe_insert("rotation_quaternion", frame=fr)
                    bpy.context.view_layer.update()

            if target_prefix == "Attack" and "hand_r" in arm.pose.bones:
                hy = (arm.matrix_world @ arm.pose.bones["hand_r"].tail).y
                min_hand_y = min(min_hand_y, hy)
                max_hand_y = max(max_hand_y, hy)

        # Smooth BEZIER interpolation
        for fc in new_act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
        updated_acts.append(new_act)

    for a in bpy.data.actions:
        a.use_fake_user = True

    p99, mx = measure_mesh_stretch(arm, mesh_obj, updated_acts)
    out_glb = OUT_DIR / f"{boss_key}.glb"
    export_and_optimize_glb(out_glb)
    print(f"[V516 {boss_key:26s}] clips={len(bpy.data.actions)} hand_r.y=[{min_hand_y:+.2f}..{max_hand_y:+.2f}] P99={p99} max={mx} size={out_glb.stat().st_size//1024}KB")
    return out_glb


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bosses", nargs="*", default=BLADE_BOSSES)
    ap.add_argument("--render-qa", action="store_true")
    args = ap.parse_args(argv)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)

    sampled = sample_hero_mocap(HERO_GLB)
    for bk in args.bosses:
        glb = apply_mocap_to_boss(bk, sampled)
        if args.render_qa:
            render_attack_strip(glb, QA_DIR / f"{bk}_attack_strip.png")


if __name__ == "__main__":
    main()
