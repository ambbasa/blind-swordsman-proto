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
