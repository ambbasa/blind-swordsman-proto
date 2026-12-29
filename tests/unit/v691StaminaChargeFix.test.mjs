/* v691: 스와이프 차징 타이머 고착·staminaDelay 무한 리셋 방지 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DASH_CHARGE_CFG, stepDashChargeStamina } from '../../v2/js/modules/dashCharge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v691 기력 0 또는 오버홀드 이후에는 staminaDelay 무한 리셋을 막는다', () => {
  assert.equal(DASH_CHARGE_CFG.drainPerSec, 10);

  const zero = { stamina: 0, staminaMax: 100, staminaDelay: 0, staminaExhaustFlash: 0 };
  assert.equal(stepDashChargeStamina(zero, 0.05, 0.6), false);
  assert.equal(zero.staminaDelay, 0, 'does not lock delay at 0 stamina');

  const over = { stamina: 80, staminaMax: 100, staminaDelay: 0, staminaExhaustFlash: 0 };
  assert.equal(stepDashChargeStamina(over, 0.05, DASH_CHARGE_CFG.overholdSec), false);
  assert.equal(over.stamina, 80, 'does not drain past overholdSec');
  assert.equal(over.staminaDelay, 0, 'does not lock delay past overholdSec');
});

test('v691 strokeInput 자동 해제 타임아웃 및 uiBindings lostpointercapture/blur/visibilitychange 검증', () => {
  const si = read('v2/js/modules/strokeInput.js');
  assert.match(si, /holdSec > DASH_CHARGE_CFG\.overholdSec \+ 1\.5/);
  assert.match(si, /cancelActiveStroke\(\);/);
  assert.match(si, /isModalOverlayOpen\(\)\)\s*\{\s*stopDashCharge\(\);/);

  const ub = read('v2/js/modules/uiBindings.js');
  assert.match(ub, /lostpointercapture/);
  assert.match(ub, /'blur'/);
  assert.match(ub, /'visibilitychange'/);
  assert.match(read('v2/sw.js'), /siman-v\d+/);
});
