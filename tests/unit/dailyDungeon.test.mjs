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
  resolveDungeonTier,
  trialScheduleForDate,
  resolveTrialSchool,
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
import {
  bossKeyForDungeon,
  getDungeonBossStats,
  tierPointBudget,
  loadoutPointsUsed,
  recommendedLoadoutFor,
  saveDungeonLoadout,
  getSavedLoadout,
  activeEvosForLoadout
} from '../../v2/js/modules/dungeonLoadout.js';
import { newSaveMeta, migrateMetaV4, FORGE_COSTS } from '../../v2/js/meta.js';

const T0 = 1_700_000_000_000;
const MON = '2026-12-07'; /* 월: 섬광 */
const THU = '2026-12-10'; /* 목: 맹독 */
const SAT = '2026-12-12'; /* 토: 주말 전 유파 개방 */

/* 1. 일일 비경 4종(사방 비전각 포함) 및 상수 검증 */
assert.equal(DAILY_DUNGEONS.length, 4);
assert.equal(DAILY_DUNGEON_MAX_RUNS, 2);
assert.equal(DAILY_DUNGEON_SECOND_COST, 10);
assert.equal(DAILY_DUNGEON_TIME_SEC, 90);
assert.ok(dungeonDef('vault') && dungeonDef('furnace') && dungeonDef('archive') && dungeonDef('trial'));
assert.equal(dungeonDef('unknown'), null);

/* 2. 막별 난이도 4단계 자동 해금 + 수동 등급 선택 상한 클램프 */
assert.equal(dungeonTierForSave({ stage: 1 }), 0);
assert.equal(dungeonTierForSave({ stage: 5 }), 1);
assert.equal(dungeonTierForSave({ stage: 9 }), 2);
assert.equal(dungeonTierForSave({ stage: 13 }), 3);
assert.equal(resolveDungeonTier({ stage: 9 }, 1), 1, '해금된 하위 등급 수동 선택 허용');
assert.equal(resolveDungeonTier({ stage: 5 }, 3), 1, '미해금 상위 등급 선택 시 상한 클램프');
assert.equal(DUNGEON_TIER_NAMES[3], '극급');

/* 3. 월~금 요일제 + 주말 5유파 개방 검증 */
assert.equal(trialScheduleForDate(MON).isWeekend, false);
assert.deepEqual(trialScheduleForDate(MON).allowedSchools, ['flash']);
assert.equal(resolveTrialSchool(MON, 'poison'), 'flash', '월요일에는 섬광만 허용');
assert.deepEqual(trialScheduleForDate(THU).allowedSchools, ['poison']);
assert.equal(trialScheduleForDate(SAT).isWeekend, true);
assert.equal(trialScheduleForDate(SAT).allowedSchools.length, 5);
assert.equal(resolveTrialSchool(SAT, 'poison'), 'poison', '주말에는 맹독 선택 가능');

/* 4. 사방 비전각 클리어 시 해당 유파 전용 재화만 정확히 지급 */
const s = newSaveMeta();
s.stage = 9; /* 상급(tier 2) */
s.coins = 0; s.ink = 0; s.steel = 0; s.jade = 0;
s.energy.cur = 30; s.energy.updatedAt = T0;

const tr1 = completeDailyDungeon(s, 'trial', T0, THU, { tier: 2, trialSchool: 'poison' });
assert.ok(tr1);
assert.equal(tr1.trialSchool, 'poison');
assert.equal(s.codexEssence.poison, 7);
assert.equal(s.codexEssence.flash, 0);
assert.match(formatDungeonRewardLabel(tr1.reward), /독사 진액 7/);

/* 5. 기존 비경 1회차 무료 → 2회차 기력 -10 → 3회차 차단 → 자정 리셋 */
const chk1 = canEnterDailyDungeon(s, 'furnace', T0, MON);
assert.equal(chk1.ok, true);
assert.equal(chk1.cost, 0);
const r1 = completeDailyDungeon(s, 'furnace', T0, MON);
assert.equal(r1.energySpent, 0);
assert.equal(s.steel, 5);
const r2 = completeDailyDungeon(s, 'furnace', T0, MON);
assert.equal(r2.energySpent, 10);
assert.equal(s.energy.cur, 20);
assert.equal(canEnterDailyDungeon(s, 'furnace', T0, MON).reason, 'limit');
assert.equal(canEnterDailyDungeon(s, 'furnace', T0 + 1000, THU).ok, true);

/* 6. 비경 진법(보스별 특성 프리셋) 저장·불러오기·포인트 상한·진화 미리보기 */
assert.equal(tierPointBudget(0), 10);
assert.equal(tierPointBudget(3), 22);
const recFrost = recommendedLoadoutFor('trial_frost', 2);
assert.equal(loadoutPointsUsed(recFrost), 18);
assert.ok(activeEvosForLoadout(recFrost).length >= 2);

const saved = saveDungeonLoadout(s, bossKeyForDungeon('trial', 'poison'), { poison: 5, charge: 5, dash: 4, dmg: 8 }, 1);
assert.equal(loadoutPointsUsed(saved), 14, '중급 14Pt 상한 초과분 자동 클램프');
assert.deepEqual(getSavedLoadout(s, 'trial_poison', 1), saved);
assert.ok(getDungeonBossStats('trial_poison', 2).maxHp > getDungeonBossStats('trial_poison', 0).maxHp);

/* 7. 백련철·영옥 계약 유지 */
for (let i = 0; i < 5; i++) assert.equal(FORGE_COSTS[i].steel, 0);
for (let i = 5; i < 10; i++) assert.ok(FORGE_COSTS[i].steel > 0);
const rs = newSaveMeta();
rs.coins = 10000; rs.jade = 50; rs.relics.owned.oldbell = 1; rs.relics.equipped = ['oldbell'];
for (let lv = 1; lv <= RELIC_ENGRAVE_MAX; lv++) assert.equal(engraveRelic(rs, 'oldbell').ok, true);
assert.equal(equippedRelicEngraveAtkBonus(rs), 0.15);

/* 8. 구 세이브 마이그레이션 검증 */
const legacy = { coins: 100, stage: 3 };
migrateMetaV4(legacy);
assert.equal(legacy.codexEssence.poison, 0);
assert.ok(legacy.dungeonLoadouts && typeof legacy.dungeonLoadouts === 'object');
ensureDungeonState(legacy, MON);
assert.equal(dungeonCostForNextRun(legacy, 'trial', MON), 0);

console.log('[dailyDungeon.test] ALL PASSED');
