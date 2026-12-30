import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_CAM_PRESETS, resolveBossCamPreset } from '../../v2/js/modules/bossCombatP1.js';

test('v699: 보스전 카메라 프리셋은 기본값 48을 쓰고 ?bossCam=default|48|64|80 오버라이드를 유지한다', () => {
  assert.equal(resolveBossCamPreset('').id, '48');
  assert.equal(resolveBossCamPreset('').distScale, 0.72);
  assert.equal(resolveBossCamPreset('?bossCam=unknown').id, '48');
  assert.equal(resolveBossCamPreset('?bossCam=unknown').distScale, 0.72);
  assert.equal(resolveBossCamPreset('?bossCam=toString').id, '48');

  const expected = { default: 1.0, '48': 0.72, '64': 0.54, '80': 0.43 };
  for (const [id, scale] of Object.entries(expected)) {
    const preset = resolveBossCamPreset('?bossCam=' + id);
    assert.equal(preset.id, id);
    assert.equal(preset.distScale, scale);
  }
  const p48 = resolveBossCamPreset('?bossCam=48');
  const p64 = resolveBossCamPreset('?bossCam=64');
  const p80 = resolveBossCamPreset('?bossCam=80');
  assert.equal(p48.targetHeroPx, 48);
  assert.equal(p64.targetHeroPx, 64);
  assert.equal(p80.targetHeroPx, 80);
  assert.ok(p48.distScale < 1.0 && p64.distScale < p48.distScale && p80.distScale < p64.distScale);
  assert.ok(Object.isFrozen(BOSS_CAM_PRESETS));
});
