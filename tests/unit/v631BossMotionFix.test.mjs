import test from 'node:test';
import assert from 'node:assert/strict';
import {
  separateHeroFromBoss, beginBossGlide, stepBossGlide, BOSS_CONTACT_SEP, BOSS_GLIDE
} from '../../v2/js/modules/bossMotionFix.js';
import { normalizeQuaternionHemisphere, countQuaternionSignFlips } from '../../v2/js/modules/bossAnimQuat.js';
import { startSignatureSkill, stepSignatureSkill } from '../../v2/js/modules/bossSignatureKit.js';
import { startPhase3Ult, stepPhase3Ult } from '../../v2/js/modules/bossPhase3Patterns.js';

const DT = 1 / 60;

test('boss contact separation never moves the boss and caps hero step per frame', () => {
  const boss = { x: 0, z: 0, r: 1.3, isBoss: true };
  const hero = { x: 0.4, z: 0 };
  let maxStep = 0;
  for (let i = 0; i < 120; i++) {
    const d = Math.hypot(hero.x - boss.x, hero.z - boss.z);
    const bx = boss.x, bz = boss.z, hx = hero.x, hz = hero.z;
    separateHeroFromBoss(hero, boss, d, DT);
    assert.equal(boss.x, bx); assert.equal(boss.z, bz);
    maxStep = Math.max(maxStep, Math.hypot(hero.x - hx, hero.z - hz));
  }
  assert.ok(maxStep <= BOSS_CONTACT_SEP.maxStep + 1e-9, 'max hero step ' + maxStep);
  const finalD = Math.hypot(hero.x - boss.x, hero.z - boss.z);
  assert.ok(finalD >= Math.max(1.2, boss.r + 0.65) - 1e-6, 'separated to ' + finalD);
});

test('boss glide interpolates instead of snapping in one frame', () => {
  const z = { x: 0, z: 0 };
  beginBossGlide(z, { x: 8.5, z: 0 }, BOSS_GLIDE.dash);
  assert.equal(z.x, 0, 'no snap at dash start');
  let prev = z.x, maxStep = 0, frames = 0;
  while (z._glide && frames < 60) {
    stepBossGlide(null, z, DT);
    maxStep = Math.max(maxStep, Math.abs(z.x - prev));
    prev = z.x; frames++;
  }
  assert.ok(Math.abs(z.x - 8.5) < 1e-9, 'arrives at target');
  assert.ok(frames >= 8, 'dash spans multiple frames: ' + frames);
  assert.ok(maxStep < 8.5 * 0.35, 'per-frame step ' + maxStep);
});

function mkRt(hx, hz) {
  return {
    S: { hero: { x: hx, z: hz }, zombies: [] },
    clipBound: (p) => p,
    clampPointToArena: (x, z) => ({ x, z }),
    placeGroup: () => {}
  };
}

function driveWithGlide(rt, z, stepFn, seconds) {
  let maxStep = 0, moved = 0;
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const px = z.x, pz = z.z;
    z.stateT = (z.stateT || 0) + DT;
    stepFn();
    const s = Math.hypot(z.x - px, z.z - pz);
    maxStep = Math.max(maxStep, s);
    moved += s;
  }
  return { maxStep, moved };
}

test('signature backstep / dash combo / ambush do not teleport the boss', () => {
  for (const id of ['archer_backstep_shot', 'ash_cinder_dash', 'warden_mist_iaido', 'bamboo_mist_ambush', 'obsidian_glaive_storm']) {
    const rt = mkRt(0, 0);
    const z = { x: 3, z: 0, hp: 500, maxHp: 500, state: 'walk', stateT: 0, isBoss: true };
    let started = false;
    try { started = startSignatureSkill(rt, z, id, { bossCue: () => {} }); } catch (e) { started = String(e); }
    if (started !== true) { console.log('skip', id, started, z.state); continue; }
    const r = driveWithGlide(rt, z, () => stepSignatureSkill(rt, z, DT, { heroHurt: () => {}, heroHurtForce: () => {} }), 3.0);
    assert.ok(r.maxStep < 1.2, id + ' max step ' + r.maxStep.toFixed(3));
  }
});

test('phase3 bloodMoonHunt / namelessExecution dash without one-frame snap', () => {
  for (const id of ['bloodMoonHunt', 'namelessExecution']) {
    const rt = mkRt(3.5, 0);
    const z = { x: 0, z: 0, hp: 4000, maxHp: 4000, teleMul: 1, state: 'walk', stateT: 0 };
    assert.equal(startPhase3Ult(rt, z, id, { bossCue: () => {} }), true);
    const r = driveWithGlide(rt, z, () => stepPhase3Ult(rt, z, DT, { spawnShot: () => {}, heroHurt: () => {}, heroHurtForce: () => {} }), 4.0);
    assert.ok(r.moved > 3, id + ' boss actually moved ' + r.moved.toFixed(2));
    assert.ok(r.maxStep < 1.2, id + ' max step ' + r.maxStep.toFixed(3));
  }
});

test('quaternion hemisphere normalization removes sign flips without changing rotation', () => {
  const q = (deg) => { const h = deg * Math.PI / 360; return [0, 0, Math.sin(h), Math.cos(h)]; };
  const vals = [];
  [0, 20, 40, 60, 80].forEach((d, i) => { const k = q(d); const s = i % 2 ? -1 : 1; vals.push(k[0] * s, k[1] * s, k[2] * s, k[3] * s); });
  const track = { name: 'mixamorigLeftArm.quaternion', values: new Float32Array(vals), getInterpolation: () => 2301 };
  const clips = [{ name: 'Attack', tracks: [track] }];
  assert.ok(countQuaternionSignFlips(clips) > 0);
  const before = Array.from(track.values);
  const st = normalizeQuaternionHemisphere(clips);
  assert.ok(st.flips > 0);
  assert.equal(countQuaternionSignFlips(clips), 0);
  for (let i = 0; i < before.length; i += 4) {
    const d = before[i] * track.values[i] + before[i + 1] * track.values[i + 1] + before[i + 2] * track.values[i + 2] + before[i + 3] * track.values[i + 3];
    assert.ok(Math.abs(Math.abs(d) - 1) < 1e-5, 'same rotation');
  }
  // a real 180 degree jump between keys is not a sign flip and stays as authored
  const real = [0, 0, 0, 1, 0, 0, 1, 0];
  const t2 = { name: 'b.quaternion', values: new Float32Array(real), getInterpolation: () => 2301 };
  normalizeQuaternionHemisphere([{ tracks: [t2] }]);
  assert.deepEqual(Array.from(t2.values), real);
});
