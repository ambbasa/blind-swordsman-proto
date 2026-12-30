import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DROP_MODEL_BY_KIND, CRYSTAL_TINT } from '../../v2/js/modules/dropModels3d.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('3D drop GLBs map all 12 loot kinds and ship embedded PBR maps', () => {
  assert.deepEqual(DROP_MODEL_BY_KIND, {
    coin: 'drop_coin',
    xp: 'drop_xp_orb', dashplus: 'drop_xp_orb',
    heal: 'drop_heal_gourd', herb: 'drop_heal_gourd',
    charm: 'drop_charm_scroll', bell: 'drop_charm_scroll',
    ice: 'drop_elem_crystal', fire: 'drop_elem_crystal', poison: 'drop_elem_crystal',
    magnet: 'drop_relic_orb', bang: 'drop_relic_orb'
  });
  for (const id of new Set(Object.values(DROP_MODEL_BY_KIND))) {
    const buf = fs.readFileSync(path.join(ROOT, 'v2/assets/models/drops/' + id + '.glb'));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, id);
    const g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
    for (const m of g.materials) {
      assert.ok(m.pbrMetallicRoughness.baseColorTexture && m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture, id + ':' + m.name);
    }
  }
  const crystal = JSON.parse((() => { const b = fs.readFileSync(path.join(ROOT, 'v2/assets/models/drops/drop_elem_crystal.glb')); return b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'); })());
  assert.deepEqual(crystal.materials.map(m => m.name).sort(), ['Mat_Crystal', 'Mat_Pedestal']);
});

test('element crystal tints are cached per kind on cloned Mat_Crystal only, with 2D fallback', () => {
  assert.deepEqual(CRYSTAL_TINT, {
    ice: { color: 0x3d6e82, emissive: 0x234b5c, intensity: 0.65 },
    fire: { color: 0x8c3b20, emissive: 0x6e2712, intensity: 0.72 },
    poison: { color: 0x346b4c, emissive: 0x1e4d33, intensity: 0.65 }
  });
  const scale = Number(read('v2/js/modules/dropModels3d.js').match(/DROP_SCALE = ([\d.]+)/)[1]);
  assert.ok(scale >= 0.92 && scale <= 1.0, 'drop scale ' + scale);
  const src = read('v2/js/modules/dropModels3d.js');
  assert.match(src, /tintCache\.get\(key\)/);
  assert.match(src, /m = base\.clone\(\)/);
  assert.match(src, /o\.material\.name === 'Mat_Crystal'/);
  assert.match(src, /\.glb\?v=v701/);
  assert.match(src, /if \(spr\) spr\.visible = false/);
  assert.match(read('v2/js/modules/stageFlow.js'), /attachDropModel\(e\.obj, type/);
});

test('siman ink fog follows the live sight ring with an FBM smoke boundary from 0.85R to 1.38R', () => {
  const card = read('v2/js/cardstock.js');
  assert.match(card, /range\.x = R \* 0\.88/);
  assert.match(card, /range\.y = R \* 1\.32;/);
  assert.match(card, /WF\.uWfAmt\.value\.x = 0\.46;/);
  assert.match(card, /WF\.uWfAmt\.value\.y = 0\.52;/);
  const fog = read('v2/js/modules/simanFog3d.js');
  assert.match(fog, /inner: 0\.85, outer: 1\.38, amount: 0\.9/);
  assert.match(fog, /float fbm\(/);
  assert.match(fog, /warp/);
  assert.match(fog, /smoothstep\(0\.85, 1\.38, warped\)/);
  assert.match(fog, /uTime \* uWobble/);
  assert.match(fog, /rt\.ringR \? rt\.ringR\(\) : WF\.uWfRange\.value\.x \/ 0\.88/);
  assert.doesNotMatch(read('v2/js/modules/mainLoop.js'), /arenaActive\(\)\?rt\.S\.arena/);
  assert.match(fog, /S\.playing && S\.hero/);
  assert.match(fog, /uWobble/);
  const m = fog.match(/color: \[([\d.]+), ([\d.]+), ([\d.]+)\]/);
  assert.ok(m && m.slice(1).every(v => Number(v) <= 0.02), 'deep ink color');
  const loop = read('v2/js/modules/mainLoop.js');
  assert.match(loop, /fogRgb\(\), !!\(rt\.S && rt\.S\.playing\)/);
  assert.match(loop, /rt\.syncSimanFog\(\)/);
});

test('loot glow: common drops keep only a soft ground glow, rare drops add one thin soul wisp, no toothed rune or orb', () => {
  const src = read('v2/js/modules/lootPillar3d.js');
  assert.doesNotMatch(src, /rune|orbGeo|RingGeometry|spokes/);
  assert.match(src, /COMMON_KINDS = \{ coin: true, xp: true, dashplus: true \}/);
  assert.match(src, /s\.wisp\.visible = !common/);
  for (const k of ['heal', 'herb', 'charm', 'bell', 'ice', 'fire', 'poison', 'magnet', 'bang']) {
    assert.match(src, new RegExp('\\b' + k + ': 0x'), k);
  }
});
