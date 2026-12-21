/* tests/unit/waveEAllStageAdditive.test.mjs — Wave E/F2/H2 (v555~v562) 전 스테이지 공통 역방향 추가 레이어 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Layer 1 (inklights.js): universal stone-grain micro-specular & ARM crevice AO with 0 extra draw calls', () => {
  const src = read('v2/js/inklights.js');
  assert.match(src, /creviceAo\s*=\s*mix\(0\.76,\s*1\.0/);
  assert.match(src, /microWet\s*=\s*smoothstep\(0\.46,\s*0\.88,/);
  assert.match(src, /uGroundMode/);
  assert.match(src, /uGroundTime/);
  assert.match(src, /wetSpec\s*=\s*pow\(max\(hVec\.y,\s*0\.0\),\s*30\.0\)\s*\*\s*microWet/);
});

test('Layer 2 (glbprops.js): universal prop ground-contact AO, chalk compression & upper moonlight rim shader', () => {
  const src = read('v2/js/glbprops.js');
  assert.match(src, /prop-diorama-v555/);
  assert.match(src, /_gAo\s*=\s*mix\(0\.54,\s*1\.0,\s*smoothstep\(0\.0,\s*0\.85/);
  assert.match(src, /_chalkMask\s*=/);
  assert.match(src, /_pRim\s*=\s*smoothstep\(0\.32,\s*0\.85/);
});

test('Layer 3 (inkwash.js): universal split-toning & S-curve micro-contrast preserving ink wash', () => {
  const src = read('v2/js/inkwash.js');
  assert.match(src, /Wave E \(v555\)/);
  assert.match(src, /_sCurve\s*=\s*outc \* outc/);
  assert.match(src, /softNeutral\s*=/);
  assert.match(src, /flatLumAtten\s*=/);
});

test('Layer 4 (glbhero.js): universal hero sword blade focal emissive & all-around silhouette rim', () => {
  const src = read('v2/js/glbhero.js');
  assert.match(src, /0x187864[\s\S]*?0x7c1424[\s\S]*?0x2c4858/);
  assert.match(src, /emissiveIntensity\s*=\s*\(isJadeBlade \|\| isCrimsonBlade\) \? 0\.68 : 0\.56/);
  assert.match(src, /uToonRimPow = \{ value: 0\.68 \}/);
  assert.match(src, /pow\(fres, 1\.8\) \* \(0\.38 \+ 0\.62 \* rimSide\)/);
});

test('Layer 5 (inkchunks.js) & sw.js: 1-draw-call delicate act motes (zero GC, clean dispose) & no-cache HTML/JS fetch', () => {
  const chunks = read('v2/js/inkchunks.js');
  assert.match(chunks, /motePal\s*=\s*\[0xffaa44,\s*0xb8ecff,\s*0xff5838,\s*0x9ee8dc\]/);
  assert.match(chunks, /OctahedronGeometry\(0\.068,\s*0\)/);
  assert.match(chunks, /opacity:\s*0\.66/);
  assert.match(chunks, /new THREE\.InstancedMesh\(moteGeo,\s*moteMat,\s*MOTE_N\)/);
  assert.match(chunks, /moteGeo\.dispose\(\);\s*moteMat\.dispose\(\);/);

  const sw = read('v2/sw.js');
  assert.match(sw, /fetch\(req,\s*\{\s*cache:\s*'no-cache'\s*\}\)/);
});
