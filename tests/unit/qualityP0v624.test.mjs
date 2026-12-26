import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
const { createBossTelegraph3D, encodeGoldBits, SLAM_TELE_FRAG, SWEEP_TELE_FRAG, VOLLEY_TELE_FRAG, KIAI_TELE_FRAG } = await import('../../v2/js/modules/bossTelegraph3d.js');
const { buildHeroSlashPlan } = await import('../../v2/js/modules/freeSlash.js');
const { styleWeaponMaterial } = await import('../../v2/js/weapons3d.js');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v624 P0-1 & P0-2: cursedWard hides legacy crystalGrp on GLB load and sealNode removes torus halo', () => {
  const bossFx = read('v2/js/bossFx.js');
  assert.match(bossFx, /slot\.hasGlb = true;\s*slot\.glbModel = m;\s*if \(slot\.crystalGrp\) slot\.crystalGrp\.visible = false;/);
  assert.match(bossFx, /slot\.crystalGrp\.visible = !slot\.hasGlb;/);
  assert.doesNotMatch(bossFx, /slot\.crystalGrp\.visible = true;/);
  assert.doesNotMatch(bossFx, /new THREE\.Mesh\(soulOrbRingGeo, sealHaloMat\)/);
  assert.match(bossFx, /sealGlowTex = createSoftGlowTex\(THREE\)/);
  assert.match(bossFx, /slot\.glowMesh\.visible = isCur;/);
});

test('v624 P0-3: strokeInput removes neon mint and neon red in favor of ink-gold and muted cinnabar', () => {
  const src = read('v2/js/modules/strokeInput.js');
  assert.doesNotMatch(src, /#7ef5d4|#4eead0|#ff443a/i);
  assert.match(src, /#c8a662/i);
  assert.match(src, /#a8382c/i);
});

test('v624 P0-4: 4 boss telegraphs moved to 3D ink-cinnabar-gold shaders and 2D neon colors removed', () => {
  const overlay = read('v2/js/modules/bossOverlay.js');
  assert.doesNotMatch(overlay, /drawSlamTele|drawSweepTele|drawKiaiVortex|drawVolleyTele/);
  const fx2d = read('v2/js/modules/bossFx2d.js');
  assert.doesNotMatch(fx2d, /#3cf2aa|#ff3b2f|#ff4838/i);
  assert.doesNotMatch(fx2d, /drawDonutTele\(/);

  const scene = new THREE.Scene();
  const tele = createBossTelegraph3D(THREE, scene);

  assert.equal(encodeGoldBits({ 0: true, 2: true, 4: true }, 5), 21);
  for (const frag of [SLAM_TELE_FRAG, SWEEP_TELE_FRAG, VOLLEY_TELE_FRAG, KIAI_TELE_FRAG]) {
    assert.match(frag, /#include <tonemapping_fragment>/);
    assert.match(frag, /#include <colorspace_fragment>/);
  }

  tele.update({ alive: true, state: 'slamTele', stateT: 0.5, slam: { x: 2, z: -3, tele: 1.0 } }, 1.5, 3.4, { reducedMotion: false });
  assert.equal(tele.slam.mesh.visible, true);
  assert.equal(tele.sweep.mesh.visible, false);
  assert.equal(tele.slam.mat.uniforms.uTime.value, 1.5);

  tele.update({ alive: true, state: 'slamTele', stateT: 0.5, slam: { x: 2, z: -3, tele: 1.0 } }, 9.5, 3.4, { reducedMotion: true });
  assert.equal(tele.slam.mat.uniforms.uTime.value, 0);

  tele.update({ alive: true, x: 1, z: 2, state: 'sweepTele', stateT: 0.85, sweep: { aimA: 0.5, arc: 2.0, range: 6.0, tele: 1.0 } }, 2.0, 3.2, {});
  assert.equal(tele.sweep.mesh.visible, true);
  assert.equal(tele.sweep.mat.uniforms.uUrgent.value, 1.0);
  assert.equal(tele.sweep.mat.uniforms.uIsMelee.value, 0.0);

  tele.update({ alive: true, x: 1, z: 2, state: 'melee', stateT: 0.2, melee: { aimA: 0.2, halfArc: 1.45, range: 5.8, tell: 0.42, hit: false } }, 2.0, 3.2, {});
  assert.equal(tele.sweep.mesh.visible, true);
  assert.equal(tele.sweep.mat.uniforms.uIsMelee.value, 1.0);

  tele.update({ alive: true, x: 0, z: 0, aimA: 0.3, state: 'volleyTele', stateT: 0.4, volleyTele: 0.8, volleyGold: { 1: true, 3: true } }, 2.0, 3.2, { bossPat: { volley: { n: 5, spread: 1.2, tele: 0.8 } } });
  assert.equal(tele.volley.mesh.visible, true);
  assert.equal(tele.volley.mat.uniforms.uGoldBits.value, 10);

  tele.update({ alive: true, x: 0, z: 0, state: 'kiai', stateT: 1.2, kiai: { t: 1.5, lock: false } }, 2.0, 3.2, { bossPat: { kiai: { win: 0.45 } } });
  assert.equal(tele.kiai.mesh.visible, true);
  assert.equal(tele.kiai.mat.uniforms.uOpen.value, 1.0);
});

test('v624 P1-5: styleWeaponMaterial preserves embedded normalMap, roughnessMap, metalnessMap, and emissiveMap', () => {
  const dummyMap = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const dummyNormal = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  const dummyRough = new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1);
  const dummyMetal = new THREE.DataTexture(new Uint8Array([220, 220, 220, 255]), 1, 1);
  const dummyEmissive = new THREE.DataTexture(new Uint8Array([255, 140, 40, 255]), 1, 1);

  const srcMat = new THREE.MeshStandardMaterial({
    map: dummyMap,
    normalMap: dummyNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: dummyRough,
    metalnessMap: dummyMetal,
    emissiveMap: dummyEmissive,
    emissive: new THREE.Color(0xff9944),
    emissiveIntensity: 1.1,
    roughness: 1.0,
    metalness: 1.0
  });

  const bellMat = styleWeaponMaterial(srcMat, 'mudang_bell');
  assert.equal(bellMat.map, dummyMap);
  assert.equal(bellMat.normalMap, dummyNormal);
  assert.equal(bellMat.roughnessMap, dummyRough);
  assert.equal(bellMat.metalnessMap, dummyMetal);
  assert.equal(bellMat.emissiveMap, dummyEmissive);
  assert.equal(bellMat.roughness, 1.0);
  assert.equal(bellMat.metalness, 1.0);

  const flameMat = styleWeaponMaterial(srcMat, 'cheonyeo_flame');
  assert.equal(flameMat.normalMap, dummyNormal);
  assert.equal(flameMat.roughnessMap, dummyRough);
  assert.equal(flameMat.metalnessMap, dummyMetal);
  assert.equal(flameMat.emissiveMap, dummyEmissive);
  assert.equal(flameMat.emissive.getHex(), 0xffffff);
  assert.equal(flameMat.emissiveIntensity, 0.85);

  for (const id of ['cheonyeo_flame', 'mudang_bell']) {
    const buf = fs.readFileSync(path.join(ROOT, 'v2/assets/models/weapons/' + id + '.glb'));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, id);
    const g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
    const mat = g.materials[0];
    assert.ok(mat.pbrMetallicRoughness.baseColorTexture && mat.normalTexture && mat.pbrMetallicRoughness.metallicRoughnessTexture && mat.emissiveTexture, id + ' PBR maps');
  }
});

test('v624 Item 6: camera zoomed out ~24% with matched VIEW_REF.span, fog radius, bossCinematic _zoomK parity, and freeSlash range', () => {
  const gc = read('v2/js/modules/gameConfig.js');
  const mCam = gc.match(/camOff:\s*\{\s*x:\s*([\d.]+),\s*y:\s*([\d.]+),\s*z:\s*([\d.]+)\s*\}/);
  assert.ok(mCam, 'camOff present');
  const cx = Number(mCam[1]), cy = Number(mCam[2]), cz = Number(mCam[3]);
  const dist = Math.hypot(cx, cy, cz);
  const oldDist = Math.hypot(18, 36, 18);
  const ratio = dist / oldDist;
  assert.ok(ratio >= 1.22 && ratio <= 1.26, 'camera zoom-out ratio 22-26%: ' + ratio.toFixed(3));
  assert.ok(Math.abs(cx - cz) < 0.01 && Math.abs(cy / cx - 2.0) < 0.01, '1:2:1 isometric angle preserved for freeSlash');

  const ml = read('v2/js/modules/mainLoop.js');
  const mSpan = ml.match(/VIEW_REF\s*=\s*\{\s*shortPx:\s*390,\s*span:\s*([\d.]+)/);
  assert.ok(mSpan, 'VIEW_REF present');
  const spanRatio = Number(mSpan[1]) / 11.2;
  assert.ok(spanRatio >= 1.22 && spanRatio <= 1.26, 'VIEW_REF.span matches zoom-out ratio: ' + spanRatio.toFixed(3));

  const rl = read('v2/js/modules/runLoop.js');
  const bc = read('v2/js/modules/bossCinematic.js');
  assert.match(rl, /_asp < 0\.95 \? Math\.min\(1\.22, 1\.0 \+ \(0\.95 - _asp\) \* 0\.42\) : 1\.0/);
  assert.match(bc, /_asp < 0\.95 \? Math\.min\(1\.22, 1\.0 \+ \(0\.95 - _asp\) \* 0\.42\) : 1\.0/);

  const fog = read('v2/js/modules/simanFog3d.js');
  assert.match(fog, /uniforms\.uRadius\.value = rt\.ringR \? rt\.ringR\(\)/);

  const plan = buildHeroSlashPlan([{ x: 100, y: 400 }, { x: 350, y: 400 }], 1, { x: 0, z: 0 }, { ringR: 7.7 });
  assert.equal(plan.valid, true);
  assert.ok(Math.abs(plan.segments[0].len - 7.7) < 0.05, 'freeSlash max segment matches widened ringR');
});

test('v624 Phase4 Item 1: 7 forma_*.glb PBR assets exist with 4-map PBR and bossPhaseRites loads forma_shrink_pillar with fallback', () => {
  const propsDir = path.join(ROOT, 'v2/assets/models/props');
  const expectedGlbs = [
    'forma_bloodstone.glb',
    'forma_los_stele.glb',
    'forma_seal_crystal.glb',
    'forma_shrink_pillar.glb',
    'forma_soak_altar.glb',
    'forma_soul_orb.glb',
    'forma_thunder_stake.glb'
  ];
  for (const name of expectedGlbs) {
    const p = path.join(propsDir, name);
    assert.ok(fs.existsSync(p), name + ' exists');
    const buf = fs.readFileSync(p);
    assert.equal(buf.readUInt32LE(0), 0x46546c67, name + ' magic');
    assert.ok(buf.length > 100000, name + ' is upgraded PBR GLB (>100KB)');
    const g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
    const mat = g.materials[0];
    assert.ok(
      mat.pbrMetallicRoughness.baseColorTexture &&
      mat.normalTexture &&
      mat.pbrMetallicRoughness.metallicRoughnessTexture &&
      mat.emissiveTexture,
      name + ' has 4 PBR maps'
    );
  }
  const rites = read('v2/js/modules/bossPhaseRites.js');
  assert.match(rites, /loadPropModel\('forma_shrink_pillar\.glb'\)/);
  assert.match(rites, /g\.userData\.fallback\s*=\s*\[body,\s*band\]/);
  assert.match(rites, /fb\.visible\s*=\s*false/);

  const glbprops = read('v2/js/glbprops.js');
  assert.match(glbprops, /matOpts\.roughnessMap\s*=\s*source\.roughnessMap/);
  assert.match(glbprops, /matOpts\.metalnessMap\s*=\s*source\.metalnessMap/);
});

test('v624 Phase4 Item 2: 11 normal mob portraits exist as 512x512 WebP in v2/assets/portraits', () => {
  const portraitsDir = path.join(ROOT, 'v2/assets/portraits');
  const expected = [
    'portrait_baekgol_skeleton.webp',
    'portrait_bulgasari_charger.webp',
    'portrait_changgui_zombie.webp',
    'portrait_cheonyeo_ghost.webp',
    'portrait_dalgyalgwishin.webp',
    'portrait_gwibul_bomber.webp',
    'portrait_jangsanbeom.webp',
    'portrait_jangseung_stone.webp',
    'portrait_mudang_wraith.webp',
    'portrait_samjoko.webp',
    'portrait_susal_ghost.webp'
  ];
  for (const name of expected) {
    const p = path.join(portraitsDir, name);
    assert.ok(fs.existsSync(p), name + ' exists');
    const buf = fs.readFileSync(p);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', name + ' RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', name + ' WEBP');
    const chunk = buf.subarray(12, 16).toString('ascii');
    let w = 0, h = 0;
    if (chunk === 'VP8 ') {
      w = buf.readUInt16LE(26) & 0x3fff;
      h = buf.readUInt16LE(28) & 0x3fff;
    } else if (chunk === 'VP8X') {
      w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    } else if (chunk === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      w = 1 + (bits & 0x3fff);
      h = 1 + ((bits >> 14) & 0x3fff);
    }
    assert.equal(w, 512, name + ' width 512');
    assert.equal(h, 512, name + ' height 512');
  }
});

test('v624 Phase4 Item 3: tutorial dashed guide arrow uses dark-ink + aged-gold (#c8a662) + ivory core, zero mint', () => {
  const tut = read('v2/js/modules/tutorialSys.js');
  assert.doesNotMatch(tut, /rgba\(120,\s*240,\s*208/);
  assert.doesNotMatch(tut, /rgba\(91,\s*232,\s*210/);
  assert.doesNotMatch(tut, /rgba\(78,\s*234,\s*208/);
  assert.doesNotMatch(tut, /#5be8d2/i);
  assert.match(tut, /drawGhostPath\(ctx,\s*\[hs,\s*p,\s*endP\],\s*'#c8a662'/);
  assert.match(tut, /drawGhostPath\(ctx,\s*sPts,\s*'#c8a662'/);
  assert.match(tut, /rgba\(14,10,12,0\.58\)/);
  assert.match(tut, /rgba\(244,232,204,0\.82\)/);
});

test('v624 Phase4 Item 4: status VFX (fire/poison/ice) uses multi-layer dark-fantasy FBM shaders without legacy primitives', () => {
  const ink = read('v2/js/inkmonsters3d.js');
  assert.match(ink, /from '\.\/modules\/statusVfx3d\.js\?v=v630'/);
  assert.doesNotMatch(ink, /new THREE\.ConeGeometry\(0\.24,\s*0\.92,\s*5/);
  assert.doesNotMatch(ink, /new THREE\.RingGeometry\(0\.46,\s*0\.76/);

  const sv = read('v2/js/modules/statusVfx3d.js');
  assert.match(sv, /STATUS_FIRE_BASE_FRAG/);
  assert.match(sv, /STATUS_FIRE_SHELL_FRAG/);
  assert.match(sv, /STATUS_POISON_BASE_FRAG/);
  assert.match(sv, /STATUS_POISON_MIST_FRAG/);
  assert.match(sv, /STATUS_FROST_BASE_FRAG/);
  assert.match(sv, /STATUS_FROST_FRAG/);
  assert.match(sv, /sharedMat:\s*true/);
  assert.match(sv, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(sv, /RingGeometry/);
});

test('v624 Phase4 Item 5: audio.js charge and paperFold use real samples with zero oscillator/noise synth', () => {
  const a = read('v2/js/audio.js');
  const chargeFn = a.slice(a.indexOf('function charge(dur)'), a.indexOf('function kkwaeng('));
  assert.match(chargeFn, /sample\('sfx_tele_warn'/);
  assert.match(chargeFn, /sample\('sfx_boss_roar'/);
  assert.doesNotMatch(chargeFn, /\btone\s*\(/);
  assert.doesNotMatch(chargeFn, /\bnoise\s*\(/);

  const foldFn = a.slice(a.indexOf('function paperFold(strength)'), a.indexOf('function paperTear('));
  assert.match(foldFn, /sample\('silk'/);
  assert.match(foldFn, /sample\('sfx_reward_open'/);
  assert.doesNotMatch(foldFn, /\btone\s*\(/);
  assert.doesNotMatch(foldFn, /\bnoise\s*\(/);
  assert.doesNotMatch(foldFn, /\bcrackle\s*\(/);
});

test('v624 Phase4 Item 6: Siman ring formula adjusted to ringScreenFrac=0.56, ringBoost=0.202, ringLvMax=3, ringMaxFrac=0.90', () => {
  const gc = read('v2/js/modules/gameConfig.js');
  assert.match(gc, /ringScreenFrac:\s*0\.56/);
  assert.match(gc, /ringBoost:\s*0\.202/);
  assert.match(gc, /ringMaxFrac:\s*0\.90/);
  assert.match(gc, /ringLvMax:\s*3/);
  const lv0 = 0.56 * (1 + 0.202 * 0);
  const lv1 = 0.56 * (1 + 0.202 * 1);
  const lv2 = 0.56 * (1 + 0.202 * 2);
  const lv3 = Math.min(0.90, 0.56 * (1 + 0.202 * 3));
  assert.ok(Math.abs(lv0 - 0.56) < 0.001);
  assert.ok(Math.abs(lv1 - 0.67312) < 0.002);
  assert.ok(Math.abs(lv2 - 0.78624) < 0.002);
  assert.ok(lv3 >= 0.899 && lv3 <= 0.90);
});

test('v624 Phase4 Item 7: 30 Batch-D props + 32 weapons PBR maps registered and embedded 4-map weapons preserved', async () => {
  const { PBR_MAP_TABLE } = await import('../../v2/js/pbrMaps.js');
  assert.equal(Object.keys(PBR_MAP_TABLE.props).length, 40, '10 existing + 30 Batch-D props = 40');
  assert.equal(Object.keys(PBR_MAP_TABLE.weapons).length, 32, '32 external-PBR weapons');
  assert.equal(PBR_MAP_TABLE.weapons.cheonyeo_flame, undefined, 'embedded 4-map cheonyeo_flame stays native');
  assert.equal(PBR_MAP_TABLE.weapons.mudang_bell, undefined, 'embedded 4-map mudang_bell stays native');
  for (const id of ['baekgol_glaive', 'gwibul_talisman', 'mudang_fan', 'susal_spear']) {
    assert.equal(PBR_MAP_TABLE.weapons[id].albedo, 'weapons/' + id + '_albedo.webp', id + ' 1024 albedo registered');
    assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/pbr/weapons/' + id + '_albedo.webp')), id + ' albedo exists');
  }
  const w3d = read('v2/js/weapons3d.js');
  assert.match(w3d, /hasEmbeddedPbr = hasNormal && hasRough && hasMetal && hasEmissiveMap/);
  assert.match(w3d, /bindPbrMapsToMaterial\(mat,\s*PBR_MAP_TABLE\.weapons\[weaponId\]\)/);
});
