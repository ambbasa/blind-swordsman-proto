import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ISO_PROC_SWITCHES, applyHeroIsoProcLayer, applyBossIsoProcLayer } from '../../v2/js/modules/isoProcMotionLayer.js';

function makeBone(name) {
  return {
    name,
    isBone: true,
    rotation: { x: 0, y: 0, z: 0 },
    rotateX(v) { this.rotation.x += v; },
    rotateY(v) { this.rotation.y += v; },
    rotateZ(v) { this.rotation.z += v; }
  };
}

function makeRig(species = 'dokkaebi_boss', cur = 'idle') {
  const bones = [
    makeBone('mixamorigHips'),
    makeBone('mixamorigSpine1'),
    makeBone('mixamorigSpine2'),
    makeBone('mixamorigHead'),
    makeBone('mixamorigRightArm'),
    makeBone('mixamorigRightForeArm'),
    makeBone('mixamorigLeftArm'),
    makeBone('mixamorigLeftUpLeg'),
    makeBone('mixamorigRightUpLeg')
  ];
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  const mkAction = (dur = 0.8, time = 0) => ({
    time,
    getClip: () => ({ duration: dur })
  });
  return {
    G: {
      species,
      cur,
      fit: { position: { x: 0, y: 0, z: 0 } },
      root: { traverse(fn) { bones.forEach(fn); } },
      actions: {
        idle: mkAction(2.0, 0.4),
        walk: mkAction(1.0, 0.25),
        slash: mkAction(0.5, 0.1),
        slash3: mkAction(0.6, 0.08),
        attack: mkAction(1.0, 0.2),
        slam: mkAction(1.2, 0.2)
      }
    },
    byName,
    resetBones() {
      for (const b of bones) { b.rotation.x = 0; b.rotation.y = 0; b.rotation.z = 0; }
    }
  };
}

function resetSwitches() {
  ISO_PROC_SWITCHES.enabled = true;
  ISO_PROC_SWITCHES.heroIdle = true;
  ISO_PROC_SWITCHES.heroIlseom = true;
  ISO_PROC_SWITCHES.bossIdle = true;
  ISO_PROC_SWITCHES.bossRun = true;
  ISO_PROC_SWITCHES.bossAttack = true;
}

// 1. Hero Idle: combat-ready stance with hip drop, open chest, dao outside torso, zero ForeArm twist
{
  resetSwitches();
  const { G, byName, resetBones } = makeRig('hero', 'idle');
  for (let i = 0; i < 30; i++) {
    resetBones();
    applyHeroIsoProcLayer(G, { base: 'idle', burst: null, wasDash: false }, 0.033);
  }
  assert.equal(G._isoProcMetrics.mode, 'hero_idle');
  assert.ok(G._isoProcMetrics.hipDropM > 0.02, `expected idle hip drop > 0.02m, got ${G._isoProcMetrics.hipDropM}`);
  assert.ok(G._isoProcMetrics.armROutRad > 0.15, `expected weapon arm separated from torso, got ${G._isoProcMetrics.armROutRad}`);
  assert.equal(byName.mixamorigRightForeArm.rotation.x, 0, 'must never twist ForeArm');
  assert.equal(byName.mixamorigRightForeArm.rotation.y, 0, 'must never twist ForeArm');
  assert.equal(byName.mixamorigRightForeArm.rotation.z, 0, 'must never twist ForeArm');

  // Switch OFF must cleanly restore fit.position.y to 0 (idempotent A/B capture)
  ISO_PROC_SWITCHES.enabled = false;
  resetBones();
  const applied = applyHeroIsoProcLayer(G, { base: 'idle' }, 0.016);
  assert.equal(applied, false);
  assert.ok(Math.abs(G.fit.position.y) < 1e-6, `expected fit.y restored to 0 on switch OFF, got ${G.fit.position.y}`);
}

// 2. Hero Ilseom (slash3): 3-phase anticipation -> strike snap -> zanshin hold with opposite spine yaw
{
  resetSwitches();
  const { G, byName, resetBones } = makeRig('hero', 'slash3');
  // Phase 1: anticipation (u ~ 0.15)
  G.actions.slash3.time = 0.09;
  for (let i = 0; i < 15; i++) { resetBones(); applyHeroIsoProcLayer(G, { burst: 'slash' }, 0.016); }
  const coilYaw = byName.mixamorigSpine1.rotation.y;
  const coilDrop = G._isoProcMetrics.hipDropM;
  assert.equal(G._isoProcMetrics.mode, 'hero_ilseom');
  assert.ok(coilDrop > 0.06, `expected deep ilseom anticipation hip drop > 0.06m, got ${coilDrop}`);
  assert.ok(coilYaw > 0.15, `expected positive coil spine yaw, got ${coilYaw}`);

  // Phase 2: strike burst (u ~ 0.43)
  G.actions.slash3.time = 0.26;
  resetBones();
  applyHeroIsoProcLayer(G, { burst: 'slash' }, 0.016);
  const strikeYaw = byName.mixamorigSpine1.rotation.y;
  assert.ok(strikeYaw < -0.2, `expected explosive opposite strike spine yaw, got ${strikeYaw}`);

  // Phase 3: grounded zanshin hold (u ~ 0.72)
  G.actions.slash3.time = 0.43;
  resetBones();
  applyHeroIsoProcLayer(G, { burst: 'slash' }, 0.016);
  assert.ok(G._isoProcMetrics.hipDropM > 0.01, 'expected grounded zanshin hip settle');
}

// 3. Boss Idle, Run (archetype-differentiated), and Attack (windup -> active -> recover)
{
  resetSwitches();
  // Boss Idle (dokkaebi_boss = heavy)
  const { G, byName, resetBones } = makeRig('dokkaebi_boss', 'idle');
  for (let i = 0; i < 30; i++) { resetBones(); applyBossIsoProcLayer(G, {}, 0.033); }
  assert.equal(G._isoProcMetrics.mode, 'boss_idle');
  assert.ok(G._isoProcMetrics.hipDropM > 0.02);

  // Boss Run: heavy vs agile archetype differentiation
  const heavy = makeRig('dokkaebi_boss', 'walk');
  const agile = makeRig('gumiho_boss', 'walk');
  heavy.G.actions.walk.time = 0.25; // stomp peak
  agile.G.actions.walk.time = 0.25;
  for (let i = 0; i < 20; i++) {
    heavy.resetBones(); applyBossIsoProcLayer(heavy.G, {}, 0.02);
    agile.resetBones(); applyBossIsoProcLayer(agile.G, {}, 0.02);
  }
  assert.equal(heavy.G._isoProcMetrics.mode, 'boss_run');
  assert.equal(agile.G._isoProcMetrics.mode, 'boss_run');
  assert.ok(heavy.byName.mixamorigSpine1.rotation.x > agile.byName.mixamorigSpine1.rotation.x,
    'heavy boss run should lean deeper than agile boss');

  // Boss Attack: windup coil -> active snap -> recover settle
  const atk = makeRig('dokkaebi_boss', 'slam');
  for (let i = 0; i < 15; i++) {
    atk.resetBones();
    applyBossIsoProcLayer(atk.G, { bossMotion: { phase: 'windup', u: 0.7 } }, 0.016);
  }
  const windupPitch = atk.byName.mixamorigSpine1.rotation.x;
  assert.equal(atk.G._isoProcMetrics.mode, 'boss_attack');
  assert.ok(windupPitch < -0.1, `expected boss windup backward coil pitch, got ${windupPitch}`);

  atk.resetBones();
  applyBossIsoProcLayer(atk.G, { bossMotion: { phase: 'active', u: 0.5 } }, 0.016);
  const activePitch = atk.byName.mixamorigSpine1.rotation.x;
  assert.ok(activePitch > 0.2, `expected boss active forward slam pitch, got ${activePitch}`);

  atk.resetBones();
  applyBossIsoProcLayer(atk.G, { bossMotion: { phase: 'recover', u: 0.25 } }, 0.016);
  assert.ok(atk.G._isoProcMetrics.hipDropM > 0.02, 'expected heavy grounded recovery hip settle');
  assert.equal(atk.byName.mixamorigRightForeArm.rotation.x, 0, 'boss layer must never twist ForeArm');
}

// 4. Wiring check in glbhero.js & glbboss.js (must run before applyBossTwoHandGripIk)
{
  const heroSrc = fs.readFileSync('v2/js/glbhero.js', 'utf8');
  const bossSrc = fs.readFileSync('v2/js/glbboss.js', 'utf8');
  assert.ok(heroSrc.includes('applyHeroIsoProcLayer(G, H, dt)'), 'glbhero.js must invoke applyHeroIsoProcLayer');
  const iProc = bossSrc.indexOf('applyBossIsoProcLayer(G, H, dt)');
  const iIk = bossSrc.indexOf('applyBossTwoHandGripIk(G, H, dt)');
  assert.ok(iProc > 0 && iIk > iProc, 'glbboss.js must invoke applyBossIsoProcLayer BEFORE applyBossTwoHandGripIk');
}

console.log('isoProcMotionLayer.test.mjs: ALL PASSED');
