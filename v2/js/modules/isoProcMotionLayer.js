/**
 * isoProcMotionLayer.js — High-angle / isometric procedural bone layers for Hero & Bosses.
 * Distilled from isometric-3d-game-craft (Ultora hill-climbing animation rules):
 * - Switch-gated per layer (window.__simanIsoProc / ISO_PROC_SWITCHES) for clean OFF vs ON A/B capture.
 * - Zero-GC (single cached _isoProcBones / _isoProcState / _isoProcMetrics per rig).
 * - Safe macro-silhouette bones only (Hips/Spine/Chest/Head/Arm/UpLeg) — never twists ForeArm/Hand.
 * - Fast release on action start, smooth blend-in during recovery; yields to active death/stagger states.
 */
import { BOSS_TURN_ARCHETYPE } from './bossTurnRate.js?v=v715';
import { clamp } from './mathUtil.js?v=v715';

export const ISO_PROC_SWITCHES = {
  enabled: true,
  heroIdle: true,
  heroIlseom: true,
  bossIdle: true,
  bossRun: true,
  bossAttack: true
};

if (typeof window !== 'undefined') {
  window.__simanIsoProc = ISO_PROC_SWITCHES;
}

const ARCHETYPE_PROFILES = Object.freeze({
  agile: Object.freeze({
    idleBreathRate: 2.35, idlePitch: 0.045, idleOpenYaw: 0.085, idleArmOut: 0.14, idleGuardPeriod: 3.0,
    runLean: 0.13, runHipDrop: 0.068, runRoll: 0.055, runArmSwing: 0.16, runLegLift: 0.14,
    atkCoilPitch: -0.14, atkCoilYaw: 0.22, atkArmRaise: -0.24, atkSnapPitch: 0.22, atkSnapYaw: -0.28, atkHipDrop: 0.075
  }),
  heavy: Object.freeze({
    idleBreathRate: 1.45, idlePitch: 0.060, idleOpenYaw: 0.065, idleArmOut: 0.17, idleGuardPeriod: 4.2,
    runLean: 0.16, runHipDrop: 0.078, runRoll: 0.085, runArmSwing: 0.13, runLegLift: 0.11,
    atkCoilPitch: -0.19, atkCoilYaw: 0.26, atkArmRaise: -0.30, atkSnapPitch: 0.28, atkSnapYaw: -0.32, atkHipDrop: 0.095
  }),
  beast: Object.freeze({
    idleBreathRate: 1.75, idlePitch: 0.068, idleOpenYaw: 0.075, idleArmOut: 0.18, idleGuardPeriod: 3.6,
    runLean: 0.18, runHipDrop: 0.082, runRoll: 0.095, runArmSwing: 0.15, runLegLift: 0.13,
    atkCoilPitch: -0.21, atkCoilYaw: 0.28, atkArmRaise: -0.32, atkSnapPitch: 0.30, atkSnapYaw: -0.34, atkHipDrop: 0.105
  }),
  caster: Object.freeze({
    idleBreathRate: 1.85, idlePitch: 0.042, idleOpenYaw: 0.090, idleArmOut: 0.15, idleGuardPeriod: 3.8,
    runLean: 0.10, runHipDrop: 0.048, runRoll: 0.045, runArmSwing: 0.11, runLegLift: 0.09,
    atkCoilPitch: -0.15, atkCoilYaw: 0.18, atkArmRaise: -0.26, atkSnapPitch: 0.20, atkSnapYaw: -0.22, atkHipDrop: 0.055
  })
});

function addRot(bone, rx, ry, rz) {
  if (!bone) return;
  if (rx) {
    if (typeof bone.rotateX === 'function') bone.rotateX(rx);
    else if (bone.rotation) bone.rotation.x += rx;
  }
  if (ry) {
    if (typeof bone.rotateY === 'function') bone.rotateY(ry);
    else if (bone.rotation) bone.rotation.y += ry;
  }
  if (rz) {
    if (typeof bone.rotateZ === 'function') bone.rotateZ(rz);
    else if (bone.rotation) bone.rotation.z += rz;
  }
}

function cacheIsoProcBones(G) {
  if (G._isoProcBones) return G._isoProcBones;
  const b = {
    hips: null, spine: null, chest: null, head: null,
    armR: null, armL: null, upLegL: null, upLegR: null
  };
  if (G && G.root && typeof G.root.traverse === 'function') {
    G.root.traverse(function (o) {
      if (!o || !o.isBone) return;
      const n = String(o.name || '');
      if (!b.hips && /hips|pelvis/i.test(n)) b.hips = o;
      else if (!b.chest && /spine2|chest|upperchest/i.test(n)) b.chest = o;
      else if (!b.spine && /spine1|spine/i.test(n)) b.spine = o;
      else if (!b.head && /head/i.test(n) && !/end|top/i.test(n)) b.head = o;
      else if (!b.armR && /(right|r_?)arm$/i.test(n) && !/fore/i.test(n)) b.armR = o;
      else if (!b.armL && /(left|l_?)arm$/i.test(n) && !/fore/i.test(n)) b.armL = o;
      else if (!b.upLegL && /(left|l_?)upleg/i.test(n)) b.upLegL = o;
      else if (!b.upLegR && /(right|r_?)upleg/i.test(n)) b.upLegR = o;
    });
  }
  G._isoProcBones = b;
  return b;
}

function ensureState(G) {
  return G._isoProcState || (G._isoProcState = {
    t: 0,
    idleW: 0,
    runW: 0,
    atkW: 0,
    hipYApplied: 0,
    baseFitY: null,
    prevPhase: 'none'
  });
}

function recordMetrics(G, mode, hipDropM, spinePitch, spineYaw, armROut, weight) {
  const m = G._isoProcMetrics || (G._isoProcMetrics = {
    mode: 'off', hipDropM: 0, spinePitchRad: 0, spineYawRad: 0, armROutRad: 0, weight: 0
  });
  m.mode = mode;
  m.hipDropM = hipDropM;
  m.spinePitchRad = spinePitch;
  m.spineYawRad = spineYaw;
  m.armROutRad = armROut;
  m.weight = weight;
  return m;
}

function applyFitHipDrop(G, st, dropM) {
  if (!G || !G.fit || !G.fit.position) return;
  if (st.baseFitY === null) st.baseFitY = G.fit.position.y;
  // Remove previous frame's procedural hip offset before applying new one (idempotent & switch-safe)
  const cleanY = G.fit.position.y - st.hipYApplied;
  G.fit.position.y = cleanY - dropM;
  st.hipYApplied = -dropM;
}

/**
 * Hero procedural motion layer (call right after G.mixer.update(dt) & loco/upper-body bones).
 * - Idle: combat-ready stance (chest open to high-angle cam, dao held outside torso, breathing, periodic guard reset).
 * - Ilseom / Slash: 3-phase high-angle weight curve (deep anticipation drop -> explosive strike -> grounded zanshin hold).
 */
export function applyHeroIsoProcLayer(G, H, dt) {
  if (!G || !G.root) return false;
  const st = ensureState(G);
  const d = clamp(dt || 0.016, 0.001, 0.05);
  st.t += d;

  if (!ISO_PROC_SWITCHES.enabled) {
    applyFitHipDrop(G, st, 0);
    recordMetrics(G, 'off', 0, 0, 0, 0, 0);
    return false;
  }

  const bones = cacheIsoProcBones(G);
  if (!bones.spine && !bones.chest && !bones.armR) return false;

  const isIdle = G.cur === 'idle' && !(H && H.wasDash) && !(H && H.burst === 'slash');
  const isSlash = (G.cur === 'slash' || G.cur === 'slash2' || G.cur === 'slash3') || !!(H && H.wasDash);
  const isIlseom = (G.cur === 'slash3') || !!(H && H.wasDash) || !!(H && H.ilseomActive);

  // Fast release when entering combat action, smooth blend-in when settling into idle
  const wantIdle = (ISO_PROC_SWITCHES.heroIdle && isIdle) ? 1 : 0;
  const wantAtk = (ISO_PROC_SWITCHES.heroIlseom && isSlash) ? 1 : 0;
  st.idleW += (wantIdle - st.idleW) * Math.min(1, d * (wantIdle ? 4.8 : 16.0));
  st.atkW += (wantAtk - st.atkW) * Math.min(1, d * (wantAtk ? 18.0 : 9.0));

  let spX = 0, spY = 0, spZ = 0;
  let chX = 0, chY = 0;
  let hdX = 0, hdY = 0;
  let armRX = 0, armRY = 0, armRZ = 0;
  let armLX = 0, armLZ = 0;
  let legL = 0, legR = 0;
  let hipDrop = 0;
  let mode = 'neutral';

  // 1. Hero Combat-Ready Idle Layer (tricks/animation.md: Make the idle stance look ready)
  if (st.idleW > 0.005) {
    mode = 'hero_idle';
    const w = st.idleW;
    const breath = Math.sin(st.t * 2.15);
    const sway = Math.sin(st.t * 1.075);
    // Periodic subtle guard reset pulse every 3.2s
    const guardCycle = (st.t % 3.2) / 3.2;
    const guardReset = guardCycle < 0.22 ? Math.sin((guardCycle / 0.22) * Math.PI) : 0;

    // Low combat center of gravity + breathing hip micro-settle
    hipDrop += (0.028 + 0.006 * (0.5 - 0.5 * breath)) * w;
    // Open chest slightly toward isometric camera so silhouette reads cleanly
    spX += (0.055 + 0.022 * breath) * w;
    spY += (0.095 + 0.035 * sway + 0.05 * guardReset) * w;
    spZ += (0.025 * sway) * w;
    chY += (0.055 + 0.025 * guardReset) * w;
    chX += (0.018 * breath) * w;
    // Keep blindfolded head locked forward toward threat
    hdX += (-0.045 - 0.012 * breath) * w;
    hdY += (-0.11 - 0.03 * sway) * w;
    // Hold wide curved dao cleanly outside torso silhouette (0% torso overlap)
    armRX += (-0.16 - 0.05 * breath - 0.11 * guardReset) * w;
    armRY += (0.14 + 0.06 * guardReset) * w;
    armRZ += (-0.18 - 0.04 * sway) * w;
    // Off-hand balanced outward
    armLX += (0.08 + 0.03 * breath) * w;
    armLZ += (0.12 + 0.03 * sway) * w;
    // Grounded knee micro-bend matching hip drop
    legL += (-0.065 - 0.015 * sway) * w;
    legR += (-0.055 + 0.015 * sway) * w;
  }

  // 2. Hero Ilseom / Slash Weight Layer (deep anticipation -> explosive strike -> grounded zanshin hold)
  if (st.atkW > 0.005) {
    mode = isIlseom ? 'hero_ilseom' : 'hero_slash';
    const w = st.atkW;
    const amp = isIlseom ? 1.38 : 0.92;
    const act = G.actions && G.actions[G.cur];
    const clip = act && act.getClip ? act.getClip() : null;
    const dur = (clip && clip.duration > 0.05) ? clip.duration : 0.50;
    const u = act ? clamp(act.time / dur, 0, 1) : (H && H.wasDash ? 0.38 : 0.5);

    if (u < 0.28) {
      // Phase 1: Deep compressed anticipation (iaido/ilseom coil)
      const p = Math.sin((u / 0.28) * Math.PI * 0.5);
      hipDrop += 0.088 * p * amp * w;
      spX += 0.16 * p * amp * w;
      spY += 0.24 * p * amp * w;
      hdX += -0.12 * p * amp * w;
      hdY += -0.20 * p * amp * w;
      armRX += -0.22 * p * amp * w;
      armRY += 0.26 * p * amp * w;
      armRZ += -0.22 * p * amp * w;
      armLZ += 0.18 * p * amp * w;
      legL += -0.15 * p * amp * w;
      legR += -0.12 * p * amp * w;
    } else if (u < 0.58) {
      // Phase 2: Whip-fast strike burst (wide silhouette extension)
      const p = Math.sin(((u - 0.28) / 0.30) * Math.PI);
      hipDrop += 0.064 * p * amp * w;
      spX += 0.22 * p * amp * w;
      spY += -0.30 * p * amp * w;
      spZ += -0.09 * p * amp * w;
      hdX += -0.14 * p * amp * w;
      hdY += 0.22 * p * amp * w;
      armRX += 0.26 * p * amp * w;
      armRY += -0.28 * p * amp * w;
      armRZ += -0.26 * p * amp * w;
      armLX += -0.14 * p * amp * w;
      armLZ += 0.22 * p * amp * w;
      legL += -0.11 * p * amp * w;
      legR += 0.08 * p * amp * w;
    } else {
      // Phase 3: Grounded Zanshin finish hold (hips settled low under body, fades smoothly)
      const p = 1 - clamp((u - 0.58) / 0.42, 0, 1);
      const hold = p * p;
      hipDrop += 0.052 * hold * amp * w;
      spX += 0.11 * hold * amp * w;
      spY += -0.18 * hold * amp * w;
      hdY += 0.14 * hold * amp * w;
      armRX += 0.12 * hold * amp * w;
      armRZ += -0.18 * hold * amp * w;
      legL += -0.09 * hold * amp * w;
      legR += -0.07 * hold * amp * w;
    }
  }

  applyFitHipDrop(G, st, hipDrop);
  addRot(bones.spine, spX, spY, spZ);
  addRot(bones.chest, chX, chY, 0);
  addRot(bones.head, hdX, hdY, 0);
  addRot(bones.armR, armRX, armRY, armRZ);
  addRot(bones.armL, armLX, 0, armLZ);
  addRot(bones.upLegL, legL, 0, 0);
  addRot(bones.upLegR, legR, 0, 0);

  const wMax = Math.max(st.idleW, st.atkW);
  recordMetrics(G, mode, hipDrop, spX, spY, Math.abs(armRZ) + Math.abs(armRY), wMax);
  return wMax > 0.005;
}

/**
 * Boss procedural motion layer (call right after G.mixer.update(dt) & applyBossBoneExpression,
 * BEFORE applyBossTwoHandGripIk so off-hand weapon IK stays locked onto the moved weapon!).
 * - Idle: archetype-weighted menacing breath, open chest, weapon held clear of torso.
 * - Run/Walk: archetype-tuned forward lean + hip drop + heavy stomp weight (no cartoonish bounce on giants).
 * - Attack/Slam: Soulslike anticipation coil -> snap strike -> heavy grounded recovery.
 */
export function applyBossIsoProcLayer(G, H, dt) {
  if (!G || !G.root || G.cur === 'death' || G.cur === 'stagger') {
    if (G && G._isoProcState) applyFitHipDrop(G, G._isoProcState, 0);
    return false;
  }
  const st = ensureState(G);
  const d = clamp(dt || 0.016, 0.001, 0.05);
  st.t += d;

  if (!ISO_PROC_SWITCHES.enabled) {
    applyFitHipDrop(G, st, 0);
    recordMetrics(G, 'off', 0, 0, 0, 0, 0);
    return false;
  }

  const bones = cacheIsoProcBones(G);
  if (!bones.spine && !bones.chest && !bones.armR) return false;

  const arch = BOSS_TURN_ARCHETYPE[G.species] || 'heavy';
  const prof = ARCHETYPE_PROFILES[arch] || ARCHETYPE_PROFILES.heavy;

  const isAtk = G.cur === 'attack' || G.cur === 'slam' || !!(H && H.bossMotion && (H.bossMotion.phase === 'windup' || H.bossMotion.phase === 'active' || H.bossMotion.phase === 'recover'));
  const isRun = !isAtk && (G.cur === 'walk' || !!(G._footSync && G._footSync.loco && !G._footSync.idle));
  const isIdle = !isAtk && !isRun && G.cur === 'idle';

  const wantIdle = (ISO_PROC_SWITCHES.bossIdle && isIdle) ? 1 : 0;
  const wantRun  = (ISO_PROC_SWITCHES.bossRun  && isRun)  ? 1 : 0;
  const wantAtk  = (ISO_PROC_SWITCHES.bossAttack && isAtk) ? 1 : 0;

  st.idleW += (wantIdle - st.idleW) * Math.min(1, d * (wantIdle ? 4.2 : 12.0));
  st.runW  += (wantRun  - st.runW)  * Math.min(1, d * (wantRun  ? 7.5 : 10.0));
  st.atkW  += (wantAtk  - st.atkW)  * Math.min(1, d * (wantAtk  ? 14.0 : 8.0));

  let spX = 0, spY = 0, spZ = 0;
  let chX = 0, chY = 0;
  let hdX = 0, hdY = 0;
  let armRX = 0, armRY = 0, armRZ = 0;
  let armLX = 0, armLZ = 0;
  let legL = 0, legR = 0;
  let hipDrop = 0;
  let mode = 'neutral';

  // 1. Boss Menacing Combat-Ready Idle Layer
  if (st.idleW > 0.005) {
    mode = 'boss_idle';
    const w = st.idleW;
    const breath = Math.sin(st.t * prof.idleBreathRate);
    const sway = Math.sin(st.t * prof.idleBreathRate * 0.5);
    const period = prof.idleGuardPeriod;
    const cycle = (st.t % period) / period;
    const menaceShift = cycle < 0.25 ? Math.sin((cycle / 0.25) * Math.PI) : 0;

    hipDrop += (0.032 + 0.012 * (0.5 - 0.5 * breath)) * w;
    spX += (prof.idlePitch + 0.032 * breath) * w;
    spY += (prof.idleOpenYaw + 0.045 * sway + 0.06 * menaceShift) * w;
    spZ += (0.03 * sway) * w;
    chX += (0.025 * breath) * w;
    chY += (0.045 * menaceShift) * w;
    hdX += (-0.055 - 0.018 * breath) * w;
    hdY += (-0.08 - 0.035 * sway) * w;
    // Keep boss weapon arm clear of torso silhouette from high camera
    armRX += (-0.12 - 0.05 * breath - 0.10 * menaceShift) * w;
    armRZ += (-prof.idleArmOut - 0.04 * menaceShift) * w;
    armLZ += (0.10 + 0.03 * sway) * w;
  }

  // 2. Boss Run / Stalk Weight Layer (archetype-tuned lean, hip stomp & arm counterweight)
  if (st.runW > 0.005) {
    mode = 'boss_run';
    const w = st.runW;
    const walkAct = G.actions && G.actions.walk;
    const wClip = walkAct && walkAct.getClip ? walkAct.getClip() : null;
    const wDur = (wClip && wClip.duration > 0.05) ? wClip.duration : 1.0;
    const phase = walkAct ? ((((walkAct.time % wDur) + wDur) % wDur) / wDur) : ((st.t * 1.35) % 1);
    const tau = phase * Math.PI * 2;
    const stride = Math.sin(tau);
    // Double-frequency hip drop peaks on both left & right footfalls (heavy grounded stomp)
    const stomp = 0.5 - 0.5 * Math.cos(tau * 2);

    hipDrop += (prof.runHipDrop * stomp) * w;
    spX += (prof.runLean + 0.035 * stomp) * w;
    spY += (-0.085 * stride) * w;
    spZ += (prof.runRoll * stride) * w;
    hdX += (-prof.runLean * 0.65) * w;
    hdY += (0.06 * stride) * w;
    armRX += (prof.runArmSwing * stride) * w;
    armRZ += (-0.12) * w;
    armLX += (-prof.runArmSwing * stride) * w;
    armLZ += (0.10) * w;
    legL += (prof.runLegLift * Math.max(0, stride)) * w;
    legR += (prof.runLegLift * Math.max(0, -stride)) * w;
  }

  // 3. Boss Attack Weight Layer (Soulslike telegraph coil -> snap impact -> heavy grounded recovery)
  if (st.atkW > 0.005) {
    mode = 'boss_attack';
    const w = st.atkW;
    const isSlam = G.cur === 'slam';
    const slamBoost = isSlam ? 1.25 : 1.0;
    const bm = H && H.bossMotion;
    let phase = bm && bm.phase ? bm.phase : '';
    let u = 0;

    if (phase === 'windup' || phase === 'active' || phase === 'recover') {
      u = clamp(typeof bm.u === 'number' ? bm.u : 0.5, 0, 1);
    } else {
      const act = G.actions && G.actions[G.cur];
      const clip = act && act.getClip ? act.getClip() : null;
      const dur = (clip && clip.duration > 0.05) ? clip.duration : 0.9;
      const nu = act ? clamp(act.time / dur, 0, 1) : 0.5;
      if (nu < 0.42) { phase = 'windup'; u = nu / 0.42; }
      else if (nu < 0.68) { phase = 'active'; u = (nu - 0.42) / 0.26; }
      else { phase = 'recover'; u = (nu - 0.68) / 0.32; }
    }

    if (phase === 'windup') {
      // Deep loaded anticipation + slight high-tension tremor near peak delay
      const ease = Math.sin(u * Math.PI * 0.5);
      const tremor = (u > 0.65 && (arch === 'heavy' || arch === 'beast'))
        ? Math.sin(st.t * 42) * 0.014 * ((u - 0.65) / 0.35)
        : 0;
      hipDrop += (prof.atkHipDrop * 0.65 * ease) * slamBoost * w;
      spX += (prof.atkCoilPitch * ease + tremor) * slamBoost * w;
      spY += (prof.atkCoilYaw * ease) * slamBoost * w;
      chY += (prof.atkCoilYaw * 0.35 * ease) * slamBoost * w;
      hdX += (-prof.atkCoilPitch * 0.5 * ease) * w;
      hdY += (-prof.atkCoilYaw * 0.55 * ease) * w;
      armRX += (prof.atkArmRaise * ease) * slamBoost * w;
      armRZ += (-0.20 * ease) * slamBoost * w;
      legL += (-0.11 * ease) * w;
      legR += (-0.09 * ease) * w;
    } else if (phase === 'active') {
      // Explosive strike snap (faster than wind-up, full follow-through)
      const snap = Math.sin(u * Math.PI);
      hipDrop += (prof.atkHipDrop * snap) * slamBoost * w;
      spX += (prof.atkSnapPitch * snap) * slamBoost * w;
      spY += (prof.atkSnapYaw * snap) * slamBoost * w;
      spZ += (-0.09 * snap) * slamBoost * w;
      hdX += (-0.14 * snap) * w;
      hdY += (-prof.atkSnapYaw * 0.4 * snap) * w;
      armRX += (0.28 * snap) * slamBoost * w;
      armRY += (-0.22 * snap) * slamBoost * w;
      armRZ += (-0.18 * snap) * slamBoost * w;
      legL += (-0.14 * snap) * w;
      legR += (0.08 * snap) * w;
    } else {
      // Grounded heavy recovery (feet planted under hips, clear punish window)
      const settle = (1 - u) * (1 - u);
      const heave = Math.sin(st.t * 5.2) * 0.025 * settle;
      hipDrop += (prof.atkHipDrop * 0.55 * settle) * w;
      spX += (0.14 * settle + heave) * w;
      spY += (-0.12 * settle) * w;
      hdX += (0.08 * settle) * w;
      armRX += (0.10 * settle) * w;
      armRZ += (-0.12 * settle) * w;
      legL += (-0.08 * settle) * w;
      legR += (-0.08 * settle) * w;
    }
  }

  applyFitHipDrop(G, st, hipDrop);
  addRot(bones.spine, spX, spY, spZ);
  addRot(bones.chest, chX, chY, 0);
  addRot(bones.head, hdX, hdY, 0);
  addRot(bones.armR, armRX, armRY, armRZ);
  addRot(bones.armL, armLX, 0, armLZ);
  addRot(bones.upLegL, legL, 0, 0);
  addRot(bones.upLegR, legR, 0, 0);

  const wMax = Math.max(st.idleW, st.runW, st.atkW);
  recordMetrics(G, mode, hipDrop, spX, spY, Math.abs(armRZ) + Math.abs(armRX), wMax);
  return wMax > 0.005;
}
