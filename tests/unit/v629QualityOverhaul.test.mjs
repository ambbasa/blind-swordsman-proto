/* tests/unit/v629QualityOverhaul.test.mjs — v629 P0/P1/P2 전수 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import { SIG_PROP_GLB_KEYS, startSignatureSkill, stepSignatureSkill } from '../../v2/js/modules/bossSignatureKit.js';
import { PHASE3_PAT_SPECS, isPhase3UltId, startPhase3Ult, stepPhase3Ult } from '../../v2/js/modules/bossPhase3Patterns.js';
import { stageOf } from '../../v2/js/modules/stages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function mkMockRt(heroX = 3, heroZ = 0) {
  const ribbons = [];
  const scars = [];
  const rings = [];
  return {
    S: { _id: 1, hero: { x: heroX, z: heroZ }, zombies: [], spirits: [], charge: 0, combo: 0 },
    clipBound: (p) => p,
    clampPointToArena: (x, z) => ({ x, z }),
    placeGroup: () => {},
    audio: { whiff: () => {}, drum: () => {}, bell: () => {} },
    three: {
      vfx3d: {
        spawnSwirl: () => {},
        spawnShockRing: (...a) => rings.push(a),
        spawnSlashRibbon: (...a) => ribbons.push(a),
        spawnBattleScar: (...a) => scars.push(a),
        spawnGroundMark: () => {},
        spawnImpactBurst: () => {},
        spawnSmokePlume: () => {},
        spawnBossAfterimage: () => {},
      }
    },
    _log: { ribbons, scars, rings }
  };
}

test('v629 P0-1 & P1-2: elite golden torus halo removed; stone & elite visual differentiation present', () => {
  const art = read('v2/js/art.js');
  assert.doesNotMatch(art, /function addHalo\(/);
  assert.doesNotMatch(art, /addHalo\(/);
  assert.match(art, /g\.userData\.isElite = true/);
  assert.match(art, /g\.userData\.isStone = true/);
});

test('v629 P0-2: 2D fire sprite replaced with lightweight 3D multi-layer flame meshes + animation loop', () => {
  const gp = read('v2/js/glbprops.js');
  const ml = read('v2/js/modules/mainLoop.js');
  assert.doesNotMatch(gp, /function getFireSpriteMat/);
  assert.match(gp, /function getFlame3dAssets/);
  assert.match(gp, /_sceneryFlames3d/);
  assert.match(ml, /_sceneryFlames3d/);
});

test('v629 P0-3 & P1-9: drum() never plays sfx_hero_hurt and sample throttle is 24ms (<30ms hit cooldown)', () => {
  const aud = read('v2/js/audio.js');
  const drumBlock = aud.slice(aud.indexOf('function drum()'), aud.indexOf('function slash('));
  assert.doesNotMatch(drumBlock, /sfx_hero_hurt/);
  assert.match(drumBlock, /sfx_boss_slam/);
  assert.match(aud, /< 0\.024/);
  assert.doesNotMatch(aud, /< 0\.032/);
});

test('v629 P0-4: spirit_break gimmick props map to existing 3D GLB assets (including forma_lantern)', () => {
  for (const [form, key] of Object.entries(SIG_PROP_GLB_KEYS)) {
    const glbPath = path.join(ROOT, 'v2/assets/models/props', key + '.glb');
    assert.ok(fs.existsSync(glbPath), `missing GLB for ${form}: ${key}.glb`);
  }
});

test('v629 P0-5: 13장 warden_mist_iaido executes all 3 consecutive re-aimed iaido dashes', () => {
  const rt = mkMockRt(4, 0);
  const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
  const hurts = [];
  const helpers = { bossCue: () => {}, spawnShot: () => {}, heroHurt: (d, m) => hurts.push(m) };
  assert.equal(startSignatureSkill(rt, z, 'warden_mist_iaido', helpers), true);
  for (let i = 0; i < 60; i++) {
    z.stateT += 0.05;
    stepSignatureSkill(rt, z, 0.05, helpers);
    if (z.state !== 'dungeonGimmick') break;
  }
  assert.equal(z.dg.pulseCount, 3, '13장 3연 발도는 정확히 3회 실행되어야 함');
  assert.ok(rt._log.ribbons.length >= 3);
});

test('v629 P0-5: remaining 6 midboss skills match their name & description', () => {
  // 1장 ash_rake: 3-prong forward flame rake (3 shots)
  {
    const rt = mkMockRt(3, 0);
    const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
    const shots = [];
    const helpers = { bossCue: () => {}, spawnShot: (...a) => shots.push(a), heroHurt: () => {} };
    startSignatureSkill(rt, z, 'ash_rake', helpers);
    for (let i = 0; i < 50; i++) { z.stateT += 0.05; stepSignatureSkill(rt, z, 0.05, helpers); if (z.state !== 'dungeonGimmick') break; }
    assert.equal(shots.length, 3, '1장 잔불 긁기는 3갈래 화염탄이어야 함');
  }
  // 2장 gate_bar_cleave: cleave_sweep wide arc
  assert.equal(BOSS_SIGNATURE_SPECS.gate_bar_cleave.shape, 'cleave_sweep');
  // 6장 frost_blizzard_fan: blizzard_fan 2 waves x 7 shots = 14 shots
  {
    const rt = mkMockRt(4, 0);
    const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
    const shots = [];
    const helpers = { bossCue: () => {}, spawnShot: (...a) => shots.push(a), heroHurt: () => {} };
    assert.equal(BOSS_SIGNATURE_SPECS.frost_blizzard_fan.shape, 'blizzard_fan');
    startSignatureSkill(rt, z, 'frost_blizzard_fan', helpers);
    for (let i = 0; i < 55; i++) { z.stateT += 0.05; stepSignatureSkill(rt, z, 0.05, helpers); if (z.state !== 'dungeonGimmick') break; }
    assert.equal(shots.length, 14, '6장 설풍 부채꼴 한파는 7발x2연사=14발이어야 함');
  }
  // 7장 treant_root_lash: 140 deg forward sweep hits hero at angle 1.0 rad
  {
    const rt = mkMockRt(Math.cos(1.0) * 4, Math.sin(1.0) * 4);
    const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
    let hit = 0;
    const helpers = { bossCue: () => {}, spawnShot: () => {}, heroHurt: () => { hit++; } };
    startSignatureSkill(rt, z, 'treant_root_lash', helpers);
    for (let i = 0; i < 50; i++) { z.stateT += 0.05; stepSignatureSkill(rt, z, 0.05, helpers); if (z.state !== 'dungeonGimmick') break; }
    assert.ok(hit >= 1, '7장 고목 뿌리 휩쓸기는 140도 전방 피격 판정이 동작해야 함');
  }
  // 7장 treant_spore_ring: 9-way radial spore volley
  {
    const rt = mkMockRt(4, 0);
    const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
    const shots = [];
    const helpers = { bossCue: () => {}, spawnShot: (...a) => shots.push(a), heroHurt: () => {} };
    startSignatureSkill(rt, z, 'treant_spore_ring', helpers);
    for (let i = 0; i < 55; i++) { z.stateT += 0.05; stepSignatureSkill(rt, z, 0.05, helpers); if (z.state !== 'dungeonGimmick') break; }
    assert.equal(shots.length, 9, '7장 원혼 포자 산개는 9방향 포자 방출이어야 함');
  }
  // 15장 obsidian_crescent_sweep: 2 crescent sweeps
  {
    const rt = mkMockRt(3.5, 0);
    const z = { x: 0, z: 0, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0 };
    const shots = [];
    const helpers = { bossCue: () => {}, spawnShot: (...a) => shots.push(a), heroHurt: () => {} };
    startSignatureSkill(rt, z, 'obsidian_crescent_sweep', helpers);
    for (let i = 0; i < 55; i++) { z.stateT += 0.05; stepSignatureSkill(rt, z, 0.05, helpers); if (z.state !== 'dungeonGimmick') break; }
    assert.equal(shots.length, 10, '15장 칠흑 반월 횡참은 2연속 반월 파동(10발)이어야 함');
  }
});

test('v629 P1-6: 4 chapter bosses have exclusive phase3 ultimate patterns that run cleanly', () => {
  const expected = [
    [4, 'bloodMoonHunt'],
    [8, 'namelessExecution'],
    [12, 'abyssalCollapse'],
    [16, 'dragonCataclysm']
  ];
  for (const [stNo, ultId] of expected) {
    const b = stageOf(stNo).boss;
    assert.ok(isPhase3UltId(ultId));
    assert.ok(b.phase3.includes(ultId), `Stage ${stNo} phase3 must include ${ultId}`);
    assert.ok(!b.patterns.includes(ultId) && !b.phase2.includes(ultId), `${ultId} must be phase3-only`);

    const rt = mkMockRt(3.5, 0);
    const z = { x: 0, z: 0, hp: 4000, maxHp: 4000, teleMul: 1, state: 'walk', stateT: 0 };
    const shots = [];
    const helpers = { bossCue: () => {}, spawnShot: (...a) => shots.push(a), heroHurt: () => {} };
    assert.equal(startPhase3Ult(rt, z, ultId, helpers), true);
    assert.equal(z.state, 'phase3Ult');
    for (let i = 0; i < 90; i++) {
      z.stateT += 0.05;
      stepPhase3Ult(rt, z, 0.05, helpers);
      if (z.state !== 'phase3Ult') break;
    }
    assert.equal(z.state, 'walk', `${ultId} must cleanly return to walk`);
  }
  assert.equal(Object.keys(PHASE3_PAT_SPECS).length, 4);
});

test('v629 P1-10: mobile touch targets upgraded to 40px and 10.5px text removed', () => {
  for (const rel of ['v2/css/ui-v4.css', 'v2/css/screen-overhaul.css', 'v2/css/siman.css']) {
    const css = read(rel);
    assert.doesNotMatch(css, /font-size:\s*10\.5px;/, `${rel} must not contain 10.5px text`);
  }
  const uiv4 = read('v2/css/ui-v4.css');
  assert.match(uiv4, /min-height:\s*40px;/);
});
