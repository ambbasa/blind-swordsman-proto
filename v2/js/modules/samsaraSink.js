/* v2/js/modules/samsaraSink.js
 * 심안: 묵검 — 후반 재화 싱크 (윤회 화로 · 무극 연성 3축 + 윤회 주조 3종 일일 상한·일괄 주조)
 * 16장 돌파(윤회 진입) 이후 잉여 엽전·먹묵·백련철·영옥을 장기 성장으로 흡수하는 순수 모듈.
 */

export const SAMSARA_SMELT_DAILY_CAP = 10;
export const SAMSARA_SMELT_INK_DAILY_CAP = 5;
export const INK_SHOP_DAILY_CAP = 20;
export const INK_SHOP_BATCH_COINS = 350;
export const INK_SHOP_BATCH_GAIN = 5;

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
    dailyCap: SAMSARA_SMELT_DAILY_CAP,
    desc: '잉여 엽전으로 백련철 +5 정련 (일 10회 · 일괄 주조 지원)'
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
    dailyCap: SAMSARA_SMELT_DAILY_CAP,
    desc: '잉여 엽전으로 영옥 +5 정련 (일 10회 · 일괄 주조 지원)'
  }),
  Object.freeze({
    id: 'smelt_ink',
    name: '먹묵 대량 정련',
    shortName: '먹묵 +200',
    ico: 'ico_supply_ink.webp',
    coins: 14000,
    matKey: 'ink',
    matName: '먹묵',
    gain: 200,
    dailyCap: SAMSARA_SMELT_INK_DAILY_CAP,
    desc: '잉여 엽전으로 먹묵 +200 일괄 정련 (일 5회 · 윤회 전용)'
  })
]);

function defaultDateKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function ensureInkShopDaily(save, dateKey) {
  const dk = String(dateKey || defaultDateKey());
  if (!save || typeof save !== 'object') return { date: dk, count: 0 };
  if (!save.inkShopDaily || typeof save.inkShopDaily !== 'object') {
    save.inkShopDaily = { date: dk, count: 0 };
  }
  if (save.inkShopDaily.date !== dk) {
    save.inkShopDaily.date = dk;
    save.inkShopDaily.count = 0;
  }
  if (!Number.isFinite(save.inkShopDaily.count) || save.inkShopDaily.count < 0) save.inkShopDaily.count = 0;
  return save.inkShopDaily;
}

export function getInkShopOffer(save, mul, dateKey) {
  const dk = String(dateKey || defaultDateKey());
  const st = ensureInkShopDaily(save, dk);
  const remDaily = Math.max(0, INK_SHOP_DAILY_CAP - st.count);
  const coins = Math.max(0, Number((save && save.coins) || 0));
  const maxAff = Math.floor(coins / INK_SHOP_BATCH_COINS);
  const req = Math.max(1, (Number(mul) | 0) || 1);
  const cappedReq = req >= 50 ? remDaily : Math.min(req, remDaily);
  const batches = remDaily <= 0 ? 0 : Math.min(cappedReq, maxAff);
  const previewBatches = remDaily <= 0 ? 1 : Math.max(1, batches || Math.min(req >= 50 ? remDaily : req, remDaily));
  return {
    canBuy: remDaily > 0 && batches > 0,
    reason: remDaily <= 0 ? 'limit' : (batches <= 0 ? 'coins' : null),
    usedToday: st.count,
    dailyCap: INK_SHOP_DAILY_CAP,
    remDaily: remDaily,
    batches: batches,
    previewBatches: previewBatches,
    cost: (batches > 0 ? batches : previewBatches) * INK_SHOP_BATCH_COINS,
    gain: (batches > 0 ? batches : previewBatches) * INK_SHOP_BATCH_GAIN
  };
}

export function buyInkWithCoins(save, mul, dateKey) {
  const dk = String(dateKey || defaultDateKey());
  const offer = getInkShopOffer(save, mul, dk);
  if (!offer.canBuy) return Object.assign({ ok: false }, offer);
  const st = ensureInkShopDaily(save, dk);
  save.coins = Math.max(0, Number(save.coins || 0)) - offer.cost;
  save.ink = (save.ink || 0) + offer.gain;
  st.count += offer.batches;
  return {
    ok: true,
    reason: null,
    batches: offer.batches,
    cost: offer.cost,
    gain: offer.gain,
    usedToday: st.count,
    dailyCap: INK_SHOP_DAILY_CAP,
    remDaily: Math.max(0, INK_SHOP_DAILY_CAP - st.count)
  };
}

export function ensureSamsaraSmeltDaily(save, dateKey) {
  const dk = String(dateKey || defaultDateKey());
  if (!save || typeof save !== 'object') return { date: dk, counts: {} };
  if (!save.samsaraSmeltDaily || typeof save.samsaraSmeltDaily !== 'object') {
    save.samsaraSmeltDaily = { date: dk, counts: {} };
  }
  if (save.samsaraSmeltDaily.date !== dk) {
    save.samsaraSmeltDaily.date = dk;
    save.samsaraSmeltDaily.counts = {};
  }
  if (!save.samsaraSmeltDaily.counts || typeof save.samsaraSmeltDaily.counts !== 'object') {
    save.samsaraSmeltDaily.counts = {};
  }
  return save.samsaraSmeltDaily;
}

export function getSamsaraSmeltOffer(save, smeltId, count, dateKey) {
  const def = SAMSARA_SMELT_DEFS.find((d) => d.id === smeltId);
  if (!def || !save) return { ok: false, reason: 'invalid', batches: 0, usedToday: 0, dailyCap: 0, remDaily: 0, cost: 0, gain: 0 };
  if (!isSamsaraSinkUnlocked(save)) return { ok: false, reason: 'locked', batches: 0, usedToday: 0, dailyCap: def.dailyCap, remDaily: def.dailyCap, cost: def.coins, gain: def.gain };
  const dk = String(dateKey || defaultDateKey());
  const st = ensureSamsaraSmeltDaily(save, dk);
  const used = Math.max(0, Number(st.counts[smeltId] || 0) | 0);
  const remDaily = Math.max(0, def.dailyCap - used);
  const req = Math.max(1, Number(count || 1) | 0);
  const maxAff = Math.floor(Math.max(0, Number(save.coins || 0)) / def.coins);
  const batches = Math.min(req, remDaily, maxAff);
  return {
    ok: remDaily > 0 && batches > 0,
    reason: remDaily <= 0 ? 'limit' : (batches <= 0 ? 'insufficient' : null),
    id: smeltId,
    matKey: def.matKey,
    matName: def.matName,
    usedToday: used,
    dailyCap: def.dailyCap,
    remDaily: remDaily,
    batches: batches,
    cost: (batches > 0 ? batches : 1) * def.coins,
    gain: (batches > 0 ? batches : 1) * def.gain
  };
}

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

export function smeltSamsaraMat(save, smeltId, count, dateKey) {
  const dk = String(dateKey || defaultDateKey());
  const offer = getSamsaraSmeltOffer(save, smeltId, count || 1, dk);
  if (!offer.ok) return offer;
  const st = ensureSamsaraSmeltDaily(save, dk);
  save.coins = Math.max(0, Number(save.coins || 0)) - offer.cost;
  save[offer.matKey] = (save[offer.matKey] || 0) + offer.gain;
  st.counts[smeltId] = offer.usedToday + offer.batches;
  return {
    ok: true,
    id: smeltId,
    matKey: offer.matKey,
    matName: offer.matName,
    gain: offer.gain,
    cost: offer.cost,
    batches: offer.batches,
    usedToday: st.counts[smeltId],
    dailyCap: offer.dailyCap,
    remDaily: Math.max(0, offer.dailyCap - st.counts[smeltId])
  };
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
