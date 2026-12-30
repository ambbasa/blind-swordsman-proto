import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const THREE = await import('three');

test('v699: 검 끝이 지면 아래로 내려가는 패링 자세에서도 패링 섬광(glint)이 지면 위에 표시된다', async () => {
  const { createWeaponTrail, flashWeaponGlint, updateWeaponTrail } = await import('../../v2/js/weaponTrail.js');
  const rootParent = new THREE.Group();
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.72, 0.3);
  anchor.rotation.set(Math.PI * 0.85, 0, 0);
  rootParent.add(anchor);
  rootParent.updateMatrixWorld(true);

  const trail = createWeaponTrail(rootParent, anchor, {
    baseLocal: new THREE.Vector3(0, 0.12, 0),
    tipLocal: new THREE.Vector3(0, 1.05, 0),
  });
  flashWeaponGlint(trail, 0xfff0a8, 0.24);
  updateWeaponTrail(trail, 0.033, false);

  assert.equal(trail.glint.visible, true, 'parry glint must be visible');
  assert.ok(trail.glint.position.y >= 0.45, 'parry glint must remain above ground plane (got y=' + trail.glint.position.y + ')');
});

test('v699: 완벽 패링 시 불꽃 VFX(spawnParryClash)가 스파크·충격파·섬광을 생성한다', async () => {
  const cpcSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/combatParryCleave.js'), 'utf8');
  assert.ok(cpcSrc.includes('vfx3d.spawnParryClash('), 'preciseParry must invoke vfx3d.spawnParryClash');

  const { SimanVfx3D } = await import('../../v2/js/modules/simanVfx3d.js');
  const fake = Object.create(SimanVfx3D.prototype);
  const calls = { rings: 0, sparks: 0, halo: 0, glint: 0 };
  fake.quality = 'high';
  fake._tmpCol = new THREE.Color();
  fake._tmpCoreCol = new THREE.Color();
  fake.spawnShockRing = () => { calls.rings++; };
  fake.spawnSparks = (_x, _z, n) => { calls.sparks += n; };
  fake._spawnStrikeHalo = () => { calls.halo++; };
  fake._spawnCrossGlint = () => { calls.glint++; };
  fake._lights = null;

  fake.spawnParryClash(1.0, 2.0, { isJust: true, scale: 0.42 });
  assert.ok(calls.sparks >= 12, 'just parry must emit >= 12 sparks, got ' + calls.sparks);
  assert.equal(calls.rings, 1);
  assert.equal(calls.halo, 1);
  assert.equal(calls.glint, 1);
});
