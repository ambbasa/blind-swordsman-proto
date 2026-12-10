"""v522 Phase 2 (Blender 4.2):
1. Re-bake Verlet spring jiggle physics on all 8 bosses with extra cloth/tail bones across all 8 clips.
2. Re-import ALL 24 final optimized GLBs to verify 192/192 moving clips + measure P99 stretch.
3. Render Top-Down Game Camera Cycles CPU visual QA sheets across 4 size/archetype tiers.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

GLTF_TRANSFORM = "/home/spark/.local/bin/gltf-transform"
ANIM_DIR = Path("/tmp/v522_anim")
OUT_DIR = Path("/tmp/v522_out")
QA_DIR = Path("/tmp/v522_qa")
QA_DIR.mkdir(parents=True, exist_ok=True)

SUMMARY = json.loads(Path("/tmp/v522_summary.json").read_text(encoding="utf-8"))
EXPECTED_CLIPS = ("Idle", "Walk", "Attack", "Slam", "Cast", "Stagger", "Hit", "Die")


def ensure_jiggle_addon():
    if "jiggle_physics" not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module="jiggle_physics")


def match_clip_actions():
    """Map imported Blender actions (e.g. 'Walk_dokkaebi_boss_Armature') to canonical clip names."""
    found = {}
    for act in list(bpy.data.actions):
        for cname in EXPECTED_CLIPS:
            if act.name == cname or act.name.startswith(cname + "_") or act.name.startswith(cname + "."):
                found[cname] = act
                break
    return found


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
            GLTF_TRANSFORM, "optimize", str(raw_glb), str(out_glb),
            "--compress", "meshopt", "--texture-compress", "webp", "--simplify", "false",
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    raw_glb.unlink(missing_ok=True)


def bake_jiggle_for_boss(boss_name: str, extra_bones: list[str]):
    """Import Phase 1 animated GLB, run Verlet spring jiggle physics on extra cloth/tail bones
    across all 8 clips, and export + optimize final GLB."""
    src = ANIM_DIR / f"{boss_name}.glb"
    dst = OUT_DIR / f"{boss_name}.glb"

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    ensure_jiggle_addon()
    bpy.ops.import_scene.gltf(filepath=str(src))

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if hasattr(bpy.context.scene, "jiggle"):
        bpy.context.scene.jiggle.enable = True
        bpy.context.scene.jiggle.substeps = 2

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Match and canonically rename all 8 actions
    clip_map = match_clip_actions()
    if len(clip_map) != len(EXPECTED_CLIPS):
        raise RuntimeError(f"{boss_name}: expected 8 clips, got {sorted(clip_map.keys())}")
    for cname, act in clip_map.items():
        act.name = cname
        act.use_fake_user = True
    for act in list(bpy.data.actions):
        if act.name not in EXPECTED_CLIPS:
            bpy.data.actions.remove(act)

    # Clear NLA tracks so ACTIONS export writes exact clean clips
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)

    jiggle_pbs = []
    for bn in extra_bones:
        if bn not in arm.pose.bones:
            continue
        pb = arm.pose.bones[bn]
        if not hasattr(pb, "jiggle"):
            continue
        pb.jiggle.enable = True
        if bn.startswith("tail"):
            pb.jiggle.stiffness = 0.22
            pb.jiggle.dampening = 0.14
            pb.jiggle.gravity = 0.18
            pb.jiggle.air_drag = 0.08
        elif bn == "cape_01":
            pb.jiggle.stiffness = 0.34
            pb.jiggle.dampening = 0.16
            pb.jiggle.gravity = 0.30
            pb.jiggle.air_drag = 0.10
        elif bn == "cape_02":
            pb.jiggle.stiffness = 0.22
            pb.jiggle.dampening = 0.13
            pb.jiggle.gravity = 0.36
            pb.jiggle.air_drag = 0.12
        elif bn == "cape_03":
            pb.jiggle.stiffness = 0.15
            pb.jiggle.dampening = 0.11
            pb.jiggle.gravity = 0.42
            pb.jiggle.air_drag = 0.14
        else:  # cape_back, skirt_l, skirt_r
            pb.jiggle.stiffness = 0.26
            pb.jiggle.dampening = 0.15
            pb.jiggle.gravity = 0.32
            pb.jiggle.air_drag = 0.10
        jiggle_pbs.append(pb)

    if not jiggle_pbs:
        export_and_optimize_glb(dst)
        return

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)

    for cname in EXPECTED_CLIPS:
        act = bpy.data.actions[cname]
        arm.animation_data.action = act
        f0 = int(round(act.frame_range[0]))
        f1 = int(round(act.frame_range[1]))

        bpy.context.scene.frame_set(f0)
        bpy.context.view_layer.update()
        if hasattr(bpy.ops.jiggle, "reset"):
            try:
                bpy.ops.jiggle.reset()
            except Exception:
                pass
        for _ in range(8):
            bpy.context.scene.frame_set(f0)
            bpy.context.view_layer.update()

        recorded = {pb.name: [] for pb in jiggle_pbs}
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            for pb in jiggle_pbs:
                recorded[pb.name].append((fr, pb.rotation_quaternion.copy()))

        for pb in jiggle_pbs:
            pb.jiggle.enable = False
        for pb in jiggle_pbs:
            for fr, q in recorded[pb.name]:
                pb.rotation_quaternion = q
                pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
        for pb in jiggle_pbs:
            pb.jiggle.enable = True

    for pb in jiggle_pbs:
        pb.jiggle.enable = False
    if hasattr(bpy.context.scene, "jiggle"):
        bpy.context.scene.jiggle.enable = False

    export_and_optimize_glb(dst)
    print(f"  [JIGGLE BAKED] {boss_name:26s} bones={extra_bones} -> {dst.stat().st_size // 1024}KB")


def verify_all_24_glbs():
    """Re-import all 24 final optimized GLBs to verify 192/192 moving clips + P99 stretch."""
    print("\n[v522 QA] Re-importing ALL 24 final optimized GLBs (192 clips)...")
    total_clips = 0
    moving_clips = 0
    failures = []
    worst_all_p99 = 1.0
    worst_all_boss = ""
    qa_report = {}

    for boss_name, meta in SUMMARY.items():
        glb = OUT_DIR / f"{boss_name}.glb"
        tmp_dec = Path(f"/tmp/v522_verify_{boss_name}.glb")
        subprocess.run([GLTF_TRANSFORM, "copy", str(glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
        tmp_dec.unlink(missing_ok=True)

        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        mesh_obj = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))

        arm.data.pose_position = "REST"
        bpy.context.view_layer.update()
        rest_v = np.array([v.co[:] for v in mesh_obj.data.vertices], dtype=np.float32)
        edges = np.array([(e.vertices[0], e.vertices[1]) for e in mesh_obj.data.edges], dtype=np.int32)
        rest_len = np.maximum(np.linalg.norm(rest_v[edges[:, 1]] - rest_v[edges[:, 0]], axis=1), 1e-5)

        arm.data.pose_position = "POSE"
        found = match_clip_actions()

        boss_p99 = 1.0
        boss_p99_clip = ""
        clip_stats = {}

        for cname in EXPECTED_CLIPS:
            total_clips += 1
            act = found.get(cname)
            if act is None:
                failures.append(f"{boss_name}:{cname} MISSING")
                continue
            arm.animation_data.action = act
            f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
            sample_frs = sorted({f0, f0 + (f1 - f0) // 4, f0 + (f1 - f0) // 2, f0 + (3 * (f1 - f0)) // 4, f1})

            bone_pts = {pb.name: [] for pb in arm.pose.bones}
            for fr in sample_frs:
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                for pb in arm.pose.bones:
                    bone_pts[pb.name].append((arm.matrix_world @ pb.head).copy())
                if cname in ("Walk", "Attack", "Slam"):
                    dg = bpy.context.evaluated_depsgraph_get()
                    em = mesh_obj.evaluated_get(dg).to_mesh()
                    cur_v = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
                    mesh_obj.evaluated_get(dg).to_mesh_clear()
                    cur_len = np.linalg.norm(cur_v[edges[:, 1]] - cur_v[edges[:, 0]], axis=1)
                    ratio = np.maximum(cur_len / rest_len, rest_len / np.maximum(cur_len, 1e-6))
                    p99 = float(np.percentile(ratio, 99))
                    if p99 > boss_p99:
                        boss_p99 = p99
                        boss_p99_clip = cname

            spans = [max((p - pts[0]).length for p in pts) for pts in bone_pts.values()]
            mov_n = sum(1 for s in spans if s > 0.005)
            max_span = max(spans) if spans else 0.0
            dur_s = round((f1 - f0) / 30.0, 2)
            clip_stats[cname] = {"dur": dur_s, "mov": mov_n, "span": round(max_span, 3)}
            if mov_n >= 6 and max_span > 0.02:
                moving_clips += 1
            else:
                failures.append(f"{boss_name}:{cname} LOW_MOTION(mov={mov_n},span={max_span:.3f})")

        if boss_p99 > worst_all_p99:
            worst_all_p99 = boss_p99
            worst_all_boss = f"{boss_name}:{boss_p99_clip}"

        qa_report[boss_name] = {
            "kb": glb.stat().st_size // 1024,
            "p99": round(boss_p99, 2),
            "p99_clip": boss_p99_clip,
            "walk_dur": clip_stats.get("Walk", {}).get("dur", 0),
            "atk_dur": clip_stats.get("Attack", {}).get("dur", 0),
            "slam_dur": clip_stats.get("Slam", {}).get("dur", 0),
        }
        print(f"  OK {boss_name:26s} {glb.stat().st_size // 1024:4d}KB  P99={boss_p99:.2f}({boss_p99_clip:6s})  "
              f"Walk={clip_stats['Walk']['dur']:.2f}s  Atk={clip_stats['Attack']['dur']:.2f}s  Slam={clip_stats['Slam']['dur']:.2f}s")

    print(f"\n[v522 QA SUMMARY] Moving Clips: {moving_clips}/{total_clips} | Worst P99: {worst_all_p99:.2f} ({worst_all_boss})")
    if failures:
        print("FAILURES:", failures)
        raise RuntimeError(f"QA failed: {failures}")
    Path("/tmp/v522_qa_report.json").write_text(json.dumps(qa_report, indent=2), encoding="utf-8")


def render_4tier_sheets():
    """Render Top-Down Game Camera Cycles CPU sheets for 4 size/archetype showcase bosses."""
    from PIL import Image, ImageDraw

    SHOWCASE = [
        ("dokkaebi_boss",            "2.65m Heavy+5Cloth (1.26s)"),
        ("gumiho_boss",              "2.35m Fan+3Tails (1.19s)"),
        ("bloodmoon_archer_midboss", "2.15m Bow+Cape (1.06s)"),
        ("obsidian_general_midboss", "1.84m Polearm+Cape (0.98s)"),
    ]

    for clip_name, fracs, out_name in [
        ("Walk",   [0.0, 0.25, 0.50, 0.75], "sheet_walk_4tiers.png"),
        ("Attack", [0.0, 0.36, 0.53, 0.72], "sheet_attack_4tiers.png"),
    ]:
        rows = []
        for boss_name, subtitle in SHOWCASE:
            glb = OUT_DIR / f"{boss_name}.glb"
            tmp_dec = Path(f"/tmp/v522_r_{boss_name}.glb")
            subprocess.run([GLTF_TRANSFORM, "copy", str(glb), str(tmp_dec)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.context.scene.render.fps = 30
            bpy.ops.import_scene.gltf(filepath=str(tmp_dec))
            tmp_dec.unlink(missing_ok=True)

            arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
            act = match_clip_actions()[clip_name]
            arm.animation_data.action = act
            f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))

            scene = bpy.context.scene
            scene.render.engine = "CYCLES"
            scene.cycles.device = "CPU"
            scene.cycles.samples = 12
            scene.cycles.use_denoising = False
            scene.render.resolution_x = 280
            scene.render.resolution_y = 280
            scene.view_settings.view_transform = "Standard"
            scene.view_settings.look = "None"
            scene.world = bpy.data.worlds.new("W")
            scene.world.use_nodes = True
            bg = scene.world.node_tree.nodes.get("Background")
            if bg:
                bg.inputs[0].default_value = (0.12, 0.12, 0.16, 1.0)
                bg.inputs[1].default_value = 1.25

            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1.7, depth=0.04, location=(0, 0, -0.02))
            gnd = bpy.context.active_object
            gmat = bpy.data.materials.new("Floor")
            gmat.use_nodes = True
            gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.19, 0.23, 1.0)
            gnd.data.materials.append(gmat)

            for nm, loc, en in [("Key", (3.0, -3.5, 4.5), 240.0), ("Rim", (-2.5, 2.8, 3.0), 140.0)]:
                ld = bpy.data.lights.new(nm, type="AREA")
                ld.energy = en
                ld.size = 2.0
                lo = bpy.data.objects.new(nm, ld)
                scene.collection.objects.link(lo)
                lo.location = loc
                lo.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

            H = SUMMARY[boss_name]["H"]
            center = Vector((0.0, 0.0, H * 0.48))
            cd = bpy.data.cameras.new("Cam")
            cd.lens = 42.0
            co = bpy.data.objects.new("Cam", cd)
            scene.collection.objects.link(co)
            scene.camera = co
            co.location = center + Vector((2.1 * (H / 2.2), -3.1 * (H / 2.2), 3.6 * (H / 2.2)))
            co.rotation_euler = (center - co.location).to_track_quat("-Z", "Y").to_euler()

            tiles = []
            for idx, u in enumerate(fracs):
                fr = int(round(f0 + u * (f1 - f0)))
                scene.frame_set(fr)
                bpy.context.view_layer.update()
                fp = QA_DIR / f"{boss_name}_{clip_name}_{idx}.png"
                scene.render.filepath = str(fp)
                bpy.ops.render.render(write_still=True)
                tiles.append((fp, f"{int(u * 100)}%"))
            rows.append((subtitle, tiles))

        tw, th = 280, 280
        pad, hdr = 6, 26
        W_img = 4 * tw + 5 * pad
        H_img = 4 * (th + hdr) + 5 * pad
        sheet = Image.new("RGB", (W_img, H_img), (22, 22, 28))
        draw = ImageDraw.Draw(sheet)
        for ri, (subtitle, tiles) in enumerate(rows):
            y0 = pad + ri * (th + hdr + pad)
            draw.text((pad + 4, y0 + 5), f"{clip_name} | {subtitle}", fill=(240, 235, 220))
            for ci, (fp, lbl) in enumerate(tiles):
                x0 = pad + ci * (tw + pad)
                im = Image.open(fp).convert("RGB")
                sheet.paste(im, (x0, y0 + hdr))
                draw.text((x0 + 6, y0 + hdr + 6), lbl, fill=(255, 220, 120))
        out_path = QA_DIR / out_name
        sheet.save(out_path)
        print(f"[v522 RENDER] Saved {out_path}")


def main():
    print("[v522 Phase 2] Baking Verlet cloth/tail jiggle on 8 bosses with extra bones...")
    for boss_name, meta in SUMMARY.items():
        if meta["extra"]:
            bake_jiggle_for_boss(boss_name, meta["extra"])

    verify_all_24_glbs()
    render_4tier_sheets()
    print("[v522 Phase 2] ALL DONE!")


if __name__ == "__main__":
    main()
