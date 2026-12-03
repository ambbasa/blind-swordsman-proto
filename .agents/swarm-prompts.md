# `/swarm` Prompt Playbook — 심안: 묵검 (`blind-swordsman-proto`)

Antigravity에서 `Orchestrator · Gemini 4 Neon (High)` 선택 후 바로 복사해 쓸 수 있는 팀 실행 프롬프트 모음입니다.
(`@morsenxxx` Google Cloud Multi-Agent Blueprint + `@0xMovez` 8-Step Neon Agent Team 기반)

---

## 1. Read-Only 오케스트레이터 킥오프 (작업 전 맵 & 트랙 분할)
```text
Read AGENTS.md and GEMINI.md. Do not edit any files yet.
Give me: (1) a <=10-line map of the relevant files for <목표>,
(2) the 3 riskiest files and why with exact repo-relative path:line citations,
(3) the exact commands that prove the change works.
Then propose how to split <목표> into 2-4 non-overlapping /swarm worker tracks with owns / must_not_touch / done.
```

## 2. Read-Only 3-트랙 전수 감사 스웜 (첫 스웜 권장 · 코드 수정 없음)
```text
/swarm Audit three areas of blind-swordsman-proto with separate read-only workers:
(1) @combat-auditor: v2/js/modules/bossEngine.js, bossGimmickStep.js, combatEngine.js for undefined deps, uncaught edge cases, or stale ?v= tags,
(2) @perf-auditor: v2/js/glbhero.js, glbboss.js, weapons3d.js, lobbyPreview3d.js for missing .dispose(), sharedGeom leaks, or per-frame allocations,
(3) @pipeline-auditor: scripts/blender/convert_charakuru_hero.py, scripts/colab/hero_3d_pipeline.ipynb, v2/assets/models/hero.glb against the 12-Gate contract.
Every finding MUST cite a repo-relative path and 1-based line number.
Have @verifier on a different model cross-check every reported path, line number, and test claim, then post one ranked summary (<=15 lines) on the board.
```

## 3. 기능/밸런스 병렬 구현 스웜 (소유권 분리 + 다른 모델 Verifier)
```text
/swarm Implement <기능/수정 내용>. Give each track its own worker with workspace: "share":
- @combat owns v2/js/modules/combatEngine.js, v2/js/modules/bossEngine.js
- @ui owns v2/js/modules/uiBindings.js, v2/js/modules/overlay2d.js, v2/css/siman.css
- @tests owns tests/unit/modules.test.mjs
Nobody edits v2/index.html, v2/sw.js, or v2/js/game.js without asking @coordinator.
Done means: zero runtime CJK/emoji, node --check passes on all touched JS, and node tests/unit/modules.test.mjs passes.
Run @verifier on a different model to inspect every diff, check every path:line, and re-run all checks before posting [accepted].
```

## 4. 3D 캐릭터/보스 업그레이드 스웜 (Charakuru/Tripo + Blender Skills + 12-Gate)
```text
/swarm Upgrade <대상 몬스터/주인공 GLB> using the Charakuru 2-part + EL4CTEO/blender-skills pipeline:
- @asset-worker owns design/character-concepts/, scripts/blender/, scripts/colab/
- @loader-worker owns v2/js/glbboss.js, v2/js/weapons3d.js (alignment offsets & ?v= tags only)
Have @asset-qa verify 12-Gate GLB contracts, sharedGeom/dispose safety, and py_compile/ipynb AST.
Have @verifier on a different model re-run scripts/validate_hero_glb.py and unit tests before @coordinator runs scripts/bump_version.py.
```

## 5. 난제 정밀 디버깅 (스웜 대신 단일 에이전트 · 측정 우선)
```text
<정확한 증상과 수치> occurs in <환경/스테이지>.
Measure before theorizing: instrument or time each stage, show a table of measured timings/counts, and rank root causes by measured share.
Check boring layers too (cache ?v= mismatch, sw.js stale cache, missing deps pass-through, WebGL dispose/VRAM, PowerShell quoting).
Do not edit code until the root cause is measured with exact path:line evidence.
```

## 6. 최종 15줄 요약 ("Read the result once")
```text
Summarize this run for someone who saw none of it:
- what changed (files + 1 line each)
- what was verified and how (exact command + result)
- what @verifier rejected and how it was fixed
- what is still unverified ("not measured")
- the 1 thing I should check manually.
Max 15 lines. No adjectives.
```
