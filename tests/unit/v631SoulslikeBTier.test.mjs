import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOSS_COMBAT_P1, stepBossZoomPunch, triggerBossZoomPunch } from '../../v2/js/modules/bossCombatP1.js';
import { PHASE_ATMO, stepBossPhaseAtmo } from '../../v2/js/modules/bossPhaseAtmo.js';
import { PHASE_LAYER } from '../../v2/js/modules/bossPhaseAudio.js';
import { AIM_LOCK_LEAD, sampleLockedAim, lockedAimOr } from '../../v2/js/modules/bossAimLock.js';

const read = (p) => fs.readFileSync(p, 'utf8');

test('v631 B1: boss attack blend 0.12-0.16s and recovery hold after attack/slam', () => {
  const src0 = read('v2/js/glbboss.js');
  const BOSS_ATK_BLEND = Number(src0.match(/export const BOSS_ATK_BLEND = ([0-9.]+)/)[1]);
  const BOSS_RECOVER_HOLD = Number(src0.match(/export const BOSS_RECOVER_HOLD = ([0-9.]+)/)[1]);
  assert.ok(BOSS_ATK_BLEND >= 0.12 && BOSS_ATK_BLEND <= 0.16, 'blend ' + BOSS_ATK_BLEND);
  assert.ok(BOSS_RECOVER_HOLD >= 0.25 && BOSS_RECOVER_HOLD <= 0.6, 'hold ' + BOSS_RECOVER_HOLD);
  const src = read('v2/js/glbboss.js');
  assert.match(src, /BOSS_ATK_BLEND : 0\.06/);
  assert.match(src, /fin\.paused = true/);
});

test('v631 B2: boss finish linger extended from 0.85s to 2.4-2.6s', async () => {
  const { CFG } = await import('../../v2/js/modules/gameConfig.js').catch(() => ({}));
  const cfg = read('v2/js/modules/gameConfig.js');
  const m = cfg.match(/bossFinishDur: ([0-9.]+)/);
  assert.ok(m, 'bossFinishDur present');
  const v = Number(m[1]);
  assert.ok(v >= 2.4 && v <= 2.6, 'bossFinishDur ' + v);
  assert.ok(!CFG || CFG.bossFinishDur === undefined || CFG.bossFinishDur === v);
  assert.match(read('v2/js/modules/combatEngine.js'), /bossFinishDur\) \|\| 2\.5/);
});

test('v631 B3: distance zoom range widened to 10-15%, punch cap stays 8%, smooth tau', () => {
  assert.ok(BOSS_COMBAT_P1.zoomCloseMaxIn >= 0.10 && BOSS_COMBAT_P1.zoomCloseMaxIn <= 0.15);
  assert.equal(BOSS_COMBAT_P1.zoomPunchMax, 0.08);
  const S = {};
  const hero = { x: 0, z: 0 };
  let k = 1;
  for (let i = 0; i < 240; i++) k = stepBossZoomPunch(S, hero, { x: 3, z: 0, alive: true }, 1 / 60, false);
  assert.ok(k <= 0.90 && k >= 0.85, 'close zoom ' + k);
  for (let i = 0; i < 300; i++) k = stepBossZoomPunch(S, hero, { x: 20, z: 0, alive: true }, 1 / 60, false);
  assert.ok(Math.abs(k - 1) < 0.005, 'far zoom ' + k);
  const S2 = {};
  assert.equal(triggerBossZoomPunch(S2, 0.15, false), 0.08);
});

test('v631 B4: battle scars keep >=24 active and >=20s hold before fade', () => {
  const vfx = read('v2/js/modules/simanVfx3d.js');
  assert.ok(Number(vfx.match(/BATTLE_SCAR_ACTIVE_CAP = (\d+)/)[1]) >= 24);
  assert.ok(Number(vfx.match(/BATTLE_SCAR_MIN_DUR = ([0-9.]+)/)[1]) >= 20);
  const src = read('v2/js/modules/simanVfx3d.js');
  assert.match(src, /activeCnt >= BATTLE_SCAR_ACTIVE_CAP/);
  assert.match(read('v2/js/modules/simanVfxShaders.js'), /holdEnd = vDur >= 20\.0 \? 20\.0 \/ vDur/);
  assert.match(read('v2/js/modules/simanVfxPools.js'), /_maxScars = 48/);
});

test('v631 B5: phase 2/3 add synthesized low drone and drum layer through bgmGain', () => {
  assert.ok(PHASE_LAYER.droneP3 > PHASE_LAYER.droneP2 && PHASE_LAYER.droneP2 > 0);
  assert.ok(PHASE_LAYER.beatP3 < PHASE_LAYER.beatP2);
  const mod = read('v2/js/modules/bossPhaseAudio.js');
  assert.match(mod, /g\.connect\(out\)/);
  assert.match(mod, /env\.bgmGain\(\)/);
  const audio = read('v2/js/audio.js');
  assert.match(audio, /phaseLayer\.update\(\);/);
  assert.match(audio, /bgmGain: \(\) => bgmGain/);
});

test('v631 B6: phase fog density and key light change gradually within visibility limits', () => {
  assert.ok(PHASE_ATMO.fogMul[1] > 1 && PHASE_ATMO.fogMul[2] > PHASE_ATMO.fogMul[1]);
  assert.ok(PHASE_ATMO.moonMul[2] >= 0.85, 'key light must not drop too far');
  const fog = { density: 0.010, color: {} };
  const moon = { intensity: 2.35, color: { copy() {}, lerp() {}, clone() { return this; } } };
  const three = { scene: { fog }, moon };
  const S = { playing: true, boss: { alive: true, phase: 1 } };
  stepBossPhaseAtmo(three, S, 0.016, null);
  assert.equal(fog.density, 0.010);
  S.boss.phase = 3;
  const before = fog.density;
  stepBossPhaseAtmo(three, S, 0.016, null);
  assert.ok(fog.density > before && fog.density < 0.0106, 'gradual, not instant: ' + fog.density);
  for (let i = 0; i < 600; i++) stepBossPhaseAtmo(three, S, 0.016, null);
  assert.ok(Math.abs(fog.density - 0.013) < 0.0002, 'phase3 fog ' + fog.density);
  assert.ok(fog.density <= PHASE_ATMO.fogCap);
  assert.ok(Math.abs(moon.intensity - 2.35 * 0.9) < 0.01, 'moon ' + moon.intensity);
  S.boss.alive = false;
  stepBossPhaseAtmo(three, S, 0.016, null);
  assert.equal(fog.density, 0.010);
  assert.equal(moon.intensity, 2.35);
});

test('v631 B7: posture bar fills 0->100% as poise drops, center expansion, warn/critical tiers', () => {
  const hud = read('v2/js/modules/saveHud.js');
  assert.match(hud, /broken \? 1 : 1 - Math\.max\(0, Math\.min\(1, Math\.max\(0, poiseCur\) \/ mPoise\)\)/);
  assert.match(hud, /postureFill >= 0\.9 \? 'critical' : \(postureFill >= 0\.7 \? 'warn'/);
  const css = read('v2/css/ui-v3.css');
  assert.match(css, /data-tier="critical"/);
  assert.match(css, /v3PosturePulse/);
  assert.match(css, /margin: 0 auto;/);
  assert.match(read('v2/js/modules/overlay2d.js'), /postureFrac = boss\.state === 'groggy' \? 1/);
  // internal poise semantics unchanged: groggy/execution still trigger at poise <= 0
  assert.match(read('v2/js/modules/bossPhaseRites.js'), /z\.poise <= 0/);
});

test('v631 B8: multi-hit re-aim locks 0.25s before each strike', () => {
  assert.equal(AIM_LOCK_LEAD, 0.25);
  const z = { x: 0, z: 0 };
  const hero = { x: 5, z: 0 };
  const g = {};
  const hitAt = 1.0;
  sampleLockedAim(g, 'a', 0.5, hitAt, z, hero);
  hero.x = 0; hero.z = 5;
  sampleLockedAim(g, 'a', 0.74, hitAt, z, hero);
  const locked = lockedAimOr(g, 'a', 99);
  assert.ok(Math.abs(locked - Math.PI / 2) < 1e-9, 'tracks until 0.25s before');
  hero.x = -5; hero.z = 0;
  sampleLockedAim(g, 'a', 0.80, hitAt, z, hero);
  sampleLockedAim(g, 'a', 0.99, hitAt, z, hero);
  assert.ok(Math.abs(lockedAimOr(g, 'a', 99) - Math.PI / 2) < 1e-9, 'frozen in last 0.25s');
  for (const f of ['bossSignatureKit', 'dungeonBossGimmicks', 'bossPhase3Patterns']) {
    assert.match(read('v2/js/modules/' + f + '.js'), /sampleLockedAim\(/, f);
  }
});

test('v631 B9: 90s enrage replaces text warning with crimson aura, low drum, glow', () => {
  const eng = read('v2/js/modules/bossEngine.js');
  assert.ok(!eng.includes("'보스 광폭화 '"), 'enrage text warning removed');
  assert.match(eng, /rt\.audio\.enrageDrum/);
  assert.match(eng, /accentHex: 0xc4141f/);
  assert.match(read('v2/js/glbboss.js'), /v631 B9/);
  assert.match(read('v2/js/audio.js'), /enrageDrum: enrageDrum/);
});

test('v631 version bump is consistent', () => {
  assert.match(read('v2/sw.js'), /siman-v631/);
  assert.match(read('v2/index.html'), /css\/siman\.css\?v=v631/);
});
