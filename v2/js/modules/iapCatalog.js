/* v2/js/modules/iapCatalog.js — v637 Phase B: IAP 상품 카탈로그 스텁
 * 실제 Google Play / Toss 결제 연동 없음. storeBillingReady 가 false 인 동안
 * 어떤 상품도 화면에 노출하지 않고, 구매 요청은 과금 없이 거부한다.
 * 확정 결정: No-Ads 2티어(₩5,900 기본+일일 스킵권 / ₩13,900 No-Ads+ 무제한 스킵),
 * 반복 상품은 성장 펀드(₩12,000)·수련 패스(₩9,900) 우선, 30일 월정액(₩5,900)은 D7 리텐션 게이트.
 */

export const STORE_BILLING_READY = false;

export const IAP_PRODUCTS = Object.freeze([
  Object.freeze({ sku: 'siman_no_ads', name: '광고 제거 (No-Ads)', priceKrw: 5900, type: 'non_consumable', category: 'no_ads',
    grants: Object.freeze({ removeInterstitial: true, dailySkipTickets: 2 }), priority: 1 }),
  Object.freeze({ sku: 'siman_no_ads_plus', name: '심안 영구 특권 (No-Ads+)', priceKrw: 13900, type: 'non_consumable', category: 'no_ads',
    grants: Object.freeze({ removeInterstitial: true, unlimitedRewardedSkip: true }), priority: 2 }),
  Object.freeze({ sku: 'siman_growth_fund', name: '성장 펀드', priceKrw: 12000, type: 'non_consumable', category: 'recurring_priority',
    grants: Object.freeze({ milestoneTrack: 'chapter_clear' }), priority: 1 }),
  Object.freeze({ sku: 'siman_training_pass', name: '수련 패스', priceKrw: 9900, type: 'non_consumable', category: 'recurring_priority',
    grants: Object.freeze({ premiumPassTrack: true }), priority: 2 }),
  Object.freeze({ sku: 'siman_monthly_oath', name: '30일 월정액 (검객의 서약)', priceKrw: 5900, type: 'subscription', category: 'retention_gated',
    periodDays: 30, gate: Object.freeze({ type: 'retention_day', minDay: 7 }), priority: 3 })
]);

export function getProduct(sku) {
  return IAP_PRODUCTS.find(function (p) { return p.sku === sku; }) || null;
}

/* 노출 가능 여부: 결제 준비 전에는 전부 숨김. 준비 후에도 월정액은 D7 이후에만. */
export function isProductVisible(sku, ctx) {
  if (!STORE_BILLING_READY) return false;
  const p = getProduct(sku);
  if (!p) return false;
  if (p.gate && p.gate.type === 'retention_day') {
    const day = ctx && Number.isFinite(ctx.retentionDay) ? ctx.retentionDay : 0;
    return day >= p.gate.minDay;
  }
  return true;
}

export function listVisibleProducts(ctx) {
  return IAP_PRODUCTS.filter(function (p) { return isProductVisible(p.sku, ctx); });
}

/* 월정액 D7 게이트 판정 (노출 여부와 별개로 게이트 규칙 자체를 검증할 때 사용) */
export function passesRetentionGate(sku, retentionDay) {
  const p = getProduct(sku);
  if (!p) return false;
  if (!p.gate) return true;
  return Number(retentionDay || 0) >= p.gate.minDay;
}

/* 구매 요청 안전 가드: 결제 준비 전에는 항상 거부, 과금 없음. */
export function requestPurchase(sku) {
  if (!STORE_BILLING_READY) return { ok: false, charged: false, reason: 'store_billing_not_ready', sku };
  if (!getProduct(sku)) return { ok: false, charged: false, reason: 'unknown_sku', sku };
  return { ok: false, charged: false, reason: 'billing_adapter_missing', sku };
}
