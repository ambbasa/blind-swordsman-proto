/* v2/js/modules/skyRays3d.js — 3d-sky-rays 기반 1-드로우콜 볼류메트릭 달빛·처마 빛줄기 (제로 GC · 적응형 품질 자동 절전) */

const _RAY_COUNT = 8;

const _RAY_VERT = [
  'attribute vec3 aSeed;',
  'varying vec2 vUv;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vViewDir;',
  'varying vec3 vSeed;',
  'void main() {',
  '  vUv = uv;',
  '  vSeed = aSeed;',
  '  vec4 instPos = instanceMatrix * vec4(position, 1.0);',
  '  vec4 worldPos = modelMatrix * instPos;',
  '  mat3 normMat = mat3(modelMatrix) * mat3(instanceMatrix);',
  '  vWorldNormal = normalize(normMat * normal);',
  '  vViewDir = normalize(cameraPosition - worldPos.xyz);',
  '  gl_Position = projectionMatrix * viewMatrix * worldPos;',
  '}'
].join('\n');

const _RAY_FRAG = [
  'uniform float uTime;',
  'uniform float uIntensity;',
  'uniform vec3 uColor;',
  'varying vec2 vUv;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vViewDir;',
  'varying vec3 vSeed;',
  'void main() {',
  '  float fresnel = pow(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 3.1);',
  '  float botFade = smoothstep(0.0, 0.34, vUv.y);',
  '  float topFade = 1.0 - smoothstep(0.56, 1.0, vUv.y);',
  '  float vMask = botFade * topFade;',
  '  float shimmer = 0.78 + 0.22 * sin(uTime * (0.45 + vSeed.z * 0.35) + vSeed.x * 6.2831 + vUv.y * 5.0);',
  '  float dust = 0.86 + 0.14 * sin(vUv.x * 12.566 + uTime * 0.65 + vSeed.y * 9.0);',
  '  float alpha = fresnel * vMask * shimmer * dust * uIntensity * vSeed.y;',
  '  if (alpha < 0.004) discard;',
  '  vec3 rayCol = mix(uColor, vec3(0.86, 0.91, 0.97), 0.62);',
  '  gl_FragColor = vec4(rayCol * (0.9 + 0.22 * vUv.y), alpha);',
  '}'
].join('\n');

/**
 * 씬의 달빛 방향과 막별 테마 색상에 정렬된 1-드로우콜 볼류메트릭 빛줄기(InstancedMesh) 생성.
 * @param {object} THREE
 * @param {object} scene
 * @param {object} actTheme
 */
export function createSkyRays(THREE, scene, actTheme) {
  const th = actTheme || {};
  const geo = new THREE.CylinderGeometry(0.42, 1.48, 22, 12, 1, true);
  const seeds = new Float32Array(_RAY_COUNT * 3);
  for (let i = 0; i < _RAY_COUNT; i++) {
    seeds[i * 3] = (i * 0.37) % 1.0;
    seeds[i * 3 + 1] = 0.62 + (i % 3) * 0.16;
    seeds[i * 3 + 2] = 0.5 + (i % 4) * 0.22;
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    vertexShader: _RAY_VERT,
    fragmentShader: _RAY_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.036 },
      uColor: { value: new THREE.Color(th.skyGlowHex != null ? th.skyGlowHex : 0xdce8f8) }
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });

  const mesh = new THREE.InstancedMesh(geo, mat, _RAY_COUNT);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = 'SkyRaysVolumetric';

  /* 사전 할당 행렬·벡터(제로 GC) */
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const rayDir = new THREE.Vector3(-18, 28, 10).normalize();
  const qAlign = new THREE.Quaternion();
  const offsets = [
    [-12.5, -10.0], [-5.5, -13.0], [5.5, -12.5], [12.5, -9.5],
    [-13.5, 2.5], [-11.0, 9.5], [11.5, 9.0], [13.5, 2.5]
  ];

  function rebuildMatrices(moonDirArr) {
    if (moonDirArr && moonDirArr.length >= 3) {
      rayDir.set(moonDirArr[0], Math.max(8, moonDirArr[1]), moonDirArr[2]).normalize();
    }
    qAlign.setFromUnitVectors(upVec, rayDir);
    for (let i = 0; i < _RAY_COUNT; i++) {
      const ox = offsets[i][0];
      const oz = offsets[i][1];
      const scXZ = 0.85 + (i % 3) * 0.28;
      const scY = 0.92 + (i % 2) * 0.16;
      dummy.position.set(ox, 8.5, oz);
      dummy.quaternion.copy(qAlign);
      dummy.scale.set(scXZ, scY, scXZ);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  rebuildMatrices(th.moonDir);
  if (scene && scene.add) scene.add(mesh);

  function setActTheme(nextTheme) {
    if (!nextTheme) return;
    if (nextTheme.skyGlowHex != null) mat.uniforms.uColor.value.setHex(nextTheme.skyGlowHex);
    if (nextTheme.moonDir) rebuildMatrices(nextTheme.moonDir);
  }

  function update(dt, cx, cz, qlLevel, reducedMotion, fxOff) {
    /* 저사양 자동 절전(qlLevel >= 2) 또는 이펙트 끔 시 드로우콜 0으로 즉시 비활성화 */
    const active = !fxOff && !(qlLevel >= 2);
    mesh.visible = active;
    if (!active) return;
    mesh.position.set(cx || 0, 0, cz || 0);
    mat.uniforms.uIntensity.value = qlLevel >= 1 ? 0.002 : 0.003;
    if (!reducedMotion && dt > 0) {
      mat.uniforms.uTime.value += Math.min(dt, 0.05);
    }
  }

  function dispose() {
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
    mat.dispose();
  }

  return { mesh, mat, setActTheme, update, dispose };
}
