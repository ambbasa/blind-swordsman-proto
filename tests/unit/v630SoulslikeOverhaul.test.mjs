import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  STAMINA_CFG, initStamina, consumeDashStamina, tickStamina, rewardStamina,
  selectSoulslikeBossPattern,
  EXECUTION_CFG, canExecuteBoss, executeBossGroggy, stepExecutionCinematic,
  BOSS_FLASK_CFG, initBossFlasks, useBossFlask, tickBossFlask,
  BOSS_STRAFE_CFG, stepBossStrafeMove, triggerBossBackstep
} from '../../v2/js/modules/soulslikeCombat.js';
import { slimRepeatBanner } from '../../v2/js/modules/bossSoulslikeA.js';

const read = (p) => fs.readFileSync(p, 'utf8');

test('v630 S1: boss signature, dungeon gimmicks, and phase3 ults use heroHurtForce with real damage (no heroHurt(1))', () => {
  const sig = read('v2/js/modules/bossSignatureKit.js');
  const dg = read('v2/js/modules/dungeonBossGimmicks.js');
  const p3 = read('v2/js/modules/bossPhase3Patterns.js');
  const eng = read('v2/js/modules/bossEngine.js');
  assert.ok(!sig.includes('heroHurt(1,'), 'bossSignatureKit must not call heroHurt(1)');
  assert.ok(!dg.includes('heroHurt(1,'), 'dungeonBossGimmicks must not call heroHurt(1)');
  assert.ok(!p3.includes('heroHurt(1,'), 'bossPhase3Patterns must not call heroHurt(1)');
  assert.ok(sig.includes('helpers.heroHurtForce(n, msg'), 'bossSignatureKit must call heroHurtForce');
  assert.ok(dg.includes('helpers.heroHurtForce || helpers.heroHurt'), 'dungeonBossGimmicks must call heroHurtForce');
  assert.ok(p3.includes('helpers.heroHurtForce || helpers.heroHurt'), 'bossPhase3Patterns must call heroHurtForce');
  assert.ok(eng.includes('startPhase3Ult(rt, z, id, { bossCue, spawnShot, heroHurt, heroHurtForce })'));
  assert.ok(eng.includes('stepDungeonGimmick(rt, z, dt, { bossCue, spawnZoneSpirit, clearZoneSpirits, spawnShot, bossPoise, applyVulnStack, heroHurt, heroHurtForce })'));
});

test('v630 S2: stamina allows 3 clean dashes, 4th is exhausted (65% dist, no iframe), parry restores +38 & resets delay', () => {
  const S = { elapsed: 1.0 };
  initStamina(S);
  assert.equal(S.stamina, 100);
  const d1 = consumeDashStamina(S);
  assert.equal(d1.exhausted, false);
  assert.equal(S.stamina, 74);
  assert.equal(S.staminaDelay, STAMINA_CFG.regenDelay);

  S.elapsed = 1.2;
  const d2 = consumeDashStamina(S);
  assert.equal(d2.exhausted, false);
  assert.equal(S.stamina, 48);

  S.elapsed = 1.4;
  const d3 = consumeDashStamina(S);
  assert.equal(d3.exhausted, false);
  assert.equal(S.stamina, 22);
  assert.equal(S.staminaDelay, STAMINA_CFG.spamRegenDelay);

  S.elapsed = 1.5;
  const d4 = consumeDashStamina(S);
  assert.equal(d4.exhausted, true);
  assert.equal(d4.distMul, 0.65);
  assert.equal(d4.noIframe, true);
  assert.equal(S.stamina, 0);

  tickStamina(S, 0.30);
  assert.equal(S.stamina, 0, 'still in spam regen delay');
  tickStamina(S, 0.30);
  assert.equal(S.staminaDelay, 0);
  tickStamina(S, 1.0);
  assert.equal(S.stamina, STAMINA_CFG.regenPerSec);

  S.staminaDelay = 0.5;
  rewardStamina(S);
  assert.equal(S.staminaDelay, 0);
  assert.equal(S.stamina, STAMINA_CFG.regenPerSec + STAMINA_CFG.parryReward);

  const html = read('v2/index.html');
  assert.ok(html.includes('id="staminaBar"') && html.includes('id="staminaFill"'));
});

test('v630 S3: boss pattern selector avoids consecutive duplicates and weights distance & rear angle', () => {
  const list = ['sweep', 'charge', 'volley', 'slam'];
  const z = { x: 0, z: 0, faceAng: 0, patI: 2, lastPatId: 'sweep' };
  const closeHero = { x: 2.0, z: 0 };
  for (let i = 0; i < 40; i++) {
    const prev = z.lastPatId;
    const next = selectSoulslikeBossPattern(z, list, closeHero);
    assert.notEqual(next, prev, 'must never pick same pattern twice in a row');
  }
  let closePicks = 0, farPicks = 0;
  for (let i = 0; i < 200; i++) {
    const zc = { x: 0, z: 0, faceAng: 0, patI: 3, lastPatId: 'charge' };
    const pClose = selectSoulslikeBossPattern(zc, ['sweep', 'volley'], { x: -2.0, z: 0 }); // close + rear
    if (pClose === 'sweep') closePicks++;
    const zf = { x: 0, z: 0, faceAng: 0, patI: 3, lastPatId: 'charge' };
    const pFar = selectSoulslikeBossPattern(zf, ['sweep', 'volley'], { x: 10.0, z: 0 }); // far
    if (pFar === 'volley') farPicks++;
  }
  assert.ok(closePicks > 140, 'close+rear should strongly favor sweep: ' + closePicks);
  assert.ok(farPicks > 110, 'far should strongly favor volley: ' + farPicks);
});

test('v630 S4: normal Ilseom slashes can break boss poise all the way to 0 (no 1.0 floor)', () => {
  const combat = read('v2/js/modules/combatEngine.js');
  assert.ok(!combat.includes('curP - 1.0'), 'curP - 1.0 floor must be removed');
});

test('v630 S5: groggy execution (인살) triggers within 4.2m, deals >=15% maxHp, ends groggy, once per groggy', () => {
  const z = { id: 'b1', alive: true, state: 'groggy', _execUsed: false, x: 3.0, z: 0, hp: 1000, maxHp: 1000, poise: 0, poiseMax: 6 };
  const S = { hero: { x: 0, z: 0 }, manualDmg: 0, flurryTime: { active: true } };
  /* v648: 경직 직후(연참 0회, 남은 시간 > 0.6초)에는 탭 인살 불가 */
  z.groggyDur = 2.5; z.stateT = 0;
  assert.equal(canExecuteBoss(S, z), false);
  z._groggyCombo = 4;
  assert.equal(canExecuteBoss(S, z), true);
  assert.equal(canExecuteBoss({ hero: { x: -5, z: 0 } }, z), false);

  let slowCall = null;
  const rt = {
    S,
    dashDmg: () => 25,
    addSlow: (sc, dur) => { slowCall = { sc, dur }; },
    clampPointToArena: (x, zz) => ({ x, z: zz })
  };
  const res = executeBossGroggy(rt, z, {});
  assert.ok(res && res.dmg >= 150, 'execution deals at least 15% maxHp');
  /* v648: 인살은 1.1초 연출로 진행 — 찌르기(0.25초)에 피해, 1.1초에 경직 종료 */
  assert.equal(z.state, 'execution');
  for (let i = 0; i < 70; i++) stepExecutionCinematic(rt, 1 / 60);
  assert.equal(z.hp, 1000 - Math.round(1000 * EXECUTION_CFG.hpPct));
  assert.equal(z.state, 'walk');
  assert.equal(z._execUsed, true);
  assert.equal(S.flurryTime.active, false);
  assert.deepEqual(slowCall, { sc: EXECUTION_CFG.slowScale, dur: EXECUTION_CFG.slowDur });
  assert.equal(executeBossGroggy(rt, z, {}), null, 'cannot execute twice in same groggy');
});

test('v630 A1: boss flask has 2 charges, 0.55s vulnerable drink window, heals 35% maxHp, boss heal drops & groggy auto-heal removed', () => {
  const S = { playing: true, paused: false, boss: { alive: true }, hp: 50, iframe: 0.4, hero: { x: 0, z: 0 } };
  initBossFlasks(S);
  const rt = { S, maxHp: () => 200 };
  assert.equal(useBossFlask(rt), true);
  assert.equal(S.bossFlasks, 1);
  assert.equal(S.flaskDrinkT, BOSS_FLASK_CFG.drinkDur);
  assert.equal(S.iframe, 0, 'drinking flask grants no iframe');
  assert.equal(useBossFlask(rt), false, 'cannot double-drink while drinking');
  tickBossFlask(rt, 0.30);
  assert.equal(S.hp, 50, 'heal applies at end of drink');
  tickBossFlask(rt, 0.30);
  assert.equal(S.hp, 120, 'heals 35% of 200 = +70');

  const loot = read('v2/js/modules/combatVisualLoot.js');
  assert.ok(loot.includes('!bossActive && maxH > 0'), 'boss fight suppresses emergency heal orb drop');
  const rites = read('v2/js/modules/bossPhaseRites.js');
  assert.ok(!rites.includes('rt.maxHp() * 0.08'), 'groggy 8% auto-heal must be removed');
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('#hud #btnBossFlask.boss-flask-btn') && css.includes('width: 48px') && css.includes('height: 48px'));
});

test('v630 A2: bossPhaseRites routes lethal heroHurtForce through beginHeroDeath', () => {
  const rites = read('v2/js/modules/bossPhaseRites.js');
  assert.ok(rites.includes('if (rt.beginHeroDeath) rt.beginHeroDeath(why);'));
});

test('v630 A3: melee boss strafes in 4.0-6.2m standoff range and supports backstep', () => {
  const hero = { x: 0, z: 0 };
  const z = { x: 5.0, z: 0, r: 1.2, strafeDir: 1, strafeFlipT: 2.0 };
  const r1 = stepBossStrafeMove(z, hero, 3.0, 0.1);
  assert.equal(r1.mode, 'strafe');
  assert.ok(Math.abs(z.z) > 0.1, 'boss moves laterally while strafing');

  const zBack = { x: 3.5, z: 0, r: 1.2 };
  assert.equal(triggerBossBackstep(zBack, () => 0.1), true);
  const r2 = stepBossStrafeMove(zBack, hero, 3.0, 0.1);
  assert.equal(r2.mode, 'backstep');
  assert.ok(zBack.x > 3.5, 'boss retreats away from hero on backstep');
  assert.equal(BOSS_STRAFE_CFG.minRange, 4.0);
  assert.equal(BOSS_STRAFE_CFG.maxRange, 6.2);
});

test('v630 A4 & A5: sweep/slam parry windows, combo chain parry cd=0, all-boss slim banner, single parry judge', () => {
  const parry = read('v2/js/modules/combatParryCleave.js');
  assert.ok(parry.includes("kind: 'boss-sweep'") && parry.includes("kind: 'boss-slam'"));
  assert.ok(parry.includes('rt.S.parryCd = _inBossCombo ? 0 :'));
  assert.ok(parry.includes('rt.S.parryChain >= 3 ? 1.75 : (rt.S.parryChain === 2 ? 1.35 : 1.0)'));
  assert.ok(!parry.includes('완벽 막기 — 강인도 2배!'), 'duplicate parry judge removed');

  const nonHunter = slimRepeatBanner({ name: '테스트', stateKey: 'slamTele', mode: 'dodge' }, { state: 'slamTele', teleBoost: 1 }, { stage: { id: 2 } });
  assert.equal(nonHunter.minimal, true, 'slim banner applies to all bosses');
});

test('v630 A6: COMBO and score HUD are hidden during active boss fights', () => {
  const hud = read('v2/js/modules/saveHud.js');
  const css = read('v2/css/ui-v4.css');
  assert.ok(hud.includes("$('comboLabel').hidden = _bossHudActive;"));
  assert.ok(hud.includes('if (!_bossHudActive && sc > 0 && !_rankActive)'));
  assert.ok(css.includes('#app.boss-active #comboLabel'));
  assert.ok(css.includes('#app.boss-active #styleHud'));
});
