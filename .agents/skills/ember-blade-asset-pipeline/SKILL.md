---
name: ember-blade-asset-pipeline
description: End-to-end 2D-to-3D character, motion, weapon, surgical 3D polish, and palm-attachment asset pipeline in Ember and Blade art style for blind-swordsman-proto. Use whenever creating, redesigning, polishing, rigging, retargeting, or arming bosses, mid-bosses, or monsters.
---
# Ember & Blade Character, Motion & Weapon Pipeline

Full production pipeline for shipping Ember & Blade stylized characters and weapons in `blind-swordsman-proto`, from 2D art approval to rigged, animated, armed, Meshopt-compressed GLBs passing all release gates.

## When to Use

- Redesigning existing bosses or monsters to match Ember & Blade art direction
- Creating new stage bosses, mid-bosses, dungeon bosses, or dedicated monster species
- Surgically polishing 3D meshes (removing flat projection slabs/floating shards, sculpting volumetric 3D tails/halos/crystals/legs, and 3D-to-UV texture repainting)
- Fixing animation mesh stretching via anatomical joint refitting and region-locked tear-free skinning
- Building and attaching 2D-to-3D sculpted weapons with exact palm alignment

## Pipeline Steps

### 1. 2D Concept, Portrait & Relight Maps (Approval Gate)

Always produce and obtain user approval on 2D art before running any 3D generation.

- Enforce Ember & Blade art grammar: zero black outlines (0px lineart), large paper-cut color facets, smooth 2-tone graphic gradients with hard-cut 1-2 step shadows, crisp diamond shards and thin rim highlights instead of soft airbrush glow, and striking non-human boss silhouettes.
- Export approved portraits to `v2/assets/portraits/portrait_<key>.webp` (`480x570`) along with relight maps `portrait_<key>_{depth,normal,rough}.webp` (`323x384`).

### 2. Bottom-Aligned 4-View Orthographic Turnaround

- Generate separate flat-albedo orthographic views (`front`, `right`, `back`, `left`) in a 45-degree A-pose on a solid neutral background. Remove directional cast shadows, floor shadows, and neon glow, and solidify thin sleeves or straps into 3D-friendly masses to prevent arm-torso webbing.
- Normalize all 4 views onto `1024x1024` PNGs with identical scale, bottom-aligned to `Y=992px` and character height `960px` (0px foot/height drift across views).
- Visually inspect a 4-view alignment QA sheet before 3D shape generation.

### 3. 3D Shape Generation, 4-View Projection & Surgical 3D Polish

- Generate untextured 3D shape GLBs from the 4 aligned views using `tencent/Hunyuan3D-2mv` `/shape_generation` (`steps=5`, `octree_resolution=256`, `check_box_rembg=True`). Keep any temporary HF Read token strictly in transient process memory and never persist it to disk or git.
- Run Blender 4.2 (`CYCLES` CPU) with `scripts/blender/rig_eastern_monster.py` and `scripts/blender/project_mv_carved.py` to project crisp 4-view flat albedo onto Smart-UV-unwrapped geometry, bake a 1024px Normal Map, and bind the base rig. Pass `--force-project` for `robe`, `gumiho_boss`, `quadruped`, `avian`, or `serpent` archetypes.
- **Surgical 3D Polish**: Weld UV-split vertices (`dist=0.0005`), delete disconnected floating debris shards, excise flat projection slabs (halos, back fins, flat tails), sculpt true volumetric 3D attachments (parented rigidly to `chest` or `head` with painterly WebP textures), and run 3D-to-UV numpy repainting to eliminate projection color bleed.
- Render and visually inspect multi-angle (`FRONT`, `SIDE`, `3/4 BACK`) Cycles CPU (`view_transform='Standard'`, `look='None'`) previews before motion retargeting.

### 4. Anatomical Joint Refit, Tear-Free Skinning, M2M Retargeting & Compression

- Measure anatomical joint coordinates strictly on the primary `body` mesh (ignoring separate 3D halo/crystal/leg/quiver accessory meshes so protruding accessories never skew arm or head bones).
- Apply **region-locked tear-free anatomical skinning** with 5-pass Laplacian weight smoothing:
  - Keep `head` / crown / hat vertices strictly rigid on `head`.
  - Strictly isolate `upperarm` / `forearm` / `hand` from torso and thigh/skirt weights (extending the outer sleeve Z floor for wide-sleeved or long-armed bosses).
  - For continuous-robe bosses, blend lower skirt vertices smoothly across `pelvis` + gentle `thigh_r`/`thigh_l` instead of hard-splitting `shin_l` vs `shin_r` across `X=0`.
  - For separated bare-leg + slit-skirt bosses (e.g., `gumiho_boss`), separate bare legs (`shin`/`foot` strictly per side) from back slit-skirt (`pelvis` + gentle `thigh`) while preserving custom tail bones (`tail_mid`, `tail_l`, `tail_r`) and wave sway keyframes untouched.
- Retarget all 6 combat clips (`Idle`, `Walk`, `Attack`, `Hit`, `Cast`, `Die`) from `hero.glb` (`M2M_Idle`, `M2M_Walk`, style-matched `M2M_Slash*`, `M2M_Hit`) and `dokkaebi_boss.glb` (`Cast`, `Die`) via `scripts/blender/retarget_bosses_m2m_anatomical.py`, with proportion-scaled rotation damping and pelvis drop floors.
- Export with WebP textures and compress via `gltf-transform meshopt <in> <out> --level high` into `v2/assets/models/monsters/<key>.glb`.
- Verify quantitative edge stretching (`P99` and `>1.8x` edge count across `Walk`/`Attack`/`Cast`) and visually inspect a 4-pose (`Idle`, `Walk`, `Attack`, `Cast`) Cycles CPU contact sheet before deployment.

### 5. 2D-to-3D Sculpted Weapon Pipeline

- Generate upright vertical weapon concept PNGs on a pure solid `#FFFFFF` background in matching Ember & Blade lineless graphic style, and save them under `design/weapon-concepts/<weapon_id>.png`.
- Run `scripts/blender/build_dungeon_weapons_from_2d.py` (`--prep` then `--build`) for watertight 3D relief mesh construction, 1:1 WebP UV mapping, 2800-3400 tris, and `gltf-transform meshopt --level high` export to `v2/assets/models/weapons/<weapon_id>.glb`.
- Choose `mode="side"` for blades, scythes, and daggers and `mode="front"` for clubs, fans, tridents, and mirrors.

### 6. Sculpted Palm Attachment & Runtime Wiring

- Decompress each final character GLB via `gltf-transform copy` and measure the sculpted palm vertex centroid (`weight > 0.35` on `hand_r` and, for dual-wielders, `hand_l`) minus the bone head in glTF Y-up coordinates `(dx, dz, -dy)` to obtain exact `modelOff`.
- Update `v2/js/weapons3d.js` (`WEAPON_URLS`, `WEAPON_GLOW_MODE`, `MONSTER_WEAPON_SPECS`) and, for new standalone species, `v2/js/glbboss.js` (`EASTERN_KEYS`).

### 7. Verification Gates & Delivery

- Bump the asset cache version via `python3 scripts/bump_version.py vNNN`.
- Verify all mandatory gates pass with zero violations:
  - `node scripts/cache_version_audit.mjs`
  - `node tests/unit/modules.test.mjs`
  - `node tests/unit/runtime-smoke.test.mjs`
  - `node scripts/ui_ux_audit.mjs`
  - `node scripts/qa_playtest.mjs`
  - `node scripts/state_seam_verify.mjs`
- Push only after explicit user visual QA approval, and verify GitHub Pages finishes with `conclusion: success`.

## Gotchas

- **Blender glTF Icosphere bug**: Always select the character mesh with `max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))`, never `next(...)`.
- **Meshopt re-import in Blender**: Always decompress via `gltf-transform copy <in> <tmp>` before opening a compressed GLB in Blender.
- **Headless Cycles rendering**: Never use `BLENDER_EEVEE_NEXT` in headless Linux environments; always configure `CYCLES` on `CPU` with `view_transform='Standard'` and `look='None'`.
