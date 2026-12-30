import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent(
  'const THREE_URL = ' + JSON.stringify(THREE_URL) + ';' +
  'export async function resolve(spec, ctx, next) {' +
  '  if (spec === "three") return { url: THREE_URL, shortCircuit: true };' +
  '  try { return await next(spec, ctx); } catch (e) {' +
  '    if (spec.startsWith(".") && spec.includes("?")) return next(spec.split("?")[0], ctx);' +
  '    throw e;' +
  '  }' +
  '}'
));

const THREE = await import(THREE_URL);
const { applyHeroGlbCloak, getHeroSocket } = await import(pathToFileURL(path.join(ROOT, 'v2/js/glbhero.js')).href);
const { PBR_MAP_TABLE } = await import(pathToFileURL(path.join(ROOT, 'v2/js/pbrMaps.js')).href);

function parseGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('utf8', 0, 4), 'glTF', 'valid GLB magic');
  const jsonLen = buf.readUInt32LE(12);
  return { bytes: buf.length, gltf: JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8')) };
}

test('hero.glb meets Phase 1 polygon budget (<= 11,000 tris), 5 PBR material slots, 42 joints, 12 animations', () => {
  const heroPath = path.join(ROOT, 'v2/assets/models/hero.glb');
  const { bytes, gltf } = parseGlbJson(heroPath);
  assert.ok(bytes > 100_000 && bytes < 1_050_000, `hero.glb size out of range: ${bytes}`);

  let totalTris = 0;
  for (const m of gltf.meshes || []) {
    for (const p of m.primitives || []) {
      const idxAcc = p.indices != null ? gltf.accessors[p.indices] : gltf.accessors[p.attributes.POSITION];
      totalTris += idxAcc.count / 3;
    }
  }
  assert.ok(totalTris > 5000 && totalTris <= 11000, `hero.glb tris must be <= 11000, got ${totalTris}`);

  const matNames = (gltf.materials || []).map((m) => m.name);
  assert.ok(matNames.length >= 4 && matNames.length <= 5, `expected 4..5 materials, got ${matNames.length}`);
  for (const req of ['M_Skin', 'M_Hair_Blindfold', 'M_Cloth', 'M_Leather', 'M_Metal']) {
    assert.ok(matNames.includes(req), `missing material slot ${req}`);
  }

  assert.equal(gltf.skins.length, 1, 'single shared skeleton');
  assert.equal(gltf.skins[0].joints.length, 42, 'preserve exact 42 bones');

  const animNames = (gltf.animations || []).map((a) => a.name).sort();
  assert.deepEqual(animNames, ['block', 'dodge', 'drawCharge', 'execDraw', 'execThrust', 'hit', 'hitFront', 'hitLeft', 'hitRight', 'idle', 'slash', 'slash2', 'slash3', 'staminaExhaust', 'walk']);
});

test('hero.glb contains hand_r plus all 5 Phase 2 cosmetic socket nodes parented under bones', () => {
  const { gltf } = parseGlbJson(path.join(ROOT, 'v2/assets/models/hero.glb'));
  const nodes = gltf.nodes || [];
  const expectedSockets = {
    hand_r: 'mixamorig:RightHand',
    shoulder_l: 'mixamorig:LeftShoulder',
    shoulder_r: 'mixamorig:RightShoulder',
    back_cloak: 'mixamorig:Spine2',
    waist_center: 'mixamorig:Hips',
    chest_emblem: 'mixamorig:Spine2'
  };
  for (const [sockName, parentBone] of Object.entries(expectedSockets)) {
    const idx = nodes.findIndex((n) => n.name === sockName);
    assert.ok(idx >= 0, `missing socket node ${sockName}`);
    const parent = nodes.find((n) => Array.isArray(n.children) && n.children.includes(idx));
    assert.ok(parent, `socket ${sockName} must be parented`);
    assert.equal(parent.name, parentBone, `socket ${sockName} parent mismatch`);
  }
});

test('optimized hero PBR maps exist within budget and PBR_MAP_TABLE.heroSlots defines all 5 slots', () => {
  const nrmSize = fs.statSync(path.join(ROOT, 'v2/assets/pbr/hero_normal.webp')).size;
  const mrSize = fs.statSync(path.join(ROOT, 'v2/assets/pbr/hero_mr.webp')).size;
  assert.ok(nrmSize > 10_000 && nrmSize < 1_200_000, `hero_normal.webp size budget exceeded: ${nrmSize}`);
  assert.ok(mrSize > 10_000 && mrSize < 500_000, `hero_mr.webp size budget exceeded: ${mrSize}`);
  for (const slot of ['M_Skin', 'M_Hair_Blindfold', 'M_Cloth', 'M_Leather', 'M_Metal']) {
    assert.ok(PBR_MAP_TABLE.heroSlots && PBR_MAP_TABLE.heroSlots[slot], `missing PBR_MAP_TABLE.heroSlots.${slot}`);
  }
});

test('v638: cloak profiles never swap M_Cloth away from the base hero.glb map and never touch M_Skin/M_Metal', () => {
  const origLoad = THREE.TextureLoader.prototype.load;
  const pending = [];
  THREE.TextureLoader.prototype.load = function (url, onLoad) {
    const tex = new THREE.Texture();
    tex.name = url;
    pending.push(() => onLoad && onLoad(tex));
    return tex;
  };
  try {
    const baseSkinMap = new THREE.Texture();
    const baseClothMap = new THREE.Texture();
    const baseMetalMap = new THREE.Texture();

    const skinMat = new THREE.MeshStandardMaterial({ name: 'M_Skin', map: baseSkinMap });
    skinMat.userData = { baseColor: new THREE.Color(0xffffff), baseMap: baseSkinMap, isCloakBody: false, heroSlot: 'M_Skin' };

    const clothMat = new THREE.MeshPhysicalMaterial({ name: 'M_Cloth', map: baseClothMap });
    clothMat.userData = { baseColor: new THREE.Color(0xffffff), baseMap: baseClothMap, isCloakBody: true, heroSlot: 'M_Cloth', uCloakTint: { value: new THREE.Color(0xffffff) }, uCloakMix: { value: 0 } };

    const metalMat = new THREE.MeshStandardMaterial({ name: 'M_Metal', map: baseMetalMap });
    metalMat.userData = { baseColor: new THREE.Color(0xffffff), baseMap: baseMetalMap, isCloakBody: false, heroSlot: 'M_Metal' };

    const sockNode = new THREE.Object3D();
    sockNode.name = 'shoulder_l';

    const G = {
      bodyMeshes: [
        { name: 'Hero_Body_Skin', material: skinMat },
        { name: 'Hero_Body_Cloth', material: clothMat },
        { name: 'Hero_Body_Metal', material: metalMat }
      ],
      swordMeshes: [],
      sockets: { shoulder_l: sockNode },
      cloakTint: new THREE.Color(0xffffff),
      cloakEmissive: new THREE.Color(0x000000),
      cloakMix: 0,
      cloakId: 'ink'
    };

    applyHeroGlbCloak(G, { id: 'gilded_eclipse', tint: 0xd4a44a, mix: 0.8 }, 2);
    pending.forEach((fn) => fn());

    assert.equal(clothMat.map, baseClothMap, 'v638: M_Cloth keeps base hero.glb map (cosmetic cloak textures removed)');
    assert.equal(pending.length, 0, 'v638: no cosmetic cloak texture loads');
    assert.equal(skinMat.map, baseSkinMap, 'M_Skin must remain untouched on cloak swap');
    assert.equal(metalMat.map, baseMetalMap, 'M_Metal must remain untouched on cloak swap');
    assert.equal(getHeroSocket(G, 'shoulder_l'), sockNode, 'getHeroSocket returns exposed socket');
  } finally {
    THREE.TextureLoader.prototype.load = origLoad;
  }
});
