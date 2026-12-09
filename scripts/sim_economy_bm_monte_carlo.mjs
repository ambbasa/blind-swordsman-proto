#!/usr/bin/env node
/* scripts/sim_economy_bm_monte_carlo.mjs
 * 100% Full-System Precision Simulator for 심안: 묵검 (v482)
 * Integrates ALL 5 growth pillars:
 *   1) 단련 (5-axis stats + Samsara caps)
 *   2) 무구 (8 swords purchase + passive/3-chain finisher + 1..10 forge/transcend)
 *   3) 유물 (10 relics purchase + 2-slot unlock@8 + combat effects + 1..5 engrave +3%/lv)
 *   4) 비전서 (5 schools × 15 nodes + school essence + codexTreeBonuses)
 *   5) 보스 인장 (bossSealBonuses)
 * Plus real organic 30-day closed-loop economy + combat progression across 4 BM cohorts.
 */
import { stageOf, actOf } from '../v2/js/modules/stages.js';
import { CFG } from '../v2/js/modules/gameConfig.js';
import { BALANCE_V049, applyBalanceV049 } from '../v2/js/modules/balance.js';
import { CHAIN_DMG_MUL } from '../v2/js/modules/freeSlash.js';
import {
  actCoinMul,
  computeCombatPower,
  stageRecommendedPower,
  statTotalSpent,
  purchaseStatUpgrade
} from '../v2/js/modules/economy.js';
import {
  STAT_DEFS,
  SWORDS,
  SWORD_FINISHERS,
  RELICS,
  FORGE_COSTS,
  CODEX_TREE_SCHOOLS,
  codexNodeLv,
  codexNodeCost,
  codexTreeBonuses,
  ensureCodexEssence,
  swordForgeLv,
  ATTENDANCE_REWARDS,
  STAR_CHESTS,
  dailyQuestsForDate
} from '../v2/js/meta.js';
import {
  DAILY_DUNGEONS,
  RELIC_ENGRAVE_COSTS,
  DAILY_DUNGEON_SECOND_COST,
  completeDailyDungeon,
  engraveRelic,
  equippedRelicEngraveAtkBonus,
  isDungeonUnlocked
} from '../v2/js/modules/dailyDungeon.js';
import {
  ENERGY_MAX,
  ENERGY_CAMPAIGN_COST,
  newEnergyState,
  buyEnergyWithCoins,
  consumeEnergyOnClear,
  grantEnergy
} from '../v2/js/modules/energySystem.js';
import { canUpgradeCodexNode } from '../v2/js/modules/codexSkillTree.js';
import { BOSS_SEALS, bossSealBonuses } from '../v2/js/modules/samsaraRanks.js';
import {
  SAMSARA_SINK_DEFS,
  isSamsaraSinkUnlocked,
  samsaraSinkLv,
  samsaraSinkCost,
  samsaraSinkBonuses,
  upgradeSamsaraSink,
  smeltSamsaraMat
} from '../v2/js/modules/samsaraSink.js';
import {
  bumpDailyProgress,
  claimAllRetentionRewards
} from '../v2/js/modules/retention.js';

applyBalanceV049(CFG);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* Exact live formula from v2/js/modules/saveHud.js:249 */
function xpNeedLive(lv) {
  const n = Math.max(1, lv | 0) - 1;
  return Math.round(6 + 6.5 * n + 1.35 * n * n);
}

const BOSS_HP_TBL = [860, 1080, 1340, 1950, 2340, 2760, 3240, 3840, 4480, 5120, 5840, 6680, 7500, 8400, 9400, 10500];
function bossMaxHp(stNo, st, hpMul = 1.0) {
  if (stNo <= BOSS_HP_TBL.length) return Math.round(BOSS_HP_TBL[stNo - 1] * hpMul);
  return Math.round(BOSS_HP_TBL[BOSS_HP_TBL.length - 1] * (st.hpScale || 1.25) * hpMul);
}

function enemyAtkScale(stNo, st) {
  if (stNo <= 16) return 1 + (stNo - 1) * 0.08;
  const dScale = (st && st.dmgScale) ? Math.min(1.6, st.dmgScale) : (1 + Math.floor((stNo - 16) / 6) * 0.12);
  return +(2.2 * dScale).toFixed(3);
}

/* Compute full real combat stats from a live save object (all 5 growth pillars) */
function extractCombatStats(save) {
  const atkLv = Math.max(0, Number(save.atkLv || 0));
  const hpLv = Math.max(0, Number(save.hpLv || 0));
  const gapLv = Math.max(0, Number(save.gapLv || 0));
  const poiseLv = Math.max(0, Number(save.poiseLv || 0));
  const coinLv = Math.max(0, Number(save.coinLv || 0));

  /* 1. Codex Tree */
  const ct = codexTreeBonuses(save);
  /* 2. Boss Seals + 2b. Late-game Samsara Sink */
  const bs = bossSealBonuses(save);
  const ss = samsaraSinkBonuses(save);
  /* 3. Sword + Forge + Finisher */
  const eqSwordId = (save.swords && save.swords.equipped) || 'muk';
  const swDef = SWORDS.find((w) => w.id === eqSwordId) || SWORDS[0];
  const flv = swordForgeLv(save, eqSwordId);
  const fin = swDef.fx && swDef.fx.finisher ? SWORD_FINISHERS[swDef.fx.finisher] : null;
  const swPassiveDmgMul = 1
    + ((swDef.fx && swDef.fx.emberMul) || 0) * 0.7
    + ((swDef.fx && swDef.fx.frostBonusMul) || 0) * 0.5
    + ((swDef.fx && swDef.fx.combo10Mul) || 0) * 0.6;
  const swBossGapAdd = (swDef.fx && swDef.fx.gapDmgMul) || 0;
  const swFinisherDmg = fin ? (fin.dmgMul || 0.35) : 0.35;
  const swInvulnAdd = (swDef.fx && swDef.fx.dashInvuln) || 0;

  /* 4. Relics (up to 2 slots) + Relic Engrave (+3%/lv per equipped relic) */
  const eqRelics = (save.relics && Array.isArray(save.relics.equipped)) ? save.relics.equipped : [];
  const hasRelic = (id) => eqRelics.includes(id);
  const engraveAtkAdd = equippedRelicEngraveAtkBonus(save);
  const relicDmgMul = 1
    + (hasRelic('needle') ? 0.20 : 0)
    + (hasRelic('oldbell') ? 0.12 : 0)
    + (hasRelic('multi_seal') ? 0.18 : 0);
  const relicMirrorOn = hasRelic('mirror'); /* 1 free block every 45s */
  const relicEchoOn = hasRelic('echo_bell'); /* +40% AoE on 3+ chain */
  const relicBloodOn = hasRelic('blood');    /* +25% dmg when hp < 50% */

  /* Combined multipliers matching saveHud.js & bossEngine.js */
  const maxHp = BALANCE_V049.hpBase + hpLv * BALANCE_V049.hpStep + (ct.hpAdd || 0) + (ss.hpAdd || 0);
  const baseAtkMul = (1 + atkLv * BALANCE_V049.atkStep + engraveAtkAdd)
    * (1 + flv * 0.06)
    * (ct.dmgMul || 1)
    * (bs.dmgMul || 1)
    * (ss.dmgMul || 1)
    * swPassiveDmgMul
    * relicDmgMul;
  const critChance = Math.min(0.65, 0.08 + (ct.critAdd || 0) + (bs.critAdd || 0) + (ss.critAdd || 0));
  const bossWeakMul = 1.85 + gapLv * 0.03 + (ct.bossGapAdd || 0) + (ss.bossGapAdd || 0) + swBossGapAdd;
  const chargeGainMul = 1 + (ct.chargeAdd || 0) + (bs.chargeAdd || 0);
  const coinBonusMul = Math.min(2.75, 1 + coinLv * 0.08 + (ct.coinAdd || 0));

  return {
    maxHp, baseAtkMul, critChance, bossWeakMul, chargeGainMul, coinBonusMul,
    swFinisherDmg, swInvulnAdd, relicMirrorOn, relicEchoOn, relicBloodOn,
    power: computeCombatPower(save),
    pillars: {
      statAtk: +(1 + atkLv * BALANCE_V049.atkStep).toFixed(2),
      forgeMul: +(1 + flv * 0.06).toFixed(2),
      engraveAtk: +(1 + engraveAtkAdd).toFixed(2),
      relicPassive: +relicDmgMul.toFixed(2),
      codexMul: +(ct.dmgMul || 1).toFixed(2),
      sealMul: +(bs.dmgMul || 1).toFixed(2),
      sinkMul: +(ss.dmgMul || 1).toFixed(2)
    }
  };
}

function simulateFullCombat(stNo, save, profile, seed, tuning = {}) {
  const st = stageOf(stNo);
  const rand = rng(seed);
  const dt = 1 / 15;
  const cs = extractCombatStats(save);

  const maxHp = cs.maxHp;
  let hp = maxHp;
  let dashCount = 1, runDmgAdd = 0, statusMul = 1.0;
  let wardMax = 0, wardHp = 0, wardCd = 0;
  let mirrorReady = cs.relicMirrorOn, mirrorCd = 0;
  let level = 1, levelUps = 0, xp = 0, charge = 0, combo = 0;
  let kills = 0, coins = 0, elapsed = 0, iframe = 0, dashCd = 0;

  const timeLimit = st.time || 240;
  const bossAt = st.bossAt || Math.round(timeLimit * 0.78);
  let bossSpawned = false, bossSpawnT = 0, bHp = 0, bossPatCd = 2.4;
  let mobCount = (st.opening && st.opening.n) || 6;
  let spawnAcc = 0;

  const baseAtkSc = enemyAtkScale(stNo, st);
  const mobAtkSc = tuning.mobAtkFn ? tuning.mobAtkFn(stNo) : baseAtkSc;
  const bossAtkSc = tuning.bossAtkFn ? tuning.bossAtkFn(stNo) : baseAtkSc;
  let bMaxHp = 0;
  const coinMul = (st.isInfinite ? Math.max(1.75, st.rewardScale || 1.75) : actCoinMul(actOf(stNo))) * (tuning.coinScale || 1.0);

  const calcEffDps = () => {
    const segs = Math.min(dashCount, profile.avgSegs);
    const critAvg = 1 + cs.critChance * 0.55;
    const base = (CFG.dashDmg + runDmgAdd) * cs.baseAtkMul * statusMul * critAvg;
    let sum = 0;
    for (let s = 0; s < segs; s++) sum += base * (CHAIN_DMG_MUL[s] || 1.85);
    if (segs >= 3) sum += base * cs.swFinisherDmg;
    return sum / profile.dashCadence;
  };
  const startDps = calcEffDps();
  let bossEntryDps = startDps;

  function levelUp() {
    level++; levelUps++;
    if (dashCount < 5 && (level === 2 || level === 4 || level === 7 || level === 10)) dashCount++;
    else if (level % 3 === 0) statusMul += 0.14;
    else if (level % 4 === 1 && wardMax < 110) { wardMax = wardMax === 0 ? 45 : (wardMax === 45 ? 75 : 110); wardHp = wardMax; }
    else runDmgAdd += 7;
    if (hp < maxHp * 0.72) hp = Math.min(maxHp, hp + Math.round(maxHp * 0.14));
  }

  const maxTicks = Math.round((timeLimit + 90) / dt);
  for (let tick = 0; tick < maxTicks; tick++) {
    elapsed += dt;
    if (iframe > 0) iframe -= dt;
    if (dashCd > 0) dashCd -= dt;
    if (wardMax > 0 && wardHp <= 0) { wardCd -= dt; if (wardCd <= 0) { wardHp = wardMax; wardCd = 14; } }
    if (cs.relicMirrorOn && !mirrorReady) { mirrorCd -= dt; if (mirrorCd <= 0) mirrorReady = true; }

    if (!bossSpawned) {
      const spMs = (st.spawn && st.spawn.ms) || 680;
      const spMax = Math.min(28, (st.spawn && st.spawn.max) || 20);
      spawnAcc += dt * 1000;
      if (spawnAcc >= spMs && mobCount < spMax) { spawnAcc -= spMs; mobCount++; }
      if (elapsed >= bossAt) {
        bossSpawned = true;
        bossSpawnT = elapsed;
        bossEntryDps = calcEffDps();
        mobCount = 0;
        bMaxHp = Math.round(bossMaxHp(stNo, st, stNo <= 16 ? (tuning.campBossHpMul || 1.0) : (tuning.samBossHpMul || 1.0)) * (1 + Math.max(0, level - 1) * (tuning.bossLvStep ?? 0.16)));
        bHp = bMaxHp;
      }
    }

    if (dashCd <= 0) {
      const segs = Math.min(dashCount, profile.avgSegs);
      const comboMul = Math.min(1.5, 1 + combo * 0.04);
      const bloodMul = (cs.relicBloodOn && hp < maxHp * 0.5) ? 1.25 : 1.0;
      const critMul = rand() < cs.critChance ? 1.55 : 1.0;
      const baseDmg = (CFG.dashDmg + runDmgAdd) * cs.baseAtkMul * bloodMul * comboMul * statusMul * critMul;
      let segTotal = 0;
      for (let s = 0; s < segs; s++) segTotal += baseDmg * (CHAIN_DMG_MUL[s] || 1.85);
      if (segs >= 3) segTotal += baseDmg * cs.swFinisherDmg; /* 3-chain sword finisher */
      if (segs >= 3 && cs.relicEchoOn) segTotal *= 1.20;     /* 여음 청 resonance */

      if (bossSpawned) {
        const weakWindow = rand() < profile.weakRate ? cs.bossWeakMul : 1.0;
        bHp -= segTotal * 0.55 * weakWindow;
        combo = Math.min(60, combo + 1);
        charge = Math.min(100, charge + 7 * cs.chargeGainMul);
        if (charge >= 100) {
          charge = 0;
          bHp -= (CFG.cleaveBossDmg + runDmgAdd * 2) * cs.baseAtkMul * 1.4;
        }
        if (bHp <= 0) {
          coins += Math.round(BALANCE_V049.bossCoin * coinMul * cs.coinBonusMul);
          return {
            win: true, failReason: null, levelUps,
            startPower: cs.power, dpsRatio: +(bossEntryDps / startDps).toFixed(2),
            bossTtk: +(elapsed - bossSpawnT).toFixed(1), elapsed: +elapsed.toFixed(1),
            hpPct: +(hp / maxHp).toFixed(2), kills, coins
          };
        }
      } else if (mobCount > 0) {
        const hitN = Math.min(mobCount, Math.max(1, Math.round(segs * profile.cleaveEff)));
        const avgMobHp = (34 + stNo * 7) * (st.hpScale || 1);
        const killN = Math.min(hitN, Math.max(1, Math.floor((segTotal * 0.85) / Math.max(20, avgMobHp))));
        mobCount = Math.max(0, mobCount - killN);
        kills += killN;
        combo = Math.min(60, combo + killN);
        xp += killN * 2;
        coins += Math.round(killN * BALANCE_V049.coinPerKill * coinMul * cs.coinBonusMul);
        charge = Math.min(100, charge + killN * 6 * cs.chargeGainMul);
        if (charge >= 100 && mobCount >= 4) {
          charge = 0;
          const ck = Math.min(mobCount, 6);
          mobCount -= ck; kills += ck; xp += ck * 2;
        }
        while (xp >= xpNeedLive(level)) { xp -= xpNeedLive(level); levelUp(); }
      }
      dashCd = profile.dashCadence;
    }

    if (iframe <= 0) {
      if (bossSpawned) {
        bossPatCd -= dt;
        if (bossPatCd <= 0) {
          const tele = (st.boss && st.boss.telegraph) || 0.9;
          bossPatCd = Math.max(1.5, tele + 1.45);
          if (rand() < profile.bossHitChance(tele)) {
            if (mirrorReady) { mirrorReady = false; mirrorCd = 45; }
            else {
              let dmg = Math.round(24 * bossAtkSc);
              if (wardHp > 0) { const abs = Math.min(wardHp, dmg); wardHp -= abs; dmg -= abs; }
              hp -= dmg;
              combo = Math.floor(combo * 0.5);
              iframe = (BALANCE_V049.iframeMs / 1000) + cs.swInvulnAdd;
            }
          }
        }
      } else if (mobCount >= 4 && rand() < profile.mobHitPerSec * dt * (mobCount / 8)) {
        if (mirrorReady) { mirrorReady = false; mirrorCd = 45; }
        else {
          let dmg = Math.round(11 * mobAtkSc);
          if (wardHp > 0) { const abs = Math.min(wardHp, dmg); wardHp -= abs; dmg -= abs; }
          hp -= dmg;
          iframe = (BALANCE_V049.iframeMs / 1000) + cs.swInvulnAdd;
        }
      }
    }
    if (hp <= 0) {
      return {
        win: false, failReason: bossSpawned ? 'boss_hp' : 'wave_hp', levelUps,
        startPower: cs.power, dpsRatio: +((bossSpawned ? bossEntryDps : calcEffDps()) / startDps).toFixed(2),
        bossTtk: bossSpawned ? +(elapsed - bossSpawnT).toFixed(1) : null,
        elapsed: +elapsed.toFixed(1), hpPct: 0, kills, coins
      };
    }
  }
  return {
    win: false, failReason: 'timeout', levelUps,
    startPower: cs.power, dpsRatio: +(bossEntryDps / startDps).toFixed(2),
    bossTtk: +(elapsed - bossSpawnT).toFixed(1), elapsed: +elapsed.toFixed(1),
    hpPct: +(hp / maxHp).toFixed(2), kills, coins
  };
}

const PROFILES = {
  casual:      { label: '라이트(초보)', avgSegs: 2.1, cleaveEff: 1.05, dashCadence: 1.05, weakRate: 0.25, mobHitPerSec: 0.34, bossHitChance: (t) => Math.max(0.28, 0.72 - t * 0.28) },
  standard:    { label: '표준 유저',   avgSegs: 3.0, cleaveEff: 1.25, dashCadence: 0.85, weakRate: 0.55, mobHitPerSec: 0.18, bossHitChance: (t) => Math.max(0.12, 0.45 - t * 0.26) },
  skilled:     { label: '숙련 유저',   avgSegs: 4.2, cleaveEff: 1.45, dashCadence: 0.72, weakRate: 0.80, mobHitPerSec: 0.08, bossHitChance: (t) => Math.max(0.05, 0.24 - t * 0.18) }
};

/* Smart player upgrade agent: spends earned resources across ALL 5 pillars */
function autoSpendAllPillars(save) {
  let spentEvents = 0;
  /* 1. Buy & equip best unlocked Sword */
  for (let i = SWORDS.length - 1; i >= 0; i--) {
    const sw = SWORDS[i];
    const unlocked = !sw.unlock || save.stage > sw.unlock || (save.stars && save.stars[sw.unlock] > 0);
    if (!unlocked) continue;
    if (!save.swords.owned[sw.id] && save.coins >= sw.price) {
      save.coins -= sw.price;
      save.swords.owned[sw.id] = 1;
      save.swords.equipped = sw.id;
      spentEvents++;
      break;
    } else if (save.swords.owned[sw.id]) {
      save.swords.equipped = sw.id;
      break;
    }
  }
  /* 2. Buy & equip top Relics (mirror@3 + needle@5 / echo_bell@6 / multi_seal@14; 2nd slot unlocks at stage 8) */
  const relicPriority = ['mirror', 'multi_seal', 'needle', 'echo_bell', 'oldbell'];
  const maxSlots = (save.stage > 8 || (save.stars && save.stars[8] > 0)) ? 2 : 1;
  for (const rid of relicPriority) {
    const rDef = RELICS.find((r) => r.id === rid);
    if (!rDef) continue;
    const unlocked = save.stage > rDef.unlock || (save.stars && save.stars[rDef.unlock] > 0);
    if (!unlocked) continue;
    if (!save.relics.owned[rid] && save.coins >= rDef.price) {
      save.coins -= rDef.price;
      save.relics.owned[rid] = 1;
      spentEvents++;
    }
  }
  const ownedPref = relicPriority.filter((id) => save.relics.owned[id]);
  save.relics.equipped = ownedPref.slice(0, maxSlots);

  /* 3. Engrave equipped Relics (+1..+5) */
  for (const rid of save.relics.equipped) {
    while (engraveRelic(save, rid).ok) spentEvents++;
  }

  /* 4. Forge / Transcend equipped Sword (1..10) */
  const eqSw = save.swords.equipped || 'muk';
  save.swords.forge = save.swords.forge || {};
  while (true) {
    const lv = save.swords.forge[eqSw] || 0;
    const fc = FORGE_COSTS[lv];
    if (!fc) break;
    if (save.coins >= fc.coins && save.ink >= fc.ink && (save.steel || 0) >= fc.steel) {
      save.coins -= fc.coins; save.ink -= fc.ink; save.steel = (save.steel || 0) - fc.steel;
      save.swords.forge[eqSw] = lv + 1;
      spentEvents++;
    } else break;
  }

  /* 5. Upgrade Codex Skill Tree (all 5 schools × 3 tiers) */
  const essMap = ensureCodexEssence(save);
  for (let pass = 0; pass < 4; pass++) {
    let any = false;
    for (const sc of CODEX_TREE_SCHOOLS) {
      for (const nd of sc.nodes) {
        const st = canUpgradeCodexNode(save, nd.id);
        if (st.ok && st.cost) {
          save.coins -= st.cost.coins;
          save.ink -= st.cost.ink;
          essMap[sc.id] -= st.cost.essence;
          save.codexTree[nd.id] = codexNodeLv(save, nd.id) + 1;
          spentEvents++;
          any = true;
        }
      }
    }
    if (!any) break;
  }

  /* 6. Upgrade 5-axis Stats (balanced priority: atk, hp, gap, poise, coin) */
  const order = ['atk', 'hp', 'gap', 'poise', 'coin'];
  for (let iter = 0; iter < 30; iter++) {
    let bought = false;
    for (const sId of order) {
      const res = purchaseStatUpgrade(save, sId);
      if (res.ok) { spentEvents++; bought = true; }
    }
    if (!bought) break;
  }
  /* 7. Late-game Samsara Sink (16장 돌파 이후 잉여 엽전·먹묵·백련철·영옥 흡수) */
  if (isSamsaraSinkUnlocked(save)) {
    const coreMaxed = (save.atkLv || 0) >= 30 && (save.hpLv || 0) >= 30 && swordForgeLv(save, eqSw) >= 6;
    for (let iter = 0; iter < 40; iter++) {
      let prog = false;
      for (const def of SAMSARA_SINK_DEFS) {
        const res = upgradeSamsaraSink(save, def.id);
        if (res.ok) { spentEvents++; prog = true; }
      }
      if (!prog && coreMaxed) {
        /* 잉여 엽전으로 부족 재료 정련(먹묵 350엽전/5개, 백련철·영옥 20000엽전/5개) */
        let smelted = false;
        for (const def of SAMSARA_SINK_DEFS) {
          const lv = samsaraSinkLv(save, def.id);
          const cost = samsaraSinkCost(def.id, lv);
          if (!cost) continue;
          if (cost.ink > (save.ink || 0) && (save.coins || 0) >= cost.coins + 350) {
            const needBatches = Math.ceil((cost.ink - (save.ink || 0)) / 5);
            const afford = Math.floor(((save.coins || 0) - cost.coins) / 350);
            const take = Math.min(needBatches, afford);
            if (take > 0) { save.coins -= take * 350; save.ink = (save.ink || 0) + take * 5; smelted = true; }
          }
          if (cost.steel > (save.steel || 0) && (save.coins || 0) >= cost.coins + 20000) {
            if (smeltSamsaraMat(save, 'smelt_steel').ok) smelted = true;
          }
          if (cost.jade > (save.jade || 0) && (save.coins || 0) >= cost.coins + 20000) {
            if (smeltSamsaraMat(save, 'smelt_jade').ok) smelted = true;
          }
        }
        if (smelted) continue;
      }
      if (!prog) break;
    }
  }
  return spentEvents;
}

/* ============================================================================
 * PART A: ORGANIC 30-DAY CLOSED-LOOP COHORT SIM (REAL COMBAT + ALL 5 PILLARS)
 * ============================================================================ */
function runOrganic30Day(tuning = {}) {
  const cohorts = [
    { id: 'f2p_casual',   label: 'F2P 라이트 (일 20분)',   prof: PROFILES.casual,   dailyEn: 45,  dgRuns: 1, shopEn: 0, passCoins: 0,    passInk: 0,  passEss: 0 },
    { id: 'f2p_core',     label: 'F2P 코어 (일 50분)',     prof: PROFILES.standard, dailyEn: 95,  dgRuns: 2, shopEn: 2, passCoins: 0,    passInk: 0,  passEss: 0 },
    { id: 'monthly_pass', label: '월정액+패스 (₩14,900)',  prof: PROFILES.standard, dailyEn: 125, dgRuns: 2, shopEn: 2, passCoins: 600,  passInk: 10, passEss: 3 },
    { id: 'skilled_f2p',  label: 'F2P 숙련 (일 50분)',     prof: PROFILES.skilled,  dailyEn: 95,  dgRuns: 2, shopEn: 2, passCoins: 0,    passInk: 0,  passEss: 0 }
  ];

  const out = [];
  for (const co of cohorts) {
    let now = 1765152000000;
    const save = {
      stage: 1, maxStage: 1, stars: {},
      coins: 0, ink: 0, steel: 0, jade: 0,
      atkLv: 0, hpLv: 0, gapLv: 0, poiseLv: 0, coinLv: 0,
      swords: { owned: { muk: 1 }, equipped: 'muk', forge: { muk: 0 } },
      relics: { owned: {}, equipped: [], engrave: {} },
      codexTree: {}, codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 },
      bossSeals: {},
      energy: newEnergyState(now, '2026-12-01')
    };
    const milestones = { st4: null, st8: null, st12: null, st16: null, st24: null, st32: null };
    const stageSnapshots = {};
    let totalWins = 0, totalFails = 0;

    for (let day = 1; day <= 30; day++) {
      const dk = `2026-12-${String(day).padStart(2, '0')}`;
      now += 24 * 60 * 60 * 1000;
      save.energy.cur = Math.max(save.energy.cur, Math.min(ENERGY_MAX, co.dailyEn));
      let extraEn = Math.max(0, co.dailyEn - ENERGY_MAX);

      /* Pass daily trickle */
      save.coins += co.passCoins;
      save.ink += co.passInk;
      if (co.passEss > 0) {
        const scKeys = ['flash', 'flame', 'frost', 'poison', 'shadow'];
        save.codexEssence[scKeys[day % 5]] += co.passEss;
      }

      /* Daily Quests + Attendance + Star Chests via real retention.js */
      const qs = dailyQuestsForDate(dk);
      for (const q of qs) bumpDailyProgress(save, dk, q.id, q.goal);
      claimAllRetentionRewards(save, dk);

      /* Buy shop energy with coins */
      for (let b = 0; b < co.shopEn; b++) buyEnergyWithCoins(save, now, dk);

      /* Run unlocked Daily Dungeons (1st free, 2nd costs 10 energy) */
      for (const dg of DAILY_DUNGEONS) {
        if (!isDungeonUnlocked(save, dg.id)) continue;
        completeDailyDungeon(save, dg.id, now, dk);
        if (co.dgRuns >= 2 && save.energy.cur >= DAILY_DUNGEON_SECOND_COST) {
          completeDailyDungeon(save, dg.id, now, dk);
        }
      }

      autoSpendAllPillars(save);

      /* Campaign runs until energy exhausted (defeat costs 0 energy, cap retries at 2/day before farming prev stage) */
      let retriesOnCurrent = 0;
      let runsToday = 0;
      while ((save.energy.cur >= ENERGY_CAMPAIGN_COST || extraEn >= ENERGY_CAMPAIGN_COST) && runsToday < 28) {
        if (save.energy.cur < ENERGY_CAMPAIGN_COST && extraEn > 0) {
          const add = Math.min(ENERGY_MAX, extraEn);
          grantEnergy(save, add, now, dk);
          extraEn -= add;
        }
        const targetStage = retriesOnCurrent >= 2 ? Math.max(1, save.stage - 1) : save.stage;
        const r = simulateFullCombat(targetStage, save, co.prof, day * 1000 + runsToday * 17 + targetStage, tuning);
        runsToday++;
        save.coins += r.coins;
        if (r.win) {
          totalWins++;
          consumeEnergyOnClear(save, { stage: targetStage }, now, dk);
          save.ink += targetStage >= 6 ? 2 : 1;
          save.stars[targetStage] = Math.max(save.stars[targetStage] || 0, r.hpPct >= 0.5 ? 3 : 2);
          /* Unlock boss seals on act finales (4, 8, 12, 16) */
          if (targetStage === 4)  save.bossSeals.red_moon = Math.max(save.bossSeals.red_moon || 0, 1);
          if (targetStage === 8)  save.bossSeals.nameless = Math.max(save.bossSeals.nameless || 0, 1);
          if (targetStage === 12) save.bossSeals.abyss = Math.max(save.bossSeals.abyss || 0, 1);
          if (targetStage === 16) save.bossSeals.imugi = Math.max(save.bossSeals.imugi || 0, 1);
          if (targetStage === save.stage) {
            if (!stageSnapshots[targetStage]) {
              stageSnapshots[targetStage] = {
                day, power: r.startPower, lvUps: r.levelUps, dpsRatio: r.dpsRatio, ttk: r.bossTtk,
                sword: save.swords.equipped, forge: swordForgeLv(save),
                relics: save.relics.equipped.join('+'),
                engraveAtk: Math.round(equippedRelicEngraveAtkBonus(save) * 100) + '%',
                codexSum: Object.values(save.codexTree).reduce((a, b) => a + b, 0)
              };
            }
            if (save.stage < 32) {
              save.stage++;
              save.maxStage = Math.max(save.maxStage, save.stage);
              retriesOnCurrent = 0;
            }
          }
          autoSpendAllPillars(save);
        } else {
          totalFails++;
          if (targetStage === save.stage) retriesOnCurrent++;
          else break; /* even farming prev stage failed */
        }
      }

      if (!milestones.st4 && save.maxStage >= 4) milestones.st4 = day;
      if (!milestones.st8 && save.maxStage >= 8) milestones.st8 = day;
      if (!milestones.st12 && save.maxStage >= 12) milestones.st12 = day;
      if (!milestones.st16 && save.maxStage >= 16) milestones.st16 = day;
      if (!milestones.st24 && save.maxStage >= 24) milestones.st24 = day;
      if (!milestones.st32 && save.maxStage >= 32) milestones.st32 = day;
    }

    const csFinal = extractCombatStats(save);
    out.push({
      cohort: co.label,
      day30MaxStage: save.maxStage,
      day30Power: csFinal.power,
      pillars: csFinal.pillars,
      build: {
        atk: save.atkLv, hp: save.hpLv, gap: save.gapLv, poise: save.poiseLv, coin: save.coinLv,
        sword: save.swords.equipped, forge: swordForgeLv(save),
        relics: save.relics.equipped,
        engrave: save.relics.engrave,
        codexLvs: Object.values(save.codexTree).reduce((a, b) => a + b, 0),
        samsaraSink: save.samsaraSink || { blade: 0, aegis: 0, insight: 0 }
      },
      leftover: { coins: save.coins, ink: save.ink, steel: save.steel, jade: save.jade },
      wins: totalWins, fails: totalFails,
      milestones,
      stageSnapshots
    });
  }
  return out;
}

/* ============================================================================
 * PART B: PER-STAGE FULL-BUILD MONTE CARLO (USING ORGANIC F2P-CORE BUILDS!)
 * ============================================================================ */
function runStagePrecisionMatrix(organicF2pCore, tuning = {}, runsPerCell = 150) {
  /* Construct representative full-build save at each milestone stage */
  const makeFullBuildAt = (stNo) => {
    const s = {
      stage: stNo, maxStage: stNo, stars: {},
      coins: 0, ink: 0, steel: 0, jade: 0,
      atkLv: Math.min(stNo <= 16 ? 20 : 30, Math.round((stNo - 1) * 0.9)),
      hpLv: Math.min(stNo <= 16 ? 20 : 30, Math.round((stNo - 1) * 0.9)),
      gapLv: Math.min(stNo <= 16 ? 10 : 15, Math.round((stNo - 1) * 0.5)),
      poiseLv: Math.min(stNo <= 16 ? 10 : 15, Math.round((stNo - 1) * 0.5)),
      coinLv: Math.min(10, Math.round((stNo - 1) * 0.4)),
      swords: { owned: { muk: 1 }, equipped: 'muk', forge: {} },
      relics: { owned: {}, equipped: [], engrave: {} },
      codexTree: {}, codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 },
      bossSeals: {}
    };
    for (let i = 1; i < stNo; i++) s.stars[i] = 3;
    /* Sword progression */
    const swId = stNo >= 15 ? 'breaker' : stNo >= 12 ? 'thunder' : stNo >= 11 ? 'gwi' : stNo >= 9 ? 'cheong' : stNo >= 6 ? 'hwa' : stNo >= 5 ? 'seori' : 'muk';
    s.swords.owned[swId] = 1; s.swords.equipped = swId;
    s.swords.forge[swId] = Math.min(10, Math.max(0, Math.floor((stNo - 2) / 2.5)));
    /* Relics + Engrave */
    if (stNo >= 4) { s.relics.owned.mirror = 1; s.relics.equipped.push('mirror'); }
    if (stNo >= 9) {
      const r2 = stNo >= 15 ? 'multi_seal' : 'needle';
      s.relics.owned[r2] = 1; s.relics.equipped.push(r2);
    }
    const engLv = stNo >= 9 ? Math.min(5, Math.floor((stNo - 7) / 4)) : 0;
    for (const rid of s.relics.equipped) s.relics.engrave[rid] = engLv;
    /* Codex */
    const cLv = stNo >= 5 ? Math.min(5, Math.floor((stNo - 3) / 4)) : 0;
    if (cLv > 0) {
      for (const sc of CODEX_TREE_SCHOOLS) {
        s.codexTree[sc.nodes[0].id] = cLv;
        if (cLv >= 2) s.codexTree[sc.nodes[1].id] = cLv - 1;
      }
    }
    /* Boss Seals */
    if (stNo > 4) s.bossSeals.red_moon = stNo > 20 ? 2 : 1;
    if (stNo > 8) s.bossSeals.nameless = stNo > 24 ? 2 : 1;
    if (stNo > 12) s.bossSeals.abyss = stNo > 28 ? 2 : 1;
    if (stNo > 16) s.bossSeals.imugi = stNo > 30 ? 2 : 1;
    return s;
  };

  const rows = [];
  for (const stNo of [1, 4, 8, 12, 16, 17, 20, 24, 28, 32]) {
    const sv = makeFullBuildAt(stNo);
    const cs = extractCombatStats(sv);
    const row = { stage: stNo, name: stageOf(stNo).name, power: cs.power, recPwr: stageRecommendedPower(stNo), pillars: cs.pillars, profiles: {} };
    for (const [pk, prof] of Object.entries(PROFILES)) {
      let w = 0, fb = 0, fw = 0, lvS = 0, dpsS = 0, ttkS = 0, coinS = 0;
      for (let i = 0; i < runsPerCell; i++) {
        const r = simulateFullCombat(stNo, sv, prof, stNo * 7777 + i * 29 + pk.length, tuning);
        lvS += r.levelUps; dpsS += r.dpsRatio; coinS += r.coins;
        if (r.win) { w++; ttkS += r.bossTtk; }
        else if (r.failReason === 'boss_hp') fb++;
        else fw++;
      }
      row.profiles[pk] = {
        winRate: +(w / runsPerCell * 100).toFixed(1),
        failBoss: +(fb / runsPerCell * 100).toFixed(1),
        failWave: +(fw / runsPerCell * 100).toFixed(1),
        avgLv: +(lvS / runsPerCell).toFixed(1),
        dpsMul: +(dpsS / runsPerCell).toFixed(2),
        ttk: w ? +(ttkS / w).toFixed(1) : null,
        coins: Math.round(coinS / runsPerCell)
      };
    }
    rows.push(row);
  }
  return rows;
}

const organicCurrent = runOrganic30Day({ coinScale: 0.55 });
const matrixCurrent = runStagePrecisionMatrix(organicCurrent[1], { coinScale: 0.55 }, 150);

/* Sweet Spot A/B with ALL 5 pillars active */
const sweetTuning = {
  mobAtkFn: (stNo) => stNo <= 16 ? (1 + (stNo - 1) * 0.055) : (1.82 + (stNo - 16) * 0.032),
  bossAtkFn: (stNo) => stNo <= 16 ? (1 + (stNo - 1) * 0.085) : (2.28 + (stNo - 16) * 0.055),
  campBossHpMul: 3.2, /* accounts for full 5-pillar power (sword finisher + relics + engrave + seals) */
  samBossHpMul: 2.6,
  coinScale: 0.55
};
const matrixSweet = runStagePrecisionMatrix(organicCurrent[1], sweetTuning, 150);
const organicSweet = runOrganic30Day(sweetTuning);

console.log(JSON.stringify({
  organicCurrent,
  matrixCurrent,
  matrixSweet,
  organicSweet
}, null, 2));
