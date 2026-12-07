/* v2/js/modules/runMissions.js — 심안: 묵검 v379 판별 3종 임무(전 구간 스케일링) & 기예 점수 순수 모듈 */

import { computeSchoolSynergies } from './runUpgrades.js?v=v479';

export const STYLE_GRADES = Object.freeze([
  { min: 10000, label: '극', cls: 'g-s' },
  { min: 6000,  label: '수', cls: 'g-s' },
  { min: 3000,  label: '갑', cls: 'g-a' },
  { min: 1200,  label: '을', cls: 'g-b' },
  { min: 0,     label: '병', cls: 'g-c' }
]);

export function styleGradeOf(score) {
  const s = Math.max(0, Number(score) || 0);
  for (let i = 0; i < STYLE_GRADES.length; i++) {
    if (s >= STYLE_GRADES[i].min) return STYLE_GRADES[i];
  }
  return STYLE_GRADES[STYLE_GRADES.length - 1];
}

/* v426 실시간 전투 기예 랭크 (병 → 을 → 갑 → 수 → 극) · 참 충전 & 치명타 실전 버프 */
export const LIVE_STYLE_TIERS = Object.freeze([
  { tier: 4, min: 108, nextMin: 145, label: '극', title: '검극',   cls: 'sr-ss', chargeMul: 1.40, critAdd: 0.30, accent: '#ff5c7a' },
  { tier: 3, min: 72,  nextMin: 108, label: '수', title: '일섬신', cls: 'sr-s',  chargeMul: 1.28, critAdd: 0.20, accent: '#ff904c' },
  { tier: 2, min: 42,  nextMin: 72,  label: '갑', title: '파죽',   cls: 'sr-a',  chargeMul: 1.16, critAdd: 0.12, accent: '#ffd25a' },
  { tier: 1, min: 18,  nextMin: 42,  label: '을', title: '쾌검',   cls: 'sr-b',  chargeMul: 1.08, critAdd: 0.06, accent: '#6ae8d8' },
  { tier: 0, min: 0,   nextMin: 18,  label: '병', title: '입문',   cls: 'sr-c',  chargeMul: 1.00, critAdd: 0.00, accent: '#b8b2a4' }
]);

export function liveStyleRankOf(score) {
  const s = Math.max(0, Number(score) || 0);
  for (let i = 0; i < LIVE_STYLE_TIERS.length; i++) {
    const t = LIVE_STYLE_TIERS[i];
    if (s >= t.min) {
      const span = Math.max(1, t.nextMin - t.min);
      const progress = t.tier >= 4 ? 1 : Math.min(1, Math.max(0, (s - t.min) / span));
      return {
        tier: t.tier,
        min: t.min,
        nextMin: t.nextMin,
        label: t.label,
        title: t.title,
        cls: t.cls,
        chargeMul: t.chargeMul,
        critAdd: t.critAdd,
        accent: t.accent,
        score: s,
        progress
      };
    }
  }
  const last = LIVE_STYLE_TIERS[LIVE_STYLE_TIERS.length - 1];
  return { ...last, score: 0, progress: 0 };
}

export function computeStyleKillPoints(info) {
  const o = info || {};
  const m = Math.max(1, (o.multiN | 0) || 1);
  const base = m >= 4 ? 1000 : (m === 3 ? 550 : (m === 2 ? 280 : 100));
  const why = String(o.why || '');
  let mul = 1.0;
  if (o.boss) mul = 3.0;
  else if (why === 'cleave') mul = 2.0;
  else if (why === 'parry' || why === 'counter-kill' || o.groggy) mul = 1.8;
  else if (why === 'shatter' || why === 'explode' || why === 'explode-aoe' || why === 'steam' || why === 'poison' || why === 'burn') mul = 1.5;
  else if (o.perfect) mul = 1.4;
  else if (why === 'slam-land' || why === 'bolt' || why === 'reson') mul = 1.25;
  return Math.round(base * mul);
}

export function rollRunMissions(stage, seed) {
  const st = stage || {};
  const id = Math.max(1, (st.id | 0) || 1);
  const act = id >= 17 ? 5 : Math.ceil(id / 4);
  const r = (seed != null ? Math.abs(seed | 0) : Math.floor(Math.random() * 997));

  /* 1) 생존 임무 — 막/윤회 구간별 스케일링 + 복구형 무피격 구간 포함 */
  const hitMax = act >= 5 ? 8 : (act >= 3 ? 7 : (act === 2 ? 6 : 5));
  const hpMin = act >= 3 ? 40 : (act === 2 ? 45 : 50);
  const noHitSec = act === 1 ? 25 : 30;
  const slot1Pool = [
    { id: 'maxHits', label: '피격 ' + hitMax + '회 이하', target: hitMax },
    { id: 'minHpPct', label: '체력 ' + hpMin + '% 이상 유지', target: hpMin },
    { id: 'noHitStreak', label: '연속 ' + noHitSec + '초 무피격', target: noHitSec }
  ];
  const m1 = slot1Pool[r % slot1Pool.length];

  /* 2) 공격 기예 임무 — 관통·콤보·기예 등급 연동 */
  const pierceNeed = act >= 3 ? 5 : (act === 2 ? 4 : 3);
  const comboNeed = Math.min(20, Math.max(8, Math.round(((st.starCombo || 14) * 0.42))));
  const styleNeed = act >= 3 ? 6000 : 3000;
  const styleLbl = styleNeed >= 6000 ? '수' : '갑';
  const slot2Pool = [
    { id: 'multiHit', label: '일섬 ' + pierceNeed + '기 동시 관통', target: pierceNeed },
    { id: 'combo', label: '최대 ' + comboNeed + '콤보 달성', target: comboNeed },
    { id: 'styleScore', label: '기예 등급 ' + styleLbl + ' (' + styleNeed.toLocaleString() + ') 달성', target: styleNeed }
  ];
  const m2 = slot2Pool[Math.floor(r / 3) % slot2Pool.length];

  /* 3) 전술·핵심 메카닉 임무 — 구식 불가 제스처 제거 및 현재 전투 시스템 직결 */
  const parryNeed = act >= 3 ? 3 : (act === 2 ? 2 : 1);
  const cleaveNeed = act >= 3 ? 5 : (act === 2 ? 4 : 3);
  const slot3Pool = [
    { id: 'parry', label: '칼집 패링 ' + parryNeed + '회 성공', target: parryNeed },
    { id: 'shapeKill_bolt', shape: 'bolt', label: '3단 꺾기 일섬으로 3기 처치', target: 3 },
    { id: 'poiseBreak', label: '보스 자세 붕괴 1회', target: 1 }
  ];
  if (id >= 2) {
    slot3Pool.push({ id: 'cleaveKill', label: '참 필살기로 ' + cleaveNeed + '기 처치', target: cleaveNeed });
  } else {
    slot3Pool.push({ id: 'kills', label: '귀물 15기 처치', target: 15 });
  }
  if (act >= 2) {
    slot3Pool.push({ id: 'justParry', label: '완벽 패링 1회 성공', target: 1 });
    slot3Pool.push({ id: 'schoolInit', label: '유파 입문(3중첩) 달성', target: 3 });
  }
  const m3 = slot3Pool[Math.floor(r / 7) % slot3Pool.length];

  return [
    Object.assign({}, m1),
    Object.assign({}, m2),
    Object.assign({}, m3)
  ];
}

export function evalRunMissions(missions, S, maxHpVal) {
  const list = Array.isArray(missions) ? missions : [];
  if (!list.length || !S) return { items: [], doneCount: 0, total: 0 };
  let doneCount = 0;
  const items = list.map(function (m) {
    let cur = 0;
    let done = false;
    if (m.id === 'maxHits') {
      cur = S.hits || 0;
      done = cur <= m.target;
    } else if (m.id === 'minHpPct') {
      cur = Math.round(((S.hp || 0) / Math.max(1, maxHpVal || 1)) * 100);
      done = cur >= m.target;
    } else if (m.id === 'noHitStreak') {
      cur = Math.floor(S.noHitStreakMax || 0);
      done = cur >= m.target;
    } else if (m.id === 'multiHit') {
      cur = S.maxMultiHit || 0;
      done = cur >= m.target;
    } else if (m.id === 'combo') {
      cur = S.comboMax || 0;
      done = cur >= m.target;
    } else if (m.id === 'styleScore') {
      cur = Math.floor(S.styleScore || 0);
      done = cur >= m.target;
    } else if (m.id === 'parry') {
      cur = S.parryOkN || 0;
      done = cur >= m.target;
    } else if (m.id === 'justParry') {
      cur = S.justParryN || 0;
      done = cur >= m.target;
    } else if (m.id === 'poiseBreak') {
      cur = S.poiseBreaksN || 0;
      done = cur >= m.target;
    } else if (m.id === 'schoolInit') {
      const syn = computeSchoolSynergies(
        function (k) { return (S.upLv && S.upLv[k]) || 0; },
        function (k) { return (S.elemLv && S.elemLv[k]) || 0; }
      );
      let mx = 0;
      for (let i = 0; i < syn.length; i++) {
        if ((syn[i].total || 0) > mx) mx = syn[i].total || 0;
      }
      cur = Math.min(m.target, mx);
      done = syn.some(function (x) { return x.tier >= 1; });
    } else if (m.id === 'cleaveKill') {
      cur = S.cleaveKills || 0;
      done = cur >= m.target;
    } else if (m.id === 'kills') {
      cur = S.kills || 0;
      done = cur >= m.target;
    } else if (m.shape) {
      cur = (S.shapeKills && S.shapeKills[m.shape]) || 0;
      done = cur >= m.target;
    }
    if (done) doneCount++;
    const prog = m.id === 'maxHits'
      ? (cur + '/' + m.target + '회')
      : (m.id === 'minHpPct'
        ? (Math.max(0, cur) + '%')
        : (m.id === 'noHitStreak'
          ? (Math.min(cur, m.target) + '/' + m.target + '초')
          : (m.id === 'styleScore'
            ? (Math.min(cur, m.target).toLocaleString() + '/' + m.target.toLocaleString())
            : (Math.min(cur, m.target) + '/' + m.target))));
    return { id: m.id, label: m.label, cur: cur, target: m.target, done: done, prog: prog };
  });
  return { items: items, doneCount: doneCount, total: items.length };
}
