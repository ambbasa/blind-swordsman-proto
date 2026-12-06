# AGENTS.md — 심안: 묵검 (`blind-swordsman-proto`)

Shared multi-agent harness rules for Antigravity (`/swarm`), Codex, Claude Code, Cursor, and T3 Code.

## Project
- **Game**: 심안: 묵검 (`blind-swordsman-proto`) — Mobile portrait Web/PWA ink-and-ember action roguelite.
- **Live URL**: `https://ambbasa.github.io/blind-swordsman-proto/v2/` (`?dev=1`, `?dev=1&bossNow=1`).
- **Stack**: Vanilla ES Modules (`v2/js/`) + Three.js r170 + Custom GLSL + Web Audio API + Blender 5.3 / Colab T4 3D character pipeline (`scripts/blender/`, `scripts/colab/`).
- **Reference Docs**: `docs/SIMAN_HANDOFF.md`, `design/charakuru-hero-pipeline.md`.

## Commands (agents may run without asking)
- **JS syntax check (all runtime files)**:
  `Get-ChildItem v2\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }`
- **Unit tests**:
  `node tests/unit/modules.test.mjs`
  `node tests/unit/hero-pipeline.test.mjs`
  `node tests/unit/reward-matrix.test.mjs`
  `node tests/unit/signature-rites.test.mjs`
- **60fps simulation audit**:
  `node scripts/sim_60fps_audit.mjs`
- **Hero GLB 12-Gate validator**:
  `python scripts/validate_hero_glb.py v2/assets/models/hero.glb`
- **Python pipeline syntax check**:
  `python -m py_compile scripts/split_mv_head_body.py scripts/blender/convert_charakuru_hero.py scripts/blender/rig_eastern_monster.py scripts/blender/retarget_m2m_to_monster.py`
- **Version bump + CJK scan + full test gate (coordinator only, right before deploy)**:
  `python scripts/bump_version.py vXXX`

## Multi-Agent Pattern Routing (Google Cloud Agentic Blueprint)
Pick the lightest pattern that fits the task:
1. **Direct (no swarm)**: 1–2 file surgical edit or quick lookup.
2. **Parallel Fan-Out / Gather (read-only audit)**: Independent audits across combat, 3D/VRAM, and UI tracks → `@verifier` cross-checks every `path:line` → `@coordinator` posts one ranked summary.
3. **Coordinator → Scoped Workers → Critic/Verifier Loop (feature / refactor)**:
   - `@planner` maps code & splits into 2–4 non-overlapping owned tracks.
   - Workers (`@implementer`) run in parallel on owned paths (`workspace: "share"` when editing concurrently).
   - Read-only `@verifier` (fresh context / separate model) verifies every diff, `path:line`, and test command before sign-off.
   - `@coordinator` merges, runs `bump_version.py` once if `v2/` changed, and reports.

## Ownership Boundaries (for `/swarm` workers)
- `v2/js/modules/boss*.js`, `v2/js/bossFx.js` → Boss AI, gimmicks, patterns, telegraph VFX.
- `v2/js/modules/combatEngine.js`, `v2/js/modules/strokeInput.js`, `v2/js/modules/dashController.js` → Player combat, stroke gestures, dash/parry.
- `v2/js/glb*.js`, `v2/js/weapons3d.js`, `v2/js/ink*.js`, `v2/js/modules/simanShaderFx3d.js`, `v2/js/modules/world3d.js` → 3D models, weapons, shaders, VRAM/dispose.
- `v2/js/modules/*View.js`, `v2/js/modules/uiBindings.js`, `v2/js/modules/overlay2d.js`, `v2/css/siman.css` → HUD, modals, codex/shop UI, styles.
- `scripts/blender/`, `scripts/colab/`, `scripts/split_mv_head_body.py`, `design/character-concepts/` → 3D Charakuru/Tripo/Blender pipeline & concept turnaround assets.
- `tests/` → Unit & gesture tests.
- **Shared coordinator-only files (NEVER edit from a worker without `@coordinator` sign-off)**:
  `v2/index.html`, `v2/sw.js`, `v2/js/game.js`, `AGENTS.md`, `GEMINI.md`.

## Standing Technical Contracts (Non-Negotiable)
1. **Skill-First Remodeling (MANDATORY GLOBAL RULE — Check Installed Skills Before Building Anything New)**: For EVERY user request (combat, animation, boss/mob AI, shaders, materials, VFX, performance, 3D modeling/rigging, UI, refactoring, debugging), **NEVER build from scratch first**. ALWAYS inspect the installed skills catalog (`game-dev-combat-animation`, `game-dev-combat-skill-polish`, `attack-tell`, `boss-design`, `parry-guard`, `poise-stagger`, `game-feel`, `game-perf`, `threejs-aaa-graphics-builder`, `threejs-debug-profiler`, `threejs-shaders`, `lightning-energy-skill-vfx`, `3d-cloth-material`, `3d-metal-material`, `3d-wood-material`, `3d-paper-material`, `3d-kasumidera-ultra-realism`, `3d-falling-leaves`, `3d-sky-rays`, `relight-painted-surfaces`, `refactor`, `blender-skills`, `code-gardener`, etc.) and existing proven project assets/mocap (`M2M_*`, SOMA, git history) FIRST; if a matching skill or asset exists, load it and **remodel/adapt it to fit 심안: 묵검** rather than authoring custom code from scratch. Only write brand-new code when no installed skill or existing asset covers the requirement.
2. **Zero runtime CJK hanja (`[\u4E00-\u9FFF]`) and zero OS color emojis** in `v2/js/` executable strings (comments excluded).
3. **Cache-busting query string**: Every new ES module import or GLB asset URL in `v2/js/` MUST include `?v=vXXX` so `scripts/bump_version.py` auto-bumps it.
4. **3D Hero GLB Contract (`v2/assets/models/hero.glb`)**: Single `Hero_Body` mesh, `hand_r` weapon bone, 66 bones, 8 `M2M_*` clips (`Idle/Walk/Slash/Slash2/Slash3/Dodge/Block/Hit`), <=24k tris, <=2.5MB WebP.
5. **3D Memory Safety**: Cached shared weapon geometries MUST set `userData.sharedGeom = true`; dynamic meshes/materials swapped in viewers MUST call `.dispose()`. Avoid per-frame `.filter()` allocations in hot loops.
6. **Windows PowerShell 5.1**: Do not chain commands with `&&`; use `; if ($LASTEXITCODE -eq 0) { ... }`.
7. **Code Gardening & Encode Lessons in Structure (`code-gardener`)**: Keep the codebase clean as the agent's textbook — no narration comments or dead-code bandaids, and convert recurring bugs/traps into deterministic checks in `tests/` or `scripts/` rather than prose-only warnings.

## Done Means
- Every modified JS file passes `node --check` and relevant unit tests pass (`modules.test.mjs`, etc.).
- Every modified Python script passes `py_compile`; any modified `hero.glb` passes `validate_hero_glb.py`.
- Zero runtime CJK / OS emoji violations in `v2/js/`.
- Every factual claim in a worker report cites `repo-relative/path:1-based-line` and includes the last 10 lines of actual command output.
- Worker posts `@verifier [done]` in <=15 lines; anything not actually executed is explicitly labeled `"not measured"`.

## Never
- Never push or deploy without explicit user approval and `@verifier [accepted]`.
- Never edit files outside your assigned ownership paths.
- Never invent numbers, benchmark results, or line numbers.
- Never read files >300 lines in full; search/grep first and read targeted line ranges.
- Never touch `.env*` or secrets.

## Blender 5.3 & GLB Gotchas (Verified `v316`)
- **Action Slot binding**: In Blender 5.3 Layered Actions, `nla_tracks.strips.new(...)` leaves `action_slot` unset (`None`) and exports 2-frame static clips; always bind `st.action_slot = act.slots[0]` (or re-parent onto a verified working donor armature) and verify `count >= 10` keyframe rotation variance.
- **L/R bone handedness**: 66-bone M2M rigs put `upperarm_l` on `+X`, while `rig_eastern_monster.py` 18-bone rigs put `upperarm_l` on `-X`; always swap `_l`/`_r` when `(donor_ul_x * target_ul_x) < 0` (`scripts/blender/retarget_m2m_to_monster.py`).
- **`optimize_glb_mobile.py` CLI behavior**: Passing `.glb` path(s) now validates and optimizes only those explicit paths (and fails fast if missing); omitted args default to `v2/assets/models/*.glb`.
- **Live Blender MCP (`localhost:9876`)**: Never call `read_factory_settings()`; clear scene with `bpy.data.objects.remove(..., do_unlink=True)` and wrap `import_scene.gltf` in a `VIEW_3D` `temp_override`.

## Optional Media CLI (`gemini-api`, if installed in shell)
If `gemini-api` is available in the shell, agents may use it statelessly for media/research:
1. Inspect `--help` or `--usage` first; preview API payloads with `--dry-run`.
2. Pass `--stream=false --output-format json` for discrete JSON / `--jq` parsing.
3. Capture returned file paths or interaction IDs directly; never paste binary media back as a user turn.
