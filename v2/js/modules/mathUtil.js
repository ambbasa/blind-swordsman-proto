/**
 * v2/js/modules/mathUtil.js
 * Shared pure math helpers (single source of truth for clamp & lerp across v2/js/).
 */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
