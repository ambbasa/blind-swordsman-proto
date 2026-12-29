/* v2/js/modules/dashCharge.js — v691 스와이프 홀드 발도 차징(Draw-Charge) 순수 모듈
 *  - 빠른 스와이프(<0.35s)는 기존 일섬과 100% 동일 (dmgMul 1.0, 추가 기력 소모 없음)
 *  - 1단계(0.35s~): ×1.25 (백광) / 2단계(0.75s~): ×1.55 (황금 발도) / 오버홀드(1.50s~): ×0.90 (기합 흩어짐)
 *  - 홀드 0.25s 이후부터 기력이 초당 14씩 서서히 소모되며, 회복 지연도 유지되어 무지성 홀드를 방지한다.
 */
export const DASH_CHARGE_CFG = Object.freeze({
  drainStartSec: 0.25,
  drainPerSec: 10,
  tier1Sec: 0.35,
  tier1Mul: 1.25,
  tier2Sec: 0.75,
  tier2Mul: 1.55,
  overholdSec: 1.50,
  overholdMul: 0.90,
  tickMs: 50
});

/** 홀드 시간(초) → 차징 단계·배수·잉크 색상·표시 라벨 */
export function evalDashCharge(holdSec) {
  const t = Math.max(0, Number(holdSec) || 0);
  if (t >= DASH_CHARGE_CFG.overholdSec) {
    return { tier: -1, dmgMul: DASH_CHARGE_CFG.overholdMul, overhold: true, holdSec: t, color: '#c84b3b', label: '흩어짐' };
  }
  if (t >= DASH_CHARGE_CFG.tier2Sec) {
    return { tier: 2, dmgMul: DASH_CHARGE_CFG.tier2Mul, overhold: false, holdSec: t, color: '#ffd86b', label: '발도!' };
  }
  if (t >= DASH_CHARGE_CFG.tier1Sec) {
    return { tier: 1, dmgMul: DASH_CHARGE_CFG.tier1Mul, overhold: false, holdSec: t, color: '#f5f2e6', label: '일합!' };
  }
  return { tier: 0, dmgMul: 1.0, overhold: false, holdSec: t, color: '#c8a662', label: '' };
}

/** 차징 유지 중 기력 소모 (빠른 스와이프 < 0.25s 는 소모 없음) */
export function stepDashChargeStamina(S, dt, holdSec) {
  const h = holdSec || 0;
  if (!S || !(dt > 0) || h < DASH_CHARGE_CFG.drainStartSec || h >= DASH_CHARGE_CFG.overholdSec) return false;
  if (S.stamina == null) S.stamina = S.staminaMax || 100;
  if (S.stamina <= 0) return false; /* v691: 기력 0에서 staminaDelay 무한 리셋 방지 */
  const drain = DASH_CHARGE_CFG.drainPerSec * dt;
  S.stamina = Math.max(0, S.stamina - drain);
  S.staminaDelay = Math.max(S.staminaDelay || 0, 0.32);
  if (S.stamina < 24) S.staminaExhaustFlash = Math.max(S.staminaExhaustFlash || 0, 0.18);
  return true;
}
