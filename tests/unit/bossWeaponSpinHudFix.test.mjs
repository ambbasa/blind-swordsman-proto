import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeBossWristTracks } from '../../v2/js/modules/bossAnimQuat.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const MONSTERS_DIR = path.join(ROOT, 'v2/assets/models/monsters');
const CLI_NM = '/home/box/.local/lib/node_modules/@gltf-transform/cli/node_modules';

function normQ(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function qDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; }
function qAngleDeg(a, b) {
  const d = Math.min(1, Math.max(-1, Math.abs(qDot(normQ(a), normQ(b)))));
  return 2 * Math.acos(d) * 180 / Math.PI;
}

test('24 boss GLBs have non-crossed hand sockets and zero wrist/forearm helicopter spin', async () => {
  const { NodeIO } = await import(path.join(CLI_NM, '@gltf-transform/core/dist/index.js'));
  const { ALL_EXTENSIONS } = await import(path.join(CLI_NM, '@gltf-transform/extensions/dist/index.js'));
  const { MeshoptDecoder } = await import(path.join(CLI_NM, 'meshoptimizer/meshopt_decoder.mjs'));
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const bossFiles = fs.readdirSync(MONSTERS_DIR)
    .filter((f) => f.endsWith('.glb') && (f.includes('boss') || f.startsWith('dungeon_')))
    .sort();
  assert.equal(bossFiles.length, 24, 'Expected exactly 24 boss/midboss/dungeon GLB files');

  for (const f of bossFiles) {
    const doc = await io.read(path.join(MONSTERS_DIR, f));
    const nodes = doc.getRoot().listNodes();
    const pMap = new Map();
    for (const n of nodes) for (const c of n.listChildren()) pMap.set(c, n);
    const handL = nodes.find((n) => n.getName() === 'hand_l');
    const handR = nodes.find((n) => n.getName() === 'hand_r');
    assert.ok(handL && handR, `${f}: missing hand_l/hand_r sockets`);
    assert.equal(pMap.get(handL)?.getName(), 'mixamorig:LeftHand', `${f}: hand_l must attach to LeftHand`);
    assert.equal(pMap.get(handR)?.getName(), 'mixamorig:RightHand', `${f}: hand_r must attach to RightHand`);

    for (const anim of doc.getRoot().listAnimations()) {
      for (const ch of anim.listChannels()) {
        if (ch.getTargetPath() !== 'rotation') continue;
        const node = ch.getTargetNode();
        const bName = node ? node.getName() : '';
        const isHand = /(Left|Right)Hand$/i.test(bName);
        const isFore = /(Left|Right)ForeArm$/i.test(bName);
        if (!isHand && !isFore) continue;
        const samp = ch.getSampler();
        const out = samp.getOutput(), inp = samp.getInput();
        if (!out || !inp) continue;
        const n = inp.getCount();
        const rest = normQ(node.getRotation());
        let prev = null, cum = 0, maxStep = 0, maxTwist = 0;
        for (let i = 0; i < n; i++) {
          const q = [0, 0, 0, 1];
          out.getElement(i, q);
          const qN = normQ(q);
          const rel = qMul(qConj(rest), qN);
          const tLen = Math.hypot(rel[1], rel[3]);
          const tw = tLen < 1e-7 ? 0 : 2 * Math.acos(Math.min(1, Math.abs(rel[3] / tLen))) * 180 / Math.PI;
          if (tw > maxTwist) maxTwist = tw;
          if (prev) {
            const d = qAngleDeg(prev, qN);
            cum += d;
            if (d > maxStep) maxStep = d;
          }
          prev = qN;
        }
        if (isHand) {
          assert.ok(cum <= 360, `${f} ${anim.getName()}:${bName} Hand cum=${cum.toFixed(1)}° > 360°`);
          assert.ok(maxTwist <= 12, `${f} ${anim.getName()}:${bName} Hand twist=${maxTwist.toFixed(1)}° > 12°`);
          assert.ok(maxStep <= 16, `${f} ${anim.getName()}:${bName} Hand maxStep=${maxStep.toFixed(1)}° > 16°`);
        } else {
          assert.ok(maxTwist <= 24, `${f} ${anim.getName()}:${bName} ForeArm twist=${maxTwist.toFixed(1)}° > 24°`);
          assert.ok(maxStep <= 18, `${f} ${anim.getName()}:${bName} ForeArm maxStep=${maxStep.toFixed(1)}° > 18°`);
        }
      }
    }
  }
});

test('sanitizeBossWristTracks runtime guard clamps synthetic helicopter wrist spin', () => {
  // Build a synthetic 2-revolution Y-axis wrist spin track
  const vals = new Float32Array(25 * 4);
  for (let i = 0; i < 25; i++) {
    const ang = (i * 30) * Math.PI / 180; // 720 deg spin, 30 deg/frame
    vals[i * 4 + 0] = 0;
    vals[i * 4 + 1] = Math.sin(ang / 2);
    vals[i * 4 + 2] = 0;
    vals[i * 4 + 3] = Math.cos(ang / 2);
  }
  const clips = [{ tracks: [{ name: 'mixamorig:RightHand.quaternion', values: vals }] }];
  const fakeScene = { traverse(fn) { fn({ name: 'mixamorig:RightHand', quaternion: { x: 0, y: 0, z: 0, w: 1 } }); } };
  const stats = sanitizeBossWristTracks(clips, fakeScene);
  assert.equal(stats.checked, 1);
  assert.ok(stats.clamped > 0, 'Expected runtime guard to clamp helicopter wrist spin');
  for (let i = 0; i < 25; i++) {
    const y = vals[i * 4 + 1], w = vals[i * 4 + 3];
    const twistDeg = 2 * Math.acos(Math.min(1, Math.abs(w / (Math.hypot(y, w) || 1)))) * 180 / Math.PI;
    assert.ok(twistDeg <= 10.5, `Runtime guard left twist=${twistDeg.toFixed(1)}° > 10°`);
  }
});

test('weapons3d.js binds right-handed boss weapons to hand_r and archer bow to hand_l', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/weapons3d.js'), 'utf8');
  assert.match(src, /dokkaebi_boss:\s*\[\s*\{\s*weaponId:\s*'dokkaebi_kanabo',\s*hand:\s*'hand_r'/);
  assert.match(src, /obsidian_general_midboss:\s*\[\s*\{\s*weaponId:\s*'midboss_wep_obsidian_glaive',\s*hand:\s*'hand_r'/);
  assert.match(src, /bloodmoon_archer_midboss:\s*\[\s*\{\s*weaponId:\s*'midboss_wep_bloodmoon_bow',\s*hand:\s*'hand_l'/);
  assert.match(src, /jeoseung_boss:\s*\[\s*\{\s*weaponId:\s*'jeoseung_scythe',\s*hand:\s*'hand_r'/);
});

test('boss HUD top bar clears #btnPause touch target without vertical overlap', () => {
  const css = fs.readFileSync(path.join(ROOT, 'v2/css/ui-v3.css'), 'utf8');
  const pauseH = Number((css.match(/#btnPause\s*\{[^}]*height:\s*(\d+)px/) || [])[1]);
  const pauseW = Number((css.match(/#btnPause\s*\{[^}]*width:\s*(\d+)px/) || [])[1]);
  const barTopOffset = Number((css.match(/\.v3-boss-bar\s*\{[^}]*top:\s*calc\(var\(--v3-safe-top\)\s*\+\s*(\d+)px\)/) || [])[1]);
  assert.ok(pauseW >= 44 && pauseH >= 44, '#btnPause must remain >= 44x44px (got ' + pauseW + 'x' + pauseH + ')');
  assert.ok(barTopOffset >= pauseH + 4, '.v3-boss-bar top offset (' + barTopOffset + 'px) must clear #btnPause height (' + pauseH + 'px) with >= 4px gap');
});
