/**
 * v2/js/modules/simanShaderFx3d.js
 * 심안(SIMAN) v2.46 — 고해상도 수묵화 VFX 스프라이트 텍스처 10종 + Zero-GC 풀링 3D 이펙트 엔진
 *
 * 10종 수묵 텍스처 에셋 (v2/assets/fx-sumie/*.webp):
 *  - 주인공: slash_arc, lightning_arc, shock_ring, ward_lotus, fire_burst, frost_burst, jade_vortex
 *  - 보스:   boss_blood_slash, boss_blood_vortex, boss_crimson_crack
 *
 * 모바일 60fps & GPU 호환 원칙:
 *  - 모든 텍스처·메시·머티리얼은 초기화 시 1회 생성 후 풀에서 재사용 (런타임 new/dispose 0건)
 *  - 모든 메시 frustumCulled = false
 */
import * as THREE from 'three';

const FX_BASE = 'assets/fx-sumie/';
const FX_VER = '?v=v621';

/* ---------- 1. 3D Dissolve (적 처치 먹재·불씨 소멸) ---------- */
const DISSOLVE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DISSOLVE_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uSeed;
uniform float uEdgeWidth;
uniform vec3 uBodyCol;
uniform vec3 uEdgeCol;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float radial = length(vec2(centered.x * 1.25, centered.y * 0.92));
  if (radial > 1.0) discard;
  float n = fbm(vUv * 5.2 + vec2(uSeed, -uProgress * 2.2));
  float dissolve = n * 0.72 + (1.0 - vUv.y) * 0.28;
  float cut = uProgress * 1.15;
  if (dissolve < cut) discard;
  float edge = 1.0 - smoothstep(cut, cut + uEdgeWidth, dissolve);
  float softMask = 1.0 - smoothstep(0.28, 1.0, radial);
  vec3 col = mix(uBodyCol, uEdgeCol * 1.65, edge);
  float alpha = softMask * (1.0 - smoothstep(0.75, 1.0, uProgress)) * (0.70 + 0.30 * edge);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 2. 수묵 검기/뇌전 고속 스위프 스프라이트 셰이더 ---------- */
const SUMIE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SUMIE_SLASH_FRAG = /* glsl */`
precision mediump float;
uniform sampler2D uMap;
uniform float uProgress;
uniform float uOpacity;
uniform float uGain;
uniform vec3 uTint;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.02) discard;

  /* 고속 진행 와이프: 칼날이 0->1로 베고 지나간 뒤 먹물 꼬리가 자연스럽게 흩어짐 */
  float head = clamp(uProgress * 5.2 + 0.22, 0.0, 1.35);
  float tail = clamp((uProgress - 0.26) * 1.38, 0.0, 1.10);
  float sweep = (1.0 - smoothstep(head - 0.20, head + 0.02, vUv.x))
              * smoothstep(tail - 0.24, tail + 0.10, vUv.x);
  float fade = 1.0 - smoothstep(0.56, 1.0, uProgress);
  float flash = 1.0 + (1.0 - smoothstep(0.0, 0.24, uProgress)) * 0.55;

  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 col = tex.rgb * uTint * uGain * flash;
  col += (uTint * 0.85 + vec3(0.95, 0.92, 0.86)) * smoothstep(0.58, 0.96, lum) * 0.72 * flash;
  float alpha = clamp(tex.a * sweep * fade * uOpacity, 0.0, 0.98);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 3. 수묵 원형 폭발·소용돌이·빙결·화염·결계 스프라이트 셰이더 ---------- */
const SUMIE_BURST_FRAG = /* glsl */`
precision mediump float;
uniform sampler2D uMap;
uniform float uProgress;
uniform float uOpacity;
uniform float uGain;
uniform float uPulse;
uniform vec3 uTint;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.02) discard;

  float popIn = smoothstep(0.0, 0.08, uProgress);
  float fadeOut = 1.0 - smoothstep(0.62, 1.0, uProgress);
  float flash = 1.0 + (1.0 - smoothstep(0.0, 0.22, uProgress)) * 0.45 + uPulse * 0.65;

  float rad = length((vUv - 0.5) * 2.0);
  float edgeFeather = 1.0 - smoothstep(0.74, 0.99, rad);
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 col = tex.rgb * uTint * uGain * flash;
  col += (uTint * 0.90 + vec3(0.95, 0.90, 0.80)) * smoothstep(0.55, 0.95, lum) * 0.68 * flash;
  float alpha = clamp(tex.a * edgeFeather * popIn * fadeOut * uOpacity, 0.0, 0.96);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------- 4. 상시 호신 결계 수묵 연꽃 링 셰이더 ---------- */
const SUMIE_WARD_FRAG = /* glsl */`
precision mediump float;
uniform sampler2D uMap;
uniform float uTime;
uniform float uOpacity;
uniform float uPulse;
uniform vec3 uTint;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.02) discard;
  float breathe = 0.90 + 0.10 * sin(uTime * 3.2);
  vec3 col = tex.rgb * uTint * (1.22 + uPulse * 0.85) * breathe;
  float alpha = clamp(tex.a * uOpacity * (0.92 + uPulse * 0.25), 0.0, 0.96);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;


/* ---------- 4.5. Rust 16프레임(4x4) 물리 패스트레이싱 플립북 아틀라스 셰이더 (Zero-GC 1 Draw Call) ---------- */
const FLIPBOOK_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uFrame;
uniform float uOpacity;
uniform float uGain;
varying vec2 vUv;

void main() {
  float idx = clamp(floor(uFrame), 0.0, 15.0);
  float col = mod(idx, 4.0);
  float row = 3.0 - floor(idx / 4.0);
  vec2 cellUv = (vUv + vec2(col, row)) * 0.25;
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = tex.a * uOpacity;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(tex.rgb * uGain * 1.15, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function loadTex(loader, name) {
  const t = loader.load(FX_BASE + name + FX_VER);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  return t;
}

export class SimanShaderFx3D {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const isHigh = opts.quality === 'high';
    this.group = new THREE.Group();
    this.group.name = 'simanShaderFx3D';
    scene.add(this.group);

    /* 10종 고해상도 수묵 VFX 텍스처 1회 프리로드 */
    const loader = new THREE.TextureLoader();
    this._tex = {
      slash:       loadTex(loader, 'slash_arc.webp'),
      lightning:   loadTex(loader, 'lightning_arc.webp'),
      bossSlash:   loadTex(loader, 'boss_blood_slash.webp'),
      shock:       loadTex(loader, 'shock_ring.webp'),
      fire:        loadTex(loader, 'fire_burst.webp'),
      frost:       loadTex(loader, 'frost_burst.webp'),
      jadeVortex:  loadTex(loader, 'jade_vortex.webp'),
      bossVortex:  loadTex(loader, 'boss_blood_vortex.webp'),
      bossCrack:   loadTex(loader, 'boss_crimson_crack.webp'),
      ward:        loadTex(loader, 'ward_lotus.webp'),
      impactFlip:  loadTex(loader, 'vfx_impact_flipbook.webp'),
      inkFlip:     loadTex(loader, 'vfx_ink_burst_flipbook.webp'),
      frostFlip:   loadTex(loader, 'vfx_frost_shatter_flipbook.webp'),
      bloodFlip:   loadTex(loader, 'vfx_blood_vortex_flipbook.webp'),
    };

    this._plane1 = new THREE.PlaneGeometry(1, 1);
    this._plane1.rotateX(-Math.PI * 0.5);
    this._plane2 = new THREE.PlaneGeometry(2, 2);
    this._plane2.rotateX(-Math.PI * 0.5);

    /* 1) 3D Dissolve 풀 (적 처치 먹재·불씨) */
    this._disGeo = new THREE.PlaneGeometry(1.45, 2.25);
    this._dissolves = [];
    for (let i = 0; i < (isHigh ? 8 : 5); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: DISSOLVE_VERT, fragmentShader: DISSOLVE_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: {
          uProgress: { value: 0 }, uSeed: { value: 0 }, uEdgeWidth: { value: 0.16 },
          uBodyCol: { value: new THREE.Color(0x1b1d26) }, uEdgeCol: { value: new THREE.Color(0xff9a44) }
        }
      });
      const mesh = new THREE.Mesh(this._disGeo, mat);
      mesh.visible = false; mesh.renderOrder = 8; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._dissolves.push({ active: false, age: 0, dur: 0.55, rise: 0.9, mesh, mat });
    }

    /* 2) 수묵 검기/뇌전/보스 혈월 참격 슬래시 풀 */
    this._brushes = [];
    for (let i = 0; i < (isHigh ? 8 : 5); i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SUMIE_VERT, fragmentShader: SUMIE_SLASH_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          uMap: { value: this._tex.slash },
          uProgress: { value: 0 }, uOpacity: { value: 0.96 }, uGain: { value: 1.25 },
          uTint: { value: new THREE.Color(0xffffff) }
        }
      });
      const mesh = new THREE.Mesh(this._plane1, mat);
      mesh.visible = false; mesh.renderOrder = 12; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._brushes.push({ active: false, age: 0, dur: 0.48, mesh, mat });
    }

    /* 3) 수묵 원형 버스트 공용 풀 (충격파·화염·빙결·독·균열·물결·소용돌이·보스 기믹) */
    this._bursts = [];
    const burstCount = isHigh ? 24 : 16;
    for (let i = 0; i < burstCount; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SUMIE_VERT, fragmentShader: SUMIE_BURST_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          uMap: { value: this._tex.shock },
          uProgress: { value: 0 }, uOpacity: { value: 0.95 }, uGain: { value: 1.22 }, uPulse: { value: 0 },
          uTint: { value: new THREE.Color(0xffffff) }
        }
      });
      const mesh = new THREE.Mesh(this._plane2, mat);
      mesh.visible = false; mesh.renderOrder = 7; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._bursts.push({
        active: false, age: 0, dur: 0.6, r0: 0.8, r1: 3.0, spin: 0, easePow: 2.4,
        mesh, mat
      });
    }

    /* 4) 주인공 상시 호신 결계 (수묵 청옥 연꽃 방어막 링) */
    this._heroShieldMat = new THREE.ShaderMaterial({
      vertexShader: SUMIE_VERT, fragmentShader: SUMIE_WARD_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
      uniforms: {
        uMap: { value: this._tex.ward },
        uTime: { value: 0 }, uOpacity: { value: 0.92 }, uPulse: { value: 0 },
        uTint: { value: new THREE.Color(0xffffff) }
      }
    });
    this._heroShield = new THREE.Mesh(this._plane2, this._heroShieldMat);
    this._heroShield.visible = false;
    this._heroShield.renderOrder = 10; this._heroShield.frustumCulled = false;
    this.group.add(this._heroShield);
    this._heroPulse = 0;

    /* 5) Rust 16프레임 패스트레이싱 플립북 Zero-GC 풀 (1 Draw Call / 이펙트) */
    this._flipbooks = [];
    const fbCount = isHigh ? 6 : 4;
    for (let i = 0; i < fbCount; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SUMIE_VERT, fragmentShader: FLIPBOOK_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          uMap: { value: this._tex.impactFlip },
          uFrame: { value: 0 }, uOpacity: { value: 0.96 }, uGain: { value: 1.25 }
        }
      });
      const mesh = new THREE.Mesh(this._plane2, mat);
      mesh.visible = false; mesh.renderOrder = 11; mesh.frustumCulled = false;
      this.group.add(mesh);
      this._flipbooks.push({ active: false, age: 0, dur: 0.48, spin: 0, mesh, mat });
    }

    /* 6) Rust Forma 3D 커스텀 VFX 메쉬 풀 (지면 암반 파열 · 3D 갈래 뇌전 · 3D 곡면 검기) — 비동기 논블로킹 로드 */
    this._vfxPools = { eruption: [], lightning: [], slashArc: [] };
    this._disposed = false;
    import('../glbprops.js' + FX_VER).then(async ({ loadPropModel, clonePropModel }) => {
      if (this._disposed) return;
      const defs = [
        ['eruption',  'forma_vfx_eruption.glb',  isHigh ? 4 : 2],
        ['lightning', 'forma_vfx_lightning.glb', isHigh ? 4 : 2],
        ['slashArc',  'forma_vfx_slash_arc.glb', isHigh ? 4 : 2],
      ];
      await Promise.all(defs.map(async ([key, file, count]) => {
        try {
          const tpl = await loadPropModel(file);
          if (!tpl || this._disposed) return;
          for (let i = 0; i < count; i++) {
            const obj = clonePropModel(tpl);
            obj.visible = false;
            obj.traverse((c) => {
              if (c.isMesh) { c.castShadow = false; c.receiveShadow = false; c.frustumCulled = false; }
            });
            this.group.add(obj);
            this._vfxPools[key].push({ active: false, age: 0, dur: 0.55, baseScale: 1.0, obj });
          }
        } catch (_) { /* non-fatal fallback */ }
      }));
    }).catch(() => {});

    /* 7) Zero-GC 3-Light 동적 원소 포인트라이트 풀 (실사 1K PBR 바닥 노멀·젖은 반사 실시간 조명, visible 상시 true로 셰이더 재컴파일 0) */
    this._vfxLights = [];
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 16.5, 1.85);
      light.castShadow = false;
      light.visible = true;
      this.group.add(light);
      this._vfxLights.push({ active: false, age: 0, dur: 0.38, peak: 8.5, light });
    }

    this._t = 0;
  }

  /** Zero-GC 동적 원소 광원 섬광 스폰 */
  spawnLightFlash(x, z, colorHex, peak = 5.5, dur = 0.34, y = 1.15) {
    if (!this._vfxLights || !this._vfxLights.length) return;
    let slot = this._vfxLights.find((s) => !s.active);
    if (!slot) slot = this._vfxLights.reduce((a, b) => (a.age > b.age ? a : b));
    slot.active = true;
    slot.age = 0;
    slot.dur = dur;
    slot.peak = peak;
    slot.light.color.setHex(colorHex);
    slot.light.position.set(x, y, z);
    slot.light.intensity = peak * 1.45;
    slot.peak = peak * 1.45;
  }

  /** Rust 16프레임 패스트레이싱 플립북 스폰 (Zero-GC) */
  spawnFlipbook(x, z, kind = 'impact', opts = {}) {
    if (!this._flipbooks || !this._flipbooks.length) return;
    let slot = this._flipbooks.find((s) => !s.active);
    if (!slot) slot = this._flipbooks.reduce((a, b) => (a.age > b.age ? a : b));
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.46;
    slot.spin = opts.spin != null ? opts.spin : (kind === 'ink' ? 1.2 : 0.35);
    const r = opts.r || 2.6;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.44, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(r);
    slot.mesh.visible = true;
    slot.mat.uniforms.uMap.value =
      kind === 'ink'   ? this._tex.inkFlip :
      kind === 'frost' ? this._tex.frostFlip :
      kind === 'blood' ? this._tex.bloodFlip :
      this._tex.impactFlip;
    slot.mat.uniforms.uFrame.value = 0;
    slot.mat.uniforms.uOpacity.value = opts.opacity != null ? opts.opacity : 0.96;
    slot.mat.uniforms.uGain.value = opts.gain != null ? opts.gain : 1.52;
  }

  /** Rust Forma 3D 커스텀 VFX 메쉬 스폰 (Zero-GC 풀 재사용) */
  _spawnVfxMesh(poolKey, x, y, z, opts = {}) {
    const pool = this._vfxPools && this._vfxPools[poolKey];
    if (!pool || !pool.length) return;
    let slot = pool.find((s) => !s.active);
    if (!slot) slot = pool.reduce((a, b) => (a.age > b.age ? a : b));
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.45;
    slot.baseScale = opts.scale != null ? opts.scale : 1.0;
    slot.obj.position.set(x, y, z);
    slot.obj.rotation.set(opts.rx || 0, opts.ry != null ? opts.ry : (Math.random() * Math.PI * 2), opts.rz || 0);
    slot.obj.scale.setScalar(slot.baseScale);
    slot.obj.visible = true;
  }

  _allocBurst() {
    for (let i = 0; i < this._bursts.length; i++) {
      if (!this._bursts[i].active) return this._bursts[i];
    }
    /* 가장 오래된 슬롯 재사용 */
    let oldest = this._bursts[0];
    for (let i = 1; i < this._bursts.length; i++) {
      if (this._bursts[i].age > oldest.age) oldest = this._bursts[i];
    }
    return oldest;
  }

  _spawnBurst(x, z, tex, opts = {}) {
    const s = this._allocBurst();
    s.active = true;
    s.age = 0;
    s.dur = opts.dur || 0.7;
    s.r0 = opts.r0 != null ? opts.r0 : 0.7;
    s.r1 = opts.r1 != null ? opts.r1 : 3.0;
    s.spin = opts.spin != null ? opts.spin : 0.45;
    s.easePow = opts.easePow != null ? opts.easePow : 2.6;
    s.mesh.position.set(x, opts.y != null ? opts.y : 0.16, z);
    s.mesh.rotation.set(0, opts.rot != null ? opts.rot : (Math.random() * Math.PI * 2), 0);
    s.mesh.scale.setScalar(s.r0);
    s.mesh.renderOrder = opts.renderOrder != null ? opts.renderOrder : 7;
    s.mesh.visible = true;
    const u = s.mat.uniforms;
    u.uMap.value = tex;
    u.uProgress.value = 0;
    u.uOpacity.value = opts.opacity != null ? opts.opacity : 0.96;
    u.uGain.value = opts.gain != null ? opts.gain : 1.24;
    u.uPulse.value = opts.pulse != null ? opts.pulse : 0.25;
    if (opts.tintHex != null) u.uTint.value.setHex(opts.tintHex);
    else u.uTint.value.setHex(0xffffff);
  }

  /** 적·보스 처치 시 먹재·불씨 3D 디졸브 소멸 */
  spawnDissolve(x, z, opts = {}) {
    let slot = null;
    for (let i = 0; i < this._dissolves.length; i++) {
      if (!this._dissolves[i].active) { slot = this._dissolves[i]; break; }
    }
    if (!slot) slot = this._dissolves[0];
    slot.active = true; slot.age = 0;
    slot.dur = opts.dur || 0.56;
    slot.rise = opts.rise != null ? opts.rise : 0.85;
    const sc = opts.scale != null ? opts.scale : 1.0;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 1.05 * sc, z);
    slot.mesh.scale.setScalar(sc);
    slot.mesh.visible = true;
    const u = slot.mat.uniforms;
    u.uProgress.value = 0;
    u.uSeed.value = Math.random() * 50;
    u.uBodyCol.value.setHex(opts.bodyHex != null ? opts.bodyHex : 0x1a1c24);
    u.uEdgeCol.value.setHex(opts.edgeHex != null ? opts.edgeHex : 0xff9a44);
  }

  /** 수묵 먹물 튐·패링·자세 붕괴 충격파 링 */
  spawnShockwave(x, z, opts = {}) {
    const isFire = opts.colorHex === 0xff6a28 || opts.colorHex === 0xff6232 || opts.colorHex === 0xff542e || opts.colorHex === 0xff5a22;
    const tex = isFire ? this._tex.fire : this._tex.shock;
    const tint = (opts.tintHex != null) ? opts.tintHex : (opts.colorHex != null ? opts.colorHex : 0xffffff);
    this._spawnBurst(x, z, tex, {
      r0: (opts.r0 != null ? opts.r0 : 0.8) * 0.9,
      r1: (opts.r1 != null ? opts.r1 : 4.8) * 0.95,
      dur: Math.max(0.42, opts.dur || 0.48),
      y: opts.y != null ? opts.y : 0.18,
      spin: isFire ? 2.2 : 0.65,
      easePow: 3.0,
      gain: 1.28,
      tintHex: tint,
      renderOrder: 8
    });
  }

  /** 주인공 호신 결계 수묵 청옥 연꽃 방어막 동기화 */
  syncHeroShield(x, z, active, hitPulse) {
    if (hitPulse) this._heroPulse = 1.0;
    if (!active && this._heroPulse <= 0.01) {
      this._heroShield.visible = false;
      return;
    }
    this._heroShield.visible = true;
    this._heroShield.position.set(x, 0.22, z);
    const s = 1.55 + this._heroPulse * 0.45;
    this._heroShield.scale.setScalar(s);
    this._heroShieldMat.uniforms.uOpacity.value = active ? 0.92 : (this._heroPulse * 0.95);
    this._heroShieldMat.uniforms.uPulse.value = this._heroPulse;
  }

  /** 패링·보스 방어 수묵 결계 펄스 */
  spawnBarrierPulse(x, z, opts = {}) {
    const isBoss = opts.colorHex === 0xd83830 || opts.colorHex === 0xd83a32;
    this._spawnBurst(x, z, isBoss ? this._tex.bossVortex : this._tex.ward, {
      r0: opts.r0 != null ? opts.r0 : 1.0,
      r1: (opts.r1 != null ? opts.r1 : 2.2) * 1.15,
      dur: opts.dur || 0.48,
      y: 0.24,
      spin: isBoss ? -2.4 : 1.8,
      easePow: 2.5,
      gain: 1.35,
      renderOrder: 10
    });
  }

  /** 수묵 갈필 일섬 검기 / Z 번개 뇌전 / 보스 혈월 참격 */
  spawnDryBrushSlash(x0, z0, x1, z1, opts = {}) {
    if (!this._brushes || !this._brushes.length) return;
    let slot = null;
    for (let i = 0; i < this._brushes.length; i++) {
      if (!this._brushes[i].active) { slot = this._brushes[i]; break; }
    }
    if (!slot) slot = this._brushes[0];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.max(1.4, Math.hypot(dx, dz));
    const ang = Math.atan2(dz, dx);
    slot.active = true; slot.age = 0; slot.dur = opts.dur || 0.48;
    slot.mesh.position.set((x0 + x1) * 0.5, opts.y != null ? opts.y : 0.34, (z0 + z1) * 0.5);
    slot.mesh.rotation.set(0, -ang, 0);
    const w = (opts.width || 2.2) * 1.45;
    slot.mesh.scale.set(len * 1.24, 1.0, w);
    slot.mesh.visible = true;

    const kind = opts.kind || 'slash';
    const tex = kind === 'lightning' ? this._tex.lightning : (kind === 'boss' ? this._tex.bossSlash : this._tex.slash);
    const u = slot.mat.uniforms;
    u.uMap.value = tex;
    u.uProgress.value = 0;
    u.uOpacity.value = 0.98;
    u.uGain.value = kind === 'lightning' ? 1.38 : 1.26;
    if (kind === 'slash' && opts.edgeHex != null && opts.edgeHex !== 0xffd26a) {
      /* 원소별 은은한 틴트 (화염/빙결/독) */
      if (!this._whiteCol) this._whiteCol = new THREE.Color(0xffffff);
      u.uTint.value.setHex(opts.edgeHex).lerp(this._whiteCol, 0.45);
    } else {
      u.uTint.value.setHex(0xffffff);
    }
    if (kind === 'lightning') {
      this._spawnVfxMesh('lightning', x1, 0.05, z1, { dur: 0.28, scale: Math.min(1.5, Math.max(0.85, len * 0.22)) });
      this.spawnLightFlash(x1, z1, 0x66e0ff, 6.8, 0.26, 1.4);
    } else if (kind === 'slash') {
      this._spawnVfxMesh('slashArc', (x0 + x1) * 0.5, 0.55, (z0 + z1) * 0.5, { dur: 0.24, scale: Math.min(1.35, Math.max(0.75, len * 0.26)), ry: -ang });
      const rawLen = Math.hypot(dx, dz);
      const backDist = Math.min(1.0, rawLen * 0.5);
      const lx = rawLen > 1e-4 ? x1 - (dx / rawLen) * backDist : x1;
      const lz = rawLen > 1e-4 ? z1 - (dz / rawLen) * backDist : z1;
      this.spawnLightFlash(lx, lz, opts.edgeHex || 0xffc86a, 4.6, 0.20, 1.15);
    } else if (kind === 'boss') {
      this.spawnLightFlash(x1, z1, 0xff3e2e, 5.6, 0.24, 1.25);
    }
  }

  /** 수묵 독기·먹물 번짐 (청옥·자색 소용돌이) */
  spawnInkBloom(x, z, opts = {}) {
    const isBossFire = opts.rimHex === 0xff5a38;
    const r = opts.r || 2.2;
    this._spawnBurst(x, z, isBossFire ? this._tex.fire : this._tex.jadeVortex, {
      r0: r * 0.35,
      r1: r * 1.08,
      dur: opts.dur || 1.5,
      y: opts.y != null ? opts.y : 0.15,
      tintHex: opts.tintHex,
      spin: isBossFire ? 1.2 : 0.95,
      easePow: 3.2,
      gain: 1.18,
      opacity: 0.90,
      renderOrder: 5
    });
    this.spawnFlipbook(x, z, isBossFire ? 'impact' : 'ink', { r: r * 1.12, dur: 0.46, y: 0.24 });
    this.spawnLightFlash(x, z, isBossFire ? 0xff6a28 : 0x38f0c8, 4.8, 0.32, 1.0);
  }

  /** 회전참(@) 청옥 소용돌이 & 보스 흑월 흡인·혈월 멸살 진홍 소용돌이 */
  spawnVortex(x, z, opts = {}) {
    const isHeroJade = opts.colorHex === 0x38d8c0 || opts.colorHex === 0x4eead0;
    const r = opts.r || 4.8;
    this._spawnBurst(x, z, isHeroJade ? this._tex.jadeVortex : this._tex.bossVortex, {
      r0: r * 0.45,
      r1: r * 1.05,
      dur: opts.dur || 1.6,
      y: opts.y != null ? opts.y : 0.20,
      spin: isHeroJade ? 3.2 : -2.6,
      easePow: 2.2,
      gain: 1.28,
      opacity: 0.94,
      renderOrder: 6
    });
    this.spawnFlipbook(x, z, isHeroJade ? 'ink' : 'blood', { r: r * 0.92, dur: 0.54, y: 0.26, spin: isHeroJade ? 1.6 : -1.8 });
    this.spawnLightFlash(x, z, isHeroJade ? 0x38f0c8 : 0xe8244c, 5.4, 0.40, 1.1);
  }

  /** 수묵 화염 폭발 & 보스 대지 강타·혈월 잔화 지면 균열 */
  spawnGroundCrack(x, z, opts = {}) {
    const isFire = opts.glowHex === 0xff622e || opts.kind === 'fire';
    const r = opts.r || 3.4;
    this._spawnBurst(x, z, isFire ? this._tex.fire : this._tex.bossCrack, {
      r0: r * 0.42,
      r1: r * 1.06,
      dur: opts.dur || 1.45,
      y: opts.y != null ? opts.y : 0.16,
      spin: isFire ? 1.8 : 0.08,
      easePow: 3.6,
      gain: 1.24,
      opacity: 0.96,
      renderOrder: 6
    });
    this.spawnFlipbook(x, z, 'impact', { r: r * 1.12, dur: 0.48, y: 0.26 });
    this._spawnVfxMesh('eruption', x, 0.0, z, { dur: 0.62, scale: Math.min(1.55, Math.max(0.78, r * 0.34)) });
    this.spawnLightFlash(x, z, 0xff7824, 6.4, 0.38, 1.2);
  }

  /** 강물 착지 수묵 물결 파동 */
  spawnWaterRipple(x, z, opts = {}) {
    const r = opts.r || 3.0;
    this._spawnBurst(x, z, this._tex.shock, {
      r0: r * 0.25,
      r1: r * 1.05,
      dur: opts.dur || 0.80,
      y: opts.y != null ? opts.y : 0.17,
      spin: 0.4,
      easePow: 2.4,
      gain: 1.15,
      opacity: 0.78,
      tintHex: 0xaef0ff,
      renderOrder: 6
    });
  }

  /** 수묵 빙결 서리 결정 폭발 */
  spawnFrostPlate(x, z, opts = {}) {
    const r = opts.r || 2.6;
    this._spawnBurst(x, z, this._tex.frost, {
      r0: r * 0.35,
      r1: r * 1.08,
      dur: opts.dur || 1.55,
      y: opts.y != null ? opts.y : 0.17,
      spin: 0.25,
      easePow: 3.5,
      gain: 1.26,
      opacity: 0.95,
      renderOrder: 6
    });
    this.spawnFlipbook(x, z, 'frost', { r: r * 1.05, dur: 0.48, y: 0.24, spin: 0.35 });
    this.spawnLightFlash(x, z, 0x70d8ff, 5.2, 0.34, 1.0);
  }

  update(dt, camera) {
    const d = Math.min(0.05, Math.max(0, Number(dt || 0.016)));
    this._t += d;

    if (this._heroPulse > 0) {
      this._heroPulse = Math.max(0, this._heroPulse - d * 2.8);
    }
    if (this._heroShield.visible) {
      this._heroShieldMat.uniforms.uTime.value = this._t;
      this._heroShield.rotation.y += d * 0.75;
    }

    for (let i = 0; i < this._dissolves.length; i++) {
      const s = this._dissolves[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
      s.mesh.position.y += s.rise * d;
      if (camera) s.mesh.quaternion.copy(camera.quaternion);
    }

    for (let i = 0; i < this._brushes.length; i++) {
      const s = this._brushes[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._bursts.length; i++) {
      const s = this._bursts[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, s.easePow);
      s.mesh.scale.setScalar(s.r0 + (s.r1 - s.r0) * ease);
      if (s.spin) s.mesh.rotation.y += s.spin * d;
      s.mat.uniforms.uProgress.value = p;
    }

    for (let i = 0; i < this._flipbooks.length; i++) {
      const s = this._flipbooks[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.mesh.visible = false; continue; }
      s.mat.uniforms.uFrame.value = Math.min(15, p * 16.0);
      if (s.spin) s.mesh.rotation.y += s.spin * d;
    }

    const erupPool = this._vfxPools.eruption;
    for (let i = 0; i < erupPool.length; i++) {
      const s = erupPool[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.obj.visible = false; continue; }
      const popY = p < 0.18 ? (0.15 + 0.85 * (p / 0.18)) : Math.max(0.02, 1.0 - Math.pow((p - 0.18) / 0.82, 1.8));
      s.obj.scale.set(s.baseScale, s.baseScale * popY, s.baseScale);
    }

    const boltPool = this._vfxPools.lightning;
    for (let i = 0; i < boltPool.length; i++) {
      const s = boltPool[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.obj.visible = false; continue; }
      const xz = s.baseScale * Math.max(0.08, 1.0 - p * 0.85);
      s.obj.scale.set(xz, s.baseScale, xz);
      s.obj.rotation.y += d * 12.0;
    }

    const arcPool = this._vfxPools.slashArc;
    for (let i = 0; i < arcPool.length; i++) {
      const s = arcPool[i];
      if (!s.active) continue;
      s.age += d;
      const p = s.age / s.dur;
      if (p >= 1) { s.active = false; s.obj.visible = false; continue; }
      const grow = s.baseScale * (0.72 + 0.55 * p);
      const thin = Math.max(0.05, 1.0 - p);
      s.obj.scale.set(grow, thin, grow);
      s.obj.rotation.y -= d * 5.2;
    }

    if (this._vfxLights) {
      for (let i = 0; i < this._vfxLights.length; i++) {
        const s = this._vfxLights[i];
        if (!s.active) continue;
        s.age += d;
        const p = s.age / s.dur;
        if (p >= 1) { s.active = false; s.light.intensity = 0; continue; }
        s.light.intensity = s.peak * Math.pow(1 - p, 1.8);
      }
    }
  }

  dispose() {
    Object.values(this._tex).forEach((t) => { if (t && t.dispose) t.dispose(); });
    this._plane1.dispose();
    this._plane2.dispose();
    this._disGeo.dispose();
    this._heroShieldMat.dispose();
    this._dissolves.forEach((s) => s.mat.dispose());
    this._brushes.forEach((s) => s.mat.dispose());
    this._disposed = true;
    this._bursts.forEach((s) => s.mat.dispose());
    if (this._flipbooks) this._flipbooks.forEach((s) => s.mat.dispose());
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
