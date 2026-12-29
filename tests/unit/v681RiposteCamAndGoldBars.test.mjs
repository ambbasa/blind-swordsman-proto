import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HERO_CINE_PROFILES,
  startHeroCinematicMotion,
  stepHeroCinematicMotion,
  applyHeroCinematicBones
} from '../../v2/js/modules/heroCinematicMotion.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v681: #cineBars uses gold-leaf, crimson, and silver-gold hairline borders', () => {
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('.cine-bars[data-cine="execution"]::before') && css.includes('rgba(226, 185, 106, 0.36)'), 'execution/execDraw gold hairline border missing');
  assert.ok(css.includes('.cine-bars[data-cine="phase"]::before') && css.includes('rgba(220, 74, 58, 0.42)'), 'phase crimson hairline border missing');
  assert.ok(css.includes('.cine-bars[data-cine="kill"]::before') && css.includes('rgba(255, 224, 150, 0.48)'), 'kill silver-gold hairline border missing');
});

test('v681: riposteSlash uses dedicated riposte body + bone articulation + dynamic camera profile', () => {
  assert.equal(HERO_CINE_PROFILES.riposteSlash.body, 'riposte');
  const mkBone = (name) => ({ name, isBone: true, rotation: { x: 0, y: 0, z: 0 } });
  const spine = mkBone('Spine2');
  const head = mkBone('Head');
  const armR = mkBone('RightArm');
  const G = {
    fit: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } },
    root: { traverse(fn) { fn(spine); fn(head); fn(armR); } }
  };
  assert.equal(startHeroCinematicMotion(G, 'riposteSlash'), true);
  const out = stepHeroCinematicMotion(G, 0.08);
  assert.equal(out.active, true);
  assert.ok(G.fit.position.z > 0.05, 'riposte must lunge forward');
  assert.equal(applyHeroCinematicBones(G), true);
  assert.ok(spine.rotation.x > 0 && armR.rotation.x < 0, 'riposte bone pose must coil spine and sweep armR upward');

  const cine = read('v2/js/modules/bossCinematic.js');
  const ce = read('v2/js/modules/combatEngine.js');
  assert.ok(cine.includes('riposte:'), 'bossCinematic must define riposte dynamic camera profile');
  assert.ok(ce.includes("triggerBossDynamicCam('riposte')"), 'combatEngine must trigger riposte camera on parryRiposteT');
});
