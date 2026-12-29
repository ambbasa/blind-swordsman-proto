import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CINE_MOTION_PROFILES, startBossCinematicMotion } from '../../v2/js/modules/bossCinematicMotion.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function readGlbJson(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  assert.equal(magic, 0x46546C67, `${rel} must have valid glTF magic`);
  assert.equal(version, 2, `${rel} must be GLB v2`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

test('v677: all 4 Act Boss GLBs contain custom PhaseRoar and ExecCollapse clips on top of the 8 base clips', () => {
  const bosses = ['dokkaebi_boss', 'gumiho_boss', 'jeoseung_boss', 'imugi_king_boss'];
  for (const b of bosses) {
    const gltf = readGlbJson(`v2/assets/models/monsters/${b}.glb`);
    const names = (gltf.animations || []).map((a) => a.name);
    assert.ok(names.includes('PhaseRoar'), `${b} missing PhaseRoar clip`);
    assert.ok(names.includes('ExecCollapse'), `${b} missing ExecCollapse clip`);
    assert.ok(names.length >= 10, `${b} should have >=10 animation clips`);
    const roar = gltf.animations.find((a) => a.name === 'PhaseRoar');
    const col = gltf.animations.find((a) => a.name === 'ExecCollapse');
    assert.ok(roar.channels.length >= 7, `${b} PhaseRoar must animate spine/neck/head/arms`);
    assert.ok(col.channels.length >= 7, `${b} ExecCollapse must animate spine/neck/head/arms`);
  }
});

test('v677: bossCinematicMotion & glbAnimMap wire phaseroar/execcollapse with graceful fallback for non-act bosses', () => {
  assert.equal(CINE_MOTION_PROFILES.phaseAwaken.clip, 'phaseroar');
  assert.equal(CINE_MOTION_PROFILES.phaseAwaken.fallback, 'cast');
  assert.equal(CINE_MOTION_PROFILES.killSlowMo.clip, 'execcollapse');
  assert.equal(CINE_MOTION_PROFILES.killSlowMo.fallback, 'death');

  const mkAct = () => ({ paused: false, setEffectiveTimeScale() {} });
  const G_act = { species: 'dokkaebi_boss', actions: { phaseroar: mkAct(), execcollapse: mkAct(), cast: mkAct(), death: mkAct() }, root: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } } };
  let played = '';
  assert.equal(startBossCinematicMotion(G_act, 'phaseAwaken', (_g, c) => { played = c; return true; }), true);
  assert.equal(played, 'phaseroar');
  assert.equal(startBossCinematicMotion(G_act, 'killSlowMo', (_g, c) => { played = c; return true; }), true);
  assert.equal(played, 'execcollapse');

  const G_mid = { species: 'ash_gatekeeper_midboss', actions: { cast: mkAct(), death: mkAct() }, root: { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } } };
  assert.equal(startBossCinematicMotion(G_mid, 'phaseAwaken', (_g, c) => { played = c; return true; }), true);
  assert.equal(played, 'cast');
  assert.equal(startBossCinematicMotion(G_mid, 'killSlowMo', (_g, c) => { played = c; return true; }), true);
  assert.equal(played, 'death');

  const mapSrc = read('v2/js/glbAnimMap.js');
  assert.ok(mapSrc.includes("'phaseroar'") && mapSrc.includes("'execcollapse'"));
});

test('v677: live playtest audit fix resolves rt.three.heroSpr || rt.three.hero for parry block and hero cinematic motion', () => {
  const be = read('v2/js/modules/bossEngine.js');
  const cp = read('v2/js/modules/combatParryCleave.js');
  assert.ok(be.includes('rt.three.heroSpr || rt.three.hero'), 'bossEngine must resolve heroSpr before hero');
  assert.ok(cp.includes('rt.three.heroSpr || rt.three.hero'), 'combatParryCleave must resolve heroSpr before hero');
});
