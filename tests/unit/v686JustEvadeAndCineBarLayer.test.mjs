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

test('v686: #cineBars sits below #hud (z-index: 6) and lobby hides scrollbar cleanly', () => {
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('.cine-bars {\n  position: fixed;\n  inset: 0;\n  pointer-events: none;\n  z-index: 6;'), '.cine-bars must sit at z-index: 6 below #hud (8)');
  assert.ok(css.includes('#ov-title.lobby-ov {\n  scrollbar-width: none;'), 'lobby must hide Firefox/standard scrollbar');
  assert.ok(css.includes('#ov-title.lobby-ov::-webkit-scrollbar'), 'lobby must hide WebKit scrollbar');
});

test('v686: justEvade hero profile + evade dynamic camera wire into dashController Just Dodge', () => {
  assert.equal(HERO_CINE_PROFILES.justEvade.body, 'evade');
  const mkBone = (name) => ({ name, isBone: true, rotation: { x: 0, y: 0, z: 0 } });
  const spine = mkBone('Spine2');
  const head = mkBone('Head');
  const armR = mkBone('RightArm');
  const G = {
    fit: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } },
    root: { traverse(fn) { fn(spine); fn(head); fn(armR); } }
  };
  assert.equal(startHeroCinematicMotion(G, 'justEvade'), true);
  const out = stepHeroCinematicMotion(G, 0.08);
  assert.equal(out.active, true);
  assert.ok(G.fit.position.y < -0.02, 'justEvade must drop center of gravity');
  assert.ok(out.cloakBoost > 0.6, 'justEvade must billow cloak');
  assert.equal(applyHeroCinematicBones(G), true);
  assert.ok(spine.rotation.x > 0 && head.rotation.x < 0, 'justEvade must lean torso and counter-stabilize head');

  const bc = read('v2/js/modules/bossCinematic.js');
  const dc = read('v2/js/modules/dashController.js');
  assert.ok(bc.includes('evade:'), 'bossCinematic must define evade camera profile');
  assert.ok(dc.includes("_heroCineReq = 'justEvade'"), 'dashController must trigger justEvade hero motion');
  assert.ok(dc.includes("triggerBossDynamicCam('evade')"), 'dashController must trigger evade dynamic camera');
});
