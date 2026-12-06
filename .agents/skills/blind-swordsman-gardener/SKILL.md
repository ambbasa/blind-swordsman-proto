---
name: blind-swordsman-gardener
description: Repo-specific Samwise / pstack code-gardening runbook for 심안: 묵검 (blind-swordsman-proto). Enforces the v434 release gates, non-static 3D GLB & WebP guards, cache-busting sync, and zero-AI-slop hygiene before bumps or merges. Use after bug fixes, PR cleanup, 3D asset updates, or before running bump_version.py.
---

# Blind Swordsman Gardener (`심안: 묵검`)

Apply `code-gardener` principles (`Code > Verifiers > Prompts`, `Encode Lessons in Structure`, zero narration comments) specifically to `blind-swordsman-proto`.

## Active Structural Release Gates (Already Enforced in Code/Tests)
Do NOT duplicate these warnings as prose—keep them passing cleanly and add new assertions when a new bug class appears:

1. **Runtime & Static JS/GLSL/CSS Gates (`node tests/unit/modules.test.mjs`)**:
   - `GLSL SMOOTHSTEP SAFETY GATE` (reversed `smoothstep` mobile NaN guard)
   - `JS STATIC AUDIT GATE` (`no-undef` / `_rt` registry audit across `v2/js/`)
   - `PROP MODEL WRAPPER GATE` (`clonePropModel` vs raw `loadPropModel` guard)
   - `CSS POSITION CLOBBER GATE` (`v2/css/siman.css` fixed/absolute clobber guard)
   - `VFX OVERLAP SAFETY GATE` & `CANVAS SHADOWBLUR SAFETY GATE`
   - `CACHE VERSION CONSISTENCY GATE` (`?v=vXXX` + `siman-vXXX` single-instance sync)
   - `ZOMBIE 3D CLEANUP GATE`, `SINGLE-SOURCE CLAMP GATE`, `INKPOSE PARENT FLIP INVARIANT GATE`
   - Zero runtime CJK hanja (`[\u4E00-\u9FFF]`) and zero OS color emojis in `v2/js/`

2. **3D Hero & 15-Monster Pipeline Gates**:
   - `python scripts/validate_hero_glb.py v2/assets/models/hero.glb` (12-Gate+: `Hero_Body`, `66` bones, `hand_r`, `8 M2M_*` clips, `<=24k tris`, `<=2.5 MB` WebP, `0` spiked arm verts)
   - `node tests/unit/hero-pipeline.test.mjs`: asserts `hero.glb` + all 15 `v2/assets/models/monsters/*.glb` have non-static animations (`keyframes >= 4`, guarding Blender 5.3 `action_slot` bugs) and embedded WebP textures
   - `scripts/blender/optimize_glb_mobile.py`: fail-fast CLI path guard when passed explicit `.glb` path(s)

## Verification Workflow (Before Commits or `bump_version.py`)
1. Prune dead helpers, duplicate clamp/math wrappers, and narration comments in touched files.
2. Run in Windows PowerShell 5.1 (never chain with `&&`; use `; if ($LASTEXITCODE -eq 0) { ... }`):
   ```powershell
   Get-ChildItem v2\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
   node tests/unit/modules.test.mjs; if ($LASTEXITCODE -eq 0) { node tests/unit/hero-pipeline.test.mjs }; if ($LASTEXITCODE -eq 0) { node tests/unit/reward-matrix.test.mjs }; if ($LASTEXITCODE -eq 0) { node tests/unit/signature-rites.test.mjs }
   python scripts/validate_hero_glb.py v2/assets/models/hero.glb
   ```
3. If `v2/` runtime assets or JS/HTML/CSS changed and deploy is approved by the user, run `python scripts/bump_version.py vXXX` as the final step before commit.
