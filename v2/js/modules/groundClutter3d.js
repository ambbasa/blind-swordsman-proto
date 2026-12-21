/* v2/js/modules/groundClutter3d.js — Wave H3 (v563): 실제 프롭(arena.spots) 기저 밀착형 3D 세엽 수풀·이끼석 + 볼류메트릭 빛줄기 + 저층 안개
 * Zero-GC per frame, 4 draw calls total, clean GPU dispose(). */
import * as THREE from 'three';

function makeRng(seed) {
  let s = (seed | 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* 자연스럽게 휘어 오르는 9가닥 세엽 풀·조릿대 다발 (납작한 별표 스티커 배제, 아이소메트릭에서 은은한 풀숲 실루엣) */
function makeTuftGeo(radius, height, bend) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const blades = 9;
  let vIdx = 0;
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b % 3) * 0.31;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const px = -sa, pz = ca;
    const inner = (b % 3 === 0);
    const ox = ca * radius * (inner ? 0.14 : 0.34);
    const oz = sa * radius * (inner ? 0.14 : 0.34);
    const h = height * (inner ? 1.08 : (0.72 + (b % 2) * 0.22));
    const reach = radius * (inner ? 0.42 : (0.78 + (b % 2) * 0.18)) * bend;
    const w0 = radius * 0.085;
    const w1 = radius * 0.062;
    const w2 = radius * 0.026;
    const pts = [
      [ox - px * w0, 0.0, oz - pz * w0, 0.42],
      [ox + px * w0, 0.0, oz + pz * w0, 0.42],
      [ox + ca * reach * 0.32 - px * w1, h * 0.46, oz + sa * reach * 0.32 - pz * w1, 0.68],
      [ox + ca * reach * 0.32 + px * w1, h * 0.46, oz + sa * reach * 0.32 + pz * w1, 0.68],
      [ox + ca * reach * 0.72 - px * w2, h * 0.84, oz + sa * reach * 0.72 - pz * w2, 0.86],
      [ox + ca * reach * 0.72 + px * w2, h * 0.84, oz + sa * reach * 0.72 + pz * w2, 0.86],
      [ox + ca * reach, h * 0.94, oz + sa * reach, 0.96]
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
    pos.setXYZ(i, x * rx * jitter, (ny + 0.16) * ry, z * rz * jitter);
    const shade = 0.44 + 0.40 * Math.max(0, Math.min(1, (y + 1) * 0.5));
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
          float _hMask = clamp(position.y * 1.9, 0.0, 1.0);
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
  const mistHex = mode === 2 ? 0x4c6e5c
    : (mode === 3 ? 0x9eb8ce
    : (mode === 4 ? 0x3e6678
    : (stageId === 16 || stageId === 13 ? 0x4a3d6e : 0x54626c)));
  const geo = new THREE.RingGeometry(11.0, 25.0, 48, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(mistHex) },
      uOpacity: { value: mode === 3 ? 0.16 : 0.18 }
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
      void main() {
        float r = length(vWPos.xz);
        float ring = smoothstep(11.5, 16.5, r) * (1.0 - smoothstep(20.5, 25.0, r));
        vec2 p = vWPos.xz * 0.16 + vec2(uTime * 0.06, -uTime * 0.04);
        float n = 0.5 + 0.30 * sin(p.x * 1.3 + p.y * 0.8) * cos(p.y * 1.1 - p.x * 0.7)
                      + 0.20 * sin(p.x * 2.7 - p.y * 2.1 + uTime * 0.08);
        float a = ring * smoothstep(0.28, 0.80, n) * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground-mist-veil';
  mesh.position.y = 0.38;
  mesh.renderOrder = 3;
  return { mesh, geo, mat };
}

export function createGroundClutter(stageId, plan, groundPoint, groundMode, arenaSpots) {
  const group = new THREE.Group();
  group.name = 'ground-clutter-' + stageId;
  const rng = makeRng(stageId * 7919 + groundMode * 313 + 17);
  const uTime = { value: 0 };
  const disposables = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Wave H3 (v563): 실제 배치된 arena.spots(1.48x + 17.5m 밀기 적용 완료) 좌표를 그대로 사용해 프롭 발밑에만 밀착
  const propAnchors = [];
  if (Array.isArray(arenaSpots) && arenaSpots.length > 0) {
    for (let i = 0; i < arenaSpots.length; i++) {
      const sp = arenaSpots[i];
      if (!sp || sp.key === 'skyLantern' || sp.key === 'mossySteps' || sp.key === 'woodenBridge' || sp.key === 'ribBridge') continue;
      if (Math.hypot(sp.x, sp.z) >= 8.5) propAnchors.push({ x: sp.x, z: sp.z, cr: sp.cr || 1.2 });
    }
  } else if (plan && Array.isArray(plan.slots)) {
    for (let i = 0; i < plan.slots.length; i++) {
      const sl = plan.slots[i];
      if (!sl || sl[0] === 'skyLantern' || sl[0] === 'mossySteps') continue;
      const pt = groundPoint(sl[1], sl[2]);
      const px = pt.x * 1.48, pz = pt.z * 1.48;
      if (Math.hypot(px, pz) >= 8.5) propAnchors.push({ x: px, z: pz, cr: 1.2 });
    }
  }

  // 1) Primary 3D Upright-Curving Grass / Bamboo-Shoot Clumps (InstancedMesh #1)
  const isForest = groundMode === 2;
  const isSnow = groundMode === 3;
  const isRiver = groundMode === 4;
  const tuftCount = isForest ? 120 : (isRiver ? 96 : (isSnow ? 36 : 72));
  const tuftR = isForest ? 0.42 : (isRiver ? 0.38 : (isSnow ? 0.32 : 0.34));
  const tuftH = isForest ? 0.62 : (isRiver ? 0.68 : (isSnow ? 0.42 : 0.44));
  const tuftGeo = makeTuftGeo(tuftR, tuftH, isForest ? 0.92 : 0.76);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.01,
    side: THREE.DoubleSide
  });
  attachWindSway(tuftMat, uTime, isForest ? 0.11 : (isRiver ? 0.14 : 0.06));
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tuftMesh.name = 'clutter-tufts';
  tuftMesh.castShadow = false;
  tuftMesh.receiveShadow = true;

  const isDarkViolet = stageId === 16 || stageId === 13 || stageId === 12;
  const tuftPal = isForest
    ? [0x101f17, 0x15281d, 0x1b3022, 0x0d1a14, 0x203524]
    : (isSnow
      ? [0x3d3b34, 0x313d3b, 0x4a443a, 0x2b343a]
      : (isRiver
        ? [0x1c2a20, 0x263122, 0x303025, 0x15211c]
        : (isDarkViolet
          ? [0x191828, 0x211e34, 0x131824, 0x1c232a]
          : [0x18241e, 0x1f2b22, 0x252b27, 0x131c18])));

  // 85% tightly hugging actual outer prop bases, 15% strictly on far outer perimeter (r >= 16.5m) — 100% clean combat clearing
  const propQuota = propAnchors.length > 0 ? Math.floor(tuftCount * 0.85) : 0;
  for (let i = 0; i < tuftCount; i++) {
    let x = 0, z = 0;
    if (i < propQuota) {
      const ctr = propAnchors[i % propAnchors.length];
      const ang = rng() * Math.PI * 2;
      const spread = (ctr.cr * 0.45) + rng() * 1.45;
      x = ctr.x + Math.cos(ang) * spread;
      z = ctr.z + Math.sin(ang) * spread;
    } else {
      const ang = rng() * Math.PI * 2;
      const d = 16.5 + rng() * 6.5;
      x = Math.cos(ang) * d;
      z = Math.sin(ang) * d;
    }
    const sc = 0.72 + rng() * 0.78;
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
    dummy.scale.set(sc, sc * (0.76 + rng() * 0.48), sc);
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
  const rockCount = isSnow ? 24 : 38;
  const rockGeo = makePebbleGeo(0.36, 0.12, 0.28);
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
    ? [0x323b44, 0x3e4852, 0x262e36, 0x48525c]
    : (isForest
      ? [0x1e2722, 0x272e27, 0x161f1b, 0x2d2e26]
      : (isRiver
        ? [0x1e252a, 0x282724, 0x161e22, 0x322e29]
        : (isDarkViolet
          ? [0x1c1a2a, 0x242134, 0x141220, 0x2b283c]
          : [0x20262d, 0x2a3037, 0x181e25, 0x33312e])));

  for (let i = 0; i < rockCount; i++) {
    let x = 0, z = 0;
    const sc = 0.70 + rng() * 0.90;
    if (propAnchors.length > 0 && i < rockCount * 0.80) {
      const a = propAnchors[i % propAnchors.length];
      const ang = rng() * Math.PI * 2;
      const d = (a.cr * 0.55) + rng() * 1.65;
      x = a.x + Math.cos(ang) * d;
      z = a.z + Math.sin(ang) * d;
    } else {
      const ang = rng() * Math.PI * 2;
      const d = 16.0 + rng() * 6.5;
      x = Math.cos(ang) * d;
      z = Math.sin(ang) * d;
    }
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.60 + rng() * 0.36), sc * (0.82 + rng() * 0.32));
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
  rays.mesh.visible = false; /* v564 clean reset */
  group.add(rays.mesh);
  disposables.push(rays.geo, rays.mat);

  // 4) Outer Ground-Hugging Atmospheric Mist (1 draw call)
  const mist = createGroundMist(groundMode, stageId, uTime);
  mist.mesh.visible = false; /* v564 clean reset */
  group.add(mist.mesh);
  disposables.push(mist.geo, mist.mat);

  function update(dt) {
    uTime.value += dt || 0.016;
  }

  function dispose() {
    for (let i = 0; i < disposables.length; i++) {
      try { disposables[i].dispose(); } catch (e) { /* non-fatal */ }
    }
    disposables.length = 0;
  }

  return { group, update, dispose };
}
