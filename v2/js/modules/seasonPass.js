/* v2/js/modules/seasonPass.js
 * 심안: 묵검 — 제1기 윤회 수련록 (30단계 비전투·윤리형 시즌 패스 + 먹옥 스키마)
 * 100% P2W 배제: 유료 트랙 미리보기는 순수 치장·연출·편의성 전용, 무료 트랙은 즉시 수령 가능.
 */

export const SEASON_PASS_ID = 'S1';
export const SEASON_PASS_NAME = '제1기 · 윤회 수련록';
export const SEASON_PASS_MAX_TIER = 30;
export const SEASON_PASS_XP_PER_TIER = 100;

const ESSENCE_ROTATION = ['flash', 'flame', 'frost', 'poison', 'shadow'];

function buildSeasonPassTiers() {
  const tiers = [];
  for (let t = 1; t <= SEASON_PASS_MAX_TIER; t++) {
    let free;
    if (t === 30) {
      free = { label: '칭호 「초대 수련자」 · 먹옥 120', jadeInk: 120, title: '초대 수련자', coins: 20000 };
    } else if (t % 10 === 0) {
      free = { label: '먹옥 80 · 백련철 10 · 영옥 10', jadeInk: 80, steel: 10, jade: 10 };
    } else if (t % 5 === 0) {
      free = { label: '먹옥 40 · 먹묵 25', jadeInk: 40, ink: 25 };
    } else if (t % 4 === 0) {
      const sc = ESSENCE_ROTATION[(Math.floor(t / 4) - 1) % ESSENCE_ROTATION.length];
      free = { label: '비전 정수 8 · 엽전 2,500', essenceSchool: sc, essence: 8, coins: 2500 };
    } else if (t % 3 === 0) {
      free = { label: '백련철 4 · 영옥 4', steel: 4, jade: 4 };
    } else if (t % 2 === 0) {
      free = { label: '먹묵 15 · 엽전 1,500', ink: 15, coins: 1500 };
    } else {
      free = { label: '엽전 ' + (1200 + t * 200).toLocaleString(), coins: 1200 + t * 200 };
    }

    let premLabel;
    if (t === 30) premLabel = '시즌 한정 전설 도포 「월하 묵제」';
    else if (t === 20) premLabel = '시즌 한정 검기 「청자 유광」';
    else if (t === 10) premLabel = '시즌 한정 참 컷인 「금박 일섬」';
    else if (t % 5 === 0) premLabel = '먹옥 100 (치장 직구 재화)';
    else premLabel = '먹옥 30 (치장 직구 재화)';

    tiers.push(Object.freeze({
      tier: t,
      needXp: t * SEASON_PASS_XP_PER_TIER,
      free: Object.freeze(free),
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
  if (rw.coins) save.coins = (save.coins || 0) + rw.coins;
  if (rw.ink) save.ink = (save.ink || 0) + rw.ink;
  if (rw.steel) save.steel = (save.steel || 0) + rw.steel;
  if (rw.jade) save.jade = (save.jade || 0) + rw.jade;
  if (rw.jadeInk) save.jadeInk = (save.jadeInk || 0) + rw.jadeInk;
  if (rw.essence && rw.essenceSchool) {
    save.codexEssence = save.codexEssence || { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 };
    save.codexEssence[rw.essenceSchool] = (save.codexEssence[rw.essenceSchool] || 0) + rw.essence;
  }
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
    return '<div class="sp-row' + (ready ? ' ready' : (claimed ? ' done' : '')) + '">' +
      '<span class="sp-tier-num">' + d.tier + '</span>' +
      '<div class="sp-col-free"><b>' + d.free.label + '</b><small>무료 수련 트랙</small></div>' +
      '<div class="sp-col-prem"><b>' + d.premPreview + '</b><small>프리미엄 치장 (준비 중 · 스탯 0)</small></div>' +
      '<div class="sp-col-act">' + btn + '</div>' +
    '</div>';
  }).join('');

  return '<div class="daily-sec sp-wrap">' +
    '<div class="sp-head">' +
      '<div><b>' + SEASON_PASS_NAME + '</b><small>스테이지 +25 · 일일 비경 +30 · 오늘의 수련 +40 XP (전투 스탯 판매 0%)</small></div>' +
      '<div class="sp-wallet">먹옥 <b>' + (save.jadeInk || 0).toLocaleString() + '</b></div>' +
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
