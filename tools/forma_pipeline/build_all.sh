#!/usr/bin/env bash
set -euo pipefail
FORMA="${FORMA_BIN:-$HOME/.local/bin/forma}"
OUT_DIR="v2/assets/models/props"
PREV_DIR="${1:-/tmp/forma_previews}"
mkdir -p "$OUT_DIR" "$PREV_DIR"

"$FORMA" eval --scene --strict --critique --out "$OUT_DIR/forma_los_stele.glb"     --render "$PREV_DIR/los_stele.png"     --size 512 --view iso tools/forma_pipeline/los_stele.forma
"$FORMA" eval --scene --strict --critique --out "$OUT_DIR/forma_bloodstone.glb"    --render "$PREV_DIR/bloodstone.png"    --size 512 --view iso tools/forma_pipeline/cursed_bloodstone.forma
"$FORMA" eval --scene --strict --critique --out "$OUT_DIR/forma_thunder_stake.glb" --render "$PREV_DIR/thunder_stake.png" --size 512 --view iso tools/forma_pipeline/thunder_stake.forma
ls -lh "$OUT_DIR"/forma_*.glb
