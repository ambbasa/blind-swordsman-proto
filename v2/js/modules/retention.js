/* v2/js/modules/retention.js — 심안: 묵검 v1.21 오늘의 수련 · 7일 출석 · 막별 별 상자 · 도감 마일스톤 */

import {
  DAILY_QUESTS,
  DAILY_QUEST_POOL,
  dailyQuestsForDate,
  ATTENDANCE_REWARDS,
  STAR_CHESTS,
  CODEX_MILESTONES
} from '../meta.js';
import { ACT_NAMES } from './stages.js';
import { getCosmeticSvg } from './itemArt.js';
import { grantEnergy, ENERGY_ATTEND_BONUS, ENERGY_DAILY_QUEST_BONUS } from './energySystem.js?v=v468';
import { DAILY_DUNGEONS, DUNGEON_TIER_NAMES, DAILY_DUNGEON_MAX_RUNS, ensureDungeonState, dungeonTierForSave, dungeonRewardsFor, dungeonClearsToday, dungeonCostForNextRun, formatDungeonRewardLabel } from './dailyDungeon.js?v=v468';

export function ensureDailyFresh(save, dateKey) {
  save.daily = save.daily || { date: dateKey, prog: {}, claimed: {} };
  if (!save.daily.prog) save.daily.prog = {};
  if (!save.daily.claimed) save.daily.claimed = {};
  if (save.daily.date !== dateKey) {
    save.daily = { date: dateKey, prog: {}, claimed: {} };
  }
  save.attend = save.attend || { days: 0, lastDate: '' };
  save.starChests = save.starChests || {};
  save.codexClaimed = save.codexClaimed || {};
}

export function bumpDailyProgress(save, dateKey, qid, delta) {
  ensureDailyFresh(save, dateKey);
  save.daily.prog[qid] = (save.daily.prog[qid] || 0) + (delta || 1);
}

export function actStarTotalOf(save, actNo) {
  let sum = 0;
  for (let s = (actNo - 1) * 4 + 1; s <= actNo * 4; s++) {
    sum += (save.stars && save.stars[s]) || 0;
  }
  return sum;
}

export function hasClaimableRetentionOf(save, dateKey) {
  ensureDailyFresh(save, dateKey);
  if ((save.attend.days || 0) < 7 && save.attend.lastDate !== dateKey) return true;
  const activeQs = dailyQuestsForDate(dateKey);
  for (let i = 0; i < activeQs.length; i++) {
    const q = activeQs[i];
    if (!save.daily.claimed[q.id] && (save.daily.prog[q.id] || 0) >= q.goal) return true;
  }
  for (let a = 1; a <= 4; a++) {
    const st = actStarTotalOf(save, a);
    for (let j = 0; j < STAR_CHESTS.length; j++) {
      const k = a + ':' + STAR_CHESTS[j].stars;
      if (!save.starChests[k] && st >= STAR_CHESTS[j].stars) return true;
    }
  }
  return false;
}

export function claimAttendanceReward(save, dateKey) {
  ensureDailyFresh(save, dateKey);
  if (save.attend.lastDate === dateKey || (save.attend.days || 0) >= 7) return null;
  const nextDay = (save.attend.days || 0) + 1;
  const rw = ATTENDANCE_REWARDS[nextDay - 1];
  if (!rw) return null;
  save.attend.days = nextDay;
  save.attend.lastDate = dateKey;
  if (rw.coins) save.coins = (save.coins || 0) + rw.coins;
  if (rw.ink) save.ink = (save.ink || 0) + rw.ink;
  if (rw.trail) {
    save.trails = save.trails || {};
    save.trails.owned = save.trails.owned || { ink: 1 };
    save.trails.owned[rw.trail] = 1;
    save.trails.equipped = rw.trail;
  }
  grantEnergy(save, ENERGY_ATTEND_BONUS, Date.now(), dateKey);
  return { day: nextDay, reward: rw, energy: ENERGY_ATTEND_BONUS };
}

export function claimDailyQuestReward(save, dateKey, qid) {
  ensureDailyFresh(save, dateKey);
  const q = DAILY_QUEST_POOL.find((x) => x.id === qid);
  if (!q || save.daily.claimed[qid] || (save.daily.prog[qid] || 0) < q.goal) return null;
  save.daily.claimed[qid] = 1;
  save.coins = (save.coins || 0) + (q.coins || 0);
  save.ink = (save.ink || 0) + (q.ink || 0);
  grantEnergy(save, ENERGY_DAILY_QUEST_BONUS, Date.now(), dateKey);
  return Object.assign({}, q, { energy: ENERGY_DAILY_QUEST_BONUS });
}

export function claimStarChestReward(save, dateKey, actNo, reqStars) {
  ensureDailyFresh(save, dateKey);
  if (!Number.isInteger(actNo) || actNo < 1 || actNo > 4) return null;
  const key = actNo + ':' + reqStars;
  const ch = STAR_CHESTS.find((x) => x.stars === reqStars);
  if (!ch || save.starChests[key] || actStarTotalOf(save, actNo) < reqStars) return null;
  save.starChests[key] = 1;
  save.coins = (save.coins || 0) + (ch.coins || 0);
  save.ink = (save.ink || 0) + (ch.ink || 0);
  return ch;
}

export function claimAllRetentionRewards(save, dateKey) {
  ensureDailyFresh(save, dateKey);
  let coins = 0, ink = 0, energy = 0, count = 0;
  const att = claimAttendanceReward(save, dateKey);
  if (att) {
    coins += (att.reward && att.reward.coins) || 0;
    ink += (att.reward && att.reward.ink) || 0;
    energy += att.energy || 0;
    count++;
  }
  const activeQs = dailyQuestsForDate(dateKey);
  for (let i = 0; i < activeQs.length; i++) {
    const qr = claimDailyQuestReward(save, dateKey, activeQs[i].id);
    if (qr) { coins += qr.coins || 0; ink += qr.ink || 0; energy += qr.energy || 0; count++; }
  }
  for (let a = 1; a <= 4; a++) {
    for (let j = 0; j < STAR_CHESTS.length; j++) {
      const cr = claimStarChestReward(save, dateKey, a, STAR_CHESTS[j].stars);
      if (cr) { coins += cr.coins || 0; ink += cr.ink || 0; count++; }
    }
  }
  return count > 0 ? { count: count, coins: coins, ink: ink, energy: energy } : null;
}

export function claimCodexMilestoneReward(save, dateKey, pct, currentPct) {
  ensureDailyFresh(save, dateKey);
  const ms = CODEX_MILESTONES.find((x) => x.pct === pct);
  if (!ms || save.codexClaimed[pct] || currentPct < pct) return null;
  save.codexClaimed[pct] = 1;
  save.coins = (save.coins || 0) + (ms.coins || 0);
  save.ink = (save.ink || 0) + (ms.ink || 0);
  return ms;
}

let _dailyTab = 'dungeon';
const DUNGEON_ICONS = { vault: 'ico_dg_vault.webp', furnace: 'ico_dg_furnace.webp', archive: 'ico_dg_archive.webp' };
export function renderDailyView(opts) {
  if (opts && opts.initialTab) _dailyTab = opts.initialTab;
  const { save, dateKey, coinsEl, inkEl, steelEl, jadeEl, tabsEl, bodyEl, onClaimAttendance, onClaimQuest, onClaimChest, onClaimAll, onStartDungeon } = opts;
  ensureDailyFresh(save, dateKey);
  ensureDungeonState(save, dateKey);
  if (coinsEl) coinsEl.textContent = (save.coins || 0).toLocaleString();
  if (inkEl) inkEl.textContent = save.ink || 0;
  if (steelEl) steelEl.textContent = save.steel || 0;
  if (jadeEl) jadeEl.textContent = save.jade || 0;
  if (!bodyEl) return;

  const attDays = save.attend.days || 0;
  const canAtt = attDays < 7 && save.attend.lastDate !== dateKey;
  const activeQs = dailyQuestsForDate(dateKey);
  const canQuest = activeQs.some(function (q) { return !save.daily.claimed[q.id] && (save.daily.prog[q.id] || 0) >= q.goal; });
  let canChest = false;
  for (let a = 1; a <= 4 && !canChest; a++) {
    const st0 = actStarTotalOf(save, a);
    for (let j = 0; j < STAR_CHESTS.length; j++) {
      if (!save.starChests[a + ':' + STAR_CHESTS[j].stars] && st0 >= STAR_CHESTS[j].stars) { canChest = true; break; }
    }
  }
  if (tabsEl) tabsEl.hidden = true;
  const out = [];
  const tier = dungeonTierForSave(save);
  const tierName = DUNGEON_TIER_NAMES[tier] || '초급';
  out.push('<div class="daily-sec dg-sec-1"><h3>① 일일 비경 · ' + tierName + ' (90초 · 1회차 무료)</h3><div class="dg-3grid">');
  DAILY_DUNGEONS.forEach(function (dg) {
    const clears = dungeonClearsToday(save, dg.id, dateKey);
    const cost = dungeonCostForNextRun(save, dg.id, dateKey);
    const rwLbl = formatDungeonRewardLabel(dungeonRewardsFor(dg.id, tier));
    const done = cost === null;
    const tagTxt = done ? '완료' : (cost === 0 ? '무료' : ('기력 ' + cost));
    const icoFile = DUNGEON_ICONS[dg.id] || 'ico_dg_vault.webp';
    out.push('<button type="button" class="dg-tile' + (done ? ' done' : '') + '" data-dact="dungeon" data-did="' + dg.id + '"' + (done ? ' disabled' : '') + '>' +
      '<img class="ui-ico ui-ico-xl" src="assets/ui/' + icoFile + '?v=v468" alt="" width="38" height="38">' +
      '<b>' + dg.name + '</b><small>' + rwLbl + '</small><span class="dg-tag">' + tagTxt + ' (' + clears + '/' + DAILY_DUNGEON_MAX_RUNS + ')</span></button>');
  });
  out.push('</div></div>');

  out.push('<div class="daily-sec dg-sec-2"><h3>② 7일 출석 (' + attDays + '/7일 · 수령 시 기력 +' + ENERGY_ATTEND_BONUS + ')</h3><div class="att-7strip">');
  ATTENDANCE_REWARDS.forEach(function (rw) {
    const done = rw.day <= attDays;
    const isNext = canAtt && rw.day === attDays + 1;
    out.push('<button type="button" class="att-7cell' + (done ? ' claimed' : '') + (isNext ? ' today' : '') + '"' + (isNext ? ' data-dact="att"' : ' disabled') + '><b>' + rw.day + '일</b><span>' + (done ? '완료' : (rw.day === 7 ? '검기' : rw.label.split(' ')[0])) + '</span></button>');
  });
  out.push('</div></div>');

  out.push('<div class="daily-sec dg-sec-3"><h3>③ 오늘의 수련 (완료당 기력 +' + ENERGY_DAILY_QUEST_BONUS + ')</h3><div class="dq-compact-list">');
  activeQs.forEach(function (q) {
    const cur = Math.min(q.goal, save.daily.prog[q.id] || 0);
    const done = !!save.daily.claimed[q.id];
    const ready = !done && cur >= q.goal;
    out.push('<div class="dq-row"><span><b>' + q.name + '</b> (' + cur + '/' + q.goal + ')</span>' +
      '<button type="button" class="btn mini' + (ready ? ' primary' : '') + '" data-dact="quest" data-qid="' + q.id + '"' + (ready ? '' : ' disabled') + '>' + (done ? '수령됨' : (ready ? '받기' : (q.coins + '엽전'))) + '</button></div>');
  });
  out.push('</div></div>');

  let readyChests = 0;
  for (let a = 1; a <= 4; a++) {
    const st = actStarTotalOf(save, a);
    for (let j = 0; j < STAR_CHESTS.length; j++) {
      if (!save.starChests[a + ':' + STAR_CHESTS[j].stars] && st >= STAR_CHESTS[j].stars) readyChests++;
    }
  }
  const hasAnyClaim = canAtt || canQuest || readyChests > 0;
  out.push('<div class="claim-all-bar"><div class="claim-all-left"><img class="ui-ico ui-ico-lg" src="assets/ui/ico_chest.webp?v=v468" alt="" width="32" height="32"><div><b>막별 별 보물함 · 일일 보상</b><span>' + (readyChests > 0 ? ('열 수 있는 보물함 ' + readyChests + '개 대기 중') : '출석·수련·보물함을 한 번에 수령') + '</span></div></div>' +
    '<button type="button" class="btn primary claim-all-btn" data-dact="claim-all"' + (hasAnyClaim ? '' : ' disabled') + '>' + (hasAnyClaim ? '모두 받기' : '수령 완료') + '</button></div>');

  bodyEl.innerHTML = out.join('');
  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-dact]'), function (b) {
    b.addEventListener('click', function () {
      const a = b.getAttribute('data-dact');
      if (a === 'att' && onClaimAttendance) onClaimAttendance();
      else if (a === 'quest' && onClaimQuest) onClaimQuest(b.getAttribute('data-qid'));
      else if (a === 'chest' && onClaimChest) onClaimChest(+b.getAttribute('data-actno'), +b.getAttribute('data-stars'));
      else if (a === 'claim-all' && onClaimAll) onClaimAll();
      else if (a === 'dungeon' && onStartDungeon) onStartDungeon(b.getAttribute('data-did'));
    });
  });
}
