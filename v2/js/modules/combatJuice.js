import { triggerBossZoomPunch } from './bossCombatP1.js?v=v630';
/* v2/js/modules/combatJuice.js — 심안: 묵검 v390 공용 전투 타격감·씬 정리 헬퍼 모듈 */

export function devWarn(tag, err) {
  if (typeof location !== 'undefined' && /dev=1/.test(location.search) && typeof console !== 'undefined' && console.warn) {
    console.warn(tag, err);
  }
}

export function createPlayAudio(rt) {
  return function playAudio(method, a, b, c, d) {
    const fn = rt.audio && rt.audio[method];
    if (!fn) return;
    const n = arguments.length;
    if (n <= 1) fn.call(rt.audio);
    else if (n === 2) fn.call(rt.audio, a);
    else if (n === 3) fn.call(rt.audio, a, b);
    else if (n === 4) fn.call(rt.audio, a, b, c);
    else fn.call(rt.audio, a, b, c, d);
  };
}

export function createCombatJuice(rt) {
  const playAudio = createPlayAudio(rt);

  function addShake(val) {
    if (!rt.S || !(val > 0)) return;
    const cur = rt.S.shake || 0;
    rt.S.shake = Math.min(1.0, Math.max(cur, val) + Math.min(cur, val) * 0.35);
  }

  function addDirRecoil(dx, dz, amp, dur) {
    if (!rt.S || (rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) return;
    const len = Math.hypot(dx || 0, dz || 0);
    if (len < 1e-4) return;
    const d = dur > 0 ? dur : 0.14;
    const buf = rt.S._recoilBuf || (rt.S._recoilBuf = { x: 0, z: 0, amp: 0, t: 0, dur: 0.14 });
    buf.x = dx / len; buf.z = dz / len; buf.amp = amp || 0.2; buf.t = d; buf.dur = d;
    rt.S.recoil = buf;
  }

  function addDirCamPunch(dx, dz, amp, dur, zoomAmt) {
    if (!rt.S) return;
    const len = Math.hypot(dx || 0, dz || 0);
    const reduced = !!(rt.a11yShake && rt.a11yShake()) || !!(rt.reducedMotion && rt.reducedMotion());
    if (len >= 1e-4) {
      const d = dur > 0 ? dur : 0.14;
      const buf = rt.S._recoilBuf || (rt.S._recoilBuf = { x: 0, z: 0, amp: 0, t: 0, dur: 0.14 });
      buf.x = -(dx / len);
      buf.z = -(dz / len);
      buf.amp = (amp || 0.24) * (reduced ? 0.2 : 1.0);
      buf.t = d;
      buf.dur = d;
      rt.S.recoil = buf;
    }
    if (zoomAmt > 0) triggerBossZoomPunch(rt.S, zoomAmt, reduced);
  }

  function addGoldEdge(val) {
    if (rt.S) rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, val);
  }

  function addCamPunch(val) {
    if (rt.S && val > 0) {
      rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, val));
      if (val >= 2.2 && rt.three && rt.three.bloom && rt.three.bloom.pulseChromatic) {
        rt.three.bloom.pulseChromatic(Math.min(1.0, val / 4.2));
      }
    }
  }

  /* WCAG 2.3.1: 초당 3회 이하 플래시 상한(최소 0.34초 간격) */
  function triggerSafeImpactFrame(dur) {
    if (!rt.S || (rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) return;
    const now = rt.S.elapsed || 0;
    if (now - (rt.S._lastFlashT || -9) < 0.34) return;
    rt.S._lastFlashT = now;
    rt.S._impactDur = Math.min(0.085, Math.max(0.05, dur || 0.06));
    rt.S.impactFrameT = Math.max(rt.S.impactFrameT || 0, rt.S._impactDur);
  }

  function removeSceneObj(obj) {
    if (!obj) return;
    if (rt.art && rt.art.disposeChar) rt.art.disposeChar(obj);
    if (rt.three && rt.three.scene) rt.three.scene.remove(obj);
  }

  function detachSceneObj(holder, key) {
    const k = key || 'obj';
    if (holder && holder[k]) {
      removeSceneObj(holder[k]);
      holder[k] = null;
    }
  }

  return {
    playAudio,
    addShake,
    addDirRecoil,
    addDirCamPunch,
    addGoldEdge,
    addCamPunch,
    triggerSafeImpactFrame,
    removeSceneObj,
    detachSceneObj
  };
}
