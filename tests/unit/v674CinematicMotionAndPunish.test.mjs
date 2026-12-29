import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CINE_MOTION_PROFILES,
  sampleCineTimeScale,
  startBossCinematicMotion,
  stepBossCinematicMotion
} from '../../v2/js/modules/bossCinematicMotion.js';
import {
  triggerBossPunishWindow,
  maybeHintFirstBossParry,
  emitPhaseAwakeningVfx
} from '../../v2/js/modules/bossPoiseDuel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeFakeBossRig(species = 'ash_gatekeeper_midboss') {
  const mkAct = () => ({ paused: false, ts: 1, setEffectiveTimeScale(v) { this.ts = v; } });
  return {
    species,
    lockT: 0,
    root: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0.5, z: 0 } },
    actions: { stagger: mkAct(), hit: mkAct(), cast: mkAct(), slam: mkAct(), death: mkAct(), idle: mkAct() }
  };
}

test('v674: sampleCineTimeScale produces smooth continuous S-curve interpolation across split', () => {
  const st = { t: 0.1, dur: 0.72, freeze: 0, split: 0.44, tsA: 0.14, tsB: 2.15 };
  const s0 = sampleCineTimeScale({ ...st, t: 0.10 });
  const sMid = sampleCineTimeScale({ ...st, t: 0.44 });
  const s1 = sampleCineTimeScale({ ...st, t: 0.68 });
  assert.ok(Math.abs(s0 - 0.14) < 1e-6);
  assert.ok(sMid > 0.5 && sMid < 1.8, 'midpoint smoothly blends between tsA and tsB');
  assert.ok(Math.abs(s1 - 2.15) < 1e-6);
});

test('v674: procedural body pose animates parryRecoil, phaseAwaken (and phaseRoar alias), punishExhaust and cleanly resets on finish', () => {
  assert.ok(CINE_MOTION_PROFILES.punishExhaust, 'punishExhaust profile must exist');
  const G = makeFakeBossRig('dokkaebi_boss');
  const playOnly = () => true;

  // phaseRoar alias resolves to phaseAwaken
  assert.equal(startBossCinematicMotion(G, 'phaseRoar', playOnly), true);
  assert.equal(G._cineMot.name, 'phaseAwaken');
  // Step into crouch phase
  stepBossCinematicMotion(G, 0.05);
  stepBossCinematicMotion(G, 0.05);
  assert.ok(G.root.rotation.x > 0, 'awaken crouch leans forward');
  assert.ok(G.root.position.y < 0.5, 'awaken crouch lowers root y');
  // Step to completion
  for (let i = 0; i < 30; i++) stepBossCinematicMotion(G, 0.05);
  assert.equal(G._cineMot.active, false);
  assert.equal(G.root.rotation.x, 0);
  assert.equal(G.root.rotation.y, 0);
  assert.equal(G.root.rotation.z, 0);
  assert.equal(G.root.position.y, 0.5, 'baseY must restore cleanly');

  // punishExhaust leans forward then resets
  assert.equal(startBossCinematicMotion(G, 'punishExhaust', playOnly), true);
  for (let i = 0; i < 5; i++) stepBossCinematicMotion(G, 0.05);
  assert.ok(G.root.rotation.x > 0.02, 'punishExhaust visibly leans boss forward');
  for (let i = 0; i < 25; i++) stepBossCinematicMotion(G, 0.05);
  assert.equal(G.root.rotation.x, 0);
});

test('v674: triggerBossPunishWindow, phaseAwaken fix, and Stage 1 first-parry hint behave deterministically', () => {
  const boss = { alive: true, x: 2, z: -1, obj: { userData: {} } };
  let rings = 0, guides = 0;
  const rt = {
    S: { stageNo: 1, shake: 0 },
    three: { vfx3d: { spawnShockRing() { rings++; } } },
    showGuide() { guides++; }
  };

  assert.equal(emitPhaseAwakeningVfx(rt, boss, 2, 0xff4234), true);
  assert.equal(boss.obj.userData._cineMotReq, 'phaseAwaken', 'must request valid phaseAwaken profile');

  assert.equal(triggerBossPunishWindow(rt, boss, 0.9), true);
  assert.equal(boss.obj.userData._cineMotReq, 'punishExhaust');
  assert.ok(rings >= 3);

  const melee = { tell: 0.72 };
  assert.equal(maybeHintFirstBossParry(rt, boss, melee), true);
  assert.equal(melee.tell, 0.72, 'must not alter deterministic melee tell timing');
  assert.equal(guides, 1);
  assert.equal(maybeHintFirstBossParry(rt, boss, melee), false, 'hint must fire strictly once');

  const bossS4 = { alive: true, obj: { userData: {} } };
  assert.equal(maybeHintFirstBossParry({ S: { stageNo: 4 }, showGuide() { guides++; } }, bossS4, { tell: 0.7 }), false);
  assert.ok(read('v2/js/modules/bossEngine.js').includes('triggerBossPunishWindow'));
  assert.ok(read('v2/js/modules/bossEngine.js').includes('maybeHintFirstBossParry'));
});
