---
name: ember-blade-asset-pipeline
description: End-to-end 2D-to-3D character, PBR material, motion, weapon, GPU VFX, post-processing, and tactical steering pipeline in Ember and Blade art style for blind-swordsman-proto. Use whenever creating, redesigning, rigging, retargeting, arming, or upgrading bosses, mid-bosses, monsters, or 3D combat VFX (Hunyuan3D-2mv/2.1 PBR, 8-clip archetype motions, hand modelOff sync, PMREM studio envMap, pmndrs/postprocessing, three.quarks, Yuka kiting/flanking, and release gates).
---
# Ember & Blade Character, PBR, Motion, VFX & Weapon Pipeline

Full production pipeline for shipping Ember & Blade stylized characters, weapons, GPU VFX, and tactical combat AI in `blind-swordsman-proto`, from 2D art approval to rigged, animated, armed, Meshopt-compressed GLBs passing all release gates.

## When to Use

- Redesigning existing bosses or monsters to match Ember & Blade art direction
- Creating new stage bosses, mid-bosses, dungeon bosses, or dedicated monster species
- Building and attaching 2D-to-3D sculpted weapons with exact palm alignment
- Authoring or retargeting 8-clip weapon-matched combat motions (`Idle`, `Walk`, `Attack`, `Slam`, `Cast`, `Stagger`, `Hit`, `Die`)
- Upgrading real-time 3D rendering quality (Hunyuan3D 2.1 PBR maps, PMREM studio reflections, `pmndrs/postprocessing`, `three.quarks` GPU particles, `Yuka` ranged kiting & mob flanking)

## Pipeline Steps

### 1. 2D Concept, Portrait & Relight Maps (Approval Gate)

Always produce and obtain user approval on 2D art before running any 3D generation.

- Enforce Ember & Blade art grammar: zero black outlines (0px lineart), large paper-cut color facets, smooth 2-tone graphic gradients with hard-cut 1-2 step shadows, crisp diamond shards and thin rim highlights instead of soft airbrush glow, and striking non-human boss silhouettes.
- Export approved portraits to `v2/assets/portraits/portrait_<key>.webp` (`480x570`) along with relight maps `portrait_<key>_{depth,normal,rough}.webp` (`323x384`).

### 2. Bottom-Aligned 4-View Orthographic Turnaround

- Generate separate flat-albedo orthographic views (`front`, `right`, `back`, `left`) in a 45-degree A-pose on a solid neutral background. Remove directional cast shadows, floor shadows, and neon glow, and solidify thin sleeves or straps into 3D-friendly masses to prevent arm-torso webbing.
- Normalize all 4 views onto `1024x1024` PNGs with identical scale, bottom-aligned to `Y=992px` and character height `960px` (0px foot/height drift across views).
- Visually inspect a 4-view alignment QA sheet before 3D shape generation.

### 3. 3D Shape Generation, Hunyuan3D 2.1 PBR & 4-View Projection

- Generate 3D meshes using `tencent/Hunyuan3D-2mv` (`/shape_generation`, `steps=5`, `octree_resolution=256`, `check_box_rembg=True`) or `Tencent-Hunyuan/Hunyuan3D-2.1` when generating native PBR Metallic/Roughness/Normal textures for armor, bronze, lacquer, and metal props so surfaces never read as matte plastic.
- Run Blender 4.2 (`CYCLES` CPU) with `scripts/blender/rig_eastern_monster.py` and `scripts/blender/project_mv_carved.py` to project crisp 4-view flat albedo onto Smart-UV-unwrapped geometry, bake a 1024px Normal Map, and bind the base rig. Pass `--force-project` for `robe`, `gumiho_boss`, `quadruped`, `avian`, or `serpent` archetypes that are skipped by default.
- Render and visually inspect 4-angle (`front`, `3/4`, `side`, `back`) Cycles previews before motion authoring.

### 4. Anatomical Joint Refit, 8-Clip Weapon-Matched Motions & Sleeve Safety

- Author all 8 native clips (`Idle`, `Walk`, `Attack`, `Slam`, `Cast`, `Stagger`, `Hit`, `Die`) matched to the boss's 7 weapon archetypes (`bow`, `caster`, `fan`, `spear`, `scythe`, `heavy`, `dual`).
- **Verified Blender Vertical-Bone Axis Convention**: For `pelvis`, `spine`, `chest`, `neck`, `head` (`locX=+X`, `locY=+Z up`, `locZ=-Y forward`), `+rx` = lean FORWARD (`-Y`), `-rx` = lean BACKWARD (`+Y`), `+ry` = twist RIGHT (`+X` weapon arm), `-ry` = twist LEFT (`-X`), `rz = 0` (zero sideways pendulum tilt). Always convert world-space `pelvis_loc` crouch/lunge into pelvis bone-local space so feet stay planted.
- **Fused Sleeve / Robe Protection**: Measure fused arm-to-pelvis edges automatically; never use a hard Z/X cutoff across hanging kimono/hanbok sleeves. Use a continuous gradient weight ramp + 5–8 pass Laplacian seam smoothing (keeping `tail_mid/l/r` frozen on `gumiho_boss`) and clamp upperarm deviation proportionally to sleeve fusion so `P99 <= ~2.6` and `dead_bones == []`.
- Export with WebP textures and compress via `gltf-transform meshopt <in> <out> --level high` into `v2/assets/models/monsters/<key>.glb`.
- Render and visually inspect multi-frame Cycles contact sheets (including `Side Profile`) before deployment.

### 5. 2D-to-3D Sculpted Weapon Pipeline & Palm Sync

- Generate upright vertical weapon concept PNGs on `#FFFFFF` in `design/weapon-concepts/<weapon_id>.png` and build watertight 3D relief meshes (`2800-3400` tris) via `scripts/blender/build_dungeon_weapons_from_2d.py` (`--prep` then `--build`), exporting Meshopt-compressed GLBs to `v2/assets/models/weapons/<weapon_id>.glb`.
- Measure sculpted palm vertex centroid (`weight > 0.35` on `hand_r` and `hand_l`) minus bone head in glTF Y-up `(dx, dz, -dy)` and sync `modelOff` in `v2/js/weapons3d.js`.

### 6. Real-Time PBR Studio Lighting, GPU VFX & Tactical Steering (`v2/vendor/`)

- **Importmap (`v2/index.html`)**: Local vendored ESM bundles (`three`, `yuka`, `quarks.core`, `three.quarks`, `postprocessing`) under `v2/vendor/` with zero external CDN dependencies.
- **Studio PMREM PBR & Post-Processing (`v2/js/modules/postfxStudio.js`)**: Install procedural dark-studio warm/cool light-card PMREM `scene.environment` so metallic armor/weapons reflect sharp highlights; support `pmndrs/postprocessing` merged `EffectPass` (`BloomEffect(mipmapBlur: true)` + `SMAAEffect` + `ToneMappingEffect`) and desktop FXAA + `inkwash.js` 8-tap IGN depth AO.
- **GPU Particle VFX (`v2/js/modules/quarksVfx.js`)**: Use `three.quarks` `BatchedRenderer` with pre-allocated reusable emitters (`arrow`, `foxfire`, `frost`, `talisman`, `flame`, `slam`, `parry`) for weapon-matched 3D projectiles (`arrow`, `frostshard`, `fanblade`, `foxorb`, `talisman`) and heavy impacts.
- **Tactical Steering AI (`v2/js/modules/yukaSteering.js`)**: Use `Yuka` `Vehicle` + `ArriveBehavior` + `FleeBehavior` + strafe orbit for ranged bosses (`bow`, `caster`, `fan`) to hold optimal combat range and fire weapon-matched ranged basic attacks, plus mob flanking separation in `runLoop.js`.

### 7. Verification Gates & Delivery

- Bump asset cache version via `python3 scripts/bump_version.py vNNN`.
- Verify all mandatory gates pass with zero violations (`cache_version`, `ui_ux`, `qa_playtest`, `state_seam_verify`, unit tests, runtime smoke).
- Always inspect visual QA sheets and get explicit user approval before pushing to `main` and verifying GitHub Pages `conclusion: success`.

## Gotchas

- **Blender glTF Icosphere bug**: Always select the character mesh with `max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))`.
- **Meshopt re-import in Blender**: Always decompress via `gltf-transform copy <in> <tmp>` before opening a final GLB in Blender.
- **Headless Cycles rendering**: Always use `CYCLES` on `CPU` with `view_transform='Standard'` and `look='None'`.
- **Token hygiene**: Never write HuggingFace tokens to disk or git.

### Blender 4.2 Mocap Retargeting & Jiggle Physics Rules (v515–v518)
- **Never export with `rotation_mode = 'XYZ'`**: Retargeting addons (`Mwni/blender-animation-retargeting`) switch pose bones to `'XYZ'`, causing Blender's glTF exporter to ignore existing `QUATERNION` fcurves on untouched clips (`Idle`, `Walk`, `Slam`, `Cast`, `Stagger`, `Die`). Always author/bake in pure `QUATERNION` mode and re-import every exported GLB to assert `moving_bones >= 5` on all 8 clips.
- **Pose-Space + X-Mirror Transfer for `hero.glb`**: `hero.glb` carries a `+90° X` pose rotation on `root` and already faces `-Y` with its sword hand on `-X`, while bosses face `-Y` with `hand_r` on `+X`. Always sample `hero.glb` in evaluated `POSE` space (never `REST` space) and mirror X (`-x, y, z`) without rotating `Z=180°`, then verify `min(hand_r.y) < -0.35` in `Attack`.
- **Runtime VFX / PostFX / Steering Tuning**:
  - `quarksVfx.js`: Use 2–3 slot ring-buffered `ParticleSystem` pools per preset so overlapping multi-shot bursts and projectile `trail()` calls never cancel active particles.
  - `postfxStudio.js`: Set `pmndrs/postprocessing` `BloomEffect` `luminanceThreshold` to `0.88` (`intensity: 0.36`) so SDR `MeshBasicMaterial` ink/quarks sprites catch soft bloom; keep Studio PMREM `environmentIntensity: 0.90`.
  - `yukaSteering.js`: Include `boss_act2 -> gumiho_boss` alias, wall-aware inward orbit bounce on `clipBound` clamping, and pass `(enemies, dt, hero, clipBound)` to `applyMobFlankSteering`.
