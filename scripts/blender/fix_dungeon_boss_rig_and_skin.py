"""Fix armature alignment, skinning weights (eliminating elbow/armpit stretching),
thigh-clearance (for dungeon_furnace), and retarget donor animations onto fitted
arms for all 8 dungeon bosses.

Usage:
  blender --background --factory-startup --python-exit-code 1 --python scripts/blender/fix_dungeon_boss_rig_and_skin.py -- [boss_key...]
"""
import math
import subprocess
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "v2" / "assets" / "models" / "monsters"
TMP_DIR = Path("/tmp/boss_rig_fix")
GLTF_TRANSFORM = str(Path.home() / ".local" / "bin" / "gltf-transform")

ALL_BOSSES = [
    "dungeon_vault",
    "dungeon_furnace",
    "dungeon_archive",
    "dungeon_trial_flash",
    "dungeon_trial_flame",
    "dungeon_trial_frost",
    "dungeon_trial_poison",
    "dungeon_trial_shadow",
]

DOKKAEBI_TYPE = {"dungeon_vault", "dungeon_furnace", "dungeon_trial_flash", "dungeon_trial_poison"}


# Exact v494 glTF palm offsets relative to donor hand_r / hand_l bone head
DONOR_PALM_OFF_GLTF = {
    "dungeon_vault":        {"hand_r": (-0.1412, -0.1863,  0.1622), "hand_l": ( 0.1412, -0.1863,  0.1622)},
    "dungeon_furnace":      {"hand_r": (-0.0549, -0.2334, -0.0009), "hand_l": ( 0.0549, -0.2334, -0.0009)},
    "dungeon_archive":      {"hand_r": (-0.1719, -0.1681,  0.1072), "hand_l": ( 0.1705, -0.1647,  0.1026)},
    "dungeon_trial_flash":  {"hand_r": (-0.2497, -0.1820,  0.0879), "hand_l": ( 0.2426, -0.1997,  0.0984)},
    "dungeon_trial_flame":  {"hand_r": (-0.1553, -0.1012,  0.1596), "hand_l": ( 0.1555, -0.1100,  0.1541)},
    "dungeon_trial_frost":  {"hand_r": (-0.2276, -0.1780,  0.1632), "hand_l": ( 0.2280, -0.1788,  0.1598)},
    "dungeon_trial_poison": {"hand_r": (-0.1812, -0.1556,  0.1836), "hand_l": ( 0.1812, -0.1556,  0.1836)},
    "dungeon_trial_shadow": {"hand_r": (-0.2316, -0.1129,  0.1437), "hand_l": ( 0.2300, -0.1112,  0.1453)},
}

def find_arm_centerline(verts_co, H, side_sign, key="", donor_arm=None):
    """Estimate sculpted shoulder, elbow, wrist, and exact palm center on one side (+1=R, -1=L)."""
    y_max = 0.15 * H if key == "dungeon_trial_poison" else 0.35 * H
    def slice_center(z_lo, z_hi, x_min):
        pts = [
            v for v in verts_co
            if z_lo * H <= v.z <= z_hi * H and (v.x * side_sign) >= x_min and v.y <= y_max
        ]
        if not pts:
            return None
        pts.sort(key=lambda p: p.x * side_sign, reverse=True)
        keep = pts[:max(8, len(pts) // 2)]
        return sum(keep, Vector((0, 0, 0))) / len(keep)

    sh = slice_center(0.70, 0.77, 0.12 * H)
    el = slice_center(0.55, 0.62, 0.14 * H)
    wr = slice_center(0.43, 0.50, 0.15 * H)
    pa = None
    bname = "hand_r" if side_sign > 0 else "hand_l"
    if donor_arm is not None and key in DONOR_PALM_OFF_GLTF and bname in DONOR_PALM_OFF_GLTF[key]:
        db = donor_arm.data.bones.get(bname)
        if db:
            bh = donor_arm.matrix_world @ db.head_local
            ox, oy_g, oz_g = DONOR_PALM_OFF_GLTF[key][bname]
            # glTF (x, y, z) -> Blender (x, -z, y)
            pa = Vector((bh.x + ox, bh.y - oz_g, bh.z + oy_g))
            if wr is None or (pa - wr).length < 0.04:
                wr = pa + Vector((0, 0, 0.12))
    if pa is None:
        pa = slice_center(0.36, 0.42, 0.15 * H)
    return sh, el, wr, pa


def point_seg_dist(p, a, b):
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length


def reskin_clean(body, arm_obj, key, H):
    """Cleanly skin mesh to fitted armature with zero armpit/elbow cliff edges."""
    # Remove existing vertex groups and armature modifiers
    for mod in list(body.modifiers):
        if mod.type == "ARMATURE":
            body.modifiers.remove(mod)
    body.vertex_groups.clear()
    if "root" in arm_obj.data.bones:
        arm_obj.data.bones["root"].use_deform = False

    # Create proxy with welded vertices for clean Bone Heat
    proxy = body.copy()
    proxy.data = body.data.copy()
    proxy.name = f"{body.name}_HeatProxy"
    bpy.context.collection.objects.link(proxy)

    bm = bmesh.new()
    bm.from_mesh(proxy.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
    bm.to_mesh(proxy.data)
    bm.free()
    proxy.data.update()

    proxy.scale = (10.0, 10.0, 10.0)
    arm_obj.scale = (10.0, 10.0, 10.0)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    heat_ok = False
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        weighted = sum(1 for v in proxy.data.vertices if sum(g.weight for g in v.groups) > 1e-4)
        heat_ok = weighted > 0.5 * max(1, len(proxy.data.vertices))
    except Exception:
        heat_ok = False

    arm_obj.scale = (1.0, 1.0, 1.0)
    proxy.parent = None
    proxy.matrix_world.identity()
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_NAME")

    if heat_ok:
        for vg in proxy.vertex_groups:
            if vg.name not in body.vertex_groups:
                body.vertex_groups.new(name=vg.name)
        dt = body.modifiers.new("HeatWeightTransfer", "DATA_TRANSFER")
        dt.object = proxy
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "NEAREST"
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=dt.name)

    bpy.data.objects.remove(proxy, do_unlink=True)

    deform_bones = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones if b.use_deform
    ]
    for bname, _, _ in deform_bones:
        if bname not in body.vertex_groups:
            body.vertex_groups.new(name=bname)

    # Fill any unweighted verts by inverse-distance to nearest 3 bones
    for v in body.data.vertices:
        if sum(g.weight for g in v.groups) < 1e-4:
            dists = sorted(
                [(bn, point_seg_dist(v.co, a, b)) for bn, a, b in deform_bones],
                key=lambda x: x[1],
            )[:3]
            raw = [(bn, 1.0 / ((d + 0.03) ** 3.2)) for bn, d in dists]
            s = sum(w for _, w in raw) or 1.0
            for bn, w in raw:
                body.vertex_groups[bn].add([v.index], w / s, "REPLACE")

    # Isolate forearm/hand vs leg/pelvis/skirt (NEVER swap _l and _r: +X is _r, -X is _l!)
    arm_lower_groups = {
        vg.index for vg in body.vertex_groups
        if any(vg.name.startswith(p) for p in ("forearm_", "hand_"))
    }
    leg_skirt_groups = {
        vg.index for vg in body.vertex_groups
        if any(vg.name.startswith(p) for p in ("thigh_", "shin_", "foot_", "skirt_", "pelvis"))
    }
    arm_segs = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones
        if any(b.name.startswith(p) for p in ("upperarm_", "forearm_", "hand_"))
    ]
    body_segs = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones
        if b.name in ("pelvis", "spine", "chest", "thigh_l", "thigh_r", "shin_l", "shin_r")
    ]
    for v in body.data.vertices:
        d_arm = min((point_seg_dist(v.co, a, b) for _, a, b in arm_segs), default=99.0)
        d_body = min((point_seg_dist(v.co, a, b) for _, a, b in body_segs), default=99.0)
        gw = [(int(g.group), float(g.weight)) for g in v.groups if g.weight > 1e-4]
        if d_arm < d_body * 0.88 and v.co.z >= 0.28 * H:
            rem = [(gi, w) for gi, w in gw if gi not in leg_skirt_groups]
            if rem and len(rem) < len(gw):
                tot = sum(w for _, w in rem)
                for gi, _ in gw:
                    if gi in leg_skirt_groups:
                        body.vertex_groups[gi].remove([v.index])
                for gi, w in rem:
                    body.vertex_groups[gi].add([v.index], w / tot, "REPLACE")
        elif d_body < d_arm * 0.85 and v.co.z <= 0.68 * H:
            rem = [(gi, w) for gi, w in gw if gi not in arm_lower_groups]
            if rem and len(rem) < len(gw):
                tot = sum(w for _, w in rem)
                for gi, _ in gw:
                    if gi in arm_lower_groups:
                        body.vertex_groups[gi].remove([v.index])
                for gi, w in rem:
                    body.vertex_groups[gi].add([v.index], w / tot, "REPLACE")

    # Strict side (+X=_r, -X=_l) & vertical region locks so Bone Heat never leaks head/upperarm to feet or _l to _r
    left_groups = {vg.index for vg in body.vertex_groups if vg.name.endswith("_l")}
    right_groups = {vg.index for vg in body.vertex_groups if vg.name.endswith("_r")}
    head_neck_groups = {vg.index for vg in body.vertex_groups if vg.name in ("head", "neck")}
    upper_body_groups = {vg.index for vg in body.vertex_groups if vg.name in ("head", "neck", "chest", "upperarm_l", "upperarm_r")}
    lower_only_groups = {vg.index for vg in body.vertex_groups if any(vg.name.startswith(q) for q in ("thigh_", "shin_", "foot_", "pelvis", "skirt_"))}
    min_z = min(v.co.z for v in body.data.vertices)

    arm_all_groups = {
        vg.index for vg in body.vertex_groups
        if any(vg.name.startswith(q) for q in ("upperarm_", "forearm_", "hand_"))
    }
    leg_pelvis_segs = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones
        if any(b.name.startswith(q) for q in ("thigh_", "shin_", "foot_", "pelvis", "spine"))
    ]
    arm_full_segs = [
        (b.name, b.head_local.copy(), b.tail_local.copy())
        for b in arm_obj.data.bones
        if any(b.name.startswith(q) for q in ("upperarm_", "forearm_", "hand_"))
    ]
    def enforce_region_locks():
        for v in body.data.vertices:
            z_rel = (v.co.z - min_z) / max(1e-4, H)
            vx = v.co.x
            banned = set()
            if vx > 0.03 * H:
                banned |= left_groups
            elif vx < -0.03 * H:
                banned |= right_groups
            if abs(vx) < 0.12 * H:
                banned |= arm_all_groups
            if z_rel < 0.38:
                banned |= upper_body_groups
            elif z_rel < 0.75:
                banned |= head_neck_groups
            if z_rel < 0.50:
                banned |= {vg.index for vg in body.vertex_groups if vg.name.startswith("upperarm_")}
            if z_rel > 0.62:
                banned |= {vg.index for vg in body.vertex_groups if any(vg.name.startswith(q) for q in ("thigh_", "shin_", "foot_"))}
            if z_rel > 0.80:
                banned |= lower_only_groups
            # Below armpit (z_rel < 0.58), cleanly separate thigh/pelvis from arm/forearm/hand
            if z_rel < 0.58 and leg_pelvis_segs and arm_full_segs:
                d_lp = min(point_seg_dist(v.co, a, b) for _, a, b in leg_pelvis_segs)
                d_af = min(point_seg_dist(v.co, a, b) for _, a, b in arm_full_segs)
                if d_lp < d_af * 1.05:
                    banned |= arm_all_groups
                elif d_af < d_lp * 0.90:
                    banned |= lower_only_groups

            gw = [(int(g.group), float(g.weight)) for g in v.groups if g.weight > 1e-4]
            kept = [(gi, w) for gi, w in gw if gi not in banned]
            if len(kept) < len(gw):
                for gi, _ in gw:
                    if gi in banned:
                        body.vertex_groups[gi].remove([v.index])
                if kept:
                    tot = sum(w for _, w in kept)
                    for gi, w in kept:
                        body.vertex_groups[gi].add([v.index], w / tot, "REPLACE")
                else:
                    valid_bones = []
                    for bn, a, b in deform_bones:
                        gi = body.vertex_groups[bn].index
                        if gi not in banned:
                            valid_bones.append((bn, point_seg_dist(v.co, a, b)))
                    valid_bones.sort(key=lambda x: x[1])
                    top3 = valid_bones[:3]
                    raw = [(bn, 1.0 / ((d + 0.03) ** 3.2)) for bn, d in top3]
                    s = sum(w for _, w in raw) or 1.0
                    for bn, w in raw:
                        body.vertex_groups[bn].add([v.index], w / s, "REPLACE")

    enforce_region_locks()

    # Smooth weights gently across connected mesh edges
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.5, repeat=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    enforce_region_locks()


def repair_stretched_edges(body, arm_obj, max_passes=6, stretch_thresh=3.2):
    """Evaluate all actions and blend vertex weights across any edge that stretches > stretch_thresh."""
    mw = body.matrix_world
    rest_co = [mw @ v.co for v in body.data.vertices]
    edges = [
        (e.vertices[0], e.vertices[1], (rest_co[e.vertices[0]] - rest_co[e.vertices[1]]).length)
        for e in body.data.edges
    ]
    edges = [(a, b, l) for a, b, l in edges if l > 0.004]
    deps = bpy.context.evaluated_depsgraph_get()

    for p in range(max_passes):
        bad_pairs = set()
        worst = 0.0
        for act in bpy.data.actions:
            arm_obj.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            step = max(1, (f1 - f0) // 6)
            for fr in range(f0, f1 + 1, step):
                bpy.context.scene.frame_set(fr)
                deps.update()
                ev_mesh = body.evaluated_get(deps)
                ev_data = ev_mesh.to_mesh()
                ev_co = [ev_mesh.matrix_world @ v.co for v in ev_data.vertices]
                for a, b, rl in edges:
                    nl = (ev_co[a] - ev_co[b]).length
                    ratio = nl / rl
                    if ratio > worst:
                        worst = ratio
                    if ratio > stretch_thresh and (nl - rl) > 0.025:
                        bad_pairs.add((a, b))
                ev_mesh.to_mesh_clear()
        if not bad_pairs:
            print(f"  [STRETCH] pass {p}: worst={worst:.2f}x (0 edges > {stretch_thresh}x)")
            break

        # Blend weights between endpoints of stretched edges + their neighbors
        vg_count = len(body.vertex_groups)
        weights = []
        for v in body.data.vertices:
            w = {}
            for g in v.groups:
                if g.weight > 1e-5:
                    w[g.group] = g.weight
            weights.append(w)

        new_weights = [dict(w) for w in weights]
        for a, b in bad_pairs:
            merged = {}
            for k, val in weights[a].items():
                merged[k] = merged.get(k, 0.0) + 0.5 * val
            for k, val in weights[b].items():
                merged[k] = merged.get(k, 0.0) + 0.5 * val
            # Keep top 4 weights
            top4 = sorted(merged.items(), key=lambda x: x[1], reverse=True)[:4]
            s = sum(val for _, val in top4) or 1.0
            normed = {k: val / s for k, val in top4}
            new_weights[a] = normed
            new_weights[b] = normed

        # Apply back
        affected = {idx for pair in bad_pairs for idx in pair}
        for idx in affected:
            for g in list(body.vertex_groups):
                g.remove([idx])
            for k, val in new_weights[idx].items():
                body.vertex_groups[k].add([idx], val, "REPLACE")
        print(f"  [STRETCH] pass {p}: worst={worst:.2f}x, smoothed {len(bad_pairs)} edges ({len(affected)} verts)")


def retarget_and_fit_boss(key):
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    uncomp_in = TMP_DIR / f"{key}_in.glb"
    raw_out = TMP_DIR / f"{key}_out.glb"
    final_out = MODEL_DIR / f"{key}.glb"

    subprocess.run(
        [GLTF_TRANSFORM, "copy", str(final_out), str(uncomp_in)],
        check=True,
        stdout=subprocess.DEVNULL,
    )

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(uncomp_in))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
    body = next(o for o in bpy.data.objects if o.type == "MESH")
    mw = body.matrix_world
    verts_co = [mw @ v.co for v in body.data.vertices]
    min_z = min(v.z for v in verts_co)
    max_z = max(v.z for v in verts_co)
    H = max(0.1, max_z - min_z)

    # 1. Measure sculpted arm centerlines on both sides
    sh_r, el_r, wr_r, pa_r = find_arm_centerline(verts_co, H, +1.0, key, arm)
    sh_l, el_l, wr_l, pa_l = find_arm_centerline(verts_co, H, -1.0, key, arm)
    print(f"\n=== {key} (H={H:.3f}m) ===")
    print(f"  Sculpted R: sh={sh_r}, el={el_r}, wr={wr_r}, pa={pa_r}")

    # 2. Duplicate donor armature to preserve exact world-space motion
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.duplicate()
    donor_arm = bpy.context.view_layer.objects.active
    donor_arm.name = f"{key}_DonorRef"

    # 3. Fit arm bone rest positions on `arm` directly into the sculpted arms
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    inv_arm = arm.matrix_world.inverted()

    def set_bone(bname, h_world, t_world):
        b = eb.get(bname)
        if b and h_world and t_world and (t_world - h_world).length > 0.02:
            b.head = inv_arm @ h_world
            b.tail = inv_arm @ t_world

    if sh_r and el_r and wr_r and pa_r:
        set_bone("upperarm_r", sh_r, el_r)
        set_bone("forearm_r", el_r, wr_r)
        set_bone("hand_r", wr_r, pa_r)
    if sh_l and el_l and wr_l and pa_l:
        set_bone("upperarm_l", sh_l, el_l)
        set_bone("forearm_l", el_l, wr_l)
        set_bone("hand_l", wr_l, pa_l)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 4. Compute rest-pose delta rotations between donor_arm and fitted arm, and bake all actions
    #    so `arm` executes the exact donor world-space motion relative to its fitted rest pose!
    arm_bone_names = ["upperarm_r", "forearm_r", "hand_r", "upperarm_l", "forearm_l", "hand_l"]
    donor_rest_w = {}
    fitted_rest_w = {}
    for bn in arm_bone_names:
        db = donor_arm.data.bones.get(bn)
        fb = arm.data.bones.get(bn)
        if db and fb:
            donor_rest_w[bn] = (donor_arm.matrix_world.to_3x3() @ db.matrix_local.to_3x3()).to_quaternion()
            fitted_rest_w[bn] = (arm.matrix_world.to_3x3() @ fb.matrix_local.to_3x3()).to_quaternion()

    abduct_deg = 10.0 if key == "dungeon_furnace" else 0.0
    q_abd_r = Quaternion(Vector((0, 1, 0)), math.radians(-abduct_deg))
    q_abd_l = Quaternion(Vector((0, 1, 0)), math.radians(+abduct_deg))

    seen_clips = set()
    orig_actions = []
    for a in list(bpy.data.actions):
        clip = a.name.split("_")[0]
        if clip in ("Idle", "Walk", "Attack", "Hit", "Die", "Cast") and clip not in seen_clips:
            seen_clips.add(clip)
            orig_actions.append(a)
        else:
            bpy.data.actions.remove(a)
    def reset_arm_pose(a):
        for pb in a.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)

    for act in orig_actions:
        if not donor_arm.animation_data:
            donor_arm.animation_data_create()
        if not arm.animation_data:
            arm.animation_data_create()
        reset_arm_pose(donor_arm)
        reset_arm_pose(arm)
        donor_arm.animation_data.action = act
        new_act = act.copy()
        new_act.name = f"{act.name}_Baked"
        arm.animation_data.action = new_act

        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        is_walk_or_idle = ("Walk" in act.name and abduct_deg > 0.0)
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            for bn in arm_bone_names:
                pb_d = donor_arm.pose.bones.get(bn)
                pb_f = arm.pose.bones.get(bn)
                if not pb_d or not pb_f:
                    continue
                # World-space delta rotation of donor from its rest pose
                cur_d_w = (donor_arm.matrix_world.to_3x3() @ pb_d.matrix.to_3x3()).to_quaternion()
                delta_w = cur_d_w @ donor_rest_w[bn].inverted()
                # Apply abduction clearance in Walk/Idle so hands never clip thighs
                if is_walk_or_idle and bn == "upperarm_r":
                    delta_w = q_abd_r @ delta_w
                elif is_walk_or_idle and bn == "upperarm_l":
                    delta_w = q_abd_l @ delta_w

                target_w = delta_w @ fitted_rest_w[bn]
                # Convert target world quaternion into pb_f local pose rotation
                if pb_f.parent:
                    parent_w = (arm.matrix_world.to_3x3() @ pb_f.parent.matrix.to_3x3()).to_3x3()
                    rest_rel = pb_f.bone.parent.matrix_local.to_3x3().inverted() @ pb_f.bone.matrix_local.to_3x3()
                    local_rot = (parent_w @ rest_rel).inverted() @ target_w.to_matrix()
                else:
                    local_rot = (arm.matrix_world.to_3x3() @ pb_f.bone.matrix_local.to_3x3()).inverted() @ target_w.to_matrix()
                pb_f.rotation_mode = "QUATERNION"
                pb_f.rotation_quaternion = local_rot.to_quaternion()
                pb_f.keyframe_insert(data_path="rotation_quaternion", frame=fr)
                bpy.context.view_layer.update()

        # Replace old action name cleanly
        clip_name = act.name.split('_')[0]
        bpy.data.actions.remove(act)
        new_act.name = clip_name

    # Delete temporary donor_arm
    bpy.data.objects.remove(donor_arm, do_unlink=True)

    # 5. Re-skin mesh cleanly + repair any stretched edges
    reskin_clean(body, arm, key, H)
    repair_stretched_edges(body, arm, max_passes=6, stretch_thresh=3.2)

    # 6. Measure final hand-to-thigh distance and palm offset
    pb_hand = arm.pose.bones.get("hand_r")
    pb_thigh = arm.pose.bones.get("thigh_r")
    if pb_hand and pb_thigh:
        arm.animation_data.action = next(a for a in bpy.data.actions if "Walk" in a.name)
        min_ht = 999.0
        for fr in range(int(arm.animation_data.action.frame_range[0]), int(arm.animation_data.action.frame_range[1]) + 1, 2):
            bpy.context.scene.frame_set(fr)
            hp = arm.matrix_world @ pb_hand.head
            ta = arm.matrix_world @ pb_thigh.head
            tb = arm.matrix_world @ pb_thigh.tail
            d = point_seg_dist(hp, ta, tb)
            if d < min_ht:
                min_ht = d
        print(f"  [CLEARANCE] Walk min_hand_r_to_thigh_r = {min_ht:.3f}m")

    # Compute glTF modelOff for hand_r and hand_l (sculpted palm - bone head)
    for bname, pa in (("hand_r", pa_r), ("hand_l", pa_l)):
        b = arm.data.bones.get(bname)
        if b and pa:
            bh_w = arm.matrix_world @ b.head_local
            off_bl = pa - bh_w
            # Blender (x, y, z) -> glTF (x, z, -y)
            print(f"  [PALM_OFF] {bname}: [{off_bl.x:.4f}, {off_bl.z:.4f}, {-off_bl.y:.4f}]")

    # Clear NLA tracks and push each action to NLA so glTF exports all 6 clips cleanly
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        for act in bpy.data.actions:
            tr = arm.animation_data.nla_tracks.new()
            tr.name = act.name
            tr.strips.new(act.name, int(act.frame_range[0]), act)
        arm.animation_data.action = None

    # 7. Export GLB & compress with Meshopt
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(raw_out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_image_format="WEBP",
        export_image_quality=86,
    )
    subprocess.run(
        [GLTF_TRANSFORM, "meshopt", str(raw_out), str(final_out), "--level", "high"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    print(f"  [EXPORTED] {final_out} ({final_out.stat().st_size / 1024:.1f} KB)")


def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    targets = args if args else ALL_BOSSES
    for k in targets:
        retarget_and_fit_boss(k)


if __name__ == "__main__":
    main()
