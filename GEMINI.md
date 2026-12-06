# GEMINI.md — Gemini 4 Neon Harness & Quota Guide

Antigravity / Gemini-specific operating rules paired with `AGENTS.md`.

## Global Mandatory Rule: Installed Skills First (No Reinventing From Scratch)
- **Before implementing ANY user request**, ALWAYS check the installed skills catalog first (via `lookup_skills`) as well as existing proven project assets/mocap (`M2M_*`, SOMA, git history).
- If an installed skill or existing asset covers the request in whole or in part, **remodel and adapt it to 심안: 묵검** instead of writing custom logic, animations, shaders, or VFX from scratch.
- Only author brand-new implementation from scratch after confirming no installed skill or existing project asset applies.

## Team Seat Casting (Balanced Default — Speed + Quality + Quota)
- **Coordinator / Planner / Architect**: **Gemini 4 Neon (`Medium` default; `High` for multi-system architecture)** — reads the repo, writes scoped briefs (`owns` / `must not touch` / `done`), resolves blockers, merges, and runs final `bump_version.py`.
- **Execution Workers**: **Gemini 4 Hydrogen (`Medium` default; `Low` / `flash` for docs, tests, or simple scripts)** — lean **2-track** default (3 only when domains are truly disjoint), isolated `workspace: "share"` when editing in parallel; waiting workers on the swarm board burn zero tokens.
- **Verifier (`@verifier`)**: **Gemini 4 Neon (`Medium`)** default — fresh read-only context and different model family from `Hydrogen` workers without hitting Pro-plan Claude quota limits (optionally use `Claude Sonnet 5.5 (Medium)` when Claude quota is available; reserve `Opus High` strictly for major release/security gates). Checks every cited `path:line` and re-runs tests before posting `[accepted]`.
- **3D, Animation & Shader Specialist Note**: Always reuse installed skills and proven assets/mocap first instead of reinventing procedural scripts from scratch — anchor work to explicit specs (`docs/SIMAN_HANDOFF.md`, `design/charakuru-hero-pipeline.md`, and local skills such as `game-dev-combat-animation`, `attack-tell`, `boss-design`, `3d-cloth-material`, `lightning-energy-skill-vfx`, `threejs-aaa-graphics-builder`) and verify visually via Blender QA renders or browser playtest.

## Thinking Effort Discipline
Relative task cost scales steeply (`low: 1x`, `medium: 2.5x`, `high: 5x`, `xhigh: 8.6x`):
- **`Medium`** (`2.5x`, **default**): Daily coding, `/swarm` coordination & workers, and standard verification.
- **`High`** (`5x`): Complex architecture planning, tricky refactors, or high-stakes reviews.
- **`xHigh`** (`8.6x`): Reserve strictly for stubborn root-cause debugging, deep architecture decisions, or multi-system post-mortems.

## Context & Prompt Cache Efficiency
- Keep `AGENTS.md` and `GEMINI.md` stable at the top of context to maximize implicit prompt cache hits (95% input cache discount on stable 4,096+ token prefixes).
- Never read files over 300 lines in full; grep first and read exact line ranges.
- Batch all independent tool calls (reads, searches, edits, checks) in parallel in one turn.
- Filter verbose shell output to concise status/errors/tail lines only.
- When a session spans multiple milestones, remind the user to run `/compact` before starting the next milestone.
- Before committing any `v2/` change, run `node tests/unit/modules.test.mjs` and `node tests/unit/runtime-smoke.test.mjs` (enforces GLSL smoothstep, JS `no-undef`/`_rt` audit, and runtime smoke).
