// v644 결과 문장 배너 정중앙·리본 안착 + 임무 줄 간격 + 설정 슬라이더 테마 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function block(css, selector) {
  const i = css.indexOf(selector + ' {');
  assert.ok(i >= 0, selector + ' missing');
  return css.slice(i, css.indexOf('}', i));
}

test('v644 result crest banner is border-box, centered, and uses the crest art', () => {
  const css = read('v2/css/ui-v4.css');
  const b = block(css, '#ov-result .card.result-card > .result-crest-banner');
  assert.match(b, /box-sizing:\s*border-box/);
  assert.match(b, /margin:\s*-6px auto 0/);
  assert.match(b, /align-self:\s*center/);
  assert.match(b, /banner_result_crest\.webp\?v=v663/);
  assert.match(b, /100% 100%/);
});

test('v644 result title sits on the red ribbon center, below the gold crest', () => {
  const css = read('v2/css/ui-v4.css');
  const t = block(css, '#ov-result .card.result-card > .result-crest-banner #resultTitle');
  assert.match(t, /position:\s*absolute/);
  const top = Number((t.match(/top:\s*([\d.]+)%/) || [])[1]);
  // 붉은 비단 리본 안쪽(원본 세로 약 50.7%~62.5%) 중심
  assert.ok(top >= 53 && top <= 59, 'title top ' + top);
  assert.match(t, /translateY\(-50%\)/);
  assert.match(t, /text-align:\s*center/);
  assert.match(t, /white-space:\s*nowrap/);
});

test('v644 mission line clears the chapter plaque', () => {
  const css = read('v2/css/ui-v4.css');
  const m = block(css, '#hud #missionHud');
  const top = Number((m.match(/top:\s*calc\((\d+)px/) || [])[1]);
  assert.ok(top >= 58, 'mission top ' + top);
});

test('v644 settings volume sliders use lacquer track and gold thumb', () => {
  const css = read('v2/css/ui-v4.css');
  assert.match(css, /\.vol-range::-webkit-slider-runnable-track/);
  assert.match(css, /\.vol-range::-webkit-slider-thumb/);
  assert.match(css, /\.vol-range::-moz-range-progress/);
  const track = block(css, '.vol-range::-webkit-slider-runnable-track');
  assert.match(track, /var\(--vol/);
  const js = read('v2/js/game.js');
  assert.match(js, /_volPaint/);
  assert.match(js, /setProperty\('--vol'/);
});

test('v644 cache version is pinned', () => {
  assert.match(read('v2/index.html'), /css\/ui-v4\.css\?v=v663/);
  assert.match(read('v2/sw.js'), /siman-v663/);
});
