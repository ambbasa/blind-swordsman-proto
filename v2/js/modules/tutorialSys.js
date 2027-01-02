/* v2/js/modules/tutorialSys.js — 심안: 묵검 v1.26 접근성·첫 경험·튜토리얼·모드 UI */

/* v641: 튜토리얼 진행 배지를 흑칠·금선 명패(plaque_hud_chip)로 통일 */
import { answerOfBoss, signatureJustDodgeRem, ANSWER_RULES } from './bossAnswerRules.js?v=v719';

const TUT_PLAQUE_IMG = (typeof Image !== 'undefined') ? (() => { const im = new Image(); im.decoding = 'async'; im.src = 'assets/ui/plaque_hud_chip.webp?v=v719'; return im; })() : null;

export function createTutorialSys(rt) {
  const $ = rt.$;
/* ---------- v0.30 §11 접근성 · §8.2 '처음 보는 순간' · §7.3 동적 보정 · §8.1 몸통 튜토리얼 ----------
   난이도·연패·첫 경험은 모두 save에 남긴다(기기 안, 개인정보 없음). */
function a11yCb() { return !!(rt.save.a11y && rt.save.a11y.colorblind); }
/** 화면 흔들림을 줄이는 설정(켜면 흔들림 ×0.3, 느린 화면은 0.6배까지). */
function a11yShake() { return !!(rt.save.a11y && rt.save.a11y.shake); }
function a11yNoFlash() { return !!(rt.save.a11y && rt.save.a11y.noFlash); }
function haptic(pat) {
  if (typeof navigator !== 'undefined' && navigator.vibrate && !a11yShake() && !reducedMotion()) {
    try { navigator.vibrate(pat); } catch (_) { /* non-fatal fallback */ }
  }
}
const SWORD_GLOW_MAP = { muk: null, seori: 0x88e8ff, hwa: 0xff6838, maeng: 0x62f0bc, cheong: 0x78e8d8, gwi: 0xc078ff, thunder: 0xffe066, breaker: 0xff5240 };
function syncHeroWeaponCosmetic() {
  const _hTr = rt.three && (rt.three.heroSpr || rt.three.hero); if (!rt.art || !rt.art.heroSwordTrail || !_hTr) return;
  const sw = rt.swordOf ? rt.swordOf(rt.save) : null;
  const tr = rt.trailOf ? rt.trailOf(rt.save) : null;
  const swHex = sw ? (SWORD_GLOW_MAP[sw.id] != null ? SWORD_GLOW_MAP[sw.id] : null) : null;
  const cHex = tr && tr.id !== 'ink' ? tr.coreHex : null;
  const hHex = tr && tr.id !== 'ink' ? tr.hotHex : null;
  rt.art.heroSwordTrail(_hTr, swHex, cHex, hHex);
}
function setA11y(key, v) {
  rt.save.a11y = rt.save.a11y || { colorblind: 0, shake: 0 };
  rt.save.a11y[key] = v ? 1 : 0;
  rt.persist();
  syncA11yUi();
  return !!rt.save.a11y[key];
}
function syncA11yUi() {
  const cb = a11yCb(), sh = a11yShake();
  [['btnCb', '색약'], ['btnCb1', '색약']].forEach(function (p) {
    const b = $(p[0]); if (b) { b.textContent = p[1] + ': ' + (cb ? '켬' : '끔'); b.classList.toggle('on', cb); }
  });
  [['btnShake', '흔들림'], ['btnShake1', '흔들림']].forEach(function (p) {
    const b = $(p[0]); if (b) { b.textContent = p[1] + ': ' + (sh ? '줄임' : '켬'); b.classList.toggle('on', sh); }
  });
  const nf = a11yNoFlash();
  [['btnFlash', '섬광'], ['btnFlash1', '섬광']].forEach(function (p) {
    const b = $(p[0]); if (b) { b.textContent = p[1] + ': ' + (nf ? '줄임' : '켬'); b.classList.toggle('on', nf); }
  });
  if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('reduce-flash', nf);
  const gfxMode = (rt.save.a11y && rt.save.a11y.gfx) || 'normal';
  const gfxTxt = gfxMode === 'light' ? '가볍게' : (gfxMode === 'high' ? '높음' : '보통');
  ['btnGfx', 'btnGfx1'].forEach(function (id) {
    const b = $(id); if (!b) return;
    b.textContent = '그래픽: ' + gfxTxt;
    b.classList.toggle('on', gfxMode === 'light');
  });

}
function setLevelMode(mode) {
  rt.save.levelMode = 'pause';
  rt.persist();
  syncA11yUi();
  return rt.save.levelMode;
}
/* §8.2 저장 단위 기록: 한 번 본 순간은 다시 늦추지 않는다(무늬·패턴·기물·칼 튕김·참). */
function seen(k) { return !!(rt.save.moments && rt.save.moments[k]); }
function markSeen(k) {
  rt.save.moments = rt.save.moments || {};
  if (rt.qa && rt.qa.noFirstMoments) return false;
  if (rt.save.moments[k]) return false;
  rt.save.moments[k] = 1;
  rt.persist();
  return true;
}
/* §7.3 같은 장 연패 기억. */
function streakOf(stageNo) {
  const s = rt.save.streak;
  return (s && (s.stage | 0) === (stageNo | 0)) ? (s.n | 0) : 0;
}
function bumpStreak(stageNo, win) {
  const n = win ? 0 : Math.min(9, streakOf(stageNo) + 1);
  rt.save.streak = n ? { stage: stageNo | 0, n: n } : null;
  rt.persist();
  return n;
}
/** 느린 화면을 한 가지 통로로 모은다(튜토리얼·첫 등장·간발). 흔들림을 줄인 설정이면 0.6배까지. */
function addSlow(mul, dur) {
  if (!rt.S) return;
  let m = mul, d = dur;
  if (a11yShake() || reducedMotion()) { m = Math.max(0.6, m); d = Math.max(d, 0.001) * 0.6; }
  rt.S.slowMul = Math.min(rt.S.slowMul || 1, m);
  rt.S.slowMulT = Math.max(rt.S.slowMulT || 0, d);
}
function reducedMotion() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}
/* 무늬·기물의 유도 획 모양(화면 좌표). 유도 획·첫 등장 안내·기물 연습이 같은 함수를 쓴다. */
function ghostShapePath(type, cx, cy, s) {
  const p = [];
  const line = function (x1, y1, x2, y2, n) {
    n = n || 20;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); p.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t }); }
  };
  if (type === 'vline') line(cx, cy - s, cx, cy + s, 18);
  else if (type === 'vee') { line(cx - s * 0.8, cy - s * 0.7, cx, cy + s * 0.8, 12); line(cx, cy + s * 0.8, cx + s * 0.8, cy - s * 0.7, 12); }
  else if (type === 'bolt') { line(cx + s * 0.25, cy - s, cx - s * 0.25, cy - s * 0.15, 8); line(cx - s * 0.25, cy - s * 0.15, cx + s * 0.3, cy + s * 0.12, 7); line(cx + s * 0.3, cy + s * 0.12, cx - s * 0.25, cy + s, 9); }
  else if (type === 'circle') { for (let i = 0; i <= 44; i++) { const a = -Math.PI * 0.5 + Math.PI * 2 * (i / 44); p.push({ x: cx + Math.cos(a) * s * 0.8, y: cy + Math.sin(a) * s * 0.8 }); } }
  else if (type === 'square') { line(cx - s * 0.7, cy - s * 0.7, cx + s * 0.7, cy - s * 0.7, 10); line(cx + s * 0.7, cy - s * 0.7, cx + s * 0.7, cy + s * 0.7, 10); line(cx + s * 0.7, cy + s * 0.7, cx - s * 0.7, cy + s * 0.7, 10); line(cx - s * 0.7, cy + s * 0.7, cx - s * 0.7, cy - s * 0.7, 10); }
  else if (type === 'tri') { line(cx, cy - s * 0.8, cx + s * 0.8, cy + s * 0.6, 10); line(cx + s * 0.8, cy + s * 0.6, cx - s * 0.8, cy + s * 0.6, 10); line(cx - s * 0.8, cy + s * 0.6, cx, cy - s * 0.8, 10); }
  else if (type === 'arc') { for (let i = 0; i <= 26; i++) { const a = Math.PI * (i / 26); p.push({ x: cx - Math.cos(a) * s * 0.85, y: cy + Math.sin(a) * s * 0.6 }); } }
  else if (type === 'spiral') { for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 4.0 - 0.4, r = s * (0.1 + 0.75 * t); p.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); } }
  else line(cx - s, cy, cx + s, cy, 18);
  return p;
}
function drawGhostPath(ctx, pts, color, alpha, width) {
  if (!pts || pts.length < 2) return;
  const t = reducedMotion() ? 0 : ((rt.S && rt.S.elapsed) || 0);
  const w = width || 5;
  const strokeCol = color || '#c8a662';
  const trace = function () {
    ctx.beginPath();
    pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
  };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(14,10,12,0.58)';
  ctx.globalAlpha = alpha;
  ctx.lineWidth = w + 5;
  trace();
  ctx.stroke();

  ctx.strokeStyle = strokeCol;
  ctx.globalAlpha = alpha * 0.28;
  ctx.lineWidth = w + 2.5;
  trace();
  ctx.stroke();

  ctx.globalAlpha = alpha * 0.92;
  ctx.lineWidth = w;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -((t * 90) % 22);
  trace();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244,232,204,0.82)';
  ctx.globalAlpha = alpha * 0.85;
  ctx.lineWidth = Math.max(1.5, w * 0.34);
  trace();
  ctx.stroke();
  ctx.setLineDash([]);

  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - Math.cos(ang - 0.5) * 16, b.y - Math.sin(ang - 0.5) * 16);
  ctx.lineTo(b.x - Math.cos(ang + 0.5) * 16, b.y - Math.sin(ang + 0.5) * 16);
  ctx.closePath();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = 'rgba(14,10,12,0.68)';
  ctx.stroke();
  ctx.fillStyle = strokeCol;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(b.x - Math.cos(ang) * 2, b.y - Math.sin(ang) * 2);
  ctx.lineTo(b.x - Math.cos(ang - 0.38) * 10, b.y - Math.sin(ang - 0.38) * 10);
  ctx.lineTo(b.x - Math.cos(ang + 0.38) * 10, b.y - Math.sin(ang + 0.38) * 10);
  ctx.closePath();
  ctx.fillStyle = 'rgba(244,232,204,0.86)';
  ctx.fill();
  ctx.restore();
}
/* ---------- §8.1 v396 3단 온보딩: 1장 4단계 행동완료형 + 첫 보스전 3단계 + 신규 기믹 적시 가이드 ---------- */
const TUT_STEPS = [
  { id: 'slash',  label: '일섬',      hint: '화면을 길게 그어 적을 관통하세요' },
  { id: 'chain',  label: '꺾기 연쇄',  hint: '한 획으로 방향을 꺾어 2기 이상 베세요' },
  { id: 'parry',  label: '패링·반격',  hint: '다가올 때 제자리 탭 후 금빛 반격 일섬' },
  { id: 'cleave', label: '참 해방',    hint: '참 버튼을 눌러 포위를 일소하세요' }
];
const GIMMICK_HINTS = {
  losBlast:    '혈월 멸살 — 석주 뒤로 숨어 피하세요',
  vortexPull:  '흑월 흡인 — 바깥으로 일섬해 벗어나세요',
  laserSweep:  '선풍 검기 — 회전 검기를 따라 돌거나 일섬으로 통과하세요',
  soulOrbs:    '원혼 흡수 — 보스에게 닿기 전에 붉은 구슬을 베세요',
  cursedWards: '저주 혈석 — 붉은 결계는 밟지 말고 우회하세요'
};

function clearTutZombies() {
  if (!rt.S || !rt.S.zombies) return;
  for (let i = rt.S.zombies.length - 1; i >= 0; i--) {
    const z = rt.S.zombies[i];
    if (z && !z.isBoss) {
      z.alive = false;
      if (z.obj) {
        if (rt.art && rt.art.disposeChar) rt.art.disposeChar(z.obj);
        if (rt.three && rt.three.scene) rt.three.scene.remove(z.obj);
        z.obj = null;
      }
      if (z.mesh && rt.three && rt.three.scene) {
        rt.three.scene.remove(z.mesh);
        z.mesh = null;
      }
      rt.S.zombies.splice(i, 1);
    }
  }
  if (rt.three && rt.three.dying && rt.three.dying.length) {
    for (let i = rt.three.dying.length - 1; i >= 0; i--) {
      const d = rt.three.dying[i];
      if (d && d.obj) {
        if (rt.art && rt.art.disposeChar) rt.art.disposeChar(d.obj);
        if (rt.three.scene) rt.three.scene.remove(d.obj);
      }
    }
    rt.three.dying.length = 0;
  }
}

function setupTutorialStep(stepId) {
  const T = rt.S && rt.S.tutorial;
  if (!T || !T.on || !rt.S || !rt.S.hero) return;
  const idx = TUT_STEPS.findIndex(function (s) { return s.id === stepId; });
  T.step = stepId;
  T.stepIdx = idx >= 0 ? idx : 0;
  T.stepT = 0;
  T.nextStep = null;
  T.nextAt = -1;
  T.idleHinted = false;
  const p = rt.S.hero;
  const btnC = $('btnCleave');
  if (btnC) btnC.classList.toggle('tut-pulse', stepId === 'cleave');

  if (stepId === 'slash') {
    clearTutZombies();
    rt.S.tutSlow = 0.42;
    if (rt.spawnZombie) rt.spawnZombie({ x: p.x, z: p.z - 4.0, type: 'imp', hp: 18 });
    rt.showGuide('화면을 그어 일섬으로 베세요', 5);
  } else if (stepId === 'chain') {
    clearTutZombies();
    rt.S.tutSlow = 0.55;
    const pts = [
      { x: p.x, z: p.z - 3.4 },
      { x: p.x, z: p.z - 6.0 },
      { x: p.x + 2.9, z: p.z - 6.0 }
    ];
    T.chainPts = pts;
    if (rt.spawnZombie) {
      pts.forEach(function (pt) { rt.spawnZombie({ x: pt.x, z: pt.z, type: 'imp', hp: 16 }); });
    }
    rt.showGuide('한 획으로 꺾어 2기 이상 관통하세요', 6);
  } else if (stepId === 'parry') {
    clearTutZombies();
    T.tapSpawned = true;
    T.parryOk = false;
    T.parrySpawnAt = T.t;
    rt.S.tutSlow = 0.34;
    if (!reducedMotion()) addSlow(0.32, 1.4);
    if (rt.spawnZombie) rt.spawnZombie({ x: p.x, z: p.z - 2.6, type: 'imp', hp: 22 });
    rt.showGuide('다가올 때 제자리 탭으로 패링하세요', 5);
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  } else if (stepId === 'cleave') {
    clearTutZombies();
    rt.S.tutSlow = 0.65;
    rt.S.charge = (rt.CFG && rt.CFG.cleaveCharge) || 100;
    rt.S.cleaveCd = 0;
    if (rt.renderHud) rt.renderHud();
    if (rt.spawnZombie) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI * 0.5;
        rt.spawnZombie({ x: p.x + Math.cos(a) * 3.1, z: p.z + Math.sin(a) * 3.1, type: 'imp', hp: 24 });
      }
    }
    rt.showGuide('참 버튼을 눌러 포위를 일소하세요', 6);
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }
}

/* v635: 온보딩 분산 — 1장 일섬 / 2장 꺾기 연쇄 / 첫 보스 직전 패링·참 */
const TUT_SEQS = { slash: ['slash'], chain: ['chain'], bossprep: ['parry', 'cleave'] };

function startTutorial(force, kind) {
  if (!rt.S) return null;
  const seqKind = TUT_SEQS[kind] ? kind : 'slash';
  if (!force && seqKind === 'slash' && rt.S.stageNo !== 1) return null;
  const seq = TUT_SEQS[seqKind];
  rt.S.tutorial = {
    on: true, t: 0, step: seq[0], stepIdx: 0, stepT: 0, kind: seqKind, seq: seq.slice(),
    first: false, firstAt: -1, tapSpawned: false, tapDone: false,
    parryOk: false, parryRetries: 0, nextStep: null, nextAt: -1, chainPts: null
  };
  rt.S.tutSlow = (rt.CFG && rt.CFG.tut && rt.CFG.tut.slow0) || 0.42;
  const b = $('btnSkip');
  if (b) b.hidden = false;
  if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.45);
  setupTutorialStep(seq[0]);
  return rt.S.tutorial;
}

function nextTutStep(T, cur) {
  const seq = (T && T.seq) || ['slash'];
  const i = seq.indexOf(cur);
  return (i >= 0 && i < seq.length - 1) ? seq[i + 1] : 'complete';
}

function endTutorial(reason) {
  if (!rt.S || !rt.S.tutorial) return false;
  const didFirst = !!rt.S.tutorial.first;
  const lastStep = rt.S.tutorial.step || 'slash';
  const kind = rt.S.tutorial.kind || 'slash';
  if (reason === 'skip') clearTutZombies();
  rt.save.moments = rt.save.moments || {};
  if (kind === 'slash' && reason !== 'skip') rt.save.moments.tut_v635_split = 1;
  if (kind === 'chain') rt.save.moments.tut_chain = 1;
  if (kind === 'bossprep') { rt.save.moments.tut_bossprep = 1; rt.S.preBossLessonPending = false; }
  rt.S.tutorial = null;
  rt.S.tutSlow = 1;
  rt.hideGuide();
  const b = $('btnSkip');
  if (b) b.hidden = true;
  const btnC = $('btnCleave');
  if (btnC) btnC.classList.remove('tut-pulse');
  if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(1.0);
  if (reason === 'skip' || reason === 'complete' || didFirst || (rt.save.runs || 0) >= 3) {
    rt.save.tutorialDone = 1;
    rt.persist();
  }
  rt.telemetry.event('tutorial', { done: reason || 'end', step: lastStep, first: didFirst });
  return true;
}

/** 튜토리얼 시간은 최대 0.05s로 클램프해 저프레임 환경에서도 가이드가 증발하지 않게 보호한다. */
const GANPA_GUIDE = '붉은 공격은 닿기 직전 스와이프로 베어 넘겨라';

function stepGanpaLesson() {
  const S = rt.S;
  const b = S.boss;
  if (S.sandbox || S.bossTutDone || rt.save.bossTutDone || (S.stageNo || 1) !== 1) return;
  if (!b || !b.alive || b.hidden || b.state !== 'dungeonGimmick' || !b.dg || b.dg.done) return;
  if (answerOfBoss(b) !== 'evade') return;
  if (markSeen('btut_ganpa')) {
    if (!reducedMotion()) addSlow(0.32, 1.35);
    rt.showGuide(GANPA_GUIDE, 3.0);
  }
  if (!seen('btut_ganpa') || seen('btut_ganpa_slow')) return;
  const rem = signatureJustDodgeRem(b);
  if (rem == null || rem > ANSWER_RULES.justDodgeWin || rem < -ANSWER_RULES.lateGrace) return;
  markSeen('btut_ganpa_slow');
  if (!reducedMotion()) addSlow(0.28, 0.9);
}

function stepTutorial(real) {
  if (!rt.S) return;
  stepGanpaLesson();
  const stepDt = Math.min(0.05, Math.max(0, real || 0));
  if (rt.S.slowMulT > 0) {
    rt.S.slowMulT -= stepDt;
    if (rt.S.slowMulT <= 0) { rt.S.slowMulT = 0; rt.S.slowMul = 1; }
  }
  const T = rt.S.tutorial;
  if (!T || !T.on) { rt.S.tutSlow = 1; return; }
  T.t += stepDt;
  T.stepT = (T.stepT || 0) + stepDt;
  tickTutorial();
}

function livingTutZombies() {
  if (!rt.S || !rt.S.zombies) return 0;
  let n = 0;
  for (let i = 0; i < rt.S.zombies.length; i++) {
    const z = rt.S.zombies[i];
    if (z && z.alive && !z.isBoss) n++;
  }
  return n;
}

/** 단계 전환·무응답 힌트·구제 보충을 한 곳에서 처리한다. */
function tickTutorial() {
  const T = rt.S && rt.S.tutorial;
  if (!T || !T.on) return;
  if (rt.S.playing) rt.S.iframe = Math.max(rt.S.iframe || 0, 0.25);

  if (T.nextStep && T.nextAt >= 0 && T.t >= T.nextAt) {
    const ns = T.nextStep;
    T.nextStep = null; T.nextAt = -1;
    if (ns === 'complete') { endTutorial('complete'); return; }
    setupTutorialStep(ns);
    return;
  }

  /* 6초 무응답 시 보조 힌트 강조 */
  if (!T.idleHinted && T.stepT >= 6.0 && !T.nextStep) {
    T.idleHinted = true;
    const meta = TUT_STEPS[T.stepIdx] || TUT_STEPS[0];
    if (meta && meta.hint) rt.showGuide(meta.hint, 5);
  }

  /* 단계별 적이 모두 소진됐는데 미완료인 경우 안전 보충 */
  if (!T.nextStep && T.stepT > 1.2 && livingTutZombies() === 0) {
    if (T.step === 'slash' && !T.first) {
      setupTutorialStep('slash');
    } else if (T.step === 'chain') {
      setupTutorialStep('chain');
    } else if (T.step === 'parry') {
      if (T.parryOk) {
        T.nextStep = nextTutStep(T, 'parry'); T.nextAt = T.t + 0.45;
      } else {
        T.parryRetries = (T.parryRetries || 0) + 1;
        const p = rt.S.hero;
        if (rt.spawnZombie && p) rt.spawnZombie({ x: p.x, z: p.z - 2.6, type: 'imp', hp: 22 });
        if (T.parryRetries >= 2 && !reducedMotion()) addSlow(0.18, 1.5);
        rt.showGuide('제자리에서 짧게 탭해 받아치세요', 4);
      }
    }
  }

  /* 장시간 완전 방치 안전 상한(90초) */
  if (T.t >= 90) endTutorial('end');
}

function onTutEvent(kind, info) {
  const T = rt.S && rt.S.tutorial;
  if (!T || !T.on || T.nextStep) return false;
  if (kind === 'slash' && T.step === 'slash') {
    T.first = true; T.firstAt = T.t;
    rt.addHitstop(0.05);
    if (rt.audio && rt.audio.comboChime) rt.audio.comboChime(1);
    rt.telemetry.event('tutorial_step', { step: 'slash', t: +T.stepT.toFixed(2) });
    const nx = nextTutStep(T, 'slash');
    rt.showGuide(nx === 'complete' ? '일섬 성공! 전투 시작!' : '일섬 성공!', 1.2);
    T.nextStep = nx; T.nextAt = T.t + 0.70;
    return true;
  }
  if (kind === 'chain' && T.step === 'chain') {
    const kills = (info && info.kills) || 0;
    if (kills >= 2) {
      rt.addHitstop(0.06);
      if (rt.audio && rt.audio.comboChime) rt.audio.comboChime(2);
      rt.telemetry.event('tutorial_step', { step: 'chain', t: +T.stepT.toFixed(2) });
      rt.showGuide('꺾기 연쇄 성공!', 1.3);
      T.nextStep = nextTutStep(T, 'chain'); T.nextAt = T.t + 0.80;
      return true;
    }
    return false;
  }
  if (kind === 'parry' && T.step === 'parry' && !T.parryOk) {
    T.tapDone = true;
    T.parryOk = true;
    rt.S.parryRiposteT = 4.0;
    rt.S.tutSlow = 0.55;
    if (rt.audio && rt.audio.parry) rt.audio.parry();
    rt.telemetry.event('tutorial_step', { step: 'parry', t: +T.stepT.toFixed(2), retries: T.parryRetries || 0 });
    rt.showGuide('패링 성공! 금빛 호 안에 일섬 반격!', 3.5);
    return true;
  }
  if (kind === 'riposte' && T.step === 'parry' && T.parryOk) {
    rt.addHitstop(0.06);
    if (rt.audio && rt.audio.comboChime) rt.audio.comboChime(3);
    rt.telemetry.event('tutorial_step', { step: 'riposte', t: +T.stepT.toFixed(2) });
    rt.showGuide('반격 일섬!', 1.2);
    T.nextStep = nextTutStep(T, 'parry'); T.nextAt = T.t + 0.75;
    return true;
  }
  if (kind === 'cleave' && T.step === 'cleave') {
    rt.telemetry.event('tutorial_step', { step: 'cleave', t: +T.stepT.toFixed(2) });
    rt.showGuide('심안 개방 — 전투 시작!', 2.0);
    T.nextStep = 'complete'; T.nextAt = T.t + 0.85;
    return true;
  }
  return false;
}

function tutorialFirstSuccess() {
  return onTutEvent('slash');
}

/* 2단계: 첫 보스전 입문 가이드 (save.bossTutDone) */
function onBossTutEvent(kind) {
  if (!rt.S || rt.S.sandbox || rt.save.bossTutDone) return false;
  if (kind === 'charge') {
    if (!markSeen('btut_charge')) return false;
    if (!reducedMotion()) addSlow(0.32, 1.35);
    rt.showGuide(GANPA_GUIDE, 3.0);
    return true;
  }
  if (kind === 'groggy') {
    if ((rt.S.stageNo || 1) !== 1 || !markSeen('btut_groggy_marker')) return false;
    rt.showGuide('표식이 뜨면 탭으로 인살', 2.6);
    return true;
  }
  if (kind === 'finish') {
    if (!markSeen('btut_finish')) return false;
    rt.showGuide('마지막 일섬으로 보스를 베어내세요!', 2.4);
    return true;
  }
  if (kind === 'defeat') {
    rt.save.bossTutDone = 1;
    rt.persist();
    rt.telemetry.event('boss_tutorial_done', { stage: rt.S.stageNo || 1 });
    return true;
  }
  return false;
}

/* 3단계: 신규 보스 기믹 최초 조우 1회 적시 마이크로 가이드 */
function triggerGimmickHint(kind) {
  if (!rt.S || rt.S.sandbox || !kind) return false;
  const msg = GIMMICK_HINTS[kind];
  if (!msg) return false;
  if (!markSeen('gim_' + kind)) return false;
  if (!reducedMotion()) addSlow(0.38, 1.05);
  rt.showGuide(msg, 3.0);
  rt.telemetry.event('gimmick_hint', { kind: kind, stage: rt.S.stageNo || 1 });
  return true;
}

/* 안내를 그릴 대상: 튜토리얼의 가장 가까운 적 */
function guideSpirit() {
  const ms = rt.livingMarks();
  if (!ms.length) return null;
  return rt.nearestTo(ms, rt.S.hero);
}
function nearestTutZombie() {
  if (!rt.S || !rt.S.zombies || !rt.S.hero) return null;
  let best = null, bestD = 1e9;
  for (let i = 0; i < rt.S.zombies.length; i++) {
    const z = rt.S.zombies[i];
    if (!z || !z.alive || z.isBoss) continue;
    const d = Math.hypot(z.x - rt.S.hero.x, z.z - rt.S.hero.z);
    if (d < bestD) { bestD = d; best = z; }
  }
  return best;
}

function drawTutorial(ctx, r, hs) {
  if (!rt.S) return;
  /* v639: 보스 등장 컷신 중에는 상단 '• 일섬' 튜토리얼 배지·유도 획을 그리지 않는다 */
  const cine = typeof document !== 'undefined' ? document.getElementById('bossCinema') : null;
  if ((cine && !cine.hidden) || (rt.isBossIntroActive && rt.isBossIntroActive())) return;
  const T = rt.S.tutorial;
  const t = rt.S.elapsed || 0;
  /* 새 무늬 첫 혼령: 0.8초 반투명 유도 획 */
  if (rt.S.newShape && rt.S.newShape.guide > 0) {
    rt.S.newShape.guide -= rt.frameDt;
    const sp = guideSpirit();
    if (sp) {
      const p = rt.projectXZ(sp.x, sp.z, 0.9);
      const a = rt.clamp(rt.S.newShape.guide / (rt.CFG.firstShapeGuide || 0.8), 0, 1);
      drawGhostPath(ctx, ghostShapePath(rt.spiritShape(sp), p.x, p.y, Math.max(26, Math.min(r.width, r.height) * 0.075)), 'rgba(244,236,214,1)', a, 6);
    }
  }
  /* 기물 연습: 보스 등장 직후 3초, 가장 가까운 기물로 유도 획 */
  if (rt.S.totemGuide > 0) {
    rt.S.totemGuide -= rt.frameDt;
    const tt = rt.nearestTo(rt.bossMinions(), rt.S.hero);
    if (tt) {
      const p = rt.projectXZ(tt.x, tt.z, 0.9);
      const a = rt.clamp(rt.S.totemGuide / (rt.CFG.totemPractice || 3), 0, 1);
      drawGhostPath(ctx, ghostShapePath(tt.shape || 'tri', p.x, p.y, Math.max(24, Math.min(r.width, r.height) * 0.07)), 'rgba(201,166,255,1)', a, 6);
    }
  }
  /* 첫 칼 튕김: 빈틈 고리를 가리키는 화살표 */
  if (rt.S.bounceArrow > 0) {
    rt.S.bounceArrow -= rt.frameDt;
    const b = rt.S.boss;
    if (b && b.alive) {
      const p = rt.projectXZ(b.x, b.z, 0.05), k = rt.clamp(rt.S.bounceArrow / 3, 0, 1);
      const wpc = rt.worldPerCss(), rx = 2.6 * wpc, ry = rx * 0.55;
      ctx.save(); ctx.globalAlpha = 0.5 + 0.4 * k; ctx.strokeStyle = 'rgba(255,240,200,0.95)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      const ang = -Math.PI * 0.5 + Math.sin(t * 2) * 0.25;
      const ax = p.x + Math.cos(ang) * rx * 1.55, ay = p.y + Math.sin(ang) * ry * 4.0;
      ctx.beginPath(); ctx.moveTo(ax, ay);
      ctx.lineTo(ax + Math.cos(ang + Math.PI * 0.85) * 16, ay + Math.sin(ang + Math.PI * 0.85) * 16);
      ctx.lineTo(ax + Math.cos(ang - Math.PI * 0.85) * 16, ay + Math.sin(ang - Math.PI * 0.85) * 16);
      ctx.closePath(); ctx.fillStyle = 'rgba(255,240,200,0.95)'; ctx.fill(); ctx.restore();
    }
  }
  if (!T || !T.on) return;

  /* 상단 미니 4단계 진행 배지 (안전 영역 아래 중앙) */
  const meta = TUT_STEPS.find(function (s) { return s.id === T.step; }) || TUT_STEPS[0];
  const seqNow = T.seq || ['slash'];
  const seqPos = Math.max(0, seqNow.indexOf(T.step));
  ctx.save();
  const cx = r.width * 0.5, cy = 62;
  const pillW = 152, pillH = 26;
  if (TUT_PLAQUE_IMG && TUT_PLAQUE_IMG.complete && TUT_PLAQUE_IMG.naturalWidth > 0) {
    ctx.drawImage(TUT_PLAQUE_IMG, cx - pillW * 0.5 - 2, cy - pillH * 0.5 - 3, pillW + 4, pillH + 6);
  } else {
  ctx.fillStyle = 'rgba(10,11,18,0.82)';
  ctx.strokeStyle = 'rgba(216,184,106,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 13);
  else ctx.rect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH);
  ctx.fill(); ctx.stroke();
  }
  for (let i = 0; i < seqNow.length; i++) {
    const dx = cx - pillW * 0.5 + 16 + i * 11;
    ctx.fillStyle = i < seqPos ? '#c8a662' : (i === seqPos ? '#f4e8cc' : 'rgba(216,204,180,0.28)');
    ctx.beginPath();
    ctx.arc(dx, cy, i === seqPos ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f2ead8';
  ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText((seqNow.length > 1 ? ((seqPos + 1) + '/' + seqNow.length + ' ') : '') + meta.label, cx - pillW * 0.5 + (seqNow.length > 1 ? 44 : 30), cy + 0.5);
  ctx.restore();

  const boost = T.idleHinted ? 1.0 : 0.85;
  /* 1단계: 직선 일섬 유령 화살표 */
  if (T.step === 'slash' && !T.nextStep) {
    const z = nearestTutZombie();
    if (z) {
      const p = rt.projectXZ(z.x, z.z, 0.7);
      const dx = p.x - hs.x, dy = p.y - hs.y;
      const endP = { x: p.x + dx * 0.28, y: p.y + dy * 0.28 };
      drawGhostPath(ctx, [hs, p, endP], '#c8a662', boost, 6);
    }
  }
  /* 2단계: L자 꺾기 연쇄 유령 궤적 */
  if (T.step === 'chain' && !T.nextStep && T.chainPts && T.chainPts.length >= 3) {
    const sPts = [hs].concat(T.chainPts.map(function (pt) { return rt.projectXZ(pt.x, pt.z, 0.7); }));
    drawGhostPath(ctx, sPts, '#c8a662', boost, 6);
  }
  /* 3단계: 제자리 탭 패링 링 -> 성공 후 금빛 반격 화살표 */
  if (T.step === 'parry' && !T.nextStep) {
    if (!T.parryOk) {
      const R = (rt.CFG.parryR || 2.4) * rt.worldPerCss();
      ctx.save();
      ctx.strokeStyle = 'rgba(232,192,74,' + (0.48 + 0.35 * Math.sin(t * 6)).toFixed(3) + ')';
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hs.x, hs.y, R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([5, 7]); ctx.lineDashOffset = -((t * 40) % 12);
      ctx.strokeStyle = 'rgba(255,240,200,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hs.x, hs.y, R * 0.68, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.restore();
    } else {
      const z = nearestTutZombie();
      if (z) {
        const p = rt.projectXZ(z.x, z.z, 0.7);
        drawGhostPath(ctx, [hs, p], '#d8b468', 0.95, 6);
      }
    }
  }
  /* 4단계: 참 해방 청옥 파동 링 */
  if (T.step === 'cleave' && !T.nextStep) {
    const pulse = 1 + 0.14 * Math.sin(t * 6);
    ctx.save();
    ctx.strokeStyle = 'rgba(200,166,98,0.82)';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(hs.x, hs.y, 44 * pulse, 25 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
/* ---------- §7.2·§7.3 타이틀 난이도 UI ---------- */
function renderModes() {
  const box = $('titleModes');
  if (!box) return;
  const gosu = rt.gosuUnlocked();
  const cur = rt.MODES[rt.save.mode] ? rt.save.mode : 'jeongseok';
  box.querySelectorAll('[data-mode]').forEach(function (b) { b.remove(); });
  box.innerHTML = rt.MODE_ORDER.map(function (id) {
    const m = rt.MODES[id];
    const lock = id === 'gosu' && !gosu;
    const on = id === cur && !lock;
    return '<button type="button" class="mode-btn' + (on ? ' on' : '') + (lock ? ' lock' : '') + '" data-mode="' + id + '"' + (lock ? ' disabled aria-disabled="true"' : '') + '>'
      + '<b>' + m.name + '</b><span>' + (lock ? '16장 클리어' : m.tag) + '</span></button>';
  }).join('');
  box.querySelectorAll('[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      const id = b.getAttribute('data-mode');
      if (id === 'gosu' && !rt.gosuUnlocked()) { rt.toast('고수 모드는 16장을 깨면 열립니다'); return; }
      setMode(id);
      if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'hline');
    });
  });
  const note = $('titleModeNote');
  if (note) note.textContent = rt.MODE_NOTE[cur] || '';
}
function setMode(id) {
  if (!rt.MODES[id]) return rt.save.mode;
  if (id === 'gosu' && !rt.gosuUnlocked()) return rt.save.mode;
  rt.save.mode = id;
  rt.persist();
  renderModes();
  rt.refreshTitleHelp();
  return rt.save.mode;
}

/* ---------- game state ---------- */
  return { SWORD_GLOW_MAP, a11yCb, a11yShake, addSlow, bumpStreak, drawTutorial, endTutorial, haptic, markSeen, onBossTutEvent, onTutEvent, reducedMotion, renderModes, seen, setA11y, setLevelMode, setMode, startTutorial, stepTutorial, streakOf, syncA11yUi, syncHeroWeaponCosmetic, tickTutorial, triggerGimmickHint, tutorialFirstSuccess };
}
