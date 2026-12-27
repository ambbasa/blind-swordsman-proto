import { rewardCoinsOf } from './currencyUnify.js?v=v642';
/* v2/js/modules/seasonPass.js
 * 심안: 묵검 — 제1기 윤회 수련록 (30단계 비전투·윤리형 시즌 패스 + 먹옥 스키마)
 * 100% P2W 배제: 유료 트랙 미리보기는 순수 치장·연출·편의성 전용, 무료 트랙은 즉시 수령 가능.
 */

export const SEASON_PASS_ID = 'S1';
export const SEASON_PASS_NAME = '제1기 · 윤회 수련록';
export const SEASON_PASS_MAX_TIER = 30;
export const SEASON_PASS_XP_PER_TIER = 280;

const ESSENCE_ROTATION = ['flash', 'flame', 'frost', 'poison', 'shadow'];

/* v637: 프리미엄(수련 패스) 트랙 출시 플래그. 결제 연동 전에는 false 로 두고 UI에서 숨긴다. */
export const PASS_PREMIUM_ENABLED = false;

/* v637: 무료 트랙 보상 곡선 재설계.
 * 기존에는 옛 재화(백련철·영옥 1 = 4,000엽전) 환산 때문에 3의 배수 단이 32,000, 10의 배수 단이 80,800으로 튀었다.
 * 1단 1,400엽전에서 시작해 매 단 +120, 5의 배수 마일스톤(5·10·15·20·25·30단)은 +300으로 소폭 강조 → 항상 단조 증가. */
export const SEASON_PASS_CURVE = Object.freeze({ base: 1400, step: 120, milestoneStep: 300, milestoneEvery: 5 });

export function seasonPassFreeCoinsForTier(tier) {
  const t = Math.max(1, Math.min(SEASON_PASS_MAX_TIER, Math.floor(Number(tier) || 1)));
  let coins = SEASON_PASS_CURVE.base;
  for (let i = 2; i <= t; i++) {
    coins += (i % SEASON_PASS_CURVE.milestoneEvery === 0) ? SEASON_PASS_CURVE.milestoneStep : SEASON_PASS_CURVE.step;
  }
  return coins;
}

export function isSeasonPassMilestone(tier) {
  const t = Math.floor(Number(tier) || 0);
  return t > 0 && t % SEASON_PASS_CURVE.milestoneEvery === 0;
}

function buildSeasonPassTiers() {
  const tiers = [];
  for (let t = 1; t <= SEASON_PASS_MAX_TIER; t++) {
    const title = t === 30 ? '초대 수련자' : undefined;
    const freeCoins = seasonPassFreeCoinsForTier(t);
    const free = { label: (title ? ('칭호 「' + title + '」 · ') : '') + '엽전 ' + freeCoins.toLocaleString(), coins: freeCoins };
    if (title) free.title = title;

    let premLabel;
    if (t === 30) premLabel = '시즌 한정 보상';
    else if (t === 20) premLabel = '시즌 한정 보상';
    else if (t === 10) premLabel = '시즌 한정 참 컷인 「금박 일섬」';
    else if (t % 5 === 0) premLabel = '엽전 1,000';
    else premLabel = '엽전 300';

    tiers.push(Object.freeze({
      tier: t,
      needXp: t * SEASON_PASS_XP_PER_TIER,
      free: Object.freeze(free),
      milestone: isSeasonPassMilestone(t),
      premPreview: premLabel
    }));
  }
  return Object.freeze(tiers);
}

export const SEASON_PASS_TIERS = buildSeasonPassTiers();

export function newSeasonPassState() {
  return {
    seasonId: SEASON_PASS_ID,
    xp: 0,
    claimedFree: {},
    claimedPrem: {},
    premiumUnlocked: false,
    monthlyActive: false
  };
}

export function ensureSeasonPass(save) {
  if (!save || typeof save !== 'object') return newSeasonPassState();
  if (!Number.isFinite(save.jadeInk) || save.jadeInk < 0) save.jadeInk = 0;
  if (!save.seasonPass || typeof save.seasonPass !== 'object') {
    save.seasonPass = newSeasonPassState();
  }
  const sp = save.seasonPass;
  if (sp.seasonId !== SEASON_PASS_ID) {
    sp.seasonId = SEASON_PASS_ID;
    sp.xp = 0;
    sp.claimedFree = {};
    sp.claimedPrem = {};
  }
  if (!Number.isFinite(sp.xp) || sp.xp < 0) sp.xp = 0;
  else sp.xp = Math.floor(sp.xp);
  if (!sp.claimedFree || typeof sp.claimedFree !== 'object') sp.claimedFree = {};
  if (!sp.claimedPrem || typeof sp.claimedPrem !== 'object') sp.claimedPrem = {};
  sp.premiumUnlocked = !!sp.premiumUnlocked;
  sp.monthlyActive = !!sp.monthlyActive;
  return sp;
}

export function seasonPassTierOf(xp) {
  const n = Math.max(0, Math.floor(Number(xp || 0)));
  return Math.min(SEASON_PASS_MAX_TIER, Math.floor(n / SEASON_PASS_XP_PER_TIER));
}

export function grantSeasonPassXp(save, amount) {
  if (!save || typeof save !== 'object') return { added: 0, xp: 0, tier: 0, tieredUp: false };
  const sp = ensureSeasonPass(save);
  const add = Math.max(0, Math.floor(Number(amount || 0)));
  const maxXp = SEASON_PASS_MAX_TIER * SEASON_PASS_XP_PER_TIER;
  const prevTier = seasonPassTierOf(sp.xp);
  sp.xp = Math.min(maxXp, sp.xp + add);
  const nextTier = seasonPassTierOf(sp.xp);
  return { added: add, xp: sp.xp, tier: nextTier, tieredUp: nextTier > prevTier };
}

export function countClaimablePassTiers(save) {
  if (!save) return 0;
  const sp = ensureSeasonPass(save);
  const curTier = seasonPassTierOf(sp.xp);
  let cnt = 0;
  for (let t = 1; t <= curTier; t++) {
    if (!sp.claimedFree[t]) cnt++;
  }
  return cnt;
}

function applyFreeReward(save, rw) {
  if (!rw) return;
  const coinGain = rewardCoinsOf(rw);
  if (coinGain) save.coins = (save.coins || 0) + coinGain;
  if (rw.title) {
    save.titles = Array.isArray(save.titles) ? save.titles : [];
    if (save.titles.indexOf(rw.title) < 0) save.titles.push(rw.title);
  }
}

export function claimSeasonPassTier(save, tier) {
  if (!save) return { ok: false, reason: 'invalid' };
  const t = Math.floor(Number(tier || 0));
  if (t < 1 || t > SEASON_PASS_MAX_TIER) return { ok: false, reason: 'invalid' };
  const sp = ensureSeasonPass(save);
  const curTier = seasonPassTierOf(sp.xp);
  if (curTier < t) return { ok: false, reason: 'locked', curTier };
  if (sp.claimedFree[t]) return { ok: false, reason: 'claimed' };
  const def = SEASON_PASS_TIERS[t - 1];
  sp.claimedFree[t] = 1;
  applyFreeReward(save, def.free);
  return { ok: true, tier: t, reward: def.free };
}

export function claimAllSeasonPassFree(save) {
  if (!save) return { ok: false, count: 0 };
  const sp = ensureSeasonPass(save);
  const curTier = seasonPassTierOf(sp.xp);
  let count = 0, coins = 0, ink = 0, steel = 0, jade = 0, jadeInk = 0;
  for (let t = 1; t <= curTier; t++) {
    if (sp.claimedFree[t]) continue;
    const res = claimSeasonPassTier(save, t);
    if (res.ok && res.reward) {
      count++;
      coins += res.reward.coins || 0;
      ink += res.reward.ink || 0;
      steel += res.reward.steel || 0;
      jade += res.reward.jade || 0;
      jadeInk += res.reward.jadeInk || 0;
    }
  }
  return { ok: count > 0, count, coins, ink, steel, jade, jadeInk };
}

export function renderSeasonPassHtml(save) {
  const sp = ensureSeasonPass(save);
  const curTier = seasonPassTierOf(sp.xp);
  const inTierXp = curTier >= SEASON_PASS_MAX_TIER ? SEASON_PASS_XP_PER_TIER : (sp.xp % SEASON_PASS_XP_PER_TIER);
  const pct = Math.min(100, Math.round((inTierXp / SEASON_PASS_XP_PER_TIER) * 100));
  const claimable = countClaimablePassTiers(save);

  const rowsHtml = SEASON_PASS_TIERS.map((d) => {
    const reached = curTier >= d.tier;
    const claimed = !!sp.claimedFree[d.tier];
    const ready = reached && !claimed;
    const btn = claimed
      ? '<span class="sp-tag done">수령됨</span>'
      : (ready
        ? '<button type="button" class="btn mini primary" data-dact="pass-claim" data-tier="' + d.tier + '">받기</button>'
        : '<span class="sp-tag lock">' + d.tier + '단</span>');
    return '<div class="sp-row' + (PASS_PREMIUM_ENABLED ? '' : ' sp-row-free-only') + (d.milestone ? ' milestone' : '') + (ready ? ' ready' : (claimed ? ' done' : '')) + '">' +
      '<span class="sp-tier-num">' + d.tier + '</span>' +
      '<div class="sp-col-free"><b>' + d.free.label + '</b><small>' + (d.milestone ? '마일스톤 · ' : '') + '무료 수련 트랙</small></div>' +
      (PASS_PREMIUM_ENABLED ? ('<div class="sp-col-prem"><b>' + d.premPreview + '</b><small>프리미엄</small></div>') : '') +
      '<div class="sp-col-act">' + btn + '</div>' +
    '</div>';
  }).join('');

  return '<div class="daily-sec sp-wrap' + (PASS_PREMIUM_ENABLED ? '' : ' sp-free-only') + '">' +
    '<div class="sp-head">' +
      '<div><b>' + SEASON_PASS_NAME + '</b><small>스테이지 +25 · 일일 비경 +30 · 오늘의 수련 +40 XP (전투 스탯 판매 0%)</small></div>' +
      '<div class="sp-wallet">엽전 <b>' + (save.coins || 0).toLocaleString() + '</b></div>' +
    '</div>' +
    '<div class="sp-prog-bar">' +
      '<div class="sp-prog-meta"><span>현재 <b>' + curTier + '/' + SEASON_PASS_MAX_TIER + '단계</b></span><span>' + inTierXp + '/' + SEASON_PASS_XP_PER_TIER + ' XP</span></div>' +
      '<div class="sp-track"><i style="width:' + pct + '%"></i></div>' +
    '</div>' +
    (claimable > 0
      ? '<div class="sp-claim-bar"><span>수령 가능한 무료 보상 <b>' + claimable + '건</b></span><button type="button" class="btn mini primary" data-dact="pass-claim-all">모두 받기</button></div>'
      : '') +
    '<div class="sp-list">' + rowsHtml + '</div>' +
  '</div>';
}
