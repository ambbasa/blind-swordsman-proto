# GEMINI.md — Gemini 4 Neon Harness & Quota Guide

Antigravity / Gemini-specific operating rules paired with `AGENTS.md`.

## Team Seat Casting (Orchestrator + `/swarm`)
- **Coordinator / Planner / Architect**: **Gemini 4 Neon (`High`)** — reads the repo, writes scoped briefs (`owns` / `must not touch` / `done`), resolves blockers, merges, and runs final `bump_version.py`.
- **Execution Workers**: **Gemini 4 Hydrogen** (or `flash` for routine/inspection subagents) — one scoped track per worker, isolated `workspace: "share"` when editing in parallel; waiting workers on the swarm board burn zero tokens.
- **Verifier (`@verifier`)**: **Separate model / fresh read-only context** so it never shares workers' blind spots. Checks every cited `path:line` and re-runs tests before posting `[accepted]`.
- **3D & Shader Specialist Note**: Always anchor 3D visual/shader work to explicit art-direction specs (`docs/SIMAN_HANDOFF.md`, `design/charakuru-hero-pipeline.md`, and local skills like `3d-cloth-material`, `lightning-energy-skill-vfx`, `threejs-aaa-graphics-builder`) and verify visually via Blender QA renders or browser playtest.

## Thinking Effort Discipline
Relative task cost scales steeply (`low: 1x`, `medium: 2.5x`, `high: 5x`, `xhigh: 8.6x`):
- **`Medium`**: Quick interactive back-and-forth while the user is actively steering.
- **`High`** (default): Daily coding, `/swarm` coordination, code review, and verification.
- **`xHigh`**: Reserve strictly for stubborn root-cause debugging, deep architecture decisions, or multi-system post-mortems.

## Context & Prompt Cache Efficiency
- Keep `AGENTS.md` and `GEMINI.md` stable at the top of context to maximize implicit prompt cache hits (95% input cache discount on stable 4,096+ token prefixes).
- Never read files over 300 lines in full; grep first and read exact line ranges.
- Batch all independent tool calls (reads, searches, edits, checks) in parallel in one turn.
- Filter verbose shell output to concise status/errors/tail lines only.
- When a session spans multiple milestones, remind the user to run `/compact` before starting the next milestone.
