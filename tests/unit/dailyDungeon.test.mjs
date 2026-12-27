import assert from 'node:assert/strict';
import {
  DAILY_DUNGEONS,
  DAILY_DUNGEON_MAX_RUNS,
  DAILY_DUNGEON_SECOND_COST,
  DAILY_DUNGEON_TIME_SEC,
  DUNGEON_MAX_STEP,
  RELIC_ENGRAVE_MAX,
  dungeonDef,
  isDungeonUnlocked,
  ensureDungeonState,
  dungeonUnlockedStep,
  dungeonSelectedStep,
  setDungeonSelectedStep,
  trialScheduleForDate,
  resolveTrialSchool,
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
  activeEvosForLoadout,
  initDailyDungeonRun,
  applyDailyDungeonLoadout,
  applyDungeonBossOverride
} from '../../v2/js/modules/dungeonLoadout.js';
import { newSaveMeta, migrateMetaV4, FORGE_COSTS } from '../../v2/js/meta.js';

const T0 = 1_700_000_000_000;
const MON = '2026-12-07';
const THU = '2026-12-10';
const SAT = '2026-12-12';

/* 1. 일일 비경 4종 순서 및 장 클리어 순차 해금 (도깨비 2장 -> 비전각 4장 -> 먹샘 6장 -> 서고 8장) */
assert.deepEqual(DAILY_DUNGEONS.map((d) => d.id), ['vault', 'trial', 'furnace', 'archive']);
assert.deepEqual(DAILY_DUNGEONS.map((d) => d.unlockStage), [2, 4, 6, 8]);
assert.equal(DUNGEON_MAX_STEP, 8);
assert.equal(DAILY_DUNGEON_MAX_RUNS, 2);
assert.equal(DAILY_DUNGEON_SECOND_COST, 10);
assert.equal(DAILY_DUNGEON_TIME_SEC, 90);

const s0 = newSaveMeta();
s0.stage = 1; s0.stars = {};
assert.equal(isDungeonUnlocked(s0, 'vault'), false);
assert.equal(canEnterDailyDungeon(s0, 'vault', T0, MON).reason, 'locked');

s0.stars = { 2: 1 };
assert.equal(isDungeonUnlocked(s0, 'vault'), true);
assert.equal(isDungeonUnlocked(s0, 'trial'), false);

s0.stars = { 2: 1, 4: 1 };
assert.equal(isDungeonUnlocked(s0, 'trial'), true);
assert.equal(isDungeonUnlocked(s0, 'furnace'), false);

s0.stars = { 2: 1, 4: 1, 6: 1 };
assert.equal(isDungeonUnlocked(s0, 'furnace'), true);
assert.equal(isDungeonUnlocked(s0, 'archive'), false);

s0.stars = { 2: 1, 4: 1, 6: 1, 8: 1 };
assert.equal(isDungeonUnlocked(s0, 'archive'), true);

/* 2. 던전별 개별 1~8단계 해금 및 독립 선택 */
assert.equal(dungeonUnlockedStep(s0, 'vault'), 1);
assert.equal(dungeonUnlockedStep(s0, 'furnace'), 1);
assert.equal(setDungeonSelectedStep(s0, 'vault', 5), 1, '미해금 5단계 선택 시 1단계로 클램프');

s0.energy.cur = 30; s0.energy.updatedAt = T0;
const v1 = completeDailyDungeon(s0, 'vault', T0, MON);
assert.equal(v1.step, 1);
assert.equal(dungeonUnlockedStep(s0, 'vault'), 2, '도깨비 1단계 클리어 -> 2단계 해금');
assert.equal(dungeonUnlockedStep(s0, 'furnace'), 1, '먹샘은 독립적으로 1단계 유지');
assert.equal(dungeonSelectedStep(s0, 'vault'), 2);

/* 자정 리셋 시 일일 횟수만 초기화되고 maxStep은 보존 */
ensureDungeonState(s0, THU);
assert.equal(dungeonUnlockedStep(s0, 'vault'), 2, '자정 리셋 후에도 해금 단계 보존');
assert.equal(dungeonCostForNextRun(s0, 'vault', THU), 0);

/* 3. 매일 5유파 자유 선택 + 요일 추천 유파 +25% 보너스 + 사방 비전각 전용 재화 지급 */
assert.equal(trialScheduleForDate(MON).isWeekend, false);
assert.equal(trialScheduleForDate(MON).featuredSchool, 'flash');
assert.equal(resolveTrialSchool(MON, 'poison'), 'poison');
assert.equal(resolveTrialSchool(MON, null), 'flash');
assert.equal(resolveTrialSchool(SAT, 'poison'), 'poison');

/* 목요일(THU) 추천 유파는 poison -> 기본 2개 + 25% 보너스(최소 +1) = 3개 */
const tr1 = completeDailyDungeon(s0, 'trial', T0, THU, { tier: 0, trialSchool: 'poison' });
assert.equal(tr1.trialSchool, 'poison');
assert.equal(tr1.reward.featuredBonus, true);
assert.equal(s0.codexEssence.poison || 0, 0);
assert.equal(tr1.reward.essence, 3);
assert.match(formatDungeonRewardLabel(tr1.reward), /^엽전 [\d,]+$/);

/* 4. 1~8단계 비경 진법(8~22 Pt) 저장·불러오기·진화 */
assert.equal(tierPointBudget(0), 8);
assert.equal(tierPointBudget(7), 22);
const recFrost = recommendedLoadoutFor('trial_frost', 5);
assert.equal(loadoutPointsUsed(recFrost), 18);
assert.ok(activeEvosForLoadout(recFrost).length >= 2);
const saved = saveDungeonLoadout(s0, bossKeyForDungeon('trial', 'poison'), { poison: 5, charge: 5, dash: 4, dmg: 8 }, 3);
assert.equal(loadoutPointsUsed(saved), 14);
assert.deepEqual(getSavedLoadout(s0, 'trial_poison', 3), saved);
assert.ok(getDungeonBossStats('vault', 7).maxHp > getDungeonBossStats('vault', 0).maxHp);

/* 5. 백련철·영옥·마이그레이션 유지 */
for (let i = 0; i < 5; i++) assert.equal(FORGE_COSTS[i].steel, 0);
for (let i = 5; i < 10; i++) assert.ok(FORGE_COSTS[i].steel > 0);
const rs = newSaveMeta();
rs.coins = 1000000; rs.jade = 50; rs.relics.owned.oldbell = 1; rs.relics.equipped = ['oldbell'];
for (let lv = 1; lv <= RELIC_ENGRAVE_MAX; lv++) assert.equal(engraveRelic(rs, 'oldbell').ok, true);
assert.equal(equippedRelicEngraveAtkBonus(rs), 0.15);

const legacy = { coins: 100, stage: 3 };
migrateMetaV4(legacy);
assert.equal(legacy.codexEssence.poison, 0);
ensureDungeonState(legacy, MON);
assert.equal(dungeonUnlockedStep(legacy, 'vault'), 1);


/* 6. getter-only _rt 런타임 스모크 (rt.toast getter 전용 속성 대입 TypeError 회귀 방지) */
const applied = [];
const mockRt = {
  save: s0,
  S: {},
  DAILY_DUNGEON_TIME_SEC: 90,
  get toast() { return function () {}; },
  get applyUpgrade() { return function (id) { applied.push(id); return true; }; }
};
initDailyDungeonRun(mockRt, { dailyDungeon: 'vault', dungeonTier: 0 });
applyDailyDungeonLoadout(mockRt);
assert.equal(applied.length, 8, '1단계 진법 8Pt 전부 정상 적용');
const mockBoss = {};
applyDungeonBossOverride(mockRt, mockBoss, {}, 999);
assert.equal(mockBoss.maxHp, getDungeonBossStats('vault', 0).maxHp);

console.log('[dailyDungeon.test] ALL PASSED');
