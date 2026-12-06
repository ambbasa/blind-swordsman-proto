/**
 * v2/js/modules/mathUtil.js
 * Shared pure math helpers (single source of truth for clamp & lerp across v2/js/).
 */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
