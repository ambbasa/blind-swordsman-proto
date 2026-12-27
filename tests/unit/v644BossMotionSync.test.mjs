// v644 Phase 1: 보스 3D 모션 단일 결정기 · 8클립 구간 재생 · 타격 프레임 동기화 (실행 기반)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveBossAnim, attachBossMotion, curveOf, driveBossGlbMotion, bossClipMarks, BOSS_CLIP_MARKS, bossMotionSample
} from '../../v2/js/modules/bossMotionResolver.js';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import { SOUL_A } from '../../v2/js/modules/bossSoulslikeA.js';

const TELE = SOUL_A.prep + SOUL_A.hold + SOUL_A.strike;

function fakeAction(duration) {
  const clip = { duration };
  return {
    time: 0, paused: false, enabled: false, weight: 1, ts: 1,
    getClip() { return clip; },
    setEffectiveTimeScale(v) { this.ts = v; },
    setEffectiveWeight(v) { this.weight = v; },
    fadeIn() {}, fadeOut() {}, play() { this.enabled = true; }, reset() { this.time = 0; }
  };
}
function fakeGlb(species) {
  const actions = { idle: fakeAction(2), walk: fakeAction(0.8), attack: fakeAction(2.0), slam: fakeAction(3.0), hit: fakeAction(1), stagger: fakeAction(1.6), cast: fakeAction(3), death: fakeAction(2) };
  return { species, actions, cur: 'idle', lockT: 0, root: { traverse() {} } };
}
function drive(G, plan, st, dt = 1 / 60) {
  return driveBossGlbMotion(G, { st: st || ('boss:' + plan.state), bossMotion: plan, burst: null }, dt);
}

test('resolveBossAnim: 시그니처 dungeonGimmick 은 kind 별 전용 모션으로 가고 Idle/Cast 로 뭉개지지 않는다', () => {
  const expect = { cone_sweep: 'sweepWind', zone_slam: 'slamWind', radial_volley: 'cast', parry_duel: 'duelWind', spirit_break: 'cast', vortex_pull: 'cast' };
  let n = 0;
  for (const [id, spec] of Object.entries(BOSS_SIGNATURE_SPECS)) {
    const z = { state: 'dungeonGimmick', stateT: 0.4, dg: { id, isSig: true, dur: spec.dur } };
    const p = resolveBossAnim(z, false);
    n++;
    assert.notEqual(p.state, 'idle', id);
    assert.notEqual(p.state, 'dungeonGimmick', id);
    if (expect[spec.kind]) assert.equal(p.state, expect[spec.kind], id + ' ' + spec.kind);
    if (spec.kind === 'cone_sweep') assert.equal(p.clip, 'attack', id);
    if (spec.kind === 'zone_slam') assert.equal(p.clip, 'slam', id);
  }
  assert.equal(n, 72);
  const gate = resolveBossAnim({ state: 'dungeonGimmick', stateT: 0.3, dg: { isSig: true, id: 'gate_bar_cleave', dur: 2.4 } }, false);
  assert.equal(gate.state, 'sweepWind');
});

test('resolveBossAnim: 비경 기믹 8종도 Idle 상태로 떨어지지 않는다', () => {
  for (const id of ['goldVaultRain', 'furnaceOverheat', 'baguaMirror', 'thunderChainDash', 'vermilionWheel', 'frostPrismCage', 'centipedeVenomRing', 'shadowInkAmbush']) {
    const p = resolveBossAnim({ state: 'dungeonGimmick', stateT: 0.5, dg: { id, dur: 3.0 } }, false);
    assert.ok(!['idle', 'dungeonGimmick', 'walk'].includes(p.state), id + ' -> ' + p.state);
    assert.ok(p.mode && p.mode !== 'base', id);
  }
});

test('단일 결정: 같은 프레임에 여러 번 해석해도 결과가 같다 (덮어쓰기 회귀 방지)', () => {
  const z = { state: 'dungeonGimmick', stateT: 0.7, dg: { isSig: true, id: 'gate_bar_cleave', dur: 2.4 }, obj: { userData: { m3d: {} } } };
  const a = attachBossMotion(z, false);
  const b = attachBossMotion(z, false);
  assert.equal(a, b);
  assert.equal(a, 'boss:sweepWind');
  assert.equal(z.obj.userData.m3d.bossMotion.state, 'sweepWind');
});

test('횡참 준비는 Cast 가 아니라 Attack 준비, 내려찍기 준비는 Slam, 시전 계열만 Cast', () => {
  const sw = resolveBossAnim({ state: 'sweepTele', stateT: 0.2, sweep: { tele: TELE, soul: true } }, false);
  assert.equal(sw.state, 'sweepWind'); assert.equal(sw.clip, 'attack');
  const sl = resolveBossAnim({ state: 'slamTele', stateT: 0.2, slam: { tele: TELE, soul: true } }, false);
  assert.equal(sl.clip, 'slam');
  for (const st of ['chant', 'kiai', 'volleyTele', 'soulOrbs']) assert.equal(resolveBossAnim({ state: st, stateT: 0.1 }, false).clip, 'cast', st);
  const rev = resolveBossAnim({ state: 'sweepTele', stateT: 0.2, sweep: { tele: TELE }, soulCombo: 'hunterCombo3', soulBeat: 1 }, false);
  assert.equal(rev.rev, true); assert.equal(rev.clip, 'slam');
});

test('평타 준비: boss:melee 이고 타격 전(_strikeFxT<=0)이면 meleeWind 준비 동작', () => {
  const p = resolveBossAnim({ state: 'melee', stateT: 0.05, _strikeFxT: 0, melee: { tell: 0.42, dur: 0.86 } }, false);
  assert.equal(p.state, 'meleeWind');
  assert.equal(p.clip, 'attack');
  assert.equal(p.mode, 'wind');
});

test('이전 평타 잔상(_strikeFxT)이 새 텔레그래프 준비를 덮지 않는다', () => {
  const p = resolveBossAnim({ state: 'slamTele', stateT: 0.1, slam: { tele: TELE }, _strikeFxT: 0.2, _strikeAnim: 'strike' }, false);
  assert.equal(p.state, 'slamWind');
});

test('comboGap · recover 는 전용 모드로 분류된다', () => {
  assert.equal(resolveBossAnim({ state: 'comboGap', stateT: 0.02, gapDur: 0.28, soulCombo: 'hunterCombo2', soulBeat: 1 }, false).mode, 'gap');
  assert.equal(resolveBossAnim({ state: 'recover', stateT: 0.2, recoverDur: 1.25 }, false).mode, 'recover');
});

test('curveOf: 준비 0.35 → 홀드 0.40 → 타격 0.14 경계', () => {
  assert.equal(curveOf(0.1, TELE, SOUL_A.hold).phase, 'prep');
  assert.equal(curveOf(0.5, TELE, SOUL_A.hold).phase, 'hold');
  assert.equal(curveOf(0.8, TELE, SOUL_A.hold).phase, 'strike');
});

test('BOSS_CLIP_MARKS: 보스 24종 × Attack/Slam 준비 정점 < 타격 프레임', () => {
  const keys = Object.keys(BOSS_CLIP_MARKS);
  assert.equal(keys.length, 24);
  for (const k of keys) for (const c of ['attack', 'slam']) {
    const m = BOSS_CLIP_MARKS[k][c];
    assert.ok(m.windEnd > 0 && m.windEnd < m.hit && m.hit < 1, k + ' ' + c);
  }
  assert.equal(bossClipMarks('boss', 'attack'), BOSS_CLIP_MARKS.dokkaebi_boss.attack);
});

test('구간 재생: 홀드는 준비 정점에 머물고, strike 종료 시 클립이 타격 프레임에 도달한다 (24종 × Attack/Slam, 오차 ±0.05초)', () => {
  let worst = 0;
  for (const sp of Object.keys(BOSS_CLIP_MARKS)) {
    for (const [clip, state] of [['attack', 'sweepTele'], ['slam', 'slamTele']]) {
      const mk = bossClipMarks(sp, clip);
      const G = fakeGlb(sp);
      const dur = G.actions[clip].getClip().duration;
      const z = state === 'sweepTele' ? { state, sweep: { tele: TELE, soul: true } } : { state, slam: { tele: TELE, soul: true } };
      // hold 중간
      z.stateT = SOUL_A.prep + SOUL_A.hold * 0.5;
      let plan = resolveBossAnim(z, false);
      assert.equal(plan.phase, 'hold');
      assert.equal(drive(G, plan), true);
      const holdNorm = G.actions[clip].time / dur;
      assert.ok(Math.abs(holdNorm - mk.windEnd) < 0.02, sp + ' hold ' + holdNorm);
      assert.equal(G.cur, clip);
      // strike 끝 = 판정 시각
      z.stateT = TELE - 1e-6;
      plan = resolveBossAnim(z, false);
      assert.equal(plan.phase, 'strike');
      drive(G, plan);
      const hitNorm = G.actions[clip].time / dur;
      const errSec = Math.abs(hitNorm - mk.hit) * dur;
      worst = Math.max(worst, errSec);
      assert.ok(errSec <= 0.05, sp + ' ' + clip + ' err ' + errSec);
      assert.equal(bossMotionSample(G).clip, clip);
    }
  }
  assert.ok(worst <= 0.05);
});

test('구간 재생: 평타 준비·시그니처 준비·comboGap·recover 중 Idle 클립으로 가지 않는다', () => {
  const G = fakeGlb('dokkaebi_boss');
  const seq = [
    { state: 'melee', stateT: 0.05, melee: { tell: 0.42, dur: 0.86 } },
    { state: 'dungeonGimmick', stateT: 1.2, dg: { isSig: true, id: 'gate_stone_slam', dur: 2.5 } },
    { state: 'comboGap', stateT: 0.05, soulCombo: 'hunterCombo2', soulBeat: 1 },
    { state: 'recover', stateT: 0.3, recoverDur: 1.25 }
  ];
  for (const z of seq) {
    const plan = resolveBossAnim(z, false);
    assert.equal(drive(G, plan), true, z.state);
    assert.notEqual(G.cur, 'idle', z.state);
  }
  assert.equal(G.cur, 'stagger');
});

test('comboGap 은 직전 타격 끝 자세를 유지한다 (클립이 0 으로 되감기지 않음)', () => {
  const G = fakeGlb('gumiho_boss');
  const z = { state: 'sweepTele', stateT: TELE - 1e-6, sweep: { tele: TELE, soul: true }, soulCombo: 'hunterCombo2', soulBeat: 0 };
  drive(G, resolveBossAnim(z, false));
  const endT = G.actions.attack.time;
  G.actions.attack.time = 0; // strike 버스트가 되감은 상황 재현
  drive(G, resolveBossAnim({ state: 'comboGap', stateT: 0.02, soulCombo: 'hunterCombo2', soulBeat: 1 }, false));
  assert.equal(G.cur, 'attack');
  assert.ok(Math.abs(G.actions.attack.time - endT) < 1e-9);
});
