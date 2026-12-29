// v637 수련록 보상 곡선 재설계 · 프리미엄 미출시 트랙 숨김 · Phase B 광고/IAP 슬롯 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v637 season pass free rewards rise monotonically without spikes', async () => {
  const m = await import('../../v2/js/modules/seasonPass.js');
  const coins = m.SEASON_PASS_TIERS.map((d) => d.free.coins);
  assert.equal(coins.length, 30);
  assert.equal(coins[0], 1400);
  for (let i = 1; i < coins.length; i++) {
    assert.ok(coins[i] > coins[i - 1], 'tier ' + (i + 1) + ' must exceed previous');
    const ratio = coins[i] / coins[i - 1];
    assert.ok(ratio <= 1.25, 'tier ' + (i + 1) + ' spike ratio ' + ratio.toFixed(2));
    const step = coins[i] - coins[i - 1];
    if ((i + 1) % 5 === 0) assert.equal(step, 300, 'milestone step at tier ' + (i + 1));
    else assert.equal(step, 120, 'normal step at tier ' + (i + 1));
  }
  assert.ok(coins[29] < 10000, 'tier 30 stays on the gentle curve');
  assert.equal(m.SEASON_PASS_TIERS[29].free.title, '초대 수련자');
});

test('v637 premium coming-soon track is hidden by default', async () => {
  const m = await import('../../v2/js/modules/seasonPass.js');
  assert.equal(m.PASS_PREMIUM_ENABLED, false);
  const html = m.renderSeasonPassHtml({});
  assert.ok(!html.includes('준비 중'), 'no coming-soon label');
  assert.ok(!html.includes('sp-col-prem'), 'premium column omitted');
  assert.ok(html.includes('sp-free-only'));
  const css = read('v2/css/ui-v4.css');
  assert.match(css, /\.sp-free-only \.sp-list \{ max-height: none;/);
});

test('v637 AdsManager daily caps, cooldown, no-fill and interstitial off', async () => {
  const { createAdsManager, AD_PLACEMENTS } = await import('../../v2/js/modules/adsManager.js');
  assert.equal(AD_PLACEMENTS.victory_double.dailyCap, 5);
  assert.equal(AD_PLACEMENTS.defeat_revive.dailyCap, 3);
  let t = Date.UTC(2026, 11, 27, 3, 0, 0);
  const ads = createAdsManager({ mode: 'simulate', now: () => t, dayKey: () => 'd' + Math.floor(t / 86400000), storage: null });
  assert.equal(ads.isInterstitialEnabled(), false);
  assert.equal((await ads.showInterstitial('result')).reason, 'interstitial_disabled');
  assert.equal(ads.getConfig().mode, 'simulate');

  const stub = createAdsManager({ storage: null });
  assert.equal(stub.getConfig().mode, 'stub');
  const un = await stub.showRewarded('victory_double', { runId: 'a' });
  assert.equal(un.rewarded, false);
  assert.equal(un.reason, 'unavailable');
  assert.equal(stub.getPlacementStatus('victory_double').remaining, 5, 'unavailable does not consume cap');

  const nf = await ads.showRewarded('victory_double', { runId: 'nf', simulateNoFill: true });
  assert.equal(nf.rewarded, false);
  assert.equal(nf.reason, 'no_fill');
  assert.equal(ads.getPlacementStatus('victory_double').remaining, 5, 'no-fill does not consume cap');

  const r1 = await ads.showRewarded('victory_double', { runId: 'r1' });
  assert.equal(r1.rewarded, true);
  assert.equal(r1.remaining, 4);
  const again = await ads.showRewarded('victory_double', { runId: 'r1' });
  assert.equal(again.reason, 'run_cap');
  const cd = await ads.showRewarded('victory_double', { runId: 'r2' });
  assert.equal(cd.rewarded, false);
  assert.equal(cd.reason, 'cooldown');
  for (let i = 2; i <= 5; i++) {
    t += 31 * 1000;
    const r = await ads.showRewarded('victory_double', { runId: 'r' + i });
    assert.equal(r.rewarded, true, 'view ' + i);
  }
  t += 31 * 1000;
  const capped = await ads.showRewarded('victory_double', { runId: 'r6' });
  assert.equal(capped.rewarded, false);
  assert.equal(capped.reason, 'daily_cap');

  for (let i = 1; i <= 3; i++) {
    const r = await ads.showRewarded('defeat_revive', { runId: 'd' + i });
    assert.equal(r.rewarded, true);
  }
  assert.equal((await ads.showRewarded('defeat_revive', { runId: 'd4' })).reason, 'daily_cap');
  t += 86400000;
  assert.equal(ads.getPlacementStatus('victory_double').remaining, 5, 'caps reset next day');

  ads.setAdFreeState({ noAdsPlus: true });
  const skip = await ads.showRewarded('defeat_double', { runId: 'p1' });
  assert.equal(skip.rewarded, true);
  assert.equal(skip.via, 'no_ads_plus');
  t += 31 * 1000;
  ads.setAdFreeState({ noAdsPlus: false, noAds: true, skipTickets: 1 });
  const tk = await ads.showRewarded('defeat_double', { runId: 'p2' });
  assert.equal(tk.via, 'skip_ticket');
  assert.equal(ads.getAdFreeState().skipTickets, 0);
  assert.equal((await ads.showRewarded('nope')).reason, 'unknown_placement');
});

test('v637 iapCatalog has the five confirmed SKUs, D7 gate and billing guard', async () => {
  const c = await import('../../v2/js/modules/iapCatalog.js');
  assert.equal(c.STORE_BILLING_READY, false);
  const bySku = Object.fromEntries(c.IAP_PRODUCTS.map((p) => [p.sku, p]));
  assert.equal(c.IAP_PRODUCTS.length, 5);
  assert.equal(bySku.siman_no_ads.priceKrw, 5900);
  assert.equal(bySku.siman_no_ads.grants.dailySkipTickets, 2);
  assert.equal(bySku.siman_no_ads_plus.priceKrw, 13900);
  assert.equal(bySku.siman_no_ads_plus.grants.unlimitedRewardedSkip, true);
  assert.equal(bySku.siman_growth_fund.priceKrw, 12000);
  assert.equal(bySku.siman_training_pass.priceKrw, 9900);
  assert.equal(bySku.siman_monthly_oath.priceKrw, 5900);
  assert.equal(bySku.siman_monthly_oath.gate.minDay, 7);
  assert.equal(c.passesRetentionGate('siman_monthly_oath', 6), false);
  assert.equal(c.passesRetentionGate('siman_monthly_oath', 7), true);
  assert.equal(c.listVisibleProducts({ retentionDay: 30 }).length, 0, 'nothing shown before billing is ready');
  const buy = c.requestPurchase('siman_no_ads');
  assert.equal(buy.ok, false);
  assert.equal(buy.charged, false);
  assert.equal(buy.reason, 'store_billing_not_ready');
});

test('v637 result rewarded slot is wired and cache version is v638', () => {
  const slot = read('v2/js/modules/resultRewardedSlot.js');
  assert.match(slot, /victory_double/);
  assert.match(slot, /defeat_double/);
  assert.match(read('v2/js/modules/runLoop.js'), /syncResultRewardedSlot\(rt, win\)/);
  assert.match(read('v2/css/ui-v4.css'), /#btnResultRewarded \{[\s\S]*?min-height: 48px/);
  assert.match(read('v2/sw.js'), /siman-v676/);
  for (const f of ['adsManager.js', 'iapCatalog.js', 'resultRewardedSlot.js']) {
    const src = read('v2/js/modules/' + f);
    assert.ok(!/fetch\(|XMLHttpRequest|googletag|adsbygoogle|getBuyIntent|PaymentRequest/.test(src), f + ' must not call external ad/billing APIs');
  }
});
