import { getActTheme3D } from './actTheme3d.js';
import { installStaticShadowCache } from './staticShadowCache.js?v=v687';
import { devWarn } from './combatJuice.js?v=v687';
import { installStudioPbrEnv, createStudioPostComposer } from './postfxStudio.js?v=v687';
import { createQuarksVfx } from './quarksVfx.js?v=v687';
import { createSkyRays } from './skyRays3d.js?v=v687';
import { tickDropModel, initDropModels } from './dropModels3d.js?v=v687';
/* v2/js/modules/world3d.js — 심안: 묵검 v1.26 Three.js 월드·그림자 프러스텀·청크·포스트패스 */

export function createWorld3d(rt) {
  const $ = rt.$;
  function createAtmosphericSkyMaterial(THREE, theme) {
    const th = theme || getActTheme3D(1);
    const md = th.moonDir || [-18, 28, 10];
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithCol: { value: new THREE.Color(th.skyZenithHex) },
        uHorizonCol: { value: new THREE.Color(th.skyHorizonHex) },
        uGroundCol: { value: new THREE.Color(th.hemiGroundHex) },
        uMoonCol: { value: new THREE.Color(th.skyGlowHex) },
        uMoonDir: { value: new THREE.Vector3(md[0], md[1], md[2]).normalize() }
      },
      vertexShader: [
        'varying vec3 vWorldDir;',
        'void main() {',
        '  vWorldDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uZenithCol;',
        'uniform vec3 uHorizonCol;',
        'uniform vec3 uGroundCol;',
        'uniform vec3 uMoonCol;',
        'uniform vec3 uMoonDir;',
        'varying vec3 vWorldDir;',
        'void main() {',
        '  vec3 dir = normalize(vWorldDir);',
        '  float h = dir.y;',
        '  float gMix = smoothstep(-0.22, 0.02, h);',
        '  float zMix = smoothstep(0.0, 0.52, h);',
        '  vec3 baseCol = mix(uGroundCol, uHorizonCol, gMix);',
        '  vec3 skyCol = mix(baseCol, uZenithCol, zMix);',
        '  float mistBand = exp(-abs(h) * 7.5) * 0.22;',
        '  skyCol = mix(skyCol, uHorizonCol * 1.25, mistBand);',
        '  float mDot = max(dot(dir, normalize(uMoonDir)), 0.0);',
        '  float glow = (pow(mDot, 9.0) * 0.22 + pow(mDot, 64.0) * 0.40) * smoothstep(-0.05, 0.12, h);',
        '  skyCol += uMoonCol * glow;',
        '  gl_FragColor = vec4(skyCol, 1.0);',
        '}'
      ].join('\n')
    });
  }
  /* v333: 1~4막 테마(actTheme3d.js)를 실제 3D 라이트 리그에 동기화해 막별 색온도·실루엣 분리 강화 */
  function syncActLighting(stageNo) {
    const w = rt.three;
    if (!w) return;
    const baseSt = ((Math.max(1, (stageNo | 0) || 1) - 1) % 16) + 1;
    const actNo = Math.max(1, Math.min(4, Math.ceil(baseSt / 4)));
    const th = getActTheme3D(actNo);
    if (!th) return;
    if (w.moon && w.moon.color) w.moon.color.setHex(th.keyHex);
    if (w.fill && w.fill.color) w.fill.color.setHex(th.fillHex);
    if (w.rim && w.rim.color) w.rim.color.setHex(th.rimHex);
    if (w.amb && w.amb.color) w.amb.color.setHex(th.ambHex);
    if (w.hemi && w.hemi.groundColor && w.hemi.groundColor.setHex) w.hemi.groundColor.setHex(th.hemiGroundHex);
    if (w.sky && w.sky.material && w.sky.material.uniforms) {
      const su = w.sky.material.uniforms;
      if (su.uZenithCol && su.uZenithCol.value) su.uZenithCol.value.setHex(th.skyZenithHex);
      if (su.uHorizonCol && su.uHorizonCol.value) su.uHorizonCol.value.setHex(th.skyHorizonHex);
      if (su.uGroundCol && su.uGroundCol.value) su.uGroundCol.value.setHex(th.hemiGroundHex);
      if (su.uMoonCol && su.uMoonCol.value) su.uMoonCol.value.setHex(th.skyGlowHex);
      if (su.uMoonDir && su.uMoonDir.value && th.moonDir) {
        su.uMoonDir.value.set(th.moonDir[0], th.moonDir[1], th.moonDir[2]).normalize();
      }
    }
    if (typeof w.setShadowDir === 'function' && th.moonDir) {
      w.setShadowDir(th.moonDir[0], th.moonDir[1], th.moonDir[2]);
    }
  }
function switchMap(id, stageNo) {
  if (!rt.art || !rt.three) return Promise.resolve(null);
  const want = (id && rt.art.atlas && rt.art.atlas.maps && rt.art.atlas.maps[id]) ? id : 'map1';
  const st = stageNo || (rt.S && rt.S.stageNo) || (rt.save.stage || 1);
  const run = function () {
    const _t0 = performance.now();
    return rt.art.applyMap(rt.three.scene, want, rt.three.map, { stage: st }).then(function (m) {
      rt.three.map = m;
      rt.three.torches = [];
      /* v0.39: 장이 바뀌면 새 팔레트·새 종이 소품이 온다 — 같은 종이/안개 규칙으로 다시 칠한다. */
      try { if (m && m.group) rt.paintCard(m.group, 'prop'); } catch (e) { devWarn('[world3d] paintCard map', e); }
      if (rt.three.chunks && rt.three.chunks.arena && typeof rt.three.chunks.arena.tickTheme === 'function') rt.three.chunks.arena.tickTheme(performance.now() * 0.001);
    if (rt.three.atmo) { try { rt.three.atmo.dispose(); } catch (e) { devWarn('[world3d] atmo dispose', e); } }
      const _stNum = Math.max(1, (st | 0) || 1);
      const _baseSt = ((_stNum - 1) % 16) + 1;
      const _cycle = Math.floor((_stNum - 1) / 16);
      try { rt.three.atmo = new rt.StageAtmosphere(rt.three.scene, _baseSt); } catch (e) { rt.three.atmo = null; }
      if (rt.three.skyRays && rt.three.skyRays.setActTheme) { try { rt.three.skyRays.setActTheme(getActTheme3D(Math.min(4, Math.floor((_baseSt - 1) / 4) + 1))); } catch (e) { devWarn('[world3d] skyRays theme', e); } }
      const _t1 = performance.now();
      setupChunkWorld(_baseSt, m.id);
      rt.perfMark('switchMap.chunks', performance.now() - _t1, { stage: _baseSt, map: m.id });
      if (rt.S) { rt.S.mapId = m.id; rt.S.mapStage = st; }
      syncActLighting(_baseSt);
      rt.applyFxinkAtmo(m.id);
      /* v2.31 윤회 맵(17장+): 원 스테이지 테마·지형·소품은 그대로 유지하고 안개 색감만 윤회 회차별로 미세하게 시프트 */
      if (_cycle >= 1 && rt.three.scene && rt.three.scene.fog && rt.three.scene.fog.color && rt.three.scene.fog.color.lerp) {
        const _cycTints = [0x2a1430, 0x2e121a, 0x181936, 0x2a1c12];
        const _tintHex = _cycTints[(_cycle - 1) % _cycTints.length];
        rt.three.scene.fog.color.lerp(new (rt.three.scene.fog.color.constructor)(_tintHex), 0.16);
      }
      rt.perfMark('switchMap', performance.now() - _t0, { stage: st, map: m.id });
      return { id: m.id, name: m.name, key: m.key, stageId: st };
    });
  };
  if (rt.three._mapP) rt.three._mapP = rt.three._mapP.then(run, run);
  else rt.three._mapP = run();
  const p = rt.three._mapP;
  p.then(function () { if (rt.three._mapP === p) rt.three._mapP = null; });
  return p;
}

/* v0.22: 3×3 시드 청크 무한 맵을 (다시) 세운다. 스테이지가 바뀌면 통째로 갈아 끼운다. */
function setupChunkWorld(stageId, mapId) {
  if (!rt.three) return null;
  if (rt.three.chunks) {
    try { rt.three.chunks.dispose(); } catch (e) { devWarn('[world3d] chunks dispose', e); }
    rt.three.chunks = null;
  }
  try {
    const _normSt = ((Math.max(1, (stageId | 0) || 1) - 1) % 16) + 1;
    rt.three.chunks = rt.createChunkWorld({ stageId: _normSt, mapId: mapId || 'map1' });
    rt.three.scene.add(rt.three.chunks.group);
    /* 장이 바뀔 때마다 새 지면 재질이 생기므로 여기서 지면 소나 셰이더를 붙인다(지면만). */
    if (rt.three.inkUniforms) {
      rt.three.chunks.group.traverse(function (obj) {
        if (obj.isMesh && obj.material && obj.material.userData && obj.material.userData.inkGround) {
          const gm = obj.material.userData.groundMode || 0;
          if (rt.three.inkUniforms.uGroundMode) {
            rt.three.inkUniforms.uGroundMode.value = gm;
          }
          if (rt.three.vfx3d && rt.three.vfx3d.setBiomePalette) rt.three.vfx3d.setBiomePalette(gm);
          rt.attachGroundInkShader(obj.material, rt.three.inkUniforms); /* v569 clean wet PBR + sonar */
        }
      });
    }
    /* v0.39: 청크 소품도 같은 종이·안개 규칙. 배치 메시는 update() 때 생기므로,
       재질 목록을 직접 칠한다(메시가 생겨도 이미 패치된 재질을 공유한다). */
    try {
      const mats = rt.three.chunks && rt.three.chunks.materials;
      if (mats) mats.forEach(function (m) { rt.paintCard(m, 'prop'); });
      rt.paintCard(rt.three.chunks.group, 'prop');
    } catch (e) { devWarn('[world3d] paintCard chunks', e); }
    const _t0 = performance.now();
    rt.three.chunks.update(0, 0, (rt.S && rt.S.hero) ? rt.S.hero.x : 0, (rt.S && rt.S.hero) ? rt.S.hero.z : 0);
    rt.perfMark('chunkWorld.build', performance.now() - _t0, { stage: stageId || 1 });
  } catch (e) {
    rt.three.chunks = null;
    if (window.console && console.warn) console.warn('[심안] 청크 월드 생성 실패', e);
  }
  return rt.three.chunks;
}

/* v652: 백버퍼 픽셀 상한. CSS 크기 × DPR² 가 MAX_BACKBUFFER_PX 를 넘으면 DPR 을 낮춘다. */
const MAX_BACKBUFFER_PX = 2100000;
function capBackbufferDpr(dpr, view) {
  const w = Math.max(1, (view && view.clientWidth) || (typeof window !== 'undefined' && window.innerWidth) || 1);
  const h = Math.max(1, (view && view.clientHeight) || (typeof window !== 'undefined' && window.innerHeight) || 1);
  const px = w * h * dpr * dpr;
  if (px <= MAX_BACKBUFFER_PX) return dpr;
  return Math.max(0.5, Math.floor(dpr * Math.sqrt(MAX_BACKBUFFER_PX / px) * 100) / 100);
}
let DPR_QUERY = 0;
try {
  const q = parseFloat(new URLSearchParams(location.search).get('dpr'));
  if (q > 0) DPR_QUERY = Math.min(2.5, q);
} catch (e) { devWarn('[world3d] parse dpr', e); }

async function makeWorld() {
  const view = $('view');
  /* v652: 데스크톱 SMAA(EffectComposer)와 WebGL MSAA 이중 안티앨리어싱 제거 */
  let renderer;
  try {
    renderer = new rt.THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    devWarn('[world3d] WebGL high-performance fallback', e);
    renderer = new rt.THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false });
  }
  // On the RTX 3050 ANGLE/D3D11 path, enabling parallel link-status queries
  // produces GL_INVALID_VALUE at startup. Keep Three's ordinary link path on
  // that backend only; do not change the WebGL context or silence its errors.
  const gl = renderer.getContext();
  const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuName = gpuInfo ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : '';
  if (/ANGLE.*GeForce RTX 3050.*Direct3D11/i.test(gpuName)) {
    const hasExtension = renderer.extensions.has.bind(renderer.extensions);
    renderer.extensions.has = name => name !== 'KHR_parallel_shader_compile' && hasExtension(name);
  }
  /* 모바일 60fps: 기기 DPR을 2까지만 쓰고, 프레임이 무너지면 1까지 내린다. */
  /* v652: 데스크톱 DPR 상한 1.5 + 백버퍼 약 2.1M 픽셀 상한 (2560x1600 같은 과대 백버퍼 방지) */
  const dprCap = DPR_QUERY || capBackbufferDpr(Math.min(window.devicePixelRatio || 1, 1.5), view);
  renderer.setPixelRatio(dprCap);
  renderer.setSize(view.clientWidth, view.clientHeight);
  renderer.shadowMap.enabled = true;
  /* v652: 프레임 단위로 누적해 __simanPerfBudget()/renderProfile 이 마지막 패스가 아닌 프레임 전체 드로우콜을 보고하게 한다. */
  renderer.info.autoReset = false;
  /* v0.39 3단계: PCF(반경 사용) 경로 — 그림자 프러스텀을 카메라 가시 바닥에 맞추면서
     texel 이 작아졌으므로, 반경을 키워 부드러운 페넘브라를 얻는다(stock 청크 그대로 = 버전 안전). */
  renderer.shadowMap.type = rt.THREE.PCFShadowMap;
  renderer.outputColorSpace = rt.THREE.SRGBColorSpace;
  /* v333 Phase 2-1: ACESFilmic 톤매핑으로 하이라이트 클리핑 제거 및 수묵·금속·직물 계조 극대화 */
  renderer.toneMapping = rt.THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.31;
  /* 셰이더마다 오류 로그를 동기로 읽으면 컴파일이 끝날 때까지 프레임이 멈춘다 — ?debug 때만 검사. */
  try { renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); } catch (e) { devWarn('[world3d] debug query', e); }
  const clear = rt.nightColor();
  renderer.setClearColor(clear, 1);
  import('./metalStudioEnv.js').then(function (m) { if (m && m.getMetalStudioEnv) m.getMetalStudioEnv(renderer); }).catch(function (e) { devWarn('[world3d] metalStudioEnv prewarm', e); });
  view.appendChild(renderer.domElement);

  const scene = new rt.THREE.Scene();
  scene.background = new rt.THREE.Color(clear);
  scene.fog = new rt.THREE.FogExp2(clear, 0.011); /* v569 clean subtle horizon fog */

  const camera = new rt.THREE.PerspectiveCamera(rt.CFG.fov || 62, view.clientWidth / Math.max(1, view.clientHeight), 0.1, 200);
  camera.position.set(rt.CFG.camOff.x, rt.CFG.camOff.y, rt.CFG.camOff.z);
  camera.lookAt(0, rt.CFG.camLookY, 0);

  /* v333 Phase 2-1: 3점 조형 라이팅(주광·보조광·상시 림라이트) + 막별 색온도 동기화 */
  const amb = new rt.THREE.AmbientLight(rt.palColor('rigAmbient'), 0.0); /* v564 clean reset: flat ambient OFF */
  scene.add(amb);
  const hemi = new rt.THREE.HemisphereLight(rt.palColor('rigHemiSky'), rt.palColor('rigHemiGround'), 0.48);
  scene.add(hemi);
  const moon = new rt.THREE.DirectionalLight(rt.palColor('rigMoonlight'), 2.35);
  moon.position.set(-22, 19, 12);
  moon.castShadow = true;
  const initShadowSz = rt.IS_MOBILE ? 1024 : 2048;
  moon.shadow.mapSize.set(initShadowSz, initShadowSz);
  /* 프러스텀은 fitShadowFrustum() 이 매 프레임 카메라가 보는 바닥에 맞춘다(초기값만 넉넉히). */
  moon.shadow.camera.left = -30; moon.shadow.camera.right = 30;
  moon.shadow.camera.top = 30; moon.shadow.camera.bottom = -30;
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 90;
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.028;
  moon.shadow.radius = 1.15;
  moon.target.position.set(0, 0, 0);
  scene.add(moon);
  scene.add(moon.target);
  installStaticShadowCache(rt.THREE, renderer, scene, moon);
  /* v595: 물리 3점 라이팅 복구 — 어두운 젖은 바닥 위 캐릭터 그림자면·윤곽 분리 */
  const fill = new rt.THREE.DirectionalLight(rt.palColor('rigFill'), 0.28);
  fill.position.set(14, 12, -16);
  scene.add(fill);
  const rim = new rt.THREE.DirectionalLight(0x8cd4f0, 0.56);
  rim.position.set(-10, 14, -18);
  scene.add(rim);

  const sky = new rt.THREE.Mesh(
    new rt.THREE.SphereGeometry(90, 24, 16),
    createAtmosphericSkyMaterial(rt.THREE, getActTheme3D(1))
  );
  scene.add(sky);

  const map = await rt.art.applyMap(scene, 'map1', null, { stage: 1 });
  /* v0.39: 무대 소품·원경 병풍을 같은 종이/안개 규칙으로 칠한다. */
  try { if (map && map.group) rt.paintCard(map.group, 'prop'); } catch (e) { devWarn('[world3d] paintCard init map', e); }
  const world = {
    renderer: renderer, scene: scene, camera: camera, map: map, torches: [], fx: [], slashes: [],
    view: view, fxForced: rt.fxQForced, amb: amb, hemi: hemi, moon: moon, fill: fill, rim: rim, sky: sky, baseClear: clear,
    dprCap: dprCap, dprNow: dprCap, atmo: new rt.StageAtmosphere(scene, 1), skyRays: createSkyRays(rt.THREE, scene, getActTheme3D(1)),
    setShadowDir: function (x, y, z) {
      if (_shadowDir.set(x, y, z).lengthSq() > 1e-8) _shadowDir.normalize();
      if (moon && moon.position) moon.position.set(x, y, z);
    }
  };
  /* 점광원 풀은 재질 예열(prewarmInkSlash) 전에 만든다 — 조명 개수가 바뀌면 예열한 프로그램이 다시 링크된다.
     상시 visible(강도 0) 점광원은 모든 조명 재질의 프래그먼트 비용이므로, 품질이 high 가 아니면 2개만 만든다. */
  /* v652: 상시 점광원 축소 — 섬광 풀 6→2, 화로 조명 풀 4→3. 보스 등장 역광은 강도 0으로 상시 유지. */
  world.lights = new rt.InkLightPool(scene, { maxLights: rt.fxQ === 'high' ? 2 : 2, distance: 15 });
  const sceneryLightPool = [];
  for (let si = 0; si < 3; si++) {
    const sl = new rt.THREE.PointLight(0xff9c3e, 0, 14.5, 1.65);
    sl.castShadow = false;
    scene.add(sl);
    sceneryLightPool.push({ light: sl, owner: null });
  }
  scene.userData._sceneryLightPool = sceneryLightPool;
  const introRimLight = new rt.THREE.PointLight(0xbcd6ff, 0, 16, 1.4);
  introRimLight.name = 'bossIntroRimLight';
  introRimLight.castShadow = false;
  scene.add(introRimLight);
  scene.userData.bossIntroRimLight = introRimLight;
  world.inkUniforms = rt.createWorldInkUniforms();
  /* v514: Studio PMREM HDRI light-card envMap so metallic weapons/armor & Hunyuan3D 2.1 PBR catch crisp reflections */
  const _cleanPbrVfx = true;
  world.studioEnv = installStudioPbrEnv(rt.THREE, renderer, scene);
  world.quarks = _cleanPbrVfx ? null : createQuarksVfx(rt.THREE, scene, { quality: rt.fxQ });
  try {
    /* v595: 스튜디오 PostFX(Bloom + Vignette + Chromatic + ACES)를 데스크톱·모바일 공통 실구동 */
    world.bloom = rt.fxQ === 'off' ? null : createStudioPostComposer(rt.THREE, renderer, scene, camera, {
      quality: rt.IS_MOBILE && rt.fxQ !== 'high' ? 'mobile' : rt.fxQ,
      isMobile: !!rt.IS_MOBILE,
      strength: rt.IS_MOBILE ? 0.26 : 0.30,
      threshold: 1.24,
      radius: 0.46
    });
  } catch (e) { world.bloom = null; }
  /* v0.39 2단계: 후처리에도 같은 월드 안개 목표를 넘긴다 — 재질이 놓친 픽셀(하늘·구멍)을 한 겹 더 잠근다. */
  try {
    const wash = world.bloom && world.bloom.post && washOf(world.bloom.post);
    if (wash && wash.setFadeSource) wash.setFadeSource(camera, WF_POST);
  } catch (e) { devWarn('[world3d] wash setFadeSource', e); }
  try {
    world.ink = _cleanPbrVfx ? null : new rt.InkParticles(scene, { base: rt.FXINK_BASE, quality: rt.fxQ === 'high' ? 'high' : 'low' });
    try { world.paper = _cleanPbrVfx ? null : new rt.PaperFx(scene, { quality: 'high' }); } catch (e) { world.paper = null; }
    try { world.traces = _cleanPbrVfx ? null : new rt.TraceField(scene, { cap: rt.fxQ === 'high' ? 10 : 6 }); } catch (e) { world.traces = null; }
    try {
      world.vfx3d = new rt.SimanVfx3D(scene, { quality: rt.fxQ === 'off' ? 'off' : 'high' });
      if (world.vfx3d && world.vfx3d.attachLights && world.lights) world.vfx3d.attachLights(world.lights);
    } catch (e) { world.vfx3d = null; }
    try { world.shaderFx3d = _cleanPbrVfx ? null : new rt.SimanShaderFx3D(scene, { quality: 'high' }); } catch (e) { world.shaderFx3d = null; }
    try { world.vfxLab = (!_cleanPbrVfx && rt.VfxLabFx3D) ? new rt.VfxLabFx3D(rt.THREE, scene, { quality: rt.fxQ === 'off' ? 'off' : 'high' }) : null; } catch (e) { console.warn('[vfxLab] init failed', e); world.vfxLab = null; }
    if (world.ink && world.ink.decals) world.ink.decals.mesh.visible = false;
  } catch (e) { world.ink = null; }
  if (!_cleanPbrVfx) {
    try { rt.prewarmInkSlash(renderer, scene, camera); } catch (e) { devWarn('[world3d] prewarmInkSlash', e); }
  }
  try {
    renderer.domElement.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      world.contextLost = true;
      if (window.console && console.warn) console.warn('[심안] WebGL context lost — 복구를 기다립니다');
      if (rt.toast) rt.toast('화면 복구 중...');
    }, false);
    renderer.domElement.addEventListener('webglcontextrestored', function () {
      world.contextLost = false;
      try {
        renderer.setPixelRatio(dprCap);
        renderer.setSize(window.innerWidth || 390, window.innerHeight || 844, false);
        scene.traverse(function (obj) {
          if (obj && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (let i = 0; i < mats.length; i++) if (mats[i]) mats[i].needsUpdate = true;
          }
        });
        try { installStudioPbrEnv(rt.THREE, renderer, scene); } catch (e3) { devWarn('[world3d] restore env', e3); }
        wireFadeSource();
        renderer.render(scene, camera);
      } catch (e2) { devWarn('[world3d] webglcontextrestored recover', e2); }
      if (rt.toast) rt.toast('화면을 복구했습니다.');
    }, false);
  } catch (e) { devWarn('[world3d] webglcontextlost bind', e); }
  world.ql = { level: 0, lowT: 0, highT: 0, cool: 0, lockAt: 99, lastUp: -99, t: 0 };
  rt.initOverlayShell();
  return world;
}

/* 후처리 fade 소스: cardstock 의 공유 uniform 을 그대로 읽고, 화면 좌표만 여기서 더한다. */
const WF_POST = { uWfHero: rt.WF.uWfHero, uWfRange: rt.WF.uWfRange, uWfAmt: rt.WF.uWfAmt, uWfColor: rt.WF.uWfColor, uWfDirK: rt.WF.uWfDirK, heroScreen: new rt.THREE.Vector2(0.5, 0.5), post: 0.22 };
/* 품질 변경으로 포스트 체인이 다시 만들어져도 안개 소스를 다시 묶는다(새 패스는 소스가 없다). */
function wireFadeSource() {
  try {
    const w = rt.three;
    const wash = w && w.bloom && washOf(w.bloom.post);
    if (wash && wash.setFadeSource && w.camera) wash.setFadeSource(w.camera, WF_POST);
    const dp = dofPassOf();
    if (dp && w && w.camera) { dp.setCamera(w.camera); dp.setLevel(w.ql ? w.ql.level : 0); }
    const dc = depPassOf();
    if (dc && w && w.camera) dc.setCamera(w.camera);
  } catch (e) { devWarn('[world3d] wireFadeSource', e); }
}
/* v0.40: 포스트 체인에서 수묵 워시 패스를 찾는다(체인 앞에 깊이 캐시 패스가 들어와도 안전). */
function washOf(post) {
  if (!post) return null;
  for (let i = 0; i < post.length; i++) if (post[i] && post[i].setFadeSource) return post[i];
  return null;
}
/* v0.40: 깊이 캐시 패스(체인 맨 앞)를 찾는다. */
function depPassOf() {
  const w = rt.three;
  const post = w && w.bloom && w.bloom.post;
  if (!post) return null;
  for (let i = 0; i < post.length; i++) if (post[i] && post[i].setCamera && !post[i].setFocus) return post[i];
  return null;
}
/* v0.40: 포스트 체인에서 틸트시프트 심도 패스를 찾는다(품질 변경으로 체인이 새로 만들어져도 매번 찾는다). */
function dofPassOf() {
  const w = rt.three;
  const post = w && w.bloom && w.bloom.post;
  if (!post) return null;
  for (let i = 0; i < post.length; i++) if (post[i] && post[i].setFocus) return post[i];
  return null;
}
/* QA/튜닝 스위치 — 0 이면 각 층의 안개를 끈다(전후 비교 스크린샷용). */

/* ---------- v0.39 3단계: 그림자 프러스텀 피팅 ----------
   60m 고정 ortho(1024)는 화면에 보이는 10~15m 바닥에 비해 해상도를 4배 이상 낭비했다.
   매 프레임 카메라가 보는 바닥 영역을 재어 반음(0.5m) 단위로 맞추고, 그림자 텍셀에 스냅한다
   (스냅하지 않으면 카메라가 움직일 때 그림자 가장자리가 흐물흐물 떨린다). */
const _shadowDir = new rt.THREE.Vector3(-18, 28, 10).normalize();
const _shadowC = new rt.THREE.Vector3();
const _shadowR = new rt.THREE.Vector3();
const _shadowU = new rt.THREE.Vector3();
const _shadowTmp = new rt.THREE.Vector3();
const _shadowFwd = new rt.THREE.Vector3();
const _shadowUp = new rt.THREE.Vector3();
const _shadowEye = new rt.THREE.Vector3();
const WORLD_UP = new rt.THREE.Vector3(0, 1, 0);
let _shadowExtent = -1;
function fitShadowFrustum() {
  const w = rt.three;
  if (!w || !w.moon || !w.camera) return;
  const moon = w.moon, cam = w.camera;
  if (!moon.castShadow) return;
  const MS = moon.shadow, c = MS.camera;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements;
  _shadowR.set(e[0], 0, e[2]);
  _shadowFwd.set(-e[8], -e[9], -e[10]);
  _shadowUp.set(e[4], 0, e[6]);
  if (_shadowR.lengthSq() < 1e-8) _shadowR.set(1, 0, 0);
  _shadowR.normalize();
  const sinPitch = Math.min(1, Math.max(0.2, -_shadowFwd.y));
  _shadowEye.setFromMatrixPosition(cam.matrixWorld);
  let dist = 18;
  if (_shadowFwd.y < -0.05) {
    const t = Math.min(200, _shadowEye.y / -_shadowFwd.y);
    _shadowC.copy(_shadowEye).addScaledVector(_shadowFwd, t);
    dist = t;
  } else {
    _shadowC.copy(_shadowEye);
    dist = _shadowEye.distanceTo(_shadowC);
  }
  _shadowC.y = 0;
  /* 영웅 쪽으로 조금 당겨, 화면 아래(플레이어) 그림자가 더 선명하게 들어오게. */
  if (rt.S && rt.S.hero) {
    _shadowC.x += (rt.S.hero.x - _shadowC.x) * 0.35;
    _shadowC.z += (rt.S.hero.z - _shadowC.z) * 0.35;
  }
  const fovTan = Math.tan(rt.THREE.MathUtils.degToRad(cam.fov) * 0.5);
  const halfW = dist * fovTan * (cam.aspect || 1);
  const halfD = (dist * fovTan) / sinPitch;
  let want = Math.max(halfW, halfD) * 1.24 + 2.5;
  want = Math.min(28.0, Math.max(15, Math.ceil(want * 2) / 2));
  const size = MS.mapSize.x || 1024;
  if (want !== _shadowExtent) {
    _shadowExtent = want;
    c.left = -want; c.right = want; c.top = want; c.bottom = -want;
    c.near = 1; c.far = 90;
    c.updateProjectionMatrix();
    /* penumbra: 프러스텀 반경에 반비례하는 월드 크기를 텍셀 단위로 환산한다. */
    moon.shadow.radius = Math.max(1.1, Math.min(2.0, 1.45 * (18 / want)));
  }
  /* 텍셀 스냅 */
  const texel = (2 * _shadowExtent) / size;
  _shadowR.crossVectors(WORLD_UP, _shadowDir).normalize();
  _shadowU.crossVectors(_shadowDir, _shadowR).normalize();
  const a = Math.round(_shadowC.dot(_shadowR) / texel) * texel;
  const b = Math.round(_shadowC.dot(_shadowU) / texel) * texel;
  _shadowTmp.set(0, 0, 0).addScaledVector(_shadowR, a).addScaledVector(_shadowU, b).addScaledVector(_shadowDir, _shadowC.dot(_shadowDir));
  moon.target.position.copy(_shadowTmp);
  moon.position.copy(_shadowTmp).addScaledVector(_shadowDir, 35);
  moon.target.updateMatrixWorld();
  moon.updateMatrixWorld();
}

/* One quality ladder for the whole look. Going down: shadows off, bloom low, then resolution in steps.
   Going up again when the frame rate has recovered, so a hitch early in a run does not leave the
   screen soft for the rest of it. A level that drops again within 10 s of being restored is locked. */
const QL_LEVELS = 5;
function applyQuality(level) {
  const w = rt.three; if (!w) return;
  const shadows = level < 1;
  /* v652: 전투 중에는 castShadow 토글·그림자 맵 크기 변경을 하지 않는다(셰이더 재링크·재할당 방지).
     대신 그림자 갱신 주기를 늘려 비용을 줄인다. */
  const combatNow = !!(rt.S && rt.S.playing && !rt.S.paused);
  if (!combatNow && w.moon && w.moon.castShadow !== shadows) w.moon.castShadow = shadows;
  if (w.renderer && w.renderer.shadowMap) {
    const every = combatNow && level >= 3 ? 3 : (combatNow && level >= 1 ? 2 : 1);
    w.renderer.shadowMap.userData = w.renderer.shadowMap.userData || {};
    w._shadowEvery = every;
  }
  /* v0.39 3단계: 그림자 맵 해상도도 레더에 연결한다. 프러스텀이 카메라 가시 바닥에 맞춰지므로
     1024 로도 충분히 선명하다 — 한 단계 내려가면 바로 1024 로 떨어뜨린다.
     (맵 크기를 바꿀 때는 기존 맵을 버려야 three 가 다시 굽는다.) */
  if (w.moon && !combatNow) {
    const want = rt.IS_MOBILE ? (level < 1 && rt.fxQ === 'high' ? 1024 : 512) : (level < 1 && rt.fxQ === 'high' ? 2048 : 1024);
    const ms = w.moon.shadow.mapSize;
    if (ms.x !== want) {
      ms.set(want, want);
      if (w.moon.shadow.map) { w.moon.shadow.map.dispose(); w.moon.shadow.map = null; }
      _shadowExtent = -1;
    }
  }
  /* 가장 낮은 두 단계에서는 후처리 안개 한 겸을 생략한다(재질 안개가 그대로 남아 룩은 유지된다). */
  rt.qaFadePostK = level >= 3 ? 0 : 1;
  /* v0.40 4단계: 틸트시프트 심도도 같은 레더에 매단다 — 3단계 이하(저사양)에서 자동으로 꺼진다. */
  try { const dp = dofPassOf(); if (dp) dp.setLevel(level); } catch (e) { devWarn('[world3d] dof setLevel', e); }
  const bq = level < 2 ? rt.fxQualityFromUrl() : 'low';
  if (w.bloom && w.bloom.quality !== bq && bq !== 'off') {
    w.bloom.setQuality(bq);
    if (w.ink) w.ink.setQuality(bq === 'high' ? 'high' : 'low');
    wireFadeSource();
  }
  if (w.vfxLab && w.vfxLab.setQuality) w.vfxLab.setQuality(rt.fxQ === 'off' ? 'off' : 'high');
  const dprSteps = [w.dprCap, w.dprCap, Math.max(1, w.dprCap - 0.25), Math.max(1, w.dprCap - 0.5), 1];
  const d = Math.round(dprSteps[Math.min(level, QL_LEVELS - 1)] * 10) / 10;
  const dprDelta = Math.abs((w.dprNow || w.dprCap) - d);
  const inCombat = !!(rt.S && rt.S.playing && !rt.S.paused);
  const nowSec = (w.ql && w.ql.t) || 0;
  const dprReady = !inCombat || (dprDelta >= 0.24 && (nowSec - (w._lastDprResizeT || -99)) >= 6);
  if (dprDelta > 0.01 && dprReady) {
    w._lastDprResizeT = nowSec;
    w.dprNow = d;
    w.renderer.setPixelRatio(d);
    rt.onResize();
  }
}
function stepQuality(real) {
  const w = rt.three;
  if (!w || !w.renderer || DPR_QUERY || w.fxForced || !w.ql || !(real > 0) || real > 0.5) return;
  const q = w.ql;
  q.t += real;
  if (q.cool > 0) { q.cool -= real; return; }
  const fpsNow = 1 / real;
  q.lowT = fpsNow < rt.CFG.qlLowFps ? q.lowT + real : Math.max(0, q.lowT - real * 0.5);
  q.highT = fpsNow >= rt.CFG.qlHighFps ? q.highT + real : 0;
  if (q.lowT >= rt.CFG.qlDownSec && q.level < QL_LEVELS - 1) {
    if (q.t - q.lastUp < 10) q.lockAt = q.level;
    q.level++; q.lowT = 0; q.highT = 0; q.cool = 5;
    applyQuality(q.level);
  } else if (q.highT >= rt.CFG.qlUpSec && q.level > 0 && q.level - 1 < q.lockAt) {
    q.level--; q.lowT = 0; q.highT = 0; q.cool = 5; q.lastUp = q.t;
    applyQuality(q.level);
  }
}

function addEntityVisual(kind, shape, opt) {
  const group = rt.art.makeChar(kind, shape, opt);
  rt.three.scene.add(group);
  /* v0.39: 캐릭터 파츠는 그림(그림자 재질)이므로 안개를 면제하고 종이 결만 얇게 입힌다.
     혼령·보스는 조준 표적이라 더더욱 어둠에 잠기면 안 된다. */
  try { if (group) rt.paintCard(group, kind === 'spirit' ? 'spirit' : kind === 'item' ? 'item' : 'figure'); } catch (e) { devWarn('[world3d] paintCard entity', e); }
  return group;
}
/* 잔상(3D 뼈대 고스트)은 주인공의 지오메트리를 공유한다 — 지오메트리만 놓지 않고 재질만 놓아 준다. */
function disposeCharGeom(g) {
  if (g && g.userData && g.userData.sharedGeom) {
    const mesh = g.userData.sprite;
    mesh.skeleton.dispose();
    mesh.material.dispose();
    return;
  }
  try {
    const isGlb = !!(g && g.userData && g.userData.m3d && g.userData.m3d.glb);
    g.traverse(function (o) {
      if (o.isSkinnedMesh && o.skeleton && o.skeleton.dispose) o.skeleton.dispose();
      if (o.geometry && !isGlb && !(o.userData && o.userData.sharedGeom)) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < mats.length; i++) {
          if (mats[i] && mats[i].dispose && !(mats[i].userData && mats[i].userData.sharedMat)) mats[i].dispose();
        }
      }
    });
  } catch (e) { devWarn('[world3d] disposeCharGeom', e); }
}
function groundYAt(x, z) {
  return (rt.three && rt.three.terrain3d && rt.three.terrain3d.getGroundY) ? rt.three.terrain3d.getGroundY(x, z) : 0;
}
initDropModels(rt.THREE);
function placeGroup(g, x, z, bob) {
  if (!g) return;
  const gy = groundYAt(x, z);
  g.position.set(x, gy + (g.userData.drop3d ? 0 : (bob || 0)), z);
  if (g.userData.drop3d) tickDropModel(g, (rt.S && rt.S.elapsed) || 0, g.id, !!(rt.reducedMotion && rt.reducedMotion()));
}

  return { DPR_QUERY, WF_POST, addEntityVisual, disposeCharGeom, dofPassOf, fitShadowFrustum, groundYAt, makeWorld, placeGroup, setupChunkWorld, stepQuality, switchMap, wireFadeSource };
}
