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



function imgTag(fileKey, alt) {
  return '<img class="art-img" src="assets/icons/' + fileKey + '.webp?v=v653" alt="' + (alt || '') + '" decoding="async">';
}

export function getSwordSvg(id) {
  return imgTag(SWORD_FILES[id] || SWORD_FILES.muk, id || 'sword');
}

export function getRelicSvg(id) {
  return imgTag(RELIC_FILES[id] || RELIC_FILES.oldbell, id || 'relic');
}

export const ICON_ASSET_COUNTS = Object.freeze({
  swords: Object.keys(SWORD_FILES).length,
  relics: Object.keys(RELIC_FILES).length
});
