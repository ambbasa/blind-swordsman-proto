import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const { createBossCinematic } = await import('../../v2/js/modules/bossCinematic.js');
const { computeBossMidpointTarget } = await import('../../v2/js/modules/bossCombatP1.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function cine(opts = {}) {
  const rt = {
    S: {},
    reducedMotion: () => !!opts.reduced,
    a11yShake: () => !!opts.shake
  };
  return createBossCinematic(rt);
}

test('v696: 인살·처치 동적 카메라는 더 가깝고 낮으며 유지 구간이 있다', () => {
  const api = cine();
  for (const kind of ['execution', 'execThrust', 'execDraw', 'kill']) {
    const fresh = cine();
    assert.equal(fresh.triggerBossDynamicCam(kind), true, kind);
    let peak = null;
    for (let i = 0; i < 8; i++) {
      const s = fresh.sampleBossDynamicCam(0.04);
      if (s.active && (!peak || s.zoomDist < peak.zoomDist)) peak = s;
    }
    assert.ok(peak, kind + ' peak');
    assert.ok(peak.zoomDist <= 0.64, kind + ' zoomDist ' + peak.zoomDist);
    assert.ok(peak.tiltY <= -2.2, kind + ' tiltY ' + peak.tiltY);
    assert.ok(peak.zoomFov > 0, kind + ' zoomFov ' + peak.zoomFov);
  }
  const src = read('v2/js/modules/bossCinematic.js');
  assert.match(src, /parry:\s*\{ dur: 0\.44, zoomFov: 4\.0, zoomDist: 0\.88/);
  assert.match(src, /encounter:\s*\{ dur: 0\.72, zoomFov: 4\.2, zoomDist: 0\.88/);
});

test('v696: 인살 단계 전환(execution->execThrust->execDraw)에서 구도가 풀리지 않고 이어진다', () => {
  const api = cine();
  assert.equal(api.triggerBossDynamicCam('execution'), true);
  let last = null;
  for (let i = 0; i < 6; i++) last = api.sampleBossDynamicCam(0.04);
  assert.ok(last.zoomDist <= 0.63, 'execution hold zoomDist ' + last.zoomDist);

  assert.equal(api.triggerBossDynamicCam('execThrust'), true);
  for (let i = 0; i < 7; i++) {
    const s = api.sampleBossDynamicCam(0.04);
    assert.equal(s.active, true);
    assert.ok(s.zoomDist <= 0.63, 'execThrust should not pump out, got ' + s.zoomDist);
    assert.ok(s.tiltY <= -2.5, 'execThrust tiltY should stay low, got ' + s.tiltY);
  }

  assert.equal(api.triggerBossDynamicCam('execDraw'), true);
  for (let i = 0; i < 9; i++) {
    const s = api.sampleBossDynamicCam(0.04);
    assert.equal(s.active, true);
    assert.ok(s.zoomDist <= 0.63, 'execDraw hold should not pump out, got ' + s.zoomDist);
  }
  let ended = null;
  for (let i = 0; i < 10; i++) ended = api.sampleBossDynamicCam(0.04);
  assert.equal(ended.active, false);
  assert.equal(ended.zoomDist, 1);
});

test('v696: 처치 피니시 중에도 검객과 보스 중앙을 초점으로 유지한다', () => {
  const hero = { x: 0, z: 0 };
  const deadBoss = { x: 6, z: -4, alive: false, hidden: false };
  const normal = computeBossMidpointTarget(hero, deadBoss, true);
  assert.equal(normal.active, false);
  const killMid = computeBossMidpointTarget(hero, deadBoss, true, null, true);
  assert.equal(killMid.active, true);
  assert.equal(killMid.x, 3);
  assert.equal(killMid.z, -2);
  const run = read('v2/js/modules/runLoop.js');
  assert.match(run, /const _inKillFinish = !!\(\(rt\.S\.bossFinishT \|\| 0\) > 0 && b && !b\.hidden\)/);
  assert.match(run, /const _arenaOn = !!\(\(rt\.arenaActive && rt\.arenaActive\(\)\) \|\| _inKillFinish\);/);
  assert.match(run, /computeBossMidpointTarget\(rt\.S\.hero, b, _arenaOn, _midBuf, _inKillFinish\)/);
});

test('v696: 멀미 감소에서는 인살 카메라가 움직이지 않는다', () => {
  const api = cine({ reduced: true });
  assert.equal(api.triggerBossDynamicCam('execution'), false);
  const s = api.sampleBossDynamicCam(0.05);
  assert.equal(s.active, false);
  assert.equal(s.zoomDist, 1);
});

test('v696: 인살·패링 이펙트와 섬광은 실루엣을 덮지 않고 기믹 패링 섬광은 유지된다', () => {
  const combat = read('v2/js/modules/soulslikeCombat.js');
  assert.match(combat, /radius: isL \? 2\.2/);
  assert.match(combat, /spawnDamageNumber\(z\.x \+ \(cine\.px \|\| 0\) \* 2\.4/);
  assert.match(combat, /spawnFloater\(z\.x \+ \(cine\.px \|\| 0\) \* 2\.4/);
  const parry = read('v2/js/modules/combatParryCleave.js');
  assert.doesNotMatch(parry, /_parryFlashSoft/);
  assert.match(parry, /spawnParryClash\(px, pz, \{ isJust, scale: 0\.42 \}\)/);
  const overlay = read('v2/js/modules/overlay2d.js');
  assert.doesNotMatch(overlay, /_parryFlashSoft/);
  assert.match(overlay, /const _softFlash = !!\(rt\.S && \(rt\.S\._execCine \|\| \(rt\.S\.parryFlash \|\| 0\) > 0\)\);/);
  assert.match(overlay, /\(_softFlash \? 0\.12 : 0\.30\) \* k/);
  const p1 = read('v2/js/modules/bossCombatP1.js');
  assert.match(p1, /width: 0\.24, dur: 0\.18/);
});

test('v696: 전투 중 검객은 게임 시간 배율을 따르고 인살 중에는 실시간을 따른다', () => {
  const src = read('v2/js/modules/mainLoop.js');
  assert.match(src, /const inExec = !!\(rt\.S && rt\.S\._execCine && !rt\.S\._execCine\.done\);/);
  assert.match(src, /const heroDt = \(rt\.S && rt\.S\.playing\) \? \(inExec \? raw : \(rt\.S\.hitstop > 0 \? 0 : dt\)\) : raw;/);
  assert.match(src, /tickChar\(rt\.three\.heroSpr, 'hero', st, heroDt, hvx, hvz\)/);
  const hero = read('v2/js/glbhero.js');
  assert.match(hero, /G\.lockT = name === 'block' \? \(dur \+ 0\.02\) : Math\.max\(0\.20, dur - 0\.04\);/);
});

test('v696: 인살 중 보스 동작은 실시간으로 진행되어 hit가 stagger 전에 진행된다', () => {
  const run = read('v2/js/modules/runLoop.js');
  assert.match(run, /z\.isBoss && z\.state === 'execution' \? executionRealDt\(rt, dt\) : dt/);
  const main = read('v2/js/modules/mainLoop.js');
  assert.match(main, /tickChar\(bz\.obj, 'boss', 'boss:' \+ bz\.state, raw, 0, 0\)/);
  const combat = read('v2/js/modules/soulslikeCombat.js');
  assert.match(combat, /cineDur: 1\.1/);
  assert.match(combat, /thrustAt: 0\.25/);
  assert.match(combat, /drawAt: 0\.55/);
  assert.match(combat, /hpPct: 0\.21/);
  assert.match(combat, /healPct: 0\.05/);
});

test('v696: 히트스톱 동안 인살 밖의 동적 카메라는 실시간으로 먼저 끝나지 않는다', () => {
  const run = read('v2/js/modules/runLoop.js');
  assert.match(run, /const _cineDt = \(rt\.S\.hitstop > 0 && !\(rt\.S\._execCine && !rt\.S\._execCine\.done\)\) \? 0 : rdt;/);
  assert.match(run, /sampleBossDynamicCam\(_cineDt\)/);
});

test('v696: 시네마틱 띠는 HUD 바깥에 있고 인살 중 하단 안내를 숨긴다', () => {
  const css = read('v2/css/ui-v4.css');
  assert.match(css, /\.cine-bars::before \{ top: calc\(118px/);
  assert.match(css, /bottom: calc\(228px/);
  assert.match(css, /#guide\.cine-guide-hidden/);
  const src = read('v2/js/modules/bossCinematic.js');
  assert.match(src, /cine-guide-hidden/);
});
