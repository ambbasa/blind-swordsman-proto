import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v683: bossPhaseRites harmonizes phase camZoom with phase dynamic cam, goldEdge pulse, and haptic pattern', () => {
  const pr = read('v2/js/modules/bossPhaseRites.js');
  const bc = read('v2/js/modules/bossCinematic.js');
  assert.ok(bc.includes('phase:     { dur: 1.25'), 'bossCinematic phase profile must use dur: 1.25');
  assert.ok(pr.includes('rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 1.25);'), 'phase zoomT must match dynamic cam dur 1.25');
  assert.ok(pr.includes('rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, nextPhase === 3 ? 2.4 : 1.8);'), 'phase zoomAmt must not override dynamic wide pullback');
  assert.ok(pr.includes('rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, nextPhase === 3 ? 0.36 : 0.28);'), 'phase transition must pulse goldEdge');
  assert.ok(pr.includes('if (rt.haptic) rt.haptic(nextPhase === 3 ? [28, 18, 42, 22, 68] : [22, 16, 40]);'), 'phase transition must fire tactile haptic cue');
});
