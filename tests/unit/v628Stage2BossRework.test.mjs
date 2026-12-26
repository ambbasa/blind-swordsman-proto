import test from 'node:test';
import assert from 'node:assert/strict';
import { startSignatureSkill, stepSignatureSkill, breakSigProp } from '../../v2/js/modules/bossSignatureKit.js';
import { startDungeonGimmick, stepDungeonGimmick } from '../../v2/js/modules/dungeonBossGimmicks.js';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import { stageOf } from '../../v2/js/modules/stages.js';

function mkRt(hero = { x: 4, z: 0 }) {
  const scars = [];
  const rings = [];
  return {
    scars, rings,
    S: { _id: 0, hero, zombies: [], spirits: [], shots: [], charge: 0, combo: 0 },
    clipBound: (p) => p,
    three: { vfx3d: {
      spawnBattleScar(x, z, o) { scars.push({ x, z, ...o }); },
      spawnShockRing(x, z, o) { rings.push({ x, z, ...o }); },
      spawnSlashRibbon() {}, spawnImpactBurst() {}, spawnGroundMark() {}, spawnSmokePlume() {}, spawnSwirl() {}, spawnBossAfterimage() {}
    } }
  };
}
const mkBoss = () => ({ x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 });
function mkHelpers(shots, hurt) {
  return {
    bossCue() {},
    spawnShot(from, opts) { shots.push({ from, opts }); return from; },
    bossPoise() {},
    heroHurt(n, msg) { hurt.push(msg); }
  };
}
function run(rt, z, id, helpers, seconds, dt = 0.05) {
  startSignatureSkill(rt, z, id, helpers);
  for (let t = 0; t < seconds && z.state === 'dungeonGimmick'; t += dt) {
    z.stateT += dt;
    stepSignatureSkill(rt, z, dt, helpers);
  }
}

test('v628 stage2: stage 3 bamboo cross reap cuts two diagonal X lines instead of dashing', () => {
  assert.equal(BOSS_SIGNATURE_SPECS.bamboo_cross_reap.shape, 'cross_slash');
  const rt = mkRt({ x: 3.2, z: 0 });
  const z = mkBoss();
  const hurt = [];
  run(rt, z, 'bamboo_cross_reap', mkHelpers([], hurt), 3.2);
  assert.equal(z.x, 0);
  assert.equal(z.z, 0);
  assert.ok(rt.scars.length >= 4, 'two telegraph scars plus two cut scars');
  const rots = [...new Set(rt.scars.map((s) => Math.round(s.rotY * 100)))];
  assert.equal(rots.length, 2, 'two scar directions');
  assert.ok(Math.abs(Math.abs(rots[0] - rots[1]) - 157) <= 1, 'scar directions are perpendicular: ' + rots);
  assert.ok(hurt.length >= 1, 'hero standing on the aim axis, where both diagonals cross, is hit');

  const dodge = mkRt({ x: 3.2, z: 0 });
  const z3 = mkBoss();
  const hurt3 = [];
  const h3 = mkHelpers([], hurt3);
  startSignatureSkill(dodge, z3, 'bamboo_cross_reap', h3);
  dodge.S.hero.x = 1.2; dodge.S.hero.z = 1.8;
  for (let t = 0; t < 3.2 && z3.state === 'dungeonGimmick'; t += 0.05) {
    z3.stateT += 0.05;
    stepSignatureSkill(dodge, z3, 0.05, h3);
  }
  assert.equal(hurt3.length, 0, 'hero that steps off both crossing lines is safe');
});

test('v628 stage2: stage 5 bell wave expands inner, middle, outer bands from the boss', () => {
  assert.equal(BOSS_SIGNATURE_SPECS.pagoda_bell_wave.shape, 'bell_rings');
  const rt = mkRt({ x: 3.8, z: 0 });
  const hurt = [];
  run(rt, mkBoss(), 'pagoda_bell_wave', mkHelpers([], hurt), 3.4);
  const outer = rt.rings.map((r) => r.r1);
  assert.ok(outer.includes(2.6) && outer.includes(5.0) && outer.includes(7.6), 'three bands ' + outer.join(','));
  assert.equal(hurt.length, 1, 'middle band hits hero at 3.8 once');

  const hurtIn = [];
  run(mkRt({ x: 1.2, z: 0 }), mkBoss(), 'pagoda_bell_wave', mkHelpers([], hurtIn), 3.4);
  assert.equal(hurtIn.length, 1, 'inner band hits once, later bands pass outside');
});

test('v628 stage2: stage 11 archer fires + then x volleys and backsteps before fan shots', () => {
  const shots = [];
  run(mkRt(), mkBoss(), 'archer_cross_volley', mkHelpers(shots, []), 3.2);
  assert.equal(shots.length, 8);
  const degs = shots.map((s) => Math.round(((s.opts.ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * 180 / Math.PI) % 360);
  assert.deepEqual(degs.slice(0, 4), [0, 90, 180, 270]);
  assert.deepEqual(degs.slice(4), [45, 135, 225, 315]);
  assert.ok(shots.some((s) => s.opts.gold));
  for (const s of shots) assert.equal(s.from.x, 0);

  const z = mkBoss();
  const shots2 = [];
  run(mkRt({ x: 6, z: 0 }), z, 'archer_backstep_shot', mkHelpers(shots2, []), 3.2);
  assert.ok(z.x < -3.5, 'boss leapt backward, x=' + z.x);
  assert.equal(shots2.length, 10);
  for (const s of shots2) assert.ok(Math.abs(s.opts.ang) < 0.6, 'fan aims at hero');
});

test('v628 stage2: chapter boss phase3 has no midboss signature skills; midbosses 13-15 stay at two phases', () => {
  for (const n of [4, 8, 12, 16]) {
    const p3 = stageOf(n).boss.phase3;
    assert.ok(p3.length > 0);
    for (const id of p3) assert.ok(!BOSS_SIGNATURE_SPECS[id], 'stage ' + n + ' phase3 has ' + id);
  }
  assert.deepEqual(stageOf(4).boss.phase3, ['bloodMoonHunt', 'hunterCombo3', 'slam', 'clones']);
  assert.deepEqual(stageOf(8).boss.phase3, ['namelessExecution', 'donut', 'soak', 'chant', 'hunterCombo3']);
  assert.deepEqual(stageOf(12).boss.phase3, ['abyssalCollapse', 'tether', 'losBlast', 'crossSlash', 'vortexPull', 'hunterCombo3']);
  assert.deepEqual(stageOf(16).boss.phase3, ['dragonCataclysm', 'chainStake', 'meteor', 'rhythm', 'clash']);
  for (const n of [13, 14, 15, 29, 30, 31]) assert.equal(stageOf(n).boss.phase3, undefined);
});

test('v628 stage2: daily dungeon gimmicks spawn hittable props and shots from the boss position', () => {
  for (const id of ['goldVaultRain', 'frostPrismCage', 'centipedeVenomRing']) {
    const rt = mkRt();
    const z = mkBoss();
    const shots = [];
    startDungeonGimmick(rt, z, id, { ...mkHelpers(shots, []), spawnZoneSpirit: () => null });
    const props = rt.S.zombies.filter((p) => p.isSigProp && p.alive);
    assert.ok(props.length >= 2, id + ' props ' + props.length);
    assert.equal(z.dg.needBreaks, 0);
    assert.ok(z.dg.needKills >= 2);
    assert.equal(shots.length, 8);
    for (const s of shots) {
      assert.equal(s.from.x, z.x);
      assert.equal(s.from.z, z.z);
      assert.ok(Number.isFinite(s.opts.ang));
    }
    for (const p of props.slice(0, z.dg.needKills)) breakSigProp(p);
    z.stateT = 0.05;
    stepDungeonGimmick(rt, z, 0.05, mkHelpers([], []));
    assert.equal(z.state, 'stun', id + ' breaks when props are cut');
  }
  const shots = [];
  startDungeonGimmick(mkRt(), mkBoss(), 'vermilionWheel', mkHelpers(shots, []));
  assert.equal(shots.length, 6);
  for (const s of shots) assert.ok(s.from && Number.isFinite(s.from.x) && Number.isFinite(s.opts.ang));
});
