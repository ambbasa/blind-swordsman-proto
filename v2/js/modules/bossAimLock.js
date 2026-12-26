/* v2/js/modules/bossAimLock.js — v631 B8: 다단공격 재조준 잠금.
   다음 타격 hitAt 의 0.25초 전까지는 플레이어 방향을 계속 추적해 기록하고,
   타격 직전 0.25초 구간에서는 마지막으로 기록한 방향을 고정한다. */
export const AIM_LOCK_LEAD = 0.25;

export function heroAimFrom(z, hero) {
  return Math.atan2((hero.z || 0) - (z.z || 0), (hero.x || 0) - (z.x || 0));
}

export function sampleLockedAim(store, slot, t, hitAt, z, hero) {
  if (!store || !z || !hero) return null;
  const key = '_aimLk' + slot;
  if (store[key] == null || t < hitAt - AIM_LOCK_LEAD) store[key] = heroAimFrom(z, hero);
  return store[key];
}

export function lockedAimOr(store, slot, fallback) {
  const v = store ? store['_aimLk' + slot] : null;
  return v == null ? fallback : v;
}
