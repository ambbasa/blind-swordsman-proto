import { signatureInput } from './signatureRites.js?v=v703';
import { buildHeroSlashPlan, checkForbiddenHit } from './freeSlash.js?v=v703';
import { dashRecoveryActive } from './bossPathGimmicks.js?v=v703';
import { DASH_CHARGE_CFG, evalDashCharge, stepDashChargeStamina } from './dashCharge.js?v=v703';
/* v2/js/modules/strokeInput.js — 심안: 묵검 v1.26 잉크 드로잉·제스처 인식·선입력 버퍼 */

export function isModalOverlayOpen(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || typeof d.querySelector !== 'function') return false;
  return !!d.querySelector('.ov.show, #bossCinema:not([hidden]), #schoolDetailPop:not([hidden]), #cutscene:not([hidden])');
}

export function createStrokeInput(rt) {
  const $ = rt.$;
/* ---------- ink + input ---------- */
function resizeInk() {
  const c = $('ink'), r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.max(1, Math.floor(r.width * dpr));
  c.height = Math.max(1, Math.floor(r.height * dpr));
  c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function hexRgba(hex, a) {
  if (Array.isArray(hex) && hex.length >= 3) {
    return 'rgba(' + (hex[0] | 0) + ',' + (hex[1] | 0) + ',' + (hex[2] | 0) + ',' + a + ')';
  }
  const h = String(hex || '#ffffff').replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) || 0, g = parseInt(h.slice(2, 4), 16) || 0, b = parseInt(h.slice(4, 6), 16) || 0;
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}
function paperRgba(a) {
  const pal = (rt.art && rt.art.pal) || {};
  const hex = (pal.paper || pal.paperRim || '#EDE3CF').replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}
function clearInk() {
  rt.lastStroke = null;
  rt.inkFade = 0;
  const c = $('ink');
  if (!c) return;
  const ctx = c.getContext('2d');
  /* v639: clearRect만으로는 잔광 픽셀이 남는 경우가 있어 백킹 스토어를 재할당해 확실히 비운다 */
  const w = c.width, h = c.height;
  c.width = w;
  c.height = h;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rt._inkDirty = false;
}
function paintInk(pts, fading, color) {
  rt._inkPaintedAt = performance.now(); rt._inkDirty = !!(pts && pts.length >= 2);
  const c = $('ink');
  if (!c) return;
  const host = $('app') || c;
  const r = host.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (c.width !== Math.floor(r.width * dpr) || c.height !== Math.floor(r.height * dpr)) {
    c.width = Math.max(1, Math.floor(r.width * dpr));
    c.height = Math.max(1, Math.floor(r.height * dpr));
    c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
  }
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!pts || pts.length < 2) return;
  const a = fading != null ? fading : 1;
  /* v672: 직선 2점 스와이프도 유기적인 수묵 붓질로 보이도록 최소 16점으로 보간 */
  let dense = pts;
  if (pts.length < 16) {
    dense = [];
    const segs = pts.length - 1;
    const total = 16;
    for (let k = 0; k <= total; k++) {
      const f = (k / total) * segs;
      const idx = Math.min(segs - 1, Math.floor(f));
      const frac = f - idx;
      const p0 = pts[idx], p1 = pts[idx + 1];
      dense.push({ x: p0.x + (p1.x - p0.x) * frac, y: p0.y + (p1.y - p0.y) * frac });
    }
  }
  const strokeHex = color || '#c8a662';
  const isForbidden = String(strokeHex).toLowerCase() === '#a8382c';
  const n = dense.length;
  const left = [], right = [], bleedL = [], bleedR = [], norms = [];
  for (let i = 0; i < n; i++) {
    const p = dense[i];
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x, dy = next.y - prev.y, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L;
    norms.push({ x: nx, y: ny });
    const tt = i / (n - 1);
    /* 양끝이 바늘처럼 뾰족하게 모이는 서예 붓 압력 프로파일 (둥근 캡슐 제거) */
    const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.0005, tt))), 0.82);
    const wave = 1 + 0.14 * Math.sin(tt * Math.PI * 5.0 + n * 0.17);
    const w = (0.14 + 3.4 * taper * wave) * (0.62 + 0.38 * a);
    const wb = w * 1.65;
    left.push({ x: p.x + nx * w, y: p.y + ny * w });
    right.push({ x: p.x - nx * w, y: p.y - ny * w });
    bleedL.push({ x: p.x + nx * wb, y: p.y + ny * wb });
    bleedR.push({ x: p.x - nx * wb, y: p.y - ny * wb });
  }
  ctx.save();
  /* 1) 수묵 번짐 외곽 후광 (soft tapered ink wash) */
  ctx.beginPath();
  ctx.moveTo(bleedL[0].x, bleedL[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(bleedL[i].x, bleedL[i].y);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(bleedR[i].x, bleedR[i].y);
  ctx.closePath();
  ctx.fillStyle = isForbidden
    ? ('rgba(48,10,12,' + (0.28 * a).toFixed(3) + ')')
    : ('rgba(10,12,16,' + (0.34 * a).toFixed(3) + ')');
  ctx.fill();

  /* 2) 진먹 본체 붓질 (양끝 페이드 그라디언트) */
  const pStart = dense[0], pEnd = dense[n - 1];
  const bodyGrad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
  if (isForbidden) {
    bodyGrad.addColorStop(0, 'rgba(92,22,18,0)');
    bodyGrad.addColorStop(0.18, 'rgba(138,34,26,' + (0.72 * a).toFixed(3) + ')');
    bodyGrad.addColorStop(0.75, 'rgba(168,56,44,' + (0.66 * a).toFixed(3) + ')');
    bodyGrad.addColorStop(1, 'rgba(42,10,10,0)');
  } else {
    bodyGrad.addColorStop(0, 'rgba(16,18,22,0)');
    bodyGrad.addColorStop(0.16, 'rgba(20,24,28,' + (0.78 * a).toFixed(3) + ')');
    bodyGrad.addColorStop(0.55, hexRgba(strokeHex, 0.56 * a));
    bodyGrad.addColorStop(0.86, 'rgba(20,24,28,' + (0.62 * a).toFixed(3) + ')');
    bodyGrad.addColorStop(1, 'rgba(16,18,22,0)');
  }
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  /* 3) 비백(갈필) 잔선 2가닥 — 붓털이 갈라진 결 표현 */
  for (let b = -1; b <= 1; b += 2) {
    ctx.beginPath();
    const sIdx = b < 0 ? Math.floor(n * 0.14) : Math.floor(n * 0.22);
    const eIdx = b < 0 ? Math.floor(n * 0.86) : Math.floor(n * 0.92);
    for (let i = sIdx; i <= eIdx; i++) {
      const off = b * (1.2 + 1.4 * Math.sin((i / n) * Math.PI));
      const bx = dense[i].x + norms[i].x * off;
      const by = dense[i].y + norms[i].y * off;
      if (i === sIdx) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
    }
    ctx.strokeStyle = isForbidden
      ? ('rgba(218,96,76,' + (0.36 * a).toFixed(3) + ')')
      : hexRgba(strokeHex, 0.42 * a);
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  /* 4) 중심부 금박/청옥 미세 검기 심선 */
  const coreGrad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
  const coreRgb = isForbidden ? '248,196,178' : '246,236,208';
  coreGrad.addColorStop(0, 'rgba(' + coreRgb + ',0)');
  coreGrad.addColorStop(0.22, 'rgba(' + coreRgb + ',' + (0.76 * a).toFixed(3) + ')');
  coreGrad.addColorStop(0.72, 'rgba(' + coreRgb + ',' + (0.86 * a).toFixed(3) + ')');
  coreGrad.addColorStop(1, 'rgba(' + coreRgb + ',0)');
  ctx.beginPath();
  ctx.moveTo(dense[0].x, dense[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(dense[i].x, dense[i].y);
  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = 0.95 + 0.65 * a;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.stroke();

  /* 5) 먹물·금분 비산 입자 (궤적 후반~끝단) */
  for (let ei = 0; ei < 5; ei++) {
    const idx = Math.min(n - 1, Math.floor(n * (0.45 + ei * 0.12)));
    const pt = dense[idx];
    const nm = norms[idx];
    const side = (ei % 2 === 0 ? 1 : -1) * (3.2 + ei * 2.1);
    const ex = pt.x + nm.x * side;
    const ey = pt.y + nm.y * side;
    ctx.fillStyle = ei % 2 === 0
      ? ('rgba(' + coreRgb + ',' + (0.68 * a).toFixed(3) + ')')
      : hexRgba(strokeHex, 0.54 * a);
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.75, 1.55 - ei * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
let _inkRect = null, _inkRectT = 0;
function refreshInkRect(force) {
  const el = $('ink');
  if (!el) return { left: 0, top: 0 };
  const now = rt.now ? rt.now() : Date.now();
  if (force || !_inkRect || now - _inkRectT > 1500) {
    _inkRect = el.getBoundingClientRect();
    _inkRectT = now;
  }
  return _inkRect;
}
function localPts(e) {
  const r = refreshInkRect(false);
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
/* HUD 잠금(drawing-active): 제스처 획이 실제로 판정되는 동안에만 #hud/#quickCards를 어둡게 하고 터치를 잠근다.
   예전에는 #app pointerdown마다 잠겨서, 이동 드래그 중에도 HUD가 72%로 흐려지고 둘째 손가락의 일시정지·빠른 카드가 막혔다.
   이제 game.js가 획 인식 결과(type/조준 대상)가 난 순간에만 켜고, 손을 떼거나 획이 사라지면 바로 푼다. */
let _hudLock = false;
function setDrawingActive(on) {
  on = !!on;
  if (on === _hudLock) return;
  _hudLock = on;
  try { document.body.classList.toggle('drawing-active', on); } catch (e) { /* non-fatal fallback */ }
}
let _chargeTimer = null;
function stopDashCharge() {
  if (_chargeTimer != null) { clearInterval(_chargeTimer); _chargeTimer = null; }
  rt.pointers._chargeDownAt = 0;
  rt.pointers._chargeLastTick = 0;
  rt.pointers._chargeTier = 0;
  if (rt.S) rt.S.dashCharge = null;
}
function tickDashCharge() {
  if (!rt.pointers.down || !rt.S || !rt.S.playing || rt.S.paused || isModalOverlayOpen()) {
    stopDashCharge();
    return;
  }
  const nowMs = rt.now();
  const holdSec = Math.max(0, (nowMs - (rt.pointers._chargeDownAt || nowMs)) / 1000);
  /* v691: pointerup 누락·시스템 제스처 이탈 시 최대 3초 후 자동 해제하여 기력 고착 차단 */
  if (holdSec > DASH_CHARGE_CFG.overholdSec + 1.5) {
    cancelActiveStroke();
    return;
  }
  if (!rt.S.freePreview) return;
  const dt = Math.min(0.1, Math.max(0, (nowMs - (rt.pointers._chargeLastTick || nowMs)) / 1000));
  rt.pointers._chargeLastTick = nowMs;
  stepDashChargeStamina(rt.S, dt, holdSec);
  const ch = evalDashCharge(holdSec);
  rt.S.dashCharge = ch;
  if (ch.tier !== (rt.pointers._chargeTier || 0)) {
    rt.pointers._chargeTier = ch.tier;
    if (ch.tier === 1 || ch.tier === 2) {
      const _hDr = rt.three && (rt.three.heroSpr || rt.three.hero);
      if (_hDr && _hDr.userData) _hDr.userData._heroCineReq = 'drawCharge';
    }
    if (ch.tier === 1 && rt.haptic) rt.haptic(12);
    else if (ch.tier === 2 && rt.haptic) rt.haptic([16, 12, 22]);
    else if (ch.tier === -1 && rt.haptic) rt.haptic(10);
  }
  const anyForbidden = !!(rt.S.freePreview && rt.S.freePreview.segments.some(function (sg) { return !!sg.forbidden; }));
  if (!anyForbidden) {
    rt.pointers._inkCol = ch.color;
    paintInk(rt.pointers.pts, 1, ch.color);
  }
}
function cancelActiveStroke() {
  stopDashCharge();
  rt.pointers.down = false;
  rt.pointers.pts = [];
  rt.pointers._lastSegCount = 0;
  rt.pointers._chip = null;
  setDrawingActive(false);
  if (rt.S) { rt.S.preview = null; rt.S.aimTarget = null; rt.S.freePreview = null; }
  clearInk();
}
function onDown(e) {
  if (rt.pointers.down) return;
  if (isModalOverlayOpen()) return;
  if (e.target && e.target.closest && e.target.closest('.ov.show, .btn, #hudBtns button, #btnCleave, #bossBar')) return;
  /* §5.2 멈추지 않는 선택: 화면 아래 22%의 탭은 카드 고르기 — 패링과 겹치지 않게 비워 둔다. */
  if (rt.S && rt.S.quick) {
    const p = localPts(e);
    if (p.y >= rt.viewBox().height * (1 - (rt.CFG.quick.zone || 0.22))) return;
  }
  refreshInkRect(true);
  if (rt.S?.playing && !rt.S.paused) signatureInput(rt.S.boss?.trial, 'down');
  rt.pointers.down = true; rt.pointers.id = e.pointerId; rt.pointers.pts = [localPts(e)];
  rt.pointers._chargeDownAt = rt.now(); rt.pointers._chargeLastTick = rt.pointers._chargeDownAt; rt.pointers._chargeTier = 0;
  if (_chargeTimer == null) _chargeTimer = setInterval(tickDashCharge, DASH_CHARGE_CFG.tickMs);
  setDrawingActive(false);
  try { $('app').setPointerCapture(e.pointerId); } catch (err) { /* non-fatal fallback */ }
  paintInk(rt.pointers.pts, 1);
}
function onMove(e) {
  if (!rt.pointers.down || e.pointerId !== rt.pointers.id) return;
  if (isModalOverlayOpen()) { cancelActiveStroke(); return; }
  const p = localPts(e), last = rt.pointers.pts[rt.pointers.pts.length - 1];
  if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 3) rt.pointers.pts.push(p);
  if (rt.S && rt.S.playing && !rt.S.paused && rt.pointers.pts.length >= 2 && rt.S.hero) {
    /* v2.05: 120Hz pointermove 과부하 방지 — 예측선 계산 16ms 스로틀, 중복 updateMarks() 제거(mainLoop rAF에 위임) */
    const nowMs = rt.now();
    if (nowMs - (rt.pointers._prevT || 0) >= 16) {
      rt.pointers._prevT = nowMs;
      const freePlan = buildHeroSlashPlan(rt.pointers.pts, rt.S.dashCount || 1, rt.S.hero, {
        ringR: rt.ringR(),
        clipFn: rt.clipBound
      });
      if (freePlan.valid && rt.S.cursedWards && rt.S.cursedWards.length) {
        const pr = rt.pathR();
        for (let si = 0; si < freePlan.segments.length; si++) {
          const seg = freePlan.segments[si];
          seg.forbidden = checkForbiddenHit(seg.from, seg.to, rt.S.cursedWards, pr);
        }
      }
      const prevSegs = rt.pointers._lastSegCount || 1;
      const nextSegs = freePlan.valid ? freePlan.usedCount : 0;
      if (nextSegs > prevSegs && nextSegs >= 2 && rt.haptic) rt.haptic(9);
      rt.pointers._lastSegCount = nextSegs;
      rt.S.freePreview = freePlan.valid ? freePlan : null;
      const anyForbidden = !!(rt.S.freePreview && rt.S.freePreview.segments.some(function (sg) { return !!sg.forbidden; }));
      rt.pointers._inkCol = anyForbidden ? '#a8382c' : '#c8a662';
      rt.S.aimTarget = null;
      rt.S.preview = null;
      setDrawingActive(!!rt.S.freePreview);
      paintInk(rt.pointers.pts, 1, rt.pointers._inkCol || '#c8a662');
    }
  } else {
    const chipped = rt.pointers._chip && rt.pointers._chip.color;
    paintInk(rt.pointers.pts, 1, chipped);
    setDrawingActive(false);
  }
}
function onUp(e) {
  if (!rt.pointers.down || (e.pointerId != null && e.pointerId !== rt.pointers.id)) return;
  if (isModalOverlayOpen()) { cancelActiveStroke(); return; }
  rt.pointers.down = false;
  rt.pointers._lastSegCount = 0;
  const pts = rt.pointers.pts;
  const _holdSec = rt.pointers._chargeDownAt ? Math.max(0, (rt.now() - rt.pointers._chargeDownAt) / 1000) : 0;
  stopDashCharge();
  rt.pointers._chip = null;
  setDrawingActive(false);
  if (rt.S) { rt.S.preview = null; rt.S.aimTarget = null; rt.S.freePreview = null; }
  if (e.type === 'pointercancel') {
    rt.pointers.pts = [];
    clearInk();
    return;
  }
  finishStroke(pts, { holdSec: _holdSec });
}
/* 모호한(45°) 직선은 조준으로 확정한다: 획 방향 콘 안 혼령의 hline/vline 분포를 따름. */
function resolveTieAxis(dir) {
  if (!rt.S) return null;
  const n = { hline: 0, vline: 0 };
  const hs = rt.heroScreen();
  rt.livingMarks().forEach(function (s) {
    const sh = rt.spiritShape(s);
    if (sh !== 'hline' && sh !== 'vline') return;
    if (dir) {
      const va = rt.projectXZ(s.x, s.z, 0.8);
      const da = Math.hypot(va.x - hs.x, va.y - hs.y) || 1;
      const cos = ((va.x - hs.x) / da) * dir.x + ((va.y - hs.y) / da) * dir.y;
      if (cos < (rt.CFG.aimConeCos || 0.5)) return;
    }
    n[sh]++;
  });
  if (!n.hline && !n.vline) return null;
  if (n.hline === n.vline) return rt.S.lastAxis || 'vline';
  return n.hline > n.vline ? 'hline' : 'vline';
}
function finishStroke(pts, opts) {
  opts = opts || {};
  rt.lastStroke = (pts || []).slice(); rt.inkFade = 0.20; rt._inkStrokeAt = performance.now();
  setTimeout(function () { if (rt._inkDirty && performance.now() - (rt._inkPaintedAt || 0) > 380) clearInk(); }, 460); /* v639: 잔광 미소거 방지 타이머 */
  paintInk(rt.lastStroke, 1);
  if (!rt.S || !rt.S.playing || rt.S.paused || isModalOverlayOpen()) return null;
  const tInput = rt.now();
  rt.S.aimTarget = null;
  rt.S.preview = null;
  rt.S.freePreview = null;
  const rawPts = pts || [];
  const pathLen = rt.G && rt.G.pathLen ? rt.G.pathLen(rawPts) : 0;
  const rec = { type: 'free', pts: rawPts, len: pathLen, freeSlash: true };

  /* 1) 짧은 탭 = 칼집 패링 */
  if (opts.tap || rawPts.length < 2 || pathLen < 24) {
    rec.type = 'tap';
    return rt.doParry(rec);
  }

  /* 3) 모든 드래그 = 주인공 기준 자유 꺾기 일섬 (1~5회) */
  if (rt.beginFreeDash && rt.S.hero) {
    const plan = buildHeroSlashPlan(rawPts, rt.S.dashCount || 1, rt.S.hero, {
      ringR: rt.ringR(),
      clipFn: rt.clipBound
    });
    if (plan.valid) {
      // A clean turn counts as two straight segments; jitter adds distance without reach.
      const quality = rt.clamp(rt.G.pathLen(plan.screenVertices) / Math.max(1, pathLen), 0, 1);
      rt.S.strokeLenRatio = rt.clamp((pathLen - 50) / 220, 0, 1);
      const stumblingF = !!(rt.S.terrain && rt.S.terrain.stumbleT > 0);
      const recoveringF = !rt.S.dash && dashRecoveryActive(rt);
      if (rt.S.dash || (rt.S.dashQueue && rt.S.dashQueue.length) || stumblingF || recoveringF) {
        const qresF = rt.enqueueInputBuf({
          freePlan: plan, type: 'hline', t0: tInput,
          ttl: ((stumblingF || recoveringF) ? 550 : Math.max(450, rt.CFG.inputBufMs || 200)),
          quality
        });
        rt.inkFade = 0.20;
        rt.haptic(10);
        rec.buffered = true;
        rec.queueSize = qresF.size;
        return rec;
      }
      const _ch = evalDashCharge(opts.holdSec || 0);
      const fdash = rt.beginFreeDash(plan, { quality, tInput: tInput, chargeTier: _ch.tier, chargeMul: _ch.dmgMul, chargeOverhold: _ch.overhold, chargeLabel: _ch.label });
      rec.targets = fdash && fdash.targets;
      rec.dash = fdash;
      if (fdash && rt.S.tutorial) rt.tutorialFirstSuccess();
      return rec;
    }
  }
  return rec;
}
/* §4.2: 빈틈이 0.5초 안에 열리는 순간에 그은 획은 선입력으로 잡아 둔다 — 튕기고 다시 긋는 일을 줄인다. */
function bufferGapStroke(rec, dir) {
  const b = rt.S && rt.S.boss;
  if (!b || !b.alive || b.state !== 'walk' || b.firstWalk) return false;
  if (rec.type !== (b.seq && b.seq[b.seqI])) return false;
  const g = rt.gapInfo(b);
  if (g.open || g.readyIn > (rt.CFG.gapBufWait || 0.5)) return false;
  rt.S.gapBuf = { type: rec.type, dir: dir, quality: (rec.q != null ? rec.q : rec.bestScore), t0: rt.now() };
  rt.inkFade = 0.20;
  rec.buffered = true;
  rec.targets = [];
  return true;
}
function stepGapBuffer() {
  if (!rt.S || !rt.S.gapBuf) return;
  const b = rt.S.boss;
  const age = rt.now() - rt.S.gapBuf.t0;
  if (!b || !b.alive || b.state !== 'walk' || age > (rt.CFG.gapBufWait || 0.5) * 1000 + 150) { rt.S.gapBuf = null; return; }
  if (!rt.gapInfo(b).open) return;
  const q = rt.S.gapBuf;
  rt.S.gapBuf = null;
  if (rt.S.dash || (rt.S.dashQueue && rt.S.dashQueue.length)) return;
  /* 빈틈을 노리고 그은 획은 그 방향(조준 콘)과 상관없이 보스에게 난다 — 그것이 이 획의 의도다. */
  const rec = rt.dashAtBoss(b, q.type);
  if (rec) { rec.quality = q.quality; rt.S.dashQuality = q.quality; }
  rt.showJudge('빈틈!');
}
function syntheticPath(type, x, y, s) {
  s = s || 70;
  function line(x1, y1, x2, y2, n) {
    const p = []; n = n || 24;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); p.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t }); }
    return p;
  }
  if (type === 'star' || type === 'circle') {
    const count = type === 'star' ? 5 : 40;
    const turn = type === 'star' ? 2 : 1;
    return Array.from({ length: count + 1 }, (_, i) => {
      const angle = i * turn * Math.PI * 2 / count;
      return { x: x + s * Math.sin(angle), y: y - s * Math.cos(angle) };
    });
  }
  if (type === 'vline') return line(x, y - s, x, y + s);
  if (type === 'tri') return line(x, y - s, x + s, y + s * 0.7, 14).concat(line(x + s, y + s * 0.7, x - s, y + s * 0.7, 14).slice(1), line(x - s, y + s * 0.7, x, y - s * 0.95, 14).slice(1));
  if (type === 'arc') { const p = []; for (let i = 0; i <= 30; i++) { const a = Math.PI * i / 30; p.push({ x: x - Math.cos(a) * s, y: y + Math.sin(a) * s * 0.8 }); } return p; }
  if (type === 'spiral') { const p = []; for (let i = 0; i <= 80; i++) { const t = i / 80, a = t * Math.PI * 4.2, rr = s * (0.12 + 0.8 * t); p.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr }); } return p; }
  if (type === 'square') return line(x - s, y - s, x + s, y - s, 12).concat(line(x + s, y - s, x + s, y + s, 12).slice(1), line(x + s, y + s, x - s, y + s, 12).slice(1), line(x - s, y + s, x - s, y - s, 12).slice(1));
  if (type === 'hline') return line(x - s, y, x + s, y);
  if (type === 'vee') return line(x - s, y - s * 0.7, x, y + s * 0.8, 16).concat(line(x, y + s * 0.8, x + s, y - s * 0.7, 16).slice(1));
  if (type === 'bolt') {
    return line(x + s * 0.35, y - s, x - s * 0.35, y - s * 0.15, 10)
      .concat(line(x - s * 0.35, y - s * 0.15, x + s * 0.35, y + s * 0.15, 10).slice(1),
              line(x + s * 0.35, y + s * 0.15, x - s * 0.35, y + s, 10).slice(1));
  }
  return [];
}
function strokeType(type, opts) {
  const r = $('ink').getBoundingClientRect();
  const pts = syntheticPath(type, r.width * 0.5, r.height * 0.32, Math.min(80, r.width * 0.22));
  return finishStroke(pts, opts);
}

function syncLobbyStatus() {
  if ($('lobbyCoins')) $('lobbyCoins').textContent = (rt.save.coins || 0).toLocaleString();
  if ($('lobbyInk')) $('lobbyInk').textContent = rt.save.ink || 0;
  if (rt.syncEnergy && $('lobbyEnergy')) {
    const nowMs = Date.now();
    const dk = rt.todayKey ? rt.todayKey() : '';
    const e = rt.syncEnergy(rt.save, nowMs, dk);
    const maxE = rt.ENERGY_MAX || 30;
    $('lobbyEnergy').textContent = e.cur + '/' + maxE;
    const tEl = $('lobbyEnergyTimer');
    if (tEl) {
      if (e.cur < maxE && rt.nextEnergyRegenMs && rt.formatRegenTimer) {
        tEl.textContent = rt.formatRegenTimer(rt.nextEnergyRegenMs(rt.save, nowMs, dk));
        tEl.hidden = false;
      } else {
        tEl.textContent = '';
        tEl.hidden = true;
      }
    }
    const pill = $('btnLobbyEnergy');
    if (pill) pill.classList.toggle('low', e.cur < (rt.ENERGY_CAMPAIGN_COST || 5));
  }
  if ($('lobbyPower')) $('lobbyPower').textContent = '전투력 ' + rt.computeCombatPower(rt.save);
  const tbEl = $('lobbyTitleBadge');
  if (tbEl && rt.activeTitleOf) {
    const actT = rt.activeTitleOf(rt.save);
    tbEl.textContent = actT ? ('✦ ' + actT) : '';
    tbEl.hidden = !actT;
  }
  if (rt.lobbyUnlockState) {
    const ul = rt.lobbyUnlockState(rt.save);
    const inkPill = document.querySelector('#ov-title .ink-pill');
    if (inkPill) inkPill.hidden = !ul.inkPill;
    const lockMap = [
      ['btnGrowthCodexTree', !ul.codexTree, '2장'],
      ['btnGrowthCodex', !ul.codex, '2장'],
      ['btnGrowthDungeon', !ul.dungeon, '4장 돌파']
    ];
    const lockHints = [['growthCodexLock', !ul.codexTree, '2장'], ['growthCodexBookLock', !ul.codex, '2장'], ['growthDungeonLock', !ul.dungeon, '4장']];
    for (let h = 0; h < lockHints.length; h++) {
      const he = $(lockHints[h][0]);
      if (he) he.textContent = lockHints[h][1] ? lockHints[h][2] : '';
    }
    const yPill = $('lobbyYeongokPill');
    if (yPill) {
      const yv = Math.max(0, Math.floor(Number(rt.save.yeongok) || 0));
      yPill.hidden = !(yv > 0);
      if ($('lobbyYeongok')) $('lobbyYeongok').textContent = yv.toLocaleString();
    }
    for (let i = 0; i < lockMap.length; i++) {
      const el = $(lockMap[i][0]);
      if (!el) continue;
      const locked = lockMap[i][1];
      el.classList.toggle('is-locked', locked);
      el.hidden = locked;
      if (locked) {
        el.setAttribute('aria-disabled', 'true');
        el.dataset.lockHint = lockMap[i][2];
      } else {
        el.removeAttribute('aria-disabled');
        delete el.dataset.lockHint;
      }
    }
    if (!ul.codex && $('codexDot')) $('codexDot').hidden = true;
    if (!ul.dungeon && $('dailyDot')) $('dailyDot').hidden = true;
  }
}
const LOBBY_HERO_ART = {
  ink: 'assets/hero/lobby_hero_latest.webp?v=v703',
  snow_sage: 'assets/hero/lobby_hero_latest.webp?v=v703',
  crimson_guard: 'assets/hero/lobby_hero_latest.webp?v=v703',
  gilded_eclipse: 'assets/hero/lobby_hero_latest.webp?v=v703'
};
function syncLobbyHeroVisual() {
  const cloak = rt.cloakOf(rt.save);
  const cid = (cloak && cloak.id) || 'ink';
  const stage = $('lobbyHeroStage');
  if (stage) stage.dataset.cloak = cid;
  const img = $('lobbyHeroImg');
  const nextSrc = LOBBY_HERO_ART[cid] || LOBBY_HERO_ART.ink;
  if (img && img.getAttribute('src') !== nextSrc) {
    img.src = nextSrc;
  }
}
function ensureLobbyHero3D() {
  syncLobbyHeroVisual();
  if (!rt.three || !rt.three.scene || !rt.art) return;
  const onTitle = $('ov-title') && $('ov-title').classList.contains('show');
  if (rt.three.heroSpr && (onTitle || !rt.S || !rt.S.playing)) {
    rt.three.heroSpr.visible = false;
  }
  syncHeroCosmetic3D();
}
function syncHeroCosmetic3D() {
  syncLobbyHeroVisual();
  if (!rt.three || !rt.three.heroSpr) return;
  try { rt.applyHeroCloak3D(rt.three.heroSpr, rt.cloakOf(rt.save), rt.swordForgeLv(rt.save)); } catch (e) { /* non-fatal fallback */ }
}
function statUnlocked(def) {
  return !def.unlockStage || ((rt.save.stage || 1) >= def.unlockStage) || Object.keys(rt.save.stars || {}).some(function (k) { return (+k >= def.unlockStage - 1) && (rt.save.stars[k] > 0); });
}
function pickAffordableStatUpgrade() {
  const order = ['atk', 'hp', 'gap', 'poise', 'coin'];
  let best = null;
  for (let i = 0; i < order.length; i++) {
    const def = rt.STAT_DEFS.filter(function (d) { return d.id === order[i]; })[0];
    if (!def || !statUnlocked(def)) continue;
    const lv = rt.save[def.key] || 0;
    if (lv >= def.maxLv) continue;
    const cost = rt.statUpgradeCost(lv, rt.CFG);
    if ((rt.save.coins || 0) >= cost && (!best || cost < best.cost)) {
      best = { id: def.id, name: def.name, lv: lv, cost: cost };
    }
  }
  return best;
}
function refreshShop() {
  rt.renderShopOverview({
    save: rt.save,
    cfg: rt.CFG,
    curStage: (rt.S && rt.S.stageNo) || rt.save.stage || 1,
    statUnlocked: statUnlocked,
    atkBonus: rt.atkBonus,
    gapBonus: rt.gapBonus,
    poiseBonus: rt.poiseBonus,
    elById: $,
    renderTab: rt.renderShopTab
  });
}
function buy(stat) {
  const def = rt.STAT_DEFS.filter(function (d) { return d.id === stat; })[0];
  if (def && !statUnlocked(def)) { rt.toast(def.unlockStage + '장에 도달하면 열립니다'); return false; }
  const mul = (typeof window !== 'undefined' && window._simanBuyMul) ? (window._simanBuyMul | 0) : 1;
  const tries = mul >= 50 ? 100 : Math.max(1, mul);
  let bought = 0;
  for (let i = 0; i < tries; i++) {
    const res = rt.purchaseStatUpgrade(rt.save, stat, rt.CFG);
    if (!res.ok) break;
    bought++;
  }
  if (!bought) return false;
  rt.persist(); refreshShop(); rt.renderHud();
  if (rt.updateRetentionBadge) rt.updateRetentionBadge();
  if (bought > 1 && rt.toast) rt.toast((def ? def.name : stat) + ' +' + bought + ' 단련 완료!');
  return true;
}
function doResetStats() {
  const res = rt.resetAllStats(rt.save, rt.CFG);
  if (!res.ok) { rt.toast('초기화할 기량이 없습니다'); return false; }
  rt.persist(); refreshShop(); rt.renderHud();
  rt.toast('기량 초기화 완료 — ' + res.refund + '엽전 전액 환불');
  rt.telemetry.event('stat_reset', { refund: res.refund });
  return true;
}

/* ---------- v0.34 §10 도전 모드 ----------
   무한 심연: 끝없는 웨이브 + 179초마다 보스. 보스 러시: 열두 보스 연속(체력 유지). 무늬 시련: 1~2종만. */
  return { buy, cancelActiveStroke, clearInk, doResetStats, ensureLobbyHero3D, finishStroke, onDown, onMove, onUp, paintInk, pickAffordableStatUpgrade, refreshShop, resizeInk, resolveTieAxis, setDrawingActive, stepGapBuffer, strokeType, syncHeroCosmetic3D, syncLobbyStatus, syntheticPath };
}
