/**
 * v2/js/modules/cutscenePlayer.js
 * 심안: 묵검 v284 — 상용급 2.5D 수묵 모션 코믹 컷씬 플레이어 (Tier 1) + 심리스 인게임 타이틀 배너 (Tier 2)
 * - Ken Burns 컷별 카메라 디렉션 + 공명 쉐이크/섬광
 * - 무드별 2.5D 전경 파티클 캔버스 (Zero-GC)
 * - 자동 진행(AUTO) 토글 + 하단 진행 바 + 건너뛰기
 * - 일반 스테이지 비차단 심리스 타이틀 배너
 */

import { getStoryCutscene, STORY_SEAL_CHOICES } from './storyData.js';
import { createPortraitRelight } from './portraitRelight.js?v=v681';

const PORTRAIT_BY_ACT = {
  1: 'assets/portraits/portrait_dokkaebi.webp?v=v681',
  2: 'assets/portraits/portrait_gumiho.webp?v=v681',
  3: 'assets/portraits/portrait_jeoseung.webp?v=v681',
  4: 'assets/portraits/portrait_imugi.webp?v=v681'
};
const PORTRAIT_HERO = 'assets/portraits/portrait_hero.webp?v=v681';

const CAM_DIRS = ['cam-zoom-in', 'cam-pan-right', 'cam-zoom-out', 'cam-pan-left'];

const MOOD_FX = {
  ash:   { col: '#f2b866', col2: '#d85828', vy: -26, vx: 10, rMin: 1.5, rMax: 3.4, shape: 'ember' },
  frost: { col: '#dff6ff', col2: '#88d4ff', vy: 28,  vx: -12, rMin: 1.8, rMax: 4.0, shape: 'snow' },
  blood: { col: '#ff5244', col2: '#8a1418', vy: -20, vx: 8,  rMin: 2.0, rMax: 4.2, shape: 'ember' },
  abyss: { col: '#7ef5d4', col2: '#9a68ff', vy: -18, vx: -8, rMin: 1.6, rMax: 3.6, shape: 'ember' },
  dawn:  { col: '#ffe89c', col2: '#fff7dc', vy: -14, vx: 6,  rMin: 1.6, rMax: 3.4, shape: 'snow' }
};

export function createCutscenePlayer(rt) {
  const $ = rt.$;
  let active = null;
  let typeTimer = 0;
  let autoTimer = 0;
  let autoMode = false;
  let seamlessTimer = 0;

  /* Zero-GC 2.5D 전경 수묵 파티클 풀 (32개 고정) */
  let fxRaf = 0;
  let fxLastTs = 0;
  const fxPool = [];
  let relighter = null;
  let lastSpeakerRole = '';
  for (let i = 0; i < 44; i++) {
    fxPool.push({ x: 0, y: 0, vx: 0, vy: 0, r: 2, a: 0.6, ph: i * 0.7, alt: (i & 1) === 1, fg: i >= 26, rot: 0, vrot: 0 });
  }
  function triggerInkWipe() {
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.qa && rt.qa.noDelay)) return;
    const wp = $('csInkWipe');
    if (!wp) return;
    wp.classList.remove('play');
    void wp.offsetWidth;
    wp.classList.add('play');
  }

  function clearTimers() {
    if (typeTimer) { clearInterval(typeTimer); typeTimer = 0; }
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = 0; }
  }

  function stopFxLoop() {
    if (fxRaf) { cancelAnimationFrame(fxRaf); fxRaf = 0; }
    const cv = $('csFxCanvas');
    if (cv) {
      const ctx = cv.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
    }
  }

  function startFxLoop(mood) {
    stopFxLoop();
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake()) || (rt.qa && rt.qa.noDelay)) return;
    const cv = $('csFxCanvas');
    if (!cv) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = Math.max(300, cv.clientWidth || window.innerWidth || 390);
    const h = Math.max(480, cv.clientHeight || window.innerHeight || 844);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const cfg = MOOD_FX[mood] || MOOD_FX.ash;
    for (let i = 0; i < fxPool.length; i++) {
      const p = fxPool[i];
      const depthMul = p.fg ? 1.55 : 0.68;
      p.x = Math.random() * w;
      p.y = Math.random() * h;
      p.r = (cfg.rMin + Math.random() * (cfg.rMax - cfg.rMin)) * depthMul;
      p.vx = cfg.vx * (0.45 + Math.random() * 0.95) * depthMul;
      p.vy = cfg.vy * (0.50 + Math.random() * 0.95) * depthMul;
      p.a = p.fg ? (0.42 + Math.random() * 0.45) : (0.18 + Math.random() * 0.30);
      p.ph = Math.random() * Math.PI * 2;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 2.2;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxLastTs = performance.now();
    function tick(ts) {
      if (!active) { fxRaf = 0; return; }
      const dt = Math.min(0.05, Math.max(0.004, (ts - fxLastTs) * 0.001));
      fxLastTs = ts;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < fxPool.length; i++) {
        const p = fxPool[i];
        p.ph += dt * 1.8;
        p.x += (p.vx + Math.sin(p.ph) * 10) * dt;
        p.y += p.vy * dt;
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
        else if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
        if (p.x < -10) p.x = w + 10;
        else if (p.x > w + 10) p.x = -10;
        p.rot += p.vrot * dt;
        const flick = 0.62 + 0.38 * Math.sin(p.ph * 2.4);
        ctx.globalAlpha = p.a * flick;
        ctx.fillStyle = p.alt ? cfg.col2 : cfg.col;
        ctx.beginPath();
        if (cfg.shape === 'ember') {
          const er = p.fg ? Math.min(2.6, p.r * 0.55) : Math.min(1.6, p.r * 0.48);
          ctx.ellipse(p.x, p.y, er * 0.55, er * 2.4, Math.atan2(p.vx, -p.vy) * 0.5 + Math.sin(p.ph) * 0.25, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const sr = p.fg ? Math.min(2.8, p.r * 0.62) : Math.min(1.8, p.r * 0.52);
          ctx.arc(p.x, p.y, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      fxRaf = requestAnimationFrame(tick);
    }
    fxRaf = requestAnimationFrame(tick);
  }

  function playSfx(kind) {
    if (!rt.audio || (rt.save && rt.save.muted) || (rt.qa && rt.qa.noDelay)) return;
    try {
      if (kind === 'gong' && rt.audio.gong) rt.audio.gong();
      else if (rt.audio.bell) rt.audio.bell(0, 'hline');
    } catch (_) { /* non-fatal fallback */ }
  }

  function syncAutoBtn() {
    const b = $('btnCsAuto');
    if (!b) return;
    b.classList.toggle('on', autoMode);
    b.setAttribute('aria-pressed', autoMode ? 'true' : 'false');
    b.textContent = autoMode ? '자동 ON' : '자동';
  }

  function scheduleAutoAdvance() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = 0; }
    if (!active || !autoMode || active.typing) return;
    const len = (active.fullText || '').length;
    const waitMs = Math.max(1800, Math.min(3600, 1100 + len * 42));
    autoTimer = setTimeout(function () {
      autoTimer = 0;
      if (active && autoMode && !active.typing) advanceCutscene();
    }, waitMs);
  }

  function closeCutscene(skipped) {
    clearTimers();
    stopFxLoop();
    if (relighter) relighter.stop();
    lastSpeakerRole = '';
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(1.0);
    const cur = active;
    active = null;
    const cr = $('csChoiceRow'); if (cr) cr.hidden = true;
    const ov = $('ov-cutscene');
    if (ov) {
      ov.classList.remove('show', 'mood-ash', 'mood-frost', 'mood-blood', 'mood-abyss', 'mood-dawn', 'cs-shake', 'cs-flash');
      ov.hidden = true;
    }
    if (cur && cur.pauseGame && rt.S && rt.S.paused === 'cutscene') {
      if (rt.beginCamHandoff) rt.beginCamHandoff(0.38);
      rt.S.paused = null;
    }
    if (cur && cur.id && rt.save && !cur.skipMark) {
      rt.save.seenStory = rt.save.seenStory || {};
      rt.save.seenStory[cur.id] = 1;
      if (rt.persist) rt.persist();
    }
    if (rt.telemetry && cur) {
      rt.telemetry.event('cutscene', { id: cur.id, skipped: !!skipped });
    }
    if (cur && typeof cur.onDone === 'function') {
      const cb = cur.onDone;
      cb(!!skipped);
    }
  }

  function triggerBeatMotion(ov, artCard, idx, sfx) {
    if (artCard) {
      for (let i = 0; i < CAM_DIRS.length; i++) artCard.classList.remove(CAM_DIRS[i]);
      void artCard.offsetWidth;
      artCard.classList.add(CAM_DIRS[idx % CAM_DIRS.length]);
    }
    if (ov && sfx === 'gong' && !(rt.reducedMotion && rt.reducedMotion()) && !(rt.a11yShake && rt.a11yShake())) {
      ov.classList.remove('cs-shake', 'cs-flash');
      void ov.offsetWidth;
      ov.classList.add('cs-shake', 'cs-flash');
    }
  }

  function renderBeat() {
    if (!active) return;
    clearTimers();
    const { scene, idx } = active;
    const beat = scene.beats[idx];
    if (!beat) { closeCutscene(false); return; }

    const ov = $('ov-cutscene');
    const spEl = $('csSpeaker');
    const txtEl = $('csText');
    const progEl = $('csProg');
    const progFill = $('csProgressFill');
    const nextEl = $('csNextHint');
    const boxEl = $('csDialogBox');
    const artCard = $('csArtCard');

    triggerBeatMotion(ov, artCard, idx, beat.sfx);

    if (boxEl) {
      boxEl.classList.remove('role-hero', 'role-boss', 'role-narration');
      boxEl.classList.add('role-' + (beat.role || 'narration'));
    }
    const pwEl = $('csPortraitWrap'), pImg = $('csPortrait');
    if (pwEl && pImg) {
      if (beat.role === 'hero' || beat.role === 'boss') {
        const src = beat.role === 'hero' ? PORTRAIT_HERO : (PORTRAIT_BY_ACT[scene.act || 1] || PORTRAIT_BY_ACT[1]);
        if (pImg.getAttribute('src') !== src) pImg.setAttribute('src', src);
        pImg.alt = beat.speaker || '';
        pwEl.hidden = false;
        pwEl.classList.remove('side-left', 'side-right', 'show');
        void pwEl.offsetWidth;
        pwEl.classList.add(beat.role === 'hero' ? 'side-left' : 'side-right', 'show');
        const noMotion = (rt.reducedMotion && rt.reducedMotion()) || (rt.qa && rt.qa.noDelay);
        if (!noMotion) {
          if (!relighter) relighter = createPortraitRelight($('csPortraitRelight'), ov);
          if (relighter) {
            relighter.setPortrait(src, scene.mood || 'ash');
            if (beat.sfx === 'gong' || lastSpeakerRole !== beat.role) {
              relighter.impulse(beat.role === 'hero' ? 1 : -1);
            }
          }
        }
        if (lastSpeakerRole && lastSpeakerRole !== beat.role) triggerInkWipe();
        lastSpeakerRole = beat.role;
      } else {
        pwEl.classList.remove('show', 'side-left', 'side-right');
        pwEl.hidden = true;
        if (relighter) relighter.stop();
        if (idx === 0) triggerInkWipe();
        lastSpeakerRole = 'narration';
      }
    }
    if (spEl) {
      spEl.textContent = beat.speaker || '';
      spEl.hidden = !beat.speaker || beat.role === 'narration';
    }
    const prevBtn = $('btnCsPrev');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (progEl) {
      progEl.textContent = (idx + 1) + ' / ' + scene.beats.length;
    }
    if (progFill) {
      progFill.style.width = Math.round(((idx + 1) / Math.max(1, scene.beats.length)) * 100) + '%';
    }
    const choiceRow = $('csChoiceRow');
    const isSealChoiceBeat = /^act_clear_\d+$/.test(scene.id || '') && (idx + 1 >= scene.beats.length) && !active.choicePicked;
    if (choiceRow) {
      choiceRow.hidden = !isSealChoiceBeat;
      if (isSealChoiceBeat && STORY_SEAL_CHOICES.length >= 2) {
        const bA = $('btnCsChoiceA'), bB = $('btnCsChoiceB');
        if (bA) bA.textContent = STORY_SEAL_CHOICES[0].label + ' · ' + STORY_SEAL_CHOICES[0].desc;
        if (bB) bB.textContent = STORY_SEAL_CHOICES[1].label + ' · ' + STORY_SEAL_CHOICES[1].desc;
      }
    }
    if (nextEl) {
      nextEl.textContent = isSealChoiceBeat ? '봉인 방식을 선택하세요' : ((idx + 1 >= scene.beats.length) ? '탭하여 계속' : (autoMode ? '자동 진행 중 · 탭하여 즉시 다음' : '탭하여 다음'));
    }

    playSfx(beat.sfx);

    const fullText = String(beat.text || '');
    const instant = !!(rt.qa && rt.qa.noDelay) || !!(rt.reducedMotion && rt.reducedMotion());
    if (!txtEl) return;

    active.fullText = fullText;
    if (instant) {
      txtEl.textContent = fullText;
      active.typing = false;
      if (nextEl) nextEl.classList.add('typing-done');
      scheduleAutoAdvance();
      return;
    }

    active.typing = true;
    if (nextEl) nextEl.classList.remove('typing-done');
    txtEl.textContent = '';
    let pos = 0;
    typeTimer = setInterval(function () {
      if (!active) { clearTimers(); return; }
      pos += 2;
      if (pos >= fullText.length) {
        txtEl.textContent = fullText;
        active.typing = false;
        clearInterval(typeTimer);
        typeTimer = 0;
        if (nextEl) nextEl.classList.add('typing-done');
        scheduleAutoAdvance();
      } else {
        txtEl.textContent = fullText.slice(0, pos);
      }
    }, 22);
  }

  function advanceCutscene() {
    if (!active) return false;
    if (active.typing) {
      clearTimers();
      const txtEl = $('csText');
      if (txtEl) txtEl.textContent = active.fullText || '';
      active.typing = false;
      const nh = $('csNextHint');
      if (nh) nh.classList.add('typing-done');
      scheduleAutoAdvance();
      return true;
    }
    if (/^act_clear_\d+$/.test((active.scene && active.scene.id) || '') && (active.idx + 1 >= active.scene.beats.length) && !active.choicePicked) {
      return false;
    }
    active.idx += 1;
    if (active.idx >= active.scene.beats.length) {
      closeCutscene(false);
    } else {
      renderBeat();
    }
    return true;
  }

  function prevCutscene() {
    if (!active || active.idx <= 0) return false;
    active.idx -= 1;
    renderBeat();
    return true;
  }

  function skipCutscene() {
    if (!active) return false;
    closeCutscene(true);
    return true;
  }

  function hasSeenCutscene(id) {
    return !!(rt.save && rt.save.seenStory && rt.save.seenStory[id]);
  }

  /* Tier 2: 일반 스테이지 비차단 심리스 인게임 타이틀 배너 (전투 템포 무중단) */
  function showSeamlessBanner(scene, opts) {
    const el = $('stageSeamless');
    if (!el) return false;
    if (seamlessTimer) { clearTimeout(seamlessTimer); seamlessTimer = 0; }
    const kEl = $('ssKicker'), tEl = $('ssTitle'), lEl = $('ssLine');
    if (kEl) kEl.textContent = scene.kicker || '';
    if (tEl) tEl.textContent = scene.title || '';
    let line = '';
    if (scene.beats && scene.beats.length) {
      for (let i = 0; i < scene.beats.length; i++) {
        if (scene.beats[i].role === 'hero' && scene.beats[i].text) { line = scene.beats[i].text; break; }
      }
      if (!line) line = scene.beats[0].text || '';
    }
    if (lEl) { lEl.textContent = line; lEl.hidden = !line; }
    el.classList.remove('show', 'out');
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('show');

    if (scene.id && rt.save && !opts.skipMark) {
      rt.save.seenStory = rt.save.seenStory || {};
      rt.save.seenStory[scene.id] = 1;
      if (rt.persist) rt.persist();
    }
    if (rt.telemetry) rt.telemetry.event('cutscene_seamless', { id: scene.id });

    const dur = (rt.qa && rt.qa.noDelay) ? 200 : 2850;
    seamlessTimer = setTimeout(function () {
      el.classList.add('out');
      seamlessTimer = setTimeout(function () {
        el.classList.remove('show', 'out');
        el.hidden = true;
        seamlessTimer = 0;
      }, 420);
    }, dur);
    return true;
  }

  let _choiceWired = false;
  function wireSealChoices() {
    if (_choiceWired) return;
    _choiceWired = true;
    [['btnCsChoiceA', 0], ['btnCsChoiceB', 1]].forEach(function (pair) {
      const btn = $(pair[0]);
      if (!btn) return;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!active) return;
        const ch = STORY_SEAL_CHOICES[pair[1]];
        if (!ch) return;
        active.choicePicked = ch.id;
        if (rt.save) { rt.save.storyBlessing = ch.id; if (rt.persist) rt.persist(); }
        playSfx('ui');
        if (rt.toast) rt.toast(ch.toast);
        closeCutscene(false);
      });
    });
  }
  function playStoryCutscene(id, opts) {
    wireSealChoices();
    opts = opts || {};
    let scene = getStoryCutscene(id);
    /* v635: 서장은 핵심 2페이지만 보여 첫 전투 진입을 앞당긴다(도감 이야기 원문은 유지). */
    if (scene && scene.id === 'stage_intro_1' && scene.beats && scene.beats.length > 2) {
      scene = Object.assign({}, scene, { beats: scene.beats.slice(0, 2) });
    }
    const onDone = typeof opts.onDone === 'function' ? opts.onDone : null;
    if (!scene || !scene.beats || !scene.beats.length) {
      if (onDone) onDone(false);
      return false;
    }
    const force = !!opts.force || !!(rt.qa && rt.qa.storyAll);
    if (!force && ((rt.qa && rt.qa.noDelay) || hasSeenCutscene(id))) {
      if (onDone) onDone(false);
      return false;
    }

    /* Tier 2 라우팅: 일반 스테이지 진입 시 3D 전장 위 심리스 타이틀 배너로 즉시 전투 연결 */
    if (!force && opts.seamless) {
      if (onDone) onDone(false);
      showSeamlessBanner(scene, opts);
      return true;
    }

    const ov = $('ov-cutscene');
    if (!ov) {
      if (onDone) onDone(false);
      return false;
    }

    const pauseGame = !!(opts.pauseGame && rt.S && rt.S.playing && !rt.S.paused);
    if (pauseGame) {
      rt.S.paused = 'cutscene';
      if (rt.setDrawingActive) rt.setDrawingActive(false);
    }

    const bgEl = $('csBg');
    const artImg = $('csArtImg');
    const artCard = $('csArtCard');
    if (scene.bgArt) {
      const artId = Math.max(1, Math.min(12, scene.bgArt | 0));
      const artUrl = new URL('../../assets/ink-edition/stage-' + artId + '.webp?v=v681', import.meta.url).href;
      if (bgEl) bgEl.style.backgroundImage = 'url("' + artUrl + '")';
      if (artImg) { artImg.src = artUrl; }
      if (artCard) artCard.hidden = false;
    } else if (artCard) {
      artCard.hidden = true;
    }
    const kickEl = $('csKicker');
    const titleEl = $('csTitle');
    if (kickEl) kickEl.textContent = scene.kicker || '';
    if (titleEl) titleEl.textContent = scene.title || '';

    ov.classList.remove('mood-ash', 'mood-frost', 'mood-blood', 'mood-abyss', 'mood-dawn', 'cs-shake', 'cs-flash');
    ov.classList.add('mood-' + (scene.mood || 'ash'));
    ov.hidden = false;
    ov.classList.add('show');
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.35);
    syncAutoBtn();

    active = {
      id: scene.id,
      scene: scene,
      idx: 0,
      typing: false,
      fullText: '',
      pauseGame: pauseGame,
      skipMark: !!opts.skipMark,
      onDone: onDone
    };
    startFxLoop(scene.mood || 'ash');
    renderBeat();
    return true;
  }

  function bindCutsceneUi() {
    const ov = $('ov-cutscene');
    const prevBtn = $('btnCsPrev');
    const skipBtn = $('btnCsSkip');
    const autoBtn = $('btnCsAuto');
    let lastTapAt = 0;
    function safeAdvance(e) {
      if (!active) return;
      if (e && e.target && (
        e.target.id === 'btnCsPrev' || (e.target.closest && e.target.closest('#btnCsPrev')) ||
        e.target.id === 'btnCsSkip' || (e.target.closest && e.target.closest('#btnCsSkip')) ||
        e.target.id === 'btnCsAuto' || (e.target.closest && e.target.closest('#btnCsAuto'))
      )) return;
      const now = Date.now();
      if (now - lastTapAt < 180) return;
      lastTapAt = now;
      advanceCutscene();
    }
    if (prevBtn && !prevBtn._boundCs) {
      prevBtn._boundCs = true;
      prevBtn.addEventListener('click', function (e) {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        prevCutscene();
      });
    }
    if (autoBtn && !autoBtn._boundCs) {
      autoBtn._boundCs = true;
      autoBtn.addEventListener('click', function (e) {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        autoMode = !autoMode;
        syncAutoBtn();
        const nextEl = $('csNextHint');
        if (nextEl && active) {
          nextEl.textContent = (active.idx + 1 >= active.scene.beats.length) ? '탭하여 계속' : (autoMode ? '자동 진행 중 · 탭하여 즉시 다음' : '탭하여 다음');
        }
        if (autoMode && active && !active.typing) scheduleAutoAdvance();
        else if (!autoMode && autoTimer) { clearTimeout(autoTimer); autoTimer = 0; }
      });
    }
    if (skipBtn && !skipBtn._boundCs) {
      skipBtn._boundCs = true;
      skipBtn.addEventListener('pointerup', function (e) {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        skipCutscene();
      });
      skipBtn.addEventListener('click', function (e) {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        skipCutscene();
      });
    }
    if (ov && !ov._boundCs) {
      ov._boundCs = true;
      ov.addEventListener('pointerup', safeAdvance);
      ov.addEventListener('click', safeAdvance);
    }
    document.addEventListener('keydown', function (e) {
      if (!active) return;
      if (e.key === 'Escape') { skipCutscene(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prevCutscene(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); advanceCutscene(); return; }
      if (e.key === ' ' || e.key === 'Enter') {
        const ae = document.activeElement;
        if (ae && ae.tagName === 'BUTTON' && ae.closest && ae.closest('#ov-cutscene')) return;
        e.preventDefault();
        advanceCutscene();
      }
    });
  }

  return {
    playStoryCutscene,
    advanceCutscene,
    skipCutscene,
    bindCutsceneUi,
    hasSeenCutscene,
    isCutsceneActive: function () { return !!active; }
  };
}
