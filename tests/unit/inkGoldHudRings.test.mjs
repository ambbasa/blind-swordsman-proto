import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v668: 영웅 발밑 기력 호 셰이더가 수묵 후광·붓선 노이즈·금박 첨단 하이라이트를 포함한다', () => {
  const src = read('v2/js/modules/bossCombatVfxP2.js');
  assert.match(src, /uniform float uProgress;/);
  assert.match(src, /uniform float uLow;/);
  assert.match(src, /float inkHalo =/);
  assert.match(src, /float goldHair =/);
  assert.match(src, /float tipGlow =/);
});

test('v668: 색약 대응 바닥 표식(ANSWER_GLYPH_FRAG)이 수묵 외곽·이중 세공선·붓결 노이즈를 포함한다', () => {
  const src = read('v2/js/modules/bossTelegraph3d.js');
  const idx = src.indexOf('export const ANSWER_GLYPH_FRAG');
  assert.ok(idx > 0);
  const block = src.slice(idx, idx + 1800);
  assert.match(block, /NOISE_GLSL/);
  assert.match(block, /float inkRim =/);
  assert.match(block, /float filigree =/);
  assert.match(block, /sdCircle/);
  assert.match(block, /sdTriangle/);
  assert.match(block, /sdDiamond/);
});
