import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  BOSS_VISION_CONFIG,
  isBossVisionActive,
  stepBossVision,
  computeVisionRadius,
  computeVisionFogAmount
} from '../../v2/js/modules/bossVision.js';
import { createRunState } from '../../v2/js/modules/state.js';

test('v650: wave mode preserves exact base ringR (3.92m -> 6.25m) and fog amount', () => {
  const S = { playing: true, boss: null, bossVisionT: 0 };
  assert.equal(isBossVisionActive(S), false);
  for (let i = 0; i < 60; i++) stepBossVision(S, 1 / 60);
  assert.equal(S.bossVisionT, 0);
  assert.equal(computeVisionRadius(S, 3.92), 3.92);
  assert.equal(computeVisionRadius(S, 6.25), 6.25);
  assert.equal(computeVisionFogAmount(S, 0.9), 0.9);
});

test('v650: boss encounter smoothly opens vision to >= 8.4m over ~0.95s and softens outer fog', () => {
  const S = { playing: true, boss: { alive: true, hidden: false }, bossVisionT: 0 };
  assert.equal(isBossVisionActive(S), true);
  let prev = computeVisionRadius(S, 3.92);
  assert.equal(prev, 3.92);
  // Step halfway (~0.45s)
  for (let i = 0; i < 27; i++) {
    stepBossVision(S, 1 / 60);
    const cur = computeVisionRadius(S, 3.92);
    assert.ok(cur >= prev, 'vision radius should increase monotonically during opening');
    prev = cur;
  }
  assert.ok(prev > 5.0 && prev < BOSS_VISION_CONFIG.openRadius, 'mid-transition radius should be intermediate');
  // Complete opening (~1.0s total)
  for (let i = 0; i < 40; i++) stepBossVision(S, 1 / 60);
  assert.equal(S.bossVisionT, 1);
  assert.equal(computeVisionRadius(S, 3.92), BOSS_VISION_CONFIG.openRadius);
  assert.equal(computeVisionRadius(S, 6.25), BOSS_VISION_CONFIG.openRadius);
  assert.equal(computeVisionFogAmount(S, 0.9), BOSS_VISION_CONFIG.bossFogAmount);
});

test('v650: boss defeat closes vision back to wave ringR and new run resets bossVisionT to 0', () => {
  const S = { playing: true, boss: { alive: true, hidden: false }, bossVisionT: 1 };
  S.boss.alive = false;
  assert.equal(isBossVisionActive(S), false);
  for (let i = 0; i < 45; i++) stepBossVision(S, 1 / 60);
  assert.equal(S.bossVisionT, 0);
  assert.equal(computeVisionRadius(S, 4.8), 4.8);
  assert.equal(computeVisionFogAmount(S, 0.9), 0.9);

  const fresh = createRunState({
    stageNo: 1,
    st: { id: 1, name: '1장', time: 180, spiritCap: 3 },
    cfg: { hpBase: 150, dmg: 10, magnetR: 2.2, spiritCapStart: 3 },
    save: { coins: 0 },
    shapeUnlock: ['circle'],
    mapId: 'bamboo',
    opts: {}
  });
  assert.equal(fresh.bossVisionT, 0);
});

test('v650: wave_level_measure.json and sim_report.json verify zero Idle and monotonic skill progression', () => {
  const wPath = '/workspace/siman-boss-mixamo/audit_v608/v650_vision_balance/wave_level_measure.json';
  const rPath = '/workspace/siman-boss-mixamo/audit_v608/v650_vision_balance/sim_report.json';
  assert.ok(existsSync(wPath), 'wave_level_measure.json must exist');
  assert.ok(existsSync(rPath), 'sim_report.json must exist');
  const w = JSON.parse(readFileSync(wPath, 'utf8'));
  for (const k of ['stage_1', 'stage_4', 'stage_8', 'stage_12', 'stage_16', 'stage_20']) {
    assert.ok(w.stages[k] && w.stages[k].avgLevel >= 5 && w.stages[k].reachedBoss >= 10, k + ' wave measure valid');
  }
  const rep = JSON.parse(readFileSync(rPath, 'utf8'));
  assert.equal(rep.version, 'v650');
  for (const g of ['midboss', 'final', 'samsara', 'dungeon']) {
    for (const a of ['novice', 'normal', 'skilled', 'masher']) {
      assert.equal(rep.table[g][a].idleErrors, 0, g + '.' + a + ' must have 0 idleErrors');
    }
  }
  for (const g of ['midboss', 'final', 'samsara']) {
    assert.ok(rep.table[g].skilled.clearRate >= rep.table[g].normal.clearRate, g + ' skilled >= normal');
    assert.ok(rep.table[g].normal.clearRate >= rep.table[g].novice.clearRate, g + ' normal >= novice');
  }
});
