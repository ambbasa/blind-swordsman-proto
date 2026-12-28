import { coinOnlyCost } from './currencyUnify.js?v=v656';
/**
 * v2/js/modules/economy.js
 * 심안(SIMAN) v0.70 — 성장 3탭(단련·무구·유물) + 별도 치장 문구, 5축 완만 비용 곡선(1.11^lv),
 * 전투력 계산, 스탯 전액 환불(초기화) 순수 계산 모듈.
 */
import { STAT_DEFS, FORGE_COSTS, SWORDS, CODEX_TREE_SCHOOLS, swordForgeLv, codexNodeLv, codexNodeCost, codexTreeBonuses } from '../meta.js';
import { bossSealBonuses } from './samsaraRanks.js?v=v656';
import { samsaraSinkBonuses } from './samsaraSink.js?v=v656';
import { BALANCE_V049 } from './balance.js';

export const POWER_COEFFS = Object.freeze({
  atkStep: BALANCE_V049.atkStep,
  forgeAtkStep: 0.04,
  swordTierMax: 0.18,
  relicEquipStep: 0.08,
  relicEngraveStep: 0.03,
  hpExponent: 0.55
});

export const SHOP_TAB_NOTES = Object.freeze({
  stat: '엽전으로 5대 기량(공력·체력·빈틈·파세·재물운)을 단련합니다. 언제든 무료 초기화로 배분을 바꿀 수 있습니다.',
  sword: '각 장을 처음 돌파해 도면을 열고, 무구를 제작·벼림(1~5단) 및 초월 연성(6~10단 · 금빛 검기 진화)합니다.',
  relic: '전투 규칙을 바꾸는 유물입니다. 8장 클리어 시 유물 2칸이 열립니다. (획고↔만획 인장 동시 장착 불가)',
  codex: '4대 검술 유파의 영구 비전서를 연마해 모든 판에 적용되는 기본 공격·체력·기예·파세 능력을 영구 강화합니다.',
  cosmetic: '능력치 변화가 전혀 없는 순수 수묵·금박 치장(주인공 3D 도포 · 검기 궤적)입니다.'
});

export function getShopTabNote(tabKey) {
  return SHOP_TAB_NOTES[tabKey] || SHOP_TAB_NOTES.stat;
}

/**
 * v0.70 완만 지수 비용 곡선: round(25 * (lv + 1) * 1.11^lv)
 * (구버전 cfg.upgradeBase 명시 테스트와도 하위 호환 유지)
 */
export function statUpgradeCost(lv, cfg = {}) {
  const safeLv = Math.max(0, Math.floor(Number(lv || 0)));
  if (cfg && cfg.linearLegacy) {
    const base = Number(cfg.upgradeBase ?? 20);
    return base * (safeLv + 1);
  }
  const base = Number(cfg.upgradeBase ?? 25);
  return Math.round(base * (safeLv + 1) * Math.pow(1.09, safeLv));
}

export function statTotalSpent(lvOrSave, cfg = {}) {
  if (lvOrSave && typeof lvOrSave === 'object') {
    let total = 0;
    for (let i = 0; i < STAT_DEFS.length; i++) {
      total += statTotalSpent(lvOrSave[STAT_DEFS[i].key] || 0, cfg);
    }
    return total;
  }
  let sum = 0;
  const n = Math.max(0, Math.floor(Number(lvOrSave || 0)));
  for (let i = 0; i < n; i++) sum += statUpgradeCost(i, cfg);
  return sum;
}

/** 상점 5축 스탯 전액 환불(초기화) */
export function resetAllStats(saveObj, cfg = {}) {
  if (!saveObj) return { ok: false, refund: 0 };
  let refund = 0;
  for (let i = 0; i < STAT_DEFS.length; i++) {
    const k = STAT_DEFS[i].key;
    const lv = Math.max(0, Number(saveObj[k] || 0));
    if (lv > 0) {
      refund += statTotalSpent(lv, cfg);
      saveObj[k] = 0;
    }
  }
  if (refund <= 0) return { ok: false, refund: 0 };
  saveObj.coins = Number(saveObj.coins || 0) + refund;
  return { ok: true, refund, coins: saveObj.coins };
}

/** 현재 전투력 계산 (v526 개편: 실제 계수 일치 · 검 티어 · 유물 장착/각인 · 체력 지수 감쇄 0.55) */
export function computeCombatPower(saveObj = {}) {
  const atk = Math.max(0, Number(saveObj.atkLv || 0));
  const hp = Math.max(0, Number(saveObj.hpLv || 0));
  const gap = Math.max(0, Number(saveObj.gapLv || 0));
  const poise = Math.max(0, Number(saveObj.poiseLv || 0));
  const forge = swordForgeLv(saveObj);
  const ct = codexTreeBonuses(saveObj);
  const bs = bossSealBonuses(saveObj);
  const ss = samsaraSinkBonuses(saveObj);

  const eqSwordId = saveObj.swords && saveObj.swords.equipped ? saveObj.swords.equipped : 'muk';
  const swObj = SWORDS.find((s) => s.id === eqSwordId);
  const swordTier = swObj && swObj.price > 0 ? Math.min(POWER_COEFFS.swordTierMax, (swObj.price / 2600) * POWER_COEFFS.swordTierMax) : 0;

  const relObj = saveObj.relics || {};
  const eqRelics = Array.isArray(relObj.equipped) ? relObj.equipped : [];
  const engMap = relObj.engrave || {};
  let relEngraveSum = 0;
  for (let i = 0; i < eqRelics.length; i++) {
    relEngraveSum += Math.max(0, Math.min(5, Number(engMap[eqRelics[i]] || 0)));
  }
  const relicEquip = Math.min(3, eqRelics.length) * POWER_COEFFS.relicEquipStep;
  const relicEngrave = relEngraveSum * POWER_COEFFS.relicEngraveStep;

  const transcendMul = forge >= 6 ? (1 + (forge - 5) * 0.06) : 1;
  const offense = (1 + atk * POWER_COEFFS.atkStep + forge * POWER_COEFFS.forgeAtkStep + swordTier + relicEquip + relicEngrave)
    * transcendMul * (ct.dmgMul || 1) * (bs.dmgMul || 1) * (ss.dmgMul || 1);
  const maxHp = BALANCE_V049.hpBase + hp * BALANCE_V049.hpStep + (ct.hpAdd || 0) + (ss.hpAdd || 0);
  const surv = Math.pow(Math.max(1, maxHp) / BALANCE_V049.hpBase, POWER_COEFFS.hpExponent);
  const tech = 1
    + (gap * 0.015 + poise * 0.018)
    + ((ct.bossGapAdd || 0) + (ss.bossGapAdd || 0)) * 0.4
    + ((ct.poiseAdd || 0) + (bs.poiseAdd || 0) + (ss.poiseAdd || 0)) * 0.4
    + ((ct.critAdd || 0) + (ss.critAdd || 0)) * 0.6
    + (ct.chargeAdd || 0) * 0.35
    + (ct.riposteAdd || 0) * 0.30
    + (ct.parryDmgAdd || 0) * 0.25
    + (ct.backstabAdd || 0) * 0.35
    + (ct.poisonDotAdd || 0) * 0.30
    + (ct.finisherAdd || 0) * 0.40
    + (ct.critDmgAdd || 0) * 0.25;
  return Math.round(100 * offense * surv * tech);
}

/** 스테이지별 권장 전투력 (v526 개편 공식 기준 1~16장 수제작 + 17장~∞ 무한 윤회 스케일링) */
export function stageRecommendedPower(stageNo) {
  const tbl = [95, 115, 155, 195, 215, 260, 305, 365, 415, 485, 550, 590, 665, 765, 825, 910];
  const n = Math.max(1, (Number(stageNo || 1) | 0));
  if (n <= tbl.length) return tbl[n - 1];
  const over = n - tbl.length;
  return Math.round(tbl[tbl.length - 1] + over * 95 + Math.pow(over, 1.25) * 9);
}

export function forgeCostOf(currentForgeLv) {
  const idx = Math.max(0, Math.floor(Number(currentForgeLv || 0)));
  const fc = FORGE_COSTS[idx];
  return fc ? coinOnlyCost(fc) : null;
}

/** 윤회 진입(16장 돌파) 시 기량 초월 상한(공력·체력 30 / 빈틈·파세 15) */
export function statMaxLvFor(def, saveObj, cfg = {}) {
  const base = Number((def && def.maxLv) ?? cfg.maxLv ?? 20);
  const samsara = !!(saveObj && ((saveObj.maxStage || 1) >= 17 || (saveObj.stage || 1) >= 17 || (saveObj.stars && saveObj.stars[16])));
  if (!samsara || !def) return base;
  if (def.id === 'atk' || def.id === 'hp') return Math.max(base, 30);
  if (def.id === 'gap' || def.id === 'poise') return Math.max(base, 15);
  return base;
}

/** 5축 스탯 구매 */
export function purchaseStatUpgrade(saveObj, stat, cfg = {}) {
  const def = STAT_DEFS.find((d) => d.id === stat);
  if (!def || !saveObj) return { ok: false, reason: 'invalid_stat' };
  const maxLv = statMaxLvFor(def, saveObj, cfg);
  const lv = Math.max(0, Number(saveObj[def.key] || 0));
  if (lv >= maxLv) return { ok: false, reason: 'max_level', lv };
  const cost = statUpgradeCost(lv, cfg);
  const coins = Number(saveObj.coins || 0);
  if (coins < cost) return { ok: false, reason: 'insufficient_coins', cost, coins };
  saveObj.coins = coins - cost;
  saveObj[def.key] = lv + 1;
  return { ok: true, key: def.key, lv: saveObj[def.key], cost, coins: saveObj.coins };
}

/** v1.76: 막별 스테이지 기본 엽전 배율 (3막 ×1.35, 4막 ×1.75로 후반 파밍 피로 완화) */
export function actCoinMul(actNo) {
  const a = Math.max(1, Math.min(4, Number(actNo || 1) | 0));
  return a === 4 ? 1.75 : (a === 3 ? 1.35 : (a === 2 ? 1.15 : 1.0));
}


/** v427/v635 결과창 "다음 해금 % 진행 바" 계산 — 현재 보유 재화 대비 가장 가까운 다음 목표(무구·초월연성·비전서·기량) 반환 */
export function computeNextGoalProgress(saveObj = {}, cfg = {}) {
  const coins = Math.max(0, Number(saveObj.coins || 0));
  const ink = Math.max(0, Number(saveObj.ink || 0));
  const stars = saveObj.stars || {};
  const candidates = [];

  /* 1) 도면이 열렸지만 미보유인 다음 무구 */
  const ownedSwords = (saveObj.swords && saveObj.swords.owned) || {};
  for (let i = 0; i < SWORDS.length; i++) {
    const sw = SWORDS[i];
    if (ownedSwords[sw.id] || sw.price <= 0) continue;
    const unlocked = !sw.unlock || Number(stars[sw.unlock] || stars[String(sw.unlock)] || 0) > 0;
    if (unlocked) {
      const pct = Math.min(100, Math.round((coins / sw.price) * 100));
      candidates.push({
        kind: 'sword-buy', id: sw.id, shopRail: 'sword',
        label: sw.name + ' 제작',
        ctaLabel: sw.name + ' 제작 바로가기 (' + sw.price.toLocaleString() + '엽전)',
        cur: coins, target: sw.price, unit: '엽전', pct, ready: coins >= sw.price, prio: 3
      });
      break;
    }
  }

  const eqId = (saveObj.swords && saveObj.swords.equipped) || 'muk';
  const flv = swordForgeLv(saveObj, eqId);
  const fc = forgeCostOf(flv);
  if (fc) {
    const cRatio = Math.min(1, coins / Math.max(1, fc.coins));
    const iRatio = fc.ink > 0 ? Math.min(1, ink / fc.ink) : 1;
    const pct = Math.min(100, Math.round(Math.min(cRatio, iRatio) * 100));
    const sw = SWORDS.find((s) => s.id === eqId) || SWORDS[0];
    const tag = fc.transcend ? (' 초월 +' + (flv + 1)) : (' 벼림 +' + (flv + 1));
    candidates.push({
      kind: 'sword-forge', id: eqId, shopRail: 'sword',
      label: sw.name + tag,
      ctaLabel: sw.name + tag + ' 바로 강화',
      cur: coins,
      target: fc.coins,
      inkCur: ink,
      inkTarget: fc.ink,
      unit: '엽전',
      pct,
      ready: coins >= fc.coins && ink >= fc.ink,
      prio: 1
    });
  }

  let cheapNode = null;
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const sc = CODEX_TREE_SCHOOLS[i];
    for (let j = 0; j < sc.nodes.length; j++) {
      const nd = sc.nodes[j];
      const lv = codexNodeLv(saveObj, nd.id);
      const cost = codexNodeCost(lv);
      if (!cost) continue;
      if (!cheapNode || cost.coins < cheapNode.cost.coins) {
        cheapNode = { nd, lv, cost };
      }
    }
  }
  if (cheapNode) {
    const cRatio = Math.min(1, coins / Math.max(1, cheapNode.cost.coins));
    const iRatio = cheapNode.cost.ink > 0 ? Math.min(1, ink / cheapNode.cost.ink) : 1;
    const pct = Math.min(100, Math.round(Math.min(cRatio, iRatio) * 100));
    candidates.push({
      kind: 'codex', id: cheapNode.nd.id, shopRail: 'codex',
      label: '비전서 · ' + cheapNode.nd.name + ' Lv' + (cheapNode.lv + 1),
      ctaLabel: '비전서 · ' + cheapNode.nd.name + ' 바로 연마',
      cur: coins,
      target: cheapNode.cost.coins,
      inkCur: ink,
      inkTarget: cheapNode.cost.ink,
      unit: '엽전',
      pct,
      ready: coins >= cheapNode.cost.coins && ink >= cheapNode.cost.ink,
      prio: 2
    });
  }

  for (let si = 0; si < STAT_DEFS.length; si++) {
    const def = STAT_DEFS[si];
    const unlockN = def.unlock || 0;
    const stars = saveObj.stars || {};
    const open = unlockN <= 1 || (saveObj.stage || 1) >= unlockN
      || Object.keys(stars).some((k) => (+k >= unlockN - 1) && Number(stars[k]) > 0);
    if (!open) continue;
    const lv = Math.max(0, Number(saveObj[def.key] || 0));
    if (lv >= statMaxLvFor(def, saveObj, cfg)) continue;
    const cost = statUpgradeCost(lv, cfg);
    const pct = Math.min(100, Math.round((coins / Math.max(1, cost)) * 100));
    candidates.push({
      kind: 'stat', id: def.id, shopRail: 'stat', lv: lv,
      label: def.name + ' Lv' + (lv + 1) + ' 단련',
      ctaLabel: def.name + ' Lv' + (lv + 1) + ' 단련 바로하기 (' + cost.toLocaleString() + '엽전)',
      cur: coins, target: cost, unit: '엽전', pct, ready: coins >= cost, prio: 4
    });
  }

  if (!candidates.length) return null;
  /* v635: 지금 살 수 있는 항목 중 가장 싼 것, 없으면 가장 싼 항목을 다음 목표로 제안한다. */
  const readyPool = candidates.filter((c) => c.ready);
  const pool = readyPool.length ? readyPool : candidates;
  pool.sort((a, b) => (a.target - b.target) || (a.prio - b.prio));
  return pool[0];
}

export function resolveResultGoalAction(saveObj = {}, cfg = {}) {
  const gp = computeNextGoalProgress(saveObj, cfg);
  if (!gp) return null;
  return {
    goal: gp,
    kind: gp.kind || 'stat',
    id: gp.id || 'atk',
    shopRail: gp.shopRail || 'stat',
    label: gp.label,
    ctaLabel: gp.ctaLabel || (gp.label + ' 바로가기'),
    ready: !!gp.ready
  };
}

/** Phase 3: 초반 로비 단계적 해금(Progressive Disclosure) SSOT
 * - 1장: 전투·성장·수련장·출석 + 엽전·기력
 * - 2장+: 비전서·치장·도감 + 먹물
 * - 1막(4장) 돌파(stage>=5 또는 4장 별 보유): 일일 비경·진법
 */
export function lobbyUnlockState(save) {
  const s = save || {};
  let maxCleared = 0;
  const stars = s.stars || {};
  for (const k in stars) {
    if (Number(stars[k] || 0) > 0) maxCleared = Math.max(maxCleared, Number(k) || 0);
  }
  const prog = Math.max(Number(s.stage || 1), Number(s.best || 1), maxCleared + 1);
  return {
    prog: prog,
    codexTree: prog >= 2,
    cosmetic: prog >= 2,
    codex: prog >= 2,
    inkPill: prog >= 2 || Number(s.ink || 0) > 0,
    dungeon: prog >= 5 || maxCleared >= 4
  };
}

/** Phase 6: 패배 원인 1줄 진단 SSOT (결과창 실패 학습 루프) */
export function diagnoseDefeatReason(ctx) {
  const c = ctx || {};
  if (c.timeUp) {
    return '시간 초과 — 보스 빈틈에 2~3꺾기 자유베기로 화력을 집중하세요.';
  }
  const vuln = Number(c.vulnStacks) || 0;
  if (vuln >= 2) {
    return '취약 ' + vuln + '중첩 피격 누적 — 짧은 탭 패링으로 취약 1중첩을 정화하세요.';
  }
  if (c.bossGimmickName && c.bossGimmickCounter) {
    return '[' + c.bossGimmickName + '] 파훼: ' + c.bossGimmickCounter;
  }
  const cp = Number(c.cp) || 0;
  const recCp = Number(c.recCp) || 0;
  if (recCp > 0 && cp > 0 && (cp / recCp) < 0.85) {
    return '권장 전투력 부족 (' + cp + '/' + recCp + ') — 성장 상점에서 단련 후 재도전하세요.';
  }
  const parries = Number(c.parries) || 0;
  const hits = Number(c.hits) || 0;
  if (parries === 0 && hits >= 3) {
    return '패링 미사용(피격 ' + hits + '회) — 적의 붉은 예고 순간 화면을 짧게 탭하세요.';
  }
  return '2~3꺾기 자유베기로 자세를 무너뜨리고, 취약 시 탭 패링으로 반격하세요.';
}
