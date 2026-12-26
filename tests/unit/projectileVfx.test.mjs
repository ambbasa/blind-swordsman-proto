import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const THREE = await import(pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href);
const { buildShotTailGeometry } = await import(pathToFileURL(path.join(ROOT, 'v2/js/modules/bossProjectiles.js')).href);

function radiusAt(geo, zTarget, slack) {
  const p = geo.attributes.position;
  let r = 0;
  let hit = false;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) - 0.28;
    if (Math.abs(z - zTarget) <= slack) {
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
    const z = p.getZ(i) - 0.28;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  assert.ok(maxZ <= -0.2, 'tail base should sit behind the orb, maxZ=' + maxZ);
  assert.ok(minZ < -1.2, 'tail should extend backward, minZ=' + minZ);
  const baseR = radiusAt(geo, maxZ, 0.02);
  const tipR = radiusAt(geo, minZ, 0.02);
  assert.ok(baseR > 0.25, 'base width ' + baseR);
  assert.ok(tipR < baseR * 0.35, 'tip radius ' + tipR + ' should be much smaller than base ' + baseR);
  let baseUv = null, tipUv = null;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) - 0.28;
    if (Math.abs(z - maxZ) <= 0.02) baseUv = uv.getY(i);
    if (Math.abs(z - minZ) <= 0.02) tipUv = uv.getY(i);
  }
  assert.ok(baseUv < 0.05, 'uv.y at orb-side base ' + baseUv);
  assert.ok(tipUv > 0.95, 'uv.y at trailing tip ' + tipUv);
});

test('tray torus rings are gone and tail shader tapers with noise', () => {
  const src = read('v2/js/modules/bossProjectiles.js');
  assert.equal(src.includes('TorusGeometry'), false);
  assert.equal(src.includes('_ringGeo'), false);
  assert.equal(src.includes('_ring2Geo'), false);
  assert.equal(src.includes('ConeGeometry(0.24, 1.38'), false);
  const sh = read('v2/js/modules/simanVfxShaders.js');
  const tail = sh.slice(sh.indexOf('export const SHOT_TAIL_FRAG'), sh.indexOf('export const BOSS_ENERGY_VERT'));
  assert.match(tail, /svFbm/);
  assert.match(tail, /uMotion/);
  assert.match(tail, /width = mix/);
  const orb = sh.slice(sh.indexOf('export const SHOT_ORB_FRAG'), sh.indexOf('export const SHOT_TAIL_VERT'));
  assert.match(orb, /pow\(ndv, 4\.0\)/);
});
