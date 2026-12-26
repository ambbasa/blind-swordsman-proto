import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveSlashSyncProfile,
  evalForwardCrescentFrame,
  KILL_IMPACT_CONFIG,
  applyKillSlowMo,
} from '../../v2/js/modules/slashHitfeel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('3-hit combo profile differentiates Hit 1 horizontal L->R, Hit 2 diagonal R->L, Hit 3 wide arc + double lightning while preserving forward apex', () => {
  const s1 = resolveSlashSyncProfile('hline', 1, 4.2);
  const s2 = resolveSlashSyncProfile('hline', 2, 4.2);
  const s3 = resolveSlashSyncProfile('hline', 3, 4.2);

  assert.equal(s1.comboIndex, 1);
  assert.equal(s2.comboIndex, 2);
  assert.equal(s3.comboIndex, 3);
  assert.equal(s1.side, 1);
  assert.equal(s2.side, -1);
  assert.equal(s3.side, 1);
  assert.ok(s2.tiltY > s1.tiltY + 0.25, 'Hit 2 diagonal slash must have steeper tiltY than Hit 1 horizontal');
  assert.ok(s3.sweepRad > s1.sweepRad + 0.4, 'Hit 3 must widen forward crescent sweep');
  assert.ok(s3.radiusMul > s1.radiusMul, 'Hit 3 must expand crescent radius');
  assert.equal(s1.doubleLightning, false);
  assert.equal(s2.doubleLightning, false);
  assert.equal(s3.doubleLightning, true, 'Hit 3 must trigger double lightning arc');

  for (const s of [s1, s2, s3]) {
    assert.ok(s.lingerDur >= 0.42 && s.lingerDur <= 0.50, 'lingerDur must be within 0.42~0.50s');
    const f = evalForwardCrescentFrame({ x: -1.5, z: 0.5 }, { x: 2.5, z: -1.5 }, { side: s.side, sweepRad: s.sweepRad });
    const dot = f.ux * f.midDirX + f.uz * f.midDirZ;
    assert.ok(dot > 0.999, 'all 3 combo hits must keep crescent leading edge facing forward');
  }
});

test('applyKillSlowMo triggers 0.07s micro slow-motion and respects reducedMotion', () => {
  assert.equal(KILL_IMPACT_CONFIG.slowMoDur, 0.07);
  assert.equal(KILL_IMPACT_CONFIG.inkSplatterSlots, 12);

  const S = { slowMul: 1, slowMulT: 0 };
  assert.equal(applyKillSlowMo(S, false), true);
  assert.equal(S.slowMulT, 0.07);
  assert.ok(S.slowMul > 0 && S.slowMul < 0.5);

  const S2 = { slowMul: 1, slowMulT: 0 };
  assert.equal(applyKillSlowMo(S2, true), false);
  assert.equal(S2.slowMulT, 0);
});

test('double lingering ink-smoke ribbon and 12-slot ground ink splatter pool are pre-allocated and zero-GC', () => {
  const decalsSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/groundDecalPools.js'), 'utf8');
  assert.ok(decalsSrc.includes('export const INK_SPLATTER_SLOTS = 12'), 'must fix ink splatter pool to 12 slots');
  assert.ok(decalsSrc.includes('polygonOffset: true'), 'decals and contact shadows must set polygonOffset');
  assert.ok(decalsSrc.includes('InstancedMesh'), 'prop contact shadows must use InstancedMesh');

  const poolsSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/simanVfxPools.js'), 'utf8');
  assert.ok(poolsSrc.includes('SLASH_INK_VERT'), 'ink lingering ribbon must use SLASH_INK_VERT');
  assert.ok(poolsSrc.includes('createInkSplatterPool'), 'simanVfxPools must initialize ink splatter pool');

  const vfxSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/simanVfx3d.js'), 'utf8');
  assert.ok(vfxSrc.includes('slot.inkDur'), 'slash slots must track independent lingering inkDur');
  assert.ok(vfxSrc.includes('spawnInkSplatter('), 'SimanVfx3D must expose spawnInkSplatter');
});

test('inklights.js wet-stone shader adds stone slab joints, crevice moss, and 2-layer raindrop ripples', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/inklights.js'), 'utf8');
  assert.ok(src.includes('_gRippleLayer'), 'must define lightweight raindrop ripple helper');
  assert.ok(src.includes('jointMask'), 'must compute staggered stone slab joints');
  assert.ok(src.includes('mossMask'), 'must compute crevice damp moss');
  assert.ok(src.includes('rainRip'), 'must apply raindrop ripples on wet puddles');
});

test('glbboss.js 2-frame enemy hit flash does not affect glbhero.js clean PBR rim removal', () => {
  const bossSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8');
  assert.ok(bossSrc.includes('uHitFlash'), 'glbboss must bind uHitFlash uniform');
  assert.ok(bossSrc.includes('0.036'), 'enemy hit flash must use ~2-frame (0.036s) duration');

  const heroSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  assert.equal(heroSrc.includes('uHitFlash'), false, 'enemy hit flash must not touch hero material');
  assert.ok(heroSrc.includes('uRimAmt'), 'v619 hero rim control must remain intact');
});
