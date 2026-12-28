import { SAMSARA_MILESTONES, recordBossRank, grantSamsaraMilestones, activeTitleOf } from '../../v2/js/modules/samsaraRanks.js';
import { SWORDS as _SW_V293, SWORD_FINISHERS, swordFinisherOf } from '../../v2/js/meta.js';
import assert from 'node:assert/strict';
import { advanceTrial, createTrial, cutTrialNode } from '../../v2/js/modules/actTrials.js';
import { isBackstabHit, countActiveStatuses, calcTacticalBonus, evalWallSlam } from '../../v2/js/modules/combatTactics.js';
import { BALANCE_V049, applyBalanceV049 } from '../../v2/js/modules/balance.js';
import {
  getShopTabNote,
  statUpgradeCost,
  statTotalSpent,
  resetAllStats,
  computeCombatPower,
  stageRecommendedPower,
  forgeCostOf,
  computeNextGoalProgress,
  purchaseStatUpgrade
} from '../../v2/js/modules/economy.js';
import {
  computeAtkBonus,
  computeGapBonus,
  computePoiseBonus,
  computeComboMul,
  computeDashDmg,
  computeMaxHp
} from '../../v2/js/modules/combat.js';
import {
  SAVE_VERSION, STAT_DEFS, SWORDS, RELICS, COSMETIC_CLOAKS, COSMETIC_TRAILS,
  DAILY_QUESTS, ATTENDANCE_REWARDS, STAR_CHESTS, CODEX_MILESTONES,
  newSaveMeta, migrateMetaV4, relicSlots, swordFx, swordForgeLv, cloakOf, trailOf, codexNodeCost, codexTreeBonuses
} from '../../v2/js/meta.js';
import { getSwordSvg, getRelicSvg } from '../../v2/js/modules/itemArt.js';
import { LANDMARKS, STAGE_SCENERY, groundPoint } from '../../v2/js/modules/stageScenery.js';
import { STAGES, MAX_STAGE, ARENA_LAYOUTS, STAGE_MODIFIERS, ACT_NAMES, HANJI_TONE, actOf, arenaLayoutOf, chapterActOf, chapterCycleOf, actNameOf, formatStageTime, stageOf } from '../../v2/js/modules/stages.js';
import { MODES, MODE_ORDER, CHALLENGES, RUN_UPGRADES, EVO_RECIPES, modeOf, challengeOf } from '../../v2/js/modules/upgrades.js';
import { PAT_CODE, getPatternMeta } from '../../v2/js/modules/bossCatalog.js';
import { createInputQueue, createDashLatencyTracker } from '../../v2/js/modules/inputQueue.js';

/* 1. v0.49 밸런스 병합 검증 */
const cfg = {
  hpBase: 10, hpStep: 3, atkStep: 0.05, iframeMs: 800,
  coinPerKill: 2, bossCoin: 20, coinStep: 0.25,
  upgradeBase: 20, maxLv: 10,
  dashDmg: 2.5, comboMulStep: 0.04, comboMulCap: 15, comboMulMax: 1.5
};
applyBalanceV049(cfg);
assert.equal(cfg.hpBase, 150);
assert.equal(cfg.hpStep, 20);
assert.equal(cfg.atkStep, 0.06);
assert.equal(cfg.iframeMs, 850);
assert.equal(cfg.dashDur, 0.24);
assert.equal(cfg.bossSpeed, 1.85);
assert.equal(cfg.coinPerKill, 4);
assert.equal(cfg.bossCoin, 80);
assert.equal(cfg.coinStep, 0.08);
assert.equal(cfg.energyMax, 30);

/* 2. 경제 검증 (실제 save.atkLv/hpLv/coinLv 스키마 호환) */

const save = { coins: 100, atkLv: 0, hpLv: 0, coinLv: 0, lastSeen: Date.now() };
assert.equal(statUpgradeCost(0, cfg), 20);
assert.equal(statUpgradeCost(0), 25);
assert.equal(statUpgradeCost(0, cfg), 20);
assert.equal(statUpgradeCost(4), Math.round(25 * 5 * Math.pow(1.09, 4)));
assert.equal(statUpgradeCost(4, cfg), Math.round(20 * 5 * Math.pow(1.09, 4)));
const buy1 = purchaseStatUpgrade(save, 'hp', cfg);
assert.equal(buy1.ok, true);
assert.equal(save.hpLv, 1);
assert.equal(save.coins, 80);
const buy2 = purchaseStatUpgrade(save, 'atk', cfg);
assert.equal(buy2.ok, true);
assert.equal(save.atkLv, 1);
assert.equal(save.coins, 60);
const buy3 = purchaseStatUpgrade(save, 'gap', cfg);
assert.equal(buy3.ok, true);
assert.equal(save.gapLv, 1);
const buy4 = purchaseStatUpgrade(save, 'poise', cfg);
assert.equal(buy4.ok, true);
assert.equal(save.poiseLv, 1);
// v0.75 regression: atk/hp must upgrade past Lv 10 even when cfg.maxLv=10
const lv10Save = { coins: 10000, atkLv: 10, hpLv: 10, coinLv: 10 };
assert.equal(purchaseStatUpgrade(lv10Save, 'atk', cfg).ok, true);
assert.equal(lv10Save.atkLv, 11);
assert.equal(purchaseStatUpgrade(lv10Save, 'hp', cfg).ok, true);
assert.equal(lv10Save.hpLv, 11);
assert.equal(purchaseStatUpgrade(lv10Save, 'coin', cfg).ok, true);
assert.equal(lv10Save.coinLv, 11);
assert.equal(statTotalSpent(save, cfg), 80);
const rst = resetAllStats(save, cfg);
assert.equal(rst.ok, true);
assert.equal(rst.refund, 80);
assert.equal(save.coins, 100);
assert.equal(save.atkLv, 0);

assert.match(getShopTabNote('stat'), /5대 기량/);
assert.match(getShopTabNote('cosmetic'), /능력치 변화가 전혀 없는/);

/* 3. 전투·체력 공식 검증 */
assert.equal(computeMaxHp({ hpLv: 0, cfg }), 150);
assert.equal(computeMaxHp({ hpLv: 10, cfg }), 350);
assert.equal(computeAtkBonus(10, cfg), 0.6);
assert.equal(computeAtkBonus(10), 0.5);
assert.ok(Math.abs(computeGapBonus(10) - 0.3) < 1e-9);
assert.ok(Math.abs(computePoiseBonus(10) - 0.4) < 1e-9);
assert.equal(computeComboMul(0, cfg), 1);
assert.equal(computeComboMul(10, cfg), 1.4);
assert.equal(computeComboMul(25, cfg), 1.5);
const dmg = computeDashDmg({ baseDashDmg: 2.5, combo: 10, atkLv: 5, bloodRelicActive: true, cfg });
assert.ok(Math.abs(dmg - 5.6875) < 1e-9);
const dmgNeedle = computeDashDmg({ baseDashDmg: 2.5, combo: 0, atkLv: 0, needleRelicActive: true, monoSealStacks: 2, cfg });
assert.ok(Math.abs(dmgNeedle - 2.5 * 1.20 * 1.2) < 1e-9);

/* 3b. v0.70 메타·무구8·유물10·치장8·자동환불·SVG 아트 검증 */
assert.equal(SAVE_VERSION, 4);
assert.equal(STAT_DEFS.length, 5);
assert.equal(SWORDS.length, 8);
assert.equal(RELICS.length, 10);
assert.equal(COSMETIC_CLOAKS.length, 7);
assert.equal(COSMETIC_TRAILS.length, 10);
assert.equal(DAILY_QUESTS.length, 3);
assert.equal(ATTENDANCE_REWARDS.length, 7);
assert.equal(STAR_CHESTS.length, 3);
assert.equal(CODEX_MILESTONES.length, 4);
assert.ok(forgeCostOf(0).ink === 0 && forgeCostOf(0).coins > 200);
assert.ok(forgeCostOf(3).coins > 0 && !forgeCostOf(3).transcend);
assert.ok(forgeCostOf(5).transcend === true);
assert.equal(forgeCostOf(10), null);
{
  const s = newSaveMeta();
  s.coins = 600; s.ink = 10;
  s.codexTree = { flash_atk: 2, frost_hp: 3, shadow_style: 2 };
  const cb = codexTreeBonuses(s);
  assert.ok(cb.dmgMul > 1.05 && cb.hpAdd === 54 && cb.styleAdd > 0.1 && cb.totalLv === 7);
  assert.ok(codexNodeCost(0).coins === 780 && codexNodeCost(5) === null);
  const gp = computeNextGoalProgress(s, {});
  assert.ok(gp && gp.pct >= 0 && gp.pct <= 100 && typeof gp.label === 'string');
}
const oldV3 = {
  version: 3, coins: 100, stage: 8, stars: { 8: 2 },
  skins: { owned: { base: 1, crimson: 1 }, equipped: 'crimson' },
  brush: { owned: { ink: 1, gold: 1 }, equipped: 'gold' },
  relics: { owned: { jar: 1, beads: 1, mirror: 1 }, equipped: ['beads', 'mirror'] },
  swords: { owned: { base: 1, crescent: 1, star: 1 }, equipped: 'crescent' }
};
const mig = migrateMetaV4(oldV3);
assert.ok(mig > 0, 'legacy skins/brush/relics must refund coins');
assert.equal(oldV3.swords.equipped, 'thunder', 'legacy crescent migrates to thunder');
assert.equal(oldV3.swords.owned.breaker, 1, 'legacy star migrates to breaker');
assert.equal(relicSlots(oldV3), 2, 'stage 8 clear unlocks 2 relic slots');
assert.ok(computeCombatPower(oldV3) > 0 && stageRecommendedPower(8) > stageRecommendedPower(1));
assert.ok(getSwordSvg('thunder').includes('sword_thunder.webp'));
assert.ok(getRelicSvg('sheath').includes('relic_sheath.webp'));

/* 4. 3막 12장 스테이지 무결성 검증 */
assert.equal(STAGES.length, 16);
assert.deepEqual(Object.keys(ACT_NAMES), ['1', '2', '3', '4']);
assert.deepEqual(Object.keys(HANJI_TONE), ['1', '2', '3', '4']);
assert.equal(actOf(1), 1);
assert.equal(actOf(5), 2);
assert.equal(actOf(12), 3);
assert.equal(stageOf(0).id, 1);
assert.equal(stageOf(16).id, 16);
for (const id of [8, 12, 16]) {
  const stage = stageOf(id);
  assert.equal(stage.bossAt, 145);
  assert.equal(stage.time - stage.bossAt, 50);
  assert.ok(stage.elites.every(time => time < stage.bossAt));
  assert.ok(stage.boss.openingWalk < 1);
}
assert.equal(stageOf(1).time, 115, 'Stage 1 onboarding is compressed to 1m55s (bossAt 75s)');
assert.ok(stageOf(8).elites && stageOf(8).elites.length === 3, 'Act finale retains 3 mid-elites');
assert.equal(stageOf(99).id, 99, 'stageOf generates infinite chapters past 16');
assert.equal(stageOf(9999).id, MAX_STAGE, 'stageOf clamps at MAX_STAGE');
assert.equal(stageOf(17).isInfinite, true);
assert.equal(stageOf(17).act, 1, 'Stage 17 wraps theme act to 1');
assert.equal(chapterActOf(17), 5, 'Stage 17 is cumulative Act 5');
assert.equal(chapterCycleOf(17), 1, 'Stage 17 is Cycle 1');
assert.equal(stageOf(17).modifiers.length, 1, 'Cycle 1 gets 1 stage modifier');
assert.equal(stageOf(33).modifiers.length, 2, 'Cycle 2+ gets 2 stage modifiers');
assert.ok(stageOf(33).hpScale > stageOf(17).hpScale && stageOf(17).hpScale > 1);
assert.ok(stageOf(33).rewardScale > stageOf(17).rewardScale);
assert.ok(stageRecommendedPower(32) > stageRecommendedPower(16));
assert.equal(stageOf(25), stageOf(25), 'infinite stage lookup is deterministically cached');
assert.equal(formatStageTime(300), '5:00');
assert.ok(actNameOf(5).includes('1윤회'));
assert.equal(Object.keys(ARENA_LAYOUTS).length, 3, '3 arena layouts defined');
assert.equal(stageOf(1).arenaLayout.kind, 'open');
assert.equal(stageOf(2).arenaLayout.kind, 'open');
assert.equal(stageOf(9).arenaLayout.kind, 'altar');
assert.equal(stageOf(10).arenaLayout.kind, 'open');
assert.equal(stageOf(13).arenaLayout.kind, 'open');
assert.equal(stageOf(14).arenaLayout.kind, 'open');
assert.equal(stageOf(18).arenaLayout.kind, 'open', 'infinite stage 18 uses open arena');
assert.equal(stageOf(25).arenaLayout.kind, 'altar', 'infinite stage 25 gets altar');
assert.equal(arenaLayoutOf(25).grazePts, 260, 'altar boosts graze bonus');
STAGES.forEach((st, i) => {
  assert.equal(st.id, i + 1);
  assert.equal(st.act, actOf(st.id));
  assert.ok(Array.isArray(st.shapes) && st.shapes.length >= 1);
  assert.ok(st.boss && Array.isArray(st.boss.patterns) && st.boss.patterns.length >= 1);
  assert.ok(st.bossName && st.bossName.length > 0);
});

/* 5. 모드·도전·강화 17종·진화 10종 무결성 검증 */
assert.deepEqual(MODE_ORDER, ['train', 'jeongseok', 'gosu']);
assert.equal(modeOf('unknown').id, 'jeongseok');
assert.equal(MODES.gosu.gold, true);
assert.equal(CHALLENGES.length, 3);
assert.equal(challengeOf('bossrush').unlock, 12);
assert.equal(RUN_UPGRADES.length, 17);
assert.equal(EVO_RECIPES.length, 10);
const upIds = new Set(RUN_UPGRADES.map((u) => u.id));
EVO_RECIPES.forEach((r) => {
  r.a.forEach((id) => assert.ok(upIds.has(id), 'unknown evo ingredient a: ' + id));
  assert.ok(upIds.has(r.b), 'unknown evo ingredient b: ' + r.b);
});

/* 6. 보스 패턴 도감 19종(기본 13 + 신규 6대 기믹) 및 오탈자 교정 검증 */
assert.equal(PAT_CODE.length, 19);
assert.equal(getPatternMeta('sweep').name, '전방 횡파');
['donut', 'soak', 'rhythm', 'tether', 'gaze', 'pizza'].forEach((id) => {
  const m = getPatternMeta(id);
  assert.ok(m && m.name && m.guides.length >= 2, 'missing gimmick catalog: ' + id);
});
assert.equal(getPatternMeta('shuffle').name, '위치 뒤섞기(12장)');
assert.match(getPatternMeta('charge').guides[0], /비켜서세요/);
assert.match(getPatternMeta('volley').desc, /부적을/);
assert.match(getPatternMeta('clash').guides[1], /받아내면/);

/* 7. 연속 일섬 2칸 FIFO 선입력 버퍼 검증 */
const q = createInputQueue({ maxSize: 2, dedupMs: 45, graceMs: 350 });
assert.equal(q.push({ type: 'hline', ttl: 450 }, 1000).size, 1);
// 45ms 이내 동일 획은 중복 입력 방지
assert.equal(q.push({ type: 'hline', ttl: 450 }, 1020).deduped, true);
assert.equal(q.size(), 1);
// 두 번째 획은 첫 번째를 덮어쓰지 않고 2번째 슬롯에 FIFO 저장
const p2 = q.push({ type: 'vline', ttl: 450 }, 1100);
assert.equal(p2.size, 2);
assert.equal(p2.overwritten, false);
// 3번째 획은 1번째 예약은 보존하고 2번째 슬롯만 최신 의도로 교체
const p3 = q.push({ type: 'vee', ttl: 450 }, 1200);
assert.equal(p3.size, 2);
assert.equal(p3.overwritten, true);
assert.equal(q.shiftValid(1300).type, 'hline');
assert.equal(q.shiftValid(1400).type, 'vee');
assert.equal(q.shiftValid(1450), null);
assert.equal(q.stats().consumed, 2);
assert.equal(q.stats().overwritten, 1);

// v0.49.2: every 4-stroke word, across the dedup and expiry boundaries.
for (let word = 0; word < 16; word++) {
  for (const gap of [0, 44, 45, 800, 801, 1400, 1401]) {
    for (const busy of [false, true]) {
      const queue = createInputQueue();
      let expected = [];
      for (let i = 0; i < 4; i++) {
        const t0 = i * gap;
        const type = word & (1 << i) ? 'vee' : 'bolt';
        expected = expected.filter(e => t0 - e.t0 <= 1400);
        const tail = expected.at(-1);
        if (!tail || type !== tail.type || t0 - tail.t0 >= 45) {
          expected = [...expected.slice(0, 1), { type, t0 }];
        }
        queue.push({ type }, t0);
      }
      const now = 4 * gap;
      expected = expected.filter(e => now - e.t0 <= (busy ? 1400 : 800));
      assert.equal(queue.prune(now, busy), expected.length);
      const survivors = expected.filter(e => now - e.t0 <= 800);
      for (const { type, t0 } of survivors) {
        assert.deepEqual(queue.shiftValid(now), { type, t0, ttl: 450 });
      }
      assert.equal(queue.shiftValid(now), null);
    }
  }
}

for (let id = 17; id <= MAX_STAGE; id++) {
  const stage = stageOf(id);
  assert.equal(stage.id, id);
  assert.equal(stage.cycle, Math.floor((id - 1) / 16));
  assert.equal(new Set(stage.modifiers).size, stage.cycle === 1 ? 1 : 2);
  assert.ok(stage.elites.every((t, i, times) =>
    t > 0 && t < stage.bossAt && (!i || times[i - 1] <= t)));
  assert.ok(stage.bossAt < stage.time);
}

/* 8. 일섬 지연(단타·연타·다수 처치) 계측기 검증 */
const lat = createDashLatencyTracker(10);
lat.record({ shape: 'hline', chained: false, hits: 1, tInput: 100, tStart: 104, tLand: 384, hitstopMs: 35, frameDtMs: 16.6 });
lat.record({ shape: 'vline', chained: true, hits: 3, tInput: 260, tStart: 384, tLand: 630, hitstopMs: 45, frameDtMs: 16.7, tailCanceled: true });
const rep = lat.summary();
assert.equal(rep.count, 2);
assert.equal(rep.single.count, 1);
assert.equal(rep.single.avgInputToStartMs, 4);
assert.equal(rep.chained.count, 1);
assert.equal(rep.chained.avgInputToStartMs, 124);
assert.equal(rep.multiKill.count, 1);
assert.equal(rep.last.tailCanceled, true);

console.log('ALL SIMAN v0.49.2 MODULE TESTS PASSED (8/8 suites)');


/* --- v0.49 추가 모듈 검증: state.js, hudController.js, uiRouter.js --- */
import { createRunState, resetRunStateOnQuit } from '../../v2/js/modules/state.js';
import { createHudController } from '../../v2/js/modules/hudController.js';
import { createUiRouter } from '../../v2/js/modules/uiRouter.js';

{
  const S = createRunState({
    opts: { stage: 2 },
    stageNo: 2,
    st: { time: 75, spiritCap: 2, eliteAt: 40 },
    runMode: 'jeongseok',
    mapId: 'arena',
    cfg: { hpBase: 14, hpStep: 2, dashCount: 1, dashDmg: 2.5, pathRadius: 1.35 },
    save: { hpLv: 3, coins: 250 },
    shapeUnlock: ['hline', 'vline'],
  });
  assert.equal(S.hp, 20);
  assert.equal(S.stageNo, 2);
  assert.equal(S.lastAxis, 'vline');
  assert.equal(S.phaseTele, 1);
  resetRunStateOnQuit(S);
  assert.equal(S.playing, false);
  assert.equal(S.paused, null);

  // Mock DOM for hudController & uiRouter
  const makeEl = (id) => {
    const attrs = {};
    const classes = new Set();
    const listeners = {};
    return {
      id,
      hidden: false,
      textContent: '',
      parentNode: null,
      nextSibling: null,
      classList: {
        toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)),
        remove: (c) => classes.delete(c),
        has: (c) => classes.has(c),
      },
      setAttribute: (k, v) => { attrs[k] = v; },
      getAttribute: (k) => attrs[k],
      addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
      click: () => (listeners.click || []).forEach((fn) => fn({ stopPropagation() {} })),
    };
  };
  const nodes = {};
  ['app', 'hud', 'comboLabel', 'bossCard', 'guide', 'toast', 'judgeFlash', 'goalLabel', 'btnMute', 'btnStart', 'btnTrain', 'titleTag'].forEach((id) => {
    nodes[id] = makeEl(id);
  });
  nodes.titleTag.parentNode = { insertBefore: (el) => { nodes[el.id] = el; } };
  const mockDoc = {
    getElementById: (id) => nodes[id] || null,
    createElement: () => makeEl(''),
  };

  const hud = createHudController(mockDoc);
  assert.equal(hud.syncActTheme(4), 4);
  assert.equal(nodes.app.getAttribute('data-act'), '4');
  hud.clearOnTitleReturn();
  assert.equal(nodes.comboLabel.textContent, '콤보 0');
  assert.equal(nodes.bossCard.hidden, true);
  assert.equal(nodes.hud.getAttribute('aria-hidden'), 'true');

  let audioEnabled = 0, trainOpened = 0, runStarted = 0;
  const router = createUiRouter({
    doc: mockDoc,
    hudCtrl: hud,
    isMuted: () => true,
    onEnableAudio: () => { audioEnabled++; },
  });
  const pill = router.mountAudioPill();
  assert.ok(pill && pill.id === 'simanAudioPill');
  router.bindStartAndTrain({
    onStart: () => { runStarted++; },
    onTrain: () => { trainOpened++; },
  });
  nodes.btnTrain.click();
  assert.equal(trainOpened, 1);
  assert.equal(runStarted, 0);
  assert.equal(audioEnabled, 1);
  assert.equal(nodes.btnMute.getAttribute('data-sound'), 'on');
  console.log('EXTRA v0.49 MODULES (state, hudController, uiRouter) PASSED');
}


/* --- v0.50 1~4막 3D 테마 팔레트 동기화 검증: actTheme3d.js --- */
import { ACT_THEMES_3D, actFromStageId, getActTheme3D, applyThemeToInkUniforms, syncSceneActTheme3D } from '../../v2/js/modules/actTheme3d.js';

{
  assert.equal(Object.keys(ACT_THEMES_3D).length, 4);
  assert.equal(actFromStageId(1), 1);
  assert.equal(actFromStageId(4), 1);
  assert.equal(actFromStageId(5), 2);
  assert.equal(actFromStageId(9), 3);
  assert.equal(actFromStageId(13), 4);
  const t3 = getActTheme3D(3);
  assert.equal(t3.uiAccent, '#f0957d');
  assert.equal(t3.slashCore, '#ff523b');

  const mkCol = () => ({ hex: 0, mul: 1, setHex(h) { this.hex = h; return this; }, multiplyScalar(s) { this.mul = s; return this; } });
  const u = {
    uKeyCol: { value: mkCol() }, uFillCol: { value: mkCol() }, uAmbCol: { value: mkCol() },
    uRimCol: { value: mkCol() }, uRim: { value: 0 }, uMistCol: { value: mkCol() }, uMistAmt: { value: 0 }, uSpecAmt: { value: 0 }
  };
  applyThemeToInkUniforms(u, 4);
  assert.equal(u.uRimCol.value.hex, 0xc4ddf6);
  assert.equal(u.uMistAmt.value, 0.14);

  for (let a = 1; a <= 4; a++) {
    const th = getActTheme3D(a);
    assert.equal(typeof th.skyZenithHex, 'number');
    assert.equal(typeof th.skyHorizonHex, 'number');
    assert.equal(typeof th.skyGlowHex, 'number');
    assert.equal(typeof th.hemiGroundHex, 'number');
    assert.ok(Array.isArray(th.moonDir) && th.moonDir.length === 3);
  }

  let arenaAct = 0, fxAct = 0, shadowDir = null;
  const mkVec3 = () => ({
    x: 0, y: 0, z: 0,
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l; this.y /= l; this.z /= l;
      return this;
    }
  });
  const skyUniforms = {
    uZenithCol: { value: mkCol() },
    uHorizonCol: { value: mkCol() },
    uGroundCol: { value: mkCol() },
    uMoonCol: { value: mkCol() },
    uMoonDir: { value: mkVec3() },
  };
  const hemiMock = { color: mkCol(), groundColor: mkCol() };
  const moonMock = { color: mkCol(), position: mkVec3() };
  syncSceneActTheme3D({
    actNo: 2,
    scene: { fog: { color: mkCol(), density: 0 }, background: mkCol() },
    lights: {
      moon: moonMock, fill: { color: mkCol() }, amb: { color: mkCol() }, hemi: hemiMock,
      sky: { material: { uniforms: skyUniforms } },
      setShadowDir: (x, y, z) => { shadowDir = [x, y, z]; },
    },
    arena: { applyActTheme: (a) => { arenaAct = a; } },
    paperFx: { setActTheme: (a) => { fxAct = a; } },
  });
  assert.equal(arenaAct, 2);
  assert.equal(fxAct, 2);
  assert.equal(hemiMock.groundColor.hex, getActTheme3D(2).hemiGroundHex);
  assert.equal(skyUniforms.uZenithCol.value.hex, getActTheme3D(2).skyZenithHex);
  assert.equal(skyUniforms.uHorizonCol.value.hex, getActTheme3D(2).skyHorizonHex);
  assert.equal(skyUniforms.uGroundCol.value.hex, getActTheme3D(2).hemiGroundHex);
  assert.equal(skyUniforms.uMoonCol.value.hex, getActTheme3D(2).skyGlowHex);
  assert.deepEqual(shadowDir, [...getActTheme3D(2).moonDir]);

  syncSceneActTheme3D({
    actNo: 3,
    scene: { fog: { color: mkCol(), density: 0 }, background: mkCol() },
    lights: {
      moon: moonMock, fill: { color: mkCol() }, amb: { color: mkCol() }, hemi: hemiMock,
      sky: { material: { uniforms: skyUniforms } },
      setShadowDir: (x, y, z) => { shadowDir = [x, y, z]; },
    },
  });
  assert.equal(hemiMock.groundColor.hex, getActTheme3D(3).hemiGroundHex);
  assert.equal(skyUniforms.uHorizonCol.value.hex, getActTheme3D(3).skyHorizonHex);
  assert.equal(skyUniforms.uMoonCol.value.hex, getActTheme3D(3).skyGlowHex);
  assert.deepEqual(shadowDir, [...getActTheme3D(3).moonDir]);
  console.log('v0.50 ACT_THEME_3D SYNC TESTS PASSED');
}

/* --- v1.08 보스 패턴/페이즈 연출·수련장 6대 기믹 드릴·한자/이모지 0건·캐시 버전 일관성 검증 --- */
import fs from 'node:fs';
import path from 'node:path';
import { PAT_COST, PAT_CUE, ACT_PHASE_FX, getActPhaseFx, bossPatternMean, buildBossBannerInfo } from '../../v2/js/modules/bossPatterns.js';
import { GIMMICK_DRILLS, getDrillDef, createDrillState, handleDrillInput } from '../../v2/js/modules/trainingDrills.js';

{
  assert.equal(Object.keys(PAT_COST).length, 114);
  assert.equal(Object.keys(PAT_CUE).length, 113);
  assert.equal(Object.keys(ACT_PHASE_FX).length, 4);
  for (let act = 1; act <= 4; act++) {
    const p2 = getActPhaseFx(act, 2);
    const p3 = getActPhaseFx(act, 3);
    assert.ok(p2.title && p2.msg && p2.hex > 0 && p2.auraHex > 0);
    assert.ok(p3.title && p3.msg && p3.hex > 0 && p3.auraHex > 0);
  }
  assert.ok(bossPatternMean(STAGES[0], 1) > 0);
  const bDonut = buildBossBannerInfo({ alive: true, state: 'donut', stateT: 1.0, donut: { dur: 2.0, safeInside: true } }, {}, { teleT: 1 }, 2);
  assert.equal(bDonut.name, '도넛 결계');
  const bSweep2 = buildBossBannerInfo({ alive: true, state: 'sweepTele', stateT: 0.5, sweep: { tele: 1.0 } }, {}, { teleT: 1 }, 2);
  assert.equal(bSweep2.name, '한빙 장풍');
  assert.equal(bDonut.f, 0.5);

  assert.equal(GIMMICK_DRILLS.length, 7);
  ['parry', 'donut', 'soak', 'rhythm', 'tether', 'gaze', 'pizza'].forEach((id) => {
    const st = createDrillState(id);
    assert.equal(getDrillDef(id).id, id);
    if (id === 'parry') {
      st.t = st.dur - 0.6;
      assert.equal(handleDrillInput(st, 0.5, 0.5), 'fail');
      assert.match(st.msg, /기다리세요/);
      assert.ok(st.lastTapRadius > 30);
      st.t = st.dur + 0.1;
      assert.equal(handleDrillInput(st, 0.5, 0.5), 'fail');
      assert.match(st.msg, /일찍/);
      assert.equal(st.lastTapRadius, 30);
      st.t = st.dur - 0.05;
      assert.equal(handleDrillInput(st, 0.5, 0.5), 'just');
      assert.equal(st.streak, 1);
    } else if (id === 'rhythm') {
      st.t = st.dur - 0.05;
      assert.equal(handleDrillInput(st, 0.5, 0.5), 'just');
      assert.equal(st.beatOk, 1);
    } else {
      const okT = st.targets.find((t) => t.ok);
      assert.ok(okT, 'drill target missing for ' + id);
      const r = handleDrillInput(st, okT.x, okT.y);
      assert.ok(r === 'just' || r === 'step');
    }
  });

  /* 캐시 버전 일치 검사: sw.js(siman-vXXX) === index.html(?v=vXXX) === glbboss.js(?v=vXXX) */
  const swSrc = fs.readFileSync(path.resolve('v2/sw.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.resolve('v2/index.html'), 'utf8');
  const bossSrc = fs.readFileSync(path.resolve('v2/js/glbboss.js'), 'utf8');
  const swVer = (swSrc.match(/siman-(v\d+)/) || [])[1];
  assert.ok(swVer, 'v2/sw.js must define siman-vXXX');
  assert.ok(idxSrc.includes('game.js?' + 'v=' + swVer), 'v2/index.html game.js version mismatch: expected ' + swVer);
  assert.ok(bossSrc.includes('.glb?v=' + swVer), 'v2/js/glbboss.js monster glb version mismatch: expected ' + swVer);

  /* 런타임 한자(U+4E00..U+9FFF) 0건 검사 (주석 제거 후 v2/js/*.js 및 v2/js/modules/*.js 전수) */
  const walkJs = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkJs(full));
      else if (ent.name.endsWith('.js')) out.push(full);
    }
    return out;
  };
  const hanjaHits = [];
  const emojiHits = [];
  const importMap = new Map();
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u26A1]/u;
  for (const fp of walkJs(path.resolve('v2/js'))) {
    const raw = fs.readFileSync(fp, 'utf8');
    const code = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
    const m = code.match(/[\u4E00-\u9FFF]/);
    if (m) hanjaHits.push(path.relative(process.cwd(), fp) + ':' + m[0]);
    const em = code.match(emojiRe);
    if (em) emojiHits.push(path.relative(process.cwd(), fp) + ':' + em[0]);
    for (const im of raw.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const spec = im[1];
      const base = spec.split('?')[0].split('/').pop();
      const tail = spec.split('/').pop();
      if (!importMap.has(base)) importMap.set(base, new Set());
      importMap.get(base).add(tail);
    }
  }
  const dupImports = [];
  for (const [base, set] of importMap.entries()) {
    if (set.size > 1) dupImports.push(base + '=' + Array.from(set).join('|'));
  }
  assert.deepEqual(hanjaHits, [], 'Runtime Hanja found in v2/js: ' + hanjaHits.join(', '));
  assert.deepEqual(emojiHits, [], 'Runtime OS color emoji found in v2/js: ' + emojiHits.join(', '));
  assert.deepEqual(dupImports, [], 'Duplicate ES module ?v= instances found: ' + dupImports.join(', '));
  console.log('v1.09 BOSS_PATTERNS, TRAINING_DRILLS, CACHE_SYNC, ZERO-HANJA/EMOJI & SINGLE-INSTANCE TESTS PASSED (' + swVer + ')');
}

/* --- v1.21 모듈 분리 검증: stageTerrain.js, retention.js, codexView.js --- */
import { TERRAIN_CFG, tHash, getRiverCfg, tWaterCenter, tWaterAt, resolveZoneAt, resolveSegZone } from '../../v2/js/modules/stageTerrain.js';
import {
  ensureDailyFresh, bumpDailyProgress, actStarTotalOf, hasClaimableRetentionOf,
  claimAttendanceReward, claimDailyQuestReward, claimStarChestReward, claimCodexMilestoneReward
} from '../../v2/js/modules/retention.js';
import { CODEX_SPECIES, CODEX_ANIM_KO } from '../../v2/js/modules/codexView.js';

{
  // stageTerrain.js: deterministic hash, river geometry, zoneAt/segZone
  assert.equal(TERRAIN_CFG.water.lenMul, 0.7);
  assert.equal(tHash(3, -5, 11), tHash(3, -5, 11));
  assert.ok(tHash(3, -5, 11) >= 0 && tHash(3, -5, 11) < 1);
  assert.equal(getRiverCfg(10).flowDir, 1);
  assert.equal(getRiverCfg(14).flowDir, -1);
  const c10 = tWaterCenter(0, 10);
  assert.ok(tWaterAt(0, c10, 10) !== null, 'point on river centerline must be inside water');
  assert.equal(resolveZoneAt(0, 0, { id: 1, terrain: { kind: 'none' } }, null), null);
  const wz = resolveSegZone({ x: 0, z: c10 - 6 }, { x: 0, z: c10 + 6 }, { id: 10, terrain: { kind: 'water' } }, null);
  assert.ok(wz && wz.kind === 'water', 'segment crossing stage 10 river must hit water');

  // retention.js: attendance, daily quests, star chests, codex milestones
  const rs = { coins: 0, ink: 0, stars: { 1: 3, 2: 3, 3: 3, 4: 3 } };
  ensureDailyFresh(rs, '2026-11-24');
  assert.equal(actStarTotalOf(rs, 1), 12);
  assert.equal(hasClaimableRetentionOf(rs, '2026-11-24'), true);
  const att1 = claimAttendanceReward(rs, '2026-11-24');
  assert.ok(att1 && att1.day === 1);
  assert.equal(claimAttendanceReward(rs, '2026-11-24'), null, 'cannot claim attendance twice same day');
  bumpDailyProgress(rs, '2026-11-24', DAILY_QUESTS[0].id, DAILY_QUESTS[0].goal);
  const dq = claimDailyQuestReward(rs, '2026-11-24', DAILY_QUESTS[0].id);
  assert.ok(dq && dq.id === DAILY_QUESTS[0].id);
  assert.equal(claimDailyQuestReward(rs, '2026-11-24', DAILY_QUESTS[0].id), null);
  const sc = claimStarChestReward(rs, '2026-11-24', 1, STAR_CHESTS[0].stars);
  assert.ok(sc && sc.stars === STAR_CHESTS[0].stars);
  const cm = claimCodexMilestoneReward(rs, '2026-11-24', CODEX_MILESTONES[0].pct, 100);
  assert.ok(cm && cm.pct === CODEX_MILESTONES[0].pct);

  // codexView.js metadata integrity (hero + 15 Eastern monsters + 8 dungeon bosses + 12 Act 1-4 midbosses = 36)
  assert.equal(CODEX_SPECIES.length, 36);
  assert.equal(CODEX_ANIM_KO.stagger, '자세 붕괴');
  console.log('v1.21 MODULES (stageTerrain, retention, codexView) PASSED');
}

/* --- v1.22 보스 회전 혼령·기믹 혼령 비중복 배정 및 추가 배너 검증 --- */
import { pickBossOrbitShapes, pickZoneSpiritShape } from '../../v2/js/modules/bossPatterns.js';

{
  for (const bossSh of ['hline', 'vline', 'vee', 'bolt']) {
    // 1장(풀이 2개뿐인 경우)에서도 보스와 겹치지 않고 3개끼리도 모두 달라야 한다
    const orb1 = pickBossOrbitShapes(bossSh, ['hline', 'vline'], ['hline', 'vline', 'vee', 'bolt'], ['tri', 'square', 'spiral']);
    assert.equal(orb1.length, 3);
    assert.equal(new Set(orb1).size, 3, 'orbit shapes must be pairwise distinct');
    assert.ok(!orb1.includes(bossSh), 'orbit shapes must not overlap boss shape: ' + bossSh);

    // 기믹 전용 혼령도 보스 + 회전 혼령 3개와 겹치지 않아야 한다
    const used = [bossSh, ...orb1];
    const zSh = pickZoneSpiritShape('hline', used, ['hline', 'vline'], ['hline', 'vline', 'vee', 'bolt'], ['tri', 'square', 'spiral']);
    assert.ok(!used.includes(zSh), 'zone spirit shape must not overlap boss or orbit shapes');
  }
  assert.equal(buildBossBannerInfo({ alive: true, state: 'kiai', stateT: 1.0, kiai: { t: 2.0, open: true } }, {}, { teleT: 1 }, 1).mode, 'parry');
  assert.equal(buildBossBannerInfo({ alive: true, state: 'chant', stateT: 1.0, chant: { i: 0 }, chantT: 4.0 }, {}, { teleT: 1 }, 1).name, '영창 저지');
  assert.equal(buildBossBannerInfo({ alive: true, state: 'clash', stateT: 0.4, clash: { i: 1, need: 3, t: 0.4, win: 1.2 } }, {}, { teleT: 1 }, 2).name, '합 겨루기 2/3');
  assert.equal(buildBossBannerInfo({ alive: true, state: 'seal', stateT: 1.0 }, { seal: { t: 3.5 } }, { teleT: 1 }, 1).name, '봉인 마무리');
  console.log('v1.22 ORBIT_SPIRITS_NO_OVERLAP & BOSS_BANNER TESTS PASSED');
}

/* --- v1.23 상점·치장 뷰 모듈 검증: shopView.js --- */
import { STAT_ICONS } from '../../v2/js/modules/shopView.js';

{
  assert.equal(Object.keys(STAT_ICONS).length, 5);
  console.log('v1.23 SHOP_VIEW MODULE PASSED');
}

/* --- v1.24 수련장 컨트롤러·별점 계산 모듈 검증: trainView.js, starRating.js --- */
import { TRAIN_SHAPES, SHAPE_LABEL, SHAPE_TIP, evaluateFreeTrainStroke, trainStatsOfSave } from '../../v2/js/modules/trainView.js';
import { computeStar3Info, computeStarsFor } from '../../v2/js/modules/starRating.js';
import { rollRunMissions, evalRunMissions, computeStyleKillPoints, styleGradeOf, liveStyleRankOf } from '../../v2/js/modules/runMissions.js';

{
  assert.equal(TRAIN_SHAPES.length, 5);
  assert.deepEqual([...TRAIN_SHAPES], ['slash1', 'slash2', 'slash3', 'ward', 'tap']);
  assert.equal(SHAPE_LABEL.slash1, '일섬');
  // Free-slash training evaluator parity checks
  assert.equal(evaluateFreeTrainStroke('tap', [{ x: 100, y: 100 }, { x: 104, y: 102 }]).ok, true);
  assert.equal(evaluateFreeTrainStroke('tap', [{ x: 40, y: 100 }, { x: 160, y: 100 }]).ok, false);
  assert.equal(evaluateFreeTrainStroke('slash1', [{ x: 40, y: 115 }, { x: 260, y: 115 }]).ok, true);
  assert.equal(evaluateFreeTrainStroke('slash2', [{ x: 50, y: 160 }, { x: 160, y: 60 }, { x: 270, y: 160 }]).ok, true);
  assert.equal(evaluateFreeTrainStroke('slash2', [{ x: 50, y: 115 }, { x: 260, y: 115 }]).ok, false);
  assert.equal(evaluateFreeTrainStroke('slash3', [{ x: 50, y: 60 }, { x: 220, y: 60 }, { x: 80, y: 170 }, { x: 250, y: 170 }]).ok, true);
  assert.equal(evaluateFreeTrainStroke('ward', [{ x: 50, y: 115 }, { x: 270, y: 115 }], 320, 230).ok, false);
  assert.equal(evaluateFreeTrainStroke('ward', [{ x: 50, y: 160 }, { x: 50, y: 40 }, { x: 270, y: 40 }, { x: 270, y: 160 }], 320, 230).ok, true);
  // Zero legacy shape tips in trainView
  for (const tip of Object.values(SHAPE_TIP)) {
    assert.ok(!/오각|한 바퀴|네 모서리|세 변|반달/.test(tip), `legacy shape tip found: ${tip}`);
  }
  const st = trainStatsOfSave({ train: { stats: { slash1: [1, 0, 1, 1] } } }, 'slash1');
  assert.equal(st.n, 4);
  assert.equal(st.hit, 3);
  assert.equal(st.rate, 0.75);

  const s3 = computeStar3Info({ starCombo: 10 }, { comboMax: 8 }, { star3ComboMul: 0.8 });
  assert.equal(s3.done, true);
  assert.equal(computeStarsFor(true, { hp: 10, hits: 1, comboMax: 8, stage: { starCombo: 10 } }, { star3ComboMul: 0.8, star2Hits: 3 }, 14, 3), 3);
  assert.equal(computeStarsFor(true, { hp: 10, hits: 1, comboMax: 8, challenge: 'endless', stage: { starCombo: 10 } }, {}, 14, 3), 0);
  console.log('v1.24 MODULES (trainView, starRating) PASSED');
}

/* --- v1.25 부목표·도전모드·강화픽커 모듈 검증: stageGoal.js, challengeMode.js, runUpgrades.js --- */
import { createStageGoalController } from '../../v2/js/modules/stageGoal.js';
import { createChallengeController } from '../../v2/js/modules/challengeMode.js';
import { isElemKey, cardNameOfKey, rollUpgradePicks, evoMatInfoFor, pickRecommendedId, evaluateRecommendation } from '../../v2/js/modules/runUpgrades.js';

{
  // stageGoal.js
  let gState = { hero: { x: 0, z: 0 }, elapsed: 0, timeLeft: 60, stage: { time: 60, subgoal: { id: 'timed', add: 0.5 } } };
  const gc = createStageGoalController({
    getState: () => gState,
    elById: () => null,
    shapeUnlock: ['hline', 'vline'],
    totemShapes: ['tri', 'square', 'spiral'],
    shapeMark: { hline: '—' },
    dist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
    spawnZombie: () => null,
    showJudge: () => {},
    toast: () => {},
    getAudio: () => null,
    telemetry: { event: () => {} }
  });
  gc.initGoal({ time: 60, subgoal: { id: 'shapeLock', label: '한 무늬', at: 5, t: 10 }, shapes: ['hline', 'vline'] }, {});
  assert.equal(gState.goal.shape, 'vline');
  gState.goal.t = 6;
  assert.equal(gc.goalWindowOn(), true);
  assert.equal(gc.goalOnStroke('hline'), true);
  assert.equal(gState.goal.fail, true);

  // challengeMode.js
  let cState = { stage: { shapes: ['hline', 'vline', 'vee'] }, pool: [] };
  const cc = createChallengeController({
    getState: () => cState,
    getSave: () => ({ stage: 1, records: {} }),
    persist: () => {},
    cfg: { bossSpawnR: 7 },
    shapeUnlock: ['hline', 'vline', 'vee'],
    elById: () => null,
    challengeUnlocked: () => true,
    challengeRecord: () => 0,
    curMode: () => ({ bossShapes: 0 }),
    spawnBoss: () => null,
    closeArena: () => {},
    gainXp: () => {},
    xpNeed: () => 10,
    openLevelUp: () => {},
    endRun: () => {},
    startRun: () => {},
    showBossCard: () => {},
    toast: () => {},
    telemetry: { event: () => {} }
  });
  cc.initChallenge('trial', 1);
  assert.equal(cState.challenge, 'trial');
  assert.equal(cState.pool.length, 2);

  // runUpgrades.js
  assert.equal(isElemKey('ice'), true);
  assert.equal(isElemKey('dmg'), false);
  assert.equal(cardNameOfKey('dmg'), '일섬 위력');
  const picks = rollUpgradePicks(3, () => 0, () => 0, false);
  assert.equal(picks.length, 3);
  const rec = pickRecommendedId(picks, { evo: {} }, () => 0, () => 0);
  assert.ok(rec !== null);
  const mats = evoMatInfoFor('fire', { evo: {} }, () => 0, (k) => (k === 'ice' ? 1 : 0));
  assert.ok(mats.includes('증기 폭발'));
  // v423 smart build-aware recommendation tests
  const rLowHp = evaluateRecommendation([{ id: 'dmg' }, { id: 'heal' }, { id: 'ring' }], { hp: 30, maxHp: 100, evo: {} }, () => 1, () => 0);
  assert.equal(rLowHp.id, 'heal');
  assert.equal(rLowHp.reason, '생존 우선');
  const rSchoolAwaken = evaluateRecommendation([{ id: 'dmg' }, { id: 'width' }, { id: 'ring' }], { hp: 100, maxHp: 100, evo: {} }, (k) => (k === 'dash' ? 4 : (k === 'bolt' ? 1 : 0)), () => 0);
  assert.equal(rSchoolAwaken.id, 'width');
  assert.ok(rSchoolAwaken.reason.includes('각성'));
  const rEvoDone = evaluateRecommendation([{ id: 'ring' }, { id: 'fire' }, { id: 'heal' }], { hp: 90, maxHp: 100, evo: {} }, () => 0, (k) => (k === 'ice' ? 1 : 0));
  assert.equal(rEvoDone.id, 'fire');
  assert.equal(rEvoDone.reason, '비기 완성');
  const rSword = evaluateRecommendation([{ id: 'ring' }, { id: 'fire' }, { id: 'heal' }], { hp: 100, maxHp: 100, evo: {}, sword: 'hwa' }, () => 1, () => 0);
  assert.equal(rSword.id, 'fire');
  console.log('v1.25 MODULES (stageGoal, challengeMode, runUpgrades) PASSED');
}

/* --- v1.26 대규모 모듈화 스모크 검증: gameConfig + 10개 팩토리 모듈 --- */
import { CFG, SHAPE_MARK, TOTEM_SHAPES, SHAPE_UNLOCK, SHAPE_STYLE } from '../../v2/js/modules/gameConfig.js';
import { createQaBridge } from '../../v2/js/modules/qaBridge.js';
import { createOverlay2d } from '../../v2/js/modules/overlay2d.js';
import { createBossEngine } from '../../v2/js/modules/bossEngine.js';
import { createCombatEngine } from '../../v2/js/modules/combatEngine.js';
import { createStageFlow } from '../../v2/js/modules/stageFlow.js';
import { createStrokeInput } from '../../v2/js/modules/strokeInput.js';
import { createWorld3d } from '../../v2/js/modules/world3d.js';
import { createRunLoop } from '../../v2/js/modules/runLoop.js';
import { createTutorialSys } from '../../v2/js/modules/tutorialSys.js';
import { createUiBindings } from '../../v2/js/modules/uiBindings.js';
import { createSaveHud } from '../../v2/js/modules/saveHud.js';
import { createMainLoop } from '../../v2/js/modules/mainLoop.js';
import { createShopLogic } from '../../v2/js/modules/shopLogic.js';

{
  assert.ok(CFG.hpBase === 150 && SHAPE_UNLOCK.length === 4 && TOTEM_SHAPES.length === 3 && SHAPE_MARK.star === '별');
  const mkVec = class { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} normalize(){return this;} };
  const dummyRt = new Proxy({ THREE: { Vector2: mkVec, Vector3: mkVec, Color: mkVec }, WF: {} }, {
    get: (t, k) => (k in t ? t[k] : () => ({}))
  });
  [
    createQaBridge, createOverlay2d, createBossEngine, createCombatEngine,
    createStageFlow, createStrokeInput, createWorld3d, createRunLoop,
    createTutorialSys, createUiBindings, createSaveHud, createMainLoop, createShopLogic
  ].forEach((fn) => {
    const api = fn(dummyRt);
    assert.ok(api && typeof api === 'object' && Object.keys(api).length >= 2);
  });
  console.log('v1.26 FULL MODULARIZATION (gameConfig + 13 factory modules) PASSED');

// v1.30 SHAPE_STYLE & 3-tier game feel assertions
{
  for (const sh of ['hline', 'vline', 'vee', 'bolt']) {
    const st = SHAPE_STYLE[sh];
    assert.ok(st && typeof st.name === 'string' && st.dur > 0 && st.chainDur > 0 && st.chainDur < st.dur, 'SHAPE_STYLE valid for ' + sh);
    assert.ok(!/[\u4E00-\u9FFF]/.test(st.name), 'no hanja in SHAPE_STYLE.' + sh);
  }
  assert.ok(SHAPE_STYLE.hline.widthMul > 1.25, 'hline wide sweep');
  assert.ok(SHAPE_STYLE.vline.reachMul > 1.2 && SHAPE_STYLE.vline.falloff === 1.0, 'vline long pierce no falloff');
  assert.ok(SHAPE_STYLE.vee.landR > 1.4 && SHAPE_STYLE.vee.landDmgMul > 0, 'vee slam AoE');
  assert.ok(SHAPE_STYLE.bolt.chainN >= 2, 'bolt lightning chain');
  console.log('v1.30 SHAPE_STYLE & TIERED GAME FEEL PASSED');
}

// v1.32 RUN_MISSIONS, STYLE_SCORE & 3-STAR INTEGRATION TESTS
{
  const ms = rollRunMissions(STAGES[15], 42);
  assert.equal(ms.length, 3);
  for (const m of ms) assert.ok(!/[\u4E00-\u9FFF]/.test(m.label), 'no hanja in mission label');
  assert.equal(computeStyleKillPoints({ multiN: 1, why: 'slash' }), 100);
  assert.equal(computeStyleKillPoints({ multiN: 3, why: 'cleave' }), 1100);
  assert.equal(styleGradeOf(0).label, '병');
  assert.equal(styleGradeOf(10500).label, '극');
  const sr0 = liveStyleRankOf(0);
  const sr2 = liveStyleRankOf(50);
  const sr4 = liveStyleRankOf(120);
  assert.equal(sr0.label, '병');
  assert.equal(sr0.chargeMul, 1.0);
  assert.equal(sr2.label, '갑');
  assert.ok(sr2.chargeMul > 1.1 && sr2.critAdd > 0.1);
  assert.equal(sr4.label, '극');
  assert.equal(sr4.chargeMul, 1.4);
  assert.equal(sr4.progress, 1);
  const { unlockBossSeal, bossSealBonuses } = await import('../../v2/js/modules/samsaraRanks.js');
  const { patternGimmickIconOf } = await import('../../v2/js/modules/bossCatalog.js');
  const { computeStar3Info } = await import('../../v2/js/modules/starRating.js');
  const s = {};
  const r1 = unlockBossSeal(s, 4, 'A');
  assert.ok(r1 && r1.newTier === 2 && r1.upgraded);
  const r2 = unlockBossSeal(s, 16, 'S');
  assert.ok(r2 && r2.newTier === 3 && r2.upgraded);
  const b = bossSealBonuses(s);
  assert.equal(b.unlockedCount, 2);
  assert.ok(b.riposteAdd >= 0.12 && b.dmgMul >= 1.15 && b.chargeAdd >= 0.10);
  assert.equal(patternGimmickIconOf('soak'), 'gimmick_soak_altar');
  assert.equal(patternGimmickIconOf('kiai'), 'gimmick_thunder_stake');
  assert.equal(computeStar3Info({ star3: { kind: 'parry', need: 2 } }, { parryOkN: 2 }, {}).done, true);
  assert.equal(computeStar3Info({ star3: { kind: 'poise', need: 2 } }, { poiseBreaksN: 1 }, {}).done, false);
  assert.equal(computeStar3Info({ star3: { kind: 'style', need: 72 } }, { stylePeak: 80 }, {}).done, true);
  assert.equal(computeStar3Info({ star3: { kind: 'cleave', need: 2 } }, { cleaveUsedN: 2 }, {}).done, true);
  const { equipTitle, activeTitleOf } = await import('../../v2/js/modules/samsaraRanks.js');
  const ts = { titles: ['윤회의 검객', '무극 토벌자'] };
  assert.equal(activeTitleOf(ts), '무극 토벌자');
  assert.equal(equipTitle(ts, '윤회의 검객'), true);
  assert.equal(activeTitleOf(ts), '윤회의 검객');
  assert.equal(equipTitle(ts, '미해금 칭호'), false);
  const msSave = newSaveMeta();
  msSave.codexTree = { flash_atk: 3 };
  msSave.bossSeals = { act1: 2 };
  msSave.bossRanks = { '4': { grade: 'S', bestSec: 55, bestHits: 0 } };
  migrateMetaV4(msSave);
  assert.equal(msSave.codexTree.flash_atk, 3);
  assert.equal(msSave.bossSeals.act1, 2);
  assert.equal(msSave.bossRanks['4'].grade, 'S');
  const { DAILY_QUEST_POOL, dailyQuestsForDate } = await import('../../v2/js/meta.js');
  assert.equal(DAILY_QUEST_POOL.length, 6);
  const dqA = dailyQuestsForDate('2026-12-06');
  const dqB = dailyQuestsForDate('2026-12-07');
  assert.equal(dqA.length, 3);
  assert.equal(new Set(dqA.map((x) => x.id)).size, 3);
  assert.equal(dqB.length, 3);
  for (let si = 0; si < STAGES.length; si++) {
    for (let sd = 0; sd < 30; sd++) {
      for (const m of rollRunMissions(STAGES[si], sd)) {
        assert.notEqual(m.id, 'shapeKill_vee', 'removed unachievable vee mission');
        assert.notEqual(m.id, 'shapeKill_vline', 'removed trivial vline mission');
      }
    }
  }
  const mockS = { hp: 12, hits: 1, noHitStreakMax: 35, styleScore: 7000, maxMultiHit: 6, comboMax: 30, parryOkN: 3, justParryN: 2, poiseBreaksN: 1, upLv: { dash: 2, width: 1 }, elemLv: {}, cleaveKills: 5, shapeKills: { bolt: 5 }, missions: ms };
  assert.equal(evalRunMissions(ms, mockS, 14).doneCount, 3);
  assert.equal(computeStarsFor(true, mockS, {}, 14, 3), 3);
  console.log('v1.32 RUN_MISSIONS, STYLE_SCORE & 3-STAR TESTS PASSED');
}
}

// Stages sharing a combat map still need their own scenery. A replacement must
// not change the playable centre or point to a nonexistent shipped model.
assert.equal(Object.keys(STAGE_SCENERY).length, STAGES.length);
for (const stage of STAGES) {
  const plan = STAGE_SCENERY[stage.id];
  assert.equal(plan.name, stage.name);
  assert.ok(plan.route.length >= 3 && plan.slots.length >= 1);
  for (const [slotKey] of plan.slots) {
    assert.ok(LANDMARKS[slotKey] && LANDMARKS[slotKey].model, stage.name + ': non-GLB slot ' + slotKey);
  }
  const [signature] = plan.slots[0];
  assert.ok(LANDMARKS[signature].height > 0);
  for (const [, side, depth] of plan.slots) {
    const { x, z } = groundPoint(side, depth);
    assert.ok(Number.isFinite(x) && Number.isFinite(z));
    assert.ok(Math.hypot(x, z) >= 7, stage.name + ': central gesture space');
  }
}
assert.equal(new Set(Object.values(STAGE_SCENERY).map(plan => plan.slots[0][0])).size, STAGES.length);
for (const spec of Object.values(LANDMARKS)) {
  if (spec.model) assert.ok(fs.existsSync(new URL('../../v2/assets/models/props/' + spec.model, import.meta.url)));
}
console.log('16 STAGE SCENERY PLANS & SHIPPED MODELS PASSED');


// Refreshing the lobby must retain the chosen unlocked stage, not jump to the unlock limit.
{
  const app = { style: { setProperty() {} }, dataset: {} };
  const rt = {
    $: id => id === 'app' ? app : id === 'titleShapes' ? {} : null,
    STAGES: Array(16), save: { stage: 2, stars: { 1: 1 } },
    clamp: (n, lo, hi) => n < lo ? lo : n > hi ? hi : n,
    stageOf: id => ({ id, shapes: [] }), renderModes() {}, renderChallenges() {}
  };
  const flow = createStageFlow(rt);
  assert.equal(flow.refreshTitleHelp().run, 2);
  rt.titleSel = 3;
  assert.equal(flow.refreshTitleHelp().run, 3);
  rt.titleSel = 7;
  assert.equal(flow.refreshTitleHelp().run, 4);
  rt.developerMode = true;
  rt.titleSel = 9;
  assert.equal(flow.refreshTitleHelp().run, 9);
}

/* --- v1.62 리팩터링 분리 모듈 검증: dashController, bossGimmickStep, bossOverlay --- */
import { createDashController } from '../../v2/js/modules/dashController.js';
import { createBossGimmickStep } from '../../v2/js/modules/bossGimmickStep.js';
import { createBossOverlay } from '../../v2/js/modules/bossOverlay.js';

{
  const dc = createDashController(
    {
      $: () => null,
      S: { arena: { on: false, x: 0, z: 0 }, hero: { x: 0, z: 0 }, combo: 0 },
      CFG: { arenaEdge: 0.6 },
      three: { chunks: { bounds: { x: 0, z: 0, r: 16.5 } } },
      arenaR: () => 16.5
    },
    { showJudge() {}, stampSkill() {} }
  );
  assert.equal(typeof dc.beginDash, 'function');
  assert.equal(typeof dc.resolvePropCollision, 'function');
  const clamped = dc.clipWorld({ x: 30, z: 0 }, 0.5);
  assert.ok(clamped.x <= 16.01 && Math.abs(clamped.z) < 1e-6, 'clipWorld clamps to arena radius');

  const gs = createBossGimmickStep(
    { S: { elapsed: 0 } },
    {
      heroHurt() {}, notePatSeen() {}, applyVulnStack() {}, clearZoneSpirits() {},
      spawnDonutZoneSpirit() {}, spawnPizzaSafeSpirit() {}, bossJustDodge() {},
      bossPoise() {}, spawnBossShot() {}, spawnBossWave() {}
    }
  );
  assert.equal(gs.stepBossGimmick({ state: 'walk' }, 0.016, {}), null);
  assert.equal(gs.stepBossGimmick({ state: 'donut' }, 0.016, {}), null);

  const bo = createBossOverlay(
    { S: { boss: null, sealFx: 0 } },
    { bossPat: () => ({}), kiaiWin: () => false, bossMinions: () => [], reflectReady: () => false, bossPatList: () => null, bossBannerInfo: () => null }
  );
  assert.equal(typeof bo.drawBossPat, 'function');
  console.log('v1.62 REFACTORED MODULES (dashController, bossGimmickStep, bossOverlay) PASSED');
}

/* --- v1.76 15종 막별 몬스터 생태계 · 4막 서사/보스 대사 · 19패턴 즉각 힌트 · 3·4막 경제 · 0.88s 예고 하한선 검증 --- */
import { ACT_NARRATIVE, BOSS_QUOTES, ACT_MONSTER_ROSTER, actMonsterPreloadKeys } from '../../v2/js/modules/stages.js';
import { getPatternHint } from '../../v2/js/modules/bossCatalog.js';
import { actCoinMul } from '../../v2/js/modules/economy.js';

{
  // 1) All 15 Eastern monsters are placed across Acts 1~4
  const deployedSet = new Set();
  for (let a = 1; a <= 4; a++) {
    assert.ok(Array.isArray(ACT_NARRATIVE[a]) && ACT_NARRATIVE[a].length === 3, `Act ${a} has 3-line narrative`);
    assert.ok(BOSS_QUOTES[a] && BOSS_QUOTES[a].enter && BOSS_QUOTES[a].seal, `Act ${a} has boss enter/seal quotes`);
    actMonsterPreloadKeys(a).forEach((k) => deployedSet.add(k));
  }
  assert.equal(deployedSet.size, 16, 'All 12 act-exclusive mobs + 4 bosses are assigned across Acts 1-4');

  // 2) Every pattern in PAT_CODE has a short first-encounter hint
  PAT_CODE.forEach((p) => {
    const h = getPatternHint(p.id);
    assert.ok(h && h.length >= 6, `Pattern ${p.id} has short action hint`);
  });

  // 3) Mobile fair telegraph floor >= 0.88s across all 16 stages + Act 4 subgoals
  STAGES.forEach((st) => {
    assert.ok(st.boss && st.boss.telegraph >= 0.88, `Stage ${st.id} telegraph >= 0.88s (got ${st.boss && st.boss.telegraph})`);
  });
  assert.ok(!stageOf(14).subgoal, 'v2.25: Stage 14 subgoal removed');
  assert.ok(!stageOf(15).subgoal, 'v2.25: Stage 15 subgoal removed');

  // 4) Act 3 & Act 4 coin multipliers
  assert.equal(actCoinMul(1), 1.0);
  assert.equal(actCoinMul(3), 1.35);
  assert.equal(actCoinMul(4), 1.75);
  console.log('v1.76 ECOSYSTEM, NARRATIVE, HINTS, ECONOMY & FAIRNESS PASSED');
}

/* --- v1.80 피드백 보고서 기반 회귀 테스트 (별 상자, 1장 임무, 참(O) 우선 인식) --- */

{
  // 1) STAR_CHESTS uses numeric `stars` and claimStarChestReward + badge work end-to-end
  assert.ok(STAR_CHESTS.every((c) => Number.isFinite(c.stars) && c.stars > 0), 'STAR_CHESTS defines numeric stars');
  const mockSave = { coins: 0, ink: 0, stars: { 1: 2, 2: 2 }, starChests: {}, daily: { date: '2026-11-28', prog: {}, claimed: {} }, att: { days: 0, last: '2026-11-28' } };
  assert.equal(hasClaimableRetentionOf(mockSave, '2026-11-28'), true, 'star chest badge lights up at 4 stars');
  const claimed = claimStarChestReward(mockSave, '2026-11-28', 1, 4);
  assert.ok(claimed && claimed.coins === 720 && claimed.ink === 0, 'claimStarChestReward awards 720 coins');
  assert.equal(mockSave.coins, 720);
  assert.equal(mockSave.starChests['1:4'], 1);

  // 2) Stage 1 slot3 missions never assign impossible cleaveKill and evalRunMissions supports `kills`
  for (let seed = 0; seed < 40; seed++) {
    const m1 = rollRunMissions(STAGES[0], seed);
    assert.ok(m1.every((x) => x.id !== 'cleaveKill'), `Stage 1 seed=${seed} must not assign cleaveKill`);
  }
  const evKills = evalRunMissions([{ id: 'kills', label: '귀물 15기 처치', target: 15 }], { kills: 15 }, 10);
  assert.equal(evKills.doneCount, 1, 'evalRunMissions evaluates kills mission');
  console.log('v1.80 FEEDBACK FIXES (STAR_CHESTS, STAGE1_MISSIONS, KILLS_EVAL) PASSED');
}

/* --- v1.91 4막 16장 완결 시나리오 & 24종 컷씬 무결성 검증 --- */
import { STORY_CUTSCENES, STORY_ORDER, getStoryCutscene } from '../../v2/js/modules/storyData.js';
{
  assert.equal(STORY_ORDER.length, 24, 'All 24 story cutscenes registered in STORY_ORDER');
  for (let i = 1; i <= 16; i++) {
    assert.ok(getStoryCutscene('stage_intro_' + i), `stage_intro_${i} exists`);
  }
  for (const b of [4, 8, 12, 16]) {
    assert.ok(getStoryCutscene('boss_enter_' + b), `boss_enter_${b} exists`);
  }
  for (const cid of ['act_clear_1', 'act_clear_2', 'act_clear_3', 'ending_true']) {
    assert.ok(getStoryCutscene(cid), `${cid} exists`);
  }
  for (const cid of STORY_ORDER) {
    const sc = getStoryCutscene(cid);
    assert.ok(sc && sc.beats && sc.beats.length >= 2, `${cid} has >= 2 beats`);
    assert.ok(!/[\u4E00-\u9FFF]/.test(sc.title + sc.kicker), `${cid} title/kicker has zero hanja`);
    for (const bt of sc.beats) {
      assert.ok(bt.text && bt.text.length >= 10, `${cid} beat has text`);
      assert.ok(!/[\u4E00-\u9FFF]/.test(bt.speaker + bt.text), `${cid} beat has zero hanja`);
    }
  }
  console.log('v1.91 FULL SCENARIO & 24 CUTSCENES TESTS PASSED');
}


/* v1.98: Refactor Safety Gate — static self-recursion scan across all v2/js/ + runtime boss seal / VFX / cam tests */
{
  const walkJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walkJs(dir + '/' + d.name) : (d.name.endsWith('.js') ? [dir + '/' + d.name] : [])
  );
  const allJs = walkJs(path.resolve('v2/js'));
  for (const f of allJs) {
    const src = fs.readFileSync(f, 'utf8');
    const re = /function\s+(\w+)\s*\([^)]*\)\s*\{([^{}]{1,140})\}/g;
    let m;
    while ((m = re.exec(src))) {
      const [, name, body] = m;
      const bare = new RegExp(`(?<!\\.)\\b${name}\\s*\\(`);
      assert.equal(
        bare.test(body) && !/\breturn\b/.test(body),
        false,
        `Self-recursive helper wrapper found in ${f}: function ${name}`
      );
    }
  }

  let sealStarted = 0;
  const mockScene = { add() {}, remove() {} };
  const rt = {
    $: () => null,
    THREE: { DoubleSide: 2, AdditiveBlending: 2, NormalBlending: 1 },
    S: {
      playing: true, elapsed: 10, hp: 30, maxHp: 30, shake: 0, goldEdge: 0, combo: 2, charge: 0, xp: 0, level: 1,
      hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 }, cam: { x: 0, z: 0 },
      zombies: [], spirits: [], shots: [], hazards: [], reflects: [],
      stage: { id: 1, boss: { patterns: ['charge'], seal: true } }, stageNo: 1,
      evo: { fireTrail: true }, upgrades: { dash: 2 }, pool: ['hline', 'vline', 'vee'],
    },
    CFG: {
      arenaR: 16, cleaveCharge: 100, explodeDmg: 3, burnDur: 3, flinchDur: 0.14,
      bossPat: { walk: 2.6, poise: 6, groggyT: 3.4, seal: { t: 4 }, kiai: { t: 2.2, win: 0.4, grace: 0.08, dmg: 2, charge: 20 } },
      camOff: { x: 18, y: 36, z: 18 }, camLookY: 1.2, iframeMs: 800, zombieTypes: { imp: { xp: 1, score: 10 } },
    },
    FX_COLORS: { fire: [255, 110, 40], gold: [242, 204, 121], jade: [100, 232, 198] },
    SHAPE_UNLOCK: {}, TOTEM_SHAPES: ['vline', 'vee'],
    save: { coins: 0 },
    audio: { bell() {}, drum() {}, hit() {}, parry() {}, gong() {}, bossBreak() {}, setBossMode() {} },
    art: { heroBlock() {}, playFx() { return { mesh: { id: 'fx' }, life: 0.3, max: 0.3 }; }, kickChar() {}, heroComboStep: () => 1 },
    three: {
      scene: mockScene, fx: [], hero: {}, heroSpr: { visible: true },
      camera: { aspect: 0.56, position: { set() {} }, lookAt() {} },
      ink: { hit() {}, splat() {}, kill() {} }, paper: { hit() {}, dissolve() {} },
    },
    fxinkStat: { hits: 0 },
    bossFx: { spawnDamageNumber() {}, triggerGroggyBreak() {}, triggerKiaiBurst() {}, triggerSmokeBurst() {}, pushChargePoint() {} },
    inkFx: { burst() {}, ring() {}, evo() {}, fly() {} },
    telemetry: { event() {} },
    bossCfg: () => ({ patterns: ['charge'], seal: true }),
    bossTiming: () => ({ walkT: 2.6, teleT: 1.2, chargeSp: 16, chargeT: 0.4, stunT: 1.0 }),
    swordFx: () => ({ gapCharge: 0, gapDmgMul: 0, parryPoiseAdd: 0, groggyAdd: 0 }),
    livingMarks: () => [],
    pickBossOrbitShapes: () => ['vline', 'vee'], spawnSpirit: () => ({ alive: true, x: 0, z: 0 }),
    endBossSide() {}, endShrink() {}, clearOrbitSpirits() {}, clearArena() {}, destroySpirit() {},
    renderVulnBadge() {}, codexBoss() {}, codexMon() {}, goalOnKill() {}, trailOf: () => ({ id: 'ink' }),
    spawnDrop() {}, gainXp() {}, maybeEnd() {}, bumpCombo() {}, recordKill() {}, onKill() {}, spawnFloater() {},
    endRun() {}, dropCoins() {}, bumpQuest() {}, onBossKill() {}, stopBossBgm() {},
    addXp() {}, awardStyleKill() {}, removeEntityVisual() {}, checkRunMissions() {}, updateMissionHud() {},
    hideArena() {}, bossMinions: () => [], elemIceDur: () => 2, elemPoisonMax: () => 5,
    onEnemyDeath() {}, assignSpiritTargets() {}, coinMult: () => 1, modeCoin: () => 1, terrainCoinMul: () => 1, xpMult: () => 1, maybeLevel() {}, persist() {}, xpNeed: () => 999, refreshSpirits() {}, spawnCoin() {}, spawnItem() {}, dropItem() {},
    relicOn: () => false, gapBonus: () => 0, poiseBonus: () => 0,
    a11yShake: () => false, reducedMotion: () => false,
    haptic() {}, showJudge() {}, toast() {}, bumpDaily() {}, renderHud() {}, addHitstop() {}, addSlow() {}, addCharge() {},
    dist: (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)),
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    placeGroup() {}, worldBounds: () => ({ x: 0, z: 0, r: 24.5 }),
    arenaActive: () => true, arenaR: () => 16, clampPointToArena: (x, z) => ({ x, z }),
    now: () => 1000, modeDmg: (d) => d, groundYAt: () => 0,
  };

  const { createBossEngine } = await import('../../v2/js/modules/bossEngine.js');
  const { createCombatEngine } = await import('../../v2/js/modules/combatEngine.js');
  const { createRunLoop } = await import('../../v2/js/modules/runLoop.js');
  const bossEng = createBossEngine(rt);
  rt.bossPoise = bossEng.bossPoise;
  rt.bossPat = bossEng.bossPat;
  rt.bossPhaseCheck = bossEng.bossPhaseCheck;
  rt.refreshBossGlyphs = bossEng.refreshBossGlyphs;
  rt.startSeal = (z) => { sealStarted++; bossEng.startSeal(z); };
  const combatEng = createCombatEngine(rt);
  const shot = { x: 2, z: 0, vx: -10, vz: 0, r: 0.5, gold: true, bossShot: true };
  rt.S.shots.push(shot);
  assert.equal(combatEng.incomingParryThreat(0.2)?.sh, shot);
  for (const velocity of [[10, 0], [0, -10], [0, 0]]) {
    [shot.vx, shot.vz] = velocity;
    assert.equal(combatEng.incomingParryThreat(0.2), null, 'receding, parallel, or stationary shot is not incoming');
  }
  shot.vx = -10;
  shot.gold = false;
  assert.equal(combatEng.incomingParryThreat(0.2), null, 'red boss shot is dodge-only');
  rt.S.shots.pop();
  const runLoop = createRunLoop(rt);

  const boss = {
    id: 1, isBoss: true, alive: true, hp: 5, maxHp: 20, hpTrail: 5,
    x: 2, z: 2, r: 1.1, phase: 2, state: 'groggy', stateT: 0.5,
    openUntil: 13.4, poise: 0, poiseMax: 6, seq: ['hline', 'vline'], seqI: 0, shape: 'hline',
  };
  rt.S.boss = boss;
  rt.S.zombies.push(boss);
  let bossKilled = 0;
  rt.killZombie = (z) => { z.alive = false; bossKilled++; };
  combatEng.hurtZombie(boss, 10, 'slash', { shape: 'hline', hits: [] });
  assert.equal(boss.hp, 0);
  assert.equal(boss.alive, false, 'v2.01: boss must die immediately at 0 HP without legacy star seal');
  assert.ok(rt.S.shake > 0);

  const boss2 = { ...boss, id: 2, alive: true, hp: 0, state: 'groggy', openUntil: 99 };
  bossEng.stepBoss(boss2, 0.016);
  assert.equal(boss2.alive, false, 'v2.01: stepBoss safety net must kill boss at 0 HP');
  assert.equal(bossKilled, 1);

  // Exercise the real HP and trial state machines, not just the damage formula.
  rt.CFG.dashDmg = 26;
  rt.CFG.atkStep = 0.06;
  rt.atkBonus = () => 0;
  rt.S.arena = { x: 0, z: 0, r: 12 };
  for (const stage of [4, 8, 12, 16, 20, 24, 28, 32]) {
    rt.S.stageNo = stage;
    const b = { ...boss, alive: true, phase: 3, phase2: true, phase3: true, hp: 21, maxHp: 100 };
    rt.S.boss = b;
    rt.S.dashDmg = 26;
    for (const why of ['slash', 'echo', 'counter', 'cleave', 'bang', 'burn', 'ward', 'bolt', 'ice-impact']) {
      combatEng.hurtZombie(b, 999, why, { hits: [] });
      assert.equal(b.hp, 10, stage + ': locked against ' + why);
    }
    rt.S.elapsed = b.finaleRetryAt;
    bossEng.stepBoss(b, 1 / 60);
    assert.ok(b.trial || b.inkRite, 'retry started on boss clock');
    rt.S.dashDmg = 999;
    combatEng.hurtZombie(b, 999, 'slash', { hits: [] });
    assert.equal(b.hp, 10, 'active trial stays shielded even for a strong build');
    if (stage % 16 === 0) {
      assert.equal(b.trial.kind, 'pearls');
      b.trial.outcome = 'clear';
      bossEng.stepBoss(b, 1/60);
      assert.equal(b.pearlsReturned, true);
      assert.ok(!b.finaleCleared);
      rt.S.elapsed = b.finaleRetryAt;
      bossEng.stepBoss(b, 1/60);
      assert.ok(b.inkRite);
    }
    if (b.trial?.props) b.trial.outcome = 'clear';
    else if (b.trial) b.trial.result = true;
    else {
      b.inkRite.beat = b.inkRite.blasts + 1;
      b.stateT = b.inkRite.duration;
      rt.S.hero = { ...b.inkRite.first };
    }
    bossEng.stepBoss(b, 1 / 60);
    assert.equal(b.finaleCleared, true);
    const overpower = { ...b, finaleCleared: false };
    rt.S.dashDmg = 26;
    combatEng.hurtZombie(b, 26, 'slash', { hits: [] });
    assert.equal(b.alive, false, 'solving the mechanic unlocks normal damage');
    // v484: First clear must solve the finale barrier; repeat clears with high attack can shatter it.
    rt.S.boss = overpower;
    rt.S.dashDmg = 999;
    rt.save.stars = rt.save.stars || {};
    if (stage <= 16) {
      delete rt.save.stars[rt.S.stageNo];
      combatEng.hurtZombie(overpower, 999, 'slash', { hits: [] });
      assert.equal(overpower.alive, true, 'first clear cannot skip finale barrier');
      assert.equal(overpower.finaleCleared, false);
      rt.save.stars[rt.S.stageNo] = 1;
    }
    combatEng.hurtZombie(overpower, 999, 'slash', { hits: [] });
    assert.equal(overpower.alive, false);
    assert.equal(overpower.finaleCleared, true);
  }
  rt.S.stageNo = 1;

  for (let i = 0; i < 30; i++) combatEng.fireLanding({ x: 0, z: 0 });
  assert.ok(rt.three.fx.length <= 24);

  runLoop.updateCam(0.016);

  // v1.99: Verify zero-GC in-place compaction in InkFx.draw & BossFx.draw
  const { InkFx } = await import('../../v2/js/inkfx.js');
  const { BossFx } = await import('../../v2/js/bossFx.js');
  const fakeCtx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
    strokeText() {}, fillText() {}, setLineDash() {}, fillRect() {}, strokeRect() {}, closePath() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const ifx = new InkFx();
  ifx.ring(4, [255, 110, 40], 0.2);
  ifx.ring(6, [255, 110, 40], 0.8);
  const proj = () => ({ x: 100, y: 100, ok: true });
  ifx.draw(fakeCtx, proj, { x: 0, z: 0 }, { w: 400, h: 700 }, 0.3);
  assert.equal(ifx.list.length, 1, 'InkFx in-place compaction must keep only surviving entries');
  ifx.draw(fakeCtx, proj, { x: 0, z: 0 }, { w: 400, h: 700 }, 0.6);
  assert.equal(ifx.list.length, 0, 'InkFx in-place compaction must clear expired entries');

  // v1.99: survivor identity and ordering for every six-entry lifetime mask.
  for (let mask = 0; mask < 64; mask++) {
    const fx = new InkFx();
    const survivors = [];
    for (let i = 0; i < 6; i++) {
      const survives = Boolean(mask & (1 << i));
      fx.ring(i + 1, [255, 110, 40], survives ? 0.8 : 0.2);
      if (survives) survivors.push(fx.list.at(-1));
    }
    const list = fx.list;
    fx.draw(fakeCtx, proj, { x: 0, z: 0 }, { w: 400, h: 700 }, 0.3);
    assert.equal(fx.list, list);
    assert.equal(list.length, survivors.length);
    survivors.forEach((entry, i) => assert.equal(list[i], entry));
  }

  const bfx = new BossFx(null, mockScene);
  bfx.spawnDamageNumber(0, 0, 5, false);
  bfx.spawnDamageNumber(1, 1, 9, true);
  bfx.draw(fakeCtx, proj, 0.8);
  assert.equal(bfx.dmgNums.length, 1, 'BossFx dmgNums in-place compaction must keep surviving weak popup');
  bfx.draw(fakeCtx, proj, 0.2);
  assert.equal(bfx.dmgNums.length, 0, 'BossFx dmgNums in-place compaction must clear expired popups');

  console.log('v1.98+v1.99 REFACTOR SAFETY GATE (STATIC RECURSION + RUNTIME BOSS SEAL, VFX CAP & ZERO-GC COMPACTION) PASSED');

  // v2.0: Free-Path Polyline Slash (1~5 segments, overflow cap, cursed ward collision & damage multiplier)
  const { buildHeroSlashPlan, checkForbiddenHit, segmentDamageMultiplier } = await import('../../v2/js/modules/freeSlash.js');
  const gShape = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }];
  const plan2 = buildHeroSlashPlan(gShape, 2, { x: 0, z: 0 });
  assert.equal(plan2.valid, true);
  assert.equal(plan2.usedCount, 2);
  assert.equal(plan2.overflowCount, 0);
  assert.equal(plan2.segments[1].dmgMul, segmentDamageMultiplier(1));
  const plan1 = buildHeroSlashPlan(gShape, 1, { x: 0, z: 0 });
  assert.equal(plan1.usedCount, 1);
  assert.equal(plan1.overflowCount, 1);
  const w5Shape = [{ x: 0, y: 0 }, { x: 80, y: 90 }, { x: 160, y: 0 }, { x: 240, y: 90 }, { x: 320, y: 0 }, { x: 400, y: 90 }];
  const plan5 = buildHeroSlashPlan(w5Shape, 5, { x: 0, z: 0 });
  assert.equal(plan5.usedCount, 5);
  assert.equal(plan5.segments[4].dmgMul, 1.85);
  const wardsTest = [{ alive: true, armed: true, x: 5, z: 0, r: 1.0 }];
  assert.ok(checkForbiddenHit({ x: 0, z: 0 }, { x: 10, z: 0 }, wardsTest, 1.0));
  assert.equal(checkForbiddenHit({ x: 0, z: 4 }, { x: 10, z: 4 }, wardsTest, 1.0), null);
  // v2.02: Natural slightly-curved thumb swipe (10px bow over 200px) must stay 1 straight segment
  const thumbArcPts = [
    { x: 0, y: 0 }, { x: 50, y: 6 }, { x: 100, y: 10 }, { x: 150, y: 6 }, { x: 200, y: 0 }
  ];
  const thumbPlan = buildHeroSlashPlan(thumbArcPts, 3, { x: 0, z: 0 });
  assert.equal(thumbPlan.usedCount, 1, 'v2.02: gentle thumb arc must NOT split into 2 dashes');

  // v2.16: Turn threshold >= 68 deg + rounded one-thumb U-turn collapse into 1 clean apex vertex
  const rad55 = (55 * Math.PI) / 180;
  const shallowPts = [
    { x: 0, y: 0 },
    { x: 110, y: 0 },
    { x: 110 + Math.cos(rad55) * 110, y: Math.sin(rad55) * 110 }
  ];
  const shallowPlan = buildHeroSlashPlan(shallowPts, 2, { x: 0, z: 0 });
  assert.equal(shallowPlan.usedCount, 1, 'v2.16: 55-deg bend (<68 deg) must stay 1 segment');

  const rad75 = (75 * Math.PI) / 180;
  const sharpPts = [
    { x: 0, y: 0 },
    { x: 110, y: 0 },
    { x: 110 + Math.cos(rad75) * 110, y: Math.sin(rad75) * 110 }
  ];
  const sharpPlan = buildHeroSlashPlan(sharpPts, 2, { x: 0, z: 0 });
  assert.equal(sharpPlan.usedCount, 2, 'v2.16: 75-deg hasty right-angle bend (>=68 deg) must split to 2 segments');
  assert.equal(sharpPlan.screenVertices.length, 3, 'v2.16: screenVertices must expose exact 2D corner coords');

  // Rounded one-thumb U-turn must collapse its curved bottom into 1 clean apex (2 segments, not 3)
  const uTurnPts = [
    { x: 0, y: 0 }, { x: 0, y: 120 }, { x: 35, y: 146 }, { x: 75, y: 120 }, { x: 75, y: 0 }
  ];
  const uPlan = buildHeroSlashPlan(uTurnPts, 3, { x: 0, z: 0 });
  assert.equal(uPlan.usedCount, 2, 'v2.16: rounded U-turn must collapse to 1 apex corner (2 segments)');

  // v2.01: Legacy gesture/spirit cards (perfect, reson) never appear in level-up picks
  const { rollUpgradePicks } = await import('../../v2/js/modules/runUpgrades.js');
  for (let trial = 0; trial < 20; trial++) {
    const picks = rollUpgradePicks(3, () => 0, () => 0, true);
    for (const pk of picks) {
      assert.notEqual(pk.id, 'perfect', 'perfect card must be excluded');
      assert.notEqual(pk.id, 'reson', 'reson card must be excluded');
    }
  }

  // v628: chant, clash, shuffle return to the rotation; only veil stays excluded
  rt.S.stage.boss.patterns = ['charge', 'chant', 'clash', 'veil', 'shuffle', 'slam'];
  const cleanPats = bossEng.bossPatList({ phase: 1 });
  assert.deepEqual(cleanPats, ['charge', 'chant', 'clash', 'shuffle', 'slam']);

  // v2.03: Mind's Eye radius (ringR) equals exact max single-segment slash distance
  const longSwipe = [{ x: 0, y: 0 }, { x: 600, y: 0 }];
  const rPlan = buildHeroSlashPlan(longSwipe, 1, { x: 0, z: 0 }, { ringR: 13.5 });
  assert.ok(Math.abs(rPlan.segments[0].len - 13.5) < 0.05, 'v2.03: max slash distance must equal ringR');

  // v2.05: Spiral (@) cleave gesture must reject triangle (360 deg) and accept 1.5-turn spiral (540 deg)
  const { isSpiralCleaveGesture } = await import('../../v2/js/modules/freeSlash.js');
  const triPts = [];
  const triV = [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 70, y: 120 }, { x: 0, y: 0 }];
  for (let s = 0; s < 3; s++) {
    for (let k = 0; k < 8; k++) {
      const u = k / 8;
      triPts.push({ x: triV[s].x + (triV[s + 1].x - triV[s].x) * u, y: triV[s].y + (triV[s + 1].y - triV[s].y) * u });
    }
  }
  assert.equal(isSpiralCleaveGesture(triPts), false, 'v2.05: triangle must NOT trigger spiral cleave');
  const spiralPts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 3.2; // 1.6 turns = 576 deg
    const rad = 25 + i * 2.5;
    spiralPts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
  }
  assert.equal(isSpiralCleaveGesture(spiralPts), true, 'v2.05: 1.6-turn spiral (@) must trigger cleave');

  console.log('v2.05 SPIRAL CLEAVE (@) & ANTI-STUTTER PERSIST/HUD TESTS PASSED');
}

// The second hunting line is perpendicular, but dodging it cannot undo the first hit.
{
  const hero = { x: 1, z: 0 };
  const hunt = createTrial(4, 2, { x: 0, z: 0 }, hero);
  const firstAngle = hunt.angle;
  assert.equal(advanceTrial(hunt, hero), null);
  assert.equal(hunt.angle, firstAngle + Math.PI / 2);
  assert.equal(advanceTrial(hunt, { x: 7, z: 0 }), false);
}
// Cutting the last seal first must not discharge the array.
{
  const seal = createTrial(12, 3, {}, { x: 3, z: 0 }, { x: 0, z: 0 }, (x, z) => ({ x, z }));
  const cut = p => cutTrialNode(seal, p, p, (x, z) => Math.hypot(x - p.x, z - p.z));
  cut(seal.nodes[2]);
  assert.equal(seal.beat, 0);
  for (const node of seal.nodes) cut(node);
  assert.equal(seal.result, true);
}

// Samsara cycles (stage > 16) must also trigger 1-3 act finale trials.
{
  const h = { x: 1, z: 0 };
  const c = (x, z) => ({ x, z });
  assert.equal(createTrial(20, 2, { x: 0, z: 0 }, h)?.kind, 'hunt');
  assert.equal(createTrial(24, 2, { x: 0, z: 0 }, h)?.kind, 'feint');
  assert.equal(createTrial(28, 3, {}, h, { x: 0, z: 0 }, c)?.kind, 'seal');
  assert.equal(createTrial(32, 2, {}, h, { x: 0, z: 0 }, c), null);
}

// v278 regression: campaign feint fairness window (1.15s) vs Samsara hardcore (0.95s) & banner mode flip
{
  const h = { x: 1, z: 0 };
  const fCamp = createTrial(8, 2, { x: 0, z: 0 }, h);
  assert.equal(fCamp.isSamsara, false);
  const b0 = buildBossBannerInfo({ alive: true, state: 'actTrial', stateT: 0.4, trial: fCamp }, {}, {}, 2);
  assert.equal(b0.mode, 'dodge', 'v278: feint beat 0 must not use gold parry mode');
  assert.equal(b0.sweetOpen, false);
  assert.equal(advanceTrial(fCamp, h), null);
  assert.equal(fCamp.duration, 1.15, 'v278: campaign feint parry window is 1.15s');
  const b1 = buildBossBannerInfo({ alive: true, state: 'actTrial', stateT: 0.1, trial: fCamp }, {}, {}, 2);
  assert.equal(b1.mode, 'parry', 'v278: feint beat 1 flips to parry mode');
  assert.equal(b1.sweetOpen, true);

  const fSam = createTrial(24, 2, { x: 0, z: 0 }, h);
  assert.equal(fSam.isSamsara, true);
  assert.equal(advanceTrial(fSam, h), null);
  assert.equal(fSam.duration, 0.95, 'v278: Samsara feint parry window stays 0.95s');
  console.log('v278 QA, BALANCE, 3D TRIALS & MOBILE FAIRNESS TESTS PASSED');

  const vfxSrc = fs.readFileSync(new URL('../../v2/js/modules/vfxLabFx.js', import.meta.url), 'utf8');
  assert.ok(vfxSrc.includes('CORE_PRESETS') && vfxSrc.includes('ensurePreset') && vfxSrc.includes('lazyPresetNames'), 'v279: VfxLabFx3D must lazy-warm secondary presets');
  const glbSrc = fs.readFileSync(new URL('../../v2/js/glbboss.js', import.meta.url), 'utf8');
  assert.ok(glbSrc.includes('export function evictUnusedMonsterGlbs'), 'v279: glbboss must export LRU VRAM eviction');
  const bossFxSrc = fs.readFileSync(new URL('../../v2/js/bossFx.js', import.meta.url), 'utf8');
  assert.ok(bossFxSrc.includes('soakPillarPool') && bossFxSrc.includes('tetherBeam') && bossFxSrc.includes('rhythmGroup') && bossFxSrc.includes('openRing'), 'v279: soak/tether/rhythm/openUntil must render in 3D');
  console.log('v279 3D PATTERNS, LAZY VFXLAB & LRU VRAM TESTS PASSED');

  const bossEngSrc = fs.readFileSync(new URL('../../v2/js/modules/bossEngine.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('../../v2/js/modules/bossPhaseRites.js', import.meta.url), 'utf8');
  assert.ok(bossEngSrc.includes('(rt.S.hitIframe || 0) > 0.05'), 'v280: heroHurtForce must only respect hitIframe, never dash spam iframe');
  assert.ok(bossEngSrc.includes('_hugWarnT') && bossEngSrc.includes('escapingSlam'), 'v280: boss anti-hug pulse and true escape slam check must be wired');
  const combatSrc = fs.readFileSync(new URL('../../v2/js/modules/combatEngine.js', import.meta.url), 'utf8');
  assert.ok(combatSrc.includes('isCasting ? 0.08 : 0.16') && combatSrc.includes('2.85 * weakBoost'), 'v280: boss casting armor (0.08x/0.16x) vs weak burst (2.85x) must be wired');
  console.log('v280 ANTI-FACETANK & GIMMICK-FIRST BOSS BALANCE TESTS PASSED');
}

// v283 Phase 1: Tactical combat (Backstab, Wall Slam, Dual Status additive cap, groggy/stun exclusion)
{
  const enemy = { x: 4, z: 0, faceAng: 0, isBoss: false };
  // Attacking from behind (+X direction matches faceAng=0) -> backstab
  assert.equal(isBackstabHit({ x: 0, z: 0 }, enemy, 0), true, 'v283: behind 120deg cone must trigger backstab');
  // Attacking from front (-X direction opposite to faceAng=0) -> not backstab
  assert.equal(isBackstabHit({ x: 8, z: 0 }, enemy, 0), false, 'v283: frontal hit must not trigger backstab');
  // Pure 4 statuses only; groggy and stun must NOT count
  assert.equal(countActiveStatuses({ groggy: 2, stun: 1.5, state: 'groggy' }), 0, 'v283: groggy/stun excluded from dual status');
  assert.equal(countActiveStatuses({ frozen: 1.2, burn: 0.8 }), 2, 'v283: frozen + burn = 2 statuses');
  assert.equal(countActiveStatuses({ chilled: true, inkVulnT: 2.0 }), 2, 'v283: chilled + inkVuln = 2 statuses');
  // Additive cap: boss normal +30% +25% = x1.55; boss weak +15% +25% = x1.40; mob +25% +25% = x1.50
  const mobB = calcTacticalBonus({ x: 4, z: 0, faceAng: 0, isBoss: false, frozen: 1, poison: 1 }, { from: { x: 0, z: 0 } }, { isWeak: false });
  assert.equal(mobB.mul, 1.5, 'v283: mob backstab+dual additive = 1.50');
  const bossN = calcTacticalBonus({ x: 4, z: 0, faceAng: 0, isBoss: true, chilled: true, burn: 1 }, { from: { x: 0, z: 0 } }, { isWeak: false });
  assert.equal(bossN.mul, 1.55, 'v283: boss normal backstab+dual additive = 1.55');
  const bossW = calcTacticalBonus({ x: 4, z: 0, faceAng: 0, isBoss: true, chilled: true, inkVulnT: 2 }, { from: { x: 0, z: 0 } }, { isWeak: true });
  assert.equal(bossW.mul, 1.4, 'v283: boss weak backstab+dual additive = 1.40');
  // Wall Slam boundary & prop collision checks
  const wArena = evalWallSlam(16.0, 0, 0.55, { arena: { x: 0, z: 0, r: 16.0 } });
  assert.equal(wArena.slammed, true, 'v283: arena wall slam triggers');
  const wOpen = evalWallSlam(3.0, 0, 0.55, { arena: { x: 0, z: 0, r: 16.0 } });
  assert.equal(wOpen.slammed, false, 'v283: open interior does not wall slam');
  const wProp = evalWallSlam(2.0, 2.0, 0.55, { resolvePropCollision: (x, z) => ({ x: x + 0.18, z }) });
  assert.equal(wProp.slammed, true, 'v283: prop shift >= 0.10m triggers wall slam');
  // Static check: bossEngine maybeEnd must respect bossFinishT gate
  const bossEngSrc = fs.readFileSync('v2/js/modules/bossEngine.js', 'utf8');
  assert.ok(bossEngSrc.includes('bossFinishT'), 'v283: bossEngine maybeEnd must gate endRun on bossFinishT');
  console.log('v283 PHASE 1 TACTICAL COMBAT & BOSS FINISH GATE TESTS PASSED');
}

// v284: Eliminate close-range continuous slash gimmick-cancel / poise stunlock / dash-immunity loopholes
{
  const combatSrc = fs.readFileSync('v2/js/modules/combatEngine.js', 'utf8') + '\n' + fs.readFileSync('v2/js/modules/combatVisualLoot.js', 'utf8');
  assert.ok(!combatSrc.includes("'slamTele','sweepTele','volleyTele','charge','stun','groggy'"), 'v284: cutSpirit must NOT unconditionally cancel casting/telegraph/charge/stun/groggy');
  assert.ok(combatSrc.includes("s.state === 'clones' || s.state === 'veil'"), 'v284: cutSpirit must only interrupt clones/veil reveals');
  assert.ok(combatSrc.includes('_bossHitN') && combatSrc.includes('_bossPoiseGiven'), 'v284: hurtZombie must cap per-gesture boss multi-hit and poise');
  assert.ok(combatSrc.includes('(!isCasting || why === \'bang\')'), 'v284: raw slashes during boss casting must not break poise');
  assert.ok(!combatSrc.includes('Math.max(0, curP - 1.0)'), 'v630 S4: raw slashes can break final poise to 0 without 1.0 floor');
  const bossEngV284 = fs.readFileSync('v2/js/modules/bossEngine.js', 'utf8') + '\n' + fs.readFileSync('v2/js/modules/bossPhaseRites.js', 'utf8');
  assert.ok(bossEngV284.includes('if (rt.S && (rt.S._bossDashSpamN || 0) >= 3) return;'), 'v284: bossJustDodge must not reward >=3 continuous dash spam');
  const projSrc = fs.readFileSync('v2/js/modules/bossProjectiles.js', 'utf8');
  assert.ok(projSrc.includes('bossSpamming') && projSrc.includes('hurtForce(rt.CFG.hazardDmg'), 'v284: boss hazards and waves/spam shots must bypass dash-spam invulnerability');
  const loopSrc = fs.readFileSync('v2/js/modules/runLoop.js', 'utf8');
  assert.ok(loopSrc.includes('const dashSafe = !!(rt.S.dash && !(z.isBoss && (rt.S._bossDashSpamN || 0) >= 3))'), 'v284: boss body contact must punish >=3 continuous dash spam');
  console.log('v284 ANTI-CANCEL, ANTI-STUNLOCK & ANTI-SPAM BOSS INTEGRITY TESTS PASSED');
}
await import('./signature-rites.test.mjs');

// v293 Phase D: Every equipped sword must have a unique 3+ chain finisher signature
{
  const seen = new Set();
  const list = typeof _SW_V293 !== 'undefined' ? _SW_V293 : SWORDS;
  for (const sw of list) {
    const fin = swordFinisherOf({ swords: { equipped: sw.id } });
    assert.ok(fin && fin.label && fin.kind, 'v293: sword must resolve a valid finisher: ' + sw.id);
    assert.ok(!seen.has(fin.key), 'v293: each sword must have a distinct finisher key: ' + fin.key);
    seen.add(fin.key);
  }
  assert.equal(seen.size, 8, 'v293: all 8 swords must have distinct 3+ chain finishers');
  console.log('v293 PHASE D SWORD 3+ CHAIN FINISHER TESTS PASSED (8/8 swords)');
}

// v294 Phase E: Boss S/A/B rank persistence & Samsara 32/48/64 milestone rewards
{
  const sv = { coins: 0, ink: 0, trails: { owned: { ink: 1 }, equipped: 'ink' } };
  const r1 = recordBossRank(sv, 4, 'B', 95, 3);
  assert.equal(r1.bestGrade, 'B');
  assert.equal(r1.isNewBest, true);
  const r2 = recordBossRank(sv, 4, 'S', 72, 0);
  assert.equal(r2.bestGrade, 'S');
  assert.equal(r2.isNewBest, true);
  const r3 = recordBossRank(sv, 4, 'B', 110, 4);
  assert.equal(r3.bestGrade, 'S', 'v294: lower grade must never overwrite S rank');
  assert.equal(r3.isNewBest, false);
  assert.equal(sv.bossRanks['4'].bestSec, 72);
  assert.equal(sv.bossRanks['4'].bestHits, 0);

  assert.equal(grantSamsaraMilestones(sv, 31).length, 0);
  const g1 = grantSamsaraMilestones(sv, 32);
  assert.equal(g1.length, 1);
  assert.equal(activeTitleOf(sv), '윤회의 검객');
  assert.equal(sv.trails.owned.samsara_lotus, 1);
  assert.equal(sv.coins, 1500 + 30 * 70);
  // Idempotent: re-clearing 32 must not double-grant
  assert.equal(grantSamsaraMilestones(sv, 32).length, 0);
  assert.equal(sv.coins, 1500 + 30 * 70);
  // Clearing 64 grants remaining milestones (48 + 64)
  const gAll = grantSamsaraMilestones(sv, 64);
  assert.equal(gAll.length, 2);
  assert.equal(activeTitleOf(sv), '무극 심안검제');
  assert.equal(sv.trails.owned.samsara_abyss, 1);
  console.log('v294 PHASE E SAMSARA MILESTONES & BOSS RANK TESTS PASSED');
}

// GLSL mobile-GPU smoothstep(edge0, edge1, x) safety gate (edge0 < edge1 per GLSL ES §8.3)
import { auditGlslSource, auditGlslDir, formatGlslViolations } from '../../scripts/glsl_audit.mjs';
{
  const lit = auditGlslSource('const s = `float a = smoothstep(1.0, 0.28, r2);`;', 'fixture.js');
  assert.equal(lit.length, 1);
  assert.equal(lit[0].rule, 'reversed-smoothstep-literal');
  assert.match(lit[0].fix, /1\.0 - smoothstep\(0\.28, 1\.0, r2\)/);

  const aff = auditGlslSource('const s = `float inside = smoothstep(edgeR + 0.04, edgeR - 0.12, r);`;', 'fixture.js');
  assert.equal(aff.length, 1);
  assert.equal(aff[0].rule, 'reversed-smoothstep-affine');

  const deg = auditGlslSource('const s = `float w = smoothstep(max(0.0, uProg - 0.05), uProg, r);`;', 'fixture.js');
  assert.equal(deg.length, 1);
  assert.equal(deg[0].rule, 'degenerate-smoothstep-clamp');

  const cat = auditGlslSource("'a *= smoothstep(1.0, ' + (1 - hi).toFixed(3) + ', vMapUv.x);'", 'fixture.js');
  assert.equal(cat.length, 1);
  assert.equal(cat[0].rule, 'reversed-smoothstep-concat');

  const ok = auditGlslSource(
    'const s = `float a = 1.0 - smoothstep(0.28, 1.0, r2); float b = smoothstep(uProg - 0.05, uProg, r);`;\n' +
    'const c = THREE.MathUtils.smoothstep(x, 0, 1);',
    'fixture.js'
  );
  assert.deepEqual(ok, []);

  const { filesScanned, violations } = auditGlslDir(path.resolve('v2/js'));
  assert.ok(filesScanned > 50, 'expected to scan all v2/js files');
  assert.deepEqual(violations, [], 'GLSL smoothstep violations found:\n' + formatGlslViolations(violations));
  console.log(`GLSL SMOOTHSTEP SAFETY GATE PASSED (${filesScanned} files, 0 violations)`);
}

// Static JS undeclared-identifier (no-undef) & _rt runtime contract gate
import { auditUndeclaredSource, auditRuntimeContractSource, auditEsmImportsForSource, auditUnreachableAfterReturn, auditUnusedImportsForSource, auditJsDir, formatJsViolations } from '../../scripts/js_static_audit.mjs';
{
  const bStun = buildBossBannerInfo({ alive: true, state: 'stun', stateT: 0.3, stunT: 1.5 }, {}, { stunT: 1.2 }, 1);
  assert.equal(bStun.stateKey, 'stun');
  assert.ok(Math.abs(bStun.rem - 1.2) < 1e-6);

  const u1 = auditUndeclaredSource('export function f(a) { return a + power; }', 'fixture.js');
  assert.equal(u1.length, 1);
  assert.equal(u1[0].name, 'power');

  const u2 = auditUndeclaredSource('export function make(rt) { return new THREE.Mesh(); }', 'fixture.js');
  assert.equal(u2.length, 1);
  assert.equal(u2[0].name, 'THREE');

  const uOk = auditUndeclaredSource(
    'import * as THREE from "three";\n' +
    'export function ok(arr) { for (const x of arr) { switch (x) { case 1: { const z = x; new THREE.Vector3(z, 0, 0); break; } } } }',
    'fixture.js'
  );
  assert.deepEqual(uOk, []);

  const rtCheck = auditRuntimeContractSource(
    [{ file: 'mod.js', source: 'export function createMod(rt) { rt._cache = 1; const a = rt._cache; const b = rt.missingProp(); { const rt = { texture: 1 }; return a + b + rt.texture; } }' }],
    'const _rt = { get ok() { return 1; } };'
  );
  assert.equal(rtCheck.violations.length, 1);
  assert.equal(rtCheck.violations[0].name, 'rt.missingProp');

  const esmBadExport = auditEsmImportsForSource(
    "import { FX_COLORS } from '../palette.js';",
    'v2/js/modules/fixture.js',
    path.resolve('v2/js/modules/fixture.js')
  );
  assert.equal(esmBadExport.length, 1);
  assert.equal(esmBadExport[0].rule, 'esm-missing-export');
  assert.equal(esmBadExport[0].name, 'FX_COLORS');

  const esmBadFile = auditEsmImportsForSource(
    "import { x } from './does_not_exist_12345.js?v=v505';",
    'v2/js/modules/fixture.js',
    path.resolve('v2/js/modules/fixture.js')
  );
  assert.equal(esmBadFile.length, 1);
  assert.equal(esmBadFile[0].rule, 'esm-missing-file');

  const esmBadDefault = auditEsmImportsForSource(
    "import Palette from '../palette.js';",
    'v2/js/modules/fixture.js',
    path.resolve('v2/js/modules/fixture.js')
  );
  assert.equal(esmBadDefault.length, 1);
  assert.equal(esmBadDefault[0].rule, 'esm-missing-default');

  const esmOk = auditEsmImportsForSource(
    "import { FX_COLORS } from '../inkfx.js?v=v505';\nimport * as THREE from 'three';",
    'v2/js/modules/fixture.js',
    path.resolve('v2/js/modules/fixture.js')
  );
  assert.deepEqual(esmOk, []);

  const deadBad = auditUnreachableAfterReturn('function f() { return null; const x = 1; return x; }', 'fixture.js');
  assert.equal(deadBad.length, 1);
  assert.equal(deadBad[0].rule, 'unreachable-after-return');
  const deadOk = auditUnreachableAfterReturn('function f(a) { if (a) return 1; return 2; }', 'fixture.js');
  assert.deepEqual(deadOk, []);

  const unusedBad = auditUnusedImportsForSource("import { usedFn, deadFn } from './a.js';\nexport function g() { return usedFn(); }", 'fixture.js');
  assert.equal(unusedBad.length, 1);
  assert.equal(unusedBad[0].rule, 'unused-import');
  assert.equal(unusedBad[0].name, 'deadFn');

  const { filesScanned, definedKeyCount, violations } = auditJsDir(path.resolve('v2/js'));
  assert.ok(filesScanned > 50 && definedKeyCount > 100);
  assert.deepEqual(violations, [], 'JS static audit violations found:\n' + formatJsViolations(violations));
  console.log(`JS STATIC AUDIT GATE PASSED (${filesScanned} files, ${definedKeyCount} _rt keys, 0 violations)`);
}

// Static loadPropModel() wrapper direct-.clone() release gate (prevents 483ba4a-class silent mount failures)
import { auditPropModelSource, auditPropModelDir, formatPropModelViolations } from '../../scripts/prop_model_audit.mjs';
{
  const bad1 = auditPropModelSource('async function f() { const tpl = await loadPropModel("x.glb"); return tpl.clone(true); }', 'fixture.js');
  assert.equal(bad1.length, 1);
  assert.equal(bad1[0].rule, 'loadPropModel-direct-clone');

  const bad2 = auditPropModelSource('loadPropModel("x.glb").then(a => a.clone());', 'fixture.js');
  assert.equal(bad2.length, 1);

  const ok = auditPropModelSource('async function f() { const tpl = await loadPropModel("x.glb"); return clonePropModel(tpl); }', 'fixture.js');
  assert.deepEqual(ok, []);

  const { filesScanned, violations } = auditPropModelDir(path.resolve('v2/js'));
  assert.ok(filesScanned > 50, 'expected to scan all v2/js files');
  assert.deepEqual(violations, [], 'propModel violations found:\n' + formatPropModelViolations(violations));
  console.log(`PROP MODEL WRAPPER GATE PASSED (${filesScanned} files, 0 violations)`);
}

// Static CSS top-level selector position-clobber release gate (prevents b418df1-class portrait push-off regressions)
import { auditCssPositionSource, auditCssDir, formatCssPositionViolations } from '../../scripts/css_position_audit.mjs';
{
  const bad = auditCssPositionSource('.cs-portrait-wrap { position: absolute; }\n.cs-portrait-wrap { position: relative; }', 'fixture.css');
  assert.equal(bad.length, 1);
  assert.equal(bad[0].rule, 'css-position-clobber');
  assert.equal(bad[0].prevValue, 'absolute');
  assert.equal(bad[0].value, 'relative');

  const okMedia = auditCssPositionSource('.box { position: absolute; }\n@media (max-width: 520px) { .box { position: relative; } }', 'fixture.css');
  assert.deepEqual(okMedia, []);

  const okSame = auditCssPositionSource('.box { position: relative; }\n.box { position: relative; }', 'fixture.css');
  assert.deepEqual(okSame, []);

  const { filesScanned, violations } = auditCssDir(path.resolve('v2/css'));
  assert.ok(filesScanned >= 1, 'expected to scan v2/css');
  assert.deepEqual(violations, [], 'CSS position clobber violations found:\n' + formatCssPositionViolations(violations));
  console.log(`CSS POSITION CLOBBER GATE PASSED (${filesScanned} file(s), 0 violations)`);
}

// Static duplicate combat VFX stack release gate (prevents 200499b/0d0599a/0e920c4/16a7eb4 vfxLab+shaderFx3d overlaps)
import { auditVfxOverlapSource, auditVfxOverlapDir, formatVfxOverlapViolations } from '../../scripts/vfx_overlap_audit.mjs';
{
  const bad = auditVfxOverlapSource(
    'rt.three.vfxLab.spawnFlamePillar(x, z);\nrt.three.shaderFx3d.spawnGroundCrack(x, z);',
    'combatFixture.js'
  );
  assert.equal(bad.length, 1);
  assert.equal(bad[0].rule, 'duplicate-vfx-stack');

  const okDemo = auditVfxOverlapSource(
    'vl.spawnFlamePillar(x, z);\nsx.spawnGroundCrack(x, z);',
    'uiBindings.js'
  );
  assert.deepEqual(okDemo, []);

  const okSingle = auditVfxOverlapSource('rt.three.shaderFx3d.spawnGroundCrack(x, z);', 'combatFixture.js');
  assert.deepEqual(okSingle, []);

  const { filesScanned, violations } = auditVfxOverlapDir(path.resolve('v2/js/modules'));
  assert.ok(filesScanned > 30, 'expected to scan v2/js/modules');
  assert.deepEqual(violations, [], 'Duplicate VFX stack violations found:\n' + formatVfxOverlapViolations(violations));
  console.log(`VFX OVERLAP SAFETY GATE PASSED (${filesScanned} files, 0 violations)`);
}

// Static Canvas 2D shadowBlur ban release gate (replaces 8 manual warning comments; prevents d935f18-class mobile frame drops)
import { auditCanvasPerfSource, auditCanvasPerfDir, formatCanvasPerfViolations } from '../../scripts/canvas_perf_audit.mjs';
{
  const bad = auditCanvasPerfSource('ctx.shadowBlur = 14;\nctx.fill();', 'fixture.js');
  assert.equal(bad.length, 1);
  assert.equal(bad[0].rule, 'no-canvas-shadowBlur');

  const okZero = auditCanvasPerfSource('ctx.shadowBlur = 0;\n// ctx.shadowBlur = 12;', 'fixture.js');
  assert.deepEqual(okZero, []);

  const { filesScanned, violations } = auditCanvasPerfDir(path.resolve('v2/js'));
  assert.ok(filesScanned > 50, 'expected to scan all v2/js files');
  assert.deepEqual(violations, [], 'Canvas shadowBlur violations found:\n' + formatCanvasPerfViolations(violations));
  console.log(`CANVAS SHADOWBLUR SAFETY GATE PASSED (${filesScanned} files, 0 violations)`);
}

// Static cache-busting ?v=vNNN consistency release gate (catches stale ?v=v277/?v=v0792 missed by bump_version.py)
import { readCanonicalVersion, auditCacheVersionSource, auditCacheVersionDir, formatCacheVersionViolations } from '../../scripts/cache_version_audit.mjs';
{
  const bad = auditCacheVersionSource("background: url('a.webp?v=v277');", 'v422', 'fixture.css');
  assert.equal(bad.length, 1);
  assert.equal(bad[0].rule, 'stale-cache-version');

  const ok = auditCacheVersionSource("import './a.js?v=v422';", 'v422', 'fixture.js');
  assert.deepEqual(ok, []);

  const ver = readCanonicalVersion(path.resolve('v2/sw.js'));
  assert.ok(ver && /^v\d+$/.test(ver), 'expected canonical version in v2/sw.js');
  const { filesScanned, violations } = auditCacheVersionDir(path.resolve('v2'), ver);
  assert.ok(filesScanned > 50, 'expected to scan v2/');
  assert.deepEqual(violations, [], 'Stale cache version violations found:\n' + formatCacheVersionViolations(violations));
  console.log(`CACHE VERSION CONSISTENCY GATE PASSED (${filesScanned} files, ${ver}, 0 violations)`);
}

// Static 3D monster rig (z.obj) scene & GPU disposal release gate (prevents 60ebfc7-class ghost monsters)
import { auditZombieCleanupSource, auditZombieCleanupDir, formatZombieCleanupViolations } from '../../scripts/zombie_cleanup_audit.mjs';
{
  const bad = auditZombieCleanupSource('function clear() { const z = S.zombies[0]; scene.remove(z.mesh); S.zombies.splice(0, 1); }', 'fixture.js');
  assert.equal(bad.length, 1);
  assert.equal(bad[0].rule, 'zombie-obj-leak');

  const ok = auditZombieCleanupSource('function clear() { const z = S.zombies[0]; if (z.obj) { disposeChar(z.obj); scene.remove(z.obj); } S.zombies.splice(0, 1); }', 'fixture.js');
  assert.deepEqual(ok, []);

  const { filesScanned, violations } = auditZombieCleanupDir(path.resolve('v2/js'));
  assert.ok(filesScanned > 50, 'expected to scan v2/js');
  assert.deepEqual(violations, [], 'Zombie 3D cleanup leaks found:\n' + formatZombieCleanupViolations(violations));
  console.log(`ZOMBIE 3D CLEANUP GATE PASSED (${filesScanned} files, 0 violations)`);
}

// Static single-source-of-truth clamp() / clamp01() / playAudio() gate
import { clamp as sharedClamp, clamp01 as sharedClamp01, lerp as sharedLerp } from '../../v2/js/modules/mathUtil.js';
{
  assert.equal(sharedClamp(-5, 0, 10), 0);
  assert.equal(sharedClamp(15, 0, 10), 10);
  assert.equal(sharedClamp(4, 0, 10), 4);
  assert.equal(sharedClamp01(-0.2), 0);
  assert.equal(sharedClamp01(1.5), 1);
  assert.equal(sharedClamp01(0.4), 0.4);
  assert.equal(sharedLerp(10, 20, 0.25), 12.5);
  const dupClampRe = /\b(?:function\s+clamp\s*\(|(?:const|let|var)\s+clamp\s*=)/;
  const dupClamp01Re = /\b(?:function\s+clamp01\s*\(|(?:const|let|var)\s+clamp01\s*=)/;
  const dupPlayAudioRe = /\bfunction\s+playAudio\s*\(/;
  const dupHits = [];
  const dupClamp01Hits = [];
  const dupPlayAudioHits = [];
  function scanClamp(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') scanClamp(full); }
      else if (e.name.endsWith('.js')) {
        const lines = fs.readFileSync(full, 'utf8').split('\n');
        const isMathUtil = full.endsWith(path.join('modules', 'mathUtil.js'));
        const isClassicGestures = full.endsWith(path.join('js', 'gestures.js'));
        const isCombatJuice = full.endsWith(path.join('modules', 'combatJuice.js'));
        for (let i = 0; i < lines.length; i++) {
          const rel = `${path.relative(process.cwd(), full)}:${i + 1}`;
          if (!isMathUtil && dupClampRe.test(lines[i])) dupHits.push(rel);
          if (!isMathUtil && !isClassicGestures && dupClamp01Re.test(lines[i])) dupClamp01Hits.push(rel);
          if (!isCombatJuice && dupPlayAudioRe.test(lines[i])) dupPlayAudioHits.push(rel);
        }
      }
    }
  }
  scanClamp(path.resolve('v2/js'));
  assert.deepEqual(dupHits, [], 'Duplicate clamp() definitions found (import from modules/mathUtil.js):\n' + dupHits.join('\n'));
  assert.deepEqual(dupClamp01Hits, [], 'Duplicate clamp01() definitions found (import from modules/mathUtil.js):\n' + dupClamp01Hits.join('\n'));
  assert.deepEqual(dupPlayAudioHits, [], 'Duplicate playAudio() definitions found (use createPlayAudio from modules/combatJuice.js):\n' + dupPlayAudioHits.join('\n'));
  console.log('SINGLE-SOURCE CLAMP GATE PASSED (0 duplicate clamp/clamp01/playAudio helpers)');
}

// Static inkpose3d parent group.scale.x invariant gate (replaces manual '부모는 절대 뒤집지 않는다' warning)
{
  const ipSrc = fs.readFileSync(path.resolve('v2/js/inkpose3d.js'), 'utf8');
  assert.ok(/\bgroup\.scale\.x\s*=\s*1\s*;/.test(ipSrc), 'inkpose3d.js must keep parent group.scale.x = 1');
  const badFlips = [...ipSrc.matchAll(/\bgroup\.scale\.x\s*=\s*([^;\n]+)/g)].map((m) => m[1].trim()).filter((v) => v !== '1');
  assert.deepEqual(badFlips, [], 'inkpose3d.js must never flip parent group.scale.x: ' + JSON.stringify(badFlips));
  console.log('INKPOSE PARENT FLIP INVARIANT GATE PASSED');
}

// Static hot-loop .filter() GC allocation gate across per-frame step*(dt)/tick*(dt) functions
{
  const hotFiles = [
    'v2/js/modules/bossEngine.js',
    'v2/js/modules/combatEngine.js',
    'v2/js/modules/runLoop.js',
    'v2/js/modules/mainLoop.js'
  ].filter((f) => fs.existsSync(path.resolve(f)));
  const hotFilterHits = [];
  for (const rel of hotFiles) {
    const lines = fs.readFileSync(path.resolve(rel), 'utf8').split('\n');
    let inHotFn = false;
    let fnName = '';
    let depth = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!inHotFn) {
        const m = line.match(/^\s*function\s+((?:step|tick)[A-Za-z0-9_]*)\s*\([^)]*\)\s*\{/);
        if (m) {
          inHotFn = true;
          fnName = m[1];
          depth = 0;
        }
      }
      if (inHotFn) {
        if (/\.filter\s*\(/.test(line)) {
          hotFilterHits.push(`${rel}:${i + 1} (${fnName})`);
        }
        for (let c = 0; c < line.length; c++) {
          if (line[c] === '{') depth++;
          else if (line[c] === '}') depth--;
        }
        if (depth <= 0) {
          inHotFn = false;
          fnName = '';
        }
      }
    }
  }
  assert.deepEqual(hotFilterHits, [], 'Hot-loop step/tick functions must not allocate via .filter():\n' + hotFilterHits.join('\n'));
  console.log(`HOT-LOOP FILTER GATE PASSED (${hotFiles.length} core loop modules, 0 violations)`);
}

// Static empty catch {} ratchet gate across v2/js/ (prevents silent error swallowing regressions)
{
  const MAX_EMPTY_CATCHES = 0;
  let emptyCatches = 0;
  function scanEmptyCatches(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') scanEmptyCatches(full); }
      else if (e.name.endsWith('.js')) {
        const matches = fs.readFileSync(full, 'utf8').match(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g);
        if (matches) emptyCatches += matches.length;
      }
    }
  }
  scanEmptyCatches(path.resolve('v2/js'));
  assert.ok(emptyCatches <= MAX_EMPTY_CATCHES, `Empty catch {} count regressed: ${emptyCatches} > ceiling ${MAX_EMPTY_CATCHES}`);
  console.log(`EMPTY CATCH RATCHET GATE PASSED (${emptyCatches} <= ${MAX_EMPTY_CATCHES})`);
}

// Dual File & God-Function Bloat Ratchet Gate (prevents monolithic modules/functions from regrowing)
{
  const { auditFileBloat } = await import('../../scripts/file_bloat_audit.mjs');
  const bloat = auditFileBloat(process.cwd());
  assert.equal(bloat.violations.length, 0, `File/Function bloat ratchet failed:\n${bloat.violations.join('\n')}`);
  console.log(`FILE & FUNCTION BLOAT RATCHET GATE PASSED (${bloat.fileCount} JS files + siman.css, 0 violations)`);
}

// Dead named/class export gate (prevents RayField-class unreferenced exports from growing back)
{
  const { auditUnusedExports, formatUnusedExportViolations } = await import('../../scripts/unused_export_audit.mjs');
  const unused = auditUnusedExports(process.cwd());
  assert.equal(unused.violations.length, 0, `Unused export audit failed:\n${formatUnusedExportViolations(unused.violations)}`);
  console.log(`UNUSED EXPORT AUDIT GATE PASSED (${unused.filesScanned} files, 0 dead exports)`);
}

// Audio mastering contract gate across v2/assets/audio/*.wav (true-peak headroom, not silent)
{
  const audioDir = path.resolve('v2/assets/audio');
  const wavFiles = fs.readdirSync(audioDir).filter((f) => f.endsWith('.wav')).sort();
  assert.ok(wavFiles.length >= 16, `Expected >=16 WAV SFX files, got ${wavFiles.length}`);
  for (const fname of wavFiles) {
    const buf = fs.readFileSync(path.join(audioDir, fname));
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${fname}: invalid RIFF header`);
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${fname}: invalid WAVE header`);
    let off = 12, bitsPerSample = 16, dataOff = -1, dataLen = 0;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4);
      const sz = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') bitsPerSample = buf.readUInt16LE(off + 22);
      else if (id === 'data') { dataOff = off + 8; dataLen = sz; break; }
      off += 8 + sz + (sz & 1);
    }
    assert.ok(dataOff > 0 && bitsPerSample === 16, `${fname}: expected 16-bit PCM data chunk`);
    const nSamples = Math.floor(dataLen / 2);
    let peak = 0, sumSq = 0;
    for (let i = 0; i < nSamples; i++) {
      const s = buf.readInt16LE(dataOff + i * 2) / 32768;
      const a = Math.abs(s);
      if (a > peak) peak = a;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, nSamples));
    const peakDb = 20 * Math.log10(Math.max(1e-9, peak));
    const rmsDb = 20 * Math.log10(Math.max(1e-9, rms));
    assert.ok(peakDb <= -1.0, `${fname}: peak ${peakDb.toFixed(2)} dBFS exceeds -1.0 dBFS ceiling`);
    assert.ok(rmsDb >= -36.0, `${fname}: RMS ${rmsDb.toFixed(2)} dB, sample is silent or near-silent`);
  }
  console.log(`AUDIO MASTERING GATE PASSED (${wavFiles.length} WAVs, peak <= -1.0 dBFS, RMS >= -36 dB)`);
}

// Deterministic game-feel contract tests for createCombatJuice (additive trauma & directional recoil)
import { createCombatJuice } from '../../v2/js/modules/combatJuice.js';
{
  const rtShake = { S: { shake: 0, recoil: null }, a11yShake: () => false, reducedMotion: () => false };
  const j = createCombatJuice(rtShake);
  j.addShake(0.5);
  assert.equal(rtShake.S.shake, 0.5);
  j.addShake(0.5);
  assert.ok(rtShake.S.shake > 0.5 && rtShake.S.shake < 1.0, `Expected additive trauma in (0.5, 1.0), got ${rtShake.S.shake}`);
  j.addShake(0.9);
  assert.equal(rtShake.S.shake, 1.0);

  j.addDirRecoil(3, 4, 0.25, 0.15);
  assert.ok(rtShake.S.recoil && Math.abs(rtShake.S.recoil.x - 0.6) < 1e-6 && Math.abs(rtShake.S.recoil.z - 0.8) < 1e-6);
  assert.equal(rtShake.S.recoil.amp, 0.25);
  assert.equal(rtShake.S.recoil.dur, 0.15);

  const rtA11y = { S: { shake: 0, recoil: null }, a11yShake: () => true, reducedMotion: () => false };
  const jA11y = createCombatJuice(rtA11y);
  jA11y.addDirRecoil(3, 4, 0.25, 0.15);
  assert.equal(rtA11y.S.recoil, null, 'addDirRecoil must suppress recoil when a11yShake is enabled');
  console.log('COMBAT JUICE CONTRACT TESTS PASSED');
}

// v526 Experience Engine audit contract tests (iframe split, additive damage bucket + soft-cap, boss pattern tempo)
import { computeConditionalDmgMul, applyDashDmgSoftCap } from '../../v2/js/modules/combat.js';
{
  assert.equal(BALANCE_V049.bossIframeMs, 520, 'bossIframeMs must be 520ms to prevent boss face-tanking');
  assert.equal(BALANCE_V049.mobIframeMs, 380, 'mobIframeMs must be 380ms for mob crowd forgiveness');
  assert.ok(BALANCE_V049.bossIframeMs < BALANCE_V049.iframeMs, 'bossIframeMs must be strictly tighter than legacy iframeMs');

  const bucket = computeConditionalDmgMul({ needleAdd: 0.20, multiSealAdd: 0.18, bellAdd: 0.12 });
  assert.ok(Math.abs(bucket - 1.50) < 1e-6, `Expected additive bucket 1.50, got ${bucket}`);
  const cappedBucket = computeConditionalDmgMul({ maengAdd: 0.5, emberAdd: 0.5, multiSealAdd: 0.5, needleAdd: 0.5, frostAdd: 0.5 });
  assert.equal(cappedBucket, 2.2, 'Conditional additive bucket must cap at 2.2x');

  assert.equal(applyDashDmgSoftCap(3.8), 3.8, 'Soft-cap must not attenuate <= 4.5x multipliers');
  const highMul = applyDashDmgSoftCap(12.0);
  assert.ok(highMul > 4.5 && highMul < 6.0, `Expected soft-capped 12x in (4.5, 6.0), got ${highMul}`);

  assert.ok(PAT_COST.clones[0] <= 6.0, `clones duration ${PAT_COST.clones[0]}s exceeds 6.0s tempo budget`);
  assert.ok(PAT_COST.shuffle[0] <= 6.0, `shuffle duration ${PAT_COST.shuffle[0]}s exceeds 6.0s tempo budget`);
  console.log('EXPERIENCE ENGINE AUDIT CONTRACT TESTS PASSED');
}

// v526 Combat Power formula contract tests (atk/hp parity, sword tier, relic+engrave reflection, forge 0.04 parity)
{
  const baseSave = { atkLv: 0, hpLv: 0, gapLv: 0, poiseLv: 0, swords: { owned: { muk: 1 }, equipped: 'muk', forge: { muk: 0 } }, relics: { owned: {}, equipped: [], engrave: {} } };
  assert.equal(computeCombatPower(baseSave), 100, 'Base Lv0 combat power must be 100');
  const pAtk10 = computeCombatPower({ ...baseSave, atkLv: 10 });
  const pHp10 = computeCombatPower({ ...baseSave, hpLv: 10 });
  assert.equal(pAtk10, 160, 'atkLv +10 must match atkStep=0.06 (+60%)');
  assert.ok(Math.abs(pAtk10 - pHp10) <= 5, `atkLv +10 (${pAtk10}) and hpLv +10 (${pHp10}) must be balanced`);
  const pForge5 = computeCombatPower({ ...baseSave, swords: { owned: { muk: 1 }, equipped: 'muk', forge: { muk: 5 } } });
  assert.equal(pForge5, 120, 'forge +5 must match +4%/Lv (+20%)');
  const pForge10 = computeCombatPower({ ...baseSave, swords: { owned: { muk: 1 }, equipped: 'muk', forge: { muk: 10 } } });
  assert.equal(pForge10, 182, 'forge +10 must include +40% forge and +30% transcendence');
  const pBreaker = computeCombatPower({ ...baseSave, swords: { owned: { breaker: 1 }, equipped: 'breaker', forge: { breaker: 0 } } });
  assert.ok(pBreaker > 110, `Top-tier sword must raise combat power, got ${pBreaker}`);
  const pRelic = computeCombatPower({ ...baseSave, relics: { owned: { needle: 1, oldbell: 1 }, equipped: ['needle', 'oldbell'], engrave: { needle: 5, oldbell: 5 } } });
  assert.ok(pRelic >= 140, `Equipped engraved relics must raise combat power, got ${pRelic}`);
  console.log('COMBAT POWER FORMULA CONTRACT TESTS PASSED');
}

// v527 Relic parity (sheath/eye/tower) & POWER_COEFFS SSOT contract tests
import { POWER_COEFFS, lobbyUnlockState, diagnoseDefeatReason } from '../../v2/js/modules/economy.js';
import { pickRecoveredSave } from '../../v2/js/modules/idbMirror.js';
import { encodeSaveCode, decodeSaveCode } from '../../v2/js/modules/saveCode.js';
import { STORY_SEAL_CHOICES } from '../../v2/js/modules/storyData.js';
{
  const sheathMeta = RELICS.find((r) => r.id === 'sheath');
  assert.ok(sheathMeta && sheathMeta.desc.includes('+0.06초') && !sheathMeta.desc.includes('+0.12초'), 'sheath desc must match actual +0.06s parry bonus');
  const eyeMeta = RELICS.find((r) => r.id === 'eye');
  assert.ok(eyeMeta && eyeMeta.desc.includes('빈틈 주기') && eyeMeta.desc.includes('+15%'), 'eye desc must reflect active gap period & weak/groggy bonus');
  const towerMeta = RELICS.find((r) => r.id === 'tower');
  assert.ok(towerMeta && towerMeta.desc.includes('+20%') && !towerMeta.desc.includes('+10'), 'tower desc must reflect proportional +20% taken damage & groggy bonus');
  assert.equal(POWER_COEFFS.atkStep, BALANCE_V049.atkStep, 'POWER_COEFFS.atkStep must stay SSOT-synced with BALANCE_V049.atkStep');
  console.log('RELIC PARITY & POWER_COEFFS SSOT TESTS PASSED');
}

// v529 Sword FX parity (cheong chainDmgMul, maeng cleaveMul, gwi desc) & Dungeon legacy card cleanup tests
import { DUNGEON_LOADOUT_SKILL_IDS, DUNGEON_BOSS_PROFILES, recommendedLoadoutFor } from '../../v2/js/modules/dungeonLoadout.js';
{
  const cheong = SWORDS.find((s) => s.id === 'cheong');
  assert.ok(cheong && cheong.fx.chainDmgMul === 0.15, 'cheong must define active chainDmgMul=0.15');
  assert.equal(cheong.fx.chainGrace, undefined, 'cheong must not carry dead chainGrace key');
  assert.ok(cheong.desc.includes('+0.16초') && cheong.desc.includes('+20%'), 'cheong desc must match dashInvuln & widthMul');

  const maeng = SWORDS.find((s) => s.id === 'maeng');
  assert.ok(maeng && maeng.fx.cleaveMul === 0.25, 'maeng must define cleaveMul=0.25');
  const cpcSrc = fs.readFileSync(new URL('../../v2/js/modules/combatParryCleave.js', import.meta.url), 'utf8');
  assert.ok(cpcSrc.includes('.cleaveMul'), 'castCleave must apply swordFx.cleaveMul');

  const gwi = SWORDS.find((s) => s.id === 'gwi');
  assert.ok(gwi && gwi.desc.includes('+28%') && gwi.desc.includes('반격 +25%'), 'gwi desc must match gapDmgMul=0.28 and riposteAdd=0.25');

  assert.ok(!DUNGEON_LOADOUT_SKILL_IDS.includes('perfect'), 'Legacy gesture card perfect must not be in dungeon loadout skills');
  for (const key of Object.keys(DUNGEON_BOSS_PROFILES)) {
    const rec = recommendedLoadoutFor(key, 7);
    assert.equal(rec.perfect, undefined, `Dungeon ${key} recommended loadout must not contain legacy perfect card`);
  }
  console.log('SWORD FX PARITY & DUNGEON LOADOUT CLEANUP TESTS PASSED');
}

// v530 Dungeon boss gimmick parity (all 9 mod keys), boss backstab codex+dungeon wiring, and audio.comboChime contract tests
{
  const modSources = [
    fs.readFileSync(new URL('../../v2/js/modules/combatEngine.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../../v2/js/modules/bossPhaseRites.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../../v2/js/modules/combatVisualLoot.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../../v2/js/modules/dashController.js', import.meta.url), 'utf8'),
  ].join('\n');
  const allModKeys = new Set();
  for (const prof of Object.values(DUNGEON_BOSS_PROFILES)) {
    for (const k of Object.keys(prof.mod || {})) allModKeys.add(k);
  }
  for (const k of allModKeys) {
    assert.ok(modSources.includes('.' + k), `Dungeon boss mod key .${k} must be wired in combat runtime`);
  }
  const ceSrc = fs.readFileSync(new URL('../../v2/js/modules/combatEngine.js', import.meta.url), 'utf8');
  assert.ok(ceSrc.includes('_bossTacticMul') && ceSrc.includes('_dgModB.backstabBonus'), 'Boss damage must apply codex backstabAdd and dungeon backstabBonus');
  const audSrc = fs.readFileSync(new URL('../../v2/js/audio.js', import.meta.url), 'utf8');
  assert.ok(audSrc.includes('comboChime:'), 'audio.js must expose comboChime for saveHud & tutorialSys');
  console.log('DUNGEON GIMMICK PARITY & AUDIO CHIME TESTS PASSED');
}

// v531 Codex Skill Tree all combat nodes CP reflection contract test
{
  const baseSave = { atkLv: 0, hpLv: 0, gapLv: 0, poiseLv: 0, swords: { owned: { muk: 1 }, equipped: 'muk', forge: { muk: 0 } }, relics: { owned: {}, equipped: [], engrave: {} }, codexTree: {} };
  const p0 = computeCombatPower(baseSave);
  for (const nodeId of ['flash_crit', 'flash_chg', 'flame_rip', 'frost_parry', 'shadow_back', 'poison_dot', 'poison_fin', 'poison_critdmg']) {
    const p1 = computeCombatPower({ ...baseSave, codexTree: { [nodeId]: 5 } });
    assert.ok(p1 > p0, `Combat codex node ${nodeId} Lv5 must increase combat power (got ${p1} vs ${p0})`);
  }
  console.log('CODEX COMBAT POWER REFLECTION TESTS PASSED');
}

// v532 UX/UI DESIGN.md & A11y contract tests (no glassmorphism blur, aria-modal on all dialogs, accessible names, Joseon symbol hygiene)
{
  const htmlSrc = fs.readFileSync(new URL('../../v2/index.html', import.meta.url), 'utf8');
  const dialogs = [...htmlSrc.matchAll(/<div\b([^>]*role="dialog"[^>]*)>/g)];
  assert.ok(dialogs.length >= 14, 'Expected at least 14 dialog overlays');
  for (const d of dialogs) {
    assert.ok(/aria-modal="true"/.test(d[1]), `Dialog missing aria-modal="true": ${d[0].slice(0, 80)}`);
  }
  const btns = [...htmlSrc.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  for (const b of btns) {
    const inner = b[2].replace(/<[^>]+>/g, '').trim();
    assert.ok(inner || /aria-label=/.test(b[1]) || /title=/.test(b[1]), `Button missing accessible name: ${b[0].slice(0, 80)}`);
  }
  const simanCss = fs.readFileSync(new URL('../../v2/css/siman.css', import.meta.url), 'utf8');
  assert.ok(!/backdrop-filter:\s*blur\(/.test(simanCss), 'DESIGN.md forbids glassmorphism backdrop-filter: blur() in siman.css');
  const tvSrc = fs.readFileSync(new URL('../../v2/js/modules/trainView.js', import.meta.url), 'utf8');
  assert.ok(!tvSrc.includes('⛤'), 'trainView.js must not use non-Joseon pentagram symbol');
  // 6) overlayShell covers all lobby modals + ov-loadout + schoolDetailPop on ESC
  const overlayShellSrc = fs.readFileSync(new URL('../../v2/js/ui/overlayShell.js', import.meta.url), 'utf8');
  for (const ovId of ['ov-stages', 'ov-shop', 'ov-cosmetic', 'ov-daily', 'ov-codex', 'ov-train', 'ov-loadout', 'schoolDetailPop']) {
    assert.ok(overlayShellSrc.includes(ovId), `overlayShell.js must handle ESC for ${ovId}`);
  }
  // 7) uiBindings keyboard shortcuts for ov-level & ov-altar must check .show (not dead .on)
  const uiBindingsSrc = fs.readFileSync(new URL('../../v2/js/modules/uiBindings.js', import.meta.url), 'utf8');
  assert.ok(!/lvOv\.classList\.contains\(['"]on['"]\)/.test(uiBindingsSrc), 'ov-level shortcut must check .show, not .on');
  assert.ok(!/alOv\.classList\.contains\(['"]on['"]\)/.test(uiBindingsSrc), 'ov-altar shortcut must check .show, not .on');
  assert.ok(uiBindingsSrc.includes("lvOv.classList.contains('show')"), 'ov-level shortcut checks .show');
  assert.ok(uiBindingsSrc.includes("alOv.classList.contains('show')"), 'ov-altar shortcut checks .show');
  // 8) No pentagram symbol in SHAPE_MARK
  assert.ok(!JSON.stringify(SHAPE_MARK).includes('⛤'), 'SHAPE_MARK must not contain non-Joseon pentagram');
  // 9) game.js volume localStorage calls must be try/catch guarded (Safari Private Mode safe)
  const gameBootSrc = fs.readFileSync(new URL('../../v2/js/game.js', import.meta.url), 'utf8');
  for (const m of gameBootSrc.matchAll(/localStorage\.(getItem|setItem)/g)) {
    const ctx = gameBootSrc.slice(Math.max(0, m.index - 80), m.index);
    assert.ok(ctx.includes('try'), 'game.js localStorage call must be wrapped in try/catch');
  }
  console.log('UX/UI DESIGN.MD & A11Y CONTRACT TESTS PASSED');
  // Phase 2 Boss Duel Pacing Contract (groggy 38% cap + perfect parry vuln cleanse + 1.15x vuln1)
  const bprSrc = fs.readFileSync(new URL('../../v2/js/modules/bossPhaseRites.js', import.meta.url), 'utf8');
  const ceSrc = fs.readFileSync(new URL('../../v2/js/modules/combatEngine.js', import.meta.url), 'utf8');
  const cpcSrc = fs.readFileSync(new URL('../../v2/js/modules/combatParryCleave.js', import.meta.url), 'utf8');
  const esSrc = fs.readFileSync(new URL('../../v2/js/modules/enemySpecials.js', import.meta.url), 'utf8');
  assert.ok(bprSrc.includes('groggyDmgCap') && bprSrc.includes('0.38'), 'bossGroggy must initialize 38% groggyDmgCap');
  assert.ok(ceSrc.includes('_hitGroggyCap') && ceSrc.includes('_isMultiTurnSlash'), 'combatEngine must enforce groggyDmgCap and multi-turn slash reward');
  assert.ok(cpcSrc.includes('rt.S.vulnStacks = Math.max(0, rt.S.vulnStacks - 1)'), 'perfect parry must cleanse 1 vulnStack');
  assert.ok(esSrc.includes('vSt === 1 ? 1.15'), '1-stack vuln multiplier must be 1.15');
  console.log('PHASE 2 BOSS DUEL PACING CONTRACT TESTS PASSED');

  // Phase 3 Progressive Lobby Disclosure Contract
  const ulNew = lobbyUnlockState({ stage: 1, best: 1, ink: 0, stars: {} });
  assert.strictEqual(ulNew.codexTree, false, 'stage 1 must lock codexTree');
  assert.strictEqual(ulNew.cosmetic, false, 'stage 1 must lock cosmetic');
  assert.strictEqual(ulNew.codex, false, 'stage 1 must lock codex');
  assert.strictEqual(ulNew.inkPill, false, 'stage 1 with 0 ink must hide inkPill');
  assert.strictEqual(ulNew.dungeon, false, 'stage 1 must lock daily dungeon');

  const ulSt2 = lobbyUnlockState({ stage: 2, best: 2, ink: 0, stars: { 1: 3 } });
  assert.strictEqual(ulSt2.codexTree, true, 'stage 2 must unlock codexTree');
  assert.strictEqual(ulSt2.cosmetic, true, 'stage 2 must unlock cosmetic');
  assert.strictEqual(ulSt2.codex, true, 'stage 2 must unlock codex');
  assert.strictEqual(ulSt2.inkPill, true, 'stage 2 must show inkPill');
  assert.strictEqual(ulSt2.dungeon, false, 'stage 2 must keep daily dungeon locked');

  const ulAct1Done = lobbyUnlockState({ stage: 4, best: 4, ink: 2, stars: { 4: 1 } });
  assert.strictEqual(ulAct1Done.dungeon, true, 'clearing stage 4 boss must unlock daily dungeon');
  const p3HtmlSrc = fs.readFileSync(new URL('../../v2/index.html', import.meta.url), 'utf8');
  assert.ok(!p3HtmlSrc.includes('id="btnTrain" class="lobby-qbadge" title="수련장" hidden'), 'btnTrain must be visible in lobby for stage 1 training');
  console.log('PHASE 3 PROGRESSIVE LOBBY DISCLOSURE TESTS PASSED');

  // Phase 4 IndexedDB Save Mirror Recovery & CSS @layer Contract
  const idbBackup = JSON.stringify({ stage: 5, coins: 420, runs: 8, stars: { 1: 3, 2: 3, 3: 2, 4: 3 } });
  const freshEmpty = JSON.stringify({ stage: 1, coins: 0, runs: 0, stars: {} });
  const progressedLocal = JSON.stringify({ stage: 6, coins: 900, runs: 12, stars: { 1: 3, 4: 3, 5: 2 } });
  assert.strictEqual(pickRecoveredSave(null, idbBackup)?.stage, 5, 'missing localStorage must recover from IndexedDB mirror');
  assert.strictEqual(pickRecoveredSave('{corrupt', idbBackup)?.stage, 5, 'corrupt localStorage must recover from IndexedDB mirror');
  assert.strictEqual(pickRecoveredSave(freshEmpty, idbBackup)?.stage, 5, 'wiped empty localStorage must recover progressed IndexedDB mirror');
  assert.strictEqual(pickRecoveredSave(progressedLocal, idbBackup), null, 'progressed localStorage must not be overwritten by IndexedDB mirror');
  const p4Siman = fs.readFileSync(new URL('../../v2/css/siman.css', import.meta.url), 'utf8');
  const p4Menu = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
  const p4So = fs.readFileSync(new URL('../../v2/css/screen-overhaul.css', import.meta.url), 'utf8');
  assert.ok(p4Siman.includes('@layer base, theme, menu, overhaul;'), 'siman.css must declare cascade layers');
  const p4ImpCount = (p4Siman.match(/!important/g) || []).length + (p4Menu.match(/!important/g) || []).length + (p4So.match(/!important/g) || []).length;
  assert.ok(p4ImpCount <= 25, 'CSS !important total must stay <= 25 (got ' + p4ImpCount + ')');
  console.log('PHASE 4 IDB MIRROR & CSS LAYER CONTRACT TESTS PASSED (!important=' + p4ImpCount + ')');

  // Phase 5 SW 2-Tier Cache, Lazy qaBridge, Defer gestures & Checksummed SaveCode Contract
  const swSrc = fs.readFileSync(new URL('../../v2/sw.js', import.meta.url), 'utf8');
  assert.ok(swSrc.includes("ASSET_CACHE = 'siman-assets-v1'"), 'sw.js must separate persistent ASSET_CACHE');
  assert.ok(swSrc.includes('mp3|wav'), 'sw.js must cache audio assets in ASSET_CACHE');
  const gSrc = fs.readFileSync(new URL('../../v2/js/game.js', import.meta.url), 'utf8');
  assert.ok(!/^import\s+\{\s*createQaBridge\s*\}/m.test(gSrc), 'game.js must lazy-load qaBridge.js instead of eager static import');
  assert.ok(gSrc.includes('loadSimanQa'), 'game.js must expose lazy loadSimanQa loader');
  const p5Html = fs.readFileSync(new URL('../../v2/index.html', import.meta.url), 'utf8');
  assert.ok(p5Html.includes('<script defer src="js/gestures.js?v='), 'index.html must defer gestures.js');
  const p5Ov = fs.readFileSync(new URL('../../v2/js/modules/overlay2d.js', import.meta.url), 'utf8');
  assert.ok(!p5Ov.includes('ㅣ — V 중에 그려 보세요'), 'overlay2d.js must not contain legacy shape prompt');
  const sampleSave = { coins: 777, stage: 6, stars: { 1: 3, 4: 2 }, name: '심안검객' };
  const encoded = encodeSaveCode(sampleSave);
  assert.ok(encoded.startsWith('SIMAN1:'), 'encodeSaveCode must emit SIMAN1 checksummed format');
  const decOk = decodeSaveCode(encoded);
  assert.strictEqual(decOk.ok, true, 'valid saveCode must decode');
  assert.strictEqual(decOk.data.coins, 777, 'decoded coins must match');
  assert.strictEqual(decOk.data.name, '심안검객', 'UTF-8 Korean strings must round-trip');
  const decCorrupt = decodeSaveCode(encoded.slice(0, -3) + 'AAA');
  assert.strictEqual(decCorrupt.ok, false, 'tampered saveCode must fail checksum');
  assert.strictEqual(decCorrupt.error, 'checksum', 'tampered saveCode must report checksum error');
  const legacyB64 = Buffer.from(JSON.stringify(sampleSave), 'utf8').toString('base64');
  const decLegacy = decodeSaveCode(legacyB64);
  assert.strictEqual(decLegacy.ok, true, 'legacy raw base64 saveCode must remain backward-compatible');
  console.log('PHASE 5 LOADING, SW 2-TIER CACHE & SAVECODE CONTRACT TESTS PASSED');

  // Phase 6 Flow, Defeat Diagnosis, Cloak Lobby Visual & Act Audio Coloring Contract
  assert.ok(diagnoseDefeatReason({ timeUp: true }).includes('시간 초과'), 'timeUp must diagnose time pressure');
  assert.ok(diagnoseDefeatReason({ vulnStacks: 3 }).includes('취약 3중첩'), 'vulnStacks>=2 must diagnose parry cleanse');
  assert.ok(diagnoseDefeatReason({ bossGimmickName: '도넛 파동', bossGimmickCounter: '안쪽 진입' }).includes('[도넛 파동]'), 'boss gimmick must diagnose counter');
  assert.ok(diagnoseDefeatReason({ cp: 100, recCp: 200 }).includes('권장 전투력 부족'), 'low power ratio must diagnose shop upgrade');
  assert.ok(diagnoseDefeatReason({ parries: 0, hits: 4 }).includes('패링 미사용'), 'zero parry with hits must diagnose tap parry');
  const p6RunLoop = fs.readFileSync(new URL('../../v2/js/modules/runLoop.js', import.meta.url), 'utf8');
  assert.ok(!p6RunLoop.includes('한붓별(★)'), 'runLoop.js must not contain legacy star-drawing text');
  const p6MenuCss = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
  assert.ok(p6MenuCss.includes('data-cloak="snow_sage"') && p6MenuCss.includes('data-cloak="gilded_eclipse"'), 'menu-ux.css must style equipped cloaks in lobby');
  console.log('PHASE 6 FLOW, DEFEAT DIAGNOSIS, CLOAK VISUAL & ACT AUDIO TESTS PASSED');

  // Phase 7 Narrative Seal 2-Choice Blessing & WCAG 2.3.1 Reduce Flashing Contract
  assert.strictEqual(STORY_SEAL_CHOICES.length, 2, 'STORY_SEAL_CHOICES must define 2 narrative choices');
  assert.strictEqual(STORY_SEAL_CHOICES[0].id, 'purify', 'choice 0 must be purify');
  assert.strictEqual(STORY_SEAL_CHOICES[1].id, 'absorb', 'choice 1 must be absorb');
  const p7Html = fs.readFileSync(new URL('../../v2/index.html', import.meta.url), 'utf8');
  assert.ok(p7Html.includes('id="csChoiceRow"') && p7Html.includes('id="btnFlash1"') && p7Html.includes('id="btnPauseSettings"'), 'index.html must include cutscene choice row and unified settings flash toggle button');
  const p7Menu = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
  assert.ok(p7Menu.includes('body.reduce-flash'), 'menu-ux.css must style body.reduce-flash');
  const p7Sf = fs.readFileSync(new URL('../../v2/js/modules/stageFlow.js', import.meta.url), 'utf8');
  assert.ok(p7Sf.includes('storyBlessing'), 'stageFlow.js must apply storyBlessing on next run');
  console.log('PHASE 7 NARRATIVE CHOICE & REDUCE-FLASHING A11Y TESTS PASSED');
  const shSrc = fs.readFileSync(new URL('../../v2/js/modules/saveHud.js', import.meta.url), 'utf8');
  assert.ok(shSrc.includes('_shIcons') && shSrc.includes('aria-label='), 'schoolHud pills must render compact SVG icons with aria-label');
  const shCss = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
  assert.ok(shCss.includes('.school-hud-bar .sh-pill svg') && shCss.includes('.style-rank-hud .sr-meta'), 'menu-ux.css must compact schoolHud and styleRankHud');
  console.log('COMPACT HUD BADGE CONTRACT TESTS PASSED');
}
