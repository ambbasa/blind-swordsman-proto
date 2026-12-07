/* v2/js/modules/dailyDungeon.js — 심안: 묵검 v469 일일 비경 4종(요일제 사방 비전각 포함) · 전용 재료 · 유물 각인 */

import { CODEX_ESSENCE_DEFS, ensureCodexEssence } from '../meta.js';
import { syncEnergy, consumeEnergyOnClear, nextEnergyRegenMs, ENERGY_MAX } from './energySystem.js?v=v470';

export const DAILY_DUNGEON_MAX_RUNS = 2;
export const DAILY_DUNGEON_SECOND_COST = 10; /* 1회차 무료, 2회차 클리어 시 기력 -10 */
export const DAILY_DUNGEON_TIME_SEC = 90;

export const DUNGEON_TIER_NAMES = Object.freeze(['초급', '중급', '상급', '극급']);
export const DUNGEON_TIER_STAGES = Object.freeze([2, 6, 10, 14]);
export const TRIAL_WEEKDAY_SCHOOLS = Object.freeze({
  1: 'flash',  /* 월 */
  2: 'flame',  /* 화 */
  3: 'frost',  /* 수 */
  4: 'poison', /* 목 */
  5: 'shadow'  /* 금 */
});
export const TRIAL_ALL_SCHOOLS = Object.freeze(['flash', 'flame', 'frost', 'poison', 'shadow']);
const WEEKDAY_KR = Object.freeze(['일', '월', '화', '수', '목', '금', '토']);

export const DAILY_DUNGEONS = Object.freeze([
  Object.freeze({
    id: 'vault',
    name: '도깨비 금고',
    sub: '90초 보스 결전 · 엽전 집중 수급',
    useHint: '5대 기량 단련 · 기력 보충',
    rewards: Object.freeze([
      { coins: 450, ink: 0, steel: 0, jade: 0 },
      { coins: 750, ink: 0, steel: 0, jade: 0 },
      { coins: 1150, ink: 0, steel: 0, jade: 0 },
      { coins: 1650, ink: 0, steel: 0, jade: 0 }
    ])
  }),
  Object.freeze({
    id: 'furnace',
    name: '먹샘 화로',
    sub: '90초 보스 결전 · 먹묵 및 백련철 수급',
    useHint: '무구 초월 연성(6~10단) · 비전서 공용 먹묵',
    rewards: Object.freeze([
      { coins: 120, ink: 6, steel: 2, jade: 0 },
      { coins: 200, ink: 10, steel: 3, jade: 0 },
      { coins: 300, ink: 15, steel: 5, jade: 0 },
      { coins: 420, ink: 22, steel: 7, jade: 0 }
    ])
  }),
  Object.freeze({
    id: 'archive',
    name: '옛 영옥 서고',
    sub: '90초 보스 결전 · 영옥 조각 수급',
    useHint: '유물 각인 강화(+1~+5단) 전용 재료',
    rewards: Object.freeze([
      { coins: 150, ink: 0, steel: 0, jade: 2 },
      { coins: 250, ink: 0, steel: 0, jade: 3 },
      { coins: 380, ink: 0, steel: 0, jade: 5 },
      { coins: 550, ink: 0, steel: 0, jade: 7 }
    ])
  }),
  Object.freeze({
    id: 'trial',
    name: '사방 비전각',
    sub: '월~금 요일별 유파 시련 · 주말 전 유파 개방',
    useHint: '5대 비전서 전용 재화 단독 수급처',
    rewards: Object.freeze([
      { coins: 100, ink: 0, steel: 0, jade: 0, essence: 3 },
      { coins: 180, ink: 0, steel: 0, jade: 0, essence: 5 },
      { coins: 280, ink: 0, steel: 0, jade: 0, essence: 7 },
      { coins: 400, ink: 0, steel: 0, jade: 0, essence: 10 }
    ])
  })
]);

export const RELIC_ENGRAVE_MAX = 5;
export const RELIC_ENGRAVE_COSTS = Object.freeze([
  Object.freeze({ jade: 2, coins: 250 }),
  Object.freeze({ jade: 4, coins: 500 }),
  Object.freeze({ jade: 6, coins: 900 }),
  Object.freeze({ jade: 9, coins: 1400 }),
  Object.freeze({ jade: 12, coins: 2100 })
]);

export function weekdayOfDateKey(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return dt.getDay();
  }
  return new Date().getDay();
}

export function trialScheduleForDate(dateKey) {
  const wd = weekdayOfDateKey(dateKey);
  const isWeekend = wd === 0 || wd === 6;
  const fixed = TRIAL_WEEKDAY_SCHOOLS[wd] || null;
  return {
    weekday: wd,
    weekdayLabel: WEEKDAY_KR[wd] || '월',
    isWeekend: isWeekend,
    allowedSchools: isWeekend ? TRIAL_ALL_SCHOOLS : Object.freeze([fixed]),
    defaultSchool: isWeekend ? 'flash' : fixed
  };
}

export function resolveTrialSchool(dateKey, requestedSchool) {
  const sched = trialScheduleForDate(dateKey);
  if (requestedSchool && sched.allowedSchools.indexOf(requestedSchool) >= 0) {
    return requestedSchool;
  }
  return sched.defaultSchool;
}

export function dungeonDef(id) {
  for (let i = 0; i < DAILY_DUNGEONS.length; i++) {
    if (DAILY_DUNGEONS[i].id === id) return DAILY_DUNGEONS[i];
  }
  return null;
}

export function newDailyDungeonState(dateKey) {
  return { date: String(dateKey || ''), clears: { vault: 0, furnace: 0, archive: 0, trial: 0 } };
}

export function ensureDungeonState(save, dateKey) {
  const dk = String(dateKey || '');
  if (!save || typeof save !== 'object') return newDailyDungeonState(dk);
  if (!Number.isFinite(save.steel) || save.steel < 0) save.steel = 0;
  if (!Number.isFinite(save.jade) || save.jade < 0) save.jade = 0;
  ensureCodexEssence(save);
  if (!save.relics || typeof save.relics !== 'object') save.relics = { owned: {}, equipped: [] };
  if (!save.relics.engrave || typeof save.relics.engrave !== 'object') save.relics.engrave = {};
  if (!save.dailyDungeon || typeof save.dailyDungeon !== 'object') {
    save.dailyDungeon = newDailyDungeonState(dk);
  }
  if (!save.dailyDungeon.clears || typeof save.dailyDungeon.clears !== 'object') {
    save.dailyDungeon.clears = { vault: 0, furnace: 0, archive: 0, trial: 0 };
  }
  if (save.dailyDungeon.clears.trial == null) save.dailyDungeon.clears.trial = 0;
  if (dk && save.dailyDungeon.date !== dk) {
    save.dailyDungeon = newDailyDungeonState(dk);
  }
  return save.dailyDungeon;
}

export function dungeonTierForSave(save) {
  const st = Math.max(1, Number((save && save.stage) || 1) | 0);
  if (st >= 13) return 3;
  if (st >= 9) return 2;
  if (st >= 5) return 1;
  return 0;
}

export function resolveDungeonTier(save, requestedTier) {
  const maxTier = dungeonTierForSave(save);
  if (requestedTier == null || requestedTier === '') {
    if (save && save.dungeonSelectedTier != null) {
      return Math.max(0, Math.min(maxTier, Number(save.dungeonSelectedTier) | 0));
    }
    return maxTier;
  }
  return Math.max(0, Math.min(maxTier, Number(requestedTier) | 0));
}

export function dungeonRewardsFor(id, tier, trialSchool) {
  const def = dungeonDef(id);
  if (!def) return null;
  const idx = Math.max(0, Math.min(def.rewards.length - 1, tier | 0));
  const base = Object.assign({}, def.rewards[idx]);
  if (id === 'trial') {
    base.essenceSchool = trialSchool || 'flash';
  }
  return base;
}

export function dungeonClearsToday(save, id, dateKey) {
  const ds = ensureDungeonState(save, dateKey);
  return Math.max(0, Number(ds.clears[id] || 0) | 0);
}

export function dungeonCostForNextRun(save, id, dateKey) {
  const clears = dungeonClearsToday(save, id, dateKey);
  if (clears >= DAILY_DUNGEON_MAX_RUNS) return null;
  return clears === 0 ? 0 : DAILY_DUNGEON_SECOND_COST;
}

export function canEnterDailyDungeon(save, id, nowMs, dateKey, opts) {
  const def = dungeonDef(id);
  if (!def) return { ok: false, reason: 'invalid', cost: 0, clears: 0, maxRuns: DAILY_DUNGEON_MAX_RUNS };
  const clears = dungeonClearsToday(save, id, dateKey);
  const cost = dungeonCostForNextRun(save, id, dateKey);
  const e = syncEnergy(save, nowMs, dateKey);
  if (cost === null) {
    return { ok: false, reason: 'limit', cost: 0, clears: clears, maxRuns: DAILY_DUNGEON_MAX_RUNS, cur: e.cur, max: ENERGY_MAX, nextMs: 0 };
  }
  const o = opts || {};
  const tier = resolveDungeonTier(save, o.tier);
  const trialSchool = id === 'trial' ? resolveTrialSchool(dateKey, o.trialSchool) : null;
  const ok = cost === 0 || e.cur >= cost;
  return {
    ok: ok,
    reason: ok ? null : 'energy',
    cost: cost,
    clears: clears,
    maxRuns: DAILY_DUNGEON_MAX_RUNS,
    cur: e.cur,
    max: ENERGY_MAX,
    nextMs: ok ? 0 : nextEnergyRegenMs(save, nowMs, dateKey),
    tier: tier,
    stageNo: DUNGEON_TIER_STAGES[tier],
    trialSchool: trialSchool
  };
}

export function completeDailyDungeon(save, id, nowMs, dateKey, opts) {
  const def = dungeonDef(id);
  if (!def || !save) return null;
  const ds = ensureDungeonState(save, dateKey);
  const clears = Math.max(0, Number(ds.clears[id] || 0) | 0);
  if (clears >= DAILY_DUNGEON_MAX_RUNS) return null;
  const o = opts || {};
  const cost = clears === 0 ? 0 : DAILY_DUNGEON_SECOND_COST;
  const enRes = consumeEnergyOnClear(save, { dailyDungeon: id, dungeonEnergyCost: cost }, nowMs, dateKey);
  const tier = resolveDungeonTier(save, o.tier);
  const trialSchool = id === 'trial' ? resolveTrialSchool(dateKey, o.trialSchool) : null;
  const rw = dungeonRewardsFor(id, tier, trialSchool);
  ds.clears[id] = clears + 1;
  save.coins = (save.coins || 0) + (rw.coins || 0);
  save.ink = (save.ink || 0) + (rw.ink || 0);
  save.steel = (save.steel || 0) + (rw.steel || 0);
  save.jade = (save.jade || 0) + (rw.jade || 0);
  if (id === 'trial' && rw.essence && trialSchool) {
    const ess = ensureCodexEssence(save);
    ess[trialSchool] = (ess[trialSchool] || 0) + rw.essence;
  }
  return {
    id: id,
    name: def.name,
    tier: tier,
    tierName: DUNGEON_TIER_NAMES[tier],
    trialSchool: trialSchool,
    clears: ds.clears[id],
    maxRuns: DAILY_DUNGEON_MAX_RUNS,
    energySpent: enRes.spent,
    reward: Object.assign({}, rw)
  };
}

export function formatDungeonRewardLabel(rw) {
  if (!rw) return '';
  const parts = [];
  if (rw.essence && rw.essenceSchool) {
    const ed = CODEX_ESSENCE_DEFS[rw.essenceSchool];
    parts.push((ed ? ed.name : '비전 정수') + ' ' + rw.essence);
  }
  if (rw.coins) parts.push('엽전 ' + rw.coins.toLocaleString());
  if (rw.ink) parts.push('먹묵 ' + rw.ink);
  if (rw.steel) parts.push('백련철 ' + rw.steel);
  if (rw.jade) parts.push('영옥 ' + rw.jade);
  return parts.join(' · ');
}

export function relicEngraveLv(save, relicId) {
  if (!save || !save.relics || !save.relics.engrave || !relicId) return 0;
  return Math.max(0, Math.min(RELIC_ENGRAVE_MAX, Number(save.relics.engrave[relicId] || 0) | 0));
}

export function relicEngraveCost(currentLv) {
  const idx = Math.max(0, Math.floor(Number(currentLv || 0)));
  return RELIC_ENGRAVE_COSTS[idx] || null;
}

export function engraveRelic(save, relicId) {
  if (!save || !save.relics || !save.relics.owned || !save.relics.owned[relicId]) {
    return { ok: false, reason: 'not_owned' };
  }
  ensureDungeonState(save, '');
  const lv = relicEngraveLv(save, relicId);
  const cost = relicEngraveCost(lv);
  if (!cost) return { ok: false, reason: 'max_level', lv: lv };
  if ((save.jade || 0) < cost.jade || (save.coins || 0) < cost.coins) {
    return { ok: false, reason: 'insufficient', cost: cost, lv: lv };
  }
  save.jade -= cost.jade;
  save.coins -= cost.coins;
  save.relics.engrave[relicId] = lv + 1;
  return { ok: true, lv: lv + 1, cost: cost, jade: save.jade, coins: save.coins };
}

export function equippedRelicEngraveAtkBonus(save) {
  if (!save || !save.relics || !Array.isArray(save.relics.equipped)) return 0;
  let sumLv = 0;
  for (let i = 0; i < save.relics.equipped.length; i++) {
    sumLv += relicEngraveLv(save, save.relics.equipped[i]);
  }
  return +(sumLv * 0.03).toFixed(4);
}
