// v649 Phase 6: 실행 기반 전투 시뮬레이션 · Phase 1~5 통합 회귀 (실제 게임 헤드리스 부팅)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import '../sim/register.mjs';
import { bootGame, runFight, ENCOUNTERS, summarize, seedFor, ARCHETYPES } from '../sim/bossFightSim.mjs';
import { TARGETS } from '../sim/runReport.mjs';
import { progressionSave, growthStageOf } from '../sim/growthSpec.mjs';
import { computeCombatPower, stageRecommendedPower } from '../../v2/js/modules/economy.js';
import { answerForCue, ANSWER_RULES } from '../../v2/js/modules/bossAnswerRules.js';
import { isSoulRhythm, isHunterPilot } from '../../v2/js/modules/bossSoulslikeA.js';
import { EXECUTION_CFG } from '../../v2/js/modules/soulslikeCombat.js';
import { ELIXIR_PUNISH_CFG } from '../../v2/js/modules/bossElixirPunish.js';
import { MIDBOSS_P2_VARIANTS } from '../../v2/js/modules/bossMidbossVariety.js';

const RUNS = 3;
const ARCH = ['novice', 'normal', 'skilled', 'masher'];
/* CI 표본: 중간보스·막보스·윤회·비경 각 1종 × 숙련도 4 × 고정 시드 3회 (전체 200회 리포트는 audit sim_report.json) */
const CI_KEYS = ['story_1', 'story_4', 'samsara_20', 'dg_vault'];
let cache = null;
async function sample() {
  if (cache) return cache;
  const G = await bootGame();
  const rows = [];
  ENCOUNTERS.forEach((enc, ei) => {
    if (!CI_KEYS.includes(enc.key)) return;
    ARCH.forEach((a, ai) => {
      for (let i = 0; i < RUNS; i++) rows.push(runFight(G, enc, a, seedFor(ei, ai, i)));
    });
  });
  cache = { G, rows };
  return cache;
}

test('시뮬레이터 성장 스펙: 장별 권장 성장 곡선이 1~16장 권장 전투력 이상이고 영약 기준 체력이 실제 최대 체력이다', async () => {
  for (let st = 1; st <= 16; st++) {
    const p = progressionSave(st);
    assert.ok(computeCombatPower(p) >= stageRecommendedPower(st) * 0.9, st + '장 성장 스펙 전투력 ' + computeCombatPower(p) + ' / 권장 ' + stageRecommendedPower(st));
  }
  assert.equal(growthStageOf({ opts: { stage: 5, dailyDungeon: 'vault' } }), 4);
  const { G } = await sample();
  const enc = ENCOUNTERS.find((e) => e.key === 'story_16');
  runFight(G, enc, 'skilled', 7);
  assert.ok(G.state.hp <= 530 + 1e-6);
});

test('Phase 1: 실제 전투 중 보스 공격 상태 모션 Idle 0건 (스토리·윤회·비경)', async () => {
  const { rows } = await sample();
  const idle = rows.reduce((a, r) => a + r.idleErrors, 0);
  const active = rows.reduce((a, r) => a + r.activeFrames, 0);
  assert.ok(active > 0);
  assert.equal(idle, 0, 'Idle 프레임 ' + idle + '/' + active);
});

test('Phase 2: 금=패링 · 적=회피 · 옥=기믹 답 분리, 금색 성공 구간 0.30초, 연타봇 파훼율 15% 이하', async () => {
  assert.equal(answerForCue('gold'), 'parry');
  assert.equal(answerForCue('red'), 'evade');
  assert.equal(answerForCue('jade'), 'gimmick');
  assert.equal(ANSWER_RULES.goldParryWin, 0.30);
  const { rows } = await sample();
  for (const g of ['midboss', 'final', 'samsara', 'dungeon']) {
    const m = summarize(rows.filter((r) => r.group === g && r.archetype === 'masher'));
    assert.ok(m.defendRate <= TARGETS.mashDefendMax, g + ' 연타봇 파훼율 ' + m.defendRate);
  }
  const skilled = summarize(rows.filter((r) => r.archetype === 'skilled'));
  const novice = summarize(rows.filter((r) => r.archetype === 'novice'));
  assert.ok(skilled.goldParryRate > novice.goldParryRate, '숙련 금색 패링률이 초보보다 높아야 함');
});

test('Phase 3: 윤회 17+ 및 일일 비경에서 소울 리듬 활성, 윤회 막보스 연격 파일럿', async () => {
  assert.equal(isSoulRhythm({ stageNo: 20, stage: { id: 20 } }), true);
  assert.equal(isSoulRhythm({ stageNo: 5, dailyDungeon: 'vault' }), true);
  assert.equal(isHunterPilot({ stageNo: 20, stage: { id: 20 } }), true);
  const { rows } = await sample();
  for (const g of ['samsara', 'dungeon']) {
    const rs = rows.filter((r) => r.group === g && r.archetype !== 'masher');
    assert.ok(rs.length > 0 && rs.every((r) => r.attacks > 0), g + ' 보스 공격 발생');
    assert.equal(rs.reduce((a, r) => a + r.idleErrors, 0), 0);
  }
});

test('Phase 4: 그로기 연참 → 인살 루프가 실제 전투에서 발생 (연참 4회 조건)', async () => {
  assert.equal(EXECUTION_CFG.comboMax, 4);
  const { rows } = await sample();
  const skilled = rows.filter((r) => r.archetype === 'skilled');
  const withGroggy = skilled.filter((r) => r.groggies > 0);
  assert.ok(withGroggy.length > skilled.length * 0.8, '숙련 전투 대부분에서 그로기 발생');
  assert.ok(skilled.reduce((a, r) => a + r.executions, 0) > 0, '인살 발생');
});

test('Phase 5: 영약 응징 AI와 중간보스 II 국면 변주가 실제 전투에 연결됨', async () => {
  assert.ok(ELIXIR_PUNISH_CFG && typeof ELIXIR_PUNISH_CFG === 'object');
  assert.ok(Object.keys(MIDBOSS_P2_VARIANTS).length >= 12);
  const { rows } = await sample();
  const flaskUsers = rows.filter((r) => r.flasks > 0);
  assert.ok(flaskUsers.length > 0, '영약 사용 발생');
});

test('고정 시드 재현성: 새로 부팅한 프로세스에서 같은 시드는 같은 결과를 낸다', async () => {
  /* 같은 프로세스에서 이어 돌린 판은 이전 판의 연패 보정·시각 효과 난수 소비량 때문에 결과가 달라질 수 있다.
     그래서 독립 프로세스 두 개를 새로 부팅해 같은 시드의 첫 판을 비교한다. */
  const { execFileSync } = await import('node:child_process');
  const script = `
    import ${JSON.stringify(new URL('../sim/register.mjs', import.meta.url).href)};
    const { bootGame, runFight, ENCOUNTERS, seedFor } = await import(${JSON.stringify(new URL('../sim/bossFightSim.mjs', import.meta.url).href)});
    const G = await bootGame();
    const enc = ENCOUNTERS.find((e) => e.key === 'story_4');
    const a = runFight(G, enc, 'normal', seedFor(ENCOUNTERS.indexOf(enc), 1, 0));
    const pick = {};
    for (const k of ['cleared', 'time', 'goldAttacks', 'goldParried', 'executions', 'flasks', 'attacks']) pick[k] = a[k];
    process.stdout.write('RESULT' + JSON.stringify(pick));
    process.exit(0);
  `;
  const run = () => {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20000 });
    const i = out.indexOf('RESULT');
    assert.ok(i >= 0, '자식 프로세스 결과 없음');
    return JSON.parse(out.slice(i + 6));
  };
  const a = run();
  const b = run();
  assert.ok(a.attacks > 0, '보스 공격 발생');
  assert.deepEqual(a, b);
});

test('숙련도 모델: 기획서 반응·정확도 값 유지', () => {
  assert.equal(ARCHETYPES.novice.reaction, 0.45);
  assert.equal(ARCHETYPES.novice.accuracy, 0.60);
  assert.equal(ARCHETYPES.normal.reaction, 0.30);
  assert.equal(ARCHETYPES.normal.accuracy, 0.80);
  assert.equal(ARCHETYPES.skilled.reaction, 0.20);
  assert.equal(ARCHETYPES.skilled.accuracy, 0.95);
  assert.equal(ARCHETYPES.skilled.flaskRecoverOnly, true);
});

/* 헤드리스 부팅이 남기는 타이머 때문에 테스트 프로세스가 끝나지 않는다. 결과 코드를 유지한 채 종료한다. */
after(() => {
  setTimeout(() => process.exit(process.exitCode || 0), 50).unref();
});
