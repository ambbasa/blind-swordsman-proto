/* v2/js/modules/shopView.js — 심안: 묵검 v1.23 상점·무구·유물·치장 UI 렌더러 모듈 */

import {
  STAT_DEFS,
  SWORDS,
  RELICS,
  COSMETIC_CLOAKS,
  COSMETIC_TRAILS,
  CODEX_TREE_SCHOOLS,
  CODEX_ESSENCE_DEFS,
  ensureCodexEssence,
  relicSlots,
  swordForgeLv,
  cloakOf,
  trailOf,
  todayKey
} from '../meta.js';
import {
  getShopTabNote,
  statUpgradeCost,
  statMaxLvFor,
  statTotalSpent,
  computeCombatPower,
  stageRecommendedPower,
  forgeCostOf
} from './economy.js';
import { getSwordSvg, getRelicSvg, getCosmeticSvg } from './itemArt.js';
import { TITLE_CATALOG, activeTitleOf } from './samsaraRanks.js?v=v636';
import { syncEnergy, getEnergyShopOffer, nextEnergyRegenMs, formatRegenTimer, energyMaxFor } from './energySystem.js?v=v636';
import { getInkShopOffer } from './samsaraSink.js?v=v636';
import { relicEngraveLv, relicEngraveCost, RELIC_ENGRAVE_MAX } from './dailyDungeon.js?v=v636';
import { renderCodexSkillTreeHtml, canUpgradeCodexNode } from './codexSkillTree.js?v=v636';
import { renderGearSheetHtml, bindGearSheetEvents } from './gearSheetView.js?v=v636';

let _codexSchoolId = 'flash';
let _codexNodeId = 'flash_atk';

export const STAT_ICONS = Object.freeze({
  atk: '<svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><path d="M21 5L7 19M17 5H21V9M6 16L12 22M5 23L8.5 19.5" fill="none" stroke="#ffd882" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  hp: '<svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><path d="M14 23C14 23 5 17.2 5 10.6C5 7.4 7.5 5 10.4 5C12.2 5 13.4 5.9 14 7.1C14.6 5.9 15.8 5 17.6 5C20.5 5 23 7.4 23 10.6C23 17.2 14 23 14 23Z" fill="none" stroke="#ff7a6b" stroke-width="2" stroke-linejoin="round"/></svg>',
  gap: '<svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><path d="M4 14C6.8 9.2 10.2 7 14 7C17.8 7 21.2 9.2 24 14C21.2 18.8 17.8 21 14 21C10.2 21 6.8 18.8 4 14Z" fill="none" stroke="#f6cf74" stroke-width="2"/><circle cx="14" cy="14" r="3" fill="#f6cf74"/></svg>',
  poise: '<svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><path d="M14 4L22 7.5V14.5C22 19 18.5 22.4 14 24C9.5 22.4 6 19 6 14.5V7.5L14 4ZM12 9L15.5 13.5L12.5 16L16 20" fill="none" stroke="#8ef0d4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  coin: '<svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><circle cx="14" cy="14" r="9.5" fill="none" stroke="#ffd874" stroke-width="2"/><rect x="10.5" y="10.5" width="7" height="7" fill="none" stroke="#ffd874" stroke-width="1.8"/></svg>'
});

export function renderShopOverview(opts) {
  const {
    save,
    cfg,
    curStage,
    statUnlocked,
    atkBonus,
    gapBonus,
    poiseBonus,
    elById,
    renderTab
  } = opts;

  const coinsEl = elById('shopCoins');
  if (coinsEl) coinsEl.textContent = (save.coins || 0).toLocaleString();
  const inkEl = elById('shopInk');
  if (inkEl) inkEl.textContent = (save.ink || 0).toLocaleString();
  const steelEl = elById('shopSteel');
  if (steelEl) steelEl.textContent = (save.steel || 0).toLocaleString();
  const jadeEl = elById('shopJade');
  if (jadeEl) jadeEl.textContent = (save.jade || 0).toLocaleString();
  const nowMs = Date.now();
  const dk = todayKey();
  const eState = syncEnergy(save, nowMs, dk);
  const enEl = elById('shopEnergy');
  if (enEl) enEl.textContent = eState.cur + '/' + energyMaxFor(save);

  const pwEl = elById('shopPower');
  if (pwEl) {
    const myPw = computeCombatPower(save);
    const recPw = stageRecommendedPower(curStage);
    const ratio = myPw / Math.max(1, recPw);
    const cls = ratio >= 1.05 ? 'ok' : (ratio >= 0.85 ? 'warn' : 'hard');
    const tag = ratio >= 1.05 ? '여유' : (ratio >= 0.85 ? '적정' : '도전');
    pwEl.innerHTML = '<span>전투력 <b>' + myPw.toLocaleString() + '</b> · 권장 <b>' + recPw.toLocaleString() + '</b></span><span class="pw-badge ' + cls + '">' + tag + '</span>';
  }

  if (renderTab) {
    try { renderTab(); } catch (_) { /* non-fatal fallback */ }
  }

  function label(btn, def, desc) {
    if (!btn || !def) return;
    const lv = save[def.key] || 0;
    const open = statUnlocked(def);
    const mul = (typeof window !== 'undefined' && window._simanBuyMul) ? (window._simanBuyMul | 0) : 1;
    const effMax = statMaxLvFor(def, save, cfg);
    const max = lv >= effMax;
    const c1 = statUpgradeCost(lv, cfg);
    let stepN = 0, totalC = 0;
    if (open && !max) {
      const capN = mul >= 50 ? (effMax - lv) : Math.min(mul, effMax - lv);
      let rem = save.coins || 0;
      for (let k = 0; k < capN; k++) {
        const ck = statUpgradeCost(lv + k, cfg);
        if (rem >= ck) { rem -= ck; totalC += ck; stepN++; }
        else break;
      }
    }
    const dispC = stepN > 0 ? totalC : c1;
    const pct = Math.min(100, Math.round((lv / Math.max(1, effMax)) * 100));
    const can = open && !max && (save.coins || 0) >= c1;
    btn.disabled = !can;
    btn.classList.toggle('locked', !open);
    btn.classList.toggle('maxed', max);
    btn.classList.add('stat-card-v76');
    const unlockN = def.unlockStage != null ? def.unlockStage : (def.unlock != null ? def.unlock : 1);
    const stepTag = stepN > 1 ? ('+' + stepN + ' · ') : '';
    const pill = max ? '<span class="stat-pill maxed">최대</span>'
      : (!open ? '<span class="stat-pill lock">' + unlockN + '장 해금</span>'
        : '<span class="stat-pill' + (can ? ' can' : '') + '">' + stepTag + dispC.toLocaleString() + '엽전</span>');
    btn.innerHTML =
      '<div class="stat-ico">' + (STAT_ICONS[def.id] || '') + '</div>' +
      '<div class="stat-main">' +
        '<div class="stat-head"><b>' + def.name + '</b><span class="stat-lv">Lv ' + lv + '/' + effMax + '</span></div>' +
        '<div class="stat-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="stat-desc">' + desc + '</div>' +
      '</div>' +
      pill;
  }

  const byId = (id) => STAT_DEFS.find((d) => d.id === id);
  label(elById('buyAtk'), byId('atk'), '일섬 기본 피해 +' + Math.round(atkBonus() * 100) + '%');
  label(elById('buyHp'), byId('hp'), '최대 체력 ' + (cfg.hpBase + (save.hpLv || 0) * cfg.hpStep));
  label(elById('buyGap'), byId('gap'), '보스 빈틈·그로기 피해 +' + Math.round(gapBonus() * 100) + '%');
  label(elById('buyPoise'), byId('poise'), '보스 자세 깎기 효율 +' + Math.round(poiseBonus() * 100) + '%');
  label(elById('buyCoin'), byId('coin'), '전투 엽전 획득 ×' + Math.min(2.5, 1 + (save.coinLv || 0) * 0.08).toFixed(2));

  const enBtn = elById('btnBuyEnergy');
  if (enBtn) {
    const offer = getEnergyShopOffer(save, nowMs, dk);
    const remMs = nextEnergyRegenMs(save, nowMs, dk);
    const timerTxt = remMs > 0 ? (' · 다음 +1 ' + formatRegenTimer(remMs)) : ' · 가득';
    enBtn.disabled = !offer.canBuy;
    enBtn.innerHTML =
      '<div class="util-top"><b>기력 +' + offer.gain + ' 보충</b><span class="stat-pill' + (offer.reason === 'limit' ? ' maxed' : (offer.canBuy ? ' can' : '')) + '">' + (offer.reason === 'limit' ? '오늘 완료' : (offer.cost.toLocaleString() + '엽전')) + '</span></div>' +
      '<div class="util-sub">오늘 구매 ' + offer.bought + '/' + offer.maxDaily + '회 · 보유 ' + offer.cur + '/' + offer.max + timerTxt + '</div>';
  }
  const inkBtn = elById('btnBuyInk');
  if (inkBtn) {
    const mul = (typeof window !== 'undefined' && window._simanBuyMul) ? (window._simanBuyMul | 0) : 1;
    const inkOff = getInkShopOffer(save, mul, dk);
    const atLim = inkOff.reason === 'limit';
    inkBtn.disabled = !inkOff.canBuy;
    inkBtn.innerHTML =
      '<div class="util-top"><b>먹묵 +' + inkOff.gain + '</b><span class="stat-pill' + (atLim ? ' maxed' : (inkOff.canBuy ? ' can' : '')) + '">' + (atLim ? '오늘 완료' : (inkOff.cost.toLocaleString() + '엽전')) + '</span></div>' +
      '<div class="util-sub">오늘 ' + inkOff.usedToday + '/' + inkOff.dailyCap + '회 · 보유 ' + (save.ink || 0).toLocaleString() + '</div>';
  }
  const blessBtn = elById('btnBuyBless');
  if (blessBtn) {
    const active = !!save.runBlessing;
    const canB = !active && (save.coins || 0) >= 250;
    blessBtn.disabled = !canB;
    blessBtn.innerHTML =
      '<div class="util-top"><b>출정 축복</b><span class="stat-pill' + (active ? ' maxed' : (canB ? ' can' : '')) + '">' + (active ? '준비됨' : '250엽전') + '</span></div>' +
      '<div class="util-sub">' + (active ? '다음 판 자동 발동' : '리롤 +2 · 시작 참 50%') + '</div>';
  }
  const rBtn = elById('btnStatReset');
  if (rBtn) {
    const spent = statTotalSpent(save, cfg);
    rBtn.disabled = spent <= 0;
    rBtn.textContent = spent > 0 ? ('기량 초기화 (+' + spent.toLocaleString() + ' 엽전 환불)') : '기량 초기화';
  }
}

export function renderShopTabView(opts) {
  const {
    save,
    shopTab,
    tabsEl,
    statListEl,
    bodyEl,
    noteEl,
    swordBlueprint,
    relicOn,
    onBuySword,
    onEquipSword,
    onForgeSword,
    onBuyRelic,
    onToggleRelic,
    onEngraveRelic,
    onUpgradeCodex,
    cfg,
    statUnlocked,
    onBuyStat,
    onResetStats,
    onBuyEnergy,
    onBuyInk,
    onBuyBless,
    onUpgradeSamsara,
    onSmeltSamsara,
    curStage,
    gearSheetEl
  } = opts;

  const activeTab = shopTab === 'skin' ? 'stat' : shopTab;
  const shopOv = typeof document !== 'undefined' ? document.getElementById('ov-shop') : null;
  if (shopOv) {
    shopOv.dataset.view = activeTab === 'codex' ? 'codex' : 'gear';
    const h2 = shopOv.querySelector('.shop-card h2');
    if (h2) h2.textContent = activeTab === 'codex' ? '비전서' : '성장';
    const treeBack = document.getElementById('btnCodexTreeBack');
    if (treeBack) treeBack.hidden = activeTab !== 'codex';
    const hub = document.getElementById('growthHub');
    if (hub) hub.hidden = activeTab === 'codex';
    const essPill = document.getElementById('shopEssPill');
    const essIco = document.getElementById('shopEssIco');
    const essVal = document.getElementById('shopEss');
    const headReset = document.getElementById('btnShopHeadReset');
    if (activeTab === 'codex') {
      if (headReset) headReset.hidden = true;
      const ed = CODEX_ESSENCE_DEFS[_codexSchoolId] || CODEX_ESSENCE_DEFS.flash;
      const essMap = ensureCodexEssence(save);
      if (essPill) essPill.hidden = false;
      if (essIco) essIco.src = 'assets/ui/' + ed.ico + '?v=v636';
      if (essVal) essVal.textContent = String(essMap[_codexSchoolId] || 0);
    } else if (essPill) {
      essPill.hidden = true;
    }
  }
  if (tabsEl) tabsEl.hidden = true;
  if (tabsEl) {
    const _cNow = save.coins || 0, _iNow = save.ink || 0;
    const _eqId = (save.swords && save.swords.equipped) || 'muk';
    const _fcNow = forgeCostOf(swordForgeLv(save, _eqId));
    const _canSwordUp = !!(_fcNow && _cNow >= _fcNow.coins && _iNow >= _fcNow.ink);
    let _canCodexUp = false;
    for (let _ci = 0; _ci < CODEX_TREE_SCHOOLS.length && !_canCodexUp; _ci++) {
      const _ns = CODEX_TREE_SCHOOLS[_ci].nodes;
      for (let _cj = 0; _cj < _ns.length; _cj++) {
        if (canUpgradeCodexNode(save, _ns[_cj].id).ok) { _canCodexUp = true; break; }
      }
    }
    Array.prototype.forEach.call(tabsEl.querySelectorAll('button'), function (b) {
      const tb = b.getAttribute('data-tab');
      b.classList.toggle('on', tb === activeTab);
      b.classList.toggle('has-up', (tb === 'sword' && _canSwordUp) || (tb === 'codex' && _canCodexUp));
    });
  }
  if (noteEl) { const _nt = activeTab === 'stat' ? '' : getShopTabNote(activeTab); noteEl.textContent = _nt; noteEl.hidden = !_nt; }
  if (statListEl) statListEl.hidden = activeTab !== 'stat';
  if (!bodyEl) return;
  bodyEl.hidden = activeTab === 'stat';
  if (activeTab === 'stat') {
    bodyEl.innerHTML = '';
    if (gearSheetEl) {
      gearSheetEl.innerHTML = renderGearSheetHtml({ save: save, cfg: cfg, statUnlocked: statUnlocked, curStage: curStage || (save && save.stage) || 1, swordBlueprint: swordBlueprint });
      bindGearSheetEvents(gearSheetEl, {
        onRerender: function () { renderShopTabView(opts); },
        onBuyStat: onBuyStat,
        onResetStats: onResetStats,
        onBuySword: onBuySword,
        onEquipSword: onEquipSword,
        onForgeSword: onForgeSword,
        onBuyRelic: onBuyRelic,
        onToggleRelic: onToggleRelic,
        onEngraveRelic: onEngraveRelic,
        onBuyEnergy: onBuyEnergy,
        onBuyInk: onBuyInk,
        onBuyBless: onBuyBless,
        onUpgradeSamsara: onUpgradeSamsara,
        onSmeltSamsara: onSmeltSamsara
      });
    }
    return;
  }

  const rows = [];
  const coins = save.coins || 0;
  const ink = save.ink || 0;
  const steel = save.steel || 0;
  const jade = save.jade || 0;

  if (activeTab === 'sword') {
    SWORDS.forEach(function (s) {
      const owned = !!save.swords.owned[s.id];
      const eq = save.swords.equipped === s.id;
      const open = swordBlueprint(s.unlock);
      const flv = swordForgeLv(save, s.id);
      const fc = owned ? forgeCostOf(flv) : null;
      const canBuy = !owned && open && coins >= s.price;
      const canForge = !!(owned && fc && coins >= fc.coins && ink >= fc.ink && steel >= (fc.steel || 0));
      const basePips = [1, 2, 3, 4, 5].map(function (n) { return '<i class="' + (flv >= n ? 'on' : '') + '"></i>'; }).join('');
      const trPips = flv >= 5 ? [6, 7, 8, 9, 10].map(function (n) { return '<i class="tr' + (flv >= n ? ' on' : '') + '"></i>'; }).join('') : '';
      const pips = owned ? '<span class="forge-pips">' + basePips + trPips + '</span>' : '';
      let actions = '';
      if (!owned) {
        actions = '<button type="button" class="btn mini" data-act="buy-sword" data-id="' + s.id + '"' + (canBuy ? '' : ' disabled') + '>' +
          (open ? (s.price.toLocaleString() + '엽전 제작') : (s.unlock + '장 해금')) + '</button>';
      } else {
        actions = '<button type="button" class="btn mini' + (eq ? ' primary' : '') + '" data-act="equip-sword" data-id="' + s.id + '">' + (eq ? '장착 중' : '장착') + '</button>';
        if (fc) {
          const isTr = !!fc.transcend;
          const btnCls = 'btn mini' + (isTr ? ' btn-transcend' : '');
          const stTxt = '';
          const btnLbl = (isTr ? '초월 +' : '벼림 +') + (flv + 1) + ' (' + fc.coins.toLocaleString() + '엽전' + stTxt + ')';
          actions += '<button type="button" class="' + btnCls + '" data-act="forge-sword" data-id="' + s.id + '"' + (canForge ? '' : ' disabled') + '>' + btnLbl + '</button>';
        } else {
          actions += '<span class="meta-price tr-max">초월 극(10단)</span>';
        }
      }
      const lvTag = owned ? (flv >= 6 ? ('초월 +' + flv) : (flv > 0 ? '+' + flv + '강' : '보유')) : (open ? s.price.toLocaleString() + '엽전' : '잠김');
      const trDesc = flv >= 6 ? (' · 초월 피해 +' + ((flv - 5) * 6) + '% · 금빛 검기') : '';
      rows.push('<div class="meta-card' + (owned ? ' owned' : '') + (eq ? ' equipped' : '') + (flv >= 6 ? ' transcended' : '') + (open ? '' : ' locked') + '">' +
        '<div class="meta-art">' + getSwordSvg(s.id) + '</div>' +
        '<div class="meta-info"><div class="meta-top"><b>' + s.name + pips + '</b><span class="meta-price' + (flv >= 6 ? ' tr-max' : '') + '">' + lvTag + '</span></div>' +
        '<div class="meta-desc">' + s.desc + trDesc + '</div><div class="meta-actions">' + actions + '</div></div></div>');
    });
  } else if (activeTab === 'relic') {
    const slots = relicSlots(save);
    const eqN = (save.relics.equipped || []).length;
    rows.push('<div class="slot-banner">장착 칸: <b>' + eqN + '/' + slots + '</b>' + (slots < 2 ? ' · 8장 클리어 시 2칸 해금' : ' · 최대 2칸 해금 완료') + '</div>');
    RELICS.forEach(function (r) {
      const owned = !!save.relics.owned[r.id];
      const eq = relicOn(save, r.id);
      const open = !r.unlock || swordBlueprint(r.unlock);
      const can = !owned && open && coins >= r.price;
      const mx = r.mutex ? '<span class="mutex-tag">상호배타</span>' : '';
      const elv = owned ? relicEngraveLv(save, r.id) : 0;
      const ecost = owned ? relicEngraveCost(elv) : null;
      const canEng = !!(owned && ecost && jade >= ecost.jade && coins >= ecost.coins);
      let actBtn = '';
      if (!owned) {
        actBtn = '<button type="button" class="btn mini" data-act="buy-relic" data-id="' + r.id + '"' + (can ? '' : ' disabled') + '>' + (open ? (r.price.toLocaleString() + '엽전 구매') : (r.unlock + '장 해금')) + '</button>';
      } else {
        actBtn = '<button type="button" class="btn mini' + (eq ? ' primary' : '') + '" data-act="equip-relic" data-id="' + r.id + '">' + (eq ? '장착 해제' : '장착') + '</button>';
        if (ecost) {
          actBtn += '<button type="button" class="btn mini" data-act="engrave-relic" data-id="' + r.id + '"' + (canEng ? '' : ' disabled') + '>각인 +' + (elv + 1) + ' (' + ecost.coins.toLocaleString() + '엽전)</button>';
        } else {
          actBtn += '<span class="meta-price tr-max">각인 극(' + RELIC_ENGRAVE_MAX + '단)</span>';
        }
      }
      const engTag = elv > 0 ? (' · 각인 +' + elv + ' (장착 일섬 +' + (elv * 3) + '%)') : '';
      rows.push('<div class="meta-card' + (owned ? ' owned' : '') + (eq ? ' equipped' : '') + (open ? '' : ' locked') + '">' +
        '<div class="meta-art">' + getRelicSvg(r.id) + '</div>' +
        '<div class="meta-info"><div class="meta-top"><b>' + r.name + mx + '</b><span class="meta-price">' + (owned ? (elv > 0 ? ('각인 +' + elv) : (eq ? '장착됨' : '보유')) : (open ? r.price.toLocaleString() + '엽전' : '잠김')) + '</span></div>' +
        '<div class="meta-desc">' + r.desc + engTag + '</div><div class="meta-actions">' + actBtn + '</div></div></div>');
    });
  } else if (activeTab === 'codex') {
    const sealMap = (save && save.bossSeals) || {};
    let sealGot = 0;
    rows.push(renderCodexSkillTreeHtml(save, _codexSchoolId, _codexNodeId));
  }

  bodyEl.innerHTML = rows.join('');
  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-act]'), function (b) {
    b.addEventListener('click', function () {
      const act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (act === 'buy-sword' && onBuySword) onBuySword(id);
      else if (act === 'equip-sword' && onEquipSword) onEquipSword(id);
      else if (act === 'forge-sword' && onForgeSword) onForgeSword(id);
      else if (act === 'buy-relic' && onBuyRelic) onBuyRelic(id);
      else if (act === 'equip-relic' && onToggleRelic) onToggleRelic(id);
      else if (act === 'engrave-relic' && onEngraveRelic) onEngraveRelic(id);
      else if (act === 'select-school') {
        const sc = CODEX_TREE_SCHOOLS.find(function (x) { return x.id === id; });
        if (sc) {
          _codexSchoolId = sc.id;
          const upNode = sc.nodes.find(function (n) { return canUpgradeCodexNode(save, n.id).ok; });
          _codexNodeId = (upNode || sc.nodes[0]).id;
          renderShopTabView(opts);
        }
      }
      else if (act === 'select-codex') {
        _codexNodeId = id;
        const ownerSc = CODEX_TREE_SCHOOLS.find(function (s) { return s.nodes.some(function (n) { return n.id === id; }); });
        if (ownerSc) _codexSchoolId = ownerSc.id;
        renderShopTabView(opts);
      }
      else if (act === 'upgrade-codex' && onUpgradeCodex) onUpgradeCodex(id);
    });
  });
}

const _cosPreview = { cloak: null, trail: null, title: null };

export function renderCosmeticView(opts) {
  const { save, cosTab, coinsEl, eqEl, tabsEl, gridEl, onBuyCosmetic } = opts;
  const ovCos = typeof document !== 'undefined' ? document.getElementById('ov-cosmetic') : null;
  const titlePvEl = typeof document !== 'undefined' ? document.getElementById('cosTitlePreview') : null;
  const actBarEl = typeof document !== 'undefined' ? document.getElementById('cosActionBar') : null;
  if (ovCos) ovCos.dataset.ctab = cosTab || 'cloak';
  if (coinsEl) coinsEl.textContent = (save.coins || 0).toLocaleString();
  if (eqEl) eqEl.textContent = cloakOf(save).name + ' · ' + trailOf(save).name;
  if (tabsEl) {
    Array.prototype.forEach.call(tabsEl.querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-ctab') === cosTab);
    });
  }
  if (!gridEl) return;

  const eqCloakId = (save.cloaks && save.cloaks.equipped) || 'ink';
  const eqTrailId = (save.trails && save.trails.equipped) || 'ink';

  function push3dPreview() {
    if (typeof window === 'undefined') return;
    window._simanCosPreview = {
      cloakId: _cosPreview.cloak || eqCloakId,
      trailId: _cosPreview.trail || eqTrailId
    };
    if (typeof window._simanSyncPreview3d === 'function') window._simanSyncPreview3d();
  }

  if (cosTab === 'title') {
    const ownedT = Array.isArray(save.titles) ? save.titles : [];
    const activeT = activeTitleOf(save);
    let selId = _cosPreview.title;
    if (!selId || !TITLE_CATALOG.some(function (t) { return t.id === selId; })) {
      selId = activeT || (TITLE_CATALOG[0] && TITLE_CATALOG[0].id) || '';
      _cosPreview.title = selId;
    }
    const selItem = TITLE_CATALOG.find(function (t) { return t.id === selId; }) || TITLE_CATALOG[0];
    if (titlePvEl && selItem) {
      titlePvEl.hidden = false;
      titlePvEl.innerHTML =
        '<div class="cos-tp-seal" aria-hidden="true">심안</div>' +
        '<div class="cos-tp-body">' +
          '<div class="cos-tp-top"><span class="cos-tp-badge" style="border-color:' + selItem.accent + ';color:' + selItem.accent + '">' + selItem.id + '</span><span class="cos-rar legend">' + selItem.rarity + '</span></div>' +
          '<div class="cos-tp-desc">' + selItem.desc + '</div>' +
        '</div>';
    }
    push3dPreview();
    gridEl.classList.add('cos-title-list');
    gridEl.innerHTML = TITLE_CATALOG.map(function (t) {
      const owned = ownedT.indexOf(t.id) >= 0;
      const eq = owned && activeT === t.id;
      const sel = t.id === selId;
      const stTxt = eq ? '<span class="state-eq">착용 중</span>'
        : (owned ? '<span class="state-own">보유 중</span>' : '<span class="state-lock">미해금</span>');
      return '<div role="button" tabindex="0" class="cos-tile cos-title-row rar-legend' + (eq ? ' equipped' : '') + (sel ? ' previewing' : '') + '" data-ckind="title" data-cid="' + t.id + '">' +
        '<div class="cos-title-seal" style="border-color:' + t.accent + ';color:' + t.accent + '">' + t.id + '</div>' +
        '<div class="cos-title-info"><div class="cos-name">' + t.id + ' <span class="cos-rar legend">' + t.rarity + '</span></div><div class="cos-desc">' + t.desc + '</div></div>' +
        '<div class="cos-foot">' + stTxt + '</div></div>';
    }).join('');
    if (actBarEl && selItem) {
      const owned = ownedT.indexOf(selItem.id) >= 0;
      const eq = owned && activeT === selItem.id;
      const btnLbl = eq ? '착용 해제' : (owned ? '칭호 착용' : '업적 미해금');
      actBarEl.innerHTML =
        '<div class="cos-act-info"><b>' + selItem.id + '</b><span>' + (eq ? '현재 로비 낙관 옆 표시 중' : (owned ? '탭하여 로비 낙관에 착용' : '업적 달성 시 해금')) + '</span></div>' +
        '<button type="button" class="btn' + (owned ? ' primary' : '') + ' cos-act-btn" data-cos-confirm="1"' + (owned ? '' : ' disabled') + '>' + btnLbl + '</button>';
      const cb = actBarEl.querySelector('[data-cos-confirm]');
      if (cb) cb.addEventListener('click', function () { if (onBuyCosmetic) onBuyCosmetic('title', selItem.id); });
    }
    Array.prototype.forEach.call(gridEl.querySelectorAll('[data-cid]'), function (b) {
      const fire = function () { _cosPreview.title = b.getAttribute('data-cid'); renderCosmeticView(opts); };
      b.addEventListener('click', fire);
      b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); } });
    });
    return;
  }

  if (titlePvEl) titlePvEl.hidden = true;
  gridEl.classList.remove('cos-title-list');
  const list = cosTab === 'trail' ? COSMETIC_TRAILS : COSMETIC_CLOAKS;
  const box = cosTab === 'trail' ? (save.trails || { owned: { ink: 1 }, equipped: 'ink' })
    : (save.cloaks || { owned: { ink: 1 }, equipped: 'ink' });
  let selId = _cosPreview[cosTab];
  if (!selId || !list.some(function (x) { return x.id === selId; })) {
    selId = box.equipped || list[0].id;
    _cosPreview[cosTab] = selId;
  }
  push3dPreview();

  const rarCls = { '기본': 'common', '희귀': 'rare', '영웅': 'epic', '전설': 'legend', '명품': 'legend', '극의': 'legend', '윤회': 'legend' };
  const coins = save.coins || 0;

  gridEl.innerHTML = list.map(function (it) {
    const owned = !!(box.owned && box.owned[it.id]);
    const eq = box.equipped === it.id;
    const sel = it.id === selId;
    const rc = rarCls[it.rarity] || 'common';
    let badgeHtml = '';
    if (eq) badgeHtml = '<span class="cos5-badge is-eq">착용</span>';
    else if (owned) badgeHtml = '<span class="cos5-badge is-own">보유</span>';
    else if (it.samsaraStage) badgeHtml = '<span class="cos5-badge is-lock">' + it.samsaraStage + '장</span>';
    else if (it.eventOnly) badgeHtml = '<span class="cos5-badge is-lock">출석</span>';
    else badgeHtml = '<span class="cos5-badge ' + (coins >= it.price ? 'is-buy' : 'is-lock') + '">' + it.price.toLocaleString() + '</span>';
    return '<div role="button" tabindex="0" class="cos-tile cos5-tile rar-' + rc + (eq ? ' equipped' : '') + (sel ? ' previewing' : '') + '" data-ckind="' + cosTab + '" data-cid="' + it.id + '">' +
      '<div class="cos-art cos5-art' + (cosTab === 'trail' ? ' trail-art' : ' cloak-art') + '">' + getCosmeticSvg(cosTab, it.id) + badgeHtml + '</div>' +
      '<div class="cos5-name">' + it.name + '</div>' +
    '</div>';
  }).join('');

  const selItem = list.find(function (x) { return x.id === selId; }) || list[0];
  if (actBarEl && selItem) {
    const owned = !!(box.owned && box.owned[selItem.id]);
    const eq = box.equipped === selItem.id;
    const rc = rarCls[selItem.rarity] || 'common';
    let btnLbl = '착용';
    let canAct = true;
    const shortDesc = String(selItem.desc || '').replace(/\s*\([^)]*\)\s*$/, '');
    let condTxt = '';
    if (eq) {
      btnLbl = '착용 중';
      canAct = false;
      condTxt = shortDesc || '현재 착용 중인 외형';
    } else if (owned) {
      btnLbl = '착용';
      canAct = true;
      condTxt = shortDesc || '보유 중 · 탭해 즉시 착용';
    } else if (selItem.samsaraStage) {
      btnLbl = selItem.samsaraStage + '장 해금';
      canAct = false;
      condTxt = selItem.samsaraStage + '장 윤회 돌파 보상 · ' + shortDesc;
    } else if (selItem.eventOnly) {
      btnLbl = '7일 출석';
      canAct = false;
      condTxt = '7일 출석 최종 보상 · ' + shortDesc;
    } else {
      btnLbl = '구매 · ' + selItem.price.toLocaleString();
      canAct = coins >= selItem.price;
      condTxt = (canAct ? '구매 즉시 착용 · ' : ('엽전 부족 · ')) + shortDesc;
    }
    actBarEl.innerHTML =
      '<div class="cos-act-info">' +
        '<div class="cos-act-head"><b>' + selItem.name + '</b><span class="cos-rar ' + rc + '">' + selItem.rarity + '</span></div>' +
        '<span class="cos-act-desc">' + condTxt + '</span>' +
      '</div>' +
      '<button type="button" class="btn' + (canAct ? ' primary' : '') + ' cos-act-btn" data-cos-confirm="1"' + (canAct ? '' : ' disabled') + '>' + btnLbl + '</button>';
    const cb = actBarEl.querySelector('[data-cos-confirm]');
    if (cb) cb.addEventListener('click', function () { if (onBuyCosmetic) onBuyCosmetic(cosTab, selItem.id); });
  }

  Array.prototype.forEach.call(gridEl.querySelectorAll('[data-cid]'), function (b) {
    const fire = function () {
      _cosPreview[cosTab] = b.getAttribute('data-cid');
      renderCosmeticView(opts);
    };
    b.addEventListener('click', fire);
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); } });
  });
}
