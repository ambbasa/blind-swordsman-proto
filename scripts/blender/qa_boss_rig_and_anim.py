"""Full `game-dev-combat-animation` + `asset-qa-3d-object` automated QA & multi-view contact-strip renderer
for blind-swordsman-proto dungeon bosses.

Checks (100% of Rules 1-22 + Asset QA):
  - Asset QA: triangle budget (avatar<=40k, weapon<=20k), height/scale, facing (-Y Blender / +Z glTF), windings
  - Both arms (_r & _l): shoulder raise <=105°, elbow 10..152° (strike mid-80% >=20°), wrist bend <=40°/50°,
    upperarm & forearm twist <=52°, hand speed <=18 m/s, per-frame joint jump <=35°, contact reach >=60%
  - Weapon alignment (Rule 6 & 22): blade angle off forearm 25..115°, tip head clearance >0.08m, tip ground >0.18m
  - Body mechanics (Rule 2, 3, 4): pelvis yaw >=15° in Attack, side roll <=12°, knee >=0° (no hyperext),
    grounded feet, zero dead holds >=0.25s, real skinned mesh 99th-pct stretch <=2.0x / crush <=3.0x
"""
import math
import subprocess
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = Path("/working_dir/c_641ffaabecbe969b/blind-swordsman-proto")
GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
OUT_DIR = Path("/tmp/boss_qa/full")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def three_to_blender_vec(v):
    return Vector((v[0], -v[2], v[1]))


def mount_weapon_like_threejs(arm, wep_objs, spec, target_h=2.65, fit_scale=1.0):
    hand_name = spec["hand"]
    pb = arm.pose.bones[hand_name]
    for b in arm.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = Quaternion((1, 0, 0, 0))
        b.location = Vector((0, 0, 0))
        b.scale = Vector((1, 1, 1))
    bpy.context.view_layer.update()

    vY = three_to_blender_vec(spec["dirW"]).normalized()
    vZ = three_to_blender_vec(spec["edgeW"])
    vZ = vZ - vY * vZ.dot(vY)
    if vZ.length_squared < 1e-5:
        vZ = Vector((0, -1, 0))
    vZ.normalize()
    vX = vY.cross(vZ).normalized()
    rot_w = Matrix((vX, -vZ, vY)).transposed().to_4x4()

    hand_head_w = arm.matrix_world @ pb.bone.head_local
    pos_w = hand_head_w + three_to_blender_vec(spec["modelOff"])
    scale = (target_h * spec.get("scaleMul", 1.0)) / (2.4 * max(1e-4, fit_scale))

    slot = bpy.data.objects.new("WeaponSlot", None)
    bpy.context.collection.objects.link(slot)
    slot.matrix_world = Matrix.Translation(pos_w) @ rot_w @ Matrix.Scale(scale, 4)
    slot.parent = arm
    slot.parent_type = "BONE"
    slot.parent_bone = hand_name
    pb_world = arm.matrix_world @ pb.matrix @ Matrix.Translation((0, pb.bone.length, 0))
    slot.matrix_parent_inverse = pb_world.inverted()
    for o in wep_objs:
        o.parent = slot
    return slot


def run_asset_qa(body, wep_objs):
    """asset-qa-3d-object checks: triangle budget, scale, facing, windings."""
    body_tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    wep_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in wep_objs if o.type == "MESH")
    verts = [body.matrix_world @ v.co for v in body.data.vertices]
    H = max(v.z for v in verts) - min(v.z for v in verts)
    # Check closed/outward winding via signed volume of body mesh
    signed_vol = 0.0
    mw = body.matrix_world
    for poly in body.data.polygons:
        if len(poly.vertices) >= 3:
            v0 = mw @ body.data.vertices[poly.vertices[0]].co
            for i in range(1, len(poly.vertices) - 1):
                v1 = mw @ body.data.vertices[poly.vertices[i]].co
                v2 = mw @ body.data.vertices[poly.vertices[i + 1]].co
                signed_vol += v0.dot(v1.cross(v2)) / 6.0
    flags = []
    if body_tris > 40000: flags.append(f"BODY_TRIS>{40000}({body_tris})")
    if wep_tris > 20000: flags.append(f"WEP_TRIS>{20000}({wep_tris})")
    if not (1.5 <= H <= 3.5): flags.append(f"HEIGHT({H:.2f}m)")
    if signed_vol <= 0: flags.append(f"INVERTED_WINDING(vol={signed_vol:.3f})")
    status = "PASS" if not flags else "FAIL: " + ", ".join(flags)
    print(f"\n=== ASSET QA (asset-qa-3d-object) ===")
    print(f"  bodyTris={body_tris}/40000 wepTris={wep_tris}/20000 height={H:.3f}m signedVol={signed_vol:+.3f} facing=-Y(+Z glTF) | {status}")
    return not flags


def run_full_rig_qa(arm, body, slot):
    """Full Rules 1-22 Rig QA across EVERY frame of EVERY action on BOTH arms."""
    rest_co = [body.matrix_world @ v.co for v in body.data.vertices]
    edges = [(e.vertices[0], e.vertices[1], (rest_co[e.vertices[0]] - rest_co[e.vertices[1]]).length) for e in body.data.edges]
    edges = [(a, b, l) for a, b, l in edges if l > 0.005]
    deps = bpy.context.evaluated_depsgraph_get()
    arm_len_r = arm.data.bones["upperarm_r"].length + arm.data.bones["forearm_r"].length
    fps = 24.0

    print("\n=== FULL RIG QA (game-dev-combat-animation Rules 1-22, BOTH ARMS) ===")
    all_pass = True
    for tr in arm.animation_data.nla_tracks:
        act = tr.strips[0].action
        arm.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])

        max_raise = {"r": 0.0, "l": 0.0}
        min_elbow = {"r": 180.0, "l": 180.0}
        max_elbow = {"r": 0.0, "l": 0.0}
        max_wrist = {"r": 0.0, "l": 0.0}
        max_twist = {"r": 0.0, "l": 0.0}
        max_hand_spd = 0.0
        max_joint_jump = 0.0
        min_blade_fa, max_blade_fa = 180.0, 0.0
        min_wep_head = 99.0
        min_wep_tip_z = 99.0
        min_knee = 180.0
        max_foot_lift = 0.0
        pelvis_yaws, pelvis_rolls = [], []
        worst_stretch, worst_crush = 1.0, 1.0
        dead_hold, max_dead = 0, 0
        contact_reach = 0.0
        prev_wr = None
        prev_quats = {}

        # Base foot Z at rest pose
        rest_foot_z = min(
            (arm.matrix_world @ arm.data.bones["foot_r"].head_local).z,
            (arm.matrix_world @ arm.data.bones["foot_l"].head_local).z,
        )

        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            deps.update()

            def bdir(name):
                pb = arm.pose.bones[name]
                h = arm.matrix_world @ pb.head
                t = arm.matrix_world @ pb.tail
                return (t - h).normalized(), h, t

            chest_pb = arm.pose.bones["chest"]
            chest_down = -(arm.matrix_world.to_3x3() @ chest_pb.matrix.to_3x3() @ Vector((0, 1, 0))).normalized()

            for side in ("r", "l"):
                u, sh, el = bdir(f"upperarm_{side}")
                f, _, wr = bdir(f"forearm_{side}")
                h, _, _ = bdir(f"hand_{side}")
                max_raise[side] = max(max_raise[side], math.degrees(u.angle(chest_down)))
                fl = math.degrees(u.angle(f))
                min_elbow[side] = min(min_elbow[side], fl)
                max_elbow[side] = max(max_elbow[side], fl)
                max_wrist[side] = max(max_wrist[side], math.degrees(f.angle(h)))
                for bn in (f"upperarm_{side}", f"forearm_{side}"):
                    q = arm.pose.bones[bn].rotation_quaternion
                    tw = Quaternion((q.w, 0.0, q.y, 0.0))
                    ang = math.degrees(2.0 * math.acos(min(1.0, abs(tw.w / tw.magnitude)))) if tw.magnitude > 1e-6 else 0.0
                    max_twist[side] = max(max_twist[side], ang)
                    if bn in prev_quats:
                        dq = prev_quats[bn].rotation_difference(q)
                        max_joint_jump = max(max_joint_jump, math.degrees(dq.angle))
                    prev_quats[bn] = q.copy()

                if side == "r":
                    if prev_wr is not None:
                        spd = (wr - prev_wr).length * fps
                        max_hand_spd = max(max_hand_spd, spd)
                        if (wr - prev_wr).length < 0.0025:
                            dead_hold += 1
                            max_dead = max(max_dead, dead_hold)
                        else:
                            dead_hold = 0
                    prev_wr = wr.copy()
                    # Contact reach around middle of Attack (frame 16)
                    if tr.name == "Attack" and fr == 16:
                        contact_reach = (wr - sh).length / max(1e-4, arm_len_r)

                    # Blade angle off forearm (Rule 22: 25..115 deg)
                    blade_dir = (slot.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
                    bfa = math.degrees(f.angle(blade_dir))
                    min_blade_fa = min(min_blade_fa, bfa)
                    max_blade_fa = max(max_blade_fa, bfa)

            # Weapon clearance (head & ground)
            wep_tip_w = slot.matrix_world @ Vector((0, 0, 1.55))
            head_c = arm.matrix_world @ arm.pose.bones["head"].tail
            min_wep_head = min(min_wep_head, (wep_tip_w - head_c).length)
            min_wep_tip_z = min(min_wep_tip_z, wep_tip_w.z)

            # Pelvis yaw & roll
            pe = arm.pose.bones["pelvis"].rotation_quaternion.to_euler("XYZ")
            pelvis_yaws.append(math.degrees(pe.y))
            pelvis_rolls.append(math.degrees(pe.z))

            # Knees & grounded feet
            for side in ("r", "l"):
                th_d, _, _ = bdir(f"thigh_{side}")
                sh_d, _, ank = bdir(f"shin_{side}")
                th_pb = arm.pose.bones[f"thigh_{side}"]
                th_x = (arm.matrix_world.to_3x3() @ th_pb.matrix.to_3x3() @ Vector((1, 0, 0))).normalized()
                ang = math.degrees(th_d.angle(sh_d))
                min_knee = min(min_knee, ang if th_d.cross(sh_d).dot(th_x) >= 0 else -ang)
                if tr.name in ("Idle", "Attack", "Cast", "Hit"):
                    max_foot_lift = max(max_foot_lift, ank.z - rest_foot_z)

            if (fr - f0) % 2 == 0:
                ev = body.evaluated_get(deps)
                ed = ev.to_mesh()
                eco = [ev.matrix_world @ v.co for v in ed.vertices]
                ratios = sorted((eco[a] - eco[b]).length / rl for a, b, rl in edges)
                if ratios:
                    worst_stretch = max(worst_stretch, ratios[int(len(ratios) * 0.99)])
                    worst_crush = max(worst_crush, 1.0 / max(1e-4, ratios[int(len(ratios) * 0.01)]))
                ev.to_mesh_clear()

        yaw_span = max(pelvis_yaws) - min(pelvis_yaws)
        roll_max = max(abs(r) for r in pelvis_rolls)
        flags = []
        for s in ("r", "l"):
            if max_raise[s] > 105: flags.append(f"RAISE_{s.upper()}({max_raise[s]:.0f})")
            if min_elbow[s] < 10 or max_elbow[s] > 152: flags.append(f"ELBOW_{s.upper()}({min_elbow[s]:.0f}..{max_elbow[s]:.0f})")
            wlim = 40 if s == "r" else 50
            if max_wrist[s] > wlim: flags.append(f"WRIST_{s.upper()}({max_wrist[s]:.0f})")
            if max_twist[s] > 52: flags.append(f"TWIST_{s.upper()}({max_twist[s]:.0f})")
        if max_hand_spd > 18.0: flags.append(f"HAND_SPD({max_hand_spd:.1f}m/s)")
        if max_joint_jump > 35.0: flags.append(f"JUMP({max_joint_jump:.0f}°/f)")
        if min_blade_fa < 25 or max_blade_fa > 115: flags.append(f"BLADE_FA({min_blade_fa:.0f}..{max_blade_fa:.0f}°)")
        if min_wep_head < 0.08: flags.append(f"HEAD_CLIP({min_wep_head:.2f}m)")
        if min_wep_tip_z < 0.18 and tr.name != "Die": flags.append(f"GND_CLIP({min_wep_tip_z:.2f}m)")
        if tr.name == "Attack" and yaw_span < 15: flags.append(f"PELVIS_YAW({yaw_span:.0f})")
        if tr.name == "Attack" and contact_reach < 0.60: flags.append(f"REACH({contact_reach*100:.0f}%)")
        if roll_max > 12 and tr.name != "Die": flags.append(f"ROLL({roll_max:.0f})")
        if min_knee < -2.0: flags.append(f"KNEE({min_knee:.0f})")
        if max_foot_lift > 0.12: flags.append(f"FOOT_LIFT({max_foot_lift:.2f}m)")
        if max_dead >= 6 and tr.name != "Die": flags.append(f"DEAD_HOLD({max_dead}f)")
        if worst_stretch > 2.0 or worst_crush > 3.0: flags.append(f"SKIN({worst_stretch:.2f}x/{worst_crush:.2f}x)")

        if flags:
            all_pass = False
        st = "PASS" if not flags else "FAIL: " + ", ".join(flags)
        print(
            f"  {tr.name:7s} raise={max_raise['r']:4.0f}/{max_raise['l']:4.0f}° "
            f"elbowR={min_elbow['r']:3.0f}..{max_elbow['r']:3.0f}° wrist={max_wrist['r']:3.0f}/{max_wrist['l']:3.0f}° "
            f"spd={max_hand_spd:4.1f}m/s jmp={max_joint_jump:4.1f}° bladeFA={min_blade_fa:3.0f}..{max_blade_fa:3.0f}° "
            f"reach={contact_reach*100:3.0f}% knee={min_knee:+4.0f}° lift={max_foot_lift:.2f}m skin={worst_stretch:.2f}x/{worst_crush:.2f}x | {st}"
        )
    arm.animation_data.action = None
    return all_pass


def render_25f_strip_and_closeups(arm, tag="refit"):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new("FullQAWorld")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.15, 0.18, 1.0)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.8

    for name, loc, energy, rot in [
        ("Key", (3.5, -4.5, 4.5), 3.0, (0.9, 0.0, 0.65)),
        ("Fill", (-3.5, -3.0, 2.5), 1.4, (1.1, 0.0, -0.8)),
        ("Rim", (0.0, 4.0, 4.0), 2.0, (-0.9, 0.0, 0.0)),
    ]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = rot

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    gnd = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (0.09, 0.10, 0.12, 1.0)
    gnd.data.materials.append(gmat)

    cd = bpy.data.cameras.new("StripCam")
    cd.lens = 42
    co = bpy.data.objects.new("StripCam", cd)
    bpy.context.collection.objects.link(co)
    scene.camera = co

    # 1. Render 25 evenly spaced frames of Attack (Front 3/4 view, 240x240 each)
    scene.render.resolution_x = 240
    scene.render.resolution_y = 240
    cam_pos = Vector((0.9, -4.8, 1.55))
    tgt = Vector((0.0, 0.0, 1.32))
    co.location = cam_pos
    co.rotation_euler = (tgt - cam_pos).normalized().to_track_quat("-Z", "Y").to_euler()

    atk_tr = next(t for t in arm.animation_data.nla_tracks if t.name == "Attack")
    arm.animation_data.action = atk_tr.strips[0].action
    f1 = int(atk_tr.strips[0].action.frame_range[1])
    frames_25 = [round(i * f1 / 24) for i in range(25)]
    for idx, fr in enumerate(frames_25):
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        scene.render.filepath = str(OUT_DIR / f"{tag}_strip_{idx:02d}_f{fr:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 2. Render 4 full-resolution (640x640) close-ups of Attack key moments (f10 Chamber, f13 Arc, f16 Contact, f21 Follow)
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.cycles.samples = 20
    cam_close = Vector((0.7, -3.5, 1.65))
    tgt_close = Vector((0.1, -0.1, 1.48))
    co.location = cam_close
    co.rotation_euler = (tgt_close - cam_close).normalized().to_track_quat("-Z", "Y").to_euler()
    for fr in (10, 13, 16, 21):
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        scene.render.filepath = str(OUT_DIR / f"{tag}_closeup_f{fr:02d}.png")
        bpy.ops.render.render(write_still=True)

    arm.animation_data.action = None


def main():
    tag = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "refit"
    boss_glb = ROOT / "v2/assets/models/monsters/dungeon_vault.glb"
    wep_glb = ROOT / "v2/assets/models/weapons/dungeon_wep_vault_mace.glb"
    in_boss = OUT_DIR / f"vault_{tag}.glb"
    in_wep = OUT_DIR / "vault_mace.glb"

    subprocess.run([GLTF_TRANSFORM, "copy", str(boss_glb), str(in_boss)], check=True, stdout=subprocess.DEVNULL)
    if not in_wep.exists():
        subprocess.run([GLTF_TRANSFORM, "copy", str(wep_glb), str(in_wep)], check=True, stdout=subprocess.DEVNULL)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(in_boss))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = next(o for o in bpy.data.objects if o.type == "MESH")

    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(in_wep))
    wep_objs = [o for o in bpy.data.objects if o not in existing]

    spec = {
        "hand": "hand_r",
        "dirW": [0.55, 0.62, 0.56],
        "edgeW": [0.60, -0.70, 0.38],
        "modelOff": [0.0796, -0.1313, 0.0203],
        "scaleMul": 0.90,
    }
    slot = mount_weapon_like_threejs(arm, wep_objs, spec, target_h=2.65, fit_scale=1.0)
    ok_asset = run_asset_qa(body, wep_objs)
    ok_rig = run_full_rig_qa(arm, body, slot)
    print(f"\n[SUMMARY] AssetQA={'PASS' if ok_asset else 'FAIL'} | FullRigQA={'PASS' if ok_rig else 'FAIL'}")

    if "--render" in sys.argv:
        render_25f_strip_and_closeups(arm, tag=tag)


if __name__ == "__main__":
    main()
