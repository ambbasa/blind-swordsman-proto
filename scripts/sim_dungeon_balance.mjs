/* scripts/sim_dungeon_balance.mjs — 심안: 묵검 일일 비경 4등급 × 8보스 × 3성장곡선 정량 밸런스 시뮬레이터 */

import { codexTreeBonuses } from '../v2/js/meta.js';
function newSave(){ return { stage:1, atkLv:0, hpLv:0, gapLv:0, poiseLv:0, coinLv:0, swords:{owned:{muk:1},equipped:'muk',forge:{}}, relics:{owned:{},equipped:[],engrave:{}}, codexTree:{}, codexEssence:{flash:0,flame:0,frost:0,poison:0,shadow:0} }; }
import { computeCombatPower } from '../v2/js/modules/economy.js';
import { computeAtkBonus, computeGapBonus, computePoiseBonus } from '../v2/js/modules/combat.js';
import { RUN_UPGRADES } from '../v2/js/modules/upgrades.js';
import {
  DUNGEON_BOSS_PROFILES, DUNGEON_TIER_BALANCE,
  getDungeonBossStats, recommendedLoadoutFor, activeEvosForLoadout
} from '../v2/js/modules/dungeonLoadout.js';

const DMG_STEPS = RUN_UPGRADES.find((u) => u.id === 'dmg').steps;

function makeArchetype(tier, profile) {
  const s = newSave();
  const curve = [
    { stage: 2,  atk: 3,  hp: 2,  gap: 1, poise: 1, sword: 'muk',     forge: 0, rel: 0, codex: 0 },
    { stage: 6,  atk: 9,  hp: 7,  gap: 3, poise: 3, sword: 'hwa',     forge: 3, rel: 2, codex: 4 },
    { stage: 10, atk: 15, hp: 12, gap: 6, poise: 5, sword: 'gwi',     forge: 6, rel: 5, codex: 10 },
    { stage: 14, atk: 20, hp: 18, gap: 9, poise: 8, sword: 'breaker', forge: 9, rel: 8, codex: 18 }
  ][tier];
  const mult = profile === 'under' ? 0.65 : (profile === 'over' ? 1.35 : 1.0);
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

export function simulateTTK(save, bossKey, tier) {
  const bs = getDungeonBossStats(bossKey, tier);
  const ld = recommendedLoadoutFor(bossKey, tier);
  const evos = activeEvosForLoadout(ld);
  const mod = bs.profile.mod || {};
  const ct = codexTreeBonuses(save);

  let baseSlash = 36;
  const dmgLv = ld.dmg || 0;
  for (let i = 0; i < dmgLv && i < DMG_STEPS.length; i++) baseSlash += DMG_STEPS[i];

  const atkMul = 1 + computeAtkBonus(save.atkLv) + (save.swords.forge[save.swords.equipped] || 0) * 0.04;
  const codexMul = (ct.dmgMul || 1);
  const slashUnit = baseSlash * atkMul * codexMul;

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
  const hitNorm = slashUnit * mhNorm * 0.32 * echoMul * (1 + elemAdd) * evoMul * critMul * finMul;
  const hitWeak = slashUnit * mhWeak * 2.35 * weakBoost * echoMul * (1 + elemAdd) * evoMul * critMul * finMul;

  const poisePerSec = (0.45 + (ld.parry || 0) * 0.18 + (ld.counter || 0) * 0.12) * (1 + computePoiseBonus(save.poiseLv) + (ct.poiseAdd || 0) + (mod.parryPoiseBonus || 0));
  const cycleBreakSec = bs.poiseMax / Math.max(0.3, poisePerSec);
  const groggySec = 3.2;
  const weakFrac = Math.min(0.45, groggySec / (cycleBreakSec + groggySec));

  const cleaveCd = 14 / (1 + (ld.charge || 0) * 0.12 + (ct.chargeAdd || 0) + (mod.chargeBonus || 0));
  const cleaveDps = (slashUnit * 3.8 * 1.6) / cleaveCd;

  // Realistic combat uptime: 30% boss casting/dodge downtime + 4.0s phase-cut invuln
  const avgStrokeDps = ((1 - weakFrac) * hitNorm + weakFrac * hitWeak) / 1.55;
  const totalDps = (avgStrokeDps + cleaveDps) * 0.68;
  const ttk = 4.0 + bs.maxHp / Math.max(1, totalDps);
  return { ttk: +ttk.toFixed(1), dps: Math.round(totalDps), hp: bs.maxHp, evos: evos.length, pow: computeCombatPower(save) };
}

let issues = 0;
console.log('=== DAILY DUNGEON BALANCE SIMULATION (Target on-curve TTK: 38s ~ 72s / 90s cap) ===');
for (let t = 0; t < 4; t++) {
  const sUnder = makeArchetype(t, 'under');
  const sCurve = makeArchetype(t, 'curve');
  const sOver = makeArchetype(t, 'over');
  console.log(`\n[Tier ${t}: ${DUNGEON_TIER_BALANCE[t].name}] recPow=${DUNGEON_TIER_BALANCE[t].recPower} | underPow=${computeCombatPower(sUnder)} curvePow=${computeCombatPower(sCurve)} overPow=${computeCombatPower(sOver)}`);
  for (const bk of Object.keys(DUNGEON_BOSS_PROFILES)) {
    const rU = simulateTTK(sUnder, bk, t);
    const rC = simulateTTK(sCurve, bk, t);
    const rO = simulateTTK(sOver, bk, t);
    const ok = rC.ttk >= 38 && rC.ttk <= 72 && rU.ttk <= 88;
    if (!ok) issues++;
    console.log(`  ${bk.padEnd(13)} HP=${String(rC.hp).padStart(5)} | under=${String(rU.ttk).padStart(5)}s | curve=${String(rC.ttk).padStart(5)}s | over=${String(rO.ttk).padStart(5)}s | evos=${rC.evos}  ${ok ? 'OK' : '<-- TUNE!'}`);
  }
}
console.log(`\nSUMMARY: ${32 - issues}/32 matchups in sweet spot (${issues} need tuning)`);
process.exit(issues > 0 ? 1 : 0);
