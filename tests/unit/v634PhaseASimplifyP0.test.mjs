// v634 Phase A: 하단 2탭 · 로비 다이어트 · 기력 제거 · 재화 2종 통합 · P0 3건 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v634 bottom dock has exactly 2 tabs (전투 · 성장) and lobby quick rail is removed', () => {
  const html = read('v2/index.html');
  const start = html.indexOf('id="appShellDock"');
  const dock = html.slice(start, html.indexOf('</nav>', start));
  const labels = [...dock.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1].trim());
  assert.deepEqual(labels, ['전투', '성장']);
  for (const id of ['btnDockCodexTree', 'btnDaily', 'btnQuickAttend', 'btnCodex', 'btnTrain"', 'btnLobbyEnergy', 'lobbyInk', 'lobbyEnergy']) {
    assert.equal(html.includes('id="' + id + '"'), false, 'lobby must not expose ' + id);
  }
  for (const id of ['btnGrowthCodexTree', 'btnGrowthCodex', 'btnGrowthRewards', 'btnGrowthDungeon', 'btnGrowthTrain', 'lobbyYeongokPill']) {
    assert.ok(html.includes('id="' + id + '"'), 'growth hub entry ' + id);
  }
  assert.match(html, /id="lobbyYeongokPill"[^>]*hidden/);
});

test('v634 legacy save currencies migrate once into coins without NaN or negatives', async () => {
  const { migrateMetaV4, newSaveMeta } = await import('../../v2/js/meta.js');
  const { LEGACY_COIN_RATES } = await import('../../v2/js/modules/currencyUnify.js');
  const legacy = {
    version: 4, coins: 1000, ink: 10, steel: 2, jade: 3, jadeInk: 50, stage: 6,
    codexEssence: { flash: 4, flame: 1, frost: 0, poison: 0, shadow: 2 },
    energy: { cur: 12, updatedAt: Date.now(), boughtDate: '', boughtCount: 0 },
    stamina: 7,
    trails: { owned: { ink: 1, gold_leaf: 1 }, equipped: 'gold_leaf' }
  };
  const expected = 1000 + 10 * LEGACY_COIN_RATES.ink + 2 * LEGACY_COIN_RATES.steel + 3 * LEGACY_COIN_RATES.jade
    + 50 * LEGACY_COIN_RATES.jadeInk + (4 + 1 + 2) * LEGACY_COIN_RATES.essence;
  assert.doesNotThrow(() => migrateMetaV4(legacy));
  assert.equal(legacy.coins, expected);
  assert.equal(legacy.ink, 0);
  assert.equal(legacy.steel, 0);
  assert.equal(legacy.jade, 0);
  assert.equal(legacy.jadeInk, 0);
  assert.deepEqual(legacy.codexEssence, { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 });
  assert.equal(legacy.yeongok, 0, 'new hard currency starts at 0; old jade went to coins');
  assert.equal(legacy.currencyV634, 1);
  assert.equal(legacy.energy.cur, 12, 'legacy energy field loads untouched');
  assert.equal(legacy.trails.equipped, 'gold_leaf', 'legacy trail record preserved');
  migrateMetaV4(legacy);
  migrateMetaV4(legacy);
  assert.equal(legacy.coins, expected, 'no double conversion');

  const bad = { coins: 'abc', ink: -5, steel: NaN, jade: Infinity, jadeInk: 3, codexEssence: { flash: -2 }, energy: 'broken', stamina: null };
  assert.doesNotThrow(() => migrateMetaV4(bad));
  assert.equal(bad.coins, 3 * LEGACY_COIN_RATES.jadeInk);
  assert.ok(Number.isFinite(bad.coins) && bad.coins >= 0);
  assert.equal(bad.yeongok, 0);

  const fresh = newSaveMeta();
  migrateMetaV4(fresh);
  assert.equal(fresh.coins || 0, 0);
  assert.equal(fresh.yeongok, 0);
});

test('v634 all growth costs are coins only', async () => {
  const { codexNodeCost } = await import('../../v2/js/meta.js');
  const { forgeCostOf } = await import('../../v2/js/modules/economy.js');
  for (let lv = 0; lv < 5; lv++) {
    const c = codexNodeCost(lv);
    assert.ok(c.coins > 0 && c.ink === 0 && c.essence === 0, 'codex lv ' + lv);
  }
  for (let lv = 0; lv < 10; lv++) {
    const f = forgeCostOf(lv);
    assert.ok(f.coins > 0 && f.ink === 0 && f.steel === 0, 'forge lv ' + lv);
  }
  const { relicEngraveCost } = await import('../../v2/js/modules/dailyDungeon.js');
  for (let lv = 0; lv < 5; lv++) {
    const e = relicEngraveCost(lv);
    assert.ok(e.coins > 0 && e.jade === 0, 'engrave lv ' + lv);
  }
  const { samsaraSinkCost } = await import('../../v2/js/modules/samsaraSink.js');
  for (const id of ['blade', 'aegis', 'insight']) {
    const c = samsaraSinkCost(id, 0);
    assert.ok(c.coins > 0 && !c.ink && !c.steel && !c.jade, 'samsara ' + id);
  }
  const { canUpgradeCodexNode } = await import('../../v2/js/modules/codexSkillTree.js');
  const { newSaveMeta } = await import('../../v2/js/meta.js');
  const { lobbyUnlockState } = await import('../../v2/js/modules/economy.js');
  const s = newSaveMeta();
  s.stage = 2;
  s.coins = 5000;
  assert.equal(lobbyUnlockState(s).codexTree, true, 'codex tree opens at chapter 2');
  assert.equal(canUpgradeCodexNode(s, 'flash_atk').ok, true, 'chapter 2 first codex upgrade with coins only');
});

test('v634 stamina no longer gates stage entry or dungeon second run', async () => {
  const stage = read('v2/js/modules/stageFlow.js');
  assert.match(stage, /function checkEnergyGate\(opts\) \{\s*void opts;\s*return true;\s*\}/);
  const { canEnterDailyDungeon, completeDailyDungeon } = await import('../../v2/js/modules/dailyDungeon.js');
  const { newSaveMeta } = await import('../../v2/js/meta.js');
  const s = newSaveMeta();
  s.stage = 10;
  s.energy = { cur: 0, updatedAt: Date.now(), boughtDate: '', boughtCount: 0 };
  const dk = '2026-12-07';
  completeDailyDungeon(s, 'vault', Date.now(), dk, { tier: 0 });
  const c2 = canEnterDailyDungeon(s, 'vault', Date.now(), dk, { tier: 0 });
  assert.equal(c2.cost, 0);
  assert.notEqual(c2.reason, 'energy');
});

test('v634 attendance day 7 grants coins only and never equips gold_leaf', async () => {
  const { ATTENDANCE_REWARDS, newSaveMeta } = await import('../../v2/js/meta.js');
  const { claimAttendanceReward } = await import('../../v2/js/modules/retention.js');
  const d7 = ATTENDANCE_REWARDS[6];
  assert.equal(d7.trail, undefined);
  assert.equal(d7.ink, 0);
  assert.ok(d7.coins >= 2250);
  assert.equal(read('v2/js/meta.js').includes('7일 출석 최종 보상'), false);
  const s = newSaveMeta();
  s.attend = { days: 6, lastDate: '' };
  s.trails = { owned: { ink: 1 }, equipped: 'ink' };
  const before = s.coins || 0;
  const res = claimAttendanceReward(s, '2026-12-27');
  assert.equal(res.day, 7);
  assert.equal(s.coins, before + d7.coins);
  assert.equal(s.trails.equipped, 'ink');
  assert.equal(s.trails.owned.gold_leaf, undefined);
});

test('v634 off-ring direction warning is drawn by default and old bell widens detection', () => {
  const ov = read('v2/js/modules/overlay2d.js');
  assert.ok(ov.includes('function drawOffRingWarnings(ctx)'));
  assert.ok(ov.includes('drawOffRingWarnings(ctx);'));
  const fn = ov.slice(ov.indexOf('function drawOffRingWarnings'), ov.indexOf('function drawOverlays'));
  assert.ok(fn.includes("relicOn(rt.save, 'oldbell')"));
  assert.match(fn, /bell \? 3\.2 : 2\.2/);
  assert.ok(fn.includes('shown < 3'));
  assert.ok(fn.includes('R * 1.08'));
  assert.ok(fn.includes('lighter'));
  assert.equal(fn.includes('rgba(8,6,6'), false);
  assert.equal(fn.includes('stroke(); ctx.stroke()'), false);
  assert.equal(/if \(!bell\) return/.test(fn), false);
});
