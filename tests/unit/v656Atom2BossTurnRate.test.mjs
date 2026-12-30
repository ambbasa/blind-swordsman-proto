/* v656 Atom 2: 보스 회전 속도 제한 + 시전/스윙 회전 잠금 + 배후 잡기 성립 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOSS_TURN_ARCHETYPE, BOSS_TURN_RATES, turnTowardAngle, bossTurnArchetype, bossTurnBand, bossTurnRateDeg, stepBossFacing, wrapAngle
} from '../../v2/js/modules/bossTurnRate.js';
import { isBackstabHit } from '../../v2/js/modules/combatTactics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const D2R = Math.PI / 180;
const DT = 1 / 60;
const IDS = Object.keys(BOSS_TURN_ARCHETYPE);
const boss = (key, o = {}) => Object.assign({ isBoss: true, x: 0, z: 0, state: 'walk', stateT: 0, obj: { userData: { bossGlbKey: key } } }, o);

test('v656 24종 보스 ID 전체가 4대 아키타입에 매핑되고 유효한 각속도를 반환한다', () => {
  assert.equal(IDS.length, 24);
  const dist = { heavy: 0, duelist: 0, caster: 0, beast: 0 };
  for (const id of IDS) {
    const a = bossTurnArchetype(boss(id));
    assert.ok(BOSS_TURN_RATES[a], id + ' -> ' + a);
    dist[a]++;
    const r = bossTurnRateDeg(boss(id));
    assert.ok(r > 0 && r <= 150, id + ' walk rate ' + r);
  }
  assert.deepEqual(dist, { heavy: 7, duelist: 6, caster: 7, beast: 4 });
  assert.equal(bossTurnArchetype(boss('unknown_x')), 'heavy');
  assert.equal(bossTurnArchetype({ obj: { userData: { poseSource: 'glb_boss_act2' } } }), 'caster');
  assert.deepEqual([BOSS_TURN_RATES.heavy.walk, BOSS_TURN_RATES.duelist.walk, BOSS_TURN_RATES.caster.walk, BOSS_TURN_RATES.beast.walk], [70, 150, 120, 100]);
});

test('v656 turnTowardAngle: 최단경로·프레임 독립·상한 준수', () => {
  // 170° -> -170° 는 +20° 방향이 최단
  const n = turnTowardAngle(170 * D2R, -170 * D2R, 1000, DT);
  assert.ok(wrapAngle(n - 170 * D2R) > 0);
  // 큰 dt 에도 목표를 지나치지 않음
  assert.ok(Math.abs(wrapAngle(turnTowardAngle(0, 0.3, 1, 10) - 0.3)) < 1e-9);
  assert.equal(turnTowardAngle(0.4, 2.0, 0, DT), 0.4);
});

test('v656 90°·180° 급선회 시 첫 프레임·0.25초·0.5초 누적 회전량이 아키타입 상한을 넘지 않는다 (즉시 회전 ~675°/s 재발 방지)', () => {
  for (const id of IDS) {
    for (const turnDeg of [90, 180]) {
      const z = boss(id, { faceAng: 0 });
      const rate = BOSS_TURN_RATES[BOSS_TURN_ARCHETYPE[id]].walk;
      let frames = 0;
      for (const mark of [1, 15, 30]) {
        while (frames < mark) { stepBossFacing(z, turnDeg * D2R, DT); frames++; }
        const turned = Math.abs(wrapAngle(z.faceAng)) / D2R;
        assert.ok(turned <= rate * frames * DT + 1e-6, id + ' ' + turnDeg + ' f' + mark + ' turned ' + turned);
        assert.ok(turned <= 150 * frames * DT + 1e-6);
      }
      // 첫 프레임: 기존 지수보간(오차의 12.5%)보다 확실히 작다
      const first = boss(id, { faceAng: 0 });
      stepBossFacing(first, 90 * D2R, DT);
      assert.ok(Math.abs(first.faceAng) / D2R < 90 * 0.125 * 0.5, id + ' first frame');
    }
  }
});

test('v656 sweetOpen 이후·공격 스윙·돌진·groggy·stun 회전 잠금(0°/s), recover 는 기획서 느린 회전', () => {
  const cases = [
    ['melee swing', { state: 'melee', stateT: 0.3, melee: { tell: 0.42, dur: 0.86, aimA: 0 } }],
    ['melee hold', { state: 'melee', stateT: 0.15, melee: { tell: 0.42, dur: 0.86, aimA: 0 } }],
    ['sweep strike', { state: 'sweepTele', stateT: 0.9, sweep: { tele: 0.92, aimA: 0 } }],
    ['charge', { state: 'charge', chargeDir: { x: 1, z: 0 } }],
    ['sig sweetOpen', { state: 'dungeonGimmick', stateT: 0.5, dg: { isSig: true, id: 'x', dur: 2, sweetOpen: true } }],
    ['groggy', { state: 'groggy' }],
    ['stun state', { state: 'stun' }],
    ['stun timer', { state: 'walk', stun: 0.5 }]
  ];
  for (const id of IDS) {
    for (const [name, o] of cases) {
      const z = boss(id, Object.assign({ faceAng: 0 }, o));
      assert.equal(bossTurnRateDeg(z), 0, id + ' ' + name + ' band=' + z._turnBand);
      for (let i = 0; i < 30; i++) stepBossFacing(z, Math.PI, DT);
      assert.ok(Math.abs(z.faceAng) < 1e-9, id + ' ' + name + ' moved');
    }
    const rec = boss(id, { state: 'recover', stateT: 0.3, recoverDur: 1.4, faceAng: 0 });
    const rr = bossTurnRateDeg(rec);
    assert.equal(rr, BOSS_TURN_RATES[BOSS_TURN_ARCHETYPE[id]].recover, id + ' recover');
    assert.ok(rr > 0 && rr < BOSS_TURN_RATES[BOSS_TURN_ARCHETYPE[id]].walk);
    // 예비동작 전반은 낮은 추적
    const wind = boss(id, { state: 'melee', stateT: 0.02, melee: { tell: 0.42, dur: 0.86, aimA: 0 } });
    assert.equal(bossTurnBand(wind), 'windup', id);
    assert.equal(bossTurnRateDeg(wind), BOSS_TURN_RATES[BOSS_TURN_ARCHETYPE[id]].windup);
  }
  // 검객 연계 2타 이후만 25°/s
  assert.equal(bossTurnRateDeg(boss('jeoseung_boss', { state: 'sweepTele', stateT: 0.9, sweep: { tele: 0.92 }, soulCombo: 'hunterCombo2', soulBeat: 1 })), 25);
  assert.equal(bossTurnRateDeg(boss('gate_wraith_midboss', { state: 'sweepTele', stateT: 0.9, sweep: { tele: 0.92 }, soulCombo: 'hunterCombo2', soulBeat: 1 })), 0);
});

test('v656 의도된 스냅: 스폰 첫 프레임·순간이동급 점프·배후 급습 착지는 즉시 정렬', () => {
  const z = boss('gate_wraith_midboss');
  stepBossFacing(z, 1.0, DT);
  assert.equal(z.faceAng, 1.0);
  z.x = 10; stepBossFacing(z, -1.0, DT);
  assert.equal(z.faceAng, -1.0);
  z.dg = { ambushArrived: true }; z.state = 'dungeonGimmick';
  stepBossFacing(z, 0.5, DT);
  assert.equal(z.faceAng, 0.5);
});

test('v656 플레이어가 정면→180° 배후로 이동하면 배후 각도(등 방향 ±60°)가 유지되어 배후 공격 창이 성립한다', () => {
  const report = {};
  for (const id of IDS) {
    const z = boss(id, { faceAng: 0 }); // 보스 정면 +x, 플레이어가 등 뒤 (-x) 로 이동
    const hero = { x: -3, z: 0 };
    let held = 0, t = 0;
    while (t < 4 && isBackstabHit(hero, z, z.faceAng)) { stepBossFacing(z, Math.PI, DT); held += DT; t += DT; }
    report[id] = +held.toFixed(2);
    const arch = BOSS_TURN_ARCHETYPE[id];
    if (arch !== 'duelist') assert.ok(held >= 0.5 - 1e-6, id + ' back window ' + held);
    else assert.ok(held >= 0.38, id + ' duelist back window ' + held);
  }
  // 중갑 180° 회전에 2.5초 이상, 검객 1.2초
  assert.ok(180 / BOSS_TURN_RATES.heavy.walk >= 2.5);
  assert.ok(Math.abs(180 / BOSS_TURN_RATES.duelist.walk - 1.2) < 1e-9);
});

test('v656 시각(3D 메쉬) ↔ 논리(faceAng) 일치: runLoop 가 보스 시선 방향을 tickChar 에 넘기고 보스 메쉬는 보간 없이 따른다', () => {
  const rl = read('v2/js/modules/runLoop.js');
  assert.match(rl, /stepBossFacing\(z, wantA, dt\)/);
  assert.match(rl, /if \(z\.isBoss && z\.faceAng != null\) \{ vx = Math\.cos\(z\.faceAng\); vz = Math\.sin\(z\.faceAng\); \}/);
  assert.doesNotMatch(rl, /dt \* \(z\.isBoss \? 7\.5 : 9\.0\)/);
  assert.match(read('v2/js/inkmonsters3d.js'), /if \(kind === 'boss'\) H\.yaw = H\.yawTarget;/);
});

test('v656 cache version is pinned', () => {
  assert.match(read('v2/sw.js'), /siman-v706/);
});
