/**
 * v2/js/modules/inkWater3d.js
 * 심안(SIMAN) v2.42 — 10장 '뼈의 강' · 14장 '망각의 나루' Voronoi Caustics 실시간 3D 강물 셰이더
 * - 2겹 교차 Voronoi 수면 물결빛 그물망(caustics) + 유속 방향 여울 스트림 + 반짝이는 달빛 윤슬
 * - routeWorld 2차 베지어 스플라인으로 다리·나루터(stageScenery)와 1:1 정합
 * - 주인공 발밑 실시간 3중 수면 파동(uHeroPos)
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
  float swell = sin(uv.x * 2.6 - uTime * 2.5 + uv.y * 3.0) * 0.036
              + cos(uv.x * 6.2 - uTime * 3.9 - uv.y * 4.5) * 0.018;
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

vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

/* Voronoi 셀 거리장: 수면 굴절 빛 그물망(Caustics) */
float voronoiCaustic(vec2 x, float t) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t + 6.2831 * o);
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
  float edge = sqrt(md2) - sqrt(md1);
  return 1.0 - smoothstep(0.015, 0.19, edge);
}

void main() {
  float centerDist = abs(vUv.y - 0.5) * 2.0;

  /* 2겹 교차 흐르는 Voronoi 수면 빛 그물망 (진짜 물결 굴절 패턴) */
  vec2 uvA = vec2(vUv.x * 1.15 - uTime * 0.95 * uFlowDir, vUv.y * 3.8 + sin(vUv.x * 1.2 - uTime) * 0.14);
  vec2 uvB = vec2(vUv.x * 1.95 - uTime * 1.50 * uFlowDir + 2.3, vUv.y * 5.8 - cos(vUv.x * 0.9 + uTime * 0.8) * 0.16);

  float c1 = voronoiCaustic(uvA, uTime * 1.8);
  float c2 = voronoiCaustic(uvB, uTime * 2.4);
  float caustics = clamp(c1 * 0.72 + c2 * 0.62 + c1 * c2 * 1.1, 0.0, 1.0);

  /* 강변 굴곡 마스크 */
  float shoreWave = sin(vUv.x * 5.0 - uTime * 1.8 * uFlowDir) * 0.06 + (c1 - 0.5) * 0.14;
  float edgeAlpha = 1.0 - smoothstep(0.62 + shoreWave, 1.0, centerDist);
  if (edgeAlpha < 0.02) discard;

  /* 수심 그라데이션 (역전 smoothstep 금지) */
  float depth = 1.0 - smoothstep(0.10, 0.92, centerDist);
  vec3 col = mix(uShallowCol * 1.55, uDeepCol * 1.35, depth);

  /* 선명한 수면 Voronoi Caustics 빛 그물망 + 여울 스트림 */
  float streamMask = 1.0 - smoothstep(0.62, 0.98, centerDist);
  vec3 causticTint = mix(vec3(0.28, 0.72, 0.94), uMoonCol, 0.45);
  col += causticTint * caustics * 0.78 * streamMask;

  /* 교차 지점 반짝이는 달빛 윤슬(glint) + 프레넬 */
  float glint = pow(clamp(c1 * c2 * 1.6, 0.0, 1.0), 1.8);
  vec3 V = normalize(vViewDir);
  float fresnel = pow(1.0 - clamp(V.y, 0.0, 1.0), 1.7);
  col += vec3(0.78, 0.94, 1.0) * (glint * 1.15 + fresnel * 0.25);

  /* 주인공 발밑 실시간 3중 수면 동심원 파동 */
  float hDist = length(vWorldPos.xz - uHeroPos);
  float hEnv = (1.0 - smoothstep(0.32, 3.8, hDist)) * smoothstep(0.06, 0.38, hDist);
  float hRing = pow(max(0.0, cos(hDist * 9.0 - uTime * 7.5)), 1.6) * hEnv;
  float hCenter = (1.0 - smoothstep(0.10, 1.45, hDist)) * 0.32;
  col = mix(col, uFoamCol * 1.35, clamp(hRing * 0.92 + hCenter, 0.0, 0.95));

  /* 강변 포말 와류 */
  float foamBand = smoothstep(0.60, 0.84, centerDist + shoreWave) * (1.0 - smoothstep(0.88, 1.0, centerDist + shoreWave * 0.5));
  float foamTex = smoothstep(0.22, 0.72, c2 + 0.35);
  col = mix(col, uFoamCol * 1.15, clamp(foamBand * foamTex * 0.92, 0.0, 0.94));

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
        pos[vi * 3 + 1] = 0.062;
        pos[vi * 3 + 2] = cur[1] + nz * sideOff;
        uv[vi * 2] = accLen * 0.22;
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
        pos[vi * 3 + 1] = 0.062;
        pos[vi * 3 + 2] = wz;
        uv[vi * 2] = uNorm * 14.0;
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
