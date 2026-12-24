import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const worldSrc = fs.readFileSync('v2/js/modules/world3d.js', 'utf8');
assert.match(worldSrc, /const\s+_cleanPbrVfx\s*=\s*true;/, 'world3d.js must enable _cleanPbrVfx = true');
for (const field of ['quarks', 'ink', 'paper', 'traces', 'shaderFx3d', 'vfxLab']) {
  assert.match(worldSrc, new RegExp(`world\\.${field}\\s*=[^;]*_cleanPbrVfx`), `world3d.js must gate world.${field} behind _cleanPbrVfx`);
}
assert.match(worldSrc, /if\s*\(!_cleanPbrVfx\)\s*\{\s*try\s*\{\s*rt\.prewarmInkSlash/, 'world3d.js must skip prewarmInkSlash in clean PBR mode');

const lootSrc = fs.readFileSync('v2/js/modules/combatVisualLoot.js', 'utf8');
assert.doesNotMatch(lootSrc, /\bcreateInkSlash\b/, 'combatVisualLoot.js must not call legacy createInkSlash');
assert.doesNotMatch(lootSrc, /\bcreateSlashArc\b/, 'combatVisualLoot.js must not call legacy createSlashArc');
assert.doesNotMatch(lootSrc, /\b_ghostPool\b/, 'combatVisualLoot.js must not use legacy _ghostPool rectangles');
assert.match(lootSrc, /spawnSlashRibbon/, 'combatVisualLoot.js must emit 3D PBR slash ribbons');
assert.match(lootSrc, /spawnDashWake/, 'combatVisualLoot.js must emit 3D dash wakes');

const ovSrc = fs.readFileSync('v2/js/modules/overlay2d.js', 'utf8');
assert.doesNotMatch(ovSrc, /rt\.inkFx\.draw\s*\(/, 'overlay2d.js must not call legacy rt.inkFx.draw');
assert.doesNotMatch(ovSrc, /drawImpactFrame\s*\(/, 'overlay2d.js must not call legacy 2D drawImpactFrame');
assert.doesNotMatch(ovSrc, /(?<!function\s+)drawSoulStreams\s*\(/, 'overlay2d.js must not call legacy 2D drawSoulStreams');
assert.doesNotMatch(ovSrc, /ctx\.globalCompositeOperation\s*=\s*'difference'/, 'overlay2d.js must not draw full-screen difference invert flash');
assert.doesNotMatch(ovSrc, /(?<!function\s+)getCloudTex\s*\(/, 'overlay2d.js must not call 2D cartoon cloud sprites');
assert.doesNotMatch(ovSrc, /if\s*\(b\.done\)\s*\{/, 'overlay2d.js must not draw 2D zigzag lightning after strike');

assert.ok(fs.existsSync('docs/PBR_GRAPHICS_OVERHAUL_PLAN.md'), 'docs/PBR_GRAPHICS_OVERHAUL_PLAN.md must exist');
const poolsSrc = fs.readFileSync('v2/js/modules/simanVfxPools.js', 'utf8');
assert.match(poolsSrc, /\bbuildFracturedRockGeo\b/, 'simanVfxPools.js must export buildFracturedRockGeo');
assert.match(poolsSrc, /\baArrive\b/, 'simanVfxPools.js must bind aArrive lightning attribute');
const vfxSrc = fs.readFileSync('v2/js/modules/simanVfx3d.js', 'utf8');
assert.match(vfxSrc, /\bsetBiomePalette\b/, 'simanVfx3d.js must expose setBiomePalette');
const mainLoopSrc = fs.readFileSync('v2/js/modules/mainLoop.js', 'utf8');
assert.match(mainLoopSrc, /syncGroundZones\([^;]+inkSteps\)/, 'mainLoop.js must pass inkSteps to syncGroundZones');
const bossFxSrc = fs.readFileSync('v2/js/bossFx.js', 'utf8');
assert.match(bossFxSrc, /\battachVfx3d\b/, 'bossFx.js must expose attachVfx3d');
const gameSrc = fs.readFileSync('v2/js/game.js', 'utf8');
assert.match(gameSrc, /bossFx\.attachVfx3d\b/, 'game.js must wire bossFx.attachVfx3d');
const dashSrc = fs.readFileSync('v2/js/modules/dashController.js', 'utf8');
assert.doesNotMatch(dashSrc, /art\.playFx\b/, 'dashController.js must not call legacy art.playFx');
assert.doesNotMatch(dashSrc, /shaderFx3d\b/, 'dashController.js must not call dead shaderFx3d');

const mockThreeCode = `
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class EulerBase {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Quat { setFromEuler() { return this; } }
class Mat4 { compose() { return this; } }
class ColorBase {
  constructor(v = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.set(v); }
  set(v) { return typeof v === 'number' ? this.setHex(v) : (v ? this.copy(v) : this); }
  setHex(h) { this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
}
class Attr {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
}
class Geo {
  constructor() { this.attributes = { position: new Attr(new Float32Array(12), 3), uv: new Attr(new Float32Array(8), 2) }; this.index = null; this.drawRange = { start: 0, count: 0 }; }
  setAttribute(k, v) { this.attributes[k] = v; }
  setIndex(v) { this.index = v; }
  setDrawRange(s, c) { this.drawRange.start = s; this.drawRange.count = c; }
  rotateX() { return this; }
  dispose() {}
}
class Mat {
  constructor(opts = {}) { this.uniforms = opts.uniforms || {}; this.disposed = false; }
  dispose() { this.disposed = true; }
}
class Obj {
  constructor() { this.children = []; this.visible = true; this.position = new Vec3(); this.rotation = new EulerBase(); this.scale = new Vec3(1, 1, 1); this.parent = null; }
  add(c) { c.parent = this; this.children.push(c); }
  remove(c) { this.children = this.children.filter((x) => x !== c); }
}
export class Group extends Obj {}
export class Mesh extends Obj {
  constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
}
export class InstancedMesh extends Mesh {
  constructor(geo, mat, max) {
    super(geo, mat);
    this.max = max;
    this.count = 0;
    this.instanceMatrix = { needsUpdate: false };
    this.instanceColor = { needsUpdate: false };
  }
  setColorAt() {}
  setMatrixAt() {}
}
export class BufferGeometry extends Geo {}
export class InstancedBufferGeometry extends Geo {}
export class PlaneGeometry extends Geo {}
export class DodecahedronGeometry extends Geo {}
export class SphereGeometry extends Geo {}
export class Sprite extends Mesh {
  constructor(mat) { super(null, mat); }
}
export class DataTexture { constructor() { this.needsUpdate = false; } }
export class TextureLoader {
  load() { return { needsUpdate: false }; }
}
export class BufferAttribute extends Attr {}
export class InstancedBufferAttribute extends Attr {}
export class ShaderMaterial extends Mat {}
export class SpriteMaterial extends Mat {
  constructor(opts = {}) { super(opts); this.color = new ColorBase(opts.color); }
}
export class MeshStandardMaterial extends Mat {}
export class Matrix4 extends Mat4 {}
export class Vector3 extends Vec3 {}
export class Quaternion extends Quat {}
export class Euler extends EulerBase {}
export class Color extends ColorBase {}
export const DoubleSide = 2;
export const FrontSide = 0;
export const AdditiveBlending = 2;
export const NormalBlending = 1;
`;

const mockThreeUrl = 'data:text/javascript;base64,' + Buffer.from(mockThreeCode).toString('base64');
function rewriteToDataUrl(filePath, cache = new Map()) {
  const abs = path.resolve(filePath);
  if (cache.has(abs)) return cache.get(abs);
  let code = fs.readFileSync(abs, 'utf8');
  code = code.replace(/from\s+(['"])three\1/g, `from '${mockThreeUrl}'`);
  code = code.replace(/from\s+(['"])(\.\/[^'"]+?)(\?[^'"]*)?\1/g, (_, q, rel) => {
    const depUrl = rewriteToDataUrl(path.resolve(path.dirname(abs), rel), cache);
    return `from '${depUrl}'`;
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  cache.set(abs, url);
  return url;
}
const { SimanVfx3D } = await import(rewriteToDataUrl('v2/js/modules/simanVfx3d.js'));
const { Group } = await import(mockThreeUrl);

const scene = new Group();
const fx = new SimanVfx3D(scene, { quality: 'high' });

const r1 = fx.spawnSlashRibbon({ x: 0, z: 0 }, { x: 4, z: 2 }, { colorHex: 0x72dcf8, width: 1.4 });
assert.ok(r1 && r1.visible, 'spawnSlashRibbon must activate a pooled mesh');
const r2 = fx.spawnSlashRibbon({ x: 1, z: -1 }, { x: 5, z: 1 }, { isBoss: true });
assert.ok(r2 && r2 !== r1, 'overlapping slash ribbons must use distinct pool slots');

const m1 = fx.spawnGroundMark(1, 2, { mode: 'crater', radius: 2.0 });
assert.ok(m1 && m1.visible, 'spawnGroundMark crater must activate');
fx.spawnGroundMark(-1, 3, { mode: 'frost', radius: 2.8 });
fx.spawnGroundMark(0, 0, { mode: 'slash', radius: 2.2, rotY: 0.7 });
fx.spawnGroundMark(2, -2, { mode: 'stain', radius: 1.2 });

fx.spawnDebris(0, 0, 12, { colorHex: 0x504c48, speed: 6 });
fx.spawnSmokePlume(0, 0, 6, { tint: 'soot' });
fx.spawnSmokePlume(1, 1, 4, { tint: 'poison' });
fx.spawnShockRing(0, 0, { r0: 0.5, r1: 4.0, colorHex: 0x4eead0 });
fx.spawnParryClash(0, 0, { isJust: true });
fx.spawnDashWake({ x: 0, z: 0 }, { x: 5, z: 0 }, { count: 4 });
fx.spawnImpactBurst(2, 2, { radius: 2.5, crater: true, ring: true, sparkCount: 10, debrisCount: 8, smokeCount: 4 });
fx.spawnCleaveNova(0, 0, { radius: 10, ice: false });

fx.syncWardDome(1, 2, true, { hitPulse: true });
assert.equal(fx._wardMesh.visible, true, 'syncWardDome must show dome when active');
fx.syncGroundZones([{ x: 0, z: 0, r: 2.2, t: 1.5, kind: 'fire' }, { x: 3, z: 3, r: 2.5, t: 2.0, kind: 'poison' }], [{ x: -2, z: -2, r: 1.8, t: 1.2 }], 0.016);
assert.equal(fx._zones[0].mesh.visible, true);
assert.equal(fx._zones[2].mesh.visible, true);
assert.equal(fx._zones[3].mesh.visible, false);
for (let gm = 0; gm <= 4; gm++) fx.setBiomePalette(gm);
fx.syncGroundZones(
  [{ x: 0, z: 0, r: 2.2, t: 1.5, kind: 'fire' }, { x: 3, z: 3, r: 2.5, t: 2.0, kind: 'poison' }],
  [{ x: -2, z: -2, r: 1.8, t: 1.2 }],
  0.016,
  [{ x: 1, z: -1, r: 2.2, t: 1.8 }]
);
assert.equal(fx._zones[3].mesh.visible, true, 'syncGroundZones must render inkSteps pool');
assert.equal(fx._zones[3].mat.uniforms.uMode.value, 3, 'inkSteps ground zone must use mode 3');

for (let i = 0; i < 40; i++) fx.update(0.05);
assert.equal(fx._debrisMesh.count, 0, 'all debris must expire after 2.0s');
assert.equal(r1.visible, false, 'slash ribbon must deactivate cleanly after duration');
assert.equal(fx._wardPulse, 0, 'ward hit pulse must decay to 0');

// Pool exhaustion / zero-GC reuse check
for (let i = 0; i < 20; i++) fx.spawnSlashRibbon({ x: 0, z: 0 }, { x: 3, z: 0 });
assert.equal(fx._slashes.length, 10, 'slash ribbon pool size must remain fixed');
for (let i = 0; i < 25; i++) fx.spawnGroundMark(i, 0, { mode: 'crater' });
assert.equal(fx._marks.length, 16, 'ground mark pool size must remain fixed');

fx.clear();
assert.equal(fx._wardMesh.visible, false, 'clear must hide ward dome');
assert.equal(fx._zones[0].mesh.visible, false, 'clear must hide persistent ground zones');

fx.dispose();
assert.equal(scene.children.length, 0, 'dispose must detach vfx group from scene');

// v590 Phase 5-6 contracts: 3D elite gimmick shaders, elemental blade flow, tight rim
const wepSrc = fs.readFileSync('v2/js/weapons3d.js', 'utf8');
assert.match(wepSrc, /uFlowCol/, 'weapons3d.js must define uFlowCol for elemental blade emissive flow');
assert.match(wepSrc, /uFlowStrength/, 'weapons3d.js must define uFlowStrength');
assert.match(wepSrc, /weapon-pbr-clean-v592/, 'weapons3d.js must use v592 clean PBR without cartoon toonBand/hardRim');
assert.doesNotMatch(wepSrc, /weapon-ember-glow-v590/, 'weapons3d.js must not use legacy v590 cartoon toonBand/hardRim weapon shader');

const heroSrc = fs.readFileSync('v2/js/glbhero.js', 'utf8');
assert.match(heroSrc, /hero-pbr-clean-v592/, 'glbhero.js must use v592 clean PBR without fake toon rim');
assert.match(heroSrc, /uFlowStrength/, 'glbhero.js must tick weapon elemental flow');

const bossSrc = fs.readFileSync('v2/js/glbboss.js', 'utf8');
assert.match(bossSrc, /monster-pbr-clean-v592/, 'glbboss.js must use v592 clean PBR without fake red rim');
assert.doesNotMatch(bossSrc, /0xff7058/, 'glbboss.js must not inject hardcoded red rim tint');

const wtSrc = fs.readFileSync('v2/js/weaponTrail.js', 'utf8');
assert.match(wtSrc, /tonemapping_fragment/, 'weaponTrail.js must include ACES tonemapping fragment');

assert.match(mainLoopSrc, /syncEliteGimmicks/, 'mainLoop.js must call syncEliteGimmicks');
assert.match(ovSrc, /_has3dElite/, 'overlay2d.js must skip flat 2D elite rings when 3D vfx3d is active');

const fx2 = new SimanVfx3D(new Group(), { quality: 'high' });
fx2.syncEliteGimmicks([
  { id: 1, alive: true, isBoss: false, elite: true, eliteAttr: 'shield', x: 1, z: 2, r: 0.72, faceAng: 0.5, shieldBroken: false },
  { id: 2, alive: true, isBoss: false, elite: true, eliteAttr: 'fog', x: 3, z: 4, r: 0.72 },
  { id: 3, alive: true, isBoss: false, elite: true, eliteAttr: 'rush', rushState: 'tele', rushDir: { x: 1, z: 0 }, rushT: 0.12, x: 0, z: 0, r: 0.72 },
  { id: 4, alive: true, isBoss: false, splitTwin: true, x: -2, z: 1, r: 0.72 },
], { eliteRush: { speed: 12, duration: 0.5 } }, 0.016);
assert.equal(fx2._eliteRings[0].mesh.visible, true, 'shield elite 3D arc must be visible');
assert.equal(fx2._eliteRings[1].mesh.visible, true, 'fog elite 3D miasma ring must be visible');
assert.equal(fx2._eliteRings[2].mesh.visible, true, 'split twin 3D resonance ring must be visible');
assert.equal(fx2._eliteLanes[0].mesh.visible, true, 'rush elite 3D charge lane must be visible');
fx2.clear();
assert.equal(fx2._eliteRings[0].mesh.visible, false, 'clear must hide elite gimmick rings');
assert.equal(fx2._eliteLanes[0].mesh.visible, false, 'clear must hide elite charge lanes');
fx2.dispose();

console.log('[pbrVfxReset.test] ALL PASSED');
