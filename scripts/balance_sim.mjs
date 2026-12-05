#!/usr/bin/env node
/**
 * scripts/balance_sim.mjs — 심안: 묵검 지속적 밸런스 패치용 실측 시뮬레이터
 * 실제 gameConfig.js · balance.js · meta.js · economy.js · stages.js 수치를 읽어
 * 스테이지별 TTK(처치 타수), HTD(생존 피격 수), 경제 진행 속도를 자동 진단합니다.
 */
import { CFG } from '../v2/js/modules/gameConfig.js';
import { BALANCE_V049 } from '../v2/js/modules/balance.js';
import { STAT_DEFS, SWORDS, RELICS, FORGE_COSTS } from '../v2/js/meta.js';
import { statTotalSpent, actCoinMul, computeCombatPower, stageRecommendedPower } from '../v2/js/modules/economy.js';
import { stageOf, actOf } from '../v2/js/modules/stages.js';

const cfg = Object.assign({}, CFG, BALANCE_V049);

const MILESTONES = [
  { stage: 1,  lv: 2,  atkLv: 0,  hpLv: 0,  coinLv: 0,  runDmgLv: 1 },
  { stage: 4,  lv: 5,  atkLv: 3,  hpLv: 2,  coinLv: 1,  runDmgLv: 2 },
  { stage: 8,  lv: 7,  atkLv: 6,  hpLv: 5,  coinLv: 3,  runDmgLv: 3 },
  { stage: 12, lv: 9,  atkLv: 10, hpLv: 8,  coinLv: 6,  runDmgLv: 4 },
  { stage: 16, lv: 11, atkLv: 14, hpLv: 12, coinLv: 9,  runDmgLv: 5 },
  { stage: 20, lv: 12, atkLv: 17, hpLv: 15, coinLv: 12, runDmgLv: 5 },
  { stage: 32, lv: 14, atkLv: 20, hpLv: 20, coinLv: 15, runDmgLv: 6 },
];

console.log('=== 심안: 묵검 밸런스 실측 시뮬레이션 ===\n');
console.log('St | Act | 내전투력/권장 | 일섬딜 | Imp타수 | Brute타수 | Elite타수 | 영웅HP(정석피격수) | 판당엽전');
console.log('---|-----|---------------|--------|---------|-----------|-----------|---------------------|---------');

for (const m of MILESTONES) {
  const st = stageOf(m.stage);
  const act = actOf(m.stage);
  const myPw = computeCombatPower(m);
  const recPw = stageRecommendedPower(m.stage);
  const dmgSteps = [10, 8, 6, 5, 4, 4, 4, 4];
  let runDmgAdd = 0;
  for (let i = 0; i < m.runDmgLv; i++) runDmgAdd += dmgSteps[i] || 4;
  const slashDmg = Math.round((cfg.dashDmg + runDmgAdd) * (1 + m.atkLv * cfg.atkStep));
  const hpMul = m.stage <= 16 ? (1 + (m.stage - 1) * 0.14 + Math.max(0, m.lv - 1) * 0.08) : ((st.hpScale || 1) * 2.4 + Math.max(0, m.lv - 1) * 0.10);
  const mobHp = (type) => Math.round(cfg.zombieTypes[type].hp * 1.09 * hpMul);
  const impHits = (mobHp('imp') / slashDmg).toFixed(1);
  const bruteHits = (mobHp('brute') / slashDmg).toFixed(1);
  const eliteHits = (mobHp('elite') / slashDmg).toFixed(1);
  const heroHp = cfg.hpBase + m.hpLv * cfg.hpStep;
  const atkScale = m.stage <= 16 ? (1 + (m.stage - 1) * 0.08) : +(2.2 * Math.min(1.6, st.dmgScale || (1 + Math.floor((m.stage - 16) / 6) * 0.12))).toFixed(3);
  const bossHit = Math.round((cfg.bossDmg || 25) * atkScale);
  const htd = (heroHp / bossHit).toFixed(1);
  const runCoins = Math.round((55 * cfg.coinPerKill + cfg.bossCoin) * actCoinMul(act) * (1 + m.coinLv * cfg.coinStep));
  console.log(
    String(m.stage).padStart(2) + ' |  ' + act + '  | ' +
    (myPw + '/' + recPw).padStart(13) + ' | ' +
    String(slashDmg).padStart(6) + ' | ' +
    String(impHits).padStart(7) + ' | ' +
    String(bruteHits).padStart(9) + ' | ' +
    String(eliteHits).padStart(9) + ' | ' +
    (heroHp + ' (' + htd + '방)').padStart(19) + ' | ' +
    String(runCoins).padStart(7)
  );
}

const statSink = STAT_DEFS.reduce((acc, d) => acc + statTotalSpent(d.maxLv), 0);
const totalSink = statSink + SWORDS.reduce((a, x) => a + x.price, 0) + SWORDS.length * FORGE_COSTS.reduce((a, f) => a + f.coins, 0) + RELICS.reduce((a, r) => a + r.price, 0);
console.log(`\n[경제 요약] 기량 5축 풀강: ${statSink.toLocaleString()}엽전 | 총 영구 성장: ${totalSink.toLocaleString()}엽전`);
