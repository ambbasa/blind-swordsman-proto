import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8');
const artSrc = fs.readFileSync(path.join(ROOT, 'v2/js/art.js'), 'utf8');

test('v631 mob coating: flat neon MOB_EMISSIVE table is removed from glbboss.js', () => {
  assert.equal(/MOB_EMISSIVE/.test(glbSrc), false, 'MOB_EMISSIVE flat solid coating must not exist');
  for (const hex of ['0x68d8ff', '0x42d8b8', '0x4cb4d8', '0xff6a28', '0xc068ff', '0xffb83c']) {
    assert.equal(new RegExp(hex, 'i').test(glbSrc), false, 'flat mob coating hex ' + hex + ' must not return');
  }
  assert.ok(
    glbSrc.includes('else if (!bossSp) {') && glbSrc.includes('pbrMat.emissiveIntensity = 0.0;'),
    'non-boss mobs without emissiveMap must default to 0.0 emissive intensity'
  );
});

test('v631 status tint: multiplicative STATUS_TINT stays subtle so textures remain readable', () => {
  const m = artSrc.match(/const STATUS_TINT\s*=\s*(\{[^;]+\});/);
  assert.ok(m, 'STATUS_TINT must exist in v2/js/art.js');
  const nums = m[1].match(/[\d.]+/g).map(Number);
  assert.ok(nums.length === 12, 'STATUS_TINT should have 4 RGB triplets');
  for (const v of nums) {
    assert.ok(v >= 0.72 && v <= 1.25, 'STATUS_TINT channel ' + v + ' must stay in [0.72, 1.25] to avoid solid-paint wash');
  }
});
