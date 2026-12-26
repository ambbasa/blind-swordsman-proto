import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSlashSyncProfile, evalForwardCrescentFrame } from '../../v2/js/modules/slashHitfeel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('resolveSlashSyncProfile alternates forehand/backhand clip & 3D twist roll deterministically', () => {
  const s1 = resolveSlashSyncProfile('hline', 1, 4.2);
  const s2 = resolveSlashSyncProfile('hline', 2, 4.2);
  assert.equal(s1.clipKey, 'slash');
  assert.equal(s2.clipKey, 'slash2');
  assert.equal(s1.side, -s2.side);
  assert.ok(s1.roll0 * s1.roll1 < 0, '3D crescent must twist across sweep');
  assert.ok(s1.startTimeOffset > 0 && s2.startTimeOffset > 0, 'must snap past idle windup');

  const v = resolveSlashSyncProfile('vline', 1, 5.0);
  assert.ok(v.tiltY > s1.tiltY, 'vertical cleave has steeper tiltY');
  assert.ok(v.arcLift > s1.arcLift, 'vertical cleave has higher 3D arcLift');
});

test('inklights.js wet-stone shader defines cool moonlight, warm brazier pools, and low mist uniforms', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/inklights.js'), 'utf8');
  for (const key of ['uMoonDir', 'uMoonCol', 'uWarmCol', 'uWarmPool0', 'uWarmPool3', 'uLowMistCol', 'uLowMistAmt']) {
    assert.ok(src.includes(key), 'missing uniform ' + key);
  }
});

test('spawnSlashRibbon and mainLoop warm-pool sync perform zero per-frame THREE allocations', () => {
  const vfxSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/simanVfx3d.js'), 'utf8');
  const start = vfxSrc.indexOf('spawnSlashRibbon(');
  const end = vfxSrc.indexOf('spawnDebris(', start);
  const body = vfxSrc.slice(start, end);
  assert.equal(/news+THREE./.test(body), false, 'spawnSlashRibbon must not allocate THREE objects');

  const mlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/mainLoop.js'), 'utf8');
  const wStart = mlSrc.indexOf("uWarmPool' + wi");
  const wSlice = mlSrc.slice(Math.max(0, wStart - 200), wStart + 600);
  assert.equal(/news+THREE./.test(wSlice), false, 'warm light pool sync must not allocate THREE objects');
});

test('evalForwardCrescentFrame aims crescent leading edge forward along dash heading and flips only swing direction on side invert', () => {
  const from = { x: -2.0, z: 1.0 };
  const to = { x: 2.0, z: -1.0 };
  const fPos = evalForwardCrescentFrame(from, to, { side: 1 });
  const fNeg = evalForwardCrescentFrame(from, to, { side: -1 });

  const dotPos = fPos.ux * fPos.midDirX + fPos.uz * fPos.midDirZ;
  const dotNeg = fNeg.ux * fNeg.midDirX + fNeg.uz * fNeg.midDirZ;
  assert.ok(dotPos > 0.999, 'side=+1 crescent apex must point straight forward along dash dir');
  assert.ok(dotNeg > 0.999, 'side=-1 crescent apex must still point straight forward along dash dir');

  assert.ok(Math.abs(fPos.a0 - fNeg.a1) < 1e-6 && Math.abs(fPos.a1 - fNeg.a0) < 1e-6, 'inverting side must only reverse start<->end swing direction');
  assert.ok(fPos.sweepRad > 2.2 && fPos.sweepRad < 2.8, 'sweep angle must form a 130-155 deg forward fan');
});
