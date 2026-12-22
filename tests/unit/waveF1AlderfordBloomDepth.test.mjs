/* tests/unit/waveF1AlderfordBloomDepth.test.mjs — Wave F1/F2 (v557~v558) + Wave H2/H3 (v561~v562) 선택적 블룸 & 명도 계층 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave F2 + Wave H2/H3 (inkwash.js): noise-free tight 8-tap selective HDR bloom + filmic highlight shoulder (0 extra FBO/draw calls, HUD excluded)', () => {
  const src = read('v2/js/inkwash.js');
  assert.match(src, /vec3 selectiveBloom\(\s*vec2 uv,\s*vec2 px\s*\)/);
  assert.match(src, /float rad = \( i == 0 \|\| i == 2 \|\| i == 4 \|\| i == 6 \) \? 1\.8 : 2\.6;/);
  assert.match(src, /selectiveBloom\(uv,\s*px\)\s*\*\s*0\.32\s*\*\s*\(1\.0 - cleanMask\)/);
  assert.match(src, /outc \/ \(1\.0 \+ max\(outc - 0\.74, 0\.0\) \* 0\.72\)/);
});

test('Wave F2 (inkwash.js): foreground framing & asymmetric top fog without gray top wash', () => {
  const src = read('v2/js/inkwash.js');
  assert.match(src, /dv\.y > 0\.0 \? 0\.86 : 1\.22/);
  assert.match(src, /float _fgFrame = 1\.0 - smoothstep\(0\.0, 0\.14, vUv\.y\)/);
  assert.doesNotMatch(src, /_bgLift/);
});

test('Wave F1 (inkchunks.js): universal all-stage landmark backlight with Act 1-4 palette & zero-GC breathing', () => {
  const src = read('v2/js/inkchunks.js');
  assert.match(src, /_landmarkCol\s*=\s*\[0xff9a38,\s*0x8ad4ff,\s*0xff5a32,\s*0x72e6cc\]/);
  assert.match(src, /if \(!altarLight\)/);
  assert.match(src, /if \(altarLight\) altarLight\.intensity = altarBaseInt \* \(0\.92 \+ 0\.08 \* Math\.sin\(_tt \* 1\.8\)\)/);
});
