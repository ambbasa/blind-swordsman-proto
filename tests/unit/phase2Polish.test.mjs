import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBossCinematic } from '../../v2/js/modules/bossCinematic.js';
import { createAudio } from '../../v2/js/audio.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 2.1 (softGlow.js, glbprops.js, glbhero.js, simanVfxPools.js): 1 shared radial glow texture, AdditiveBlending, depthWrite:false, zero fullscreen bloom', () => {
  const glowSrc = read('v2/js/modules/softGlow.js');
  assert.ok(glowSrc.includes('let _sharedGlowTex = null'));
  assert.ok(glowSrc.includes('THREE.AdditiveBlending'));
  assert.ok(glowSrc.includes('depthWrite: false'));
  assert.doesNotMatch(glowSrc, /EffectComposer|UnrealBloomPass|BloomEffect/);

  const propsSrc = read('v2/js/glbprops.js');
  assert.ok(propsSrc.includes('createSoftGlowSprite'));
  assert.ok(propsSrc.includes('scenery-glow-'));

  const heroSrc = read('v2/js/glbhero.js');
  assert.ok(heroSrc.includes('hero-blade-glow-'));
  assert.ok(heroSrc.includes('bladeGlowSprites'));

  const poolsSrc = read('v2/js/modules/simanVfxPools.js');
  assert.ok(poolsSrc.includes('self._coreGlows = []'));
  assert.ok(poolsSrc.includes('export function spawnCoreGlowPool'));
  assert.ok(poolsSrc.includes('export function stepCoreGlowPool'));
});

test('Phase 2.2 (inklights.js): wind-swayed pine/cloud gobo shadow cancelled by warm firelight pools', () => {
  const lightsSrc = read('v2/js/inklights.js');
  assert.ok(lightsSrc.includes('float _gGoboShadow(vec2 wp, float t)'));
  assert.ok(lightsSrc.includes('goboWarmCancel = 1.0 - clamp(warmAccum'));
  assert.ok(lightsSrc.includes('gl_FragColor.rgb *= mix(1.0, 0.66, clamp(goboMask'));
});

test('Phase 2.3 (glbhero.js, lobbyPreview3d.js): robe/ribbon vertex sway with v619 jade-free rim & skin normal non-regression', () => {
  const heroSrc = read('v2/js/glbhero.js');
  assert.ok(heroSrc.includes('aSwayMask'));
  assert.ok(heroSrc.includes('uSwayTime'));
  assert.ok(heroSrc.includes('uDashBoost'));
  assert.ok(heroSrc.includes('export function tickHeroGlbSway'));
  assert.ok(heroSrc.includes('uRimAmt = { value: isPreview ? 0.0 : 0.11 }'));
  assert.ok(heroSrc.includes('isSkinSlot') && heroSrc.includes('PBR_MAP_TABLE.heroSlots'));

  const lobbySrc = read('v2/js/lobbyPreview3d.js');
  assert.ok(lobbySrc.includes('tickHeroGlbSway(hero, dt, false)'));
});

test('Phase 2.4 (bossCinematic.js): dynamic boss camera triggers for encounter/parry/kill, smooth recovery, reducedMotion respected', () => {
  let reduced = false;
  const mockRt = {
    reducedMotion: () => reduced,
    a11yShake: () => false,
    $: () => null,
    S: {}
  };
  const cin = createBossCinematic(mockRt);
  assert.equal(cin.triggerBossDynamicCam('encounter'), true);
  const s1 = cin.sampleBossDynamicCam(0.12);
  assert.equal(s1.active, true);
  assert.ok(s1.zoomDist < 1.0 && s1.zoomDist >= 0.84, 'encounter should zoom in safely');
  assert.ok(s1.zoomFov > 0 && Math.abs(s1.tiltRoll) > 0, 'encounter should add subtle fov & roll');

  let last = s1;
  for (let i = 0; i < 30; i++) last = cin.sampleBossDynamicCam(0.04);
  assert.equal(last.active, false);
  assert.equal(last.zoomDist, 1);
  assert.equal(last.tiltRoll, 0);

  assert.equal(cin.triggerBossDynamicCam('parry'), true);
  const p1 = cin.sampleBossDynamicCam(0.10);
  assert.equal(cin.triggerBossDynamicCam('parry'), true);
  const p2 = cin.sampleBossDynamicCam(0.10);
  assert.ok(Math.sign(p1.tiltRoll) !== Math.sign(p2.tiltRoll), 'parry should alternate subtle tilt sign');
  assert.equal(cin.triggerBossDynamicCam('kill'), true);
  let k1 = cin.sampleBossDynamicCam(0.05);
  for (let i = 0; i < 3; i++) k1 = cin.sampleBossDynamicCam(0.05);
  assert.ok(k1.zoomFov > p1.zoomFov, 'kill zoom should be stronger than parry');

  reduced = true;
  assert.equal(cin.triggerBossDynamicCam('kill'), false);
  const r0 = cin.sampleBossDynamicCam(0.016);
  assert.equal(r0.active, false);
  assert.equal(r0.tiltRoll, 0);
});

test('Phase 2.5 (audio.js): 3-layer slash/hit/killInk synthesis with 1/2/3-hit differentiation & WebAudio safety guards', () => {
  const audioSrc = read('v2/js/audio.js');
  assert.ok(audioSrc.includes('function slash(lenRatio, combo, step)'));
  assert.ok(audioSrc.includes('function hit(perfect, combo, material)'));
  assert.ok(audioSrc.includes('function killInk(isBoss, combo)'));
  assert.ok(audioSrc.includes("sfxCool('killInk'"));

  const a = createAudio();
  assert.equal(typeof a.slash, 'function');
  assert.equal(typeof a.hit, 'function');
  assert.equal(typeof a.killInk, 'function');
  assert.doesNotThrow(() => {
    a.slash(0.6, 1, 1);
    a.slash(0.8, 2, 2);
    a.slash(1.0, 3, 3);
    a.hit(false, 1, 'flesh', 1);
    a.hit(true, 2, 'metal', 2);
    a.hit(true, 3, 'stone', 3);
    a.killInk(false, 3);
    a.killInk(true, 6);
  });
  assert.ok(a.info().kinds.includes('killInk'));
});

test('Phase 2.6 (#ov-stage v4 CSS unification): #btnStageGo blade CTA & #stageKicker dark-gold badge', () => {
  const v3 = read('v2/css/ui-v3.css');
  const v4 = read('v2/css/ui-v4.css');
  assert.ok(v3.includes('#ov-stage #btnStageGo'));
  assert.ok(v4.includes('#ov-stage #btnStageGo'));
  assert.ok(v4.includes('btn_cta_blade_v3.webp'));
  assert.ok(v4.includes('#ov-stage #stageKicker.stage-kicker'));
});
