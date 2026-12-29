import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_CINE_TUNING, startBossCinematicMotion } from '../../v2/js/modules/bossCinematicMotion.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v678: stageFlow guards prepareMap/worldReady failures and records __simanLastStartError on failStart', () => {
  const sf = read('v2/js/modules/stageFlow.js');
  assert.ok(sf.includes('window.__simanLastStartError'), 'failStart must expose diagnostic reason');
  assert.ok(sf.includes('try { await rt.worldReady; } catch'), 'prepareMap must not abort start on transient worldReady rejection');
  assert.ok(sf.includes('try { rt.applyStageAtmo(st); rt.switchMap(st.map, st.id); } catch'), 'prepareMap must guard switchMap/atmo prep');
});

test('v678: BOSS_CINE_TUNING gives each of the 4 Act Bosses distinct PhaseRoar and ExecCollapse timing/tremor/amplitude', () => {
  const keys = ['dokkaebi_boss', 'gumiho_boss', 'jeoseung_boss', 'imugi_king_boss'];
  const durs = new Set();
  for (const k of keys) {
    assert.ok(BOSS_CINE_TUNING[k], `missing tuning for ${k}`);
    durs.add(BOSS_CINE_TUNING[k].awakenDur);
  }
  assert.equal(durs.size, 4, 'each Act Boss should have its own distinct awaken duration');
  assert.ok(BOSS_CINE_TUNING.gumiho_boss.awakenDur < BOSS_CINE_TUNING.imugi_king_boss.awakenDur, 'Gumiho should awaken faster than Imugi King');
  assert.ok(BOSS_CINE_TUNING.imugi_king_boss.awakenTremor > BOSS_CINE_TUNING.jeoseung_boss.awakenTremor, 'Imugi King roar should tremor harder than Jeoseung');

  const mkAct = () => ({ paused: false, setEffectiveTimeScale() {} });
  const G_gumi = { species: 'gumiho_boss', actions: { phaseroar: mkAct(), execcollapse: mkAct() }, root: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } } };
  assert.equal(startBossCinematicMotion(G_gumi, 'phaseAwaken', () => true), true);
  assert.equal(G_gumi._cineMot.dur, BOSS_CINE_TUNING.gumiho_boss.awakenDur);
  assert.equal(G_gumi._cineMot.tremor, BOSS_CINE_TUNING.gumiho_boss.awakenTremor);

  const G_imugi = { species: 'imugi_king_boss', actions: { phaseroar: mkAct(), execcollapse: mkAct() }, root: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } } };
  assert.equal(startBossCinematicMotion(G_imugi, 'killSlowMo', () => true), true);
  assert.equal(G_imugi._cineMot.dur, BOSS_CINE_TUNING.imugi_king_boss.collapseDur);
});
