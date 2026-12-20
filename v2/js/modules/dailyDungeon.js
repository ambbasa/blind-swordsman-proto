/* v2/js/modules/dailyDungeon.js — 심안: 묵검 v471 일일 비경 4종(장 클리어 순차 해금 · 던전별 개별 1~8단계) */

import { CODEX_ESSENCE_DEFS, ensureCodexEssence } from '../meta.js';
import { syncEnergy, consumeEnergyOnClear, nextEnergyRegenMs, energyMaxFor } from './energySystem.js?v=v552';

export const DAILY_DUNGEON_MAX_RUNS = 2;
export const DAILY_DUNGEON_SECOND_COST = 10; /* 1회차 무료, 2회차 클리어 시 기력 -10 */
export const DAILY_DUNGEON_TIME_SEC = 90;
export const DUNGEON_MAX_STEP = 8;

export const DUNGEON_TIER_NAMES = Object.freeze(['1단계', '2단계', '3단계', '4단계', '5단계', '6단계', '7단계', '8단계']);
export const DUNGEON_TIER_STAGES = Object.freeze([2, 4, 6, 8, 10, 12, 14, 16]);
export const TRIAL_WEEKDAY_SCHOOLS = Object.freeze({
  1: 'flash',  /* 월 */
  2: 'flame',  /* 화 */
  3: 'frost',  /* 수 */
  4: 'poison', /* 목 */
  5: 'shadow'  /* 금 */
});
export const TRIAL_ALL_SCHOOLS = Object.freeze(['flash', 'flame', 'frost', 'poison', 'shadow']);
const WEEKDAY_KR = Object.freeze(['일', '월', '화', '수', '목', '금', '토']);

/* 일반 장 클리어 순차 해금: 도깨비 금고(2장) → 사방 비전각(4장) → 먹샘 화로(6장) → 옛 영옥 서고(8장) */
export const DAILY_DUNGEONS = Object.freeze([
  Object.freeze({
    id: 'vault',
    name: '도깨비 금고',
    unlockStage: 2,
    sub: '90초 보스 결전 · 엽전 집중 수급',
    useHint: '5대 기량 단련 · 기력 보충',
    rewards: Object.freeze([
      { coins: 400,  ink: 0, steel: 0, jade: 0 },
      { coins: 580,  ink: 0, steel: 0, jade: 0 },
      { coins: 780,  ink: 0, steel: 0, jade: 0 },
      { coins: 1000, ink: 0, steel: 0, jade: 0 },
      { coins: 1250, ink: 0, steel: 0, jade: 0 },
      { coins: 1520, ink: 0, steel: 0, jade: 0 },
      { coins: 1820, ink: 0, steel: 0, jade: 0 },
      { coins: 2150, ink: 0, steel: 0, jade: 0 }
    ])
  }),
  Object.freeze({
    id: 'trial',
    name: '사방 비전각',
    unlockStage: 4,
    sub: '매일 5대 유파 자유 선택 · 오늘의 추천 유파 정수 +25%',
    useHint: '5대 비전서 전용 재화 단독 수급처',
    rewards: Object.freeze([
      { coins: 90,  ink: 0, steel: 0, jade: 0, essence: 2 },
      { coins: 130, ink: 0, steel: 0, jade: 0, essence: 3 },
      { coins: 180, ink: 0, steel: 0, jade: 0, essence: 4 },
      { coins: 230, ink: 0, steel: 0, jade: 0, essence: 5 },
      { coins: 290, ink: 0, steel: 0, jade: 0, essence: 7 },
      { coins: 350, ink: 0, steel: 0, jade: 0, essence: 8 },
      { coins: 420, ink: 0, steel: 0, jade: 0, essence: 10 },
      { coins: 500, ink: 0, steel: 0, jade: 0, essence: 12 }
    ])
  }),
  Object.freeze({
    id: 'furnace',
    name: '먹샘 화로',
    unlockStage: 6,
    sub: '90초 보스 결전 · 먹묵 및 백련철 수급',
    useHint: '무구 초월 연성(6~10단) · 비전서 공용 먹묵',
    rewards: Object.freeze([
      { coins: 110, ink: 5,  steel: 1,  jade: 0 },
      { coins: 160, ink: 8,  steel: 2,  jade: 0 },
      { coins: 210, ink: 11, steel: 3,  jade: 0 },
      { coins: 270, ink: 14, steel: 4,  jade: 0 },
      { coins: 330, ink: 18, steel: 5,  jade: 0 },
      { coins: 400, ink: 22, steel: 6,  jade: 0 },
      { coins: 480, ink: 26, steel: 8,  jade: 0 },
      { coins: 560, ink: 30, steel: 10, jade: 0 }
    ])
  }),
  Object.freeze({
    id: 'archive',
    name: '옛 영옥 서고',
    unlockStage: 8,
    sub: '90초 보스 결전 · 영옥 조각 수급',
    useHint: '유물 각인 강화(+1~+5단) 전용 재료',
    rewards: Object.freeze([
      { coins: 140, ink: 0, steel: 0, jade: 1 },
      { coins: 200, ink: 0, steel: 0, jade: 2 },
      { coins: 270, ink: 0, steel: 0, jade: 3 },
      { coins: 340, ink: 0, steel: 0, jade: 4 },
      { coins: 420, ink: 0, steel: 0, jade: 5 },
      { coins: 510, ink: 0, steel: 0, jade: 6 },
      { coins: 610, ink: 0, steel: 0, jade: 8 },
      { coins: 720, ink: 0, steel: 0, jade: 10 }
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

export const TRIAL_FEATURED_BONUS = 0.25;

export function trialScheduleForDate(dateKey) {
  const wd = weekdayOfDateKey(dateKey);
  const isWeekend = wd === 0 || wd === 6;
  const featured = TRIAL_WEEKDAY_SCHOOLS[wd] || null;
  return {
    weekday: wd,
    weekdayLabel: WEEKDAY_KR[wd] || '월',
    isWeekend: isWeekend,
    featuredSchool: featured,
    allowedSchools: TRIAL_ALL_SCHOOLS,
    defaultSchool: featured || 'flash'
  };
}

export function isTrialSchoolFeatured(dateKey, schoolId) {
  const sched = trialScheduleForDate(dateKey);
  return sched.isWeekend || (!!sched.featuredSchool && sched.featuredSchool === schoolId);
}

export function resolveTrialSchool(dateKey, requestedSchool) {
  const sched = trialScheduleForDate(dateKey);
  if (requestedSchool && TRIAL_ALL_SCHOOLS.indexOf(requestedSchool) >= 0) {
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

export function isDungeonUnlocked(save, id) {
  const def = dungeonDef(id);
  if (!def) return false;
  const req = def.unlockStage || 0;
  if (req <= 0) return true;
  if (!save) return false;
  const st = Number(save.stage || 1) | 0;
  if (st > req) return true;
  if (save.stars && Number(save.stars[req] || 0) > 0) return true;
  return false;
}

export function newDailyDungeonState(dateKey) {
  return {
    date: String(dateKey || ''),
    clears: { vault: 0, trial: 0, furnace: 0, archive: 0 },
    maxStep: { vault: 0, trial: 0, furnace: 0, archive: 0 },
    stepSel: { vault: 1, trial: 1, furnace: 1, archive: 1 }
  };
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
  const ds = save.dailyDungeon;
  if (!ds.clears || typeof ds.clears !== 'object') ds.clears = { vault: 0, trial: 0, furnace: 0, archive: 0 };
  if (!ds.maxStep || typeof ds.maxStep !== 'object') ds.maxStep = { vault: 0, trial: 0, furnace: 0, archive: 0 };
  if (!ds.stepSel || typeof ds.stepSel !== 'object') ds.stepSel = { vault: 1, trial: 1, furnace: 1, archive: 1 };
  ['vault', 'trial', 'furnace', 'archive'].forEach((k) => {
    if (ds.clears[k] == null) ds.clears[k] = 0;
    if (ds.maxStep[k] == null) ds.maxStep[k] = 0;
    if (ds.stepSel[k] == null) ds.stepSel[k] = 1;
  });
  /* 자정 리셋 시 일일 횟수(clears)만 초기화하고 던전별 해금 단계(maxStep)와 선택 단계(stepSel)는 유지 */
  if (dk && ds.date !== dk) {
    ds.date = dk;
    ds.clears = { vault: 0, trial: 0, furnace: 0, archive: 0 };
  }
  return ds;
}

/* 던전별 해금된 최고 도전 가능 단계 (1~8, 직전 단계 클리어 시 다음 단계 해금) */
export function dungeonUnlockedStep(save, id) {
  const ds = ensureDungeonState(save, '');
  const cleared = Math.max(0, Math.min(DUNGEON_MAX_STEP, Number((ds.maxStep && ds.maxStep[id]) || 0) | 0));
  return Math.max(1, Math.min(DUNGEON_MAX_STEP, cleared + 1));
}

export function dungeonSelectedStep(save, id) {
  const ds = ensureDungeonState(save, '');
  const maxOpen = dungeonUnlockedStep(save, id);
  const sel = Math.max(1, Number((ds.stepSel && ds.stepSel[id]) || 1) | 0);
  return Math.min(maxOpen, sel);
}

export function setDungeonSelectedStep(save, id, step) {
  const ds = ensureDungeonState(save, '');
  const maxOpen = dungeonUnlockedStep(save, id);
  const clamped = Math.max(1, Math.min(maxOpen, Number(step || 1) | 0));
  ds.stepSel[id] = clamped;
  return clamped;
}

export function dungeonTierForSave(save) {
  const st = Math.max(1, Number((save && save.stage) || 1) | 0);
  return Math.max(0, Math.min(DUNGEON_MAX_STEP - 1, Math.floor((st - 1) / 2)));
}

export function resolveDungeonTier(save, id, requestedTier) {
  const maxOpenIdx = dungeonUnlockedStep(save, id) - 1;
  if (requestedTier == null || requestedTier === '') {
    return dungeonSelectedStep(save, id) - 1;
  }
  return Math.max(0, Math.min(maxOpenIdx, Number(requestedTier) | 0));
}

export function dungeonRewardsFor(id, tierIdx, trialSchool, dateKey) {
  const def = dungeonDef(id);
  if (!def) return null;
  const idx = Math.max(0, Math.min(def.rewards.length - 1, tierIdx | 0));
  const base = Object.assign({}, def.rewards[idx]);
  if (id === 'trial') {
    const sc = trialSchool || 'flash';
    base.essenceSchool = sc;
    if (dateKey && isTrialSchoolFeatured(dateKey, sc) && base.essence) {
      base.essence = Math.max(base.essence + 1, Math.round(base.essence * (1 + TRIAL_FEATURED_BONUS)));
      base.featuredBonus = true;
    }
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
  if (!isDungeonUnlocked(save, id)) {
    return { ok: false, reason: 'locked', unlockStage: def.unlockStage, cost: 0, clears: 0, maxRuns: DAILY_DUNGEON_MAX_RUNS };
  }
  const clears = dungeonClearsToday(save, id, dateKey);
  const cost = dungeonCostForNextRun(save, id, dateKey);
  const e = syncEnergy(save, nowMs, dateKey);
  if (cost === null) {
    return { ok: false, reason: 'limit', cost: 0, clears: clears, maxRuns: DAILY_DUNGEON_MAX_RUNS, cur: e.cur, max: energyMaxFor(save), nextMs: 0 };
  }
  const o = opts || {};
  const tier = resolveDungeonTier(save, id, o.tier);
  const trialSchool = id === 'trial' ? resolveTrialSchool(dateKey, o.trialSchool) : null;
  const ok = cost === 0 || e.cur >= cost;
  return {
    ok: ok,
    reason: ok ? null : 'energy',
    cost: cost,
    clears: clears,
    maxRuns: DAILY_DUNGEON_MAX_RUNS,
    cur: e.cur,
    max: energyMaxFor(save),
    nextMs: ok ? 0 : nextEnergyRegenMs(save, nowMs, dateKey),
    tier: tier,
    step: tier + 1,
    stageNo: DUNGEON_TIER_STAGES[tier],
    trialSchool: trialSchool
  };
}

export function completeDailyDungeon(save, id, nowMs, dateKey, opts) {
  const def = dungeonDef(id);
  if (!def || !save || !isDungeonUnlocked(save, id)) return null;
  const ds = ensureDungeonState(save, dateKey);
  const clears = Math.max(0, Number(ds.clears[id] || 0) | 0);
  if (clears >= DAILY_DUNGEON_MAX_RUNS) return null;
  const o = opts || {};
  const cost = clears === 0 ? 0 : DAILY_DUNGEON_SECOND_COST;
  const enRes = consumeEnergyOnClear(save, { dailyDungeon: id, dungeonEnergyCost: cost }, nowMs, dateKey);
  const tier = resolveDungeonTier(save, id, o.tier);
  const step = tier + 1;
  const trialSchool = id === 'trial' ? resolveTrialSchool(dateKey, o.trialSchool) : null;
  const rw = dungeonRewardsFor(id, tier, trialSchool, dateKey);
  ds.clears[id] = clears + 1;
  if (step > (ds.maxStep[id] || 0)) {
    ds.maxStep[id] = Math.min(DUNGEON_MAX_STEP, step);
    ds.stepSel[id] = Math.min(DUNGEON_MAX_STEP, step + 1);
  }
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
    step: step,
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
