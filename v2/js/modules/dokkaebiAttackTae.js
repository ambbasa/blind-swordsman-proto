/* v2/js/modules/dokkaebiAttackTae.js — v703 도깨비 소울라이크 TAE(TimeAct Event) 공격 파이프라인
 * - AAA 소울라이크(엘든 링·세키로)의 핵심 4원칙을 도깨비 실제 공격 클립(Attack 5.20s / Slam 2.17s) 위에 1:1 구현:
 *   1) 타임라인 이벤트 주도 구조(SSOT): Tracking → Rotation Lock → Delayed Hold(엇박) → Burst → Hitbox Active → Parry Window → Combo Branch → Recovery
 *   2) 비선형 재생 속도 커브(PlayRate): 예비 감속(0.20~0.26x)으로 긴장감을 쌓고 타격 순간(1.90~2.25x)으로 폭발 스냅
 *   3) 무기 소켓 스윕 히트박스(Hilt → Tip): 도깨비 금쇄봉(dokkaebi_kanabo) 실제 본 행렬의 손잡이~끝단 선분을 4단 서브스텝 보간 충돌 검사
 *   4) 모션 워핑 전진 스텝 & 히트스톱(0.068s): 타격 접촉 순간 정확한 월드 좌표에서 스파크·경직 동기화
 */
import { bossTurnKey } from './bossTurnRate.js?v=v718';
import { clamp01 } from './mathUtil.js?v=v718';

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
    holdEnd: 0.400,
    hitStart: 0.455,     // 운동 사슬 시차 반영: 정면 횡참 스윕 판정 ON
    hitEnd: 0.625,       // 왼쪽 오버슈트 팔로우스루 판정 OFF
    parryStart: 0.400,   // 금빛 패링 스위트스팟 ON
    parryEnd: 0.560,
    comboStart: 0.690,   // 거리·각도 분기 창
    comboEnd: 0.900,
    rateTrack: 0.94,
    rateHold: 0.20,      // 부드러운 살아있는 엇박 감속
    rateBurst: 2.22,     // 유체 채찍 가속 스윙
    rateRecover: 0.74,   // 묵직한 반동·회수
    lungeMaxM: 2.20,     // 모션 워핑 최대 전진 거리(m)
    hitstopSec: 0.082,
    dmgMul: 0.85,
    poiseDmg: 1.60
  },
  kanabo_overhead_slam: {
    label: '천둥 내려찍기 (Slam · 모캡 실측)',
    clip: 'slam',
    clipDur: 1.625,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.154,
    hitPeak: 0.256,
    trackEnd: 0.115,     // f=4~5 머리 위 거양 정점(2.61m) 직전 회전 잠금
    holdStart: 0.100,
    holdEnd: 0.180,      // f=4~6 정점 긴장 엇박 감속
    hitStart: 0.205,     // f=8~12 수직 강타 → 지면 충격(f=11)
    hitEnd: 0.315,
    parryStart: 0.180,   // f=7~11 패링 스위트스팟
    parryEnd: 0.300,
    comboStart: 0.580,   // 지면 박힘 해제 후 분기 창
    comboEnd: 0.860,
    rateTrack: 0.70,
    rateHold: 0.16,      // 머리 위 긴장 엇박 감속
    rateBurst: 2.18,     // 수직 채찍 강타
    rateRecover: 0.72,   // 지면 반동 후 거양 회복
    lungeMaxM: 2.45,
    hitstopSec: 0.098,
    dmgMul: 1.15,
    poiseDmg: 2.15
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
    holdStart: 0.230,
    holdEnd: 0.410,
    hitStart: 0.455,
    hitEnd: 0.625,
    parryStart: 0.410,
    parryEnd: 0.560,
    comboStart: 0.695,
    comboEnd: 0.900,
    rateTrack: 0.90,
    rateHold: 0.14,      // 극단적 엇박 롤캐치 (부드러운 60fps 감속)
    rateBurst: 2.42,     // 초고속 강타
    rateRecover: 0.68,
    lungeMaxM: 2.35,
    hitstopSec: 0.094,
    dmgMul: 1.05,
    poiseDmg: 1.95
  },
  kanabo_backhand_sweep: {
    label: '역수 횡파 (좌→우 반격 베기 · 모캡 실측)',
    clip: 'attackbackhand',
    clipDur: 2.042,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.163,
    hitPeak: 0.265,
    trackEnd: 0.145,     // f=7~8 하단 코일 완료 후 회전 잠금
    holdStart: 0.120,
    holdEnd: 0.190,      // f=6~9 역수 예비 홀드
    hitStart: 0.205,     // f=10~16 정면 고속 횡참(피크 f=13, 전진 +0.21m)
    hitEnd: 0.325,
    parryStart: 0.190,   // f=10~14 패링 스위트스팟
    parryEnd: 0.310,
    comboStart: 0.420,
    comboEnd: 0.780,
    rateTrack: 0.76,
    rateHold: 0.18,
    rateBurst: 2.20,
    rateRecover: 0.78,
    lungeMaxM: 2.05,
    hitstopSec: 0.078,
    dmgMul: 0.90,
    poiseDmg: 1.65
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
    holdStart: 0.250,
    holdEnd: 0.395,
    hitStart: 0.460,
    hitEnd: 0.625,
    parryStart: 0.410,
    parryEnd: 0.570,
    comboStart: 0.700,
    comboEnd: 0.900,
    rateTrack: 0.88,
    rateHold: 0.18,
    rateBurst: 2.35,
    rateRecover: 0.70,
    lungeMaxM: 2.25,
    hitstopSec: 0.092,
    dmgMul: 1.08,
    poiseDmg: 2.05
  },
  kanabo_ram_thrust: {
    label: '파성 돌진 찌르기 (원거리 견제 · 모캡 실측)',
    clip: 'attackthrust',
    clipDur: 1.750,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.119,
    hitPeak: 0.191,
    trackEnd: 0.115,     // f=5 챔버 수축 최저속 시점 회전 잠금
    holdStart: 0.090,
    holdEnd: 0.145,      // f=4~6 챔버 엇박
    hitStart: 0.145,     // f=6~11 전방 관통 돌진(피크 f=8)
    hitEnd: 0.255,
    parryStart: 0.140,   // f=6~10 패링 스위트스팟
    parryEnd: 0.250,
    comboStart: 0.360,
    comboEnd: 0.760,
    rateTrack: 0.72,
    rateHold: 0.16,
    rateBurst: 2.35,
    rateRecover: 0.76,
    lungeMaxM: 3.10,
    hitstopSec: 0.086,
    dmgMul: 0.96,
    poiseDmg: 1.75
  },
  kanabo_double_cleave: {
    label: '쌍격 연참 (4연격 피니셔 콤보 · 모캡 실측)',
    clip: 'attackcombo2',
    clipDur: 4.333,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.077,
    hitPeak: 0.106,
    trackEnd: 0.075,     // f=7~8 1타 예비 종료 시점 회전 잠금
    holdStart: 0.050,
    holdEnd: 0.086,      // f=6~9 첫 타 엇박
    hitStart: 0.087,     // 4연타(f=11, 27, 43, 62 내려찍기 피니셔) 멀티히트 구간
    hitEnd: 0.625,
    parryStart: 0.075,   // 전 4연타 패링 대응 구간
    parryEnd: 0.620,
    comboStart: 0.720,
    comboEnd: 0.920,
    rateTrack: 0.84,
    rateHold: 0.22,
    rateBurst: 1.78,
    rateRecover: 0.84,
    lungeMaxM: 2.60,
    hitstopSec: 0.076,
    dmgMul: 1.18,
    poiseDmg: 2.25
  },
  kanabo_meteor_leap: {
    label: '유성 도약 내려찍기 (공중 강타 · 모캡 실측)',
    clip: 'attackleapslam',
    clipDur: 2.667,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.219,
    hitPeak: 0.250,
    trackEnd: 0.185,     // f=12~14 공중 정점(2.52m) 도달 직전 회전 잠금
    holdStart: 0.160,
    holdEnd: 0.230,      // f=11~14 체공 정점 엇박 홀드
    hitStart: 0.230,     // f=15~19 수직 강하 및 지면 강타(f=18)
    hitEnd: 0.305,
    parryStart: 0.210,   // f=14~19 패링 스위트스팟
    parryEnd: 0.310,
    comboStart: 0.560,
    comboEnd: 0.850,
    rateTrack: 0.76,
    rateHold: 0.16,
    rateBurst: 2.38,
    rateRecover: 0.76,
    lungeMaxM: 3.70,
    hitstopSec: 0.108,
    dmgMul: 1.32,
    poiseDmg: 2.60
  },
  kanabo_hurricane_spin: {
    label: '선풍 회전 강타 (광역 어퍼 스윕 · 모캡 실측)',
    clip: 'attackwhirlwind',
    clipDur: 1.792,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.070,
    hitPeak: 0.116,
    trackEnd: 0.070,     // f=3 저자세 코일 완료 시점 회전 잠금
    holdStart: 0.040,
    holdEnd: 0.090,      // f=2~4 저자세 예비 엇박
    hitStart: 0.090,     // f=4~9 고속 상향 회전 스윕(피크 f=5)
    hitEnd: 0.220,
    parryStart: 0.080,   // f=4~8 패링 스위트스팟
    parryEnd: 0.210,
    comboStart: 0.340,
    comboEnd: 0.750,
    rateTrack: 0.66,
    rateHold: 0.15,
    rateBurst: 2.15,
    rateRecover: 0.76,
    lungeMaxM: 2.65,
    hitstopSec: 0.086,
    dmgMul: 1.16,
    poiseDmg: 2.20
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
    holdStart: 0.520,
    holdEnd: 0.615,
    hitStart: 0.200,
    hitEnd: 0.745,
    parryStart: 0.175,
    parryEnd: 0.725,
    comboStart: 0.810,
    comboEnd: 0.950,
    rateTrack: 1.00,
    rateHold: 0.28,
    rateBurst: 2.20,
    rateRecover: 0.70,
    lungeMaxM: 3.40,
    hitstopSec: 0.098,
    dmgMul: 1.38,
    poiseDmg: 2.65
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
    holdStart: 0.135,
    holdEnd: 0.265,
    hitStart: 0.300,
    hitEnd: 0.810,
    parryStart: 0.270,
    parryEnd: 0.800,
    comboStart: 0.840,
    comboEnd: 0.950,
    rateTrack: 0.70,
    rateHold: 0.32,
    rateBurst: 1.32,
    rateRecover: 0.78,
    lungeMaxM: 4.55,
    hitstopSec: 0.096,
    dmgMul: 1.24,
    poiseDmg: 2.45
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
    holdStart: 0.260,
    holdEnd: 0.410,
    hitStart: 0.415,
    hitEnd: 0.560,
    parryStart: 0.385,
    parryEnd: 0.545,
    comboStart: 0.720,
    comboEnd: 0.900,
    rateTrack: 1.80,
    rateHold: 0.78,
    rateBurst: 3.50,
    rateRecover: 1.80,
    lungeMaxM: 2.70,
    hitstopSec: 0.112,
    dmgMul: 1.48,
    poiseDmg: 3.10
  },
  kanabo_spell_cast: {
    label: '도깨비불 영창 시전 (Cast · 모캡 실측)',
    clip: 'cast',
    clipDur: 2.167,
    startU: 0.00,
    endU: 0.98,
    windEnd: 0.346,
    hitPeak: 0.577,
    trackEnd: 0.320,     // f=17~18 양손 거양 영창 진입 시점 회전 잠금
    holdStart: 0.275,
    holdEnd: 0.375,      // f=15~19 영창 축적 홀드
    hitStart: 0.385,     // f=20~33 2연 영창 방출 구간(f=20, f=30)
    hitEnd: 0.635,
    parryStart: 0.345,
    parryEnd: 0.625,
    comboStart: 0.740,
    comboEnd: 0.920,
    rateTrack: 0.84,
    rateHold: 0.24,
    rateBurst: 1.68,
    rateRecover: 0.80,
    lungeMaxM: 0.75,
    hitstopSec: 0.072,
    dmgMul: 1.05,
    poiseDmg: 1.70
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
  if (m && m.branchKind === 'cast') return 'kanabo_spell_cast';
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

/** 타격 적중 시 도깨비 TAE 히트스톱·카메라 펀치·접촉 스파크 피드백을 실행한다. */
export function triggerDokkaebiTaeHitFx(rt, m) {
  if (!rt || !m || !m._taeContact || m._taeFxFired) return;
  m._taeFxFired = true;
  const mv = DOKKAEBI_TAE_MOVES[resolveDokkaebiMoveKey(m)] || DOKKAEBI_TAE_MOVES.kanabo_heavy_cleave;
  const hitstop = m._taeHitstopSec || mv.hitstopSec || 0.082;
  if (rt.addHitstop) rt.addHitstop(hitstop);
  if (rt.S) {
    const w = clamp01((hitstop - 0.060) / 0.050);
    const camPunch = Math.round((1.8 + w * 1.8) * 100) / 100;
    const shake = Math.round((0.26 + w * 0.26) * 100) / 100;
    const reduced = !!(rt.a11yShake && rt.a11yShake()) || !!(rt.reducedMotion && rt.reducedMotion());
    if (!reduced) rt.S.shake = Math.min(1.0, Math.max(rt.S.shake || 0, shake));
    rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, camPunch));
    if (camPunch >= 2.2 && rt.three && rt.three.bloom && rt.three.bloom.pulseChromatic) {
      rt.three.bloom.pulseChromatic(Math.min(1.0, camPunch / 4.2));
    }
  }
  if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnSparks) {
    rt.three.vfx3d.spawnSparks(m._taeContact.contactX, m._taeContact.contactZ, 18, { y: m._taeContact.contactY, color: 0xffb84a, speed: 5.6 });
  }
}
