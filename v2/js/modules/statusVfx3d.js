import * as THREE from 'three';

const STATUS_BASE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STATUS_FIRE_BASE_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float n = fbm(vec2(ang * 2.5 + uTime * 0.7, r * 4.5 - uTime * 1.9));
  float ring = (1.0 - smoothstep(0.56, 0.96, r + (n - 0.5) * 0.28)) * smoothstep(0.18, 0.44, r);
  float ember = smoothstep(0.32, 0.82, n) * ring;
  vec3 inkCol = vec3(0.08, 0.03, 0.02);
  vec3 cinCol = vec3(0.84, 0.25, 0.08);
  vec3 goldCol = vec3(1.00, 0.82, 0.44);
  vec3 col = mix(inkCol, cinCol, smoothstep(0.15, 0.62, n));
  col = mix(col, goldCol, smoothstep(0.68, 0.92, n) * 0.75);
  float a = (ring * 0.52 + ember * 0.55) * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(col, a);
}
`;

const STATUS_FIRE_SHELL_VERT = /* glsl */`
uniform float uTime;
uniform float uTwist;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec3 p = position;
  float h = clamp(uv.y, 0.0, 1.0);
  float ang = atan(p.z, p.x);
  float wave = sin(ang * 4.0 + h * 5.2 - uTime * 4.6) * 0.085
             + cos(ang * 7.0 - h * 3.8 - uTime * 6.1) * 0.045;
  float flare = mix(1.06, 0.78, h) + wave * smoothstep(0.05, 0.85, h);
  float rot = h * uTwist + uTime * (uTwist * 0.65);
  float c = cos(rot), s = sin(rot);
  vec2 xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c) * flare;
  p.x = xz.x;
  p.z = xz.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const STATUS_FIRE_SHELL_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
uniform vec3 uOuterCol;
uniform vec3 uCoreCol;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(3.1, 5.7);
    a *= 0.5;
  }
  return s;
}

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec2 flow = vec2(vUv.x * 6.0 + sin(h * 4.5 - uTime * 2.4) * 0.35, h * 3.8 - uTime * 2.6);
  float n = fbm(flow);
  float n2 = fbm(flow * 1.9 + vec2(2.4, -uTime * 1.8));
  float tongue = n * 0.68 + n2 * 0.32;
  float mask = smoothstep(0.18 + h * 0.68, 0.52 + h * 0.44, tongue)
             * smoothstep(0.0, 0.14, h)
             * (1.0 - smoothstep(0.72, 1.0, h));
  float rim = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.45);
  vec3 soot = vec3(0.07, 0.03, 0.03);
  vec3 col = mix(soot, uOuterCol, smoothstep(0.22, 0.56, tongue));
  col = mix(col, uCoreCol, smoothstep(0.58, 0.88, tongue) * (1.0 - h * 0.35) + rim * 0.25);
  float a = mask * (0.62 + rim * 0.48) * uOpacity;
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
}
`;

const STATUS_POISON_BASE_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.05 + vec2(4.2, 7.1);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float swirl = fbm(vec2(ang * 2.0 - uTime * 0.45, r * 3.8 - uTime * 0.55));
  float pool = (1.0 - smoothstep(0.48, 0.95, r + (swirl - 0.5) * 0.34)) * smoothstep(0.14, 0.42, r);
  vec3 ink = vec3(0.06, 0.05, 0.10);
  vec3 violet = vec3(0.36, 0.16, 0.56);
  vec3 jade = vec3(0.22, 0.72, 0.44);
  vec3 col = mix(ink, violet, smoothstep(0.25, 0.62, swirl));
  col = mix(col, jade, smoothstep(0.64, 0.88, swirl) * 0.72);
  float a = pool * (0.45 + 0.55 * swirl) * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(col, a);
}
`;

const STATUS_POISON_MIST_VERT = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec3 p = position;
  float h = clamp(uv.y, 0.0, 1.0);
  float ang = atan(p.z, p.x);
  float sway = sin(ang * 3.0 + h * 4.0 - uTime * 2.1) * 0.075
             + cos(ang * 5.0 - h * 2.5 + uTime * 1.6) * 0.035;
  float rad = mix(0.94, 1.12, h) + sway * h;
  float rot = -h * 0.9 - uTime * 0.55;
  float c = cos(rot), s = sin(rot);
  vec2 xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c) * rad;
  p.x = xz.x;
  p.z = xz.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const STATUS_POISON_MIST_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.02 + vec2(2.7, 6.3);
    a *= 0.5;
  }
  return s;
}

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec2 uv = vec2(vUv.x * 5.0 - uTime * 0.35, h * 3.0 - uTime * 1.15);
  float n = fbm(uv);
  float wisp = smoothstep(0.32 + h * 0.36, 0.72 + h * 0.22, n)
             * smoothstep(0.0, 0.18, h)
             * (1.0 - smoothstep(0.65, 1.0, h));
  float rim = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
  vec3 ink = vec3(0.07, 0.06, 0.12);
  vec3 violet = vec3(0.42, 0.20, 0.66);
  vec3 venom = vec3(0.26, 0.80, 0.48);
  vec3 col = mix(ink, violet, smoothstep(0.28, 0.60, n));
  col = mix(col, venom, smoothstep(0.62, 0.86, n) * 0.78 + rim * 0.28);
  float a = wisp * (0.45 + rim * 0.75) * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(col, a);
}
`;

const STATUS_FROST_BASE_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float rays = abs(sin(ang * 6.0 + vnoise(d * 4.5) * 1.4));
  float crack = smoothstep(0.86, 0.99, rays) * (1.0 - smoothstep(0.18, 0.95, r));
  float rim = (1.0 - smoothstep(0.60, 0.94, r)) * smoothstep(0.28, 0.68, r);
  float shimmer = 0.88 + 0.12 * sin(uTime * 2.2 + ang * 3.0);
  vec3 deepIce = vec3(0.10, 0.24, 0.36);
  vec3 frost = vec3(0.76, 0.92, 1.00);
  vec3 col = mix(deepIce, frost, clamp(crack * 0.85 + rim * 0.35, 0.0, 1.0)) * shimmer;
  float a = (rim * 0.42 + crack * 0.55) * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(col, a);
}
`;

const STATUS_FROST_VERT = /* glsl */`
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const STATUS_FROST_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalPos;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewDir);
  float ndv = abs(dot(N, V));
  float fresnel = pow(1.0 - ndv, 2.2);
  float vein = abs(sin((vLocalPos.x * 9.0 + vLocalPos.y * 7.5) + vnoise(vLocalPos.xz * 6.0) * 3.0));
  float fracture = smoothstep(0.84, 0.98, vein);
  float glint = pow(max(0.0, dot(reflect(-V, N), normalize(vec3(0.35, 0.85, 0.42)))), 14.0)
              * (0.75 + 0.25 * sin(uTime * 2.4 + vLocalPos.y * 5.0));
  vec3 abyssIce = vec3(0.09, 0.22, 0.34);
  vec3 glacial = vec3(0.46, 0.78, 0.94);
  vec3 hoar = vec3(0.88, 0.97, 1.00);
  float hFade = smoothstep(0.0, 0.16, vLocalPos.y);
  vec3 col = mix(abyssIce, glacial, clamp(fresnel * 0.85 + vLocalPos.y * 0.35, 0.0, 1.0));
  col = mix(col, hoar, clamp(fracture * 0.55 + fresnel * 0.45 + glint * 0.9, 0.0, 1.0));
  float a = clamp(0.28 + fresnel * 0.58 + fracture * 0.22 + glint * 0.25, 0.0, 0.92) * hFade * uOpacity;
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
}
`;

function isReducedMotion() {
  try {
    return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (_) {
    return false;
  }
}

function buildCrystalSpireGeo(radiusBottom, height, sides) {
  const geo = new THREE.CylinderGeometry(0.02, radiusBottom, height, sides, 3, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const yn = (vy + height * 0.5) / height;
    const ang = Math.atan2(vz, vx);
    const facet = 1.0 + 0.16 * Math.cos(ang * 3.0 + yn * 2.1);
    const profile = yn > 0.78 ? (1.0 - (yn - 0.78) * 3.6) : (yn < 0.18 ? 1.15 : 0.96);
    const s = Math.max(0.04, facet * profile);
    pos.setXYZ(i, vx * s, yn * height, vz * s);
  }
  geo.computeVertexNormals();
  geo.userData.sharedGeom = true;
  return geo;
}

let _sharedTime = 0;
let _lastFrameMark = -1;
let _iceAssets = null;
let _fireAssets = null;
let _poisonAssets = null;

function getIceAssets() {
  if (_iceAssets) return _iceAssets;
  const baseGeo = new THREE.PlaneGeometry(2.0, 2.0);
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.userData.sharedGeom = true;

  const mainSpireGeo = buildCrystalSpireGeo(0.32, 0.96, 6);
  const sideSpireGeo = buildCrystalSpireGeo(0.18, 0.68, 5);
  const edgeGeo = new THREE.EdgesGeometry(mainSpireGeo, 24);
  edgeGeo.userData.sharedGeom = true;

  const baseMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.82 } },
    vertexShader: STATUS_BASE_VERT,
    fragmentShader: STATUS_FROST_BASE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  const spireMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.88 } },
    vertexShader: STATUS_FROST_VERT,
    fragmentShader: STATUS_FROST_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xdcf6ff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  baseMat.userData = { sharedMat: true };
  spireMat.userData = { sharedMat: true };
  edgeMat.userData = { sharedMat: true };
  _iceAssets = { baseGeo, mainSpireGeo, sideSpireGeo, edgeGeo, baseMat, spireMat, edgeMat };
  return _iceAssets;
}

function getFireAssets() {
  if (_fireAssets) return _fireAssets;
  const baseGeo = new THREE.PlaneGeometry(1.85, 1.85);
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.userData.sharedGeom = true;

  const outerShroudGeo = new THREE.CylinderGeometry(0.42, 0.58, 1.06, 18, 8, true);
  outerShroudGeo.translate(0, 0.53, 0);
  outerShroudGeo.userData.sharedGeom = true;

  const innerShroudGeo = new THREE.CylinderGeometry(0.28, 0.42, 0.86, 14, 6, true);
  innerShroudGeo.translate(0, 0.43, 0);
  innerShroudGeo.userData.sharedGeom = true;

  const sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
  sparkGeo.userData.sharedGeom = true;

  const baseMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.85 } },
    vertexShader: STATUS_BASE_VERT,
    fragmentShader: STATUS_FIRE_BASE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  const outerMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTwist: { value: 1.15 },
      uOpacity: { value: 0.82 },
      uOuterCol: { value: new THREE.Color(0xc83a14) },
      uCoreCol: { value: new THREE.Color(0xf6b952) }
    },
    vertexShader: STATUS_FIRE_SHELL_VERT,
    fragmentShader: STATUS_FIRE_SHELL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const coreMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTwist: { value: -1.45 },
      uOpacity: { value: 0.72 },
      uOuterCol: { value: new THREE.Color(0xe6641e) },
      uCoreCol: { value: new THREE.Color(0xfff0b8) }
    },
    vertexShader: STATUS_FIRE_SHELL_VERT,
    fragmentShader: STATUS_FIRE_SHELL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  baseMat.userData = { sharedMat: true };
  outerMat.userData = { sharedMat: true };
  coreMat.userData = { sharedMat: true };
  sparkMat.userData = { sharedMat: true };
  _fireAssets = { baseGeo, outerShroudGeo, innerShroudGeo, sparkGeo, baseMat, outerMat, coreMat, sparkMat };
  return _fireAssets;
}

function getPoisonAssets() {
  if (_poisonAssets) return _poisonAssets;
  const baseGeo = new THREE.PlaneGeometry(1.92, 1.92);
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.userData.sharedGeom = true;

  const mistGeo = new THREE.CylinderGeometry(0.52, 0.62, 0.96, 18, 6, true);
  mistGeo.translate(0, 0.48, 0);
  mistGeo.userData.sharedGeom = true;

  const sporeGeo = new THREE.IcosahedronGeometry(0.065, 0);
  sporeGeo.userData.sharedGeom = true;

  const baseMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.78 } },
    vertexShader: STATUS_BASE_VERT,
    fragmentShader: STATUS_POISON_BASE_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false
  });
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.68 } },
    vertexShader: STATUS_POISON_MIST_VERT,
    fragmentShader: STATUS_POISON_MIST_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const sporeMat = new THREE.MeshBasicMaterial({
    color: 0x4ad682,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  baseMat.userData = { sharedMat: true };
  mistMat.userData = { sharedMat: true };
  sporeMat.userData = { sharedMat: true };
  _poisonAssets = { baseGeo, mistGeo, sporeGeo, baseMat, mistMat, sporeMat };
  return _poisonAssets;
}

function monsterVfxDims(group, H) {
  const wh = (group.userData && group.userData.worldH) || (H && H.species === 'boss' ? 3.8 : 2.1);
  const sc = (H && H.scale) || 1;
  const sp = (H && H.species) || '';
  const radBase = sp === 'boss' ? 2.05 : (sp === 'heavy' || sp === 'brute' || sp === 'stone' ? 1.55 : (sp === 'imp' ? 0.92 : 1.22));
  return { r: Math.max(0.85, radBase * sc), h: Math.max(1.45, wh * 1.12) };
}

function ensureIceCage(group, H) {
  if (group.userData.iceCage) return group.userData.iceCage;
  const A = getIceAssets();
  const cage = new THREE.Group();
  cage.name = 'iceCage3d';

  const base = new THREE.Mesh(A.baseGeo, A.baseMat);
  base.position.y = 0.04;
  base.renderOrder = 5;
  cage.add(base);

  const centerSpire = new THREE.Mesh(A.mainSpireGeo, A.spireMat);
  centerSpire.scale.set(1.38, 1.0, 1.38);
  centerSpire.renderOrder = 6;
  cage.add(centerSpire);

  const edges = new THREE.LineSegments(A.edgeGeo, A.edgeMat);
  edges.scale.copy(centerSpire.scale);
  edges.renderOrder = 7;
  cage.add(edges);

  const layouts = [
    { a: 0.15, r: 0.44, tz: -0.30, sx: 0.95, sy: 0.88 },
    { a: 1.22, r: 0.48, tz: -0.42, sx: 0.82, sy: 0.72 },
    { a: 2.28, r: 0.42, tz: -0.26, sx: 1.05, sy: 0.94 },
    { a: 3.35, r: 0.50, tz: -0.44, sx: 0.78, sy: 0.68 },
    { a: 4.38, r: 0.45, tz: -0.32, sx: 0.92, sy: 0.84 },
    { a: 5.42, r: 0.46, tz: -0.38, sx: 0.86, sy: 0.76 }
  ];
  for (let i = 0; i < layouts.length; i++) {
    const L = layouts[i];
    const sh = new THREE.Mesh(A.sideSpireGeo, A.spireMat);
    sh.position.set(Math.cos(L.a) * L.r, 0.0, Math.sin(L.a) * L.r);
    sh.rotation.y = -L.a;
    sh.rotation.z = L.tz;
    sh.scale.set(L.sx, L.sy, L.sx);
    sh.renderOrder = 6;
    cage.add(sh);
  }

  const d = monsterVfxDims(group, H);
  cage.userData.baseScale = { x: d.r, y: d.h * 1.04, z: d.r };
  cage.scale.set(d.r, d.h * 1.04, d.r);
  cage.visible = false;
  group.add(cage);
  group.userData.iceCage = cage;
  return cage;
}

function ensureFireVfx(group, H) {
  if (group.userData.fireVfx) return group.userData.fireVfx;
  const A = getFireAssets();
  const g = new THREE.Group();
  g.name = 'fireVfx3d';

  const base = new THREE.Mesh(A.baseGeo, A.baseMat);
  base.position.y = 0.04;
  base.renderOrder = 5;
  g.add(base);

  const outer = new THREE.Mesh(A.outerShroudGeo, A.outerMat);
  outer.renderOrder = 6;
  g.add(outer);

  const inner = new THREE.Mesh(A.innerShroudGeo, A.coreMat);
  inner.renderOrder = 7;
  g.add(inner);

  const sparks = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(A.sparkGeo, A.sparkMat);
    m.renderOrder = 8;
    g.add(m);
    sparks.push(m);
  }
  g.userData.sparks = sparks;

  const d = monsterVfxDims(group, H);
  g.userData.baseScale = { x: d.r * 0.96, y: d.h * 0.92, z: d.r * 0.96 };
  g.scale.set(g.userData.baseScale.x, g.userData.baseScale.y, g.userData.baseScale.z);
  g.visible = false;
  group.add(g);
  group.userData.fireVfx = g;
  return g;
}

function ensurePoisonVfx(group, H) {
  if (group.userData.poisonVfx) return group.userData.poisonVfx;
  const A = getPoisonAssets();
  const g = new THREE.Group();
  g.name = 'poisonVfx3d';

  const base = new THREE.Mesh(A.baseGeo, A.baseMat);
  base.position.y = 0.04;
  base.renderOrder = 5;
  g.add(base);

  const mist = new THREE.Mesh(A.mistGeo, A.mistMat);
  mist.renderOrder = 6;
  g.add(mist);

  const spores = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(A.sporeGeo, A.sporeMat);
    m.renderOrder = 7;
    g.add(m);
    spores.push(m);
  }
  g.userData.spores = spores;

  const d = monsterVfxDims(group, H);
  g.userData.baseScale = { x: d.r * 0.95, y: d.h * 0.88, z: d.r * 0.95 };
  g.scale.set(g.userData.baseScale.x, g.userData.baseScale.y, g.userData.baseScale.z);
  g.visible = false;
  group.add(g);
  group.userData.poisonVfx = g;
  return g;
}

export function setIceCage(group, on) {
  const H = group && group.userData && group.userData.m3d;
  if (!H) return;
  const flag = !!on;
  if (flag === !!H.iceOn) return;
  H.iceOn = flag;
  if (flag) {
    const cage = ensureIceCage(group, H);
    cage.visible = true;
    H.iceAnim = isReducedMotion() ? 1 : 0.001;
    const bs = cage.userData.baseScale || { x: 1, y: 2, z: 1 };
    if (H.iceAnim < 1) cage.scale.set(bs.x * 0.25, bs.y * 0.15, bs.z * 0.25);
    else cage.scale.set(bs.x, bs.y, bs.z);
  } else if (group.userData.iceCage) {
    group.userData.iceCage.visible = false;
    H.iceAnim = 0;
  }
}

export function setStatusVfx(group, elem) {
  const H = group && group.userData && group.userData.m3d;
  if (!H) return;
  setIceCage(group, elem === 'ice');
  const fireOn = elem === 'fire';
  const poisonOn = elem === 'poison';
  if (fireOn !== !!H.fireOn) {
    H.fireOn = fireOn;
    if (fireOn) ensureFireVfx(group, H).visible = true;
    else if (group.userData.fireVfx) group.userData.fireVfx.visible = false;
  }
  if (poisonOn !== !!H.poisonOn) {
    H.poisonOn = poisonOn;
    if (poisonOn) ensurePoisonVfx(group, H).visible = true;
    else if (group.userData.poisonVfx) group.userData.poisonVfx.visible = false;
  }
}

export function tickStatusVfx(group, H, dt, frameMark) {
  const reduced = isReducedMotion();
  if (frameMark !== _lastFrameMark) {
    _lastFrameMark = frameMark;
    if (!reduced) _sharedTime += dt;
    if (_fireAssets) {
      _fireAssets.baseMat.uniforms.uTime.value = _sharedTime;
      _fireAssets.outerMat.uniforms.uTime.value = _sharedTime;
      _fireAssets.coreMat.uniforms.uTime.value = _sharedTime;
    }
    if (_poisonAssets) {
      _poisonAssets.baseMat.uniforms.uTime.value = _sharedTime;
      _poisonAssets.mistMat.uniforms.uTime.value = _sharedTime;
    }
    if (_iceAssets) {
      _iceAssets.baseMat.uniforms.uTime.value = _sharedTime;
      _iceAssets.spireMat.uniforms.uTime.value = _sharedTime;
    }
  }

  if (H.iceOn && group.userData && group.userData.iceCage) {
    const cage = group.userData.iceCage;
    const bs = cage.userData.baseScale || { x: 1, y: 2, z: 1 };
    if (!reduced && H.iceAnim > 0 && H.iceAnim < 1) {
      H.iceAnim = Math.min(1, H.iceAnim + dt / 0.14);
      const t = H.iceAnim;
      const ease = t < 0.75 ? (t / 0.75) * 1.06 : 1.06 - ((t - 0.75) / 0.25) * 0.06;
      cage.scale.set(bs.x * (0.25 + 0.75 * ease), bs.y * (0.15 + 0.85 * ease), bs.z * (0.25 + 0.75 * ease));
    } else {
      cage.scale.set(bs.x, bs.y, bs.z);
    }
  }

  if (H.fireOn && group.userData && group.userData.fireVfx) {
    const fv = group.userData.fireVfx;
    const bs = fv.userData.baseScale || { x: 1, y: 1.8, z: 1 };
    if (!reduced) {
      fv.rotation.y += dt * 1.65;
      const pulse = 0.96 + 0.07 * Math.sin(H.t * 9.5);
      fv.scale.set(bs.x * pulse, bs.y * (0.96 + 0.08 * Math.cos(H.t * 7.8)), bs.z * pulse);
    } else {
      fv.scale.set(bs.x, bs.y, bs.z);
    }
    const sparks = fv.userData.sparks;
    if (sparks) {
      const t = reduced ? 0.45 : _sharedTime;
      for (let i = 0; i < sparks.length; i++) {
        const phase = (t * 0.95 + i * 0.173) % 1.0;
        const ang = i * 1.0472 + phase * 2.6;
        const rad = 0.34 + 0.22 * Math.sin(phase * 3.14159);
        const s = Math.sin(phase * 3.14159) * 1.15;
        sparks[i].position.set(Math.cos(ang) * rad, 0.12 + phase * 0.92, Math.sin(ang) * rad);
        sparks[i].scale.setScalar(Math.max(0.01, s));
      }
    }
  }

  if (H.poisonOn && group.userData && group.userData.poisonVfx) {
    const pv = group.userData.poisonVfx;
    const bs = pv.userData.baseScale || { x: 1, y: 1.6, z: 1 };
    if (!reduced) {
      pv.rotation.y -= dt * 0.85;
      const bob = 0.97 + 0.05 * Math.sin(H.t * 4.2);
      pv.scale.set(bs.x * bob, bs.y * (0.96 + 0.06 * Math.cos(H.t * 3.6)), bs.z * bob);
    } else {
      pv.scale.set(bs.x, bs.y, bs.z);
    }
    const spores = pv.userData.spores;
    if (spores) {
      const t = reduced ? 0.4 : _sharedTime;
      for (let i = 0; i < spores.length; i++) {
        const phase = (t * 0.55 + i * 0.167) % 1.0;
        const ang = -i * 1.0472 - phase * 1.8;
        const rad = 0.44 + 0.16 * Math.cos(phase * 4.2 + i);
        const s = Math.sin(phase * 3.14159) * 1.05;
        spores[i].position.set(Math.cos(ang) * rad, 0.10 + phase * 0.84, Math.sin(ang) * rad);
        spores[i].scale.setScalar(Math.max(0.01, s));
      }
    }
  }
}
