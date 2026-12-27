import assert from 'node:assert/strict';
import {
  SEASON_PASS_MAX_TIER,
  SEASON_PASS_XP_PER_TIER,
  ensureSeasonPass,
  seasonPassTierOf,
  grantSeasonPassXp,
  countClaimablePassTiers,
  claimSeasonPassTier,
  claimAllSeasonPassFree,
  renderSeasonPassHtml
} from '../../v2/js/modules/seasonPass.js';
import {
  DEFAULT_ECONOMY_VALVES,
  getEconomyValves,
  applyEconomyValveOverrides,
  resetEconomyValves
} from '../../v2/js/modules/economyConfig.js';
import { newSaveMeta, COSMETIC_CLOAKS, COSMETIC_TRAILS } from '../../v2/js/meta.js';

/* 1. 시즌 수련록 XP · 단계 상승 · 무료 보상 수령 및 먹옥 지급 */
const s = newSaveMeta();
ensureSeasonPass(s);
assert.equal(s.jadeInk, 0);
assert.equal(seasonPassTierOf(0), 0);

const g1 = grantSeasonPassXp(s, 5 * SEASON_PASS_XP_PER_TIER + 50); /* 5단계 도달 */
assert.equal(g1.tier, 5);
assert.equal(g1.tieredUp, true);
assert.equal(countClaimablePassTiers(s), 5);

const c5 = claimSeasonPassTier(s, 5);
assert.equal(c5.ok, true);
assert.equal(s.jadeInk || 0, 0, 'v634: 먹옥은 지급하지 않고 엽전으로 환산');
assert.ok(c5.reward && c5.reward.coins === 2060, 'v637: 5단계 보상은 완만한 곡선(1,400 + 120×3 + 300)');
assert.equal(claimSeasonPassTier(s, 5).reason, 'claimed');
assert.equal(claimSeasonPassTier(s, 6).reason, 'locked');

const cAll = claimAllSeasonPassFree(s);
assert.equal(cAll.ok, true);
assert.equal(cAll.count, 4, '1~4단계 일괄 수령');
assert.equal(countClaimablePassTiers(s), 0);

/* 30단계 만렙 도달 및 칭호 해금 */
grantSeasonPassXp(s, SEASON_PASS_MAX_TIER * SEASON_PASS_XP_PER_TIER);
const c30 = claimSeasonPassTier(s, 30);
assert.equal(c30.ok, true);
assert.ok(s.titles.includes('초대 수련자'));
assert.ok(renderSeasonPassHtml(s).includes('제1기 · 윤회 수련록'));

/* 2. 원격 경제 밸브 오버라이드 및 리셋 검증 */
assert.equal(getEconomyValves().energyMax, 60);
applyEconomyValveOverrides({ energyMax: 75, inkShopDailyCap: 25, invalidKey: 999 });
assert.equal(getEconomyValves().energyMax, 75);
assert.equal(getEconomyValves().inkShopDailyCap, 25);
assert.equal(getEconomyValves().invalidKey, undefined);
resetEconomyValves();
assert.equal(getEconomyValves().energyMax, DEFAULT_ECONOMY_VALVES.energyMax);

/* 3. 중후반 고가치 엽전 싱크 치장(명품/극의) 존재 및 가격 검증 */
const prestigeCloaks = COSMETIC_CLOAKS.filter((c) => c.price >= 50000);
const prestigeTrails = COSMETIC_TRAILS.filter((t) => t.price >= 50000);
assert.equal(prestigeCloaks.length, 3);
assert.equal(prestigeTrails.length, 3);

console.log('[seasonPass.test] ALL PASSED');
