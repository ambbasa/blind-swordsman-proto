/* v2/js/modules/energySystem.js — 심안: 묵검 v542 일일 기력(행동력) 5단위 페이싱 시스템 (상한 60 · 12분 회복 · 월정 서약 +30 확장) */

export const ENERGY_MAX = 60;                  /* 8~12시간 수면 중 손실 0 (구 30 → 60) */
export const ENERGY_PASS_MAX_BONUS = 30;       /* 월정 서약 활성 시 상한 60 → 90 (QoL 전용) */
export const ENERGY_REGEN_MS = 12 * 60 * 1000; /* 12분당 +1 (일 자연회복 120 + 출석/일퀘 15 = 135/일, 27판) */
export const ENERGY_CAMPAIGN_COST = 5;         /* 캠페인·무한 윤회 클리어 시 -5 (패배 0) */
export const ENERGY_ATTEND_BONUS = 10;         /* 7일 출석 수령 시 +10 (상한 초과 허용) */
export const ENERGY_DAILY_QUEST_BONUS = 5;     /* 오늘의 수련 완료 수령 시 +5 (상한 초과 허용) */
export const ENERGY_SHOP_MAX_DAILY = 2;        /* 상점 엽전 구매 일일 최대 2회 */
export const ENERGY_SHOP_GAIN = 10;            /* 1회 구매당 +10 (상한 초과 허용) */
export const ENERGY_SHOP_COSTS = Object.freeze([300, 600]);

export function energyMaxFor(save) {
  const bonus = (save && save.seasonPass && save.seasonPass.monthlyActive) ? ENERGY_PASS_MAX_BONUS : 0;
  return ENERGY_MAX + bonus;
}

export function newEnergyState(nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  return {
    cur: ENERGY_MAX,
    updatedAt: t,
    boughtDate: String(dateKey || ''),
    boughtCount: 0
  };
}

export function ensureEnergyState(save, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const dk = String(dateKey || '');
  const maxE = energyMaxFor(save);
  if (!save || typeof save !== 'object') return newEnergyState(t, dk);
  if (!save.energy || typeof save.energy !== 'object') {
    save.energy = newEnergyState(t, dk);
    return save.energy;
  }
  const e = save.energy;
  if (!Number.isFinite(e.cur) || e.cur < 0) e.cur = maxE;
  else e.cur = Math.floor(e.cur);
  if (!Number.isFinite(e.updatedAt) || e.updatedAt <= 0) e.updatedAt = t;
  else e.updatedAt = Math.floor(e.updatedAt);
  if (typeof e.boughtDate !== 'string') e.boughtDate = dk;
  if (!Number.isFinite(e.boughtCount) || e.boughtCount < 0) e.boughtCount = 0;
  else e.boughtCount = Math.floor(e.boughtCount);
  return e;
}

export function syncEnergy(save, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const dk = String(dateKey || '');
  const maxE = energyMaxFor(save);
  const e = ensureEnergyState(save, t, dk);
  if (dk && e.boughtDate !== dk) {
    e.boughtDate = dk;
    e.boughtCount = 0;
  }
  if (e.cur >= maxE) {
    e.updatedAt = t;
    return e;
  }
  if (t < e.updatedAt) {
    e.updatedAt = t;
    return e;
  }
  const elapsed = t - e.updatedAt;
  const gained = Math.floor(elapsed / ENERGY_REGEN_MS);
  if (gained > 0) {
    const room = maxE - e.cur;
    if (gained >= room) {
      e.cur = maxE;
      e.updatedAt = t;
    } else {
      e.cur += gained;
      e.updatedAt += gained * ENERGY_REGEN_MS;
    }
  }
  return e;
}

export function nextEnergyRegenMs(save, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const e = syncEnergy(save, t, dateKey);
  if (e.cur >= maxE) return 0;
  const rem = ENERGY_REGEN_MS - Math.max(0, t - e.updatedAt);
  return Math.max(0, Math.min(ENERGY_REGEN_MS, rem));
}

export function formatRegenTimer(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}

export function energyCostForRun(opts) {
  const o = opts || {};
  if (o.dailyDungeon) return Math.max(0, Math.floor(Number(o.dungeonEnergyCost || 0)));
  if (o.sandbox || o.practice || o.replay || o.noScore || o.drill || o.training || o.bossOnly) return 0;
  if (o.challenge) return 0;
  return ENERGY_CAMPAIGN_COST;
}

export function canEnterRun(save, opts, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const e = syncEnergy(save, t, dateKey);
  const cost = energyCostForRun(opts);
  const nextMs = e.cur >= maxE ? 0 : nextEnergyRegenMs(save, t, dateKey);
  return {
    ok: cost === 0 || e.cur >= cost,
    cost: cost,
    cur: e.cur,
    max: maxE,
    nextMs: nextMs
  };
}

export function consumeEnergyOnClear(save, opts, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const e = syncEnergy(save, t, dateKey);
  const cost = energyCostForRun(opts);
  if (cost <= 0) {
    return { spent: 0, cur: e.cur, max: maxE, nextMs: nextEnergyRegenMs(save, t, dateKey) };
  }
  const wasFullOrOver = e.cur >= maxE;
  const spent = Math.min(e.cur, cost);
  e.cur = Math.max(0, e.cur - cost);
  if (wasFullOrOver && e.cur < maxE) {
    e.updatedAt = t;
  }
  return {
    spent: spent,
    cur: e.cur,
    max: maxE,
    nextMs: nextEnergyRegenMs(save, t, dateKey)
  };
}

export function grantEnergy(save, amount, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const e = syncEnergy(save, t, dateKey);
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  if (add > 0) {
    e.cur += add;
    if (e.cur >= maxE) e.updatedAt = t;
  }
  return { added: add, cur: e.cur, max: maxE };
}

export function getEnergyShopOffer(save, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const e = syncEnergy(save, t, dateKey);
  const bought = e.boughtCount;
  const atLimit = bought >= ENERGY_SHOP_MAX_DAILY;
  const cost = atLimit ? ENERGY_SHOP_COSTS[ENERGY_SHOP_COSTS.length - 1] : ENERGY_SHOP_COSTS[bought];
  const coins = Math.max(0, Number((save && save.coins) || 0));
  const canBuy = !atLimit && coins >= cost;
  return {
    canBuy: canBuy,
    bought: bought,
    maxDaily: ENERGY_SHOP_MAX_DAILY,
    cost: cost,
    gain: ENERGY_SHOP_GAIN,
    cur: e.cur,
    max: maxE,
    reason: atLimit ? 'limit' : (coins < cost ? 'coins' : null)
  };
}

export function buyEnergyWithCoins(save, nowMs, dateKey) {
  const t = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const maxE = energyMaxFor(save);
  const offer = getEnergyShopOffer(save, t, dateKey);
  if (!offer.canBuy) {
    return {
      ok: false,
      reason: offer.reason,
      cost: offer.cost,
      gain: offer.gain,
      bought: offer.bought,
      maxDaily: offer.maxDaily,
      cur: offer.cur,
      max: offer.max,
      coins: Math.max(0, Number((save && save.coins) || 0))
    };
  }
  save.coins = Math.max(0, Number(save.coins || 0)) - offer.cost;
  save.energy.boughtCount = offer.bought + 1;
  grantEnergy(save, offer.gain, t, dateKey);
  return {
    ok: true,
    reason: null,
    cost: offer.cost,
    gain: offer.gain,
    bought: save.energy.boughtCount,
    maxDaily: offer.maxDaily,
    cur: save.energy.cur,
    max: maxE,
    coins: save.coins
  };
}
