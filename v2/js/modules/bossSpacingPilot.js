/* v2/js/modules/bossSpacingPilot.js — v688: 4대 소울라이크 보스 아키타입 간격 AI (heavy·duelist·caster·beast)
 *  - v659 Atom 5 중갑/거병형(heavy) 파일럿을 100% 불변으로 보존하고, duelist/caster/beast 3종으로 확장
 *  - 월드 단위: 게임 논리 좌표는 미터(보스 반경 ≈1.1m, 평타 사거리 max(4.2, r+2.9))
 *  - 상태: approach(띠 바깥 전진) / strafe(띠 안 원호 선회 + 방향 전환 + 띠 중앙 보정)
 *          retreat(근접 하한 미만 후퇴) / hold(막혔거나 아주 가까우면 제자리 숨 고르기)
 *  - 적용 대상: bossTurnRate 매핑에 명시된 4대 아키타입 보스만. 미지정 보스는 기존 로직 그대로 유지.
 *  - 평타 후 무작위 백스텝(backstepT)은 기존 로직에 맡긴다. 회전(Atom 2)·평타 스텝(Atom 3)·발걸음 동기화(Atom 4)는 건드리지 않는다.
 */
import { bossTurnKey, BOSS_TURN_ARCHETYPE } from './bossTurnRate.js?v=v688';

export const HEAVY_SPACING_CFG = Object.freeze({
  bandMin: 4.5, bandMax: 6.5,
  phase3BandMin: 4.3, phase3BandMax: 6.0,
  approachSpeed: 2.0,
  strafeSpeed: 1.1,
  retreatSpeed: 1.2,
  flipMin: 2.5, flipMax: 3.5,
  phase2FlipMul: 0.8, phase3FlipMul: 0.7,
  bandCorrectGain: 0.9, bandCorrectMax: 0.45,
  holdBelow: 3.0,
  holdDur: 0.45,
  baseSpeed: 2.6,
  blockedRatio: 0.3,
  approachFwd: 0.96, approachLat: 0.18,
  retreatBack: 0.9, retreatLat: 0.35
});

export const ARCHETYPE_SPACING_CFG = Object.freeze({
  heavy: HEAVY_SPACING_CFG,
  duelist: Object.freeze({
    bandMin: 3.6, bandMax: 5.2,
    phase3BandMin: 3.3, phase3BandMax: 4.8,
    approachSpeed: 2.7,
    strafeSpeed: 1.85,
    retreatSpeed: 1.45,
    flipMin: 1.4, flipMax: 2.2,
    phase2FlipMul: 0.78, phase3FlipMul: 0.65,
    bandCorrectGain: 1.05, bandCorrectMax: 0.5,
    holdBelow: 2.3,
    holdDur: 0.30,
    baseSpeed: 3.0,
    blockedRatio: 0.3,
    approachFwd: 0.92, approachLat: 0.34,
    retreatBack: 0.84, retreatLat: 0.48
  }),
  caster: Object.freeze({
    bandMin: 6.2, bandMax: 8.6,
    phase3BandMin: 5.6, phase3BandMax: 7.8,
    approachSpeed: 2.1,
    strafeSpeed: 1.35,
    retreatSpeed: 1.95,
    flipMin: 2.0, flipMax: 3.0,
    phase2FlipMul: 0.85, phase3FlipMul: 0.72,
    bandCorrectGain: 0.95, bandCorrectMax: 0.55,
    holdBelow: 2.6,
    holdDur: 0.35,
    baseSpeed: 2.8,
    blockedRatio: 0.3,
    approachFwd: 0.90, approachLat: 0.36,
    retreatBack: 0.94, retreatLat: 0.28
  }),
  beast: Object.freeze({
    bandMin: 3.2, bandMax: 5.0,
    phase3BandMin: 2.9, phase3BandMax: 4.6,
    approachSpeed: 2.5,
    strafeSpeed: 1.6,
    retreatSpeed: 1.35,
    flipMin: 1.6, flipMax: 2.6,
    phase2FlipMul: 0.8, phase3FlipMul: 0.68,
    bandCorrectGain: 1.0, bandCorrectMax: 0.52,
    holdBelow: 2.1,
    holdDur: 0.30,
    baseSpeed: 2.9,
    blockedRatio: 0.3,
    approachFwd: 0.94, approachLat: 0.28,
    retreatBack: 0.86, retreatLat: 0.44
  })
});

/** 명시적으로 heavy 로 매핑된 보스만 v659 파일럿 활성 (미지정 보스의 기본값 heavy 는 제외) */
export function spacingPilotActive(z) {
  if (!z) return false;
  return BOSS_TURN_ARCHETYPE[bossTurnKey(z)] === 'heavy';
}

/** 명시적으로 4대 아키타입에 매핑된 보스 키 반환 (미지정은 null) */
export function archetypeSpacingKey(z) {
  if (!z) return null;
  const arch = BOSS_TURN_ARCHETYPE[bossTurnKey(z)];
  return arch && ARCHETYPE_SPACING_CFG[arch] ? arch : null;
}

/** 4대 아키타입 간격 AI 활성 여부 (미지정 보스는 false → 기존 로직 유지) */
export function archetypeSpacingActive(z) {
  return archetypeSpacingKey(z) !== null;
}

function bandForCfg(C, z) {
  if (z && z.phase3) return { min: C.phase3BandMin, max: C.phase3BandMax };
  return { min: C.bandMin, max: C.bandMax };
}

function flipRangeForCfg(C, z) {
  const m = z && z.phase3 ? C.phase3FlipMul : (z && z.phase2 ? C.phase2FlipMul : 1);
  return { min: C.flipMin * m, max: C.flipMax * m };
}

function modeForCfg(C, md, z) {
  const b = bandForCfg(C, z);
  if (md > b.max) return 'approach';
  if (md >= b.min) return 'strafe';
  if (md < C.holdBelow) return 'hold';
  return 'retreat';
}

export function heavySpacingBand(z) { return bandForCfg(HEAVY_SPACING_CFG, z); }
export function heavyFlipRange(z) { return flipRangeForCfg(HEAVY_SPACING_CFG, z); }
export function heavySpacingMode(md, z) { return modeForCfg(HEAVY_SPACING_CFG, md, z); }

export function archetypeSpacingBand(z) {
  const key = archetypeSpacingKey(z) || 'heavy';
  return bandForCfg(ARCHETYPE_SPACING_CFG[key], z);
}

export function archetypeFlipRange(z) {
  const key = archetypeSpacingKey(z) || 'heavy';
  return flipRangeForCfg(ARCHETYPE_SPACING_CFG[key], z);
}

export function archetypeSpacingMode(md, z) {
  const key = archetypeSpacingKey(z) || 'heavy';
  return modeForCfg(ARCHETYPE_SPACING_CFG[key], md, z);
}

function clampSpacing(v, a, b) { return v < a ? a : (v > b ? b : v); }

function stepSpacingWithCfg(C, archKey, z, hero, sp, dt, clipWorld, rng) {
  const clip = typeof clipWorld === 'function' ? clipWorld : function (p) { return p; };
  const rand = typeof rng === 'function' ? rng : Math.random;
  const dx = hero.x - z.x, dz = hero.z - z.z;
  const md = Math.hypot(dx, dz) || 0.001;
  const ux = dx / md, uz = dz / md;
  const band = bandForCfg(C, z);
  /* 감속(빙결 등)이 걸리면 같은 비율로 느리게 */
  const slow = sp > 0 && sp < C.baseSpeed ? sp / C.baseSpeed : 1;

  if (!z.strafeDir) z.strafeDir = 1;
  if (z._spacingFlipT == null) { const fr = flipRangeForCfg(C, z); z._spacingFlipT = fr.min + rand() * (fr.max - fr.min); }
  z._spacingFlipT -= dt;
  if (z._spacingFlipT <= 0) {
    z.strafeDir = -z.strafeDir;
    const fr = flipRangeForCfg(C, z);
    z._spacingFlipT = fr.min + rand() * (fr.max - fr.min);
  }
  const px = -uz * z.strafeDir, pz = ux * z.strafeDir;
  const startX = z.x, startZ = z.z;
  let mode = modeForCfg(C, md, z);
  let vx = 0, vz = 0;

  if (mode === 'approach') {
    const stride = Math.min(C.approachSpeed * slow * dt, Math.max(0, md - band.max + 0.05));
    vx = (ux * (C.approachFwd || 0.96) + px * (C.approachLat || 0.18)) * stride;
    vz = (uz * (C.approachFwd || 0.96) + pz * (C.approachLat || 0.18)) * stride;
  } else if (mode === 'strafe') {
    const mid = (band.min + band.max) / 2;
    const corr = clampSpacing((md - mid) * C.bandCorrectGain, -C.bandCorrectMax, C.bandCorrectMax);
    const s = C.strafeSpeed * slow * dt;
    vx = (px + ux * corr) * s; vz = (pz + uz * corr) * s;
  } else if (mode === 'retreat') {
    if ((z._spacingHoldT || 0) > 0) { mode = 'hold'; z._spacingHoldT = Math.max(0, z._spacingHoldT - dt); }
    else {
      const s = C.retreatSpeed * slow * dt;
      vx = (-ux * (C.retreatBack || 0.9) + px * (C.retreatLat || 0.35)) * s;
      vz = (-uz * (C.retreatBack || 0.9) + pz * (C.retreatLat || 0.35)) * s;
    }
  } else { /* hold: 아주 가까움 → 제자리 숨 고르기 (접촉 밀어내기·평타는 기존 로직) */
    z._spacingHoldT = C.holdDur;
  }

  const want = Math.hypot(vx, vz);
  if (want > 1e-9) {
    const np = clip({ x: z.x + vx, z: z.z + vz }, z.r);
    z.x = np.x; z.z = np.z;
    let moved = Math.hypot(z.x - startX, z.z - startZ);
    /* 후퇴는 벽·경계를 따라 옆으로 미끄러져도 플레이어와 거리가 벌어지지 않으면 막힌 것으로 본다 */
    if (mode === 'retreat' && Math.hypot(hero.x - z.x, hero.z - z.z) - md < want * 0.25) moved = 0;
    if (moved < want * C.blockedRatio) {
      if (mode === 'retreat') {
        z.x = startX; z.z = startZ;
        z._spacingHoldT = C.holdDur;
        mode = 'hold';
      } else {
        z.strafeDir = -z.strafeDir;
        const qx = -uz * z.strafeDir, qz = ux * z.strafeDir;
        const sl = clip({ x: startX + qx * want, z: startZ + qz * want }, z.r);
        if (Math.hypot(sl.x - startX, sl.z - startZ) > moved) { z.x = sl.x; z.z = sl.z; }
        else { z.x = startX; z.z = startZ; }
      }
    }
  }
  const nd = Math.hypot(hero.x - z.x, hero.z - z.z);
  z._spacingPilot = { archetype: archKey, mode: mode, dist: +nd.toFixed(3), bandMin: band.min, bandMax: band.max, dir: z.strafeDir, flipT: +Math.max(0, z._spacingFlipT).toFixed(3) };
  return { archetype: archKey, mode: mode, x: z.x, z: z.z, dist: nd, band: band };
}

/**
 * heavy 파일럿 이동 한 프레임. 호출 측에서 spacingPilotActive 확인 후 호출.
 * 반환 { archetype, mode, x, z, dist, band }
 */
export function stepHeavySpacingPilot(z, hero, sp, dt, clipWorld, rng) {
  return stepSpacingWithCfg(HEAVY_SPACING_CFG, 'heavy', z, hero, sp, dt, clipWorld, rng);
}

/**
 * 4대 아키타입 간격 AI 이동 한 프레임. 호출 측에서 archetypeSpacingActive 확인 후 호출.
 */
export function stepArchetypeSpacing(z, hero, sp, dt, clipWorld, rng) {
  const key = archetypeSpacingKey(z);
  if (!key) return null;
  return stepSpacingWithCfg(ARCHETYPE_SPACING_CFG[key], key, z, hero, sp, dt, clipWorld, rng);
}
