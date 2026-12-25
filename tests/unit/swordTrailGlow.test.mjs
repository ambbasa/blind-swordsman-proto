import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent(
  'const THREE_URL = ' + JSON.stringify(THREE_URL) + ';' +
  'export async function resolve(spec, ctx, next) {' +
  '  if (spec === "three") return { url: THREE_URL, shortCircuit: true };' +
  '  try { return await next(spec, ctx); } catch (e) {' +
  '    if (spec.startsWith(".") && spec.includes("?")) return next(spec.split("?")[0], ctx);' +
  '    throw e;' +
  '  }' +
  '}'
));

globalThis.self = globalThis;
globalThis.Image = class { constructor() { this.height = 1; } set src(v) { queueMicrotask(() => this.onload && this.onload()); } };
const nativeFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => {
  const u = typeof url === 'string' ? url : (url.url || String(url));
  if (u.startsWith('file:')) {
    const buf = fs.readFileSync(fileURLToPath(u.split('?')[0]));
    return Promise.resolve(new Response(buf));
  }
  return nativeFetch(url, opts);
};
globalThis.ProgressEvent = globalThis.ProgressEvent || class ProgressEvent {};
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

const THREE = await import(THREE_URL);
const weapons = await import(pathToFileURL(path.join(ROOT, 'v2/js/weapons3d.js')).href);
const { applyHeroGlbSwordTrail } = await import(pathToFileURL(path.join(ROOT, 'v2/js/glbhero.js')).href);

const hex = (c) => c.getHex();

async function heroDao() {
  await weapons.preloadWeaponGlb('hero_jade_dao');
  const scene = new THREE.Scene();
  const hand = new THREE.Bone();
  hand.name = 'hand_r';
  scene.add(hand);
  const swordMeshes = [];
  weapons.attachHeroGreatDao3D(scene, swordMeshes, []);
  assert.ok(swordMeshes.length > 0, 'hero_jade_dao meshes must attach');
  return { swordMeshes };
}

const G = await heroDao();
const mats = G.swordMeshes.map((m) => m.material);
for (const m of mats) {
  assert.equal(hex(m.userData.baseEmissive), 0x000000, 'mapped jade dao baseEmissive must be black');
  assert.equal(m.userData.baseEmissiveInt, 0, 'jade dao base emissiveIntensity must be 0');
}
const jadeFlow = mats.map((m) => hex(m.userData.baseFlowCol));
assert.ok(jadeFlow.every((h) => h === 0x46f0d0), 'jade dao base flow color must be the jade default');

for (const trailHex of [0xff4c3b, 0xffcf54]) {
  applyHeroGlbSwordTrail(G, trailHex, trailHex, trailHex);
  for (const m of mats) {
    assert.ok(m.emissiveIntensity <= 0.3, 'non-default trail must not overdrive whole-sword emissive, got ' + m.emissiveIntensity);
    assert.equal(hex(m.emissive), 0x000000, 'non-default trail must keep sword emissive black');
    assert.equal(hex(m.userData.uFlowCol.value), trailHex, 'non-default trail must tint uFlowCol');
  }
}

applyHeroGlbSwordTrail(G, null, null, null);
mats.forEach((m, i) => {
  assert.equal(m.emissiveIntensity, 0, 'default trail must restore emissiveIntensity');
  assert.equal(hex(m.emissive), 0x000000, 'default trail must restore emissive');
  assert.equal(hex(m.userData.uFlowCol.value), jadeFlow[i], 'default trail must restore jade uFlowCol');
});

async function monsterMats(species) {
  await weapons.preloadWeaponsForSpecies(species);
  const scene = new THREE.Scene();
  for (const n of ['hand_r', 'hand_l']) { const b = new THREE.Bone(); b.name = n; scene.add(b); }
  const fx = weapons.attachMonsterWeapon3D(scene, species, 1.8, 1);
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh && /^Weapon_/.test(o.name)) meshes.push(o); });
  assert.ok(meshes.length > 0, species + ' weapon meshes must attach');
  return meshes.map((m) => m.material);
}

for (const [species, intensity] of [['cheonyeo_ghost', 0.85], ['jeoseung_boss', 0.72]]) {
  for (const m of await monsterMats(species)) {
    if (!m.map) continue;
    assert.equal(hex(m.emissive), 0xffffff, species + ' mapped glow emissive must stay white');
    assert.equal(m.emissiveIntensity, intensity, species + ' glow intensity must stay ' + intensity);
    assert.ok(m.emissiveMap, species + ' must keep its emissive map');
  }
}
console.log('swordTrailGlow ok');
