/* v2/js/modules/runUpgrades.js — 심안: 묵검 v1.25 판 안 강화 카드 추첨·진화 레시피 판정 순수 모듈 */

import { RUN_UPGRADES, REQUIRED_EVOLUTIONS } from './upgrades.js';

export function isElemKey(k) {
  return k === 'ice' || k === 'fire' || k === 'poison';
}

export function cardNameOfKey(k) {
  const u = RUN_UPGRADES.find((x) => x.id === k);
  return (u && u.name) || k;
}

export function rollUpgradePicks(n, upLvFn, elemLvFn, hasSecondSlot) {
  const LEGACY_GESTURE_CARDS = { perfect: 1, reson: 1 };
  const pool = RUN_UPGRADES.filter((u) => !LEGACY_GESTURE_CARDS[u.id] && upLvFn(u.id) < (u.maxLv || 99));
  const picks = [];
  const canElem = (u) => {
    if (!isElemKey(u.id)) return true;
    const cur = ['ice', 'fire', 'poison'].filter((k) => elemLvFn(k) > 0);
    if (cur.indexOf(u.id) >= 0) return true;
    return cur.length < (hasSecondSlot ? 2 : 1);
  };
  const src = pool.filter(canElem);
  while (picks.length < n && src.length) {
    picks.push(src.splice(Math.floor(Math.random() * src.length), 1)[0]);
  }
  return picks;
}

export function evoPartsOf(r, upLvFn, elemLvFn) {
  const partLv = (k) => (isElemKey(k) ? elemLvFn(k) : upLvFn(k));
  const list = [];
  if (r.a && r.a.length) {
    const aLv = r.aLv || 1;
    list.push({ k: r.a[0], lv: partLv(r.a[0]), need: aLv, ok: r.a.some((k) => partLv(k) >= aLv) });
  }
  if (r.b) {
    list.push({ k: r.b, lv: partLv(r.b), need: r.bLv || 1, ok: partLv(r.b) >= (r.bLv || 1) });
  }
  return list;
}

export function evoMatInfoFor(id, S, upLvFn, elemLvFn) {
  return REQUIRED_EVOLUTIONS.filter((r) => {
    if (S && S.evo && S.evo[r.key]) return false;
    const parts = evoPartsOf(r, upLvFn, elemLvFn);
    const mine = parts.find((p) => p.k === id);
    if (!mine) return false;
    return parts.every((p) => p === mine || p.ok);
  }).map((r) => r.name);
}

export function evoHintsFor(S, upLvFn, elemLvFn) {
  return REQUIRED_EVOLUTIONS.filter((r) => {
    if (S && S.evo && S.evo[r.key]) return false;
    const parts = evoPartsOf(r, upLvFn, elemLvFn);
    const have = parts.filter((p) => p.ok).length;
    return have > 0 && have < parts.length;
  }).map((r) => {
    const parts = evoPartsOf(r, upLvFn, elemLvFn);
    const miss = parts.filter((p) => !p.ok).map((p) => cardNameOfKey(p.k) + (p.need > 1 ? ' Lv' + p.need : '')).join(' + ');
    return r.name + ': ' + miss + (r.bell ? ' + 종' : '');
  });
}

const SWORD_AFFINITY = Object.freeze({
  muk:     ['dmg', 'inkstep'],
  seori:   ['ice', 'parry'],
  hwa:     ['fire', 'dmg'],
  maeng:   ['poison', 'inkstep'],
  cheong:  ['dash', 'width'],
  gwi:     ['echo', 'counter'],
  thunder: ['bolt', 'dash'],
  breaker: ['dmg', 'charge']
});

export function evaluateRecommendation(picks, S, upLvFn, elemLvFn) {
  if (!picks || !picks.length) return null;
  const getUp = typeof upLvFn === 'function' ? upLvFn : () => 0;
  const getEl = typeof elemLvFn === 'function' ? elemLvFn : () => 0;
  const lvOf = (k) => (isElemKey(k) ? getEl(k) : getUp(k)) || 0;
  const synList = computeSchoolSynergies(getUp, getEl);
  const synById = new Map(synList.map((x) => [x.id, x]));

  const hpRatio = (S && S.hp != null && S.maxHp > 0) ? (S.hp / S.maxHp) : 1.0;
  const inBoss = !!(S && ((S.boss && S.boss.alive) || S.bossOnly));
  const swordKey = (S && (S.sword || S.equipSword)) || '';
  const affKeys = SWORD_AFFINITY[swordKey] || [];

  let best = null;
  for (let i = 0; i < picks.length; i++) {
    const u = picks[i];
    if (!u || !u.id) continue;
    let score = 0;
    let topWeight = -1;
    let reason = '추천';

    const bump = (pts, tag) => {
      score += pts;
      if (pts > topWeight) { topWeight = pts; reason = tag; }
    };

    /* 1) 비기(진화) 완성 임박 / 재료 최우선 */
    let completesEvo = false;
    let isEvoMat = false;
    for (let rIdx = 0; rIdx < REQUIRED_EVOLUTIONS.length; rIdx++) {
      const r = REQUIRED_EVOLUTIONS[rIdx];
      if (S && S.evo && S.evo[r.key]) continue;
      const parts = evoPartsOf(r, getUp, getEl);
      const missing = parts.filter((p) => !p.ok);
      const mine = missing.find((p) => p.k === u.id);
      if (!mine) continue;
      isEvoMat = true;
      if (missing.length === 1 && (lvOf(u.id) + 1) >= mine.need) {
        completesEvo = true;
        break;
      }
    }
    if (completesEvo) bump(120, '비기 완성');
    else if (isEvoMat) bump(76, '비기 재료');

    /* 2) 체력 위급 시 생존(회복·호신 결계·패링) 우선 */
    if (hpRatio <= 0.42) {
      if (u.id === 'heal') bump(108, '생존 우선');
      else if (u.id === 'ward') bump(88, '생존 우선');
      else if (u.id === 'parry') bump(54, '방어 보강');
    } else if (hpRatio <= 0.65) {
      if (u.id === 'heal') bump(46, '체력 보충');
      else if (u.id === 'ward') bump(42, '호신 보강');
    }

    /* 3) 4대 검술 유파 시너지 (입문 3중첩 / 각성 6중첩·2종 이상 달성 임박 우선) */
    const sc = schoolOfUpgrade(u.id);
    if (sc) {
      const cur = synById.get(sc.id) || { total: 0, distinct: 0, tier: 0 };
      const nextTotal = cur.total + 1;
      const nextDist = cur.distinct + (lvOf(u.id) > 0 ? 0 : 1);
      if (cur.tier < 2 && nextTotal >= 6 && nextDist >= 2) {
        bump(96, sc.name + ' 각성');
      } else if (cur.tier < 1 && nextTotal >= 3) {
        bump(68, sc.name + ' 입문');
      } else if (cur.total >= 1) {
        bump(26 + Math.min(20, cur.total * 4), sc.name + ' 시너지');
      }
    }

    /* 4) 장착 검 속성 시너지 */
    if (affKeys.indexOf(u.id) >= 0) {
      bump(36, '검 시너지');
    }

    /* 5) 보스전 핵심 & 신규 각인 가산 */
    if (inBoss && (u.id === 'dmg' || u.id === 'parry' || u.id === 'ward' || u.id === 'counter')) {
      bump(24, '보스전 핵심');
    }
    if (!getUp(u.id)) {
      bump(14, '신규 각인');
    } else {
      score += 4;
    }

    if (!best || score > best.score) {
      best = { id: u.id, score, reason };
    }
  }
  return best;
}

export function pickRecommendedId(picks, S, upLvFn, elemLvFn) {
  const best = evaluateRecommendation(picks, S, upLvFn, elemLvFn);
  return best ? best.id : null;
}

/* v378 4대 검술 유파 시너지 (3중첩 입문 / 6중첩·2종 이상 각성) */
export const SCHOOL_SYNERGIES = Object.freeze([
  { id: 'flash', name: '섬광 유파', accent: '#5be8d2', keys: ['dash', 'width', 'ring', 'bolt'], t2: '일섬 치명 +12%', t4: '일섬 치명 +25% · 연쇄 가속' },
  { id: 'flame', name: '화염 유파', accent: '#ff7042', keys: ['fire', 'dmg', 'charge', 'echo'], t2: '화염·위력 +12%', t4: '화염·위력 +24% · 폭염 증폭' },
  { id: 'frost', name: '빙결 유파', accent: '#7ce8ff', keys: ['ice', 'parry', 'heal', 'ward'], t2: '빙결 지속 +25%', t4: '빙결 지속 +50% · 파쇄 피해 +20%' },
  { id: 'shadow', name: '묵영 유파', accent: '#c28bff', keys: ['poison', 'inkstep', 'counter'], t2: '배후·독 피해 +15%', t4: '배후·독 피해 +30% · 암영 폭발' }
]);

export function schoolOfUpgrade(id) {
  for (let i = 0; i < SCHOOL_SYNERGIES.length; i++) {
    if (SCHOOL_SYNERGIES[i].keys.indexOf(id) >= 0) return SCHOOL_SYNERGIES[i];
  }
  return null;
}

export function computeSchoolSynergies(upLvFn, elemLvFn) {
  const lvOf = (k) => (isElemKey(k) ? (elemLvFn ? elemLvFn(k) : 0) : (upLvFn ? upLvFn(k) : 0)) || 0;
  return SCHOOL_SYNERGIES.map((sc) => {
    let total = 0;
    let distinct = 0;
    for (let i = 0; i < sc.keys.length; i++) {
      const lv = lvOf(sc.keys[i]);
      if (lv > 0) distinct++;
      total += lv;
    }
    const tier = (total >= 6 && distinct >= 2) ? 2 : (total >= 3 ? 1 : 0);
    return { id: sc.id, name: sc.name, accent: sc.accent, total, distinct, tier, bonusText: tier === 2 ? sc.t4 : (tier === 1 ? sc.t2 : '') };
  });
}
