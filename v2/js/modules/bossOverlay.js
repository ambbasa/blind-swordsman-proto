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
  if ((rt.isBossIntroActive && rt.isBossIntroActive()) || (rt.S && (rt.S.bossFinishT || 0) > 0)) return;
  const _stNo = (rt.S && rt.S.stageNo) || 1;
  const _needPill = function (patKey) {
    if (_stNo <= 4 || (rt.S && rt.S.mode === 'train')) return true;
    const seen = rt.save && rt.save.patSeen;
    return !(seen && seen[patKey]);
  };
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
    if (!bInfo && z.openUntil > rt.S.elapsed) {
      const remaining = z.openUntil - rt.S.elapsed;
      bInfo = { mode: 'burn', name: '빈틈', hint: '지금 일섬하세요!',
        wowAlert: '빈틈 — 집중 공격!', stateKey: 'opening',
        rem: remaining, f: rt.clamp(remaining / 3, 0, 1), sweetOpen: true };
    }
    if (bInfo) {
      for (const id of ['bossCard', 'battleQuote']) {
        const panel = document.getElementById(id);
        if (panel && !panel.hidden) { panel.hidden = true; panel.classList.remove('show'); }
      }
    }
    const elapsedT = rt.S.elapsed || 0;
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
  /* v280: 보스 3초 빈틈(openUntil) 링은 bossFx 3D 금빛 토러스(openRing)로 렌더링 */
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
  /* v333 Phase 1-4: 보스 일반 근접 공격 바닥 부채꼴 예고(attack-tell 가독성 확보) */
  if (z.state === 'melee' && z.melee && !z.melee.hit) {
    const mf = rt.clamp(z.stateT / Math.max(0.01, z.melee.tell || 0.42), 0, 1);
    rt.bossFx.drawSweepTele(ctx, rt.projectXZ, z.x, z.z, z.melee.aimA, (z.melee.halfArc || 1.45) * 2, z.melee.range || 5.8, mf, t, true);
  }
  /* v1.02 신규 4대 기믹 최상위 시각 계층 렌더링 */
  if (z && z.alive) {
    const tt2 = rt.S.elapsed || 0;
    if (z.state === 'donut' && z.donut) {
      const dpSafe = z.donut.safeInside ? rt.projectXZ(z.x, z.z, 0.25) : rt.projectXZ(z.x, z.z + (z.donut.outerR || 6.5) + 1.2, 0.25);
      if (dpSafe.ok) drawWorldTag(ctx, dpSafe.x, dpSafe.y, z.donut.safeInside ? '안쪽 안전!' : '바깥 안전!', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
    } else if (z.state === 'soak' && z.soak) {
      /* v280: 결계 기둥은 bossFx 3D GLSL 빛기둥으로 렌더링 — 2D는 이름표만 표시 */
      for (let pi = 0; pi < (z.soak.pillars || []).length; pi++) {
        const pk = z.soak.pillars[pi];
        if (!pk || pk.done) continue;
        const pp = rt.projectXZ(pk.x, pk.z, 1.4);
        if (pp.ok) drawWorldTag(ctx, pp.x, pp.y, '일섬 파괴!', '#ffe89c', 'rgba(46,30,10,0.90)', '#f2b84b');
      }
    } else if (z.state === 'tether' && z.tether && rt.S.hero) {
      /* v280: 혈사슬은 bossFx 3D 사슬 광선·경계 링으로 렌더링 — 2D는 이름표만 표시 */
      drawWorldTag(ctx, hs.x, hs.y - 44, '외곽으로 끊기!', '#ffe89c', 'rgba(46,20,14,0.90)', '#ff785a');
    } else if (z.state === 'rhythm' && z.rhythm && rt.S.hero) {
      /* v280: 삼연격 수축 링은 bossFx 3D 토러스 링으로 렌더링 — 2D는 박자 태그만 표시 */
      const dur = z.rhythm.beats[z.rhythm.idx] || 0.6;
      const rem = Math.max(0, dur - (z.rhythm.t || 0));
      const sweet = rem <= 0.22;
      drawWorldTag(ctx, hs.x, hs.y - 46,
        '삼연격 ' + (z.rhythm.idx + 1) + '/' + z.rhythm.beats.length + (sweet ? ' · 지금 탭!' : ' · 대기'),
        sweet ? '#ffe89c' : '#a8ffdf',
        sweet ? 'rgba(54,36,8,0.94)' : 'rgba(10,44,34,0.90)',
        sweet ? '#ffe078' : '#3cf2aa');
    } else if (z.state === 'gaze' && z.gaze) {
      const backA = z.gaze.aimA + Math.PI;
      const gpSafe = rt.projectXZ(z.x + Math.cos(backA) * 3.6, z.z + Math.sin(backA) * 3.6, 0.3);
      const tagX = rt.clamp(gpSafe.x, 60, r.width - 60);
      const tagY = rt.clamp(gpSafe.y, 190, r.height - 90);
      const direction = Math.atan2(gpSafe.y - tagY, gpSafe.x - tagX);
      const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
      const label = tagX === gpSafe.x && tagY === gpSafe.y ? '등 뒤 안전!' : arrows[(Math.round(direction / (Math.PI / 4)) + 8) % 8] + ' 등 뒤로';
      if (gpSafe.ok) drawWorldTag(ctx, tagX, tagY, label, '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
    } else if (z.state === 'pizza' && z.pizza) {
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
  /* v280: 결계 조임 부적 기둥 빛기둥은 bossFx 3D GLSL로 렌더링 — 2D는 이름표만 표시 */
  const sk = rt.S.arena && rt.S.arena.shrink;
  if (sk) {
    sk.pillars.forEach(function (p) {
      if (!p.alive) return;
      const f = rt.projectXZ(p.x, p.z, 1.4);
      if (f.ok) drawWorldTag(ctx, f.x, f.y, '기둥 파괴!', '#ffe89c', 'rgba(46,30,10,0.90)', '#f2b84b');
    });
  }
  /* 기세 붕괴: 보스 무릎 꿇기 모션 + 발밑 HP 바 금빛 '빈틈 ×1.3'으로 표시 */
  /* §4.4 8장 합 겨루기: v0.53 주인공 아래 시선 고정대(drawGestureFocalDock)로 통합 */
  /* §4.4 8장 흉내: v0.50 수묵·주홍 테이퍼 레인 */
  if ((z.state === 'mimicTele' || z.state === 'mimicCharge') && z.mimic) {
    const m = z.mimic;
    const f = z.state === 'mimicCharge' ? 1 : rt.clamp(m.t / Math.max(0.01, m.tele), 0, 1);
  }
  /* §4.4 12장 무늬 뒤석기: 금빛 테두리 0.4초 */
  if (z.state === 'shuffle' && z.shuffle) {
    const s = z.shuffle, gold = s.gold > 0;
    if (gold) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -((t || 0) * 28);
      ctx.beginPath(); ctx.ellipse(bp.x, bp.y, 1.7 * wpc * 1.1, 1.0 * wpc * 1.1, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,220,118,0.86)'; ctx.lineWidth = 2.0; ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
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
  }
  /* v277: 저주 혈석 진 2D 점선 원 제거 */
  /* v277: 십자 검기 난무는 bossFx 3D GLSL 빔으로 렌더링 (2D 투박한 막대 제거) */
  if (z.state === 'crossSlash' && z.crossSlash) {
    const cs = z.crossSlash;
    const midA = cs.baseAng + Math.PI * 0.25;
    const pSafe = rt.projectXZ(z.x + Math.cos(midA) * 4.2, z.z + Math.sin(midA) * 4.2, 0.25);
    if (pSafe.ok && _needPill('crossSlash')) drawWorldTag(ctx, pSafe.x, pSafe.y, '빈 칸 안전!', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
  }
  /* v277: 낙화 연쇄 장판은 bossFx 3D GLSL 마법진으로 렌더링 */
  if (z.state === 'meteor' && z.meteor) {
    const mp = rt.projectXZ(z.meteor.x, z.meteor.z, 0.25);
    if (mp.ok && _needPill('meteor')) drawWorldTag(ctx, mp.x, mp.y, '이탈!', '#ffcbc2', 'rgba(54,14,12,0.88)', '#ff5e4d');
  }
  /* v277: 삼재 파동은 bossFx 3D GLSL 3레인 셰이더로 렌더링 */
  if (z.state === 'safetyDance' && z.safetyDance) {
    const sd = z.safetyDance;
    const xs = [sd.cx - sd.bandW, sd.cx, sd.cx + sd.bandW];
    const sc = rt.projectXZ(xs[sd.safeBand], sd.cz, 0.25);
    if (sc.ok && _needPill('safetyDance')) drawWorldTag(ctx, sc.x, sc.y, '안전 · 여기로!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
  }
  /* v277: 원혼 흡수 3D 구슬·연결 광선은 bossFx.syncGround3D에서 렌더 — 2D는 이름표만 표시 */
  if (z.state === 'soulOrbs' && z.soulOrbs) {
    const orbs = z.soulOrbs.orbs || [];
    for (let oi = 0; oi < orbs.length; oi++) {
      const ob = orbs[oi];
      if (!ob || !ob.alive) continue;
      const op = rt.projectXZ(ob.x, ob.z, 1.05);
      if (!op.ok) continue;
      drawWorldTag(ctx, op.x, op.y - 24, '일섬 차단!', '#ffe89c', 'rgba(52,14,16,0.90)', '#ff6858');
    }
  }
  /* v2.34 + v2.37 WoW 기믹 3: 흑월 흡인 (3D 소용돌이 셰이더 미지원 시에만 2D 폴백 원 표시 — 이중 링 어긋남 제거) */
  if (z.state === 'vortexPull' && z.vortexPull) {
    const vpOut = rt.projectXZ(z.x, z.z + (z.vortexPull.r || 6.5) + 1.0, 0.25);
    if (vpOut.ok && _needPill('vortexPull')) drawWorldTag(ctx, vpOut.x, vpOut.y, '원 밖 탈출!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
  }
  if (z.state === 'vortexPull' && z.vortexPull) {
    /* v402: 3D 소용돌이 셰이더를 가리는 2D 단색 빨간 채우기 제거 -> 선명한 회전 청옥 점선 탈출 경계 + 진행 펄스 호 */
    const vp = z.vortexPull;
    const f = rt.clamp(z.stateT / Math.max(0.01, vp.dur), 0, 1);
    const rx = vp.r * wpc, ry = rx * 0.58;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,76,104,' + (0.28 + 0.44 * f).toFixed(2) + ')';
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx * Math.max(0.15, f), ry * Math.max(0.15, f), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(84,245,196,0.88)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -((t || 0) * 34);
    ctx.beginPath(); ctx.ellipse(bp.x, bp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  /* v278: 1~3막 시련(hunt/feint/seal) & 4막 묵흔 역류(inkRite) 바닥·입체 연출은 bossFx 3D GLSL/메시로 렌더 — 2D는 고대비 이름표만 표시 */
  const trial = z.trial;
  const rite = z.signature || (trial?.props && trial);
  if (rite?.kind === 'sheath' && rite.beat === 1) {
    const hero = rt.projectXZ(rt.S.hero.x, rt.S.hero.z, 2.2);
    if (hero.ok) drawWorldTag(ctx, hero.x, hero.y, '지금 탭!', '#fff6cc', '#563616', '#ffd175');
  }
  // Keep the actionable boundary legible above terrain, bloom and impact effects.
  function footprint(p, radius, color) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = i*Math.PI/16;
      const pt = rt.projectXZ(p.x+radius*Math.cos(a),p.z+radius*Math.sin(a),0.08);
      if (!pt.ok) { ctx.restore(); return; }
      if (i === 0) ctx.moveTo(pt.x,pt.y); else ctx.lineTo(pt.x,pt.y);
    }
    ctx.closePath();
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,17,14,0.88)'; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke(); ctx.restore();
  }
  if (rite?.kind === 'lamps') {
    if (rite.beat < 2) footprint(rite.target,2.4,rite.beat ? '#ff694e' : '#ffbf89');
    else for (const p of rite.props) if (!p.used) footprint(p,1.25,'#ffe590');
  }
  if (rite?.kind === 'lamps' && rite.beat === 2) {
    const hero = rt.S.hero;
    let nearest = null, best = Infinity;
    for (const lamp of rite.props) {
      const distance = Math.hypot(hero.x-lamp.x, hero.z-lamp.z);
      if (!lamp.used && distance < best) { nearest = lamp; best = distance; }
    }
    if (nearest) {
      const from = rt.projectXZ(hero.x,hero.z,0.18), to = rt.projectXZ(nearest.x,nearest.z,0.18);
      ctx.save();
      ctx.strokeStyle = '#ffe8a1'; ctx.lineWidth = 2.5;
      ctx.setLineDash([7,7]); ctx.lineDashOffset = -t * 18;
      ctx.beginPath(); ctx.moveTo(from.x,from.y); ctx.lineTo(to.x,to.y); ctx.stroke();
      ctx.restore();
    }
  }
  if (rite) for (const p of rite.props) {
    if (p.used || !p.label) continue;
    const pt = rt.projectXZ(p.x, p.z, p.height);
    const label = rite.kind === "lamps" && rite.beat === 2 ? "여기에 닿으세요" : p.label;
    if (!pt.ok) continue;
    const tagY = pt.y - 17;
    const x = rt.clamp(pt.x, 70, r.width-70), y = rt.clamp(tagY, r.height*0.23, r.height*0.84);
    const angle = Math.atan2(tagY-y,pt.x-x);
    const arrow = ['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(angle/(Math.PI/4))+8)%8];
    const tag = Math.hypot(pt.x-x,tagY-y)>12 ? arrow+' '+label : label;
    drawWorldTag(ctx, x, y, tag, '#ffe8ae', 'rgba(39,24,14,0.88)', '#d4a45b');
  }
  if (trial?.kind === 'hunt') {
    const pt = rt.projectXZ(trial.origin.x, trial.origin.z, 0.25);
    if (pt.ok) drawWorldTag(ctx, pt.x, pt.y, trial.beat ? '교차 사선 이탈!' : '사선 밖으로 일섬!', '#ffcbc2', 'rgba(54,14,12,0.92)', '#ff5e4d');
  } else if (trial?.kind === 'feint') {
    if (bp.ok) drawWorldTag(ctx, bp.x, bp.y - 38, trial.beat ? '실검 · 지금 탭!' : '허초 · 탭 금지!',
      trial.beat ? '#ffe68c' : '#ffcbc2',
      trial.beat ? 'rgba(14,48,38,0.94)' : 'rgba(52,14,18,0.90)',
      trial.beat ? '#50f5c4' : '#ff6858');
  } else if (trial?.kind === 'seal') {
    trial.nodes.forEach((node, i) => {
      if (i < trial.beat) return;
      const pt = rt.projectXZ(node.x, node.z, 1.15);
      if (!pt.ok) return;
      const isCur = i === trial.beat;
      drawWorldTag(ctx, pt.x, pt.y - 22, (i + 1) + (isCur ? ' · 일섬 절단!' : ' · 대기'),
        isCur ? '#a8ffdf' : '#d6cff2',
        isCur ? 'rgba(10,44,34,0.92)' : 'rgba(28,22,46,0.86)',
        isCur ? '#3cf2aa' : '#9c8be6');
    });
  }
  if (z.inkRite) {
    const rite = z.inkRite, recall = rite.beat > rite.blasts;
    const pos = rite.target;
    const mark = rt.projectXZ(pos.x, pos.z, 0.25);
    if (mark.ok) {
      drawWorldTag(ctx, mark.x, mark.y,
        recall ? '① 안전지대 복귀!' : (rite.beat === 1 ? '① 기억 후 이탈!' : '② 폭발 이탈!'),
        recall ? '#a8ffdf' : '#ffcbc2',
        recall ? 'rgba(10,44,34,0.94)' : 'rgba(54,14,12,0.92)',
        recall ? '#3cf2aa' : '#ff5e4d');
    }
    if (!recall && rite.beat === 2) {
      const first = rt.projectXZ(rite.first.x, rite.first.z, 0.25);
      if (first.ok) drawWorldTag(ctx, first.x, first.y - 18, '① 돌아올 안전지대', '#a8ffdf', 'rgba(10,44,34,0.90)', '#3cf2aa');
    }
  }
  /* v277: 선풍 검기는 bossFx 3D GLSL 회전 광선으로 렌더링 */
  if (z.state === 'laserSweep' && z.laserSweep) {
    const isWarn = z.stateT < z.laserSweep.warn;
    if (_needPill('laserSweep')) drawWorldTag(ctx, bp.x, bp.y - 38, isWarn ? '측면 이동!' : '따라 돌기!', '#ffe89c', 'rgba(52,16,14,0.90)', '#ff6a52');
  }
  /* v277: 혈월 멸살 3D 석비·안전 그림자는 bossFx.syncGround3D에서 렌더 — 2D는 이름표만 표시 */
  if (z.state === 'losBlast' && z.losBlast) {
    const lb = z.losBlast;
    for (let i = 0; i < lb.pillars.length; i++) {
      const pl = lb.pillars[i];
      const midSafe = rt.projectXZ(z.x + Math.cos(pl.ang) * 8.2, z.z + Math.sin(pl.ang) * 8.2, 0.25);
      if (midSafe.ok) drawWorldTag(ctx, midSafe.x, midSafe.y, '엄폐 · 여기로!', '#a8ffdf', 'rgba(10,44,34,0.92)', '#3cf2aa');
    }
  }
  /* v277: 연쇄 낙뢰 3D 번개 말뚝·전격 광선은 bossFx.syncGround3D에서 렌더 — 2D는 이름표만 표시 */
  if (z.state === 'chainStake' && z.chainStake) {
    const cs = z.chainStake;
    for (let si = 0; si < cs.stakes.length; si++) {
      const sk = cs.stakes[si];
      if (!sk || !sk.alive) continue;
      const sp = rt.projectXZ(sk.x, sk.z, 1.1);
      if (!sp.ok) continue;
      drawWorldTag(ctx, sp.x, sp.y - 24, '일섬 절단!', '#d6f7ff', 'rgba(12,32,48,0.90)', '#74dcff');
    }
  }
  ctx.restore();
}

  return { drawBossPat };
}
