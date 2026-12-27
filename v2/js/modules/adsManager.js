/* v2/js/modules/adsManager.js — v637 Phase B: 보상형 광고 스텁 (외부 광고 SDK·네트워크 호출 없음)
 * - 보상형 우선, 전면광고는 초기 OFF (interstitialEnabled: false)
 * - 배치별 일일 상한·쿨다운·판당 상한, No-Fill 폴백(보상 미지급, 게임 진행 차단 없음)
 * - No-Ads(일일 스킵권) / No-Ads+(무제한 스킵) 상태 훅
 * - 기본 모드 'stub': SDK 연결 전에는 광고를 띄우지 않고 'unavailable' 안내만 반환
 * - QA 테스트 모드 'simulate': 광고 시청 완료를 흉내 내 보상 콜백을 호출 (실제 광고 없음)
 */

export const ADS_MANAGER_VERSION = 'v637';
export const ADS_STORAGE_KEY = 'siman_ads_v637';

export const AD_PLACEMENTS = Object.freeze({
  victory_double: Object.freeze({ id: 'victory_double', format: 'rewarded', label: '엽전 2배 받기', dailyCap: 5, cooldownMs: 30 * 1000, perRunCap: 1 }),
  defeat_double: Object.freeze({ id: 'defeat_double', format: 'rewarded', label: '보상 2배 받기', dailyCap: 3, cooldownMs: 30 * 1000, perRunCap: 1 }),
  defeat_revive: Object.freeze({ id: 'defeat_revive', format: 'rewarded', label: '1회 부활', dailyCap: 3, cooldownMs: 0, perRunCap: 1 })
});

export const ADS_DEFAULT_CONFIG = Object.freeze({
  mode: 'stub',
  interstitialEnabled: false,
  interstitialCooldownMs: 150 * 1000,
  interstitialEveryRuns: 3
});

function defaultDayKey(nowMs) {
  const d = new Date(nowMs);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function safeStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch (e) { /* 접근 불가 환경 */ }
  return null;
}

export function createAdsManager(options) {
  const opts = options || {};
  const now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
  const dayKeyOf = typeof opts.dayKey === 'function' ? opts.dayKey : defaultDayKey;
  const storage = opts.storage !== undefined ? opts.storage : safeStorage();
  const config = Object.assign({}, ADS_DEFAULT_CONFIG, opts.config || {});
  config.interstitialEnabled = config.interstitialEnabled === true && ADS_DEFAULT_CONFIG.interstitialEnabled;
  if (opts.mode) config.mode = opts.mode;

  let state = { day: '', counts: {}, lastAt: {}, runCounts: {}, noAds: false, noAdsPlus: false, skipTickets: 0, skipTicketDay: '' };
  let busy = false;

  function load() {
    if (!storage) return;
    try {
      const raw = storage.getItem(ADS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') state = Object.assign(state, parsed);
      }
    } catch (e) { /* 손상된 기록은 무시 */ }
  }
  function save() {
    if (!storage) return;
    try { storage.setItem(ADS_STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
  }
  function rollDay() {
    const today = dayKeyOf(now());
    if (state.day !== today) {
      state.day = today;
      state.counts = {};
      state.lastAt = {};
    }
    if (state.noAds && state.skipTicketDay !== today) {
      state.skipTicketDay = today;
      state.skipTickets = Math.max(state.skipTickets || 0, 2);
    }
  }
  load();

  function placementOf(id) {
    return Object.prototype.hasOwnProperty.call(AD_PLACEMENTS, id) ? AD_PLACEMENTS[id] : null;
  }

  function getPlacementStatus(id, runId) {
    const p = placementOf(id);
    if (!p) return { ok: false, reason: 'unknown_placement', available: false };
    rollDay();
    const used = state.counts[id] || 0;
    const remaining = Math.max(0, p.dailyCap - used);
    const t = now();
    const last = state.lastAt[id] || 0;
    const cooldownLeftMs = p.cooldownMs > 0 && last ? Math.max(0, p.cooldownMs - (t - last)) : 0;
    let runUsed = 0;
    if (runId != null && p.perRunCap) runUsed = (state.runCounts[id + ':' + runId] || 0);
    const runBlocked = runId != null && p.perRunCap ? runUsed >= p.perRunCap : false;
    let reason = 'ok';
    if (remaining <= 0) reason = 'daily_cap';
    else if (runBlocked) reason = 'run_cap';
    else if (cooldownLeftMs > 0) reason = 'cooldown';
    else if (busy) reason = 'busy';
    const skipByPlus = !!state.noAdsPlus;
    const skipByTicket = !skipByPlus && !!state.noAds && (state.skipTickets || 0) > 0;
    return {
      ok: true,
      placement: id,
      label: p.label,
      dailyCap: p.dailyCap,
      used,
      remaining,
      cooldownLeftMs,
      runUsed,
      available: reason === 'ok',
      reason,
      skip: skipByPlus ? 'no_ads_plus' : (skipByTicket ? 'skip_ticket' : null),
      skipTickets: state.skipTickets || 0,
      mode: config.mode
    };
  }

  function recordSuccess(id, runId) {
    rollDay();
    state.counts[id] = (state.counts[id] || 0) + 1;
    state.lastAt[id] = now();
    if (runId != null) {
      const k = id + ':' + runId;
      state.runCounts[k] = (state.runCounts[k] || 0) + 1;
      const keys = Object.keys(state.runCounts);
      if (keys.length > 40) keys.slice(0, keys.length - 20).forEach(function (old) { delete state.runCounts[old]; });
    }
    save();
  }

  /* 보상형 광고. 보상은 rewarded === true 일 때만 지급해야 한다. */
  async function showRewarded(placement, callOpts) {
    const o = callOpts || {};
    const st = getPlacementStatus(placement, o.runId);
    if (!st.ok) return { rewarded: false, reason: st.reason, placement };
    if (!st.available) return Object.assign({ rewarded: false, placement }, st, { ok: undefined });

    if (st.skip) {
      if (st.skip === 'skip_ticket') state.skipTickets = Math.max(0, (state.skipTickets || 0) - 1);
      recordSuccess(placement, o.runId);
      const after = getPlacementStatus(placement, o.runId);
      if (typeof o.onReward === 'function') o.onReward({ placement, via: st.skip });
      return { rewarded: true, skipped: true, via: st.skip, placement, remaining: after.remaining };
    }

    const mode = o.mode || config.mode;
    if (o.simulateNoFill) {
      return { rewarded: false, reason: 'no_fill', placement, message: '지금은 광고를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.', remaining: st.remaining };
    }
    if (mode !== 'simulate') {
      return { rewarded: false, reason: 'unavailable', placement, message: '광고 준비 중입니다. 보상 없이 계속 진행할 수 있습니다.', remaining: st.remaining };
    }
    busy = true;
    try {
      if (typeof o.simulateAdapter === 'function') {
        const res = await o.simulateAdapter(placement);
        if (!res || res.completed !== true) {
          return { rewarded: false, reason: (res && res.reason) || 'dismissed', placement, remaining: st.remaining };
        }
      }
      recordSuccess(placement, o.runId);
      const after = getPlacementStatus(placement, o.runId);
      if (typeof o.onReward === 'function') o.onReward({ placement, via: 'simulated' });
      return { rewarded: true, simulated: true, via: 'simulated', placement, remaining: after.remaining };
    } finally {
      busy = false;
    }
  }

  /* 전면광고: 초기 OFF. 켜더라도 스텁에서는 실제 광고를 띄우지 않는다. */
  async function showInterstitial(placement) {
    if (!config.interstitialEnabled) return { shown: false, reason: 'interstitial_disabled', placement: placement || 'interstitial' };
    return { shown: false, reason: 'unavailable', placement: placement || 'interstitial' };
  }

  /* No-Ads / No-Ads+ 상태 훅 (결제 검증 결과를 받아 적용하는 용도, 여기서 결제하지 않음) */
  function setAdFreeState(ent) {
    const e = ent || {};
    if (e.noAds !== undefined) state.noAds = !!e.noAds;
    if (e.noAdsPlus !== undefined) state.noAdsPlus = !!e.noAdsPlus;
    if (Number.isFinite(e.skipTickets)) {
      state.skipTickets = Math.max(0, Math.floor(e.skipTickets));
      state.skipTicketDay = dayKeyOf(now());
    }
    rollDay();
    save();
    return getAdFreeState();
  }
  function getAdFreeState() {
    rollDay();
    return { noAds: !!state.noAds, noAdsPlus: !!state.noAdsPlus, skipTickets: state.skipTickets || 0, interstitialRemoved: !!(state.noAds || state.noAdsPlus) };
  }
  function setMode(mode) {
    if (mode === 'stub' || mode === 'simulate') config.mode = mode;
    return config.mode;
  }

  return {
    showRewarded,
    showInterstitial,
    getPlacementStatus,
    setAdFreeState,
    getAdFreeState,
    setMode,
    getConfig: function () { return Object.assign({}, config); },
    isInterstitialEnabled: function () { return !!config.interstitialEnabled; }
  };
}

let singleton = null;
export function getAdsManager() {
  if (!singleton) {
    let mode = 'stub';
    try {
      if (typeof location !== 'undefined' && /[?&]adsSim=1/.test(location.search || '')) mode = 'simulate';
    } catch (e) { /* noop */ }
    singleton = createAdsManager({ mode });
  }
  return singleton;
}
