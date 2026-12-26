export const HITSTOP_TIERS = Object.freeze({
  normalMin: 0.035,
  normalMax: 0.050,
  heavyMin: 0.065,
  heavyMax: 0.095,
  queuedCap: 0.052,
  maxCap: 0.095,
});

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
  const dur = 0.040 + (isBackstab ? 0.007 : 0);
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
  const step = ((comboStep | 0) % 2 === 0) ? 2 : 1;
  if (shape === 'vline' || shape === 'z' || shape === 'bolt') {
    const s = step === 2 ? -1 : 1;
    return {
      clipKey: step === 2 ? 'slash2' : 'slash',
      side: s,
      tiltY: 0.52,
      roll0: -0.46 * s,
      roll1: 0.42 * s,
      arcLift: 0.86,
      bowMul: 0.28,
      widthMul: 1.04,
      startTimeOffset: 0.085,
      height: 1.06,
      lenMul: lenK,
    };
  }
  if (shape === 'vee' || shape === 'arc') {
    const s = step === 2 ? -1 : 1;
    return {
      clipKey: step === 2 ? 'slash2' : 'slash',
      side: s,
      tiltY: 0.42,
      roll0: -0.38 * s,
      roll1: 0.46 * s,
      arcLift: 0.78,
      bowMul: 0.32,
      widthMul: 1.10,
      startTimeOffset: 0.075,
      height: 1.02,
      lenMul: lenK,
    };
  }
  const s = step === 2 ? -1 : 1;
  return {
    clipKey: step === 2 ? 'slash2' : 'slash',
    side: s,
    tiltY: step === 2 ? -0.28 : 0.36,
    roll0: -0.34 * s,
    roll1: 0.42 * s,
    arcLift: 0.72,
    bowMul: 0.29,
    widthMul: 1.0,
    startTimeOffset: 0.08,
    height: 1.02,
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
