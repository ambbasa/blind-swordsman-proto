/**
 * v2/js/modules/itemArt.js
 * 심안(SIMAN) v0.71 — 무구 8종 · 유물 10종 · 치장 도포 4종 · 치장 검기 4종
 * 조선 수묵·금박 페인팅 WebP 아트워크 로더 (구형 SVG 호출 시그니처 완전 호환).
 */

const SWORD_FILES = Object.freeze({
  muk: 'sword_muk',
  seori: 'sword_seori',
  hwa: 'sword_hwa',
  maeng: 'sword_maeng',
  cheong: 'sword_cheong',
  gwi: 'sword_gwi',
  thunder: 'sword_thunder',
  breaker: 'sword_breaker'
});

const RELIC_FILES = Object.freeze({
  oldbell: 'relic_oldbell',
  mirror: 'relic_mirror',
  needle: 'relic_needle',
  sheath: 'relic_sheath',
  echo_bell: 'relic_echo_bell',
  blood: 'relic_blood',
  tower: 'relic_tower',
  eye: 'relic_eye',
  mono_seal: 'relic_mono_seal',
  multi_seal: 'relic_multi_seal'
});

const CLOAK_FILES = Object.freeze({
  ink: 'cloak_ink',
  snow_sage: 'cloak_snow_sage',
  crimson_guard: 'cloak_crimson_guard',
  gilded_eclipse: 'cloak_gilded_eclipse'
});

const TRAIL_FILES = Object.freeze({
  ink: 'trail_ink',
  jade_bamboo: 'trail_jade_bamboo',
  crimson_moon: 'trail_crimson_moon',
  gold_leaf: 'trail_gold_leaf'
});

function imgTag(fileKey, alt) {
  return '<img class="art-img" src="assets/icons/' + fileKey + '.webp?v=v387" alt="' + (alt || '') + '" decoding="async">';
}

export function getSwordSvg(id) {
  return imgTag(SWORD_FILES[id] || SWORD_FILES.muk, id || 'sword');
}

export function getRelicSvg(id) {
  return imgTag(RELIC_FILES[id] || RELIC_FILES.oldbell, id || 'relic');
}

const TRAIL_PALETTES = Object.freeze({
  ink:             { bg1: '#0b0c12', bg2: '#1a1917', outer: '#6a6258', core: '#f4e8d2', hot: '#fffaf0', spark: '#e8c068' },
  jade_bamboo:     { bg1: '#071412', bg2: '#102c26', outer: '#1a8f6e', core: '#62f0bc', hot: '#e2fff4', spark: '#8ef5d8' },
  crimson_moon:    { bg1: '#160709', bg2: '#2d0c10', outer: '#b81f1a', core: '#ff4c3b', hot: '#ffd4ae', spark: '#ff9666' },
  gold_leaf:       { bg1: '#141008', bg2: '#2a200d', outer: '#b88218', core: '#ffcf54', hot: '#fff9d6', spark: '#ffe68c' },
  samsara_lotus:   { bg1: '#14120d', bg2: '#282218', outer: '#d6ae58', core: '#fff0c8', hot: '#ffffff', spark: '#ffd872' },
  samsara_crimson: { bg1: '#18060c', bg2: '#340b18', outer: '#c4183c', core: '#ff3b52', hot: '#ffd2b2', spark: '#ff7088' },
  samsara_abyss:   { bg1: '#061418', bg2: '#0c2c30', outer: '#149a8c', core: '#42ffd4', hot: '#e4fffb', spark: '#7ef8e4' }
});

function buildTrailSvg(id) {
  const c = TRAIL_PALETTES[id] || TRAIL_PALETTES.ink;
  const gid = 'tg_' + (id || 'ink').replace(/[^a-z0-9_]/gi, '');
  return (
    '<svg class="trail-svg" viewBox="0 0 240 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="' + gid + '_bg" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0%" stop-color="' + c.bg1 + '"/>' +
          '<stop offset="100%" stop-color="' + c.bg2 + '"/>' +
        '</linearGradient>' +
        '<linearGradient id="' + gid + '_arc" x1="0" y1="1" x2="1" y2="0">' +
          '<stop offset="0%" stop-color="' + c.outer + '" stop-opacity="0"/>' +
          '<stop offset="28%" stop-color="' + c.outer + '" stop-opacity="0.88"/>' +
          '<stop offset="68%" stop-color="' + c.core + '" stop-opacity="1"/>' +
          '<stop offset="100%" stop-color="' + c.hot + '" stop-opacity="0.96"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<rect width="240" height="112" fill="url(#' + gid + '_bg)"/>' +
      '<path d="M14 96 Q 92 78, 224 18 Q 148 58, 16 104 Z" fill="' + c.outer + '" opacity="0.34"/>' +
      '<path d="M18 92 Q 104 66, 226 16 Q 134 56, 22 98 Z" fill="url(#' + gid + '_arc)"/>' +
      '<path d="M36 86 Q 116 58, 224 17 Q 132 52, 40 90 Z" fill="' + c.hot + '" opacity="0.92"/>' +
      '<path d="M46 98 Q 124 76, 206 36" fill="none" stroke="' + c.core + '" stroke-width="1.6" stroke-linecap="round" opacity="0.58"/>' +
      '<circle cx="192" cy="26" r="2.6" fill="' + c.hot + '"/>' +
      '<circle cx="158" cy="48" r="2.0" fill="' + c.spark + '" opacity="0.9"/>' +
      '<circle cx="122" cy="64" r="1.6" fill="' + c.spark + '" opacity="0.8"/>' +
      '<circle cx="208" cy="34" r="1.5" fill="' + c.spark + '" opacity="0.85"/>' +
      '<circle cx="84" cy="78" r="1.4" fill="' + c.core + '" opacity="0.7"/>' +
    '</svg>'
  );
}

export function getCosmeticSvg(kind, id) {
  if (kind === 'trail') {
    return buildTrailSvg(id);
  }
  return imgTag(CLOAK_FILES[id] || CLOAK_FILES.ink, id || 'cloak');
}

export const ICON_ASSET_COUNTS = Object.freeze({
  swords: Object.keys(SWORD_FILES).length,
  relics: Object.keys(RELIC_FILES).length,
  cloaks: Object.keys(CLOAK_FILES).length,
  trails: Object.keys(TRAIL_FILES).length
});
