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
  computeHeroFootRingState,
  triggerBleedLifestealFx,
  isImugiBossStage,
  computeBossHitboxRadius,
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
  assert.equal(ovlSrc.includes('drawFlurryBanner'), false, 'duplicate center flurry box must be removed from bossOverlay');
  const patSrc = readFile('v2/js/modules/bossPatterns.js');
  assert.match(patSrc, /체세 붕괴 — 연참!/, 'top boss banner in bossPatterns.js must display 체세 붕괴 — 연참!');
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

test('v625 P2-1 & P2-2: bleed/lifesteal 3-part feedback (blood splatter, homing orbs, HP bar heal flash)', () => {
  const calls = { sparks: 0, splatter: 0, orbs: 0 };
  const mockRt = {
    S: { hero: { x: 0, z: 0 } },
    reducedMotion: () => false,
    three: {
      vfx3d: {
        spawnSparks: () => { calls.sparks++; },
        spawnInkSplatter: () => { calls.splatter++; },
        spawnLifestealOrbs: () => { calls.orbs++; return 3; },
      }
    }
  };
  assert.equal(triggerBleedLifestealFx(mockRt, 2, -2, { orbCount: 3, lifesteal: true, heal: true }), true);
  assert.equal(calls.sparks, 1);
  assert.equal(calls.splatter, 1);
  assert.equal(calls.orbs, 1);
  assert.ok(mockRt.S._hpHealFlashT > 0);

  const hudSrc = readFile('v2/js/modules/saveHud.js');
  assert.match(hudSrc, /hp-heal-flash/);
  const cssSrc = readFile('v2/css/ui-v4.css');
  assert.match(cssSrc, /hpHealPulse/);
  const statusSrc = readFile('v2/js/modules/combatStatusEvo.js');
  assert.match(statusSrc, /z.bleed > 0/);
});

test('v625 P2-3: player foot arc dash ring progress & golden flurry pulse (single shader mesh, zero per-frame geo)', () => {
  const ready = computeHeroFootRingState({ playing: true, boss: null }, false);
  assert.equal(ready.progress, 1.0);
  assert.equal(ready.flurry, 0.0);

  const dashing = computeHeroFootRingState({ playing: true, dash: { t: 0.07, dur: 0.14 } }, false);
  assert.ok(Math.abs(dashing.progress - 0.5) < 1e-6);
  assert.equal(dashing.flurry, 0.0);

  const cd = computeHeroFootRingState({ playing: true, boss: { alive: true, state: 'walk' }, _bossDashSpamN: 2, _lastDashLandT: 10.0, elapsed: 10.45 }, false);
  assert.ok(Math.abs(cd.progress - 0.5) < 1e-6);

  const flurry = computeHeroFootRingState({ playing: true, boss: { alive: true, state: 'groggy' }, flurryTime: { active: true } }, false);
  assert.equal(flurry.progress, 1.0);
  assert.equal(flurry.flurry, 1.0);

  const vfxP2Src = readFile('v2/js/modules/bossCombatVfxP2.js');
  assert.match(vfxP2Src, /uProgress/);
  assert.match(vfxP2Src, /uFlurry/);
  assert.match(vfxP2Src, /InstancedMesh/);
});

test('v625 P2-4: boss shockwave dust ring & pooled ground scar/blood decals (4-6s fade)', () => {
  const vfxP2Src = readFile('v2/js/modules/bossCombatVfxP2.js');
  assert.match(vfxP2Src, /SHOCKWAVE_DUST_SLOTS = 4/);
  assert.match(vfxP2Src, /spawnShockwaveDust/);

  const bossEngSrc = readFile('v2/js/modules/bossEngine.js');
  assert.match(bossEngSrc, /spawnShockwaveDust/);

  const ritesSrc = readFile('v2/js/modules/bossPhaseRites.js');
  assert.match(ritesSrc, /spawnShockwaveDust/);

  const combatSrc = readFile('v2/js/modules/combatEngine.js');
  assert.ok(combatSrc.includes('spawnInkSplatter(z.x, z.z'));
});

test('v625 P3: boss visual scale tiers enlarged (midboss x1.15, act1-3 chapter boss x1.28, act4 imugi kept)', () => {
  const stagesSrc = fs.readFileSync('v2/js/modules/stages.js', 'utf8');
  assert.match(stagesSrc, /scale:\s*1\.04\s*\},\s*bossName:\s*'재 문지기'/);
  assert.match(stagesSrc, /scale:\s*1\.61\s*\},\s*bossName:\s*'붉은 달의 사냥꾼'/);
  assert.match(stagesSrc, /scale:\s*1\.69\s*\},\s*bossName:\s*'무명 검귀'/);
  assert.match(stagesSrc, /scale:\s*1\.76\s*\},\s*bossName:\s*'나락의 주인'/);
  assert.match(stagesSrc, /scale:\s*1\.14\s*\},\s*bossName:\s*'이무기 용왕'/);

  const metaSrc = fs.readFileSync('v2/js/modules/bossMetaHelper.js', 'utf8');
  assert.match(metaSrc, /rt\.clamp\(v\.scale[^,]+,\s*0\.9,\s*1\.95\)/);
});

test('v625 P3: boss hitbox r scales conservatively (+10%) for enlarged bosses and stays unchanged for Imugi', () => {
  assert.equal(computeBossHitboxRadius({ id: 1, bossName: '재 문지기' }, 1.1), 1.21);
  assert.equal(computeBossHitboxRadius({ id: 4, bossName: '붉은 달의 사냥꾼' }, 1.1), 1.21);
  assert.equal(computeBossHitboxRadius({ id: 16, bossName: '이무기 용왕' }, 1.1), 1.1);
  assert.equal(computeBossHitboxRadius({ id: 32, bossName: '2윤회 결전 · 이무기 용왕' }, 1.1), 1.1);
  assert.equal(isImugiBossStage({ id: 16 }), true);
  assert.equal(isImugiBossStage({ id: 4, bossName: '붉은 달의 사냥꾼' }), false);
});

test('v625 P3: ground telegraph interior fill opacities are slimmed ~40% while keeping outer edges', () => {
  const teleSrc = fs.readFileSync('v2/js/modules/bossTelegraph3d.js', 'utf8');
  assert.match(teleSrc, /0\.006 \+ 0\.012 \* uProg/);
  assert.match(teleSrc, /0\.006 \+ 0\.008 \* uProg/);
  assert.match(teleSrc, /0\.006 \+ 0\.010 \* uProg/);
  assert.match(teleSrc, /outerInk \* 0\.62/);
  assert.match(teleSrc, /outerArc \* \(0\.28 \+ 0\.16 \* uUrgent\)/);
  const bfxSrc = fs.readFileSync('v2/js/bossFx.js', 'utf8');
  assert.match(bfxSrc, /body \* \(0\.16 \+ 0\.19 \* chargeMask \+ 0\.085 \* uUrgent\)/);
});

test('v625 P2-polish: blood lifesteal particles use dark crimson tapered streak with NormalBlending', () => {
  const vfxSrc = fs.readFileSync('v2/js/modules/bossCombatVfxP2.js', 'utf8');
  assert.match(vfxSrc, /BLOOD_STREAK_FRAG/);
  assert.match(vfxSrc, /vec3\(0\.62,\s*0\.07,\s*0\.11\)/);
  assert.match(vfxSrc, /vec3\(0\.85,\s*0\.15,\s*0\.15\)/);
  assert.match(vfxSrc, /PlaneGeometry\(0\.18,\s*0\.88\)/);
  assert.doesNotMatch(vfxSrc, /AdditiveBlending/);
});
