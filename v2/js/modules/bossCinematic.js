/* v2/js/modules/bossCinematic.js
 * 심안: 묵검 — Tier 3 실시간 3D 카메라 보스 등장 시네마틱 + 수묵 스플래시 타이틀 + VFX.LAB 시그니처 연출
 * Zero CJK Hanja, Zero-GC, 언제든 탭/ESC/스페이스로 즉시 스킵 가능
 */

import { getStoryCutscene } from './storyData.js';
import { MIDBOSS_INTRO_QUOTES } from './stages.js';
import { clamp01 } from './mathUtil.js?v=v712';

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

export function resolveBossIntroQuote(st, act, bossQuotes, getStoryFn) {
  const storyLookup = getStoryFn || getStoryCutscene;
  const stageId = (st && st.id) | 0;
  const baseStage = stageId > 0 ? (((stageId - 1) % 16) + 1) : 0;
  const isFinale = baseStage > 0 && (baseStage % 4 === 0) && !(st && st.bossGlbKey && MIDBOSS_INTRO_QUOTES[st.bossGlbKey]);
  if (isFinale) {
    const sc = storyLookup ? storyLookup('boss_enter_' + baseStage) : null;
    if (sc && sc.beats && sc.beats.length) {
      for (let i = 0; i < sc.beats.length; i++) {
        if (sc.beats[i].role === 'boss' && sc.beats[i].text) return '「' + sc.beats[i].text.replace(/^[「『]|[」』]$/g, '') + '」';
      }
      if (sc.beats[0].text) return sc.beats[0].text;
    }
    const bq = bossQuotes && bossQuotes[act];
    if (bq && bq.enter) return bq.enter;
  }
  if (st && st.bossIntroQuote) return st.bossIntroQuote;
  if (st && st.bossGlbKey && MIDBOSS_INTRO_QUOTES[st.bossGlbKey]) return MIDBOSS_INTRO_QUOTES[st.bossGlbKey];
  if (st && st.bossLine) return '「' + st.bossLine.replace(/^[「『]|[」』]$/g, '') + '」';
  return '';
}

export function createBossCinematic(rt) {
  const $ = rt.$;
  let state = null;
  let bound = false;

  function isResultBlocking() {
    if (!rt.S || !rt.S.playing || rt.S.won || rt.S.lost) return true;
    const resEl = $('ov-result');
    return !!(resEl && resEl.classList.contains('show'));
  }

  function pickBossQuote(st, act) {
    return resolveBossIntroQuote(st, act, rt.BOSS_QUOTES, getStoryCutscene);
  }

  function triggerActVfx(boss, act) {
    const v3 = rt.three && rt.three.vfx3d;
    const bx = boss.x, bz = boss.z;
    const col = act === 1 ? 0xff6230 : (act === 2 ? 0x4ae6c4 : (act === 3 ? 0xe03254 : 0x62d4ff));
    if (v3) {
      v3.spawnSwirl(bx, bz, { colorHex: col, radius: 3.4, dur: 1.25 });
      v3.spawnShockRing(bx, bz, { colorHex: col, r0: 0.6, r1: 6.8, dur: 0.68 });
      v3.spawnImpactBurst(bx, bz, { colorHex: col, radius: 3.6, debris: 14, smoke: 8, crater: true, markDur: 12.0 });
      if (act === 3 || act === 4) {
        v3.spawnLightning({ x: bx, y: 11, z: bz }, { x: bx, y: 0.1, z: bz }, { colorHex: act === 4 ? 0x86e0ff : 0xff5278, width: 0.16 });
      }
    }
    if (rt.three && rt.three.lights) {
      rt.three.lights.burst(bx, 2.4, bz, { color: col, intensity: 10.5, duration: 0.95 });
    }
    if (rt.three && rt.three.bloom && rt.three.bloom.pulseChromatic) {
      rt.three.bloom.pulseChromatic(0.8);
    }
  }

  function hideOverlay() {
    const el = $('bossCinema');
    if (!el) return;
    el.classList.remove('show', 'phase-splash', 'phase-out', 'mode-phase', 'act-1', 'act-2', 'act-3', 'act-4');
    el.hidden = true;
    if ($('app')) $('app').classList.remove('boss-cinema-on');
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(1.0);
  }

  /* v635: 보스 등장 연출 동안 보스 뒤쪽 차가운 역광 + 외곽 림으로 어두운 배경에서 실루엣을 살린다. */
  let introRimLight = null;
  function setBossIntroRim(boss, on) {
    const THREE = rt.THREE;
    const scene = rt.three && rt.three.scene;
    if (!THREE || !scene) return;
    if (on && boss) {
      if (!introRimLight) {
        introRimLight = scene.userData.bossIntroRimLight || scene.getObjectByName('bossIntroRimLight') || null;
      }
      /* v652: 광원을 씬에 넣었다 빼면 NUM_POINT_LIGHTS 가 바뀌어 모든 조명 재질이 다시 링크된다.
         world3d 가 초기화 때 강도 0으로 상시 넣어 둔 역광을 쓰고, 없을 때만 한 번 붙인 뒤 계속 둔다. */
      /* 카메라 반대편(보스 뒤)에 역광을 둔다. 영웅과 보스가 겹치면 방향이 0이 되므로 카메라를 기준으로 잡는다. */
      const cam = rt.three && rt.three.camera;
      let dx = cam ? boss.x - cam.position.x : 0;
      let dz = cam ? boss.z - cam.position.z : 1;
      let len = Math.hypot(dx, dz);
      if (len < 0.2) { dx = 0; dz = 1; len = 1; }
      dx /= len; dz /= len;
      const gy = rt.groundYAt ? rt.groundYAt(boss.x, boss.z) : 0;
      if (introRimLight) introRimLight.position.set(boss.x + dx * 2.6, gy + 3.4, boss.z + dz * 2.6);
      if (introRimLight) introRimLight.intensity = 48;
    } else if (introRimLight) {
      introRimLight.intensity = 0;
    }
    if (boss && boss.obj && boss.obj.traverse) {
      boss.obj.traverse(function (o) {
        const m = o && o.material;
        const u = m && m.userData && m.userData.uBossRimIntensity;
        if (!u) return;
        if (on) {
          if (m.userData._introRimPrev == null) m.userData._introRimPrev = u.value;
          u.value = Math.max(u.value || 0, 1.35);
          if (m.userData._introFillPrev == null && typeof m.emissiveIntensity === 'number') {
            m.userData._introFillPrev = m.emissiveIntensity;
            m.emissiveIntensity = Math.max(m.emissiveIntensity, 4.2);
          }
        } else {
          if (m.userData._introRimPrev != null) {
            u.value = m.userData._introRimPrev;
            m.userData._introRimPrev = null;
          }
          if (m.userData._introFillPrev != null) {
            m.emissiveIntensity = m.userData._introFillPrev;
            m.userData._introFillPrev = null;
          }
        }
      });
    }
  }

  function finishBossIntro(skipped) {
    if (!state) return;
    const cur = state;
    setBossIntroRim(cur.boss, false);
    state = null;
    hideOverlay();
    if (rt.beginCamHandoff) rt.beginCamHandoff(skipped ? 0.45 : 0.28);
    if (rt.S && rt.S.paused === 'bossIntro') {
      rt.S.paused = null;
    }
    if (cur.storyId && rt.save) {
      rt.save.seenStory = rt.save.seenStory || {};
      rt.save.seenStory[cur.storyId] = 1;
      if (rt.persist) rt.persist();
    }
    if (rt.telemetry) {
      rt.telemetry.event('boss_intro_3d', { stage: cur.stageId, act: cur.act, skipped: !!skipped });
    }
  }

  function bindEvents() {
    if (bound) return;
    bound = true;
    const el = $('bossCinema');
    if (el) {
      const onSkip = function (e) {
        if (!state || state.t < 0.25) return;
        if (e) { e.stopPropagation(); e.preventDefault(); }
        finishBossIntro(true);
      };
      el.addEventListener('pointerup', onSkip);
      el.addEventListener('click', onSkip);
    }
    document.addEventListener('keydown', function (e) {
      if (!state || state.t < 0.25) return;
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finishBossIntro(true);
      }
    });
  }

  function startBossIntro(boss, st, opts) {
    opts = opts || {};
    if (!boss || !rt.S || !rt.three || !rt.three.camera || isResultBlocking()) return false;
    if (rt.clearInk) rt.clearInk(); /* v639: 보스 등장 컷신 진입 시 일섬 직선 잔광 제거 */
    /* v655 Atom 1: 보스 입장 3D 클로즈업 비활성화 — 항상 false (국면 전환 startPhaseCut 은 v660 Atom 6 에서 비차단 배너로 전환) */
    return false;
  }

  function stepBossIntro(dt) {
    if (!state) return false;
    if (!state.boss || !state.boss.alive || isResultBlocking()) {
      finishBossIntro(true);
      return false;
    }
    const rawDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    state.t += rawDt;

    const b = state.boss;
    const el = $('bossCinema');
    const roarAt = state.roarAt != null ? state.roarAt : (state.isFinale ? 0.72 : 0.55);
    const outAt = state.outAt != null ? state.outAt : (state.dur - 0.58);

    /* 3D 보스 모델 애니메이션이 정지 중에도 생생하게 살아 움직이도록 갱신 */
    if (b.obj && rt.art && rt.art.tickChar) {
      const dx = (rt.S.hero.x || 0) - b.x;
      const dz = (rt.S.hero.z || 0) - b.z;
      const animState = state.roared ? 'boss:tele' : 'boss:idle';
      const animDt = (state.t > roarAt + 0.15 && state.t < roarAt + 0.85) ? rawDt * 0.35 : rawDt;
      rt.art.tickChar(b.obj, 'boss', animState, animDt, dx, dz);
    }

    if (!state.roared && state.t >= roarAt) {
      state.roared = true;
      if (rt.art && rt.art.bossIntroRoar && b.obj) rt.art.bossIntroRoar(b.obj);
      if (rt.audio && rt.audio.gong && !(rt.save && rt.save.muted)) {
        try { rt.audio.gong(); } catch (_) { /* non-fatal fallback */ }
      }
      if (!rt.a11yShake() && !rt.reducedMotion()) {
        if (rt.S) rt.S.shake = Math.max(rt.S.shake || 0, 0.58);
      }
      rt.haptic && rt.haptic([28, 22, 52]);
      triggerActVfx(b, state.act);
      if (el) el.classList.add('phase-splash');
    }

    if (!state.outPhase && state.t >= outAt) {
      state.outPhase = true;
      if (el) el.classList.add('phase-out');
    }

    if (state.t >= state.dur) {
      finishBossIntro(false);
      return false;
    }
    return true;
  }

  function applyBossIntroCam(dt) {
    if (!state || !state.boss || !rt.three || !rt.three.camera) return false;
    const cam = rt.three.camera;
    const b = state.boss;
    const gy = rt.groundYAt ? rt.groundYAt(b.x, b.z) : 0;
    const roarAt = state.roarAt != null ? state.roarAt : (state.isFinale ? 0.72 : 0.55);
    const outAt = state.outAt != null ? state.outAt : (state.dur - 0.58);

    const _asp = cam.aspect || 1;
    const _zoomK = _asp < 0.95 ? Math.min(1.22, 1.0 + (0.95 - _asp) * 0.42) : 1.0;

    /* 클로즈업 목표 좌표: 보스 전방 사선 로우앵글 + 서서히 선회 */
    const orbitProg = clamp01((state.t - 0.1) / Math.max(0.1, outAt - 0.1));
    const ang = state.baseAng - 0.14 + orbitProg * 0.28;
    const _bH = (b.obj && b.obj.userData && b.obj.userData.worldH) || 4.0;
    const _scaleFraming = Math.max(1.0, Math.min(1.75, _bH / 4.4));
    const dist = (state.isPhaseCut ? 10.2 : (state.isFinale ? 9.6 : 9.8)) * _scaleFraming * (_scaleFraming > 1.05 ? 1.32 : 1.0) * (_asp < 0.75 ? 1.92 : (_asp < 0.95 ? 1.38 : 1.0));
    const closeX = b.x + Math.cos(ang) * dist;
    const closeY = gy + 5.9 * Math.min(1.38, _scaleFraming);
    const closeZ = b.z + Math.sin(ang) * dist;
    const closeLookY = gy + 2.15 * Math.min(1.70, _scaleFraming);

    let px, py, pz, lx, ly, lz;
    if (state.t < roarAt) {
      const u = easeInOutCubic(clamp01(state.t / roarAt));
      px = state.startPos.x + (closeX - state.startPos.x) * u;
      py = state.startPos.y + (closeY - state.startPos.y) * u;
      pz = state.startPos.z + (closeZ - state.startPos.z) * u;
      lx = state.startLook.x + (b.x - state.startLook.x) * u;
      ly = state.startLook.y + (closeLookY - state.startLook.y) * u;
      lz = state.startLook.z + (b.z - state.startLook.z) * u;
    } else if (state.t < outAt) {
      px = closeX; py = closeY; pz = closeZ;
      lx = b.x; ly = closeLookY; lz = b.z;
    } else {
      const u = easeOutCubic(clamp01((state.t - outAt) / Math.max(0.01, state.dur - outAt)));
      const endFocusX = (rt.S.focus && rt.S.focus.x) || rt.S.hero.x || 0;
      const endFocusZ = (rt.S.focus && rt.S.focus.z) || rt.S.hero.z || 0;
      const endX = endFocusX + rt.CFG.camOff.x * _zoomK;
      const endY = rt.CFG.camOff.y * _zoomK;
      const endZ = endFocusZ + rt.CFG.camOff.z * _zoomK;
      const endLookY = rt.CFG.camLookY || 0.8;
      px = closeX + (endX - closeX) * u;
      py = closeY + (endY - closeY) * u;
      pz = closeZ + (endZ - closeZ) * u;
      lx = b.x + (endFocusX - b.x) * u;
      ly = closeLookY + (endLookY - closeLookY) * u;
      lz = b.z + (endFocusZ - b.z) * u;
    }

    /* 보스 포효 순간 시네마틱 쉐이크 반영 */
    let sx = 0, sy = 0, sz = 0;
    if (rt.S && rt.S.shake > 0) {
      rt.S.shake = Math.max(0, rt.S.shake - (dt || 0.016) * 1.45);
      rt.S._shakePhase = (rt.S._shakePhase || 0) + (dt || 0.016) * 32.0;
      const tr = Math.min(1.0, rt.S.shake);
      const a = tr * tr * 0.72 * (rt.a11yShake() ? 0.25 : 1);
      const ph = rt.S._shakePhase;
      sx = Math.sin(ph * 1.7) * a;
      sy = Math.sin(ph * 2.3 + 0.8) * a * 0.55;
      sz = Math.sin(ph * 1.1 + 1.9) * a;
    }

    cam.position.set(px + sx, py + sy, pz + sz);
    cam.lookAt(lx, ly, lz);
    return true;
  }

  /* v660 Atom 6: 보스 2·3국면 전환 1.65초 로우앵글 3D 클로즈업·일시정지 제거.
     쿼터뷰를 유지한 채, Atom 1 입장 배너와 같은 상단 호칭 배너(#bossCard, 보스 HP바 아래)로
     1.25초 비차단 표시만 한다. 무적·밀어내기·충격파·사운드·HUD 국면 표기는 bossPhaseRites 가 그대로 처리한다.
     반환값 true = 배너를 띄웠음(호출부의 판정 문구·토스트 폴백 생략), false = 폴백 사용. */
  let phaseBannerT = null;
  let phaseBannerOutT = null;
  function startPhaseCut(boss, nextPhase, title, quote) {
    if (!boss || !rt.S || isResultBlocking()) return false;
    const el = $('bossCard');
    if (!el) return false;
    const p3 = nextPhase >= 3;
    const kk = el.querySelector ? el.querySelector('.bc-kicker') : null;
    const nm = $('bossCardName'), ln = $('bossCardLine');
    if (kk) kk.textContent = p3 ? '제3국면 · 결전' : '제2국면 · 광폭화';
    if (nm) nm.textContent = title || (p3 ? '최후의 진노' : '광폭화 개방');
    if (ln) { ln.textContent = ''; ln.hidden = true; }
    el.classList.remove('out', 'seal-line');
    el.classList.add('show', 'phase-banner');
    el.hidden = false;
    if (phaseBannerT) clearTimeout(phaseBannerT);
    if (phaseBannerOutT) { clearTimeout(phaseBannerOutT); phaseBannerOutT = null; }
    const noDelay = !!(rt.qa && rt.qa.noDelay);
    phaseBannerT = setTimeout(function () {
      phaseBannerT = null;
      el.classList.add('out');
      phaseBannerOutT = setTimeout(function () {
        el.classList.remove('show', 'out', 'phase-banner');
        el.hidden = true;
        phaseBannerOutT = null;
      }, noDelay ? 20 : 300);
    }, noDelay ? 200 : 1250);
    if (rt.telemetry && rt.telemetry.event) rt.telemetry.event('boss_phase_banner', { phase: nextPhase });
    return true;
  }

  const _dynProfiles = {
    encounter: { dur: 0.72, zoomFov: 4.2, zoomDist: 0.88, tiltRoll: 0.022, tiltY: -0.55, orbitRad: 0.08, rimPeak: 24 },
    parry:     { dur: 0.44, zoomFov: 4.0, zoomDist: 0.88, tiltRoll: 0.030, tiltY: -0.38, orbitRad: 0.11, rimPeak: 34 },
    riposte:   { dur: 0.36, zoomFov: 3.4, zoomDist: 0.90, tiltRoll: -0.022, tiltY: -0.32, orbitRad: 0.08, rimPeak: 38 },
    evade:     { dur: 0.34, zoomFov: -2.4, zoomDist: 1.05, tiltRoll: 0.024, tiltY: -0.22, orbitRad: 0.14, rimPeak: 30 },
    phase:     { dur: 1.25, zoomFov: -2.2, zoomDist: 1.06, tiltRoll: 0.016, tiltY: 0.35, orbitRad: 0.09, rimPeak: 42 },
    execution: { dur: 1.15, zoomFov: 8.0, zoomDist: 0.62, tiltRoll: 0.020, tiltY: -2.6, orbitRad: 0.10, rimPeak: 46, hold: true },
    execThrust:{ dur: 0.48, zoomFov: 8.5, zoomDist: 0.60, tiltRoll: 0.016, tiltY: -2.8, orbitRad: 0.06, rimPeak: 52, hold: true },
    execDraw:  { dur: 0.58, zoomFov: 8.0, zoomDist: 0.62, tiltRoll: -0.016, tiltY: -2.4, orbitRad: -0.08, rimPeak: 54, hold: true },
    punish:    { dur: 0.62, zoomFov: 2.6, zoomDist: 0.93, tiltRoll: 0.015, tiltY: -0.28, orbitRad: 0.06, rimPeak: 28 },
    kill:      { dur: 1.35, zoomFov: 4.5, zoomDist: 0.64, tiltRoll: 0.018, tiltY: -2.4, orbitRad: 0.10, rimPeak: 50, hold: true }
  };
  const _execDynKinds = { execution: 1, execThrust: 1, execDraw: 1 };
  const _dynCam = {
    active: false, kind: null, t: 0, dur: 0.5, zoomFov: 0, zoomDist: 1, tiltRoll: 0, tiltY: 0, orbitRad: 0, rimPeak: 0, sign: 1, hold: false,
    chained: false,
    curZoomDist: 1, curZoomFov: 0, curTiltRoll: 0, curTiltY: 0, curOrbitRad: 0, curRim: 0,
    fromZoomDist: 1, fromZoomFov: 0, fromTiltRoll: 0, fromTiltY: 0, fromOrbitRad: 0, fromRim: 0
  };
  const _cineBarKinds = { execution: 1, execThrust: 1, execDraw: 1, phase: 1, kill: 1 };
  let _lastCineBarVal = '';
  function syncCineBars(kind) {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const nextVal = _cineBarKinds[kind] ? kind : '';
    if (nextVal === _lastCineBarVal) return;
    _lastCineBarVal = nextVal;
    const hud = document.getElementById('hud');
    const hideHud = nextVal === 'execution' || nextVal === 'execThrust' || nextVal === 'execDraw' || nextVal === 'kill';
    if (hud && hud.classList) {
      hud.classList.toggle('cine-hud-hidden', hideHud);
    }
    const el = document.getElementById('cineBars');
    if (!el) return;
    if (nextVal) {
      if (typeof el.setAttribute === 'function') el.setAttribute('data-cine', nextVal);
    } else {
      if (typeof el.removeAttribute === 'function') el.removeAttribute('data-cine');
    }
    const guide = document.getElementById('guide');
    if (guide && guide.classList) {
      const hide = nextVal === 'execution' || nextVal === 'execThrust' || nextVal === 'execDraw';
      guide.classList.toggle('cine-guide-hidden', hide);
    }
  }
  const _dynNeutral = { active: false, zoomDist: 1, zoomFov: 0, tiltRoll: 0, tiltY: 0, orbitRad: 0 };

  function syncDynRimLight(env) {
    const scene = rt.three && rt.three.scene;
    if (!scene) return;
    if (!introRimLight) {
      introRimLight = scene.userData.bossIntroRimLight || scene.getObjectByName('bossIntroRimLight') || null;
    }
    if (!introRimLight) return;
    const b = rt.S && rt.S.boss;
    if (env <= 0.005 || !b || _dynCam.rimPeak <= 0) {
      if (!state) introRimLight.intensity = 0;
      return;
    }
    const cam = rt.three.camera;
    let dx = cam ? b.x - cam.position.x : 0;
    let dz = cam ? b.z - cam.position.z : 1;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const gy = rt.groundYAt ? rt.groundYAt(b.x, b.z) : 0;
    introRimLight.position.set(b.x + dx * 2.6, gy + 3.4, b.z + dz * 2.6);
    introRimLight.intensity = _dynCam.rimPeak * env;
  }

  function triggerBossDynamicCam(kind) {
    const prof = _dynProfiles[kind];
    if (!prof) return false;
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake())) {
      _dynCam.active = false;
      syncDynRimLight(0);
      syncCineBars('');
      return false;
    }
    const chain = !!(_dynCam.active && _execDynKinds[_dynCam.kind] && _execDynKinds[kind]);
    if (chain) {
      _dynCam.fromZoomDist = _dynCam.curZoomDist;
      _dynCam.fromZoomFov = _dynCam.curZoomFov;
      _dynCam.fromTiltRoll = _dynCam.curTiltRoll;
      _dynCam.fromTiltY = _dynCam.curTiltY;
      _dynCam.fromOrbitRad = _dynCam.curOrbitRad;
      _dynCam.fromRim = _dynCam.curRim;
    } else {
      _dynCam.curZoomDist = 1;
      _dynCam.curZoomFov = 0;
      _dynCam.curTiltRoll = 0;
      _dynCam.curTiltY = 0;
      _dynCam.curOrbitRad = 0;
      _dynCam.curRim = 0;
    }
    _dynCam.chained = chain;
    _dynCam.active = true;
    _dynCam.kind = kind;
    _dynCam.t = 0;
    _dynCam.dur = prof.dur;
    _dynCam.zoomFov = prof.zoomFov;
    _dynCam.zoomDist = prof.zoomDist;
    _dynCam.tiltRoll = prof.tiltRoll;
    _dynCam.tiltY = prof.tiltY;
    _dynCam.orbitRad = prof.orbitRad || 0;
    _dynCam.rimPeak = prof.rimPeak || 0;
    _dynCam.hold = !!prof.hold;
    if (kind === 'parry' || kind === 'evade') _dynCam.sign = -_dynCam.sign;
    syncCineBars(kind);
    return true;
  }

  function sampleBossDynamicCam(dt) {
    if (!_dynCam.active) return _dynNeutral;
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake())) {
      _dynCam.active = false;
      _dynCam.chained = false;
      syncDynRimLight(0);
      syncCineBars('');
      return _dynNeutral;
    }
    _dynCam.t += Math.min(0.05, Math.max(0, dt || 0));
    if (_dynCam.t >= _dynCam.dur) {
      _dynCam.active = false;
      _dynCam.chained = false;
      syncDynRimLight(0);
      syncCineBars('');
      return _dynNeutral;
    }
    const p = _dynCam.t / Math.max(0.01, _dynCam.dur);
    let zoomDist, zoomFov, tiltRoll, tiltY, orbitRad, rimEnv;
    const tgtRoll = _dynCam.tiltRoll * _dynCam.sign;
    const tgtOrbit = _dynCam.orbitRad * _dynCam.sign;
    if (_dynCam.chained) {
      if (p < 0.22) {
        const a = p / 0.22;
        const b = a * a * (3 - 2 * a);
        zoomDist = _dynCam.fromZoomDist + (_dynCam.zoomDist - _dynCam.fromZoomDist) * b;
        zoomFov = _dynCam.fromZoomFov + (_dynCam.zoomFov - _dynCam.fromZoomFov) * b;
        tiltRoll = _dynCam.fromTiltRoll + (tgtRoll - _dynCam.fromTiltRoll) * b;
        tiltY = _dynCam.fromTiltY + (_dynCam.tiltY - _dynCam.fromTiltY) * b;
        orbitRad = _dynCam.fromOrbitRad + (tgtOrbit - _dynCam.fromOrbitRad) * b;
        rimEnv = _dynCam.fromRim + (1 - _dynCam.fromRim) * b;
      } else if (p < 0.72) {
        zoomDist = _dynCam.zoomDist;
        zoomFov = _dynCam.zoomFov;
        tiltRoll = tgtRoll;
        tiltY = _dynCam.tiltY;
        orbitRad = tgtOrbit;
        rimEnv = 1;
      } else {
        const r = 1 - (p - 0.72) / 0.28;
        const env = r * r * (3 - 2 * r);
        zoomDist = 1 - (1 - _dynCam.zoomDist) * env;
        zoomFov = _dynCam.zoomFov * env;
        tiltRoll = tgtRoll * env;
        tiltY = _dynCam.tiltY * env;
        orbitRad = tgtOrbit * env;
        rimEnv = env;
      }
    } else {
      let env;
      if (_dynCam.hold) {
        if (p < 0.16) {
          const a = p / 0.16;
          env = a * a * (3 - 2 * a);
        } else if (p < 0.72) {
          env = 1;
        } else {
          const r = 1 - (p - 0.72) / 0.28;
          env = r * r * (3 - 2 * r);
        }
      } else if (p < 0.22) {
        const a = p / 0.22;
        env = a * a * (3 - 2 * a);
      } else {
        const r = 1 - (p - 0.22) / 0.78;
        env = Math.pow(Math.max(0, r), 2.4);
      }
      zoomDist = 1 - (1 - _dynCam.zoomDist) * env;
      zoomFov = _dynCam.zoomFov * env;
      tiltRoll = tgtRoll * env;
      tiltY = _dynCam.tiltY * env;
      orbitRad = tgtOrbit * env;
      rimEnv = env;
    }
    _dynCam.curZoomDist = zoomDist;
    _dynCam.curZoomFov = zoomFov;
    _dynCam.curTiltRoll = tiltRoll;
    _dynCam.curTiltY = tiltY;
    _dynCam.curOrbitRad = orbitRad;
    _dynCam.curRim = rimEnv;
    syncDynRimLight(rimEnv);
    return {
      active: true,
      zoomDist,
      zoomFov,
      tiltRoll,
      tiltY,
      orbitRad
    };
  }

  return {
    startBossIntro,
    startPhaseCut,
    stepBossIntro,
    applyBossIntroCam,
    skipBossIntro: function () { finishBossIntro(true); },
    isBossIntroActive: function () { return !!state; },
    triggerBossDynamicCam,
    sampleBossDynamicCam
  };
}
