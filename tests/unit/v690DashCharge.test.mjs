/* v690: 스와이프 홀드 발도 차징(Draw-Charge) 단위 및 연동 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DASH_CHARGE_CFG, evalDashCharge, stepDashChargeStamina } from '../../v2/js/modules/dashCharge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v690 evalDashCharge 단계·배수·오버홀드 검증', () => {
  const c0 = evalDashCharge(0.10);
  assert.equal(c0.tier, 0);
  assert.equal(c0.dmgMul, 1.0);
  assert.equal(c0.overhold, false);

  const c1 = evalDashCharge(DASH_CHARGE_CFG.tier1Sec);
  assert.equal(c1.tier, 1);
  assert.equal(c1.dmgMul, 1.25);
  assert.equal(c1.label, '일합!');

  const c2 = evalDashCharge(DASH_CHARGE_CFG.tier2Sec);
  assert.equal(c2.tier, 2);
  assert.equal(c2.dmgMul, 1.55);
  assert.equal(c2.label, '발도!');

  const co = evalDashCharge(DASH_CHARGE_CFG.overholdSec);
  assert.equal(co.tier, -1);
  assert.equal(co.overhold, true);
  assert.equal(co.dmgMul, 0.90);
  assert.equal(co.label, '흩어짐');
});

test('v690 stepDashChargeStamina: 빠른 스와이프(<0.25s)는 무소모, 차징 유지 시 기력 소모 및 지연', () => {
  const S = { stamina: 100, staminaMax: 100, staminaDelay: 0, staminaExhaustFlash: 0 };
  assert.equal(stepDashChargeStamina(S, 0.1, 0.15), false);
  assert.equal(S.stamina, 100);

  assert.equal(stepDashChargeStamina(S, 0.5, 0.5), true);
  assert.equal(S.stamina, 95);
  assert.ok(S.staminaDelay >= 0.32);

  S.stamina = 20;
  stepDashChargeStamina(S, 0.1, 0.8);
  assert.ok(S.staminaExhaustFlash > 0);
});

test('v690 strokeInput / dashController 연결 및 동적 캐시 핀 검증', () => {
  const si = read('v2/js/modules/strokeInput.js');
  assert.match(si, /dashCharge\.js\?v=v\d+/);
  assert.match(si, /tickDashCharge/);
  assert.match(si, /stopDashCharge/);
  assert.match(si, /chargeMul:\s*_ch\.dmgMul/);

  const dc = read('v2/js/modules/dashController.js');
  assert.match(dc, /opts\.chargeMul \|\| 1\.0/);
  assert.match(dc, /opts\.chargeTier === 2/);
  assert.match(dc, /_heroCineReq = 'riposteSlash'/);
  assert.match(read('v2/sw.js'), /siman-v\d+/);
});
