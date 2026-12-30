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

test('v696: 처치 피니시 중에도 검객과 보스가 함께 보이도록 보스 쪽으로 초점을 둔다', () => {
  const hero = { x: 0, z: 0 };
  const deadBoss = { x: 6, z: -4, alive: false, hidden: false };
  const normal = computeBossMidpointTarget(hero, deadBoss, true);
  assert.equal(normal.active, false);
  const killMid = computeBossMidpointTarget(hero, deadBoss, true, null, true);
  assert.equal(killMid.active, true);
  assert.ok(Math.abs(killMid.x - 4.2) < 1e-9);
  assert.ok(Math.abs(killMid.z - (-2.8)) < 1e-9);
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
  assert.match(combat, /spawnDamageNumber\(z\.x \+ \(cine\.px \|\| 0\) \* 3\.4/);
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

test('v696: 시네마틱 띠는 화면 끝 레터박스 두께를 갖고 HUD를 흐리며 건너뛰기·안내는 HUD 밖에 있다', () => {
  const css = read('v2/css/ui-v4.css');
  assert.match(css, /\.cine-bars::before \{ top: 0; \}/);
  assert.match(css, /\.cine-bars::after \{\s*bottom: 0;/);
  assert.doesNotMatch(css, /\.cine-bars::before \{ top: calc\(118px/);
  assert.doesNotMatch(css, /bottom: calc\(228px/);
  assert.match(css, /\.cine-bars\[data-cine="execDraw"\]::after \{\s*height: min\(10vh, 72px\);/);
  assert.match(css, /\.cine-bars\[data-cine="kill"\]::after \{\s*height: min\(11vh, 80px\);/);
  assert.match(css, /#guide\.cine-guide-hidden/);
  assert.match(css, /#hud\.cine-hud-hidden \{ opacity: 0; visibility: hidden; \}/);
  assert.doesNotMatch(css, /cine-hud-dim/);
  const src = read('v2/js/modules/bossCinematic.js');
  assert.match(src, /cine-guide-hidden/);
  assert.match(src, /cine-hud-hidden/);
  const html = read('v2/index.html');
  const hudEnd = html.indexOf('</header>');
  assert.ok(hudEnd > 0);
  assert.ok(html.indexOf('id="guide"') > hudEnd, '#guide must be outside #hud');
  assert.ok(html.indexOf('id="btnSkip"') > hudEnd, '#btnSkip must be outside #hud');
});

test('v696: 처치 번개와 섬광은 보스를 덮지 않고 슬로모션에 묶이지 않으며 격파 배너는 쓰러진 뒤에 뜬다', () => {
  const combat = read('v2/js/modules/combatEngine.js');
  assert.match(combat, /flash: !z\.isBoss && _isMajorKill, markMode: 'stain'/);
  const killBlock = combat.slice(combat.indexOf('rt.codexBoss(rt.S.stage);'), combat.indexOf('} else rt.codexMon(z.type);'));
  assert.doesNotMatch(killBlock, /triggerGroggyBreak\(z\.x, z\.z\)/);
  assert.match(killBlock, /const rx = -uz, rz = ux;/);
  assert.match(killBlock, /spawnLightning\(\{ x: bx, y: 8\.5, z: bz \}, \{ x: bx, y: 0\.2, z: bz \}, \{[^}]*hold: 0\.08, fade: 0\.12/);
  assert.match(killBlock, /spawnImpactBurst\(z\.x, z\.z, \{ radius: 2\.0,[^}]*flash: false/);
  const vfx = read('v2/js/modules/simanVfx3d.js');
  assert.match(vfx, /if \(opts\.flash !== false \|\| !opts\.bossKill\) \{\s*spawnCoreGlowPool\(/);
  const main = read('v2/js/modules/mainLoop.js');
  assert.match(main, /bossFinishT \|\| 0\) > 0\) \? Math\.max\(dt, real \* 0\.5\) : dt/);
  const overlay = read('v2/js/modules/overlay2d.js');
  const banner = overlay.slice(overlay.indexOf('function drawBossFinishBanner'), overlay.indexOf('function drawBossFinishBanner') + 900);
  assert.match(banner, /if \(prog < 0\.5\) return;/);
  assert.match(banner, /const inK = Math\.min\(1, \(prog - 0\.5\) \/ 0\.1\);/);
});

test('v696: 인살 찌르기 구간에서 보스 hit 클립이 눈에 보이게 진행된다', async () => {
  const { CINE_MOTION_PROFILES, sampleCineTimeScale } = await import('../../v2/js/modules/bossCinematicMotion.js');
  const prof = CINE_MOTION_PROFILES.execThrust;
  assert.equal(prof.clip, 'hit');
  assert.equal(prof.dur, 0.38);
  const st = { dur: prof.dur, freeze: prof.freeze, split: prof.split, tsA: prof.tsA, tsB: prof.tsB, t: 0 };
  let clipT = prof.from;
  const dt = 1 / 60;
  while (st.t < prof.dur) {
    st.t += Math.min(0.05, dt);
    if (st.t >= prof.dur) break;
    if (st.t < st.freeze) continue;
    clipT += sampleCineTimeScale(st) * dt;
  }
  assert.ok(clipT > 0.35, 'hit clip progress ' + clipT);
  assert.ok(clipT < 0.967, 'hit clip stays inside 0.967s, got ' + clipT);
  const combat = read('v2/js/modules/soulslikeCombat.js');
  assert.match(combat, /cineDur: 1\.1/);
  assert.match(combat, /hpPct: 0\.21/);
  assert.match(combat, /healPct: 0\.05/);
});
