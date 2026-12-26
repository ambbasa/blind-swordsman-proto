import { clamp01 } from './mathUtil.js?v=v626';
export const TELEGRAPH_VERT = [
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}'
].join('\n');

const NOISE_GLSL = [
  'float _th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float _tn(vec2 p){',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(_th(i), _th(i + vec2(1.0, 0.0)), f.x), mix(_th(i + vec2(0.0, 1.0)), _th(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}',
  'float _tfbm(vec2 p){',
  '  return _tn(p) * 0.58 + _tn(p * 2.13 + vec2(3.7, 1.9)) * 0.29 + _tn(p * 4.41 + vec2(-2.1, 4.3)) * 0.13;',
  '}'
].join('\n');

export const SLAM_TELE_FRAG = [
  'precision mediump float;',
  'uniform float uTime, uProg, uUrgent;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  if (r > 1.0) discard;',
  '  float ang = atan(-p.y, p.x);',
  '  float nW = _tfbm(p * 4.2 + vec2(uTime * 0.32, -uTime * 0.26));',
  '  float nFine = _tn(p * 11.5 - vec2(uTime * 0.85, uTime * 0.55));',
  '  float rw = r + (nW - 0.5) * 0.042;',
  '  vec3 inkC = vec3(0.05, 0.03, 0.04);',
  '  vec3 cinnabarC = vec3(0.56, 0.11, 0.08);',
  '  vec3 emberC = vec3(0.86, 0.30, 0.12);',
  '  vec3 goldC = vec3(0.86, 0.68, 0.36);',
  '  vec3 ivoryC = vec3(0.95, 0.84, 0.58);',
  '  float outerInk = exp(-pow((rw - 0.92) / 0.046, 2.0));',
  '  float outerRim = exp(-pow((rw - 0.92) / 0.015, 2.0)) * (0.72 + 0.28 * nFine);',
  '  float innerRuneR = exp(-pow((rw - 0.56) / 0.016, 2.0));',
  '  float runeTicks = smoothstep(0.45, 0.85, sin(ang * 8.0 - uTime * 1.1)) * innerRuneR;',
  '  float radialVeins = pow(max(0.0, sin(ang * 6.0 + nW * 2.4)), 4.0) * smoothstep(0.10, 0.88, rw) * (1.0 - smoothstep(0.88, 0.98, rw));',
  '  float convR = mix(0.92, 0.14, uProg);',
  '  float convRing = exp(-pow((rw - convR) / 0.022, 2.0)) * (0.74 + 0.26 * nFine);',
  '  float fillWave = (1.0 - smoothstep(max(0.02, uProg * 0.92 - 0.04), uProg * 0.92 + 0.04, rw)) * (0.08 + 0.13 * uProg) * (0.55 + 0.45 * nW);',
  '  float baseWash = (1.0 - smoothstep(0.0, 0.95, rw)) * (0.055 + 0.07 * uProg) * (0.52 + 0.48 * nW);',
  '  vec3 col = mix(inkC, mix(cinnabarC, emberC, smoothstep(0.30, 0.85, nW) * (0.35 + 0.65 * uProg)), 0.72);',
  '  col = mix(col, emberC, clamp(radialVeins * 0.62, 0.0, 1.0));',
  '  col = mix(col, mix(goldC, ivoryC, uUrgent), clamp(convRing * 0.90 + outerRim * (0.45 + 0.45 * uUrgent) + runeTicks * 0.55, 0.0, 1.0));',
  '  float alpha = baseWash + fillWave + outerInk * 0.46 + outerRim * (0.44 + 0.26 * uUrgent) + convRing * 0.72 + runeTicks * 0.34 + radialVeins * 0.24;',
  '  alpha *= 1.0 - smoothstep(0.95, 1.0, r);',
  '  if (alpha < 0.012) discard;',
  '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');

export const SWEEP_TELE_FRAG = [
  'precision mediump float;',
  'uniform float uTime, uProg, uHalfArc, uUrgent, uIsMelee;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  if (r > 1.0 || r < 0.10) discard;',
  '  float ang = atan(-p.y, p.x);',
  '  float halfA = max(0.18, uHalfArc);',
  '  float nW = _tfbm(vec2(ang * 2.4 - uTime * 0.9, r * 5.2 + uTime * 0.4));',
  '  float nFine = _tn(p * 12.0 - vec2(uTime * 1.1, -uTime * 0.7));',
  '  float dAng = abs(ang) + (nW - 0.5) * 0.045;',
  '  float inArc = 1.0 - smoothstep(halfA - 0.055, halfA + 0.02, dAng);',
  '  if (inArc < 0.01) discard;',
  '  float sideRim = smoothstep(halfA - 0.065, halfA - 0.015, dAng) * inArc;',
  '  float rw = r + (nW - 0.5) * 0.032;',
  '  float outerArc = exp(-pow((rw - 0.93) / 0.026, 2.0));',
  '  float outerInk = exp(-pow((rw - 0.93) / 0.055, 2.0));',
  '  float bladeR = mix(0.18, 0.93, uProg);',
  '  float bladeArc = exp(-pow((rw - bladeR) / 0.024, 2.0)) * (0.76 + 0.24 * nFine);',
  '  float brushStreak = pow(0.5 + 0.5 * sin(rw * 24.0 + nW * 3.5), 2.5) * smoothstep(0.22, 0.90, rw);',
  '  float wash = smoothstep(0.14, 0.92, rw) * (0.07 + 0.12 * uProg) * (0.50 + 0.50 * nW);',
  '  vec3 inkC = vec3(0.05, 0.03, 0.04);',
  '  vec3 cinnabarC = mix(vec3(0.56, 0.11, 0.08), vec3(0.46, 0.09, 0.07), uIsMelee);',
  '  vec3 emberC = vec3(0.86, 0.30, 0.12);',
  '  vec3 goldC = vec3(0.86, 0.68, 0.36);',
  '  vec3 ivoryC = vec3(0.95, 0.84, 0.58);',
  '  vec3 col = mix(inkC, mix(cinnabarC, emberC, smoothstep(0.28, 0.86, nW) * (0.4 + 0.6 * uProg)), 0.74);',
  '  col = mix(col, inkC, outerInk * 0.45);',
  '  col = mix(col, mix(goldC, ivoryC, uUrgent), clamp(bladeArc * 0.92 + outerArc * (0.48 + 0.42 * uUrgent) + sideRim * 0.36, 0.0, 1.0));',
  '  float alpha = inArc * (wash + brushStreak * 0.085 + outerInk * 0.42 + outerArc * (0.48 + 0.28 * uUrgent) + bladeArc * 0.74 + sideRim * 0.46);',
  '  alpha *= smoothstep(0.10, 0.22, r) * (1.0 - smoothstep(0.96, 1.0, r));',
  '  if (alpha < 0.012) discard;',
  '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.80));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');

export const VOLLEY_TELE_FRAG = [
  'precision mediump float;',
  'uniform float uTime, uProg, uCount, uSpread, uGoldBits;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  if (r > 1.0 || r < 0.08) discard;',
  '  float ang = atan(-p.y, p.x);',
  '  float nW = _tfbm(vec2(r * 6.5 - uTime * 2.2, ang * 4.0));',
  '  vec3 inkC = vec3(0.05, 0.03, 0.04);',
  '  vec3 cinnabarC = vec3(0.60, 0.13, 0.09);',
  '  vec3 emberC = vec3(0.86, 0.34, 0.14);',
  '  vec3 goldC = vec3(0.88, 0.70, 0.36);',
  '  vec3 ivoryC = vec3(0.96, 0.88, 0.64);',
  '  float cnt = clamp(floor(uCount + 0.5), 1.0, 9.0);',
  '  float laneBest = 0.0;',
  '  float sealBest = 0.0;',
  '  float goldHit = 0.0;',
  '  for (int i = 0; i < 9; i++) {',
  '    float fi = float(i);',
  '    if (fi >= cnt) break;',
  '    float frac = cnt > 1.0 ? (fi / (cnt - 1.0) - 0.5) : 0.0;',
  '    float laneA = frac * uSpread;',
  '    float da = abs(ang - laneA);',
  '    float width = 0.022 + 0.020 * (1.0 - r * 0.55);',
  '    float lane = exp(-pow(da / max(0.008, width), 2.0)) * smoothstep(0.10, 0.22, r) * (1.0 - smoothstep(0.55, 0.98, r));',
  '    float sealR = mix(0.24, 0.18, uProg);',
  '    float seal = exp(-pow(da / 0.052, 2.0)) * exp(-pow((r - sealR) / 0.036, 2.0));',
  '    float bitVal = mod(floor(uGoldBits / pow(2.0, fi)), 2.0);',
  '    if (lane > laneBest) { laneBest = lane; if (bitVal > 0.5) goldHit = max(goldHit, lane); }',
  '    if (seal > sealBest) { sealBest = seal; if (bitVal > 0.5) goldHit = max(goldHit, seal); }',
  '  }',
  '  float rush = smoothstep(0.0, 1.0, fract(r * 4.5 - uTime * 2.4)) * laneBest * (0.4 + 0.6 * uProg);',
  '  float isGold = smoothstep(0.2, 0.6, goldHit);',
  '  vec3 laneBase = mix(mix(inkC, cinnabarC, 0.65 + 0.35 * nW), goldC, isGold * 0.85);',
  '  vec3 coreCol = mix(emberC, ivoryC, isGold);',
  '  vec3 col = mix(laneBase, coreCol, clamp(sealBest * 0.85 + rush * 0.55, 0.0, 1.0));',
  '  float alpha = laneBest * (0.18 + 0.22 * uProg) * (0.62 + 0.38 * nW) + sealBest * (0.58 + 0.32 * uProg) + rush * 0.14;',
  '  if (alpha < 0.012) discard;',
  '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.84));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');

export const KIAI_TELE_FRAG = [
  'precision mediump float;',
  'uniform float uTime, uProg, uOpen;',
  'varying vec2 vUv;',
  NOISE_GLSL,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float r = length(p);',
  '  if (r > 1.0) discard;',
  '  float ang = atan(-p.y, p.x);',
  '  float spiral = ang + log(r + 0.08) * 3.6 + uTime * 2.2;',
  '  float nW = _tfbm(vec2(cos(spiral) * 2.2, sin(spiral) * 2.2) + r * 3.0);',
  '  float arms = pow(0.5 + 0.5 * sin(spiral * 4.0 + nW * 1.8), 2.6);',
  '  float radialFade = smoothstep(0.08, 0.28, r) * (1.0 - smoothstep(0.72, 1.0, r));',
  '  float convR = mix(0.90, 0.22, uProg);',
  '  float convRing = exp(-pow((r - convR) / 0.022, 2.0));',
  '  float coreGlow = exp(-pow(r / 0.24, 2.0)) * (0.35 + 0.45 * uProg);',
  '  vec3 inkC = vec3(0.05, 0.03, 0.04);',
  '  vec3 cinnabarC = vec3(0.54, 0.11, 0.08);',
  '  vec3 goldC = vec3(0.86, 0.68, 0.36);',
  '  vec3 jadeC = vec3(0.30, 0.66, 0.54);',
  '  vec3 accentC = mix(cinnabarC, jadeC, uOpen);',
  '  vec3 ringC = mix(goldC, vec3(0.94, 0.86, 0.62), uOpen);',
  '  vec3 col = mix(inkC, accentC, clamp(arms * 0.72 + coreGlow * 0.55, 0.0, 1.0));',
  '  col = mix(col, ringC, clamp(convRing * 0.90 + coreGlow * uOpen * 0.65, 0.0, 1.0));',
  '  float alpha = arms * radialFade * (0.19 + 0.21 * uProg) + convRing * 0.74 + coreGlow * 0.36;',
  '  if (alpha < 0.012) discard;',
  '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');


export function encodeGoldBits(goldMap, count) {
  if (!goldMap) return 0;
  let bits = 0;
  const n = Math.min(9, count | 0);
  for (let i = 0; i < n; i++) {
    if (goldMap[i]) bits += (1 << i);
  }
  return bits;
}

export function createBossTelegraph3D(THREE, scene, sharedGeo) {
  const geo = sharedGeo || (function () {
    const g = new THREE.PlaneGeometry(2, 2);
    g.rotateX(-Math.PI / 2);
    return g;
  })();

  const mkMesh = function (frag, uniforms, y, renderOrder) {
    const mat = new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: TELEGRAPH_VERT,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    scene.add(mesh);
    return { mesh: mesh, mat: mat };
  };

  const slam = mkMesh(SLAM_TELE_FRAG, {
    uTime: { value: 0 }, uProg: { value: 0 }, uUrgent: { value: 0 }
  }, 0.058, 3);

  const sweep = mkMesh(SWEEP_TELE_FRAG, {
    uTime: { value: 0 }, uProg: { value: 0 }, uHalfArc: { value: 0.9 }, uUrgent: { value: 0 }, uIsMelee: { value: 0 }
  }, 0.057, 3);

  const volley = mkMesh(VOLLEY_TELE_FRAG, {
    uTime: { value: 0 }, uProg: { value: 0 }, uCount: { value: 5 }, uSpread: { value: 1.1 }, uGoldBits: { value: 0 }
  }, 0.059, 3);

  const kiai = mkMesh(KIAI_TELE_FRAG, {
    uTime: { value: 0 }, uProg: { value: 0 }, uOpen: { value: 0 }
  }, 0.060, 3);

  function hideAll() {
    slam.mesh.visible = false;
    sweep.mesh.visible = false;
    volley.mesh.visible = false;
    kiai.mesh.visible = false;
  }

  function update(boss, t, slamR, opts) {
    hideAll();
    if (!boss || !boss.alive || boss.hidden) return false;
    const reduced = !!(opts && opts.reducedMotion);
    const animT = reduced ? 0 : (t || 0);
    const P = (opts && opts.bossPat) || {};
    let active = false;

    if (boss.state === 'slamTele' && boss.slam) {
      const f = clamp01((boss.stateT || 0) / Math.max(0.01, boss.slam.tele));
      const r = (slamR || (P.slam && P.slam.r) || 3.2) * 1.08;
      slam.mesh.visible = true;
      slam.mesh.position.set(boss.slam.x, 0.058, boss.slam.z);
      slam.mesh.scale.set(r, 1, r);
      slam.mat.uniforms.uTime.value = animT;
      slam.mat.uniforms.uProg.value = f;
      slam.mat.uniforms.uUrgent.value = f >= 0.78 ? 1.0 : 0.0;
      active = true;
    }

    if (boss.state === 'sweepTele' && boss.sweep) {
      const f = clamp01((boss.stateT || 0) / Math.max(0.01, boss.sweep.tele));
      const sr = (boss.sweep.range || 6.0) * 1.05;
      sweep.mesh.visible = true;
      sweep.mesh.position.set(boss.x, 0.057, boss.z);
      sweep.mesh.scale.set(sr, 1, sr);
      sweep.mesh.rotation.y = -(boss.sweep.aimA || 0);
      sweep.mat.uniforms.uTime.value = animT;
      sweep.mat.uniforms.uProg.value = f;
      sweep.mat.uniforms.uHalfArc.value = (boss.sweep.arc || 1.8) * 0.5;
      sweep.mat.uniforms.uUrgent.value = f >= 0.78 ? 1.0 : 0.0;
      sweep.mat.uniforms.uIsMelee.value = 0.0;
      active = true;
    } else if (boss.state === 'melee' && boss.melee && !boss.melee.hit) {
      const f = clamp01((boss.stateT || 0) / Math.max(0.01, boss.melee.tell || 0.42));
      const mr = (boss.melee.range || 5.8) * 1.05;
      sweep.mesh.visible = true;
      sweep.mesh.position.set(boss.x, 0.057, boss.z);
      sweep.mesh.scale.set(mr, 1, mr);
      sweep.mesh.rotation.y = -(boss.melee.aimA || 0);
      sweep.mat.uniforms.uTime.value = animT;
      sweep.mat.uniforms.uProg.value = f;
      sweep.mat.uniforms.uHalfArc.value = boss.melee.halfArc || 1.45;
      sweep.mat.uniforms.uUrgent.value = f >= 0.78 ? 1.0 : 0.0;
      sweep.mat.uniforms.uIsMelee.value = 1.0;
      active = true;
    }

    if (boss.state === 'volleyTele') {
      const vo = P.volley || {};
      const cnt = boss.volleyCount || vo.n || 5;
      const spread = boss.volleySpread || vo.spread || 1.15;
      const teleDur = boss.volleyTele || vo.tele || 0.85;
      const f = clamp01((boss.stateT || 0) / Math.max(0.01, teleDur));
      volley.mesh.visible = true;
      volley.mesh.position.set(boss.x, 0.059, boss.z);
      volley.mesh.scale.set(12.0, 1, 12.0);
      volley.mesh.rotation.y = -(boss.aimA || 0);
      volley.mat.uniforms.uTime.value = animT;
      volley.mat.uniforms.uProg.value = f;
      volley.mat.uniforms.uCount.value = cnt;
      volley.mat.uniforms.uSpread.value = spread;
      volley.mat.uniforms.uGoldBits.value = encodeGoldBits(boss.volleyGold, cnt);
      active = true;
    }

    if (boss.state === 'kiai' && boss.kiai) {
      const dur = Math.max(0.01, boss.kiai.t || 1.5);
      const f = clamp01((boss.stateT || 0) / dur);
      const kWin = (P.kiai && P.kiai.win) || 0.45;
      const open = ((boss.stateT || 0) >= dur - kWin) && !boss.kiai.lock;
      kiai.mesh.visible = true;
      kiai.mesh.position.set(boss.x, 0.060, boss.z);
      kiai.mesh.scale.set(4.5, 1, 4.5);
      kiai.mat.uniforms.uTime.value = animT;
      kiai.mat.uniforms.uProg.value = f;
      kiai.mat.uniforms.uOpen.value = open ? 1.0 : 0.0;
      active = true;
    }

    return active;
  }

  return { slam, sweep, volley, kiai, update, hideAll };
}

export function createSoftGlowTex(THREE) {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.46)');
  g.addColorStop(0.50, 'rgba(255,255,255,0.15)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.03)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
