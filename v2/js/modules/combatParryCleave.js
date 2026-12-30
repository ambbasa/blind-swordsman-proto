import { resolveParryChainState } from './bossPoiseDuel.js?v=v702';
import { BOSS_COMBAT_P1, triggerBossZoomPunch, openLethalCounter } from './bossCombatP1.js?v=v702';
import { rewardStamina, canExecuteBoss, executeBossGroggy, executionCinematicActive } from './soulslikeCombat.js?v=v702';
/* v2/js/modules/combatParryCleave.js — 심안: 묵검 v444 패링(완벽 막기·칼집 반격) & 참(斬) 필살기 모듈 */

export function createCombatParryCleave(deps) {
  const {
    rt, upLv, codexB, bumpLiveStyle, addShake, addCamPunch, addHitstop, addCharge,
    triggerSafeImpactFrame, triggerHeroBlockPose, triggerGroundCrackHeat,
    hurtZombie, applyElement, makeSlash, spawnArtFx, schoolFreezeMul,
    frostNovaAt, manpoBurst, checkEvolutions, blocksBossStatus,
    bossTiming, addGoldEdge, addDirRecoil, findNearestZombie, isRegularMob, signatureInput,
    tintZombie, spreadElement, shatterZombie, explodeZombie
  } = deps;

function incomingParryThreat(maxWin) {
  if (!rt.S || !rt.S.hero) return null;
  const W = maxWin || ((rt.CFG.preciseWin || 0.2) + (rt.relicOn(rt.save, 'sheath') ? 0.06 : 0));
  const hx = rt.S.hero.x, hz = rt.S.hero.z;
  let best = null, bestT = W + 1e-6;
  (rt.S.zombies || []).forEach(function (z) {
    if (!z.alive || z.isBoss) return;
    const kd = rt.CFG.zombieTypes[z.type] || {};
    if ((z.dashPhase || 0) > 0) {
      const dSpd = kd.dashSpeed || 5.8;
      const d = Math.max(0, Math.hypot(hx - z.x, hz - z.z) - (z.r || 0.5) - 0.55);
      const t = d / dSpd;
      if (t <= W && t < bestT) { best = { kind: 'charger', z: z, t: t }; bestT = t; }
    }
    if (z.type === 'bomber' && (z.fuse || 0) > 0 && z.fuse <= W) {
      const d = Math.hypot(hx - z.x, hz - z.z);
      if (d <= (kd.blastR || 2.7) + 1.1 && z.fuse < bestT) { best = { kind: 'bomber', z: z, t: z.fuse }; bestT = z.fuse; }
    }
  });
  (rt.S.shots || []).forEach(function (sh) {
    if (sh.reflect || sh.isWave || (sh.bossShot && !sh.gold)) return;
    const t = timeToContact(hx - sh.x, hz - sh.z, sh.vx, sh.vz, (sh.r || rt.CFG.shotR || 0.42) + 0.55);
    if (t <= W && t < bestT) { best = { kind: 'shot', sh: sh, t: t }; bestT = t; }
  });
  const b = rt.S.boss;
  if (b && b.alive && b.state === 'charge' && !b.hidden) {
    const sp = bossTiming().chargeSp || 20;
    const t = timeToContact(hx - b.x, hz - b.z, (b.chargeDir?.x || 0) * sp, (b.chargeDir?.z || 0) * sp, (b.r || 1.1) + 0.7);
    if (t <= W && t < bestT) { best = { kind: 'boss', z: b, t: t }; bestT = t; }
  }
  /* v351 + v630 A4: 보스 근접·횡참(sweepTele)·내려찍기(slamTele) 타격 직전 패링 창 판정 */
  if (b && b.alive && !b.hidden) {
    if (b.state === 'melee' && b.melee && !b.melee.hit) {
      const rem = (b.melee.tell || 0.42) - (b.stateT || 0);
      const dM = Math.hypot(hx - b.x, hz - b.z);
      if (rem <= W + 0.06 && rem >= -0.04 && dM <= (b.melee.range || 5.8) + 0.8 && Math.max(0, rem) < bestT) {
        best = { kind: 'boss-melee', z: b, t: Math.max(0, rem) }; bestT = Math.max(0, rem);
      }
    } else if (b.state === 'sweepTele' && b.sweep) {
      const rem = (b.sweep.tele || 0.72) - (b.stateT || 0);
      const dS = Math.hypot(hx - b.x, hz - b.z);
      if (rem <= W + 0.08 && rem >= -0.04 && dS <= (b.sweep.range || 5.8) + 0.9 && Math.max(0, rem) < bestT) {
        best = { kind: 'boss-sweep', z: b, t: Math.max(0, rem) }; bestT = Math.max(0, rem);
      }
    } else if (b.state === 'slamTele' && b.slam) {
      const rem = (b.slam.tele || 0.8) - (b.stateT || 0);
      const dL = Math.hypot(hx - b.slam.x, hz - b.slam.z);
      const slamR = ((rt.bossPat && rt.bossPat().slam && rt.bossPat().slam.r) || 3.6) + 1.1;
      if (rem <= W + 0.08 && rem >= -0.04 && dL <= slamR && Math.max(0, rem) < bestT) {
        best = { kind: 'boss-slam', z: b, t: Math.max(0, rem) }; bestT = Math.max(0, rem);
      }
    }
  }
  return best;
}
function preciseTarget() {
  if (!rt.S || !rt.S.hero) return null;
  const W = (rt.CFG.preciseWin || 0.2) + (rt.relicOn(rt.save, 'sheath') ? 0.06 : 0);
  return incomingParryThreat(W);
}
// Earliest intersection with the hero's collision circle, not just distance / speed.
function timeToContact(dx, dz, vx, vz, radius) {
  const outside = dx * dx + dz * dz - radius * radius;
  if (outside <= 0) return 0;
  const closing = dx * vx + dz * vz;
  const speedSq = vx * vx + vz * vz;
  const discriminant = closing * closing - speedSq * outside;
  if (!(closing > 0) || discriminant < 0) return Infinity;
  return outside / (closing + Math.sqrt(discriminant));
}
function preciseParry(prec, rec) {
  if (!rt.S || !prec) return rec;
  const awaken = upLv('parry');
  const isJust = (prec.t || 0) <= (rt.CFG.justParryWin || 0.18);
  const mul = (rt.CFG.preciseDmgMul || 2) * (isJust ? 1.35 : 1);
  const dmg = ((rt.CFG.parryDmg || 5) + (rt.CFG.parryAwakenDmg || 4) * awaken) * mul * (1 + (codexB().parryDmgAdd || 0));
  const _pBoss = prec.z && prec.z.isBoss ? prec.z : null;
  const _inBossCombo = !!(_pBoss && (_pBoss.soulCombo || _pBoss.soulNext || (_pBoss.soulBeat || 0) > 0));
  const _nowElP = rt.S.elapsed || 0;
  const _chainState = resolveParryChainState(rt.S, _nowElP);
  const _chainMul = _chainState.poiseMul;
  rt.S.parryCd = _inBossCombo ? 0 : (rt.CFG.parryCd || 0.45);
  rt.S.iframe = Math.max(rt.S.iframe || 0, isJust ? 0.55 : 0.45);
  rt.S.hitIframe = Math.max(rt.S.hitIframe || 0, isJust ? 0.55 : 0.42);
  rt.S.parryFlash = isJust ? 0.32 : 0.25;
  rt.S.parryHits = [];
  rt.S.parryOkN = (rt.S.parryOkN || 0) + 1;
  rewardStamina(rt.S, _chainState.staminaRefund);
  if (rt.bumpDaily) rt.bumpDaily('q_parry', 1);
  if (isJust) {
    rt.S.justParryN = (rt.S.justParryN || 0) + 1;
    if (_pBoss && rt.S.parryChain >= 2 && rt.S.hp > 0 && _nowElP - (rt.S._lastParryHealT || -9) >= 2.2) {
      rt.S._lastParryHealT = _nowElP;
      const mHpP = rt.maxHp ? rt.maxHp() : (rt.S.maxHp || 150);
      rt.S.hp = Math.min(mHpP, rt.S.hp + Math.round(mHpP * 0.05));
    }
    if ((rt.S.vulnStacks || 0) > 0) {
      rt.S.vulnStacks = Math.max(0, rt.S.vulnStacks - 1);
      if (rt.S.vulnStacks <= 0) rt.S.vulnT = 0;
      if (rt.renderVulnBadge) rt.renderVulnBadge();
    }
  }
  addShake(isJust ? 0.62 : 0.5);
  addCamPunch(isJust ? 3.8 : 2.2);
  addGoldEdge(isJust ? 0.24 : 0.12);
  const _ptgt = prec.z || prec.sh || rt.S.boss;
  if (_ptgt && rt.S.hero) addDirRecoil(rt.S.hero.x - _ptgt.x, rt.S.hero.z - _ptgt.z, isJust ? 0.32 : 0.20, isJust ? 0.15 : 0.12);
  addHitstop((prec.kind === 'boss' || prec.kind === 'boss-melee') ? BOSS_COMBAT_P1.hitstopParry : (isJust ? 0.11 : 0.08));
  if (prec.kind === 'boss' || prec.kind === 'boss-melee') triggerBossZoomPunch(rt.S, BOSS_COMBAT_P1.zoomPunchJust, !!(rt.reducedMotion && rt.reducedMotion()));
  rt.addSlow(isJust ? 0.24 : (rt.CFG.preciseSlow || 0.2), isJust ? 0.30 : 0.35);
  addCharge(isJust ? ((rt.CFG.preciseCharge || 6) + 9) : ((rt.CFG.preciseCharge || 6) + 4));
  rt.S.parryRiposteT = Math.max(rt.S.parryRiposteT || 0, _chainState.riposteDur);
  bumpLiveStyle(isJust ? 26 : 16);
  if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, (rt.S.parryChain >= 2 ? ('연쇄 패링 ×' + rt.S.parryChain + '!') : (isJust ? '완벽 패링!' : '패링!')), 'crit');
  rt.haptic(isJust ? [24, 18, 42] : [16, 26, 32]);
  triggerHeroBlockPose();
  if (rec) rec.parry = { precise: prec.kind, just: isJust, t: +(prec.t || 0).toFixed(3), dmg: dmg };
  rt.telemetry.event('parry', { target: prec.kind, errMs: Math.round((prec.t || 0) * 1000), result: isJust ? 'just' : 'precise' });
  if (isJust && rt.audio && rt.audio.justParry) rt.audio.justParry();
  else if (rt.audio && rt.audio.parry) rt.audio.parry();
  if (isJust && (!rt.a11yShake() && !rt.reducedMotion())) {
    rt.S.justParryInvertT = 0.14;
    triggerSafeImpactFrame(0.085);
  }
  if (rt.three && rt.three.vfx3d && rt.S.hero) {
    let px = rt.S.hero.x, pz = rt.S.hero.z;
    if (_ptgt && _ptgt.x != null && _ptgt.z != null) {
      const pdx = _ptgt.x - px, pdz = _ptgt.z - pz, pd = Math.hypot(pdx, pdz);
      if (pd > 1e-4) { px += pdx / pd * 0.55; pz += pdz / pd * 0.55; }
    }
    rt.three.vfx3d.spawnParryClash(px, pz, { isJust, scale: 0.42 });
    if (_chainState.chain >= 2 && rt.three.vfx3d.spawnShockRing) {
      rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, {
        r0: 0.45,
        r1: _chainState.shockRadius,
        colorHex: _chainState.chain >= 3 ? 0xffd86b : 0x7ef5d4,
        dur: 0.36
      });
    }
  }
  openLethalCounter(rt, prec.z || (prec.kind === 'boss' ? rt.S.boss : null));
  const _hpGrp = rt.three && (rt.three.heroSpr || rt.three.hero);
  if (_hpGrp && _hpGrp.userData) _hpGrp.userData._heroCineReq = _chainState.chain >= 2 ? 'parryChainFinisher' : 'parryDeflect';
  if (rt.S && !(rt.a11yShake && rt.a11yShake()) && !(rt.reducedMotion && rt.reducedMotion())) { rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 0.24); rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, 3.2); rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, 2.8)); }
  if (rt.S && rt.S.boss && rt.S.boss.alive && rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('parry');
  if (prec.kind === 'charger' && prec.z && prec.z.alive) {
    const z = prec.z;
    z.dashPhase = 0; z.windT = 0; z.dashCd = (rt.CFG.zombieTypes.charger || {}).dashCd || 3.4;
    z.stun = Math.max(z.stun || 0, rt.CFG.preciseStun || 0.6);
    const d = rt.dist(z, rt.S.hero) || 1;
    z.x += (z.x - rt.S.hero.x) / d * 1.6; z.z += (z.z - rt.S.hero.z) / d * 1.6;
    if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
    hurtZombie(z, dmg, 'parry', rec);
    if (rec && rec.hits) rec.hits.push({ id: z.id, dmg: dmg, hp: z.hp, why: 'parry' });
  } else if (prec.kind === 'shot' && prec.sh) {
    const sh = prec.sh;
    sh.reflect = true; sh.t = 0;
    if (!sh.gold) {
      const src = findNearestZombie(sh, (z) => z.alive && z.type === 'thrower');
      if (src) { sh.backTo = src; sh.vx = 0; sh.vz = 0; } else { sh.reflect = false; sh.t = (sh.life || 4) + 1; if (sh.mesh) { rt.releaseShotMesh(sh.mesh); sh.mesh = null; } }
    }
    if (sh.mesh && sh.gold) sh.mesh.material = rt.goldShotMaterial();
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnParryClash(sh.x, sh.z, { isJust: false, scale: 0.72 });
  } else if (prec.kind === 'bomber' && prec.z && prec.z.alive) {
    /* v360: 귀불 자폭 패링 시 가장 가까운 적 무리 쪽으로 튕겨 날려 연쇄 자폭 */
    const z = prec.z;
    z.fuse = 0;
    const tgt = findNearestZombie(z, (o) => o.alive && o !== z && !o.isClone);
    if (tgt) {
      const da = Math.atan2(tgt.z - z.z, tgt.x - z.x);
      const jumpD = Math.min(4.8, Math.max(1.8, rt.dist(z, tgt)));
      z.x += Math.cos(da) * jumpD;
      z.z += Math.sin(da) * jumpD;
      if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
    }
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.8, colorHex: 0xff6a28, coreHex: 0xffe8a0, ring: true, crater: true, sparkCount: 14, debrisCount: 10, smokeTint: 'soot', smokeCount: 5 });
    }
    const blastDmg = Math.max(36, Math.round(dmg * 1.4));
    (rt.S.zombies || []).forEach(function (o) {
      if (!o || !o.alive || o === z || o.isClone) return;
      if (rt.dist(o, z) <= 4.4 + (o.r || 0.5)) {
        hurtZombie(o, blastDmg, 'fire-impact', rec);
        if (o.alive) { o.burn = Math.max(o.burn || 0, 2.5); tintZombie(o); }
      }
    });
    hurtZombie(z, Math.max(dmg * 2, z.hp + 1), 'parry', rec);
  } else if (prec.kind === 'boss' && prec.z && prec.z.alive) {
    const b = prec.z;
    b.openUntil=rt.S.elapsed+1.8+(b.chilled ? .4 : 0); b.chilled=false;
    b.state = 'stun'; b.stateT = 0;
    b.pat = b.pat || null;
    const sheathAdd = rt.relicOn(rt.save, 'sheath') ? 0.8 : 0;
    rt.bossPoise(b, ((isJust ? 2.5 : 1.5) + sheathAdd) * _chainMul);
  } else if ((prec.kind === 'boss-melee' || prec.kind === 'boss-sweep' || prec.kind === 'boss-slam') && prec.z && prec.z.alive) {
    const b = prec.z;
    if (prec.kind === 'boss-melee' && b.melee) b.melee.hit = true;
    if (prec.kind === 'boss-sweep') { b.sweep = null; b.state = b.soulNext ? 'walk' : 'stun'; b.stateT = 0; b.stunT = 0.55; }
    if (prec.kind === 'boss-slam') { b.slam = null; b.leapY = 0; b.state = b.soulNext ? 'walk' : 'stun'; b.stateT = 0; b.stunT = 0.65; }
    b.flinchT = Math.max(b.flinchT || 0, 0.28);
    const sheathAdd = rt.relicOn(rt.save, 'sheath') ? 0.6 : 0;
    rt.bossPoise(b, ((isJust ? 1.9 : 1.3) + sheathAdd) * _chainMul);
    hurtZombie(b, Math.round(dmg * 0.65), 'parry', rec);
    if (rt.three && rt.three.vfx3d && rt.S.parryChain >= 2) rt.three.vfx3d.spawnSparks(b.x, b.z, 10 + rt.S.parryChain * 4, { color: 0xffe488, speed: 8.5 + rt.S.parryChain });
  }
  /* §5.3 칼집 반격: 정확한 패링 성공 시 가장 가까운 혼령으로 자동 일섬 1회. */
  if (isJust && upLv('counter') > 0) sheathCounter();
  /* §5.4 귀검(歸劍): 정확한 패링 시 보스에게 추가 절단 피해 + 강인도 타격 + 금빛 검기 */
  if (rt.S.evo && rt.S.evo.gwigeom && prec.kind === 'boss' && rt.S.boss && rt.S.boss.alive) {
    const gDmg = rt.dashDmg() * 0.85;
    hurtZombie(rt.S.boss, gDmg, 'gwigeom', rec);
    rt.bossPoise(rt.S.boss, 1.0);
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(rt.S.boss.x, rt.S.boss.z, 16, { color: 0xffd26a, speed: 7.5 });
    rt.inkFx.burst(rt.S.boss.x, rt.S.boss.z, rt.FX_COLORS.gold, { r1: 38, n: 8, dur: 0.36 });
  }
  const pb = prec.z;
  if ((prec.kind === 'boss' || prec.kind === 'boss-melee' || prec.kind === 'boss-sweep' || prec.kind === 'boss-slam') && pb && pb.alive && pb.state !== 'groggy' && pb.obj && pb.obj.userData) {
    pb.obj.userData._cineMotReq = 'parryRecoil';
  }
  rt.showJudge('패링!');
  rt.triggerSightWave();
  return rec;
}
/* 칼집 반격: 가장 가까운 혼령의 무늬로 그 혼령을 바로 벤다. */
function sheathCounter() {
  if (!rt.S || rt.S.dash || (rt.S.dashQueue && rt.S.dashQueue.length)) return null;
  const ms = rt.livingMarks().filter(function (s) { return s.target && s.target.alive; });
  if (!ms.length) return null;
  ms.sort(function (a, b) { return rt.dist(a.target, rt.S.hero) - rt.dist(b.target, rt.S.hero); });
  const s = ms[0];
  const shape = rt.spiritShape(s);
  if (!shape) return null;
  const cLv = upLv('counter');
  rt.S.comboGrace = Math.max(rt.S.comboGrace || 0, 0.1);
  if (cLv >= 2) addCharge(6);
  rt.stampSkill('counter', rt.S.hero.x, rt.S.hero.z);
  return rt.beginDash(shape, { dir: null, dmgMul: cLv >= 2 ? 1.5 : 1 });
}
function doParry(rec) {
  if (!rt.S || !rt.S.playing || rt.S.paused) return rec || null;
  /* §8.1 튜토리얼 3단계: 제자리 탭을 해 냈다(피해 없이 넉백만). */
  if (rt.S.tutorial && rt.S.tutorial.on && rt.S.tutorial.tapSpawned) { rt.S.tutorial.tapDone = true; if (rt.onTutEvent) rt.onTutEvent('parry'); }
  const r = rec || { type: 'tap', targets: [], hits: [] };
  r.type = 'tap';
  r.targets = r.targets || [];
  r.hits = r.hits || [];
  if (executionCinematicActive(rt.S)) { r.parry = { executionLock: true }; return r; }
  if (canExecuteBoss(rt.S, rt.S.boss)) { r.parry = { execution: executeBossGroggy(rt, rt.S.boss, { killZombie: rt.killZombie }) }; return r; }
  /* v1.02 세키로식 3연속 리듬 패링 탭 판정 (쿨다운 무관 최우선) */
  const trial = rt.S.boss?.trial;
  if (signatureInput(trial, 'tap')) { r.parry = { sheath: !trial.outcome }; return r; }
  if (trial?.kind === 'feint') {
    if (trial.result == null) trial.result = trial.beat === 1;
    r.parry = { feint: trial.result };
    return r;
  }
  const rRes = rt.rhythmTap();
  if (rRes) { r.parry = rRes; return r; }
  /* 기모으기 중의 탭은 게이지 판정이 먼저다(쿨다운과 무관). */
  const kt = rt.kiaiTap();
  if (kt) { r.parry = kt; return r; }
  if ((rt.S.parryCd || 0) > 0) {
    const buf = rt.S.parryCd <= 0.14;
    if (buf) rt.S.parryBufT = 0.16;
    r.parry = { hits: 0, cooling: true, buffered: buf };
    return r;
  }
  /* v0.31 §3.5 정확한 패링: 적의 공격이 닿기 0.2초 안의 탭 — 피해 2배·참 +10·0.2초 느린 화면. */
  const prec = preciseTarget();
  if (prec) { preciseParry(prec, r); return r; }
  /* v0.23 칼집 각성: 패링이 충격파(반경·피해)와 참 게이지로 자란다. */
  const awaken = upLv('parry');
  const R = (rt.CFG.parryR || 2.4) + (rt.CFG.parryAwakenR || 0.45) * awaken;
  const hits = [];
  const refl = rt.reflectGoldShots(R);
  if (refl) {
    rt.S.goldReflectN = (rt.S.goldReflectN || 0) + refl;
    rt.S.deflectN = (rt.S.deflectN || 0) + refl;
    rt.S.parryRiposteT = 4.0;
    addCharge(8 * refl);
    addCamPunch(3.4);
    if (rt.audio && rt.audio.deflect) rt.audio.deflect();
    if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '패링 반사! 일섬 ×1.65', 'crit');
    rt.tcount('goldReflect', refl);
    rt.telemetry.event('reflect', { gold: refl, n: rt.S.goldReflectN });
  }
  rt.S.zombies.forEach(function (z) {
    if (!isRegularMob(z)) return;
    const d = rt.dist(z, rt.S.hero);
    const rushBonusR = (z.eliteAttr === 'rush' && (z.rushState === 'tele' || z.rushState === 'charge')) ? 1.8 : 0;
    if (d > R + (z.r || 0.55) + rushBonusR) return;
    hits.push(z.id);
    if (rushBonusR > 0) {
      z.rushState = 'idle'; z.rushCd = 3.8; z.rushT = 0;
      z.stun = Math.max(z.stun || 0, 2.0);
      addCharge(8);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 14, { color: 0xffd86b, speed: 6.5 });
    }
    hurtZombie(z, (rt.CFG.parryDmg || 5) + (rt.CFG.parryAwakenDmg || 4) * awaken, 'parry', r);
    if (z.alive) {
      const ux = d < 1e-3 ? 1 : (z.x - rt.S.hero.x) / d;
      const uz = d < 1e-3 ? 0 : (z.z - rt.S.hero.z) / d;
      const push = rt.CFG.parryPush || 1.6;
      z.x += ux * push; z.z += uz * push;
      z.stun = Math.max(z.stun || 0, (rt.CFG.parryStun || 0.35) + (rt.CFG.parryAwakenStun || 0.12) * awaken);
      if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
    }
  });
  r.parry = { hits: hits.length, reflected: refl };
  rt.telemetry.event('parry', { target: 'parry', hits: hits.length, reflected: refl, result: (hits.length || refl) ? 'hit' : 'miss' });
  triggerHeroBlockPose();
  if (hits.length || refl) {
    rt.S.parryCd = rt.CFG.parryCd || 0.45;
    rt.S.iframe = Math.max(rt.S.iframe || 0, rt.CFG.parryIframe || 0.2);
    rt.S.parryFlash = 0.12;
    rt.S.parryHits = hits;
    rt.S.parryOkN = (rt.S.parryOkN || 0) + 1;
    rt.haptic([16, 26, 32]);
    addShake(0.35);
    if (rt.audio) rt.audio.parry();
    addHitstop(rt.CFG.parryHitstop || 0.05);
    if (awaken > 0) {
      addCharge((rt.CFG.parryAwakenCharge || 7) * awaken);
      if (rt.three && rt.three.vfx3d && rt.S.hero) rt.three.vfx3d.spawnParryClash(rt.S.hero.x, rt.S.hero.z, { isJust: false, scale: 0.85 });
      addShake(0.45);
    }
    rt.showJudge('패링!');
    rt.triggerSightWave();
  } else {
    rt.S.parryCd = rt.CFG.parryFailCd || 0.2;
    rt.S.parryHits = [];
    if (rt.audio && rt.audio.whiff) rt.audio.whiff();
  }
  return r;
}

/* O 한 붓 = 참(斬): 게이지 100에서 반경 12m 전멸급 배기. */
function castCleave(rec) {
  if (!rt.S || !rt.S.playing || rt.S.paused) return rec || null;
  const max = rt.CFG.cleaveCharge || 100;
  rec = rec || { type: 'circle', targets: [], hits: [] };
  rec.type = 'circle';
  rec.hits = rec.hits || [];
  rec.targets = rec.targets || [];
  if ((rt.S.cleaveCd || 0) > 0) {
    rt.toast('참 재정비 중 — ' + rt.S.cleaveCd.toFixed(1) + '초');
    rec.cleave = false;
    return rec;
  }
  if ((rt.S.charge || 0) < max) {
    rt.toast('참의 기운이 모자랍니다 — ' + Math.floor(rt.S.charge || 0) + '/' + max);
    rec.cleave = false;
    return rec;
  }
  rt.S.charge = 0;
  rt.S.cleaveUsedN = (rt.S.cleaveUsedN || 0) + 1;
  if (rt.bumpDaily) rt.bumpDaily('q_cleave', 1);
  const _swCdSub = (rt.swordFx && rt.save && rt.swordFx(rt.save).cleaveCdSub) || 0;
  rt.S.cleaveCd = Math.max(4.5, (rt.CFG.cleaveCd || 8.0) - _swCdSub);
  rt.S.cleaveCount = (rt.S.cleaveCount || 0) + 1;
  rt.S.cleaveFx = 0.6;
  if (rt.S.tutorial && rt.S.tutorial.on && rt.onTutEvent) rt.onTutEvent('cleave');
  rt.S.cleaveCutT = 0.26;
  rt.S.cleaveCutAngle = ((rt.S.cleaveCount % 2) === 0 ? 0.32 : -0.34);
  addCamPunch(4.8);
  triggerSafeImpactFrame(0.08);
  if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.35);
  const R = rt.CFG.cleaveR || 12;
  const _swCleaveMul = (rt.swordFx && rt.save && rt.swordFx(rt.save).cleaveMul) || 0;
  const dmg = rt.dashDmg() * (rt.CFG.cleaveDmgMul || 3) * (1 + _swCleaveMul);
  const hitIds = [];
  const iceCleave = !!rt.S.evo.iceCleave;
  for (let _ci = 0, _clen = rt.S.zombies.length; _ci < _clen; _ci++) {
    const z = rt.S.zombies[_ci];
    if (!z || !z.alive) continue;
    if (rt.dist(z, rt.S.hero) > R + (z.r || 0.5)) continue;
    hitIds.push(z.id);
    if (z.isBoss) { hurtZombie(z, dmg, 'cleave', rec); continue; }
    const wasFrozen = z.frozen > 0;
    const wasPoison = z.poison > 0;
    hurtZombie(z, dmg, 'cleave', rec);
    if (!z.alive) { if (wasPoison) spreadElement(z, 'poison', rec); continue; }
    if (wasFrozen) shatterZombie(z, rec);
    else if (wasPoison) explodeZombie(z, rec);
    if (z.alive && iceCleave) { z.frozen = Math.max(z.frozen || 0, rt.CFG.iceDur || 2.5); tintZombie(z); }
  }
  rec.cleaveHits = hitIds;
  rec.targets = hitIds;
  if (rt.three && rt.three.chunks) rt.three.chunks.jarsNear(rt.S.hero.x, rt.S.hero.z, R).forEach(rt.breakJar);
  addShake(0.9);
  rt.S.slowT = Math.max(rt.S.slowT || 0, 0.35);
  addHitstop(0.12);
  if (rt.audio) { rt.audio.explode(); rt.audio.bell(0, 'bolt'); }
  const _clCol = iceCleave ? 0xb8f0ff : 0x7fe4ff;
  if (rt.three && rt.three.lights && rt.S.hero) rt.three.lights.burst(rt.S.hero.x, 2.2, rt.S.hero.z, { color: _clCol, intensity: 10.0, duration: 0.36, distance: 20 });
  if (rt.three && rt.three.vfx3d && rt.S.hero) {
    rt.three.vfx3d.spawnCleaveNova(rt.S.hero.x, rt.S.hero.z, { radius: R, ice: iceCleave });
  }
  rt.renderHud();
  return rec;
}

/* 포위 웨이브: 8방향 균등 배치 + 안개 수축 + 북 3연타. */

  return {
    incomingParryThreat, preciseTarget, preciseParry, sheathCounter, doParry, castCleave
  };
}
