import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GLBBOSS_PATH = path.join(ROOT, 'v2', 'js', 'glbboss.js');
const MONSTERS_DIR = path.join(ROOT, 'v2', 'assets', 'models', 'monsters');

const REQUIRED_CLIPS = ['Idle', 'Walk', 'Attack', 'Slam', 'Cast', 'Stagger', 'Hit', 'Die'];
const OPTIONAL_CINE_CLIPS = ['PhaseRoar', 'ExecCollapse', 'AttackBackhand', 'AttackUppercut', 'AttackThrust', 'AttackCombo2', 'AttackLeapSlam', 'AttackWhirlwind', 'AttackRampage3', 'AttackAntlerRush', 'AttackOverheadSlam'];
const REQUIRED_BONE_GROUPS = [['pelvis', 'mixamorig:Hips'], ['hand_r'], ['hand_l']];
const MIN_ACTIVE_ROT_CHANNELS = 6;
const MIN_CLIP_DURATION_SEC = 0.15;

export function parseGlbJson(buf, label) {
  assert.ok(buf.length >= 20, `${label}: GLB truncated (${buf.length} bytes)`);
  const magic = buf.readUInt32LE(0);
  assert.equal(magic, 0x46546c67, `${label}: invalid GLB magic`);
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  assert.equal(chunkType, 0x4e4f534a, `${label}: first chunk is not JSON`);
  return JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8'));
}

export function auditBossGlbBuffer(bossKey, buf) {
  const relPath = `v2/assets/models/monsters/${bossKey}.glb`;
  const gltf = parseGlbJson(buf, relPath);
  const errors = [];

  // Verify BIN chunk bounds for every bufferView and EXT_meshopt_compression offset
  const jsonChunkLen = buf.readUInt32LE(12);
  const binOff = 20 + jsonChunkLen;
  if (binOff + 8 <= buf.length && buf.readUInt32LE(binOff + 4) === 0x004e4942) {
    const binLen = buf.readUInt32LE(binOff);
    for (let i = 0; i < (gltf.bufferViews || []).length; i++) {
      const bv = gltf.bufferViews[i];
      const ext = bv.extensions?.EXT_meshopt_compression;
      if (ext) {
        const eOff = ext.byteOffset || 0;
        const eLen = ext.byteLength || 0;
        if (eOff + eLen > binLen) {
          errors.push(
            `${relPath}: bufferView[${i}] EXT_meshopt_compression out of bounds (${eOff}+${eLen} > ${binLen}) — run WebP conversion BEFORE gltf-transform meshopt`
          );
        }
      } else if ((bv.buffer || 0) === 0) {
        const bOff = bv.byteOffset || 0;
        const bLen = bv.byteLength || 0;
        if (bOff + bLen > binLen) {
          errors.push(`${relPath}: bufferView[${i}] out of bounds (${bOff}+${bLen} > ${binLen})`);
        }
      }
    }
  }

  const nodeNames = new Set((gltf.nodes || []).map((n) => n.name).filter(Boolean));
  for (const group of REQUIRED_BONE_GROUPS) {
    if (!group.some((bone) => nodeNames.has(bone))) {
      errors.push(`${relPath}: missing required rig bone "${group.join('" or "')}" (needed by glbboss.js / weapons3d.js)`);
    }
  }

  const anims = gltf.animations || [];
  const byName = new Map();
  for (const anim of anims) {
    const name = anim.name || '(unnamed)';
    if (!REQUIRED_CLIPS.includes(name) && !OPTIONAL_CINE_CLIPS.includes(name)) {
      errors.push(
        `${relPath}: unexpected clip "${name}" — normalize action names before export (strip _Armature/.001 suffix)`
      );
      continue;
    }
    if (byName.has(name)) {
      errors.push(`${relPath}: duplicate clip "${name}"`);
      continue;
    }
    byName.set(name, anim);
  }

  for (const req of REQUIRED_CLIPS) {
    const anim = byName.get(req);
    if (!anim) {
      errors.push(`${relPath}: missing required clip "${req}"`);
      continue;
    }
    let activeRotChannels = 0;
    let maxDur = 0;
    for (const ch of anim.channels || []) {
      const samp = anim.samplers?.[ch.sampler];
      if (!samp) continue;
      const inAcc = gltf.accessors?.[samp.input];
      const outAcc = gltf.accessors?.[samp.output];
      if (inAcc?.max?.[0] > maxDur) maxDur = inAcc.max[0];
      if (ch.target?.path === 'rotation' && (outAcc?.count || 0) > 2) {
        activeRotChannels++;
      }
    }
    if (activeRotChannels < MIN_ACTIVE_ROT_CHANNELS) {
      errors.push(
        `${relPath}: clip "${req}" has only ${activeRotChannels} active rotation channels (< ${MIN_ACTIVE_ROT_CHANNELS}) — ensure pose bones use rotation_mode='QUATERNION' before Blender glTF export`
      );
    }
    if (maxDur < MIN_CLIP_DURATION_SEC) {
      errors.push(
        `${relPath}: clip "${req}" duration ${maxDur.toFixed(3)}s < ${MIN_CLIP_DURATION_SEC}s`
      );
    }
  }

  return errors;
}

function readBossKeysFromGlbboss() {
  const src = fs.readFileSync(GLBBOSS_PATH, 'utf8');
  const m = src.match(/const\s+EASTERN_KEYS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(m, 'v2/js/glbboss.js: could not locate EASTERN_KEYS array');
  const keys = [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
  return keys.filter((k) => k.endsWith('_boss') || k.endsWith('_midboss') || k.startsWith('dungeon_'));
}

// Optional single-file mode for historical reproduction checks: node bossGlbContract.test.mjs --file <path> <bossKey>
const fileFlagIdx = process.argv.indexOf('--file');
if (fileFlagIdx !== -1) {
  const targetPath = process.argv[fileFlagIdx + 1];
  const bossKey = process.argv[fileFlagIdx + 2] || path.basename(targetPath, '.glb');
  const errs = auditBossGlbBuffer(bossKey, fs.readFileSync(targetPath));
  if (errs.length > 0) {
    console.error(`BOSS GLB CONTRACT FAILED (${errs.length} violation(s)):\n  - ${errs.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`BOSS GLB CONTRACT PASSED (${bossKey})`);
  process.exit(0);
}

const bossKeys = readBossKeysFromGlbboss();
assert.ok(bossKeys.length >= 24, `expected >= 24 boss keys in glbboss.js, found ${bossKeys.length}`);

const allErrors = [];
for (const key of bossKeys) {
  const glbPath = path.join(MONSTERS_DIR, `${key}.glb`);
  if (!fs.existsSync(glbPath)) {
    allErrors.push(`v2/assets/models/monsters/${key}.glb: file missing`);
    continue;
  }
  allErrors.push(...auditBossGlbBuffer(key, fs.readFileSync(glbPath)));
}

if (allErrors.length > 0) {
  console.error(`BOSS GLB CONTRACT FAILED (${allErrors.length} violation(s)):\n  - ${allErrors.join('\n  - ')}`);
  process.exit(1);
}

console.log(`BOSS GLB CONTRACT PASSED (${bossKeys.length} bosses, ${bossKeys.length * REQUIRED_CLIPS.length} clips verified)`);
