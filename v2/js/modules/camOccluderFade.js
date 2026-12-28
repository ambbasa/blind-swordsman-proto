/* v2/js/modules/camOccluderFade.js — 카메라-영웅 시야 장애물 자동 반투명화 + 컷신 비선형 카메라 인계
 * - Zero-GC 핫루프: 모듈 스코프 숫자 연산만 사용(new THREE.Vector3 금지)
 * - 뱀서류 맞춤: 영웅 중심뿐 아니라 주변 2.5m 안전지대를 가리는 높이>=2.2m 프롭까지 부드럽게 페이드
 */
export function createCamOccluderFade(rt) {
  const FADE_OPACITY = 0.26;
  const HERO_SAFETY_R = 2.5;
  const MIN_OCCLUDER_H = 2.2;
  const FADE_RATE = 12.0;

  let cachedGroup = null;
  let candidates = [];
  let clonedMats = [];

  let _zeroScale = null;
  /* v652: 인스턴스로 묶인 반복 프롭 — 페이드가 필요한 동안에만 해당 인스턴스를 숨기고(0 스케일)
     같은 위치의 개별 메시를 붙여 투명도를 바꾼다. 페이드가 끝나면 인스턴스를 되돌린다. */
  function extractInstances(entry) {
    const ref = entry.node.userData && entry.node.userData._instFade;
    if (!ref || ref.extracted) return;
    ref.extracted = [];
    for (let i = 0; i < ref.entries.length; i++) {
      const e = ref.entries[i];
      const base = e.im.userData._instBase && e.im.userData._instBase[e.index];
      if (!base) continue;
      if (!_zeroScale) _zeroScale = base.clone();
      const ze = _zeroScale.elements;
      for (let zi = 0; zi < 15; zi++) ze[zi] = 0;
      ze[15] = 1;
      e.im.setMatrixAt(e.index, _zeroScale);
      e.im.instanceMatrix.needsUpdate = true;
      const m = new e.mesh.constructor(e.mesh.geometry, e.mesh.material);
      m.name = e.mesh.name;
      m.castShadow = e.im.castShadow;
      m.receiveShadow = e.im.receiveShadow;
      m.matrixAutoUpdate = false;
      m.matrix.copy(base);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      e.im.parent.add(m);
      ref.extracted.push({ e, base, mesh: m });
    }
  }

  function restoreInstances(node) {
    const ref = node && node.userData && node.userData._instFade;
    if (!ref || !ref.extracted) return;
    for (let i = 0; i < ref.extracted.length; i++) {
      const x = ref.extracted[i];
      x.e.im.setMatrixAt(x.e.index, x.base);
      x.e.im.instanceMatrix.needsUpdate = true;
      if (x.mesh.parent) x.mesh.parent.remove(x.mesh);
    }
    ref.extracted = null;
  }

  function ensureClonedMats(entry) {
    if (entry.ready) return;
    if (entry.node.userData && entry.node.userData._instFade) extractInstances(entry);
    entry.ready = true;
    const list = [];
    const visit = function (o) {
      if (!o || !o.isMesh || !o.material) return;
      const srcList = Array.isArray(o.material) ? o.material : [o.material];
      const nextList = new Array(srcList.length);
      for (let i = 0; i < srcList.length; i++) {
        const m = srcList[i];
        if (!m || typeof m.clone !== 'function') {
          nextList[i] = m;
          continue;
        }
        const cm = m.clone();
        const origOpacity = (m.opacity != null) ? m.opacity : 1;
        const origTransparent = !!m.transparent;
        const origDepthWrite = (m.depthWrite != null) ? m.depthWrite : true;
        list.push({ mat: cm, origOpacity: origOpacity, origTransparent: origTransparent, origDepthWrite: origDepthWrite });
        clonedMats.push(cm);
        nextList[i] = cm;
      }
      o.material = Array.isArray(o.material) ? nextList : nextList[0];
    };
    entry.node.traverse(visit);
    const ref = entry.node.userData && entry.node.userData._instFade;
    if (ref && ref.extracted) for (let xi = 0; xi < ref.extracted.length; xi++) visit(ref.extracted[xi].mesh);
    entry.mats = list;
  }

  function rebuildCandidates(group) {
    reset();
    cachedGroup = group || null;
    if (!group || !group.children) return;
    for (let i = 0; i < group.children.length; i++) {
      const ch = group.children[i];
      if (!ch || !ch.userData || !ch.userData._occluder) continue;
      const meta = ch.userData._occluder;
      if ((meta.h || 0) < MIN_OCCLUDER_H) continue;
      candidates.push({
        node: ch,
        x: meta.x || ch.position.x || 0,
        z: meta.z || ch.position.z || 0,
        r: Math.max(1.1, meta.r || 1.4),
        h: meta.h || MIN_OCCLUDER_H,
        alpha: 1.0,
        ready: false,
        mats: null
      });
    }
  }

  function reset() {
    for (let i = 0; i < candidates.length; i++) restoreInstances(candidates[i].node);
    for (let i = 0; i < clonedMats.length; i++) {
      const m = clonedMats[i];
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    clonedMats.length = 0;
    candidates.length = 0;
    cachedGroup = null;
  }

  function stepOccluderFade(dt) {
    if (!rt || !rt.S || !rt.S.playing || !rt.S.hero || !rt.three || !rt.three.camera) return;
    const arena = rt.three.chunks && rt.three.chunks.arena;
    const grp = arena && arena.group;
    if (!grp) {
      if (cachedGroup) reset();
      return;
    }
    if (grp !== cachedGroup || (grp.children && candidates.length === 0 && grp.children.length > 0)) {
      let hasTagged = false;
      for (let i = 0; i < grp.children.length; i++) {
        if (grp.children[i] && grp.children[i].userData && grp.children[i].userData._occluder) {
          hasTagged = true;
          break;
        }
      }
      if (grp !== cachedGroup || hasTagged) rebuildCandidates(grp);
    }
    if (!candidates.length) return;

    const cam = rt.three.camera.position;
    const hx = rt.S.hero.x || 0;
    const hz = rt.S.hero.z || 0;
    const dx = hx - cam.x;
    const dz = hz - cam.z;
    const segLenSq = dx * dx + dz * dz;
    if (segLenSq < 0.25) return;
    const invSeg = 1.0 / segLenSq;
    const stepK = 1.0 - Math.exp(-FADE_RATE * Math.min(0.08, Math.max(0.001, dt || 0.016)));

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const px = c.x - cam.x;
      const pz = c.z - cam.z;
      const t = (px * dx + pz * dz) * invSeg;
      let occluded = false;
      /* 카메라와 영웅 사이 구간(0.05..1.05)에 있는 높은 프롭만 검사 */
      if (t > 0.05 && t < 1.05) {
        const projX = cam.x + dx * t;
        const projZ = cam.z + dz * t;
        const ox = c.x - projX;
        const oz = c.z - projZ;
        const hitR = c.r + HERO_SAFETY_R * Math.max(0.35, t);
        if ((ox * ox + oz * oz) < (hitR * hitR)) occluded = true;
      }
      const target = occluded ? FADE_OPACITY : 1.0;
      if (Math.abs(c.alpha - target) < 0.005) {
        if (target >= 0.999 && c.alpha !== 1.0) {
          c.alpha = 1.0;
          applyEntryAlpha(c, 1.0);
          restoreInstances(c.node);
          c.ready = false;
        }
        continue;
      }
      if (occluded && !c.ready) ensureClonedMats(c);
      if (!c.ready) continue;
      c.alpha += (target - c.alpha) * stepK;
      if (Math.abs(c.alpha - target) < 0.008) c.alpha = target;
      applyEntryAlpha(c, c.alpha);
    }
  }

  function applyEntryAlpha(entry, alpha) {
    if (!entry.mats) return;
    const faded = alpha < 0.995;
    for (let j = 0; j < entry.mats.length; j++) {
      const rec = entry.mats[j];
      const m = rec.mat;
      if (!m) continue;
      m.opacity = rec.origOpacity * alpha;
      m.transparent = faded ? true : rec.origTransparent;
      m.depthWrite = faded ? false : rec.origDepthWrite;
    }
  }

  function beginCamHandoff(dur) {
    if (!rt || !rt.S || !rt.three || !rt.three.camera) return;
    if (rt.reducedMotion && rt.reducedMotion()) {
      rt.S.camHandoff = null;
      return;
    }
    const cam = rt.three.camera;
    const fx = (rt.S.focus && rt.S.focus.x != null) ? rt.S.focus.x : (rt.S.hero ? rt.S.hero.x : 0);
    const fz = (rt.S.focus && rt.S.focus.z != null) ? rt.S.focus.z : (rt.S.hero ? rt.S.hero.z : 0);
    rt.S.camHandoff = {
      t: 0,
      dur: Math.max(0.18, dur || 0.45),
      px: cam.position.x,
      py: cam.position.y,
      pz: cam.position.z,
      lx: fx,
      ly: (rt.CFG && rt.CFG.camLookY) || 0.8,
      lz: fz
    };
  }

  function applyCamHandoff(cam, tx, ty, tz, lx, ly, lz, dt) {
    const h = rt && rt.S && rt.S.camHandoff;
    if (!h || !cam) return false;
    const stepDt = Math.min(0.08, Math.max(0.001, dt || 0.016));
    h.t += stepDt;
    const u = Math.min(1, h.t / h.dur);
    /* 비선형 램프업: 시작 시 느리게 인계하고 후반에 빠르게 게임플레이 카메라로 합류 */
    const rate = 3.5 + 14.0 * u * u;
    const k = 1.0 - Math.exp(-rate * stepDt);
    h.px += (tx - h.px) * k;
    h.py += (ty - h.py) * k;
    h.pz += (tz - h.pz) * k;
    h.lx += (lx - h.lx) * k;
    h.ly += (ly - h.ly) * k;
    h.lz += (lz - h.lz) * k;
    if (u >= 1) {
      rt.S.camHandoff = null;
      cam.position.set(tx, ty, tz);
      cam.lookAt(lx, ly, lz);
      return true;
    }
    cam.position.set(h.px, h.py, h.pz);
    cam.lookAt(h.lx, h.ly, h.lz);
    return true;
  }

  return {
    stepOccluderFade: stepOccluderFade,
    resetOccluderFade: reset,
    beginCamHandoff: beginCamHandoff,
    applyCamHandoff: applyCamHandoff,
    _getCandidateCount: function () { return candidates.length; }
  };
}
