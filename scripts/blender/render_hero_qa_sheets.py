#!/usr/bin/env python3
"""Render flank/motion/armed & X-Ray QA frames and emit automated hero rigging metrics JSON."""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description="Render hero QA frames and verify alignment/clip gates")
    ap.add_argument("--hero-glb", required=True)
    ap.add_argument("--weapon-glb", default="")
    ap.add_argument("--frames-dir", required=True)
    ap.add_argument("--metrics-json", required=True)
    ap.add_argument("--res", type=int, default=640)
    ap.add_argument("--fail-on-gate", action="store_true")
    return ap.parse_args(argv)


def clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)
    for arm in list(bpy.data.armatures):
        if arm.users == 0:
            bpy.data.armatures.remove(arm)


def setup_render(res: int) -> None:
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = res
    sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None:
        sc.world = bpy.data.worlds.new("QAWorld")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.09, 0.10, 0.12, 1.0)
        bg.inputs[1].default_value = 1.0
    sc.view_settings.view_transform = "Standard"


def add_lights() -> None:
    for name, loc, energy, color in (
        ("Key", (2.4, -2.8, 3.2), 180.0, (1.0, 0.96, 0.90)),
        ("Fill", (-2.6, -1.8, 2.0), 100.0, (0.78, 0.88, 1.0)),
        ("Rim", (0.2, 3.0, 2.6), 140.0, (0.95, 0.98, 1.0)),
    ):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = 2.0
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        direction = Vector((0.0, 0.0, 1.0)) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(lo)


def make_camera(loc: tuple[float, float, float], target: tuple[float, float, float], ortho_scale: float) -> bpy.types.Object:
    cd = bpy.data.cameras.new("QACam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    cd.clip_start = 0.01
    cd.clip_end = 50.0
    co = bpy.data.objects.new("QACam", cd)
    co.location = loc
    direction = Vector(target) - Vector(loc)
    co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(co)
    bpy.context.scene.camera = co
    return co


def set_action(arm: bpy.types.Object, action_name: str | None, frame: int | None = None) -> None:
    arm.animation_data_create()
    if action_name is None:
        arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)
        bpy.context.view_layer.update()
        return
    act = bpy.data.actions.get(action_name)
    if act is None:
        return
    arm.animation_data.action = act
    if hasattr(act, "slots") and len(act.slots) > 0:
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:
            pass
    f_start, f_end = act.frame_range
    if frame is None:
        frame = int(round(0.5 * (f_start + f_end)))
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def attach_weapon_preview(arm: bpy.types.Object, weapon_glb: str) -> list[bpy.types.Object]:
    if not weapon_glb or not os.path.isfile(weapon_glb):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(weapon_glb))
    new_objs = [o for o in bpy.data.objects if o not in before]
    wep_meshes = [o for o in new_objs if o.type == "MESH"]
    pb = arm.pose.bones.get("hand_r")
    if not wep_meshes or pb is None:
        return new_objs

    grip_bl = Vector((-0.0144, 0.0094, 0.0636))
    blade_bl = Vector((-0.2914, -0.9515, 0.0987)).normalized()

    parent_empty = bpy.data.objects.new("_WeaponPreviewSlot", None)
    bpy.context.scene.collection.objects.link(parent_empty)
    parent_empty.parent = arm
    parent_empty.parent_type = "BONE"
    parent_empty.parent_bone = "hand_r"
    parent_empty.location = grip_bl - Vector((0.0, pb.bone.length, 0.0))
    parent_empty.rotation_mode = "QUATERNION"
    parent_empty.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(blade_bl)
    parent_empty.scale = (0.95, 0.95, 0.95)

    for wm in wep_meshes:
        wm.parent = parent_empty
        wm.matrix_parent_inverse = Matrix.Identity(4)

    return new_objs + [parent_empty]


def remove_objs(objs: list[bpy.types.Object]) -> None:
    for obj in objs:
        if obj.name not in bpy.data.objects:
            continue
        me = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if me and getattr(me, "users", 0) == 0:
            try:
                bpy.data.meshes.remove(me)
            except Exception:
                pass


def build_xray_bone_meshes(arm: bpy.types.Object) -> list[bpy.types.Object]:
    objs: list[bpy.types.Object] = []

    def make_mat(name: str, col: tuple[float, float, float]) -> bpy.types.Material:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (*col, 1.0)
        em.inputs[1].default_value = 1.6
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(em.outputs[0], out.inputs[0])
        return mat

    mat_arm = make_mat("BoneArm", (0.10, 0.95, 1.00))
    mat_leg = make_mat("BoneLeg", (1.00, 0.80, 0.15))
    mat_core = make_mat("BoneCore", (1.00, 0.38, 0.28))
    mat_joint = make_mat("BoneJoint", (1.00, 1.00, 1.00))

    deps = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(deps)
    for pb in arm_eval.pose.bones:
        bn = pb.name
        if "leaf" in bn or bn == "root" or any(bn.startswith(p) for p in ("index_", "middle_", "ring_", "pinky_", "thumb_")):
            continue
        p0 = arm_eval.matrix_world @ pb.head
        p1 = arm_eval.matrix_world @ pb.tail
        vec = p1 - p0
        if vec.length < 1e-4:
            continue
        mat = mat_arm if any(k in bn for k in ("clavicle", "upperarm", "lowerarm", "hand")) else (
            mat_leg if any(k in bn for k in ("thigh", "calf", "foot", "ball")) else mat_core
        )
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.0085, depth=vec.length, location=(p0 + p1) * 0.5)
        cyl = bpy.context.active_object
        cyl.rotation_mode = "QUATERNION"
        cyl.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(vec.normalized())
        cyl.data.materials.append(mat)
        objs.append(cyl)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.014, location=p0)
        sph = bpy.context.active_object
        sph.data.materials.append(mat_joint)
        objs.append(sph)
    return objs


def make_xray_hero_mat() -> bpy.types.Material:
    mat = bpy.data.materials.new("HeroXrayShell")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.32, 0.36, 0.44, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.65
    bsdf.inputs["Alpha"].default_value = 0.36
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def compute_metrics(mesh: bpy.types.Object, arm: bpy.types.Object) -> dict:
    verts = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
    ground_z_rest = round(float(min(v.z for v in verts)), 4)

    armpit_profile = {}
    for x0 in (0.20, 0.24, 0.28, 0.32, 0.36):
        x1 = round(x0 + 0.04, 2)
        pl = [v.z for v in verts if x0 <= v.x < x1 and v.z > 1.05]
        pr = [v.z for v in verts if x0 <= -v.x < x1 and v.z > 1.05]
        key = f"{x0:.2f}-{x1:.2f}"
        armpit_profile[key] = {
            "L_min_z": round(float(min(pl)), 4) if pl else None,
            "L_max_z": round(float(max(pl)), 4) if pl else None,
            "R_min_z": round(float(min(pr)), 4) if pr else None,
            "R_max_z": round(float(max(pr)), 4) if pr else None,
        }

    bone_centering = {}
    for side in ("l", "r"):
        for bn, use_mid in ((f"upperarm_{side}", True), (f"lowerarm_{side}", False), (f"hand_{side}", False)):
            b = arm.data.bones.get(bn)
            if b is None:
                bone_centering[bn] = {"missing": True, "in_mesh": False}
                continue
            pt = arm.matrix_world @ ((b.head_local + b.tail_local) * 0.5 if use_mid else b.head_local)
            pts = [v for v in verts if abs(v.x - pt.x) <= 0.03 and v.z >= 1.14]
            if not pts:
                bone_centering[bn] = {"in_mesh": False, "dY": None, "dZ": None}
                continue
            my = statistics.median(v.y for v in pts)
            mz = statistics.median(v.z for v in pts)
            in_y = min(v.y for v in pts) <= pt.y <= max(v.y for v in pts)
            in_z = min(v.z for v in pts) <= pt.z <= max(v.z for v in pts)
            bone_centering[bn] = {
                "dY": round(float(pt.y - my), 4),
                "dZ": round(float(pt.z - mz), 4),
                "in_y": bool(in_y),
                "in_z": bool(in_z),
                "in_mesh": bool(in_y and in_z),
            }

        fb_name = f"foot_{side}"
        fb = arm.data.bones.get(fb_name)
        if fb is None:
            bone_centering[fb_name] = {"missing": True, "in_mesh": False}
            continue
        pt = arm.matrix_world @ fb.head_local
        pts = [v for v in verts if abs(v.z - pt.z) <= 0.03 and (v.x >= 0.0 if side == "l" else v.x <= 0.0)]
        if not pts:
            bone_centering[fb_name] = {"in_mesh": False, "dX": None, "dY": None}
            continue
        mx = statistics.median(v.x for v in pts)
        my = statistics.median(v.y for v in pts)
        in_x = min(v.x for v in pts) <= pt.x <= max(v.x for v in pts)
        in_y = min(v.y for v in pts) <= pt.y <= max(v.y for v in pts)
        bone_centering[fb_name] = {
            "dX": round(float(pt.x - mx), 4),
            "dY": round(float(pt.y - my), 4),
            "in_x": bool(in_x),
            "in_y": bool(in_y),
            "in_mesh": bool(in_x and in_y),
        }

    clips = {}
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if not act.name.startswith("M2M_"):
            continue
        rot_active = 0
        max_kfs = 0
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    bones_rot = set()
                    for fc in cb.fcurves:
                        n_kf = len(fc.keyframe_points)
                        if n_kf > max_kfs:
                            max_kfs = n_kf
                        if fc.data_path.endswith(".rotation_quaternion") and n_kf >= 2:
                            vals = [kp.co[1] for kp in fc.keyframe_points]
                            if (max(vals) - min(vals)) > 1e-3 and '"' in fc.data_path:
                                bones_rot.add(fc.data_path.split('"')[1])
                    rot_active = max(rot_active, len(bones_rot))
        clips[act.name] = {
            "max_kfs": int(max_kfs),
            "active_rot_bones": int(rot_active),
            "frame_range": [round(float(v), 1) for v in act.frame_range],
        }

    m2m_list = list(clips.values())
    all_8_clips_animated = (
        len(m2m_list) == 8
        and all(c["max_kfs"] >= 10 and c["active_rot_bones"] >= 10 for c in m2m_list)
    )
    all_limb_bones_in_mesh = all(b["in_mesh"] for b in bone_centering.values())

    return {
        "ground_z_rest": ground_z_rest,
        "armpit_profile": armpit_profile,
        "bone_centering": bone_centering,
        "clips": clips,
        "gates": {
            "all_8_clips_animated": all_8_clips_animated,
            "all_limb_bones_in_mesh": all_limb_bones_in_mesh,
        },
    }


def main() -> int:
    args = parse_args()
    frames_dir = Path(args.frames_dir).resolve()
    frames_dir.mkdir(parents=True, exist_ok=True)
    metrics_path = Path(args.metrics_json).resolve()
    metrics_path.parent.mkdir(parents=True, exist_ok=True)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(Path(args.hero_glb).resolve()))
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    mesh = next((o for o in bpy.data.objects if o.type == "MESH"), None)
    if arm is None or mesh is None:
        raise RuntimeError(f"Expected armature and mesh in {args.hero_glb}")

    setup_render(args.res)
    add_lights()
    if arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True

    set_action(arm, None)
    metrics = compute_metrics(mesh, arm)
    metrics_path.write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[HeroQA] Saved metrics -> {metrics_path}")
    print(f"[HeroQA] Gates: {metrics['gates']}")

    has_weapon = bool(args.weapon_glb and os.path.isfile(args.weapon_glb))
    flank_shots = [
        ("flank_idle_front.png", "M2M_Idle", 10, (0.0, -3.5, 1.15), (0.0, 0.0, 1.05), 1.35, False),
        ("flank_idle_back.png", "M2M_Idle", 10, (0.0, 3.5, 1.15), (0.0, 0.0, 1.05), 1.35, False),
        ("flank_idle_right.png", "M2M_Idle", 10, (-3.5, 0.0, 1.15), (0.0, 0.0, 1.05), 1.35, False),
        ("flank_tpose_front.png", None, None, (0.0, -3.5, 1.05), (0.0, 0.0, 1.00), 1.95, False),
        ("flank_slash2_f5.png", "M2M_Slash2", 5, (-2.6, -2.4, 1.15), (0.0, 0.0, 1.00), 1.85, False),
        ("flank_armed_idle.png", "M2M_Idle", 10, (-2.4, -2.6, 1.15), (0.0, 0.0, 0.95), 2.15, has_weapon),
    ]
    for fname, aname, fr, loc, tgt, scale, armed in flank_shots:
        set_action(arm, aname, fr)
        wep_objs = attach_weapon_preview(arm, args.weapon_glb) if armed else []
        cam = make_camera(loc, tgt, scale)
        bpy.context.scene.render.filepath = str(frames_dir / fname)
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
        if wep_objs:
            remove_objs(wep_objs)

    mesh.data.materials.clear()
    mesh.data.materials.append(make_xray_hero_mat())
    xray_shots = [
        ("xray_tpose_front.png", None, None, (0.0, -3.5, 0.95), (0.0, 0.0, 0.90), 2.00),
        ("xray_tpose_back.png", None, None, (0.0, 3.5, 0.95), (0.0, 0.0, 0.90), 2.00),
        ("xray_tpose_right.png", None, None, (-3.5, 0.0, 0.95), (0.0, 0.0, 0.90), 2.00),
        ("xray_idle_front.png", "M2M_Idle", 10, (0.0, -3.5, 0.95), (0.0, 0.0, 0.90), 2.00),
    ]
    for fname, aname, fr, loc, tgt, scale in xray_shots:
        set_action(arm, aname, fr)
        b_objs = build_xray_bone_meshes(arm)
        cam = make_camera(loc, tgt, scale)
        bpy.context.scene.render.filepath = str(frames_dir / fname)
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
        remove_objs(b_objs)

    if args.fail_on_gate:
        failed = [k for k, v in metrics["gates"].items() if not v]
        if failed:
            print(f"[HeroQA] FAIL gate(s): {failed}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
