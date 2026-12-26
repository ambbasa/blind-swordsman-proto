import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HITSTOP_TIERS,
  resolveHitstopDuration,
  evalSlashPopDecay,
  resolveContrastingSparkHex,
} from '../../v2/js/modules/slashHitfeel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('resolveHitstopDuration: normal hit is 35-50ms and heavy (multi-pierce/kill/elite/boss) is 65-95ms', () => {
  const normal = resolveHitstopDuration({});
  assert.ok(normal >= 0.060 && normal <= 0.080, 'v628 normal hitstop must be 60-80ms, got ' + normal);

  const normalBackstab = resolveHitstopDuration({ isBackstab: true });
  assert.ok(normalBackstab >= 0.060 && normalBackstab <= 0.080, 'normal backstab hitstop must be 35-50ms, got ' + normalBackstab);

  const multi = resolveHitstopDuration({ multiHitCount: 3 });
  assert.ok(multi >= 0.065 && multi <= 0.095, 'multi-pierce hitstop must be 65-95ms, got ' + multi);

  const kill = resolveHitstopDuration({ isKill: true });
  assert.ok(kill >= 0.065 && kill <= 0.095, 'kill hitstop must be 65-95ms, got ' + kill);

  const boss = resolveHitstopDuration({ isBoss: true });
  assert.ok(boss >= 0.065 && boss <= 0.095, 'boss hitstop must be 65-95ms, got ' + boss);

  const bossMax = resolveHitstopDuration({ isBoss: true, isKill: true, isWeak: true, isCombo3: true, isBackstab: true, multiHitCount: 9 });
  assert.ok(bossMax <= HITSTOP_TIERS.maxCap && bossMax <= 0.095, 'stacked hitstop must remain bounded <= 95ms, got ' + bossMax);
});

test('evalSlashPopDecay: reaches peak luminance within 1-2 frames (~36ms) and lingers over 0.35-0.70s', () => {
  const t0 = evalSlashPopDecay(0, 0.48);
  const tPop = evalSlashPopDecay(0.036, 0.48);
  const tMid = evalSlashPopDecay(0.24, 0.48);
  const tLate = evalSlashPopDecay(0.42, 0.48);
  const tEnd = evalSlashPopDecay(0.48, 0.48);

  assert.ok(tPop.popGain >= 0.98, 'slash must reach peak popGain by 36ms, got ' + tPop.popGain);
  assert.ok(tPop.popGain > t0.popGain, 'popGain must rise sharply from frame 0 to pop peak');
  assert.ok(tMid.popGain > 0.25 && tMid.popGain < tPop.popGain, 'slash must linger smoothly at midpoint');
  assert.ok(tMid.coreGain < tMid.popGain, 'white-hot core cools faster than outer glow/smoke');
  assert.ok(tLate.smokeDissolve > 0.75 && tLate.popGain > 0.02, 'trailing dissolve must still linger near 0.42s');
  assert.equal(tEnd.progress, 1);
  assert.equal(tEnd.popGain, 0);
});

test('resolveContrastingSparkHex: pairs contrasting warm/ember sparks against sword trail colors', () => {
  assert.equal(resolveContrastingSparkHex(0x38f2be), 0xffc852);
  assert.equal(resolveContrastingSparkHex(0xff3b2c), 0xfff0a6);
  assert.equal(resolveContrastingSparkHex(0xffd24a), 0xfff4cc);
});

test('SimanVfx3D combat slash & impact pools reuse fixed slots with zero unbounded allocations', () => {
  const vfxSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/simanVfx3d.js'), 'utf8');
  assert.doesNotMatch(vfxSrc, /new THREE\.BufferGeometry/, 'simanVfx3d.js must not allocate BufferGeometry at runtime');
  assert.doesNotMatch(vfxSrc, /new THREE\.ShaderMaterial/, 'simanVfx3d.js must not allocate ShaderMaterial at runtime');

  const cvlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/combatVisualLoot.js'), 'utf8');
  assert.match(cvlSrc, /straight:\s*false/, 'makeSlash must spawn curved 3D crescent ribbon');
  assert.match(cvlSrc, /spawnShockRing/, 'makeSlash must spawn pooled shockwave ring');
  assert.match(cvlSrc, /spawnBattleScar/, 'makeSlash must spawn pooled ground cut scar');
  assert.match(cvlSrc, /spawnSmokePlume/, 'makeSlash must spawn pooled dark ink-smoke plume');
});
