import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PBR_DIR = path.join(ROOT, 'v2/assets/pbr');

test('all 30 referenced PBR WebP maps exist on disk and match pbrMaps.js manifest table', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  const re = /['"]((?:hero_|monsters\/|props\/|weapons\/)[^'"]+\.webp)['"]/g;
  const refs = [...src.matchAll(re)].map(m => m[1]);
  const uniq = [...new Set(refs)];
  assert.equal(uniq.length, 158, 'expected 158 unique PBR map references (hero 2 + monsters 8 + props 80 + weapons 68)');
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

test('hero shader removes jade-teal/blue rim coating, zeros lobby preview rim, and softens skin normal', () => {
  const heroSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  const pbrSrc = fs.readFileSync(path.join(ROOT, 'v2/js/pbrMaps.js'), 'utf8');
  const lpSrc = fs.readFileSync(path.join(ROOT, 'v2/js/lobbyPreview3d.js'), 'utf8');
  assert.equal(heroSrc.includes('vec3(0.36, 0.78, 0.72)'), false, 'jade-teal body rim must be removed');
  assert.equal(heroSrc.includes('vec3(0.48, 0.68, 0.78)'), false, 'blue head rim must be removed');
  assert.ok(heroSrc.includes('uRimAmt = { value: isPreview ? 0.0 : 0.11 }'), 'lobby preview rim must be 0 and combat rim <= 0.12');
  assert.ok(heroSrc.includes('vec3(0.78, 0.82, 0.88)'), 'combat rim must use neutral moonlight white-gray');
  assert.ok(heroSrc.includes('), 4.2)'), 'combat rim exponent must be thin (>= 4.2)');
  assert.ok(heroSrc.includes('(1.0 - isSkin)'), 'combat rim must exclude skin');
  assert.ok(heroSrc.includes('mix(normal, nonPerturbedNormal, isSkin * 0.75)'), 'skin normal map weave must be softened toward geometryNormal');
  const nsMatch = pbrSrc.match(/hero:\s*Object\.freeze\(\{[\s\S]*?normalScale:\s*([0-9.]+)/);
  assert.ok(nsMatch, 'hero normalScale must be defined in PBR_MAP_TABLE');
  const ns = Number(nsMatch[1]);
  assert.ok(ns >= 0.42 && ns <= 0.48, 'hero normalScale must be in 0.42..0.48, got ' + ns);
  assert.ok(lpSrc.includes('makeHeroGlb(2.25, { preview: true })'), 'lobby preview must pass preview: true');
  assert.ok(lpSrc.includes('makeHeroGlb(2.2, { preview: true })'), 'codex preview must pass preview: true');
});
