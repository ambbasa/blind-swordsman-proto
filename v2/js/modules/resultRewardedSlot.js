/* v2/js/modules/resultRewardedSlot.js — v637 Phase B: 결과창 보상형 광고 UI 슬롯 (AdsManager 스텁 사용)
 * 승리: 「엽전 2배 받기」 / 패배: 「보상 2배 받기」. 선택형이며 팝업·강제 노출 없음.
 * 보상은 AdsManager 가 rewarded === true 를 돌려줄 때만 지급하고, 판당 1회만 받을 수 있다.
 */
import { getAdsManager } from './adsManager.js?v=v684';

let bound = false;
let current = null;

function ensureButton(card) {
  let btn = document.getElementById('btnResultRewarded');
  if (btn) return btn;
  btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnResultRewarded';
  btn.className = 'btn result-rewarded-btn';
  btn.hidden = true;
  btn.innerHTML = '<img class="rr-ico" src="assets/ui/ico_ad_play.webp?v=v684" alt="" width="26" height="26" decoding="async" aria-hidden="true"><span class="rr-label"></span><small class="rr-sub"></small>';
  const bonusRow = document.getElementById('resultBonusRow');
  if (bonusRow && bonusRow.parentNode === card) bonusRow.appendChild(btn);
  else {
    const anchor = document.getElementById('btnTrainOffer');
    if (anchor && anchor.parentNode === card) card.insertBefore(btn, anchor.nextSibling);
    else {
      const actions = card.querySelector('.result-actions');
      if (actions) card.insertBefore(btn, actions);
      else card.appendChild(btn);
    }
  }
  return btn;
}

function setText(btn, label, sub) {
  const l = btn.querySelector('.rr-label');
  const s = btn.querySelector('.rr-sub');
  if (l) l.textContent = label;
  if (s) s.textContent = sub || '';
  btn.setAttribute('aria-label', label + (sub ? ' · ' + sub : ''));
}

function render(rt) {
  if (!current) return;
  const btn = document.getElementById('btnResultRewarded');
  if (!btn) return;
  const ads = getAdsManager();
  const base = current.win ? '엽전 2배 받기' : '보상 2배 받기';
  if (current.claimed) {
    btn.disabled = true;
    btn.classList.add('is-claimed');
    setText(btn, '2배 보상 수령 완료', '+' + current.bonus.toLocaleString() + '엽전');
    return;
  }
  btn.classList.remove('is-claimed');
  const st = ads.getPlacementStatus(current.placement, current.runId);
  if (!st.ok || st.remaining <= 0) {
    btn.disabled = true;
    setText(btn, base, '오늘 가능 횟수 소진');
    return;
  }
  btn.disabled = false;
  const skipTxt = st.skip === 'no_ads_plus' ? '무광고' : (st.skip === 'skip_ticket' ? ('스킵권 ' + st.skipTickets) : '광고');
  setText(btn, base + ' (+' + current.bonus.toLocaleString() + ')', skipTxt + ' · ' + st.remaining + '/' + st.dailyCap + '회');
}

async function onClick(rt) {
  if (!current || current.claimed || current.pending) return;
  const c = current;
  c.pending = true;
  const ads = getAdsManager();
  let res;
  try {
    res = await ads.showRewarded(c.placement, { runId: c.runId });
  } catch (e) {
    res = { rewarded: false, reason: 'error' };
  }
  c.pending = false;
  if (current !== c) return;
  if (res && res.rewarded) {
    c.claimed = true;
    rt.save.coins = (rt.save.coins || 0) + c.bonus;
    if (rt.S) rt.S.coinGain = (rt.S.coinGain || 0) + c.bonus;
    rt.persist();
    rt.renderHud();
    const coinCell = document.querySelector('#resultStats li:nth-child(3) b');
    if (coinCell && rt.S) coinCell.textContent = '+' + (rt.S.coinGain || 0).toLocaleString();
    if (rt.toast) rt.toast('2배 보상 +' + c.bonus.toLocaleString() + '엽전 지급!');
  } else if (rt.toast) {
    const why = res && res.reason;
    if (why === 'cooldown') rt.toast('잠시 후 다시 이용할 수 있습니다');
    else if (why === 'daily_cap' || why === 'run_cap') rt.toast('오늘 가능한 횟수를 모두 사용했습니다');
    else if (why === 'no_fill') rt.toast('지금은 광고를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요');
    else if (why === 'dismissed') rt.toast('광고 시청이 완료되지 않아 보상이 지급되지 않았습니다');
    else rt.toast('광고 준비 중입니다. 보상 없이 계속 진행할 수 있습니다');
  }
  render(rt);
}

export function syncResultRewardedSlot(rt, win) {
  if (typeof document === 'undefined') return;
  const card = document.querySelector('#ov-result .result-card');
  if (!card || !rt || !rt.S) return;
  const btn = ensureButton(card);
  if (!bound) {
    bound = true;
    btn.addEventListener('click', function () { onClick(rt); });
  }
  const bonus = Math.max(0, Math.floor(Number(rt.S.coinGain) || 0));
  if (bonus <= 0 || rt.S.challenge) {
    current = null;
    btn.hidden = true;
    return;
  }
  rt.S._rewardedRunSeq = String(Date.now()) + ':' + Math.floor(Math.random() * 1e6);
  current = {
    win: !!win,
    placement: win ? 'victory_double' : 'defeat_double',
    runId: rt.S._rewardedRunSeq,
    bonus,
    claimed: false,
    pending: false
  };
  btn.hidden = false;
  render(rt);
}
