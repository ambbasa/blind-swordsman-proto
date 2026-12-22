import sys
import bpy

in_glb = sys.argv[sys.argv.index('--') + 1]
out_glb = sys.argv[sys.argv.index('--') + 2]
target_tris = int(sys.argv[sys.argv.index('--') + 3])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_glb)

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for obj in meshes:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    # Check current tri count
    tri_count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f'[BLENDER] Mesh {obj.name}: before={tri_count} tris')

    # Keep armature modifier intact while applying Subsurf + Decimate BEFORE Armature
    arm_mods = [m for m in obj.modifiers if m.type == 'ARMATURE']
    arm_target = arm_mods[0].object if arm_mods else None
    for m in arm_mods:
        obj.modifiers.remove(m)

    # 1) Catmull-Clark subdivision (rounds angular silhouettes, preserves UVs & skin weights)
    sub = obj.modifiers.new(name='HeroSubsurf', type='SUBSURF')
    sub.subdivision_type = 'CATMULL_CLARK'
    sub.levels = 1
    sub.render_levels = 1
    sub.uv_smooth = 'PRESERVE_CORNERS'
    bpy.ops.object.modifier_apply(modifier=sub.name)

    after_sub = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if after_sub > target_tris:
        dec = obj.modifiers.new(name='HeroDecimate', type='DECIMATE')
        dec.decimate_type = 'COLLAPSE'
        dec.ratio = max(0.35, min(0.95, target_tris / float(after_sub)))
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # Smooth shading + clean normals
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()

    # Re-attach Armature modifier
    if arm_target is not None:
        am = obj.modifiers.new(name='Armature', type='ARMATURE')
        am.object = arm_target

    final_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f'[BLENDER] Mesh {obj.name}: after_sub={after_sub} -> final={final_tris} tris')
    obj.select_set(False)

# Normalize action names (strip any _Armature suffix if added on import)
req = {'Idle', 'Walk', 'Attack', 'Slam', 'Cast', 'Stagger', 'Hit', 'Die'}
for act in list(bpy.data.actions):
    for r in req:
        if act.name == r or act.name.startswith(r + '.') or act.name.endswith('_' + r):
            act.name = r
            break

# Ensure quaternion mode on all pose bones
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        for pb in obj.pose.bones:
            pb.rotation_mode = 'QUATERNION'

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_skins=True,
    export_animations=True,
    export_nla_strips=True,
    export_force_sampling=True,
    export_optimize_animation_size=True,
)
print(f'[BLENDER] Exported {out_glb}')
