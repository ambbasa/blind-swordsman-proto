"""Headless Blender 4.2 pipeline integrating:
  1. Mwni/blender-animation-retargeting (external Mixamo/FBX/GLB mocap -> boss armature)
  2. naelstrof/blender-jiggle-physics (real inertial spring physics baked into tail/cape/cloth bones)

Usage:
  BLENDER_USER_SCRIPTS=/tmp/blender_scripts /home/spark/.local/blender-4.2/blender \
      --background --python scripts/blender/retarget_and_jiggle_pipeline.py -- --test-jiggle --test-retarget
"""
import argparse
import subprocess
import sys
from pathlib import Path
import addon_utils
import bpy

GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"


def ensure_addons():
    status = {}
    for name in ("animation_retargeting", "jiggle_physics"):
        addon_utils.enable(name, default_set=True)
        loaded, enabled = addon_utils.check(name)
        status[name] = (loaded, enabled)
    return status


def _action_fcurves(act):
    if hasattr(act, "fcurves"):
        return act.fcurves
    return []


def bake_jiggle_on_bones(
    arm,
    bone_names,
    angle_elasticity=0.55,
    length_elasticity=0.80,
    gravity=0.35,
    friction=0.18,
    air_drag=0.05,
    preroll=12,
    actions=None,
):
    """Enable blender-jiggle-physics on specified secondary-motion bones and bake inertial keyframes."""
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)

    scene = bpy.context.scene
    scene.jiggle.enable = True
    scene.jiggle.bake_overwrite = True
    scene.jiggle.bake_nla = False
    scene.jiggle.preroll = preroll

    arm.jiggle.enable = True
    arm.jiggle.mute = False
    arm.jiggle.freeze = False

    bpy.ops.object.mode_set(mode="POSE")

    active_bones = []
    for bn in bone_names:
        pb = arm.pose.bones.get(bn)
        if pb:
            pb.jiggle.enable = True
            pb.jiggle_angle_elasticity = angle_elasticity
            pb.jiggle_length_elasticity = length_elasticity
            pb.jiggle_gravity = gravity
            pb.jiggle_friction = friction
            pb.jiggle_air_drag = air_drag
            pb.bone.select = True
            active_bones.append(bn)

    if not active_bones:
        bpy.ops.object.mode_set(mode="OBJECT")
        return {}

    target_actions = actions if actions is not None else list(bpy.data.actions)
    report = {}
    for act in target_actions:
        if not arm.animation_data:
            arm.animation_data_create()
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        if f1 <= f0:
            continue
        scene.frame_start = f0
        scene.frame_end = f1

        # Remove any existing static/procedural curves on target jiggle bones before simulation
        fcurves = _action_fcurves(act)
        for fc in list(fcurves):
            if any(f'"{bn}"' in fc.data_path for bn in active_bones):
                fcurves.remove(fc)

        arm.jiggle.freeze = False
        bpy.ops.scene.jiggle_reset()
        res = bpy.ops.armature.jiggle_bake()

        stats = {}
        for bn in active_bones:
            fcs = [fc for fc in _action_fcurves(act) if f'"{bn}"' in fc.data_path and "rotation" in fc.data_path]
            kf_count = sum(len(fc.keyframe_points) for fc in fcs)
            max_span = 0.0
            for fc in fcs:
                vals = [kp.co[1] for kp in fc.keyframe_points]
                if vals:
                    max_span = max(max_span, max(vals) - min(vals))
            stats[bn] = {"rot_keyframes": kf_count, "max_rot_span": round(max_span, 4)}
        report[act.name] = {"result": list(res), "frames": f"{f0}-{f1}", "bones": stats}

    bpy.ops.object.mode_set(mode="OBJECT")
    return report


def retarget_mocap_action(src_arm, dst_arm, bone_map, src_action=None, out_action_name="Retargeted_Action"):
    """Headless Blender 4.2 wrapper around Mwni/blender-animation-retargeting drivers + NLA bake."""
    if src_action is not None:
        if not src_arm.animation_data:
            src_arm.animation_data_create()
        src_arm.animation_data.action = src_action
    else:
        src_action = src_arm.animation_data.action if src_arm.animation_data else None
    if src_action is None:
        raise ValueError("Source armature has no active action")

    f0, f1 = int(src_action.frame_range[0]), int(src_action.frame_range[1])
    if f1 <= f0:
        raise ValueError(f"Invalid source action frame range: {f0}..{f1}")

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = dst_arm
    dst_arm.select_set(True)

    rctx = dst_arm.retargeting_context
    rctx.reset()
    rctx.source = src_arm
    rctx.target = dst_arm
    rctx.did_setup_empty_alignment = True

    mapped = []
    for src_bn, dst_bn in bone_map.items():
        if src_bn in src_arm.pose.bones and dst_bn in dst_arm.pose.bones:
            m = rctx.mappings.add()
            m.source = src_bn
            m.target = dst_bn
            mapped.append((src_bn, dst_bn))

    if not mapped:
        raise ValueError("No valid bone pairs matched between source and target armatures")

    rctx.setting_disable_drivers = False
    rctx.update_drivers()

    # Prepare destination action and bake via Blender 4.2 nla.bake
    if not dst_arm.animation_data:
        dst_arm.animation_data_create()
    dst_act = bpy.data.actions.new(out_action_name)
    dst_arm.animation_data.action = dst_act

    bpy.ops.object.mode_set(mode="POSE")
    for pb in dst_arm.pose.bones:
        pb.bone.select = any(dst_bn == pb.name for _, dst_bn in mapped)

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

    rctx.setting_disable_drivers = True
    rctx.clear_drivers()
    bpy.ops.object.mode_set(mode="OBJECT")

    rot_curves = [fc for fc in _action_fcurves(dst_act) if "rotation" in fc.data_path]
    max_span = 0.0
    for fc in rot_curves:
        vals = [kp.co[1] for kp in fc.keyframe_points]
        if vals:
            max_span = max(max_span, max(vals) - min(vals))

    return {
        "action": dst_act.name,
        "frames": f"{f0}-{f1}",
        "mapped_bones": len(mapped),
        "fcurves": len(_action_fcurves(dst_act)),
        "max_rot_span": round(max_span, 4),
    }


def run_test_jiggle():
    st = ensure_addons()
    print("[ADDONS]", st)
    src = Path("v2/assets/models/monsters/gumiho_boss.glb")
    tmp = Path("/tmp/gumiho_jiggle_test_in.glb")
    subprocess.run([GLTF_TRANSFORM, "copy", str(src), str(tmp)], check=True, stdout=subprocess.DEVNULL)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ensure_addons()
    bpy.ops.import_scene.gltf(filepath=str(tmp))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    atk = [a for a in bpy.data.actions if a.name.startswith(("Attack", "Slam", "Cast"))]
    rep = bake_jiggle_on_bones(arm, ("tail_mid", "tail_l", "tail_r"), actions=atk)
    for k, v in rep.items():
        print(f"[JIGGLE BAKED] {k}: {v}")


def run_test_retarget():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ensure_addons()

    src_glb = Path("v2/assets/models/hero.glb")
    dst_glb = Path("v2/assets/models/monsters/abyss_warden_midboss.glb")
    tmp_src = Path("/tmp/retarget_src_hero.glb")
    tmp_dst = Path("/tmp/retarget_dst_boss.glb")
    subprocess.run([GLTF_TRANSFORM, "copy", str(src_glb), str(tmp_src)], check=True, stdout=subprocess.DEVNULL)
    subprocess.run([GLTF_TRANSFORM, "copy", str(dst_glb), str(tmp_dst)], check=True, stdout=subprocess.DEVNULL)

    bpy.ops.import_scene.gltf(filepath=str(tmp_src))
    src_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    src_arm.name = "SrcHeroArmature"
    src_actions = list(bpy.data.actions)

    bpy.ops.import_scene.gltf(filepath=str(tmp_dst))
    dst_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE" and o != src_arm)
    dst_arm.name = "DstBossArmature"

    # Pick an active combat/walk action from hero.glb
    pick_act = next(
        (a for a in src_actions if any(k in a.name.lower() for k in ("slash", "attack", "walk", "run"))),
        src_actions[0],
    )

    # Map UE/Mesh2Motion or Mixamo bones -> boss humanoid bones
    m2m_to_boss = {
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
    # Auto-resolve exact source bone names if hero.glb uses slightly different prefixes
    src_names = {b.name.lower(): b.name for b in src_arm.pose.bones}
    dst_names = {b.name.lower(): b.name for b in dst_arm.pose.bones}
    resolved = {}
    for s_key, d_key in m2m_to_boss.items():
        if s_key.lower() in src_names and d_key.lower() in dst_names:
            resolved[src_names[s_key.lower()]] = dst_names[d_key.lower()]

    if not resolved:
        print("[RETARGET DEBUG] src bones sample:", list(src_names.values())[:15])
        print("[RETARGET DEBUG] dst bones sample:", list(dst_names.values())[:15])
        return

    res = retarget_mocap_action(
        src_arm,
        dst_arm,
        resolved,
        src_action=pick_act,
        out_action_name=f"Retarget_{pick_act.name}",
    )
    print(f"[RETARGET BAKED] src_action={pick_act.name} -> {res}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--test-jiggle", action="store_true")
    ap.add_argument("--test-retarget", action="store_true")
    args = ap.parse_args(argv)
    if args.test_jiggle:
        run_test_jiggle()
    if args.test_retarget:
        run_test_retarget()
