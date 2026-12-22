/* tests/unit/waveDLookdevDiorama.test.mjs — Wave D (v549) ~ Wave H (v561) 디오라마 라이팅·그림자·빛줄기·PBR·클러터·HUD 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('skyRays3d.js: narrow FrontSide god-rays with muted moonlight blend and outer-flank offsets', () => {
  const src = read('v2/js/modules/skyRays3d.js');
  assert.match(src, /CylinderGeometry\(0\.42, 1\.48, 22/);
  assert.match(src, /side:\s*THREE\.FrontSide/);
  assert.match(src, /uIntensity:\s*\{\s*value:\s*0\.036\s*\}/);
  assert.match(src, /mix\(uColor, vec3\(0\.86, 0\.91, 0\.97\), 0\.62\)/);
  assert.doesNotMatch(src, /side:\s*THREE\.DoubleSide/);
});

test('world3d.js: Wave H cinematic key-to-fill lighting ratio and wide 28.0m shadow frustum', () => {
  const src = read('v2/js/modules/world3d.js');
  assert.match(src, /AmbientLight\(rt\.palColor\('rigAmbient'\), 0\.0\)/);
  assert.match(src, /DirectionalLight\(rt\.palColor\('rigMoonlight'\), 2\.40\)/);
  assert.match(src, /toneMappingExposure = 1\.06;/);
  assert.match(src, /want = Math\.min\(28\.0,/);
  assert.match(src, /moon\.shadow\.radius = 1\.15;/);
});

test('glbprops.js: Wave H matte painterly stone PBR relief (roughness 0.78, envMapIntensity 0.42) and grounded contact shadow', () => {
  const src = read('v2/js/glbprops.js');
  assert.match(src, /roughness:\s*0\.78,\s*metalness:\s*0\.05,\s*envMapIntensity:\s*0\.42/);
  assert.match(src, /normalScale = new THREE\.Vector2\(0\.85, 0\.85\)/);
  assert.match(src, /rgba\(4,6,10,0\.78\)/);
});

test('glbhero.js: warm gold-parchment silhouette rim for crowd figure-ground separation', () => {
  const src = read('v2/js/glbhero.js');
  assert.match(src, /uToonRimCol = \{ value: new THREE\.Color\(0xffe29a\) \}/);
  assert.match(src, /uToonRimPow = \{ value: 0\.(42|68) \}/);
  assert.match(src, /pow\(fres, (3\.6|2\.2|1\.8)\)/);
});

test('screen-overhaul.css: Wave D obsidian-ink & antique-gold HUD framing present', () => {
  const css = read('v2/css/screen-overhaul.css');
  assert.match(css, /v549 Wave D/);
  assert.match(css, /#hud #btnCleave/);
});

test('Wave D2: duplicate RayField removed, applyStageAtmo enforces 3.2:1 ratio, Act 4 uses obsidian-slate palette', () => {
  const atm = read('v2/js/inkatmos.js');
  assert.doesNotMatch(atm, /new RayField\(scene,/);
  assert.match(atm, /this\.rays = null;/);

  const ml = read('v2/js/modules/mainLoop.js');
  assert.match(ml, /moon\.intensity = 2\.15/);
  assert.match(ml, /amb\.intensity = (0\.0|0\.42)/);
  assert.match(ml, /uGroundSheenAmt\.value = 0\.(34|28)/);

  const th = read('v2/js/modules/actTheme3d.js');
  assert.match(th, /mistHex:\s*0x(0d121a|182030)/);
  assert.match(th, /mistAmt:\s*0\.(16|14)/);
  assert.match(th, /specAmt:\s*0\.(42|36)/);
});

test('Wave D3 + Wave H: matte PBR ground with normalMap/roughnessMap, warm altar light, jade-cyan mob rim, and grounded shadows', () => {
  const chunks = read('v2/js/inkchunks.js');
  assert.match(chunks, /roughness:\s*_groundMode <= 1 \? 0\.80 : \(_groundMode === 3 \? 0\.86 : 0\.90\),\s*metalness:\s*0\.04/);
  assert.match(chunks, /normalMap:\s*groundNormalTex/);
  assert.match(chunks, /roughnessMap:\s*groundRoughTex/);
  assert.match(chunks, /Wet basalt flagstone mortar grid/);
  assert.match(chunks, /altarLight\s*=\s*new THREE\.PointLight\(0xff9a38/);

  const skillAssets = read('v2/js/modules/skillAssets3d.js');
  assert.match(skillAssets, /groundMat\.roughness\s*=\s*isStone\s*\?\s*0\.66/);
  assert.match(skillAssets, /groundMat\.metalness\s*=\s*isStone\s*\?\s*0\.10/);

  const scenery = read('v2/js/modules/stageScenery.js');
  assert.match(scenery, /16:\s*\{\s*name:\s*'심안의 끝',\s*edge:\s*'#141a24',\s*mid:\s*'#283442',\s*path:\s*'#4a5c6c'/);
  assert.match(scenery, /\['ironBrazier',\s*-3\.4,\s*10\.6/);
  assert.match(scenery, /\['ironBrazier',\s*3\.4,\s*10\.6/);

  const boss = read('v2/js/glbboss.js');
  assert.match(boss, /const rimCol = new THREE\.Color\(bossSp \? 0xff7058 : 0x3adcb4\)/);
  assert.match(boss, /uRimCol/);
  assert.match(boss, /MeshStandardMaterial|monster-pbr-rim-v588/);

  const mon = read('v2/js/inkmonsters3d.js');
  assert.match(mon, /rgba\(6,8,12,0\.82\)/);
  assert.match(mon, /opacity:\s*0\.94/);

  const css = read('v2/css/screen-overhaul.css');
  assert.match(css, /#hud #btnCleave[\s\S]*?drop-shadow/);
});

test('Wave D4: Act 4 obsidian tint, groundBase 0x5a6878, brazier flames, soft skyRays & spotlight, #btnCleave', () => {
  const stages = read('v2/js/modules/stages.js');
  assert.match(stages, /id:\s*16[\s\S]*?clear:\s*0x090d15,\s*fogCol:\s*\[12,\s*17,\s*26\]/);
  assert.doesNotMatch(stages, /rgba\(135,84,215,0\.25\)/);

  const chunks = read('v2/js/inkchunks.js');
  assert.match(chunks, /const groundBase = new THREE\.Color\(0xd8dde2\)/);
  assert.doesNotMatch(chunks, /ConeGeometry\(0\.40/);

  const rays = read('v2/js/modules/skyRays3d.js');
  assert.match(rays, /uIntensity\.value = qlLevel >= 1 \? 0\.002 : 0\.003/);

  const card = read('v2/js/cardstock.js');
  assert.match(card, /range\.y = R \* 1\.52;/);
});

test('Wave D5: heroLight update capped <=5.4, brazier flames above 1.7m rim, inkwash floor bleach reduced, 2D moonrays removed', () => {
  const chunks = read('v2/js/inkchunks.js');
  assert.match(chunks, /heroLight\.intensity = 0\.0/);
  assert.match(chunks, /altarLight\.position\.set\(ap\.x \* 1\.48, 2\.8, ap\.z \* 1\.48\)/);

  const wash = read('v2/js/inkwash.js');
  assert.match(wash, /toneGamma: 1\.18/);
  assert.match(wash, /sqrt\(max\(l, 0\.0\)\) \* 1\.04/);

  const ml = read('v2/js/modules/mainLoop.js');
  assert.doesNotMatch(ml, /atmo\/moonrays-/);
});

test('Wave H (v561): 3D instanced ground clutter + god-rays, filmic highlight shoulder, sleek poison ring VFX', () => {
  const clutter = read('v2/js/modules/groundClutter3d.js');
  assert.match(clutter, /export function createGroundClutter/);
  assert.match(clutter, /InstancedMesh/);
  assert.match(clutter, /dispose\(\)/);

  const wash = read('v2/js/inkwash.js');
  assert.match(wash, /accentBoost:\s*1\.26/);

  const mon = read('v2/js/inkmonsters3d.js');
  assert.match(mon, /RingGeometry\(0\.52, 0\.68, 20\)/);
  assert.match(mon, /IcosahedronGeometry\(0\.085, 0\)/);
});
