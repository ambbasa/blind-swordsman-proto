/* v2/js/lobbyPreview3d.js — v0.85 로비·치장 화면 실시간 3D 주인공 미리보기 (M2M_Idle + 터치 회전 + 도포/검 강화 반영) */
import * as THREE from 'three';
import { preloadHeroGlb, makeHeroGlb, applyHeroGlbCloak, applyHeroGlbSwordTrail } from './glbhero.js?v=v340';
import { preloadMonsterGlb, makeBossGlb } from './glbboss.js?v=v340';
import { tickWeaponFx3D } from './weapons3d.js?v=v340';

let renderer = null;
let scene = null;
let camera = null;
let hero = null;
let rafId = 0;
let active = false;
let yaw = 0.28;
let dragging = false;
let lastX = 0;
let lastT = 0;
let pendingCloak = null;
let pendingForge = 0;

let pendingSwordHex = null;
let lobbyT = 0;
let skyRays = [];
let emberPts = null;
let emberVel = null;

function triggerLobbyFlourish() {
  if (!hero || !hero.actions) return;
  const act = hero.actions.slash || hero.actions.attack || hero.actions.dash;
  const idle = hero.actions.idle;
  if (!act || act === idle) return;
  try {
    act.reset();
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = false;
    act.fadeIn(0.08).play();
    if (idle) {
      const dur = (act.getClip && act.getClip().duration) || 0.55;
      setTimeout(function () {
        if (hero && hero.actions && hero.actions.idle) {
          hero.actions.idle.reset().fadeIn(0.22).play();
        }
      }, Math.max(250, Math.round(dur * 850)));
    }
  } catch (_) {}
}
export function syncLobby3dStyle(cloakProf, forgeLv, swordHex) {
  pendingCloak = cloakProf || pendingCloak;
  if (forgeLv != null) pendingForge = forgeLv;
  if (swordHex !== undefined) pendingSwordHex = swordHex;
  const changed = !!(hero && (cloakProf || swordHex !== undefined));
  if (hero && pendingCloak) applyHeroGlbCloak(hero, pendingCloak, pendingForge);
  if (hero && pendingSwordHex !== undefined) applyHeroGlbSwordTrail(hero, pendingSwordHex, null, null);
  if (changed) triggerLobbyFlourish();
}

export function stopLobby3d() {
  active = false;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

export function startLobby3d(canvas, cloakProf, forgeLv) {
  if (!canvas) return Promise.resolve(false);
  syncLobby3dStyle(cloakProf, forgeLv);
  active = true;

  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.10;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    camera.position.set(0, 1.36, 5.25);
    camera.lookAt(0, 1.16, 0);

    const amb = new THREE.AmbientLight(0xfff4e4, 0.56);
    scene.add(amb);
    const key = new THREE.DirectionalLight(0xfff0d8, 1.55);
    key.position.set(2.5, 4.2, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7ef2dc, 0.78);
    rim.position.set(-2.6, 2.5, -2.4);
    scene.add(rim);

    /* v340 Phase 6-2: 로비 상공 사선 빛줄기(3d-sky-rays) + 부유 금빛 불티 */
    const rayGeo = new THREE.PlaneGeometry(1.15, 5.8);
    skyRays = [];
    for (let ri = 0; ri < 3; ri++) {
      const rm = new THREE.MeshBasicMaterial({
        color: ri === 1 ? 0x7ef2dc : 0xffe4b0,
        transparent: true,
        opacity: ri === 1 ? 0.055 : 0.075,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const ray = new THREE.Mesh(rayGeo, rm);
      ray.position.set(-1.1 + ri * 1.15, 1.85, -1.55 - ri * 0.25);
      ray.rotation.z = -0.34;
      ray.userData = { baseOp: rm.opacity, phase: ri * 2.1 };
      scene.add(ray);
      skyRays.push(ray);
    }
    const eN = 18;
    const ePos = new Float32Array(eN * 3);
    emberVel = new Float32Array(eN * 2);
    for (let ei = 0; ei < eN; ei++) {
      ePos[ei * 3] = (Math.random() - 0.5) * 3.4;
      ePos[ei * 3 + 1] = Math.random() * 2.8;
      ePos[ei * 3 + 2] = (Math.random() - 0.5) * 2.0 - 0.3;
      emberVel[ei * 2] = 0.22 + Math.random() * 0.28;
      emberVel[ei * 2 + 1] = (Math.random() - 0.5) * 0.35;
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    const eMat = new THREE.PointsMaterial({
      color: 0xffd680, size: 0.065, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    emberPts = new THREE.Points(eGeo, eMat);
    scene.add(emberPts);

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      yaw += (e.clientX - lastX) * 0.014;
      lastX = e.clientX;
    });
    const endDrag = function () { dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(180, Math.round(r.width || 280));
    const h = Math.max(220, Math.round(r.height || 340));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const p = preloadHeroGlb();
  return Promise.resolve(p).then(function () {
    if (!active) return false;
    if (!hero) {
      hero = makeHeroGlb(2.25);
      if (!hero) return false;
      scene.add(hero.fit);
    }
    if (pendingCloak) applyHeroGlbCloak(hero, pendingCloak, pendingForge);
    resize();
    lastT = performance.now();
    if (!rafId) {
      const loop = function (now) {
        if (!active) { rafId = 0; return; }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
        lastT = now;
        lobbyT += dt;
        if (!dragging) yaw += dt * 0.32;
        if (hero) {
          hero.fit.rotation.y = yaw;
          hero.mixer.update(dt);
          if (hero.weaponFx) tickWeaponFx3D(hero.weaponFx, dt);
        }
        camera.position.y = 1.36 + Math.sin(lobbyT * 1.15) * 0.032;
        camera.lookAt(0, 1.16, 0);
        for (let ri = 0; ri < skyRays.length; ri++) {
          const ray = skyRays[ri];
          ray.material.opacity = ray.userData.baseOp * (0.78 + 0.28 * Math.sin(lobbyT * 0.9 + ray.userData.phase));
        }
        if (emberPts && emberVel) {
          const attr = emberPts.geometry.attributes.position;
          const arr = attr.array;
          for (let ei = 0; ei < attr.count; ei++) {
            arr[ei * 3 + 1] += emberVel[ei * 2] * dt;
            arr[ei * 3] += Math.sin(lobbyT * 1.4 + ei) * 0.14 * dt + emberVel[ei * 2 + 1] * dt * 0.25;
            if (arr[ei * 3 + 1] > 2.95) {
              arr[ei * 3 + 1] = 0.05;
              arr[ei * 3] = (Math.random() - 0.5) * 3.2;
            }
          }
          attr.needsUpdate = true;
        }
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }
    return true;
  }).catch(function () { return false; });
}


/* v1.00 도감 3D 턴테이블 뷰어 (심안 + 적 4종 · 터치 회전 · 모션 재생) */
let cRenderer = null, cScene = null, cCamera = null, cModel = null, cRoot = null;
let cRaf = 0, cActive = false, cYaw = 0.35, cDrag = false, cLastX = 0, cLastT = 0, cAnimIdx = 0;
let cCanvas = null;

export function stopCodex3d() {
  cActive = false;
  if (cRaf) { cancelAnimationFrame(cRaf); cRaf = 0; }
}

export function playCodexAnim3d(forceKey) {
  if (!cModel || !cModel.actions) return '';
  const order = ['idle', 'walk', 'attack', 'slam', 'cast', 'slash', 'hit', 'stagger', 'death'];
  const seen = new Set();
  const keys = [];
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    const a = cModel.actions[k];
    if (!a) continue;
    const clip = a.getClip ? a.getClip() : a;
    if (seen.has(clip)) continue;
    seen.add(clip);
    keys.push(k);
  }
  if (!keys.length) return '';
  let pick = '';
  if (forceKey && keys.indexOf(forceKey) >= 0) {
    cAnimIdx = keys.indexOf(forceKey);
    pick = forceKey;
  } else {
    cAnimIdx = (cAnimIdx + 1) % keys.length;
    pick = keys[cAnimIdx];
  }
  const pickedAction = cModel.actions[pick];
  const allSeen = new Set();
  Object.keys(cModel.actions).forEach(function (k) {
    const a = cModel.actions[k];
    if (!a || allSeen.has(a)) return;
    allSeen.add(a);
    if (a === pickedAction) {
      a.reset();
      a.enabled = true;
      a.setEffectiveTimeScale(1);
      a.setEffectiveWeight(1);
      if (pick === 'death') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      } else {
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = false;
      }
      a.fadeIn(0.16).play();
    } else {
      a.fadeOut(0.16);
    }
  });
  return pick;
}

export function startCodex3d(canvas, species) {
  if (!canvas) return Promise.resolve(false);
  const sp = species || 'boss';
  cActive = true;
  if (!cRenderer || cCanvas !== canvas) {
    if (cRenderer) { try { cRenderer.dispose(); } catch (_) {} }
    cCanvas = canvas;
    cRenderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    cRenderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    cRenderer.outputColorSpace = THREE.SRGBColorSpace;
    cScene = new THREE.Scene();
    cCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    cCamera.position.set(0, 1.45, 5.4);
    cCamera.lookAt(0, 1.15, 0);
    cScene.add(new THREE.AmbientLight(0xfff4e4, 0.72));
    const ck = new THREE.DirectionalLight(0xfff0d8, 1.35); ck.position.set(2.8, 4.2, 3.4); cScene.add(ck);
    const cr = new THREE.DirectionalLight(0xb8d4e8, 0.45); cr.position.set(-2.6, 2.4, -2.8); cScene.add(cr);
    canvas.addEventListener('pointerdown', function (e) {
      cDrag = true; cLastX = e.clientX;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!cDrag) return;
      cYaw += (e.clientX - cLastX) * 0.015;
      cLastX = e.clientX;
    });
    const endC = function () { cDrag = false; };
    canvas.addEventListener('pointerup', endC);
    canvas.addEventListener('pointercancel', endC);
  }
  const r = canvas.getBoundingClientRect();
  const cw = Math.max(200, Math.round(r.width || 280));
  const ch = Math.max(180, Math.round(r.height || 210));
  cRenderer.setSize(cw, ch, false);
  cCamera.aspect = cw / ch;
  cCamera.updateProjectionMatrix();

  const loader = sp === 'hero' ? preloadHeroGlb() : preloadMonsterGlb(sp);
  return Promise.resolve(loader).then(function () {
    if (!cActive) return false;
    if (cRoot) {
      cScene.remove(cRoot);
      cRoot.traverse(function (o) {
        if (o.isMesh) {
          if (o.geometry && !(o.userData && o.userData.sharedGeom)) o.geometry.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(function (m) { if (m && !(m.userData && m.userData._sharedOutlineMat) && m.dispose) m.dispose(); });
        }
      });
      cRoot = null; cModel = null;
    }
    const isBossM = /^boss|_boss$/.test(sp);
    const isImugi = (sp === 'imugi_king_boss' || sp === 'boss_act4');
    const codexH = isImugi ? 1.85 : (isBossM ? 2.35 : 2.15);
    cCamera.position.set(0, isImugi ? 1.68 : 1.45, isImugi ? 6.6 : 5.4);
    cCamera.lookAt(0, isImugi ? 1.38 : 1.15, 0);
    cModel = sp === 'hero' ? makeHeroGlb(2.2) : makeBossGlb(codexH, sp);
    if (!cModel) return false;
    cRoot = cModel.fit || cModel.root;
    cAnimIdx = 0;
    cYaw = 0.35;
    cScene.add(cRoot);
    cLastT = performance.now();
    if (!cRaf) {
      const loopC = function (now) {
        if (!cActive) { cRaf = 0; return; }
        const dt = Math.min(0.05, Math.max(0.001, (now - cLastT) / 1000));
        cLastT = now;
        if (!cDrag) cYaw += dt * 0.42;
        if (cRoot) cRoot.rotation.y = cYaw;
        if (cModel && cModel.mixer) cModel.mixer.update(dt);
        if (cModel && cModel.weaponFx) tickWeaponFx3D(cModel.weaponFx, dt);
        cRenderer.render(cScene, cCamera);
        cRaf = requestAnimationFrame(loopC);
      };
      cRaf = requestAnimationFrame(loopC);
    }
    return true;
  }).catch(function () { return false; });
}
