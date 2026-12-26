import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_COMBAT_P1 } from '../../v2/js/modules/bossCombatP1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8');

function isWarmGold(hex) {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  // 노란/금빛: 빨강이 파랑보다 뚜렷하게 크고 초록도 파랑보다 큼
  return r > b + 16 && g > b;
}

test('v631 boss rim: no yellow/gold gloss on the boss body', () => {
  assert.ok(BOSS_COMBAT_P1.bossRimIntensity <= 0.06, 'boss rim intensity must be <= 0.06');
  assert.equal(isWarmGold(BOSS_COMBAT_P1.bossRimColorHex), false, 'boss rim color must not be yellow/gold');
  const p1Src = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossCombatP1.js'), 'utf8');
  assert.equal(/0xc8a468/i.test(p1Src), false, 'gold rim color 0xc8a468 must not return to bossCombatP1');
});

test('v631 boss body: cool albedo-modulated fill keeps dark texture readable without yellow', () => {
  assert.equal(isWarmGold(BOSS_COMBAT_P1.bossBodyFillHex), false, 'body fill must be cool/neutral');
  assert.ok(BOSS_COMBAT_P1.bossBodyFillIntensity > 0 && BOSS_COMBAT_P1.bossBodyFillIntensity <= 3.0, 'fill intensity bounded');
  assert.ok(glbSrc.includes('pbrMat.emissiveMap = pbrMat.map;'), 'boss fill must follow albedo so texture detail stays');
  assert.ok(glbSrc.includes('pbrMat.emissive = new THREE.Color(BOSS_COMBAT_P1.bossBodyFillHex);'));
  assert.ok(glbSrc.includes('pbrMat.emissiveIntensity = BOSS_COMBAT_P1.bossBodyFillIntensity;'));
  const env = glbSrc.match(/pbrMat\.envMapIntensity = bossSp \? ([\d.]+) : ([\d.]+);/);
  assert.ok(env && Number(env[1]) <= 0.85, 'boss env reflection must stay <= 0.85 (no glossy wash)');
});
