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
    save.coins = (save.coins || 0) + m.coins;
    save.ink = (save.ink || 0) + m.ink;
    unlocked.push(m);
  }
  return unlocked;
}

export function activeTitleOf(save) {
  if (!save || !Array.isArray(save.titles) || !save.titles.length) return '';
  return save.titles[save.titles.length - 1];
}
