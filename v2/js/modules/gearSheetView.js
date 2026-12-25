import { STAT_DEFS, SWORDS, RELICS, swordForgeLv, relicSlots, todayKey } from '../meta.js';
import { statUpgradeCost, statMaxLvFor, statTotalSpent, forgeCostOf, computeCombatPower, stageRecommendedPower } from './economy.js';
import { getSwordSvg, getRelicSvg } from './itemArt.js';
import { getEnergyShopOffer, ENERGY_REGEN_MS } from './energySystem.js?v=v615';
import { relicEngraveLv, relicEngraveCost } from './dailyDungeon.js?v=v615';
import { SAMSARA_SINK_DEFS, SAMSARA_SMELT_DEFS, isSamsaraSinkUnlocked, samsaraSinkLv, samsaraSinkCost, canUpgradeSamsaraSink, formatSinkCostLabel, getInkShopOffer, getSamsaraSmeltOffer } from './samsaraSink.js?v=v615';

let _rail = 'stat';
let _lastPower = null;
let _lastPowerDelta = 0;

const STAT_ART = Object.freeze({
  atk: 'ico_stat_atk.webp',
  hp: 'ico_stat_hp.webp',
  gap: 'ico_stat_gap.webp',
  poise: 'ico_stat_poise.webp',
  coin: 'ico_stat_coin.webp'
});

function imgArt(file) {
  return '<img class="g4-art-img" src="assets/ui/' + file + '?v=v615" alt="" width="44" height="44" decoding="async">';
}

function activeBuyMul() {
  const m = (typeof window !== 'undefined' && window._simanBuyMul) ? (window._simanBuyMul | 0) : 1;
  return (m === 5 || m >= 50) ? m : 1;
}

function fmtStatVal(d, lv, cfg) {
  if (d.unit === '%') return '+' + Math.round(lv * d.step * 100) + '%';
  if (d.id === 'hp') return String((cfg.hpBase || 150) + lv * d.step);
  return String(lv);
}

export function trackCombatPowerDelta(curPower) {
  const pw = Number(curPower) || 0;
  if (_lastPower === null) {
    _lastPower = pw;
    _lastPowerDelta = 0;
  } else if (pw !== _lastPower) {
    _lastPowerDelta = pw - _lastPower;
    _lastPower = pw;
  }
  return { power: pw, delta: _lastPowerDelta };
}

export function resetCombatPowerTracker() {
  _lastPower = null;
  _lastPowerDelta = 0;
}

function statRowsOf(save, cfg, statUnlocked) {
  const coins = save.coins || 0;
  const mul = activeBuyMul();
  return STAT_DEFS.map((d) => {
    const lv = save[d.key] || 0;
    const effMax = statMaxLvFor(d, save, cfg);
    const open = statUnlocked ? statUnlocked(d) : true;
    const max = lv >= effMax;
    const c1 = statUpgradeCost(lv, cfg);
    let stepN = 0;
    let totalC = 0;
    if (open && !max) {
      const capN = mul >= 50 ? (effMax - lv) : Math.min(mul, effMax - lv);
      let rem = coins;
      for (let k = 0; k < capN; k++) {
        const ck = statUpgradeCost(lv + k, cfg);
        if (rem >= ck) { rem -= ck; totalC += ck; stepN++; } else break;
      }
    }
    const dispStep = stepN > 0 ? stepN : 1;
    const dispCost = stepN > 0 ? totalC : c1;
    const curV = fmtStatVal(d, lv, cfg);
    const nxtV = fmtStatVal(d, Math.min(effMax, lv + dispStep), cfg);
    const can = open && !max && coins >= c1;
    const btnLbl = max ? '최대' : (!open ? '잠김' : (!can ? '부족' : (stepN > 1 ? ('단련 ×' + stepN) : '단련')));
    return {
      id: d.id,
      art: imgArt(STAT_ART[d.id] || 'ico_stat_atk.webp'),
      name: d.name,
      badge: 'Lv.' + lv + '/' + effMax,
      delta: max ? ('최대 ' + curV) : (!open ? (d.unlock + '장 해금') : (curV + ' → ' + nxtV)),
      costTxt: max ? '' : (!open ? '' : (dispCost.toLocaleString() + '엽전' + (can ? '' : ' · 부족'))),
      locked: !open,
      maxed: max,
      can,
      act: 'buy-stat',
      btnLbl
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
      const canBuy = open && coins >= s.price;
      return {
        id: s.id, art, name: s.name,
        badge: open ? '미보유' : (s.unlock + '장 해금'),
        delta: open ? s.desc : (s.unlock + '장 첫 클리어 해금'),
        costTxt: open ? (s.price.toLocaleString() + '엽전' + (canBuy ? '' : ' · 부족')) : '',
        locked: !open,
        can: canBuy,
        act: 'buy-sword',
        btnLbl: open ? (canBuy ? '제작' : '부족') : '잠김'
      };
    }
    const costTxt = fc ? (fc.coins.toLocaleString() + '엽전 · 먹묵 ' + fc.ink + (fc.steel ? (' · 백련철 ' + fc.steel) : '')) : '초월 극(10단)';
    const canF = !!(fc && coins >= fc.coins && ink >= fc.ink && steel >= (fc.steel || 0));
    return {
      id: s.id, art, name: s.name,
      badge: eq ? ('장착 · +' + flv) : (flv > 0 ? ('+' + flv) : '보유'),
      equipped: eq,
      delta: s.desc,
      costTxt,
      can: canF,
      act: fc ? 'forge-sword' : '',
      btnLbl: fc ? (canF ? (fc.transcend ? ('초월 +' + (flv + 1)) : ('벼림 +' + (flv + 1))) : '부족') : '최대',
      secAct: eq ? '' : 'equip-sword',
      secLbl: eq ? '' : '장착'
    };
  });
}

function relicRowsOf(save, swordBlueprint) {
  const coins = save.coins || 0, jade = save.jade || 0;
  const maxSlots = relicSlots(save);
  const eqList = (save.relics && save.relics.equipped) || [];
  return RELICS.map((r) => {
    const owned = !!(save.relics && save.relics.owned && save.relics.owned[r.id]);
    const eq = eqList.indexOf(r.id) >= 0;
    const open = swordBlueprint ? swordBlueprint(r.unlock) : true;
    const elv = relicEngraveLv(save, r.id);
    const ec = owned ? relicEngraveCost(elv) : null;
    const art = getRelicSvg(r.id);
    if (!owned) {
      const canBuy = open && coins >= r.price;
      return {
        id: r.id, art, name: r.name,
        badge: open ? ('장착칸 ' + eqList.length + '/' + maxSlots) : (r.unlock + '장 해금'),
        delta: open ? r.desc : (r.unlock + '장 해금'),
        costTxt: open ? (r.price.toLocaleString() + '엽전' + (canBuy ? '' : ' · 부족')) : '',
        locked: !open,
        can: canBuy,
        act: 'buy-relic',
        btnLbl: open ? (canBuy ? '제작' : '부족') : '잠김'
      };
    }
    const canE = !!(ec && coins >= ec.coins && jade >= ec.jade);
    return {
      id: r.id, art, name: r.name,
      badge: eq ? ('장착' + (elv > 0 ? ' · 각인+' + elv : '')) : (elv > 0 ? '각인+' + elv : '보유'),
      equipped: eq,
      delta: r.desc + ' (장착칸 ' + eqList.length + '/' + maxSlots + ')',
      costTxt: ec ? (ec.coins.toLocaleString() + '엽전 · 영옥 ' + ec.jade) : '각인 극(5단)',
      can: canE,
      act: ec ? 'engrave-relic' : '',
      btnLbl: ec ? (canE ? ('각인 +' + (elv + 1)) : '부족') : '최대',
      secAct: 'equip-relic',
      secLbl: eq ? '해제' : '장착'
    };
  });
}

export function supplyRowsOf(save) {
  const coins = save.coins || 0;
  const dk = todayKey();
  const offer = getEnergyShopOffer(save, Date.now(), dk);
  const energyAtLimit = offer.reason === 'limit';
  const inkOff = getInkShopOffer(save, 1, dk);
  const inkAtCap = inkOff.reason === 'limit' || inkOff.remDaily <= 0;
  const blessCost = 250;
  const blessOn = !!save.runBlessing;
  const regenMin = Math.round(ENERGY_REGEN_MS / 60000);
  return [
    {
      id: 'energy', art: imgArt('ico_supply_energy.webp'), name: '기력 충전',
      badge: '오늘 ' + offer.bought + '/' + offer.maxDaily,
      delta: '기력 +' + offer.gain + ' 즉시 충전 (' + regenMin + '분마다 1 자동 회복)',
      costTxt: energyAtLimit ? '오늘 한도 완료' : (offer.cost.toLocaleString() + '엽전'),
      can: !!offer.canBuy,
      act: energyAtLimit ? '' : 'buy-energy',
      btnLbl: energyAtLimit ? '완료' : (offer.canBuy ? '충전' : '부족')
    },
    {
      id: 'ink', art: imgArt('ico_supply_ink.webp'), name: '먹묵 보충',
      badge: inkAtCap ? '완료' : ('+' + inkOff.gain + ' 먹묵'),
      delta: '무구 벼림·비전서 연마용 먹묵 (' + inkOff.usedToday + '/' + inkOff.dailyCap + ')',
      costTxt: inkAtCap ? '오늘 한도 완료' : (inkOff.cost.toLocaleString() + '엽전'),
      can: !!inkOff.canBuy,
      act: inkAtCap ? '' : 'buy-ink',
      btnLbl: inkAtCap ? '완료' : (inkOff.canBuy ? '구매' : '부족')
    },
    {
      id: 'bless', art: imgArt('ico_supply_bless.webp'), name: '출정 축복',
      badge: blessOn ? '적용 중' : '1판 한정',
      delta: '다음 판 시작 시 리롤 +2 · 시작 참 50%',
      costTxt: blessOn ? '다음 판 발동 대기' : (blessCost + '엽전'),
      equipped: blessOn,
      can: !blessOn && coins >= blessCost,
      act: blessOn ? '' : 'buy-bless',
      btnLbl: blessOn ? '적용 중' : (coins >= blessCost ? '축복' : '부족')
    }
  ];
}

function samsaraRowsOf(save) {
  const open = isSamsaraSinkUnlocked(save);
  const rows = SAMSARA_SINK_DEFS.map((d) => {
    const lv = samsaraSinkLv(save, d.id);
    const cost = samsaraSinkCost(d.id, lv);
    const max = !cost;
    const chk = open && !max ? canUpgradeSamsaraSink(save, d.id) : { ok: false };
    return {
      id: d.id, art: imgArt(d.ico), name: d.name,
      badge: open ? ('Lv.' + lv + '/' + d.maxLv) : '잠김',
      delta: !open ? ('최대 ' + d.effectText(d.maxLv)) : (max ? ('최대 ' + d.effectText(lv)) : (d.effectText(lv) + ' → ' + d.effectText(lv + 1))),
      costTxt: !open || max ? '' : formatSinkCostLabel(cost),
      locked: !open,
      can: !!chk.ok,
      act: open && !max ? 'upgrade-samsara' : '',
      btnLbl: !open ? '잠김' : (max ? '최대' : (chk.ok ? '연성' : '부족'))
    };
  });
  const dk = todayKey();
  SAMSARA_SMELT_DEFS.forEach((sm) => {
    const have = save[sm.matKey] || 0;
    const off1 = getSamsaraSmeltOffer(save, sm.id, 1, dk);
    const off5 = getSamsaraSmeltOffer(save, sm.id, 5, dk);
    const atCap = open && off1.reason === 'limit';
    rows.push({
      id: sm.id, art: imgArt(sm.ico), name: sm.name,
      badge: open ? ('보유 ' + have.toLocaleString() + ' · ' + off1.usedToday + '/' + off1.dailyCap) : '잠김',
      delta: !open ? sm.desc : (atCap ? '오늘 주조 한도 완료' : sm.desc),
      costTxt: !open || atCap ? '' : (sm.coins.toLocaleString() + '엽전'),
      locked: !open,
      can: open && off1.ok,
      act: open ? 'smelt-samsara' : '',
      btnLbl: !open ? '잠김' : (atCap ? '완료' : (off1.ok ? '주조' : '부족')),
      secAct: (open && off5.ok && off5.batches > 1) ? 'smelt-samsara-batch' : '',
      secLbl: (open && off5.ok && off5.batches > 1) ? ('×' + off5.batches + ' 일괄') : ''
    });
  });
  return rows;
}

export function getActiveGearRail() {
  return _rail;
}

export function setActiveGearRail(rail) {
  _rail = rail || 'stat';
}

export function renderGearSheetHtml(opts) {
  const { save, cfg, statUnlocked, swordBlueprint, curStage } = opts;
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
  const spent = _rail === 'stat' ? statTotalSpent(save, cfg || {}) : 0;

  if (typeof document !== 'undefined') {
    const shopOv = document.getElementById('ov-shop');
    if (shopOv) shopOv.dataset.subtab = _rail;
    const headReset = document.getElementById('btnShopHeadReset');
    if (headReset) {
      headReset.hidden = !(_rail === 'stat' && spent > 0);
      headReset.title = spent > 0 ? ('환불 ' + spent.toLocaleString() + '엽전') : '';
    }
  }

  const tabsHtml = rails.map((r) =>
    '<button type="button" class="g4-tab-btn' + (_rail === r.id ? ' on' : '') + '" data-gact="rail" data-gid="' + r.id + '">' +
      '<img class="ui-ico" src="assets/ui/' + r.ico + '?v=v615" alt="" width="18" height="18"><span>' + r.name + '</span></button>'
  ).join('');

  const myPw = computeCombatPower(save);
  const pwState = trackCombatPowerDelta(myPw);
  const stageNo = curStage || (save && save.stage) || 1;
  const recPw = stageRecommendedPower(stageNo);
  const ratio = myPw / Math.max(1, recPw);
  const tierCls = ratio >= 1.05 ? 'ok' : (ratio >= 0.85 ? 'warn' : 'hard');
  const tierTag = ratio >= 1.05 ? '여유' : (ratio >= 0.85 ? '적정' : '도전');
  const deltaHtml = pwState.delta > 0
    ? '<span class="g5-pw-delta" data-pw-delta="' + pwState.delta + '">+' + pwState.delta.toLocaleString() + '</span>'
    : '';

  const powerBarHtml =
    '<div class="g5-power-bar" id="g5PowerBar" data-power="' + myPw + '">' +
      '<div class="g5-pw-main">' +
        '<span class="g5-pw-lbl">내 전투력</span>' +
        '<b class="g5-pw-val">' + myPw.toLocaleString() + '</b>' +
        deltaHtml +
      '</div>' +
      '<div class="g5-pw-meta">' +
        '<span class="g5-pw-rec">' + stageNo + '장 권장 ' + recPw.toLocaleString() + '</span>' +
        '<span class="pw-badge ' + tierCls + '">' + tierTag + '</span>' +
      '</div>' +
    '</div>';

  const curMul = activeBuyMul();
  const mulHtml = _rail === 'stat'
    ? ('<div class="g4-mul-bar g5-mul-sticky" role="group" aria-label="강화 배율">' +
        '<span class="g4-mul-lbl">단련 배수</span>' +
        '<div class="g4-mul-btns">' +
          '<button type="button" class="g4-mul-btn' + (curMul === 1 ? ' on' : '') + '" data-gact="mul" data-gid="1">×1</button>' +
          '<button type="button" class="g4-mul-btn' + (curMul === 5 ? ' on' : '') + '" data-gact="mul" data-gid="5">×5</button>' +
          '<button type="button" class="g4-mul-btn' + (curMul >= 50 ? ' on' : '') + '" data-gact="mul" data-gid="99">MAX</button>' +
        '</div></div>')
    : '';

  const listHtml = rows.map((r) => {
    const secBtn = r.secAct
      ? '<button type="button" class="btn mini g4-sec-btn" data-gact="' + r.secAct + '" data-gid="' + r.id + '">' + r.secLbl + '</button>'
      : '';
    const priBtn = '<button type="button" class="btn mini' + (r.can ? ' primary' : '') + ' g4-pri-btn" data-gact="' + r.act + '" data-gid="' + r.id + '"' + ((!r.act || !r.can) ? ' disabled' : '') + '>' + r.btnLbl + '</button>';
    const rowCan = !!(r.act && r.can);
    return '<div class="g4-row' + (r.equipped ? ' eq' : '') + (r.locked ? ' lock' : '') + (rowCan ? ' is-afford' : ' is-dim') + '"' + (rowCan ? (' data-row-act="' + r.act + '" data-row-id="' + r.id + '"') : '') + '>' +
      '<div class="g4-row-art">' + r.art + '</div>' +
      '<div class="g4-row-info">' +
        '<div class="g4-row-top"><b>' + r.name + '</b><span class="g4-badge' + (r.equipped ? ' eq' : '') + '">' + r.badge + '</span></div>' +
        '<div class="g4-row-delta">' + r.delta + '</div>' +
        (r.costTxt ? '<div class="g4-row-cost' + (rowCan ? '' : ' is-lack') + '">' + r.costTxt + '</div>' : '') +
      '</div>' +
      '<div class="g4-row-acts">' + secBtn + priBtn + '</div>' +
    '</div>';
  }).join('');

  const bannerHtml = (_rail === 'samsara' && !isSamsaraSinkUnlocked(save))
    ? '<div class="g6-unlock-banner">16장 돌파(윤회 진입) 시 모든 윤회 연성·주조가 해금됩니다.</div>'
    : '';

  return '<div class="g4-shell g5-shell">' +
    '<div class="g4-tabs-top" role="tablist" aria-label="성장 분류">' + tabsHtml + '</div>' +
    powerBarHtml +
    bannerHtml +
    '<div class="g4-list">' + listHtml + '</div>' +
    mulHtml +
  '</div>';
}

export function bindGearSheetEvents(hostEl, handlers) {
  if (!hostEl) return;
  function dispatch(act, id) {
    if (act === 'rail') { _rail = id; if (handlers.onRerender) handlers.onRerender(); return; }
    if (act === 'mul') {
      const m = parseInt(id, 10) || 1;
      if (typeof window !== 'undefined') window._simanBuyMul = m;
      if (handlers.onRerender) handlers.onRerender();
      return;
    }
    if (act === 'reset-stats' && handlers.onResetStats) handlers.onResetStats();
    else if (act === 'buy-stat' && handlers.onBuyStat) handlers.onBuyStat(id);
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
  }
  Array.prototype.forEach.call(hostEl.querySelectorAll('[data-gact]'), (b) => {
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dispatch(b.getAttribute('data-gact'), b.getAttribute('data-gid'));
    });
  });
  Array.prototype.forEach.call(hostEl.querySelectorAll('[data-row-act]'), (row) => {
    row.addEventListener('click', () => {
      dispatch(row.getAttribute('data-row-act'), row.getAttribute('data-row-id'));
    });
  });
}
