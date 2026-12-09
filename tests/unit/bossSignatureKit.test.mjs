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


/* 4. 실제 v2.02 런타임 회귀 방지: spawnZoneSpirit=null 환경에서 자동 파훼 금지 + 파훼 시 applyVulnStack(플레이어 역피해) 금지 */
for (const sbId of ['ash_brazier_gimmick', 'ferry_maelstrom_toll', 'goldVaultRain', 'frostPrismCage', 'centipedeVenomRing']) {
  let vulnCalls = 0;
  let hurtCalls = 0;
  const rt = { S: { hero: { x: 1.5, z: 0 }, spirits: [], charge: 0, combo: 0 }, clipBound: (pt) => pt };
  const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
  const helpers = {
    bossCue: () => {},
    spawnZoneSpirit: () => null,
    clearZoneSpirits: () => {},
    spawnShot: () => {},
    bossPoise: () => {},
    applyVulnStack: () => { vulnCalls++; },
    heroHurt: () => { hurtCalls++; }
  };
  assert.equal(startDungeonGimmick(rt, z, sbId, helpers), true);
  assert.ok(z.dg.needBreaks >= 2, `${sbId} must require needBreaks when spawnZoneSpirit returns null`);
  z.stateT = 0.016;
  stepDungeonGimmick(rt, z, 0.016, helpers);
  assert.equal(z.state, 'dungeonGimmick', `${sbId} must NOT auto-break on frame 1`);
  assert.equal(vulnCalls, 0);

  // 파훼 성공 시 플레이어에게 applyVulnStack(역피해)이 절대 호출되지 않아야 함
  assert.equal(breakDungeonGimmick(rt, z, helpers, '일섬 파쇄!'), true);
  assert.equal(vulnCalls, 0, `${sbId} break must NEVER call applyVulnStack on hero`);
  assert.equal(z.state, 'stun');
  assert.ok(z.hp < 3000);

  // 미파훼로 시간 종료 시에는 플레이어 피격 판정이 발생해야 함
  const z2 = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
  startDungeonGimmick(rt, z2, sbId, helpers);
  z2.stateT = z2.dg.dur + 0.05;
  stepDungeonGimmick(rt, z2, 0.05, helpers);
  assert.equal(z2.state, 'walk');
  assert.ok(hurtCalls >= 1, `${sbId} timeout in blast range must trigger heroHurt`);
}

/* 5. sweetAt < dur 검증 (패링/반격 창이 반드시 열려야 함) */
for (const [id, spec] of Object.entries(BOSS_SIGNATURE_SPECS)) {
  if (spec.sweetAt > 0) {
    assert.ok(spec.sweetAt < spec.dur, `${id} sweetAt (${spec.sweetAt}) must be < dur (${spec.dur})`);
  }
}

console.log('BOSS SIGNATURE KIT TESTS PASSED (12 midbosses + 8 dungeon bosses = 80 kits verified)');
