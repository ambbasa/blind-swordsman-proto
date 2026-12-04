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
  `node tests/unit/reward-matrix.test.mjs`
  `node tests/unit/signature-rites.test.mjs`
- **60fps simulation audit**:
  `node scripts/sim_60fps_audit.mjs`
- **Hero GLB 12-Gate validator**:
  `python scripts/validate_hero_glb.py v2/assets/models/hero.glb`
- **Python pipeline syntax check**:
  `python -m py_compile scripts/split_mv_head_body.py scripts/blender/convert_charakuru_hero.py`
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
1. **Zero runtime CJK hanja (`[\u4E00-\u9FFF]`) and zero OS color emojis** in `v2/js/` executable strings (comments excluded).
2. **Cache-busting query string**: Every new ES module import or GLB asset URL in `v2/js/` MUST include `?v=vXXX` so `scripts/bump_version.py` auto-bumps it.
3. **3D Hero GLB Contract (`v2/assets/models/hero.glb`)**: Single `Hero_Body` mesh, `hand_r` weapon bone, 66 bones, 8 `M2M_*` clips (`Idle/Walk/Slash/Slash2/Slash3/Dodge/Block/Hit`), <=24k tris, <=2.5MB WebP.
4. **3D Memory Safety**: Cached shared weapon geometries MUST set `userData.sharedGeom = true`; dynamic meshes/materials swapped in viewers MUST call `.dispose()`. Avoid per-frame `.filter()` allocations in hot loops.
5. **Windows PowerShell 5.1**: Do not chain commands with `&&`; use `; if ($LASTEXITCODE -eq 0) { ... }`.
6. **Reuse Installed Skills & Proven Assets First**: Before writing custom procedural logic, animations, shaders, or pipelines from scratch, ALWAYS check and reuse already-implemented installed skills (`game-dev-combat-animation`, `attack-tell`, `boss-design`, `3d-cloth-material`, `lightning-energy-skill-vfx`, `threejs-aaa-graphics-builder`, `blender-skills`), proven mocap/M2M libraries, or vetted open-source tools first; only author custom code where no proven skill or asset covers the requirement.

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

## Optional Media CLI (`gemini-api`, if installed in shell)
If `gemini-api` is available in the shell, agents may use it statelessly for media/research:
1. Inspect `--help` or `--usage` first; preview API payloads with `--dry-run`.
2. Pass `--stream=false --output-format json` for discrete JSON / `--jq` parsing.
3. Capture returned file paths or interaction IDs directly; never paste binary media back as a user turn.
