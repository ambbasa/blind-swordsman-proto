// v641 2차 로비·성장·결과 화면 테마 에셋 + 1차 미세 보정 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const abs = (p) => path.join(ROOT, p);

const RESTORED = [
  'v2/assets/ui/frame_dock_lacquer.webp',
  'v2/assets/ui_v3/panel_result_stele_v3.webp',
  'v2/assets/ui/banner_result_crest.webp',
  'v2/assets/ui/frame_panel_scroll.webp',
  'v2/assets/ui/btn_cta_crimson.webp',
  'v2/assets/ui/ico_coin.webp',
  'v2/assets/ui/plaque_hud_chip.webp',
];
const NEW = [
  'v2/assets/ui/tab_pill_lacquer.webp',
  'v2/assets/ui/tab_pill_active.webp',
  'v2/assets/ui/badge_seal_crimson.webp',
  'v2/assets/ui/btn_secondary_slate.webp',
  'v2/assets/ui/card_slot_lacquer.webp',
  'v2/assets/ui/divider_brush_gold.webp',
];

test('v641 restored and new theme assets exist and are non-empty WebP', () => {
  for (const p of [...RESTORED, ...NEW]) {
    assert.ok(fs.existsSync(abs(p)), p + ' missing');
    const b = fs.readFileSync(abs(p));
    assert.equal(b.toString('ascii', 0, 4), 'RIFF', p);
    assert.equal(b.toString('ascii', 8, 12), 'WEBP', p);
    assert.ok(b.length > 500, p + ' too small');
  }
  for (const p of NEW) assert.ok(fs.statSync(abs(p)).size <= 30 * 1024, p + ' too heavy');
});

test('v641 lobby dock, result stele/crest, growth panel frame and crimson CTA are restored', () => {
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v641: 2차 로비·성장·결과'));
  assert.ok(block.length > 100, 'v641 block missing');
  assert.match(block, /#appShellDock\.app-shell-dock \{[^}]*frame_dock_lacquer\.webp/);
  assert.match(block, /#ov-result \.card\.result-card \{[^}]*panel_result_stele_v3\.webp/);
  assert.match(block, /#ov-result \.result-crest-banner \{[^}]*banner_result_crest\.webp/);
  assert.match(block, /#ov-shop\[data-shell="main"\] > \.card\.shop-card \{[^}]*border-image-source: url\('\.\.\/assets\/ui\/frame_panel_scroll\.webp/);
  assert.match(block, /#ov-title #btnStart\.lobby-play-btn \{[^}]*btn_cta_crimson\.webp/);
  assert.match(read('v2/index.html'), /class="res-pill"><img class="ui-ico" src="assets\/ui\/ico_coin\.webp/);
});

test('v641 new tab, seal, secondary button, card slot and divider assets are referenced', () => {
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v641: 2차 로비·성장·결과'));
  assert.match(block, /\.growth-hub-btn,\s*\.g4-tab-btn,\s*#ov-codex \.codex-tabs button \{[^}]*tab_pill_lacquer\.webp/);
  assert.match(block, /tab_pill_active\.webp/);
  assert.match(block, /\.badge-dot,[^}]*badge_seal_crimson\.webp/);
  assert.match(block, /#ov-title #btnBossRush\.lobby-boss-btn,[\s\S]*?btn_secondary_slate\.webp/);
  assert.match(block, /\.g4-row,\s*\.dg4-card \{[^}]*card_slot_lacquer\.webp/);
  assert.match(block, /divider_brush_gold\.webp/);
  assert.match(block, /\.g4-mul-btn \{ min-height: 44px; \}/);
});

test('v641 tutorial skip chip lowered and tutorial progress badge uses plaque asset', () => {
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v641: 2차 로비·성장·결과'));
  assert.match(block, /\.skip-chip,\s*#guide \+ \.skip-chip \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 138px\);/);
  const tut = read('v2/js/modules/tutorialSys.js');
  assert.match(tut, /TUT_PLAQUE_IMG[\s\S]*plaque_hud_chip\.webp/);
  assert.match(tut, /ctx\.drawImage\(TUT_PLAQUE_IMG/);
});

test('v641 cache version applied', () => {
  assert.match(read('v2/sw.js'), /siman-v676/);
});

