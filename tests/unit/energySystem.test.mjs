import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ENERGY_MAX,
  ENERGY_PASS_MAX_BONUS,
  ENERGY_REGEN_MS,
  energyMaxFor,
  ENERGY_CAMPAIGN_COST,
  ENERGY_ATTEND_BONUS,
  ENERGY_DAILY_QUEST_BONUS,
  ENERGY_SHOP_MAX_DAILY,
  ENERGY_SHOP_GAIN,
  ENERGY_SHOP_COSTS,
  newEnergyState,
  ensureEnergyState,
  syncEnergy,
  nextEnergyRegenMs,
  formatRegenTimer,
  energyCostForRun,
  canEnterRun,
  consumeEnergyOnClear,
  grantEnergy,
  getEnergyShopOffer,
  buyEnergyWithCoins
} from '../../v2/js/modules/energySystem.js';
import { newSaveMeta, migrateMetaV4 } from '../../v2/js/meta.js';
import { claimAttendanceReward, claimDailyQuestReward } from '../../v2/js/modules/retention.js';

const T0 = 1_700_000_000_000;
const DAY1 = '2026-12-07';
const DAY2 = '2026-12-08';

/* 1. 기본 상수 및 신규·마이그레이션 세이브 초기화 */
assert.equal(ENERGY_MAX, 60);
assert.equal(ENERGY_PASS_MAX_BONUS, 30);
assert.equal(ENERGY_REGEN_MS, 12 * 60 * 1000);
assert.equal(ENERGY_CAMPAIGN_COST, 5);
assert.equal(ENERGY_ATTEND_BONUS, 10);
assert.equal(ENERGY_DAILY_QUEST_BONUS, 5);
assert.equal(ENERGY_SHOP_MAX_DAILY, 2);
assert.equal(ENERGY_SHOP_GAIN, 10);
assert.deepEqual([...ENERGY_SHOP_COSTS], [300, 600]);

const fresh = newSaveMeta();
assert.equal(fresh.energy.cur, 60);
const legacy = { coins: 500, stage: 4 };
migrateMetaV4(legacy);
assert.equal(legacy.energy.cur, 60);
assert.equal(typeof legacy.energy.updatedAt, 'number');

/* 2. 클리어 시 소모(-5) · 무료 모드(0) · 입장 가드 */
const s = { coins: 1000, energy: newEnergyState(T0, DAY1) };
assert.equal(energyCostForRun({ stage: 1 }), 5);
assert.equal(energyCostForRun({ stage: 1, practice: true }), 0);
assert.equal(energyCostForRun({ stage: 1, replay: true }), 0);
assert.equal(energyCostForRun({ stage: 1, sandbox: true }), 0);
assert.equal(energyCostForRun({ stage: 1, drill: true }), 0);
assert.equal(energyCostForRun({ stage: 1, bossOnly: true }), 0);
assert.equal(energyCostForRun({ stage: 1, challenge: 'endless' }), 0);
assert.equal(energyCostForRun({ stage: 1, challenge: 'bossrush' }), 0);
assert.equal(energyCostForRun({ stage: 1, challenge: 'trial' }), 0);

const c1 = consumeEnergyOnClear(s, { stage: 1 }, T0, DAY1);
assert.equal(c1.spent, 5);
assert.equal(c1.cur, 55);
assert.equal(nextEnergyRegenMs(s, T0, DAY1), ENERGY_REGEN_MS);
assert.equal(formatRegenTimer(ENERGY_REGEN_MS), '12:00');
assert.equal(formatRegenTimer(65_000), '01:05');

/* 무료 모드는 클리어해도 기력 0 소모 */
const cFree = consumeEnergyOnClear(s, { stage: 1, challenge: 'bossrush' }, T0, DAY1);
assert.equal(cFree.spent, 0);
assert.equal(cFree.cur, 55);

/* 3. 8분당 +1 자동 회복 · 잔여 시간 보존(드리프트 없음) · 상한 30 캡 · 시계 역전 방어 */
const after50m = T0 + 26 * 60 * 1000; /* 12*2=24분 → +2 회복, 잔여 10분 */
syncEnergy(s, after50m, DAY1);
assert.equal(s.energy.cur, 57);
assert.equal(nextEnergyRegenMs(s, after50m, DAY1), 10 * 60 * 1000);
assert.equal(formatRegenTimer(nextEnergyRegenMs(s, after50m, DAY1)), '10:00');

/* 시계 역전 방어 */
const backInTime = after50m - 600_000;
syncEnergy(s, backInTime, DAY1);
assert.equal(s.energy.cur, 57);
assert.equal(nextEnergyRegenMs(s, backInTime, DAY1), ENERGY_REGEN_MS);

/* 장시간 경과 시 자연회복 상한 30 초과 금지 */
syncEnergy(s, backInTime + 24 * 3600 * 1000, DAY1);
assert.equal(s.energy.cur, 60);
assert.equal(nextEnergyRegenMs(s, backInTime + 24 * 3600 * 1000, DAY1), 0);

/* 4. 부족 시 캠페인 입장 차단 & 무료 모드 허용 */
s.energy.cur = 4;
s.energy.updatedAt = T0;
const enterCamp = canEnterRun(s, { stage: 2 }, T0 + 60_000, DAY1);
assert.equal(enterCamp.ok, false);
assert.equal(enterCamp.cost, 5);
assert.equal(enterCamp.cur, 4);
assert.equal(enterCamp.nextMs, ENERGY_REGEN_MS - 60_000);

const enterTrain = canEnterRun(s, { stage: 2, practice: true }, T0 + 60_000, DAY1);
assert.equal(enterTrain.ok, true);
assert.equal(enterTrain.cost, 0);

const enterChal = canEnterRun(s, { stage: 2, challenge: 'endless' }, T0 + 60_000, DAY1);
assert.equal(enterChal.ok, true);

/* 5. 상한 초과(오버캡) 유지 & 상한 미만 진입 시 타이머 시작 */
s.energy.cur = 58;
s.energy.updatedAt = T0;
grantEnergy(s, 10, T0, DAY1);
assert.equal(s.energy.cur, 68);
syncEnergy(s, T0 + 3600_000, DAY1);
assert.equal(s.energy.cur, 68, '오버캡 기력은 자연 감소하지 않아야 함');
consumeEnergyOnClear(s, { stage: 2 }, T0 + 3600_000, DAY1);
assert.equal(s.energy.cur, 63);
assert.equal(nextEnergyRegenMs(s, T0 + 3600_000, DAY1), 0);
consumeEnergyOnClear(s, { stage: 2 }, T0 + 3600_000, DAY1);
assert.equal(s.energy.cur, 58);
assert.equal(nextEnergyRegenMs(s, T0 + 3600_000, DAY1), ENERGY_REGEN_MS);

/* 6. 상점 엽전 구매 (1회차 300, 2회차 600, 일 2회 한도, 자정 리셋) */
const shopSave = { coins: 1000, energy: newEnergyState(T0, DAY1) };
shopSave.energy.cur = 10;
const o1 = getEnergyShopOffer(shopSave, T0, DAY1);
assert.equal(o1.canBuy, true);
assert.equal(o1.cost, 300);
assert.equal(o1.bought, 0);

const b1 = buyEnergyWithCoins(shopSave, T0, DAY1);
assert.equal(b1.ok, true);
assert.equal(b1.cost, 300);
assert.equal(shopSave.coins, 700);
assert.equal(shopSave.energy.cur, 20);
assert.equal(b1.bought, 1);

const b2 = buyEnergyWithCoins(shopSave, T0, DAY1);
assert.equal(b2.ok, true);
assert.equal(b2.cost, 600);
assert.equal(shopSave.coins, 100);
assert.equal(shopSave.energy.cur, 30);
assert.equal(b2.bought, 2);

const b3 = buyEnergyWithCoins(shopSave, T0, DAY1);
assert.equal(b3.ok, false);
assert.equal(b3.reason, 'limit');

/* 자정(날짜 변경) 후 구매 횟수 초기화 & 엽전 부족 검증 */
const oNextDay = getEnergyShopOffer(shopSave, T0 + 1000, DAY2);
assert.equal(oNextDay.bought, 0);
assert.equal(oNextDay.cost, 300);
assert.equal(oNextDay.canBuy, false);
assert.equal(oNextDay.reason, 'coins');

/* 7. 출석(+10) · 오늘의 수련(+5) 기력 리필 연동 */
const retSave = newSaveMeta();
retSave.energy.cur = 25;
const attRes = claimAttendanceReward(retSave, DAY1);
assert.ok(attRes);
assert.equal(attRes.energy, 0);
assert.equal(retSave.energy.cur, 25);

retSave.daily.prog.q_clear = 1;
const qRes = claimDailyQuestReward(retSave, DAY1, 'q_clear');
assert.ok(qRes);
assert.equal(qRes.energy, 0);
assert.equal(retSave.energy.cur, 25);

/* 8. 방치 수련 완전 제거 회귀 검증 */
const html = fs.readFileSync(new URL('../../v2/index.html', import.meta.url), 'utf8');
assert.equal(html.includes('ov-idle'), false, 'ov-idle 팝업은 제거되어야 함');
assert.equal(html.includes('lobbyEnergy'), false, 'v634: 로비 기력 HUD는 제거되어야 함');
assert.equal(html.includes('btnBuyEnergy'), false, 'v638: CSS로만 숨겨둔 상점 기력 구매 버튼은 제거되어야 함');

const econSrc = fs.readFileSync(new URL('../../v2/js/modules/economy.js', import.meta.url), 'utf8');
assert.equal(econSrc.includes('computeIdleCoins'), false, 'computeIdleCoins는 제거되어야 함');
assert.equal(econSrc.includes('getIdleNotice'), false, 'getIdleNotice는 제거되어야 함');

/* 9. 월정 서약 활성 시 상한 60 -> 90 확장 */
assert.equal(energyMaxFor({}), 60);
assert.equal(energyMaxFor({ seasonPass: { monthlyActive: true } }), 90);
console.log('[energySystem.test] ALL PASSED');
