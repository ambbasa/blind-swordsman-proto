/* v2/js/lobbyPreview3d.js — v341 상용 스튜디오 3D 로비 쇼케이스 (PMREM HDR 반사 · 석조 좌대 · GLSL 후광 안개 · 3D 곡면 낙엽) */
import * as THREE from 'three';
import { preloadHeroGlb, makeHeroGlb, applyHeroGlbCloak, applyHeroGlbSwordTrail, tickHeroGlbSway } from './glbhero.js?v=v701';
import { buildHeroCosmeticRig, tickHeroCosmeticRig } from './inkhero3d.js?v=v701';
import { preloadMonsterGlb, makeBossGlb } from './glbboss.js?v=v701';
import { tickWeaponFx3D } from './weapons3d.js?v=v701';
import { getMetalStudioEnv } from './modules/metalStudioEnv.js';
import { fadeOutOtherActions } from './modules/soulslikeMotionAuto.js?v=v701';

let renderer = null;
let currentCanvas = null;
let currentMode = 'lobby';
let scene = null;
let camera = null;
let hero = null;
let envTex = null;
let rafId = 0;
let active = false;
let yaw = 0.28;
let dragging = false;
let lastX = 0;
let lastT = 0;
let pendingCloak = null;
let pendingForge = 0;
let pendingSwordHex = null;
let pendingCoreHex = null;
let pendingHotHex = null;
let lobbyT = 0;
let mistMat = null;
let ringMat = null;
let leaves = [];

function bindStudioEnv(root, tex) {
  if (!root || !tex) return;
  root.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (!m || (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial)) continue;
      if (!m.envMap) {
        m.envMap = tex;
        m.envMapIntensity = m.metalness > 0.5 ? 1.35 : 0.72;
        m.needsUpdate = true;
      }
    }
  });
}

function makeContactShadowTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 60);
  gr.addColorStop(0.0, 'rgba(4,4,7,0.78)');
  gr.addColorStop(0.45, 'rgba(4,4,7,0.38)');
  gr.addColorStop(0.80, 'rgba(4,4,7,0.08)');
  gr.addColorStop(1.0, 'rgba(4,4,7,0.0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeCurvedLeafGeo() {
  const geo = new THREE.PlaneGeometry(0.11, 0.22, 2, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const yn = (y + 0.11) / 0.22; // 0..1
    const pinch = Math.sin(yn * Math.PI);
    const camber = Math.sin(yn * Math.PI) * 0.026 - Math.abs(x) * 0.18;
    pos.setXYZ(i, x * (0.18 + 0.92 * pinch), y, camber);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildStudioStage(sc, tex) {
  /* v672: 단순 민트 Torus 대신 수묵·청옥 지면 진법 셰이더 링으로 배경 석판과 자연스럽게 통합 */
  const ringGeo = new THREE.PlaneGeometry(2.35, 2.35);
  ringGeo.rotateX(-Math.PI / 2);
  ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uT;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
      '  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }',
      'void main(){',
      '  vec2 p = (vUv - 0.5) * 2.0;',
      '  float r = length(p);',
      '  float ang = atan(p.y, p.x);',
      '  float brush = noise(vec2(ang * 3.5 + uT * 0.12, r * 7.0)) * 0.55 + noise(vec2(ang * 9.0 - uT * 0.08, r * 14.0)) * 0.45;',
      '  float outerBand = exp(-pow((r - 0.78) * 22.0, 2.0)) * (0.45 + 0.55 * brush);',
      '  float innerBand = exp(-pow((r - 0.64) * 32.0, 2.0)) * (0.30 + 0.70 * sin(ang * 4.0 + uT * 0.25) * 0.5 + 0.35);',
      '  float inkHalo = exp(-pow((r - 0.74) * 9.0, 2.0)) * 0.24 * brush;',
      '  float mask = (1.0 - smoothstep(0.86, 1.0, r)) * smoothstep(0.38, 0.56, r);',
      '  vec3 jade = vec3(0.36, 0.84, 0.74);',
      '  vec3 gold = vec3(0.86, 0.74, 0.46);',
      '  vec3 col = mix(vec3(0.06, 0.09, 0.11), mix(jade, gold, smoothstep(0.55, 0.9, brush)), clamp(outerBand + innerBand, 0.0, 1.0));',
      '  float alpha = clamp((outerBand * 0.42 + innerBand * 0.22 + inkHalo) * mask, 0.0, 0.55);',
      '  gl_FragColor = vec4(col, alpha);',
      '}'
    ].join('\n')
  });
  const trim = new THREE.Mesh(ringGeo, ringMat);
  trim.position.y = 0.008;
  trim.renderOrder = 2;
  sc.add(trim);

  /* 2) 발밑 부드러운 가우시안 접지 그림자 */
  const shGeo = new THREE.PlaneGeometry(1.75, 1.75);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({
    map: makeContactShadowTex(), transparent: true, depthWrite: false, opacity: 0.92
  });
  const sh = new THREE.Mesh(shGeo, shMat);
  sh.position.y = 0.004;
  sh.renderOrder = 1;
  sc.add(sh);

  /* 3) 경계선이 전혀 없는 GLSL 가우시안 수묵 후광 안개 (실루엣 분리용) */
  mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uT;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
      '  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }',
      'void main(){',
      '  vec2 d = (vUv - vec2(0.5, 0.48)) * vec2(1.9, 1.55);',
      '  float r2 = dot(d, d);',
      '  float halo = exp(-r2 * 4.4);',
      '  float w = 0.55 * noise(vUv * 3.4 + vec2(uT * 0.08, -uT * 0.05)) + 0.45 * noise(vUv * 6.8 - vec2(uT * 0.06, 0.0));',
      '  float a = halo * (0.20 + 0.14 * w) * (1.0 - smoothstep(0.28, 1.0, r2));',
      '  vec3 col = mix(vec3(0.14, 0.24, 0.28), vec3(0.86, 0.78, 0.62), halo * 0.62);',
      '  gl_FragColor = vec4(col, a);',
      '}'
    ].join('\n')
  });
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), mistMat);
  mist.position.set(0, 1.25, -1.65);
  mist.renderOrder = 0;
  sc.add(mist);

  /* 4) 실제 곡면 3D 낙엽 7매 (3d-falling-leaves 기반 독립 텀블 + 연동 횡이동) */
  const lGeo = makeCurvedLeafGeo();
  const lColors = [0x9e3628, 0xc25432, 0xb88642, 0x7c2c24];
  leaves = [];
  for (let i = 0; i < 7; i++) {
    const lm = new THREE.MeshStandardMaterial({
      color: lColors[i % lColors.length], roughness: 0.62, metalness: 0.05,
      side: THREE.DoubleSide, envMap: tex, envMapIntensity: 0.6
    });
    const m = new THREE.Mesh(lGeo, lm);
    const l = {
      mesh: m,
      x: (Math.random() - 0.5) * 3.0,
      y: 0.2 + Math.random() * 2.5,
      z: (i < 2 ? 0.85 : -0.75) + (Math.random() - 0.5) * 0.6,
      vy: 0.22 + Math.random() * 0.14,
      omega: 1.5 + Math.random() * 1.4,
      slip: 0.28 + Math.random() * 0.20,
      phase: Math.random() * Math.PI * 2,
      spinY: (Math.random() - 0.5) * 1.8
    };
    m.position.set(l.x, l.y, l.z);
    sc.add(m);
    leaves.push(l);
  }
}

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
  } catch (_) { /* non-fatal fallback */ }
}

function syncLobbyCosmeticRig(parentGroup, cloakId, forgeLv) {
  if (!parentGroup) return;
  const old = parentGroup.userData && parentGroup.userData.cosmeticRig;
  if (old) {
    if (old.parent) old.parent.remove(old);
    old.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); });
        else o.material.dispose();
      }
    });
    parentGroup.userData.cosmeticRig = null;
  }
  const rig = buildHeroCosmeticRig(cloakId || 'ink', forgeLv || 0);
  if (rig) {
    parentGroup.add(rig);
    parentGroup.userData.cosmeticRig = rig;
  }
}

export function syncLobby3dStyle(cloakProf, forgeLv, swordHex, coreHex, hotHex) {
  const prevCloakId = pendingCloak && pendingCloak.id;
  const prevCore = pendingCoreHex;
  const prevSword = pendingSwordHex;
  pendingCloak = cloakProf || pendingCloak;
  if (forgeLv != null) pendingForge = forgeLv;
  if (swordHex !== undefined) pendingSwordHex = swordHex;
  if (coreHex !== undefined) pendingCoreHex = coreHex;
  if (hotHex !== undefined) pendingHotHex = hotHex;
  const changed = !!(hero && (
    (cloakProf && cloakProf.id !== prevCloakId) ||
    (coreHex !== undefined && coreHex !== prevCore) ||
    (swordHex !== undefined && swordHex !== prevSword)
  ));
  if (hero && pendingCloak) {
    applyHeroGlbCloak(hero, pendingCloak, pendingForge);
    syncLobbyCosmeticRig(hero.fit, pendingCloak.id || 'ink', pendingForge);
  }
  if (hero && (pendingSwordHex !== undefined || pendingCoreHex !== null)) {
    const glowHex = pendingCoreHex != null ? pendingCoreHex : pendingSwordHex;
    applyHeroGlbSwordTrail(hero, glowHex, pendingCoreHex, pendingHotHex);
  }
  if (hero && envTex) bindStudioEnv(hero.fit, envTex);
  if (changed) triggerLobbyFlourish();
}

export function stopLobby3d() {
  active = false;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

export function releaseLobby3dContext() {
  stopLobby3d();
  if (renderer) {
    try { if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss(); } catch (e) { console.warn('[lobbyPreview3d] forceContextLoss', e); }
    try { if (typeof renderer.dispose === 'function') renderer.dispose(); } catch (e) { console.warn('[lobbyPreview3d] dispose', e); }
    renderer = null;
    envTex = null;
    currentCanvas = null;
  }
  if (typeof cRenderer !== 'undefined' && cRenderer) {
    try { if (typeof cRenderer.forceContextLoss === 'function') cRenderer.forceContextLoss(); } catch (e) { console.warn('[lobbyPreview3d] cForceContextLoss', e); }
    try { if (typeof cRenderer.dispose === 'function') cRenderer.dispose(); } catch (e) { console.warn('[lobbyPreview3d] cDispose', e); }
    cRenderer = null;
  }
}

function applyCameraPreset(mode) {
  if (!camera) return;
  if (mode === 'cosmetic') {
    camera.fov = 35;
    camera.position.set(0.08, 1.34, 4.35);
    camera.lookAt(0, 1.02, 0);
  } else {
    camera.fov = 38;
    camera.position.set(0.18, 1.32, 4.95);
    camera.lookAt(0, 0.82, 0);
  }
  camera.updateProjectionMatrix();
}

export function startLobby3d(canvas, cloakProf, forgeLv, opts) {
  if (!canvas) return Promise.resolve(false);
  const nextMode = (opts && opts.mode) || 'lobby';
  syncLobby3dStyle(cloakProf, forgeLv);
  active = true;
  currentMode = nextMode;

  if (renderer && currentCanvas !== canvas) {
    try { renderer.dispose(); } catch (e) { console.warn('[lobbyPreview3d] dispose', e); }
    renderer = null;
    envTex = null;
  }

  if (!renderer) {
    currentCanvas = canvas;
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if (!scene) {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
      scene.add(new THREE.AmbientLight(0x262c38, 0.28));
      const key = new THREE.DirectionalLight(0xffedd2, 2.15);
      key.position.set(2.4, 3.6, 3.2);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x7c98b8, 0.40);
      fill.position.set(-3.0, 2.0, 1.6);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0xd8eaff, 1.65);
      rim.position.set(-1.3, 2.7, -3.1);
      scene.add(rim);
      envTex = getMetalStudioEnv(renderer);
      if (envTex) scene.environment = envTex;
      buildStudioStage(scene, envTex);
    } else {
      envTex = getMetalStudioEnv(renderer);
      if (envTex) scene.environment = envTex;
    }
    applyCameraPreset(nextMode);



    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* non-fatal fallback */ }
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
      hero = makeHeroGlb(2.25, { preview: true });
      if (!hero) return false;
      scene.add(hero.fit);
    }
    if (pendingCloak) {
      applyHeroGlbCloak(hero, pendingCloak, pendingForge);
      if (pendingSwordHex !== undefined || pendingCoreHex !== null) applyHeroGlbSwordTrail(hero, pendingCoreHex != null ? pendingCoreHex : pendingSwordHex, pendingCoreHex, pendingHotHex);
      syncLobbyCosmeticRig(hero.fit, pendingCloak.id || 'ink', pendingForge);
    }
    if (envTex) bindStudioEnv(hero.fit, envTex);
    applyCameraPreset(nextMode);
    resize();
    lastT = performance.now();
    if (!rafId) {
      const loop = function (now) {
        if (!active) { rafId = 0; return; }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
        lastT = now;
        lobbyT += dt;
        if (!dragging) yaw += dt * 0.24;
        if (hero) {
          hero.fit.rotation.y = yaw;
          hero.mixer.update(dt);
          tickHeroGlbSway(hero, dt, false);
          if (hero.weaponFx) tickWeaponFx3D(hero.weaponFx, dt);
          tickHeroCosmeticRig(hero.fit, lobbyT);
        }
        const baseY = currentMode === 'cosmetic' ? 1.34 : 1.32;
        const lookY = currentMode === 'cosmetic' ? 1.02 : 0.82;
        camera.position.y = baseY + Math.sin(lobbyT * 0.95) * 0.022;
        camera.lookAt(0, lookY, 0);
        if (mistMat) mistMat.uniforms.uT.value = lobbyT;
        if (ringMat) ringMat.uniforms.uT.value = lobbyT;
        for (let i = 0; i < leaves.length; i++) {
          const l = leaves[i];
          l.y -= l.vy * dt;
          const ang = lobbyT * l.omega + l.phase;
          const drift = -(l.slip / l.omega) * Math.cos(ang);
          l.mesh.position.set(l.x + drift, l.y, l.z);
          l.mesh.rotation.set(Math.sin(ang) * 0.85, lobbyT * l.spinY + l.phase, Math.cos(ang * 0.7) * 0.65);
          if (l.y < -0.15) {
            l.y = 2.75 + Math.random() * 0.35;
            l.x = (Math.random() - 0.5) * 3.0;
          }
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
    }
  });
  fadeOutOtherActions(cModel.actions, pickedAction, 0.16);
  return pick;
}

export function startCodex3d(canvas, species) {
  if (!canvas) return Promise.resolve(false);
  const sp = species || 'boss';
  cActive = true;
  if (!cRenderer || cCanvas !== canvas) {
    if (cRenderer) { try { cRenderer.dispose(); } catch (_) { /* non-fatal fallback */ } }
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
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* non-fatal fallback */ }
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
    const isBossM = /^boss|_boss$|^dungeon_/.test(sp);
    const isImugi = (sp === 'imugi_king_boss' || sp === 'boss_act4');
    const codexH = isImugi ? 1.85 : (isBossM ? 2.35 : 2.15);
    cCamera.position.set(0, isImugi ? 1.68 : 1.45, isImugi ? 6.6 : 5.4);
    cCamera.lookAt(0, isImugi ? 1.38 : 1.15, 0);
    cModel = sp === 'hero' ? makeHeroGlb(2.2, { preview: true }) : makeBossGlb(codexH, sp);
    if (!cModel) return false;
    cRoot = cModel.fit || cModel.root;
    cAnimIdx = 0;
    cYaw = sp === 'hero' ? (Math.PI + 0.28) : 0.35;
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
