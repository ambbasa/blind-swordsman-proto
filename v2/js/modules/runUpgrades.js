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

export function pickRecommendedId(picks, S, upLvFn, elemLvFn) {
  if (!picks || !picks.length) return null;
  const mat = picks.filter((u) => evoMatInfoFor(u.id, S, upLvFn, elemLvFn).length);
  if (mat.length) return mat[0].id;
  const fresh = picks.filter((u) => !upLvFn(u.id));
  if (fresh.length) return fresh[0].id;
  return picks[Math.floor(Math.random() * picks.length)].id;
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
