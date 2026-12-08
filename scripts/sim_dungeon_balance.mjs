/* scripts/sim_dungeon_balance.mjs — 심안: 묵검 일일 비경 1~8단계 × 8보스 (64매치업) 정량 밸런스 시뮬레이터 */

import { codexTreeBonuses } from '../v2/js/meta.js';
import { computeCombatPower } from '../v2/js/modules/economy.js';
import { computeAtkBonus, computeGapBonus, computePoiseBonus } from '../v2/js/modules/combat.js';
import { equippedRelicEngraveAtkBonus } from '../v2/js/modules/dailyDungeon.js';
import { RUN_UPGRADES } from '../v2/js/modules/upgrades.js';
import {
  DUNGEON_BOSS_PROFILES, DUNGEON_TIER_BALANCE,
  getDungeonBossStats, recommendedLoadoutFor, activeEvosForLoadout
} from '../v2/js/modules/dungeonLoadout.js';

function newSave() {
  return { stage: 1, atkLv: 0, hpLv: 0, gapLv: 0, poiseLv: 0, coinLv: 0, swords: { owned: { muk: 1 }, equipped: 'muk', forge: {} }, relics: { owned: {}, equipped: [], engrave: {} }, codexTree: {}, codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 } };
}

const DMG_STEPS = RUN_UPGRADES.find((u) => u.id === 'dmg').steps;

function makeArchetype(tierIdx, profile) {
  const s = newSave();
  const curve = [
    { stage: 2,  atk: 2,  hp: 2,  gap: 1, poise: 1, sword: 'muk',     forge: 0, rel: 0, codex: 0 },
    { stage: 4,  atk: 5,  hp: 4,  gap: 2, poise: 2, sword: 'seori',   forge: 1, rel: 1, codex: 2 },
    { stage: 6,  atk: 8,  hp: 6,  gap: 3, poise: 3, sword: 'hwa',     forge: 2, rel: 2, codex: 4 },
    { stage: 8,  atk: 11, hp: 9,  gap: 4, poise: 4, sword: 'cheong',  forge: 4, rel: 3, codex: 7 },
    { stage: 10, atk: 14, hp: 11, gap: 6, poise: 5, sword: 'gwi',     forge: 6, rel: 4, codex: 10 },
    { stage: 12, atk: 16, hp: 14, gap: 7, poise: 6, sword: 'thunder', forge: 7, rel: 6, codex: 13 },
    { stage: 14, atk: 18, hp: 16, gap: 8, poise: 7, sword: 'breaker', forge: 8, rel: 7, codex: 16 },
    { stage: 16, atk: 20, hp: 19, gap: 10, poise: 9, sword: 'breaker', forge: 10, rel: 9, codex: 20 }
  ][tierIdx];
  const mult = profile === 'under' ? 0.68 : (profile === 'over' ? 1.32 : 1.0);
  s.stage = curve.stage;
  s.atkLv = Math.min(20, Math.round(curve.atk * mult));
  s.hpLv = Math.min(20, Math.round(curve.hp * mult));
  s.gapLv = Math.min(10, Math.round(curve.gap * mult));
  s.poiseLv = Math.min(10, Math.round(curve.poise * mult));
  s.swords.owned[curve.sword] = 1;
  s.swords.equipped = curve.sword;
  s.swords.forge = { [curve.sword]: Math.min(10, Math.round(curve.forge * mult)) };
  if (curve.rel > 0) {
    s.relics.owned.oldbell = 1; s.relics.equipped = ['oldbell'];
    s.relics.engrave = { oldbell: Math.min(5, Math.round(curve.rel * 0.5 * mult)) };
  }
  const nodes = ['flash_atk', 'flame_dmg', 'frost_poise', 'poison_fin', 'shadow_back'];
  let remC = Math.round(curve.codex * mult);
  for (let i = 0; remC > 0 && i < 25; i++) {
    const id = nodes[i % nodes.length];
    if ((s.codexTree[id] || 0) < 5) { s.codexTree[id] = (s.codexTree[id] || 0) + 1; remC--; }
  }
  return s;
}

export function simulateTTK(save, bossKey, tierIdx) {
  const bs = getDungeonBossStats(bossKey, tierIdx);
  const ld = recommendedLoadoutFor(bossKey, tierIdx);
  const evos = activeEvosForLoadout(ld);
  const mod = bs.profile.mod || {};
  const ct = codexTreeBonuses(save);

  let baseSlash = 36;
  const dmgLv = ld.dmg || 0;
  for (let i = 0; i < dmgLv && i < DMG_STEPS.length; i++) baseSlash += DMG_STEPS[i];

  const atkMul = 1 + computeAtkBonus(save.atkLv) + equippedRelicEngraveAtkBonus(save) + (save.swords.forge[save.swords.equipped] || 0) * 0.04;
  const slashUnit = baseSlash * atkMul * (ct.dmgMul || 1);

  const segs = 1 + Math.min(4, ld.dash || 0);
  const echoMul = 1 + (ld.echo || 0) * 0.14;
  const elemAdd = ((ld.fire || 0) * 0.09 + (ld.poison || 0) * 0.08 * (1 + (ct.poisonDotAdd || 0) + (mod.poisonBonus || 0)) + (ld.inkstep || 0) * 0.10);
  const evoMul = 1 + evos.length * 0.14;
  const critRate = 0.12 + (ct.critAdd || 0);
  const critMul = 1 + critRate * (0.35 + (ct.critDmgAdd || 0) + (mod.critDmgBonus || 0));
  const finMul = 1 + (segs >= 3 ? ((ct.finisherAdd || 0) + (mod.finisherBonus || 0) + (mod.chainBonus || 0)) : 0);

  const mhNorm = 1 + (segs >= 2 ? 0.50 : 0) + Math.max(0, segs - 2) * 0.25;
  const mhWeak = 1 + (segs >= 2 ? 0.85 : 0) + Math.max(0, segs - 2) * 0.70;
  const weakBoost = (1 + computeGapBonus(save.gapLv) + (ct.bossGapAdd || 0) + (mod.weakBonus || 0));
  const hitNorm = slashUnit * mhNorm * 0.16 * echoMul * (1 + elemAdd) * evoMul * critMul * finMul;
  const hitWeak = slashUnit * mhWeak * 2.85 * weakBoost * echoMul * (1 + elemAdd) * evoMul * critMul * finMul;

  const poisePerSec = (0.45 + (ld.parry || 0) * 0.18 + (ld.counter || 0) * 0.12) * (1 + computePoiseBonus(save.poiseLv) + (ct.poiseAdd || 0) + (mod.parryPoiseBonus || 0));
  const cycleBreakSec = bs.poiseMax / Math.max(0.3, poisePerSec);
  const weakFrac = Math.min(0.45, 3.2 / (cycleBreakSec + 3.2));
  const cleaveCd = 14 / (1 + (ld.charge || 0) * 0.12 + (ct.chargeAdd || 0) + (mod.chargeBonus || 0));
  const cleaveDps = (slashUnit * 3.8 * 1.6) / cleaveCd;

  const totalDps = (((1 - weakFrac) * hitNorm + weakFrac * hitWeak) / 1.55 + cleaveDps) * 0.68;
  return { ttk: +(4.0 + bs.maxHp / Math.max(1, totalDps)).toFixed(1), hp: bs.maxHp, evos: evos.length };
}

let issues = 0;
console.log('=== 8-STEP x 8-BOSS (64 MATCHUPS) BALANCE SIMULATION ===');
for (let t = 0; t < 8; t++) {
  const sU = makeArchetype(t, 'under');
  const sC = makeArchetype(t, 'curve');
  const sO = makeArchetype(t, 'over');
  let minC = 999, maxC = 0, maxU = 0;
  for (const bk of Object.keys(DUNGEON_BOSS_PROFILES)) {
    const rU = simulateTTK(sU, bk, t);
    const rC = simulateTTK(sC, bk, t);
    const rO = simulateTTK(sO, bk, t);
    minC = Math.min(minC, rC.ttk); maxC = Math.max(maxC, rC.ttk); maxU = Math.max(maxU, rU.ttk);
    const ok = rC.ttk >= 30 && rC.ttk <= 74 && rU.ttk <= 89;
    if (!ok) { issues++; console.log(`  [TUNE] Step ${t + 1} ${bk}: under=${rU.ttk}s curve=${rC.ttk}s over=${rO.ttk}s`); }
  }
  console.log(`Step ${t + 1} (${DUNGEON_TIER_BALANCE[t].points}Pt, recPow=${DUNGEON_TIER_BALANCE[t].recPower}, curvePow=${computeCombatPower(sC)}): curve ${minC}s~${maxC}s | under max ${maxU}s`);
}
console.log(`SUMMARY: ${64 - issues}/64 matchups in sweet spot (${issues} need tuning)`);
process.exit(issues > 0 ? 1 : 0);
