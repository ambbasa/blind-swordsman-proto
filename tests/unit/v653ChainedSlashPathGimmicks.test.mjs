/* v653: 연결 일섬 개편 + 일섬 경로 특화 보스 기믹 TOP 1~5 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHAIN_SLASH, PATH_GIMMICK_BY_ID, dashRecoveryActive, tickChainedSlash,
  notePathSegment, notePathLand, finishPathStroke, cutSigPropForPath
} from '../../v2/js/modules/bossPathGimmicks.js';
import { CHAIN_DMG_MUL, segmentDamageMultiplier } from '../../v2/js/modules/freeSlash.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function makeRt(opts = {}) {
  let t = 1000;
  const S = {
    playing: true, paused: false, dashSeq: 1, charge: 0, hero: { x: 0, z: 6 },
    zombies: [], dashQueue: [], parryOkN: 0, justDashN: 0, lastDash: null, boss: null
  };
  const log = { charge: 0, poise: [], hurt: [], judge: [] };
  const rt = {
    S, qa: { noDelay: !!opts.noDelay }, CFG: { dashRecoverySec: 0.30, landShockR: 1.6, cleaveCharge: 100 },
    now: () => t, advance: (ms) => { t += ms; },
    pathR: () => 0.9, dashDmg: () => 10,
    addCharge: (n) => { log.charge += n; S.charge += n; },
    bossPoise: (b, n) => { log.poise.push(n); b.poise = Math.max(0, (b.poise == null ? 6 : b.poise) - n); if (b.poise <= 0) b.state = 'groggy'; },
    heroHurtForce: (n, why) => { log.hurt.push({ n, why }); return true; },
    showJudge: (s) => log.judge.push(s), spawnFloater: () => {},
    hurtZombie: (z, dmg) => { z.hp -= dmg; z.hits = (z.hits || 0) + 1; },
    log
  };
  return rt;
}

function stroke(rt, segs, free = true) {
  rt.S.dashSeq = (rt.S.dashSeq || 0) + 1;
  const rec = { freeSlash: free, segs: segs.map(([a, b]) => ({ from: { x: a[0], z: a[1] }, to: { x: b[0], z: b[1] } })), freeSegTotal: segs.length };
  rt.S.lastDash = rec;
  return rec;
}

function boss(extra = {}) {
  return Object.assign({ alive: true, x: 0, z: 0, r: 1.4, hp: 1000, maxHp: 1000, poise: 6, state: 'dungeonGimmick' }, extra);
}

function dg(id, tag = null) {
  return { id, tag, dur: 3.6, needKills: tag ? 2 : 0, needBreaks: 0, done: false };
}

function prop(rt, tag, x, z, b) {
  const p = { alive: true, isSigProp: true, sigTag: tag, sigBoss: b, sigRt: rt, x, z, r: 0.75 };
  rt.S.zombies.push(p);
  return p;
}

/* ---------------- 연결 일섬 ---------------- */

test('v653 chained slash: segment damage curve is +15% per segment up to 1.60', () => {
  assert.deepEqual([...CHAIN_DMG_MUL], [1.0, 1.15, 1.30, 1.45, 1.60]);
  for (let i = 0; i < 5; i++) assert.ok(Math.abs(segmentDamageMultiplier(i) - (1 + i * CHAIN_SLASH.segDmgStep)) < 1e-9);
  assert.equal(CHAIN_SLASH.recoverySec, 0.30);
});

test('v653 chained slash: 0.30s recovery after a stroke, buffered input fires when it ends', () => {
  const rt = makeRt();
  finishPathStroke(rt);
  assert.equal(dashRecoveryActive(rt), true);
  rt.advance(200);
  assert.equal(dashRecoveryActive(rt), true);
  rt.advance(101);
  assert.equal(dashRecoveryActive(rt), false);
  const src = read('v2/js/modules/dashController.js');
  assert.match(src, /finishPathStroke\(rt\);\s*if \(!dashRecoveryActive\(rt\)\) consumeInputBuf\(\);/);
  assert.match(src, /if \(dashRecoveryActive\(rt\)\) return false;/);
  assert.match(read('v2/js/modules/strokeInput.js'), /recoveringF/);
  assert.match(read('v2/js/modules/mainLoop.js'), /tickChainedSlash\(rt, rt\.consumeDashInput\)/);
});

test('v653 chained slash: buffered stroke is consumed right after recovery ends', () => {
  const rt = makeRt();
  let consumed = 0;
  rt.S.inputQueue = { size: () => 1 };
  finishPathStroke(rt);
  tickChainedSlash(rt, () => { consumed++; });
  assert.equal(consumed, 0);
  rt.advance(310);
  tickChainedSlash(rt, () => { consumed++; });
  assert.equal(consumed, 1);
});

test('v653 chained slash: parry, just dodge and execution end clear recovery immediately', () => {
  for (const kind of ['parry', 'just', 'exec']) {
    const rt = makeRt();
    if (kind === 'exec') rt.S._execCine = { done: false };
    finishPathStroke(rt);
    assert.equal(dashRecoveryActive(rt), true, kind);
    if (kind === 'parry') rt.S.parryOkN++;
    if (kind === 'just') rt.S.justDashN++;
    if (kind === 'exec') rt.S._execCine = null;
    assert.equal(dashRecoveryActive(rt), false, kind);
  }
  const rt = makeRt({ noDelay: true });
  finishPathStroke(rt);
  assert.equal(dashRecoveryActive(rt), false);
});

test('v653 chained slash: +4 charge per linked segment and 3+ segment finish bonus', () => {
  const rt = makeRt();
  const foe = { alive: true, x: 1, z: 0, r: 0.5, hp: 100 };
  rt.S.zombies.push(foe);
  rt.S.lastDash = { freeSlash: true, freeSegTotal: 3, segs: [{}, {}, {}] };
  notePathSegment(rt, { target: { freeSlash: true, freeSegIdx: 0 }, to: { x: 0, z: 0 } });
  assert.equal(rt.log.charge, 0);
  notePathSegment(rt, { target: { freeSlash: true, freeSegIdx: 1 }, to: { x: 0, z: 0 } });
  notePathSegment(rt, { target: { freeSlash: true, freeSegIdx: 2 }, to: { x: 0, z: 0 } });
  assert.equal(rt.log.charge, 8);
  rt.S.dashQueue = [];
  notePathLand(rt, { to: { x: 0, z: 0 } });
  assert.equal(foe.hits, 1);
  assert.ok(rt.log.judge.some((j) => j.includes('3연결')));

  const rt2 = makeRt();
  const foe2 = { alive: true, x: 1, z: 0, r: 0.5, hp: 100 };
  rt2.S.zombies.push(foe2);
  rt2.S.lastDash = { freeSlash: true, freeSegTotal: 2, segs: [{}, {}] };
  notePathLand(rt2, { to: { x: 0, z: 0 } });
  assert.equal(foe2.hits || 0, 0);
});

/* ---------------- 배치 ---------------- */

test('v653 path gimmicks: TOP 1~5 mapping covers the planned bosses', () => {
  const m = PATH_GIMMICK_BY_ID;
  for (const id of ['ash_brazier_gimmick', 'bamboo_wailing_culm', 'obsidian_chain_bulwark', 'centipedeVenomRing', 'frostPrismCage']) assert.equal(m[id], 'single_stroke_link', id);
  for (const id of ['baguaMirror', 'gate_parry_arch', 'blood_altar_ward']) assert.equal(m[id], 'flank_bend_pierce', id);
  for (const id of ['oblivion_memory_lantern', 'archive_seal_ring']) assert.equal(m[id], 'ordered_rune_chain', id);
  for (const id of ['vermilionWheel', 'warden_whetstone_clash']) assert.equal(m[id], 'cross_cut_core', id);
  for (const id of ['frost_censer_gimmick', 'goldVaultRain']) assert.equal(m[id], 'orb_billiard_line', id);
  const src = read('v2/js/modules/bossPathGimmicks.js');
  assert.match(src, /b\.state === 'shuffle'/);
  assert.match(src, /b\.state === 'crossSlash'/);
  assert.match(src, /b\.state === 'soulOrbs'/);
});

/* ---------------- TOP 1 ---------------- */

function setupLink() {
  const rt = makeRt();
  const b = boss();
  b.dg = dg('ash_brazier_gimmick', 'sig_ash');
  rt.S.boss = b;
  const p1 = prop(rt, 'sig_ash', -3, -2, b);
  const p2 = prop(rt, 'sig_ash', 3, -2, b);
  tickChainedSlash(rt);
  return { rt, b, p1, p2 };
}

test('v653 TOP1 single stroke link: one bent stroke cutting both props succeeds', () => {
  const { rt, b, p1, p2 } = setupLink();
  assert.equal(b.pathG.kind, 'single_stroke_link');
  const rec = stroke(rt, [[[0, 6], [-3, -2]], [[-3, -2], [3, -2]]]);
  cutSigPropForPath(p1, rec);
  cutSigPropForPath(p2, rec);
  assert.equal(p1.alive, true);
  finishPathStroke(rt);
  assert.equal(b.dg, null);
  assert.equal(b.state, 'groggy');
  assert.ok(rt.log.poise.includes(3) || b.poise === 0);
  assert.ok(rt.log.charge >= 30);
});

test('v653 TOP1 single stroke link: single slash on one prop fails and respawns after 0.6s', () => {
  const { rt, b, p1 } = setupLink();
  const rec = stroke(rt, [[[0, 6], [-3, -2]]]);
  cutSigPropForPath(p1, rec);
  finishPathStroke(rt);
  assert.ok(b.dg);
  assert.equal(p1.pathCut, true);
  assert.ok(rt.log.judge.some((j) => j.includes('한 획으로 동시 절단')));
  rt.advance(300);
  tickChainedSlash(rt);
  assert.equal(p1.pathCut, true);
  rt.advance(350);
  tickChainedSlash(rt);
  assert.equal(p1.pathCut, false);
});

test('v653 TOP1 single stroke link: straight single segment through both props does not count', () => {
  const { rt, b, p1, p2 } = setupLink();
  const rec = stroke(rt, [[[-6, -2], [6, -2]]]);
  cutSigPropForPath(p1, rec);
  cutSigPropForPath(p2, rec);
  finishPathStroke(rt);
  assert.ok(b.dg);
});

/* ---------------- TOP 2 ---------------- */

function setupFlank() {
  const rt = makeRt();
  const b = boss();
  b.dg = dg('baguaMirror');
  rt.S.boss = b;
  tickChainedSlash(rt);
  return { rt, b };
}

test('v653 TOP2 flank bend: bent stroke reaching the rear weak point succeeds', () => {
  const { rt, b } = setupFlank();
  assert.equal(b.pathG.kind, 'flank_bend_pierce');
  const rec = stroke(rt, [[[0, 6], [4, -5]], [[4, -5], [0, 0]]]);
  notePathSegment(rt, { from: { x: 4, z: -5 }, raw: { x: 0, z: 0 }, to: { x: 0, z: 0 }, target: { freeSlash: true, freeSegIdx: 1 } });
  finishPathStroke(rt);
  assert.equal(b.dg, null);
  assert.equal(b.hp, 920);
  assert.ok(rt.log.poise.includes(3.2));
  assert.equal(b.state, 'stun');
  assert.equal(b.stunT, 1.8);
  assert.ok(rec.freeSlash);
});

test('v653 TOP2 flank bend: straight frontal entry bounces off the shield', () => {
  const { rt, b } = setupFlank();
  stroke(rt, [[[0, 6], [0, -3]]]);
  rt.S.dashQueue = [{}];
  notePathSegment(rt, { from: { x: 0, z: 6 }, raw: { x: 0, z: -3 }, to: { x: 0, z: -3 }, target: { freeSlash: true, freeSegIdx: 0 } });
  assert.equal(rt.log.hurt.length, 1);
  assert.equal(rt.S.dashQueue.length, 0);
  finishPathStroke(rt);
  assert.ok(b.dg);
  assert.equal(b.hp, 1000);
});

test('v653 TOP2 flank bend: single straight stroke from behind is not enough', () => {
  const { rt, b } = setupFlank();
  rt.S.hero = { x: 0, z: -6 };
  stroke(rt, [[[0, -6], [0, 0]]]);
  notePathSegment(rt, { from: { x: 0, z: -6 }, raw: { x: 0, z: 0 }, to: { x: 0, z: 0 }, target: { freeSlash: true, freeSegIdx: 0 } });
  finishPathStroke(rt);
  assert.ok(b.dg);
});

/* ---------------- TOP 3 ---------------- */

function setupOrdered() {
  const rt = makeRt();
  const b = boss();
  b.dg = dg('oblivion_memory_lantern');
  rt.S.boss = b;
  tickChainedSlash(rt);
  return { rt, b, n: b.pathG.nodes };
}

function through(points, start) {
  const segs = [];
  let cur = start;
  for (const p of points) { segs.push([[cur.x, cur.z], [p.x, p.z]]); cur = p; }
  return segs;
}

test('v653 TOP3 ordered rune chain: 1-2-3 in one bent stroke succeeds', () => {
  const { rt, b, n } = setupOrdered();
  stroke(rt, through(n, rt.S.hero));
  finishPathStroke(rt);
  assert.equal(b.dg, null);
  assert.equal(b.state, 'groggy');
  assert.ok(rt.log.charge >= 35);
});

test('v653 TOP3 ordered rune chain: reverse order fails with backlash', () => {
  const { rt, b, n } = setupOrdered();
  stroke(rt, through([n[2], n[1], n[0]], rt.S.hero));
  finishPathStroke(rt);
  assert.ok(b.dg);
  assert.equal(rt.log.hurt.length, 1);
});

test('v653 TOP3 ordered rune chain: missing node or split single strokes fail', () => {
  const a = setupOrdered();
  stroke(a.rt, through([a.n[0], a.n[2]], a.rt.S.hero));
  finishPathStroke(a.rt);
  assert.ok(a.b.dg);

  const c = setupOrdered();
  stroke(c.rt, through([c.n[0]], c.rt.S.hero), true);
  finishPathStroke(c.rt);
  stroke(c.rt, through([c.n[1], c.n[2]], { x: c.n[1].x * 1.8, z: c.n[1].z * 1.8 }));
  finishPathStroke(c.rt);
  assert.ok(c.b.dg);
});

/* ---------------- TOP 4 ---------------- */

function setupCross() {
  const rt = makeRt();
  const b = boss();
  b.dg = dg('vermilionWheel');
  rt.S.boss = b;
  tickChainedSlash(rt);
  return { rt, b };
}

test('v653 TOP4 cross cut: two crossing segments through the core (>=45 degrees) cancel the pattern', () => {
  const { rt, b } = setupCross();
  stroke(rt, [[[-4, -4], [4, 4]], [[4, 4], [4, -4]], [[4, -4], [-4, 4]]].slice(0, 2).concat([[[4, -4], [-4, 4]]]));
  finishPathStroke(rt);
  assert.equal(b.dg, null);
  assert.ok(rt.log.poise.includes(3.0));
  assert.equal(b.stunT, 1.6);
});

test('v653 TOP4 cross cut: shallow angle or single pass fails', () => {
  const a = setupCross();
  stroke(a.rt, [[[-5, -1], [5, 1]], [[5, 1], [-5, 0.2]]]);
  finishPathStroke(a.rt);
  assert.ok(a.b.dg);
  assert.ok(a.rt.log.judge.some((j) => j.includes('사잇각')));

  const c = setupCross();
  stroke(c.rt, [[[-5, 0], [5, 0]]]);
  finishPathStroke(c.rt);
  assert.ok(c.b.dg);
});

/* ---------------- TOP 5 ---------------- */

function setupBilliard() {
  const rt = makeRt();
  const b = boss();
  b.dg = dg('goldVaultRain');
  rt.S.boss = b;
  tickChainedSlash(rt);
  return { rt, b, o: b.pathG.orbs };
}

test('v653 TOP5 billiard: orb then boss in one stroke hits for 4% and poise', () => {
  const { rt, b, o } = setupBilliard();
  const far = { x: o[0].x * 1.6, z: o[0].z * 1.6 };
  stroke(rt, [[[far.x, far.z], [o[0].x, o[0].z]], [[o[0].x, o[0].z], [0, 0]]]);
  finishPathStroke(rt);
  assert.equal(b.hp, 960);
  assert.ok(rt.log.poise.includes(1.5));
});

test('v653 TOP5 billiard: two orbs before the boss cause immediate groggy', () => {
  const { rt, b, o } = setupBilliard();
  stroke(rt, [[[o[0].x * 1.5, o[0].z * 1.5], [o[0].x, o[0].z]], [[o[0].x, o[0].z], [o[1].x, o[1].z]], [[o[1].x, o[1].z], [0, 0]]]);
  finishPathStroke(rt);
  assert.equal(b.hp, 920);
  assert.equal(b.state, 'groggy');
});

test('v653 TOP5 billiard: boss first then orb, or orb without boss, does nothing', () => {
  const a = setupBilliard();
  stroke(a.rt, [[[0, 6], [0, 0]], [[0, 0], [a.o[0].x, a.o[0].z]]]);
  finishPathStroke(a.rt);
  assert.equal(a.b.hp, 1000);

  const c = setupBilliard();
  stroke(c.rt, [[[c.o[0].x * 1.5, c.o[0].z * 1.5], [c.o[0].x, c.o[0].z]]]);
  finishPathStroke(c.rt);
  assert.equal(c.b.hp, 1000);
});
