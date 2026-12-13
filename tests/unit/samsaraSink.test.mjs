import assert from 'node:assert/strict';
import {
  SAMSARA_SINK_DEFS,
  SAMSARA_SMELT_DEFS,
  isSamsaraSinkUnlocked,
  ensureSamsaraSink,
  samsaraSinkLv,
  samsaraSinkCost,
  canUpgradeSamsaraSink,
  upgradeSamsaraSink,
  smeltSamsaraMat,
  buyInkWithCoins,
  INK_SHOP_DAILY_CAP,
  SAMSARA_SMELT_DAILY_CAP,
  samsaraSinkBonuses,
  formatSinkCostLabel
} from '../../v2/js/modules/samsaraSink.js';

/* 1. 16장 미돌파 시 잠금 */
const preSave = { stage: 16, maxStage: 16, stars: { 15: 3 }, coins: 999999, ink: 999, steel: 999, jade: 999 };
assert.equal(isSamsaraSinkUnlocked(preSave), false);
assert.equal(canUpgradeSamsaraSink(preSave, 'blade').reason, 'locked');
assert.equal(upgradeSamsaraSink(preSave, 'blade').ok, false);
assert.equal(smeltSamsaraMat(preSave, 'smelt_steel').reason, 'locked');

/* 2. 16장 돌파(윤회 진입) 시 해금 및 3축 연성 */
const postSave = { stage: 17, maxStage: 17, stars: { 16: 3 }, coins: 500000, ink: 200, steel: 100, jade: 100 };
assert.equal(isSamsaraSinkUnlocked(postSave), true);
ensureSamsaraSink(postSave);
assert.deepEqual(postSave.samsaraSink, { blade: 0, aegis: 0, insight: 0 });

const bCost0 = samsaraSinkCost('blade', 0);
assert.ok(bCost0.coins > 0 && bCost0.steel > 0 && bCost0.ink > 0);
assert.equal(upgradeSamsaraSink(postSave, 'blade').ok, true);
assert.equal(samsaraSinkLv(postSave, 'blade'), 1);

assert.equal(upgradeSamsaraSink(postSave, 'aegis').ok, true);
assert.equal(samsaraSinkLv(postSave, 'aegis'), 1);

assert.equal(upgradeSamsaraSink(postSave, 'insight').ok, true);
assert.equal(samsaraSinkLv(postSave, 'insight'), 1);

const bonuses = samsaraSinkBonuses(postSave);
assert.equal(bonuses.dmgMul, 1.015);
assert.equal(bonuses.hpAdd, 15);
assert.equal(bonuses.poiseAdd, 0.015);
assert.equal(bonuses.critAdd, 0.005);
assert.equal(bonuses.bossGapAdd, 0.02);
assert.equal(bonuses.totalLv, 3);

/* 3. 윤회 주조 (엽전 -> 백련철/영옥) */
const prevSteel = postSave.steel;
const prevCoins = postSave.coins;
const smRes = smeltSamsaraMat(postSave, 'smelt_steel');
assert.equal(smRes.ok, true);
assert.equal(postSave.steel, prevSteel + 5);
assert.equal(postSave.coins, prevCoins - 20000);

assert.equal(SAMSARA_SINK_DEFS.length, 3);
assert.equal(SAMSARA_SMELT_DEFS.length, 3);
assert.ok(formatSinkCostLabel(bCost0).includes('엽전'));

/* 4. 먹묵 대량 정련 · 일괄 주조(x5) · 일일 상한 검증 */
const inkSmelt = smeltSamsaraMat(postSave, 'smelt_ink', 2, '2026-12-13');
assert.equal(inkSmelt.ok, true);
assert.equal(inkSmelt.batches, 2);
assert.equal(inkSmelt.gain, 400);
assert.equal(inkSmelt.cost, 28000);

const capSave = { stage: 20, maxStage: 20, coins: 9999999, steel: 0, ink: 0 };
const batchMax = smeltSamsaraMat(capSave, 'smelt_steel', 20, '2026-12-13');
assert.equal(batchMax.ok, true);
assert.equal(batchMax.batches, SAMSARA_SMELT_DAILY_CAP);
assert.equal(smeltSamsaraMat(capSave, 'smelt_steel', 1, '2026-12-13').reason, 'limit');

/* 5. 상점 먹묵 교환 일일 상한(20회/일) 검증 */
const inkBuyAll = buyInkWithCoins(capSave, 99, '2026-12-13');
assert.equal(inkBuyAll.ok, true);
assert.equal(inkBuyAll.batches, INK_SHOP_DAILY_CAP);
assert.equal(buyInkWithCoins(capSave, 1, '2026-12-13').reason, 'limit');

console.log('SAMSARA SINK UNIT TESTS PASSED');
