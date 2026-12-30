// v638 코드·에셋 잡초 제거 회귀 테스트 — 삭제된 미사용 에셋/죽은 참조/숨김 레거시 DOM 재유입 방지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const CLOAK_IDS = ['snow_sage', 'crimson_guard', 'gilded_eclipse', 'celadon_sovereign', 'obsidian_dragon', 'astral_ink_emperor'];
const CLOAK_ICONS = ['ink', ...CLOAK_IDS];
const TRAIL_ICONS = ['ink', 'jade_bamboo', 'crimson_moon', 'gold_leaf', 'samsara_lotus', 'samsara_crimson', 'samsara_abyss', 'celadon_wave', 'obsidian_lightning', 'astral_gold_void'];
const MAPS = ['map1', 'map2', 'map3', 'map5', 'map6', 'map7', 'map8', 'map9', 'map10', 'map11', 'map12'];

test('v638 cosmetic cloak textures and cloak/trail icons are deleted', () => {
  assert.equal(exists('v2/assets/cloaks'), false, 'v2/assets/cloaks must be removed');
  for (const id of CLOAK_IDS) assert.equal(exists('v2/assets/cloaks/hero_cloak_' + id + '.webp'), false, id);
  for (const id of CLOAK_ICONS) assert.equal(exists('v2/assets/icons/cloak_' + id + '.webp'), false, 'cloak icon ' + id);
  for (const id of TRAIL_ICONS) assert.equal(exists('v2/assets/icons/trail_' + id + '.webp'), false, 'trail icon ' + id);
});

test('v638 dead cloak texture mapping and cosmetic renderer references are gone', () => {
  const hero = read('v2/js/glbhero.js');
  for (const needle of ['assets/cloaks', 'CLOAK_TEX_URLS', 'getCloakTextureEntry', 'configureCloakTexture']) {
    assert.equal(hero.includes(needle), false, 'glbhero.js must not contain ' + needle);
  }
  const itemArt = read('v2/js/modules/itemArt.js');
  for (const needle of ['CLOAK_FILES', 'TRAIL_FILES', 'getCosmeticSvg', 'icons/cloak_', 'icons/trail_']) {
    assert.equal(itemArt.includes(needle), false, 'itemArt.js must not contain ' + needle);
  }
  assert.equal(read('v2/js/modules/shopView.js').includes('renderCosmeticView'), false);
  assert.equal(read('v2/js/modules/shopLogic.js').includes('renderCosmeticOverlay'), false);
  assert.equal(read('v2/js/game.js').includes('renderCosmetic'), false);
  assert.equal(exists('tests/unit/cloakTextureMap.test.mjs'), false);
});

test('v638 hero GLB cloth keeps its base map for any cloak profile', async () => {
  const src = read('v2/js/glbhero.js');
  assert.match(src, /m\.map !== m\.userData\.baseMap/);
  assert.equal(/hero_cloak_/.test(src), false);
});

test('v638 unused fx-ink atmosphere overlays (incl. per-map torch-glow) and backups are deleted', () => {
  for (const id of MAPS) {
    assert.equal(exists('assets/v2/fx-ink/atmo/torch-glow-' + id + '.png'), false, 'torch-glow ' + id);
    assert.equal(exists('assets/v2/fx-ink/atmo/fog-mist-' + id + '.png'), false, 'fog-mist ' + id);
    assert.equal(exists('assets/v2/fx-ink/atmo/moonrays-' + id + '.png'), false, 'moonrays ' + id);
  }
  assert.equal(exists('assets/v2/fx-ink/atmo/fog-edge-mask.png'), false);
  for (const f of ['assets/v2/fx-ink/README.bak-1112-1150-precode.md', 'assets/v2/fx-ink/fx-ink.bak-1112-1150-precode.json',
    'assets/v2/fx-ink/code/REFERENCE-harness-code.preview.js', 'assets/v2/fx-ink/shaders/REFERENCE-inject-fxink.preview.js']) {
    assert.equal(exists(f), false, f);
  }
  const art = read('v2/js/art.js');
  assert.equal(art.includes('fx-ink/atmo/torch-glow-'), false);
  assert.ok(art.includes("want('fx/torch-glow.png')"), 'shared torch glow stays loaded');
  assert.ok(exists('assets/v2/fx/torch-glow.png'), 'shared torch glow asset stays');
});

test('v638 orphan UI icons, medallions and imugi_kin portrait maps are deleted', () => {
  for (const f of ['v2/assets/ui/ico_ink.webp', 'v2/assets/ui/ico_steel.webp', 'v2/assets/ui/ico_energy.webp',
    'v2/assets/ui/ico_supply_energy.webp', 'v2/assets/ui/ico_rail_supply.webp',
    'v2/assets/medallions/med_bell.webp', 'v2/assets/medallions/med_lightning.webp', 'v2/assets/medallions/med_sword.webp',
    'v2/assets/medallions/talisman_wood_frame.webp', 'v2/assets/portraits/portrait_imugi_kin.webp',
    'v2/assets/portraits/portrait_imugi_kin_depth.webp', 'v2/assets/portraits/portrait_imugi_kin_normal.webp',
    'v2/assets/portraits/portrait_imugi_kin_rough.webp']) {
    assert.equal(exists(f), false, f);
  }
  assert.ok(exists('v2/assets/ui/ico_jade.webp'), 'yeongok pill icon stays');
  assert.ok(exists('v2/assets/ui/ico_supply_ink.webp'), 'samsara smelt icon stays');
  assert.ok(exists('v2/assets/portraits/portrait_imugi.webp'), 'imugi boss portrait stays');
});

test('v638 CSS-hidden legacy energy/ink/steel/jade/essence DOM is removed from index.html', () => {
  const html = read('v2/index.html');
  for (const id of ['shopInk', 'shopSteel', 'shopJade', 'shopEnergy', 'shopEssPill', 'dailyEnergy', 'dailyInk', 'dailySteel', 'dailyJade', 'btnBuyEnergy', 'btnBuyInk']) {
    assert.equal(html.includes('id="' + id + '"'), false, id + ' must be removed');
  }
  for (const cls of ['ink-pill', 'steel-pill', 'jade-pill', 'energy-pill', 'ess-pill']) {
    assert.equal(html.includes(cls), false, cls + ' must be removed');
  }
  assert.ok(html.includes('id="btnBuyBless"'), 'blessing button kept (gear sheet triggers it)');
  assert.ok(html.includes('id="btnStatReset"'), 'stat reset button kept (head reset triggers it)');
  assert.ok(html.includes('id="staminaBar"'), 'combat dash stamina bar stays');
  const v4 = read('v2/css/ui-v4.css');
  assert.equal(/#btnBuyEnergy,\s*#btnBuyInk/.test(v4), false);
});

test('v638 old-save currency migration and Phase B stubs stay intact', () => {
  const cu = read('v2/js/modules/currencyUnify.js');
  assert.ok(cu.includes('currencyV634'));
  assert.ok(exists('v2/js/modules/adsManager.js'));
  assert.ok(exists('v2/js/modules/iapCatalog.js'));
  const meta = read('v2/js/meta.js');
  assert.ok(meta.includes('export function cloakOf(save)') && meta.includes('export function trailOf(save)'));
});

test('v638 cache version is applied', () => {
  assert.match(read('v2/sw.js'), /siman-v696/);
  assert.match(read('v2/index.html'), /css\/siman\.css\?v=v696/);
});
