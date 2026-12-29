/* v659 Atom 4: 보스 발걸음·이동 속도 동기화 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FOOTSTEP_CFG, stepFootstepSample, isBossLocomotionBase, applyBossFootstepSync
} from '../../v2/js/modules/bossFootstepSync.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DT = 1 / 60;
const REF = 2.0;

/* 일정 속도로 n 프레임 진행 (faceAng 0 → 전방 +x) */
function run(speed, dirX, dirZ, frames = 90, ref = REF, start = null) {
  let s = start;
  for (let i = 0; i < frames; i++) s = stepFootstepSample(s, dirX * speed * DT, dirZ * speed * DT, DT, 0, ref);
  return s;
}

test('v659 전진: 속도에 비례해 Walk timeScale 이 변하고 0.45~1.85 로 클램프', () => {
  const slow = run(0.6, 1, 0);
  const mid = run(2.0, 1, 0);
  const fast = run(3.2, 1, 0);
  const crawl = run(0.4, 1, 0);
  const dash = run(20, 1, 0);
  assert.ok(Math.abs(mid.speed - 2.0) < 0.01);
  assert.ok(Math.abs(mid.timeScale - 1.0) < 0.01, 'mid ' + mid.timeScale);
  assert.ok(Math.abs(slow.timeScale - 0.45) < 1e-9 || slow.timeScale > 0.45);
  assert.ok(slow.timeScale < mid.timeScale && mid.timeScale < fast.timeScale);
  assert.ok(Math.abs(fast.timeScale - 1.6) < 0.01);
  assert.equal(crawl.timeScale, FOOTSTEP_CFG.minScale);
  assert.equal(dash.timeScale, FOOTSTEP_CFG.maxScale);
  assert.equal(mid.mode, 'forward');
  assert.ok(mid.forwardDot > 0.99);
});

test('v659 후퇴(forwardDot < -0.35)는 음수 timeScale 역재생, 옆걸음은 0.75~1.05', () => {
  const back = run(1.6, -1, 0);
  assert.ok(back.forwardDot < -0.99);
  assert.equal(back.mode, 'back');
  assert.ok(back.timeScale < 0, 'back ts ' + back.timeScale);
  assert.ok(Math.abs(back.timeScale) >= FOOTSTEP_CFG.minScale && Math.abs(back.timeScale) <= FOOTSTEP_CFG.maxScale);
  const side = run(1.6, 0, 1);
  assert.ok(Math.abs(side.forwardDot) < 1e-9);
  assert.equal(side.mode, 'side');
  assert.ok(side.timeScale >= 0.75 && side.timeScale <= 1.05);
  const sideFast = run(6, 0, -1);
  assert.equal(sideFast.timeScale, FOOTSTEP_CFG.sideMax);
  /* 시선이 돌아간 경우: faceAng = π/2 → 전방 +z */
  let s = null;
  for (let i = 0; i < 90; i++) s = stepFootstepSample(s, 0, 2.0 * DT, DT, Math.PI / 2, REF);
  assert.ok(s.forwardDot > 0.99 && s.timeScale > 0);
});

function mkAction(name, ts = 1) {
  const a = { name, timeScale: ts, time: 0.3, loop: 2201, paused: false, enabled: true,
    getEffectiveTimeScale() { return this.timeScale; }, setEffectiveTimeScale(v) { this.timeScale = v; },
    getClip() { return { duration: 1.4 }; }, reset() { this.time = 0; return this; }, play() { return this; },
    fadeIn() { return this; }, fadeOut() { return this; }, setEffectiveWeight() { return this; } };
  return a;
}
function mkG(cur = 'walk') {
  const root = { position: { x: 0, y: 0, z: 0 }, scale: { clone() { return { x: 1, y: 1, z: 1, set() { return this; } }; } },
    getWorldPosition(v) { v.x = this.position.x; v.z = this.position.z; return v; },
    getWorldScale(v) { v.x = 0.585; return v; } };
  return { species: 'ash_gatekeeper_midboss', root, fitScale: 3.04, cur, lockT: 0,
    actions: { walk: mkAction('walk'), idle: mkAction('idle'), attack: mkAction('attack') } };
}
function frames(G, H, n, vx, vz = 0) {
  for (let i = 0; i < n; i++) { G.root.position.x += vx * DT; G.root.position.z += vz * DT; applyBossFootstepSync(G, H, DT); }
}

test('v659 비공격 walk 상태 정지 시 히스테리시스로 Idle 전환, 다시 움직이면 Walk 복귀', () => {
  const G = mkG('walk');
  const H = { yaw: Math.PI / 2, st: 'boss:walk', burst: null, bossMotion: { state: 'walk', mode: 'base' } };
  frames(G, H, 5, 0);
  applyBossFootstepSync(G, H, DT);
  frames(G, H, 60, 2.6);
  assert.equal(G.cur, 'walk');
  assert.ok(G.actions.walk.timeScale > 1 && G.actions.walk.timeScale <= 1.85, 'ts ' + G.actions.walk.timeScale);
  frames(G, H, 60, 0);
  assert.equal(G.cur, 'idle', 'stopped → idle');
  H.bossMotion = { state: 'idle', mode: 'base' };
  H.st = 'boss:idle';
  frames(G, H, 10, 0);
  assert.equal(G.cur, 'idle');
  H.bossMotion = { state: 'walk', mode: 'base' };
  H.st = 'boss:walk';
  frames(G, H, 60, 2.6);
  assert.equal(G.cur, 'walk', 'moving → walk');
  /* 히스테리시스: 0.15~0.30 사이에서는 이전 상태 유지 */
  let s = run(2.0, 1, 0);
  s = run(0.22, 1, 0, 120, REF, s);
  assert.equal(s.idle, false);
  s = run(0.05, 1, 0, 120, REF, s);
  assert.equal(s.idle, true);
  s = run(0.22, 1, 0, 120, REF, s);
  assert.equal(s.idle, true);
});

test('v659 공격·시전·돌진 상태에서는 정지해도 Idle 로 바꾸지 않음 (공격 중 Idle 0건)', () => {
  for (const motion of [
    { state: 'meleeWind', mode: 'wind' }, { state: 'cast', mode: 'cast' }, { state: 'recover', mode: 'recover' },
    { state: 'chargeWind', mode: 'wind' }, { state: 'groggy', mode: 'kneel' }
  ]) {
    const G = mkG('walk');
    const H = { yaw: Math.PI / 2, st: 'boss:' + motion.state, burst: null, bossMotion: motion };
    frames(G, H, 60, 0);
    assert.equal(G.cur, 'walk', motion.state);
    assert.equal(isBossLocomotionBase(H), false);
  }
  const G = mkG('walk');
  frames(G, { yaw: Math.PI / 2, st: 'boss:charge', burst: 'charge', bossMotion: { state: 'charge', mode: 'charge' } }, 60, 0);
  assert.equal(G.cur, 'walk');
  /* resolver 자체 규칙은 그대로 */
  assert.equal(resolveBossAnim({ state: 'charge' }, false).clip, 'attack');
  assert.equal(resolveBossAnim({ state: 'walk' }, true).clip, 'walk');
});

test('v659 후퇴 역재생 후 다른 클립으로 전환되면 timeScale 양수 복원', () => {
  const G = mkG('walk');
  const H = { yaw: Math.PI / 2, st: 'boss:walk', burst: null, bossMotion: { state: 'walk', mode: 'base' } };
  frames(G, H, 90, -1.6);
  assert.equal(G.cur, 'walk');
  assert.ok(G.actions.walk.timeScale < 0, 'reverse ' + G.actions.walk.timeScale);
  G.cur = 'attack';
  G.actions.attack.timeScale = G.actions.walk.timeScale; /* 누수 가정 */
  H.bossMotion = { state: 'meleeWind', mode: 'wind' };
  applyBossFootstepSync(G, H, DT);
  assert.ok(G.actions.walk.timeScale > 0);
  assert.ok(G.actions.attack.timeScale > 0);
});

test('v659 순간이동 급점프(dx=10m)는 속도 스파이크에서 제외', () => {
  let s = run(2.0, 1, 0);
  const before = s.speed;
  s = stepFootstepSample(s, 10, 0, DT, 0, REF);
  assert.equal(s.jump, true);
  assert.ok(Math.abs(s.speed - before) < 1e-9);
  const G = mkG('walk');
  const H = { yaw: Math.PI / 2, st: 'boss:walk', burst: null, bossMotion: { state: 'walk', mode: 'base' } };
  frames(G, H, 60, 2.6);
  const ts = G.actions.walk.timeScale;
  G.root.position.x += 10;
  applyBossFootstepSync(G, H, DT);
  assert.ok(Math.abs(G.actions.walk.timeScale - ts) < 1e-6);
});

test('v659 glbboss 연결 및 cache version pinned', () => {
  const g = read('v2/js/glbboss.js');
  assert.match(g, /applyBossFootstepSync\(G, H, dt\)/);
  assert.match(read('v2/sw.js'), /siman-v691/);
});
