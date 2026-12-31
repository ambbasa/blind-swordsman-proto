import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v713: glbboss.js 보스 PBR 머티리얼이 거칠기 편차·모서리 마모·하단 접지 AO를 주입한다', () => {
  const src = read('v2/js/glbboss.js');
  assert.match(src, /vPbrLocal/);
  assert.match(src, /#include <roughnessmap_fragment>/);
  assert.match(src, /pbrEdgeWear/);
  assert.match(src, /pbrCavityAO/);
  assert.match(src, /pbrFootGrime/);
});

test('v713: weapons3d.js 무기 PBR 머티리얼이 단조 금속 거칠기 편차·모서리 광택·금속성 대비를 주입한다', () => {
  const src = read('v2/js/weapons3d.js');
  assert.match(src, /#include <roughnessmap_fragment>/);
  assert.match(src, /#include <metalnessmap_fragment>/);
  assert.match(src, /wepGrain/);
  assert.match(src, /wepPatina/);
  assert.match(src, /wepEdgeF/);
});
