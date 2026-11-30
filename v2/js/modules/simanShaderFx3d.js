/**
 * v2/js/modules/simanShaderFx3d.js
 * 심안(SIMAN) v0.73 — gdquest-demos/godot-shaders 핵심 3종(3D Dissolve · 3D Shockwave · Force Field)을
 * Three.js WebGL GLSL(ShaderMaterial)로 경량 포팅한 제로-GC 풀링 VFX 엔진.
 *
 * 모바일 60fps 원칙:
 *  - 모든 메시·지오메트리·머티리얼은 초기화 시 1회 생성 후 풀에서 재사용 (런타임 new/dispose 0건)
 *  - 비활성 슬롯은 visible = false로 드로우콜 0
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
  /* 세로로 길쭉한 영혼·도포 실루엣 마스크 */
  float radial = length(vec2(centered.x * 1.25, centered.y * 0.92));
  if (radial > 1.0) discard;
  float n = fbm(vUv * 5.2 + vec2(uSeed, -uProgress * 2.2));
  /* 위쪽으로 타오르며 흩어지는 디졸브 임계값 */
  float dissolve = n * 0.72 + (1.0 - vUv.y) * 0.28;
  float cut = uProgress * 1.15;
  if (dissolve < cut) discard;

  float edge = 1.0 - smoothstep(cut, cut + uEdgeWidth, dissolve);
  float softMask = (1.0 - smoothstep(0.28, 1.0, radial));
  vec3 col = mix(uBodyCol, uEdgeCol * 1.55, edge);
  float alpha = softMask * (1.0 - smoothstep(0.75, 1.0, uProgress)) * (0.68 + 0.32 * edge);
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

  /* 중심에서 바깥으로 퍼지는 이중 파동 링 + 잔파 */
  float crest = exp(-pow((r - 0.84) / 0.11, 2.0));
  float inner = exp(-pow((r - 0.62) / 0.14, 2.0)) * 0.48;
  float ripple = (0.5 + 0.5 * sin(r * 34.0 - uProgress * 16.0)) * smoothstep(0.25, 0.85, r) * 0.24;
  float fade = (1.0 - uProgress) * (1.0 - uProgress * 0.45);
  float intensity = (crest + inner + ripple) * fade;
  if (intensity < 0.015) discard;

  vec3 col = mix(uColor, uCoreColor, clamp(crest * 0.95, 0.0, 1.0)) * (0.92 + crest * 0.45);
  gl_FragColor = vec4(col, clamp(intensity * 0.72, 0.0, 0.76));
}
`;

/* ---------- 3. Force Field (청동 거울 보호막 · 보스 기합 결계) ---------- */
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

  /* 조선 창살·부적 느낌의 흐르는 격자 문양 */
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float bandY = sin(vLocalPos.y * 14.0 - uTime * 3.0);
  float bandA = sin(ang * 8.0 + vLocalPos.y * 3.6 - uTime * 1.2);
  float lattice = smoothstep(0.68, 0.96, abs(bandY * bandA));

  /* v2.39 광학 편광 간섭 무늬 (adapted from gokayfem/glsl-studies optics/06_stress_fringes, MIT) */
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

/* ---------- 4. Dry-Brush Bristle Slash (adapted from gokayfem/glsl-studies print/10_dry_brush_bristle_skips, MIT) ---------- */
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
  return mix(mix(dbHash(i), dbHash(i + vec2(1.0, 0.0)), f.x), mix(dbHash(i + vec2(0.0, 1.0)), dbHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float u = vUv.x;
  float v = vUv.y * 2.0 - 1.0;
  float taper = smoothstep(0.0, 0.20, u) * (1.0 - smoothstep(0.74, 1.0, u));
  float widthEnv = max(0.06, taper * (1.0 - 0.30 * uProgress));
  float distV = abs(v) / widthEnv;
  if (distV > 1.2) discard;
  /* 갈필 붓털 다중 결 + 한지 치아(paper tooth) 스킵 (모든 smoothstep lo < hi 준수) */
  float bristles = 0.50 + 0.50 * sin(v * 28.0 + dbNoise(vec2(u * 6.0 + uSeed, v * 4.0)) * 4.2);
  float fineHair = 0.50 + 0.50 * sin(v * 52.0 - u * 5.0 + uSeed);
  float tooth = dbNoise(vec2(u * 20.0 + uSeed, v * 11.0));
  float loT = clamp(0.24 + 0.30 * (1.0 - u) + 0.32 * uProgress, 0.16, 0.80);
  float drySkip = smoothstep(loT, loT + 0.18, bristles * 0.58 + fineHair * 0.18 + tooth * 0.42);
  float core = (1.0 - smoothstep(0.12, 0.88, distV)) * drySkip;
  float rim = (1.0 - smoothstep(0.58, 1.14, distV)) * smoothstep(0.36, 0.72, distV) * drySkip;
  float tipGlow = smoothstep(0.64, 0.98, u) * core;
  float fade = (1.0 - smoothstep(0.48, 1.0, uProgress));
  float centerStreak = (1.0 - smoothstep(0.0, 0.28, distV)) * smoothstep(0.18, 0.90, u) * drySkip;
  vec3 col = mix(uInkCol * 0.55, uEdgeCol * 1.75, clamp(rim * 1.45 + tipGlow * 0.85 + centerStreak * 0.65, 0.0, 1.0));
  float alpha = clamp((core * 0.94 + rim * 0.92 + centerStreak * 0.45) * fade, 0.0, 0.98);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 5. Watercolor Pigment-Edge Ink Bloom (adapted from gokayfem/glsl-studies print/07_watercolor_pigment & 08_backrun_bloom, MIT) ---------- */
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
  return mix(mix(ibHash(i), ibHash(i + vec2(1.0, 0.0)), f.x), mix(ibHash(i + vec2(0.0, 1.0)), ibHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float ang = atan(p.y, p.x);
  float warp = (ibNoise(p * 3.2 + uSeed) - 0.5) * 0.26 + (ibNoise(vec2(ang * 2.4, uSeed)) - 0.5) * 0.14;
  float r = length(p) + warp;
  float edgeR = mix(0.32, 0.92, 1.0 - pow(1.0 - clamp(uProgress * 2.4, 0.0, 1.0), 2.0));
  if (r > edgeR + 0.06) discard;
  float inside = 1.0 - smoothstep(edgeR - 0.12, edgeR + 0.04, r);
  float pigmentRing = smoothstep(edgeR - 0.24, edgeR - 0.03, r) * inside;
  float backrun = ibNoise(p * 5.8 - uSeed) * 0.35;
  float fade = 1.0 - smoothstep(0.68, 1.0, uProgress);
  vec3 col = mix(uInkCol * (0.78 + backrun), uRimCol * 1.25, pigmentRing * 0.90);
  float alpha = clamp((inside * 0.48 + pigmentRing * 0.55) * fade, 0.0, 0.92);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 6. Draining Vortex Funnel (adapted from gokayfem/glsl-studies liquids/11_draining_vortex_funnel, MIT) ---------- */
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

/* ---------- 7. Radial Ground Fracture & Crater (adapted from gokayfem/glsl-studies sculpt/03_crater & 15_fracture, MIT) ---------- */
const CRACK_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uCrackCol;
uniform vec3 uGlowCol;
varying vec2 vUv;
float crHash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float spokes = 8.0;
  float sector = floor((ang + 3.14159) / (6.28318 / spokes));
  float jitter = (crHash(sector + uSeed) - 0.5) * 0.24;
  float bend = sin(r * 13.0 + sector * 2.3 + uSeed) * 0.10;
  float localA = fract((ang + 3.14159) / (6.28318 / spokes) + jitter + bend) - 0.5;
  float halfW = max(0.032, 0.16 * (1.0 - r * 0.48));
  float crackCore = (1.0 - smoothstep(0.014, halfW * 0.58, abs(localA))) * (1.0 - smoothstep(0.20, 0.98, r)) * smoothstep(0.04, 0.14, r);
  float crackGlow = (1.0 - smoothstep(halfW * 0.45, halfW * 1.45, abs(localA))) * (1.0 - smoothstep(0.18, 0.96, r)) * smoothstep(0.04, 0.14, r);
  float craterCore = (1.0 - smoothstep(0.08, 0.24, r)) * 0.72;
  float craterRim = (1.0 - smoothstep(0.0, 0.12, abs(r - 0.36))) * 0.65;
  float reveal = smoothstep(max(0.0, r - 0.10), r + 0.12, clamp(uProgress * 5.5 + 0.18, 0.0, 1.25));
  float fade = 1.0 - smoothstep(0.62, 1.0, uProgress);
  float hot = 1.0 - smoothstep(0.0, 0.78, uProgress);
  vec3 col = mix(uCrackCol, uGlowCol * 1.55, clamp((crackGlow * 0.85 + craterRim * 0.95) * (0.35 + 0.65 * hot) - crackCore * 0.45, 0.0, 1.0));
  float alpha = clamp((crackCore * 0.96 + crackGlow * 0.65 + craterCore + craterRim * 0.72) * reveal * fade, 0.0, 0.96);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- 8. Capillary Water Wave Packet (adapted from gokayfem/glsl-studies liquids/02_expanding_capillary_wave_packet, MIT) ---------- */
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

/* ---------- 9. Pancake Frost Plate (adapted from gokayfem/glsl-studies ice/06_pancake_ice_with_raised_rims, MIT) ---------- */
const FROST_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uIceCol;
uniform vec3 uRimCol;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float ang = atan(p.y, p.x);
  float hex = cos(mod(ang + uSeed, 1.0472) - 0.5236);
  float r = length(p) / max(0.75, hex * 0.92 + 0.14);
  float edge = mix(0.32, 0.94, 1.0 - pow(1.0 - clamp(uProgress * 3.0, 0.0, 1.0), 2.2));
  if (r > edge + 0.05) discard;
  float inside = 1.0 - smoothstep(edge - 0.08, edge + 0.03, r);
  float raisedRim = smoothstep(edge - 0.18, edge - 0.02, r) * inside;
  float glint = pow(max(0.0, sin(p.x * 16.0 + p.y * 14.0 + uSeed) * cos(p.x * 12.0 - p.y * 18.0)), 3.0) * 0.45;
  float fade = 1.0 - smoothstep(0.65, 1.0, uProgress);
  vec3 col = mix(uIceCol, uRimCol * 1.38, clamp(raisedRim * 0.85 + glint, 0.0, 1.0));
  float alpha = clamp((inside * 0.38 + raisedRim * 0.60 + glint * 0.25) * fade, 0.0, 0.94);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export class SimanShaderFx3D {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const isHigh = opts.quality === 'high';
    this.group = new THREE.Group();
    this.group.name = 'simanShaderFx3D';
    scene.add(this.group);

    /* 1) 3D Dissolve 풀 (8슬롯) */
    const disCap = isHigh ? 8 : 5;
    this._disGeo = new THREE.PlaneGeometry(1.15, 1.75);
    this._dissolves = [];
    for (let i = 0; i < disCap; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: DISSOLVE_VERT,
        fragmentShader: DISSOLVE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uProgress: { value: 0 },
          uSeed: { value: 1 },
          uEdgeWidth: { value: 0.16 },
          uBodyCol: { value: new THREE.Color(0x1e1a18) },
          uEdgeCol: { value: new THREE.Color(0xff9442) },
        }
      });
      const mesh = new THREE.Mesh(this._disGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._dissolves.push({ active: false, age: 0, dur: 0.55, rise: 0.9, mesh, mat });
    }

    /* 2) 3D Shockwave 풀 (6슬롯) */
    const shCap = isHigh ? 6 : 4;
    this._shockGeo = new THREE.PlaneGeometry(2, 2);
    this._shockGeo.rotateX(-Math.PI * 0.5);
    this._shocks = [];
    for (let i = 0; i < shCap; i++) {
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
          uCoreColor: { value: new THREE.Color(0xfffbe0) },
        }
      });
      const mesh = new THREE.Mesh(this._shockGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._shocks.push({ active: false, age: 0, dur: 0.45, r0: 0.8, r1: 5.5, mesh, mat });
    }

    /* 3) Force Field — 영웅 청동 거울 상시 보호막 + 보스/갑옷 펄스 풀(3슬롯) */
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
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.72 },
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
    /* 4) Dry-Brush Slash 풀 (6슬롯) */
    this._brushGeo = new THREE.PlaneGeometry(1, 1);
    this._brushGeo.rotateX(-Math.PI * 0.5);
    this._brushes = [];
    for (let i = 0; i < (isHigh ? 6 : 4); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: DRY_BRUSH_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 },
          uInkCol: { value: new THREE.Color(0x14181e) },
          uEdgeCol: { value: new THREE.Color(0xffd26a) }
        }
      });
      const mesh = new THREE.Mesh(this._brushGeo, mat);
      mesh.visible = false; mesh.renderOrder = 12; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._brushes.push({ active: false, age: 0, dur: 0.34, mesh, mat });
    }

    /* 5) Watercolor Ink Bloom 풀 (8슬롯) */
    this._bloomGeo = new THREE.PlaneGeometry(2, 2);
    this._bloomGeo.rotateX(-Math.PI * 0.5);
    this._blooms = [];
    for (let i = 0; i < (isHigh ? 8 : 5); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT,
        fragmentShader: INK_BLOOM_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 },
          uInkCol: { value: new THREE.Color(0x16121a) },
          uRimCol: { value: new THREE.Color(0x6b3a8c) }
        }
      });
      const mesh = new THREE.Mesh(this._bloomGeo, mat);
      mesh.visible = false; mesh.renderOrder = 4; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._blooms.push({ active: false, age: 0, dur: 2.2, mesh, mat });
    }

    /* 6) Draining Vortex Funnel 풀 (2슬롯) */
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
    /* 7) Radial Ground Crack 풀 (4슬롯) */
    this._crackGeo = new THREE.PlaneGeometry(2, 2);
    this._crackGeo.rotateX(-Math.PI * 0.5);
    this._cracks = [];
    for (let i = 0; i < (isHigh ? 4 : 3); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT, fragmentShader: CRACK_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uSeed: { value: 0 }, uCrackCol: { value: new THREE.Color(0x1a0c0e) }, uGlowCol: { value: new THREE.Color(0xff5a38) } }
      });
      const mesh = new THREE.Mesh(this._crackGeo, mat);
      mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._cracks.push({ active: false, age: 0, dur: 1.4, mesh, mat });
    }

    /* 8) Capillary Water Ripple 풀 (6슬롯) */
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
      this._ripples.push({ active: false, age: 0, dur: 0.65, mesh, mat });
    }

    /* 9) Pancake Frost Plate 풀 (4슬롯) */
    this._frostGeo = new THREE.PlaneGeometry(2, 2);
    this._frostGeo.rotateX(-Math.PI * 0.5);
    this._frosts = [];
    for (let i = 0; i < (isHigh ? 4 : 3); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_VERT, fragmentShader: FROST_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: { uProgress: { value: 0 }, uSeed: { value: 0 }, uIceCol: { value: new THREE.Color(0x72c8ec) }, uRimCol: { value: new THREE.Color(0xeaf8ff) } }
      });
      const mesh = new THREE.Mesh(this._frostGeo, mat);
      mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._frosts.push({ active: false, age: 0, dur: 1.8, mesh, mat });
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
    slot.dur = opts.dur || 0.52;
    slot.rise = opts.rise != null ? opts.rise : 0.85;
    const sc = opts.scale || 1.0;
    slot.mesh.position.set(x, 0.85 * sc, z);
    slot.mesh.scale.set(sc, sc, sc);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uBodyCol.value.setHex(opts.bodyHex != null ? opts.bodyHex : 0x101c22);
    u.uEdgeCol.value.setHex(opts.edgeHex != null ? opts.edgeHex : 0xff9a44);
  }

  /** 자세 붕괴·패링·참(O) 발동 시 3D 원형 충격파 */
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
    slot.r1 = opts.r1 != null ? opts.r1 : 5.6;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.16, z);
    slot.mesh.scale.setScalar(slot.r0);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : 0xffd258);
    u.uCoreColor.value.setHex(opts.coreHex != null ? opts.coreHex : 0xfffce4);
  }

  /** 청동 거울 보호막 위치·활성화 동기화 (타격 방어 시 hitPulse=1) */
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

  /** 보스 기합 방어·갑옷 파훼 순간 영력 결계 돔 펄스 */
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
    u.uRimColor.value.setHex(opts.rimHex != null ? opts.rimHex : 0xffcc6e);
    u.uOpacity.value = 0.78;
    u.uPulse.value = 1.0;
  }

  /** v2.35 갈필(乾筆) 붓결 3D 일섬 검기 리본 */
  spawnDryBrushSlash(x0, z0, x1, z1, opts = {}) {
    if (!this._brushes || !this._brushes.length) return;
    let slot = null;
    for (let i = 0; i < this._brushes.length; i++) {
      if (!this._brushes[i].active) { slot = this._brushes[i]; break; }
    }
    if (!slot) slot = this._brushes[0];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.max(0.8, Math.hypot(dx, dz));
    const ang = Math.atan2(dz, dx);
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 0.34;
    slot.mesh.position.set((x0 + x1) * 0.5, opts.y != null ? opts.y : 0.44, (z0 + z1) * 0.5);
    slot.mesh.rotation.set(0, -ang, 0);
    slot.mesh.scale.set(len * 1.06, 1, opts.width || 1.65);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 60;
    u.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x12161c);
    u.uEdgeCol.value.setHex(opts.edgeHex != null ? opts.edgeHex : 0xffd26a);
  }

  /** v2.35 먹물 가장자리 안료 응집 3D 웅덩이/번짐 */
  spawnInkBloom(x, z, opts = {}) {
    if (!this._blooms || !this._blooms.length) return;
    let slot = null;
    for (let i = 0; i < this._blooms.length; i++) {
      if (!this._blooms[i].active) { slot = this._blooms[i]; break; }
    }
    if (!slot) slot = this._blooms[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 2.2;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.16, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(opts.r || 2.3);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 80;
    u.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x16121c);
    u.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0x7c48a8);
  }

  /** v2.35 흑월 흡인 / 기모으기 3D 소용돌이 깔때기 */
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

  /** v2.36 방사형 3D 지면 균열/분화구 */
  spawnGroundCrack(x, z, opts = {}) {
    if (!this._cracks || !this._cracks.length) return;
    let slot = null;
    for (let i = 0; i < this._cracks.length; i++) {
      if (!this._cracks[i].active) { slot = this._cracks[i]; break; }
    }
    if (!slot) slot = this._cracks[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 1.45;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.16, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(opts.r || 3.8);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uCrackCol.value.setHex(opts.crackHex != null ? opts.crackHex : 0x1a0c0e);
    u.uGlowCol.value.setHex(opts.glowHex != null ? opts.glowHex : 0xff5a38);
  }

  /** v2.36 강물 모세관 간섭 물결 파동 3D 링 */
  spawnWaterRipple(x, z, opts = {}) {
    if (!this._ripples || !this._ripples.length) return;
    let slot = null;
    for (let i = 0; i < this._ripples.length; i++) {
      if (!this._ripples[i].active) { slot = this._ripples[i]; break; }
    }
    if (!slot) slot = this._ripples[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 0.65;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.18, z);
    slot.mesh.scale.setScalar(opts.r || 2.8);
    slot.mesh.visible = true;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uCol.value.setHex(opts.colorHex != null ? opts.colorHex : 0x7ee2f4);
  }

  /** v2.36 3D 서리 결정 빙판 */
  spawnFrostPlate(x, z, opts = {}) {
    if (!this._frosts || !this._frosts.length) return;
    let slot = null;
    for (let i = 0; i < this._frosts.length; i++) {
      if (!this._frosts[i].active) { slot = this._frosts[i]; break; }
    }
    if (!slot) slot = this._frosts[0];
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 1.75;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.17, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(opts.r || 2.9);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uIceCol.value.setHex(opts.iceHex != null ? opts.iceHex : 0x72c8ec);
    u.uRimCol.value.setHex(opts.rimHex != null ? opts.rimHex : 0xeaf8ff);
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
      b.mat.uniforms.uOpacity.value = 0.78 * (1 - p);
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
    if (this._vortexGeo) this._vortexGeo.dispose();
    (this._brushes || []).forEach((s) => s.mat.dispose());
    (this._blooms || []).forEach((s) => s.mat.dispose());
    (this._vortexes || []).forEach((s) => s.mat.dispose());
    if (this._crackGeo) this._crackGeo.dispose();
    if (this._rippleGeo) this._rippleGeo.dispose();
    if (this._frostGeo) this._frostGeo.dispose();
    (this._cracks || []).forEach((s) => s.mat.dispose());
    (this._ripples || []).forEach((s) => s.mat.dispose());
    (this._frosts || []).forEach((s) => s.mat.dispose());
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
