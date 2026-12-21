/* v2/js/modules/shopLogic.js — 심안: 묵검 v1.26 무구·유물·치장 구매/장착/벼림 로직 */
import { CODEX_ESSENCE_DEFS, codexSchoolOfNode, ensureCodexEssence } from '../meta.js';
import { isCodexNodeUnlocked, codexNodePrereq } from './codexSkillTree.js?v=v564';

export function createShopLogic(rt) {
  const $ = rt.$;
function swordBlueprint(stageNo) { return !stageNo || ((rt.save.stars || {})[stageNo] || 0) > 0; }
function buySword(id) {
  const sw = rt.SWORDS.filter(function (s) { return s.id === id; })[0];
  if (!sw || rt.save.swords.owned[id] || !swordBlueprint(sw.unlock) || (rt.save.coins || 0) < sw.price) return false;
  rt.save.coins -= sw.price; rt.save.swords.owned[id] = 1;
  rt.save.swords.forge = rt.save.swords.forge || {};
  rt.save.swords.equipped = id;
  rt.persist(); rt.refreshShop(); rt.renderHud(); rt.syncHeroCosmetic3D();
  rt.toast('무구 · ' + sw.name + ' 제작 및 장착 완료');
  rt.telemetry.event('meta_buy', { kind: 'sword', id: id, price: sw.price });
  return true;
}
function equipSword(id) {
  if (!rt.save.swords.owned[id]) return false;
  rt.save.swords.equipped = id; rt.persist(); rt.refreshShop(); rt.syncHeroCosmetic3D();
  rt.toast('무구 · ' + rt.swordOf(rt.save).name + ' 장착');
  return true;
}
function forgeSword(id) {
  if (!rt.save.swords.owned[id]) return false;
  const lv = rt.swordForgeLv(rt.save, id);
  const fc = rt.forgeCostOf(lv);
  if (!fc) { rt.toast('이미 초월 연성 최고 단계(10단)입니다'); return false; }
  const needSteel = fc.steel || 0;
  if ((rt.save.coins || 0) < fc.coins || (rt.save.ink || 0) < fc.ink || (rt.save.steel || 0) < needSteel) {
    const stMsg = needSteel > 0 ? (' · 백련철 ' + needSteel) : '';
    rt.toast('재화가 부족합니다 (엽전 ' + fc.coins.toLocaleString() + ' · 먹묵 ' + fc.ink + stMsg + ')');
    return false;
  }
  rt.save.coins -= fc.coins;
  rt.save.ink -= fc.ink;
  if (needSteel > 0) rt.save.steel = Math.max(0, (rt.save.steel || 0) - needSteel);
  rt.save.swords.forge = rt.save.swords.forge || {};
  rt.save.swords.forge[id] = lv + 1;
  rt.persist(); rt.refreshShop(); rt.renderHud(); rt.syncHeroCosmetic3D();
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  const sw = rt.SWORDS.filter(function (s) { return s.id === id; })[0];
  const label = fc.transcend ? (' 초월 연성 +' + (lv + 1) + ' 달성!' + (lv + 1 === 6 ? ' 금빛 검기 각성!' : '')) : (' 벼림 +' + (lv + 1) + ' 성공!');
  rt.toast((sw ? sw.name : '무구') + label);
  rt.telemetry.event('sword_forge', { id: id, lv: lv + 1, coins: fc.coins, ink: fc.ink });
  return true;
}
function buyRelic(id) {
  const r = rt.RELICS.filter(function (x) { return x.id === id; })[0];
  if (!r || rt.save.relics.owned[id]) return false;
  if (r.unlock && !swordBlueprint(r.unlock)) { rt.toast(r.unlock + '장 첫 클리어로 해금됩니다'); return false; }
  if ((rt.save.coins || 0) < r.price) return false;
  rt.save.coins -= r.price; rt.save.relics.owned[id] = 1; rt.persist(); rt.refreshShop(); rt.renderHud();
  rt.toast('유물 · ' + r.name + '을 얻었습니다');
  rt.telemetry.event('meta_buy', { kind: 'relic', id: id, price: r.price });
  return true;
}
function toggleRelic(id) {
  if (!rt.save.relics.owned[id]) return false;
  const r = rt.RELICS.filter(function (x) { return x.id === id; })[0];
  let eq = (rt.save.relics.equipped || []).slice();
  const i = eq.indexOf(id);
  if (i >= 0) {
    eq.splice(i, 1);
  } else {
    if (r && r.mutex) {
      eq = eq.filter(function (x) { return x !== r.mutex; });
    }
    eq.push(id);
    const slots = rt.relicSlots(rt.save);
    while (eq.length > slots) eq.shift();
  }
  rt.save.relics.equipped = eq; rt.persist(); rt.refreshShop(); rt.renderHud();
  return true;
}
function engraveRelicItem(id) {
  if (!rt.engraveRelic) return false;
  const res = rt.engraveRelic(rt.save, id);
  if (!res.ok) {
    if (res.reason === 'max_level') rt.toast('이미 유물 각인 최고 단계입니다');
    else if (res.cost) rt.toast('재화가 부족합니다 (영옥 ' + res.cost.jade + ' · 엽전 ' + res.cost.coins.toLocaleString() + ')');
    return false;
  }
  rt.persist(); rt.refreshShop(); rt.renderHud();
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  const r = rt.RELICS.filter(function (x) { return x.id === id; })[0];
  rt.toast((r ? r.name : '유물') + ' 각인 +' + res.lv + ' 달성! (장착 시 일섬 +' + (res.lv * 3) + '%)');
  rt.telemetry.event('relic_engrave', { id: id, lv: res.lv, jade: res.cost.jade, coins: res.cost.coins });
  return true;
}
function buyCosmetic(kind, id) {
  if (kind === 'title') {
    const owned = Array.isArray(rt.save.titles) ? rt.save.titles : [];
    if (owned.indexOf(id) < 0) { rt.toast('아직 해금되지 않은 칭호입니다'); return false; }
    const next = (rt.activeTitleOf && rt.activeTitleOf(rt.save) === id) ? '' : id;
    if (rt.equipTitle) rt.equipTitle(rt.save, next);
    rt.persist(); renderCosmeticOverlay();
    if (rt.syncLobbyStatus) rt.syncLobbyStatus();
    rt.toast(next ? ('칭호 · 「' + next + '」 착용') : '칭호 착용 해제');
    return true;
  }
  const list = kind === 'trail' ? rt.COSMETIC_TRAILS : rt.COSMETIC_CLOAKS;
  const it = list.filter(function (x) { return x.id === id; })[0];
  if (!it) return false;
  if (!rt.save.cloaks) rt.save.cloaks = { owned: { ink: 1 }, equipped: 'ink' };
  if (!rt.save.trails) rt.save.trails = { owned: { ink: 1 }, equipped: 'ink' };
  const box = kind === 'trail' ? rt.save.trails : rt.save.cloaks;
  if (box.owned[id]) return equipCosmetic(kind, id);
  if (it.samsaraStage) { rt.toast(it.samsaraStage + '장 윤회 결전 돌파 시 자동 해금됩니다'); return false; }
  if ((rt.save.coins || 0) < it.price) { rt.toast('엽전이 부족합니다'); return false; }
  rt.save.coins -= it.price;
  box.owned[id] = 1;
  box.equipped = id;
  rt.persist(); renderCosmeticOverlay(); rt.renderHud(); rt.syncHeroCosmetic3D();
  rt.toast('치장 · ' + it.name + ' 획득 및 착용!');
  rt.telemetry.event('cosmetic_buy', { kind: kind, id: id, price: it.price });
  return true;
}
function equipCosmetic(kind, id) {
  if (!rt.save.cloaks) rt.save.cloaks = { owned: { ink: 1 }, equipped: 'ink' };
  if (!rt.save.trails) rt.save.trails = { owned: { ink: 1 }, equipped: 'ink' };
  const box = kind === 'trail' ? rt.save.trails : rt.save.cloaks;
  if (!box.owned[id]) return false;
  box.equipped = id;
  rt.persist(); renderCosmeticOverlay(); rt.syncHeroCosmetic3D();
  const it = kind === 'trail' ? rt.trailOf(rt.save) : rt.cloakOf(rt.save);
  rt.toast((kind === 'trail' ? '검기 · ' : '도포 · ') + it.name + ' 착용');
  return true;
}
function renderShopTab() {
  rt.renderShopTabView({
    save: rt.save,
    shopTab: rt.shopTab,
    tabsEl: $('shopTabs'),
    statListEl: $('shopStatList'),
    bodyEl: $('shopBody'),
    noteEl: $('shopNote') || document.querySelector('#ov-shop .shop-note'),
    swordBlueprint: swordBlueprint,
    relicOn: rt.relicOn,
    onBuySword: buySword,
    onEquipSword: equipSword,
    onForgeSword: forgeSword,
    onBuyRelic: buyRelic,
    onToggleRelic: toggleRelic,
    onEngraveRelic: engraveRelicItem,
    onUpgradeCodex: upgradeCodexNode,
    cfg: rt.CFG,
    statUnlocked: function (def) { return !def.unlock || ((rt.save.stage || 1) >= def.unlock) || Object.keys(rt.save.stars || {}).some(function (k) { return (+k >= def.unlock - 1) && (rt.save.stars[k] > 0); }); },
    onBuyStat: function (id) { if (rt.buy) rt.buy(id); },
    onResetStats: function () { if ($('btnStatReset')) $('btnStatReset').click(); },
    onBuyEnergy: buyEnergyPack,
    onBuyInk: function () { if ($('btnBuyInk')) $('btnBuyInk').click(); },
    onBuyBless: function () { if ($('btnBuyBless')) $('btnBuyBless').click(); },
    onUpgradeSamsara: upgradeSamsaraSinkItem,
    onSmeltSamsara: smeltSamsaraMatItem,
    curStage: (rt.S && rt.S.stageNo) || rt.save.stage || 1,
    gearSheetEl: $('gearSheetHost')
  });
}
function renderCosmeticOverlay() {
  rt.renderCosmeticView({
    save: rt.save,
    cosTab: rt.cosTab,
    coinsEl: $('cosCoins'),
    eqEl: $('cosEquippedSummary'),
    tabsEl: $('cosTabs'),
    gridEl: $('cosmeticGrid'),
    onBuyCosmetic: buyCosmetic
  });
}

/* ---------- v0.70 리텐션: 오늘의 수련 · 7일 출석 · 막별 별 상자 · 도감 마일스톤 ---------- */
/* 리텐션 핵심 로직(출석·일일수련·막별 별상자·도감 마일스톤)은 modules/retention.js로 분리 */
function upgradeCodexNode(nodeId) {
  const def = rt.codexNodeDef ? rt.codexNodeDef(nodeId) : null;
  if (!def) return false;
  if (!isCodexNodeUnlocked(rt.save, nodeId)) {
    const pre = codexNodePrereq(nodeId);
    rt.toast(pre ? ('선행 비전서 「' + pre.name + '」 Lv ' + pre.reqLv + ' 달성 시 해금됩니다') : '아직 해금되지 않은 비전서입니다');
    return false;
  }
  const lv = rt.codexNodeLv ? rt.codexNodeLv(rt.save, nodeId) : 0;
  const cost = rt.codexNodeCost ? rt.codexNodeCost(lv) : null;
  if (!cost) { rt.toast(def.name + ' 이미 최고 단계입니다'); return false; }
  const sc = codexSchoolOfNode(nodeId);
  const scId = sc ? sc.id : 'flash';
  const ed = CODEX_ESSENCE_DEFS[scId] || CODEX_ESSENCE_DEFS.flash;
  const essMap = ensureCodexEssence(rt.save);
  const needEss = cost.essence || 0;
  if ((rt.save.coins || 0) < cost.coins || (rt.save.ink || 0) < cost.ink || (essMap[scId] || 0) < needEss) {
    rt.toast('재화 부족 (엽전 ' + cost.coins.toLocaleString() + ' · 먹묵 ' + cost.ink + ' · ' + ed.name + ' ' + needEss + ')');
    return false;
  }
  rt.save.coins -= cost.coins;
  rt.save.ink -= cost.ink;
  essMap[scId] = Math.max(0, (essMap[scId] || 0) - needEss);
  rt.save.codexTree = rt.save.codexTree || {};
  rt.save.codexTree[nodeId] = lv + 1;
  rt.persist(); rt.refreshShop(); rt.renderHud();
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  rt.toast('비전서 · ' + def.name + ' Lv ' + (lv + 1) + ' 연마 완료!');
  rt.telemetry.event('codex_upgrade', { id: nodeId, lv: lv + 1, coins: cost.coins, ink: cost.ink });
  return true;
}
function buyEnergyPack() {
  if (!rt.buyEnergyWithCoins) return false;
  const res = rt.buyEnergyWithCoins(rt.save, Date.now(), rt.todayKey ? rt.todayKey() : '');
  if (!res.ok) {
    rt.toast(res.reason === 'limit' ? '오늘 기력 구매 횟수(2회)를 모두 사용했습니다.' : ('엽전이 부족합니다 (필요 ' + res.cost + '엽전)'));
    return false;
  }
  rt.persist(); rt.refreshShop(); rt.renderHud();
  if (rt.syncLobbyStatus) rt.syncLobbyStatus();
  if (rt.audio && rt.audio.uiClick) rt.audio.uiClick(true);
  rt.toast('기력 +' + res.gain + ' 보충 완료! (-' + res.cost.toLocaleString() + '엽전)');
  rt.telemetry.event('energy_buy', { cost: res.cost, gain: res.gain, bought: res.bought, cur: res.cur });
  return true;
}
function upgradeSamsaraSinkItem(id) {
  if (!rt.upgradeSamsaraSink) return false;
  const res = rt.upgradeSamsaraSink(rt.save, id);
  if (!res.ok) {
    if (res.reason === 'locked') rt.toast('16장 돌파(윤회 진입) 시 해금됩니다');
    else if (res.reason === 'max_level') rt.toast('이미 무극 연성 최고 단계입니다');
    else rt.toast('윤회 연성 재화가 부족합니다');
    return false;
  }
  rt.persist(); rt.refreshShop(); rt.renderHud();
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  rt.toast('윤회 화로 · 무극 연성 Lv.' + res.lv + ' 달성!');
  rt.telemetry.event('samsara_sink_up', { id: id, lv: res.lv });
  return true;
}
function smeltSamsaraMatItem(id, count) {
  if (!rt.smeltSamsaraMat) return false;
  const dk = rt.todayKey ? rt.todayKey() : '';
  const res = rt.smeltSamsaraMat(rt.save, id, count || 1, dk);
  if (!res.ok) {
    if (res.reason === 'locked') rt.toast('16장 돌파(윤회 진입) 시 해금됩니다');
    else if (res.reason === 'limit') rt.toast('오늘 주조 한도(' + res.dailyCap + '회)를 모두 사용했습니다');
    else rt.toast('엽전이 부족합니다 (필요 ' + (res.cost || 20000).toLocaleString() + '엽전)');
    return false;
  }
  rt.persist(); rt.refreshShop(); rt.renderHud();
  if (rt.audio && rt.audio.uiClick) rt.audio.uiClick(true);
  const bTag = res.batches > 1 ? (' (×' + res.batches + ')') : '';
  rt.toast('윤회 주조 · ' + res.matName + ' +' + res.gain + bTag + ' 정련 완료!');
  rt.telemetry.event('samsara_smelt', { id: id, gain: res.gain, cost: res.cost, batches: res.batches });
  return true;
}
  return { buyCosmetic, buyEnergyPack, buyRelic, buySword, engraveRelicItem, equipCosmetic, equipSword, renderCosmeticOverlay, renderShopTab, smeltSamsaraMatItem, toggleRelic, upgradeCodexNode, upgradeSamsaraSinkItem };
}
