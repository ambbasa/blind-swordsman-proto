// v642 혈석 3D 재질 재구성 + 3차 잔여 기본도형 UI 에셋 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const abs = (p) => path.join(ROOT, p);

const NEW = [
  'v2/assets/ui/emblem_siman_crest.webp',
  'v2/assets/ui/btn_arrow_lacquer.webp',
  'v2/assets/ui/ico_ad_play.webp',
  'v2/assets/ui/btn_close_lacquer.webp',
  'v2/assets/ui/card_codex_unseen.webp',
];

test('v642 bloodstone keeps GLB crack emissiveMap and drops uniform full-body glow', () => {
  const src = read('v2/js/bossFx.js');
  const i = src.indexOf("const bloodTpl = map.get('forma_bloodstone');");
  assert.ok(i > 0);
  const block = src.slice(i, i + 3000);
  assert.match(block, /mat\.clone\(\)/);
  assert.doesNotMatch(block, /emissiveMap = null/);
  assert.doesNotMatch(block, /emissiveIntensity = 2\.0/);
  assert.match(block, /c\.emissive\.setHex\(0xc81e1e\)/);
  assert.match(block, /c\.flatShading = true/);
  assert.match(block, /slot\.haloMesh\.visible = true/);
  assert.match(src, /boostVeinMap/);
});

test('v642 new lobby, modal and result theme assets exist as WebP', () => {
  for (const p of NEW) {
    assert.ok(fs.existsSync(abs(p)), p + ' missing');
    const b = fs.readFileSync(abs(p));
    assert.equal(b.toString('ascii', 0, 4), 'RIFF', p);
    assert.equal(b.toString('ascii', 8, 12), 'WEBP', p);
    assert.ok(b.length > 500 && b.length <= 30 * 1024, p + ' size ' + b.length);
  }
});

test('v642 lobby emblem and chapter arrows use theme assets', () => {
  const html = read('v2/index.html');
  assert.match(html, /class="seal lobby-seal"[^>]*><img class="lobby-seal-img" src="assets\/ui\/emblem_siman_crest\.webp/);
  assert.doesNotMatch(html, /lobby-seal"[^>]*><svg/);
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v642: 혈석 재질'));
  assert.match(block, /chap-arrow \{[^}]*btn_arrow_lacquer\.webp/);
  assert.match(block, /#btnStagePrev\.chap-arrow \{\s*transform: scaleX\(-1\)/);
});

test('v642 result stats are 3 columns and rewarded button uses scroll play icon', () => {
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v642: 혈석 재질'));
  assert.match(block, /#ov-result \.result-stats \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(read('v2/js/modules/resultRewardedSlot.js'), /ico_ad_play\.webp/);
  assert.doesNotMatch(read('v2/js/modules/resultRewardedSlot.js'), /rr-ico" aria-hidden="true">▶/);
});

test('v642 close buttons, modal frames, settings buttons and unseen codex cards are themed', () => {
  const v4 = read('v2/css/ui-v4.css');
  const block = v4.slice(v4.indexOf('v642: 혈석 재질'));
  assert.match(block, /\.modal-x-btn,\s*\.sdp-close \{[^}]*btn_close_lacquer\.webp/);
  assert.match(block, /#ov-pause \.pause-card,[\s\S]*?frame_panel_scroll\.webp/);
  assert.match(block, /#titleA11y\.settings-modal-v6 \.btn,[\s\S]*?btn_secondary_slate\.webp/);
  assert.match(block, /\.codex-grid-card\.locked \.cxg-art \{[^}]*card_codex_unseen\.webp/);
});

test('v642 unused ov-cosmetic legacy CSS is removed and cache version is v642', () => {
  for (const f of fs.readdirSync(abs('v2/css')).filter((n) => n.endsWith('.css'))) {
    assert.equal(read('v2/css/' + f).includes('ov-cosmetic'), false, f);
  }
  assert.match(read('v2/sw.js'), /siman-v701/);
});
