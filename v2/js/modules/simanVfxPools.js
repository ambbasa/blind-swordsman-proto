/**
 * v2/js/modules/simanVfxPools.js
 * Pre-allocated zero-GC geometry, material, and pool builders for SimanVfx3D.
 */
import * as THREE from 'three';
import { createSoftGlowSprite } from './softGlow.js?v=v644';
import { createInkSplatterPool } from './groundDecalPools.js?v=v644';
import {
  SWIRL_VERT, SWIRL_FRAG,
  BOLT_RIBBON_VERT, BOLT_RIBBON_FRAG,
  EMBER_VERT, EMBER_FRAG,
  STRIKE_HALO_FRAG,
  BILLOW_VERT, BILLOW_FRAG,
  SLASH_RIBBON_VERT, SLASH_RIBBON_FRAG, SLASH_INK_VERT, SLASH_INK_FRAG,
  SMOKE_PLUME_VERT, SMOKE_PLUME_FRAG,
  GROUND_MARK_VERT, GROUND_MARK_FRAG,
  SHOCK_RING_FRAG,
  WARD_DOME_VERT, WARD_DOME_FRAG,
  GROUND_ZONE_FRAG,
  ELITE_RING_FRAG,
  ELITE_LANE_FRAG,
  BATTLE_SCAR_VERT, BATTLE_SCAR_FRAG, BATTLE_SCAR_GLOW_FRAG,
  BOSS_AFTERIMAGE_VERT, BOSS_AFTERIMAGE_FRAG,
} from './simanVfxShaders.js?v=v644';

const _texCache = {};
let _fallbackTex = null;
function getFallbackTex() {
  if (_fallbackTex) return _fallbackTex;
  _fallbackTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  _fallbackTex.needsUpdate = true;
  return _fallbackTex;
}
function loadVfxTex(name, opts = {}) {
  const key = name + (opts.noColorSpace ? ':lin' : ':srgb');
  if (_texCache[key]) return _texCache[key];
  if (typeof Image === 'undefined') return getFallbackTex();
  const tex = new THREE.TextureLoader().load('assets/textures/vfx/' + name + '?v=v644');
  tex.colorSpace = opts.noColorSpace ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = !!opts.mipmaps;
  if (!opts.mipmaps) tex.minFilter = THREE.LinearFilter;
  _texCache[key] = tex;
  return tex;
}

export const SMOKE_TINTS = {
  dust:   0x6b645c,
  snow:   0xb8c4cc,
  soot:   0x1c1c20,
  poison: 0x223828,
  frost:  0x7aa4b8,
  ember:  0x3b2c26,
};

export const GROUND_MARK_MODES = {
  crater: 0,
  scorch: 0,
  frost:  1,
  slash:  2,
  stain:  3,
};

export const SLASH_SEGMENTS = 18;
export const SLASH_VERTS = (SLASH_SEGMENTS + 1) * 2;
export const SLASH_INDICES = SLASH_SEGMENTS * 6;

function subdivideBolt(a, b, depth, jag, out) {
  if (depth <= 0) {
    out.push(a, b);
    return;
  }
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  const t = 0.32 + Math.random() * 0.36;
  const mx = a[0] + dx * t;
  const my = a[1] + dy * t;
  const mz = a[2] + dz * t;
  let px = -dz, py = 0, pz = dx;
  const pl = Math.sqrt(px * px + pz * pz);
  if (pl < 0.001) { px = 1; pz = 0; } else { px /= pl; pz /= pl; }
  const amp = len * jag * (0.45 + Math.random() * 0.72) * (Math.random() < 0.5 ? -1 : 1);
  const up = len * jag * 0.42 * (Math.random() - 0.5);
  const m = [mx + px * amp, Math.max(0.05, my + up), mz + pz * amp];
  subdivideBolt(a, m, depth - 1, jag * 0.58, out);
  subdivideBolt(m, b, depth - 1, jag * 0.58, out);
}

export function generateLightningTree(from, to, opts) {
  const a = [from.x, from.y != null ? from.y : 1.0, from.z];
  const b = [to.x, to.y != null ? to.y : 0.16, to.z];
  const trunkPairs = [];
  const forkPairs = [];
  const twigPairs = [];
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  const baseLevels = opts.levels != null ? opts.levels : (len > 4 ? 5 : 4);
  subdivideBolt(a, b, baseLevels, opts.jag || 0.24, trunkPairs);

  const forkCount = opts.branches != null ? opts.branches : Math.min(6, Math.max(2, Math.floor(1.4 + len * 0.75)));
  const segCnt = Math.floor(trunkPairs.length / 2);
  for (let i = 0; i < forkCount && segCnt > 2; i++) {
    const idx = Math.min(segCnt - 1, Math.floor((0.12 + 0.72 * Math.random()) * segCnt));
    const p = trunkPairs[idx * 2];
    const spread = 0.35 + Math.random() * 0.55;
    const fl = len * (0.18 + Math.random() * 0.30);
    const yaw = Math.atan2(dz, dx) + (Math.random() < 0.5 ? -spread : spread);
    const fEnd = [
      p[0] + Math.cos(yaw) * fl,
      Math.max(0.06, p[1] + (dy / len) * fl * 0.55 + (Math.random() - 0.5) * 0.8),
      p[2] + Math.sin(yaw) * fl,
    ];
    const startIdx = forkPairs.length;
    subdivideBolt(p, fEnd, 3, 0.28, forkPairs);
    if (forkPairs.length - startIdx >= 4 && Math.random() < 0.75) {
      const tp = forkPairs[startIdx + 2];
      const tyaw = yaw + (Math.random() < 0.5 ? -0.8 : 0.8);
      const tl = fl * 0.45;
      subdivideBolt(tp, [tp[0] + Math.cos(tyaw) * tl, Math.max(0.05, tp[1] - 0.25), tp[2] + Math.sin(tyaw) * tl], 2, 0.32, twigPairs);
    }
  }

  if (b[1] <= 0.85) {
    const crawlN = opts.crawlCount != null ? opts.crawlCount : 3;
    for (let c = 0; c < crawlN; c++) {
      const ang = (c / crawlN) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
      const cl = 0.9 + Math.random() * 1.4;
      const end = [b[0] + Math.cos(ang) * cl, 0.08, b[2] + Math.sin(ang) * cl];
      subdivideBolt([b[0], 0.08, b[2]], end, 2, 0.26, twigPairs);
    }
  }
  return { trunkPairs, forkPairs, twigPairs };
}

function buildQuadIndices(maxQuads) {
  const idx = new Uint32Array(maxQuads * 6);
  for (let i = 0; i < maxQuads; i++) {
    const v = i * 4, o = i * 6;
    idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
    idx[o + 3] = v + 1; idx[o + 4] = v + 3; idx[o + 5] = v + 2;
  }
  return idx;
}

function buildSlashIndices() {
  const idx = new Uint16Array(SLASH_INDICES);
  for (let i = 0; i < SLASH_SEGMENTS; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    const o = i * 6;
    idx[o] = a; idx[o + 1] = b; idx[o + 2] = c;
    idx[o + 3] = b; idx[o + 4] = d; idx[o + 5] = c;
  }
  return idx;
}

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ported from lightning-energy-skill-vfx/assets/storm-energy.mjs (fracturedRock).
 * Cuts a cube by 16 half-space planes for flat sharp basalt fractures, falling back
 * to DodecahedronGeometry under minimal headless Three mocks.
 */
export function buildFracturedRockGeo(T, seed = 91) {
  const V3 = T && T.Vector3;
  const proto = V3 && V3.prototype;
  if (!proto || !proto.crossVectors || !proto.dot || !proto.subVectors || !proto.lerp) {
    return new T.DodecahedronGeometry(0.11, 0);
  }
  const r2 = mulberry32(seed);
  const UP = new V3(0, 1, 0), X = new V3(1, 0, 0), _a = new V3(), _b = new V3();
  let faces = [];
  const C = [-1, 1];
  for (let ax = 0; ax < 3; ax++) {
    for (let si = 0; si < 2; si++) {
      const n = new V3(); n.setComponent(ax, C[si]);
      const u = new V3(), w = new V3();
      u.setComponent((ax + 1) % 3, 1); w.crossVectors(n, u);
      const verts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
        n.clone().add(u.clone().multiplyScalar(a)).add(w.clone().multiplyScalar(b))
      );
      faces.push({ n, v: verts });
    }
  }
  const cuts = 16;
  for (let k = 0; k < cuts; k++) {
    const n = new V3(r2() * 2 - 1, (r2() * 2 - 1) * 0.8, r2() * 2 - 1).normalize();
    const d = 0.5 + r2() * 0.4;
    const out = [], cap = [];
    for (let fi = 0; fi < faces.length; fi++) {
      const F = faces[fi], res = [];
      for (let i = 0; i < F.v.length; i++) {
        const a = F.v[i], b = F.v[(i + 1) % F.v.length];
        const da = a.dot(n) - d, db = b.dot(n) - d;
        if (da <= 0) res.push(a);
        if ((da <= 0) !== (db <= 0)) {
          const p = a.clone().lerp(b, da / (da - db));
          res.push(p); cap.push(p);
        }
      }
      if (res.length >= 3) out.push({ n: F.n, v: res });
    }
    if (cap.length >= 3) {
      const c = new V3();
      for (let ci = 0; ci < cap.length; ci++) c.add(cap[ci]);
      c.divideScalar(cap.length);
      const u = new V3().crossVectors(n, Math.abs(n.y) < 0.9 ? UP : X).normalize();
      const w = new V3().crossVectors(n, u);
      const pts = [];
      for (let ci = 0; ci < cap.length; ci++) {
        if (!pts.some((q) => q.distanceToSquared(cap[ci]) < 1e-8)) pts.push(cap[ci]);
      }
      pts.sort((p, q) => Math.atan2(_a.subVectors(p, c).dot(w), _a.dot(u)) - Math.atan2(_b.subVectors(q, c).dot(w), _b.dot(u)));
      if (pts.length >= 3) out.push({ n, v: pts });
    }
    faces = out;
  }
  const pos = [], nrm = [];
  const SC = 0.125;
  for (let fi = 0; fi < faces.length; fi++) {
    const F = faces[fi];
    for (let i = 1; i < F.v.length - 1; i++) {
      const tri = [F.v[0], F.v[i], F.v[i + 1]];
      for (let ti = 0; ti < 3; ti++) {
        const p = tri[ti];
        pos.push(p.x * SC, p.y * 0.72 * SC, p.z * SC);
        nrm.push(F.n.x, F.n.y / 0.72, F.n.z);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  const nv = new T.Float32BufferAttribute(nrm, 3);
  for (let i = 0; i < nv.count; i++) {
    _a.fromBufferAttribute(nv, i).normalize();
    nv.setXYZ(i, _a.x, _a.y, _a.z);
  }
  g.setAttribute('normal', nv);
  return g;
}

export function initVfxPools(self) {
  const g = self.group;

  /* 1) Volumetric hierarchical lightning ribbon strips */
  self._maxBoltSegs = 2600;
  self._bSegPos = new Float32Array(self._maxBoltSegs * 4 * 3);
  self._bSegOther = new Float32Array(self._maxBoltSegs * 4 * 3);
  self._bSegSide = new Float32Array(self._maxBoltSegs * 4);
  self._bSegHalfW = new Float32Array(self._maxBoltSegs * 4);
  self._bSegCore = new Float32Array(self._maxBoltSegs * 4 * 3);
  self._bSegGlow = new Float32Array(self._maxBoltSegs * 4 * 3);
  self._bSegBright = new Float32Array(self._maxBoltSegs * 4);
  self._bSegArrive = new Float32Array(self._maxBoltSegs * 4);
  self._bSegMeta = new Float32Array(self._maxBoltSegs * 4 * 2);
  for (let i = 0; i < self._maxBoltSegs; i++) {
    const b = i * 4;
    self._bSegSide[b] = -1; self._bSegSide[b + 1] = 1;
    self._bSegSide[b + 2] = -1; self._bSegSide[b + 3] = 1;
  }
  self._coreGeo = new THREE.BufferGeometry();
  self._coreGeo.setAttribute('position', new THREE.BufferAttribute(self._bSegPos, 3));
  self._coreGeo.setAttribute('aOther', new THREE.BufferAttribute(self._bSegOther, 3));
  self._coreGeo.setAttribute('aSide', new THREE.BufferAttribute(self._bSegSide, 1));
  self._coreGeo.setAttribute('aHalfW', new THREE.BufferAttribute(self._bSegHalfW, 1));
  self._coreGeo.setAttribute('aCoreCol', new THREE.BufferAttribute(self._bSegCore, 3));
  self._coreGeo.setAttribute('aGlowCol', new THREE.BufferAttribute(self._bSegGlow, 3));
  self._coreGeo.setAttribute('aBright', new THREE.BufferAttribute(self._bSegBright, 1));
  self._coreGeo.setAttribute('aArrive', new THREE.BufferAttribute(self._bSegArrive, 1));
  self._coreGeo.setAttribute('aBoltMeta', new THREE.BufferAttribute(self._bSegMeta, 2));
  self._coreGeo.setIndex(new THREE.BufferAttribute(buildQuadIndices(self._maxBoltSegs), 1));
  self._coreGeo.setDrawRange(0, 0);
  self._coreMat = new THREE.ShaderMaterial({
    vertexShader: BOLT_RIBBON_VERT, fragmentShader: BOLT_RIBBON_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  self._coreMesh = new THREE.Mesh(self._coreGeo, self._coreMat);
  self._coreMesh.frustumCulled = false;
  self._coreMesh.renderOrder = 10;
  g.add(self._coreMesh);
  self._bolts = [];

  /* 2) Strike & clash flash halo pool */
  self._haloGeo = new THREE.PlaneGeometry(1, 1);
  self._haloGeo.rotateX(-Math.PI / 2);
  self._halos = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SWIRL_VERT, fragmentShader: STRIKE_HALO_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 1 },
        uColor: { value: new THREE.Color(0x589cff) },
        uCore: { value: new THREE.Color(0xf4faff) },
      },
    });
    const mesh = new THREE.Mesh(self._haloGeo, mat);
    mesh.visible = false; mesh.renderOrder = 8; mesh.frustumCulled = false;
    g.add(mesh);
    self._halos.push({ active: false, mesh, mat, age: 0, dur: 0.25, r0: 0.5, r1: 2.6 });
  }

  /* 3) Velocity-stretched incandescent ember sparks */
  self._maxSparks = 280;
  self._sparks = [];
  for (let i = 0; i < self._maxSparks; i++) {
    self._sparks.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.5, w: 0.055, r: 1, g: 0.72, b: 0.28 });
  }
  self._sparkPos = new Float32Array(self._maxSparks * 4 * 3);
  self._sparkOther = new Float32Array(self._maxSparks * 4 * 3);
  self._sparkSide = new Float32Array(self._maxSparks * 4);
  self._sparkHalfW = new Float32Array(self._maxSparks * 4);
  self._sparkEnd = new Float32Array(self._maxSparks * 4);
  self._sparkCol = new Float32Array(self._maxSparks * 4 * 3);
  self._sparkBright = new Float32Array(self._maxSparks * 4);
  for (let i = 0; i < self._maxSparks; i++) {
    const b = i * 4;
    self._sparkSide[b] = -1; self._sparkSide[b + 1] = 1;
    self._sparkSide[b + 2] = -1; self._sparkSide[b + 3] = 1;
    self._sparkEnd[b] = 0; self._sparkEnd[b + 1] = 0;
    self._sparkEnd[b + 2] = 1; self._sparkEnd[b + 3] = 1;
  }
  self._sparkGeo = new THREE.BufferGeometry();
  self._sparkGeo.setAttribute('position', new THREE.BufferAttribute(self._sparkPos, 3));
  self._sparkGeo.setAttribute('aOther', new THREE.BufferAttribute(self._sparkOther, 3));
  self._sparkGeo.setAttribute('aSide', new THREE.BufferAttribute(self._sparkSide, 1));
  self._sparkGeo.setAttribute('aHalfW', new THREE.BufferAttribute(self._sparkHalfW, 1));
  self._sparkGeo.setAttribute('aEnd', new THREE.BufferAttribute(self._sparkEnd, 1));
  self._sparkGeo.setAttribute('aColor', new THREE.BufferAttribute(self._sparkCol, 3));
  self._sparkGeo.setAttribute('aBright', new THREE.BufferAttribute(self._sparkBright, 1));
  self._sparkGeo.setIndex(new THREE.BufferAttribute(buildQuadIndices(self._maxSparks), 1));
  self._sparkGeo.setDrawRange(0, 0);
  self._sparkMat = new THREE.ShaderMaterial({
    vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  self._sparkMesh = new THREE.Mesh(self._sparkGeo, self._sparkMat);
  self._sparkMesh.frustumCulled = false; self._sparkMesh.renderOrder = 9;
  g.add(self._sparkMesh);

  /* 4) Dry-brush dark ink/soot billows */
  self._maxBillows = 48;
  self._billows = [];
  for (let i = 0; i < self._maxBillows; i++) {
    self._billows.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.45, s0: 0.7, s1: 1.8, rot: 0, vrot: 0 });
  }
  self._billowBase = new THREE.PlaneGeometry(1, 1);
  self._billowGeo = new THREE.InstancedBufferGeometry();
  self._billowGeo.index = self._billowBase.index;
  self._billowGeo.attributes.position = self._billowBase.attributes.position;
  self._billowGeo.attributes.uv = self._billowBase.attributes.uv;
  self._bPos = new Float32Array(self._maxBillows * 3);
  self._bScale = new Float32Array(self._maxBillows);
  self._bAlpha = new Float32Array(self._maxBillows);
  self._bRot = new Float32Array(self._maxBillows);
  self._billowGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(self._bPos, 3));
  self._billowGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(self._bScale, 1));
  self._billowGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(self._bAlpha, 1));
  self._billowGeo.setAttribute('aRot', new THREE.InstancedBufferAttribute(self._bRot, 1));
  self._billowMat = new THREE.ShaderMaterial({
    vertexShader: BILLOW_VERT, fragmentShader: BILLOW_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
  });
  self._billowMesh = new THREE.Mesh(self._billowGeo, self._billowMat);
  self._billowMesh.frustumCulled = false; self._billowMesh.renderOrder = 5;
  g.add(self._billowMesh);

  /* 5) 3D swirl pool */
  self._swirlGeo = new THREE.PlaneGeometry(1, 1);
  self._swirlGeo.rotateX(-Math.PI / 2);
  self._swirls = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SWIRL_VERT, fragmentShader: SWIRL_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
      uniforms: {
        uProgress: { value: 1 }, uSeed: { value: i * 3.7 },
        uInkCol: { value: new THREE.Color(0x090b0f) },
        uAccentCol: { value: new THREE.Color(0xe64830) },
      },
    });
    const mesh = new THREE.Mesh(self._swirlGeo, mat);
    mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false;
    g.add(mesh);
    self._swirls.push({ active: false, mesh, mat, age: 0, dur: 0.42, r0: 2.0, r1: 4.2 });
  }

  initSlashRibbonPool(self, g);
  self._inkSplatters = createInkSplatterPool(g);

  /* 7) 3D Instanced PBR Ballistic Debris pool */
  self._maxDebris = 96;
  self._debris = [];
  for (let i = 0; i < self._maxDebris; i++) {
    self._debris.push({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0,
      sx: 1, sy: 1, sz: 1, age: 0, life: 1.0,
    });
  }
  self._debrisGeo = buildFracturedRockGeo(THREE, 91);
  self._debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.86, metalness: 0.12, flatShading: true,
  });
  self._debrisMesh = new THREE.InstancedMesh(self._debrisGeo, self._debrisMat, self._maxDebris);
  self._debrisMesh.count = 0;
  self._debrisMesh.frustumCulled = false;
  self._debrisMesh.castShadow = true;
  self._debrisMesh.receiveShadow = true;
  self._debrisMesh.renderOrder = 3;
  if (self._debrisMesh.setColorAt) {
    self._tmpCol.setHex(0x4a4540);
    for (let i = 0; i < self._maxDebris; i++) self._debrisMesh.setColorAt(i, self._tmpCol);
    if (self._debrisMesh.instanceColor) self._debrisMesh.instanceColor.needsUpdate = true;
  }
  g.add(self._debrisMesh);

  /* 8) Volumetric Grounded Dust / Smoke Plumes */
  self._maxPlumes = 48;
  self._plumes = [];
  for (let i = 0; i < self._maxPlumes; i++) {
    self._plumes.push({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      age: 0, life: 0.9, s0: 0.6, s1: 2.2, rot: 0, vrot: 0, opacity: 0.58,
    });
  }
  self._plumeBase = new THREE.PlaneGeometry(1, 1);
  self._plumeGeo = new THREE.InstancedBufferGeometry();
  self._plumeGeo.index = self._plumeBase.index;
  self._plumeGeo.attributes.position = self._plumeBase.attributes.position;
  self._plumeGeo.attributes.uv = self._plumeBase.attributes.uv;
  self._pPos = new Float32Array(self._maxPlumes * 3);
  self._pScale = new Float32Array(self._maxPlumes);
  self._pAlpha = new Float32Array(self._maxPlumes);
  self._pRot = new Float32Array(self._maxPlumes);
  self._pTint = new Float32Array(self._maxPlumes * 3);
  self._plumeGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(self._pPos, 3));
  self._plumeGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(self._pScale, 1));
  self._plumeGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(self._pAlpha, 1));
  self._plumeGeo.setAttribute('aRot', new THREE.InstancedBufferAttribute(self._pRot, 1));
  self._plumeGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(self._pTint, 3));
  self._plumeMat = new THREE.ShaderMaterial({
    vertexShader: SMOKE_PLUME_VERT, fragmentShader: SMOKE_PLUME_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
    uniforms: { uSmokeTex: { value: loadVfxTex('smoke_plume_soft.png') } },
  });
  self._plumeMesh = new THREE.Mesh(self._plumeGeo, self._plumeMat);
  self._plumeMesh.frustumCulled = false; self._plumeMesh.renderOrder = 5;
  g.add(self._plumeMesh);

  /* 9) Terrain-Hugging PBR Ground Marks */
  self._markGeo = new THREE.PlaneGeometry(1, 1);
  self._markGeo.rotateX(-Math.PI / 2);
  self._marks = [];
  self._markCursor = 0;
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_MARK_VERT, fragmentShader: GROUND_MARK_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: {
        uProgress: { value: 1 }, uMode: { value: 0 }, uSeed: { value: i * 7.1 },
        uColor: { value: new THREE.Color(0xff6a28) },
        uCraterTex: { value: loadVfxTex('ground_crater_scorch.png', { mipmaps: true }) },
      },
    });
    const mesh = new THREE.Mesh(self._markGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2;
    g.add(mesh);
    self._marks.push({ active: false, mesh, mat, age: 0, dur: 2.8 });
  }

  /* 10) Terrain-Aligned 3D Shockwave Rings */
  self._ringGeo = new THREE.PlaneGeometry(1, 1);
  self._ringGeo.rotateX(-Math.PI / 2);
  self._rings = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_MARK_VERT, fragmentShader: SHOCK_RING_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 1 },
        uColor: { value: new THREE.Color(0x5ae2d4) },
        uCore: { value: new THREE.Color(0xf8fffd) },
      },
    });
    const mesh = new THREE.Mesh(self._ringGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 7;
    g.add(mesh);
    self._rings.push({ active: false, mesh, mat, age: 0, dur: 0.34, r0: 0.5, r1: 3.5 });
  }

  /* 11) 3D Fresnel Hero Ward Dome */
  self._wardGeo = new THREE.SphereGeometry(1.15, 22, 16);
  self._wardMat = new THREE.ShaderMaterial({
    vertexShader: WARD_DOME_VERT, fragmentShader: WARD_DOME_FRAG,
    transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uHitPulse: { value: 0 },
      uColor: { value: new THREE.Color(0x52c8ff) },
      uRim: { value: new THREE.Color(0xfff4d0) },
    },
  });
  self._wardMesh = new THREE.Mesh(self._wardGeo, self._wardMat);
  self._wardMesh.visible = false; self._wardMesh.frustumCulled = false; self._wardMesh.renderOrder = 8;
  g.add(self._wardMesh);
  self._wardPulse = 0;

  /* 12) 3D Ground Persistent Zones */
  self._zoneGeo = new THREE.PlaneGeometry(1, 1);
  self._zoneGeo.rotateX(-Math.PI / 2);
  self._zones = [];
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_MARK_VERT, fragmentShader: GROUND_ZONE_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: {
        uTime: { value: 0 }, uFade: { value: 0 }, uMode: { value: 0 }, uSeed: { value: i * 4.9 },
      },
    });
    const mesh = new THREE.Mesh(self._zoneGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2;
    g.add(mesh);
    self._zones.push({ mesh, mat });
  }

  /* 13) 3D Ground-Hugging Elite Gimmick Rings & Rush Lanes */
  self._eliteRingGeo = new THREE.PlaneGeometry(1, 1);
  self._eliteRingGeo.rotateX(-Math.PI / 2);
  self._eliteRings = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_MARK_VERT, fragmentShader: ELITE_RING_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 }, uMode: { value: 0 }, uSeed: { value: i * 3.1 }, uBroken: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(self._eliteRingGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 4;
    g.add(mesh);
    self._eliteRings.push({ mesh, mat });
  }
  self._eliteLaneGeo = new THREE.PlaneGeometry(1, 1);
  self._eliteLaneGeo.rotateX(-Math.PI / 2);
  self._eliteLanes = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_MARK_VERT, fragmentShader: ELITE_LANE_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uUrgency: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(self._eliteLaneGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 4;
    g.add(mesh);
    self._eliteLanes.push({ mesh, mat });
  }

  initBattleScarPool(self, g);
  initCrossAndAfterimagePools(self, g);
}

function initCrossAndAfterimagePools(self, g) {
  const crossTex = loadVfxTex('parry_cross_glint.png');
  self._crossPool = [];
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.SpriteMaterial({
      map: crossTex, color: 0xffffff, transparent: true, opacity: 0,
      depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false; sprite.frustumCulled = false; sprite.renderOrder = 9;
    g.add(sprite);
    self._crossPool.push({ active: false, sprite, age: 0, dur: 0.09, size: 1.5 });
  }

  self._maxAfterimages = 3;
  self._afterimages = [];
  for (let i = 0; i < self._maxAfterimages; i++) {
    self._afterimages.push({ active: false, age: 0, dur: 0.22, a0: 0.45 });
  }
  const base = new THREE.PlaneGeometry(1, 1);
  self._aiGeo = new THREE.InstancedBufferGeometry();
  self._aiGeo.index = base.index;
  self._aiGeo.attributes.position = base.attributes.position;
  self._aiGeo.attributes.uv = base.attributes.uv;
  self._aiPos = new Float32Array(self._maxAfterimages * 3);
  self._aiSize = new Float32Array(self._maxAfterimages * 2);
  self._aiAlpha = new Float32Array(self._maxAfterimages);
  self._aiCol = new Float32Array(self._maxAfterimages * 3);
  self._aiGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(self._aiPos, 3));
  self._aiGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(self._aiSize, 2));
  self._aiGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(self._aiAlpha, 1));
  self._aiGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(self._aiCol, 3));
  self._aiMat = new THREE.ShaderMaterial({
    vertexShader: BOSS_AFTERIMAGE_VERT, fragmentShader: BOSS_AFTERIMAGE_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  self._aiMesh = new THREE.Mesh(self._aiGeo, self._aiMat);
  self._aiMesh.frustumCulled = false; self._aiMesh.renderOrder = 7;
  g.add(self._aiMesh);
}

export function spawnCrossGlint(self, x, y, z, size, dur) {
  if (!self._crossPool || !self._crossPool.length) return;
  const g = self._crossPool.find((s) => !s.active) || self._crossPool[0];
  g.active = true; g.age = 0; g.dur = dur || 0.09; g.size = size || 1.5;
  g.sprite.position.set(x, y, z);
  g.sprite.material.rotation = (Math.random() - 0.5) * 0.52;
  g.sprite.material.color.setRGB(3.2, 2.9, 2.2);
  g.sprite.material.opacity = 1;
  g.sprite.scale.set(g.size * 0.4, g.size * 0.4, 1);
  g.sprite.visible = true;
}

export function spawnBossAfterimagePool(self, from, to, obj, opts = {}) {
  if (self.quality === 'off' || !self._afterimages || !self._aiGeo) return;
  const count = Math.min(self._maxAfterimages, opts.count || 3);
  const dur = opts.dur || 0.22;
  const h = (obj && obj.userData && obj.userData.worldH) || 2.8;
  const w = h * 0.58;
  const alphas = [0.45, 0.32, 0.20];
  self._tmpCol.setHex(opts.tintHex != null ? opts.tintHex : 0xff8a2a);
  for (let i = 0; i < count; i++) {
    const u = (i + 1) / (count + 1);
    const s = self._afterimages[i];
    s.active = true; s.age = 0; s.dur = dur; s.a0 = alphas[i] || 0.25;
    self._aiPos[i * 3] = from.x + (to.x - from.x) * u;
    self._aiPos[i * 3 + 1] = h * 0.52;
    self._aiPos[i * 3 + 2] = from.z + (to.z - from.z) * u;
    self._aiSize[i * 2] = w; self._aiSize[i * 2 + 1] = h;
    self._aiAlpha[i] = s.a0;
    self._aiCol[i * 3] = self._tmpCol.r;
    self._aiCol[i * 3 + 1] = self._tmpCol.g;
    self._aiCol[i * 3 + 2] = self._tmpCol.b;
  }
  self._aiGeo.attributes.aPos.needsUpdate = true;
  self._aiGeo.attributes.aSize.needsUpdate = true;
  self._aiGeo.attributes.aAlpha.needsUpdate = true;
  self._aiGeo.attributes.aColor.needsUpdate = true;
}

export function updateCrossAndAfterimages(self, d) {
  if (self._crossPool) {
    for (let i = 0; i < self._crossPool.length; i++) {
      const g = self._crossPool[i];
      if (!g.active) continue;
      g.age += d;
      const p = g.age / g.dur;
      if (p >= 1) { g.active = false; g.sprite.visible = false; continue; }
      const sc = g.size * (0.4 + 0.6 * (1 - Math.pow(1 - p, 3)));
      g.sprite.scale.set(sc, sc, 1);
      g.sprite.material.opacity = Math.pow(1 - p, 1.5);
    }
  }
  if (self._afterimages && self._aiGeo) {
    let aiDirty = false;
    for (let i = 0; i < self._maxAfterimages; i++) {
      const s = self._afterimages[i];
      if (!s.active) { if (self._aiAlpha[i] !== 0) { self._aiAlpha[i] = 0; aiDirty = true; } continue; }
      s.age += d;
      if (s.age >= s.dur) { s.active = false; self._aiAlpha[i] = 0; aiDirty = true; continue; }
      self._aiAlpha[i] = s.a0 * (1 - s.age / s.dur);
      aiDirty = true;
    }
    if (aiDirty) self._aiGeo.attributes.aAlpha.needsUpdate = true;
  }
}

export function clearCrossAndAfterimages(self) {
  if (self._crossPool) for (let i = 0; i < self._crossPool.length; i++) { self._crossPool[i].active = false; self._crossPool[i].sprite.visible = false; }
  if (self._afterimages && self._aiGeo) {
    for (let i = 0; i < self._maxAfterimages; i++) { self._afterimages[i].active = false; self._aiAlpha[i] = 0; }
    self._aiGeo.attributes.aAlpha.needsUpdate = true;
  }
}

export function precompileVfxPools(self, renderer, camera, renderTarget) {
  if (!renderer || !camera || !self || !self.scene) return;
  const hidden = [];
  const showOne = (arr) => {
    if (!arr || !arr.length) return;
    const m = arr[0].mesh || arr[0].sprite || arr[0];
    if (m && !m.visible) { m.visible = true; hidden.push(m); }
  };
  showOne(self._slashes); showOne(self._rings); showOne(self._marks);
  if (self._inkSplatters) showOne(self._inkSplatters.slots);
  showOne(self._swirls); showOne(self._halos); showOne(self._crossPool);
  showOne(self._zones); showOne(self._eliteRings); showOne(self._eliteLanes);
  if (self._wardMesh && !self._wardMesh.visible) { self._wardMesh.visible = true; hidden.push(self._wardMesh); }
  const prevDebris = self._debrisMesh ? self._debrisMesh.count : 0;
  if (self._debrisMesh && prevDebris === 0) self._debrisMesh.count = 1;

  const dummies = [];
  const ft = getFallbackTex();
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -99, 0, 0.01, -99, 0, 0, -99, 0.01]), 3));
  dGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  dGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
  dGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  dGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const bone = new THREE.Bone();
  const skel = new THREE.Skeleton([bone]);
  const addDummy = (mat, skinned) => {
    const m = skinned ? new THREE.SkinnedMesh(dGeo, mat) : new THREE.Mesh(dGeo, mat);
    if (skinned) { m.add(bone.clone()); m.bind(skel); }
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    self.scene.add(m);
    dummies.push({ m, mat });
  };
  const env = self.scene.environment || null;
  addDummy(new THREE.MeshStandardMaterial({ map: ft, envMap: env, roughness: 0.4, metalness: 0.8 }), false);
  addDummy(new THREE.MeshStandardMaterial({ map: ft, envMap: env, roughness: 0.85, metalness: 0.1 }), true);
  addDummy(new THREE.MeshPhysicalMaterial({ map: ft, envMap: env, roughness: 0.9, metalness: 0.05, sheen: 0.14 }), true);

  const prevRT = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
  try {
    if (renderTarget && renderer.setRenderTarget) renderer.setRenderTarget(renderTarget);
    renderer.compile(self.scene, camera);
    if (renderer.shadowMap && renderer.shadowMap.enabled && renderer.render) {
      renderer.render(self.scene, camera);
    }
  } catch (e) { void e; }
  if (renderer.setRenderTarget) renderer.setRenderTarget(prevRT);
  for (let i = 0; i < dummies.length; i++) {
    self.scene.remove(dummies[i].m);
    dummies[i].mat.dispose();
  }
  dGeo.dispose();
  /* v636: 예열용 더미 스켈레톤의 boneTexture를 해제 — 판 시작마다 호출되어 텍스처가 1장씩 누적되던 누수 수정 */
  if (skel && skel.dispose) { try { skel.dispose(); } catch (e) { void e; } }
  if (self._debrisMesh && prevDebris === 0) self._debrisMesh.count = 0;
  for (let i = 0; i < hidden.length; i++) hidden[i].visible = false;
}

function initBattleScarPool(self, g) {
  /* 14) v596 Zero-GC Instanced Combat Scar Ring Buffer (48 slots, 18-25s) */
  self._maxScars = 48;
  self._scarCursor = 0;
  self._scars = [];
  for (let i = 0; i < self._maxScars; i++) {
    self._scars.push({ active: false, age: 99, dur: 20 });
  }
  self._scarBase = new THREE.PlaneGeometry(1, 1);
  self._scarBase.rotateX(-Math.PI / 2);
  self._scarGeo = new THREE.InstancedBufferGeometry();
  self._scarGeo.index = self._scarBase.index;
  self._scarGeo.attributes.position = self._scarBase.attributes.position;
  self._scarGeo.attributes.uv = self._scarBase.attributes.uv;
  self._sPos = new Float32Array(self._maxScars * 3);
  self._sRotScale = new Float32Array(self._maxScars * 3);
  self._sLife = new Float32Array(self._maxScars * 2);
  self._sCol = new Float32Array(self._maxScars * 3);
  for (let i = 0; i < self._maxScars; i++) {
    self._sLife[i * 2] = 99;
    self._sLife[i * 2 + 1] = 20;
  }
  self._scarGeo.setAttribute('aScarPos', new THREE.InstancedBufferAttribute(self._sPos, 3));
  self._scarGeo.setAttribute('aScarRotScale', new THREE.InstancedBufferAttribute(self._sRotScale, 3));
  self._scarGeo.setAttribute('aScarLife', new THREE.InstancedBufferAttribute(self._sLife, 2));
  self._scarGeo.setAttribute('aScarColor', new THREE.InstancedBufferAttribute(self._sCol, 3));
  self._scarGeo.instanceCount = self._maxScars;
  self._scarMat = new THREE.ShaderMaterial({
    vertexShader: BATTLE_SCAR_VERT, fragmentShader: BATTLE_SCAR_FRAG,
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  self._scarMesh = new THREE.Mesh(self._scarGeo, self._scarMat);
  self._scarMesh.frustumCulled = false;
  self._scarMesh.renderOrder = 4;
  g.add(self._scarMesh);
  self._scarGlowMat = new THREE.ShaderMaterial({
    vertexShader: BATTLE_SCAR_VERT, fragmentShader: BATTLE_SCAR_GLOW_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  });
  self._scarGlowMesh = new THREE.Mesh(self._scarGeo, self._scarGlowMat);
  self._scarGlowMesh.frustumCulled = false;
  self._scarGlowMesh.renderOrder = 5;
  g.add(self._scarGlowMesh);
}

function initSlashRibbonPool(self, g) {
  /* 6) 3D Arched PBR Blade Slash Ribbon pool */
  self._slashIdx = buildSlashIndices();
  self._slashes = [];
  for (let i = 0; i < 10; i++) {
    const posArr = new Float32Array(SLASH_VERTS * 3);
    const uvArr = new Float32Array(SLASH_VERTS * 2);
    for (let s = 0; s <= SLASH_SEGMENTS; s++) {
      const u = s / SLASH_SEGMENTS;
      uvArr[s * 4] = u; uvArr[s * 4 + 1] = 0;
      uvArr[s * 4 + 2] = u; uvArr[s * 4 + 3] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(new THREE.BufferAttribute(self._slashIdx, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT, fragmentShader: SLASH_RIBBON_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 1 }, uSeed: { value: i * 5.3 },
        uColor: { value: new THREE.Color(0x9fd8ff) },
        uCore: { value: new THREE.Color(0xffffff) },
        uInk: { value: new THREE.Color(0x0c0e12) },
        uMask: { value: loadVfxTex('slash_arc_mask.png') },
        uUseMask: { value: 1 },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 8;
    g.add(mesh);
    const inkMat = new THREE.ShaderMaterial({
      vertexShader: SLASH_INK_VERT, fragmentShader: SLASH_INK_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
      uniforms: { uProgress: { value: 1 }, uSeed: { value: i * 5.3 }, uInk: { value: new THREE.Color(0x090c12) } },
    });
    const inkMesh = new THREE.Mesh(geo, inkMat);
    inkMesh.visible = false; inkMesh.frustumCulled = false; inkMesh.renderOrder = 7;
    g.add(inkMesh);
    self._slashes.push({ active: false, mesh, inkMesh, geo, posArr, mat, inkMat, age: 0, dur: 0.34, inkDur: 0.46 });
  }
  self._coreGlows = [];
  for (let i = 0; i < 8; i++) {
    const spr = createSoftGlowSprite(0xfff4d8, 0.0, 1.0, 9);
    spr.visible = false;
    g.add(spr);
    self._coreGlows.push({ active: false, sprite: spr, age: 0, dur: 0.24, baseScale: 2.0, peakOpacity: 0.48 });
  }
}

export function spawnCoreGlowPool(self, x, y, z, colorHex, scale, dur, peakOpacity) {
  const list = self && self._coreGlows;
  if (!list || !list.length) return;
  let slot = list[0];
  for (let i = 0; i < list.length; i++) {
    if (!list[i].active) { slot = list[i]; break; }
    if (list[i].age > slot.age) slot = list[i];
  }
  slot.active = true;
  slot.age = 0;
  slot.dur = dur || 0.24;
  slot.baseScale = scale || 2.2;
  slot.peakOpacity = peakOpacity != null ? peakOpacity : 0.46;
  slot.sprite.position.set(x, y, z);
  slot.sprite.material.color.setHex(colorHex != null ? colorHex : 0xd8f4ff);
  slot.sprite.material.opacity = slot.peakOpacity * 0.65;
  slot.sprite.scale.set(slot.baseScale * 0.65, slot.baseScale * 0.65, 1);
  slot.sprite.visible = true;
}

export function stepCoreGlowPool(self, dt) {
  const list = self && self._coreGlows;
  if (!list) return;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.active) continue;
    slot.age += dt;
    const p = slot.age / Math.max(0.01, slot.dur);
    if (p >= 1) {
      slot.active = false;
      slot.sprite.visible = false;
      slot.sprite.material.opacity = 0;
      continue;
    }
    const pop = p < 0.14 ? (p / 0.14) : 1.0;
    const fade = p < 0.14 ? 1.0 : Math.pow(1.0 - (p - 0.14) / 0.86, 1.85);
    const sc = slot.baseScale * (0.62 + 0.56 * pop + 0.24 * p);
    slot.sprite.scale.set(sc * 1.24, sc * 0.84, 1);
    slot.sprite.material.opacity = slot.peakOpacity * pop * fade;
  }
}
