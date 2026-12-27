/* v2/js/modules/currencyUnify.js — v634 Phase A: 성장 재화(먹묵·백련철·기존 영옥·먹옥·비전 정수)를 엽전 하나로 통합 */

export const CURRENCY_V634_FLAG = 'currencyV634';
export const HARD_CURRENCY_KEY = 'yeongok';

/* 기존 게임 내 교환비 기준: 먹묵 1 = 70엽전(350엽전→5), 백련철·기존 영옥 1 = 4,000엽전(20,000엽전→5).
   비전 정수·먹옥은 교환비가 없어 제안값(정수 1 = 100, 먹옥 1 = 10). */
export const LEGACY_COIN_RATES = Object.freeze({ ink: 70, steel: 4000, jade: 4000, essence: 100, jadeInk: 10 });

const ESSENCE_KEYS = ['flash', 'flame', 'frost', 'poison', 'shadow'];

function safeAmount(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

export function materialsToCoins(rw) {
  if (!rw || typeof rw !== 'object') return 0;
  let n = 0;
  n += safeAmount(rw.ink) * LEGACY_COIN_RATES.ink;
  n += safeAmount(rw.steel) * LEGACY_COIN_RATES.steel;
  n += safeAmount(rw.jade) * LEGACY_COIN_RATES.jade;
  n += safeAmount(rw.jadeInk) * LEGACY_COIN_RATES.jadeInk;
  n += safeAmount(rw.essence) * LEGACY_COIN_RATES.essence;
  return n;
}

export function rewardCoinsOf(rw) {
  if (!rw || typeof rw !== 'object') return 0;
  return safeAmount(rw.coins) + materialsToCoins(rw);
}

export function inkToCoins(ink) {
  return safeAmount(ink) * LEGACY_COIN_RATES.ink;
}

export function coinOnlyCost(cost) {
  if (!cost) return null;
  return Object.assign({}, cost, {
    coins: safeAmount(cost.coins) + materialsToCoins(cost),
    ink: 0,
    steel: 0,
    jade: 0,
    essence: 0
  });
}

function sanitizeCoins(save) {
  const n = Number(save.coins);
  save.coins = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function migrateCurrenciesV634(save) {
  if (!save || typeof save !== 'object') return 0;
  sanitizeCoins(save);
  if (save[CURRENCY_V634_FLAG]) {
    const h = Number(save[HARD_CURRENCY_KEY]);
    save[HARD_CURRENCY_KEY] = Number.isFinite(h) && h > 0 ? Math.floor(h) : 0;
    return 0;
  }
  let add = safeAmount(save.ink) * LEGACY_COIN_RATES.ink
    + safeAmount(save.steel) * LEGACY_COIN_RATES.steel
    + safeAmount(save.jade) * LEGACY_COIN_RATES.jade
    + safeAmount(save.jadeInk) * LEGACY_COIN_RATES.jadeInk;
  const ess = save.codexEssence;
  if (ess && typeof ess === 'object') {
    for (const k of ESSENCE_KEYS) add += safeAmount(ess[k]) * LEGACY_COIN_RATES.essence;
    for (const k of Object.keys(ess)) ess[k] = 0;
  }
  save.coins += add;
  save.ink = 0;
  save.steel = 0;
  save.jade = 0;
  save.jadeInk = 0;
  save[HARD_CURRENCY_KEY] = 0;
  save[CURRENCY_V634_FLAG] = 1;
  return add;
}

export function hardCurrencyOf(save) {
  const h = Number(save && save[HARD_CURRENCY_KEY]);
  return Number.isFinite(h) && h > 0 ? Math.floor(h) : 0;
}
