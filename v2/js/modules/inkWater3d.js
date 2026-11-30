/**
 * v2/js/modules/inkWater3d.js
 * 심안(SIMAN) v2.40 — 10장 '뼈의 강' · 14장 '망각의 나루' 커스텀 GLSL 프로시저럴 강물 셰이더
 * - routeWorld 스플라인 지원으로 다리·나루터(stageScenery)와 1:1 정합
 * - 다중 옥타브 FBM 유속 파문 · 여울 빛줄기 · 프레넬 달빛 반사 · 강변 포말 · 주인공 발밑 실시간 수면 파동
 * - 모든 smoothstep(lo, hi, x)에서 lo < hi 준수 (모바일 GPU 호환)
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
  float swell = sin(uv.x * 2.8 - uTime * 2.4 + uv.y * 2.6) * 0.032
              + cos(uv.x * 6.4 - uTime * 3.8 - uv.y * 4.2) * 0.016;
  pos.y += swell * edgeMask;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vViewDir = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */`
precision mediump float;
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
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  float centerDist = abs(vUv.y - 0.5) * 2.0;

  /* 강 길이 방향(vUv.x)으로 흐르는 2겹 교차 유속 좌표 */
  vec2 flow1 = vec2(vUv.x * 2.2 - uTime * 0.92 * uFlowDir, vUv.y * 4.2 + uTime * 0.12);
  vec2 flow2 = vec2(vUv.x * 4.8 - uTime * 1.55 * uFlowDir, vUv.y * 7.2 - uTime * 0.18);

  float n1 = fbm(flow1);
  float n2 = fbm(flow2 + n1 * 0.65);
  float wave = mix(n1, n2, 0.55);

  float shoreNoise = (n1 - 0.5) * 0.24;
  float edgeAlpha = 1.0 - smoothstep(0.56 + shoreNoise, 1.0, centerDist);
  if (edgeAlpha < 0.02) discard;

  float eps = 0.07;
  float nx = fbm(flow1 + vec2(eps, 0.0)) - fbm(flow1 - vec2(eps, 0.0));
  float nz = fbm(flow2 + vec2(0.0, eps)) - fbm(flow2 - vec2(0.0, eps));
  vec3 N = normalize(vec3(-nx * 1.9, 1.0, -nz * 1.9));
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + V);

  /* 모바일 GPU 호환: 역전 smoothstep 대신 1.0 - smoothstep(lo, hi, x) */
  float depth = 1.0 - smoothstep(0.14, 0.94, centerDist);
  vec3 col = mix(uShallowCol * 1.25, uDeepCol * 1.35, depth);

  /* 실시간 흐르는 중앙 여울 물줄기 + 교차 수면 파문(caustics) */
  float lane1 = smoothstep(0.58, 0.94, sin(vUv.y * 18.0 + n1 * 6.0 - uTime * 0.6) * 0.5 + 0.5);
  float lane2 = smoothstep(0.54, 0.92, sin(vUv.x * 4.5 - uTime * 3.4 * uFlowDir + n2 * 5.0) * 0.5 + 0.5);
  float currentRibbon = lane1 * (0.45 + 0.55 * lane2) * (1.0 - smoothstep(0.58, 0.96, centerDist));
  float caustics = smoothstep(0.52, 0.78, wave) * smoothstep(0.44, 0.74, n2);
  vec3 highlightCol = mix(uShallowCol * 1.9, uMoonCol, 0.58);
  col = mix(col, highlightCol, clamp(currentRibbon * 0.58 + caustics * 0.48, 0.0, 0.86));

  /* 반짝이는 달빛 윤슬(sparkles) + 프레넬 */
  float sparkle = pow(max(0.0, sin(vUv.x * 11.0 - uTime * 4.2 * uFlowDir + n1 * 9.0) * cos(vUv.y * 16.0 + n2 * 8.0)), 6.0);
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.9);
  float spec = pow(max(dot(N, H), 0.0), 22.0);
  col += uMoonCol * (fresnel * 0.42 + spec * 0.85 + sparkle * 0.95);

  /* 주인공 발밑 실시간 3중 수면 동심원 파동 */
  float hDist = length(vWorldPos.xz - uHeroPos);
  float hEnv = (1.0 - smoothstep(0.35, 3.6, hDist)) * smoothstep(0.08, 0.42, hDist);
  float hRing = pow(max(0.0, cos(hDist * 9.5 - uTime * 7.2)), 1.6) * hEnv;
  float hGlow = (1.0 - smoothstep(0.15, 1.6, hDist)) * 0.28;
  col = mix(col, uFoamCol * 1.25, clamp(hRing * 0.88 + hGlow, 0.0, 0.92));

  /* 강변 붓번짐 물거품 */
  float foamBand = smoothstep(0.58, 0.82, centerDist + shoreNoise * 0.80) * (1.0 - smoothstep(0.86, 1.0, centerDist + shoreNoise * 0.50));
  float foamBreak = smoothstep(0.28, 0.66, n2);
  col = mix(col, uFoamCol, clamp(foamBand * foamBreak * 0.88, 0.0, 0.90));

  float alpha = clamp(edgeAlpha * (0.86 + 0.12 * depth + hRing * 0.14), 0.0, 0.96);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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

  /* inkchunks.js의 traceRoute() quadraticCurveTo 경로와 동일한 2차 베지어 구간 샘플링 */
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
        pos[vi * 3 + 1] = 0.058;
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
        pos[vi * 3 + 1] = 0.058;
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
      uDeepCol: { value: new THREE.Color(opts.deepCol ?? 0x102a3c) },
      uShallowCol: { value: new THREE.Color(opts.shallowCol ?? 0x2f6478) },
      uFoamCol: { value: new THREE.Color(opts.foamCol ?? 0xdceef6) },
      uMoonCol: { value: new THREE.Color(opts.moonCol ?? 0xcce8ff) },
      uLightDir: { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() },
    },
  });
  mat.userData.cardProfile = 'ground';

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ink-river-3d';
  mesh.renderOrder = 2;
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
