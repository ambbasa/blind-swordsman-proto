import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTION_META } from '../../v2/js/data/motionMeta.generated.js';
import {
  BOSS_TAE_SPECS,
  getBossTaeSpec,
  resolveBossTaeMoveKey,
  sampleBossTaeState,
  resolveBossWeaponSegment,
  sweepBossWeaponHitbox,
  stepBossMeleeTae,
  triggerBossTaeHitFx,
  applyBossTwoHandGripIk
} from '../../v2/js/modules/bossTaeEngine.js';
import { BOSS_TURN_ARCHETYPE, bossTurnBand, bossTurnRateDeg } from '../../v2/js/modules/bossTurnRate.js';
import { bossAttackStepDist } from '../../v2/js/modules/bossAttackStep.js';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeIdentityMat(tx = 0, ty = 0, tz = 0) {
  return { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1] };
}

test('Phase 3: all 4 finale bosses & aliases obey Soulslike TAE ordering and MOTION_META clipDur', () => {
  const expected = ['dokkaebi_boss', 'gumiho_boss', 'jeoseung_boss', 'imugi_king_boss'];
  const aliases = { boss: 'dokkaebi_boss', boss_act2: 'gumiho_boss', boss_act3: 'jeoseung_boss', boss_act4: 'imugi_king_boss' };
  for (const [alias, target] of Object.entries(aliases)) {
    assert.equal(getBossTaeSpec(alias)?.key, target);
  }
  for (const key of expected) {
    const spec = BOSS_TAE_SPECS[key];
    assert.ok(spec, `missing spec for ${key}`);
    for (const [mvKey, mv] of Object.entries(spec.moves)) {
      assert.ok(mv.trackEnd <= mv.hitStart, `${key}.${mvKey}: trackEnd <= hitStart`);
      assert.ok(mv.holdStart < mv.holdEnd, `${key}.${mvKey}: holdStart < holdEnd`);
      assert.ok(mv.hitStart < mv.hitEnd, `${key}.${mvKey}: hitStart < hitEnd`);
      assert.ok(mv.rateHold < mv.rateTrack, `${key}.${mvKey}: rateHold < rateTrack`);
      assert.ok(mv.rateBurst >= mv.rateTrack * 1.5, `${key}.${mvKey}: rateBurst >= 1.5x rateTrack`);
      assert.ok(mv.lungeMaxM > 0 && mv.hitstopSec >= 0.05, `${key}.${mvKey}: lunge & hitstop valid`);
      if (key !== 'dokkaebi_boss') {
        const metaDur = MOTION_META.bossClipMarks[key][mv.clip].dur;
        assert.equal(mv.clipDur, metaDur, `${key}.${mvKey}: clipDur must match MOTION_META`);
      }
    }
  }
  assert.equal(resolveBossTaeMoveKey('dokkaebi_boss', 'attackbackhand'), 'kanabo_backhand_sweep');
  assert.equal(resolveBossTaeMoveKey('gumiho_boss', 'slam'), 'gumiho_nine_tail_slam');
  assert.equal(resolveBossTaeMoveKey('jeoseung_boss', { branchKind: 'delayed_cleave' }), 'jeoseung_delayed_behead');
  assert.equal(resolveBossTaeMoveKey('imugi_king_boss', { branchKind: 'lunge_thrust' }), 'imugi_abyssal_surge_thrust');
});

test('Phase 3: multi-hit hitWindows activate distinctly across inter-hit gaps', () => {
  const cases = [
    ['gumiho_boss', 'gumiho_fan_twin_slash', 0.45, 0.535, 0.61, 1],
    ['jeoseung_boss', 'jeoseung_wraith_spin_reap', 0.42, 0.54, 0.63, 1],
    ['imugi_king_boss', 'imugi_maelstrom_tail_sweep', 0.40, 0.515, 0.62, 1],
    ['dokkaebi_boss', 'kanabo_berserk_rampage3', 0.22, 0.35, 0.72, 2]
  ];
  for (const [boss, move, u0, uGap, uLast, lastIdx] of cases) {
    const s0 = sampleBossTaeState(boss, move, u0, {});
    const sg = sampleBossTaeState(boss, move, uGap, {});
    const sl = sampleBossTaeState(boss, move, uLast, {});
    assert.equal(s0.hitboxActive, true, `${boss}.${move} window 0 active`);
    assert.equal(s0.activeWindowIdx, 0);
    assert.equal(sg.hitboxActive, false, `${boss}.${move} inter-hit gap inactive`);
    assert.equal(sg.activeWindowIdx, -1);
    assert.equal(sl.hitboxActive, true, `${boss}.${move} final window active`);
    assert.equal(sl.activeWindowIdx, lastIdx);
  }
});

test('Phase 3: curved tipZ (jeoseung_scythe) & dual-slot sweep (gumiho_boss) report fromSocket hits', () => {
  const jeoseung = {
    x: 0, z: 0, faceAng: 0, bossGlbKey: 'jeoseung_boss',
    obj: { userData: { bossGlbKey: 'jeoseung_boss', weaponRoots: [{ matrixWorld: makeIdentityMat(0.4, 0.2, 0.6) }] } }
  };
  const seg = resolveBossWeaponSegment(jeoseung, 0, 0);
  assert.equal(seg.fromSocket, true);
  assert.ok(Math.abs(seg.tip.z - (0.6 + 0.82)) < 1e-6, 'jeoseung_scythe tipZ=0.82 must apply');
  assert.ok(Math.abs(seg.tip.y - (0.2 + 1.58)) < 1e-6, 'jeoseung_scythe tipY=1.58 must apply');

  const gumihoRoot0 = { matrixWorld: makeIdentityMat(-1.0, 1.0, 3.0) };
  const gumihoRoot1 = { matrixWorld: makeIdentityMat(1.2, 1.0, 1.0) };
  const rt = {
    S: { hero: { x: 1.2, z: 0.0 } },
    addHitstop(t) { rt._hs = t; },
    three: { vfx3d: { spawnSparks(x, z, n, opts) { rt._sp = { x, z, n, opts }; } } }
  };
  const gumiho = {
    x: 0, z: 0, state: 'melee', stateT: 0.56, faceAng: 0, bossGlbKey: 'gumiho_boss',
    obj: { userData: { bossGlbKey: 'gumiho_boss', weaponRoots: [gumihoRoot0, gumihoRoot1] } }
  };
  const m = { tell: 0.42, dur: 0.86, aimA: 0, hit: false };
  // First step records slot 0 & slot 1 prev positions inside hit window 0
  assert.equal(stepBossMeleeTae(rt, gumiho, m), true);
  assert.equal(m.taeMove, 'gumiho_fan_twin_slash');
  assert.equal(m._taeRotLocked, true);
  assert.equal(m._taeLungeMaxM, 1.75);
  // Second step sweeps slot 1 across hero at (1.2, 0.0)
  gumihoRoot1.matrixWorld = makeIdentityMat(1.2, 1.0, -1.0);
  gumiho.stateT = 0.60;
  stepBossMeleeTae(rt, gumiho, m);
  assert.ok(m._taeContact, 'dual-slot fan sweep must record contact');
  assert.equal(triggerBossTaeHitFx(rt, gumiho, m), true);
  assert.equal(triggerBossTaeHitFx(rt, gumiho, m), false, 'hitstop FX must fire only once');
  assert.equal(rt._hs, 0.068);
  assert.ok(rt.S.camPunch >= 1.8 && rt.S.camPunch <= 3.6, 'hit FX triggers camPunch');
  assert.ok(rt.S.shake >= 0.26 && rt.S.shake <= 0.52, 'hit FX triggers shake');
  assert.equal(rt._sp.opts.color, 0xff7838);

  // Direct sweep miss sanity check
  const miss = sweepBossWeaponHitbox({ x: 0, y: 1, z: 2 }, { x: 1, y: 1, z: 2 }, { x: 0, y: 1, z: 1.5 }, { x: 1, y: 1, z: 1.5 }, 8, 8, 0.65, 0.56);
  assert.equal(miss.hit, false);
});

test('Phase 3: bossTurnBand & bossAttackStepDist integrate with TAE rotation lock and lunge', () => {
  const z = {
    x: 0, z: 0, state: 'melee', stateT: 0.25, bossGlbKey: 'imugi_king_boss',
    melee: { tell: 0.42, dur: 0.86, _taeRotLocked: true, _taeLungeMaxM: 2.25 },
    obj: { userData: { bossGlbKey: 'imugi_king_boss' } }
  };
  assert.equal(bossTurnBand(z), 'strike');
  assert.equal(bossTurnRateDeg(z), 0);
  assert.equal(bossAttackStepDist(z), 2.25);
});

function makeMockBone(name, tx, ty, tz) {
  return {
    isBone: true,
    name,
    quaternion: { x: 0, y: 0, z: 0, w: 1, set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } },
    matrixWorld: makeIdentityMat(tx, ty, tz),
    updateMatrixWorld() {}
  };
}

function makeMockBossRig(species, gripPos, curClip = 'attack') {
  const armL = makeMockBone('mixamorig:LeftArm', 0.4, 1.5, 0.0);
  const foreL = makeMockBone('mixamorig:LeftForeArm', 0.4, 1.15, 0.0);
  const handL = makeMockBone('mixamorig:LeftHand', 0.4, 0.85, 0.0);
  const bones = [armL, foreL, handL];
  const root = {
    matrixWorld: makeIdentityMat(0, 0, 0),
    traverse(fn) { for (const b of bones) fn(b); }
  };
  const weaponRoot = { matrixWorld: makeIdentityMat(gripPos[0], gripPos[1], gripPos[2]) };
  return { G: { species, cur: curClip, root, weaponRoot, weaponRoots: [weaponRoot] }, armL, foreL, handL };
}

test('Phase 3: applyBossTwoHandGripIk engages 2H bosses, skips dual-fan gumiho and out-of-reach targets', () => {
  for (const sp of ['dokkaebi_boss', 'jeoseung_boss', 'imugi_king_boss']) {
    const { G, armL, foreL } = makeMockBossRig(sp, [0.15, 0.82, 0.30], 'attack');
    const ok = applyBossTwoHandGripIk(G, { st: 'boss:meleeSwing' }, 0.05);
    assert.equal(ok, true, `${sp} two-hand IK should engage`);
    const qMoved = Math.abs(armL.quaternion.w - 1) > 1e-4 || Math.abs(foreL.quaternion.w - 1) > 1e-4;
    assert.equal(qMoved, true, `${sp} left arm bones should rotate toward grip`);
  }

  // Dual-fan gumiho returns false
  const gumi = makeMockBossRig('gumiho_boss', [0.15, 1.1, 0.30], 'attack');
  assert.equal(applyBossTwoHandGripIk(gumi.G, {}, 0.05), false);

  // Out-of-reach target cleanly skipped without rotating arm
  const far = makeMockBossRig('jeoseung_boss', [5.0, 5.0, 5.0], 'attack');
  assert.equal(applyBossTwoHandGripIk(far.G, {}, 0.05), false);
  assert.equal(far.armL.quaternion.w, 1);
  assert.equal(far.foreL.quaternion.w, 1);
});

test('Phase 3: runtime wiring parity (?v=v719) & zero CJK in bossTaeEngine.js', () => {
  const taeSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossTaeEngine.js'), 'utf8');
  assert.equal(/[\u4E00-\u9FFF]/.test(taeSrc), false, 'zero CJK in bossTaeEngine.js');
  assert.doesNotMatch(taeSrc, /from\s+['"]three['"]/, 'bossTaeEngine.js must stay Node-testable without bare three');

  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/weapons3d.js'), 'utf8'), /weaponSlots/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8'), /bossTaeEngine\.js\?v=v719/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8'), /applyBossTwoHandGripIk/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/inkmonsters3d.js'), 'utf8'), /group\.userData\.weaponRoots\s*=/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossEngine.js'), 'utf8'), /bossTaeEngine\.js\?v=v719/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossEngine.js'), 'utf8'), /dokkaebiAttackTae\.js\?v=v719/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossMotionResolver.js'), 'utf8'), /bossTaeEngine\.js\?v=v719/);
});

test('Phase 4: all 24 BOSS_TURN_ARCHETYPE bosses resolve valid TAE specs, weapons, and 2H grip rules', () => {
  const allKeys = Object.keys(BOSS_TURN_ARCHETYPE);
  assert.equal(allKeys.length, 24);
  assert.equal(Object.keys(BOSS_TAE_SPECS).length, 24);

  for (const key of allKeys) {
    const spec = BOSS_TAE_SPECS[key];
    assert.ok(spec, `missing TAE spec for ${key}`);
    assert.equal(spec.archetype, BOSS_TURN_ARCHETYPE[key], `${key}: archetype parity mismatch`);
    for (const [mvKey, mv] of Object.entries(spec.moves)) {
      assert.ok(mv.trackEnd <= mv.hitStart, `${key}.${mvKey}: trackEnd <= hitStart`);
      assert.ok(mv.holdStart < mv.holdEnd, `${key}.${mvKey}: holdStart < holdEnd`);
      assert.ok(mv.hitStart < mv.hitEnd, `${key}.${mvKey}: hitStart < hitEnd`);
      assert.ok(mv.parryStart < mv.parryEnd, `${key}.${mvKey}: parryStart < parryEnd`);
      assert.ok(mv.rateHold < mv.rateTrack, `${key}.${mvKey}: rateHold < rateTrack`);
      assert.ok(mv.rateBurst >= mv.rateTrack * 1.5, `${key}.${mvKey}: rateBurst >= 1.5x rateTrack`);
      assert.ok(mv.lungeMaxM > 0 && mv.hitstopSec >= 0.05, `${key}.${mvKey}: lunge & hitstop valid`);
      if (key !== 'dokkaebi_boss') {
        const metaDur = MOTION_META.bossClipMarks[key][mv.clip].dur;
        assert.equal(mv.clipDur, metaDur, `${key}.${mvKey}: clipDur must match MOTION_META`);
      }
      if (mv.hitWindows) {
        assert.ok(mv.hitWindows.length >= 2, `${key}.${mvKey}: multi-hit expects >= 2 windows`);
        for (let i = 0; i < mv.hitWindows.length; i++) {
          assert.ok(mv.hitWindows[i][0] < mv.hitWindows[i][1], `${key}.${mvKey}: window ${i} ordered`);
          if (i > 0) assert.ok(mv.hitWindows[i - 1][1] < mv.hitWindows[i][0], `${key}.${mvKey}: windows separated`);
        }
      }
    }
  }

  // Curved scythe tipZ parity
  assert.equal(BOSS_TAE_SPECS.dungeon_trial_frost.weapon.tipZ, 0.74);
  assert.equal(BOSS_TAE_SPECS.dungeon_trial_poison.weapon.tipZ, 0.62);

  // Dual-slot & off-hand/bow bosses must NOT engage left-arm 2H grip IK
  for (const dualKey of ['bamboo_wailer_midboss', 'dungeon_trial_flash', 'dungeon_trial_flame', 'dungeon_trial_shadow']) {
    assert.equal(BOSS_TAE_SPECS[dualKey].weapon.dualSlot, true, `${dualKey} dualSlot`);
    assert.equal(BOSS_TAE_SPECS[dualKey].twoHandGrip, null, `${dualKey} no 2H grip`);
  }
  for (const offKey of ['bloodmoon_archer_midboss', 'dungeon_archive', 'dungeon_trial_frost']) {
    assert.equal(BOSS_TAE_SPECS[offKey].twoHandGrip, null, `${offKey} off-hand/bow no 2H grip`);
    assert.equal(applyBossTwoHandGripIk(makeMockBossRig(offKey, [0.15, 0.85, 0.30], 'attack').G, {}, 0.05), false);
  }

  // Representative single-hand heavy/polearm bosses engage 2H grip IK
  for (const gripKey of ['dungeon_furnace', 'obsidian_general_midboss', 'dungeon_trial_poison']) {
    assert.ok(BOSS_TAE_SPECS[gripKey].twoHandGrip, `${gripKey} has 2H grip`);
    const rig = makeMockBossRig(gripKey, [0.15, 0.82, 0.30], 'attack');
    assert.equal(applyBossTwoHandGripIk(rig.G, { st: 'boss:meleeSwing' }, 0.05), true, `${gripKey} IK engages`);
  }
});

test('Phase 5: all 24 bosses wire baked mocap clips (backhand/combo2/leapslam/thrust/whirlwind) into TAE, 2H IK & bossMotionResolver', () => {
  for (const key of Object.keys(BOSS_TURN_ARCHETYPE)) {
    const spec = BOSS_TAE_SPECS[key];
    for (const clip of ['attackbackhand', 'attackcombo2', 'attackleapslam', 'attackthrust']) {
      const mk = resolveBossTaeMoveKey(key, clip);
      assert.equal(spec.moves[mk].clip, clip, `${key} clip ${clip} should resolve to dedicated move`);
    }
    const swRev = resolveBossAnim({ bossGlbKey: key, state: 'sweepTele', stateT: 0.2, sweep: { tele: 0.9 }, soulCombo: 'hunterCombo3', soulBeat: 1 }, false);
    assert.equal(swRev.clip, 'attackbackhand', `${key} sweepTele rev -> attackbackhand`);
    const slP2 = resolveBossAnim({ bossGlbKey: key, state: 'slamTele', stateT: 0.2, phase: 2, slam: { tele: 1.0 } }, false);
    assert.equal(slP2.clip, 'attackleapslam', `${key} slamTele p2 -> attackleapslam`);
    const ch = resolveBossAnim({ bossGlbKey: key, state: 'telegraph', stateT: 0.2, teleDur: 0.9 }, false);
    assert.ok(ch.clip === 'attackthrust' || ch.clip === 'attackantlerrush', `${key} telegraph -> thrust/antlerrush`);
  }
  for (const gripKey of ['jeoseung_boss', 'imugi_king_boss', 'obsidian_general_midboss']) {
    for (const clip of ['attackbackhand', 'attackleapslam']) {
      const rig = makeMockBossRig(gripKey, [0.15, 0.82, 0.30], clip);
      assert.equal(applyBossTwoHandGripIk(rig.G, { st: 'boss:meleeSwing' }, 0.05), true, `${gripKey}.${clip} 2H IK`);
    }
  }
});

test('Phase 6: Dokkaebi uses live GLB clips only, PhaseRoar/ExecCollapse wired, and mocap super-armor/zanshin active', () => {
  const dokSweep2 = resolveBossAnim({ bossGlbKey: 'dokkaebi_boss', state: 'sweepTele', stateT: 0.2, soulBeat: 2, phase: 2 }, false);
  assert.equal(dokSweep2.clip, 'attackcombo2', 'dokkaebi beat>=2 sweep must use live attackcombo2 clip');
  const dokCharge = resolveBossAnim({ bossGlbKey: 'dokkaebi_boss', state: 'telegraph', stateT: 0.2, soulBeat: 1, phase: 2 }, false);
  assert.equal(dokCharge.clip, 'attackthrust', 'dokkaebi telegraph must use live attackthrust clip');

  const roarPlan = resolveBossAnim({ bossGlbKey: 'gumiho_boss', state: 'phase3Ult', stateT: 0.1 }, false);
  assert.equal(roarPlan.clip, 'phaseroar', 'phase3Ult selects phaseroar clip');
  const execPlan = resolveBossAnim({ bossGlbKey: 'jeoseung_boss', state: 'execution', _execPhase: 'draw' }, false);
  assert.equal(execPlan.clip, 'execcollapse', 'execution draw selects execcollapse clip');

  const glbSrc = fs.readFileSync(path.join(ROOT, 'v2/js/glbboss.js'), 'utf8');
  assert.match(glbSrc, /function isBossAttackClip\(/);
  assert.match(glbSrc, /isBossAttackClip\(G\.cur\)/);
  assert.match(glbSrc, /execcollapse/);
});

test('Phase 7: all 24 boss GLBs have zero dead TAE clip refs, complete 15/13 clip rosters, and full MOTION_META parity', () => {
  const glbMap = new Map();
  function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.glb')) glbMap.set(e.name.replace(/\.glb$/, ''), p);
    }
  }
  walk(path.join(ROOT, 'v2/assets/models'));
  const finale = new Set(['dokkaebi_boss', 'gumiho_boss', 'jeoseung_boss', 'imugi_king_boss']);
  const reqMeta = ['attack', 'slam', 'cast', 'attackbackhand', 'attackcombo2', 'attackleapslam', 'attackthrust', 'attackwhirlwind'];

  for (const [key, spec] of Object.entries(BOSS_TAE_SPECS)) {
    const p = glbMap.get(key);
    assert.ok(p, `${key}: GLB exists`);
    const buf = fs.readFileSync(p);
    const jlen = buf.readUInt32LE(12);
    const g = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
    const clips = (g.animations || []).map((a) => a.name.toLowerCase());
    const clipSet = new Set(clips);

    assert.ok(clips.length >= (finale.has(key) ? 15 : 13), `${key}: expected ${finale.has(key) ? 15 : 13}+ clips, got ${clips.length}`);
    if (finale.has(key)) {
      assert.ok(clipSet.has('attackwhirlwind'), `${key}: has AttackWhirlwind`);
      assert.ok(clipSet.has('phaseroar'), `${key}: has PhaseRoar`);
      assert.ok(clipSet.has('execcollapse'), `${key}: has ExecCollapse`);
    }
    for (const [mvKey, mv] of Object.entries(spec.moves)) {
      assert.ok(clipSet.has(mv.clip.toLowerCase()), `${key}.${mvKey}: clip '${mv.clip}' must exist in GLB`);
    }
    const meta = MOTION_META.bossClipMarks[key];
    for (const c of reqMeta) {
      assert.ok(meta && meta[c] && Number.isFinite(meta[c].dur) && meta[c].dur > 0, `${key}: MOTION_META has valid '${c}'`);
    }
  }
});
