/* v2/js/modules/vfxLabPresets.js — VFX.LAB (MIT, Spellbound Labs) 100% 원본 프리셋 데이터 */
/* Zero CJK Hanja */

const clone = o => JSON.parse(JSON.stringify(o));
const cv = (...a) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push({ t: a[i], v: a[i + 1] }); return r; };
const gr = (...a) => {
  if (typeof a[0] === 'string') return a.map((c, i) => ({ t: a.length > 1 ? i / (a.length - 1) : 0, c }));
  const r = []; for (let i = 0; i < a.length; i += 2) r.push({ t: a[i], c: a[i + 1] }); return r;
};
const D2R = Math.PI / 180;

const CURVES = {
  flat: cv(0, 1, 1, 1), up: cv(0, 0, 1, 1), down: cv(0, 1, 1, 0), bell: cv(0, 0, 0.3, 1, 1, 0),
  pop: cv(0, 0, 0.12, 1, 1, 0.85), fade: cv(0, 1, 0.55, 1, 1, 0), inOut: cv(0, 0, 0.15, 1, 0.8, 1, 1, 0), grow: cv(0, 0.15, 0.35, 0.8, 1, 1)
};

const BASE = {
  visible: true, start: 0, dur: 1, pos: [0, 0, 0], pathId: null, pathFrom: 0, pathTo: 1, pathEase: 'linear',
  additive: 1, intensity: 1.6, alpha: 1, grad: gr('#ffffff', '#59e0ff', '#2a5bff'),
  alphaCurve: CURVES.flat, sizeCurve: CURVES.flat, visCurve: CURVES.flat
};

const SURF = {
  noise: 'clouds', tile: [2, 1], scroll: [1, 0], contrast: 1.4, distort: 0, tile2: [1, 1], scroll2: [0.4, 0], skew: 0,
  cut: 0.1, fill: 0.3, soft: 0.03, edgeBoost: 0, edgeW: 0.1, core: 0, coreThr: 0.7, bands: 0, gradMap: 'life',
  mediaId: null, texColor: true, texLuma: true
};

const DEFAULTS = {
  particles: Object.assign({}, BASE, {
    count: 240, emit: 'stream', burstSpread: 0, loop: false, life: [0.6, 1.2], seed: 1,
    emitMode: 'follow', alignPath: false, motion: 'free', pathTravel: 0.3,
    shape: 'point', radius: 0.3, thickness: 1, shapeScale: [1, 1, 1], rot: [0, 0, 0],
    speed: [1, 2.2], dir: [0, 1, 0], spread: 25, radial: [0, 0],
    gravity: 0, drag: 0, orbit: 0, converge: 0, turbAmp: 0, turbFreq: 1, turbSpeed: 0.6,
    size: [0.06, 0.14], stretch: 0, rotRand: 1, spin: 0,
    sprite: 'glow', soft: 0.15, halo: 0, core: 0, dissolve: 0, shade: 0, hueVar: 0, flicker: 0,
    mediaId: null, flipCols: 1, flipRows: 1, flipFps: 0, texColor: true, texLuma: false,
    alphaCurve: cv(0, 1, 0.7, 1, 1, 0), sizeCurve: cv(0, 0.2, 0.2, 1, 1, 0.3), intensity: 2.4
  }),
  ribbon: Object.assign({}, BASE, SURF, {
    mode: 'travel', travel: 0.6, tailDelay: 0.3, len: 4, width: 0.45, face: 'camera',
    strands: 1, strandVar: 0, helixR: 0, helixTurns: 3, helixSpin: 0, jitAmp: 0, jitFreq: 7, jitRate: 18, pin: 0,
    anchor: false, edgePow: 2, bias: 0, tailErode: 0.5, pathEase: 'inOut',
    noise: 'flames', tile: [2, 1], scroll: [2, 0], cut: 0.2, fill: 0.3, core: 0.6, edgeBoost: 0.8, gradMap: 'noise',
    grad: gr('#2a2bd6', '#3d8bff', '#9ff3ff', '#ffffff'), sizeCurve: cv(0, 0.9, 0.15, 1, 1, 0), intensity: 2.2
  }),
  mesh: Object.assign({}, BASE, SURF, {
    prim: 'ring', inner: 0.78, taper: 1, spikes: 28, seed: 1, size: [2.4, 1, 2.4], rot: [0, 0, 0], spin: 0, facing: 'none', alignPath: false,
    twist: 0, wobble: 0, wobTile: 3, wobSpeed: 1, fadeV0: 0.12, fadeV1: 0.3, fresnel: 0, fresPow: 2,
    dur: 0.7, tile: [8, 1], scroll: [0, 0.6], cut: 0.2, fill: 0.4, core: 0.4, edgeBoost: 1, gradMap: 'noise',
    grad: gr('#3b2bd6', '#59b6ff', '#d9fbff'), sizeCurve: cv(0, 0.1, 0.25, 0.75, 1, 1), visCurve: cv(0, 1, 0.3, 1, 1, 0), intensity: 2.4
  }),
  occluder: {
    visible: true, start: 0, dur: 1, always: true, shape: 'sphere', size: [0.8, 0.8, 0.8], pos: [0, 0, 0], rot: [0, 0, 0], spin: 0,
    pathId: null, pathFrom: 0, pathTo: 1, pathEase: 'linear', alignPath: false, sizeCurve: CURVES.flat, ghost: false
  }
};

let uid = 1;
const newId = p => p + (uid++).toString(36);
function L(type, o) {
  const l = Object.assign(clone(DEFAULTS[type]), clone(o || {}));
  l.type = type;
  l.id = l.id || newId('L');
  return l;
}
function makePath(name, points, o) {
  return Object.assign({
    id: newId('P'),
    name,
    points: points.map(p => p.map(v => Math.round(v * 1000) / 1000)),
    closed: false
  }, o || {});
}
function baseProject(name, duration) {
  return { name, duration, paths: [], layers: [] };
}

export const VFX_LAB_PRESETS = {
  flamePillar() {
    const p = baseProject('Flame Pillar', 3.0);
    const fire = gr(0, '#7a0c05', 0.3, '#e8320c', 0.58, '#ff8a1f', 0.82, '#ffd34d', 1, '#fffbe0');
    const life = cv(0, 0, 0.12, 1, 0.82, 1, 1, 0);
    p.layers.push(
      L('mesh', { name: 'Ground seal', prim: 'disc', start: 0, dur: 3, pos: [0, 0.03, 0], size: [2.3, 1, 2.3], noise: 'sigil', tile: [6, 1], scroll: [0.12, 0], fill: 0, soft: 0.08, core: 0.3, coreThr: 0.8, gradMap: 'life', grad: gr('#ff8a1f', '#ffb14d'), sizeCurve: cv(0, 0.6, 0.1, 1, 1, 1), visCurve: life, fadeV0: 0, fadeV1: 0, intensity: 2.2 }),
      L('mesh', { name: 'Outer flames', prim: 'cylinder', taper: 1.7, start: 0, dur: 3, size: [0.8, 4.6, 0.8], noise: 'clouds', tile: [6, 0.8], scroll: [0.35, 1.7], contrast: 1.15, distort: 0.7, tile2: [3, 1.2], scroll2: [-0.2, 1.1], skew: 0.9, twist: 1.3, wobble: 0.14, wobTile: 3, wobSpeed: 1.5, cut: 0.3, fill: 0, soft: 0.025, edgeBoost: 0.4, bands: 5, grad: fire, sizeCurve: cv(0, 0.3, 0.15, 1, 1, 1), visCurve: life, fadeV0: 0.04, fadeV1: 0.95, intensity: 1.35, additive: 0.35 }),
      L('mesh', { name: 'Inner core', prim: 'cylinder', taper: 1.5, start: 0.05, dur: 2.9, size: [0.42, 3.6, 0.42], noise: 'clouds', tile: [4, 0.8], scroll: [-0.5, 2.6], contrast: 1.2, distort: 0.5, tile2: [2, 1], scroll2: [0.3, 1.5], skew: -0.8, twist: -1, cut: 0.34, fill: 0, soft: 0.03, core: 0.3, coreThr: 0.8, bands: 4, grad: gr('#ff5a14', '#ffb02e', '#fff1b8'), sizeCurve: cv(0, 0.3, 0.15, 1, 1, 1), visCurve: life, fadeV0: 0.04, fadeV1: 0.95, intensity: 1.3, additive: 0.45 }),
      L('particles', { name: 'Embers', start: 0, dur: 3, loop: true, count: 260, life: [0.9, 1.8], shape: 'ring', radius: 0.75, thickness: 0.6, dir: [0, 1, 0], speed: [1.6, 3.6], spread: 12, orbit: 2.6, turbAmp: 0.25, turbFreq: 1.2, size: [0.03, 0.085], sprite: 'diamond', soft: 0.04, halo: 0.4, spin: 3, flicker: 0.25, grad: gr('#fffbe0', '#ffb02e', '#e8320c'), sizeCurve: cv(0, 0.3, 0.2, 1, 1, 0), intensity: 3.4 }),
      L('particles', { name: 'Flame licks', start: 0, dur: 3, loop: true, count: 70, life: [0.5, 1], shape: 'ring', radius: 0.55, dir: [0, 1, 0], speed: [1.5, 3], spread: 8, orbit: 3.4, size: [0.18, 0.36], sprite: 'flame', soft: 0.03, dissolve: 0.8, rotRand: 0, grad: gr('#fff3b0', '#ff8a1f', '#b3160a'), sizeCurve: cv(0, 0.4, 0.25, 1, 1, 0.3), intensity: 1.5, additive: 0.6 }),
      L('particles', { name: 'Toon smoke', start: 0.2, dur: 2.6, count: 34, pos: [0, 2.6, 0], life: [1, 1.7], shape: 'ring', radius: 0.9, dir: [0, 1, 0], speed: [0.6, 1.3], spread: 30, orbit: 1.2, size: [0.4, 0.75], sprite: 'smoke', soft: 0.02, dissolve: 0.9, shade: 0.45, additive: 0, alpha: 0.7, grad: gr('#3d2620', '#261b20', '#15131a'), alphaCurve: cv(0, 0, 0.2, 1, 0.7, 0.8, 1, 0), sizeCurve: cv(0, 0.3, 0.4, 0.9, 1, 1), intensity: 1 }),
      L('mesh', { name: 'Heat ring', prim: 'ring', inner: 0.82, start: 0, dur: 0.7, pos: [0, 0.06, 0], size: [3.6, 1, 3.6], tile: [12, 1], scroll: [0, 1], cut: 0.22, fill: 0.4, core: 0.5, edgeBoost: 1, grad: fire, intensity: 2.2 })
    );
    return p;
  },

  crescentSlash() {
    const p = baseProject('Crescent Slash', 1.5);
    const arc = makePath('Swing', [-105, -70, -35, 0, 35, 70, 105].map(a => [Math.sin(a * D2R) * 1.95, 1.15 + Math.sin(a * D2R) * 0.5, Math.cos(a * D2R) * 1.95 - 0.4]));
    p.paths.push(arc);
    const blue = gr(0, '#1522b8', 0.4, '#2f7dff', 0.78, '#8ff3ff', 1, '#ffffff');
    const sw = { pathId: arc.id, start: 0.02, pathEase: 'cubicOut' };
    p.layers.push(
      L('ribbon', Object.assign({ name: 'Blade', dur: 0.8, travel: 0.3, tailDelay: 0.52, width: 1.15, face: 'flat', noise: 'clouds', tile: [1.4, 2.4], scroll: [2.2, 0], contrast: 1.7, distort: 0.3, tile2: [1, 2], scroll2: [0.8, 0], cut: 0.14, fill: 0.62, soft: 0.02, edgeBoost: 1, edgeW: 0.1, core: 0.85, coreThr: 0.72, grad: blue, sizeCurve: cv(0, 0, 0.3, 1, 1, 0), visCurve: cv(0, 1, 0.38, 1, 1, 0), tailErode: 0.5, bias: 0.55, edgePow: 1.5, intensity: 2.2, additive: 0.9 }, sw)),
      L('ribbon', Object.assign({ name: 'Edge line', dur: 0.62, travel: 0.38, tailDelay: 0.34, width: 0.13, face: 'flat', noise: 'none', fill: 1, core: 1, coreThr: 0.3, gradMap: 'life', grad: gr('#ffffff', '#9ff3ff'), sizeCurve: cv(0, 0, 0.25, 1, 1, 0), visCurve: CURVES.fade, tailErode: 0, intensity: 4.2 }, sw)),
      L('particles', Object.assign({ name: 'Sparks', dur: 0.26, count: 240, alignPath: true, life: [0.25, 0.65], dir: [0, 1, 0], speed: [2, 7], spread: 38, radial: [0, 0.6], drag: 3.2, gravity: 1.5, size: [0.03, 0.075], stretch: 0.05, sprite: 'streak', soft: 0.05, core: 0.7, grad: gr('#ffffff', '#7fe9ff', '#2f5bff'), sizeCurve: CURVES.down, intensity: 4 }, sw)),
      L('particles', { name: 'Glints', pathId: arc.id, emitMode: 'along', emit: 'burst', burstSpread: 0.15, start: 0.12, dur: 0.2, count: 30, life: [0.3, 0.75], speed: [0, 0], radial: [0.2, 0.9], drag: 2, size: [0.08, 0.22], sprite: 'star', soft: 0.03, halo: 0.5, spin: 3, flicker: 0.3, grad: gr('#ffffff', '#9ff3ff', '#3f6bff'), sizeCurve: CURVES.bell, intensity: 3.4 }),
      L('particles', { name: 'Mist shards', pathId: arc.id, emitMode: 'along', emit: 'burst', burstSpread: 0.1, start: 0.2, dur: 0.2, count: 40, life: [0.4, 0.9], speed: [0.2, 0.8], dir: [0, 1, 0], spread: 60, radial: [0.1, 0.5], drag: 1.5, size: [0.05, 0.13], sprite: 'shard', soft: 0.02, spin: 4, grad: gr('#bff6ff', '#3f8bff', '#1a2bd6'), sizeCurve: CURVES.down, intensity: 2.4 })
    );
    return p;
  },

  inkSlash() {
    const p = baseProject('Ink Slash', 1.6);
    const arc = makePath('Stroke', [-105, -70, -35, 0, 35, 70, 105].map(a => [Math.sin(a * D2R) * 1.95, 1.15 + Math.sin(a * D2R) * 0.5, Math.cos(a * D2R) * 1.95 - 0.4]));
    p.paths.push(arc);
    const ink = gr('#12131a', '#242733');
    const sw = { pathId: arc.id, start: 0.02, pathEase: 'cubicOut' };
    p.layers.push(
      L('ribbon', Object.assign({ name: 'Dry brush', dur: 1.2, travel: 0.26, tailDelay: 0.62, width: 1.8, face: 'flat', noise: 'clouds', tile: [0.6, 9], scroll: [0.6, 0], contrast: 2.2, cut: 0.5, fill: 0, soft: 0.005, core: 0, edgeBoost: 0, gradMap: 'life', grad: ink, additive: 0, sizeCurve: cv(0, 0, 0.3, 1, 1, 0.15), visCurve: cv(0, 1, 0.55, 1, 1, 0), tailErode: 0.5, bias: 0.3, edgePow: 2.5, intensity: 1.0 }, sw)),
      L('ribbon', Object.assign({ name: 'Brush stroke', dur: 1.2, travel: 0.26, tailDelay: 0.62, width: 1.15, face: 'flat', noise: 'clouds', tile: [1.2, 3], scroll: [0.8, 0], contrast: 2, cut: 0.2, fill: 0.55, soft: 0.005, core: 0, edgeBoost: 0, gradMap: 'life', grad: ink, additive: 0, sizeCurve: cv(0, 0, 0.25, 1, 1, 0.1), visCurve: cv(0, 1, 0.55, 1, 1, 0), tailErode: 0.7, bias: 0.4, edgePow: 1.6, intensity: 1.0 }, sw)),
      L('particles', Object.assign({ name: 'Ink splatter', dur: 0.24, count: 110, alignPath: true, life: [0.5, 1.1], dir: [0, 1, 0], speed: [1, 5.5], spread: 42, radial: [0.3, 2.2], gravity: 4.5, drag: 1.6, size: [0.025, 0.13], sprite: 'disc', soft: 0.005, grad: ink, additive: 0, sizeCurve: cv(0, 1, 0.7, 1, 1, 0.5), intensity: 1.0 }, sw)),
      L('particles', { name: 'Drips', pathId: arc.id, emitMode: 'along', emit: 'burst', burstSpread: 0.15, start: 0.18, dur: 0.2, count: 18, life: [0.6, 1.1], speed: [0, 0], gravity: 5, drag: 0.5, size: [0.04, 0.1], sprite: 'drop', soft: 0.005, rotRand: 0, grad: ink, additive: 0, sizeCurve: cv(0, 0.5, 0.2, 1, 1, 0.6), intensity: 1.0 })
    );
    return p;
  },

  blackHole() {
    const p = baseProject('Black Hole', 4.0);
    const c = [0, 1.6, 0], tilt = [16, 0, 9], life = cv(0, 0, 0.12, 1, 0.86, 1, 1, 0);
    const acc = gr(0, '#3a0a00', 0.35, '#d84a0c', 0.7, '#ffb02e', 1, '#fff3c4');
    const jet = (name, rot) => L('mesh', { name, prim: 'cylinder', taper: 0.15, start: 0.2, dur: 3.6, pos: c, rot, size: [0.11, 2.5, 0.11], noise: 'streaks', tile: [4, 0.5], scroll: [0, 3], contrast: 1.4, cut: 0.1, fill: 0.5, soft: 0.1, core: 0.8, coreThr: 0.5, gradMap: 'noise', grad: gr('#2f4bff', '#8fc8ff', '#ffffff'), visCurve: life, fadeV0: 0.1, fadeV1: 0.7, intensity: 2.2 });
    p.layers.push(
      L('mesh', { name: 'Lensing halo', prim: 'sphere', start: 0, dur: 4, pos: c, size: [1.3, 1.3, 1.3], noise: 'none', cut: 0, fill: 1, soft: 0.3, fresnel: 0.97, fresPow: 3.5, gradMap: 'life', grad: gr('#ff8a1f', '#ffb02e'), visCurve: life, fadeV0: 0, fadeV1: 0, intensity: 0.5 }),
      jet('Jet up', tilt),
      jet('Jet down', [tilt[0] + 180, 0, -tilt[2]]),
      L('mesh', { name: 'Accretion disc', prim: 'disc', start: 0, dur: 4, pos: c, rot: tilt, size: [2.5, 1, 2.5], noise: 'flames', tile: [4, 1.2], scroll: [0.55, -0.45], contrast: 1.5, distort: 0.5, tile2: [3, 1], scroll2: [-0.2, -0.3], skew: 3, cut: 0.24, fill: 0.05, soft: 0.03, bands: 5, edgeBoost: 0.6, grad: acc, sizeCurve: cv(0, 0, 0.15, 1, 0.86, 1, 1, 0), visCurve: life, fadeV0: 0.32, fadeV1: 0.2, intensity: 2.1, additive: 0.85 }),
      L('particles', { name: 'Infall', start: 0, dur: 4, loop: true, count: 280, pos: c, rot: tilt, life: [0.8, 1.6], shape: 'ring', radius: 2.8, thickness: 0.3, speed: [0, 0], orbit: 3.6, converge: 0.93, size: [0.03, 0.085], stretch: 0.035, sprite: 'streak', core: 0.5, grad: gr('#d84a0c', '#ffb02e', '#ffffff'), alphaCurve: cv(0, 0, 0.2, 1, 1, 1), sizeCurve: cv(0, 0.4, 0.5, 1, 1, 0.2), intensity: 3.2 }),
      L('occluder', { name: 'Event horizon', shape: 'sphere', start: 0, dur: 4, size: [0.66, 0.66, 0.66], pos: [0, 1.27, 0], ghost: false, always: false, sizeCurve: cv(0, 0, 0.15, 1, 0.86, 1, 1, 0) }),
      L('mesh', { name: 'Photon ring', prim: 'ring', inner: 0.84, facing: 'camera', start: 0, dur: 4, pos: c, size: [0.43, 1, 0.43], noise: 'none', cut: 0, fill: 1, soft: 0.1, core: 0.9, coreThr: 0.3, gradMap: 'life', grad: gr('#fff3c4', '#ffb02e'), sizeCurve: cv(0, 0, 0.15, 1, 0.86, 1, 1, 0), visCurve: life, fadeV0: 0.45, fadeV1: 0.45, intensity: 3.2 })
    );
    return p;
  },

  frostNova() {
    const p = baseProject('Frost Nova', 2.4);
    const ice = gr(0, '#0b2a6b', 0.4, '#2f8bff', 0.75, '#9fe8ff', 1, '#ffffff'), c = [0, 0.3, 0];
    p.layers.push(
      L('mesh', { name: 'Frost ring', prim: 'ring', inner: 0.8, start: 0.02, dur: 0.75, pos: [0, 0.05, 0], size: [5.2, 1, 5.2], noise: 'cells', tile: [18, 1], scroll: [0, 0.8], contrast: 1.5, cut: 0.22, fill: 0.3, core: 0.6, edgeBoost: 1, grad: ice, sizeCurve: cv(0, 0.05, 0.25, 0.7, 1, 1), visCurve: cv(0, 1, 0.3, 0.9, 1, 0), intensity: 2.6 }),
      L('mesh', { name: 'Rime', prim: 'disc', start: 0.05, dur: 2.1, pos: [0, 0.03, 0], size: [2.6, 1, 2.6], noise: 'cells', tile: [14, 3], scroll: [0, 0], contrast: 2.2, cut: 0.4, fill: 0, soft: 0.01, gradMap: 'noise', grad: gr('#123a9a', '#59c8ff', '#e8fbff'), sizeCurve: cv(0, 0.2, 0.2, 1, 1, 1), visCurve: cv(0, 1, 0.6, 1, 1, 0), fadeV0: 0, fadeV1: 0.5, intensity: 1.8 }),
      L('particles', { name: 'Cold mist', emit: 'burst', burstSpread: 0.15, start: 0.05, dur: 0.2, count: 26, pos: c, life: [1, 1.7], shape: 'ring', radius: 1.4, speed: [0, 0.3], radial: [0.6, 1.8], drag: 1.6, size: [0.5, 1], sprite: 'smoke', soft: 0.04, dissolve: 0.8, shade: 0.3, additive: 0.3, grad: gr('#cfefff', '#5a8bd6', '#1b2a55'), alphaCurve: cv(0, 0.7, 0.5, 0.45, 1, 0), sizeCurve: cv(0, 0.3, 0.3, 1, 1, 1), intensity: 1 }),
      L('mesh', { name: 'Ice crown', prim: 'spikes', inner: 0.18, spikes: 46, seed: 7, start: 0.03, dur: 1.9, pos: [0, 0.1, 0], size: [2.3, 2.9, 2.3], noise: 'cells', tile: [3, 2], scroll: [0, 0], contrast: 1.3, cut: 0.08, fill: 0.55, soft: 0.01, bands: 3, edgeBoost: 0.8, core: 0.5, coreThr: 0.8, gradMap: 'v', grad: gr('#ffffff', '#9fe8ff', '#2f8bff'), sizeCurve: cv(0, 0, 0.1, 1.05, 0.2, 1, 1, 1), visCurve: cv(0, 1, 0.65, 1, 1, 0), fadeV0: 0, fadeV1: 0.25, additive: 0.55, intensity: 2 }),
      L('mesh', { name: 'Core flash', prim: 'dome', start: 0.02, dur: 0.4, size: [1.5, 1.2, 1.5], noise: 'none', cut: 0, fill: 1, soft: 0.2, fresnel: -0.5, core: 1, coreThr: 0.5, gradMap: 'life', grad: gr('#ffffff', '#9fe8ff'), sizeCurve: cv(0, 0.2, 0.3, 1, 1, 1.2), visCurve: CURVES.fade, fadeV0: 0, fadeV1: 0.2, intensity: 3.2 }),
      L('particles', { name: 'Shards', emit: 'burst', start: 0.03, dur: 0.1, count: 130, pos: c, life: [0.5, 1.2], dir: [0, 1, 0], speed: [0, 2.5], spread: 60, radial: [3, 8.5], gravity: 5, drag: 2.4, size: [0.05, 0.15], sprite: 'shard', soft: 0.02, spin: 7, core: 0.3, grad: gr('#ffffff', '#9fe8ff', '#2f6bff'), sizeCurve: CURVES.down, intensity: 3 }),
      L('particles', { name: 'Snow glints', emit: 'burst', burstSpread: 0.5, start: 0.2, dur: 0.5, count: 150, pos: [0, 0.9, 0], life: [1, 1.9], shape: 'sphere', radius: 2.3, shapeScale: [1, 0.45, 1], dir: [0, 1, 0], speed: [0.05, 0.4], spread: 180, turbAmp: 0.2, size: [0.03, 0.09], sprite: 'star', soft: 0.04, halo: 0.4, spin: 2, flicker: 0.35, grad: gr('#ffffff', '#bfeeff', '#59a8ff'), sizeCurve: CURVES.bell, intensity: 3 })
    );
    return p;
  },

  toxicCloud() {
    const p = baseProject('Toxic Cloud', 3.6);
    const life = cv(0, 0, 0.12, 1, 0.85, 1, 1, 0);
    p.layers.push(
      L('mesh', { name: 'Puddle', prim: 'disc', start: 0, dur: 3.6, pos: [0, 0.03, 0], size: [2, 1, 2], noise: 'waves', tile: [6, 2], scroll: [0.05, -0.25], contrast: 1.6, distort: 0.4, cut: 0.28, fill: 0.15, soft: 0.02, bands: 4, edgeBoost: 0.6, additive: 0.5, gradMap: 'noise', grad: gr('#123d14', '#4fae2a', '#b8f24a'), sizeCurve: cv(0, 0.3, 0.15, 1, 1, 1), visCurve: life, fadeV0: 0, fadeV1: 0.3, intensity: 1.5 }),
      L('mesh', { name: 'Warning ring', prim: 'ring', inner: 0.93, start: 0, dur: 3.6, pos: [0, 0.05, 0], size: [2.15, 1, 2.15], spin: -30, noise: 'dots', tile: [24, 1], scroll: [0, 0], contrast: 1.2, cut: 0.2, fill: 0.2, core: 0.4, gradMap: 'life', grad: gr('#eaff8a', '#8ae234'), visCurve: life, fadeV0: 0.2, fadeV1: 0.2, intensity: 2.2 }),
      L('mesh', { name: 'Fume column', prim: 'cylinder', taper: 1.5, start: 0.1, dur: 3.4, size: [1.1, 2.6, 1.1], noise: 'clouds', tile: [5, 1], scroll: [0.15, 0.55], contrast: 1.2, distort: 0.6, cut: 0.4, fill: 0, soft: 0.08, additive: 0.7, gradMap: 'noise', grad: gr('#1d5a22', '#6fd62f', '#eaff8a'), visCurve: life, fadeV0: 0.05, fadeV1: 0.9, twist: 0.6, intensity: 0.9 }),
      L('particles', { name: 'Gas', start: 0, dur: 3.6, loop: true, count: 42, pos: [0, 0.5, 0], life: [1.6, 2.6], shape: 'ring', radius: 1.2, dir: [0, 1, 0], speed: [0.15, 0.55], spread: 40, radial: [0.1, 0.5], turbAmp: 0.2, size: [0.45, 0.9], sprite: 'smoke', soft: 0.02, dissolve: 0.9, shade: 0.42, additive: 0.1, grad: gr('#b8f24a', '#4fae2a', '#1d5a22'), alphaCurve: cv(0, 0, 0.2, 0.85, 0.7, 0.7, 1, 0), sizeCurve: cv(0, 0.4, 0.5, 1, 1, 1), intensity: 1.1 }),
      L('particles', { name: 'Bubbles', start: 0, dur: 3.6, loop: true, count: 54, pos: [0, 0.1, 0], life: [0.8, 1.7], shape: 'ring', radius: 1.3, dir: [0, 1, 0], speed: [0.5, 1.4], spread: 10, turbAmp: 0.15, size: [0.06, 0.17], sprite: 'ring', soft: 0.03, rotRand: 0, grad: gr('#eaff8a', '#8ae234'), alphaCurve: cv(0, 0, 0.15, 1, 0.9, 1, 1, 0), sizeCurve: cv(0, 0.3, 0.85, 1, 1, 1.0), intensity: 2.1 }),
      L('particles', { name: 'Spores', start: 0, dur: 3.6, loop: true, count: 110, pos: [0, 0.4, 0], life: [1.2, 2.2], shape: 'sphere', radius: 1.5, shapeScale: [1, 0.6, 1], dir: [0, 1, 0], speed: [0.1, 0.6], spread: 60, orbit: 0.5, turbAmp: 0.3, size: [0.02, 0.055], sprite: 'glow', soft: 0.3, flicker: 0.3, grad: gr('#ffffff', '#eaff8a', '#6fd62f'), sizeCurve: CURVES.bell, intensity: 3 })
    );
    return p;
  },

  toonBlast() {
    const p = baseProject('Toon Blast', 2.2);
    const fire = gr(0, '#5a0d06', 0.3, '#d8300c', 0.58, '#ff8a1f', 0.82, '#ffd34d', 1, '#fffbe0');
    const c = [0, 1.2, 0];
    p.layers.push(
      L('mesh', { name: 'Shockwave', prim: 'ring', inner: 0.84, start: 0.02, dur: 0.7, pos: [0, 0.06, 0], size: [5.2, 1, 5.2], tile: [16, 1], scroll: [0, 1.2], cut: 0.25, fill: 0.38, core: 0.6, edgeBoost: 1, grad: fire, sizeCurve: cv(0, 0.05, 0.25, 0.7, 1, 1), visCurve: cv(0, 1, 0.3, 0.9, 1, 0), intensity: 2.8 }),
      L('particles', { name: 'Toon smoke', emit: 'burst', burstSpread: 0.12, start: 0.06, dur: 0.2, count: 34, pos: c, life: [1, 1.8], shape: 'sphere', radius: 0.7, speed: [0.2, 0.8], dir: [0, 1, 0], spread: 40, radial: [0.8, 2.4], drag: 1.8, size: [0.6, 1.2], sprite: 'smoke', soft: 0.02, dissolve: 1, shade: 0.45, additive: 0, grad: gr(0, '#ffcf7a', 0.25, '#9a4a2a', 0.6, '#3a2628', 1, '#1c181f'), alphaCurve: cv(0, 1, 0.65, 1, 1, 0), sizeCurve: cv(0, 0.3, 0.2, 0.9, 1, 1), intensity: 1 }),
      L('mesh', { name: 'Fireball', prim: 'sphere', start: 0, dur: 0.9, pos: c, size: [1.5, 1.5, 1.5], noise: 'clouds', tile: [4, 2.5], scroll: [0.25, 0.8], contrast: 1.3, distort: 0.6, tile2: [3, 2], scroll2: [0, 0.8], cut: 0.25, fill: 0.3, soft: 0.03, edgeBoost: 1.2, edgeW: 0.08, bands: 4, wobble: 0.28, wobTile: 4, wobSpeed: 1.5, grad: fire, sizeCurve: cv(0, 0.1, 0.15, 0.85, 1, 1.15), visCurve: cv(0, 1, 0.22, 1, 0.85, 0, 1, 0), fadeV0: 0, fadeV1: 0, intensity: 1.7, additive: 0.45 }),
      L('mesh', { name: 'Hot core', prim: 'sphere', start: 0, dur: 0.4, pos: c, size: [1.1, 1.1, 1.1], noise: 'none', fill: 1, fresnel: -0.7, fresPow: 1.2, core: 1, coreThr: 0.5, gradMap: 'life', grad: gr('#ffffff', '#ffe27a'), sizeCurve: cv(0, 0.2, 0.2, 1, 1, 0.6), visCurve: cv(0, 1, 0.3, 1, 1, 0), fadeV0: 0, fadeV1: 0, intensity: 4.5 }),
      L('mesh', { name: 'Impact spikes', prim: 'spikes', inner: 0.1, spikes: 44, seed: 4, start: 0, dur: 0.38, pos: c, size: [3.6, 3.6, 3.6], noise: 'none', fill: 1, core: 0.8, coreThr: 0.2, gradMap: 'v', grad: gr('#ffffff', '#ffd34d', '#ff6a14'), sizeCurve: cv(0, 0.1, 0.25, 0.9, 1, 1.1), visCurve: cv(0, 1, 0.3, 1, 1, 0), fadeV0: 0, fadeV1: 0.6, intensity: 3.8 }),
      L('particles', { name: 'Debris', emit: 'burst', start: 0.02, dur: 0.1, count: 180, pos: c, life: [0.4, 1.1], speed: [0, 3], dir: [0, 1, 0], spread: 50, radial: [4, 11], gravity: 7, drag: 2.2, size: [0.035, 0.1], stretch: 0.05, sprite: 'streak', core: 0.6, grad: gr('#fffbe0', '#ffb02e', '#d8300c'), sizeCurve: CURVES.down, intensity: 4 }),
      L('particles', { name: 'Embers', emit: 'burst', burstSpread: 0.3, start: 0.1, dur: 0.3, count: 90, pos: c, life: [0.9, 1.8], shape: 'sphere', radius: 1.2, speed: [0.2, 1], dir: [0, 1, 0], spread: 30, radial: [0.2, 1.2], drag: 1, gravity: -0.4, turbAmp: 0.3, size: [0.03, 0.07], sprite: 'diamond', halo: 0.4, flicker: 0.4, spin: 3, grad: gr('#fffbe0', '#ff9a1f', '#b3160a'), sizeCurve: CURVES.bell, intensity: 3.4 })
    );
    return p;
  },

  thunderStrike() {
    const p = baseProject('Thunder Strike', 1.9);
    const bolt = makePath('Bolt', [[0.9, 6.6, 0.2], [0.2, 4.7, -0.3], [-0.5, 3.1, 0.3], [0.3, 1.5, 0], [0, 0, 0]]);
    p.paths.push(bolt);
    const elec = gr('#ffffff', '#a8d8ff', '#3f6bff');
    const hit = { pathId: bolt.id, pathFrom: 1, pathTo: 1, start: 0.16 };
    p.layers.push(
      L('ribbon', { name: 'Leader', pathId: bolt.id, start: 0, dur: 0.16, mode: 'travel', travel: 1, tailDelay: 0.35, pathEase: 'in', width: 0.05, jitAmp: 0.12, jitFreq: 12, jitRate: 30, noise: 'none', fill: 1, core: 1, coreThr: 0.3, gradMap: 'life', grad: elec, sizeCurve: cv(0, 1, 1, 0.3), intensity: 3.5 }),
      L('ribbon', { name: 'Main bolt', pathId: bolt.id, start: 0.16, dur: 0.42, mode: 'full', width: 0.26, jitAmp: 0.26, jitFreq: 11, jitRate: 24, pin: 0.6, noise: 'none', fill: 1, soft: 0.05, core: 1, coreThr: 0.35, edgeBoost: 1, gradMap: 'life', grad: gr('#bfe2ff', '#6f9bff'), sizeCurve: cv(0, 0.7, 0.5, 1, 1, 0.8), visCurve: cv(0, 1, 0.25, 0.55, 0.4, 1, 1, 0), edgePow: 1.4, intensity: 5 }),
      L('ribbon', { name: 'Branches', pathId: bolt.id, start: 0.16, dur: 0.36, mode: 'full', width: 0.07, strands: 5, strandVar: 0.6, jitAmp: 0.55, jitFreq: 8, jitRate: 20, pin: 1, noise: 'none', fill: 1, core: 0.8, coreThr: 0.4, gradMap: 'life', grad: elec, visCurve: cv(0, 1, 0.5, 0.8, 1, 0), intensity: 3 }),
      L('mesh', Object.assign({ name: 'Shockwave', prim: 'ring', inner: 0.8, pos: [0, 0.05, 0], size: [4.2, 1, 4.2], dur: 0.6, tile: [14, 1], scroll: [0, 1.4], cut: 0.25, fill: 0.35, core: 0.6, edgeBoost: 1, grad: gr('#1a2a8a', '#6fb7ff', '#ffffff'), sizeCurve: cv(0, 0.05, 0.25, 0.7, 1, 1), visCurve: cv(0, 1, 0.3, 0.9, 1, 0), intensity: 3 }, hit)),
      L('mesh', Object.assign({ name: 'Ground flash', prim: 'dome', size: [1.5, 1.2, 1.5], dur: 0.32, noise: 'flames', tile: [6, 1.5], scroll: [0, 2.4], cut: 0.25, fill: 0.2, fresnel: -0.3, core: 0.7, coreThr: 0.7, grad: gr('#2a3fd6', '#6fb7ff', '#ffffff'), sizeCurve: cv(0, 0.2, 0.25, 1, 1, 1.2), visCurve: cv(0, 1, 0.3, 1, 1, 0), fadeV0: 0.05, fadeV1: 0.5, intensity: 2.2 }, hit)),
      L('mesh', Object.assign({ name: 'Scorch seal', prim: 'disc', pos: [0, 0.03, 0], size: [1.9, 1, 1.9], dur: 1.4, noise: 'flames', tile: [14, 0.8], scroll: [0.15, 0.5], contrast: 2.4, cut: 0.35, fill: 0, soft: 0.03, gradMap: 'noise', grad: gr('#16206e', '#4f8bff', '#d9ecff'), sizeCurve: cv(0, 0.5, 0.1, 1, 1, 1), visCurve: cv(0, 1, 0.2, 0.75, 1, 0), fadeV0: 0.1, fadeV1: 0.6, intensity: 2.2 }, hit)),
      L('particles', Object.assign({ name: 'Ground sparks', emit: 'burst', count: 170, dur: 0.1, life: [0.35, 0.95], dir: [0, 1, 0], speed: [1, 5], spread: 65, radial: [2, 6], gravity: 9, drag: 1.6, size: [0.03, 0.08], stretch: 0.045, sprite: 'streak', core: 0.7, grad: elec, sizeCurve: CURVES.down, intensity: 4.2 }, hit)),
      L('particles', Object.assign({ name: 'Static', emit: 'stream', count: 60, dur: 0.9, life: [0.12, 0.3], shape: 'sphere', radius: 1.3, shapeScale: [1, 0.5, 1], speed: [0, 0], size: [0.08, 0.24], sprite: 'cross', soft: 0.02, spin: 0, flicker: 0.6, grad: elec, sizeCurve: cv(0, 1, 0.5, 0.4, 1, 0), intensity: 3 }, hit, { pos: [0, 0.5, 0], start: 0.2 }))
    );
    return p;
  },

  spiralWard() {
    const p = baseProject('Spiral Ward', 3.0);
    const rise = makePath('Axis', [[0, 0.1, 0], [0, 2.3, 0]]);
    p.paths.push(rise);
    const teal = gr(0, '#06323a', 0.4, '#12a594', 0.75, '#7ff3d8', 1, '#fff9e0');
    const life = cv(0, 0, 0.1, 1, 0.88, 1, 1, 0);
    p.layers.push(
      L('mesh', { name: 'Seal', prim: 'disc', start: 0, dur: 3.0, pos: [0, 0.03, 0], size: [1.9, 1, 1.9], noise: 'sigil', tile: [9, 1], scroll: [0.1, 0], cut: 0, fill: 0, soft: 0.08, gradMap: 'life', grad: gr('#7ff3d8', '#ffe9a8'), sizeCurve: cv(0, 0.5, 0.1, 1, 1, 1), visCurve: life, fadeV0: 0, fadeV1: 0, intensity: 2.2 }),
      L('mesh', { name: 'Ward shell', prim: 'sphere', start: 0, dur: 3.0, pos: [0, 1.05, 0], size: [1.35, 1.35, 1.35], spin: 30, noise: 'cells', tile: [8, 4], scroll: [0.1, 0.15], contrast: 1.6, cut: 0.3, fill: 0.05, soft: 0.02, edgeBoost: 1, fresnel: 0.75, fresPow: 1.6, gradMap: 'noise', grad: teal, visCurve: life, fadeV0: 0.05, fadeV1: 0.05, intensity: 1.8 }),
      L('ribbon', { name: 'Orbit bands', pathId: rise.id, start: 0, dur: 3.0, mode: 'full', width: 0.2, strands: 3, helixR: 1.02, helixTurns: 1.4, helixSpin: 2.6, noise: 'flames', tile: [3, 1], scroll: [1.6, 0], cut: 0.18, fill: 0.3, soft: 0.03, core: 0.7, coreThr: 0.7, edgeBoost: 0.8, gradMap: 'noise', grad: teal, sizeCurve: cv(0, 0, 0.5, 1, 1, 0), visCurve: life, tailErode: 0, intensity: 2.3 }),
      L('ribbon', { name: 'Counter threads', pathId: rise.id, start: 0, dur: 3.0, mode: 'full', width: 0.05, strands: 4, helixR: 1.25, helixTurns: -1.1, helixSpin: -3.4, noise: 'none', cut: 0, fill: 1, core: 0.9, coreThr: 0.4, gradMap: 'life', grad: gr('#ffffff', '#ffe9a8'), sizeCurve: cv(0, 0, 0.5, 1, 1, 0), visCurve: life, tailErode: 0, intensity: 3 }),
      L('particles', { name: 'Orbiters', start: 0, dur: 3.0, loop: true, count: 150, pos: [0, 0.2, 0], life: [1.2, 2.2], shape: 'ring', radius: 1.2, thickness: 0.25, dir: [0, 1, 0], speed: [0.35, 0.9], spread: 4, orbit: 2.4, size: [0.04, 0.11], sprite: 'star', soft: 0.04, halo: 0.5, spin: 2, grad: gr('#ffffff', '#7ff3d8', '#12a594'), sizeCurve: CURVES.bell, intensity: 3 })
    );
    return p;
  }
};
