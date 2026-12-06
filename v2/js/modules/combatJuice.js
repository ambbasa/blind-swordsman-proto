/* v2/js/modules/combatJuice.js — 심안: 묵검 v390 공용 전투 타격감·씬 정리 헬퍼 모듈 */

export function devWarn(tag, err) {
  if (typeof location !== 'undefined' && /dev=1/.test(location.search) && typeof console !== 'undefined' && console.warn) {
    console.warn(tag, err);
  }
}

export function createPlayAudio(rt) {
  return function playAudio(method) {
    if (rt.audio && rt.audio[method]) {
      rt.audio[method].apply(rt.audio, Array.prototype.slice.call(arguments, 1));
    }
  };
}

export function createCombatJuice(rt) {
  const playAudio = createPlayAudio(rt);

  function addShake(val) {
    if (rt.S) rt.S.shake = Math.max(rt.S.shake || 0, val);
  }

  function addGoldEdge(val) {
    if (rt.S) rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, val);
  }

  function addCamPunch(val) {
    if (rt.S && val > 0) rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, val));
  }

  /* WCAG 2.3.1: 초당 3회 이하 플래시 상한(최소 0.34초 간격) */
  function triggerSafeImpactFrame(dur) {
    if (!rt.S || (rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) return;
    const now = rt.S.elapsed || 0;
    if (now - (rt.S._lastFlashT || -9) < 0.34) return;
    rt.S._lastFlashT = now;
    rt.S.impactFrameT = Math.max(rt.S.impactFrameT || 0, dur);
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
    addGoldEdge,
    addCamPunch,
    triggerSafeImpactFrame,
    removeSceneObj,
    detachSceneObj
  };
}
