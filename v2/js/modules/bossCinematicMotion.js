/* v2/js/modules/bossCinematicMotion.js — v674 소울라이크 보스 시네마틱 모션 2세대
 * - 기존 8클립(Idle/Walk/Attack/Slam/Cast/Stagger/Hit/Die)을 구간 슬라이싱 + 연속 비선형 S-커브 timeScale + 체급별 프로시저럴 바디 포즈 레이어로 구동
 * - Zero-GC(보스당 단일 _cineMot 슬롯 재사용), 셰이더 재링크 없음, 패링·처형·국면각성·반격빈틈·엇박·킬캠 지원 */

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

export function bossArchetypeWeight(species) {
  if (GIANT_SET[species]) return WEIGHT_GIANT;
  if (FLOAT_SET[species]) return WEIGHT_FLOAT;
  return WEIGHT_HUMAN;
}

export const CINE_MOTION_PROFILES = {
  parryRecoil:   { clip: 'stagger', fallback: 'hit',     from: 0.12, fade: 0.06, freeze: 0.055, split: 0.24, tsA: 0.35, tsB: 0.88, dur: 0.44, body: 'recoil' },
  execApproach:  { clip: 'stagger', fallback: 'hit',     from: 0.04, fade: 0.08, freeze: 0.0,   split: 0.38, tsA: 0.22, tsB: 0.22, dur: 0.42, body: 'exhaust' },
  execThrust:    { clip: 'hit',     fallback: 'stagger', from: 0.0,  fade: 0.05, freeze: 0.060, split: 0.28, tsA: 0.28, tsB: 0.45, dur: 0.38, body: 'thrust', tremor: 0.026 },
  execDraw:      { clip: 'stagger', fallback: 'hit',     from: 0.18, fade: 0.06, freeze: 0.045, split: 0.30, tsA: 0.42, tsB: 0.72, dur: 0.48, body: 'recoil' },
  phaseAwaken:   { clip: 'cast',    fallback: 'slam',    from: 0.0,  fade: 0.10, freeze: 0.0,   split: 0.58, tsA: 0.30, tsB: 1.45, dur: 1.18, body: 'awaken', tremor: 0.022 },
  killSlowMo:    { clip: 'death',   fallback: 'stagger', from: 0.0,  fade: 0.08, freeze: 0.085, split: 0.82, tsA: 0.20, tsB: 0.68, dur: 1.38, body: 'collapse' },
  delayedHold:   { clip: 'slam',    fallback: 'attack',  from: 0.22, fade: 0.08, freeze: 0.0,   split: 0.44, tsA: 0.14, tsB: 2.15, dur: 0.72, body: 'hold', tremor: 0.032 },
  punishExhaust: { clip: 'stagger', fallback: 'idle',    from: 0.28, fade: 0.10, freeze: 0.0,   split: 0.50, tsA: 0.26, tsB: 0.42, dur: 0.88, body: 'exhaust' }
};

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
  const tsA = resolved === 'phaseAwaken' ? prof.tsA * w.holdMul : prof.tsA;
  const tsB = resolved === 'phaseAwaken' ? prof.tsB * w.strikeMul : prof.tsB;
  if (!playOnlyFn(G, clipName, prof.fade, prof.from, tsA)) return false;
  st.active = true;
  st.name = resolved;
  st.clip = clipName;
  st.t = 0;
  st.dur = prof.dur;
  st.freeze = prof.freeze;
  st.split = prof.split;
  st.tsA = tsA;
  st.tsB = tsB;
  st.frozen = prof.freeze > 0;
  st.tremor = prof.tremor || 0;
  st.body = prof.body || '';
  st.bodyAmp = w.bodyAmp || 1;
  st.dirSign = (st.dirSign || 1) * -1;
  st.baseRx = (G.root && G.root.rotation) ? G.root.rotation.x : 0;
  st.baseRy = (G.root && G.root.rotation) ? G.root.rotation.y : 0;
  st.baseRz = (G.root && G.root.rotation) ? G.root.rotation.z : 0;
  st.baseY = (G.root && G.root.position) ? G.root.position.y : 0;
  G.lockT = Math.max(G.lockT || 0, prof.dur);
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
    resetCineBodyPose(G, st);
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
