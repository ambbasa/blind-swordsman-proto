/* v2/js/modules/bossAnswerRules.js
 * v645 Phase 2: 금(패링) · 적(회피/일섬) · 옥(기믹) 대응 규칙 단일 판정기
 *  - 금빛 answer 'parry'  : 타격 직전 0.30초(+늦은 허용 0.04초)만 탭 패링 성공
 *  - 붉은색 answer 'evade': 패링 불가(가드 브레이크), 저스트 회피(0.22초)·일섬 이탈
 *  - 옥빛 answer 'gimmick': 탭 파훼 불가, 소품 파괴·위치 이동으로만 해결
 */
import { BOSS_SIGNATURE_SPECS } from './bossSignatureData.js?v=v645';

export const ANSWER_RULES = Object.freeze({
  goldParryWin: 0.30,
  lateGrace: 0.04,
  earlyParryCd: 0.45,
  spamLockCount: 2,
  justDodgeWin: 0.22,
  ringHex: Object.freeze({ parry: 0xffe076, evade: 0xff3b30, gimmick: 0x52e8c8 }),
  openHint: Object.freeze({ parry: '지금 탭 패링!', evade: '가드 불가 — 스와이프로 회피!', gimmick: '소품을 베어 파쇄!' }),
  openMode: Object.freeze({ parry: 'parry', evade: 'dodge', gimmick: 'gimmick' }),
  shape: Object.freeze({ parry: 'circle', evade: 'triangle', gimmick: 'diamond' })
});

/* 금색이지만 탭 패링이 아닌 예외 — 색은 유지하고 answer 만 명시 (기획서 3-1) */
export const ANSWER_OVERRIDES = Object.freeze({
  frost_censer_gimmick: 'gimmick',
  ferry_maelstrom_toll: 'gimmick',
  obsidian_chain_bulwark: 'gimmick',
  oblivion_lantern_wave: 'gimmick',
  goldVaultRain: 'gimmick'
});

export const DUNGEON_GIMMICK_CUES = Object.freeze({
  goldVaultRain: 'gold',
  furnaceOverheat: 'gold',
  baguaMirror: 'jade',
  thunderChainDash: 'red',
  vermilionWheel: 'red',
  frostPrismCage: 'jade',
  centipedeVenomRing: 'jade',
  shadowInkAmbush: 'red'
});

export function answerForCue(cue) {
  if (cue === 'gold') return 'parry';
  if (cue === 'jade') return 'gimmick';
  return 'evade';
}

export function cueOfSkill(id) {
  const spec = BOSS_SIGNATURE_SPECS[id];
  if (spec) return spec.cue;
  return DUNGEON_GIMMICK_CUES[id] || null;
}

export function answerOfSkill(id) {
  const spec = BOSS_SIGNATURE_SPECS[id];
  if (spec && spec.answer) return spec.answer;
  if (ANSWER_OVERRIDES[id]) return ANSWER_OVERRIDES[id];
  const cue = cueOfSkill(id);
  return cue ? answerForCue(cue) : null;
}

export function answerOfBoss(z) {
  if (!z || !z.dg) return null;
  return z.dg.answer || answerOfSkill(z.dg.id);
}

export function ringHexForAnswer(answer) {
  return ANSWER_RULES.ringHex[answer] || ANSWER_RULES.ringHex.parry;
}

function judge(rt, text) { if (rt && rt.showJudge) rt.showJudge(text); }
function whiff(rt) { if (rt && rt.audio && rt.audio.whiff) rt.audio.whiff(); }

/** 금빛 패링 성공 구간 [strike - 0.30, strike + 0.04]. strike = 반격 창이 닫히는 시각(dur). */
export function goldParryWindow(g) {
  const strike = g.dur || 0;
  return { start: Math.max(g.sweetAt || 0, strike - ANSWER_RULES.goldParryWin), end: strike + ANSWER_RULES.lateGrace, strike };
}

function inBossCombo(z) {
  return !!(z && (z.soulCombo || z.soulNext || (z.soulBeat || 0) > 0));
}

/**
 * 시그니처/비경 기믹 상태에서의 탭 판정.
 * @returns {{handled:boolean, broken:boolean, result:string}|null} null 이면 시그니처 상태가 아님(기존 경로).
 */
export function resolveSignatureTap(rt, z, breakFn) {
  if (!z || !z.alive || z.state !== 'dungeonGimmick' || !z.dg || z.dg.done) return null;
  const g = z.dg;
  const S = rt.S || {};
  const answer = answerOfBoss(z);
  const t = z.stateT || 0;
  g.answer = answer;

  if (answer === 'evade') {
    S.parryCd = ANSWER_RULES.earlyParryCd;
    g.guardBreaks = (g.guardBreaks || 0) + 1;
    judge(rt, '가드 불가 — 회피!');
    whiff(rt);
    if (rt.telemetry && rt.telemetry.event) rt.telemetry.event('parry', { target: 'sig:' + g.id, result: 'guardBreak' });
    return { handled: true, broken: false, result: 'guardBreak', answer };
  }
  if (answer === 'gimmick') {
    judge(rt, g.needKills > 0 || g.needBreaks > 0 ? '탭 불가 — 소품을 베어 파쇄!' : '탭 불가 — 안전 위치로 이동!');
    whiff(rt);
    return { handled: true, broken: false, result: 'gimmickOnly', answer };
  }

  /* 금빛 패링 */
  if ((S.parryCd || 0) > 0.01) {
    judge(rt, '패링 재정비');
    return { handled: true, broken: false, result: 'cooling', answer };
  }
  const w = goldParryWindow(g);
  if (g.parryLocked) {
    judge(rt, '연타 — 이번 패링 불가');
    return { handled: true, broken: false, result: 'locked', answer };
  }
  if (t < w.start) {
    g.earlyTaps = (g.earlyTaps || 0) + 1;
    if (!inBossCombo(z)) S.parryCd = ANSWER_RULES.earlyParryCd;
    const locked = g.earlyTaps >= ANSWER_RULES.spamLockCount;
    if (locked) g.parryLocked = true;
    judge(rt, locked ? '연타 — 이번 패링 불가' : '너무 이르다 — 금빛 직전에!');
    whiff(rt);
    if (rt.telemetry && rt.telemetry.event) rt.telemetry.event('parry', { target: 'sig:' + g.id, errMs: Math.round((t - w.start) * 1000), result: locked ? 'spamLock' : 'early' });
    return { handled: true, broken: false, result: locked ? 'spamLock' : 'early', answer, earlyTaps: g.earlyTaps };
  }
  if (t > w.end) {
    return { handled: true, broken: false, result: 'late', answer };
  }
  const just = (w.strike - t) <= 0.28 && (w.strike - t) >= -ANSWER_RULES.lateGrace;
  const ok = breakFn ? breakFn(just ? '저스트 패링 파훼!' : '탭 패링 파훼!') : false;
  if (ok) {
    S.parryOkN = (S.parryOkN || 0) + 1;
    if (just) S.justParryN = (S.justParryN || 0) + 1;
    S.parryFlash = just ? 0.32 : 0.25;
  }
  return { handled: true, broken: !!ok, result: ok ? (just ? 'justParry' : 'parry') : 'miss', answer };
}

/** 시그니처 상태에서의 일섬: 반격 창 안이라도 자동 파훼하지 않는다. 소품 대체 파쇄(needBreaks)만 유지. */
export function resolveSignatureDash(rt, z, breakFn) {
  if (!z || !z.alive || z.state !== 'dungeonGimmick' || !z.dg) return null;
  const g = z.dg;
  if (g.needBreaks > 0 && !g.done) {
    g.breaks = (g.breaks || 0) + 1;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.2, colorHex: ringHexForAnswer('gimmick'), dur: 0.35 });
    if (g.breaks >= g.needBreaks) {
      if (breakFn) breakFn('일섬 파쇄!');
      return { handled: true, broken: true, result: 'propBreak' };
    }
    judge(rt, '기믹 파쇄 ' + g.breaks + '/' + g.needBreaks);
    return { handled: true, broken: false, result: 'propHit' };
  }
  return { handled: false, broken: false, result: 'none' };
}

/* ---- 적색 시그니처 타격 시각 (저스트 회피 기준) ---- */
const SHAPE_HITS = Object.freeze({
  cross_slash: [0.45, 0.78],
  bell_rings: [0.30, 0.55, 0.80],
  cross_volley: [0.5],
  backstep_fan: [0.48, 0.74],
  ember_fan: [0.52],
  cleave_sweep: [0.62],
  blizzard_fan: [0.42, 0.74],
  line_slam: [0.72],
  freeze_lane: [0.7],
  root_track: [0.56],
  spore_zone: [0.42],
  thrust_line: [0.42, 0.60, 0.78],
  side_wave: [0.92],
  soul_chase: [0.60],
  crescent_double: [0.45, 0.76],
  stone_pillar_slam: [0.42, 0.78],
  thorn_ring: [0.44, 0.78],
  hammer_sweep: [0.56],
  spear_arc: [0.52],
  seal_pulses: [0.30, 0.56, 0.82],
  iaido_line: [0.30, 0.52, 0.74]
});

export function signatureHitTimes(z) {
  const g = z && z.dg;
  if (!g) return [];
  const spec = BOSS_SIGNATURE_SPECS[g.id];
  const dur = g.dur || (spec && spec.dur) || 2.4;
  if (!spec) {
    /* 비경 기믹 */
    if (g.id === 'thunderChainDash') return [0.65, 1.25, 1.85].map(function (x) { return x * (dur / 3.1); }).concat([dur]);
    if (g.id === 'shadowInkAmbush') return [g.sweetAt || dur * 0.5, dur];
    return [dur];
  }
  if (spec.shape && SHAPE_HITS[spec.shape]) return SHAPE_HITS[spec.shape].map(function (f) { return f * dur; });
  if (spec.kind === 'dash_combo') {
    const total = spec.dashes || 2;
    const interval = (g.sweetAt > 0 ? g.sweetAt : dur * 0.85) / (total + 0.4);
    const out = [];
    for (let i = 1; i <= total; i++) out.push(interval * (i + 0.7) + 0.12);
    return out;
  }
  if (spec.kind === 'zone_slam') {
    const pulses = spec.pulses || 2;
    const stepT = dur / (pulses + 0.5);
    const out = [];
    for (let i = 1; i <= pulses; i++) out.push(stepT * (i - 0.2));
    return out;
  }
  if (spec.kind === 'radial_volley') return [dur * 0.52 + 0.35];
  if (spec.kind === 'ambush_strike') return [dur];
  if (spec.kind === 'cone_sweep') return [dur];
  return [g.sweetAt > 0 ? g.sweetAt : dur];
}

/** 적색 시그니처에서 다음 타격까지 남은 시간. 해당 없으면 null. */
export function signatureJustDodgeRem(z) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg || z.dg.done) return null;
  if (answerOfBoss(z) !== 'evade') return null;
  const t = z.stateT || 0;
  let best = null;
  for (const h of signatureHitTimes(z)) {
    const rem = h - t;
    if (rem < -ANSWER_RULES.lateGrace) continue;
    if (best == null || rem < best) best = rem;
  }
  if (best == null && t <= (z.dg.dur || 0) + ANSWER_RULES.lateGrace) best = (z.dg.dur || 0) - t;
  return best;
}
