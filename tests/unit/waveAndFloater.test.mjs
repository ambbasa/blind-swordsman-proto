import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { STAGES } from '../../v2/js/modules/stages.js';

/* 1. Stages 6~16 wave spawn pacing bounds */
for (let i = 5; i <= 15; i++) {
  const st = STAGES[i];
  assert.ok(st && st.spawn, `Stage ${i + 1} missing spawn config`);
  assert.ok(st.spawn.ms >= 410 && st.spawn.ms <= 540, `Stage ${i + 1} spawn.ms out of eased range: ${st.spawn.ms}`);
  assert.ok(st.spawn.max >= 40 && st.spawn.max <= 54, `Stage ${i + 1} spawn.max out of eased range: ${st.spawn.max}`);
}
assert.equal(STAGES[5].spawn.ms, 540);
assert.equal(STAGES[5].spawn.max, 40);
assert.equal(STAGES[15].spawn.ms, 410);
assert.equal(STAGES[15].spawn.max, 54);

/* 2. Low-HP emergency heal orb drop in combatVisualLoot.js */
const lootSrc = fs.readFileSync('v2/js/modules/combatVisualLoot.js', 'utf8');
assert.match(lootSrc, /rt\.S\.hp\s*<\s*maxH\s*\*\s*0\.45\s*&&\s*Math\.random\(\)\s*<\s*0\.10\)\s*return\s*'heal'/, 'Emergency heal drop rule missing');

/* 3. Small crit suppression (<15 -> tick) in combatEngine.js */
const combatSrc = fs.readFileSync('v2/js/modules/combatEngine.js', 'utf8');
assert.match(combatSrc, /if\s*\(dmgVal\s*>=\s*15\)\s*\{\s*rt\.spawnFloater\(z\.x,\s*z\.z,\s*'치명! '\s*\+\s*dmgVal,\s*'crit'\)/, 'Crit >= 15 guard missing');
assert.match(combatSrc, /dmgVal\s*<\s*15\s*\?\s*'tick'\s*:\s*'dmg'/, 'Small hit tick demotion missing');

/* 4. Live execution of overlay2d.js floater pool: aggregation, <=10 cap, tactical callout protection */
const overlaySrc = fs.readFileSync('v2/js/modules/overlay2d.js', 'utf8');
const startIdx = overlaySrc.indexOf('const _FLOATER_MAX_ACTIVE = 6;');
const endIdx = overlaySrc.indexOf('/* v340 Phase 6-1:', startIdx);
assert.ok(startIdx >= 0 && endIdx > startIdx, 'Floater block not found in overlay2d.js');
const floaterSnippet = overlaySrc.slice(startIdx, endIdx);

const sandbox = { Math, Number, String };
vm.createContext(sandbox);
vm.runInContext(floaterSnippet + '\nthis._api = { _floaters, _FLOATER_MAX_ACTIVE, spawnFloater, _parseFloaterDmg };', sandbox);
const { _floaters, _FLOATER_MAX_ACTIVE, spawnFloater, _parseFloaterDmg } = sandbox._api;

assert.equal(_FLOATER_MAX_ACTIVE, 6);
assert.deepEqual({ ..._parseFloaterDmg('9') }, { prefix: '', val: 9 });
assert.deepEqual({ ..._parseFloaterDmg('치명! 52') }, { prefix: '치명! ', val: 52 });
assert.equal(_parseFloaterDmg('혈석 · 피하기!'), null);

const resetPool = () => { for (const f of _floaters) { f.alive = false; f.t = 0; f.dmgSum = 0; f.text = ''; } };

/* 4a. 30 rapid multi-hits in one spot merge into 1 summed floater */
resetPool();
for (let i = 0; i < 30; i++) spawnFloater(1.0 + (i % 3) * 0.2, 2.0, String(3 + (i % 3)), 'tick');
const activeA = _floaters.filter(f => f.alive);
assert.equal(activeA.length, 1, `Expected 1 merged floater, got ${activeA.length}`);
assert.equal(activeA[0].dmgSum, 120, `Expected summed dmg 120, got ${activeA[0].dmgSum}`);
assert.equal(activeA[0].text, '120', `Expected '120' without crit spam, got ${activeA[0].text}`);

/* 4b. 20 spatially spread floaters enforce active cap <= 10 */
resetPool();
for (let i = 0; i < 20; i++) {
  for (const f of _floaters) if (f.alive) f.t += 0.02;
  spawnFloater(i * 5, 0, String(10 + i), 'dmg');
}
const activeB = _floaters.filter(f => f.alive);
assert.ok(activeB.length <= 10, `Expected <=10 active floaters, got ${activeB.length}`);

/* 4c. Tactical callouts are protected when minor ticks arrive at cap */
resetPool();
for (let i = 0; i < 6; i++) spawnFloater(i * 5, 0, '배후! ' + (100 + i), 'backstab');
spawnFloater(99, 99, '4', 'tick');
const activeC = _floaters.filter(f => f.alive);
assert.equal(activeC.length, 6);
assert.ok(activeC.every(f => f.kind === 'backstab'), 'Minor tick evicted a tactical callout');

console.log('[waveAndFloater.test] ALL PASSED');

/* 4d. v595: 14 rapid pierce score floaters merge into 1 clean floater */
resetPool();
for (let i = 0; i < 14; i++) spawnFloater(i * 0.4, 0, '+1000 ×14관통', 'score');
const activeD = _floaters.filter(f => f.alive);
assert.equal(activeD.length, 1, `Expected 1 merged score floater, got ${activeD.length}`);
