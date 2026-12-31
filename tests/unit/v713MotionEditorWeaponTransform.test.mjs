import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('motion-editor.html exposes live weapon position, rotation, scale, reset & copy controls', () => {
  const html = fs.readFileSync(path.join(root, 'v2', 'motion-editor.html'), 'utf8');
  assert.match(html, /DEFAULT_WEAPON_TRANSFORMS/);
  assert.match(html, /if \(ln === 'hand_r'\) handR = o;/);
  assert.match(html, /function applyWeaponTransform\(/);
  assert.match(html, /function renderWeaponInspector\(/);
  assert.match(html, /weaponTransformSection/);
  assert.match(html, /위치 X \(Pos X\)/);
  assert.match(html, /각도 X \(Rot X\)/);
  assert.match(html, /크기 배율 \(Scale\)/);
  assert.match(html, /끝단 마커 \(Tip Y\)/);
  assert.match(html, /btnResetWeapon/);
  assert.match(html, /btnCopyWeapon/);
  assert.match(html, /weaponTransforms:\s*deepClone\(weaponTransforms\)/);
});

test('dokkaebiAttackTae.js hydrates DOKKAEBI_KANABO_LOCAL from weaponTransforms override', () => {
  const src = fs.readFileSync(path.join(root, 'v2', 'js', 'modules', 'dokkaebiAttackTae.js'), 'utf8');
  assert.match(src, /ov\.weaponTransforms && ov\.weaponTransforms\.dokkaebi/);
  assert.match(src, /DOKKAEBI_KANABO_LOCAL\.slotPos\s*=/);
  assert.match(src, /DOKKAEBI_KANABO_LOCAL\.slotRotDeg\s*=/);
});
