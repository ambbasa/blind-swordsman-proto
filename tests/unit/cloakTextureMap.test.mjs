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

const pendingLoads = [];
THREE.TextureLoader.prototype.load = function (url, onLoad) {
  const tex = new THREE.Texture();
  tex.name = url;
  pendingLoads.push({ url, tex, resolve: () => onLoad && onLoad(tex) });
  return tex;
};

const { applyHeroGlbCloak } = await import(pathToFileURL(path.join(ROOT, 'v2/js/glbhero.js')).href);

const CLOAK_IDS = [
  'snow_sage',
  'crimson_guard',
  'gilded_eclipse',
  'celadon_sovereign',
  'obsidian_dragon',
  'astral_ink_emperor'
];

function makeHeroFixture() {
  const baseMap = new THREE.Texture();
  baseMap.name = 'hero_base_map';
  baseMap.wrapS = THREE.ClampToEdgeWrapping;
  baseMap.wrapT = THREE.RepeatWrapping;
  baseMap.minFilter = THREE.LinearMipmapLinearFilter;
  baseMap.magFilter = THREE.LinearFilter;
  baseMap.anisotropy = 4;

  const bodyMat = new THREE.MeshPhysicalMaterial({ map: baseMap });
  bodyMat.userData.baseColor = new THREE.Color(0xffffff);
  bodyMat.userData.uCloakTint = { value: new THREE.Color(0xffffff) };
  bodyMat.userData.uCloakMix = { value: 0.75 };
  bodyMat.userData.baseMap = baseMap;
  bodyMat.userData.isCloakBody = true;

  const swordMap = new THREE.Texture();
  swordMap.name = 'sword_map';
  const swordMat = new THREE.MeshStandardMaterial({ map: swordMap });
  swordMat.userData.baseEmissive = new THREE.Color(0x000000);

  return {
    baseMap,
    bodyMat,
    swordMap,
    swordMat,
    G: {
      bodyMeshes: [{ name: 'Hero_Body', material: bodyMat }],
      swordMeshes: [{ name: 'Hero_Sword', material: swordMat }],
      cloakTint: new THREE.Color(0xffffff),
      cloakEmissive: new THREE.Color(0x000000),
      cloakMix: 0,
      cloakId: 'ink'
    }
  };
}

test('all 6 cloak UV albedo webp assets exist and are non-empty', () => {
  for (const id of CLOAK_IDS) {
    const filePath = path.join(ROOT, 'v2/assets/cloaks', `hero_cloak_${id}.webp`);
    assert.ok(fs.existsSync(filePath), `missing ${filePath}`);
    assert.ok(fs.statSync(filePath).size > 1024, `empty ${filePath}`);
  }
});

test('applying each UV cloak binds SRGB flipY=false texture, sets uCloakMix=0, preserves baseMap, and restores on ink/null', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'v2/sw.js'), 'utf8');
  const expectedVer = swSrc.match(/siman-(v\d+)/)[1];
  const { G, bodyMat, baseMap, swordMat, swordMap } = makeHeroFixture();

  for (const id of CLOAK_IDS) {
    applyHeroGlbCloak(G, { id, tint: 0xff2244, mix: 0.85 }, 1);
    assert.equal(G.cloakMix, 0, `${id} must keep G.cloakMix at 0`);
    assert.equal(bodyMat.userData.uCloakMix.value, 0, `${id} must set uCloakMix uniform to 0`);
    assert.equal(bodyMat.userData.baseMap, baseMap, 'baseMap must remain preserved');

    const req = pendingLoads.find((p) => p.url.includes(`hero_cloak_${id}.webp`));
    assert.ok(req, `expected TextureLoader request for ${id}`);
    assert.ok(req.url.includes(`?v=${expectedVer}`), `${id} URL must include ?v=${expectedVer}`);
    req.resolve();

    assert.equal(bodyMat.map, req.tex, `${id} texture must bind to Hero_Body`);
    assert.equal(bodyMat.map.flipY, false, `${id} texture must keep flipY=false`);
    assert.equal(bodyMat.map.colorSpace, THREE.SRGBColorSpace, `${id} texture must use SRGBColorSpace`);
    assert.equal(bodyMat.map.wrapS, baseMap.wrapS);
    assert.equal(bodyMat.map.wrapT, baseMap.wrapT);
    assert.equal(bodyMat.map.anisotropy, baseMap.anisotropy);
    assert.equal(swordMat.map, swordMap, 'sword texture must never be overwritten');
  }

  applyHeroGlbCloak(G, { id: 'ink', tint: 0xffffff, mix: 0 }, 0);
  assert.equal(bodyMat.map, baseMap, 'ink must restore baseMap');
  assert.equal(bodyMat.userData.uCloakMix.value, 0);

  applyHeroGlbCloak(G, { id: 'gilded_eclipse', tint: 0xd4a44a, mix: 0.8 }, 0);
  assert.notEqual(bodyMat.map, baseMap, 'cached gilded_eclipse must apply synchronously');
  applyHeroGlbCloak(G, null, 0);
  assert.equal(bodyMat.map, baseMap, 'null cloak must restore baseMap');
  assert.equal(bodyMat.userData.uCloakMix.value, 0);
});

test('switching cloaks before async load resolves does not let stale texture overwrite active cloak', async () => {
  const freshModUrl = pathToFileURL(path.join(ROOT, 'v2/js/glbhero.js')).href + '?race=' + Date.now();
  const { applyHeroGlbCloak: applyFresh } = await import(freshModUrl);
  const startIdx = pendingLoads.length;
  const { G, bodyMat, baseMap } = makeHeroFixture();

  applyFresh(G, { id: 'snow_sage', tint: 0xffffff, mix: 0.8 }, 0);
  applyFresh(G, { id: 'obsidian_dragon', tint: 0x222222, mix: 0.8 }, 0);

  const snowReq = pendingLoads.slice(startIdx).find((p) => p.url.includes('hero_cloak_snow_sage.webp'));
  const dragonReq = pendingLoads.slice(startIdx).find((p) => p.url.includes('hero_cloak_obsidian_dragon.webp'));
  assert.ok(snowReq && dragonReq);

  dragonReq.resolve();
  assert.equal(bodyMat.map, dragonReq.tex);

  snowReq.resolve();
  assert.equal(bodyMat.map, dragonReq.tex, 'stale snow_sage load must not overwrite obsidian_dragon');

  applyFresh(G, { id: 'ink' }, 0);
  assert.equal(bodyMat.map, baseMap);
});
