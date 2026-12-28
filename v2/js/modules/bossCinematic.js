/* v2/js/modules/bossCinematic.js
 * 심안: 묵검 — Tier 3 실시간 3D 카메라 보스 등장 시네마틱 + 수묵 스플래시 타이틀 + VFX.LAB 시그니처 연출
 * Zero CJK Hanja, Zero-GC, 언제든 탭/ESC/스페이스로 즉시 스킵 가능
 */

import { getStoryCutscene } from './storyData.js';
import { MIDBOSS_INTRO_QUOTES } from './stages.js';
import { clamp01 } from './mathUtil.js?v=v654';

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
    if (opts.sandbox || (rt.qa && rt.qa.noDelay) || (rt.reducedMotion && rt.reducedMotion())) {
      return false;
    }
    const el = $('bossCinema');
    if (!el) return false;
    bindEvents();

    const stageId = (st && st.id) || (rt.S && rt.S.stageNo) || 1;
    const baseStage = ((Math.max(1, (stageId | 0)) - 1) % 16) + 1;
    const act = rt.actOf ? rt.actOf(stageId) : 1;
    const isFinale = (baseStage % 4) === 0;
    const storyId = isFinale ? ('boss_enter_' + baseStage) : null;
    const dur = isFinale ? 3.1 : 2.35;

    const cam = rt.three.camera;
    const startPos = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
    const startLook = {
      x: (rt.S.focus && rt.S.focus.x) || rt.S.hero.x || 0,
      y: (rt.CFG && rt.CFG.camLookY) || 0.8,
      z: (rt.S.focus && rt.S.focus.z) || rt.S.hero.z || 0
    };

    /* 보스가 영웅을 바라보는 방향 기준으로 극적인 로우앵글 사선 카메라 계산 */
    const toHeroX = (rt.S.hero.x || 0) - boss.x;
    const toHeroZ = (rt.S.hero.z || 0) - boss.z;
    const baseAng = Math.hypot(toHeroX, toHeroZ) > 0.2 ? Math.atan2(toHeroZ, toHeroX) : Math.PI * 0.5;

    const bq = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
    const bossName = (st && st.bossName) || (bq && bq.title) || '귀물';
    const kicker = isFinale ? (stageId > 16 ? '윤회 결전' : ('제' + act + '막 결전')) : '귀물 강림';
    const stamp = isFinale ? '결전' : '귀물';
    const quote = pickBossQuote(st, act);

    const kEl = $('bcKicker'), nEl = $('bcName'), qEl = $('bcQuote'), sEl = $('bcStamp');
    if (kEl) kEl.textContent = kicker;
    if (nEl) nEl.textContent = bossName;
    if (qEl) { qEl.textContent = quote; qEl.hidden = !quote; }
    if (sEl) sEl.textContent = stamp;

    el.classList.remove('phase-splash', 'phase-out', 'mode-phase', 'act-1', 'act-2', 'act-3', 'act-4');
    el.classList.add('act-' + act, 'show');
    if ($('app')) $('app').classList.add('boss-cinema-on');
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.35);
    el.hidden = false;

    /* 기존 2D bossCard는 숨겨 중복 표시 방지 */
    const oldCard = $('bossCard');
    if (oldCard) { oldCard.classList.remove('show'); oldCard.hidden = true; }

    rt.S.paused = 'bossIntro';
    if (rt.setDrawingActive) rt.setDrawingActive(false);

    if (rt.three && rt.three.lights && rt.three.lights.burst) {
      const bCol = act === 1 ? 0xff7a42 : (act === 2 ? 0x4ae8cc : (act === 3 ? 0xe04868 : 0x52c8e8));
      rt.three.lights.burst(boss.x - Math.cos(baseAng) * 3.2, 3.6, boss.z - Math.sin(baseAng) * 3.2, { color: bCol, intensity: 5.5, duration: dur });
    }
    setBossIntroRim(boss, true);
    state = {
      boss, act, stageId, storyId, isFinale,
      t: 0, dur,
      roared: false,
      outPhase: false,
      startPos, startLook, baseAng
    };
    return true;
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

  /* v291 Tier 4: 보스 2·3페이즈 전환 1.65초 마이크로 시네마틱 */
  function startPhaseCut(boss, nextPhase, title, quote) {
    if (!boss || !rt.S || !rt.three || !rt.three.camera || isResultBlocking()) return false;
    if ((rt.qa && rt.qa.noDelay) || (rt.reducedMotion && rt.reducedMotion())) return false;
    const el = $('bossCinema');
    if (!el) return false;
    bindEvents();

    const stageId = (rt.S && rt.S.stageNo) || 1;
    const act = rt.actOf ? rt.actOf(stageId) : 1;
    const cam = rt.three.camera;
    const startPos = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
    const startLook = {
      x: (rt.S.focus && rt.S.focus.x) || rt.S.hero.x || 0,
      y: (rt.CFG && rt.CFG.camLookY) || 0.8,
      z: (rt.S.focus && rt.S.focus.z) || rt.S.hero.z || 0
    };
    const toHeroX = (rt.S.hero.x || 0) - boss.x;
    const toHeroZ = (rt.S.hero.z || 0) - boss.z;
    const baseAng = Math.hypot(toHeroX, toHeroZ) > 0.2 ? Math.atan2(toHeroZ, toHeroX) : Math.PI * 0.5;

    const kEl = $('bcKicker'), nEl = $('bcName'), qEl = $('bcQuote'), sEl = $('bcStamp');
    if (sEl) sEl.textContent = nextPhase >= 3 ? '최후' : '국면';
    if (kEl) kEl.textContent = nextPhase >= 3 ? '제3국면 · 결전' : '제2국면 · 광폭화';
    if (nEl) nEl.textContent = title || (nextPhase >= 3 ? '최후의 진노' : '광폭화 개방');
    if (qEl) { qEl.textContent = quote || ''; qEl.hidden = !quote; }

    el.classList.remove('phase-splash', 'phase-out', 'act-1', 'act-2', 'act-3', 'act-4');
    el.classList.add('act-' + act, 'mode-phase', 'show');
    el.hidden = false;
    if ($('app')) $('app').classList.add('boss-cinema-on');
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.35);

    rt.S.paused = 'bossIntro';
    if (rt.setDrawingActive) rt.setDrawingActive(false);

    state = {
      boss, act, stageId, storyId: null, isFinale: false, isPhaseCut: true,
      t: 0, dur: 1.65, roarAt: 0.35, outAt: 1.25,
      roared: false, outPhase: false,
      startPos, startLook, baseAng
    };
    return true;
  }

  const _dynProfiles = {
    encounter: { dur: 0.72, zoomFov: 4.2, zoomDist: 0.88, tiltRoll: 0.022, tiltY: -0.55 },
    parry:     { dur: 0.48, zoomFov: 3.6, zoomDist: 0.90, tiltRoll: 0.026, tiltY: -0.35 },
    kill:      { dur: 0.95, zoomFov: 6.2, zoomDist: 0.84, tiltRoll: 0.030, tiltY: -0.75 },
    execution: { dur: 1.1, zoomFov: 6.5, zoomDist: 0.82, tiltRoll: 0.034, tiltY: -0.85 }
  };
  const _dynCam = { active: false, kind: null, t: 0, dur: 0.5, zoomFov: 0, zoomDist: 1, tiltRoll: 0, tiltY: 0, sign: 1 };
  const _dynNeutral = { active: false, zoomDist: 1, zoomFov: 0, tiltRoll: 0, tiltY: 0 };

  function triggerBossDynamicCam(kind) {
    const prof = _dynProfiles[kind];
    if (!prof) return false;
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake())) {
      _dynCam.active = false;
      return false;
    }
    _dynCam.active = true;
    _dynCam.kind = kind;
    _dynCam.t = 0;
    _dynCam.dur = prof.dur;
    _dynCam.zoomFov = prof.zoomFov;
    _dynCam.zoomDist = prof.zoomDist;
    _dynCam.tiltRoll = prof.tiltRoll;
    _dynCam.tiltY = prof.tiltY;
    if (kind === 'parry') _dynCam.sign = -_dynCam.sign;
    return true;
  }

  function sampleBossDynamicCam(dt) {
    if (!_dynCam.active) return _dynNeutral;
    if ((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake())) {
      _dynCam.active = false;
      return _dynNeutral;
    }
    _dynCam.t += Math.min(0.05, Math.max(0, dt || 0));
    if (_dynCam.t >= _dynCam.dur) {
      _dynCam.active = false;
      return _dynNeutral;
    }
    const p = _dynCam.t / Math.max(0.01, _dynCam.dur);
    let env;
    if (p < 0.22) {
      const a = p / 0.22;
      env = a * a * (3 - 2 * a);
    } else {
      const r = 1 - (p - 0.22) / 0.78;
      env = Math.pow(Math.max(0, r), 2.4);
    }
    return {
      active: true,
      zoomDist: 1 - (1 - _dynCam.zoomDist) * env,
      zoomFov: _dynCam.zoomFov * env,
      tiltRoll: _dynCam.tiltRoll * _dynCam.sign * env,
      tiltY: _dynCam.tiltY * env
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
