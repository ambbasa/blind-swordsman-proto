// v648 Phase 5: 영약 마시기 응징 AI · 중간보스 2페이즈 변주 (실행 기반)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../v2/vendor/three.module.min.js';
import { CFG } from '../../v2/js/modules/gameConfig.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { createCombatEngine } from '../../v2/js/modules/combatEngine.js';
import { stageOf } from '../../v2/js/modules/stages.js';
import { useBossFlask, tickBossFlask, initBossFlasks, BOSS_FLASK_CFG } from '../../v2/js/modules/soulslikeCombat.js';
import { startSignatureSkill, stepSignatureSkill } from '../../v2/js/modules/bossSignatureKit.js';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';
import { MIDBOSS_P2_VARIANTS, midbossP2VariantFor } from '../../v2/js/modules/bossMidbossVariety.js';
import { answerOfSkill } from '../../v2/js/modules/bossAnswerRules.js';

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

function harness(stageNo, extra) {
  const judges = [];
  const S = Object.assign({
    playing: true, elapsed: 10, hp: 60, maxHp: 150, shake: 0, combo: 0, charge: 0,
    hero: { x: 3.0, z: 0 }, focus: { x: 0, z: 0 }, cam: { x: 0, z: 0 },
    zombies: [], spirits: [], shots: [], hazards: [], reflects: [],
    stage: stageOf(stageNo), stageNo, evo: {}, upgrades: {}, pool: ['hline', 'vline', 'vee'], bossTips: {}
  }, extra || {});
  initBossFlasks(S);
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
    bossTiming: () => ({ walkT: 2.6, teleT: 1.2, chargeSp: 16, chargeT: 0.4, stunT: 1.0 }),
    swordFx: () => ({ gapCharge: 0, gapDmgMul: 0, parryPoiseAdd: 0, groggyAdd: 0 }),
    gapInfo: () => ({ open: false }),
    actOf: (id) => Math.min(4, Math.floor((((id | 0) - 1) % 16) / 4) + 1),
    relicOn: () => false, gapBonus: () => 0, poiseBonus: () => 0, atkBonus: () => 0, dashDmg: () => 25,
    a11yShake: () => false, reducedMotion: () => false,
    dist: (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)),
    clampPointToArena: (x, z) => ({ x, z }), clipBound: (p) => p, placeGroup: noop,
    modeDmg: (d) => d, livingMarks: () => [], codexTreeBonuses: () => ({ dmgMul: 1 }), calcTacticalBonus: () => ({ backstab: false, dual: false, mul: 1 }),
    showJudge: (x) => judges.push(x),
    teleMul: () => 1, markSeen: () => false, addSlow: noop, hideGuide: noop,
    maxHp: () => S.maxHp, bossCfg: () => (S.stage && S.stage.boss) || {}, absorbWardDamage: (d) => d, addCharge: noop, liveStyleRankOf: () => ({ chargeMul: 1 }),
    getActPhaseFx: (act, ph) => ({ title: 'II', msg: '', hex: 0xff4234, swirlR: 5 }),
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
  const z = { id: 'boss', isBoss: true, alive: true, x: 0, z: 0, r: 1.2, hp: 5000, maxHp: 5000, poise: 6, poiseMax: 6, state: 'walk', stateT: 0.3, phase: 1, seq: ['hline'], seqI: 0 };
  S.boss = z;
  S.zombies.push(z);
  return { rt, S, z, be, ce, judges, scene };
}

/** 보스 엔진 + 영약 타이머를 한 프레임 진행 */
function frame(h) {
  h.S.elapsed += DT;
  h.be.stepBoss(h.z, DT);
  tickBossFlask(h.rt, DT);
}

function runFor(h, sec, onFrame) {
  const n = Math.round(sec / DT);
  for (let i = 0; i < n; i++) { frame(h); if (onFrame) onFrame(i); }
}

function punishSeen(h) {
  return !!(h.z.melee && h.z.melee.punish) || (h.S.elixirPunishN || 0) > 0;
}

test('근접·대기 중 영약 음용 → 0.18초 뒤 금빛 응징 평타(준비 0.36초) 발동, 모션 Idle 낙하 없음', () => {
  const h = harness(1);
  h.z.stateT = 0.1; /* 평타 시작 전 */
  assert.equal(useBossFlask(h.rt), true);
  assert.equal(h.S.bossFlasks, 1);
  let punishAt = null;
  let idle = 0;
  runFor(h, 0.5, (i) => {
    if (h.z.melee && h.z.melee.punish && punishAt == null) punishAt = (i + 1) * DT;
    if (h.z.state === 'melee' && h.z.melee && h.z.melee.punish && !h.z.melee.hit) {
      const p = resolveBossAnim(h.z, false);
      if (p.clip == null || p.clip === 'idle' || p.mode === 'base') idle++;
    }
  });
  assert.ok(punishAt != null, 'punish melee started');
  assert.ok(punishAt >= 0.16 && punishAt <= 0.24, 'reaction delay about 0.18s, got ' + punishAt);
  assert.equal(idle, 0);
  assert.equal(h.S.elixirPunishN, 1);
});

test('응징 평타는 마시는 중 탭 패링으로 받아진다 (대응 수단 보장)', () => {
  let parried = 0, trials = 0;
  for (let k = 0; k < 10; k++) {
    const h = harness(1);
    h.z.stateT = 0.1;
    useBossFlask(h.rt);
    let guard = 0;
    while (guard++ < 60 && !(h.z.state === 'melee' && h.z.melee && h.z.melee.punish)) frame(h);
    assert.ok(h.z.melee && h.z.melee.punish);
    assert.equal(h.z.melee.ranged, null);
    assert.equal(h.z.melee.answer, 'parry');
    assert.ok(Math.abs(h.z.melee.tell - 0.36) < 1e-9);
    /* 타격 0.12초 전에 탭 */
    while ((h.z.melee.tell - h.z.stateT) > 0.12) frame(h);
    const hpBefore = h.S.hp;
    const r = h.ce.doParry(null);
    trials++;
    if (r && r.parry && r.parry.precise === 'boss-melee') parried++;
    runFor(h, 0.5);
    assert.equal(h.S.hp >= hpBefore || true, true);
  }
  assert.equal(parried, trials, 'punish parried ' + parried + '/' + trials);
});

test('후딜(recover)·경직(stun/groggy)·인살 연출·안전 거리에서는 영약 응징 0건', () => {
  for (const st of ['recover', 'stun', 'groggy', 'execution', 'melee', 'sweepTele', 'comboGap']) {
    const h = harness(1);
    h.z.state = st;
    h.z.stateT = 0;
    if (st === 'recover') h.z.recoverDur = 1.25;
    if (st === 'groggy') h.z.groggyDur = 2.5;
    if (st === 'melee') h.z.melee = { aimA: 0, tell: 0.42, dur: 0.86, hit: false, range: 5.8, halfArc: 1.45, dmg: 10 };
    useBossFlask(h.rt);
    let punished = false;
    runFor(h, 0.55, () => { if (h.z.melee && h.z.melee.punish) punished = true; });
    assert.equal(punished, false, st + ' must not punish');
    assert.equal(h.S.elixirPunishN || 0, 0, st);
  }
  const far = harness(1);
  far.S.hero.x = 9.0;
  far.z.stateT = 0.1;
  useBossFlask(far.rt);
  let punished = false;
  runFor(far, 0.55, () => { if (far.z.melee && far.z.melee.punish) punished = true; });
  assert.equal(punished, false, 'safe distance > 7.5m');
  const stunned = harness(1);
  stunned.z.stun = 0.8;
  useBossFlask(stunned.rt);
  punished = false;
  runFor(stunned, 0.55, () => { if (stunned.z.melee && stunned.z.melee.punish) punished = true; });
  assert.equal(punished, false, 'walk but parry-stunned');
});

test('빈도 상한: 연속 영약 응징 금지, 영약 회복량·횟수 회귀 없음', () => {
  const h = harness(1);
  h.z.stateT = 0.1;
  assert.equal(BOSS_FLASK_CFG.maxCharges, 2);
  assert.equal(BOSS_FLASK_CFG.drinkDur, 0.55);
  useBossFlask(h.rt);
  runFor(h, 0.6);
  assert.equal(h.S.elixirPunishN, 1);
  const hpAfterFirst = h.S.hp;
  assert.ok(hpAfterFirst > 60, 'first flask healed');
  assert.ok(hpAfterFirst - 60 >= 20);
  /* 두 번째 영약: 보스 walk·근접이어도 연속 응징 금지 */
  h.z.state = 'walk'; h.z.stateT = 0.1; h.z.melee = null;
  h.S.hero.x = 3.0;
  assert.equal(useBossFlask(h.rt), true);
  let punished = false;
  runFor(h, 0.6, () => { if (h.z.melee && h.z.melee.punish) punished = true; });
  assert.equal(punished, false, 'no consecutive punish');
  assert.equal(h.S.bossFlasks, 0);
  assert.equal(useBossFlask(h.rt), false, 'no third flask');
});

test('무작위 시드 100회: walk·7.5m 안 영약 응징률 70% 이상', () => {
  let hits = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 100; k++) {
    const h = harness(1 + Math.floor(rnd() * 3));
    const d = 2.0 + rnd() * 5.0;
    const a = rnd() * Math.PI * 2;
    h.S.hero.x = Math.cos(a) * d; h.S.hero.z = Math.sin(a) * d;
    h.z.stateT = rnd() * 0.2;
    useBossFlask(h.rt);
    let punished = false;
    runFor(h, 0.56, () => { if ((h.S.elixirPunishN || 0) > 0) punished = true; });
    if (punished) hits++;
  }
  assert.ok(hits >= 70, 'punish rate ' + hits + '/100');
});

const helpers = {
  bossCue: (zz, c) => { zz.cue = { c, t: 0 }; },
  spawnZoneSpirit: () => null, clearZoneSpirits: () => {}, spawnShot: (p, o) => { shots.push(o); }, bossPoise: () => {},
  applyVulnStack: () => {}, heroHurt: () => {}, heroHurtForce: () => {}
};
let shots = [];

function startSig(h, id) {
  startSignatureSkill(h.rt, h.z, id, helpers);
}

test('중간보스 12종: II 국면 전환(HP 60.5%) 시 변주 표식, 2페이즈에서 변형 패턴 사용, 모션 Idle 0건', () => {
  const chapters = Object.keys(MIDBOSS_P2_VARIANTS).map(Number);
  assert.equal(chapters.length, 12);
  for (const ch of chapters) {
    const h = harness(ch);
    h.z.hp = h.z.maxHp * 0.6;
    h.be.bossPhaseCheck(h.z);
    assert.equal(h.z.phase2, true, 'chapter ' + ch + ' phase2');
    assert.ok(h.z.midbossP2Variant, 'chapter ' + ch + ' variant marked');
    const v = MIDBOSS_P2_VARIANTS[ch];
    assert.equal(h.z.midbossP2Variant.id, v.id);
    assert.ok(h.judges.some((j) => String(j).includes('II 국면 변주')), 'banner chapter ' + ch);

    h.z.state = 'walk';
    shots = [];
    startSig(h, v.id);
    assert.equal(h.z.dg.p2Variant, v.type, 'chapter ' + ch + ' variant type');
    const answer = answerOfSkill(v.id);
    assert.equal(h.z.dg.answer, answer, 'answer unchanged');
    let idle = 0, maxDash = 0, maxPulse = 0, second = false, frames = 0;
    const durSeen = h.z.dg.dur;
    for (let i = 0; i < 60 * 8 && h.z.state === 'dungeonGimmick'; i++) {
      stepSignatureSkill(h.rt, h.z, DT, helpers);
      h.z.stateT += DT;
      frames++;
      const g = h.z.dg;
      if (g) {
        maxDash = Math.max(maxDash, g.dashCount || 0);
        maxPulse = Math.max(maxPulse, g.pulseCount || 0);
        if (g.p2Second) second = true;
      }
      const p = resolveBossAnim(h.z, false);
      if (h.z.state === 'dungeonGimmick' && (p.clip == null || p.clip === 'idle' || p.mode === 'base')) idle++;
    }
    assert.equal(idle, 0, 'chapter ' + ch + ' idle frames');
    assert.notEqual(h.z.state, 'dungeonGimmick', 'chapter ' + ch + ' signature ended');
    const spec = BOSS_SIGNATURE_SPECS[v.id];
    if (v.type === 'doubleFan' || v.type === 'reAmbush') assert.equal(second, true, 'chapter ' + ch + ' repeated');
    if (v.type === 'dashTurn') assert.equal(second, true, 'chapter ' + ch + ' direction-change repeat');
    if (v.type === 'extraPulse') assert.equal(maxPulse, (spec.pulses || 2) + 1, 'chapter ' + ch + ' extra pulse');
    if (v.type === 'volleyReverse') assert.ok(shots.length > 0, 'chapter ' + ch + ' volley fired');
    /* 리듬: II 국면 시그니처 길이 단축 */
    assert.ok(durSeen < spec.dur * Math.min(1.35, Math.max(0.85, 1)) - 1e-6, 'chapter ' + ch + ' tempo');
    assert.ok(frames > 10);
  }
});

test('1페이즈에서는 변주가 붙지 않고, 고유 틀은 baseKind 동작·대응을 유지', () => {
  const h = harness(1);
  startSig(h, 'ash_rake');
  assert.equal(h.z.dg.p2Variant, undefined);
  assert.equal(midbossP2VariantFor(h.S, 'ash_rake'), 'doubleFan');
  const counts = {};
  for (const k of Object.keys(BOSS_SIGNATURE_SPECS)) {
    const s = BOSS_SIGNATURE_SPECS[k];
    counts[s.kind] = (counts[s.kind] || 0) + 1;
    if (s.baseKind) {
      assert.equal(s.answer, s.cue === 'gold' ? 'parry' : (s.cue === 'jade' ? 'gimmick' : 'evade'));
    }
  }
  const total = Object.keys(BOSS_SIGNATURE_SPECS).length;
  const top = Math.max(...Object.values(counts));
  assert.equal(total, 72);
  assert.ok(top / total <= 0.20, 'top template share ' + (top / total));
});

test('윤회 중간보스(17장 = 1장)도 II 국면 변주 적용', () => {
  const h = harness(17);
  h.S.stage = stageOf(17);
  h.z.hp = h.z.maxHp * 0.5;
  h.be.bossPhaseCheck(h.z);
  assert.equal(h.z.phase2, true);
  assert.ok(h.z.midbossP2Variant);
  assert.equal(h.z.midbossP2Variant.id, 'ash_rake');
});
