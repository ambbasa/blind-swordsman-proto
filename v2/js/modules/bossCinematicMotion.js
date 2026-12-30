/* v2/js/modules/bossCinematicMotion.js — v675 소울라이크 보스 시네마틱 모션 3세대
 * - 기존 8클립(Idle/Walk/Attack/Slam/Cast/Stagger/Hit/Die)을 구간 슬라이싱 + 연속 비선형 S-커브 timeScale + 체급별 프로시저럴 바디 포즈 레이어로 구동
 * - v675: 본(Bone) 단위 상체/머리 조준 추적(Look-At), 비경직 피격 가산 플린치(Additive Hit-Flinch), 시네마틱 본 증폭 레이어 추가
 * - Zero-GC(보스당 단일 _cineMot/_expBones/_boneFx 슬롯 재사용), 셰이더 재링크 없음 */

import { ARCHETYPE_CINE_DEFAULTS } from './soulslikeMotionAuto.js?v=v704';
import { BOSS_TURN_ARCHETYPE } from './bossTurnRate.js?v=v704';

const GIANT_SET = {
  boss: 1, dokkaebi_boss: 1, dungeon_furnace: 1, dungeon_vault: 1,
  boss_act4: 1, imugi_king_boss: 1, dungeon_trial_flash: 1, dungeon_trial_poison: 1
};
const FLOAT_SET = {
  bone_ferryman_midboss: 1, gate_wraith_midboss: 1, oblivion_oar_midboss: 1, bloodmoon_archer_midboss: 1
};

const WEIGHT_GIANT = { tier: 'L', holdMul: 0.80, strikeMul: 1.12, recoverHold: 0.44, bodyAmp: 0.82 };
const WEIGHT_FLOAT = { tier: 'S+', holdMul: 0.86, strikeMul: 1.08, recoverHold: 0.32, bodyAmp: 1.15 };
const WEIGHT_HUMAN = { tier: 'M', holdMul: 0.92, strikeMul: 1.16, recoverHold: 0.35, bodyAmp: 1.00 };

export const BOSS_CINE_TUNING = {
  dokkaebi_boss:   { awakenDur: 1.24, awakenHold: 0.48, awakenTremor: 0.032, collapseDur: 1.44, boneAmp: 1.05 },
  gumiho_boss:     { awakenDur: 1.06, awakenHold: 0.36, awakenTremor: 0.016, collapseDur: 1.32, boneAmp: 1.20 },
  jeoseung_boss:   { awakenDur: 1.28, awakenHold: 0.56, awakenTremor: 0.012, collapseDur: 1.52, boneAmp: 0.96 },
  imugi_king_boss: { awakenDur: 1.36, awakenHold: 0.52, awakenTremor: 0.038, collapseDur: 1.58, boneAmp: 1.12 }
};

export function bossArchetypeWeight(species) {
  if (GIANT_SET[species]) return WEIGHT_GIANT;
  if (FLOAT_SET[species]) return WEIGHT_FLOAT;
  return WEIGHT_HUMAN;
}

export const CINE_MOTION_PROFILES = {
  parryRecoil:   { clip: 'stagger', fallback: 'hit',     from: 0.12, fade: 0.06, freeze: 0.055, split: 0.24, tsA: 0.35, tsB: 0.88, dur: 0.44, body: 'recoil' },
  execApproach:  { clip: 'stagger', fallback: 'hit',     from: 0.04, fade: 0.08, freeze: 0.0,   split: 0.38, tsA: 0.22, tsB: 0.22, dur: 0.42, body: 'exhaust' },
  execThrust:    { clip: 'hit',     fallback: 'stagger', from: 0.0,  fade: 0.05, freeze: 0.060, split: 0.28, tsA: 1.7,  tsB: 2.1,  dur: 0.38, body: 'thrust', tremor: 0.026 },
  execDraw:      { clip: 'stagger', fallback: 'hit',     from: 0.18, fade: 0.06, freeze: 0.045, split: 0.30, tsA: 0.42, tsB: 0.72, dur: 0.48, body: 'recoil' },
  phaseAwaken:   { clip: 'phaseroar',    fallback: 'cast',  from: 0.0,  fade: 0.10, freeze: 0.0,   split: 0.58, tsA: 0.30, tsB: 1.45, dur: 1.18, body: 'awaken', tremor: 0.022 },
  killSlowMo:    { clip: 'execcollapse', fallback: 'death', from: 0.0,  fade: 0.06, freeze: 0.06,  split: 0.36, tsA: 0.62, tsB: 1.15, dur: 1.38, body: 'collapse' },
  delayedHold:   { clip: 'slam',    fallback: 'attack',  from: 0.22, fade: 0.08, freeze: 0.0,   split: 0.44, tsA: 0.14, tsB: 2.15, dur: 0.72, body: 'hold', tremor: 0.032 },
  punishExhaust: { clip: 'stagger', fallback: 'idle',    from: 0.28, fade: 0.10, freeze: 0.0,   split: 0.50, tsA: 0.26, tsB: 0.42, dur: 0.88, body: 'exhaust' }
};

try {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem('siman_motion_overrides_v1');
    const ov = raw ? JSON.parse(raw) : null;
    if (ov && ov.bossProfiles) {
      for (const k of Object.keys(ov.bossProfiles)) {
        if (CINE_MOTION_PROFILES[k] && ov.bossProfiles[k]) Object.assign(CINE_MOTION_PROFILES[k], ov.bossProfiles[k]);
      }
    }
    if (ov && ov.bossTuning) {
      for (const k of Object.keys(ov.bossTuning)) {
        if (BOSS_CINE_TUNING[k] && ov.bossTuning[k]) Object.assign(BOSS_CINE_TUNING[k], ov.bossTuning[k]);
      }
    }
  }
} catch (_) { /* non-fatal */ }

const PROFILE_ALIAS = {
  phaseRoar: 'phaseAwaken'
};

/** split 전후로 부드럽게 가속/감속하는 연속 비선형 S-커브 timeScale을 계산한다. */
export function sampleCineTimeScale(st) {
  if (!st || st.dur <= 0) return 1;
  const blendHalf = Math.min(0.11, st.dur * 0.16);
  const edge0 = Math.max(st.freeze || 0, st.split - blendHalf);
  const edge1 = Math.min(st.dur, st.split + blendHalf);
  if (st.t <= edge0) return st.tsA;
  if (st.t >= edge1 || edge1 <= edge0) return st.tsB;
  const u = (st.t - edge0) / (edge1 - edge0);
  const s = u * u * (3 - 2 * u);
  return st.tsA + (st.tsB - st.tsA) * s;
}

function resetCineBodyPose(G, st) {
  if (!G || !G.root) return;
  if (G.root.rotation) {
    G.root.rotation.x = st.baseRx || 0;
    G.root.rotation.y = st.baseRy || 0;
    G.root.rotation.z = st.baseRz || 0;
  }
  if (G.root.position && st.baseY != null) {
    G.root.position.y = st.baseY;
  }
}

/** 체급별 프로시저럴 시네마틱 바디 포즈(상체 숙임·젖힘·포효 웅크림/도약·반동 비틀림)를 적용한다. */
export function applyCineBodyPose(G, st) {
  if (!G || !G.root || !st || !st.body) return;
  const root = G.root;
  const amp = st.bodyAmp || 1;
  const u = st.dur > 0 ? Math.max(0, Math.min(1, st.t / st.dur)) : 1;
  const baseRx = st.baseRx || 0, baseRy = st.baseRy || 0, baseRz = st.baseRz || 0;
  const baseY = st.baseY != null ? st.baseY : (root.position ? root.position.y : 0);
  let dx = 0, dy = 0, dz = 0, py = 0;

  if (st.body === 'recoil') {
    const env = Math.sin(u * Math.PI) * Math.exp(-u * 1.45);
    dx = -0.22 * env * amp;
    dy = 0.16 * env * amp * (st.dirSign || 1);
    dz = -0.07 * env * amp * (st.dirSign || 1);
  } else if (st.body === 'awaken') {
    const sp = st.dur > 0 ? Math.max(0.15, Math.min(0.85, st.split / st.dur)) : 0.5;
    if (u < sp) {
      const cu = Math.sin((u / sp) * Math.PI * 0.5);
      dx = 0.16 * cu * amp;
      py = -0.13 * cu * amp;
    } else {
      const ru = (u - sp) / Math.max(0.01, 1 - sp);
      const burst = Math.sin(ru * Math.PI);
      dx = -0.24 * burst * amp;
      py = 0.13 * burst * amp;
      dz = st.tremor ? Math.sin(st.t * 52) * st.tremor * burst : 0;
    }
  } else if (st.body === 'exhaust') {
    const env = Math.sin(u * Math.PI);
    const breath = Math.sin(u * Math.PI * 3.0);
    dx = (0.17 + 0.04 * breath) * env * amp;
    py = (-0.05 + 0.025 * breath) * env * amp;
  } else if (st.body === 'thrust') {
    const env = Math.sin(u * Math.PI);
    dx = -0.18 * env * amp;
    dz = st.tremor ? Math.sin(st.t * 58) * st.tremor * env : 0;
  } else if (st.body === 'hold') {
    const inHold = st.t < st.split;
    dx = inHold ? -0.10 * amp : 0.12 * Math.sin(u * Math.PI) * amp;
    dz = inHold && st.tremor ? Math.sin(st.t * 48) * st.tremor : 0;
  } else if (st.body === 'collapse') {
    const ease = u * u;
    dx = 0.18 * ease * amp;
    py = -0.10 * ease * amp;
  }

  if (root.rotation) {
    root.rotation.x = baseRx + dx;
    root.rotation.y = baseRy + dy;
    root.rotation.z = baseRz + dz;
  }
  if (root.position) {
    root.position.y = baseY + py;
  }
}

export function startBossCinematicMotion(G, reqName, playOnlyFn) {
  if (!G || !G.actions || !reqName) return false;
  const resolved = PROFILE_ALIAS[reqName] || reqName;
  const prof = CINE_MOTION_PROFILES[resolved];
  if (!prof) return false;
  const clipName = G.actions[prof.clip] ? prof.clip : (G.actions[prof.fallback] ? prof.fallback : null);
  if (!clipName) return false;
  const st = G._cineMot || (G._cineMot = {
    active: false, name: '', clip: '', t: 0, dur: 0, freeze: 0, split: 0,
    tsA: 1, tsB: 1, frozen: false, tremor: 0, body: '', bodyAmp: 1, dirSign: 1,
    baseRx: 0, baseRy: 0, baseRz: 0, baseY: 0
  });
  if (st.active) resetCineBodyPose(G, st);
  const w = bossArchetypeWeight(G.species);
  const tune = BOSS_CINE_TUNING[G.species] || ARCHETYPE_CINE_DEFAULTS[BOSS_TURN_ARCHETYPE[G.species]] || null;
  const clipObj = G.actions[clipName] && G.actions[clipName].getClip ? G.actions[clipName].getClip() : null;
  const collapseScale = (resolved === 'killSlowMo' && clipObj && clipObj.duration > 0.85) ? Math.min(2.4, clipObj.duration / 0.82) : 1;
  const tsA = resolved === 'phaseAwaken' ? prof.tsA * w.holdMul : prof.tsA * collapseScale;
  const tsB = resolved === 'phaseAwaken' ? prof.tsB * w.strikeMul : prof.tsB * collapseScale;
  if (!playOnlyFn(G, clipName, prof.fade, prof.from, tsA)) return false;
  const effDur = (resolved === 'phaseAwaken' && tune) ? tune.awakenDur
    : ((resolved === 'killSlowMo' && tune) ? tune.collapseDur : prof.dur);
  const effSplit = (resolved === 'phaseAwaken' && tune) ? (effDur * tune.awakenHold) : prof.split;
  const effTremor = (resolved === 'phaseAwaken' && tune) ? tune.awakenTremor : (prof.tremor || 0);
  st.active = true;
  st.name = resolved;
  st.clip = clipName;
  st.t = 0;
  st.dur = effDur;
  st.freeze = prof.freeze;
  st.split = effSplit;
  st.tsA = tsA;
  st.tsB = tsB;
  st.frozen = prof.freeze > 0;
  st.tremor = effTremor;
  st.body = prof.body || '';
  st.bodyAmp = (w.bodyAmp || 1) * ((tune && tune.boneAmp) ? tune.boneAmp : 1);
  st.dirSign = (st.dirSign || 1) * -1;
  st.baseRx = (G.root && G.root.rotation) ? G.root.rotation.x : 0;
  st.baseRy = (G.root && G.root.rotation) ? G.root.rotation.y : 0;
  st.baseRz = (G.root && G.root.rotation) ? G.root.rotation.z : 0;
  st.baseY = (G.root && G.root.position) ? G.root.position.y : 0;
  G.lockT = Math.max(G.lockT || 0, effDur);
  if (st.frozen && G.actions[clipName]) G.actions[clipName].paused = true;
  return true;
}

export function stepBossCinematicMotion(G, dt) {
  const st = G && G._cineMot;
  if (!st || !st.active) return false;
  const act = G.actions && G.actions[st.clip];
  if (!act) { resetCineBodyPose(G, st); st.active = false; return false; }
  st.t += Math.min(0.05, Math.max(0, dt || 0));
  if (st.t >= st.dur) {
    act.paused = false;
    act.setEffectiveTimeScale(1);
    if (st.name !== 'killSlowMo') resetCineBodyPose(G, st);
    st.active = false;
    return false;
  }
  if (st.t < st.freeze) {
    act.paused = true;
    applyCineBodyPose(G, st);
    return true;
  }
  if (st.frozen) {
    act.paused = false;
    st.frozen = false;
  }
  act.setEffectiveTimeScale(sampleCineTimeScale(st));
  applyCineBodyPose(G, st);
  return true;
}

/* ── v675: 본(Bone) 단위 상체/머리 조준 추적 & 비경직 가산 피격 플린치 ── */

const FLINCH_DUR = 0.24;
const LOOK_MAX_RAD = 0.38;

/** 보스 리그에서 척추(spine)·목(neck)·머리(head) 본을 1회만 탐색해 캐싱한다 (Zero-GC). */
export function cacheBossExpressiveBones(G) {
  if (!G || !G.root) return null;
  if (G._expBones) return G._expBones;
  const found = { spine: null, neck: null, head: null };
  let spinePri = 0;
  if (typeof G.root.traverse === 'function') {
    G.root.traverse(function (o) {
      if (!o || !o.isBone || !o.name) return;
      const n = o.name;
      if (/spine2|upperchest|chest/i.test(n) && spinePri < 3) { found.spine = o; spinePri = 3; }
      else if (/spine1/i.test(n) && spinePri < 2) { found.spine = o; spinePri = 2; }
      else if (/spine/i.test(n) && spinePri < 1) { found.spine = o; spinePri = 1; }
      else if (!found.neck && /neck/i.test(n)) { found.neck = o; }
      else if (!found.head && /head/i.test(n) && !/end|top/i.test(n)) { found.head = o; }
    });
  }
  G._expBones = found;
  return found;
}

/** 보스 피격 시 공격 모션을 끊지 않고 상체·머리에 감쇄 스프링 플린치를 예약한다. */
export function triggerBossHitFlinch(G, dirSign, power) {
  if (!G) return false;
  const fx = G._boneFx || (G._boneFx = { flinchT: 0, flinchDur: FLINCH_DUR, flinchDir: 1, flinchPow: 0, lookYaw: 0 });
  fx.flinchT = FLINCH_DUR;
  fx.flinchDur = FLINCH_DUR;
  fx.flinchDir = dirSign ? (dirSign > 0 ? 1 : -1) : -(fx.flinchDir || 1);
  fx.flinchPow = Math.max(0.35, Math.min(1.5, power || 1.0));
  return true;
}

function addBoneRot(bone, rx, ry, rz) {
  if (!bone) return;
  if (rx && typeof bone.rotateX === 'function') bone.rotateX(rx);
  else if (rx && bone.rotation) bone.rotation.x += rx;
  if (ry && typeof bone.rotateY === 'function') bone.rotateY(ry);
  else if (ry && bone.rotation) bone.rotation.y += ry;
  if (rz && typeof bone.rotateZ === 'function') bone.rotateZ(rz);
  else if (rz && bone.rotation) bone.rotation.z += rz;
}

/** G.mixer.update(dt) 직후 호출: 피격 플린치 + 시네마틱 본 증폭 + 상체/머리 Look-At을 가산 적용한다. */
export function applyBossBoneExpression(G, H, dt) {
  if (!G || !G.root || G.cur === 'death') return false;
  const bones = cacheBossExpressiveBones(G);
  if (!bones || (!bones.spine && !bones.head && !bones.neck)) return false;
  const fx = G._boneFx || (G._boneFx = { flinchT: 0, flinchDur: FLINCH_DUR, flinchDir: 1, flinchPow: 0, lookYaw: 0 });
  const stepDt = Math.min(0.05, Math.max(0, dt || 0));
  const amp = bossArchetypeWeight(G.species).bodyAmp || 1;
  let spX = 0, spY = 0, spZ = 0;
  let hdX = 0, hdY = 0, hdZ = 0;

  // 1. 비경직 피격 가산 플린치 (감쇄 스프링)
  if (fx.flinchT > 0) {
    fx.flinchT = Math.max(0, fx.flinchT - stepDt);
    const u = 1 - fx.flinchT / Math.max(0.01, fx.flinchDur || FLINCH_DUR);
    const env = Math.sin(u * Math.PI) * Math.exp(-u * 2.6) * fx.flinchPow * amp;
    const d = fx.flinchDir || 1;
    spX += -0.19 * env;
    spY += 0.14 * env * d;
    spZ += -0.06 * env * d;
    hdX += -0.24 * env;
    hdY += 0.20 * env * d;
  }

  // 2. 시네마틱 모션 본(Bone) 2차 관절 증폭
  const cm = G._cineMot;
  if (cm && cm.active && cm.dur > 0) {
    const u = Math.max(0, Math.min(1, cm.t / cm.dur));
    const s = Math.sin(u * Math.PI) * amp;
    if (cm.body === 'awaken') {
      const sp = Math.max(0.15, Math.min(0.85, cm.split / cm.dur));
      if (u < sp) {
        const cu = Math.sin((u / sp) * Math.PI * 0.5) * amp;
        spX += 0.18 * cu;
        hdX += 0.16 * cu;
      } else {
        const ru = (u - sp) / Math.max(0.01, 1 - sp);
        const roar = Math.sin(ru * Math.PI) * amp;
        spX += -0.26 * roar;
        hdX += -0.34 * roar;
      }
    } else if (cm.body === 'exhaust') {
      const breath = Math.sin(u * Math.PI * 3.0);
      spX += (0.20 + 0.05 * breath) * s;
      hdX += (0.16 + 0.06 * breath) * s;
    } else if (cm.body === 'recoil' || cm.body === 'thrust') {
      const d = cm.dirSign || 1;
      spX += -0.16 * s;
      hdX += -0.24 * s;
      hdY += 0.14 * s * d;
    } else if (cm.body === 'hold' && cm.t < cm.split) {
      spX += -0.09 * amp;
      hdX += 0.11 * amp;
    }
  }

  // 3. 상체/머리 조준 추적 (Look-At: stagger/death 제외)
  const rawYaw = (H && typeof H.lookYawDelta === 'number' && G.cur !== 'stagger') ? H.lookYawDelta : 0;
  const clampedYaw = Math.max(-LOOK_MAX_RAD, Math.min(LOOK_MAX_RAD, rawYaw));
  const lerpK = Math.min(1, stepDt * 8.5);
  fx.lookYaw += (clampedYaw - fx.lookYaw) * lerpK;
  if (Math.abs(fx.lookYaw) > 0.002) {
    spY += fx.lookYaw * 0.35;
    hdY += fx.lookYaw * 0.65;
  }

  const changed = !!(spX || spY || spZ || hdX || hdY || hdZ);
  if (changed) {
    if (bones.spine) addBoneRot(bones.spine, spX, spY, spZ);
    if (bones.neck && !bones.head) addBoneRot(bones.neck, hdX * 0.7, hdY * 0.7, hdZ);
    if (bones.head) addBoneRot(bones.head, hdX, hdY, hdZ);
  }
  return changed;
}
