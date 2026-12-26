/* v2/js/modules/retention.js — 심안: 묵검 v1.21 오늘의 수련 · 7일 출석 · 막별 별 상자 · 도감 마일스톤 */

import {
  DAILY_QUEST_POOL,
  dailyQuestsForDate,
  ATTENDANCE_REWARDS,
  STAR_CHESTS,
  CODEX_MILESTONES
} from '../meta.js';
import { grantEnergy, ENERGY_ATTEND_BONUS, ENERGY_DAILY_QUEST_BONUS } from './energySystem.js?v=v625';
import { syncEnergy, energyMaxFor } from './energySystem.js?v=v625';
import { CODEX_ESSENCE_DEFS, ensureCodexEssence } from '../meta.js';
import { computeCombatPower } from './economy.js';
import { DAILY_DUNGEONS, DAILY_DUNGEON_MAX_RUNS, TRIAL_ALL_SCHOOLS, ensureDungeonState, isDungeonUnlocked, dungeonUnlockedStep, dungeonSelectedStep, setDungeonSelectedStep, trialScheduleForDate, isTrialSchoolFeatured, resolveTrialSchool, dungeonRewardsFor, dungeonClearsToday, dungeonCostForNextRun, formatDungeonRewardLabel } from './dailyDungeon.js?v=v625';
import { grantSeasonPassXp, claimSeasonPassTier, claimAllSeasonPassFree, countClaimablePassTiers, renderSeasonPassHtml } from './seasonPass.js?v=v625';
import { medallionUrl, medallionMeta } from './levelUpUi.js?v=v625';
import { DUNGEON_LOADOUT_SKILLS, bossKeyForDungeon, getDungeonBossStats, tierPointBudget, loadoutPointsUsed, getSavedLoadout, saveDungeonLoadout, recommendedLoadoutFor, activeEvosForLoadout } from './dungeonLoadout.js?v=v625';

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
  if (countClaimablePassTiers(save) > 0) return true;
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
  grantSeasonPassXp(save, 40);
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

export function claimAllCodexMilestones(save, dateKey, currentPct) {
  ensureDailyFresh(save, dateKey);
  let count = 0;
  let coins = 0;
  let ink = 0;
  const pcts = [];
  for (let i = 0; i < CODEX_MILESTONES.length; i++) {
    const m = CODEX_MILESTONES[i];
    const got = claimCodexMilestoneReward(save, dateKey, m.pct, currentPct);
    if (got) {
      count++;
      coins += got.coins || 0;
      ink += got.ink || 0;
      pcts.push(m.pct);
    }
  }
  return { count, coins, ink, pcts };
}

let _dailyTab = 'dungeon';
let _trialSchoolPick = '';
let _loadoutDungeonId = '';
let _focusedDungeonId = 'vault';
const DUNGEON_ICONS = { vault: 'ico_dg_vault.webp', furnace: 'ico_dg_furnace.webp', archive: 'ico_dg_archive.webp', trial: 'ico_dg_trial.webp' };

function renderLoadoutModal(opts) {
  const { save, dungeonId, trialSchool, tier, onStartDungeon, onSaveChange } = opts;
  const ov = typeof document !== 'undefined' ? document.getElementById('ov-loadout') : null;
  const titleEl = typeof document !== 'undefined' ? document.getElementById('loadoutTitle') : null;
  const bodyEl = typeof document !== 'undefined' ? document.getElementById('loadoutBody') : null;
  if (!ov || !bodyEl) return;
  if (!dungeonId || !isDungeonUnlocked(save, dungeonId)) {
    ov.classList.remove('show');
    return;
  }
  const bKey = bossKeyForDungeon(dungeonId, trialSchool);
  const bStats = getDungeonBossStats(bKey, tier);
  const budget = tierPointBudget(tier);
  const ld = getSavedLoadout(save, bKey, tier);
  const used = loadoutPointsUsed(ld);
  const rem = Math.max(0, budget - used);
  const evos = activeEvosForLoadout(ld);
  if (titleEl) titleEl.textContent = bStats.profile.name + ' · 비경 진법 (' + bStats.step + '단계)';

  const evoHtml = evos.length
    ? evos.map((e) => '<span class="ld-evo-tag">' + e.name + '</span>').join('')
    : '<span class="ld-evo-none">원소·연쇄 조합 시 진화 발동</span>';

  const cardsHtml = DUNGEON_LOADOUT_SKILLS.map((sk) => {
    const lv = ld[sk.id] || 0;
    const max = sk.maxLv || 5;
    const meta = medallionMeta(sk.id);
    const ico = medallionUrl(sk.id);
    return '<div class="ld-card' + (lv > 0 ? ' active' : '') + '" style="--ld-acc:' + meta.accent + '">' +
      '<button type="button" class="ld-card-hit" data-lact="inc" data-sk="' + sk.id + '"' + (lv >= max || rem <= 0 ? ' disabled' : '') + ' aria-label="' + sk.name + ' 강화">' +
        '<span class="ld-card-lv">' + lv + '/' + max + '</span>' +
        '<img class="ld-med-img" src="' + ico + '" alt="" width="40" height="40" decoding="async">' +
        '<span class="ld-card-name">' + sk.name + '</span>' +
      '</button>' +
      '<div class="ld-card-ctrl">' +
        '<button type="button" class="ld-pm" data-lact="dec" data-sk="' + sk.id + '"' + (lv <= 0 ? ' disabled' : '') + '>-</button>' +
        '<button type="button" class="ld-pm" data-lact="inc" data-sk="' + sk.id + '"' + (lv >= max || rem <= 0 ? ' disabled' : '') + '>+</button>' +
      '</div></div>';
  }).join('');

  bodyEl.innerHTML =
    '<div class="ld-top-bar">' +
      '<div class="ld-top-info"><small>' + bStats.profile.gimmickDesc + '</small><div class="ld-evos">' + evoHtml + '</div></div>' +
      '<span class="ld-pts">남은 ' + rem + '/' + budget + ' Pt</span>' +
    '</div>' +
    '<div class="ld-grid-4">' + cardsHtml + '</div>' +
    '<div class="ld-bar">' +
      '<button type="button" class="btn ld-sub-btn" data-lact="rec">추천 배분</button>' +
      '<button type="button" class="btn ld-sub-btn" data-lact="clear">초기화</button>' +
      '<button type="button" class="btn primary ld-go-btn" data-lact="go">출전</button>' +
    '</div>' +
    '<button type="button" class="btn ld-close-btn" data-lact="close">닫기</button>';

  ov.classList.add('show');
  ov.onclick = function (ev) { if (ev.target === ov) { _loadoutDungeonId = ''; ov.classList.remove('show'); if (onSaveChange) onSaveChange(); } };
  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-lact]'), function (btn) {
    btn.addEventListener('click', function () {
      const act = btn.getAttribute('data-lact');
      const skId = btn.getAttribute('data-sk');
      if (act === 'close') {
        _loadoutDungeonId = '';
        ov.classList.remove('show');
        if (onSaveChange) onSaveChange();
      } else if (act === 'rec') {
        saveDungeonLoadout(save, bKey, recommendedLoadoutFor(bKey, tier), tier);
        if (onSaveChange) onSaveChange();
      } else if (act === 'clear') {
        save.dungeonLoadouts = save.dungeonLoadouts || {};
        save.dungeonLoadouts[bKey] = { dmg: 0 };
        if (onSaveChange) onSaveChange();
      } else if (act === 'inc' || act === 'dec') {
        const curLd = Object.assign({}, getSavedLoadout(save, bKey, tier));
        curLd[skId] = Math.max(0, (curLd[skId] || 0) + (act === 'inc' ? 1 : -1));
        saveDungeonLoadout(save, bKey, curLd, tier);
        if (onSaveChange) onSaveChange();
      } else if (act === 'go' && onStartDungeon) {
        _loadoutDungeonId = '';
        ov.classList.remove('show');
        onStartDungeon(dungeonId, { tier: tier, trialSchool: dungeonId === 'trial' ? trialSchool : null });
      }
    });
  });
}

export function renderDailyView(opts) {
  if (opts && opts.initialTab) _dailyTab = opts.initialTab;
  const { save, dateKey, coinsEl, inkEl, steelEl, jadeEl, tabsEl, bodyEl, onClaimAttendance, onClaimQuest, onClaimChest, onClaimAll, onStartDungeon, onSaveChange } = opts;
  ensureDailyFresh(save, dateKey);
  ensureDungeonState(save, dateKey);
  ensureCodexEssence(save);
  if (coinsEl) coinsEl.textContent = (save.coins || 0).toLocaleString();
  if (inkEl) inkEl.textContent = save.ink || 0;
  if (steelEl) steelEl.textContent = save.steel || 0;
  if (jadeEl) jadeEl.textContent = save.jade || 0;
  if (typeof document !== 'undefined') {
    const de = document.getElementById('dailyEnergy');
    if (de) { const es = syncEnergy(save, Date.now(), dateKey); de.textContent = es.cur + '/' + energyMaxFor(save); }
  }
  if (!bodyEl) return;

  const attDays = save.attend.days || 0;
  const canAtt = attDays < 7 && save.attend.lastDate !== dateKey;
  const activeQs = dailyQuestsForDate(dateKey);
  const canQuest = activeQs.some(function (q) { return !save.daily.claimed[q.id] && (save.daily.prog[q.id] || 0) >= q.goal; });
  let readyChests = 0;
  for (let a = 1; a <= 4; a++) {
    const st0 = actStarTotalOf(save, a);
    for (let j = 0; j < STAR_CHESTS.length; j++) {
      if (!save.starChests[a + ':' + STAR_CHESTS[j].stars] && st0 >= STAR_CHESTS[j].stars) readyChests++;
    }
  }
  const hasRewardClaim = canAtt || canQuest || readyChests > 0;
  const passClaimCnt = countClaimablePassTiers(save);
  if (_dailyTab === 'quest' || _dailyTab === 'attend') _dailyTab = 'rewards';
  if (_dailyTab !== 'dungeon' && _dailyTab !== 'rewards' && _dailyTab !== 'pass') _dailyTab = 'dungeon';

  if (tabsEl) {
    tabsEl.hidden = false;
    tabsEl.innerHTML =
      '<button type="button" data-dtab="dungeon" class="' + (_dailyTab === 'dungeon' ? 'on' : '') + '">일일 비경</button>' +
      '<button type="button" data-dtab="rewards" class="' + (_dailyTab === 'rewards' ? 'on' : '') + '">출석 · 수련' + (hasRewardClaim ? '<span class="tab-dot"></span>' : '') + '</button>' +
      '<button type="button" data-dtab="pass" class="' + (_dailyTab === 'pass' ? 'on' : '') + '">수련록' + (passClaimCnt > 0 ? '<span class="tab-dot"></span>' : '') + '</button>';
    Array.prototype.forEach.call(tabsEl.querySelectorAll('button[data-dtab]'), function (tb) {
      tb.addEventListener('click', function () {
        _dailyTab = tb.getAttribute('data-dtab') || 'dungeon';
        if (onSaveChange) onSaveChange();
      });
    });
  }

  const out = [];
  const myPow = computeCombatPower(save);
  const sched = trialScheduleForDate(dateKey);
  const activeTrial = resolveTrialSchool(dateKey, _trialSchoolPick);
  _trialSchoolPick = activeTrial;

  if (_dailyTab === 'dungeon') {
    const firstUnlocked = DAILY_DUNGEONS.find(function (d) { return isDungeonUnlocked(save, d.id); });
    if (!_focusedDungeonId || !isDungeonUnlocked(save, _focusedDungeonId)) {
      _focusedDungeonId = firstUnlocked ? firstUnlocked.id : 'vault';
    }
    const focStep = dungeonSelectedStep(save, _focusedDungeonId);
    const focBKey = bossKeyForDungeon(_focusedDungeonId, _focusedDungeonId === 'trial' ? activeTrial : null);
    const focStats = getDungeonBossStats(focBKey, focStep - 1);
    const trialPills = TRIAL_ALL_SCHOOLS.map(function (scId) {
      const ed = CODEX_ESSENCE_DEFS[scId];
      const active = scId === activeTrial;
      const feat = isTrialSchoolFeatured(dateKey, scId);
      return '<button type="button" class="dg-tr-pill' + (active ? ' on' : '') + (feat ? ' feat' : '') + '" data-dact="trial-school" data-sc="' + scId + '">' +
        '<img class="ui-ico" src="assets/ui/' + ed.ico + '?v=v625" alt="" width="14" height="14"><span>' + ed.name.split(' ')[0] + (feat ? '<em class="dg-feat-tag">+25%</em>' : '') + '</span></button>';
    }).join('');

    out.push('<div class="daily-sec dg-sec-1">' +
      '<div class="dg-meta-line dg5-top-bar">' +
        '<span class="dg-pow-pill">내 전투력 <b>' + myPow.toLocaleString() + '</b></span>' +
        '<button type="button" class="dg-ld-btn dg5-shared-ld' + (_loadoutDungeonId ? ' on' : '') + '" data-dact="ld-open" data-did="' + _focusedDungeonId + '">' +
          '<img class="ui-ico ui-ico-sm" src="assets/ui/ico_dg_loadout.webp?v=v625" alt="" width="14" height="14"><span>진법 설정 (' + focStats.points + 'Pt)</span>' +
        '</button>' +
      '</div>' +
      '<div class="dg-4grid dg4-list">');

    DAILY_DUNGEONS.forEach(function (dg) {
      const unlocked = isDungeonUnlocked(save, dg.id);
      const bKey0 = bossKeyForDungeon(dg.id, dg.id === 'trial' ? activeTrial : null);
      const bPort0 = 'assets/portraits/portrait_dungeon_' + bKey0 + '.webp?v=v625';
      if (!unlocked) {
        out.push('<div class="dg4-card locked">' +
          '<img class="dg4-port is-lock" src="' + bPort0 + '" alt="' + dg.name + '" width="48" height="54">' +
          '<div class="dg4-info"><div class="dg4-top"><b>' + dg.name + '</b><span class="dg4-status is-lock">' + dg.unlockStage + '장 해금</span></div>' +
          '<div class="dg4-sub">' + dg.useHint + '</div></div>' +
        '</div>');
        return;
      }
      const maxOpen = dungeonUnlockedStep(save, dg.id);
      const step = dungeonSelectedStep(save, dg.id);
      const tierIdx = step - 1;
      const bKey = bossKeyForDungeon(dg.id, dg.id === 'trial' ? activeTrial : null);
      const bStats = getDungeonBossStats(bKey, tierIdx);
      const clears = dungeonClearsToday(save, dg.id, dateKey);
      const cost = dungeonCostForNextRun(save, dg.id, dateKey);
      const rw = dungeonRewardsFor(dg.id, tierIdx, dg.id === 'trial' ? activeTrial : null, dateKey);
      const rwLbl = formatDungeonRewardLabel(rw);
      const done = cost === null;
      const tagTxt = done ? '완료' : (cost === 0 ? '무료' : ('기력 ' + cost));
      const ed = CODEX_ESSENCE_DEFS[activeTrial];
      const subTag = dg.id === 'trial'
        ? (ed.name + ' ' + rw.essence + (rw.featuredBonus ? ' (+25%)' : ''))
        : rwLbl;
      const powCls = myPow >= bStats.recPower ? 'ok' : 'hard';
      const powMark = myPow >= bStats.recPower ? '▲' : '▼';
      const trialHtml = dg.id === 'trial'
        ? ('<div class="dg-trial-strip dg4-trial-inline"><div class="dg-tr-pills">' + trialPills + '</div></div>')
        : '';

      out.push('<div class="dg4-card' + (done ? ' done' : '') + (_focusedDungeonId === dg.id ? ' focused' : '') + '" data-did-card="' + dg.id + '">' +
        '<div class="dg4-main">' +
          '<img class="dg4-port" src="' + bPort0 + '" alt="' + bStats.profile.name + '" width="48" height="54">' +
          '<div class="dg4-info">' +
            '<div class="dg4-top"><b>' + dg.name + '</b><span class="dg4-status' + (done ? ' is-done' : (cost === 0 ? ' is-free' : '')) + '">' + tagTxt + ' ' + clears + '/' + DAILY_DUNGEON_MAX_RUNS + '</span></div>' +
            '<div class="dg4-reward">' + subTag + '</div>' +
            '<div class="dg4-ctrl-row">' +
              '<div class="dg-step-row dg4-step">' +
                '<button type="button" class="dg-step-btn" data-dact="step-prev" data-did="' + dg.id + '"' + (step <= 1 ? ' disabled' : '') + ' aria-label="이전 단계">◀</button>' +
                '<span class="dg-step-val">' + step + '단계</span>' +
                '<button type="button" class="dg-step-btn" data-dact="step-next" data-did="' + dg.id + '"' + (step >= maxOpen ? ' disabled' : '') + ' aria-label="다음 단계">▶</button>' +
              '</div>' +
              '<span class="dg4-pow ' + powCls + '">권장 ' + bStats.recPower.toLocaleString() + ' ' + powMark + '</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn' + (done ? '' : ' primary') + ' dg4-go-btn" data-dact="dungeon" data-did="' + dg.id + '"' + (done ? ' disabled' : '') + '>' + (done ? '완료' : '도전') + '</button>' +
        '</div>' +
        trialHtml +
      '</div>');
    });
    out.push('</div></div>');
  } else if (_dailyTab === 'pass') {
    out.push(renderSeasonPassHtml(save));
  } else {
    out.push('<div class="daily-sec dg-sec-2"><h3>7일 출석 (' + attDays + '/7일 · 수령 시 기력 +' + ENERGY_ATTEND_BONUS + ')</h3><div class="att-7strip">');
    ATTENDANCE_REWARDS.forEach(function (rw) {
      const done = rw.day <= attDays;
      const isNext = canAtt && rw.day === attDays + 1;
      out.push('<button type="button" class="att-7cell' + (done ? ' claimed' : '') + (isNext ? ' today' : '') + '"' + (isNext ? ' data-dact="att"' : ' disabled') + '><b>' + rw.day + '일</b><span>' + (done ? '완료' : (rw.day === 7 ? '검기' : rw.label.split(' ')[0])) + '</span></button>');
    });
    out.push('</div></div>');

    out.push('<div class="daily-sec dg-sec-3"><h3>오늘의 수련 (완료당 기력 +' + ENERGY_DAILY_QUEST_BONUS + ')</h3><div class="dq-compact-list">');
    activeQs.forEach(function (q) {
      const cur = Math.min(q.goal, save.daily.prog[q.id] || 0);
      const done = !!save.daily.claimed[q.id];
      const ready = !done && cur >= q.goal;
      out.push('<div class="dq-row"><span><b>' + q.name + '</b> (' + cur + '/' + q.goal + ')</span>' +
        '<button type="button" class="btn mini' + (ready ? ' primary' : '') + '" data-dact="quest" data-qid="' + q.id + '"' + (ready ? '' : ' disabled') + '>' + (done ? '수령됨' : (ready ? '받기' : (q.coins + '엽전'))) + '</button></div>');
    });
    out.push('</div></div>');

    out.push('<div class="claim-all-bar"><div class="claim-all-left"><img class="ui-ico ui-ico-lg" src="assets/ui/ico_chest.webp?v=v625" alt="" width="32" height="32"><div><b>막별 별 보물함 · 일일 보상</b><span>' + (readyChests > 0 ? ('열 수 있는 보물함 ' + readyChests + '개 대기 중') : '출석·수련·보물함을 한 번에 수령') + '</span></div></div>' +
      '<button type="button" class="btn primary claim-all-btn" data-dact="claim-all"' + (hasRewardClaim ? '' : ' disabled') + '>' + (hasRewardClaim ? '일괄 수령' : '수령 완료') + '</button></div>');
  }

  bodyEl.innerHTML = out.join('');
  renderLoadoutModal({
    save, dungeonId: _dailyTab === 'dungeon' ? _loadoutDungeonId : '',
    trialSchool: activeTrial,
    tier: _loadoutDungeonId ? (dungeonSelectedStep(save, _loadoutDungeonId) - 1) : 0,
    onStartDungeon, onSaveChange
  });
  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-dact]'), function (b) {
    b.addEventListener('click', function () {
      const a = b.getAttribute('data-dact');
      const did = b.getAttribute('data-did');
      if (a === 'att' && onClaimAttendance) onClaimAttendance();
      else if (a === 'quest' && onClaimQuest) onClaimQuest(b.getAttribute('data-qid'));
      else if (a === 'chest' && onClaimChest) onClaimChest(+b.getAttribute('data-actno'), +b.getAttribute('data-stars'));
      else if (a === 'claim-all' && onClaimAll) onClaimAll();
      else if (a === 'pass-claim') { const tr = Number(b.getAttribute('data-tier') || 0); const r = claimSeasonPassTier(save, tr); if (r.ok && onSaveChange) onSaveChange(); }
      else if (a === 'pass-claim-all') { const r = claimAllSeasonPassFree(save); if (r.ok && onSaveChange) onSaveChange(); }
      else if (a === 'step-prev' && did) { _focusedDungeonId = did; setDungeonSelectedStep(save, did, dungeonSelectedStep(save, did) - 1); if (onSaveChange) onSaveChange(); }
      else if (a === 'step-next' && did) { _focusedDungeonId = did; setDungeonSelectedStep(save, did, dungeonSelectedStep(save, did) + 1); if (onSaveChange) onSaveChange(); }
      else if (a === 'trial-school') { _focusedDungeonId = 'trial'; _trialSchoolPick = b.getAttribute('data-sc') || 'flash'; if (onSaveChange) onSaveChange(); }
      else if (a === 'ld-open' && did) { _loadoutDungeonId = (_loadoutDungeonId === did ? '' : did); if (onSaveChange) onSaveChange(); }
      else if (a === 'ld-close') { _loadoutDungeonId = ''; if (onSaveChange) onSaveChange(); }
      else if (a === 'ld-rec' && _loadoutDungeonId) {
        const tIdx = dungeonSelectedStep(save, _loadoutDungeonId) - 1;
        const bk = bossKeyForDungeon(_loadoutDungeonId, activeTrial);
        saveDungeonLoadout(save, bk, recommendedLoadoutFor(bk, tIdx), tIdx);
        if (onSaveChange) onSaveChange();
      } else if (a === 'ld-clear' && _loadoutDungeonId) {
        const bk = bossKeyForDungeon(_loadoutDungeonId, activeTrial);
        save.dungeonLoadouts = save.dungeonLoadouts || {};
        save.dungeonLoadouts[bk] = { dmg: 0 };
        if (onSaveChange) onSaveChange();
      } else if ((a === 'ld-inc' || a === 'ld-dec') && _loadoutDungeonId) {
        const tIdx = dungeonSelectedStep(save, _loadoutDungeonId) - 1;
        const bk = bossKeyForDungeon(_loadoutDungeonId, activeTrial);
        const skId = b.getAttribute('data-sk');
        const curLd = Object.assign({}, getSavedLoadout(save, bk, tIdx));
        curLd[skId] = Math.max(0, (curLd[skId] || 0) + (a === 'ld-inc' ? 1 : -1));
        saveDungeonLoadout(save, bk, curLd, tIdx);
        if (onSaveChange) onSaveChange();
      } else if (a === 'dungeon' && onStartDungeon && did) {
        const tIdx = dungeonSelectedStep(save, did) - 1;
        onStartDungeon(did, { tier: tIdx, trialSchool: did === 'trial' ? activeTrial : null });
      }
    });
  });
}
