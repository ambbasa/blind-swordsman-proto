import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOSS_DUEL_CFG,
  poiseRegenRateForHpRatio,
  stepBossPoiseRegen,
  resolveParryChainState,
  claimPhaseTransitionOnce,
  emitPhaseAwakeningVfx
} from '../../v2/js/modules/bossPoiseDuel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v673: Sekiro HP-coupled posture regen slows down as boss HP drops and pauses in groggy/stun', () => {
  const rHigh = poiseRegenRateForHpRatio(0.85);
  const rMid = poiseRegenRateForHpRatio(0.55);
  const rLow = poiseRegenRateForHpRatio(0.20);
  assert.ok(rHigh > rMid && rMid > rLow && rLow > 0, 'regen rate must strictly decrease with lower HP');

  const boss = { alive: true, state: 'walk', hp: 180, maxHp: 200, poise: 2, poiseMax: 6, poiseLastHit: 1.0 };
  assert.equal(stepBossPoiseRegen(boss, 3.0, 0.5), false, 'no regen before delay');
  assert.equal(boss._poiseRegening, false);

  assert.equal(stepBossPoiseRegen(boss, 6.0, 1.0), true, 'regen activates after delay');
  assert.equal(boss._poiseRegening, true);
  assert.ok(Math.abs(boss.poise - (2 + BOSS_DUEL_CFG.poiseRegenHighHpRate)) < 1e-6);

  boss.state = 'groggy';
  assert.equal(stepBossPoiseRegen(boss, 7.0, 1.0), false, 'no regen during groggy');
  assert.equal(boss._poiseRegening, false);
});

test('v673: parry chain escalates poise multiplier, stamina refund, and riposte duration then resets after window', () => {
  const S = { elapsed: 10.0 };
  const p1 = resolveParryChainState(S, 10.0);
  const p2 = resolveParryChainState(S, 10.8);
  const p3 = resolveParryChainState(S, 11.5);
  assert.equal(p1.chain, 1);
  assert.equal(p2.chain, 2);
  assert.equal(p3.chain, 3);
  assert.ok(p1.poiseMul < p2.poiseMul && p2.poiseMul < p3.poiseMul);
  assert.ok(p1.staminaRefund < p2.staminaRefund && p2.staminaRefund < p3.staminaRefund);
  assert.ok(p1.riposteDur < p2.riposteDur && p2.riposteDur < p3.riposteDur);

  const reset = resolveParryChainState(S, 15.0);
  assert.equal(reset.chain, 1, 'chain resets after parryChainWindowSec');
});

test('v673: phase transition guard is strictly idempotent and emits 3D awakening VFX', () => {
  const boss = { x: 1, z: -2, obj: { userData: {} } };
  assert.equal(claimPhaseTransitionOnce(boss, 2), true);
  assert.equal(claimPhaseTransitionOnce(boss, 2), false, 'duplicate phase 2 must be ignored');
  assert.equal(claimPhaseTransitionOnce(boss, 3), true, 'phase 3 allowed once');
  assert.equal(claimPhaseTransitionOnce(boss, 3), false);

  let rings = 0, swirls = 0, sparks = 0;
  const rt = {
    S: { shake: 0 },
    three: {
      vfx3d: {
        spawnShockRing() { rings++; },
        spawnSwirl() { swirls++; },
        spawnSparks() { sparks++; }
      }
    }
  };
  assert.equal(emitPhaseAwakeningVfx(rt, boss, 2, 0xff4234), true);
  assert.equal(rings, 2);
  assert.equal(swirls, 1);
  assert.equal(sparks, 1);
  assert.equal(boss.obj.userData._cineMotReq, 'phaseAwaken');
  assert.ok(rt.S.shake >= 0.42);
});

test('v673: engine and HUD wiring connects bossPoiseDuel across mainLoop, parry, phaseRites, saveHud, and CSS', () => {
  assert.ok(read('v2/js/modules/mainLoop.js').includes('stepBossPoiseRegen'));
  assert.ok(read('v2/js/modules/combatParryCleave.js').includes('resolveParryChainState'));
  assert.ok(read('v2/js/modules/bossEngine.js').includes('resolveParryChainState'));
  assert.ok(read('v2/js/modules/bossPhaseRites.js').includes('claimPhaseTransitionOnce'));
  assert.ok(read('v2/js/modules/bossPhaseRites.js').includes('emitPhaseAwakeningVfx'));
  assert.ok(read('v2/js/modules/saveHud.js').includes('bossPostureRegen'));
  assert.ok(read('v2/css/ui-v4.css').includes('#bossBarPostureFill[data-regen="1"]'));
});
