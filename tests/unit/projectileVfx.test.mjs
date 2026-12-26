import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const THREE = await import(pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href);
const { buildShotTailGeometry, buildShotCrescentGeometry } = await import(
  pathToFileURL(path.join(ROOT, 'v2/js/modules/bossProjectiles.js')).href
);

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function radiusAt(geo, targetZ, eps) {
  const p = geo.attributes.position;
  let r = 0, hit = false;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) - 0.14;
    if (Math.abs(z - targetZ) <= eps) {
      hit = true;
      r = Math.max(r, Math.hypot(p.getX(i), p.getY(i)));
    }
  }
  return hit ? r : null;
}

test('shot tail is widest just behind the orb and narrows toward -Z', () => {
  const geo = buildShotTailGeometry(THREE);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) - 0.14;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  assert.ok(maxZ <= -0.1, 'tail base should sit behind the orb, maxZ=' + maxZ);
  assert.ok(minZ < -1.5, 'tail should extend backward, minZ=' + minZ);
  const baseR = radiusAt(geo, maxZ, 0.02);
  const tipR = radiusAt(geo, minZ, 0.02);
  assert.ok(baseR > 0.25, 'base width ' + baseR);
  assert.ok(tipR < baseR * 0.35, 'tip radius ' + tipR + ' should be much smaller than base ' + baseR);
  let baseUv = null, tipUv = null;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) - 0.14;
    if (Math.abs(z - maxZ) <= 0.02) baseUv = uv.getY(i);
    if (Math.abs(z - minZ) <= 0.02) tipUv = uv.getY(i);
  }
  assert.ok(baseUv < 0.05, 'uv.y at orb-side base ' + baseUv);
  assert.ok(tipUv > 0.95, 'uv.y at trailing tip ' + tipUv);
});

test('crescent wave geometry bows toward +Z with tapered horns', () => {
  const geo = buildShotCrescentGeometry(THREE);
  const p = geo.attributes.position;
  const segs = 28;
  const mid = Math.floor(segs / 2);
  const hornWidth = Math.hypot(p.getX(1) - p.getX(0), p.getZ(1) - p.getZ(0));
  const midIn = mid * 2;
  const midOut = midIn + 1;
  const midWidth = Math.hypot(p.getX(midOut) - p.getX(midIn), p.getZ(midOut) - p.getZ(midIn));
  assert.ok(midWidth > hornWidth * 4, 'center crescent width ' + midWidth + ' must greatly exceed horn ' + hornWidth);
  assert.ok(p.getZ(midOut) > p.getZ(1), 'crescent leading edge must bow forward toward +Z');
});

test('multi-layer volumetric shaders, dual ribbons, ground glow, and no RingGeometry or TorusGeometry', () => {
  const src = read('v2/js/modules/bossProjectiles.js');
  assert.equal(src.includes('TorusGeometry'), false);
  assert.equal(src.includes('RingGeometry'), false);
  assert.equal(src.includes('_ringGeo'), false);
  assert.equal(src.includes('ConeGeometry(0.24, 1.38'), false);
  assert.match(src, /flameOuter/);
  assert.match(src, /shell/);
  assert.match(src, /groundGlow/);
  assert.match(src, /waveAura/);
  assert.match(src, /talAura/);
  const sh = read('v2/js/modules/projectileVfxShaders.js');
  for (const sym of [
    'PROJ_CORE_VERT', 'PROJ_CORE_FRAG',
    'PROJ_SHELL_VERT', 'PROJ_SHELL_FRAG',
    'PROJ_TAIL_VERT', 'PROJ_TAIL_FRAG',
    'PROJ_CRESCENT_VERT', 'PROJ_CRESCENT_FRAG',
    'PROJ_RUNE_EDGE_VERT', 'PROJ_RUNE_EDGE_FRAG'
  ]) {
    assert.ok(sh.includes('export const ' + sym), 'missing shader ' + sym);
  }
  assert.match(sh, /pjFbm/);
  assert.match(sh, /uMotion/);
  assert.match(sh, /uInkMode/);
});
