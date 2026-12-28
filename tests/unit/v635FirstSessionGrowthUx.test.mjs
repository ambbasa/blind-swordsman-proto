// v635 첫 세션·성장·결과창·보스 등장·모바일 UX 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v635 result next goal prefers an affordable cheap training over expensive forge', async () => {
  const { computeNextGoalProgress } = await import('../../v2/js/modules/economy.js');
  const save = { stage: 1, coins: 21, atkLv: 0, hpLv: 0, swords: { owned: { muk: true }, equipped: 'muk', forge: { muk: 0 } }, stars: {} };
  const gp = computeNextGoalProgress(save, { upgradeBase: 20 });
  assert.ok(gp, 'goal exists');
  assert.equal(gp.kind, 'stat');
  assert.equal(gp.target, 20);
  assert.equal(gp.ready, true);
  assert.doesNotMatch(gp.label, /벼림/);
  const poor = computeNextGoalProgress(Object.assign({}, save, { coins: 5 }), { upgradeBase: 20 });
  assert.equal(poor.kind, 'stat', 'when nothing is affordable, cheapest goal is still training');
  assert.equal(poor.ready, false);
});

test('v635 defeat cause and legacy wording use 귀물 / 엽전', () => {
  assert.match(read('v2/js/modules/bossEngine.js'), /'귀물에게 닿았습니다\.'/);
  assert.doesNotMatch(read('v2/js/modules/bossEngine.js'), /좀비에게 닿았습니다/);
  assert.match(read('v2/js/modules/codexView.js'), /ms\.coins \+ '엽전'/);
  assert.doesNotMatch(read('v2/js/modules/dailyDungeon.js'), /옛 영옥 서고/);
  assert.match(read('v2/js/modules/stageFlow.js'), /금빛 원이 뜨면 <b>탭<\/b>해 패링/);
  assert.doesNotMatch(read('v2/js/modules/stageFlow.js'), /기물 무늬<\/b>를 그려/);
});

test('v635 growth subtabs merge supply, hide samsara before unlock, and mark affordable training', async () => {
  const gear = await import('../../v2/js/modules/gearSheetView.js');
  gear.setActiveGearRail('supply');
  const fresh = gear.renderGearSheetHtml({ save: { coins: 30, stage: 1 }, cfg: { upgradeBase: 20 }, statUnlocked: () => true, swordBlueprint: () => true, curStage: 1 });
  assert.equal(gear.getActiveGearRail(), 'stat');
  assert.doesNotMatch(fresh, /data-gid="supply"/);
  assert.doesNotMatch(fresh, /data-gid="samsara"/);
  assert.match(fresh, /출정 축복/);
  assert.match(fresh, /g4-afford-dot/);
  const late = gear.renderGearSheetHtml({ save: { coins: 0, stage: 17, stars: { 16: 1 } }, cfg: {}, statUnlocked: () => true, swordBlueprint: () => true, curStage: 17 });
  assert.match(late, /data-gid="samsara"/);
  gear.setActiveGearRail('stat');
});

test('v635 onboarding split, locked toast, hub back navigation and touch targets are wired', () => {
  const tut = read('v2/js/modules/tutorialSys.js');
  assert.match(tut, /slash: \['slash'\]/);
  assert.match(tut, /chain: \['chain'\]/);
  assert.match(tut, /bossprep: \['parry', 'cleave'\]/);
  assert.match(read('v2/js/modules/stageFlow.js'), /wantsChainLesson\(stageNo, opts\)/);
  assert.match(read('v2/js/modules/runLoop.js'), /startTutorial\(true, 'bossprep'\)/);
  assert.match(read('v2/js/modules/cutscenePlayer.js'), /scene\.beats\.slice\(0, 2\)/);
  const html = read('v2/index.html');
  for (const id of ['btnDailyBack', 'btnCodexTreeBack', 'btnTrainBack', 'dailyTitle']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /id="btnCodexBack"[^>]*>← 성장</);
  assert.match(read('v2/js/modules/trainView.js'), /trainFrom === 'growth'/);
  assert.match(read('v2/js/modules/stageFlow.js'), /bossPractice\.disabled = false/);
  const css = read('v2/css/ui-v4.css');
  assert.match(css, /#toast:not\(\[hidden\]\)/);
  assert.match(css, /\.skip-chip \{ min-height: 44px/);
  // v655 Atom 1: 보스 입장 클로즈업 제거로 등장 역광 호출은 사라짐 — 역광 헬퍼 정의만 유지(국면 전환 경로와 공유)
  assert.match(read(String.raw`v2/js/modules/bossCinematic.js`), /function setBossIntroRim\(boss, on\)/);
});
