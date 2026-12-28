// v648 Phase 4: 경직(강인도 파괴) → 연참 콤보 → 인살 피니셔 루프 (실행 기반)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../v2/vendor/three.module.min.js';
import { CFG } from '../../v2/js/modules/gameConfig.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { createCombatEngine } from '../../v2/js/modules/combatEngine.js';
import { stageOf } from '../../v2/js/modules/stages.js';
import {
  EXECUTION_CFG, canExecuteBoss, executionReady, executeBossGroggy, stepExecutionCinematic
} from '../../v2/js/modules/soulslikeCombat.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';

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
    THREE, S, CFG,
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

/** mainLoop 처럼 슬로모 배율을 dt 에 적용하고 실시간 DT 만큼 슬로모 타이머를 줄인다 */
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

test('강인도 파괴 → 경직 진입: 첫 일섬은 인살이 아니라 연참, 조건 전 탭 인살 0건', () => {
  const h = harness();
  breakPoise(h);
  assert.equal(h.z._groggyCombo, 0);
  assert.equal(executionReady(h.z), false);
  const hp0 = h.z.hp;
  slash(h);
  assert.equal(h.z.state, 'groggy', 'first groggy slash does not execute');
  assert.equal(h.z._execUsed, false);
  assert.equal(h.z._groggyCombo, 1);
  assert.ok(h.z.hp < hp0, 'combo slash deals groggy damage');
  const tap = h.ce.doParry(null);
  assert.ok(!(tap && tap.parry && tap.parry.execution), 'tap before condition is not execution');
  assert.equal(h.z.state, 'groggy');
  assert.equal(h.S.executionsN || 0, 0);
});

test('연참 4회 → 인살 조건 충족 → 탭 인살 → 1.1초 연출 → 보스 복귀, 카메라·시간 배율 원복', () => {
  const h = harness();
  breakPoise(h);
  const hpStart = h.z.hp;
  for (let i = 1; i <= 4; i++) {
    slash(h);
    assert.equal(h.z.state, 'groggy', 'combo slash ' + i + ' keeps groggy');
    assert.equal(h.z._groggyCombo, i);
  }
  assert.equal(executionReady(h.z), true);
  assert.equal(canExecuteBoss(h.S, h.z), true);
  const hpBeforeExec = h.z.hp;
  assert.ok(hpStart - hpBeforeExec <= h.z.groggyDmgCap + 1e-6, 'combo damage respects 38% cap');
  const tap = h.ce.doParry(null);
  assert.ok(tap && tap.parry && tap.parry.execution, 'tap after 4 combos executes');
  assert.equal(h.z.state, 'execution');
  assert.equal(h.z._execUsed, true);
  assert.ok((h.S.iframe || 0) > 0.5, 'hero invulnerable during execution');
  assert.ok(h.S.camZoomT > 0.5 && h.S.camZoomAmt === EXECUTION_CFG.camZoom, 'camera zooms in');

  const phases = [];
  const motions = new Set();
  let tImpact = null;
  let elapsed = 0;
  const states = new Set();
  while (h.z.state === 'execution' && elapsed < 3) {
    simStep(h);
    elapsed += DT;
    if (false) console.log(elapsed.toFixed(3), h.z.state, h.z._execPhase, JSON.stringify(resolveBossAnim(h.z, false)), h.z._strikeFxT, h.z._strikeAnim);
    states.add(h.z.state);
    if (!phases.length || phases[phases.length - 1] !== h.S._execCine?.phase && h.z._execPhase) {
      if (phases[phases.length - 1] !== h.z._execPhase) phases.push(h.z._execPhase);
    }
    if (h.z.state !== 'execution') break;
    const m = resolveBossAnim(h.z, false);
    motions.add(m.clip);
    assert.ok(m.clip && m.clip !== 'idle', 'no idle during execution: ' + m.clip);
    if (tImpact == null && h.z.hp < hpBeforeExec) tImpact = elapsed;
    assert.ok((h.S.iframe || 0) > 0 || h.z.state !== 'execution', 'invulnerable while cinematic runs');
  }
  assert.ok(tImpact != null && tImpact >= 0.25 - DT * 1.5 && tImpact <= 0.25 + DT * 1.5, 'thrust impact at ~0.25s: ' + tImpact);
  assert.ok(elapsed >= 1.0 && elapsed <= 1.2, 'cinematic length 1.1s ±0.1: ' + elapsed);
  assert.equal(h.z.state, 'walk');
  assert.equal(hpBeforeExec - h.z.hp, Math.max(Math.round(5000 * EXECUTION_CFG.hpPct), Math.round(25 * EXECUTION_CFG.minDashMul)));
  assert.equal(h.S.executionsN, 1);
  assert.equal(h.S._execCine, null);
  assert.equal(h.S.camZoomT, 0, 'camera zoom restored');
  assert.equal(h.S.camZoomAmt, 0);
  assert.ok(!h.S.slowMulT || h.S.slowMul >= 1, 'time scale restored');
  assert.ok(Math.hypot(h.z.x, h.z.z) > 1.0, 'boss knocked back after draw slash');
  assert.equal(h.z.poise, h.z.poiseMax);
  assert.ok(motions.has('hit') && motions.has('stagger'), 'boss hit then stagger: ' + [...motions]);
  assert.deepEqual(phases.filter(Boolean), ['approach', 'thrust', 'draw']);
});

test('인살 조건: 남은 경직 시간 0.6초 이하이면 연참 없이도 일섬이 인살, 4.2m 밖이면 불가', () => {
  const h = harness();
  breakPoise(h);
  while (h.z.groggyDur - h.z.stateT > 1.0) simStep(h);
  assert.equal(h.z.state, 'groggy');
  assert.equal(executionReady(h.z), false);
  while (h.z.state === 'groggy' && h.z.groggyDur - h.z.stateT > 0.5) simStep(h);
  assert.equal(h.z.state, 'groggy');
  assert.ok(h.z.groggyDur - h.z.stateT <= 0.6 + 1e-6);
  assert.equal(executionReady(h.z), true);
  h.S.hero.x = 6.0;
  assert.equal(canExecuteBoss(h.S, h.z), false, 'beyond 4.2m');
  slash(h);
  assert.equal(h.z.state, 'groggy', 'far slash stays combo');
  h.S.hero.x = 2.5;
  slash(h);
  assert.equal(h.z.state, 'execution', 'near slash executes when ready');
});

test('38% 상한 도달은 경직을 끝내지 않고 인살 조건을 충족시킨다', () => {
  const h = harness();
  breakPoise(h);
  let hits = 0;
  while (h.z.state === 'groggy' && !h.z._groggyCapHit && hits < 30) {
    h.ce.hurtZombie(h.z, 400, 'slash', { type: 'hline', targets: [], hits: [] });
    hits++;
    if (executionReady(h.z) && h.z._groggyCombo >= 4) break;
  }
  assert.equal(h.z.state, 'groggy', 'cap does not end groggy');
  // 큰 피해로 상한에 닿게 한 뒤에도 경직 유지
  h.z.groggyDmgTaken = h.z.groggyDmgCap;
  h.z._groggyCapHit = false;
  h.ce.hurtZombie(h.z, 50, 'echo', { type: 'hline', targets: [], hits: [] });
  assert.equal(h.z.state, 'groggy');
  assert.equal(h.z._groggyCapHit, true);
  assert.equal(executionReady(h.z), true);
});

test('인살 없이 경직 시간이 끝나면 자세 55% 회복 후 기상', () => {
  const h = harness();
  breakPoise(h);
  slash(h);
  let guard = 0;
  while (h.z.state === 'groggy' && guard++ < 600) simStep(h);
  assert.ok(guard < 600);
  assert.equal(h.z.state, 'walk');
  assert.equal(h.z.poise, Math.round(h.z.poiseMax * 0.55));
  assert.equal(h.z._execMarker || null, null);
});

test('중복 인살·무한 경직 방지: 같은 경직에서 인살 1회, 연출 중 입력 무시, 다음 경직에서만 다시 가능', () => {
  const h = harness();
  breakPoise(h);
  for (let i = 0; i < 4; i++) slash(h);
  assert.ok(executeBossGroggy(h.rt, h.z, { killZombie: h.ce.killZombie }));
  const hpAfterStart = h.z.hp;
  assert.equal(executeBossGroggy(h.rt, h.z, {}), null, 'second execution rejected');
  h.ce.doParry(null);
  slash(h);
  assert.equal(h.z.hp, hpAfterStart, 'inputs during cinematic deal no damage');
  stepBoss(h, 1.2);
  assert.equal(h.z.state, 'walk');
  assert.equal(h.S.executionsN, 1);
  assert.equal(executeBossGroggy(h.rt, h.z, {}), null, 'no execution outside groggy');
  // 같은 경직으로 되돌리려 해도 _execUsed 가 막는다
  h.z.state = 'groggy'; h.z.stateT = 0; h.z.groggyDur = 2.5; h.z._groggyCombo = 4;
  assert.equal(canExecuteBoss(h.S, h.z), false);
  assert.equal(executeBossGroggy(h.rt, h.z, {}), null);
  h.z.state = 'walk';
  h.z.hp = h.z.maxHp;
  h.z.poise = h.z.poiseMax;
  breakPoise(h);
  assert.equal(h.z._execUsed, false, 'new groggy resets execution use');
  for (let i = 0; i < 4; i++) slash(h);
  h.ce.doParry(null);
  assert.equal(h.z.state, 'execution');
  stepBoss(h, 1.2);
  assert.equal(h.S.executionsN, 2);
});

test('인살로 보스가 죽으면 연출이 끝난 뒤 처치 처리, 바닥 표식은 하나만 재사용', () => {
  const h = harness();
  breakPoise(h);
  const marker = h.z._execMarker;
  assert.ok(marker, 'marker created on groggy');
  assert.equal(marker.visible, true);
  assert.ok(marker.userData.outerMat.opacity < 0.5, 'marker dim before ready');
  for (let i = 0; i < 4; i++) slash(h);
  h.be.stepBoss(h.z, DT);
  assert.ok(h.z._execMarker.userData.outerMat.opacity > 0.7, 'marker pulses when ready');
  h.z.hp = 100;
  h.ce.doParry(null);
  stepBoss(h, 0.4);
  assert.equal(h.z.state, 'execution');
  assert.equal(h.z.hp, 0);
  assert.equal(h.z.alive, true, 'kill deferred until cinematic ends');
  stepBoss(h, 0.8);
  assert.equal(h.z.alive, false);
  assert.equal(h.S._execCine, null);
  let markers = 0;
  h.scene.traverse((o) => { if (o === marker) markers++; });
  assert.equal(markers, 1);
  assert.equal(marker.visible, false);
});
