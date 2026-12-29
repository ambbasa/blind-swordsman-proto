import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v682: execution 3-beat chain locks gold-leaf #cineBars across execution -> execThrust -> execDraw', () => {
  const cine = read('v2/js/modules/bossCinematic.js');
  const css = read('v2/css/ui-v4.css');
  assert.ok(cine.includes('execThrust:'), 'bossCinematic must define execThrust profile');
  assert.ok(cine.includes('execThrust: 1'), '_cineBarKinds must include execThrust so bars stay locked');
  assert.ok(css.includes('.cine-bars[data-cine="execThrust"]'), 'CSS must style execThrust letterbox');
});

test('v682: soulslikeCombat thrustImpact and drawSlash trigger goldEdge, impact invert pulse, and execThrust cam', () => {
  const sc = read('v2/js/modules/soulslikeCombat.js');
  assert.ok(sc.includes("triggerBossDynamicCam('execThrust')"), 'thrustImpact must trigger execThrust dynamic cam');
  assert.ok(sc.includes('S.justParryInvertT = Math.max(S.justParryInvertT || 0, 0.08)'), 'thrustImpact must pulse brief impact inversion when not reducedMotion');
  assert.ok(sc.includes('S.goldEdge = Math.max(S.goldEdge || 0, isL ? 0.34 : 0.30)'), 'thrustImpact must pulse goldEdge');
  assert.ok(sc.includes('rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, 0.22)'), 'drawSlash must pulse goldEdge');
});
