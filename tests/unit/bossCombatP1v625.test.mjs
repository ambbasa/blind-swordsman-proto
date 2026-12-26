import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOSS_COMBAT_P1,
  isBossHyperArmor,
  computeBossMidpointTarget,
  triggerBossZoomPunch,
  stepBossZoomPunch,
  resolveBossHitstop,
  applyPoiseBreakSlowMo,
  startFlurryTime,
  stepFlurryTime,
  recordFlurryHit,
  cancelBossAttacksOnPoiseBreak,
  evaluateBossJustDash,
  startBossWindupHold,
  stepBossWindupHold,
} from '../../v2/js/modules/bossCombatP1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readFile = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v625 Item 1: dynamic 65/35 boss midpoint camera and 4-8% zoom punch clamp + smooth return', () => {
  const hero = { x: 0, z: 0 };
  const boss = { x: 10, z: 20, alive: true, hidden: false };
  const mid = computeBossMidpointTarget(hero, boss, true);
  assert.equal(mid.active, true);
  assert.ok(Math.abs(mid.x - 3.5) < 1e-6, 'expected 35% boss X (3.5), got ' + mid.x);
  assert.ok(Math.abs(mid.z - 7.0) < 1e-6, 'expected 35% boss Z (7.0), got ' + mid.z);

  const deadMid = computeBossMidpointTarget(hero, { ...boss, alive: false }, true);
  assert.equal(deadMid.active, false);
  assert.equal(deadMid.x, 0);
  assert.equal(deadMid.z, 0);

  const S = {};
  const punched = triggerBossZoomPunch(S, 0.15, false);
  assert.equal(punched, BOSS_COMBAT_P1.zoomPunchMax, 'zoom punch must clamp at 8%');

  const kPeak = stepBossZoomPunch(S, hero, { x: 4, z: 0, alive: true, hidden: false }, 0.05, false);
  assert.ok(kPeak >= 0.92 && kPeak < 1.0, 'zoom multiplier must stay within 4-8% zoom-in range, got ' + kPeak);

  for (let i = 0; i < 60; i++) stepBossZoomPunch(S, hero, { x: 30, z: 0, alive: true, hidden: false }, 0.05, false);
  const kAfter = stepBossZoomPunch(S, hero, { x: 30, z: 0, alive: true, hidden: false }, 0.05, false);
  assert.ok(Math.abs(kAfter - 1.0) < 0.01, 'zoom punch must smoothly return to 1.0, got ' + kAfter);

  const runLoopSrc = readFile('v2/js/modules/runLoop.js');
  assert.match(runLoopSrc, /computeBossMidpointTarget/);
  assert.match(runLoopSrc, /stepBossZoomPunch/);
});

test('v625 Item 2: hitstop tiers (50ms boss slash, 80ms just/parry, 120ms + 0.35s 0.28x poise break) and directional cam punch', () => {
  const hsSlash = resolveBossHitstop('bossSlash', 0);
  assert.ok(hsSlash >= 0.045 && hsSlash <= 0.055, 'boss slash hitstop must be 45-55ms, got ' + hsSlash);
  assert.equal(resolveBossHitstop('justDash', 0), 0.080);
  assert.equal(resolveBossHitstop('parry', 0), 0.080);
  assert.equal(resolveBossHitstop('poiseBreak', 0), 0.120);

  const S = {};
  assert.equal(applyPoiseBreakSlowMo(S, false), true);
  assert.equal(S.slowMul, 0.28);
  assert.equal(S.slowMulT, 0.35);

  const Sred = {};
  assert.equal(applyPoiseBreakSlowMo(Sred, true), false, 'reducedMotion must skip slow-mo');

  const juiceSrc = readFile('v2/js/modules/combatJuice.js');
  assert.match(juiceSrc, /function addDirCamPunch/);
  assert.ok(juiceSrc.includes('buf.x = -(dx / len)'), 'directional cam punch must kick opposite to strike vector');
});

test('v625 Item 3: boss hyperarmor, poise break attack cancel, 2.5s groggy flurry time and banner', () => {
  assert.equal(isBossHyperArmor({ alive: true, state: 'melee' }), true);
  assert.equal(isBossHyperArmor({ alive: true, state: 'slamTele' }), true);
  assert.equal(isBossHyperArmor({ alive: true, state: 'groggy' }), false);
  assert.equal(isBossHyperArmor({ alive: true, state: 'walk' }), false);

  const boss = {
    alive: true, state: 'slamTele', melee: { hit: false }, slam: { x: 2, z: 3 },
    sweep: { r: 6 }, volley: { n: 5 }, leapY: 2.5, _warnTicked: true
  };
  let sideCleared = false;
  cancelBossAttacksOnPoiseBreak(boss, () => { sideCleared = true; });
  assert.equal(sideCleared, true);
  assert.equal(boss.melee, null);
  assert.equal(boss.slam, null);
  assert.equal(boss.sweep, null);
  assert.equal(boss.volley, null);
  assert.equal(boss.leapY, 0);

  const S = { _bossDashSpamN: 4, parryCd: 0.4 };
  const fl = startFlurryTime(S, BOSS_COMBAT_P1.groggyDur);
  assert.equal(fl.active, true);
  assert.equal(fl.dur, 2.5);
  assert.equal(fl.banner, '체세 붕괴 — 연참!');
  assert.equal(S._bossDashSpamN, 0);
  assert.equal(S.parryCd, 0);

  const h1 = recordFlurryHit(S, false);
  const h2 = recordFlurryHit(S, false);
  assert.ok(h2.hitstop > h1.hitstop && h2.hitstop <= BOSS_COMBAT_P1.flurryHitstopCap);
  assert.ok(h2.zoomIn > h1.zoomIn && h2.zoomIn <= BOSS_COMBAT_P1.zoomPunchMax);

  assert.equal(stepFlurryTime(S, { alive: true, state: 'groggy' }, 1.0), true);
  assert.equal(stepFlurryTime(S, { alive: true, state: 'groggy' }, 2.0), false);
  assert.equal(S.flurryTime.active, false);

  const ovlSrc = readFile('v2/js/modules/bossOverlay.js');
  assert.match(ovlSrc, /체세 붕괴 — 연참!/);
});

test('v625 Item 4: just dash (0.22s window, 0.25s iframe, 간파!, bonus poise, 80ms hitstop, cd refund)', () => {
  const hero = { x: 0, z: 0 };
  const boss = { x: 3, z: 0, r: 1.3, alive: true, hidden: false, state: 'melee', stateT: 0.30, combatT: 5.0, melee: { hit: false, tell: 0.45, range: 5.5 } };
  const res = evaluateBossJustDash(boss, hero, { x: -1, z: 0 }, { x: 5, z: 0 }, { pathR: 1.1 });
  assert.ok(res && res.triggered, 'just dash must trigger within 0.22s window (rem=0.15s)');
  assert.equal(res.iframe, 0.25);
  assert.equal(res.hitstop, 0.080);
  assert.equal(res.label, '간파!');
  assert.ok(res.poiseDmg > 0);

  const tooEarly = evaluateBossJustDash({ ...boss, stateT: 0.05 }, hero, { x: -1, z: 0 }, { x: 5, z: 0 }, { pathR: 1.1 });
  assert.equal(tooEarly, null, 'just dash must not trigger outside 0.22s window (rem=0.40s)');

  const kiaiBoss = { ...boss, state: 'kiai', stateT: 0.30 };
  assert.equal(evaluateBossJustDash(kiaiBoss, hero, { x: -1, z: 0 }, { x: 5, z: 0 }, { pathR: 1.1 }), null, 'must not conflict with tap-parry kiai gimmick');

  const dashSrc = readFile('v2/js/modules/dashController.js');
  assert.match(dashSrc, /evaluateBossJustDash/);
});

test('v625 Item 5: boss attack windup hold (0.22x -> 1.35x) and boss-only dark-fantasy silhouette rim light', () => {
  const G = { cur: 'slam' };
  startBossWindupHold(G, 1.15);
  const sHold = stepBossWindupHold(G, 0.10);
  assert.equal(sHold, 0.22, 'windup hold must slow animation to 0.22x');
  assert.equal(G._windupHold.phase, 'hold');

  const sStrike = stepBossWindupHold(G, 0.25);
  assert.equal(sStrike, 1.35, 'strike release must accelerate animation to 1.35x');
  assert.equal(G._windupHold.phase, 'strike');

  const glbSrc = readFile('v2/js/glbboss.js');
  assert.match(glbSrc, /uBossRimColor/);
  assert.match(glbSrc, /uBossRimIntensity/);
  assert.ok(glbSrc.includes("bossSp ? 'monster-pbr-clean-v592-bossrim' : 'monster-pbr-clean-v592'"));
  assert.equal(glbSrc.includes('mRimF'), false, 'normal mobs must not receive mobRim coating');
});
