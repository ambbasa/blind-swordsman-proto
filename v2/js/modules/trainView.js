/* v2/js/modules/trainView.js — 심안: 묵검 v534 자유 꺾기 일섬·저주 부적 회피·패링 & 보스 기믹 수련장 */

import {
  extractCleanVertices,
  segmentDamageMultiplier
} from './freeSlash.js?v=v539';
import {
  GIMMICK_DRILLS,
  getDrillDef,
  createDrillState,
  resetDrillRound,
  stepDrill,
  handleDrillInput,
  drawDrillCanvas
} from './trainingDrills.js?v=v539';

export const TRAIN_SHAPES = Object.freeze(['slash1', 'slash2', 'slash3', 'ward', 'tap']);

export const SHAPE_LABEL = Object.freeze({
  slash1: '일섬',
  slash2: '2연참',
  slash3: '3연참',
  ward: '부적 회피',
  tap: '패링'
});

export const SHAPE_TIP = Object.freeze({
  slash1: '[직선 일섬] 화면을 곧게 그어 1구간 일섬(×1.00)을 발동하세요.',
  slash2: '[2연속 꺾기] 한 번 뚜렷하게(68°+) 꺾어 2연참(×1.18)을 발동하세요.',
  slash3: '[다중 연쇄] 2회 이상 꺾어 3~5구간 연쇄(×1.38~1.85)를 완성하세요.',
  ward: '[저주 부적 회피] 중앙 붉은 저주 부적을 피해 우회 꺾기 일섬을 그으세요.',
  tap: '[칼집 패링] 드래그하지 말고 제자리에서 짧게 콕 탭하세요.'
});

function strokePathLen(pts) {
  if (!pts || pts.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return sum;
}

function segHitsCircle(ax, ay, bx, by, cx, cy, r) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = 0;
  if (l2 > 1e-6) t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2));
  const px = ax + dx * t, py = ay + dy * t;
  return Math.hypot(cx - px, cy - py) <= r;
}

/**
 * 실전 freeSlash.js 엔진(extractCleanVertices + segmentDamageMultiplier)과 동일한 기준으로
 * 수련장 5종(직선 일섬·2연참·3연참·저주 부적 회피·칼집 패링)을 판정한다.
 */
export function evaluateFreeTrainStroke(kind, pts, W, H) {
  const w = W || 320, h = H || 230;
  const rawPts = pts || [];
  const len = strokePathLen(rawPts);

  if (kind === 'tap') {
    const ok = rawPts.length >= 1 && len < 24;
    return {
      ok: ok,
      segs: 0,
      mul: 1,
      verts: rawPts.slice(0, 1),
      text: ok ? '완벽 패링 입력!' : '드래그됨 — 더 짧게 콕 탭하세요'
    };
  }

  if (rawPts.length < 2 || len < 24) {
    return { ok: false, segs: 0, mul: 1, verts: [], text: '획이 짧습니다 — 24px 이상 그으세요' };
  }

  const verts = extractCleanVertices(rawPts, { minSegPx: 22, minTurnDeg: 68, rdpEps: 13 });
  const segs = Math.max(0, verts.length - 1);
  const capped = Math.min(5, Math.max(1, segs));
  const mul = segmentDamageMultiplier(capped - 1);

  if (kind === 'slash1') {
    const ok = segs === 1;
    return {
      ok: ok,
      segs: segs,
      mul: mul,
      verts: verts,
      text: ok ? '직선 일섬 성공! (×1.00)' : ('꺾임 감지(' + segs + '구간) — 곧게 1회 그으세요')
    };
  }

  if (kind === 'slash2') {
    const ok = segs >= 2;
    return {
      ok: ok,
      segs: segs,
      mul: mul,
      verts: verts,
      text: ok ? (capped + '연참 일섬 성공! (×' + mul.toFixed(2) + ')') : '직선으로 읽혔습니다 — 68° 이상 꺾으세요'
    };
  }

  if (kind === 'slash3') {
    const ok = segs >= 3;
    return {
      ok: ok,
      segs: segs,
      mul: mul,
      verts: verts,
      text: ok ? (capped + '연쇄 일섬 성공! (×' + mul.toFixed(2) + ')') : (segs + '구간 — 2회 이상 꺾어 3연참을 만드세요')
    };
  }

  if (kind === 'ward') {
    const cx = w * 0.5, cy = h * 0.5, wardR = 28;
    let hitWard = false;
    for (let i = 1; i < verts.length; i++) {
      if (segHitsCircle(verts[i - 1].x, verts[i - 1].y, verts[i].x, verts[i].y, cx, cy, wardR)) {
        hitWard = true;
        break;
      }
    }
    const ok = segs >= 2 && !hitWard;
    return {
      ok: ok,
      segs: segs,
      mul: mul,
      verts: verts,
      hitWard: hitWard,
      text: hitWard
        ? '저주 부적에 닿았습니다 — 붉은 원을 피해 꺾으세요'
        : (segs < 2 ? '직선입니다 — 부적을 우회해 꺾어 그으세요' : '부적 회피 일섬 성공! (×' + mul.toFixed(2) + ')')
    };
  }

  return { ok: false, segs: segs, mul: mul, verts: verts, text: '다시 시도해 보세요' };
}

function guidePathForKind(kind, W, H) {
  const cx = W * 0.5, cy = H * 0.5;
  if (kind === 'slash1') return [{ x: cx - 86, y: cy + 8 }, { x: cx + 86, y: cy - 8 }];
  if (kind === 'slash2') return [{ x: cx - 78, y: cy + 36 }, { x: cx + 8, y: cy - 42 }, { x: cx + 82, y: cy + 32 }];
  if (kind === 'slash3') return [{ x: cx - 82, y: cy - 38 }, { x: cx + 56, y: cy - 38 }, { x: cx - 56, y: cy + 36 }, { x: cx + 82, y: cy + 36 }];
  if (kind === 'ward') return [{ x: cx - 84, y: cy + 44 }, { x: cx - 84, y: cy - 52 }, { x: cx + 84, y: cy - 52 }, { x: cx + 84, y: cy + 44 }];
  return [];
}

export function trainStatsOfSave(save, shape) {
  const arr = (save && save.train && save.train.stats && save.train.stats[shape]) || [];
  const last = arr.slice(-20);
  const hit = last.filter(function (v) { return v; }).length;
  return { n: last.length, hit: hit, rate: last.length ? hit / last.length : 0 };
}

export function createTrainController(deps) {
  const {
    elById,
    getSave,
    persist,
    showOv,
    hideOvs,
    getAudio,
    haptic,
    telemetry
  } = deps;

  const train = {
    shape: 'slash1', pts: [], drawing: false, raf: 0,
    result: null, animT: 0, need: 0, parryMode: false,
    drill: createDrillState('parry')
  };

  function renderTrainDrills() {
    const box = elById('trainDrills');
    if (!box) return;
    box.innerHTML = GIMMICK_DRILLS.map(function (d) {
      return '<button type="button" data-drill="' + d.id + '" class="' + (train.drill.kind === d.id ? 'on' : '') + '">' + d.name + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        const k = b.getAttribute('data-drill');
        train.drill = createDrillState(k);
        renderTrainDrills();
        const noteEl = elById('trainNote');
        if (noteEl) noteEl.textContent = getDrillDef(k).tip;
      });
    });
  }

  function renderTrainShapes() {
    const box = elById('trainShapes');
    if (!box) return;
    const save = getSave();
    if (!TRAIN_SHAPES.includes(train.shape)) train.shape = TRAIN_SHAPES[0];
    box.innerHTML = TRAIN_SHAPES.map(function (sh) {
      const st = trainStatsOfSave(save, sh);
      const label = SHAPE_LABEL[sh] || sh;
      return '<button type="button" data-shape="' + sh + '" class="' + (sh === train.shape ? 'on' : '') + '" aria-label="' + label + '" title="' + label + ' · ' + (st.n ? Math.round(st.rate * 100) + '%' : '—') + '">' + label + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        train.shape = b.getAttribute('data-shape');
        train.pts = [];
        train.result = null;
        renderTrainShapes();
      });
    });
    const noteEl = elById('trainNote');
    if (noteEl && SHAPE_TIP[train.shape]) noteEl.textContent = SHAPE_TIP[train.shape];
    const st = trainStatsOfSave(save, train.shape);
    const el = elById('trainStats');
    if (el) {
      const last = train.result ? train.result.text + ' · ' : '';
      el.textContent = last + '최근 ' + st.n + '회 중 ' + st.hit + '회 성공';
    }
    train.need = st.n >= 3 && st.rate < 0.8 && !train.result?.ok ? 1 : 0;
  }

  function trainDraw() {
    const cv = elById('trainCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.62);
    bg.addColorStop(0, 'rgba(24,22,26,1)');
    bg.addColorStop(1, 'rgba(9,8,11,1)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (train.parryMode) {
      const nowMs = performance.now();
      const drillDt = train._lastMs ? Math.min(0.05, Math.max(0.004, (nowMs - train._lastMs) / 1000)) : 0.016;
      train._lastMs = nowMs;
      stepDrill(train.drill, drillDt);
      drawDrillCanvas(ctx, W, H, train.drill);
      if (train.drillDrag && train.pts && train.pts.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(136,245,212,0.88)';
        ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let ti = 0; ti < train.pts.length; ti++) {
          const tp = train.pts[ti];
          if (ti === 0) ctx.moveTo(tp.x, tp.y); else ctx.lineTo(tp.x, tp.y);
        }
        ctx.stroke();
        ctx.restore();
      }
      const stEl = elById('trainStats');
      if (stEl) {
        const text = '최고 기록 ' + train.drill.best + '회';
        if (stEl.textContent !== text) stEl.textContent = text;
      }
      return;
    }

    if (train.shape === 'ward') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, 28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(181, 36, 27, 0.34)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 107, 90, 0.9)';
      ctx.stroke();
      ctx.font = '700 11px "InkSerif", serif';
      ctx.fillStyle = '#ffd2c9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('저주', W * 0.5, H * 0.5);
      ctx.restore();
    } else if (train.shape === 'tap') {
      const pulse = 18 + Math.sin(train.animT * 5) * 4;
      ctx.save();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(95, 232, 194, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 192, 104, 0.85)';
      ctx.fill();
      ctx.restore();
    }

    const ghost = guidePathForKind(train.shape, W, H);
    if (ghost.length >= 2) {
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(239,228,204,0.22)';
      ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ghost.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.stroke();
      ctx.restore();
      const k = (train.animT % 2.0) / 1.6;
      if (k <= 1) {
        const segTotal = ghost.length - 1;
        const f = k * segTotal;
        const idx = Math.min(segTotal - 1, Math.floor(f));
        const t = f - idx;
        const px = ghost[idx].x + (ghost[idx + 1].x - ghost[idx].x) * t;
        const py = ghost[idx].y + (ghost[idx + 1].y - ghost[idx].y) * t;
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232,192,104,0.85)';
        ctx.fill();
      }
    }

    if (train.pts.length) {
      ctx.save();
      ctx.strokeStyle = train.result && train.result.hitWard ? 'rgba(255,92,82,0.92)' : 'rgba(126,245,212,0.92)';
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      train.pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.stroke();
      if (train.result && train.result.verts && train.result.verts.length >= 2) {
        train.result.verts.forEach(function (v) {
          ctx.beginPath();
          ctx.arc(v.x, v.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffe599';
          ctx.fill();
        });
      }
      ctx.restore();
    }
    if (train.result) {
      ctx.save();
      ctx.font = '700 14px "InkSerif", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = train.result.ok ? 'rgba(46,230,166,0.96)' : 'rgba(255,134,114,0.96)';
      ctx.fillText(train.result.text, W / 2, H - 10);
      ctx.restore();
    }
  }

  function trainLoop(ts) {
    train.animT = (ts || 0) / 1000;
    trainDraw();
    train.raf = requestAnimationFrame(trainLoop);
  }

  function openTrain() {
    showOv('ov-train');
    train.pts = [];
    train.result = null;
    renderTrainShapes();
    if (!train.raf) train.raf = requestAnimationFrame(trainLoop);
    telemetry.event('train_open', { shape: train.shape });
  }

  function closeTrain() {
    if (train.raf) cancelAnimationFrame(train.raf);
    train.raf = 0;
    hideOvs();
    showOv('ov-title');
  }

  function trainPoint(e) {
    const cv = elById('trainCanvas');
    if (!cv) return { x: 0, y: 0 };
    const r = cv.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * cv.width / Math.max(1, r.width),
      y: (e.clientY - r.top) * cv.height / Math.max(1, r.height)
    };
  }

  function trainFinish() {
    if (!train.pts.length) return;
    const cv = elById('trainCanvas');
    const save = getSave();
    const audio = getAudio();
    const ev = evaluateFreeTrainStroke(train.shape, train.pts, cv ? cv.width : 320, cv ? cv.height : 230);
    save.train = save.train || { stats: {}, seen: 0 };
    save.train.stats[train.shape] = (save.train.stats[train.shape] || []).concat([ev.ok ? 1 : 0]).slice(-20);
    save.train.seen = (save.train.seen || 0) + 1;
    persist();
    train.result = ev;
    if (ev.ok) {
      if (audio && audio.justParry) audio.justParry();
      haptic([18, 14, 24]);
    } else if (audio && audio.whiff) {
      audio.whiff();
    }
    renderTrainShapes();
    telemetry.event('train_stroke', { shape: train.shape, segs: ev.segs, ok: ev.ok, mul: ev.mul });
  }

  function wireTrain() {
    const cv = elById('trainCanvas');
    if (!cv) return;
    const btnParry = elById('btnTrainParry');
    const footer = btnParry?.closest('.train-foot');
    if (footer) {
      let tap = null;
      footer.addEventListener('touchstart', e => {
        const button = e.target.closest('button');
        const t = e.touches[0];
        tap = button && e.touches.length === 1 ? { button, x: t.clientX, y: t.clientY } : null;
      }, { passive: true });
      footer.addEventListener('touchmove', e => {
        const t = e.touches[0];
        if (tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10) tap = null;
      }, { passive: true });
      footer.addEventListener('touchcancel', () => { tap = null; });
      footer.addEventListener('touchend', e => {
        const start = tap, t = e.changedTouches[0];
        tap = null;
        if (!start || !e.cancelable || e.touches.length || start.button.disabled) return;
        if (!start.button.contains(document.elementFromPoint(t.clientX, t.clientY))) return;
        e.preventDefault();
        start.button.click();
      }, { passive: false });
    }
    if (btnParry) btnParry.addEventListener('click', function () {
      train.parryMode = !train.parryMode;
      resetDrillRound(train.drill);
      train.drill.msg = '';
      btnParry.textContent = train.parryMode ? '일섬 연습으로' : '기믹·패링 훈련';
      const noteEl = elById('trainNote');
      if (noteEl) noteEl.textContent = train.parryMode ? getDrillDef(train.drill.kind).tip : (SHAPE_TIP[train.shape] || '');
      if (elById('trainShapes')) elById('trainShapes').style.display = train.parryMode ? 'none' : '';
      if (elById('trainDrills')) {
        elById('trainDrills').hidden = !train.parryMode;
        if (train.parryMode) renderTrainDrills();
      }
    });
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      const audio = getAudio();
      if (train.parryMode) {
        const pt = trainPoint(e);
        const isSpatial = train.drill && train.drill.kind !== 'parry' && train.drill.kind !== 'rhythm';
        if (isSpatial) {
          train.drillDrag = true;
          train.pts = [pt];
          try { cv.setPointerCapture(e.pointerId); } catch (_) { /* non-fatal fallback */ }
        }
        const res = handleDrillInput(train.drill, pt.x / Math.max(1, cv.width), pt.y / Math.max(1, cv.height));
        if (res === 'just' || res === 'step') {
          train.drillDrag = false;
          if (audio && audio.justParry) audio.justParry();
          haptic([24, 16, 36]);
        } else if (res === 'fail') {
          train.drillDrag = false;
          if (audio && audio.whiff) audio.whiff();
        }
        return;
      }
      train.drawing = true; train.result = null; train.pts = [trainPoint(e)];
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* non-fatal fallback */ }
    });
    cv.addEventListener('pointermove', function (e) {
      const audio = getAudio();
      if (train.drillDrag && train.parryMode) {
        e.preventDefault();
        const p = trainPoint(e);
        train.pts.push(p);
        const res = handleDrillInput(train.drill, p.x / Math.max(1, cv.width), p.y / Math.max(1, cv.height));
        if (res === 'just' || res === 'step') {
          train.drillDrag = false; train.pts = [];
          if (audio && audio.justParry) audio.justParry();
          haptic([24, 16, 36]);
        } else if (res === 'fail') {
          train.drillDrag = false; train.pts = [];
          if (audio && audio.whiff) audio.whiff();
        }
        return;
      }
      if (!train.drawing) return;
      e.preventDefault();
      const p = trainPoint(e), last = train.pts[train.pts.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1.5) train.pts.push(p);
    });
    cv.addEventListener('pointerup', function (e) {
      if (train.drillDrag) { train.drillDrag = false; train.pts = []; return; }
      if (!train.drawing) return;
      train.drawing = false;
      e.preventDefault();
      trainFinish();
    });
    cv.addEventListener('pointercancel', function () { train.drawing = false; train.drillDrag = false; });
  }

  return {
    train,
    renderTrainDrills,
    renderTrainShapes,
    openTrain,
    closeTrain,
    wireTrain,
    trainFinish
  };
}
