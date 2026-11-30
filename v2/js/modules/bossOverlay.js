/* v2/js/modules/bossOverlay.js — 보스 패턴 2D 캔버스 예고·배너·기물·기세·봉인 오버레이 렌더러 */

export function createBossOverlay(rt, deps) {
  const { bossPat, kiaiWin, bossMinions, reflectReady, bossPatList, bossBannerInfo } = deps;

/* WoW WeakAuras/DBM식 전장 바닥·대상 위 직접 행동 라벨 (shadowBlur 금지, Zero-GC) */
function drawWorldTag(ctx, x, y, text, fg, bg, border) {
  if (!text) return;
  ctx.save();
  ctx.font = '700 11.5px "InkSerif", "Gowun Batang", sans-serif';
  const tw = Math.min(132, Math.max(54, ctx.measureText(text).width + 16));
  const th = 22;
  ctx.fillStyle = bg || 'rgba(14,12,14,0.88)';
  ctx.strokeStyle = border || '#ffe07a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - tw * 0.5, y - th * 0.5, tw, th, 11);
  else ctx.rect(x - tw * 0.5, y - th * 0.5, tw, th);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg || '#fff4d4';
  ctx.fillText(text, x, y + 0.5, tw - 10);
  ctx.restore();
}

/* 보스 패턴 그림: 예고 색 고리·문구, 기모으기 게이지, 내려찍기 원, 탄막 부채, 영창, 은신 방울, 기세, 봉인. */
function drawBossPat(ctx, r, hs) {
  const z = rt.S.boss;
  if (z && z.alive) {
    rt.bossFx.setColorblind(rt.a11yCb());
    let bInfo = bossBannerInfo(z);
    if (!bInfo && rt.S.arena && rt.S.arena.shrink && rt.S.arena.shrink.pillars) {
      const aliveP = rt.S.arena.shrink.pillars.filter(function (p) { return p && p.alive; }).length;
      if (aliveP > 0) {
        bInfo = {
          mode: 'break', name: '결계 조임 (' + aliveP + '남음)',
          hint: '금빛 부적 기둥을 모두 일섬해 파괴!',
          wowAlert: '결계 조임 — 금빛 기둥 파괴!', stateKey: 'shrink',
          f: 0.5, sweetStart: 0.85
        };
      }
    }
    const elapsedT = rt.S.elapsed || 0;
    if (bInfo) rt.bossFx.drawSkillBanner(ctx, r, bInfo, elapsedT);
    if (rt.bossFx.drawRaidWarning) {
      rt.bossFx.drawRaidWarning(ctx, r, bInfo, elapsedT, function (mode) {
        if (rt.audio && rt.audio.bell) rt.audio.bell(0, mode === 'parry' || mode === 'burn' ? 'bolt' : 'hline');
      });
    }
  }
  if (rt.S.sealFx > 0) {
    const k = rt.clamp(rt.S.sealFx / 0.9, 0, 1);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '400 ' + Math.round(Math.min(r.width, r.height) * 0.32) + 'px "InkBrush", "InkSerif", serif';
    ctx.strokeStyle = 'rgba(0,0,0,' + (0.65 * k).toFixed(3) + ')';
    ctx.lineWidth = 8;
    ctx.strokeText('봉', r.width * 0.5, r.height * 0.42);
    ctx.fillStyle = 'rgba(232,192,74,' + (0.85 * k).toFixed(3) + ')';
    ctx.fillText('봉', r.width * 0.5, r.height * 0.42);
    ctx.restore();
  }
  /* 기물: 발밑 보랏빛 고리. 다음에 쏠 기물은 쏘기 직전 밝게 맥동한다.
     §4.1: 지금 역류할 수 있는 순간(보스 예고 중)이면 고리가 금빛으로 바뀐다 — '받아쳐라'의 색이다. */
  if (z && z.alive) {
    const M = bossPat().summon, tt = rt.S.elapsed || 0, wpc0 = rt.worldPerCss();
    const canReflect = reflectReady();
    ctx.save();
    bossMinions().forEach(function (q) {
    const f = rt.projectXZ(q.x, q.z, 0.05);
    const warn = q === rt.S.totemNext && (rt.S.totemShotT || 0) < M.shotWarn;
    ctx.lineWidth = canReflect ? 4 : (warn ? 4 : 2);
    const col = canReflect
      ? 'rgba(232,192,74,' + (0.65 + 0.35 * Math.sin(tt * 9)).toFixed(3) + ')'
      : (warn ? 'rgba(201,166,255,' + (0.6 + 0.4 * Math.sin(tt * 30)).toFixed(3) + ')' : 'rgba(201,166,255,0.45)');
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.ellipse(f.x, f.y, 0.9 * wpc0, 0.5 * wpc0, 0, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.restore();
  }
  /* v2.34 심안 반경 밖 보스 스킬 예고 증발 버그 수정: 보스가 살아 있으면 거리 무관 항상 예고 렌더링 */
  if (!z || !z.alive) return;
  const P = bossPat(), t = rt.S.elapsed || 0;
  const bp = rt.projectXZ(z.x, z.z, 0.05), wpc = rt.worldPerCss();
  /* 분신 중에는 진짜에게만 붙는 표시(예고 고리·문구·기세)를 숨긴다 — 진짜는 방울로만 가린다. */
  const onScr = !z.hidden && z.state !== 'clones' && bp.x > -40 && bp.y > -40 && bp.x < r.width + 40 && bp.y < r.height + 40;
  ctx.save();
  /* v0.54: 보스 발밑의 구식 2D 붉은/흰/금 타원 테두리 선 제거 — 3D 바닥 진법과 보스 발밑 HP 바·기세로 일원화 */
  if (rt.S.firstPatIcon) {
    rt.S.firstPatIcon.t -= rt.frameDt;
    if (rt.S.firstPatIcon.t <= 0) rt.S.firstPatIcon = null;
  }
  /* v2.28 보스 기믹 파훼 3.0초 빈틈(openUntil) 금빛 카운트다운 링 + 배지 (shadowBlur 금지) */
  if (onScr && (z.openUntil || 0) > t && z.state !== 'groggy') {
    const rem = Math.max(0, z.openUntil - t);
    const frac = rt.clamp(rem / 3.0, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * 10.0);
    const rx = Math.max(36, (z.r || 1.6) * wpc * 1.45);
    const ry = rx * 0.56;
    ctx.strokeStyle = 'rgba(255,214,102,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,116,' + (0.76 + 0.24 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac); ctx.stroke();
    const headP = rt.projectXZ(z.x, z.z, 3.3);
    if (headP.ok) {
      const bx = headP.x, by = headP.y - 12;
      ctx.fillStyle = 'rgba(20,14,6,0.88)';
      ctx.strokeStyle = '#ffe07a';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(bx - 44, by - 11, 88, 22, 11); ctx.fill(); ctx.stroke();
      ctx.font = '700 11px "InkSerif", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffe89c';
      ctx.fillText('빈틈 2× · ' + rem.toFixed(1) + 's', bx, by + 0.5);
    }
  }
  /* 기모으기 게이지: v0.53 주인공 바로 아래 시선 고정대 대형 타이밍 게이지 + 소용돌이 */
  if (z.state === 'kiai' && z.kiai) {
    const K = P.kiai, T = z.kiai.t, f = rt.clamp(z.stateT / T, 0, 1), g0 = (T - kiaiWin(K)) / T;
    const open = z.stateT >= T - kiaiWin(K), lock = z.kiai.lock;
    rt.bossFx.drawKiaiFocalGauge(ctx, r, hs, f, g0, open, lock, t);
    if (onScr) rt.bossFx.drawKiaiVortex(ctx, rt.projectXZ, z.x, z.z, f, open && !lock, t, rt.S.hero);
  }
  /* 내려찍기 예고: v0.52 커스텀 수묵 만다라 + 수렴 백금 타이밍 링 */
  if (z.state === 'slamTele' && z.slam) {
    const f = rt.clamp(z.stateT / z.slam.tele, 0, 1);
    rt.bossFx.drawSlamTele(ctx, rt.projectXZ, z.slam.x, z.slam.z, P.slam.r, f, t);
    const spSlam = rt.projectXZ(z.slam.x, z.slam.z, 0.2);
    if (spSlam.ok) drawWorldTag(ctx, spSlam.x, spSlam.y, '원 밖 회피!', '#ffcbc2', 'rgba(54,14,12,0.88)', '#ff5e4d');
  }
  /* 언월 횡참 예고: v0.53 3D 바닥 수묵 초승달 붓결 + 수렴 백금 칼날 호선 */
  if (z.state === 'sweepTele' && z.sweep) {
    const f = rt.clamp(z.stateT / Math.max(0.01, z.sweep.tele), 0, 1);
    rt.bossFx.drawSweepTele(ctx, rt.projectXZ, z.x, z.z, z.sweep.aimA, z.sweep.arc, z.sweep.range, f, t);
  }
  /* v1.02 신규 4대 기믹 최상위 시각 계층 렌더링 */
  if (z && z.alive) {
    const tt2 = rt.S.elapsed || 0;
    if (z.state === 'donut' && z.donut) {
      rt.bossFx.drawDonutTele(ctx, rt.projectXZ, z.x, z.z, z.donut.innerR, z.donut.outerR, z.donut.safeInside, z.stateT / Math.max(0.1, z.donut.dur), tt2);
      const dpSafe = z.donut.safeInside ? rt.projectXZ(z.x, z.z, 0.25) : rt.projectXZ(z.x, z.z + (z.donut.outerR || 6.5) + 1.2, 0.25);
      if (dpSafe.ok) drawWorldTag(ctx, dpSafe.x, dpSafe.y, z.donut.safeInside ? '안쪽 안전!' : '바깥 안전!', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
    } else if (z.state === 'soak' && z.soak) {
      rt.bossFx.drawSoakPillars(ctx, rt.projectXZ, z.soak.pillars, tt2);
      for (let pi = 0; pi < (z.soak.pillars || []).length; pi++) {
        const pk = z.soak.pillars[pi];
        if (!pk || pk.done) continue;
        const pp = rt.projectXZ(pk.x, pk.z, 1.4);
        if (pp.ok) drawWorldTag(ctx, pp.x, pp.y, '일섬 파괴!', '#ffe89c', 'rgba(46,30,10,0.90)', '#f2b84b');
      }
    } else if (z.state === 'tether' && z.tether && rt.S.hero) {
      rt.bossFx.drawTetherChain(ctx, rt.projectXZ, z.x, z.z, rt.S.hero.x, rt.S.hero.z, rt.dist(z, rt.S.hero), z.tether.breakDist, tt2);
      drawWorldTag(ctx, hs.x, hs.y - 44, '외곽으로 끊기!', '#ffe89c', 'rgba(46,20,14,0.90)', '#ff785a');
    } else if (z.state === 'rhythm' && z.rhythm && rt.S.hero) {
      const dur = z.rhythm.beats[z.rhythm.idx] || 0.6;
      rt.bossFx.drawRhythmTell(ctx, rt.projectXZ, hs, z.x, z.z, z.rhythm.idx, z.rhythm.beats.length, dur - z.rhythm.t, dur, tt2);
    } else if (z.state === 'gaze' && z.gaze) {
      rt.bossFx.drawGazeTele(ctx, rt.projectXZ, z.x, z.z, z.gaze.aimA, z.stateT / Math.max(0.1, z.gaze.dur), tt2);
      const backA = z.gaze.aimA + Math.PI;
      const gpSafe = rt.projectXZ(z.x + Math.cos(backA) * 3.6, z.z + Math.sin(backA) * 3.6, 0.3);
      if (gpSafe.ok) drawWorldTag(ctx, gpSafe.x, gpSafe.y, '등 뒤 안전!', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
    } else if (z.state === 'pizza' && z.pizza) {
      rt.bossFx.drawPizzaTele(ctx, rt.projectXZ, z.x, z.z, z.pizza.baseA, z.pizza.oddDanger, z.stateT / Math.max(0.1, z.pizza.dur), tt2);
      for (let ps = 0; ps < 6; ps++) {
        const isDanger = (ps % 2 === 1) === !!z.pizza.oddDanger;
        if (isDanger) continue;
        const midA = z.pizza.baseA + (ps + 0.5) * (Math.PI / 3);
        const spSafe = rt.projectXZ(z.x + Math.cos(midA) * 5.2, z.z + Math.sin(midA) * 5.2, 0.2);
        if (spSafe.ok) drawWorldTag(ctx, spSafe.x, spSafe.y, '안전!', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
      }
    }
    for (let zi = 0; zi < (rt.S.spirits || []).length; zi++) {
      const zsp = rt.S.spirits[zi];
      if (zsp && zsp.alive && zsp.zoneTag) rt.bossFx.drawZoneSpiritGuide(ctx, rt.projectXZ, rt.S.hero, zsp, tt2);
    }
  }
  /* 부적 탄막 예고: v0.53 공중 정렬 살부적 편대 + 갈필 먹연기 궤적 */
  if (z.state === 'volleyTele' && onScr) {
    const Vo = P.volley, f = rt.clamp(z.stateT / (z.volleyTele || Vo.tele), 0, 1);
    rt.bossFx.drawVolleyTele(ctx, rt.projectXZ, z.x, z.z, z.aimA, Vo.n, Vo.spread, f, t, z.volleyGold);
  }
  /* 영창 중 회전 수묵 만다라 진법 */
  if (z.state === 'chant' && z.chant && onScr) {
    const f = rt.clamp(z.stateT / (z.chantT || P.chant.t), 0, 1);
    rt.bossFx.drawChantMandala(ctx, rt.projectXZ, z.x, z.z, f, t);
  }
  /* 은신·분신의 방울: 소리가 나는 쪽 심안 가장자리에 비취 물결 */
  if ((z.state === 'veil' || z.state === 'clones') && z.ping > 0) {
    const p = rt.projectXZ(z.x, z.z, 0.8), a = Math.atan2(p.y - hs.y, p.x - hs.x), k = z.ping / 0.6;
    const rr = (rt.lastMarkMetrics.ring && rt.lastMarkMetrics.ring.px) || 120;
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(46,230,166,' + (0.85 * k).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(hs.x, hs.y, rr * (0.92 + 0.12 * (1 - k)), a - 0.3, a + 0.3); ctx.stroke();
  }
  /* v0.53 영창·봉인·합 겨루기: 주인공 바로 아래(엄지 위) 시선 고정대에 큼직하게 표시 */
  const want = z.state === 'chant' && z.chant
    ? { kind: 'chant', seq: z.chant.seq, i: z.chant.i, frac: 1 - rt.clamp(z.stateT / Math.max(0.01, z.chantT || P.chant.t), 0, 1), title: '원혼 영창 — 순서대로 그려 끊어라' }
    : z.state === 'seal'
      ? { kind: 'seal', seq: ['star'], i: 0, frac: 1 - rt.clamp(z.stateT / Math.max(0.01, P.seal.t), 0, 1), title: '귀물 봉인 — 교차별(★)을 그려라!' }
      : z.state === 'clash' && z.clash
        ? { kind: 'clash', seq: [z.clash.shape], i: 0, frac: 1 - rt.clamp(z.clash.t / Math.max(0.01, z.clash.win), 0, 1), title: '합 겨루기 ' + Math.min(z.clash.i + 1, z.clash.need) + '/' + z.clash.need + ' — 즉시 베어라!' }
        : null;
  /* v2.01: 제스처 강제 도크(봉인/영창/합겨루기) 비활성화 */
  /* 결계 수축: 부적 기둥마다 발밑 금빛 고리와 빛기둥 */
  const sk = rt.S.arena && rt.S.arena.shrink;
  if (sk) {
    sk.pillars.forEach(function (p) {
      if (!p.alive) return;
      const f = rt.projectXZ(p.x, p.z, 0.05), top = rt.projectXZ(p.x, p.z, 4.2);
      ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
      ctx.strokeStyle = 'rgba(232,192,74,' + (0.65 + 0.3 * Math.sin(t * 6)).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 1.1 * wpc, 0.6 * wpc, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const g = ctx.createLinearGradient(f.x, f.y, top.x, top.y);
      g.addColorStop(0, 'rgba(255,210,90,0.55)'); g.addColorStop(1, 'rgba(255,210,90,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      drawWorldTag(ctx, f.x, f.y - 34, '기둥 파괴!', '#ffe89c', 'rgba(46,30,10,0.90)', '#f2b84b');
    });
  }
  /* 기세 붕괴: 보스 무릎 꿇기 모션 + 발밑 HP 바 금빛 '빈틈 ×1.3'으로 표시 */
  /* §4.4 8장 합 겨루기: v0.53 주인공 아래 시선 고정대(drawGestureFocalDock)로 통합 */
  /* §4.4 8장 흉내: v0.50 수묵·주홍 테이퍼 레인 */
  if ((z.state === 'mimicTele' || z.state === 'mimicCharge') && z.mimic) {
    const m = z.mimic;
    const f = z.state === 'mimicCharge' ? 1 : rt.clamp(m.t / Math.max(0.01, m.tele), 0, 1);
    rt.bossFx.drawChargeTele(ctx, rt.projectXZ, z.x, z.z, z.x + m.dir.x * 11, z.z + m.dir.z * 11, f, t);
  }
  /* §4.4 12장 무늬 뒤석기: 금빛 테두리 0.4초 */
  if (z.state === 'shuffle' && z.shuffle) {
    const s = z.shuffle, gold = s.gold > 0;
    if (gold) {
      ctx.beginPath(); ctx.ellipse(bp.x, bp.y, 1.7 * wpc * 1.1, 1.0 * wpc * 1.1, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(232,192,74,0.95)'; ctx.lineWidth = 5; ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 13px "InkSerif", serif';
    ctx.fillStyle = gold ? 'rgba(255,236,190,0.98)' : 'rgba(200,190,170,0.6)';
    ctx.fillText((s.locked ? '위치 고정' : (gold ? '지금 — 일섬 고정!' : '위치가 바뀝니다')) + '  ' + Math.max(0, Math.ceil(s.dur - s.t)) + '초', r.width * 0.5, 118);
  }
  /* v2.34 일반 보스 돌진(tele) 예고 경로 + 저주 혈석 진(wardRing) 결계 원 */
  if ((z.state === 'telegraph' || z.state === 'tele') && z.aim) {
    const f = rt.clamp(z.stateT / Math.max(0.1, (rt.S.stage && rt.S.stage.boss && rt.S.stage.boss.telegraph) || 1.0), 0, 1);
    const dx = z.aim.x - z.x, dz = z.aim.z - z.z, L = Math.hypot(dx, dz) || 1;
    rt.bossFx.drawChargeTele(ctx, rt.projectXZ, z.x, z.z, z.x + (dx / L) * 10, z.z + (dz / L) * 10, f, t);
  }
  if (z.state === 'wardRing' && z.wardRing && onScr) {
    const f = rt.clamp(z.stateT / Math.max(0.1, z.wardRing.dur), 0, 1);
    const rx = 4.2 * wpc, ry = rx * 0.58;
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = 'rgba(255,76,60,' + (0.55 + 0.40 * f).toFixed(2) + ')';
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  /* v2.34 고대비 십자 검기 난무(+/×): 진홍 외곽 + 0->100% 차오르는 폭발 코어 */
  if (z.state === 'crossSlash' && z.crossSlash) {
    const cs = z.crossSlash;
    const f = rt.clamp(z.stateT / Math.max(0.01, cs.dur), 0, 1);
    const lw = Math.max(20, cs.width * wpc * 1.55);
    for (let k = 0; k < 2; k++) {
      const ang = cs.baseAng + k * (Math.PI * 0.5);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pA = rt.projectXZ(z.x - ca * cs.len, z.z - sa * cs.len, 0.12);
      const pB = rt.projectXZ(z.x + ca * cs.len, z.z + sa * cs.len, 0.12);
      if (!pA.ok || !pB.ok) continue;
      ctx.strokeStyle = 'rgba(255,48,36,0.34)';
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,112,64,' + (0.35 + 0.45 * f).toFixed(2) + ')';
      ctx.lineWidth = Math.max(4, lw * f);
      ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      ctx.strokeStyle = '#fff0b8';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
    }
  }
  /* v2.34 고대비 낙화 연쇄 장판: 선명한 주홍 테두리 + 0->100% 폭발 채움 원 */
  if (z.state === 'meteor' && z.meteor) {
    const mt = z.meteor;
    const f = rt.clamp(z.stateT / Math.max(0.01, mt.dur), 0, 1);
    const mp = rt.projectXZ(mt.x, mt.z, 0.12);
    if (mp.ok) {
      const rx = mt.r * wpc, ry = rx * 0.58;
      ctx.fillStyle = 'rgba(255,44,32,0.26)';
      ctx.beginPath(); ctx.ellipse(mp.x, mp.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,124,62,' + (0.28 + 0.36 * f).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(mp.x, mp.y, rx * f, ry * f, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff4432';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.ellipse(mp.x, mp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#fff0b0';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(mp.x, mp.y, rx * f, ry * f, 0, 0, Math.PI * 2); ctx.stroke();
      drawWorldTag(ctx, mp.x, mp.y, '이탈!', '#ffcbc2', 'rgba(54,14,12,0.88)', '#ff5e4d');
    }
  }
  /* v2.34 WoW 기믹 1: 삼재 파동 (좌·중·우 3구역 — 위험 진홍 vs 안전 비취) */
  if (z.state === 'safetyDance' && z.safetyDance) {
    const sd = z.safetyDance;
    const f = rt.clamp(z.stateT / Math.max(0.01, sd.dur), 0, 1);
    const xs = [sd.cx - sd.bandW, sd.cx, sd.cx + sd.bandW];
    for (let bi = 0; bi < 3; bi++) {
      const isSafe = (bi === sd.safeBand);
      const x0 = xs[bi] - sd.bandW * 0.48, x1 = xs[bi] + sd.bandW * 0.48;
      const z0 = sd.cz - 11.5, z1 = sd.cz + 11.5;
      const c1 = rt.projectXZ(x0, z0, 0.1), c2 = rt.projectXZ(x1, z0, 0.1), c3 = rt.projectXZ(x1, z1, 0.1), c4 = rt.projectXZ(x0, z1, 0.1);
      if (!c1.ok || !c2.ok || !c3.ok || !c4.ok) continue;
      ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c4.x, c4.y); ctx.closePath();
      ctx.fillStyle = isSafe ? 'rgba(52,242,168,0.20)' : ('rgba(255,48,38,' + (0.22 + 0.34 * f).toFixed(2) + ')');
      ctx.fill();
      ctx.strokeStyle = isSafe ? '#3cf2aa' : '#ff4638';
      ctx.lineWidth = isSafe ? 3.0 : 2.2;
      ctx.stroke();
      if (isSafe) {
        const sc = rt.projectXZ(xs[bi], sd.cz, 0.2);
        if (sc.ok) drawWorldTag(ctx, sc.x, sc.y, '안전 · 여기로!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
      }
    }
  }
  /* v2.34 WoW 기믹 2: 원혼 흡수 (수렴 구슬 + 보스 연결 점선) */
  if (z.state === 'soulOrbs' && z.soulOrbs) {
    const orbs = z.soulOrbs.orbs || [];
    const pulse = 0.5 + 0.5 * Math.sin(t * 9.0);
    for (let oi = 0; oi < orbs.length; oi++) {
      const ob = orbs[oi];
      if (!ob || !ob.alive) continue;
      const op = rt.projectXZ(ob.x, ob.z, 0.55);
      if (!op.ok) continue;
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(255,88,72,0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(op.x, op.y); ctx.lineTo(bp.x, bp.y); ctx.stroke();
      ctx.setLineDash([]);
      const orad = 14 + 3 * pulse;
      ctx.fillStyle = 'rgba(255,58,64,0.88)';
      ctx.beginPath(); ctx.arc(op.x, op.y, orad, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffe89c';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(op.x, op.y, orad + 3, 0, Math.PI * 2); ctx.stroke();
      drawWorldTag(ctx, op.x, op.y - 24, '일섬 차단!', '#ffe89c', 'rgba(52,14,16,0.90)', '#ff6858');
    }
  }
  /* v2.34 + v2.37 WoW 기믹 3: 흑월 흡인 (3D 소용돌이 셰이더 미지원 시에만 2D 폴백 원 표시 — 이중 링 어긋남 제거) */
  if (z.state === 'vortexPull' && z.vortexPull) {
    const vpOut = rt.projectXZ(z.x, z.z + (z.vortexPull.r || 6.5) + 1.0, 0.25);
    if (vpOut.ok) drawWorldTag(ctx, vpOut.x, vpOut.y, '원 밖 탈출!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
  }
  if (z.state === 'vortexPull' && z.vortexPull && !(rt.three && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnVortex)) {
    const vp = z.vortexPull;
    const f = rt.clamp(z.stateT / Math.max(0.01, vp.dur), 0, 1);
    const rx = vp.r * wpc, ry = rx * 0.58;
    ctx.fillStyle = 'rgba(220,32,68,0.26)';
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,72,96,' + (0.24 + 0.34 * f).toFixed(2) + ')';
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx * f, ry * f, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3cf2aa';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  }
  /* v2.34 WoW 기믹 4: 선풍 검기 (0.8초 예고 후 회전 굵은 붉은 광선) */
  if (z.state === 'laserSweep' && z.laserSweep) {
    const ls = z.laserSweep;
    const isWarn = z.stateT < ls.warn;
    const ca = Math.cos(ls.curA), sa = Math.sin(ls.curA);
    const p0 = rt.projectXZ(z.x, z.z, 0.25);
    const p1 = rt.projectXZ(z.x + ca * ls.len, z.z + sa * ls.len, 0.25);
    if (p0.ok && p1.ok) {
      const lw = Math.max(18, ls.width * wpc * 1.45);
      drawWorldTag(ctx, bp.x, bp.y - 38, isWarn ? '측면 이동!' : '따라 돌기!', '#ffe89c', 'rgba(52,16,14,0.90)', '#ff6a52');
      if (isWarn) {
        const wf = rt.clamp(z.stateT / Math.max(0.01, ls.warn), 0, 1);
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = 'rgba(255,82,60,' + (0.55 + 0.40 * wf).toFixed(2) + ')';
        ctx.lineWidth = lw * 0.7;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(255,44,36,0.78)';
        ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        ctx.strokeStyle = '#fff2c2';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }
    }
  }
  /* v2.35 WoW 기믹 5: 혈월 멸살 (석비 2기 + 뒤쪽 비취 안전 엄폐 그림자) */
  if (z.state === 'losBlast' && z.losBlast) {
    const lb = z.losBlast;
    const f = rt.clamp(z.stateT / Math.max(0.01, lb.dur), 0, 1);
    const rr = 12.5 * wpc;
    ctx.strokeStyle = 'rgba(255,44,40,' + (0.45 + 0.45 * f).toFixed(2) + ')';
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rr * f, rr * 0.58 * f, 0, 0, Math.PI * 2); ctx.stroke();
    for (let pi = 0; pi < lb.pillars.length; pi++) {
      const pl = lb.pillars[pi];
      const p0 = rt.projectXZ(pl.x, pl.z, 0.12);
      const aL = pl.ang - 0.34, aR = pl.ang + 0.34;
      const far1 = rt.projectXZ(z.x + Math.cos(aL) * 13.5, z.z + Math.sin(aL) * 13.5, 0.12);
      const far2 = rt.projectXZ(z.x + Math.cos(aR) * 13.5, z.z + Math.sin(aR) * 13.5, 0.12);
      if (p0.ok && far1.ok && far2.ok) {
        ctx.fillStyle = 'rgba(46,242,168,0.28)';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(far1.x, far1.y); ctx.lineTo(far2.x, far2.y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#3cf2aa'; ctx.lineWidth = 2.4; ctx.stroke();
      }
      if (p0.ok) {
        ctx.fillStyle = '#2a262c'; ctx.strokeStyle = '#ffe29c'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.roundRect(p0.x - 10, p0.y - 26, 20, 30, 4); ctx.fill(); ctx.stroke();
        const midSafe = rt.projectXZ(z.x + Math.cos(pl.ang) * 9.0, z.z + Math.sin(pl.ang) * 9.0, 0.2);
        if (midSafe.ok) drawWorldTag(ctx, midSafe.x, midSafe.y, '엄폐 · 여기로!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
      }
    }
  }
  /* v2.35 WoW 기믹 6: 연쇄 낙뢰 (번개 말뚝 2개 + 붉은 전격 선) */
  if (z.state === 'chainStake' && z.chainStake) {
    const cs = z.chainStake;
    const f = rt.clamp(z.stateT / Math.max(0.01, cs.dur), 0, 1);
    const s0 = cs.stakes[0], s1 = cs.stakes[1];
    const p0 = s0 ? rt.projectXZ(s0.x, s0.z, 0.5) : null;
    const p1 = s1 ? rt.projectXZ(s1.x, s1.z, 0.5) : null;
    if (p0 && p1 && p0.ok && p1.ok && (s0.alive || s1.alive)) {
      ctx.strokeStyle = 'rgba(255,62,48,' + (0.45 + 0.50 * f).toFixed(2) + ')';
      ctx.lineWidth = 5 + 5 * f;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      ctx.strokeStyle = '#fff0b8'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    for (let si = 0; si < cs.stakes.length; si++) {
      const sk = cs.stakes[si];
      if (!sk || !sk.alive) continue;
      const sp = rt.projectXZ(sk.x, sk.z, 0.5);
      if (!sp.ok) continue;
      ctx.fillStyle = 'rgba(116,220,255,0.88)'; ctx.strokeStyle = '#ffe89c'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawWorldTag(ctx, sp.x, sp.y - 24, '일섬 절단!', '#d6f7ff', 'rgba(12,32,48,0.90)', '#74dcff');
    }
  }
  ctx.restore();
}

  return { drawBossPat };
}
