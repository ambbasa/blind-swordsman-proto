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

import { clamp } from './modules/mathUtil.js?v=v437';
function easeOut(k) { return 1 - (1 - k) * (1 - k); }

function groundPoly(ctx, project, cx, cz, R, segs, rot) {
  const n = segs || 36, r0 = rot || 0;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = r0 + (i / n) * Math.PI * 2;
    const p = project(cx + Math.cos(a) * R, cz + Math.sin(a) * R, 0.04);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
}

function loadSprite(url) {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}

function spriteReady(img) {
  return !!(img && img.complete && img.naturalWidth > 0);
}

/* 화면 투영 기준 바닥 원형 에셋 그리기 (원근 압축비 자동 계산) */
function drawGroundSprite(ctx, project, img, cx, cz, R, rot, alpha, composite) {
  if (!spriteReady(img)) return false;
  const c = project(cx, cz, 0.04);
  const px = project(cx + R, cz, 0.04);
  const pz = project(cx, cz + R, 0.04);
  const rx = Math.hypot(px.x - c.x, px.y - c.y);
  const ry = Math.hypot(pz.x - c.x, pz.y - c.y);
  const radX = Math.max(8, (rx + ry) * 0.56);
  const radY = Math.max(5, radX * 0.56);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  if (composite && composite !== 'source-over') ctx.globalCompositeOperation = composite;
  ctx.translate(c.x, c.y);
  ctx.scale(1, radY / radX);
  ctx.rotate(rot || 0);
  ctx.drawImage(img, -radX, -radX, radX * 2, radX * 2);
  ctx.restore();
  return true;
}

const BANNER_STYLE = {
  dodge:  { tag: '회피',     accent: '#f05a42', bg: 'rgba(54,16,14,0.88)',  border: 'rgba(244,96,70,0.92)',   hint: '일섬으로 이탈!' },
  parry:  { tag: '받아치기', accent: '#f6d268', bg: 'rgba(46,34,12,0.90)',  border: 'rgba(248,212,102,0.95)', hint: '금빛 구간에서 탭!' },
  break:  { tag: '파훼',     accent: '#c9a6ff', bg: 'rgba(28,18,46,0.90)',  border: 'rgba(201,166,255,0.94)', hint: '대상 즉시 일섬!' },
  seal:   { tag: '봉인',     accent: '#ffd872', bg: 'rgba(44,30,10,0.92)',  border: 'rgba(255,222,120,0.98)', hint: '보스 일섬으로 마무리!' },
  soak:   { tag: '엄폐·진입', accent: '#f2b84b', bg: 'rgba(46,32,10,0.90)', border: 'rgba(242,184,75,0.95)',  hint: '안전 구역·기둥으로 일섬!' },
  burn:   { tag: '극딜',     accent: '#5be8c4', bg: 'rgba(10,44,38,0.92)',  border: 'rgba(91,232,196,0.96)',  hint: '보스 집중 일섬!' }
};

/* v0.53: 직선 피자 조각 대신 손붓으로 쓸어낸 동양 수묵 초승달 횡참 3D 바닥 텍스처 생성 */
function makeSweepBrushTex(THREE) {
  if (typeof document === 'undefined') return null;
  const sz = 512, c = document.createElement('canvas');
  c.width = sz; c.height = sz;
  const ctx = c.getContext('2d');
  const cx = sz * 0.5, cy = sz * 0.5, R = sz * 0.45;
  const half = 1.05; /* ~120도 호, +X 방향 중심 */

  /* 1) 바깥쪽 칼날 호로 갈수록 짙어지고 안쪽은 투명하게 번지는 수묵·주홍 워시 (직선 모서리 없음!) */
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, -half, half, false);
  ctx.arc(cx, cy, R * 0.28, half, -half, true);
  ctx.closePath();
  const rg = ctx.createRadialGradient(cx, cy, R * 0.25, cx, cy, R);
  rg.addColorStop(0.0, 'rgba(180,34,24,0.0)');
  rg.addColorStop(0.45, 'rgba(176,34,26,0.14)');
  rg.addColorStop(0.82, 'rgba(196,42,30,0.34)');
  rg.addColorStop(0.95, 'rgba(232,68,44,0.58)');
  rg.addColorStop(1.0, 'rgba(232,68,44,0.0)');
  ctx.fillStyle = rg;
  ctx.fill();

  /* 2) 갈필(건필) 먹붓 호선 6겹 — 자연스럽게 양 끝이 가늘어지는 동양 수묵 초승달 */
  const steps = 48;
  for (let b = 0; b < 6; b++) {
    const rFrac = 0.54 + b * 0.082;
    const isInk = b % 2 === 0;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const a0 = -half * 0.96 + t0 * half * 1.92;
      const a1 = -half * 0.96 + t1 * half * 1.92;
      const env = Math.sin(((t0 + t1) * 0.5) * Math.PI); /* 양 끝 테이퍼 */
      const jitter = Math.sin(i * 1.9 + b * 2.7) * 5;
      const rad0 = R * rFrac + jitter;
      const rad1 = R * rFrac + Math.sin((i + 1) * 1.9 + b * 2.7) * 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rad0, cy + Math.sin(a0) * rad0);
      ctx.lineTo(cx + Math.cos(a1) * rad1, cy + Math.sin(a1) * rad1);
      ctx.lineCap = 'round';
      ctx.lineWidth = (isInk ? 9 : 5.5) * (0.25 + 0.95 * env);
      ctx.strokeStyle = isInk
        ? ('rgba(22,12,12,' + (0.48 * env).toFixed(3) + ')')
        : ('rgba(246,88,56,' + (0.68 * env).toFixed(3) + ')');
      ctx.stroke();
    }
  }

  /* 3) 외곽 날카로운 주홍·먹 초승달 날(끝단으로 갈수록 자연 소멸) */
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps;
    const a0 = -half + t0 * half * 2;
    const a1 = -half + t1 * half * 2;
    const env = Math.sin(((t0 + t1) * 0.5) * Math.PI);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * R * 0.96, cy + Math.sin(a0) * R * 0.96);
    ctx.lineTo(cx + Math.cos(a1) * R * 0.96, cy + Math.sin(a1) * R * 0.96);
    ctx.lineWidth = 11 * env + 1;
    ctx.strokeStyle = 'rgba(255,152,96,' + (0.72 * env).toFixed(3) + ')';
    ctx.stroke();
  }
  ctx.restore();

  const tx = new THREE.CanvasTexture(c);
  if ('colorSpace' in tx && THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
  tx.needsUpdate = true;
  return tx;
}

const INK_SERIF_FONT = '"InkSerif", "Gowun Batang", serif';
function drawOutlinedLabel(ctx, text, x, y, fillStyle, font, lineWidth, strokeStyle, baseline) {
  if (font) ctx.font = font;
  ctx.textAlign = 'center';
  if (baseline) ctx.textBaseline = baseline;
  ctx.strokeStyle = strokeStyle || 'rgba(10,12,16,0.92)';
  ctx.lineWidth = lineWidth || 4;
  ctx.fillStyle = fillStyle;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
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

    const bossMandala = makePlane(mandalaTex, 0.056);
    const sweepMesh = makePlane(sweepTex, 0.054);
    const hazardPool = [];
    for (let i = 0; i < 6; i++) hazardPool.push(makePlane(mandalaTex, 0.052));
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
      'void main() {',
      '  float edgeY = abs(vUv.y - 0.5) * 2.0;',
      '  float body = 1.0 - smoothstep(0.18, 0.96, edgeY);',
      '  float core = 1.0 - smoothstep(0.0, 0.22, edgeY);',
      '  float rim = smoothstep(0.68, 0.84, edgeY) * (1.0 - smoothstep(0.84, 0.98, edgeY));',
      '  float endFade = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));',
      '  float streak = sin(vUv.x * 22.0 - uTime * 12.0 + sin(vUv.y * 14.0 + uTime * 4.0) * 1.8) * 0.5 + 0.5;',
      '  float ridge = 1.0 - abs(2.0 * streak - 1.0);',
      '  float flow = 0.66 + 0.34 * (ridge * ridge);',
      '  float progDist = uOneWay > 0.5 ? vUv.x : abs(vUv.x - 0.5) * 2.0;',
      '  float chargeMask = 1.0 - smoothstep(max(0.0, uProg - 0.08), uProg + 0.02, progDist);',
      '  float headLine = smoothstep(uProg - 0.05, uProg, progDist) * (1.0 - smoothstep(uProg, uProg + 0.05, progDist));',
      '  vec3 crimson = vec3(0.92, 0.16, 0.12);',
      '  vec3 ember = vec3(1.0, 0.48, 0.22);',
      '  vec3 goldCore = vec3(1.0, 0.95, 0.76);',
      '  vec3 col = mix(crimson, ember, body * 0.65 * flow);',
      '  col = mix(col, goldCore, clamp(core * (0.45 + 0.55 * chargeMask) + headLine * 0.9 + rim * 0.55, 0.0, 1.0));',
      '  float alpha = (body * (0.34 + 0.34 * chargeMask + 0.18 * uUrgent) + rim * 0.52 + core * 0.42 + headLine * 0.65) * endFade * flow;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));',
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
      'uniform float uTime;',
      'uniform float uProg;',
      'uniform float uMode;',
      'uniform float uParam1;',
      'uniform float uParam2;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec2 p = vUv * 2.0 - 1.0;',
      '  float r = length(p);',
      '  if (r > 1.0) discard;',
      '  float ang = atan(-p.y, p.x);',
      '  vec2 np = vec2(ang * 1.9 + r * 3.0 - uTime * 0.9, r * 4.5 - uTime * 1.4);',
      '  float f1 = sin(np.x * 2.1 + cos(np.y * 1.7)) * 0.5 + 0.5;',
      '  float f2 = sin(np.x * 4.3 - np.y * 3.1 + uTime * 2.2) * 0.5 + 0.5;',
      '  float swirl = 0.62 + 0.38 * (f1 * 0.65 + f2 * 0.35);',
      '  vec3 dangerC = vec3(0.95, 0.18, 0.14);',
      '  vec3 emberC = vec3(1.0, 0.56, 0.24);',
      '  vec3 safeC = vec3(0.20, 0.94, 0.68);',
      '  vec3 goldC = vec3(1.0, 0.94, 0.72);',
      '  vec3 col = dangerC;',
      '  float alpha = 0.0;',
      '  if (uMode < 0.5) {',
      '    /* mode 0: 원형 장판 (낙화 · 혈월 원) */',
      '    float outerRing = smoothstep(0.968, 0.986, r) * (1.0 - smoothstep(0.986, 1.0, r));',
      '    float waveRing = smoothstep(uProg - 0.024, uProg, r) * (1.0 - smoothstep(uProg, uProg + 0.018, r));',
      '    float fillA = (1.0 - smoothstep(0.0, 0.96, r)) * (0.24 + 0.24 * uProg) * swirl;',
      '    float innerFill = (1.0 - smoothstep(uProg - 0.06, uProg, r)) * 0.28;',
      '    col = mix(dangerC, emberC, innerFill * 2.0);',
      '    col = mix(col, goldC, clamp(waveRing + outerRing * 0.45, 0.0, 1.0));',
      '    alpha = fillA + innerFill + outerRing * 0.85 + waveRing * 0.85;',
      '  } else if (uMode < 1.5) {',
      '    /* mode 1: 도넛 결계 (uParam1 = innerR / outerR, uParam2 = safeInside 1 or 0) */',
      '    float inR = clamp(uParam1, 0.15, 0.85);',
      '    bool safeIn = uParam2 > 0.5;',
      '    bool isIn = r < inR;',
      '    float ringEdge = smoothstep(inR - 0.012, inR, r) * (1.0 - smoothstep(inR, inR + 0.012, r));',
      '    float outerEdge = smoothstep(0.975, 0.990, r) * (1.0 - smoothstep(0.990, 1.0, r));',
      '    if (safeIn) {',
      '      col = isIn ? safeC : mix(dangerC, emberC, 0.35 * swirl);',
      '      alpha = isIn ? (0.26 * swirl) : ((0.24 + 0.22 * uProg) * swirl);',
      '      float conv = inR + (1.0 - inR) * (1.0 - uProg);',
      '      float convRing = smoothstep(conv - 0.012, conv, r) * (1.0 - smoothstep(conv, conv + 0.012, r));',
      '      col = mix(col, goldC, clamp(convRing + ringEdge * 0.5, 0.0, 1.0));',
      '      alpha += ringEdge * 0.85 + outerEdge * 0.7 + convRing * 0.75;',
      '    } else {',
      '      col = isIn ? mix(dangerC, emberC, 0.35 * swirl) : safeC;',
      '      alpha = isIn ? ((0.28 + 0.22 * uProg) * swirl) : (0.22 * (1.0 - smoothstep(inR, 1.0, r)) * swirl);',
      '      float expR = inR * uProg;',
      '      float expRing = smoothstep(expR - 0.012, expR, r) * (1.0 - smoothstep(expR, expR + 0.012, r));',
      '      col = mix(col, goldC, clamp(expRing + ringEdge * 0.4, 0.0, 1.0));',
      '      alpha += ringEdge * 0.85 + expRing * 0.75;',
      '    }',
      '  } else if (uMode < 2.5) {',
      '    /* mode 2: 6등분 부채꼴 피자 (uParam1 = oddDanger 1 or 0) */',
      '    float a6 = mod(ang + 6.2831853, 6.2831853) / 1.0471975;',
      '    float sliceIdx = floor(a6);',
      '    float frac = fract(a6);',
      '    float seam = (1.0 - smoothstep(0.0, 0.018, frac)) + smoothstep(0.982, 1.0, frac);',
      '    bool isOdd = mod(sliceIdx, 2.0) > 0.5;',
      '    bool isDanger = (uParam1 > 0.5) ? isOdd : !isOdd;',
      '    float outerEdge = smoothstep(0.978, 0.992, r) * (1.0 - smoothstep(0.992, 1.0, r));',
      '    col = isDanger ? mix(dangerC, emberC, 0.4 * uProg * swirl) : safeC;',
      '    alpha = isDanger ? ((0.24 + 0.24 * uProg) * swirl) : (0.22 * swirl);',
      '    col = mix(col, isDanger ? goldC : safeC, clamp(seam * 0.65 + outerEdge * 0.5, 0.0, 1.0));',
      '    alpha += seam * 0.45 + outerEdge * 0.65;',
      '  } else if (uMode < 3.5) {',
      '    /* mode 3: v356 수묵 갈필 횡참 호선 (다층 먹물 붓결 + 백열 칼날 림 + 팽창 검기 파동) */',
      '    float dAng = abs(atan(sin(ang), cos(ang)));',
      '    float halfA = max(0.2, uParam1);',
      '    float inCone = 1.0 - smoothstep(halfA - 0.05, halfA + 0.015, dAng);',
      '    float coneRim = smoothstep(halfA - 0.055, halfA - 0.015, dAng) * (1.0 - smoothstep(halfA - 0.015, halfA + 0.02, dAng));',
      '    float outerArc = smoothstep(0.84, 0.94, r) * (1.0 - smoothstep(0.95, 1.0, r));',
      '    float brush = 0.55 + 0.45 * sin(ang * 22.0 + r * 14.0 - uTime * 3.5) * cos(r * 18.0 + uTime * 2.2);',
      '    float waveR = smoothstep(uProg - 0.065, uProg, r) * (1.0 - smoothstep(uProg, uProg + 0.035, r));',
      '    float inkWash = smoothstep(0.18, 0.92, r) * (0.14 + 0.22 * uProg) * (0.65 + 0.35 * brush);',
      '    vec3 darkInk = vec3(0.08, 0.03, 0.04);',
      '    col = mix(darkInk, dangerC, smoothstep(0.25, 0.85, r) * 0.85 + 0.15);',
      '    col = mix(col, goldC, clamp(waveR * 1.15 + outerArc * 0.65 + coneRim * 0.45, 0.0, 1.0));',
      '    col = mix(col, vec3(1.0, 0.97, 0.88), clamp(waveR * 0.55 + outerArc * 0.35, 0.0, 1.0));',
      '    alpha = (inCone * (inkWash + waveR * 0.85 + outerArc * 0.78) + coneRim * 0.72 * smoothstep(0.12, 0.35, r)) * (1.0 - smoothstep(0.96, 1.0, r));',
      '  }',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));',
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
      'precision mediump float;',
      'uniform float uTime;',
      'uniform float uProg;',
      'uniform float uSafe;',
      'varying vec2 vUv;',
      'void main() {',
      '  float ex = abs(vUv.x - 0.5) * 2.0;',
      '  float ey = abs(vUv.y - 0.5) * 2.0;',
      '  float edgeX = smoothstep(0.84, 0.96, ex);',
      '  float edgeFadeY = 1.0 - smoothstep(0.82, 1.0, ey);',
      '  float flow = 0.80 + 0.20 * sin(vUv.y * 18.0 - uTime * 7.0);',
      '  vec3 col = uSafe > 0.5 ? vec3(0.20, 0.96, 0.68) : mix(vec3(0.92, 0.16, 0.14), vec3(1.0, 0.55, 0.22), uProg * 0.6);',
      '  float alpha = ((uSafe > 0.5 ? 0.24 : (0.22 + 0.26 * uProg)) * flow + edgeX * 0.55) * edgeFadeY;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));',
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
    const wardHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff4c38, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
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
        crystalGrp: crystalGrp, haloMesh: haloMesh, shards: shards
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
    const soulOrbRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe488, transparent: true, opacity: 0.90,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const soulBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff4c62, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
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
    const losRuneMat = new THREE.MeshBasicMaterial({ color: 0x3cf2aa, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const losShadowMat = new THREE.MeshBasicMaterial({ color: 0x2ef2a8, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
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
    const stakeBeamMat = new THREE.MeshBasicMaterial({ color: 0x80e8ff, transparent: true, opacity: 0.80, blending: THREE.AdditiveBlending, depthWrite: false });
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

    /* v278: 3막 나락의 봉인맥(seal) 3D 부유 봉인 수정 + 회전 토러스 + 순서 연결 영맥 광선 풀 */
    const sealActiveMat = new THREE.MeshStandardMaterial({
      color: 0x0b3a2e, emissive: 0x4ef5c8, emissiveIntensity: 1.75,
      roughness: 0.20, metalness: 0.42, flatShading: true
    });
    const sealWaitMat = new THREE.MeshStandardMaterial({
      color: 0x1e1836, emissive: 0x8e7cf0, emissiveIntensity: 0.85,
      roughness: 0.35, metalness: 0.35, flatShading: true
    });
    const sealHaloMat = new THREE.MeshBasicMaterial({
      color: 0x7efce0, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const sealLinkMat = new THREE.MeshBasicMaterial({
      color: 0x62f2c8, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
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
      const halo = new THREE.Mesh(soulOrbRingGeo, sealHaloMat);
      halo.position.y = 0.95;
      halo.rotation.x = Math.PI * 0.46;
      ng.add(dec, cry, halo);
      ng.visible = false;
      ng.frustumCulled = false;
      scene.add(ng);
      sealNodePool.push({ group: ng, dec: dec, decMat: decMat, cry: cry, halo: halo });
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
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(hexCol) },
          uOpacity: { value: baseOpacity != null ? baseOpacity : 0.88 },
          uTicks: { value: tickCount || 8.0 },
          uSpeed: { value: speed || 2.2 },
          uThick: { value: thickness || 0.048 }
        },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'precision mediump float;',
          'uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform float uTicks; uniform float uSpeed; uniform float uThick;',
          'varying vec2 vUv;',
          'void main() {',
          '  vec2 p = vUv * 2.0 - 1.0;',
          '  float r = length(p);',
          '  if (r > 1.0) discard;',
          '  float ang = atan(p.y, p.x);',
          '  float mainRing = exp(-pow((r - 0.86) / uThick, 2.0));',
          '  float tickWave = 0.55 + 0.45 * sin(ang * uTicks + uTime * uSpeed);',
          '  float innerTick = smoothstep(0.58, 0.95, sin(ang * uTicks - uTime * uSpeed * 1.2)) * exp(-pow((r - 0.72) / (uThick * 0.9), 2.0));',
          '  float hotEdge = exp(-pow((r - 0.86) / (uThick * 0.35), 2.0)) * tickWave;',
          '  float a = (mainRing * (0.45 + 0.55 * tickWave) + innerTick * 0.55) * uOpacity;',
          '  vec3 col = mix(uColor, vec3(1.0, 0.98, 0.90), hotEdge * 0.48);',
          '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.96));',
          '}'
        ].join('\n')
      });
    };
    const riteRingMat = makeRuneRingMat(0x68f5cc, 6.0, 2.4, 0.046, 0.88);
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
    const soakColGeo = new THREE.CylinderGeometry(0.42, 0.78, 5.8, 16, 1, true);
    const soakColFrag = [
      'precision mediump float;',
      'uniform float uTime;',
      'uniform float uProg;',
      'varying vec2 vUv;',
      'void main() {',
      '  float vFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));',
      '  float streak = 0.65 + 0.35 * sin(vUv.x * 37.699 + uTime * 4.5 + vUv.y * 6.0);',
      '  float rise = 0.72 + 0.28 * sin(vUv.y * 16.0 - uTime * 8.5);',
      '  vec3 baseC = mix(vec3(0.95, 0.66, 0.18), vec3(1.0, 0.90, 0.56), uProg * 0.5 + 0.25 * rise);',
      '  float alpha = vFade * streak * rise * (0.48 + 0.32 * uProg);',
      '  gl_FragColor = vec4(baseC, clamp(alpha, 0.0, 0.88));',
      '}'
    ].join('\n');
    const soakColMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uProg: { value: 0.5 } },
      vertexShader: beamVert,
      fragmentShader: soakColFrag,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const soakHaloMat = makeRuneRingMat(0xffdc78, 8.0, -3.0, 0.052, 0.88);
    const soakPillarPool = [];
    for (let si = 0; si < 3; si++) {
      const sg = new THREE.Group();
      const colMesh = new THREE.Mesh(soakColGeo, soakColMat);
      colMesh.position.y = 2.9;
      colMesh.renderOrder = 4;
      const decMat = new THREE.MeshBasicMaterial({
        map: jadeVortexTex, color: 0xffd268, transparent: true, opacity: 0.82,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
      });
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
    const tetherBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff4638, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const tetherBeam = new THREE.Mesh(soulBeamGeo, tetherBeamMat);
    tetherBeam.visible = false;
    tetherBeam.frustumCulled = false;
    tetherBeam.renderOrder = 5;
    scene.add(tetherBeam);
    const tetherRingMat = makeRuneRingMat(0xff6248, 12.0, 2.2, 0.032, 0.72);
    const tetherRing = new THREE.Mesh(geo, tetherRingMat);
    tetherRing.position.y = 0.064;
    tetherRing.visible = false;
    tetherRing.frustumCulled = false;
    tetherRing.renderOrder = 4;
    scene.add(tetherRing);
    /* v409: 흑월 흡인(vortexPull) 3D 바닥 GLSL 청옥 탈출 룬 경계 (2D 점선 타원 완전 대체) */
    const vortexBoundMat = makeRuneRingMat(0x4ef5c8, 16.0, 2.8, 0.028, 0.86);
    const vortexBoundRing = new THREE.Mesh(geo, vortexBoundMat);
    vortexBoundRing.position.y = 0.066;
    vortexBoundRing.visible = false;
    vortexBoundRing.frustumCulled = false;
    vortexBoundRing.renderOrder = 4;
    scene.add(vortexBoundRing);

    /* v280: 삼연격(rhythm) 3D 수축 패링 토러스 링 + 목표 내측 링 */
    const rhythmGroup = new THREE.Group();
    const rhythmOuterMat = makeRuneRingMat(0x52f5cc, 8.0, 4.0, 0.045, 0.94);
    const rhythmInnerMat = makeRuneRingMat(0xffe488, 8.0, -2.5, 0.055, 0.82);
    const rhythmOuter = new THREE.Mesh(geo, rhythmOuterMat);
    rhythmOuter.position.y = 0.078;
    rhythmOuter.renderOrder = 5;
    const rhythmInner = new THREE.Mesh(geo, rhythmInnerMat);
    rhythmInner.position.y = 0.068;
    rhythmInner.scale.set(1.05, 1, 1.05);
    rhythmInner.renderOrder = 4;
    const rhythmDecMat = new THREE.MeshBasicMaterial({
      map: jadeVortexTex, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide
    });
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
          /* 1) 외곽 카운트다운 아크 (잔여 빈틈 시간 직관 표시) */
          float outerBand = exp(-pow((r - 0.82) / 0.048, 2.0));
          float inArc = step(normA, max(0.02, uFrac));
          float tipGlow = exp(-pow(abs(normA - uFrac) / 0.045, 2.0)) * outerBand * 1.4;
          /* 2) 역회전 8방위 파훼 눈금 룬 */
          float ticks = smoothstep(0.65, 0.96, sin(ang * 8.0 - uTime * 2.6)) * exp(-pow((r - 0.66) / 0.055, 2.0));
          /* 3) 내부 4갈래 균열 파동 + 부드러운 청옥-금빛 코어 광채 */
          float innerRing = exp(-pow((r - 0.48) / 0.035, 2.0)) * (0.55 + 0.45 * sin(ang * 4.0 + uTime * 3.8));
          float softPool = exp(-r * r * 3.6) * 0.28;
          vec3 goldCol = vec3(1.0, 0.84, 0.42);
          vec3 jadeCol = vec3(0.42, 0.96, 0.82);
          vec3 hotCol  = vec3(1.0, 0.98, 0.88);
          float alpha = (outerBand * (0.16 + 0.82 * inArc) + tipGlow + ticks * 0.65 + innerRing * 0.48 + softPool) * uOpacity;
          vec3 col = mix(goldCol, jadeCol, innerRing * 0.55 + softPool * 0.8) + hotCol * tipGlow * 0.65;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
        }
      `
    });
    const openSigilMesh = new THREE.Mesh(geo, openRingMat);
    openSigilMesh.position.y = 0.065;
    openSigilMesh.renderOrder = 4;
    openRing.add(openSigilMesh);

    const openMandalaMat = new THREE.MeshBasicMaterial({
      map: jadeVortexTex, color: 0xffdc7a, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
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
    const shoulderWard = makePlane(mandalaTex, 0.057);
    shoulderWard.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 blade = vMapUv * 2.0 - 1.0;
        if (length(blade) > 1.0 || blade.x < -0.03) discard;
        diffuseColor.rgb = mix(vec3(0.72, 0.10, 0.06), vec3(1.0, 0.78, 0.42), diffuseColor.a);
        diffuseColor.a = max(0.18 * opacity, diffuseColor.a);
      `);
    };
    this.shoulderWard = shoulderWard;
    this.signatureProps = new THREE.Group();
    scene.add(this.signatureProps);
    this.propAssets = import('./glbprops.js?v=v437').then(async ({loadPropModel, clonePropModel}) => {
      const entries = await Promise.all(['interactiveBelfry','bellGate','lantern','bronzeCenser','interactiveBloodstone','../weapons/baekgol_glaive','../weapons/cheonyeo_flame','forma_los_stele','forma_bloodstone','forma_thunder_stake','forma_seal_crystal','forma_soul_orb','forma_soak_altar'].map(async key => {
        try { return [key, await loadPropModel(key + '.glb')]; } catch (_) { return [key, null]; }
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
          slot.group.add(m);
          if (slot.cry) slot.cry.visible = false;
          if (slot.inner) slot.inner.visible = false;
        });
      }
      /* v407: 잔여 보스 기믹 3종(봉인 수정·원혼 구슬·결계 제단) Forma GLB 자동 마운트 */
      const sealTpl = map.get('forma_seal_crystal');
      if (sealTpl && sealNodePool) {
        sealNodePool.forEach(function (slot) {
          const m = clonePropModel(sealTpl);
          m.scale.setScalar(1.0);
          slot.group.add(m);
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
    this.ground3d = {
      bossMandala, sweepMesh, hazardPool, impactPool, beamPool, zoneMesh, bandPool,
      cursedWardPool, soulOrbPool, losPillarPool, chainStakePool, chainStakeBeam,
      sealNodePool, sealLinkPool, sealActiveMat, sealWaitMat,
      riteAnchor, riteDec, riteRing, riteRingMat, soakHaloMat, rhythmInnerMat,
      soakPillarPool, soakColMat,
      tetherBeam, tetherBeamMat, tetherRing, tetherRingMat, vortexBoundRing, vortexBoundMat,
      rhythmGroup, rhythmOuter, rhythmOuterMat, rhythmInner, rhythmDec,
      openRing, openRingMat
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

  syncGround3D(boss, hazards, t, dt, slamR, wards, hero, shrinkPillars) {
    const g = this.ground3d;
    if (!g) return;
    const rite = boss?.alive && (boss.signature || (boss.trial?.props && boss.trial)) || null;
    const ward = this.shoulderWard;
    ward.visible = rite?.kind === 'shoulder';
    if (ward.visible) {
      ward.position.set(boss.x,0.057,boss.z);
      ward.scale.set(5,1,5);
      ward.rotation.y = -(rite.angle + rite.side * Math.PI / 2);
      ward.material.opacity = 0.5 + 0.45 * clamp(rite.time / rite.duration,0,1);
    }
    if (rite !== this.visibleSignature) {
      this.visibleSignature = rite;
      this.signatureProps.clear();
      if (rite?.props.length) this.propAssets.then(assets => {
        if (this.visibleSignature !== rite) return;
        for (const p of rite.props) {
          const asset = assets.get(p.model);
          if (!asset) continue;
          const model = asset.scene.clone();
          const scale = p.height / asset.height;
          model.scale.multiplyScalar(scale);
          model.position.set(p.x - asset.center.x * scale, -asset.base * scale, p.z - asset.center.z * scale);
          model.userData.anchor = model.position.clone();
          model.userData.riteProp = p;
          model.visible = !p.used;
          this.signatureProps.add(model);
        }
      });
    }
    for (const model of this.signatureProps.children) {
      const p = model.userData.riteProp, anchor = model.userData.anchor;
      model.visible = !p.used;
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
      } else if (boss.state === 'slamTele' && boss.slam) {
        const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.slam.tele), 0, 1);
        show = true; bx = boss.slam.x; bz = boss.slam.z;
        R = (slamR || 3.2) * 1.04; rot = (t || 0) * 0.85; op = 0.48 + 0.44 * u;
      } else if (boss.state === 'chant' && boss.chant) {
        show = true; bx = boss.x; bz = boss.z;
        R = 2.7 + 0.25 * Math.sin((t || 0) * 4); rot = (t || 0) * 0.55; op = 0.78;
      } else if (boss.state === 'kiai' && boss.kiai) {
        const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.kiai.t), 0, 1);
        show = true; bx = boss.x; bz = boss.z;
        R = 3.2 - 0.8 * u; rot = -(t || 0) * 1.15; op = 0.55 + 0.35 * u;
      } else if (boss.state === 'volleyTele') {
        const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.volleyTele || 0.8), 0, 1);
        show = true; bx = boss.x; bz = boss.z;
        R = 2.35 + 0.35 * u; rot = (t || 0) * 1.1; op = 0.45 + 0.42 * u;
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
        bm.material.opacity = op;
      }
      /* 1.5) v0.53 언월 횡참 수묵 초승달 3D 바닥 데칼 (주인공/보스 아래) */
      if (sw) {
        if (rite?.kind === 'shoulder') {
          sw.visible = true;
          sw.position.set(boss.x, 0.06, boss.z);
          sw.scale.set(5, 1, 5);
          sw.rotation.y = -(rite.angle + rite.side * Math.PI / 2);
          sw.material.opacity = 0.55 + 0.4 * clamp(rite.time / rite.duration, 0, 1);
        } else if (boss.state === 'sweepTele' && boss.sweep) {
          const u = clamp((boss.stateT || 0) / Math.max(0.01, boss.sweep.tele), 0, 1);
          const sr = (boss.sweep.range || 6.0) * 1.08;
          sw.visible = true;
          sw.position.set(boss.x, 0.054, boss.z);
          sw.scale.set(sr, 1, sr);
          /* PlaneGeometry rotateX(-PI/2)는 캔버스 +X가 월드 +X, 캔버스 +Y가 월드 +Z -> rotation.y = -aimA */
          sw.rotation.y = -(boss.sweep.aimA || 0);
          sw.material.opacity = 0.50 + 0.46 * u;
        } else {
          sw.visible = false;
        }
      }
    } else {
      bm.visible = false;
      if (sw) sw.visible = false;
    }

    /* 1.8) v277: 3D GLSL 빔·구역·삼재 파동 셰이더 동기화 (캐릭터 아래 y=0.055) */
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
          slot.cry.material = isCur ? g.sealActiveMat : g.sealWaitMat;
          slot.cry.scale.setScalar(isCur ? 1.18 * pulse : 0.85);
          slot.cry.position.y = (isCur ? 1.02 : 0.84) + 0.12 * Math.sin(nowT * 5.0 + ni);
          slot.cry.rotation.y = nowT * (isCur ? 3.2 : 1.4) + ni;
          slot.dec.scale.set((isCur ? 1.55 : 1.05) * pulse, 1, (isCur ? 1.55 : 1.05) * pulse);
          slot.dec.rotation.y = nowT * (isCur ? 2.4 : 0.9) + ni;
          slot.decMat.opacity = isCur ? 0.92 : 0.42;
          slot.halo.visible = isCur;
          if (isCur) {
            slot.halo.scale.setScalar(1.25 * pulse);
            slot.halo.rotation.z = nowT * 3.8;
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
          slot.dec.rotation.y = nowT * 1.6 + pi;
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
        g.vortexBoundMat.uniforms.uOpacity.value = 0.65 + 0.28 * Math.sin(nowT * 8.0);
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
        g.rhythmDec.rotation.y = nowT * 2.2;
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
          ud.mandalaMat.opacity = (0.14 + 0.24 * frac);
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
          if (!w.armed) {
            const f = clamp((w.age || 0) / Math.max(0.1, w.armDur || 1.2), 0, 1);
            const sr = r * (0.45 + 0.55 * f);
            slot.crackMesh.scale.set(sr, 1, sr);
            slot.crackMat.opacity = 0.25 + 0.45 * f;
            slot.vortexMesh.scale.set(sr * 0.9, 1, sr * 0.9);
            slot.vortexMesh.rotation.y = nowT * 0.9;
            slot.vortexMat.opacity = 0.22 + 0.42 * f;
            slot.crystalGrp.visible = true;
            slot.crystalGrp.position.y = 0.18 + 0.58 * f;
            slot.crystalGrp.scale.setScalar(0.35 + 0.65 * f);
            slot.crystalGrp.rotation.y = nowT * 1.4 + wi;
          } else {
            const pulse = 1.0 + 0.08 * Math.sin(nowT * 6.0 + wi);
            slot.crackMesh.scale.set(r * 1.15, 1, r * 1.15);
            slot.crackMat.opacity = 0.78;
            slot.vortexMesh.scale.set(r * 1.12 * pulse, 1, r * 1.12 * pulse);
            slot.vortexMesh.rotation.y = nowT * 1.6 + wi;
            slot.vortexMat.opacity = 0.78 + 0.16 * Math.sin(nowT * 7.0 + wi);
            slot.crystalGrp.visible = true;
            slot.crystalGrp.position.y = 0.80 + 0.12 * Math.sin(nowT * 4.2 + wi);
            slot.crystalGrp.scale.setScalar(1.0);
            slot.crystalGrp.rotation.y = nowT * 1.8 + wi;
            slot.haloMesh.rotation.z = nowT * 2.4;
            for (let si = 0; si < slot.shards.length; si++) {
              const sa = nowT * 3.1 + (si * Math.PI * 2) / 3 + wi;
              slot.shards[si].position.set(Math.cos(sa) * 0.52, Math.sin(nowT * 4.5 + si) * 0.12, Math.sin(sa) * 0.52);
              slot.shards[si].rotation.y = -sa;
            }
          }
        }
      }
    }

    /* 2) 다중 장판 마법진 풀 (v1.07 Zero-GC 인덱스 순회) */
    let hi = 0;
    const hLen = hazards ? hazards.length : 0;
    for (let i = 0; i < g.hazardPool.length; i++) {
      const m = g.hazardPool[i];
      let h = null;
      while (hi < hLen) {
        const cand = hazards[hi++];
        if (cand && !cand.done && !cand.dead) { h = cand; break; }
      }
      if (!h) { m.visible = false; continue; }
      const u = clamp(h.t / Math.max(0.01, h.delay), 0, 1);
      m.visible = true;
      m.position.set(h.x, 0.052, h.z);
      m.scale.set(h.r * 1.02, 1, h.r * 1.02);
      m.rotation.y = (t || 0) * 0.8 + i;
      m.material.opacity = 0.42 + 0.46 * u;
    }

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
    this.chargeTrail.push({ x, z, t: 0, dur: 0.44, color: color || 'crimson' });
    if (this.chargeTrail.length > 28) this.chargeTrail.shift();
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

  triggerSlamImpact(x, z, r) {
    this.spawnImpact3D(x, z, r || 3.0, 1.35);
    this.events.push({ kind: 'slam', x, z, r: r || 3.0, t: 0, dur: 1.05, seed: Math.random() * 6.28 });
    this.events.push({ kind: 'kanji', text: '울림', x, z, y: 1.6, color: [236, 78, 54], rim: [255, 218, 136], t: 0, dur: 0.78 });
  }

  triggerSweepBurst(x, z, aimA, range) {
    this.events.push({ kind: 'sweep', x, z, ang: aimA || 0, r: range || 5.8, t: 0, dur: 0.58 });
    this.events.push({ kind: 'kanji', text: '참', x, z, y: 1.7, color: [244, 84, 58], rim: [255, 224, 148], t: 0, dur: 0.68 });
  }

  triggerKiaiBurst(x, z, parried) {
    /* v404: 3D spawnShockwave와 겹치던 2D wave 스프라이트 제거 -> 캘리그래피 텍스트만 선명하게 표시 */
    this.events.push({
      kind: 'kanji', text: parried ? '파훼' : '기합', x, z, y: 1.9,
      color: parried ? [255, 228, 122] : [238, 84, 60],
      rim: parried ? [255, 250, 220] : [24, 14, 12],
      t: 0, dur: 0.78
    });
  }

  triggerHazardBlast(x, z, r) {
    this.spawnImpact3D(x, z, r || 2.5, 0.95);
    this.events.push({ kind: 'slam', x, z, r: r || 2.5, t: 0, dur: 0.85, seed: Math.random() * 6.28, minor: true });
  }

  triggerGroggyBreak(x, z) {
    /* v404: 3D spawnShockwave와 겹치던 2D wave 제거 */
    this.events.push({ kind: 'kanji', text: '붕괴', x, z, y: 2.1, color: [248, 212, 102], rim: [20, 14, 10], t: 0, dur: 0.84 });
  }

  triggerSmokeBurst(x, z, jade) {
    this.events.push({ kind: 'smoke', x, z, r: 2.4, jade: !!jade, t: 0, dur: 0.55, seed: Math.random() * 6.28 });
  }

  /* =====================================================================
   * v0.52 통합 원글랜스 스킬 예고 & 타이밍 배너 (상단 보스 HP 바 바로 아래)
   * info: { mode: 'dodge'|'parry'|'break'|'seal', name, hint, f, sweetStart, sweetOpen, urgent }
   * ===================================================================== */
  drawSkillBanner(ctx, r, info, t) {
    if (!info) return;
    const S = BANNER_STYLE[info.mode] || BANNER_STYLE.dodge;
    const f = clamp(info.f || 0, 0, 1);
    const sweet = info.sweetStart != null ? clamp(info.sweetStart, 0, 0.95) : 0.78;
    const isNow = !!info.sweetOpen || (info.mode === 'dodge' && f >= sweet);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 26);

    const w = Math.min(372, r.width - 20);
    const h = 52;
    const x = (r.width - w) * 0.5;
    const y = 132;

    ctx.save();
    /* 배경 패널 (한지 먹프레임 + 반응 순간 밝은 금/주홍 맥동) */
    ctx.fillStyle = isNow
      ? (info.mode === 'parry' ? 'rgba(96,68,14,0.95)' : 'rgba(92,20,16,0.95)')
      : S.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);
    else ctx.rect(x, y, w, h);
    ctx.fill();

    ctx.strokeStyle = isNow ? ('rgba(255,244,196,' + (0.75 + 0.25 * pulse).toFixed(3) + ')') : S.border;
    ctx.lineWidth = isNow ? 2.5 : 1.5;
    ctx.stroke();

    /* 왼쪽 대응 배지 ([회피] / [받아치기] / [파훼] / [봉인]) */
    const bw = 62;
    ctx.fillStyle = S.accent;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + 6, y + 6, bw, 20, 4);
    else ctx.rect(x + 6, y + 6, bw, 20);
    ctx.fill();
    ctx.font = '700 11.5px "InkSerif", serif';
    ctx.fillStyle = '#140f0c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(S.tag, x + 6 + bw * 0.5, y + 16);

    /* 1행: 스킬명 + 반응 상태 / 2행: 크고 선명한 즉시 행동 지시문 (플레이어가 베는 중에도 한눈에 식별) */
    ctx.textAlign = 'left';
    ctx.font = '700 13px "InkSerif", serif';
    ctx.fillStyle = '#fff5dc';
    const nameStr = info.name || '';
    ctx.fillText(nameStr, x + bw + 10, y + 16, w - bw - 82);

    ctx.textAlign = 'right';
    ctx.font = '700 12px "InkSerif", sans-serif';
    const hasRem = typeof info.rem === 'number' && isFinite(info.rem);
    const urgent = isNow || (hasRem && info.rem <= 0.65);
    ctx.fillStyle = urgent ? '#fff08a' : 'rgba(235,215,175,0.90)';
    const statusCore = info.mode === 'burn'
      ? '극딜'
      : (isNow ? (info.mode === 'parry' ? '지금 탭!' : (info.mode === 'dodge' ? '지금 회피!' : '지금 파훼!')) : '시전');
    const statusTxt = hasRem ? (statusCore + ' ' + info.rem.toFixed(1) + '초') : statusCore;
    ctx.fillText(statusTxt, x + w - 10, y + 16, 108);

    ctx.textAlign = 'center';
    ctx.font = '700 13px "InkSerif", "Gowun Batang", sans-serif';
    ctx.fillStyle = isNow ? '#fff4a8' : '#ffd88a';
    const actHint = '▶ ' + (info.hint || S.hint);
    ctx.fillText(actHint, x + w * 0.5, y + 34, w - 16);

    /* 하단 정밀 타이밍 게이지 바 */
    const bx = x + 6, by = y + 43, barW = w - 12, barH = 6;
    ctx.fillStyle = 'rgba(10,8,8,0.72)';
    ctx.fillRect(bx, by, barW, barH);

    /* 반응 스위트스팟(금빛 패링 창 / 직전 회피 창) 구간 표시 */
    if (info.mode === 'parry' || info.mode === 'dodge') {
      const sx = bx + barW * sweet;
      const sw = barW * (1 - sweet);
      ctx.fillStyle = info.mode === 'parry'
        ? ('rgba(255,222,102,' + (isNow ? 0.92 : 0.45).toFixed(3) + ')')
        : ('rgba(255,146,112,' + (isNow ? 0.85 : 0.35).toFixed(3) + ')');
      ctx.fillRect(sx, by, sw, barH);
    }

    /* 진행 채움 */
    ctx.fillStyle = isNow ? '#fff4be' : S.accent;
    ctx.fillRect(bx, by, barW * f, barH);

    /* 현재 타이밍 커서(흰 세로 눈금) */
    const cx = bx + barW * f;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 1.5, by - 2, 3, barH + 4);
    ctx.restore();
  }

  /* =====================================================================
   * v277 WoW DBM식 레이드 중앙 상단 대형 기믹 경보 (스킬 시전 시작 시 1.55초 팝업)
   * ===================================================================== */
  drawRaidWarning(ctx, r, info, t, onTrigger) {
    const nowT = t || 0;
    if (!this._raidWarn) {
      this._raidWarn = { key: '', t0: 0 };
    }
    if (!info) { this._raidWarn.key = ''; return; }
    const rw = this._raidWarn;
    const key = info.stateKey || (info.name + '|' + (info.wowAlert || info.hint || ''));
    if (rw.key !== key) {
      rw.key = key;
      rw.t0 = nowT;
      if (typeof onTrigger === 'function') onTrigger(info.mode || 'dodge');
    }

    const S = BANNER_STYLE[info.mode] || BANNER_STYLE.dodge;
    const f = clamp(info.f || 0, 0, 1);
    const sweet = info.sweetStart != null ? clamp(info.sweetStart, 0, 0.95) : 0.78;
    const isNow = !!info.sweetOpen || (info.mode === 'dodge' && f >= sweet);
    const hasRem = typeof info.rem === 'number' && isFinite(info.rem);
    const age = Math.max(0, nowT - rw.t0);
    const popIn = clamp(age / 0.14, 0, 1);
    const isIntro = age < 1.1;
    const pulse = 0.5 + 0.5 * Math.sin(nowT * 24);

    const w = Math.min(360, r.width - 24);
    const h = 52;
    const cx = r.width * 0.5;
    const cy = 152;

    ctx.save();
    ctx.translate(cx, cy);
    if (isIntro) {
      const sc = 0.92 + 0.08 * popIn;
      ctx.scale(sc, sc);
    }

    /* 통합 DBM 배너 배경 */
    ctx.fillStyle = isNow
      ? (info.mode === 'parry' ? 'rgba(92,64,14,0.94)' : (info.mode === 'burn' ? 'rgba(12,56,46,0.94)' : 'rgba(84,18,16,0.94)'))
      : S.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 8);
    else ctx.rect(-w * 0.5, -h * 0.5, w, h);
    ctx.fill();

    ctx.strokeStyle = (isNow || isIntro) ? ('rgba(255,244,196,' + (0.72 + 0.28 * pulse).toFixed(3) + ')') : S.border;
    ctx.lineWidth = (isNow || isIntro) ? 2.4 : 1.6;
    ctx.stroke();

    /* 좌측 역할 배지 */
    const bw = 60;
    ctx.fillStyle = S.accent;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.5 + 7, -h * 0.5 + 6, bw, 18, 4);
    else ctx.rect(-w * 0.5 + 7, -h * 0.5 + 6, bw, 18);
    ctx.fill();
    ctx.font = '700 11px "InkSerif", sans-serif';
    ctx.fillStyle = '#140f0c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(S.tag, -w * 0.5 + 7 + bw * 0.5, -h * 0.5 + 15);

    /* 1행 중앙: 스킬명 · 우측: 남은 시전 시간 */
    ctx.textAlign = 'left';
    ctx.font = '700 12.5px "InkSerif", serif';
    ctx.fillStyle = '#fff5dc';
    ctx.fillText(info.name || '', -w * 0.5 + bw + 13, -h * 0.5 + 15, w - bw - 108);

    ctx.textAlign = 'right';
    ctx.font = '700 11.5px "InkSerif", sans-serif';
    const urgent = isNow || (hasRem && info.rem <= 0.65);
    ctx.fillStyle = urgent ? '#fff08a' : 'rgba(235,215,175,0.92)';
    const statusCore = info.mode === 'burn' ? '극딜' : (isNow ? (info.mode === 'parry' ? '지금 탭!' : (info.mode === 'dodge' ? '지금 회피!' : '지금 파훼!')) : '시전');
    ctx.fillText(hasRem ? (statusCore + ' ' + info.rem.toFixed(1) + '초') : statusCore, w * 0.5 - 10, -h * 0.5 + 15, 86);

    /* 2행: 크고 선명한 즉시 행동 지시문 */
    ctx.textAlign = 'center';
    ctx.font = '800 14.5px "InkSerif", "Gowun Batang", sans-serif';
    ctx.fillStyle = (isNow || isIntro) ? '#fff6b2' : '#ffd88a';
    const actTxt = '▶ ' + (info.wowAlert || info.hint || S.hint);
    ctx.fillText(actTxt, 0, 7, w - 18);

    /* 하단 타이밍 바 */
    const bx = -w * 0.5 + 7, by = h * 0.5 - 10, barW = w - 14, barH = 5;
    ctx.fillStyle = 'rgba(10,8,8,0.75)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = isNow ? '#fff4be' : S.accent;
    ctx.fillRect(bx, by, barW * f, barH);
    ctx.restore();
  }

  /* v1.06 기믹 전용 혼령 시각 강조 링 + 주인공→안전지대 유도 점선 */
  drawZoneSpiritGuide(ctx, project, hero, sp, t) {
    if (!sp || !sp.alive || !sp.zoneTag) return;
    const pal = this._pal();
    const isGold = sp.zoneTag === 'soak';
    const isJade = sp.zoneTag === 'rhythm' || sp.zoneTag === 'tether' || sp.zoneTag === 'gaze';
    const col = isGold ? pal.soak : (isJade ? pal.parry : pal.safe);
    const colRgba = isGold ? (pal.soakFill + '0.72)') : (pal.safeFill + '0.72)');
    const p = project(sp.x, sp.z, 1.32);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 14);
    ctx.save();
    /* 1) 지면 안전 타겟 회전 링 */
    groundPoly(ctx, project, sp.x, sp.z, 0.95 + 0.16 * pulse, 24, (t || 0) * 1.8);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    /* 2) 주인공 발밑 -> 전용 혼령 유도 점선 */
    if (hero) {
      const hp = project(hero.x, hero.z, 0.35);
      ctx.strokeStyle = colRgba;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -(t || 0) * 44;
      ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    /* 3) 혼령 구슬 외곽 맥동 링 */
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22 + 5 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  /* v1.03 시선 회피 (Gaze) — 보스 머리 위 붉은 눈 인장 + 전방 시선 원뿔 + 등 뒤 안전 표식 */
  drawGazeTele(ctx, project, bx, bz, aimA, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const hp = project(bx, bz, 2.65);
    ctx.save();
    /* 1) 전방 위험 시선 부채꼴 — 고대비 진홍 채움 + 선명한 경계선 + 차오르는 타이밍 호 */
    const R = 8.5, half = 1.05;
    const c = project(bx, bz, 0.06);
    ctx.beginPath(); ctx.moveTo(c.x, c.y);
    for (let i = 0; i <= 20; i++) {
      const a = aimA - half + (i / 20) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.06);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    const pal = this._pal();
    ctx.fillStyle = pal.dangerFill + (urgent ? '0.46)' : (0.24 + 0.18 * u).toFixed(3) + ')');
    ctx.fill();
    ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4c3c';
    ctx.lineWidth = urgent ? 3.6 : 2.8;
    ctx.stroke();

    /* 진행도 u에 따라 중심에서 뻗어 나가는 타이밍 부채꼴 */
    const progR = Math.max(0.5, R * u);
    ctx.beginPath(); ctx.moveTo(c.x, c.y);
    for (let i = 0; i <= 16; i++) {
      const a = aimA - half + (i / 16) * (half * 2);
      const p = project(bx + Math.cos(a) * progR, bz + Math.sin(a) * progR, 0.07);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(255,212,140,0.34)' : (pal.dangerFill + (0.16 + 0.16 * u).toFixed(3) + ')');
    ctx.fill();
    ctx.strokeStyle = '#fff0b8';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    /* 2) 보스 머리 위 붉은 눈 인장 */
    const ew = 28 + 10 * u, eh = 13 + 5 * u;
    ctx.beginPath(); ctx.ellipse(hp.x, hp.y, ew, eh, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,8,10,0.88)'; ctx.fill();
    ctx.strokeStyle = urgent ? '#FFF0C2' : pal.danger; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(hp.x, hp.y, 7 + 3 * Math.sin(t * 20), 0, Math.PI * 2);
    ctx.fillStyle = pal.danger; ctx.fill();
    ctx.restore();
  }

  /* v1.03 부채꼴 순차 절단 (6-Slice Pizza) — 고대비 진홍 위험 + 청록 안전 칸 테두리 */
  drawPizzaTele(ctx, project, bx, bz, baseA, oddDanger, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const R = 9.5;
    const c = project(bx, bz, 0.05);
    const pal = this._pal();
    ctx.save();
    for (let s = 0; s < 6; s++) {
      const danger = (s % 2 === 1) === !!oddDanger;
      const a0 = baseA + s * (Math.PI / 3);
      const a1 = a0 + (Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      for (let i = 0; i <= 10; i++) {
        const a = a0 + (i / 10) * (a1 - a0);
        const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.05);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      if (danger) {
        ctx.fillStyle = urgent ? (pal.dangerFill + '0.48)') : (pal.dangerFill + (0.24 + 0.20 * u).toFixed(3) + ')');
        ctx.fill();
        ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
        ctx.lineWidth = urgent ? 3.2 : 2.4;
        ctx.stroke();
      } else {
        ctx.fillStyle = pal.safeFill + '0.24)';
        ctx.fill();
        ctx.strokeStyle = '#3cf2aa';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* v1.02 청록 안전 도넛 결계 (In / Out) — 고대비 경계선 + 차오르는 타이밍 링 */
  drawDonutTele(ctx, project, bx, bz, innerR, outerR, safeInside, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    ctx.save();
    const pal = this._pal();
    if (safeInside) {
      /* 바깥 도넛 = 위험(진홍), 안쪽 원 = 안전(청록) */
      groundPoly(ctx, project, bx, bz, outerR, 44, 0);
      ctx.fillStyle = pal.dangerFill + (urgent ? '0.42)' : (0.22 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      /* 수렴 타이밍 링 (outerR -> innerR) */
      const progR = innerR + (outerR - innerR) * (1 - u);
      groundPoly(ctx, project, bx, bz, progR, 40, -t * 0.35);
      ctx.strokeStyle = '#fff0b8';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      /* 안쪽 안전 원 */
      groundPoly(ctx, project, bx, bz, innerR, 40, t * 0.4);
      ctx.fillStyle = pal.safeFill + '0.32)';
      ctx.fill();
      ctx.strokeStyle = '#3cf2aa';
      ctx.lineWidth = 3.6;
      ctx.stroke();
    } else {
      /* 안쪽 원 = 위험(진홍), 바깥 = 안전(청록) */
      groundPoly(ctx, project, bx, bz, innerR, 40, 0);
      ctx.fillStyle = pal.dangerFill + (urgent ? '0.44)' : (0.24 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff0b8' : '#ff4838';
      ctx.lineWidth = 3.4;
      ctx.stroke();

      /* 팽창 타이밍 원 (0 -> innerR) */
      groundPoly(ctx, project, bx, bz, Math.max(0.3, innerR * u), 36, -t * 0.4);
      ctx.fillStyle = urgent ? 'rgba(255,216,156,0.34)' : (pal.dangerFill + (0.16 + 0.16 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = '#fff0b8';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      /* 바깥 안전 경계선 */
      groundPoly(ctx, project, bx, bz, innerR + 0.45, 42, t * 0.3);
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = '#3cf2aa';
      ctx.lineWidth = 3.0;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /* v1.02 호박빛 소크 결계 기둥 (#F2B84B) — 수직 빛기둥 + 안쪽 화살표 + 진행 링 */
  drawSoakPillars(ctx, project, pillars, t) {
    if (!pillars || !pillars.length) return;
    ctx.save();
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      if (p.done) continue;
      const u = clamp((p.t || 0) / Math.max(0.1, p.dur || 3.2), 0, 1);
      const base = project(p.x, p.z, 0.05);
      const top = project(p.x, p.z, 6.2);
      const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      grad.addColorStop(0, 'rgba(242,184,75,0.48)');
      grad.addColorStop(0.65, 'rgba(242,184,75,0.16)');
      grad.addColorStop(1, 'rgba(242,184,75,0)');
      ctx.fillStyle = grad;
      const bw = 22 + 10 * Math.sin(t * 8 + i);
      ctx.fillRect(base.x - bw * 0.5, top.y, bw, Math.max(10, base.y - top.y));
      groundPoly(ctx, project, p.x, p.z, p.r || 2.2, 36, 0);
      ctx.fillStyle = 'rgba(242,184,75,0.16)'; ctx.fill();
      ctx.strokeStyle = '#F2B84B'; ctx.lineWidth = 3.2; ctx.stroke();
      groundPoly(ctx, project, p.x, p.z, Math.max(0.2, (p.r || 2.2) * (1 - u)), 32, t * 0.6);
      ctx.strokeStyle = '#FFF3C4'; ctx.lineWidth = 2.2; ctx.stroke();
      drawOutlinedLabel(ctx, '결계 진입!', base.x, base.y - 24, '#FFE494', '700 13px ' + INK_SERIF_FONT, 4, 'rgba(10,12,16,0.9)');
    }
    ctx.restore();
  }

  /* v1.02 혈사슬 결속 (Tether) — 보스↔주인공 붉은 사슬 + 이탈 절단 게이지 */
  drawTetherChain(ctx, project, bx, bz, hx, hz, curDist, breakDist, t) {
    const bp = project(bx, bz, 1.15);
    const hp = project(hx, hz, 1.0);
    const frac = clamp(curDist / Math.max(1, breakDist), 0, 1);
    ctx.save();
    const pal = this._pal();
    ctx.strokeStyle = frac >= 0.78 ? pal.parry : pal.danger;
    ctx.lineWidth = 3.6;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath(); ctx.moveTo(bp.x, bp.y); ctx.lineTo(hp.x, hp.y); ctx.stroke();
    ctx.setLineDash([]);
    const mx = (bp.x + hp.x) * 0.5, my = (bp.y + hp.y) * 0.5 - 16;
    ctx.font = '700 13px "InkSerif", "Gowun Batang", serif'; ctx.textAlign = 'center';
    const txt = '사슬 절단 ' + Math.round(frac * 100) + '%';
    drawOutlinedLabel(ctx, txt, mx, my, frac >= 0.78 ? '#85F5D4' : '#FF9A8A', null, 4);
    ctx.restore();
  }

  /* v1.02 세키로식 3연속 리듬 패링 (Rhythm Deflect) — 옥빛 수축 링 + 3박자 핍 */
  drawRhythmTell(ctx, project, hs, bx, bz, beatIdx, totalBeats, rem, beatDur, t) {
    const inJust = rem <= 0.22 && rem >= -0.04;
    const frac = clamp(rem / Math.max(0.1, beatDur), 0, 1);
    ctx.save();
    const innerR = 28, outerR = 28 + 56 * frac;
    const pal = this._pal();
    ctx.strokeStyle = inJust ? pal.parry : 'rgba(242,184,75,0.82)';
    ctx.lineWidth = inJust ? 4.0 : 2.4;
    ctx.beginPath(); ctx.arc(hs.x, hs.y, outerR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = inJust ? '#FFF8D6' : 'rgba(242,184,75,0.34)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(hs.x, hs.y, innerR, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '700 13px "InkSerif", "Gowun Batang", serif'; ctx.textAlign = 'center';
    const txt = (inJust ? '막기! ' : '리듬 패링 ') + (beatIdx + 1) + '/' + totalBeats;
    drawOutlinedLabel(ctx, txt, hs.x, hs.y - innerR - 12, inJust ? '#85F5D4' : '#F2CC79', null, 4);
    const tp = project(bx, bz, 1.5);
    const gr = inJust ? 26 : 14;
    ctx.translate(tp.x, tp.y);
    ctx.rotate(t * 4);
    ctx.fillStyle = inJust ? '#85F5D4' : '#FF785A';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = (i % 2 === 0) ? gr : gr * 0.22;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /* v357: 내려찍기 수묵 이중 먹선 + 8방 지반 균열 눈금 + 백열 팽창 링 */
  drawSlamTele(ctx, project, x, z, R, f, t) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const easeU = 1 - Math.pow(1 - u, 2);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 은은한 진홍 수묵 농담 바닥 (지반 질감 가독성 유지) */
    groundPoly(ctx, project, x, z, R, 42, 0);
    ctx.fillStyle = urgent
      ? 'rgba(228,46,38,' + (0.20 + 0.08 * Math.sin(t * 28)).toFixed(3) + ')'
      : 'rgba(156,24,28,' + (0.10 + 0.10 * u).toFixed(3) + ')';
    ctx.fill();

    /* 2) 수묵 이중 먹선 외곽 경계 (진한 먹테 + 주홍/백금 날빛) */
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = urgent ? 6.6 : 5.0;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#ffeab8' : 'rgba(255,78,56,0.92)';
    ctx.lineWidth = urgent ? 2.8 : 2.1;
    ctx.stroke();

    /* 3) 8방 방사형 균열 붓끝 눈금 (타격 범위 정밀 인지) */
    const tickIn = R * (0.80 - 0.06 * u);
    const tickOut = R * 1.05;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const p0 = project(x + Math.cos(a) * tickIn, z + Math.sin(a) * tickIn, 0.06);
      const p1 = project(x + Math.cos(a) * tickOut, z + Math.sin(a) * tickOut, 0.06);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.strokeStyle = 'rgba(12,8,10,0.62)';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.strokeStyle = urgent ? 'rgba(255,244,200,0.92)' : 'rgba(255,112,82,0.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    /* 4) 0 -> R 백열 타이밍 링 (외곽 먹선에 닿는 순간 충격파 폭발) */
    const rNow = Math.max(0.24, R * easeU);
    groundPoly(ctx, project, x, z, rNow, 38, -t * 0.35);
    ctx.fillStyle = urgent ? 'rgba(255,224,158,0.16)' : 'rgba(255,118,74,0.11)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,8,10,0.52)';
    ctx.lineWidth = urgent ? 5.6 : 4.2;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#fff9dc' : 'rgba(255,212,146,0.92)';
    ctx.lineWidth = urgent ? 3.0 : 2.2;
    ctx.stroke();

    /* 5) attack-tell: 직전 경보(u>=0.78) 시 8방 내향 위험 갈매기 표식(색각·무음 환경 중복 채널) */
    if (urgent) {
      const tipR = R * (0.86 - 0.04 * Math.sin(t * 28));
      const wingR = R * 1.12;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const tip = project(x + Math.cos(a) * tipR, z + Math.sin(a) * tipR, 0.10);
        const wL = project(x + Math.cos(a - 0.09) * wingR, z + Math.sin(a - 0.09) * wingR, 0.10);
        const wR = project(x + Math.cos(a + 0.09) * wingR, z + Math.sin(a + 0.09) * wingR, 0.10);
        ctx.moveTo(wL.x, wL.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(wR.x, wR.y);
      }
      ctx.strokeStyle = 'rgba(12,8,10,0.84)';
      ctx.lineWidth = 4.0;
      ctx.stroke();
      ctx.strokeStyle = '#fff4cc';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* v357: 돌진 수묵 이중 레일 + 전진 호선 파두 + 갈필 꺾쇠 화살 */
  drawChargeTele(ctx, project, bx, bz, ax, az, f, t) {
    const dx = ax - bx, dz = az - bz, L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
    const len = 24.0;
    const hw = 1.05;
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const easeU = 1 - Math.pow(1 - u, 2);

    const c0 = project(bx + nx * hw * 0.85, bz + nz * hw * 0.85, 0.05);
    const c1 = project(bx - nx * hw * 0.85, bz - nz * hw * 0.85, 0.05);
    const c2 = project(bx + ux * len - nx * hw * 1.1, bz + uz * len - nz * hw * 1.1, 0.05);
    const c3 = project(bx + ux * len + nx * hw * 1.1, bz + uz * len + nz * hw * 1.1, 0.05);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 은은한 진홍 수묵 레인 농담 */
    ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(228,48,38,0.20)' : ('rgba(156,24,28,' + (0.10 + 0.10 * u).toFixed(3) + ')');
    ctx.fill();

    /* 2) 좌우 개방형 수묵 이중 레일 (사각형 박스 느낌 제거) */
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y); ctx.lineTo(c3.x, c3.y);
    ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y);
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = urgent ? 6.2 : 4.8;
    ctx.stroke();
    ctx.strokeStyle = urgent ? '#ffeab8' : 'rgba(255,80,58,0.90)';
    ctx.lineWidth = urgent ? 2.6 : 2.0;
    ctx.stroke();

    /* 3) 전진 쇄도 파두 (끝에 도달하면 돌진 발사) */
    const fillL = len * easeU;
    const fw = hw * (0.85 + 0.25 * easeU);
    const f2 = project(bx + ux * fillL - nx * fw, bz + uz * fillL - nz * fw, 0.06);
    const f3 = project(bx + ux * fillL + nx * fw, bz + uz * fillL + nz * fw, 0.06);
    const fMid = project(bx + ux * (fillL + 0.72), bz + uz * (fillL + 0.72), 0.07);

    ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(f2.x, f2.y); ctx.quadraticCurveTo(fMid.x, fMid.y, f3.x, f3.y); ctx.closePath();
    ctx.fillStyle = urgent ? 'rgba(255,212,138,0.22)' : 'rgba(255,96,62,0.16)';
    ctx.fill();

    /* 선단 백금 호선 타이밍 날빛 */
    ctx.beginPath(); ctx.moveTo(f2.x, f2.y); ctx.quadraticCurveTo(fMid.x, fMid.y, f3.x, f3.y);
    ctx.strokeStyle = 'rgba(12,8,10,0.60)';
    ctx.lineWidth = urgent ? 6.2 : 4.6;
    ctx.stroke();
    ctx.strokeStyle = '#fff8d4';
    ctx.lineWidth = urgent ? 3.2 : 2.3;
    ctx.stroke();

    /* 4) 갈필 꺾쇠 방향 화살 3개 (이중 먹선 + 금빛 날) */
    for (let k = 0; k < 3; k++) {
      const s = ((t * 2.4 + k / 3) % 1) * len;
      const tip = project(bx + ux * (s + 0.78), bz + uz * (s + 0.78), 0.07);
      const lft = project(bx + ux * s + nx * 0.60, bz + uz * s + nz * 0.60, 0.07);
      const rgt = project(bx + ux * s - nx * 0.60, bz + uz * s - nz * 0.60, 0.07);
      ctx.beginPath(); ctx.moveTo(lft.x, lft.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(rgt.x, rgt.y);
      ctx.strokeStyle = 'rgba(12,8,10,0.62)';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = urgent ? '#fff8d4' : 'rgba(255,226,158,0.90)';
      ctx.lineWidth = 2.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* v356: 언월 횡참 / 보스 근접 공격 수묵 초승달 붓결 예고 (촌스러운 평면 피자 조각 제거) */
  drawSweepTele(ctx, project, bx, bz, aimA, arcSpan, range, f, t, isMelee) {
    const u = clamp(f, 0, 1);
    const urgent = isMelee ? (u >= 0.48) : (u >= 0.78);
    const half = (arcSpan || 2.1) * 0.5;
    const R = range || 6.0;
    const rIn = R * (isMelee ? 0.34 : 0.24);
    const segs = 28;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 바깥 도넛 호(초승달 영역)만 수묵 농담으로 은은히 채움 — 중심 삼각형 노이즈 제거 */
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.05);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let i = segs; i >= 0; i--) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * rIn, bz + Math.sin(a) * rIn, 0.05);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (isMelee) {
      ctx.fillStyle = urgent ? 'rgba(255,212,118,0.18)' : ('rgba(218,142,68,' + (0.08 + 0.08 * u).toFixed(3) + ')');
    } else {
      ctx.fillStyle = urgent ? 'rgba(232,52,40,0.26)' : ('rgba(164,26,28,' + (0.12 + 0.12 * u).toFixed(3) + ')');
    }
    ctx.fill();

    /* 2) 수묵 갈필 외곽 궤적 2겹(먹선 + 외곽 날빛) */
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const a = aimA - half + (i / segs) * (half * 2);
      const p = project(bx + Math.cos(a) * R, bz + Math.sin(a) * R, 0.06);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    /* v409: 두꺼운 6.5px 만화 검정 테두리 제거 -> 부드러운 발광 외곽 오라 + 날카로운 검기 선 */
    ctx.strokeStyle = isMelee
      ? (urgent ? 'rgba(255,224,132,0.34)' : 'rgba(255,172,72,0.22)')
      : (urgent ? 'rgba(255,108,76,0.38)' : 'rgba(220,52,44,0.22)');
    ctx.lineWidth = urgent ? 7.0 : 5.0;
    ctx.stroke();
    ctx.strokeStyle = isMelee
      ? (urgent ? 'rgba(255,248,220,0.92)' : 'rgba(255,204,112,0.78)')
      : (urgent ? 'rgba(255,232,188,0.92)' : 'rgba(255,96,68,0.82)');
    ctx.lineWidth = urgent ? 2.0 : 1.5;
    ctx.stroke();

    /* 3) 안쪽에서 바깥 호로 뻗어나가는 백열 타이밍 초승달 호선 */
    const rNow = rIn + (R - rIn) * (1 - Math.pow(1 - u, 2));
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const taper = Math.sin(frac * Math.PI);
      const a = aimA - half + frac * (half * 2);
      const rr = rNow - (1 - taper) * 0.22;
      const p = project(bx + Math.cos(a) * rr, bz + Math.sin(a) * rr, 0.07);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = isMelee
      ? (urgent ? '#ffffff' : 'rgba(255,232,160,0.92)')
      : (urgent ? '#fff8dc' : 'rgba(255,186,120,0.88)');
    ctx.lineWidth = urgent ? 3.4 : 2.4;
    ctx.stroke();

    /* 4) 양 측면 붓끝 가시(경계선 전체를 닫지 않고 외곽 끝단만 날카롭게 마감) */
    for (const sideA of [aimA - half, aimA + half]) {
      const pA = project(bx + Math.cos(sideA) * (R * 0.56), bz + Math.sin(sideA) * (R * 0.56), 0.06);
      const pB = project(bx + Math.cos(sideA) * R, bz + Math.sin(sideA) * R, 0.06);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = isMelee ? 'rgba(255,214,128,0.75)' : 'rgba(255,96,70,0.78)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* v358: 기모으기(kiai) 수묵 이중 먹선 소용돌이 + 백열 금빛 수렴 링 (예고 문법 100% 통일) */
  drawKiaiVortex(ctx, project, bx, bz, f, open, t, heroPos) {
    const u = clamp(f, 0, 1);
    const easeU = 1 - Math.pow(1 - u, 2);
    const center = project(bx, bz, 1.0);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 1) 12갈래 수묵 먹선 + 금빛 기운 소용돌이 */
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2 + t * 2.8;
      const rad0 = (3.6 - 1.9 * u) * (0.8 + 0.25 * (i % 3));
      const rad1 = Math.max(0.35, rad0 - 1.35);
      const p0 = project(bx + Math.cos(a0) * rad0, bz + Math.sin(a0) * rad0, 0.25 + (i % 3) * 0.35);
      const p1 = project(bx + Math.cos(a0 + 0.45) * rad1, bz + Math.sin(a0 + 0.45) * rad1, 0.9);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.quadraticCurveTo((p0.x + center.x) * 0.5, (p0.y + center.y) * 0.5 - 12, p1.x, p1.y);
      ctx.strokeStyle = 'rgba(12,8,10,0.62)';
      ctx.lineWidth = open ? 5.2 : 3.8;
      ctx.stroke();
      ctx.strokeStyle = open
        ? 'rgba(255,240,152,' + (0.72 + 0.28 * Math.sin(t * 24 + i)).toFixed(3) + ')'
        : (i % 2 ? 'rgba(242,198,92,0.78)' : 'rgba(196,142,58,0.62)');
      ctx.lineWidth = open ? 2.4 : 1.7;
      ctx.stroke();
    }

    /* 2) 안쪽 고정 금빛 패링 타겟 링 (이중 먹선 + 백열 코어) */
    groundPoly(ctx, project, bx, bz, 1.35, 38, 0);
    ctx.fillStyle = open ? 'rgba(255,224,126,0.16)' : 'rgba(218,162,56,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,8,10,0.74)';
    ctx.lineWidth = open ? 6.0 : 4.6;
    ctx.stroke();
    ctx.strokeStyle = open ? '#fff6c8' : 'rgba(242,198,84,0.86)';
    ctx.lineWidth = open ? 2.8 : 2.0;
    ctx.stroke();

    /* 3) 바깥에서 타겟 링으로 수렴하는 백열 타이밍 고리 */
    groundPoly(ctx, project, bx, bz, Math.max(1.35, 3.6 - 2.25 * easeU), 38, t * 0.8);
    ctx.strokeStyle = 'rgba(12,8,10,0.58)';
    ctx.lineWidth = open ? 5.2 : 3.8;
    ctx.stroke();
    ctx.strokeStyle = open ? '#ffffff' : 'rgba(255,222,138,0.92)';
    ctx.lineWidth = open ? 2.6 : 1.9;
    ctx.stroke();

    if (open) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 28);
      /* 3-b) 패링 스위트스팟 개방 4방 옥빛-금빛 락 노치 + 내향 섬광 호 */
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const ca = k * Math.PI * 0.5 + t * 0.8;
        const nOut = project(bx + Math.cos(ca) * 1.62, bz + Math.sin(ca) * 1.62, 0.12);
        const nIn = project(bx + Math.cos(ca) * 1.18, bz + Math.sin(ca) * 1.18, 0.12);
        const sL = project(bx + Math.cos(ca - 0.14) * 1.66, bz + Math.sin(ca - 0.14) * 1.66, 0.12);
        const sR = project(bx + Math.cos(ca + 0.14) * 1.66, bz + Math.sin(ca + 0.14) * 1.66, 0.12);
        ctx.moveTo(nOut.x, nOut.y);
        ctx.lineTo(nIn.x, nIn.y);
        ctx.moveTo(sL.x, sL.y);
        ctx.lineTo(nIn.x, nIn.y);
        ctx.lineTo(sR.x, sR.y);
      }
      ctx.strokeStyle = 'rgba(10,14,16,0.85)';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(126,252,218,' + (0.82 + 0.18 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    /* 4) 패링 창 개방 — 주인공 주위 이중 먹선 금빛 공명 링 + 즉시 지시 */
    if (open && heroPos) {
      const hp = project(heroPos.x, heroPos.z, 1.6);
      const pulse = 0.5 + 0.5 * Math.sin(t * 28);
      groundPoly(ctx, project, heroPos.x, heroPos.z, 1.65 + 0.25 * pulse, 34, t * 2);
      ctx.strokeStyle = 'rgba(12,8,10,0.74)';
      ctx.lineWidth = 7.0;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,238,144,' + (0.76 + 0.24 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      drawOutlinedLabel(ctx, '파훼 · 지금 탭!', hp.x, hp.y - 26, '#ffe580', '700 18px "InkSerif", serif', 5, 'rgba(14,10,8,0.92)', 'middle');
    }
    ctx.restore();
  }

  /* v0.53: 부적 탄막 예고 — 딱딱한 직선 레이저 제거!
     보스 주위에 부유하며 바깥을 조준하는 살부적 편대(boss-talisman.webp) + 짧은 갈필 먹연기 궤적 + 금빛 패링 예고 */
  drawVolleyTele(ctx, project, bx, bz, aimA, n, spread, f, t, goldMap) {
    const u = clamp(f, 0, 1);
    const urgent = u >= 0.78;
    const img = this.sprites.talisman;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const a = aimA + (n > 1 ? (i / (n - 1) - 0.5) : 0) * spread * 2;
      const isGold = !!(goldMap && goldMap[i]);
      const cosA = Math.cos(a), sinA = Math.sin(a);
      const nx = -sinA, nz = cosA;

      /* 1) 부적이 날아갈 방향을 암시하는 옅은 갈필 먹연기·주홍 꼬리 (딱딱한 직선 대신 부드러운 곡선 + 점차 소멸) */
      const startR = 1.35 + 0.35 * u;
      const endR = startR + 2.4 + 3.4 * u;
      const midR = (startR + endR) * 0.52;
      const sway = Math.sin(t * 9 + i * 1.4) * 0.24;
      const p0 = project(bx + cosA * startR, bz + sinA * startR, 0.72);
      const pm = project(bx + cosA * midR + nx * sway, bz + sinA * midR + nz * sway, 0.55);
      const p1 = project(bx + cosA * endR, bz + sinA * endR, 0.28);

      const g = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
      if (isGold) {
        g.addColorStop(0, urgent ? 'rgba(255,244,172,0.92)' : 'rgba(255,216,104,0.78)');
        g.addColorStop(0.65, 'rgba(232,172,54,0.30)');
        g.addColorStop(1, 'rgba(232,172,54,0)');
      } else {
        g.addColorStop(0, urgent ? 'rgba(255,176,120,0.85)' : 'rgba(220,56,38,0.68)');
        g.addColorStop(0.6, 'rgba(30,14,12,0.28)');
        g.addColorStop(1, 'rgba(18,10,10,0)');
      }
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(pm.x, pm.y, p1.x, p1.y);
      ctx.strokeStyle = g;
      ctx.lineWidth = (isGold ? 4.2 : 3.2) * (0.7 + 0.5 * u);
      ctx.lineCap = 'round';
      ctx.stroke();

      /* 2) 발사 직전 공중에 정렬되어 떠 있는 살부적 에셋 (보스 주위 반원 편대) */
      const hoverR = 1.45 + 0.55 * easeOut(u);
      const hoverY = 0.85 + 0.35 * u + Math.sin(t * 10 + i) * 0.08;
      const tp = project(bx + cosA * hoverR, bz + sinA * hoverR, hoverY);
      const tip = project(bx + cosA * (hoverR + 1.0), bz + sinA * (hoverR + 1.0), hoverY);
      const scrAng = Math.atan2(tip.y - tp.y, tip.x - tp.x);

      if (isGold) {
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 13 + 3 * Math.sin(t * 22 + i), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,232,126,' + (0.65 + 0.35 * u).toFixed(3) + ')';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      if (spriteReady(img)) {
        const sz = (isGold ? 28 : 22) * (0.75 + 0.35 * u);
        ctx.save();
        ctx.translate(tp.x, tp.y);
        ctx.rotate(scrAng + Math.PI * 0.5);
        ctx.globalAlpha = 0.6 + 0.4 * u;
        ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* =====================================================================
   * v0.53 시선 고정대(주인공 바로 아래 · 엄지 위, 화면 64~70%) 전용 반응 HUD
   * 1) drawKiaiFocalGauge : 기모으기 대형 타이밍 게이지 + 금빛 스위트스팟
   * 2) drawGestureFocalDock : 영창(3무늬) · 합 겨루기 · 봉인(★) 대형 제스처 도크
   * ===================================================================== */
  drawKiaiFocalGauge(ctx, r, hs, f, g0, open, lock, t) {
    const u = clamp(f || 0, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 28);
    const w = Math.min(256, r.width - 56);
    const h = 48;
    const x = (r.width - w) * 0.5;
    const y = clamp((hs ? hs.y : r.height * 0.5) + 64, r.height * 0.58, r.height * 0.72);

    ctx.save();
    ctx.fillStyle = open && !lock ? 'rgba(92,64,12,0.94)' : 'rgba(22,16,14,0.88)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10);
    else ctx.rect(x, y, w, h);
    ctx.fill();

    ctx.strokeStyle = open && !lock
      ? ('rgba(255,244,176,' + (0.75 + 0.25 * pulse).toFixed(3) + ')')
      : 'rgba(232,192,74,0.75)';
    ctx.lineWidth = open && !lock ? 2.6 : 1.6;
    ctx.stroke();

    /* 상단 안내 라벨 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = open && !lock ? '700 14px "InkSerif", serif' : '700 12.5px "InkSerif", serif';
    ctx.fillStyle = lock ? '#b2a89e' : (open ? '#fff2aa' : '#f4e6c8');
    const title = lock ? '기물 뒤로 피하라' : (open ? '지금 화면을 탭해 받아쳐라' : '기합 폭발 — 금빛 칸에서 화면 탭!');
    ctx.fillText(title, r.width * 0.5, y + 15);

    /* 하단 굵고 선명한 타이밍 바 */
    const bx = x + 12, by = y + 29, barW = w - 24, barH = 11;
    ctx.fillStyle = 'rgba(10,8,8,0.82)';
    ctx.fillRect(bx, by, barW, barH);

    /* 금빛 패링 스위트스팟 영역 */
    const sx = bx + barW * clamp(g0 || 0.7, 0, 0.95);
    const sw = barW * (1 - clamp(g0 || 0.7, 0, 0.95));
    ctx.fillStyle = lock ? 'rgba(120,112,104,0.45)' : (open ? '#ffe47a' : 'rgba(246,204,88,0.58)');
    ctx.fillRect(sx, by, sw, barH);
    ctx.strokeStyle = 'rgba(255,246,200,0.85)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sx, by, sw, barH);

    /* 차오르는 게이지 */
    ctx.fillStyle = lock ? '#8f8780' : (open ? '#ffffff' : '#e0583e');
    ctx.fillRect(bx, by + 2, barW * u, barH - 4);

    /* 흰색 타이밍 바늘 */
    const cx = bx + barW * u;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 2, by - 3, 4, barH + 6);
    ctx.restore();
  }

  drawGestureFocalDock(ctx, r, hs, want, t, brushMarkFn) {
    if (!want || !want.seq || !want.seq.length) return;
    const n = want.seq.length;
    const isSeal = want.kind === 'seal';
    const isClash = want.kind === 'clash';
    const accent = isSeal ? '#ffd86b' : (isClash ? '#f6d268' : '#5ce8c4');
    const gap = 64;
    const dockW = Math.max(206, n * gap + 56);
    const dockH = 88;
    const x = (r.width - dockW) * 0.5;
    const y = clamp((hs ? hs.y : r.height * 0.5) + 56, r.height * 0.56, r.height * 0.69);
    const pulse = 0.5 + 0.5 * Math.sin((t || 0) * 14);

    ctx.save();
    /* 반투명 옻칠 한지 도크 배경 (주인공 바로 아래, 엄지 그리기 영역 바로 위) */
    ctx.fillStyle = 'rgba(14,12,12,0.84)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, dockW, dockH, 12);
    else ctx.rect(x, y, dockW, dockH);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    /* 상단 짧은 행동 헤더 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 12.5px "InkSerif", serif';
    ctx.fillStyle = '#f6ebd4';
    ctx.fillText(want.title || '순서대로 그려 끊어라', r.width * 0.5, y + 14);

    /* 제스처 원형 메달 (큼직하고 현재 차례 강조 + 화살표) */
    const cy = y + 48;
    const x0 = r.width * 0.5 - (n - 1) * gap * 0.5;
    for (let i = 0; i < n; i++) {
      const sh = want.seq[i];
      const px = x0 + i * gap;
      const done = i < (want.i || 0);
      const cur = i === (want.i || 0);
      const rad = cur ? 23 + 1.5 * pulse : 18;

      /* 다음 순서 화살표 */
      if (i < n - 1) {
        ctx.font = '700 14px "InkSerif", "Gowun Batang", serif';
        ctx.fillStyle = done ? 'rgba(130,120,108,0.5)' : 'rgba(244,232,206,0.65)';
        ctx.fillText('›', px + gap * 0.5, cy);
      }

      ctx.beginPath();
      ctx.arc(px, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = done ? 'rgba(42,38,34,0.82)' : (cur ? 'rgba(24,38,34,0.95)' : 'rgba(16,14,16,0.78)');
      ctx.fill();
      ctx.lineWidth = cur ? 3.2 : 1.5;
      ctx.strokeStyle = done ? 'rgba(110,100,88,0.65)' : (cur ? accent : 'rgba(220,210,190,0.45)');
      ctx.stroke();

      /* 현재 그릴 무늬 외곽 맥동 고리 */
      if (cur) {
        ctx.beginPath();
        ctx.arc(px, cy, rad + 4 + 2 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isSeal || isClash
          ? ('rgba(255,224,118,' + (0.4 + 0.45 * pulse).toFixed(3) + ')')
          : ('rgba(92,232,196,' + (0.4 + 0.45 * pulse).toFixed(3) + ')');
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.fillStyle = done ? 'rgba(120,110,98,0.8)' : (cur ? '#fff8df' : accent);
      ctx.strokeStyle = ctx.fillStyle;
      if (done) {
        ctx.font = '700 16px "InkSerif", "Gowun Batang", serif';
        ctx.fillText('완료', px, cy + 1);
      } else if (sh === 'star') {
        ctx.beginPath();
        ctx.moveTo(px, cy - 13);
        ctx.lineTo(px + 8, cy + 11);
        ctx.lineTo(px - 13, cy - 4);
        ctx.lineTo(px + 13, cy - 4);
        ctx.lineTo(px - 8, cy + 11);
        ctx.closePath();
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (brushMarkFn) {
        brushMarkFn(ctx, sh, px, cy, cur ? 11.5 : 9);
      }
    }

    /* 하단 남은 시간 바 */
    const frac = clamp(want.frac != null ? want.frac : 1, 0, 1);
    const bx = x + 14, by = y + dockH - 11, barW = dockW - 28;
    ctx.fillStyle = 'rgba(10,8,8,0.75)';
    ctx.fillRect(bx, by, barW, 5);
    ctx.fillStyle = frac < 0.28 ? '#f05a42' : accent;
    ctx.fillRect(bx, by, barW * frac, 5);
    ctx.restore();
  }

  /* 영창(chant): 3D 바닥 만다라(boss-mandala.webp)만 사용해 보스 주위 인위적 2D 원형 테두리 제거 */
  drawChantMandala() {}

  /* 다중 장판: 3D 바닥 만다라(주인공 아래) + 2D 외곽 위험선·수렴 백금 타이밍 링 */
  drawHazards(ctx, project, hazards, t) {
    if (!hazards || !hazards.length) return;
    ctx.save();
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (!h || h.done || h.dead) continue;
      const u = clamp(h.t / Math.max(0.01, h.delay), 0, 1);
      const urgent = u >= 0.78;
      groundPoly(ctx, project, h.x, h.z, h.r, 32, 0);
      ctx.strokeStyle = 'rgba(16,10,10,0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = urgent ? 'rgba(255,240,186,0.96)' : ('rgba(244,82,54,' + (0.6 + 0.38 * u).toFixed(3) + ')');
      ctx.lineWidth = urgent ? 1.6 : 1.2;
      ctx.stroke();

      groundPoly(ctx, project, h.x, h.z, Math.max(0.2, h.r * u), 28, t * 0.9 + i);
      ctx.fillStyle = urgent ? 'rgba(232,54,36,0.12)' : ('rgba(204,40,28,' + (0.04 + 0.06 * u).toFixed(3) + ')');
      ctx.fill();
      ctx.strokeStyle = urgent ? '#fff8d4' : 'rgba(255,208,126,0.85)';
      ctx.lineWidth = urgent ? 2.4 : 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* v277: 3D 종족별 투사체 전환 완료 — 2D는 금빛 패링 가능 부적의 '탭!' 안내만 표시 */
  drawShots(ctx, project, shots, t, heroPos) {
    if (!shots || !shots.length || !heroPos) return;
    const near = [];
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (!sh || !sh.gold || sh.reflect) continue;
      const d = Math.hypot(sh.x - heroPos.x, sh.z - heroPos.z);
      if (d < 5.8) near.push({ sh: sh, d: d });
    }
    if (!near.length) return;
    near.sort(function (a, b) { return a.d - b.d; });
    const lim = Math.min(2, near.length);
    ctx.save();
    for (let i = 0; i < lim; i++) {
      const head = project(near[i].sh.x, near[i].sh.z, 0.92);
      drawOutlinedLabel(ctx, '탭!', head.x, head.y - 24, '#ffe580', '700 12px "InkSerif", serif', 3, 'rgba(16,12,8,0.9)', 'middle');
    }
    ctx.restore();
  }

  /* 매 프레임 잔상 리본 + 충격파 + 커스텀 크레이터 + 검기 + 플로팅 데미지 + 낙관 갱신·렌더 */
  draw(ctx, project, dt) {
    /* 1) 돌진 리본 궤적 */
    if (this.chargeTrail.length) {
      const keepT = [];
      for (let i = 0; i < this.chargeTrail.length; i++) {
        const pt = this.chargeTrail[i];
        pt.t += dt;
        if (pt.t < pt.dur) keepT.push(pt);
      }
      this.chargeTrail = keepT;
      if (keepT.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < keepT.length; i++) {
          const a = keepT[i - 1], b = keepT[i];
          const k = 1 - b.t / b.dur;
          const p0 = project(a.x, a.z, 0.75), p1 = project(b.x, b.z, 0.75);
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = 'rgba(18,10,10,' + (0.65 * k).toFixed(3) + ')';
          ctx.lineWidth = 14 * k + 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(236,68,46,' + (0.82 * k).toFixed(3) + ')';
          ctx.lineWidth = 6 * k + 1;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* 2) 폭발·충격파·커스텀 크레이터·횡참 검기·낙관 이벤트 */
    let writeE = 0;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      e.t += dt;
      const k = clamp(e.t / e.dur, 0, 1);
      ctx.save();
      if (e.kind === 'slam') {
        const u = easeOut(Math.min(1, k * 1.4)), fade = 1 - k;
        /* 지면 균열 크레이터는 3D 바닥(spawnImpact3D)에 깔리고, 2D는 얇은 외곽 충격파만 표시 */
        groundPoly(ctx, project, e.x, e.z, Math.max(0.3, e.r * (0.35 + 1.05 * u)), 40, e.seed);
        ctx.strokeStyle = 'rgba(16,10,10,' + (0.62 * fade).toFixed(3) + ')';
        ctx.lineWidth = 6 * fade + 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,176,92,' + (0.85 * fade).toFixed(3) + ')';
        ctx.lineWidth = 2.6 * fade + 0.8;
        ctx.stroke();
      } else if (e.kind === 'sweep') {
        const u = easeOut(k), fade = 1 - k;
        const distNow = e.r * (0.25 + 0.75 * u);
        const p = project(e.x + Math.cos(e.ang) * distNow, e.z + Math.sin(e.ang) * distNow, 0.85);
        const p0 = project(e.x, e.z, 0.85);
        const scrAng = Math.atan2(p.y - p0.y, p.x - p0.x);
        if (spriteReady(this.sprites.wave)) {
          const sz = (110 + 95 * u);
          ctx.translate(p.x, p.y);
          ctx.rotate(scrAng);
          ctx.globalAlpha = fade;
          ctx.drawImage(this.sprites.wave, -sz * 0.5, -sz * 0.5, sz, sz);
        } else {
          groundPoly(ctx, project, e.x, e.z, distNow, 28, e.ang);
          ctx.strokeStyle = 'rgba(246,84,56,' + (0.85 * fade).toFixed(3) + ')';
          ctx.lineWidth = 9 * fade;
          ctx.stroke();
        }
      } else if (e.kind === 'wave') {
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const rk = clamp((e.t - rIdx * 0.08) / e.dur, 0, 1);
          if (rk <= 0) continue;
          const ru = easeOut(rk), rf = 1 - rk;
          groundPoly(ctx, project, e.x, e.z, Math.max(0.4, e.r * ru), 44, rIdx * 0.4);
          ctx.strokeStyle = 'rgba(' + e.color.join(',') + ',' + (0.9 * rf).toFixed(3) + ')';
          ctx.lineWidth = (7 - rIdx * 2) * rf + 1.2;
          ctx.stroke();
        }
      } else if (e.kind === 'smoke') {
        const u = easeOut(k), fade = 1 - k;
        for (let s = 0; s < 7; s++) {
          const a = e.seed + (s / 7) * Math.PI * 2;
          const p = project(e.x + Math.cos(a) * e.r * u * 0.8, e.z + Math.sin(a) * e.r * u * 0.8, 0.3 + u * 1.4);
          const rr = (14 + (s % 3) * 6) * (0.6 + 0.8 * u);
          ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
          ctx.fillStyle = e.jade
            ? 'rgba(72,216,176,' + (0.28 * fade).toFixed(3) + ')'
            : 'rgba(18,14,14,' + (0.55 * fade).toFixed(3) + ')';
          ctx.fill();
        }
      } else if (e.kind === 'kanji') {
        const u = easeOut(k);
        const alpha = k < 0.16 ? (k / 0.16) : (1 - Math.max(0, (k - 0.55) / 0.45));
        const p = project(e.x, e.z, e.y + 0.8 * u);
        const sz = Math.round(44 + 16 * (1 - u));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '700 ' + sz + 'px "InkBrush", serif';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(' + e.rim.join(',') + ',' + (0.9 * alpha).toFixed(3) + ')';
        ctx.strokeText(e.text, p.x, p.y);
        ctx.fillStyle = 'rgba(' + e.color.join(',') + ',' + (0.95 * alpha).toFixed(3) + ')';
        ctx.fillText(e.text, p.x, p.y);
      }
      ctx.restore();
      if (k < 1) this.events[writeE++] = e;
    }
    this.events.length = writeE;

    /* 3) 보스 플로팅 데미지 숫자 */
    if (this.dmgNums.length) {
      let writeD = 0;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.dmgNums.length; i++) {
        const d = this.dmgNums[i];
        d.t += dt;
        const k = clamp(d.t / d.dur, 0, 1);
        const u = easeOut(k);
        const alpha = k < 0.15 ? k / 0.15 : (1 - Math.max(0, (k - 0.5) / 0.5));
        const p = project(d.x, d.z, d.y + 1.35 * u);
        const sz = d.weak ? Math.round(22 + 6 * (1 - u)) : (d.tone ? Math.round(19 + 4 * (1 - u)) : (d.resist ? 13 : 16));
        ctx.font = '700 ' + sz + 'px "InkSerif", serif';
        ctx.lineWidth = d.resist ? 2.5 : 4;
        ctx.strokeStyle = 'rgba(14,10,8,' + ((d.resist ? 0.7 : 0.92) * alpha).toFixed(3) + ')';
        ctx.strokeText(d.text, p.x, p.y);
        ctx.fillStyle = d.tone === 'dual'
          ? ('rgba(220,160,255,' + alpha.toFixed(3) + ')')
          : (d.tone === 'backstab'
            ? ('rgba(255,226,122,' + alpha.toFixed(3) + ')')
            : (d.weak
              ? ('rgba(255,226,112,' + alpha.toFixed(3) + ')')
              : (d.resist ? ('rgba(168,176,192,' + (0.85 * alpha).toFixed(3) + ')') : ('rgba(248,236,214,' + alpha.toFixed(3) + ')'))));
        ctx.fillText(d.text, p.x, p.y);
        if (k < 1) this.dmgNums[writeD++] = d;
      }
      ctx.restore();
      this.dmgNums.length = writeD;
    }
  }
}
