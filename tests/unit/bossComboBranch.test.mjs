import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v667: bossComboBranch가 3종 거리·각도 반응형 분기와 무기 끝단 섬광·리본을 제공한다', () => {
  const src = read('v2/js/modules/bossComboBranch.js');
  assert.match(src, /export function resolveBossWeaponTip/);
  assert.match(src, /export function emitMeleeWeaponGlint/);
  assert.match(src, /export function emitMeleeWeaponSlash/);
  assert.match(src, /export function selectMeleeComboBranch/);
  assert.match(src, /export function tryBranchMeleeFollowup/);
  assert.match(src, /branchKind: 'delayed_cleave'/);
  assert.match(src, /branchKind: 'spin_sweep'/);
  assert.match(src, /branchKind: 'lunge_thrust'/);
  assert.match(src, /isFollowup/);
});

test('v667: bossEngine이 근접 섬광·리본·콤보 브랜칭을 v667로 연결한다', () => {
  const eng = read('v2/js/modules/bossEngine.js');
  assert.match(eng, /from '\.\/bossComboBranch\.js\?v=v667'/);
  assert.match(eng, /emitMeleeWeaponGlint\(rt, z, m\)/);
  assert.match(eng, /emitMeleeWeaponSlash\(rt, z, m\)/);
  assert.match(eng, /tryBranchMeleeFollowup\(rt, z, m/);
});
