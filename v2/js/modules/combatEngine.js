import { createCombatJuice } from './combatJuice.js?v=v660'; import { inkToCoins } from './currencyUnify.js?v=v660';
import { computeSchoolSynergies } from './runUpgrades.js?v=v660';
import { signatureCut, signatureInput } from './signatureRites.js?v=v660';
import { cutTrialNode, overwhelmsFinale } from './actTrials.js?v=v660';
import { createUpgradeApplier } from './upgradeApplier.js?v=v660';
import { createCombatSummons } from './combatSummons.js?v=v660';
import { createCombatParryCleave } from './combatParryCleave.js?v=v660';
import { computeConditionalDmgMul, applyDashDmgSoftCap } from './combat.js';
import { createCombatStatusEvo } from './combatStatusEvo.js?v=v660';
import { createCombatVisualLoot } from './combatVisualLoot.js?v=v660';
import { resolveHitstopDuration, applyKillSlowMo } from './slashHitfeel.js?v=v660';
import { BOSS_COMBAT_P1, isBossHyperArmor, recordFlurryHit, resolveBossHitstop, triggerBleedLifestealFx } from './bossCombatP1.js?v=v660';
import { soulHitBonus, applyCastDeflect } from './bossSoulslikeA.js?v=v660';
import { cutSigPropForPath } from './bossPathGimmicks.js?v=v660';
import { executeBossGroggy, canExecuteBoss, noteGroggyComboHit, markGroggyCapReached, executionCinematicActive } from './soulslikeCombat.js?v=v660';
/* v2/js/modules/combatEngine.js — 심안: 묵검 v1.26 전투 코어(일섬·패링·피해·상태이상·강화적용) */
export function createCombatEngine(rt) {
  function findNearestZombie(ref, pred) {
    const zs = rt.S && rt.S.zombies;
    if (!zs || !zs.length || !ref) return null;
    let best = null, bestD = Infinity;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      if (!z || !pred(z)) continue;
      const d = rt.dist(z, ref);
      if (d < bestD) { bestD = d; best = z; }
    }
    return best;
  }
  function spawnArtFx(name, x, z, size) {
    if (!rt.three || !rt.three.vfx3d) return null;
    const sc = Math.max(0.7, Number(size) || 1.6);
    if (name === 'ice-shatter') {
      rt.three.vfx3d.spawnImpactBurst(x, z, {
        radius: sc * 0.72, colorHex: 0x78dcff, coreHex: 0xf0fcff,
        debrisCount: 8, debrisColor: 0x9ad8f0, smokeTint: 'snow', smokeCount: 3, sparkCount: 10, markMode: 'frost', ring: true
      });
    } else if (name === 'poison-burst') {
      rt.three.vfx3d.spawnImpactBurst(x, z, {
        radius: sc * 0.78, colorHex: 0x4ea860, coreHex: 0xc2ffbe,
        debrisCount: 3, debrisColor: 0x2f4232, smokeTint: 'poison', smokeCount: 6, sparkCount: 6, ring: true
      });
    } else {
      rt.three.vfx3d.spawnImpactBurst(x, z, {
        radius: sc * 0.65, colorHex: 0x80848c, coreHex: 0xd8dce0,
        debrisCount: 4, debrisColor: 0x3b3836, smokeTint: 'dust', smokeCount: 3, sparkCount: 5, flash: false, markMode: 'stain'
      });
    }
    return null;
  }
  function schoolTier(id) {
    if (!rt.S) return 0;
    const stamp = (rt.S.levelUps || 0) * 31 + (rt.S.upLv ? Object.keys(rt.S.upLv).length : 0) + ((rt.S.elem && rt.S.elem.lv) || 0) * 7;
    if (!rt.S._schoolCache || rt.S._schoolStamp !== stamp) {
      const map = { flash: 0, flame: 0, frost: 0, shadow: 0 };
      const list = computeSchoolSynergies(upLv, rt.elemLv);
      for (let i = 0; i < list.length; i++) map[list[i].id] = list[i].tier;
      rt.S._schoolCache = map;
      rt.S._schoolStamp = stamp;
      let bestId = null, bestTier = 0, bestTot = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].tier > bestTier || (list[i].tier === bestTier && list[i].total > bestTot)) {
          bestTier = list[i].tier; bestTot = list[i].total; bestId = list[i].id;
        }
      }
      if (rt.art && rt.art.setHeroSchoolAura && rt.three && rt.three.heroSpr) {
        rt.art.setHeroSchoolAura(rt.three.heroSpr, bestId, bestTier);
      }
    }
    return rt.S._schoolCache[id] || 0;
  }
  function schoolDmgMul(why, isBackstab) {
    let mul = 1;
    const fl = schoolTier('flame');
    if (fl === 1) mul *= 1.12; else if (fl >= 2) mul *= 1.24;
    if (why === 'slash' || why === 'bang') {
      const sh = schoolTier('flash');
      if (sh === 1) mul *= 1.12; else if (sh >= 2) mul *= 1.25;
    }
    if (why === 'shatter' && schoolTier('frost') >= 2) mul *= 1.20;
    if (why === 'poison' || why === 'poison-burst' || isBackstab) {
      const sd = schoolTier('shadow');
      if (sd === 1) mul *= 1.15; else if (sd >= 2) mul *= 1.30;
    }
    return mul;
  }
  function schoolFreezeMul() {
    const fr = schoolTier('frost');
    return fr >= 2 ? 1.50 : (fr === 1 ? 1.25 : 1.0);
  }
  const { addShake, addDirRecoil, addDirCamPunch, addGoldEdge, addCamPunch, triggerSafeImpactFrame } = createCombatJuice(rt);
  function codexB() {
    const c = (rt.codexTreeBonuses && rt.save) ? rt.codexTreeBonuses(rt.save) : { dmgMul: 1, critAdd: 0, chargeAdd: 0, bossGapAdd: 0, riposteAdd: 0, hpAdd: 0, poiseAdd: 0, parryDmgAdd: 0, backstabAdd: 0, coinAdd: 0, styleAdd: 0 };
    const b = (rt.bossSealBonuses && rt.save) ? rt.bossSealBonuses(rt.save) : null;
    const ss = (rt.samsaraSinkBonuses && rt.save) ? rt.samsaraSinkBonuses(rt.save) : null;
    const hasB = !!(b && b.unlockedCount);
    const hasS = !!(ss && ss.totalLv > 0);
    if (!hasB && !hasS) return c;
    return {
      dmgMul: (c.dmgMul || 1) * (hasB ? (b.dmgMul || 1) : 1) * (hasS ? (ss.dmgMul || 1) : 1),
      critAdd: (c.critAdd || 0) + (hasB ? (b.critAdd || 0) : 0) + (hasS ? (ss.critAdd || 0) : 0),
      chargeAdd: (c.chargeAdd || 0) + (hasB ? (b.chargeAdd || 0) : 0),
      bossGapAdd: (c.bossGapAdd || 0) + (hasS ? (ss.bossGapAdd || 0) : 0),
      riposteAdd: (c.riposteAdd || 0) + (hasB ? (b.riposteAdd || 0) : 0),
      hpAdd: (c.hpAdd || 0) + (hasS ? (ss.hpAdd || 0) : 0),
      poiseAdd: (c.poiseAdd || 0) + (hasB ? (b.poiseAdd || 0) : 0) + (hasS ? (ss.poiseAdd || 0) : 0),
      parryDmgAdd: c.parryDmgAdd || 0,
      backstabAdd: c.backstabAdd || 0,
      coinAdd: c.coinAdd || 0,
      styleAdd: c.styleAdd || 0,
      poisonDotAdd: c.poisonDotAdd || 0,
      finisherAdd: c.finisherAdd || 0,
      critDmgAdd: c.critDmgAdd || 0
    };
  }
  function bumpLiveStyle(pts) {
    if (!rt.S || !(pts > 0)) return;
    const mul = 1 + (codexB().styleAdd || 0);
    rt.S.styleLive = Math.min(145, (rt.S.styleLive || 0) + pts * mul);
    rt.S.stylePeak = Math.max(rt.S.stylePeak || 0, rt.S.styleLive);
    rt.S.styleLiveIdle = 0;
  }
  function triggerAwakeningCutin(kicker, title, sub, accentHex) {
    if (!rt.S) return;
    const acc = accentHex || '#ffd25a';
    const el = (typeof document !== 'undefined') ? document.getElementById('awakeningCutin') : null;
    if (el) {
      const kEl = document.getElementById('acKicker');
      const tEl = document.getElementById('acTitle');
      const sEl = document.getElementById('acSub');
      if (kEl) kEl.textContent = kicker || '각성';
      if (tEl) tEl.textContent = title || '';
      if (sEl) sEl.textContent = sub || '';
      el.style.setProperty('--ac-accent', acc);
      el.hidden = false;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      rt.S._awakenCutinT = 1.75;
    }
    if (rt.addSlow) rt.addSlow(0.25, 0.34);
    addShake(0.42);
    if (rt.audio && rt.audio.gong) rt.audio.gong();
    if (rt.three && rt.three.vfx3d && rt.S.hero) {
      const hexNum = parseInt(String(acc).replace('#', ''), 16) || 0xffd25a;
      rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, { r0: 0.6, r1: 3.2, colorHex: hexNum, coreHex: 0xfffdf2, dur: 0.34 });
    }
  }
  function isRegularMob(z) {
    return !!(z && z.alive && !z.isBoss && !z.isClone && !z.isPillar && !z.isTotem);
  }
  function triggerHeroBlockPose() {
    if (rt.art && rt.art.heroBlock && rt.three && rt.three.hero) rt.art.heroBlock(rt.three.hero);
  }
  const $ = rt.$;
/* v0.31 §3.5: 지금 닿기 직전(W초 안)인 공격을 찾는다 — 돌진·투척 부적·자폭 점화·보스 돌진. */
const {
  incomingParryThreat, preciseTarget, preciseParry, sheathCounter, doParry, castCleave
} = createCombatParryCleave({
  rt, upLv, codexB, bumpLiveStyle, addShake, addCamPunch, addHitstop: function (s) { return addHitstop(s); },
  addCharge: function (n) { return addCharge(n); },
  triggerSafeImpactFrame, triggerHeroBlockPose,
  triggerGroundCrackHeat: function (x, z, r, h) { return triggerGroundCrackHeat(x, z, r, h); },
  hurtZombie: function (z, a, w, r) { return hurtZombie(z, a, w, r); },
  applyElement: function (z, e, r) { return applyElement(z, e, r); },
  makeSlash: function (f, t, s) { return makeSlash(f, t, s); },
  spawnArtFx, schoolFreezeMul,
  frostNovaAt: function (z, r) { return frostNovaAt(z, r); },
  manpoBurst: function (z, r) { return manpoBurst(z, r); },
  checkEvolutions: function (c) { return checkEvolutions(c); },
  blocksBossStatus: function (z) { return blocksBossStatus(z); },
  bossTiming: function () { return bossTiming(); },
  addGoldEdge, addDirRecoil, findNearestZombie, isRegularMob, signatureInput,
  tintZombie: function (z) { return tintZombie(z); },
  spreadElement: function (z, e, r) { return spreadElement(z, e, r); },
  shatterZombie: function (z, r) { return shatterZombie(z, r); },
  explodeZombie: function (z, r) { return explodeZombie(z, r); }
});
function fireWave(w) {
  if (!rt.S || !w) return;
  rt.S.waveDone = rt.S.waveDone || {};
  if (rt.S.waveDone[w.t]) return;
  rt.S.waveDone[w.t] = true;
  rt.S.wavesFired = rt.S.wavesFired || [];
  rt.S.wavesFired.push(w.t);
  const R = rt.ringR();
  let aliveN = 0; for (let _ai = 0; _ai < (rt.S.zombies || []).length; _ai++) { const _az = rt.S.zombies[_ai]; if (_az && _az.alive && !_az.isBoss) aliveN++; }
  const hardCap = Math.min(34, Math.max(((rt.S.stage && rt.S.stage.spawn && rt.S.stage.spawn.max) || 26) + 4, 24));
  const total = Math.min(w.n || 10, Math.max(6, hardCap - aliveN));
  const rr = w.r || [9, 10];
  const mix = w.mix || { imp: 1 };
  const sum = Object.keys(mix).reduce(function (a, k) { return a + mix[k]; }, 0) || 1;
  /* v0.34 §6.3 포위 웨이브 3종: 원형 · 반원 협공(한쪽이 빔) · 두 줄 행렬(일섬 관통 보상) */
  const FORMS = ['circle', 'pincer', 'rows'];
  const form = w.form || FORMS[((rt.S.stageNo || 1) + (rt.S.wavesFired.length)) % 3];
  rt.S.waveForm = form;
  if (form === 'rows' && rt.showGuide && !rt.S.tutorial?.on) rt.showGuide('두 줄 행렬 — 한 번의 일섬으로 관통하세요', 2.4);
  const a0 = Math.random() * Math.PI * 2;
  function pickType() {
    let roll = Math.random() * sum, type = 'imp';
    for (const k in mix) { roll -= mix[k]; if (roll <= 0) { type = k; break; } }
    return type;
  }
  for (let i = 0; i < total; i++) {
    let px = 0, pz = 0;
    if (form === 'rows') {
      /* 영웅을 향한 두 줄: 줄 간격 3.2m, 줄 안 간격 1.45m */
      const row = i % 2 === 0 ? -1 : 1;
      const k = Math.floor(i / 2) - (total / 4 - 0.5);
      const rad = Math.max(rr[0], R * 1.15);
      px = rt.S.hero.x + (Math.cos(a0) * -row * 1.6) + Math.cos(a0 + Math.PI / 2) * k * 1.45 + Math.cos(a0) * rad * 0.55;
      pz = rt.S.hero.z + (Math.sin(a0) * -row * 1.6) + Math.sin(a0 + Math.PI / 2) * k * 1.45 + Math.sin(a0) * rad * 0.55;
    } else if (form === 'pincer') {
      /* 반원 협공: 한쪽 120°가 비어 있어 그쪽으로 빠져나갈 수 있다(보상) */
      const span = Math.PI * 1.35;
      const a = a0 + (i / Math.max(1, total - 1) - 0.5) * span;
      const rad = Math.max(rr[0], R * 1.05) + Math.random() * Math.max(0.5, rr[1] - rr[0]);
      px = rt.S.hero.x + Math.cos(a) * rad; pz = rt.S.hero.z + Math.sin(a) * rad;
    } else {
      const a = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const rad = Math.max(rr[0], R * 1.05) + Math.random() * Math.max(0.5, rr[1] - rr[0]);
      px = rt.S.hero.x + Math.cos(a) * rad; pz = rt.S.hero.z + Math.sin(a) * rad;
    }
    let chosenType = pickType();
    if (form === 'rows') {
      const rowFront = (i % 2 === 0);
      if (rowFront && mix.brute && Math.random() < 0.45) chosenType = 'brute';
      else if (!rowFront && mix.thrower && Math.random() < 0.50) chosenType = 'thrower';
    }
    const z = rt.spawnZombie({ x: px, z: pz, type: chosenType });
    if (z) rt.S.waveIds.push(z.id);
  }
  rt.telemetry.event('wave', { stage: rt.S.stageNo, form: form, n: total, t: w.t });
  if (w.elite) {
    const ang = Math.random() * Math.PI * 2;
    const z = rt.spawnZombie({ x: rt.S.hero.x + Math.cos(ang) * rr[1], z: rt.S.hero.z + Math.sin(ang) * rr[1], type: 'elite' });
    if (z) { z.elite = true; rt.S.waveIds.push(z.id); }
  }
  rt.S.fogPulse = 1;
  addShake(0.6);
  rt.triggerSightWave();
  if (rt.audio && !rt.qa.noDelay) {
    rt.audio.drum();
    setTimeout(function () { if (rt.audio) rt.audio.drum(); }, 140);
    setTimeout(function () { if (rt.audio) rt.audio.drum(); }, 280);
  }
  rt.S.rushT = 10.0;
  rt.showJudge(form === 'pincer' ? '포위 러시 · 반원 협공!' : form === 'rows' ? '포위 러시 · 두 줄 행렬!' : '포위 러시! 한 줄로 꿰뚫으세요');
}
/* 중간 엘리트: 보스 전에 금테 원귀 한 마리와 그 패거리가 몰려온다. */
function spawnEliteEvent() {
  if (!rt.S) return 0;
  const teachAim = rt.S.stageNo === 2 && !rt.S.sandbox && !rt.S.challenge &&
    (rt.save.stage || 1) <= 2 && !rt.save.stars?.[2] && !rt.save.moments?.stage2Aim && !rt.S.aimLesson;
  const R = Math.max(8, rt.ringR() * 1.9);
  const eliteR = teachAim ? rt.ringR() * 0.72 : R;
  const ang = Math.random() * Math.PI * 2;
  const e = rt.spawnZombie({ x: rt.S.hero.x + Math.cos(ang) * eliteR, z: rt.S.hero.z + Math.sin(ang) * eliteR, type: 'elite' });
  if (e) { e.elite = true; rt.S.waveIds.push(e.id); }
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = ang + (i - (n - 1) / 2) * 0.3;
    const z = rt.spawnZombie({ x: rt.S.hero.x + Math.cos(a) * R * 1.08, z: rt.S.hero.z + Math.sin(a) * R * 1.08, type: i % 3 === 2 ? 'brute' : 'imp' });
    if (z) rt.S.waveIds.push(z.id);
  }
  addShake(0.5);
  rt.toast('정예 원귀가 부적 상자를 지고 옵니다');
  if (e && teachAim && rt.markSeen('stage2Aim')) {
    rt.S.aimLesson = { target: e, until: rt.S.elapsed + 6 };
    rt.showGuide('검객에서 금테 정예를 지나도록 한 획을 그으세요', 6);
  } else rt.showJudge('정예 원귀');
  if (rt.audio && !rt.qa.noDelay) rt.audio.drum();
  return 1;
}
/* 착지 자석: 반경 안의 바닥 아이템이 곡선으로 빨려온다. */
function magnetPull(at) {
  if (!rt.S) return 0;
  const R = rt.S.magnetR || rt.CFG.magnetR || 2.2;
  let n = 0;
  rt.S.items.forEach(function (it) {
    if (!it.alive) return;
    if (rt.dist(it, at) > R) return;
    it.home = { from: { x: it.x, z: it.z }, t: 0, dur: rt.CFG.magnetDur || 0.18 };
    n++;
  });
  if (n && rt.audio && rt.audio.pickup) rt.audio.pickup(n);
  return n;
}

function applyPath(from, to, rec, skip) {
  const boss = rt.S.boss;
  if (boss?.alive) {
    const rite = boss.signature || boss.trial;
    const before = rite?.marks;
    signatureCut(rite, boss, from, to, rt.segDist, rec?.tInput);
    if (rite?.marks > before) {
      rt.haptic(18);
      rt.audio?.bell(rite.marks, 'circle');
      rt.three?.vfx3d?.spawnSparks(to.x,to.z,14,{color:0x80e9e0,speed:2.3});
    }
  }
  if (cutTrialNode(rt.S.boss?.trial, from, to, rt.segDist)) {
    rt.haptic(18);
    if (rt.audio) rt.audio.breakCue();
  }
  const shHint = (rec && (rec.shape || rec.type)) || (rt.S && rt.S.lastStroke) || null;
  const stStyle = (rt.SHAPE_STYLE && shHint && rt.SHAPE_STYLE[shHint]) || null;
  const _swW = (rt.swordFx && rt.save && rt.swordFx(rt.save).widthMul) || 1.0;
  const r = rt.pathR() * ((stStyle && stStyle.widthMul) || 1.0) * _swW;
  /* v348: 일섬은 일반 잡몹 투사체만 베어 소멸 (보스 투사체·금빛 부적 반사는 패링 전용) */
  if (rt.S && rt.S.shots && rt.S.shots.length) {
    let slicedN = 0;
    for (let si = 0; si < rt.S.shots.length; si++) {
      const sh = rt.S.shots[si];
      if (!sh || sh.reflect || sh.gold || sh.isWave || (rt.S.boss && rt.S.boss.alive && !sh.backTo)) continue;
      if (rt.segDist(sh.x, sh.z, from.x, from.z, to.x, to.z) > r + 0.55) continue;
      sh.t = (sh.life || 5) + 1;
      slicedN++;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(sh.x, sh.z, 7, { color: 0xaef5e2, speed: 5.2 });
    }
    if (slicedN > 0) {
      addCharge(2 * slicedN);
      rt.S.styleScore = (rt.S.styleScore || 0) + 20 * slicedN;
    }
  }

  /* v0.23 정확한 획: 획의 인식 점수가 기준 이상이면 일섬 피해가 배로 든다. */
  const pLv = upLv('perfect');
  const quality = (rec && rec.quality != null) ? rec.quality : (rt.S.dashQuality || 0);
  const thresh = (rt.CFG.perfectThresh || 0.80) - (rt.CFG.perfectThreshStep || 0.05) * Math.max(0, pLv - 1);
  const perfect = pLv > 0 && quality >= thresh;
  rt.bumpDaily('q_slash', 1);
  /* v2.34 원혼 흡수 구슬 절단 판정 */
  const _bso = rt.S && rt.S.boss;
  if (_bso && _bso.alive && _bso.state === 'soulOrbs' && _bso.soulOrbs && _bso.soulOrbs.orbs) {
    const _orbs = _bso.soulOrbs.orbs;
    for (let oi = 0; oi < _orbs.length; oi++) {
      const ob = _orbs[oi];
      if (!ob || !ob.alive) continue;
      if (rt.segDist(ob.x, ob.z, from.x, from.z, to.x, to.z) <= r + (ob.r || 1.05)) {
        if (!(_bso.pathG && _bso.pathG.kind === 'orb_billiard_line')) { ob.alive = false; _bso.soulOrbs.cut = (_bso.soulOrbs.cut || 0) + 1; }
        addCharge(6);
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(ob.x, ob.z, 12, { color: 0xffd26a, speed: 6.8 });
        if (rt.audio && rt.audio.breakCue) rt.audio.breakCue();
        if (rt.showJudge) rt.showJudge('원혼 구슬 절단 (' + _bso.soulOrbs.cut + '/' + _orbs.length + ')');
      }
    }
  }
  /* v2.35 연쇄 낙뢰(chainStake) 말뚝 절단 판정 */
  if (_bso && _bso.alive && _bso.state === 'chainStake' && _bso.chainStake && _bso.chainStake.stakes) {
    const _stks = _bso.chainStake.stakes;
    let cutThis = 0;
    for (let si = 0; si < _stks.length; si++) {
      const sk = _stks[si];
      if (!sk || !sk.alive) continue;
      if (rt.segDist(sk.x, sk.z, from.x, from.z, to.x, to.z) <= r + 1.15) {
        sk.alive = false;
        _bso.chainStake.cut = (_bso.chainStake.cut || 0) + 1;
        cutThis++;
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(sk.x, sk.z, 14, { color: 0x8ce8ff, speed: 7.2 });
        if (rt.audio && rt.audio.breakCue) rt.audio.breakCue();
      }
    }
    if (cutThis > 0 && rt.showJudge) rt.showJudge('낙뢰 말뚝 절단 (' + _bso.chainStake.cut + '/2)');
  }
  const shNow = (rec && (rec.shape || rec.type)) || (rt.S && rt.S.lastStroke) || null;
  const sealKey = (rec && rec.freeSlash)
    ? ((rec.freeSegCount || 1) >= 3 ? 'free3' : ((rec.freeSegCount || 1) === 2 ? 'free2' : 'free1'))
    : shNow;
  if (sealKey && rt.S) {
    if (rt.relicOn(rt.save, 'mono_seal')) {
      const prevMono = rt.S.monoSealStacks || 0;
      const isSameMono = (rec && rec.freeSlash)
        ? (sealKey === 'free1' && rt.S.prevSealShape === 'free1')
        : (rt.S.prevSealShape === sealKey);
      rt.S.monoSealStacks = (rec && rec.freeSlash && sealKey !== 'free1')
        ? 0
        : (isSameMono ? Math.min(3, prevMono + 1) : 1);
      if (prevMono < 3 && rt.S.monoSealStacks >= 3 && rt.showJudge) rt.showJudge('획고 인장 극대화 · 피해 +30%');
    } else {
      rt.S.monoSealStacks = 0;
    }
    if (rt.relicOn(rt.save, 'multi_seal')) {
      const prevMulti = rt.S.multiSealStreak || 0;
      const isBentFree = !!(rec && rec.freeSlash && (rec.freeSegCount || 1) >= 2);
      const isDiff = !!(rt.S.prevSealShape && rt.S.prevSealShape !== sealKey);
      rt.S.multiSealStreak = (isBentFree || isDiff) ? Math.min(3, prevMulti + 1) : 1;
      if (prevMulti < 3 && rt.S.multiSealStreak >= 3 && rt.showJudge) rt.showJudge('만획 인장 각성 · 피해 +18% · 폭 +15%');
    } else {
      rt.S.multiSealStreak = 0;
    }
    rt.S.prevSealShape = sealKey;
  }
  const swordF = rt.swordFx(rt.save);
  const nowEl = (rt.S && rt.S.elapsed) || 0;
  /* v0.98 맹종검(bellDashMul): 방울 0.8초 내 일섬 시 피해 증가 */
  const maengAdd = (swordF.bellDashMul && rt.S && rt.S.lastBellT != null && (nowEl - rt.S.lastBellT) <= 0.8) ? swordF.bellDashMul : 0;
  /* v0.98 화살검(emberMul): 불씨 유지 후 다음 일섬 피해 증가 */
  const emberAdd = (rt.S && rt.S.emberBuffMul > 1) ? (function () { const m = rt.S.emberBuffMul - 1; rt.S.emberBuffMul = 1; return m; })() : 0;
  const multiSealAdd = (rt.relicOn(rt.save, 'multi_seal') && (rt.S.multiSealStreak || 0) >= 3) ? 0.18 : 0;
  const cheongAdd = (swordF.chainDmgMul && rec && (rec.chained || (rec.freeSegCount || 1) >= 2)) ? swordF.chainDmgMul : 0;
  const perfectMul = perfect ? ((rt.CFG.perfectDmgMul || 1.5) + (rt.CFG.perfectStep || 0.15) * Math.max(0, pLv - 1)) : 1;
  const baseUnitDash = Math.max(0.1, (rt.S && rt.S.dashDmg) || rt.CFG.dashDmg || 2.5);
  const coreDashDmg = rt.dashDmg();
  const recDmgMul = (rec && rec.dmgMul) || 1;
  if (perfect && rec) { rec.perfect = true; rt.showJudge('정확한 획'); }
  const dx = to.x - from.x, dz = to.z - from.z, L2 = dx * dx + dz * dz || 1;
  /* v277/v526: 분신 스킬 중 가짜 분신 스침 판정 반경 축소(본체 조준 시 억울한 강화 완화) */
  if (rt.S && rt.S.boss && rt.S.boss.alive && rt.S.boss.state === 'clones') {
    for (let ci = 0; ci < rt.S.zombies.length; ci++) {
      const cz = rt.S.zombies[ci];
      if (cz && cz.alive && cz.isClone && rt.segDist(cz.x, cz.z, from.x, from.z, to.x, to.z) <= r * 0.65 + cz.r * 0.75) {
        if (rt.popClone) rt.popClone(cz, true);
      }
    }
  }
  const hit = rt.S._hitBuf || (rt.S._hitBuf = []);
  hit.length = 0;
  for (let _zi = 0; _zi < rt.S.zombies.length; _zi++) {
    const z = rt.S.zombies[_zi];
    if (z && z.alive && z !== skip && !z.isClone && rt.segDist(z.x, z.z, from.x, from.z, to.x, to.z) <= r + z.r) hit.push(z);
  }
  /* Nearest along the cut takes full damage; each one after it a little less. */
  hit.sort(function (a, b) { return ((a.x - from.x) * dx + (a.z - from.z) * dz) / L2 - ((b.x - from.x) * dx + (b.z - from.z) * dz) / L2; });
  if (rt.S && hit.length > (rt.S.maxMultiHit || 0)) rt.S.maxMultiHit = hit.length;
  if (rec) rec._multiN = hit.length;
  if (swordF.dashInvuln && rt.S) rt.S.iframe = Math.max(rt.S.iframe || 0, swordF.dashInvuln);
  let killN = 0;
  const zPts = [];
  const effFalloff = (stStyle && stStyle.falloff != null) ? stStyle.falloff : (rt.CFG.pierceFalloff || 1);
  hit.forEach(function (z, k) {
    const wasAlive = !!z.alive;
    /* v0.98 안개 바늘: 1타 지연 버그 수정 — 타격 대상별 즉시 원 안 판정(+15%) */
    const inRing = rt.S && rt.S.hero && rt.dist(z, rt.S.hero) <= rt.ringR() * 1.05;
    if (rt.S) rt.S.lastTargetInRing = !!inRing;
    const needleAdd = (rt.relicOn(rt.save, 'needle') && inRing) ? 0.20 : 0;
    /* v359 묵은 방울: 5콤보 이상 또는 방울 0.8초 내 일섬 시 피해 +12% */
    const bellAdd = (rt.relicOn(rt.save, 'oldbell') && (((rt.S && rt.S.combo) || 0) >= 5 || (z.bellMarkedAt != null && (nowEl - z.bellMarkedAt) <= 0.8))) ? 0.12 : 0;
    const frostAdd = (swordF.frostBonusMul && ((z.frozen || 0) > 0 || (z.slowT || 0) > 0 || z.chilled)) ? swordF.frostBonusMul : 0;
    const condMul = computeConditionalDmgMul({ maengAdd, emberAdd, multiSealAdd, cheongAdd, needleAdd, bellAdd, frostAdd });
    const rawTotalMul = (coreDashDmg / baseUnitDash) * perfectMul * condMul * recDmgMul;
    const cappedMul = applyDashDmgSoftCap(rawTotalMul);
    const hitDmg = baseUnitDash * cappedMul * Math.pow(effFalloff, k);
    const _hadRiposte = !!(rt.S && (rt.S.parryRiposteT || 0) > 0);
    hurtZombie(z, hitDmg, 'slash', rec);
    /* v359 여음 청: 반격 일섬 또는 3연쇄+(k>=2) 명중 시 주변 3.8m 적에게 40% 공명 피해 */
    if (rt.relicOn(rt.save, 'echo_bell') && (_hadRiposte || k >= 2 || (z.bellMarkedAt != null && (nowEl - z.bellMarkedAt) <= 1.0))) {
      (rt.S.zombies || []).forEach(function (o) {
        if (!o.alive || o === z || o.isClone) return;
        if (rt.dist(o, z) <= 3.8) hurtZombie(o, hitDmg * 0.40, 'reson', rec);
      });
    }
    /* v1.30 뇌전 연쇄(Z) 기본 2체 + 뇌전검 추가 연쇄 */
    const baseChain = (stStyle && stStyle.chainN) || 0;
    const swordChain = (swordF.boltChain && shNow === 'bolt') ? Math.max(1, swordF.boltChain | 0) : 0;
    const chainTotal = Math.min(4, baseChain + swordChain);
    if (k === 0 && chainTotal > 0 && shNow === 'bolt') {
      /* v546 game-perf: 제로-GC Top-K 연쇄 번개 타겟 선택 (filter/sort/slice 힙 할당 제거) */
      const chainMax = chainTotal;
      const zs = rt.S.zombies;
      const cTargets = rt.S._boltBuf || (rt.S._boltBuf = [null, null, null, null]);
      const cDists = rt.S._boltDistBuf || (rt.S._boltDistBuf = [99, 99, 99, 99]);
      let cCount = 0;
      for (let ci = 0; ci < zs.length; ci++) {
        const o = zs[ci];
        if (!o || !o.alive || o === z || o.isClone) continue;
        const dd = rt.dist(o, z);
        if (dd > 5.0) continue;
        let ins = cCount < chainMax ? cCount++ : -1;
        if (ins === -1) {
          let maxI = 0;
          for (let j = 1; j < chainMax; j++) if (cDists[j] > cDists[maxI]) maxI = j;
          if (dd < cDists[maxI]) ins = maxI;
        }
        if (ins !== -1) { cTargets[ins] = o; cDists[ins] = dd; }
      }
      for (let ci = 0; ci < cCount; ci++) {
        const near = cTargets[ci];
        hurtZombie(near, hitDmg * 0.55, 'bolt', rec);
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnLightning({ x: z.x, y: 0.9, z: z.z }, { x: near.x, y: 0.5, z: near.z }, { color: 0x7ab4ff, core: 0xf4f9ff, hold: 0.12, fade: 0.16, sparks: 6 });
        cTargets[ci] = null;
      }
      if (swordChain > 0 && rt.three && rt.three.vfx3d && (!rt.S._lastThunderFxT || (nowEl - rt.S._lastThunderFxT) >= 0.35)) {
        rt.S._lastThunderFxT = nowEl;
        rt.three.vfx3d.spawnLightning({ x: z.x, y: 9.5, z: z.z }, { x: z.x, y: 0.1, z: z.z }, { colorHex: 0x8ce4ff, width: 0.11 });
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.8, z.z, { color: 0x7ad8ff, intensity: 6.0, duration: 0.18 });
      }
    }
    if (wasAlive && !z.alive) killN++;
    zPts.push({ x: z.x, z: z.z, killed: wasAlive && !z.alive });
    if (z.alive) applyElement(z, rt.curElem(), rec);
    else spreadElement(z, rt.curElem(), rec);
  });
  /* v1.30 3단계 강약 티어링 + 잔심 지연 파열 (단타는 쾌속 유지, 다중 관통/몰살에만 강약 대비) */
  if (rt.S && (hit.length >= 2 || killN >= 2 || perfect)) {
    const tier = (hit.length >= 4 || killN >= 4) ? 3 : 2;
    const zCol = (stStyle && stStyle.accentHex) || 0xffd25a;
    if (tier === 3) {
      addShake(0.74);
      if (!rt.a11yShake() && !rt.reducedMotion()) {
        rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 0.28);
        rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, 3.8);
        triggerSafeImpactFrame(0.065);
      }
      addCharge(6);
      rt.showJudge('일섬다살! ' + hit.length + '연');
    } else {
      addShake(0.42);
      if (hit.length >= 2) {
        addCharge(2 * (hit.length - 1));
        rt.showJudge(hit.length === 2 ? '이연 관통!' : (hit.length + '연 관통!'));
      }
    }
    rt.S.zanshin = rt.S.zanshin || [];
    for (let zi = 0; zi < zPts.length && zi < 6; zi++) {
      rt.S.zanshin.push({ x: zPts[zi].x, z: zPts[zi].z, t: tier === 3 ? 0.075 : 0.065, tier: tier, col: zCol, sfx: zi === 0 });
    }
  }
  for (let _ii = rt.S.items.length - 1; _ii >= 0; _ii--) {
    const it = rt.S.items[_ii];
    if (!it || !it.alive) continue;
    if (rt.segDist(it.x, it.z, from.x, from.z, to.x, to.z) <= r + it.r) collectItem(it, rec);
  }
  /* 결을 지나간 자리의 묵항아리는 깨진다. */
  if (rt.three && rt.three.chunks) rt.three.chunks.jarsOnPath(from.x, from.z, to.x, to.z, r).forEach(rt.breakJar);
}
function inkDir(rec, z) {
  const segs = rec && rec.segs;
  const d = segs && segs[segs.length - 1];
  if (d && d.to && d.from) return { x: d.to.x - d.from.x, z: d.to.z - d.from.z };
  if (rt.S && rt.S.hero && z) return { x: z.x - rt.S.hero.x, z: z.z - rt.S.hero.z };
  return { x: 1, z: 0 };
}
/* ---------- v0.31 §3.2 강적 깨는 법 ----------
   체력으로 버티는 대신 '어떻게 베는지'를 묻는다. 바꾸는 무늬는 장의 무늬 풀 안에서 고른다. */
function otherShape(cur) {
  const src = (rt.S && rt.S.pool && rt.S.pool.length) ? rt.S.pool : rt.SHAPE_UNLOCK;
  const pool = src.filter(function (k) { return k !== cur; });
  if (!pool.length) return cur;
  return pool[Math.floor(Math.random() * pool.length)];
}
function refreshEnemyShape(z) {
  if (!rt.S) return;
  (rt.S.spirits || []).forEach(function (s) {
    if (s.target === z && s.obj && rt.art && rt.art.setSpiritShape) rt.art.setSpiritShape(s.obj, rt.spiritShape(s));
  });
}
/* 다른 무늬로 바뀔 때 0.3초 금빛 테두리 — 바뀌었다는 사실을 놓치지 않게. */
function setEnemyShape(z, shape, label) {
  if (!z || !shape) return;
  z.shapeOv = shape;
  z.rimFlash = rt.CFG.breakRimT || 0.3;
  refreshEnemyShape(z);
  if (label) rt.showJudge(label);
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, shape);
  rt.telemetry.event('break', { kind: z.type, stage: rt.S && rt.S.stageNo, to: shape });
}
/** 그은 획에만 적용되는 파훼 규칙. null이면 평소 피해. */
function breakHit() {
  /* v2.01: 자유 꺾기 일섬 전용 — 기존 제스처 문양 파훼/튕김 비활성화 */
  return null;
}
/* v0.31 §5.3: 자동 피해(호신부·벼락부적)는 총 피해의 25%를 넘지 않는다. */
function autoBudget() {
  const cap = rt.CFG.autoCap;
  return Math.max(0,(rt.S.manualDmg || 0)*cap/(1-cap) - (rt.S.autoDmg || 0));
}
function autoShare() {
  const a = (rt.S && rt.S.autoDmg) || 0, m = (rt.S && rt.S.manualDmg) || 0;
  return (a + m) > 0 ? +(a / (a + m)).toFixed(3) : 0;
}
function emitSlashHitImpact(z, d, opts) {
  if (!rt.three || !rt.three.vfx3d) return;
  const isBoss = !!opts.isBoss;
  const isHeavy = !!(opts.isWeak || opts.isElite || opts.multiN >= 2);
  rt.three.vfx3d.spawnImpactBurst(z.x, z.z, {
    radius: isBoss ? (opts.isWeak ? 2.4 : 1.85) : (opts.isElite ? 1.9 : 1.48),
    colorHex: isBoss ? 0xffc448 : 0xffb838, coreHex: isBoss ? 0xfffbe0 : 0xfff8d8, lightColor: 0xffe8a0,
    ring: isBoss || isHeavy, flash: true, sparkCount: isBoss ? (opts.isWeak ? 16 : 12) : (opts.isElite ? 14 : 10),
    sparkColor: isBoss ? 0xffdc6e : 0xffd25a, sparkSpeed: isBoss ? 8.2 : 7.6,
    debrisCount: isBoss ? 5 : (z.type === 'stone' ? 5 : 3), debrisColor: z.type === 'stone' ? 0x62666c : 0x4b4642,
    smokeCount: isBoss ? 3 : 2, smokeTint: 'soot'
  });
  rt.three.vfx3d.spawnBattleScar(z.x, z.z, {
    rotY: Math.atan2(-d.z, d.x), length: isBoss ? (opts.isWeak ? 5.6 : 4.8) : (opts.isElite ? 4.0 : 3.4),
    width: isBoss ? 2.6 : 1.85, colorHex: isBoss ? 0xffb848 : 0xffb444, dur: isBoss ? 1.20 : 1.00
  });
  if (isBoss) triggerGroundCrackHeat(z.x, z.z, 3.0, 0xffbe50);
  else { addDirRecoil(d.x, d.z, opts.isElite ? 0.26 : 0.18, 0.12); addShake(opts.isElite ? 0.30 : 0.28); }
  rt.fxinkStat.hits++;
}
function emitHitReactionVfx(z, d, why, rec) {
  z.flinchT = z.isBoss ? 0.16 : Math.max(rt.CFG.flinchDur || 0.17, 0.21);
  const hLen = Math.hypot(d.x, d.z) || 1;
  z.hitDirX = d.x / hLen;
  z.hitDirZ = d.z / hLen;
  z.hitTwistSign = ((rt.fxinkStat && (rt.fxinkStat.slashes & 1)) ? -1 : 1);
  if (z.obj && rt.art.kickChar) rt.art.kickChar(z.obj, 1.55);
  if (rt.three && rt.three.vfx3d && (why === 'slash' || why === 'cleave' || why === 'combo-burst')) {
    const v3 = rt.three.vfx3d;
    const warmSpark = (rt.S && (rt.S.combo || 0) >= 3) ? 0xff622e : 0xffc648;
    v3.spawnSparks(z.x, z.z, z.isBoss ? 14 : 9, { y: z.isBoss ? 1.15 : 0.78, color: warmSpark, speed: 9.2 });
    if (z.isBoss) v3.spawnSlashRibbon({ x: z.x - d.x / hLen * 1.9, z: z.z - d.z / hLen * 1.9 }, { x: z.x + d.x / hLen * 1.9, z: z.z + d.z / hLen * 1.9 }, { isBoss: true, straight: true, width: 0.42, height: 1.1, colorHex: 0xfff1c8, coreHex: 0xffffff, dur: 0.16 });
    v3.spawnDebris(z.x, z.z, z.isBoss ? 5 : 3, { y: 0.42, speed: 5.2, scale: z.isBoss ? 0.95 : 0.72, colorHex: 0x3a322c });
    if (rec && rec._lastHitPos && Math.hypot(z.x - rec._lastHitPos.x, z.z - rec._lastHitPos.z) > 0.6) {
      v3.spawnLightning(
        { x: rec._lastHitPos.x, y: 0.92, z: rec._lastHitPos.z },
        { x: z.x, y: 0.88, z: z.z },
        { color: 0x86e8ff, core: 0xffffff, hold: 0.08, fade: 0.15, rerollEvery: 0.035, widthMul: 0.85, sparks: 6, sparkColor: warmSpark, haloR: 1.6 }
      );
    }
    if (rec) rec._lastHitPos = { x: z.x, z: z.z };
    addDirRecoil(z.hitDirX, z.hitDirZ, z.isBoss ? 0.18 : 0.11, 0.09);
  }
  return hLen;
}
function hurtZombie(z, amount, why, rec) {
  if (!z || !z.alive) return;
  const _ctB = codexB(), _soulHit = soulHitBonus(rt, z, amount, why);
  if (amount > 0) {
    amount *= _soulHit.dmg;
    amount *= schoolDmgMul(why, false) * ((rt.S && rt.S.altarDmgMul) || 1) * (_ctB.dmgMul || 1);
    const _swFx = (rt.swordFx && rt.save) ? rt.swordFx(rt.save) : null;
    if (_swFx && _swFx.transcendDmgMul && (why === 'slash' || why === 'bang' || why === 'echo' || why === 'counter')) amount *= _swFx.transcendDmgMul;
    if (_swFx && _swFx.combo10Mul && rt.S && (rt.S.combo || 0) >= 10 && why === 'slash') amount *= (1 + _swFx.combo10Mul);
    const _dgMod = (rt.S && rt.S.dungeonBossMod) || {};
    if (why === 'poison' || why === 'poison-burst' || why === 'cloud') amount *= (1 + (_ctB.poisonDotAdd || 0) + (_dgMod.poisonBonus || 0));
    if (why === 'finisher' || (rec && (rec.freeSegTotal || 0) >= 3 && why === 'slash')) amount *= (1 + (_ctB.finisherAdd || 0) + (_dgMod.finisherBonus || 0) + (_dgMod.chainBonus || 0));
    if (rt.S && (rt.S.parryRiposteT || 0) > 0 && (why === 'slash' || why === 'bang')) {
      const ripMul = 1.65 + ((_swFx && _swFx.riposteAdd) || 0) + (_ctB.riposteAdd || 0) + (_dgMod.riposteBonus || 0);
      amount *= ripMul;
      rt.S.parryRiposteT = 0;
      rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, 0.24);
      addHitstop(0.11);
      addCamPunch(4.4);
      if (rt.haptic) rt.haptic([18, 12, 34]);
      if (rt.three && rt.three.vfx3d) {
        rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.2, colorHex: 0xffd86b, coreHex: 0xfffdf2, ring: true, sparkCount: 14, debrisCount: 4, smokeCount: 2 });
      }
      if (rt.three && rt.three.lights) rt.three.lights.burst(z.x, 1.4, z.z, { color: 0xffd86b, intensity: 6.2, duration: 0.22, distance: 12 });
      if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '반격 일섬 ×' + ripMul.toFixed(2) + '!', 'crit');
    }
  }
  const bladeHit = why === 'slash' || why === 'echo' || why === 'counter';
  if ((bladeHit || why === 'bang') && amount > 0 && rt.S && rt.liveStyleRankOf) {
    const _sr = rt.liveStyleRankOf(rt.S.styleLive || 0);
    const _totCrit = ((_sr && _sr.critAdd) || 0) + (_ctB.critAdd || 0);
    if (_totCrit > 0 && Math.random() < _totCrit) {
      const _dgModC = (rt.S && rt.S.dungeonBossMod) || {};
      amount *= (1.35 + (_ctB.critDmgAdd || 0) + (_dgModC.critDmgBonus || 0));
      if (rt.S) rt.S._lastStyleCrit = true;
    } else if (rt.S) {
      rt.S._lastStyleCrit = false;
    }
  }
  if (bladeHit && z.inkVulnT > 0 && z.inkVuln > 0) amount *= 1 + z.inkVuln;
  if (z.isBoss) {
    if (!z.hp || z.hidden || z.inkRite || z.trial) return;
    const nowT = rt.S.elapsed || 0;
    if ((z.phaseCutInvulnUntil || 0) > nowT) {
      if (why === 'slash' || why === 'bang') {
        if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
        rt.showJudge('기합 방어');
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 1.1, r1: 2.5, colorHex: 0xd83830, coreHex: 0xffd272, dur: 0.36 });
      }
      return;
    }
    const swordF = rt.swordFx(rt.save);
    const isWeak = (z.openUntil > nowT) || z.state === 'groggy';
    const isAuto = (why === 'bolt' || why === 'ward' || why === 'poison' || why === 'burn' || why === 'cloud' || why === 'ring' || why === 'inkstep');
    const _dgModB = (rt.S && rt.S.dungeonBossMod) || {};
    const _eyeWeakAdd = (rt.relicOn && rt.relicOn(rt.save, 'eye')) ? 0.15 : 0;
    const _towerGroggyAdd = (z.state === 'groggy' && rt.relicOn && rt.relicOn(rt.save, 'tower')) ? 0.20 : 0;
    const weakBoost = isWeak ? ((1 + rt.gapBonus() + (_ctB.bossGapAdd || 0) + (_dgModB.weakBonus || 0) + _eyeWeakAdd + _towerGroggyAdd) * (1 + (swordF.gapDmgMul || 0))) : 1;
    const isCasting = !isWeak && !!(z.state && z.state !== 'walk' && z.state !== 'groggy' && z.state !== 'recover');
    const baseMul = isCasting ? 0.06 : 0.11;
    const mult = why === 'bang' ? 1.6 : (isAuto ? (isWeak ? 0.55 : 0.06) : (isWeak ? 2.95 * weakBoost : (!isWeak && z.state === 'recover' ? 2.2 : baseMul)));
    const deflect = isCasting && why === 'slash' && !(z.pathG && !z.pathG.done) && !(bladeHit && rt.calcTacticalBonus && rt.calcTacticalBonus(z, rec, { isWeak: isWeak, from: (rec && (rec.from || rec.a)) || (rt.S && rt.S.hero) }).backstab);
    if (isCasting && why === 'slash' && !(rt.S.armorJudgeT > 0)) {
      rt.S.armorJudgeT = 1.1;
      rt.showJudge(deflect ? '튕겨냄 · 회피 후 빈틈을 노려라' : '금강 호체 · 기믹 파훼!');
    }
    if (deflect) applyCastDeflect(rt, z); const tactic = (bladeHit && !isCasting && rt.calcTacticalBonus) ? rt.calcTacticalBonus(z, rec, { isWeak: isWeak, from: (rec && (rec.from || rec.a)) || (rt.S && rt.S.hero) }) : { backstab: false, dual: false, mul: 1 };
    const _inFlurry = !!(rt.S && rt.S.flurryTime && rt.S.flurryTime.active && z.state === 'groggy');
    let multiHitMul = 1;
    if (bladeHit && rec) {
      rec._bossHitN = (rec._bossHitN || 0) + 1;
      if (!_inFlurry) {
        if (rec._bossHitN === 2) multiHitMul = isWeak ? 0.85 : 0.50;
        else if (rec._bossHitN >= 3) multiHitMul = isWeak ? 0.70 : 0.25;
      }
      if (!isWeak && why === 'slash' && (rt.S._bossDashSpamN || 0) >= 3 &&
          rt.dist(z, rt.S.hero) <= 2.75) multiHitMul = Math.min(multiHitMul, 0.50);
    }
    const _bossTacticMul = tactic.mul + (tactic.backstab ? ((_ctB.backstabAdd || 0) + (_dgModB.backstabBonus || 0)) : 0);
    const _echoDgMul = (why === 'echo' && _dgModB.backstabBonus) ? (1 + _dgModB.backstabBonus) : 1;
    if (z.state === 'execution' || executionCinematicActive(rt.S)) return; /* v647 */
    if (z.state === 'groggy' && !z._execUsed && !isAuto && why === 'slash' && canExecuteBoss(rt.S, z)) { executeBossGroggy(rt, z, { killZombie }); return; } const _groggyComboSlash = z.state === 'groggy' && !z._execUsed && !isAuto && why === 'slash';
    let dealt = Math.min(z.hp, amount * mult * _bossTacticMul * _echoDgMul * multiHitMul);
    let _hitGroggyCap = false;
    if (z.state === 'groggy' && z.groggyDmgCap > 0 && z.hp > z.maxHp * 0.15) {
      const _gRem = Math.max(0, z.groggyDmgCap - (z.groggyDmgTaken || 0));
      if (dealt >= _gRem) {
        dealt = Math.min(dealt, _gRem);
        _hitGroggyCap = true;
      }
      z.groggyDmgTaken = (z.groggyDmgTaken || 0) + dealt;
    }
    if (isWeak && !isAuto && swordF.gapCharge > 0 && rt.S) {
      rt.S.charge = Math.min(rt.CFG.cleaveCharge || 100, (rt.S.charge || 0) + swordF.gapCharge);
    }
    const B0 = rt.bossCfg();
    const hasP3 = !!(B0.phase3 || (rt.S && rt.S.dailyDungeon));
    const p2Cut = z.maxHp * 0.60, p3Cut = z.maxHp * 0.30;
    if ((z.phase || 1) < 2 && z.hp > p2Cut && (z.hp - dealt) <= p2Cut) {
      dealt = Math.max(0.1, z.hp - p2Cut);
    } else if (hasP3 && (z.phase || 1) < 3 && z.hp > p3Cut && (z.hp - dealt) <= p3Cut) {
      dealt = Math.max(0.1, z.hp - p3Cut);
    }
    if (rt.S.stageNo % 4 === 0 && !z.finaleCleared && z.hp - dealt <= z.maxHp * 0.10) {
      const _finaleAlreadyCleared = !!((rt.save && rt.save.stars && Number(rt.save.stars[rt.S.stageNo] || 0) > 0) || (rt.S.stageNo || 1) > 16);
      if (_finaleAlreadyCleared && (rt.S.stageNo % 16 !== 0 || z.pearlsReturned) && overwhelmsFinale(rt.S.stageNo, rt.S.dashDmg || rt.CFG.dashDmg, rt.atkBonus(), rt.CFG)) {
        z.finaleCleared = true;
        rt.showJudge('검압으로 결계 파괴!');
      } else {
        dealt = Math.min(dealt, Math.max(0, z.hp - z.maxHp * 0.10));
        if (z.finaleRetryAt == null) {
          z.finaleRetryAt = nowT + 2.5;
          rt.showJudge('결계 · 잠시 후 다시 파훼하세요');
        }
        if (!dealt) return;
      }
    }
    z.hpTrail = Math.max(z.hpTrail || z.hp, z.hp);
    z.hp -= dealt;
    if (_hitGroggyCap && z.hp > z.maxHp * 0.15 && z.state === 'groggy') {
      markGroggyCapReached(rt, z);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 1.0, r1: 4.8, colorHex: 0xe8c068, coreHex: 0xfff8e2, dur: 0.36 });
    }
    if (_groggyComboSlash && z.state === 'groggy' && z.alive && dealt > 0) noteGroggyComboHit(rt, z);
    const isCombo3 = (why === 'slash') && rt.art && rt.art.heroComboStep && rt.three && rt.three.hero && rt.art.heroComboStep(rt.three.hero) === 3;
    if (!isAuto && !isWeak && (!isCasting || why === 'bang')) {
      const sh = rec && (rec.shape || rec.type);
      const _isMultiTurnSlash = !!(why === 'slash' && rec && rec.freeSlash && ((rec._segCount || 0) >= 2 || (rec.segIdx || 0) >= 1));
      if (_isMultiTurnSlash && rt.S && (rt.S._bossDashSpamN || 0) > 0) rt.S._bossDashSpamN = 0;
      let pDmg = why === 'bang' ? 3.5 : ((_isMultiTurnSlash || (sh && sh !== 'hline' && sh !== 'vline')) ? (z.state === 'walk' ? 0.16 : 0.30) : (z.state === 'walk' ? 0.09 : 0.18));
      if (_isMultiTurnSlash) pDmg *= 1.15;
      if (isCombo3) pDmg *= 1.15;
      pDmg *= (1 + rt.poiseBonus() + (_ctB.poiseAdd || 0));
      if (sh === 'bolt' && swordF.boltPoiseMul) pDmg *= (1 + swordF.boltPoiseMul);
      if (why !== 'bang' && why !== 'cleave' && why !== 'parry' && why !== 'counter') {
        const left = Math.max(0, (z.state === 'walk' ? 0.48 : 0.95) - (rec?._bossPoiseGiven || 0));
        pDmg = Math.min(pDmg, left);
        if (rec) rec._bossPoiseGiven = (rec._bossPoiseGiven || 0) + pDmg;
      }
      pDmg *= _soulHit.poise;
      if (pDmg > 0) rt.bossPoise(z, pDmg);
    }
    const meter = isAuto ? 'autoDmg' : 'manualDmg';
    rt.S[meter] = (rt.S[meter] || 0) + dealt;
    if (rec && rec.hits) rec.hits.push({ id: z.id, dmg: dealt, hp: z.hp, why: why });
    const bossTag = tactic.backstab && tactic.dual ? '배후·이중!' : (tactic.backstab ? '배후!' : (tactic.dual ? '이중!' : null));
    let resistPop = isCasting && !isAuto; if (resistPop) { const nowMsR = performance.now(); if (z._lastResistPopAt != null && nowMsR - z._lastResistPopAt < 500) resistPop = false; else z._lastResistPopAt = nowMsR; } /* v639: 자동·도트 '저항' 생략 + 0.5초 쿨다운 */ rt.bossFx.spawnDamageNumber(z.x, z.z, dealt, isWeak, resistPop, bossTag);
    if (tactic.backstab) {
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 10, { color: 0xffe27a, speed: 7.4 });
      if (rt.audio && rt.audio.backstab) rt.audio.backstab();
      if (rt.S) rt.S.styleScore = (rt.S.styleScore || 0) + 65;
      bumpLiveStyle(6);
      if (rt.addHitstop) rt.addHitstop(0.018);
    }
    if (tactic.dual) {
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 8, { color: 0xd088ff, speed: 6.8 });
      if (rt.S) rt.S.styleScore = (rt.S.styleScore || 0) + 50;
    }
    const d = inkDir(rec, z);
    if (why === 'slash' || why === 'bang') {
      rt.haptic(isCombo3 || isWeak || tactic.backstab ? 24 : 14);
      if (rt.applyEntityHitstop) rt.applyEntityHitstop(z, (isCombo3 || isWeak) ? 0.11 : 0.085, isBossHyperArmor(z) ? 0.09 : ((isCombo3 || isWeak) ? 0.12 : 0.085));
      const _flHit = _inFlurry ? recordFlurryHit(rt.S, !!(rt.reducedMotion && rt.reducedMotion())) : null;
      const _bossHs = _flHit ? _flHit.hitstop : resolveBossHitstop('bossSlash', 0);
      const _bossCrit = !!(rt.S && rt.S._lastStyleCrit) || !!(rec && rec.perfect);
      addStrokeHitstop(rec, _bossHs + (_bossCrit ? 0.020 : 0));
      if (rt.audio) { if (isCasting && why === 'slash' && !tactic.backstab && rt.audio.whiff) rt.audio.whiff(true); else rt.audio.hit(isWeak || isCombo3 || tactic.backstab || !!(rec && rec.perfect), rt.S ? (rt.S.combo || 0) : 0, 'metal'); }
      addShake((isWeak ? 0.46 : 0.36) + (isCombo3 ? 0.10 : 0) + (tactic.backstab ? 0.06 : 0));
      addDirCamPunch(d.x, d.z, isCombo3 ? 0.34 : (isWeak || tactic.backstab ? 0.26 : 0.22), 0.13, _flHit ? _flHit.zoomIn : BOSS_COMBAT_P1.zoomPunchHit);
      addCamPunch(isCombo3 ? 3.4 : ((isWeak || tactic.backstab) ? 2.2 : 2.0));
      if (isCombo3 && rt.three && rt.three.vfx3d) {
        rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 3.4, colorHex: 0xffd26a, coreHex: 0xfffdf2, ring: true, crater: true, sparkCount: 18, debrisCount: 8, smokeCount: 4, smokeTint: 'soot' });
        triggerGroundCrackHeat(z.x, z.z, 3.6, 0xffc864);
      }
    }
    if (why === 'slash' || why === 'bang' || why === 'echo' || why === 'counter') emitSlashHitImpact(z, d, { isBoss: true, isWeak });
    if ((why === 'slash' || why === 'bang') && ((rt.S && rt.S._lastStyleCrit) || (rec && rec.perfect)) && rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.8, colorHex: 0xffffff, coreHex: 0xfff4c0, lightColor: 0xffffff, ring: false, flash: true, sparkCount: 22, sparkColor: 0xff3a2a, sparkSpeed: 12.5, debrisCount: 6, smokeCount: 2, smokeTint: 'soot' });
    if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnInkSplatter && (why === 'slash' || why === 'bang' || why === 'bleed')) {
      rt.three.vfx3d.spawnInkSplatter(z.x, z.z, { radius: isWeak ? 1.9 : 1.8, colorHex: (why === 'bleed' || tactic.backstab) ? 0x5c0c10 : 0x161218, dur: 5.0 });
    }
    if (why === 'bleed' || (why === 'slash' && (tactic.backstab || (rt.relicOn && rt.relicOn(rt.save, 'blood'))))) {
      triggerBleedLifestealFx(rt, z.x, z.z, { orbCount: tactic.backstab ? 3 : 2, lifesteal: !!(rt.relicOn && rt.relicOn(rt.save, 'blood')) });
    }
    if (!isBossHyperArmor(z)) {
      z.flinchT = rt.CFG.flinchDur || 0.17;
      if (z.obj && rt.art.kickChar) rt.art.kickChar(z.obj, 1.35);
    }
    z.seqI = Math.min(z.seq.length - 1, Math.floor((1 - z.hp / z.maxHp) * z.seq.length));
    z.shape = z.seq[z.seqI];
    if (z.hp <= 0.001) { z.hp = 0; killZombie(z, rec); }
    else { rt.bossPhaseCheck(z); rt.refreshBossGlyphs(z); }
    return;
  }
  if (z.isClone) { rt.popClone(z, false); return; }
  if (z.invuln > 0) { if (!(rt.S.armorJudgeT > 0)) { rt.showJudge('봉인'); rt.S.armorJudgeT = 0.4; } if (rt.audio && rt.audio.whiff) rt.audio.whiff(true); return; }
  if (z.isSigProp) { cutSigPropForPath(z, rec); return; }
  if (z.isPillar) { rt.breakPillar(z); return; }
  if (z.isTotem) { rt.breakTotem(z); return; }
  if (why === 'slash' || why === 'echo' || why === 'counter') {
    const rule = breakHit(z, rec, amount);
    if (rule) { amount = rule.dmg; why = rule.why; }
    if (z.eliteAttr === 'shield' && !z.shieldBroken) {
      z.shieldBroken = true;
      z.stun = Math.max(z.stun || 0, 1.6);
      amount *= 2.0;
      rt.showJudge('철갑 방패 파괴! 2배 치명타!');
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 16, { color: 0xffe07a, speed: 7.0 });
      if (rt.audio && rt.audio.breakCue) rt.audio.breakCue();
    } else if (z.eliteAttr === 'rush') {
      if ((z.stun || 0) > 0) amount *= 2.0;
      else amount *= 0.55;
    } else if (z.eliteAttr === 'ward') {
      const segs = (rec && (rec.freeSegTotal || (rec.segs && rec.segs.length))) || 1;
      amount *= (segs >= 2 ? 1.5 : 0.65);
    } else if (z.eliteAttr === 'fog') {
      const segs = (rec && (rec.freeSegTotal || (rec.segs && rec.segs.length))) || 1;
      if (segs >= 2 || (rec && rec.type === 'circle')) amount *= 1.5;
    }
  } else if (z.elite) {
    if (z.eliteAttr === 'shield' && !z.shieldBroken) amount *= 0.40;
    else if (z.eliteAttr === 'rush' && !(z.stun > 0)) amount *= 0.55;
  }
  if (false && z.eliteSeq && z.seq && z.seq.length && z.seqI < z.seq.length && why !== 'seal-break') {
    const capDmg = Math.max(0, z.hp - 1);
    amount = Math.min(amount * (why === 'seal-step' || why === 'seal-wrong' ? 1 : 0.2), capDmg);
  }
  const mobTactic = (bladeHit && rt.calcTacticalBonus) ? rt.calcTacticalBonus(z, rec, { isWeak: false, from: (rec && (rec.from || rec.a)) || (rt.S && rt.S.hero) }) : { backstab: false, dual: false, mul: 1 };
  if (mobTactic.mul > 1) amount *= (mobTactic.mul + (_ctB.backstabAdd || 0));
  if (bladeHit && z.artKey === 'bulgasari_charger') {
    if (mobTactic.backstab) {
      amount *= 1.45;
      if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '갑피 배후 ×1.45!', 'crit');
    } else {
      amount *= 0.75;
    }
  }
  /* v361: 장승(jangseung_stone) 결계 파동 중 일섬 적중 시 주변 잡몹 0.45초 기절 */
  if (bladeHit && z.artKey === 'jangseung_stone' && (z._stoneAuraT || 0) > 0) {
    z._stoneAuraT = 0;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 3.6, colorHex: 0xd8b86a, coreHex: 0xfff4d0, dur: 0.32 });
    (rt.S.zombies || []).forEach(function (o) {
      if (!o || !o.alive || o === z || o.isBoss || o.isClone) return;
      if (rt.dist(o, z) <= 3.6) o.stun = Math.max(o.stun || 0, 0.45);
    });
    if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '결계 파쇄!', 'crit');
  }
  /* v360: 무당 혈막(_wardShield) — 피격 1회 50% 경감 후 파쇄 */
  if (z._wardShield > 0 && amount > 0) {
    z._wardShield = 0;
    z._wardShieldT = 0;
    amount *= 0.50;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 10, { color: 0xff5a50, speed: 6.2 });
    if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '혈막 파쇄', 'normal');
  }
  const effectiveDamage = Math.min(Math.max(0,z.hp),amount);
  z.hp -= amount;
  /* v360: 달걀귀신(dalgyalgwishin) — 첫 일섬 생존 시 1회 옆 스텝 순간이동 회피 */
  if (z.hp > 0.001 && bladeHit && z.artKey === 'dalgyalgwishin' && !z._evaded && (z.frozen || 0) <= 0 && (z.stun || 0) <= 0) {
    z._evaded = true;
    const hdx = z.x - ((rt.S && rt.S.hero && rt.S.hero.x) || 0);
    const hdz = z.z - ((rt.S && rt.S.hero && rt.S.hero.z) || 0);
    const sideA = Math.atan2(hdz, hdx) + ((z.id % 2 ? 1 : -1) * Math.PI * 0.5);
    const np = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(sideA) * 1.65, z: z.z + Math.sin(sideA) * 1.65 }) : { x: z.x + Math.cos(sideA) * 1.65, z: z.z + Math.sin(sideA) * 1.65 };
    z.x = np.x; z.z = np.z;
    if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 8, { color: 0xdcd6e8, speed: 5.2 });
  }
  if (rt.S) {
    if (why === 'ward' || why === 'bolt') rt.S.autoDmg = (rt.S.autoDmg || 0) + effectiveDamage;
    else rt.S.manualDmg = (rt.S.manualDmg || 0) + effectiveDamage;
  }
  if (rec) rec.hits.push({ id: z.id, dmg: amount, hp: z.hp, why: why });
  tintZombie(z);
  if (mobTactic.backstab) {
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 10, { color: 0xffe27a, speed: 7.2 });
    if (rt.audio && rt.audio.backstab) rt.audio.backstab();
    if (rt.S) rt.S.styleScore = (rt.S.styleScore || 0) + 65;
    bumpLiveStyle(5);
    if (rt.addHitstop) rt.addHitstop(0.018);
  }
  if (mobTactic.dual) {
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 8, { color: 0xd088ff, speed: 6.6 });
    if (rt.S) rt.S.styleScore = (rt.S.styleScore || 0) + 50;
  }
  if (why === 'slash') {
    if (rt.applyEntityHitstop) rt.applyEntityHitstop(z, z.elite ? 0.085 : 0.065, z.elite ? 0.095 : 0.072);
    addStrokeHitstop(rec, resolveHitstopDuration({ isElite: z.elite, multiHitCount: (rec && rec._multiN) || 1, isBackstab: mobTactic.backstab, isCrit: !!(rt.S && rt.S._lastStyleCrit) || !!(rec && rec.perfect) }));
    if (rt.haptic) rt.haptic(11);
    if (rt.audio) rt.audio.hit(!!(rec && rec.perfect) || mobTactic.backstab, rt.S ? (rt.S.combo || 0) : 0, z.species === 'stone' ? 'stone' : ((z.species === 'heavy' || z.species === 'brute') ? 'metal' : 'flesh'), (((rt.S && rt.S.combo) || 0) % 3) + 1);
  }
  if (z.hp <= 0) {
    if (rt.spawnFloater && effectiveDamage >= 0.4) {
      const dmgVal = Math.max(1, Math.round(effectiveDamage));
      if (mobTactic.backstab) rt.spawnFloater(z.x, z.z, '배후! ' + dmgVal, 'backstab');
      else if (mobTactic.dual) rt.spawnFloater(z.x, z.z, '이중! ' + dmgVal, 'dual');
    }
    killZombie(z, rec, why);
  } else {
    const d = inkDir(rec, z);
    if (why === 'slash' || why === 'echo' || why === 'counter') emitSlashHitImpact(z, d, { isElite: z.elite, multiN: (rec && rec._multiN) || 1 });
    if (rt.spawnFloater && effectiveDamage >= 0.4) {
      const dmgVal = Math.max(1, Math.round(effectiveDamage));
      if (mobTactic.backstab) rt.spawnFloater(z.x, z.z, '배후! ' + dmgVal, 'backstab');
      else if (mobTactic.dual) rt.spawnFloater(z.x, z.z, '이중! ' + dmgVal, 'dual');
      else if (rt.S && rt.S._lastStyleCrit) {
        if (dmgVal >= 15) {
          rt.spawnFloater(z.x, z.z, '치명! ' + dmgVal, 'crit');
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 7, { color: 0xffe47a, speed: 6.8 });
        } else {
          rt.spawnFloater(z.x, z.z, String(dmgVal), 'tick');
        }
      } else {
        const isBigWhy = (rec && rec.perfect) || why === 'shatter' || why === 'explode';
        rt.spawnFloater(z.x, z.z, String(dmgVal), isBigWhy ? 'crit' : (dmgVal < 15 ? 'tick' : 'dmg'));
      }
    }
    const _hLen = emitHitReactionVfx(z, d, why, rec);
    if (!z.isBoss && !(z.frozen > 0) && (why === 'slash' || why === 'cleave' || why === 'combo-burst')) {
      const segs = (rec && (rec.freeSegTotal || (rec.segs && rec.segs.length))) || 1;
      const baseKnock = segs >= 3 ? (rt.CFG.hitKnockChainZ || 1.32) : (rt.CFG.hitKnockZ || 0.92);
      const L = _hLen;
      const k = baseKnock * 1.18 * (z.type === 'stone' ? (rt.CFG.stoneKnockMul || 0.45) : 1);
      const nx = z.x + d.x / L * k;
      const nz = z.z + d.z / L * k;
      const slamRes = rt.evalWallSlam ? rt.evalWallSlam(nx, nz, z.r || 0.55, {
        arena: rt.arenaActive && rt.arenaActive() ? rt.S.arena : null,
        worldBounds: rt.worldBounds ? rt.worldBounds() : null,
        arenaLayout: rt.S && rt.S.stage ? rt.S.stage.arenaLayout : null,
        resolvePropCollision: rt.resolvePropCollision
      }) : { slammed: false, x: nx, z: nz };
      z.x = slamRes.x; z.z = slamRes.z;
      const nowT = (rt.S && rt.S.elapsed) || 0;
      const slamCd = rt.CFG.wallSlamCd || 0.60;
      if (slamRes.slammed && nowT >= (z.wallSlamUntil || 0)) {
        z.wallSlamUntil = nowT + slamCd;
        const slamDmg = Math.max(1, amount * (rt.CFG.wallSlamDmgRatio || 0.25));
        z.stun = Math.max(z.stun || 0, rt.CFG.wallSlamStun || 0.50);
        if (rt.S) rt.S.styleScore = (rt.S.styleScore || 0) + 80;
        if (rt.three && rt.three.vfx3d) {
          rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 1.8, colorHex: 0xff9a3c, ring: true, sparkCount: 12, debrisCount: 6, smokeTint: 'dust', smokeCount: 3 });
        }
        if (rt.audio && rt.audio.wallSlam) rt.audio.wallSlam();
        if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '격돌! +' + Math.max(1, Math.round(slamDmg)), 'wallslam');
        addShake(0.14);
        hurtZombie(z, slamDmg, 'wall-slam', rec);
      }
    }
  }
}
/* v0.43: 원소별 바닥 흔적 — 화염=그을림, 빙결=얼음 균열, 번개=벼락 자국, 나머지=먹 튐. */
const {
  groundTrace, blocksBossStatus, applyElement, spreadElement,
  shatterZombie, explodeZombie, tintZombie, tickStatuses, triggerGroundCrackHeat,
  checkEvolutions, frostLanding, fireLanding, manpoBurst, frostNovaAt
} = createCombatStatusEvo({
  rt, upLv,
  hurtZombie: function (z, a, w, r) { return hurtZombie(z, a, w, r); },
  addCharge: function (n) { return addCharge(n); },
  addShake, spawnArtFx, schoolFreezeMul, triggerAwakeningCutin
});
const {
  makeSlash, makeBossSlash, afterimages, cutBoss, gapInfo, cutSpirit, destroySpirit,
  addHitstop, addStrokeHitstop, startDying, stepDying,
  dropType, grantKill, hudPoint, pickupFx, collectItem, addCharge
} = createCombatVisualLoot({
  $, rt, upLv, codexB,
  hurtZombie: function (z, a, w, r) { return hurtZombie(z, a, w, r); },
  spawnArtFx, addShake, addDirRecoil, addCamPunch, triggerSafeImpactFrame, bumpLiveStyle,
  checkEvolutions: function (c) { return checkEvolutions(c); },
  openLevelUp: function () { return openLevelUp(); },
  triggerGroundCrackHeat: function (x, z, r, h) { return triggerGroundCrackHeat(x, z, r, h); },
  gainXp: function (n) { return gainXp(n); }
});
function killZombie(z, rec, cause) {
  if (!z || !z.alive) return;
  const _wasFrozenKill = (z.frozen || 0) > 0 || (z.chillIceT || 0) > 0;
  const _wasBurnKill = !_wasFrozenKill && ((z.burn || 0) > 0 || cause === 'burn' || cause === 'fire');
  const _wasPoisonKill = !_wasFrozenKill && !_wasBurnKill && ((z.poison || 0) > 0 || cause === 'poison');
  z.alive = false;
  if (rt.S) {
    const _nowK = rt.S.elapsed || 0;
    if (_nowK - (rt.S._mkT || -9) <= 0.35) rt.S._mkN = (rt.S._mkN || 0) + 1;
    else rt.S._mkN = 1;
    rt.S._mkT = _nowK;
    if (rt.S._mkN === 3 || rt.S._mkN === 5) {
      if (rt.audio && rt.audio.multiKill) rt.audio.multiKill(rt.S._mkN);
      addCamPunch(rt.S._mkN >= 5 ? 3.2 : 2.0);
    }
    const _cb = (rt.S.combo || 0) + 1;
    if ((_cb === 10 || _cb === 25 || _cb === 50 || _cb === 100) && rt.S._lastComboCue !== _cb) {
      rt.S._lastComboCue = _cb;
      if (rt.audio && rt.audio.comboMilestone) rt.audio.comboMilestone(_cb);
    }
  }
  if (z.goldenGoblin && rt.S) {
    const gCoins = 180 + (rt.S.stageNo || 1) * 22;
    rt.S.coinsGain = (rt.S.coinsGain || 0) + gCoins;
    rt.S.inkGain = (rt.S.inkGain || 0) + 20;
    rt.S._charmLv = (rt.S._charmLv || 0) + 1;
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.6, colorHex: 0xffd250, coreHex: 0xfffef0, ring: true, sparkCount: 16, debrisCount: 6, smokeCount: 3 });
    }
    if (rt.audio && rt.audio.rewardOpen) rt.audio.rewardOpen();
    addCamPunch(3.4);
    if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '+' + gCoins + ' 엽전!', 'crit');
    rt.toast('황금 도깨비 처치! +' + gCoins + ' 엽전 · 보너스 각성 +1');
    setTimeout(function () { if (rt.S && rt.S.playing && !rt.S.paused) openLevelUp(); }, 280);
  }
  const _isMajorKill = !!(z.isBoss || z.elite || z.type === 'elite');
  if (_wasFrozenKill && rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: z.isBoss ? 3.2 : 1.4, colorHex: 0x78dcff, coreHex: 0xf4feff, ring: _isMajorKill, markMode: 'frost', sparkCount: z.isBoss ? 18 : 6, debrisCount: z.isBoss ? 14 : 4, debrisColor: 0x9ad8f0, smokeTint: 'snow', smokeCount: z.isBoss ? 6 : 2 });
  } else if (_wasBurnKill && rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: z.isBoss ? 3.2 : 1.4, colorHex: 0xff6a28, coreHex: 0xffe6a8, ring: _isMajorKill, crater: _isMajorKill, sparkCount: z.isBoss ? 18 : 6, debrisCount: z.isBoss ? 12 : 4, debrisColor: 0x2c2422, smokeTint: 'soot', smokeCount: z.isBoss ? 7 : 2 });
  } else if (_wasPoisonKill && rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: z.isBoss ? 3.0 : 1.4, colorHex: 0x4ea860, coreHex: 0xc2ffbe, ring: _isMajorKill, sparkCount: z.isBoss ? 12 : 4, debrisCount: z.isBoss ? 6 : 2, debrisColor: 0x2f4232, smokeTint: 'poison', smokeCount: z.isBoss ? 7 : 3 });
  } else if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: z.isBoss ? 3.4 : 1.2, colorHex: 0x441a1e, flash: _isMajorKill, markMode: 'stain', sparkCount: z.isBoss ? 16 : 4, debrisCount: z.isBoss ? 12 : 3, debrisColor: 0x4b4642, smokeTint: z.isBoss ? 'soot' : 'dust', smokeCount: z.isBoss ? 6 : 2 });
  }
  applyKillSlowMo(rt.S, !!(rt.reducedMotion && rt.reducedMotion()));
  if (rt.audio && rt.audio.killInk) rt.audio.killInk(!!z.isBoss, rt.S ? (rt.S.combo || 0) : 0);
  if (rt.three && rt.three.vfx3d) {
    const _kv = rt.three.vfx3d;
    const _scCol = _wasFrozenKill ? 0x78dcff : (_wasBurnKill ? 0xff6a28 : (_wasPoisonKill ? 0x4ea860 : 0x562024));
    const _scAng = rt.S && rt.S.hero ? Math.atan2(z.z - rt.S.hero.z, z.x - rt.S.hero.x) : Math.random() * Math.PI * 2;
    if (_kv.spawnBattleScar) _kv.spawnBattleScar(z.x, z.z, { rotY: -_scAng, length: z.isBoss ? 4.4 : (_isMajorKill ? 2.8 : 2.0), width: z.isBoss ? 1.4 : 0.78, colorHex: _scCol, dur: z.isBoss ? 6.0 : 4.0 });
    if (_kv.spawnInkSplatter) _kv.spawnInkSplatter(z.x, z.z, { radius: z.isBoss ? 2.6 : (_isMajorKill ? 1.85 : 1.55), rotY: -_scAng, colorHex: _wasFrozenKill ? 0x163042 : (_wasBurnKill ? 0x26120c : 0x090d14), dur: z.isBoss ? 8.0 : 6.2 });
    _kv.spawnDebris(z.x, z.z, z.isBoss ? 14 : 7, { colorHex: 0x0e1218, speed: 6.4, scale: 0.78 });
    _kv.spawnSparks(z.x, z.z, z.isBoss ? 18 : 9, { y: 0.85, color: _wasBurnKill ? 0xffb24c : 0x72f8d4, speed: 7.4 });
  }
  /* v361: 백골 원귀 처치 시 뼈 파편 반경 2.2m 넉백 · 수살귀 처치 시 흑수 웅덩이 생성 */
  if (z.artKey === 'baekgol_skeleton' && rt.S) {
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnDebris(z.x, z.z, 12, { colorHex: 0xe6dcc8, speed: 6.8, scale: 0.9 });
    (rt.S.zombies || []).forEach(function (o) {
      if (!o || !o.alive || o === z || o.isBoss || o.isClone) return;
      const od = Math.hypot(o.x - z.x, o.z - z.z);
      if (od > 0.01 && od <= 2.2) {
        o.x += ((o.x - z.x) / od) * 0.85;
        o.z += ((o.z - z.z) / od) * 0.85;
        o.stun = Math.max(o.stun || 0, 0.25);
        if (o.obj) rt.placeGroup(o.obj, o.x, o.z);
      }
    });
  } else if (z.artKey === 'susal_ghost' && rt.S) {
    rt.S.susalPools = rt.S.susalPools || [];
    if (rt.S.susalPools.length < 8) rt.S.susalPools.push({ x: z.x, z: z.z, r: 1.85, t: 2.2 });
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.3, r1: 1.9, colorHex: 0x4c3c86, coreHex: 0x9c8ae0, dur: 0.42 });
  }
  if ((z.elite || z.type === 'elite') && !z.isBoss && rt.save) {
    const _role = rt.S && rt.S.stage && rt.S.stage.role;
    const _inkDrop = _role === '정예 사냥' ? 2 : 1;
    const _inkCoins = inkToCoins(_inkDrop);
    rt.save.coins = (rt.save.coins || 0) + _inkCoins; if (rt.S) rt.S.coinsGain = (rt.S.coinsGain || 0) + _inkCoins;
    if (rt.persist) rt.persist();
    if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '+' + _inkCoins + ' 엽전', 'crit');
  }
  if (z.isBoss && rt.S) {
    rt.endBossSide(z);
    rt.endShrink(false);
    rt.clearOrbitSpirits();
    rt.S.vulnStacks = 0; rt.S.vulnT = 0; rt.renderVulnBadge();
    rt.codexBoss(rt.S.stage);
    if (rt.audio && rt.audio.setBossMode) rt.audio.setBossMode(false);
    rt.bossFx.triggerGroggyBreak(z.x, z.z);
    rt.haptic([30, 40, 65]);
    /* v283 [F4]: 보스 격파 Hades 시그니처 피니시 컷 (0.85s 게이트 + 0.09s 히트스톱 + 0.16x 슬로우 + 8.5도 줌 + VFX.LAB) */
    const finishDur = ((rt.qa && rt.qa.noDelay) || (rt.reducedMotion && rt.reducedMotion())) ? 0 : ((rt.CFG && rt.CFG.bossFinishDur) || 2.5);
    rt.S.bossFinishT = finishDur;
    rt.S.bossFinishMax = finishDur || 2.5;
    rt.S.bossFinishIsFinale = !!(rt.S.stage && (((rt.S.stage.id || 1) % 4) === 0));
    rt.S.bossFinishName = (rt.S.stage && rt.S.stage.bossName) || '귀물';
    if (finishDur > 0) {
      rt.S.hitstop = Math.max(rt.S.hitstop || 0, 0.09);
      rt.S.slowMul = rt.a11yShake() ? 0.42 : 0.16;
      rt.S.slowMulT = finishDur;
      if (!rt.a11yShake()) { rt.S.camZoomT = finishDur; rt.S.camZoomAmt = 8.5; if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('kill'); }
    }
    if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.35);
    if (rt.audio && rt.audio.bossFinish) rt.audio.bossFinish();
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnLightning({ x: z.x, y: 8.5, z: z.z }, { x: z.x, y: 0.2, z: z.z }, { color: 0xffd26a, core: 0xfffdf2, hold: 0.18, fade: 0.24, sparks: 24 });
      rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 4.6, colorHex: 0xff8a2c, coreHex: 0xfff4d0, ring: true, crater: true, sparkCount: 28, debrisCount: 22, smokeTint: 'soot', smokeCount: 10 });
      triggerGroundCrackHeat(z.x, z.z, 5.8, 0xffd26a);
    }
  } else rt.codexMon(z.type);
  /* 분열 정예: 죽으면 둘로 갈라진다. */
  /* v2.18 정예 사망 시 호위 혈석 해제 및 흑무 소멸 보너스 */
  if (rt.S && z.eliteAttr === 'ward' && rt.S.cursedWards) {
    for (let wi = 0; wi < rt.S.cursedWards.length; wi++) {
      if (rt.S.cursedWards[wi] && rt.S.cursedWards[wi].ownerId === z.id) rt.S.cursedWards[wi].alive = false;
    }
  }
  if (rt.S && z.eliteAttr === 'fog') {
    addCharge(25);
    rt.showJudge('먹안개 소멸 · 참 +25!');
  }
  if (rt.S && z.eliteAttr === 'split' && !z.splitDone) {
    z.splitDone = true;
    const baseA = Math.random() * Math.PI * 2;
    for (let i = 0; i < 2; i++) {
      const a = baseA + i * Math.PI;
      const ch = rt.spawnZombie({ x: z.x + Math.cos(a) * 1.35, z: z.z + Math.sin(a) * 1.35, type: 'imp' }) || (rt.S.zombies && rt.S.zombies[rt.S.zombies.length - 1]);
      if (ch) { ch.splitGroupId = z.id; ch.splitTwin = true; }
    }
    rt.showJudge('분열! 2.5초 내 동시 처치 시 참 +20');
    rt.telemetry.event('elite_attr', { attr: 'split', stage: rt.S.stageNo });
  }
  /* v2.28 분열체 동시(2.5초 내) 처치 파훼 보상 */
  if (rt.S && z.splitGroupId) {
    rt.S._splitKills = rt.S._splitKills || {};
    const nowT = rt.S.elapsed || 0;
    const prevT = rt.S._splitKills[z.splitGroupId];
    if (prevT != null && (nowT - prevT) <= 2.5) {
      delete rt.S._splitKills[z.splitGroupId];
      addCharge(20);
      rt.S.styleScore = (rt.S.styleScore || 0) + 250;
      rt.showJudge('분열 동시 파훼! 참 +20!');
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.7, r1: 4.5, colorHex: 0xd09aff, coreHex: 0xffe89c, dur: 0.38 });
      if (rt.audio && rt.audio.justParry) rt.audio.justParry();
    } else {
      rt.S._splitKills[z.splitGroupId] = nowT;
    }
  }
  if (rt.S && !z.isBoss) rt.goalOnKill(z);
  if (rt.S) {
    rt.S.kills = (rt.S.kills || 0) + 1;
    const kShape = (rec && (rec.type || rec.shape)) || (rt.S.lastDash && rt.S.lastDash.type) || null;
    if (kShape) { rt.S.shapeKills = rt.S.shapeKills || {}; rt.S.shapeKills[kShape] = (rt.S.shapeKills[kShape] || 0) + 1; }
    if (rec && rec.type === 'circle') rt.S.cleaveKills = (rt.S.cleaveKills || 0) + 1;
    if (rt.computeStyleKillPoints) {
      const kPts = rt.computeStyleKillPoints({
        multiN: (rec && rec._multiN) || 1,
        why: (rec && rec.type === 'circle') ? 'cleave' : ((rec && rec.why) || 'slash'),
        perfect: !!(rec && rec.perfect),
        groggy: !!(z.isBoss && z.state === 'groggy'),
        boss: !!z.isBoss
      });
      rt.S.styleScore = (rt.S.styleScore || 0) + kPts;
      const mCnt = (rec && rec._multiN) || 1;
      bumpLiveStyle(z.isBoss ? 48 : (z.elite ? 18 : (mCnt >= 3 ? 13 : (mCnt === 2 ? 9 : 6))));
      const scoreTag = mCnt >= 2 ? ('+' + kPts + ' ×' + mCnt + '관통') : ('+' + kPts);
      if (rt.spawnFloater && kPts >= 180) rt.spawnFloater(z.x, z.z + 0.35, scoreTag, 'score');
    }
  }
  if (rt.S && rt.S.spirits) rt.S.spirits.forEach(function (s) { if (s.target === z) s.target = null; });
  rt.assignSpiritTargets();
  z.marked = false;
  if (z.obj) startDying(z.obj);
  rt.fxinkStat.kills++;
  /* v364: 일반 잡몹 사망 drum 중복 제거 (타격음 + 원소/멀티킬 SFX로 명료화) */
  if (rec && rec.hits && rec.hits.some(function (h) { return h.id === z.id && h.why === 'slash'; })) {
    addStrokeHitstop(rec, resolveHitstopDuration({ isKill: true, isBoss: z.isBoss, isElite: z.elite, multiHitCount: rec._multiN || 1 }));
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: z.isBoss ? 3.2 : 1.75, colorHex: 0xffc048, coreHex: 0xfff8d8, flash: true, ring: !!(z.isBoss || z.elite), sparkCount: z.isBoss ? 22 : 12, sparkColor: 0xffd86b, sparkSpeed: 8.0, smokeCount: 3, smokeTint: 'soot' });
    }
  }
  const kd = rt.CFG.zombieTypes[z.type] || rt.CFG.zombieTypes.imp;
  /* §6.1 5장 안개 띠: 원이 가장 넓은 순간(안개가 옅음)의 처치를 별 3 대안석으로 센다. */
  if (!z.isBoss && rt.S && rt.S.terrain && rt.S.terrain.kind === 'fog' && (rt.S.terrain.ringMul || 1) > 1.06) rt.tcount('fogWide');
  /* The boss pays its own coin value; its xp does not matter, the run ends on its death. */
  grantKill(z.isBoss ? (rt.CFG.bossCoin || 20) : kd.coin);
  const st1XpMul = (rt.S && rt.S.stageNo === 1) ? 1.5 : 1.0;
  gainXp(rt.CFG.xpPerKill * kd.xp * (rt.CFG.xpScale || 1) * st1XpMul);
  /* 혼백구 100% + 20% 추가 드롭, 정예는 부적 상자 */
  rt.spawnItem({ type: 'xp', x: z.x, z: z.z });
  if (Math.random() < 0.2) rt.spawnItem({ type: dropType(), x: z.x + (Math.random() - 0.5) * 0.7, z: z.z + (Math.random() - 0.5) * 0.7 });
  if (z.elite) rt.spawnItem({ type: 'charm', x: z.x, z: z.z });
  /* 참 게이지 */
  if (!z.isBoss) addCharge(cause === 'cleave' ? rt.CFG.cleaveRefundPerKill : rt.CFG.cleaveGainKill);
  /* 사방 한기(寒氣): 얼어붙은 적이 죽으면 사방으로 얼음 검기 */
  if (rt.S.evo && rt.S.evo.frostNova && (z.frozen > 0 || z.slowT > 0) && !z.novaDone) {
    frostNovaAt(z, rec);
  }
  /* 만독 쇄도: 독이 오른 적의 죽음이 독폭발과 참 게이지로 이어진다. */
  if (rt.S.evo && rt.S.evo.poisonSpread && (z.poison || 0) > 0 && !z.manpoDone) {
    z.manpoDone = true;
    manpoBurst(z, rec);
  }
  /* 포위 웨이브 정리 보상 */
  if (rt.S) {
    const ix = (rt.S.waveIds || []).indexOf(z.id);
    if (ix >= 0) {
      rt.S.waveIds.splice(ix, 1);
      if (!rt.S.waveIds.length) { addCharge(rt.CFG.cleaveGainWave || 10); rt.showJudge('포위 격파!'); }
    }
  }
  rt.refreshSpirits();
}
function upLv(id) { return (rt.S && rt.S.upLv && rt.S.upLv[id]) || 0; }
const {
  wardInfo, activateWard, stepWard, absorbWardDamage,
  boltPeriod, stepBolt, stepBolts,
  queueEcho, stepEchoes, dropInkStep, stepInkSteps
} = createCombatSummons({
  rt, upLv, tintZombie, addCharge, hurtZombie, addShake,
  spawnArtFx, applyElement, makeSlash, applyPath, triggerGroundCrackHeat, autoBudget, blocksBossStatus,
  slowMulOf: function (z) { return slowMulOf(z); }
});

function slowMulOf(z) {
  if (!z || !(z.slowT > 0)) return 1;
  if (z.inkSlow) return 1 - z.inkSlow;
  return rt.CFG.iceSlowMul || 0.5;
}
function gainXp(n) {
  rt.S.xp += n;
  while (rt.S.xp >= rt.xpNeed(rt.S.level)) {
    rt.S.xp -= rt.xpNeed(rt.S.level);
    rt.S.level++;
    /* §5.1 혼령 상한은 2레벨마다 +1 — 장마다 시작값 차이를 오래 남긴다. */
    if (rt.S.level % 2 === 0) rt.S.spiritCap = Math.min(rt.CFG.spiritMax || 5, (rt.S.spiritCap || rt.CFG.spiritCapStart || 3) + 1);
    openLevelUp();
  }
}
const {
  applyUpgrade, cardNameOf, closeQuickCards, evoHints, evoMatInfo, openLevelUp,
  pickQuick, pickUpgrade, recommendedPick, tickQuick, upCardLevelText, upDesc
} = createUpgradeApplier({ $, rt, upLv, activateWard, boltPeriod, checkEvolutions, triggerAwakeningCutin });

/* 보스 돌진 예고(walk → telegraph → charge → stun) 상태기계. 이동을 직접 처리했으면 true.
   스테이지가 오르면 예고가 짧아지고 돌진이 빨라지며, 뒤로 갈수록 경직 뒤에 잔몹을 부른다. */
/** The stage's boss timings (seconds) and charge speed (m/s), with the shared defaults. */
function bossTiming() {
  const B = (rt.S && rt.S.stage && rt.S.stage.boss) || {};
  return {
    walkT: B.walk != null ? B.walk : 4.5,
    teleT: B.telegraph != null ? B.telegraph : 1.1,
    chargeSp: B.charge != null ? B.charge : 20,
    chargeT: B.chargeDur != null ? B.chargeDur : 0.45,
    stunT: B.stun != null ? B.stun : 1.2
  };
}
  return { absorbWardDamage, addCharge, addHitstop, afterimages, applyElement, applyPath, applyUpgrade, autoShare, boltPeriod, bossTiming, cardNameOf, castCleave, checkEvolutions, closeQuickCards, collectItem, cutBoss, destroySpirit, doParry, dropInkStep, evoHints, evoMatInfo, fireLanding, fireWave, frostLanding, gainXp, gapInfo, hurtZombie, incomingParryThreat, killZombie, magnetPull, makeBossSlash, makeSlash, openLevelUp, otherShape, pickQuick, pickUpgrade, preciseTarget, queueEcho, recommendedPick, slowMulOf, spawnEliteEvent, stepBolt, stepBolts, stepDying, stepEchoes, stepInkSteps, stepWard, tickQuick, tickStatuses, tintZombie, triggerGroundCrackHeat, upCardLevelText, upDesc, upLv, wardInfo };
}
