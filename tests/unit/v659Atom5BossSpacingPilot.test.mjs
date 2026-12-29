/* v659 Atom 5: 중갑/거병형(heavy) 보스 간격 AI 파일럿 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HEAVY_SPACING_CFG, spacingPilotActive, heavySpacingBand, heavyFlipRange, heavySpacingMode, stepHeavySpacingPilot
} from '../../v2/js/modules/bossSpacingPilot.js';
import { stepBossStrafeMove, BOSS_STRAFE_CFG } from '../../v2/js/modules/soulslikeCombat.js';
import { bossTurnArchetype, stepBossFacing, BOSS_TURN_RATES } from '../../v2/js/modules/bossTurnRate.js';
import { stepFootstepSample } from '../../v2/js/modules/bossFootstepSync.js';
import { bossAttackStepDist } from '../../v2/js/modules/bossAttackStep.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DT = 1 / 60;
const id = (p) => p;
const boss = (key, x, z, extra = {}) => ({ isBoss: true, x, z, r: 1.1, state: 'walk', obj: { userData: { bossGlbKey: key } }, ...extra });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('v659 파일럿은 명시적 heavy 보스만 활성, duelist/caster/beast·미지정은 비활성', () => {
  for (const k of ['ash_gatekeeper_midboss', 'gate_wraith_midboss', 'dokkaebi_boss', 'bell_pagoda_midboss', 'obsidian_general_midboss', 'dungeon_vault', 'dungeon_furnace']) {
    assert.equal(spacingPilotActive(boss(k, 0, 0)), true, k);
  }
  for (const k of ['bamboo_wailer_midboss', 'jeoseung_boss', 'gumiho_boss', 'frost_monk_midboss', 'gnarled_treant_midboss', 'imugi_king_boss']) {
    assert.equal(spacingPilotActive(boss(k, 0, 0)), false, k);
  }
  const plain = { isBoss: true, x: 0, z: 0 };
  assert.equal(bossTurnArchetype(plain), 'heavy');
  assert.equal(spacingPilotActive(plain), false, '미지정 보스는 기존 동작 유지');
});

test('v659 거리 밴드: 기획 표 중갑 4.5~6.5m, 3페이즈 압축 4.3~6.0m (평타 사거리 4.2m 바깥)', () => {
  assert.deepEqual(heavySpacingBand({}), { min: 4.5, max: 6.5 });
  assert.deepEqual(heavySpacingBand({ phase3: true }), { min: 4.3, max: 6.0 });
  assert.ok(HEAVY_SPACING_CFG.phase3BandMin > 4.2);
  assert.equal(heavySpacingMode(9, {}), 'approach');
  assert.equal(heavySpacingMode(6.5, {}), 'strafe');
  assert.equal(heavySpacingMode(5.0, {}), 'strafe');
  assert.equal(heavySpacingMode(4.5, {}), 'strafe');
  assert.equal(heavySpacingMode(4.0, {}), 'retreat');
  assert.equal(heavySpacingMode(2.5, {}), 'hold');
  assert.equal(heavySpacingMode(6.2, { phase3: true }), 'approach');
});

test('v659 approach: 띠 바깥에서 약 2.0m/s 로 전진, _closingForMelee 여부와 무관', () => {
  const hero = { x: 0, z: 0 };
  const z = boss('ash_gatekeeper_midboss', 0, 10, { _closingForMelee: true });
  const r = stepBossStrafeMove(z, hero, 2.6, DT, id);
  assert.equal(r.mode, 'approach');
  const moved = Math.hypot(z.x - 0, z.z - 10);
  assert.ok(moved <= 2.0 * DT + 1e-9 && moved > 1.8 * DT, 'moved ' + moved / DT);
  assert.ok(dist(z, hero) < 10);
});

test('v659 strafe: 띠 안에서 약 1.1m/s 원호 선회, 거리 유지, _closingForMelee 여도 띠 관통 접근 안 함', () => {
  const hero = { x: 0, z: 0 };
  for (const closing of [false, true]) {
    const z = boss('ash_gatekeeper_midboss', 0, 5.5, { _closingForMelee: closing, strafeFlipT: undefined });
    let lateral = 0, prev = { x: z.x, z: z.z };
    for (let i = 0; i < 60; i++) {
      const r = stepBossStrafeMove(z, hero, 2.6, DT, id);
      assert.equal(r.mode, 'strafe');
      lateral += Math.hypot(z.x - prev.x, z.z - prev.z); prev = { x: z.x, z: z.z };
    }
    const d = dist(z, hero);
    assert.ok(d >= 4.5 && d <= 6.5, 'band kept ' + d);
    assert.ok(Math.abs(z.x) > 0.6, 'lateral arc ' + z.x);
    assert.ok(lateral / 1.0 < 1.35 && lateral > 0.9, 'strafe speed ' + lateral);
  }
});

test('v659 strafe 방향 전환: 2.5~3.5초 주기, 2·3페이즈는 짧게', () => {
  assert.deepEqual(heavyFlipRange({}), { min: 2.5, max: 3.5 });
  assert.ok(heavyFlipRange({ phase2: true }).max < 3.5);
  assert.ok(heavyFlipRange({ phase3: true }).max < heavyFlipRange({ phase2: true }).max);
  const hero = { x: 0, z: 0 };
  const z = boss('gate_wraith_midboss', 0, 5.5);
  const dirs = [];
  let flips = 0, last = null;
  for (let i = 0; i < 60 * 12; i++) {
    stepBossStrafeMove(z, hero, 2.6, DT, id);
    if (last != null && z.strafeDir !== last) { flips++; dirs.push(i / 60); }
    last = z.strafeDir;
  }
  assert.ok(flips >= 3, 'flips ' + flips);
  for (let i = 1; i < dirs.length; i++) {
    const gap = dirs[i] - dirs[i - 1];
    assert.ok(gap >= 2.5 - 2 * DT && gap <= 3.5 + 2 * DT, 'flip gap ' + gap);
  }
});

test('v659 retreat/hold: 근접 하한 미만이면 물러서고, 아주 가까우면 제자리 숨 고르기', () => {
  const hero = { x: 0, z: 0 };
  const z = boss('dokkaebi_boss', 0, 3.8);
  const r = stepBossStrafeMove(z, hero, 2.6, DT, id);
  assert.equal(r.mode, 'retreat');
  assert.ok(dist(z, hero) > 3.8);
  assert.ok(dist(z, hero) - 3.8 <= 1.2 * DT + 1e-9);
  const h = boss('dokkaebi_boss', 0, 2.4);
  const rh = stepBossStrafeMove(h, hero, 2.6, DT, id);
  assert.equal(rh.mode, 'hold');
  assert.ok(Math.abs(h.x) < 1e-9 && Math.abs(h.z - 2.4) < 1e-9);
});

test('v659 아레나 경계·장애물: clipWorld 결과를 따르고, 후퇴가 막히면 hold, 선회가 막히면 방향 반전', () => {
  const hero = { x: 0, z: 0 };
  const wall = (p) => ({ x: p.x, z: Math.min(p.z, 3.8) });
  const z = boss('ash_gatekeeper_midboss', 0, 3.8);
  const r = stepBossStrafeMove(z, hero, 2.6, DT, wall);
  assert.ok(z.z <= 3.8 + 1e-9);
  assert.equal(r.mode, 'hold');
  const stuck = () => ({ x: 0, z: 5.5 });
  const s = boss('ash_gatekeeper_midboss', 0, 5.5, { strafeDir: 1 });
  stepBossStrafeMove(s, hero, 2.6, DT, stuck);
  assert.equal(s.strafeDir, -1);
  assert.ok(Math.abs(s.x) < 1e-9 && Math.abs(s.z - 5.5) < 1e-9);
  /* 경계 클램프: 어떤 결과도 clip 이 돌려준 좌표 */
  const arena = (p) => ({ x: Math.max(-8, Math.min(8, p.x)), z: Math.max(-8, Math.min(8, p.z)) });
  const a = boss('ash_gatekeeper_midboss', 7.9, 7.9);
  for (let i = 0; i < 120; i++) stepBossStrafeMove(a, { x: 7.5, z: 7.5 }, 2.6, DT, arena);
  assert.ok(a.x <= 8 && a.z <= 8 && a.x >= -8 && a.z >= -8);
});

test('v659 비대상 아키타입은 기존 stepBossStrafeMove 결과와 동일 (4.0~6.2m 기존 띠)', () => {
  assert.equal(BOSS_STRAFE_CFG.minRange, 4.0);
  assert.equal(BOSS_STRAFE_CFG.maxRange, 6.2);
  const hero = { x: 0, z: 0 };
  for (const k of ['bamboo_wailer_midboss', 'gumiho_boss', 'gnarled_treant_midboss']) {
    const z = boss(k, 0, 5.0, { strafeDir: 1, strafeFlipT: 5 });
    const r = stepBossStrafeMove(z, hero, 3.0, 0.1, id);
    assert.equal(r.mode, 'strafe', k);
    assert.ok(Math.abs(Math.abs(z.x) - 3.0 * 0.62 * 0.1) < 1e-9, k + ' legacy strafe speed');
    assert.equal(z._spacingPilot, undefined);
    const c = boss(k, 0, 5.0, { strafeDir: 1, strafeFlipT: 5, _closingForMelee: true });
    assert.equal(stepBossStrafeMove(c, hero, 3.0, 0.1, id).mode, 'close', k + ' legacy closing');
  }
});

test('v659 heavy 평타 후 백스텝(backstepT)은 기존 로직 유지', () => {
  const hero = { x: 0, z: 0 };
  const z = boss('ash_gatekeeper_midboss', 0, 3.5, { backstepT: 0.3 });
  const r = stepBossStrafeMove(z, hero, 2.6, DT, id);
  assert.equal(r.mode, 'backstep');
  assert.ok(z.z > 3.5);
});

test('v659 Atom 2/3/4 호환: 회전 제한·평타 스텝 수치 불변, 후퇴는 역재생·선회는 옆걸음 모드', () => {
  assert.equal(BOSS_TURN_RATES.heavy.walk, 70);
  assert.equal(BOSS_TURN_RATES.heavy.strike, 0);
  assert.equal(bossAttackStepDist(boss('ash_gatekeeper_midboss', 0, 0)), 1.8);
  const z = boss('ash_gatekeeper_midboss', 0, 5);
  z.faceAng = 0;
  stepBossFacing(z, Math.PI / 2, DT);
  assert.ok(z.faceAng <= 70 * Math.PI / 180 * DT + 1e-9 && z.faceAng > 0);
  /* 후퇴: 보스 시선이 플레이어(+x 쪽) 를 향하고 뒤로 물러남 → back 모드, 음수 timeScale */
  const hero = { x: 5, z: 0 };
  const b = boss('ash_gatekeeper_midboss', 1.2, 0);
  let fs = null, px = b.x, pz = b.z;
  for (let i = 0; i < 15; i++) {
    stepBossStrafeMove(b, hero, 2.6, DT, id);
    fs = stepFootstepSample(fs, b.x - px, b.z - pz, DT, 0, 1.8); px = b.x; pz = b.z;
  }
  assert.equal(b._spacingPilot.mode, 'retreat');
  assert.equal(fs.mode, 'back');
  assert.ok(fs.timeScale < 0);
  /* 선회: 시선 +x, 이동은 측면 → side 모드 */
  const s = boss('ash_gatekeeper_midboss', 5.5, 0, { strafeDir: 1 });
  fs = null; px = s.x; pz = s.z;
  for (let i = 0; i < 40; i++) {
    stepBossStrafeMove(s, { x: 0, z: 0 }, 2.6, DT, id);
    fs = stepFootstepSample(fs, s.x - px, s.z - pz, DT, Math.PI, 1.8); px = s.x; pz = s.z;
  }
  assert.equal(s._spacingPilot.mode, 'strafe');
  assert.equal(fs.mode, 'side');
});

test('v659 연결 및 cache version pinned', () => {
  assert.match(read('v2/js/modules/soulslikeCombat.js'), /bossSpacingPilot\.js\?v=v664/);
  assert.match(read('v2/js/modules/bossSpacingPilot.js'), /bossTurnRate\.js\?v=v664/);
  assert.match(read('v2/sw.js'), /siman-v664/);
});
