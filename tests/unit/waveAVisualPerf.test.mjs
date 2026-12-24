import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCombatJuice } from '../../v2/js/modules/combatJuice.js';
import { createSkyRays } from '../../v2/js/modules/skyRays3d.js';

/* 1. Zero-GC combatJuice: addDirRecoil reuses single buffer, playAudio avoids slice */
const calls = [];
const mockRt = {
  S: {},
  audio: { slash: (a, b) => calls.push([a, b]) },
  a11yShake: () => false,
  reducedMotion: () => false
};
const juice = createCombatJuice(mockRt);
juice.addDirRecoil(3, 4, 0.2, 0.12);
const firstBuf = mockRt.S.recoil;
assert.ok(firstBuf && Math.abs(firstBuf.x - 0.6) < 1e-6 && Math.abs(firstBuf.z - 0.8) < 1e-6);
juice.addDirRecoil(0, 1, 0.15, 0.10);
assert.strictEqual(mockRt.S.recoil, firstBuf, 'addDirRecoil must reuse _recoilBuf without heap allocation');
assert.equal(firstBuf.x, 0);
assert.equal(firstBuf.z, 1);

juice.playAudio('slash', 0.8, 5);
assert.deepEqual(calls, [[0.8, 5]]);
const juiceSrc = fs.readFileSync('v2/js/modules/combatJuice.js', 'utf8');
assert.ok(!juiceSrc.includes('Array.prototype.slice'), 'createPlayAudio must not allocate via Array.prototype.slice');

/* 2. 1-Draw-Call SkyRays3D: adaptive throttle, reduced-motion, act theme, clean dispose */
let disposedGeo = false, disposedMat = false, addedToScene = false, removedFromParent = false;
const mockTHREE = {
  CylinderGeometry: class {
    constructor() { this.attrs = {}; }
    setAttribute(k, v) { this.attrs[k] = v; }
    dispose() { disposedGeo = true; }
  },
  InstancedBufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } },
  Color: class { constructor(h) { this.hex = h; } setHex(h) { this.hex = h; } },
  ShaderMaterial: class {
    constructor(o) { this.uniforms = o.uniforms; }
    dispose() { disposedMat = true; }
  },
  InstancedMesh: class {
    constructor(g, m, c) {
      this.geometry = g; this.material = m; this.count = c;
      this.visible = true; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.instanceMatrix = { needsUpdate: false };
      this.matrices = [];
    }
    setMatrixAt(i, m) { this.matrices[i] = m; }
  },
  Object3D: class {
    constructor() {
      this.position = { set() {} };
      this.quaternion = { copy() {} };
      this.scale = { set() {} };
      this.matrix = {};
    }
    updateMatrix() {}
  },
  Vector3: class {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    normalize() { return this; }
  },
  Quaternion: class { setFromUnitVectors() { return this; } },
  DoubleSide: 2,
  AdditiveBlending: 2
};
const mockScene = {
  add(obj) { addedToScene = true; obj.parent = this; },
  remove() { removedFromParent = true; }
};
const rays = createSkyRays(mockTHREE, mockScene, { skyGlowHex: 0xffe4aa, moonDir: [-18, 28, 10] });
assert.ok(addedToScene, 'SkyRays InstancedMesh must be added to scene');
assert.equal(rays.mesh.count, 8, 'SkyRays must batch 8 shafts into 1 InstancedMesh draw call');

rays.update(0.016, 4, -3, 0, false, false);
assert.equal(rays.mesh.visible, true);
assert.equal(rays.mesh.position.x, 4);
const tAfterMove = rays.mat.uniforms.uTime.value;
assert.ok(tAfterMove > 0, 'uTime must advance when active');

/* Reduced motion freezes shimmer time */
rays.update(0.016, 4, -3, 0, true, false);
assert.equal(rays.mat.uniforms.uTime.value, tAfterMove, 'reducedMotion must freeze ray shimmer');

/* Adaptive throttle qlLevel >= 2 disables draw call completely */
rays.update(0.016, 4, -3, 2, false, false);
assert.equal(rays.mesh.visible, false, 'qlLevel >= 2 must hide sky rays (0 draw calls)');

/* Act theme re-tint */
rays.setActTheme({ skyGlowHex: 0xff7a5c });
assert.equal(rays.mat.uniforms.uColor.value.hex, 0xff7a5c);

/* Clean GPU dispose */
rays.dispose();
assert.ok(disposedGeo && disposedMat && removedFromParent, 'SkyRays dispose must release geometry, material, and scene link');

/* 3. Weapons3D PMREM studio envMap & zero-GC lightning chain contracts */
const wepSrc = fs.readFileSync('v2/js/weapons3d.js', 'utf8');
assert.ok(wepSrc.includes('getCachedMetalStudioEnv'), 'weapons3d.js must bind shared PMREM studio envMap');
assert.ok(wepSrc.includes('styledMat.envMapIntensity = 0.92'), 'weapons3d.js must set explicit envMapIntensity');

const combSrc = fs.readFileSync('v2/js/modules/combatEngine.js', 'utf8');
assert.ok(combSrc.includes('_boltBuf'), 'combatEngine.js must use zero-GC _boltBuf for lightning chain');

const metalSrc = fs.readFileSync('v2/js/modules/metalStudioEnv.js', 'utf8');
assert.ok(metalSrc.includes('export function clearMetalStudioEnv'), 'metalStudioEnv.js must export clearMetalStudioEnv');

console.log('[waveAVisualPerf.test] ALL PASSED');
