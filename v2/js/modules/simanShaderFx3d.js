/**
 * v2/js/modules/simanShaderFx3d.js
 * 심안(SIMAN) v2.42 — 입체 3D 지오메트리 + 고품질 GLSL VFX 엔진 (Zero-GC 풀링)
 *
 * 핵심 리빌드(v2.42):
 *  - 갈필 일섬 검기: 3D 곡면 호형 아치 리본 + 2단계 도메인 워핑 FBM 수묵 비백 + 고속 스위프 와이프
 *  - 화염/강타 균열: 진짜 Voronoi 셀 파쇄(F2-F1) 용암 균열 + 3D 튀어오르는 암석 파편 6기
 *  - 빙결 서리 빙판: 6방 대칭 프랙탈 수정 빙판 + 땅에서 솟아오르는 3D 프레넬 얼음 가시 7기
 *  - 독/수묵 번짐: 2단계 도메인 워핑 수묵 웅덩이 + 위로 피어오르는 3D 입체 독기 안개 커튼
 *  - 광학 편광 호신 결계 돔 · 3D 소용돌이 · 모세관 물결 · 3D 디졸브 · 충격파
 *
 * 모바일 60fps & GPU 호환 원칙:
 *  - 모든 메시·지오메트리·머티리얼은 초기화 시 1회 생성 후 풀에서 재사용 (런타임 new/dispose 0건)
 *  - 모든 smoothstep(lo, hi, x)에서 lo < hi 엄수 (Adreno/Mali 미정의 동작 방지)
 *  - 모든 슬롯 frustumCulled = false
 */
import * as THREE from 'three';

/* ---------- 1. 3D Dissolve (먹재·불씨·금박 테두리 소멸) ---------- */
const DISSOLVE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DISSOLVE_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform float uEdgeWidth;
uniform vec3 uBodyCol;
uniform vec3 uEdgeCol;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float radial = length(vec2(centered.x * 1.25, centered.y * 0.92));
  if (radial > 1.0) discard;
  float n = fbm(vUv * 5.2 + vec2(uSeed, -uProgress * 2.2));
  float dissolve = n * 0.72 + (1.0 - vUv.y) * 0.28;
  float cut = uProgress * 1.15;
  if (dissolve < cut) discard;

  float edge = 1.0 - smoothstep(cut, cut + uEdgeWidth, dissolve);
  float softMask = (1.0 - smoothstep(0.28, 1.0, radial));
  vec3 col = mix(uBodyCol, uEdgeCol * 1.65, edge);
  float alpha = softMask * (1.0 - smoothstep(0.75, 1.0, uProgress)) * (0.70 + 0.30 * edge);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 2. 3D Shockwave (자세 붕괴·패링·참 파동 충격파) ---------- */
const SHOCK_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCK_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCoreColor;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0 || r < 0.08) discard;

  float crest = exp(-pow((r - 0.84) / 0.10, 2.0));
  float inner = exp(-pow((r - 0.62) / 0.13, 2.0)) * 0.52;
  float ripple = (0.5 + 0.5 * sin(r * 34.0 - uProgress * 16.0)) * smoothstep(0.25, 0.85, r) * 0.26;
  float fade = (1.0 - uProgress) * (1.0 - uProgress * 0.40);
  float intensity = (crest + inner + ripple) * fade;
  if (intensity < 0.015) discard;

  vec3 col = mix(uColor, uCoreColor, clamp(crest * 0.95, 0.0, 1.0)) * (0.98 + crest * 0.52);
  gl_FragColor = vec4(col, clamp(intensity * 0.82, 0.0, 0.86));
}
`;

/* ---------- 3. Force Field (광학 편광 호신 결계 돔 · 패링 펄스) ---------- */
const FIELD_VERT = /* glsl */`
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec3 vLocalPos;
void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FIELD_FRAG = /* glsl */`
precision mediump float;
uniform float uTime;
uniform float uOpacity;
uniform float uPulse;
uniform vec3 uColor;
uniform vec3 uRimColor;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.55);

  float ang = atan(vLocalPos.z, vLocalPos.x);
  float bandY = sin(vLocalPos.y * 14.0 - uTime * 3.0);
  float bandA = sin(ang * 8.0 + vLocalPos.y * 3.6 - uTime * 1.2);
  float lattice = smoothstep(0.68, 0.96, abs(bandY * bandA));

  float retard = fresnel * 10.5 + vLocalPos.y * 3.8 - uTime * 2.6;
  vec3 fringe = 0.5 + 0.5 * cos(retard + vec3(0.0, 2.094, 4.188));
  float yMask = smoothstep(-0.90, -0.15, vLocalPos.y);
  float domeBody = 0.16 + fresnel * 0.92 + lattice * 0.36 + uPulse * 0.42;
  float energy = domeBody * yMask;
  vec3 deepCol = uColor * 0.52;
  vec3 baseCol = mix(deepCol, uRimColor, clamp(fresnel * 1.05 + lattice * 0.35 + uPulse * 0.45, 0.0, 1.0));
  vec3 col = mix(baseCol, mix(baseCol, fringe * 1.15, 0.52), clamp(fresnel * 0.85, 0.0, 0.85)) * (1.0 + uPulse * 0.55);
  float alpha = clamp(energy * uOpacity, 0.0, 0.88);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 4. 3D 호형 아치 갈필 일섬 검기 (Domain-Warped Ink + White-Hot Leading Edge) ---------- */
const DRY_BRUSH_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInkCol;
uniform vec3 uEdgeCol;
varying vec2 vUv;

float dbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dbNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dbHash(i), dbHash(i + vec2(1.0, 0.0)), f.x),
    mix(dbHash(i + vec2(0.0, 1.0)), dbHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float dbFbm(vec2 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * dbNoise(p);
    p = p * 2.1 + vec2(9.3, 4.7);
    a *= 0.48;
  }
  return s;
}

void main() {
  float u = vUv.x;
  float v = vUv.y * 2.0 - 1.0;

  /* 고속 스위프 진행(0->1 베고 지나감) + 꼬리 침식 */
  float head = clamp(uProgress * 4.8 + 0.16, 0.0, 1.25);
  float tail = clamp((uProgress - 0.18) * 1.45, 0.0, 1.05);
  float sweep = (1.0 - smoothstep(head - 0.16, head + 0.02, u)) * smoothstep(tail - 0.18, tail + 0.12, u);
  if (sweep < 0.02) discard;

  /* 날카로운 검기 테이퍼: 시작은 뾰족, 중간 65%에서 넓고 끝은 칼끝처럼 예리하게 */
  float taper = smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.68, 1.0, u));
  float widthEnv = max(0.04, taper * (1.0 - 0.28 * uProgress));
  float distV = abs(v) / widthEnv;
  if (distV > 1.25) discard;

  /* 2단계 도메인 워핑 수묵 비백(갈필) 결 */
  float warp = dbFbm(vec2(u * 4.2 + uSeed, v * 2.8)) * 1.65;
  float streaks = dbFbm(vec2(u * 3.0 + uSeed, v * 11.5 + warp * 2.2));
  float fineHair = 0.5 + 0.5 * sin(v * 34.0 + warp * 5.2 - u * 6.0);
  float tooth = dbNoise(vec2(u * 22.0 + uSeed, v * 14.0));

  float cutTh = clamp(0.24 + 0.24 * (1.0 - u) + 0.36 * uProgress, 0.18, 0.84);
  float dryMask = smoothstep(cutTh, cutTh + 0.18, streaks * 0.65 + fineHair * 0.22 + tooth * 0.32);

  /* 3층 컬러: 1) 먹물 비백 본체, 2) 원소/금빛 발광 날, 3) 초고휘도 백열 선단 코어 */
  float inkBody = (1.0 - smoothstep(0.08, 0.92, distV)) * dryMask;
  float edgeBlade = (1.0 - smoothstep(0.42, 1.12, distV)) * smoothstep(0.18, 0.62, distV) * (0.45 + 0.55 * dryMask);
  float hotCore = (1.0 - smoothstep(0.0, 0.26, distV)) * smoothstep(0.20, 0.96, u) * (1.0 - smoothstep(0.0, 0.62, uProgress));
  float leadFlash = smoothstep(head - 0.24, head - 0.02, u) * (1.0 - smoothstep(0.0, 0.55, distV));

  vec3 col = mix(uInkCol * 0.35, uEdgeCol * 1.65, clamp(edgeBlade * 1.25 + hotCore * 0.85, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.99, 0.94) * 1.45, clamp(hotCore * 0.72 + leadFlash * 0.95, 0.0, 1.0));

  float fade = 1.0 - smoothstep(0.55, 1.0, uProgress);
  float alpha = clamp((inkBody * 0.92 + edgeBlade * 0.95 + hotCore * 0.85 + leadFlash * 0.9) * sweep * fade, 0.0, 0.98);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 5. 2단계 도메인 워핑 수묵/독기 웅덩이 + 3D 상승 독기 베일 ---------- */
const INK_BLOOM_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInkCol;
uniform vec3 uRimCol;
varying vec2 vUv;

float ibHash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
float ibNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(ibHash(i), ibHash(i + vec2(1.0, 0.0)), f.x),
    mix(ibHash(i + vec2(0.0, 1.0)), ibHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float ibFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * ibNoise(p);
    p = p * 2.06 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float baseR = length(p);
  if (baseR > 1.0) discard;

  /* 2단계 도메인 워핑: 한지 섬유를 타고 불규칙하게 스미며 소용돌이치는 먹물/독기 */
  vec2 q = vec2(ibFbm(p * 2.8 + uSeed), ibFbm(p * 2.8 + vec2(5.2, 1.3) - uSeed));
  float f = ibFbm(p * 3.4 + q * 1.45 - vec2(0.0, uProgress * 1.6));
  float ang = atan(p.y, p.x);
  float tendril = sin(ang * 6.0 + f * 5.2 + uSeed) * 0.14;
  float r = baseR + (f - 0.5) * 0.34 + tendril;

  float edgeR = mix(0.28, 0.90, 1.0 - pow(1.0 - clamp(uProgress * 2.6, 0.0, 1.0), 2.2));
  if (r > edgeR + 0.05) discard;

  float inside = 1.0 - smoothstep(edgeR - 0.14, edgeR + 0.04, r);
  float pigmentRing = smoothstep(edgeR - 0.22, edgeR - 0.03, r) * inside;
  float swirlVein = smoothstep(0.46, 0.78, f) * (1.0 - smoothstep(0.15, edgeR, r));
  float bubble = smoothstep(0.74, 0.92, ibNoise(p * 11.0 + vec2(uSeed, -uProgress * 4.5))) * inside;
  float fade = 1.0 - smoothstep(0.68, 1.0, uProgress);

  vec3 col = mix(uInkCol * (0.45 + 0.65 * f), uRimCol * 1.35, clamp(pigmentRing * 0.88 + swirlVein * 0.55, 0.0, 1.0));
  col += uRimCol * 1.55 * bubble * 0.65;
  float alpha = clamp((inside * 0.62 + pigmentRing * 0.60 + swirlVein * 0.25) * fade, 0.0, 0.92);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const MIASMA_VEIL_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInkCol;
uniform vec3 uRimCol;
varying vec2 vUv;

float mvHash(vec2 p) { return fract(sin(dot(p, vec2(73.1, 197.3))) * 43758.5453); }
float mvNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mvHash(i), mvHash(i + vec2(1.0, 0.0)), f.x),
    mix(mvHash(i + vec2(0.0, 1.0)), mvHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  /* 원통 커튼을 타고 위로 피어오르는 독기·수묵 안개 줄기 */
  float rise = vUv.y;
  float n1 = mvNoise(vec2(vUv.x * 7.0 + uSeed, rise * 3.5 - uProgress * 4.2));
  float n2 = mvNoise(vec2(vUv.x * 14.0 - uSeed, rise * 7.0 - uProgress * 6.8 + n1 * 1.4));
  float wisp = smoothstep(0.32, 0.78, n1 * 0.55 + n2 * 0.55);
  float vMask = smoothstep(0.0, 0.18, rise) * (1.0 - smoothstep(0.42, 0.98, rise + (1.0 - wisp) * 0.28));
  float fade = smoothstep(0.0, 0.14, uProgress) * (1.0 - smoothstep(0.58, 1.0, uProgress));
  vec3 col = mix(uInkCol * 0.5, uRimCol * 1.45, clamp(wisp * 0.85 + rise * 0.35, 0.0, 1.0));
  float alpha = clamp(wisp * vMask * fade * 0.76, 0.0, 0.85);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 6. Draining Vortex Funnel (3D 소용돌이 깔때기) ---------- */
const VORTEX_FRAG = /* glsl */`
precision mediump float;
uniform float uTime;
uniform float uProgress;
uniform vec3 uCol;
uniform vec3 uSafeCol;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float spiral = sin(ang * 5.0 + log(max(0.06, r)) * 6.5 - uTime * 8.0);
  float arm = smoothstep(-0.2, 0.82, spiral) * (1.0 - smoothstep(0.20, 1.0, r)) * smoothstep(0.04, 0.22, r);
  float chargeRing = (1.0 - smoothstep(max(0.02, uProgress - 0.04), uProgress + 0.04, r)) * 0.34;
  float safeRim = smoothstep(0.86, 0.95, r) * (1.0 - smoothstep(0.96, 1.0, r));
  vec3 col = mix(uCol, uCol * 1.75, arm) + uSafeCol * safeRim * 1.45;
  float alpha = clamp(arm * 0.65 + chargeRing + safeRim * 0.95, 0.0, 0.96);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 7. 진짜 Voronoi 셀 파쇄 용암 균열 (Cellular Fracture F2-F1) + 3D 파편 ---------- */
const CRACK_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uCrackCol;
uniform vec3 uGlowCol;
varying vec2 vUv;

vec2 vrHash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

/* 진짜 2D Voronoi 거리장: F2 - F1이 0에 가까울수록 날카로운 암석 파쇄 균열선 */
float voronoiEdge(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vrHash2(n + g + vec2(uSeed, uSeed * 0.37));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  return sqrt(md2) - sqrt(md1);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  /* 극좌표 약간 왜곡해 중심에서 방사형+다각형으로 쩍쩍 갈라지는 암석 파쇄망 */
  vec2 warped = p * 3.8 + normalize(p + vec2(0.0001)) * (r * 0.9);
  float vEdge = voronoiEdge(warped);

  /* 균열 폭은 중심에서 굵고 외곽으로 갈수록 가늘게 */
  float crackW = mix(0.14, 0.035, smoothstep(0.08, 0.92, r));
  float outerMask = 1.0 - smoothstep(0.32, 0.98, r);
  float crackCore = (1.0 - smoothstep(0.008, crackW * 0.65, vEdge)) * outerMask;
  float crackGlow = (1.0 - smoothstep(crackW * 0.45, crackW * 1.95, vEdge)) * outerMask;
  float scorch = (1.0 - smoothstep(0.05, 0.68, r)) * 0.42;

  float reveal = smoothstep(max(0.0, r - 0.12), r + 0.12, clamp(uProgress * 5.8 + 0.22, 0.0, 1.3));
  float fade = 1.0 - smoothstep(0.65, 1.0, uProgress);
  float heat = 1.0 - smoothstep(0.05, 0.82, uProgress);

  /* 틈새 안쪽 백열 -> 주황/원소 용암 글로우 -> 숯검정 그을림 */
  vec3 hotCol = mix(uGlowCol * 1.5, vec3(1.0, 0.95, 0.78) * 1.6, clamp(crackCore * heat * 1.2, 0.0, 1.0));
  vec3 col = mix(uCrackCol * 0.55, hotCol, clamp(crackGlow * (0.42 + 0.65 * heat) + crackCore * (0.65 + 0.45 * heat), 0.0, 1.0));

  float alpha = clamp((crackCore * 0.98 + crackGlow * 0.75 + scorch) * reveal * fade, 0.0, 0.96);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const ROCK_SHARD_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform vec3 uGlowCol;
varying vec3 vNormalW;
varying vec3 vViewDir;
void main() {
  float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
  float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.8);
  float heat = 1.0 - smoothstep(0.0, 0.72, uProgress);
  float fade = 1.0 - smoothstep(0.68, 1.0, uProgress);
  vec3 stone = vec3(0.14, 0.10, 0.11);
  vec3 col = mix(stone, uGlowCol * 1.65, clamp(rim * 0.85 * heat + heat * 0.28, 0.0, 1.0));
  gl_FragColor = vec4(col, fade * 0.96);
}
`;

/* ---------- 8. Capillary Water Wave Packet (강물 모세관 간섭 물결) ---------- */
const WATER_RIPPLE_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform vec3 uCol;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float front = mix(0.16, 0.88, uProgress);
  float env = exp(-pow((r - front) * 4.0, 2.0));
  float phase = cos((r - front) * 32.0 - uProgress * 7.0);
  float crest = pow(max(0.0, phase), 1.5) * env;
  float trough = pow(max(0.0, -phase), 1.4) * env;
  float fade = (1.0 - smoothstep(0.62, 1.0, uProgress));
  vec3 col = mix(uCol * 0.22, mix(uCol, vec3(0.96, 1.0, 1.0), crest * 0.72), clamp(crest * 1.4 / max(0.05, crest + trough), 0.0, 1.0));
  float alpha = clamp((crest * 0.92 + trough * 0.48) * fade, 0.0, 0.92);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 9. 6방 프랙탈 서리 결정 빙판 + 솟아오르는 3D 수정 빙주 ---------- */
const FROST_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uIceCol;
uniform vec3 uRimCol;
varying vec2 vUv;

float frHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float frNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(frHash(i), frHash(i + vec2(1.0, 0.0)), f.x),
    mix(frHash(i + vec2(0.0, 1.0)), frHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float rawR = length(p);
  if (rawR > 1.0) discard;

  /* 6방 대칭 날카로운 결정 별(snowflake crystal) + 내부 빙결 균열선 */
  float ang = atan(p.y, p.x) + uSeed;
  float sectorA = abs(mod(ang, 1.0472) - 0.5236);
  float starSpoke = 1.0 - smoothstep(0.015, 0.095, sectorA * max(0.25, rawR));
  float branch = 1.0 - smoothstep(0.02, 0.12, abs(sin(rawR * 18.0 - sectorA * 6.5)));
  float jaggedEdge = 0.80 + 0.20 * cos(sectorA * 6.0) + (frNoise(p * 6.5 + uSeed) - 0.5) * 0.16;
  float r = rawR / max(0.55, jaggedEdge);

  float grow = mix(0.24, 0.96, 1.0 - pow(1.0 - clamp(uProgress * 3.8, 0.0, 1.0), 2.5));
  if (r > grow + 0.04) discard;

  float inside = 1.0 - smoothstep(grow - 0.10, grow + 0.03, r);
  float rim = smoothstep(grow - 0.16, grow - 0.02, r) * inside;
  float crystalLine = (starSpoke * 0.85 + branch * 0.35 * (1.0 - smoothstep(0.35, grow, r))) * inside;
  float sparkle = pow(max(0.0, frNoise(p * 16.0 + uSeed) * frNoise(p * 22.0 - uProgress * 2.0)), 2.2) * 1.4;
  float fade = 1.0 - smoothstep(0.68, 1.0, uProgress);

  vec3 deepIce = uIceCol * 0.52;
  vec3 col = mix(deepIce, uRimCol * 1.45, clamp(rim * 0.90 + crystalLine * 0.78 + sparkle, 0.0, 1.0));
  float alpha = clamp((inside * 0.42 + rim * 0.68 + crystalLine * 0.58 + sparkle * 0.35) * fade, 0.0, 0.94);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const ICE_SPIKE_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform vec3 uIceCol;
uniform vec3 uRimCol;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec3 vLocalPos;
void main() {
  float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.45);
  float tip = smoothstep(-0.3, 0.7, vLocalPos.y);
  float fade = smoothstep(0.0, 0.10, uProgress) * (1.0 - smoothstep(0.66, 1.0, uProgress));
  vec3 col = mix(uIceCol * 0.65, uRimCol * 1.65, clamp(fresnel * 0.92 + tip * 0.55, 0.0, 1.0));
  float alpha = clamp((0.36 + fresnel * 0.64 + tip * 0.22) * fade, 0.0, 0.94);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 헬퍼: 3D 곡면 호형 아치 검기 리본 지오메트리 ---------- */
function buildCurvedSlashGeo() {
  const segU = 22, segV = 4;
  const geo = new THREE.PlaneGeometry(1, 1, segU, segV);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i); // -0.5 .. 0.5 (길이 방향)
    const py = pos.getY(i); // -0.5 .. 0.5 (폭 방향)
    const u = px + 0.5;     // 0 .. 1
    const v = py * 2.0;     // -1 .. 1
    /* 3D 호형 아치: 중앙이 위로 솟고 칼날처럼 살짝 틸트된 입체 검기 */
    const archY = Math.sin(u * Math.PI) * 0.42 + (1.0 - Math.abs(v)) * 0.16 + v * 0.14;
    const curveZ = py + Math.sin(u * Math.PI) * 0.18;
    pos.setXYZ(i, px, archY, curveZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export class SimanShaderFx3D {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const isHigh = opts.quality === 'high';
    this.group = new THREE.Group();
    this.group.name = 'simanShaderFx3D';
    scene.add(this.group);

    /* 1) 3D Dissolve 풀 */
    this._disGeo = new THREE.PlaneGeometry(1.45, 2.25);
    this._dissolves = [];
    const disCount = isHigh ? 8 : 5;
    for (let i = 0; i < disCount; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: DISSOLVE_VERT,
        fragmentShader: DISSOLVE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uProgress: { value: 0 },
          uSeed: { value: 0 },
          uEdgeWidth: { value: 0.16 },
          uBodyCol: { value: new THREE.Color(0x1b1d26) },
          uEdgeCol: { value: new THREE.Color(0xff9a44) },
        }
      });
      const mesh = new THREE.Mesh(this._disGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._dissolves.push({ active: false, age: 0, dur: 0.55, rise: 0.9, mesh, mat });
    }

    /* 2) 3D Shockwave 풀 */
    this._shockGeo = new THREE.PlaneGeometry(2, 2);
    this._shockGeo.rotateX(-Math.PI * 0.5);
    this._shocks = [];
    const shCount = isHigh ? 6 : 4;
    for (let i = 0; i < shCount; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: SHOCK_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uProgress: { value: 0 },
          uColor: { value: new THREE.Color(0xffd258) },
          uCoreColor: { value: new THREE.Color(0xfffce4) },
        }
      });
      const mesh = new THREE.Mesh(this._shockGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._shocks.push({ active: false, age: 0, dur: 0.45, r0: 0.8, r1: 5.5, mesh, mat });
    }

    /* 3) Force Field — 광학 편광 호신 결계 돔 + 패링/보스 펄스 풀 */
    this._fieldGeo = new THREE.SphereGeometry(1.0, 20, 14);
    this._heroShieldMat = new THREE.ShaderMaterial({
      vertexShader: FIELD_VERT,
      fragmentShader: FIELD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.78 },
        uPulse: { value: 0 },
        uColor: { value: new THREE.Color(0x52d4b8) },
        uRimColor: { value: new THREE.Color(0xf6e2a2) },
      }
    });
    this._heroShield = new THREE.Mesh(this._fieldGeo, this._heroShieldMat);
    this._heroShield.visible = false;
    this._heroShield.scale.set(1.15, 1.32, 1.15);
    this._heroShield.renderOrder = 10; this._heroShield.frustumCulled = false;
    this.group.add(this._heroShield);
    this._heroPulse = 0;

    this._barriers = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: FIELD_VERT,
        fragmentShader: FIELD_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.78 },
          uPulse: { value: 0.8 },
          uColor: { value: new THREE.Color(0xd83a32) },
          uRimColor: { value: new THREE.Color(0xffc670) },
        }
      });
      const mesh = new THREE.Mesh(this._fieldGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 9; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._barriers.push({ active: false, age: 0, dur: 0.55, r0: 1.1, r1: 2.0, mesh, mat });
    }

    /* 4) 3D 곡면 호형 갈필 일섬 검기 풀 */
    this._brushGeo = buildCurvedSlashGeo();
    this._brushes = [];
    for (let i = 0; i < (isHigh ? 6 : 4); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: DRY_BRUSH_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 },
          uInkCol: { value: new THREE.Color(0x10141c) },
          uEdgeCol: { value: new THREE.Color(0xffd26a) }
        }
      });
      const mesh = new THREE.Mesh(this._brushGeo, mat);
      mesh.visible = false; mesh.renderOrder = 12; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._brushes.push({ active: false, age: 0, dur: 0.52, mesh, mat });
    }

    /* 5) 2단계 도메인 워핑 수묵/독기 웅덩이 + 3D 상승 독기 안개 커튼 풀 */
    this._bloomGeo = new THREE.PlaneGeometry(2, 2);
    this._bloomGeo.rotateX(-Math.PI * 0.5);
    this._miasmaGeo = new THREE.CylinderGeometry(0.62, 0.92, 1.55, 16, 1, true);
    this._miasmaGeo.translate(0, 0.775, 0);
    this._blooms = [];
    for (let i = 0; i < (isHigh ? 8 : 5); i++) {
      const root = new THREE.Group();
      root.visible = false; root.frustumCulled = false;
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: INK_BLOOM_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 },
          uInkCol: { value: new THREE.Color(0x16121a) },
          uRimCol: { value: new THREE.Color(0x884cb8) }
        }
      });
      const floorMesh = new THREE.Mesh(this._bloomGeo, mat);
      floorMesh.renderOrder = 4; floorMesh.frustumCulled = false;
      root.add(floorMesh);

      const veilMat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: MIASMA_VEIL_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 },
          uInkCol: { value: new THREE.Color(0x1c0c28) },
          uRimCol: { value: new THREE.Color(0xb66eff) }
        }
      });
      const veilMesh = new THREE.Mesh(this._miasmaGeo, veilMat);
      veilMesh.renderOrder = 8; veilMesh.frustumCulled = false;
      root.add(veilMesh);

      this.group.add(root);
      this._blooms.push({ active: false, age: 0, dur: 2.2, mesh: root, mat, veilMat, veilMesh });
    }

    /* 6) Draining Vortex Funnel 풀 */
    this._vortexGeo = new THREE.PlaneGeometry(2, 2);
    this._vortexGeo.rotateX(-Math.PI * 0.5);
    this._vortexes = [];
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: VORTEX_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 }, uProgress: { value: 0 },
          uCol: { value: new THREE.Color(0xd83254) },
          uSafeCol: { value: new THREE.Color(0x3cf2aa) }
        }
      });
      const mesh = new THREE.Mesh(this._vortexGeo, mat);
      mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._vortexes.push({ active: false, age: 0, dur: 1.85, mesh, mat });
    }

    /* 7) 진짜 Voronoi 셀 파쇄 지면 균열 + 3D 튀어오르는 암석 파편 6기 풀 */
    this._crackGeo = new THREE.PlaneGeometry(2, 2);
    this._crackGeo.rotateX(-Math.PI * 0.5);
    this._shardGeo = new THREE.ConeGeometry(0.18, 0.52, 5);
    this._cracks = [];
    for (let i = 0; i < (isHigh ? 4 : 3); i++) {
      const root = new THREE.Group();
      root.visible = false; root.frustumCulled = false;
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT, fragmentShader: CRACK_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uSeed: { value: 0 }, uCrackCol: { value: new THREE.Color(0x1a0c0e) }, uGlowCol: { value: new THREE.Color(0xff5a38) } }
      });
      const floorMesh = new THREE.Mesh(this._crackGeo, mat);
      floorMesh.renderOrder = 6; floorMesh.frustumCulled = false;
      root.add(floorMesh);

      const shardMat = new THREE.ShaderMaterial({
        vertexShader: FIELD_VERT, fragmentShader: ROCK_SHARD_FRAG,
        transparent: true, depthWrite: true, side: THREE.FrontSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uGlowCol: { value: new THREE.Color(0xff5a38) } }
      });
      const shards = [];
      for (let k = 0; k < 6; k++) {
        const sm = new THREE.Mesh(this._shardGeo, shardMat);
        sm.renderOrder = 8; sm.frustumCulled = false;
        root.add(sm);
        shards.push({ mesh: sm, ang: (k / 6) * Math.PI * 2, rad: 0.45, vy: 2.2, spin: 4.0, sc: 1.0 });
      }
      this.group.add(root);
      this._cracks.push({ active: false, age: 0, dur: 1.5, mesh: root, floorMesh, mat, shardMat, shards, baseR: 3.2 });
    }

    /* 8) Capillary Water Ripple 풀 */
    this._rippleGeo = new THREE.PlaneGeometry(2, 2);
    this._rippleGeo.rotateX(-Math.PI * 0.5);
    this._ripples = [];
    for (let i = 0; i < (isHigh ? 6 : 4); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT, fragmentShader: WATER_RIPPLE_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uCol: { value: new THREE.Color(0x7ee2f4) } }
      });
      const mesh = new THREE.Mesh(this._rippleGeo, mat);
      mesh.visible = false; mesh.renderOrder = 7; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._ripples.push({ active: false, age: 0, dur: 0.85, mesh, mat });
    }

    /* 9) 6방 프랙탈 서리 결정 빙판 + 솟아오르는 3D 수정 빙주 7기 풀 */
    this._frostGeo = new THREE.PlaneGeometry(2, 2);
    this._frostGeo.rotateX(-Math.PI * 0.5);
    this._iceSpikeGeo = new THREE.ConeGeometry(0.24, 1.35, 5);
    this._iceSpikeGeo.translate(0, 0.55, 0);
    this._frosts = [];
    for (let i = 0; i < (isHigh ? 4 : 3); i++) {
      const root = new THREE.Group();
      root.visible = false; root.frustumCulled = false;
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT, fragmentShader: FROST_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uSeed: { value: 0 }, uIceCol: { value: new THREE.Color(0x52bce8) }, uRimCol: { value: new THREE.Color(0xeafaff) } }
      });
      const floorMesh = new THREE.Mesh(this._frostGeo, mat);
      floorMesh.renderOrder = 6; floorMesh.frustumCulled = false;
      root.add(floorMesh);

      const spikeMat = new THREE.ShaderMaterial({
        vertexShader: FIELD_VERT, fragmentShader: ICE_SPIKE_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uIceCol: { value: new THREE.Color(0x52bce8) }, uRimCol: { value: new THREE.Color(0xeafaff) } }
      });
      const spikes = [];
      for (let k = 0; k < 7; k++) {
        const sp = new THREE.Mesh(this._iceSpikeGeo, spikeMat);
        sp.renderOrder = 9; sp.frustumCulled = false;
        root.add(sp);
        spikes.push({ mesh: sp, h: 1.0, w: 1.0 });
      }
      this.group.add(root);
      this._frosts.push({ active: false, age: 0, dur: 1.8, mesh: root, floorMesh, mat, spikeMat, spikes });
    }
    this._t = 0;
  }

  /** 원귀·보스 처치 시 먹재·불씨 3D 디졸브 소멸 연출 */
  spawnDissolve(x, z, opts = {}) {
    let slot = null;
    for (let i = 0; i < this._dissolves.length; i++) {
      if (!this._dissolves[i].active) { slot = this._dissolves[i]; break; }
    }
    if (!slot) slot = this._dissolves[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.56;
    slot.rise = opts.rise != null ? opts.rise : 0.85;
    const sc = opts.scale != null ? opts.scale : 1.0;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 1.05 * sc, z);
    slot.mesh.scale.setScalar(sc);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uBodyCol.value.setHex(opts.bodyHex != null ? opts.bodyHex : 0x1a1c24);
    u.uEdgeCol.value.setHex(opts.edgeHex != null ? opts.edgeHex : 0xff9a44);
  }

  /** 패링·참·보스 자세 붕괴 3D 충격파 링 */
  spawnShockwave(x, z, opts = {}) {
    let slot = null;
    for (let i = 0; i < this._shocks.length; i++) {
      if (!this._shocks[i].active) { slot = this._shocks[i]; break; }
    }
    if (!slot) slot = this._shocks[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.42;
    slot.r0 = opts.r0 != null ? opts.r0 : 0.7;
    slot.r1 = opts.r1 != null ? opts.r1 : 5.2;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.14, z);
    slot.mesh.scale.setScalar(slot.r0);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : 0xffd258);
    u.uCoreColor.value.setHex(opts.coreHex != null ? opts.coreHex : 0xfffce4);
  }

  /** 호신 결계·청동 거울 광학 편광 3D 돔 동기화 */
  syncHeroShield(x, z, active, hitPulse) {
    if (hitPulse) this._heroPulse = 1.0;
    if (!active && this._heroPulse <= 0.01) {
      this._heroShield.visible = false;
      return;
    }
    this._heroShield.visible = true;
    this._heroShield.position.set(x, 1.05, z);
    const s = 1.15 + this._heroPulse * 0.28;
    this._heroShield.scale.set(s, s * 1.16, s);
    this._heroShieldMat.uniforms.uOpacity.value = active ? 0.78 : (this._heroPulse * 0.82);
    this._heroShieldMat.uniforms.uPulse.value = this._heroPulse;
  }

  /** 패링·보스 기합 방어 영력 결계 돔 펄스 */
  spawnBarrierPulse(x, z, opts = {}) {
    let slot = null;
    for (let i = 0; i < this._barriers.length; i++) {
      if (!this._barriers[i].active) { slot = this._barriers[i]; break; }
    }
    if (!slot) slot = this._barriers[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.48;
    slot.r0 = opts.r0 != null ? opts.r0 : 1.15;
    slot.r1 = opts.r1 != null ? opts.r1 : 2.15;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 1.15, z);
    slot.mesh.scale.setScalar(slot.r0);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : 0xd83a32);
    u.uRimColor.value.setHex(opts.rimHex != null ? opts.rimHex : 0xffd272);
    u.uOpacity.value = 0.82;
    u.uPulse.value = 0.9;
  }

  /** v2.42 3D 호형 아치 갈필 일섬 검기 리본 */
  spawnDryBrushSlash(x0, z0, x1, z1, opts = {}) {
    if (!this._brushes || !this._brushes.length) return;
    let slot = null;
    for (let i = 0; i < this._brushes.length; i++) {
      if (!this._brushes[i].active) { slot = this._brushes[i]; break; }
    }
    if (!slot) slot = this._brushes[0];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.max(1.0, Math.hypot(dx, dz));
    const ang = Math.atan2(dz, dx);
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 0.56;
    slot.mesh.position.set((x0 + x1) * 0.5, opts.y != null ? opts.y : 0.24, (z0 + z1) * 0.5);
    slot.mesh.rotation.set(0, -ang, 0);
    slot.mesh.scale.set(len * 1.08, 1.0, opts.width || 1.85);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 60;
    u.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x10141c);
    u.uEdgeCol.value.setHex(opts.edgeHex != null ? opts.edgeHex : 0xffd26a);
  }

  /** v2.42 2단계 도메인 워핑 수묵/독기 웅덩이 + 3D 상승 독기 커튼 */
  spawnInkBloom(x, z, opts = {}) {
    if (!this._blooms || !this._blooms.length) return;
    let slot = null;
    for (let i = 0; i < this._blooms.length; i++) {
      if (!this._blooms[i].active) { slot = this._blooms[i]; break; }
    }
    if (!slot) slot = this._blooms[0];
    const r = opts.r || 2.3;
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 2.0;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.14, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.set(r, Math.max(0.85, r * 0.52), r);
    slot.mesh.visible = true;
    const seed = Math.random() * 80;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0; u.uSeed.value = seed;
    u.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x16101e);
    u.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0xa65ef8);
    const vu = slot.veilMat.uniforms;
    vu.uProgress.value = 0; vu.uSeed.value = seed;
    vu.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x1a0c28);
    vu.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0xb872ff);
  }

  /** 3D 소용돌이 깔때기 */
  spawnVortex(x, z, opts = {}) {
    if (!this._vortexes || !this._vortexes.length) return;
    let slot = null;
    for (let i = 0; i < this._vortexes.length; i++) {
      if (!this._vortexes[i].active) { slot = this._vortexes[i]; break; }
    }
    if (!slot) slot = this._vortexes[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 1.85;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.20, z);
    slot.mesh.scale.setScalar(opts.r || 5.2);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uTime.value = this._t;
    u.uProgress.value = 0;
    u.uCol.value.setHex(opts.colorHex != null ? opts.colorHex : 0xd83254);
    u.uSafeCol.value.setHex(opts.safeHex != null ? opts.safeHex : 0x3cf2aa);
  }

  /** v2.42 Voronoi 셀 파쇄 지면 균열 + 3D 암석 파편 튀어오름 */
  spawnGroundCrack(x, z, opts = {}) {
    if (!this._cracks || !this._cracks.length) return;
    let slot = null;
    for (let i = 0; i < this._cracks.length; i++) {
      if (!this._cracks[i].active) { slot = this._cracks[i]; break; }
    }
    if (!slot) slot = this._cracks[0];
    const r = opts.r || 3.4;
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 1.55;
    slot.baseR = r;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.15, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.floorMesh.scale.setScalar(r);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uCrackCol.value.setHex(opts.crackHex != null ? opts.crackHex : 0x1a0c0e);
    u.uGlowCol.value.setHex(opts.glowHex != null ? opts.glowHex : 0xff5a38);
    slot.shardMat.uniforms.uProgress.value = 0;
    slot.shardMat.uniforms.uGlowCol.value.setHex(opts.glowHex != null ? opts.glowHex : 0xff5a38);
    for (let k = 0; k < slot.shards.length; k++) {
      const sh = slot.shards[k];
      sh.ang = (k / slot.shards.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      sh.rad = r * (0.28 + Math.random() * 0.45);
      sh.vy = 2.6 + Math.random() * 2.2;
      sh.spin = (Math.random() > 0.5 ? 1 : -1) * (3.5 + Math.random() * 4.0);
      sh.sc = (0.75 + Math.random() * 0.65) * Math.min(1.4, Math.max(0.7, r / 3.0));
      sh.mesh.position.set(Math.cos(sh.ang) * 0.35, 0.1, Math.sin(sh.ang) * 0.35);
      sh.mesh.scale.set(sh.sc, sh.sc * 1.25, sh.sc);
      sh.mesh.rotation.set(Math.random() * 2, sh.ang, Math.random() * 2);
    }
  }

  /** 강물 모세관 간섭 물결 파동 3D 링 */
  spawnWaterRipple(x, z, opts = {}) {
    if (!this._ripples || !this._ripples.length) return;
    let slot = null;
    for (let i = 0; i < this._ripples.length; i++) {
      if (!this._ripples[i].active) { slot = this._ripples[i]; break; }
    }
    if (!slot) slot = this._ripples[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 0.85;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.18, z);
    slot.mesh.scale.setScalar(opts.r || 3.2);
    slot.mesh.visible = true;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uCol.value.setHex(opts.colorHex != null ? opts.colorHex : 0x7ee2f4);
  }

  /** v2.42 6방 프랙탈 서리 결정 빙판 + 솟아오르는 3D 수정 빙주 7기 */
  spawnFrostPlate(x, z, opts = {}) {
    if (!this._frosts || !this._frosts.length) return;
    let slot = null;
    for (let i = 0; i < this._frosts.length; i++) {
      if (!this._frosts[i].active) { slot = this._frosts[i]; break; }
    }
    if (!slot) slot = this._frosts[0];
    const r = opts.r || 2.6;
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 1.8;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.16, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.floorMesh.scale.setScalar(r);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uIceCol.value.setHex(opts.iceHex != null ? opts.iceHex : 0x52bce8);
    u.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0xeafaff);
    slot.spikeMat.uniforms.uProgress.value = 0;
    slot.spikeMat.uniforms.uIceCol.value.setHex(opts.iceHex != null ? opts.iceHex : 0x52bce8);
    slot.spikeMat.uniforms.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0xeafaff);
    for (let k = 0; k < slot.spikes.length; k++) {
      const sp = slot.spikes[k];
      const isCenter = k === 0;
      const a = isCenter ? 0 : ((k - 1) / (slot.spikes.length - 1)) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = isCenter ? 0.08 : r * (0.34 + Math.random() * 0.34);
      sp.w = (isCenter ? 1.35 : (0.78 + Math.random() * 0.45)) * Math.min(1.25, Math.max(0.75, r / 2.4));
      sp.h = (isCenter ? 1.55 : (0.85 + Math.random() * 0.55)) * Math.min(1.25, Math.max(0.75, r / 2.4));
      sp.mesh.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      sp.mesh.rotation.set(isCenter ? 0.08 : (0.28 + Math.random() * 0.25), -a + Math.PI * 0.5, (Math.random() - 0.5) * 0.2);
      sp.mesh.scale.set(sp.w, 0.01, sp.w);
    }
  }

  update(dt, camera) {
    const d = Math.min(0.05, Math.max(0, Number(dt || 0.016)));
    this._t += d;

    if (this._heroPulse > 0) {
      this._heroPulse = Math.max(0, this._heroPulse - d * 2.8);
    }
    if (this._heroShield.visible) {
      this._heroShieldMat.uniforms.uTime.value = this._t;
    }

    for (let i = 0; i < this._dissolves.length; i++) {
      const s = this._dissolves[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
      s.mesh.position.y += s.rise * d;
      if (camera) s.mesh.quaternion.copy(camera.quaternion);
    }

    for (let i = 0; i < this._shocks.length; i++) {
      const s = this._shocks[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.4);
      s.mesh.scale.setScalar(s.r0 + (s.r1 - s.r0) * ease);
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._barriers.length; i++) {
      const b = this._barriers[i];
      if (!b.active) continue;
      b.age += d;
      const p = b.age / b.dur;
      if (p >= 1) { b.active = false; b.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.0);
      b.mesh.scale.setScalar(b.r0 + (b.r1 - b.r0) * ease);
      b.mat.uniforms.uTime.value = this._t;
      b.mat.uniforms.uOpacity.value = 0.82 * (1 - p);
      b.mat.uniforms.uPulse.value = Math.max(0, 1 - p * 1.6);
    }

    for (let i = 0; i < this._brushes.length; i++) {
      const s = this._brushes[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._blooms.length; i++) {
      const s = this._blooms[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
      s.veilMat.uniforms.uProgress.value = p;
      s.veilMesh.rotation.y += d * 0.9;
    }

    for (let i = 0; i < this._vortexes.length; i++) {
      const s = this._vortexes[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uTime.value = this._t;
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._cracks.length; i++) {
      const s = this._cracks[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
      s.shardMat.uniforms.uProgress.value = p;
      const tFlight = Math.min(1, s.age / 0.45);
      for (let k = 0; k < s.shards.length; k++) {
        const sh = s.shards[k];
        const dist = 0.25 + sh.rad * (1 - Math.pow(1 - tFlight, 2.0));
        const y = Math.max(0.06, sh.vy * s.age - 4.8 * s.age * s.age);
        sh.mesh.position.set(Math.cos(sh.ang) * dist, y, Math.sin(sh.ang) * dist);
        if (y > 0.08) sh.mesh.rotation.x += sh.spin * d;
      }
    }

    for (let i = 0; i < this._ripples.length; i++) {
      const s = this._ripples[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._frosts.length; i++) {
      const s = this._frosts[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
      s.spikeMat.uniforms.uProgress.value = p;
      const pop = Math.min(1, p / 0.14);
      const popEase = 1 - Math.pow(1 - pop, 3);
      const shrink = p > 0.72 ? (1 - (p - 0.72) / 0.28) : 1;
      for (let k = 0; k < s.spikes.length; k++) {
        const sp = s.spikes[k];
        sp.mesh.scale.set(sp.w * (0.65 + 0.35 * popEase), Math.max(0.01, sp.h * popEase * shrink), sp.w * (0.65 + 0.35 * popEase));
      }
    }
  }

  dispose() {
    this._disGeo.dispose();
    this._shockGeo.dispose();
    this._fieldGeo.dispose();
    this._heroShieldMat.dispose();
    this._dissolves.forEach((s) => s.mat.dispose());
    this._shocks.forEach((s) => s.mat.dispose());
    this._barriers.forEach((b) => b.mat.dispose());
    if (this._brushGeo) this._brushGeo.dispose();
    if (this._bloomGeo) this._bloomGeo.dispose();
    if (this._miasmaGeo) this._miasmaGeo.dispose();
    if (this._vortexGeo) this._vortexGeo.dispose();
    (this._brushes || []).forEach((s) => s.mat.dispose());
    (this._blooms || []).forEach((s) => { s.mat.dispose(); if (s.veilMat) s.veilMat.dispose(); });
    (this._vortexes || []).forEach((s) => s.mat.dispose());
    if (this._crackGeo) this._crackGeo.dispose();
    if (this._shardGeo) this._shardGeo.dispose();
    if (this._rippleGeo) this._rippleGeo.dispose();
    if (this._frostGeo) this._frostGeo.dispose();
    if (this._iceSpikeGeo) this._iceSpikeGeo.dispose();
    (this._cracks || []).forEach((s) => { s.mat.dispose(); if (s.shardMat) s.shardMat.dispose(); });
    (this._ripples || []).forEach((s) => s.mat.dispose());
    (this._frosts || []).forEach((s) => { s.mat.dispose(); if (s.spikeMat) s.spikeMat.dispose(); });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
