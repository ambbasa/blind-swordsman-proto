// v646 Phase 3: 윤회 17+ · 일일 비경 소울 리듬 및 2~3타 콤보 확장 (실행 기반)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../v2/vendor/three.module.min.js';
import { CFG } from '../../v2/js/modules/gameConfig.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { stageOf } from '../../v2/js/modules/stages.js';
import {
  SOUL_A, isSoulRhythm, isHunterPilot, soulChapterOf, soulCurvePhase, startHunterCombo
} from '../../v2/js/modules/bossSoulslikeA.js';
import {
  startDungeonGimmick, stepDungeonGimmick, DUNGEON_GIMMICK_IDS, DUNGEON_BOSS_PATTERNS
} from '../../v2/js/modules/dungeonBossGimmicks.js';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';
import { answerOfSkill, answerOfBoss } from '../../v2/js/modules/bossAnswerRules.js';

globalThis.document = globalThis.document || {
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

function harness(S) {
  const base = {
    THREE, S, CFG,
    gapInfo: () => ({ open: false }),
    actOf: (id) => Math.min(4, Math.floor((((id | 0) - 1) % 16) / 4) + 1),
    audio: new Proxy({}, { get: () => noop }),
    bossTiming: () => ({ walkT: 1.0, teleT: 0.9, chargeSp: 11, chargeT: 0.6, stunT: 1.2 }),
    dist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
    clipBound: (p) => p,
    placeGroup: noop,
    three: { scene: new THREE.Scene(), vfx3d: new Proxy({}, { get: () => noop }) },
    $: () => null, relicOn: () => false, save: { a11y: {} }, modeDmg: (d) => d,
    art: { kickChar: noop }, renderHud: noop, endRun: noop, spawnFloater: noop,
    showJudge: noop, showBanner: noop, syncHud: noop, flashDamage: noop, onHeroHit: noop, endGame: noop,
    teleMul: () => 1, markSeen: () => false, addSlow: noop, telemetry: { event: noop }, hideGuide: noop,
    PAT_CUE: {}, livingMarks: () => [], bossFx: new Proxy({}, { get: () => noop }), getActSkillNames: () => ({})
  };
  const rt = new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'resolvePropCollision' || k === 'clampPointToArena') return (x, z) => ({ x, z });
      if (typeof k !== 'string') return undefined;
      return () => undefined;
    }
  });
  const be = createBossEngine(rt);
  const z = { isBoss: true, alive: true, x: 0, z: 0, r: 1.2, hp: 5000, maxHp: 5000, poise: 6, poiseMax: 6, state: 'walk', stateT: 0, phase: 1 };
  S.boss = z;
  return { rt, be, z, S };
}

function storyS(n, extra) {
  return Object.assign({ playing: true, hp: 9999, maxHp: 9999, hero: { x: 3, z: 0 }, zombies: [], hazards: [], shots: [], spirits: [], stageNo: n, stage: stageOf(n), bossTips: {} }, extra || {});
}
function dungeonS(key) {
  return storyS(5, { dailyDungeon: key === 'trial_flash' ? 'trial' : key, dungeonBossKey: key });
}
function mkBoss() {
  return { isBoss: true, alive: true, x: 0, z: 0, r: 1.2, hp: 5000, maxHp: 5000, state: 'walk', stateT: 0, phase: 1, teleMul: 1 };
}

const helpers = {
  bossCue: (zz, c) => { zz.cue = { c, t: 0 }; },
  spawnZoneSpirit: () => null, clearZoneSpirits: () => {}, spawnShot: () => {}, bossPoise: () => {},
  applyVulnStack: () => {}, heroHurt: () => {}, heroHurtForce: () => {}
};

/** 실제 엔진 stepBoss 로 진행하며 상태 전이·모션·소울 곡선을 기록 */
function run(h, frames, until) {
  const seq = [];
  const idle = [];
  const phases = new Set();
  for (let i = 0; i < frames; i++) {
    h.be.stepBoss(h.z, DT);
    const z = h.z;
    const key = z.state + ':' + (z.soulBeat | 0) + (z.dg ? ':' + z.dg.id : '');
    if (!seq.length || seq[seq.length - 1].key !== key) {
      seq.push({ key, state: z.state, beat: z.soulBeat | 0, combo: z.soulCombo || null, soul: !!(z.sweep && z.sweep.soul) || !!(z.slam && z.slam.soul) || !!(z.dg && z.dg.soul), recoverDur: z.recoverDur || 0, t: +(i * DT).toFixed(3) });
    }
    const plan = resolveBossAnim(z, false);
    const active = z.state !== 'walk' && z.state !== 'melee' && z.state !== 'stun';
    if (active && (plan.clip == null || plan.mode === 'base')) idle.push({ state: z.state, plan });
    const m3d = z.obj && z.obj.userData && z.obj.userData.m3d;
    if (m3d && m3d.soul) phases.add(m3d.soul.phase);
    if (until && until(z, seq)) break;
  }
  return { seq, idle, phases, states: seq.map((s) => s.state) };
}

function attachM3d(z) {
  z.obj = new THREE.Group();
  z.obj.userData.m3d = {};
}

test('v646 범위: 1~48장 소울 리듬 활성, 연격 파일럿은 정규화 장 4·8·12·16, 비경도 리듬 활성', () => {
  for (let n = 1; n <= 48; n++) {
    const S = storyS(n);
    assert.equal(isSoulRhythm(S), true, 'rhythm ' + n);
    const ch = ((n - 1) % 16) + 1;
    assert.equal(soulChapterOf(S), ch, 'chapter ' + n);
    assert.equal(isHunterPilot(S), [4, 8, 12, 16].includes(ch), 'pilot ' + n);
  }
  for (const key of Object.keys(DUNGEON_BOSS_PATTERNS)) assert.equal(isSoulRhythm(dungeonS(key)), true, key);
  assert.equal(isHunterPilot(dungeonS('vault')), false);
  // 1~16장 기존 판정 유지
  for (let n = 1; n <= 16; n++) assert.equal(isHunterPilot(storyS(n)), [4, 8, 12, 16].includes(n));
});

test('v646 윤회 막보스: hunterCombo2/3 가 돌진이 아닌 연격으로 시작·진행', () => {
  const finales = [20, 24, 28, 32, 36, 40, 44, 48];
  let chargeFallback = 0;
  for (const n of finales) {
    for (const id of ['hunterCombo2', 'hunterCombo3']) {
      const h = harness(storyS(n));
      attachM3d(h.z);
      h.z.phase = id === 'hunterCombo3' ? 2 : 1;
      h.be.startBossPattern(h.z, id);
      if (h.z.state !== 'sweepTele' || h.z.soulCombo !== id) chargeFallback++;
      assert.equal(h.z.state, 'sweepTele', n + ' ' + id + ' start ' + h.z.state);
      assert.equal(h.z.sweep.soul, true, n + ' soul windup');
      const r = run(h, 60 * 12, (z, seq) => seq.some((s) => s.state === 'recover') && z.state === 'walk');
      const beats = r.seq.filter((s) => s.state === 'sweepTele' || s.state === 'slamTele').map((s) => s.state + s.beat);
      const gaps = r.seq.filter((s) => s.state === 'comboGap').length;
      if (id === 'hunterCombo2') {
        assert.deepEqual(beats.slice(0, 2), ['sweepTele0', 'slamTele1'], n + ' ' + beats);
        assert.equal(gaps, 1);
      } else {
        assert.deepEqual(beats.slice(0, 3), ['sweepTele0', 'sweepTele1', 'slamTele2'], n + ' ' + beats);
        assert.equal(gaps, 2);
      }
      const rec = r.seq.find((s) => s.state === 'recover');
      assert.ok(rec, n + ' recover');
      assert.equal(rec.recoverDur, id === 'hunterCombo2' ? SOUL_A.recover2 : SOUL_A.recover3);
      assert.equal(r.idle.length, 0, n + ' idle plans ' + JSON.stringify(r.idle.slice(0, 2)));
    }
  }
  assert.equal(chargeFallback, 0);
});

test('v646 윤회 연격: 기준 4장과 윤회 20장의 콤보 상태 전이 동일, 예고 배율에도 준비·멈춤·타격 비율 유지', () => {
  const trace = (n) => {
    const h = harness(storyS(n));
    h.be.startBossPattern(h.z, 'hunterCombo3');
    h.z.phase = 2;
    return run(h, 60 * 12, (z, seq) => seq.some((s) => s.state === 'recover')).states.filter((s) => s !== 'walk');
  };
  assert.deepEqual(trace(20), trace(4));
  assert.deepEqual(trace(36), trace(4));
  for (const mul of [1, 0.92, 0.7]) {
    const tele = (SOUL_A.prep + SOUL_A.hold + SOUL_A.strike) * mul;
    const at = (u) => soulCurvePhase(tele * u, tele, SOUL_A.hold);
    const total = SOUL_A.prep + SOUL_A.hold + SOUL_A.strike;
    assert.equal(at((SOUL_A.prep / total) * 0.5), 'prep');
    assert.equal(at((SOUL_A.prep + SOUL_A.hold * 0.5) / total), 'hold');
    assert.equal(at((SOUL_A.prep + SOUL_A.hold + SOUL_A.strike * 0.5) / total), 'strike');
  }
  const h = harness(storyS(20));
  h.be.startBossPattern(h.z, 'hunterCombo2');
  const base = (SOUL_A.prep + SOUL_A.hold + SOUL_A.strike) * (h.z.teleMul || 1);
  assert.ok(Math.abs(h.z.sweep.tele - base) < 1e-9, 'tele ' + h.z.sweep.tele + ' vs ' + base);
});

test('v646 윤회 중간보스: 소울 리듬 활성, 평타 패턴 뒤 recover 진입', () => {
  for (const n of [17, 18, 19, 21, 33, 47]) {
    const h = harness(storyS(n));
    h.be.startBossPattern(h.z, 'sweep');
    assert.equal(h.z.sweep.soul, true, 'sweep soul ' + n);
    const r = run(h, 60 * 8, (z, seq) => seq.some((s) => s.state === 'recover'));
    assert.ok(r.states.includes('recover'), 'recover ' + n + ' ' + r.states);
    assert.equal(r.idle.length, 0);
  }
});

const DG_HELPERS_RT = (S) => ({ S, clipBound: (p) => p });

test('v646 비경 8종: 시그니처·전용 기믹 소울 곡선 활성, 종료 후 recover 1.25초, 모션 Idle 0건', () => {
  let checked = 0;
  for (const [key, cfg] of Object.entries(DUNGEON_BOSS_PATTERNS)) {
    const ids = Array.from(new Set(cfg.p1.concat(cfg.p2, cfg.p3)));
    for (const id of ids) {
      const S = dungeonS(key);
      const rt = DG_HELPERS_RT(S);
      const z = mkBoss();
      attachM3d(z);
      assert.equal(startDungeonGimmick(rt, z, id, helpers), true, id);
      assert.equal(z.state, 'dungeonGimmick', id);
      assert.equal(z.dg.soul, true, 'soul curve ' + key + ' ' + id);
      let idle = 0;
      let guard = 0;
      while (z.state === 'dungeonGimmick' && guard++ < 60 * 10) {
        z.stateT += DT;
        stepDungeonGimmick(rt, z, DT, helpers);
        const plan = resolveBossAnim(z, false);
        if (z.state === 'dungeonGimmick' && (plan.clip == null || plan.mode === 'base')) idle++;
      }
      assert.equal(z.state, 'recover', key + ' ' + id + ' end ' + z.state);
      assert.equal(z.recoverDur, SOUL_A.recover2, id);
      assert.equal(resolveBossAnim(z, false).state, 'recover');
      assert.equal(idle, 0, 'idle ' + id);
      checked++;
    }
  }
  assert.ok(checked >= 32, 'checked ' + checked);
});

test('v646 비경 2~3타 연계(돌진·내려찍기 다단)와 전용 기믹 전이 충돌 없음', () => {
  const multi = [];
  for (const [key, cfg] of Object.entries(DUNGEON_BOSS_PATTERNS)) {
    for (const id of cfg.p1) {
      const spec = BOSS_SIGNATURE_SPECS[id];
      if (spec && ((spec.dashes || 0) >= 2 || (spec.pulses || 0) >= 2)) multi.push([key, id, spec.dashes || spec.pulses]);
    }
  }
  assert.ok(multi.some((m) => m[2] === 2) && multi.some((m) => m[2] === 3), 'has 2-hit and 3-hit ' + JSON.stringify(multi));
  for (const [key, id, hits] of multi) {
    const h = harness(dungeonS(key));
    attachM3d(h.z);
    h.be.startBossPattern(h.z, id);
    assert.equal(h.z.state, 'dungeonGimmick', id);
    assert.equal(h.z.soulCombo, null, 'signature multi-hit is not a hunter combo');
    const r = run(h, 60 * 8, (z, seq) => seq.some((s) => s.state === 'recover') && z.state !== 'recover');
    assert.ok(r.states.includes('recover'), id + ' ' + r.states);
    assert.equal(r.idle.length, 0, id);
    // 곧바로 전용 기믹으로 이어져도 recover 가 끊기지 않고 기믹이 정상 시작
    const gim = DUNGEON_GIMMICK_IDS.find((g) => DUNGEON_BOSS_PATTERNS[key].p1.concat(DUNGEON_BOSS_PATTERNS[key].p2).includes(g));
    h.z.state = 'recover'; h.z.stateT = 0.1;
    h.be.startBossPattern(h.z, gim);
    assert.equal(h.z.state, 'dungeonGimmick', gim);
    assert.equal(h.z.dg.id, gim);
    assert.equal(h.z.dg.soul, true);
    assert.equal(h.z.soulCombo || null, null);
    const plan = resolveBossAnim(h.z, false);
    assert.ok(plan.clip && plan.mode !== 'base', gim + ' motion');
    const r2 = run(h, 60 * 10, (z, seq) => seq.filter((s) => s.state === 'recover').length >= 1 && z.state === 'walk');
    assert.ok(r2.states.includes('recover'), gim + ' recover ' + r2.states);
    assert.equal(r2.idle.length, 0, gim);
    assert.ok(hits >= 2);
  }
});

test('v646 대응 규칙 정합: 윤회 연격은 붉은색 회피, 비경 스킬 대응 유형은 기존 규칙 유지', () => {
  const h = harness(storyS(20));
  h.be.startBossPattern(h.z, 'hunterCombo2');
  assert.equal(h.z.cue && h.z.cue.c, 'red', 'combo cue ' + JSON.stringify(h.z.cue));
  assert.ok(h.z.soulCombo, 'combo active so per-beat parry cooldown exception applies');
  for (const id of DUNGEON_GIMMICK_IDS) {
    const a = answerOfSkill(id);
    assert.ok(['parry', 'evade', 'gimmick'].includes(a), id + ' ' + a);
  }
  assert.equal(answerOfSkill('goldVaultRain'), 'gimmick');
});
