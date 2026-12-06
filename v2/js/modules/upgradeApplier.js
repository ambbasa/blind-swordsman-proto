/* v2/js/modules/upgradeApplier.js — 심안: 묵검 v442 런 강화·카드 설명·퀵픽·유파 각성 적용 모듈 */
import { RUN_UPGRADES } from './upgrades.js';
import { computeSchoolSynergies } from './runUpgrades.js?v=v442';
import { createLevelUpUi } from './levelUpUi.js?v=v442';

const UPGRADE_FX = {
  dmg: 'vermilion', width: 'jade', dash: 'jade', ring: 'paper', charge: 'gold',
  heal: 'vermilion', perfect: 'gold', parry: 'paper', ice: 'ice', fire: 'fire',
  poison: 'poison', bell: 'gold', ward: 'gold', bolt: 'gold', echo: 'jade',
  reson: 'paper', counter: 'gold', inkstep: 'paper'
};

export function createUpgradeApplier(deps) {
  const { $, rt, upLv, activateWard, boltPeriod, checkEvolutions, triggerAwakeningCutin } = deps;

  function elemScale(base, step, lv) { return base + step * Math.max(0, (lv || 0) - 1); }
  function fmt1(v) { return (Math.round(v * 10) / 10).toString(); }

  function upDesc(u) {
    const next = upLv(u.id) + 1;
    if (u.id === 'ring') {
      const nextLv = Math.min(rt.CFG.ringLvMax || 3, upLv('ring') + 1);
      return '심안 반경 Lv' + (rt.S.ringLv || 0) + ' → Lv' + nextLv + (nextLv >= (rt.CFG.ringLvMax || 3) ? ' (최대)' : '');
    }
    if (u.id === 'ice') return '빙결 ' + fmt1(elemScale(rt.CFG.iceDur || 2.5, rt.CFG.iceDurStep || 0.5, next)) + '초 · 파열 '
      + fmt1(elemScale(rt.CFG.shatterDmg || 4, rt.CFG.shatterStep || 1, next)) + ' 피해';
    if (u.id === 'fire') return '명중 즉시 +' + rt.fireImpact(next) + ' 피해';
    if (u.id === 'poison') return '중첩 ' + Math.round(elemScale(rt.CFG.poisonMax || 5, rt.CFG.poisonMaxStep || 1, next)) + ' · 독구름 '
      + fmt1(elemScale(rt.CFG.poisonCloudR || 2, rt.CFG.cloudRStep || 0.6, next)) + 'm';
    if (u.id === 'perfect') return '정확도 ' + Math.round(((rt.CFG.perfectThresh || 0.8) - (rt.CFG.perfectThreshStep || 0.05) * (next - 1)) * 100)
      + '% 이상이면 ×' + fmt1((rt.CFG.perfectDmgMul || 1.5) + (rt.CFG.perfectStep || 0.15) * (next - 1));
    if (u.id === 'parry') return '패링 반경 ' + fmt1((rt.CFG.parryR || 2.4) + (rt.CFG.parryAwakenR || 0.45) * next) + 'm · 충격파 '
      + fmt1((rt.CFG.parryDmg || 5) + (rt.CFG.parryAwakenDmg || 4) * next) + ' · 참 +' + Math.round((rt.CFG.parryAwakenCharge || 7) * next);
    if (u.id === 'dmg') { const st = (u.steps || [1])[Math.min((u.steps || [1]).length - 1, upLv('dmg'))]; return '일섬 피해 ' + fmt1(rt.S.dashDmg) + ' → ' + fmt1(rt.S.dashDmg + st); }
    if (u.id === 'width') return '경로 폭 ' + fmt1(rt.S.pathR) + ' → ' + fmt1(rt.S.pathR + 0.55) + 'm';
    if (u.id === 'dash') return '연쇄 ' + rt.S.dashCount + ' → ' + Math.min(5, (rt.S.dashCount || 1) + 1) + '회';
    if (u.id === 'charge') return '게이지 획득 +' + Math.round(25 * next) + '%';
    if (u.id === 'heal') return (rt.S.healMaxN || 0) < 3 ? '체력 30% 회복 · 최대 체력 +30 (' + (rt.S.healMaxN || 0) + '/3)' : '체력 30% 회복 (최대 체력은 3번까지)';
    if (u.id === 'ward') {
      const W = rt.CFG.ward || {};
      const idx = Math.min(2, Math.max(0, upLv('ward')));
      return '결계 ' + ((W.shield && W.shield[idx]) || 45) + ' · ' + ((W.dur && W.dur[idx]) || 5.5) + '초 / 쿨 ' + ((W.cd && W.cd[idx]) || 12) + '초';
    }
    if (u.id === 'bolt') {
      const lv = Math.min(rt.CFG.boltCard.lvMax || 5, upLv('bolt') + 1);
      const bDmg = (rt.CFG.boltCard.dmg || 28) + (rt.CFG.boltCard.dmgStep || 10) * (lv - 1);
      return '주기 ' + fmt1(Math.max(2.5, (rt.CFG.boltCard.every || 4.5) - (rt.CFG.boltCard.lvStep || 0.4) * (lv - 1))) + '초 · 피해 ' + Math.round(bDmg);
    }
    if (u.id === 'echo') { const m = (rt.CFG.echoCard.mul || [0.4, 0.55, 0.7])[Math.min(2, upLv('echo'))]; return '일섬 ' + rt.CFG.echoCard.delay + '초 뒤 같은 길에 ' + Math.round(m * 100) + '% 피해'; }
    if (u.id === 'reson') { const d = (rt.CFG.resonCard.dmg || [0.5, 0.8, 1.1])[Math.min(2, upLv('reson'))]; return '방울 피해 ' + fmt1(d); }
    if (u.id === 'counter') return next >= 2 ? '정확한 패링 → 자동 일섬 피해 ×1.5 · 참 +6' : '정확한 패링 → 자동 일섬 1회';
    if (u.id === 'inkstep') { const idx = Math.min(2, upLv('inkstep')); const v = (rt.CFG.inkStep.vuln || [0.35, 0.50, 0.65])[idx]; const b = (rt.CFG.inkStep.burst || [0.9, 1.3, 1.8])[idx]; return '착지 먹폭발 ' + fmt1(b) + ' · 일섬 취약 +' + Math.round(v * 100) + '% · 2.5초'; }
    return u.desc;
  }

  function upCardLevelText(u) {
    const lv = upLv(u.id);
    if (!lv) return '신규';
    return 'Lv' + lv + ' → Lv' + Math.min(u.maxLv || 99, lv + 1);
  }

  function rollPicks(n) { return rt.rollUpgradePicks(n, upLv, rt.elemLv, !!(rt.S && (rt.S.elemSlotN || 1) >= 2)); }
  function evoParts(r) { return rt.evoPartsOf(r, upLv, rt.elemLv); }
  function cardNameOf(k) { return rt.cardNameOfKey(k); }
  function evoMatInfo(id) { return rt.evoMatInfoFor(id, rt.S, upLv, rt.elemLv); }
  function evoHints() { return rt.evoHintsFor(rt.S, upLv, rt.elemLv); }

  function renderEvoHint() {
    const el = $('evoHint');
    if (!el) return;
    const hs = evoHints();
    if (!hs.length) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = '진화까지 — ' + hs.slice(0, 2).join(' · ');
  }

  function recommendedPick() { return rt.pickRecommendedId(rt.S && rt.S.levelPicks, rt.S, upLv, rt.elemLv); }

  function closeQuickCards() {
    const wrap = $('quickCards');
    if (wrap) wrap.hidden = true;
    if (rt.S) rt.S.quick = null;
  }

  function tickQuick() {
    if (!rt.S || !rt.S.quick) return;
    if (rt.now() - rt.S.quick.t0 < rt.S.quick.dur) return;
    const id = recommendedPick();
    if (id) pickQuick(id, true);
    else closeQuickCards();
  }

  function pickQuick(id, auto) {
    if (!rt.S || !rt.S.quick) return false;
    closeQuickCards();
    applyUpgrade(id, !!auto);
    if (rt.S && rt.S._pendingLv > 0) { rt.S._pendingLv--; openLevelUp(); }
    return true;
  }

  const _levelUpUi = createLevelUpUi({
    $, rt, upLv, evoParts, evoMatInfo, cardNameOf, rollPicks, renderEvoHint, pickUpgrade, elemScale, fmt1
  });
  function openLevelUp() { return _levelUpUi.openLevelUp(); }

  function upgradeFx(id) {
    const def = RUN_UPGRADES.find(function (u) { return u.id === id; });
    const c = rt.FX_COLORS[UPGRADE_FX[id] || 'paper'];
    rt.inkFx.seal(((def && def.name) || id) + ' Lv' + ((rt.S.upLv && rt.S.upLv[id]) || 1), c);
    if (id === 'width') {
      const d = rt.S.lastDash && rt.S.lastDash.segs && rt.S.lastDash.segs.length ? rt.S.lastDash.segs[rt.S.lastDash.segs.length - 1] : null;
      let dx = 1, dz = -1;
      if (d && d.to && d.from) { dx = d.to.x - d.from.x; dz = d.to.z - d.from.z; }
      const L = Math.hypot(dx, dz) || 1;
      rt.inkFx.band({ x: dx / L, z: dz / L }, rt.pathR(), rt.ringR() * 1.3, c);
    } else if (id === 'ring') rt.inkFx.ring(rt.ringR(), c, 1.0);
    else if (id === 'dash' || id === 'ice' || id === 'fire' || id === 'poison') rt.inkFx.ring(2.2, c, 0.7);
  }

  function pickUpgrade(id) {
    if (!rt.S || rt.S.paused !== 'levelup') return false;
    rt.hideOvs(); rt.S.paused = null;
    if (rt.S._charmLv > 0) rt.S._charmLv--;
    applyUpgrade(id, false);
    if (rt.S._pendingLv) { rt.S._pendingLv--; openLevelUp(); }
    else { rt.S.forcePauseLv = false; rt.S._charmLv = 0; }
    return true;
  }

  function applyUpgrade(id, auto) {
    if (!rt.S) return false;
    rt.S.upLv = rt.S.upLv || {};
    const def = RUN_UPGRADES.find(function (u) { return u.id === id; });
    if (!def || (rt.S.upLv[id] || 0) >= (def.maxLv || 99)) return false;
    rt.S.upLv[id] = (rt.S.upLv[id] || 0) + 1;
    rt.telemetry.event('card_pick', {
      offered: (rt.S.levelPicks || []).map(function (u) { return u.id; }), picked: id, lv: rt.S.upLv[id], auto: !!auto
    });
    if (id === 'dmg') {
      const steps = def.steps || [1];
      rt.S.dashDmg = Math.round((rt.S.dashDmg + steps[Math.min(steps.length - 1, rt.S.upLv[id] - 1)]) * 100) / 100;
    }
    else if (id === 'width') rt.S.pathR += 0.55;
    else if (id === 'dash') rt.S.dashCount = Math.min(5, (rt.S.dashCount || 1) + 1);
    else if (id === 'ring') { rt.S.ringLv = Math.min(rt.CFG.ringLvMax || 3, (rt.S.ringLv || 0) + 1); rt.applyRingBoost(); }
    else if (id === 'heal') {
      if ((rt.S.healMaxN || 0) < 3) { rt.S.runHp += 30; rt.S.healMaxN = (rt.S.healMaxN || 0) + 1; }
      rt.S.hp = Math.min(rt.maxHp(), rt.S.hp + Math.max(45, Math.round(rt.maxHp() * 0.30)));
    }
    else if (id === 'ice' || id === 'fire' || id === 'poison') {
      rt.S.elemLv = rt.S.elemLv || {};
      rt.S.elemLv[id] = Math.min(rt.CFG.elemLvMax || 3, (rt.S.elemLv[id] || 0) + 1);
      rt.setDashElem(id);
      rt.refreshElemSlots();
      rt.toast(rt.elemNameOf(id) + ' 각인 Lv' + rt.S.elemLv[id] + ((rt.S.elemSlots || []).length >= 2 ? ' — 두 원소 교대' : ''));
    }
    else if (id === 'perfect') { rt.toast('정확한 획 Lv' + rt.S.upLv.perfect); }
    else if (id === 'parry') { rt.toast('칼집 각성 Lv' + rt.S.upLv.parry); }
    else if (id === 'charge') rt.S.chargeLv = (rt.S.chargeLv || 0) + 1;
    else if (id === 'ward') { activateWard(); rt.showJudge('호신 결계 Lv' + rt.S.upLv.ward); }
    else if (id === 'bolt') { rt.S.boltT = boltPeriod(); rt.showJudge('벼락부적 Lv' + rt.S.upLv.bolt); }
    else if (id === 'echo') { rt.toast('메아리 칼 Lv' + rt.S.upLv.echo); }
    else if (id === 'reson') { rt.toast('방울 공명 Lv' + rt.S.upLv.reson); }
    else if (id === 'counter') { rt.toast('칼집 반격 Lv' + rt.S.upLv.counter); }
    else if (id === 'inkstep') { rt.toast('먹 발자국 Lv' + rt.S.upLv.inkstep); }
    upgradeFx(id);
    rt.renderHud();
    checkEvolutions();
    rt.S._awakenShown = rt.S._awakenShown || {};
    const _synList = computeSchoolSynergies(upLv, rt.elemLv);
    for (let _si = 0; _si < _synList.length; _si++) {
      const _sc = _synList[_si];
      if (_sc.tier >= 2 && !rt.S._awakenShown[_sc.id]) {
        rt.S._awakenShown[_sc.id] = true;
        triggerAwakeningCutin('유파 각성', _sc.name, _sc.bonusText || '최종 시너지 개방', _sc.accent);
        break;
      }
    }
    return true;
  }

  return {
    applyUpgrade, cardNameOf, closeQuickCards, evoHints, evoMatInfo, openLevelUp,
    pickQuick, pickUpgrade, recommendedPick, tickQuick, upCardLevelText, upDesc
  };
}
