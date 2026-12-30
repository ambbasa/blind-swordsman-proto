/* v654: 보스 걷기·달리기 모션 수정 + 소울라이크 보스전 공략감 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
async function loadGltfPkg(pkg, legacyPath) {
  try { return await import(pkg); } catch (_) { return await import(legacyPath); }
}
const { NodeIO } = await loadGltfPkg(
  '@gltf-transform/core',
  '/mnt/bot/box/.local/lib/node_modules/@gltf-transform/cli/node_modules/@gltf-transform/core/dist/index.js'
);
const { ALL_EXTENSIONS } = await loadGltfPkg(
  '@gltf-transform/extensions',
  '/mnt/bot/box/.local/lib/node_modules/@gltf-transform/cli/node_modules/@gltf-transform/extensions/dist/index.js'
);
import { MeshoptDecoder } from '../../v2/vendor/addons/libs/meshopt_decoder.module.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';
import { tickChainedSlash } from '../../v2/js/modules/bossPathGimmicks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function qmul(a, b) { const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b; return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]; }
function qrot(q, v) { const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [r[0], r[1], r[2]]; }
function mat(T, R, S) {
  const [x, y, z, w] = R;
  return [
    (1 - 2 * (y * y + z * z)) * S[0], (2 * (x * y + z * w)) * S[0], (2 * (x * z - y * w)) * S[0], 0,
    (2 * (x * y - z * w)) * S[1], (1 - 2 * (x * x + z * z)) * S[1], (2 * (y * z + x * w)) * S[1], 0,
    (2 * (x * z + y * w)) * S[2], (2 * (y * z - x * w)) * S[2], (1 - 2 * (x * x + y * y)) * S[2], 0,
    T[0], T[1], T[2], 1];
}
function mmul(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }

async function walkThighSwing(file) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  const root = doc.getRoot();
  const walk = root.listAnimations().find((a) => a.getName() === 'Walk');
  const nodes = root.listNodes();
  const parent = new Map();
  nodes.forEach((n) => n.listChildren().forEach((c) => parent.set(c, n)));
  const tracks = new Map();
  let dur = 0;
  for (const ch of walk.listChannels()) {
    const s = ch.getSampler();
    const input = Array.from(s.getInput().getArray());
    dur = Math.max(dur, input[input.length - 1]);
    tracks.set(ch.getTargetNode().getName() + '|' + ch.getTargetPath(), { t: input, out: s.getOutput(), interp: s.getInterpolation() });
  }
  const sample = (tr, t, def) => {
    if (!tr) return def;
    const ts = tr.t; let k = 0;
    while (k < ts.length - 2 && ts[k + 1] <= t) k++;
    const n = tr.out.getElementSize();
    const a = tr.out.getElement(k, []), b = tr.out.getElement(Math.min(k + 1, ts.length - 1), []);
    let u = ts[k + 1] > ts[k] ? (t - ts[k]) / (ts[k + 1] - ts[k]) : 0;
    u = Math.max(0, Math.min(1, u));
    if (tr.interp === 'STEP') u = 0;
    let o = a.map((v, i) => v + (b[i] - v) * u);
    if (n === 4) { const L = Math.hypot(...o) || 1; o = o.map((v) => v / L); }
    return o;
  };
  const byShort = {};
  nodes.forEach((n) => { byShort[n.getName().replace(/^mixamorig\d*:/, '')] = n; });
  const NS = 48;
  const frames = [];
  for (let i = 0; i < NS; i++) {
    const t = dur * i / NS;
    const W = new Map();
    const visit = (n, pm) => {
      const nm = n.getName();
      const T = sample(tracks.get(nm + '|translation'), t, n.getTranslation());
      const R = sample(tracks.get(nm + '|rotation'), t, n.getRotation());
      const S = sample(tracks.get(nm + '|scale'), t, n.getScale());
      const local = mat(T, R, S);
      const w = pm ? mmul(pm, local) : local;
      W.set(n, w);
      n.listChildren().forEach((c) => visit(c, w));
    };
    root.listScenes()[0].listChildren().forEach((n) => visit(n, null));
    frames.push(W);
  }
  const pos = (w) => [w[12], w[13], w[14]];
  const hips = pos(frames[0].get(byShort.Hips)), head = pos(frames[0].get(byShort.Head));
  let up = head.map((v, i) => v - hips[i]); const ul = Math.hypot(...up); up = up.map((v) => v / ul);
  const lh = pos(frames[0].get(byShort.LeftUpLeg)), rh = pos(frames[0].get(byShort.RightUpLeg));
  let lat = lh.map((v, i) => v - rh[i]); const d = lat[0] * up[0] + lat[1] * up[1] + lat[2] * up[2];
  lat = lat.map((v, i) => v - up[i] * d); const ll = Math.hypot(...lat) || 1; lat = lat.map((v) => v / ll);
  const fwd = [lat[1] * up[2] - lat[2] * up[1], lat[2] * up[0] - lat[0] * up[2], lat[0] * up[1] - lat[1] * up[0]];
  const out = {};
  for (const side of ['Left', 'Right']) {
    const angs = frames.map((W) => {
      const hip = pos(W.get(byShort[side + 'UpLeg'])), knee = pos(W.get(byShort[side + 'Leg']));
      const th = knee.map((v, i) => v - hip[i]); const L = Math.hypot(...th) || 1;
      const n = th.map((v) => v / L);
      const f = n[0] * fwd[0] + n[1] * fwd[1] + n[2] * fwd[2];
      const dn = -(n[0] * up[0] + n[1] * up[1] + n[2] * up[2]);
      return Math.atan2(f, dn) * 180 / Math.PI;
    });
    out[side] = +(Math.max(...angs) - Math.min(...angs)).toFixed(1);
  }
  return out;
}

test('v654 GLB Walk: 정적 걷기 3종의 허벅지 스윙이 25~45도로 살아났다', async () => {
  for (const name of ['gate_wraith_midboss', 'oblivion_oar_midboss', 'bone_ferryman_midboss']) {
    const s = await walkThighSwing(path.join(ROOT, 'v2/assets/models/monsters', name + '.glb'));
    for (const side of ['Left', 'Right']) {
      assert.ok(s[side] >= 25 && s[side] <= 45, `${name} ${side} swing ${s[side]}`);
    }
  }
});

test('v654 이동 중 일반 피격은 Walk 를 끊지 않고, 경직·그로기만 끊는다', () => {
  const src = read('v2/js/glbboss.js');
  assert.match(src, /H\.base === 'walk' && H\.burst !== 'kneel' && H\.st !== 'boss:stun' && H\.st !== 'boss:groggy'/);
});

test('v654 시그니처 dash_combo 는 실제 이동 중에만 달리기 모션을 낸다', () => {
  const still = resolveBossAnim({ state: 'dungeonGimmick', stateT: 0.4, dg: { isSig: true, id: 'bamboo_cross_reap', dur: 2.7 } }, false);
  assert.notEqual(still.state, 'charge');
  assert.notEqual(still.clip, 'walk');
  const moving = resolveBossAnim({ state: 'dungeonGimmick', stateT: 0.8, dg: { isSig: true, id: 'ash_cinder_dash', dur: 2.6 } }, true);
  assert.equal(moving.state, 'charge');
  const thrust = resolveBossAnim({ state: 'dungeonGimmick', stateT: 0.5, dg: { isSig: true, id: 'blood_impaler', dur: 2.9 } }, false);
  assert.notEqual(thrust.clip, 'walk');
});

test('v654 돌진 중 멈춘 프레임은 달리기 모션을 내지 않는다', () => {
  const stopped = resolveBossAnim({ state: 'charge', stateT: 0.3 }, false);
  assert.notEqual(stopped.state, 'charge');
  assert.notEqual(stopped.clip, 'walk');
  assert.notEqual(stopped.state, 'idle');
  const run = resolveBossAnim({ state: 'charge', stateT: 0.3 }, true);
  assert.equal(run.state, 'charge');
  const mimic = resolveBossAnim({ state: 'mimicCharge', stateT: 0.2 }, false);
  assert.notEqual(mimic.clip, 'walk');
});

test('v654 평시 일섬 강인도는 절반, recover 반격은 HP 폭딜 창', () => {
  const ce = read('v2/js/modules/combatEngine.js');
  assert.ok(ce.includes("z.state === 'walk' ? 0.09 : 0.18"));
  assert.ok(ce.includes("z.state === 'walk' ? 0.16 : 0.30"));
  assert.ok(ce.includes("z.state === 'walk' ? 0.48 : 0.95"));
  assert.ok(ce.includes("z.state === 'recover' ? 2.2 : baseMul"));
  assert.match(read('v2/js/modules/combatParryCleave.js'), /isJust \? 2\.5 : 1\.5/);
});

test('v654 시전 중 정면 맞일섬은 튕겨내고 배후·경로 기믹은 예외', () => {
  const ce = read('v2/js/modules/combatEngine.js');
  assert.ok(ce.includes('if (deflect) applyCastDeflect(rt, z);'));
  assert.ok(ce.includes('!(z.pathG && !z.pathG.done)'));
  assert.ok(ce.includes('.backstab'));
  assert.match(read('v2/js/modules/bossSoulslikeA.js'), /export function applyCastDeflect/);
});

test('v654 경로 기믹 미파훼 종료 시 강인도 회복과 다음 공격 강화', () => {
  const rt = {
    S: { playing: true, paused: false, hero: { x: 0, z: 6 }, zombies: [], boss: null },
    now: () => 1000, showJudge: () => {}, spawnFloater: () => {}
  };
  const b = { alive: true, state: 'walk', poise: 2, poiseMax: 8, pathG: { kind: 'flank_bend_pierce', id: 'gate_parry_arch', done: false } };
  rt.S.boss = b;
  tickChainedSlash(rt);
  assert.equal(b.pathG, null);
  assert.ok(Math.abs(b.poise - (2 + 8 * 0.28)) < 1e-6, 'poise ' + b.poise);
  assert.equal(b._pathEnrageHits, 1);
  assert.match(read('v2/js/modules/bossPhaseRites.js'), /_pathEnrageHits/);
  assert.match(read('v2/js/modules/stageFlow.js'), /seenSoulGuide/);
});

test('v654 cache version is pinned', () => {
  assert.match(read('v2/sw.js'), /siman-v702/);
});
