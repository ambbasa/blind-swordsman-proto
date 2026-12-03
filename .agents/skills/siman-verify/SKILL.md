---
name: siman-verify
description: Verification runbook for blind-swordsman-proto (심안: 묵검). Runs JS syntax checks, unit tests, runtime CJK/emoji guard, Python/Colab AST checks, and 12-Gate hero GLB validation.
---

# `siman-verify` — Project Verification Runbook

Execute only the gates relevant to the touched files (or all gates for full release verification). Use PowerShell-safe `;` chaining (never `&&`).

## 1. Runtime JS Syntax & CJK/Emoji Guard (`v2/js/`)
```powershell
Get-ChildItem v2\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit 1 } }; Write-Host "node --check PASSED"
```
```powershell
python -c "
import pathlib, re, sys
hits = []
for p in sorted(pathlib.Path('v2/js').rglob('*.js')):
    raw = p.read_text(encoding='utf-8', errors='ignore')
    no_c = re.sub(r'/\*[\s\S]*?\*/|//.*', '', raw)
    cjk = re.findall(r'[\u4E00-\u9FFF]', no_c)
    if cjk: hits.append((str(p), len(cjk)))
print('CJK_VIOLATIONS:', len(hits), hits[:10])
sys.exit(1 if hits else 0)
"
```

## 2. Unit Test Suites (`tests/unit/`)
```powershell
node tests/unit/modules.test.mjs; if ($LASTEXITCODE -eq 0) { node tests/unit/reward-matrix.test.mjs }; if ($LASTEXITCODE -eq 0) { node tests/unit/signature-rites.test.mjs }
```

## 3. 3D Pipeline & Hero GLB 12-Gate Check (`scripts/`, `v2/assets/models/`)
```powershell
python -m py_compile scripts/split_mv_head_body.py scripts/blender/convert_charakuru_hero.py scripts/bump_version.py
python scripts/validate_hero_glb.py v2/assets/models/hero.glb
```
For `scripts/colab/hero_3d_pipeline.ipynb`, validate JSON + Python AST of all code cells:
```powershell
python -c "
import ast, json, pathlib
nb = json.loads(pathlib.Path('scripts/colab/hero_3d_pipeline.ipynb').read_text(encoding='utf-8'))
for i, c in enumerate(nb['cells']):
    if c['cell_type'] == 'code':
        ast.parse(''.join(c['source']))
print('IPYNB AST OK:', len(nb['cells']), 'cells')
"
```

## 4. Release & GitHub Pages Deploy Gate (Coordinator Only)
1. Bump cache version across `v2/` (runs CJK + `node --check` + `modules.test.mjs` automatically):
   `python scripts/bump_version.py vXXX`
2. After pushing to `origin/main`, confirm Pages deployment succeeded:
   `gh run list --limit 1` → must show `completed | success` for the latest commit SHA.
