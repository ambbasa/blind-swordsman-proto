import * as THREE from 'three';

const FOOT_RING_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FOOT_RING_FRAG = /* glsl */`
uniform float uProgress;
uniform float uLow;
varying vec2 vUv;

float fHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float fNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x),
    mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  if (r < 0.60 || r > 1.0) discard;

  float ang = atan(q.x, -q.y);
  float normAng = fract((ang / 6.2831853) + 1.0);
  float brush = fNoise(vec2(normAng * 18.0, r * 14.0));
  float rw = r + (brush - 0.5) * 0.022;

  /* 먹빛 수묵 바닥 후광 + 가변 붓선 호 + 미세 금박 내곽선 */
  float inkHalo = smoothstep(0.65, 0.75, rw) * (1.0 - smoothstep(0.90, 0.99, rw));
  float band = smoothstep(0.73, 0.78, rw) * (1.0 - smoothstep(0.89, 0.94, rw));
  float goldHair = exp(-pow((rw - 0.74) / 0.011, 2.0)) * 0.55;
  if (inkHalo < 0.01) discard;

  float prog = clamp(uProgress, 0.0, 1.0);
  float filled = prog > 0.0 ? (1.0 - smoothstep(prog - 0.014, prog + 0.014, normAng)) : 0.0;
  float tipDist = abs(normAng - prog);
  float tipGlow = prog > 0.02 ? exp(-pow(tipDist / 0.026, 2.0)) * band : 0.0;

  vec3 inkCol = vec3(0.05, 0.05, 0.07);
  vec3 jadeBase = mix(vec3(0.20, 0.72, 0.64), vec3(0.56, 0.94, 0.80), 0.35 + 0.65 * brush);
  vec3 lowBase = mix(vec3(0.78, 0.12, 0.16), vec3(1.0, 0.36, 0.22), 0.35 + 0.65 * brush);
  vec3 goldLeaf = vec3(0.98, 0.86, 0.54);
  vec3 arcCol = mix(jadeBase, lowBase, uLow);
  arcCol = mix(arcCol, goldLeaf, clamp(tipGlow * 0.85 + goldHair * 0.45 * (1.0 - uLow), 0.0, 1.0));

  vec3 trackCol = mix(inkCol, vec3(0.42, 0.08, 0.10), uLow * 0.65);
  vec3 col = mix(inkCol, mix(trackCol, arcCol, filled), clamp(band * 0.95 + goldHair * 0.4, 0.0, 1.0));
  float alpha = inkHalo * mix(0.42, 0.56, uLow) + band * mix(0.28, 0.88, filled) + tipGlow * 0.35;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
}
`;

const DUST_RING_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DUST_RING_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uColor;
varying vec2 vUv;

float dHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float dNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dHash(i), dHash(i + vec2(1.0, 0.0)), f.x),
    mix(dHash(i + vec2(0.0, 1.0)), dHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  float ang = atan(q.y, q.x);
  float n = dNoise(vec2(ang * 3.8 + uSeed, r * 5.2 - uProgress * 2.5));
  float n2 = dNoise(q * 6.5 + vec2(uSeed, -uSeed));
  float ringCenter = mix(0.24, 0.86, uProgress);
  float halfW = mix(0.16, 0.24, uProgress);
  float d = abs(r - ringCenter);
  float band = 1.0 - smoothstep(halfW * 0.25, halfW * (0.85 + 0.45 * n), d);
  float puffs = smoothstep(0.24, 0.82, n * 0.65 + n2 * 0.35);
  float fade = smoothstep(0.0, 0.12, uProgress) * (1.0 - smoothstep(0.45, 1.0, uProgress));
  float alpha = band * (0.45 + 0.55 * puffs) * fade * 0.68;
  if (alpha < 0.01) discard;
  vec3 col = mix(uColor * 0.55, uColor * 1.18, puffs);
  gl_FragColor = vec4(col, alpha);
}
`;

const BLOOD_STREAK_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const BLOOD_STREAK_FRAG = `
precision mediump float;
varying vec2 vUv;
void main() {
  float y = vUv.y;
  float halfW = mix(0.05, 0.46, smoothstep(0.0, 0.72, y)) * (1.0 - smoothstep(0.76, 1.0, y));
  float dx = abs(vUv.x - 0.5);
  float body = 1.0 - smoothstep(halfW * 0.35, max(0.025, halfW), dx);
  float core = 1.0 - smoothstep(0.0, max(0.02, halfW * 0.48), dx);
  float along = smoothstep(0.0, 0.28, y) * (1.0 - smoothstep(0.90, 1.0, y));
  float alpha = body * along * 0.94;
  if (alpha < 0.02) discard;
  vec3 darkCrimson = vec3(0.62, 0.07, 0.11);
  vec3 vividCrimson = vec3(0.85, 0.15, 0.15);
  vec3 col = mix(darkCrimson, vividCrimson, clamp(core * 0.65 + y * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`;

export const LIFESTEAL_ORB_SLOTS = 16;
export const SHOCKWAVE_DUST_SLOTS = 4;

export function createBossCombatVfxP2(group) {
  const _dummyMat = new THREE.Matrix4();

  const footGeo = new THREE.PlaneGeometry(2.2, 2.2);
  footGeo.rotateX(-Math.PI / 2);
  const footMat = new THREE.ShaderMaterial({
    vertexShader: FOOT_RING_VERT,
    fragmentShader: FOOT_RING_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uProgress: { value: 1.0 },
      uLow: { value: 0.0 }
    }
  });
  const footMesh = new THREE.Mesh(footGeo, footMat);
  footMesh.visible = false;
  footMesh.frustumCulled = false;
  footMesh.name = 'heroStaminaArc';
  footMesh.renderOrder = 3;
  group.add(footMesh);

  const orbGeo = new THREE.PlaneGeometry(0.18, 0.88);
  const orbMat = new THREE.ShaderMaterial({
    vertexShader: BLOOD_STREAK_VERT,
    fragmentShader: BLOOD_STREAK_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending
  });
  const orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, LIFESTEAL_ORB_SLOTS);
  orbMesh.count = 0;
  orbMesh.frustumCulled = false;
  orbMesh.renderOrder = 11;
  group.add(orbMesh);

  const orbs = [];
  for (let i = 0; i < LIFESTEAL_ORB_SLOTS; i++) {
    orbs.push({ active: false, sx: 0, sy: 0.8, sz: 0, cx: 0, cy: 2.0, cz: 0, target: null, tx: 0, tz: 0, t: 0, dur: 0.36, scale: 1 });
  }
  let orbCursor = 0;

  const dustGeo = new THREE.PlaneGeometry(1, 1);
  dustGeo.rotateX(-Math.PI / 2);
  const dustSlots = [];
  for (let i = 0; i < SHOCKWAVE_DUST_SLOTS; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_RING_VERT,
      fragmentShader: DUST_RING_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      blending: THREE.NormalBlending,
      uniforms: {
        uProgress: { value: 1.0 },
        uSeed: { value: i * 3.71 },
        uColor: { value: new THREE.Color(0x6e645a) }
      }
    });
    const mesh = new THREE.Mesh(dustGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    group.add(mesh);
    dustSlots.push({ active: false, mesh, mat, age: 0, dur: 0.55, r0: 1.2, r1: 4.8 });
  }
  let dustCursor = 0;

  function syncHeroFootRing(x, z, state, dt, visible) {
    if (!visible || !state || (state.progress >= 1 && !state.low)) {
      footMesh.visible = false;
      return;
    }
    footMesh.visible = true;
    footMesh.position.set(x || 0, 0.05, z || 0);
    footMat.uniforms.uProgress.value = state.progress;
    footMat.uniforms.uLow.value = state.low ? 1.0 : 0.0;
  }

  function spawnLifestealOrbs(fromX, fromZ, target, opts = {}) {
    const reduced = !!opts.reducedMotion;
    const n = Math.max(1, Math.min(4, reduced ? 2 : (opts.count || 3)));
    const tx = target ? (target.x || 0) : (fromX || 0);
    const tz = target ? (target.z || 0) : (fromZ || 0);
    const dx = tx - fromX, dz = tz - fromZ;
    const perpX = -dz, perpZ = dx;
    const plen = Math.hypot(perpX, perpZ) || 1;
    const ux = perpX / plen, uz = perpZ / plen;
    for (let i = 0; i < n; i++) {
      const slot = orbs[orbCursor % LIFESTEAL_ORB_SLOTS];
      orbCursor = (orbCursor + 1) % LIFESTEAL_ORB_SLOTS;
      const side = (i % 2 === 0 ? 1 : -1) * (0.7 + (i * 0.45));
      slot.active = true;
      slot.sx = (fromX || 0) + (Math.random() - 0.5) * 0.5;
      slot.sy = 0.75 + Math.random() * 0.45;
      slot.sz = (fromZ || 0) + (Math.random() - 0.5) * 0.5;
      slot.cx = (fromX + tx) * 0.5 + ux * side * (reduced ? 0.35 : 1.1);
      slot.cy = reduced ? 1.1 : (1.7 + Math.random() * 0.65);
      slot.cz = (fromZ + tz) * 0.5 + uz * side * (reduced ? 0.35 : 1.1);
      slot.target = target || null;
      slot.tx = tx;
      slot.tz = tz;
      slot.t = 0;
      slot.dur = (reduced ? 0.24 : 0.34) + i * 0.045;
      slot.scale = 0.85 + Math.random() * 0.45;
    }
    return n;
  }

  function spawnShockwaveDust(x, z, opts = {}) {
    const slot = dustSlots[dustCursor % SHOCKWAVE_DUST_SLOTS];
    dustCursor = (dustCursor + 1) % SHOCKWAVE_DUST_SLOTS;
    const reduced = !!opts.reducedMotion;
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur != null ? opts.dur : (reduced ? 0.38 : 0.58);
    slot.r0 = opts.r0 != null ? opts.r0 : 1.2;
    slot.r1 = opts.r1 != null ? opts.r1 : (reduced ? 3.8 : 5.4);
    slot.mesh.visible = true;
    slot.mesh.position.set(x || 0, 0.042, z || 0);
    slot.mesh.scale.set(slot.r0 * 2, 1, slot.r0 * 2);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uSeed.value = Math.random() * 29.0;
    slot.mat.uniforms.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : 0x766a5e);
    return slot.mesh;
  }

  function step(dt) {
    const d = Math.max(0, dt || 0);
    let activeOrbs = 0;
    for (let i = 0; i < LIFESTEAL_ORB_SLOTS; i++) {
      const o = orbs[i];
      if (!o.active) continue;
      o.t += d;
      const u = o.t / Math.max(0.05, o.dur);
      if (u >= 1) {
        o.active = false;
        continue;
      }
      const tx = o.target ? (o.target.x || 0) : o.tx;
      const tz = o.target ? (o.target.z || 0) : o.tz;
      const inv = 1 - u;
      const px = inv * inv * o.sx + 2 * inv * u * o.cx + u * u * tx;
      const py = inv * inv * o.sy + 2 * inv * u * o.cy + u * u * 0.95;
      const pz = inv * inv * o.sz + 2 * inv * u * o.cz + u * u * tz;
      const vx = 2 * inv * (o.cx - o.sx) + 2 * u * (tx - o.cx);
      const vy = 2 * inv * (o.cy - o.sy) + 2 * u * (0.95 - o.cy);
      const vz = 2 * inv * (o.cz - o.sz) + 2 * u * (tz - o.cz);
      const vLen = Math.hypot(vx, vy, vz) || 1;
      const fx = vx / vLen, fy = vy / vLen, fz = vz / vLen;
      let rx = -fz, ry = 0, rz = fx;
      const rLen = Math.hypot(rx, ry, rz);
      if (rLen > 0.001) { rx /= rLen; rz /= rLen; } else { rx = 1; rz = 0; }
      const nx = fy * rz - fz * ry;
      const ny = fz * rx - fx * rz;
      const nz = fx * ry - fy * rx;
      const fade = u < 0.15 ? (u / 0.15) : (1.0 - 0.30 * u);
      const wSc = o.scale * fade;
      const lSc = o.scale * fade * Math.min(1.55, 0.85 + vLen * 0.08);
      if (_dummyMat.elements) {
        const e = _dummyMat.elements;
        e[0] = rx * wSc; e[1] = ry * wSc; e[2] = rz * wSc; e[3] = 0;
        e[4] = fx * lSc; e[5] = fy * lSc; e[6] = fz * lSc; e[7] = 0;
        e[8] = nx;       e[9] = ny;       e[10] = nz;      e[11] = 0;
        e[12] = px;      e[13] = py;      e[14] = pz;      e[15] = 1;
      } else if (_dummyMat.makeScale) {
        _dummyMat.makeScale(wSc, lSc, wSc);
        if (_dummyMat.setPosition) _dummyMat.setPosition(px, py, pz);
      }
      orbMesh.setMatrixAt(activeOrbs++, _dummyMat);
    }
    orbMesh.count = activeOrbs;
    if (activeOrbs > 0) orbMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SHOCKWAVE_DUST_SLOTS; i++) {
      const s = dustSlots[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / Math.max(0.05, s.dur);
      if (p >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - p, 2.2);
      const r = s.r0 + (s.r1 - s.r0) * ease;
      s.mesh.scale.set(r * 2, 1, r * 2);
      s.mat.uniforms.uProgress.value = p;
    }
  }

  function clear() {
    footMesh.visible = false;
    for (let i = 0; i < LIFESTEAL_ORB_SLOTS; i++) orbs[i].active = false;
    orbMesh.count = 0;
    for (let i = 0; i < SHOCKWAVE_DUST_SLOTS; i++) {
      dustSlots[i].active = false;
      dustSlots[i].mesh.visible = false;
    }
  }

  function dispose() {
    footGeo.dispose();
    footMat.dispose();
    group.remove(footMesh);
    orbGeo.dispose();
    orbMat.dispose();
    group.remove(orbMesh);
    dustGeo.dispose();
    for (let i = 0; i < SHOCKWAVE_DUST_SLOTS; i++) {
      dustSlots[i].mat.dispose();
      group.remove(dustSlots[i].mesh);
    }
  }

  return {
    footMesh,
    footMat,
    orbMesh,
    orbs,
    dustSlots,
    syncHeroFootRing,
    spawnLifestealOrbs,
    spawnShockwaveDust,
    step,
    clear,
    dispose
  };
}
