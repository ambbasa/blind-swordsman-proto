/* v2/js/modules/soulslikeMotionAuto.js — v692 심안 소울라이크 모션 자동화 엔진
 *  - game-dev-combat-animation 규격: 해부학적 관절 가동 상한(트위스트 본 없는 리그 보호), 운동 사슬(골반→흉부→팔 시간차), 살아있는 팔로우 스루
 *  - game-feel 규격: 발걸음 소형 트라우마(0.10~0.18, 히트스톱 없음), 예비 ease-in / 착지·회수 ease-out
 *  - attack-tell 규격: 본 스무딩은 시각 보간만 담당하며 논리 판정 시점(tell/activation)을 절대 변경하지 않음
 *  - Zero-GC(슬롯 재사용), 셰이더 재링크 없음
 */

/** 해부학적 관절 가동 안전 한계(rad) — 트위스트 본 없는 Mixamo 리그의 스킨 찢어짐·꺾임 방지 */
export const COMBAT_ANIM_LIMITS = Object.freeze({
  spinePitchMax: 0.42,   /* ≈ 24° */
  spineYawMax: 0.45,     /* ≈ 26° */
  spineRollMax: 0.24,    /* ≈ 14° */
  headPitchMax: 0.34,    /* ≈ 19.5° */
  headYawMax: 0.52,      /* ≈ 30° */
  armTwistMax: 0.907,    /* 52° (상완/전완 비틀림 상한) */
  wristRollMax: 0.698    /* 40° (검 손목 상한) */
});

/** 4대 아키타입별 공통 시네마틱 튜닝 기본값 (나머지 20종 중간·던전 보스 연출 평준화) */
export const ARCHETYPE_CINE_DEFAULTS = Object.freeze({
  heavy:   Object.freeze({ awakenDur: 1.24, awakenHold: 0.48, awakenTremor: 0.030, collapseDur: 1.44, boneAmp: 1.04 }),
  duelist: Object.freeze({ awakenDur: 1.18, awakenHold: 0.44, awakenTremor: 0.014, collapseDur: 1.40, boneAmp: 1.06 }),
  caster:  Object.freeze({ awakenDur: 1.10, awakenHold: 0.38, awakenTremor: 0.018, collapseDur: 1.34, boneAmp: 1.16 }),
  beast:   Object.freeze({ awakenDur: 1.32, awakenHold: 0.50, awakenTremor: 0.034, collapseDur: 1.52, boneAmp: 1.12 })
});

function clampLim(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/** Zero-GC 지수 스프링-댐퍼: 이진 스냅(팝 현상) 없이 목표 회전으로 부드럽게 수렴한다. */
export function stepBoneSpring(slot, tx, ty, tz, rate, dt) {
  const k = Math.max(0.01, rate || 10);
  const a = dt > 0 ? (1 - Math.exp(-k * Math.min(0.05, dt))) : 1;
  slot.x = (slot.x || 0) + (tx - (slot.x || 0)) * a;
  slot.y = (slot.y || 0) + (ty - (slot.y || 0)) * a;
  slot.z = (slot.z || 0) + (tz - (slot.z || 0)) * a;
  return slot;
}

/** 주인공 일섬·회피 3단 가감속 데이터 테이블 (v701: 모션 에디터 1:1 공유) */
export const HERO_ACTION_RHYTHM = {
  dodge:  { baseTs: 1.05, boostTs: 0.90, decayPow: 4 },
  slash:  { windupEnd: 0.20, burstEnd: 0.55, windupStart: 0.85, windupEndTs: 1.15, peakTs: 2.25, followEnd: 0.62 },
  slash2: { windupEnd: 0.20, burstEnd: 0.55, windupStart: 0.85, windupEndTs: 1.15, peakTs: 2.45, followEnd: 0.62 },
  slash3: { windupEnd: 0.20, burstEnd: 0.55, windupStart: 0.85, windupEndTs: 1.15, peakTs: 2.35, followEnd: 0.62 }
};

try {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem('siman_motion_overrides_v1');
    const ov = raw ? JSON.parse(raw) : null;
    if (ov && ov.heroActionRhythm) {
      for (const k of Object.keys(ov.heroActionRhythm)) {
        if (HERO_ACTION_RHYTHM[k] && ov.heroActionRhythm[k]) {
          Object.assign(HERO_ACTION_RHYTHM[k], ov.heroActionRhythm[k]);
        }
      }
    }
  }
} catch (_) { /* non-fatal in headless/test */ }

/**
 * 주인공 일섬·회피 3단 비선형 가감속(Anticipation → Burst → Living Follow-Through).
 *  - 기존 과속 선형 재생(dodge 3.1x, slash2 1.95x)의 가벼움·텔레포트감을 무게감 있는 발도 리듬으로 전환한다.
 */
export function evalHeroActionTimeScale(clipKey, normT) {
  const u = clampLim(Number(normT) || 0, 0, 1);
  if (clipKey === 'dodge') {
    const d = HERO_ACTION_RHYTHM.dodge;
    const inv = 1 - u;
    const pow = d.decayPow === 4 ? (inv * inv * inv * inv) : Math.pow(inv, Math.max(0.5, d.decayPow || 4));
    return d.baseTs + d.boostTs * pow;
  }
  const c = HERO_ACTION_RHYTHM[clipKey];
  if (c && c.peakTs != null) {
    const wEnd = clampLim(c.windupEnd, 0.05, 0.45);
    const bEnd = clampLim(c.burstEnd, wEnd + 0.05, 0.92);
    if (u < wEnd) {
      const p = u / wEnd;
      return c.windupStart + (c.windupEndTs - c.windupStart) * (p * p);
    }
    if (u < bEnd) {
      const p = (u - wEnd) / (bEnd - wEnd);
      return c.windupEndTs + (c.peakTs - c.windupEndTs) * Math.sin(p * Math.PI);
    }
    const p = (u - bEnd) / Math.max(1e-4, 1 - bEnd);
    const easeOut = 1 - (1 - p) * (1 - p);
    return c.windupEndTs - (c.windupEndTs - c.followEnd) * easeOut;
  }
  return 1.0;
}

/**
 * 보스 로코모션 자동화 판정:
 *  1) 측면 선회(mode === 'side') 시 대각선 하체 각도 + 상체 역보정(빙판 게걸음 완화)
 *  2) 정지 중 회전(|dYawRate| >= 25°/s) 시 제자리 회전(Turn-in-Place) 발디딤 블렌드 + 운동 사슬 상체 선행
 */
export function evalBossLocomotionAuto(footSync, dYawRate, out) {
  const res = out || { turnInPlace: false, walkWeight: 0, walkTs: 0.65, lowerYaw: 0, spineYaw: 0, headYaw: 0 };
  const yr = Number(dYawRate) || 0;
  const absYr = Math.abs(yr);
  const idle = !!(footSync && footSync.idle && footSync.loco);
  const side = !!(footSync && footSync.mode === 'side' && footSync.loco && !footSync.idle);

  /* 제자리 회전: 25°/s(0.436 rad/s) 이상 회전 중이면 발디딤 Walk 블렌드 + 운동 사슬 상체 선행 */
  if (idle && absYr >= 0.436) {
    const sgn = yr >= 0 ? 1 : -1;
    res.turnInPlace = true;
    res.walkWeight = clampLim(absYr * 0.32, 0.28, 0.48);
    res.walkTs = 0.65;
    res.lowerYaw = 0;
    res.spineYaw = clampLim(sgn * Math.min(0.20, absYr * 0.12), -COMBAT_ANIM_LIMITS.spineYawMax, COMBAT_ANIM_LIMITS.spineYawMax);
    res.headYaw = clampLim(sgn * Math.min(0.26, absYr * 0.15), -COMBAT_ANIM_LIMITS.headYawMax, COMBAT_ANIM_LIMITS.headYawMax);
    return res;
  }

  res.turnInPlace = false;
  res.walkWeight = 0;
  res.walkTs = 0.65;
  if (side) {
    /* 측면 선회 시 하체를 이동 방향 쪽으로 약 22° 틀고 상체는 역보정하여 대각선 경계 스텝으로 표현 */
    const sgn = yr >= 0 ? 1 : -1;
    res.lowerYaw = 0.38 * sgn;
    res.spineYaw = clampLim(-0.26 * sgn, -COMBAT_ANIM_LIMITS.spineYawMax, COMBAT_ANIM_LIMITS.spineYawMax);
    res.headYaw = clampLim(-0.12 * sgn, -COMBAT_ANIM_LIMITS.headYawMax, COMBAT_ANIM_LIMITS.headYawMax);
    return res;
  }

  /* 일반 이동 중 회전 시 운동 사슬(상체·머리 선행) */
  res.lowerYaw = 0;
  res.spineYaw = clampLim(yr * 0.08, -0.22, 0.22);
  res.headYaw = clampLim(yr * 0.12, -0.28, 0.28);
  return res;
}

/**
 * 발걸음 위상(0.25 왼발 / 0.75 오른발) 교차 감지.
 *  - game-feel small tier(trauma 0.10~0.18, 히트스톱 0)로 거대 보스 체급감·접지력 부여
 */
export function detectFootstepPhase(prevPhase, curPhase, archetype, out) {
  const res = out || { stepped: false, foot: '', trauma: 0 };
  res.stepped = false;
  res.foot = '';
  res.trauma = 0;
  if (!(prevPhase >= 0 && curPhase >= 0)) return res;
  const p0 = ((prevPhase % 1) + 1) % 1, p1 = ((curPhase % 1) + 1) % 1;
  let dp = p1 - p0;
  if (dp > 0.5) dp -= 1;
  else if (dp < -0.5) dp += 1;
  if (Math.abs(dp) < 1e-6) return res;
  const crossed = function (mark) {
    if (dp > 0) return (p1 >= p0 && p0 < mark && p1 >= mark) || (p1 < p0 && (p0 < mark || p1 >= mark));
    return (p1 <= p0 && p0 > mark && p1 <= mark) || (p1 > p0 && (p0 > mark || p1 <= mark));
  };
  if (crossed(0.25)) { res.stepped = true; res.foot = 'L'; }
  else if (crossed(0.75)) { res.stepped = true; res.foot = 'R'; }
  if (res.stepped) {
    res.trauma = archetype === 'heavy' ? 0.16 : (archetype === 'beast' ? 0.14 : (archetype === 'duelist' ? 0.08 : 0.06));
  }
  return res;
}

/**
 * 보스 발걸음 이벤트 → 거리 감쇠 기반 카메라 미세 트라우마(game-feel small tier, 히트스톱 0) & 바닥 먼지 VFX 파라미터 계산 (Zero-GC).
 *  - reducedMotion/a11yShake 활성 시 카메라는 0, 먼지는 최소 1입자로 제한한다.
 */
export function computeBossFootstepFeedback(trauma, distToHero, reducedMotion, out) {
  const res = out || { shake: 0, dustCount: 0, dustScale: 0.48, shockRing: false, ringR1: 1.2 };
  const baseT = Math.max(0, Number(trauma) || 0);
  const d = Number.isFinite(distToHero) ? Math.max(0, distToHero) : 6;
  const falloff = d <= 4 ? 1 : (d >= 16 ? 0 : (16 - d) / 12);
  if (baseT <= 0 || falloff <= 0.01) {
    res.shake = 0; res.dustCount = 0; res.dustScale = 0.45; res.shockRing = false; res.ringR1 = 1.2;
    return res;
  }
  const heavy = baseT >= 0.13;
  res.shake = reducedMotion ? 0 : clampLim(baseT * falloff, 0, 0.18);
  res.dustCount = reducedMotion ? 1 : (heavy ? 3 : 2);
  res.dustScale = heavy ? (0.58 + 0.18 * falloff) : (0.40 + 0.10 * falloff);
  res.shockRing = !reducedMotion && heavy && falloff >= 0.35;
  res.ringR1 = heavy ? (1.15 + 0.45 * falloff) : 1.0;
  return res;
}

export function currentActionWeight(a) {
  if (!a || !a.enabled || (a.isScheduled && !a.isScheduled())) return 0;
  if (a._weightInterpolant && a._mixer) {
    return a.weight * a._weightInterpolant.evaluate(a._mixer.time)[0];
  }
  return a.getEffectiveWeight ? a.getEffectiveWeight() : (a.weight == null ? 1 : a.weight);
}

export function fadeOutOtherActions(actions, to, fade) {
  const seen = new Set();
  for (const k in actions) {
    const a = actions[k];
    if (!a || a === to || seen.has(a)) continue;
    seen.add(a);
    if (!a.enabled || (a.isScheduled && !a.isScheduled())) continue;
    const w = currentActionWeight(a);
    if (!(w > 0)) {
      if (a.stopFading) a.stopFading();
      a.enabled = false;
      continue;
    }
    a.fadeOut(fade);
    if (a._weightInterpolant) a._weightInterpolant.sampleValues[0] = w / (a.weight || 1);
  }
}

export function fadeInAction(to, fade, prevWeight) {
  const w = Math.max(0, Math.min(1, prevWeight || 0));
  to.enabled = true;
  to.setEffectiveWeight(1);
  if (w < 0.999) {
    to.fadeIn(fade);
    if (to._weightInterpolant && w > 0) to._weightInterpolant.sampleValues[0] = w;
  }
  to.play();
}
