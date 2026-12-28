import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent(
  'const THREE_URL = ' + JSON.stringify(THREE_URL) + ';' +
  'export async function resolve(spec, ctx, next) {' +
  '  if (spec === "three") return { url: THREE_URL, shortCircuit: true };' +
  '  try { return await next(spec, ctx); } catch (e) {' +
  '    if (spec.startsWith(".") && spec.includes("?")) return next(spec.split("?")[0], ctx);' +
  '    throw e;' +
  '  }' +
  '}'
));

const THREE = await import(THREE_URL);
const { createBossTelegraph3D } = await import('../../v2/js/modules/bossTelegraph3d.js');
const { createTutorialSys } = await import('../../v2/js/modules/tutorialSys.js');
const { ANSWER_RULES, signatureHitTimes } = await import('../../v2/js/modules/bossAnswerRules.js');
const { BOSS_COMBAT_P1 } = await import('../../v2/js/modules/bossCombatP1.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function tele() {
  return createBossTelegraph3D(THREE, new THREE.Scene());
}
function boss(extra) {
  return Object.assign({ alive: true, x: 0, z: 0, r: 1.2, stateT: 0 }, extra);
}
function glyphOf(tg) {
  const u = tg.glyph.mat.uniforms;
  return {
    on: tg.glyph.mesh.visible,
    shape: u.uShape.value,
    hex: u.uColor.value.getHex(),
    ready: u.uReady.value,
    scale: tg.glyph.mesh.scale.x
  };
}

test('v662 R2: 패링 가능한 평타·횡베기·내려찍기는 발밑 금빛 원을 켠다', () => {
  const tg = tele();
  const hero = { x: 3, z: 0 };
  const cases = [
    boss({ state: 'melee', melee: { tell: 0.42, hit: false } }),
    boss({ state: 'sweepTele', sweep: { tele: 0.72 } }),
    boss({ state: 'slamTele', slam: { tele: 0.8, x: 1, z: 1 } })
  ];
  for (const b of cases) {
    tg.update(b, 1, 3.6, {}, hero);
    const g = glyphOf(tg);
    assert.equal(g.on, true, b.state);
    assert.equal(g.shape, 0, b.state + ' circle');
    assert.equal(g.hex, 0xffe076, b.state + ' gold');
  }
  tg.update(boss({ state: 'melee', melee: { tell: 0.36, hit: false, punish: true }, stateT: 0.2 }), 1, 3.6, {}, hero);
  assert.equal(glyphOf(tg).hex, 0xffe076);
  assert.equal(glyphOf(tg).shape, 0);
});

test('v662 R2: 붉은 시그니처에는 금빛 원을 켜지 않고 붉은 삼각형을 유지한다', () => {
  const tg = tele();
  const b = boss({ state: 'dungeonGimmick', dg: { id: 'ash_rake', dur: 2.3, answer: 'evade', done: false } });
  tg.update(b, 1, 3.6, {}, { x: 2, z: 0 });
  const g = glyphOf(tg);
  assert.equal(g.on, true);
  assert.equal(g.shape, 1);
  assert.equal(g.hex, 0xff3b30);
});

test('v662 R2: 붉은 삼각형은 간파 창에서 수축하고 강조된다', () => {
  const tg = tele();
  const b = boss({ state: 'dungeonGimmick', dg: { id: 'ash_rake', dur: 2.3, answer: 'evade', done: false } });
  const hit = signatureHitTimes(b)[0];
  b.stateT = Math.max(0, hit - 0.6);
  tg.update(b, 1, 3.6, {}, { x: 2, z: 0 });
  const before = glyphOf(tg);
  b.stateT = hit - 0.05;
  tg.update(b, 1, 3.6, {}, { x: 2, z: 0 });
  const inside = glyphOf(tg);
  assert.equal(before.shape, 1);
  assert.equal(inside.shape, 1);
  assert.equal(inside.hex, 0xff3b30);
  assert.ok(inside.scale < before.scale, 'shrinks inside ganpa window');
  assert.equal(inside.ready, 1);
  assert.equal(before.ready, 0);
});

function tutorialRt() {
  const guides = [];
  const rt = {
    save: { moments: {}, bossTutDone: 0, a11y: {} },
    qa: {},
    S: { stageNo: 1, slowMul: 1, slowMulT: 0, boss: null },
    persist() {},
    showGuide(text) { guides.push(text); },
    telemetry: { event() {} }
  };
  const api = createTutorialSys(rt);
  return { rt, api, guides };
}

test('v662 R2: 돌진 안내는 붉은 공격 간파 문구로 통일된다', () => {
  const src = read('v2/js/modules/tutorialSys.js');
  assert.equal(src.includes('붉은 선 밖으로 회피, 또는 충돌 직전 제자리 탭 패링'), false);
  assert.equal(src.includes('붉은 공격은 닿기 직전 스와이프로 베어 넘겨라'), true);
  const { rt, api, guides } = tutorialRt();
  assert.equal(api.onBossTutEvent('charge'), true);
  assert.deepEqual(guides, ['붉은 공격은 닿기 직전 스와이프로 베어 넘겨라']);
  assert.ok(rt.S.slowMul < 1);
});

test('v662 R2: 1장 첫 보스 첫 붉은 공격은 안내와 간파 창 슬로우를 낸다', () => {
  const { rt, api, guides } = tutorialRt();
  const b = boss({ state: 'dungeonGimmick', dg: { id: 'ash_rake', dur: 2.3, answer: 'evade', done: false } });
  rt.S.boss = b;
  b.stateT = 0.1;
  api.stepTutorial(0.016);
  assert.deepEqual(guides, ['붉은 공격은 닿기 직전 스와이프로 베어 넘겨라']);
  const hit = signatureHitTimes(b)[0];
  rt.S.slowMul = 1;
  rt.S.slowMulT = 0;
  b.stateT = hit - 0.1;
  api.stepTutorial(0.016);
  assert.ok(rt.S.slowMul < 1, 'slow in ganpa window');
  assert.ok(rt.S.slowMulT > 0);
  rt.S.stageNo = 2;
  const other = tutorialRt();
  other.rt.S.stageNo = 2;
  other.rt.S.boss = boss({ state: 'dungeonGimmick', dg: { id: 'ash_rake', dur: 2.3, answer: 'evade', done: false } });
  other.api.stepTutorial(0.016);
  assert.deepEqual(other.guides, []);
});

test('v662 R2: 패링·간파 창 수치와 showJudge 6종은 그대로다', () => {
  assert.equal(ANSWER_RULES.goldParryWin, 0.30);
  assert.equal(ANSWER_RULES.lateGrace, 0.04);
  assert.equal(ANSWER_RULES.justDodgeWin, 0.22);
  assert.equal(BOSS_COMBAT_P1.justDashWin, 0.22);
  const parry = read('v2/js/modules/combatParryCleave.js');
  assert.match(parry, /preciseWin \|\| 0\.2/);
  const overlay = read('v2/js/modules/overlay2d.js');
  assert.match(overlay, /JUDGE_FLASH_TEXTS = new Set\(\['간파!', '패링!', '인살!', '회피!', '파훼!', '빈틈!'\]\)/);
});

const { buildSignatureBanner } = await import('../../v2/js/modules/bossSignatureKit.js');
const { buildDungeonGimmickBanner, GIMMICK_META } = await import('../../v2/js/modules/dungeonBossGimmicks.js');
const { BOSS_SIGNATURE_SPECS } = await import('../../v2/js/modules/bossSignatureData.js');

test('v662 R2 보완: 돌진 예고와 돌진 중에는 금빛 원을 켜지 않는다', () => {
  const tg = tele();
  for (const b of [boss({ state: 'telegraph', pat: 'charge', teleMul: 1 }), boss({ state: 'charge', chargeDir: { x: 1, z: 0 } })]) {
    tg.update(b, 1, 3.6, {}, { x: 3, z: 0 });
    assert.equal(glyphOf(tg).on, false, b.state);
  }
});

test('v662 R2 보완: 보스 등장 하단 안내는 금빛 원 탭 패링을 가리킨다', () => {
  const src = read('v2/js/modules/stageFlow.js');
  assert.equal(src.includes('금빛 원이 뜨면 <b>탭</b>해 패링'), true);
  assert.equal(src.includes('일섬</b>으로 베어 역공하세요'), false);
});

test('v662 R2 보완: 붉은 시그니처 배너는 이름만 남겨 간파 안내와 엇갈리지 않는다', () => {
  let red = 0;
  for (const [id, spec] of Object.entries(BOSS_SIGNATURE_SPECS)) {
    for (const open of [false, true]) {
      const z = { state: 'dungeonGimmick', stateT: spec.dur * 0.8, dg: { id, dur: spec.dur, answer: spec.answer, sweetOpen: open } };
      const banner = buildSignatureBanner(z);
      if (spec.answer === 'evade') {
        red++;
        assert.equal(banner.wowAlert, spec.name, id);
      } else if (open) {
        assert.equal(banner.wowAlert, spec.alert, id);
      }
    }
  }
  assert.ok(red >= 2 * 50, 'evade signatures checked: ' + red);
  for (const [id, meta] of Object.entries(GIMMICK_META)) {
    const answer = meta.answer || (meta.cue === 'gold' ? 'parry' : (meta.cue === 'jade' ? 'gimmick' : 'evade'));
    const z = { state: 'dungeonGimmick', stateT: meta.dur * 0.8, dg: { id, dur: meta.dur, answer, sweetOpen: true } };
    const banner = buildDungeonGimmickBanner(z);
    assert.equal(banner.wowAlert, answer === 'evade' ? meta.name : meta.alert, id);
  }
});
