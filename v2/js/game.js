import {buildSealStake,sealPaper} from './sealstake.js';
import { SPIRIT_GLYPH_PATHS } from './inkicons.js';
import { makeGroundLayer, paintFrame } from './groundfx.js';
import { paintSkill } from './fieldart.js';
/* 심안(SIMAN) v2 — 2.5D quarter-view, Three.js, camera-follow dashes.
   v0.39 (Papertrails 통합 개편 1~3단계):
     · 1단계 톤 기준선 — js/palette.js 단일 팔레트 토큰(먹·한지·비취·진홍·금·옥) + CSS 변수 주입 + 역톤매핑,
       style.css/ux-upgrade.css 의 이중 정의·사문화 토큰 정리,
       js/audiobus.js 공용 오디오 버스(보이스 슬롯·토큰버킷·밀도 덕킹·방 초기반사·소프트니 리미터).
     · 2단계 안개 통합 — js/cardstock.js 월드 거리 fade-to-dark 로 지면·소품·기물·병풍·캐릭터를 한 규칙으로,
       2D #sightFog 캔버스와 punchSpiritLights 은퇴(혼령은 안개 면제), 후처리(inkwash)에 마지막 한 겹.
     · 3단계 재질 통합 — 랩 라이팅·얇은 종이 역광·시트별 톤을 모든 소품·빌보드에,
       그림자 프러스텀을 카메라 가시 바닥에 매 프레임 피팅 + 텍셀 스냅 + PCF 페넘브라(2048/1024).
   v0.38: 주인공·원혼·보스 캐릭터 파츠 리그 — images CLI 로 구운 비단 디오라마 파츠(몸통·머리·다리·띠·칼팔)를
          관절별 빌보드 메시로 세우고 dt 기반 사인·스프링으로 60fps 연속 변형(걷기 바운스·앞기울기·띠 펄럭임·피격 반동).
          실루엣 테 발광(한지빛 주인공·청옥빛 원혼·진홍 보스) · 좌우 반전을 메시 음수 스케일로 정정 · 타이틀 프리로드
   v0.37: 비단 병풍 디오라마 — images CLI 로 그린 수묵화 PNG 소품(기와집·소나무·대나무·석등·바위)과
          사각 돌판 바닥(노멀·러프니스 포함)·원경 접이식 산수 병풍 띠(1 드로우콜, 영웅 추적) ·
          타이틀에서 디오라마 에셋 비동기 프리로드(출전 멈춤 없음) · 호박빛 0xffb45c 등불 풀
   v0.36: 한지·수묵 팝업북 소품(inkpaper.js — 기와집·대나무·소나무·돌등불·바위 교차평면 컷아웃) ·
          주인공 검은 무사복(두건·안대·상의·바지·장화, 한지빛 림) · HUD 잠금은 제스처 획 판정 중에만 ·
          소나 2D 링 제거(3D 지면 소나 한 겹) · 지면 시야안개(uSightFog)로 깊이 · 블룸 임계값 1.15로 빛 분리 · 점광원 품질별 4/2개
   v0.35: 12장 '나락' 지형 규칙(검은 구덩이·0.5m/초 끌림) 제거 · 출전 직후 멈춤 제거 —
          셰이더/텍스처 예열을 타이틀 여유 프레임으로(10ms 예산) · 바닥 판석 512→256(계산 1/4) · 같은 자리 판 재시작 때 청크 재구축 생략
   v0.31: 판 안 재미 — 강적 깨는 법(장정 갑옷·돌 금·정예 봉인 순서) · 콤보 개편(반감 유지·단계 보상) ·
          정확한 패링(닿기 0.2초 탭) · 카드 개편(멈추지 않는 선택·체감 성장·새 카드 6종·두 원소 칸·진화 5종) · 경험치 곡선
   v0.30: 난이도 모드(수련·정석·고수) · 동적 보정 · 첫 10초 몸통 튜토리얼 · '처음 보는 순간' 규칙 ·
          색약 팔레트와 화면 흔들림 끄기 · 보스전 시간 예산 실측·조정(§4.3)
   v0.28: 혼령의 창 — 먹안개가 혼령을 삼키지 않게, 링 경계·그 너머·짙은 안개에서도 혼령 몸과 기호가 그대로 읽힌다
   v0.27: 화면별 시야 통일(짧은 축 고정 스케일) · HUD 3줄 개편(넘침·줄바꿈 제거·소리·일시정지) ·
          혼령 영혼 흐름 얇고 연하게 · 5~12장 보스 패턴·봉인 · 걷는 보스 무적(빈틈 공략) ·
          첫 진입/참(O)/기물 안내 · 보스 윤곽광·12장 대비 · 제스처 완화(O 40° 열림·얕은 V·좁은 ⚡·U 반달) */
import { CLUB_IMPACT_TIME } from './inkmodels3d.js';
import { makeBossGlb, preloadMonsterGlb, evictUnusedMonsterGlbs } from './glbboss.js?v=v717';
import { createCleaveFlameHud3D } from './weapons3d.js?v=v717';
import * as THREE from 'three';
import { probeAssets, buildArt } from './art.js?v=v717';
import * as Anim from './anim.js';
import { createAudio } from './audio.js?v=v717';
import { startLobby3d, stopLobby3d, releaseLobby3dContext, syncLobby3dStyle, startCodex3d, playCodexAnim3d, stopCodex3d } from './lobbyPreview3d.js?v=v717';
import { PAT_CUE, getActPhaseFx, getActSkillNames, bossPatternMean, buildBossBannerInfo, pickBossOrbitShapes, pickZoneSpiritShape } from './modules/bossPatterns.js?v=v717';
import { computeBossFootstepFeedback } from './modules/soulslikeMotionAuto.js?v=v717';
import { TERRAIN_CFG, tHash, tPatchesNear, tRootAt } from './modules/stageTerrain.js?v=v717';
import { ensureDailyFresh as ensureDailyFreshState, bumpDailyProgress, actStarTotalOf, hasClaimableRetentionOf, claimAttendanceReward, claimDailyQuestReward, claimStarChestReward, claimAllRetentionRewards, claimCodexMilestoneReward, claimAllCodexMilestones, renderDailyView } from './modules/retention.js?v=v717';
import { renderCodexView } from './modules/codexView.js?v=v717';
import { renderShopOverview, renderShopTabView } from './modules/shopView.js?v=v717';
import { createTrainController } from './modules/trainView.js?v=v717';
import { computeStar3Info, computeStarsFor } from './modules/starRating.js?v=v717';
import { rollRunMissions, evalRunMissions, computeStyleKillPoints, liveStyleRankOf } from './modules/runMissions.js?v=v717';
import { createStageGoalController } from './modules/stageGoal.js?v=v717';
import { createChallengeController } from './modules/challengeMode.js?v=v717';
import { clamp } from './modules/mathUtil.js?v=v717';
import { isElemKey, cardNameOfKey, rollUpgradePicks, evoPartsOf, evoMatInfoFor, evoHintsFor, pickRecommendedId, computeSchoolSynergies, SCHOOL_SYNERGIES } from './modules/runUpgrades.js?v=v717';
import { createOverlay2d } from './modules/overlay2d.js?v=v717';
import { createWorld3d } from './modules/world3d.js?v=v717';
import { createUiBindings } from './modules/uiBindings.js?v=v717';
import { createShopLogic } from './modules/shopLogic.js?v=v717';
import { createMainLoop } from './modules/mainLoop.js?v=v717';
import { createSaveHud } from './modules/saveHud.js?v=v717';
import { createTerrainRuntime } from './modules/terrainRuntime.js?v=v717';
import { createTutorialSys } from './modules/tutorialSys.js?v=v717';
import { createRunLoop } from './modules/runLoop.js?v=v717';
import { createStrokeInput } from './modules/strokeInput.js?v=v717';
import { createStageFlow } from './modules/stageFlow.js?v=v717';
import { createCutscenePlayer } from './modules/cutscenePlayer.js?v=v717';
import { createBossCinematic } from './modules/bossCinematic.js?v=v717';
import { createCamOccluderFade } from './modules/camOccluderFade.js?v=v717';
import { createLootPillar3d } from './modules/lootPillar3d.js?v=v717';
import { createSimanFog3d } from './modules/simanFog3d.js?v=v717';
import { createLocalHitstop } from './modules/localHitstop.js?v=v717';
import { isBackstabHit, countActiveStatuses, calcTacticalBonus, evalWallSlam } from './modules/combatTactics.js?v=v717';
import { SAMSARA_MILESTONES, recordBossRank, grantSamsaraMilestones, activeTitleOf, equipTitle, unlockBossSeal, bossSealBonuses } from './modules/samsaraRanks.js?v=v717';
import { createCombatEngine } from './modules/combatEngine.js?v=v717';
import { createBossEngine } from './modules/bossEngine.js?v=v717';
import { preloadHeroGlb, heroGlbReady } from './glbhero.js?v=v717';
import { createInkSlash, prewarmInkSlash } from '../../assets/v2/fx-ink/code/inkSlashMaterial.js';
import { InkParticles } from '../../assets/v2/fx-ink/code/inkParticles.js';
import { setupBloom, AutoQuality } from '../../assets/v2/fx-ink/code/bloomSetup.js';
import { createInkWashPass } from './inkwash.js?v=v717';
import { createTiltShiftPass, createDepthCapture, focusDistance } from './doftilt.js';
import { foldPop, tickFolds } from './foldspring.js';
import { PIXEL_LOOK, createPixelLookPass } from './pixellook.js';
import { createCinematicPass, pulseImpactChroma } from './inkcinematic.js?v=v717';
import { createSlashArc } from './inkslash3d.js';
import { PaperFx, fxInfo as fxSheetInfo } from './inkfx3d.js';
import { TraceField } from './traces.js';
import { StageAtmosphere } from './inkatmos.js';
import { paperPropCanvas } from './inkpaper.js';
import { preload as preloadFigures, poseInfo as figurePoseInfo } from './inkchars3d.js';
import { preloadDiorama, dioramaInfo } from './inkdiorama.js';
import { createChunkWorld, buildChunkData, chunkOf, prebakeGroundStage, floorStatus } from './inkchunks.js?v=v717';
import { warmScene, isWarmed as shadersWarmed, info as warmInfo, materialVariants } from './prewarm.js';
import { InkFx, FX_COLORS } from './inkfx.js';
import { BossFx } from './bossFx.js?v=v717';
import { createTelemetry } from './telemetry.js';
import { applyHeroCloak3D, cloakShaderProfileOf } from './inkhero3d.js?v=v717';
import {
  SAVE_VERSION, STAT_DEFS, SWORDS, RELICS, COSMETIC_CLOAKS, COSMETIC_TRAILS,
  CODEX_MILESTONES, MON_CODE, EVO_SLOTS, PAT_SLOTS,
  newSaveMeta, migrateMetaV4, swordForgeLv, swordFx, swordOf, swordFinisherOf, equippedRelics, relicOn, relicSlots,
  cloakOf, trailOf, codexCounts, codexBonus, codexTotalPct, todayKey, isBasePat,
  DAILY_QUESTS, dailyQuestsForDate, codexNodeDef, codexNodeLv, codexNodeCost, codexTreeBonuses
} from './meta.js';
import { InkLightPool, createWorldInkUniforms, attachGroundInkShader } from './inklights.js';
import { initOverlayShell } from './ui/overlayShell.js';
import { installCssVars, color as palColor, hex as palHex } from './palette.js';
import { WF, paint as paintCard, updateFade as updateWorldFade, stats as cardStats } from './cardstock.js';
import { SHAPE_MARK, TOTEM_SHAPES, SHAPE_UNLOCK, SHAPE_HINT, SHAPE_STYLE, CFG } from './modules/gameConfig.js?v=v717';
import {
  statUpgradeCost, resetAllStats,
  computeCombatPower, stageRecommendedPower, forgeCostOf,
  purchaseStatUpgrade, actCoinMul, computeNextGoalProgress, resolveResultGoalAction, lobbyUnlockState, diagnoseDefeatReason
} from './modules/economy.js';
import { setActiveGearRail } from './modules/gearSheetView.js?v=v717';
import { ENERGY_MAX, ENERGY_CAMPAIGN_COST, syncEnergy, nextEnergyRegenMs, formatRegenTimer, canEnterRun, consumeEnergyOnClear, grantEnergy, buyEnergyWithCoins } from './modules/energySystem.js?v=v717';
import { DAILY_DUNGEON_TIME_SEC, dungeonDef, ensureDungeonState, canEnterDailyDungeon, completeDailyDungeon, formatDungeonRewardLabel, engraveRelic, equippedRelicEngraveAtkBonus } from './modules/dailyDungeon.js?v=v717';
import { samsaraSinkBonuses, upgradeSamsaraSink, smeltSamsaraMat } from './modules/samsaraSink.js?v=v717';
import {
  computeAtkBonus, computeGapBonus, computePoiseBonus,
  computeComboMul, computeDashDmg, computeMaxHp
} from './modules/combat.js';
import { STAGES, MAX_STAGE, ACT_NAMES, ACT_NARRATIVE, BOSS_QUOTES, ACT_MONSTER_ROSTER, actMonsterPreloadKeys, actOf, chapterActOf, actNameOf, formatStageTime, stageOf, applyHanjiToneToStages } from './modules/stages.js';
import { MODES, MODE_ORDER, MODE_NOTE, modeOf, CHALLENGES, challengeOf } from './modules/upgrades.js';
import { PAT_CODE, getPatternMeta, patternGimmickIconOf } from './modules/bossCatalog.js';
import { createInputQueue, createDashLatencyTracker } from './modules/inputQueue.js';
import { createRunState, resetRunStateOnQuit } from './modules/state.js';
import { createHudController } from './modules/hudController.js?v=v717';
import { createUiRouter } from './modules/uiRouter.js?v=v717';
import { syncSceneActTheme3D } from './modules/actTheme3d.js';
import { SimanVfx3D } from './modules/simanVfx3d.js?v=v717';
import { SimanShaderFx3D } from './modules/simanShaderFx3d.js?v=v717';
import { VfxLabFx3D } from './modules/vfxLabFx.js?v=v717';
import { devWarn } from './modules/combatJuice.js?v=v717';
/* v0.39 1단계: 팔레트 토큰을 CSS 변수로 내린다(빌드 없이 단일 소스). */
installCssVars();
const hudCtrl = createHudController(document);
const uiRouter = createUiRouter({
  doc: document,
  hudCtrl,
  isMuted: () => !!save.muted,
  onEnableAudio: () => {
    if (!save.muted && audio) {
      audio.setQuiet(false, qa.noDelay);
      if (!S && $('ov-title') && $('ov-title').classList.contains('show')) { audio.setLobbyMode(true); audio.startBgm(); }
      hudCtrl.syncMuteUi(false);
    }
  }
});
const inkFx = new InkFx();
const bossFx = new BossFx();
const telemetry = createTelemetry({ version: '0.39' });
let frameDt = 1 / 60;

const G = window.GPGestures;
function _isLocalDevHost() {
  if (typeof location === 'undefined') return false;
  const h = String(location.hostname || '').toLowerCase();
  return location.protocol === 'file:' || h === '' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}
const _IS_LOCAL_DEV_HOST = _isLocalDevHost();
const developerMode = _IS_LOCAL_DEV_HOST && new URLSearchParams(location.search).get('dev') === '1';
const devBossNow = developerMode && new URLSearchParams(location.search).get('bossNow') === '1';
const SAVE_KEY = developerMode ? 'gesture-proto.v2.dev' : 'gesture-proto.v2';
const FXINK_BASE = '../assets/v2/fx-ink/';
/* v0.35 QA: 시작 경로 계측 — 타이틀 예열·소개 카드 준비·판 시작·청크 재구축에 걸린 시간(ms).
   출전 직후 멈춤을 "느낌"이 아니라 숫자로 재기 위한 기록이다(최근 40개만 남는다). */
const PERF_LOG = [];
function perfMark(name, ms, extra) {
  try {
    PERF_LOG.push(Object.assign({ name: name, ms: Math.round(ms), at: Math.round(performance.now()) }, extra || {}));
    if (PERF_LOG.length > 40) PERF_LOG.shift();
  } catch (e) { devWarn('[game] perfMark', e); }
}
const IS_MOBILE = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))
  || (typeof window !== 'undefined' && Math.min(window.innerWidth || 999, window.innerHeight || 999) <= 768);
function fxQualityFromUrl() {
  try {
    const q = new URLSearchParams(location.search).get('fx');
    if (q === 'low' || q === 'off' || q === 'high') return q;
  } catch (e) { devWarn('[game] fxQ query', e); }
  /* v0.72: 모바일은 기본 'low'(DPR 1.5·512 그림자·DoF 생략)로 60fps 확보, 데스크톱은 'high' */
  return IS_MOBILE ? 'low' : 'high';
}
const fxQForced = (function () {
  try { return ['high', 'low', 'off'].indexOf(new URLSearchParams(location.search).get('fx')) >= 0; } catch (e) { return false; }
})();
let fxQ = fxQualityFromUrl();
const fxinkStat = { slashes: 0, hits: 0, kills: 0 };
applyHanjiToneToStages(THREE.Color, STAGES);
let titleSel = null, pendingStage = null, _frameId = 0, _atmoMask = '', _heroCssX = '';
let QA_CAM = null, lastMarkMetrics = { cssPx: 40, minCss: 40, w: 0, h: 0, marks: [] }, guideUntil = 0;
let qaFadeMat = 1, qaFadePostK = 1, qaFadeColor = false;
function curMode() { return modeOf((S && S.mode) || save.mode || 'jeongseok'); }
/** 고수 모드는 12장을 깨야 열린다. */
function gosuUnlocked() { return ((save.stars || {})[STAGES.length] || 0) > 0; }
function challengeUnlocked(id) {
  const c = challengeOf(id);
  if (!c) return false;
  return ((save.stars || {})[c.unlock] || 0) > 0 || ((save.stars || {})[STAGES.length] || 0) > 0;
}
function challengeRecord(id) { return (save.records && save.records[id]) || 0; }
/** 이 판의 예고 배율(모드 × 동적 보정). 첫 등장 연출은 이 값 위에 한 번 더 곱한다. */
function teleMul() { return ((S && S.teleMul) || curMode().tele) * ((S && S.phaseTele) || 1); }
/** 받는 피해: 모드 배율(최소 1). */
function modeDmg(n) { return Math.max(1, Math.round((n || 0) * curMode().dmg)); }
function modeSpd() { return curMode().spd; }
function modeCoin() { return curMode().coin; }
/** 별 상한: 수련은 2개까지. */
function starCap() { return curMode().starCap; }
function curStage() { return (S && S.stage) || stageOf(save.stage || 1); }
function stageWaves() { const st = curStage(); return (st && st.waves) || CFG.waves || []; }
/* 한 판의 제한 시간(스테이지별). 적 성장·포위 가속의 기준. */
function runLimit() { return (S && S.stage && S.stage.time) || CFG.timeLimit; }

/* ---------- v0.32 §6.1 지형 규칙 엔진 ----------
   장마다 지형 규칙 하나. 엔진의 입구는 네 갈래뿐이다.
     onLand(land, dash)  — 착지 순간
     onDashPath(from,to) — 일섬의 경로(길이·느려짐·피해 배율·종·혈석)
     onTick(dt)          — 주기·지속 효과(달빛·안개·재생·포대·끌림)
     zoneAt(x, z)        — 그 자리의 지형(그리기·판정 공용)
   지형은 (x, z, 장)의 결정론적 함수다 — 같은 자리는 언제나 같은 지형이고,
   청크 시드와 같은 방식(정수 해시)이라 저장할 필요가 없다. */
/* 지형 규칙 결정론적 지오메트리(TERRAIN_CFG, tHash, tPatchAt, tPatchesNear, tRootAt, getRiverCfg 등)는 modules/stageTerrain.js로 분리 */
/* 지형 런타임(3D 지형·강물 초기화 및 착지/경로/주기 규칙)은 modules/terrainRuntime.js로 분리 */

/* ---------- v0.34 §6.2 장마다 부목표 ----------
   3막 장에 목적이 다른 목표 하나를 둔다: 수호(5) · 사냥(7) · 무늬 제한(9) · 어둠(10) · 시간 공격(11).
   목표는 별 3(§7.4)과 이어진다. */
const _goalCtrl = createStageGoalController({
  getState: function () { return S; },
  elById: $,
  shapeUnlock: SHAPE_UNLOCK,
  totemShapes: TOTEM_SHAPES,
  shapeMark: SHAPE_MARK,
  dist: dist,
  spawnZombie: function (o) { return spawnZombie(o); },
  showJudge: (...a) => showJudge(...a),
  toast: (...a) => toast(...a),
  getAudio: function () { return audio; },
  telemetry: telemetry,
});
function initGoal(st, opts) { return _goalCtrl.initGoal(st, opts); }
function goalWindowOn() { return _goalCtrl.goalWindowOn(); }
function goalOnStroke(type) { return _goalCtrl.goalOnStroke(type); }
function goalOnKill(z) { return _goalCtrl.goalOnKill(z); }
function goalPass(msg) { return _goalCtrl.goalPass(msg); }
function goalFail(msg) { return _goalCtrl.goalFail(msg); }
function tickGoal(dt) { return _goalCtrl.tickGoal(dt); }
function goalHudText() { return _goalCtrl.goalHudText(); }
function renderGoalHud() { return _goalCtrl.renderGoalHud(); }
/* v0.30 §4.3 보스전 시간 예산.
     A = time − bossAt (가용), C = walk(2.6) + 패턴 평균 길이 P + 경직(1.2)
     N = ceil(무늬 수 / 2),  Need = N×C + 봉인 2초,  Slack = A / Need  → 목표 1.4~1.8
   패턴 길이는 문서의 P(추정) 대신 실제 패턴 지속 시간을 넣는다(예고는 모드 배율로 늘/줍힌다). */
/* 실측한 패턴 지속 시간(PAT_COST) 및 평균 패턴 길이(bossPatternMean)는 modules/bossPatterns.js에서 임포트. */
function bossBudget(stageNo, modeId, opt) {
  opt = opt || {};
  const st = stageOf(stageNo || (save.stage || 1));
  const m = modeOf(modeId || save.mode || 'jeongseok');
  const B = CFG.budget;
  const A = Math.max(0, st.time - st.bossAt);
  const shapes = Math.max(2, (st.bossShapes || CFG.bossShapes) + (opt.shapeAdj != null ? opt.shapeAdj : m.bossShapes));
  const P = opt.P != null ? opt.P : bossPatternMean(st, m.tele, m.bossShapes);
  const C = opt.C != null ? opt.C : ((B.walk || 2.6) + P + (B.stun || 1.2));
  const N = Math.ceil(shapes / (B.K || 2));
  const need = N * C + (B.seal || 2);
  return {
    stage: st.id, mode: m.id, A: +A.toFixed(1), time: st.time, bossAt: st.bossAt,
    shapes: shapes, P: +P.toFixed(2), C: +C.toFixed(2), N: N, need: +need.toFixed(1),
    slack: +(A / Math.max(0.1, need)).toFixed(2), ok: (A / Math.max(0.1, need)) >= (B.slackMin || 1.4)
  };
}
function budgetTable(opt) {
  return STAGES.map(function (st) {
    return {
      stage: st.id, bossAt: st.bossAt, time: st.time, shapes: st.bossShapes,
      train: bossBudget(st.id, 'train', opt), jeongseok: bossBudget(st.id, 'jeongseok', opt), gosu: bossBudget(st.id, 'gosu', opt)
    };
  });
}
/* 보스 결계(아레나): 보스가 살아 있는 동안만 성립한다. */
function arenaActive() { return !!(S && S.arena && S.boss && S.boss.alive); }
function arenaR() { return (S && S.arena && S.arena.r) || (CFG.arenaR || 12); }

function $(id) { return document.getElementById(id); }
function dist(a, b) { const dx = a.x - b.x, dz = a.z - b.z; return Math.hypot(dx, dz); }
function nearestTo(items, origin) {
  let nearest;
  let bestDistance = Infinity;
  for (const item of items) {
    const dx = item.x - origin.x;
    const dz = item.z - origin.z;
    const distance = dx * dx + dz * dz;
    if (distance < bestDistance) {
      nearest = item;
      bestDistance = distance;
    }
  }
  return nearest;
}
function now() { return performance.now(); }

const save = { coins: 0, ink: 0, atkLv: 0, hpLv: 0, gapLv: 0, poiseLv: 0, coinLv: 0, lastSeen: Date.now(), runs: 0, stage: 1, stars: {}, bestScore: 0, totemTip: false, muted: false,  /* v0.30: 난이도 모드 · 첫 경험 기록(저장 단위) · 접근성 · 같은 장 연패 · 수련 권유 기록 */
  mode: 'jeongseok', tutorialDone: 0, bossTutDone: 0, moments: {}, a11y: { colorblind: 0, shake: 0 }, streak: null, trainOffered: null,
  /* v0.31: 레벨업 방식(quick = 멈추지 않는 선택, pause = 멈추고 고르기) */
  levelMode: 'pause',
  /* v0.32: 도감 원료 — 잡은 보스와 받아친 패턴 */
  codex: { mon: {}, boss: {}, evo: {}, pat: {} } };
/* v0.33 메타 기본값(무구·유물·외형·붓 자국·도감·수련장·기록) — save.version 3 */
Object.assign(save, newSaveMeta());
const qa = { timeScale: 1, noDelay: false, sandbox: false, noMove: false, storyAll: (typeof location !== 'undefined' && new URLSearchParams(location.search).get('story') === 'all') };
/* ?nowarm=1: 타이틀 예열을 건너뛴다(약한 기기·QA용 탈출구). */
try { if (new URLSearchParams(location.search).get('nowarm') === '1') qa.skipWarm = true; } catch (e) { devWarn('[game] nowarm query', e); }
let S = null, art = null, three = null, raf = 0, lastTs = 0, toastT = 0;
const audio = createAudio();
const pointers = { down: false, id: null, pts: [] };
const fps = { samples: [], last: 0 };
let lastStroke = null, inkFade = 0;

const _rt = {
  get $() { return $; },
  get ACT_NAMES() { return ACT_NAMES; },
  get Anim() { return Anim; },
  get AutoQuality() { return AutoQuality; },
  get CFG() { return CFG; },
  get CHALLENGES() { return CHALLENGES; },
  get CLUB_IMPACT_TIME() { return CLUB_IMPACT_TIME; },
  get COSMETIC_CLOAKS() { return COSMETIC_CLOAKS; },
  get COSMETIC_TRAILS() { return COSMETIC_TRAILS; },
  get DPR_QUERY() { return DPR_QUERY; },
  get isBasePat() { return isBasePat; },
  get EVO_SLOTS() { return EVO_SLOTS; },
  get FXINK_BASE() { return FXINK_BASE; },
  get FX_COLORS() { return FX_COLORS; },
  get G() { return G; },
  get IS_MOBILE() { return IS_MOBILE; },
  get InkLightPool() { return InkLightPool; },
  get InkParticles() { return InkParticles; },
  get MODES() { return MODES; },
  get MODE_NOTE() { return MODE_NOTE; },
  get MODE_ORDER() { return MODE_ORDER; },
  get MON_CODE() { return MON_CODE; },
  get PAT_CODE() { return PAT_CODE; },
  get PAT_CUE() { return PAT_CUE; },
  get getPatternMeta() { return getPatternMeta; },
  get patternGimmickIconOf() { return patternGimmickIconOf; },
  get unlockBossSeal() { return unlockBossSeal; },
  get bossSealBonuses() { return bossSealBonuses; },
  get activeTitleOf() { return activeTitleOf; },
  get equipTitle() { return equipTitle; },
  get ACT_NARRATIVE() { return ACT_NARRATIVE; },
  get BOSS_QUOTES() { return BOSS_QUOTES; },
  get ACT_MONSTER_ROSTER() { return ACT_MONSTER_ROSTER; },
  get actMonsterPreloadKeys() { return actMonsterPreloadKeys; },
  get actCoinMul() { return actCoinMul; },
  get PERF_LOG() { return PERF_LOG; },
  get PIXEL_LOOK() { return PIXEL_LOOK; },
  get PaperFx() { return PaperFx; },
  get QA_CAM() { return QA_CAM; }, set QA_CAM(v) { QA_CAM = v; },
  get RELICS() { return RELICS; },
  get S() { return S; }, set S(v) { S = v; },
  get SAVE_KEY() { return SAVE_KEY; },
  get SAVE_VERSION() { return SAVE_VERSION; },
  get SHAPE_HINT() { return SHAPE_HINT; },
  get SHAPE_STYLE() { return SHAPE_STYLE; },
  get rollRunMissions() { return rollRunMissions; },
  get evalRunMissions() { return evalRunMissions; },
  get computeStyleKillPoints() { return computeStyleKillPoints; },
  get liveStyleRankOf() { return liveStyleRankOf; },
  get spawnFloater() { return spawnFloater; },
  get SHAPE_MARK() { return SHAPE_MARK; },
  get SHAPE_UNLOCK() { return SHAPE_UNLOCK; },
  get SPIRIT_GLYPH_PATHS() { return SPIRIT_GLYPH_PATHS; },
  get STAGES() { return STAGES; },
  get MAX_STAGE() { return MAX_STAGE; },
  get chapterActOf() { return chapterActOf; },
  get actNameOf() { return actNameOf; },
  get formatStageTime() { return formatStageTime; },
  get STAT_DEFS() { return STAT_DEFS; },
  get SWORDS() { return SWORDS; },
  get SimanShaderFx3D() { return SimanShaderFx3D; },
  get VfxLabFx3D() { return VfxLabFx3D; },
  get SimanVfx3D() { return SimanVfx3D; },
  get StageAtmosphere() { return StageAtmosphere; },
  get TERRAIN_CFG() { return TERRAIN_CFG; },
  get THREE() { return THREE; },
  get TOTEM_SHAPES() { return TOTEM_SHAPES; },
  get TraceField() { return TraceField; },
  get WF() { return WF; },
  get WF_POST() { return WF_POST; },
  get _atmoMask() { return _atmoMask; }, set _atmoMask(v) { _atmoMask = v; },
  get _frameId() { return _frameId; }, set _frameId(v) { _frameId = v; },
  get _heroCssX() { return _heroCssX; }, set _heroCssX(v) { _heroCssX = v; },
  get _proj() { return _proj; },
  get a11yCb() { return a11yCb; },
  get a11yShake() { return a11yShake; },
  get absorbAllItems() { return absorbAllItems; },
  get actOf() { return actOf; },
  get addCharge() { return addCharge; },
  get addEntityVisual() { return addEntityVisual; },
  get addHitstop() { return addHitstop; },
  get addSlow() { return addSlow; },
  get addSpirit() { return addSpirit; },
  get afterimages() { return afterimages; },
  get angDiff() { return angDiff; },
  get applyCameraLens() { return applyCameraLens; },
  get applyElement() { return applyElement; },
  get applyFxinkAtmo() { return applyFxinkAtmo; },
  get applyHeroCloak3D() { return applyHeroCloak3D; },
  get applyPath() { return applyPath; },
  get applyRingBoost() { return applyRingBoost; },
  get applySkin() { return applySkin; },
  get applyStageAtmo() { return applyStageAtmo; },
  get applyUpgrade() { return applyUpgrade; },
  get arenaActive() { return arenaActive; },
  get arenaR() { return arenaR; },
  get art() { return art; }, set art(v) { art = v; },
  get assignSpiritTargets() { return assignSpiritTargets; },
  get atkBonus() { return atkBonus; },
  get attachGroundInkShader() { return attachGroundInkShader; },
  get audio() { return audio; },
  get autoShare() { return autoShare; },
  get beginDash() { return beginDash; },
  get beginFreeDash() { return beginFreeDash; },
  get beginOnebell() { return beginOnebell; },
  get beginStage() { return beginStage; },
  get bellFootScreen() { return bellFootScreen; },
  get bellScreen() { return bellScreen; },
  get bellWorld() { return bellWorld; },
  get boltPeriod() { return boltPeriod; },
  get bossBudget() { return bossBudget; },
  get bossCfg() { return bossCfg; },
  get bossFx() { return bossFx; },
  get bossHasNewGimmick() { return bossHasNewGimmick; },
  get bossMinions() { return bossMinions; },
  get bossPat() { return bossPat; },
  get bossPatList() { return bossPatList; },
  get bossPhaseCheck() { return bossPhaseCheck; },
  get bossPoise() { return bossPoise; },
  get bossTiming() { return bossTiming; },
  get bossVisualOf() { return bossVisualOf; },
  get breakJar() { return breakJar; },
  get breakPillar() { return breakPillar; },
  get breakTotem() { return breakTotem; },
  get budgetTable() { return budgetTable; },
  get buildBossBannerInfo() { return buildBossBannerInfo; },
  get buildChunkData() { return buildChunkData; },
  get buildSealStake() { return buildSealStake; },
  get bumpDaily() { return bumpDaily; },
  get bumpStreak() { return bumpStreak; },
  get buy() { return buy; },
  get buyCosmetic() { return buyCosmetic; },
  get buyRelic() { return buyRelic; },
  get buySword() { return buySword; },
  get camDist() { return camDist; },
  get cardNameOfKey() { return cardNameOfKey; },
  get cardStats() { return cardStats; },
  get castCleave() { return castCleave; },
  get challengeOf() { return challengeOf; },
  get challengeProgress() { return challengeProgress; },
  get challengeRecord() { return challengeRecord; },
  get challengeUnlocked() { return challengeUnlocked; },
  get chantStroke() { return chantStroke; },
  get checkEvolutions() { return checkEvolutions; },
  get chunkOf() { return chunkOf; },
  get clamp() { return clamp; },
  get clampHeroToArena() { return clampHeroToArena; },
  get clampPointToArena() { return clampPointToArena; },
  get clashStroke() { return clashStroke; },
  get clearEntities() { return clearEntities; },
  get cancelActiveStroke() { return cancelActiveStroke; }, get clearInk() { return clearInk; },
  get clearOnebell() { return clearOnebell; },
  get clearOrbitSpirits() { return clearOrbitSpirits; },
  get clipBound() { return clipBound; },
  get clipWorld() { return clipWorld; },
  get cloakOf() { return cloakOf; },
  get cloneHeld() { return cloneHeld; },
  get closeArena() { return closeArena; },
  get closeQuickCards() { return closeQuickCards; },
  get closeTrain() { return closeTrain; },
  get codexBonus() { return codexBonus; },
  get codexBoss() { return codexBoss; },
  get codexCounts() { return codexCounts; },
  get codexEvo() { return codexEvo; },
  get codexMon() { return codexMon; },
  get coinMult() { return coinMult; },
  get collectItem() { return collectItem; },
  get comboBreak() { return comboBreak; },
  get comboMul() { return comboMul; },
  get comboReward() { return comboReward; },
  get computeAtkBonus() { return computeAtkBonus; },
  get computeCombatPower() { return computeCombatPower; },
  get computeComboMul() { return computeComboMul; },
  get computeDashDmg() { return computeDashDmg; },
  get computeGapBonus() { return computeGapBonus; },
  get computeMaxHp() { return computeMaxHp; },
  get computePoiseBonus() { return computePoiseBonus; },
  get createChunkWorld() { return createChunkWorld; },
  get createCinematicPass() { return createCinematicPass; },
  get pulseImpactChroma() { return pulseImpactChroma; },
  get createDashLatencyTracker() { return createDashLatencyTracker; },
  get createDepthCapture() { return createDepthCapture; },
  get createInkSlash() { return createInkSlash; },
  get createInkWashPass() { return createInkWashPass; },
  get createInputQueue() { return createInputQueue; },
  get createPixelLookPass() { return createPixelLookPass; },
  get createRunState() { return createRunState; },
  get createSlashArc() { return createSlashArc; },
  get createTiltShiftPass() { return createTiltShiftPass; },
  get createWorldInkUniforms() { return createWorldInkUniforms; },
  get curElem() { return curElem; },
  get curMode() { return curMode; },
  get curStage() { return curStage; },
  get cutBoss() { return cutBoss; },
  get dashAtBoss() { return dashAtBoss; },
  get dashDmg() { return dashDmg; },
  get destroySpirit() { return destroySpirit; },
  get devBossNow() { return devBossNow; },
  get developerMode() { return developerMode; },
  get dioramaInfo() { return dioramaInfo; },
  get disposeCharGeom() { return disposeCharGeom; },
  get dist() { return dist; },
  get doParry() { return doParry; },
  get dofPassOf() { return dofPassOf; },
  get drawBossPat() { return drawBossPat; },
  get drawSightFog() { return drawSightFog; },
  get drawTutorial() { return drawTutorial; },
  get dropInkStep() { return dropInkStep; },
  get elemBurnDmg() { return elemBurnDmg; },
  get elemBurnDur() { return elemBurnDur; },
  get elemCloudR() { return elemCloudR; },
  get elemIceDur() { return elemIceDur; },
  get elemLv() { return elemLv; },
  get elemNameOf() { return elemNameOf; },
  get elemPoisonDmg() { return elemPoisonDmg; },
  get elemPoisonMax() { return elemPoisonMax; },
  get elemShatterDmg() { return elemShatterDmg; },
  get ellipseScreenAt() { return ellipseScreenAt; },
  get endBell() { return endBell; },
  get endBossSide() { return endBossSide; },
  get endOnebell() { return endOnebell; },
  get endRun() { return endRun; },
  get endShrink() { return endShrink; },
  get endTutorial() { return endTutorial; },
  get enqueueInputBuf() { return enqueueInputBuf; },
  get ensureLobbyHero3D() { return ensureLobbyHero3D; },
  get equipCosmetic() { return equipCosmetic; },
  get equipSword() { return equipSword; },
  get equippedRelics() { return equippedRelics; },
  get evoHints() { return evoHints; },
  get evoHintsFor() { return evoHintsFor; },
  get evoMatInfo() { return evoMatInfo; },
  get evoMatInfoFor() { return evoMatInfoFor; },
  get evoPartsOf() { return evoPartsOf; },
  get failHint() { return failHint; },
  get figurePoseInfo() { return figurePoseInfo; },
  get fillStageIntro() { return fillStageIntro; },
  get finishStroke() { return finishStroke; },
  get fireImpact() { return fireImpact; },
  get fireLanding() { return fireLanding; },
  get fireWave() { return fireWave; },
  get firecrackerBurst() { return firecrackerBurst; },
  get fitShadowFrustum() { return fitShadowFrustum; },
  get floorStatus() { return floorStatus; },
  get focusDistance() { return focusDistance; },
  get foldPop() { return foldPop; },
  get forgeCostOf() { return forgeCostOf; },
  get DAILY_QUESTS() { return DAILY_QUESTS; },
  get dailyQuestsForDate() { return dailyQuestsForDate; },
  get codexNodeDef() { return codexNodeDef; },
  get codexNodeLv() { return codexNodeLv; },
  get codexNodeCost() { return codexNodeCost; },
  get codexTreeBonuses() { return codexTreeBonuses; },
  get computeNextGoalProgress() { return computeNextGoalProgress; },
    get resolveResultGoalAction() { return resolveResultGoalAction; },
    get setShopRail() { return function (rail) { setActiveGearRail(rail); renderShopTab(); }; },
  get lobbyUnlockState() { return lobbyUnlockState; },
  get diagnoseDefeatReason() { return diagnoseDefeatReason; },
  get claimDailyQuestReward() { return claimDailyQuestReward; },
  get todayKey() { return todayKey; },
  get fps() { return fps; },
  get fpsReport() { return fpsReport; },
  get frameDt() { return frameDt; }, set frameDt(v) { frameDt = v; },
  get frostImpact() { return frostImpact; },
  get frostLanding() { return frostLanding; },
  get fxQ() { return fxQ; }, set fxQ(v) { fxQ = v; },
  get fxQForced() { return fxQForced; },
  get fxQualityFromUrl() { return fxQualityFromUrl; },
  get fxSheetInfo() { return fxSheetInfo; },
  get fxinkStat() { return fxinkStat; },
  get gainXp() { return gainXp; },
  get gapBonus() { return gapBonus; },
  get gapInfo() { return gapInfo; },
  get getActPhaseFx() { return getActPhaseFx; },
  get getActSkillNames() { return getActSkillNames; },
  get goStageNow() { return goStageNow; },
  get goalOnKill() { return goalOnKill; },
  get goalPass() { return goalPass; },
  get goalWindowOn() { return goalWindowOn; },
  get goldShotMaterial() { return goldShotMaterial; },
  get gosuUnlocked() { return gosuUnlocked; },
  get groundYAt() { return groundYAt; },
  get guideUntil() { return guideUntil; }, set guideUntil(v) { guideUntil = v; },
  get haptic() { return haptic; },
  get hazardGeo() { return hazardGeo; },
  get hazardPool() { return hazardPool; },
  get heroHurt() { return heroHurt; },
  get heroHurtForce() { return heroHurtForce; },
  get onHeroHurtFx() { return onHeroHurtFx; },
  get beginHeroDeath() { return beginHeroDeath; },
  get heroScreen() { return heroScreen; },
  get hideGuide() { return hideGuide; },
  get hideOvs() { return hideOvs; },
  get hudCtrl() { return hudCtrl; },
  get hurtZombie() { return hurtZombie; },
  get ENERGY_MAX() { return ENERGY_MAX; }, get ENERGY_CAMPAIGN_COST() { return ENERGY_CAMPAIGN_COST; },
  get syncEnergy() { return syncEnergy; }, get nextEnergyRegenMs() { return nextEnergyRegenMs; }, get formatRegenTimer() { return formatRegenTimer; },
  get canEnterRun() { return canEnterRun; }, get consumeEnergyOnClear() { return consumeEnergyOnClear; }, get grantEnergy() { return grantEnergy; }, get buyEnergyWithCoins() { return buyEnergyWithCoins; },
  get DAILY_DUNGEON_TIME_SEC() { return DAILY_DUNGEON_TIME_SEC; }, get dungeonDef() { return dungeonDef; }, get ensureDungeonState() { return ensureDungeonState; },
  get completeDailyDungeon() { return completeDailyDungeon; }, get formatDungeonRewardLabel() { return formatDungeonRewardLabel; }, get engraveRelic() { return engraveRelic; }, get equippedRelicEngraveAtkBonus() { return equippedRelicEngraveAtkBonus; },
  get samsaraSinkBonuses() { return samsaraSinkBonuses; }, get upgradeSamsaraSink() { return upgradeSamsaraSink; }, get smeltSamsaraMat() { return smeltSamsaraMat; },
  get incomingParryThreat() { return incomingParryThreat; },
  get initChallenge() { return initChallenge; },
  get initGoal() { return initGoal; },
  get initOverlayShell() { return initOverlayShell; },
  get inkFade() { return inkFade; }, set inkFade(v) { inkFade = v; },
  get inkFx() { return inkFx; },
  get invalidateViewBox() { return invalidateViewBox; },
  get isElemKey() { return isElemKey; },
  get isOnScreen() { return isOnScreen; },
  get kiaiTap() { return kiaiTap; },
  get kiaiWin() { return kiaiWin; },
  get killZombie() { return killZombie; },
  get landDash() { return landDash; },
  get landingShock() { return landingShock; },
  get lastMarkMetrics() { return lastMarkMetrics; }, set lastMarkMetrics(v) { lastMarkMetrics = v; },
  get lastStroke() { return lastStroke; }, set lastStroke(v) { lastStroke = v; },
  get lastTs() { return lastTs; }, set lastTs(v) { lastTs = v; },
  get livingMarks() { return livingMarks; },
  get loadSave() { return loadSave; },
  get loop() { return loop; },
  get magnetPull() { return magnetPull; },
  get makeBossGlb() { return makeBossGlb; },
  get makeBossSlash() { return makeBossSlash; },
  get makeGroundLayer() { return makeGroundLayer; },
  get makePillarObj() { return makePillarObj; },
  get makeReflectMesh() { return makeReflectMesh; },
  get makeSlash() { return makeSlash; },
  get makeTotemObj() { return makeTotemObj; },
  get mapIdOf() { return mapIdOf; },
  get markSeen() { return markSeen; },
  get materialVariants() { return materialVariants; },
  get maxHp() { return maxHp; },
  get maybeEnd() { return maybeEnd; },
  get migrateMetaV4() { return migrateMetaV4; },
  get mirrorSave() { return mirrorSave; },
  get modeCoin() { return modeCoin; },
  get modeDmg() { return modeDmg; },
  get modeOf() { return modeOf; },
  get modeSpd() { return modeSpd; },
  get nearestTo() { return nearestTo; },
  get newSaveMeta() { return newSaveMeta; },
  get nightColor() { return nightColor; },
  get noteHit() { return noteHit; },
  get notePatSeen() { return notePatSeen; },
  get now() { return now; },
  get onDashPath() { return onDashPath; },
  get onDown() { return onDown; },
  get onLand() { return onLand; },
  get onMove() { return onMove; },
  get onResize() { return onResize; },
  get onTick() { return onTick; },
  get onUp() { return onUp; },
  get onebell() { return onebell; },
  get onebellSlash() { return onebellSlash; },
  get openLevelUp() { return openLevelUp; },
  get openTrain() { return openTrain; },
  get otherShape() { return otherShape; },
  get paintCard() { return paintCard; },
  get paintFrame() { return paintFrame; },
  get paintInk() { return paintInk; },
  get paintSkill() { return paintSkill; },
  get palColor() { return palColor; },
  get palHex() { return palHex; },
  get paperPropCanvas() { return paperPropCanvas; },
  get pathR() { return pathR; },
  get pauseRun() { return pauseRun; },
  get worldReady() { return worldReady; },
  get retryWorldBoot() { return retryWorldBoot; },
  get bootComplete() { return !!(window.GPv2 && window.GPv2.ready === true); },
  get pendingStage() { return pendingStage; }, set pendingStage(v) { pendingStage = v; },
  get perfMark() { return perfMark; },
  get persist() { return persist; },
  get pickAffordableStatUpgrade() { return pickAffordableStatUpgrade; },
  get pickBossOrbitShapes() { return pickBossOrbitShapes; },
  get pickQuick() { return pickQuick; },
  get pickRecommendedId() { return pickRecommendedId; },
  get computeSchoolSynergies() { return computeSchoolSynergies; },
  get SCHOOL_SYNERGIES() { return SCHOOL_SYNERGIES; },
  get pickSeq() { return pickSeq; },
  get pickSpirits() { return pickSpirits; },
  get pickUpgrade() { return pickUpgrade; },
  get pickZoneSpiritShape() { return pickZoneSpiritShape; },
  get placeGroup() { return placeGroup; },
  get placeSpirit() { return placeSpirit; },
  get pointers() { return pointers; },
  get poiseBonus() { return poiseBonus; },
  get popClone() { return popClone; },
  get prebakeGroundStage() { return prebakeGroundStage; },
  get preciseTarget() { return preciseTarget; },
  get preloadMonsterGlb() { return preloadMonsterGlb; },
  get evictUnusedMonsterGlbs() { return evictUnusedMonsterGlbs; },
  get previewStageWorld() { return previewStageWorld; },
  get prewarmInkSlash() { return prewarmInkSlash; },
  get prewarmRecipes() { return prewarmRecipes; },
  get projectXZ() { return projectXZ; },
  get purchaseStatUpgrade() { return purchaseStatUpgrade; },
  get qa() { return qa; },
  get qaFadeColor() { return qaFadeColor; }, set qaFadeColor(v) { qaFadeColor = v; },
  get qaFadeMat() { return qaFadeMat; }, set qaFadeMat(v) { qaFadeMat = v; },
  get qaFadePostK() { return qaFadePostK; }, set qaFadePostK(v) { qaFadePostK = v; },
  get queueEcho() { return queueEcho; },
  get quitRun() { return quitRun; },
  get raf() { return raf; }, set raf(v) { raf = v; },
  get rebuildTerrain3D() { return rebuildTerrain3D; },
  get recommendedPick() { return recommendedPick; },
  get reducedMotion() { return reducedMotion; },
  get reflectGoldShots() { return reflectGoldShots; },
  get reflectReady() { return reflectReady; },
  get refreshBossGlyphs() { return refreshBossGlyphs; },
  get refreshElemSlots() { return refreshElemSlots; },
  get refreshRingPoly() { return refreshRingPoly; },
  get refreshShop() { return refreshShop; },
  get refreshSpirits() { return refreshSpirits; },
  get refreshTitleHelp() { return refreshTitleHelp; },
  get releaseShotMesh() { return releaseShotMesh; },
  get relicDmgAdd() { return relicDmgAdd; },
  get relicOn() { return relicOn; },
  get relicSlots() { return relicSlots; },
  get renderChallenges() { return renderChallenges; },
  get renderCodex() { return renderCodex; },
  get renderDailyOverlay() { return renderDailyOverlay; },
  get renderGoalHud() { return renderGoalHud; },
  get _goalCtrl() { return _goalCtrl; },
  get trainFinish() { return trainFinish; },
  get renderHud() { return renderHud; },
  get renderModes() { return renderModes; },
  get renderShopOverview() { return renderShopOverview; },
  get renderShopTab() { return renderShopTab; },
  get renderShopTabView() { return renderShopTabView; },
  get renderStageSelect() { return renderStageSelect; },
  get renderTrainDrills() { return renderTrainDrills; },
  get renderVulnBadge() { return renderVulnBadge; },
  get resetAllStats() { return resetAllStats; },
  get resetRunStateOnQuit() { return resetRunStateOnQuit; },
  get resizeInk() { return resizeInk; },
  get resolveDash() { return resolveDash; },
  get resolvePropCollision() { return resolvePropCollision; },
  get resolveTieAxis() { return resolveTieAxis; },
  get resumeRun() { return resumeRun; },
  get revealBoss() { return revealBoss; },
  get rhythmTap() { return rhythmTap; },
  get rimErrorPx() { return rimErrorPx; },
  get ringR() { return ringR; },
  get ringScreenPts() { return ringScreenPts; },
  get ringSpiritBell() { return ringSpiritBell; },
  get rollUpgradePicks() { return rollUpgradePicks; },
  get runLimit() { return runLimit; },
  get save() { return save; },
  get scoreDash() { return scoreDash; },
  get screenAngleTo() { return screenAngleTo; },
  get screenOf() { return screenOf; },
  get screenRingPx() { return screenRingPx; },
  get sealPaper() { return sealPaper; },
  get sealStroke() { return sealStroke; },
  get seen() { return seen; },
  get segDist() { return segDist; },
  get setA11y() { return setA11y; },
  get setChapterArt() { return setChapterArt; },
  get setDashElem() { return setDashElem; },
  get setDrawingActive() { return setDrawingActive; },
  get setLevelMode() { return setLevelMode; },
  get setMode() { return setMode; },
  get setMuted() { return setMuted; },
  get setSpiritCount() { return setSpiritCount; },
  get setupBloom() { return setupBloom; },
  get shadersWarmed() { return shadersWarmed; },
  get shopTab() { return shopTab; }, set shopTab(v) { shopTab = v; },
  get shotGeo() { return shotGeo; },
  get shotMaterial() { return shotMaterial; },
  get shotPool() { return shotPool; },
  get showBossCard() { return showBossCard; },
  get showGuide() { return showGuide; },
  get showJudge() { return showJudge; },
  get showOv() { return showOv; },
  get slowMulOf() { return slowMulOf; },
  get snapSpiritsToTargets() { return snapSpiritsToTargets; },
  get spawnBoss() { return spawnBoss; },
  get spawnEliteEvent() { return spawnEliteEvent; },
  get spawnHazard() { return spawnHazard; },
  get spawnItem() { return spawnItem; },
  get spawnPool() { return spawnPool; },
  get spawnShot() { return spawnShot; },
  get spawnSpirit() { return spawnSpirit; },
  get spawnZombie() { return spawnZombie; },
  get spiritShape() { return spiritShape; },
  get stageOf() { return stageOf; },
  get stageRecommendedPower() { return stageRecommendedPower; },
  get stageWaves() { return stageWaves; },
  get stampSkill() { return stampSkill; },
  get star3Info() { return star3Info; },
  get starCap() { return starCap; },
  get starsFor() { return starsFor; },
  get startBell() { return startBell; },
  get startBossPattern() { return startBossPattern; },
  get startChallenge() { return startChallenge; },
  get startRun() { return startRun; },
  get startSeal() { return startSeal; },
  get startSeg() { return startSeg; },
  get startTutorial() { return startTutorial; },
  get statUpgradeCost() { return statUpgradeCost; },
  get step() { return step; },
  get stepArena() { return stepArena; },
  get stepBolt() { return stepBolt; },
  get stepBolts() { return stepBolts; },
  get stepBoss() { return stepBoss; },
  get stepBossSummons() { return stepBossSummons; },
  get stepDash() { return stepDash; },
  get stepDying() { return stepDying; },
  get stepEchoes() { return stepEchoes; },
  get stepEnemySpecial() { return stepEnemySpecial; },
  get stepGapBuffer() { return stepGapBuffer; },
  get stepHazards() { return stepHazards; },
  get stepInkSteps() { return stepInkSteps; },
  get stepQuality() { return stepQuality; },
  get stepReflects() { return stepReflects; },
  get stepShots() { return stepShots; },
  get stepShrink() { return stepShrink; },
  get stepSpirits() { return stepSpirits; },
  get stepTutorial() { return stepTutorial; },
  get stepWard() { return stepWard; },
  get stopCodex3d() { return stopCodex3d; },
  get streakOf() { return streakOf; },
  get strokeScreenDir() { return strokeScreenDir; },
  get strokeType() { return strokeType; },
  get summonDodgeTarget() { return summonDodgeTarget; },
  get switchMap() { return switchMap; },
  get swordForgeLv() { return swordForgeLv; },
  get swordFx() { return swordFx; },
  get swordFinisherOf() { return swordFinisherOf; },
  get swordOf() { return swordOf; },
  get syncA11yUi() { return syncA11yUi; },
  get syncBossOrbitSpirits() { return syncBossOrbitSpirits; },
  get syncGroundEffects() { return syncGroundEffects; },
  get syncHeroCosmetic3D() { return syncHeroCosmetic3D; },
  get syncHeroWeaponCosmetic() { return syncHeroWeaponCosmetic; },
  get syncLobby3dStyle() { return syncLobby3dStyle; },
  get syncLobbyStatus() { return syncLobbyStatus; },
  get syncSceneActTheme3D() { return syncSceneActTheme3D; },
  get tHash() { return tHash; },
  get tPatchesNear() { return tPatchesNear; },
  get tRootAt() { return tRootAt; },
  get tWaterAt() { return tWaterAt; },
  get tWaterCenter() { return tWaterCenter; },
  get tcount() { return tcount; },
  get teleMul() { return teleMul; },
  get telemetry() { return telemetry; },
  get terrainCoinMul() { return terrainCoinMul; },
  get terrainDashingBlocked() { return terrainDashingBlocked; },
  get terrainInit() { return terrainInit; },
  get terrainSlowMul() { return terrainSlowMul; },
  get terrainSpeedMul() { return terrainSpeedMul; },
  get three() { return three; }, set three(v) { three = v; },
  get tickFolds() { return tickFolds; },
  get tickGoal() { return tickGoal; },
  get tickQuick() { return tickQuick; },
  get tickStatuses() { return tickStatuses; },
  get tickTutorial() { return tickTutorial; },
  get tintZombie() { return tintZombie; },
  get titleSel() { return titleSel; }, set titleSel(v) { titleSel = v; },
  get toast() { return toast; },
  get toastT() { return toastT; }, set toastT(v) { toastT = v; },
  get toggleRelic() { return toggleRelic; },
  get totemPool() { return totemPool; },
  get trailMaterial() { return trailMaterial; },
  get trailOf() { return trailOf; },
  get train() { return train; },
  get trainStatsOf() { return trainStatsOf; },
  get triggerCinematic() { return triggerCinematic; },
  get playStoryCutscene() { return playStoryCutscene; },
  get startBossIntro() { return startBossIntro; },
  get startPhaseCut() { return startPhaseCut; },
  get skipBossIntro() { return skipBossIntro; },
  get isBossIntroActive() { return isBossIntroActive; },
  get stepBossIntro() { return stepBossIntro; },
  get applyBossIntroCam() { return applyBossIntroCam; },
  get triggerBossDynamicCam() { return triggerBossDynamicCam; },
  get sampleBossDynamicCam() { return sampleBossDynamicCam; },
  get isBossIntroActive() { return isBossIntroActive; },
  isBackstabHit, countActiveStatuses, calcTacticalBonus, evalWallSlam,
  SAMSARA_MILESTONES, recordBossRank, grantSamsaraMilestones, activeTitleOf,
  get triggerGroundCrackHeat() { return triggerGroundCrackHeat; },
  get triggerSightWave() { return triggerSightWave; },
  get tutorialFirstSuccess() { return tutorialFirstSuccess; },
  get onTutEvent() { return onTutEvent; },
  get onBossTutEvent() { return onBossTutEvent; },
  get triggerGimmickHint() { return triggerGimmickHint; },
  get uiRouter() { return uiRouter; },
  get unlockedMax() { return unlockedMax; },
  get unlockedShapes() { return unlockedShapes; },
  get unprojectToY() { return unprojectToY; },
  get upCardLevelText() { return upCardLevelText; },
  get upDesc() { return upDesc; },
  get upLv() { return upLv; },
  get upcomingRun() { return upcomingRun; },
  get updateCam() { return updateCam; },
  get updateMarks() { return updateMarks; },
  get updateRetentionBadge() { return updateRetentionBadge; },
  get updateWorldFade() { return updateWorldFade; },
  get veilStroke() { return veilStroke; },
  get viewBox() { return viewBox; },
  get viewSpanFor() { return viewSpanFor; },
  get absorbWardDamage() { return absorbWardDamage; },
  get calcHeroDamage() { return calcHeroDamage; },
  get developerMode() { return developerMode; },
  get wardInfo() { return wardInfo; },
  get warmInfo() { return warmInfo; },
  get warmScene() { return warmScene; },
  get warmShaders() { return warmShaders; },
  get wireFadeSource() { return wireFadeSource; },
  get wireShopTabs() { return wireShopTabs; },
  get wireTrain() { return wireTrain; },
  get worldBounds() { return worldBounds; },
  get worldPerCss() { return worldPerCss; },
  get xpNeed() { return xpNeed; },
  get zoneAt() { return zoneAt; },
  get stepOccluderFade() { return stepOccluderFade; },
  get resetOccluderFade() { return resetOccluderFade; },
  get beginCamHandoff() { return beginCamHandoff; },
  get applyCamHandoff() { return applyCamHandoff; },
  get syncLootPillars() { return syncLootPillars; },
  get hideLootPillars() { return hideLootPillars; },
  get disposeLootPillars() { return disposeLootPillars; },
  get applyEntityHitstop() { return applyEntityHitstop; },
  get tickEntityHitstop() { return tickEntityHitstop; },
};
const { atkBonus, coinMult, comboMul, dashDmg, gapBonus, hideGuide, hideOvs, loadSave, mapIdOf, maxHp, nightColor, pathR, pauseRun, persist, poiseBonus, quitRun, renderHud, renderVulnBadge, resumeRun, setMuted, showGuide, showOv, toast, xpNeed } = createSaveHud(_rt);
const { DPR_QUERY, WF_POST, addEntityVisual, disposeCharGeom, dofPassOf, fitShadowFrustum, groundYAt, makeWorld, placeGroup, setupChunkWorld, stepQuality, switchMap, wireFadeSource } = createWorld3d(_rt);
const { SWORD_GLOW_MAP, a11yCb, a11yShake, addSlow, bumpStreak, drawTutorial, endTutorial, haptic, markSeen, onBossTutEvent, onTutEvent, reducedMotion, renderModes, seen, setA11y, setLevelMode, setMode, startTutorial, stepTutorial, streakOf, syncA11yUi, syncHeroWeaponCosmetic, tickTutorial, triggerGimmickHint, tutorialFirstSuccess } = createTutorialSys(_rt);
const { playStoryCutscene, advanceCutscene, skipCutscene, bindCutsceneUi, isCutsceneActive } = createCutscenePlayer(_rt);
const { startBossIntro, startPhaseCut, stepBossIntro, applyBossIntroCam, skipBossIntro, isBossIntroActive, triggerBossDynamicCam, sampleBossDynamicCam } = createBossCinematic(_rt);
const { stepOccluderFade, resetOccluderFade, beginCamHandoff, applyCamHandoff } = createCamOccluderFade(_rt);
const { syncLootPillars, hideLootPillars, disposeLootPillars } = createLootPillar3d(_rt, THREE);
const { syncSimanFog } = createSimanFog3d(_rt);
_rt.syncSimanFog = syncSimanFog;
const { applyEntityHitstop, tickEntityHitstop } = createLocalHitstop(_rt);
const { absorbAllItems, addSpirit, angDiff, applyRingBoost, assignSpiritTargets, beginStage, bellFootScreen, bellScreen, bellWorld, breakJar, clearEntities, closeArena, curElem, elemBurnDmg, elemBurnDur, elemCloudR, elemIceDur, elemLv, elemNameOf, elemPoisonDmg, elemPoisonMax, elemShatterDmg, ellipseScreenAt, endBell, fillStageIntro, fireImpact, firecrackerBurst, frostImpact, goStageNow, heroScreen, invalidateViewBox, isOnScreen, livingMarks, onebell, pickSeq, pickSpirits, placeSpirit, previewStageWorld, prewarmRecipes, projectXZ, refreshElemSlots, refreshRingPoly, refreshSpirits, refreshTitleHelp, renderStageSelect, rimErrorPx, ringR, ringScreenPts, screenAngleTo, screenOf, screenRingPx, segDist, setChapterArt, setDashElem, setSpiritCount, snapSpiritsToTargets, spawnBoss, spawnItem, spawnPool, spawnSpirit, spawnZombie, spiritShape, startBell, startRun, stepArena, stepSpirits, strokeAimDir, strokeScreenDir, titlePrewarm, triggerCinematic, unlockedMax, unlockedShapes, unprojectToY, upcomingRun, viewBox, warmShaders, worldPerCss } = createStageFlow(_rt);
const { _proj, beginDash, beginFreeDash, beginOnebell, brushMark, clampHeroToArena, clampPointToArena, clearOnebell, clipBound, clipWorld, comboBreak, comboReward, consumeInputBuf, dashEndPoint, endOnebell, enqueueInputBuf, failHint, inkColorFor, landDash, landingShock, loadMarkImages, onebellSlash, resolveDash, resolvePropCollision, ringSpiritBell, scoreDash, secondScore, showJudge, spawnFloater, stampSkill, startSeg, syncGroundEffects, triggerSightWave, updateMarks, worldBounds } = createOverlay2d(_rt);
const { tWaterCenter, tWaterAt, zoneAt, tSegZone, rebuildTerrain3D, terrainInit, tcount, tFire, onLand, onDashPath, onTick, terrainSpeedMul, terrainSlowMul, terrainCoinMul, terrainDashingBlocked } = createTerrainRuntime(_rt, { consumeInputBuf: () => consumeInputBuf() });
const { absorbWardDamage, addCharge, addHitstop, afterimages, applyElement, applyPath, applyUpgrade, autoShare, boltPeriod, bossTiming, cardNameOf, castCleave, checkEvolutions, closeQuickCards, collectItem, cutBoss, destroySpirit, doParry, dropInkStep, evoHints, evoMatInfo, fireLanding, fireWave, frostLanding, gainXp, gapInfo, hurtZombie, incomingParryThreat, killZombie, magnetPull, makeBossSlash, makeSlash, openLevelUp, otherShape, pickQuick, pickUpgrade, preciseTarget, queueEcho, recommendedPick, slowMulOf, spawnEliteEvent, stepBolt, stepBolts, stepDying, stepEchoes, stepInkSteps, stepWard, tickQuick, tickStatuses, tintZombie, triggerGroundCrackHeat, upCardLevelText, upDesc, upLv, wardInfo } = createCombatEngine(_rt);
const { applySkin, bossCfg, calcHeroDamage, bossHasNewGimmick, bossMinions, bossPat, bossPatList, bossPhaseCheck, bossPoise, bossVisualOf, breakPillar, breakTotem, chantStroke, clashStroke, clearOrbitSpirits, cloneHeld, codexBoss, codexEvo, codexMon, dashAtBoss, drawBossPat, endBossSide, endShrink, goldShotMaterial, hazardGeo, hazardPool, heroHurt, heroHurtForce, onHeroHurtFx, beginHeroDeath, kiaiTap, kiaiWin, makePillarObj, makeReflectMesh, makeTotemObj, maybeEnd, mirrorSave, noteHit, notePatSeen, popClone, reflectGoldShots, reflectReady, refreshBossGlyphs, releaseShotMesh, relicDmgAdd, revealBoss, rhythmTap, sealStroke, shotGeo, shotMaterial, shotPool, showBossCard, spawnHazard, spawnShot, startBossPattern, startSeal, stepBoss, stepBossSummons, stepEnemySpecial, stepHazards, stepReflects, stepShots, stepShrink, summonDodgeTarget, syncBossOrbitSpirits, totemPool, trailMaterial, veilStroke } = createBossEngine(_rt);
/* 별점 (v0.32 §7.4): 클리어 1 + (체력 50% 이상 **또는** 피격 3회 이하) 1 + 도전 과제 1.
   정점 장(4·8·12)의 세 번째 별은 패턴 공략, 나머지 장은 콤보(0.8배) 또는 지형 도전. 수련 모드는 2개까지(§7.2). */
function star3Info(st) { return computeStar3Info(st, S, CFG); }
function starsFor(win) { return computeStarsFor(win, S, CFG, maxHp(), starCap()); }
const { endRun, step, stepDash, updateCam } = createRunLoop(_rt);
const { buy, cancelActiveStroke, clearInk, doResetStats, ensureLobbyHero3D, finishStroke, onDown, onMove, onUp, paintInk, pickAffordableStatUpgrade, refreshShop, resizeInk, resolveTieAxis, setDrawingActive, stepGapBuffer, strokeType, syncHeroCosmetic3D, syncLobbyStatus, syntheticPath } = createStrokeInput(_rt);
const _challengeCtrl = createChallengeController({
  getState: function () { return S; },
  getSave: function () { return save; },
  persist: function () { persist(); },
  cfg: CFG,
  shapeUnlock: SHAPE_UNLOCK,
  elById: $,
  challengeUnlocked: challengeUnlocked,
  challengeRecord: challengeRecord,
  curMode: curMode,
  spawnBoss: function (o) { return spawnBoss(o); },
  closeArena: (...a) => closeArena(...a),
  gainXp: (...a) => gainXp(...a),
  xpNeed: (...a) => xpNeed(...a),
  openLevelUp: (...a) => openLevelUp(...a),
  endRun: (...a) => endRun(...a),
  startRun: (...a) => startRun(...a),
  showBossCard: (...a) => showBossCard(...a),
  toast: (...a) => toast(...a),
  telemetry: telemetry,
});
function initChallenge(id, stageNo) { return _challengeCtrl.initChallenge(id, stageNo); }
function challengeProgress() { return _challengeCtrl.challengeProgress(); }
function endlessBoss() { return _challengeCtrl.endlessBoss(); }
function spawnRushBoss() { return _challengeCtrl.spawnRushBoss(); }
function startChallenge(id) { return _challengeCtrl.startChallenge(id); }
function renderChallenges() { return _challengeCtrl.renderChallenges(); }
let shopTab = 'stat';
const { buyCosmetic, buyEnergyPack, buyRelic, buySword, equipCosmetic, equipSword, renderShopTab, toggleRelic } = createShopLogic(_rt);
function ensureDailyFresh() { ensureDailyFreshState(save, todayKey()); }
function bumpDaily(qid, delta) { bumpDailyProgress(save, todayKey(), qid, delta); }
function actStarTotal(actNo) { return actStarTotalOf(save, actNo); }
function hasClaimableRetention() { return hasClaimableRetentionOf(save, todayKey()); }
function updateRetentionBadge() {
  const dot = $('dailyDot');
  if (dot) dot.hidden = !hasClaimableRetention();
  const sDot = $('shopDot');
  const canStat = STAT_DEFS.some(function (d) {
    const unlockN = d.unlockStage != null ? d.unlockStage : (d.unlock != null ? d.unlock : 1);
    const open = unlockN <= 1 || (save.maxStage || 1) >= unlockN;
    const lv = save[d.key] || 0;
    return open && lv < d.maxLv && (save.coins || 0) >= statUpgradeCost(lv, CFG);
  });
  if (sDot) sDot.hidden = !canStat;
  /* v635: 살 수 있는 단련이 있으면 성장 화면의 시선은 단련이 먼저 — 오늘 보상 점은 그때 숨긴다. */
  const gDot = $('growthRewardDot');
  if (gDot) gDot.hidden = !hasClaimableRetention() || canStat;
  const cDot = $('codexDot');
  if (cDot) {
    const pct = codexTotalPct(save);
    const claimed = save.codexClaimed || {};
    const canCodex = CODEX_MILESTONES.some(function (m) { return pct >= m.pct && !claimed[m.pct]; });
    cDot.hidden = !canCodex;
  }
}
function claimAttendance() {
  const res = claimAttendanceReward(save, todayKey());
  if (!res) return false;
  syncRetentionUi();
  toast(res.day + '일차 출석 완료 — ' + res.reward.label + ' 획득!');
  return true;
}
function claimDailyQuest(qid) {
  const q = claimDailyQuestReward(save, todayKey(), qid);
  if (!q) return false;
  syncRetentionUi();
  toast(q.name + ' 보상: +' + q.coins + '엽전');
  return true;
}
function claimStarChest(actNo, reqStars) {
  const ch = claimStarChestReward(save, todayKey(), actNo, reqStars);
  if (!ch) return false;
  syncRetentionUi();
  toast('제' + actNo + '막 ' + reqStars + '별 상자: +' + ch.coins + '엽전');
  return true;
}
function claimCodexMilestone(pct) {
  const ms = claimCodexMilestoneReward(save, todayKey(), pct, codexTotalPct(save));
  if (!ms) return false;
  persist(); renderCodex(); renderHud();
  toast('도감 ' + pct + '% 달성 보상: +' + ms.coins + '엽전');
  return true;
}
function claimAllCodexMilestonesUi() {
  const res = claimAllCodexMilestones(save, todayKey(), codexTotalPct(save));
  if (!res || !res.count) return false;
  persist(); renderCodex(); renderHud();
  toast('도감 달성 보상 ' + res.count + '건 일괄 수령: +' + res.coins + '엽전');
  return true;
}
function syncRetentionUi() {
  persist(); renderDailyOverlay(); renderHud(); updateRetentionBadge();
}
function startDailyDungeon(id, opts) {
  const chk = canEnterDailyDungeon(save, id, Date.now(), todayKey(), opts);
  if (!chk.ok) {
    if (chk.reason === 'locked') toast(chk.unlockStage + '장 클리어 시 해금됩니다.'); else if (chk.reason === 'limit') toast('오늘 이 비경의 도전 횟수(2회)를 모두 마쳤습니다.');
    else if (chk.reason === 'energy') toast('기력이 부족합니다 (보유 ' + chk.cur + '/' + chk.max + ' · 필요 ' + chk.cost + ').');
    return false;
  }
  startRun({ stage: chk.stageNo, dailyDungeon: id, dungeonTier: chk.tier, dungeonTrialSchool: chk.trialSchool, dungeonEnergyCost: chk.cost });
  return true;
}
function renderDailyOverlay(tab) {
  renderDailyView({
    initialTab: tab || null,
    save: save,
    dateKey: todayKey(),
    coinsEl: $('dailyCoins'),
    inkEl: $('dailyInk'),
    steelEl: $('dailySteel'),
    jadeEl: $('dailyJade'),
    tabsEl: $('dailyTabs'),
    bodyEl: $('dailyBody'),
    onClaimAttendance: claimAttendance,
    onClaimQuest: claimDailyQuest,
    onClaimChest: claimStarChest,
    onClaimAll: function () { const r = claimAllRetentionRewards(save, todayKey()); if (!r) return; syncRetentionUi(); toast('보상 ' + r.count + '건 일괄 수령! (+' + r.coins + '엽전)'); },
    onStartDungeon: startDailyDungeon,
    onSaveChange: function () { persist(); renderDailyOverlay(); }
  });
}
function wireShopTabs() {
  const tabs = $('shopTabs');
  if (tabs) {
    Array.prototype.forEach.call(tabs.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () { shopTab = b.getAttribute('data-tab'); renderShopTab(); });
    });
  }
  if ($('btnBuyBless')) $('btnBuyBless').addEventListener('click', function () {
    if (save.runBlessing || (save.coins || 0) < 250) return;
    save.coins -= 250;
    save.runBlessing = true;
    persist(); refreshShop(); renderHud();
    if (audio && audio.rewardOpen) audio.rewardOpen();
    toast('출정 축복 준비 완료! 다음 판 리롤 +2 · 시작 참 50%');
  });
  /* v643: 슬라이더 금빛 진행바 비율(--vol) 동기화 */
  const _volPaint = function (el) { const mn = Number(el.min || 0), mx = Number(el.max || 100); el.style.setProperty('--vol', (((Number(el.value) - mn) / ((mx - mn) || 1)) * 100).toFixed(1) + '%'); };
  const _bgmSliders = [$('volBgm'), $('volBgmLobby')].filter(Boolean);
  const _sfxSliders = [$('volSfx'), $('volSfxLobby')].filter(Boolean);
  let _initBgm = 100;
  try { _initBgm = Number(localStorage.getItem('siman_vol_bgm') ?? 100); } catch (e) { _initBgm = 100; }
  if (!Number.isFinite(_initBgm)) _initBgm = 100;
  if (audio && audio.setBgmVol) audio.setBgmVol(_initBgm / 100);
  _bgmSliders.forEach(function (el) {
    el.value = String(_initBgm);
    _volPaint(el);
    el.addEventListener('input', function () {
      _volPaint(el);
      const v = Number(el.value || 0);
      try { localStorage.setItem('siman_vol_bgm', String(v)); } catch (e) { /* non-fatal fallback */ }
      _bgmSliders.forEach(function (o) { if (o !== el) { o.value = String(v); _volPaint(o); } });
      if (audio && audio.setBgmVol) audio.setBgmVol(v / 100);
    });
  });
  let _initSfx = 100;
  try { _initSfx = Number(localStorage.getItem('siman_vol_sfx') ?? 100); } catch (e) { _initSfx = 100; }
  if (!Number.isFinite(_initSfx)) _initSfx = 100;
  if (audio && audio.setSfxVol) audio.setSfxVol(_initSfx / 100);
  _sfxSliders.forEach(function (el) {
    el.value = String(_initSfx);
    _volPaint(el);
    el.addEventListener('input', function () {
      _volPaint(el);
      const v = Number(el.value || 0);
      try { localStorage.setItem('siman_vol_sfx', String(v)); } catch (e) { /* non-fatal fallback */ }
      _sfxSliders.forEach(function (o) { if (o !== el) { o.value = String(v); _volPaint(o); } });
      if (audio && audio.setSfxVol) audio.setSfxVol(v / 100);
    });
  });
  const _mulBar = $('statMulBar');
  if (_mulBar) {
    _mulBar.querySelectorAll('[data-mul]').forEach(function (b) {
      b.addEventListener('click', function () {
        const m = Number(b.getAttribute('data-mul') || 1) || 1;
        window._simanBuyMul = m;
        _mulBar.querySelectorAll('[data-mul]').forEach(function (x) { x.classList.toggle('on', x === b); });
        refreshShop();
      });
    });
  }
  if ($('btnStatReset')) $('btnStatReset').addEventListener('click', function () { doResetStats(); });
}

/* §9.3 도감 화면: 귀물 8 · 보스 12 · 진화 10 · 패턴 9칸 */
function renderCodex(tabOverride) {
  if (tabOverride) renderCodex._tab = tabOverride;
  ensureDailyFresh();
  renderCodexView({
    save: save,
    bodyEl: $('codexBody'),
    bonusEl: $('codexBonus'),
    milestonesEl: $('codexMilestones'),
    tab: renderCodex._tab,
    initial3dSpecies: renderCodex._sp3d || 'hero',
    allowModelPreview: true,
    onTabChange: function (next, species) { renderCodex._tab = next; if (species) renderCodex._sp3d = species; renderCodex(); },
    counts: codexCounts(save),
    bonusPct: Math.round(codexBonus(save) * 100),
    totalPct: codexTotalPct(save),
    evoSlots: EVO_SLOTS,
    patSlots: PAT_SLOTS,
    monCode: MON_CODE,
    patCue: PAT_CUE,
    isBasePat: isBasePat,
    cardNameOf: cardNameOf,
    onClaimMilestone: claimCodexMilestone,
    onClaimAllMilestones: claimAllCodexMilestonesUi,
    startCodex3d: startCodex3d,
    playCodexAnim3d: playCodexAnim3d,
    stopCodex3d: stopCodex3d,
    unlockAllStory: !!developerMode,
    onPlayCutscene: function (cid) { playStoryCutscene(cid, { force: true, skipMark: true }); }
  });
}

/* §8.3 무늬 수련장 · 기믹/패링 드릴 컨트롤러 (modules/trainView.js 위임) */
const _trainCtrl = createTrainController({
  elById: $,
  getSave: function () { return save; },
  persist: function () { persist(); },
  getG: function () { return G; },
  syntheticPath: (...a) => syntheticPath(...a),
  showOv: (...a) => showOv(...a),
  hideOvs: (...a) => hideOvs(...a),
  getAudio: function () { return audio; },
  haptic: (...a) => haptic(...a),
  telemetry: telemetry,
  returnToGrowth: function () { shopTab = 'stat'; refreshShop(); showOv('ov-shop'); },
});
const train = _trainCtrl.train;
function renderTrainDrills() { return _trainCtrl.renderTrainDrills(); }
function trainStatsOf(shape) { return (save.train && save.train.stats && save.train.stats[shape]) ? (function(a){ const l=a.slice(-20),h=l.filter(Boolean).length; return {n:l.length,hit:h,rate:l.length?h/l.length:0}; })(save.train.stats[shape]) : {n:0,hit:0,rate:0}; }
function renderTrainShapes() { return _trainCtrl.renderTrainShapes(); }
function openTrain(from) { return _trainCtrl.openTrain(from); }
function closeTrain() { return _trainCtrl.closeTrain(); }
function wireTrain() { return _trainCtrl.wireTrain(); }
function trainFinish() { return _trainCtrl.trainFinish(); }

const { bindUi, guardEvents } = createUiBindings(_rt);
const { applyCameraLens, applyFxinkAtmo, applyStageAtmo, camDist, drawSightFog, fpsReport, loop, onResize, viewSpanFor } = createMainLoop(_rt);
async function boot() {
  const _tBoot = performance.now();
  loadSave();
  syncEnergy(save, Date.now(), todayKey());
  qa.mute = !!save.muted;
  try {
    guardEvents();
    bindUi();
    bindCutsceneUi();
    renderHud();
    refreshTitleHelp();
    renderModes();
    syncA11yUi();
  } catch (e) { console.warn('[심안] 초기 UI 바인딩 경고:', e); }
  /* v0.49 빠른 콜드 스타트: v0.45~v0.48은 3D 관절 뼈대를 기본 사용하므로,
     구형 2D 포즈 시트(preloadFigures)가 타이틀 진입을 최대 6초 막지 않도록 비동기 지연 로딩으로 전환한다.
     (?hero2d / ?mon2d 명시 시에만 동기 대기) */
  let need2d = false;
  try {
    const qs = new URLSearchParams(location.search);
    need2d = qs.has('hero2d') || qs.has('mon2d');
  } catch (e) { devWarn('[game] need2d query', e); }
  if (need2d) {
    try {
      await Promise.race([
        preloadFigures().catch(function () { return null; }),
        new Promise(function (res) { setTimeout(res, 2500); })
      ]);
    } catch (e) { devWarn('[game] preloadFigures', e); }
  }
  try { await probeAssets(); } catch (e) { console.warn('[심안] 에셋 탐색 경고:', e); }
  try { art = await buildArt(THREE); } catch (e) { console.warn('[심안] 아트 빌드 경고:', e); }
  try {
    three = await makeWorld();
    if (typeof window !== 'undefined') window.__simanWorldError = null;
  } catch (e) {
    if (typeof window !== 'undefined') window.__simanWorldError = String((e && (e.message || e)) || 'unknown');
    console.error('[심안] 3D 월드 초기화 실패:', e);
    three = null;
  }
  if (three && three.scene) {
    three.cleaveFlameHud = createCleaveFlameHud3D();
    three.cleaveFlameHud.ensureLoaded();
    bossFx.attachScene(THREE, three.scene);
    if (bossFx.attachVfx3d && three.vfx3d) bossFx.attachVfx3d(three.vfx3d);
    try { if (art && art.setCamera) art.setCamera(three.camera, three.renderer); } catch (e) { devWarn('[game] art setCamera', e); }
    setupChunkWorld((three.map && three.map.stageId) || 1, (three.map && three.map.id) || 'map1');
    applyFxinkAtmo((three.map && three.map.id) || 'map1');
    applyStageAtmo(stageOf(titleSel || save.stage || 1));
    previewStageWorld(titleSel || save.stage || 1);
  }
  ensureLobbyHero3D();
  loadMarkImages();
  resizeInk();
  onResize();
  renderHud();
  refreshTitleHelp();
  renderModes();
  syncA11yUi();
  if (!document.querySelector('.ov.show')) showOv('ov-title');
  try {
    const _bqs = new URLSearchParams(location.search);
    if (_bqs.get('boss') === '1' || devBossNow) {
      const _bst = Math.max(1, parseInt(_bqs.get('stage') || String(titleSel || save.stage || 1), 10) || 1);
      setTimeout(function () { startRun({ stage: _bst, bossOnly: true }); }, 120);
    }
  } catch (e) { devWarn('[game] bossNow query', e); }
  persist(true);
  if (typeof window !== 'undefined' && !window.__simanEnergyTicker) {
    window.__simanEnergyTicker = setInterval(function () {
      if ($('ov-title') && $('ov-title').classList.contains('show')) syncLobbyStatus();
    }, 1000);
  }
  /* v0.35/v0.49: 타이틀이 즉시 조작 가능해진 뒤 백그라운드로 예열·디오라마 프리로드 수행 */
  try { titlePrewarm(); } catch (e) { devWarn('[game] titlePrewarm', e); }
  try {
    if (!heroGlbReady()) {
      Promise.resolve(preloadHeroGlb()).catch(function (e) { devWarn('[game] hero preload', e); });
    }
  } catch (e) { devWarn('[game] hero preload UI', e); }
  if (need2d || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('arena') === '0')) { setTimeout(function () {
    try { preloadDiorama(); } catch (e) { devWarn('[game] preloadDiorama', e); }
    if (need2d) { try { preloadFigures().catch(function (e) { devWarn('[game] preloadFigures async', e); }); } catch (e) { devWarn('[game] preloadFigures call', e); } }
  }, 800); }
  if (!raf) loop(now());
  window.GPv2.ready = true;
  window.GPv2.assetsUsed = art ? art.used : null;
  perfMark('boot_ready', performance.now() - _tBoot, { need2d: need2d });
}

const GPv2 = { ready: false, assetsUsed: null };
window.GPv2 = GPv2;
async function retryWorldBoot() {
  if (three && three.scene) return true;
  try { if (typeof releaseLobby3dContext === 'function') releaseLobby3dContext(); else if (typeof stopLobby3d === 'function') stopLobby3d(); } catch (e) { devWarn('[game] releaseLobby3dContext retry', e); }
  await new Promise(function (res) { setTimeout(res, 60); });
  try {
    three = await makeWorld();
    if (typeof window !== 'undefined') window.__simanWorldError = null;
    if (three && three.scene) {
      three.cleaveFlameHud = createCleaveFlameHud3D();
      three.cleaveFlameHud.ensureLoaded();
      bossFx.attachScene(THREE, three.scene);
      if (bossFx.attachVfx3d && three.vfx3d) bossFx.attachVfx3d(three.vfx3d);
      try { if (art && art.setCamera) art.setCamera(three.camera, three.renderer); } catch (e) { devWarn('[game] art setCamera', e); }
      setupChunkWorld((three.map && three.map.stageId) || 1, (three.map && three.map.id) || 'map1');
      applyFxinkAtmo((three.map && three.map.id) || 'map1');
      applyStageAtmo(stageOf(titleSel || save.stage || 1));
      previewStageWorld(titleSel || save.stage || 1);
      onResize();
      return true;
    }
    return false;
  } catch (e) {
    if (typeof window !== 'undefined') window.__simanWorldError = String((e && (e.message || e)) || 'unknown');
    console.error('[심안] 3D 월드 재초기화 실패:', e);
    three = null;
    return false;
  }
}
function loadSimanQa() {
  if (!_IS_LOCAL_DEV_HOST) return Promise.resolve(null);
  if (window.GPv2 && typeof window.GPv2.resetSave === 'function') return Promise.resolve(window.GPv2);
  return import('./modules/qaBridge.js?v=v717').then(function (m) {
    const prevReady = !!(window.GPv2 && window.GPv2.ready);
    const prevAssets = window.GPv2 ? window.GPv2.assetsUsed : null;
    const bridge = m.createQaBridge(_rt);
    bridge.ready = prevReady;
    bridge.assetsUsed = prevAssets;
    window.GPv2 = bridge;
    return bridge;
  });
}
if (_IS_LOCAL_DEV_HOST) {
  window.loadSimanQa = loadSimanQa;
  if (developerMode || (typeof location !== 'undefined' && /[?&](qa|debug|dev)=1/i.test(location.search || ''))) {
    loadSimanQa().catch(function (e) { devWarn('[game] lazy qaBridge', e); });
  }
}
const worldReady = boot();

/* v0.85 보스·중갑·석상 무기 스윙/내려찍기 임팩트 프레임 동기화 & 로비 실시간 3D 미리보기 */
if (typeof window !== 'undefined') {
  window.__simanOnWeaponSwing = function (species, kind) {
    if (audio && audio.heavySweep && (/^boss/.test(species) || species === 'heavy')) audio.heavySweep();
  };
  window.__simanOnWeaponImpact = function (species, kind, x, z) {
    const heavyHit = (kind === 'slam' || species === 'stone' || species === 'heavy');
    if (!heavyHit) return;
    if (audio && audio.heavySlam) audio.heavySlam();
    if (S) S.shake = Math.max(S.shake || 0, /^boss/.test(species) ? 0.24 : 0.14);
    try { triggerGroundCrackHeat(x, z, /^boss/.test(species) ? 3.8 : 2.6, /^boss/.test(species) ? 0xff7040 : 0xd4c2a0); } catch (e) { devWarn('[game] groundCrackHeat', e); }
    if (three && three.vfx3d && three.vfx3d.spawnImpactBurst) {
      three.vfx3d.spawnImpactBurst(x, z, {
        radius: /^boss/.test(species) ? 2.6 : 1.8,
        colorHex: /^boss/.test(species) ? 0xff7040 : 0xc8b288,
        coreHex: 0xffe8c2,
        debrisCount: /^boss/.test(species) ? 8 : 5,
        debrisColor: 0x3b3530,
        smokeTint: 'dust',
        smokeCount: 3,
        sparkCount: /^boss/.test(species) ? 10 : 6,
        flash: false,
        markMode: 'crater'
      });
    }
  };
  let _lastBossFootstepAt = 0;
  const _bossFootstepFb = { shake: 0, dustCount: 0, dustScale: 0.48, shockRing: false, ringR1: 1.2 };
  window.__simanOnBossFootstep = function (species, foot, trauma, x, z) {
    if (!S || !S.playing || S.paused || S.over) return;
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (nowMs - _lastBossFootstepAt < 220) return;
    _lastBossFootstepAt = nowMs;
    const fx = Number.isFinite(x) ? x : (S.boss ? S.boss.x : 0);
    const fz = Number.isFinite(z) ? z : (S.boss ? S.boss.z : 0);
    const dist = S.hero ? Math.hypot(fx - S.hero.x, fz - S.hero.z) : 6;
    const reduced = !!(a11yShake() || (typeof reducedMotion === 'function' && reducedMotion()));
    const fb = computeBossFootstepFeedback(trauma, dist, reduced, _bossFootstepFb);
    if (fb.shake > 0) S.shake = Math.max(S.shake || 0, fb.shake);
    if (three && three.vfx3d) {
      if (fb.dustCount > 0 && three.vfx3d.spawnSmokePlume) {
        three.vfx3d.spawnSmokePlume(fx, fz, fb.dustCount, {
          tint: 'dust', y: 0.12, scale: fb.dustScale, speed: 1.15, life: 0.46, opacity: 0.36, spread: 0.30
        });
      }
      if (fb.shockRing && three.vfx3d.spawnShockwaveDust) {
        three.vfx3d.spawnShockwaveDust(fx, fz, { r0: 0.30, r1: fb.ringR1, colorHex: 0x8a7d6a, reducedMotion: reduced });
      }
    }
  };
  (function initLobby3dV3() {
    const cv = document.getElementById('lobby3dCanvas');
    const img = document.getElementById('lobbyHeroImg');
    const titleEl = document.getElementById('ov-title');
    if (!cv || !img) return;
    function getCurStyle() {
      const ck = cloakOf ? cloakOf(save) : null;
      const ckId = (ck && ck.id) || 'ink';
      const flv = swordForgeLv ? swordForgeLv(save) : 0;
      const prof = cloakShaderProfileOf(ckId);
      const sw = swordOf ? swordOf(save) : null;
      const swHex = sw ? (SWORD_GLOW_MAP[sw.id] != null ? SWORD_GLOW_MAP[sw.id] : null) : null;
      const trEq = trailOf ? trailOf(save) : null;
      const trId = (trEq && trEq.id) || 'ink';
      const tr = (COSMETIC_TRAILS && COSMETIC_TRAILS.find(function (t) { return t.id === trId; })) || trEq;
      const coreHex = tr && tr.id !== 'ink' ? tr.coreHex : null;
      const hotHex = tr && tr.id !== 'ink' ? tr.hotHex : null;
      return { prof: prof, flv: flv, swHex: swHex, coreHex: coreHex, hotHex: hotHex };
    }
    function syncActive3d() {
      const st = getCurStyle();
      if (titleEl && titleEl.classList.contains('show')) {
        cv.hidden = false;
        startLobby3d(cv, st.prof, st.flv, { mode: 'lobby' }).then(function (ok) {
          if (ok && titleEl.classList.contains('show')) {
            img.style.opacity = '0';
            img.style.visibility = 'hidden';
            img.hidden = true;
          } else if (!ok) {
            img.hidden = false;
            img.style.visibility = '';
            img.style.opacity = '';
          }
        });
        syncLobby3dStyle(st.prof, st.flv, st.swHex, st.coreHex, st.hotHex);
        return;
      }
      stopLobby3d();
    }
    window._simanSyncPreview3d = syncActive3d;
    if (typeof MutationObserver !== 'undefined') {
      if (titleEl) new MutationObserver(syncActive3d).observe(titleEl, { attributes: true, attributeFilter: ['class'] });
      const stageEl = document.getElementById('lobbyHeroStage');
      if (stageEl) {
        new MutationObserver(function () {
          const st = getCurStyle();
          syncLobby3dStyle(st.prof, st.flv, st.swHex, st.coreHex, st.hotHex);
        }).observe(stageEl, { attributes: true, attributeFilter: ['data-cloak'] });
      }
    }
    syncActive3d();
  })();
}