/* v2/js/modules/dungeonLoadout.js — 심안: 묵검 v469 일일 비경 전용 특성 프리셋(비경 진법) + 보스 밸런스 프로파일 */

import { RUN_UPGRADES, EVO_RECIPES } from './upgrades.js';

export const DUNGEON_TIER_POINTS = Object.freeze([10, 14, 18, 22]);

export const DUNGEON_LOADOUT_SKILL_IDS = Object.freeze([
  'dmg', 'dash', 'width', 'charge', 'ring',
  'perfect', 'parry', 'counter',
  'fire', 'ice', 'poison', 'ward', 'echo', 'inkstep'
]);

export const DUNGEON_LOADOUT_SKILLS = Object.freeze(
  DUNGEON_LOADOUT_SKILL_IDS
    .map((id) => RUN_UPGRADES.find((u) => u.id === id))
    .filter(Boolean)
);

/* 일일 비경 등급별 기준 보스 체력·강인도·공격력·권장 전투력 (0초 보스 직행 + 10/14/18/22Pt 진법 기준) */
export const DUNGEON_TIER_BALANCE = Object.freeze([
  Object.freeze({ tier: 0, name: '초급', points: 10, baseHp: 5400,  poise: 6.0,  dmgMul: 0.78, recPower: 150 }),
  Object.freeze({ tier: 1, name: '중급', points: 14, baseHp: 11800, poise: 8.0,  dmgMul: 0.86, recPower: 380 }),
  Object.freeze({ tier: 2, name: '상급', points: 18, baseHp: 21500, poise: 10.0, dmgMul: 0.94, recPower: 820 }),
  Object.freeze({ tier: 3, name: '극급', points: 22, baseHp: 31500, poise: 11.5, dmgMul: 1.00, recPower: 1650 })
]);

/* 보스(비경)별 고유 기믹 및 전투 보정 (hpMul/poiseMul은 보스 성격별 미세 조정) */
export const DUNGEON_BOSS_PROFILES = Object.freeze({
  vault: Object.freeze({
    key: 'vault', name: '도깨비 금고지기', hpMul: 0.96, poiseMul: 0.95, dmgMul: 0.95,
    gimmickTag: '쾌속 토벌', gimmickDesc: '연쇄 꺾기 피해 +15% · 90초 내 신속 격파',
    mod: Object.freeze({ chainBonus: 0.15 })
  }),
  furnace: Object.freeze({
    key: 'furnace', name: '먹샘 화로 수호귀', hpMul: 1.04, poiseMul: 1.05, dmgMul: 1.02,
    gimmickTag: '강인도 격파', gimmickDesc: '그로기·빈틈 피해 +20% · 패링 자세 파괴 효율 상승',
    mod: Object.freeze({ weakBonus: 0.20, parryPoiseBonus: 0.20 })
  }),
  archive: Object.freeze({
    key: 'archive', name: '옛 서고 문지기', hpMul: 0.88, poiseMul: 0.92, dmgMul: 1.00,
    gimmickTag: '정교한 일섬', gimmickDesc: '정확한 획·참 충전 효율 +20%',
    mod: Object.freeze({ chargeBonus: 0.20 })
  }),
  trial_flash: Object.freeze({
    key: 'trial_flash', school: 'flash', name: '섬광의 수호귀', hpMul: 0.94, poiseMul: 0.92, dmgMul: 1.04,
    gimmickTag: '월 · 섬광 시련', gimmickDesc: '치명타 피해 +25% · 빠른 연쇄 공방',
    mod: Object.freeze({ critDmgBonus: 0.25 })
  }),
  trial_flame: Object.freeze({
    key: 'trial_flame', school: 'flame', name: '업화의 수호귀', hpMul: 1.02, poiseMul: 1.00, dmgMul: 1.06,
    gimmickTag: '화 · 화염 시련', gimmickDesc: '패링 반격 일섬 +25% · 화염 폭발 호응',
    mod: Object.freeze({ riposteBonus: 0.25 })
  }),
  trial_frost: Object.freeze({
    key: 'trial_frost', school: 'frost', name: '만년설 수호귀', hpMul: 0.98, poiseMul: 1.08, dmgMul: 0.96,
    gimmickTag: '수 · 빙결 시련', gimmickDesc: '패링 강인도 파쇄 +35% · 단단한 빙갑 돌파',
    mod: Object.freeze({ parryPoiseBonus: 0.35 })
  }),
  trial_poison: Object.freeze({
    key: 'trial_poison', school: 'poison', name: '맹독의 수호귀', hpMul: 1.00, poiseMul: 0.98, dmgMul: 1.02,
    gimmickTag: '목 · 맹독 시련', gimmickDesc: '꺾기 피니시·중독 피해 +25%',
    mod: Object.freeze({ finisherBonus: 0.25, poisonBonus: 0.25 })
  }),
  trial_shadow: Object.freeze({
    key: 'trial_shadow', school: 'shadow', name: '묵영의 수호귀', hpMul: 0.92, poiseMul: 0.94, dmgMul: 1.04,
    gimmickTag: '금 · 묵영 시련', gimmickDesc: '배후·잔영 타격 피해 +30%',
    mod: Object.freeze({ backstabBonus: 0.30 })
  })
});

export function bossKeyForDungeon(dungeonId, trialSchool) {
  if (dungeonId === 'trial') {
    const sc = trialSchool || 'flash';
    return 'trial_' + sc;
  }
  return DUNGEON_BOSS_PROFILES[dungeonId] ? dungeonId : 'vault';
}

export function getDungeonBossStats(bossKey, tier) {
  const idx = Math.max(0, Math.min(DUNGEON_TIER_BALANCE.length - 1, tier | 0));
  const tb = DUNGEON_TIER_BALANCE[idx];
  const prof = DUNGEON_BOSS_PROFILES[bossKey] || DUNGEON_BOSS_PROFILES.vault;
  return {
    tier: idx,
    tierName: tb.name,
    points: tb.points,
    recPower: tb.recPower,
    maxHp: Math.round(tb.baseHp * prof.hpMul),
    poiseMax: +(tb.poise * prof.poiseMul).toFixed(2),
    dmgMul: +(tb.dmgMul * prof.dmgMul).toFixed(3),
    profile: prof
  };
}

export function tierPointBudget(tier) {
  const idx = Math.max(0, Math.min(DUNGEON_TIER_POINTS.length - 1, tier | 0));
  return DUNGEON_TIER_POINTS[idx];
}

export function loadoutPointsUsed(map) {
  let sum = 0;
  if (!map || typeof map !== 'object') return 0;
  for (let i = 0; i < DUNGEON_LOADOUT_SKILLS.length; i++) {
    const sk = DUNGEON_LOADOUT_SKILLS[i];
    const v = Math.max(0, Math.min(sk.maxLv || 5, Math.floor(Number(map[sk.id] || 0))));
    sum += v;
  }
  return sum;
}

export function sanitizeLoadout(map, tier) {
  const budget = tierPointBudget(tier);
  const out = {};
  let rem = budget;
  if (!map || typeof map !== 'object') return out;
  for (let i = 0; i < DUNGEON_LOADOUT_SKILLS.length && rem > 0; i++) {
    const sk = DUNGEON_LOADOUT_SKILLS[i];
    const req = Math.max(0, Math.min(sk.maxLv || 5, Math.floor(Number(map[sk.id] || 0))));
    const take = Math.min(req, rem);
    if (take > 0) {
      out[sk.id] = take;
      rem -= take;
    }
  }
  return out;
}

/* 보스별 맞춤 추천 배분 우선순위 (진화 레시피를 자연스럽게 완성하도록 설계) */
const RECOMMENDED_ORDERS = Object.freeze({
  vault:        ['dash', 'fire', 'dmg', 'dash', 'fire', 'dmg', 'charge', 'width', 'dmg', 'echo', 'dmg', 'dash', 'fire', 'echo', 'dmg', 'charge', 'width', 'ward', 'dmg', 'echo', 'perfect', 'ward'],
  furnace:      ['parry', 'counter', 'dash', 'parry', 'counter', 'dash', 'dmg', 'dmg', 'charge', 'dmg', 'ice', 'width', 'dmg', 'width', 'ward', 'dmg', 'parry', 'counter', 'charge', 'dmg', 'ward', 'echo'],
  archive:      ['dash', 'charge', 'ice', 'dash', 'charge', 'dmg', 'fire', 'dmg', 'dash', 'echo', 'dmg', 'width', 'dmg', 'width', 'echo', 'charge', 'dmg', 'perfect', 'ward', 'echo', 'dmg', 'ward'],
  trial_flash:  ['dash', 'fire', 'dmg', 'dash', 'echo', 'dmg', 'charge', 'echo', 'dmg', 'dash', 'perfect', 'echo', 'dmg', 'fire', 'width', 'dmg', 'charge', 'perfect', 'dash', 'dmg', 'ward', 'fire'],
  trial_flame:  ['fire', 'dash', 'dmg', 'fire', 'dash', 'parry', 'counter', 'dmg', 'parry', 'counter', 'fire', 'dmg', 'charge', 'dmg', 'dash', 'ward', 'dmg', 'echo', 'charge', 'ward', 'dmg', 'echo'],
  trial_frost:  ['ice', 'width', 'dash', 'width', 'parry', 'counter', 'dash', 'parry', 'counter', 'dmg', 'charge', 'dmg', 'charge', 'ice', 'dmg', 'ward', 'dmg', 'dash', 'dmg', 'ward', 'ice', 'parry'],
  trial_poison: ['poison', 'charge', 'dash', 'poison', 'charge', 'dmg', 'dash', 'poison', 'dmg', 'inkstep', 'dmg', 'poison', 'inkstep', 'dash', 'dmg', 'width', 'poison', 'echo', 'dmg', 'ward', 'inkstep', 'echo'],
  trial_shadow: ['dash', 'fire', 'inkstep', 'dmg', 'dash', 'echo', 'inkstep', 'dmg', 'charge', 'echo', 'dmg', 'dash', 'inkstep', 'dmg', 'perfect', 'fire', 'dmg', 'charge', 'ward', 'perfect', 'dmg', 'ward']
});

export function recommendedLoadoutFor(bossKey, tier) {
  const budget = tierPointBudget(tier);
  const order = RECOMMENDED_ORDERS[bossKey] || RECOMMENDED_ORDERS.vault;
  const maxById = {};
  for (let i = 0; i < DUNGEON_LOADOUT_SKILLS.length; i++) {
    maxById[DUNGEON_LOADOUT_SKILLS[i].id] = DUNGEON_LOADOUT_SKILLS[i].maxLv || 5;
  }
  const out = {};
  let used = 0;
  for (let i = 0; i < order.length && used < budget; i++) {
    const id = order[i];
    const cur = out[id] || 0;
    if (cur < (maxById[id] || 5)) {
      out[id] = cur + 1;
      used++;
    }
  }
  return out;
}

export function getSavedLoadout(save, bossKey, tier) {
  const store = (save && save.dungeonLoadouts && typeof save.dungeonLoadouts === 'object') ? save.dungeonLoadouts : {};
  const raw = store[bossKey];
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) {
    return recommendedLoadoutFor(bossKey, tier);
  }
  return sanitizeLoadout(raw, tier);
}

export function saveDungeonLoadout(save, bossKey, map, tier) {
  if (!save || typeof save !== 'object') return {};
  if (!save.dungeonLoadouts || typeof save.dungeonLoadouts !== 'object') save.dungeonLoadouts = {};
  const clean = sanitizeLoadout(map, tier);
  save.dungeonLoadouts[bossKey] = clean;
  return clean;
}

export function activeEvosForLoadout(map) {
  const lv = (id) => (map && map[id]) || 0;
  const out = [];
  for (let i = 0; i < EVO_RECIPES.length; i++) {
    const r = EVO_RECIPES[i];
    if (r.bell || !r.a || r.a.length === 0) continue;
    const aNeed = r.aLv || 1;
    const bNeed = r.bLv || 1;
    const aOk = r.a.some((k) => lv(k) >= aNeed);
    const bOk = lv(r.b) >= bNeed;
    if (aOk && bOk) out.push(r);
  }
  return out;
}

export function initDailyDungeonRun(rt, opts) {
  rt.S.dailyDungeon = opts.dailyDungeon;
  rt.S.dungeonTier = opts.dungeonTier | 0;
  rt.S.dungeonTrialSchool = opts.dungeonTrialSchool || null;
  rt.S.dungeonBossKey = bossKeyForDungeon(opts.dailyDungeon, rt.S.dungeonTrialSchool);
  rt.S.dungeonBossStats = getDungeonBossStats(rt.S.dungeonBossKey, rt.S.dungeonTier);
  rt.S.dungeonBossMod = rt.S.dungeonBossStats.profile.mod || {};
  rt.S.timeLeft = rt.DAILY_DUNGEON_TIME_SEC || 90;
  rt.S.bossAt = 0;
  rt.S.charge = Math.max(rt.S.charge || 0, 50);
}

export function applyDailyDungeonLoadout(rt) {
  const ld = getSavedLoadout(rt.save, rt.S.dungeonBossKey, rt.S.dungeonTier);
  if (!rt.applyUpgrade || !ld) return;
  const prevToast = rt.toast;
  rt.toast = function () {};
  try {
    Object.keys(ld).forEach(function (k) {
      const n = ld[k] | 0;
      for (let i = 0; i < n; i++) rt.applyUpgrade(k, true);
    });
  } finally { rt.toast = prevToast; }
}

export function applyDungeonBossOverride(rt, boss, opts, fallbackHp) {
  if (rt.S && rt.S.dailyDungeon && rt.S.dungeonBossStats && opts.hp == null) {
    boss.maxHp = rt.S.dungeonBossStats.maxHp;
    boss.poiseMax = rt.S.dungeonBossStats.poiseMax;
    boss.poise = boss.poiseMax;
    boss.dungeonDmgMul = rt.S.dungeonBossStats.dmgMul;
  } else {
    boss.maxHp = fallbackHp;
  }
}
