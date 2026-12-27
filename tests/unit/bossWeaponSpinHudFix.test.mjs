import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { sanitizeBossWristTracks } from '../../v2/js/modules/bossAnimQuat.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const MONSTERS_DIR = path.join(ROOT, 'v2/assets/models/monsters');
const MESHOPT_URL = pathToFileURL(path.join(ROOT, 'v2/vendor/addons/libs/meshopt_decoder.module.js')).href;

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

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('utf8', 0, 4), 'glTF', filePath + ': invalid GLB magic');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  let bin = null;
  if (binOff + 8 <= buf.length && buf.readUInt32LE(binOff + 4) === 0x004e4942) {
    const binLen = buf.readUInt32LE(binOff);
    bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
  }
  return { gltf, bin };
}

function decodeBufferView(gltf, bin, bvIndex, MeshoptDecoder, cache) {
  if (cache.has(bvIndex)) return cache.get(bvIndex);
  const bv = gltf.bufferViews[bvIndex];
  const ext = bv.extensions && bv.extensions.EXT_meshopt_compression;
  let out;
  if (ext) {
    const src = new Uint8Array(bin.buffer, bin.byteOffset + (ext.byteOffset || 0), ext.byteLength);
    out = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, src, ext.mode, ext.filter);
  } else {
    const off = bv.byteOffset || 0;
    out = new Uint8Array(bin.buffer, bin.byteOffset + off, bv.byteLength);
  }
  cache.set(bvIndex, out);
  return out;
}

function readVec4Accessor(gltf, bin, accIndex, MeshoptDecoder, bvCache) {
  const acc = gltf.accessors[accIndex];
  const raw = decodeBufferView(gltf, bin, acc.bufferView, MeshoptDecoder, bvCache);
  const dv = new DataView(raw.buffer, raw.byteOffset + (acc.byteOffset || 0), raw.byteLength - (acc.byteOffset || 0));
  const stride = (gltf.bufferViews[acc.bufferView].byteStride) || (acc.componentType === 5126 ? 16 : acc.componentType === 5122 ? 8 : 4);
  const res = new Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    const o = i * stride;
    if (acc.componentType === 5126) {
      res[i] = [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true)];
    } else if (acc.componentType === 5122) {
      const s = acc.normalized ? 1 / 32767 : 1;
      res[i] = [
        Math.max(-1, dv.getInt16(o, true) * s),
        Math.max(-1, dv.getInt16(o + 2, true) * s),
        Math.max(-1, dv.getInt16(o + 4, true) * s),
        Math.max(-1, dv.getInt16(o + 6, true) * s),
      ];
    } else {
      throw new Error('Unsupported rotation componentType: ' + acc.componentType);
    }
  }
  return res;
}

test('24 boss GLBs have non-crossed hand sockets and zero wrist/forearm helicopter spin', async () => {
  const { MeshoptDecoder } = await import(MESHOPT_URL);
  await MeshoptDecoder.ready;

  const bossFiles = fs.readdirSync(MONSTERS_DIR)
    .filter((f) => f.endsWith('.glb') && (f.includes('boss') || f.startsWith('dungeon_')))
    .sort();
  assert.equal(bossFiles.length, 24, 'Expected exactly 24 boss/midboss/dungeon GLB files');

  for (const f of bossFiles) {
    const { gltf, bin } = parseGlb(path.join(MONSTERS_DIR, f));
    const nodes = gltf.nodes || [];
    const pMap = new Map();
    for (let i = 0; i < nodes.length; i++) {
      for (const c of nodes[i].children || []) pMap.set(c, i);
    }
    const handLIdx = nodes.findIndex((n) => n.name === 'hand_l');
    const handRIdx = nodes.findIndex((n) => n.name === 'hand_r');
    assert.ok(handLIdx >= 0 && handRIdx >= 0, `${f}: missing hand_l/hand_r sockets`);
    assert.equal(nodes[pMap.get(handLIdx)]?.name, 'mixamorig:LeftHand', `${f}: hand_l must attach to LeftHand`);
    assert.equal(nodes[pMap.get(handRIdx)]?.name, 'mixamorig:RightHand', `${f}: hand_r must attach to RightHand`);

    const bvCache = new Map();
    for (const anim of gltf.animations || []) {
      for (const ch of anim.channels || []) {
        if (!ch.target || ch.target.path !== 'rotation') continue;
        const node = nodes[ch.target.node];
        const bName = node ? (node.name || '') : '';
        const isHand = /(Left|Right)Hand$/i.test(bName);
        const isFore = /(Left|Right)ForeArm$/i.test(bName);
        if (!isHand && !isFore) continue;
        const samp = anim.samplers[ch.sampler];
        if (!samp || samp.output == null || samp.input == null) continue;
        const quats = readVec4Accessor(gltf, bin, samp.output, MeshoptDecoder, bvCache);
        const rest = normQ(node.rotation || [0, 0, 0, 1]);
        let prev = null, cum = 0, maxStep = 0, maxTwist = 0;
        for (let i = 0; i < quats.length; i++) {
          const qN = normQ(quats[i]);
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
          assert.ok(cum <= 360, `${f} ${anim.name}:${bName} Hand cum=${cum.toFixed(1)}° > 360°`);
          assert.ok(maxTwist <= 12, `${f} ${anim.name}:${bName} Hand twist=${maxTwist.toFixed(1)}° > 12°`);
          assert.ok(maxStep <= 16, `${f} ${anim.name}:${bName} Hand maxStep=${maxStep.toFixed(1)}° > 16°`);
        } else {
          assert.ok(maxTwist <= 24, `${f} ${anim.name}:${bName} ForeArm twist=${maxTwist.toFixed(1)}° > 24°`);
          assert.ok(maxStep <= 18, `${f} ${anim.name}:${bName} ForeArm maxStep=${maxStep.toFixed(1)}° > 18°`);
        }
      }
    }
  }
});

test('sanitizeBossWristTracks runtime guard clamps synthetic helicopter wrist spin', () => {
  const vals = new Float32Array(25 * 4);
  for (let i = 0; i < 25; i++) {
    const ang = (i * 30) * Math.PI / 180;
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
