/* v2/js/modules/groundClutter3d.js — Wave H2/H3: 바이옴별 3D InstancedMesh 지면 식생·클러터 + 볼류메트릭 빛줄기 + 저층 안개
 * Zero-GC per frame, 3~4 draw calls total, clean GPU dispose(). */
import * as THREE from 'three';

function makeRng(seed) {
  let s = (seed | 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* 교차 3-블레이드 3D 풀숲/갈대/관목 지오메트리 (정점 색상: 어두운 뿌리 -> 선명한 잎끝) */
function makeTuftGeo(width, height, bend) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const blades = 3;
  let vIdx = 0;
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI + (b === 1 ? 0.22 : -0.15);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = -sa * 0.04 * (b - 1), oz = ca * 0.04 * (b - 1);
    const h = height * (0.82 + (b % 2) * 0.28);
    const w = width * (0.85 + (b === 0 ? 0.2 : 0));
    const lean = bend * (b % 2 === 0 ? 1 : -0.8);
    // 3-tier tapered blade: base (2 verts), mid (2 verts), tip (1 vert)
    const pts = [
      [ox - ca * w, 0.0, oz - sa * w, 0.34],
      [ox + ca * w, 0.0, oz + sa * w, 0.34],
      [ox - ca * w * 0.58 + sa * lean * 0.35, h * 0.52, oz - sa * w * 0.58 - ca * lean * 0.35, 0.78],
      [ox + ca * w * 0.58 + sa * lean * 0.35, h * 0.52, oz + sa * w * 0.58 - ca * lean * 0.35, 0.78],
      [ox + sa * lean, h, oz - ca * lean, 1.0]
    ];
    for (let i = 0; i < pts.length; i++) {
      positions.push(pts[i][0], pts[i][1], pts[i][2]);
      normals.push(0, 1, 0);
      const shade = pts[i][3];
      colors.push(shade, shade, shade);
    }
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2, vIdx + 2, vIdx + 3, vIdx + 4);
    vIdx += 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* 납작한 유기적 돌/눈더미/파편 지오메트리 */
function makePebbleGeo(rx, ry, rz) {
  const geo = new THREE.DodecahedronGeometry(1.0, 0);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = y < 0 ? y * 0.35 : y;
    pos.setXYZ(i, x * rx, (ny + 0.32) * ry, z * rz);
    const shade = 0.55 + 0.45 * Math.max(0, Math.min(1, (y + 1) * 0.5));
    cols[i * 3] = shade; cols[i * 3 + 1] = shade; cols[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/* 바람 흔들림 정점 셰이더를 MeshStandardMaterial에 안전하게 주입 */
function attachWindSway(mat, uTime, swayAmp) {
  mat.customProgramCacheKey = () => 'clutter-wind-' + swayAmp.toFixed(2);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uClutterTime = uTime;
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uClutterTime;\nuniform float uSwayAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float _hMask = clamp(position.y * 1.4, 0.0, 1.0);
          float _phase = instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.37;
          float _sway = sin(uClutterTime * 1.85 + _phase) * uSwayAmp * _hMask * _hMask;
          transformed.x += _sway;
          transformed.z += _sway * 0.55;
        #endif`);
  };
}

/* 볼류메트릭 대각선 빛줄기(God-Ray) 셰이더 메쉬 (1 드로우콜) */
function createGodRays(mode, stageId, uTime) {
  const rayColHex = mode === 2 ? 0xa8e0b8
    : (mode === 3 ? 0xc2e2ff
    : (mode === 4 ? 0x9cd8e8
    : (stageId === 16 || stageId === 12 || stageId === 13 ? 0xb4a4f8 : 0xffd28c)));
  const rayOpacity = mode === 3 ? 0.11 : (mode === 2 ? 0.14 : 0.12);
  const geo = new THREE.PlaneGeometry(5.6, 18.0, 1, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(rayColHex) },
      uOpacity: { value: rayOpacity }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        float xFade = sin(vUv.x * 3.14159265);
        xFade = xFade * xFade;
        float yFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));
        float streak = 0.72 + 0.28 * sin(vUv.x * 16.0 + uTime * 0.35);
        float a = xFade * yFade * streak * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }`
  });
  const count = 4;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'volumetric-godrays';
  mesh.renderOrder = 7;
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const placements = [
    [-8.5, 6.2, -5.5, 0.32, 1.15],
    [-1.5, 6.8, -10.5, 0.28, 1.25],
    [7.2, 6.0, -7.2, 0.34, 1.05],
    [10.2, 5.6, 2.5, 0.30, 0.95]
  ];
  for (let i = 0; i < count; i++) {
    const [x, y, z, tilt, sc] = placements[i];
    dummy.position.set(x, y, z);
    dummy.rotation.set(0.18, 0.78, tilt);
    dummy.scale.set(sc, sc, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return { mesh, geo, mat };
}

/* 외곽 지면 저층 수묵 안개 띠 (1 드로우콜) */
function createGroundMist(mode, stageId, uTime) {
  const mistHex = mode === 2 ? 0x5c806e
    : (mode === 3 ? 0xb4cee2
    : (mode === 4 ? 0x487688
    : (stageId === 16 || stageId === 13 ? 0x56487e : 0x62707a)));
  const geo = new THREE.RingGeometry(8.5, 24.0, 48, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(mistHex) },
      uOpacity: { value: mode === 3 ? 0.20 : 0.22 }
    },
    vertexShader: `
      varying vec3 vWPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec3 vWPos;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      float _mh(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float _mn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(_mh(i), _mh(i + vec2(1, 0)), f.x), mix(_mh(i + vec2(0, 1)), _mh(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float r = length(vWPos.xz);
        float ring = smoothstep(9.0, 14.5, r) * (1.0 - smoothstep(19.0, 24.0, r));
        vec2 p = vWPos.xz * 0.14 + vec2(uTime * 0.06, -uTime * 0.04);
        float n = _mn(p) * 0.65 + _mn(p * 2.1 - vec2(uTime * 0.04, 0.0)) * 0.35;
        float a = ring * smoothstep(0.30, 0.82, n) * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground-mist-veil';
  mesh.position.y = 0.38;
  mesh.renderOrder = 3;
  return { mesh, geo, mat };
}

export function createGroundClutter(stageId, plan, groundPoint, groundMode) {
  const group = new THREE.Group();
  group.name = 'ground-clutter-' + stageId;
  const rng = makeRng(stageId * 7919 + groundMode * 313 + 17);
  const uTime = { value: 0 };
  const disposables = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Collect grounded prop world positions so clutter clusters naturally around prop bases
  const propAnchors = [];
  if (plan && Array.isArray(plan.slots)) {
    for (let i = 0; i < plan.slots.length; i++) {
      const sl = plan.slots[i];
      if (!sl || sl[0] === 'skyLantern') continue;
      const pt = groundPoint(sl[1], sl[2]);
      propAnchors.push(pt);
    }
  }

  // 1) Primary 3D Foliage / Reeds / Crevice Tufts (InstancedMesh #1)
  const isForest = groundMode === 2;
  const isSnow = groundMode === 3;
  const isRiver = groundMode === 4;
  const tuftCount = isForest ? 320 : (isRiver ? 240 : (isSnow ? 180 : 210));
  const tuftW = isForest ? 0.18 : (isRiver ? 0.12 : (isSnow ? 0.10 : 0.13));
  const tuftH = isForest ? 0.68 : (isRiver ? 0.92 : (isSnow ? 0.48 : 0.42));
  const tuftGeo = makeTuftGeo(tuftW, tuftH, isForest ? 0.24 : 0.18);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  attachWindSway(tuftMat, uTime, isForest ? 0.14 : (isRiver ? 0.18 : 0.08));
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tuftMesh.name = 'clutter-tufts';
  tuftMesh.castShadow = false;
  tuftMesh.receiveShadow = true;

  const isDarkViolet = stageId === 16 || stageId === 13 || stageId === 12;
  const tuftPal = isForest
    ? [0x1c3a24, 0x264b2e, 0x162f1e, 0x305532, 0x24422a]
    : (isSnow
      ? [0x3d505e, 0x4e6474, 0x627a8c, 0x2e3e4c]
      : (isRiver
        ? [0x2c3c2a, 0x3e482e, 0x4c4834, 0x223026]
        : (isDarkViolet
          ? [0x222036, 0x2c2844, 0x1b2230, 0x263038]
          : [0x243428, 0x2e3e2e, 0x363c36, 0x202a26])));

  // Build organic clump centers (prop bases + outer perimeter pockets) so foliage grows in natural drifts, not uniform sprinkles
  const clumpCenters = [];
  for (let i = 0; i < propAnchors.length; i++) {
    clumpCenters.push(propAnchors[i]);
  }
  const extraClumps = 28;
  for (let i = 0; i < extraClumps; i++) {
    const ang = (i / extraClumps) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const d = 8.4 + rng() * 10.5;
    clumpCenters.push({ x: Math.cos(ang) * d, z: Math.sin(ang) * d });
  }

  for (let i = 0; i < tuftCount; i++) {
    const ctr = clumpCenters[i % clumpCenters.length];
    const ang = rng() * Math.PI * 2;
    const spread = (i % clumpCenters.length) < propAnchors.length ? (0.55 + rng() * 1.65) : (0.18 + rng() * 1.35);
    let x = ctr.x + Math.cos(ang) * spread;
    let z = ctr.z + Math.sin(ang) * spread;
    // Keep central combat clearing (r < 7.6m) completely free of tall tufts
    const rad = Math.hypot(x, z);
    if (rad < 7.6) {
      const push = 7.6 + rng() * 2.5;
      const pa = Math.atan2(z, x);
      x = Math.cos(pa) * push;
      z = Math.sin(pa) * push;
    }
    const sc = 0.62 + rng() * 0.88;
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
    dummy.scale.set(sc, sc * (0.72 + rng() * 0.52), sc);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(tuftPal[Math.floor(rng() * tuftPal.length)]);
    tuftMesh.setColorAt(i, col);
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  group.add(tuftMesh);
  disposables.push(tuftGeo, tuftMat);

  // 2) Secondary 3D Ground Clutter: Weathered Pebbles / Frosted Stones / Dark Masonry Rubble (InstancedMesh #2)
  const rockCount = isSnow ? 95 : 140;
  const rockGeo = makePebbleGeo(0.24, 0.11, 0.20);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.02
  });
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockMesh.name = 'clutter-rocks';
  rockMesh.castShadow = false;
  rockMesh.receiveShadow = true;

  const rockPal = isSnow
    ? [0x5a6c7c, 0x6c7e8e, 0x485a6a, 0x7c8fa0]
    : (isForest
      ? [0x2a342c, 0x383c32, 0x202a24, 0x423c30]
      : (isRiver
        ? [0x2a3034, 0x383430, 0x20282c, 0x443e38]
        : (isDarkViolet
          ? [0x242236, 0x2e2a42, 0x1c1a2c, 0x38344c]
          : [0x2c323a, 0x383e46, 0x222830, 0x44423e])));

  for (let i = 0; i < rockCount; i++) {
    let x = 0, z = 0;
    let sc = 0.52 + rng() * 0.95;
    if (propAnchors.length > 0 && i < rockCount * 0.55) {
      const a = propAnchors[i % propAnchors.length];
      const ang = rng() * Math.PI * 2;
      const d = 0.65 + rng() * 2.2;
      x = a.x + Math.cos(ang) * d;
      z = a.z + Math.sin(ang) * d;
    } else {
      const ang = rng() * Math.PI * 2;
      const d = 7.4 + rng() * 11.8;
      x = Math.cos(ang) * d;
      z = Math.sin(ang) * d;
    }
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.65 + rng() * 0.45), sc * (0.8 + rng() * 0.35));
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(rockPal[Math.floor(rng() * rockPal.length)]);
    rockMesh.setColorAt(i, col);
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  group.add(rockMesh);
  disposables.push(rockGeo, rockMat);

  // 3) Volumetric Diagonal God-Rays (1 draw call)
  const rays = createGodRays(groundMode, stageId, uTime);
  group.add(rays.mesh);
  disposables.push(rays.geo, rays.mat);

  // 4) Outer Ground-Hugging Atmospheric Mist (1 draw call)
  const mist = createGroundMist(groundMode, stageId, uTime);
  group.add(mist.mesh);
  disposables.push(mist.geo, mist.mat);

  return {
    group,
    tick(dt) {
      uTime.value += dt;
    },
    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        try { disposables[i].dispose(); } catch (e) { /* noop */ }
      }
      disposables.length = 0;
    }
  };
}
