#!/usr/bin/env bash
set -euo pipefail
FORMA="${FORMA_BIN:-$HOME/.local/bin/forma}"
OUT_DIR="v2/assets/models/props"
PREV_DIR="${1:-/tmp/forma_previews}"
mkdir -p "$OUT_DIR" "$PREV_DIR"

for pair in \
  "los_stele:forma_los_stele" \
  "cursed_bloodstone:forma_bloodstone" \
  "thunder_stake:forma_thunder_stake" \
  "seal_crystal:forma_seal_crystal" \
  "soul_orb:forma_soul_orb" \
  "soak_altar:forma_soak_altar"; do
  src="${pair%%:*}"
  out="${pair##*:}"
  "$FORMA" eval --scene --strict --out "$OUT_DIR/${out}.glb" --render "$PREV_DIR/${src}.png" --size 512 --view iso "tools/forma_pipeline/${src}.forma"
done
ls -lh "$OUT_DIR"/forma_*.glb
