import { GLOW_SHELL_VERT, GLOW_SHELL_FRAG } from './simanVfxShaders.js?v=v676';
import {
  PROJ_CORE_VERT, PROJ_CORE_FRAG,
  PROJ_SHELL_VERT, PROJ_SHELL_FRAG,
  PROJ_TAIL_VERT, PROJ_TAIL_FRAG,
  PROJ_CRESCENT_VERT, PROJ_CRESCENT_FRAG,
  PROJ_RUNE_EDGE_VERT, PROJ_RUNE_EDGE_FRAG
} from './projectileVfxShaders.js?v=v676';

const SHOT_POOL_MAX = 28;
const HAZARD_POOL_MAX = 12;

const SHOT_STYLES = {
  fire:       { core: 0xfff3c8, body: 0x420d04, outer: 0xff5a18, ink: 0x1a0603, ring: 0xffa638, spark: 0xff8234, scale: 1.08, glowOp: 0.24, msg: '귀불의 도깨비불에 맞았습니다.' },
  soul:       { core: 0xeaffff, body: 0x0b3c58, outer: 0x26d0ff, ink: 0x05141e, ring: 0x9cf8ff, spark: 0x76e4ff, scale: 1.12, glowOp: 0.24, msg: '처녀귀신의 원혼불에 맞았습니다.' },
  talisman:   { core: 0xffe8f0, body: 0x8a1c38, outer: 0xe23658, ink: 0x1b050b, ring: 0xd078ff, spark: 0xe86ca4, scale: 1.05, glowOp: 0.18, msg: '무당령의 주술 부적에 맞았습니다.' },
  sunfeather: { core: 0xfff8d4, body: 0x6e2806, outer: 0xff9a18, ink: 0x1f0a03, ring: 0xff4c24, spark: 0xffc848, scale: 1.15, glowOp: 0.22, msg: '삼족오의 태양 깃털에 맞았습니다.' },
  foxorb:     { core: 0xf2e8ff, body: 0x2a1052, outer: 0xa45eff, ink: 0x140724, ring: 0x58f4cc, spark: 0xb88cff, scale: 1.14, glowOp: 0.24, msg: '구미호의 여우구슬에 맞았습니다.' },
  jadebreath: { core: 0xe0fff4, body: 0x083e2c, outer: 0x1ee092, ink: 0x041a12, ring: 0x78ffd4, spark: 0x4ef5bc, scale: 1.18, glowOp: 0.24, msg: '이무기의 독룡탄에 맞았습니다.' },
  gold:       { core: 0xfffbe0, body: 0x7a5408, outer: 0xffcf38, ink: 0x1f1404, ring: 0xffe88c, spark: 0xffda68, scale: 1.16, glowOp: 0.22, msg: '금빛 부적에 맞았습니다.' },
  wave:       { core: 0xfff4d6, body: 0x5a0e0a, outer: 0xf23828, ink: 0x1a0406, ring: 0xffaa44, spark: 0xff6b3c, scale: 1.28, glowOp: 0.26, msg: '언월 검기 파동에 맞았습니다.' },
  arrow:      { core: 0xffe8d6, body: 0x5c0c14, outer: 0xff3b2f, ink: 0x1a0308, ring: 0xff926b, spark: 0xff4e3b, scale: 1.18, glowOp: 0.20, msg: '혈월 화살에 맞았습니다.' },
  frostshard: { core: 0xf0ffff, body: 0x164a78, outer: 0x5ce0ff, ink: 0x061626, ring: 0xbef4ff, spark: 0x80e8ff, scale: 1.16, glowOp: 0.22, msg: '빙결 창 파편에 맞았습니다.' },
  fanblade:   { core: 0xfff6d2, body: 0x6b1408, outer: 0xff6a1a, ink: 0x1d0603, ring: 0xffcc52, spark: 0xff8838, scale: 1.26, glowOp: 0.26, msg: '화염 부채 검기에 맞았습니다.' }
};

export function buildShotTailGeometry(T, opts = {}) {
  const width = opts.width != null ? opts.width : 0.64;
  const length = opts.length != null ? opts.length : 1.72;
  const segX = opts.segX != null ? opts.segX : 4;
  const segY = opts.segY != null ? opts.segY : 14;
  const ribbon = new T.PlaneGeometry(width, length, segX, segY);
  ribbon.translate(0, length * 0.5, 0);
  const rp = ribbon.attributes.position;
  const ruv = ribbon.attributes.uv;
  for (let i = 0; i < rp.count; i++) {
    const taper = 1.0 - 0.86 * ruv.getY(i);
    rp.setX(i, rp.getX(i) * taper);
  }
  ribbon.rotateX(-Math.PI * 0.5);
  const cross = ribbon.clone();
  cross.rotateZ(Math.PI * 0.5);
  const geo = new T.BufferGeometry();
  for (const name of ['position', 'uv', 'normal']) {
    const a = ribbon.attributes[name], b = cross.attributes[name];
    const arr = new Float32Array(a.array.length + b.array.length);
    arr.set(a.array, 0);
    arr.set(b.array, a.array.length);
    geo.setAttribute(name, new T.BufferAttribute(arr, a.itemSize));
  }
  const idx = Array.from(ribbon.index.array);
  const off = ribbon.attributes.position.count;
  for (let i = 0; i < cross.index.count; i++) idx.push(cross.index.array[i] + off);
  geo.setIndex(idx);
  ribbon.dispose();
  cross.dispose();
  return geo;
}

export function buildShotCrescentGeometry(T, opts = {}) {
  const segments = opts.segments != null ? opts.segments : 28;
  const outerR = opts.outerR != null ? opts.outerR : 1.32;
  const bandW = opts.bandW != null ? opts.bandW : 0.72;
  const arcSpan = opts.arcSpan != null ? opts.arcSpan : Math.PI * 0.94;
  const pos = new Float32Array((segments + 1) * 2 * 3);
  const uv = new Float32Array((segments + 1) * 2 * 2);
  const idx = [];
  for (let s = 0; s <= segments; s++) {
    const u = s / segments;
    const ang = (u - 0.5) * arcSpan;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);
    const arc = Math.sin(u * Math.PI);
    const crescent = Math.pow(arc, 0.54);
    const rOut = outerR * (0.68 + 0.32 * crescent);
    const w = bandW * (0.03 + 0.97 * Math.pow(arc, 0.68));
    const rIn = Math.max(0.14, rOut - w);
    const yIn = -0.05 * crescent;
    const yOut = 0.08 * crescent;
    const po = s * 6;
    pos[po]     = sinA * rIn;  pos[po + 1] = yIn;  pos[po + 2] = cosA * rIn - outerR * 0.52;
    pos[po + 3] = sinA * rOut; pos[po + 4] = yOut; pos[po + 5] = cosA * rOut - outerR * 0.52;
    const uo = s * 4;
    uv[uo] = u; uv[uo + 1] = 0;
    uv[uo + 2] = u; uv[uo + 3] = 1;
    if (s < segments) {
      const a = s * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

let _sharedGroundGlowTex = null;
function getGroundGlowTex(T) {
  if (_sharedGroundGlowTex) return _sharedGroundGlowTex;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.46)');
  g.addColorStop(0.50, 'rgba(255,255,255,0.15)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.03)');
  g.addColorStop(0.95, 'rgba(255,255,255,0.0)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new T.CanvasTexture(c);
  if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  _sharedGroundGlowTex = tex;
  return _sharedGroundGlowTex;
}

function makeTalismanCanvasTex(THREE, isGold) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 192;
  const ctx = c.getContext('2d');
  const bg = ctx.createRadialGradient(64, 96, 16, 64, 96, 112);
  bg.addColorStop(0, isGold ? '#b89448' : '#8a7658');
  bg.addColorStop(1, isGold ? '#422c0c' : '#261b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 192);
  ctx.strokeStyle = isGold ? '#f0c450' : '#a82226';
  ctx.lineWidth = 9;
  ctx.strokeRect(8, 8, 112, 176);
  ctx.strokeStyle = isGold ? '#b0640a' : '#9c161e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 24); ctx.lineTo(64, 168);
  ctx.moveTo(30, 58); ctx.lineTo(98, 58);
  ctx.moveTo(36, 98); ctx.lineTo(92, 86);
  ctx.moveTo(32, 136); ctx.lineTo(96, 136);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 58, 18, 0, Math.PI * 2);
  ctx.stroke();
  const tx = new THREE.CanvasTexture(c);
  if ('colorSpace' in tx && THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

export function createBossProjectiles(deps) {
  const { rt, heroHurt, heroHurtForce, stepReflectedShot } = deps;
  const hurtForce = heroHurtForce || heroHurt;

  let _coreGeo = null, _orbGeo = null, _shellGeo = null;
  let _flameConeGeo = null, _flameOuterGeo = null;
  let _talismanGeo = null, _talAuraGeo = null, _featherGeo = null;
  let _waveGeo = null, _waveAuraGeo = null, _arrowGeo = null, _frostGeo = null;
  let _groundGlowGeo = null, _hazGeo = null, _trailMat = null;
  let _talTexRed = null, _talTexGold = null;
  let _vfxClock = 0;
  const _styleMats = {};
  const shotPool = [];
  const hazardPool = [];

  function ensureShotGeos() {
    const T = rt.THREE;
    if (!_coreGeo) _coreGeo = new T.SphereGeometry(0.14, 12, 10);
    if (!_orbGeo) _orbGeo = new T.SphereGeometry(0.24, 18, 14);
    if (!_shellGeo) _shellGeo = new T.SphereGeometry(0.36, 18, 14);
    if (!_flameConeGeo) _flameConeGeo = buildShotTailGeometry(T, { width: 0.60, length: 1.72, segX: 4, segY: 14 });
    if (!_flameOuterGeo) _flameOuterGeo = buildShotTailGeometry(T, { width: 0.92, length: 2.18, segX: 4, segY: 14 });
    if (!_talismanGeo) _talismanGeo = new T.BoxGeometry(0.38, 0.62, 0.045);
    if (!_talAuraGeo) _talAuraGeo = new T.PlaneGeometry(0.62, 0.94);
    if (!_featherGeo) {
      _featherGeo = new T.OctahedronGeometry(0.32, 0);
      _featherGeo.scale(0.55, 0.22, 2.35);
    }
    if (!_waveGeo) _waveGeo = buildShotCrescentGeometry(T, { outerR: 1.32, bandW: 0.72, arcSpan: Math.PI * 0.94, segments: 28 });
    if (!_waveAuraGeo) _waveAuraGeo = buildShotCrescentGeometry(T, { outerR: 1.44, bandW: 0.92, arcSpan: Math.PI * 1.02, segments: 28 });
    if (!_arrowGeo) {
      _arrowGeo = new T.ConeGeometry(0.12, 1.42, 6);
      _arrowGeo.rotateX(Math.PI * 0.5);
    }
    if (!_frostGeo) {
      _frostGeo = new T.OctahedronGeometry(0.27, 0);
      _frostGeo.scale(0.58, 0.58, 2.50);
    }
    if (!_groundGlowGeo) {
      _groundGlowGeo = new T.PlaneGeometry(2.0, 2.0);
      _groundGlowGeo.rotateX(-Math.PI * 0.5);
    }
  }
  function shotGeo() { ensureShotGeos(); return _orbGeo; }
  function shotMaterial() { return getStyleMats('talisman').outer; }
  function goldShotMaterial() { return getStyleMats('gold').outer; }

  function getStyleMats(styleKey) {
    const k = SHOT_STYLES[styleKey] ? styleKey : 'talisman';
    if (!_styleMats[k]) {
      const T = rt.THREE;
      const cfg = SHOT_STYLES[k];
      let talMat = null;
      if (k === 'talisman' || k === 'gold') {
        if (k === 'gold' && !_talTexGold) _talTexGold = makeTalismanCanvasTex(T, true);
        if (k === 'talisman' && !_talTexRed) _talTexRed = makeTalismanCanvasTex(T, false);
        talMat = new T.MeshStandardMaterial({
          map: k === 'gold' ? _talTexGold : _talTexRed,
          color: k === 'gold' ? 0xf2d58a : 0xc8b89e,
          emissive: new T.Color(k === 'gold' ? 0xd89a28 : 0x521210),
          emissiveIntensity: k === 'gold' ? 0.62 : 0.24,
          roughness: 0.74, metalness: 0.12,
          side: T.DoubleSide
        });
      }
      const mkGlow = (hex, op, rimP, gain, side) => new T.ShaderMaterial({
        uniforms: { uColor: { value: new T.Color(hex) }, uOpacity: { value: op }, uRimPow: { value: rimP }, uGain: { value: gain } },
        vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: side || T.FrontSide
      });
      const coreOrbMat = new T.ShaderMaterial({
        uniforms: {
          uCoreCol: { value: new T.Color(cfg.core) },
          uOuterCol: { value: new T.Color(cfg.outer) },
          uBodyCol: { value: new T.Color(cfg.body) },
          uTime: { value: 0 },
          uMotion: { value: 1 }
        },
        vertexShader: PROJ_CORE_VERT, fragmentShader: PROJ_CORE_FRAG,
        transparent: true, depthWrite: false, fog: false
      });
      const shellMat = new T.ShaderMaterial({
        uniforms: {
          uOuterCol: { value: new T.Color(cfg.outer) },
          uInkCol: { value: new T.Color(cfg.ink) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uTime: { value: 0 },
          uMotion: { value: 1 },
          uOpacity: { value: 0.88 }
        },
        vertexShader: PROJ_SHELL_VERT, fragmentShader: PROJ_SHELL_FRAG,
        transparent: true, depthWrite: false, fog: false, side: T.DoubleSide
      });
      const tailInnerMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uInkCol: { value: new T.Color(cfg.ink) },
          uTime: { value: 0 },
          uOpacity: { value: 0.86 },
          uMotion: { value: 1 },
          uWaveAmp: { value: 1.0 },
          uInkMode: { value: 0.0 }
        },
        vertexShader: PROJ_TAIL_VERT, fragmentShader: PROJ_TAIL_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      const tailOuterMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uInkCol: { value: new T.Color(cfg.ink) },
          uTime: { value: 0 },
          uOpacity: { value: 0.78 },
          uMotion: { value: 1 },
          uWaveAmp: { value: 1.25 },
          uInkMode: { value: 1.0 }
        },
        vertexShader: PROJ_TAIL_VERT, fragmentShader: PROJ_TAIL_FRAG,
        transparent: true, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      const crescentInnerMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uInkCol: { value: new T.Color(cfg.ink) },
          uTime: { value: 0 },
          uMotion: { value: 1 },
          uInkMode: { value: 0.0 }
        },
        vertexShader: PROJ_CRESCENT_VERT, fragmentShader: PROJ_CRESCENT_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      const crescentInkMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uInkCol: { value: new T.Color(cfg.ink) },
          uTime: { value: 0 },
          uMotion: { value: 1 },
          uInkMode: { value: 1.0 }
        },
        vertexShader: PROJ_CRESCENT_VERT, fragmentShader: PROJ_CRESCENT_FRAG,
        transparent: true, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      const runeEdgeMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uTime: { value: 0 },
          uMotion: { value: 1 }
        },
        vertexShader: PROJ_RUNE_EDGE_VERT, fragmentShader: PROJ_RUNE_EDGE_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      const groundGlowMat = new T.MeshBasicMaterial({
        map: getGroundGlowTex(T),
        color: cfg.outer,
        transparent: true,
        opacity: cfg.glowOp || 0.22,
        blending: T.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      _styleMats[k] = {
        core: mkGlow(cfg.core, 0.50, 1.5, 1.15),
        body: coreOrbMat,
        shell: shellMat,
        solidBody: new T.MeshStandardMaterial({
          color: cfg.body, emissive: cfg.outer, emissiveIntensity: 0.78,
          roughness: 0.28, metalness: 0.36, flatShading: true
        }),
        outer: tailInnerMat,
        tailOuter: tailOuterMat,
        crescent: crescentInnerMat,
        crescentInk: crescentInkMat,
        runeEdge: runeEdgeMat,
        groundGlow: groundGlowMat,
        tal: talMat
      };
    }
    return _styleMats[k];
  }

  function hazardGeo() {
    if (!_hazGeo) _hazGeo = new rt.THREE.CircleGeometry(1, 28);
    return _hazGeo;
  }
  function trailMaterial() {
    if (!_trailMat) _trailMat = new rt.THREE.MeshBasicMaterial({
      map: rt.art && rt.art.trailTex, transparent: true, opacity: 0.85, side: rt.THREE.DoubleSide,
      depthWrite: false, blending: rt.THREE.AdditiveBlending
    });
    return _trailMat;
  }

  function applyShotStyle(grp, styleKey) {
    const k = SHOT_STYLES[styleKey] ? styleKey : 'talisman';
    const cfg = SHOT_STYLES[k];
    const mats = getStyleMats(k);
    const u = grp.userData;
    u.style = k;
    u.scaleVal = cfg.scale;
    u.core.material = mats.core;
    u.orb.material = mats.body;
    u.shell.material = mats.shell;
    u.flame.material = mats.outer;
    u.flameOuter.material = mats.tailOuter;
    u.talisman.material = mats.tal || mats.outer;
    u.talAura.material = mats.runeEdge;
    u.feather.material = mats.solidBody;
    u.wave.material = mats.crescent;
    u.waveAura.material = mats.crescentInk;
    u.arrow.material = mats.solidBody;
    u.frost.material = mats.solidBody;
    u.groundGlow.material = mats.groundGlow;

    const isOrb = (k === 'fire' || k === 'soul' || k === 'foxorb' || k === 'jadebreath');
    const isWave = (k === 'wave' || k === 'fanblade');
    const isTal = (k === 'talisman' || k === 'gold');
    const isPierce = (k === 'arrow' || k === 'frostshard' || k === 'sunfeather');

    u.core.visible = isOrb || isPierce;
    u.orb.visible = isOrb;
    u.shell.visible = isOrb || isPierce;
    u.flame.visible = isOrb || isPierce;
    u.flameOuter.visible = isOrb || isPierce || isTal;
    u.talisman.visible = isTal;
    u.talAura.visible = isTal;
    u.feather.visible = (k === 'sunfeather');
    u.wave.visible = isWave;
    u.waveAura.visible = isWave;
    u.arrow.visible = (k === 'arrow');
    u.frost.visible = (k === 'frostshard');
    u.groundGlow.visible = true;

    if (isOrb) {
      const s = k === 'jadebreath' ? 1.18 : (k === 'foxorb' ? 1.12 : 1.05);
      u.orb.scale.setScalar(s);
      u.shell.scale.set(s * 1.14, s * 1.14, s * 1.24);
      u.flame.position.set(0, 0, -0.14);
      u.flameOuter.position.set(0, 0, -0.10);
      u.groundGlow.scale.set(1.15, 1.15, 1);
    } else if (isPierce) {
      u.shell.scale.set(0.74, 0.74, 1.85);
      u.flame.position.set(0, 0, -0.22);
      u.flameOuter.position.set(0, 0, -0.18);
      u.groundGlow.scale.set(0.95, 1.45, 1);
    } else if (isWave) {
      u.groundGlow.scale.set(2.05, 1.25, 1);
    } else if (isTal) {
      u.flameOuter.position.set(0, 0, -0.16);
      u.groundGlow.scale.set(0.92, 0.92, 1);
    }

    u.orb.position.set(0, 0, 0);
    grp.scale.setScalar(cfg.scale);
  }

  function takeShotMesh(styleKey) {
    ensureShotGeos();
    let grp = shotPool.pop();
    if (!grp) {
      grp = new rt.THREE.Group();
      const mats = getStyleMats('talisman');
      const core = new rt.THREE.Mesh(_coreGeo, mats.core);
      core.renderOrder = 8;
      const orb = new rt.THREE.Mesh(_orbGeo, mats.body);
      orb.renderOrder = 6;
      const shell = new rt.THREE.Mesh(_shellGeo, mats.shell);
      shell.renderOrder = 7;
      const flame = new rt.THREE.Mesh(_flameConeGeo, mats.outer);
      flame.position.set(0, 0, -0.14);
      flame.renderOrder = 6;
      const flameOuter = new rt.THREE.Mesh(_flameOuterGeo, mats.tailOuter);
      flameOuter.position.set(0, 0, -0.10);
      flameOuter.renderOrder = 5;
      const talisman = new rt.THREE.Mesh(_talismanGeo, mats.tal || mats.outer);
      talisman.rotation.x = Math.PI * 0.32;
      const talAura = new rt.THREE.Mesh(_talAuraGeo, mats.runeEdge);
      talAura.rotation.x = Math.PI * 0.32;
      talAura.renderOrder = 6;
      const feather = new rt.THREE.Mesh(_featherGeo, mats.solidBody);
      const wave = new rt.THREE.Mesh(_waveGeo, mats.crescent);
      wave.renderOrder = 7;
      const waveAura = new rt.THREE.Mesh(_waveAuraGeo, mats.crescentInk);
      waveAura.position.set(0, -0.04, -0.10);
      waveAura.renderOrder = 5;
      const arrow = new rt.THREE.Mesh(_arrowGeo, mats.solidBody);
      const frost = new rt.THREE.Mesh(_frostGeo, mats.solidBody);
      const groundGlow = new rt.THREE.Mesh(_groundGlowGeo, mats.groundGlow);
      groundGlow.renderOrder = 2;
      grp.add(groundGlow, flameOuter, waveAura, core, orb, shell, flame, talisman, talAura, feather, wave, arrow, frost);
      grp.userData = {
        pooled: true, style: 'talisman', scaleVal: 1.0,
        core, orb, shell, flame, flameOuter, talisman, talAura, feather, wave, waveAura, arrow, frost, groundGlow
      };
    }
    applyShotStyle(grp, styleKey);
    grp.visible = true;
    if (grp.parent !== rt.three.scene) rt.three.scene.add(grp);
    return grp;
  }

  function releaseShotMesh(m) {
    if (!m) return;
    m.visible = false;
    if (shotPool.length < SHOT_POOL_MAX) shotPool.push(m);
    else if (m.parent) m.parent.remove(m);
  }

  function syncStyleUniforms(mats, clock, motion) {
    const list = [mats.body, mats.shell, mats.outer, mats.tailOuter, mats.crescent, mats.crescentInk, mats.runeEdge];
    for (let i = 0; i < list.length; i++) {
      const uni = list[i] && list[i].uniforms;
      if (!uni) continue;
      if (uni.uTime) uni.uTime.value = clock;
      if (uni.uMotion) uni.uMotion.value = motion;
    }
  }

  function spawnShot(from, opts) {
    if (!rt.S || !rt.three) return null;
    while (rt.S.shots.length >= SHOT_POOL_MAX) {
      const old = rt.S.shots.shift();
      if (old && old.mesh) releaseShotMesh(old.mesh);
    }
    const o = opts || {};
    const styleKey = o.gold ? 'gold' : (o.style || 'talisman');
    const styleCfg = SHOT_STYLES[styleKey] || SHOT_STYLES.talisman;
    const kd = rt.CFG.zombieTypes.thrower || {};
    const spd = o.speed || kd.shotSpeed || rt.CFG.shotSpeed || 7.2;
    const y0 = o.y != null ? o.y : 0.92;
    const mesh = takeShotMesh(styleKey);
    mesh.position.set(from.x, y0, from.z);
    if (mesh.userData && mesh.userData.groundGlow) {
      mesh.userData.groundGlow.position.set(0, -(y0 - 0.05) / (styleCfg.scale || 1), 0);
    }
    const d = Math.hypot(rt.S.hero.x - from.x, rt.S.hero.z - from.z) || 1;
    const vx = o.vx != null ? o.vx : (o.ang != null ? Math.cos(o.ang) * spd : (rt.S.hero.x - from.x) / d * spd);
    const vz = o.vz != null ? o.vz : (o.ang != null ? Math.sin(o.ang) * spd : (rt.S.hero.z - from.z) / d * spd);
    mesh.rotation.y = Math.atan2(vx, vz);
    const shot = {
      x: from.x, z: from.z, y: y0,
      vx: vx, vz: vz,
      t: 0, sparkT: 0,
      life: o.life || rt.CFG.shotLife || 3.2,
      r: o.r || rt.CFG.shotR || 0.42,
      dmg: o.dmg || rt.CFG.shotDmg || 1,
      gold: !!o.gold,
      style: styleKey,
      sparkHex: styleCfg.spark,
      hitMsg: o.hitMsg || styleCfg.msg,
      mesh: mesh
    };
    rt.S.shots.push(shot);
    if (rt.three.lights) rt.three.lights.burst(from.x, y0, from.z, { color: styleCfg.outer, intensity: 3.4, duration: 0.16, distance: 7 });
    if (rt.three.vfx3d) {
      rt.three.vfx3d.spawnSparks(from.x, from.z, 5, { color: styleCfg.spark, speed: 3.8 });
      rt.three.vfx3d.spawnSmokePlume(from.x, from.z, 1, { tint: styleKey === 'frostshard' ? 'snow' : 'soot', y: y0, scale: 0.45, life: 0.35, opacity: 0.38 });
    }
    return shot;
  }

  function stepShots(dt) {
    if (!rt.S || !rt.S.shots || !rt.S.shots.length) return;
    const motion = (rt.reducedMotion && rt.reducedMotion()) ? 0 : 1;
    _vfxClock += dt * motion;
    for (const key in _styleMats) syncStyleUniforms(_styleMats[key], _vfxClock, motion);

    const list = rt.S.shots;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      sh.t += dt;
      if (sh.reflect) {
        const fly = stepReflectedShot(sh, dt);
        if (!fly && sh.mesh) { releaseShotMesh(sh.mesh); sh.mesh = null; }
        if (fly) list[w++] = sh;
        continue;
      }
      sh.x += sh.vx * dt;
      sh.z += sh.vz * dt;
      const py = (sh.y != null ? sh.y : 0.92) + Math.sin(sh.t * 11 * motion) * 0.07;
      if (sh.mesh) {
        sh.mesh.position.set(sh.x, py, sh.z);
        sh.mesh.rotation.y = Math.atan2(sh.vx, sh.vz);
        const u = sh.mesh.userData;
        if (u) {
          if (u.orb && u.orb.visible) {
            u.orb.rotation.x += dt * 4.4 * motion;
            u.orb.rotation.y += dt * 3.8 * motion;
          }
          if (u.talisman && u.talisman.visible) {
            const spin = dt * 10.5 * motion;
            u.talisman.rotation.z += spin;
            if (u.talAura) u.talAura.rotation.z = u.talisman.rotation.z;
          }
          if (u.feather && u.feather.visible) u.feather.rotation.z += dt * 11.5 * motion;
          if (u.flame && u.flame.visible) {
            const fl = 1.0 + Math.sin(sh.t * 18 * motion) * 0.08;
            const thin = u.style === 'arrow' ? 0.52 : (u.style === 'frostshard' ? 0.68 : 1.0);
            u.flame.scale.set(fl * thin, fl * thin, 1.26);
          }
          if (u.flameOuter && u.flameOuter.visible) {
            const fl2 = 1.0 + Math.cos(sh.t * 15 * motion) * 0.09;
            const thin2 = (u.style === 'talisman' || u.style === 'gold') ? 0.48 : (u.style === 'arrow' ? 0.60 : 1.05);
            const len2 = (u.style === 'talisman' || u.style === 'gold') ? 0.72 : 1.22;
            u.flameOuter.scale.set(fl2 * thin2, fl2 * thin2, len2);
          }
          if (u.core && u.core.visible) {
            u.core.scale.setScalar(1.0 + Math.sin(sh.t * 18 * motion) * 0.14);
          }
          if (u.groundGlow) {
            u.groundGlow.position.set(0, -(py - 0.05) / (u.scaleVal || 1), 0);
          }
        }
      }
      sh.sparkT = (sh.sparkT || 0) + dt;
      if (sh.sparkT >= 0.065 && sh.mesh && sh.mesh.visible && rt.three && rt.three.vfx3d) {
        sh.sparkT = 0;
        rt.three.vfx3d.spawnSparks(sh.x, sh.z, 2, { color: sh.sparkHex || 0xc9a6ff, speed: 2.0 });
        rt.three.vfx3d.spawnSmokePlume(sh.x, sh.z, 1, { tint: sh.style === 'frostshard' ? 'snow' : 'soot', y: py, scale: 0.36, speed: 0.55, life: 0.30, opacity: 0.32, spread: 0.12 });
      }
      const reached = Math.hypot(rt.S.hero.x - sh.x, rt.S.hero.z - sh.z) <= (sh.r || rt.CFG.shotR || 0.42) + 0.55;
      if (reached) {
        const dashExhausted = !!(rt.S.boss && rt.S.boss.alive && rt.S.dash && rt.S.lastDash && rt.S.lastDash.exhausted && !sh.gold);
        const canDashSlice = !!(rt.S.dash && !sh.isWave && !dashExhausted);
        if (canDashSlice && !sh.gold && !(rt.S.boss && rt.S.boss.alive && !sh.backTo)) {
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnParryClash(sh.x, sh.z, { isJust: false, scale: 0.65 });
        } else if (sh.isWave || dashExhausted) {
          hurtForce(sh.dmg || rt.CFG.shotDmg || 18, sh.isWave ? rt.getActSkillNames((rt.S && rt.S.stage) ? rt.actOf(rt.S.stage.id) : 1).waveHit : (sh.hitMsg || '원거리 공격에 맞았습니다.'), { vuln: !!sh.isWave });
        } else if ((rt.S.iframe || 0) <= 0) {
          heroHurt(sh.dmg || rt.CFG.shotDmg || 1, sh.hitMsg || '원거리 공격에 맞았습니다.');
        }
      }
      const dead = sh.t >= sh.life || reached;
      if (dead && sh.mesh) { releaseShotMesh(sh.mesh); sh.mesh = null; }
      if (!dead) list[w++] = sh;
    }
    list.length = w;
  }

  function takeHazardMesh() {
    let h = hazardPool.pop();
    const T = rt.THREE;
    if (!h) {
      const mat = new T.ShaderMaterial({
        uniforms: {
          uProgress: { value: 0 },
          uFade: { value: 1 },
          uTime: { value: 0 },
          uNoFlicker: { value: 0 },
          uRingCol: { value: new T.Color(rt.bossFx && rt.bossFx.cb ? 0xff8c24 : 0xff3b2f) },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: [
          'uniform float uProgress; uniform float uFade; uniform float uTime; uniform float uNoFlicker;',
          'uniform vec3 uRingCol; varying vec2 vUv;',
          'float hzH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'float hzN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
          '  return mix(mix(hzH(i), hzH(i + vec2(1.0, 0.0)), f.x), mix(hzH(i + vec2(0.0, 1.0)), hzH(i + vec2(1.0, 1.0)), f.x), f.y); }',
          'float hzF(vec2 p){ return hzN(p) * 0.55 + hzN(p * 2.07 + 3.1) * 0.30 + hzN(p * 4.13 - 1.7) * 0.15; }',
          'float hzCrack(vec2 p, float k, float w){ float n = hzF(p * k); return 1.0 - smoothstep(0.0, w, abs(n - 0.5)); }',
          'void main(){',
          '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);',
          '  if (r > 0.99) discard;',
          '  float warp = hzF(p * 2.6);',
          '  float rr = r + (warp - 0.5) * 0.07;',
          '  float inside = 1.0 - smoothstep(0.62, 1.00, rr);',
          '  float rim = smoothstep(0.58, 0.86, rr) * (1.0 - smoothstep(0.86, 1.02, rr)) * (0.40 + 0.60 * hzF(p * 4.2));',
          '  float c1 = hzCrack(p + vec2(warp, -warp) * 0.6, 3.4, 0.075);',
          '  float c2 = hzCrack(p * 1.3 + 7.0, 6.2, 0.050) * 0.8;',
          '  float crack = clamp(max(c1, c2), 0.0, 1.0) * inside;',
          '  float fillR = 0.22 + 0.68 * uProgress;',
          '  float grown = 1.0 - smoothstep(fillR - 0.10, fillR + 0.05, rr);',
          '  float pulse = mix(0.80 + 0.20 * sin(uTime * 9.0 + warp * 6.0), 1.0, uNoFlicker);',
          '  float ember = crack * grown * pulse;',
          '  float heat = smoothstep(0.42, 0.86, hzF(p * 4.4 + vec2(uTime * 0.25, -uTime * 0.35))) * grown * inside;',
          '  float ash = hzF(p * 2.1 + vec2(uTime * 0.10, -uTime * 0.16)) * inside * (1.0 - smoothstep(0.25, 0.95, rr));',
          '  float crit = smoothstep(0.78, 0.98, uProgress);',
          '  vec3 stone = vec3(0.055, 0.040, 0.040);',
          '  vec3 emberCol = mix(vec3(0.78, 0.12, 0.06), vec3(1.0, 0.42, 0.16), crit);',
          '  vec3 col = mix(stone, vec3(0.30, 0.28, 0.27), ash * 0.55);',
          '  col = mix(col, emberCol, clamp(ember * 1.0 + heat * 0.55, 0.0, 1.0));',
          '  col = mix(col, vec3(0.28, 0.06, 0.05), rim * (0.55 + 0.20 * crit));',
          '  float alpha = clamp(inside * 0.34 + crack * 0.55 + ember * 0.35 + heat * 0.25 + ash * 0.20 + rim * 0.38, 0.0, 0.86) * uFade;',
          '  if (alpha < 0.012) discard;',
          '  gl_FragColor = vec4(col, alpha);',
          '}',
        ].join('\n'),
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new T.Mesh(hazardGeo(), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      h = { mesh: mesh, mat: mat };
    }
    if (h.mat.uniforms) {
      if (h.mat.uniforms.uProgress) h.mat.uniforms.uProgress.value = 0;
      if (h.mat.uniforms.uFade) h.mat.uniforms.uFade.value = 1;
      if (h.mat.uniforms.uTime) h.mat.uniforms.uTime.value = 0;
      if (h.mat.uniforms.uRingCol) h.mat.uniforms.uRingCol.value.setHex(rt.bossFx && rt.bossFx.cb ? 0xff8c24 : 0xff3b2f);
    }
    h.mesh.visible = true;
    if (h.mesh.parent !== rt.three.scene) rt.three.scene.add(h.mesh);
    return h;
  }
  function releaseHazardMesh(mesh, mat) {
    if (mesh) {
      mesh.visible = false;
      if (hazardPool.length < HAZARD_POOL_MAX) hazardPool.push({ mesh: mesh, mat: mat });
      else if (mesh.parent) mesh.parent.remove(mesh);
    }
  }
  function spawnHazard(x, z, r, delay) {
    if (!rt.S || !rt.three) return null;
    const maxActive = Math.min(6, HAZARD_POOL_MAX);
    while (rt.S.hazards.length >= maxActive) {
      const old = rt.S.hazards.shift();
      if (old && old.mesh) releaseHazardMesh(old.mesh, old.mat);
    }
    const R = r || rt.CFG.hazardR || 2.5;
    const taken = takeHazardMesh();
    const mat = taken.mat, mesh = taken.mesh;
    const visR = R / 0.90;
    mesh.position.set(x, 0.06, z);
    mesh.scale.set(visR, visR, 1);
    const h = { x: x, z: z, r: R, t: 0, delay: delay != null ? delay : (rt.CFG.hazardDelay || 1.05), done: false, fadeT: 0, mesh: mesh, mat: mat, life: rt.CFG.hazardLife || 2.6 };
    rt.S.hazards.push(h);
    return h;
  }
  function stepHazards(dt) {
    if (!rt.S || !rt.S.hazards || !rt.S.hazards.length) return;
    const hList = rt.S.hazards;
    const noFlicker = ((rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) ? 1 : 0;
    for (let hi = 0; hi < hList.length; hi++) {
      const h = hList[hi];
      if (h.done) {
        h.fadeT = Math.max(0, (h.fadeT || 0) - dt);
        if (h.mat && h.mat.uniforms && h.mat.uniforms.uFade) {
          h.mat.uniforms.uFade.value = Math.pow(h.fadeT / 0.25, 1.5);
        }
        if (h.fadeT <= 0) {
          if (h.mesh) { releaseHazardMesh(h.mesh, h.mat); h.mesh = null; }
          h.dead = true;
        }
        continue;
      }
      h.t += dt;
      const u = Math.min(1, h.t / Math.max(0.01, h.delay));
      if (h.mesh && h.mat && h.mat.uniforms) {
        const uni = h.mat.uniforms;
        if (uni.uProgress) uni.uProgress.value = u;
        if (uni.uTime) uni.uTime.value = h.t;
        if (uni.uFade) uni.uFade.value = Math.min(1, h.t / 0.12);
        if (uni.uNoFlicker) uni.uNoFlicker.value = noFlicker;
        const visR = h.r / 0.90;
        h.mesh.scale.set(visR, visR, 1);
      }
      if (h.t >= h.delay) {
        h.done = true;
        h.fadeT = 0.25;
        rt.bossFx.triggerHazardBlast(h.x, h.z, h.r);
        if (rt.three) {
          if (rt.three.lights) rt.three.lights.burst(h.x, 1.4, h.z, { color: 0xff5a36, intensity: 6.0, duration: 0.30, distance: 14 });
          if (rt.three.vfx3d) rt.three.vfx3d.spawnSparks(h.x, h.z, 16, { color: 0xff8a3c, speed: 7.2 });
          rt.triggerGroundCrackHeat(h.x, h.z, (h.r || 2.5) * 1.2, 0xff5a36);
        }
        if (rt.audio) rt.audio.explode();
        rt.S.shake = Math.max(rt.S.shake || 0, 0.4);
        if (rt.S.hero && Math.hypot(rt.S.hero.x - h.x, rt.S.hero.z - h.z) <= h.r + 0.4) hurtForce(rt.CFG.hazardDmg || 20, '혈월의 장판에 닿았습니다.', { vuln: true });
      }
    }
    let hw = 0;
    for (let hi = 0; hi < hList.length; hi++) { if (!hList[hi].dead) hList[hw++] = hList[hi]; }
    hList.length = hw;
  }
  function bossHazards(z) {
    const B = (rt.S.stage && rt.S.stage.boss) || {};
    const n = B.hazard || 0;
    if (!n || !rt.S) return;
    const bt = rt.bossTiming(), d0 = rt.CFG.hazardDelay || 1.05;
    const step = n > 1 ? Math.min(0.18, Math.max(0, bt.teleT + bt.chargeT - d0) / (n - 1)) : 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const rad = i === 0 ? 0 : 2.6 + Math.random() * 2.2;
      spawnHazard(rt.S.hero.x + Math.cos(a) * rad, rt.S.hero.z + Math.sin(a) * rad, (rt.CFG.hazardR || 2.5) * (0.8 + Math.random() * 0.3), d0 + i * step);
    }
  }

  return {
    shotGeo, shotMaterial, goldShotMaterial, hazardGeo, trailMaterial,
    takeShotMesh, releaseShotMesh, spawnShot, stepShots,
    takeHazardMesh, releaseHazardMesh, spawnHazard, stepHazards, bossHazards,
    shotPool, hazardPool
  };
}
