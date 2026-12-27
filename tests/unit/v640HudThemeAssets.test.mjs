// v640 기본 도형 UX/UI 테마 통일 1차 — 전투 HUD 에셋 복원 + 신규 에셋 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const abs = (p) => path.join(ROOT, p);

const RESTORED = [
  'v2/assets/ui/frame_hud_topbar.webp',
  'v2/assets/ui_v3/ornament_player_bar_v3.webp',
  'v2/assets/ui/ico_essence_flash.webp',
  'v2/assets/ui/ico_essence_flame.webp',
  'v2/assets/ui/ico_essence_frost.webp',
  'v2/assets/ui/ico_essence_shadow.webp',
  'v2/assets/ui/ico_essence_poison.webp',
  'v2/assets/ui/ico_coin.webp',
];
const NEW = [
  'v2/assets/ui/socket_circle_48.webp',
  'v2/assets/ui/ico_elixir_gourd.webp',
  'v2/assets/ui/ico_pause_brush.webp',
  'v2/assets/ui/socket_elem_lacquer.webp',
  'v2/assets/ui/plaque_hud_chip.webp',
  'v2/assets/ui/badge_vuln_talisman.webp',
  'v2/assets/ui/pip_ilseom_brush.webp',
  'v2/assets/ui/pip_ilseom_empty.webp',
  'v2/assets/ui/gauge_track_lacquer.webp',
  'v2/assets/ui/plaque_boss_cast.webp',
];

function webpInfo(p) {
  const b = fs.readFileSync(abs(p));
  assert.equal(b.toString('ascii', 0, 4), 'RIFF', p + ' RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WEBP', p + ' WEBP');
  return b.length;
}

test('v640 restored and new HUD theme assets exist, are non-empty WebP, and stay lightweight', () => {
  for (const p of [...RESTORED, ...NEW]) {
    assert.ok(fs.existsSync(abs(p)), p + ' missing');
    const size = webpInfo(p);
    assert.ok(size > 500, p + ' too small: ' + size);
  }
  for (const p of NEW) {
    const size = fs.statSync(abs(p)).size;
    assert.ok(size <= 30 * 1024, p + ' too heavy: ' + size);
  }
});

test('v640 combat top bar and player HP ornament frames are restored', () => {
  const v4 = read('v2/css/ui-v4.css');
  const i = v4.indexOf('v640: 기본 도형 UX/UI 테마 통일 1차');
  assert.ok(i > 0, 'v640 block missing');
  const block = v4.slice(i);
  assert.match(block, /#hud \.hud-row\.row-top \{[^}]*frame_hud_topbar\.webp/);
  assert.match(block, /#hud #hpWrap \{[^}]*ornament_player_bar_v3\.webp/);
  assert.match(block, /#hud #hpWrap \{[^}]*border: none/);
});

test('v640 school HUD uses ink essence icons on lacquer sockets instead of flat SVG', () => {
  const js = read('v2/js/modules/saveHud.js');
  assert.match(js, /ico_essence_' \+ k \+ '\.webp/);
  assert.doesNotMatch(js, /flash: '<svg viewBox="0 0 24 24"/);
  const v4 = read('v2/css/ui-v4.css');
  assert.match(v4, /\.school-hud-bar \.sh-pill \{[^}]*socket_elem_lacquer\.webp/);
  assert.match(v4, /\.school-hud-bar \.sh-pill\.sel/);
  assert.match(read('v2/js/modules/uiBindings.js'), /classList\.toggle\('sel'/);
});

test('v640 combat coin label uses ico_coin image instead of CSS gold ring', () => {
  const v4 = read('v2/css/ui-v4.css');
  assert.match(v4, /#hud #coinLabel::before \{[^}]*ico_coin\.webp/);
});

test('v640 pause and elixir buttons use lacquer socket, brush pause and gourd icons', () => {
  const html = read('v2/index.html');
  assert.match(html, /id="btnPause"[^>]*><img class="pause-brush-ico" src="assets\/ui\/ico_pause_brush\.webp/);
  assert.match(html, /<img class="bf-ico" src="assets\/ui\/ico_elixir_gourd\.webp/);
  assert.doesNotMatch(html, /<span class="bf-ico" aria-hidden="true">영약<\/span>/);
  const v4 = read('v2/css/ui-v4.css');
  assert.match(v4, /#btnPause,[\s\S]{0,80}socket_circle_48\.webp/);
  assert.match(v4, /#hud #btnBossFlask\.boss-flask-btn,[\s\S]{0,120}socket_circle_48\.webp/);
});

test('v640 plaques, vuln talisman, ilseom pips and gauge track are applied', () => {
  const v4 = read('v2/css/ui-v4.css');
  for (const sel of ['#hud #stageLabel', '#hud #timer', '#hud #dashLabel', '#hud #coinLabel', '#guide', '.skip-chip']) {
    assert.ok(v4.includes(sel), sel);
  }
  assert.match(v4, /plaque_hud_chip\.webp/);
  assert.match(v4, /badge_vuln_talisman\.webp/);
  assert.match(v4, /pip_ilseom_brush\.webp/);
  assert.match(v4, /pip_ilseom_empty\.webp/);
  assert.match(v4, /\.v3-boss-posture-track,\s*#hud #staminaBar,\s*#hud #xpWrap \{[^}]*gauge_track_lacquer\.webp/);
});

test('v640 boss cast bar draws plaque image with flat fallback', () => {
  const js = read('v2/js/modules/bossFx2d.js');
  assert.match(js, /CAST_PLAQUE_IMG = loadSprite\('assets\/ui\/plaque_boss_cast\.webp/);
  assert.match(js, /if \(spriteReady\(CAST_PLAQUE_IMG\)\) \{\s*ctx\.drawImage\(CAST_PLAQUE_IMG/);
});

