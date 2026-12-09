/* v2/js/modules/samsaraSink.js
 * 심안: 묵검 — 후반 재화 싱크 (윤회 화로 · 무극 연성 3축 + 윤회 주조 2종)
 * 16장 돌파(윤회 진입) 이후 잉여 엽전·먹묵·백련철·영옥을 장기 성장으로 흡수하는 순수 모듈.
 */

export const SAMSARA_SINK_DEFS = Object.freeze([
  Object.freeze({
    id: 'blade',
    name: '무극 검기',
    shortName: '무극 검기',
    maxLv: 30,
    ico: 'ico_stat_atk.webp',
    desc: '일섬 기본 피해 +1.5%/단 (윤회 장기 연성)',
    effectText: (lv) => '일섬 피해 +' + (lv * 1.5).toFixed(1) + '%',
    costOf: (lv) => ({
      coins: Math.round(14000 * Math.pow(1.15, lv)),
      ink: 4 + Math.floor(lv * 1.5),
      steel: 6 + lv * 3,
      jade: 0
    })
  }),
  Object.freeze({
    id: 'aegis',
    name: '영옥 호신',
    shortName: '영옥 호신',
    maxLv: 30,
    ico: 'ico_stat_hp.webp',
    desc: '최대 체력 +15 · 보스 파세 +1.5%/단',
    effectText: (lv) => '체력 +' + (lv * 15) + ' · 파세 +' + (lv * 1.5).toFixed(1) + '%',
    costOf: (lv) => ({
      coins: Math.round(12000 * Math.pow(1.15, lv)),
      ink: 0,
      steel: 0,
      jade: 6 + lv * 3
    })
  }),
  Object.freeze({
    id: 'insight',
    name: '심안 통찰',
    shortName: '심안 통찰',
    maxLv: 25,
    ico: 'ico_stat_gap.webp',
    desc: '치명타 +0.5% · 보스 빈틈 피해 +2%/단',
    effectText: (lv) => '치명 +' + (lv * 0.5).toFixed(1) + '% · 빈틈 +' + (lv * 2) + '%',
    costOf: (lv) => ({
      coins: Math.round(20000 * Math.pow(1.16, lv)),
      ink: 5 + Math.floor(lv * 1.5),
      steel: 0,
      jade: 0
    })
  })
]);

export const SAMSARA_SMELT_DEFS = Object.freeze([
  Object.freeze({
    id: 'smelt_steel',
    name: '백련철 주조',
    shortName: '백련철 +5',
    ico: 'ico_rail_sword.webp',
    coins: 20000,
    matKey: 'steel',
    matName: '백련철',
    gain: 5,
    desc: '잉여 엽전으로 백련철 +5 정련 (윤회 전용)'
  }),
  Object.freeze({
    id: 'smelt_jade',
    name: '영옥 정련',
    shortName: '영옥 +5',
    ico: 'ico_rail_relic.webp',
    coins: 20000,
    matKey: 'jade',
    matName: '영옥',
    gain: 5,
    desc: '잉여 엽전으로 영옥 +5 정련 (윤회 전용)'
  })
]);

export function isSamsaraSinkUnlocked(save) {
  if (!save || typeof save !== 'object') return false;
  return !!((save.maxStage || 1) >= 17 || (save.stage || 1) >= 17 || (save.stars && Number(save.stars[16] || save.stars['16'] || 0) > 0));
}

export function ensureSamsaraSink(save) {
  if (!save || typeof save !== 'object') return { blade: 0, aegis: 0, insight: 0 };
  if (!save.samsaraSink || typeof save.samsaraSink !== 'object') {
    save.samsaraSink = { blade: 0, aegis: 0, insight: 0 };
  }
  for (let i = 0; i < SAMSARA_SINK_DEFS.length; i++) {
    const d = SAMSARA_SINK_DEFS[i];
    const v = Number(save.samsaraSink[d.id] || 0);
    save.samsaraSink[d.id] = Number.isFinite(v) ? Math.max(0, Math.min(d.maxLv, v | 0)) : 0;
  }
  return save.samsaraSink;
}

export function samsaraSinkDef(id) {
  for (let i = 0; i < SAMSARA_SINK_DEFS.length; i++) {
    if (SAMSARA_SINK_DEFS[i].id === id) return SAMSARA_SINK_DEFS[i];
  }
  return null;
}

export function samsaraSinkLv(save, id) {
  const def = samsaraSinkDef(id);
  if (!def || !save || !save.samsaraSink) return 0;
  return Math.max(0, Math.min(def.maxLv, Number(save.samsaraSink[id] || 0) | 0));
}

export function samsaraSinkCost(id, lv) {
  const def = samsaraSinkDef(id);
  if (!def) return null;
  const n = Math.max(0, Math.floor(Number(lv || 0)));
  if (n >= def.maxLv) return null;
  return def.costOf(n);
}

export function canUpgradeSamsaraSink(save, id) {
  const def = samsaraSinkDef(id);
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!isSamsaraSinkUnlocked(save)) return { ok: false, reason: 'locked' };
  const lv = samsaraSinkLv(save, id);
  const cost = samsaraSinkCost(id, lv);
  if (!cost) return { ok: false, reason: 'max_level', lv };
  const ok = (save.coins || 0) >= cost.coins
    && (save.ink || 0) >= cost.ink
    && (save.steel || 0) >= cost.steel
    && (save.jade || 0) >= cost.jade;
  return { ok, reason: ok ? null : 'insufficient', lv, cost };
}

export function upgradeSamsaraSink(save, id) {
  const chk = canUpgradeSamsaraSink(save, id);
  if (!chk.ok) return chk;
  const box = ensureSamsaraSink(save);
  const c = chk.cost;
  save.coins = Math.max(0, (save.coins || 0) - c.coins);
  if (c.ink > 0) save.ink = Math.max(0, (save.ink || 0) - c.ink);
  if (c.steel > 0) save.steel = Math.max(0, (save.steel || 0) - c.steel);
  if (c.jade > 0) save.jade = Math.max(0, (save.jade || 0) - c.jade);
  box[id] = chk.lv + 1;
  return { ok: true, id, lv: box[id], cost: c };
}

export function smeltSamsaraMat(save, smeltId) {
  const def = SAMSARA_SMELT_DEFS.find((d) => d.id === smeltId);
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!isSamsaraSinkUnlocked(save)) return { ok: false, reason: 'locked' };
  if ((save.coins || 0) < def.coins) return { ok: false, reason: 'insufficient', cost: def.coins };
  save.coins -= def.coins;
  save[def.matKey] = (save[def.matKey] || 0) + def.gain;
  return { ok: true, id: smeltId, matKey: def.matKey, matName: def.matName, gain: def.gain, cost: def.coins };
}

export function samsaraSinkBonuses(save) {
  const bLv = samsaraSinkLv(save, 'blade');
  const aLv = samsaraSinkLv(save, 'aegis');
  const iLv = samsaraSinkLv(save, 'insight');
  return {
    dmgMul: +(1 + bLv * 0.015).toFixed(4),
    hpAdd: aLv * 15,
    poiseAdd: +(aLv * 0.015).toFixed(4),
    critAdd: +(iLv * 0.005).toFixed(4),
    bossGapAdd: +(iLv * 0.02).toFixed(4),
    totalLv: bLv + aLv + iLv
  };
}

export function formatSinkCostLabel(cost) {
  if (!cost) return '최대';
  const parts = [];
  if (cost.coins > 0) parts.push(cost.coins.toLocaleString() + '엽전');
  if (cost.ink > 0) parts.push('먹묵' + cost.ink);
  if (cost.steel > 0) parts.push('백련철' + cost.steel);
  if (cost.jade > 0) parts.push('영옥' + cost.jade);
  return parts.join('·');
}
