/**
 * v2/js/modules/cutscenePlayer.js
 * 심안: 묵검 — 수묵 시네마틱 컷씬 플레이어 (레터박스 · 타자기 · 탭 진행 · 건너뛰기 · 도감 다시보기)
 */

import { getStoryCutscene } from './storyData.js';

const PORTRAIT_BY_ACT = {
  1: 'assets/portraits/portrait_dokkaebi.webp?v=v253',
  2: 'assets/portraits/portrait_gumiho.webp?v=v253',
  3: 'assets/portraits/portrait_jeoseung.webp?v=v253',
  4: 'assets/portraits/portrait_imugi.webp?v=v253'
};
const PORTRAIT_HERO = 'assets/portraits/portrait_hero.webp?v=v253';

export function createCutscenePlayer(rt) {
  const $ = rt.$;
  let active = null;
  let typeTimer = 0;

  function clearTypeTimer() {
    if (typeTimer) {
      clearInterval(typeTimer);
      typeTimer = 0;
    }
  }

  function playSfx(kind) {
    if (!rt.audio || (rt.save && rt.save.muted) || (rt.qa && rt.qa.noDelay)) return;
    try {
      if (kind === 'gong' && rt.audio.gong) rt.audio.gong();
      else if (rt.audio.bell) rt.audio.bell(0, 'hline');
    } catch (_) {}
  }

  function closeCutscene(skipped) {
    clearTypeTimer();
    const cur = active;
    active = null;
    const ov = $('ov-cutscene');
    if (ov) {
      ov.classList.remove('show', 'mood-ash', 'mood-frost', 'mood-blood', 'mood-abyss', 'mood-dawn');
      ov.hidden = true;
    }
    if (cur && cur.pauseGame && rt.S && rt.S.paused === 'cutscene') {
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

  function renderBeat() {
    if (!active) return;
    clearTypeTimer();
    const { scene, idx } = active;
    const beat = scene.beats[idx];
    if (!beat) { closeCutscene(false); return; }

    const spEl = $('csSpeaker');
    const txtEl = $('csText');
    const progEl = $('csProg');
    const nextEl = $('csNextHint');
    const boxEl = $('csDialogBox');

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
        pwEl.classList.add(beat.role === 'hero' ? 'side-left' : 'side-right', 'show');
      } else {
        pwEl.classList.remove('show', 'side-left', 'side-right');
        pwEl.hidden = true;
      }
    }
    if (spEl) {
      spEl.textContent = beat.speaker || '';
      spEl.hidden = !beat.speaker || beat.role === 'narration';
    }
    if (progEl) {
      progEl.textContent = (idx + 1) + ' / ' + scene.beats.length;
    }
    if (nextEl) {
      nextEl.textContent = (idx + 1 >= scene.beats.length) ? '탭하여 계속' : '탭하여 다음';
    }

    playSfx(beat.sfx);

    const fullText = String(beat.text || '');
    const instant = !!(rt.qa && rt.qa.noDelay) || !!(rt.reducedMotion && rt.reducedMotion());
    if (!txtEl) return;

    if (instant) {
      txtEl.textContent = fullText;
      active.typing = false;
      return;
    }

    active.typing = true;
    active.fullText = fullText;
    txtEl.textContent = '';
    let pos = 0;
    typeTimer = setInterval(function () {
      if (!active) { clearTypeTimer(); return; }
      pos += 2;
      if (pos >= fullText.length) {
        txtEl.textContent = fullText;
        active.typing = false;
        clearTypeTimer();
      } else {
        txtEl.textContent = fullText.slice(0, pos);
      }
    }, 24);
  }

  function advanceCutscene() {
    if (!active) return false;
    if (active.typing) {
      clearTypeTimer();
      const txtEl = $('csText');
      if (txtEl) txtEl.textContent = active.fullText || '';
      active.typing = false;
      return true;
    }
    active.idx += 1;
    if (active.idx >= active.scene.beats.length) {
      closeCutscene(false);
    } else {
      renderBeat();
    }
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

  function playStoryCutscene(id, opts) {
    opts = opts || {};
    const scene = getStoryCutscene(id);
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
      const artUrl = new URL('../../assets/ink-edition/stage-' + artId + '.webp?v=v253', import.meta.url).href;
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

    ov.classList.remove('mood-ash', 'mood-frost', 'mood-blood', 'mood-abyss', 'mood-dawn');
    ov.classList.add('mood-' + (scene.mood || 'ash'));
    ov.hidden = false;
    ov.classList.add('show');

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
    renderBeat();
    return true;
  }

  function bindCutsceneUi() {
    const ov = $('ov-cutscene');
    const skipBtn = $('btnCsSkip');
    let lastTapAt = 0;
    function safeAdvance(e) {
      if (!active) return;
      if (e && e.target && (e.target.id === 'btnCsSkip' || (e.target.closest && e.target.closest('#btnCsSkip')))) return;
      const now = Date.now();
      if (now - lastTapAt < 180) return;
      lastTapAt = now;
      advanceCutscene();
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
      if (e.key === 'Escape') { skipCutscene(); }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); advanceCutscene(); }
    });
  }

  return {
    playStoryCutscene,
    advanceCutscene,
    skipCutscene,
    hasSeenCutscene,
    bindCutsceneUi,
    isCutsceneActive: function () { return !!active; }
  };
}
