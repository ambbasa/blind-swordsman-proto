#!/usr/bin/env node
/**
 * scripts/balance_sim.mjs — 심안: 묵검 지속적 밸런스 패치용 실측 시뮬레이터 (v526)
 * 실제 gameConfig.js · balance.js · meta.js · economy.js · stages.js · combat.js · dailyDungeon.js 수치를 읽어
 * 전체 성장 축(기량+검강화+도감+유물각인)과 v526 합연산 버킷/소프트캡 기준으로
 * 스테이지별 잡몹·보스 TTK, HTD(생존 피격 수), 전투력 정합성, 경제 진행 속도를 자동 진단합니다.
 */
import { CFG } from '../v2/js/modules/gameConfig.js';
import { BALANCE_V049 } from '../v2/js/modules/balance.js';
import { STAT_DEFS, SWORDS, RELICS, FORGE_COSTS, codexTreeBonuses } from '../v2/js/meta.js';
import { statTotalSpent, actCoinMul, computeCombatPower, stageRecommendedPower } from '../v2/js/modules/economy.js';
import { computeDashDmg, computeConditionalDmgMul, applyDashDmgSoftCap } from '../v2/js/modules/combat.js';
import { equippedRelicEngraveAtkBonus } from '../v2/js/modules/dailyDungeon.js';
import { RUN_UPGRADES } from '../v2/js/modules/upgrades.js';
import { stageOf, actOf } from '../v2/js/modules/stages.js';

const cfg = Object.assign({}, CFG, BALANCE_V049);
const B_TBL = [820,1020,1280,1780,2100,2480,2900,3380,3900,4450,5050,5750,6450,7200,8050,8950];
const DMG_STEPS = RUN_UPGRADES.find((u) => u.id === 'dmg').steps;

function makeProgressionSave(s) {
  const t = Math.min(1, (s - 1) / 15);
  const over = Math.max(0, s - 16);
  const atkLv = Math.min(s > 16 ? 30 : 20, Math.round(1 + t * 19 + over * 0.55));
  const hpLv = Math.min(s > 16 ? 30 : 20, Math.round(1 + t * 18 + over * 0.55));
  const gapLv = Math.min(s > 16 ? 15 : 10, Math.round(t * 10 + over * 0.25));
  const poiseLv = Math.min(s > 16 ? 15 : 10, Math.round(t * 9 + over * 0.25));
  const coinLv = Math.round(t * 10 + over * 0.3);
  const forgeLv = Math.min(10, Math.round(t * 10));
  const codexPts = Math.min(25, Math.round(t * 20 + over * 0.3));
  const relEngrave = Math.min(5, Math.round(t * 4.5 + over * 0.05));
  const swords = ['muk', 'seori', 'hwa', 'cheong', 'gwi', 'thunder', 'breaker'];
  const sw = swords[Math.min(swords.length - 1, Math.floor(t * swords.length))];
  const relList = s < 3 ? [] : (s < 8 ? ['oldbell'] : ['oldbell', 'needle']);
  const relEngMap = {};
  for (const r of relList) relEngMap[r] = relEngrave;
  const save = {
    stage: s, atkLv, hpLv, gapLv, poiseLv, coinLv,
    swords: { owned: { [sw]: 1 }, equipped: sw, forge: { [sw]: forgeLv } },
    relics: { owned: Object.fromEntries(relList.map((r) => [r, 1])), equipped: relList, engrave: relEngMap },
    codexTree: {},
    codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 },
    samsaraSink: over > 0 ? { blade: Math.min(30, Math.round(over * 1.1)), aegis: Math.min(30, Math.round(over * 1.1)), insight: Math.min(25, Math.round(over * 0.9)) } : {}
  };
  const nodes = ['flash_atk', 'flame_dmg', 'frost_poise', 'poison_fin', 'shadow_back'];
  let rem = codexPts;
  for (let i = 0; rem > 0 && i < 25; i++) {
    const id = nodes[i % nodes.length];
    if ((save.codexTree[id] || 0) < 5) { save.codexTree[id] = (save.codexTree[id] || 0) + 1; rem--; }
  }
  return save;
}

const MILESTONES = [1, 4, 8, 12, 16, 20, 24, 32];

console.log('=== 심안: 묵검 밸런스 실측 시뮬레이션 (v526 전체 성장축 + 소프트캡) ===\n');
console.log('St | Act | 내전투력/권장 | 표준일섬 | Imp/Brute/Elite | 보스HP | 표준보스(타/초) | 영웅HP(피격수) | 판당엽전');
console.log('---|-----|---------------|----------|-----------------|--------|-----------------|----------------|---------');

for (const s of MILESTONES) {
  const st = stageOf(s);
  const act = actOf(s);
  const save = makeProgressionSave(s);
  const lv = s <= 16 ? Math.round(2 + ((s - 1) / 15) * 9) : Math.min(16, 11 + Math.round((s - 16) * 0.25));
  const runDmgLv = s <= 16 ? Math.min(6, 1 + Math.floor(s / 2.8)) : Math.min(8, 6 + Math.floor((s - 16) / 6));
  const myPw = computeCombatPower(save);
  const recPw = stageRecommendedPower(s);

  let runDmgAdd = 0;
  for (let i = 0; i < runDmgLv; i++) runDmgAdd += DMG_STEPS[i] || 4;
  const ct = codexTreeBonuses(save);
  const forgeMul = 1 + (save.swords.forge[save.swords.equipped] || 0) * 0.04;
  const engraveAdd = equippedRelicEngraveAtkBonus(save);
  const effBase = (cfg.dashDmg + runDmgAdd) * (ct.dmgMul || 1) * forgeMul * (1 + engraveAdd);

  const cond = s >= 4 ? { needleAdd: 0.20, bellAdd: s >= 8 ? 0.12 : 0 } : {};
  const core = computeDashDmg({ baseDashDmg: effBase, combo: 10, atkLv: save.atkLv, bloodRelicActive: false, monoSealStacks: 1, cfg });
  const stdHit = Math.round(effBase * applyDashDmgSoftCap((core / effBase) * 1.25 * computeConditionalDmgMul(cond)));

  const hpMul = s <= 16 ? (1 + (s - 1) * 0.14 + Math.max(0, lv - 1) * 0.08) : ((st.hpScale || 1) * 2.4 + Math.max(0, lv - 1) * 0.10);
  const mobHp = (type) => Math.round(cfg.zombieTypes[type].hp * 1.09 * hpMul);
  const mobStr = `${(mobHp('imp') / stdHit).toFixed(1)}/${(mobHp('brute') / stdHit).toFixed(1)}/${(mobHp('elite') / stdHit).toFixed(1)}`;

  const baseBossHp = s <= 16 ? B_TBL[s - 1] : Math.round(B_TBL[15] * (st.hpScale || (1 + (s - 16) * 0.09)));
  const bossHp = Math.round(baseBossHp * (1 + Math.min(10, Math.max(0, lv - 1)) * 0.16));
  const bossHits = (bossHp / stdHit).toFixed(1);
  const bossTtk = Math.round(bossHp / (stdHit * 1.15 * 1.20));

  const heroHp = cfg.hpBase + save.hpLv * cfg.hpStep + (ct.hpAdd || 0);
  const atkScale = s <= 16 ? (1 + (s - 1) * 0.08) : +(2.2 * Math.min(1.6, st.dmgScale || (1 + Math.floor((s - 16) / 6) * 0.12))).toFixed(3);
  const bossHit = Math.round((cfg.bossDmg || 25) * atkScale);
  const htd = (heroHp / bossHit).toFixed(1);
  const runCoins = Math.round((55 * cfg.coinPerKill + cfg.bossCoin) * actCoinMul(act) * (1 + save.coinLv * cfg.coinStep));

  console.log(
    String(s).padStart(2) + ' |  ' + act + '  | ' +
    (myPw + '/' + recPw).padStart(13) + ' | ' +
    String(stdHit).padStart(8) + ' | ' +
    mobStr.padStart(15) + ' | ' +
    String(bossHp).padStart(6) + ' | ' +
    `${bossHits}t / ${bossTtk}s`.padStart(15) + ' | ' +
    `${heroHp} (${htd}방)`.padStart(14) + ' | ' +
    String(runCoins).padStart(7)
  );
}

const statSink = STAT_DEFS.reduce((acc, d) => acc + statTotalSpent(d.maxLv), 0);
const totalSink = statSink + SWORDS.reduce((a, x) => a + x.price, 0) + SWORDS.length * FORGE_COSTS.reduce((a, f) => a + f.coins, 0) + RELICS.reduce((a, r) => a + r.price, 0);
console.log(`\n[경제 요약] 기량 5축 풀강: ${statSink.toLocaleString()}엽전 | 총 영구 성장: ${totalSink.toLocaleString()}엽전`);
