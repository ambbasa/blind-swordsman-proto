import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const THREE = await import('three');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v698: 보스 처치 장면에서는 번개를 생성하지 않는다', () => {
  const combat = read('v2/js/modules/combatEngine.js');
  const killBlock = combat.slice(combat.indexOf('rt.codexBoss(rt.S.stage);'), combat.indexOf('} else rt.codexMon(z.type);'));
  assert.doesNotMatch(killBlock, /spawnLightning/);
  assert.ok(combat.includes('startDying(z.obj, z.isBoss)'));
});

test('v698: killSlowMo는 사라지기 전에 execcollapse 끝까지 재생하고 선 자세로 되돌리지 않는다', async () => {
  const { startBossCinematicMotion, stepBossCinematicMotion } = await import('../../v2/js/modules/bossCinematicMotion.js');
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const clip = new THREE.AnimationClip('ExecCollapse', 0.62, [new THREE.NumberKeyframeTrack('.position[y]', [0, 0.62], [0, -1])]);
  const act = mixer.clipAction(clip);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  const G = { species: 'dokkaebi_boss', root, actions: { execcollapse: act }, mixer, cur: 'death', lockT: 0 };
  const playOnly = (_G, name, _fade, from, ts) => {
    const to = _G.actions[name];
    to.reset();
    to.setEffectiveTimeScale(ts || 1);
    to.play();
    if (from) to.time = from;
    _G.cur = name;
    return true;
  };
  assert.equal(startBossCinematicMotion(G, 'killSlowMo', playOnly), true);
  for (let i = 0; i < 30; i++) {
    stepBossCinematicMotion(G, 1 / 30);
    mixer.update(1 / 30);
  }
  assert.ok(act.time >= 0.619, 'execcollapse must reach full collapsed pose before fade: ' + act.time);
  for (let i = 0; i < 20; i++) {
    stepBossCinematicMotion(G, 1 / 30);
    mixer.update(1 / 30);
  }
  assert.ok(root.position.y < -0.05, 'killSlowMo must stay lowered instead of resetting upright: ' + root.position.y);
});

import { resolveHeroHitClip } from '../../v2/js/modules/heroCinematicMotion.js';

test('v698 Part 2: resolveHeroHitClip maps heavy hits by direction and light hits to hit', () => {
  const hero = { x: 0, z: 0 };
  assert.equal(resolveHeroHitClip(false, hero, 0, { x: 0, z: 2 }), 'hit');
  assert.equal(resolveHeroHitClip(true, hero, 0, { x: 0, z: 2 }), 'hitFront');
  assert.equal(resolveHeroHitClip(true, hero, 0, { x: 2, z: 0 }), 'hitLeft');
  assert.equal(resolveHeroHitClip(true, hero, 0, { x: -2, z: 0 }), 'hitRight');
});

test('v698 Part 2: hero hurt paths play directional hit clip, knockback, red flash, hitstop 0.10-0.12s, and shake', () => {
  const cfgSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/gameConfig.js'), 'utf8');
  const m = cfgSrc.match(/hitHitstop:\s*([0-9.]+)/);
  assert.ok(m, 'hitHitstop must exist in gameConfig.js');
  const hitstop = Number(m[1]);
  assert.ok(hitstop >= 0.10 && hitstop <= 0.12, 'hitHitstop must be in 0.10..0.12s, got ' + hitstop);

  const esSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/enemySpecials.js'), 'utf8');
  assert.match(esSrc, /resolveHeroHitClip\(/, 'heroHurt must resolve directional hit clip');
  assert.match(esSrc, /kickChar\(hs,.*hitClip\)/, 'heroHurt must pass hitClip to kickChar');
  assert.match(esSrc, /addShake\(/, 'heroHurt must add shake on normal hit');

  const bprSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossPhaseRites.js'), 'utf8');
  assert.match(bprSrc, /resolveHeroHitClip\(/, 'heroHurtForce must resolve directional hit clip');
  assert.match(bprSrc, /kickChar\(hs,.*hitClip\)/, 'heroHurtForce must pass hitClip to kickChar');
  assert.match(bprSrc, /rt\.S\.hitstop\s*=/, 'heroHurtForce must set hitstop');

  const rlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/runLoop.js'), 'utf8');
  assert.match(rlSrc, /resolveHeroHitClip\(/, 'runLoop contact must resolve directional hit clip');
  assert.match(rlSrc, /kickChar\(hs,.*hitClip\)/, 'runLoop contact must trigger kickChar');

  const mlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/mainLoop.js'), 'utf8');
  assert.match(mlSrc, /hero3d/, 'mainLoop heroHurtFlashT must look up hero3d.glb.bodyMeshes');
});

import { startHeroCinematicMotion, cancelHeroCinematicMotion } from '../../v2/js/modules/heroCinematicMotion.js';

test('v698 Part 3: cancelHeroCinematicMotion interrupts active cine pose immediately on new input', () => {
  const fit = { rotation: { x: 0.1, y: 0.2, z: 0 }, position: { x: 0, y: 0, z: 0 } };
  const G = { fit };
  assert.equal(startHeroCinematicMotion(G, 'parryDeflect'), true);
  assert.equal(G._heroCine.active, true);
  fit.rotation.x = 0.8;
  assert.equal(cancelHeroCinematicMotion(G), true);
  assert.equal(G._heroCine.active, false);
  assert.equal(fit.rotation.x, 0.1, 'pose must reset cleanly when interrupted');
});

test('v698 Part 3: parry adds short camera zoom/punch and glbhero cancels cine on new input', () => {
  const cpcSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/combatParryCleave.js'), 'utf8');
  assert.match(cpcSrc, /camZoomAmt/, 'parry must apply short camera zoom');
  const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  assert.match(glbSrc, /cancelHeroCinematicMotion\(G\)/, 'stopHeroCineClip must cancel active hero cine motion');
});

import { evalBossWindupNorm, evalBossCastTimeScale, bossClipMarks } from '../../v2/js/modules/bossMotionResolver.js';

test('v698 Part 4: boss windup curve is slow-in, aligns exactly to windEnd at telegraph peak, and bursts fast on strike', () => {
  const mk = bossClipMarks('dokkaebi_boss', 'attack');
  assert.equal(evalBossWindupNorm('prep', 0, mk), 0);
  assert.ok(evalBossWindupNorm('prep', 0.5, mk) < mk.windEnd * 0.5, 'windup prep must ease-in slower than linear');
  assert.equal(evalBossWindupNorm('prep', 1.0, mk), mk.windEnd, 'windup peak must align to windEnd at u=1');
  const strikeMid = evalBossWindupNorm('strike', 0.5, mk);
  assert.ok(strikeMid > mk.windEnd + (mk.hit - mk.windEnd) * 0.5, 'strike must burst faster than linear');
  assert.equal(evalBossWindupNorm('strike', 1.0, mk), mk.hit);
  assert.ok(evalBossCastTimeScale(0.1) < evalBossCastTimeScale(0.4), 'cast windup must be slower than peak roar');
  assert.ok(evalBossCastTimeScale(0.9) < evalBossCastTimeScale(0.4), 'cast recovery must decelerate');
});

import { applyHeroHurtRimFlash } from '../../v2/js/modules/heroCinematicMotion.js';

test('v698 검수2: 피격 번쩍임은 body emissive/color를 덮어쓰지 않고 림·아웃라인만 붉게 번쩍인 뒤 원래 머티리얼 값으로 정확히 복원한다', () => {
  const baseRimCol = new THREE.Color(0.78, 0.84, 0.92);
  const baseBodyEmissive = new THREE.Color(0x000000);
  const baseBodyCol = new THREE.Color(0xffffff);
  const bodyMat = {
    color: baseBodyCol.clone(),
    emissive: baseBodyEmissive.clone(),
    emissiveIntensity: 0,
    userData: {
      uRimAmt: { value: 0.11 },
      uRimColor: { value: baseRimCol.clone() },
      baseRimAmt: 0.11,
      baseRimColor: baseRimCol.clone(),
    },
  };
  const outlineMat = {
    color: new THREE.Color(0x050709),
    userData: { baseOutlineColor: new THREE.Color(0x050709) },
  };
  const glb = {
    bodyMeshes: [{ material: bodyMat }],
    outlineMeshes: [{ material: outlineMat }],
  };

  applyHeroHurtRimFlash(glb, 0.13, 0.14);
  assert.equal(bodyMat.emissive.getHex(), 0x000000, 'body emissive must not be overwritten during flash');
  assert.equal(bodyMat.emissiveIntensity, 0, 'body emissiveIntensity must stay 0 during flash');
  assert.equal(bodyMat.color.getHex(), 0xffffff, 'body albedo color must not be overwritten during flash');
  assert.equal(bodyMat.userData.uRimColor.value.getHex(), 0xff2218, 'rim color must flash crimson red');
  assert.ok(bodyMat.userData.uRimAmt.value > 2.0, 'rim amount must boost during peak hit flash');
  assert.equal(outlineMat.color.getHex(), 0xff2218, 'outline mesh color must flash crimson red');

  applyHeroHurtRimFlash(glb, 0.05, 0.14);
  assert.ok(bodyMat.userData.uRimAmt.value > 0.11 && bodyMat.userData.uRimAmt.value < 2.0, 'rim flash must decay smoothly');

  applyHeroHurtRimFlash(glb, 0, 0.14);
  assert.equal(bodyMat.emissive.getHex(), 0x000000);
  assert.equal(bodyMat.emissiveIntensity, 0);
  assert.equal(bodyMat.color.getHex(), 0xffffff);
  assert.equal(bodyMat.userData.uRimAmt.value, 0.11, 'uRimAmt must restore to exact baseRimAmt');
  assert.ok(Math.abs(bodyMat.userData.uRimColor.value.r - baseRimCol.r) < 1e-6);
  assert.ok(Math.abs(bodyMat.userData.uRimColor.value.g - baseRimCol.g) < 1e-6);
  assert.ok(Math.abs(bodyMat.userData.uRimColor.value.b - baseRimCol.b) < 1e-6);
  assert.equal(outlineMat.color.getHex(), 0x050709, 'outline color must restore to exact baseOutlineColor');
});
