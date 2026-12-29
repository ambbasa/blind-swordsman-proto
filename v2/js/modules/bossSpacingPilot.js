/* v2/js/modules/bossSpacingPilot.js — v659 Atom 5: 아키타입 1종(중갑/거병형 heavy) 간격 AI 파일럿
 *  - 기획서 SIMAN_SOULSLIKE_BOSS_MOVEMENT_SPEC §2 원칙 ①(간격 싸움·위협 선회), §3.1 중갑/거병형 행
 *  - 월드 단위: 게임 논리 좌표는 미터(기존 BOSS_STRAFE_CFG 4.0~6.2m, 평타 사거리 max(4.2, r+2.9), 보스 반경 ≈1.1m)
 *    → 기획 표의 m 값을 1:1 로 적용. 대치 띠 4.5~6.5m 는 평타 진입 사거리 4.2m 바로 바깥.
 *  - 상태: approach(띠 바깥 → 2.0m/s 전진) / strafe(띠 안 → 1.1m/s 원호 선회, 2.5~3.5초마다 방향 전환, 띠 중앙으로 약한 보정)
 *          retreat(근접 하한 4.5m 미만 → 1.2m/s 물러섬) / hold(물러설 곳이 막혔거나 아주 가까우면 제자리 숨 고르기)
 *  - 페이즈: 2페이즈 선회 방향 유지 ×0.8, 3페이즈 대치 띠 압축(4.3~6.0m, 평타 사거리 4.2m 바깥 유지) + 선회 ×0.7
 *  - 적용 대상: bossTurnRate 매핑이 명시적으로 'heavy' 인 보스만. 나머지(duelist/caster/beast·미지정)는 기존 로직 그대로.
 *  - 평타 후 무작위 백스텝(backstepT)은 기존 로직에 맡긴다. 회전(Atom 2)·평타 스텝(Atom 3)·발걸음 동기화(Atom 4)는 건드리지 않는다.
 */
import { bossTurnKey, BOSS_TURN_ARCHETYPE } from './bossTurnRate.js?v=v666';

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
  blockedRatio: 0.3
});

/** 명시적으로 heavy 로 매핑된 보스만 파일럿 활성 (미지정 보스의 기본값 heavy 는 제외) */
export function spacingPilotActive(z) {
  if (!z) return false;
  return BOSS_TURN_ARCHETYPE[bossTurnKey(z)] === 'heavy';
}

export function heavySpacingBand(z) {
  const C = HEAVY_SPACING_CFG;
  if (z && z.phase3) return { min: C.phase3BandMin, max: C.phase3BandMax };
  return { min: C.bandMin, max: C.bandMax };
}

export function heavyFlipRange(z) {
  const C = HEAVY_SPACING_CFG;
  const m = z && z.phase3 ? C.phase3FlipMul : (z && z.phase2 ? C.phase2FlipMul : 1);
  return { min: C.flipMin * m, max: C.flipMax * m };
}

/** 거리 → 간격 모드 (순수) */
export function heavySpacingMode(md, z) {
  const b = heavySpacingBand(z);
  if (md > b.max) return 'approach';
  if (md >= b.min) return 'strafe';
  if (md < HEAVY_SPACING_CFG.holdBelow) return 'hold';
  return 'retreat';
}

function clampSpacing(v, a, b) { return v < a ? a : (v > b ? b : v); }

/**
 * heavy 파일럿 이동 한 프레임. 호출 측에서 spacingPilotActive 확인 후 호출.
 * 반환 { mode, x, z, dist, band }
 */
export function stepHeavySpacingPilot(z, hero, sp, dt, clipWorld, rng) {
  const C = HEAVY_SPACING_CFG;
  const clip = typeof clipWorld === 'function' ? clipWorld : function (p) { return p; };
  const rand = typeof rng === 'function' ? rng : Math.random;
  const dx = hero.x - z.x, dz = hero.z - z.z;
  const md = Math.hypot(dx, dz) || 0.001;
  const ux = dx / md, uz = dz / md;
  const band = heavySpacingBand(z);
  /* 감속(빙결 등)이 걸리면 같은 비율로 느리게 */
  const slow = sp > 0 && sp < C.baseSpeed ? sp / C.baseSpeed : 1;

  if (!z.strafeDir) z.strafeDir = 1;
  if (z._spacingFlipT == null) { const fr = heavyFlipRange(z); z._spacingFlipT = fr.min + rand() * (fr.max - fr.min); }
  z._spacingFlipT -= dt;
  if (z._spacingFlipT <= 0) {
    z.strafeDir = -z.strafeDir;
    const fr = heavyFlipRange(z);
    z._spacingFlipT = fr.min + rand() * (fr.max - fr.min);
  }
  const px = -uz * z.strafeDir, pz = ux * z.strafeDir;
  const startX = z.x, startZ = z.z;
  let mode = heavySpacingMode(md, z);
  let vx = 0, vz = 0;

  if (mode === 'approach') {
    /* 묵직한 전진: 거의 정면, 약한 사선 */
    const stride = Math.min(C.approachSpeed * slow * dt, Math.max(0, md - band.max + 0.05));
    vx = (ux * 0.96 + px * 0.18) * stride; vz = (uz * 0.96 + pz * 0.18) * stride;
  } else if (mode === 'strafe') {
    const mid = (band.min + band.max) / 2;
    const corr = clampSpacing((md - mid) * C.bandCorrectGain, -C.bandCorrectMax, C.bandCorrectMax); /* + 면 플레이어 쪽으로 */
    const s = C.strafeSpeed * slow * dt;
    vx = (px + ux * corr) * s; vz = (pz + uz * corr) * s;
  } else if (mode === 'retreat') {
    if ((z._spacingHoldT || 0) > 0) { mode = 'hold'; z._spacingHoldT = Math.max(0, z._spacingHoldT - dt); }
    else {
      const s = C.retreatSpeed * slow * dt;
      vx = (-ux * 0.9 + px * 0.35) * s; vz = (-uz * 0.9 + pz * 0.35) * s;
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
        /* 물러설 곳이 막힘 → 숨 고르기 */
        z.x = startX; z.z = startZ;
        z._spacingHoldT = C.holdDur;
        mode = 'hold';
      } else {
        /* 옆걸음·접근이 막히면 방향 반전 후 접선 이동 (기존 v639 규칙과 동일 취지) */
        z.strafeDir = -z.strafeDir;
        const qx = -uz * z.strafeDir, qz = ux * z.strafeDir;
        const sl = clip({ x: startX + qx * want, z: startZ + qz * want }, z.r);
        if (Math.hypot(sl.x - startX, sl.z - startZ) > moved) { z.x = sl.x; z.z = sl.z; }
        else { z.x = startX; z.z = startZ; }
      }
    }
  }
  const nd = Math.hypot(hero.x - z.x, hero.z - z.z);
  z._spacingPilot = { mode: mode, dist: +nd.toFixed(3), bandMin: band.min, bandMax: band.max, dir: z.strafeDir, flipT: +Math.max(0, z._spacingFlipT).toFixed(3) };
  return { mode: mode, x: z.x, z: z.z, dist: nd, band: band };
}
