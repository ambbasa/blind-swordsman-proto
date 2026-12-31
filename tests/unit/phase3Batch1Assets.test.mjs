import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EMBEDDED_MOBS = ['changgui_zombie', 'baekgol_skeleton', 'bulgasari_charger', 'dalgyalgwishin'];
const EXTERNAL_MOBS = ['cheonyeo_ghost', 'gwibul_bomber', 'imugi_kin', 'jangsanbeom', 'jangseung_stone', 'mudang_wraith', 'samjoko', 'susal_ghost'];

function glbJson(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  assert.equal(buf.readUInt32LE(0), 0x46546c67, rel + ': GLB magic');
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
}

test('Phase 3 B1 monsters embed albedo/normal/MR/emissive and keep the 5 animation clips', () => {
  for (const id of EMBEDDED_MOBS) {
    const g = glbJson('v2/assets/models/monsters/' + id + '.glb');
    assert.equal(g.images.length, 4, id + ': expected 4 embedded textures');
    for (const m of g.materials) {
      assert.ok(m.pbrMetallicRoughness.baseColorTexture, id + ': albedo');
      assert.ok(m.normalTexture, id + ': normal');
      assert.ok(m.pbrMetallicRoughness.metallicRoughnessTexture, id + ': MR');
      assert.ok(m.emissiveTexture, id + ': emissive');
    }
    assert.deepEqual(g.animations.map(a => a.name).sort(), ['Attack', 'Die', 'Hit', 'Idle', 'Walk'], id + ': clips');
    assert.equal(g.skins.length, 1, id + ': skin');
  }
});

test('Phase 3 B1 weapons embed 4 PBR maps', () => {
  for (const id of ['cheonyeo_flame', 'mudang_bell']) {
    const g = glbJson('v2/assets/models/weapons/' + id + '.glb');
    const m = g.materials[0];
    assert.equal(g.images.length, 4, id + ': expected 4 embedded textures');
    assert.ok(m.normalTexture && m.emissiveTexture && m.pbrMetallicRoughness.metallicRoughnessTexture, id + ': PBR maps');
  }
});

test('external monster MR override skips the 4 embedded-PBR mobs and keeps the other 8', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  const start = src.indexOf('monsters: Object.freeze({');
  const block = src.slice(start, src.indexOf('props: Object.freeze({', start));
  const keys = [...block.matchAll(/^\s+([a-z_]+): Object\.freeze/gm)].map(m => m[1]).sort();
  assert.deepEqual(keys, [...EXTERNAL_MOBS].sort());
  for (const id of EMBEDDED_MOBS) assert.equal(src.includes('monsters/' + id + '_mr.webp'), false, id + ' must not load external MR');
  for (const id of EXTERNAL_MOBS) assert.ok(src.includes("'monsters/" + id + "_mr.webp'"), id + ' keeps external MR');
});

test('bindPbrMapsToMaterial never replaces MR maps already embedded in a material', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  assert.ok(src.includes('if (entry.mr && !mat.roughnessMap && !mat.metalnessMap) {'), 'MR override must skip materials with embedded MR');
});

test('glbboss keeps embedded emissive and hit-flash uniforms on monster PBR materials', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8');
  assert.ok(src.includes('pbrMat.emissiveMap = srcMat.emissiveMap;'));
  assert.ok(src.includes('pbrMat.userData.uHitFlash = { value: 0.0 };'));
  assert.ok(src.includes('if (PBR_MAP_TABLE.monsters[ck]) bindPbrMapsToMaterial(pbrMat, PBR_MAP_TABLE.monsters[ck]);'));
});

test('monster PBR has no fresnel rim coating, low env reflection and no default emissive wash', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(src.includes('mRimF'), false, 'mob fresnel rim coating must be removed');
  assert.equal(src.includes('0x2b3946'), false, 'default mob emissive wash must be removed');
  const env = src.match(/pbrMat\.envMapIntensity = bossSp \? ([\d.]+) : ([\d.]+);/);
  assert.ok(env, 'envMapIntensity assignment');
  assert.ok(Number(env[1]) <= 0.85 && Number(env[2]) <= 0.85, 'envMapIntensity must be <= 0.85');
  assert.ok(src.includes('} else if (!bossSp) {\n          pbrMat.emissive = new THREE.Color(0x000000);\n          pbrMat.emissiveIntensity = 0.0;'));
  assert.ok(src.includes('totalEmissiveRadiance += vec3(1.0, 0.97, 0.90) * uHitFlash'), 'hit flash must stay');
});
