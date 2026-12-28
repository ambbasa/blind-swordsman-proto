import { addRitePropBeacon, tintRitePropModel } from './modules/bossRiteBeacons.js?v=v662';
import { SWIRL_VERT, BOSS_RUNE_FRAG, BOSS_ENERGY_VERT, BOSS_ENERGY_FRAG } from './modules/simanVfxShaders.js?v=v662';
/**
 * v2/js/bossFx.js
 * 심안(SIMAN) v0.52 — 보스 전용 수묵·주홍·금박 스킬 이펙트 & 원글랜스 타이밍 가독성 엔진.
 *
 * 커스텀 수묵 에셋(v2/assets/boss-fx/) + 2D 붓글씨 레이어 결합:
 * - boss-mandala.webp  : 내려찍기·장판·영창·기모으기 회전 진법 데칼
 * - boss-impact.webp   : 내려찍기·장판 폭발 지면 균열 크레이터
 * - boss-talisman.webp : 비행 살부적 투사체 (일반 주홍 / 패링 가능 금빛)
 * - boss-wave.webp     : 언월 횡참·2페이즈 돌진 마무리 초승달 검기 파동
 *
 * 가독성 & 타이밍 시스템:
 * - drawSkillBanner    : 상단 통합 스킬명 + 대응 배지(회피/받아치기/파훼) + 정밀 타이밍 바
 * - 수렴 타이밍 링     : 모든 예고 장판·돌진·횡참에 f→1.0 백금 타이밍 선 + 마지막 0.22초 섬광
 * - spawnDamageNumber  : 보스 HP 타격 시 일반 / 약점(빈틈 ×1.3) 플로팅 데미지 팝업
 */
import { clamp } from './modules/mathUtil.js?v=v662'; import { boostVeinMap } from './modules/bloodstoneVeins.js?v=v662';
import { bossFx2dMethods, easeOut } from './modules/bossFx2d.js?v=v662';
import { createBossTelegraph3D, createSoftGlowTex } from './modules/bossTelegraph3d.js?v=v662';
function loadSprite(url) {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}
/* v0.53: 직선 피자 조각 대신 손붓으로 쓸어낸 동양 수묵 초승달 횡참 3D 바닥 텍스처 생성 */
function makeSweepBrushTex(THREE) {
  if (typeof document === 'undefined') return null;
  const sz = 512, c = document.createElement('canvas');
  c.width = sz; c.height = sz;
  const ctx = c.getContext('2d');
  const cx = sz * 0.5, cy = sz * 0.5, R = sz * 0.45, half = 1.05, steps = 56;
  ctx.save();
  /* 1) 수묵 먹번짐 + 그을린 주홍 그라데이션 (평면 베이지/지그재그 제거) */
  ctx.beginPath();
  ctx.arc(cx, cy, R, -half, half, false);
  ctx.arc(cx, cy, R * 0.34, half, -half, true);
  ctx.closePath();
  const rg = ctx.createRadialGradient(cx, cy, R * 0.32, cx, cy, R);
  rg.addColorStop(0.0, 'rgba(12,8,10,0.0)');
  rg.addColorStop(0.55, 'rgba(24,10,12,0.16)');
  rg.addColorStop(0.84, 'rgba(124,24,18,0.28)');
  rg.addColorStop(0.95, 'rgba(186,44,26,0.46)');
  rg.addColorStop(1.0, 'rgba(186,44,26,0.0)');
  ctx.fillStyle = rg;
  ctx.fill();
  /* 2) 매끄러운 수묵 갈필 호선 4겹 (지그재그 없이 자연스러운 붓결 테이퍼) */
  ctx.lineCap = 'round';
  for (let b = 0; b < 4; b++) {
    const rFrac = 0.62 + b * 0.105, isInk = b % 2 === 0;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const a0 = -half * 0.96 + t0 * half * 1.92, a1 = -half * 0.96 + t1 * half * 1.92;
      const env = Math.pow(Math.sin(((t0 + t1) * 0.5) * Math.PI), 1.15);
      const rad0 = R * rFrac + Math.sin(t0 * Math.PI * 2 + b * 1.3) * 2.2;
      const rad1 = R * rFrac + Math.sin(t1 * Math.PI * 2 + b * 1.3) * 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rad0, cy + Math.sin(a0) * rad0);
      ctx.lineTo(cx + Math.cos(a1) * rad1, cy + Math.sin(a1) * rad1);
      ctx.lineWidth = (isInk ? 8.5 : 4.2) * (0.2 + 0.85 * env);
      ctx.strokeStyle = isInk ? ('rgba(14,8,10,' + (0.46 * env).toFixed(3) + ')') : ('rgba(198,54,32,' + (0.56 * env).toFixed(3) + ')');
      ctx.stroke();
    }
  }
  /* 3) 외곽 그을린 금적 칼날 호선 */
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps;
    const a0 = -half + t0 * half * 2, a1 = -half + t1 * half * 2;
    const env = Math.pow(Math.sin(((t0 + t1) * 0.5) * Math.PI), 1.2);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * R * 0.96, cy + Math.sin(a0) * R * 0.96);
    ctx.lineTo(cx + Math.cos(a1) * R * 0.96, cy + Math.sin(a1) * R * 0.96);
    ctx.lineWidth = 6.5 * env + 0.8;
    ctx.strokeStyle = 'rgba(232,126,72,' + (0.62 * env).toFixed(3) + ')';
    ctx.stroke();
  }
  ctx.restore();
  const tx = new THREE.CanvasTexture(c);
  if ('colorSpace' in tx && THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
  tx.needsUpdate = true;
  return tx;
}
export class BossFx {
  constructor() {
    this.events = [];
    this.chargeTrail = [];
    this.dmgNums = [];
    this.ground3d = null;
    this.cb = false;
    this.sprites = {
      mandala:  loadSprite('assets/boss-fx/boss-mandala.webp'),
      impact:   loadSprite('assets/boss-fx/boss-impact.webp'),
      talisman: loadSprite('assets/boss-fx/boss-talisman.webp'),
      wave:     loadSprite('assets/boss-fx/boss-wave.webp')
    };
  }
  /* v0.52.1: 보스 마법진·균열 크레이터를 Three.js 실제 바닥(y=0.055, depthTest=true)에 배치해
     주인공·보스 3D 모델이 항상 마법진 위로 선명히 렌더링되도록(절대 가리지 않도록) 보장한다. */
  attachScene(THREE, scene) {
    if (!THREE || !scene || this.ground3d) return;
    this._THREE = THREE;
    const loader = new THREE.TextureLoader();
    const loadTex = function (url) {
      const tx = loader.load(url);
      if ('colorSpace' in tx && THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
      return tx;
    };
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    const mandalaTex = loadTex('assets/boss-fx/boss-mandala.webp');
    const impactTex = loadTex('assets/boss-fx/boss-impact.webp');
    const sweepTex = makeSweepBrushTex(THREE);
    const makePlane = function (tex, y) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0,
        depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 2;
      scene.add(m);
      return m;
    };
    const mkRunePlane = (y, hex) => {
      const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.72 }, uColor: { value: new THREE.Color(hex) } }, vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat); m.position.y = y; m.visible = false; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
    };
    const bossMandala = mkRunePlane(0.056, 0xd9b468);
    const sweepMesh = makePlane(sweepTex, 0.054);
    const hazardPool = []; for (let i = 0; i < 6; i++) hazardPool.push(mkRunePlane(0.052, 0xd9483b));
    const impactPool = [];
    for (let i = 0; i < 6; i++) impactPool.push({ mesh: makePlane(impactTex, 0.060), active: false, x: 0, z: 0, r: 3, t: 0, dur: 1.2, seed: 0 });
    /* v277: Three.js 3D GLSL 스킬 빔 셰이더 (십자 검기 · 선풍 검기 · 돌진 레인) */
    const beamVert = [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'
    ].join('\n');
    const beamFrag = [
      'precision mediump float;',
      'uniform float uTime;',
      'uniform float uProg;',
      'uniform float uUrgent;',
      'uniform float uOneWay;',
      'varying vec2 vUv;',
      'float _bh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float _bn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(_bh(i),_bh(i+vec2(1.,0.)),f.x),mix(_bh(i+vec2(0.,1.)),_bh(i+vec2(1.,1.)),f.x),f.y); }',
      'void main() {',
      '  /* v597: 직사각 레이저·흰 가로선 제거 — 먹물 찢김 경계 + 그을린 적동색 돌진 예고 궤적 */',
      '  float nEdge = _bn(vec2(vUv.x * 11.0 - uTime * 3.2, vUv.y * 5.0)) * 0.55 + _bn(vec2(vUv.x * 23.0 - uTime * 6.0, vUv.y * 9.0)) * 0.45;',
      '  float edgeY = abs(vUv.y - 0.5) * 2.0 + (nEdge - 0.5) * 0.24;',
      '  float body = 1.0 - smoothstep(0.12, 0.92, edgeY);',
      '  float inkBorder = smoothstep(0.58, 0.80, edgeY) * (1.0 - smoothstep(0.80, 0.96, edgeY));',
      '  float core = 1.0 - smoothstep(0.0, 0.24, edgeY);',
      '  float endFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));',
      '  float flow = 0.55 + 0.45 * _bn(vec2(vUv.x * 16.0 - uTime * 8.5, vUv.y * 6.0));',
      '  float progDist = uOneWay > 0.5 ? vUv.x : abs(vUv.x - 0.5) * 2.0;',
      '  float chargeMask = 1.0 - smoothstep(max(0.0, uProg - 0.12), uProg + 0.04, progDist);',
      '  float waveTip = exp(-pow((progDist - uProg) / 0.055, 2.0)) * body;',
      '  vec3 darkInk = vec3(0.08, 0.03, 0.03);',
      '  vec3 crimson = vec3(0.64, 0.12, 0.09);',
      '  vec3 ember = vec3(0.92, 0.36, 0.14);',
      '  vec3 warmGold = vec3(0.96, 0.72, 0.38);',
      '  vec3 col = mix(darkInk, crimson, body * 0.82);',
      '  col = mix(col, ember, clamp(body * flow * (0.45 + 0.45 * chargeMask), 0.0, 1.0));',
      '  col = mix(col, warmGold, clamp(core * 0.32 * chargeMask + waveTip * 0.52, 0.0, 0.78));',
      '  col = mix(col, darkInk, inkBorder * 0.65);',
      '  float alpha = (body * (0.16 + 0.19 * chargeMask + 0.085 * uUrgent) + inkBorder * 0.42 + waveTip * 0.36) * endFade;',
      '  if (alpha < 0.015) discard;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');
    const beamPool = [];
    for (let i = 0; i < 2; i++) {
      const bMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0 },
          uUrgent: { value: 0 },
          uOneWay: { value: 0 }
        },
        vertexShader: beamVert,
        fragmentShader: beamFrag,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide
      });
      const bmMesh = new THREE.Mesh(geo, bMat);
      bmMesh.position.y = 0.059 + i * 0.001;
      bmMesh.visible = false;
      bmMesh.frustumCulled = false;
      bmMesh.renderOrder = 3;
      scene.add(bmMesh);
      beamPool.push(bmMesh);
    }
    /* v277: Three.js 3D GLSL 통합 구역 마법진 셰이더 (낙화 장판 · 도넛 · 부채꼴 · 시선 · 혈월 멸살 · 혈석진) */
    const zoneFrag = [
      'precision mediump float;',
      'uniform float uTime, uProg, uMode, uParam1, uParam2; varying vec2 vUv;',
      'float _zh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float _zn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(_zh(i),_zh(i+vec2(1.,0.)),f.x),mix(_zh(i+vec2(0.,1.)),_zh(i+vec2(1.,1.)),f.x),f.y); }',
      'float _zf(vec2 p){ return _zn(p)*0.6 + _zn(p*2.15 + vec2(3.1,1.7))*0.4; }',
      'void main() {',
      '  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;',
      '  float ang = atan(-p.y, p.x);',
      '  float nW = _zf(p * 4.5 + vec2(uTime * 0.35, -uTime * 0.28));',
      '  float nFine = _zn(p * 11.0 - vec2(uTime * 0.9, uTime * 0.6));',
      '  float rw = r + (nW - 0.5) * 0.032;',
      '  vec3 inkC=vec3(0.05,0.03,0.04), dangerC=vec3(0.52,0.09,0.07), emberC=vec3(0.84,0.28,0.11);',
      '  vec3 safeC=vec3(0.11,0.42,0.35), safeRimC=vec3(0.32,0.62,0.52), goldC=vec3(0.86,0.66,0.34);',
      '  vec3 col = inkC; float alpha = 0.0;',
      '  if (uMode < 0.5) {',
      '    float outerInk = exp(-pow((rw - 0.95) / 0.035, 2.0));',
      '    float outerRim = exp(-pow((rw - 0.95) / 0.014, 2.0));',
      '    float waveR = exp(-pow((rw - uProg * 0.95) / 0.022, 2.0));',
      '    float wash = (1.0 - smoothstep(0.0, 0.96, rw)) * (0.10 + 0.18 * uProg) * (0.55 + 0.45 * nW);',
      '    col = mix(inkC, mix(dangerC, emberC, nFine * uProg), 0.75);',
      '    col = mix(col, goldC, clamp(waveR * 0.75 + outerRim * 0.35, 0.0, 1.0));',
      '    alpha = wash + outerInk * 0.42 + outerRim * 0.38 + waveR * 0.58;',
      '  } else if (uMode < 1.5) {',
      '    /* v598: 도넛 결계 — 살구/민트 단색 원판 제거, 수묵 먹번짐·화염맥·비취 안개 경계 */',
      '    float inR = clamp(uParam1, 0.15, 0.85);',
      '    bool safeIn = uParam2 > 0.5;',
      '    float dIn = rw - inR;',
      '    float inkSep = exp(-pow(dIn / 0.036, 2.0));',
      '    float rimSep = exp(-pow(dIn / 0.013, 2.0)) * (0.72 + 0.28 * nFine);',
      '    float outerFade = 1.0 - smoothstep(0.88, 1.0, rw);',
      '    float outerInk = exp(-pow((rw - 0.96) / 0.03, 2.0));',
      '    if (safeIn) {',
      '      float inMask = 1.0 - smoothstep(inR - 0.025, inR + 0.01, rw);',
      '      float outMask = smoothstep(inR - 0.01, inR + 0.03, rw) * outerFade;',
      '      float conv = inR + (0.96 - inR) * (1.0 - uProg);',
      '      float convR = exp(-pow((rw - conv) / 0.018, 2.0)) * (0.65 + 0.35 * nFine);',
      '      float safeRimGlow = exp(-pow((rw - (inR - 0.04)) / 0.075, 2.0)) * inMask;',
      '      float dangerRim = exp(-pow((rw - (inR + 0.06)) / 0.14, 2.0)) * outMask;',
      '      vec3 dCol = mix(inkC, mix(dangerC, emberC, smoothstep(0.35, 0.85, nW) * (0.45 + 0.55 * uProg)), 0.72);',
      '      vec3 sCol = mix(safeC, safeRimC, safeRimGlow * 0.85);',
      '      float dA = outMask * ((0.10 + 0.15 * uProg) * (0.45 + 0.55 * nW) + dangerRim * 0.16);',
      '      float sA = inMask * (0.05 * nW + safeRimGlow * 0.28);',
      '      col = mix(mix(mix(mix(dCol, sCol, inMask), inkC, inkSep * 0.55), safeRimC, rimSep * 0.78), goldC, convR * 0.85);',
      '      alpha = dA + sA + inkSep * 0.34 + rimSep * 0.52 + convR * 0.58 + outerInk * 0.24;',
      '    } else {',
      '      float inMask = 1.0 - smoothstep(inR - 0.02, inR + 0.02, rw);',
      '      float outMask = smoothstep(inR - 0.01, inR + 0.03, rw) * (1.0 - smoothstep(inR + 0.05, min(1.0, inR + 0.28), rw));',
      '      float expR = inR * uProg;',
      '      float expWave = exp(-pow((rw - expR) / 0.022, 2.0)) * inMask * (0.68 + 0.32 * nFine);',
      '      vec3 dCol = mix(inkC, mix(dangerC, emberC, smoothstep(0.32, 0.82, nW) * (0.5 + 0.5 * uProg)), 0.76);',
      '      float dA = inMask * ((0.14 + 0.18 * uProg) * (0.48 + 0.52 * nW));',
      '      float sA = outMask * (0.16 * (0.55 + 0.45 * nW));',
      '      col = mix(mix(mix(mix(safeC, dCol, inMask), inkC, inkSep * 0.58), safeRimC, rimSep * 0.72), goldC, expWave * 0.88);',
      '      alpha = dA + sA + inkSep * 0.36 + rimSep * 0.50 + expWave * 0.62;',
      '    }',
      '  } else if (uMode < 2.5) {',
      '    float a6 = mod(ang + 6.2831853, 6.2831853) / 1.0471975;',
      '    float sliceIdx = floor(a6), frac = fract(a6);',
      '    float seam = (1.0 - smoothstep(0.0, 0.024, frac)) + smoothstep(0.976, 1.0, frac);',
      '    bool isDanger = (uParam1 > 0.5) ? (mod(sliceIdx, 2.0) > 0.5) : (mod(sliceIdx, 2.0) <= 0.5);',
      '    float outerEdge = exp(-pow((rw - 0.96) / 0.02, 2.0));',
      '    col = isDanger ? mix(inkC, mix(dangerC, emberC, nW * uProg), 0.72) : safeC;',
      '    alpha = isDanger ? ((0.12 + 0.16 * uProg) * (0.5 + 0.5 * nW)) : (0.09 * nW);',
      '    col = mix(col, isDanger ? goldC : safeRimC, clamp(seam * 0.55 + outerEdge * 0.4, 0.0, 1.0));',
      '    alpha += seam * 0.32 + outerEdge * 0.36;',
      '  } else if (uMode < 3.5) {',
      '    float dAng = abs(atan(sin(ang), cos(ang))), halfA = max(0.2, uParam1);',
      '    float inCone = 1.0 - smoothstep(halfA - 0.05, halfA + 0.015, dAng);',
      '    float coneRim = smoothstep(halfA - 0.055, halfA - 0.015, dAng) * (1.0 - smoothstep(halfA - 0.015, halfA + 0.02, dAng));',
      '    float outerArc = exp(-pow((rw - 0.93) / 0.024, 2.0));',
      '    float waveR = exp(-pow((rw - uProg * 0.93) / 0.026, 2.0));',
      '    float inkWash = smoothstep(0.18, 0.92, rw) * (0.10 + 0.16 * uProg) * (0.5 + 0.5 * nW);',
      '    col = mix(inkC, dangerC, smoothstep(0.25, 0.85, rw) * 0.75 + 0.15);',
      '    col = mix(col, goldC, clamp(waveR * 0.85 + outerArc * 0.5 + coneRim * 0.35, 0.0, 1.0));',
      '    alpha = (inCone * (inkWash + waveR * 0.62 + outerArc * 0.52) + coneRim * 0.52 * smoothstep(0.12, 0.35, rw)) * (1.0 - smoothstep(0.96, 1.0, rw));',
      '  }',
      '  if (alpha < 0.012) discard;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.74));',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');
    const zoneMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProg: { value: 0 },
        uMode: { value: 0 },
        uParam1: { value: 0 },
        uParam2: { value: 0 }
      },
      vertexShader: beamVert,
      fragmentShader: zoneFrag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide
    });
    const zoneMesh = new THREE.Mesh(geo, zoneMat);
    zoneMesh.position.y = 0.055;
    zoneMesh.visible = false;
    zoneMesh.frustumCulled = false;
    zoneMesh.renderOrder = 2;
    scene.add(zoneMesh);
    /* v277: Three.js 3D GLSL 삼재 파동 안전/위험 띠 3개 */
    const bandFrag = [
      'precision mediump float; uniform float uTime, uProg, uSafe; varying vec2 vUv;',
      'float _sh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float _sn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(_sh(i),_sh(i+vec2(1.,0.)),f.x),mix(_sh(i+vec2(0.,1.)),_sh(i+vec2(1.,1.)),f.x),f.y); }',
      'void main() {',
      '  float n1 = _sn(vec2(vUv.x * 5.5, vUv.y * 14.0 - uTime * 2.2));',
      '  float n2 = _sn(vec2(vUv.x * 13.0 + 1.7, vUv.y * 28.0 - uTime * 4.5));',
      '  float fbm = n1 * 0.62 + n2 * 0.38;',
      '  float ex = abs(vUv.x - 0.5) * 2.0 + (fbm - 0.5) * 0.14;',
      '  float ey = abs(vUv.y - 0.5) * 2.0;',
      '  float body = 1.0 - smoothstep(0.80, 0.98, ex);',
      '  float inkBorder = exp(-pow((ex - 0.88) / 0.055, 2.0)) * (0.65 + 0.35 * n2);',
      '  float edgeFadeY = 1.0 - smoothstep(0.68, 0.98, ey);',
      '  vec3 inkC = vec3(0.05, 0.03, 0.04);',
      '  vec3 safeC = mix(vec3(0.07, 0.30, 0.25), vec3(0.18, 0.54, 0.42), fbm);',
      '  vec3 warnC = mix(vec3(0.36, 0.06, 0.05), vec3(0.76, 0.22, 0.09), fbm * (0.45 + 0.55 * uProg));',
      '  vec3 col = mix(uSafe > 0.5 ? safeC : warnC, inkC, inkBorder * 0.55);',
      '  float fill = body * (uSafe > 0.5 ? (0.06 + 0.08 * fbm) : ((0.09 + 0.15 * uProg) * (0.45 + 0.55 * fbm)));',
      '  float a = (fill + inkBorder * (uSafe > 0.5 ? 0.22 : (0.28 + 0.14 * uProg))) * edgeFadeY;',
      '  if (a < 0.012) discard;',
      '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.44));',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');
    const bandPool = [];
    for (let i = 0; i < 3; i++) {
      const bMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uProg: { value: 0 }, uSafe: { value: 0 } },
        vertexShader: beamVert,
        fragmentShader: bandFrag,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide
      });
      const bMesh = new THREE.Mesh(geo, bMat);
      bMesh.position.y = 0.053;
      bMesh.visible = false;
      bMesh.frustumCulled = false;
      bMesh.renderOrder = 2;
      scene.add(bMesh);
      bandPool.push(bMesh);
    }
    /* v277: 3D 저주 혈석 기물 풀 (수묵 핏빛 소용돌이/균열 바닥 오라 + 부유하는 3D 혈석 수정·위성·고리) */
    const wardVortexTex = loadTex('assets/fx-sumie/boss_blood_vortex.webp');
    const wardCrackTex = loadTex('assets/fx-sumie/boss_crimson_crack.webp');
    const wardCrystalGeo = new THREE.OctahedronGeometry(0.28, 0);
    wardCrystalGeo.scale(0.85, 1.85, 0.85);
    const wardInnerGeo = new THREE.OctahedronGeometry(0.18, 0);
    wardInnerGeo.scale(0.85, 1.8, 0.85);
    const wardHaloGeo = new THREE.TorusGeometry(0.50, 0.022, 12, 36);
    const wardShardGeo = new THREE.OctahedronGeometry(0.085, 0);
    const wardCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x38080c, emissive: 0xd92420, emissiveIntensity: 1.45,
      roughness: 0.24, metalness: 0.55, flatShading: true
    });
    const wardInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffa488, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
        const _energyMats = [];
    const mkEnergyMat = (hex, op, side) => {
      const colVal = new THREE.Color(hex);
      const sm = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: colVal }, uOpacity: { value: op }, uTime: { value: 0 } },
        vertexShader: BOSS_ENERGY_VERT, fragmentShader: BOSS_ENERGY_FRAG,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        side: side || THREE.DoubleSide
      });
      sm.color = colVal;
      _energyMats.push(sm);
      return sm;
    };
    const wardHaloMat = mkEnergyMat(0xd94832, 0.56);
    const wardShardMat = new THREE.MeshBasicMaterial({
      color: 0xff7054, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const cursedWardPool = [];
    for (let wi = 0; wi < 10; wi++) {
      const wg = new THREE.Group();
      const crackMat = new THREE.MeshBasicMaterial({
        map: wardCrackTex, transparent: true, opacity: 0.75,
        depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
      const crackMesh = new THREE.Mesh(geo, crackMat);
      crackMesh.position.y = 0.052;
      crackMesh.renderOrder = 2;
      const vortexMat = new THREE.MeshBasicMaterial({
        map: wardVortexTex, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
      const vortexMesh = new THREE.Mesh(geo, vortexMat);
      vortexMesh.position.y = 0.056;
      vortexMesh.renderOrder = 3;
      const crystalGrp = new THREE.Group();
      crystalGrp.position.y = 0.78;
      const crystalMesh = new THREE.Mesh(wardCrystalGeo, wardCrystalMat);
      const innerMesh = new THREE.Mesh(wardInnerGeo, wardInnerMat);
      const haloMesh = new THREE.Mesh(wardHaloGeo, wardHaloMat);
      haloMesh.rotation.x = Math.PI * 0.42;
      const shards = [];
      for (let si = 0; si < 3; si++) {
        const sm = new THREE.Mesh(wardShardGeo, wardShardMat);
        crystalGrp.add(sm);
        shards.push(sm);
      }
      crystalGrp.add(crystalMesh, innerMesh, haloMesh);
      wg.add(crackMesh, vortexMesh, crystalGrp);
      wg.visible = false;
      wg.frustumCulled = false;
      scene.add(wg);
      cursedWardPool.push({
        group: wg, crackMesh: crackMesh, crackMat: crackMat,
        vortexMesh: vortexMesh, vortexMat: vortexMat,
        crystalGrp: crystalGrp, haloMesh: haloMesh, shards: shards,
        hasGlb: false, glbModel: null
      });
    }
    /* v277: 구미호 원혼 흡수(soulOrbs) 3D 입체 원혼 구슬 + 3D 여우불 고리 + 보스 연결 광선 풀 */
    const soulOrbGeo = new THREE.IcosahedronGeometry(0.36, 1);
    const soulOrbRingGeo = new THREE.TorusGeometry(0.58, 0.024, 12, 36);
    const soulBeamGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
    soulBeamGeo.rotateX(Math.PI * 0.5);
    const soulOrbMat = new THREE.MeshStandardMaterial({
      color: 0x2c0618, emissive: 0xff2848, emissiveIntensity: 1.65,
      roughness: 0.22, metalness: 0.35, flatShading: true
    });
    const soulOrbShellMat = new THREE.MeshBasicMaterial({
      color: 0xff6880, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const soulOrbRingMat = mkEnergyMat(0x3ec8d8, 0.54);
    const soulBeamMat = mkEnergyMat(0x4ad6e6, 0.46);
    const soulOrbPool = [];
    for (let si = 0; si < 6; si++) {
      const sg = new THREE.Group();
      const decMat = new THREE.MeshBasicMaterial({
        map: wardVortexTex, transparent: true, opacity: 0.80,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
      const decMesh = new THREE.Mesh(geo, decMat);
      decMesh.position.y = 0.058;
      decMesh.renderOrder = 3;
      const orbGrp = new THREE.Group();
      orbGrp.position.y = 0.85;
      const coreMesh = new THREE.Mesh(soulOrbGeo, soulOrbMat);
      const shellMesh = new THREE.Mesh(soulOrbGeo, soulOrbShellMat);
      shellMesh.scale.setScalar(1.32);
      const r1 = new THREE.Mesh(soulOrbRingGeo, soulOrbRingMat);
      r1.rotation.x = Math.PI * 0.42;
      const r2 = new THREE.Mesh(soulOrbRingGeo, soulOrbRingMat);
      r2.rotation.set(-Math.PI * 0.35, Math.PI * 0.3, 0);
      orbGrp.add(coreMesh, shellMesh, r1, r2);
      sg.add(decMesh, orbGrp);
      sg.visible = false;
      sg.frustumCulled = false;
      scene.add(sg);
      const beam = new THREE.Mesh(soulBeamGeo, soulBeamMat);
      beam.visible = false;
      beam.frustumCulled = false;
      scene.add(beam);
      soulOrbPool.push({ group: sg, decMesh: decMesh, orbGrp: orbGrp, r1: r1, r2: r2, beam: beam });
    }
    /* v277: 3D 혈월 멸살 엄폐 석비 + 3D 연쇄 낙뢰 번개 말뚝 풀 */
    const jadeVortexTex = loadTex('assets/fx-sumie/jade_vortex.webp');
    const losPillarGeo = new THREE.BoxGeometry(0.95, 2.35, 0.65);
    const losCapGeo = new THREE.BoxGeometry(1.12, 0.22, 0.80);
    const losRuneGeo = new THREE.BoxGeometry(0.18, 1.65, 0.68);
    const losStoneMat = new THREE.MeshStandardMaterial({ color: 0x262830, roughness: 0.78, metalness: 0.15, flatShading: true });
    const losRuneMat = mkEnergyMat(0x38c892, 0.60);
    const losShadowMat = mkEnergyMat(0x2cb884, 0.22);
    const losPillarPool = [];
    for (let li = 0; li < 2; li++) {
      const lg = new THREE.Group();
      const body = new THREE.Mesh(losPillarGeo, losStoneMat);
      body.position.y = 1.18;
      const cap = new THREE.Mesh(losCapGeo, losStoneMat);
      cap.position.y = 2.40;
      const rune = new THREE.Mesh(losRuneGeo, losRuneMat);
      rune.position.y = 1.22;
      const shPlane = new THREE.Mesh(geo, losShadowMat);
      shPlane.position.set(0, 0.059, 5.2);
      shPlane.scale.set(2.4, 1, 5.2);
      shPlane.renderOrder = 3;
      lg.add(body, cap, rune, shPlane);
      lg.visible = false;
      lg.frustumCulled = false;
      scene.add(lg);
      losPillarPool.push({ group: lg, shPlane: shPlane, fallback: [body, cap, rune] });
    }
    const stakeCrystalGeo = new THREE.OctahedronGeometry(0.30, 0);
    stakeCrystalGeo.scale(0.65, 2.3, 0.65);
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0x0d2c44, emissive: 0x4ad8ff, emissiveIntensity: 1.55, roughness: 0.22, metalness: 0.45, flatShading: true });
    const stakeBeamMat = mkEnergyMat(0x70c8e8, 0.56);
    const chainStakePool = [];
    for (let ki = 0; ki < 2; ki++) {
      const kg = new THREE.Group();
      const decMat = new THREE.MeshBasicMaterial({ map: jadeVortexTex, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide });
      const dec = new THREE.Mesh(geo, decMat);
      dec.position.y = 0.058;
      dec.renderOrder = 3;
      const cry = new THREE.Mesh(stakeCrystalGeo, stakeMat);
      cry.position.y = 0.92;
      kg.add(dec, cry);
      kg.visible = false;
      kg.frustumCulled = false;
      scene.add(kg);
      chainStakePool.push({ group: kg, dec: dec, cry: cry });
    }
    const chainStakeBeam = new THREE.Mesh(soulBeamGeo, stakeBeamMat);
    chainStakeBeam.visible = false;
    chainStakeBeam.frustumCulled = false;
    scene.add(chainStakeBeam);

    const sealActiveMat = new THREE.MeshStandardMaterial({
      color: 0x0b3a2e, emissive: 0x4f9e86, emissiveIntensity: 1.35,
      roughness: 0.26, metalness: 0.42, flatShading: true
    });
    const sealWaitMat = new THREE.MeshStandardMaterial({
      color: 0x1e1836, emissive: 0x7c6cb8, emissiveIntensity: 0.72,
      roughness: 0.38, metalness: 0.35, flatShading: true
    });
    const sealLinkMat = mkEnergyMat(0x9a7ad8, 0.42);
    const sealGlowTex = createSoftGlowTex(THREE);
    const sealNodePool = [];
    for (let ni = 0; ni < 3; ni++) {
      const ng = new THREE.Group();
      const decMat = new THREE.MeshBasicMaterial({
        map: jadeVortexTex, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
      const dec = new THREE.Mesh(geo, decMat);
      dec.position.y = 0.058;
      dec.renderOrder = 3;
      const cry = new THREE.Mesh(stakeCrystalGeo, sealActiveMat);
      cry.position.y = 0.95;
      const glowMat = new THREE.MeshBasicMaterial({
        map: sealGlowTex, color: 0x3f8f79, transparent: true, opacity: 0.30,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false
      });
      const glowMesh = new THREE.Mesh(geo, glowMat);
      glowMesh.position.y = 0.062;
      glowMesh.renderOrder = 4;
      ng.add(dec, cry, glowMesh);
      ng.visible = false;
      ng.frustumCulled = false;
      scene.add(ng);
      sealNodePool.push({ group: ng, dec: dec, decMat: decMat, cry: cry, glowMesh: glowMesh, glowMat: glowMat, hasGlb: false, glbModel: null });
    }
    const sealLinkPool = [];
    for (let li = 0; li < 2; li++) {
      const lb = new THREE.Mesh(soulBeamGeo, sealLinkMat);
      lb.visible = false;
      lb.frustumCulled = false;
      scene.add(lb);
      sealLinkPool.push(lb);
    }

    /* v401: 공용 GLSL 수묵-룬 링 셰이더 팩토리 (구식 단색 플라스틱 토러스 4종 전면 교체) */
    const makeRuneRingMat = function (hexCol, tickCount, speed, thickness, baseOpacity) {
      return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(hexCol) },
          uOpacity: { value: baseOpacity != null ? baseOpacity : 0.68 },
          uTicks: { value: tickCount || 8.0 },
          uSpeed: { value: speed || 2.2 },
          uThick: { value: thickness || 0.036 }
        },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'precision mediump float;',
          'uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform float uTicks; uniform float uSpeed; uniform float uThick;',
          'varying vec2 vUv;',
          'void main() {',
          '  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;',
          '  float ang = atan(p.y, p.x);',
          '  float wob = 0.014 * sin(ang * 5.0 + uTime * 1.4) + 0.008 * cos(ang * 11.0 - uTime * 2.0);',
          '  float rr = r + wob;',
          '  float inkHalo = exp(-pow((rr - 0.86) / (uThick * 2.1), 2.0));',
          '  float mainRing = exp(-pow((rr - 0.86) / uThick, 2.0));',
          '  float brushMod = 0.58 + 0.42 * sin(ang * uTicks + uTime * uSpeed);',
          '  float fineArc = exp(-pow((rr - 0.77) / (uThick * 0.55), 2.0)) * smoothstep(0.25, 0.85, sin(ang * 3.0 - uTime * uSpeed * 0.6));',
          '  float a = (inkHalo * 0.42 + mainRing * brushMod * 0.82 + fineArc * 0.36) * uOpacity;',
          '  if (a < 0.012) discard;',
          '  vec3 col = mix(vec3(0.05, 0.04, 0.05), uColor, clamp(mainRing * 0.9 + fineArc * 0.7, 0.0, 1.0));',
          '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.78));',
          '  #include <tonemapping_fragment>',
          '  #include <colorspace_fragment>',
          '}'
        ].join('\n')
      });
    };
    const riteRingMat = makeRuneRingMat(0x4a9e86, 6.0, 2.0, 0.034, 0.68);
    const riteAnchor = new THREE.Group();
    const riteDecMat = new THREE.MeshBasicMaterial({
      map: jadeVortexTex, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
    });
    const riteDec = new THREE.Mesh(geo, riteDecMat);
    riteDec.position.y = 0.056;
    riteDec.renderOrder = 3;
    const riteRing = new THREE.Mesh(geo, riteRingMat);
    riteRing.position.y = 0.068;
    riteRing.renderOrder = 4;
    riteAnchor.add(riteDec, riteRing);
    riteAnchor.visible = false;
    riteAnchor.frustumCulled = false;
    scene.add(riteAnchor);

    /* v280: 결계 기둥(soak) & 결계 조임(shrink) 3D GLSL 빛기둥 + 토러스 풀 (3슬롯) */
    const soakColGeo = new THREE.CylinderGeometry(0.32, 0.56, 4.6, 16, 1, true);
    const soakColFrag = [
      'precision mediump float; uniform float uTime, uProg; varying vec2 vUv;',
      'float _kh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float _kn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(_kh(i),_kh(i+vec2(1.,0.)),f.x),mix(_kh(i+vec2(0.,1.)),_kh(i+vec2(1.,1.)),f.x),f.y); }',
      'void main() {',
      '  float vFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.42, 0.96, vUv.y));',
      '  float n = _kn(vec2(vUv.x * 10.0 + uTime * 1.6, vUv.y * 7.0 - uTime * 2.8)) * 0.65 + _kn(vec2(vUv.x * 22.0 - uTime * 2.2, vUv.y * 14.0 - uTime * 5.0)) * 0.35;',
      '  float wisp = smoothstep(0.28, 0.86, n);',
      '  vec3 col = mix(vec3(0.08, 0.06, 0.05), mix(vec3(0.72, 0.48, 0.16), vec3(0.92, 0.76, 0.42), uProg * 0.55), wisp);',
      '  float alpha = vFade * (0.14 + 0.54 * wisp) * (0.45 + 0.28 * uProg);',
      '  if (alpha < 0.015) discard;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.62));',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');
    const soakColMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uProg: { value: 0.5 } },
      vertexShader: beamVert,
      fragmentShader: soakColFrag,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const soakHaloMat = makeRuneRingMat(0xc89a44, 6.0, -2.2, 0.036, 0.68);
    const soakPillarPool = [];
    for (let si = 0; si < 3; si++) {
      const sg = new THREE.Group();
      const colMesh = new THREE.Mesh(soakColGeo, soakColMat);
      colMesh.position.y = 2.3;
      colMesh.renderOrder = 4;
      const decMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.42 }, uColor: { value: new THREE.Color(0xc4943e) } }, vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG, transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.DoubleSide });
      const dec = new THREE.Mesh(geo, decMat);
      dec.position.y = 0.057;
      dec.renderOrder = 3;
      const halo = new THREE.Mesh(geo, soakHaloMat);
      halo.position.y = 0.18;
      halo.renderOrder = 4;
      sg.add(colMesh, dec, halo);
      sg.visible = false;
      sg.frustumCulled = false;
      scene.add(sg);
      soakPillarPool.push({ group: sg, colMesh: colMesh, dec: dec, halo: halo });
    }

    /* v280: 혈사슬 결속(tether) 3D 붉은 사슬 광선 + 절단 경계 3D 링 */
    const tetherBeamMat = mkEnergyMat(0xd97a42, 0.60);
    const tetherBeam = new THREE.Mesh(soulBeamGeo, tetherBeamMat);
    tetherBeam.visible = false;
    tetherBeam.frustumCulled = false;
    tetherBeam.renderOrder = 5;
    scene.add(tetherBeam);
    const tetherRingMat = makeRuneRingMat(0xc44c3a, 8.0, 1.8, 0.028, 0.64);
    const tetherRing = new THREE.Mesh(geo, tetherRingMat);
    tetherRing.position.y = 0.064;
    tetherRing.visible = false;
    tetherRing.frustumCulled = false;
    tetherRing.renderOrder = 4;
    scene.add(tetherRing);
    /* v409: 흑월 흡인(vortexPull) 3D 바닥 GLSL 청옥 탈출 룬 경계 (2D 점선 타원 완전 대체) */
    const vortexBoundMat = makeRuneRingMat(0x3e9e86, 8.0, 1.8, 0.028, 0.66);
    const vortexBoundRing = new THREE.Mesh(geo, vortexBoundMat);
    vortexBoundRing.position.y = 0.066;
    vortexBoundRing.visible = false;
    vortexBoundRing.frustumCulled = false;
    vortexBoundRing.renderOrder = 4;
    scene.add(vortexBoundRing);

    /* v280: 삼연격(rhythm) 3D 수축 패링 토러스 링 + 목표 내측 링 */
    const rhythmGroup = new THREE.Group();
    const rhythmOuterMat = makeRuneRingMat(0x4ca88e, 6.0, 3.2, 0.024, 0.68);
    const rhythmInnerMat = makeRuneRingMat(0xdcb868, 8.0, -2.5, 0.026, 0.72);
    const rhythmOuter = new THREE.Mesh(geo, rhythmOuterMat);
    rhythmOuter.position.y = 0.078;
    rhythmOuter.renderOrder = 5;
    const rhythmInner = new THREE.Mesh(geo, rhythmInnerMat);
    rhythmInner.position.y = 0.068;
    rhythmInner.scale.set(1.05, 1, 1.05);
    rhythmInner.renderOrder = 4;
    const rhythmDecMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.24 }, uColor: { value: new THREE.Color(0x5fa890) } }, vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG, transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.DoubleSide });
    const rhythmDec = new THREE.Mesh(geo, rhythmDecMat);
    rhythmDec.position.y = 0.056;
    rhythmDec.renderOrder = 3;
    rhythmGroup.add(rhythmOuter, rhythmInner, rhythmDec);
    rhythmGroup.visible = false;
    rhythmGroup.frustumCulled = false;
    scene.add(rhythmGroup);

    /* v400: 보스 빈틈(openUntil) AAA 3D 수묵-금박 파훼 진법(카운트다운 셰이더 아크 + 역회전 만다라 + 상승 금빛 파편 4기) */
    const openRing = new THREE.Group();
    const openRingMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFrac: { value: 1 },
        uOpacity: { value: 0.9 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uFrac;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x); // -PI..PI
          float normA = fract((ang + 1.5707963) / 6.2831853);
          /* v597: 단색 2중 원 제거 — 부드러운 먹금박 카운트다운 안개 호 */
          float nWob = 0.025 * sin(ang * 5.0 + uTime * 1.8) + 0.015 * cos(ang * 9.0 - uTime * 2.4);
          float rr = r + nWob;
          float outerBand = exp(-pow((rr - 0.82) / 0.055, 2.0));
          float inArc = step(normA, max(0.02, uFrac));
          float tipGlow = exp(-pow(abs(normA - uFrac) / 0.045, 2.0)) * outerBand * 0.72;
          float softPool = exp(-rr * rr * 3.6) * 0.14;
          vec3 goldCol = vec3(0.76, 0.56, 0.24);
          vec3 jadeCol = vec3(0.20, 0.58, 0.48);
          vec3 hotCol  = vec3(0.94, 0.82, 0.54);
          float alpha = (outerBand * (0.08 + 0.46 * inArc) + tipGlow + softPool) * uOpacity;
          vec3 col = mix(goldCol, jadeCol, softPool * 1.4) + hotCol * tipGlow * 0.35;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const openSigilMesh = new THREE.Mesh(geo, openRingMat);
    openSigilMesh.position.y = 0.065;
    openSigilMesh.renderOrder = 4;
    openRing.add(openSigilMesh);

    const openMandalaMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.24 }, uColor: { value: new THREE.Color(0x5fa890) } }, vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const openMandalaMesh = new THREE.Mesh(geo, openMandalaMat);
    openMandalaMesh.position.y = 0.058;
    openMandalaMesh.renderOrder = 3;
    openRing.add(openMandalaMesh);

    const openMotes = [];
    const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b0, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    for (let mi = 0; mi < 4; mi++) {
      const m = new THREE.Mesh(moteGeo, moteMat);
      m.renderOrder = 5;
      openRing.add(m);
      openMotes.push(m);
    }
    openRing.userData = { sigil: openSigilMesh, mandala: openMandalaMesh, mandalaMat: openMandalaMat, motes: openMotes, moteMat: moteMat };
    openRing.visible = false;
    openRing.frustumCulled = false;
    scene.add(openRing);

    // Models share the scenery loader's geometry and textures. Only detach clones.
    // The cut edge is 0.15 world units past the centre, exactly as in the hit test.
    const shoulderWard = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.45 }, uColor: { value: new THREE.Color(0xc85a32) } },
      vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide
    }));
    shoulderWard.position.y = 0.057;
    shoulderWard.renderOrder = 3;
    this.shoulderWard = shoulderWard;
    this.signatureProps = new THREE.Group();
    scene.add(this.signatureProps);
    this.propAssets = import('./glbprops.js?v=v662').then(async ({loadPropModel, clonePropModel}) => {
      const entries = await Promise.all(['interactiveBelfry','bellGate','lantern','bronzeCenser','interactiveBloodstone','../weapons/baekgol_glaive','../weapons/cheonyeo_flame','forma_los_stele','forma_bloodstone','forma_thunder_stake','forma_seal_crystal','forma_soul_orb','forma_soak_altar'].map(async key => {
        try { return [key, await loadPropModel(key + '.glb?v=v662')]; } catch (_) { return [key, null]; }
      }));
      const map = new Map(entries);
      /* v406: Forma v0.4.5 프로시저럴 3D GLB 에셋을 보스 기믹 풀(석비·혈석·번개말뚝)에 자동 마운트 */
      const steleTpl = map.get('forma_los_stele');
      if (steleTpl && losPillarPool) {
        losPillarPool.forEach(function (slot) {
          const m = clonePropModel(steleTpl);
          m.scale.setScalar(0.95);
          slot.group.add(m);
          if (slot.fallback) slot.fallback.forEach(function (fb) { fb.visible = false; });
        });
      }
      const stakeTpl = map.get('forma_thunder_stake');
      if (stakeTpl && chainStakePool) {
        chainStakePool.forEach(function (slot) {
          const m = clonePropModel(stakeTpl);
          m.scale.setScalar(1.0);
          slot.group.add(m);
          if (slot.cry) slot.cry.visible = false;
        });
      }
      const bloodTpl = map.get('forma_bloodstone');
      if (bloodTpl && cursedWardPool) {
        cursedWardPool.forEach(function (slot) {
          const m = clonePropModel(bloodTpl);
          m.scale.setScalar(0.92);
          m.traverse(function (o) {
            if (!o.isMesh || !o.material) return;
            const fix = function (mat) { const c = mat.clone(); if (c.color) c.color.setRGB(1.7, 1.15, 1.25); c.roughness = 0.42; c.metalness = 1.0; c.flatShading = true; c.envMapIntensity = 1.2; if (c.normalScale) c.normalScale.set(1.35, 1.35); if (c.emissive) { c.emissive.setHex(0xc81e1e); c.emissiveIntensity = 1.15; c.emissiveMap = boostVeinMap(THREE, c.emissiveMap) || c.emissiveMap; } c.needsUpdate = true; return c; };
            o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
            slot.bloodMats = (slot.bloodMats || []).concat((Array.isArray(o.material) ? o.material : [o.material]).filter(function (mm) { return mm && mm.emissive; }));
          });
          slot.group.add(m);
          slot.hasGlb = true;
          slot.glbModel = m;
          if (slot.crystalGrp) { slot.crystalGrp.visible = true; slot.crystalGrp.children.forEach(function (ch) { if (ch !== slot.haloMesh) ch.visible = false; }); } if (slot.haloMesh) { slot.haloMesh.visible = true; slot.haloMesh.position.y = -0.62; slot.haloMesh.rotation.x = Math.PI / 2; slot.haloMesh.scale.setScalar(1.18); } /* v639: 후광 유지 · v642: 후광 고리를 결정 허리에서 바닥 진법 위로 내려 본체 실루엣과 분리 */
        });
      }
      const sealTpl = map.get('forma_seal_crystal');
      if (sealTpl && sealNodePool) {
        sealNodePool.forEach(function (slot) {
          const m = clonePropModel(sealTpl);
          m.scale.setScalar(1.0);
          slot.group.add(m);
          slot.hasGlb = true;
          slot.glbModel = m;
          if (slot.cry) slot.cry.visible = false;
        });
      }
      const orbTpl = map.get('forma_soul_orb');
      if (orbTpl && soulOrbPool) {
        soulOrbPool.forEach(function (slot) {
          const m = clonePropModel(orbTpl);
          m.scale.setScalar(0.95);
          slot.group.add(m);
          if (slot.orbGrp) slot.orbGrp.visible = false;
        });
      }
      const altarTpl = map.get('forma_soak_altar');
      if (altarTpl && soakPillarPool) {
        soakPillarPool.forEach(function (slot) {
          const m = clonePropModel(altarTpl);
          m.scale.setScalar(1.0);
          slot.group.add(m);
        });
      }
      return map;
    });
    const telegraphs3d = createBossTelegraph3D(THREE, scene, geo);
    this.ground3d = {
      bossMandala, sweepMesh, telegraphs3d, hazardPool, impactPool, beamPool, zoneMesh, bandPool,
      cursedWardPool, soulOrbPool, losPillarPool, chainStakePool, chainStakeBeam,
      sealNodePool, sealLinkPool, sealActiveMat, sealWaitMat,
      riteAnchor, riteDec, riteRing, riteRingMat, soakHaloMat, rhythmInnerMat,
      soakPillarPool, soakColMat,
      tetherBeam, tetherBeamMat, tetherRing, tetherRingMat, vortexBoundRing, vortexBoundMat,
      rhythmGroup, rhythmOuter, rhythmOuterMat, rhythmInner, rhythmDec,
      openRing, openRingMat, _energyMats
    };
  }

  spawnImpact3D(x, z, r, dur) {
    const g = this.ground3d;
    if (!g) return;
    let slot = g.impactPool.find(function (s) { return !s.active; });
    if (!slot) slot = g.impactPool.reduce(function (a, b) { return a.t > b.t ? a : b; });
    slot.active = true;
    slot.x = x; slot.z = z; slot.r = r || 3.0;
    slot.t = 0; slot.dur = dur || 1.25;
    slot.seed = Math.random() * 6.28;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.060, z);
    slot.mesh.rotation.y = slot.seed;
  }

  syncGround3D(boss, hazards, t, dt, slamR, wards, hero, shrinkPillars, opts) {
    const g = this.ground3d;
    if (!g) return;
    if (g._energyMats) { for (let _ei = 0; _ei < g._energyMats.length; _ei++) g._energyMats[_ei].uniforms.uTime.value = t || 0; }
    const rite = boss?.alive && (boss.signature || (boss.trial?.props && boss.trial)) || null;
    const ward = this.shoulderWard;
    ward.visible = rite?.kind === 'shoulder';
    if (ward.visible) {
      ward.position.set(boss.x,0.057,boss.z);
      ward.scale.set(5,1,5);
      ward.rotation.y = -(rite.angle + rite.side * Math.PI / 2);
      const _wo = 0.5 + 0.45 * clamp(rite.time / rite.duration,0,1); if (ward.material.uniforms) { ward.material.uniforms.uOpacity.value = _wo; ward.material.uniforms.uTime.value = rite.time || 0; } else ward.material.opacity = _wo;
    }
    if (rite !== this.visibleSignature) {
      this.visibleSignature = rite;
      this.signatureProps.clear();
      if (rite?.props.length) {
        for (const p of rite.props) if (this._THREE) addRitePropBeacon(this._THREE, this.signatureProps, p);
        this.propAssets.then(assets => {
          if (this.visibleSignature !== rite) return;
          for (const p of rite.props) {
            const asset = assets.get(p.model);
            if (!asset) continue;
            const model = asset.scene.clone();
            const scale = p.height / asset.height;
            model.scale.multiplyScalar(scale);
            model.position.set(p.x - asset.center.x * scale, -asset.base * scale, p.z - asset.center.z * scale);
            tintRitePropModel(this._THREE, model, p);
            model.userData.anchor = model.position.clone();
            model.userData.riteProp = p;
            model.visible = !p.used;
            this.signatureProps.add(model);
          }
        });
      }
    }
    for (const model of this.signatureProps.children) {
      const p = model.userData.riteProp, anchor = model.userData.anchor;
      model.visible = !p.used;
      if (model.material?.uniforms?.uTime) model.material.uniforms.uTime.value = t || 0;
      if (model.userData.beaconCore && model.visible) { model.position.y = model.userData.baseY + Math.sin((t || 0) * 3.4 + p.x) * 0.14; model.rotation.y = (t || 0) * 1.4; }
      if (!anchor) continue;
      if (rite?.kind === 'shoulder') model.position.y = anchor.y + 0.6 + clamp(rite.time / rite.duration, 0, 1);
      if (rite?.kind === 'sheath' && hero) {
        const u = rite.beat === 0 ? 0 : rite.beat === 1 ? clamp(rite.time / rite.duration, 0, 1) : 1;
        model.position.set(anchor.x + (hero.x - p.x)*u, anchor.y + 1.4, anchor.z + (hero.z - p.z)*u);
      }
    }
    /* 1) 보스 메인 마법진 (내려찍기·영창·기모으기·부적 난사) — 바닥에 깔려 주인공/보스를 절대 가리지 않음 */
    const bm = g.bossMandala;
    const sw = g.sweepMesh;
    if (boss && boss.alive && !boss.hidden) {
      let show = false, bx = boss.x, bz = boss.z, R = 2.6, rot = (t || 0) * 0.65, op = 0.72;
      if (rite?.target && (rite.tracking || (rite.kind === 'lamps' && rite.beat < 2))) {
        show = true; bx = rite.target.x; bz = rite.target.z;
        R = rite.kind === 'pearls' ? 1.65 : 2.4;
        op = 0.7 + 0.2 * Math.sin(t * 10); rot = t * 0.8;
      } else if (rite?.kind === 'sheath') {
        show = true; R = rite.beat === 1 ? 3 : 1.8; rot = t * (rite.beat === 2 ? -1 : 2);
        op = 0.7 + 0.2 * Math.sin(t * 8);
      } else if (boss.state === 'chant' && boss.chant) {
        show = true; bx = boss.x; bz = boss.z;
        R = 2.7 + 0.25 * Math.sin((t || 0) * 4); rot = (t || 0) * 0.55; op = 0.78;
      } else if (boss.state === 'soulOrbs' && boss.soulOrbs) {
        const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.soulOrbs.dur), 0, 1);
        show = true; bx = boss.x; bz = boss.z;
        R = 3.6 - 0.8 * u; rot = -(t || 0) * 1.3; op = 0.62 + 0.30 * u;
      } else if (boss.state === 'clones') {
        show = true; bx = boss.x; bz = boss.z;
        R = 2.6 + 0.35 * Math.sin((t || 0) * 5.0); rot = (t || 0) * 0.9; op = 0.65;
      } else if (boss.trial && (boss.trial.kind === 'hunt' || boss.trial.kind === 'feint')) {
        const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.trial.duration || 1.5), 0, 1);
        show = true; bx = boss.x; bz = boss.z;
        R = boss.trial.kind === 'feint' ? (boss.trial.beat ? 2.4 + 0.4 * Math.sin((t || 0) * 14) : 3.4 - 1.0 * u) : 2.8;
        rot = (t || 0) * (boss.trial.beat ? 2.6 : -1.2);
        op = 0.55 + 0.38 * u;
      }
      bm.visible = show;
      if (show) {
        bm.position.set(bx, 0.056, bz);
        bm.scale.set(R, 1, R);
        bm.rotation.y = rot;
        if (bm.material.uniforms) { bm.material.uniforms.uOpacity.value = op; bm.material.uniforms.uTime.value = (t || 0); } else bm.material.opacity = op;
      }
      /* 1.5) v0.53 언월 횡참 수묵 초승달 3D 바닥 데칼 (주인공/보스 아래) */
      if (sw) {
        if (rite?.kind === 'shoulder') {
          sw.visible = true;
          sw.position.set(boss.x, 0.06, boss.z);
          sw.scale.set(5, 1, 5);
          sw.rotation.y = -(rite.angle + rite.side * Math.PI / 2);
          sw.material.opacity = 0.55 + 0.4 * clamp(rite.time / rite.duration, 0, 1);
        } else {
          sw.visible = false;
        }
      }
    } else {
      bm.visible = false;
      if (sw) sw.visible = false;
    }

    /* 1.8) v277: 3D GLSL 빔·구역·삼재 파동 셰이더 동기화 (캐릭터 아래 y=0.055) */
    if (g.telegraphs3d) g.telegraphs3d.update(boss, t, slamR, opts, hero);
    const bp = g.beamPool;
    if (bp && bp.length >= 2) {
      bp[0].visible = false;
      bp[1].visible = false;
      if (boss && boss.alive && !boss.hidden) {
        const nowT = t || 0;
        if (boss.state === 'crossSlash' && boss.crossSlash) {
          const cs = boss.crossSlash;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, cs.dur), 0, 1);
          for (let k = 0; k < 2; k++) {
            const m = bp[k];
            m.visible = true;
            m.position.set(boss.x, 0.059 + k * 0.001, boss.z);
            m.scale.set(cs.len || 28.0, 1, (cs.width || 1.75) * 1.0);
            m.rotation.y = -(cs.baseAng + k * (Math.PI * 0.5));
            m.material.uniforms.uTime.value = nowT;
            m.material.uniforms.uProg.value = u;
            m.material.uniforms.uUrgent.value = u >= 0.78 ? 1.0 : 0.0;
            m.material.uniforms.uOneWay.value = 0.0;
          }
        } else if (boss.state === 'laserSweep' && boss.laserSweep) {
          const ls = boss.laserSweep;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, ls.warn), 0, 1);
          const len = ls.len || 28.0;
          const ang = ls.curA || 0;
          const m = bp[0];
          m.visible = true;
          m.position.set(boss.x + Math.cos(ang) * len * 0.5, 0.060, boss.z + Math.sin(ang) * len * 0.5);
          m.scale.set(len * 0.5, 1, (ls.width || 1.4) * 1.0);
          m.rotation.y = -ang;
          m.material.uniforms.uTime.value = nowT;
          m.material.uniforms.uProg.value = (boss.stateT < ls.warn) ? u : 1.0;
          m.material.uniforms.uUrgent.value = (boss.stateT >= ls.warn) ? 1.0 : 0.0;
          m.material.uniforms.uOneWay.value = 1.0;
        } else if (rite?.kind === 'bell' && rite.end) {
          const m = bp[0], from = rite.origin, to = rite.end;
          m.visible = true;
          m.position.set((from.x + to.x)/2, 0.058, (from.z + to.z)/2);
          m.scale.set(Math.hypot(to.x-from.x,to.z-from.z)/2, 1, 1);
          m.rotation.y = -Math.atan2(to.z-from.z,to.x-from.x);
          m.material.uniforms.uTime.value = nowT;
          m.material.uniforms.uProg.value = clamp(rite.time / rite.duration, 0, 1);
          m.material.uniforms.uUrgent.value = rite.beat ? 1 : 0;
          m.material.uniforms.uOneWay.value = 1;
        } else if ((boss.state === 'telegraph' || boss.state === 'tele') && boss.aim) {
          const dx = boss.aim.x - boss.x, dz = boss.aim.z - boss.z;
          const L = Math.hypot(dx, dz) || 1;
          const ang = Math.atan2(dz, dx);
          const len = 24.0;
          const u = clamp((boss.stateT || 0) / 1.0, 0, 1);
          const m = bp[0];
          m.visible = true;
          m.position.set(boss.x + Math.cos(ang) * len * 0.5, 0.058, boss.z + Math.sin(ang) * len * 0.5);
          m.scale.set(len * 0.5, 1, 1.15);
          m.rotation.y = -ang;
          m.material.uniforms.uTime.value = nowT;
          m.material.uniforms.uProg.value = u;
          m.material.uniforms.uUrgent.value = u >= 0.78 ? 1.0 : 0.0;
          m.material.uniforms.uOneWay.value = 1.0;
        } else if (boss.trial && boss.trial.kind === 'hunt') {
          /* v278: 1막 혈월 십자 사냥(hunt) — 3D GLSL 빔 셰이더(uProg 진행도 + 긴급 경보) */
          const tr = boss.trial;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, tr.duration || 1.7), 0, 1);
          const m = bp[0];
          m.visible = true;
          m.position.set(tr.origin.x, 0.059, tr.origin.z);
          m.scale.set(26.0, 1, (tr.width || 1.55) * 1.0);
          m.rotation.y = -(tr.angle || 0);
          m.material.uniforms.uTime.value = nowT;
          m.material.uniforms.uProg.value = u;
          m.material.uniforms.uUrgent.value = u >= 0.78 ? 1.0 : 0.0;
          m.material.uniforms.uOneWay.value = 0.0;
        } else if ((boss.state === 'mimicTele' || boss.state === 'mimicCharge') && boss.mimic && boss.mimic.dir) {
          const md = boss.mimic;
          const ang = Math.atan2(md.dir.z, md.dir.x);
          const len = 24.0;
          const u = boss.state === 'mimicCharge' ? 1.0 : clamp((md.t || 0) / Math.max(0.01, md.tele), 0, 1);
          const m = bp[0];
          m.visible = true;
          m.position.set(boss.x + Math.cos(ang) * len * 0.5, 0.058, boss.z + Math.sin(ang) * len * 0.5);
          m.scale.set(len * 0.5, 1, 1.15);
          m.rotation.y = -ang;
          m.material.uniforms.uTime.value = nowT;
          m.material.uniforms.uProg.value = u;
          m.material.uniforms.uUrgent.value = u >= 0.78 ? 1.0 : 0.0;
          m.material.uniforms.uOneWay.value = 1.0;
        }
      }
    }

    const zm = g.zoneMesh;
    if (zm) {
      zm.visible = false;
      if (boss && boss.alive && !boss.hidden) {
        const nowT = t || 0;
        if (boss.state === 'meteor' && boss.meteor) {
          const mt = boss.meteor;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, mt.dur), 0, 1);
          zm.visible = true;
          zm.position.set(mt.x, 0.057, mt.z);
          zm.scale.set(mt.r || 3.1, 1, mt.r || 3.1);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 0.0;
        } else if (boss.state === 'donut' && boss.donut) {
          const dn = boss.donut;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, dn.dur), 0, 1);
          const outR = dn.safeInside ? 17.5 : (dn.innerR + 2.4);
          zm.visible = true;
          zm.position.set(boss.x, 0.055, boss.z);
          zm.scale.set(outR, 1, outR);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 1.0;
          zm.material.uniforms.uParam1.value = (dn.innerR || 3.5) / Math.max(0.5, outR);
          zm.material.uniforms.uParam2.value = dn.safeInside ? 1.0 : 0.0;
        } else if (boss.state === 'pizza' && boss.pizza) {
          const pz = boss.pizza;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, pz.dur), 0, 1);
          zm.visible = true;
          zm.position.set(boss.x, 0.055, boss.z);
          zm.scale.set(17.5, 1, 17.5);
          zm.rotation.y = -(pz.baseA || 0);
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 2.0;
          zm.material.uniforms.uParam1.value = pz.oddDanger ? 1.0 : 0.0;
        } else if (boss.state === 'gaze' && boss.gaze) {
          const gz = boss.gaze;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, gz.dur), 0, 1);
          zm.visible = true;
          zm.position.set(boss.x, 0.055, boss.z);
          zm.scale.set(8.5, 1, 8.5);
          zm.rotation.y = -(gz.aimA || 0);
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 3.0;
          zm.material.uniforms.uParam1.value = 1.05;
        } else if (boss.state === 'losBlast' && boss.losBlast) {
          const lb = boss.losBlast;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, lb.dur), 0, 1);
          zm.visible = true;
          zm.position.set(boss.x, 0.054, boss.z);
          zm.scale.set(17.5, 1, 17.5);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 0.0;
        } else if (boss.state === 'wardRing' && boss.wardRing) {
          const wr = boss.wardRing;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, wr.dur), 0, 1);
          zm.visible = true;
          zm.position.set(boss.x, 0.054, boss.z);
          zm.scale.set(4.2, 1, 4.2);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          zm.material.uniforms.uMode.value = 0.0;
        } else if (boss.trial && boss.trial.kind === 'feint') {
          /* v278: 2막 무명의 허초(feint) — 1박자 붉은 충전(대기) -> 2박자 비취-금빛 패링 수축 링 */
          const tr = boss.trial;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, tr.duration || 1.2), 0, 1);
          zm.visible = true;
          zm.position.set(boss.x, 0.056, boss.z);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          if (tr.beat) {
            zm.scale.set(4.8, 1, 4.8);
            zm.material.uniforms.uMode.value = 1.0;
            zm.material.uniforms.uParam1.value = 0.94;
            zm.material.uniforms.uParam2.value = 1.0;
          } else {
            zm.scale.set(4.1, 1, 4.1);
            zm.material.uniforms.uMode.value = 0.0;
          }
        } else if (boss.inkRite) {
          /* v278: 4막 묵흔 결계·역류(inkRite) — 폭발 박자(붉은 3D GLSL 원) / 복귀 박자(비취 안전지대 도넛) */
          const rite = boss.inkRite;
          const recall = rite.beat > rite.blasts;
          const u = clamp((boss.stateT || 0) / Math.max(0.01, rite.duration || 2.4), 0, 1);
          const pos = rite.target;
          zm.visible = true;
          zm.position.set(pos.x, 0.056, pos.z);
          zm.rotation.y = 0;
          zm.material.uniforms.uTime.value = nowT;
          zm.material.uniforms.uProg.value = u;
          if (recall) {
            const outR = 16.5;
            zm.scale.set(outR, 1, outR);
            zm.material.uniforms.uMode.value = 1.0;
            zm.material.uniforms.uParam1.value = (rite.radius || 2.8) / outR;
            zm.material.uniforms.uParam2.value = 1.0;
          } else {
            const r = rite.radius || 2.8;
            zm.scale.set(r, 1, r);
            zm.material.uniforms.uMode.value = 0.0;
          }
        }
      }
    }

    const bdp = g.bandPool;
    if (bdp && bdp.length >= 3) {
      const showBands = !!(boss && boss.alive && boss.state === 'safetyDance' && boss.safetyDance);
      for (let bi = 0; bi < 3; bi++) {
        const bm3 = bdp[bi];
        if (!showBands) { bm3.visible = false; continue; }
        const sd = boss.safetyDance;
        const xs = [sd.cx - sd.bandW, sd.cx, sd.cx + sd.bandW];
        const u = clamp((boss.stateT || 0) / Math.max(0.01, sd.dur), 0, 1);
        bm3.visible = true;
        bm3.position.set(xs[bi], 0.053, sd.cz);
        bm3.scale.set((bi === sd.safeBand ? sd.bandW * 0.49 : sd.bandW * 1.15), 1, 17.5);
        bm3.material.uniforms.uTime.value = t || 0;
        bm3.material.uniforms.uProg.value = u;
        bm3.material.uniforms.uSafe.value = (bi === sd.safeBand) ? 1.0 : 0.0;
      }
    }

    /* 1.85) v277: 구미호 원혼 흡수(soulOrbs) 3D 구슬 + 보스 연결 광선 동기화 */
    const sop = g.soulOrbPool;
    if (sop && sop.length) {
      for (let si = 0; si < sop.length; si++) {
        sop[si].group.visible = false;
        sop[si].beam.visible = false;
      }
      if (boss && boss.alive && boss.state === 'soulOrbs' && boss.soulOrbs && boss.soulOrbs.orbs) {
        const orbs = boss.soulOrbs.orbs;
        const nowT = t || 0;
        let slotIdx = 0;
        for (let oi = 0; oi < orbs.length && slotIdx < sop.length; oi++) {
          const ob = orbs[oi];
          if (!ob || !ob.alive) continue;
          const slot = sop[slotIdx++];
          slot.group.visible = true;
          slot.group.position.set(ob.x, 0, ob.z);
          const pulse = 1.0 + 0.14 * Math.sin(nowT * 7.5 + oi);
          slot.decMesh.scale.set(1.15 * pulse, 1, 1.15 * pulse);
          slot.decMesh.rotation.y = nowT * 1.9 + oi;
          slot.orbGrp.position.y = 0.88 + 0.14 * Math.sin(nowT * 4.8 + oi);
          slot.orbGrp.rotation.y = nowT * 2.2 + oi;
          slot.r1.rotation.z = nowT * 3.4;
          slot.r2.rotation.y = -nowT * 2.8;
          /* 3D 연결 광선 (원혼 구슬 <-> 보스) */
          const dx = boss.x - ob.x, dz = boss.z - ob.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.2) {
            slot.beam.visible = true;
            slot.beam.position.set((ob.x + boss.x) * 0.5, 0.88, (ob.z + boss.z) * 0.5);
            slot.beam.scale.set(1, 1, dist);
            slot.beam.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
    }

    /* 1.9) v277: 3D 저주 혈석 기물 풀 동기화 */
    /* 1.88) v277: 3D 혈월 멸살 석비 + 3D 연쇄 낙뢰 번개 말뚝 동기화 */
    const lpp = g.losPillarPool;
    if (lpp && lpp.length) {
      for (let li = 0; li < lpp.length; li++) lpp[li].group.visible = false;
      if (boss && boss.alive && boss.state === 'losBlast' && boss.losBlast && boss.losBlast.pillars) {
        const pls = boss.losBlast.pillars;
        for (let li = 0; li < pls.length && li < lpp.length; li++) {
          const pl = pls[li];
          lpp[li].group.visible = true;
          lpp[li].group.position.set(pl.x, 0, pl.z);
          lpp[li].group.rotation.y = Math.atan2(Math.cos(pl.ang), Math.sin(pl.ang));
        }
      }
    }
    const csp = g.chainStakePool;
    if (csp && csp.length) {
      for (let ki = 0; ki < csp.length; ki++) csp[ki].group.visible = false;
      if (g.chainStakeBeam) g.chainStakeBeam.visible = false;
      if (boss && boss.alive && boss.state === 'chainStake' && boss.chainStake && boss.chainStake.stakes) {
        const stks = boss.chainStake.stakes;
        const nowT = t || 0;
        for (let ki = 0; ki < stks.length && ki < csp.length; ki++) {
          const sk = stks[ki];
          if (!sk || !sk.alive) continue;
          csp[ki].group.visible = true;
          csp[ki].group.position.set(sk.x, 0, sk.z);
          csp[ki].dec.scale.set(1.15, 1, 1.15);
          csp[ki].dec.rotation.y = nowT * 1.8 + ki;
          csp[ki].cry.position.y = 0.92 + 0.12 * Math.sin(nowT * 5.0 + ki);
          csp[ki].cry.rotation.y = nowT * 2.4 + ki;
        }
        if (g.chainStakeBeam && stks[0] && stks[1] && (stks[0].alive || stks[1].alive)) {
          const dx = stks[1].x - stks[0].x, dz = stks[1].z - stks[0].z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.2) {
            g.chainStakeBeam.visible = true;
            g.chainStakeBeam.position.set((stks[0].x + stks[1].x) * 0.5, 0.92, (stks[0].z + stks[1].z) * 0.5);
            g.chainStakeBeam.scale.set(1.2, 1.2, dist);
            g.chainStakeBeam.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
    }

    /* 1.89) v278: 3막 나락의 봉인맥(seal) 3D 수정 + 순서 영맥 광선 및 4막 묵흔 역류(inkRite) 안전지대 비컨 동기화 */
    const snp = g.sealNodePool;
    const slp = g.sealLinkPool;
    if (snp && snp.length) {
      for (let ni = 0; ni < snp.length; ni++) snp[ni].group.visible = false;
      if (slp) for (let li = 0; li < slp.length; li++) slp[li].visible = false;
      if (boss && boss.alive && boss.trial && boss.trial.kind === 'seal' && boss.trial.nodes) {
        const tr = boss.trial;
        const nodes = tr.nodes;
        const nowT = t || 0;
        for (let ni = 0; ni < nodes.length && ni < snp.length; ni++) {
          if (ni < tr.beat) continue;
          const nd = nodes[ni];
          const slot = snp[ni];
          const isCur = ni === tr.beat;
          const pulse = isCur ? (1.0 + 0.16 * Math.sin(nowT * 7.5)) : 1.0;
          slot.group.visible = true;
          slot.group.position.set(nd.x, 0, nd.z);
          const animT = (opts && opts.reducedMotion) ? 0 : nowT;
          slot.cry.visible = !slot.hasGlb;
          if (!slot.hasGlb) {
            slot.cry.material = isCur ? g.sealActiveMat : g.sealWaitMat;
            slot.cry.scale.setScalar(isCur ? 1.18 * pulse : 0.85);
            slot.cry.position.y = (isCur ? 1.02 : 0.84) + 0.12 * Math.sin(animT * 5.0 + ni);
            slot.cry.rotation.y = animT * (isCur ? 3.2 : 1.4) + ni;
          } else if (slot.glbModel) {
            slot.glbModel.scale.setScalar(isCur ? 1.08 * pulse : 0.92);
            slot.glbModel.rotation.y = animT * (isCur ? 1.2 : 0.5) + ni;
          }
          slot.dec.scale.set((isCur ? 1.55 : 1.05) * pulse, 1, (isCur ? 1.55 : 1.05) * pulse);
          slot.dec.rotation.y = animT * (isCur ? 2.4 : 0.9) + ni;
          slot.decMat.opacity = isCur ? 0.84 : 0.38;
          if (slot.glowMesh) {
            slot.glowMesh.visible = isCur;
            if (isCur) {
              slot.glowMesh.scale.set(1.85 * pulse, 1, 1.85 * pulse);
              slot.glowMat.opacity = 0.28 + 0.10 * Math.sin(animT * 4.5);
            }
          }
        }
        if (slp) {
          let linkIdx = 0;
          for (let ni = tr.beat; ni < nodes.length - 1 && linkIdx < slp.length; ni++) {
            const a = nodes[ni], b = nodes[ni + 1];
            const dx = b.x - a.x, dz = b.z - a.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 0.2) {
              const lb = slp[linkIdx++];
              lb.visible = true;
              lb.position.set((a.x + b.x) * 0.5, 0.88, (a.z + b.z) * 0.5);
              lb.scale.set(0.85, 0.85, dist);
              lb.rotation.y = Math.atan2(dx, dz);
            }
          }
        }
      }
    }
    if (g.riteAnchor) {
      const showAnchor = !!(boss && boss.alive && boss.inkRite && boss.inkRite.beat === 2 && boss.inkRite.beat <= boss.inkRite.blasts);
      g.riteAnchor.visible = showAnchor;
      if (showAnchor) {
        const rite = boss.inkRite;
        const nowT = t || 0;
        const r = rite.radius || 2.8;
        const pulse = 1.0 + 0.05 * Math.sin(nowT * 5.5);
        g.riteAnchor.position.set(rite.first.x, 0, rite.first.z);
        g.riteDec.scale.set(r * pulse, 1, r * pulse);
        g.riteDec.rotation.y = nowT * 1.1;
        g.riteRing.scale.set(r * pulse * 2.0, 1, r * pulse * 2.0);
        if (g.riteRingMat) g.riteRingMat.uniforms.uTime.value = nowT;
      }
    }

    /* 1.90) v280: 결계 기둥(soak) · 결계 조임(shrink) 3D GLSL 빛기둥 동기화 */
    const spp = g.soakPillarPool;
    if (spp && spp.length) {
      for (let si = 0; si < spp.length; si++) spp[si].group.visible = false;
      const nowT = t || 0;
      if (g.soakColMat) g.soakColMat.uniforms.uTime.value = nowT;
      let slotIdx = 0;
      if (boss && boss.alive && boss.state === 'soak' && boss.soak && boss.soak.pillars) {
        const ps = boss.soak.pillars;
        for (let pi = 0; pi < ps.length && slotIdx < spp.length; pi++) {
          const pk = ps[pi];
          if (!pk || pk.done) continue;
          const u = clamp((pk.t || 0) / Math.max(0.01, pk.dur || 2.8), 0, 1);
          const r = pk.r || 1.75;
          const slot = spp[slotIdx++];
          slot.group.visible = true;
          slot.group.position.set(pk.x, 0, pk.z);
          slot.dec.scale.set(r * (1.05 + 0.1 * Math.sin(nowT * 6 + pi)), 1, r * (1.05 + 0.1 * Math.sin(nowT * 6 + pi)));
          slot.dec.rotation.y = nowT * 1.2 + pi; if (slot.dec.material.uniforms) slot.dec.material.uniforms.uTime.value = nowT;
          slot.halo.scale.set(r * 2.1, 1, r * 2.1);
          slot.halo.position.y = 0.072;
          if (g.soakHaloMat) g.soakHaloMat.uniforms.uTime.value = nowT;
          slot.colMesh.scale.set(1.0 + 0.35 * u, 1.0, 1.0 + 0.35 * u);
          if (g.soakColMat) g.soakColMat.uniforms.uProg.value = u;
        }
      } else if (shrinkPillars && shrinkPillars.length) {
        for (let pi = 0; pi < shrinkPillars.length && slotIdx < spp.length; pi++) {
          const pk = shrinkPillars[pi];
          if (!pk || !pk.alive) continue;
          const slot = spp[slotIdx++];
          slot.group.visible = true;
          slot.group.position.set(pk.x, 0, pk.z);
          slot.dec.scale.set(1.35, 1, 1.35);
          slot.dec.rotation.y = nowT * 1.4 + pi;
          slot.halo.scale.set(1.25, 1, 1.25);
          slot.halo.position.y = 0.22 + 0.1 * Math.sin(nowT * 5 + pi);
          slot.colMesh.scale.set(0.95, 1.0, 0.95);
          if (g.soakColMat) g.soakColMat.uniforms.uProg.value = 0.65;
        }
      }
    }

    /* 1.91) v280: 혈사슬 결속(tether) 3D 사슬 광선 + 절단 경계 링 */
    if (g.tetherBeam && g.tetherRing) {
      const showTether = !!(boss && boss.alive && boss.state === 'tether' && boss.tether && hero);
      g.tetherBeam.visible = showTether;
      g.tetherRing.visible = showTether;
      if (showTether) {
        const dx = hero.x - boss.x, dz = hero.z - boss.z;
        const dist = Math.hypot(dx, dz);
        const breakD = boss.tether.breakDist || 7.5;
        const ratio = clamp(dist / Math.max(0.5, breakD), 0, 1.2);
        const nowT = t || 0;
        const thick = 1.15 + 0.55 * ratio + 0.18 * Math.sin(nowT * 14);
        g.tetherBeam.position.set((boss.x + hero.x) * 0.5, 0.92, (boss.z + hero.z) * 0.5);
        g.tetherBeam.scale.set(thick, thick, Math.max(0.2, dist));
        g.tetherBeam.rotation.y = Math.atan2(dx, dz);
        g.tetherBeamMat.color.setHex(ratio >= 0.82 ? 0xffe078 : 0xff4638);
        g.tetherRing.position.set(boss.x, 0.064, boss.z);
        g.tetherRing.scale.set(breakD * 2.0, 1, breakD * 2.0);
        g.tetherRingMat.uniforms.uTime.value = nowT;
        g.tetherRingMat.uniforms.uColor.value.setHex(ratio >= 0.82 ? 0x56f5c8 : 0xff6248);
        g.tetherRingMat.uniforms.uOpacity.value = 0.58 + 0.30 * Math.sin(nowT * 7.0);
      }
    }
    if (g.vortexBoundRing && g.vortexBoundMat) {
      const showVp = !!(boss && boss.alive && boss.state === 'vortexPull' && boss.vortexPull);
      g.vortexBoundRing.visible = showVp;
      if (showVp) {
        const vr = boss.vortexPull.r || 5.2;
        const nowT = t || 0;
        g.vortexBoundRing.position.set(boss.x, 0.066, boss.z);
        g.vortexBoundRing.scale.set(vr * 2.0, 1, vr * 2.0);
        g.vortexBoundMat.uniforms.uTime.value = nowT;
        g.vortexBoundMat.uniforms.uOpacity.value = 0.56 + 0.16 * Math.sin(nowT * 5.0);
      }
    }

    /* 1.92) v280: 삼연격(rhythm) 3D 수축 패링 링 */
    if (g.rhythmGroup) {
      const showRhy = !!(boss && boss.alive && boss.state === 'rhythm' && boss.rhythm && hero);
      g.rhythmGroup.visible = showRhy;
      if (showRhy) {
        const rh = boss.rhythm;
        const dur = (rh.beats && rh.beats[rh.idx]) || 0.6;
        const rem = Math.max(0, dur - (rh.t || 0));
        const frac = clamp(rem / Math.max(0.05, dur), 0, 1);
        const sweet = rem <= 0.22;
        const nowT = t || 0;
        const curR = 1.05 + frac * 2.45;
        g.rhythmGroup.position.set(hero.x, 0, hero.z);
        g.rhythmOuter.scale.set(curR * 2.0, 1, curR * 2.0);
        g.rhythmOuter.position.y = sweet ? 0.082 : 0.075;
        g.rhythmOuterMat.uniforms.uTime.value = nowT;
        g.rhythmOuterMat.uniforms.uColor.value.setHex(sweet ? 0xfff08a : 0x52f5cc);
        g.rhythmOuterMat.uniforms.uOpacity.value = sweet ? 0.98 : 0.84;
        g.rhythmInner.scale.set((sweet ? 1.12 : 1.05) * 2.0, 1, (sweet ? 1.12 : 1.05) * 2.0);
        if (g.rhythmInnerMat) g.rhythmInnerMat.uniforms.uTime.value = nowT;
        g.rhythmDec.scale.set(1.25, 1, 1.25);
        g.rhythmDec.rotation.y = nowT * 2.2; if (g.rhythmDec.material.uniforms) g.rhythmDec.material.uniforms.uTime.value = nowT;
      }
    }

    /* 1.93) v400: 보스 빈틈(openUntil) AAA 3D 수묵-금박 파훼 진법 업데이트 */
    if (g.openRing) {
      const nowT = t || 0;
      const showOpen = !!(boss && boss.alive && !boss.hidden && boss.state !== 'clones' && ((boss.openUntil || 0) > nowT || boss.state === 'groggy'));
      g.openRing.visible = showOpen;
      if (showOpen) {
        const rem = Math.max(0, boss.openUntil - nowT);
        const frac = clamp(rem / 3.0, 0, 1);
        const r = Math.max(2.35, (boss.r || 1.6) * 1.65) * (0.97 + 0.04 * Math.sin(nowT * 6));
        g.openRing.position.set(boss.x, 0, boss.z);
        const ud = g.openRing.userData;
        if (ud && ud.sigil) {
          ud.sigil.scale.set(r * 2.0, 1, r * 2.0);
          g.openRingMat.uniforms.uTime.value = nowT;
          g.openRingMat.uniforms.uFrac.value = frac;
          g.openRingMat.uniforms.uOpacity.value = 0.38 + 0.56 * frac;
        }
        if (ud && ud.mandala) {
          ud.mandala.scale.set(r * 1.65, 1, r * 1.65);
          ud.mandala.rotation.y = -nowT * 1.35;
          if (ud.mandalaMat.uniforms) { ud.mandalaMat.uniforms.uOpacity.value = 0.14 + 0.20 * frac; ud.mandalaMat.uniforms.uTime.value = nowT; }
          else ud.mandalaMat.opacity = (0.14 + 0.20 * frac);
        }
        if (ud && ud.motes) {
          ud.moteMat.opacity = 0.35 + 0.55 * frac;
          for (let mi = 0; mi < ud.motes.length; mi++) {
            const ph = (nowT * 0.85 + mi * 0.25) % 1;
            const ang = nowT * 1.6 + mi * 1.5708;
            const mr = r * (0.68 + 0.14 * Math.sin(ph * Math.PI));
            const m = ud.motes[mi];
            m.position.set(Math.cos(ang) * mr, 0.22 + ph * 1.85, Math.sin(ang) * mr);
            m.rotation.set(nowT * 2.4, nowT * 3.1 + mi, 0);
            const ms = Math.sin(ph * Math.PI) * 1.15;
            m.scale.set(ms, ms * 1.6, ms);
          }
        }
      }
    }

    const wp = g.cursedWardPool;
    if (wp && wp.length) {
      for (let wi = 0; wi < wp.length; wi++) wp[wi].group.visible = false;
      if (wards && wards.length) {
        const nowT = t || 0;
        let slotIdx = 0;
        for (let wi = 0; wi < wards.length && slotIdx < wp.length; wi++) {
          const w = wards[wi];
          if (!w || !w.alive) continue;
          const slot = wp[slotIdx++];
          const r = w.r || 1.05;
          slot.group.visible = true;
          slot.group.position.set(w.x, 0, w.z);
          const wardT = (opts && opts.reducedMotion) ? 0 : nowT;
          if (!w.armed) {
            const f = clamp((w.age || 0) / Math.max(0.1, w.armDur || 1.2), 0, 1);
            const sr = r * (0.45 + 0.55 * f);
            slot.crackMesh.scale.set(sr, 1, sr);
            slot.crackMat.opacity = 0.25 + 0.45 * f;
            slot.vortexMesh.scale.set(sr * 0.9, 1, sr * 0.9);
            slot.vortexMesh.rotation.y = wardT * 0.9;
            slot.vortexMat.opacity = 0.22 + 0.42 * f;
            slot.crystalGrp.visible = true; /* v639: GLB 혈석이어도 후광 유지 (절차형 결정 자식은 마운트 시 숨김) */
            if (!slot.hasGlb) {
              slot.crystalGrp.position.y = 0.18 + 0.58 * f;
              slot.crystalGrp.scale.setScalar(0.35 + 0.65 * f);
              slot.crystalGrp.rotation.y = wardT * 1.4 + wi;
            } else if (slot.glbModel) {
              slot.glbModel.scale.setScalar(0.92 * (0.35 + 0.65 * f));
              slot.glbModel.position.y = -0.35 * (1 - f);
            }
          } else {
            const pulse = 1.0 + 0.08 * Math.sin(wardT * 6.0 + wi);
            slot.crackMesh.scale.set(r * 1.15, 1, r * 1.15);
            slot.crackMat.opacity = 0.78;
            slot.vortexMesh.scale.set(r * 1.12 * pulse, 1, r * 1.12 * pulse);
            slot.vortexMesh.rotation.y = wardT * 1.6 + wi;
            slot.vortexMat.opacity = 0.78 + 0.16 * Math.sin(wardT * 7.0 + wi);
            slot.crystalGrp.visible = true; /* v639: GLB 혈석이어도 후광 유지 (절차형 결정 자식은 마운트 시 숨김) */
            if (!slot.hasGlb) {
              slot.crystalGrp.position.y = 0.80 + 0.12 * Math.sin(wardT * 4.2 + wi);
              slot.crystalGrp.scale.setScalar(1.0);
              slot.crystalGrp.rotation.y = wardT * 1.8 + wi;
              slot.haloMesh.rotation.z = wardT * 2.4;
              for (let si = 0; si < slot.shards.length; si++) {
                const sa = wardT * 3.1 + (si * Math.PI * 2) / 3 + wi;
                slot.shards[si].position.set(Math.cos(sa) * 0.52, Math.sin(wardT * 4.5 + si) * 0.12, Math.sin(sa) * 0.52);
                slot.shards[si].rotation.y = -sa;
              }
            } else if (slot.glbModel) {
              slot.glbModel.scale.setScalar(0.92 * (0.98 + 0.03 * Math.sin(wardT * 4.2 + wi)));
              slot.glbModel.position.y = 0;
              if (slot.bloodMats) slot.bloodMats.forEach(function (mm) { mm.emissiveIntensity = 1.1 + 0.18 * Math.sin(wardT * 3.4 + wi); }); /* v642: 혈맥만 은은하게 맥동 */
            }
          }
        }
      }
    }

    for (let i = 0; i < g.hazardPool.length; i++) g.hazardPool[i].visible = false;

    /* 3) 지면 균열 크레이터 풀 */
    for (let i = 0; i < g.impactPool.length; i++) {
      const s = g.impactPool[i];
      if (!s.active) { s.mesh.visible = false; continue; }
      s.t += dt || 0;
      const k = clamp(s.t / s.dur, 0, 1);
      if (k >= 1) { s.active = false; s.mesh.visible = false; continue; }
      const u = easeOut(Math.min(1, k * 1.4));
      const sc = s.r * (0.85 + 0.35 * u);
      s.mesh.scale.set(sc, 1, sc);
      s.mesh.material.opacity = (1 - k) * 0.92;
    }
  }

  setColorblind(on) { this.cb = !!on; }
  _pal() {
    return this.cb
      ? { danger: '#FF8C24', dangerFill: 'rgba(255,140,36,', safe: '#38B6FF', safeFill: 'rgba(56,182,255,', parry: '#38B6FF', parryLight: '#A8E2FF', soak: '#FFD24C', soakFill: 'rgba(255,210,76,' }
      : { danger: '#FF4D3D', dangerFill: 'rgba(220,48,36,', safe: '#4DD4FF', safeFill: 'rgba(77,212,255,', parry: '#5FE8C2', parryLight: '#85F5D4', soak: '#F2B84B', soakFill: 'rgba(242,184,75,' };
  }

  clear() {
    this.events.length = 0;
    this.chargeTrail.length = 0;
    this.dmgNums.length = 0;
    if (this.ground3d) {
      this.ground3d.bossMandala.visible = false;
      if (this.ground3d.sweepMesh) this.ground3d.sweepMesh.visible = false;
      if (this.ground3d.telegraphs3d) this.ground3d.telegraphs3d.hideAll();
      if (this.ground3d.zoneMesh) this.ground3d.zoneMesh.visible = false;
      if (this.ground3d.beamPool) this.ground3d.beamPool.forEach(function (m) { m.visible = false; });
      if (this.ground3d.bandPool) this.ground3d.bandPool.forEach(function (m) { m.visible = false; });
      if (this.ground3d.sealNodePool) this.ground3d.sealNodePool.forEach(function (s) { s.group.visible = false; });
      if (this.ground3d.sealLinkPool) this.ground3d.sealLinkPool.forEach(function (m) { m.visible = false; });
      if (this.ground3d.riteAnchor) this.ground3d.riteAnchor.visible = false;
      if (this.ground3d.soakPillarPool) this.ground3d.soakPillarPool.forEach(function (s) { s.group.visible = false; });
      if (this.ground3d.tetherBeam) this.ground3d.tetherBeam.visible = false;
      if (this.ground3d.tetherRing) this.ground3d.tetherRing.visible = false;
      if (this.ground3d.vortexBoundRing) this.ground3d.vortexBoundRing.visible = false;
      if (this.ground3d.rhythmGroup) this.ground3d.rhythmGroup.visible = false;
      if (this.ground3d.openRing) this.ground3d.openRing.visible = false;
      this.ground3d.hazardPool.forEach(function (m) { m.visible = false; });
      this.ground3d.impactPool.forEach(function (s) { s.active = false; s.mesh.visible = false; });
    }
  }

  pushChargePoint(x, z, color) {
    /* v629: 2D 캔버스 선 대신 3D 바닥 균열/잔상 궤적 통일 */
    const v3 = this._vfx3d;
    const prev = this._lastChargePt;
    const colHex = color === 'gold' ? 0xffd24a : (color === 'jade' ? 0x52e8c8 : 0xe63a2e);
    if (v3 && prev && (performance.now() - (prev.ts || 0)) < 260) {
      const dx = x - prev.x, dz = z - prev.z, len = Math.hypot(dx, dz);
      if (len > 0.35 && len < 6.0 && v3.spawnBattleScar) {
        v3.spawnBattleScar((prev.x + x) * 0.5, (prev.z + z) * 0.5, { rotY: -Math.atan2(dz, dx), length: len + 0.55, width: 0.92, colorHex: colHex, dur: 0.65 });
      }
    } else if (v3 && v3.spawnGroundMark) {
      v3.spawnGroundMark(x, z, { mode: 'scorch', radius: 0.85, colorHex: colHex, dur: 0.55 });
    }
    this._lastChargePt = { x, z, ts: typeof performance !== 'undefined' ? performance.now() : 0 };
  }

  spawnDamageNumber(x, z, amount, isWeak, isResist, tag) {
    const val = Math.max(1, Math.round(Number(amount) || 0));
    const txt = String(val);
    const suffix = tag ? (' ' + tag) : (isWeak ? ' 약점!' : (isResist ? ' 저항' : ''));
    const tone = tag && tag.indexOf('이중') >= 0 && tag.indexOf('배후') < 0 ? 'dual' : (tag ? 'backstab' : null);
    this.dmgNums.push({
      x: x + (Math.random() - 0.5) * 0.7,
      z: z + (Math.random() - 0.5) * 0.5,
      y: 2.2 + Math.random() * 0.4,
      text: '-' + txt + suffix,
      weak: !!isWeak,
      resist: !!isResist && !isWeak && !tag,
      tone: tone,
      t: 0,
      dur: (isWeak || tag) ? 0.96 : (isResist ? 0.58 : 0.72)
    });
    if (this.dmgNums.length > 10) this.dmgNums.shift();
  }

  attachVfx3d(vfx3d) {
    this._vfx3d = vfx3d || null;
  }

  triggerSlamImpact(x, z, r) {
    const rad = r || 3.0;
    if (this._vfx3d) {
      this._vfx3d.spawnImpactBurst(x, z, {
        radius: rad, colorHex: 0xff8a2a, coreHex: 0xffffff,
        ring: true, ringDur: 0.38, crater: true, markDur: 3.0,
        sparkCount: 18, sparkColor: 0xffb04a, debrisCount: 12, debrisColor: 0x4b4642,
        smokeCount: 8, smokeTint: 'soot'
      });
      this._vfx3d.spawnShockRing(x, z, { r0: 0.5, r1: rad * 0.8, colorHex: 0xffb04a, coreHex: 0xfff1b0, dur: 0.44 });
      return;
    }
    this.spawnImpact3D(x, z, rad, 1.35);
    this.events.push({ kind: 'slam', x, z, r: rad, t: 0, dur: 1.05, seed: Math.random() * 6.28 });
    this.events.push({ kind: 'kanji', text: '울림', x, z, y: 1.6, color: [236, 78, 54], rim: [255, 218, 136], t: 0, dur: 0.78 });
  }

  triggerSweepBurst(x, z, aimA, range) {
    const ang = aimA || 0;
    const rng = range || 5.8;
    if (this._vfx3d) {
      const half = 0.92;
      const from = { x: x + Math.cos(ang - half) * rng * 0.78, z: z + Math.sin(ang - half) * rng * 0.78 };
      const to = { x: x + Math.cos(ang + half) * rng * 0.78, z: z + Math.sin(ang + half) * rng * 0.78 };
      this._vfx3d.spawnSlashRibbon(from, to, { isBoss: true, width: 2.1, height: 1.15, colorHex: 0xe84830, coreHex: 0xffe4bc, dur: 0.44 });
      this._vfx3d.spawnSmokePlume((from.x + to.x) * 0.5, (from.z + to.z) * 0.5, 4, { tint: 'soot', scale: 1.1, speed: 2.4 });
      this._vfx3d.spawnSparks(to.x, to.z, 12, { color: 0xff823c, speed: 7.2 });
      return;
    }
    this.events.push({ kind: 'sweep', x, z, ang, r: rng, t: 0, dur: 0.58 });
    this.events.push({ kind: 'kanji', text: '참', x, z, y: 1.7, color: [244, 84, 58], rim: [255, 224, 148], t: 0, dur: 0.68 });
  }

  triggerKiaiBurst(x, z, parried) {
    if (this._vfx3d) {
      const col = parried ? 0xffd86b : 0xe84830;
      this._vfx3d.spawnShockRing(x, z, { r0: 0.8, r1: parried ? 5.8 : 4.8, colorHex: col, coreHex: 0xfff8e2, dur: 0.42 });
      this._vfx3d.spawnSparks(x, z, parried ? 22 : 14, { color: parried ? 0xffe49c : 0xff7038, speed: 8.2 });
      this._vfx3d.spawnDebris(x, z, parried ? 10 : 6, { speed: 6.4, scale: 0.9 });
      return;
    }
    this.events.push({
      kind: 'kanji', text: parried ? '파훼' : '기합', x, z, y: 1.9,
      color: parried ? [255, 228, 122] : [238, 84, 60],
      rim: parried ? [255, 250, 220] : [24, 14, 12],
      t: 0, dur: 0.78
    });
  }

  triggerHazardBlast(x, z, r) {
    const rad = r || 2.5;
    if (this._vfx3d) {
      this._vfx3d.spawnImpactBurst(x, z, {
        radius: rad, colorHex: 0xff5a2c, coreHex: 0xffe4b8,
        ring: true, crater: true, sparkCount: 16, debrisCount: 10, smokeCount: 5, smokeTint: 'soot'
      });
      return;
    }
    this.spawnImpact3D(x, z, rad, 0.95);
    this.events.push({ kind: 'slam', x, z, r: rad, t: 0, dur: 0.85, seed: Math.random() * 6.28, minor: true });
  }

  triggerGroggyBreak(x, z) {
    if (this._vfx3d) {
      this._vfx3d.spawnShockRing(x, z, { r0: 1.0, r1: 6.8, colorHex: 0xffd258, coreHex: 0xfffef2, dur: 0.50 });
      this._vfx3d.spawnDebris(x, z, 14, { speed: 7.4, scale: 1.05 });
      this._vfx3d.spawnSparks(x, z, 24, { color: 0xffe07a, speed: 8.6 });
      this._vfx3d.spawnLightning({ x, y: 7.5, z }, { x, y: 0.18, z }, { color: 0xffd26a, core: 0xfffdf2, hold: 0.14, fade: 0.22, sparks: 12 });
      return;
    }
    this.events.push({ kind: 'kanji', text: '붕괴', x, z, y: 2.1, color: [248, 212, 102], rim: [20, 14, 10], t: 0, dur: 0.84 });
  }

  triggerSmokeBurst(x, z, jade) {
    if (this._vfx3d) {
      this._vfx3d.spawnSmokePlume(x, z, 5, { tint: jade ? 'frost' : 'soot', scale: 1.0, speed: 2.2, opacity: jade ? 0.48 : 0.62 });
      this._vfx3d.spawnSparks(x, z, 6, { color: jade ? 0x72f0cc : 0xff8a48, speed: 5.0 });
      return;
    }
    this.events.push({ kind: 'smoke', x, z, r: 2.4, jade: !!jade, t: 0, dur: 0.55, seed: Math.random() * 6.28 });
  }
}

Object.assign(BossFx.prototype, bossFx2dMethods);
