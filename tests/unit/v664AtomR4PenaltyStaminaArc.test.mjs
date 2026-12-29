import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as THREE from '../../v2/vendor/three.module.min.js';
import { CFG } from '../../v2/js/modules/gameConfig.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { createCombatEngine } from '../../v2/js/modules/combatEngine.js';
import { stageOf } from '../../v2/js/modules/stages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

register('data:text/javascript,' + encodeURIComponent(
  'const THREE_URL = ' + JSON.stringify(pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href) + ';' +
  'export async function resolve(spec, ctx, next) {' +
  '  if (spec === "three") return { url: THREE_URL, shortCircuit: true };' +
  '  try { return await next(spec, ctx); } catch (e) {' +
  '    if (spec.startsWith(".") && spec.includes("?")) return next(spec.split("?")[0], ctx);' +
  '    throw e;' +
  '  }' +
  '}'
));

globalThis.window = globalThis.window || globalThis;
globalThis.window.THREE = THREE;
globalThis.document = globalThis.document || {
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {},
  createElement: () => ({
    width: 0, height: 0, style: {},
    getContext: () => new Proxy({}, {
      get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient')
        ? () => ({ addColorStop() {} })
        : (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => undefined)
    })
  })
};

const noop = () => {};
const DT = 1 / 60;

function harness(extra) {
  const judges = [];
  const S = Object.assign({
    playing: true, elapsed: 10, hp: 9999, maxHp: 9999, shake: 0, combo: 0, charge: 0,
    hero: { x: 2.5, z: 0 }, focus: { x: 0, z: 0 }, cam: { x: 0, z: 0 },
    zombies: [], spirits: [], shots: [], hazards: [], reflects: [],
    stage: stageOf(4), stageNo: 4, evo: {}, upgrades: {}, pool: ['hline', 'vline', 'vee']
  }, extra || {});
  const scene = new THREE.Scene();
  const base = {
    THREE, S, CFG, maxHp: () => S.maxHp,
    $: () => null,
    FX_COLORS: { gold: '#f2cc79' },
    save: { a11y: {} },
    audio: new Proxy({}, { get: () => noop }),
    art: { kickChar: noop, slashChar: noop, heroComboStep: () => 1, playFx: () => null },
    three: { scene, vfx3d: new Proxy({}, { get: () => noop }), lights: { burst: noop }, heroSpr: new THREE.Group() },
    inkFx: { burst: noop, ring: noop },
    bossFx: new Proxy({}, { get: () => noop }),
    telemetry: { event: noop },
    bossCfg: () => ({ patterns: ['charge'], seal: true }),
    bossTiming: () => ({ walkT: 2.6, teleT: 1.2, chargeSp: 16, chargeT: 0.4, stunT: 1.0 }),
    swordFx: () => ({ gapCharge: 0, gapDmgMul: 0, parryPoiseAdd: 0, groggyAdd: 0 }),
    gapInfo: () => ({ open: false }),
    actOf: (id) => Math.min(4, Math.floor((((id | 0) - 1) % 16) / 4) + 1),
    relicOn: () => false, gapBonus: () => 0, poiseBonus: () => 0, atkBonus: () => 0, dashDmg: () => 25,
    a11yShake: () => false, reducedMotion: () => false,
    dist: (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)),
    clampPointToArena: (x, z) => ({ x, z }), clipBound: (p) => p, placeGroup: noop,
    modeDmg: (d) => d, livingMarks: () => [], codexTreeBonuses: () => ({ dmgMul: 1 }), calcTacticalBonus: () => ({ backstab: false, dual: false, mul: 1 }),
    showJudge: (t) => judges.push(t),
    PAT_CUE: {}
  };
  const rt = new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      return noop;
    }
  });
  const be = createBossEngine(rt);
  rt.bossPoise = be.bossPoise;
  rt.bossPat = be.bossPat;
  rt.bossPhaseCheck = be.bossPhaseCheck;
  rt.refreshBossGlyphs = be.refreshBossGlyphs;
  const ce = createCombatEngine(rt);
  rt.killZombie = ce.killZombie;
  const z = { id: 'boss', isBoss: true, alive: true, x: 0, z: 0, r: 1.2, hp: 5000, maxHp: 5000, poise: 6, poiseMax: 6, state: "walk", stateT: 0, phase: 1, seq: ["hline"], seqI: 0 };
  S.boss = z;
  S.zombies.push(z);
  return { rt, S, z, be, ce, judges, scene };
}

function breakPoise(h) {
  for (let i = 0; i < 20 && h.z.state !== 'groggy'; i++) h.be.bossPoise(h.z, 1.0);
  assert.equal(h.z.state, 'groggy', 'poise break enters groggy');
}

const { createDashController } = await import('../../v2/js/modules/dashController.js');
const { computeHeroFootRingState } = await import('../../v2/js/modules/bossCombatP1.js');
const { createBossCombatVfxP2 } = await import('../../v2/js/modules/bossCombatVfxP2.js');
const { STAMINA_CFG, stepExecutionMarker, executionReady } = await import('../../v2/js/modules/soulslikeCombat.js');
const { resolveSignatureTap } = await import('../../v2/js/modules/bossAnswerRules.js');
test('v664: 헛손질을 쌓아도 패링 창과 기본 쿨타임이 변하지 않는다', () => {
  for (const bossFight of [true, false]) {
    const h = harness();
    h.rt.liveStyleRankOf = () => ({ chargeMul: 1 });
    if (!bossFight) { h.S.boss = null; h.S.zombies = []; }
    for (let i = 0; i < 4; i++) {
      h.S.parryCd = 0;
      h.S.elapsed += 0.22;
      h.ce.doParry(null);
      assert.equal(h.S.parryCd, CFG.parryFailCd);
      assert.equal(h.S.parryOkN || 0, 0);
    }
    const threat = { id: 'threat', type: 'bomber', alive: true, x: 2.5, z: 2.6, r: 0.5, hp: 100, maxHp: 100, fuse: CFG.preciseWin + 0.05 };
    h.S.zombies.push(threat);
    h.S.parryCd = 0;
    threat.x = 5.2;
    h.ce.doParry(null);
    assert.equal(h.S.parryOkN || 0, 0);
    assert.equal(h.S.parryCd, CFG.parryFailCd);

    threat.fuse = 0.28;
    h.S.parryCd = 0;
    h.S.elapsed += 0.22;
    const res = h.ce.doParry(null);
    assert.equal(h.S.parryOkN, 1);
    assert.equal(res.parry.precise, 'bomber');
  }
});

test('v664: 금빛 이른 탭을 반복해도 잠기지 않고 성공 구간에 패링한다', () => {
  const h = harness();
  h.z.state = 'dungeonGimmick';
  h.z.dg = { id: 'gate_parry_arch', answer: 'parry', dur: 2, sweetAt: 0.5 };
  for (let i = 0; i < 4; i++) {
    h.S.parryCd = 0;
    h.z.stateT = 0.1 + i * 0.1;
    const res = resolveSignatureTap(h.rt, h.z, () => true);
    assert.equal(res.result, 'early');
    assert.equal(h.S.parryCd, 0.45);
  }
  h.S.parryCd = 0;
  h.z.stateT = 1.9;
  const res = resolveSignatureTap(h.rt, h.z, () => true);
  assert.equal(res.broken, true);
});

test('v664: 0.9초 안에 3연속 대시해도 기력이 충분하면 무적이고 탈진 대시만 무적이 없다', () => {
  const h = harness();
  const target = { id: 't', alive: true, worldAnchor: true, wx: 2.5, wz: 4 };
  Object.assign(h.rt, {
    terrainDashingBlocked: () => false,
    pickSpirits: () => [target],
    curElem: () => null,
    now: () => h.S.elapsed * 1000,
    onDashPath: (from, to) => ({ to }),
    pathR: () => 0.8,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v))
  });
  const dc = createDashController(h.rt, { showJudge: noop, stampSkill: noop });
  h.S.stamina = 100;
  const start = h.S.elapsed;
  for (let i = 0; i < 3; i++) {
    h.S.dash = null;
    h.S.iframe = 0;
    const rec = dc.beginDash('hline');
    assert.ok(rec && h.S.dash);
    assert.equal(rec.exhausted, false);
    assert.ok(h.S.iframe > 0, 'dash ' + (i + 1) + ' keeps invulnerability');
    h.S.iframe = 0;
    dc.landDash(h.S.dash);
    assert.ok(h.S.iframe > 0, 'landing ' + (i + 1) + ' keeps invulnerability');
    h.S.elapsed += 0.25;
  }
  assert.ok(h.S.elapsed - start < 0.9);
  assert.equal(h.S.stamina, 22);
  h.S.dash = null;
  h.S.iframe = 0;
  const exhausted = dc.beginDash('hline');
  assert.equal(exhausted.exhausted, true);
  assert.equal(h.S.iframe, 0);
  assert.deepEqual(
    [STAMINA_CFG.max, STAMINA_CFG.dashCost, STAMINA_CFG.exhaustThreshold, STAMINA_CFG.exhaustDistMul, STAMINA_CFG.regenPerSec],
    [100, 26, 24, 0.65, 44]
  );
});

test('v664: 발밑 호는 기력을 나타내고 24 미만이면 붉으며 가득 차면 숨는다', () => {
  const group = new THREE.Group();
  const vfx = createBossCombatVfxP2(group);
  const arc = group.getObjectByName('heroStaminaArc');
  const render = (stamina) => {
    const state = computeHeroFootRingState({ playing: true, stamina, staminaMax: 100 }, false);
    vfx.syncHeroFootRing(2, 3, state, DT, true);
    return state;
  };
  render(100);
  assert.equal(arc.visible, false);
  render(60);
  assert.equal(arc.visible, true);
  assert.equal(arc.material.uniforms.uProgress.value, 0.6);
  assert.equal(arc.material.uniforms.uLow.value, 0);
  assert.equal(arc.position.x, 2);
  assert.equal(arc.position.z, 3);
  render(24);
  assert.equal(arc.material.uniforms.uLow.value, 0);
  for (const stamina of [23.9, 10, 0]) {
    assert.equal(render(stamina).low, true);
    assert.equal(arc.visible, true);
    assert.equal(arc.material.uniforms.uLow.value, 1);
  }
});

test('v664: 그로기 잠금 중 표식은 붉고 잠금 후 4.2m 안에서만 금빛이다', () => {
  const h = harness();
  h.S.hero.x = 2;
  breakPoise(h);
  const m = h.z._execMarker;
  for (const t of [0, 0.15, 0.299]) {
    h.z.stateT = t;
    stepExecutionMarker(h.rt, h.z, DT);
    assert.equal(executionReady(h.z), false);
    assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
    assert.equal(m.userData.innerMat.color.getHex(), 0xe62038);
  }
  h.z.stateT = 0.3;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xffc83c);
  assert.equal(m.userData.innerMat.color.getHex(), 0xffc83c);
  h.S.hero.x = h.z.x + 4.21;
  h.S.hero.z = h.z.z;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
  m.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.renderOrder > 900);
    assert.equal(o.material.depthTest, false);
  });
});

test('v664: 연속 대시가 3회 이상이어도 근접 일섬 피해가 줄지 않는다', () => {
  const damageAfter = (count) => {
    const h = harness();
    const target = { id: 't', alive: true, worldAnchor: true, wx: 2.5, wz: 4 };
    Object.assign(h.rt, {
      terrainDashingBlocked: () => false,
      pickSpirits: () => [target],
      curElem: () => null,
      now: () => h.S.elapsed * 1000,
      onDashPath: (from, to) => ({ to }),
      pathR: () => 0.8,
      clamp: (v, a, b) => Math.max(a, Math.min(b, v))
    });
    const dc = createDashController(h.rt, { showJudge: noop, stampSkill: noop });
    for (let i = 0; i < count; i++) {
      h.S.dash = null;
      h.S.stamina = 100;
      dc.beginDash('hline');
      dc.landDash(h.S.dash);
      h.S.elapsed += 0.2;
    }
    h.S.hero.x = 2;
    h.S.hero.z = 0;
    h.z.state = 'walk';
    const before = h.z.hp;
    h.ce.hurtZombie(h.z, 200, 'slash', { type: 'hline', targets: [], hits: [], _bossHitN: 0 });
    return before - h.z.hp;
  };
  const base = damageAfter(1);
  assert.ok(base > 0);
  for (const count of [3, 4]) assert.equal(damageAfter(count), base);
});

test('v664: 금빛 인살 표식에만 어두운 테두리가 보인다', () => {
  const h = harness();
  h.S.hero.x = 2;
  breakPoise(h);
  const m = h.z._execMarker;
  const outline = m.getObjectByName('executionMarkerOutline');
  assert.ok(outline && outline.children.length > 0);
  assert.equal(outline.visible, false);
  const meshes = () => {
    const list = [];
    m.traverse(o => { if (o.isMesh && (o.material === m.userData.outerMat || o.material === m.userData.innerMat)) list.push([o.geometry.type, o.geometry.parameters, o.scale.toArray()]); });
    return JSON.stringify(list);
  };
  const red = meshes();

  h.z.stateT = 0.3;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xffc83c);
  assert.equal(outline.visible, true);
  outline.traverse(o => {
    if (!o.isMesh) return;
    const c = o.material.color;
    assert.ok(c.r + c.g + c.b < 0.1);
    assert.ok(o.renderOrder > 900 && o.renderOrder < 1000);
    assert.ok(m.children.every(part => part === outline || part.isMesh || part.renderOrder > outline.renderOrder));
    assert.equal(o.material.depthTest, false);
  });
  assert.equal(meshes(), red);

  h.S.hero.x = h.z.x + 5;
  h.S.hero.z = h.z.z;
  stepExecutionMarker(h.rt, h.z, DT);
  assert.equal(m.userData.outerMat.color.getHex(), 0xe62038);
  assert.equal(outline.visible, false);
  assert.equal(meshes(), red);
});
