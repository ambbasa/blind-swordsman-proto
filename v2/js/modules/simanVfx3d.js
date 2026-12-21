/**
 * v2/js/modules/simanVfx3d.js
 * 심안(SIMAN) v572 — PBR 월드 대응 볼류메트릭 3D 전투 VFX 통합 엔진
 * 적용 스킬:
 *  - lightning-energy-skill-vfx: 카메라 대응 볼류메트릭 리본 스트립 계층 분기 번개
 *    (트렁크→1차 분기→잔가지→지면 크롤링, 백열 코어 + 고채도 ACES 안전 외곽 플라즈마 글로우 + 접지 섬광 헤일로),
 *    속도 스트레치 발광 불꽃 엠버 쿼드(중력+바닥 바운스), 마른 붓 먹물 잔상 빌로우(NormalBlending),
 *    2톤 수묵 임팩트 프레임(초당 3회 안전 캡)
 *  - game-dev-combat-skill-polish: 고대비 3D 먹·플라즈마 회전 검기 소용돌이(설산/암석 전 바이옴 시인성)
 *  - game-perf: 전 버퍼 사전 풀링(매 프레임 new Geometry/Material 할당 0)
 */
import * as THREE from 'three';

/* ---------- 1) 3D 수묵·플라즈마 회전 검기 소용돌이 셰이더 ---------- */
const SWIRL_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SWIRL_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInkCol;
uniform vec3 uAccentCol;
varying vec2 vUv;

float h21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x);
  float spin = ang + uProgress * 7.8 + r * 4.2 + uSeed;
  /* 마른 붓 결(방사형 갈필 스트로크) */
  float bristle = vnoise(vec2(spin * 2.6, r * 15.0 + uSeed));
  float fine = vnoise(vec2(spin * 6.8, r * 28.0 - uProgress * 4.6));
  float ring = smoothstep(0.16 + uProgress * 0.24, 0.54 + uProgress * 0.14, r)
             * (1.0 - smoothstep(0.66, 0.98, r));
  float arcMask = smoothstep(-0.32, 0.68, sin(spin * 2.0 + bristle * 1.45));
  float stroke = ring * (0.42 + 0.58 * arcMask) * smoothstep(0.22, 0.78, bristle * 0.68 + fine * 0.36);
  float lifeFade = smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.48, 1.0, uProgress));
  float alpha = clamp(stroke * lifeFade * 1.24, 0.0, 0.86);
  if (alpha < 0.015) discard;
  /* 외곽은 깊은 먹물 갈필(밝은 설산에서도 선명), 안쪽은 고채도 검기 + 날카로운 백열 코어 아크 */
  float coreBand = smoothstep(0.50, 0.84, fine) * (1.0 - smoothstep(0.30, 0.80, r));
  float razorHot = exp(-pow((r - (0.48 + uProgress * 0.22)) / 0.065, 2.0)) * arcMask * (1.0 - uProgress * 0.75);
  vec3 col = mix(uInkCol, uAccentCol * 1.55, clamp(coreBand * 1.25 + (1.0 - uProgress) * 0.32, 0.0, 1.0));
  col += (uAccentCol * 0.95 + vec3(1.15, 1.12, 1.05)) * razorHot * 1.15;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 1.5) 카메라 대응 볼류메트릭 번개 리본 스트립 셰이더 (lightning-energy-skill-vfx) ---------- */
const BOLT_RIBBON_VERT = /* glsl */`
attribute vec3 aOther;
attribute float aSide;
attribute float aHalfW;
attribute vec3 aCoreCol;
attribute vec3 aGlowCol;
attribute float aBright;
varying float vSide;
varying vec3 vCoreCol;
varying vec3 vGlowCol;
varying float vBright;

void main() {
  vSide = aSide;
  vCoreCol = aCoreCol;
  vGlowCol = aGlowCol;
  vBright = aBright;
  if (aBright <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv0 = modelViewMatrix * vec4(position, 1.0);
  vec4 mv1 = modelViewMatrix * vec4(aOther, 1.0);
  vec2 seg = mv1.xy - mv0.xy;
  float sLen = length(seg);
  vec2 perp = sLen > 0.0001 ? vec2(-seg.y, seg.x) / sLen : vec2(0.0, 1.0);
  mv0.xy += perp * aSide * aHalfW;
  gl_Position = projectionMatrix * mv0;
}
`;

const BOLT_RIBBON_FRAG = /* glsl */`
varying float vSide;
varying vec3 vCoreCol;
varying vec3 vGlowCol;
varying float vBright;

void main() {
  float d = abs(vSide);
  if (d >= 0.99) discard;
  /* 가는 백열 코어 + 고채도 플라즈마 외곽 + 가장자리 0 페더링 (ACES 안전) */
  float core = exp(-pow(d / 0.16, 2.0));
  float sheath = exp(-pow(d / 0.44, 2.0));
  float halo = pow(max(0.0, 1.0 - d), 2.5) * 0.62;
  vec3 col = (vCoreCol * core * 1.95 + vGlowCol * (sheath * 1.25 + halo)) * vBright;
  float alpha = clamp((core + sheath * 0.72 + halo * 0.55) * vBright, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 1.6) 속도 스트레치 발광 불꽃 엠버 쿼드 셰이더 ---------- */
const EMBER_VERT = /* glsl */`
attribute vec3 aOther;
attribute float aSide;
attribute float aHalfW;
attribute float aEnd;
attribute vec3 aColor;
attribute float aBright;
varying float vSide;
varying float vEnd;
varying vec3 vColor;
varying float vBright;

void main() {
  vSide = aSide;
  vEnd = aEnd;
  vColor = aColor;
  vBright = aBright;
  if (aBright <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv0 = modelViewMatrix * vec4(position, 1.0);
  vec4 mv1 = modelViewMatrix * vec4(aOther, 1.0);
  vec2 seg = mv1.xy - mv0.xy;
  float sLen = length(seg);
  vec2 perp = sLen > 0.0001 ? vec2(-seg.y, seg.x) / sLen : vec2(0.0, 1.0);
  /* 머리는 굵고 꼬리는 날카롭게 테이퍼링 */
  float taper = mix(1.0, 0.28, aEnd);
  mv0.xy += perp * aSide * aHalfW * taper;
  gl_Position = projectionMatrix * mv0;
}
`;

const EMBER_FRAG = /* glsl */`
varying float vSide;
varying float vEnd;
varying vec3 vColor;
varying float vBright;

void main() {
  float d = abs(vSide);
  if (d >= 0.99) discard;
  float core = exp(-pow(d / 0.28, 2.0));
  float glow = pow(max(0.0, 1.0 - d), 2.0) * 0.65;
  float lenFade = (1.0 - smoothstep(0.15, 1.0, vEnd)) * (0.35 + 0.65 * (1.0 - vEnd));
  vec3 hotHead = mix(vColor, vec3(1.5, 1.42, 1.2), (1.0 - vEnd) * core * 0.72);
  vec3 col = hotHead * (core * 1.45 + glow) * lenFade * vBright;
  float alpha = clamp((core + glow) * lenFade * vBright, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 1.7) 낙뢰·충격 접지 섬광 헤일로 셰이더 ---------- */
const STRIKE_HALO_FRAG = /* glsl */`
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCore;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x);
  float rays = 0.72 + 0.28 * sin(ang * 8.0 + uProgress * 6.0) * sin(ang * 5.0 - uProgress * 4.0);
  float core = exp(-pow(r / 0.22, 2.0));
  float ring = exp(-pow((r - (0.28 + uProgress * 0.54)) / 0.11, 2.0)) * rays;
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.65;
  float fade = (1.0 - smoothstep(0.08, 1.0, uProgress));
  vec3 col = (uCore * core * 1.9 + uColor * (ring * 1.45 + halo)) * fade;
  float alpha = clamp((core + ring * 0.85 + halo * 0.6) * fade, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 2) 마른 붓 먹물 잔상 빌로우 셰이더 (NormalBlending으로 설산·암석 위 먹연기 표현) ---------- */
const BILLOW_VERT = /* glsl */`
attribute vec3 aPos;
attribute float aScale;
attribute float aAlpha;
attribute float aRot;
varying vec2 vUv;
varying float vAlpha;
varying float vRot;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vRot = aRot;
  if (aAlpha <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float c = cos(aRot), s = sin(aRot);
  vec2 q = (uv - 0.5);
  vec2 rq = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aScale;
  mv.xy += rq;
  gl_Position = projectionMatrix * mv;
}
`;

const BILLOW_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAlpha;
varying float vRot;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float n1 = vn(vUv * 5.5 + vRot);
  float n2 = vn(vUv * 13.0 - vRot * 1.4);
  float fray = 1.0 - smoothstep(0.30, 0.96, r + (n1 - 0.5) * 0.44 + (n2 - 0.5) * 0.24);
  float a = fray * vAlpha;
  if (a < 0.015) discard;
  /* 단색 검정 대신 먹물 농담 결 (lightning-energy-skill-vfx: never flat black) */
  vec3 col = mix(vec3(0.018, 0.032, 0.044), vec3(0.068, 0.105, 0.128), n1 * 0.7 + n2 * 0.3);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 3) 번개 세그먼트 계층 생성기 (lightning-energy-skill-vfx midpoint displacement) ---------- */
function subdivideBolt(ax, ay, az, bx, by, bz, levels, jag, outPairs, maxPairs) {
  let pts = [[ax, ay, az], [bx, by, bz]];
  let amp = jag;
  for (let lv = 0; lv < levels; lv++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      /* 32~68% 비대칭 분할로 인공적인 균일 톱니 방지 */
      const u = 0.32 + Math.random() * 0.36;
      const mx = p0[0] + (p1[0] - p0[0]) * u;
      const my = p0[1] + (p1[1] - p0[1]) * u;
      const mz = p0[2] + (p1[2] - p0[2]) * u;
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const off = segLen * amp * (lv === 0 ? 0.65 : 1.0);
      next.push([
        mx + (Math.random() - 0.5) * 2.0 * off,
        Math.max(0.06, my + (Math.random() - 0.45) * 1.4 * off),
        mz + (Math.random() - 0.5) * 2.0 * off,
      ]);
      next.push(p1);
    }
    pts = next;
    amp *= 0.58;
  }
  for (let i = 0; i < pts.length - 1 && outPairs.length < maxPairs; i++) {
    outPairs.push(pts[i], pts[i + 1]);
  }
  return pts;
}

function generateLightningTree(from, to, opts) {
  const maxPairs = 120;
  const trunkPairs = [];
  const forkPairs = [];
  const twigPairs = [];
  const dx = to.x - from.x, dy = (to.y || 0.9) - (from.y || 0.9), dz = to.z - from.z;
  const len = Math.max(0.4, Math.hypot(dx, dy, dz));
  const levels = len > 3.0 ? 4 : 3;
  const jag = opts.jag || 0.28;
  const trunkPts = subdivideBolt(
    from.x, from.y != null ? from.y : 1.0, from.z,
    to.x, to.y != null ? to.y : 0.15, to.z,
    levels, jag, trunkPairs, maxPairs
  );

  /* 1차 분기 + 2차 잔가지 */
  const forkCount = Math.min(5, Math.max(2, Math.floor(1.5 + len * 0.65)));
  for (let f = 0; f < forkCount; f++) {
    const idx = Math.floor((0.15 + Math.random() * 0.70) * (trunkPts.length - 1));
    const o = trunkPts[idx];
    const dirA = Math.atan2(dz, dx) + (Math.random() < 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.65);
    const fLen = len * (0.18 + Math.random() * 0.34);
    const tx = o[0] + Math.cos(dirA) * fLen;
    const ty = Math.max(0.06, o[1] + (Math.random() - 0.6) * fLen * 0.45);
    const tz = o[2] + Math.sin(dirA) * fLen;
    const fPts = subdivideBolt(o[0], o[1], o[2], tx, ty, tz, 2, jag * 1.25, forkPairs, maxPairs);
    if (fPts.length >= 3 && Math.random() < 0.7) {
      const o2 = fPts[Math.floor(fPts.length * 0.5)];
      const a2 = dirA + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55);
      const l2 = fLen * (0.28 + Math.random() * 0.32);
      subdivideBolt(o2[0], o2[1], o2[2], o2[0] + Math.cos(a2) * l2, Math.max(0.05, o2[1] - 0.15), o2[2] + Math.sin(a2) * l2, 1, jag * 1.4, twigPairs, maxPairs);
    }
  }
  /* 지면 낙뢰 시 바닥 균열을 따라 기어가는 방사형 크롤링 번개(3~4갈래) */
  if ((to.y == null ? 0.15 : to.y) <= 0.85) {
    const crawlN = Math.min(4, Math.max(2, Math.floor(2 + len * 0.35)));
    for (let c = 0; c < crawlN; c++) {
      const ca = (c / crawlN) * Math.PI * 2 + Math.random() * 1.1;
      const cl = 0.85 + Math.random() * 1.45;
      const gx = to.x + Math.cos(ca) * cl;
      const gz = to.z + Math.sin(ca) * cl;
      const cPts = subdivideBolt(to.x, 0.08, to.z, gx, 0.06, gz, 2, 0.22, twigPairs, maxPairs);
      if (cPts.length >= 3 && Math.random() < 0.65) {
        const mid = cPts[Math.floor(cPts.length * 0.55)];
        const ca2 = ca + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.45);
        subdivideBolt(mid[0], 0.07, mid[2], mid[0] + Math.cos(ca2) * (cl * 0.48), 0.05, mid[2] + Math.sin(ca2) * (cl * 0.48), 1, 0.16, twigPairs, maxPairs);
      }
    }
  }
  return { trunkPairs, forkPairs, twigPairs };
}

function buildQuadIndices(maxSegs) {
  const idx = new Uint16Array(maxSegs * 6);
  for (let i = 0; i < maxSegs; i++) {
    const v = i * 4, o = i * 6;
    idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
    idx[o + 3] = v + 1; idx[o + 4] = v + 3; idx[o + 5] = v + 2;
  }
  return idx;
}

export class SimanVfx3D {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.quality = opts.quality || 'high';
    this.group = new THREE.Group();
    this.group.name = 'siman-vfx-3d';
    if (scene) scene.add(this.group);

    this._elapsed = 0;
    this._tickAccum = 0;

    /* --- 풀 1: 카메라 대응 볼류메트릭 번개 리본 스트립 (단일 Mesh, Zero-GC) --- */
    const MAX_BOLT_SEGS = this.quality === 'high' ? 480 : 240;
    this._maxBoltSegs = MAX_BOLT_SEGS;
    const bVerts = MAX_BOLT_SEGS * 4;
    this._bSegPos = new Float32Array(bVerts * 3);
    this._bSegOther = new Float32Array(bVerts * 3);
    this._bSegSide = new Float32Array(bVerts);
    this._bSegHalfW = new Float32Array(bVerts);
    this._bSegCore = new Float32Array(bVerts * 3);
    this._bSegGlow = new Float32Array(bVerts * 3);
    this._bSegBright = new Float32Array(bVerts);
    for (let i = 0; i < MAX_BOLT_SEGS; i++) {
      const v = i * 4;
      this._bSegSide[v] = -1; this._bSegSide[v + 1] = 1;
      this._bSegSide[v + 2] = -1; this._bSegSide[v + 3] = 1;
    }
    this._coreGeo = new THREE.BufferGeometry();
    this._coreGeo.setIndex(new THREE.BufferAttribute(buildQuadIndices(MAX_BOLT_SEGS), 1));
    const addBoltAttr = (n, arr, k) => {
      const a = new THREE.BufferAttribute(arr, k);
      a.setUsage(THREE.DynamicDrawUsage);
      this._coreGeo.setAttribute(n, a);
    };
    addBoltAttr('position', this._bSegPos, 3);
    addBoltAttr('aOther', this._bSegOther, 3);
    addBoltAttr('aSide', this._bSegSide, 1);
    addBoltAttr('aHalfW', this._bSegHalfW, 1);
    addBoltAttr('aCoreCol', this._bSegCore, 3);
    addBoltAttr('aGlowCol', this._bSegGlow, 3);
    addBoltAttr('aBright', this._bSegBright, 1);
    this._coreGeo.setDrawRange(0, 0);
    this._coreMat = new THREE.ShaderMaterial({
      vertexShader: BOLT_RIBBON_VERT,
      fragmentShader: BOLT_RIBBON_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this._coreLines = new THREE.Mesh(this._coreGeo, this._coreMat);
    this._coreLines.frustumCulled = false;
    this._coreLines.renderOrder = 9;
    this.group.add(this._coreLines);
    this._bolts = [];

    /* --- 풀 1.5: 낙뢰 접지 섬광 헤일로 풀 (최대 6개 재사용) --- */
    this._haloGeo = new THREE.PlaneGeometry(1, 1);
    this._haloGeo.rotateX(-Math.PI / 2);
    this._halos = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SWIRL_VERT,
        fragmentShader: STRIKE_HALO_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uProgress: { value: 1 },
          uColor: { value: new THREE.Color(0x529eff) },
          uCore: { value: new THREE.Color(0xf4faff) },
        },
      });
      const mesh = new THREE.Mesh(this._haloGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this._halos.push({ active: false, mesh, mat, age: 0, dur: 0.32, r0: 1.4, r1: 3.6 });
    }

    /* --- 풀 2: 속도 스트레치 발광 불꽃 엠버 쿼드 (단일 Mesh, 140개 풀링) --- */
    const MAX_SPARKS = this.quality === 'high' ? 140 : 72;
    this._maxSparks = MAX_SPARKS;
    this._sparks = [];
    for (let i = 0; i < MAX_SPARKS; i++) {
      this._sparks.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.4, r: 1, g: 0.8, b: 0.3, w: 0.06 });
    }
    const sVerts = MAX_SPARKS * 4;
    this._sparkPos = new Float32Array(sVerts * 3);
    this._sparkOther = new Float32Array(sVerts * 3);
    this._sparkSide = new Float32Array(sVerts);
    this._sparkHalfW = new Float32Array(sVerts);
    this._sparkEnd = new Float32Array(sVerts);
    this._sparkCol = new Float32Array(sVerts * 3);
    this._sparkBright = new Float32Array(sVerts);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const v = i * 4;
      this._sparkSide[v] = -1; this._sparkSide[v + 1] = 1;
      this._sparkSide[v + 2] = -1; this._sparkSide[v + 3] = 1;
      this._sparkEnd[v] = 0; this._sparkEnd[v + 1] = 0;
      this._sparkEnd[v + 2] = 1; this._sparkEnd[v + 3] = 1;
    }
    this._sparkGeo = new THREE.BufferGeometry();
    this._sparkGeo.setIndex(new THREE.BufferAttribute(buildQuadIndices(MAX_SPARKS), 1));
    const addSparkAttr = (n, arr, k) => {
      const a = new THREE.BufferAttribute(arr, k);
      a.setUsage(THREE.DynamicDrawUsage);
      this._sparkGeo.setAttribute(n, a);
    };
    addSparkAttr('position', this._sparkPos, 3);
    addSparkAttr('aOther', this._sparkOther, 3);
    addSparkAttr('aSide', this._sparkSide, 1);
    addSparkAttr('aHalfW', this._sparkHalfW, 1);
    addSparkAttr('aEnd', this._sparkEnd, 1);
    addSparkAttr('aColor', this._sparkCol, 3);
    addSparkAttr('aBright', this._sparkBright, 1);
    this._sparkGeo.setDrawRange(0, 0);
    this._sparkMat = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this._sparkLines = new THREE.Mesh(this._sparkGeo, this._sparkMat);
    this._sparkLines.frustumCulled = false;
    this._sparkLines.renderOrder = 9;
    this.group.add(this._sparkLines);

    /* --- 풀 3: 마른 붓 먹물 잔상 빌로우 (InstancedBufferGeometry 1드로우콜, NormalBlending) --- */
    const MAX_BILLOWS = this.quality === 'high' ? 48 : 24;
    this._maxBillows = MAX_BILLOWS;
    this._billows = [];
    for (let i = 0; i < MAX_BILLOWS; i++) {
      this._billows.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.45, s0: 0.6, s1: 1.5, rot: 0, vrot: 0 });
    }
    const baseQ = new THREE.PlaneGeometry(1, 1);
    this._billowGeo = new THREE.InstancedBufferGeometry();
    this._billowGeo.index = baseQ.index;
    this._billowGeo.setAttribute('position', baseQ.getAttribute('position'));
    this._billowGeo.setAttribute('uv', baseQ.getAttribute('uv'));
    this._bPos = new Float32Array(MAX_BILLOWS * 3);
    this._bScale = new Float32Array(MAX_BILLOWS);
    this._bAlpha = new Float32Array(MAX_BILLOWS);
    this._bRot = new Float32Array(MAX_BILLOWS);
    this._billowGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(this._bPos, 3));
    this._billowGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(this._bScale, 1));
    this._billowGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this._bAlpha, 1));
    this._billowGeo.setAttribute('aRot', new THREE.InstancedBufferAttribute(this._bRot, 1));
    this._billowGeo.instanceCount = MAX_BILLOWS;
    this._billowBase = baseQ;
    this._billowMat = new THREE.ShaderMaterial({
      vertexShader: BILLOW_VERT, fragmentShader: BILLOW_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this._billowMesh = new THREE.Mesh(this._billowGeo, this._billowMat);
    this._billowMesh.frustumCulled = false;
    this._billowMesh.renderOrder = 5;
    this.group.add(this._billowMesh);

    /* --- 풀 4: 3D 수묵·플라즈마 회전 검기 소용돌이 (최대 6개 재사용) --- */
    this._swirlGeo = new THREE.PlaneGeometry(1, 1);
    this._swirlGeo.rotateX(-Math.PI / 2);
    this._swirls = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SWIRL_VERT, fragmentShader: SWIRL_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
        uniforms: {
          uProgress: { value: 1 },
          uSeed: { value: i * 1.7 },
          uInkCol: { value: new THREE.Color(0x090b0f) },
          uAccentCol: { value: new THREE.Color(0xe64830) },
        },
      });
      const mesh = new THREE.Mesh(this._swirlGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this._swirls.push({ active: false, mesh, mat, age: 0, dur: 0.42, r0: 2.0, r1: 4.2 });
    }

    /* --- 2톤 수묵 임팩트 프레임 상태 (초당 최대 3회 안전 캡) --- */
    this._impact = { t: 0, dur: 0, seed: 1, mode: 'center', safe: false };
    this._flashTimes = [];
  }

  /** 낙뢰 접지 섬광 헤일로 스폰 */
  _spawnStrikeHalo(x, z, color, core, radius = 3.2, dur = 0.30) {
    let slot = null;
    for (let i = 0; i < this._halos.length; i++) {
      if (!this._halos[i].active) { slot = this._halos[i]; break; }
    }
    if (!slot) slot = this._halos[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = dur;
    slot.r0 = radius * 0.45;
    slot.r1 = radius;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.09, z);
    slot.mesh.scale.set(slot.r0 * 2, 1, slot.r0 * 2);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uColor.value.copy(color);
    slot.mat.uniforms.uCore.value.copy(core);
  }

  /** 계층 분기 볼류메트릭 번개 생성 (30Hz 리롤·홀드·애프터글로우 + 접지 섬광) */
  spawnLightning(from, to, opts = {}) {
    if (!from || !to) return;
    const color = new THREE.Color(opts.color != null ? opts.color : 0x589cff);
    const core = new THREE.Color(opts.core != null ? opts.core : 0xf4faff);
    const tree = generateLightningTree(from, to, opts);
    this._bolts.push({
      from: { x: from.x, y: from.y != null ? from.y : 1.0, z: from.z },
      to: { x: to.x, y: to.y != null ? to.y : 0.18, z: to.z },
      opts,
      tree,
      color,
      core,
      widthMul: opts.widthMul || 1.0,
      age: 0,
      hold: opts.hold != null ? opts.hold : 0.14,
      fade: opts.fade != null ? opts.fade : 0.20,
      rerollEvery: opts.rerollEvery != null ? opts.rerollEvery : 0.066,
      nextReroll: 0.066,
    });
    if (this._bolts.length > 14) this._bolts.shift();
    if ((to.y == null ? 0.18 : to.y) <= 0.95) {
      this._spawnStrikeHalo(to.x, to.z, color, core, opts.haloR || 3.1, (opts.hold || 0.14) + (opts.fade || 0.20));
    }
    this.spawnSparks(to.x, to.z, opts.sparks != null ? opts.sparks : 12, {
      y: to.y != null ? to.y : 0.25,
      color: opts.sparkColor || 0xffaa44,
      speed: 6.4,
    });
  }

  /** 3D 수묵·플라즈마 회전 검기 소용돌이 */
  spawnSwirl(x, z, opts = {}) {
    let slot = null;
    for (let i = 0; i < this._swirls.length; i++) {
      if (!this._swirls[i].active) { slot = this._swirls[i]; break; }
    }
    if (!slot) slot = this._swirls[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.44;
    slot.r0 = opts.r0 || 2.2;
    slot.r1 = opts.r1 || 5.2;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.26, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uSeed.value = Math.random() * 20;
    slot.mat.uniforms.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x080c12);
    slot.mat.uniforms.uAccentCol.value.setHex(opts.accentHex != null ? opts.accentHex : 0x4eead0);
  }

  /** 속도 스트레치 불꽃 엠버 스파크 (중력 + PBR 바닥 바운스) */
  spawnSparks(x, z, count = 14, opts = {}) {
    if (!this._tmpCol) this._tmpCol = new THREE.Color();
    const col = this._tmpCol.set(opts.color != null ? opts.color : 0xffaa44);
    const y0 = opts.y != null ? opts.y : 0.65;
    const spd = opts.speed || 6.8;
    let spawned = 0;
    for (let i = 0; i < this._maxSparks && spawned < count; i++) {
      const s = this._sparks[i];
      if (s.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = spd * (0.45 + Math.random() * 0.90);
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.4;
      s.y = y0 + Math.random() * 0.35;
      s.z = z + (Math.random() - 0.5) * 0.4;
      s.vx = Math.cos(a) * sp;
      s.vy = 2.6 + Math.random() * 4.8;
      s.vz = Math.sin(a) * sp;
      s.age = 0;
      s.life = 0.30 + Math.random() * 0.30;
      s.w = 0.048 + Math.random() * 0.036;
      s.r = Math.min(1.0, col.r * 1.18); s.g = Math.min(1.0, col.g * 0.95); s.b = col.b * 0.72;
      spawned++;
    }
  }

  /** 일섬·돌진 경로를 따라 남는 마른 붓 먹물 잔상 빌로우 */
  spawnInkTrail(from, to, count = 5) {
    if (!from || !to) return;
    let spawned = 0;
    for (let step = 0; step < count; step++) {
      const u = (step + 0.5) / count;
      const bx = from.x + (to.x - from.x) * u;
      const bz = from.z + (to.z - from.z) * u;
      for (let i = 0; i < this._maxBillows; i++) {
        const b = this._billows[i];
        if (b.active) continue;
        b.active = true;
        b.x = bx + (Math.random() - 0.5) * 0.45;
        b.y = 0.45 + Math.random() * 0.7;
        b.z = bz + (Math.random() - 0.5) * 0.45;
        b.vx = (from.x - to.x) * 0.12 + (Math.random() - 0.5) * 0.8;
        b.vy = 0.45 + Math.random() * 0.55;
        b.vz = (from.z - to.z) * 0.12 + (Math.random() - 0.5) * 0.8;
        b.age = 0;
        b.life = 0.34 + Math.random() * 0.22;
        b.s0 = 0.65 + Math.random() * 0.35;
        b.s1 = 1.65 + Math.random() * 0.6;
        b.rot = Math.random() * Math.PI * 2;
        b.vrot = (Math.random() - 0.5) * 2.2;
        spawned++;
        break;
      }
      if (spawned >= count) break;
    }
  }

  /** 2톤 수묵 집중선 임팩트 프레임 트리거 (WCAG 안전 캡: 초당 최대 3회) */
  triggerImpactFrame(opts = {}) {
    const now = this._elapsed;
    while (this._flashTimes.length && now - this._flashTimes[0] > 1.0) this._flashTimes.shift();
    const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const safe = !!(opts.safe || reduced || this._flashTimes.length >= 3);
    if (!safe) this._flashTimes.push(now);
    this._impact.dur = Math.min(0.11, opts.dur || 0.075);
    this._impact.t = this._impact.dur;
    this._impact.seed = Math.floor(Math.random() * 9999) + 1;
    this._impact.mode = opts.mode || 'center';
    this._impact.safe = safe;
  }

  /** 2D HUD 캔버스 위에 수묵 집중선 임팩트 프레임 드로우 */
  drawImpactFrame(ctx, w, h, dt) {
    const im = this._impact;
    if (!ctx || im.t <= 0) return;
    im.t = Math.max(0, im.t - Math.min(0.05, dt || 0.016));
    const k = im.dur > 0 ? im.t / im.dur : 0;
    if (k <= 0.01) return;
    ctx.save();
    if (im.safe) {
      ctx.fillStyle = 'rgba(12, 10, 14, ' + (0.22 * k).toFixed(3) + ')';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }
    const cx = w * 0.5, cy = h * 0.52;
    const maxR = Math.hypot(w, h) * 0.65;
    const rays = 44;
    ctx.fillStyle = 'rgba(10, 12, 16, ' + (0.52 * k).toFixed(3) + ')';
    for (let i = 0; i < rays; i++) {
      const h1 = Math.sin((i + im.seed) * 12.9898) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      if (r1 > 0.52) continue;
      const a = (i / rays) * Math.PI * 2 + r1 * 0.08;
      const innerR = maxR * (0.46 + r1 * 0.24);
      const halfW = 0.009 + r1 * 0.020;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
      ctx.lineTo(cx + Math.cos(a - halfW) * maxR, cy + Math.sin(a - halfW) * maxR);
      ctx.lineTo(cx + Math.cos(a + halfW) * maxR, cy + Math.sin(a + halfW) * maxR);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  update(dt) {
    const d = Math.min(0.05, Number(dt || 0.016));
    this._elapsed += d;

    /* 1) 볼류메트릭 번개 리본 스트립 30Hz 리롤 & 버퍼 패킹 */
    let segCount = 0;
    const pushRibbonPairs = (pairs, coreCol, glowCol, halfW, bright) => {
      for (let j = 0; j < pairs.length && segCount < this._maxBoltSegs; j += 2) {
        const p0 = pairs[j], p1 = pairs[j + 1];
        const vBase = segCount * 4;
        const pos = this._bSegPos, oth = this._bSegOther;
        const hw = this._bSegHalfW, cc = this._bSegCore, gc = this._bSegGlow, br = this._bSegBright;
        /* v0, v1 = p0 (aOther = p1); v2, v3 = p1 (aOther = p0, reversed side to keep strip aligned) */
        for (let k = 0; k < 2; k++) {
          const vi = vBase + k, o3 = vi * 3;
          pos[o3] = p0[0]; pos[o3 + 1] = p0[1]; pos[o3 + 2] = p0[2];
          oth[o3] = p1[0]; oth[o3 + 1] = p1[1]; oth[o3 + 2] = p1[2];
          hw[vi] = halfW;
          cc[o3] = coreCol.r; cc[o3 + 1] = coreCol.g; cc[o3 + 2] = coreCol.b;
          gc[o3] = glowCol.r; gc[o3 + 1] = glowCol.g; gc[o3 + 2] = glowCol.b;
          br[vi] = bright;
        }
        for (let k = 2; k < 4; k++) {
          const vi = vBase + k, o3 = vi * 3;
          pos[o3] = p1[0]; pos[o3 + 1] = p1[1]; pos[o3 + 2] = p1[2];
          oth[o3] = p0[0]; oth[o3 + 1] = p0[1]; oth[o3 + 2] = p0[2];
          /* reverse normal sign at end vertex so perp matches start vertex */
          hw[vi] = -halfW;
          cc[o3] = coreCol.r; cc[o3 + 1] = coreCol.g; cc[o3 + 2] = coreCol.b;
          gc[o3] = glowCol.r; gc[o3 + 1] = glowCol.g; gc[o3 + 2] = glowCol.b;
          br[vi] = bright;
        }
        segCount++;
      }
    };

    for (let i = this._bolts.length - 1; i >= 0; i--) {
      const b = this._bolts[i];
      b.age += d;
      const total = b.hold + b.fade;
      if (b.age >= total) { this._bolts.splice(i, 1); continue; }
      if (b.age < b.hold && b.age >= b.nextReroll) {
        b.nextReroll += b.rerollEvery;
        b.tree = generateLightningTree(b.from, b.to, b.opts);
      }
      const bright = b.age < b.hold
        ? 1.0
        : Math.pow(1.0 - (b.age - b.hold) / Math.max(0.01, b.fade), 1.5);
      const wm = b.widthMul || 1.0;
      pushRibbonPairs(b.tree.trunkPairs, b.core, b.color, 0.24 * wm, bright * 1.25);
      pushRibbonPairs(b.tree.forkPairs, b.core, b.color, 0.13 * wm, bright * 0.92);
      pushRibbonPairs(b.tree.twigPairs, b.core, b.color, 0.075 * wm, bright * 0.72);
    }
    this._coreGeo.setDrawRange(0, segCount * 6);
    if (segCount > 0) {
      this._coreGeo.attributes.position.needsUpdate = true;
      this._coreGeo.attributes.aOther.needsUpdate = true;
      this._coreGeo.attributes.aHalfW.needsUpdate = true;
      this._coreGeo.attributes.aCoreCol.needsUpdate = true;
      this._coreGeo.attributes.aGlowCol.needsUpdate = true;
      this._coreGeo.attributes.aBright.needsUpdate = true;
    }

    /* 1.5) 낙뢰 접지 섬광 헤일로 업데이트 */
    for (let i = 0; i < this._halos.length; i++) {
      const hl = this._halos[i];
      if (!hl.active) continue;
      hl.age += d;
      const p = hl.age / hl.dur;
      if (p >= 1) { hl.active = false; hl.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.5);
      const rad = hl.r0 + (hl.r1 - hl.r0) * ease;
      hl.mesh.scale.set(rad * 2, 1, rad * 2);
      hl.mat.uniforms.uProgress.value = p;
    }

    /* 2) 속도 스트레치 불꽃 엠버 쿼드 업데이트 */
    let spCount = 0;
    for (let i = 0; i < this._maxSparks; i++) {
      const s = this._sparks[i];
      if (!s.active) continue;
      s.age += d;
      if (s.age >= s.life) { s.active = false; continue; }
      s.vy -= 10.2 * d;
      const drag = Math.max(0, 1 - 1.15 * d);
      s.vx *= drag; s.vy *= drag; s.vz *= drag;
      s.x += s.vx * d; s.y += s.vy * d; s.z += s.vz * d;
      if (s.y < 0.04) { s.y = 0.04; s.vy = Math.abs(s.vy) * 0.38; s.vx *= 0.74; s.vz *= 0.74; }
      const u = 1.0 - s.age / s.life;
      const tail = 0.046;
      const tx = s.x - s.vx * tail;
      const ty = Math.max(0.02, s.y - s.vy * tail);
      const tz = s.z - s.vz * tail;
      /* 백열 → 주황 → 진홍 냉각 */
      const cr = Math.min(1.3, s.r * (0.75 + 0.65 * u));
      const cg = Math.min(1.15, s.g * Math.pow(u, 1.45));
      const cb = Math.min(1.0, s.b * Math.pow(u, 2.2));
      const vBase = spCount * 4;
      const hw = s.w * (0.55 + 0.65 * u);
      const br = Math.min(1.35, 0.35 + u * 1.05);
      for (let k = 0; k < 2; k++) {
        const vi = vBase + k, o3 = vi * 3;
        this._sparkPos[o3] = s.x; this._sparkPos[o3 + 1] = s.y; this._sparkPos[o3 + 2] = s.z;
        this._sparkOther[o3] = tx; this._sparkOther[o3 + 1] = ty; this._sparkOther[o3 + 2] = tz;
        this._sparkHalfW[vi] = hw;
        this._sparkCol[o3] = cr; this._sparkCol[o3 + 1] = cg; this._sparkCol[o3 + 2] = cb;
        this._sparkBright[vi] = br;
      }
      for (let k = 2; k < 4; k++) {
        const vi = vBase + k, o3 = vi * 3;
        this._sparkPos[o3] = tx; this._sparkPos[o3 + 1] = ty; this._sparkPos[o3 + 2] = tz;
        this._sparkOther[o3] = s.x; this._sparkOther[o3 + 1] = s.y; this._sparkOther[o3 + 2] = s.z;
        this._sparkHalfW[vi] = -hw;
        this._sparkCol[o3] = cr * 0.75; this._sparkCol[o3 + 1] = cg * 0.45; this._sparkCol[o3 + 2] = cb * 0.25;
        this._sparkBright[vi] = br * 0.75;
      }
      spCount++;
    }
    this._sparkGeo.setDrawRange(0, spCount * 6);
    if (spCount > 0) {
      this._sparkGeo.attributes.position.needsUpdate = true;
      this._sparkGeo.attributes.aOther.needsUpdate = true;
      this._sparkGeo.attributes.aHalfW.needsUpdate = true;
      this._sparkGeo.attributes.aColor.needsUpdate = true;
      this._sparkGeo.attributes.aBright.needsUpdate = true;
    }

    /* 3) 마른 붓 먹물 잔상 빌로우 업데이트 */
    let bDirty = false;
    for (let i = 0; i < this._maxBillows; i++) {
      const b = this._billows[i];
      if (!b.active) {
        if (this._bAlpha[i] !== 0) { this._bAlpha[i] = 0; bDirty = true; }
        continue;
      }
      b.age += d;
      if (b.age >= b.life) { b.active = false; this._bAlpha[i] = 0; bDirty = true; continue; }
      const u = b.age / b.life;
      b.x += b.vx * d; b.y += b.vy * d; b.z += b.vz * d;
      b.rot += b.vrot * d;
      this._bPos[i * 3] = b.x; this._bPos[i * 3 + 1] = b.y; this._bPos[i * 3 + 2] = b.z;
      this._bScale[i] = b.s0 + (b.s1 - b.s0) * Math.sqrt(u);
      this._bAlpha[i] = Math.sin(Math.min(1, u * 4.0) * Math.PI * 0.5) * (1.0 - u) * 0.50;
      this._bRot[i] = b.rot;
      bDirty = true;
    }
    if (bDirty) {
      this._billowGeo.attributes.aPos.needsUpdate = true;
      this._billowGeo.attributes.aScale.needsUpdate = true;
      this._billowGeo.attributes.aAlpha.needsUpdate = true;
      this._billowGeo.attributes.aRot.needsUpdate = true;
    }

    /* 4) 3D 회전 검기 소용돌이 업데이트 */
    for (let i = 0; i < this._swirls.length; i++) {
      const sw = this._swirls[i];
      if (!sw.active) continue;
      sw.age += d;
      const p = sw.age / sw.dur;
      if (p >= 1) { sw.active = false; sw.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.2);
      const rad = sw.r0 + (sw.r1 - sw.r0) * ease;
      sw.mesh.scale.set(rad * 2, 1, rad * 2);
      sw.mat.uniforms.uProgress.value = p;
    }
  }

  clear() {
    this._bolts.length = 0;
    this._coreGeo.setDrawRange(0, 0);
    for (let i = 0; i < this._halos.length; i++) { this._halos[i].active = false; this._halos[i].mesh.visible = false; }
    for (let i = 0; i < this._maxSparks; i++) this._sparks[i].active = false;
    this._sparkGeo.setDrawRange(0, 0);
    for (let i = 0; i < this._maxBillows; i++) { this._billows[i].active = false; this._bAlpha[i] = 0; }
    this._billowGeo.attributes.aAlpha.needsUpdate = true;
    for (let i = 0; i < this._swirls.length; i++) { this._swirls[i].active = false; this._swirls[i].mesh.visible = false; }
    this._impact.t = 0;
  }

  dispose() {
    if (this.scene) this.scene.remove(this.group);
    this._coreGeo.dispose(); this._coreMat.dispose();
    this._haloGeo.dispose();
    for (let i = 0; i < this._halos.length; i++) this._halos[i].mat.dispose();
    this._sparkGeo.dispose(); this._sparkMat.dispose();
    this._billowGeo.dispose(); this._billowBase.dispose(); this._billowMat.dispose();
    this._swirlGeo.dispose();
    for (let i = 0; i < this._swirls.length; i++) this._swirls[i].mat.dispose();
  }
}
