/* tests/unit/waveF1AlderfordBloomDepth.test.mjs — Wave F1 (v557) Alderford 1단계 선택적 블룸 & 3-Plane 명도 계층 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave F1 (inkwash.js): single-pass 8-tap selective HDR bloom (0 extra FBO/draw calls, HUD excluded)', () => {
  const src = read('v2/js/inkwash.js');
  assert.match(src, /vec3 selectiveBloom\(\s*vec2 uv,\s*vec2 px\s*\)/);
  assert.match(src, /selectiveBloom\(uv,\s*px\)\s*\*\s*0\.52\s*\*\s*\(1\.0 - cleanMask\)/);
});

test('Wave F1 (inkwash.js): Alderford 3-plane value hierarchy (foreground frame + upper horizon lift + asymmetric top fog)', () => {
  const src = read('v2/js/inkwash.js');
  assert.match(src, /dv\.y > 0\.0 \? 0\.86 : 1\.22/);
  assert.match(src, /float _fgFrame = 1\.0 - smoothstep\(0\.0, 0\.17, vUv\.y\)/);
  assert.match(src, /float _bgLift = smoothstep\(0\.66, 0\.98, vUv\.y\)/);
});

test('Wave F1 (inkchunks.js): universal all-stage landmark backlight with Act 1-4 palette & zero-GC breathing', () => {
  const src = read('v2/js/inkchunks.js');
  assert.match(src, /_landmarkCol\s*=\s*\[0xff9a38,\s*0x8ad4ff,\s*0xff5a32,\s*0x72e6cc\]/);
  assert.match(src, /if \(!altarLight\)/);
  assert.match(src, /if \(altarLight\) altarLight\.intensity = altarBaseInt \* \(0\.92 \+ 0\.08 \* Math\.sin\(_tt \* 1\.8\)\)/);
});
