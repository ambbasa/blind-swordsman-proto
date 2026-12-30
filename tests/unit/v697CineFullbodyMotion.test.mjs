import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const THREE = await import('three');
const { triggerHeroGlbBurst, tickHeroGlb } = await import('../../v2/js/glbhero.js');
const { HERO_CINE_PROFILES } = await import('../../v2/js/modules/heroCinematicMotion.js');
const { resolveSlashSyncProfile } = await import('../../v2/js/modules/slashHitfeel.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function readGlb(rel) {
  const b = fs.readFileSync(path.join(ROOT, rel));
  const jsonLen = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
}

function clipAction(mixer, name, dur = 1.2) {
  return mixer.clipAction(new THREE.AnimationClip(name, dur, [new THREE.NumberKeyframeTrack('.position[x]', [0, dur], [0, 0])]));
}

function heroRig() {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const names = ['idle', 'walk', 'slash', 'slash2', 'slash3', 'block', 'dodge', 'hit', 'execThrust', 'execDraw', 'staminaExhaust', 'drawCharge'];
  const actions = {};
  for (const n of names) actions[n] = clipAction(mixer, n, n === 'drawCharge' ? 4.8 : 1.2);
  actions.idle.play();
  return {
    actions, mixer, cur: 'idle', comboIdx: 0, comboTimer: 0, lastComboStep: 1, lockT: 0,
    fit: root, prevBurst: null, prevDash: false, bodyMeshes: [], allMeshes: [], swordMeshes: []
  };
}

test('v697: 검객 연출 프로필은 패링·반격·회피·인살·차지에 전신 클립을 연결한다', () => {
  const want = {
    parryDeflect: 'block',
    parryChainFinisher: 'block',
    riposteSlash: 'slash',
    justEvade: 'dodge',
    execThrust: 'execThrust',
    execDraw: 'execDraw',
    drawCharge: 'drawCharge'
  };
  for (const [name, clip] of Object.entries(want)) {
    assert.equal(HERO_CINE_PROFILES[name].clip, clip, name);
  }
  assert.equal(HERO_CINE_PROFILES.landBrake.clip, undefined);
  assert.equal(HERO_CINE_PROFILES.staminaExhaust, undefined);
  const glb = readGlb('v2/assets/models/hero.glb');
  const clips = glb.animations.map((a) => a.name);
  for (const clip of ['execThrust', 'execDraw', 'staminaExhaust', 'drawCharge', 'block', 'dodge', 'slash']) {
    assert.ok(clips.includes(clip), clip);
  }
});

test('v697: 연출 클립이 재생되고 새 베기 입력이 연출을 끊는다', () => {
  const G = heroRig();
  tickHeroGlb(G, { heroCineReq: 'execThrust', burst: null, base: 'idle' }, 0.016);
  assert.equal(G.cur, 'execThrust');
  assert.equal(G._heroCineClip, 'execThrust');
  tickHeroGlb(G, { burst: 'slash', base: 'idle' }, 0.016);
  assert.equal(G._heroCineClip, null);
  assert.ok(G.cur === 'slash' || G.cur === 'slash2' || G.cur === 'slash3', G.cur);
});

test('v697: 3연타 세 번째 베기는 slash3이고 lastComboStep이 3이 된다', () => {
  assert.equal(resolveSlashSyncProfile('hline', 3, 4).clipKey, 'slash3');
  assert.equal(resolveSlashSyncProfile('vline', 3, 4).clipKey, 'slash3');
  assert.equal(resolveSlashSyncProfile('hline', 1, 4).clipKey, 'slash');
  assert.equal(resolveSlashSyncProfile('hline', 2, 4).clipKey, 'slash2');
  const G = heroRig();
  triggerHeroGlbBurst(G, 'slash', 'hline', resolveSlashSyncProfile('hline', 3, 4));
  assert.equal(G.cur, 'slash3');
  assert.equal(G.lastComboStep, 3);
  const G2 = heroRig();
  triggerHeroGlbBurst(G2, 'slash');
  G2.comboTimer = 1;
  triggerHeroGlbBurst(G2, 'slash');
  G2.comboTimer = 1;
  triggerHeroGlbBurst(G2, 'slash');
  assert.equal(G2.cur, 'slash3');
  assert.equal(G2.lastComboStep, 3);
  const dmg = read('v2/js/modules/combatEngine.js');
  assert.match(dmg, /if \(isCombo3\) pDmg \*= 1\.15;/);
});

function legChannels(glb, clipName) {
  const anim = glb.animations.find((a) => a.name === clipName);
  assert.ok(anim, clipName);
  const legs = new Set();
  for (const ch of anim.channels) {
    const name = glb.nodes[ch.target.node].name || '';
    if (/Hips|UpLeg|LeftLeg|RightLeg|Foot/.test(name)) legs.add(name + ':' + ch.target.path);
  }
  return legs.size;
}

test('v697: 4대 액트 보스 PhaseRoar와 ExecCollapse는 골반과 다리 채널을 가진다', () => {
  for (const boss of ['dokkaebi_boss', 'gumiho_boss', 'imugi_king_boss', 'jeoseung_boss']) {
    const glb = readGlb('v2/assets/models/monsters/' + boss + '.glb');
    assert.ok(legChannels(glb, 'PhaseRoar') >= 4, boss + ' roar');
    assert.ok(legChannels(glb, 'ExecCollapse') >= 4, boss + ' collapse');
  }
});

test('v697: 인살·처치 HUD는 완전히 숨기고 국면 전환에서는 흐리지 않는다', () => {
  const css = read('v2/css/ui-v4.css');
  const src = read('v2/js/modules/bossCinematic.js');
  assert.match(css, /#hud\.cine-hud-hidden \{ opacity: 0; visibility: hidden; \}/);
  assert.doesNotMatch(css, /cine-hud-dim/);
  assert.match(src, /nextVal === 'kill'/);
  assert.match(src, /hideHud/);
  assert.doesNotMatch(src, /hideHud = .*phase/);
});

test('v697: 인살 피해 숫자는 몸 옆 낮은 위치에 둔다', () => {
  const src = read('v2/js/modules/soulslikeCombat.js');
  assert.match(src, /spawnDamageNumber\(z\.x \+ \(cine\.px \|\| 0\) \* 3\.4/);
  assert.match(src, /nums\[nums\.length - 1\]\.y = 1\.15;/);
});

test('v697: flash false의 중심 광원 억제는 보스 처치에만 적용한다', () => {
  const vfx = read('v2/js/modules/simanVfx3d.js');
  assert.match(vfx, /if \(opts\.flash !== false \|\| !opts\.bossKill\)/);
  const combat = read('v2/js/modules/combatEngine.js');
  assert.match(combat, /flash: false, bossKill: true/);
});

test('v697: 처치 뒤 dying tick이 killSlowMo를 받아 execcollapse를 재생한다', async () => {
  const { tickDeath } = await import('../../v2/js/inkmonsters3d.js');
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const n of ['idle', 'death', 'execcollapse', 'stagger']) actions[n] = clipAction(mixer, n);
  actions.death.play();
  const G = { actions, mixer, cur: 'death', species: 'dokkaebi_boss', root, fit: root };
  const group = new THREE.Object3D();
  group.userData.m3d = { glb: G };
  group.userData._cineMotReq = 'killSlowMo';
  tickDeath(group, 1 / 30);
  assert.equal(G.cur, 'execcollapse');
  assert.equal(G._cineMot.name, 'killSlowMo');
  assert.equal(group.userData._cineMotReq, null);
});
