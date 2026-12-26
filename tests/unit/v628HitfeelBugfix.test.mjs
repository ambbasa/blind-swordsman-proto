import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveHitstopDuration, HITSTOP_TIERS } from '../../v2/js/modules/slashHitfeel.js';
import { resolveBossHitstop } from '../../v2/js/modules/bossCombatP1.js';
import { startSignatureSkill, stepSignatureSkill, breakSigProp } from '../../v2/js/modules/bossSignatureKit.js';
import { stageOf } from '../../v2/js/modules/stages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function sigRt() {
  return { S: { _id: 0, hero: { x: 4, z: 0 }, zombies: [], spirits: [], shots: [], charge: 0, combo: 0 }, clipBound: (p) => p };
}
function sigBoss() {
  return { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
}
function sigHelpers(shots, hurt) {
  return {
    bossCue() {},
    spawnShot(from, opts) { shots.push({ from, opts }); return { x: from.x, z: from.z }; },
    bossPoise(z, n) { z.poiseHits = (z.poiseHits || 0) + n; },
    heroHurt(n, msg) { hurt.push(msg); }
  };
}

test('v628 hitstop: mob 60ms, crit +20ms, boss slash 75ms, queued input keeps 55ms', () => {
  assert.equal(resolveHitstopDuration({}), 0.060);
  assert.equal(resolveHitstopDuration({ isCrit: true }), 0.080);
  assert.equal(resolveBossHitstop('bossSlash', 0), 0.075);
  assert.equal(HITSTOP_TIERS.queuedCap, 0.055);
  assert.match(read('v2/js/modules/dashController.js'), /rt\.S\.hitstop > 0\.055\) rt\.S\.hitstop = 0\.055;/);
});

test('v628 hit feel: shake, base boss cam punch, hyperarmor jolt, mob haptic, boss ink radius', () => {
  const ce = read('v2/js/modules/combatEngine.js');
  assert.match(ce, /addShake\(opts\.isElite \? 0\.30 : 0\.28\)/);
  assert.match(ce, /addShake\(\(isWeak \? 0\.46 : 0\.36\)/);
  assert.match(ce, /addCamPunch\(isCombo3 \? 3\.4 : \(\(isWeak \|\| tactic\.backstab\) \? 2\.2 : 2\.0\)\)/);
  assert.match(ce, /isBossHyperArmor\(z\) \? 0\.09/);
  assert.match(ce, /if \(rt\.haptic\) rt\.haptic\(11\);/);
  assert.match(ce, /radius: isWeak \? 1\.9 : 1\.8/);
  assert.match(read('v2/js/glbboss.js'), /G\.hitFlashT = 0\.080/);
  const audio = read('v2/js/audio.js');
  assert.match(audio, /sfxCool\('hit', 0\.030\)/);
  assert.match(audio, /tone\(t0, \(isFin \? 78/);
});

test('v628 radial_volley spawns shots at the boss with finite coordinates and gold reflect shots', () => {
  const rt = sigRt();
  const z = sigBoss();
  const shots = [];
  startSignatureSkill(rt, z, 'shadow_ink_volley', sigHelpers(shots, []));
  assert.ok(shots.length >= 8, 'first wave fires');
  for (const s of shots) {
    assert.ok(Number.isFinite(s.from.x) && Number.isFinite(s.from.z));
    assert.equal(s.from.x, z.x);
    assert.ok(Number.isFinite(s.opts.ang) && s.opts.speed > 0);
  }
  assert.ok(shots.some((s) => s.opts.gold === true), 'gold reflect shot exists');
  assert.ok(shots.some((s) => s.opts.gold === false), 'normal shot exists');
});

test('v628 spirit_break summons hittable props; breaking them breaks the gimmick and shreds poise', () => {
  const rt = sigRt();
  const z = sigBoss();
  startSignatureSkill(rt, z, 'ash_brazier_gimmick', sigHelpers([], []));
  const props = rt.S.zombies.filter((p) => p.isSigProp && p.alive);
  assert.equal(props.length, 2);
  assert.equal(z.dg.needKills, 2);
  assert.equal(z.dg.needBreaks, 0);
  for (const p of props) assert.equal(breakSigProp(p), true);
  z.stateT = 0.1;
  stepSignatureSkill(rt, z, 0.1, sigHelpers([], []));
  assert.equal(z.state, 'stun');
  assert.ok(z.poiseHits >= 2.2);
  assert.equal(rt.S.zombies.filter((p) => p.isSigProp && p.alive).length, 0);
});

test('v628 spirit_break timeout with props alive blasts the hero and clears props', () => {
  const rt = sigRt();
  rt.S.hero = { x: 1.5, z: 0 };
  const z = sigBoss();
  const hurt = [];
  const helpers = sigHelpers([], hurt);
  startSignatureSkill(rt, z, 'frost_censer_gimmick', helpers);
  assert.equal(rt.S.zombies.filter((p) => p.isSigProp && p.alive).length, 2);
  z.stateT = z.dg.dur + 0.05;
  stepSignatureSkill(rt, z, 0.05, helpers);
  assert.notEqual(z.state, 'dungeonGimmick');
  assert.ok(hurt.length >= 1);
  assert.equal(rt.S.zombies.filter((p) => p.isSigProp && p.alive).length, 0);
});

test('v628 stage 8 keeps chant and shuffle, stage 16 keeps clash, stage 2 drops shoulder reading', () => {
  const s8 = stageOf(8).boss.phase2;
  assert.ok(s8.includes('chant') && s8.includes('shuffle'));
  assert.ok(stageOf(16).boss.phase2.includes('clash'));
  const eng = read('v2/js/modules/bossEngine.js');
  assert.match(eng, /const LEGACY_GESTURE_PATS = \{ veil: 1 \};/);
  assert.doesNotMatch(eng, /stage === 2 \? 'shoulder'/);
  assert.match(read('v2/js/modules/combatVisualLoot.js'), /s\.state === 'clash'/);
  assert.match(read('v2/js/modules/combatVisualLoot.js'), /s\.state === 'chant'/);
  assert.doesNotMatch(read('v2/js/modules/stages.js'), /seal: true/);
});
