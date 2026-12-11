/**
 * v2/js/modules/bossFx2d.js
 * 2D canvas telegraph banners, ground projections, and floating damage numbers for BossFx.
 */

import { clamp } from './mathUtil.js?v=v533';

export function easeOut(k) { return 1 - (1 - k) * (1 - k); }

function groundPoly(ctx, project, cx, cz, R, segs, rot) {
  const n = segs || 36, r0 = rot || 0;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = r0 + (i / n) * Math.PI * 2;
    const p = project(cx + Math.cos(a) * R, cz + Math.sin(a) * R, 0.04);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
}

function loadSprite(url) {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}

function spriteReady(img) {
  return !!(img && img.complete && img.naturalWidth > 0);
}

/* 화면 투영 기준 바닥 원형 에셋 그리기 (원근 압축비 자동 계산) */
function drawGroundSprite(ctx, project, img, cx, cz, R, rot, alpha, composite) {
  if (!spriteReady(img)) return false;
  const c = project(cx, cz, 0.04);
  const px = project(cx + R, cz, 0.04);
  const pz = project(cx, cz + R, 0.04);
  const rx = Math.hypot(px.x - c.x, px.y - c.y);
  const ry = Math.hypot(pz.x - c.x, pz.y - c.y);
  const radX = Math.max(8, (rx + ry) * 0.56);
  const radY = Math.max(5, radX * 0.56);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  if (composite && composite !== 'source-over') ctx.globalCompositeOperation = composite;
  ctx.translate(c.x, c.y);
  ctx.scale(1, radY / radX);
  ctx.rotate(rot || 0);
  ctx.drawImage(img, -radX, -radX, radX * 2, radX * 2);
  ctx.restore();
  return true;
}

const BANNER_STYLE = {
  dodge:  { tag: '회피',     accent: '#f05a42', bg: 'rgba(54,16,14,0.88)',  border: 'rgba(244,96,70,0.92)',   hint: '일섬으로 이탈!' },
  parry:  { tag: '받아치기', accent: '#f6d268', bg: 'rgba(46,34,12,0.90)',  border: 'rgba(248,212,102,0.95)', hint: '금빛 구간에서 탭!' },
  break:  { tag: '파훼',     accent: '#c9a6ff', bg: 'rgba(28,18,46,0.90)',  border: 'rgba(201,166,255,0.94)', hint: '대상 즉시 일섬!' },
  seal:   { tag: '봉인',     accent: '#ffd872', bg: 'rgba(44,30,10,0.92)',  border: 'rgba(255,222,120,0.98)', hint: '보스 일섬으로 마무리!' },
  soak:   { tag: '엄폐·진입', accent: '#f2b84b', bg: 'rgba(46,32,10,0.90)', border: 'rgba(242,184,75,0.95)',  hint: '안전 구역·기둥으로 일섬!' },
  burn:   { tag: '극딜',     accent: '#5be8c4', bg: 'rgba(10,44,38,0.92)',  border: 'rgba(91,232,196,0.96)',  hint: '보스 집중 일섬!' }
};

const INK_SERIF_FONT = '"InkSerif", "Gowun Batang", serif';
function drawOutlinedLabel(ctx, text, x, y, fillStyle, font, lineWidth, strokeStyle, baseline) {
  if (font) ctx.font = font;
  ctx.textAlign = 'center';
  if (baseline) ctx.textBaseline = baseline;
  ctx.strokeStyle = strokeStyle || 'rgba(10,12,16,0.92)';
  ctx.lineWidth = lineWidth || 4;
  ctx.fillStyle = fillStyle;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

export const bossFx2dMethods = {
  drawSkillBanner(ctx, r, info, t) {
    if (!info) return;
    const S = BANNER_STYLE[info.mode] || BANNER_STYLE.dodge;
    const f = clamp(info.f || 0, 0, 1);
    const sweet = info.sweetStart != null ? clamp(info.sweetStart, 0, 0.95) : 0.78;
    const isNow = !!info.sweetOpen || (info.mode === 'dodge' && f >= sweet);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 26);

    const w = Math.min(372, r.width - 20);
    const h = 52;
    const x = (r.width - w) * 0.5;
    const y = 132;

    ctx.save();
    /* 배경 패널 (한지 먹프레임 + 반응 순간 밝은 금/주홍 맥동) */
    ctx.fillStyle = isNow
      ? (info.mode === 'parry' ? 'rgba(96,68,14,0.95)' : 'rgba(92,20,16,0.95)')
      : S.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);
    else ctx.rect(x, y, w, h);
    ctx.fill();

    ctx.strokeStyle = isNow ? ('rgba(255,244,196,' + (0.75 + 0.25 * pulse).toFixed(3) + ')') : S.border;
    ctx.lineWidth = isNow ? 2.5 : 1.5;
    ctx.stroke();

    /* 왼쪽 대응 배지 ([회피] / [받아치기] / [파훼] / [봉인]) */
    const bw = 62;
    ctx.fillStyle = S.accent;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + 6, y + 6, bw, 20, 4);
    else ctx.rect(x + 6, y + 6, bw, 20);
    ctx.fill();
    ctx.font = '700 11.5px "InkSerif", serif';
    ctx.fillStyle = '#140f0c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(S.tag, x + 6 + bw * 0.5, y + 16);

    /* 1행: 스킬명 + 반응 상태 / 2행: 크고 선명한 즉시 행동 지시문 (플레이어가 베는 중에도 한눈에 식별) */
    ctx.textAlign = 'left';
    ctx.font = '700 13px "InkSerif", serif';
    ctx.fillStyle = '#fff5dc';
    const nameStr = info.name || '';
    ctx.fillText(nameStr, x + bw + 10, y + 16, w - bw - 82);

    ctx.textAlign = 'right';
    ctx.font = '700 12px "InkSerif", sans-serif';
    const hasRem = typeof info.rem === 'number' && isFinite(info.rem);
    const urgent = isNow || (hasRem && info.rem <= 0.65);
    ctx.fillStyle = urgent ? '#fff08a' : 'rgba(235,215,175,0.90)';
    const statusCore = info.mode === 'burn'
      ? '극딜'
      : (isNow ? (info.mode === 'parry' ? '지금 탭!' : (info.mode === 'dodge' ? '지금 회피!' : '지금 파훼!')) : '시전');
    const statusTxt = hasRem ? (statusCore + ' ' + info.rem.toFixed(1) + '초') : statusCore;
    ctx.fillText(statusTxt, x + w - 10, y + 16, 108);

    ctx.textAlign = 'center';
    ctx.font = '700 13px "InkSerif", "Gowun Batang", sans-serif';
    ctx.fillStyle = isNow ? '#fff4a8' : '#ffd88a';
    const actHint = '▶ ' + (info.hint || S.hint);
    ctx.fillText(actHint, x + w * 0.5, y + 34, w - 16);

    /* 하단 정밀 타이밍 게이지 바 */
    const bx = x + 6, by = y + 43, barW = w - 12, barH = 6;
    ctx.fillStyle = 'rgba(10,8,8,0.72)';
    ctx.fillRect(bx, by, barW, barH);

    /* 반응 스위트스팟(금빛 패링 창 / 직전 회피 창) 구간 표시 */
    if (info.mode === 'parry' || info.mode === 'dodge') {
      const sx = bx + barW * sweet;
      const sw = barW * (1 - sweet);
      ctx.fillStyle = info.mode === 'parry'
        ? ('rgba(255,222,102,' + (isNow ? 0.92 : 0.45).toFixed(3) + ')')
        : ('rgba(255,146,112,' + (isNow ? 0.85 : 0.35).toFixed(3) + ')');
      ctx.fillRect(sx, by, sw, barH);
    }

    /* 진행 채움 */
    ctx.fillStyle = isNow ? '#fff4be' : S.accent;
    ctx.fillRect(bx, by, barW * f, barH);

    /* 현재 타이밍 커서(흰 세로 눈금) */
    const cx = bx + barW * f;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 1.5, by - 2, 3, barH + 4);
    ctx.restore();
  },

  /* =====================================================================
   * v277 WoW DBM식 레이드 중앙 상단 대형 기믹 경보 (스킬 시전 시작 시 1.55초 팝업)
   * ===================================================================== */
  drawRaidWarning(ctx, r, info, t, onTrigger) {
    const nowT = t || 0;
    if (!this._raidWarn) {
      this._raidWarn = { key: '', t0: 0 };
    }
    if (!info) { this._raidWarn.key = ''; return; }
    const rw = this._raidWarn;
    const key = info.stateKey || (info.name + '|' + (info.wowAlert || info.hint || ''));
    if (rw.key !== key) {
      rw.key = key;
      rw.t0 = nowT;
      if (typeof onTrigger === 'function') onTrigger(info.mode || 'dodge');
    }

    const S = BANNER_STYLE[info.mode] || BANNER_STYLE.dodge;
    const f = clamp(info.f || 0, 0, 1);
    const sweet = info.sweetStart != null ? clamp(info.sweetStart, 0, 0.95) : 0.78;
    const isNow = !!info.sweetOpen || (info.mode === 'dodge' && f >= sweet);
    const hasRem = typeof info.rem === 'number' && isFinite(info.rem);
    const age = Math.max(0, nowT - rw.t0);
    const popIn = clamp(age / 0.14, 0, 1);
    const isIntro = age < 1.1;
    const pulse = 0.5 + 0.5 * Math.sin(nowT * 24);

    const w = Math.min(360, r.width - 24);
    const h = 52;
    const cx = r.width * 0.5;
    const cy = 152;

    ctx.save();
    ctx.translate(cx, cy);
    if (isIntro) {
      const sc = 0.92 + 0.08 * popIn;
      ctx.scale(sc, sc);
    }

    /* 통합 DBM 배너 배경 */
    ctx.fillStyle = isNow
      ? (info.mode === 'parry' ? 'rgba(92,64,14,0.94)' : (info.mode === 'burn' ? 'rgba(12,56,46,0.94)' : 'rgba(84,18,16,0.94)'))
      : S.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 8);
    else ctx.rect(-w * 0.5, -h * 0.5, w, h);
    ctx.fill();

    ctx.strokeStyle = (isNow || isIntro) ? ('rgba(255,244,196,' + (0.72 + 0.28 * pulse).toFixed(3) + ')') : S.border;
    ctx.lineWidth = (isNow || isIntro) ? 2.4 : 1.6;
    ctx.stroke();

    /* 좌측 역할 배지 */
    const bw = 60;
    ctx.fillStyle = S.accent;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.5 + 7, -h * 0.5 + 6, bw, 18, 4);
    else ctx.rect(-w * 0.5 + 7, -h * 0.5 + 6, bw, 18);
    ctx.fill();
    ctx.font = '700 11px "InkSerif", sans-serif';
    ctx.fillStyle = '#140f0c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(S.tag, -w * 0.5 + 7 + bw * 0.5, -h * 0.5 + 15);

    /* 1행 중앙: 스킬명 · 우측: 남은 시전 시간 */
    ctx.textAlign = 'left';
    ctx.font = '700 12.5px "InkSerif", serif';
    ctx.fillStyle = '#fff5dc';
    ctx.fillText(info.name || '', -w * 0.5 + bw + 13, -h * 0.5 + 15, w - bw - 108);

    ctx.textAlign = 'right';
    ctx.font = '700 11.5px "InkSerif", sans-serif';
    const urgent = isNow || (hasRem && info.rem <= 0.65);
    ctx.fillStyle = urgent ? '#fff08a' : 'rgba(235,215,175,0.92)';
    const statusCore = info.mode === 'burn' ? '극딜' : (isNow ? (info.mode === 'parry' ? '지금 탭!' : (info.mode === 'dodge' ? '지금 회피!' : '지금 파훼!')) : '시전');
    ctx.fillText(hasRem ? (statusCore + ' ' + info.rem.toFixed(1) + '초') : statusCore, w * 0.5 - 10, -h * 0.5 + 15, 86);

    /* 2행: 크고 선명한 즉시 행동 지시문 */
    ctx.textAlign = 'center';
    ctx.font = '800 14.5px "InkSerif", "Gowun Batang", sans-serif';
    ctx.fillStyle = (isNow || isIntro) ? '#fff6b2' : '#ffd88a';
    const actTxt = '▶ ' + (info.wowAlert || info.hint || S.hint);
    ctx.fillText(actTxt, 0, 7, w - 18);

    /* 하단 타이밍 바 */
    const bx = -w * 0.5 + 7, by = h * 0.5 - 10, barW = w - 14, barH = 5;
    ctx.fillStyle = 'rgba(10,8,8,0.75)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = isNow ? '#fff4be' : S.accent;
    ctx.fillRect(bx, by, barW * f, barH);
    ctx.restore();
  },

  /* v1.06 기믹 전용 혼령 시각 강조 링 + 주인공→안전지대 유도 점선 */
  drawZoneSpiritGuide(ctx, project, hero, sp, t) {
    if (!sp || !sp.alive || !sp.zoneTag) return;
    const pal = this._pal();
    const isGold = sp.zoneTag === 'soak';
    const isJade = sp.zoneTag === 'rhythm' || sp.zoneTag === 'tether' || sp.zoneTag === 'gaze';
    const col = isGold ? pal.soak : (isJade ? pal.parry : pal.safe);
    const colRgba = isGold ? (pal.soakFill + '0.72)') : (pal.safeFill + '0.72)');
    const p = project(sp.x, sp.z, 1.32);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 14);
    ctx.save();
    /* 1) 지면 안전 타겟 회전 링 */
    groundPoly(ctx, project, sp.x, sp.z, 0.95 + 0.16 * pulse, 24, (t || 0) * 1.8);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    /* 2) 주인공 발밑 -> 전용 혼령 유도 점선 */
    if (hero) {
      const hp = project(hero.x, hero.z, 0.35);
      ctx.strokeStyle = colRgba;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -(t || 0) * 44;
      ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    /* 3) 혼령 구슬 외곽 맥동 링 */
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22 + 5 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  },

  /* v1.03 시선 회피 (Gaze) — 보스 머리 위 붉은 눈 인장 + 전방 시선 원뿔 + 등 뒤 안전 표식 */
  drawGazeTele(ctx, project, bx, bz, aimA, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const hp = project(bx, bz, 2.65);
    ctx.save();
    /* 1) 전방 위험 시선 부채꼴 — 고대비 진홍 채움 + 선명한 경계선 + 차오르는 타이밍 호 */
    const R = 8.5, half = 1.05;
    const c = project(bx, bz, 0.06);
    ctx.beginPath(); ctx.moveTo(c.x, c.y);
    for (let i = 0; i <= 20; i++) {
      const a = aimA - half + (i / 20) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.06);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    const pal = this._pal();
    ctx.fillStyle = pal.dangerFill + (urgent ? '0.46)' : (0.24 + 0.18 * u).toFixed(3) + ')');
    ctx.fill();
    ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4c3c';
    ctx.lineWidth = urgent ? 3.6 : 2.8;
    ctx.stroke();

    /* 진행도 u에 따라 중심에서 뻗어 나가는 타이밍 부채꼴 */
    const progR = Math.max(0.5, R * u);
    ctx.beginPath(); ctx.moveTo(c.x, c.y);
    for (let i = 0; i <= 16; i++) {
      const a = aimA - half + (i / 16) * (half * 2);
      const p = project(bx + Math.cos(a) * progR, bz + Math.sin(a) * progR, 0.07);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(255,212,140,0.34)' : (pal.dangerFill + (0.16 + 0.16 * u).toFixed(3) + ')');
    ctx.fill();
    ctx.strokeStyle = '#fff0b8';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    /* 2) 보스 머리 위 붉은 눈 인장 */
    const ew = 28 + 10 * u, eh = 13 + 5 * u;
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y, ew, eh, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,8,10,0.88)'; ctx.fill();
    ctx.strokeStyle = urgent ? '#FFF0C2' : pal.danger; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(hp.x, hp.y, 7 + 3 * Math.sin(t * 20), 0, Math.PI * 2);
    ctx.fillStyle = pal.danger; ctx.fill();
    ctx.restore();
  },

  /* v1.03 부채꼴 순차 절단 (6-Slice Pizza) — 고대비 진홍 위험 + 청록 안전 칸 테두리 */
  drawPizzaTele(ctx, project, bx, bz, baseA, oddDanger, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const R = 9.5;
    const c = project(bx, bz, 0.05);
    const pal = this._pal();
    ctx.save();
    for (let s = 0; s < 6; s++) {
      const danger = (s % 2 === 1) === !!oddDanger;
      const a0 = baseA + s * (Math.PI / 3);
      const a1 = a0 + (Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      for (let i = 0; i <= 10; i++) {
        const a = a0 + (i / 10) * (a1 - a0);
        const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.05);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      if (danger) {
        ctx.fillStyle = urgent ? (pal.dangerFill + '0.48)') : (pal.dangerFill + (0.24 + 0.20 * u).toFixed(3) + ')');
        ctx.fill();
        ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
        ctx.lineWidth = urgent ? 3.2 : 2.4;
        ctx.stroke();
      } else {
        ctx.fillStyle = pal.safeFill + '0.24)';
        ctx.fill();
        ctx.strokeStyle = '#3cf2aa';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
    }
    ctx.restore();
  },

  /* v1.02 청록 안전 도넛 결계 (In / Out) — 고대비 경계선 + 차오르는 타이밍 링 */
  drawDonutTele(ctx, project, bx, bz, innerR, outerR, safeInside, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    ctx.save();
    const pal = this._pal();
    if (safeInside) {
      /* 바깥 도넛 = 위험(진홍), 안쪽 원 = 안전(청록) */
      groundPoly(ctx, project, bx, bz, outerR, 44, 0);
      ctx.fillStyle = pal.dangerFill + (urgent ? '0.42)' : (0.22 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      /* 수렴 타이밍 링 (outerR -> innerR) */
      const progR = innerR + (outerR - innerR) * (1 - u);
      groundPoly(ctx, project, bx, bz, progR, 40, -t * 0.35);
      ctx.strokeStyle = '#fff0b8';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      /* 안쪽 안전 원 */
      groundPoly(ctx, project, bx, bz, innerR, 40, t * 0.4);
      ctx.fillStyle = pal.safeFill + '0.32)';
      ctx.fill();
      ctx.strokeStyle = '#3cf2aa';
      ctx.lineWidth = 3.6;
      ctx.stroke();
    } else {
      /* 안쪽 원 = 위험(진홍), 바깥 = 안전(청록) */
      groundPoly(ctx, project, bx, bz, innerR, 40, 0);
      ctx.fillStyle = pal.dangerFill + (urgent ? '0.44)' : (0.24 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
      ctx.lineWidth = 3.4;
      ctx.stroke();

      /* 팽창 타이밍 원 (0 -> innerR) */
      groundPoly(ctx, project, bx, bz, Math.max(0.3, innerR * u), 36, -t * 0.4);
      ctx.fillStyle = urgent ? 'rgba(255,216,156,0.34)' : (pal.dangerFill + (0.16 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = '#fff0b8';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      /* 바깥 안전 경계선 */
      groundPoly(ctx, project, bx, bz, innerR + 0.45, 42, t * 0.3);
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = '#3cf2aa';
      ctx.lineWidth = 3.0;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  },

  /* v1.02 호박빛 소크 결계 기둥 (#F2B84B) — 수직 빛기둥 + 안쪽 화살표 + 진행 링 */
  drawSoakPillars(ctx, project, pillars, t) {
    if (!pillars || !pillars.length) return;
    ctx.save();
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      if (p.done) continue;
      const u = clamp((p.t || 0) / Math.max(0.1, p.dur || 3.2), 0, 1);
      const base = project(p.x, p.z, 0.05);
      const top = project(p.x, p.z, 6.2);
      const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      grad.addColorStop(0, 'rgba(242,184,75,0.48)');
      grad.addColorStop(0.65, 'rgba(242,184,75,0.16)');
      grad.addColorStop(1, 'rgba(242,184,75,0)');
      ctx.fillStyle = grad;
      const bw = 22 + 10 * Math.sin(t * 8 + i);
      ctx.fillRect(base.x - bw * 0.5, top.y, bw, Math.max(10, base.y - top.y));
      groundPoly(ctx, project, p.x, p.z, p.r || 2.2, 36, 0);
      ctx.fillStyle = 'rgba(242,184,75,0.16)'; ctx.fill();
      ctx.strokeStyle = '#F2B84B'; ctx.lineWidth = 3.2; ctx.stroke();
      groundPoly(ctx, project, p.x, p.z, Math.max(0.2, (p.r || 2.2) * (1 - u)), 32, t * 0.6);
      ctx.strokeStyle = '#FFF3C4'; ctx.lineWidth = 2.2; ctx.stroke();
      drawOutlinedLabel(ctx, '결계 진입!', base.x, base.y - 24, '#FFE494', '700 13px ' + INK_SERIF_FONT, 4, 'rgba(10,12,16,0.9)');
    }
    ctx.restore();
  },

  /* v1.02 혈사슬 결속 (Tether) — 보스↔주인공 붉은 사슬 + 이탈 절단 게이지 */
  drawTetherChain(ctx, project, bx, bz, hx, hz, curDist, breakDist, t) {
    const bp = project(bx, bz, 1.15);
    const hp = project(hx, hz, 1.0);
    const frac = clamp(curDist / Math.max(1, breakDist), 0, 1);
    ctx.save();
    const pal = this._pal();
    ctx.strokeStyle = frac >= 0.78 ? pal.parry : pal.danger;
    ctx.lineWidth = 3.6;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath(); ctx.moveTo(bp.x, bp.y); ctx.lineTo(hp.x, hp.y); ctx.stroke();
    ctx.setLineDash([]);
    const mx = (bp.x + hp.x) * 0.5, my = (bp.y + hp.y) * 0.5 - 16;
    ctx.font = '700 13px "InkSerif", "Gowun Batang", serif'; ctx.textAlign = 'center';
    const txt = '사슬 절단 ' + Math.round(frac * 100) + '%';
    drawOutlinedLabel(ctx, txt, mx, my, frac >= 0.78 ? '#85F5D4' : '#FF9A8A', null, 4);
    ctx.restore();
  },

  /* v1.02 세키로식 3연속 리듬 패링 (Rhythm Deflect) — 옥빛 수축 링 + 3박자 핍 */
  drawRhythmTell(ctx, project, hs, bx, bz, beatIdx, totalBeats, rem, beatDur, t) {
    const inJust = rem <= 0.22 && rem >= -0.04;
    const frac = clamp(rem / Math.max(0.1, beatDur), 0, 1);
    ctx.save();
    const innerR = 28, outerR = 28 + 56 * frac;
    const pal = this._pal();
    ctx.strokeStyle = inJust ? pal.parry : 'rgba(242,184,75,0.82)';
    ctx.lineWidth = inJust ? 4.0 : 2.4;
    ctx.beginPath(); ctx.arc(hs.x, hs.y, outerR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = inJust ? '#FFF8D6' : 'rgba(242,184,75,0.34)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(hs.x, hs.y, innerR, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '700 13px "InkSerif", "Gowun Batang", serif'; ctx.textAlign = 'center';
    const txt = (inJust ? '막기! ' : '리듬 패링 ') + (beatIdx + 1) + '/' + totalBeats;
    drawOutlinedLabel(ctx, txt, hs.x, hs.y - innerR - 12, inJust ? '#85F5D4' : '#F2CC79', null, 4);
    const tp = project(bx, bz, 1.5);
    const gr = inJust ? 26 : 14;
    ctx.translate(tp.x, tp.y);
    ctx.rotate(t * 4);
    ctx.fillStyle = inJust ? '#85F5D4' : '#FF785A';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = (i % 2 === 0) ? gr : gr * 0.22;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  },

  /* v357: 내려찍기 수묵 이중 먹선 + 8방 지반 균열 눈금 + 백열 팽창 링 */
  drawSlamTele(ctx, project, x, z, R, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const easeU = 1 - Math.pow(1 - u, 2);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 은은한 진홍 수묵 농담 바닥 (지반 질감 가독성 유지) */
    groundPoly(ctx, project, x, z, R, 42, 0);
    ctx.fillStyle = urgent
      ? 'rgba(228,46,38,' + (0.20 + 0.08 * Math.sin(t * 28)).toFixed(3) + ')'
      : 'rgba(156,24,28,' + (0.10 + 0.10 * u).toFixed(3) + ')';
    ctx.fill();

    /* 2) 수묵 이중 먹선 외곽 경계 (진한 먹테 + 주홍/백금 날빛) */
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = urgent ? 6.6 : 5.0;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#ffeab8' : 'rgba(255,78,56,0.92)';
    ctx.lineWidth = urgent ? 2.8 : 2.1;
    ctx.stroke();

    /* 3) 8방 방사형 균열 붓끝 눈금 (타격 범위 정밀 인지) */
    const tickIn = R * (0.80 - 0.06 * u);
    const tickOut = R * 1.05;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const p0 = project(x + Math.cos(a) * tickIn, z + Math.sin(a) * tickIn, 0.06);
      const p1 = project(x + Math.cos(a) * tickOut, z + Math.sin(a) * tickOut, 0.06);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.strokeStyle = 'rgba(12,8,10,0.62)';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.strokeStyle = urgent ? 'rgba(255,244,200,0.92)' : 'rgba(255,112,82,0.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    /* 4) 0 -> R 백열 타이밍 링 (외곽 먹선에 닿는 순간 충격파 폭발) */
    const rNow = Math.max(0.24, R * easeU);
    groundPoly(ctx, project, x, z, rNow, 38, -t * 0.35);
    ctx.fillStyle = urgent ? 'rgba(255,224,158,0.16)' : 'rgba(255,118,74,0.11)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,8,10,0.52)';
    ctx.lineWidth = urgent ? 5.6 : 4.2;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#fff9dc' : 'rgba(255,212,146,0.92)';
    ctx.lineWidth = urgent ? 3.0 : 2.2;
    ctx.stroke();

    /* 5) attack-tell: 직전 경보(u>=0.78) 시 8방 내향 위험 갈매기 표식(색각·무음 환경 중복 채널) */
    if (urgent) {
      const tipR = R * (0.86 - 0.04 * Math.sin(t * 28));
      const wingR = R * 1.12;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const tip = project(x + Math.cos(a) * tipR, z + Math.sin(a) * tipR, 0.10);
        const wL = project(x + Math.cos(a - 0.09) * wingR, z + Math.sin(a - 0.09) * wingR, 0.10);
        const wR = project(x + Math.cos(a + 0.09) * wingR, z + Math.sin(a + 0.09) * wingR, 0.10);
        ctx.moveTo(wL.x, wL.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(wR.x, wR.y);
      }
      ctx.strokeStyle = 'rgba(12,8,10,0.84)';
      ctx.lineWidth = 4.0;
      ctx.stroke();
      ctx.strokeStyle = '#fff4cc';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    ctx.restore();
  },

  /* v357: 돌진 수묵 이중 레일 + 전진 호선 파두 + 갈필 꺾쇠 화살 */
  drawChargeTele(ctx, project, bx, bz, ax, az, f, t) {
    const dx = ax - bx, dz = az - bz, L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
    const len = 24.0;
    const hw = 1.05;
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const easeU = 1 - Math.pow(1 - u, 2);

    const c0 = project(bx + nx * hw * 0.85, bz + nz * hw * 0.85, 0.05);
    const c1 = project(bx - nx * hw * 0.85, bz - nz * hw * 0.85, 0.05);
    const c2 = project(bx + ux * len - nx * hw * 1.1, bz + uz * len - nz * hw * 1.1, 0.05);
    const c3 = project(bx + ux * len + nx * hw * 1.1, bz + uz * len + nz * hw * 1.1, 0.05);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 은은한 진홍 수묵 레인 농담 */
    ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(228,48,38,0.20)' : ('rgba(156,24,28,' + (0.10 + 0.10 * u).toFixed(3) + ')');
    ctx.fill();

    /* 2) 좌우 개방형 수묵 이중 레일 (사각형 박스 느낌 제거) */
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y); ctx.lineTo(c3.x, c3.y);
    ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y);
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = urgent ? 6.2 : 4.8;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#ffeab8' : 'rgba(255,80,58,0.90)';
    ctx.lineWidth = urgent ? 2.6 : 2.0;
    ctx.stroke();

    /* 3) 전진 쇄도 파두 (끝에 도달하면 돌진 발사) */
    const fillL = len * easeU;
    const fw = hw * (0.85 + 0.25 * easeU);
    const f2 = project(bx + ux * fillL - nx * fw, bz + uz * fillL - nz * fw, 0.06);
    const f3 = project(bx + ux * fillL + nx * fw, bz + uz * fillL + nz * fw, 0.06);
    const fMid = project(bx + ux * (fillL + 0.72), bz + uz * (fillL + 0.72), 0.07);

    ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(f2.x, f2.y); ctx.quadraticCurveTo(fMid.x, fMid.y, f3.x, f3.y); ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(255,212,138,0.22)' : 'rgba(255,96,62,0.16)';
    ctx.fill();

    /* 선단 백금 호선 타이밍 날빛 */
    ctx.beginPath(); ctx.moveTo(f2.x, f2.y); ctx.quadraticCurveTo(fMid.x, fMid.y, f3.x, f3.y);
    ctx.strokeStyle = 'rgba(12,8,10,0.60)';
    ctx.lineWidth = urgent ? 6.2 : 4.6;
    ctx.stroke();
    ctx.strokeStyle = '#fff8d4';
    ctx.lineWidth = urgent ? 3.2 : 2.3;
    ctx.stroke();

    /* 4) 갈필 꺾쇠 방향 화살 3개 (이중 먹선 + 금빛 날) */
    for (let k = 0; k < 3; k++) {
      const s = ((t * 2.4 + k / 3) % 1) * len;
      const tip = project(bx + ux * (s + 0.78), bz + uz * (s + 0.78), 0.07);
      const lft = project(bx + ux * s + nx * 0.60, bz + uz * s + nz * 0.60, 0.07);
      const rgt = project(bx + ux * s - nx * 0.60, bz + uz * s - nz * 0.60, 0.07);
      ctx.beginPath(); ctx.moveTo(lft.x, lft.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(rgt.x, rgt.y);
      ctx.strokeStyle = 'rgba(12,8,10,0.62)';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = urgent ? '#fff8d4' : 'rgba(255,226,158,0.90)';
      ctx.lineWidth = 2.1;
      ctx.stroke();
    }
    ctx.restore();
  },

  /* v356: 언월 횡참 / 보스 근접 공격 수묵 초승달 붓결 예고 (촌스러운 평면 피자 조각 제거) */
  drawSweepTele(ctx, project, bx, bz, aimA, arcSpan, range, f, t, isMelee) {
    const u = clamp(f, 0, 1);
    const urgent = isMelee ? (u >= 0.48) : (u >= 0.78);
    const half = (arcSpan || 2.1) * 0.5;
    const R = range || 6.0;
    const rIn = R * (isMelee ? 0.34 : 0.24);
    const segs = 28;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 바깥 도넛 호(초승달 영역)만 수묵 농담으로 은은히 채움 — 중심 삼각형 노이즈 제거 */
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.05);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let i = segs; i >= 0; i--) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * rIn, bz + Math.sin(a) * rIn, 0.05);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (isMelee) {
      ctx.fillStyle = urgent ? 'rgba(255,212,118,0.18)' : ('rgba(218,142,68,' + (0.08 + 0.08 * u).toFixed(3) + ')');
    } else {
      ctx.fillStyle = urgent ? 'rgba(232,52,40,0.26)' : ('rgba(164,26,28,' + (0.12 + 0.12 * u).toFixed(3) + ')');
    }
    ctx.fill();

    /* 2) 수묵 갈필 외곽 궤적 2겹(먹선 + 외곽 날빛) */
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.06);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    /* v409: 두꺼운 6.5px 만화 검정 테두리 제거 -> 부드러운 발광 외곽 오라 + 날카로운 검기 선 */
    ctx.strokeStyle = isMelee
      ? (urgent ? 'rgba(255,224,132,0.34)' : 'rgba(255,172,72,0.22)')
      : (urgent ? 'rgba(255,108,76,0.38)' : 'rgba(220,52,44,0.22)');
    ctx.lineWidth = urgent ? 7.0 : 5.0;
    ctx.stroke();
    ctx.strokeStyle = isMelee
      ? (urgent ? 'rgba(255,248,220,0.92)' : 'rgba(255,204,112,0.78)')
      : (urgent ? 'rgba(255,232,188,0.92)' : 'rgba(255,96,68,0.82)');
    ctx.lineWidth = urgent ? 2.0 : 1.5;
    ctx.stroke();

    /* 3) 안쪽에서 바깥 호로 뻗어나가는 백열 타이밍 초승달 호선 */
    const rNow = rIn + (R - rIn) * (1 - Math.pow(1 - u, 2));
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const taper = Math.sin(frac * Math.PI);
      const a = aimA - half + frac * (half * 2);
      const rr = rNow - (1 - taper) * 0.22;
      const p = project(bx + Math.cos(a) * rr, bz + Math.sin(a) * rr, 0.07);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = isMelee
      ? (urgent ? '#ffffff' : 'rgba(255,232,160,0.92)')
      : (urgent ? '#fff8dc' : 'rgba(255,186,120,0.88)');
    ctx.lineWidth = urgent ? 3.4 : 2.4;
    ctx.stroke();

    /* 4) 양 측면 붓끝 가시(경계선 전체를 닫지 않고 외곽 끝단만 날카롭게 마감) */
    for (const sideA of [aimA - half, aimA + half]) {
      const pA = project(bx + Math.cos(sideA) * (R * 0.56), bz + Math.sin(sideA) * (R * 0.56), 0.06);
      const pB = project(bx + Math.cos(sideA) * R, bz + Math.sin(sideA) * R, 0.06);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = isMelee ? 'rgba(255,214,128,0.75)' : 'rgba(255,96,70,0.78)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  },

  /* v358: 기모으기(kiai) 수묵 이중 먹선 소용돌이 + 백열 금빛 수렴 링 (예고 문법 100% 통일) */
  drawKiaiVortex(ctx, project, bx, bz, f, open, t, heroPos) {
    const u = clamp(f, 0, 1);
    const easeU = 1 - Math.pow(1 - u, 2);
    const center = project(bx, bz, 1.0);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 12갈래 수묵 먹선 + 금빛 기운 소용돌이 */
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2 + t * 2.8;
      const rad0 = (3.6 - 1.9 * u) * (0.8 + 0.25 * (i % 3));
      const rad1 = Math.max(0.35, rad0 - 1.35);
      const p0 = project(bx + Math.cos(a0) * rad0, bz + Math.sin(a0) * rad0, 0.25 + (i % 3) * 0.35);
      const p1 = project(bx + Math.cos(a0 + 0.45) * rad1, bz + Math.sin(a0 + 0.45) * rad1, 0.9);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo((p0.x + center.x) * 0.5, (p0.y + center.y) * 0.5 - 12, p1.x, p1.y);
      ctx.strokeStyle = 'rgba(12,8,10,0.62)';
      ctx.lineWidth = open ? 5.2 : 3.8;
      ctx.stroke();
      ctx.strokeStyle = open
        ? 'rgba(255,240,152,' + (0.72 + 0.28 * Math.sin(t * 24 + i)).toFixed(3) + ')'
        : (i % 2 ? 'rgba(242,198,92,0.78)' : 'rgba(196,142,58,0.62)');
      ctx.lineWidth = open ? 2.4 : 1.7;
      ctx.stroke();
    }

    /* 2) 안쪽 고정 금빛 패링 타겟 링 (이중 먹선 + 백열 코어) */
    groundPoly(ctx, project, bx, bz, 1.35, 38, 0);
    ctx.fillStyle = open ? 'rgba(255,224,126,0.16)' : 'rgba(218,162,56,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = open ? 6.0 : 4.6;
    ctx.stroke();
    ctx.strokeStyle = open ? '#fff6c8' : 'rgba(242,198,84,0.86)';
    ctx.lineWidth = open ? 2.8 : 2.0;
    ctx.stroke();

    /* 3) 바깥에서 타겟 링으로 수렴하는 백열 타이밍 고리 */
    groundPoly(ctx, project, bx, bz, Math.max(1.35, 3.6 - 2.25 * easeU), 38, t * 0.8);
    ctx.strokeStyle = 'rgba(12,8,10,0.58)';
    ctx.lineWidth = open ? 5.2 : 3.8;
    ctx.stroke();
    ctx.strokeStyle = open ? '#ffffff' : 'rgba(255,222,138,0.92)';
    ctx.lineWidth = open ? 2.6 : 1.9;
    ctx.stroke();

    if (open) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 28);
      /* 3-b) 패링 스위트스팟 개방 4방 옥빛-금빛 락 노치 + 내향 섬광 호 */
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const ca = k * Math.PI * 0.5 + t * 0.8;
        const nOut = project(bx + Math.cos(ca) * 1.62, bz + Math.sin(ca) * 1.62, 0.12);
        const nIn = project(bx + Math.cos(ca) * 1.18, bz + Math.sin(ca) * 1.18, 0.12);
        const sL = project(bx + Math.cos(ca - 0.14) * 1.66, bz + Math.sin(ca - 0.14) * 1.66, 0.12);
        const sR = project(bx + Math.cos(ca + 0.14) * 1.66, bz + Math.sin(ca + 0.14) * 1.66, 0.12);
        ctx.moveTo(nOut.x, nOut.y);
        ctx.lineTo(nIn.x, nIn.y);
        ctx.moveTo(sL.x, sL.y);
        ctx.lineTo(nIn.x, nIn.y);
        ctx.lineTo(sR.x, sR.y);
      }
      ctx.strokeStyle = 'rgba(10,14,16,0.85)';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(126,252,218,' + (0.82 + 0.18 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    /* 4) 패링 창 개방 — 주인공 주위 이중 먹선 금빛 공명 링 + 즉시 지시 */
    if (open && heroPos) {
      const hp = project(heroPos.x, heroPos.z, 1.6);
      const pulse = 0.5 + 0.5 * Math.sin(t * 28);
      groundPoly(ctx, project, heroPos.x, heroPos.z, 1.65 + 0.25 * pulse, 34, t * 2);
      ctx.strokeStyle = 'rgba(12,8,10,0.74)';
      ctx.lineWidth = 7.0;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,238,144,' + (0.76 + 0.24 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      drawOutlinedLabel(ctx, '파훼 · 지금 탭!', hp.x, hp.y - 26, '#ffe580', '700 18px "InkSerif", serif', 5, 'rgba(14,10,8,0.92)', 'middle');
    }
    ctx.restore();
  },

  /* v0.53: 부적 탄막 예고 — 딱딱한 직선 레이저 제거!
     보스 주위에 부유하며 바깥을 조준하는 살부적 편대(boss-talisman.webp) + 짧은 갈필 먹연기 궤적 + 금빛 패링 예고 */
  drawVolleyTele(ctx, project, bx, bz, aimA, n, spread, f, t, goldMap) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const img = this.sprites.talisman;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const a = aimA + (n > 1 ? (i / (n - 1) - 0.5) : 0) * spread * 2;
      const isGold = !!(goldMap && goldMap[i]);
      const cosA = Math.cos(a), sinA = Math.sin(a);
      const nx = -sinA, nz = cosA;

      /* 1) 부적이 날아갈 방향을 암시하는 옅은 갈필 먹연기·주홍 꼬리 (딱딱한 직선 대신 부드러운 곡선 + 점차 소멸) */
      const startR = 1.35 + 0.35 * u;
      const endR = startR + 2.4 + 3.4 * u;
      const midR = (startR + endR) * 0.52;
      const sway = Math.sin(t * 9 + i * 1.4) * 0.24;
      const p0 = project(bx + cosA * startR, bz + sinA * startR, 0.72);
      const pm = project(bx + cosA * midR + nx * sway, bz + sinA * midR + nz * sway, 0.55);
      const p1 = project(bx + cosA * endR, bz + sinA * endR, 0.28);

      const g = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
      if (isGold) {
        g.addColorStop(0, urgent ? 'rgba(255,244,172,0.92)' : 'rgba(255,216,104,0.78)');
        g.addColorStop(0.65, 'rgba(232,172,54,0.30)');
        g.addColorStop(1, 'rgba(232,172,54,0)');
      } else {
        g.addColorStop(0, urgent ? 'rgba(255,176,120,0.85)' : 'rgba(220,56,38,0.68)');
        g.addColorStop(0.6, 'rgba(30,14,12,0.28)');
        g.addColorStop(1, 'rgba(18,10,10,0)');
      }
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(pm.x, pm.y, p1.x, p1.y);
      ctx.strokeStyle = g;
      ctx.lineWidth = (isGold ? 4.2 : 3.2) * (0.7 + 0.5 * u);
      ctx.lineCap = 'round';
      ctx.stroke();

      /* 2) 발사 직전 공중에 정렬되어 떠 있는 살부적 에셋 (보스 주위 반원 편대) */
      const hoverR = 1.45 + 0.55 * easeOut(u);
      const hoverY = 0.85 + 0.35 * u + Math.sin(t * 10 + i) * 0.08;
      const tp = project(bx + cosA * hoverR, bz + sinA * hoverR, hoverY);
      const tip = project(bx + cosA * (hoverR + 1.0), bz + sinA * (hoverR + 1.0), hoverY);
      const scrAng = Math.atan2(tip.y - tp.y, tip.x - tp.x);

      if (isGold) {
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 13 + 3 * Math.sin(t * 22 + i), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,232,126,' + (0.65 + 0.35 * u).toFixed(3) + ')';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      if (spriteReady(img)) {
        const sz = (isGold ? 28 : 22) * (0.75 + 0.35 * u);
        ctx.save();
        ctx.translate(tp.x, tp.y);
        ctx.rotate(scrAng + Math.PI * 0.5);
        ctx.globalAlpha = 0.6 + 0.4 * u;
        ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
        ctx.restore();
      }
    }
    ctx.restore();
  },

  /* =====================================================================
   * v0.53 시선 고정대(주인공 바로 아래 · 엄지 위, 화면 64~70%) 전용 반응 HUD
   * 1) drawKiaiFocalGauge : 기모으기 대형 타이밍 게이지 + 금빛 스위트스팟
   * 2) drawGestureFocalDock : 영창(3무늬) · 합 겨루기 · 봉인(★) 대형 제스처 도크
   * ===================================================================== */
  drawKiaiFocalGauge(ctx, r, hs, f, g0, open, lock, t) {
    const u = clamp(f || 0, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 28);
    const w = Math.min(256, r.width - 56);
    const h = 48;
    const x = (r.width - w) * 0.5;
    const y = clamp((hs ? hs.y : r.height * 0.5) + 64, r.height * 0.58, r.height * 0.72);

    ctx.save();
    ctx.fillStyle = open && !lock ? 'rgba(92,64,12,0.94)' : 'rgba(22,16,14,0.88)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10);
    else ctx.rect(x, y, w, h);
    ctx.fill();

    ctx.strokeStyle = open && !lock
      ? ('rgba(255,244,176,' + (0.75 + 0.25 * pulse).toFixed(3) + ')')
      : 'rgba(232,192,74,0.75)';
    ctx.lineWidth = open && !lock ? 2.6 : 1.6;
    ctx.stroke();

    /* 상단 안내 라벨 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = open && !lock ? '700 14px "InkSerif", serif' : '700 12.5px "InkSerif", serif';
    ctx.fillStyle = lock ? '#b2a89e' : (open ? '#fff2aa' : '#f4e6c8');
    const title = lock ? '기물 뒤로 피하라' : (open ? '지금 화면을 탭해 받아쳐라' : '기합 폭발 — 금빛 칸에서 화면 탭!');
    ctx.fillText(title, r.width * 0.5, y + 15);

    /* 하단 굵고 선명한 타이밍 바 */
    const bx = x + 12, by = y + 29, barW = w - 24, barH = 11;
    ctx.fillStyle = 'rgba(10,8,8,0.82)';
    ctx.fillRect(bx, by, barW, barH);

    /* 금빛 패링 스위트스팟 영역 */
    const sx = bx + barW * clamp(g0 || 0.7, 0, 0.95);
    const sw = barW * (1 - clamp(g0 || 0.7, 0, 0.95));
    ctx.fillStyle = lock ? 'rgba(120,112,104,0.45)' : (open ? '#ffe47a' : 'rgba(246,204,88,0.58)');
    ctx.fillRect(sx, by, sw, barH);
    ctx.strokeStyle = 'rgba(255,246,200,0.85)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sx, by, sw, barH);

    /* 차오르는 게이지 */
    ctx.fillStyle = lock ? '#8f8780' : (open ? '#ffffff' : '#e0583e');
    ctx.fillRect(bx, by + 2, barW * u, barH - 4);

    /* 흰색 타이밍 바늘 */
    const cx = bx + barW * u;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 2, by - 3, 4, barH + 6);
    ctx.restore();
  },

  drawGestureFocalDock(ctx, r, hs, want, t, brushMarkFn) {
    if (!want || !want.seq || !want.seq.length) return;
    const n = want.seq.length;
    const isSeal = want.kind === 'seal';
    const isClash = want.kind === 'clash';
    const accent = isSeal ? '#ffd86b' : (isClash ? '#f6d268' : '#5ce8c4');
    const gap = 64;
    const dockW = Math.max(206, n * gap + 56);
    const dockH = 88;
    const x = (r.width - dockW) * 0.5;
    const y = clamp((hs ? hs.y : r.height * 0.5) + 56, r.height * 0.56, r.height * 0.69);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 14);

    ctx.save();
    /* 반투명 옻칠 한지 도크 배경 (주인공 바로 아래, 엄지 그리기 영역 바로 위) */
    ctx.fillStyle = 'rgba(14,12,12,0.84)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, dockW, dockH, 12);
    else ctx.rect(x, y, dockW, dockH);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    /* 상단 짧은 행동 헤더 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 12.5px "InkSerif", serif';
    ctx.fillStyle = '#f6ebd4';
    ctx.fillText(want.title || '순서대로 그려 끊어라', r.width * 0.5, y + 14);

    /* 제스처 원형 메달 (큼직하고 현재 차례 강조 + 화살표) */
    const cy = y + 48;
    const x0 = r.width * 0.5 - (n - 1) * gap * 0.5;
    for (let i = 0; i < n; i++) {
      const sh = want.seq[i];
      const px = x0 + i * gap;
      const done = i < (want.i || 0);
      const cur = i === (want.i || 0);
      const rad = cur ? 23 + 1.5 * pulse : 18;

      /* 다음 순서 화살표 */
      if (i < n - 1) {
        ctx.font = '700 14px "InkSerif", "Gowun Batang", serif';
        ctx.fillStyle = done ? 'rgba(130,120,108,0.5)' : 'rgba(244,232,206,0.65)';
        ctx.fillText('›', px + gap * 0.5, cy);
      }

      ctx.beginPath();
      ctx.arc(px, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = done ? 'rgba(42,38,34,0.82)' : (cur ? 'rgba(24,38,34,0.95)' : 'rgba(16,14,16,0.78)');
      ctx.fill();
      ctx.lineWidth = cur ? 3.2 : 1.5;
      ctx.strokeStyle = done ? 'rgba(110,100,88,0.65)' : (cur ? accent : 'rgba(220,210,190,0.45)');
      ctx.stroke();

      /* 현재 그릴 무늬 외곽 맥동 고리 */
      if (cur) {
        ctx.beginPath();
        ctx.arc(px, cy, rad + 4 + 2 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isSeal || isClash
          ? ('rgba(255,224,118,' + (0.4 + 0.45 * pulse).toFixed(3) + ')')
          : ('rgba(92,232,196,' + (0.4 + 0.45 * pulse).toFixed(3) + ')');
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.fillStyle = done ? 'rgba(120,110,98,0.8)' : (cur ? '#fff8df' : accent);
      ctx.strokeStyle = ctx.fillStyle;
      if (done) {
        ctx.font = '700 16px "InkSerif", "Gowun Batang", serif';
        ctx.fillText('완료', px, cy + 1);
      } else if (sh === 'star') {
        ctx.beginPath();
        ctx.moveTo(px, cy - 13);
        ctx.lineTo(px + 8, cy + 11);
        ctx.lineTo(px - 13, cy - 4);
        ctx.lineTo(px + 13, cy - 4);
        ctx.lineTo(px - 8, cy + 11);
        ctx.closePath();
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (brushMarkFn) {
        brushMarkFn(ctx, sh, px, cy, cur ? 11.5 : 9);
      }
    }

    /* 하단 남은 시간 바 */
    const frac = clamp(want.frac != null ? want.frac : 1, 0, 1);
    const bx = x + 14, by = y + dockH - 11, barW = dockW - 28;
    ctx.fillStyle = 'rgba(10,8,8,0.75)';
    ctx.fillRect(bx, by, barW, 5);
    ctx.fillStyle = frac < 0.28 ? '#f05a42' : accent;
    ctx.fillRect(bx, by, barW * frac, 5);
    ctx.restore();
  },

  /* 영창(chant): 3D 바닥 만다라(boss-mandala.webp)만 사용해 보스 주위 인위적 2D 원형 테두리 제거 */
  drawChantMandala() {},

  /* 다중 장판: 3D 바닥 만다라(주인공 아래) + 2D 외곽 위험선·수렴 백금 타이밍 링 */
  drawHazards(ctx, project, hazards, t) {
    if (!hazards || !hazards.length) return;
    ctx.save();
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (!h || h.done || h.dead) continue;
      const u = clamp(h.t / Math.max(0.01, h.delay), 0, 1);
      const urgent = u >= 0.78;
      groundPoly(ctx, project, h.x, h.z, h.r, 32, 0);
      ctx.strokeStyle = 'rgba(16,10,10,0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = urgent ? 'rgba(255,240,186,0.96)' : ('rgba(244,82,54,' + (0.6 + 0.38 * u).toFixed(3) + ')');
      ctx.lineWidth = urgent ? 1.6 : 1.2;
      ctx.stroke();

      groundPoly(ctx, project, h.x, h.z, Math.max(0.2, h.r * u), 28, t * 0.9 + i);
      ctx.fillStyle = urgent ? 'rgba(232,54,36,0.12)' : ('rgba(204,40,28,' + (0.04 + 0.06 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff8d4' : 'rgba(255,208,126,0.85)';
      ctx.lineWidth = urgent ? 2.4 : 1.5;
      ctx.stroke();
    }
    ctx.restore();
  },

  /* v277: 3D 종족별 투사체 전환 완료 — 2D는 금빛 패링 가능 부적의 '탭!' 안내만 표시 */
  drawShots(ctx, project, shots, t, heroPos) {
    if (!shots || !shots.length || !heroPos) return;
    const near = [];
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (!sh || !sh.gold || sh.reflect) continue;
      const d = Math.hypot(sh.x - heroPos.x, sh.z - heroPos.z);
      if (d < 5.8) near.push({ sh: sh, d: d });
    }
    if (!near.length) return;
    near.sort(function (a, b) { return a.d - b.d; });
    const lim = Math.min(2, near.length);
    ctx.save();
    for (let i = 0; i < lim; i++) {
      const head = project(near[i].sh.x, near[i].sh.z, 0.92);
      drawOutlinedLabel(ctx, '탭!', head.x, head.y - 24, '#ffe580', '700 12px "InkSerif", serif', 3, 'rgba(16,12,8,0.9)', 'middle');
    }
    ctx.restore();
  },

  /* 매 프레임 잔상 리본 + 충격파 + 커스텀 크레이터 + 검기 + 플로팅 데미지 + 낙관 갱신·렌더 */
  draw(ctx, project, dt) {
    /* 1) 돌진 리본 궤적 */
    if (this.chargeTrail.length) {
      const keepT = [];
      for (let i = 0; i < this.chargeTrail.length; i++) {
        const pt = this.chargeTrail[i];
        pt.t += dt;
        if (pt.t < pt.dur) keepT.push(pt);
      }
      this.chargeTrail = keepT;
      if (keepT.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < keepT.length; i++) {
          const a = keepT[i - 1], b = keepT[i];
          const k = 1 - b.t / b.dur;
          const p0 = project(a.x, a.z, 0.75), p1 = project(b.x, b.z, 0.75);
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = 'rgba(18,10,10,' + (0.65 * k).toFixed(3) + ')';
          ctx.lineWidth = 14 * k + 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(236,68,46,' + (0.82 * k).toFixed(3) + ')';
          ctx.lineWidth = 6 * k + 1;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* 2) 폭발·충격파·커스텀 크레이터·횡참 검기·낙관 이벤트 */
    let writeE = 0;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      e.t += dt;
      const k = clamp(e.t / e.dur, 0, 1);
      ctx.save();
      if (e.kind === 'slam') {
        const u = easeOut(Math.min(1, k * 1.4)), fade = 1 - k;
        /* 지면 균열 크레이터는 3D 바닥(spawnImpact3D)에 깔리고, 2D는 얇은 외곽 충격파만 표시 */
        groundPoly(ctx, project, e.x, e.z, Math.max(0.3, e.r * (0.35 + 1.05 * u)), 40, e.seed);
        ctx.strokeStyle = 'rgba(16,10,10,' + (0.62 * fade).toFixed(3) + ')';
        ctx.lineWidth = 6 * fade + 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,176,92,' + (0.85 * fade).toFixed(3) + ')';
        ctx.lineWidth = 2.6 * fade + 0.8;
        ctx.stroke();
      } else if (e.kind === 'sweep') {
        const u = easeOut(k), fade = 1 - k;
        const distNow = e.r * (0.25 + 0.75 * u);
        const p = project(e.x + Math.cos(e.ang) * distNow, e.z + Math.sin(e.ang) * distNow, 0.85);
        const p0 = project(e.x, e.z, 0.85);
        const scrAng = Math.atan2(p.y - p0.y, p.x - p0.x);
        if (spriteReady(this.sprites.wave)) {
          const sz = (110 + 95 * u);
          ctx.translate(p.x, p.y);
          ctx.rotate(scrAng);
          ctx.globalAlpha = fade;
          ctx.drawImage(this.sprites.wave, -sz * 0.5, -sz * 0.5, sz, sz);
        } else {
          groundPoly(ctx, project, e.x, e.z, distNow, 28, e.ang);
          ctx.strokeStyle = 'rgba(246,84,56,' + (0.85 * fade).toFixed(3) + ')';
          ctx.lineWidth = 9 * fade;
          ctx.stroke();
        }
      } else if (e.kind === 'wave') {
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const rk = clamp((e.t - rIdx * 0.08) / e.dur, 0, 1);
          if (rk <= 0) continue;
          const ru = easeOut(rk), rf = 1 - rk;
          groundPoly(ctx, project, e.x, e.z, Math.max(0.4, e.r * ru), 44, rIdx * 0.4);
          ctx.strokeStyle = 'rgba(' + e.color.join(',') + ',' + (0.9 * rf).toFixed(3) + ')';
          ctx.lineWidth = (7 - rIdx * 2) * rf + 1.2;
          ctx.stroke();
        }
      } else if (e.kind === 'smoke') {
        const u = easeOut(k), fade = 1 - k;
        for (let s = 0; s < 7; s++) {
          const a = e.seed + (s / 7) * Math.PI * 2;
          const p = project(e.x + Math.cos(a) * e.r * u * 0.8, e.z + Math.sin(a) * e.r * u * 0.8, 0.3 + u * 1.4);
          const rr = (14 + (s % 3) * 6) * (0.6 + 0.8 * u);
          ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
          ctx.fillStyle = e.jade
            ? 'rgba(72,216,176,' + (0.28 * fade).toFixed(3) + ')'
            : 'rgba(18,14,14,' + (0.55 * fade).toFixed(3) + ')';
          ctx.fill();
        }
      } else if (e.kind === 'kanji') {
        const u = easeOut(k);
        const alpha = k < 0.16 ? (k / 0.16) : (1 - Math.max(0, (k - 0.55) / 0.45));
        const p = project(e.x, e.z, e.y + 0.8 * u);
        const sz = Math.round(44 + 16 * (1 - u));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '700 ' + sz + 'px "InkBrush", serif';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(' + e.rim.join(',') + ',' + (0.9 * alpha).toFixed(3) + ')';
        ctx.strokeText(e.text, p.x, p.y);
        ctx.fillStyle = 'rgba(' + e.color.join(',') + ',' + (0.95 * alpha).toFixed(3) + ')';
        ctx.fillText(e.text, p.x, p.y);
      }
      ctx.restore();
      if (k < 1) this.events[writeE++] = e;
    }
    this.events.length = writeE;

    /* 3) 보스 플로팅 데미지 숫자 */
    if (this.dmgNums.length) {
      let writeD = 0;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.dmgNums.length; i++) {
        const d = this.dmgNums[i];
        d.t += dt;
        const k = clamp(d.t / d.dur, 0, 1);
        const u = easeOut(k);
        const alpha = k < 0.15 ? k / 0.15 : (1 - Math.max(0, (k - 0.5) / 0.5));
        const p = project(d.x, d.z, d.y + 1.35 * u);
        const sz = d.weak ? Math.round(22 + 6 * (1 - u)) : (d.tone ? Math.round(19 + 4 * (1 - u)) : (d.resist ? 13 : 16));
        ctx.font = '700 ' + sz + 'px "InkSerif", serif';
        ctx.lineWidth = d.resist ? 2.5 : 4;
        ctx.strokeStyle = 'rgba(14,10,8,' + ((d.resist ? 0.7 : 0.92) * alpha).toFixed(3) + ')';
        ctx.strokeText(d.text, p.x, p.y);
        ctx.fillStyle = d.tone === 'dual'
          ? ('rgba(220,160,255,' + alpha.toFixed(3) + ')')
          : (d.tone === 'backstab'
            ? ('rgba(255,226,122,' + alpha.toFixed(3) + ')')
            : (d.weak
              ? ('rgba(255,226,112,' + alpha.toFixed(3) + ')')
              : (d.resist ? ('rgba(168,176,192,' + (0.85 * alpha).toFixed(3) + ')') : ('rgba(248,236,214,' + alpha.toFixed(3) + ')'))));
        ctx.fillText(d.text, p.x, p.y);
        if (k < 1) this.dmgNums[writeD++] = d;
      }
      ctx.restore();
      this.dmgNums.length = writeD;
    }
  }
};
