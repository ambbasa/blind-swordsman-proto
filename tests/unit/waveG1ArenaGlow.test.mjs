/* tests/unit/waveG1ArenaGlow.test.mjs — Wave G1 (v559) 전 스테이지 시야 개방, 화로/등롱 실물 화염·온광 풀, 석판 베벨 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave G1 + v629 (glbprops.js): 3D multi-layer flame meshes, inner cores & warm floor light pools aligned to prop slots', () => {
  const src = read('v2/js/glbprops.js');
  assert.doesNotMatch(src, /function getFireSpriteMat\(\)/);
  assert.match(src, /function getFlame3dAssets\(\)/);
  assert.match(src, /function getFirePoolMat\(\)/);
  assert.match(src, /scenery-flame-/);
  assert.match(src, /scenery-flame-tongue-/);
  assert.match(src, /scenery-firepool-/);
});

test('Wave G1 (cardstock.js, world3d.js, inkwash.js, inkchunks.js): opened-up courtyard visibility without tight flashlight circle', () => {
  const cs = read('v2/js/cardstock.js');
  assert.match(cs, /Vector4\(15\.0, 24\.0, 38\.0, 0\)/);
  assert.match(cs, /Vector4\(0\.28, 0\.56, 0, 1\)/);
  const w3 = read('v2/js/modules/world3d.js');
  assert.match(w3, /post: 0\.22/);
  const iw = read('v2/js/inkwash.js');
  assert.match(iw, /smoothstep\(\s*0\.30,\s*0\.68,\s*length\(\s*dv\s*\)\s*\)/);
  const ic = read('v2/js/inkchunks.js');
  assert.match(ic, /new THREE\.PointLight\(0xffaa4c, 0\.0, 26\.0, 1\.25\)/);
});

test('Wave G2 (inklights.js): 5-biome ground shader (staggered stone/street vs organic forest/snow/river, +0 draw calls)', () => {
  const il = read('v2/js/inklights.js');
  assert.match(il, /if \(uGroundMode < 1\.5\)/);
  assert.match(il, /else if \(uGroundMode < 2\.5\)/);
  assert.match(il, /else if \(uGroundMode < 3\.5\)/);
  assert.match(il, /float puddle =/);
  assert.match(il, /mossMask/);
  assert.match(il, /snowTint/);
  assert.match(il, /waterSpec/);
});
