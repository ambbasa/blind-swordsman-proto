import { rewardCoinsOf } from './currencyUnify.js?v=v666';
/* v2/js/modules/samsaraRanks.js
 * 심안: 묵검 v294 — Phase E 윤회(17장+) 마일스톤 칭호·검기 스킨 해금 & 스테이지/보스전 S/A/B 최고 랭크 기록
 * Zero CJK Hanja, 순수 함수 + 기존 세이브 100% 하위 호환
 */

export const SAMSARA_MILESTONES = Object.freeze([
  Object.freeze({
    id: 'samsara_1', stage: 32, cycle: 1,
    title: '윤회의 검객',
    trailId: 'samsara_lotus', trailName: '백련 금박검기',
    coins: 1500, ink: 30
  }),
  Object.freeze({
    id: 'samsara_2', stage: 48, cycle: 2,
    title: '혈월의 심판자',
    trailId: 'samsara_crimson', trailName: '혈월 홍련검기',
    coins: 2500, ink: 50
  }),
  Object.freeze({
    id: 'samsara_3', stage: 64, cycle: 3,
    title: '무극 심안검제',
    trailId: 'samsara_abyss', trailName: '심연 비취검기',
    coins: 4000, ink: 80
  })
]);

const GRADE_VAL = { S: 4, A: 3, B: 2, C: 1 };

/**
 * 스테이지/보스전 최고 랭크(S/A/B/C), 최단 시간, 최소 피격 기록을 save.bossRanks에 영구 저장.
 */
export function recordBossRank(save, stageNo, grade, sec, hits) {
  if (!save || !stageNo || !grade) return { bestGrade: grade || 'C', isNewBest: false };
  const key = String(stageNo | 0);
  save.bossRanks = save.bossRanks || {};
  const prev = save.bossRanks[key];
  const gVal = GRADE_VAL[grade] || 1;
  const prevVal = prev ? (GRADE_VAL[prev.grade] || 0) : 0;
  const cleanSec = Math.max(1, Math.round(Number(sec) || 0));
  const cleanHits = Math.max(0, (hits | 0) || 0);

  let isNewBest = false;
  if (!prev) {
    save.bossRanks[key] = { grade, bestSec: cleanSec, bestHits: cleanHits };
    isNewBest = true;
  } else {
    if (gVal > prevVal) { prev.grade = grade; isNewBest = true; }
    if (cleanSec < (prev.bestSec || 99999)) { prev.bestSec = cleanSec; isNewBest = true; }
    if (cleanHits < (prev.bestHits == null ? 999 : prev.bestHits)) prev.bestHits = cleanHits;
  }
  return { bestGrade: save.bossRanks[key].grade, isNewBest, record: save.bossRanks[key] };
}

/**
 * 윤회 결전(32/48/64장) 최초 돌파 시 칭호 + 전용 검기 스킨 + 재화 보상 지급 (중복 지급 방지).
 */
export function grantSamsaraMilestones(save, clearedStageNo) {
  if (!save || !clearedStageNo || clearedStageNo < 32) return [];
  save.samsaraRewards = save.samsaraRewards || {};
  save.titles = Array.isArray(save.titles) ? save.titles : [];
  save.trails = save.trails || { owned: { ink: 1 }, equipped: 'ink' };
  save.trails.owned = save.trails.owned || { ink: 1 };
  const unlocked = [];
  for (let i = 0; i < SAMSARA_MILESTONES.length; i++) {
    const m = SAMSARA_MILESTONES[i];
    if (clearedStageNo < m.stage || save.samsaraRewards[m.id]) continue;
    save.samsaraRewards[m.id] = 1;
    if (save.titles.indexOf(m.title) < 0) save.titles.push(m.title);
    save.trails.owned[m.trailId] = 1;
    save.coins = (save.coins || 0) + rewardCoinsOf(m);
    unlocked.push(m);
  }
  return unlocked;
}

export const TITLE_CATALOG = Object.freeze([
  Object.freeze({ id: '윤회의 검객',    rarity: '윤회', desc: '1윤회 결전(32장) 돌파 달성 칭호', accent: '#ffe69a' }),
  Object.freeze({ id: '혈월의 심판자',  rarity: '윤회', desc: '2윤회 결전(48장) 돌파 달성 칭호', accent: '#ff7084' }),
  Object.freeze({ id: '무극 심안검제',  rarity: '전설', desc: '3윤회 결전(64장) 돌파 달성 칭호', accent: '#52f0d4' }),
  Object.freeze({ id: '무극 토벌자',    rarity: '전설', desc: '보스 러시 16보스 연속 완파 칭호', accent: '#ffd25a' })
]);

export function equipTitle(save, title) {
  if (!save) return false;
  if (!title) { save.equippedTitle = ''; return true; }
  const owned = Array.isArray(save.titles) ? save.titles : [];
  if (owned.indexOf(title) < 0) return false;
  save.equippedTitle = title;
  return true;
}

export function activeTitleOf(save) {
  if (!save || !Array.isArray(save.titles) || !save.titles.length) return '';
  if (save.equippedTitle && save.titles.indexOf(save.equippedTitle) >= 0) return save.equippedTitle;
  return save.titles[save.titles.length - 1];
}


/* v428 4대 막 보스 영구 인장 (4/8/12/16장 격파 등급 B→1단, A→2단, S→3단 영구 각인) */
export const BOSS_SEALS = Object.freeze([
  Object.freeze({
    id: 'act1', act: 1, stage: 4,
    name: '도깨비 대장의 인장', bossName: '도깨비 대장',
    portrait: 'portrait_dokkaebi', accent: '#ff7c44',
    tiers: [0.06, 0.12, 0.20], statKey: 'riposteAdd',
    descOf: (t) => t > 0 ? ('패링 반격 피해 +' + Math.round([6, 12, 20][t - 1]) + '%') : '4장 격파 시 해금 (패링 반격 피해)'
  }),
  Object.freeze({
    id: 'act2', act: 2, stage: 8,
    name: '구미호의 인장', bossName: '구미호',
    portrait: 'portrait_gumiho', accent: '#ff8ad4',
    tiers: [0.03, 0.06, 0.10], statKey: 'critAdd',
    descOf: (t) => t > 0 ? ('실시간 기예 치명타 +' + Math.round([3, 6, 10][t - 1]) + '%') : '8장 격파 시 해금 (기예 치명타)'
  }),
  Object.freeze({
    id: 'act3', act: 3, stage: 12,
    name: '저승사자의 인장', bossName: '저승사자',
    portrait: 'portrait_jeoseung', accent: '#a88bff',
    tiers: [0.06, 0.12, 0.20], statKey: 'poiseAdd',
    descOf: (t) => t > 0 ? ('보스 자세 타격 +' + Math.round([6, 12, 20][t - 1]) + '%') : '12장 격파 시 해금 (보스 자세 타격)'
  }),
  Object.freeze({
    id: 'act4', act: 4, stage: 16,
    name: '이무기 용왕의 인장', bossName: '이무기 용왕',
    portrait: 'portrait_imugi', accent: '#52f0c8',
    tiers: [0.05, 0.10, 0.16], statKey: 'dmgAdd',
    descOf: (t) => t > 0 ? ('모든 일섬 피해 +' + Math.round([5, 10, 16][t - 1]) + '% · 참 충전 +10%') : '16장 격파 시 해금 (모든 일섬 피해·참 충전)'
  })
]);

export function sealTierForGrade(grade) {
  if (grade === 'S') return 3;
  if (grade === 'A') return 2;
  if (grade === 'B') return 1;
  return 0;
}

export function unlockBossSeal(save, stageNo, grade) {
  if (!save || !stageNo) return null;
  const st = stageNo | 0;
  const seal = BOSS_SEALS.find((s) => s.stage === st || (st > 16 && ((st - 1) % 16) + 1 === s.stage));
  if (!seal) return null;
  const targetTier = Math.max(1, sealTierForGrade(grade));
  save.bossSeals = save.bossSeals || {};
  const prevTier = Math.max(0, Math.min(3, Number(save.bossSeals[seal.id] || 0)));
  const newTier = Math.max(prevTier, targetTier);
  save.bossSeals[seal.id] = newTier;
  return { seal, prevTier, newTier, upgraded: newTier > prevTier };
}

export function bossSealBonuses(save) {
  const map = (save && save.bossSeals) || {};
  let dmgAdd = 0, critAdd = 0, poiseAdd = 0, riposteAdd = 0, chargeAdd = 0, unlockedCount = 0;
  for (let i = 0; i < BOSS_SEALS.length; i++) {
    const s = BOSS_SEALS[i];
    const t = Math.max(0, Math.min(3, Number(map[s.id] || 0)));
    if (t <= 0) continue;
    unlockedCount++;
    const v = s.tiers[t - 1] || 0;
    if (s.statKey === 'riposteAdd') riposteAdd += v;
    else if (s.statKey === 'critAdd') critAdd += v;
    else if (s.statKey === 'poiseAdd') poiseAdd += v;
    else if (s.statKey === 'dmgAdd') { dmgAdd += v; chargeAdd += 0.10; }
  }
  return {
    dmgMul: 1 + dmgAdd,
    critAdd,
    poiseAdd,
    riposteAdd,
    chargeAdd,
    unlockedCount,
    maxCount: BOSS_SEALS.length
  };
}
