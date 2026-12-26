import * as THREE from 'three';

export const INK_SPLATTER_SLOTS = 12;

const SPLATTER_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SPLATTER_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uColor;
varying vec2 vUv;

float spH21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float spNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(spH21(i), spH21(i + vec2(1.0, 0.0)), f.x),
    mix(spH21(i + vec2(0.0, 1.0)), spH21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  float ang = atan(q.y, q.x);
  float n1 = spNoise(q * 3.4 + vec2(uSeed, -uSeed * 0.7));
  float n2 = spNoise(q * 7.2 + vec2(-uSeed * 1.3, uSeed * 1.1));
  float n3 = spNoise(q * 13.5 + vec2(uSeed * 2.1, uSeed * 0.5));
  float edgeR = 0.40 + 0.28 * n1 + 0.16 * n2 + 0.08 * sin(ang * 2.0 + uSeed);
  float core = 1.0 - smoothstep(edgeR * 0.48, edgeR * 0.98, r);
  float streaks = smoothstep(0.56, 0.84, spNoise(vec2(ang * 4.5 + uSeed, r * 3.2))) * (1.0 - smoothstep(0.40, 0.92, r)) * smoothstep(0.24, 0.48, r);
  float droplets = smoothstep(0.76, 0.90, n3) * (1.0 - smoothstep(0.35, 0.96, r));
  float blot = clamp(core + streaks * 0.55 + droplets * 0.85, 0.0, 1.0);
  float appear = smoothstep(0.0, 0.05, uProgress);
  float fade = 1.0 - smoothstep(0.55, 1.0, uProgress);
  float alpha = blot * appear * fade * 0.76;
  if (alpha < 0.015) discard;
  float wetSheen = smoothstep(0.45, 0.82, n2) * core * (1.0 - uProgress * 0.6);
  vec3 col = mix(vec3(0.006, 0.008, 0.014), uColor * 0.75, 0.25 + 0.35 * n1);
  col += vec3(0.05, 0.08, 0.10) * wetSheen;
  gl_FragColor = vec4(col, alpha);
}
`;

export function createInkSplatterPool(group, opts = {}) {
  const maxSlots = Math.max(1, opts.maxSlots || INK_SPLATTER_SLOTS);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const slots = [];
  for (let i = 0; i < maxSlots; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SPLATTER_VERT,
      fragmentShader: SPLATTER_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      blending: THREE.NormalBlending,
      uniforms: {
        uProgress: { value: 1 },
        uSeed: { value: i * 4.17 },
        uColor: { value: new THREE.Color(0x0b1018) },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    slots.push({ active: false, mesh, mat, age: 0, dur: 6.5 });
  }
  let cursor = 0;

  function spawn(x, z, o = {}) {
    const slot = slots[cursor % maxSlots];
    cursor = (cursor + 1) % maxSlots;
    const radius = o.radius != null ? o.radius : 1.35;
    const stretch = o.stretch != null ? o.stretch : (1.05 + Math.random() * 0.35);
    slot.active = true;
    slot.age = 0;
    slot.dur = o.dur != null ? o.dur : 6.5;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.028, z);
    slot.mesh.rotation.y = o.rotY != null ? o.rotY : Math.random() * Math.PI * 2;
    slot.mesh.scale.set(radius * 2.0 * stretch, 1, radius * 2.0);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uSeed.value = (o.seed != null ? o.seed : Math.random() * 31.0);
    slot.mat.uniforms.uColor.value.setHex(o.colorHex != null ? o.colorHex : 0x0b1018);
    return slot.mesh;
  }

  function step(dt) {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.active) continue;
      s.age += dt;
      const p = s.age / s.dur;
      if (p >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.mat.uniforms.uProgress.value = p;
    }
  }

  function clear() {
    for (let i = 0; i < slots.length; i++) {
      slots[i].active = false;
      slots[i].mesh.visible = false;
    }
    cursor = 0;
  }

  function dispose() {
    geo.dispose();
    for (let i = 0; i < slots.length; i++) {
      slots[i].mat.dispose();
      group.remove(slots[i].mesh);
    }
  }

  return { slots, maxSlots, spawn, step, clear, dispose };
}

let _contactShadowGeo = null;
let _contactShadowMat = null;

export function getContactShadowResources() {
  if (!_contactShadowGeo) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    g.userData.sharedGeom = true;
    _contactShadowGeo = g;
  }
  if (!_contactShadowMat && typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0.0, 'rgba(2,4,8,0.88)');
      g.addColorStop(0.36, 'rgba(3,5,10,0.62)');
      g.addColorStop(0.68, 'rgba(4,6,10,0.24)');
      g.addColorStop(1.0, 'rgba(4,6,10,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      const m = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      m.userData._sharedPropShadowMat = true;
      _contactShadowMat = m;
    }
  }
  return { geo: _contactShadowGeo, mat: _contactShadowMat };
}

const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();

export function createPropContactShadowInstancer(group, maxSlots) {
  const cap = Math.max(1, maxSlots | 0);
  const res = getContactShadowResources();
  if (!res.geo || !res.mat) return null;
  const im = new THREE.InstancedMesh(res.geo, res.mat, cap);
  im.name = 'scenery-contact-shadows';
  im.count = 0;
  im.frustumCulled = false;
  im.renderOrder = 1;
  im.matrixAutoUpdate = false;
  im.updateMatrix();
  group.add(im);
  return {
    mesh: im,
    add(x, z, diamX, diamZ) {
      if (im.count >= cap) return;
      _tmpPos.set(x, 0.025, z);
      _tmpQuat.identity();
      _tmpScale.set(diamX, 1, diamZ != null ? diamZ : diamX);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      im.setMatrixAt(im.count++, _tmpMat);
      im.instanceMatrix.needsUpdate = true;
    },
  };
}
