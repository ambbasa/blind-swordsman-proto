import assert from 'node:assert/strict';
import { DAILY_QUESTS, STAR_CHESTS, CODEX_MILESTONES, ATTENDANCE_REWARDS } from '../../v2/js/meta.js';
import { claimDailyQuestReward, claimCodexMilestoneReward, claimStarChestReward, claimAttendanceReward } from '../../v2/js/modules/retention.js';
import { ENERGY_DAILY_QUEST_BONUS } from '../../v2/js/modules/energySystem.js';

import { RUN_UPGRADES } from '../../v2/js/modules/upgrades.js';
import { rollUpgradePicks } from '../../v2/js/modules/runUpgrades.js';

const day = '2026-12-01';
const progress = Object.fromEntries(DAILY_QUESTS.map(q => [q.id, q.goal]));
const stars = Object.fromEntries(Array.from({length: 16}, (_, i) => [i + 1, 3]));
const rewards = DAILY_QUESTS.map(q => ({ reward: { ...q, energy: ENERGY_DAILY_QUEST_BONUS }, claim: save => claimDailyQuestReward(save, day, q.id) }));
for (let act = 1; act <= 4; act++) {
  for (const chest of STAR_CHESTS) {
    rewards.push({reward: chest, claim: save => claimStarChestReward(save, day, act, chest.stars)});
  }
}
for (const ms of CODEX_MILESTONES) {
  rewards.push({reward: ms, claim: save => claimCodexMilestoneReward(save, day, ms.pct, 100)});
}

// Enumerate every subset of the simultaneously available one-time claims.
// Reverse the claim order on odd masks; re-claim every selected reward.
for (let mask = 0; mask < 2 ** rewards.length; mask++) {
  const save = {coins: 11, ink: 7, stars, daily: {date: day, prog: progress, claimed: {}}};
  let coins = 11, ink = 7;
  for (let j = 0; j < rewards.length; j++) {
    const i = mask % 2 ? rewards.length - 1 - j : j;
    if (!(mask & (1 << i))) continue;
    const {reward, claim} = rewards[i];
    assert.deepEqual(claim(save), reward);
    assert.equal(claim(save), null);
    coins += reward.coins || 0; ink += reward.ink || 0;
  }
  assert.equal(save.coins, coins);
  assert.equal(save.ink, ink);
  // Each eligible attendance day must remain independently claimable with
  // every quest/chest/codex combination. Start from the same pre-claim wallet.
  for (const attendance of ATTENDANCE_REWARDS) {
    const combined = {...save, attend: {days: attendance.day - 1, lastDate: ''}};
    assert.equal(claimAttendanceReward(combined, day).reward, attendance);
    assert.equal(claimAttendanceReward(combined, day), null);
    assert.equal(combined.coins, coins + attendance.coins);
    assert.equal(combined.ink, ink + attendance.ink);
    if (attendance.trail) assert.equal(combined.trails.equipped, attendance.trail);
  }
}
for (let act = 1; act <= 4; act++) {
  for (let distribution = 0; distribution < 256; distribution++) {
    const earned = {};
    for (let i = 0; i < 4; i++) earned[(act - 1) * 4 + i + 1] = (distribution >> (2 * i)) & 3;
    const total = Object.values(earned).reduce((a, b) => a + b, 0);
    for (const chest of STAR_CHESTS) {
      assert.equal(Boolean(claimStarChestReward({stars: earned}, day, act, chest.stars)), total >= chest.stars);
    }
  }
}
for (const q of DAILY_QUESTS) {
  for (let n = 0; n <= q.goal + 1; n++) {
    const save = {daily:{date:day,prog:{[q.id]:n},claimed:{}}};
    assert.equal(Boolean(claimDailyQuestReward(save,day,q.id)), n >= q.goal);
  }
}
for (let pct = 0; pct <= 100; pct++) {
  for (const ms of CODEX_MILESTONES) {
    assert.equal(Boolean(claimCodexMilestoneReward({}, day, ms.pct, pct)), pct >= ms.pct);
  }
}
const save = {trails:{}};
let coins = 0, ink = 0;
for (const reward of ATTENDANCE_REWARDS) {
  const date = 'day-' + reward.day;
  assert.equal(claimAttendanceReward(save, date).reward, reward);
  assert.equal(claimAttendanceReward(save, date), null);
  coins += reward.coins; ink += reward.ink;
  assert.equal(save.coins || 0, coins); assert.equal(save.ink || 0, ink);
}
assert.equal(save.trails.equipped, ATTENDANCE_REWARDS.at(-1).trail);
assert.equal(claimAttendanceReward(save, 'day-8'), null);
console.log('PASS: ' + 2 ** rewards.length + ' claim subsets x 8 attendance states; 1024 act-star distributions; quest, codex and attendance boundaries');


// Exhausted pools may offer fewer than three cards, never a locked element.
const elements = ['ice', 'fire', 'poison'];
for (const slots of [1, 2]) {
  for (let mask = 0; mask < 8; mask++) {
    const owned = elements.filter((id, i) => mask & (1 << i));
    if (owned.length > slots) continue;
    for (const remaining of [null, ...RUN_UPGRADES.map(u => u.id)]) {
      const lv = id => {
        const card = RUN_UPGRADES.find(u => u.id === id);
        if (elements.includes(id) && !owned.includes(id)) return 0;
        return card.maxLv - Number(remaining === id);
      };
      const allowed = RUN_UPGRADES.filter(u => !['perfect','reson'].includes(u.id)
        && lv(u.id) < u.maxLv && (!elements.includes(u.id) || owned.includes(u.id) || owned.length < slots));
      const picks = rollUpgradePicks(3, lv, lv, slots === 2).map(u => u.id);
      assert.equal(new Set(picks).size, Math.min(3, allowed.length));
      assert.ok(picks.every(id => allowed.some(u => u.id === id)));
    }
  }
}


// The base campaign collection, not retired entries or endless chapter IDs, gates completion.
const meta = await import('../../v2/js/meta.js');
const { EVO_RECIPES } = await import('../../v2/js/modules/upgrades.js');
const flags = ids => Object.fromEntries(ids.map(id => [id, 1]));
const collection = {codex: {
  mon: flags(meta.MON_CODE.map(m => m.id)),
  boss: flags(Array.from({length: 16}, (_, i) => i + 1)),
  evo: flags(EVO_RECIPES.filter(r => !['cheonjong','myriadBell'].includes(r.key)).map(r => r.key)),
  pat: flags(['sweep','charge','volley','slam','kiai','clones'])
}};
assert.equal(meta.codexTotalPct(collection), 100);
for (const key of Object.keys(collection.codex)) {
  for (const id of Object.keys(collection.codex[key])) {
    collection.codex[key][id] = 0;
    assert.ok(meta.codexTotalPct(collection) < 100);
    collection.codex[key][id] = 1;
  }
}
assert.ok(claimCodexMilestoneReward(collection,day,100,meta.codexTotalPct(collection)));
Object.assign(collection.codex.pat, flags(['chant','veil','shrink','seal']));
Object.assign(collection.codex.evo, flags(['cheonjong','myriadBell']));
assert.equal(meta.codexTotalPct(collection), 100);
assert.equal(claimCodexMilestoneReward(collection,day,100,100), null);
