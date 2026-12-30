import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const { createBossCinematic } = await import('../../v2/js/modules/bossCinematic.js');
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
    assert.equal(api.triggerBossDynamicCam(kind), true, kind);
    let peak = null;
    for (let i = 0; i < 8; i++) {
      const s = api.sampleBossDynamicCam(0.04);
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

test('v696: 멀미 감소에서는 인살 카메라가 움직이지 않는다', () => {
  const api = cine({ reduced: true });
  assert.equal(api.triggerBossDynamicCam('execution'), false);
  const s = api.sampleBossDynamicCam(0.05);
  assert.equal(s.active, false);
  assert.equal(s.zoomDist, 1);
});

test('v696: 인살·패링 이펙트는 이전보다 작고, 인살 피해 숫자는 옆으로 옮겨진다', () => {
  const combat = read('v2/js/modules/soulslikeCombat.js');
  assert.match(combat, /radius: isL \? 2\.2/);
  assert.match(combat, /spawnDamageNumber\(z\.x \+ \(cine\.px \|\| 0\) \* 2\.4/);
  assert.match(combat, /spawnFloater\(z\.x \+ \(cine\.px \|\| 0\) \* 2\.4/);
  const parry = read('v2/js/modules/combatParryCleave.js');
  assert.match(parry, /spawnParryClash\(rt\.S\.hero\.x, rt\.S\.hero\.z, \{ isJust, scale: 0\.62 \}\)/);
  const overlay = read('v2/js/modules/overlay2d.js');
  assert.match(overlay, /_parryFlashSoft/);
});

test('v696: 전투 중 검객 동작은 게임 시간 배율을 따르고 히트스톱에서는 멈춘다', () => {
  const src = read('v2/js/modules/mainLoop.js');
  assert.match(src, /const heroDt = \(rt\.S && rt\.S\.playing\) \? \(rt\.S\.hitstop > 0 \? 0 : dt\) : raw;/);
  assert.match(src, /tickChar\(rt\.three\.heroSpr, 'hero', st, heroDt, hvx, hvz\)/);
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
