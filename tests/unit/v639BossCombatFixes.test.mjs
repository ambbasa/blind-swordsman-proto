// v639 제보 버그 4건 + 전투 가독성·잔광·겹침 3건 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepBossStrafeMove } from '../../v2/js/modules/soulslikeCombat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

test('v639 #1 bloodstone GLB gets cloned red emissive material and keeps halo', () => {
  const src = read('v2/js/bossFx.js');
  const i = src.indexOf("const bloodTpl = map.get('forma_bloodstone');");
  assert.ok(i > 0);
  const block = src.slice(i, i + 2200);
  assert.match(block, /mat\.clone\(\)/);
  // v642: 전체 균일 발광(0xd92420 / 2.0)은 흑요석 혈맥 발광으로 대체됨
  assert.match(block, /c\.emissive\.setHex\(0xc81e1e\)/);
  assert.doesNotMatch(block, /emissiveMap = null/);
  assert.match(block, /slot\.haloMesh\.visible = true/);
  assert.doesNotMatch(block, /slot\.haloMesh\.visible = false/);
  assert.doesNotMatch(src, /slot\.crystalGrp\.visible = !slot\.hasGlb/);
});

test('v639 #2 resist floating text skips auto/dot ticks and has 0.5s per-boss cooldown', () => {
  const src = read('v2/js/modules/combatEngine.js');
  assert.match(src, /let resistPop = isCasting && !isAuto;/);
  assert.match(src, /nowMsR - z\._lastResistPopAt < 500/);
  assert.match(src, /spawnDamageNumber\(z\.x, z\.z, dealt, isWeak, resistPop, bossTag\)/);
  assert.doesNotMatch(src, /spawnDamageNumber\(z\.x, z\.z, dealt, isWeak, isCasting, bossTag\)/);
});

test('v639 #3 boss fade opacity uses body-only art.setOpacity and fallback keeps transparent materials', () => {
  for (const [f, fn] of [['v2/js/modules/bossSignatureKit.js', 'setOpacity'], ['v2/js/modules/dungeonBossGimmicks.js', 'setBossOpacity']]) {
    const src = read(f);
    const i = src.indexOf('function ' + fn + '(rt, z, op) {');
    assert.ok(i > 0, f + ' signature');
    const body = src.slice(i, src.indexOf('\n}\n', i));
    assert.match(body, /rt\.art\.setOpacity\(z\.obj, op\)/);
    assert.match(body, /_origTransparent/);
    assert.match(body, /sharedMat/);
    assert.doesNotMatch(src, new RegExp(fn + '\\(z, '));
  }
  assert.match(read('v2/js/art.js'), /setOpacity: function \(group, o\) \{ return this\.setCharOpacity\(group, o\); \}/);
});

test('v639 #4 boss closing for melee approaches instead of strafing in 4.2~6.2m band', () => {
  assert.match(read('v2/js/modules/bossEngine.js'), /z\._closingForMelee = !!_closingForMelee;/);
  const hero = { x: 0, z: 0 };
  const a = { x: 0, z: 5.0, strafeDir: 1, strafeFlipT: 5, _closingForMelee: true };
  const ra = stepBossStrafeMove(a, hero, 3, 0.1, (p) => p);
  assert.ok(Math.hypot(a.x, a.z) < 5.0 - 0.1, 'closing boss should move toward hero, got ' + Math.hypot(a.x, a.z));
  assert.equal(ra.mode, 'close');
  const b = { x: 0, z: 5.0, strafeDir: 1, strafeFlipT: 5, _closingForMelee: false };
  stepBossStrafeMove(b, hero, 3, 0.1, (p) => p);
  assert.ok(Math.abs(Math.hypot(b.x, b.z) - 5.0) < 0.02, 'normal standoff keeps distance');
});

test('v639 #4 blocked boss flips detour side instead of walking in place', () => {
  const hero = { x: 0, z: 0 };
  // clip that pins the boss in place (prop collision pushing back)
  const stuck = () => ({ x: 0, z: 8.0 });
  const z = { x: 0, z: 8.0, strafeDir: 1, strafeFlipT: 5, detourSide: 1 };
  stepBossStrafeMove(z, hero, 3, 0.1, stuck);
  assert.equal(z.detourSide, -1);
});

test('v639 #5 ink canvas backing store is reset and cleared on stage start and boss intro', () => {
  const s = read('v2/js/modules/strokeInput.js');
  const i = s.indexOf('function clearInk() {');
  const body = s.slice(i, s.indexOf('\n}\n', i));
  assert.match(body, /c\.width = w;/);
  assert.match(body, /c\.height = h;/);
  assert.match(read('v2/js/modules/stageFlow.js'), /function startRun\(opts\) \{\n  if \(rt\.clearInk\) rt\.clearInk\(\);/);
  assert.match(read('v2/js/modules/bossCinematic.js'), /function startBossIntro[\s\S]{0,400}rt\.clearInk\(\)/);
  assert.match(read('v2/js/modules/mainLoop.js'), /if \(rt\.inkFade <= 0\) rt\.clearInk\(\);/);
});

test('v639 #6 multi-hit white flash is reduced to partial/rim glow', () => {
  assert.match(read('v2/js/glbboss.js'), /uHitFlash \* \(0\.22 \+ 1\.25 \* hRimF\)/);
  assert.match(read('v2/js/hd2dSprite.js'), /const fk = f \* 0\.4;/);
});

test('v639 #7 tutorial skip chip moved off pause/combo and badge hidden during boss cinema', () => {
  const css = read('v2/css/ui-v4.css');
  const i = css.indexOf('/* v639: 튜토리얼');
  assert.ok(i > 0);
  const block = css.slice(i, i + 400);
  assert.match(block, /left: 12px;/);
  assert.match(block, /min-height: 44px;/);
  assert.match(css, /#app\.boss-cinema-on #btnSkip \{ display: none; \}/);
  assert.match(read('v2/js/modules/tutorialSys.js'), /bossCinema'\) : null;\n  if \(\(cine && !cine\.hidden\)/);
});

test('v639 cache version applied', () => {
  assert.match(read('v2/sw.js'), /siman-v719/);
});
