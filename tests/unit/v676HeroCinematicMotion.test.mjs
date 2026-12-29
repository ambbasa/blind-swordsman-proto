import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HERO_CINE_PROFILES,
  cacheHeroExpressiveBones,
  startHeroCinematicMotion,
  stepHeroCinematicMotion,
  applyHeroCinematicBones
} from '../../v2/js/modules/heroCinematicMotion.js';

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

function makeFakeHeroRig() {
  const spine = makeBone('mixamorigSpine2');
  const head = makeBone('mixamorigHead');
  const armR = makeBone('mixamorigRightArm');
  return {
    spine, head, armR,
    fit: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0.2, z: 0 } },
    root: {
      traverse(fn) { fn(spine); fn(head); fn(armR); }
    }
  };
}

test('v676: hero cinematic motion drives parryDeflect, parryChainFinisher, execThrust, execDraw with Zero-GC cloak/sword sync and clean reset', () => {
  assert.ok(HERO_CINE_PROFILES.parryDeflect);
  assert.ok(HERO_CINE_PROFILES.parryChainFinisher);
  assert.ok(HERO_CINE_PROFILES.execThrust);
  assert.ok(HERO_CINE_PROFILES.execDraw);

  const G = makeFakeHeroRig();
  assert.equal(startHeroCinematicMotion(G, 'execThrust'), true);
  const o1 = stepHeroCinematicMotion(G, 0.05);
  const o2 = stepHeroCinematicMotion(G, 0.05);
  assert.equal(o1, o2, 'Zero-GC output object must be reused');
  assert.equal(o1.active, true);
  assert.ok(o1.cloakBoost > 0.5, 'cloak boost rises during execution thrust');
  assert.ok(o1.swordPulse > 1.3, 'sword glow pulse rises during execution thrust');
  assert.ok(G.fit.rotation.x > 0.05, 'hero leans forward into thrust');
  assert.ok(G.fit.position.z > 0.02, 'hero steps forward into thrust');

  for (let i = 0; i < 12; i++) stepHeroCinematicMotion(G, 0.05);
  assert.equal(G._heroCine.active, false);
  assert.equal(G.fit.rotation.x, 0);
  assert.equal(G.fit.position.y, 0.2, 'baseY restored cleanly');
  assert.equal(G.fit.position.z, 0, 'baseZ restored cleanly');
});

test('v676: cacheHeroExpressiveBones & applyHeroCinematicBones articulate spine/head/armR and engine wiring is complete', () => {
  const G = makeFakeHeroRig();
  const bones = cacheHeroExpressiveBones(G);
  assert.equal(bones.spine, G.spine);
  assert.equal(bones.head, G.head);
  assert.equal(bones.armR, G.armR);
  assert.equal(cacheHeroExpressiveBones(G), bones);

  assert.equal(startHeroCinematicMotion(G, 'parryChainFinisher'), true);
  stepHeroCinematicMotion(G, 0.05);
  stepHeroCinematicMotion(G, 0.05);
  assert.equal(applyHeroCinematicBones(G), true);
  assert.ok(G.spine.rx < -0.02, 'spine braces backward on parry chain');
  assert.ok(Math.abs(G.armR.rx) > 0.05, 'sword arm kicks on parry deflection');

  assert.ok(read('v2/js/glbhero.js').includes('stepHeroCinematicMotion'));
  assert.ok(read('v2/js/glbhero.js').includes('applyHeroCinematicBones'));
  assert.ok(read('v2/js/inkhero3d.js').includes('_heroCineReq'));
  assert.ok(read('v2/js/modules/combatParryCleave.js').includes('parryChainFinisher'));
  assert.ok(read('v2/js/modules/bossEngine.js').includes('parryChainFinisher'));
  assert.ok(read('v2/js/modules/soulslikeCombat.js').includes("_heroCineReq = 'execThrust'"));
  assert.ok(read('v2/js/modules/soulslikeCombat.js').includes("_heroCineReq = 'execDraw'"));
});
