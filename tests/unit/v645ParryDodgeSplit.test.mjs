// v646 Phase 2: 금빛 패링 · 붉은색 회피 · 옥빛 기믹 분리 + 시그니처 저스트 회피 (실행 기반)
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_SIGNATURE_SPECS } from '../../v2/js/modules/bossSignatureData.js';
import {
  startDungeonGimmick, stepDungeonGimmick, breakDungeonGimmick, buildDungeonGimmickBanner,
  DUNGEON_GIMMICK_IDS, GIMMICK_META
} from '../../v2/js/modules/dungeonBossGimmicks.js';
import {
  resolveSignatureTap, resolveSignatureDash, answerOfSkill, goldParryWindow,
  signatureHitTimes, signatureJustDodgeRem, ANSWER_RULES, ringHexForAnswer
} from '../../v2/js/modules/bossAnswerRules.js';
import { evaluateBossJustDash } from '../../v2/js/modules/bossCombatP1.js';

function mk() {
  const judges = [];
  const rt = {
    S: { hero: { x: 3, z: 0 }, spirits: [], charge: 0, combo: 0, parryCd: 0, elapsed: 0 },
    clipBound: (p) => p,
    showJudge: (t) => judges.push(t),
    judges
  };
  const z = { x: 0, z: 0, r: 1.2, hp: 3000, maxHp: 3000, teleMul: 1, state: 'walk', stateT: 0, alive: true, combatT: 0 };
  const helpers = {
    bossCue: (zz, c) => { zz.cue = { c, t: 0 }; },
    spawnZoneSpirit: () => null,
    clearZoneSpirits: () => {},
    spawnShot: () => {},
    bossPoise: () => {},
    applyVulnStack: () => {},
    heroHurt: () => {},
    heroHurtForce: () => {}
  };
  return { rt, z, helpers };
}

function start(id) {
  const m = mk();
  assert.equal(startDungeonGimmick(m.rt, m.z, id, m.helpers), true, id);
  m.breakFn = (reason) => breakDungeonGimmick(m.rt, m.z, m.helpers, reason);
  return m;
}

function advanceTo(m, t) {
  // 실제 스텝 함수로 시간을 진행 (프레임 1/60)
  const dt = 1 / 60;
  while (m.z.state === 'dungeonGimmick' && (m.z.stateT || 0) < t - 1e-9) {
    m.z.stateT += dt;
    stepDungeonGimmick(m.rt, m.z, dt, m.helpers);
  }
}

const GOLD = 'gate_parry_arch';
const RED = 'gate_bar_cleave';
const JADE = 'ash_brazier_gimmick';

test('금빛 시그니처: 타격 직전 0.30초 안에서 탭 패링 성공', () => {
  const m = start(GOLD);
  const dur = m.z.dg.dur;
  advanceTo(m, dur - 0.15);
  assert.equal(m.z.state, 'dungeonGimmick');
  assert.equal(m.z.dg.sweetOpen, true);
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.ok(res.result === 'parry' || res.result === 'justParry', res.result);
  assert.equal(res.broken, true);
  assert.equal(m.z.state, 'stun');
});

test('금빛 시그니처: 반격 창은 열렸지만 0.30초 성공 구간 전의 탭은 실패 + 패링 쿨 0.45초', () => {
  const m = start(GOLD);
  const dur = m.z.dg.dur;
  const w = goldParryWindow(m.z.dg);
  assert.ok(Math.abs((w.strike - w.start) - 0.30) < 1e-9, 'success window is 0.30s');
  assert.ok(dur - m.z.dg.sweetAt > 0.7, 'old window was long');
  advanceTo(m, m.z.dg.sweetAt + 0.1);
  assert.equal(m.z.dg.sweetOpen, true);
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(res.broken, false);
  assert.equal(res.result, 'early');
  assert.equal(m.z.state, 'dungeonGimmick');
  assert.equal(m.rt.S.parryCd, 0.45);
});

test('금빛 시그니처: 준비 동작 중 조기 탭 2회면 성공 구간에서도 패링 불가(연타 방지)', () => {
  const m = start(GOLD);
  const dur = m.z.dg.dur;
  m.z.stateT = 0.3;
  const a = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(a.result, 'early');
  m.rt.S.parryCd = 0;
  m.z.stateT = 0.6;
  const b = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(b.result, 'spamLock');
  assert.equal(m.z.dg.parryLocked, true);
  m.rt.S.parryCd = 0;
  advanceTo(m, dur - 0.12);
  const c = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(c.result, 'locked');
  assert.equal(c.broken, false);
  assert.equal(m.z.state, 'dungeonGimmick');
  assert.ok(m.rt.judges.some((j) => j.includes('연타')));
});

test('금빛 시그니처: 패링 쿨 중 탭은 성공 구간이어도 파훼하지 못함(쿨 우회 차단)', () => {
  const m = start(GOLD);
  advanceTo(m, m.z.dg.dur - 0.1);
  m.rt.S.parryCd = 0.3;
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(res.result, 'cooling');
  assert.equal(m.z.state, 'dungeonGimmick');
});

test('붉은색 시그니처: 반격 창에서 탭해도 패링 불가(가드 브레이크), 쿨 0.45초', () => {
  const m = start(RED);
  advanceTo(m, m.z.dg.sweetAt + 0.05);
  assert.equal(m.z.dg.sweetOpen, true);
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(res.broken, false);
  assert.equal(res.result, 'guardBreak');
  assert.equal(m.z.state, 'dungeonGimmick');
  assert.equal(m.rt.S.parryCd, 0.45);
  assert.ok(m.rt.judges.includes('가드 불가 — 회피!'));
});

test('붉은색 시그니처: 일섬이 반격 창 안에서 자동 파훼하지 않음', () => {
  const m = start(RED);
  advanceTo(m, m.z.dg.sweetAt + 0.05);
  const res = resolveSignatureDash(m.rt, m.z, m.breakFn);
  assert.equal(res.broken, false);
  assert.equal(m.z.state, 'dungeonGimmick');
  const g = start(GOLD);
  advanceTo(g, g.z.dg.dur - 0.1);
  resolveSignatureDash(g.rt, g.z, g.breakFn);
  assert.equal(g.z.state, 'dungeonGimmick', 'gold window is tap-only');
});

test('붉은색 시그니처: 타격 직전 0.22초 일섬이면 저스트 회피 성립, 이르면 불성립', () => {
  const m = start(RED);
  const hits = signatureHitTimes(m.z);
  assert.ok(hits.length >= 1);
  const hit = hits[0];
  m.z.stateT = hit - 0.12;
  assert.ok(signatureJustDodgeRem(m.z) <= 0.22);
  const from = { x: 3, z: 0 }, to = { x: -3, z: 0.5 };
  const jd = evaluateBossJustDash(m.z, m.rt.S.hero, from, to, { pathR: 1.1 });
  assert.ok(jd && jd.triggered, 'just dodge triggers in red signature');
  assert.equal(jd.iframe, 0.25);
  assert.equal(jd.poiseDmg, 1.6);
  m.z.stateT = hit - 0.6;
  assert.equal(evaluateBossJustDash(m.z, m.rt.S.hero, from, to, { pathR: 1.1 }), null, 'too early');
});

test('금빛·옥빛 시그니처 상태에서는 저스트 회피 판정을 열지 않음(대응은 패링/기믹)', () => {
  for (const id of [GOLD, JADE]) {
    const m = start(id);
    m.z.stateT = (m.z.dg.dur || 2) - 0.1;
    assert.equal(signatureJustDodgeRem(m.z), null, id);
    assert.equal(evaluateBossJustDash(m.z, m.rt.S.hero, { x: 3, z: 0 }, { x: -3, z: 0 }, { pathR: 1.1 }), null, id);
  }
});

test('옥빛 시그니처: 기믹 대응으로 분류되고 탭으로 파훼되지 않음', () => {
  const m = start(JADE);
  assert.equal(answerOfSkill(JADE), 'gimmick');
  assert.equal(m.z.dg.answer, 'gimmick');
  m.z.dg.sweetOpen = true;
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(res.broken, false);
  assert.equal(res.result, 'gimmickOnly');
  assert.equal(m.z.state, 'dungeonGimmick');
  const b = buildDungeonGimmickBanner(m.z);
  assert.equal(b.answer, 'gimmick');
  assert.equal(b.mode, 'gimmick');
});

test('옥빛 비경 기믹 baguaMirror: 반격 창이 열려도 탭 파훼 불가', () => {
  const m = start('baguaMirror');
  advanceTo(m, m.z.dg.sweetAt + 0.1);
  const res = resolveSignatureTap(m.rt, m.z, m.breakFn);
  assert.equal(res.broken, false);
  assert.notEqual(m.z.state, 'stun');
});

test('시그니처 72종 + 비경 기믹 8종: cue·answer·배너 모드·창 링 색이 규칙과 일치', () => {
  const ids = Object.keys(BOSS_SIGNATURE_SPECS);
  assert.equal(ids.length, 72);
  const cueCount = { red: 0, gold: 0, jade: 0 };
  const expectMode = { parry: 'parry', evade: 'dodge', gimmick: 'gimmick' };
  for (const id of ids.concat(DUNGEON_GIMMICK_IDS)) {
    const spec = BOSS_SIGNATURE_SPECS[id];
    const cue = spec ? spec.cue : GIMMICK_META[id].cue;
    if (spec) cueCount[cue]++;
    const answer = answerOfSkill(id);
    if (cue === 'red') assert.equal(answer, 'evade', id);
    if (cue === 'jade') assert.equal(answer, 'gimmick', id);
    if (cue === 'gold') assert.equal(answer, 'parry', id);
    const cueOfAnswer = { parry: 'gold', evade: 'red', gimmick: 'jade' };
    assert.equal(cue, cueOfAnswer[answer], id + ' 예고색 == 대응 유형 1:1');
    if (spec) assert.equal(spec.answer, answer, id + ' data answer');
    const m = start(id);
    assert.equal(m.z.dg.answer, answer, id + ' runtime answer');
    assert.equal(m.z.cue.c, cue, id + ' cue color');
    m.z.dg.sweetOpen = true;
    m.z.stateT = answer === 'parry' ? m.z.dg.dur - 0.1 : (m.z.dg.sweetAt || 0.5);
    const b = buildDungeonGimmickBanner(m.z);
    assert.equal(b.answer, answer, id + ' banner answer');
    assert.equal(b.mode, expectMode[answer], id + ' banner mode ' + b.mode);
    assert.ok(!/탭 패링·일섬 파훼/.test(b.hint), id + ' legacy universal hint');
    if (answer === 'evade') assert.ok(!/패링!/.test(b.hint) || /가드 불가/.test(b.hint), id);
    if (answer === 'parry' && m.z.dg.sweetAt > 0) assert.equal(b.hint, '지금 탭 패링!', id);
    if (answer === 'evade' && m.z.dg.sweetAt > 0) assert.equal(b.hint, ANSWER_RULES.openHint.evade, id);
  }
  assert.deepEqual(cueCount, { red: 56, gold: 5, jade: 11 });
  assert.equal(ringHexForAnswer('parry'), 0xffe076);
  assert.equal(ringHexForAnswer('evade'), 0xff3b30);
  assert.equal(ringHexForAnswer('gimmick'), 0x52e8c8);
});

test('전수: 붉은색·옥빛 반격 창에서 탭 파훼 0건, 금빛 성공 구간 밖 탭 파훼 0건', () => {
  let redJadeBreaks = 0, goldOutside = 0, goldInside = 0, redJust = 0, redChecked = 0;
  for (const id of Object.keys(BOSS_SIGNATURE_SPECS).concat(DUNGEON_GIMMICK_IDS)) {
    const answer = answerOfSkill(id);
    const m = start(id);
    const dur = m.z.dg.dur;
    if (answer !== 'parry') {
      for (const f of [0.2, 0.5, 0.75, 0.9]) {
        const mm = start(id);
        advanceTo(mm, dur * f);
        if (mm.z.state !== 'dungeonGimmick') continue;
        const r = resolveSignatureTap(mm.rt, mm.z, mm.breakFn);
        if (r && r.broken) redJadeBreaks++;
      }
    } else {
      const out = start(id);
      advanceTo(out, out.z.dg.sweetAt + 0.05);
      if (out.z.state === 'dungeonGimmick' && out.z.stateT < goldParryWindow(out.z.dg).start) {
        const r = resolveSignatureTap(out.rt, out.z, out.breakFn);
        if (r.broken) goldOutside++;
      }
      const inn = start(id);
      advanceTo(inn, dur - 0.1);
      if (inn.z.state === 'dungeonGimmick') {
        const r = resolveSignatureTap(inn.rt, inn.z, inn.breakFn);
        if (r.broken) goldInside++;
      }
    }
    if (answer === 'evade') {
      const mm = start(id);
      const hit = signatureHitTimes(mm.z)[0];
      mm.z.stateT = Math.max(0, hit - 0.1);
      redChecked++;
      const jd = evaluateBossJustDash(mm.z, mm.rt.S.hero, { x: 3, z: 0 }, { x: -3, z: 0.4 }, { pathR: 1.1 });
      if (jd && jd.triggered) redJust++;
    }
  }
  assert.equal(redJadeBreaks, 0);
  assert.equal(goldOutside, 0);
  assert.equal(goldInside, 6, 'gold parry skills: 5 signatures + furnaceOverheat');
  assert.equal(redJust, redChecked, 'every red skill has a just-dodge moment');
});

test('연타 봇(초당 6회 탭): 금빛 포함 시그니처 파훼율 15% 이하', () => {
  const ids = Object.keys(BOSS_SIGNATURE_SPECS).concat(DUNGEON_GIMMICK_IDS);
  let broken = 0, runs = 0;
  for (const id of ids) {
    for (let phase = 0; phase < 4; phase++) {
      const m = start(id);
      const dt = 1 / 60;
      let nextTap = phase * (1 / 6) / 4;
      let t = 0;
      let didBreak = false;
      while (m.z.state === 'dungeonGimmick' && t < 6) {
        t += dt;
        m.z.stateT += dt;
        m.rt.S.parryCd = Math.max(0, (m.rt.S.parryCd || 0) - dt);
        stepDungeonGimmick(m.rt, m.z, dt, m.helpers);
        if (t >= nextTap) {
          nextTap += 1 / 6;
          if (m.z.state === 'dungeonGimmick') {
            const r = resolveSignatureTap(m.rt, m.z, m.breakFn);
            if (r && r.broken) didBreak = true;
          }
        }
      }
      runs++;
      if (didBreak) broken++;
    }
  }
  const rate = broken / runs;
  console.log('spam bot break rate', rate.toFixed(3), broken + '/' + runs);
  assert.ok(rate <= 0.15, 'spam break rate ' + rate);
});

test('예고색 ↔ 대응 유형 1:1: PAT_CUE 포함 금빛=패링 / 붉은색=회피 / 옥빛=기믹', async () => {
  const { PAT_CUE } = await import('../../v2/js/modules/bossPatterns.js');
  const map = { gold: 'parry', red: 'evade', jade: 'gimmick' };
  for (const id of Object.keys(BOSS_SIGNATURE_SPECS).concat(DUNGEON_GIMMICK_IDS)) {
    const cue = PAT_CUE[id];
    assert.ok(map[cue], id + ' cue ' + cue);
    assert.equal(answerOfSkill(id), map[cue], id + ' ' + cue);
  }
  for (const id of ['frost_censer_gimmick', 'ferry_maelstrom_toll', 'obsidian_chain_bulwark', 'oblivion_lantern_wave', 'goldVaultRain']) {
    assert.equal(PAT_CUE[id], 'jade', id);
  }
});


test('색약 바닥 표식: 시그니처 중 대응별 모양(원/삼각/마름모)이 표시되고 끝나면 숨는다', async () => {
  const { createBossTelegraph3D } = await import('../../v2/js/modules/bossTelegraph3d.js');
  class V3 { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Col { setHex(h) { this.hex = h; return this; } }
  class PlaneGeometry { rotateX() { return this; } }
  class ShaderMaterial { constructor(o) { Object.assign(this, o); } }
  class Mesh { constructor(g, m) { this.geometry = g; this.material = m; this.position = new V3(); this.scale = new V3(); this.rotation = new V3(); } }
  const THREE = { PlaneGeometry, ShaderMaterial, Mesh, DoubleSide: 2, Color: Col };
  const added = [];
  const scene = { add: (m) => added.push(m) };
  const tg = createBossTelegraph3D(THREE, scene);
  const created = added.length;
  const cases = [['gate_parry_arch', 0, 0xffe076], ['gate_bar_cleave', 1, 0xff3b30], ['ash_brazier_gimmick', 2, 0x52e8c8], ['goldVaultRain', 2, 0x52e8c8]];
  for (const [id, shape, hex] of cases) {
    const m = start(id);
    m.z.stateT = 0.8;
    tg.update(m.z, 1.0, 3.6, {});
    assert.equal(tg.glyph.mesh.visible, true, id);
    assert.equal(tg.glyph.mat.uniforms.uShape.value, shape, id + ' shape');
    assert.equal(tg.glyph.mat.uniforms.uColor.value.hex, hex, id + ' color');
    assert.equal(tg.glyph.mesh.position.x, m.z.x);
  }
  const gold = start('gate_parry_arch');
  gold.z.stateT = gold.z.dg.dur - 0.1;
  tg.update(gold.z, 1, 3.6, {});
  assert.equal(tg.glyph.mat.uniforms.uReady.value, 1, 'gold success window highlights glyph');
  gold.z.state = 'walk';
  tg.update(gold.z, 1, 3.6, {});
  assert.equal(tg.glyph.mesh.visible, false, 'hidden after signature');
  tg.update(gold.z, 1, 3.6, {});
  assert.equal(added.length, created, 'no new meshes allocated per frame');
});
