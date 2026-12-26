import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PBR_DIR = path.join(ROOT, 'v2/assets/pbr');

test('all 34 PBR WebP maps exist on disk and match pbrMaps.js manifest table', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  const re = /['"]((?:hero_|monsters\/|props\/)[^'"]+\.webp)['"]/g;
  const refs = [...src.matchAll(re)].map(m => m[1]);
  const uniq = [...new Set(refs)];
  assert.equal(uniq.length, 34, 'expected 34 unique PBR map references');
  for (const rel of uniq) {
    const full = path.join(PBR_DIR, rel);
    assert.ok(fs.existsSync(full), 'missing PBR asset: ' + rel);
    assert.ok(fs.statSync(full).size > 1024, 'empty/corrupt PBR asset: ' + rel);
  }
});

test('pbrMaps.js enforces flipY=false and THREE.NoColorSpace linear rule with cache', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  assert.ok(src.includes('tex.flipY = false;'), 'must enforce flipY = false');
  assert.ok(src.includes('tex.colorSpace = THREE.NoColorSpace;'), 'must enforce linear NoColorSpace');
  assert.ok(src.includes('mat.roughnessMap = tex;') && src.includes('mat.metalnessMap = tex;'), 'must bind GLTF MR map to roughnessMap & metalnessMap');
  assert.ok(src.includes('_texCache.has(relPath)'), 'must cache textures by relPath');
});

test('hero PBR binding leaves sword PBR and v616 cloak baseMap/uCloakMix untouched', () => {
  const heroSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  assert.ok(heroSrc.includes('bindPbrMapsToMaterial(phys, PBR_MAP_TABLE.hero)'), 'hero body must bind PBR maps');
  assert.ok(heroSrc.includes('phys.userData.baseMap = phys.map || null'), 'must preserve v616 baseMap');
  assert.ok(heroSrc.includes('mat.userData.uCloakMix'), 'must preserve v616 uCloakMix');
  const swordIdx = heroSrc.indexOf('if (isSword)');
  const elseIdx = heroSrc.indexOf('} else {', swordIdx);
  const swordBlock = heroSrc.slice(swordIdx, elseIdx);
  assert.equal(swordBlock.includes('bindPbrMapsToMaterial'), false, 'sword PBR must never be overwritten by body PBR');
});

test('bottom HUD dashLabel enforces flex-shrink:0 and nowrap for 5-stack ilseom', () => {
  const css = fs.readFileSync(path.join(ROOT, 'v2/css/ui-v4.css'), 'utf8');
  const idx = css.indexOf('#hud #dashLabel {');
  const block = css.slice(idx, css.indexOf('}', idx));
  assert.ok(block.includes('flex-shrink: 0'), 'dashLabel must have flex-shrink: 0');
  assert.ok(block.includes('white-space: nowrap'), 'dashLabel must have white-space: nowrap');
  assert.ok(block.includes('overflow: visible'), 'dashLabel must not clip to ellipsis');
});
