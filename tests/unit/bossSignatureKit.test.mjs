import assert from 'node:assert/strict';
import { stageOf } from '../../v2/js/modules/stages.js';
import { PAT_COST, PAT_CUE } from '../../v2/js/modules/bossPatterns.js';
import {
  DUNGEON_BOSS_PATTERNS,
  isDungeonGimmickId,
  buildDungeonGimmickBanner,
  startDungeonGimmick,
  stepDungeonGimmick,
  breakDungeonGimmick
} from '../../v2/js/modules/dungeonBossGimmicks.js';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';

/* 1. 1~4막 중간보스 12종 모두 4종(스킬3+기믹1) 보유 및 PAT_COST/PAT_CUE/실행기 등록 확인 */
const midbossStages = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15];
for (const stNo of midbossStages) {
  const st = stageOf(stNo);
  assert.equal(st.boss.patterns.length, 3, `Stage ${stNo} should have 3 base skills`);
  assert.equal((st.boss.phase2 || []).length, 1, `Stage ${stNo} should have 1 signature gimmick in phase2`);
  for (const id of st.boss.patterns.concat(st.boss.phase2 || [])) {
    assert.ok(isDungeonGimmickId(id), `Stage ${stNo} pattern ${id} must be handled by signature/dungeon engine`);
    assert.ok(PAT_COST[id], `PAT_COST missing ${id}`);
    assert.ok(PAT_CUE[id], `PAT_CUE missing ${id}`);
  }
}

/* 2. 일일 비경 보스 8종 모두 4종(신규 스킬3 + 고유 기믹1) 보유 확인 */
const dgKeys = Object.keys(DUNGEON_BOSS_PATTERNS);
assert.equal(dgKeys.length, 8);
for (const dk of dgKeys) {
  const p1 = DUNGEON_BOSS_PATTERNS[dk].p1;
  assert.equal(p1.length, 4, `Dungeon boss ${dk} p1 should have 4 patterns (3 skills + 1 gimmick)`);
  for (const id of p1) {
    assert.ok(isDungeonGimmickId(id), `Dungeon boss ${dk} pattern ${id} must be handled`);
    assert.ok(PAT_COST[id], `PAT_COST missing ${id}`);
    assert.ok(PAT_CUE[id], `PAT_CUE missing ${id}`);
  }
}

/* 3. 72개 시그니처 스킬/기믹 전체 런타임 기동 -> 배너 -> 스텝 -> 파훼/종료 검증 */
const allIds = Object.keys(BOSS_SIGNATURE_SPECS);
assert.equal(allIds.length, 72);
for (const id of allIds) {
  const spirits = [];
  const shots = [];
  const rt = {
    S: { hero: { x: 4, z: 0 }, spirits, charge: 0, combo: 0 },
    clipBound: (p) => p
  };
  const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
  const helpers = {
    bossCue: () => {},
    spawnZoneSpirit: (x, zPos, tag) => spirits.push({ x, z: zPos, zoneTag: tag, alive: true }),
    clearZoneSpirits: (tag) => { for (const sp of spirits) if (sp.zoneTag === tag) sp.alive = false; },
    spawnShot: (x, zPos, a, spd) => shots.push({ x, z: zPos, a, spd }),
    bossPoise: () => {},
    applyVulnStack: () => {},
    heroHurt: () => {}
  };
  assert.equal(startDungeonGimmick(rt, z, id, helpers), true, `start failed: ${id}`);
  assert.equal(z.state, 'dungeonGimmick');
  const banner = buildDungeonGimmickBanner(z);
  assert.ok(banner && banner.name && banner.hint, `banner missing for ${id}`);

  for (let i = 0; i < 6; i++) {
    z.stateT += 0.25;
    stepDungeonGimmick(rt, z, 0.25, helpers);
    if (z.state !== 'dungeonGimmick') break;
  }
  if (z.state === 'dungeonGimmick') {
    assert.equal(breakDungeonGimmick(rt, z, helpers, '테스트 파훼'), true, `break failed: ${id}`);
    assert.equal(z.state, 'stun');
  }
}

console.log('BOSS SIGNATURE KIT TESTS PASSED (12 midbosses + 8 dungeon bosses = 80 kits verified)');
