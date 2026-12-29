import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const THREE = await import('three');
const { fadeOutOtherActions } = await import('../../v2/js/modules/soulslikeMotionAuto.js');
const { tickBossGlb } = await import('../../v2/js/glbboss.js');
const { tick, block, comboStep, applySwordTrail } = await import('../../v2/js/inkhero3d.js');
const { triggerHeroGlbBurst } = await import('../../v2/js/glbhero.js');
const { startBossCinematicMotion } = await import('../../v2/js/modules/bossCinematicMotion.js');
const { createCombatParryCleave } = await import('../../v2/js/modules/combatParryCleave.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function clipAction(mixer, name) {
  return mixer.clipAction(new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 0])]));
}

function playOnlyLike(actions, to, fade) {
  fadeOutOtherActions(actions, to, fade);
  to.reset();
  to.enabled = true;
  to.setEffectiveWeight(1);
  to.fadeIn(fade);
  to.play();
}

test('v695: 전환 도중 다시 전환해도 이전 동작이 가중치 1로 되살아나지 않고, 같은 액션은 한 번만 처리한다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const idle = clipAction(mixer, 'idle');
  const walk = clipAction(mixer, 'walk');
  const slash = clipAction(mixer, 'slash');
  const actions = { idle, Idle: idle, walk, slash };
  idle.play();
  mixer.update(0.1);
  playOnlyLike(actions, walk, 0.2);
  mixer.update(0.3);
  playOnlyLike(actions, slash, 0.2);
  mixer.update(0.05);
  const walkBefore = walk.getEffectiveWeight();
  playOnlyLike(actions, idle, 0.2);
  mixer.update(0.05);
  assert.ok(walk.getEffectiveWeight() <= walkBefore + 1e-6, 'walk weight ' + walk.getEffectiveWeight() + ' > ' + walkBefore);
  const live = [idle, walk, slash].filter((a) => a.enabled && a.getEffectiveWeight() > 0.01);
  assert.ok(live.length <= 3);
  assert.ok(walk.getEffectiveWeight() < 0.7, 'walk should keep fading, got ' + walk.getEffectiveWeight());
});

test('v695: 꺼진 동작은 fadeOut 대상에서 빠지고, 재생 중인 동작은 현재 가중치에서 내려간다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const idle = clipAction(mixer, 'idle');
  const walk = clipAction(mixer, 'walk');
  const slash = clipAction(mixer, 'slash');
  idle.play();
  mixer.update(0.1);
  playOnlyLike({ idle, walk, slash }, walk, 0.2);
  mixer.update(0.3);
  assert.equal(idle.enabled, false);
  const idleIp = idle._weightInterpolant;
  fadeOutOtherActions({ idle, Idle: idle, walk, slash }, slash, 0.2);
  assert.equal(idle._weightInterpolant, idleIp);
  assert.equal(idle.enabled, false);
  walk.setEffectiveWeight(0.4);
  fadeOutOtherActions({ idle, walk, slash }, slash, 0.2);
  mixer.update(0);
  assert.ok(Math.abs(walk.getEffectiveWeight() - 0.4) < 0.02, 'fade starts at current weight, got ' + walk.getEffectiveWeight());
});

test('v695: h3d 오타 수정으로 block·comboStep·검 궤적이 hero3d 상태를 읽는다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const G = { actions: { idle: clipAction(mixer, 'idle'), block: clipAction(mixer, 'block'), slash: clipAction(mixer, 'slash'), slash2: clipAction(mixer, 'slash2'), slash3: clipAction(mixer, 'slash3') }, cur: 'idle', mixer, comboIdx: 0, comboTimer: 0, lastComboStep: 1 };
  G.actions.idle.play();
  root.userData.hero3d = { glb: G };
  block(root);
  assert.equal(G.cur, 'block');
  triggerHeroGlbBurst(G, 'slash');
  triggerHeroGlbBurst(G, 'slash');
  assert.equal(G.lastComboStep, 2);
  assert.equal(comboStep(root), 2);
  applySwordTrail(root, 0x123456, 0x111111, 0x222222);
  assert.equal(G.trailCoreHex, 0x111111);
  assert.equal(G.trailHotHex, 0x222222);
  assert.equal(read('v2/js/art.js').includes('userData.h3d'), false);
});

test('v695: 보스 패링 성공은 parryRecoil을 요청하고, 그로기면 요청하지 않는다', () => {
  const noop = () => {};
  const mk = (state) => {
    const boss = { alive: true, isBoss: true, state, x: 0, z: 1, obj: { userData: {} } };
    const rt = {
      S: { elapsed: 1, hero: { x: 0, z: 0 }, evo: {}, hp: 100 },
      CFG: {},
      bossPoise: noop,
      relicOn: () => false,
      addSlow: noop,
      haptic: noop,
      telemetry: { event: noop },
      showJudge: noop,
      triggerSightWave: noop,
      three: null
    };
    const api = createCombatParryCleave({
      rt, upLv: () => 0, codexB: () => ({}), bumpLiveStyle: noop, addShake: noop, addCamPunch: noop, addHitstop: noop, addCharge: noop,
      triggerSafeImpactFrame: noop, triggerHeroBlockPose: noop, triggerGroundCrackHeat: noop,
      hurtZombie: noop, applyElement: noop, makeSlash: noop, spawnArtFx: noop, schoolFreezeMul: () => 1,
      frostNovaAt: noop, manpoBurst: noop, checkEvolutions: noop, blocksBossStatus: noop,
      bossTiming: noop, addGoldEdge: noop, addDirRecoil: noop, findNearestZombie: noop, isRegularMob: () => true, signatureInput: noop,
      tintZombie: noop, spreadElement: noop, shatterZombie: noop, explodeZombie: noop
    });
    api.preciseParry({ kind: 'boss-melee', z: boss, t: 0.3 }, {});
    return boss.obj.userData._cineMotReq;
  };
  assert.equal(mk('stun'), 'parryRecoil');
  assert.equal(mk('groggy'), undefined);
});

test('v695: 음수 동적 FOV는 적용되고 값이 없으면 NaN이 되지 않는다', () => {
  const src = read('v2/js/modules/mainLoop.js');
  const m = src.match(/const dynFov = rt\.S\._dynCamFov;[\s\S]{0,160}?targetFov -= dynFov;/);
  assert.ok(m, 'dynamic fov block');
  const apply = new Function('rt', 'targetFov', m[0] + '; return targetFov;');
  assert.equal(apply({ S: { _dynCamFov: -2.4 } }, 50), 52.4);
  assert.equal(apply({ S: { _dynCamFov: 2 } }, 50), 48);
  assert.equal(apply({ S: {} }, 50), 50);
  assert.equal(apply({ S: { _dynCamFov: undefined } }, 50), 50);
});

test('v695: ±π를 넘어 돈 뒤 멈춘 검객의 yawRate는 0으로 수렴한다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const H = { actions: { idle: clipAction(mixer, 'idle'), walk: clipAction(mixer, 'walk') }, base: 'idle', burst: null, speed: 0, yaw: 2.6, yawTarget: 2.6, first: true, bones: {}, meshes: [], mixer, t: 0 };
  H.actions.idle.play();
  root.userData.hero3d = H;
  const face = (a) => { for (let i = 0; i < 40; i++) tick(root, 'hero', 'idle', 1 / 60, Math.sin(a), Math.cos(a)); };
  face(2.6); face(-2.9); face(-2.4);
  for (let i = 0; i < 90; i++) tick(root, 'hero', 'idle', 1 / 60);
  assert.ok(Math.abs(H.yaw - H.yawTarget) > 6, 'yaw should sit one turn away');
  assert.ok(Math.abs(H.yawRate) < 0.01, 'yawRate ' + H.yawRate);
});

test('v695: 보스 제자리 회전이 끝나면 idle·walk 가중치가 원래대로 돌아간다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const G = { species: 'boss', root, mixer, actions: { idle: clipAction(mixer, 'idle'), walk: clipAction(mixer, 'walk'), attack: clipAction(mixer, 'attack'), hit: clipAction(mixer, 'hit'), stagger: clipAction(mixer, 'stagger') }, cur: 'idle', lockT: 0 };
  G.actions.idle.play();
  const H = { st: 'boss:idle', base: 'idle', burst: null, yaw: 0, actions: {}, bossMotion: { mode: 'base', state: 'idle' } };
  for (let i = 0; i < 10; i++) tickBossGlb(G, H, 1 / 60);
  for (let i = 0; i < 40; i++) { H.yaw += 1.2 / 60; tickBossGlb(G, H, 1 / 60); }
  assert.equal(G._locoAuto.turnInPlace, true);
  assert.ok(G.actions.walk.getEffectiveWeight() > 0.2);
  for (let i = 0; i < 60; i++) tickBossGlb(G, H, 1 / 60);
  assert.equal(G._locoAuto.turnInPlace, false);
  assert.ok(G.actions.idle.getEffectiveWeight() > 0.99, 'idle ' + G.actions.idle.getEffectiveWeight());
  assert.ok(G.actions.walk.getEffectiveWeight() < 0.01, 'walk ' + G.actions.walk.getEffectiveWeight());
});

test('v695: 시네마틱 lockT는 effDur를 따른다', () => {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const G = { species: 'dokkaebi_boss', root, mixer, actions: { idle: clipAction(mixer, 'idle'), stagger: clipAction(mixer, 'stagger'), hit: clipAction(mixer, 'hit'), cast: clipAction(mixer, 'cast') }, cur: 'idle', lockT: 0 };
  assert.equal(startBossCinematicMotion(G, 'phaseAwaken', () => true), true);
  assert.equal(G.lockT, G._cineMot.dur);
  assert.notEqual(G._cineMot.dur, 1.18);
});
