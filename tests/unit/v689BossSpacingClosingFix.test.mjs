/* v689: bossSpacingPilot _closingForMelee 반영, band.max 히스테리시스, 장애물 우회 핑퐁 제거 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepBossStrafeMove } from '../../v2/js/modules/soulslikeCombat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DT = 1 / 60;
const id = (p) => p;
const boss = (key, x, z, extra = {}) => ({ isBoss: true, x, z, r: 1.1, state: 'walk', obj: { userData: { bossGlbKey: key } }, ...extra });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('v689 _closingForMelee 이면 4대 아키타입 모두 대치 띠를 통과해 평타 사거리까지 전진(close)한다', () => {
  const hero = { x: 0, z: 0 };
  for (const [key, startZ] of [
    ['dokkaebi_boss', 5.8],
    ['jeoseung_boss', 4.9],
    ['gumiho_boss', 7.6],
    ['imugi_king_boss', 4.8]
  ]) {
    const z = boss(key, 0, startZ, { _closingForMelee: true });
    const r = stepBossStrafeMove(z, hero, 2.8, DT, id);
    assert.equal(r.mode, 'close', `${key} enters close mode`);
    assert.equal(r.closing, true, `${key} closing flag`);
    assert.ok(dist(z, hero) < startZ, `${key} moves forward toward player`);
    assert.equal(z._spacingPilot.mode, 'close');
  }
});

test('v689 approach 히스테리시스: band.max 경계에 진입 후 0.35m 안쪽까지 떨림 없이 전진한다', () => {
  const hero = { x: 0, z: 0 };
  const z = boss('dokkaebi_boss', 0, 6.65); // bandMax = 6.5
  let modes = [];
  for (let i = 0; i < 45; i++) {
    const r = stepBossStrafeMove(z, hero, 2.6, DT, id);
    modes.push(r.mode);
  }
  const firstStrafe = modes.indexOf('strafe');
  assert.ok(firstStrafe > 0, 'transitions cleanly from approach to strafe');
  // 전환 시점 거리는 bandMax - 0.35 근처(≈6.15m)여야 경계 떨림이 없다
  const dAfter = dist(z, hero);
  assert.ok(dAfter < 6.3, `entered hysteresis cushion inside bandMax: ${dAfter}`);
  // strafe 전환 이후 다시 approach 로 튕기지 않아야 한다
  assert.equal(modes.slice(firstStrafe).includes('approach'), false, 'no approach/strafe chattering');
});

test('v689 장애물 우회 안정화: approach 중 막혀도 매 프레임 strafeDir 를 뒤집지 않고 _detourSide 를 유지한다', () => {
  const hero = { x: 0, z: 0 };
  // z < 7.0 구간에 수평 벽이 있어 정면 전진이 막히지만 좌/우 슬라이딩은 가능
  const wall = (p) => ({ x: p.x, z: Math.max(p.z, 7.0) });
  const z = boss('dokkaebi_boss', 0, 7.0, { strafeDir: 1 });
  const sides = [];
  for (let i = 0; i < 12; i++) {
    const r = stepBossStrafeMove(z, hero, 2.6, DT, wall);
    if (i === 0) assert.equal(r.blocked, true, 'first wall hit triggers detour');
    assert.equal(z.strafeDir, 1, 'strafeDir not flipped every frame');
    sides.push(z._spacingPilot.detour);
  }
  assert.ok(sides.every((s) => s === 1), `consistent detour side maintained: ${sides}`);
  assert.ok(Math.abs(z.x) > 0.15, `boss slid consistently around obstacle: x=${z.x}`);
});

test('v689 캐시 버전 동적 핀 검증', () => {
  assert.match(read('v2/js/modules/bossSpacingPilot.js'), /_closingForMelee/);
  assert.match(read('v2/js/modules/bossSpacingPilot.js'), /APPROACH_HYSTERESIS_M/);
  assert.match(read('v2/js/modules/bossSpacingPilot.js'), /_detourSide/);
  assert.match(read('v2/sw.js'), /siman-v\d+/);
});
