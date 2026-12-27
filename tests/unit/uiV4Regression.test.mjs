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
  assert.equal(html.includes('id="ov-cosmetic"'), false, 'v635: 치장 overlay removed');
  assert.equal(html.includes('id="btnCosmetic"'), false, 'v635: 치장 dock tab removed');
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
  assert.ok(glbSrc.includes('uCloakTint * fold'), 'GLB cloak shader must use luminance-preserving recolor');
});

test('v4 codex bulk milestone claim is idempotent and portrait resolver avoids 404s', async () => {
  const { claimAllCodexMilestones } = await import('../../v2/js/modules/retention.js');
  const { codexPortraitPathOf, codexSpeciesCategoryOf } = await import('../../v2/js/modules/codexView.js');
  const { newSaveMeta } = await import('../../v2/js/meta.js');

  const save = newSaveMeta();
  const r1 = claimAllCodexMilestones(save, '2026-12-25', 80);
  assert.equal(r1.count, 3, 'Should claim 25%, 50%, 75% milestones at 80%');
  assert.ok(r1.coins > 0 && (r1.ink || 0) === 0);
  const r2 = claimAllCodexMilestones(save, '2026-12-25', 80);
  assert.equal(r2.count, 0, 'Second call must not double-grant');

  assert.ok(codexPortraitPathOf('hero').includes('portrait_hero.webp'));
  assert.ok(codexPortraitPathOf('dokkaebi_boss').includes('portrait_dokkaebi.webp'));
  assert.ok(codexPortraitPathOf('ash_gatekeeper_midboss').includes('portrait_ash_gatekeeper_midboss.webp'));
  assert.ok(codexPortraitPathOf('dungeon_vault').includes('portrait_dungeon_vault.webp'));
  assert.equal(codexPortraitPathOf('unknown_monster'), null, 'Unknown monster portrait returns null fallback (0 HTTP 404)');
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

test('v4 itemArt ships 10 trail WebPs and 7 dedicated cloak WebPs on disk', async () => {
  const { getCosmeticSvg, ICON_ASSET_COUNTS } = await import('../../v2/js/modules/itemArt.js');
  assert.equal(ICON_ASSET_COUNTS.trails, 10);
  assert.equal(ICON_ASSET_COUNTS.cloaks, 7);
  for (const tid of ['ink', 'jade_bamboo', 'crimson_moon', 'gold_leaf', 'samsara_lotus', 'samsara_crimson', 'samsara_abyss', 'celadon_wave', 'obsidian_lightning', 'astral_gold_void']) {
    const tag = getCosmeticSvg('trail', tid);
    assert.ok(tag.includes('assets/icons/trail_' + tid + '.webp?v=v637'), 'Trail WebP tag missing: ' + tid);
    assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/icons/trail_' + tid + '.webp')), 'Trail WebP file missing: ' + tid);
  }
  for (const cid of ['celadon_sovereign', 'obsidian_dragon', 'astral_ink_emperor']) {
    const tag = getCosmeticSvg('cloak', cid);
    assert.ok(tag.includes('assets/icons/cloak_' + cid + '.webp?v=v637'), 'Cloak WebP tag missing: ' + cid);
    assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/icons/cloak_' + cid + '.webp')), 'Cloak WebP file missing: ' + cid);
  }
});

test('v4 ilseom VFX removes 1.6s lingering white ribbon and emits crisp straight lightning flash', () => {
  const vfxSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/simanVfx3d.js'), 'utf8');
  const cvlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/combatVisualLoot.js'), 'utf8');
  const wakeSection = vfxSrc.slice(vfxSrc.indexOf('spawnDashWake('), vfxSrc.indexOf('_spawnCrossGlint('));
  assert.equal(wakeSection.includes('spawnSlashRibbon'), false, 'spawnDashWake must not spawn lingering slash ribbon');
  assert.ok(cvlSrc.includes('straight: true') && cvlSrc.includes('dur: 0.15'), 'makeSlash must emit crisp straight flash <=0.22s');
  assert.ok(cvlSrc.includes('0x38f2be') && cvlSrc.includes('vfx.spawnLightning('), 'makeSlash must emit jade/trail straight lightning');
});

test('codex 3d viewer resolves all 11 monster portrait WebPs with v613 cache bust', async () => {
  const { CODEX_SPECIES, codexSpeciesCategoryOf, codexPortraitPathOf } = await import('../../v2/js/modules/codexView.js');
  const monsters = CODEX_SPECIES.map(([id]) => id).filter(id => codexSpeciesCategoryOf(id) === 'mon');
  assert.equal(monsters.length, 11);
  for (const id of monsters) {
    const p = codexPortraitPathOf(id);
    assert.equal(p, 'assets/portraits/portrait_' + id + '.webp?v=v637');
    assert.ok(fs.existsSync(path.join(ROOT, 'v2', 'assets', 'portraits', 'portrait_' + id + '.webp')), 'missing ' + id);
  }
});

test('v5 codex skill tree enforces single selection sync and affordable-only tab dots', async () => {
  const { renderCodexSkillTreeHtml, canSchoolUpgradeNow, resolveCodexSelection } = await import('../../v2/js/modules/codexSkillTree.js');
  const { CODEX_TREE_SCHOOLS, newSaveMeta } = await import('../../v2/js/meta.js');

  const save = newSaveMeta();
  save.coins = 5000;
  save.ink = 100;
  save.codexEssence = { flash: 10, flame: 0, frost: 0, poison: 0, shadow: 0 };

  assert.equal(canSchoolUpgradeNow(save, CODEX_TREE_SCHOOLS[0]), true);
  assert.equal(canSchoolUpgradeNow(save, CODEX_TREE_SCHOOLS[1]), true);
  save.coins = 0;
  assert.equal(canSchoolUpgradeNow(save, CODEX_TREE_SCHOOLS[1]), false);
  save.coins = 5000;

  const res = resolveCodexSelection('flash', 'flash_crit');
  assert.equal(res.school.id, 'flash');
  assert.equal(res.node.id, 'flash_crit');

  const html = renderCodexSkillTreeHtml(save, 'flash', 'flash_crit');
  assert.ok(html.includes('data-selected-node="flash_crit"'));
  assert.ok(html.includes('data-bar-node="flash_crit"'));
  const selCount = (html.match(/st5-node sel/g) || []).length;
  assert.equal(selCount, 1, 'Exactly one skill tree node should be selected');
  const dotCount = (html.match(/st4-up-dot/g) || []).length;
  assert.equal(dotCount, 5, 'v635: every school is upgradeable with coins alone, so each school tab shows the dot');
});

test('v5 growth renders top combat power bar with delta tracking and bottom sticky multiplier bar', async () => {
  const { renderGearSheetHtml, trackCombatPowerDelta, resetCombatPowerTracker } = await import('../../v2/js/modules/gearSheetView.js');
  const { newSaveMeta, CFG } = await import('../../v2/js/meta.js');

  resetCombatPowerTracker();
  assert.deepEqual(trackCombatPowerDelta(200), { power: 200, delta: 0 });
  assert.deepEqual(trackCombatPowerDelta(224), { power: 224, delta: 24 });

  resetCombatPowerTracker();
  const save = newSaveMeta();
  save.coins = 5000;
  const html1 = renderGearSheetHtml({ save, cfg: CFG, statUnlocked: () => true, swordBlueprint: () => true, curStage: 1 });
  assert.ok(html1.includes('g5-power-bar') && html1.includes('g5-mul-sticky'));
  assert.ok(html1.indexOf('g5-power-bar') < html1.indexOf('g4-list'), 'Power bar appears above list');
  assert.ok(html1.indexOf('g4-list') < html1.indexOf('g5-mul-sticky'), 'Multiplier bar appears below list in thumb zone');

  save.atkLv = (save.atkLv || 0) + 2;
  const html2 = renderGearSheetHtml({ save, cfg: CFG, statUnlocked: () => true, swordBlueprint: () => true, curStage: 1 });
  assert.ok(html2.includes('g5-pw-delta'), 'Upgrading stats surfaces positive +delta power feedback');
});

test('v5 codex 3d detail card renders species info, category, and bonus for all species', async () => {
  const { codexSpeciesDetailOf, renderCodexDetailCardHtml } = await import('../../v2/js/modules/codexView.js');
  const { newSaveMeta } = await import('../../v2/js/meta.js');

  const save = newSaveMeta();
  const info = codexSpeciesDetailOf('baekgol_skeleton', save, 5);
  assert.equal(info.name, '백골 무사');
  assert.equal(info.cat, '귀물');
  const card = renderCodexDetailCardHtml('baekgol_skeleton', save, 5);
  assert.ok(card.includes('백골 무사') && card.includes('도감 보너스 엽전 +5%'));
});

test('v613 supply tab: zero undefined strings and all supply icons exist on disk', async () => {
  const { supplyRowsOf, renderGearSheetHtml, setActiveGearRail } = await import('../../v2/js/modules/gearSheetView.js');
  const save = { stage: 6, coins: 1200, ink: 10, energy: { cur: 50, updatedAt: Date.now(), boughtDate: '2026-12-25', boughtCount: 0 } };
  const rows = supplyRowsOf(save);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'bless');
  for (const r of rows) {
    assert.ok(!String(r.badge).includes('undefined'), 'badge must not contain undefined: ' + r.badge);
    assert.ok(!String(r.delta).includes('undefined'), 'delta must not contain undefined: ' + r.delta);
    assert.ok(!String(r.costTxt).includes('undefined'), 'costTxt must not contain undefined: ' + r.costTxt);
    const m = /assets\/ui\/([a-z0-9_]+\.webp)/i.exec(r.art);
    assert.ok(m, 'supply row must have valid webp icon: ' + r.art);
    assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/ui', m[1])), 'supply icon file must exist: ' + m[1]);
  }
  setActiveGearRail('supply');
  const html = renderGearSheetHtml({ save, cfg: {}, statUnlocked: {}, swordBlueprint: {}, curStage: 6 });
  assert.ok(!html.includes('undefined'), 'rendered supply html must contain zero undefined');
  assert.ok(!html.includes('ico_bless.webp'), 'legacy 404 ico_bless.webp must not appear');
  setActiveGearRail('stat');
});

test('v613 result screen: single source of truth for goal & CTA and no duplicate death cause', async () => {
  const { computeNextGoalProgress, resolveResultGoalAction } = await import('../../v2/js/modules/economy.js');
  const save = { stage: 6, coins: 5000, ink: 50, swords: { owned: { muk: true }, equipped: 'muk', forge: { muk: 0 } }, stars: { 1: 3 } };
  const gp = computeNextGoalProgress(save, {});
  const act = resolveResultGoalAction(save, {});
  assert.ok(gp && act, 'goal and action must resolve');
  assert.equal(act.label, gp.label, 'CTA target must match next goal label');
  assert.ok(act.ctaLabel.includes(gp.label), 'CTA text must reference the exact same next goal');
  const rlSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/runLoop.js'), 'utf8');
  assert.match(rlSrc, /resolveResultGoalAction/, 'runLoop must use single source of truth resolveResultGoalAction');
  assert.match(rlSrc, /_rawWhy !== msg/, 'runLoop must not duplicate defeat message in defeat review card');
});

test('v613/Phase1 cloak shader: glbhero.js isolates M_Skin/M_Hair_Blindfold from M_Cloth and keeps sword meshes isolated', () => {
  const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbhero.js'), 'utf8');
  assert.ok(glbSrc.includes('isSkinSlot') && glbSrc.includes('isClothSlot'), 'Phase 1 separates skin/hair/cloth material slots');
  assert.ok(glbSrc.includes('isCloakBody'), 'glbhero.js must tag only M_Cloth with isCloakBody');
  assert.ok(glbSrc.includes('swordMeshes'), 'glbhero.js must keep swordMeshes isolated');
});

test('v615 codex master-detail 3-tab structure, 5-category filter, and prev/next cycling', async () => {
  const { CODEX_TABS, CODEX_FILTERS, codexSpeciesCategoryOf, codexFilterSpecies, codexCycleSpecies } = await import('../../v2/js/modules/codexView.js');
  assert.deepEqual(CODEX_TABS.map((t) => t[1]), ['도감', '이야기', '진화·기믹']);
  assert.deepEqual(CODEX_FILTERS.map((f) => f[1]), ['전체', '일반', '중간보스', '보스', '비경']);
  assert.equal(codexSpeciesCategoryOf('ash_gatekeeper_midboss'), 'midboss');
  assert.equal(codexSpeciesCategoryOf('dokkaebi_boss'), 'boss');
  const bosses = codexFilterSpecies('boss');
  assert.equal(bosses.length, 4);
  assert.equal(codexCycleSpecies(bosses, bosses[0][0], 1), bosses[1][0]);
  assert.equal(codexCycleSpecies(bosses, bosses[0][0], -1), bosses[bosses.length - 1][0]);

  const html = fs.readFileSync(path.join(ROOT, 'v2/index.html'), 'utf8');
  assert.ok(html.includes('id="codexDetailModal"'), 'Codex detail 3D modal container must exist');
  assert.ok(html.includes('class="result-primary-row"'), 'Result overlay must have 2-col primary action row');
});
