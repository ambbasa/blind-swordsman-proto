/* v2/js/modules/vfxLabFx.js — VFX.LAB (MIT, Spellbound Labs) 스타일라이즈 3D GLSL 셰이더 이펙트 엔진 (Zero-GC 풀링) */
/* Zero CJK Hanja, WebGL1/WebGL2 호환, 프리멀티플라이드 하이브리드 블렌딩(먹물+발광 동시 표현) */

const TAU = Math.PI * 2;
const POOL_SIZE = 24;

function surfGeo(THREE, fn, su, sv) {
  const pos = [], uvs = [], idx = [];
  for (let iv = 0; iv <= sv; iv++) {
    const v = iv / sv;
    for (let iu = 0; iu <= su; iu++) {
      const u = iu / su;
      const p = fn(u, v);
      pos.push(p[0], p[1], p[2]);
      uvs.push(u, v);
    }
  }
  const row = su + 1;
  for (let iv = 0; iv < sv; iv++) {
    for (let iu = 0; iu < su; iu++) {
      const a = iv * row + iu;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

function spikesGeo(THREE, count, inner) {
  const pos = [], uvs = [], idx = [];
  let s = 1337;
  const rnd = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + (rnd() - 0.5) * 0.22;
    const len = 0.65 + rnd() * 0.55;
    const w = 0.06 + rnd() * 0.08;
    const tilt = 0.08 + rnd() * 0.42;
    const r0 = inner * (0.7 + rnd() * 0.4);
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = -sa, pz = ca;
    const x0 = ca * r0, z0 = sa * r0;
    const x1 = ca * (r0 + len), y1 = tilt * len, z1 = sa * (r0 + len);
    const base = i * 3;
    pos.push(
      x0 - px * w, 0.04, z0 - pz * w,
      x0 + px * w, 0.04, z0 + pz * w,
      x1, y1, z1
    );
    uvs.push(0, 0, 1, 0, 0.5, 1);
    idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

const VFX_VS = [
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}'
].join('\n');

/* VFX.LAB G_SURF 기반 프로시저럴 스타일라이즈 셰이더 (clouds / flames / cells / sigil / streaks / waves) */
const VFX_FS = [
  'precision mediump float;',
  'uniform float uTime;',
  'uniform float uProg;',
  'uniform float uNoiseType;',
  'uniform float uDistort;',
  'uniform float uFill;',
  'uniform float uSoft;',
  'uniform float uEdgeBoost;',
  'uniform float uCore;',
  'uniform float uIntensity;',
  'uniform float uAdditive;',
  'uniform float uAlpha;',
  'uniform vec2 uTile;',
  'uniform vec2 uScroll;',
  'uniform vec3 uColA;',
  'uniform vec3 uColB;',
  'uniform vec3 uColCore;',
  'varying vec2 vUv;',
  'float h21(vec2 p) {',
  '  p = fract(p * vec2(123.34, 456.21));',
  '  p += dot(p, p + 45.32);',
  '  return fract(p.x * p.y);',
  '}',
  'float vnP(vec2 p, float per) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float x0 = mod(i.x, per);',
  '  float x1 = mod(i.x + 1.0, per);',
  '  return mix(mix(h21(vec2(x0, i.y)), h21(vec2(x1, i.y)), f.x),',
  '             mix(h21(vec2(x0, i.y + 1.0)), h21(vec2(x1, i.y + 1.0)), f.x), f.y);',
  '}',
  'float fbmP(vec2 p, float per) {',
  '  float a = 0.5;',
  '  float s = 0.0;',
  '  for (int i = 0; i < 4; i++) {',
  '    s += a * vnP(p, per);',
  '    p *= 2.0;',
  '    p.y += 7.3;',
  '    per *= 2.0;',
  '    a *= 0.5;',
  '  }',
  '  return s / 0.9375;',
  '}',
  'float voroP(vec2 p, float per) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  float md = 1.0;',
  '  for (int y = -1; y <= 1; y++) {',
  '    for (int x = -1; x <= 1; x++) {',
  '      vec2 g = vec2(float(x), float(y));',
  '      vec2 c = i + g;',
  '      c.x = mod(c.x, per);',
  '      vec2 o = vec2(h21(c), h21(c + 19.7));',
  '      md = min(md, length(g + o - f));',
  '    }',
  '  }',
  '  return md;',
  '}',
  'float pattern(vec2 q, float per) {',
  '  if (uNoiseType < 0.5) {',
  '    return smoothstep(0.18, 0.82, fbmP(q, per));',
  '  } else if (uNoiseType < 1.5) {',
  '    float n = fbmP(q, per);',
  '    n = 1.0 - abs(2.0 * n - 1.0);',
  '    return smoothstep(0.15, 0.85, n * n);',
  '  } else if (uNoiseType < 2.5) {',
  '    float v = voroP(q, per);',
  '    return clamp(pow(clamp(1.0 - v, 0.0, 1.0), 1.6), 0.0, 1.0);',
  '  } else if (uNoiseType < 3.5) {',
  '    float n = vnP(vec2(q.x * 4.0, q.y * 0.25), per * 4.0) * 0.65 + vnP(vec2(q.x * 9.0, q.y * 0.5 + 3.1), per * 9.0) * 0.35;',
  '    return smoothstep(0.18, 0.82, n * n * 1.75);',
  '  } else {',
  '    float n = 0.5 + 0.5 * sin(6.28318 * (q.y + 0.25 * sin(6.28318 * q.x) + 0.42 * fbmP(q, per)));',
  '    return smoothstep(0.15, 0.85, n);',
  '  }',
  '}',
  'void main() {',
  '  float per = max(2.0, floor(uTile.x + 0.5));',
  '  vec2 q = vUv * uTile - uTime * uScroll;',
  '  if (uDistort > 0.001) {',
  '    float dn = fbmP(vUv * (uTile * 0.85) - uTime * (uScroll * 0.7), per);',
  '    q += (dn - 0.5) * uDistort;',
  '  }',
  '  float n = pattern(q, per);',
  '  float edgeV = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));',
  '  float v = mix(n, 1.0, uFill) * edgeV;',
  '  float dissolve = smoothstep(0.28, 1.0, uProg);',
  '  float thr = mix(0.12, 1.04, dissolve);',
  '  float a = smoothstep(thr - uSoft, thr + uSoft, v);',
  '  float vr = clamp((v - thr) / max(0.01, 1.0 - thr), 0.0, 1.0);',
  '  vec3 col = mix(uColA, uColB, vr);',
  '  float rim = 1.0 - smoothstep(thr + uSoft, thr + uSoft + 0.14, v);',
  '  col *= 1.0 + uEdgeBoost * rim;',
  '  float coreMask = smoothstep(0.55, 0.88, vr);',
  '  col = mix(col, uColCore, coreMask * uCore);',
  '  float fadeIn = smoothstep(0.0, 0.12, uProg);',
  '  float fadeOut = 1.0 - smoothstep(0.62, 1.0, uProg);',
  '  a *= fadeIn * fadeOut * uAlpha;',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col * uIntensity * a, a * (1.0 - uAdditive));',
  '}'
].join('\n');

export class VfxLabFx3D {
  constructor(THREE, scene, opts) {
    this.THREE = THREE;
    this.scene = scene;
    this.quality = (opts && opts.quality) || 'high';
    this.geos = {
      disc: surfGeo(THREE, (u, v) => [Math.cos(u * TAU) * v, 0, Math.sin(u * TAU) * v], 48, 12),
      cylinder: surfGeo(THREE, (u, v) => { const r = 1.0 - 0.35 * v; return [Math.cos(u * TAU) * r, v, Math.sin(u * TAU) * r]; }, 40, 16),
      dome: surfGeo(THREE, (u, v) => { const c = Math.cos(v * Math.PI * 0.5); return [Math.cos(u * TAU) * c, Math.sin(v * Math.PI * 0.5), Math.sin(u * TAU) * c]; }, 36, 14),
      spikes: spikesGeo(THREE, 22, 0.35)
    };
    this.pool = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VFX_VS,
        fragmentShader: VFX_FS,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0 },
          uNoiseType: { value: 1 },
          uDistort: { value: 0.35 },
          uFill: { value: 0.25 },
          uSoft: { value: 0.08 },
          uEdgeBoost: { value: 0.9 },
          uCore: { value: 0.65 },
          uIntensity: { value: 1.45 },
          uAdditive: { value: 0.85 },
          uAlpha: { value: 1.0 },
          uTile: { value: new THREE.Vector2(4, 2) },
          uScroll: { value: new THREE.Vector2(0.4, 1.4) },
          uColA: { value: new THREE.Color(0xd82818) },
          uColB: { value: new THREE.Color(0xff8e2c) },
          uColCore: { value: new THREE.Color(0xfff4c8) }
        }
      });
      const mesh = new THREE.Mesh(this.geos.disc, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      this.pool.push({
        mesh, mat, active: false, t: 0, dur: 0.5,
        r0: 1, r1: 3, h0: 1, h1: 2, spin: 0, y: 0.06
      });
    }
  }

  _take(shapeKey) {
    let slot = null;
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) { slot = this.pool[i]; break; }
    }
    if (!slot) {
      slot = this.pool[0];
      for (let i = 1; i < this.pool.length; i++) {
        if (this.pool[i].t / this.pool[i].dur > slot.t / slot.dur) slot = this.pool[i];
      }
    }
    slot.mesh.geometry = this.geos[shapeKey] || this.geos.disc;
    slot.active = true;
    slot.t = 0;
    slot.mesh.visible = true;
    return slot;
  }

  spawnLayer(x, z, cfg) {
    const slot = this._take(cfg.shape || 'disc');
    const u = slot.mat.uniforms;
    slot.dur = cfg.dur || 0.55;
    slot.r0 = cfg.r0 != null ? cfg.r0 : 0.6;
    slot.r1 = cfg.r1 != null ? cfg.r1 : 3.2;
    slot.h0 = cfg.h0 != null ? cfg.h0 : 1.0;
    slot.h1 = cfg.h1 != null ? cfg.h1 : 2.6;
    slot.spin = cfg.spin != null ? cfg.spin : 1.8;
    slot.y = cfg.y != null ? cfg.y : 0.065;
    slot.mesh.position.set(x, slot.y, z);
    slot.mesh.rotation.set(0, cfg.rot0 != null ? cfg.rot0 : Math.random() * TAU, 0);
    slot.mesh.scale.set(slot.r0, slot.h0, slot.r0);

    u.uTime.value = 0;
    u.uProg.value = 0;
    u.uNoiseType.value = cfg.noise != null ? cfg.noise : 1;
    u.uDistort.value = cfg.distort != null ? cfg.distort : 0.35;
    u.uFill.value = cfg.fill != null ? cfg.fill : 0.22;
    u.uSoft.value = cfg.soft != null ? cfg.soft : 0.08;
    u.uEdgeBoost.value = cfg.edgeBoost != null ? cfg.edgeBoost : 0.9;
    u.uCore.value = cfg.core != null ? cfg.core : 0.65;
    u.uIntensity.value = cfg.intensity != null ? cfg.intensity : 1.4;
    u.uAdditive.value = cfg.additive != null ? cfg.additive : 0.85;
    u.uAlpha.value = cfg.alpha != null ? cfg.alpha : 0.95;
    u.uTile.value.set(cfg.tileX || 4, cfg.tileY || 2);
    u.uScroll.value.set(cfg.scrollX || 0.3, cfg.scrollY || 1.6);
    u.uColA.value.setHex(cfg.colA != null ? cfg.colA : 0xd82818);
    u.uColB.value.setHex(cfg.colB != null ? cfg.colB : 0xff9232);
    u.uColCore.value.setHex(cfg.colCore != null ? cfg.colCore : 0xfff4cc);
  }

  /* 프리셋 1: VFX.LAB Flame Pillar (보스 낙화·내려찍기·장판 폭발 / 영웅 화염 폭발) */
  spawnFlamePillar(x, z, opts) {
    const o = opts || {};
    const r = o.r || 2.8;
    this.spawnLayer(x, z, {
      shape: 'cylinder', noise: 1, dur: o.dur || 0.58,
      r0: r * 0.42, r1: r * 0.78, h0: 0.4, h1: 3.4, spin: 2.2,
      colA: o.colA || 0xc82210, colB: o.colB || 0xff7e24, colCore: 0xfff2c0,
      tileX: 5, tileY: 2.2, scrollX: 0.4, scrollY: 2.4, distort: 0.45, additive: 0.92, intensity: 1.55
    });
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 1, dur: (o.dur || 0.58) * 0.85,
      r0: r * 0.35, r1: r * 1.15, h0: 1, h1: 1, spin: -1.6,
      colA: o.colA || 0xa81c14, colB: o.colB || 0xff6828, colCore: 0xffe49c,
      tileX: 6, tileY: 1.6, scrollX: 0.2, scrollY: -1.8, distort: 0.32, additive: 0.85
    });
    this.spawnLayer(x, z, {
      shape: 'spikes', noise: 3, dur: o.spikeDur || 0.42,
      r0: r * 0.35, r1: r * 1.05, h0: 0.6, h1: 1.8, spin: 0.8,
      colA: 0xff5a22, colB: 0xffc858, colCore: 0xffffff,
      tileX: 3, tileY: 1.5, scrollY: 2.0, fill: 0.55, additive: 0.95
    });
  }

  /* 프리셋 2: VFX.LAB Ink Slash + Crescent Burst (주인공 참·패링) */
  spawnInkSlashBurst(x, z, opts) {
    const o = opts || {};
    const r = o.r || 4.8;
    const isParry = !!o.parry;
    /* 먹물 번짐(어두운 알파) + 비취-금박 갈필 광채(가산) 하이브리드 */
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 3, dur: o.dur || (isParry ? 0.38 : 0.62),
      r0: r * 0.22, r1: r * 1.05, h0: 1, h1: 1, spin: isParry ? 3.2 : 2.1,
      colA: 0x0e181c, colB: o.colB || 0x42e8c8, colCore: o.colCore || 0xffe894,
      tileX: 6, tileY: 2.0, scrollX: 0.8, scrollY: -1.5, distort: 0.28,
      additive: 0.55, intensity: 1.45, fill: 0.28
    });
    if (isParry) {
      this.spawnLayer(x, z, {
        shape: 'dome', noise: 4, dur: o.domeDur || 0.42,
        r0: 0.85, r1: r * 0.72, h0: 0.9, h1: 1.75, spin: -2.6,
        colA: 0x165a52, colB: 0x5cdcc4, colCore: 0xfff2c8,
        tileX: 5, tileY: 2.4, scrollX: 0.6, scrollY: 1.8, distort: 0.26, additive: 0.72, alpha: 0.76, intensity: 1.25
      });
    } else {
      this.spawnLayer(x, z, {
        shape: 'spikes', noise: 3, dur: o.spikeDur || 0.50,
        r0: r * 0.25, r1: r * 0.95, h0: 0.8, h1: 1.9, spin: 1.4,
        colA: 0x162428, colB: 0x52f2d2, colCore: 0xfff6d2,
        tileX: 4, tileY: 1.5, scrollY: 2.2, fill: 0.48, additive: 0.72
      });
    }
  }

  /* 프리셋 3: VFX.LAB Black Hole / Rift Portal (보스 흑월 흡인) */
  spawnBlackHole(x, z, opts) {
    const o = opts || {};
    const r = o.r || 6.0;
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 4, dur: o.dur || 1.2,
      r0: r * 0.85, r1: r * 1.05, h0: 1, h1: 1, spin: -2.4,
      colA: 0x180614, colB: 0xd82848, colCore: 0xffd088,
      tileX: 6, tileY: 2.2, scrollX: 1.2, scrollY: 1.6, distort: 0.48,
      additive: 0.45, intensity: 1.35, fill: 0.25
    });
    this.spawnLayer(x, z, {
      shape: 'dome', noise: 0, dur: o.dur || 1.2,
      r0: 1.2, r1: 2.1, h0: 1.1, h1: 1.8, spin: 1.5,
      colA: 0x0a040c, colB: 0x7c1428, colCore: 0xff9878,
      tileX: 4, tileY: 2.0, scrollY: 1.2, distort: 0.38, additive: 0.35, alpha: 0.82, intensity: 1.25
    });
  }

  /* 프리셋 4: VFX.LAB Frost Nova (영웅 빙결) */
  spawnFrostNova(x, z, opts) {
    const o = opts || {};
    const r = o.r || 3.0;
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 2, dur: o.dur || 0.55,
      r0: r * 0.25, r1: r * 1.12, h0: 1, h1: 1, spin: 1.2,
      colA: 0x1a5888, colB: 0x7ce4ff, colCore: 0xf4fcff,
      tileX: 6, tileY: 2.2, scrollY: -1.4, distort: 0.22, additive: 0.88, intensity: 1.45
    });
    this.spawnLayer(x, z, {
      shape: 'spikes', noise: 2, dur: o.spikeDur || 0.48,
      r0: r * 0.25, r1: r * 0.92, h0: 0.5, h1: 1.4, spin: -0.9,
      colA: 0x48b8f0, colB: 0xd8f8ff, colCore: 0xffffff,
      tileX: 4, tileY: 1.5, scrollY: 1.6, fill: 0.50, additive: 0.92
    });
  }

  /* 프리셋 5: VFX.LAB Toxic Cloud (영웅 독구름) */
  spawnToxicPlume(x, z, opts) {
    const o = opts || {};
    const r = o.r || 2.5;
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 2, dur: o.dur || 0.72,
      r0: r * 0.35, r1: r * 1.10, h0: 1, h1: 1, spin: 1.1,
      colA: 0x1c0c2e, colB: 0x9e52f0, colCore: 0x78f5a8,
      tileX: 5, tileY: 2.0, scrollX: 0.3, scrollY: -1.0, distort: 0.42, additive: 0.52, intensity: 1.30
    });
    this.spawnLayer(x, z, {
      shape: 'cylinder', noise: 0, dur: (o.dur || 0.72) * 0.85,
      r0: r * 0.35, r1: r * 0.65, h0: 0.3, h1: 2.1, spin: -1.3,
      colA: 0x241238, colB: 0x62d88c, colCore: 0xd4ffe4,
      tileX: 4, tileY: 1.8, scrollY: 1.6, distort: 0.38, additive: 0.65
    });
  }

  /* 프리셋 6: 보스 광역 폭발 (도넛·부채꼴·십자 검기·삼재 파동·혈월 멸살) */
  spawnBossBurst(x, z, opts) {
    const o = opts || {};
    const r = o.r || 7.5;
    if (!o.noDisc) this.spawnLayer(x, z, {
      shape: 'disc', noise: 1, dur: o.dur || 0.52,
      r0: r * 0.18, r1: r * 1.05, h0: 1, h1: 1, spin: 1.6,
      colA: o.colA || 0x9e1418, colB: o.colB || 0xff4c36, colCore: 0xffe89e,
      tileX: 7, tileY: 2.0, scrollX: 0.4, scrollY: -2.2, distort: 0.36, additive: 0.88, intensity: 1.50
    });
    this.spawnLayer(x, z, {
      shape: 'spikes', noise: 3, dur: 0.38,
      r0: r * 0.20, r1: r * 0.75, h0: 0.7, h1: 2.2, spin: -1.2,
      colA: 0xd82820, colB: 0xff8a3c, colCore: 0xfff4cc,
      tileX: 4, tileY: 1.5, scrollY: 2.2, fill: 0.52, additive: 0.92
    });
  }

  update(dt) {
    if (!dt) return;
    for (let i = 0; i < this.pool.length; i++) {
      const s = this.pool[i];
      if (!s.active) continue;
      s.t += dt;
      const p = s.t / Math.max(0.01, s.dur);
      if (p >= 1.0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const ease = 1.0 - Math.pow(1.0 - p, 2.4);
      const rr = s.r0 + (s.r1 - s.r0) * ease;
      const hh = s.h0 + (s.h1 - s.h0) * ease;
      s.mesh.scale.set(rr, hh, rr);
      s.mesh.rotation.y += s.spin * dt;
      s.mat.uniforms.uTime.value = s.t;
      s.mat.uniforms.uProg.value = p;
    }
  }
}
