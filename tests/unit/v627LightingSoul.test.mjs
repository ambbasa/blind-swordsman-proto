import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SOUL_A, isSoulRhythm, isHunterPilot, applyHunterWindup, hunterAttackEnded, hunterRecoverPoise, syncHunterSoulAnim,
  markSignatureSoul, signatureSoulEnded, stepHunterSoul, eliteSoulWindup, eliteSoulPhase, eliteSoulAnimScale,
  tickEliteSoul, soulHitBonus, ELITE_SOUL
} from '../../v2/js/modules/bossSoulslikeA.js';
import { LETHAL_COUNTER, openLethalCounter, takeLethalCounter } from '../../v2/js/modules/bossCombatP1.js';
import { startSignatureSkill, stepSignatureSkill } from '../../v2/js/modules/bossSignatureKit.js';
import { createAudio } from '../../v2/js/audio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stageS = (id) => ({ stageNo: id, stage: { id }, hero: { x: 4, z: 0 } });

test('v627 lighting: exposure, base lights and fog floor are raised', () => {
  assert.match(read('v2/js/modules/world3d.js'), /toneMappingExposure = 1\.3[0-4];/);
  const ml = read('v2/js/modules/mainLoop.js');
  assert.match(ml, /normal: Object\.freeze\(\{ amb: 0\.36, hemi: 0\.78, fill: 0\.55, moon: 2\.65 \}\)/);
  assert.match(ml, /boss: Object\.freeze\(\{ amb: 0\.42, hemi: 0\.88, fill: 0\.62, moon: 2\.95 \}\)/);
  assert.match(ml, /rim\.intensity = 1\.08/);
  assert.match(ml, /FOG_FLOOR/);
  assert.doesNotMatch(read('v2/js/modules/world3d.js'), /metalStudioEnv\.js\?v=/);
});

test('v627 soul rhythm covers every story stage boss (v646: daily dungeon and samsara included)', () => {
  for (let id = 1; id <= 16; id++) assert.equal(isSoulRhythm(stageS(id)), true, 'stage ' + id);
  assert.equal(isSoulRhythm({ stage: { id: 3 }, dailyDungeon: true }), true);
  assert.equal(isSoulRhythm({ stage: { id: 17 } }), true);
  assert.equal(isHunterPilot(stageS(3)), false);
  const z = { sweep: { tele: 0.9 }, teleMul: 1 };
  applyHunterWindup(z, stageS(7), 'sweep');
  assert.equal(z.sweep.soul, true);
  assert.ok(Math.abs(z.sweep.tele - (SOUL_A.prep + SOUL_A.hold + SOUL_A.strike)) < 1e-9);
});

test('v627 midboss signature: glint curve during the skill, recover opening after it', () => {
  const S = stageS(2);
  const z = { alive: true, x: 0, z: 0, r: 1.2, state: 'walk', stateT: 0, teleMul: 1, obj: { userData: { m3d: {} }, traverse: () => {} } };
  const rt = { S, audio: {} };
  assert.equal(startSignatureSkill(rt, z, 'gate_bar_cleave', {}), true);
  assert.equal(z.dg.soul, true);
  const phases = new Set();
  let peak = false;
  for (let t = 0; t < z.dg.dur; t += 0.02) {
    z.stateT = t;
    syncHunterSoulAnim(z, rt);
    const s = z.obj.userData.m3d.soul;
    if (s) { phases.add(s.phase); if (s.peak) peak = true; }
  }
  assert.deepEqual([...phases].sort(), ['hold', 'prep', 'strike']);
  assert.equal(peak, true);
  z.stateT = z.dg.dur;
  stepSignatureSkill(rt, z, 0.016, {});
  assert.equal(z.state, 'recover');
  assert.equal(z.recoverDur, SOUL_A.recover2);
  const texts = [];
  assert.ok(Math.abs(hunterRecoverPoise({ S, spawnFloater: (x, zz, t) => texts.push(t) }, z, 1) - 1.35) < 1e-9);
  assert.deepEqual(texts, ['빈틈!']);
  stepHunterSoul({ S }, z, z.recoverDur + 0.1, {});
  z.stateT = z.recoverDur + 0.1;
  stepHunterSoul({ S }, z, 0.01, {});
  assert.equal(z.state, 'walk');
});

test('v627 daily dungeon signature (v646: soul rhythm) recovers after the skill', () => {
  const S = { ...stageS(2), dailyDungeon: true };
  const z = { alive: true, x: 0, z: 0, state: 'walk', stateT: 0, teleMul: 1 };
  startSignatureSkill({ S }, z, 'gate_bar_cleave', {});
  assert.equal(z.dg.soul, true);
  z.stateT = z.dg.dur;
  stepSignatureSkill({ S }, z, 0.016, {});
  assert.equal(z.state, 'recover');
  markSignatureSoul(z, S);
  assert.equal(signatureSoulEnded(z, S), true);
});

test('v627 elite: three-step windup, hold slowdown, glint peak once, recover opening x1.35', () => {
  const S = stageS(3);
  const e = { elite: true, x: 0, z: 0 };
  const dur = eliteSoulWindup(e, S, 0.34);
  assert.ok(Math.abs(dur - (SOUL_A.prep + SOUL_A.hold + SOUL_A.strike)) < 1e-9);
  assert.equal(eliteSoulWindup({ elite: false }, S, 0.34), 0.34);
  const seen = new Set();
  let slow = 1, fast = 1;
  for (let t = 0; t < dur; t += 0.01) {
    e.atkTele = dur - t;
    const p = eliteSoulPhase(e);
    seen.add(p.phase);
    if (p.phase === 'hold') slow = eliteSoulAnimScale(e);
    if (p.phase === 'strike') fast = eliteSoulAnimScale(e);
  }
  assert.deepEqual([...seen].sort(), ['hold', 'prep', 'strike']);
  assert.equal(slow, SOUL_A.holdScale);
  assert.equal(fast, SOUL_A.strikeScale);
  let ticks = 0;
  const rt = { S, audio: { bossGlintTick: () => { ticks++; } } };
  for (let t = 0; t < dur; t += 0.01) { e.atkTele = dur - t; tickEliteSoul(rt, e, 0.01, false); }
  assert.equal(ticks, 1);
  e.atkTele = 0;
  tickEliteSoul(rt, e, 0.01, true);
  assert.equal(e.eliteRecoverT, ELITE_SOUL.recover);
  const texts = [];
  assert.equal(soulHitBonus({ S, spawnFloater: (x, zz, t) => texts.push(t) }, e, 5, 'slash').dmg, 1.35);
  assert.deepEqual(texts, ['빈틈!']);
  tickEliteSoul(rt, e, ELITE_SOUL.recover + 0.01, false);
  assert.equal(e.eliteRecoverT, 0);
  assert.equal(soulHitBonus({ S }, e, 5, 'slash').dmg, 1);
});

test('v627 lethal counter: 1.2s window, next slash x1.45 damage and x1.5 poise, consumed once', () => {
  assert.equal(LETHAL_COUNTER.window, 1.2);
  const stops = [];
  const S = { hero: { x: 0, z: 0 } };
  openLethalCounter({ S, addHitstop: (s) => stops.push(s) }, null);
  assert.equal(S.lethalCounterT, 1.2);
  assert.deepEqual(stops, [0.10]);
  assert.equal(takeLethalCounter(S, 'poison'), null);
  const b = soulHitBonus({ S }, { isBoss: true }, 10, 'slash');
  assert.equal(b.dmg, 1.45);
  assert.equal(b.poise, 1.5);
  assert.equal(S.lethalCounterT, 0);
  assert.equal(soulHitBonus({ S }, { isBoss: true }, 10, 'slash').dmg, 1);
  assert.match(read('v2/js/modules/combatParryCleave.js'), /openLethalCounter\(rt, prec\.z/);
  assert.match(read('v2/js/modules/dashController.js'), /openLethalCounter\(rt, _jdBoss\)/);
  assert.match(read('v2/js/modules/combatStatusEvo.js'), /lethalCounterT/);
  const a = createAudio();
  assert.equal(a.counterShatter(), false);
});

test('v627 telegraphs: sweep and slam use thin dark outlines, volley keeps gold gimmick colors', () => {
  const t = read('v2/js/modules/bossTelegraph3d.js');
  assert.doesNotMatch(t, /mix\(goldC, ivoryC, uUrgent\)/);
  assert.match(t, /isGold \* 0\.85/);
});
