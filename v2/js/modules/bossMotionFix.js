/* v2/js/modules/bossMotionFix.js
 * 보스 순간이동 제거: 패턴 좌표 스냅을 짧은 보간 대시(글라이드)로 바꾸고,
 * 보스 밀착 시 겹침 해소는 보스가 아니라 주인공을 프레임당 제한된 거리만큼 밀어낸다.
 */

export const BOSS_GLIDE = Object.freeze({ backstep: 0.22, dash: 0.2, ambush: 0.18, phase3: 0.21 });
export const BOSS_CONTACT_SEP = Object.freeze({ speed: 4.2, maxStep: 0.09 });

export function separateHeroFromBoss(hero, boss, d, dt) {
  if (!hero || !boss) return 0;
  const want = Math.max(1.2, (boss.r || 1) + 0.65);
  const dist = d > 1e-4 ? d : 0;
  const gap = want - dist;
  if (gap <= 0) return 0;
  let nx = 1, nz = 0;
  if (dist > 1e-4) { nx = (hero.x - boss.x) / dist; nz = (hero.z - boss.z) / dist; }
  const step = Math.min(gap, BOSS_CONTACT_SEP.maxStep, BOSS_CONTACT_SEP.speed * Math.max(0, dt || 0));
  hero.x += nx * step;
  hero.z += nz * step;
  return step;
}

export function beginBossGlide(z, to, dur, onArrive) {
  if (!z || !to) return;
  const prev = z._glide;
  if (prev && prev.onArrive) { const fn = prev.onArrive; prev.onArrive = null; fn(); }
  z._glide = {
    fx: z.x, fz: z.z,
    tx: to.x, tz: to.z,
    t: 0,
    dur: Math.max(0.1, dur || BOSS_GLIDE.dash),
    onArrive: onArrive || null
  };
}

export function isBossGliding(z) {
  return !!(z && z._glide);
}

export function stepBossGlide(rt, z, dt) {
  const g = z && z._glide;
  if (!g) return false;
  g.t += Math.max(0, dt || 0);
  const u = Math.min(1, g.t / g.dur);
  const e = 1 - (1 - u) * (1 - u);
  z.x = g.fx + (g.tx - g.fx) * e;
  z.z = g.fz + (g.tz - g.fz) * e;
  if (rt && rt.placeGroup && z.obj) rt.placeGroup(z.obj, z.x, z.z);
  if (u >= 1) {
    z.x = g.tx; z.z = g.tz;
    z._glide = null;
    if (g.onArrive) { const fn = g.onArrive; g.onArrive = null; fn(); }
  }
  return true;
}
