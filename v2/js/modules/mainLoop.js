import { computeHeroFootRingState, stepFlurryTime } from './bossCombatP1.js?v=v698';
import { stepBossPhaseAtmo } from './bossPhaseAtmo.js?v=v698';
import { stepBossPoiseRegen } from './bossPoiseDuel.js?v=v698';
import { stepExecutionCinematic } from './soulslikeCombat.js?v=v698';
import { computeVisionRadius } from './bossVision.js?v=v698';
import { tickChainedSlash } from './bossPathGimmicks.js?v=v698';
/* v2/js/modules/mainLoop.js — 심안: 묵검 v1.26 카메라 렌즈·안개·메인 프레임 루프 */

export function createMainLoop(rt) {
  const $ = rt.$;
  let _audioIntensityCd = 0;
function activeFov() {
  if (!rt.three || !rt.three.view) return rt.CFG.fov || 62;
  return viewFov(rt.three.view.clientWidth || 390, Math.max(1, rt.three.view.clientHeight || 844));
}
/* v0.27 화면 통일: 화면의 짧은 축이 언제나 같은 세계 폭(≈16.6m)을 담게 한다.
   360·390·430·가로·데스크톱에서 캐릭터·시야 원의 픽셀 크기가 같아지고, 넓은 축만 더 많이 보인다.
   (예전에는 세로 FOV가 고정이라 가로 화면에서 세상이 2배쯤 작게 보였다.) */
const VIEW_REF = { shortPx: 390, span: 13.9, growMax: 1.6 };
function viewSpanFor(shortPx) {
  const k = Math.sqrt(Math.max(120, shortPx) / VIEW_REF.shortPx);
  return VIEW_REF.span * rt.clamp(k, 0.7, VIEW_REF.growMax);
}
function camDist() { return Math.hypot(rt.CFG.camOff.x, rt.CFG.camOff.y, rt.CFG.camOff.z) || 30; }
function viewFov(w, h) {
  const short = Math.min(w, h), span = viewSpanFor(short);
  const aspect = w / Math.max(1, h);
  const tanV = (aspect >= 1) ? (span / (2 * camDist())) : (span / (2 * camDist() * aspect));
  const fov = 2 * Math.atan(tanV) * 180 / Math.PI;
  /* 보스 결계에서는 조금 물러나 보스의 예고 동작까지 화면에 담는다. */
  const arena = rt.arenaActive() ? 1.10 : 1;
  return rt.clamp(fov * arena, 24, 78);
}
function applyCameraLens() {
  if (!rt.three) return;
  const w = rt.three.view.clientWidth, h = Math.max(1, rt.three.view.clientHeight);
  rt.three.camera.aspect = w / h;
  rt.three.camera.fov = activeFov();
  rt.three.camera.updateProjectionMatrix();
  if (rt.S) rt.S._lensKey = (w | 0) + 'x' + (h | 0) + ':' + rt.three.camera.fov.toFixed(2);
}
function onResize() {
  if (!rt.three) return;
  rt.invalidateViewBox();
  applyCameraLens();
  const w = rt.three.view.clientWidth, h = Math.max(1, rt.three.view.clientHeight);
  rt.three.renderer.setSize(w, h);
  if (rt.three.bloom && rt.three.bloom.setSize) rt.three.bloom.setSize(w, h);
  rt.resizeInk();
  if (rt.S && rt.S.playing) rt.applyRingBoost();
}

function fadeFx(obj, a) {
  if (!obj) return;
  if (obj.material && obj.material.opacity != null) obj.material.opacity = a;
  if (obj.children) obj.children.forEach(function (c) { fadeFx(c, a); });
}


/* 스테이지 분위기: 밤 색·안개 농도·달빛·색조를 스테이지마다 바꾼다. */
/* v0.43 QA 노브: 바탕이 한지로 밝아진 만큼 빛의 세기를 화면에서 바로 맞춘다(?atmoK=0.5). */
const ATMO_K = (function () {
  try {
    const v = parseFloat(new URLSearchParams(location.search).get('atmoK'));
    return isFinite(v) && v > 0 ? v : 0.32;   /* v0.43 기본값: 한지 바탕에 맞춘 조도 */
  } catch (e) { return 1; }
})();
function applyStageAtmo(st) {
  st = st || (rt.S && rt.S.stage) || rt.stageOf(rt.save.stage || 1);
  rt.setChapterArt(st);
  const a = (st && st.atmo) || {};
  if (rt.three) {
    const clear = (a.clear != null) ? a.clear : (rt.three.baseClear != null ? rt.three.baseClear : rt.nightColor());
    if (rt.three.scene) {
      rt.three.scene.background = new rt.THREE.Color(clear);
      if (rt.three.scene.fog) { rt.three.scene.fog.color.set(clear); rt.three.scene.fog.density = Math.min(0.013, a.fog != null ? a.fog * 0.65 : 0.010); }
    }
    if (rt.three.sky && rt.three.sky.material && rt.three.sky.material.color) rt.three.sky.material.color.set(clear);
    /* v550 Wave D2: 3.2:1 디오라마 주광·암부 대비 유지 + 젖은 현무암 달빛 광택 상향 */
    if (rt.three.moon) {
      rt.three.moon.intensity = STAGE_LIGHT.normal.moon;
      if (a.moonCol != null && rt.three.moon.color) rt.three.moon.color.setHex(a.moonCol);
    }
    if (rt.three.amb) rt.three.amb.intensity = STAGE_LIGHT.normal.amb;
    if (rt.three.fill) rt.three.fill.intensity = STAGE_LIGHT.normal.fill;
    if (rt.three.rim) rt.three.rim.intensity = 1.08;
    if (rt.three.inkUniforms && rt.three.inkUniforms.uGroundSheenAmt) rt.three.inkUniforms.uGroundSheenAmt.value = 0.34;
    if (rt.three.hemi) rt.three.hemi.intensity = STAGE_LIGHT.normal.hemi;
    if (rt.three.hemi && a.hemi != null) rt.three.hemi.color.setHex(a.hemi);
    if (rt.three.hemi && a.ground != null) rt.three.hemi.groundColor.setHex(a.ground);
    if (rt.three.renderer) rt.three.renderer.setClearColor(clear, 1);
  }
  const tint = $('stageTint');
  if (tint) tint.style.background = 'transparent'; /* v565 true clean reset */
  const app = $('app');
  if (app) app.dataset.stage = String((st && st.id) || 1);
  const actNo = rt.actOf((st && st.id) || 1);
  if (rt.audio && rt.audio.setAct) rt.audio.setAct(actNo);
  rt.hudCtrl.syncActTheme(actNo);
  rt.syncSceneActTheme3D({
    actNo,
    scene: rt.three && rt.three.scene,
    lights: rt.three,
    arena: rt.three && rt.three.chunks && rt.three.chunks.arena,
    paperFx: rt.three && rt.three.paper,
    heroGroup: rt.three && rt.three.heroSpr
  });
}

function applyFxinkAtmo(mapId) {
  const root = $('fxinkAtmo');
  if (!root) return;
  const id = mapId || (rt.S && rt.S.mapId) || (rt.three && rt.three.map && rt.three.map.id) || 'map1';
  const q = (rt.three && rt.three.bloom && rt.three.bloom.quality) || rt.fxQ;
  const B = rt.FXINK_BASE;
  const fs = (window.innerWidth < 600) ? '512px 256px' : '1024px 512px';
  root.innerHTML = ''; /* v565 true clean reset: CSS fog-mist overlay OFF */
  root.dataset.map = id;
  root.dataset.q = q;
}

function punchAtmoRing() {
  /* v320: 풀스크린 CSS mask-image 매 프레임 래스터화 제거 (일섬 직후 컴포지터 끊김 방지, 3D 소나 링 유지) */
  if (rt._atmoMask) {
    const root = $('fxinkAtmo');
    if (root) { root.style.webkitMaskImage = ''; root.style.maskImage = ''; }
    rt._atmoMask = '';
  }
}
/* Mind's-eye fog: everything inside the ring is clear; outside lies dark fog. The edge is soft and
   broken by drifting mist so it reads as fog, not a line. */
const STAGE_LIGHT = Object.freeze({
  normal: Object.freeze({ amb: 0.36, hemi: 0.78, fill: 0.55, moon: 2.65 }),
  boss: Object.freeze({ amb: 0.42, hemi: 0.88, fill: 0.62, moon: 2.95 })
});
const FOG_FLOOR = Object.freeze([44, 50, 64]);
function fogRgb() {
  const a = (rt.S && rt.S.stage && rt.S.stage.atmo) || {};
  const c = a.fogCol || rt.CFG.fogColor || [7, 6, 8];
  if (!Array.isArray(c)) return c;
  return [Math.max(c[0], FOG_FLOOR[0]), Math.max(c[1], FOG_FLOOR[1]), Math.max(c[2], FOG_FLOOR[2])];
}
/* ---- v0.39 2단계: 2D #sightFog 캔버스 은퇴 ----
   안개는 이제 재질(cardstock.js)과 후처리(inkwash.js)의 월드 거리 fade-to-dark 가 맡는다.
   이 함수는 2D 캔버스가 하던 나머지 세 가지 일만 남긴다:
     (a) CSS 레이어(#mindWave 등)가 읽는 영웅 화면 좌표 --hero-x/--hero-y
     (b) 심안 파동 순간 대기 레이어에 뚫리는 구멍(punchAtmoRing)
     (c) 착지 소나의 3D 지면 uniform (예전 그대로)
   혼령 창(punchSpiritLights)은 필요 없어졌다 — 혼령은 안개 면제 프로필이라 어둠에 잠기지 않는다. */
let _heroCssY = '';
function syncHeroCss(hs) {
  const host = $('app');
  if (!host || !hs) return;
  const hxs = Math.round(hs.x) + 'px', hys = Math.round(hs.y) + 'px';
  if (hxs !== rt._heroCssX) { host.style.setProperty('--hero-x', hxs); rt._heroCssX = hxs; }
  if (hys !== _heroCssY) { host.style.setProperty('--hero-y', hys); _heroCssY = hys; }
}
/* 매 프레임: 영웅·심안 링 반경·파동·스테이지 안개색 → 공유 안개 uniform 과 후처리용 화면 좌표. */
function syncWorldFade() {
  const hero = rt.S && rt.S.hero;
  if (!hero) return;
  const R = computeVisionRadius(rt.S, rt.ringR());
  /* 카메라가 바라보는 바닥 방향(화면 위 = 멀어지는 방향)을 안개 타원의 축으로 넘긴다. */
  let fx = 0, fz = -1;
  const cam = rt.three && rt.three.camera;
  if (cam) {
    const e = cam.matrixWorld.elements;
    fx = -e[8]; fz = -e[10];
    if (Math.hypot(fx, fz) < 1e-4) { fx = 0; fz = -1; }
  }
  rt.updateWorldFade(hero, R, 0, 12.5, fogRgb(), !!(rt.S && rt.S.playing), fx, fz);
  rt.WF_POST.post = 0; /* v565 true clean reset */
  const hs = rt.heroScreen();
  rt.WF_POST.heroScreen.set(hs.x, hs.y);
  if (rt.syncSimanFog) rt.syncSimanFog();
  return hs;
}
function drawSightFog() {
  const hs = (rt.S && rt.S.hero) ? syncWorldFade() : null;
  if (!hs) { punchAtmoRing(0, 0, 0, 0); return; }
  syncHeroCss(hs);
  if (!(rt.S && rt.S.playing)) { punchAtmoRing(0, 0, 0, 0); return; }
  const box = rt.viewBox();
  const wave = (rt.S && rt.S.sightWave) || 0;
  /* 4차: 심안 파동은 안개 구멍을 열기만 하고, 궤도 안의 두 번째 동심원 획은 그리지 않음. */
  if (wave > 0.04) {
    const holePx = Math.min(box.width, box.height) * (0.12 + 0.28 * wave);
    punchAtmoRing(hs.x, hs.y, holePx, wave);
  } else {
    punchAtmoRing(0, 0, 0, 0);
  }
  /* 착지 소나: 2D #sonarRing 은 걷어냈다(3D 지면 소나와 겹쳐 링이 두 겹이 되었다).
     이제 지면 셰이더(inklights.js)가 한 겹의 수묵 파동만 지형을 따라 내보낸다. */
  if (rt.S && rt.S.landRipple && rt.S.landRipple.t > 0) {
    const lp = rt.projectXZ(rt.S.landRipple.x, rt.S.landRipple.z, 0.15);
    const lt = rt.S.landRipple.t;
    const lr = 8 + (1 - lt) * 68;   /* 화면 픽셀 반경 */
    if (rt.three && rt.three.inkUniforms) {
      /* 착지점에서 1m 가 몇 px 인지로 나눠 월드 반경(m)으로 바꾼다 — 지면 링이 예전 2D 링과 같은 크기로 퍼진다. */
      const lp1 = rt.projectXZ(rt.S.landRipple.x + 1, rt.S.landRipple.z, 0.15);
      const pxPerM = Math.max(1, Math.hypot(lp1.x - lp.x, lp1.y - lp.y));
      rt.three.inkUniforms.uSonarOrigin.value.set(rt.S.landRipple.x, 0, rt.S.landRipple.z);
      rt.three.inkUniforms.uSonarRadius.value = lr / pxPerM;
      /* lt 는 1 → 0 으로 줄어든다: 처음에 가장 밝고 사라진다. 한 겹만 남았으므로 조금 더 세게. */
      rt.three.inkUniforms.uSonarAlpha.value = Math.min(1.15, Math.max(0, lt) * 1.15);
    }
  } else if (rt.three && rt.three.inkUniforms) {
    rt.three.inkUniforms.uSonarAlpha.value = 0;
  }
}
function tickSceneryLightsAndGlows(dt) {
  if (!rt.three.inkUniforms || !rt.three.inkUniforms.uGroundTime) return;
  const gt = (rt.three.inkUniforms.uGroundTime.value += dt);
  const sp = rt.three.scene && rt.three.scene.userData && rt.three.scene.userData._sceneryLightPool;
  const iu = rt.three.inkUniforms;
  for (let wi = 0; wi < 4; wi++) {
    const uPool = iu['uWarmPool' + wi];
    if (!uPool) continue;
    const sl = sp && sp[wi];
    if (sl && sl.owner && sl.light) {
      const baseI = sl.baseIntensity || sl.light.intensity || 5.0;
      const flick = 1.0 + 0.13 * Math.sin(gt * 4.1 + wi * 1.9) + 0.07 * Math.sin(gt * 9.3 + wi * 3.1);
      sl.light.intensity = baseI * flick;
      uPool.value.set(sl.light.position.x, sl.light.position.z, Math.min(11.5, (sl.light.distance || 14) * 0.68), Math.min(1.6, (baseI / 5.2) * flick));
    } else {
      uPool.value.w = 0;
    }
  }
  const gSprites = rt.three.scene && rt.three.scene.userData && rt.three.scene.userData._sceneryGlowSprites;
  if (gSprites && gSprites.length) {
    for (let gi = 0; gi < gSprites.length; gi++) {
      const gs = gSprites[gi];
      const flick = 1.0 + 0.09 * Math.sin(gt * 4.1 + gs.phase) + 0.05 * Math.sin(gt * 9.3 + gs.phase * 1.7);
      const sc = gs.baseScale * (0.97 + 0.045 * flick);
      gs.sprite.scale.set(sc, sc, 1);
      gs.sprite.material.opacity = gs.baseOpacity * flick;
    }
  }
  const f3d = rt.three.scene && rt.three.scene.userData && rt.three.scene.userData._sceneryFlames3d;
  if (f3d && f3d.length) {
    for (let fi = 0; fi < f3d.length; fi++) {
      const fl = f3d[fi];
      const ph = fl.phase;
      const w1 = Math.sin(gt * 7.4 + ph);
      const w2 = Math.cos(gt * 12.6 + ph * 1.9);
      const sy = 0.90 + 0.16 * w1 + 0.08 * w2;
      const sxz = 0.94 + 0.09 * w2;
      if (fl.outer) {
        fl.outer.scale.set(sxz, sy, sxz);
        fl.outer.rotation.y = gt * 1.4 + ph;
        fl.outer.rotation.z = 0.09 * Math.sin(gt * 5.8 + ph);
        fl.outer.rotation.x = 0.07 * Math.cos(gt * 6.3 + ph * 1.3);
      }
      if (fl.core) {
        fl.core.scale.set(0.92 + 0.08 * w1, 0.88 + 0.18 * Math.sin(gt * 10.2 + ph + 1.1), 0.92 + 0.08 * w1);
        fl.core.rotation.z = -0.07 * Math.sin(gt * 6.7 + ph);
      }
      if (fl.embers && fl.embers.length) {
        for (let ei = 0; ei < fl.embers.length; ei++) {
          const em = fl.embers[ei];
          const cyc = ((gt * 0.95 + ph * 0.37 + ei * 0.5) % 1 + 1) % 1;
          em.position.y = 0.32 + cyc * 0.95;
          em.position.x = Math.sin(gt * 3.8 + ph + ei * 2.4) * (0.12 + cyc * 0.12);
          em.position.z = Math.cos(gt * 3.4 + ph + ei * 1.9) * (0.12 + cyc * 0.12);
          const esc = Math.max(0.15, 1.0 - cyc * 0.85);
          em.scale.setScalar(esc);
        }
      }
    }
  }
}
/* v652: 저품질 단계에서 그림자 맵을 N프레임에 한 번만 갱신한다. */
function tickShadowCadence() {
  const sm = rt.three.renderer.shadowMap;
  if (!sm) return;
  if (rt.three._shadowEvery > 1) {
    sm.autoUpdate = false;
    if ((rt._frameId % rt.three._shadowEvery) === 0) sm.needsUpdate = true;
  } else if (sm.autoUpdate === false && rt.three._shadowEvery === 1) {
    sm.autoUpdate = true;
  }
}

function stepHeroHurtFlash(rt, real) {
  if (!(rt.S && rt.S.heroHurtFlashT > 0)) return;
  rt.S.heroHurtFlashT = Math.max(0, rt.S.heroHurtFlashT - real);
  const hs = rt.three && rt.three.heroSpr;
  const h3 = hs && hs.userData && hs.userData.hero3d;
  const glb = (h3 && h3.glb) || (hs && hs.userData && hs.userData.glb);
  const bm = glb && glb.bodyMeshes;
  if (bm && bm.length) {
    const pv = 1 - rt.S.heroHurtFlashT / 0.14;
    const hex = rt.S.heroHurtFlashT <= 0 ? 0x000000 : (pv < 0.28 ? 0xff705a : 0xff2018);
    const ei = rt.S.heroHurtFlashT <= 0 ? 0 : (pv < 0.28 ? 1.35 : 0.95 * (1 - pv));
    for (let i = 0; i < bm.length; i++) {
      const m = bm[i] && bm[i].material;
      if (m && m.emissive) { m.emissive.setHex(hex); m.emissiveIntensity = ei; }
    }
  }
  const om = glb && glb.outlineMeshes;
  if (om && om.length) {
    const oHex = rt.S.heroHurtFlashT <= 0 ? 0x100c0b : 0xff2a24;
    for (let i = 0; i < om.length; i++) {
      const m = om[i] && om[i].material;
      if (m && m.color) m.color.setHex(oHex);
    }
  }
}

function loop(ts) {
  rt.raf = requestAnimationFrame(loop);
  if (rt.three && rt.three.renderer && rt.three.renderer.info) rt.three.renderer.info.reset();
  rt._frameId++;
  let scale = rt.qa.timeScale || 1;
  if (!rt.lastTs) rt.lastTs = ts;
  const real = Math.max(0.0001, (ts - rt.lastTs) / 1000);
  rt.frameDt = Math.min(0.1, real);
  const raw = Math.min((rt.qa.timeScale && rt.qa.timeScale > 1) ? 0.2 : 0.05, real);
  if (rt.S && rt.S.slowT > 0) {
    rt.S.slowT -= raw;
    if (rt.S.slowT < 0) rt.S.slowT = 0;
    else scale *= rt.CFG.slowScale;
  }
  /* v0.30: 튜토리얼 느린 화면·첫 등장 느린 화면. 흔들림을 줄인 설정이면 0.6배까지만.
     prefers-reduced-motion이면 느린 화면 없이 안내 문구만(v0.24 6장). */
  if (rt.S && rt.S.playing && !rt.S.paused) rt.stepTutorial(raw);
  if (rt.S) {
    const floor = rt.a11yShake() ? 0.6 : 0.05;
    const noSlow = rt.reducedMotion();
    if (!noSlow && rt.S.slowMulT > 0 && rt.S.slowMul < 1) {
      scale *= Math.max(floor, rt.S.slowMul);
      rt.S.slowMulT = Math.max(0, rt.S.slowMulT - raw);
    }
    if (!noSlow && rt.S.tutSlow && rt.S.tutSlow < 1) scale *= Math.max(floor, rt.S.tutSlow);
    if (rt.three && rt.three.camera && rt.S.playing) {
      let targetFov = activeFov();
      if (rt.S.camZoomT > 0) {
        rt.S.camZoomT = Math.max(0, rt.S.camZoomT - raw);
        const zf = Math.min(1, rt.S.camZoomT / 0.35);
        targetFov -= (rt.S.camZoomAmt || 0) * zf;
      }
      const dynFov = rt.S._dynCamFov;
      if (Number.isFinite(dynFov) && Math.abs(dynFov) > 0.01) targetFov -= dynFov;
      if (rt.S.camPunch > 0.01) {
        const punchScale = (rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion()) ? 0.25 : 1;
        targetFov -= Math.min(5.5, rt.S.camPunch) * punchScale;
        rt.S.camPunch *= Math.exp(-14.0 * raw);
        if (rt.S.camPunch <= 0.02) rt.S.camPunch = 0;
      }
      if (Math.abs(rt.three.camera.fov - targetFov) > 0.04) {
        rt.three.camera.fov += (targetFov - rt.three.camera.fov) * Math.min(1, raw * 7.5);
        rt.three.camera.updateProjectionMatrix();
      }
    }
  }
  const dt = raw * scale;
  rt.lastTs = ts;
  if (real > 0 && real < 1) {
    const f = 1 / real;
    rt.fps.samples.push(f);
    if (rt.fps.samples.length > 300) rt.fps.samples.shift();
    rt.fps.last = f;
    /* v395: 양방향 동적 해상도(Bidirectional DRS) — 부하 시 하향(바닥 1.0), 안정 시 목표 DPR로 부드럽게 복원 */
    if ((rt._frameId % 120) === 0 && rt.S && rt.S.playing && !rt.S.paused && rt.three && rt.three.renderer && rt.fps.samples.length >= 60) {
      let sum60 = 0;
      for (let fi = rt.fps.samples.length - 60; fi < rt.fps.samples.length; fi++) sum60 += rt.fps.samples[fi];
      const avg60 = sum60 / 60;
      const curDpr = rt.three.renderer.getPixelRatio ? rt.three.renderer.getPixelRatio() : 1;
      if (rt._drsTargetDpr == null) rt._drsTargetDpr = curDpr;
      if (rt._drsTargetBloomQ == null && rt.three.bloom) rt._drsTargetBloomQ = rt.three.bloom.quality || 'mobile';
      if (avg60 < 34) {
        rt._drsStableCount = 0;
        if (curDpr > 1.02) rt.three.renderer.setPixelRatio(Math.max(1.0, +(curDpr - 0.25).toFixed(2)));
        if (rt.three.moon && rt.three.moon.castShadow) rt.three.moon.castShadow = false;
        if (rt.three.bloom && rt.three.bloom.setQuality && rt.three.bloom.quality !== 'off') rt.three.bloom.setQuality('off');
      } else if (avg60 < 44) {
        rt._drsStableCount = 0;
        if (curDpr > 1.02) rt.three.renderer.setPixelRatio(Math.max(1.0, +(curDpr - 0.25).toFixed(2)));
        if (rt.three.bloom && rt.three.bloom.setQuality && rt.three.bloom.quality !== 'low' && rt.three.bloom.quality !== 'off') rt.three.bloom.setQuality('low');
      } else if (avg60 >= 57 && (curDpr < rt._drsTargetDpr - 0.04 || (rt.three.bloom && rt.three.bloom.quality !== rt._drsTargetBloomQ))) {
        rt._drsStableCount = (rt._drsStableCount || 0) + 1;
        if (rt._drsStableCount >= 2) {
          rt._drsStableCount = 0;
          if (curDpr < rt._drsTargetDpr - 0.04) rt.three.renderer.setPixelRatio(Math.min(rt._drsTargetDpr, +(curDpr + 0.15).toFixed(2)));
          if (rt.three.bloom && rt.three.bloom.setQuality && rt._drsTargetBloomQ && rt.three.bloom.quality !== rt._drsTargetBloomQ) rt.three.bloom.setQuality(rt._drsTargetBloomQ);
        }
      } else {
        rt._drsStableCount = 0;
      }
    }
  }
  if (rt.toastT && rt.now() > rt.toastT) { $('toast').hidden = true; rt.toastT = 0; }
  if (rt.guideUntil && rt.S && (rt.S.elapsed || 0) >= rt.guideUntil) rt.hideGuide();
  if (rt.pendingStage && rt.now() >= rt.pendingStage.until && rt.pendingStage.ready) rt.goStageNow(true);
  if (rt.S && rt.S.comboBurstT > 0) {
    rt.S.comboBurstT -= raw;
    if (rt.S.comboBurstT <= 0) {
      rt.S.comboBurstT = 0;
      const app = $('app');
      if (app) app.classList.remove('combo-burst');
    }
  }
  if (rt.inkFade > 0 && !rt.pointers.down) {
    rt.inkFade -= raw;
    if (rt.inkFade <= 0) rt.clearInk();
    else rt.paintInk(rt.lastStroke, rt.clamp(rt.inkFade / 0.20, 0, 1));
  }
  if (rt._inkDirty && (!rt.pointers.down || performance.now() - (rt._inkPaintedAt || 0) > 1200) && performance.now() - (rt._inkPaintedAt || 0) > 420) rt.clearInk(); /* v639: 잉크 잔광 안전장치 */
  if (rt.S && rt.S.paused === 'levelup' && (rt.qa.autoPick === true || (rt.qa.autoPick !== false && (rt.qa.autoStroke || (rt.qa.noDelay && rt.qa.timeScale > 1))))) {
    const b = document.querySelector('#levelChoices [data-up]');
    if (b) rt.pickUpgrade(b.getAttribute('data-up'));
    else if (rt.S.levelPicks && rt.S.levelPicks[0]) rt.pickUpgrade(rt.S.levelPicks[0].id);
  }
  /* §5.2 QA·빠른 진행: 멈추지 않는 카드는 화면을 막지 않으므로 바로 추천으로 넘긴다. */
  if (rt.S && rt.S.quick) {
    const auto = rt.qa.autoPick === true || (rt.qa.autoPick !== false && (rt.qa.autoStroke || (rt.qa.noDelay && rt.qa.timeScale > 1)));
    if (auto || rt.now() - rt.S.quick.t0 >= rt.S.quick.dur) {
      const id = rt.recommendedPick();
      if (id) rt.pickQuick(id, auto); else rt.closeQuickCards();
    }
  }
  /* §5.2 수용 기준 측정: 멈춰 있는 시간의 합(레벨업 정지). */
  if (rt.S && rt.S.playing && rt.S.paused === 'bossIntro' && rt.stepBossIntro) rt.stepBossIntro(real);
  if (rt.S && rt.S.playing && !rt.S.paused && (rt.S.bossFinishT || 0) > 0) {
    rt.S.bossFinishT = Math.max(0, rt.S.bossFinishT - real);
    if (rt.S.bossFinishT <= 0) { if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(1.0); if (rt.maybeEnd) rt.maybeEnd(); }
  }
  stepHeroHurtFlash(rt, real);
  if (rt.S && rt.S.playing && rt.S.heroDying && (rt.S.heroDeathT || 0) > 0) {
    rt.S.heroDeathT = Math.max(0, rt.S.heroDeathT - real);
    const elT = 0.9 - rt.S.heroDeathT;
    const hs = rt.three && rt.three.heroSpr;
    if (hs) {
      const cP = Math.min(1, Math.max(0, (elT - 0.12) / 0.58));
      hs.rotation.z = cP * 1.2;
      hs.position.y = -0.08 * cP;
    }
    if (!rt.S.heroDeathBurst && elT >= 0.30 && rt.three && rt.three.vfx3d && rt.S.hero) {
      rt.S.heroDeathBurst = true;
      rt.three.vfx3d.spawnSmokePlume(rt.S.hero.x, rt.S.hero.z, 6, { tint: 'soot', scale: 1.0, speed: 1.8 });
      rt.three.vfx3d.spawnDebris(rt.S.hero.x, rt.S.hero.z, 6, { colorHex: 0x3a3330, speed: 4.5 });
      rt.three.vfx3d.spawnSparks(rt.S.hero.x, rt.S.hero.z, 4, { y: 0.9, color: 0xff8a2a, speed: 4.2 });
    }
    const imp = typeof document !== 'undefined' ? (rt._impactEl || (rt._impactEl = document.getElementById('impactPulse'))) : null;
    if (imp) {
      const fP = Math.min(1, Math.max(0, (elT - 0.45) / 0.45));
      imp.style.opacity = fP > 0 ? '1' : '0';
      imp.style.background = 'rgba(5,4,6,' + (fP * 0.85).toFixed(3) + ')';
    }
    if (rt.S.heroDeathT <= 0) {
      rt.S.heroDying = false;
      if (hs) { hs.rotation.z = 0; hs.position.y = 0; }
      if (imp) imp.style.opacity = '0';
      rt.endRun(false, rt.S.heroDeathMsg || '귀물에게 닿았습니다.');
    }
  }
  if (rt.S && rt.S.playing && rt.S.paused) rt.S.stopT = (rt.S.stopT || 0) + real;
  if (rt.S && rt.S.flurryTime && rt.S.flurryTime.active) stepFlurryTime(rt.S, rt.S.boss, raw);
  if (rt.S && rt.S.hitstop > 0) {
    rt.S.hitstop -= raw;
    if (rt.S.hitstop < 0) rt.S.hitstop = 0;
    if (rt.S.dash && !rt.S.heroDying) rt.stepDash(dt * 0.28);
    /* v647: 히트스톱 중에는 step 이 멈추므로 인살 연출만 실시간으로 진행 */
    if (rt.S._execCine) { stepExecutionCinematic(rt, raw); const bz = rt.S._execCine && rt.S._execCine.z; if (bz && bz.obj && rt.art && rt.art.tickChar) rt.art.tickChar(bz.obj, 'boss', 'boss:' + bz.state, raw, 0, 0); }
  } else {
    if (rt.S && rt.S.playing && !rt.S.paused && !rt.S.heroDying) {
      rt.step(dt);
      /* v547 game-audio-director: 0.25초 간격 제로-GC 전투 긴장도 BGM 변조 */
      _audioIntensityCd -= raw;
      if (_audioIntensityCd <= 0 && rt.audio && rt.audio.setCombatIntensity) {
        _audioIntensityCd = 0.25;
        const zs = rt.S.zombies;
        const n = zs ? zs.length : 0;
        let hasBoss = false;
        for (let i = 0; i < n; i++) { if (zs[i] && zs[i].boss && zs[i].hp > 0) { hasBoss = true; break; } }
        const comboK = Math.min(1, (rt.S.combo || 0) / 18);
        const crowdK = Math.min(1, n / 12);
        rt.audio.setCombatIntensity(hasBoss ? Math.max(0.65, comboK * 0.4 + 0.6) : Math.min(1, crowdK * 0.55 + comboK * 0.45));
      }
    }
    if (!(rt.S && rt.S.heroDying)) rt.stepDash(dt);
  }
  if (rt.S) tickChainedSlash(rt, rt.consumeDashInput); rt.updateCam(dt, raw);
  if (rt.three) {
    /* v0.22 무한 청크: 영웅이 청크를 넘으면 3×3 창을 밀고 새 청크를 세운다. */
    if (rt.three.chunks) rt.three.chunks.update(raw, ts * 0.001, rt.S ? rt.S.hero.x : 0, rt.S ? rt.S.hero.z : 0);
    /* Hand the window's bonfires to the ember field whenever the chunks rebuild or the atmosphere is replaced. */
    if (rt.three.chunks && rt.three.atmo && (rt.three.emberAt !== rt.three.chunks.stats.rebuilds || rt.three.emberAtmo !== rt.three.atmo)) {
      rt.three.emberAt = rt.three.chunks.stats.rebuilds; rt.three.emberAtmo = rt.three.atmo;
      rt.three.atmo.setEmitters(rt.three.chunks.embers);
    }
    if (rt.three.map && rt.three.map.follow && !(rt.three.chunks && rt.three.chunks.bounds)) rt.three.map.follow(rt.S ? rt.S.cam.x : 0, rt.S ? rt.S.cam.z : 0);
    rt.stepArena(raw);
    if (rt.three.map && rt.three.map.update) rt.three.map.update(raw, ts * 0.001);
     if (rt.three.atmo && !(rt.S && rt.S.paused && rt.S.paused !== 'bossIntro')) {
      if (rt.S && rt.S.hero) {
        rt.three.atmo.setCenter(rt.S.cam.x, 6, rt.S.cam.z);
        rt.three.atmo.update(raw);
      } else rt.three.atmo.update(raw);
    }
    if (rt.three.skyRays && rt.three.skyRays.update) {
      const _ql = (rt.three.ql && rt.three.ql.level) || 0;
      const _rm = !!(rt.reducedMotion && rt.reducedMotion());
      rt.three.skyRays.update(raw, rt.S ? rt.S.cam.x : 0, rt.S ? rt.S.cam.z : 0, _ql, _rm, rt.fxQ === 'off');
    }
    if (rt.three.moon && rt.three.moon.target) {
      const hx = rt.S ? rt.S.cam.x : 0, hz = rt.S ? rt.S.cam.z : 0;
      rt.three.moon.position.set(hx - 18, 28, hz + 10);
      rt.three.moon.target.position.set(hx, 0, hz);
      rt.three.moon.target.updateMatrixWorld();
    }
    const bossFloorLit = !!(rt.S && rt.S.playing && rt.S.boss && rt.S.boss.alive);
    if (rt.three._bossFloorLit !== bossFloorLit) {
      rt.three._bossFloorLit = bossFloorLit;
      const lit = bossFloorLit ? STAGE_LIGHT.boss : STAGE_LIGHT.normal;
      if (rt.three.moon) rt.three.moon.intensity = lit.moon;
      if (rt.three.amb) rt.three.amb.intensity = lit.amb;
      if (rt.three.hemi) rt.three.hemi.intensity = lit.hemi;
      if (rt.three.fill) rt.three.fill.intensity = lit.fill;
      if (rt.three.inkUniforms && rt.three.inkUniforms.uGroundSheenAmt) rt.three.inkUniforms.uGroundSheenAmt.value = bossFloorLit ? 0.46 : 0.34;
    }
    rt.stepQuality(real);
    rt.stepDying(raw);
    /* 매 프레임 배열을 새로 만들지 않고 제자리에서 걸러낸다(GC 압박 감소). */
    const fx = rt.three.fx || [];
    let fxN = 0;
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      f.life -= raw;
      fadeFx(f.mesh, Math.max(0, f.life / f.max * 0.85));
      if (f.life <= 0) { if (f.pooled && f.mesh) { f.mesh.visible = false; continue; } if (f.mesh && f.mesh.userData && f.mesh.userData.rig) rt.disposeCharGeom(f.mesh); rt.three.scene.remove(f.mesh); continue; }
      fx[fxN++] = f;
    }
    fx.length = fxN;
    rt.three.fx = fx;
    if (rt.three.heroSpr && rt.art.tickChar) {
      const st = (rt.S && rt.S.dash) ? 'dash' : 'idle';
      let hvx = 0, hvz = 0;
      if (rt.S && rt.S.dash) { hvx = rt.S.dash.to.x - rt.S.dash.from.x; hvz = rt.S.dash.to.z - rt.S.dash.from.z; }
      const inExec = !!(rt.S && rt.S._execCine && !rt.S._execCine.done);
      const heroDt = (rt.S && rt.S.playing) ? (inExec ? raw : (rt.S.hitstop > 0 ? 0 : dt)) : raw;
      rt.art.tickChar(rt.three.heroSpr, 'hero', st, heroDt, hvx, hvz);
      const spr = rt.three.heroSpr.userData && rt.three.heroSpr.userData.sprite;
      if (spr) {
        spr.visible = true;
        if (spr.material) spr.material.opacity = 1;
        if (rt.three.heroSpr.userData.rig) rt.art.setCharOrder(rt.three.heroSpr, 8);
        else { spr.renderOrder = 8; if (spr.material) spr.material.depthTest = false; }
      }
      const onTitle = $('ov-title') && $('ov-title').classList.contains('show');
      rt.three.heroSpr.visible = !onTitle;
    }
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      if (!f.sheet || !f.spr || !f.spr.material || !f.spr.material.map) continue;
      const fr = Math.min(f.n - 1, Math.max(0, Math.floor((1 - f.life / f.max) * f.n)));
      const tmap = f.spr.material.map;
      tmap.repeat.set(1 / f.n, 1);
      tmap.offset.set(fr / f.n, 0);
    }
    if (rt.three.slashes && rt.three.slashes.length) {
      const sl = rt.three.slashes;
      let w = 0;
      for (let i = 0; i < sl.length; i++) {
        const s = sl[i];
        if (s.update && s.update(dt)) { sl[w++] = s; continue; }
        if (s.mesh) rt.three.scene.remove(s.mesh);
        if (s.dispose) s.dispose();
      }
      sl.length = w;
    }
    if (rt.three.ink && rt.three.ink.update) rt.three.ink.update(dt);
    if (rt.three.paper) rt.three.paper.update(dt);
    if (rt.three.traces) rt.three.traces.update(dt);
    if (rt.three.lights) rt.three.lights.update(dt);
    const _vfxDt = (rt.S && rt.S.paused === 'bossIntro') ? real : ((rt.S && (rt.S.bossFinishT || 0) > 0) ? Math.max(dt, real * 0.5) : dt);
    if (rt.three.vfx3d) {
      const wardActive = !!(rt.S && rt.S.playing && (((rt.S.wardHp || 0) > 0) || (rt.relicOn(rt.save, 'mirror') && !rt.S.mirrorUsed)));
      if (rt.S && rt.S.hero) {
        const isManryun = !!(rt.S.evo && rt.S.evo.manryun);
        rt.three.vfx3d.syncWardDome(rt.S.hero.x, rt.S.hero.z, wardActive, { colorHex: isManryun ? 0x52f0c8 : 0x52c8ff });
        const _frBuf = rt.S._footRingBuf || (rt.S._footRingBuf = { progress: 1, low: false, reducedMotion: false });
        const _frState = computeHeroFootRingState(rt.S, !!(rt.reducedMotion && rt.reducedMotion()), _frBuf);
        const _fhx = rt.three.heroSpr ? rt.three.heroSpr.position.x : rt.S.hero.x;
        const _fhz = rt.three.heroSpr ? rt.three.heroSpr.position.z : rt.S.hero.z;
        if (rt.three.vfx3d.syncHeroFootRing) rt.three.vfx3d.syncHeroFootRing(_fhx, _fhz, _frState, _vfxDt, !!(rt.S.playing && !rt.S.heroDying));
      } else {
        rt.three.vfx3d.syncWardDome(0, 0, false);
        if (rt.three.vfx3d.syncHeroFootRing) rt.three.vfx3d.syncHeroFootRing(0, 0, null, _vfxDt, false);
      }
      rt.three.vfx3d.syncGroundZones(rt.S && rt.S.clouds, rt.S && rt.S.susalPools, _vfxDt, rt.S && rt.S.inkSteps);
      if (rt.three.vfx3d.syncEliteGimmicks) rt.three.vfx3d.syncEliteGimmicks(rt.S && rt.S.zombies, rt.CFG, _vfxDt);
      rt.three.vfx3d.update(_vfxDt);
    }
    /* v595: dead quarks/shaderFx3d/vfxLab frame ticks retired; SimanVfx3D owns all 3D combat VFX */
    /* v0.40 4단계: 초점 거리 = 주인공 가슴. 디오라마의 접사 초점 밴드가 주인공에 고정된다. */
    try {
      const dp = rt.dofPassOf();
      if (dp && rt.three.camera) {
        const hx = rt.S && rt.S.hero ? rt.S.hero.x : 0, hz = rt.S && rt.S.hero ? rt.S.hero.z : 0;
        dp.setFocus(rt.focusDistance(rt.three.camera, hx, 1.05, hz));
      }
    } catch (e) { /* non-fatal fallback */ }
    /* v0.40 5단계: 접힘 스프링 대상(부적·결계·카드) 적분 */
    try { rt.tickFolds(dt); } catch (e) { /* non-fatal fallback */ }
    if (rt.three.inkUniforms && rt.S && rt.S.hero) rt.three.inkUniforms.uHeroPos.value.set(rt.S.hero.x, 0, rt.S.hero.z);
    tickSceneryLightsAndGlows(dt);
    if (rt.three.inkUniforms && rt.three.inkUniforms.uCrackHeatAmt && rt.three.inkUniforms.uCrackHeatAmt.value > 0.002) {
      rt.three.inkUniforms.uCrackHeatAmt.value *= Math.exp(-dt * 1.45);
      if (rt.three.inkUniforms.uCrackHeatAmt.value < 0.002) rt.three.inkUniforms.uCrackHeatAmt.value = 0;
    }
    /* v0.39: 그림자 프러스텀을 그 프레임의 카메라 가시 바닥에 맞춘다(텍셀 스냅 포함). */
    if (rt.S && rt.S.hero && rt.S.playing) {
      const radius = rt.ringR();
      const aa = rt.arenaActive();
      const zs = rt.S.zombies;
      for (let i = 0; i < zs.length; i++) {
        const enemy = zs[i];
        if (enemy.alive && enemy.obj) enemy.obj.visible = !enemy.hidden && (aa || rt.dist(enemy, rt.S.hero) <= radius);
      }
      const lms = rt.livingMarks();
      for (let i = 0; i < lms.length; i++) {
        const spirit = lms[i];
        if (spirit.obj && spirit.target) spirit.obj.visible = !spirit.target.hidden && (aa || rt.dist(spirit.target, rt.S.hero) <= radius);
      }
    }
    rt.syncGroundEffects();
    if (rt.S && rt.S.boss && rt.S.boss.alive) {
      stepBossPoiseRegen(rt.S.boss, rt.S.elapsed || 0, dt);
    }
    rt.bossFx.syncGround3D(
      rt.S && rt.S.boss,
      rt.S && rt.S.hazards,
      (rt.S && rt.S.elapsed) || 0,
      dt,
      ((rt.CFG.bossPat || {}).slam || {}).r || 3.2,
      rt.S && rt.S.cursedWards,
      rt.S && rt.S.hero,
      rt.S && rt.S.arena && rt.S.arena.shrink && rt.S.arena.shrink.pillars,
      { bossPat: rt.CFG && rt.CFG.bossPat, reducedMotion: !!(rt.reducedMotion && rt.reducedMotion()) }
    );
    if (rt.three.river && typeof rt.three.river.update === 'function') rt.three.river.update(dt, rt.S && rt.S.hero);
    if (rt.three.terrain3d && typeof rt.three.terrain3d.update === 'function') rt.three.terrain3d.update(dt);
     rt.fitShadowFrustum();
    tickShadowCadence();
    if (rt.three.bloom && rt.three.bloom.render) rt.three.bloom.render(dt);
    else rt.three.renderer.render(rt.three.scene, rt.three.camera);
    if (rt.three.cleaveFlameHud && rt.S && rt.S.playing) {
      rt.three.cleaveFlameHud.snapshot(rt.three.renderer, $('chargeWrap'));
    }
    rt.updateMarks();
    drawSightFog();
  }
  if (rt.three && rt.S) stepBossPhaseAtmo(rt.three, rt.S, real, rt.THREE);
  if (rt.audio) rt.audio.tick(rt.CFG.bpm);
}
function fpsReport() {
  const raw = rt.fps.samples.slice();
  const a = raw.filter(function (f) { return f >= 20 && f <= 144; });
  const use = a.length >= 10 ? a : raw;
  if (!use.length) return { avg: 0, min: 0, n: 0, rawN: raw.length, last: rt.fps.last };
  let s = 0, m = use[0];
  for (let i = 0; i < use.length; i++) { s += use[i]; if (use[i] < m) m = use[i]; }
  return { avg: s / use.length, min: m, n: use.length, rawN: raw.length, last: rt.fps.last };
}

function perfBudget() {
  const f = fpsReport();
  const info = (rt.three && rt.three.renderer && rt.three.renderer.info) ? rt.three.renderer.info : null;
  const r = info ? info.render : null;
  const m = info ? info.memory : null;
  return {
    fpsAvg: +((f.avg || 0).toFixed(1)),
    fpsMin: +((f.min || 0).toFixed(1)),
    calls: r ? r.calls : 0,
    triangles: r ? r.triangles : 0,
    textures: m ? m.textures : 0,
    geometries: m ? m.geometries : 0,
    dpr: (rt.three && rt.three.dprNow) || 1,
    fxQ: rt.fxQ || 'normal',
    zombies: (rt.S && rt.S.zombies) ? rt.S.zombies.length : 0
  };
}
if (typeof window !== 'undefined') window.__simanPerfBudget = perfBudget;

  return { applyCameraLens, applyFxinkAtmo, applyStageAtmo, camDist, drawSightFog, fpsReport, loop, onResize, perfBudget, viewSpanFor };
}
