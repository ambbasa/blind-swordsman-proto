import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const VALIDATOR = path.join(ROOT, 'scripts', 'validate_hero_glb.py');
const HERO_GLB = path.join(ROOT, 'v2', 'assets', 'models', 'hero.glb');
const GLBHERO_JS = path.join(ROOT, 'v2', 'js', 'glbhero.js');

function runValidatorJson(glbPath, extraArgs = []) {
  try {
    const out = execFileSync('python', [VALIDATOR, glbPath, '--json', ...extraArgs], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    return { code: 0, report: JSON.parse(out) };
  } catch (err) {
    const out = err.stdout ? String(err.stdout) : '';
    return { code: err.status ?? 1, report: out ? JSON.parse(out) : null };
  }
}

/** Build a minimal synthetic GLB 2.0 binary buffer for negative-gate testing. */
function buildSyntheticGlb({
  invertNormals = false,
  extraMicroShards = 0,
  collapseUvs = false,
  pngHeight = 1024,
} = {}) {
  // Base cube (8 verts, 12 tris, outward winding, height 1.7m, width 1.4m)
  const positions = [
    -0.7, 0.0, -0.2,
     0.7, 0.0, -0.2,
     0.7, 1.7, -0.2,
    -0.7, 1.7, -0.2,
    -0.7, 0.0,  0.2,
     0.7, 0.0,  0.2,
     0.7, 1.7,  0.2,
    -0.7, 1.7,  0.2,
  ];
  const normals = [
    -0.577, -0.577, -0.577,
     0.577, -0.577, -0.577,
     0.577,  0.577, -0.577,
    -0.577,  0.577, -0.577,
    -0.577, -0.577,  0.577,
     0.577, -0.577,  0.577,
     0.577,  0.577,  0.577,
    -0.577,  0.577,  0.577,
  ].map((n) => (invertNormals ? -n : n));
  const uvs = collapseUvs
    ? new Array(16).fill(0.0)
    : [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  const indices = [
    0, 2, 1, 0, 3, 2, // -Z
    4, 5, 6, 4, 6, 7, // +Z
    0, 1, 5, 0, 5, 4, // -Y
    3, 7, 6, 3, 6, 2, // +Y
    0, 4, 7, 0, 7, 3, // -X
    1, 2, 6, 1, 6, 5, // +X
  ];

  // Add disconnected micro-shards (each 1 tri, offset well away so not welded)
  for (let s = 0; s < extraMicroShards; s++) {
    const baseV = positions.length / 3;
    const ox = 0.05 * (s + 1);
    positions.push(ox, 0.5, 0.4, ox + 0.01, 0.5, 0.4, ox, 0.51, 0.4);
    normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
    uvs.push(0, 0, 0.1, 0, 0, 0.1);
    indices.push(baseV, baseV + 1, baseV + 2);
  }

  // Minimal 1-chunk VP8L WebP header with configurable dimensions (no Pillow needed)
  const webp = Buffer.alloc(25);
  webp.write('RIFF', 0);
  webp.writeUInt32LE(17, 4);
  webp.write('WEBP', 8);
  webp.write('VP8L', 12);
  webp.writeUInt32LE(5, 16);
  webp[20] = 0x2f;
  const packed = ((pngHeight - 1) << 14) | (pngHeight - 1);
  webp.writeUInt32LE(packed >>> 0, 21);

  const posBuf = Buffer.from(new Float32Array(positions).buffer);
  const nrmBuf = Buffer.from(new Float32Array(normals).buffer);
  const uvBuf = Buffer.from(new Float32Array(uvs).buffer);
  const idxBuf = Buffer.from(new Uint16Array(indices).buffer);

  const pad4 = (b) => {
    const rem = b.length % 4;
    return rem ? Buffer.concat([b, Buffer.alloc(4 - rem)]) : b;
  };
  const parts = [posBuf, nrmBuf, uvBuf, idxBuf, webp];
  const offsets = [];
  let cursor = 0;
  const paddedParts = parts.map((p) => {
    offsets.push({ offset: cursor, length: p.length });
    const pp = pad4(p);
    cursor += pp.length;
    return pp;
  });
  const binChunk = Buffer.concat(paddedParts);

  const xs = positions.filter((_, i) => i % 3 === 0);
  const ys = positions.filter((_, i) => i % 3 === 1);
  const zs = positions.filter((_, i) => i % 3 === 2);

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Hero_Body', mesh: 0 }],
    meshes: [
      {
        name: 'Hero_Body',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'HeroMat',
        pbrMetallicRoughness: { baseColorTexture: { index: 0 } },
      },
    ],
    textures: [{ source: 0 }],
    images: [{ mimeType: 'image/webp', bufferView: 4 }],
    bufferViews: offsets.map((o, i) => ({
      buffer: 0,
      byteOffset: o.offset,
      byteLength: o.length,
      ...(i < 3 ? { target: 34962 } : i === 3 ? { target: 34963 } : {}),
    })),
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)],
        max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)],
      },
      { bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: uvs.length / 2, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: binChunk.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  while (jsonBuf.length % 4 !== 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' ')]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.write('JSON', 4);

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binChunk.length, 0);
  binHdr.write('BIN\0', 4);

  return Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binChunk]);
}

/* 1. Shipped hero.glb passes all v3.0 gates cleanly */
const shipped = runValidatorJson(HERO_GLB);
assert.equal(shipped.code, 0, 'shipped hero.glb must exit 0');
assert.equal(shipped.report.version, '3.0');
assert.equal(shipped.report.summary.fail, 0);
assert.equal(typeof shipped.report.summary.skip, 'number');
assert.equal(shipped.report.summary.tris, 17489);
assert.equal(shipped.report.summary.bones, 66);
assert.equal(shipped.report.summary.anims, 8);
assert.equal(shipped.report.summary.islands, 1);
assert.equal(shipped.report.summary.micro_shards, 0);
assert.deepEqual(shipped.report.summary.basecolor_res, [2048, 2048]);
assert.ok(shipped.report.gates.length >= 18);

const shippedSkinGate = shipped.report.gates.find((g) => g.name === 'uCloakTint Skin-Tone Protection');
if (shippedSkinGate.status === 'SKIP') {
  assert.equal(shipped.report.summary.skip, 1);
  assert.equal(shipped.report.summary.skin_audit_measured, false);
  const strictShipped = runValidatorJson(HERO_GLB, ['--strict']);
  assert.equal(strictShipped.code, 0, '--strict must NOT fail on SKIP');
} else {
  assert.equal(shippedSkinGate.status, 'WARN');
  assert.match(shippedSkinGate.detail, /emissiveIntensity 0\.14/);
}

/* 2. Synthetic regression tests for new Tripo quality gates + runtime-lum skin model + SKIP */
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'siman-hero-qa-'));
try {
  const invPath = path.join(tmpDir, 'inverted.glb');
  fs.writeFileSync(invPath, buildSyntheticGlb({ invertNormals: true }));
  const invRes = runValidatorJson(invPath);
  const invGate = invRes.report.gates.find((g) => g.name === 'Face Winding & Normal Consistency');
  assert.equal(invGate.status, 'FAIL', 'inverted normals must FAIL winding gate');

  const shardPath = path.join(tmpDir, 'shards.glb');
  fs.writeFileSync(shardPath, buildSyntheticGlb({ extraMicroShards: 5 }));
  const shardRes = runValidatorJson(shardPath);
  const shardGate = shardRes.report.gates.find((g) => g.name === 'Floating Island / Micro-Shard Guard');
  assert.equal(shardGate.status, 'FAIL', '5 disconnected micro-shards must FAIL shard gate');

  const uvPath = path.join(tmpDir, 'collapsed_uv.glb');
  fs.writeFileSync(uvPath, buildSyntheticGlb({ collapseUvs: true }));
  const uvRes = runValidatorJson(uvPath);
  const uvGate = uvRes.report.gates.find((g) => g.name === 'UV Integrity & Coverage');
  assert.equal(uvGate.status, 'FAIL', 'collapsed UVs must FAIL UV integrity gate');

  const warnStrictPath = path.join(tmpDir, 'low_res_warn.glb');
  fs.writeFileSync(warnStrictPath, buildSyntheticGlb({ pngHeight: 512 }));
  const warnRes = runValidatorJson(warnStrictPath);
  const resWarnGate = warnRes.report.gates.find((g) => g.name === 'BaseColor Resolution & WebP Efficiency');
  assert.equal(resWarnGate.status, 'WARN', '512x512 BaseColor must WARN by default');

  const strictRes = runValidatorJson(warnStrictPath, ['--strict']);
  const resStrictGate = strictRes.report.gates.find((g) => g.name === 'BaseColor Resolution & WebP Efficiency');
  assert.equal(resStrictGate.status, 'FAIL', '512x512 BaseColor must FAIL under --strict');

  // Verify SKIP when PIL import fails & runtime 0.14*linear cLum model when PIL returns bright warm skin
  const skinProbePy = [
    'import json, sys, types',
    `sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts'))})`,
    'import validate_hero_glb as v',
    'sys.modules["PIL"] = None',
    'r_skip = v.inspect_skin_tone_safety({"materials":[],"textures":[]}, [{"raw":b"x"}], [(0.5,0.5)], False)',
    'class _FakeImg:',
    '    size = (4, 4)',
    '    def convert(self, _): return self',
    '    def load(self): return {(x, y): (255, 190, 140) for x in range(4) for y in range(4)}',
    'pil_mod = types.ModuleType("PIL")',
    'pil_img_mod = types.ModuleType("PIL.Image")',
    'pil_img_mod.open = lambda _bio: _FakeImg()',
    'pil_mod.Image = pil_img_mod',
    'sys.modules["PIL"] = pil_mod',
    'sys.modules["PIL.Image"] = pil_img_mod',
    'r_warn = v.inspect_skin_tone_safety({"materials":[],"textures":[]}, [{"raw":b"x"}], [(0.5,0.5)], False)',
    'print(json.dumps({"skip": r_skip, "warn": r_warn}))',
  ].join('\n');
  const probeOut = JSON.parse(execFileSync('python', ['-c', skinProbePy], { cwd: ROOT, encoding: 'utf8' }));
  assert.equal(probeOut.skip[0], 'SKIP');
  assert.equal(probeOut.skip[2], false);
  assert.equal(probeOut.warn[0], 'WARN', 'even bright warm skin (255,190,140) must WARN at emissiveIntensity 0.14');
  assert.match(probeOut.warn[1], /emissiveIntensity 0\.14/);
  assert.equal(probeOut.warn[2], true);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

/* 3. Runtime glbhero.js contract invariants */
const glbheroSrc = fs.readFileSync(GLBHERO_JS, 'utf8');
assert.match(glbheroSrc, /normalMap:\s*null/);
assert.match(glbheroSrc, /uCloakTint/);
assert.match(glbheroSrc, /bodyMeshes\[0\]/);
assert.match(glbheroSrc, /o\.name === 'hand_r'/);

/* 4. Shipped 15 monster/boss GLBs non-static animation & WebP structural guard (Blender 5.3 action_slot guard) */
const MONSTERS_DIR = path.join(ROOT, 'v2', 'assets', 'models', 'monsters');
const monsterFiles = fs.readdirSync(MONSTERS_DIR).filter((f) => f.endsWith('.glb')).sort();
assert.equal(monsterFiles.length, 15, `expected 15 monster GLBs, got ${monsterFiles.length}`);
for (const fname of monsterFiles) {
  const buf = fs.readFileSync(path.join(MONSTERS_DIR, fname));
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${fname} invalid GLB magic`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const anims = gltf.animations || [];
  const accessors = gltf.accessors || [];
  assert.ok(anims.length >= 1, `${fname} must contain animations`);
  for (const anim of anims) {
    const maxCount = Math.max(
      0,
      ...(anim.channels || []).map((ch) => {
        const smp = (anim.samplers || [])[ch.sampler];
        return smp ? (accessors[smp.input]?.count || 0) : 0;
      })
    );
    assert.ok(maxCount >= 4, `${fname} clip "${anim.name}" appears frozen (max keyframes=${maxCount})`);
  }
  const imgs = gltf.images || [];
  if (imgs.length > 0) {
    assert.ok(imgs.every((im) => im.mimeType === 'image/webp'), `${fname} must use WebP embedded textures`);
  }
}

console.log('HERO PIPELINE QUALITY GATE TESTS PASSED (shipped hero.glb + 15 monsters + 7 synthetic/runtime checks)');
