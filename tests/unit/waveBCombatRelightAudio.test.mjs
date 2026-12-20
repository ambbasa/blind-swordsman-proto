/* tests/unit/waveBCombatRelightAudio.test.mjs — Wave B (v547) 전투·리라이트·적응형 오디오 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('bossPhaseRites: deterministic same-tick poise-break guard prevents duplicate groggy', () => {
  const src = read('v2/js/modules/bossPhaseRites.js');
  assert.match(src, /before > 0 && z\.poise <= 0 && !z\._breakingPoise/);
  assert.match(src, /z\._breakingPoise = true;/);
  assert.match(src, /z\.poiseBreakId = \(z\.id \|\| 'boss'\) \+ '#' \+ z\.poiseBreakSeq;/);
  assert.match(src, /try \{ bossGroggy\(z\); \} finally \{ z\._breakingPoise = false; \}/);
});

test('audio.js: 4-step round-robin pitch variation, material impact layers, and setCombatIntensity API', () => {
  const src = read('v2/js/audio.js');
  assert.match(src, /const _HIT_RR = \[0\.95, 1\.04, 0\.98, 1\.07\];/);
  assert.match(src, /_hitRrIdx = \(_hitRrIdx \+ 1\) & 3;/);
  assert.match(src, /function hit\(perfect, combo, material\)/);
  assert.match(src, /if \(material === 'stone'\) sample\('sfx_ice_shatter'/);
  assert.match(src, /else if \(material === 'metal'\) sample\('sfx_deflect'/);
  assert.match(src, /function setCombatIntensity\(level\)/);
  assert.match(src, /setCombatIntensity: setCombatIntensity/);
});

test('combatEngine & mainLoop: material routing into audio.hit and throttled zero-GC combat intensity', () => {
  const combat = read('v2/js/modules/combatEngine.js');
  assert.match(combat, /rt\.audio\.hit\([^\n]*'metal'\)/);
  assert.match(combat, /z\.species === 'stone' \? 'stone' : \(\(z\.species === 'heavy' \|\| z\.species === 'brute'\) \? 'metal' : 'flesh'\)/);

  const loop = read('v2/js/modules/mainLoop.js');
  assert.match(loop, /let _audioIntensityCd = 0;/);
  assert.match(loop, /if \(_audioIntensityCd <= 0 && rt\.audio && rt\.audio\.setCombatIntensity\)/);
  assert.match(loop, /rt\.audio\.setCombatIntensity\(/);
});

test('portraitRelight: cached syncSize (no per-frame reflow), 30fps throttle, settled-pointer skip, and WebGL dispose', () => {
  const src = read('v2/js/modules/portraitRelight.js');
  assert.match(src, /function syncSize\(\)/);
  assert.match(src, /if \(!dirty && ts && lastDrawTs && \(ts - lastDrawTs\) < 32\)/);
  assert.match(src, /if \(pointerActive && !dirty && Math\.abs\(dx\) < 0\.002 && Math\.abs\(dy\) < 0\.002\)/);
  assert.match(src, /function dispose\(\)/);
  assert.match(src, /gl\.deleteTexture\(set\[k\]\.tex\)/);
  assert.match(src, /gl\.deleteBuffer\(buf\); gl\.deleteProgram\(prog\);/);
  assert.match(src, /return \{ setPortrait, impulse, stop, dispose \};/);

  // drawFrame must not read clientWidth / clientHeight directly (cached in syncSize instead)
  const drawMatch = src.match(/function drawFrame\(ts\) \{[\s\S]*?\n  \}/);
  assert.ok(drawMatch, 'drawFrame function found');
  assert.doesNotMatch(drawMatch[0], /clientWidth|clientHeight/);
});
