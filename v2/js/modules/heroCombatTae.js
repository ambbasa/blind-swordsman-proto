/* v2/js/modules/heroCombatTae.js — Phase 2 주인공 소울라이크 TAE · 록온 4방향 이동 · 상/하체 본 마스킹
 *  - MOTION_META.hero.clips SSOT 기반 타격/캔슬/iFrame/회전잠금 구간 및 9점 루트모션 곡선 샘플링
 *  - hero_jade_dao 실제 소켓(baseLocal -> tipLocal) 4-서브스텝 스윕 판정 + 0.20s 선입력 커밋/캔슬
 *  - 록온 4방향 이동(idle/walk/run/walk_back/strafe_l/strafe_r) + 상체 마스킹(block/hit/영약)
 *  - Zero-GC 슬롯 재사용, 핫루프 .filter() 없음, Three.js 비의존(생성자 인자로 주입)
 */
import { MOTION_META } from '../data/motionMeta.generated.js?v=v713';
import { COMBAT_ANIM_LIMITS, stepBoneSpring } from './soulslikeMotionAuto.js?v=v713';

export const HERO_BLADE_LOCAL = Object.freeze({
  baseLocal: Object.freeze([0, 0.14, 0.04]),
  tipLocal: Object.freeze([0, 1.44, 0.04]),
  bladeRadius: 0.42
});

const UPPER_BODY_BONE_RE = /^(?:mixamorig:?)?(?:Spine|Spine1|Spine2|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)|^hand_[lr]/i;
const HERO_CLIP_KEYS = MOTION_META && MOTION_META.hero && MOTION_META.hero.clips ? MOTION_META.hero.clips : {};

function clampNum(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function wrapAngle(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function buildSlashMove(clipKey, opts) {
  const meta = HERO_CLIP_KEYS[clipKey] || {};
  const windEnd = Number.isFinite(meta.windEnd) ? meta.windEnd : opts.windEndFb;
  const hitPeak = Number.isFinite(meta.hit) ? meta.hit : opts.hitPeakFb;
  const hitStart = clampNum(windEnd + 0.02, 0.08, 0.65);
  const hitEnd = clampNum(Math.min(0.76, hitPeak + 0.12), hitStart + 0.08, 0.78);
  return Object.freeze({
    clipKey,
    dur: Number.isFinite(meta.dur) ? meta.dur : opts.durFb,
    windEnd,
    hitPeak,
    hitStart,
    hitEnd,
    cancelStart: opts.cancelStart,
    rotLockStart: Math.max(0.18, windEnd - 0.10),
    rotLockEnd: hitEnd,
    iFrameStart: 0,
    iFrameEnd: 0,
    inputBufferSec: 0.20,
    hitstopSec: opts.hitstopSec,
    windRate: opts.windRate,
    activeRate: opts.activeRate,
    followRate: opts.followRate
  });
}

function buildUtilityMove(clipKey, opts) {
  const meta = HERO_CLIP_KEYS[clipKey] || {};
  return Object.freeze({
    clipKey,
    dur: Number.isFinite(meta.dur) ? meta.dur : opts.durFb,
    windEnd: opts.windEnd,
    hitPeak: opts.hitPeak,
    hitStart: opts.hitStart,
    hitEnd: opts.hitEnd,
    cancelStart: opts.cancelStart,
    rotLockStart: opts.rotLockStart,
    rotLockEnd: opts.rotLockEnd,
    iFrameStart: opts.iFrameStart,
    iFrameEnd: opts.iFrameEnd,
    inputBufferSec: 0.20,
    hitstopSec: opts.hitstopSec,
    windRate: opts.windRate,
    activeRate: opts.activeRate,
    followRate: opts.followRate
  });
}

export const HERO_TAE_MOVES = Object.freeze({
  slash: buildSlashMove('slash', {
    durFb: 1.083, windEndFb: 0.426, hitPeakFb: 0.553,
    cancelStart: 0.72, hitstopSec: 0.048,
    windRate: 0.92, activeRate: 1.95, followRate: 0.78
  }),
  slash2: buildSlashMove('slash2', {
    durFb: 1.0, windEndFb: 0.298, hitPeakFb: 0.447,
    cancelStart: 0.68, hitstopSec: 0.052,
    windRate: 0.92, activeRate: 2.15, followRate: 0.78
  }),
  slash3: buildSlashMove('slash3', {
    durFb: 1.792, windEndFb: 0.34, hitPeakFb: 0.404,
    cancelStart: 0.78, hitstopSec: 0.068,
    windRate: 0.92, activeRate: 2.05, followRate: 0.66
  }),
  dodge: buildUtilityMove('dodge', {
    durFb: 0.75, windEnd: 0.04, hitPeak: 0.34, hitStart: 0, hitEnd: 0,
    cancelStart: 0.72, rotLockStart: 0.04, rotLockEnd: 0.62,
    iFrameStart: 0.04, iFrameEnd: 0.58, hitstopSec: 0,
    windRate: 1.85, activeRate: 1.85, followRate: 0.95
  }),
  block: buildUtilityMove('block', {
    durFb: 0.792, windEnd: 0.08, hitPeak: 0.24, hitStart: 0, hitEnd: 0,
    cancelStart: 0.52, rotLockStart: 0, rotLockEnd: 0.30,
    iFrameStart: 0.0, iFrameEnd: 0.32, hitstopSec: 0.056,
    windRate: 1.60, activeRate: 1.20, followRate: 0.90
  }),
  execThrust: buildSlashMove('execthrust', {
    durFb: 0.75, windEndFb: 0.319, hitPeakFb: 0.426,
    cancelStart: 0.96, hitstopSec: 0.078,
    windRate: 0.95, activeRate: 1.85, followRate: 0.80
  }),
  execDraw: buildSlashMove('execdraw', {
    durFb: 1.5, windEndFb: 0.404, hitPeakFb: 0.596,
    cancelStart: 0.96, hitstopSec: 0.092,
    windRate: 0.90, activeRate: 1.90, followRate: 0.76
  })
});

function sampleRootFwdCurve(clipKey, u) {
  const meta = HERO_CLIP_KEYS[clipKey] || HERO_CLIP_KEYS[String(clipKey || '').toLowerCase()];
  const fwd = meta && meta.fwd;
  if (!fwd || !fwd.length) return 0;
  const maxIdx = fwd.length - 1;
  const scaled = clampNum(u, 0, 1) * maxIdx;
  const lo = Math.floor(scaled);
  const hi = Math.min(maxIdx, lo + 1);
  const f = scaled - lo;
  return fwd[lo] + (fwd[hi] - fwd[lo]) * f;
}

export function sampleHeroTaeState(clipKey, normT, out) {
  const res = out || {
    moveKey: '', phase: 'idle', u: 0,
    hitboxActive: false, cancelOpen: false, iFrameActive: false,
    rotLocked: false, playRate: 1, rootFwd: 0
  };
  const m = HERO_TAE_MOVES[clipKey];
  const u = clampNum(Number(normT) || 0, 0, 1);
  if (!m) {
    res.moveKey = clipKey || '';
    res.phase = 'idle';
    res.u = u;
    res.hitboxActive = false;
    res.cancelOpen = true;
    res.iFrameActive = false;
    res.rotLocked = false;
    res.playRate = 1;
    res.rootFwd = sampleRootFwdCurve(clipKey, u);
    return res;
  }

  let phase = 'recover';
  let playRate = m.followRate;
  if (m.hitEnd > m.hitStart) {
    if (u < m.hitStart) { phase = 'windup'; playRate = m.windRate; }
    else if (u <= m.hitEnd) { phase = 'active'; playRate = m.activeRate; }
    else if (u < m.cancelStart) { phase = 'follow'; playRate = m.followRate; }
    else { phase = 'recover'; playRate = 1.0; }
  } else if (clipKey === 'dodge') {
    if (u < 0.04) { phase = 'windup'; playRate = m.windRate; }
    else if (u <= m.iFrameEnd) {
      const k = (u - 0.04) / Math.max(0.01, m.iFrameEnd - 0.04);
      phase = 'active';
      playRate = m.windRate + (m.followRate - m.windRate) * (k * k);
    } else if (u < m.cancelStart) { phase = 'follow'; playRate = m.followRate; }
    else { phase = 'recover'; playRate = 1.0; }
  } else {
    if (u < m.windEnd) { phase = 'windup'; playRate = m.windRate; }
    else if (u <= m.iFrameEnd) { phase = 'active'; playRate = m.activeRate; }
    else if (u < m.cancelStart) { phase = 'follow'; playRate = m.followRate; }
    else { phase = 'recover'; playRate = 1.0; }
  }

  res.moveKey = clipKey;
  res.phase = phase;
  res.u = u;
  res.hitboxActive = m.hitEnd > m.hitStart && u >= m.hitStart && u <= m.hitEnd;
  res.cancelOpen = u >= m.cancelStart;
  res.iFrameActive = m.iFrameEnd > m.iFrameStart && u >= m.iFrameStart && u <= m.iFrameEnd;
  res.rotLocked = m.rotLockEnd > m.rotLockStart && u >= m.rotLockStart && u <= m.rotLockEnd;
  res.playRate = playRate;
  res.rootFwd = sampleRootFwdCurve(m.clipKey, u);
  return res;
}

export function evaluateHeroTaeCancel(taeState, hasBufferedInput, dashU, queueEmpty) {
  if (!hasBufferedInput || !queueEmpty) return false;
  if (dashU >= 0.88) return true;
  if (taeState && taeState.cancelOpen && !taeState.hitboxActive && dashU >= 0.72) return true;
  return false;
}

export function resolveHeroBladeSegment(heroSpr, fallbackYaw, out) {
  const res = out || {
    hilt: { x: 0, y: 0, z: 0 },
    tip: { x: 0, y: 0, z: 0 },
    fromSocket: false
  };
  const G = heroSpr && heroSpr.userData && heroSpr.userData.hero3d && heroSpr.userData.hero3d.glb;
  const dao = G && G.heroDao;
  if (dao && dao.group && typeof dao.group.localToWorld === 'function' && dao.baseLocal && dao.tipLocal) {
    const tmpA = G._bladeTmpA || (G._bladeTmpA = dao.baseLocal.clone ? dao.baseLocal.clone() : { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
    const tmpB = G._bladeTmpB || (G._bladeTmpB = dao.tipLocal.clone ? dao.tipLocal.clone() : { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
    tmpA.set(dao.baseLocal.x, dao.baseLocal.y, dao.baseLocal.z);
    tmpB.set(dao.tipLocal.x, dao.tipLocal.y, dao.tipLocal.z);
    dao.group.localToWorld(tmpA);
    dao.group.localToWorld(tmpB);
    res.hilt.x = tmpA.x; res.hilt.y = tmpA.y; res.hilt.z = tmpA.z;
    res.tip.x = tmpB.x; res.tip.y = tmpB.y; res.tip.z = tmpB.z;
    res.fromSocket = true;
    return res;
  }
  const px = (heroSpr && heroSpr.position) ? heroSpr.position.x : 0;
  const py = (heroSpr && heroSpr.position) ? heroSpr.position.y : 0;
  const pz = (heroSpr && heroSpr.position) ? heroSpr.position.z : 0;
  const yaw = Number.isFinite(fallbackYaw) ? fallbackYaw : ((heroSpr && heroSpr.rotation && heroSpr.rotation.y) || 0);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  res.hilt.x = px + fx * HERO_BLADE_LOCAL.baseLocal[1];
  res.hilt.y = py + 1.1;
  res.hilt.z = pz + fz * HERO_BLADE_LOCAL.baseLocal[1];
  res.tip.x = px + fx * HERO_BLADE_LOCAL.tipLocal[1];
  res.tip.y = py + 1.1;
  res.tip.z = pz + fz * HERO_BLADE_LOCAL.tipLocal[1];
  res.fromSocket = false;
  return res;
}

function pointToSegDistSqXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 1e-6 ? clampNum((wx * vx + wz * vz) / len2, 0, 1) : 0;
  const cx = ax + vx * t, cz = az + vz * t;
  const dx = px - cx, dz = pz - cz;
  return { distSq: dx * dx + dz * dz, cx, cz };
}

export function sweepHeroBladeHitbox(prevHilt, prevTip, curHilt, curTip, targetX, targetZ, targetR) {
  const hitR = (targetR != null ? targetR : 0.9) + HERO_BLADE_LOCAL.bladeRadius;
  const hitR2 = hitR * hitR;
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const ax = prevHilt.x + (curHilt.x - prevHilt.x) * k;
    const az = prevHilt.z + (curHilt.z - prevHilt.z) * k;
    const bx = prevTip.x + (curTip.x - prevTip.x) * k;
    const bz = prevTip.z + (curTip.z - prevTip.z) * k;
    const res = pointToSegDistSqXZ(targetX, targetZ, ax, az, bx, bz);
    if (res.distSq <= hitR2) {
      return {
        hit: true,
        contactX: res.cx,
        contactY: (prevTip.y + (curTip.y - prevTip.y) * k + prevHilt.y + (curHilt.y - prevHilt.y) * k) * 0.5,
        contactZ: res.cz,
        dist: Math.sqrt(res.distSq)
      };
    }
  }
  return { hit: false, contactX: curTip.x, contactY: curTip.y, contactZ: curTip.z, dist: Infinity };
}

export function stepHeroDashTae(rt, d, u) {
  const S = rt && rt.S;
  if (!S || !d) return false;
  const heroSpr = rt.three && rt.three.heroSpr;
  const G = heroSpr && heroSpr.userData && heroSpr.userData.hero3d && heroSpr.userData.hero3d.glb;
  const tae = G && G._taeState;
  const activeWindow = (tae && tae.hitboxActive) || (u >= 0.25 && u <= 0.85);
  const tgt = (S.boss && S.boss.alive) ? S.boss : (d.target && d.target.alive ? d.target : null);
  if (activeWindow && heroSpr && tgt) {
    const seg = resolveHeroBladeSegment(heroSpr, Math.atan2(d.to.x - d.from.x, d.to.z - d.from.z), d._curBladeSeg);
    d._curBladeSeg = seg;
    if (d._prevHilt && d._prevTip && !d._taeBladeContact && seg.fromSocket) {
      const sw = sweepHeroBladeHitbox(d._prevHilt, d._prevTip, seg.hilt, seg.tip, tgt.x, tgt.z, tgt.r || 1.1);
      if (sw.hit) {
        d._taeBladeContact = sw;
        if (!d._taeSparkFired && rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnSparks) {
          d._taeSparkFired = true;
          rt.three.vfx3d.spawnSparks(sw.contactX, sw.contactZ, 10, { y: sw.contactY, color: 0x8ef5dc, speed: 5.4 });
        }
      }
    }
    const ph = d._prevHilt || (d._prevHilt = { x: 0, y: 0, z: 0 });
    const pt = d._prevTip || (d._prevTip = { x: 0, y: 0, z: 0 });
    ph.x = seg.hilt.x; ph.y = seg.hilt.y; ph.z = seg.hilt.z;
    pt.x = seg.tip.x; pt.y = seg.tip.y; pt.z = seg.tip.z;
  } else {
    d._prevHilt = null;
    d._prevTip = null;
  }
  const queueEmpty = !(S.dashQueue && S.dashQueue.length);
  const hasBuffered = !!(S.inputQueue && S.inputQueue.size() > 0);
  return !!(d.judged && evaluateHeroTaeCancel(tae, hasBuffered, u, queueEmpty));
}

export function evalHeroLocomotion4Way(H, dt, lockTarget, out) {
  const res = out || {
    mode: 'idle', moving: false, walkTimeScale: 1,
    lowerYaw: 0, spineYaw: 0, spinePitch: 0, headYaw: 0,
    forwardDot: 1, sideDot: 0
  };
  const speed = (H && Number.isFinite(H.speed)) ? H.speed : 0;
  const yaw = (H && Number.isFinite(H.yaw)) ? H.yaw : 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = fz, rz = -fx;

  let headLockYaw = 0, spineLockYaw = 0;
  if (lockTarget && H && Number.isFinite(lockTarget.x) && Number.isFinite(lockTarget.z)) {
    const dxT = lockTarget.x - (H.px || 0);
    const dzT = lockTarget.z - (H.pz || 0);
    if (dxT * dxT + dzT * dzT > 0.04) {
      const angDiff = wrapAngle(Math.atan2(dxT, dzT) - yaw);
      headLockYaw = clampNum(angDiff * 0.45, -COMBAT_ANIM_LIMITS.headYawMax, COMBAT_ANIM_LIMITS.headYawMax);
      spineLockYaw = clampNum(angDiff * 0.22, -COMBAT_ANIM_LIMITS.spineYawMax * 0.6, COMBAT_ANIM_LIMITS.spineYawMax * 0.6);
    }
  }

  if (speed <= 0.30) {
    res.mode = 'idle';
    res.moving = false;
    res.walkTimeScale = 1;
    res.lowerYaw = 0;
    res.spineYaw = spineLockYaw;
    res.spinePitch = 0;
    res.headYaw = headLockYaw;
    res.forwardDot = 1;
    res.sideDot = 0;
    return res;
  }

  const vx = (H && Number.isFinite(H.vx)) ? H.vx : fx * speed;
  const vz = (H && Number.isFinite(H.vz)) ? H.vz : fz * speed;
  const vm = Math.hypot(vx, vz) || 1;
  const fDot = (vx * fx + vz * fz) / vm;
  const sDot = (vx * rx + vz * rz) / vm;
  res.moving = true;
  res.forwardDot = fDot;
  res.sideDot = sDot;

  if (fDot < -0.35) {
    res.mode = 'walk_back';
    res.walkTimeScale = -clampNum(speed / 1.9, 0.70, 1.25);
    res.lowerYaw = 0;
    res.spineYaw = spineLockYaw;
    res.spinePitch = -0.08;
    res.headYaw = headLockYaw;
  } else if (Math.abs(fDot) <= 0.35) {
    const isRight = sDot >= 0;
    const sgn = isRight ? 1 : -1;
    res.mode = isRight ? 'strafe_r' : 'strafe_l';
    res.walkTimeScale = clampNum(speed / 1.9, 0.78, 1.15);
    res.lowerYaw = 0.36 * sgn;
    res.spineYaw = clampNum(-0.26 * sgn, -COMBAT_ANIM_LIMITS.spineYawMax, COMBAT_ANIM_LIMITS.spineYawMax);
    res.spinePitch = 0.04;
    res.headYaw = clampNum(-0.12 * sgn + headLockYaw * 0.4, -COMBAT_ANIM_LIMITS.headYawMax, COMBAT_ANIM_LIMITS.headYawMax);
  } else if (speed >= 4.2) {
    res.mode = 'run';
    res.walkTimeScale = clampNum(speed / 2.9, 1.45, 2.05);
    res.lowerYaw = 0;
    res.spineYaw = spineLockYaw * 0.5;
    res.spinePitch = clampNum(0.16, -COMBAT_ANIM_LIMITS.spinePitchMax, COMBAT_ANIM_LIMITS.spinePitchMax);
    res.headYaw = headLockYaw * 0.6;
  } else {
    res.mode = 'walk';
    res.walkTimeScale = clampNum(speed / 1.7, 0.68, 1.45);
    res.lowerYaw = 0;
    res.spineYaw = spineLockYaw * 0.75;
    res.spinePitch = 0.06;
    res.headYaw = headLockYaw * 0.8;
  }
  return res;
}

function cacheLocoBones(G) {
  if (!G || !G.scene) return null;
  if (G._locoBones) return G._locoBones;
  const b = { hips: null, spine: null, head: null, armL: null, foreL: null };
  let spinePri = 0;
  if (typeof G.scene.traverse === 'function') {
    G.scene.traverse(function (o) {
      if (!o || !o.isBone || !o.name) return;
      const n = o.name;
      if (!b.hips && /^(?:mixamorig:?)?Hips$/i.test(n)) b.hips = o;
      else if (/spine2|upperchest|chest/i.test(n) && spinePri < 3) { b.spine = o; spinePri = 3; }
      else if (/spine1/i.test(n) && spinePri < 2) { b.spine = o; spinePri = 2; }
      else if (/spine/i.test(n) && spinePri < 1) { b.spine = o; spinePri = 1; }
      else if (!b.head && /head/i.test(n) && !/end|top/i.test(n)) b.head = o;
      else if (!b.armL && /^(?:mixamorig:?)?LeftArm$/i.test(n)) b.armL = o;
      else if (!b.foreL && /^(?:mixamorig:?)?LeftForeArm$/i.test(n)) b.foreL = o;
    });
  }
  G._locoBones = b;
  return b;
}

export function applyHeroLocomotion4WayBones(G, loco, dt) {
  if (!G || !loco) return false;
  if ((G.lockT || 0) > 0.03 || (G._heroCine && G._heroCine.active)) return false;
  const b = cacheLocoBones(G);
  if (!b || (!b.hips && !b.spine && !b.head)) return false;
  const sl = G._locoSpr || (G._locoSpr = { x: 0, y: 0, z: 0 });
  const hd = G._locoHeadSpr || (G._locoHeadSpr = { x: 0, y: 0, z: 0 });
  stepBoneSpring(sl, clampNum(loco.spinePitch, -COMBAT_ANIM_LIMITS.spinePitchMax, COMBAT_ANIM_LIMITS.spinePitchMax),
    clampNum(loco.spineYaw, -COMBAT_ANIM_LIMITS.spineYawMax, COMBAT_ANIM_LIMITS.spineYawMax),
    clampNum(loco.lowerYaw, -COMBAT_ANIM_LIMITS.spineYawMax, COMBAT_ANIM_LIMITS.spineYawMax), 12, dt);
  stepBoneSpring(hd, 0, clampNum(loco.headYaw, -COMBAT_ANIM_LIMITS.headYawMax, COMBAT_ANIM_LIMITS.headYawMax), 0, 12, dt);
  if (b.hips && Math.abs(sl.z) > 0.002 && typeof b.hips.rotateY === 'function') b.hips.rotateY(sl.z);
  if (b.spine) {
    if (Math.abs(sl.x) > 0.002 && typeof b.spine.rotateX === 'function') b.spine.rotateX(sl.x);
    if (Math.abs(sl.y) > 0.002 && typeof b.spine.rotateY === 'function') b.spine.rotateY(sl.y);
  }
  if (b.head && Math.abs(hd.y) > 0.002 && typeof b.head.rotateY === 'function') b.head.rotateY(hd.y);
  return true;
}

export function buildHeroUpperBodyClips(THREE, mixer, actions) {
  const out = {};
  if (!THREE || !THREE.AnimationClip || !mixer || !actions) return out;
  const keys = ['block', 'hit'];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const baseAct = actions[k];
    const srcClip = baseAct && baseAct.getClip ? baseAct.getClip() : null;
    if (!srcClip || !srcClip.tracks) continue;
    const kept = [];
    for (let ti = 0; ti < srcClip.tracks.length; ti++) {
      const tr = srcClip.tracks[ti];
      if (!tr || !tr.name) continue;
      const nodeName = tr.name.split('.')[0];
      if (UPPER_BODY_BONE_RE.test(nodeName)) kept.push(tr.clone());
    }
    if (!kept.length) continue;
    const masked = new THREE.AnimationClip(k + '_upper', srcClip.duration || 0.5, kept);
    const act = mixer.clipAction(masked);
    if (act) {
      if (typeof act.setLoop === 'function' && THREE.LoopOnce != null) act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = false;
      out[k] = act;
    }
  }
  return out;
}

function stopHeroUpperBodyClip(G, fade) {
  const ul = G && G._upperLayer;
  if (!ul || !ul.active || !G.upperActions) return;
  const act = G.upperActions[ul.key];
  if (act && typeof act.fadeOut === 'function') act.fadeOut(fade != null ? fade : 0.08);
  ul.active = false;
  ul.fading = false;
}

export function triggerHeroUpperBodyClip(G, key, timeScale) {
  if (!G || !G.upperActions || !G.upperActions[key]) return false;
  stopHeroUpperBodyClip(G, 0.05);
  const act = G.upperActions[key];
  const ts = Math.max(0.5, timeScale || 1.0);
  if (typeof act.reset === 'function') act.reset();
  act.enabled = true;
  if (typeof act.setEffectiveWeight === 'function') act.setEffectiveWeight(1);
  if (typeof act.setEffectiveTimeScale === 'function') act.setEffectiveTimeScale(ts);
  if (typeof act.fadeIn === 'function') act.fadeIn(0.05);
  if (typeof act.play === 'function') act.play();
  const rawDur = (act.getClip && act.getClip() && act.getClip().duration) || 0.5;
  const ul = G._upperLayer || (G._upperLayer = { active: false, fading: false, key: '', t: 0, dur: 0 });
  ul.active = true;
  ul.fading = false;
  ul.key = key;
  ul.t = 0;
  ul.dur = rawDur / ts;
  return true;
}

export function applyHeroUpperBodyOverlay(G, H, dt) {
  if (!G) return false;
  let applied = false;
  const ul = G._upperLayer;
  if (ul && ul.active) {
    ul.t += Math.max(0, dt || 0);
    if (!ul.fading && ul.t >= Math.max(0.05, ul.dur - 0.10)) {
      const act = G.upperActions && G.upperActions[ul.key];
      if (act && typeof act.fadeOut === 'function') act.fadeOut(0.10);
      ul.fading = true;
    }
    if (ul.t >= ul.dur) {
      ul.active = false;
      ul.fading = false;
    } else {
      applied = true;
    }
  }
  const flaskT = (H && H.flaskDrinkT) || 0;
  const flaskTotal = Math.max(0.1, (H && H.flaskDrinkTotal) || 0.85);
  const tgt = flaskT > 0 ? Math.sin(clampNum(1 - flaskT / flaskTotal, 0, 1) * Math.PI) : 0;
  const sp = G._flaskSpr || (G._flaskSpr = { x: 0, y: 0, z: 0 });
  stepBoneSpring(sp, tgt, 0, 0, 14, dt);
  if (sp.x > 0.01) {
    const b = cacheLocoBones(G);
    if (b) {
      if (b.spine && typeof b.spine.rotateX === 'function') b.spine.rotateX(-0.14 * sp.x);
      if (b.head && typeof b.head.rotateX === 'function') b.head.rotateX(-0.22 * sp.x);
      if (b.armL && typeof b.armL.rotateX === 'function') b.armL.rotateX(-0.78 * sp.x);
      if (b.foreL && typeof b.foreL.rotateX === 'function') b.foreL.rotateX(-0.92 * sp.x);
      applied = true;
    }
  }
  return applied;
}
