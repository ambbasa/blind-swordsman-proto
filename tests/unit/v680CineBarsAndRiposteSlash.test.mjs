import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HERO_CINE_PROFILES, startHeroCinematicMotion, stepHeroCinematicMotion } from '../../v2/js/modules/heroCinematicMotion.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v680: #cineBars ink-wash letterbox is wired in HTML, CSS (reduced-motion safe), and bossCinematic.js', () => {
  const html = read('v2/index.html');
  const css = read('v2/css/ui-v4.css');
  const cine = read('v2/js/modules/bossCinematic.js');
  assert.ok(html.includes('id="cineBars"'), 'index.html must include #cineBars');
  assert.ok(css.includes('.cine-bars[data-cine="execution"]'), 'CSS must style execution letterbox');
  assert.ok(css.includes('.cine-bars[data-cine="phase"]'), 'CSS must style phase letterbox');
  assert.ok(css.includes('.cine-bars[data-cine="kill"]'), 'CSS must style kill letterbox');
  assert.ok(css.includes('prefers-reduced-motion: reduce') && css.includes('.cine-bars { display: none !important; }'), 'CSS must respect reduced motion');
  assert.ok(cine.includes('syncCineBars(kind)') && cine.includes("syncCineBars('')"), 'bossCinematic must toggle and clear #cineBars');
});

test('v680: hero riposteSlash profile drives forward step + gold sword glow pulse and wires into combatEngine', () => {
  assert.ok(HERO_CINE_PROFILES.riposteSlash, 'riposteSlash profile must exist');
  const G = { fit: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } }, root: { traverse() {} } };
  assert.equal(startHeroCinematicMotion(G, 'riposteSlash'), true);
  const out = stepHeroCinematicMotion(G, 0.08);
  assert.equal(out.active, true);
  assert.ok(out.swordPulse > 1.3, 'riposteSlash must amplify sword glow');
  assert.ok(out.cloakBoost > 0.5, 'riposteSlash must boost cloak sway');
  assert.ok(read('v2/js/modules/combatEngine.js').includes("_heroCineReq = 'riposteSlash'"));
});
