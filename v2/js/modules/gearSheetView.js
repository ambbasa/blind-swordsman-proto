/* v2/js/modules/gearSheetView.js — 심안: 묵검 v465 성장 3안(좌측 세로 레일 + 우측 이미지 아이콘 카드 그리드) */

import { STAT_DEFS, SWORDS, RELICS, swordForgeLv, relicSlots, todayKey } from '../meta.js';
import { statUpgradeCost, statMaxLvFor, statTotalSpent, forgeCostOf } from './economy.js';
import { getSwordSvg, getRelicSvg } from './itemArt.js';
import { getEnergyShopOffer, ENERGY_REGEN_MS } from './energySystem.js?v=v592';
import { relicEngraveLv, relicEngraveCost } from './dailyDungeon.js?v=v592';
import { SAMSARA_SINK_DEFS, SAMSARA_SMELT_DEFS, isSamsaraSinkUnlocked, samsaraSinkLv, samsaraSinkCost, canUpgradeSamsaraSink, formatSinkCostLabel, getInkShopOffer, getSamsaraSmeltOffer } from './samsaraSink.js?v=v592';

let _rail = 'stat';
let _selIdx = 0;

const STAT_ART = Object.freeze({
  atk: 'ico_stat_atk.webp',
  hp: 'ico_stat_hp.webp',
  gap: 'ico_stat_gap.webp',
  poise: 'ico_stat_poise.webp',
  coin: 'ico_stat_coin.webp'
});

function imgArt(file) {
  return '<img class="g3-art-img" src="assets/ui/' + file + '?v=v592" alt="" width="44" height="44" decoding="async">';
}

function statRowsOf(save, cfg, statUnlocked) {
  const coins = save.coins || 0;
  return STAT_DEFS.map((d) => {
    const lv = save[d.key] || 0;
    const effMax = statMaxLvFor(d, save, cfg);
    const open = statUnlocked ? statUnlocked(d) : true;
    const max = lv >= effMax;
    const cost = statUpgradeCost(lv, cfg);
    const curV = d.unit === '%' ? ('+' + Math.round(lv * d.step * 100) + '%') : (d.id === 'hp' ? String((cfg.hpBase || 150) + lv * d.step) : String(lv));
    const nxtV = d.unit === '%' ? ('+' + Math.round((lv + 1) * d.step * 100) + '%') : (d.id === 'hp' ? String((cfg.hpBase || 150) + (lv + 1) * d.step) : String(lv + 1));
    return {
      id: d.id,
      art: imgArt(STAT_ART[d.id] || 'ico_stat_atk.webp'),
      shortName: d.name,
      badge: 'Lv.' + lv,
      title: d.name + ' Lv.' + lv + '/' + effMax,
      sub: max ? ('최대 (' + curV + ')') : (!open ? (d.unlock + '장 해금') : (curV + ' → ' + nxtV + ' · ' + cost.toLocaleString() + '엽전')),
      tag: max ? '최대' : (!open ? '잠김' : cost.toLocaleString()),
      locked: !open,
      can: open && !max && coins >= cost,
      act: 'buy-stat',
      btnLbl: max ? '최대' : (!open ? '잠김' : '단련')
    };
  });
}

function swordRowsOf(save, swordBlueprint) {
  const coins = save.coins || 0, ink = save.ink || 0, steel = save.steel || 0;
  return SWORDS.map((s) => {
    const owned = !!(save.swords && save.swords.owned && save.swords.owned[s.id]);
    const eq = !!(save.swords && save.swords.equipped === s.id);
    const open = swordBlueprint ? swordBlueprint(s.unlock) : true;
    const flv = swordForgeLv(save, s.id);
    const fc = owned ? forgeCostOf(flv) : null;
    const art = getSwordSvg(s.id);
    if (!owned) {
      return {
        id: s.id, art, shortName: s.name,
        badge: open ? '미보유' : (s.unlock + '장'),
        title: s.name, sub: open ? s.desc : (s.unlock + '장 첫 클리어 해금'),
        tag: open ? s.price.toLocaleString() : '잠김',
        locked: !open,
        can: open && coins >= s.price, act: 'buy-sword', btnLbl: open ? '제작' : '잠김'
      };
    }
    const costTxt = fc ? (fc.coins.toLocaleString() + '엽전·먹묵' + fc.ink + (fc.steel ? '·백련철' + fc.steel : '')) : '초월 극(10단)';
    const canF = !!(fc && coins >= fc.coins && ink >= fc.ink && steel >= (fc.steel || 0));
    return {
      id: s.id, art, shortName: s.name,
      badge: eq ? '장착' : (flv > 0 ? '+' + flv : '보유'),
      equipped: eq,
      title: s.name + (flv >= 6 ? ' 초월+' + flv : (flv > 0 ? ' +' + flv : '')) + (eq ? ' (장착)' : ''),
      sub: costTxt,
      tag: fc ? ((fc.transcend ? '초월+' : '+') + (flv + 1)) : '극',
      can: canF,
      act: fc ? 'forge-sword' : '',
      secAct: eq ? '' : 'equip-sword',
      secLbl: eq ? '' : '장착',
      btnLbl: fc ? ((fc.transcend ? '초월 +' : '벼림 +') + (flv + 1)) : '최대'
    };
  });
}

function relicRowsOf(save, swordBlueprint) {
  const coins = save.coins || 0, jade = save.jade || 0;
  const eqList = (save.relics && Array.isArray(save.relics.equipped)) ? save.relics.equipped : [];
  const slots = relicSlots(save);
  return RELICS.map((r) => {
    const owned = !!(save.relics && save.relics.owned && save.relics.owned[r.id]);
    const eq = eqList.indexOf(r.id) >= 0;
    const open = !r.unlock || (swordBlueprint ? swordBlueprint(r.unlock) : true);
    const art = getRelicSvg(r.id);
    if (!owned) {
      return {
        id: r.id, art, shortName: r.name,
        badge: open ? '미보유' : (r.unlock + '장'),
        title: r.name, sub: open ? r.desc : (r.unlock + '장 해금'),
        tag: open ? r.price.toLocaleString() : '잠김',
        locked: !open,
        can: open && coins >= r.price, act: 'buy-relic', btnLbl: open ? '구매' : '잠김'
      };
    }
    const elv = relicEngraveLv(save, r.id);
    const ec = relicEngraveCost(elv);
    const canE = !!(ec && jade >= ec.jade && coins >= ec.coins);
    return {
      id: r.id, art, shortName: r.name,
      badge: eq ? '장착' : (elv > 0 ? '각인+' + elv : '보유'),
      equipped: eq,
      title: r.name + (elv > 0 ? ' 각인+' + elv : '') + (eq ? ' (장착 ' + eqList.length + '/' + slots + ')' : ''),
      sub: ec ? ('각인 +' + (elv + 1) + ': 영옥' + ec.jade + '·' + ec.coins.toLocaleString() + '엽전 (일섬 +' + ((elv + 1) * 3) + '%)') : '각인 극(5단)',
      tag: ec ? ('영옥' + ec.jade) : '극',
      can: canE,
      act: ec ? 'engrave-relic' : '',
      secAct: 'equip-relic',
      secLbl: eq ? '해제' : '장착',
      btnLbl: ec ? ('각인 +' + (elv + 1)) : '최대'
    };
  });
}

function supplyRowsOf(save) {
  const coins = save.coins || 0;
  const dk = todayKey();
  const en = getEnergyShopOffer(save, Date.now(), dk);
  const inkOff = getInkShopOffer(save, 1, dk);
  const regenMin = Math.round(ENERGY_REGEN_MS / 60000);
  const hasBless = !!save.runBlessing;
  return [
    {
      id: 'energy', art: imgArt('ico_supply_energy.webp'), shortName: '기력 보충',
      badge: en.bought + '/' + en.maxDaily,
      title: '기력 +' + en.gain + ' 보충 (' + en.bought + '/' + en.maxDaily + ')',
      sub: '현재 ' + en.cur + '/' + en.max + ' · ' + regenMin + '분당 +1 자동 회복',
      tag: en.reason === 'limit' ? '완료' : en.cost.toLocaleString(),
      can: en.canBuy, act: 'buy-energy', btnLbl: en.reason === 'limit' ? '오늘 완료' : '보충'
    },
    {
      id: 'ink', art: imgArt('ico_supply_ink.webp'), shortName: '먹묵 교환',
      badge: inkOff.usedToday + '/' + inkOff.dailyCap,
      title: '먹묵 +5 교환 (오늘 ' + inkOff.usedToday + '/' + inkOff.dailyCap + ')',
      sub: '보유 ' + (save.ink || 0).toLocaleString() + ' · 일일 ' + inkOff.dailyCap + '회 상한 (무구·비전서 재료)',
      tag: inkOff.reason === 'limit' ? '완료' : '350',
      can: inkOff.canBuy, act: 'buy-ink', btnLbl: inkOff.reason === 'limit' ? '오늘 완료' : '교환'
    },
    {
      id: 'bless', art: imgArt('ico_supply_bless.webp'), shortName: '출정 축복',
      badge: hasBless ? '준비됨' : '1판',
      equipped: hasBless,
      title: '출정 축복' + (hasBless ? ' (준비됨)' : ''),
      sub: '다음 판 리롤 +2 · 시작 참 게이지 50%',
      tag: hasBless ? '준비됨' : '250', can: !hasBless && coins >= 250, act: 'buy-bless', btnLbl: hasBless ? '준비됨' : '구매'
    }
  ];
}

function samsaraRowsOf(save) {
  const open = isSamsaraSinkUnlocked(save);
  const coins = save.coins || 0;
  const rows = SAMSARA_SINK_DEFS.map((d) => {
    const lv = samsaraSinkLv(save, d.id);
    const cost = samsaraSinkCost(d.id, lv);
    const max = !cost;
    const chk = open && !max ? canUpgradeSamsaraSink(save, d.id) : { ok: false };
    return {
      id: d.id, art: imgArt(d.ico), shortName: d.shortName,
      badge: open ? ('Lv.' + lv) : '16장',
      title: d.name + ' Lv.' + lv + '/' + d.maxLv,
      sub: !open ? '16장 돌파(윤회 진입) 시 해금' : (max ? ('최대 (' + d.effectText(lv) + ')') : (d.effectText(lv) + ' → ' + d.effectText(lv + 1) + ' · ' + formatSinkCostLabel(cost))),
      tag: !open ? '잠김' : (max ? '최대' : (cost.coins.toLocaleString())),
      locked: !open, can: !!chk.ok,
      act: open && !max ? 'upgrade-samsara' : '',
      btnLbl: !open ? '잠김' : (max ? '최대' : '연성')
    };
  });
  const dk = todayKey();
  SAMSARA_SMELT_DEFS.forEach((sm) => {
    const have = save[sm.matKey] || 0;
    const off1 = getSamsaraSmeltOffer(save, sm.id, 1, dk);
    const off5 = getSamsaraSmeltOffer(save, sm.id, 5, dk);
    const atCap = open && off1.reason === 'limit';
    rows.push({
      id: sm.id, art: imgArt(sm.ico), shortName: sm.shortName,
      badge: open ? (off1.usedToday + '/' + off1.dailyCap) : '16장',
      title: sm.name + ' (보유 ' + have.toLocaleString() + ' · 오늘 ' + off1.usedToday + '/' + off1.dailyCap + ')',
      sub: !open ? '16장 돌파(윤회 진입) 시 해금' : (atCap ? '오늘 주조 한도를 모두 사용했습니다' : (sm.desc + ' · 1회 ' + sm.coins.toLocaleString() + '엽전')),
      tag: !open ? '잠김' : (atCap ? '완료' : sm.coins.toLocaleString()),
      locked: !open, can: open && off1.ok,
      act: open ? 'smelt-samsara' : '',
      btnLbl: !open ? '잠김' : (atCap ? '오늘 완료' : '주조'),
      secAct: (open && off5.ok && off5.batches > 1) ? 'smelt-samsara-batch' : '',
      secLbl: (open && off5.ok && off5.batches > 1) ? ('×' + off5.batches + ' 일괄') : ''
    });
  });
  return rows;
}

export function renderGearSheetHtml(opts) {
  const { save, cfg, statUnlocked, swordBlueprint } = opts;
  const rails = [
    { id: 'stat', name: '단련', ico: 'ico_rail_train.webp' },
    { id: 'sword', name: '무구', ico: 'ico_rail_sword.webp' },
    { id: 'relic', name: '유물', ico: 'ico_rail_relic.webp' },
    { id: 'supply', name: '보충', ico: 'ico_rail_supply.webp' },
    { id: 'samsara', name: '윤회', ico: 'ico_stat_gap.webp' }
  ];
  const rows = _rail === 'sword' ? swordRowsOf(save, swordBlueprint)
    : (_rail === 'relic' ? relicRowsOf(save, swordBlueprint)
      : (_rail === 'supply' ? supplyRowsOf(save)
        : (_rail === 'samsara' ? samsaraRowsOf(save) : statRowsOf(save, cfg || {}, statUnlocked))));
  if (_selIdx >= rows.length) _selIdx = 0;
  const cur = rows[_selIdx] || rows[0];
  const spent = _rail === 'stat' ? statTotalSpent(save, cfg || {}) : 0;

  const railHtml = rails.map((r) =>
    '<button type="button" class="g3-rbtn' + (_rail === r.id ? ' on' : '') + '" data-gact="rail" data-gid="' + r.id + '">' +
      '<img class="ui-ico ui-ico-lg" src="assets/ui/' + r.ico + '?v=v592" alt="" width="24" height="24"><span>' + r.name + '</span></button>'
  ).join('');

  const gridHtml = rows.map((r, i) =>
    '<button type="button" class="g3-card' + (_selIdx === i ? ' sel' : '') + (r.equipped ? ' eq' : '') + (r.locked ? ' lock' : '') + '" data-gact="sel" data-gid="' + i + '" aria-label="' + r.title + '">' +
      '<span class="g3-card-badge' + (r.equipped ? ' eq' : '') + '">' + r.badge + '</span>' +
      '<div class="g3-card-art">' + r.art + '</div>' +
      '<b class="g3-card-name">' + r.shortName + '</b>' +
      '<span class="g3-card-tag' + (r.can ? ' can' : '') + '">' + r.tag + '</span></button>'
  ).join('');

  const resetHtml = (_rail === 'stat' && spent > 0)
    ? '<button type="button" class="btn mini g3-reset-btn" data-gact="reset-stats">초기화 (+' + spent.toLocaleString() + '엽전)</button>'
    : '';

  const secBtn = (cur && cur.secAct)
    ? '<button type="button" class="btn mini g3-sec-btn" data-gact="' + cur.secAct + '" data-gid="' + cur.id + '">' + cur.secLbl + '</button>'
    : '';
  const mainBtn = (cur && cur.act)
    ? '<button type="button" class="btn primary g3-main-btn" data-gact="' + cur.act + '" data-gid="' + cur.id + '"' + (cur.can ? '' : ' disabled') + '>' + cur.btnLbl + '</button>'
    : '<span class="g3-done-tag">' + (cur ? cur.btnLbl : '') + '</span>';

  return '<div class="g3-layout">' +
    '<nav class="g3-rail" aria-label="성장 분류">' + railHtml + '</nav>' +
    '<div class="g3-pane">' +
      '<div class="g3-list"><div class="g3-grid">' + gridHtml + '</div>' + resetHtml + '</div>' +
      '<div class="g3-dock">' +
        '<div class="g3-dock-ico">' + (cur ? cur.art : '') + '</div>' +
        '<div class="g3-dock-txt"><b>' + (cur ? cur.title : '') + '</b><small>' + (cur ? cur.sub : '') + '</small></div>' +
        '<div class="g3-dock-btns">' + secBtn + mainBtn + '</div></div>' +
    '</div></div>';
}

export function bindGearSheetEvents(container, handlers) {
  if (!container) return;
  Array.prototype.forEach.call(container.querySelectorAll('button[data-gact]'), function (b) {
    b.addEventListener('click', function () {
      const act = b.getAttribute('data-gact'), id = b.getAttribute('data-gid');
      if (act === 'rail') { _rail = id || 'stat'; _selIdx = 0; if (handlers.onRerender) handlers.onRerender(); }
      else if (act === 'sel') { _selIdx = Number(id) || 0; if (handlers.onRerender) handlers.onRerender(); }
      else if (act === 'buy-stat' && handlers.onBuyStat) handlers.onBuyStat(id);
      else if (act === 'reset-stats' && handlers.onResetStats) handlers.onResetStats();
      else if (act === 'buy-sword' && handlers.onBuySword) handlers.onBuySword(id);
      else if (act === 'equip-sword' && handlers.onEquipSword) handlers.onEquipSword(id);
      else if (act === 'forge-sword' && handlers.onForgeSword) handlers.onForgeSword(id);
      else if (act === 'buy-relic' && handlers.onBuyRelic) handlers.onBuyRelic(id);
      else if (act === 'equip-relic' && handlers.onToggleRelic) handlers.onToggleRelic(id);
      else if (act === 'engrave-relic' && handlers.onEngraveRelic) handlers.onEngraveRelic(id);
      else if (act === 'buy-energy' && handlers.onBuyEnergy) handlers.onBuyEnergy();
      else if (act === 'buy-ink' && handlers.onBuyInk) handlers.onBuyInk();
      else if (act === 'buy-bless' && handlers.onBuyBless) handlers.onBuyBless();
      else if (act === 'upgrade-samsara' && handlers.onUpgradeSamsara) handlers.onUpgradeSamsara(id);
      else if (act === 'smelt-samsara' && handlers.onSmeltSamsara) handlers.onSmeltSamsara(id, 1);
      else if (act === 'smelt-samsara-batch' && handlers.onSmeltSamsara) handlers.onSmeltSamsara(id, 5);
    });
  });
}
