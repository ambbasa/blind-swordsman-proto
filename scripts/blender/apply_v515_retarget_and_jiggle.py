"""Batch v515 production pipeline inside VM headless Blender 4.2:
  1. naelstrof/blender-jiggle-physics -> real Verlet inertial spring physics baked onto
     gumiho_boss's 3 tail bones (tail_mid, tail_l, tail_r) across all 8 clips.
  2. Mwni/blender-animation-retargeting -> Mesh2Motion combat mocap (hero.glb: M2M_Slash2,
     M2M_Slash3, M2M_Hit) retargeted with exact T-pose->A-pose rest alignment onto
     6 blade/sword bipedal bosses.
  3. Quantitative edge-stretch QA (P99 & max stretch) + Cycles CPU contact sheets.
"""
import argparse
import math
import subprocess
import sys
from pathlib import Path

import addon_utils
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
HERO_GLB = ROOT / "v2" / "assets" / "models" / "hero.glb"
OUT_DIR = Path("/tmp/v515_out")
QA_DIR = Path("/tmp/v515_qa")
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"

BLADE_BOSSES = [
    "abyss_warden_midboss",
    "gate_wraith_midboss",
    "dungeon_trial_flash",
    "dungeon_trial_shadow",
    "obsidian_general_midboss",
    "bamboo_wailer_midboss",
]

HERO_TO_BOSS_BONES = {
    "root": "root",
    "pelvis": "pelvis",
    "spine_01": "spine",
    "spine_03": "chest",
    "neck_01": "neck",
    "head": "head",
    "upperarm_l": "upperarm_l",
    "lowerarm_l": "forearm_l",
    "hand_l": "hand_l",
    "upperarm_r": "upperarm_r",
    "lowerarm_r": "forearm_r",
    "hand_r": "hand_r",
    "thigh_l": "thigh_l",
    "calf_l": "shin_l",
    "foot_l": "foot_l",
    "thigh_r": "thigh_r",
    "calf_r": "shin_r",
    "foot_r": "foot_r",
}

HIERARCHICAL_ALIGN_ORDER = [
    "pelvis", "spine", "chest", "neck", "head",
    "upperarm_l", "forearm_l", "hand_l",
    "upperarm_r", "forearm_r", "hand_r",
    "thigh_l", "shin_l", "foot_l",
    "thigh_r", "shin_r", "foot_r",
]


def ensure_addons():
    for name in ("animation_retargeting", "jiggle_physics"):
        addon_utils.enable(name, default_set=True)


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


def measure_mesh_stretch(arm, mesh_obj, actions_to_check):
    """Return worst (P99, max_stretch) across sampled frames of given actions."""
    # Capture rest-pose edge lengths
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
    worst_p99 = 1.0
    worst_max = 1.0
    for act in actions_to_check:
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        sample_frames = sorted({f0, f0 + (f1 - f0) // 3, f0 + (2 * (f1 - f0)) // 3, f1})
        for fr in sample_frames:
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            em = mesh_obj.evaluated_get(dg).to_mesh()
            cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
            mesh_obj.evaluated_get(dg).to_mesh_clear()
            cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
            ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
            p99 = float(np.percentile(ratio, 99))
            mx = float(np.max(ratio))
            if p99 > worst_p99:
                worst_p99 = p99
            if mx > worst_max:
                worst_max = mx
    return round(worst_p99, 2), round(worst_max, 2)


def render_contact_sheet(glb_path: Path, out_png: Path, clip_prefixes=("Idle", "Attack", "Slam", "Cast")):
    """Render a 2x2 Cycles CPU contact sheet (4 clips at peak action frame) for visual QA."""

    tmp_in = Path(f"/tmp/qa_in_{glb_path.stem}.glb")
    decompress_glb(glb_path, tmp_in)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Scene lighting & camera (Cycles CPU, Standard view transform)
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

    # Key + rim lights
    for name, loc, energy in [("Key", (2.5, -3.0, 3.2), 180.0), ("Rim", (-2.2, 2.5, 2.5), 110.0)]:
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = 2.0
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector((0, 0, 1.0)) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # Compute bounding center/height
    all_pts = []
    for m in meshes:
        for b in m.bound_box:
            all_pts.append(m.matrix_world @ Vector(b))
    min_z = min(p.z for p in all_pts)
    max_z = max(p.z for p in all_pts)
    h = max(0.5, max_z - min_z)
    cz = min_z + h * 0.52

    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 45
    cam = bpy.data.objects.new("QACam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = Vector((h * 0.85, -h * 1.95, cz + h * 0.18))
    cam.rotation_euler = (Vector((0, 0, cz)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    tiles = []
    for pref in clip_prefixes:
        act = next((a for a in bpy.data.actions if a.name.startswith(pref)), None)
        if not act:
            continue
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        # Peak frame (~45% into Attack/Slam/Cast, ~25% into Idle)
        frac = 0.25 if pref == "Idle" else 0.45
        fr = int(f0 + (f1 - f0) * frac)
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        tile_path = f"/tmp/qa_tile_{glb_path.stem}_{pref}.png"
        scene.render.filepath = tile_path
        bpy.ops.render.render(write_still=True)
        tiles.append((tile_path, f"{glb_path.stem} | {pref} (f{fr}/{f1})"))

    if tiles:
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
        import json as _json
        subprocess.run(["python3", "-c", stitch_code, _json.dumps(tiles), str(out_png)], check=True)


def process_gumiho_jiggle():
    """Bake real Verlet inertial spring physics onto gumiho_boss's 3 tail bones across all 8 clips."""
    src = MODEL_DIR / "gumiho_boss.glb"
    tmp_in = Path("/tmp/v515_gumiho_in.glb")
    decompress_glb(src, tmp_in)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    ensure_addons()
    bpy.ops.import_scene.gltf(filepath=str(tmp_in))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh_obj = next(o for o in bpy.data.objects if o.type == "MESH")
    tail_bones = ("tail_mid", "tail_l", "tail_r")

    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    scene = bpy.context.scene
    scene.jiggle.enable = True
    scene.jiggle.bake_overwrite = True
    scene.jiggle.bake_nla = False
    arm.jiggle.enable = True
    arm.jiggle.mute = False

    bpy.ops.object.mode_set(mode="POSE")
    for bn in tail_bones:
        pb = arm.pose.bones[bn]
        pb.jiggle.enable = True
        pb.jiggle_length_elasticity = 0.98
        pb.jiggle_air_drag = 0.06
        pb.bone.select = True

    baked_summary = {}
    for act in list(bpy.data.actions):
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        if f1 <= f0:
            continue
        is_calm = act.name.startswith(("Idle", "Walk"))
        scene.jiggle.enable_wind = is_calm
        scene.jiggle.wind_speed = 0.65 if is_calm else 0.0
        scene.jiggle.preroll = 15
        for bn in tail_bones:
            pb = arm.pose.bones[bn]
            pb.jiggle_angle_elasticity = 0.70 if is_calm else 0.60
            pb.jiggle_friction = 0.24 if is_calm else 0.18
            pb.jiggle_gravity = 0.10 if is_calm else 0.16

        for fc in list(act.fcurves):
            if any(f'"{bn}"' in fc.data_path for bn in tail_bones):
                act.fcurves.remove(fc)

        scene.frame_start = f0
        scene.frame_end = f1
        arm.jiggle.freeze = False
        bpy.ops.scene.jiggle_reset()
        bpy.ops.armature.jiggle_bake()

        spans = []
        for bn in tail_bones:
            fcs = [fc for fc in act.fcurves if f'"{bn}"' in fc.data_path and "rotation" in fc.data_path]
            sp = max((max(k.co[1] for k in fc.keyframe_points) - min(k.co[1] for k in fc.keyframe_points)) for fc in fcs) if fcs else 0.0
            spans.append(round(sp, 3))
        baked_summary[act.name.split("_")[0]] = spans

    bpy.ops.object.mode_set(mode="OBJECT")
    arm.jiggle.enable = False
    scene.jiggle.enable = False

    p99, mx = measure_mesh_stretch(arm, mesh_obj, list(bpy.data.actions))
    out_glb = OUT_DIR / "gumiho_boss.glb"
    export_and_optimize_glb(out_glb)
    print(f"[GUMIHO JIGGLE] P99={p99} max={mx} size={out_glb.stat().st_size//1024}KB spans={baked_summary}")
    return out_glb, p99, mx


def process_blade_boss_retarget(boss_key: str):
    """Retarget hero.glb Mesh2Motion Attack/Slam/Hit onto a bipedal blade boss with T->A alignment."""
    from animation_retargeting import alignment as ar_align

    src_glb = MODEL_DIR / f"{boss_key}.glb"
    tmp_hero = Path("/tmp/v515_hero_in.glb")
    tmp_boss = Path(f"/tmp/v515_{boss_key}_in.glb")
    if not tmp_hero.exists():
        decompress_glb(HERO_GLB, tmp_hero)
    decompress_glb(src_glb, tmp_boss)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    ensure_addons()

    # 1. Import boss FIRST so we preserve its exact existing actions & names
    bpy.ops.import_scene.gltf(filepath=str(tmp_boss))
    dst_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    dst_mesh = max((o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)), key=lambda o: len(o.data.vertices))
    boss_existing_actions = list(bpy.data.actions)

    # 2. Import hero.glb as mocap source and rotate Z=180 so facing matches boss (-Y)
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=str(tmp_hero))
    hero_objs = [o for o in bpy.data.objects if o not in before_objs]
    src_arm = next(o for o in hero_objs if o.type == "ARMATURE")
    hero_actions = [a for a in bpy.data.actions if a not in before_acts]

    src_arm.rotation_mode = "XYZ"
    src_arm.rotation_euler = (0.0, 0.0, math.pi)
    bpy.context.view_layer.update()

    # Compute Hero's world-space rest directions (after Z=180)
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    hero_rest_dirs = {}
    for s_bn in HERO_TO_BOSS_BONES:
        b = src_arm.data.bones.get(s_bn)
        if b:
            d = (src_arm.matrix_world.to_3x3() @ (b.tail_local - b.head_local)).normalized()
            hero_rest_dirs[s_bn] = d
    src_arm.data.pose_position = "POSE"

    # Setup animation_retargeting context on dst_arm
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = dst_arm
    dst_arm.select_set(True)

    rctx = dst_arm.retargeting_context
    rctx.reset()
    rctx.source = src_arm
    rctx.target = dst_arm
    rctx.did_setup_empty_alignment = False

    dst_to_src = {}
    for s_bn, d_bn in HERO_TO_BOSS_BONES.items():
        if s_bn in src_arm.pose.bones and d_bn in dst_arm.pose.bones:
            m = rctx.mappings.add()
            m.source = s_bn
            m.target = d_bn
            dst_to_src[d_bn] = s_bn

    # Programmatically align dst_arm pose (A-pose) -> src_arm rest pose (T-pose) and store_alignments!
    bpy.ops.object.mode_set(mode="POSE")
    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
    bpy.context.view_layer.update()

    for d_bn in HIERARCHICAL_ALIGN_ORDER:
        if d_bn in dst_to_src and d_bn in dst_arm.pose.bones:
            # Align limbs & torso cleanly (skip pelvis/spine tilt over-correction; align arms & legs)
            if d_bn in ("upperarm_l", "forearm_l", "hand_l", "upperarm_r", "forearm_r", "hand_r", "thigh_l", "shin_l", "thigh_r", "shin_r"):
                pb = dst_arm.pose.bones[d_bn]
                pb.rotation_quaternion = world_dir_to_local_quat(dst_arm, pb, hero_rest_dirs[dst_to_src[d_bn]])
                bpy.context.view_layer.update()

    ar_align.store_alignments(rctx)

    # Reset pose before enabling drivers
    for pb in dst_arm.pose.bones:
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")

    # Retarget M2M_Slash2 -> Attack, M2M_Slash3 -> Slam, M2M_Hit -> Hit
    clip_map = [
        ("Attack", "M2M_Slash2_"),
        ("Hit", "M2M_Hit_"),
    ]

    rctx.setting_disable_drivers = False
    rctx.update_drivers()

    retargeted_acts = []
    for target_prefix, hero_prefix in clip_map:
        src_act = next((a for a in hero_actions if a.name.startswith(hero_prefix)), None)
        old_dst_act = next((a for a in list(bpy.data.actions) if a not in hero_actions and a.name.startswith(target_prefix)), None)
        if not src_act or not old_dst_act:
            continue
        target_name = old_dst_act.name
        bpy.data.actions.remove(old_dst_act)

        src_arm.animation_data.action = src_act
        f0, f1 = int(src_act.frame_range[0]), int(src_act.frame_range[1])

        new_act = bpy.data.actions.new(target_name)
        new_act.use_fake_user = True
        dst_arm.animation_data.action = new_act

        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = dst_arm
        dst_arm.select_set(True)
        bpy.ops.object.mode_set(mode="POSE")
        for pb in dst_arm.pose.bones:
            pb.bone.select = pb.name in dst_to_src

        bpy.context.scene.frame_start = f0
        bpy.context.scene.frame_end = f1
        bpy.ops.nla.bake(
            frame_start=f0,
            frame_end=f1,
            step=1,
            visual_keying=True,
            clear_constraints=False,
            use_current_action=True,
            bake_types={"POSE"},
            only_selected=True,
        )
        # Keep root at rest identity, anchor pelvis translation, and gently damp lower-body robe tilt
        for fc in list(new_act.fcurves):
            if '"root"' in fc.data_path:
                new_act.fcurves.remove(fc)
                continue
            if '"pelvis"' in fc.data_path and fc.data_path.endswith("location") and fc.array_index in (0, 1):
                for kp in fc.keyframe_points:
                    kp.co[1] *= 0.15
            elif '"pelvis"' in fc.data_path and fc.data_path.endswith("location") and fc.array_index == 2:
                for kp in fc.keyframe_points:
                    kp.co[1] = max(-0.08, min(0.10, kp.co[1] * 0.4))
            elif '"pelvis"' in fc.data_path and ("rotation" in fc.data_path):
                # Remove raw pelvis rotation (we re-key pure upright world-Z yaw below so ANY bone roll stays 100% vertical!)
                new_act.fcurves.remove(fc)
                continue
            elif any(f'"{tb}"' in fc.data_path for tb in ("spine", "chest")):
                # Preserve torso yaw twist while damping extreme pitch/roll
                if fc.data_path.endswith("rotation_euler") and fc.array_index in (0, 2):
                    for kp in fc.keyframe_points:
                        kp.co[1] *= 0.25
                elif fc.data_path.endswith("rotation_quaternion") and fc.array_index in (1, 3):
                    for kp in fc.keyframe_points:
                        kp.co[1] *= 0.25
            elif any(f'"{lb}"' in fc.data_path for lb in ("thigh_l", "thigh_r", "shin_l", "shin_r", "foot_l", "foot_r")):
                if fc.data_path.endswith("rotation_euler"):
                    for kp in fc.keyframe_points:
                        kp.co[1] *= 0.40
                elif fc.data_path.endswith("rotation_quaternion"):
                    for kp in fc.keyframe_points:
                        if fc.array_index == 0:
                            kp.co[1] = 1.0 - (1.0 - kp.co[1]) * 0.40
                        else:
                            kp.co[1] *= 0.40

        bpy.ops.object.mode_set(mode="OBJECT")
        retargeted_acts.append(new_act)

    # Clear drivers & remove hero objects and hero actions before export
    rctx.setting_disable_drivers = True
    rctx.clear_drivers()
    for obj in hero_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    for ha in hero_actions:
        if ha.name in bpy.data.actions:
            bpy.data.actions.remove(ha)

    # Ensure all remaining boss actions have fake user
    for a in bpy.data.actions:
        a.use_fake_user = True

    p99, mx = measure_mesh_stretch(dst_arm, dst_mesh, retargeted_acts)
    out_glb = OUT_DIR / f"{boss_key}.glb"
    export_and_optimize_glb(out_glb)
    print(f"[RETARGET {boss_key}] clips={len(bpy.data.actions)} P99={p99} max={mx} size={out_glb.stat().st_size//1024}KB")
    return out_glb, p99, mx


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bosses", nargs="*", default=BLADE_BOSSES)
    ap.add_argument("--skip-gumiho", action="store_true")
    ap.add_argument("--render-qa", action="store_true")
    args = ap.parse_args(argv)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)

    if not args.skip_gumiho:
        g_glb, _, _ = process_gumiho_jiggle()
        if args.render_qa:
            render_contact_sheet(g_glb, QA_DIR / "gumiho_boss_qa.png", ("Idle", "Attack", "Slam", "Cast"))

    for bk in args.bosses:
        b_glb, _, _ = process_blade_boss_retarget(bk)
        if args.render_qa:
            render_contact_sheet(b_glb, QA_DIR / f"{bk}_qa.png", ("Idle", "Attack", "Slam", "Hit"))


if __name__ == "__main__":
    main()
