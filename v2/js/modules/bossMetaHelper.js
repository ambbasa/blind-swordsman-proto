import { STORY_SEAL_CHOICES } from './storyData.js';
/* v2/js/modules/bossMetaHelper.js — 심안: 묵검 v443 보스 외형·등장 카드·대사·도감 기록 헬퍼 모듈 */

export function createBossMetaHelper(deps) {
  const { $, rt, playAudio } = deps;

function applySkin(obj) {
  if (!obj || !obj.userData) return;
  const sk = { rim: 0xF2E2C0, glow: [1.7, 0.22, 0.14] };
  const rim = obj.userData.rim;
  if (rim && rim.material && rim.material.color) { rim.material.color.setHex(sk.rim); obj.userData.rimHex = sk.rim; }
  const glow = obj.userData.glow;
  if (glow && glow.material && glow.material.color) glow.material.color.setRGB(sk.glow[0], sk.glow[1], sk.glow[2]);
}
function bossVisualOf(st) {
  const v = (st && st.bossVisual) || {};
  return { var: rt.clamp(v.var != null ? v.var : 3, 0, 3), scale: rt.clamp(v.scale != null ? v.scale : 1, 0.9, 1.95) };
}
const _BQ_PORTRAIT = {
  1: 'assets/portraits/portrait_dokkaebi.webp?v=v677',
  2: 'assets/portraits/portrait_gumiho.webp?v=v677',
  3: 'assets/portraits/portrait_jeoseung.webp?v=v677',
  4: 'assets/portraits/portrait_imugi.webp?v=v677'
};
let _bqTimer = 0;
function showBattleQuote(role, actNo, speaker, text, ms) {
  const el = $('battleQuote');
  if (!el || !text) return;
  const img = $('bqPortrait'), nm = $('bqName'), tx = $('bqText');
  if (img) {
    const _stPort = (role !== 'hero' && rt.S && rt.S.stage && rt.S.stage.bossPortrait) ? ('assets/portraits/' + rt.S.stage.bossPortrait + '.webp?v=v677') : null;
    const src = role === 'hero' ? 'assets/portraits/portrait_hero.webp?v=v677' : (_stPort || _BQ_PORTRAIT[actNo] || _BQ_PORTRAIT[1]);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  }
  if (nm) nm.textContent = speaker || '';
  if (tx) tx.textContent = text;
  el.classList.remove('role-boss', 'role-hero', 'show');
  el.classList.add(role === 'hero' ? 'role-hero' : 'role-boss');
  el.hidden = false;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { el.classList.add('show'); });
  else el.classList.add('show');
  if (_bqTimer) clearTimeout(_bqTimer);
  _bqTimer = setTimeout(function () {
    el.classList.remove('show');
    el.hidden = true;
    _bqTimer = 0;
  }, rt.qa.noDelay ? 200 : (ms || 2800));
}
let bossCardT = null;
let bossCardOutT = null;
function showBossCard(st, customLine) {
  const el = $('bossCard');
  if (!el || !st) return;
  const nm = $('bossCardName'), ln = $('bossCardLine'), kk = el.querySelector('.bc-kicker');
  const act = rt.actOf(st.id || 1);
  const bq = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
  const isActFinale = (st.id % 4) === 0;
  if (nm) nm.textContent = st.bossName || (bq && bq.title) || '귀물';
  /* v655 Atom 1: 보스 등장 배너는 호칭(머리말 + 이름)만 — 등장 대사 줄은 표시하지 않는다. 봉인 성공 문구(customLine)는 유지. */
  if (kk) kk.textContent = customLine ? '귀물' : (isActFinale ? (st.id > 16 ? '윤회 결전' : ('제' + act + '막 결전')) : '귀물 강림');
  if (ln) { ln.textContent = customLine || ''; ln.hidden = !customLine; }
  el.classList.toggle('seal-line', !!customLine);
  el.classList.remove('out');
  el.hidden = false; el.classList.add('show');
  if (bossCardT) clearTimeout(bossCardT);
  if (bossCardOutT) { clearTimeout(bossCardOutT); bossCardOutT = null; }
  const ms = rt.qa.noDelay ? 200 : (customLine ? 1850 : 1200);
  bossCardT = setTimeout(function () {
    bossCardT = null;
    el.classList.add('out');
    bossCardOutT = setTimeout(function () { el.classList.remove('show', 'out'); el.hidden = true; bossCardOutT = null; }, rt.qa.noDelay ? 20 : 300);
  }, ms);
  rt.telemetry.event('boss_card', { stage: rt.S && rt.S.stageNo, name: (nm && nm.textContent) || '' });
}
/* §9.3 도감 9칸(패턴) + 막 전용 3칸 — v0.49: v2/js/modules/bossCatalog.js 로 분리(오탈자 교정 포함). */
/* 도감 기록: 보스 처치(상·하 공략 포함)와 패턴 받아치기 */
/* §9.3 도감: 귀물 8칸 — 종류별로 처음 하나를 베면 도감에 오른다. */
function codexMon(type) {
  if (!type) return;
  const slot = rt.MON_CODE.find(function (m) { return m.id === type; });
  if (!slot) return;
  rt.save.codex = rt.save.codex || {};
  rt.save.codex.mon = rt.save.codex.mon || {};
  if (rt.save.codex.mon[type]) return;
  rt.save.codex.mon[type] = 1;
  rt.persist();
  rt.telemetry.event('codex', { kind: 'mon', id: type });
  const n = rt.codexCounts(rt.save);
  if (n.mon >= 8) rt.toast('도감 · 귀물 8칸을 채웠습니다 — 엽전 +5%');
}
function codexEvo(key) {
  if (!key) return;
  rt.save.codex = rt.save.codex || {};
  rt.save.codex.evo = rt.save.codex.evo || {};
  if (rt.save.codex.evo[key]) return;
  rt.save.codex.evo[key] = 1;
  rt.persist();
  rt.telemetry.event('codex', { kind: 'evo', id: key });
  const n = rt.codexCounts(rt.save);
  if (n.evo >= rt.EVO_SLOTS) rt.toast('도감 · 진화 ' + rt.EVO_SLOTS + '칸을 채웠습니다 — 엽전 +5%');
}
function codexBoss(st) {
  if (!st) return;
  rt.save.codex = rt.save.codex || { boss: {}, pat: {} };
  rt.save.codex.boss = rt.save.codex.boss || {};
  const first = !rt.save.codex.boss[st.id];
  rt.save.codex.boss[st.id] = {
    name: st.bossName || '', line: st.bossLine || '',
    guides: [(st.terrain && st.terrain.line) || '보스의 무늬를 차례로 베세요.', '빈틈 고리가 다 차는 순간이 절단 찬스입니다.'],
    n: ((rt.save.codex.boss[st.id] && rt.save.codex.boss[st.id].n) || 0) + 1
  };
  rt.persist();
  if (first) rt.telemetry.event('codex', { kind: 'boss', stage: st.id, name: st.bossName || '' });
}
function notePatSeen(id, how) {
  if (!id) return;
  rt.save.codex = rt.save.codex || { boss: {}, pat: {} };
  rt.save.codex.pat = rt.save.codex.pat || {};
  rt.save.codex.pat[id] = (rt.save.codex.pat[id] || 0) + 1;
  rt.telemetry.event('pat_codex', { id: id, how: how || null, n: rt.save.codex.pat[id] });
}

  return {
    applySkin, bossVisualOf, showBattleQuote, showBossCard,
    codexMon, codexEvo, codexBoss, notePatSeen
  };
}

/* v655 Atom 1: 막 완결 컷씬의 봉인 선택(정화 봉인 / 먹기 흡수)을 결과 화면으로 이관 — 기존 save.storyBlessing 저장 로직 그대로 */
export function renderResultSealChoice(rt, endEl, win, st) {
  const show = !!(win && st && (st.id % 4 === 0) && st.id < rt.STAGES.length && !rt.S.challenge && !rt.S.noScore);
  if (!show) { endEl.innerHTML = ''; endEl.hidden = true; return; }
  const picked = (rt.save && rt.save.storyBlessing) || '';
  endEl.innerHTML = '<div class="result-seal-choice" id="resultSealChoice" role="group" aria-label="다음 판 봉인 선택"><span class="rsc-label">다음 판 축복</span><div class="rsc-row">' +
    STORY_SEAL_CHOICES.map(function (ch) {
      return '<button type="button" class="rsc-btn' + (picked === ch.id ? ' picked' : '') + '" data-seal="' + ch.id + '" aria-pressed="' + (picked === ch.id) + '"><b>' + ch.label + '</b><small>' + ch.desc.replace('다음 판 ', '') + '</small></button>';
    }).join('') + '</div></div>';
  endEl.hidden = false;
  Array.prototype.forEach.call(endEl.querySelectorAll('[data-seal]'), function (btn) {
    btn.addEventListener('click', function (ev) {
      if (ev) ev.stopPropagation();
      const ch = STORY_SEAL_CHOICES.find(function (c) { return c.id === btn.getAttribute('data-seal'); });
      if (!ch || !rt.save) return;
      rt.save.storyBlessing = ch.id;
      if (rt.persist) rt.persist();
      if (rt.toast) rt.toast(ch.toast);
      Array.prototype.forEach.call(endEl.querySelectorAll('[data-seal]'), function (b) { const on = b === btn; b.classList.toggle('picked', on); b.setAttribute('aria-pressed', String(on)); });
    });
  });
}
