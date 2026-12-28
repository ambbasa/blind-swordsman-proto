/* v2/js/modules/bossPathProp3d.js — v653 TOP1 기물 3D 조형 + 흑철 봉인 사슬
 * 절차적 단조 금속 메시. PointLight·shadowBlur 없음. 사슬은 InstancedMesh 2개로 그린다.
 */


let gltfLoader = null;
let getCachedMetalStudioEnv = function () { return null; };
function loadRawGlb(file) {
  if (!gltfLoader) return Promise.resolve(null);
  const url = new URL('../../assets/models/props/' + file + '?v=v659', import.meta.url);
  return gltfLoader.loadAsync(url.href).then(function (g) {
    g.scene.traverse(function (n) {
      if (!n.isMesh) return;
      const m = n.material;
      if (m.map) { m.map.anisotropy = 4; }
      m.envMapIntensity = 1.1;
    });
    return g.scene;
  }).catch(function () { return null; });
}

/* ---- Blender PBR GLB (prop_brazier / prop_chain_link) 캐시 ---- */
const glb = { brazier: null, chain: null, started: false };
function prepMat(mat) {
  if (!mat) return mat;
  if (mat.map) mat.map.colorSpace = mat.map.colorSpace;
  mat.envMapIntensity = 1.0;
  if (mat.emissiveMap) mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 1, 1.6);
  return mat;
}
function ensureGlb() {
  if (glb.started) return;
  glb.started = true;
  if (typeof window === 'undefined') return;
  Promise.all([
    import('../../vendor/addons/loaders/GLTFLoader.js'),
    import('./metalStudioEnv.js').catch(function () { return null; })
  ]).then(function (mods) {
    gltfLoader = new mods[0].GLTFLoader();
    if (mods[1] && mods[1].getCachedMetalStudioEnv) getCachedMetalStudioEnv = mods[1].getCachedMetalStudioEnv;
    startGlbLoads();
  }).catch(function () { /* 폴백: 절차적 메시 유지 */ });
}
function startGlbLoads() {
  loadRawGlb('prop_brazier.glb').then(function (scene) {
    if (!scene) return;
    scene.traverse(function (n) {
      if (!n.isMesh) return;
      const m = n.material;
      m.color.setRGB(1.35, 1.22, 1.1);
      if (m.emissiveMap) m.emissiveIntensity = 0.8;
      const env = getCachedMetalStudioEnv();
      if (env) { m.envMap = env; m.envMapIntensity = 1.0; }
    });
    glb.brazier = { scene: scene };
  });
  loadRawGlb('prop_chain_link.glb').then(function (scene) {
    if (!scene) return;
    let mesh = null;
    scene.traverse(function (n) { if (n.isMesh && !mesh) mesh = n; });
    if (!mesh) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    /* glTF 긴 축 Z -> 기존 배치 규약의 긴 축 Y */
    geo.rotateX(Math.PI / 2);
    geo.computeBoundingBox();
    const len = geo.boundingBox.max.y - geo.boundingBox.min.y;
    const k = 0.78 / len;
    geo.scale(k, k, k);
    const cm = prepMat(mesh.material.clone());
    const cenv = getCachedMetalStudioEnv();
    if (cenv) { cm.envMap = cenv; cm.envMapIntensity = 1.1; }
    cm.color.setRGB(1.6, 1.5, 1.4);
    glb.chain = { geo: geo, mat: cm };
    if (chainRoot) disposeChain(null);
  });
}

let flameTex = null;
function getFlameTex(T) {
  if (flameTex) return flameTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(64, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 127; /* 0 bottom .. 1 top in canvas? canvas y down */
    const up = 1 - v;
    for (let x = 0; x < 64; x++) {
      const u = (x - 32) / 32;
      const width = 0.95 * Math.pow(1 - up, 0.55) * (0.55 + 0.45 * up) + 0.02;
      const sway = 0.18 * Math.sin(up * 5.0) * up;
      const d = Math.abs(u - sway) / width;
      let a = Math.max(0, 1 - d * d);
      a *= Math.min(1, up * 6) * Math.pow(1 - up, 0.8);
      const core = Math.max(0, 1 - d * 2.2) * Math.max(0, 1 - up * 1.6);
      const r = 255;
      const g = Math.round(70 + 150 * core + 40 * (1 - up));
      const b = Math.round(10 + 90 * core);
      const i = (y * 64 + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = Math.round(255 * Math.min(1, a * 1.3));
    }
  }
  ctx.putImageData(img, 0, 0);
  flameTex = new T.CanvasTexture(c);
  flameTex.needsUpdate = true;
  return flameTex;
}

let glowTex = null;
function getGlowTex(T) {
  if (glowTex) return glowTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTex = new T.CanvasTexture(c);
  glowTex.needsUpdate = true;
  return glowTex;
}

function addFireFx(T, g) {
  const tex = getFlameTex(T);
  const flames = new T.Group();
  flames.name = 'emberFlames';
  /* 카메라 쪽으로 세운 다층 가산 불꽃 빌보드: 바깥 붉은 혀 + 안쪽 주황 + 심지 */
  const layers = [
    { w: 1.15, h: 1.7, col: 0xd8320c, op: 0.55, x: 0.0, z: 0.0 },
    { w: 0.72, h: 1.9, col: 0xff5a14, op: 0.7, x: -0.2, z: 0.08 },
    { w: 0.66, h: 1.5, col: 0xff6a18, op: 0.7, x: 0.22, z: -0.06 },
    { w: 0.48, h: 1.15, col: 0xffa63a, op: 0.85, x: 0.0, z: 0.02 },
    { w: 0.24, h: 0.55, col: 0xffe0a0, op: 0.9, x: 0.02, z: 0.04 }
  ];
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i];
    const m = new T.MeshBasicMaterial({ map: tex || null, color: L.col, transparent: true, opacity: L.op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const plane = new T.PlaneGeometry(L.w, L.h);
    plane.translate(0, L.h / 2, 0);
    const f = new T.Mesh(plane, m);
    f.position.set(L.x, 1.02, L.z);
    f.userData.phase = i * 1.7;
    f.userData.baseOp = L.op;
    flames.add(f);
  }
  flames.renderOrder = 3;
  g.add(flames);
  const emberGeo = new T.PlaneGeometry(0.07, 0.07);
  const embers = new T.InstancedMesh(emberGeo, new T.MeshBasicMaterial({ map: getGlowTex(T) || null, color: 0xff8a32, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }), 12);
  embers.frustumCulled = false;
  embers.name = 'emberMotes';
  g.add(embers);
  /* 바닥: 어두운 그을음 + 화로 바로 밑 작은 주홍 열기 (가장자리로 사라지는 그라데이션) */
  const gt = getGlowTex(T);
  const soot = new T.Mesh(new T.PlaneGeometry(2.3, 2.3), new T.MeshBasicMaterial({ map: gt || null, color: 0x040303, transparent: true, opacity: 0.72, depthWrite: false }));
  soot.rotation.x = -Math.PI / 2;
  soot.position.y = 0.012;
  g.add(soot);
  const heat = new T.Mesh(new T.PlaneGeometry(1.35, 1.35), new T.MeshBasicMaterial({ map: gt || null, color: 0x9a2208, transparent: true, opacity: 0.42, blending: T.AdditiveBlending, depthWrite: false }));
  heat.rotation.x = -Math.PI / 2;
  heat.position.y = 0.02;
  g.add(heat);
  g.userData.flames = flames;
  g.userData.embers = embers;
}

function buildGlbBrazier(T) {
  const g = new T.Group();
  const model = glb.brazier.scene.clone(true);
  if (!model) return null;
  g.add(model);
  addFireFx(T, g);
  g.userData.glb = true;
  return g;
}

const _emberDummy = { d: null };
const _camDir = { v: null };
function animateFire(T, model, t, cam) {
  const flames = model.userData.flames;
  if (flames) {
    if (cam) {
      if (!_camDir.v) _camDir.v = new T.Vector3();
      cam.getWorldDirection(_camDir.v);
      const yaw = Math.atan2(-_camDir.v.x, -_camDir.v.z);
      flames.rotation.y = yaw - model.rotation.y;
    }
    flames.children.forEach(function (f, i) {
      const ph = f.userData.phase || 0;
      const k = 0.86 + 0.18 * Math.sin(t * 7.5 + ph) + 0.07 * Math.sin(t * 16 + ph * 2);
      f.scale.set(1 + 0.07 * Math.sin(t * 10 + ph), k, 1);
      f.rotation.z = 0.10 * Math.sin(t * 5.2 + ph) + 0.04 * Math.sin(t * 12 + ph);
      f.position.x = (f.userData.baseX == null ? (f.userData.baseX = f.position.x) : f.userData.baseX) + 0.03 * Math.sin(t * 6 + ph);
    });
  }
  const embers = model.userData.embers;
  if (embers) {
    if (!_emberDummy.d) _emberDummy.d = new T.Object3D();
    const d = _emberDummy.d;
    let face = 0;
    if (cam) face = flames ? flames.rotation.y : 0;
    for (let i = 0; i < 12; i++) {
      const u = (t * 0.38 + i / 12) % 1;
      const a = i * 2.4 + t * 0.6;
      const r = 0.08 + 0.22 * u;
      d.position.set(Math.cos(a) * r + 0.08 * Math.sin(t * 3 + i), 1.45 + u * 1.5, Math.sin(a) * r);
      const sc = ((1 - u) * 0.8 + 0.25) * (0.7 + 0.3 * Math.sin(t * 9 + i));
      d.scale.set(sc, sc, sc);
      d.rotation.set(0, face, 0);
      d.updateMatrix();
      embers.setMatrixAt(i, d.matrix);
    }
    embers.instanceMatrix.needsUpdate = true;
  }
}

const TOP1_FORMS = { brazier: 1, culm: 1, stake: 1, knot: 1, crystal: 1 };
const MAX_LINKS = 72;

let chainRoot = null;
let linkMesh = null;
let coreMesh = null;
let bindMesh = null;
let sparkMesh = null;
const _m = { dummy: null };

function mergeGeos(T, geos) {
  const pos = [], nor = [], uv = [], idx = [];
  let base = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i].index ? geos[i].toNonIndexed() : geos[i];
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k));
      if (n) nor.push(n.getX(k), n.getY(k), n.getZ(k));
      if (u) uv.push(u.getX(k), u.getY(k));
      idx.push(base + k);
    }
    base += p.count;
    if (g !== geos[i]) g.dispose();
    geos[i].dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  if (nor.length) out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  if (uv.length) out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

function xf(T, geo, x, y, z, rx, ry, rz, sx, sy, sz) {
  const m = new T.Matrix4();
  const q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0));
  m.compose(new T.Vector3(x || 0, y || 0, z || 0), q, new T.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
  geo.applyMatrix4(m);
  return geo;
}

function ironMat(T) {
  return new T.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.32, metalness: 0.9, emissive: 0x2a1810, emissiveIntensity: 0.28 });
}
function darkIronMat(T) {
  return new T.MeshStandardMaterial({ color: 0x3e3832, roughness: 0.4, metalness: 0.82, emissive: 0x1c100c, emissiveIntensity: 0.22 });
}
function emberMat(T, hex, intensity) {
  return new T.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: intensity, roughness: 0.45, metalness: 0.15 });
}
function glowMat(T, hex, opacity) {
  return new T.MeshBasicMaterial({ color: hex, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
}

function buildBrazier(T) {
  const g = new T.Group();
  const iron = [];
  const dark = [];
  const bronze = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    const leg = new T.CylinderGeometry(0.07, 0.11, 0.92, 6);
    xf(T, leg, cx * 0.62, 0.46, cz * 0.62, cz * 0.42, 0, -cx * 0.42);
    iron.push(leg);
    const foot = new T.BoxGeometry(0.28, 0.1, 0.18);
    xf(T, foot, cx * 0.82, 0.05, cz * 0.82, 0, -a, 0);
    dark.push(foot);
    const claw = new T.ConeGeometry(0.07, 0.16, 5);
    xf(T, claw, cx * 0.96, 0.08, cz * 0.96, Math.PI / 2, 0, -a);
    bronze.push(claw);
    const knee = new T.BoxGeometry(0.16, 0.1, 0.16);
    xf(T, knee, cx * 0.7, 0.78, cz * 0.7, 0, -a, 0);
    bronze.push(knee);
    const brace = new T.BoxGeometry(0.06, 0.06, 0.42);
    xf(T, brace, cx * 0.36, 0.62, cz * 0.36, 0, -a + Math.PI / 2, 0);
    dark.push(brace);
  }
  const bowl = new T.CylinderGeometry(0.92, 0.58, 0.42, 8, 1, true);
  xf(T, bowl, 0, 1.02, 0);
  iron.push(bowl);
  const floor = new T.CylinderGeometry(0.58, 0.5, 0.08, 8);
  xf(T, floor, 0, 0.82, 0);
  dark.push(floor);
  const rim = new T.CylinderGeometry(1.02, 0.94, 0.14, 8, 1, true);
  xf(T, rim, 0, 1.26, 0);
  iron.push(rim);
  const cap = new T.RingGeometry(0.8, 1.08, 8);
  xf(T, cap, 0, 1.335, 0, -Math.PI / 2, 0, 0);
  iron.push(cap);
  const outerWall = new T.CylinderGeometry(1.06, 0.98, 0.16, 8, 1, true);
  xf(T, outerWall, 0, 1.25, 0);
  dark.push(outerWall);
  const lip = new T.TorusGeometry(0.98, 0.055, 6, 8);
  xf(T, lip, 0, 1.34, 0, Math.PI / 2, 0, 0);
  bronze.push(lip);
  const band = new T.CylinderGeometry(0.78, 0.7, 0.1, 8, 1, true);
  xf(T, band, 0, 0.98, 0);
  bronze.push(band);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const stud = new T.BoxGeometry(0.1, 0.12, 0.06);
    xf(T, stud, Math.cos(a) * 1.0, 1.26, Math.sin(a) * 1.0, 0, -a, 0);
    bronze.push(stud);
    const tooth = new T.ConeGeometry(0.07, 0.2, 4);
    xf(T, tooth, Math.cos(a) * 0.98, 1.44, Math.sin(a) * 0.98);
    iron.push(tooth);
  }
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI;
    const ring = new T.TorusGeometry(0.13, 0.035, 5, 8);
    xf(T, ring, Math.cos(a) * 1.08, 1.16, Math.sin(a) * 1.08, 0, -a, Math.PI / 2);
    bronze.push(ring);
  }
  const belly = new T.CylinderGeometry(0.32, 0.4, 0.18, 8);
  xf(T, belly, 0, 0.72, 0);
  dark.push(belly);
  g.add(new T.Mesh(mergeGeos(T, iron), ironMat(T)));
  g.add(new T.Mesh(mergeGeos(T, dark), darkIronMat(T)));
  g.add(new T.Mesh(mergeGeos(T, bronze), new T.MeshStandardMaterial({ color: 0x8a6232, roughness: 0.38, metalness: 0.85, emissive: 0x3a1c08, emissiveIntensity: 0.35 })));

  const coals = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rr = i % 2 ? 0.42 : 0.22;
    const c = new T.IcosahedronGeometry(0.15, 0);
    xf(T, c, Math.cos(a) * rr, 1.08, Math.sin(a) * rr, a, a * 0.7, 0.3);
    coals.push(c);
  }
  g.add(new T.Mesh(mergeGeos(T, coals), new T.MeshBasicMaterial({ color: 0xc4280c })));
  const bed = new T.Mesh(new T.CylinderGeometry(0.62, 0.56, 0.05, 8), new T.MeshBasicMaterial({ color: 0x6e1408 }));
  bed.position.y = 1.0;
  g.add(bed);
  const hot = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const c = new T.IcosahedronGeometry(0.08, 0);
    xf(T, c, Math.cos(a) * 0.3, 1.16, Math.sin(a) * 0.3, a, 0, 0);
    hot.push(c);
  }
  g.add(new T.Mesh(mergeGeos(T, hot), new T.MeshBasicMaterial({ color: 0xff7a22 })));
  const core = new T.Mesh(new T.SphereGeometry(0.16, 8, 6), new T.MeshBasicMaterial({ color: 0xffd27a }));
  core.position.y = 1.2;
  g.add(core);

  const flames = new T.Group();
  flames.name = 'emberFlames';
  const specs = [[0, 0, 1.05, 0xff6a1e], [0.22, 0.1, 0.78, 0xffb040], [-0.2, 0.12, 0.7, 0xff4a18], [0.05, -0.22, 0.66, 0xffc868], [-0.12, -0.16, 0.58, 0xff7a28]];
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const f = new T.Mesh(new T.ConeGeometry(0.2 - i * 0.018, sp[2] * 1.15, 6), glowMat(T, sp[3], 0.95));
    f.position.set(sp[0], 1.28 + sp[2] * 0.5, sp[1]);
    f.rotation.z = (i - 2) * 0.12;
    flames.add(f);
  }
  g.add(flames);
  const heat = new T.Mesh(new T.RingGeometry(0.95, 1.55, 32), glowMat(T, 0xff5a1e, 0.22));
  heat.rotation.x = -Math.PI / 2;
  heat.position.y = 0.03;
  g.add(heat);
  const halo = new T.Mesh(new T.CircleGeometry(0.95, 24), glowMat(T, 0xff3a10, 0.16));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.025;
  g.add(halo);
  g.userData.flames = flames;
  g.userData.core = core;
  return g;
}

function buildCulm(T) {
  const g = new T.Group();
  const wood = [];
  const bands = [];
  const hs = [0.62, 0.58, 0.52, 0.46, 0.34];
  let y = 0;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    const lean = i * 0.035;
    const seg = new T.CylinderGeometry(0.22 - i * 0.018, 0.26 - i * 0.014, h, 8);
    xf(T, seg, lean, y + h / 2, 0, 0, 0, -0.04);
    wood.push(seg);
    const node = new T.TorusGeometry(0.25 - i * 0.014, 0.045, 5, 8);
    xf(T, node, lean, y + h, 0, Math.PI / 2, 0, 0);
    bands.push(node);
    y += h;
  }
  const base = new T.CylinderGeometry(0.4, 0.5, 0.16, 7);
  xf(T, base, 0, 0.08, 0);
  bands.push(base);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const root = new T.ConeGeometry(0.07, 0.42, 5);
    xf(T, root, Math.cos(a) * 0.34, 0.16, Math.sin(a) * 0.34, Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
    wood.push(root);
  }
  const shardA = new T.ConeGeometry(0.12, 0.55, 4);
  xf(T, shardA, 0.1, y + 0.18, 0.02, 0.15, 0.3, -0.45);
  wood.push(shardA);
  const shardB = new T.ConeGeometry(0.08, 0.36, 4);
  xf(T, shardB, -0.08, y + 0.1, -0.04, -0.2, 0.6, 0.5);
  wood.push(shardB);
  const strap = new T.TorusGeometry(0.27, 0.04, 4, 8);
  xf(T, strap, 0.04, 0.95, 0, Math.PI / 2, 0, 0.1);
  bands.push(strap);
  const strap2 = new T.TorusGeometry(0.24, 0.035, 4, 8);
  xf(T, strap2, 0.1, 1.75, 0, Math.PI / 2, 0, 0.1);
  bands.push(strap2);
  const woodMat = new T.MeshStandardMaterial({ color: 0x4a5a38, roughness: 0.55, metalness: 0.08, emissive: 0x1a2814, emissiveIntensity: 0.3 });
  g.add(new T.Mesh(mergeGeos(T, wood), woodMat));
  g.add(new T.Mesh(mergeGeos(T, bands), ironMat(T)));
  const cracks = [];
  cracks.push(xf(T, new T.BoxGeometry(0.03, 1.5, 0.02), 0.2, 1.15, 0.06, 0, 0, -0.05));
  cracks.push(xf(T, new T.BoxGeometry(0.025, 0.7, 0.02), -0.16, 1.5, 0.1, 0, 0.4, 0.08));
  g.add(new T.Mesh(mergeGeos(T, cracks), new T.MeshBasicMaterial({ color: 0x8dffd0 })));
  const seal = new T.Mesh(new T.RingGeometry(0.42, 0.56, 20), glowMat(T, 0x5dffc0, 0.35));
  seal.rotation.x = -Math.PI / 2;
  seal.position.y = 0.03;
  g.add(seal);
  return g;
}

function buildStake(T) {
  const g = new T.Group();
  const stone = [];
  const base = new T.CylinderGeometry(0.55, 0.7, 0.24, 6);
  xf(T, base, 0, 0.12, 0);
  stone.push(base);
  const step = new T.CylinderGeometry(0.4, 0.5, 0.16, 6);
  xf(T, step, 0, 0.3, 0, 0, 0.4, 0);
  stone.push(step);
  const body = new T.CylinderGeometry(0.2, 0.38, 1.9, 5);
  xf(T, body, 0, 1.25, 0, 0, 0.3, 0.05);
  stone.push(body);
  const tip = new T.ConeGeometry(0.2, 0.5, 5);
  xf(T, tip, 0.05, 2.4, 0, 0, 0.3, 0.12);
  stone.push(tip);
  const chip = new T.TetrahedronGeometry(0.2, 0);
  xf(T, chip, 0.42, 0.32, 0.16, 0.4, 0.2, 0);
  stone.push(chip);
  const chip2 = new T.TetrahedronGeometry(0.14, 0);
  xf(T, chip2, -0.38, 0.28, -0.2, 0.2, 0.8, 0.3);
  stone.push(chip2);
  const obs = new T.MeshStandardMaterial({ color: 0x241c30, roughness: 0.22, metalness: 0.62, emissive: 0x220a30, emissiveIntensity: 0.4 });
  g.add(new T.Mesh(mergeGeos(T, stone), obs));
  const bands = [];
  for (const yy of [0.75, 1.45, 2.0]) {
    const b = new T.TorusGeometry(0.34 - yy * 0.04, 0.05, 4, 6);
    xf(T, b, 0, yy, 0, Math.PI / 2, 0, 0.08);
    bands.push(b);
  }
  const link = new T.TorusGeometry(0.16, 0.04, 4, 8);
  xf(T, link, 0.36, 1.45, 0.05, 0, 0.4, 0);
  bands.push(link);
  g.add(new T.Mesh(mergeGeos(T, bands), ironMat(T)));
  const runes = [];
  runes.push(xf(T, new T.BoxGeometry(0.045, 1.15, 0.03), 0.22, 1.3, 0.1, 0, 0.3, 0.04));
  runes.push(xf(T, new T.BoxGeometry(0.16, 0.04, 0.03), 0.2, 1.55, 0.12, 0, 0.3, 0.5));
  runes.push(xf(T, new T.BoxGeometry(0.14, 0.035, 0.03), 0.18, 1.15, 0.12, 0, 0.3, -0.4));
  g.add(new T.Mesh(mergeGeos(T, runes), new T.MeshBasicMaterial({ color: 0xd08cff })));
  return g;
}

function buildKnot(T) {
  const g = new T.Group();
  const rocks = [];
  const spots = [[0, 0.46, 0, 0.5], [0.34, 0.32, 0.14, 0.28], [-0.3, 0.3, 0.18, 0.26], [0.1, 0.28, -0.32, 0.24], [-0.12, 0.78, 0.06, 0.3], [0.22, 0.62, -0.16, 0.22]];
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const r = new T.DodecahedronGeometry(s[3], 0);
    xf(T, r, s[0], s[1], s[2], i * 0.5, i * 0.8, 0.2);
    rocks.push(r);
  }
  const mat = new T.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.62, metalness: 0.25, emissive: 0x241408, emissiveIntensity: 0.25 });
  g.add(new T.Mesh(mergeGeos(T, rocks), mat));
  const bands = [];
  const b1 = new T.TorusGeometry(0.52, 0.055, 5, 10);
  xf(T, b1, 0, 0.5, 0, Math.PI / 2, 0, 0.25);
  bands.push(b1);
  const b2 = new T.TorusGeometry(0.46, 0.045, 4, 10);
  xf(T, b2, 0, 0.55, 0, 0.5, 0.7, 1.15);
  bands.push(b2);
  const plate = new T.CylinderGeometry(0.62, 0.72, 0.12, 8);
  xf(T, plate, 0, 0.06, 0);
  bands.push(plate);
  g.add(new T.Mesh(mergeGeos(T, bands), ironMat(T)));
  const veins = [];
  veins.push(xf(T, new T.IcosahedronGeometry(0.13, 0), 0.06, 0.7, 0.22));
  veins.push(xf(T, new T.BoxGeometry(0.04, 0.55, 0.03), 0.18, 0.48, 0.32, 0.2, 0.3, 0.4));
  veins.push(xf(T, new T.BoxGeometry(0.035, 0.4, 0.025), -0.2, 0.42, 0.28, -0.1, 0.2, -0.5));
  g.add(new T.Mesh(mergeGeos(T, veins), new T.MeshBasicMaterial({ color: 0xb6ff55 })));
  const pool = new T.Mesh(new T.RingGeometry(0.62, 0.86, 22), glowMat(T, 0x7dff3a, 0.28));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.03;
  g.add(pool);
  return g;
}

function buildCrystal(T) {
  const g = new T.Group();
  const iron = [];
  const base = new T.CylinderGeometry(0.5, 0.64, 0.22, 6);
  xf(T, base, 0, 0.11, 0);
  iron.push(base);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const prong = new T.BoxGeometry(0.08, 0.7, 0.08);
    xf(T, prong, Math.cos(a) * 0.42, 0.55, Math.sin(a) * 0.42, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    iron.push(prong);
  }
  const cage = new T.TorusGeometry(0.4, 0.04, 4, 6);
  xf(T, cage, 0, 0.85, 0, Math.PI / 2, 0, 0);
  iron.push(cage);
  g.add(new T.Mesh(mergeGeos(T, iron), darkIronMat(T)));
  const shards = [];
  const specs = [[0, 1.15, 0, 0.3, 1.85, 0], [0.3, 0.82, 0.12, 0.17, 1.2, 0.38], [-0.26, 0.76, 0.16, 0.15, 1.05, -0.42], [0.08, 0.7, -0.3, 0.14, 0.95, 0.22], [-0.12, 0.62, 0.28, 0.11, 0.7, -0.2]];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const c = new T.OctahedronGeometry(s[3], 0);
    xf(T, c, s[0], s[1], s[2], 0.08, i * 0.7, s[5], 1, s[4], 1);
    shards.push(c);
  }
  const ice = new T.MeshStandardMaterial({ color: 0xb7e6ff, roughness: 0.12, metalness: 0.2, emissive: 0x4ab4f0, emissiveIntensity: 1.15, transparent: true, opacity: 0.9 });
  g.add(new T.Mesh(mergeGeos(T, shards), ice));
  const core = new T.Mesh(new T.OctahedronGeometry(0.12, 0), new T.MeshBasicMaterial({ color: 0xe8fbff }));
  core.position.y = 1.05;
  core.scale.y = 1.8;
  g.add(core);
  const frost = new T.Mesh(new T.RingGeometry(0.55, 0.78, 24), glowMat(T, 0x8ad8ff, 0.3));
  frost.rotation.x = -Math.PI / 2;
  frost.position.y = 0.03;
  g.add(frost);
  return g;
}

function buildForm(T, form) {
  if (form === 'brazier') return buildBrazier(T);
  if (form === 'culm') return buildCulm(T);
  if (form === 'stake') return buildStake(T);
  if (form === 'knot') return buildKnot(T);
  if (form === 'crystal') return buildCrystal(T);
  return null;
}

function hideOriginal(obj) {
  const fb = obj.getObjectByName('sigPropFallback');
  if (fb) fb.visible = false;
  if (obj.userData.glbModel) obj.userData.glbModel.visible = false;
  if (obj.userData.markerRing) obj.userData.markerRing.visible = false;
}

function upgradeProp(rt, p) {
  const obj = p.obj;
  if (!obj || !rt.THREE) return;
  const form = obj.userData.sigPropForm;
  if (!TOP1_FORMS[form]) return;
  hideOriginal(obj);
  if (obj.userData.pbrProp) {
    const t = (rt.S && rt.S.elapsed) || 0;
    if (obj.userData.pbrProp.userData.glb) animateFire(rt.THREE, obj.userData.pbrProp, t, rt.three && rt.three.camera);
    else {
      const flames = obj.userData.pbrProp.userData.flames;
      if (flames) {
        flames.children.forEach(function (f, i) {
          const k = 0.82 + 0.28 * Math.sin(t * 9 + i * 1.7);
          f.scale.set(1, k, 1);
          if (f.userData.baseY == null) f.userData.baseY = f.position.y;
          f.position.y = f.userData.baseY + 0.06 * k;
        });
      }
    }
    if (form === 'brazier' && glb.brazier && !obj.userData.pbrProp.userData.glb) {
      obj.remove(obj.userData.pbrProp);
      obj.userData.pbrProp = null;
    } else return;
  }
  ensureGlb();
  let model = null;
  if (form === 'brazier' && glb.brazier) model = buildGlbBrazier(rt.THREE, form);
  if (!model) model = buildForm(rt.THREE, form);
  if (!model) return;
  model.name = 'pbrPathProp';
  model.scale.setScalar(form === 'brazier' ? (model.userData.glb ? 1.5 : 1.35) : 1.3);
  obj.add(model);
  obj.userData.pbrProp = model;
}

function linkGeometry(T) {
  const hw = 0.17, hh = 0.30, cr = 0.075, rad = 0.046;
  const pts = [];
  const corners = [
    [hw - cr, hh - cr, 0, Math.PI / 2],
    [-(hw - cr), hh - cr, Math.PI / 2, Math.PI],
    [-(hw - cr), -(hh - cr), Math.PI, Math.PI * 1.5],
    [hw - cr, -(hh - cr), Math.PI * 1.5, Math.PI * 2]
  ];
  for (let c = 0; c < corners.length; c++) {
    const k = corners[c];
    for (let i = 0; i <= 3; i++) {
      const a = k[2] + (k[3] - k[2]) * (i / 3);
      pts.push(new T.Vector3(k[0] + Math.cos(a) * cr, k[1] + Math.sin(a) * cr, 0));
    }
  }
  const curve = new T.CatmullRomCurve3(pts, true, 'centripetal');
  return new T.TubeGeometry(curve, 32, rad, 6, true);
}

function ensureChain(rt) {
  const T = rt.THREE;
  if (chainRoot && chainRoot.parent === rt.three.scene && !(glb.chain && linkMesh && !linkMesh.userData.glbChain)) return;
  if (chainRoot && chainRoot.parent) chainRoot.parent.remove(chainRoot);
  chainRoot = new T.Group();
  chainRoot.name = 'pathSealChain3d';
  ensureGlb();
  const iron = new T.MeshStandardMaterial({ color: 0x4a433c, roughness: 0.34, metalness: 0.92, emissive: 0x24140e, emissiveIntensity: 0.22 });
  const useGlb = !!glb.chain;
  linkMesh = new T.InstancedMesh(useGlb ? glb.chain.geo : linkGeometry(T), useGlb ? glb.chain.mat : iron, MAX_LINKS);
  linkMesh.userData.glbChain = useGlb;
  linkMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  linkMesh.frustumCulled = false;
  linkMesh.count = 0;
  const core = new T.MeshStandardMaterial({ color: 0xff5a28, emissive: 0xff3a14, emissiveIntensity: 2.6, roughness: 0.4, metalness: 0.2 });
  coreMesh = new T.InstancedMesh(new T.CylinderGeometry(0.026, 0.026, 0.46, 5), core, MAX_LINKS);
  coreMesh.frustumCulled = false;
  coreMesh.count = 0;
  bindMesh = new T.InstancedMesh(new T.TorusGeometry(0.26, 0.055, 6, 12), iron, 8);
  bindMesh.frustumCulled = false;
  bindMesh.count = 0;
  sparkMesh = new T.InstancedMesh(new T.OctahedronGeometry(0.035, 0), glowMat(T, 0xffb060, 0.9), 16);
  sparkMesh.frustumCulled = false;
  sparkMesh.count = 0;
  chainRoot.add(linkMesh, coreMesh, bindMesh, sparkMesh);
  rt.three.scene.add(chainRoot);
  _m.dummy = new T.Object3D();
}

function disposeChain(rt) {
  if (!chainRoot) return;
  if (chainRoot.parent) chainRoot.parent.remove(chainRoot);
  const sharedGeo = glb.chain && glb.chain.geo;
  const sharedMat = glb.chain && glb.chain.mat;
  chainRoot.traverse(function (o) {
    if (o.geometry && o.geometry !== sharedGeo) o.geometry.dispose();
    if (o.material && o.material !== sharedMat) o.material.dispose();
  });
  chainRoot = null;
  linkMesh = coreMesh = bindMesh = sparkMesh = null;
}

function catenary(a, b, u, sag) {
  const x = a.x + (b.x - a.x) * u;
  const z = a.z + (b.z - a.z) * u;
  const y = a.y + (b.y - a.y) * u - Math.sin(Math.PI * u) * sag;
  return { x: x, y: y, z: z };
}

const _basis = {};
function place(mesh, i, x, y, z, tx, ty, tz, twist, sx, sy, sz) {
  const d = _m.dummy;
  const V = d.position.constructor;
  if (!_basis.y) {
    _basis.t = new V(); _basis.side = new V(); _basis.up = new V(0, 1, 0); _basis.x = new V(); _basis.z = new V();
    _basis.m = new d.matrix.constructor();
  }
  d.position.set(x, y, z);
  _basis.t.set(tx, ty, tz);
  if (_basis.t.lengthSq() < 1e-8) _basis.t.set(0, 0, 1);
  _basis.t.normalize();
  _basis.side.crossVectors(_basis.up, _basis.t);
  if (_basis.side.lengthSq() < 1e-6) _basis.side.set(1, 0, 0);
  _basis.side.normalize();
  const vertical = twist > 0.2;
  if (vertical) _basis.x.copy(_basis.up);
  else _basis.x.copy(_basis.side);
  _basis.z.crossVectors(_basis.x, _basis.t).normalize();
  _basis.x.crossVectors(_basis.t, _basis.z).normalize();
  _basis.m.makeBasis(_basis.x, _basis.t, _basis.z);
  d.quaternion.setFromRotationMatrix(_basis.m);
  d.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
  d.updateMatrix();
  mesh.setMatrixAt(i, d.matrix);
}

function anchorOf(p) {
  const form = p.obj && p.obj.userData.sigPropForm;
  const y = form === 'brazier' ? 1.05 : form === 'crystal' ? 0.7 : form === 'knot' ? 0.62 : 1.15;
  return { x: p.x, y: y, z: p.z };
}

function propsOf(rt, tag) {
  const out = [];
  const zs = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < zs.length; i++) {
    const p = zs[i];
    if (p && p.isSigProp && p.alive && p.sigTag === tag && p.obj) out.push(p);
  }
  return out;
}

function syncChain(rt, props, t) {
  ensureChain(rt);
  let li = 0, ci = 0, bi = 0, si = 0;
  const pairs = [];
  for (let i = 0; i < props.length; i++) {
    const q = props[(i + 1) % props.length];
    if (props.length === 2 && i === 1) break;
    if (q && q !== props[i]) pairs.push([props[i], q]);
  }
  for (let c = 0; c < pairs.length; c++) {
    const A0 = anchorOf(pairs[c][0]);
    const B0 = anchorOf(pairs[c][1]);
    {
      const ux0 = (B0.x - A0.x), uz0 = (B0.z - A0.z), ul = Math.hypot(ux0, uz0) || 1;
      const ra = pairs[c][0].obj && pairs[c][0].obj.userData.pbrProp && pairs[c][0].obj.userData.pbrProp.userData.glb ? 1.5 : 0.6;
      const rb = pairs[c][1].obj && pairs[c][1].obj.userData.pbrProp && pairs[c][1].obj.userData.pbrProp.userData.glb ? 1.5 : 0.6;
      A0.x += ux0 / ul * ra; A0.z += uz0 / ul * ra;
      B0.x -= ux0 / ul * rb; B0.z -= uz0 / ul * rb;
      if (ra > 1) A0.y = 1.44;
      if (rb > 1) B0.y = 1.44;
    }
    const ddx = B0.x - A0.x, ddz = B0.z - A0.z, dl = Math.hypot(ddx, ddz) || 1;
    const ox = (-ddz / dl) * 0.85, oz = (ddx / dl) * 0.85;
    const A = { x: A0.x + ox, y: A0.y, z: A0.z + oz };
    const B = { x: B0.x + ox, y: B0.y, z: B0.z + oz };
    const dist = Math.hypot(B.x - A.x, B.z - A.z) || 1;
    const sag = Math.min(0.55, 0.18 + dist * 0.045);
    const n = Math.max(6, Math.min(22, Math.round(dist / 0.42)));
    for (let i = 0; i < n && li < MAX_LINKS; i++) {
      const u = (i + 0.5) / n;
      const p = catenary(A, B, u, sag);
      const p2 = catenary(A, B, Math.min(1, u + 0.02), sag);
      const twist = (i % 2) * Math.PI / 2;
      place(linkMesh, li++, p.x, p.y, p.z, p2.x - p.x, p2.y - p.y, p2.z - p.z, twist, 1, 1, 1);
      if (ci < MAX_LINKS) place(coreMesh, ci++, p.x, p.y, p.z, p2.x - p.x, p2.y - p.y, p2.z - p.z, 0, 1, 1, 1.6);
    }
    if (bi < 7) {
      place(bindMesh, bi++, A.x, A.y, A.z, B.x - A.x, 0, B.z - A.z, 0, 1, 1, 1);
      place(bindMesh, bi++, B.x, B.y, B.z, A.x - B.x, 0, A.z - B.z, 0, 1, 1, 1);
    }
    for (let k = 0; k < 4 && si < 16; k++) {
      const u = (t * 0.25 + k / 4 + c * 0.13) % 1;
      const p = catenary(A, B, u, sag);
      const bob = Math.sin(t * 6 + k) * 0.05;
      place(sparkMesh, si++, p.x, p.y + 0.08 + bob, p.z, 0, 1, 0, t + k, 1, 1, 1);
    }
  }
  linkMesh.count = li;
  coreMesh.count = ci;
  bindMesh.count = bi;
  sparkMesh.count = si;
  linkMesh.instanceMatrix.needsUpdate = true;
  coreMesh.instanceMatrix.needsUpdate = true;
  bindMesh.instanceMatrix.needsUpdate = true;
  sparkMesh.instanceMatrix.needsUpdate = true;
  chainRoot.visible = li > 0;
}

export function syncPathProp3d(rt) {
  if (!rt || !rt.three || !rt.three.scene || !rt.THREE || !rt.S) return;
  const b = rt.S.boss;
  const pg = b && b.pathG;
  const active = !!(b && b.alive && pg && !pg.done && pg.kind === 'single_stroke_link' && b.dg);
  if (!active) {
    if (chainRoot) disposeChain(rt);
    return;
  }
  const props = propsOf(rt, b.dg.tag);
  for (let i = 0; i < props.length; i++) upgradeProp(rt, props[i]);
  if (props.length < 2) {
    if (chainRoot) chainRoot.visible = false;
    return;
  }
  syncChain(rt, props, rt.S.elapsed || 0);
}

/* 보스전 시작 전에 GLB를 미리 받아 두어 기믹 시작 시 절차적 폴백이 보이지 않게 한다. */
if (typeof window !== 'undefined') setTimeout(ensureGlb, 1500);
