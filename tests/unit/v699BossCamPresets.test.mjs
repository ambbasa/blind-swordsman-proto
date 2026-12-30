import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_CAM_PRESETS, resolveBossCamPreset } from '../../v2/js/modules/bossCombatP1.js';

test('v699: 보스전 카메라 프리셋은 기본값 1.0을 유지하고 ?bossCam=48|64|80만 근접 배율을 반환한다', () => {
  assert.equal(resolveBossCamPreset('').id, 'default');
  assert.equal(resolveBossCamPreset('').distScale, 1.0);
  assert.equal(resolveBossCamPreset('?bossCam=unknown').distScale, 1.0);

  const p48 = resolveBossCamPreset('?bossCam=48');
  const p64 = resolveBossCamPreset('?bossCam=64');
  const p80 = resolveBossCamPreset('?bossCam=80');
  assert.equal(p48.targetHeroPx, 48);
  assert.equal(p64.targetHeroPx, 64);
  assert.equal(p80.targetHeroPx, 80);
  assert.ok(p48.distScale < 1.0 && p64.distScale < p48.distScale && p80.distScale < p64.distScale);
  assert.ok(Object.isFrozen(BOSS_CAM_PRESETS));
});
