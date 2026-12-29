/* v657 Atom 3: 보스 평타 전진 스텝 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_ATTACK_STEP, easeOutStep, bossAttackStepDist, bossAttackStepWindow, stepBossAttackStep } from '../../v2/js/modules/bossAttackStep.js';
import { BOSS_TURN_ARCHETYPE, stepBossFacing, bossTurnRateDeg } from '../../v2/js/modules/bossTurnRate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DT = 1 / 60;
const ARENA_R = 14;
const KEY = { heavy: 'gate_wraith_midboss', duelist: 'bamboo_wailer_midboss', caster: 'frost_monk_midboss', beast: 'bone_ferryman_midboss' };

function mkRt(hero, extra = {}) {
  return Object.assign({
    S: { hero: hero, zombies: extra.zombies || [] },
    clipBound: (p) => ({ x: p.x, z: p.z }),
    clampPointToArena: (x, z, m) => { const d = Math.hypot(x, z), R = ARENA_R - (m || 0); return d > R ? { x: x / d * R, z: z / d * R } : { x: x, z: z }; }
  }, extra.rt || {});
}
function mkBoss(arch, o = {}) {
  const m = Object.assign({ aimA: 0, tell: 0.42, dur: 0.86, hit: false, ranged: null, range: 5.8, halfArc: 1.45 }, o.melee || {});
  const z = Object.assign({ isBoss: true, alive: true, hp: 100, x: 0, z: 0, r: 1.25, state: 'melee', stateT: 0, faceAng: 0, melee: m, obj: { userData: { bossGlbKey: KEY[arch] } } }, o);
  z.melee = m;
  return z;
}
/* 엔진처럼 stateT 를 먼저 올리고 스텝을 호출한다 */
function runMelee(rt, z, frames, each) {
  const trace = [];
  for (let i = 0; i < frames; i++) {
    z.stateT += DT;
    if (z.state === 'melee' && z.melee && !z.melee.hit && z.stateT >= z.melee.tell) z.melee.hit = true;
    stepBossAttackStep(rt, z);
    if (each) each(i, z);
    trace.push({ t: z.stateT, x: z.x, z: z.z, face: z.faceAng });
    if (z.state === 'melee' && z.melee && z.stateT >= z.melee.dur) { z.melee = null; z.state = 'walk'; z.stateT = 0; }
  }
  return trace;
}

test('v657 4대 아키타입 평타 전진 스텝: 거리 > 0, 기획서 §3.1 값(중갑 1.8·검객 1.4·술사 0.6·괴수 2.2)', () => {
  assert.deepEqual([BOSS_ATTACK_STEP.heavy.dist, BOSS_ATTACK_STEP.duelist.dist, BOSS_ATTACK_STEP.caster.dist, BOSS_ATTACK_STEP.beast.dist], [1.8, 1.4, 0.6, 2.2]);
  for (const id of Object.keys(BOSS_TURN_ARCHETYPE)) {
    const d = bossAttackStepDist({ obj: { userData: { bossGlbKey: id } } });
    assert.ok(d > 0, id);
  }
  for (const arch of Object.keys(KEY)) {
    const hero = { x: 6.5, z: 0 }; /* 멀리 두어 거리 상한이 걸리지 않게 */
    const rt = mkRt(hero);
    const z = mkBoss(arch);
    runMelee(rt, z, 30);
    const moved = Math.hypot(z.x, z.z);
    assert.ok(Math.abs(moved - BOSS_ATTACK_STEP[arch].dist) < 0.02, arch + ' moved ' + moved);
    assert.ok(Math.abs(z.z) < 1e-9);
  }
});

test('v657 스텝 구간은 스윙 시작(tell-0.22)~타격(tell), ease-out 으로 초반이 빠르고 끝에서 감속, 타격 시점에 완료', () => {
  const w = bossAttackStepWindow({ tell: 0.42 });
  assert.ok(Math.abs(w.start - 0.2) < 1e-9 && Math.abs(w.end - 0.42) < 1e-9);
  assert.ok(easeOutStep(0.25) > 0.25 && easeOutStep(0.5) > 0.5);
  const rt = mkRt({ x: 6.5, z: 0 });
  const z = mkBoss('heavy');
  const tr = runMelee(rt, z, 30);
  const before = tr.filter((s) => s.t < 0.2 - 1e-9).every((s) => s.x === 0);
  assert.ok(before, '스윙 전에는 이동 없음');
  const atHit = tr.find((s) => s.t >= 0.42 - 1e-9);
  assert.ok(Math.abs(atHit.x - 1.8) < 0.02, 'hit x=' + atHit.x);
  const after = tr[tr.length - 1];
  assert.ok(Math.abs(after.x - atHit.x) < 1e-9, '타격 후 추가 이동 없음');
  const d1 = tr.find((s) => s.t >= 0.27).x, d2 = atHit.x - tr.find((s) => s.t >= 0.35).x;
  assert.ok(d1 > d2, 'ease-out');
});

test('v657 거리 상한: 플레이어까지 거리 − 보스 반경 − 0.6m (기존 소울 리듬 규칙), 앞쪽 플레이어와 겹치지 않음', () => {
  const hero = { x: 3.0, z: 0 };
  const rt = mkRt(hero);
  const z = mkBoss('beast');
  runMelee(rt, z, 30);
  assert.ok(z.x <= 3.0 - 1.25 - 0.6 + 1e-6, 'x=' + z.x);
  assert.ok(hero.x - z.x >= Math.max(1.2, 1.25 + 0.65) - 1e-6);
});

test('v657 스텝 중 플레이어가 옆·뒤로 빠져도 잠긴 faceAng 방향으로만 직진 (Atom 2 스윙 회전 잠금 유지)', () => {
  const hero = { x: 5.0, z: 0 };
  const rt = mkRt(hero);
  const z = mkBoss('duelist', { faceAng: 0.3, melee: { aimA: 0.3 } });
  const f0 = z.faceAng;
  let maxTurn = 0;
  runMelee(rt, z, 30, (i) => {
    if (z.stateT > 0.2) { hero.x = -4; hero.z = 3; } /* 플레이어가 보스 뒤로 회피 */
    const want = Math.atan2(hero.z - z.z, hero.x - z.x);
    if (z.state === 'melee') stepBossFacing(z, z.melee && !z.melee.hit ? z.melee.aimA : want, DT);
    if (z.state === 'melee' && z.stateT >= 0.2 && z.stateT <= 0.86) maxTurn = Math.max(maxTurn, Math.abs(z.faceAng - f0));
  });
  const dir = Math.atan2(z.z, z.x);
  assert.ok(Math.abs(dir - f0) < 1e-6, 'move dir ' + dir);
  assert.ok(maxTurn < 1e-9, 'swing turn ' + maxTurn);
  assert.ok(Math.abs(Math.hypot(z.x, z.z) - 1.4) < 0.02);
});

test('v657 아레나 경계·기둥 클램프: 경계 밖 이탈 0', () => {
  const rt = mkRt({ x: 13, z: 0 });
  const z = mkBoss('beast', { x: 12.2, z: 0 });
  runMelee(rt, z, 30);
  assert.ok(Math.hypot(z.x, z.z) <= ARENA_R - 1.2 + 1e-6, 'r=' + Math.hypot(z.x, z.z));
  const pillar = { alive: true, isPillar: true, x: 2.2, z: 0, r: 0.8 };
  const rt2 = mkRt({ x: 6.5, z: 0 }, { zombies: [pillar] });
  const z2 = mkBoss('beast');
  runMelee(rt2, z2, 30);
  assert.ok(Math.hypot(z2.x - pillar.x, z2.z) >= 0.8 + 1.25 - 1e-6, 'pillar overlap');
});

test('v657 stun·groggy·사망·패링으로 끊긴 평타는 전진 스텝 즉시 취소', () => {
  for (const kind of ['stun', 'groggy', 'dead', 'parry']) {
    const rt = mkRt({ x: 6.5, z: 0 });
    const z = mkBoss('heavy');
    let atCancel = null;
    runMelee(rt, z, 30, () => {
      if (atCancel == null && z.stateT >= 0.27) {
        if (kind === 'stun') z.stun = 0.5;
        if (kind === 'groggy') z.state = 'groggy';
        if (kind === 'dead') z.alive = false;
        if (kind === 'parry') z.melee.hit = true;
        atCancel = z.x;
      }
    });
    assert.ok(atCancel > 0.05, kind + ' stepped before cancel');
    if (kind !== 'groggy') assert.ok(Math.abs(z.x - atCancel) < 1e-9, kind + ' moved after cancel ' + z.x + ' vs ' + atCancel);
  }
  const rt = mkRt({ x: 6.5, z: 0 });
  const z = mkBoss('heavy');
  z.stun = 0.4;
  runMelee(rt, z, 30);
  assert.equal(z.x, 0);
});

test('v657 자체 이동 패턴·원거리 평타에는 적용하지 않음 (이중 이동 방지)', () => {
  for (const st of ['charge', 'telegraph', 'sweepTele', 'slamTele', 'dungeonGimmick', 'walk', 'recover']) {
    const rt = mkRt({ x: 6.5, z: 0 });
    const z = mkBoss('beast', { state: st });
    for (let i = 0; i < 30; i++) { z.stateT += DT; stepBossAttackStep(rt, z); }
    assert.equal(z.x, 0, st);
  }
  const rt = mkRt({ x: 6.5, z: 0 });
  const ranged = mkBoss('caster', { melee: { ranged: { tell: 0.5 } } });
  runMelee(rt, ranged, 30);
  assert.equal(ranged.x, 0, 'ranged');
  const g = mkBoss('duelist'); g._glide = { t: 0 };
  runMelee(rt, g, 30);
  assert.equal(g.x, 0, 'glide');
  const eng = read('v2/js/modules/bossEngine.js');
  assert.match(eng, /stepBossAttackStep\(rt, z\); \/\* v657 Atom 3/);
  assert.equal(bossTurnRateDeg({ state: 'charge', obj: { userData: { bossGlbKey: KEY.heavy } } }), 0);
});

test('v657 cache version is pinned', () => {
  assert.match(read('v2/sw.js'), /siman-v668/);
});
