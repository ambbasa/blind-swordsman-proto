/* v2/js/modules/bossCinematicMotion.js — v665 소울라이크 보스 시네마틱 모션 커브 & 체급별 가중치
 * - 기존 8클립(Idle/Walk/Attack/Slam/Cast/Stagger/Hit/Die)을 수정 없이 구간 슬라이싱 + 가변 timeScale 커브로 구동
 * - Zero-GC(보스당 단일 _cineMot 슬롯 재사용), 셰이더 재링크 없음, 4대 전투 하이라이트(패링·처형·국면각성·킬캠) 지원 */

const GIANT_SET = {
  boss: 1, dokkaebi_boss: 1, dungeon_furnace: 1, dungeon_vault: 1,
  boss_act4: 1, imugi_king_boss: 1, dungeon_trial_flash: 1, dungeon_trial_poison: 1
};
const FLOAT_SET = {
  bone_ferryman_midboss: 1, gate_wraith_midboss: 1, oblivion_oar_midboss: 1, bloodmoon_archer_midboss: 1
};

const WEIGHT_GIANT = { tier: 'L', holdMul: 0.80, strikeMul: 1.12, recoverHold: 0.44 };
const WEIGHT_FLOAT = { tier: 'S+', holdMul: 0.86, strikeMul: 1.08, recoverHold: 0.32 };
const WEIGHT_HUMAN = { tier: 'M', holdMul: 0.92, strikeMul: 1.16, recoverHold: 0.35 };

export function bossArchetypeWeight(species) {
  if (GIANT_SET[species]) return WEIGHT_GIANT;
  if (FLOAT_SET[species]) return WEIGHT_FLOAT;
  return WEIGHT_HUMAN;
}

export const CINE_MOTION_PROFILES = {
  parryRecoil:  { clip: 'stagger', fallback: 'hit',     from: 0.12, fade: 0.06, freeze: 0.055, split: 0.24, tsA: 0.35, tsB: 0.88, dur: 0.42 },
  execApproach: { clip: 'stagger', fallback: 'hit',     from: 0.04, fade: 0.08, freeze: 0.0,   split: 0.38, tsA: 0.22, tsB: 0.22, dur: 0.42 },
  execThrust:   { clip: 'hit',     fallback: 'stagger', from: 0.0,  fade: 0.05, freeze: 0.060, split: 0.28, tsA: 0.28, tsB: 0.45, dur: 0.36 },
  execDraw:     { clip: 'stagger', fallback: 'hit',     from: 0.18, fade: 0.06, freeze: 0.045, split: 0.30, tsA: 0.42, tsB: 0.72, dur: 0.48 },
  phaseAwaken:  { clip: 'cast',    fallback: 'slam',    from: 0.0,  fade: 0.10, freeze: 0.0,   split: 0.62, tsA: 0.34, tsB: 1.38, dur: 1.15 },
  killSlowMo:   { clip: 'death',   fallback: 'stagger', from: 0.0,  fade: 0.08, freeze: 0.085, split: 0.82, tsA: 0.22, tsB: 0.68, dur: 1.35 },
  delayedHold:  { clip: 'slam',    fallback: 'attack',  from: 0.22, fade: 0.08, freeze: 0.0,   split: 0.44, tsA: 0.14, tsB: 2.15, dur: 0.72, tremor: 0.032 }
};

export function startBossCinematicMotion(G, reqName, playOnlyFn) {
  if (!G || !G.actions || !reqName) return false;
  const prof = CINE_MOTION_PROFILES[reqName];
  if (!prof) return false;
  const clipName = G.actions[prof.clip] ? prof.clip : (G.actions[prof.fallback] ? prof.fallback : null);
  if (!clipName) return false;
  const st = G._cineMot || (G._cineMot = { active: false, name: '', clip: '', t: 0, dur: 0, freeze: 0, split: 0, tsA: 1, tsB: 1, frozen: false });
  const w = bossArchetypeWeight(G.species);
  const tsA = reqName === 'phaseAwaken' ? prof.tsA * w.holdMul : prof.tsA;
  const tsB = reqName === 'phaseAwaken' ? prof.tsB * w.strikeMul : prof.tsB;
  if (!playOnlyFn(G, clipName, prof.fade, prof.from, tsA)) return false;
  st.active = true;
  st.name = reqName;
  st.clip = clipName;
  st.t = 0;
  st.dur = prof.dur;
  st.freeze = prof.freeze;
  st.split = prof.split;
  st.tsA = tsA;
  st.tsB = tsB;
  st.frozen = prof.freeze > 0;
  st.tremor = prof.tremor || 0;
  G.lockT = Math.max(G.lockT || 0, prof.dur);
  if (st.frozen && G.actions[clipName]) G.actions[clipName].paused = true;
  return true;
}

export function stepBossCinematicMotion(G, dt) {
  const st = G && G._cineMot;
  if (!st || !st.active) return false;
  const act = G.actions && G.actions[st.clip];
  if (!act) { st.active = false; return false; }
  st.t += Math.min(0.05, Math.max(0, dt || 0));
  if (st.t >= st.dur) {
    act.paused = false;
    act.setEffectiveTimeScale(1);
    if (st.tremor && G.root && G.root.rotation) G.root.rotation.z = 0;
    st.active = false;
    return false;
  }
  if (st.t < st.freeze) {
    act.paused = true;
    return true;
  }
  if (st.frozen) {
    act.paused = false;
    st.frozen = false;
  }
  const inHold = st.t < st.split;
  act.setEffectiveTimeScale(inHold ? st.tsA : st.tsB);
  if (st.tremor && G.root && G.root.rotation) {
    G.root.rotation.z = inHold ? Math.sin(st.t * 48) * st.tremor : 0;
  }
  return true;
}
