import { resolveHeroHitClip } from './heroHitFeedback.js?v=v717';
import { executionRealDt } from './soulslikeCombat.js?v=v717';
import { inkToCoins } from './currencyUnify.js?v=v717';
import { computeBossMidpointTarget, stepBossZoomPunch, resolveBossCamPreset } from './bossCombatP1.js?v=v717';
import { separateHeroFromBoss } from './bossMotionFix.js?v=v717'; import { attachBossMotion } from './bossMotionResolver.js?v=v717'; import { stepBossFacing } from './bossTurnRate.js?v=v717'; import { stepHeroDashTae } from './heroCombatTae.js?v=v717';
import { eliteSoulWindup, tickEliteSoul, ELITE_SOUL } from './bossSoulslikeA.js?v=v717';
import { applyMobFlankSteering } from './yukaSteering.js?v=v717';
import { animateResultOverlay } from './uiMotion.js?v=v717';
import { createPlayAudio } from './combatJuice.js?v=v717';
import { grantSeasonPassXp } from './seasonPass.js?v=v717'; import { syncResultRewardedSlot } from './resultRewardedSlot.js?v=v717'; import { tickStamina, tickBossFlask, stepBossStrafeMove } from './soulslikeCombat.js?v=v717';
import { stepBossVision } from './bossVision.js?v=v717';
import { renderResultSealChoice } from './bossMetaHelper.js?v=v717'; import { stepMercyTimers } from './combatCore4.js?v=v717';

export function createRunLoop(rt) {
  function syncHeroSpr(liftY) {
    if (rt.three && rt.three.heroSpr) {
      if (liftY !== undefined) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z, liftY);
      else rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
    }
  }
  const playAudio = createPlayAudio(rt);
  const $ = rt.$;
function applyDailyDungeonWin() {
  const dgRes = rt.completeDailyDungeon(rt.save, rt.S.dailyDungeon, Date.now(), rt.todayKey ? rt.todayKey() : '', { tier: rt.S.dungeonTier, trialSchool: rt.S.dungeonTrialSchool });
  if (!dgRes) return;
  rt.S.dungeonRes = dgRes;
  rt.S.energySpent = dgRes.energySpent || 0;
  grantSeasonPassXp(rt.save, 30);
  const rwTxt = rt.formatDungeonRewardLabel ? rt.formatDungeonRewardLabel(dgRes.reward) : '';
  if (rt.toast) rt.toast(dgRes.name + '(' + dgRes.tierName + ') 완료! ' + rwTxt);
  if (rt.bumpDaily) rt.bumpDaily('q_clear', 1);
}
function endRun(win, msg) {
  if (!rt.S || rt.S.won || rt.S.lost) return;
  playAudio('setBossMode', false);
  rt.S.won = win; rt.S.lost = !win; rt.S.playing = false; rt.S.paused = 'result'; rt.S.dash = null;
  if (rt.skipBossIntro && rt.isBossIntroActive && rt.isBossIntroActive()) rt.skipBossIntro(); else if ($('bossCinema')) { $('bossCinema').classList.remove('show', 'phase-splash', 'phase-out', 'mode-phase'); $('bossCinema').hidden = true; }
  rt.setDrawingActive(false);
  rt.closeQuickCards();
  rt.hideGuide();
  const sk = $('btnSkip');
  if (sk) sk.hidden = true;
  rt.S.tutorial = null; rt.S.tutSlow = 1;
  rt.closeArena();
  const st = rt.S.stage || rt.stageOf(1);
  if (win && rt.S.goal && rt.S.goal.id === 'timed' && !rt.S.goal.fail) rt.goalPass('줄어든 시간에 베었습니다');
  const stars = rt.starsFor(win);
  let coinsGain = Math.max(0, rt.save.coins - (rt.S.coin0 || 0));
  const score = (rt.S.styleScore || 0) + (rt.S.kills || 0) * 10 + (rt.S.comboMax || 0) * 5 + stars * 300 + (win ? 500 : 0);
  rt.S.stars = stars; rt.S.coinGain = coinsGain; rt.S.score = score;
  if (!rt.S.noScore) rt.telemetry.event('income', { source: 'run', stage: st.id, seconds: Math.round(rt.S.elapsed), coins: coinsGain });
  if (win && rt.S.dailyDungeon && rt.completeDailyDungeon) {
    applyDailyDungeonWin();
  } else if (win && !rt.S.noScore && !rt.S.challenge) {
    rt.S.energySpent = 0;
    rt.save.stars = rt.save.stars || {};
    rt.save.stars[st.id] = Math.max(rt.save.stars[st.id] || 0, stars);
    const rScale = (st && st.rewardScale) || 1;
    const _samsaraCycle = st.id >= 17 ? Math.floor((st.id - 1) / 16) : 0;
    const inkGain = Math.round((2 + rt.actOf(st.id) * 2 + (stars >= 3 ? 2 : 0) + _samsaraCycle * 6) * rScale);
    const inkCoins = inkToCoins(inkGain);
    rt.save.coins = (rt.save.coins || 0) + inkCoins;
    coinsGain += inkCoins;
    rt.S.coinGain = coinsGain;
    rt.S.inkGain = 0;
    rt.bumpDaily('q_clear', 1); grantSeasonPassXp(rt.save, 25);
    const maxSt = rt.MAX_STAGE || 999;
    const next = Math.min(maxSt, (rt.S.stageNo || st.id) + 1);
    rt.save.stage = Math.max(rt.save.stage || 1, next);
    if ((st.id % 4) === 0) {
      const nextAct = (rt.chapterActOf ? rt.chapterActOf(st.id) : rt.actOf(st.id)) + 1;
      const nextName = rt.actNameOf ? rt.actNameOf(nextAct) : (rt.ACT_NAMES[rt.actOf(next)] || '');
      if (st.id === rt.STAGES.length) rt.toast('무한 윤회 해금 — 제5막 「' + nextName + '」 열림');
      else rt.toast('제' + nextAct + '막 「' + nextName + '」 열림');
    }
    rt.renderStageSelect(st.id);
  }
  if (!rt.S.noScore) {
    rt.save.bestScore = Math.max(rt.save.bestScore || 0, score);
    rt.save.totalKills = (rt.save.totalKills || 0) + (rt.S.kills || 0);
    rt.save.bestCombo = Math.max(rt.save.bestCombo || 0, rt.S.comboMax || 0);
  }
  const streakBefore = rt.S.streak || 0;
  rt.S.streakAfter = rt.S.noScore ? streakBefore : rt.bumpStreak(st.id, !!win);
  rt.persist();
  const fprep = rt.fpsReport();
  const timeUp = !win && (rt.S.timeLeft || 0) <= 0;
  rt.telemetry.event('stage_end', {
    stage: rt.S.stageNo || st.id, win: !!win, time: +(rt.S.elapsed || 0).toFixed(1),
    hp: Math.max(0, rt.S.hp), hpMax: rt.maxHp(), stars: stars, kills: rt.S.kills || 0,
    comboMax: rt.S.comboMax || 0, level: rt.S.level || 1, bossState: rt.S.boss ? rt.S.boss.state : null,
    mode: rt.S.mode || rt.save.mode, timeUp: timeUp,
    bossFight: (rt.S.bossSeenAt && rt.S.boss) ? +((rt.S.elapsed || 0) - rt.S.bossSeenAt).toFixed(1) : 0,
    timeLeft: +(rt.S.timeLeft || 0).toFixed(1), streak: streakBefore, help: (rt.S.help || []).slice(),
    hits: rt.S.hits || 0, terrain: rt.S.terrain ? { rule: rt.S.terrain.kind, counts: Object.assign({}, rt.S.terrain.counts) } : null,
    star3: rt.star3Info(rt.S.stage).done, goldReflect: rt.S.goldReflectN || 0, clashWin: rt.S.clashWin || 0, shuffleLock: rt.S.shuffleLock || 0,
    goal: rt.S.goal ? { id: rt.S.goal.id, ok: !!rt.S.goal.ok, fail: !!rt.S.goal.fail, t: +(rt.S.goal.t || 0).toFixed(1) } : null
  });
  if (!win) rt.telemetry.event('death', { cause: rt.S.deathWhy || msg, hp: Math.max(0, rt.S.hp), bossState: rt.S.boss ? rt.S.boss.state : null, t: +(rt.S.elapsed || 0).toFixed(1) });
  rt.telemetry.event('fps', { stage: rt.S.stageNo || st.id, avg: +fprep.avg.toFixed(1), low: +fprep.min.toFixed(1), q: (rt.three && rt.three.bloom) ? rt.three.bloom.quality : null });
  rt.telemetry.save();
  if (rt.audio) { if (rt.audio.setCombatTension) rt.audio.setCombatTension({ styleTier: 0, hpRatio: 1, dt: 0 }); rt.audio.stopBgm(); }
  const _srEnd = $('styleRankHud'); if (_srEnd) { _srEnd.hidden = true; _srEnd.classList.remove('pop', 'decaying'); }
  const _acEnd = $('awakeningCutin'); if (_acEnd) { _acEnd.hidden = true; _acEnd.classList.remove('show'); }
  const _lhEnd = $('lowHpVignette'); if (_lhEnd) _lhEnd.classList.remove('on', 'critical');
  const _shEnd = $('schoolHud'); if (_shEnd) { _shEnd.hidden = true; _shEnd._lastKey = ''; }
  const _sdEnd = $('schoolDetailPop'); if (_sdEnd) _sdEnd.hidden = true;
  const nextId = (rt.S.stageNo || st.id) + 1;
  const nextSt = nextId <= (rt.MAX_STAGE || 999) ? rt.stageOf(nextId) : null;
  $('resultKicker').textContent = rt.S.dailyDungeon ? ('일일 비경 · ' + ((rt.dungeonDef && rt.dungeonDef(rt.S.dailyDungeon)) ? rt.dungeonDef(rt.S.dailyDungeon).name : rt.S.dailyDungeon)) : (rt.S.stageNo ? (rt.S.stageNo + '장 · ' + st.name + ' · ' + rt.curMode().name) : '연습');
  $('resultTitle').textContent = win ? '베었다' : '쓰러졌다';
  try {
    const rtEl = $('resultTitle');
    if (rtEl && rtEl.parentNode) {
      let card = document.getElementById('resultMastery');
      if (!card) {
        card = document.createElement('div');
        card.id = 'resultMastery';
        card.className = 'result-mastery-bar';
        (rtEl.closest('.result-crest-banner') || rtEl).insertAdjacentElement('afterend', card);
      }
      const sec = Math.max(0, Math.round(rt.S.elapsed || 0));
      const mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
      const hpRatio = Math.max(0, (rt.S.hp || 0) / Math.max(1, rt.maxHp()));
      const gradePts = (win ? 40 : 0) + Math.round(hpRatio * 30) + Math.min(20, (rt.S.justParryN || 0) * 8 + (rt.S.parryOkN || 0) * 3) + Math.min(15, (rt.S.poiseBreaksN || 0) * 5) + Math.min(15, Math.floor((rt.S.comboMax || 0) / 2));
      const grade = !win ? 'C' : (gradePts >= 82 ? 'S' : (gradePts >= 62 ? 'A' : 'B'));
      const gradeCls = grade === 'S' ? 'g-s' : (grade === 'A' ? 'g-a' : (grade === 'B' ? 'g-b' : 'g-c'));
      const jpN = rt.S.justParryN || 0;
      let rankBadge = '';
      if (win && !rt.S.noScore && rt.S.stageNo && rt.recordBossRank && rt.save) {
        const rr = rt.recordBossRank(rt.save, rt.S.stageNo, grade, sec, rt.S.hits || 0);
        if (rr && rr.isNewBest) rankBadge = '<em class="rm-sub">신기록</em>';
        else if (rr && rr.bestGrade) rankBadge = '<em class="rm-sub">최고 ' + rr.bestGrade + '</em>';
        if (rt.unlockBossSeal) {
          const sealRes = rt.unlockBossSeal(rt.save, rt.S.stageNo, grade);
          rt.S._lastBossSealRes = sealRes;
        }
        if (rt.grantSamsaraMilestones) {
          const gotM = rt.grantSamsaraMilestones(rt.save, rt.S.stageNo);
          if (gotM && gotM.length && rt.toast) {
            const m0 = gotM[gotM.length - 1];
            rt.toast('윤회 돌파 보상! 칭호 [' + m0.title + '] 획득!');
          }
        }
        if (rt.persist) rt.persist();
      }
      card.innerHTML =
        '<div class="rm-cell"><span class="rm-lbl">전투 등급</span><strong class="rm-grade ' + gradeCls + '">' + grade + '</strong>' + rankBadge + '</div>' +
        '<div class="rm-cell"><span class="rm-lbl">막기</span><strong>' + (rt.S.parryOkN || 0) + '회</strong>' + (jpN > 0 ? '<em class="rm-sub">완벽 ' + jpN + '</em>' : '') + '</div>' +
        '<div class="rm-cell"><span class="rm-lbl">자세격파</span><strong>' + (rt.S.poiseBreaksN || 0) + '회</strong></div>' +
        '<div class="rm-cell"><span class="rm-lbl">소요 시간</span><strong>' + mm + ':' + ss + '</strong></div>';
    }
  } catch (_) { /* non-fatal fallback */ }
  rt.S.goldStar = !!(win && rt.curMode().gold);
  const starsEl = $('resultStars');
  if (win) {
    starsEl.classList.remove('defeat-seal');
    starsEl.setAttribute('aria-label', '획득 별 ' + stars + '/3' + (rt.S.goldStar ? ' · 금별' : ''));
    starsEl.innerHTML = [0, 1, 2].map(function (i) {
      return '<i aria-hidden="true" class="' + (i < stars ? 'on' : '') + (i < stars && rt.S.goldStar ? ' gold' : '') + '">★</i>';
    }).join('') + (rt.S.goldStar ? '<em class="gold-star">금별</em>' : '');
  } else {
    starsEl.classList.add('defeat-seal');
    starsEl.setAttribute('aria-label', '전투 패배 · 획득 별 0/3');
    starsEl.textContent = '패배 · 다시 일어서라';
  }
  const _cb = (msg || '').trim(); $('resultBody').textContent = (!_cb || _cb === '귀물을 베었습니다.' || _cb === '전투에서 쓰러졌습니다.') ? '' : _cb;
  const endEl = $('resultEnding');
  if (endEl) {
    if (win && st.id === rt.STAGES.length && !rt.S.challenge) {
      let sumStars = 0;
      const stMap = rt.save.stars || {};
      for (let i = 1; i <= rt.STAGES.length; i++) sumStars += (stMap[i] || 0);
      endEl.innerHTML =
        '<h3>심안 완성 — 윤회의 수호자</h3>' +
        '<p>검은 달이 걷히고 도성에 새벽빛이 돌아왔다. 명부에서 이름이 지워진 검객은 묵검에 혼을 깃들여, 되살아나는 흑월을 베어내는 윤회의 수호자로 남았다.</p>' +
        '<p class="ending-summary">누적 처치 ' + (rt.save.totalKills || rt.S.kills || 0).toLocaleString() + '기 · 최고 콤보 ' + (rt.save.bestCombo || rt.S.comboMax || 0) + ' · 총 별 ★ ' + sumStars + '/' + (rt.STAGES.length * 3) + '</p>';
      endEl.hidden = false;
    } else if (endEl) {
      renderResultSealChoice(rt, endEl, win, st); /* v655: 유언 대신 막 완결 봉인 선택 */
    } else {
      endEl.innerHTML = '';
      endEl.hidden = true;
    }
  }
  const hpPct = Math.round((rt.S.hp / Math.max(1, rt.maxHp())) * 100);
  const _sc = rt.S && rt.S._schoolCache;
  const _scMeta = [
    { k: 'flash', n: '섬광', c: '#5be8d2' },
    { k: 'flame', n: '화염', c: '#ff7042' },
    { k: 'frost', n: '빙결', c: '#7ce8ff' },
    { k: 'shadow', n: '묵영', c: '#c28bff' }
  ];
  const _scChips = [];
  if (_sc) {
    for (let si = 0; si < _scMeta.length; si++) {
      const m = _scMeta[si], t = _sc[m.k] || 0;
      if (t > 0) _scChips.push('<button type="button" class="rs-chip" data-school="' + m.k + '" style="border-color:' + m.c + ';color:' + (t >= 2 ? '#fff6dc' : m.c) + '">' + m.n + (t >= 2 ? ' 각성' : ' 입문') + '</button>');
    }
  }
  const _kpiRows = [
    ['처치', (rt.S.kills || 0).toLocaleString() + '기'],
    ['콤보', (rt.S.comboMax || 0) + '연타'],
    ['엽전', '+' + coinsGain.toLocaleString()],
  ].map(function (r) {
    return '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>';
  }).join('');
  $('resultStats').innerHTML = _kpiRows + (_scChips.length ? ('<li class="result-schools-row">' + _scChips.join('') + '</li>') : '');
  let note = '';
  if (rt.S.challenge) {
    const c = rt.challengeOf(rt.S.challenge);
    if (c && rt.S.challenge === 'bossrush') note = '보스 러시 ' + (rt.S.bossIdx || 0) + '/' + rt.STAGES.length + ' · 무피격 ' + (rt.S.rushNoHitN || 0) + '회 · 최고 ' + (rt.save.records.bossrush || 0) + (rt.save.records.bossrushBestSec ? (' (' + rt.save.records.bossrushBestSec + '초)') : '');
    else if (c && rt.S.challenge === 'endless') note = '무한 심연 — 귀물 ' + (rt.S.endlessBossN || 0) + ' · 최고 기록 ' + (rt.save.records.endless || 0);
    else if (c) note = c.name + ' — 제약 ' + (rt.S.trialPool || []).map(function (k) { return rt.SHAPE_MARK[k] || k; }).join(' ');
  } else if (rt.S.missions && rt.S.missions.length === 3 && rt.evalRunMissions) {
    const mev = rt.evalRunMissions(rt.S.missions, rt.S, rt.maxHp());
    if (mev.doneCount >= 3) note = '판별 임무 3/3 모두 완료';
    else {
      const rem = mev.items.filter(function (it) { return !it.done; }).map(function (it) { return it.label + ' (' + it.prog + ')'; });
      note = '판별 임무 ' + mev.doneCount + '/3 · 남은 목표: ' + rem.join(' · ');
    }
  } else if (win && stars < 3 && stars < rt.starCap()) {
    const lack = [];
    if (rt.S.hp / Math.max(1, rt.maxHp()) < 0.5 && (rt.S.hits || 0) > (rt.CFG.star2Hits || 3)) lack.push('체력 50% 이상 또는 피격 3회 이하(지금 ' + (rt.S.hits || 0) + '회)');
    const s3i = rt.star3Info(st);
    if (!s3i.done) lack.push(s3i.short);
    note = '★ 더 받으려면: ' + lack.join(' · ');
  } else if (win && rt.starCap() < 3) {
    note = '수련 모드는 별 2개까지입니다 — 정석에서 세 번째 별을 노리세요.';
  } else if (!win) {
    const _lpId = rt.S && (rt.S.lastBossGimmick || (rt.S.boss && rt.S.boss.pat));
    const _lpMeta = (_lpId && rt.getPatternMeta) ? rt.getPatternMeta(_lpId) : null;
    const _cp = rt.computeCombatPower ? rt.computeCombatPower(rt.save) : 0;
    const _recCp = (rt.stageRecommendedPower && st) ? rt.stageRecommendedPower(st.id || 1) : 0;
    note = rt.diagnoseDefeatReason ? rt.diagnoseDefeatReason({
      timeUp: timeUp,
      vulnStacks: (rt.S && rt.S.vulnStacks) || 0,
      bossGimmickName: _lpMeta && _lpMeta.name,
      bossGimmickCounter: _lpMeta && (_lpMeta.counter || _lpMeta.hint),
      cp: _cp,
      recCp: _recCp,
      parries: (rt.S && rt.S.parries) || 0,
      hits: (rt.S && rt.S.hits) || 0
    }) : '2~3꺾기 자유베기로 자세를 무너뜨리고, 취약 시 탭 패링으로 반격하세요.';
  }
  $('resultNext').textContent = note;
  const helpEl = $('resultHelp');
  if (helpEl) {
    const hs = (rt.S.help && rt.S.help.length) ? rt.S.help.slice() : [];
    helpEl.textContent = hs.length ? ('도움이 적용됐다 — ' + hs.join(' · ')) : '';
    helpEl.hidden = !hs.length;
  }
  const offerKey = st.id + ':' + (rt.S.streakAfter || 0);
  const offerBox = $('btnTrainOffer');
  if (offerBox) {
    const offer = !win && (rt.S.streakAfter || 0) >= 3 && rt.curMode().id === 'jeongseok' && rt.save.trainOffered !== offerKey;
    offerBox.hidden = !offer;
    if (offer) offerBox.textContent = '수련 모드로 한 판';
  }
  const sealBannerEl = $('resultSealBanner');
  if (sealBannerEl) {
    const sr = rt.S && rt.S._lastBossSealRes;
    if (win && sr && sr.seal) {
      const rankTxt = sr.newTier === 3 ? 'S 극인' : (sr.newTier === 2 ? 'A 인장' : 'B 인장');
      sealBannerEl.style.setProperty('--bs-accent', sr.seal.accent);
      sealBannerEl.innerHTML =
        '<img src="assets/portraits/' + sr.seal.portrait + '.webp?v=v717" alt="' + sr.seal.bossName + '" width="46" height="46">' +
        '<div class="rsb-body"><span class="rsb-kicker">' + (sr.upgraded ? '✦ 영구 보스 인장 각인!' : '영구 보스 인장 유지') + ' · ' + rankTxt + '</span>' +
        '<strong>' + sr.seal.name + '</strong>' +
        '<span class="rsb-desc">' + sr.seal.descOf(sr.newTier) + '</span></div>';
      sealBannerEl.hidden = false;
    } else {
      sealBannerEl.hidden = true;
      sealBannerEl.innerHTML = '';
    }
  }
  const revEl = $('resultDefeatReview');
  if (revEl) {
    if (!win) {
      const _patId = rt.S && (rt.S.lastBossGimmick || (rt.S.boss && rt.S.boss.pat));
      const _patMeta = (_patId && rt.getPatternMeta) ? rt.getPatternMeta(_patId) : null;
      const _ico = rt.patternGimmickIconOf ? rt.patternGimmickIconOf(_patId) : 'gimmick_seal_crystal';
      const _title = _patMeta ? ('패배 복기 · [' + _patMeta.name + ']') : '패배 복기 · 전투 요령';
      const _rawWhy = rt.S && rt.S.deathWhy;
      const _cleanWhy = (_rawWhy && /[가-힣]/.test(_rawWhy) && _rawWhy !== msg) ? _rawWhy : '';
      const _line1 = (_patMeta && _patMeta.guides && _patMeta.guides[0]) || _cleanWhy || '위험 예고 시 직각 일섬이나 패링으로 빈틈을 여세요.';
      let _bossHpHtml = '';
      if (rt.S && rt.S.boss && rt.S.boss.maxHp > 0 && rt.S.boss.hp > 0) {
        const _bPct = Math.max(1, Math.min(100, Math.round((rt.S.boss.hp / rt.S.boss.maxHp) * 100)));
        const _near = _bPct <= 30 ? ' · 거의 다 왔다!' : '';
        _bossHpHtml = '<div class="rdr-boss-hp"><span>보스 잔여 <b>' + _bPct + '%</b>' + _near + '</span><div class="rdr-hp-bar"><i style="width:' + _bPct + '%"></i></div></div>';
      }
      revEl.innerHTML =
        '<img class="rdr-ico" src="assets/icons/' + _ico + '.webp?v=v717" alt="' + _title + '" width="38" height="38">' +
        '<div class="rdr-body"><strong class="rdr-title">' + _title + '</strong>' +
        '<p class="rdr-counter">' + _line1 + '</p>' + _bossHpHtml + '</div>';
      revEl.hidden = false;
    } else {
      revEl.hidden = true;
      revEl.innerHTML = '';
    }
  }
  function syncResultUpgradeCta(action) {
    const qBtn = $('btnResultUpgrade');
    if (!qBtn) return;
    if (!win && action && action.ready) {
      qBtn.hidden = false;
      qBtn.dataset.kind = action.kind || 'stat';
      qBtn.dataset.stat = action.id || '';
      qBtn.dataset.rail = action.shopRail || 'stat';
      qBtn.textContent = action.ctaLabel;
    } else {
      qBtn.hidden = true;
    }
  }
  function refreshResultGoalAndClaim() {
    const goalBox = $('resultGoalBox');
    const action = rt.resolveResultGoalAction ? rt.resolveResultGoalAction(rt.save, rt.CFG) : null;
    if (goalBox && action && action.goal) {
      const gp = action.goal;
      goalBox.hidden = false;
      goalBox.classList.toggle('ready', !!gp.ready);
      const lEl = $('rgLabel'), pEl = $('rgPct'), fEl = $('rgFill'), sEl = $('rgSub');
      if (lEl) lEl.textContent = '다음 목표 · ' + gp.label;
      if (pEl) pEl.textContent = gp.ready ? '강화 가능!' : (gp.pct + '%');
      if (fEl) fEl.style.width = gp.pct + '%';
      if (sEl) {
        const inkTxt = gp.inkTarget ? (' · 먹묵 ' + (gp.inkCur || 0) + '/' + gp.inkTarget) : '';
        sEl.textContent = gp.ready ? '아래 버튼으로 바로 강화할 수 있습니다' : ('엽전 ' + gp.cur.toLocaleString() + ' / ' + gp.target.toLocaleString() + inkTxt);
      }
    } else if (goalBox) {
      goalBox.hidden = true;
    }
    syncResultUpgradeCta(action);
    const claimBtn = $('btnResultClaimAll');
    if (claimBtn && (rt.dailyQuestsForDate || rt.DAILY_QUESTS) && rt.claimDailyQuestReward && rt.save && rt.save.daily) {
      const prog = rt.save.daily.prog || {};
      const claimed = rt.save.daily.claimed || {};
      const dk0 = rt.todayKey ? rt.todayKey() : (rt.save.daily && rt.save.daily.date) || '';
      const activeList = rt.dailyQuestsForDate ? rt.dailyQuestsForDate(dk0) : rt.DAILY_QUESTS;
      const readyQs = activeList.filter(function (q) { return !claimed[q.id] && (prog[q.id] || 0) >= q.goal; });
      if (readyQs.length > 0) {
        let sumC = 0, sumI = 0;
        readyQs.forEach(function (q) { sumC += (q.coins || 0); sumI += (q.ink || 0); });
        claimBtn.hidden = false;
        claimBtn.textContent = '✦ 수련 보상 ' + readyQs.length + '건 (+' + sumC.toLocaleString() + ')';
        claimBtn.onclick = function () {
          let gotC = 0, gotI = 0, cnt = 0;
          const dk = rt.todayKey ? rt.todayKey() : (rt.save.daily && rt.save.daily.date) || '';
          readyQs.forEach(function (q) {
            const rw = rt.claimDailyQuestReward(rt.save, dk, q.id);
            if (rw) { gotC += (rw.coins || 0); gotI += (rw.ink || 0); cnt++; }
          });
          if (cnt > 0) {
            rt.persist(); rt.renderHud();
            if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
            rt.toast('수련 보상 ' + cnt + '건 수령! (+' + gotC.toLocaleString() + '엽전)');
            refreshResultGoalAndClaim();
  const shareBtn = $('btnResultShare');
  if (shareBtn) {
    if (win) {
      shareBtn.hidden = false;
      shareBtn.onclick = function () {
        const sw = rt.swordOf ? rt.swordOf(rt.save) : null;
        const flv = (sw && rt.swordForgeLv) ? rt.swordForgeLv(rt.save, sw.id) : 0;
        const swTxt = sw ? (sw.name + (flv >= 6 ? (' 초월+' + flv) : (flv > 0 ? (' +' + flv) : ''))) : '묵검';
        const sec = Math.max(0, Math.round(rt.S.elapsed || 0));
        const mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
        const actT = rt.activeTitleOf ? rt.activeTitleOf(rt.save) : '';
        const stageHdr = rt.S.challenge === 'bossrush'
          ? ('보스 러시 ' + (rt.S.bossIdx || 0) + '/' + rt.STAGES.length + ' (무피격 ' + (rt.S.rushNoHitN || 0) + '회)')
          : ((rt.S.stageNo || st.id) + '장 ' + st.name);
        const recap = '[심안: 묵검] ' + stageHdr + ' 클리어 (' + mm + ':' + ss + ') · 최대 ' + (rt.S.comboMax || 0) + '콤보 · 무구: ' + swTxt + (actT ? (' · 칭호: ' + actT) : '');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(recap).then(function () {
            rt.toast('전적 요약을 클립보드에 복사했습니다!');
          }).catch(function () {
            window.prompt('전적 요약:', recap);
          });
        } else {
          window.prompt('전적 요약:', recap);
        }
      };
    } else {
      shareBtn.hidden = true;
    }
  }
          }
        };
      } else {
        claimBtn.hidden = true;
      }
    }
  }
  refreshResultGoalAndClaim();

  const drillSub = $('btnResultDrill');
  const codexSub = $('btnResultCodex');
  const lastPatId = rt.S && (rt.S.lastBossGimmick || (rt.S.boss && rt.S.boss.pat));
  const lastPatMeta = (lastPatId && rt.getPatternMeta) ? rt.getPatternMeta(lastPatId) : null;
  if (drillSub) drillSub.hidden = true;
  if (codexSub) codexSub.hidden = true;
  const retrySub = $('btnResultRetry'), isVictoryNext = !!(win && nextSt);
  const resActions = $('ov-result')?.querySelector('.result-actions');
  if (resActions) resActions.classList.toggle('is-victory-next', isVictoryNext);
  if (isVictoryNext) {
    $('btnResultGo').textContent = '다음 장 — ' + nextSt.name;
    rt.S.nextStage = nextSt.id;
    if (retrySub) retrySub.hidden = false;
  } else {
    $('btnResultGo').textContent = '다시하기';
    rt.S.nextStage = null;
    if (retrySub) retrySub.hidden = true;
  }
  $('btnResultGo').classList.toggle('long', $('btnResultGo').textContent.length > 8);
  syncResultRewardedSlot(rt, win);
  const showResultNow = function () {
    rt.showOv('ov-result');
    if (!(rt.qa && rt.qa.noDelay)) animateResultOverlay($('ov-result'), $('resultStars'), $('resultStats'));
    rt.renderHud();
  };
  /* v655 Atom 1: 막 완결·엔딩 스토리 컷씬 자동 재생 제거 — 바로 결과 화면 */
  showResultNow();
}

/* v0.43: 무리 간 간격 유지(separation). 좁은 무리에서 서로 밀어내 한 덩어리로 겹치지 않게 한다.
   비용: 살아 있는 잔몹 n 에 대해 n(n-1)/2 거리 비교(상한 45마리 → 1천 회 내외). */
function separateCrowd(dt) {
  if (!rt.S || !rt.S.zombies || rt.S.zombies.length < 2) return;
  const list = [];
  for (let i = 0; i < rt.S.zombies.length; i++) {
    const z = rt.S.zombies[i];
    if (z && z.alive && !z.isBoss && !z.isClone && !z.isPillar && !z.isTotem) list.push(z);
  }
  const n = list.length;
  if (n < 2) return;
  const k = Math.min(1, dt * 14) * 0.5;
  for (let i = 0; i < n; i++) {
    const a = list[i];
    for (let j = i + 1; j < n; j++) {
      const b = list[j];
      const dx = a.x - b.x, dz = a.z - b.z;
      const min = (a.r + b.r) * 1.32;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.001;
      const push = (min - d) * k;
      const ux = dx / d, uz = dz / d;
      if (!(a.frozen > 0)) { a.x += ux * push; a.z += uz * push; }
      if (!(b.frozen > 0)) { b.x -= ux * push; b.z -= uz * push; }
    }
  }
}

/* v346: 전투 중 하이리스크 2택 기연 — 수묵 제단 */
const ALTAR_PAIRS = [
  {
    a: { tag: '수라의 맹약', name: '피의 검기', desc: '이번 판 공격력 +35% · 대신 받는 피해 +25%', apply: function () { rt.S.altarDmgMul = (rt.S.altarDmgMul || 1) * 1.35; rt.S.altarTakenMul = (rt.S.altarTakenMul || 1) * 1.25; rt.toast('수라의 맹약 체결 — 공격력 +35% · 받는 피해 +25%'); } },
    b: { tag: '심안의 가호', name: '고요한 숨결', desc: '최대 체력 +40 · 즉시 체력 45% 회복', apply: function () { rt.S.runHp = (rt.S.runHp || 0) + 40; rt.S.hp = Math.min(rt.maxHp(), (rt.S.hp || 0) + Math.round(rt.maxHp() * 0.45)); rt.renderHud(); rt.toast('심안의 가호 — 최대 체력 +40 · 회복 완료'); } }
  },
  {
    a: { tag: '혈월의 광기', name: '생명 연소', desc: '이번 판 공격력 +45% · 현재 체력 25% 소모', apply: function () { rt.S.altarDmgMul = (rt.S.altarDmgMul || 1) * 1.45; rt.S.hp = Math.max(1, Math.round((rt.S.hp || 1) * 0.75)); rt.renderHud(); rt.toast('혈월의 광기 — 공격력 +45% · 체력 25% 소모'); } },
    b: { tag: '비취의 수호', name: '완전한 기운', desc: '참 필살기 게이지 100% 즉시 충전 · 체력 20% 회복', apply: function () { rt.S.charge = rt.CFG.cleaveCharge || 100; rt.S.hp = Math.min(rt.maxHp(), (rt.S.hp || 0) + Math.round(rt.maxHp() * 0.20)); rt.renderHud(); rt.toast('비취의 수호 — 참 게이지 100% 충전!'); } }
  },
  {
    a: { tag: '탐욕의 저주', name: '황금의 대가', desc: '이번 판 엽전 획득 +60% · 적 이동속도 +15%', apply: function () { rt.S.altarCoinMul = (rt.S.altarCoinMul || 1) * 1.60; rt.S.altarSpdMul = (rt.S.altarSpdMul || 1) * 1.15; rt.toast('탐욕의 저주 — 엽전 +60% · 적 속도 +15%'); } },
    b: { tag: '검기의 깨달음', name: '즉시 각성', desc: '지금 바로 보너스 각성 카드 +1회 선택', apply: function () { rt.S._charmLv = (rt.S._charmLv || 0) + 1; setTimeout(function () { if (rt.S && rt.S.playing && !rt.S.paused && rt.openLevelUp) rt.openLevelUp(); }, 120); } }
  }
];
function openInkAltar() {
  const ov = $('ov-altar');
  if (!ov || !rt.S || rt.S.paused) return;
  const pair = ALTAR_PAIRS[Math.floor(Math.random() * ALTAR_PAIRS.length)];
  rt.S.paused = 'altar';
  if ($('altarTagA')) $('altarTagA').textContent = pair.a.tag;
  if ($('altarNameA')) $('altarNameA').textContent = pair.a.name;
  if ($('altarDescA')) $('altarDescA').textContent = pair.a.desc;
  if ($('altarTagB')) $('altarTagB').textContent = pair.b.tag;
  if ($('altarNameB')) $('altarNameB').textContent = pair.b.name;
  if ($('altarDescB')) $('altarDescB').textContent = pair.b.desc;
  const closeAltar = function (choice, isCurse) {
    ov.classList.remove('show');
    if (rt.S && rt.S.paused === 'altar') rt.S.paused = false;
    if (choice && choice.apply) choice.apply();
    if (isCurse && rt.audio && rt.audio.bossSlam) rt.audio.bossSlam();
    else if (choice && rt.audio && rt.audio.rewardOpen) rt.audio.rewardOpen();
    else if (rt.audio && rt.audio.uiClick) rt.audio.uiClick(false);
  };
  if ($('btnAltarA')) $('btnAltarA').onclick = function () { closeAltar(pair.a, true); };
  if ($('btnAltarB')) $('btnAltarB').onclick = function () { closeAltar(pair.b, false); };
  if ($('btnAltarSkip')) $('btnAltarSkip').onclick = function () { closeAltar(null, false); };
  ov.classList.add('show');
  if (rt.audio && rt.audio.gong) rt.audio.gong();
}

function stepCoreTimers(dt) {
  rt.S.elapsed += dt;
  rt.S.noHitStreak = (rt.S.noHitStreak || 0) + dt;
  if (rt.S.noHitStreak > (rt.S.noHitStreakMax || 0)) rt.S.noHitStreakMax = rt.S.noHitStreak;
  const bossFreeze = !!(rt.S.boss && rt.S.boss.alive && rt.S.stage && rt.S.stage.bossFreezeTimer !== false);
  if (!bossFreeze) rt.S.timeLeft -= dt;
  if (rt.S.iframe > 0) rt.S.iframe -= dt;
  if (rt.S.hitIframe > 0) rt.S.hitIframe = Math.max(0, rt.S.hitIframe - dt); stepMercyTimers(rt.S, dt);
  if (rt.S.rushT > 0) rt.S.rushT = Math.max(0, rt.S.rushT - dt);
  if (rt.S.parryCd > 0) rt.S.parryCd = Math.max(0, rt.S.parryCd - dt);
  if (rt.S.vulnT > 0) { rt.S.vulnT = Math.max(0, rt.S.vulnT - dt); if (rt.S.vulnT <= 0) rt.S.vulnStacks = 0; rt.renderVulnBadge(); }
  rt.syncBossOrbitSpirits(dt);
  if (rt.S.parryBufT > 0) {
    rt.S.parryBufT = Math.max(0, rt.S.parryBufT - dt);
    if (rt.S.parryCd <= 0 && rt.S.playing && !rt.S.paused) { rt.S.parryBufT = 0; rt.doParry(); }
  }
  if (rt.S.armorJudgeT > 0) rt.S.armorJudgeT = Math.max(0, rt.S.armorJudgeT - dt);
  if (rt.S.parryFlash > 0) rt.S.parryFlash = Math.max(0, rt.S.parryFlash - dt);
  if (rt.S.cleaveFx > 0) rt.S.cleaveFx = Math.max(0, rt.S.cleaveFx - dt);
  if (rt.S.cleaveFx <= 0 && rt.S._cleaveLv > 0 && !rt.S.paused && rt.S.playing) {
    const n = rt.S._cleaveLv;
    rt.S._cleaveLv = 0;
    if (n > 1) rt.S._pendingLv = (rt.S._pendingLv || 0) + (n - 1);
    rt.openLevelUp();
  }
  if (rt.S.fogPulse > 0) rt.S.fogPulse = Math.max(0, rt.S.fogPulse - dt / 0.6);
  if (rt.S.comboGrace > 0) rt.S.comboGrace = Math.max(0, rt.S.comboGrace - dt);
  if (rt.S.mirrorUsed && (rt.S.mirrorCd || 0) > 0) {
    rt.S.mirrorCd = Math.max(0, rt.S.mirrorCd - dt);
    if (rt.S.mirrorCd <= 0) { rt.S.mirrorUsed = false; }
  }
}
function applyEnemyFlinchPose(z) {
  if (!z.obj) return;
  const ud = z.obj.userData || (z.obj.userData = {});
  if (!ud._baseScale) ud._baseScale = { x: z.obj.scale.x || 1, y: z.obj.scale.y || 1, z: z.obj.scale.z || 1 };
  const bs = ud._baseScale;
  if (z.flinchT > 0) {
    const fDur = z.isBoss ? 0.16 : Math.max(rt.CFG.flinchDur || 0.17, 0.21);
    const fu = Math.max(0, Math.min(1, z.flinchT / fDur));
    const sq = Math.sin(fu * Math.PI);
    const lean = (z.isBoss ? 0.14 : 0.36) * sq;
    const hdx = z.hitDirX || 0, hdz = z.hitDirZ || 1;
    z.obj.scale.set(bs.x * (1 + 0.14 * sq), bs.y * (1 - 0.16 * sq), bs.z * (1 + 0.14 * sq));
    z.obj.rotation.x = hdz * lean;
    z.obj.rotation.z = -hdx * lean;
    if (ud.sprite) {
      const fk = 1 + 1.85 * fu;
      if (ud.rig || ud.m3d) rt.art.tintChar(z.obj, fk, fk * 0.96, fk * 0.86);
      else ud.sprite.material.color.setRGB(fk, fk * 0.96, fk * 0.86);
    }
  } else if (Math.abs(z.obj.scale.y - bs.y) > 1e-4 || Math.abs(z.obj.rotation.x) > 1e-4 || Math.abs(z.obj.rotation.z) > 1e-4) {
    z.obj.scale.set(bs.x, bs.y, bs.z);
    z.obj.rotation.x = 0;
    z.obj.rotation.z = 0;
  }
}
function step(dt) {
  if (!rt.S || !rt.S.playing || rt.S.paused) return;
  if (rt.S.boss?.alive && !rt.S.boss.hp) {
    rt.stepBoss(rt.S.boss,dt);
    if (rt.S.boss?.alive && rt.art.tickChar) {
      if (rt.S.boss.obj && rt.S.boss.obj.userData && rt.S.hero) {
        let _yd = Math.atan2(rt.S.hero.x - rt.S.boss.x, rt.S.hero.z - rt.S.boss.z) - (rt.S.boss.obj.rotation ? rt.S.boss.obj.rotation.y : 0);
        while (_yd > Math.PI) _yd -= Math.PI * 2;
        while (_yd < -Math.PI) _yd += Math.PI * 2;
        rt.S.boss.obj.userData._lookYawDelta = _yd;
      }
      rt.art.tickChar(rt.S.boss.obj,'boss','boss:'+rt.S.boss.state,dt,0,0);
    }
    return;
  }
  stepCoreTimers(dt);
  if (rt.S.inputQueue) {
    const busy = !!rt.S.dash || (rt.S.dashQueue && rt.S.dashQueue.length) || !!(rt.S.terrain && rt.S.terrain.stumbleT > 0);
    rt.S.inputQueue.prune(rt.now(), busy);
    rt.S.inputBuf = rt.S.inputQueue.peek();
  } else if (rt.S.inputBuf) {
    const busy = !!rt.S.dash || (rt.S.dashQueue && rt.S.dashQueue.length);
    const age = rt.now() - rt.S.inputBuf.t0;
    if ((!busy && age > (rt.S.inputBuf.ttl || 450) + 350) || age > 1400) rt.S.inputBuf = null;
  }
  if (rt.S.landRipple && rt.S.landRipple.t > 0) {
    rt.S.landRipple.t -= dt / (rt.S.landRipple.dur || 0.45);
    if (rt.S.landRipple.t <= 0) rt.S.landRipple = null;
  }
  if (rt.S.bounce && !rt.S.dash) {
    rt.S.bounce.t += dt;
    const u = rt.clamp(rt.S.bounce.t / (rt.S.bounce.dur || 0.16), 0, 1);
    const k = 1 - (1 - u) * (1 - u);
    rt.S.hero.x = rt.S.bounce.from.x + (rt.S.bounce.to.x - rt.S.bounce.from.x) * k;
    rt.S.hero.z = rt.S.bounce.from.z + (rt.S.bounce.to.z - rt.S.bounce.from.z) * k;
    syncHeroSpr(0);
    if (u >= 1) rt.S.bounce = null;
  }
  if (rt.S.hurtFlash > 0) {
    rt.S.hurtFlash -= dt;
    if (rt.S.hurtFlash <= 0) {
      rt.S.hurtFlash = 0;
      const app = $('app');
      if (app) app.classList.remove('hurt');
    }
  }
  if (rt.S.practiceT > 0) rt.S.practiceT -= dt;
  if (rt.S.sightWave > 0 && !rt.qa.freezeWave) rt.S.sightWave = Math.max(0, rt.S.sightWave - dt / (rt.CFG.sightWaveDur || 0.45));
  if (rt.S.combo > 0) {
    /* 선입력으로 이어진 연쇄는 판정을 조금 더 봐준다. */
    if (!(rt.S.comboGrace > 0)) {
      rt.S.comboIdle = (rt.S.comboIdle || 0) + dt;
      const cTimeout = (rt.CFG.comboTimeout || 2.8) + ((rt.relicOn(rt.save, 'multi_seal') && (rt.S.multiSealStreak || 0) >= 3) ? 0.4 : 0);
      if (rt.S.comboIdle > cTimeout) { rt.comboBreak(); rt.S.comboIdle = 0; }
    }
  }
  if (rt.S.comboFlash > 0) {
    rt.S.comboFlash = Math.max(0, rt.S.comboFlash - dt);
    if (rt.S.comboFlash <= 0 && $('comboLabel')) $('comboLabel').classList.remove('tier');
  }
  /* v426 실시간 기예 랭크 감쇠(3.8초 유휴 후) + 상단 우측 수묵 도장 HUD 갱신 */
  if ((rt.S.styleLive || 0) > 0) {
    rt.S.styleLiveIdle = (rt.S.styleLiveIdle || 0) + dt;
    if (rt.S.styleLiveIdle > 3.8) {
      rt.S.styleLive = Math.max(0, rt.S.styleLive - dt * 11.5);
    }
  }
  const srEl = $('styleRankHud');
  if (srEl && rt.liveStyleRankOf) {
    const sLive = rt.S.styleLive || 0;
    if (sLive < 1) {
      if (!srEl.hidden) { srEl.hidden = true; srEl._tierKey = ''; srEl._pctKey = -1; srEl._dec = false; }
      rt.S._lastStyleTier = -1;
    } else {
      const sr = rt.liveStyleRankOf(sLive);
      if (srEl.hidden) srEl.hidden = false;
      const _isDec = (rt.S.styleLiveIdle || 0) > 3.8;
      if (srEl._dec !== _isDec) { srEl._dec = _isDec; srEl.classList.toggle('decaying', _isDec); }
      const _tKey = String(sr.tier);
      if (srEl._tierKey !== _tKey) {
        srEl._tierKey = _tKey;
        srEl.setAttribute('data-tier', _tKey);
        srEl.style.setProperty('--sr-accent', sr.accent);
        const stEl = $('srStamp');
        const tiEl = $('srTitle');
        const bfEl = $('srBuff');
        if (stEl) stEl.textContent = sr.label;
        if (tiEl) tiEl.textContent = sr.title;
        if (bfEl) {
          const cPct = Math.round((sr.chargeMul - 1) * 100);
          const crPct = Math.round(sr.critAdd * 100);
          bfEl.textContent = crPct > 0 ? ('참 +' + cPct + '% · 치명 +' + crPct + '%') : '기예 예열';
        }
      }
      const _pctInt = Math.round(sr.progress * 100);
      if (srEl._pctKey !== _pctInt) {
        srEl._pctKey = _pctInt;
        const flEl = $('srFill');
        if (flEl) flEl.style.width = _pctInt + '%';
      }
      if (rt.S._lastStyleTier != null && sr.tier > rt.S._lastStyleTier && sr.tier >= 1) {
        srEl.classList.remove('pop');
        void srEl.offsetWidth;
        srEl.classList.add('pop');
        if (sr.tier >= 2 && rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
        if (sr.tier >= 2 && !rt.S._dailyStyleBumped) { rt.S._dailyStyleBumped = true; if (rt.bumpDaily) rt.bumpDaily('q_style', 1); }
      }
      rt.S._lastStyleTier = sr.tier;
    }
  }
  if (rt.audio && rt.audio.setCombatTension && rt.S && rt.S.playing) {
    const _hpR = Math.max(0, (rt.S.hp || 0) / Math.max(1, rt.maxHp()));
    const _stT = rt.liveStyleRankOf ? (rt.liveStyleRankOf(rt.S.styleLive || 0).tier || 0) : 0;
    rt.audio.setCombatTension({ styleTier: _stT, hpRatio: _hpR, dt: dt });
    const _lhEl = $('lowHpVignette');
    if (_lhEl) {
      const _lOn = _hpR > 0 && _hpR <= 0.25;
      const _lCr = _hpR > 0 && _hpR <= 0.12;
      if (_lhEl._on !== _lOn) { _lhEl._on = _lOn; _lhEl.classList.toggle('on', _lOn); }
      if (_lhEl._cr !== _lCr) { _lhEl._cr = _lCr; _lhEl.classList.toggle('critical', _lCr); }
    }
  }
  if ((rt.S._awakenCutinT || 0) > 0) {
    rt.S._awakenCutinT -= dt;
    if (rt.S._awakenCutinT <= 0) {
      rt.S._awakenCutinT = 0;
      const acEl = $('awakeningCutin');
      if (acEl) { acEl.classList.remove('show'); acEl.hidden = true; }
    }
  }
  if (rt.S.tempElem && rt.S.tempElem.t > 0) {
    rt.S.tempElem.t -= dt;
    if (rt.S.tempElem.t <= 0) { rt.S.tempElem = null; rt.renderHud(); }
  }
  tickStamina(rt.S, dt); tickBossFlask(rt, dt); stepBossVision(rt.S, dt);
  if (rt.S.bellT > 0) { rt.S.bellT -= dt; if (rt.S.bellT <= 0) rt.endBell(); }
  const bossTriggerAt = rt.devBossNow ? 1.2 : ((rt.S.stage && rt.S.stage.bossAt) || rt.CFG.bossAt);
  /* v635: 패링·참 해방 안내는 첫 보스 등장 직전에 한 번 진행하고, 끝나면 보스를 부른다. */
  if (!rt.S.sandbox && !rt.S.challenge && !rt.S.bossOnly && !rt.S.dailyDungeon && !rt.S.bossSpawned && rt.S.elapsed >= bossTriggerAt && !rt.S.tutorial) {
    const _m = rt.save.moments || {};
    if (_m.tut_v635_split && !_m.tut_bossprep && !rt.S.preBossLessonPending && rt.startTutorial) {
      rt.S.preBossLessonPending = true;
      rt.startTutorial(true, 'bossprep');
    }
  }
  if (!rt.S.sandbox && !rt.S.challenge && !rt.S.bossSpawned && !rt.S.tutorial && rt.S.elapsed >= bossTriggerAt) {
    /* §7.2: 보스 무늬 수에 모드 보정(수련 −2 · 고수 +2). 최소 2개. */
    const nShapes = Math.max(2, (((rt.S.stage && rt.S.stage.bossShapes) || rt.CFG.bossShapes) + (rt.S.bossShapeAdj || 0) - (rt.relicOn(rt.save, 'tower') ? 1 : 0)));
    rt.S.bossSeenAt = rt.S.elapsed;
    rt.telemetry.event('boss_seen', { stage: rt.S.stageNo, mode: rt.S.mode, at: +(rt.S.elapsed || 0).toFixed(1), left: +(rt.S.timeLeft || 0).toFixed(1), shapes: nShapes });
    rt.spawnBoss({ r: rt.CFG.bossSpawnR, nShapes: nShapes });
    rt.toast('부적을 단 귀물이 다가옵니다 — 결계가 내려앉습니다');
  }
  const bossAlive = !!(rt.S.boss && rt.S.boss.alive);
  if (bossAlive && !rt.S.sandbox) rt.stepBossSummons(dt);
  /* v2.06: 중간 정예(보스 전 엘리트) — 다중 스케줄(elites[]) 지원 (2~4회 부적 상자 피크) */
  if (!rt.S.sandbox && !bossAlive) {
    const eliteSched = (rt.S.stage && Array.isArray(rt.S.stage.elites) && rt.S.stage.elites.length)
      ? rt.S.stage.elites
      : (rt.S.eliteAt > 0 ? [rt.S.eliteAt] : []);
    if (eliteSched.length) {
      rt.S.elitesDone = rt.S.elitesDone || {};
      for (let ei = 0; ei < eliteSched.length; ei++) {
        const et = eliteSched[ei];
        if (et > 0 && !rt.S.elitesDone[et] && rt.S.elapsed >= et) {
          rt.S.elitesDone[et] = true;
          rt.S.eliteDone = true;
          rt.spawnEliteEvent();
        }
      }
    }
  }
  /* 포위 웨이브 (스테이지별 스케줄). 보스 결계 안에서는 잔몹을 부르지 않는다. */
  if (!rt.S.sandbox && !bossAlive && rt.S.challenge !== 'bossrush') {
    rt.stageWaves().forEach(function (w) {
      if (!rt.S.waveDone[w.t] && rt.S.elapsed >= w.t) rt.fireWave(w);
    });
  }
  /* v369 level-design: 톱니형 긴장-이완 페이싱 곡선 (도입 -> 1차압박 -> 제단휴식 -> 2차총공세 -> 보스전 숨고르기) */
  const _prog = rt.clamp((rt.S.elapsed || 0) / Math.max(1, rt.runLimit()), 0, 1);
  const _paceMul = _prog < 0.18 ? 0.85 : (_prog < 0.42 ? 1.20 : (_prog < 0.54 ? 0.55 : (_prog < 0.84 ? 1.35 : 0.62)));
  const wave = (1 + 0.55 * _prog) * _paceMul;
  if (!rt.S.sandbox && !bossAlive) {
    rt.S.zAcc += dt * 1000;
    rt.S.sAcc += dt * 1000;
    const SP = (rt.S.stage && rt.S.stage.spawn) || {};
    const practicing = (rt.S.practiceT > 0) && (rt.S.practiceSpawns > 0);
    const delayed = rt.S.elapsed < (rt.CFG.spawnZombieDelay || 12);
    const early = rt.S.elapsed < (rt.CFG.earlyZombieUntil || 25);
    let zMax = SP.max || rt.CFG.spawnZombieMax || 20;
    let zBase = SP.ms || rt.CFG.spawnZombieMs;
    if (practicing) { zMax = rt.CFG.practiceZombieMax || 2; zBase = rt.CFG.practiceZombieMs || 3200; }
    else if (delayed) { rt.S.zAcc = 0; zMax = 0; }
    else if (early) { zMax = SP.earlyMax || rt.CFG.earlyZombieMax || 4; zBase = Math.max(zBase, SP.earlyMinMs || rt.CFG.earlyZombieMinMs || 2000); }
    const zms = Math.max(rt.CFG.spawnZombieMinMs || 450, zBase / (practicing || delayed ? 1 : wave));
    /* v0.43 최적화: 잔몹 수를 한 번만 세고(예전엔 매 프레임 some+filter 로 배열 2개를 새로 만들었다)
       스폰할 때마다 +1 한다. 스폰 루프 안에서 다시 filter 하지 않는다. */
    let aliveNormal = 0;
    for (let i = 0; i < rt.S.zombies.length; i++) {
      const z = rt.S.zombies[i];
      if (z && z.alive && !z.isBoss) aliveNormal++;
    }
    /* 귀물이 하나도 남지 않았으면 다음 스폰을 기다리지 않고 바로 한 마리 내보낸다(비는 시간 0). */
    if (zMax > 0 && aliveNormal === 0) rt.S.zAcc = Math.max(rt.S.zAcc, zms);
    let guardSpawn = 0;
    while (zMax > 0 && rt.S.zAcc >= zms && aliveNormal < zMax && guardSpawn++ < 8) {
      rt.S.zAcc -= zms; rt.spawnZombie(); aliveNormal++;
    }
    rt.stepSpirits(dt);
  } else {
    rt.stepSpirits(dt);
  }
  /* v0.31 QA: autoEvery(초)를 주면 자동 플레이가 그 간격으로만 획을 낸다 — 사람의 손 속도 대역. */
  const autoGo = rt.qa.autoStroke && (!rt.qa.autoEvery || rt.S.elapsed >= (rt.S._autoNext || 0));
  if (autoGo) {
    let guard = 0;
    const burst = (rt.qa.timeScale && rt.qa.timeScale > 4) ? 32 : 1;
    while (guard < burst && rt.S.playing && !rt.S.paused) {
      guard++;
      if (rt.S.dash) {
        finishCurrentDash();
        if (!rt.S.playing || rt.S.paused) break;
        continue;
      }
      if (rt.S.dashQueue && rt.S.dashQueue.length) { rt.startSeg(); continue; }
      let sh = null;
      /* v0.26 QA 자동 대응: 봉인·기모으기·영창·은신·분신은 정답 입력을 대신 넣는다. */
      const qb = rt.S.boss;
      if (qb && qb.alive && rt.qa.autoBoss !== false && rt.bossPatList(qb)) {
        if (qb.state === 'seal') { rt.sealStroke(); break; }
        if (qb.state === 'sealing' || qb.state === 'slamTele') break;
        if (qb.state === 'kiai') { if (qb.kiai && qb.stateT >= qb.kiai.t - rt.kiaiWin(rt.bossPat().kiai) * 0.5) rt.kiaiTap(); break; }
        if (qb.state === 'chant' && qb.chant) { rt.chantStroke(qb.chant.seq[qb.chant.i]); break; }
        if (qb.state === 'veil' || qb.state === 'clones') { rt.revealBoss(qb); rt.dashAtBoss(qb, 'hline'); continue; }
      }
      if (rt.S.boss && rt.S.boss.alive) {
        const lock = rt.livingMarks().find(function (s) { return s.target && s.target.isBoss; });
        sh = lock ? rt.spiritShape(lock) : (rt.S.boss.seq && rt.S.boss.seq[rt.S.boss.seqI]);
      } else {
        const counts = {};
        rt.livingMarks().forEach(function (s) {
          const k = rt.spiritShape(s);
          counts[k] = (counts[k] || 0) + 1;
        });
        let n = 0;
        Object.keys(counts).forEach(function (k) { if (counts[k] > n) { n = counts[k]; sh = k; } });
      }
      if (!sh) break;
      rt.beginDash(sh);
      if (rt.qa.autoEvery) rt.S._autoNext = rt.S.elapsed + rt.qa.autoEvery;
      if (!rt.S.dash && !(rt.S.dashQueue && rt.S.dashQueue.length)) break;
    }
  }
  rt.tickStatuses(dt);
  const rushMul = (rt.S.rushT > 0) ? 1.24 : 1.0;
  const zsp = rt.CFG.zombieSpeed * wave * rushMul * (rt.S.elapsed < 20 ? 0.65 : 1) * rt.modeSpd() * rt.terrainSpeedMul();
  /* §6.1 지형 주기 효과(4장 달빛·5장 안개·9장 재생·11장 포대·12장 끌림) */
  rt.onTick(dt);
  /* §6.2 장별 부목표 */
  rt.tickGoal(dt);
  /* v2.0 전장 금지 기물(저주 혈석) 주기 소환 및 수명 갱신 */
  stepCursedWards(dt);
  if (rt.S && rt.S.susalPools && rt.S.susalPools.length) {
    let pw = 0;
    const h = rt.S.hero;
    for (let pi = 0; pi < rt.S.susalPools.length; pi++) {
      const spPool = rt.S.susalPools[pi];
      spPool.t -= dt;
      if (spPool.t > 0) {
        if (h && !rt.S.dash && (rt.S.iframe || 0) <= 0 && Math.hypot(h.x - spPool.x, h.z - spPool.z) <= spPool.r) {
          spPool.tick = (spPool.tick || 0) + dt;
          if (spPool.tick >= 0.45) {
            spPool.tick = 0;
            if (rt.heroHurt) rt.heroHurt(6, '흑수 침식', { src: 'susal' });
          }
        } else {
          spPool.tick = 0;
        }
        rt.S.susalPools[pw++] = spPool;
      }
    }
    rt.S.susalPools.length = pw;
  }
  const goalPos = (rt.S.goal && rt.S.goal.id === 'guard' && rt.S.goal.pos) ? rt.S.goal.pos : null;
  if (rt.S.playing && !rt.S.tutorial && !rt.S.sandbox && !rt.S.bossOnly && !(rt.S.boss && rt.S.boss.alive) && !rt.S.paused && !rt.S._inkAltarShown && (rt.S.elapsed || 0) >= 46) {
    rt.S._inkAltarShown = true;
    openInkAltar();
    return;
  }
  if (rt.S.playing && !rt.S.tutorial && !rt.S.sandbox && !rt.S.bossOnly && !(rt.S.boss && rt.S.boss.alive) && !rt.S._goldGoblinSpawned && (rt.S.elapsed || 0) >= 22 && rt.spawnZombie && rt.S.hero) {
    rt.S._goldGoblinSpawned = true;
    const ga = Math.random() * Math.PI * 2;
    const gp = rt.clipBound({ x: rt.S.hero.x + Math.cos(ga) * 7.5, z: rt.S.hero.z + Math.sin(ga) * 7.5 });
    const gz = rt.spawnZombie('imp', gp.x, gp.z);
    if (gz) {
      gz.goldenGoblin = true;
      gz.fleeT = 10.5;
      gz.hp = gz.maxHp = Math.max(40, Math.round((rt.dashDmg ? rt.dashDmg() : 18) * 2.6));
      if (gz.obj && rt.art && rt.art.setAuraColor) rt.art.setAuraColor(gz.obj, 0xffd84d, 0.92);
      if (rt.audio && rt.audio.rewardOpen) rt.audio.rewardOpen();
      rt.toast('황금 도깨비 출현! 10초 안에 처치하면 대량 엽전 · 각성 +1!');
    }
  }
  rt.S.zombies.forEach(function (z) {
    if (!z.alive) return;
    if (z.isClone || z.isPillar || z.isTotem) {
      if (rt.S.arena && z.edgeAngle!=null) {const r=rt.arenaR()-.35;z.x=rt.S.arena.x+r*Math.cos(z.edgeAngle);z.z=rt.S.arena.z+r*Math.sin(z.edgeAngle);}
      rt.placeGroup(z.obj, z.x, z.z);
      if (z.isClone && rt.art.tickChar) rt.art.tickChar(z.obj, 'boss', 'idle', Math.min(0.05, dt), rt.S.hero.x - z.x, rt.S.hero.z - z.z);
      return;
    }
    const d = rt.dist(z, rt.S.hero) || 0.001;
    const frozen = z.frozen > 0 || (z.stun || 0) > 0;
    if (z.flinchT > 0) z.flinchT = Math.max(0, z.flinchT - dt);
    /* v0.43 적 AI: 접촉 피해 몹도 '치기 전 동작'을 한다.
       사거리에 들어오면 0.34초 몸을 웅크려(공격 포즈) 거의 멈추고, 그 뒤에야 닿는다.
       → 때리는 순간이 눈에 보이고, 플레이어가 비켜설 틈이 생긴다. */
    const clubAttack = !z.isBoss && z.type === 'brute';
    let meleeImpact = false;
    let clubImpact = false;
    if (clubAttack && (frozen || z.flinchT > 0)) z.atkTele = 0;
    if (!z.isBoss && !frozen) {
      z.atkCd = Math.max(0, (z.atkCd || 0) - dt);
      if (z.atkTele > 0) {
        z.atkTele -= dt;
        if (z.atkTele <= 0) {
          z.atkTele = 0;
          meleeImpact = true;
          clubImpact = clubAttack && !(z.flinchT > 0);
        }
      } else if (z.atkCd <= 0 && d < z.r + 1.55 && !rt.S.dash && !(clubAttack && z.flinchT > 0)) {
        const windup = eliteSoulWindup(z, rt.S, clubAttack ? rt.CLUB_IMPACT_TIME : (rt.CFG.atkTele || 0.34));
        z.atkTele = windup;
        z.atkCd = windup + (rt.CFG.atkCool || 0.95);
        if (clubAttack) z.clubAim = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      }
    }
    const _hs = rt.tickEntityHitstop ? rt.tickEntityHitstop(z, dt) : null;
    const _hsFrozen = !!(_hs && _hs.frozen);
    const prevX = z.x, prevZ = z.z;
    const bossHandled = z.isBoss ? (((frozen || _hsFrozen) && !z.inkRite && !z.trial) || rt.stepBoss(z, dt)) : (rt.qa.noMove || _hsFrozen ? false : rt.stepEnemySpecial(z, dt, d, frozen, zsp));
    if (z.goldenGoblin && z.alive) {
      z.fleeT = (z.fleeT || 0) - dt;
      if (z.fleeT <= 0) {
        z.alive = false;
        if (z.obj && rt.three) {
          if (rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 14, { color: 0xffe070, speed: 5.5 });
          if (rt.art && rt.art.disposeChar) rt.art.disposeChar(z.obj);
          rt.three.scene.remove(z.obj);
          z.obj = null;
        }
        rt.toast('황금 도깨비가 도망쳤습니다!');
        return;
      }
      if (!frozen && rt.S.hero) {
        const fx = z.x - rt.S.hero.x, fz = z.z - rt.S.hero.z, fd = Math.hypot(fx, fz) || 1;
        const fleeSp = (rt.CFG.heroSp || 4.8) * 0.92;
        const np = rt.clipBound({ x: z.x + (fx / fd) * fleeSp * dt, z: z.z + (fz / fd) * fleeSp * dt });
        z.x = np.x; z.z = np.z;
        if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
      }
      z._goldSparkT = (z._goldSparkT || 0) + dt;
      if (z._goldSparkT >= 0.14 && rt.three && rt.three.vfx3d) {
        z._goldSparkT = 0;
        rt.three.vfx3d.spawnSparks(z.x, z.z, 2, { color: 0xffe478, speed: 2.2 });
      }
      return;
    }
    if (!rt.qa.noMove && !frozen && !_hsFrozen && !bossHandled && !(z.eliteAttr === 'rush' && (z.rushState === 'tele' || z.rushState === 'charge')) && !(z.flinchT > 0 && !z.isBoss)) {
      const kd = rt.CFG.zombieTypes[z.type] || rt.CFG.zombieTypes.imp;
      /* The boss speeds up the farther it is outside the ring, so a dashing hero cannot outrun it. */
      const stSpeedMul = (rt.S.stage && rt.S.stage.speedMul) || 1;
      const _changguiFog = (!z.isBoss && z.artKey === 'changgui_zombie' && d > rt.ringR() * 0.92) ? 1.38 : 1.0;
      let sp = z.isBoss ? Math.max(2.6, (rt.CFG.bossSpeed || 1) * stSpeedMul * (1 + (rt.CFG.bossCatchUp || 0) * Math.max(0, d - rt.ringR()))) : zsp * kd.speed * stSpeedMul * _changguiFog * rt.slowMulOf(z) * rt.terrainSlowMul(z);
      /* 공격 예비 동작 동안은 발이 묶인다(웅크린 채로 밀고 들어오지 않는다). */
      if (!z.isBoss && z.atkTele > 0) sp *= rt.CFG.atkTeleSp || 0.22;
      if (z.eliteRecoverT > 0) sp *= ELITE_SOUL.recoverSpeedMul;
      /* §6.2 수호: 석등을 노리는 무리는 주인공이 아니라 석등으로 간다. */
      const tgt = (z.goalTarget && goalPos) ? goalPos : rt.S.hero;
      const md = Math.hypot(tgt.x - z.x, tgt.z - z.z) || 0.001;
      const ux = (tgt.x - z.x) / md, uz = (tgt.z - z.z) / md;
      /* v0.43: 살짝 측면으로 우회 기동 — 한 줄로 곧장 몰려오지 않는다. */
      if (!z.isBoss) {
        if (!z.sw) z.sw = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.7);
        const lat = Math.sin((rt.S.elapsed || 0) * 1.15 + (z.id || 0) * 1.7) * (rt.CFG.mobWeave || 0.26) * z.sw;
        z.x += (ux - uz * lat) * sp * dt;
        z.z += (uz + ux * lat) * sp * dt;
      } else {
        stepBossStrafeMove(z, rt.S.hero, sp, dt, rt.clipWorld);
      }
    }
    if (z.isBoss && z.state !== 'slamTele') z.leapY = 0;
    /* v0.64: 모든 귀물·보스가 지형지물을 뚫고 지나가지 않도록 부드럽게 우회 충돌 해소 */
    if (!z.isClone && !z.isPillar && !z.isTotem) {
      const col = rt.resolvePropCollision(z.x, z.z, z.r || (z.isBoss ? 1.05 : 0.55));
      z.x = col.x; z.z = col.z;
    }
    rt.placeGroup(z.obj, z.x + (_hs ? _hs.jx : 0), z.z + (_hs ? _hs.jz : 0), z.isBoss ? (z.leapY || 0) : 0);
    if (rt.art.tickChar) {
      const kind = z.isBoss ? 'boss' : 'zombie';
      /* v0.42 + v0.50: 보스는 도약 하강 중 slam(내려찍기) 자세로 전환, 돌진/예고 시 목표 방향 고정 */
      if (z._strikeFxT > 0) z._strikeFxT = Math.max(0, z._strikeFxT - dt);
      const _moved = Math.hypot(z.x - prevX, z.z - prevZ) > 0.001;
      const st = z.isBoss ? attachBossMotion(z, _moved) /* v644: 보스 모션 단일 결정기 */
        : (frozen ? 'frozen'
          : (z.flinchT > 0 ? 'hit'
            : ((z.windT || 0) > 0 || (z.dashPhase || 0) > 0 || (z.atkTele || 0) > 0 || (z.throwAnimT || 0) > 0 ? 'attack'
              : (!_moved ? 'idle'
                : (z.burn > 0 ? 'burning' : (z.poison > 0 ? 'poisoned' : 'walk'))))));
      const locked = clubAttack && (clubImpact || z.atkTele > 0);
      let vx = locked ? Math.cos(z.clubAim) : rt.S.hero.x - z.x;
      let vz = locked ? Math.sin(z.clubAim) : rt.S.hero.z - z.z;
      if (z.isBoss) {
        const facing = z.signature?.kind === 'shoulder' ? z.signature : z.trial?.kind === 'bell' ? z.trial : null;
        if (facing) { vx = Math.cos(facing.angle); vz = Math.sin(facing.angle); }
        else if (z.state === 'charge' && z.chargeDir) { vx = z.chargeDir.x; vz = z.chargeDir.z; }
        else if (z.state === 'mimicCharge' && z.mimic && z.mimic.dir) { vx = z.mimic.dir.x; vz = z.mimic.dir.z; }
        else if (z.state === 'telegraph' && z.aim) { vx = z.aim.x - z.x; vz = z.aim.z - z.z; }
        else if (z.state === 'slamTele' && z.slam) { vx = z.slam.x - z.x; vz = z.slam.z - z.z; }
        else if (z.state === 'sweepTele' && z.sweep) { vx = Math.cos(z.sweep.aimA); vz = Math.sin(z.sweep.aimA); }
        else if (z.state === 'melee' && z.melee) { vx = Math.cos(z.melee.aimA); vz = Math.sin(z.melee.aimA); }
      }
      /* v283 [F1]: 전 적 시선각(z.faceAng) 추적 · v656 Atom 2: 보스는 아키타입·상태별 회전 속도 제한(bossTurnRate) */
      if (Math.hypot(vx, vz) > 1e-4) {
        const wantA = Math.atan2(vz, vx);
        if (z.isBoss) stepBossFacing(z, wantA, dt);
        else if (z.faceAng == null) z.faceAng = wantA;
        else if (!(z.eliteAttr === 'shield' && !z.shieldBroken)) {
          let df = wantA - z.faceAng;
          while (df > Math.PI) df -= Math.PI * 2;
          while (df < -Math.PI) df += Math.PI * 2;
          z.faceAng += df * Math.min(1, dt * 9.0);
        }
      }
      if (z.isBoss && z.faceAng != null) { vx = Math.cos(z.faceAng); vz = Math.sin(z.faceAng); } /* v656: 3D 몸이 논리 시선을 그대로 따라 배후 판정과 보이는 등 방향 일치 */
      rt.art.tickChar(z.obj, kind, st, Math.min(0.05, z.isBoss && z.state === 'execution' ? executionRealDt(rt, dt) : dt) * tickEliteSoul(rt, z, dt, meleeImpact), vx, vz);
    }
    /* Hit flash & [F5] 3D 피격 탄성 (flinchT 동안 y x0.88, xz x1.10 스쿼시 후 원본 스케일 복귀) */
    applyEnemyFlinchPose(z);
    if (rt.art.setTelegraph && !z.isBoss) rt.art.setTelegraph(z.obj, !frozen && (z.atkTele > 0 || z.windT > 0 || z.dashPhase > 0));
    const inContact = d < z.r + 0.55;
    const clubConnects = clubImpact && d < z.r + 1.55 &&
      (d <= 0.01 || Math.cos(z.clubAim) * (rt.S.hero.x - z.x) + Math.sin(z.clubAim) * (rt.S.hero.z - z.z) >= d * 0.5);
    const meleeConnects = !clubAttack && meleeImpact && d <= z.r + 1.65;
    if ((inContact || clubConnects || meleeConnects) && (!z.isBoss || (!z.hidden && z.state === 'walk'))) {
      /* 빙결·경직된 귀물은 몸이 굳은 사이 닿아도 해치지 못한다(얼음·충격이 실제로 방어가 된다). */
      const charging = z.dashPhase > 0 || z.rushState === 'charge';
      const windingUp = z.windT > 0 || z.rushState === 'tele';
      const canHit = clubAttack ? clubConnects : z.isBoss || (!windingUp && (meleeImpact || charging));
      const dashSafe = !!(rt.S.dash && !(z.isBoss && rt.S.lastDash && rt.S.lastDash.exhausted));
      if ((rt.S.iframe || 0) <= 0 && !dashSafe && !frozen && canHit) {
        if (rt.mirrorSave('contact')) return;
        rt.noteHit();
        const rawC = z.isBoss ? (rt.CFG.bossDmg || 25) : ((rt.CFG.zombieTypes[z.type] || {}).dmg || rt.CFG.dmg || 10);
        const rawCalc = rt.calcHeroDamage ? rt.calcHeroDamage(rawC) : (rt.modeDmg(rawC) + rt.relicDmgAdd());
        const cDmg = rt.absorbWardDamage ? rt.absorbWardDamage(rawCalc) : rawCalc;
        if (cDmg > 0) {
          rt.S.hp -= cDmg;
          if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '-' + cDmg, 'warn');
        }
        if (rt.S.hp <= 0) rt.S.deathWhy = z.isBoss ? 'boss-contact' : ('zombie:' + z.type);
        const mobIfr = z.isBoss ? ((rt.CFG.bossIframeMs || 520) / 1000) : ((rt.CFG.mobIframeMs || 380) / 1000);
        rt.S.iframe = mobIfr;
        rt.S.hitIframe = mobIfr;
        rt.S.hitstop = Math.max(rt.S.hitstop || 0, rt.CFG.hitHitstop || 0.11);
        rt.S.hurtFlash = rt.CFG.hurtVignette || 0.3;
        const contactHeavy = !!(z.isBoss || clubAttack);
        const hs = rt.three && rt.three.heroSpr;
        const hYaw = hs && hs.rotation ? hs.rotation.y : 0;
        const hitClip = resolveHeroHitClip(contactHeavy, rt.S.hero, hYaw, z);
        if (hs && rt.art && rt.art.kickChar) rt.art.kickChar(hs, contactHeavy ? 1.4 : 1, hitClip);
        rt.S.shake = Math.max(rt.S.shake || 0, contactHeavy ? 0.55 : 0.26);
        if (rt.onHeroHurtFx) rt.onHeroHurtFx(z); else { const app = $('app'); if (app) app.classList.add('hurt'); }
        const kn = z.isBoss ? (rt.CFG.hitKnock || 0.6) : 0.25;
        rt.S.hero.x += (rt.S.hero.x - z.x) / d * kn;
        rt.S.hero.z += (rt.S.hero.z - z.z) / d * kn;
        syncHeroSpr();
        playAudio('drum');
        rt.renderHud();
        if (rt.S.hp <= 0) {
          const deathMsg = clubAttack
            ? '장정의 몽둥이에 맞았습니다. 예고가 끝나기 전에 일섬으로 벗어나세요.'
            : (z.isBoss
              ? '보스와 부딪혔습니다. 돌진·휘두르기 예고 때 일섬으로 빠져나가세요.'
              : (z.type === 'runner'
                ? '질주 귀물에게 닿았습니다. 빠르게 다가올 때 제자리 탭 패링으로 받아치세요.'
                : (z.type === 'brute'
                  ? '장정에게 닿았습니다. 갑옷을 깬 뒤 일섬으로 거리를 벌리세요.'
                  : '원귀에게 닿았습니다. 몸이 닿기 전에 가로 일섬이나 제자리 탭 패링으로 밀어내세요.')));
          if (rt.beginHeroDeath) rt.beginHeroDeath(deathMsg); else endRun(false, deathMsg);
          return;
        }
      }
      /* 일섬은 몸을 뚫고 지나간다 — 돌진 중에는 밀어내지 않는다(안 그러면 적을 앞으로 밀고 간다). */
      if (inContact && !rt.S.dash && !windingUp && !charging && !rt.S._execCine) {
        if (z.isBoss) {
          /* 거대 보스는 제자리 무게감 유지 — 주인공을 프레임당 제한 거리로 부드럽게 분리 */
          separateHeroFromBoss(rt.S.hero, z, d, dt);
          if (rt.clampHeroToArena) rt.clampHeroToArena();
          syncHeroSpr();
        } else {
          const push = Math.max(1.2, z.r + 0.65);
          z.x = rt.S.hero.x - (rt.S.hero.x - z.x) / d * push;
          z.z = rt.S.hero.z - (rt.S.hero.z - z.z) / d * push;
        }
      }
    }
  });
  /* v2.18 정예 전용 특수 능력 틱: 철갑 방패 회전 · 호위 혈석 공전 · 붉은 섬광 돌진 */
  const _ezs = rt.S.zombies || [];
  for (let ei = 0; ei < _ezs.length; ei++) {
    const z = _ezs[ei];
    if (!z || !z.alive || !z.eliteAttr) continue;
    if (z.invuln > 0) z.invuln = Math.max(0, z.invuln - dt);
    const stunned = (z.stun || 0) > 0 || (z.frozen || 0) > 0;
    if (z.eliteAttr === 'shield' && !z.shieldBroken && !stunned && rt.S.hero) {
      const targetA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      let diff = targetA - (z.faceAng || 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const step = 2.6 * dt;
      z.faceAng = (z.faceAng || 0) + (Math.abs(diff) <= step ? diff : Math.sign(diff) * step);
    } else if (z.eliteAttr === 'ward' && rt.S.cursedWards) {
      for (let wi = 0; wi < rt.S.cursedWards.length; wi++) {
        const w = rt.S.cursedWards[wi];
        if (!w || !w.alive || w.ownerId !== z.id) continue;
        w.orbitAng = (w.orbitAng || 0) + (w.orbitSpd || 1.55) * dt;
        w.x = z.x + Math.cos(w.orbitAng) * (w.orbitR || 2.35);
        w.z = z.z + Math.sin(w.orbitAng) * (w.orbitR || 2.35);
      }
    } else if (z.eliteAttr === 'rush') {
      if (stunned) {
        if (z.rushState !== 'idle') { z.rushState = 'idle'; z.rushCd = 2.6; }
      } else if (z.rushState === 'tele') {
        z.rushT = (z.rushT || 0) - dt;
        if (z.rushT <= 0) {
          z.rushState = 'charge'; z.rushT = rt.CFG.eliteRush.duration;
          playAudio('slash', 0.8, 0);
        }
      } else if (z.rushState === 'charge') {
        z.rushT = (z.rushT || 0) - dt;
        const distance = rt.CFG.eliteRush.speed * Math.min(dt, Math.max(0, z.rushT + dt));
        z.x += z.rushDir.x * distance;
        z.z += z.rushDir.z * distance;
        if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
        if (z.rushT <= 0) { z.rushState = 'idle'; z.rushCd = 3.4; }
      } else {
        z.rushCd = (z.rushCd == null ? 2.6 : z.rushCd) - dt;
        if (z.rushCd <= 0 && rt.S.hero) {
          const rx = rt.S.hero.x - z.x, rz = rt.S.hero.z - z.z;
          const rl = Math.hypot(rx, rz) || 1;
          if (rl <= 14) {
            z.rushDir = { x: rx / rl, z: rz / rl };
            z.rushState = 'tele'; z.rushT = rt.CFG.eliteRush.warning;
          } else {
            z.rushCd = 0.6;
          }
        }
      }
    }
  }
  /* v0.43: 무리 간 간격 유지 — 한 점에 겹쳐 뭉치지 않게 서로를 살짝 민다. */
  if (!rt.qa.noMove) separateCrowd(dt);
  /* v0.48: 무리도 고정 아레나 밖으로 나가지 않는다(절벽·난간 앞에서 멈춘다). */
  if (rt.S.zombies.length) {
    const wb = rt.worldBounds();
    if (wb) {
      const _al = rt.S.stage && rt.S.stage.arenaLayout;
      const isCorr = !!(_al && _al.kind === 'corridor');
      const hw = isCorr ? ((_al.halfW || 9.2) + 0.35) : 0;
      const hl = isCorr ? ((_al.halfL || 22.8) + 0.35) : 0;
      const baseR = (_al && _al.kind === 'altar' && _al.r) ? Math.min(wb.r, _al.r) : wb.r;
      const lim = baseR + 0.35;
      for (let i = 0; i < rt.S.zombies.length; i++) {
        const z = rt.S.zombies[i];
        if (!z.alive || z.isClone || z.isPillar || z.isTotem) continue;
        if (isCorr) {
          if (z.x < wb.x - hw) z.x = wb.x - hw;
          else if (z.x > wb.x + hw) z.x = wb.x + hw;
          if (z.z < wb.z - hl) z.z = wb.z - hl;
          else if (z.z > wb.z + hl) z.z = wb.z + hl;
        }
        const dx = z.x - wb.x, dz = z.z - wb.z, ro = Math.hypot(dx, dz);
        if (ro > lim) { const k = lim / ro; z.x = wb.x + dx * k; z.z = wb.z + dz * k; }
      }
    }
  }
  applyMobFlankSteering(rt.S.zombies, dt, rt.S.hero, rt.clipBound);
    rt.stepShots(dt);
  rt.stepHazards(dt);
  rt.stepShrink(dt);
  rt.stepReflects(dt);
  rt.stepGapBuffer();
  /* v0.31 §5.3 새 카드: 자동 스킬·메아리·먹 발자국 */
  rt.stepWard(dt);
  rt.stepBolt(dt);
  rt.stepBolts(dt);
  rt.stepEchoes(dt);
  rt.stepInkSteps(dt);
  /* v1.30 잔심(지연 파열) 인플레이스 갱신 — 주인공 흐름을 끊지 않고 0.07초 뒤 먹물 폭발 */
  if (rt.S.zanshin && rt.S.zanshin.length) {
    let zw = 0;
    for (let zi = 0; zi < rt.S.zanshin.length; zi++) {
      const zf = rt.S.zanshin[zi];
      zf.t -= dt;
      if (zf.t > 0) { rt.S.zanshin[zw++] = zf; continue; }
      const big = zf.tier >= 3;
      if (rt.three && rt.three.vfx3d) {
        rt.three.vfx3d.spawnImpactBurst(zf.x, zf.z, {
          radius: big ? 3.2 : 1.9,
          colorHex: zf.col || (big ? 0xffd25a : 0x52d8b8),
          coreHex: 0xfffce8,
          ring: big,
          ringDur: 0.30,
          sparkCount: big ? 16 : 8,
          debrisCount: big ? 6 : 2,
          smokeTint: 'soot',
          smokeCount: big ? 3 : 1,
        });
      }
      if (zf.sfx && rt.audio && rt.audio.hit) rt.audio.hit(true, (rt.S.combo || 0) + (big ? 4 : 1));
    }
    rt.S.zanshin.length = zw;
  }
  if (rt.S.quick) rt.tickQuick();
  if (rt.S.goldEdge > 0) rt.S.goldEdge = Math.max(0, rt.S.goldEdge - dt);
  if (rt.S.sealFx > 0) rt.S.sealFx = Math.max(0, rt.S.sealFx - dt);
  rt.clampHeroToArena();
  rt.refreshSpirits();
  for (let ii = 0; ii < rt.S.items.length; ii++) {
    const it = rt.S.items[ii];
    if (!it || !it.alive) continue;
    /* 자석으로 날아오는 중 */
    if (it.home) {
      it.home.t += dt;
      const u = rt.clamp(it.home.t / (it.home.dur || 0.18), 0, 1);
      const k = u * u;
      it.x = it.home.from.x + (rt.S.hero.x - it.home.from.x) * k;
      it.z = it.home.from.z + (rt.S.hero.z - it.home.from.z) * k;
      if (u >= 1) { rt.collectItem(it, null); continue; }
    } else {
      /* v0.23: 밟으면 줍는다(1.25m), 오래된 픽업은 안개 속으로 사라진다(24초). */
      const age = (rt.S.elapsed || 0) - (it.born || 0);
      if (age > (rt.CFG.itemLife || 24)) {
        it.alive = false;
        if (it.obj) {
          if (rt.art && rt.art.disposeChar) rt.art.disposeChar(it.obj);
          if (rt.three && rt.three.scene) rt.three.scene.remove(it.obj);
        }
        continue;
      }
      if (Math.hypot(it.x - rt.S.hero.x, it.z - rt.S.hero.z) <= (rt.CFG.autoPickR || 1.25)) { rt.collectItem(it, null); continue; }
    }
    rt.placeGroup(it.obj, it.x, it.z, 0.2 + Math.sin(rt.S.elapsed * 3 + it.id) * 0.08);
  }
  if (rt.syncLootPillars) rt.syncLootPillars(rt.S.items, rt.S.elapsed);
  if (rt.S.items.length > 48) {
    let iw = 0;
    for (let ii = 0; ii < rt.S.items.length; ii++) { if (rt.S.items[ii] && rt.S.items[ii].alive) rt.S.items[iw++] = rt.S.items[ii]; }
    rt.S.items.length = iw;
  }
  /* 시체 누적 정리(무한맵에서 장시간 플레이해도 배열이 자라지 않게) */
  if (rt.S.zombies.length > 120) {
    let zw = 0;
    for (let zi = 0; zi < rt.S.zombies.length; zi++) { if (rt.S.zombies[zi] && rt.S.zombies[zi].alive) rt.S.zombies[zw++] = rt.S.zombies[zi]; }
    rt.S.zombies.length = zw;
  }
  /* v2.05: 매 프레임 60Hz DOM 갱신 대신 10Hz(0.1초) 스로틀로 모바일 프레임 드랍 제거 */
  rt.S._hudT = (rt.S._hudT || 0) + dt;
  if (rt.S._hudT >= 0.10) { rt.S._hudT = 0; rt.renderHud(); }
  /* Check time after autoStroke/combat so a large timeScale dt cannot skip the last boss hit. */
  if (rt.S.playing && rt.S.timeLeft <= 0) {
    if (rt.S.boss && !rt.S.boss.alive) endRun(true, '시간을 버텼습니다.');
    else endRun(false, '시간이 끝났습니다.');
  }
  rt.maybeEnd();
}

function finishCurrentDash() {
  if (!rt.S || !rt.S.dash) return;
  const d = rt.S.dash;
  rt.S.hero.x = d.to.x; rt.S.hero.z = d.to.z;
  syncHeroSpr();
  rt.resolveDash(d);
  rt.landDash(d);
  rt.S.dash = null;
  rt.startSeg();
}
function stepDash(dt) {
  if (!rt.S || !rt.S.dash) return;
  if (rt.S.paused) return;
  const d = rt.S.dash;
  d.t += dt;
  const u = rt.clamp(d.t / d.dur, 0, 1);
  const sh = d.shape || (rt.S.lastDash && rt.S.lastDash.type) || null;
  /* v2.08: 자유 꺾기 일섬은 유저가 그린 경로 그대로 지면 밀착 직선 발도(점프·흔들림 0) */
  const isFree = !!(d.freeSlash || (d.target && d.target.freeSlash));
  const k = (isFree || sh === 'vline') ? (1 - Math.pow(1 - u, 3)) : (u * u * (3 - 2 * u));
  const dx = d.to.x - d.from.x, dz = d.to.z - d.from.z;
  const distL = Math.hypot(dx, dz) || 1;
  const px = -dz / distL, pz = dx / distL;
  let lat = 0, liftY = 0;
  if (!isFree) {
    if (sh === 'vee') {
      liftY = Math.sin(u * Math.PI) * 1.65;
    } else if (sh === 'bolt') {
      lat = Math.sin(u * Math.PI * 3) * Math.sin(u * Math.PI) * 1.05;
    } else if (sh === 'hline') {
      lat = Math.sin(u * Math.PI) * 0.55;
    }
  }
  rt.S.hero.x = d.from.x + dx * k + px * lat;
  rt.S.hero.z = d.from.z + dz * k + pz * lat;
  syncHeroSpr(liftY);
  if (u >= 0.85) rt.resolveDash(d);
  /* v0.49.2 테일 캔슬: 판정이 끝난 뒤(u>=0.88) 예약된 후속 획이 대기 중이면 잔여 프레임을 생략하고 즉시 다음 일섬으로 연결 */
  const tailCancel = stepHeroDashTae(rt, d, u);
  if (u >= 1 || tailCancel) {
    if (tailCancel) {
      d.tailCanceled = true;
      rt.S.hero.x = d.to.x; rt.S.hero.z = d.to.z;
      syncHeroSpr();
    }
    rt.landDash(d); rt.S.dash = null; rt.startSeg();
  }
}


function camLerpK(tau, dt) { return 1 - Math.exp(-Math.max(0, dt) / Math.max(0.0001, tau)); }
function updateCam(dt, realDt) {
  if (!rt.three) return;
  if (rt.QA_CAM) {
    rt.three.camera.position.set(rt.QA_CAM.x, rt.QA_CAM.y, rt.QA_CAM.z);
    rt.three.camera.lookAt(rt.QA_CAM.tx, rt.QA_CAM.ty, rt.QA_CAM.tz);
    return;
  }
  if (rt.applyBossIntroCam && rt.applyBossIntroCam(dt)) return;
  const targetX = rt.S ? rt.S.hero.x : 0, targetZ = rt.S ? rt.S.hero.z : 0;
  const titleCam = !rt.S || (!rt.S.playing && $('ov-title') && $('ov-title').classList.contains('show'));
  if (titleCam) {
    /* v0.77 로비 배경 카메라: 중앙 2D 수묵 영웅 쇼케이스 뒤로 현재 장의 3D 전장이 은은하게 회전한다. */
    const t = rt.now() * 0.001;
    const a = Math.PI * 0.5 + Math.sin(t * 0.14) * 0.42;
    const rad = 18.8;
    const gy = rt.groundYAt(0, 0);
    if (rt.three.heroSpr) rt.three.heroSpr.visible = false;
    rt.three.camera.position.set(Math.cos(a) * rad, gy + rt.CFG.camOff.y * 0.90, Math.sin(a) * rad);
    rt.three.camera.lookAt(0, gy + 1.1, 0);
    return;
  }

  const rdt = (realDt != null && realDt > 0) ? realDt : dt, b = rt.S.boss;
  const _inKillFinish = !!((rt.S.bossFinishT || 0) > 0 && b && !b.hidden);
  const _focusDt = _inKillFinish ? rdt : dt;
  let tx = targetX, tz = targetZ, leadX = 0, leadZ = 0;
  const _reduceCam = (rt.a11yShake && rt.a11yShake());
  if (!rt.S._camLead) rt.S._camLead = { x: 0, z: 0 };
  if (!_reduceCam && !_inKillFinish) {
    if (rt.S.dash) {
      const dx = rt.S.dash.to.x - rt.S.dash.from.x, dz = rt.S.dash.to.z - rt.S.dash.from.z, L = Math.hypot(dx, dz);
      if (L > 1e-4) { leadX = dx / L * 1.45; leadZ = dz / L * 1.45; }
    } else if (rt.S.hero && rt.S.hero.facing != null) {
      const fa = rt.S.hero.facing;
      leadX = Math.sin(fa) * 0.55; leadZ = Math.cos(fa) * 0.55;
    }
  }
  const leadK = camLerpK(0.14, _focusDt);
  rt.S._camLead.x += (leadX - rt.S._camLead.x) * leadK; rt.S._camLead.z += (leadZ - rt.S._camLead.z) * leadK;
  tx += rt.S._camLead.x; tz += rt.S._camLead.z;
  const _midBuf = rt.S._bossMidBuf || (rt.S._bossMidBuf = { x: 0, z: 0, active: false });
  const _arenaOn = !!((rt.arenaActive && rt.arenaActive()) || _inKillFinish);
  const _mid = computeBossMidpointTarget(rt.S.hero, b, _arenaOn, _midBuf, _inKillFinish);
  rt.S._bossMidW = (rt.S._bossMidW || 0) + ((_mid.active ? 1 : 0) - (rt.S._bossMidW || 0)) * camLerpK(0.14, _focusDt);
  if (rt.S._bossMidW > 0.001) { tx += (_mid.x - targetX) * rt.S._bossMidW; tz += (_mid.z - targetZ) * rt.S._bossMidW; }

  const wb = rt.worldBounds();
  if (wb) {
    const _al = rt.S.stage && rt.S.stage.arenaLayout;
    if (_al && _al.kind === 'corridor') {
      const cw = Math.max(2.5, (_al.halfW || 9.2) - 2.2);
      const cl = Math.max(4.0, (_al.halfL || 22.8) - 5.2);
      tx = rt.clamp(tx, wb.x - cw, wb.x + cw);
      tz = rt.clamp(tz, wb.z - cl, wb.z + cl);
    }
    const baseR = (_al && _al.kind === 'altar' && _al.r) ? Math.min(wb.r, _al.r) : wb.r;
    const R = Math.max(4, baseR - 5.6);
    const dx = tx - wb.x, dz = tz - wb.z, ro = Math.hypot(dx, dz);
    if (ro > R) { tx = wb.x + dx * R / ro; tz = wb.z + dz * R / ro; }
  }

  rt.S.cam.x += (tx - rt.S.cam.x) * camLerpK(0.10, _focusDt);
  rt.S.cam.z += (tz - rt.S.cam.z) * camLerpK(0.10, _focusDt);
  if (!rt.S.focus) rt.S.focus = { x: rt.S.cam.x, z: rt.S.cam.z };
  rt.S.focus.x += (rt.S.cam.x - rt.S.focus.x) * camLerpK(0.17, _focusDt);
  rt.S.focus.z += (rt.S.cam.z - rt.S.focus.z) * camLerpK(0.17, _focusDt);
  let sx = 0, sy = 0, sz = 0, trauma = 0;
  if (rt.S.recoil && rt.S.recoil.t > 0) {
    rt.S.recoil.t -= rdt;
    const u = Math.max(0, rt.S.recoil.t / (rt.S.recoil.dur || 0.12));
    const eased = u * u * (1.25 - 0.25 * u);
    const a = (rt.S.recoil.amp || 0.12) * eased;
    sx += (rt.S.recoil.x || 0) * a;
    sz += (rt.S.recoil.z || 0) * a;
    if (rt.S.recoil.t <= 0) rt.S.recoil = null;
  }
  if (rt.S.shake > 0) {
    /* v332 game-feel: 히트스톱·슬로우 중에도 실시간(rdt) 감쇄 + 트라우마 제곱 사인 합 */
    rt.S.shake = Math.max(0, rt.S.shake - rdt * 1.45);
    if (rt.S.shake <= 0.001) rt.S.shake = 0;
    rt.S._shakePhase = (rt.S._shakePhase || 0) + rdt * 32.0;
    trauma = Math.min(1.0, rt.S.shake);
    const a = trauma * trauma * 1.15 * (rt.a11yShake() ? 0.25 : 1);
    const ph = rt.S._shakePhase;
    sx += Math.sin(ph * 1.7) * a;
    sy = Math.sin(ph * 2.3 + 0.8) * a * 0.65;
    sz += Math.sin(ph * 1.1 + 1.9) * a;
  }
  const _asp = (rt.three.camera && rt.three.camera.aspect) ? rt.three.camera.aspect : 1;
  const _cineDt = (rt.S.hitstop > 0 && !(rt.S._execCine && !rt.S._execCine.done)) ? 0 : rdt;
  const _dcam = rt.sampleBossDynamicCam ? rt.sampleBossDynamicCam(_cineDt) : null;
  if (rt.S) rt.S._dynCamFov = (_dcam && _dcam.active) ? _dcam.zoomFov : 0;
  const _bossZoomK = stepBossZoomPunch(rt.S, rt.S.hero, b, rdt, !!(rt.reducedMotion && rt.reducedMotion()));
  const _zoomK = (_asp < 0.95 ? Math.min(1.22, 1.0 + (0.95 - _asp) * 0.42) : 1.0) * (_dcam && _dcam.active ? _dcam.zoomDist : 1.0) * _bossZoomK * (_arenaOn ? resolveBossCamPreset().distScale : 1.0);
  const _orb = (_dcam && _dcam.active && _dcam.orbitRad) ? _dcam.orbitRad : 0;
  const _oc = _orb ? Math.cos(_orb) : 1, _os = _orb ? Math.sin(_orb) : 0;
  const _ox = rt.CFG.camOff.x * _zoomK, _oz = rt.CFG.camOff.z * _zoomK;
  const _camTx = rt.S.focus.x + (_ox * _oc - _oz * _os) + sx;
  const _camTy = Math.max(4.5, rt.CFG.camOff.y * _zoomK + sy + (_dcam && _dcam.active ? _dcam.tiltY : 0));
  const _camTz = rt.S.focus.z + (_ox * _os + _oz * _oc) + sz;
  if (!(rt.applyCamHandoff && rt.applyCamHandoff(rt.three.camera, _camTx, _camTy, _camTz, rt.S.focus.x, rt.CFG.camLookY, rt.S.focus.z, rdt))) {
    rt.three.camera.position.set(_camTx, _camTy, _camTz);
    rt.three.camera.lookAt(rt.S.focus.x, rt.CFG.camLookY, rt.S.focus.z);
  }
  if (rt.three.camera.rotation && !rt.a11yShake() && !rt.reducedMotion()) {
    if (trauma > 0) rt.three.camera.rotation.z += Math.sin((rt.S._shakePhase || 0) * 1.1) * trauma * trauma * 0.028;
    if (_dcam && _dcam.active && _dcam.tiltRoll) rt.three.camera.rotation.z += _dcam.tiltRoll;
  }
  if (rt.stepOccluderFade) rt.stepOccluderFade(rdt);
}


/* v2.0 자유 꺾기 금지 기물(저주 혈석): 12초 이후 주기 소환, 1.2초 예고 후 활성화(수명 14초) */
function stepCursedWards(dt) {
  if (!rt.S || !rt.S.playing || rt.S.tutorial || rt.S.sandbox) return;
  if (!rt.S.cursedWards) rt.S.cursedWards = [];
  const wards = rt.S.cursedWards;
  let wIdx = 0;
  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    if (!w || !w.alive) continue;
    w.age = (w.age || 0) + dt;
    const armD = w.armDur != null ? w.armDur : (w.warm || 0);
    if (!w.armed && w.age >= armD) w.armed = true;
    if (w.age < (w.life || 14.5)) wards[wIdx++] = w;
  }
  wards.length = wIdx;
  const el = rt.S.elapsed || 0;
  const st = rt.S.stage;
  const al = st && st.arenaLayout;
  const isAltar = !!(al && al.kind === 'altar');
  /* v2.07 저주 제단 지형: 시작 4초에 4방 대칭 제단 기물을 먼저 배치해 기교 시험장 형성 */
  if (isAltar && !rt.S._altarWardsInit && el >= 4.0) {
    rt.S._altarWardsInit = true;
    const wb = rt.worldBounds() || { x: 0, z: 0 };
    const corners = [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]];
    for (let ci = 0; ci < corners.length; ci++) {
      wards.push({
        id: ++rt.S._id, x: wb.x + corners[ci][0], z: wb.z + corners[ci][1],
        r: 1.05, age: 0, armDur: 1.5, life: 24.0, armed: false, alive: true, grazed: false
      });
    }
    rt.toast('저주 제단 — 대칭 기물을 피해 꺾기 일섬으로 스쳐 지나가세요');
  }
  if (el < (isAltar ? 8 : 12)) return;
  if (rt.S._nextWardT == null) rt.S._nextWardT = isAltar ? 9.5 : 13;
  const bonusW = ((al && al.wardBonus) || 0) + ((st && st.wardBonus) || 0);
  const maxW = (((st && st.act) || 1) >= 2 ? 3 : 2) + bonusW;
  const spawnInterval = isAltar ? 6.8 : ((st && st.wardBonus) ? 8.0 : 10.5);
  if (el >= rt.S._nextWardT && wards.length < maxW) {
    rt.S._nextWardT = el + spawnInterval + Math.random() * 2.5;
    const h = rt.S.hero || { x: 0, z: 0 };
    const b = rt.S.boss && rt.S.boss.alive ? rt.S.boss : null;
    for (let tries = 0; tries < 8; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 6.0 + Math.random() * 6.5;
      const cand = rt.clipBound ? rt.clipBound({ x: h.x + Math.cos(ang) * rad, z: h.z + Math.sin(ang) * rad }) : { x: h.x + Math.cos(ang) * rad, z: h.z + Math.sin(ang) * rad };
      if (Math.hypot(cand.x - h.x, cand.z - h.z) < 4.5) continue;
      if (b && Math.hypot(cand.x - b.x, cand.z - b.z) < 3.6) continue;
      if (wards.some(function (o) { return Math.hypot(cand.x - o.x, cand.z - o.z) < 4.2; })) continue;
      wards.push({ id: ++rt.S._id, x: cand.x, z: cand.z, r: 1.05, age: 0, armDur: 1.2, life: 14.5, armed: false, alive: true, grazed: false });
      break;
    }
  }
}

  return { endRun, step, stepDash, updateCam };
}
