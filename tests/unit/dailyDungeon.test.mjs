import assert from 'node:assert/strict';
import {
  DAILY_DUNGEONS,
  DAILY_DUNGEON_MAX_RUNS,
  DAILY_DUNGEON_SECOND_COST,
  DAILY_DUNGEON_TIME_SEC,
  DUNGEON_TIER_NAMES,
  RELIC_ENGRAVE_MAX,
  dungeonDef,
  ensureDungeonState,
  dungeonTierForSave,
  dungeonRewardsFor,
  dungeonCostForNextRun,
  canEnterDailyDungeon,
  completeDailyDungeon,
  formatDungeonRewardLabel,
  relicEngraveLv,
  relicEngraveCost,
  engraveRelic,
  equippedRelicEngraveAtkBonus
} from '../../v2/js/modules/dailyDungeon.js';
import { newSaveMeta, migrateMetaV4, FORGE_COSTS } from '../../v2/js/meta.js';

const T0 = 1_700_000_000_000;
const DAY1 = '2026-12-07';
const DAY2 = '2026-12-08';

/* 1. 일일 비경 3종 및 상수 검증 */
assert.equal(DAILY_DUNGEONS.length, 3);
assert.equal(DAILY_DUNGEON_MAX_RUNS, 2);
assert.equal(DAILY_DUNGEON_SECOND_COST, 10);
assert.equal(DAILY_DUNGEON_TIME_SEC, 90);
assert.ok(dungeonDef('vault') && dungeonDef('furnace') && dungeonDef('archive'));
assert.equal(dungeonDef('unknown'), null);

/* 2. 막별 난이도 4단계 자동 해금 및 보상 스케일링 */
assert.equal(dungeonTierForSave({ stage: 1 }), 0);
assert.equal(dungeonTierForSave({ stage: 5 }), 1);
assert.equal(dungeonTierForSave({ stage: 9 }), 2);
assert.equal(dungeonTierForSave({ stage: 13 }), 3);
assert.equal(DUNGEON_TIER_NAMES[3], '극급');
assert.ok(dungeonRewardsFor('vault', 3).coins > dungeonRewardsFor('vault', 0).coins);
assert.ok(dungeonRewardsFor('furnace', 2).steel > dungeonRewardsFor('furnace', 0).steel);
assert.ok(dungeonRewardsFor('archive', 2).jade > dungeonRewardsFor('archive', 0).jade);

/* 3. 1회차 무료(0) → 2회차 기력 -10 → 3회차 차단(limit) → 자정 리셋 */
const s = newSaveMeta();
s.stage = 9; /* 상급(tier 2) */
s.coins = 0;
s.ink = 0;
s.steel = 0;
s.jade = 0;
s.energy.cur = 30;
s.energy.updatedAt = T0;

const chk1 = canEnterDailyDungeon(s, 'furnace', T0, DAY1);
assert.equal(chk1.ok, true);
assert.equal(chk1.cost, 0);
assert.equal(chk1.tier, 2);

const r1 = completeDailyDungeon(s, 'furnace', T0, DAY1);
assert.ok(r1);
assert.equal(r1.energySpent, 0);
assert.equal(s.energy.cur, 30);
assert.equal(r1.clears, 1);
assert.equal(s.steel, 5);
assert.equal(s.ink, 15);
assert.match(formatDungeonRewardLabel(r1.reward), /백련철 5/);

const chk2 = canEnterDailyDungeon(s, 'furnace', T0, DAY1);
assert.equal(chk2.ok, true);
assert.equal(chk2.cost, 10);

const r2 = completeDailyDungeon(s, 'furnace', T0, DAY1);
assert.ok(r2);
assert.equal(r2.energySpent, 10);
assert.equal(s.energy.cur, 20);
assert.equal(r2.clears, 2);
assert.equal(s.steel, 10);

const chk3 = canEnterDailyDungeon(s, 'furnace', T0, DAY1);
assert.equal(chk3.ok, false);
assert.equal(chk3.reason, 'limit');
assert.equal(completeDailyDungeon(s, 'furnace', T0, DAY1), null);

/* 자정 리셋 후 다시 1회차 무료 입장 가능 */
const chkNext = canEnterDailyDungeon(s, 'furnace', T0 + 1000, DAY2);
assert.equal(chkNext.ok, true);
assert.equal(chkNext.cost, 0);

/* 2회차 기력 부족 시 차단 */
completeDailyDungeon(s, 'archive', T0 + 1000, DAY2);
s.energy.cur = 5;
s.energy.updatedAt = T0 + 1000;
const chkLow = canEnterDailyDungeon(s, 'archive', T0 + 1000, DAY2);
assert.equal(chkLow.ok, false);
assert.equal(chkLow.reason, 'energy');
assert.equal(chkLow.cost, 10);

/* 4. 백련철 → 무구 초월 연성(6~10단) 전용 재료 계약 */
for (let i = 0; i < 5; i++) assert.equal(FORGE_COSTS[i].steel, 0, '1~5단 기본 벼림은 백련철 0');
for (let i = 5; i < 10; i++) assert.ok(FORGE_COSTS[i].steel > 0, '6~10단 초월 연성은 백련철 필수');

/* 5. 영옥 조각 → 유물 각인(+1~+5단) 및 장착 일섬 피해 보너스 */
const rs = newSaveMeta();
rs.coins = 10000;
rs.jade = 50;
rs.relics.owned.oldbell = 1;
rs.relics.equipped = ['oldbell'];

assert.equal(relicEngraveLv(rs, 'oldbell'), 0);
assert.equal(equippedRelicEngraveAtkBonus(rs), 0);

for (let lv = 1; lv <= RELIC_ENGRAVE_MAX; lv++) {
  const res = engraveRelic(rs, 'oldbell');
  assert.equal(res.ok, true);
  assert.equal(res.lv, lv);
}
assert.equal(relicEngraveLv(rs, 'oldbell'), 5);
assert.equal(relicEngraveCost(5), null);
assert.equal(engraveRelic(rs, 'oldbell').reason, 'max_level');
assert.equal(equippedRelicEngraveAtkBonus(rs), 0.15);

/* 미장착 유물은 공격 보너스 미적용 */
rs.relics.equipped = [];
assert.equal(equippedRelicEngraveAtkBonus(rs), 0);

/* 6. 구 세이브 마이그레이션 검증 */
const legacy = { coins: 100, stage: 3 };
migrateMetaV4(legacy);
assert.equal(legacy.steel, 0);
assert.equal(legacy.jade, 0);
assert.ok(legacy.dailyDungeon && legacy.dailyDungeon.clears);
ensureDungeonState(legacy, DAY1);
assert.equal(dungeonCostForNextRun(legacy, 'vault', DAY1), 0);

console.log('[dailyDungeon.test] ALL PASSED');
