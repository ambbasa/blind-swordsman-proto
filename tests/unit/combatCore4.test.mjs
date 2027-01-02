import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AUDIO_LEAD_SPEC,
  TELEGRAPH_HOLD_SPEC,
  MERCY_FRAME_CFG,
  BOSS_DAMAGE_TIERS,
  DESPERATION_CFG,
  getTelegraphHoldSpec,
  triggerAudioLeadTelegraph,
  stepTelegraphHold,
  enforceTelegraphHoldFloor,
  tryApplyMercyFrame,
  stepMercyTimers,
  evaluateBossDamageTier,
  syncBossVisualDamageState,
  tryStartDesperationFinisher,
  stepDesperationFinisher
} from '../../v2/js/modules/combatCore4.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

test('1) Audio-Lead Telegraph + Hold spec enforces 80-120ms lead and deterministic stages', () => {
  for (const [key, spec] of Object.entries(TELEGRAPH_HOLD_SPEC)) {
    assert.ok(
      spec.audioLeadSec >= AUDIO_LEAD_SPEC.minLeadSec && spec.audioLeadSec <= AUDIO_LEAD_SPEC.maxLeadSec,
      `${key} audioLeadSec (${spec.audioLeadSec}) must be within 80-120ms`
    );
    assert.ok(spec.holdStartSec > spec.audioLeadSec, `${key} holdStartSec must follow audio lead`);
    assert.ok(spec.holdEndSec > spec.holdStartSec, `${key} holdEndSec must follow holdStartSec`);
  }

  const audioCalls = [];
  const ringCalls = [];
  const rt = {
    audio: {
      gong: () => audioCalls.push('gong'),
      drum: () => audioCalls.push('drum'),
      bell: (_t, k) => audioCalls.push('bell:' + k),
      whiff: () => audioCalls.push('whiff')
    },
    three: {
      vfx3d: {
        spawnShockRing: (x, z, opts) => ringCalls.push({ x, z, opts })
      }
    }
  };
  const z = { x: 2, z: 3, shape: 'circle' };
  const hold = triggerAudioLeadTelegraph(rt, z, 'gold', 'kiai');
  assert.equal(hold.stage, 'audio_lead');
  assert.equal(z.cue.visualReady, false);
  assert.deepEqual(audioCalls, ['gong'], 'audio must fire immediately at t=0 before visual flash');
  assert.equal(ringCalls.length, 0, 'visual shock ring must not fire before audioLeadSec');

  // Step 50ms: still in audio_lead
  stepTelegraphHold(rt, z, 0.05);
  assert.equal(z.telegraphHold.stage, 'audio_lead');
  assert.equal(z.cue.visualReady, false);

  // Step another 60ms (total 110ms >= 100ms): visual reveals -> windup
  stepTelegraphHold(rt, z, 0.06);
  assert.equal(z.telegraphHold.stage, 'windup');
  assert.equal(z.cue.visualReady, true);
  assert.equal(ringCalls.length, 1);
  assert.ok(audioCalls.includes('bell:bolt'));

  // Step into Hold window (total 0.45s inside 0.42..0.66s)
  stepTelegraphHold(rt, z, 0.34);
  assert.equal(z.telegraphHold.stage, 'hold');
  assert.equal(z.telegraphHold.inHold, true);
  assert.equal(z.telegraphHold.holdFlashFired, true);

  // Floor check ensures telegraph never ends before holdEndSec + 0.08
  assert.ok(enforceTelegraphHoldFloor(z, 0.30) >= getTelegraphHoldSpec('gold', 'kiai').holdEndSec + 0.08);

  // Step past holdEndSec -> release
  stepTelegraphHold(rt, z, 0.30);
  assert.equal(z.telegraphHold.stage, 'release');
  assert.equal(z.telegraphHold.active, false);
});

test('2) Mercy Frame clamps lethal blow from HP>=2 to 1HP, grants invuln, and respects cooldown/cap', () => {
  const events = [];
  const judges = [];
  const rt = {
    S: { hp: 25, hero: { x: 0, z: 0 }, stageNo: 2, iframe: 0, hitIframe: 0, slowT: 0 },
    spawnFloater: () => {},
    showJudge: (m) => judges.push(m),
    audio: { bell: () => {} },
    telemetry: { event: (name, payload) => events.push({ name, payload }) }
  };

  // Non-lethal hit does not trigger Mercy
  rt.S.hp = 25 - 10;
  let res = tryApplyMercyFrame(rt, 25, 10);
  assert.equal(res.triggered, false);

  // Lethal blow from 15 HP -> clamps to 1 HP with 0.85s invuln
  rt.S.hp = 15 - 30;
  res = tryApplyMercyFrame(rt, 15, 30);
  assert.equal(res.triggered, true);
  assert.equal(rt.S.hp, 1);
  assert.equal(rt.S.mercyInvulnT, MERCY_FRAME_CFG.invulnSec);
  assert.ok(rt.S.iframe >= MERCY_FRAME_CFG.invulnSec);
  assert.ok(rt.S.hitIframe >= MERCY_FRAME_CFG.invulnSec);
  assert.equal(rt.S.mercyCount, 1);
  assert.equal(judges[0], '1HP 생존!');
  assert.equal(events[0].name, 'mercy_frame');

  // Cannot trigger again while on cooldown
  rt.S.hp = 10 - 20;
  res = tryApplyMercyFrame(rt, 10, 20);
  assert.equal(res.triggered, false);
  assert.equal(res.reason, 'cooldown');

  // Tick down timers past cooldown, but already at 1HP -> cannot trigger (prevents immortality)
  stepMercyTimers(rt.S, 30);
  assert.equal(rt.S.mercyInvulnT, 0);
  assert.equal(rt.S.mercyCd, 0);
  rt.S.hp = 1 - 10;
  res = tryApplyMercyFrame(rt, 1, 10);
  assert.equal(res.triggered, false);
  assert.equal(res.reason, 'low_hp');

  // Second charge works if healed back >= 2 HP, then hits maxPerStage cap
  rt.S.hp = 8 - 15;
  res = tryApplyMercyFrame(rt, 8, 15);
  assert.equal(res.triggered, true);
  assert.equal(res.remainingCharges, 0);

  stepMercyTimers(rt.S, 30);
  rt.S.hp = 8 - 15;
  res = tryApplyMercyFrame(rt, 8, 15);
  assert.equal(res.triggered, false);
  assert.equal(res.reason, 'exhausted');
});

test('3) Boss 66% / 33% visual damage states transition monotonically and update materials safely', () => {
  assert.equal(evaluateBossDamageTier(100, 100), 0);
  assert.equal(evaluateBossDamageTier(67, 100), 0);
  assert.equal(evaluateBossDamageTier(66, 100), 1);
  assert.equal(evaluateBossDamageTier(34, 100), 1);
  assert.equal(evaluateBossDamageTier(33, 100), 2);
  assert.equal(evaluateBossDamageTier(1, 100), 2);

  let hexSet = null;
  let rimHexSet = null;
  const mockMat = {
    emissive: { setHex: (h) => { hexSet = h; } },
    emissiveIntensity: 0.05,
    roughness: 0.6
  };
  const z = {
    alive: true, hp: 80, maxHp: 100, x: 1, z: 2,
    obj: {
      userData: {
        m3d: { glb: {} },
        rim: { material: { color: { setHex: (h) => { rimHexSet = h; } }, opacity: 0.5 } }
      },
      traverse: (fn) => fn({ isMesh: true, material: mockMat })
    }
  };
  const floaters = [];
  const rt = {
    S: { hitstop: 0, shake: 0 },
    audio: { drum: () => {} },
    spawnFloater: (_x, _z, txt) => floaters.push(txt)
  };

  // At 80% -> intact
  let out = syncBossVisualDamageState(rt, z);
  assert.equal(out.changed, false);
  assert.equal(z.dmgTier, 0);

  // Drop to 65% -> tier 1 (cracked)
  z.hp = 65;
  out = syncBossVisualDamageState(rt, z);
  assert.equal(out.changed, true);
  assert.equal(z.dmgTier, 1);
  assert.equal(z.dmgStateId, 'cracked');
  assert.equal(hexSet, BOSS_DAMAGE_TIERS[1].emissiveHex);
  assert.equal(rimHexSet, BOSS_DAMAGE_TIERS[1].rimHex);
  assert.equal(z.obj.userData.m3d.dmgTier, 1);
  assert.equal(floaters[0], '갑주 균열!');

  // Drop to 30% -> tier 2 (fractured)
  z.hp = 30;
  out = syncBossVisualDamageState(rt, z);
  assert.equal(out.changed, true);
  assert.equal(z.dmgTier, 2);
  assert.equal(z.dmgStateId, 'fractured');
  assert.equal(hexSet, BOSS_DAMAGE_TIERS[2].emissiveHex);
  assert.ok(mockMat.roughness > 0.7);
  assert.equal(floaters[1], '형체 파손!');

  // Headless boss without z.obj never throws
  const headlessBoss = { alive: true, hp: 20, maxHp: 100 };
  const hOut = syncBossVisualDamageState(rt, headlessBoss);
  assert.equal(hOut.changed, true);
  assert.equal(headlessBoss.dmgTier, 2);
});

test('4) HP 15% Desperation Finisher triggers once, runs 2 waves, and opens 3s groggy punish window', () => {
  const judges = [];
  let hurtCalls = 0;
  let punishDur = 0;
  let addedCharge = 0;
  const rt = {
    S: { elapsed: 50, stageNo: 4, hero: { x: 10, z: 0 }, slowT: 0, shake: 0, hitIframe: 0 },
    dist: (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)),
    showJudge: (m) => judges.push(m),
    addCharge: (n) => { addedCharge += n; },
    audio: { gong: () => {}, drum: () => {}, explode: () => {}, bell: () => {} }
  };
  const z = { alive: true, hp: 20, maxHp: 100, x: 0, z: 0, state: 'walk', stateT: 0 };

  // Above 15% -> does not trigger
  assert.equal(tryStartDesperationFinisher(rt, z), false);

  // At 15% -> triggers once
  z.hp = 15;
  assert.equal(tryStartDesperationFinisher(rt, z), true);
  assert.equal(z.state, 'desperation');
  assert.equal(z.desperationTriggered, true);
  assert.equal(z.telegraphHold.color, 'desperation');
  assert.equal(judges[0], '최후의 발악!');

  // Cannot re-trigger
  assert.equal(tryStartDesperationFinisher(rt, z), false);

  const helpers = {
    heroHurtForce: () => { hurtCalls++; return true; },
    bossJustDodge: () => {},
    triggerBossPunishWindow: (_rt, _z, dur) => { punishDur = dur; }
  };

  // Advance telegraph phase cleanly (hero is outside burstRadius=6.4 at x=10)
  for (let i = 0; i < 30; i++) {
    const dt = 0.1;
    z.stateT += dt;
    stepTelegraphHold(rt, z, dt);
    if (z.state === 'desperation') stepDesperationFinisher(rt, z, dt, helpers);
  }

  assert.equal(hurtCalls, 0, 'hero outside safe radius takes no damage');
  assert.equal(z.state, 'groggy', 'boss enters groggy punish state after desperation');
  assert.equal(z.groggyDur, DESPERATION_CFG.postPunishSec);
  assert.equal(punishDur, DESPERATION_CFG.postPunishSec);
  assert.equal(addedCharge, 20, 'clean survival grants charge bonus');
  assert.ok(judges.includes('발악 파훼! 처형 기회!'));
});

test('Wiring check: runtime modules import combatCore4 with v716 cache query', () => {
  const files = [
    'v2/js/modules/enemySpecials.js',
    'v2/js/modules/bossPhaseRites.js',
    'v2/js/modules/bossEngine.js',
    'v2/js/modules/runLoop.js'
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /combatCore4\.js\?v=v716/, `${rel} must import combatCore4.js?v=v716`);
  }
});
