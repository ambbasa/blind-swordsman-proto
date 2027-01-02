import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isModalOverlayOpen } from '../../v2/js/modules/strokeInput.js';
import { createHudDiffCache } from '../../v2/js/modules/saveHud.js';
import { extractCoreStat, tierOfUpgrade, medallionUrl } from '../../v2/js/modules/levelUpUi.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(ROOT, 'v2/index.html'), 'utf8');
const uiV3Css = fs.readFileSync(path.join(ROOT, 'v2/css/ui-v3.css'), 'utf8');
const strokeSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/strokeInput.js'), 'utf8');
const world3dSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/world3d.js'), 'utf8');

test('v3 modal input blocking: isModalOverlayOpen detects open overlays and strokeInput gates all handlers', () => {
  const closedDoc = { querySelector: () => null };
  const openDoc = { querySelector: (sel) => (sel.includes('.ov.show') ? { id: 'ov-pause' } : null) };
  assert.equal(isModalOverlayOpen(closedDoc), false);
  assert.equal(isModalOverlayOpen(openDoc), true);
  assert.ok(strokeSrc.includes('if (isModalOverlayOpen()) return;'));
  assert.ok(strokeSrc.includes('if (isModalOverlayOpen()) { cancelActiveStroke(); return; }'));
  assert.ok(strokeSrc.includes('isModalOverlayOpen()) return null;'));
});

test('v3 Sword Awakening (#ov-level): confirm button removed, 1-tap engrave helpers and medallion path preserved', () => {
  assert.equal(html.includes('id="btnLevelConfirm"'), false, 'Confirm button must be removed for 1-tap engrave');
  assert.ok(html.includes('id="btnLevelReroll"'), 'Reroll button must remain');
  assert.equal(extractCoreStat('일섬 피해 +45% 증가').stat, '+45%');
  assert.equal(extractCoreStat('자유 꺾기 +1회 추가').stat, '+1회');
  assert.equal(extractCoreStat('패링 판정 +0.08초').stat, '+0.08초');
  assert.equal(tierOfUpgrade({ id: 'dmg' }, 0, false, false), 'legend');
  assert.equal(tierOfUpgrade({ id: 'dash' }, 1, false, false), 'rare');
  assert.equal(tierOfUpgrade({ id: 'heal' }, 2, false, false), 'common');
  assert.equal(medallionUrl('dmg'), 'assets/medallions/med_dmg.webp?v=v717');
});

test('v3 HUD dirty-check updater avoids redundant DOM writes on unchanged frames', () => {
  const cache = createHudDiffCache();
  let textWrites = 0, widthWrites = 0, clsWrites = 0, hiddenWrites = 0, attrWrites = 0, propWrites = 0;
  const fakeEl = {
    _text: '',
    _hidden: false,
    set textContent(v) { textWrites++; this._text = v; },
    get textContent() { return this._text; },
    set hidden(v) { hiddenWrites++; this._hidden = v; },
    get hidden() { return this._hidden; },
    style: {
      set width(v) { widthWrites++; this._w = v; },
      setProperty() { propWrites++; }
    },
    classList: { toggle() { clsWrites++; } },
    setAttribute() { attrWrites++; }
  };
  assert.equal(cache.text('hp', fakeEl, '148/180'), true);
  assert.equal(cache.text('hp', fakeEl, '148/180'), false);
  assert.equal(cache.width('bar', fakeEl, '82.2%'), true);
  assert.equal(cache.width('bar', fakeEl, '82.2%'), false);
  assert.equal(cache.cls('hot', fakeEl, 'hot', true), true);
  assert.equal(cache.cls('hot', fakeEl, 'hot', true), false);
  assert.equal(cache.hidden('warn', fakeEl, true), true);
  assert.equal(cache.hidden('warn', fakeEl, true), false);
  assert.equal(cache.attr('st', fakeEl, 'data-state', 'ready'), true);
  assert.equal(cache.attr('st', fakeEl, 'data-state', 'ready'), false);
  assert.equal(cache.prop('pct', fakeEl, '--charge-pct', '100%'), true);
  assert.equal(cache.prop('pct', fakeEl, '--charge-pct', '100%'), false);
  assert.equal(textWrites, 1);
  assert.equal(widthWrites, 1);
  assert.equal(clsWrites, 1);
  assert.equal(hiddenWrites, 1);
  assert.equal(attrWrites, 1);
  assert.equal(propWrites, 1);
});

test('v3 mobile CSS rules: hides keyboard hints on touch, applies safe-area insets, ships 24 WebP assets, keeps metalStudioEnv query-free', () => {
  assert.ok(uiV3Css.includes('@media (pointer: coarse)') && uiV3Css.includes('#pcKeyHint') && uiV3Css.includes('.eb-key-hint'));
  assert.ok(uiV3Css.includes('env(safe-area-inset-top)'));
  assert.ok(uiV3Css.includes('env(safe-area-inset-bottom)'));
  assert.ok(html.includes('id="bossBar"'), 'v3 DOM #bossBar must exist');
  assert.ok(html.includes('id="lobby3dCanvas"'), 'v3 lobby 3D canvas must exist');
  assert.equal(html.includes('cosmetic3dCanvas'), false, 'v635: cosmetic 3D preview canvas removed with the 치장 tab');
  const assetsDir = path.join(ROOT, 'v2/assets/ui_v3');
  const webps = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.webp'));
  assert.equal(webps.length, 20, 'Expected 20 active v3 WebP UI assets after v629 cleanup');
  for (const f of webps) {
    assert.ok(fs.statSync(path.join(assetsDir, f)).size > 200, 'Asset too small: ' + f);
  }
  assert.equal(world3dSrc.includes('metalStudioEnv.js?v='), false, 'metalStudioEnv.js dynamic import must stay query-free');
});
