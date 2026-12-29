import { takeLethalCounter } from './bossCombatP1.js?v=v664';
export const SOUL_A = Object.freeze({
  prep: 0.35,
  hold: 0.40,
  holdCombo3: 0.45,
  strike: 0.14,
  holdScale: 0.18,
  strikeScale: 1.45,
  gap2: 0.28,
  gap3: 0.18,
  recover2: 1.25,
  recover3: 1.50,
  singleRecoverMin: 0.65,
  stepDur: 0.16,
  stepDist: 1.5,
  recoverPoiseMul: 1.35,
  crackDur: 6.0,
  crackRadius: 4.6,
  crackScarLen: 6.4,
  glintPeakDur: 0.18,
  breathEvery: 0.32
});

export const HUNTER_COMBOS = Object.freeze({
  hunterCombo2: Object.freeze({ beats: Object.freeze(['sweep', 'slam']), gap: SOUL_A.gap2, recover: SOUL_A.recover2, minPhase: 1 }),
  hunterCombo3: Object.freeze({ beats: Object.freeze(['sweep', 'sweepRev', 'slam']), gap: SOUL_A.gap3, recover: SOUL_A.recover3, minPhase: 2 })
});

const SOUL_CHAPTER_BOSSES = Object.freeze({ 4: 1, 8: 1, 12: 1, 16: 1 });

function storyStageId(S) {
  if (!S || S.dailyDungeon) return 0;
  const st = S.stage;
  return (st && st.id != null) ? (st.id | 0) : (S.stageNo | 0);
}

/* v646: 윤회 장(17+)은 원본 장 번호로 정규화한다. 20·24·28·32 → 4·8·12·16 */
export function soulChapterOf(S) {
  const id = storyStageId(S);
  return id >= 1 ? ((id - 1) % 16) + 1 : 0;
}

export function isHunterPilot(S) {
  return !!SOUL_CHAPTER_BOSSES[soulChapterOf(S)];
}

/* v646: 스토리·윤회 모든 장 + 일일 비경에서 소울 리듬 활성 */
export function isSoulRhythm(S) {
  if (!S) return false;
  if (S.dailyDungeon) return true;
  return storyStageId(S) >= 1;
}

export function soulWindupDur(hold, teleMul) {
  return (SOUL_A.prep + hold + SOUL_A.strike) * (teleMul > 0 ? teleMul : 1);
}

export function soulCurvePhase(t, tele, hold) {
  const total = SOUL_A.prep + hold + SOUL_A.strike;
  const k = tele > 0 ? total / tele : 1;
  const u = Math.max(0, t || 0) * k;
  if (u < SOUL_A.prep) return 'prep';
  if (u < SOUL_A.prep + hold) return 'hold';
  return 'strike';
}

export function soulHoldOf(z) {
  return (z && z.soulHold) || SOUL_A.hold;
}

function windupOf(z) {
  if (z.state === 'sweepTele' && z.sweep && z.sweep.soul) return { t: z.stateT, tele: z.sweep.tele };
  if (z.state === 'slamTele' && z.slam && z.slam.soul) return { t: z.stateT, tele: z.slam.tele };
  if (z.state === 'telegraph' && z.soulCharge) return { t: z.stateT, tele: z.soulCharge.tele };
  if (z.state === 'dungeonGimmick' && z.dg && z.dg.soul) return { t: z.stateT, tele: z.dg.dur };
  return null;
}

export function applyHunterWindup(z, S, kind) {
  if (!isSoulRhythm(S)) return;
  const hold = (z.soulCombo === 'hunterCombo3' && kind === 'slam') ? SOUL_A.holdCombo3 : SOUL_A.hold;
  z.soulHold = hold;
  const tele = soulWindupDur(hold, z.teleMul || 1);
  if (kind === 'sweep' && z.sweep) { z.sweep.tele = tele; z.sweep.soul = true; }
  if (kind === 'slam' && z.slam) { z.slam.tele = tele; z.slam.soul = true; }
  if (kind === 'charge') z.soulCharge = { tele: tele };
  z._soulStep = null;
  return tele;
}

export function startHunterCombo(z, id) {
  z.soulCombo = id;
  z.soulBeat = 0;
}

function enterRecover(z, dur) {
  z.state = 'recover';
  z.stateT = 0;
  z.recoverDur = dur;
  z.stunT = 0;
  z.sweep = null;
  z.soulCombo = null;
  z.soulBeat = 0;
  z._soulStep = null;
  z._breathT = 0;
  z.leapY = 0;
}

export function hunterAttackEnded(z, S, kind, stunDur) {
  if (!isSoulRhythm(S)) return false;
  const combo = z.soulCombo && HUNTER_COMBOS[z.soulCombo];
  if (combo) {
    const next = combo.beats[z.soulBeat + 1];
    if (next) {
      z.soulBeat += 1;
      z.soulNext = next;
      z.state = 'comboGap';
      z.stateT = 0;
      z.gapDur = next === 'slam' && z.soulCombo === 'hunterCombo3' ? 0.06 : combo.gap;
      z.sweep = null;
      z._soulStep = null;
      return true;
    }
    enterRecover(z, combo.recover);
    return true;
  }
  enterRecover(z, Math.max(SOUL_A.singleRecoverMin, stunDur || 0));
  return true;
}

function clampBossStep(rt, z, x, zz) {
  let p = rt.clipBound({ x: x, z: zz });
  if (rt.resolvePropCollision) p = rt.resolvePropCollision(p.x, p.z, z.r || 1.2);
  const zs = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < zs.length; i++) {
    const q = zs[i];
    if (!q || !q.alive || !q.isPillar) continue;
    const minD = (q.r || 0.8) + (z.r || 1.2);
    const dx = p.x - q.x, dz = p.z - q.z;
    const d = Math.hypot(dx, dz);
    if (d < minD) {
      if (d > 1e-4) { p = { x: q.x + dx / d * minD, z: q.z + dz / d * minD }; }
      else { p = { x: q.x + minD, z: q.z }; }
    }
  }
  if (rt.clampPointToArena) p = rt.clampPointToArena(p.x, p.z, 1.2);
  return p;
}

export function stepHunterRootMotion(rt, z, dt) {
  const w = windupOf(z);
  if (!w || !(w.tele > 0) || z.state === 'dungeonGimmick') return;
  const stepWin = SOUL_A.stepDur * (w.tele / (SOUL_A.prep + soulHoldOf(z) + SOUL_A.strike));
  const start = w.tele - stepWin;
  if (w.t < start) return;
  const hero = rt.S && rt.S.hero;
  if (!hero) return;
  let s = z._soulStep;
  if (!s) {
    const dx = hero.x - z.x, dz = hero.z - z.z;
    const d = Math.hypot(dx, dz) || 1;
    const dist = Math.max(0, Math.min(SOUL_A.stepDist, d - (z.r || 1.2) - 0.6));
    s = z._soulStep = { x0: z.x, z0: z.z, dx: dx / d, dz: dz / d, dist: dist, u: 0 };
  }
  const prevU = s.u;
  s.u = Math.min(1, (w.t - start) / Math.max(0.01, stepWin));
  const ease = function (u) { return u * u * (3 - 2 * u); };
  const adv = (ease(s.u) - ease(prevU)) * s.dist;
  if (adv <= 0) return;
  const p = clampBossStep(rt, z, z.x + s.dx * adv, z.z + s.dz * adv);
  z.x = p.x;
  z.z = p.z;
}

function beginBeat(rt, z, beat, startSweep, startSlam, P) {
  z.soulNext = null;
  if (beat === 'slam') {
    startSlam(z, P.slam.tele * (z.teleMul || 1));
    applyHunterWindup(z, rt.S, 'slam');
    return;
  }
  startSweep(z);
  applyHunterWindup(z, rt.S, 'sweep');
  if (beat === 'sweepRev') {
    z.sweep.reverse = true;
    z.sweep.aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  }
}

export function stepHunterSoul(rt, z, dt, deps) {
  if (!isSoulRhythm(rt.S)) {
    if (z.state === 'recover' || z.state === 'comboGap') { z.state = 'walk'; z.stateT = 0; return true; }
    return null;
  }
  if (z.state === 'recover') {
    z._breathT = (z._breathT || 0) - dt;
    if (z._breathT <= 0) {
      z._breathT = SOUL_A.breathEvery;
      const v3 = rt.three && rt.three.vfx3d;
      if (v3 && v3.spawnSparks) {
        const a = z.faceAng || 0;
        const bx = z.x + Math.cos(a) * 0.9, bz = z.z + Math.sin(a) * 0.9;
        v3.spawnSparks(bx, bz, 5, { y: 1.7, color: 0xd8d2c8, speed: 0.45 });
        v3.spawnSparks(bx, bz, 3, { y: 0.25, color: 0xc8502a, speed: 0.7 });
      }
    }
    if (z.stateT > (z.recoverDur || SOUL_A.recover2)) { z.state = 'walk'; z.stateT = 0; z.recoverDur = 0; }
    return true;
  }
  if (z.state === 'comboGap') {
    if (z.stateT >= (z.gapDur || SOUL_A.gap2)) beginBeat(rt, z, z.soulNext, deps.startSweep, deps.startSlam, deps.P);
    return true;
  }
  stepHunterRootMotion(rt, z, dt);
  return null;
}

export function hunterChargeTelegraphDur(z, S, baseDur) {
  if (!isSoulRhythm(S)) { z.soulCharge = null; return baseDur; }
  if (!z.soulCharge) applyHunterWindup(z, S, 'charge', baseDur);
  return z.soulCharge.tele;
}

export function syncHunterSoulAnim(z, rt) {
  const H = z && z.obj && z.obj.userData && z.obj.userData.m3d;
  if (!H) return;
  const w = windupOf(z);
  if (w && w.tele > 0) {
    const phase = soulCurvePhase(w.t, w.tele, soulHoldOf(z));
    const hold = soulHoldOf(z);
    const total = SOUL_A.prep + hold + SOUL_A.strike;
    const u = Math.max(0, w.t) * (total / w.tele);
    const peak = phase === 'hold' && u >= SOUL_A.prep + hold - 0.10;
    H.soul = { phase: phase, recover: false, peak: peak };
    if (peak && !z._soulPeakHeard) {
      z._soulPeakHeard = true;
      if (rt && rt.audio && rt.audio.bossGlintTick) rt.audio.bossGlintTick();
    }
    if (phase === 'strike' && z._soulPhaseHeard !== 'strike') {
      if (rt && rt.audio && rt.audio.bossSwingWind) rt.audio.bossSwingWind(0.67);
    }
    z._soulPhaseHeard = phase;
    if (!peak && phase !== 'hold') z._soulPeakHeard = false;
    return;
  }
  if (z.state === 'recover') { H.soul = { phase: 'recover', recover: true, peak: false }; return; }
  H.soul = null;
}

export function hunterRecoverPoise(rt, z, n) {
  if (!z || z.state !== 'recover' || !isSoulRhythm(rt.S)) return n;
  if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '빈틈!', 'crit');
  return n * SOUL_A.recoverPoiseMul;
}

export function spawnHunterSlamCrack(rt, z) {
  if (!isSoulRhythm(rt.S)) return;
  const v3 = rt.three && rt.three.vfx3d;
  if (!v3) return;
  if (v3.spawnInkSplatter) v3.spawnInkSplatter(z.x, z.z, { radius: SOUL_A.crackRadius, colorHex: 0x2a0a0c, dur: SOUL_A.crackDur, stretch: 1.0 });
  if (v3.spawnBattleScar) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const off = SOUL_A.crackScarLen * 0.42;
      v3.spawnBattleScar(z.x + Math.cos(a) * off, z.z + Math.sin(a) * off, { rotY: a, length: SOUL_A.crackScarLen, width: 0.42, dur: SOUL_A.crackDur, colorHex: 0x4a1216 });
    }
  }
}

const SLIM_KEEP_STATES = Object.freeze({ groggy: 1, volleyTele: 1, soak: 1, shrink: 1 });
const SLIM_KEEP_MODES = Object.freeze({ parry: 1, break: 1 });
const HUNTER_COMBO_NAMES = Object.freeze({ hunterCombo2: '열화 2연참', hunterCombo3: '열화 3연참' });

export function slimRepeatBanner(info, z, S) {
  if (!info || !z) return info;
  if (SLIM_KEEP_STATES[z.state] || SLIM_KEEP_MODES[info.mode] || info.stateKey === 'groggy') return info;
  if ((z.teleBoost || 1) > 1 || (S && S.tutorial)) return info;
  info.minimal = true;
  if (z.soulCombo && HUNTER_COMBO_NAMES[z.soulCombo]) info.name = HUNTER_COMBO_NAMES[z.soulCombo];
  return info;
}

export function stepHunterPresence(rt, z, dt) {
  if (!z || !isSoulRhythm(rt.S)) return;
  const S = rt.S;
  const h = S.hero;
  const px = z._soulFootX;
  const pz = z._soulFootZ;
  z._soulFootX = z.x;
  z._soulFootZ = z.z;
  if (px == null || z.state !== 'walk' || !(dt > 0)) { z._soulStride = 0; return; }
  const moved = Math.hypot(z.x - px, z.z - pz);
  if (moved < 0.002 || moved > 1.5) return;
  z._soulStride = (z._soulStride || 0) + moved;
  if (z._soulStride < 0.85) return;
  z._soulStride = 0;
  const dist = h ? Math.hypot(z.x - h.x, z.z - h.z) : 8;
  if (rt.audio && rt.audio.bossFootstep) rt.audio.bossFootstep(dist);
  const reduced = rt.reducedMotion && rt.reducedMotion();
  if (reduced || (rt.a11yShake && rt.a11yShake())) return;
  const near = Math.max(0, Math.min(1, 1 - (dist - 2) / 12));
  if (near <= 0) return;
  S.shake = Math.max(S.shake || 0, 0.018 + 0.03 * near);
}

export function markSignatureSoul(z, S) {
  if (!z || !z.dg || !z.dg.isSig || !isSoulRhythm(S)) return;
  z.dg.soul = true;
  z.soulHold = SOUL_A.hold;
  z._soulPeakHeard = false;
  z._soulPhaseHeard = null;
}

export function signatureSoulEnded(z, S) {
  if (!isSoulRhythm(S)) return false;
  enterRecover(z, SOUL_A.recover2);
  return true;
}

export const ELITE_SOUL = Object.freeze({ recover: 1.1, recoverDmgMul: 1.35, recoverSpeedMul: 0.35 });

export function eliteSoulWindup(z, S, base) {
  if (!z || !z.elite || !isSoulRhythm(S)) return base;
  const dur = soulWindupDur(SOUL_A.hold, 1);
  z.atkTeleMax = dur;
  z.eliteRecoverT = 0;
  return dur;
}

export function eliteSoulPhase(z) {
  if (!z || !z.elite || !(z.atkTele > 0) || !(z.atkTeleMax > 0)) return null;
  const t = z.atkTeleMax - z.atkTele;
  const phase = soulCurvePhase(t, z.atkTeleMax, SOUL_A.hold);
  const total = SOUL_A.prep + SOUL_A.hold + SOUL_A.strike;
  const u = t * (total / z.atkTeleMax);
  return { phase: phase, peak: phase === 'hold' && u >= SOUL_A.prep + SOUL_A.hold - 0.10 };
}

export function eliteSoulAnimScale(z) {
  const p = eliteSoulPhase(z);
  if (!p) return 1;
  return p.phase === 'hold' ? SOUL_A.holdScale : (p.phase === 'strike' ? SOUL_A.strikeScale : 1);
}

export function eliteSoulAttackEnded(z) {
  if (!z || !z.elite || !(z.atkTeleMax > 0)) return;
  z.atkTeleMax = 0;
  z.eliteRecoverT = ELITE_SOUL.recover;
}

export function eliteSoulHitMul(rt, z) {
  if (!z || !z.elite || !(z.eliteRecoverT > 0)) return 1;
  if (rt && rt.spawnFloater) rt.spawnFloater(z.x, z.z, '빈틈!', 'crit');
  return ELITE_SOUL.recoverDmgMul;
}

export function tickEliteSoul(rt, z, dt, impact) {
  if (!z || !z.elite) return 1;
  if (z.eliteRecoverT > 0) z.eliteRecoverT = Math.max(0, z.eliteRecoverT - dt);
  if (impact) eliteSoulAttackEnded(z);
  const p = eliteSoulPhase(z);
  if (p && p.peak && !z._elitePeakLit) {
    z._elitePeakLit = true;
    const v3 = rt.three && rt.three.vfx3d;
    if (v3) v3.spawnSparks(z.x, z.z, 6, { y: 1.9, color: 0xfff1dc, speed: 1.6 });
    if (rt.audio && rt.audio.bossGlintTick) rt.audio.bossGlintTick();
  } else if (!p || !p.peak) z._elitePeakLit = false;
  return eliteSoulAnimScale(z);
}

export function soulHitBonus(rt, z, amount, why) {
  const blade = why === 'slash' || why === 'bang';
  const lethal = amount > 0 && blade ? takeLethalCounter(rt && rt.S, why) : null;
  return {
    dmg: (blade ? eliteSoulHitMul(rt, z) : 1) * (lethal ? lethal.dmgMul : 1),
    poise: lethal ? lethal.poiseMul : 1
  };
}

/* v654: 보스 시전 중 정면 맞일섬 튕겨냄 — 짧은 반동 + 소량 반사 피해 + 금속 튕김음 (0.45초 쿨다운) */
export function applyCastDeflect(rt, z) {
  if (!rt.S || !rt.S.hero || z._deflectCd > (rt.S.elapsed || 0)) return false;
  z._deflectCd = (rt.S.elapsed || 0) + 0.45;
  const hx = rt.S.hero.x - z.x, hz = rt.S.hero.z - z.z, hl = Math.hypot(hx, hz) || 1;
  rt.S.hero.x += (hx / hl) * 0.42;
  rt.S.hero.z += (hz / hl) * 0.42;
  if (rt.heroHurtForce) rt.heroHurtForce(3, '튕겨냄', { vuln: false });
  if (rt.audio && rt.audio.deflect) rt.audio.deflect();
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x + (hx / hl) * (z.r || 1.2), z.z + (hz / hl) * (z.r || 1.2), 8, { color: 0xfff1c8, speed: 8 });
  return true;
}
