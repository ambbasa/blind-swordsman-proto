import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('v4 App Shell HTML & CSS contract: persistent bottom dock outside #ov-title, sub-modals preserve stone frame', () => {
  const html = fs.readFileSync(path.join(ROOT, 'v2/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'v2/css/ui-v4.css'), 'utf8');
  assert.ok(html.includes('id="appShellDock"'), 'Persistent #appShellDock must exist');
  assert.ok(html.includes('css/ui-v4.css'), 'ui-v4.css must be linked');
  const titleCloseIdx = html.indexOf('<!-- 전용 장·난이도·도전 선택 팝업');
  const dockIdx = html.indexOf('id="appShellDock"');
  assert.ok(dockIdx > titleCloseIdx, '#appShellDock must live outside #ov-title');
  assert.ok(html.includes('id="ov-shop" class="ov" data-shell="main"'));
  assert.ok(html.includes('id="ov-cosmetic" class="ov" data-shell="main"'));
  assert.ok(html.includes('id="ov-daily" class="ov" data-shell="main"'));
  assert.ok(html.includes('id="ov-codex" class="ov" data-shell="sub"'));
  assert.equal(html.includes('id="ov-stages" class="ov" data-shell="main"'), false, 'Sub-modals keep stone frame');
  assert.ok(css.includes('env(safe-area-inset-top'));
  assert.ok(css.includes('env(safe-area-inset-bottom'));
});

test('v4 3D cloak profiles cover all 7 cloaks with snow_sage luminance recolor', async () => {
  const inkSrc = fs.readFileSync(path.join(ROOT, 'v2/js/inkhero3d.js'), 'utf8');
  const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  for (const id of ['ink', 'snow_sage', 'crimson_guard', 'gilded_eclipse', 'celadon_sovereign', 'obsidian_dragon', 'astral_ink_emperor']) {
    assert.ok(inkSrc.includes(id + ':'), 'Missing cloak shader profile: ' + id);
  }
  assert.ok(inkSrc.includes('export function cloakShaderProfileOf('));
  assert.ok(glbSrc.includes('vec3 recolor = uCloakTint * fold'), 'GLB cloak shader must use luminance-preserving recolor');
});

test('v4 codex bulk milestone claim is idempotent and portrait resolver avoids 404s', async () => {
  const { claimAllCodexMilestones } = await import('../../v2/js/modules/retention.js');
  const { codexPortraitPathOf, codexSpeciesCategoryOf } = await import('../../v2/js/modules/codexView.js');
  const { newSaveMeta } = await import('../../v2/js/meta.js');

  const save = newSaveMeta();
  const r1 = claimAllCodexMilestones(save, '2026-12-25', 80);
  assert.equal(r1.count, 3, 'Should claim 25%, 50%, 75% milestones at 80%');
  assert.ok(r1.coins > 0 && r1.ink > 0);
  const r2 = claimAllCodexMilestones(save, '2026-12-25', 80);
  assert.equal(r2.count, 0, 'Second call must not double-grant');

  assert.ok(codexPortraitPathOf('hero').includes('portrait_hero.webp'));
  assert.ok(codexPortraitPathOf('dokkaebi_boss').includes('portrait_dokkaebi.webp'));
  assert.ok(codexPortraitPathOf('ash_gatekeeper_midboss').includes('portrait_ash_gatekeeper_midboss.webp'));
  assert.ok(codexPortraitPathOf('dungeon_vault').includes('portrait_dungeon_vault.webp'));
  assert.equal(codexPortraitPathOf('baekgol_skeleton'), null, 'Missing monster portrait returns null fallback (0 HTTP 404)');
  assert.equal(codexSpeciesCategoryOf('baekgol_skeleton'), 'mon');
  assert.equal(codexSpeciesCategoryOf('dokkaebi_boss'), 'boss');
  assert.equal(codexSpeciesCategoryOf('dungeon_vault'), 'dungeon');
});

test('v4 Growth & SkillTree render mobile 1-column layouts with bulk controls', async () => {
  const { renderGearSheetHtml } = await import('../../v2/js/modules/gearSheetView.js');
  const { renderCodexSkillTreeHtml } = await import('../../v2/js/modules/codexSkillTree.js');
  const { newSaveMeta, CFG } = await import('../../v2/js/meta.js');

  const save = newSaveMeta();
  save.coins = 5000;
  const gHtml = renderGearSheetHtml({ save, cfg: CFG, statUnlocked: () => true, swordBlueprint: () => true });
  assert.ok(gHtml.includes('g4-tabs-top') && gHtml.includes('g4-mul-bar') && gHtml.includes('×5') && gHtml.includes('MAX') && gHtml.includes('g4-row'));

  const stHtml = renderCodexSkillTreeHtml(save, 'flash', 'flash_atk');
  assert.ok(stHtml.includes('st4-school-tabs') && stHtml.includes('st4-tree') && stHtml.includes('st4-polish-bar'));
});
