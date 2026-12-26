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
  gilded_eclipse: 'cloak_gilded_eclipse',
  celadon_sovereign: 'cloak_celadon_sovereign',
  obsidian_dragon: 'cloak_obsidian_dragon',
  astral_ink_emperor: 'cloak_astral_ink_emperor'
});

const TRAIL_FILES = Object.freeze({
  ink: 'trail_ink',
  jade_bamboo: 'trail_jade_bamboo',
  crimson_moon: 'trail_crimson_moon',
  gold_leaf: 'trail_gold_leaf',
  samsara_lotus: 'trail_samsara_lotus',
  samsara_crimson: 'trail_samsara_crimson',
  samsara_abyss: 'trail_samsara_abyss',
  celadon_wave: 'trail_celadon_wave',
  obsidian_lightning: 'trail_obsidian_lightning',
  astral_gold_void: 'trail_astral_gold_void'
});

function imgTag(fileKey, alt) {
  return '<img class="art-img" src="assets/icons/' + fileKey + '.webp?v=v618" alt="' + (alt || '') + '" decoding="async">';
}

export function getSwordSvg(id) {
  return imgTag(SWORD_FILES[id] || SWORD_FILES.muk, id || 'sword');
}

export function getRelicSvg(id) {
  return imgTag(RELIC_FILES[id] || RELIC_FILES.oldbell, id || 'relic');
}

export function getCosmeticSvg(kind, id) {
  if (kind === 'trail') {
    return imgTag(TRAIL_FILES[id] || TRAIL_FILES.ink, id || 'trail');
  }
  return imgTag(CLOAK_FILES[id] || CLOAK_FILES.ink, id || 'cloak');
}

export const ICON_ASSET_COUNTS = Object.freeze({
  swords: Object.keys(SWORD_FILES).length,
  relics: Object.keys(RELIC_FILES).length,
  cloaks: Object.keys(CLOAK_FILES).length,
  trails: Object.keys(TRAIL_FILES).length
});
