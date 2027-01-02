import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { HERO_ACTION_RHYTHM, evalHeroActionTimeScale } = await import('../../v2/js/modules/soulslikeMotionAuto.js');

test('v701: HERO_ACTION_RHYTHM 테이블이 evalHeroActionTimeScale과 1:1 연동된다', () => {
  const origPeak = HERO_ACTION_RHYTHM.slash.peakTs;
  try {
    assert.ok(Math.abs(evalHeroActionTimeScale('slash', 0.375) - origPeak) < 1e-6);
    HERO_ACTION_RHYTHM.slash.peakTs = 2.8;
    assert.ok(Math.abs(evalHeroActionTimeScale('slash', 0.375) - 2.8) < 1e-6);
  } finally {
    HERO_ACTION_RHYTHM.slash.peakTs = origPeak;
  }
});


test('v701: v2/motion-editor.html이 실제 게임 모션 모듈을 직접 import한다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'v2/motion-editor.html'), 'utf8');
  assert.match(html, /soulslikeMotionAuto\.js\?v=v\d+/);
  assert.match(html, /siman_motion_overrides_v1/);
});
