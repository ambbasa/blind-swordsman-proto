/* tests/unit/runtime-smoke.test.mjs — 심안: 묵검 실런타임 결합 스모크 게이트 (Phase 1-2)
 * 목적: 목업으로 가려졌던 실제 audio.js / bossEngine.js 런타임 ReferenceError·TypeError를 배포 전 원천 차단한다.
 */
import assert from 'node:assert/strict';

function makeParam() {
  return {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {}
  };
}
function makeNode() {
  return {
    gain: makeParam(),
    frequency: makeParam(),
    Q: makeParam(),
    playbackRate: makeParam(),
    detune: makeParam(),
    threshold: makeParam(),
    knee: makeParam(),
    ratio: makeParam(),
    attack: makeParam(),
    release: makeParam(),
    pan: makeParam(),
    type: 'sine',
    buffer: null,
    loop: false,
    curve: null,
    oversample: 'none',
    connect() { return this; },
    disconnect() {},
    start() {},
    stop() {},
    onended: null
  };
}
class MockAudioContext {
  constructor() {
    this.currentTime = 1.0;
    this.state = 'running';
    this.sampleRate = 44100;
    this.destination = makeNode();
  }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  createGain() { return makeNode(); }
  createOscillator() { return makeNode(); }
  createBiquadFilter() { return makeNode(); }
  createBufferSource() { return makeNode(); }
  createDynamicsCompressor() { return makeNode(); }
  createConvolver() { return makeNode(); }
  createWaveShaper() { return makeNode(); }
  createStereoPanner() { return makeNode(); }
  createBuffer(ch, len, sr) {
    return {
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      getChannelData() { return new Float32Array(len); }
    };
  }
  decodeAudioData(_buf, ok) {
    const b = this.createBuffer(1, 100, 44100);
    if (ok) ok(b);
    return Promise.resolve(b);
  }
}

globalThis.window = globalThis;
globalThis.AudioContext = MockAudioContext;
globalThis.webkitAudioContext = MockAudioContext;
globalThis.document = { addEventListener() {} };
globalThis.fetch = () => Promise.resolve({ ok: false, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });

// 1) Real audio.js unmuted full-surface smoke test (all exported functions)
const { createAudio } = await import('../../v2/js/audio.js');
const audio = createAudio();
audio.setQuiet(false);
audio.resume();

let audioCalls = 0;
for (const key of Object.keys(audio)) {
  if (typeof audio[key] !== 'function' || key === 'setQuiet' || key === 'setLastPans') continue;
  const cases = [[], [0.7, 0], [1.25], [0.55, 2, 3], [true, 5]];
  for (const args of cases) {
    audio[key](...args);
    audioCalls++;
  }
}
audio.setLastPans([{ x: 0, z: 0 }]);
assert.ok(audioCalls > 150, `Expected >150 audio invocations, got ${audioCalls}`);

// 2) Real audio.js + bossEngine.js melee hit E2E test (prevents audio.slash crash blocking hero damage)
const { createBossEngine } = await import('../../v2/js/modules/bossEngine.js');
const rt = {
  developerMode: false,
  audio,
  bossTiming: () => ({ walkT: 1.0, teleT: 0.9, chargeSp: 11, chargeT: 0.6, stunT: 1.2 }),
  S: {
    playing: true,
    hp: 150,
    maxHp: 150,
    hitIframe: 0,
    hero: { x: 0, z: 0 },
    zombies: [],
    hazards: [],
    time: 0,
    stage: { boss: { id: 'dokkaebi', name: '도깨비' } }
  },
  dist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
  clipBound: (p) => p,
  placeGroup: () => {},
  three: { vfx3d: { spawnSparks: () => {}, spawnParryClash: () => {}, spawnImpactBurst: () => {}, spawnShockRing: () => {}, spawnSlashRibbon: () => {}, spawnSwirl: () => {}, spawnSmokePlume: () => {}, spawnDebris: () => {}, spawnGroundMark: () => {}, spawnLightning: () => {}, spawnDashWake: () => {}, spawnCleaveNova: () => {}, syncWardDome: () => {}, setBiomePalette: () => {} } },
  $: () => null,
  relicOn: () => false,
  save: { a11y: {} },
  modeDmg: (d) => d,
  art: { kickChar: () => {} },
  renderHud: () => {},
  endRun: () => {},
  spawnFloater: () => {},
  CFG: { hitIframe: 0.28, iframeMs: 280, hurtVignette: 0.3 },
  showJudge: () => {},
  showBanner: () => {},
  syncHud: () => {},
  flashDamage: () => {},
  onHeroHit: () => {},
  endGame: () => {}
};
const be = createBossEngine(rt);
const boss = {
  isBoss: true,
  alive: true,
  x: 1.5,
  z: 0,
  r: 1.2,
  hp: 500,
  maxHp: 500,
  state: 'melee',
  stateT: 0.45,
  melee: {
    tell: 0.42,
    dur: 0.78,
    aimA: Math.PI,
    range: 3.4,
    halfArc: 1.15,
    dmg: 18,
    hit: false
  }
};
be.stepBoss(boss, 0.016);
assert.equal(boss.melee.hit, true, 'boss melee should mark hit=true');
assert.equal(rt.S.hp, 132, `boss melee must deal 18 dmg through real audio.slash (got hp=${rt.S.hp})`);
assert.ok((rt.S.camPunch || 0) >= 2.0, `boss melee hurt should trigger camPunch (got ${rt.S.camPunch})`);
assert.ok((rt.S.shake || 0) >= 0.5, `boss melee hurt should trigger shake (got ${rt.S.shake})`);

console.log(`RUNTIME SMOKE GATE PASSED (audio=${audioCalls} calls, boss melee hp 150->${rt.S.hp})`);

// 3) Phase 2-3 audio cues & Phase 3 school synergies smoke test
audio.iceFreeze();
audio.teleCue('danger');
audio.teleCue('parry');
audio.teleCue('soak');
audio.teleCue('safe');
audio.uiClick(true);
audio.rewardOpen();

const { computeSchoolSynergies, schoolOfUpgrade } = await import('../../v2/js/modules/runUpgrades.js');
assert.equal(schoolOfUpgrade('ice').id, 'frost');
const syn1 = computeSchoolSynergies((k) => (k === 'parry' ? 2 : 0), (k) => (k === 'ice' ? 1 : 0));
const frost1 = syn1.find((x) => x.id === 'frost');
assert.equal(frost1.total, 3);
assert.equal(frost1.tier, 1);
const synMono = computeSchoolSynergies((k) => (k === 'parry' ? 6 : 0), () => 0);
assert.equal(synMono.find((x) => x.id === 'frost').tier, 1);
const syn2 = computeSchoolSynergies((k) => (k === 'parry' ? 3 : 0), (k) => (k === 'ice' ? 3 : 0));
const frost2 = syn2.find((x) => x.id === 'frost');
assert.equal(frost2.total, 6);
assert.equal(frost2.tier, 2);

audio.comboMilestone(10);
audio.comboMilestone(25);
audio.multiKill(3);
audio.multiKill(5);
audio.phaseShift(2);
audio.phaseShift(3);

// 4) Phase 8-2: 4-Act bosses smoke (dokkaebi, gumiho, jeoseung, imugi) + all 4 schools
for (const bId of ['dokkaebi', 'gumiho', 'jeoseung', 'imugi']) {
  rt.S.hp = 150;
  rt.S.hitIframe = 0;
  rt.S.hero = { x: 0, z: 0 };
  rt.S.stage = { boss: { id: bId, name: bId } };
  const tb = {
    isBoss: true, alive: true, x: 1.5, z: 0, r: 1.2, hp: 500, maxHp: 500,
    state: 'melee', stateT: 0.45,
    melee: { tell: 0.42, dur: 0.86, aimA: Math.PI, range: 3.4, halfArc: 1.15, dmg: 18, hit: false }
  };
  be.stepBoss(tb, 0.016);
  assert.equal(tb.melee.hit, true, `${bId} melee must hit`);
  assert.equal(rt.S.hp, 132, `${bId} melee must deal 18 dmg`);
}
for (const [k, scId] of [['dash', 'flash'], ['fire', 'flame'], ['ice', 'frost'], ['poison', 'shadow']]) {
  assert.equal(schoolOfUpgrade(k).id, scId);
}

audio.fireBurst();
