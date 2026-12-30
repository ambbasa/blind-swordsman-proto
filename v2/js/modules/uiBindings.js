import { useBossFlask } from './soulslikeCombat.js?v=v699';
/* v2/js/modules/uiBindings.js — 심안: 묵검 v1.26 DOM 이벤트 가드·UI 바인딩 */

import { createDrillState, getDrillDef } from './trainingDrills.js?v=v699';
import { devWarn } from './combatJuice.js?v=v699';
import { encodeSaveCode, decodeSaveCode } from './saveCode.js?v=v699';

function bindAppShellDock($, rt) {
  if ($('btnDockHome')) $('btnDockHome').addEventListener('click', function () {
    if (rt.S && (rt.S.won || rt.S.lost)) { rt.showOv('ov-result'); return; }
    rt.showOv('ov-title');
  });
  if ($('btnShop')) $('btnShop').addEventListener('click', function () {
    if ($('ov-shop') && $('ov-shop').classList.contains('show') && rt.shopTab !== 'codex') {
      const sc = $('shopStatList'); if (sc) sc.scrollTop = 0; return;
    }
    if (rt.shopTab === 'codex') rt.shopTab = 'stat';
    rt.refreshShop(); rt.showOv('ov-shop');
  });
  if ($('btnGrowthCodexTree')) $('btnGrowthCodexTree').addEventListener('click', function () {
    if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).codexTree) { rt.toast('2장 도달 시 해금됩니다'); return; }
    rt.shopTab = 'codex'; rt.refreshShop(); rt.showOv('ov-shop');
  });
  if ($('btnGrowthCodex')) $('btnGrowthCodex').addEventListener('click', function () {
    if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).codex) { rt.toast('2장 도달 시 해금됩니다'); return; }
    rt.codexFrom = 'growth'; rt.syncCodexBackLabel();
    rt.renderCodex(); rt.showOv('ov-codex');
  });
  if ($('btnGrowthRewards')) $('btnGrowthRewards').addEventListener('click', function () { rt.renderDailyOverlay('rewards'); rt.showOv('ov-daily'); });
  if ($('btnGrowthDungeon')) $('btnGrowthDungeon').addEventListener('click', function () {
    if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).dungeon) { rt.toast('1막(4장) 돌파 시 해금됩니다'); return; }
    rt.renderDailyOverlay('dungeon'); rt.showOv('ov-daily');
  });
  if ($('btnGrowthTrain')) $('btnGrowthTrain').addEventListener('click', function () { rt.openTrain('growth'); });
  if ($('btnDockCodexTree')) $('btnDockCodexTree').addEventListener('click', function () {
    if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).codexTree) { rt.toast('2장 도달 시 해금됩니다'); return; }
    if ($('ov-shop') && $('ov-shop').classList.contains('show') && rt.shopTab === 'codex') {
      const sc = $('shopBody'); if (sc) sc.scrollTop = 0; return;
    }
    rt.shopTab = 'codex'; rt.refreshShop(); rt.showOv('ov-shop');
  });
  if ($('btnCodexBack')) $('btnCodexBack').addEventListener('click', function () {
    if (rt.codexFrom === 'growth' && rt.backToGrowth) { rt.backToGrowth(); return; }
    if ($('btnCodexClose')) $('btnCodexClose').click();
  });
  if ($('btnShopHeadReset')) $('btnShopHeadReset').addEventListener('click', function () { if ($('btnStatReset')) $('btnStatReset').click(); });
}

function syncCodexBackLabel($, rt) {
  const b = $('btnCodexBack');
  if (!b) return;
  const fromGrowth = rt.codexFrom === 'growth';
  b.textContent = fromGrowth ? '← 성장' : '←';
  b.setAttribute('aria-label', fromGrowth ? '성장으로 돌아가기' : '도감 닫기');
}

export function createUiBindings(rt) {
  const $ = rt.$;
function guardEvents() {
  const app = $('app');
  function stop(e) { e.preventDefault(); }
  /* v1 교훈: 버튼 위 터치를 preventDefault하면 모바일에서 click이 사라진다. */
  function stopTouch(e) {
    /* v0.71.1: 버튼 및 스크롤 가능한 오버레이 내부(무구·유물·치장·수련표·도감)에서는 터치 스크롤을 막지 않는다. */
    if (e.target && e.target.closest && e.target.closest('button,a,input,label,.shop-list,.cosmetic-grid,.daily-body,.codex-body,.ov.show .card')) return;
    e.preventDefault();
  }
  ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) {
    document.addEventListener(ev, stopTouch, { passive: false });
    app.addEventListener(ev, stopTouch, { passive: false });
  });
  document.addEventListener('contextmenu', stop);
  document.addEventListener('dblclick', stop);
  window.addEventListener('scroll', function () { window.scrollTo(0, 0); });
  app.addEventListener('pointerdown', rt.onDown);
  window.addEventListener('pointermove', rt.onMove);
  window.addEventListener('pointerup', rt.onUp);
  window.addEventListener('pointercancel', rt.onUp);
  app.addEventListener('lostpointercapture', rt.onUp);
  window.addEventListener('blur', function () { if (rt.cancelActiveStroke) rt.cancelActiveStroke(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && rt.cancelActiveStroke) rt.cancelActiveStroke(); });
  window.addEventListener('resize', rt.onResize);
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    /* 상점·도감·수련장 같은 메뉴 오버레이가 열려 있으면 ESC는 그 오버레이 닿기(overlayShell)만 맡는다.
       예전에는 같은 ESC가 상점을 닫은 뒤 일시정지까지 열어, 메뉴를 닫을 때 판이 멈춰 있었다. */
    const menus = ['ov-stages', 'ov-shop', 'ov-daily', 'ov-loadout', 'ov-codex', 'ov-train', 'ov-level', 'ov-altar', 'ov-stage', 'ov-result', 'ov-title'];
    for (let i = 0; i < menus.length; i++) {
      const el = $(menus[i]);
      if (el && el.classList.contains('show')) return;
    }
    if (rt.S && rt.S.paused === 'manual') rt.resumeRun();
    else if (rt.S && rt.S.playing) rt.pauseRun();
  });
}
function bindSettingsAndStagesUi($, rt) {
  function setSettingsOpen(open) {
    const r = $('titleA11y'), bd = $('settingsBackdrop');
    if (r) r.hidden = !open;
    if (bd) bd.hidden = !open;
  }
  if ($('btnA11y')) $('btnA11y').addEventListener('click', function (e) {
    if (e && e.stopPropagation) e.stopPropagation();
    const r = $('titleA11y');
    setSettingsOpen(r ? r.hidden : true);
  });
  if ($('btnSettingsClose')) $('btnSettingsClose').addEventListener('click', function () { setSettingsOpen(false); });
  if ($('settingsBackdrop')) $('settingsBackdrop').addEventListener('click', function () { setSettingsOpen(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $('titleA11y') && !$('titleA11y').hidden) setSettingsOpen(false);
  });
  if ($('btnStagePrev')) $('btnStagePrev').addEventListener('click', function () {
    const cur = rt.clamp((rt.titleSel != null ? rt.titleSel : (rt.save.stage || 1)) | 0, 1, rt.STAGES.length);
    if (cur <= 1) return;
    rt.titleSel = cur - 1;
    if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'hline');
    rt.refreshTitleHelp();
    rt.previewStageWorld(rt.titleSel);
  });
  if ($('btnStageNext')) $('btnStageNext').addEventListener('click', function () {
    const maxU = rt.unlockedMax();
    const cur = rt.clamp((rt.titleSel != null ? rt.titleSel : (rt.save.stage || 1)) | 0, 1, rt.STAGES.length);
    if (cur >= maxU) return;
    rt.titleSel = cur + 1;
    if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'hline');
    rt.refreshTitleHelp();
    rt.previewStageWorld(rt.titleSel);
  });
  if ($('btnStagePicker')) $('btnStagePicker').addEventListener('click', function () {
    rt.refreshTitleHelp();
    rt.showOv('ov-stages');
  });
  if ($('btnStagesX')) $('btnStagesX').addEventListener('click', function () {
    rt.hideOvs(); rt.showOv('ov-title');
  });
  if ($('btnStagesClose')) $('btnStagesClose').addEventListener('click', function () {
    rt.hideOvs();
    rt.beginStage(rt.upcomingRun());
  });
  const smTabs = $('stagesModeTabs');
  if (smTabs) {
    smTabs.querySelectorAll('button[data-stab]').forEach(function (tb) {
      tb.addEventListener('click', function () {
        const mode = tb.getAttribute('data-stab') || 'story';
        smTabs.querySelectorAll('button[data-stab]').forEach(function (b) {
          const on = b === tb;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        const sp = $('stagesStoryPane'), cp = $('stagesChalPane');
        if (sp) sp.hidden = mode !== 'story';
        if (cp) cp.hidden = mode !== 'challenge';
      });
    });
  }
}

function bindUi() {
  if ($('btnMute')) $('btnMute').addEventListener('click', function (e) { e.stopPropagation(); rt.setMuted(!rt.save.muted); });
  if ($('btnMute2')) $('btnMute2').addEventListener('click', function () { rt.setMuted(!rt.save.muted); });
  if ($('btnPause')) $('btnPause').addEventListener('click', function (e) { e.stopPropagation(); rt.pauseRun(); });
  if ($('btnBossFlask')) $('btnBossFlask').addEventListener('click', function (e) { e.stopPropagation(); useBossFlask(rt); });
  if ($('btnCleave')) $('btnCleave').addEventListener('click', function (e) {
    e.stopPropagation();
    if (!rt.S || !rt.S.playing || rt.S.paused) return;
    const max = rt.CFG.cleaveCharge || 100;
    if ((rt.S.charge || 0) < max) return;
    rt.castCleave({ type: 'circle', cleave: true });
  });
  if ($('btnResume')) $('btnResume').addEventListener('click', function () { rt.resumeRun(); });
  if ($('btnPauseRestart')) $('btnPauseRestart').addEventListener('click', function () {
    const n = (rt.S && rt.S.stageNo) || rt.save.stage || 1;
    const opts = { stage: n, bossOnly: !!(rt.S && rt.S.bossOnly) };
    if (rt.S && rt.S.challenge) opts.challenge = rt.S.challenge;
    if (rt.S && rt.S.dailyDungeon) {
      opts.dailyDungeon = rt.S.dailyDungeon;
      opts.dungeonTier = rt.S.dungeonTier;
      opts.dungeonTrialSchool = rt.S.dungeonTrialSchool;
    }
    rt.startRun(opts);
  });
  if ($('btnPauseSettings')) $('btnPauseSettings').addEventListener('click', function (e) {
    if (e && e.stopPropagation) e.stopPropagation();
    const r = $('titleA11y'), bd = $('settingsBackdrop');
    if (r) r.hidden = false;
    if (bd) bd.hidden = false;
  });
  if ($('btnQuit')) $('btnQuit').addEventListener('click', function () { rt.quitRun(); });
  /* 전투 기록은 선택 시 기기에만 저장한다. */
  function syncRecBtn() {
    const b = $('btnRec');
    if (b) b.textContent = '기기 내 전투 기록: ' + (rt.telemetry.isOptIn() ? '켬' : '끔');
  }
  if ($('btnRec')) $('btnRec').addEventListener('click', function () {
    rt.telemetry.setOptIn(!rt.telemetry.isOptIn()); syncRecBtn();
    rt.toast(rt.telemetry.isOptIn() ? '전투 기록을 이 기기에 저장합니다' : '기기 내 전투 기록을 껐습니다');
  });
  if ($('btnRecOut')) $('btnRecOut').addEventListener('click', function () {
    rt.telemetry.save();
    if (rt.telemetry.download()) rt.toast('기록을 파일로 내보냈습니다 (' + rt.telemetry.stats().total + '개)');
    else rt.toast('내보내지 못했습니다');
  });
  syncRecBtn();
  rt.uiRouter.mountAudioPill();
  rt.uiRouter.bindStartAndTrain({
    onStart: function () { rt.beginStage(rt.upcomingRun()); },
    onTrain: function () { rt.openTrain(); }
  });
  rt.hudCtrl.syncMuteUi(!!rt.save.muted);
  rt.hudCtrl.syncActTheme(rt.actOf(rt.save.stage || 1));
  rt.wireShopTabs();
  rt.wireTrain();
  bindAppShellDock($, rt);
  if ($('btnCosClose')) $('btnCosClose').addEventListener('click', function () { rt.hideOvs(); rt.showOv('ov-title'); });
  if ($('btnDaily')) $('btnDaily').addEventListener('click', function () { if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).dungeon) { rt.toast('1막(4장) 돌파 시 해금됩니다'); return; } rt.renderDailyOverlay('dungeon'); rt.showOv('ov-daily'); });
  if ($('btnQuickAttend')) $('btnQuickAttend').addEventListener('click', function () { rt.renderDailyOverlay('rewards'); rt.showOv('ov-daily'); });
  if ($('btnDailyClose')) $('btnDailyClose').addEventListener('click', function () { rt.hideOvs(); rt.showOv('ov-title'); });
  [['ov-shop', 'btnShopClose'], ['ov-daily', 'btnDailyClose'], ['ov-codex', 'btnCodexClose'], ['ov-stages', 'btnStagesX']].forEach(function (pair) {
    const ov = $(pair[0]);
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov && $(pair[1])) $(pair[1]).click(); });
  });
  if ($('btnResultUpgrade')) $('btnResultUpgrade').addEventListener('click', function () {
    const kind = this.dataset.kind || 'stat';
    const id = this.dataset.stat || '';
    const rail = this.dataset.rail || 'stat';
    if (kind === 'stat' && id && rt.buy(id)) {
      rt.toast('강화 완료 — 다시 도전해 보세요!');
      const next = rt.resolveResultGoalAction ? rt.resolveResultGoalAction(rt.save, rt.CFG) : null;
      if (next && next.ready) {
        this.dataset.kind = next.kind;
        this.dataset.stat = next.id;
        this.dataset.rail = next.shopRail;
        this.textContent = next.ctaLabel;
      } else {
        this.hidden = true;
      }
      return;
    }
    if (rail === 'codex') {
      rt.refreshShop();
      rt.showOv('ov-shop');
      const shopOv = $('ov-shop');
      if (shopOv) shopOv.dataset.mode = 'codex';
      return;
    }
    if (rt.setShopRail) rt.setShopRail(rail);
    else rt.refreshShop();
    rt.showOv('ov-shop');
  });
  if ($('btnCodex')) $('btnCodex').addEventListener('click', function () { if (rt.lobbyUnlockState && !rt.lobbyUnlockState(rt.save).codex) { rt.toast('2장 도달 시 해금됩니다'); return; } rt.codexFrom = 'lobby'; rt.syncCodexBackLabel(); rt.renderCodex(); rt.showOv('ov-codex'); });
  if ($('btnCodexClose')) $('btnCodexClose').addEventListener('click', function () {
    rt.hideOvs();
    if (rt.S && (rt.S.won || rt.S.lost)) rt.showOv('ov-result');
    else rt.showOv('ov-title');
  });
  if ($('btnResultCodex')) $('btnResultCodex').addEventListener('click', function () {
    rt.codexFrom = 'result'; rt.syncCodexBackLabel();
    rt.renderCodex('pat');
    rt.showOv('ov-codex');
  });
  if ($('btnTrainClose')) $('btnTrainClose').addEventListener('click', function () { rt.closeTrain(); });
  if ($('btnTrainX')) $('btnTrainX').addEventListener('click', function () { rt.closeTrain(); });
  if ($('btnTrainBack')) $('btnTrainBack').addEventListener('click', function () { rt.closeTrain(); });
  rt.backToGrowth = function () { rt.shopTab = 'stat'; rt.refreshShop(); rt.showOv('ov-shop'); };
  rt.syncCodexBackLabel = function () { syncCodexBackLabel($, rt); };
  if ($('btnDailyBack')) $('btnDailyBack').addEventListener('click', rt.backToGrowth);
  if ($('btnCodexTreeBack')) $('btnCodexTreeBack').addEventListener('click', rt.backToGrowth);
  if ($('btnTrainTut')) $('btnTrainTut').addEventListener('click', function () { rt.closeTrain(); rt.startRun({ stage: 1, replay: true }); });
  if ($('btnLobbyTut')) $('btnLobbyTut').addEventListener('click', function () { if ($('titleA11y')) $('titleA11y').hidden = true; if ($('settingsBackdrop')) $('settingsBackdrop').hidden = true; rt.startRun({ stage: 1, replay: true }); });
  $('btnShopClose').addEventListener('click', function () {
    if (rt.S && (rt.S.won || rt.S.lost)) rt.showOv('ov-result');
    else rt.showOv('ov-title');
  });
  $('btnResultShop').addEventListener('click', function () { rt.refreshShop(); rt.showOv('ov-shop'); });
  if ($('btnBossRush')) $('btnBossRush').addEventListener('click', function () {
    if (this.dataset.locked === '1') {
      const sel = rt.clamp((rt.titleSel != null ? rt.titleSel : (rt.save.stage || 1)) | 0, 1, rt.MAX_STAGE || 16);
      rt.toast(sel + '장을 클리어하면 보스 직행이 열려요');
      return;
    }
    const n = rt.clamp((rt.titleSel != null ? rt.titleSel : (rt.save.stage || 1)) | 0, 1, rt.MAX_STAGE || 16);
    rt.startRun({ stage: n, bossOnly: true });
  });
  if ($('btnDevPhase2')) $('btnDevPhase2').addEventListener('click', function () {
    const b = rt.S && rt.S.boss;
    if (!b || !b.alive) return;
    b.hp = Math.min(b.hp, Math.max(1, Math.round(b.maxHp * 0.58)));
    if (rt.bossPhaseCheck) rt.bossPhaseCheck(b);
    if (rt.renderHud) rt.renderHud();
  });
  if ($('btnDevWard')) $('btnDevWard').addEventListener('click', function () {
    if (!rt.S || !rt.S.playing) return;
    if (rt.applyUpgrade) rt.applyUpgrade('ward');
  });
  if ($('btnDevOpen')) $('btnDevOpen').addEventListener('click', function () {
    const b = rt.S && rt.S.boss;
    if (!b || !b.alive) return;
    b.openUntil = Math.max(b.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
  });
  if ($('btnDevFx')) $('btnDevFx').addEventListener('click', function () {
    const vl = rt.three && rt.three.vfxLab;
    const sx = rt.three && rt.three.shaderFx3d;
    const bfx = rt.bossFx;
    const h = rt.S && rt.S.hero;
    if (!h || (!vl && !sx)) return;
    const hx = h.x, hz = h.z;
    /* v415: 신규 Rust 3D VFX(암반 파열·3D 뇌전·3D 곡면 검기) + 4종 16프레임 시네마틱 플립북 + 동적 광원 + VFX.LAB 전체 쇼케이스 */
    if (sx) {
      /* Wave 1 (0ms): 신규 Rust 3D VFX 메쉬 3종 + 4종 시네마틱 16프레임 플립북 + 동적 광원 (1.35초 강조 연출) */
      sx.spawnFlipbook(hx - 3.2, hz + 2.0, 'impact', { r: 3.6, dur: 1.35, y: 0.48, gain: 1.65 });
      sx.spawnFlipbook(hx + 3.2, hz - 2.0, 'ink',    { r: 3.5, dur: 1.35, y: 0.48, gain: 1.65 });
      sx.spawnFlipbook(hx + 3.2, hz + 2.0, 'frost',  { r: 3.5, dur: 1.35, y: 0.48, gain: 1.65 });
      sx.spawnFlipbook(hx - 3.2, hz - 2.0, 'blood',  { r: 3.6, dur: 1.35, y: 0.48, gain: 1.65 });
      sx._spawnVfxMesh('eruption',  hx - 3.2, 0.0,  hz + 2.0, { dur: 1.45, scale: 1.45 });
      sx._spawnVfxMesh('lightning', hx,       0.05, hz - 3.2, { dur: 1.25, scale: 1.45 });
      sx._spawnVfxMesh('slashArc',  hx,       0.75, hz + 0.2, { dur: 1.10, scale: 1.55, ry: 0.4 });
      sx.spawnLightFlash(hx - 3.2, hz + 2.0, 0xff7824, 7.5, 1.1, 1.3);
      sx.spawnLightFlash(hx,       hz - 3.2, 0x66e0ff, 7.5, 1.1, 1.5);
      sx.spawnDryBrushSlash(hx - 2.4, hz - 3.2, hx + 2.4, hz - 3.2, { kind: 'lightning', width: 2.2, dur: 0.9 });
      sx.spawnDryBrushSlash(hx - 2.6, hz + 0.4, hx + 2.6, hz - 0.6, { kind: 'slash', width: 2.6, edgeHex: 0x38f0c8, dur: 0.9 });
      sx.spawnDissolve(hx, hz - 2.0, { scale: 1.15 });
    }
    if (bfx && bfx.spawnImpact3D) {
      bfx.spawnImpact3D(hx, hz, 4.2, 1.1);
    }
    /* Wave 2 (420ms): 기존 VFX.LAB 7종 + 수묵 충격파·결계·보스 혈월 참격·물결 */
    window.setTimeout(function () {
      if (vl) {
        vl.spawnFlamePillar(hx - 4.4, hz + 2.8, { scale: 0.95, speed: 1.0 });
        vl.spawnCrescentSlash(hx, hz + 0.2, { scale: 1.35, rotY: 0.35, speed: 0.85 });
        vl.spawnBlackHole(hx + 4.4, hz - 2.6, { scale: 0.95, speed: 1.0 });
        vl.spawnFrostNova(hx + 4.4, hz + 3.0, { scale: 0.9, speed: 1.0 });
        vl.spawnToxicPlume(hx - 4.4, hz - 2.6, { scale: 0.95, speed: 1.0 });
        vl.spawnThunderStrike(hx, hz - 4.6, { scale: 0.9, speed: 0.9 });
        vl.spawnSpiralWard(hx, hz + 4.4, { scale: 0.85, speed: 1.0 });
      }
      if (sx) {
        sx.spawnDryBrushSlash(hx - 3.2, hz + 2.8, hx + 3.2, hz + 2.8, { kind: 'boss', width: 2.8 });
        sx.spawnShockwave(hx, hz, { r: 4.5 });
        sx.spawnBarrierPulse(hx, hz, { r: 3.4 });
        sx.spawnWaterRipple(hx, hz + 3.8, { r: 3.0 });
      }
    }, 420);
  });
  if ($('btnResultRetry')) $('btnResultRetry').addEventListener('click', function () {
    const n = (rt.S && rt.S.stageNo) || rt.save.stage || 1;
    rt.startRun({ stage: n, bossOnly: !!(rt.S && rt.S.bossOnly) });
  });
  if ($('btnResultTitle')) $('btnResultTitle').addEventListener('click', function () {
    rt.hideOvs(); rt.showOv('ov-title');
  });
  $('btnResultGo').addEventListener('click', function () {
    const n = (rt.S && rt.S.won && rt.S.nextStage) ? rt.S.nextStage : ((rt.S && rt.S.stageNo) || rt.save.stage || 1);
    if (rt.S && !rt.S.noScore) rt.telemetry.event('result_choice', { stage: rt.S.stageNo, next: n, won: rt.S.won, action: n === rt.S.stageNo ? 'retry' : 'advance' });
    if (rt.S && rt.S.won && rt.S.nextStage && !rt.qa.noDelay) { rt.beginStage(n); return; }
    rt.startRun({ stage: n, bossOnly: !!(rt.S && rt.S.bossOnly && n === rt.S.stageNo) });
  });
  if ($('btnStageGo')) $('btnStageGo').addEventListener('click', function (e) { e.stopPropagation(); rt.goStageNow(true); });
  if ($('ov-stage')) $('ov-stage').addEventListener('click', function () { rt.goStageNow(true); });
  if ($('btnLobbyEnergy')) $('btnLobbyEnergy').addEventListener('click', function () { rt.refreshShop(); rt.showOv('ov-shop'); });
  if ($('btnDockHome')) $('btnDockHome').addEventListener('click', function () {
    ['ov-stages', 'ov-shop', 'ov-daily', 'ov-codex', 'ov-train'].forEach(function (id) {
      const el = $(id); if (el) el.classList.remove('show');
    });
    try { rt.stopCodex3d(); } catch (e) { devWarn('[uiBindings] stopCodex3d', e); }
    rt.showOv('ov-title');
  });
  document.querySelectorAll('[data-buy]').forEach(function (b) {
    b.addEventListener('click', function () { rt.buy(b.getAttribute('data-buy')); });
  });
  /* v0.30 §7.2 모드 선택 · §8.1 수련 다시 보기 · §11 접근성 · 튜토리얼 건너뛰기 */
  $('judgeFlash').addEventListener('animationend', function () { this.hidden = true; const a = $('app'); if (a) a.classList.remove('judge-active'); });
  bindSettingsAndStagesUi($, rt);
  function applyGfxPreset(mode) {
    rt.save.a11y = rt.save.a11y || { colorblind: 0, shake: 0 };
    rt.save.a11y.gfx = mode;
    rt.persist();
    rt.syncA11yUi();
    if (!rt.three) return;
    try {
      const dprMax = mode === 'light' ? 1.0 : (mode === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, rt.IS_MOBILE ? 1.5 : 2));
      rt.three.dprCap = rt.DPR_QUERY || dprMax;
      rt.three.dprNow = rt.three.dprCap;
      if (rt.three.renderer) { rt.three.renderer.setPixelRatio(rt.three.dprCap); rt.onResize(); }
      if (rt.three.moon) rt.three.moon.castShadow = mode !== 'light';
      const wantFx = mode === 'light' ? 'off' : (mode === 'high' ? 'high' : 'low');
      rt.fxQ = wantFx;
      if (rt.three.bloom && rt.three.bloom.setQuality) rt.three.bloom.setQuality(wantFx);
      if (rt.three.ink && rt.three.ink.setQuality) rt.three.ink.setQuality(wantFx === 'high' ? 'high' : 'low');
      rt.wireFadeSource();
    } catch (err) {
      if (window.console && console.warn) console.warn('[심안] 그래픽 전환 중 경고:', err);
    }
  }
  if (rt.save.a11y && rt.save.a11y.gfx && rt.save.a11y.gfx !== 'normal') applyGfxPreset(rt.save.a11y.gfx);
  ['btnGfx', 'btnGfx1'].forEach(function (id) {
    const b = $(id); if (!b) return;
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      const cur = (rt.save.a11y && rt.save.a11y.gfx) || 'normal';
      const next = cur === 'normal' ? 'light' : (cur === 'light' ? 'high' : 'normal');
      applyGfxPreset(next);
      rt.toast(next === 'light' ? '그래픽: 가볍게 (최고 프레임 · 그림자/블룸 끔)' : (next === 'high' ? '그래픽: 높음 (고해상도 · 풀 이펙트)' : '그래픽: 보통 (모바일 권장 균형)'));
    });
  });
  [['btnCb', 'colorblind'], ['btnCb1', 'colorblind'], ['btnShake', 'shake'], ['btnShake1', 'shake'], ['btnFlash', 'noFlash'], ['btnFlash1', 'noFlash']].forEach(function (p) {
    const b = $(p[0]);
    if (!b) return;
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      const key = p[1];
      const next = !(key === 'colorblind' ? rt.a11yCb() : rt.a11yShake());
      rt.setA11y(key, next);
      rt.toast(key === 'colorblind' ? (next ? '색약 팔레트를 켰습니다 — 예고마다 모양 아이콘이 붙습니다' : '색약 팔레트를 껐습니다')
        : (next ? '화면 흔들림을 줄입니다' : '화면 흔들림을 되돌렸습니다'));
    });
  });
  if ($('btnSkip')) $('btnSkip').addEventListener('click', function (e) {
    e.stopPropagation();
    rt.endTutorial('skip');
    rt.toast('안내를 건너뜁니다');
  });
  if ($('btnTrainOffer')) $('btnTrainOffer').addEventListener('click', function () {
    if (rt.S) rt.save.trainOffered = (rt.S.stage ? rt.S.stage.id : 1) + ':' + (rt.S.streakAfter || 0);
    rt.persist();
    rt.setMode('train');
    rt.startRun({ stage: (rt.S && rt.S.stageNo) || 1 });
  });
  if ($('btnResultDrill')) $('btnResultDrill').addEventListener('click', function () {
    rt.openTrain();
    if (!rt.train.parryMode && $('btnTrainParry')) $('btnTrainParry').click();
    const lastG = rt.S && (rt.S.lastBossGimmick || (rt.S.boss && rt.S.boss.pat));
    if (lastG && ['donut', 'soak', 'rhythm', 'tether', 'gaze', 'pizza'].indexOf(lastG) >= 0) {
      rt.train.drill = createDrillState(lastG);
      rt.renderTrainDrills();
      const noteEl = $('trainNote');
      if (noteEl) noteEl.textContent = getDrillDef(lastG).tip;
    }
  });
  if ($('btnSaveExport')) $('btnSaveExport').addEventListener('click', function () {
    try {
      const code = encodeSaveCode(rt.save);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(function () {
          rt.toast('기록 백업 코드를 클립보드에 복사했습니다.');
        }).catch(function () {
          window.prompt('아래 백업 코드를 복사해 보관하세요:', code);
        });
      } else {
        window.prompt('아래 백업 코드를 복사해 보관하세요:', code);
      }
    } catch (e) { rt.toast('백업 코드 생성에 실패했습니다.'); }
  });
  /* v437 유파 각성/입문 배지 클릭 시 효과 상세 팝업(#schoolDetailPop) 표시 */
  function openSchoolDetail(schoolId) {
    const pop = $('schoolDetailPop');
    const titleEl = $('sdpTitle');
    const bodyEl = $('sdpBody');
    if (!pop || !bodyEl || !rt.SCHOOL_SYNERGIES) return;
    const def = rt.SCHOOL_SYNERGIES.find(function (x) { return x.id === schoolId; });
    if (!def) return;
    const _upFn = function (k) { return (rt.S && rt.S.upLv && rt.S.upLv[k]) || 0; };
    const _elFn = function (k) { return (rt.S && rt.S.elemLv && rt.S.elemLv[k]) || 0; };
    const list = rt.computeSchoolSynergies ? rt.computeSchoolSynergies(_upFn, _elFn) : [];
    const cur = list.find(function (x) { return x.id === schoolId; }) || { total: 0, distinct: 0, tier: 0 };
    const tierBadge = cur.tier >= 2 ? '각성 달성' : (cur.tier >= 1 ? '입문 달성' : '진행 중');
    pop.style.setProperty('--sdp-accent', def.accent);
    if (titleEl) titleEl.textContent = def.name + ' · ' + tierBadge + ' (' + cur.total + '중첩)';
    const ownedKeys = def.keys.map(function (k) {
      const lv = (k === 'fire' || k === 'ice' || k === 'poison') ? _elFn(k) : _upFn(k);
      const nm = (k === 'fire' || k === 'ice' || k === 'poison')
        ? (rt.elemNameOf ? rt.elemNameOf(k) : k)
        : (rt.cardNameOfKey ? rt.cardNameOfKey(k) : k);
      return '<span class="sdp-key' + (lv > 0 ? ' on' : '') + '">' + nm + (lv > 0 ? (' Lv' + lv) : '') + '</span>';
    }).join('');
    bodyEl.innerHTML =
      '<div class="sdp-tier' + (cur.tier >= 1 ? ' active' : '') + '"><b>1단계 입문 (3중첩)</b><span>' + def.t2 + '</span></div>' +
      '<div class="sdp-tier' + (cur.tier >= 2 ? ' active' : '') + '"><b>2단계 각성 (6중첩 · 2종↑)</b><span>' + def.t4 + '</span></div>' +
      '<div class="sdp-keys">' + ownedKeys + '</div>';
    pop.hidden = false;
    pop.dataset.school = schoolId;
    const bar0 = $('schoolHud');
    if (bar0) bar0.querySelectorAll('.sh-pill').forEach(function (p) { p.classList.toggle('sel', p.getAttribute('data-school') === schoolId); });
  }
  function closeSchoolDetail() {
    const pop = $('schoolDetailPop');
    if (pop) { pop.hidden = true; delete pop.dataset.school; }
    const bar1 = $('schoolHud');
    if (bar1) bar1.querySelectorAll('.sh-pill.sel').forEach(function (p) { p.classList.remove('sel'); });
  }
  const shBar = $('schoolHud');
  if (shBar) {
    ['pointerdown', 'touchstart', 'mousedown'].forEach(function (ev) {
      shBar.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
    shBar.addEventListener('click', function (e) {
      e.stopPropagation();
      const btn = e.target && e.target.closest ? e.target.closest('button[data-school]') : null;
      if (btn) openSchoolDetail(btn.getAttribute('data-school'));
    });
  }
  const sdpEl = $('schoolDetailPop');
  if (sdpEl) {
    ['pointerdown', 'touchstart', 'mousedown'].forEach(function (ev) {
      sdpEl.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
    const sdpClose = $('btnSdpClose');
    if (sdpClose) sdpClose.addEventListener('click', function (e) { e.stopPropagation(); closeSchoolDetail(); });
    document.addEventListener('pointerdown', function (e) {
      if (sdpEl.hidden) return;
      if (sdpEl.contains(e.target) || (shBar && shBar.contains(e.target))) return;
      closeSchoolDetail();
    });
  }
  const resStatsEl = $('resultStats');
  if (resStatsEl) {
    resStatsEl.addEventListener('click', function (e) {
      const chip = e.target && e.target.closest ? e.target.closest('[data-school]') : null;
      if (chip) openSchoolDetail(chip.getAttribute('data-school'));
    });
  }
  /* v433 레벨업(#ov-level: 1·2·3 선택 · R 리롤 · Enter 확정) & 제단(#ov-altar: 1·2 · Esc) 키보드 단축키 */
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const lvOv = $('ov-level');
    if (lvOv && lvOv.classList.contains('show')) {
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const orbs = lvOv.querySelectorAll('#levelChoices button');
        const idx = Number(e.key) - 1;
        if (orbs[idx]) { e.preventDefault(); orbs[idx].click(); }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const cards = Array.prototype.slice.call(lvOv.querySelectorAll('#levelChoices button'));
        if (cards.length) {
          e.preventDefault();
          let curIdx = cards.indexOf(document.activeElement);
          if (curIdx < 0) curIdx = 0;
          const dir = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
          cards[(curIdx + dir + cards.length) % cards.length].focus();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        const rb = $('btnLevelReroll');
        if (rb && !rb.disabled) { e.preventDefault(); rb.click(); }
      }
      return;
    }
    const alOv = $('ov-altar');
    if (alOv && alOv.classList.contains('show')) {
      if (e.key === '1') { const b = $('btnAltarA'); if (b) { e.preventDefault(); b.click(); } }
      else if (e.key === '2') { const b = $('btnAltarB'); if (b) { e.preventDefault(); b.click(); } }
      else if (e.key === 'Escape') { const b = $('btnAltarSkip'); if (b) { e.preventDefault(); b.click(); } }
    }
  });
  /* v432 전 로비 모달 상단 X 닫기 & 외곽 백드롭 클릭 닫기 통일 */
  document.querySelectorAll('[data-ov-close]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const targetId = btn.getAttribute('data-ov-close');
      const targetBtn = targetId ? $(targetId) : null;
      if (targetBtn) targetBtn.click();
      else if (rt.hideOvs) rt.hideOvs();
    });
  });
  [
    ['ov-stages', 'btnStagesX'], ['ov-shop', 'btnShopClose'],
    ['ov-daily', 'btnDailyClose'], ['ov-codex', 'btnCodexClose'], ['ov-train', 'btnTrainClose'],
    ['ov-loadout', '.ld-close-btn']
  ].forEach(function (pair) {
    const ovEl = $(pair[0]);
    if (!ovEl) return;
    ovEl.addEventListener('click', function (e) {
      if (e.target !== ovEl) return;
      const cb = pair[1][0] === '.' ? ovEl.querySelector(pair[1]) : $(pair[1]);
      if (cb) cb.click();
    });
  });
  if ($('btnSaveImport')) $('btnSaveImport').addEventListener('click', function () {
    const raw = window.prompt('보관해 둔 기록 백업 코드를 붙여넣으세요:');
    if (!raw || !raw.trim()) return;
    try {
      const res = decodeSaveCode(raw);
      if (!res.ok) {
        rt.toast(res.error === 'checksum' ? '손상되거나 잘린 백업 코드입니다.' : '올바르지 않은 백업 코드입니다.');
        return;
      }
      Object.assign(rt.save, res.data);
      rt.migrateMetaV4(rt.save);
      rt.persist();
      rt.refreshTitleHelp();
      try { rt.renderStageSelect(); } catch (e) { devWarn('[uiBindings] renderStageSelect', e); }
      try { rt.refreshShop(); } catch (e) { devWarn('[uiBindings] refreshShop', e); }
      try { if (rt.syncLobbyStatus) rt.syncLobbyStatus(); } catch (e) { devWarn('[uiBindings] syncLobbyStatus', e); }
      try { if (typeof window._simanSyncPreview3d === 'function') window._simanSyncPreview3d(); } catch (e) { devWarn('[uiBindings] syncLobby3dStyle', e); }
      rt.toast('기록을 복원했습니다.');
    } catch (e) { rt.toast('백업 코드를 읽을 수 없습니다.'); }
  });
function releaseStuckDrag() {
  if (rt.pointers) { rt.pointers.down = false; rt.pointers.id = null; }
  if (rt.setDrawingActive) rt.setDrawingActive(false);
  if (rt.clearInk) rt.clearInk();
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    releaseStuckDrag();
    if (rt.S && rt.S.playing && !rt.S.paused) rt.pauseRun();
    else if (rt.audio) rt.audio.stopBgm();
    if (rt.audio && rt.audio.suspend) rt.audio.suspend();
  } else if (rt.audio && rt.audio.resume && !rt.save.muted && !rt.qa.mute) {
    rt.audio.resume();
  }
});
window.addEventListener('blur', releaseStuckDrag);
window.addEventListener('pagehide', function () {
  releaseStuckDrag();
  if (rt.S && rt.S.playing && !rt.S.paused) rt.pauseRun();
  else if (rt.audio) rt.audio.stopBgm();
  if (rt.audio && rt.audio.suspend) rt.audio.suspend();
});
}

  return { bindUi, guardEvents };
}
