/* v2/js/modules/bossFootstepSync.js — v658 Atom 4: 보스 발걸음·이동 속도 동기화
 *  - 프레임 간 실제 평면 변위(dx, dz)로 평활 이동 속도(m/s, EMA)와 시선 대비 전후 성분(forwardDot)을 잰다.
 *  - Walk 재생 속도 = 실제 속도 ÷ 클립 기준 보폭 속도(종별 실측, 월드 스케일 반영), 0.45~1.85 클램프.
 *  - 후퇴(forwardDot < -0.35): Walk 역재생(음수 timeScale). 옆걸음(|forwardDot| <= 0.35): 0.75~1.05 로 헛돌기 완화.
 *  - 비공격 이동 상태에서 정지(<0.15 m/s) → Idle, >0.30 m/s → Walk (히스테리시스). 공격·시전·돌진은 건드리지 않는다.
 *  - 한 프레임 4m 초과 급점프(순간이동·리스폰)는 속도 계산에서 제외.
 * 좌표계: 논리 시선 faceAng 의 전방 = (cos faceAng, sin faceAng). 3D 몸은 rotation.y = atan2(vx, vz) 이므로
 *  로컬 +Z 가 (sin yaw, cos yaw) = (cos faceAng, sin faceAng) → forwardDot = (dx·cos faceAng + dz·sin faceAng) / dist.
 */

import { currentActionWeight, fadeOutOtherActions, fadeInAction } from './soulslikeMotionAuto.js?v=v699';
export const FOOTSTEP_CFG = Object.freeze({
  minScale: 0.45, maxScale: 1.85,
  backDot: -0.35, sideDot: 0.35,
  sideMin: 0.75, sideMax: 1.05,
  idleBelow: 0.15, walkAbove: 0.30,
  teleportM: 4.0,
  emaRate: 10,
  fallbackRef: 2.2
});

/* Walk 클립 디딤(stance) 구간 발 속도 실측 — GLB 원본 단위/초, 좌·우 발 평균 (240Hz 샘플링).
 * 월드 기준 보폭 속도 = 이 값 × G.root 월드 스케일 × G.fitScale (씬 스케일). */
export const WALK_STANCE_LOCAL = Object.freeze({
  abyss_warden_midboss: 0.973, ash_gatekeeper_midboss: 1.010, bamboo_wailer_midboss: 4.287,
  bell_pagoda_midboss: 1.353, bloodmoon_archer_midboss: 3.360, bloodstone_priest_midboss: 1.251,
  bone_ferryman_midboss: 0.452, dokkaebi_boss: 3.129, dungeon_archive: 1.354,
  dungeon_furnace: 1.677, dungeon_trial_flame: 1.170, dungeon_trial_flash: 1.998,
  dungeon_trial_frost: 1.335, dungeon_trial_poison: 1.694, dungeon_trial_shadow: 6.521,
  dungeon_vault: 2.321, frost_monk_midboss: 1.204, gate_wraith_midboss: 1.510,
  gnarled_treant_midboss: 1.994, gumiho_boss: 1.204, imugi_king_boss: 0.995,
  jeoseung_boss: 0.531, oblivion_oar_midboss: 0.200, obsidian_general_midboss: 1.035
});
const ALIAS = Object.freeze({ boss: 'dokkaebi_boss', boss_act2: 'gumiho_boss', boss_act3: 'jeoseung_boss', boss_act4: 'imugi_king_boss' });
const LOOP_REPEAT = 2201;

function clampFs(v, a, b) { return v < a ? a : (v > b ? b : v); }

export function isBossGlbSpecies(sp) {
  return sp === 'boss' || sp === 'boss_act2' || sp === 'boss_act3' || sp === 'boss_act4'
    || (typeof sp === 'string' && (sp.endsWith('_boss') || sp.endsWith('_midboss') || sp.indexOf('dungeon_') === 0));
}

let _tmp = null;
export function bossRefWalkSpeed(G) {
  const local = WALK_STANCE_LOCAL[ALIAS[G.species] || G.species];
  if (!local || !G.root || !G.root.getWorldScale) return FOOTSTEP_CFG.fallbackRef;
  if (!_tmp) _tmp = G.root.scale.clone();
  const s = Math.abs(G.root.getWorldScale(_tmp).x) * (G.fitScale || 1);
  const ref = local * s;
  return ref > 0.05 ? ref : FOOTSTEP_CFG.fallbackRef;
}

/** 순수 계산: 이전 상태 + 이번 프레임 변위 → 다음 상태 */
export function stepFootstepSample(prev, dx, dz, dt, faceAng, refWalkSpeed) {
  const C = FOOTSTEP_CFG;
  const st = prev || { speed: 0, idle: false, forwardDot: 1 };
  if (!(dt > 0)) dt = 1 / 60;
  const dist = Math.hypot(dx, dz);
  const jump = dist > C.teleportM;
  const raw = jump ? st.speed : Math.min(dist / dt, 24);
  const speed = st.speed + (raw - st.speed) * (-Math.expm1(-dt * C.emaRate));
  let fdot = st.forwardDot;
  if (!jump && dist > 1e-5) fdot = (dx * Math.cos(faceAng) + dz * Math.sin(faceAng)) / dist;
  let idle = st.idle;
  if (speed < C.idleBelow) idle = true;
  else if (speed > C.walkAbove) idle = false;
  const ratio = speed / (refWalkSpeed > 0.05 ? refWalkSpeed : C.fallbackRef);
  let mode = 'forward';
  let ts = clampFs(ratio, C.minScale, C.maxScale);
  if (fdot < C.backDot) { mode = 'back'; ts = -ts; }
  else if (Math.abs(fdot) <= C.sideDot) { mode = 'side'; ts = clampFs(ratio, C.sideMin, C.sideMax); }
  return { speed: speed, forwardDot: fdot, idle: idle, timeScale: ts, mode: mode, jump: jump };
}

/** 비공격 기본 이동 상태인지 (resolver mode 'base' + state walk/idle). 공격·시전·돌진·경직은 false */
export function isBossLocomotionBase(H) {
  const p = H && H.bossMotion;
  if (H && H.burst === 'charge') return false;
  if (!p) return !!H && (H.st === 'boss:walk' || H.st === 'boss:idle') && !H.burst;
  return p.mode === 'base' && (p.state === 'walk' || p.state === 'idle');
}

function crossTo(G, name) {
  const to = G.actions[name];
  const prevW = currentActionWeight(to);
  fadeOutOtherActions(G.actions, to, 0.18);
  if (to.paused) to.paused = false;
  if (prevW < 0.999) to.reset();
  to.setEffectiveTimeScale(1);
  fadeInAction(to, 0.18, prevW);
  G.cur = name;
}

/** glbboss.tickBossGlb 가 mixer.update 전에 호출. 보스 GLB 에만 적용. */
export function applyBossFootstepSync(G, H, dt) {
  if (!G || !G.actions || !G.root || !isBossGlbSpecies(G.species)) return null;
  if (!_tmp) _tmp = G.root.scale.clone();
  const wp = G.root.getWorldPosition ? G.root.getWorldPosition(_tmp) : G.root.position;
  const px = wp.x, pz = wp.z;
  const F = G._fs || (G._fs = { px: px, pz: pz, init: false, s: null });
  const dx = F.init ? px - F.px : 0, dz = F.init ? pz - F.pz : 0;
  F.px = px; F.pz = pz; F.init = true;
  const faceAng = (H && typeof H.yaw === 'number') ? (Math.PI / 2 - H.yaw) : 0;
  const ref = bossRefWalkSpeed(G);
  const s = F.s = stepFootstepSample(F.s, dx, dz, dt, faceAng, ref);
  const loco = isBossLocomotionBase(H);
  G._fsIdleHold = loco && s.idle;
  const walk = G.actions.walk;

  /* 비공격 정지 → Idle (히스테리시스). 공격 중에는 절대 Idle 로 바꾸지 않는다. */
  if (loco && G.cur !== 'death' && !(G.lockT > 0) && !(G._recoverHoldT > 0)) {
    if (s.idle && G.cur === 'walk' && G.actions.idle) crossTo(G, 'idle');
    else if (!s.idle && G.cur === 'idle' && walk && H.bossMotion && H.bossMotion.state === 'walk') crossTo(G, 'walk');
  }

  if (walk) {
    if (G.cur === 'walk') {
      walk.setEffectiveTimeScale(s.timeScale);
      if (s.timeScale < 0 && (walk.loop !== LOOP_REPEAT || walk.time <= 0)) {
        const d = walk.getClip().duration || 1;
        if (walk.time <= 1e-4) walk.time = d - 1e-3;
      }
    } else if (walk.getEffectiveTimeScale() < 0) {
      walk.setEffectiveTimeScale(1); /* 음수 timeScale 누수 금지 */
    }
  }
  const cur = G.actions[G.cur];
  if (cur && G.cur !== 'walk' && cur.getEffectiveTimeScale() < 0) cur.setEffectiveTimeScale(1);
  G._footSync = {
    speed: +s.speed.toFixed(3), forwardDot: +s.forwardDot.toFixed(3), mode: s.mode, idle: s.idle, loco: loco,
    ref: +ref.toFixed(3), clip: G.cur, timeScale: cur ? +cur.getEffectiveTimeScale().toFixed(3) : null
  };
  return G._footSync;
}
