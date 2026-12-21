/* v2/js/modules/groundClutter3d.js — Wave H2/H3 (v562): 바이옴별 3D InstancedMesh 저상 고사리/관목 군락·이끼석 + 볼류메트릭 빛줄기 + 저층 안개
 * Zero-GC per frame, 4 draw calls total, clean GPU dispose(). */
import * as THREE from 'three';

function makeRng(seed) {
  let s = (seed | 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* 7-프론드 방사형 저상 고사리·수풀 로제트 지오메트리 (아이소메트릭 시점에서 날카로운 삼각형 파편 대신 풍성한 잎 군락으로 읽힘) */
function makeTuftGeo(radius, height, droop) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const fronds = 7;
  let vIdx = 0;
  for (let b = 0; b < fronds; b++) {
    const ang = (b / fronds) * Math.PI * 2 + (b % 2) * 0.21;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const px = -sa, pz = ca; // perpendicular width axis
    const tier = (b % 2 === 0) ? 1.0 : 0.76;
    const len = radius * tier * (0.92 + (b % 3) * 0.08);
    const hPeak = height * tier * (0.85 + (b % 3) * 0.12);
    const wBase = len * 0.14;
    const wMid = len * 0.26;
    const wTip = len * 0.11;
    // 4-tier softly arched frond: root(2) -> lower(2) -> upper arch(2) -> drooping tip(1)
    const r0 = 0.03, r1 = len * 0.36, r2 = len * 0.74, r3 = len;
    const y0 = 0.0, y1 = hPeak * 0.72, y2 = hPeak * 1.0, y3 = Math.max(0.04, hPeak * (1.0 - droop));
    const pts = [
      [ca * r0 - px * wBase, y0, sa * r0 - pz * wBase, 0.36],
      [ca * r0 + px * wBase, y0, sa * r0 + pz * wBase, 0.36],
      [ca * r1 - px * wMid, y1, sa * r1 - pz * wMid, 0.64],
      [ca * r1 + px * wMid, y1, sa * r1 + pz * wMid, 0.64],
      [ca * r2 - px * wTip, y2, sa * r2 - pz * wTip, 0.84],
      [ca * r2 + px * wTip, y2, sa * r2 + pz * wTip, 0.84],
      [ca * r3, y3, sa * r3, 0.90]
    ];
    for (let i = 0; i < pts.length; i++) {
      positions.push(pts[i][0], pts[i][1], pts[i][2]);
      normals.push(0, 1, 0);
      const shade = pts[i][3];
      colors.push(shade, shade, shade);
    }
    indices.push(
      vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2,
      vIdx + 2, vIdx + 3, vIdx + 4, vIdx + 3, vIdx + 5, vIdx + 4,
      vIdx + 4, vIdx + 5, vIdx + 6
    );
    vIdx += 7;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* 납작하고 부드러운 이끼석·징검돌·자연석 지오메트리 */
function makePebbleGeo(rx, ry, rz) {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = y < 0 ? y * 0.25 : Math.pow(y, 0.82);
    const jitter = 0.90 + 0.16 * Math.sin(x * 3.1 + z * 2.7);
    pos.setXYZ(i, x * rx * jitter, (ny + 0.18) * ry, z * rz * jitter);
    const shade = 0.48 + 0.42 * Math.max(0, Math.min(1, (y + 1) * 0.5));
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
          float _hMask = clamp(position.y * 2.1, 0.0, 1.0);
          float _phase = instanceMatrix[3][0] * 0.42 + instanceMatrix[3][2] * 0.35;
          float _sway = sin(uClutterTime * 1.65 + _phase) * uSwayAmp * _hMask * _hMask;
          transformed.x += _sway;
          transformed.z += _sway * 0.55;
        #endif`);
  };
}

/* 볼류메트릭 대각선 빛줄기(God-Ray) 셰이더 메쉬 (1 드로우콜) */
function createGodRays(mode, stageId, uTime) {
  const rayColHex = mode === 2 ? 0x9cd8b0
    : (mode === 3 ? 0xb8daf8
    : (mode === 4 ? 0x92cedf
    : (stageId === 16 || stageId === 12 || stageId === 13 ? 0xaa9ae8 : 0xf4c882)));
  const rayOpacity = mode === 3 ? 0.10 : (mode === 2 ? 0.13 : 0.11);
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
  const mistHex = mode === 2 ? 0x547664
    : (mode === 3 ? 0xaac4da
    : (mode === 4 ? 0x446e80
    : (stageId === 16 || stageId === 13 ? 0x504274 : 0x5c6a74)));
  const geo = new THREE.RingGeometry(9.0, 24.0, 48, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(mistHex) },
      uOpacity: { value: mode === 3 ? 0.18 : 0.20 }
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
        float ring = smoothstep(9.5, 15.0, r) * (1.0 - smoothstep(19.5, 24.0, r));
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

  // Collect outer grounded prop positions (r >= 5.2m) so undergrowth hugs prop bases without cluttering central arena
  const propAnchors = [];
  if (plan && Array.isArray(plan.slots)) {
    for (let i = 0; i < plan.slots.length; i++) {
      const sl = plan.slots[i];
      if (!sl || sl[0] === 'skyLantern' || sl[0] === 'mossySteps') continue;
      const pt = groundPoint(sl[1], sl[2]);
      if (Math.hypot(pt.x, pt.z) >= 5.2) propAnchors.push(pt);
    }
  }

  // 1) Primary 3D Low-Profile Fern / Sedge Rosettes (InstancedMesh #1)
  const isForest = groundMode === 2;
  const isSnow = groundMode === 3;
  const isRiver = groundMode === 4;
  const tuftCount = isForest ? 165 : (isRiver ? 130 : (isSnow ? 48 : 105));
  const tuftR = isForest ? 0.56 : (isRiver ? 0.50 : (isSnow ? 0.38 : 0.42));
  const tuftH = isForest ? 0.34 : (isRiver ? 0.46 : (isSnow ? 0.26 : 0.24));
  const tuftGeo = makeTuftGeo(tuftR, tuftH, isForest ? 0.42 : 0.32);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.01,
    side: THREE.DoubleSide
  });
  attachWindSway(tuftMat, uTime, isForest ? 0.09 : (isRiver ? 0.12 : 0.05));
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tuftMesh.name = 'clutter-tufts';
  tuftMesh.castShadow = false;
  tuftMesh.receiveShadow = true;

  const isDarkViolet = stageId === 16 || stageId === 13 || stageId === 12;
  const tuftPal = isForest
    ? [0x172920, 0x1e3427, 0x243b2a, 0x13221c, 0x293e2c]
    : (isSnow
      ? [0x4c483e, 0x3b4844, 0x5c5446, 0x343e44]
      : (isRiver
        ? [0x243326, 0x313c28, 0x3d3b2c, 0x1c2822]
        : (isDarkViolet
          ? [0x1e1c30, 0x26223c, 0x171d2a, 0x222a32]
          : [0x1e2c24, 0x263428, 0x2c322e, 0x18221e])));

  // 75% tightly hugging prop bases, 25% along outer perimeter rim (r >= 10.2m) — ZERO scattered confetti in open combat lane
  const propQuota = propAnchors.length > 0 ? Math.floor(tuftCount * (isSnow ? 0.90 : 0.78)) : 0;
  for (let i = 0; i < tuftCount; i++) {
    let x = 0, z = 0;
    if (i < propQuota) {
      const ctr = propAnchors[i % propAnchors.length];
      const ang = rng() * Math.PI * 2;
      const spread = 0.45 + rng() * 1.35;
      x = ctr.x + Math.cos(ang) * spread;
      z = ctr.z + Math.sin(ang) * spread;
    } else {
      const ang = rng() * Math.PI * 2;
      const d = 10.2 + rng() * 8.8;
      x = Math.cos(ang) * d;
      z = Math.sin(ang) * d;
    }
    const sc = 0.75 + rng() * 0.85;
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
    dummy.scale.set(sc, sc * (0.78 + rng() * 0.44), sc);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(tuftPal[Math.floor(rng() * tuftPal.length)]);
    tuftMesh.setColorAt(i, col);
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  group.add(tuftMesh);
  disposables.push(tuftGeo, tuftMat);

  // 2) Secondary 3D Ground Clutter: Flat Mossy Stepping-Stones / Weathered Root-Boulders (InstancedMesh #2)
  const rockCount = isSnow ? 28 : 48;
  const rockGeo = makePebbleGeo(0.36, 0.13, 0.28);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02
  });
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockMesh.name = 'clutter-rocks';
  rockMesh.castShadow = false;
  rockMesh.receiveShadow = true;

  const rockPal = isSnow
    ? [0x38414b, 0x46505b, 0x2c343d, 0x525d68]
    : (isForest
      ? [0x242e28, 0x2f362e, 0x1c2520, 0x36362c]
      : (isRiver
        ? [0x242b30, 0x302e2a, 0x1c2428, 0x3a3630]
        : (isDarkViolet
          ? [0x201e30, 0x2a263c, 0x181626, 0x322e44]
          : [0x262c34, 0x323840, 0x1e242c, 0x3c3a36])));

  for (let i = 0; i < rockCount; i++) {
    let x = 0, z = 0;
    const sc = 0.72 + rng() * 0.95;
    if (propAnchors.length > 0 && i < rockCount * 0.72) {
      const a = propAnchors[i % propAnchors.length];
      const ang = rng() * Math.PI * 2;
      const d = 0.60 + rng() * 1.55;
      x = a.x + Math.cos(ang) * d;
      z = a.z + Math.sin(ang) * d;
    } else {
      const ang = rng() * Math.PI * 2;
      const d = 9.8 + rng() * 9.0;
      x = Math.cos(ang) * d;
      z = Math.sin(ang) * d;
    }
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.62 + rng() * 0.38), sc * (0.82 + rng() * 0.32));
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
