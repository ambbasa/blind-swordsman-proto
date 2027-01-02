/* v2/js/modules/bossTurnRate.js — v656 Atom 2: 보스 회전 속도 제한 (배후 잡기 성립)
 *  - 기획서 SIMAN_SOULSLIKE_BOSS_MOVEMENT_SPEC §3: 24종 → 4대 아키타입, 상태별 최대 회전 각속도(°/s)
 *  - 기존: 지수 보간 min(1, dt*7.5) (90° 오차 첫 순간 ≈675°/s) + 시전·평타 진입 즉시 스냅
 *  - 변경: 초당 최대 회전각 제한. 예비동작 후반(hold)·sweetOpen 이후·타격·돌진 = 잠금(0), recover = 느린 회전, groggy·stun = 잠금
 *  - 예외(의도된 스냅): 스폰 직후 첫 프레임(faceAng 없음), 순간이동급 위치 점프(한 프레임 3.5m 초과), 배후 급습 글라이드 착지 직후
 */
import { resolveBossAnim } from './bossMotionResolver.js?v=v716';

const D2R = Math.PI / 180;
export const BOSS_TURN_ARCHETYPE = Object.freeze({
  ash_gatekeeper_midboss: 'heavy', gate_wraith_midboss: 'heavy', dokkaebi_boss: 'heavy', bell_pagoda_midboss: 'heavy',
  obsidian_general_midboss: 'heavy', dungeon_vault: 'heavy', dungeon_furnace: 'heavy',
  bamboo_wailer_midboss: 'duelist', bloodstone_priest_midboss: 'duelist', jeoseung_boss: 'duelist', abyss_warden_midboss: 'duelist',
  dungeon_trial_flash: 'duelist', dungeon_trial_shadow: 'duelist',
  frost_monk_midboss: 'caster', gumiho_boss: 'caster', bloodmoon_archer_midboss: 'caster', oblivion_oar_midboss: 'caster',
  dungeon_archive: 'caster', dungeon_trial_flame: 'caster', dungeon_trial_frost: 'caster',
  gnarled_treant_midboss: 'beast', bone_ferryman_midboss: 'beast', imugi_king_boss: 'beast', dungeon_trial_poison: 'beast'
});
const ALIAS = Object.freeze({ boss: 'dokkaebi_boss', boss_act2: 'gumiho_boss', boss_act3: 'jeoseung_boss', boss_act4: 'imugi_king_boss' });
/* °/s: walk(접근·옆걸음 포함) / windup(예비동작 전반) / strike / recover / combo(검객 연계 2타 이후) */
export const BOSS_TURN_RATES = Object.freeze({
  heavy: Object.freeze({ walk: 70, windup: 35, strike: 0, recover: 25, combo: 0 }),
  duelist: Object.freeze({ walk: 150, windup: 80, strike: 0, recover: 60, combo: 25 }),
  caster: Object.freeze({ walk: 120, windup: 60, strike: 0, recover: 45, combo: 0 }),
  beast: Object.freeze({ walk: 100, windup: 50, strike: 0, recover: 40, combo: 0 })
});
const SNAP_JUMP_M = 3.5;

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** 프레임 독립 최단경로 회전. maxRateRadPerSec 0 이면 현재 각 유지. */
export function turnTowardAngle(current, target, maxRateRadPerSec, dt) {
  const d = wrapAngle(target - current);
  const step = Math.max(0, maxRateRadPerSec || 0) * Math.max(0, dt || 0);
  if (Math.abs(d) <= step) return wrapAngle(current + d);
  return wrapAngle(current + Math.sign(d) * step);
}

export function bossTurnKey(z) {
  const ud = z && z.obj && z.obj.userData;
  let k = (ud && ud.bossGlbKey) || ((ud && ud.poseSource && ud.poseSource.indexOf('glb_') === 0) ? ud.poseSource.slice(4) : '');
  if (!k && ud && ud.m3d && ud.m3d.glb && ud.m3d.glb.species) k = ud.m3d.glb.species;
  if (!k && z) k = z.bossGlbKey || z.glbKey || '';
  return ALIAS[k] || k;
}

export function bossTurnArchetype(z) {
  return BOSS_TURN_ARCHETYPE[bossTurnKey(z)] || 'heavy';
}

/** 회전 구간 분류: walk | windup | strike(잠금) | recover | lock(groggy·stun) */
export function bossTurnBand(z) {
  if (!z) return 'walk';
  const st = z.state || 'walk';
  if ((z.stun || 0) > 0 || (z.frozen || 0) > 0 || st === 'stun' || st === 'groggy' || st === 'execution' || st === 'seal' || st === 'sealing') return 'lock';
  if (st === 'recover') return 'recover';
  if (st === 'charge' || st === 'mimicCharge') return 'strike';
  if (st === 'walk') return 'walk';
  if (st === 'melee' && z.melee && z.melee._taeRotLocked) return 'strike';
  const plan = resolveBossAnim(z, true) || {};
  const g = z.dg;
  if (g && g.sweetOpen && plan.phase !== 'strike' && plan.phase !== 'follow') return 'strike';
  const ph = plan.phase;
  if (plan.mode === 'swing' || plan.mode === 'charge' || ph === 'hold' || ph === 'strike' || ph === 'follow') {
    if (z.soulCombo && (z.soulBeat | 0) >= 1) return 'combo';
    return 'strike';
  }
  if (plan.mode === 'wind' || plan.mode === 'cast' || plan.mode === 'gap') {
    /* sweetOpen 이 없는 시전은 진행 55% 이후를 시전 후반으로 보고 잠근다 */
    if (plan.mode === 'cast' && g && g.dur > 0 && !g.sweetAt && (z.stateT || 0) / g.dur >= 0.55) return 'strike';
    return 'windup';
  }
  if (plan.mode === 'recover') return 'recover';
  if (plan.mode === 'kneel') return 'lock';
  return 'walk';
}

export function bossTurnRateDeg(z) {
  const arch = bossTurnArchetype(z);
  const band = bossTurnBand(z);
  const tbl = BOSS_TURN_RATES[arch];
  const rate = band === 'lock' ? 0 : (tbl[band] != null ? tbl[band] : tbl.walk);
  if (z) { z._turnBand = band; z._turnArch = arch; z._turnRateDeg = rate; }
  return rate;
}

/** runLoop 용: 보스 논리 시선 z.faceAng 를 제한 회전으로 갱신한다. */
export function stepBossFacing(z, wantA, dt) {
  if (!z || !Number.isFinite(wantA)) return z ? z.faceAng : null;
  const step = Math.min(0.05, Math.max(0, dt || 0));
  const jump = z._turnPx != null ? Math.hypot(z.x - z._turnPx, z.z - z._turnPz) : 0;
  z._turnPx = z.x; z._turnPz = z.z;
  const amb = !!(z.dg && z.dg.ambushArrived);
  const ambushLanded = amb && !z._turnAmb;
  z._turnAmb = amb;
  if (z.faceAng == null || jump > SNAP_JUMP_M || ambushLanded) { z.faceAng = wrapAngle(wantA); return z.faceAng; }
  z.faceAng = turnTowardAngle(z.faceAng, wantA, bossTurnRateDeg(z) * D2R, step);
  return z.faceAng;
}
