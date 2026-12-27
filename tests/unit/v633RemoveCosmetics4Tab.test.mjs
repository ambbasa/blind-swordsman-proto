// v633: 치장(도포·검기·칭호) 탭 및 코스튬 상점 제거 + 하단 4탭(전투·성장·비전서·비경) 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v633 bottom dock has exactly 4 tabs: 전투 · 성장 · 비전서 · 비경, evenly laid out', () => {
  const html = read('v2/index.html');
  const start = html.indexOf('id="appShellDock"');
  assert.ok(start > 0, '#appShellDock must exist');
  const dock = html.slice(start, html.indexOf('</nav>', start));
  const labels = [...dock.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1].trim());
  assert.deepEqual(labels, ['전투', '성장', '비전서', '비경']);
  assert.equal((dock.match(/class="dock-btn/g) || []).length, 4);
  for (const id of ['btnDockHome', 'btnShop', 'btnDockCodexTree', 'btnDaily']) assert.ok(dock.includes('id="' + id + '"'), id);
  const css = read('v2/css/ui-v4.css');
  const rule = css.slice(css.indexOf('#appShellDock.app-shell-dock {'), css.indexOf('}', css.indexOf('#appShellDock.app-shell-dock {')));
  assert.match(rule, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  const btnRule = css.slice(css.indexOf('#appShellDock.app-shell-dock .dock-btn {'), css.indexOf('}', css.indexOf('#appShellDock.app-shell-dock .dock-btn {')));
  const mh = btnRule.match(/min-height:\s*(\d+)px/);
  assert.ok(mh && Number(mh[1]) >= 44, 'dock touch target must be >= 44px');
});

test('v633 cosmetic tab, overlay, entry button and preview canvas are not exposed', () => {
  const html = read('v2/index.html');
  for (const needle of ['ov-cosmetic', 'btnCosmetic', 'cosmetic3dCanvas', 'cosmeticGrid', 'cosTabs', 'dock-cosmetic', 'ico_tab_cosmetic', '치장']) {
    assert.equal(html.includes(needle), false, 'index.html must not expose ' + needle);
  }
  const bind = read('v2/js/modules/uiBindings.js');
  assert.equal(bind.includes('btnCosmetic'), false);
  assert.equal(bind.includes('ov-cosmetic'), false);
  const stroke = read('v2/js/modules/strokeInput.js');
  assert.equal(stroke.includes('btnCosmetic'), false);
  const game = read('v2/js/game.js');
  assert.equal(game.includes('ov-cosmetic'), false);
  assert.equal(game.includes('_simanCosPreview'), false);
});

test('v633 cosmetic reward / unlock guidance text is removed from visible reward UI', () => {
  const retention = read('v2/js/modules/retention.js');
  assert.equal(retention.includes("rw.day === 7 ? '검기'"), false);
  const meta = read('v2/js/meta.js');
  assert.equal(meta.includes("label: '금박 묵선"), false);
  const sp = read('v2/js/modules/seasonPass.js');
  assert.equal(sp.includes('치장 직구'), false);
  assert.equal(sp.includes('프리미엄 치장'), false);
  assert.equal(sp.includes('도포 「'), false);
  const run = read('v2/js/modules/runLoop.js');
  assert.equal(run.includes('m0.trailName'), false);
});

test('v633 paid cloak/trail in old saves falls back to default ink model and default ink trail', async () => {
  const { newSaveMeta, migrateMetaV4, cloakOf, trailOf, COSMETIC_CLOAKS, COSMETIC_TRAILS } = await import('../../v2/js/meta.js');
  const paidCloaks = COSMETIC_CLOAKS.map((c) => c.id).filter((id) => id !== 'ink');
  const paidTrails = COSMETIC_TRAILS.map((t) => t.id).filter((id) => id !== 'ink');
  assert.ok(paidCloaks.length >= 6 && paidTrails.length >= 9);
  for (const cid of paidCloaks) {
    for (const tid of paidTrails) {
      const save = newSaveMeta();
      save.cloaks = { owned: { ink: 1, [cid]: 1 }, equipped: cid };
      save.trails = { owned: { ink: 1, [tid]: 1 }, equipped: tid };
      save.equippedTitle = '무극 심안검제';
      assert.doesNotThrow(() => migrateMetaV4(save));
      assert.equal(cloakOf(save).id, 'ink', 'cloak ' + cid + ' must fall back to ink');
      assert.equal(trailOf(save).id, 'ink', 'trail ' + tid + ' must fall back to ink');
    }
  }
  // 손상/미지의 ID도 안전
  for (const bad of [undefined, null, {}, { cloaks: null, trails: 'x' }, { cloaks: { equipped: 'no_such' }, trails: { equipped: 42 } }]) {
    assert.equal(cloakOf(bad).id, 'ink');
    assert.equal(trailOf(bad).id, 'ink');
  }
  assert.equal(cloakOf(newSaveMeta()).id, 'ink');
  assert.equal(trailOf(newSaveMeta()).id, 'ink');
});

test('v633 cosmetic purchase/equip is disabled and temporary aura rig is never built', async () => {
  const shop = read('v2/js/modules/shopLogic.js');
  assert.match(shop, /function buyCosmetic\(kind, id\) \{\s*void kind; void id;\s*return false;/);
  assert.match(shop, /function equipCosmetic\(kind, id\) \{\s*void kind; void id;\s*return false;/);
  const { buildHeroCosmeticRig } = await import('../../v2/js/inkhero3d.js').catch(() => ({}));
  if (typeof buildHeroCosmeticRig === 'function') {
    for (const id of ['ink', 'snow_sage', 'gilded_eclipse', 'astral_ink_emperor']) {
      assert.equal(buildHeroCosmeticRig(id, 10), null);
    }
  } else {
    assert.match(read('v2/js/inkhero3d.js'), /export function buildHeroCosmeticRig\(cloakId, forgeLv\) \{\s*void cloakId; void forgeLv;\s*return null;/);
  }
});

test('v633 Phase 1 hero assets and codex portrait are preserved', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/models/hero.glb')));
  assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/portraits/portrait_hero.webp')));
  const glb = read('v2/js/glbhero.js');
  for (const slot of ['M_Skin', 'M_Cloth']) assert.ok(glb.includes(slot), slot);
});
