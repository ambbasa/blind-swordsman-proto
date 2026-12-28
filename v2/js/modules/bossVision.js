/* v650: 보스 결전 진입 시 심안 시야 자동 개방 (잡몹 웨이브 시야는 기존 ringR 유지) */
export const BOSS_VISION_CONFIG = Object.freeze({
  openRadius: 8.4,
  openDur: 0.95,
  closeDur: 0.60,
  waveFogAmount: 0.90,
  bossFogAmount: 0.80
});

export function isBossVisionActive(S) {
  return !!(S && S.playing && S.boss && S.boss.alive && !S.boss.hidden);
}

export function stepBossVision(S, dt) {
  if (!S) return 0;
  const d = Math.max(0, dt || 0);
  const cur = Math.max(0, Math.min(1, S.bossVisionT || 0));
  if (isBossVisionActive(S)) {
    const next = Math.min(1, cur + d / BOSS_VISION_CONFIG.openDur);
    S.bossVisionT = next;
    return next;
  }
  if (cur > 0) {
    const next = Math.max(0, cur - d / BOSS_VISION_CONFIG.closeDur);
    S.bossVisionT = next;
    return next;
  }
  S.bossVisionT = 0;
  return 0;
}

export function bossVisionEase(t) {
  const c = Math.max(0, Math.min(1, t || 0));
  return 1 - Math.pow(1 - c, 3);
}

export function computeVisionRadius(S, baseRingR) {
  const base = Math.max(1.2, baseRingR || 3.92);
  const t = S ? (S.bossVisionT || 0) : 0;
  if (t <= 0) return base;
  const target = Math.max(base, BOSS_VISION_CONFIG.openRadius);
  return base + (target - base) * bossVisionEase(t);
}

export function computeVisionFogAmount(S, baseAmount) {
  const base = baseAmount != null ? baseAmount : BOSS_VISION_CONFIG.waveFogAmount;
  const t = S ? (S.bossVisionT || 0) : 0;
  if (t <= 0) return base;
  return base + (BOSS_VISION_CONFIG.bossFogAmount - base) * bossVisionEase(t);
}
