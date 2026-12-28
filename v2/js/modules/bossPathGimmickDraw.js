/* v2/js/modules/bossPathGimmickDraw.js — v653 일섬 경로 기믹 예고 렌더러
 * 지면 투영(projectXZ) 위에 먹빛 언더섀도 + 가산 발광으로 동양 봉인 진법·검기 궤적을 그린다.
 * 2D 캔버스 전용: 3D 광원·셰이더를 건드리지 않으며 shadowBlur 를 쓰지 않는다.
 */

const JADE = [82, 232, 200];
const JADE_CORE = [236, 255, 249];
const GOLD = [226, 186, 104];
const CRIMSON = [232, 72, 52];
const EMBER = [255, 150, 72];

let plaqueImg = null;
function plaque() {
  if (plaqueImg || typeof Image === 'undefined') return plaqueImg;
  plaqueImg = new Image();
  plaqueImg.decoding = 'async';
  plaqueImg.src = 'assets/ui/plaque_boss_cast.webp?v=v653';
  return plaqueImg;
}
function plaqueReady(img) { return !!(img && img.complete && img.naturalWidth > 0); }

function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }
function P(rt, x, z) { return rt.projectXZ(x, z, 0.05); }
function clock(rt) { return (rt.S && rt.S.elapsed) || 0; }

function propsOf(rt, tag) {
  const out = [];
  const zs = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < zs.length; i++) {
    const p = zs[i];
    if (p && p.isSigProp && p.sigTag === tag && p.alive) out.push(p);
  }
  return out;
}

/* ---------- 지면 투영 ---------- */

function groundLoop(ctx, rt, x, z, radius, rot, n) {
  const N = n || 48;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const a = (rot || 0) + (i / N) * Math.PI * 2;
    const p = P(rt, x + Math.cos(a) * radius, z + Math.sin(a) * radius);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

function groundArcPts(rt, x, z, radius, a0, a1, n) {
  const N = n || 28, pts = [];
  for (let i = 0; i <= N; i++) {
    const a = a0 + (a1 - a0) * (i / N);
    pts.push(P(rt, x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  return pts;
}

function pxPerM(rt, x, z) {
  const c = P(rt, x, z), e = P(rt, x + 1, z);
  return Math.max(6, Math.hypot(e.x - c.x, e.y - c.y));
}

function strokeLoop(ctx, pts, style, width) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

/* ---------- 봉인 진법 ---------- */

/** 회전하는 이중 봉인 링: 먹빛 받침 + 외곽 눈금 + 내곽 인장 마름모 */
function drawSealRing(ctx, rt, x, z, radius, t, col, opt) {
  opt = opt || {};
  const spin = (opt.spin == null ? 0.35 : opt.spin) * t * (opt.dir || 1);
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + (opt.phase || 0));
  const c = P(rt, x, z);
  const ppm = pxPerM(rt, x, z);
  ctx.save();
  ctx.lineJoin = 'round';

  /* 바닥 스며듦: 중심에서 사라지는 방사 그라데이션 */
  const g = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, radius * ppm * 1.15);
  g.addColorStop(0, rgba(col, 0.20 + 0.06 * pulse));
  g.addColorStop(0.55, rgba(col, 0.07));
  g.addColorStop(1, rgba(col, 0));
  groundLoop(ctx, rt, x, z, radius * 1.15, 0);
  ctx.fillStyle = g;
  ctx.fill();

  const outer = groundLoopPts(rt, x, z, radius, spin);
  const inner = groundLoopPts(rt, x, z, radius * 0.72, -spin * 1.4);
  strokeLoop(ctx, outer, 'rgba(6,5,8,0.55)', 5.5);
  strokeLoop(ctx, inner, 'rgba(6,5,8,0.45)', 4);
  ctx.globalCompositeOperation = 'lighter';
  strokeLoop(ctx, outer, rgba(col, 0.30), 4.2);
  strokeLoop(ctx, outer, rgba(col, 0.85), 1.4);
  strokeLoop(ctx, inner, rgba(GOLD, 0.55), 1.0);

  /* 외곽 눈금 16개 */
  ctx.strokeStyle = rgba(col, 0.7);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = spin + (i / 16) * Math.PI * 2;
    const long = i % 4 === 0 ? 0.16 : 0.08;
    const p0 = P(rt, x + Math.cos(a) * radius, z + Math.sin(a) * radius);
    const p1 = P(rt, x + Math.cos(a) * radius * (1 + long), z + Math.sin(a) * radius * (1 + long));
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
  }
  ctx.stroke();

  /* 4방 인장 마름모 */
  for (let i = 0; i < 4; i++) {
    const a = -spin * 1.4 + (i / 4) * Math.PI * 2 + Math.PI / 4;
    drawGroundDiamond(ctx, rt, x + Math.cos(a) * radius * 0.72, z + Math.sin(a) * radius * 0.72, 0.16, a, rgba(GOLD, 0.9));
  }
  ctx.restore();
}

function groundLoopPts(rt, x, z, radius, rot) {
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const a = (rot || 0) + (i / 48) * Math.PI * 2;
    pts.push(P(rt, x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  return pts;
}

function drawGroundDiamond(ctx, rt, x, z, s, rot, style) {
  const pts = [];
  const corners = [[s * 1.35, 0], [0, s], [-s * 1.35, 0], [0, -s]];
  for (let i = 0; i < 4; i++) {
    const cx = corners[i][0], cz = corners[i][1];
    pts.push(P(rt, x + cx * Math.cos(rot) - cz * Math.sin(rot), z + cx * Math.sin(rot) + cz * Math.cos(rot)));
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(8,6,10,0.7)';
  ctx.fill();
  ctx.strokeStyle = style;
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

/* ---------- 검기 궤적 ---------- */

function densify(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * (k / n), y: a.y + (b.y - a.y) * (k / n), corner: k === 0 && i > 0 });
  }
  out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, corner: false });
  return out;
}

function cumLen(s) {
  const L = [0];
  for (let i = 1; i < s.length; i++) L.push(L[i - 1] + Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y));
  return L;
}

/** 끝이 가늘어지는 검기 띠 (먹빛 받침 → 가산 발광 → 백옥 심) */
function drawBladeTrail(ctx, pts, width, t, col) {
  if (!pts || pts.length < 2) return;
  const s = densify(pts, 6);
  const L = cumLen(s);
  const total = L[L.length - 1] || 1;
  const left = [], right = [];
  for (let i = 0; i < s.length; i++) {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    const u = L[i] / total;
    const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55);
    const w = width * (0.12 + 0.88 * taper) * 0.5;
    left.push({ x: s[i].x - (dy / l) * w, y: s[i].y + (dx / l) * w });
    right.push({ x: s[i].x + (dy / l) * w, y: s[i].y - (dx / l) * w });
  }
  const trace = (scale) => {
    ctx.beginPath();
    for (let i = 0; i < s.length; i++) {
      const x = s[i].x + (left[i].x - s[i].x) * scale, y = s[i].y + (left[i].y - s[i].y) * scale;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = s.length - 1; i >= 0; i--) ctx.lineTo(s[i].x + (right[i].x - s[i].x) * scale, s[i].y + (right[i].y - s[i].y) * scale);
    ctx.closePath();
  };
  ctx.save();
  trace(1.9);
  ctx.fillStyle = 'rgba(4,4,7,0.42)';
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  trace(1.6);
  ctx.fillStyle = rgba(col, 0.16);
  ctx.fill();
  trace(1.0);
  const grad = ctx.createLinearGradient(s[0].x, s[0].y, s[s.length - 1].x, s[s.length - 1].y);
  grad.addColorStop(0, rgba(col, 0.35));
  grad.addColorStop(0.5, rgba(col, 0.62));
  grad.addColorStop(1, rgba(col, 0.45));
  ctx.fillStyle = grad;
  ctx.fill();
  trace(0.34);
  ctx.fillStyle = rgba(JADE_CORE, 0.85);
  ctx.fill();
  ctx.restore();

  drawFlowMotes(ctx, s, L, total, t, col);
  /* 꺾임 결절 */
  for (let i = 1; i < pts.length - 1; i++) drawKnot(ctx, pts[i], t, col);
}

function drawFlowMotes(ctx, s, L, total, t, col) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const count = Math.max(2, Math.min(7, Math.round(total / 46)));
  for (let k = 0; k < count; k++) {
    const u = ((t * 0.42) + k / count) % 1;
    const d = u * total;
    let i = 1;
    while (i < L.length - 1 && L[i] < d) i++;
    const seg = L[i] - L[i - 1] || 1;
    const f = (d - L[i - 1]) / seg;
    const x = s[i - 1].x + (s[i].x - s[i - 1].x) * f, y = s[i - 1].y + (s[i].y - s[i - 1].y) * f;
    const ang = Math.atan2(s[i].y - s[i - 1].y, s[i].x - s[i - 1].x);
    const fade = Math.sin(Math.PI * u);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = rgba(JADE_CORE, 0.55 + 0.4 * fade);
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(-3, -3.2); ctx.lineTo(-1, 0); ctx.lineTo(-3, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawKnot(ctx, p, t, col) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.PI / 4 + t * 0.6);
  ctx.fillStyle = 'rgba(5,5,8,0.6)';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(col, 0.9);
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-5, -5, 10, 10);
  ctx.fillStyle = rgba(JADE_CORE, 0.5 + 0.4 * pulse);
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}

/* ---------- 봉인 사슬 ---------- */

function drawSealChain(ctx, rt, a, b, t) {
  const dx0 = b.x - a.x, dz0 = b.z - a.z;
  const len0 = Math.hypot(dx0, dz0) || 1;
  /* 옥빛 검기 궤적과 겹치지 않게 옆으로 비껴 그린다 */
  const off = 0.72;
  const ox = (-dz0 / len0) * off, oz = (dx0 / len0) * off;
  a = { x: a.x + ox, z: a.z + oz };
  b = { x: b.x + ox, z: b.z + oz };
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  const links = Math.max(4, Math.round(len / 0.42));
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
  ctx.save();
  ctx.lineJoin = 'round';
  /* 열기 받침 */
  const pa = P(rt, a.x, a.z), pb = P(rt, b.x, b.z);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(EMBER, 0.16 + 0.08 * pulse);
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < links; i++) {
    const u0 = (i + 0.08) / links, u1 = (i + 0.92) / links;
    const cx = a.x + dx * (i + 0.5) / links, cz = a.z + dz * (i + 0.5) / links;
    const half = (u1 - u0) * len * 0.5;
    const wide = i % 2 === 0 ? 0.24 : 0.15;
    const ring = [];
    for (let k = 0; k <= 18; k++) {
      const q = (k / 18) * Math.PI * 2;
      const lx = Math.cos(q) * half, lz = Math.sin(q) * wide;
      ring.push(P(rt, cx + lx * ux - lz * uz, cz + lx * uz + lz * ux));
    }
    strokeLoop(ctx, ring, 'rgba(18,4,2,0.92)', 5.4);
    strokeLoop(ctx, ring, i % 2 === 0 ? 'rgba(255,78,42,1)' : 'rgba(255,214,112,1)', 2.8);
    ctx.globalCompositeOperation = 'lighter';
    strokeLoop(ctx, ring, i % 2 === 0 ? rgba(EMBER, 0.35) : 'rgba(255,226,150,0.35)', 1.0);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

/* ---------- 결계 호 ---------- */

function drawWardArc(ctx, rt, b, a0, a1, radius, t, cols) {
  const c = P(rt, b.x, b.z);
  ctx.save();
  /* 바깥으로 갈수록 짙어지는 결계: 여러 겹 호 */
  const bands = 7;
  for (let i = 0; i < bands; i++) {
    const rr = radius * (0.62 + 0.38 * (i / (bands - 1)));
    const pts = groundArcPts(rt, b.x, b.z, rr, a0, a1, 32);
    const k = i / (bands - 1);
    strokeLoop(ctx, pts, rgba(cols.main, 0.05 + 0.16 * k), 7 - 3 * k);
  }
  const rim = groundArcPts(rt, b.x, b.z, radius, a0, a1, 36);
  strokeLoop(ctx, rim, 'rgba(8,4,3,0.6)', 7);
  ctx.globalCompositeOperation = 'lighter';
  strokeLoop(ctx, rim, rgba(cols.main, 0.45), 6);
  strokeLoop(ctx, rim, rgba(cols.edge, 0.95), 2.2);
  const inner = groundArcPts(rt, b.x, b.z, radius * 0.64, a0, a1, 30);
  strokeLoop(ctx, inner, rgba(cols.edge, 0.45), 1.1);
  /* 호를 따라 선 결계 문양 (작은 방패 눈금) */
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * ((i + 0.5) / n);
    const flick = 0.6 + 0.4 * Math.sin(t * 5 + i);
    const p0 = P(rt, b.x + Math.cos(a) * radius * 0.80, b.z + Math.sin(a) * radius * 0.80);
    const p1 = P(rt, b.x + Math.cos(a) * radius * 0.98, b.z + Math.sin(a) * radius * 0.98);
    ctx.strokeStyle = rgba(cols.edge, 0.55 + 0.35 * flick);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    drawGroundDiamond(ctx, rt, b.x + Math.cos(a) * radius * 0.80, b.z + Math.sin(a) * radius * 0.80, 0.13, a, rgba(cols.edge, 0.85));
  }
  /* 가장자리 방사선 */
  for (const a of [a0, a1]) {
    const p0 = P(rt, b.x + Math.cos(a) * radius * 0.6, b.z + Math.sin(a) * radius * 0.6);
    const p1 = P(rt, b.x + Math.cos(a) * radius * 1.02, b.z + Math.sin(a) * radius * 1.02);
    ctx.strokeStyle = rgba(cols.edge, 0.7);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  }
  ctx.restore();
  return c;
}

/* ---------- 부적 인장 ---------- */

function drawTalismanSeal(ctx, rt, x, z, label, t, active) {
  const c = P(rt, x, z);
  const ppm = pxPerM(rt, x, z);
  const R = 0.78;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
  ctx.save();
  drawSealRing(ctx, rt, x, z, R, t, active ? JADE : [120, 190, 176], { spin: 0.3, phase: active ? 0 : 2 });
  /* 먹지 원판 */
  groundLoop(ctx, rt, x, z, R * 0.56, 0);
  ctx.fillStyle = 'rgba(10,9,12,0.86)';
  ctx.fill();
  strokeLoop(ctx, groundLoopPts(rt, x, z, R * 0.56, 0), rgba(GOLD, 0.85), 1.3);
  strokeLoop(ctx, groundLoopPts(rt, x, z, R * 0.46, 0), rgba(JADE, active ? 0.55 + 0.4 * pulse : 0.4), 1.0);
  const size = Math.max(15, Math.min(26, R * 0.62 * ppm));
  ctx.font = '700 ' + size.toFixed(1) + 'px "InkSerif", "Gowun Batang", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(label, c.x, c.y + 1);
  ctx.fillStyle = active ? '#f4fff9' : '#bfe9dc';
  if (active) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(JADE, 0.35 * pulse);
    ctx.fillText(label, c.x, c.y + 1);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#f6fff9';
  }
  ctx.fillText(label, c.x, c.y + 1);
  ctx.restore();
}

/* ---------- 명패 배너 ---------- */

function drawPlaqueBanner(ctx, r, text) {
  if (!text) return;
  ctx.save();
  ctx.font = '700 14px "InkSerif", "Gowun Batang", serif';
  const tw = ctx.measureText(text).width;
  const w = Math.min(r.width - 28, Math.max(220, tw + 64));
  const h = 34;
  const x = (r.width - w) / 2, y = Math.max(150, r.height * 0.215);
  const img = plaque();
  if (plaqueReady(img)) {
    ctx.drawImage(img, x, y, w, h);
  } else {
    ctx.fillStyle = 'rgba(12,11,15,0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(202,174,116,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  /* 옥빛 이중 세선 */
  ctx.strokeStyle = 'rgba(127,240,208,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 22, y + 5.5); ctx.lineTo(x + w - 22, y + 5.5);
  ctx.moveTo(x + 22, y + h - 5.5); ctx.lineTo(x + w - 22, y + h - 5.5);
  ctx.stroke();
  ctx.fillStyle = rgba(JADE, 0.9);
  for (const dx of [16, w - 16]) {
    ctx.save();
    ctx.translate(x + dx, y + h / 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eafbf4';
  try { ctx.letterSpacing = '1.2px'; } catch (e) { /* older canvas */ }
  ctx.fillText(text, r.width / 2, y + h / 2 + 0.5, w - 48);
  ctx.restore();
}

/* ---------- 기믹별 ---------- */

function drawLinkGuide(ctx, rt, b, pg, t) {
  const props = propsOf(rt, b.dg.tag);
  if (props.length < 2) return;
  const hero = rt.S.hero;
  const order = props.slice().sort(function (p, q) {
    return Math.hypot(p.x - hero.x, p.z - hero.z) - Math.hypot(q.x - hero.x, q.z - hero.z);
  });
  for (let i = 0; i < order.length; i++) {
    drawSealRing(ctx, rt, order[i].x, order[i].z, 1.05, t, order[i].pathCut ? [90, 120, 114] : JADE, { phase: i * 1.3 });
  }
  const pts = [P(rt, hero.x, hero.z)];
  for (let i = 0; i < order.length; i++) pts.push(P(rt, order[i].x, order[i].z));
  drawBladeTrail(ctx, pts, 7, t, JADE);
  for (let i = 0; i < props.length; i++) {
    const q = props[(i + 1) % props.length];
    if (props.length === 2 && i === 1) break;
    drawSealChain(ctx, rt, props[i], q, t);
  }
}

function drawFlankGuide(ctx, rt, b, pg, t) {
  drawWardArc(ctx, rt, b, pg.faceA - pg.frontHalf, pg.faceA + pg.frontHalf, 4.6, t, { main: CRIMSON, edge: [255, 196, 110] });
  const back = pg.faceA + Math.PI;
  drawWardArc(ctx, rt, b, back - pg.rearHalf, back + pg.rearHalf, 3.9, t, { main: JADE, edge: [190, 255, 236] });
  const sx = b.x - Math.cos(pg.faceA) * ((b.r || 1.4) + 1.0);
  const sz = b.z - Math.sin(pg.faceA) * ((b.r || 1.4) + 1.0);
  drawSealRing(ctx, rt, sx, sz, 0.72, t, JADE, { spin: 0.8 });
  drawGroundDiamond(ctx, rt, sx, sz, 0.34, t * 0.9, rgba(JADE_CORE, 0.95));
  const hero = rt.S.hero;
  const sideA = pg.faceA + Math.PI * 0.66;
  const side = P(rt, b.x + Math.cos(sideA) * 5.6, b.z + Math.sin(sideA) * 5.6);
  drawBladeTrail(ctx, [P(rt, hero.x, hero.z), side, P(rt, sx, sz)], 6, t, JADE);
}

function drawOrderedGuide(ctx, rt, b, pg, t) {
  const hero = rt.S.hero;
  const pts = [P(rt, hero.x, hero.z)];
  for (let i = 0; i < pg.nodes.length; i++) pts.push(P(rt, pg.nodes[i].x, pg.nodes[i].z));
  drawBladeTrail(ctx, pts, 6, t, JADE);
  const active = Math.floor(t / 0.9) % pg.nodes.length;
  for (let i = 0; i < pg.nodes.length; i++) drawTalismanSeal(ctx, rt, pg.nodes[i].x, pg.nodes[i].z, String(i + 1), t, i === active);
}

function drawCrossGuide(ctx, rt, pg, t) {
  const c = pg.core;
  const L = 4.4;
  for (const a of [0, Math.PI / 2]) {
    const p0 = P(rt, c.x - Math.cos(a) * L, c.z - Math.sin(a) * L);
    const p1 = P(rt, c.x + Math.cos(a) * L, c.z + Math.sin(a) * L);
    drawBladeTrail(ctx, [p0, p1], 8, t, JADE);
  }
  drawSealRing(ctx, rt, c.x, c.z, 1.35, t, JADE, { spin: 0.5 });
  drawSealRing(ctx, rt, c.x, c.z, 0.8, t, GOLD, { spin: 0.7, dir: -1 });
  const cp = P(rt, c.x, c.z);
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cp.x, cp.y, 0, cp.x, cp.y, 26 + 8 * pulse);
  g.addColorStop(0, rgba(JADE_CORE, 0.75));
  g.addColorStop(0.4, rgba(JADE, 0.35));
  g.addColorStop(1, rgba(JADE, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cp.x, cp.y, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBilliardGuide(ctx, rt, b, pg, t) {
  const orbs = pg.orbs || [];
  drawSealRing(ctx, rt, b.x, b.z, (b.r || 1.4) + 0.9, t, JADE, { spin: 0.45 });
  for (let i = 0; i < orbs.length; i++) {
    const ob = orbs[i];
    if (!ob || ob.alive === false) continue;
    drawSealRing(ctx, rt, ob.x, ob.z, (ob.r || 1.0) + 0.55, t, JADE, { spin: 0.9, dir: i % 2 ? -1 : 1, phase: i });
    const dx = b.x - ob.x, dz = b.z - ob.z, l = Math.hypot(dx, dz) || 1;
    const end = { x: b.x - (dx / l) * ((b.r || 1.4) + 0.4), z: b.z - (dz / l) * ((b.r || 1.4) + 0.4) };
    drawBladeTrail(ctx, [P(rt, ob.x, ob.z), P(rt, end.x, end.z)], 5.5, t + i * 0.3, JADE);
  }
}

export function drawPathGimmicks(rt, ctx, r) {
  const S = rt && rt.S;
  const b = S && S.boss;
  if (!b || !b.alive || !b.pathG || b.pathG.done || !(b.dg || b.pathG.soul) || !ctx || !rt.projectXZ) return;
  const pg = b.pathG;
  const t = clock(rt);
  ctx.save();
  if (pg.kind === 'single_stroke_link' && b.dg) drawLinkGuide(ctx, rt, b, pg, t);
  else if (pg.kind === 'flank_bend_pierce') drawFlankGuide(ctx, rt, b, pg, t);
  else if (pg.kind === 'ordered_rune_chain' && pg.nodes) drawOrderedGuide(ctx, rt, b, pg, t);
  else if (pg.kind === 'cross_cut_core' && pg.core) drawCrossGuide(ctx, rt, pg, t);
  else if (pg.kind === 'orb_billiard_line') drawBilliardGuide(ctx, rt, b, pg, t);
  ctx.restore();
  drawPlaqueBanner(ctx, r, pg.banner);
}
