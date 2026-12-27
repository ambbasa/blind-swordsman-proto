import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SOUL_A,
  HUNTER_COMBOS,
  isHunterPilot,
  soulWindupDur,
  soulCurvePhase,
  applyHunterWindup,
  startHunterCombo,
  hunterAttackEnded,
  stepHunterSoul,
  stepHunterRootMotion,
  hunterRecoverPoise,
} from '../../v2/js/modules/bossSoulslikeA.js';
import { evaluateBossJustDash } from '../../v2/js/modules/bossCombatP1.js';
import { STAGES } from '../../v2/js/modules/stages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readFile = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const hunterS = { stageNo: 4, stage: { id: 4 }, hero: { x: 6, z: 0 } };

function mkBoss() {
  return { alive: true, x: 0, z: 0, r: 1.2, state: 'walk', stateT: 0, teleMul: 1, phase: 1 };
}

function fakeRt(S, extra) {
  return Object.assign({
    S,
    clipBound: (p) => ({ x: p.x, z: p.z }),
    clampPointToArena: (x, z) => ({ x, z }),
  }, extra || {});
}

test('v626 A1: three-step delay curve prep 0.35s -> hold 0.32-0.48s at 0.18x -> strike 0.14s at 1.45x', () => {
  assert.equal(SOUL_A.prep, 0.35);
  assert.ok(SOUL_A.hold >= 0.32 && SOUL_A.hold <= 0.48);
  assert.ok(SOUL_A.holdCombo3 >= 0.32 && SOUL_A.holdCombo3 <= 0.48);
  assert.equal(SOUL_A.strike, 0.14);
  assert.equal(SOUL_A.holdScale, 0.18);
  assert.equal(SOUL_A.strikeScale, 1.45);
  const hold = SOUL_A.hold;
  const tele = soulWindupDur(hold, 1);
  assert.equal(soulCurvePhase(0.1, tele, hold), 'prep');
  assert.equal(soulCurvePhase(SOUL_A.prep + hold - 0.02, tele, hold), 'hold');
  assert.equal(soulCurvePhase(SOUL_A.prep + hold + 0.02, tele, hold), 'strike');
  assert.equal(soulCurvePhase(tele * 0.5, tele * 2, hold), 'prep', 'teleMul stretches the curve proportionally');

  const z = mkBoss();
  z.state = 'sweepTele';
  z.sweep = { tele: 0.92 };
  applyHunterWindup(z, hunterS, 'sweep');
  assert.ok(Math.abs(z.sweep.tele - tele) < 1e-9);
  const other = mkBoss();
  other.sweep = { tele: 0.92 };
  applyHunterWindup(other, { stageNo: 5, stage: { id: 5 } }, 'sweep');
  assert.ok(Math.abs(other.sweep.tele - tele) < 1e-9, 'midboss telegraph gets the soul windup');
  const dungeon = mkBoss();
  dungeon.sweep = { tele: 0.92 };
  applyHunterWindup(dungeon, { stageNo: 5, stage: { id: 5 }, dailyDungeon: true }, 'sweep');
  assert.ok(Math.abs(dungeon.sweep.tele - tele) < 1e-9, 'v646: daily dungeon bosses get the soul windup');
  assert.equal(isHunterPilot({ stage: { id: 4 }, dailyDungeon: true }), false);

  const glb = readFile('v2/js/glbboss.js');
  assert.match(glb, /SOUL_A\.holdScale/);
  assert.match(glb, /SOUL_A\.strikeScale/);
});

test('v626 A1: just dash 간파 window (0.22s) opens right after the glint peak and covers the 0.14s strike', () => {
  const hold = SOUL_A.hold;
  const tele = soulWindupDur(hold, 1);
  const peakT = SOUL_A.prep + hold;
  assert.ok(tele - peakT <= 0.22, 'strike after the peak fits inside the just window');
  const boss = { alive: true, x: 0, z: 0, r: 1.2, state: 'sweepTele', stateT: peakT + 0.02, sweep: { tele, soul: true, range: 6 } };
  const jd = evaluateBossJustDash(boss, { x: 3, z: 0 }, { x: -2, z: 0 }, { x: 2, z: 0 });
  assert.ok(jd && jd.triggered, 'dash through the boss just after the glint peak is 간파');
  assert.equal(jd.label, '간파!');
  const early = evaluateBossJustDash({ ...boss, stateT: 0.1 }, { x: 3, z: 0 }, { x: -2, z: 0 }, { x: 2, z: 0 });
  assert.equal(early, null, 'early dash during prep is not 간파');

  const cTele = soulWindupDur(hold, 1);
  const charge = { alive: true, x: 0, z: 0, r: 1.2, state: 'telegraph', stateT: cTele - 0.1, teleMul: 1, soulCharge: { tele: cTele } };
  const jc = evaluateBossJustDash(charge, { x: 2, z: 0 }, { x: -2, z: 0 }, { x: 2, z: 0 }, { teleT: 3 });
  assert.ok(jc && jc.triggered, 'charge telegraph uses the hunter delay duration');
});

test('v626 A2: hunterCombo2 (phase 1) sweep -> 0.28s gap -> slam -> 1.25s recover', () => {
  const z = mkBoss();
  const rt = fakeRt(hunterS);
  const calls = [];
  const deps = { P: { slam: { tele: 1.15 } }, startSweep: () => calls.push('sweep'), startSlam: (b) => { calls.push('slam'); b.state = 'slamTele'; b.slam = { tele: 1.15 }; } };
  startHunterCombo(z, 'hunterCombo2');
  z.state = 'sweepTele';
  assert.equal(hunterAttackEnded(z, hunterS, 'sweep', 0.85), true);
  assert.equal(z.state, 'comboGap');
  assert.equal(z.gapDur, 0.28);
  z.stateT = 0.2;
  assert.equal(stepHunterSoul(rt, z, 0.016, deps), true);
  assert.deepEqual(calls, []);
  z.stateT = 0.29;
  stepHunterSoul(rt, z, 0.016, deps);
  assert.deepEqual(calls, ['slam']);
  assert.ok(Math.abs(z.slam.tele - soulWindupDur(SOUL_A.hold, 1)) < 1e-9);
  hunterAttackEnded(z, hunterS, 'slam', 1.0);
  assert.equal(z.state, 'recover');
  assert.equal(z.recoverDur, 1.25);
  assert.equal(z.soulCombo, null);
  z.stateT = 1.2;
  stepHunterSoul(rt, z, 0.016, deps);
  assert.equal(z.state, 'recover');
  z.stateT = 1.26;
  stepHunterSoul(rt, z, 0.016, deps);
  assert.equal(z.state, 'walk');
});

test('v626 A2: hunterCombo3 (phase 2+) sweep -> reverse sweep -> slam with 0.45s hold -> 1.50s recover', () => {
  assert.deepEqual(HUNTER_COMBOS.hunterCombo3.beats, ['sweep', 'sweepRev', 'slam']);
  const z = mkBoss();
  z.phase = 2;
  const rt = fakeRt(hunterS);
  const deps = {
    P: { slam: { tele: 1.15 } },
    startSweep: (b) => { b.state = 'sweepTele'; b.sweep = { tele: 0.92, aimA: 0 }; },
    startSlam: (b) => { b.state = 'slamTele'; b.slam = { tele: 1.15 }; },
  };
  startHunterCombo(z, 'hunterCombo3');
  z.state = 'sweepTele';
  hunterAttackEnded(z, hunterS, 'sweep', 0.85);
  assert.equal(z.state, 'comboGap');
  assert.equal(z.soulNext, 'sweepRev');
  z.stateT = 0.2;
  stepHunterSoul(rt, z, 0.016, deps);
  assert.equal(z.state, 'sweepTele');
  assert.equal(z.sweep.reverse, true);
  hunterAttackEnded(z, hunterS, 'sweep', 0.85);
  assert.equal(z.soulNext, 'slam');
  z.stateT = 0.1;
  stepHunterSoul(rt, z, 0.016, deps);
  assert.equal(z.state, 'slamTele');
  assert.equal(z.soulHold, 0.45);
  hunterAttackEnded(z, hunterS, 'slam', 1.0);
  assert.equal(z.state, 'recover');
  assert.equal(z.recoverDur, 1.5);
});

test('v626 A2: single charge/sweep/slam get a recover of at least 0.55-0.75s; other bosses keep stun', () => {
  for (const [kind, stun] of [['charge', 1.2], ['sweep', 0.85], ['slam', 1.0]]) {
    const z = mkBoss();
    z.state = 'stun';
    hunterAttackEnded(z, hunterS, kind, stun);
    assert.equal(z.state, 'recover');
    assert.ok(z.recoverDur >= 0.55 && z.recoverDur >= stun, kind + ' recover ' + z.recoverDur);
  }
  const short = mkBoss();
  hunterAttackEnded(short, hunterS, 'sweep', 0.3);
  assert.ok(short.recoverDur >= 0.55 && short.recoverDur <= 0.75);
  const other = mkBoss();
  assert.equal(hunterAttackEnded(other, { stage: { id: 5 } }, 'sweep', 0.85), true);
  assert.equal(other.state, 'recover');
  const dungeon = mkBoss();
  assert.equal(hunterAttackEnded(dungeon, { stage: { id: 5 }, dailyDungeon: true }, 'sweep', 0.85), true);
  assert.equal(dungeon.state, 'recover');
});

test('v626 A2: recover hit gives poise damage x1.35 and 빈틈! floater, only for the hunter pilot', () => {
  const texts = [];
  const rt = { S: hunterS, spawnFloater: (x, z, t) => texts.push(t) };
  const z = { state: 'recover', x: 0, z: 0 };
  assert.ok(Math.abs(hunterRecoverPoise(rt, z, 0.65) - 0.65 * 1.35) < 1e-9);
  assert.deepEqual(texts, ['빈틈!']);
  assert.equal(hunterRecoverPoise(rt, { state: 'stun' }, 0.65), 0.65);
  assert.ok(Math.abs(hunterRecoverPoise({ S: { stage: { id: 5 } } }, z, 0.65) - 0.65 * 1.35) < 1e-9);
  assert.ok(Math.abs(hunterRecoverPoise({ S: { stage: { id: 5 }, dailyDungeon: true } }, z, 0.65) - 0.65 * 1.35) < 1e-9);
  assert.match(readFile('v2/js/modules/bossPhaseRites.js'), /hunterRecoverPoise\(rt, z,/);
});

test('v626 A3: root step moves 1.2-1.8m toward the hero in the last 0.16s and clamps to arena and pillars', () => {
  assert.ok(SOUL_A.stepDist >= 1.2 && SOUL_A.stepDist <= 1.8);
  assert.equal(SOUL_A.stepDur, 0.16);
  const tele = soulWindupDur(SOUL_A.hold, 1);
  const mk = () => Object.assign(mkBoss(), { state: 'sweepTele', sweep: { tele, soul: true } });

  const early = mk();
  early.stateT = tele - 0.3;
  stepHunterRootMotion(fakeRt(hunterS), early, 0.016);
  assert.equal(early.x, 0, 'no step before the last 0.16s');

  const z = mk();
  for (let t = tele - SOUL_A.stepDur; t <= tele + 1e-9; t += 0.016) {
    z.stateT = t;
    stepHunterRootMotion(fakeRt(hunterS), z, 0.016);
  }
  z.stateT = tele;
  stepHunterRootMotion(fakeRt(hunterS), z, 0.016);
  assert.ok(z.x > 1.2 && z.x <= 1.8, 'step distance ' + z.x);
  assert.ok(Math.abs(z.z) < 1e-9);

  const wall = mk();
  const rtWall = fakeRt(hunterS, { clipBound: (p) => ({ x: Math.min(p.x, 0.5), z: p.z }) });
  for (let t = tele - SOUL_A.stepDur; t <= tele + 1e-9; t += 0.016) { wall.stateT = t; stepHunterRootMotion(rtWall, wall, 0.016); }
  assert.ok(wall.x <= 0.5 + 1e-9, 'arena clamp ' + wall.x);

  const pil = mk();
  const S2 = { ...hunterS, zombies: [{ alive: true, isPillar: true, x: 2.2, z: 0, r: 0.8 }] };
  for (let t = tele - SOUL_A.stepDur; t <= tele + 1e-9; t += 0.016) { pil.stateT = t; stepHunterRootMotion(fakeRt(S2), pil, 0.016); }
  assert.ok(pil.x <= 2.2 - 0.8 - 1.2 + 1e-6, 'pillar clamp ' + pil.x);
});

test('v626 A: stage 4 combos added while volley and star3 goldReflect stay intact', () => {
  const s4 = STAGES.find((s) => s.id === 4);
  assert.ok(s4.boss.patterns.includes('hunterCombo2'));
  assert.ok(s4.boss.phase2.includes('hunterCombo3'));
  assert.ok(s4.boss.patterns.includes('volley') && s4.boss.phase2.includes('volley'));
  assert.equal(s4.star3.counter, 'goldReflect');
  assert.equal(s4.star3.need, 2);
  for (const s of STAGES) {
    if ([4, 8, 12, 16].includes(s.id)) continue;
    const all = ((s.boss && s.boss.patterns) || []).concat((s.boss && s.boss.phase2) || [], (s.boss && s.boss.phase3) || []);
    assert.ok(!all.includes('hunterCombo2') && !all.includes('hunterCombo3'), 'combo leaked to stage ' + s.id);
  }
  assert.equal(SOUL_A.crackDur, 6);
});
