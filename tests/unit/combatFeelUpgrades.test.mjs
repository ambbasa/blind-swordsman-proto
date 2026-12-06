import assert from 'node:assert/strict';
import { createCamOccluderFade } from '../../v2/js/modules/camOccluderFade.js';
import { createLocalHitstop } from '../../v2/js/modules/localHitstop.js';
import { isJackpotLootKind, JACKPOT_PILLAR_COLORS } from '../../v2/js/modules/lootPillar3d.js';

function makeMockProp(x, z, h, r) {
  let disposed = 0;
  const origMat = {
    opacity: 1,
    transparent: false,
    depthWrite: true,
    clone() {
      return {
        opacity: this.opacity,
        transparent: this.transparent,
        depthWrite: this.depthWrite,
        dispose() { disposed++; }
      };
    }
  };
  const mesh = { isMesh: true, material: origMat };
  const node = {
    position: { x, y: 0, z },
    userData: { _occluder: { x, z, h, r } },
    traverse(fn) { fn(mesh); }
  };
  return { node, mesh, origMat, getDisposed: () => disposed };
}

/* 1. Camera Occluder Fade + Non-Linear Handoff */
{
  const prop = makeMockProp(0, 5, 4.2, 1.5);
  const rt = {
    S: { playing: true, hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 } },
    CFG: { camLookY: 0.8 },
    reducedMotion: () => false,
    three: {
      camera: {
        position: { x: 0, y: 12, z: 12, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } },
        lookAt() {}
      },
      chunks: { arena: { group: { children: [prop.node] } } }
    }
  };
  const oc = createCamOccluderFade(rt);
  for (let i = 0; i < 20; i++) oc.stepOccluderFade(0.03);
  assert.ok(prop.mesh.material !== prop.origMat, 'shared material must be cloned before fading');
  assert.equal(prop.origMat.opacity, 1, 'original shared material must remain untouched');
  assert.ok(prop.mesh.material.opacity < 0.35, 'occluding tall prop must fade down');
  assert.equal(prop.mesh.material.transparent, true);

  /* Hero moves away from behind the prop -> restores full opacity */
  rt.S.hero.x = 12;
  for (let i = 0; i < 40; i++) oc.stepOccluderFade(0.03);
  assert.equal(prop.mesh.material.opacity, 1, 'cleared prop must restore opacity to 1');
  assert.equal(prop.mesh.material.transparent, false, 'cleared prop must restore transparent flag');

  /* Cleanup disposes cloned material */
  oc.resetOccluderFade();
  assert.equal(prop.getDisposed(), 1, 'resetOccluderFade must dispose cloned materials');

  /* Non-linear camera handoff */
  rt.three.camera.position.set(20, 8, 20);
  oc.beginCamHandoff(0.4);
  assert.ok(rt.S.camHandoff, 'handoff state initialized');
  let applied = false;
  for (let i = 0; i < 25; i++) {
    applied = oc.applyCamHandoff(rt.three.camera, 0, 12, 12, 0, 0.8, 0, 0.02);
  }
  assert.equal(rt.S.camHandoff, null, 'handoff clears cleanly after duration');
  assert.equal(rt.three.camera.position.x, 0);
  assert.equal(rt.three.camera.position.z, 12);
}

/* 2. Jackpot Loot Pillar Filter */
{
  assert.equal(isJackpotLootKind('coin'), false, 'coin must NOT spawn 3D pillar');
  assert.equal(isJackpotLootKind('xp'), false, 'xp orb must NOT spawn 3D pillar');
  for (const k of ['charm', 'magnet', 'bell', 'heal', 'herb', 'dashplus', 'bang']) {
    assert.equal(isJackpotLootKind(k), true, `${k} must spawn 3D pillar`);
    assert.ok(JACKPOT_PILLAR_COLORS[k] > 0);
  }
}

/* 3. Horde-Tuned Local Hitstop */
{
  let reduced = false;
  const rt = { a11yShake: () => reduced, reducedMotion: () => false };
  const hs = createLocalHitstop(rt);
  const mob = { id: 1 };
  hs.applyEntityHitstop(mob, 0.06, 0.06);
  const r1 = hs.tickEntityHitstop(mob, 0.03);
  assert.equal(r1.frozen, true, 'mob frozen during local hitstop');
  assert.ok(Math.abs(r1.jx) + Math.abs(r1.jz) > 0, 'visual pivot jitter active');

  /* Overlapping hit 30ms later must not exceed 0.06s remaining */
  hs.applyEntityHitstop(mob, 0.06, 0.06);
  assert.ok(mob._hitstopT <= 0.061, 'overlapping hitstop uses max, not sum');

  /* Settles cleanly to rest */
  const r2 = hs.tickEntityHitstop(mob, 0.08);
  assert.equal(r2.frozen, false);
  assert.equal(r2.jx, 0);
  assert.equal(r2.jz, 0);
  assert.equal(mob._hitstopT, 0);

  /* Reduced motion / a11yShake disables jitter & halves duration */
  reduced = true;
  const boss = { id: 2 };
  hs.applyEntityHitstop(boss, 0.10, 0.11);
  assert.equal(boss._hitstopT, 0.05);
  const r3 = hs.tickEntityHitstop(boss, 0.02);
  assert.equal(r3.jx, 0);
  assert.equal(r3.jz, 0);
}

console.log('combatFeelUpgrades.test.mjs: ALL PASS');
