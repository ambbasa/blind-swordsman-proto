/* v2/js/modules/saveHud.js — 심안: 묵검 v1.26 세이브·마이그레이션·HUD·오버레이·일시정지 */
import { devWarn } from './combatJuice.js?v=v631';
import { idbWriteSave, idbReadSave, pickRecoveredSave } from './idbMirror.js?v=v631';

export function createHudDiffCache() {
  const prev = Object.create(null);
  return {
    text(key, el, val) {
      const s = String(val);
      if (!el || prev[key] === s) return false;
      prev[key] = s;
      el.textContent = s;
      return true;
    },
    width(key, el, pctStr) {
      if (!el || prev[key] === pctStr) return false;
      prev[key] = pctStr;
      el.style.width = pctStr;
      return true;
    },
    cls(key, el, name, on) {
      const b = !!on;
      if (!el || prev[key] === b) return false;
      prev[key] = b;
      el.classList.toggle(name, b);
      return true;
    },
    hidden(key, el, hide) {
      const b = !!hide;
      if (!el || prev[key] === b) return false;
      prev[key] = b;
      el.hidden = b;
      return true;
    },
    attr(key, el, name, val) {
      const s = String(val);
      if (!el || prev[key] === s) return false;
      prev[key] = s;
      el.setAttribute(name, s);
      return true;
    },
    prop(key, el, name, val) {
      const s = String(val);
      if (!el || prev[key] === s) return false;
      prev[key] = s;
      el.style.setProperty(name, s);
      return true;
    },
    reset() {
      for (const k in prev) delete prev[k];
    }
  };
}

export function createSaveHud(rt) {
  const hudDiff = createHudDiffCache();
  const $ = rt.$;
function atkBonus() { return rt.computeAtkBonus(rt.save.atkLv, rt.CFG) + (rt.equippedRelicEngraveAtkBonus ? rt.equippedRelicEngraveAtkBonus(rt.save) : 0); }
function gapBonus() { return rt.computeGapBonus(rt.save.gapLv); }
function poiseBonus() { return rt.computePoiseBonus(rt.save.poiseLv); }
function maxHp() {
  const ctHp = (rt.codexTreeBonuses && rt.save) ? (rt.codexTreeBonuses(rt.save).hpAdd || 0) : 0;
  const ssHp = (rt.samsaraSinkBonuses && rt.save) ? (rt.samsaraSinkBonuses(rt.save).hpAdd || 0) : 0;
  return rt.computeMaxHp({ hpLv: rt.save.hpLv, runHp: ((rt.S && rt.S.runHp) || 0) + ctHp + ssHp, beadsRelicOn: false, cfg: rt.CFG });
}
/* v0.70 엽전 배율 = 상점(심안) × 런 강화 × 도감 보너스 (안개 바늘은 링 안 피해 +15%로 이관) */
function coinMult() {
  /* v0.98: 상점 재물운(+8%/레벨, 전투 상한 x2.5) + v429 비전서 흑시장 안목(+5%/단) */
  const ctCoin = (rt.codexTreeBonuses && rt.save) ? (rt.codexTreeBonuses(rt.save).coinAdd || 0) : 0;
  const baseMult = Math.min(2.75, 1 + (rt.save.coinLv || 0) * 0.08 + ctCoin + (rt.S && rt.S.runCoin || 0));
  return baseMult * (1 + rt.codexBonus(rt.save));
}
/* Dash damage = (base + upgrades) x combo x meta attack x 혈월 부적 x 획고 인장 (안개 바늘은 적별 즉석 판정). */
function dashDmg() {
  return rt.computeDashDmg({
    baseDashDmg: (rt.S && rt.S.dashDmg) || rt.CFG.dashDmg,
    combo: (rt.S && rt.S.combo) || 0,
    atkLv: rt.save.atkLv,
    bloodRelicActive: !!(rt.relicOn(rt.save, 'blood') && rt.S && rt.S.hp < maxHp() * 0.5),
    needleRelicActive: false,
    monoSealStacks: (rt.S && rt.S.monoSealStacks) || 0,
    cfg: rt.CFG
  });
}
/* §3.3: 1 + 0.04c, 15에서 상한 ×1.5. */
function comboMul() {
  return rt.computeComboMul((rt.S && rt.S.combo) || 0, rt.CFG);
}
function pathR() {
  let r = (rt.S && rt.S.pathR) || rt.CFG.pathRadius;
  /* §3.3 15콤보 보상: 다음 일섬 한 번만 경로 폭 +50%. */
  if (rt.S && rt.S.pathWideN > 0) r *= (rt.CFG.comboTiers[15] || {}).wide || 1.5;
  /* v0.98 만획 인장: 서로 다른 획 3연속 성공 시 일섬 폭 +15% */
  if (rt.S && rt.relicOn(rt.save, 'multi_seal') && (rt.S.multiSealStreak || 0) >= 3) r *= 1.15;
  return r;
}

function normalizeLoadedSave() {
  if (!rt.save.stars || typeof rt.save.stars !== 'object') rt.save.stars = {};
  if (!rt.save.moments || typeof rt.save.moments !== 'object') rt.save.moments = {};
  if (!rt.save.a11y || typeof rt.save.a11y !== 'object') rt.save.a11y = { colorblind: 0, shake: 0 };
  rt.save.a11y.colorblind = rt.save.a11y.colorblind ? 1 : 0;
  rt.save.a11y.shake = rt.save.a11y.shake ? 1 : 0;
  rt.save.a11y.noFlash = rt.save.a11y.noFlash ? 1 : 0;
  if (!rt.MODES[rt.save.mode]) rt.save.mode = 'jeongseok';
  rt.save.levelMode = 'pause';
  if (rt.save.mode === 'gosu' && !rt.gosuUnlocked()) rt.save.mode = 'jeongseok';
  rt.save.tutorialDone = rt.save.tutorialDone ? 1 : 0;
  rt.save.bossTutDone = rt.save.bossTutDone ? 1 : 0;
  rt.save.stage = rt.clamp(rt.save.stage | 0 || 1, 1, rt.MAX_STAGE || 999);
  if (rt.syncEnergy) rt.syncEnergy(rt.save, Date.now(), rt.todayKey ? rt.todayKey() : '');
  if (rt.ensureDungeonState) rt.ensureDungeonState(rt.save, rt.todayKey ? rt.todayKey() : '');
  rt.save.version = rt.SAVE_VERSION;
}
function tryRecoverFromIdb(localRaw) {
  idbReadSave(rt.SAVE_KEY).then(function (idbRaw) {
    const rec = pickRecoveredSave(localRaw, idbRaw);
    if (!rec) return;
    migrateSave(rec);
    normalizeLoadedSave();
    const restoredJson = JSON.stringify(rt.save);
    try { localStorage.setItem(rt.SAVE_KEY, restoredJson); } catch (e) { devWarn('[saveHud] idb restore write', e); }
    rt.telemetry.event('save_restore', { from: 'indexeddb' });
    if (rt.syncLobbyStatus) rt.syncLobbyStatus();
    if (rt.refreshTitleHelp) rt.refreshTitleHelp();
    renderHud();
    if ($('toast')) toast('백업 저장소에서 진행 데이터를 복구했습니다');
  }).catch(function (e) { devWarn('[saveHud] idb recover', e); });
}
function loadSave() {
  const BAK = rt.SAVE_KEY + '.bak';
  let raw = null, broken = false, needsIdbRecover = false;
  try { raw = localStorage.getItem(rt.SAVE_KEY); } catch (e) { tryRecoverFromIdb(null); return; }
  if (raw) {
    let o = null, restored = false;
    try { o = JSON.parse(raw); } catch (e) { broken = true; }
    if (!o || typeof o !== 'object') broken = true;
    if (broken) {
      /* §14 저장: 손상된 세이브는 백업에서 되살린다(백업은 지우지 않는다). */
      try {
        const bak = localStorage.getItem(BAK);
        if (bak) { o = JSON.parse(bak); restored = !!(o && typeof o === 'object'); }
      } catch (e) { o = null; }
    }
    if (o && typeof o === 'object') {
      migrateSave(o);
      if (restored) {
        rt.telemetry.event('save_restore', { from: 'backup' });
        const restoredJson = JSON.stringify(rt.save);
        try { localStorage.setItem(rt.SAVE_KEY, restoredJson); } catch (e) { devWarn('[saveHud] restore write', e); }
        idbWriteSave(rt.SAVE_KEY, restoredJson);
      } else {
        /* 정상 세이브는 localStorage .bak + IndexedDB 이중 백업 */
        try { localStorage.setItem(BAK, raw); } catch (e) { devWarn('[saveHud] backup write', e); }
        idbWriteSave(rt.SAVE_KEY, raw);
      }
    } else {
      rt.telemetry.event('save_reset', { reason: 'corrupt-no-backup' });
      needsIdbRecover = true;
    }
  } else {
    needsIdbRecover = true;
  }
  normalizeLoadedSave();
  if (needsIdbRecover) tryRecoverFromIdb(raw);
}
/* v2 → v3 이전: 예전 세이브에 메타 칸이 없으면 기본값으로 메우고, 도감 구조도 맞춘다. */
function migrateSave(o) {
  const META_KEYS = ['coins', 'ink', 'atkLv', 'hpLv', 'gapLv', 'poiseLv', 'coinLv', 'lastSeen', 'runs', 'stage', 'stars', 'bestScore', 'totemTip', 'muted',
    'mode', 'tutorialDone', 'bossTutDone', 'moments', 'a11y', 'streak', 'trainOffered', 'levelMode', 'codex',
    'version', 'swords', 'relics', 'cloaks', 'trails', 'starChests', 'codexClaimed', 'codexTree', 'bossSeals', 'bossRanks', 'titles', 'equippedTitle', 'samsaraRewards', 'samsaraSink', 'samsaraSmeltDaily', 'inkShopDaily', 'jadeInk', 'seasonPass', 'runBlessing', 'storyBlessing', 'daily', 'attend', 'energy', 'steel', 'jade', 'dailyDungeon', 'codexEssence', 'dungeonLoadouts', 'dungeonSelectedTier', 'train', 'records', 'challenge'];
  const from = o.version | 0;
  Object.keys(o).forEach(function (k) { if (o[k] != null) rt.save[k] = o[k]; });
  if (from < rt.SAVE_VERSION) {
    const base = rt.newSaveMeta();
    /* v0.70: 무구·유물·도포·검기는 보유분만 보존하며 보충 (구 skins/brush는 migrateMetaV4에서 환불 후 정리) */
    ['swords', 'relics', 'cloaks', 'trails'].forEach(function (k) {
      if (!base[k]) return;
      if (!rt.save[k] || typeof rt.save[k] !== 'object') rt.save[k] = base[k];
      rt.save[k].owned = Object.assign({}, base[k].owned, rt.save[k].owned || {});
      if (typeof rt.save[k].equipped !== 'object' && rt.save[k].equipped == null) rt.save[k].equipped = base[k].equipped;
      if (Array.isArray(base[k].equipped) && !Array.isArray(rt.save[k].equipped)) rt.save[k].equipped = base[k].equipped;
    });
    if (!rt.save.codex || typeof rt.save.codex !== 'object') rt.save.codex = base.codex;
    ['mon', 'boss', 'evo', 'pat'].forEach(function (k) { if (!rt.save.codex[k] || typeof rt.save.codex[k] !== 'object') rt.save.codex[k] = {}; });
    rt.save.train = Object.assign({ stats: {}, seen: 0 }, rt.save.train || {});
    if (!rt.save.train.stats) rt.save.train.stats = {};
    rt.save.records = Object.assign({ endless: 0, bossrush: 0, trials: 0 }, rt.save.records || {});
    rt.save.challenge = Object.assign({ endless: 0, bossrush: 0, trial: 0 }, rt.save.challenge || {});
    rt.telemetry.event('save_migrate', { from: from, to: rt.SAVE_VERSION, coins: rt.save.coins | 0, stage: rt.save.stage | 0 });
  }
  META_KEYS.forEach(function (k) { if (rt.save[k] == null && o[k] != null) rt.save[k] = o[k]; });
  if (!rt.save.codex.boss) rt.save.codex.boss = {};
  if (!rt.save.codex.pat) rt.save.codex.pat = {};
  const v4Refund = rt.migrateMetaV4(rt.save);
  if (v4Refund > 0) {
    rt.save._pendingRefundToast = v4Refund;
    rt.telemetry.event('save_v4_refund', { refund: v4Refund });
  }
}
let _persistTimer = null;
function flushPersist() {
  if (_persistTimer) { clearTimeout(_persistTimer); _persistTimer = null; }
  let payload = '';
  try {
    payload = JSON.stringify(rt.save);
    localStorage.setItem(rt.SAVE_KEY, payload);
  } catch (e) { devWarn('[saveHud] persist write', e); }
  if (payload) idbWriteSave(rt.SAVE_KEY, payload);
}
if (typeof window !== 'undefined' && !window.__simanSaveFlushBound) {
  window.__simanSaveFlushBound = true;
  const flushAll = function () {
    flushPersist();
    try { if (rt.telemetry && rt.telemetry.save) rt.telemetry.save(); } catch (e) { devWarn('[saveHud] telemetry flush', e); }
  };
  window.addEventListener('pagehide', flushAll, { passive: true });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushAll();
    });
  }
}
function persist(touch) {
  if (touch !== false) rt.save.lastSeen = Date.now();
  /* v608: 전투 중 동기 JSON.stringify/localStorage/IDB 히치 제거 (12초 디바운스 + 유휴 프레임 지연, 일시정지·종료·이탈 시 즉시 저장) */
  if (rt.S && rt.S.playing && !rt.S.paused) {
    if (!_persistTimer) {
      _persistTimer = setTimeout(function () {
        _persistTimer = null;
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(flushPersist, { timeout: 2000 });
        } else {
          flushPersist();
        }
      }, 12000);
    }
    return;
  }
  flushPersist();
}

function syncAppShellDock(id) {
  const dock = $('appShellDock');
  if (!dock) return;
  const showDock = id === 'ov-title' || id === 'ov-shop' || id === 'ov-daily' || id === 'ov-cosmetic' || id === 'ov-codex';
  dock.hidden = !showDock;
  dock.classList.toggle('show', showDock);
  if (!showDock) return;
  const activeId = id === 'ov-title' ? 'btnDockHome'
    : (id === 'ov-shop' ? (rt.shopTab === 'codex' ? 'btnDockCodexTree' : 'btnShop')
      : (id === 'ov-daily' ? 'btnDaily'
        : (id === 'ov-cosmetic' ? 'btnCosmetic' : '')));
  ['btnDockHome', 'btnShop', 'btnDockCodexTree', 'btnDaily', 'btnCosmetic'].forEach(function (bid) {
    const b = $(bid);
    if (b) b.classList.toggle('active', bid === activeId);
  });
}

function showOv(id) {
  if (id && rt.cancelActiveStroke) rt.cancelActiveStroke();
  for (const key of ['battleQuote', 'bossCard', 'toast']) {
    const transient = $(key);
    if (transient) { transient.hidden = true; transient.classList.remove('show'); }
  }
  if ($('titleA11y')) $('titleA11y').hidden = true;
  if (id !== 'ov-cosmetic' && typeof window !== 'undefined') window._simanCosPreview = null;
  ['ov-title', 'ov-stages', 'ov-shop', 'ov-cosmetic', 'ov-daily', 'ov-loadout', 'ov-result', 'ov-altar', 'ov-level', 'ov-stage', 'ov-pause', 'ov-codex', 'ov-train'].forEach(function (k) {
    const el = $(k); if (el) el.classList.toggle('show', k === id);
  });
  syncAppShellDock(id);
  if (id === 'ov-title') {
    rt.hudCtrl.clearOnTitleReturn();
    rt.hudCtrl.syncActTheme(rt.actOf(rt.save.stage || 1));
    rt.refreshTitleHelp();
    rt.ensureLobbyHero3D();
    rt.updateRetentionBadge();
    rt.syncLobbyStatus();
    if (rt.audio && rt.audio.setLobbyMode) { rt.audio.setLobbyMode(true); rt.audio.startBgm(); }
    if (rt.save._pendingRefundToast > 0) {
      const rf = rt.save._pendingRefundToast;
      rt.save._pendingRefundToast = 0;
      toast('성장 개편: 기존 외형·유물 ' + rf + '엽전 전액 환불!');
    }
  } else {
    rt.hudCtrl.syncOverlayVisibility(!!id);
  }
}
function hideOvs() {
  if ($('titleA11y')) $('titleA11y').hidden = true;
  try { rt.stopCodex3d(); } catch (e) { devWarn('[saveHud] stopCodex3d', e); }
  ['ov-title', 'ov-stages', 'ov-shop', 'ov-cosmetic', 'ov-daily', 'ov-loadout', 'ov-result', 'ov-level', 'ov-stage', 'ov-pause', 'ov-codex', 'ov-train'].forEach(function (k) { if ($(k)) $(k).classList.remove('show'); });
  syncAppShellDock(null);
  rt.hudCtrl.syncOverlayVisibility(false);
}
function toast(msg) {
  const el = $('toast');
  el.hidden = false; el.textContent = msg;
  rt.toastT = rt.now() + 1600;
}
/* 판 안내 문구(첫 진입·참 준비·기물 학습). 조작을 막지 않는 한 줄 칩. */
function showGuide(html, sec) {
  const el = $('guide');
  if (!el) return;
  el.innerHTML = html;
  el.hidden = false;
  el.classList.add('show');
  /* 만료는 게임 시간 기준 — 느린 기기·로딩 중에 안내가 먼저 사라지지 않는다. */
  rt.guideUntil = (rt.S ? (rt.S.elapsed || 0) + (sec || 4.5) : 0);
}
function hideGuide() {
  const el = $('guide');
  if (!el) return;
  el.classList.remove('show');
  rt.guideUntil = 0;
  el.hidden = true;
}
let shownMaxHp, shownHp, shownWardHp;
let shownVulnText = '';
function renderVulnBadge() {
  const vb = $('vulnBadge');
  if (!vb) return;
  const st = (rt.S && rt.S.playing && (rt.S.vulnStacks || 0) > 0 && (rt.S.vulnT || 0) > 0) ? ('취약 ×' + rt.S.vulnStacks + ' · ' + Math.ceil(rt.S.vulnT) + 's') : '';
  if (st === shownVulnText) return;
  shownVulnText = st;
  if (st) { vb.hidden = false; vb.textContent = st; }
  else { vb.hidden = true; vb.textContent = ''; }
}
function fillHp() {
  renderVulnBadge();
  const n = maxHp(), cur = rt.S ? rt.S.hp : n, wHp = (rt.S && rt.S.wardHp) ? Math.round(rt.S.wardHp) : 0;
  if (n === shownMaxHp && cur === shownHp && wHp === shownWardHp) return;
  const _healed = shownHp >= 0 && cur > shownHp;
  shownMaxHp = n; shownHp = cur; shownWardHp = wHp;
  const _hpW = $('hpWrap');
  if (_hpW) _hpW.classList.toggle('low-hp', !!(rt.S && rt.S.playing && cur > 0 && (cur / Math.max(1, n)) <= 0.30));
  /* v2.30 상단/하단 HUD HP 바: #hpPips i 구형 피프 규칙과 충돌 방지를 위해 <span> 사용 + 지연 잔상 + 호신 결계 보호막 */
  const more = $('hpMore');
  if (n > 10) {
    const pct = Math.max(0, Math.min(100, (cur / Math.max(1, n)) * 100)).toFixed(1);
    const shPct = Math.max(0, Math.min(100, (wHp / Math.max(1, n)) * 100)).toFixed(1);
    let fill = $('hpPips').querySelector('.hp-bar-fill');
    let trail = $('hpPips').querySelector('.hp-bar-trail');
    let shield = $('hpPips').querySelector('.hp-bar-shield');
    if (!fill || !trail || !shield) {
      $('hpPips').innerHTML = '<span class="hp-bar-wrap"><span class="hp-bar-trail" style="width:' + pct + '%"></span><span class="hp-bar-fill" style="width:' + pct + '%"></span><span class="hp-bar-shield" style="width:' + shPct + '%"></span></span>';
    } else {
      fill.style.width = pct + '%';
      trail.style.width = pct + '%';
      shield.style.width = shPct + '%';
    }
    if (_healed) {
      const wrap = $('hpPips').querySelector('.hp-bar-wrap');
      if (wrap) { wrap.classList.remove('hp-heal-flash'); void wrap.offsetWidth; wrap.classList.add('hp-heal-flash'); }
    }
    if (more) more.textContent = Math.max(0, Math.ceil(cur)) + '/' + n + (wHp > 0 ? (' +' + wHp) : '');
  } else {
    let h = '', i;
    for (i = 0; i < n; i++) h += '<i' + (i < cur ? '' : ' class="off"') + '></i>';
    $('hpPips').innerHTML = h;
    if (more) more.textContent = '';
  }
}
/* v0.31 §5.5 판 안 경험치 곡선: 7 + 4(lv-1) + 0.6(lv-1)^2 — 첫 3레벨은 빠르고 8레벨 이후는 느리다. */
function xpNeed(lv) {
  const n = Math.max(1, lv | 0) - 1;
  return Math.round(6 + 6.5 * n + 1.35 * n * n);
}
function setHudText(el, value) {
  if (!el) return;
  const text = String(value);
  if (el.textContent !== text) el.textContent = text;
}
function renderDashPips(count) {
  const el = $('dashPips');
  if (!el) return;
  const n = Math.max(1, Math.min(5, count | 0));
  if (el._n === n) return;
  el._n = n;
  let html = '';
  for (let i = 0; i < n; i++) html += '<i class="v3-ilseom-pip" aria-hidden="true"></i>';
  el.innerHTML = html;
}
function renderBossBar() {
  const bar = $('bossBar');
  if (!bar) return;
  const boss = rt.S && rt.S.playing && rt.S.boss && rt.S.boss.alive ? rt.S.boss : null;
  if (!boss) {
    hudDiff.hidden('bossBarHidden', bar, true);
    return;
  }
  hudDiff.hidden('bossBarHidden', bar, false);
  const bName = (rt.S.stage && rt.S.stage.bossName) || '귀물 우두머리';
  const phase = boss.phase || 1;
  const roman = phase >= 3 ? 'III 국면' : (phase === 2 ? 'II 국면' : 'I 국면');
  hudDiff.text('bossName', $('bossBarName'), bName);
  hudDiff.text('bossPhase', $('bossBarPhase'), roman);
  hudDiff.attr('bossPhaseAttr', bar, 'data-phase', phase);
  const mHp = Math.max(1, boss.maxHp || 1);
  const hpPct = Math.max(0, Math.min(100, (Math.max(0, boss.hp || 0) / mHp) * 100)).toFixed(1) + '%';
  const trailPct = Math.max(0, Math.min(100, (Math.max(0, boss.hpTrail || boss.hp || 0) / mHp) * 100)).toFixed(1) + '%';
  hudDiff.width('bossHpFill', $('bossBarHpFill'), hpPct);
  hudDiff.width('bossHpTrail', $('bossBarHpTrail'), trailPct);
  const mPoise = Math.max(1, boss.poiseMax || boss.maxPoise || 100);
  const poiseCur = boss.poise != null ? boss.poise : (boss.posture != null ? boss.posture : mPoise);
  /* v631 B7: 세키로식 체간 — 남은 강인도가 아니라 누적 체간(0% → 100%)으로 차오른다 */
  const broken = boss.state === 'groggy';
  const postureFill = broken ? 1 : 1 - Math.max(0, Math.min(1, Math.max(0, poiseCur) / mPoise));
  const poisePct = (postureFill * 100).toFixed(1) + '%';
  hudDiff.width('bossPostureFill', $('bossBarPostureFill'), poisePct);
  const tier = broken || postureFill >= 0.9 ? 'critical' : (postureFill >= 0.7 ? 'warn' : 'calm');
  hudDiff.attr('bossPostureTier', $('bossBarPostureFill'), 'data-tier', tier);
  const isOpen = (boss.openT || 0) > 0;
  hudDiff.cls('bossOpen', bar, 'is-open', isOpen);
  const warnEl = $('bossBarWarn');
  if (warnEl) {
    const warnTxt = isOpen
      ? '빈틈 노출 — 일섬으로 강타'
      : ((boss.telegraphT || 0) > 0 ? '적의 강격 — 화면 탭으로 패링' : '');
    hudDiff.hidden('bossWarnHidden', warnEl, !warnTxt);
    if (warnTxt) hudDiff.text('bossWarnTxt', warnEl, warnTxt);
  }
}
function renderHud() {
  const appEl = $('app');
  if (appEl) {
    hudDiff.cls('bossActive', appEl, 'boss-active', !!(rt.S && rt.S.playing && rt.S.boss && rt.S.boss.alive));
    hudDiff.cls('rushActive', appEl, 'rush-active', !!(rt.S && rt.S.playing && (rt.S.rushT || 0) > 0));
  }
  const bdb = $('bossDevBar');
  if (bdb) hudDiff.hidden('bdbHidden', bdb, !(rt.developerMode && rt.S && rt.S.playing && rt.S.bossOnly && rt.S.boss && rt.S.boss.alive));
  if (!rt.S) {
    setHudText($('stageLabel'), '심안');
    $('judgeFlash').hidden = true;
    $('goalLabel').hidden = true;
    if ($('missionHud')) $('missionHud').hidden = true;
    if ($('styleHud')) $('styleHud').hidden = true;
    setHudText($('timer'), '—');
    setHudText($('dashLabel'), '일섬 1');
    setHudText($('coinLabel'), '엽전 ' + rt.save.coins);
    setHudText($('lvlLabel'), 'Lv —');
    if ($('comboLabel')) { setHudText($('comboLabel'), '콤보 0'); $('comboLabel').classList.remove('hot'); }
    $('xpFill').style.width = '0%';
    renderDashPips(1);
    renderBossBar();
    renderCharge();
    fillHp();
    return;
  }
  const bossFreeze = !!(rt.S.boss && rt.S.boss.alive && rt.S.stage && rt.S.stage.bossFreezeTimer !== false);
  if (bossFreeze) {
    setHudText($('timer'), '결전');
  } else {
    const survival = rt.S.challenge === 'endless';
    const tSec = survival ? Math.floor(rt.S.elapsed) : Math.max(0, Math.ceil(rt.S.timeLeft));
    setHudText($('timer'), (survival ? '생존 ' : '') + Math.floor(tSec / 60) + ':' + String(tSec % 60).padStart(2, '0'));
  }
  const permElem = rt.S.dashElem;
  const temp = (rt.S.tempElem && rt.S.tempElem.t > 0) ? rt.S.tempElem : null;
  const elemLvBit = (permElem && rt.elemLv(permElem) > 1) ? ('Lv' + rt.elemLv(permElem)) : '';
  const permBit = permElem ? ('·' + rt.elemNameOf(permElem) + elemLvBit) : '';
  const tempBit = temp ? ((permElem ? ' +' : '·') + rt.elemNameOf(temp.el) + Math.ceil(temp.t) + 's') : '';
  const bellBit = rt.S.bellT > 0 ? (' 종' + (rt.SHAPE_MARK[rt.S.bellShape] || '') + Math.ceil(rt.S.bellT) + 's') : '';
  let sealBit = '';
  if (rt.relicOn && rt.relicOn(rt.save, 'mono_seal') && (rt.S.monoSealStacks || 0) > 0) {
    sealBit = ' ·획고' + rt.S.monoSealStacks + '/3';
  } else if (rt.relicOn && rt.relicOn(rt.save, 'multi_seal') && (rt.S.multiSealStreak || 0) > 0) {
    sealBit = ' ·만획' + rt.S.multiSealStreak + '/3';
  }
  setHudText($('dashLabel'), '일섬 ' + rt.S.dashCount + permBit + tempBit + bellBit + sealBit);
  renderDashPips(rt.S.dashCount || 1);
  setHudText($('coinLabel'), '엽전 ' + rt.save.coins);
  setHudText($('lvlLabel'), 'Lv ' + rt.S.level);
  const _bossHudActive = !!(rt.S.boss && rt.S.boss.alive);
  if ($('comboLabel')) {
    const cNum = rt.S.combo || 0;
    $('comboLabel').hidden = _bossHudActive;
    setHudText($('comboLabel'), (!_bossHudActive && cNum > 0) ? (cNum + ' COMBO') : '');
    hudDiff.cls('comboHot', $('comboLabel'), 'hot', !_bossHudActive && cNum >= 4);
  }
  let stageText = rt.S.sandbox ? '연습' : (rt.S.stage ? (rt.S.stageNo + '장 ' + rt.S.stage.name) : '심안');
  if (rt.S.challenge) {
    const c = rt.challengeOf(rt.S.challenge);
    stageText = c ? c.name : '도전';
    if (rt.S.challenge === 'bossrush') stageText = '보스 러시 ' + (rt.S.bossIdx || 0) + '/' + rt.STAGES.length;
    else if (rt.S.challenge === 'endless') stageText = '무한 심연 ' + (rt.S.endlessBossN || 0) + '귀물';
  }
  if (rt.S.boss && rt.S.boss.alive) stageText = (rt.S.stage && rt.S.stage.bossName) || '결전';
  setHudText($('stageLabel'), stageText);
  const xpW = Math.min(100, (rt.S.xp / xpNeed(rt.S.level)) * 100).toFixed(1) + '%';
  const xpEl = $('xpFill');
  if (xpEl && xpEl._w !== xpW) { xpEl._w = xpW; xpEl.style.width = xpW; }
  /* v1.32 판별 3종 임무 진행도 & 실시간 기예 등급 HUD */
  const _shEl = $('schoolHud');
  if (_shEl && rt.S && rt.computeSchoolSynergies) {
    const _upFn = function (k) { return (rt.S.upLv && rt.S.upLv[k]) || 0; };
    const _elFn = function (k) { return (rt.S.elemLv && rt.S.elemLv[k]) || 0; };
    const _activeS = (rt.S.playing && !rt.S.paused)
      ? rt.computeSchoolSynergies(_upFn, _elFn).filter(function (s) { return s.tier >= 1; })
      : [];
    if (_activeS.length) {
      const _shKey = _activeS.map(function (s) { return s.id + ':' + s.total + ':' + s.tier; }).join('|');
      if (_shEl.hidden) _shEl.hidden = false;
      if (_shEl._lastKey !== _shKey) {
        _shEl._lastKey = _shKey;
        const _shIcons = {
          flash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2L5 13.5h6l-1.5 8.5L19 10.5h-6L13.5 2z" fill="currentColor"/></svg>',
          flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 2.5C15.8 6 18 9.2 18 13a6 6 0 1 1-12 0c0-2.6 1.5-5 3.3-6.6-.2 2 .8 3.2 1.9 3.6-.5-2.3.3-5.2 1.3-7.5z" fill="currentColor"/></svg>',
          frost: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 5.2L12 7.5l2.5-2.3M9.5 18.8L12 16.5l2.5 2.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
          shadow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.8A7.8 7.8 0 0 1 9.2 4.5a7.8 7.8 0 1 0 10.3 10.3z" fill="currentColor"/></svg>'
        };
        _shEl.innerHTML = _activeS.map(function (s) {
          const shortN = s.name.replace(' 유파', '');
          const lbl = shortN + (s.tier >= 2 ? ' 각성' : ' 입문');
          const ico = _shIcons[s.id] || shortN.slice(0, 1);
          return '<button type="button" class="sh-pill' + (s.tier >= 2 ? ' max' : '') + '" data-school="' + s.id + '" aria-label="' + lbl + '" title="' + lbl + '" style="border-color:' + s.accent + ';color:' + s.accent + '">' + ico + '</button>';
        }).join('');
      }
    } else if (!_shEl.hidden) {
      _shEl.hidden = true;
      _shEl._lastKey = '';
    }
  }
  const mh = $('missionHud');
  if (mh) {
    if (!rt.S.tutorial?.on && !(rt.S.boss && rt.S.boss.alive) && rt.S.missions && rt.S.missions.length === 3 && rt.evalRunMissions) {
      const mev = rt.evalRunMissions(rt.S.missions, rt.S, maxHp());
      const isMaintain = function (x) { return x && (x.id === 'maxHits' || x.id === 'minHpPct'); };
      const doneMap = rt.S._missionDoneToast || (rt.S._missionDoneToast = {});
      for (let mi = 0; mi < mev.items.length; mi++) {
        const mit = mev.items[mi];
        if (mit && mit.done && !isMaintain(mit) && !doneMap[mit.id]) {
          doneMap[mit.id] = 1;
          rt.S.styleScore = (rt.S.styleScore || 0) + 600;
          if (rt.toast) rt.toast('임무 달성 · ' + mit.label + ' (기예 +600)');
          if (rt.audio && rt.audio.comboChime) rt.audio.comboChime();
        }
      }
      const nextTodo = mev.items.find(function (x) { return !x.done && !isMaintain(x); }) || mev.items.find(function (x) { return !x.done; });
      const todoTag = nextTodo ? (nextTodo.label + (isMaintain(nextTodo) ? ' (유지 실패)' : (' ' + nextTodo.prog))) : '';
      const mTxt = mev.doneCount >= 3 ? '임무 3/3 완료' : ('임무 ' + mev.doneCount + '/3 · ' + todoTag);
      const _bossActive = !!(rt.S.boss && rt.S.boss.alive);
      mh.hidden = _bossActive;
      mh.classList.toggle('done', mev.doneCount >= 3);
      if (!_bossActive) setHudText(mh, mTxt);
    } else {
      mh.hidden = true;
    }
  }
  const sh = $('styleHud');
  if (sh) {
    const sc = rt.S.styleScore || 0;
    const _rankActive = (rt.S.styleLive || 0) >= 1;
    if (!_bossHudActive && sc > 0 && !_rankActive) {
      sh.hidden = false;
      setHudText(sh, '점수 ' + sc.toLocaleString());
    } else {
      sh.hidden = true;
    }
  }
  const fb = $('btnBossFlask'), fc = $('bossFlaskCount');
  if (fb) {
    const showFlask = !!(rt.S.playing && _bossHudActive);
    hudDiff.hidden('bossFlaskHidden', fb, !showFlask);
    if (showFlask) {
      const fRem = rt.S.bossFlasks == null ? 2 : rt.S.bossFlasks;
      if (fc) setHudText(fc, fRem);
      hudDiff.cls('bossFlaskEmpty', fb, 'empty', fRem <= 0);
      hudDiff.cls('bossFlaskDrink', fb, 'drinking', (rt.S.flaskDrinkT || 0) > 0);
    }
  }
  const stBar = $('staminaBar'), stFill = $('staminaFill');
  if (stBar && stFill) {
    const stMax = rt.S.staminaMax || 100;
    const stCur = rt.S.stamina == null ? stMax : rt.S.stamina;
    const stPct = Math.max(0, Math.min(100, (stCur / stMax) * 100)).toFixed(1) + '%';
    hudDiff.width('staminaFill', stFill, stPct);
    hudDiff.cls('staminaLow', stBar, 'low', stCur < 24 || (rt.S.staminaExhaustFlash || 0) > 0);
  }
  renderBossBar();
  renderCharge();
  fillHp();
}
/* v0.27: 판 중 소리 토글·일시정지·나가기 */
function setMuted(m) {
  rt.save.muted = !!m;
  rt.qa.mute = !!m;
  persist();
  if (rt.audio) rt.audio.setQuiet(!!m, rt.qa.noDelay);
  const b = $('btnMute'), b2 = $('btnMute2');
  if (b) {
    if (!b.querySelector('svg')) b.textContent = m ? '무음' : '소리';
    b.classList.toggle('off', !!m);
    b.setAttribute('aria-label', m ? '소리 켜기' : '소리 끄기');
  }
  if (b2) b2.textContent = m ? '소리 켜기' : '소리 끄기';
  rt.hudCtrl.syncMuteUi(!!m);
  return rt.save.muted;
}
function renderPauseBuild() {
  const el = $('pauseBuild');
  if (!el || !rt.S) return;
  const parts = [];
  /* v430 빌드 시너지 인스펙터: 4대 유파 진행 바 + 진화 비기 + 무구·비전서·보스인장 합산 스탯 */
  if (rt.computeSchoolSynergies) {
    const _upFn = function (k) { return (rt.S.upLv && rt.S.upLv[k]) || 0; };
    const _elFn = function (k) { return (rt.S.elemLv && rt.S.elemLv[k]) || 0; };
    const syn = rt.computeSchoolSynergies(_upFn, _elFn).filter(function (s) { return s.total > 0; });
    if (syn.length) {
      const sRows = syn.map(function (s) {
        const pct = Math.min(100, Math.round((s.total / 6) * 100));
        const stTxt = s.tier >= 2 ? '각성' : (s.tier >= 1 ? '입문' : (s.total + '/6'));
        return '<div class="pb-syn-row" style="--pb-acc:' + s.accent + '"><span>' + s.name + '</span><div class="pb-syn-bar"><i style="width:' + pct + '%"></i></div><b>' + stTxt + '</b></div>';
      }).join('');
      parts.push('<div class="pb-sec"><div class="pb-title">유파 시너지</div>' + sRows + '</div>');
    }
  }
  if (rt.S.evolved && rt.S.evolved.length) {
    const eChips = rt.S.evolved.map(function (nm) { return '<span class="pb-chip evo">✦ ' + nm + '</span>'; }).join('');
    parts.push('<div class="pb-sec"><div class="pb-title">진화 비기 (' + rt.S.evolved.length + ')</div><div class="pb-chips">' + eChips + '</div></div>');
  }
  if (rt.swordOf && rt.save) {
    const sw = rt.swordOf(rt.save);
    const flv = rt.swordForgeLv ? rt.swordForgeLv(rt.save, sw.id) : 0;
    const ct = rt.codexTreeBonuses ? rt.codexTreeBonuses(rt.save) : { dmgMul: 1, critAdd: 0, poiseAdd: 0, chargeAdd: 0 };
    const bs = rt.bossSealBonuses ? rt.bossSealBonuses(rt.save) : { dmgMul: 1, critAdd: 0, poiseAdd: 0, chargeAdd: 0, unlockedCount: 0 };
    const totDmg = Math.round(((ct.dmgMul || 1) * (bs.dmgMul || 1) - 1) * 100);
    const totCrit = Math.round(((ct.critAdd || 0) + (bs.critAdd || 0)) * 100);
    const totPoise = Math.round(((ct.poiseAdd || 0) + (bs.poiseAdd || 0)) * 100);
    const swTag = sw.name + (flv >= 6 ? (' 초월+' + flv) : (flv > 0 ? (' +' + flv) : ''));
    parts.push('<div class="pb-sec"><div class="pb-title">영구 시너지 · ' + swTag + '</div>' +
      '<div class="pb-meta-line">피해 +' + totDmg + '% · 치명 +' + totCrit + '% · 자세 +' + totPoise + '% · 보스인장 ' + (bs.unlockedCount || 0) + '/4</div></div>');
  }
  if (rt.S.missions && rt.S.missions.length && rt.evalRunMissions) {
    const mev = rt.evalRunMissions(rt.S.missions, rt.S, maxHp());
    const mRows = mev.items.map(function (it) {
      return '<div class="pb-mrow' + (it.done ? ' done' : '') + '"><span>' + (it.done ? '✓ ' : '· ') + it.label + '</span><b>' + it.prog + '</b></div>';
    }).join('');
    parts.push('<div class="pb-sec"><div class="pb-title">진행 임무 (' + mev.doneCount + '/' + mev.total + ')</div>' + mRows + '</div>');
  }
  const ups = [];
  if (rt.S.upLv) {
    for (const k in rt.S.upLv) {
      if ((rt.S.upLv[k] || 0) > 0) {
        const nm = (rt.cardNameOfKey ? rt.cardNameOfKey(k) : k);
        ups.push('<span class="pb-chip">' + nm + ' Lv' + rt.S.upLv[k] + '</span>');
      }
    }
  }
  if (rt.S.elemLv) {
    for (const ek in rt.S.elemLv) {
      if ((rt.S.elemLv[ek] || 0) > 0) {
        const enm = (rt.elemNameOf ? rt.elemNameOf(ek) : ek);
        ups.push('<span class="pb-chip elem">' + enm + ' Lv' + rt.S.elemLv[ek] + '</span>');
      }
    }
  }
  if (ups.length) {
    parts.push('<div class="pb-sec"><div class="pb-title">보유 각인 (' + ups.length + ')</div><div class="pb-chips">' + ups.join('') + '</div></div>');
  }
  if (parts.length) { el.innerHTML = parts.join(''); el.hidden = false; }
  else { el.innerHTML = ''; el.hidden = true; }
}
function pauseRun() {
  if (!rt.S || !rt.S.playing || rt.S.paused) return false;
  rt.S.paused = 'manual';
  rt.setDrawingActive(false);
  if (rt.S.quick) { const q = rt.recommendedPick(); if (q) rt.pickQuick(q, true); else rt.closeQuickCards(); }
  hideGuide();
  renderPauseBuild();
  showOv('ov-pause');
  if (rt.audio) rt.audio.stopBgm();
  return true;
}
function resumeRun() {
  if (!rt.S || rt.S.paused !== 'manual') return false;
  rt.S.paused = null;
  hideOvs();
  if (rt.audio) { rt.audio.setQuiet(!!rt.save.muted, rt.qa.noDelay); rt.audio.startBgm(); }
  return true;
}
/* 판을 접고 타이틀로 — 결과 카드를 띄우지 않는다. */
function quitRun() {
  const had = !!rt.S;
  $('toast').hidden = true;
  rt.toastT = 0;
  if (rt.S) rt.resetRunStateOnQuit(rt.S);
  rt.hudCtrl.clearOnTitleReturn();
  rt.closeQuickCards();
  const sk = $('btnSkip');
  if (sk) sk.hidden = true;
  hideGuide();
  hideOvs();
  if (rt.three && rt.three.river) { try { rt.three.river.dispose(); } catch (e) { devWarn('[saveHud] river dispose', e); } rt.three.river = null; }
  if (rt.three && rt.three.terrain3d) { try { rt.three.terrain3d.dispose(); } catch (e) { devWarn('[saveHud] terrain3d dispose', e); } rt.three.terrain3d = null; }
   rt.clearEntities();
  rt.closeArena(true);
  rt.S = null;
  if (rt.audio) { if (rt.audio.setBossMode) rt.audio.setBossMode(false); rt.audio.stopBgm(); }
  if (rt.three) {
    rt.three.camera.position.set(rt.CFG.camOff.x, rt.CFG.camOff.y, rt.CFG.camOff.z);
    rt.three.camera.lookAt(0, rt.CFG.camLookY, 0);
  }
  rt.applyCameraLens();
  renderHud();
  showOv('ov-title');
  return had;
}
function renderCharge() {
  const w = $('chargeWrap'), t = $('chargeText'), btn = $('btnCleave');
  if (!w && !btn) return;
  const max = rt.CFG.cleaveCharge || 100;
  const c = (rt.S && rt.S.charge) || 0;
  const pct = Math.max(0, Math.min(100, (c / max) * 100));
  const full = c >= max;
  const pctInt = Math.round(pct);
  const cState = full ? 'ready' : (pctInt > 0 ? 'charging' : 'unavailable');
  if (w) hudDiff.cls('chargeFullW', w, 'full', full);
  if (btn) {
    hudDiff.cls('chargeFullB', btn, 'full', full);
    hudDiff.attr('chargeState', btn, 'data-state', cState);
    hudDiff.prop('chargePct', btn, '--charge-pct', pctInt + '%');
  }
  if (t) setHudText(t, full ? '묵검·참' : ('참 ' + pctInt + '%'));
  /* v596: '참 준비' 텍스트 가이드는 세이브당 최초 1회만 표시하고, 이후에는 우측 하단 불꽃 버튼 펄스+징 소리로 전달 */
  if (full && rt.S && rt.S.playing && !rt.S.chargeReadyHint) {
    rt.S.chargeReadyHint = true;
    const isFirstCharge = rt.markSeen('charge');
    if (isFirstCharge) {
      if (!(rt.S.boss && rt.S.boss.alive)) showGuide('참 준비 — 우측 하단 <b>불꽃</b>을 눌러 참을 터뜨리세요', 3.0);
      rt.telemetry.event('first_moment', { kind: 'charge', stage: rt.S.stageNo });
    }
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }
}

/* ---------- three.js world ---------- */
function nightColor() {
  return (rt.art && rt.art.night) || 0x1e1c1a;
}
function mapIdOf(opts) {
  opts = opts || {};
  if (opts.map) {
    const m = String(opts.map);
    return (m.indexOf('map') === 0) ? m : ('map' + m);
  }
  if (opts.sandbox) return 'map1';
  return rt.stageOf(opts.stage != null ? opts.stage : (rt.save.stage || 1)).map;
}
  return { atkBonus, coinMult, comboMul, dashDmg, gapBonus, hideGuide, hideOvs, loadSave, mapIdOf, maxHp, nightColor, pathR, pauseRun, persist, poiseBonus, quitRun, renderHud, renderVulnBadge, resumeRun, setMuted, showGuide, showOv, toast, xpNeed };
}
