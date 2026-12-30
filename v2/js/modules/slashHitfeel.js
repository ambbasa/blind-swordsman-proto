export const HITSTOP_TIERS = Object.freeze({
  normalMin: 0.060,
  normalMax: 0.080,
  heavyMin: 0.065,
  heavyMax: 0.095,
  queuedCap: 0.055,
  maxCap: 0.095,
});

export const KILL_IMPACT_CONFIG = Object.freeze({
  slowMoDur: 0.07,
  slowMoScale: 0.28,
  inkSplatterSlots: 12,
  hitFlashDur: 0.036,
});

export function applyKillSlowMo(S, reducedMotion = false) {
  if (!S || reducedMotion) return false;
  S.slowMul = Math.min(S.slowMul > 0 ? S.slowMul : 1, KILL_IMPACT_CONFIG.slowMoScale);
  S.slowMulT = Math.max(S.slowMulT || 0, KILL_IMPACT_CONFIG.slowMoDur);
  return true;
}

export function resolveHitstopDuration(opts = {}) {
  const isBoss = !!opts.isBoss;
  const isKill = !!opts.isKill;
  const isElite = !!opts.isElite;
  const isWeak = !!opts.isWeak;
  const isCombo3 = !!opts.isCombo3;
  const isBackstab = !!opts.isBackstab;
  const multi = Math.max(1, (opts.multiHitCount | 0) || 1);
  const isHeavy = isBoss || isKill || isElite || isWeak || isCombo3 || multi >= 2;
  if (isHeavy) {
    let dur = 0.068;
    if (isBoss) dur += 0.010;
    if (isKill) dur += 0.008;
    if (multi >= 2) dur += Math.min(0.012, (multi - 1) * 0.006);
    if (isWeak || isCombo3) dur += 0.008;
    if (isBackstab) dur += 0.006;
    return Math.max(HITSTOP_TIERS.heavyMin, Math.min(HITSTOP_TIERS.heavyMax, dur));
  }
  const dur = 0.060 + (isBackstab ? 0.007 : 0) + (opts.isCrit ? 0.020 : 0);
  return Math.max(HITSTOP_TIERS.normalMin, Math.min(HITSTOP_TIERS.normalMax, dur));
}

export function evalSlashPopDecay(ageSec, durSec = 0.48) {
  const dur = Math.max(0.35, Math.min(0.70, Number(durSec) || 0.48));
  const age = Math.max(0, Number(ageSec) || 0);
  const progress = Math.min(1, age / dur);
  const popPeakT = 0.036;
  let popGain;
  if (age <= popPeakT) {
    const k = age / popPeakT;
    popGain = 0.68 + 0.32 * (1 - (1 - k) * (1 - k));
  } else {
    const tail = Math.min(1, (age - popPeakT) / Math.max(0.01, dur - popPeakT));
    popGain = Math.pow(1 - tail, 1.35);
  }
  const coreGain = age <= popPeakT
    ? popGain
    : Math.pow(Math.max(0, 1 - (age - popPeakT) / Math.max(0.01, dur * 0.46)), 1.65);
  const smokeDissolve = Math.max(0, Math.min(1, (progress - 0.18) / 0.82));
  const ringEase = 1 - Math.pow(1 - progress, 3.0);
  return { progress, popGain, coreGain, smokeDissolve, ringEase };
}

export function resolveContrastingSparkHex(slashHex) {
  const hex = (Number(slashHex) || 0x38f2be) & 0xffffff;
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  if (r > 200 && g < 120) return 0xfff0a6;
  if (r > 210 && g > 175 && b < 130) return 0xfff4cc;
  if (b > 170 || g > 170) return 0xffc852;
  return 0xffd268;
}

export function resolveSlashSyncProfile(shape, comboStep = 1, dashLen = 4.0) {
  const lenK = Math.max(0.75, Math.min(1.25, (Number(dashLen) || 4.0) / 4.2));
  const rawStep = Math.max(1, comboStep | 0);
  const step = ((rawStep - 1) % 3) + 1;
  const s = step === 2 ? -1 : 1;
  const isFinisher = step === 3;
  const isVert = shape === 'vline' || shape === 'z' || shape === 'bolt';
  const isArc = shape === 'vee' || shape === 'arc';
  const baseTilt = isVert
    ? (step === 2 ? 0.68 : (isFinisher ? 0.56 : 0.62))
    : (isArc ? (step === 2 ? 0.58 : (isFinisher ? 0.34 : 0.42)) : (step === 2 ? 0.56 : (isFinisher ? 0.24 : 0.14)));
  const rollAmp = step === 2 ? 0.50 : (isFinisher ? 0.36 : (isVert ? 0.46 : 0.20));
  return {
    comboIndex: step,
    clipKey: step === 3 ? 'slash3' : (step === 2 ? 'slash2' : 'slash'),
    side: s,
    tiltY: baseTilt,
    roll0: -rollAmp * s,
    roll1: (rollAmp + 0.06) * s,
    arcLift: isVert ? 0.88 : (isArc ? 0.78 : (isFinisher ? 0.80 : 0.68)),
    bowMul: isFinisher ? 0.36 : (isArc ? 0.32 : 0.28),
    widthMul: (isVert ? 1.04 : (isArc ? 1.10 : 1.0)) * (isFinisher ? 1.24 : (step === 2 ? 1.06 : 1.0)),
    radiusMul: isFinisher ? 1.20 : (step === 2 ? 1.05 : 1.0),
    sweepRad: isFinisher ? 2.92 : (step === 2 ? 2.48 : 2.38),
    doubleLightning: isFinisher,
    lingerDur: isFinisher ? 0.50 : (step === 2 ? 0.46 : 0.44),
    extraSmoke: isFinisher ? 3 : 0,
    startTimeOffset: isVert ? 0.085 : 0.078,
    height: isVert ? 1.06 : 1.02,
    lenMul: lenK,
  };
}

export function evalForwardCrescentFrame(from, to, opts = {}) {
  const dx = (to.x || 0) - (from.x || 0);
  const dz = (to.z || 0) - (from.z || 0);
  const len = Math.max(0.8, Math.hypot(dx, dz));
  const ux = dx / len;
  const uz = dz / len;
  const forwardAng = Math.atan2(dz, dx);
  const sideSign = opts.side != null ? (opts.side >= 0 ? 1 : -1) : 1;
  const sweepRad = opts.sweepRad != null ? opts.sweepRad : (opts.isBoss ? 2.58 : 2.46);
  const a0 = forwardAng - sideSign * (sweepRad * 0.5);
  const a1 = forwardAng + sideSign * (sweepRad * 0.5);
  const pivotBack = opts.pivotBack != null ? opts.pivotBack : (opts.isBoss ? 0.55 : 0.42);
  const pivotX = (to.x || 0) - ux * pivotBack;
  const pivotZ = (to.z || 0) - uz * pivotBack;
  const midAng = (a0 + a1) * 0.5;
  return {
    ux, uz, len, forwardAng, sideSign, sweepRad, a0, a1,
    pivotX, pivotZ,
    midDirX: Math.cos(midAng),
    midDirZ: Math.sin(midAng),
  };
}
