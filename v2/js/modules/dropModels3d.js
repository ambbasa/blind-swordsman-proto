export const DROP_MODEL_BY_KIND = {
  coin: 'drop_coin',
  xp: 'drop_xp_orb', dashplus: 'drop_xp_orb',
  heal: 'drop_heal_gourd', herb: 'drop_heal_gourd',
  charm: 'drop_charm_scroll', bell: 'drop_charm_scroll',
  ice: 'drop_elem_crystal', fire: 'drop_elem_crystal', poison: 'drop_elem_crystal',
  magnet: 'drop_relic_orb', bang: 'drop_relic_orb'
};

export const CRYSTAL_TINT = {
  ice: { color: 0x3d6e82, emissive: 0x234b5c, intensity: 0.65 },
  fire: { color: 0x8c3b20, emissive: 0x6e2712, intensity: 0.72 },
  poison: { color: 0x346b4c, emissive: 0x1e4d33, intensity: 0.65 }
};

const DROP_SCALE = 1.0;
const HOVER = 0.1;

const templates = new Map();
const tintCache = new Map();
const pending = [];
let loadStarted = false;
let loaderPromise = null;
let THREE = null;

export function initDropModels(three) { THREE = three; }

function modelUrl(id) {
  return new URL('../../assets/models/drops/' + id + '.glb?v=v627', import.meta.url).href;
}

function tintedCrystal(base, kind) {
  const key = base.uuid + '|' + kind;
  let m = tintCache.get(key);
  if (!m) {
    m = base.clone();
    const tint = CRYSTAL_TINT[kind];
    m.color.setHex(tint.color);
    m.emissive.setHex(tint.emissive);
    m.emissiveIntensity = tint.intensity;
    m.userData.sharedMat = true;
    tintCache.set(key, m);
  }
  return m;
}

function prepareTemplate(id, scene) {
  const root = new THREE.Group();
  const model = scene;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  model.position.y -= box.min.y;
  model.traverse(function (o) {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    o.geometry.userData.sharedGeom = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < mats.length; i++) if (mats[i]) mats[i].userData.sharedMat = true;
  });
  root.add(model);
  root.scale.setScalar(DROP_SCALE);
  templates.set(id, root);
}

export function preloadDropModels() {
  if (loadStarted) return;
  loadStarted = true;
  const ids = new Set(Object.values(DROP_MODEL_BY_KIND));
  loaderPromise = import('../../vendor/addons/loaders/GLTFLoader.js').then(function (m) { return new m.GLTFLoader(); });
  ids.forEach(function (id) {
    loaderPromise.then(function (loader) { loader.load(modelUrl(id), function (gltf) {
      prepareTemplate(id, gltf.scene);
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i];
        if (!p.group.parent || !p.alive()) { pending.splice(i, 1); continue; }
        if (DROP_MODEL_BY_KIND[p.kind] === id) { pending.splice(i, 1); attach(p.group, p.kind); }
      }
    }, undefined, function () {}); });
  });
}

function attach(group, kind) {
  const tpl = templates.get(DROP_MODEL_BY_KIND[kind]);
  if (!tpl || group.userData.drop3d) return;
  const inst = tpl.clone(true);
  if (CRYSTAL_TINT[kind]) {
    inst.traverse(function (o) {
      if (o.isMesh && o.material && o.material.name === 'Mat_Crystal') o.material = tintedCrystal(o.material, kind);
    });
  }
  inst.userData.dropSpin = inst.children[0];
  group.add(inst);
  group.userData.drop3d = inst;
  const spr = group.userData.sprite;
  if (spr) spr.visible = false;
}

export function attachDropModel(group, kind, alive) {
  if (!group || !DROP_MODEL_BY_KIND[kind]) return;
  preloadDropModels();
  if (templates.has(DROP_MODEL_BY_KIND[kind])) attach(group, kind);
  else pending.push({ group: group, kind: kind, alive: alive || function () { return true; } });
}

export function tickDropModel(group, elapsed, seed, reduced) {
  const inst = group.userData.drop3d;
  if (!inst) return;
  const ph = elapsed * 2.4 + (seed || 0) * 1.7;
  inst.position.y = HOVER + (reduced ? 0 : 0.06 * Math.sin(ph));
  if (!reduced) inst.userData.dropSpin.rotation.y = elapsed * 1.1 + (seed || 0);
}
