/* v2/js/modules/bossMotionResolver.js — v644 Phase 1
 * 보스 3D 모션 단일 결정기(Single Source of Truth) + 기존 8클립 구간 재생 + 타격 프레임 동기화.
 *  - resolveBossAnim(z, moved): 보스 상태 → { state, mode, clip, phase, u, beat, rev }
 *  - attachBossMotion(z, moved): runLoop 가 프레임당 한 번 호출, 결과를 obj.userData.bossMotion 에 싣고 'boss:<state>' 반환
 *  - driveBossGlbMotion(G, H, dt): glbboss.tickBossGlb 가 mixer.update 전에 호출, 구간 재생 시간을 직접 기록
 *  - applyBossMotionBones(G): mixer.update 뒤 연격 반전 비트의 상체 보정
 */
import { SOUL_A } from './bossSoulslikeA.js?v=v713';
import { BOSS_SIGNATURE_SPECS } from './bossSignatureData.js?v=v713';
import { clamp01 } from './mathUtil.js?v=v713';
import { currentActionWeight, fadeOutOtherActions, fadeInAction } from './soulslikeMotionAuto.js?v=v713';
import { sampleDokkaebiTaeState } from './dokkaebiAttackTae.js?v=v713';

const ALIAS = { boss: 'dokkaebi_boss', boss_act2: 'gumiho_boss', boss_act3: 'jeoseung_boss', boss_act4: 'imugi_king_boss' };

/* 저장소 현재 GLB 24종 실측(240Hz 샘플링). windEnd = 준비 정점(공격: 타격 직전 마지막 속도 저점, 내려찍기: 타격 전 무기 손 최고점),
 * hit = 무기 손 속도 피크(궁수는 전신 속도). 값은 클립 길이 대비 비율. */
export const BOSS_CLIP_MARKS = Object.freeze({
  dokkaebi_boss: { attack: { windEnd: 0.370, hit: 0.535 }, slam: { windEnd: 0.380, hit: 0.570 }, attackbackhand: { windEnd: 0.370, hit: 0.540 }, attackuppercut: { windEnd: 0.380, hit: 0.550 }, attackthrust: { windEnd: 0.370, hit: 0.540 }, attackcombo2: { windEnd: 0.240, hit: 0.380 }, attackleapslam: { windEnd: 0.440, hit: 0.620 }, attackwhirlwind: { windEnd: 0.260, hit: 0.520 }, attackrampage3: { windEnd: 0.160, hit: 0.690 }, attackantlerrush: { windEnd: 0.280, hit: 0.710 } },
  gumiho_boss: { attack: { windEnd: 0.42, hit: 0.467 }, slam: { windEnd: 0.269, hit: 0.317 } },
  jeoseung_boss: { attack: { windEnd: 0.150, hit: 0.220 }, slam: { windEnd: 0.140, hit: 0.220 } },
  imugi_king_boss: { attack: { windEnd: 0.213, hit: 0.303 }, slam: { windEnd: 0.447, hit: 0.529 } },
  dungeon_vault: { attack: { windEnd: 0.204, hit: 0.303 }, slam: { windEnd: 0.371, hit: 0.493 } },
  dungeon_furnace: { attack: { windEnd: 0.325, hit: 0.373 }, slam: { windEnd: 0.557, hit: 0.611 } },
  dungeon_archive: { attack: { windEnd: 0.247, hit: 0.392 }, slam: { windEnd: 0.176, hit: 0.243 } },
  dungeon_trial_flash: { attack: { windEnd: 0.082, hit: 0.139 }, slam: { windEnd: 0.266, hit: 0.318 } },
  dungeon_trial_flame: { attack: { windEnd: 0.42, hit: 0.445 }, slam: { windEnd: 0.266, hit: 0.317 } },
  dungeon_trial_frost: { attack: { windEnd: 0.207, hit: 0.34 }, slam: { windEnd: 0.255, hit: 0.44 } },
  dungeon_trial_poison: { attack: { windEnd: 0.097, hit: 0.176 }, slam: { windEnd: 0.435, hit: 0.533 } },
  dungeon_trial_shadow: { attack: { windEnd: 0.31, hit: 0.407 }, slam: { windEnd: 0.266, hit: 0.318 } },
  ash_gatekeeper_midboss: { attack: { windEnd: 0.38, hit: 0.482 }, slam: { windEnd: 0.555, hit: 0.611 } },
  gate_wraith_midboss: { attack: { windEnd: 0.324, hit: 0.373 }, slam: { windEnd: 0.594, hit: 0.806 } },
  bamboo_wailer_midboss: { attack: { windEnd: 0.234, hit: 0.289 }, slam: { windEnd: 0.254, hit: 0.399 } },
  bell_pagoda_midboss: { attack: { windEnd: 0.285, hit: 0.356 }, slam: { windEnd: 0.369, hit: 0.483 } },
  frost_monk_midboss: { attack: { windEnd: 0.202, hit: 0.303 }, slam: { windEnd: 0.582, hit: 0.616 } },
  gnarled_treant_midboss: { attack: { windEnd: 0.258, hit: 0.321 }, slam: { windEnd: 0.336, hit: 0.459 } },
  bloodstone_priest_midboss: { attack: { windEnd: 0.082, hit: 0.108 }, slam: { windEnd: 0.188, hit: 0.269 } },
  bone_ferryman_midboss: { attack: { windEnd: 0.206, hit: 0.301 }, slam: { windEnd: 0.581, hit: 0.616 } },
  bloodmoon_archer_midboss: { attack: { windEnd: 0.457, hit: 0.757 }, slam: { windEnd: 0.2, hit: 0.316 } },
  abyss_warden_midboss: { attack: { windEnd: 0.285, hit: 0.356 }, slam: { windEnd: 0.369, hit: 0.477 } },
  oblivion_oar_midboss: { attack: { windEnd: 0.213, hit: 0.301 }, slam: { windEnd: 0.581, hit: 0.631 } },
  obsidian_general_midboss: { attack: { windEnd: 0.120, hit: 0.220 }, slam: { windEnd: 0.270, hit: 0.340 } },
});
const DEFAULT_MARKS = Object.freeze({ attack: { windEnd: 0.26, hit: 0.36 }, slam: { windEnd: 0.30, hit: 0.42 } });

export function evalBossWindupNorm(phase, u, mk) {
  const cu = clamp01(u);
  if (phase === 'prep') return mk.windEnd * Math.pow(cu, 1.45);
  if (phase === 'hold') return mk.windEnd + (mk.hit - mk.windEnd) * SOUL_A.holdScale * 0.22 * cu;
  return mk.windEnd + (mk.hit - mk.windEnd) * (1 - Math.pow(1 - cu, 2.2));
}

export function evalBossCastTimeScale(normT) {
  const u = clamp01(normT);
  if (u < 0.28) return 0.72 + 0.16 * (u / 0.28);
  if (u < 0.58) return 1.22;
  const p = (u - 0.58) / 0.42;
  return 1.10 - 0.46 * (1 - (1 - p) * (1 - p));
}

export function bossClipMarks(species, clip) {
  const key = ALIAS[species] || species;
  const m = BOSS_CLIP_MARKS[key] || DEFAULT_MARKS;
  return m[clip] || m.attack;
}

/* 시그니처 kind → 모션 */
const SIG_KIND_MOTION = Object.freeze({
  cone_sweep: 'sweepWind',
  zone_slam: 'slamWind',
  dash_combo: 'charge',
  radial_volley: 'cast',
  parry_duel: 'duelWind',
  ambush_strike: 'ambush',
  spirit_break: 'cast',
  vortex_pull: 'cast',
  /* v648: 중간보스 고유 틀 — baseKind 와 같은 모션 */
  aim_lock: 'cast',
  bell_toll: 'slamWind',
  echo_pulse: 'cast',
  drift_current: 'cast'
});
/* 비경 기믹 8종 → 모션 */
const DG_MOTION = Object.freeze({
  goldVaultRain: 'cast',
  furnaceOverheat: 'slamWind',
  baguaMirror: 'cast',
  thunderChainDash: 'charge',
  vermilionWheel: 'sweepWind',
  frostPrismCage: 'cast',
  centipedeVenomRing: 'cast',
  shadowInkAmbush: 'ambush'
});
/* 진짜 시전 계열만 Cast 유지 */
const CAST_STATES = Object.freeze({
  volleyTele: 1, chant: 1, kiai: 1, soulOrbs: 1, vortexPull: 1, gaze: 1, tether: 1, soak: 1, donut: 1,
  losBlast: 1, chainStake: 1, wardRing: 1, meteor: 1, shuffle: 1, rhythm: 1, safetyDance: 1, pizza: 1,
  signature: 1, phase3Ult: 1, clash: 1
});
const SWEEP_LIKE = Object.freeze({ sweepTele: 1, laserSweep: 1, crossSlash: 1, mimicTele: 1 });


/* 텔레그래프 진행률 → 3단 곡선 { phase, u(구간 내 0..1) } */
export function curveOf(t, tele, hold) {
  const h = hold || SOUL_A.hold;
  const total = SOUL_A.prep + h + SOUL_A.strike;
  const u = Math.max(0, t || 0) * (tele > 0 ? total / tele : 1);
  if (u < SOUL_A.prep) return { phase: 'prep', u: u / SOUL_A.prep };
  if (u < SOUL_A.prep + h) return { phase: 'hold', u: (u - SOUL_A.prep) / h };
  return { phase: 'strike', u: clamp01((u - SOUL_A.prep - h) / SOUL_A.strike) };
}

function windPlan(state, clip, t, tele, hold, extra) {
  const c = curveOf(t, tele, hold);
  return Object.assign({ state: state, mode: 'wind', clip: clip, phase: c.phase, u: c.u }, extra || null);
}

function sigMotion(z, moved) {
  const g = z.dg;
  if (!g) return { state: 'cast', mode: 'cast', clip: 'cast', phase: 'cast', u: 0 };
  const t = z.stateT || 0;
  const dur = g.dur || 2.4;
  let m;
  if (g.isSig) {
    const spec = BOSS_SIGNATURE_SPECS[g.id];
    m = (spec && SIG_KIND_MOTION[spec.kind]) || 'cast';
  } else {
    m = DG_MOTION[g.id] || 'cast';
  }
  if (m === 'charge') {
    const dashing = g.isSig ? !g.sweetOpen : (g.step > 0 && !g.sweetOpen);
    /* v654: 실제로 이동(좌표 변화 또는 글라이드) 중일 때만 달리기(Walk) 모션 — 제자리 대기·시전 구간은 준비 자세 */
    const moving = !!moved || !!z._glide;
    if (dashing && moving) return { state: 'charge', mode: 'charge', clip: 'walk', phase: 'charge', u: 0 };
    m = 'sweepWind';
  }
  if (m === 'ambush') {
    if (g.isSig && !g.ambushMoved) return windPlan('ambushWind', 'attack', t, Math.max(0.3, ((BOSS_SIGNATURE_SPECS[g.id] || {}).moveAt) || 1.0), SOUL_A.hold);
    if (!g.isSig && t < dur * 0.45) return windPlan('ambushWind', 'attack', t, dur * 0.45, SOUL_A.hold);
    return { state: 'ambushStrike', mode: 'swing', clip: 'attack', phase: 'strike', u: 1, follow: true };
  }
  if (m === 'cast') {
    const c = curveOf(t, dur, z.soulHold || SOUL_A.hold);
    return { state: 'cast', mode: 'cast', clip: 'cast', phase: g.sweetOpen ? 'hold' : c.phase, u: c.u };
  }
  const clip = m === 'slamWind' ? 'slam' : 'attack';
  const plan = windPlan(m, clip, t, dur, z.soulHold || SOUL_A.hold);
  if (g.sweetOpen && plan.phase !== 'strike') { plan.phase = 'hold'; plan.u = 1; }
  if (m === 'duelWind') plan.duel = true;
  return plan;
}

function comboBeatName(z) {
  if (z.soulCombo === 'hunterCombo3') return ['sweep', 'sweepRev', 'slam'][z.soulBeat | 0] || null;
  if (z.soulCombo === 'hunterCombo2') return ['sweep', 'slam'][z.soulBeat | 0] || null;
  return null;
}

/** 단일 모션 결정기. 반환 state 는 'boss:' 뒤에 붙는 이름. */
export function resolveBossAnim(z, moved) {
  if (!z) return { state: 'idle', mode: 'base' };
  const st = z.state || 'idle';
  const beat = z.soulBeat | 0;
  const rev = comboBeatName(z) === 'sweepRev';
  const strike = (z._strikeFxT || 0) > 0 ? (z._strikeAnim || 'strike') : null;

  if (st === 'dungeonGimmick' && !strike) return Object.assign(sigMotion(z, moved), { beat: beat });

  const windupState = st === 'sweepTele' || st === 'slamTele' || st === 'telegraph' || st === 'dungeonGimmick' || st === 'comboGap' || st === 'recover';
  if (strike && st !== 'melee' && !windupState) {
    if (strike === 'groggy') return { state: 'groggy', mode: 'kneel', clip: 'stagger', phase: 'groggy', u: 0 };
    const clip = strike === 'slam' ? 'slam' : 'attack';
    return { state: strike, mode: 'swing', clip: clip, phase: 'follow', u: 0, follow: true, beat: beat, rev: rev };
  }

  if (st === 'melee') {
    const m = z.melee || {};
    const tell = m.tell || 0.42;
    const t = z.stateT || 0;
    const ranged = !!m.ranged;
    const clip = ranged ? 'cast' : 'attack';
    if (!m.hit && t < tell) {
      const swingAt = Math.max(0.05, tell - 0.22);
      if (t < swingAt) {
        const k = t / swingAt;
        const phase = k < 0.55 ? 'prep' : 'hold';
        return { state: 'meleeWind', mode: ranged ? 'cast' : 'wind', clip: clip, phase: phase, u: phase === 'prep' ? k / 0.55 : (k - 0.55) / 0.45, beat: beat };
      }
      return { state: 'meleeSwing', mode: ranged ? 'cast' : 'wind', clip: clip, phase: 'strike', u: clamp01((t - swingAt) / Math.max(0.05, tell - swingAt)), beat: beat };
    }
    return { state: 'meleeFollow', mode: ranged ? 'cast' : 'swing', clip: clip, phase: 'follow', u: clamp01((t - tell) / Math.max(0.1, (m.dur || 0.86) - tell)), follow: true, beat: beat };
  }

  if (SWEEP_LIKE[st]) {
    const tele = (z.sweep && z.sweep.tele) || 0.92;
    const dkSwClip = (z.bossGlbKey === 'dokkaebi_boss') ? (rev ? 'attackbackhand' : (beat === 1 ? 'attackwhirlwind' : (beat >= 2 ? 'attackrampage3' : ((z.phase || 1) >= 2 ? 'attackcombo2' : 'attack')))) : (rev ? 'slam' : 'attack');
    return Object.assign(windPlan('sweepWind', dkSwClip, z.stateT, tele, z.soulHold), { beat: beat, rev: rev });
  }
  if (st === 'slamTele') {
    const dkSlClip = (z.bossGlbKey === 'dokkaebi_boss' && ((z.leapY || 0) > 0.1 || (z.slam && z.slam.leap) || (z.phase || 1) >= 2)) ? 'attackleapslam' : 'slam';
    if ((z.leapY || 0) > 0.1) return { state: 'slam', mode: 'swing', clip: dkSlClip, phase: 'strike', u: 1, beat: beat };
    const tele = (z.slam && z.slam.tele) || 1.0;
    return Object.assign(windPlan('slamWind', dkSlClip, z.stateT, tele, z.soulHold), { beat: beat });
  }
  if (st === 'telegraph') {
    const tele = (z.soulCharge && z.soulCharge.tele) || z.teleDur || 0.9;
    const dkChClip = (z.bossGlbKey === 'dokkaebi_boss') ? (((z.phase || 1) >= 2 || (beat & 1) === 1) ? 'attackantlerrush' : 'attackthrust') : 'attack';
    return Object.assign(windPlan('chargeWind', dkChClip, z.stateT, tele, z.soulHold), { beat: beat });
  }
  if (st === 'comboGap') {
    const prevRev = z.soulCombo === 'hunterCombo3' && (z.soulBeat | 0) === 2;
    const prevSlam = comboBeatName(z) === 'slam';
    return { state: 'comboGap', mode: 'gap', clip: prevSlam ? 'slam' : 'attack', phase: 'gap', u: clamp01((z.stateT || 0) / 0.08), beat: beat, rev: prevRev };
  }
  if (st === 'recover') {
    return { state: 'recover', mode: 'recover', clip: 'stagger', phase: 'recover', u: clamp01((z.stateT || 0) / Math.max(0.1, z.recoverDur || SOUL_A.recover2)), beat: beat };
  }
  if (CAST_STATES[st]) {
    return { state: 'cast', mode: 'cast', clip: 'cast', phase: 'cast', u: 0, src: st };
  }
  /* v647: 인살 연출 — 접근: 무릎 꿇은 경직 유지, 찌르기: Hit, 뽑아 베기: Stagger */
  if (st === 'execution') {
    if (z._execPhase === 'thrust') return { state: 'stun', mode: 'base', clip: 'hit', phase: 'execution', u: 0 };
    return { state: 'groggy', mode: 'kneel', clip: 'stagger', phase: 'execution', u: 0 };
  }
  /* v654: 돌진 중 스턴·빙결·히트스톱으로 멈춘 프레임은 달리기 모션 대신 대기 자세 */
  if ((st === 'charge' || st === 'mimicCharge') && !moved && !z._glide) return windPlan('chargeWind', 'attack', z.stateT || 0, 0.9, z.soulHold);
  if (st === 'walk') return { state: moved ? 'walk' : 'idle', mode: 'base', clip: moved ? 'walk' : 'idle', phase: 'base', u: 0 };
  return { state: st, mode: 'base', clip: null, phase: 'base', u: 0 };
}

/** runLoop 용: 한 프레임에 한 번만 결정하고 결과를 렌더 객체에 싣는다. */
export function attachBossMotion(z, moved) {
  const plan = resolveBossAnim(z, moved);
  const ud = z && z.obj && z.obj.userData;
  if (ud) {
    ud.bossMotion = plan;
    if (ud.m3d) ud.m3d.bossMotion = plan;
  }
  return 'boss:' + plan.state;
}

/* ---------------------------------------------------------------- GLB 구간 재생 */
function clipDur(G, name) {
  const a = G.actions[name];
  return a ? (a.getClip().duration || 1) : 1;
}

function ensureClip(G, name, fade) {
  const to = G.actions[name];
  if (!to) return null;
  if (G.cur !== name || G._bmClip !== name) {
    const prevW = currentActionWeight(to);
    fadeOutOtherActions(G.actions, to, fade);
    fadeInAction(to, fade, prevW);
    G.cur = name;
    G._bmClip = name;
  }
  to.paused = false;
  to.setEffectiveTimeScale(0);
  G.lockT = 0.25;
  return to;
}

function setNorm(G, act, n) {
  const d = act.getClip().duration || 1;
  act.time = Math.max(0, Math.min(d - 1e-3, n * d));
}

function marksFor(G, clip) { return bossClipMarks(G.species, clip); }

export function canDriveBossGlbMotion(G, H) {
  const p = H && H.bossMotion;
  if (!p || !G || !G.actions) return false;
  if (H.st === 'boss:sealing' || H.st === 'dead' || G.cur === 'death') return false;
  const mode = p.mode;
  if (mode === 'base' || mode === 'charge' || mode === 'kneel' || !mode) return false;
  if (H.burst === 'hit' && G.cur === 'hit') return false;
  if (mode === 'wind') return !!(G.actions[p.clip] || G.actions.attack);
  if (mode === 'swing') return !!(G.actions[p.clip] || G.actions[G._bmLastClip] || G.actions.attack);
  if (mode === 'gap') return !!(G.actions[G._bmLastClip] || G.actions[p.clip] || G.actions.attack);
  if (mode === 'recover') return !!(G.actions.stagger || G.actions.hit);
  if (mode === 'cast') return !!G.actions.cast;
  return false;
}

/** 구간 재생. 처리했으면 true. */
export function driveBossGlbMotion(G, H, dt) {
  const p = H.bossMotion;
  G._bmActive = false;
  if (!p || !G.actions) return false;
  if (H.st === 'boss:sealing' || H.st === 'dead' || G.cur === 'death') { G._bmClip = null; return false; }
  const mode = p.mode;
  if (mode === 'base' || mode === 'charge' || mode === 'kneel' || !mode) {
    G._bmClip = null;
    return false;
  }
  if (!canDriveBossGlbMotion(G, H)) return false;

  if (mode === 'wind') {
    const clip = G.actions[p.clip] ? p.clip : 'attack';
    const mk = marksFor(G, clip);
    const act = ensureClip(G, clip, G._bmClip && G._bmClip !== clip ? 0.08 : 0.12);
    if (!act) return false;
    const n = evalBossWindupNorm(p.phase, p.u, mk);
    setNorm(G, act, n);
    G._bmActive = true;
    G._bmLastTime = act.time; G._bmHeldClip = clip;
    G._bmFollowT = 0;
    G._bmLastClip = clip;
    G._bmRev = !!p.rev;
    return true;
  }
  if (mode === 'swing') {
    const clip = G.actions[p.clip] ? p.clip : (G.actions[G._bmLastClip] ? G._bmLastClip : 'attack');
    const mk = marksFor(G, clip);
    const act = ensureClip(G, clip, 0.08);
    if (!act) return false;
    if (p.phase === 'strike' && !p.follow) setNorm(G, act, mk.hit);
    else {
      /* 후속 동작: 타격 프레임에서 클립 끝까지 자연 속도로 진행 */
      const d = act.getClip().duration || 1;
      if (!(G._bmFollowT > 0) && Math.abs(act.time / d - mk.hit) > 0.08 && G._bmLastClip !== clip) act.time = mk.hit * d;
      G._bmFollowT = (G._bmFollowT || 0) + dt;
      const hitT = mk.hit * d;
      const endT = Math.min(0.98, mk.hit + 0.42) * d;
      const prog = clamp01((Math.max(act.time, hitT) - hitT) / Math.max(0.05, endT - hitT));
      let followRate = 1.15 - 0.65 * prog;
      if (G.species === 'dokkaebi_boss') {
        const _dkMap = { slam: 'kanabo_overhead_slam', attackbackhand: 'kanabo_backhand_sweep', attackuppercut: 'kanabo_earth_uppercut', attackthrust: 'kanabo_ram_thrust', attackcombo2: 'kanabo_double_cleave', attackleapslam: 'kanabo_meteor_leap', attackwhirlwind: 'kanabo_hurricane_spin', attackrampage3: 'kanabo_berserk_rampage3', attackantlerrush: 'kanabo_antler_rush', attackoverheadslam: 'kanabo_mocap_overhead_slam' };
        const tae = sampleDokkaebiTaeState(_dkMap[clip] || 'kanabo_heavy_cleave', act.time / d);
        followRate = Math.max(0.18, Math.min(2.25, tae.playRate));
      }
      act.time = Math.min(endT, Math.max(act.time, hitT) + dt * followRate);
    }
    G._bmActive = true;
    G._bmLastTime = act.time; G._bmHeldClip = clip;
    G._bmLastClip = clip;
    return true;
  }
  if (mode === 'gap') {
    const clip = G.actions[G._bmLastClip] ? G._bmLastClip : (G.actions[p.clip] ? p.clip : 'attack');
    const held = G._bmLastTime;
    const act = ensureClip(G, clip, 0.06);
    if (!act) return false;
    /* 직전 타격 끝 자세 유지 (comboGap 진입 시 strike 버스트가 클립을 0 으로 되감는 것 방지) */
    if (held != null && G._bmHeldClip === clip) act.time = held;
    G._bmActive = true;
    G._bmGap = true;
    return true;
  }
  if (mode === 'recover') {
    const name = G.actions.stagger ? 'stagger' : 'hit';
    const act = G.actions[name];
    if (!act) return false;
    if (G._bmClip !== name) {
      ensureClip(G, name, 0.18);
      G._bmRecT = 0;
    }
    act.setEffectiveTimeScale(0.35);
    G._bmRecT = (G._bmRecT || 0) + dt;
    const d = act.getClip().duration || 1;
    if (act.time < d * 0.45) act.time = d * 0.45;
    if (act.time > d * 0.92) act.time = d * 0.62;
    G.lockT = 0.25;
    G._bmActive = true;
    G._bmRecover = true;
    return true;
  }
  if (mode === 'cast') {
    if (!G.actions.cast) return false;
    if (G._bmClip !== 'cast') {
      const to = ensureClip(G, 'cast', 0.14);
      if (!to) return false;
      to.time = 0;
    }
    const act = G.actions.cast;
    const cd = (act.getClip && act.getClip().duration) || 1;
    act.setEffectiveTimeScale(evalBossCastTimeScale(act.time / cd));
    G.lockT = 0.25;
    G._bmActive = true;
    G._bmClip = 'cast';
    return true;
  }
  return false;
}

/** 구간 재생이 끝난 뒤 idle/walk 복귀 전에 잔심을 유지할지 판단할 필요는 없다 — lockT 로 처리. */
export function applyBossMotionBones(G) {
  if (!G._bmActive || !G._bmRev || !G.root) return;
  if (!G._bmSpine) {
    G._bmSpine = null;
    G.root.traverse(function (o) { if (!G._bmSpine && o.isBone && (o.name === 'mixamorigSpine1' || o.name === 'mixamorigSpine')) G._bmSpine = o; });
    if (!G._bmSpine) G._bmSpine = false;
  }
  if (G._bmSpine) G._bmSpine.rotateY(-0.55);
}

export function bossMotionSample(G) {
  if (!G || !G.actions) return null;
  const a = G.actions[G.cur];
  const d = a ? (a.getClip().duration || 1) : 1;
  return { clip: G.cur, norm: a ? +(a.time / d).toFixed(4) : null, driven: !!G._bmActive };
}
