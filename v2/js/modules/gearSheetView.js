/* v2/js/modules/gearSheetView.js — 심안: 묵검 v461 장비 1안(RPG 캐릭터 시트 + 좌우 6슬롯 + 4열 인벤토리) */

import { SWORDS, RELICS, swordOf, swordForgeLv, cloakOf, trailOf, codexTreeBonuses } from '../meta.js';
import { computeCombatPower, stageRecommendedPower, forgeCostOf } from './economy.js';
import { relicEngraveLv, relicEngraveCost } from './dailyDungeon.js?v=v461';
import { getSwordSvg, getRelicSvg } from './itemArt.js';

let _selectedGear = { kind: 'sword', id: '' };

export function renderGearSheetHtml(opts) {
  const { save, curStage, swordBlueprint } = opts;
  const sw = swordOf(save) || SWORDS[0];
  const swLv = swordForgeLv(save, sw.id);
  const eqRelics = (save.relics && Array.isArray(save.relics.equipped)) ? save.relics.equipped : [];
  const r1 = eqRelics[0] ? RELICS.find((x) => x.id === eqRelics[0]) : null;
  const r2 = eqRelics[1] ? RELICS.find((x) => x.id === eqRelics[1]) : null;
  const cloak = cloakOf(save);
  const trail = trailOf(save);
  const codexTot = codexTreeBonuses(save).totalLv;
  const myPw = computeCombatPower(save);
  const recPw = stageRecommendedPower(curStage || 1);

  if (!_selectedGear.id) _selectedGear = { kind: 'sword', id: sw.id };

  const slotBtn = (kind, id, imgHtml, lbl, isSel) =>
    '<button type="button" class="gs-slot' + (isSel ? ' sel' : '') + '" data-gact="pick" data-gkind="' + kind + '" data-gid="' + id + '">' +
      '<span class="gs-slot-ico">' + imgHtml + '</span><small>' + lbl + '</small></button>';

  const leftSlots =
    slotBtn('sword', sw.id, getSwordSvg(sw.id), sw.name.slice(0, 3) + (swLv > 0 ? '+' + swLv : ''), _selectedGear.kind === 'sword' && _selectedGear.id === sw.id) +
    slotBtn('relic', r1 ? r1.id : '', r1 ? getRelicSvg(r1.id) : '<img class="ui-ico" src="assets/ui/ico_jade.webp?v=v461" alt="">', r1 ? (r1.name.slice(0, 3) + (relicEngraveLv(save, r1.id) > 0 ? '+' + relicEngraveLv(save, r1.id) : '')) : '유물 1', _selectedGear.kind === 'relic' && r1 && _selectedGear.id === r1.id) +
    slotBtn('relic', r2 ? r2.id : '', r2 ? getRelicSvg(r2.id) : '<img class="ui-ico" src="assets/ui/ico_jade.webp?v=v461" alt="">', r2 ? (r2.name.slice(0, 3) + (relicEngraveLv(save, r2.id) > 0 ? '+' + relicEngraveLv(save, r2.id) : '')) : '유물 2', _selectedGear.kind === 'relic' && r2 && _selectedGear.id === r2.id);

  const rightSlots =
    '<button type="button" class="gs-slot" data-gact="goto-codex"><span class="gs-slot-ico"><img class="ui-ico ui-ico-lg" src="assets/ui/ico_tab_codex.webp?v=v461" alt=""></span><small>비전 ' + codexTot + '/60</small></button>' +
    '<button type="button" class="gs-slot" data-gact="goto-cosmetic"><span class="gs-slot-ico"><img class="ui-ico ui-ico-lg" src="assets/ui/ico_tab_cosmetic.webp?v=v461" alt=""></span><small>' + ((cloak && cloak.name) ? cloak.name.slice(0, 4) : '도포') + '</small></button>' +
    '<button type="button" class="gs-slot" data-gact="goto-cosmetic"><span class="gs-slot-ico"><img class="ui-ico ui-ico-lg" src="assets/ui/ico_energy.webp?v=v461" alt=""></span><small>' + ((trail && trail.name) ? trail.name.slice(0, 4) : '검기') + '</small></button>';

  /* 보유·해금 무구/유물 4열 인벤토리 그리드 (최대 8칸 즉시 표시) */
  const invCards = [];
  SWORDS.forEach((s) => {
    const owned = !!(save.swords && save.swords.owned && save.swords.owned[s.id]);
    const open = swordBlueprint ? swordBlueprint(s.unlock) : true;
    if (!owned && !open) return;
    const flv = swordForgeLv(save, s.id);
    const eq = save.swords && save.swords.equipped === s.id;
    const sel = _selectedGear.kind === 'sword' && _selectedGear.id === s.id;
    invCards.push(
      '<button type="button" class="gs-inv-item' + (eq ? ' eq' : '') + (sel ? ' sel' : '') + '" data-gact="pick" data-gkind="sword" data-gid="' + s.id + '">' +
        '<span class="gs-inv-ico">' + getSwordSvg(s.id) + '</span><b>' + s.name + '</b><span>' + (owned ? (eq ? '장착+' + flv : '+' + flv) : '제작가능') + '</span></button>'
    );
  });
  RELICS.forEach((r) => {
    const owned = !!(save.relics && save.relics.owned && save.relics.owned[r.id]);
    const open = !r.unlock || (swordBlueprint ? swordBlueprint(r.unlock) : true);
    if (!owned && !open) return;
    const elv = relicEngraveLv(save, r.id);
    const eq = eqRelics.indexOf(r.id) >= 0;
    const sel = _selectedGear.kind === 'relic' && _selectedGear.id === r.id;
    invCards.push(
      '<button type="button" class="gs-inv-item' + (eq ? ' eq' : '') + (sel ? ' sel' : '') + '" data-gact="pick" data-gkind="relic" data-gid="' + r.id + '">' +
        '<span class="gs-inv-ico">' + getRelicSvg(r.id) + '</span><b>' + r.name + '</b><span>' + (owned ? (elv > 0 ? '각인+' + elv : (eq ? '장착' : '보유')) : '구매가능') + '</span></button>'
    );
  });

  /* 선택 아이템 즉시 액션 바 */
  let actTitle = sw.name, actSub = sw.desc, actBtns = '';
  const coins = save.coins || 0, ink = save.ink || 0, steel = save.steel || 0, jade = save.jade || 0;
  if (_selectedGear.kind === 'sword') {
    const t = SWORDS.find((x) => x.id === _selectedGear.id) || sw;
    const owned = !!(save.swords && save.swords.owned && save.swords.owned[t.id]);
    const eq = save.swords && save.swords.equipped === t.id;
    const flv = swordForgeLv(save, t.id);
    const fc = owned ? forgeCostOf(flv) : null;
    actTitle = t.name + (owned ? (flv >= 6 ? ' 초월+' + flv : ' +' + flv) : '');
    if (!owned) {
      actSub = t.price.toLocaleString() + '엽전 제작';
      actBtns = '<button type="button" class="btn mini primary" data-gact="buy-sword" data-gid="' + t.id + '"' + (coins >= t.price ? '' : ' disabled') + '>제작</button>';
    } else {
      actSub = fc ? ((fc.transcend ? '초월 +' : '벼림 +') + (flv + 1) + ': ' + fc.coins.toLocaleString() + '엽전·먹묵' + fc.ink + (fc.steel ? '·백련철' + fc.steel : '')) : '초월 극(10단) 달성';
      if (!eq) actBtns += '<button type="button" class="btn mini" data-gact="equip-sword" data-gid="' + t.id + '">장착</button>';
      if (fc) {
        const ok = coins >= fc.coins && ink >= fc.ink && steel >= (fc.steel || 0);
        actBtns += '<button type="button" class="btn mini primary" data-gact="forge-sword" data-gid="' + t.id + '"' + (ok ? '' : ' disabled') + '>' + (fc.transcend ? '초월' : '벼림') + ' +' + (flv + 1) + '</button>';
      }
    }
  } else if (_selectedGear.kind === 'relic' && _selectedGear.id) {
    const r = RELICS.find((x) => x.id === _selectedGear.id);
    if (r) {
      const owned = !!(save.relics && save.relics.owned && save.relics.owned[r.id]);
      const eq = eqRelics.indexOf(r.id) >= 0;
      const elv = relicEngraveLv(save, r.id);
      const ec = owned ? relicEngraveCost(elv) : null;
      actTitle = r.name + (elv > 0 ? ' 각인+' + elv : '');
      if (!owned) {
        actSub = r.price.toLocaleString() + '엽전 구매';
        actBtns = '<button type="button" class="btn mini primary" data-gact="buy-relic" data-gid="' + r.id + '"' + (coins >= r.price ? '' : ' disabled') + '>구매</button>';
      } else {
        actSub = ec ? ('각인 +' + (elv + 1) + ': 영옥' + ec.jade + '·' + ec.coins.toLocaleString() + '엽전 (일섬 +' + ((elv + 1) * 3) + '%)') : '각인 극(5단) 달성';
        actBtns += '<button type="button" class="btn mini" data-gact="equip-relic" data-gid="' + r.id + '">' + (eq ? '해제' : '장착') + '</button>';
        if (ec) {
          const ok = jade >= ec.jade && coins >= ec.coins;
          actBtns += '<button type="button" class="btn mini primary" data-gact="engrave-relic" data-gid="' + r.id + '"' + (ok ? '' : ' disabled') + '>각인 +' + (elv + 1) + '</button>';
        }
      }
    }
  }

  return '<div class="gs-sheet">' +
    '<div class="gs-stage">' +
      '<div class="gs-col">' + leftSlots + '</div>' +
      '<div class="gs-hero-mid"><span class="gs-pwr-pill">전투력 <b>' + myPw.toLocaleString() + '</b> / 권장 ' + recPw.toLocaleString() + '</span><img src="assets/hero/lobby_hero_latest.webp?v=v461" alt="심안 검객"></div>' +
      '<div class="gs-col">' + rightSlots + '</div>' +
    '</div>' +
    '<div class="gs-inv-grid">' + invCards.slice(0, 8).join('') + '</div>' +
    '<div class="gs-act-bar"><div class="gs-act-txt"><b>' + actTitle + '</b><span>' + actSub + '</span></div><div class="gs-act-btns">' + actBtns + '</div></div>' +
  '</div>';
}

export function bindGearSheetEvents(container, handlers) {
  if (!container) return;
  Array.prototype.forEach.call(container.querySelectorAll('button[data-gact]'), function (b) {
    b.addEventListener('click', function () {
      const act = b.getAttribute('data-gact');
      const kind = b.getAttribute('data-gkind');
      const id = b.getAttribute('data-gid');
      if (act === 'pick' && id) { _selectedGear = { kind: kind || 'sword', id: id }; if (handlers.onRerender) handlers.onRerender(); }
      else if (act === 'buy-sword' && handlers.onBuySword) handlers.onBuySword(id);
      else if (act === 'equip-sword' && handlers.onEquipSword) handlers.onEquipSword(id);
      else if (act === 'forge-sword' && handlers.onForgeSword) handlers.onForgeSword(id);
      else if (act === 'buy-relic' && handlers.onBuyRelic) handlers.onBuyRelic(id);
      else if (act === 'equip-relic' && handlers.onToggleRelic) handlers.onToggleRelic(id);
      else if (act === 'engrave-relic' && handlers.onEngraveRelic) handlers.onEngraveRelic(id);
      else if (act === 'goto-codex' && handlers.onGotoCodex) handlers.onGotoCodex();
      else if (act === 'goto-cosmetic' && handlers.onGotoCosmetic) handlers.onGotoCosmetic();
    });
  });
}
