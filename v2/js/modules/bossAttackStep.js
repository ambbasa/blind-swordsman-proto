/* v2/js/modules/bossAttackStep.js — v657 Atom 3: 보스 평타 전진 스텝 (제자리 휘두르기 제거)
 *  - 대상: 일반 근접 평타 state 'melee' (연속 평타 2회 각각의 스윙, 영약 응징 금빛 평타 포함). 원거리 평타(melee.ranged)는 0m.
 *  - 제외: 자체 이동이 있는 돌진(charge/mimicCharge)·sweep/slam(소울 리듬 stepHunterRootMotion 1.5m)·시그니처 글라이드·leap·teleport → 이중 이동 방지
 *  - 방향: 스텝 시작 시점의 논리 시선 z.faceAng 를 잠가 그 방향으로만 직진(실시간 플레이어 유도 없음). 회전은 bossTurnRate(Atom 2)가 그대로 관리
 *  - 구간: 스윙 시작(tell-0.22, 모션 strike 시작) → 타격(tell). ease-out(초반 빠르게, 끝에서 감속)
 *  - 거리: 아키타입 값과 "플레이어까지 거리 − 보스 반경 − 0.6m" 중 작은 값(기존 소울 리듬 규칙). 경계·기물·기둥은 기존 clamp 규칙
 */
import { bossTurnArchetype } from './bossTurnRate.js?v=v719';

/* 기획서 §3.1 평타 전진 스텝(m): 중갑 1.8 / 검객 1.4 / 술사 0.6 / 괴수 2.2 */
export const BOSS_ATTACK_STEP = Object.freeze({
  heavy: Object.freeze({ dist: 1.8 }),
  duelist: Object.freeze({ dist: 1.4 }),
  caster: Object.freeze({ dist: 0.6 }),
  beast: Object.freeze({ dist: 2.2 })
});
const SWING_LEAD = 0.22; /* bossMotionResolver: 평타 스윙(strike) 시작 = tell - 0.22 */
const GAP = 0.6;

export function easeOutStep(u) {
  const k = 1 - Math.max(0, Math.min(1, u || 0));
  return 1 - k * k * k;
}

export function bossAttackStepDist(z) {
  if (z && z.melee && z.melee._taeLungeMaxM > 0) return z.melee._taeLungeMaxM;
  const a = bossTurnArchetype(z);
  return (BOSS_ATTACK_STEP[a] || BOSS_ATTACK_STEP.heavy).dist;
}

export function bossAttackStepWindow(m) {
  const tell = (m && m.tell) || 0.42;
  return { start: Math.max(0.05, tell - SWING_LEAD), end: tell };
}

function stopped(z) {
  const st = z.state;
  return !z.alive || (z.hp != null && z.hp <= 0.001) || (z.stun || 0) > 0 || (z.frozen || 0) > 0 || st === 'stun' || st === 'groggy' || st === 'execution';
}

function clampStep(rt, z, x, zz) {
  let p = (rt.clipBound && rt.clipBound({ x: x, z: zz })) || { x: x, z: zz };
  if (rt.resolvePropCollision) p = rt.resolvePropCollision(p.x, p.z, z.r || 1.2) || p;
  const zs = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < zs.length; i++) {
    const q = zs[i];
    if (!q || !q.alive || !q.isPillar) continue;
    const minD = (q.r || 0.8) + (z.r || 1.2);
    const dx = p.x - q.x, dz = p.z - q.z;
    const d = Math.hypot(dx, dz);
    if (d < minD) p = d > 1e-4 ? { x: q.x + dx / d * minD, z: q.z + dz / d * minD } : { x: q.x + minD, z: q.z };
  }
  if (rt.clampPointToArena) p = rt.clampPointToArena(p.x, p.z, 1.2) || p;
  return p;
}

/** stepBoss 첫머리에서 매 프레임 호출. 평타가 아니면 기록을 비우고 즉시 반환. */
export function stepBossAttackStep(rt, z) {
  if (!z || !rt) return 0;
  const m = z.melee;
  if (z.state !== 'melee' || !m) { if (z._atkStep) z._atkStep = null; return 0; }
  if (m.ranged || z._glide || z.signature) return 0;
  let s = z._atkStep;
  if (s && s.m !== m) s = z._atkStep = null;
  if (s && s.cancelled) return 0;
  const t = z.stateT || 0;
  if (stopped(z) || (m.hit && t < (m.tell || 0.42) - 1e-6)) { /* 경직·그로기·사망, 패링으로 끊긴 평타 */
    if (s) s.cancelled = true;
    return 0;
  }
  const w = bossAttackStepWindow(m);
  if (t < w.start) return 0;
  const hero = rt.S && rt.S.hero;
  if (!s) {
    if (m.hit || t >= w.end) return 0; /* 타격 이후(후속 동작)에는 새로 시작하지 않는다 */
    const a = Number.isFinite(z.faceAng) ? z.faceAng : (m.aimA || 0);
    const d = hero ? Math.hypot(hero.x - z.x, hero.z - z.z) : 99;
    const dist = Math.max(0, Math.min(bossAttackStepDist(z), d - (z.r || 1.2) - GAP));
    s = z._atkStep = { m: m, dx: Math.cos(a), dz: Math.sin(a), ang: a, dist: dist, u: 0, moved: 0, x0: z.x, z0: z.z };
  }
  const prevU = s.u;
  s.u = Math.min(1, (t - w.start) / Math.max(0.01, w.end - w.start));
  let adv = (easeOutStep(s.u) - easeOutStep(prevU)) * s.dist;
  if (adv <= 1e-6) return 0;
  /* 플레이어가 진행 방향 앞에 있으면 최소 분리 거리(보스 반경 + 0.65) 안으로는 파고들지 않는다. 옆·뒤로 빠진 플레이어는 막지 않는다 */
  if (hero) {
    const hx = hero.x - z.x, hz = hero.z - z.z;
    const along = hx * s.dx + hz * s.dz;
    if (along > 0) {
      const minSep = Math.max(1.2, (z.r || 1.2) + 0.65);
      const lat2 = hx * hx + hz * hz - along * along;
      const allow = lat2 < minSep * minSep ? along - Math.sqrt(minSep * minSep - lat2) : along;
      adv = Math.max(0, Math.min(adv, allow));
      if (adv <= 1e-6) return 0;
    }
  }
  const px = z.x, pz = z.z;
  const p = clampStep(rt, z, z.x + s.dx * adv, z.z + s.dz * adv);
  z.x = p.x;
  z.z = p.z;
  const mv = Math.hypot(z.x - px, z.z - pz);
  s.moved += mv;
  return mv;
}
