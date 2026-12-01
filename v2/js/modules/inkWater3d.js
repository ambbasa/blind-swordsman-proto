/**
 * v2/js/modules/inkWater3d.js
 * 심안(SIMAN) v2.47 — 10장 '뼈의 강' · 14장 '망각의 나루' 원래의 수묵 담채 흐르는 강물 셰이더 복원
 * - v0.57 원본 다중 옥타브 FBM 유속 파문 · 법선 섭동 · 프레넬 달빛 반사 · 붓번짐 강변 물거품 복원
 * - routeWorld 2차 베지어 스플라인으로 다리·나루터(stageScenery)와 1:1 정합
 * - GLSL 링크 오류(정밀도 불일치) 및 역전 smoothstep 제거로 PC·모바일 GPU 정상 렌더링
 */
import * as THREE from 'three';

const WATER_VERT = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec3 pos = position;
  float edgeMask = sin(clamp(uv.y, 0.0, 1.0) * 3.14159265);
  float swell = sin(uv.x * 3.4 - uTime * 2.2 + uv.y * 2.4) * 0.036
              + cos(uv.x * 7.2 - uTime * 3.5 - uv.y * 4.1) * 0.018;
  pos.y += swell * edgeMask;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vViewDir = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform float uFlowDir;
uniform vec2 uHeroPos;
uniform vec3 uDeepCol;
uniform vec3 uShallowCol;
uniform vec3 uFoamCol;
uniform vec3 uMoonCol;
uniform vec3 uLightDir;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vViewDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  float centerDist = abs(vUv.y - 0.5) * 2.0;

  /* 강 길이 방향(vUv.x)을 따라 흐르는 2겹 교차 유속 좌표 */
  vec2 flow1 = vec2(vUv.x * 2.4 - uTime * 0.68 * uFlowDir, vUv.y * 3.8 + uTime * 0.09);
  vec2 flow2 = vec2(vUv.x * 5.1 - uTime * 1.15 * uFlowDir, vUv.y * 6.5 - uTime * 0.15);

  float n1 = fbm(flow1);
  float n2 = fbm(flow2 + n1 * 0.65);
  float wave = mix(n1, n2, 0.55);

  float shoreNoise = (n1 - 0.5) * 0.26;
  float edgeAlpha = 1.0 - smoothstep(0.48 + shoreNoise, 1.0, centerDist);
  if (edgeAlpha < 0.02) discard;

  float eps = 0.07;
  float nx = fbm(flow1 + vec2(eps, 0.0)) - fbm(flow1 - vec2(eps, 0.0));
  float nz = fbm(flow2 + vec2(0.0, eps)) - fbm(flow2 - vec2(0.0, eps));
  vec3 N = normalize(vec3(-nx * 1.7, 1.0, -nz * 1.7));
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + V);

  /* 모바일 GPU 호환: 역전 smoothstep 대신 1.0 - smoothstep(lo, hi, x) */
  float depth = 1.0 - smoothstep(0.16, 0.95, centerDist);
  vec3 col = mix(uShallowCol, uDeepCol, depth);

  /* 수묵 담채 윤슬 + 잔물결 띠 */
  float rippleBand = smoothstep(0.50, 0.76, wave);
  col = mix(col, uShallowCol * 1.48 + vec3(0.04, 0.05, 0.04), rippleBand * 0.42);

  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
  col += uMoonCol * fresnel * 0.36;

  float spec = pow(max(dot(N, H), 0.0), 32.0);
  col += uMoonCol * spec * (0.64 + 0.44 * rippleBand);

  /* 주인공 발밑 은은한 수면 파동 */
  float hDist = length(vWorldPos.xz - uHeroPos);
  float hEnv = (1.0 - smoothstep(0.25, 3.2, hDist)) * smoothstep(0.05, 0.35, hDist);
  float hWave = pow(max(0.0, cos(hDist * 10.0 - uTime * 7.2)), 2.0) * hEnv;
  col += mix(uFoamCol, uMoonCol, 0.5) * hWave * 0.45;

  float foamBand = smoothstep(0.54, 0.80, centerDist + shoreNoise * 0.85) * (1.0 - smoothstep(0.84, 1.0, centerDist + shoreNoise * 0.55));
  float foamBreak = smoothstep(0.32, 0.70, n2);
  col = mix(col, uFoamCol, clamp(foamBand * foamBreak * 0.84, 0.0, 0.88));

  float alpha = clamp(edgeAlpha * (0.78 + 0.16 * depth), 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
}
`;

function sampleRouteSpine(routeWorld, samples) {
  const pts = routeWorld.map((p) => [p[0], p[1]]);
  function beyond(a, b) {
    const dx = a[0] - b[0], dz = a[1] - b[1];
    const d = Math.hypot(dx, dz) || 1;
    const s = 28 / d;
    return [a[0] + dx * s, a[1] + dz * s];
  }
  pts.unshift(beyond(pts[0], pts[1]));
  pts.push(beyond(pts[pts.length - 1], pts[pts.length - 2]));

  const segs = [];
  let prev = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const ctrl = pts[i];
    const next = i === pts.length - 2 ? pts[pts.length - 1] : [(ctrl[0] + pts[i + 1][0]) * 0.5, (ctrl[1] + pts[i + 1][1]) * 0.5];
    segs.push([prev, ctrl, next]);
    prev = next;
  }

  const out = [];
  const totalSegs = segs.length;
  for (let s = 0; s <= samples; s++) {
    const gt = (s / samples) * totalSegs;
    const si = Math.min(totalSegs - 1, Math.floor(gt));
    const t = Math.min(1, Math.max(0, gt - si));
    const [p0, p1, p2] = segs[si];
    const it = 1 - t;
    const x = it * it * p0[0] + 2 * it * t * p1[0] + t * t * p2[0];
    const z = it * it * p0[1] + 2 * it * t * p1[1] + t * t * p2[1];
    out.push([x, z]);
  }
  return out;
}

export function createInkRiver3D(scene, opts = {}) {
  const flowDir = Number(opts.flowDir || 1);
  const segX = opts.segX || 120;
  const segZ = opts.segZ || 6;

  const vertCount = (segX + 1) * (segZ + 1);
  const pos = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const idx = [];

  if (Array.isArray(opts.routeWorld) && opts.routeWorld.length >= 2) {
    const spine = sampleRouteSpine(opts.routeWorld, segX);
    const hw = Number(opts.halfWidth || 3.45);
    let accLen = 0;
    for (let ix = 0; ix <= segX; ix++) {
      const cur = spine[ix];
      const prev = spine[Math.max(0, ix - 1)];
      const next = spine[Math.min(segX, ix + 1)];
      if (ix > 0) accLen += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      let tx = next[0] - prev[0], tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      for (let iz = 0; iz <= segZ; iz++) {
        const vNorm = iz / segZ;
        const sideOff = (vNorm - 0.5) * 2.0 * hw;
        const vi = ix * (segZ + 1) + iz;
        pos[vi * 3] = cur[0] + nx * sideOff;
        pos[vi * 3 + 1] = 0.085;
        pos[vi * 3 + 2] = cur[1] + nz * sideOff;
        uv[vi * 2] = accLen * 0.14;
        uv[vi * 2 + 1] = vNorm;
      }
    }
  } else {
    const centerFn = opts.centerFn || ((u) => 5.5 * Math.sin(u * 0.085) + 2.0 * Math.sin(u * 0.021 + 1.3));
    const widthFn = opts.widthFn || ((u) => 2.1 + 0.7 * Math.sin(u * 0.13 + 0.6));
    const angle = Number(opts.angle || 0);
    const offset = Number(opts.offset || 0);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const halfSpan = opts.halfSpan || 46;
    for (let ix = 0; ix <= segX; ix++) {
      const uNorm = ix / segX;
      const lx = -halfSpan + uNorm * (halfSpan * 2);
      const cz = centerFn(lx) + offset;
      const hw = widthFn(lx) * 1.18;
      for (let iz = 0; iz <= segZ; iz++) {
        const vNorm = iz / segZ;
        const lz = cz + (vNorm - 0.5) * 2.0 * hw;
        const wx = lx * cosA - lz * sinA;
        const wz = lx * sinA + lz * cosA;
        const vi = ix * (segZ + 1) + iz;
        pos[vi * 3] = wx;
        pos[vi * 3 + 1] = 0.085;
        pos[vi * 3 + 2] = wz;
        uv[vi * 2] = uNorm * 10.0;
        uv[vi * 2 + 1] = vNorm;
      }
    }
  }

  for (let ix = 0; ix < segX; ix++) {
    for (let iz = 0; iz < segZ; iz++) {
      const a = ix * (segZ + 1) + iz;
      const b = (ix + 1) * (segZ + 1) + iz;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFlowDir: { value: flowDir },
      uHeroPos: { value: new THREE.Vector2(9999, 9999) },
      uDeepCol: { value: new THREE.Color(opts.deepCol ?? 0x1d3740) },
      uShallowCol: { value: new THREE.Color(opts.shallowCol ?? 0x5c848a) },
      uFoamCol: { value: new THREE.Color(opts.foamCol ?? 0xf0e7d4) },
      uMoonCol: { value: new THREE.Color(opts.moonCol ?? 0xfff0d4) },
      uLightDir: { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() },
    },
  });
  mat.userData.cardProfile = 'ground';

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ink-river-3d';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  if (scene && typeof scene.add === 'function') scene.add(mesh);

  return {
    mesh,
    material: mat,
    update(dt, heroPos) {
      mat.uniforms.uTime.value += Math.min(0.05, Number(dt || 0.016));
      if (heroPos && heroPos.x != null && heroPos.z != null) {
        mat.uniforms.uHeroPos.value.set(heroPos.x, heroPos.z);
      }
    },
    dispose() {
      if (scene && typeof scene.remove === 'function') scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
