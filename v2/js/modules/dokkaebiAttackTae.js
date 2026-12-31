/* v2/js/modules/dokkaebiAttackTae.js — v703 도깨비 소울라이크 TAE(TimeAct Event) 공격 파이프라인
 * - AAA 소울라이크(엘든 링·세키로)의 핵심 4원칙을 도깨비 실제 공격 클립(Attack 5.20s / Slam 2.17s) 위에 1:1 구현:
 *   1) 타임라인 이벤트 주도 구조(SSOT): Tracking → Rotation Lock → Delayed Hold(엇박) → Burst → Hitbox Active → Parry Window → Combo Branch → Recovery
 *   2) 비선형 재생 속도 커브(PlayRate): 예비 감속(0.20~0.26x)으로 긴장감을 쌓고 타격 순간(1.90~2.25x)으로 폭발 스냅
 *   3) 무기 소켓 스윕 히트박스(Hilt → Tip): 도깨비 금쇄봉(dokkaebi_kanabo) 실제 본 행렬의 손잡이~끝단 선분을 4단 서브스텝 보간 충돌 검사
 *   4) 모션 워핑 전진 스텝 & 히트스톱(0.068s): 타격 접촉 순간 정확한 월드 좌표에서 스파크·경직 동기화
 */
import { bossTurnKey } from './bossTurnRate.js?v=v714';
import { clamp01 } from './mathUtil.js?v=v714';

export const DOKKAEBI_KANABO_LOCAL = {
  hiltY: 0.45,
  tipY: 1.72,
  bladeRadius: 0.62,
  slotPos: [-0.0329, 0.0859, -0.2284],
  slotRotDeg: [155.45, 59.89, 135.23],
  scaleMul: 1.168
};

export const DOKKAEBI_TAE_MOVES = {
  kanabo_heavy_cleave: {
    label: '금쇄봉 대횡참 (기본 1타)',
    clip: 'attack',
    clipDur: 2.000,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.370,
    hitPeak: 0.535,
    trackEnd: 0.240,     // 수평 예비 동작 완료 후 회전 완전 잠금 (0°/s)
    holdStart: 0.240,
    holdEnd: 0.375,
    hitStart: 0.455,     // 운동 사슬 시차 반영: 정면 횡참 스윕 판정 ON
    hitEnd: 0.625,       // 왼쪽 오버슈트 팔로우스루 판정 OFF
    parryStart: 0.410,   // 금빛 패링 스위트스팟 ON
    parryEnd: 0.545,
    comboStart: 0.690,   // 거리·각도 분기 창
    comboEnd: 0.900,
    rateTrack: 0.96,
    rateHold: 0.34,      // 부드러운 살아있는 엇박 감속
    rateBurst: 1.92,     // 유체 채찍 가속 스윙
    rateRecover: 0.82,   // 묵직한 반동·회수
    lungeMaxM: 1.95,     // 모션 워핑 최대 전진 거리(m)
    hitstopSec: 0.068,
    dmgMul: 0.85,
    poiseDmg: 1.4
  },
  kanabo_overhead_slam: {
    label: '천둥 내려찍기 (Slam)',
    clip: 'slam',
    clipDur: 2.000,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.380,
    hitPeak: 0.570,
    trackEnd: 0.245,     // 머리 위 거양 완료 후 회전 잠금
    holdStart: 0.245,
    holdEnd: 0.385,
    hitStart: 0.485,     // 상체 선행 다이브 → 무기 지면 강타 판정 ON
    hitEnd: 0.645,
    parryStart: 0.435,
    parryEnd: 0.575,
    comboStart: 0.710,
    comboEnd: 0.910,
    rateTrack: 0.90,
    rateHold: 0.30,      // 머리 위 긴장 엇박 감속
    rateBurst: 1.88,     // 수직 채찍 강타
    rateRecover: 0.76,   // 지면 반동 후 거양 회복
    lungeMaxM: 2.20,
    hitstopSec: 0.082,
    dmgMul: 1.15,
    poiseDmg: 1.9
  },
  kanabo_delayed_crush: {
    label: '엇박 파쇄격 (롤캐치 파생)',
    clip: 'attack',
    clipDur: 2.000,
    startU: 0.02,
    endU: 0.98,
    windEnd: 0.385,
    hitPeak: 0.535,
    trackEnd: 0.235,
    holdStart: 0.235,
    holdEnd: 0.390,
    hitStart: 0.455,
    hitEnd: 0.625,
    parryStart: 0.415,
    parryEnd: 0.545,
    comboStart: 0.695,
    comboEnd: 0.900,
    rateTrack: 0.92,
    rateHold: 0.22,      // 극단적 엇박 롤캐치 (부드러운 60fps 감속)
    rateBurst: 2.12,     // 초고속 강타
    rateRecover: 0.74,
    lungeMaxM: 2.10,
    hitstopSec: 0.078,
    dmgMul: 1.05,
    poiseDmg: 1.7
  },
  kanabo_backhand_sweep: {
    label: '역수 횡파 (좌→우 반격 베기)',
    clip: 'attackbackhand',
    clipDur: 1.900,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.370,
    hitPeak: 0.540,
    trackEnd: 0.250,
    holdStart: 0.250,
    holdEnd: 0.370,
    hitStart: 0.450,
    hitEnd: 0.620,
    parryStart: 0.415,
    parryEnd: 0.550,
    comboStart: 0.690,
    comboEnd: 0.900,
    rateTrack: 0.98,
    rateHold: 0.34,
    rateBurst: 1.98,
    rateRecover: 0.84,
    lungeMaxM: 1.85,
    hitstopSec: 0.066,
    dmgMul: 0.90,
    poiseDmg: 1.45
  },
  kanabo_earth_uppercut: {
    label: '지축 올려치기 (저공 띄우기)',
    clip: 'attackuppercut',
    clipDur: 2.000,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.380,
    hitPeak: 0.550,
    trackEnd: 0.255,
    holdStart: 0.255,
    holdEnd: 0.380,
    hitStart: 0.460,
    hitEnd: 0.625,
    parryStart: 0.420,
    parryEnd: 0.555,
    comboStart: 0.700,
    comboEnd: 0.900,
    rateTrack: 0.90,
    rateHold: 0.28,
    rateBurst: 2.05,
    rateRecover: 0.78,
    lungeMaxM: 2.00,
    hitstopSec: 0.078,
    dmgMul: 1.08,
    poiseDmg: 1.8
  },
  kanabo_ram_thrust: {
    label: '파성 돌진 찌르기 (원거리 견제)',
    clip: 'attackthrust',
    clipDur: 1.850,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.370,
    hitPeak: 0.540,
    trackEnd: 0.250,
    holdStart: 0.250,
    holdEnd: 0.375,
    hitStart: 0.465,
    hitEnd: 0.620,
    parryStart: 0.425,
    parryEnd: 0.550,
    comboStart: 0.695,
    comboEnd: 0.900,
    rateTrack: 0.95,
    rateHold: 0.30,
    rateBurst: 2.15,
    rateRecover: 0.80,
    lungeMaxM: 2.75,
    hitstopSec: 0.072,
    dmgMul: 0.96,
    poiseDmg: 1.55
  },
  kanabo_double_cleave: {
    label: '쌍격 연참 (우→좌→우 2연타)',
    clip: 'attackcombo2',
    clipDur: 2.600,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.240,
    hitPeak: 0.380,
    trackEnd: 0.190,
    holdStart: 0.190,
    holdEnd: 0.265,
    hitStart: 0.320,
    hitEnd: 0.745,
    parryStart: 0.290,
    parryEnd: 0.720,
    comboStart: 0.790,
    comboEnd: 0.930,
    rateTrack: 0.96,
    rateHold: 0.38,
    rateBurst: 1.78,
    rateRecover: 0.80,
    lungeMaxM: 2.35,
    hitstopSec: 0.064,
    dmgMul: 1.18,
    poiseDmg: 2.0
  },
  kanabo_meteor_leap: {
    label: '유성 도약 내려찍기 (공중 강타)',
    clip: 'attackleapslam',
    clipDur: 2.200,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.440,
    hitPeak: 0.620,
    trackEnd: 0.240,
    holdStart: 0.340,
    holdEnd: 0.470,
    hitStart: 0.560,
    hitEnd: 0.700,
    parryStart: 0.520,
    parryEnd: 0.635,
    comboStart: 0.760,
    comboEnd: 0.930,
    rateTrack: 0.96,
    rateHold: 0.42,
    rateBurst: 2.15,
    rateRecover: 0.76,
    lungeMaxM: 3.40,
    hitstopSec: 0.090,
    dmgMul: 1.32,
    poiseDmg: 2.3
  },
  kanabo_hurricane_spin: {
    label: '선풍 360° 회전 강타 (광역 회오리)',
    clip: 'attackwhirlwind',
    clipDur: 2.200,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.260,
    hitPeak: 0.520,
    trackEnd: 0.210,
    holdStart: 0.190,
    holdEnd: 0.280,
    hitStart: 0.320,
    hitEnd: 0.690,
    parryStart: 0.300,
    parryEnd: 0.640,
    comboStart: 0.760,
    comboEnd: 0.930,
    rateTrack: 0.95,
    rateHold: 0.36,
    rateBurst: 2.05,
    rateRecover: 0.80,
    lungeMaxM: 2.40,
    hitstopSec: 0.072,
    dmgMul: 1.16,
    poiseDmg: 1.95
  },
  kanabo_berserk_rampage3: {
    label: '광폭 3연격 도약 피니셔 (난무)',
    clip: 'attackrampage3',
    clipDur: 3.000,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.160,
    hitPeak: 0.690,
    trackEnd: 0.130,
    holdStart: 0.530,
    holdEnd: 0.605,
    hitStart: 0.200,
    hitEnd: 0.745,
    parryStart: 0.180,
    parryEnd: 0.715,
    comboStart: 0.810,
    comboEnd: 0.950,
    rateTrack: 1.02,
    rateHold: 0.44,
    rateBurst: 1.92,
    rateRecover: 0.76,
    lungeMaxM: 3.10,
    hitstopSec: 0.084,
    dmgMul: 1.38,
    poiseDmg: 2.4
  },
  kanabo_antler_rush: {
    label: '도깨비 뿔 박치기 돌진 (실측 하이브리드 모캡)',
    clip: 'attackantlerrush',
    clipDur: 4.200,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.240,
    hitPeak: 0.780,
    trackEnd: 0.200,
    holdStart: 0.140,
    holdEnd: 0.250,
    hitStart: 0.300,
    hitEnd: 0.810,
    parryStart: 0.280,
    parryEnd: 0.790,
    comboStart: 0.840,
    comboEnd: 0.950,
    rateTrack: 0.72,
    rateHold: 0.50,
    rateBurst: 1.15,
    rateRecover: 0.85,
    lungeMaxM: 4.20,
    hitstopSec: 0.082,
    dmgMul: 1.24,
    poiseDmg: 2.2
  },
  kanabo_mocap_overhead_slam: {
    label: '양손 대내려찍기 (AttackOverheadSlam · IK 모캡)',
    clip: 'attackoverheadslam',
    clipDur: 7.667,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.400,
    hitPeak: 0.505,
    trackEnd: 0.340,
    holdStart: 0.270,
    holdEnd: 0.400,
    hitStart: 0.415,
    hitEnd: 0.560,
    parryStart: 0.390,
    parryEnd: 0.530,
    comboStart: 0.720,
    comboEnd: 0.900,
    rateTrack: 1.85,
    rateHold: 1.15,
    rateBurst: 3.10,
    rateRecover: 2.00,
    lungeMaxM: 2.40,
    hitstopSec: 0.095,
    dmgMul: 1.48,
    poiseDmg: 2.8
  }
};

try {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem('siman_motion_overrides_v1');
    const ov = raw ? JSON.parse(raw) : null;
    if (ov && ov.dokkaebiTae) {
      for (const k of Object.keys(ov.dokkaebiTae)) {
        if (DOKKAEBI_TAE_MOVES[k] && ov.dokkaebiTae[k]) {
          Object.assign(DOKKAEBI_TAE_MOVES[k], ov.dokkaebiTae[k]);
        }
      }
    }
    if (ov && ov.weaponTransforms && ov.weaponTransforms.dokkaebi) {
      const wt = ov.weaponTransforms.dokkaebi;
      if (Array.isArray(wt.slotPos) && wt.slotPos.length === 3) DOKKAEBI_KANABO_LOCAL.slotPos = wt.slotPos.map(Number);
      if (Array.isArray(wt.slotRotDeg) && wt.slotRotDeg.length === 3) DOKKAEBI_KANABO_LOCAL.slotRotDeg = wt.slotRotDeg.map(Number);
      if (Number.isFinite(wt.scaleMul)) DOKKAEBI_KANABO_LOCAL.scaleMul = Number(wt.scaleMul);
      if (Number.isFinite(wt.tipY)) DOKKAEBI_KANABO_LOCAL.tipY = Number(wt.tipY);
    }
  }
} catch (_) { /* non-fatal */ }

export function isDokkaebiBoss(z) {
  return bossTurnKey(z) === 'dokkaebi_boss';
}

export function resolveDokkaebiMoveKey(m) {
  if (m && m.taeMove && DOKKAEBI_TAE_MOVES[m.taeMove]) return m.taeMove;
  if (m && m.branchKind === 'delayed_cleave') return 'kanabo_delayed_crush';
  if (m && m.branchKind === 'backhand') return 'kanabo_backhand_sweep';
  if (m && m.branchKind === 'uppercut') return 'kanabo_earth_uppercut';
  if (m && m.branchKind === 'thrust') return 'kanabo_ram_thrust';
  if (m && m.branchKind === 'double_cleave') return 'kanabo_double_cleave';
  if (m && m.branchKind === 'leap_slam') return 'kanabo_meteor_leap';
  if (m && m.branchKind === 'whirlwind') return 'kanabo_hurricane_spin';
  if (m && m.branchKind === 'rampage3') return 'kanabo_berserk_rampage3';
  if (m && m.branchKind === 'antler_rush') return 'kanabo_antler_rush';
  if (m && m.branchKind === 'mocap_overhead_slam') return 'kanabo_mocap_overhead_slam';
  return 'kanabo_heavy_cleave';
}

const _taeStateOut = {
  phase: 'tracking',
  playRate: 1.0,
  rotLocked: false,
  hitboxActive: false,
  parryWindow: false,
  comboWindow: false,
  lungeWeight: 0
};

/** 클립 정규화 시간 u ∈ [0, 1] 에서 모든 TAE 이벤트 트랙과 재생 속도를 1회 평가한다 (Zero-GC). */
function _smooth01(t) {
  const c = t < 0 ? 0 : (t > 1 ? 1 : t);
  return c * c * (3 - 2 * c);
}

export function sampleDokkaebiTaeState(moveKey, normU, out) {
  const dst = out || _taeStateOut;
  const mv = DOKKAEBI_TAE_MOVES[moveKey] || DOKKAEBI_TAE_MOVES.kanabo_heavy_cleave;
  const u = clamp01(Number(normU) || 0);

  dst.rotLocked = u >= mv.trackEnd;
  dst.hitboxActive = u >= mv.hitStart && u <= mv.hitEnd;
  dst.parryWindow = u >= mv.parryStart && u <= mv.parryEnd;
  dst.comboWindow = u >= mv.comboStart && u <= mv.comboEnd;

  // C1 연속 속도 커브: 구간 경계에서 절벽 점프 없이 매끄럽게 감속·가속·회수
  const rampIn = 0.065;
  const rampOut = 0.075;
  if (u < mv.holdStart) {
    dst.phase = 'tracking';
    const b = _smooth01((u - (mv.holdStart - rampIn)) / rampIn);
    dst.playRate = mv.rateTrack + (mv.rateHold - mv.rateTrack) * (b * 0.5);
    dst.lungeWeight = 0;
  } else if (u < mv.holdEnd) {
    dst.phase = 'hold';
    const p = (u - mv.holdStart) / Math.max(1e-4, mv.holdEnd - mv.holdStart);
    const dip = Math.sin(Math.PI * p); // 중앙에서 가장 깊게 감속 후 자연스럽게 가속 준비
    const edgeRate = (mv.rateTrack + mv.rateHold) * 0.5;
    dst.playRate = edgeRate + (mv.rateHold - edgeRate) * Math.pow(dip, 0.55);
    dst.lungeWeight = 0.12 * _smooth01(p);
  } else if (u < mv.hitEnd) {
    const p = (u - mv.holdEnd) / Math.max(1e-4, mv.hitEnd - mv.holdEnd);
    dst.phase = dst.hitboxActive ? 'active' : 'burst';
    // 홀드 종료 직후 채찍처럼 매끄럽게 가속 → 타격 피크 통과 후 감속
    const accel = _smooth01(p / 0.28);
    const decel = _smooth01((p - 0.62) / 0.38);
    const peakRate = mv.rateHold + (mv.rateBurst - mv.rateHold) * accel;
    dst.playRate = peakRate + (mv.rateRecover - peakRate) * (decel * 0.65);
    dst.lungeWeight = (1.0 - p * 0.45) * (0.35 + 0.65 * accel);
  } else if (dst.comboWindow) {
    dst.phase = 'combo';
    dst.playRate = mv.rateRecover;
    dst.lungeWeight = 0;
  } else {
    dst.phase = 'recovery';
    const b = _smooth01((u - mv.hitEnd) / rampOut);
    const postHit = mv.rateRecover + (mv.rateBurst - mv.rateRecover) * 0.22;
    dst.playRate = postHit + (mv.rateRecover - postHit) * b;
    dst.lungeWeight = 0;
  }
  return dst;
}

/** 도깨비 금쇄봉 실제 weaponRoot.matrixWorld 에서 hilt/tip 2점을 추출한다 (Zero-GC, 헤드리스 폴백 포함). */
export function resolveDokkaebiKanaboSegment(z, aimA, outHilt, outTip) {
  const hilt = outHilt || { x: 0, y: 1.2, z: 0 };
  const tip = outTip || { x: 0, y: 1.4, z: 0 };
  const ud = z && z.obj && z.obj.userData;
  const roots = ud && ud.weaponRoots;
  const wRoot = (roots && roots.length > 0 && roots[0]) || (ud && ud.glb && ud.glb.weaponRoot) || null;
  if (wRoot && wRoot.matrixWorld && wRoot.matrixWorld.elements) {
    const e = wRoot.matrixWorld.elements;
    // Local Y axis basis of the mounted kanabo mesh
    const ux = e[4], uy = e[5], uz = e[6];
    const ox = e[12], oy = e[13], oz = e[14];
    const hY = DOKKAEBI_KANABO_LOCAL.hiltY;
    const tY = DOKKAEBI_KANABO_LOCAL.tipY;
    const hx = ox + ux * hY, hy = oy + uy * hY, hz = oz + uz * hY;
    const tx = ox + ux * tY, ty = oy + uy * tY, tz = oz + uz * tY;
    if (Number.isFinite(hx) && Number.isFinite(tx) && Math.hypot(tx - (z.x || 0), tz - (z.z || 0)) < 7.0) {
      hilt.x = hx; hilt.y = hy; hilt.z = hz;
      tip.x = tx; tip.y = ty; tip.z = tz;
      return { hilt, tip, fromSocket: true };
    }
  }
  // Deterministic fallback when no 3D matrix is active (unit tests / distant LOD)
  const a = Number.isFinite(aimA) ? aimA : ((z && z.faceAng) || 0);
  const bx = (z && z.x) || 0, bz = (z && z.z) || 0;
  hilt.x = bx + Math.cos(a) * 0.9; hilt.y = 1.15; hilt.z = bz + Math.sin(a) * 0.9;
  tip.x = bx + Math.cos(a) * 3.1; tip.y = 1.20; tip.z = bz + Math.sin(a) * 3.1;
  return { hilt, tip, fromSocket: false };
}

function pointToSegDistSqXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2)) : 0;
  const cx = ax + vx * t, cz = az + vz * t;
  const dx = px - cx, dz = pz - cz;
  return { distSq: dx * dx + dz * dz, cx, cz };
}

/** 4단 서브스텝 스윕 충돌 검사: 이전 프레임~현재 프레임 금쇄봉(hilt→tip) 선분이 플레이어 캡슐을 스쳤는지 판정. */
export function sweepKanaboHitbox(prevHilt, prevTip, curHilt, curTip, heroX, heroZ, heroRadius) {
  const hitR = (heroRadius != null ? heroRadius : 0.65) + DOKKAEBI_KANABO_LOCAL.bladeRadius;
  const hitR2 = hitR * hitR;
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const ax = prevHilt.x + (curHilt.x - prevHilt.x) * k;
    const az = prevHilt.z + (curHilt.z - prevHilt.z) * k;
    const bx = prevTip.x + (curTip.x - prevTip.x) * k;
    const bz = prevTip.z + (curTip.z - prevTip.z) * k;
    const res = pointToSegDistSqXZ(heroX, heroZ, ax, az, bx, bz);
    if (res.distSq <= hitR2) {
      return {
        hit: true,
        contactX: res.cx,
        contactZ: res.cz,
        contactY: (prevTip.y + (curTip.y - prevTip.y) * k + prevHilt.y + (curHilt.y - prevHilt.y) * k) * 0.5,
        dist: Math.sqrt(res.distSq)
      };
    }
  }
  return { hit: false, contactX: curTip.x, contactZ: curTip.z, contactY: curTip.y, dist: Infinity };
}

/** bossEngine.js stepBoss() 1줄 호출용: 도깨비 근접 평타 TAE 상태·회전 잠금·금쇄봉 스윕 판정을 일괄 수행한다. */
export function stepDokkaebiMeleeTae(rt, z, m) {
  if (!rt || !z || !m || m.ranged || !isDokkaebiBoss(z)) return false;
  const taeKey = resolveDokkaebiMoveKey(m);
  const taeU = Math.max(0, Math.min(1, (z.stateT || 0) / Math.max(0.15, m.dur || 0.86)));
  const taeSt = sampleDokkaebiTaeState(taeKey, 0.14 + taeU * 0.42);
  m.taePhase = taeSt.phase;
  m._taeRotLocked = taeSt.rotLocked;
  m._taeLungeMaxM = (DOKKAEBI_TAE_MOVES[taeKey] || DOKKAEBI_TAE_MOVES.kanabo_heavy_cleave).lungeMaxM;
  if (taeSt.hitboxActive) {
    const curSeg = resolveDokkaebiKanaboSegment(z, m.aimA);
    if (m._prevHilt && m._prevTip && !m.hit && rt.S && rt.S.hero) {
      const sw = sweepKanaboHitbox(m._prevHilt, m._prevTip, curSeg.hilt, curSeg.tip, rt.S.hero.x, rt.S.hero.z, 0.65);
      if (sw.hit && curSeg.fromSocket) {
        m._taeContact = sw;
        z.stateT = Math.max(z.stateT, m.tell);
      }
    }
    m._prevHilt = { x: curSeg.hilt.x, y: curSeg.hilt.y, z: curSeg.hilt.z };
    m._prevTip = { x: curSeg.tip.x, y: curSeg.tip.y, z: curSeg.tip.z };
  } else {
    m._prevHilt = null;
    m._prevTip = null;
  }
  return true;
}

/** 타격 적중 시 도깨비 TAE 히트스톱·접촉 스파크 피드백을 실행한다. */
export function triggerDokkaebiTaeHitFx(rt, m) {
  if (!rt || !m || !m._taeContact || m._taeFxFired) return;
  m._taeFxFired = true;
  if (rt.addHitstop) rt.addHitstop(0.068);
  if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnSparks) {
    rt.three.vfx3d.spawnSparks(m._taeContact.contactX, m._taeContact.contactZ, 16, { y: m._taeContact.contactY, color: 0xffb84a, speed: 5.2 });
  }
}
