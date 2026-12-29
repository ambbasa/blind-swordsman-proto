import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bossArchetypeWeight, CINE_MOTION_PROFILES, startBossCinematicMotion, stepBossCinematicMotion } from '../../v2/js/modules/bossCinematicMotion.js';

function makeMockBoss(species) {
  const mkAct = () => ({
    paused: false, ts: 1,
    setEffectiveTimeScale(v) { this.ts = v; }
  });
  return {
    species,
    lockT: 0,
    cur: 'idle',
    actions: { idle: mkAct(), stagger: mkAct(), hit: mkAct(), cast: mkAct(), slam: mkAct(), death: mkAct() }
  };
}

const playOnlyMock = (G, name, _fade, _from, ts) => {
  if (!G.actions[name]) return false;
  G.cur = name;
  G.actions[name].setEffectiveTimeScale(ts);
  return true;
};

/* 1. Archetype weight differentiation */
const wL = bossArchetypeWeight('dokkaebi_boss');
const wM = bossArchetypeWeight('jeoseung_boss');
const wF = bossArchetypeWeight('bone_ferryman_midboss');
assert.ok(wL.holdMul < wM.holdMul, 'Giant bosses must have heavier (slower) anticipation holdMul than humanoid bosses');
assert.ok(wL.recoverHold > wM.recoverHold, 'Giant bosses must hold recovery longer than humanoid bosses');
assert.equal(wF.tier, 'S+');

/* 2. Parry recoil: impact freeze -> stagger slow -> rebound */
const b1 = makeMockBoss('jeoseung_boss');
assert.equal(startBossCinematicMotion(b1, 'parryRecoil', playOnlyMock), true);
assert.equal(b1.cur, 'stagger');
assert.equal(b1.actions.stagger.paused, true, 'parryRecoil must freeze skeleton on impact frame');
assert.equal(stepBossCinematicMotion(b1, 0.03), true);
assert.equal(b1.actions.stagger.paused, true);
assert.equal(stepBossCinematicMotion(b1, 0.04), true);
assert.equal(b1.actions.stagger.paused, false, 'parryRecoil must unpause after freeze window');
assert.equal(b1.actions.stagger.ts, CINE_MOTION_PROFILES.parryRecoil.tsA);
for (let i = 0; i < 12; i++) stepBossCinematicMotion(b1, 0.04);
assert.equal(b1._cineMot.active, false, 'parryRecoil must cleanly hand back control when finished');

/* 3. Phase awaken: slow buildup -> explosive strike acceleration */
const b2 = makeMockBoss('dokkaebi_boss');
assert.equal(startBossCinematicMotion(b2, 'phaseAwaken', playOnlyMock), true);
assert.equal(b2.cur, 'cast');
stepBossCinematicMotion(b2, 0.05);
const slowTs = b2.actions.cast.ts;
for (let i = 0; i < 16; i++) stepBossCinematicMotion(b2, 0.04);
assert.ok(b2.actions.cast.ts > slowTs * 2.5, 'phaseAwaken must accelerate explosively after buildup');

/* 4. Source wiring & zero-relink rim-light contract */
const bcSrc = fs.readFileSync('v2/js/modules/bossCinematic.js', 'utf8');
assert.ok(bcSrc.includes('orbitRad') && bcSrc.includes('phase:'), 'bossCinematic.js must define orbitRad and phase dynamic cam profile');
assert.ok(bcSrc.includes('syncDynRimLight'), 'bossCinematic.js must reuse pre-placed bossIntroRimLight without scene.add');
const rlSrc = fs.readFileSync('v2/js/modules/runLoop.js', 'utf8');
assert.ok(rlSrc.includes('_dcam.orbitRad'), 'runLoop.js must apply horizontal dynamic camera orbitRad');

console.log('[soulslikeCinematicMotion.test] ALL PASSED');
