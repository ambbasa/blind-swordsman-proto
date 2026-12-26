import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUL_A, slimRepeatBanner, stepHunterPresence, syncHunterSoulAnim } from '../../v2/js/modules/bossSoulslikeA.js';
import { createAudio } from '../../v2/js/audio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const hunter = { stageNo: 4, stage: { id: 4 } };

test('v626 B: slam world tag removed, gimmick tags kept', () => {
  const src = read('v2/js/modules/bossOverlay.js');
  assert.equal(src.includes('원 밖 회피!'), false);
  assert.ok(src.includes('기둥 파괴!'));
  assert.ok(src.includes('slimRepeatBanner(bInfo, z, rt.S)'));
});

test('v626 B: repeat encounter banner is minimal, first encounter and gimmicks keep hints', () => {
  const repeat = slimRepeatBanner({ name: '열화 내려찍기', wowAlert: '내려찍기 — 붉은 원 밖으로!', stateKey: 'slamTele', mode: 'dodge' }, { state: 'slamTele', teleBoost: 1 }, hunter);
  assert.equal(repeat.minimal, true);
  const combo = slimRepeatBanner({ name: '언월 횡참', stateKey: 'sweepTele', mode: 'dodge' }, { state: 'sweepTele', teleBoost: 1, soulCombo: 'hunterCombo2' }, hunter);
  assert.equal(combo.name, '열화 2연참');
  const first = slimRepeatBanner({ name: '열화 내려찍기', stateKey: 'slamTele', mode: 'dodge' }, { state: 'slamTele', teleBoost: 1.6 }, hunter);
  assert.equal(first.minimal, undefined);
  const tut = slimRepeatBanner({ name: '열화 내려찍기', stateKey: 'slamTele', mode: 'dodge' }, { state: 'slamTele', teleBoost: 1 }, { ...hunter, tutorial: true });
  assert.equal(tut.minimal, undefined);
  for (const [state, mode] of [['groggy', 'burn'], ['volleyTele', 'parry'], ['soak', 'soak'], ['shrink', 'break']]) {
    const g = slimRepeatBanner({ name: 'x', stateKey: state, mode }, { state, teleBoost: 1 }, hunter);
    assert.equal(g.minimal, undefined, state);
  }
  /* v630 A5: 전 보스(중간보스·비경 보스 포함)에 슬림 보스 배너 통일 적용 */
  const other = slimRepeatBanner({ name: 'x', stateKey: 'slamTele', mode: 'dodge' }, { state: 'slamTele', teleBoost: 1 }, { stage: { id: 5 } });
  assert.equal(other.minimal, true);
  assert.ok(read('v2/js/modules/bossFx2d.js').includes('if (info.minimal)'));
});

test('v626 B: peak glint uses cross texture and larger scale', () => {
  const g = read('v2/js/glbboss.js');
  assert.ok(g.includes('G._soulPeakTex'));
  assert.ok(g.includes('G.trail.glintScale || 1.15) * 3.2'));
  assert.equal(SOUL_A.glintPeakDur, 0.18);
});

test('v626 B: slam crack radiates beyond boss feet', () => {
  assert.ok(SOUL_A.crackRadius >= 4);
  assert.ok(SOUL_A.crackScarLen * 0.42 + SOUL_A.crackScarLen * 0.5 > 3.5);
  const calls = [];
  const rt = { S: hunter, three: { vfx3d: {
    spawnInkSplatter: (x, z, o) => calls.push(['s', o.radius]),
    spawnBattleScar: (x, z, o) => calls.push(['c', Math.hypot(x, z) + o.length / 2]),
  } } };
  return import('../../v2/js/modules/bossSoulslikeA.js').then((m) => {
    m.spawnHunterSlamCrack(rt, { x: 0, z: 0 });
    assert.equal(calls[0][1], SOUL_A.crackRadius);
    assert.equal(calls.length, 7);
    for (const c of calls.slice(1)) assert.ok(c[1] > 3.5);
  });
});

test('v626 B: footstep plays low sound and tiny shake, reducedMotion skips shake', () => {
  const steps = [];
  const mk = (reduced) => ({
    S: { ...hunter, hero: { x: 3, z: 0 }, shake: 0 },
    audio: { bossFootstep: (d) => steps.push(d) },
    reducedMotion: () => reduced,
  });
  const z = { x: 0, z: 0, state: 'walk' };
  const rt = mk(false);
  for (let i = 0; i < 12; i++) { z.x += 0.1; stepHunterPresence(rt, z, 0.05); }
  assert.ok(steps.length >= 1);
  assert.ok(rt.S.shake > 0 && rt.S.shake < 0.06);
  const z2 = { x: 0, z: 0, state: 'walk' };
  const rt2 = mk(true);
  const before = steps.length;
  for (let i = 0; i < 12; i++) { z2.x += 0.1; stepHunterPresence(rt2, z2, 0.05); }
  assert.ok(steps.length > before);
  assert.equal(rt2.S.shake, 0);
});

test('v626 B: glint peak tick and strike wind are triggered once', () => {
  const log = [];
  const m3d = {};
  const z = { state: 'slamTele', teleMul: 1, slam: { tele: SOUL_A.prep + SOUL_A.hold + SOUL_A.strike, t: 0, soul: true }, obj: { userData: { m3d } } };
  const rt = { audio: { bossGlintTick: () => log.push('tick'), bossSwingWind: (r) => log.push('wind' + r) } };
  const tele = z.slam.tele;
  for (let t = 0; t <= tele; t += 0.01) { z.stateT = t; syncHunterSoulAnim(z, rt); }
  assert.equal(log.filter((x) => x === 'tick').length, 1);
  assert.equal(log.filter((x) => x.startsWith('wind')).length, 1);
  assert.ok(log.includes('wind0.67'));
});

test('v626 B: boss audio calls before AudioContext init throw nothing', () => {
  const a = createAudio();
  assert.equal(a.bossFootstep(4), false);
  assert.equal(a.bossGlintTick(), false);
  assert.equal(a.bossSwingWind(0.67), false);
  assert.doesNotThrow(() => a.triggerGroggyDrop());
  const src = read('v2/js/audio.js');
  assert.ok(src.includes("ctx.state === 'running'"));
  assert.ok(src.includes('groggyDuckUntil > 0 && nowT < groggyDuckUntil'));
});
