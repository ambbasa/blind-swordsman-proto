/* v652: 웹 성능 대수술(P0 4 + P1 2) 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v652 boss intro rim light never leaves or re-enters the scene', () => {
  const src = read('v2/js/modules/bossCinematic.js');
  assert.doesNotMatch(src, /scene\.add\(introRimLight\)/);
  assert.doesNotMatch(src, /new THREE\.PointLight/);  assert.doesNotMatch(src, /introRimLight\.parent\.remove\(/);
  assert.doesNotMatch(src, /\.remove\(introRimLight\)/);
  assert.match(src, /scene\.userData\.bossIntroRimLight/);
  const w = read('v2/js/modules/world3d.js');
  assert.match(w, /scene\.userData\.bossIntroRimLight = introRimLight;/);
});

test('v652 DRS runs during combat (!paused) and quality ladder is not blocked while playing', () => {
  const ml = read('v2/js/modules/mainLoop.js');
  assert.match(ml, /rt\.S\.playing && !rt\.S\.paused && rt\.three/);
  assert.doesNotMatch(ml, /rt\.S\.playing && rt\.S\.paused && rt\.three/);
  const w = read('v2/js/modules/world3d.js');
  const step = w.slice(w.indexOf('function stepQuality('), w.indexOf('function addEntityVisual('));
  assert.doesNotMatch(step, /if \(rt\.S && rt\.S\.playing\) return;/);
  const apply = w.slice(w.indexOf('function applyQuality('), w.indexOf('function stepQuality('));
  assert.match(apply, /if \(!combatNow && w\.moon && w\.moon\.castShadow !== shadows\)/);
  assert.match(apply, /if \(w\.moon && !combatNow\)/);
});

test('v652 postfx quality off bypasses EffectComposer', () => {
  const src = read('v2/js/modules/postfxStudio.js');
  assert.match(src, /if \(composer && q !== 'off'\) composer\.render\(dt\);\s*else renderer\.render\(scene, camera\);/);
});

test('v652 static shadow cache uses a dirty flag instead of per-frame traverse + id join', () => {
  const src = read('v2/js/modules/staticShadowCache.js');
  assert.doesNotMatch(src, /join\(','\)/);
  assert.match(src, /export function markStaticShadowDirty/);
  const render = src.slice(src.indexOf('shadowMap.render = function'));
  assert.match(render, /collectStatic\(\)/);
  assert.match(src, /if \(!dirty\) return cachedStatics;/);
  assert.match(read('v2/js/glbprops.js'), /markStaticShadowDirty\(\)/);
});

test('v652 cleave button no longer renders a separate 3D pass every frame', () => {
  const ml = read('v2/js/modules/mainLoop.js');
  assert.doesNotMatch(ml, /cleaveFlameHud\.render\(/);
  assert.match(ml, /cleaveFlameHud\.snapshot\(/);
  const wp = read('v2/js/weapons3d.js');
  assert.doesNotMatch(wp, /function render\(renderer, dt, chargePct/);
  assert.match(wp, /function snapshot\(renderer, wrapEl\)/);
  assert.match(read('v2/css/siman.css'), /\.cleave-flame-fill/);
  assert.match(read('v2/js/modules/world3d.js'), /renderer\.info\.autoReset = false;/);
});

test('v652 desktop DPR/backbuffer caps, MSAA off, and point light budget', () => {
  const w = read('v2/js/modules/world3d.js');
  assert.match(w, /antialias: false/);
  assert.match(w, /Math\.min\(window\.devicePixelRatio \|\| 1, 1\.5\)/);
  assert.match(w, /MAX_BACKBUFFER_PX = 2100000/);
  const pool = /maxLights: rt\.fxQ === 'high' \? (\d+) : (\d+)/.exec(w);
  const scenery = /for \(let si = 0; si < (\d+); si\+\+\)/.exec(w);
  assert.ok(pool && scenery);
  const intro = /bossIntroRimLight/.test(w) ? 1 : 0;
  assert.ok(Number(pool[1]) + Number(scenery[1]) + intro <= 6, 'persistent point lights exceed 6');
  const chunks = read('v2/js/inkchunks.js');
  assert.doesNotMatch(chunks, /group\.add\(heroLight\)/);
  assert.match(chunks, /if \(!_isMob && rimLight\.intensity > 0\) group\.add\(rimLight\)/);
});

test('v652 repeated static props are instanced and keep brazier flames/lights', () => {
  const src = read('v2/js/glbprops.js');
  assert.match(src, /new THREE\.InstancedMesh\(/);
  const branch = src.slice(src.indexOf('if (canInstance(slot))'), src.indexOf('v629: 화로'));
  assert.doesNotMatch(branch, /return;\s*\}\s*const isFloating/);
});

test('v652 cache version is bumped everywhere', () => {
  assert.match(read('v2/sw.js'), /siman-v665/);
});
