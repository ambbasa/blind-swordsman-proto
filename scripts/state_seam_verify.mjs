#!/usr/bin/env node
/* scripts/state_seam_verify.mjs
 * Lightweight state-space & module-seam invariant verifier + mutation tester + staleness ledger
 * Inspired by DeadInternetStudios/100x-engineer-skill (Node 18+ zero-dependency ESM).
 *
 * Modes:
 *   node scripts/state_seam_verify.mjs                 # CI/release gate: verify invariants + ledger freshness
 *   node scripts/state_seam_verify.mjs --mutate        # Verify invariants + prove all planted bugs are caught
 *   node scripts/state_seam_verify.mjs --update-ledger # Run verify + mutate; if 100% pass, update verify/ledger.tsv
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ENERGY_MAX,
  ENERGY_REGEN_MS,
  ENERGY_CAMPAIGN_COST,
  ENERGY_SHOP_MAX_DAILY,
  ENERGY_SHOP_GAIN,
  ENERGY_SHOP_COSTS,
  newEnergyState,
  syncEnergy,
  consumeEnergyOnClear,
  grantEnergy,
  buyEnergyWithCoins
} from '../v2/js/modules/energySystem.js';

import {
  DAILY_DUNGEONS,
  DAILY_DUNGEON_MAX_RUNS,
  DAILY_DUNGEON_SECOND_COST,
  DUNGEON_MAX_STEP,
  TRIAL_WEEKDAY_SCHOOLS,
  TRIAL_ALL_SCHOOLS,
  RELIC_ENGRAVE_MAX,
  trialScheduleForDate,
  resolveTrialSchool,
  isDungeonUnlocked,
  ensureDungeonState,
  dungeonUnlockedStep,
  dungeonSelectedStep,
  setDungeonSelectedStep,
  resolveDungeonTier,
  canEnterDailyDungeon,
  completeDailyDungeon,
  relicEngraveLv,
  engraveRelic
} from '../v2/js/modules/dailyDungeon.js';

import {
  DUNGEON_LOADOUT_SKILLS,
  DUNGEON_BOSS_PROFILES,
  tierPointBudget,
  loadoutPointsUsed,
  sanitizeLoadout,
  recommendedLoadoutFor,
  getSavedLoadout,
  saveDungeonLoadout,
  initDailyDungeonRun,
  applyDailyDungeonLoadout,
  applyDungeonBossOverride
} from '../v2/js/modules/dungeonLoadout.js';

import {
  CODEX_TREE_SCHOOLS,
  codexNodeLv,
  codexNodeCost,
  codexTreeBonuses,
  ensureCodexEssence
} from '../v2/js/meta.js';

import {
  CODEX_PREREQ_LV,
  canUpgradeCodexNode,
  schoolTotalLv
} from '../v2/js/modules/codexSkillTree.js';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const LEDGER_PATH = path.join(ROOT, 'verify', 'ledger.tsv');

const COVERED_GROUPS = {
  energy_block: ['v2/js/modules/energySystem.js'],
  dungeon_seam: ['v2/js/modules/dailyDungeon.js', 'v2/js/modules/energySystem.js'],
  loadout_seam: ['v2/js/modules/dungeonLoadout.js', 'v2/js/modules/dailyDungeon.js'],
  codex_seam: ['v2/js/modules/codexSkillTree.js', 'v2/js/modules/dailyDungeon.js', 'v2/js/meta.js']
};

function hashFiles(relPaths) {
  const h = crypto.createHash('sha256');
  for (const rel of relPaths) {
    const abs = path.join(ROOT, rel);
    const raw = fs.readFileSync(abs, 'utf8');
    /* Normalize cache-busting ?v=vNNN query tags so pure version bumps do not trigger false staleness */
    const normalized = raw.replace(/\?v=v\d+/g, '?v=vNORM');
    h.update(rel + '\0' + normalized + '\0');
  }
  return h.digest('hex').slice(0, 16);
}

function makeCounterexample(propId, detail, trace) {
  return { ok: false, propId, detail, trace: trace.slice() };
}

/* ============================================================================
 * 1. ENERGY BLOCK — Bounded state-space exploration (deterministic seeded walk + edge matrix)
 * ============================================================================ */
function verifyEnergyBlock(mutant = null) {
  let states = 0;
  const BASE_T = 1765152000000; /* 2025-12-08 00:00:00 UTC */
  const DAYS = ['2026-12-08', '2026-12-09', '2026-12-10'];

  const checkInvariants = (save, prev, action, trace) => {
    states++;
    const e = save.energy;
    /* E1_non_negative */
    if (!Number.isFinite(e.cur) || e.cur < 0 || !Number.isFinite(save.coins) || save.coins < 0 || e.boughtCount < 0) {
      return makeCounterexample('E1_non_negative', `Invalid values cur=${e.cur} coins=${save.coins} bought=${e.boughtCount}`, trace);
    }
    /* E2_regen_cap_and_overcap_preserved */
    if (action.kind === 'regen') {
      if (prev.cur <= ENERGY_MAX && e.cur > ENERGY_MAX) {
        return makeCounterexample('E2_regen_cap_and_overcap_preserved', `Natural regen exceeded cap: ${prev.cur} -> ${e.cur}`, trace);
      }
      if (prev.cur > ENERGY_MAX && e.cur < prev.cur) {
        return makeCounterexample('E2_regen_cap_and_overcap_preserved', `Overcap energy clamped down on sync: ${prev.cur} -> ${e.cur}`, trace);
      }
    }
    /* E3_shop_daily_limit_and_cost */
    if (e.boughtCount > ENERGY_SHOP_MAX_DAILY) {
      return makeCounterexample('E3_shop_daily_limit_and_cost', `boughtCount=${e.boughtCount} > ${ENERGY_SHOP_MAX_DAILY}`, trace);
    }
    if (action.kind === 'buy' && action.res && action.res.ok) {
      const expectedCost = ENERGY_SHOP_COSTS[prev.boughtCount];
      if (prev.coins - save.coins !== expectedCost || e.cur - prev.cur !== ENERGY_SHOP_GAIN) {
        return makeCounterexample('E3_shop_daily_limit_and_cost', `Shop delta mismatch: coins -${prev.coins - save.coins} (exp ${expectedCost}), cur +${e.cur - prev.cur}`, trace);
      }
    }
    if (action.kind === 'rollover' && e.boughtCount !== 0) {
      return makeCounterexample('E3_shop_daily_limit_and_cost', `boughtCount not reset on date rollover: ${e.boughtCount}`, trace);
    }
    /* E4_clear_cost_and_regen_anchor */
    if (action.kind === 'clear') {
      const expSpent = Math.min(prev.cur, ENERGY_CAMPAIGN_COST);
      if (action.res.spent !== expSpent || e.cur !== Math.max(0, prev.cur - ENERGY_CAMPAIGN_COST)) {
        return makeCounterexample('E4_clear_cost_and_regen_anchor', `Clear cost mismatch: prev=${prev.cur} cur=${e.cur} spent=${action.res.spent}`, trace);
      }
      if (prev.cur >= ENERGY_MAX && e.cur < ENERGY_MAX && e.updatedAt !== action.now) {
        return makeCounterexample('E4_clear_cost_and_regen_anchor', `Regen anchor not reset on drop below cap: updatedAt=${e.updatedAt} now=${action.now}`, trace);
      }
    }
    return null;
  };

  /* Deterministic multi-trace exploration covering overcap, exhaustion, clock skew, shop limits, midnight rollover */
  const scenarios = [
    [
      { op: 'clear' }, { op: 'clear' }, { op: 'clear' }, { op: 'clear' }, { op: 'clear' }, { op: 'clear' },
      { op: 'clear' }, /* attempt at 0 energy */
      { op: 'regen', dt: ENERGY_REGEN_MS * 3 },
      { op: 'regen', dt: -60000 }, /* clock backwards */
      { op: 'regen', dt: ENERGY_REGEN_MS * 40 }, /* exceed cap */
      { op: 'grant', amt: 10 }, /* overcap 40 */
      { op: 'regen', dt: ENERGY_REGEN_MS * 2 }, /* overcap preserved */
      { op: 'clear' }, { op: 'clear' }, { op: 'clear' } /* drop below cap */
    ],
    [
      { op: 'buy' }, { op: 'buy' }, { op: 'buy' }, /* 3rd buy must fail */
      { op: 'rollover', dayIdx: 1 },
      { op: 'buy' }, /* succeeds after midnight */
      { op: 'clear' },
      { op: 'regen', dt: ENERGY_REGEN_MS },
      { op: 'rollover', dayIdx: 2 },
      { op: 'buy' }
    ],
    [
      { op: 'drain_coins' },
      { op: 'buy' }, /* fail: insufficient coins */
      { op: 'grant', amt: 5 },
      { op: 'clear' },
      { op: 'regen', dt: ENERGY_REGEN_MS * 15 }
    ]
  ];

  for (let sIdx = 0; sIdx < scenarios.length; sIdx++) {
    let now = BASE_T;
    let dayIdx = 0;
    const save = { coins: 1500, energy: newEnergyState(now, DAYS[0]) };
    const trace = [`init(cur=${save.energy.cur}, coins=${save.coins}, day=${DAYS[0]})`];

    for (const step of scenarios[sIdx]) {
      const prev = { cur: save.energy.cur, coins: save.coins, boughtCount: save.energy.boughtCount, updatedAt: save.energy.updatedAt };
      let action = { kind: step.op, now };

      if (step.op === 'clear') {
        const res = consumeEnergyOnClear(save, { stage: 1 }, now, DAYS[dayIdx]);
        if (mutant === 'E1_non_negative') save.energy.cur -= 100;
        if (mutant === 'E4_clear_cost_and_regen_anchor' && prev.cur >= ENERGY_MAX && save.energy.cur < ENERGY_MAX) {
          save.energy.updatedAt = now - 999999;
        }
        action.res = res;
        trace.push(`clear() -> cur=${save.energy.cur}, spent=${res.spent}`);
      } else if (step.op === 'regen') {
        now += step.dt;
        action.now = now;
        syncEnergy(save, now, DAYS[dayIdx]);
        if (mutant === 'E2_regen_cap_and_overcap_preserved' && prev.cur > ENERGY_MAX) {
          save.energy.cur = ENERGY_MAX;
        }
        trace.push(`regen(dt=${step.dt}) -> cur=${save.energy.cur}`);
      } else if (step.op === 'grant') {
        grantEnergy(save, step.amt, now, DAYS[dayIdx]);
        trace.push(`grant(${step.amt}) -> cur=${save.energy.cur}`);
      } else if (step.op === 'buy') {
        const res = buyEnergyWithCoins(save, now, DAYS[dayIdx]);
        if (mutant === 'E3_shop_daily_limit_and_cost' && !res.ok && prev.boughtCount >= ENERGY_SHOP_MAX_DAILY) {
          save.energy.boughtCount += 1;
        }
        action.res = res;
        trace.push(`buy() -> ok=${res.ok}, bought=${save.energy.boughtCount}, coins=${save.coins}`);
      } else if (step.op === 'rollover') {
        dayIdx = step.dayIdx;
        now += 24 * 60 * 60 * 1000;
        action.now = now;
        syncEnergy(save, now, DAYS[dayIdx]);
        trace.push(`rollover(${DAYS[dayIdx]}) -> bought=${save.energy.boughtCount}`);
      } else if (step.op === 'drain_coins') {
        save.coins = 100;
        trace.push('drain_coins(100)');
      }

      const fail = checkInvariants(save, prev, action, trace);
      if (fail) return { ...fail, states };
    }
  }
  return { ok: true, states };
}

/* ============================================================================
 * 2. DAILY DUNGEON ↔ ENERGY SEAM
 * ============================================================================ */
function verifyDungeonSeam(mutant = null) {
  let states = 0;
  const NOW = 1765152000000;
  /* 2026-12-07 is Monday .. 2026-12-13 is Sunday */
  const WEEK_DATES = [
    { dk: '2026-12-07', wd: 1, expected: 'flash' },
    { dk: '2026-12-08', wd: 2, expected: 'flame' },
    { dk: '2026-12-09', wd: 3, expected: 'frost' },
    { dk: '2026-12-10', wd: 4, expected: 'poison' },
    { dk: '2026-12-11', wd: 5, expected: 'shadow' },
    { dk: '2026-12-12', wd: 6, expected: 'weekend' },
    { dk: '2026-12-13', wd: 0, expected: 'weekend' }
  ];

  /* D1_stage_unlock_gate: check every dungeon at stages 1..9 */
  for (const def of DAILY_DUNGEONS) {
    for (let st = 1; st <= 9; st++) {
      states++;
      const save = { stage: st, stars: {}, coins: 0, ink: 0, steel: 0, jade: 0, energy: newEnergyState(NOW, '2026-12-08') };
      const unlocked = isDungeonUnlocked(save, def.id);
      const shouldUnlock = st > def.unlockStage;
      const trace = [`stage=${st}`, `dungeon=${def.id}`, `unlockStage=${def.unlockStage}`];
      if (unlocked !== shouldUnlock) {
        return { ...makeCounterexample('D1_stage_unlock_gate', `isDungeonUnlocked=${unlocked}, exp=${shouldUnlock}`, trace), states };
      }
      const enter = canEnterDailyDungeon(save, def.id, NOW, '2026-12-08');
      let comp = completeDailyDungeon(save, def.id, NOW, '2026-12-08');
      if (mutant === 'D1_stage_unlock_gate' && !shouldUnlock) {
        comp = { id: def.id, fake: true };
      }
      if (!shouldUnlock && (enter.ok || enter.reason !== 'locked' || comp !== null)) {
        return { ...makeCounterexample('D1_stage_unlock_gate', `Locked dungeon bypassed: enter=${JSON.stringify(enter)} comp=${!!comp}`, trace), states };
      }
    }
  }

  /* D2 + D3 + D4: Multi-day progression across all 4 dungeons */
  const save = {
    stage: 10,
    stars: {},
    coins: 0,
    ink: 0,
    steel: 0,
    jade: 0,
    energy: newEnergyState(NOW, WEEK_DATES[0].dk)
  };
  const trace = ['init(stage=10, energy=30)'];

  for (let dIdx = 0; dIdx < 5; dIdx++) {
    const dk = WEEK_DATES[dIdx].dk;
    const prevMax = {};
    for (const def of DAILY_DUNGEONS) prevMax[def.id] = (save.dailyDungeon && save.dailyDungeon.maxStep[def.id]) || 0;

    const ds = ensureDungeonState(save, dk);
    if (mutant === 'D3_midnight_preserves_maxStep' && dIdx > 0) {
      ds.maxStep.vault = 0;
    }
    trace.push(`day(${dk})`);
    states++;

    /* D3_midnight_preserves_maxStep */
    for (const def of DAILY_DUNGEONS) {
      if (dIdx > 0 && ds.clears[def.id] !== 0) {
        return { ...makeCounterexample('D3_midnight_preserves_maxStep', `clears[${def.id}]=${ds.clears[def.id]} after rollover`, trace), states };
      }
      if (ds.maxStep[def.id] < prevMax[def.id]) {
        return { ...makeCounterexample('D3_midnight_preserves_maxStep', `maxStep[${def.id}] regressed ${prevMax[def.id]} -> ${ds.maxStep[def.id]}`, trace), states };
      }
    }

    /* Reset energy to full each day to test all 4 dungeons */
    save.energy.cur = ENERGY_MAX;

    for (const def of DAILY_DUNGEONS) {
      /* Try requesting unreached step 8 -> must clamp to dungeonUnlockedStep */
      const openBefore = dungeonUnlockedStep(save, def.id);
      const clampedTier = resolveDungeonTier(save, def.id, 7);
      let clampedStep = setDungeonSelectedStep(save, def.id, 8);
      if (mutant === 'D4_step_progression_clamped' && openBefore < DUNGEON_MAX_STEP) {
        clampedStep = 8;
      }
      states++;
      if (clampedTier !== openBefore - 1 || clampedStep !== openBefore) {
        return { ...makeCounterexample('D4_step_progression_clamped', `Unreached step not clamped: open=${openBefore}, tier=${clampedTier}, sel=${clampedStep}`, trace), states };
      }

      /* 1st run: free (cost 0) */
      const c1 = canEnterDailyDungeon(save, def.id, NOW, dk);
      const enBefore1 = save.energy.cur;
      const r1 = completeDailyDungeon(save, def.id, NOW, dk);
      states++;
      if (!c1.ok || c1.cost !== 0 || !r1 || r1.energySpent !== 0 || save.energy.cur !== enBefore1) {
        return { ...makeCounterexample('D2_daily_limit_and_second_run_energy', `1st run should be free: c1=${JSON.stringify(c1)}, spent=${r1 && r1.energySpent}`, trace), states };
      }

      /* 2nd run: cost 10 */
      const c2 = canEnterDailyDungeon(save, def.id, NOW, dk);
      const enBefore2 = save.energy.cur;
      const r2 = completeDailyDungeon(save, def.id, NOW, dk);
      let spent2 = r2 ? r2.energySpent : -1;
      if (mutant === 'D2_daily_limit_and_second_run_energy') spent2 = 0;
      states++;
      if (!c2.ok || c2.cost !== DAILY_DUNGEON_SECOND_COST || !r2 || spent2 !== DAILY_DUNGEON_SECOND_COST || save.energy.cur !== Math.max(0, enBefore2 - DAILY_DUNGEON_SECOND_COST)) {
        return { ...makeCounterexample('D2_daily_limit_and_second_run_energy', `2nd run cost mismatch: c2.cost=${c2.cost}, spent=${spent2}`, trace), states };
      }

      /* 3rd run: blocked by daily limit */
      const c3 = canEnterDailyDungeon(save, def.id, NOW, dk);
      const r3 = completeDailyDungeon(save, def.id, NOW, dk);
      states++;
      if (c3.ok || c3.reason !== 'limit' || r3 !== null) {
        return { ...makeCounterexample('D2_daily_limit_and_second_run_energy', `3rd run not blocked: c3=${JSON.stringify(c3)} r3=${!!r3}`, trace), states };
      }

      /* Verify selected step stays within [1, unlockedStep] <= 8 */
      const selAfter = dungeonSelectedStep(save, def.id);
      const openAfter = dungeonUnlockedStep(save, def.id);
      if (selAfter < 1 || selAfter > openAfter || openAfter > DUNGEON_MAX_STEP) {
        return { ...makeCounterexample('D4_step_progression_clamped', `Post-clear step out of range: sel=${selAfter} open=${openAfter}`, trace), states };
      }
      /* Refill energy for next dungeon in same day */
      save.energy.cur = ENERGY_MAX;
    }
  }

  /* D5_trial_weekday_schedule */
  for (const wd of WEEK_DATES) {
    const sched = trialScheduleForDate(wd.dk);
    for (const req of TRIAL_ALL_SCHOOLS) {
      states++;
      let resolved = resolveTrialSchool(wd.dk, req);
      if (mutant === 'D5_trial_weekday_schedule' && !sched.isWeekend && req !== wd.expected) {
        resolved = req;
      }
      const traceD5 = [`date=${wd.dk}`, `req=${req}`, `resolved=${resolved}`];
      if (!sched.isWeekend && resolved !== wd.expected) {
        return { ...makeCounterexample('D5_trial_weekday_schedule', `Weekday ${wd.dk} allowed ${resolved} instead of ${wd.expected}`, traceD5), states };
      }
      if (sched.isWeekend && resolved !== req) {
        return { ...makeCounterexample('D5_trial_weekday_schedule', `Weekend ${wd.dk} rejected ${req} -> ${resolved}`, traceD5), states };
      }
    }
  }

  /* D6_relic_engrave_bounds */
  const rSave = { coins: 10000, jade: 100, relics: { owned: { jade_bell: true }, equipped: ['jade_bell'], engrave: {} } };
  const unowned = engraveRelic(rSave, 'not_owned_relic');
  states++;
  if (unowned.ok) {
    return { ...makeCounterexample('D6_relic_engrave_bounds', 'Unowned relic engrave succeeded', ['engrave(not_owned_relic)']), states };
  }
  for (let i = 0; i < RELIC_ENGRAVE_MAX + 2; i++) {
    states++;
    const res = engraveRelic(rSave, 'jade_bell');
    if (mutant === 'D6_relic_engrave_bounds' && i === RELIC_ENGRAVE_MAX) {
      rSave.relics.engrave.jade_bell = RELIC_ENGRAVE_MAX + 1;
    }
    const lv = relicEngraveLv(rSave, 'jade_bell');
    if (rSave.coins < 0 || rSave.jade < 0 || rSave.relics.engrave.jade_bell > RELIC_ENGRAVE_MAX || lv > RELIC_ENGRAVE_MAX) {
      return { ...makeCounterexample('D6_relic_engrave_bounds', `Engrave bounds violated at step ${i}: lv=${rSave.relics.engrave.jade_bell}, coins=${rSave.coins}, jade=${rSave.jade}`, [`engrave#${i}`]), states };
    }
    if (i >= RELIC_ENGRAVE_MAX && res.ok) {
      return { ...makeCounterexample('D6_relic_engrave_bounds', `Engrave succeeded past max level ${RELIC_ENGRAVE_MAX}`, [`engrave#${i}`]), states };
    }
  }

  return { ok: true, states };
}

/* ============================================================================
 * 3. LOADOUT ↔ DUNGEON ↔ GETTER-ONLY RT SEAM
 * ============================================================================ */
function verifyLoadoutSeam(mutant = null) {
  let states = 0;
  const bossKeys = Object.keys(DUNGEON_BOSS_PROFILES);
  const maxById = Object.fromEntries(DUNGEON_LOADOUT_SKILLS.map((s) => [s.id, s.maxLv || 5]));

  /* L1_budget_and_maxLv_cap + L2_recommended_valid */
  for (const bk of bossKeys) {
    for (let tier = 0; tier < DUNGEON_MAX_STEP; tier++) {
      states++;
      const budget = tierPointBudget(tier);
      const rec = recommendedLoadoutFor(bk, tier);
      let recUsed = loadoutPointsUsed(rec);
      if (mutant === 'L2_recommended_valid' && bk === 'vault' && tier === 0) {
        recUsed = budget + 1;
      }
      if (recUsed !== budget) {
        return { ...makeCounterexample('L2_recommended_valid', `Recommended loadout for ${bk} T${tier} used ${recUsed} != budget ${budget}`, [`boss=${bk}`, `tier=${tier}`]), states };
      }

      /* Overflow + negative + unknown skill map must be sanitized within budget & maxLv */
      const dirty = { dmg: 99, dash: 99, fire: -5, poison: 5, fakeSkill: 10 };
      const save = {};
      const clean = saveDungeonLoadout(save, bk, dirty, tier);
      if (mutant === 'L1_budget_and_maxLv_cap' && tier === 0) {
        clean.dmg = 99;
      }
      const used = loadoutPointsUsed(clean);
      if (used > budget) {
        return { ...makeCounterexample('L1_budget_and_maxLv_cap', `Sanitized loadout exceeded budget: ${used} > ${budget}`, [`boss=${bk}`, `tier=${tier}`]), states };
      }
      for (const [k, v] of Object.entries(clean)) {
        if (!maxById[k] || v < 1 || v > maxById[k]) {
          return { ...makeCounterexample('L1_budget_and_maxLv_cap', `Skill ${k}=${v} invalid or exceeds maxLv ${maxById[k]}`, [`boss=${bk}`, `tier=${tier}`]), states };
        }
      }
      const reloaded = getSavedLoadout(save, bk, tier);
      if (loadoutPointsUsed(reloaded) > budget) {
        return { ...makeCounterexample('L1_budget_and_maxLv_cap', `Reloaded loadout exceeded budget`, [`boss=${bk}`, `tier=${tier}`]), states };
      }
    }
  }

  /* L3_readonly_rt_safe: mimic game.js getter-only _rt properties (guards against v477 crash class) */
  for (const def of DAILY_DUNGEONS) {
    for (let tier = 0; tier < DUNGEON_MAX_STEP; tier++) {
      states++;
      const applied = [];
      const rt = {};
      const stateObj = { charge: 0 };
      const saveObj = { dungeonLoadouts: {} };
      const readonlyProps = {
        S: stateObj,
        save: saveObj,
        DAILY_DUNGEON_TIME_SEC: 90,
        toast: () => {},
        applyUpgrade: (k) => { applied.push(k); }
      };
      for (const [k, val] of Object.entries(readonlyProps)) {
        Object.defineProperty(rt, k, { get: () => val, enumerable: true, configurable: false });
      }
      try {
        initDailyDungeonRun(rt, { dailyDungeon: def.id, dungeonTier: tier, dungeonTrialSchool: def.id === 'trial' ? 'poison' : null });
        if (mutant === 'L3_readonly_rt_safe') {
          rt.toast = () => {}; /* reproduces v477 TypeError */
        }
        applyDailyDungeonLoadout(rt);
        const boss = { maxHp: 0, poiseMax: 0, poise: 0 };
        applyDungeonBossOverride(rt, boss, {}, 1000);
        if (!Number.isFinite(boss.maxHp) || boss.maxHp <= 0 || !Number.isFinite(boss.poiseMax) || boss.poiseMax <= 0 || rt.S.timeLeft !== 90 || rt.S.bossAt !== 0 || applied.length !== tierPointBudget(tier)) {
          return { ...makeCounterexample('L3_readonly_rt_safe', `Invalid dungeon run init: hp=${boss.maxHp}, timeLeft=${rt.S.timeLeft}, applied=${applied.length}`, [`dungeon=${def.id}`, `tier=${tier}`]), states };
        }
      } catch (err) {
        return { ...makeCounterexample('L3_readonly_rt_safe', `Getter-only rt write threw: ${err.message}`, [`dungeon=${def.id}`, `tier=${tier}`]), states };
      }
    }
  }

  return { ok: true, states };
}

/* ============================================================================
 * 4. CODEX SKILL TREE ↔ TRIAL DUNGEON ESSENCE SEAM
 * ============================================================================ */
function verifyCodexSeam(mutant = null) {
  let states = 0;
  const NOW = 1765152000000;

  /* C1_prereq_tier_gate */
  for (const sc of CODEX_TREE_SCHOOLS) {
    const save = { coins: 999999, ink: 9999, codexTree: {}, codexEssence: { flash: 999, flame: 999, frost: 999, poison: 999, shadow: 999 } };
    for (let t = 1; t < sc.nodes.length; t++) {
      states++;
      save.codexTree[sc.nodes[t - 1].id] = CODEX_PREREQ_LV - 1;
      let st = canUpgradeCodexNode(save, sc.nodes[t].id);
      if (mutant === 'C1_prereq_tier_gate' && t === 1) {
        st = { ...st, ok: true, reason: null, unlocked: true };
      }
      if (st.ok || st.unlocked || st.reason !== 'locked') {
        return { ...makeCounterexample('C1_prereq_tier_gate', `Tier ${t + 1} node ${sc.nodes[t].id} bypassed prereq lv=${CODEX_PREREQ_LV - 1}`, [`school=${sc.id}`, `node=${sc.nodes[t].id}`]), states };
      }
    }
  }

  /* C2_school_essence_isolation: earn flash essence on Monday trial -> must NOT satisfy flame/frost/poison/shadow */
  const saveIso = {
    stage: 10,
    coins: 999999,
    ink: 9999,
    steel: 0,
    jade: 0,
    energy: newEnergyState(NOW, '2026-12-07'),
    codexTree: {},
    codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 }
  };
  completeDailyDungeon(saveIso, 'trial', NOW, '2026-12-07', { tier: 0 }); /* Monday -> flash +2 */
  if (mutant === 'C2_school_essence_isolation') {
    saveIso.codexEssence.flame = saveIso.codexEssence.flash;
  }
  for (const sc of CODEX_TREE_SCHOOLS) {
    states++;
    const firstNode = sc.nodes[0].id;
    const st = canUpgradeCodexNode(saveIso, firstNode);
    if (sc.id === 'flash' && !st.ok) {
      return { ...makeCounterexample('C2_school_essence_isolation', `Flash node should be upgradeable after Monday trial: ${JSON.stringify(st)}`, ['monday_trial', 'check(flash)']), states };
    }
    if (sc.id !== 'flash' && (st.ok || st.reason !== 'essence')) {
      return { ...makeCounterexample('C2_school_essence_isolation', `Non-flash school ${sc.id} leaked essence: ok=${st.ok} reason=${st.reason}`, ['monday_trial', `check(${sc.id})`]), states };
    }
  }

  /* C3_max_level_and_bonus_monotonic */
  const saveMono = {
    coins: 999999,
    ink: 9999,
    codexTree: {},
    codexEssence: { flash: 999, flame: 999, frost: 999, poison: 999, shadow: 999 }
  };
  const essMap = ensureCodexEssence(saveMono);
  for (const sc of CODEX_TREE_SCHOOLS) {
    for (const nd of sc.nodes) {
      for (let lv = 0; lv < 6; lv++) {
        states++;
        const st = canUpgradeCodexNode(saveMono, nd.id);
        if (lv < 5) {
          if (!st.ok) {
            return { ...makeCounterexample('C3_max_level_and_bonus_monotonic', `Expected upgradeable ${nd.id} at lv=${lv}: ${JSON.stringify(st)}`, [`node=${nd.id}`, `lv=${lv}`]), states };
          }
          const prevBon = codexTreeBonuses(saveMono);
          const cost = codexNodeCost(lv);
          saveMono.coins -= cost.coins;
          saveMono.ink -= cost.ink;
          essMap[sc.id] -= cost.essence;
          saveMono.codexTree[nd.id] = codexNodeLv(saveMono, nd.id) + 1;
          const nextBon = codexTreeBonuses(saveMono);
          if (mutant === 'C3_max_level_and_bonus_monotonic' && lv === 4) {
            nextBon.critPct = NaN;
          }
          for (const [bk, bv] of Object.entries(nextBon)) {
            if (!Number.isFinite(bv) || bv < (prevBon[bk] || 0) - 1e-9) {
              return { ...makeCounterexample('C3_max_level_and_bonus_monotonic', `Bonus ${bk} regressed or NaN: ${prevBon[bk]} -> ${bv}`, [`node=${nd.id}`, `lv=${lv + 1}`]), states };
            }
          }
        } else {
          if (st.ok || st.reason !== 'max') {
            return { ...makeCounterexample('C3_max_level_and_bonus_monotonic', `Maxed node ${nd.id} not blocked: ${JSON.stringify(st)}`, [`node=${nd.id}`, 'lv=5']), states };
          }
        }
      }
    }
    const tot = schoolTotalLv(saveMono, sc);
    if (tot !== 15) {
      return { ...makeCounterexample('C3_max_level_and_bonus_monotonic', `Maxed school ${sc.id} totalLv=${tot} != 15`, [`school=${sc.id}`]), states };
    }
  }

  return { ok: true, states };
}

const PROPERTIES = [
  { id: 'E1_non_negative', group: 'energy_block', run: verifyEnergyBlock },
  { id: 'E2_regen_cap_and_overcap_preserved', group: 'energy_block', run: verifyEnergyBlock },
  { id: 'E3_shop_daily_limit_and_cost', group: 'energy_block', run: verifyEnergyBlock },
  { id: 'E4_clear_cost_and_regen_anchor', group: 'energy_block', run: verifyEnergyBlock },
  { id: 'D1_stage_unlock_gate', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'D2_daily_limit_and_second_run_energy', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'D3_midnight_preserves_maxStep', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'D4_step_progression_clamped', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'D5_trial_weekday_schedule', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'D6_relic_engrave_bounds', group: 'dungeon_seam', run: verifyDungeonSeam },
  { id: 'L1_budget_and_maxLv_cap', group: 'loadout_seam', run: verifyLoadoutSeam },
  { id: 'L2_recommended_valid', group: 'loadout_seam', run: verifyLoadoutSeam },
  { id: 'L3_readonly_rt_safe', group: 'loadout_seam', run: verifyLoadoutSeam },
  { id: 'C1_prereq_tier_gate', group: 'codex_seam', run: verifyCodexSeam },
  { id: 'C2_school_essence_isolation', group: 'codex_seam', run: verifyCodexSeam },
  { id: 'C3_max_level_and_bonus_monotonic', group: 'codex_seam', run: verifyCodexSeam }
];

function readLedger() {
  if (!fs.existsSync(LEDGER_PATH)) return null;
  const lines = fs.readFileSync(LEDGER_PATH, 'utf8').trim().split(/\r?\n/);
  const rows = new Map();
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split('\t');
    if (parts.length < 7) continue;
    rows.set(parts[0], {
      property_id: parts[0],
      module_group: parts[1],
      status: parts[2],
      mutation_killed: parts[3],
      states_explored: Number(parts[4] || 0),
      source_hash: parts[5],
      verified_at: parts[6]
    });
  }
  return rows;
}

function writeLedger(groupHashes, groupStates) {
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  const nowIso = new Date().toISOString();
  const lines = ['property_id\tmodule_group\tstatus\tmutation_killed\tstates_explored\tsource_hash\tverified_at'];
  for (const p of PROPERTIES) {
    lines.push([
      p.id,
      p.group,
      'verified',
      'yes',
      String(groupStates[p.group] || 0),
      groupHashes[p.group],
      nowIso
    ].join('\t'));
  }
  fs.writeFileSync(LEDGER_PATH, lines.join('\n') + '\n', 'utf8');
}

function main() {
  const args = new Set(process.argv.slice(2));
  const doMutate = args.has('--mutate') || args.has('--update-ledger');
  const doUpdate = args.has('--update-ledger');

  const groupHashes = {};
  for (const [g, files] of Object.entries(COVERED_GROUPS)) {
    groupHashes[g] = hashFiles(files);
  }

  /* 1. Run clean state-space & seam verification */
  const groupRunners = [
    ['energy_block', verifyEnergyBlock],
    ['dungeon_seam', verifyDungeonSeam],
    ['loadout_seam', verifyLoadoutSeam],
    ['codex_seam', verifyCodexSeam]
  ];
  const groupStates = {};
  let totalStates = 0;

  for (const [gName, runner] of groupRunners) {
    const res = runner(null);
    groupStates[gName] = res.states;
    totalStates += res.states;
    if (!res.ok) {
      console.error(`[FAIL] ${gName} :: ${res.propId}: ${res.detail}`);
      console.error('  Counterexample trace:', res.trace.join(' -> '));
      process.exit(1);
    }
  }

  /* 2. Mutation testing (prove every property catches a planted bug) */
  if (doMutate) {
    let killed = 0;
    for (const p of PROPERTIES) {
      const mRes = p.run(p.id);
      if (mRes.ok) {
        console.error(`[MUTATION SURVIVED] ${p.id} (${p.group}) did NOT fail on planted bug!`);
        process.exit(1);
      }
      if (mRes.propId !== p.id) {
        console.error(`[MUTATION MISMATCH] Planted ${p.id}, caught by ${mRes.propId}`);
        process.exit(1);
      }
      killed++;
    }
    if (doUpdate) {
      writeLedger(groupHashes, groupStates);
      console.log(`[state_seam_verify] UPDATED verify/ledger.tsv — ${PROPERTIES.length}/${PROPERTIES.length} properties verified, ${killed}/${PROPERTIES.length} mutations killed (${totalStates} states)`);
      return;
    }
    console.log(`[state_seam_verify] MUTATION PASS — ${PROPERTIES.length}/${PROPERTIES.length} properties verified, ${killed}/${PROPERTIES.length} mutations killed (${totalStates} states)`);
    return;
  }

  /* 3. CI/release gate: check verify/ledger.tsv freshness & mutation proof */
  const ledger = readLedger();
  if (!ledger) {
    console.error('[STALE LEDGER] verify/ledger.tsv is missing. Run: node scripts/state_seam_verify.mjs --update-ledger');
    process.exit(1);
  }
  const stale = [];
  for (const p of PROPERTIES) {
    const row = ledger.get(p.id);
    if (!row) {
      stale.push(`${p.id} (missing)`);
    } else if (row.status !== 'verified' || row.mutation_killed !== 'yes') {
      stale.push(`${p.id} (status=${row.status}, mutation=${row.mutation_killed})`);
    } else if (row.source_hash !== groupHashes[p.group]) {
      stale.push(`${p.id} (stale hash ${row.source_hash} != ${groupHashes[p.group]})`);
    }
  }
  if (stale.length > 0) {
    console.error(`[STALE LEDGER] ${stale.length} property proof(s) stale or unmutated:`);
    for (const s of stale.slice(0, 6)) console.error('  -', s);
    console.error('  Refresh after verifying changes: node scripts/state_seam_verify.mjs --update-ledger');
    process.exit(1);
  }

  console.log(`[state_seam_verify] PASS — ${PROPERTIES.length}/${PROPERTIES.length} seam invariants verified, ledger fresh (${totalStates} states)`);
}

main();
