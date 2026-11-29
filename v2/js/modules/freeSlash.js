/* v2/js/modules/freeSlash.js — 심안: 묵검 v2.0 자유 꺾기 일섬(Hero-Anchored Polyline Slash) + 금지 기물 충돌 엔진
 *
 * 유저가 화면 어느 곳에나 그린 궤적(직선 / ㄱ·ㄴ / ㄷ·Z / W·별)을
 * RDP 단순화 + 각도 코너 검출로 1~5개 직선 구간으로 정제하고,
 * 주인공 현재 위치(hero.x, hero.z)에서 출발하는 3D 바닥(XZ) 연쇄 일섬 경로로 변환한다.
 */

export const CHAIN_DMG_MUL = Object.freeze([1.0, 1.18, 1.38, 1.60, 1.85]);

/** 꺾임 구간 인덱스(0~4)에 따른 연쇄 가속 피해 배율 */
export function segmentDamageMultiplier(segIdx) {
  const i = Math.max(0, Math.min(CHAIN_DMG_MUL.length - 1, segIdx | 0));
  return CHAIN_DMG_MUL[i];
}

/** 점 p에서 선분 a->b까지의 최단 거리 제곱 */
function pointToSegDistSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-8) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const cx = ax + dx * t, cy = ay + dy * t;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

/** Ramer-Douglas-Peucker 폴리라인 단순화 (순수 함수) */
export function simplifyRDP(pts, eps) {
  if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
  const eps2 = eps * eps;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD2 = -1, idx = -1;
    const a = pts[s], b = pts[e];
    for (let i = s + 1; i < e; i++) {
      const d2 = pointToSegDistSq(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y);
      if (d2 > maxD2) { maxD2 = d2; idx = i; }
    }
    if (maxD2 > eps2 && idx > s && idx < e) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/**
 * 단순화된 꼭짓점에서 미세 떨림·완만한 곡선 코너를 병합해 깔끔한 꺾임 꼭짓점만 남긴다.
 * - minSegPx: 이보다 짧은 미세 꼬리 구간은 병합
 * - minTurnDeg: 이 각도(기본 68°) 미만으로 살짝 휜 구간은 직선으로 통합
 * - 한 손 둥근 U자 곡선 보정: 짧은 호(<= 72px)에서 같은 방향으로 연속 꺾인 2개 꼭짓점은 1개 정점으로 병합
 */
export function extractCleanVertices(rawPts, opts) {
  opts = opts || {};
  if (!rawPts || rawPts.length < 2) return [];
  const minSegPx = opts.minSegPx != null ? opts.minSegPx : 22;
  const minTurnRad = ((opts.minTurnDeg != null ? opts.minTurnDeg : 68) * Math.PI) / 180;
  const eps = opts.rdpEps != null ? opts.rdpEps : 13;

  // 0) 직선 스와이프 보호: 모바일 엄지 스와이프의 자연스러운 완만한 호(최대 이탈 < 10.5% 및 < 16px)는 무조건 1직선 처리
  const a0 = rawPts[0], b0 = rawPts[rawPts.length - 1];
  const chordLen = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  if (chordLen >= 18) {
    let maxDev2 = 0;
    for (let i = 1; i < rawPts.length - 1; i++) {
      const d2 = pointToSegDistSq(rawPts[i].x, rawPts[i].y, a0.x, a0.y, b0.x, b0.y);
      if (d2 > maxDev2) maxDev2 = d2;
    }
    const maxDev = Math.sqrt(maxDev2);
    if (maxDev < Math.max(16, chordLen * 0.105)) {
      return [a0, b0];
    }
  }

  // 1) RDP 단순화
  let v = simplifyRDP(rawPts, eps);
  if (v.length < 2) return [];

  // 2) 너무 짧은 인접 꼭짓점 제거 (끝점은 항상 보존)
  const dedup = [v[0]];
  for (let i = 1; i < v.length; i++) {
    const prev = dedup[dedup.length - 1];
    const d = Math.hypot(v[i].x - prev.x, v[i].y - prev.y);
    if (i === v.length - 1) {
      if (d < minSegPx * 0.5 && dedup.length >= 2) dedup[dedup.length - 1] = v[i];
      else dedup.push(v[i]);
    } else if (d >= minSegPx) {
      dedup.push(v[i]);
    }
  }
  v = dedup;
  if (v.length <= 2) return v;

  // 2.5) 한 손 둥근 U/V 곡선 보정: 짧은 호(<= 72px)에서 같은 방향으로 연속 꺾이면 1개 정점으로 병합
  const curveBridgePx = opts.curveBridgePx != null ? opts.curveBridgePx : 72;
  let merged = true;
  while (merged && v.length >= 4) {
    merged = false;
    for (let i = 1; i < v.length - 2; i++) {
      const a = v[i - 1], b = v[i], c = v[i + 1], d = v[i + 2];
      const bc = Math.hypot(c.x - b.x, c.y - b.y);
      if (bc > curveBridgePx) continue;
      const v1x = b.x - a.x, v1y = b.y - a.y;
      const v2x = c.x - b.x, v2y = c.y - b.y;
      const v3x = d.x - c.x, v3y = d.y - c.y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y), l3 = Math.hypot(v3x, v3y);
      if (l1 < 1e-4 || l2 < 1e-4 || l3 < 1e-4) continue;
      const cr1 = v1x * v2y - v1y * v2x;
      const cr2 = v2x * v3y - v2y * v3x;
      if (cr1 * cr2 <= 0) continue; // 반대 방향(S/Z 꺾기)은 보존
      const cos1 = (v1x * v2x + v1y * v2y) / (l1 * l2);
      const cos2 = (v2x * v3x + v2y * v3y) / (l2 * l3);
      if (cos1 < 0.93 && cos2 < 0.93) {
        const apex = { x: (b.x + c.x) * 0.5, y: (b.y + c.y) * 0.5 };
        v.splice(i, 2, apex);
        merged = true;
        break;
      }
    }
  }

  // 3) 꺾임 각도가 minTurnRad 미만인 중간 꼭짓점은 직선으로 병합
  const cosLimit = Math.cos(minTurnRad);
  const corners = [v[0]];
  for (let i = 1; i < v.length - 1; i++) {
    const a = corners[corners.length - 1];
    const b = v[i];
    const c = v[i + 1];
    const v1x = b.x - a.x, v1y = b.y - a.y;
    const v2x = c.x - b.x, v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const cosAng = (v1x * v2x + v1y * v2y) / (l1 * l2);
    // cosAng <= cosLimit 이면 minTurnDeg 이상 뚜렷하게 꺾인 코너
    if (cosAng <= cosLimit) corners.push(b);
  }
  corners.push(v[v.length - 1]);
  return corners;
}

/**
 * 화면 2D 델타(dx, dy)를 현재 쿼터뷰 카메라(+camOff=(+X, +Y, +Z)) 기준 3D 바닥(XZ) 벡터로 변환한다.
 * - 화면 오른쪽(+dx) -> 월드 (+1/√2, -1/√2)
 * - 화면 아래쪽(+dy) -> 월드 (+1/√2, +1/√2)
 */
export function screenDeltaToWorldXZ(dx, dy) {
  const s = Math.SQRT1_2;
  return {
    x: (dx + dy) * s,
    z: (-dx + dy) * s
  };
}

/**
 * 유저가 화면에 그린 2D 궤적(rawPts)을 주인공 기준 3D 바닥 연쇄 일섬 경로로 변환한다.
 * @param {Array<{x:number,y:number}>} rawPts 화면 터치/마우스 좌표열
 * @param {number} maxSegs 현재 허용 일섬 횟수 (1~5)
 * @param {{x:number,z:number}} heroPos 주인공 현재 월드 좌표
 * @param {object} opts { ringR, pxScale, clipFn, minSegM, maxSegM }
 * @returns {{ valid, segments, overflowSegments, totalTurns, usedCount, overflowCount }}
 */
export function buildHeroSlashPlan(rawPts, maxSegs, heroPos, opts) {
  opts = opts || {};
  const cap = Math.max(1, Math.min(5, (maxSegs | 0) || 1));
  const verts = extractCleanVertices(rawPts, opts);
  if (verts.length < 2) {
    return { valid: false, segments: [], overflowSegments: [], screenVertices: [], overflowVertices: [], totalTurns: 0, usedCount: 0, overflowCount: 0 };
  }

  const ringR = opts.ringR || 10.5;
  const pxPerM = opts.pxPerM || 20;
  const minSegM = opts.minSegM != null ? opts.minSegM : Math.max(2.6, ringR * 0.28);
  /* v2.03: 심안 반경(ringR)이 곧 1구간 일섬의 정확한 최대 사거리 */
  const maxSegM = opts.maxSegM != null ? opts.maxSegM : ringR;
  const clipFn = typeof opts.clipFn === 'function' ? opts.clipFn : (p) => p;

  const totalRawSegs = verts.length - 1;
  const segments = [];
  const overflowSegments = [];
  const screenVertices = [verts[0]];
  const overflowVertices = [];
  let cur = { x: heroPos.x, z: heroPos.z };

  for (let i = 0; i < totalRawSegs; i++) {
    const p0 = verts[i], p1 = verts[i + 1];
    const sdx = p1.x - p0.x, sdy = p1.y - p0.y;
    const spx = Math.hypot(sdx, sdy);
    if (spx < 12) continue;
    const wv = screenDeltaToWorldXZ(sdx, sdy);
    const wl = Math.hypot(wv.x, wv.z) || 1;
    const ux = wv.x / wl, uz = wv.z / wl;
    const lenM = Math.max(minSegM, Math.min(maxSegM, spx / pxPerM));
    const rawTo = { x: cur.x + ux * lenM, z: cur.z + uz * lenM };
    const clipped = clipFn(rawTo);
    const seg = {
      idx: segments.length,
      from: { x: cur.x, z: cur.z },
      to: { x: clipped.x, z: clipped.z },
      dir: { x: ux, z: uz },
      len: Math.hypot(clipped.x - cur.x, clipped.z - cur.z),
      dmgMul: segmentDamageMultiplier(segments.length)
    };
    if (segments.length < cap) {
      segments.push(seg);
      screenVertices.push(p1);
      cur = { x: clipped.x, z: clipped.z };
    } else {
      overflowSegments.push(seg);
      overflowVertices.push(p1);
      cur = { x: clipped.x, z: clipped.z };
    }
  }

  if (!segments.length) {
    return { valid: false, segments: [], overflowSegments: [], screenVertices: [], overflowVertices: [], totalTurns: 0, usedCount: 0, overflowCount: 0 };
  }
  return {
    valid: true,
    segments,
    overflowSegments,
    screenVertices,
    overflowVertices,
    totalTurns: Math.max(0, segments.length - 1),
    usedCount: segments.length,
    overflowCount: overflowSegments.length
  };
}

/**
 * 선분 from->to 가 활성 금지 기물(cursed wards) 중 하나와 충돌하는지 검사한다.
 * 가장 먼저 부딪히는 기물과 정확한 충돌 지점(hitX, hitZ, t)을 반환한다.
 */
export function checkForbiddenHit(from, to, wards, pathR) {
  if (!wards || !wards.length || !from || !to) return null;
  const dx = to.x - from.x, dz = to.z - from.z;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return null;
  const extra = (pathR || 0.9) * 0.42;

  let best = null;
  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    if (!w || !w.alive || !w.armed) continue;
    const R = (w.r || 1.05) + extra;
    const fx = from.x - w.x, fz = from.z - w.z;
    const a = l2;
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - R * R;
    let disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / (2 * a);
    const t2 = (-b + disc) / (2 * a);
    // 선분 [0, 1] 구간 안에서의 첫 진입점
    let tHit = -1;
    if (t1 >= 0 && t1 <= 1) tHit = t1;
    else if (t2 >= 0 && t2 <= 1 && t1 < 0) tHit = 0;
    if (tHit < 0) continue;
    if (!best || tHit < best.t) {
      best = {
        ward: w,
        t: tHit,
        hitX: from.x + dx * tHit,
        hitZ: from.z + dz * tHit
      };
    }
  }
  return best;
}

/**
 * 필살기 '참(@)' 전용 골뱅이(소용돌이) 제스처 판정.
 * 삼각형(360°), 사각형(360°), Z/W/ㄷ(0~180°)과 절대 겹치지 않도록
 * 한 방향으로 최소 1.3바퀴(465°) 이상 연속 감겨야만 참(@)으로 인정한다.
 */
export function isSpiralCleaveGesture(rawPts) {
  if (!rawPts || rawPts.length < 12) return false;
  // 미세 떨림 제거용 10px 간격 샘플링
  const pts = [rawPts[0]];
  let totalLen = 0;
  for (let i = 1; i < rawPts.length; i++) {
    const prev = pts[pts.length - 1];
    const d = Math.hypot(rawPts[i].x - prev.x, rawPts[i].y - prev.y);
    if (d >= 10) {
      pts.push(rawPts[i]);
      totalLen += d;
    }
  }
  if (pts.length < 10 || totalLen < 170) return false;

  let signedWind = 0;
  let prevVx = pts[1].x - pts[0].x;
  let prevVy = pts[1].y - pts[0].y;
  for (let i = 2; i < pts.length; i++) {
    const vx = pts[i].x - pts[i - 1].x;
    const vy = pts[i].y - pts[i - 1].y;
    if (Math.hypot(vx, vy) < 1e-3 || Math.hypot(prevVx, prevVy) < 1e-3) continue;
    const cross = prevVx * vy - prevVy * vx;
    const dot = prevVx * vx + prevVy * vy;
    signedWind += Math.atan2(cross, dot);
    prevVx = vx;
    prevVy = vy;
  }
  // 465도 (약 1.29바퀴) 이상 한 방향으로 감기면 골뱅이(@) 확정
  return Math.abs(signedWind) >= (465 * Math.PI) / 180;
}
