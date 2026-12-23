import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { drawWorldTag } from '../../v2/js/modules/bossOverlay.js';

function makeMockCtx(vw = 390, vh = 844) {
  const calls = { rect: null, text: null };
  return {
    canvas: { clientWidth: vw, clientHeight: vh },
    save() {},
    restore() {},
    beginPath() {},
    fill() {},
    stroke() {},
    measureText(s) { return { width: s.length * 8 }; },
    roundRect(x, y, w, h) { calls.rect = { x, y, w, h }; },
    rect(x, y, w, h) { calls.rect = { x, y, w, h }; },
    fillText(text, x, y, maxW) { calls.text = { text, x, y, maxW }; },
    _calls: calls,
  };
}

export function checkOverlayDelegatesWardPlaque(overlaySrc) {
  const m = overlaySrc.replace(/\r\n/g, '\n').match(/function drawCursedWards[\s\S]*?\n\}\n/);
  if (!m) return ['drawCursedWards not found'];
  const body = m[0];
  if (!body.includes('drawWorldTag(')) {
    return ['drawCursedWards must delegate floating ward labels to shared clamped drawWorldTag()'];
  }
  return [];
}

test('drawWorldTag clamps right/left/top/bottom edge coordinates inside mobile 390x844 viewport', () => {
  // Right edge overflow (e.g. historical '혈...' clipping at x=388)
  const ctxR = makeMockCtx(390, 844);
  drawWorldTag(ctxR, 388, 400, '저주 혈석 · 회피!');
  assert.ok(ctxR._calls.rect.x >= 10, 'left edge >= 10');
  assert.ok(ctxR._calls.rect.x + ctxR._calls.rect.w <= 380, `right edge ${ctxR._calls.rect.x + ctxR._calls.rect.w} <= 380`);

  // Left & top edge overflow
  const ctxLT = makeMockCtx(390, 844);
  drawWorldTag(ctxLT, 2, 10, '안쪽 안전!');
  assert.ok(ctxLT._calls.rect.x >= 10, 'left edge >= 10');
  assert.ok(ctxLT._calls.text.y >= 58, 'top y >= 58');

  // Bottom edge overflow
  const ctxB = makeMockCtx(390, 844);
  drawWorldTag(ctxB, 195, 835, '바깥 안전!');
  assert.ok(ctxB._calls.text.y <= 844 - 96 + 1, 'bottom y <= vh - 96');
});

test('overlay2d.js drawCursedWards uses shared clamped drawWorldTag helper', () => {
  const src = fs.readFileSync(path.resolve('v2/js/modules/overlay2d.js'), 'utf8');
  assert.deepEqual(checkOverlayDelegatesWardPlaque(src), []);
});
