import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cacheBossExpressiveBones,
  triggerBossHitFlinch,
  applyBossBoneExpression,
  startBossCinematicMotion,
  stepBossCinematicMotion
} from '../../v2/js/modules/bossCinematicMotion.js';
import { createBossCinematic } from '../../v2/js/modules/bossCinematic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeBone(name) {
  return {
    isBone: true,
    name,
    rx: 0, ry: 0, rz: 0,
    rotateX(v) { this.rx += v; },
    rotateY(v) { this.ry += v; },
    rotateZ(v) { this.rz += v; },
    reset() { this.rx = 0; this.ry = 0; this.rz = 0; }
  };
}

function makeRigWithBones(species = 'dokkaebi_boss') {
  const spine = makeBone('mixamorigSpine2');
  const neck = makeBone('mixamorigNeck');
  const head = makeBone('mixamorigHead');
  const mkAct = () => ({ paused: false, ts: 1, setEffectiveTimeScale(v) { this.ts = v; } });
  return {
    species,
    cur: 'attack',
    lockT: 0,
    spine, neck, head,
    root: {
      rotation: { x: 0, y: 0, z: 0 },
      position: { x: 0, y: 0, z: 0 },
      traverse(fn) { fn(spine); fn(neck); fn(head); }
    },
    actions: { attack: mkAct(), stagger: mkAct(), hit: mkAct(), cast: mkAct(), slam: mkAct(), death: mkAct(), idle: mkAct() }
  };
}

test('v675: cacheBossExpressiveBones & non-stagger additive hit-flinch rotate spine/head without interrupting attack clip', () => {
  const G = makeRigWithBones('ash_gatekeeper_midboss');
  const bones = cacheBossExpressiveBones(G);
  assert.equal(bones.spine, G.spine);
  assert.equal(bones.head, G.head);
  assert.equal(cacheBossExpressiveBones(G), bones, 'cached object must be reused (Zero-GC)');

  assert.equal(triggerBossHitFlinch(G, 1, 1.0), true);
  assert.equal(applyBossBoneExpression(G, { lookYawDelta: 0 }, 0.04), true);
  assert.equal(G.cur, 'attack', 'additive flinch must not interrupt ongoing attack clip');
  assert.ok(G.spine.rx < -0.02, 'spine tilts backward on hit flinch');
  assert.ok(G.head.rx < -0.02, 'head snaps backward on hit flinch');
  assert.ok(G.head.ry > 0.02, 'head twists away from hit direction');

  // Decays cleanly to zero after flinch duration
  for (let i = 0; i < 12; i++) {
    G.spine.reset(); G.head.reset();
    applyBossBoneExpression(G, { lookYawDelta: 0 }, 0.04);
  }
  assert.equal(G.spine.rx, 0);
  assert.equal(G.head.rx, 0);
});

test('v675: upper-body/head Look-At smoothly tracks player within anatomical clamp and cinematic bone amplification fires on phaseAwaken', () => {
  const G = makeRigWithBones('dokkaebi_boss');
  // Extreme yaw input must clamp within ±0.38 rad split across spine (35%) & head (65%)
  for (let i = 0; i < 20; i++) {
    G.spine.reset(); G.head.reset();
    applyBossBoneExpression(G, { lookYawDelta: 1.5 }, 0.05);
  }
  assert.ok(G.spine.ry > 0.10 && G.spine.ry <= 0.38 * 0.35 + 1e-4, 'spine yaw stays within anatomical clamp');
  assert.ok(G.head.ry > 0.20 && G.head.ry <= 0.38 * 0.65 + 1e-4, 'head yaw stays within anatomical clamp');

  // Cinematic bone amplification on phaseAwaken crouch -> roar
  assert.equal(startBossCinematicMotion(G, 'phaseAwaken', () => true), true);
  for (let i = 0; i < 4; i++) stepBossCinematicMotion(G, 0.05);
  G.spine.reset(); G.head.reset();
  applyBossBoneExpression(G, { lookYawDelta: 0 }, 0.04);
  assert.ok(G.spine.rx > 0.05, 'awaken crouch bends spine forward');

  for (let i = 0; i < 12; i++) stepBossCinematicMotion(G, 0.05);
  G.spine.reset(); G.head.reset();
  applyBossBoneExpression(G, { lookYawDelta: 0 }, 0.04);
  assert.ok(G.head.rx < -0.05, 'awaken roar throws head back');
});

test('v675: dynamic cinematic camera supports execDraw & punish profiles with Zero-GC output buffer and engine wiring', () => {
  const cine = createBossCinematic({
    S: { boss: { x: 0, z: 0 } },
    three: { scene: { userData: {}, getObjectByName() { return null; } }, camera: { position: { x: 0, y: 10, z: 10 } } },
    reducedMotion: () => false,
    a11yShake: () => false
  });
  assert.equal(cine.triggerBossDynamicCam('execDraw'), true);
  const s1 = cine.sampleBossDynamicCam(0.08);
  const s2 = cine.sampleBossDynamicCam(0.08);
  assert.equal(s1, s2, 'sampleBossDynamicCam must reuse Zero-GC output object');
  assert.equal(s1.active, true);
  assert.ok(s1.zoomFov < 0, 'execDraw releases FOV outward after thrust zoom-in');

  assert.equal(cine.triggerBossDynamicCam('punish'), true);
  const sp = cine.sampleBossDynamicCam(0.10);
  assert.equal(sp.active, true);
  assert.ok(sp.zoomFov > 0, 'punish subtly focuses camera onto opening');

  assert.ok(read('v2/js/glbboss.js').includes('applyBossBoneExpression'));
  assert.ok(read('v2/js/glbboss.js').includes('triggerBossHitFlinch'));
  assert.ok(read('v2/js/inkmonsters3d.js').includes('_lookYawDelta'));
  assert.ok(read('v2/js/modules/soulslikeCombat.js').includes("triggerBossDynamicCam('execDraw')"));
  assert.ok(read('v2/js/modules/bossPoiseDuel.js').includes("triggerBossDynamicCam('punish')"));
});
