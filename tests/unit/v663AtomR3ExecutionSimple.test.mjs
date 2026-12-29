import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as THREE from '../../v2/vendor/three.module.min.js';
import { CFG } from '../../v2/js/modules/gameConfig.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { createCombatEngine } from '../../v2/js/modules/combatEngine.js';
import { stageOf } from '../../v2/js/modules/stages.js';
import { canExecuteBoss } from '../../v2/js/modules/soulslikeCombat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

register('data:text/javascript,' + encodeURIComponent(
  'export async function resolve(spec, ctx, next) {' +
  '  try { return await next(spec, ctx); } catch (e) {' +
  '    if (spec.startsWith(".") && spec.includes("?")) return next(spec.split("?")[0], ctx);' +
  '    throw e;' +
  '  }' +
  '}'
));

globalThis.window = globalThis.window || globalThis;
globalThis.window.THREE = THREE;
globalThis.document = globalThis.document || {
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {},
  createElement: () => ({
    width: 0, height: 0, style: {},
    getContext: () => new Proxy({}, {
      get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient')
        ? () => ({ addColorStop() {} })
        : (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => undefined)
    })
  })
};

const noop = () => {};
const DT = 1 / 60;

function harness(extra) {
  const judges = [];
  const S = Object.assign({
    playing: true, elapsed: 10, hp: 9999, maxHp: 9999, shake: 0, combo: 0, charge: 0,
    hero: { x: 2.5, z: 0 }, focus: { x: 0, z: 0 }, cam: { x: 0, z: 0 },
    zombies: [], spirits: [], shots: [], hazards: [], reflects: [],
    stage: stageOf(4), stageNo: 4, evo: {}, upgrades: {}, pool: ['hline', 'vline', 'vee']
  }, extra || {});
  const scene = new THREE.Scene();
  const base = {
    THREE, S, CFG, maxHp: () => S.maxHp,
    $: () => null,
    FX_COLORS: { gold: '#f2cc79' },
    save: { a11y: {} },
    audio: new Proxy({}, { get: () => noop }),
    art: { kickChar: noop, slashChar: noop, heroComboStep: () => 1, playFx: () => null },
    three: { scene, vfx3d: new Proxy({}, { get: () => noop }), lights: { burst: noop }, heroSpr: new THREE.Group() },
    inkFx: { burst: noop, ring: noop },
    bossFx: new Proxy({}, { get: () => noop }),
    telemetry: { event: noop },
    bossCfg: () => ({ patterns: ['charge'], seal: true }),
    bossTiming: () => ({ walkT: 2.6, teleT: 1.2, chargeSp: 16, chargeT: 0.4, stunT: 1.0 }),
    swordFx: () => ({ gapCharge: 0, gapDmgMul: 0, parryPoiseAdd: 0, groggyAdd: 0 }),
    gapInfo: () => ({ open: false }),
    actOf: (id) => Math.min(4, Math.floor((((id | 0) - 1) % 16) / 4) + 1),
    relicOn: () => false, gapBonus: () => 0, poiseBonus: () => 0, atkBonus: () => 0, dashDmg: () => 25,
    a11yShake: () => false, reducedMotion: () => false,
    dist: (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)),
    clampPointToArena: (x, z) => ({ x, z }), clipBound: (p) => p, placeGroup: noop,
    modeDmg: (d) => d, livingMarks: () => [], codexTreeBonuses: () => ({ dmgMul: 1 }), calcTacticalBonus: () => ({ backstab: false, dual: false, mul: 1 }),
    showJudge: (t) => judges.push(t),
    PAT_CUE: {}
  };
  const rt = new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      return noop;
    }
  });
  const be = createBossEngine(rt);
  rt.bossPoise = be.bossPoise;
  rt.bossPat = be.bossPat;
  rt.bossPhaseCheck = be.bossPhaseCheck;
  rt.refreshBossGlyphs = be.refreshBossGlyphs;
  const ce = createCombatEngine(rt);
  rt.killZombie = ce.killZombie;
  const z = { id: 'boss', isBoss: true, alive: true, x: 0, z: 0, r: 1.2, hp: 5000, maxHp: 5000, poise: 6, poiseMax: 6, state: "walk", stateT: 0, phase: 1, seq: ["hline"], seqI: 0 };
  S.boss = z;
  S.zombies.push(z);
  return { rt, S, z, be, ce, judges, scene };
}

function breakPoise(h) {
  for (let i = 0; i < 20 && h.z.state !== 'groggy'; i++) h.be.bossPoise(h.z, 1.0);
  assert.equal(h.z.state, 'groggy', 'poise break enters groggy');
}

function slash(h, amount = 20) {
  h.ce.hurtZombie(h.z, amount, 'slash', { type: 'hline', targets: [], hits: [], _bossHitN: 0 });
}

function simStep(h) {
  const S = h.S;
  let scale = 1;
  if ((S.slowMulT || 0) > 0 && S.slowMul < 1) scale *= Math.max(0.05, S.slowMul);
  S.elapsed += DT * scale;
  h.be.stepBoss(h.z, DT * scale);
  if ((S.slowMulT || 0) > 0) { S.slowMulT = Math.max(0, S.slowMulT - DT); if (S.slowMulT === 0) S.slowMul = 1; }
}

function stepBoss(h, seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) simStep(h);
}

const { stepExecutionMarker } = await import('../../v2/js/modules/soulslikeCombat.js');
const { buildBossBannerInfo } = await import('../../v2/js/modules/bossPatterns.js');
const { bossFx2dMethods } = await import('../../v2/js/modules/bossFx2d.js');
const { BOSS_SIGNATURE_SPECS } = await import('../../v2/js/modules/bossSignatureData.js');
const { DUNGEON_GIMMICK_IDS } = await import('../../v2/js/modules/dungeonBossGimmicks.js');
const { createTutorialSys } = await import('../../v2/js/modules/tutorialSys.js');

function act(h, input) {
  if (input === 'tap') h.ce.doParry(null);
  else slash(h);
}

function unlockExecution(h) {
  h.z.stateT = Math.max(h.z.stateT || 0, 0.3);
}

for (const distance of [2.5, 4.2]) {
  test('v663: 그로기 중 ' + distance + 'm에서 탭은 인살', () => {
    const h = harness({ hp: 5000 });
    h.S.hero.x = distance;
    breakPoise(h);
    unlockExecution(h);
    assert.equal(h.z._groggyCombo, 0);
    const hp0 = h.z.hp;
    h.ce.doParry(null);
    assert.equal(h.z.state, 'execution');
    stepBoss(h, 1.2);
    assert.equal(h.S.executionsN, 1);
    assert.equal(hp0 - h.z.hp, Math.round(h.z.maxHp * 0.21));
    assert.equal(h.S.hp, 5000 + Math.round(h.S.maxHp * 0.05));
  });
}

test('v663: 그로기 중 4.2m 안 일섬은 연참이고 인살이 아니다', () => {
  const h = harness();
  h.S.hero.x = 2.5;
  breakPoise(h);
  unlockExecution(h);
  const hp0 = h.z.hp;
  slash(h);
  assert.equal(h.z.state, 'groggy');
  assert.equal(h.z._execUsed, false);
  assert.equal(h.z._groggyCombo, 1);
  assert.ok(h.z.hp < hp0, 'combo slash deals groggy damage');
  assert.equal(h.S.executionsN || 0, 0);
});

test('v663: 브레이크 후 0.3초 안의 탭은 즉시 인살이 아니다', () => {
  const h = harness();
  h.S.hero.x = 2.5;
  breakPoise(h);
  assert.equal(h.z.stateT, 0);
  h.ce.doParry(null);
  assert.equal(h.z.state, 'groggy');
  assert.equal(h.S.executionsN || 0, 0);
  h.z.stateT = 0.29;
  h.ce.doParry(null);
  assert.equal(h.z.state, 'groggy');
  h.z.stateT = 0.3;
  h.ce.doParry(null);
  assert.equal(h.z.state, 'execution');
});

for (const input of ['tap', 'slash']) {
  test('v663: 4.2m 밖 ' + input + ' 입력은 그로기 중 언제든 인살이 아니다', () => {
    const h = harness();
    h.S.hero.x = 4.21;
    breakPoise(h);
    act(h, input);
    assert.equal(h.z.state, 'groggy');
    h.z.stateT = h.z.groggyDur - 0.3;
    h.z._groggyCombo = 4;
    h.z.groggyDmgTaken = h.z.groggyDmgCap;
    assert.equal(canExecuteBoss(h.S, h.z), false);
    act(h, input);
    assert.equal(h.z.state, 'groggy');
    assert.equal(h.S.executionsN || 0, 0);
  });
}

test('v663: 그로기 시작과 함께 몸 중앙에 붉은 표식이 뜨고 가까이 가면 금빛이 된다', () => {
  const h = harness();
  h.z.obj = new THREE.Group();
  h.z.obj.userData.worldH = 3;
  h.rt.three.camera = new THREE.PerspectiveCamera();
  h.rt.three.camera.position.set(10, 20, 10);
  h.rt.three.camera.lookAt(0, 0, 0);
  h.S.hero.x = 6;
  breakPoise(h);
  const m = h.z._execMarker;
  assert.equal(m.visible, true);
  assert.equal(m.position.x, h.z.x);
  assert.equal(m.position.y, 1.5);
  assert.equal(m.position.z, h.z.z);
  assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
  assert.equal(m.userData.innerMat.color.getHex(), 0xe62038);
  assert.ok(m.quaternion.angleTo(h.rt.three.camera.quaternion) < 1e-6);
  h.S.hero.x = 4.2;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
  unlockExecution(h);
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xffc83c);
  assert.equal(m.userData.innerMat.color.getHex(), 0xffc83c);
  h.S.hero.x = 4.21;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
  h.S.hero.x = 2;
  h.z.stateT = 0.3;
  h.ce.doParry(null);
  assert.equal(m.visible, false);
});

test('v663: 1장 첫 그로기 안내는 저장되어 한 번만 나온다', () => {
  const guides = [];
  let persisted = 0;
  const rt = {
    save: { moments: { btut_groggy: 1 }, bossTutDone: 0, a11y: {} },
    qa: {},
    S: { stageNo: 2, slowMul: 1, slowMulT: 0, boss: null },
    persist() { persisted++; },
    showGuide(text) { guides.push(text); },
    telemetry: { event() {} }
  };
  let api = createTutorialSys(rt);
  assert.equal(api.onBossTutEvent('groggy'), false);
  assert.deepEqual(guides, []);
  rt.S.stageNo = 1;
  assert.equal(api.onBossTutEvent('groggy'), true);
  assert.deepEqual(guides, ['표식이 뜨면 탭으로 인살']);
  assert.equal(rt.save.moments.btut_groggy_marker, 1);
  assert.equal(persisted, 1);
  rt.save = JSON.parse(JSON.stringify(rt.save));
  api = createTutorialSys(rt);
  assert.equal(api.onBossTutEvent('groggy'), false);
  assert.equal(guides.length, 1);
});

function renderedText(info) {
  const texts = [];
  const target = {
    fillText(t) { texts.push(String(t)); },
    strokeText(t) { texts.push(String(t)); },
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; }
  };
  const ctx = new Proxy(target, {
    get(t, k) { return k in t ? t[k] : () => {}; },
    set(t, k, v) { t[k] = v; return true; }
  });
  const r = { x: 0, y: 0, width: 390, height: 844 };
  bossFx2dMethods.drawSkillBanner.call({}, ctx, r, info, 0.5);
  bossFx2dMethods.drawRaidWarning.call({}, ctx, r, info, 0.5);
  return texts;
}

function assertGanpa(info, label) {
  assert.ok(info, label);
  if (info.mode !== 'dodge') return;
  const texts = renderedText(info);
  const all = [info.name, info.hint, info.wowAlert, ...texts].filter(Boolean).join(' | ');
  assert.equal(all.includes('회피'), false, label + ': ' + all);
  assert.equal(all.includes('옆으로 일섬'), false, label + ': ' + all);
  assert.ok(texts.includes('간파'), label + ': ' + all);
}

test('v663: 돌진 배너와 붉은 배너에 회피나 옆으로 일섬이 없다', () => {
  const base = { alive: true, x: 0, z: 0 };
  for (const stateT of [0, 0.9]) {
    const charge = buildBossBannerInfo({ ...base, state: 'telegraph', stateT }, {}, { teleT: 1 }, 1);
    assertGanpa(charge, 'charge');
    assert.equal(charge.wowAlert, '돌진 예고 — 스와이프로 베어 넘겨라');
    assert.equal(charge.hint, '스와이프로 베어 넘겨라');
  }

  const states = ['melee', 'slamTele', 'sweepTele', 'mimicTele', 'clones', 'veil', 'shuffle', 'donut',
    'gaze', 'pizza', 'wardRing', 'crossSlash', 'meteor', 'safetyDance', 'soulOrbs', 'vortexPull',
    'laserSweep', 'losBlast', 'chainStake', 'rhythm', 'tether', 'kiai', 'chant', 'clash'];
  let red = 0;
  for (const state of states) {
    const data = { beats: [1], idx: 0, tele: 1, tell: 1, dur: 1, warn: 0.5, sweepDur: 0.5, t: 0, step: 1, beat: 1 };
    for (const stateT of [0, 0.1, 0.9]) {
      const z = { ...base, state, stateT };
      z[state] = { ...data };
      z[state.replace(/Tele$/, '')] = { ...data };
      const info = buildBossBannerInfo(z, { [state]: { t: 1 } }, { teleT: 1 }, 1);
      if (info && info.mode === 'dodge') { red++; assertGanpa(info, state + '@' + stateT); }
    }
  }
  assert.ok(red > 20);

  for (const id of [...Object.keys(BOSS_SIGNATURE_SPECS), ...DUNGEON_GIMMICK_IDS]) {
    for (const sweetOpen of [false, true]) {
      const info = buildBossBannerInfo({ ...base, state: 'dungeonGimmick', stateT: 1, dg: { id, sweetOpen } }, {}, {}, 1);
      assertGanpa(info, id + (sweetOpen ? ' open' : ''));
    }
  }
  for (const kind of ['bell', 'lamps', 'sheath', 'shoulder', 'pearls']) {
    for (let beat = 0; beat < 4; beat++) {
      assertGanpa(buildBossBannerInfo({ ...base, state: 'signature', signature: { kind, beat, name: kind, time: 1, duration: 2 } }, {}, {}, 1), kind + beat);
    }
  }
  for (const kind of ['hunt', 'feint']) {
    for (let beat = 0; beat < 2; beat++) {
      assertGanpa(buildBossBannerInfo({ ...base, state: 'actTrial', trial: { kind, beat, name: kind } }, {}, {}, 1), kind + beat);
    }
  }
  for (const f of [0, 1]) {
    const texts = renderedText({ mode: 'dodge', name: '붉은 공격', f, rem: 0.4 });
    assert.ok(texts.some((t) => t.includes('스와이프로 베어 넘겨라')));
    assert.equal(texts.some((t) => t.includes('회피')), false);
  }
});

test('v663: 그로기 배너와 안내는 표식 탭을 가리키고 인살 플로터는 인살!이다', () => {
  const info = buildBossBannerInfo({ alive: true, state: 'groggy', stateT: 0.4, groggyDur: 2.5 }, {}, {}, 1);
  assert.equal(info.wowAlert, '체세 붕괴 — 표식에 탭!');
  const tut = fs.readFileSync(path.join(ROOT, 'v2/js/modules/tutorialSys.js'), 'utf8');
  assert.equal(tut.includes('표식이 뜨면 탭으로 인살'), true);
  assert.equal(tut.includes('표식이 뜨면 탭 또는 일섬'), false);
  const soul = fs.readFileSync(path.join(ROOT, 'v2/js/modules/soulslikeCombat.js'), 'utf8');
  assert.equal(soul.includes("'인살!'"), true);
  assert.equal(soul.includes('인살 · 치명일격!'), false);
});
