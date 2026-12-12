/* v279: 60fps (dt = 1/60s) deterministic v2.0 freeSlash gameplay & Campaign/Samsara balance audit */
import { STAGES, stageOf, actOf } from '../v2/js/modules/stages.js';
import { CFG } from '../v2/js/modules/gameConfig.js';
import { BALANCE_V049, applyBalanceV049 } from '../v2/js/modules/balance.js';
import { CHAIN_DMG_MUL } from '../v2/js/modules/freeSlash.js';
import { actCoinMul, computeCombatPower, stageRecommendedPower, statTotalSpent } from '../v2/js/modules/economy.js';

applyBalanceV049(CFG);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function enemyAtkScale(stNo, st) {
  if (stNo <= 16) return 1 + (stNo - 1) * 0.08;
  const dScale = (st && st.dmgScale) ? Math.min(1.6, st.dmgScale) : (1 + Math.floor((stNo - 16) / 6) * 0.12);
  return +(2.2 * dScale).toFixed(3);
}

const BOSS_HP_TBL = [420, 560, 720, 940, 1180, 1420, 1700, 2040, 2380, 2760, 3180, 3680, 4120, 4620, 5180, 5850];
function bossMaxHp(stNo, st) {
  if (stNo <= BOSS_HP_TBL.length) return BOSS_HP_TBL[stNo - 1];
  return Math.round(BOSS_HP_TBL[BOSS_HP_TBL.length - 1] * (st.hpScale || 1.25));
}

function xpNeed(lv) {
  const n = Math.max(1, lv | 0) - 1;
  return Math.round(4 + 4 * n + 0.6 * n * n);
}

/* Realistic v2.0 freeSlash 60fps simulation for Campaign (1..16) and Samsara (17..32) */
function simulateStageV2(stNo, profile, seed) {
  const st = stageOf(stNo);
  const rand = rng(seed);
  const dt = 1 / 60;
  const save = {
    atkLv: profile.metaLv, hpLv: profile.metaLv, gapLv: Math.min(10, profile.metaLv),
    poiseLv: Math.min(10, profile.metaLv), coinLv: Math.min(15, profile.metaLv),
    forgeLv: { muk: profile.forgeLv }
  };
  const samsaraTier = Math.max(0, stNo - 16);
  const engraveHpMul = 1 + (profile.engraveLv || 0) * 0.04;
  const codexHpAdd = (profile.codexLv || 0) * 8;
  const maxHp = Math.round((BALANCE_V049.hpBase + save.hpLv * BALANCE_V049.hpStep + codexHpAdd) * engraveHpMul);
  let hp = maxHp;
  const forgeMul = 1 + (profile.forgeLv || 0) * 0.04;
  const codexDmgMul = 1 + (profile.codexLv || 0) * 0.03;
  const engraveAtkMul = 1 + (profile.engraveLv || 0) * 0.03;
  let atkMul = (1 + save.atkLv * BALANCE_V049.atkStep) * forgeMul * codexDmgMul * engraveAtkMul * (samsaraTier > 0 ? 1.12 : 1);
  let dashCount = 1;
  let runDmgAdd = 0;
  let statusMul = 1.0;
  let wardMax = 0, wardHp = 0, wardCd = 0;
  let level = 1, xp = 0, charge = 0, combo = 0;
  let kills = 0, coins = 0;
  let elapsed = 0, iframe = 0, dashCd = 0;
  const timeLimit = st.time || 240;
  const bossAt = st.bossAt || Math.round(timeLimit * 0.78);
  let bossSpawned = false, bHp = 0, bMaxHp = 0, bossPatCd = 2.4;
  let mobCount = (st.opening && st.opening.n) || 6;
  let spawnAcc = 0;
  const atkSc = enemyAtkScale(stNo, st);
  const coinMul = st.isInfinite ? Math.max(1.75, st.rewardScale || 1.75) : actCoinMul(actOf(stNo));

  function levelUp() {
    level++;
    if (dashCount < 5 && (level === 2 || level === 4 || level === 7 || level === 10)) dashCount++;
    else if (level % 3 === 0) statusMul += 0.14;
    else if (level % 4 === 1 && wardMax < 110) { wardMax = wardMax === 0 ? 45 : (wardMax === 45 ? 75 : 110); wardHp = wardMax; }
    else runDmgAdd += 7;
    if (hp < maxHp * 0.72) hp = Math.min(maxHp, hp + Math.round(maxHp * 0.14));
  }

  for (let tick = 0; tick < 60 * 420; tick++) {
    elapsed += dt;
    if (iframe > 0) iframe -= dt;
    if (dashCd > 0) dashCd -= dt;
    if (wardMax > 0 && wardHp <= 0) {
      wardCd -= dt;
      if (wardCd <= 0) { wardHp = wardMax; wardCd = 14; }
    }

    // Spawn field mobs before boss
    if (!bossSpawned) {
      const spMs = (st.spawn && st.spawn.ms) || 680;
      const spMax = Math.min(28, (st.spawn && st.spawn.max) || 20);
      spawnAcc += dt * 1000;
      if (spawnAcc >= spMs && mobCount < spMax) {
        spawnAcc -= spMs;
        mobCount++;
      }
      if (elapsed >= bossAt) {
        bossSpawned = true;
        mobCount = 0;
        bMaxHp = bossMaxHp(stNo, st);
        bHp = bMaxHp;
      }
    }

    // Player executes freeSlash polyline
    if (dashCd <= 0) {
      const segs = Math.min(dashCount, profile.avgSegs);
      const comboMul = Math.min(1.5, 1 + combo * 0.04);
      const baseDmg = (CFG.dashDmg + runDmgAdd) * atkMul * comboMul * statusMul;
      let segTotal = 0;
      for (let s = 0; s < segs; s++) segTotal += baseDmg * (CHAIN_DMG_MUL[s] || 1.85);
      if (bossSpawned) {
        const weakWindow = rand() < profile.weakRate ? 1.85 : 1.0;
        bHp -= segTotal * 0.55 * weakWindow;
        combo = Math.min(60, combo + 1);
        charge = Math.min(100, charge + 7);
        if (charge >= 100) {
          charge = 0;
          bHp -= (CFG.cleaveBossDmg + runDmgAdd * 2) * atkMul * 1.4;
        }
        if (bHp <= 0) {
          coins += Math.round(BALANCE_V049.bossCoin * coinMul * (1 + save.coinLv * 0.08));
          return { win: true, hpPct: +(hp / maxHp).toFixed(2), elapsed: +elapsed.toFixed(1), level, kills, coins };
        }
      } else if (mobCount > 0) {
        const hitN = Math.min(mobCount, Math.max(1, Math.round(segs * profile.cleaveEff)));
        const avgMobHp = (34 + stNo * 7) * (st.hpScale || 1);
        const killN = Math.min(hitN, Math.max(1, Math.floor((segTotal * 0.85) / Math.max(20, avgMobHp))));
        mobCount = Math.max(0, mobCount - killN);
        kills += killN;
        combo = Math.min(60, combo + killN);
        xp += killN * 2;
        coins += Math.round(killN * BALANCE_V049.coinPerKill * coinMul * (1 + save.coinLv * 0.08));
        charge = Math.min(100, charge + killN * 6);
        if (charge >= 100 && mobCount >= 4) {
          charge = 0;
          const ck = Math.min(mobCount, 6);
          mobCount -= ck;
          kills += ck;
          xp += ck * 2;
        }
        while (xp >= xpNeed(level)) { xp -= xpNeed(level); levelUp(); }
      }
      dashCd = profile.dashCadence;
    }

    // Incoming damage
    if (iframe <= 0) {
      if (bossSpawned) {
        bossPatCd -= dt;
        if (bossPatCd <= 0) {
          const tele = (st.boss && st.boss.telegraph) || 0.9;
          bossPatCd = Math.max(1.5, tele + 1.45);
          if (rand() < profile.bossHitChance(tele)) {
            let dmg = Math.round(24 * atkSc);
            if (wardHp > 0) { const abs = Math.min(wardHp, dmg); wardHp -= abs; dmg -= abs; }
            hp -= dmg;
            combo = Math.floor(combo * 0.5);
            iframe = BALANCE_V049.iframeMs / 1000;
          }
        }
      } else if (mobCount >= 4 && rand() < profile.mobHitPerSec * dt * (mobCount / 8)) {
        let dmg = Math.round(11 * atkSc);
        if (wardHp > 0) { const abs = Math.min(wardHp, dmg); wardHp -= abs; dmg -= abs; }
        hp -= dmg;
        iframe = BALANCE_V049.iframeMs / 1000;
      }
    }
    if (hp <= 0) return { win: false, hpPct: 0, elapsed: +elapsed.toFixed(1), level, kills, coins };
  }
  return { win: false, hpPct: +(hp / maxHp).toFixed(2), elapsed: +elapsed.toFixed(1), level, kills, coins };
}

function profileForStage(stNo, tier) {
  const baseLv = Math.min(20, Math.max(0, Math.round((stNo - 1) * 0.72)));
  if (tier === 'newbie') return {
    metaLv: Math.max(0, baseLv - 2), forgeLv: stNo >= 9 ? 1 : 0,
    avgSegs: 2, cleaveEff: 1.15, dashCadence: 0.78, weakRate: 0.22, mobHitPerSec: 0.22,
    bossHitChance: (tele) => Math.max(0.20, 0.52 - (tele - 0.85) * 0.45)
  };
  if (tier === 'normal') return {
    metaLv: baseLv, forgeLv: stNo >= 17 ? Math.min(10, 3 + Math.floor((stNo - 16) / 3)) : (stNo >= 12 ? 2 : (stNo >= 6 ? 1 : 0)),
    codexLv: stNo >= 17 ? Math.min(18, 4 + Math.floor((stNo - 16) * 0.7)) : Math.floor(stNo / 4),
    engraveLv: stNo >= 17 ? Math.min(15, 2 + Math.floor((stNo - 16) * 0.6)) : (stNo >= 10 ? 1 : 0),
    avgSegs: 3, cleaveEff: 1.45, dashCadence: 0.62, weakRate: 0.40, mobHitPerSec: 0.12,
    bossHitChance: (tele) => Math.max(0.10, 0.32 - (tele - 0.85) * 0.40)
  };
  return {
    metaLv: Math.min(20, baseLv + 2), forgeLv: stNo >= 10 ? 3 : (stNo >= 5 ? 2 : 1),
    avgSegs: 4, cleaveEff: 1.75, dashCadence: 0.50, weakRate: 0.58, mobHitPerSec: 0.05,
    bossHitChance: (tele) => Math.max(0.05, 0.18 - (tele - 0.85) * 0.30)
  };
}

console.log('=== SIMAN v279: 60FPS v2.0 FREESLASH CAMPAIGN (1-16) & SAMSARA (17-32) AUDIT ===');
console.log('Stg | Name             | RecPW | NewbWin | NormWin | VetWin  | AvgTime | AvgCoins | AvgLv');
const testStages = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,20,24,28,32];
for (const stNo of testStages) {
  const st = stageOf(stNo);
  const res = {};
  for (const tier of ['newbie', 'normal', 'vet']) {
    const p = profileForStage(stNo, tier);
    let wins = 0, tSum = 0, cSum = 0, lSum = 0;
    const N = 24;
    for (let i = 0; i < N; i++) {
      const r = simulateStageV2(stNo, p, stNo * 997 + i * 31 + tier.length * 7);
      if (r.win) wins++;
      tSum += r.elapsed; cSum += r.coins; lSum += r.level;
    }
    res[tier] = { winPct: Math.round((wins / N) * 100), avgT: (tSum / N).toFixed(0), avgC: Math.round(cSum / N), avgL: (lSum / N).toFixed(1) };
  }
  console.log(
    String(stNo).padStart(3), '|',
    (st.name || '').slice(0, 14).padEnd(14), '|',
    String(stageRecommendedPower(stNo)).padStart(5), '|',
    (res.newbie.winPct + '%').padStart(7), '|',
    (res.normal.winPct + '%').padStart(7), '|',
    (res.vet.winPct + '%').padStart(7), '|',
    (res.normal.avgT + 's').padStart(7), '|',
    String(res.normal.avgC).padStart(8), '|',
    String(res.normal.avgL).padStart(5)
  );
}

/* ---------- [2] v280 BOSS ANTI-FACETANK VS GIMMICK-PLAY AUDIT ---------- */
const REAL_BOSS_HP = [756,936,1152,1440,1728,2016,2340,2736,3120,3540,4020,4560,5100,5700,6360,7080];
function simBossDuelV280(stNo, mode, seed) {
  const st = stageOf(stNo);
  const rand = rng(seed);
  const dt = 1 / 60;
  const metaLv = Math.min(20, Math.round((stNo - 1) * 0.72));
  const maxHp = BALANCE_V049.hpBase + metaLv * BALANCE_V049.hpStep + 60; // +2 heal picks during wave
  let hp = maxHp;
  let wardHp = 75, wardCd = 0;
  const atkMul = 1 + metaLv * BALANCE_V049.atkStep;
  const runDmgAdd = Math.min(35, stNo * 2.4);
  let bHp = REAL_BOSS_HP[stNo - 1];
  const atkSc = enemyAtkScale(stNo, st);
  let hitIframe = 0, vulnStacks = 0, vulnT = 0, firstForced = false;
  let bState = 'walk', bStateT = 0, openUntil = 0, elapsed = 0, dashCd = 0, groggyTaken = 0;
  const groggyCap = Math.round(REAL_BOSS_HP[stNo - 1] * 0.38);
  let hugT = 0, hugWarnT = 0;

  for (let tick = 0; tick < 60 * 180; tick++) {
    elapsed += dt;
    if (hitIframe > 0) hitIframe = Math.max(0, hitIframe - dt);
    if (vulnT > 0) { vulnT -= dt; if (vulnT <= 0) vulnStacks = 0; }
    if (wardHp <= 0) { wardCd -= dt; if (wardCd <= 0) { wardHp = 75; wardCd = 16; } }
    if (dashCd > 0) dashCd -= dt;

    // Boss state machine: walk(2.4s) -> cast gimmick(1.5s) -> resolve -> stun/open
    bStateT += dt;
    if (openUntil > elapsed) {
      bState = 'open';
    } else if (bState === 'open') {
      bState = 'walk'; bStateT = 0;
    } else if (bState === 'walk') {
      // Anti-hug pulse check if bot stays glued to boss
      if (mode === 'facetank') {
        if (hugWarnT > 0) {
          hugWarnT -= dt;
          if (hugWarnT <= 0) {
            hugT = 0;
            if (hitIframe <= 0.05) {
              const raw = Math.round(18 * atkSc);
              const abs = Math.min(wardHp, raw); wardHp -= abs;
              hp -= (raw - abs);
              hitIframe = BALANCE_V049.iframeMs / 1000;
            }
          }
        } else {
          hugT += dt;
          if (hugT >= 1.5) hugWarnT = 0.70;
        }
      }
      if (bStateT >= 2.2) { bState = 'cast'; bStateT = 0; }
    } else if (bState === 'cast') {
      const castDur = Math.max(0.88, ((st.boss && st.boss.telegraph) || 1.0) + 0.35);
      if (bStateT >= castDur) {
        const dodged = mode === 'gimmick' ? (rand() < 0.88) : false;
        if (dodged) {
          openUntil = elapsed + 3.0;
          groggyTaken = 0;
          bState = 'open'; bStateT = 0;
        } else {
          if (hitIframe <= 0.05) {
            vulnStacks = Math.min(3, vulnStacks + 1);
            vulnT = 10.0;
            let rawN = 32;
            if (!firstForced) { firstForced = true; rawN = stNo <= 3 ? 18 : 24; }
            const vMul = vulnStacks >= 3 ? 2.30 : (vulnStacks === 2 ? 1.75 : (vulnStacks === 1 ? 1.35 : 1.0));
            const rawCalc = Math.max(1, Math.round(rawN * atkSc * vMul));
            let dmg = rawCalc;
            if (wardHp > 0) { const abs = Math.min(wardHp, dmg); wardHp -= abs; dmg -= abs; }
            if (dmg <= 0) dmg = Math.max(1, Math.round(rawCalc * 0.25));
            hp -= dmg;
            hitIframe = BALANCE_V049.iframeMs / 1000;
          }
          bState = 'walk'; bStateT = 0;
        }
      }
    }

    if (hp <= 0) return { win: false, bHpPct: +(bHp / REAL_BOSS_HP[stNo - 1] * 100).toFixed(0), t: +elapsed.toFixed(1) };

    // Player attacks
    if (dashCd <= 0) {
      const isWeak = openUntil > elapsed;
      const isCasting = bState === 'cast';
      // Gimmick bot dodges during cast (no attack while repositioning), bursts during walk/open
      if (mode === 'gimmick' && isCasting) {
        dashCd = 0.45;
      } else {
        const segs = 3;
        const base = (CFG.dashDmg + runDmgAdd) * atkMul * 1.25;
        let segSum = 0;
        for (let s = 0; s < segs; s++) segSum += base * CHAIN_DMG_MUL[s];
        const mul = isWeak ? 2.35 * 1.15 : (isCasting ? 0.12 : 0.32);
        let dealt = segSum * mul;
        if (isWeak && bHp > REAL_BOSS_HP[stNo - 1] * 0.15) {
          const rem = Math.max(0, groggyCap - groggyTaken);
          if (dealt >= rem) { dealt = rem; openUntil = 0; }
          groggyTaken += dealt;
        }
        bHp -= dealt;
        dashCd = mode === 'facetank' ? 0.52 : 0.58;
        if (bHp <= 0) return { win: true, hpPct: +(hp / maxHp * 100).toFixed(0), t: +elapsed.toFixed(1) };
      }
    }
  }
  return { win: false, bHpPct: +(bHp / REAL_BOSS_HP[stNo - 1] * 100).toFixed(0), t: 180 };
}

console.log('\n=== [2] v280 BOSS ANTI-FACETANK VS GIMMICK-PLAY DUEL AUDIT (ACT FINALES) ===');
console.log('Stg | Boss             | BossHP | FacetankSpamWin | GimmickPlayWin | FacetankRemBossHP | GimmickClearT');
for (const stNo of [4, 8, 12, 16]) {
  const st = stageOf(stNo);
  let fWins = 0, gWins = 0, fRem = 0, gT = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const rf = simBossDuelV280(stNo, 'facetank', stNo * 131 + i * 17);
    const rg = simBossDuelV280(stNo, 'gimmick', stNo * 131 + i * 17);
    if (rf.win) fWins++; else fRem += rf.bHpPct;
    if (rg.win) { gWins++; gT += rg.t; }
  }
  console.log(
    String(stNo).padStart(3), '|',
    (st.bossName || st.name).slice(0, 14).padEnd(14), '|',
    String(REAL_BOSS_HP[stNo - 1]).padStart(6), '|',
    (Math.round(fWins / N * 100) + '%').padStart(15), '|',
    (Math.round(gWins / N * 100) + '%').padStart(14), '|',
    ((fWins < N ? Math.round(fRem / (N - fWins)) : 0) + '%').padStart(17), '|',
    ((gWins > 0 ? (gT / gWins).toFixed(1) : '-') + 's').padStart(13)
  );
}
