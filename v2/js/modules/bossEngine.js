import { createCombatJuice } from './combatJuice.js?v=v703';
import { advanceTrial } from './actTrials.js?v=v703';
import { tickSignature } from './signatureRites.js?v=v703';
import { createBossGimmickStep } from './bossGimmickStep.js?v=v703';
import { isDungeonGimmickId, getDungeonBossPatList, startDungeonGimmick, stepDungeonGimmick, breakDungeonGimmick } from './dungeonBossGimmicks.js?v=v703';
import { resolveSignatureTap, resolveSignatureDash } from './bossAnswerRules.js?v=v703';
import { rewardStamina } from './soulslikeCombat.js?v=v703';
import { isPhase3UltId, startPhase3Ult, stepPhase3Ult } from './bossPhase3Patterns.js?v=v703';
import { stepBossGlide } from './bossMotionFix.js?v=v703'; import { stepBossAttackStep } from './bossAttackStep.js?v=v703';
import { createBossOverlay } from './bossOverlay.js?v=v703';
import { createBossProjectiles } from './bossProjectiles.js?v=v703';
import { createBossMetaHelper } from './bossMetaHelper.js?v=v703';
import { createEnemySpecials } from './enemySpecials.js?v=v703';
import { createBossTotemReflect } from './bossTotemReflect.js?v=v703';
import { createBossPhaseRites } from './bossPhaseRites.js?v=v703';
import { getBossRangedProfile, stepBossKite } from './yukaSteering.js?v=v703';
import { isHunterPilot, applyHunterWindup, startHunterCombo, hunterAttackEnded, stepHunterSoul, hunterChargeTelegraphDur, syncHunterSoulAnim, stepHunterPresence, spawnHunterSlamCrack, HUNTER_COMBOS } from './bossSoulslikeA.js?v=v703';
import { selectSoulslikeBossPattern, stepExecutionMarker, clearExecutionMarker, triggerBossBackstep, stepExecutionCinematic, executionRealDt } from './soulslikeCombat.js?v=v703'; import { resolveParryChainState, triggerBossPunishWindow, maybeHintFirstBossParry } from './bossPoiseDuel.js?v=v703'; import { stepElixirPunish } from './bossElixirPunish.js?v=v703'; import { emitMeleeWeaponGlint, emitMeleeWeaponSlash, tryBranchMeleeFollowup, stepBossBladeTrail, emitParryClashAtBlade } from './bossComboBranch.js?v=v703'; import { isDokkaebiBoss, resolveDokkaebiMoveKey, sampleDokkaebiTaeState, resolveDokkaebiKanaboSegment, sweepKanaboHitbox } from './dokkaebiAttackTae.js?v=v703';
/* v2/js/modules/bossEngine.js — 심안: 묵검 v1.26 보스 AI · 19종 패턴/기믹 엔진 */
export function createBossEngine(rt) {
function endGroggyTimeout(z) {
  clearExecutionMarker(rt, z); z.state = 'walk'; z.stateT = 0; z.groggyDur = 0;
  z.poise = Math.max(1, Math.round((z.poiseMax || 6) * 0.55)); /* v647: 인살 없이 끝나면 자세 55% 회복 */
  z._groggyCombo = 0; z._execReadyAnnounced = false;
  if (rt.S && rt.S.flurryTime) rt.S.flurryTime.active = false;
}
  const $ = rt.$;
  const { playAudio, addShake, addDirRecoil, addDirCamPunch, addGoldEdge, addCamPunch, triggerSafeImpactFrame, removeSceneObj, detachSceneObj } = createCombatJuice(rt);
function stepBoss(z, dt) {
  if (!z || !z.alive || !rt.S) return false;
  z._closingForMelee = false;
  /* 시그니처·3국면 진행 중에는 각 패턴 스텝이 글라이드를 진행한다(직접 호출 테스트 포함) */
  if (z._glide && z.state !== 'dungeonGimmick' && z.state !== 'phase3Ult') stepBossGlide(rt, z, dt);
  if ((z.slowT || 0) > 0) dt *= 0.72;
  const B = (rt.S.stage && rt.S.stage.boss) || {};
  const bt = rt.bossTiming();
  const walkT = bt.walkT, teleT = bt.teleT, chargeSp = bt.chargeSp, chargeT = bt.chargeT, stunT = bt.stunT;
  z.state = z.state || 'walk';
  z.stateT = (z.stateT || 0) + dt; stepBossAttackStep(rt, z); /* v657 Atom 3: 평타 전진 스텝 */
  if (z._elixirPunish) stepElixirPunish(rt, z, dt);
  z.combatT = (z.combatT || 0) + dt;
  const _wantEnr = z.combatT >= 65 ? Math.min(5, 1 + Math.floor((z.combatT - 65) / 12)) : 0;
  if (_wantEnr > (z.enrageStacks || 0)) {
    z.enrageStacks = _wantEnr;
    /* v631 B9: 텍스트 경고 대신 진홍 오라 폭주 + 저음 북 + 보스 발광 강화 */
    const _m3 = z.obj && z.obj.userData && z.obj.userData.m3d;
    if (_m3) { _m3.enrageStacks = _wantEnr; if (_m3.glb) _m3.glb.enrageStacks = _wantEnr; }
    z.enrageAuraT = 2.2;
    if (rt.audio) { if (rt.audio.enrageDrum) rt.audio.enrageDrum(_wantEnr); else if (rt.audio.drum) rt.audio.drum(); }
    const _v3e = rt.three && rt.three.vfx3d;
    if (_v3e) {
      _v3e.spawnSwirl(z.x, z.z, { r0: 6.2, r1: 1.0, accentHex: 0xc4141f, dur: 1.2 });
      _v3e.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 5.6, colorHex: 0xd4182a, coreHex: 0xff6a5a, dur: 0.7 });
      if (_v3e.spawnSparks) _v3e.spawnSparks(z.x, z.z, 18, { y: 1.2, color: 0xff2a30, speed: 3.2 });
    }
    if (rt.three && rt.three.lights) rt.three.lights.burst(z.x, 2.0, z.z, { color: 0xd4182a, intensity: 7.5, duration: 0.9, distance: 22 });
    if (rt.S && !rt.a11yShake()) rt.S.shake = Math.max(rt.S.shake || 0, 0.42);
  }
  // The run clock pauses during the seal; its timeout must use the boss clock.
  if (z.state === 'seal' || z.state === 'sealing') return stepBossPat(z, dt);
  if (z.finaleRetryAt != null && !z.finaleCleared && !z.trial && !z.inkRite && rt.S.elapsed >= z.finaleRetryAt) {
    z.finaleRetryAt = null;
    startFinaleTrial(z);
  }
  const signature = z.trial?.props ? z.trial : z.signature;
  if (signature) {
    const beat = signature.beat;
    const pulse = signature.pulse;
    const outcome = tickSignature(signature, z, rt.S.hero, dt, rt.clampPointToArena);
    if (beat !== signature.beat) {
      if (signature.kind === 'sheath' && signature.beat === 3) signature.releaseAt = rt.now();
      if (signature.beat === 1) playAudio('gong'); else playAudio('bell', 0, 'bolt');
    }
    if (signature.kind === 'lamps' && beat === 1 && (signature.beat === 2 || outcome)) {
      rt.three?.vfx3d?.spawnImpactBurst?.(signature.target.x, signature.target.z, { radius: 2.4, colorHex: 0xbc91d2, flash: false, debrisCount: 4, smokeTint: 'soot', smokeCount: 4, sparkCount: 8, markMode: 'stain' });
    }
    if (signature.kind === 'sheath' && beat === 0 && signature.beat === 1) {
      rt.three?.vfx3d?.spawnSparks?.(rt.S.hero.x, rt.S.hero.z, 12, {color:0xffc85a,speed:3});
    }
    if (signature.kind === 'pearls' && signature.tracking && (signature.pulse < pulse || outcome === 'hit')) {
      const p = signature.lastPulse || signature.target;
      rt.three?.vfx3d?.spawnShockRing?.(p.x, p.z, { r0: 0.2, r1: 1.65, colorHex: 0x85d8db, dur: 0.42 });
    }
    if (!outcome) return true;
    if (signature.kind === 'shoulder') {
      z._strikeFxT = 0.34; z._strikeAnim = 'sweep';
      const a = signature.angle + signature.side * Math.PI / 2;
      rt.three?.vfx3d?.spawnSlashRibbon?.({ x: z.x, z: z.z }, { x: z.x + 5 * Math.cos(a), z: z.z + 5 * Math.sin(a) }, { isBoss: true, width: 1.9, dur: 0.32 });
    }
    if (signature.kind === 'bell' && outcome === 'clear') {
      rt.three?.vfx3d?.spawnSparks(z.x, z.z, 14, {color: 0xffbd54, speed: 4});
      z._strikeAnim = 'groggy'; z._strikeFxT = 3;
    }
    const required = signature === z.trial;
    z.trial = null; z.signature = null; z.state = 'walk'; z.stateT = 0;
    if (outcome === 'clear') {
      if (signature.kind === 'pearls') z.pearlsReturned = true;
      else if (required) z.finaleCleared = true;
      if (required && signature.kind === 'pearls' && z.phase === 3) z.finaleRetryAt = rt.S.elapsed + 1 + signature.marks;
      const opening = signature.kind === 'pearls' ? 1 + signature.marks : 3;
      z.openUntil = rt.S.elapsed + opening;
      triggerBossPunishWindow(rt, z, opening);
      rt.addCharge(15); playAudio('gong');
      rt.three?.vfx3d?.spawnSwirl(z.x, z.z, { r0: 1.2, r1: 5, accentHex: 0xffcc62, dur: 0.55 });
      rt.showJudge('파훼!');
    } else {
      if (outcome === 'hit') {
        heroHurtForce(32, signature.failureHint || signature.name + ' 피격');
      }
      if (required && z.hp <= z.maxHp * 0.10 + 0.001) z.finaleRetryAt = rt.S.elapsed + 2.5;
    }
    rt.telemetry.event('boss_signature', {stage: rt.S.stageNo, kind: signature.kind, outcome});
    return true;
  }
  if (z.trial) {
    const t = z.trial;
    let result = t.result;
    if (result == null && z.stateT >= t.duration) {
      if (t.kind === 'hunt') {
        const dx = Math.cos(t.angle) * rt.arenaR(), dz = Math.sin(t.angle) * rt.arenaR();
        rt.makeBossSlash({ x: t.origin.x - dx, z: t.origin.z - dz },
          { x: t.origin.x + dx, z: t.origin.z + dz }, { width: t.width * 2, height: 0.45 });
      }
      result = advanceTrial(t, rt.S.hero);
      if (result == null) {
        z.stateT = 0;
        playAudio('bell', 0, 'bolt');
        if (t.kind === 'feint' && t.beat === 1) {
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 4.6, colorHex: 0xffe082, dur: 0.32 });
        }
      }
    }
    if (result != null) {
      z.trial = null; z.state = 'walk'; z.stateT = 0;
      if (result) {
        z.finaleCleared = true;
        z.openUntil = rt.S.elapsed + 3;
        rt.addCharge(15);
        playAudio('gong');
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 5.2, colorHex: 0xffe078, dur: 0.42 });
        rt.showJudge('파훼!');
      } else {
        heroHurtForce(32, t.name + ' 파훼 실패');
        if (z.hp <= z.maxHp * 0.10 + 0.001) z.finaleRetryAt = rt.S.elapsed + 2.5;
      }
      rt.telemetry.event('boss_trial', { stage: rt.S.stageNo, phase: z.phase, clean: result });
    }
    return true;
  }
  if (z.inkRite) return stepInkRite(z);
  /* v647: 경직·인살 연출은 빈틈(openUntil) 중이거나 보스 HP 0 이어도 진행한다 */
  if (z.state === 'execution') { stepExecutionCinematic(rt, executionRealDt(rt, dt)); return true; }
  if (z.state === 'groggy' && z.hp > 0.001) { stepExecutionMarker(rt, z, dt); if (z.stateT > (z.groggyDur || 2.5)) endGroggyTimeout(z); return true; }
  if (z.hp <= 0.001) { z.hp = 0; if (rt.killZombie) rt.killZombie(z, rt.S.lastDash); return true; }
  if (z.openUntil > rt.S.elapsed) return true;
  const pats = bossPatList(z);
  if (pats) {
    if (z.cue) z.cue.t += dt;
    const h = stepBossPat(z, dt);
    if (h !== null) return h;
  }
  if (z.state === 'walk') {
    if (z._elixirPunish && !z._elixirPunish.started) return true;
    /* A parry or landing stun holds the boss in place and pauses its walk clock; telegraph and charge are not interrupted. */
    if ((z.stun || 0) > 0) z.stateT -= dt;
    /* v284: 보스 근접 비비기(페이스탱크) 견제 파동 + 근접 시 패턴 전환 가속 */
    if (rt.S.hero && !(z.stun > 0)) {
      const hd = rt.dist(z, rt.S.hero);
      if (hd <= 3.6 && !z.firstWalk) z.stateT += dt * 0.65;
      if (z._hugWarnT > 0) {
        z._hugWarnT -= dt;
        if (z._hugWarnT <= 0) {
          z._hugT = 0;
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.5, r1: 3.3, colorHex: 0xff5238, dur: 0.34 });
          if (rt.audio) rt.audio.drum();
          if (hd <= 3.3) {
            const ang = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
            const kb = rt.clipBound({ x: rt.S.hero.x + Math.cos(ang) * 4.2, z: rt.S.hero.z + Math.sin(ang) * 4.2 });
            rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
            if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
            heroHurtForce(22, '보스 근접 파동에 밀려났습니다.', { vuln: false });
          }
        }
      } else if (hd <= 2.75) {
        z._hugT = (z._hugT || 0) + dt;
        if (z._hugT >= 1.2) {
          z._hugWarnT = 0.55;
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 3.2, r1: 0.6, colorHex: 0xff7852, dur: 0.54 });
          if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'vline');
        }
      } else if (hd > 3.3) {
        z._hugT = Math.max(0, (z._hugT || 0) - dt * 1.5);
      }
    }
    /* §4.2 빈틈 고리: 다 차면 하얗게 빛나며 짧은 방울 소리가 난다 — '지금이다'를 소리와 빛으로 같이 알린다. */
    if (z.gapFlashT > 0) z.gapFlashT = Math.max(0, z.gapFlashT - dt);
    if (!z.firstWalk) {
      const g = rt.gapInfo(z);
      if (g.open && (z.gapRangAt == null || (rt.S.elapsed - z.gapRangAt) >= (rt.CFG.gapPeriod || 1.6) - 0.02)) {
        z.gapRangAt = rt.S.elapsed; z.gapFlashT = rt.CFG.gapFlash || 0.5;
        if (rt.audio && !z.stun) rt.audio.bell(0, 'hline');
      }
    } else z.gapRangAt = null;
    const _rProf = getBossRangedProfile(z);
    const _kited = _rProf ? stepBossKite(z, rt.S.hero, dt, rt.clipBound) : false;
    const _hdAtk = rt.S.hero ? rt.dist(z, rt.S.hero) : 99;
    const _atkRange = _rProf ? _rProf.maxR : Math.max(4.2, (z.r || 1.25) + 2.9);
    const _minWalk = z.firstWalk ? 0.35 : (_rProf ? 0.55 : 0.25);
    const _inAtkRange = !(z.stun > 0) && _hdAtk <= _atkRange && z.stateT >= _minWalk;
    if (_inAtkRange && (z._meleeStreak || 0) < 2) {
      /* boss-design & attack-tell(pose-audio): 무기군별 적정 사거리(근접/원거리) 진입 시 평타 2회 후 스킬 교대 */
      z._meleeStreak = (z._meleeStreak || 0) + 1;
      z.firstWalk = false;
      const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      z.state = 'melee';
      z.stateT = 0;
      z._strikeFxT = 0;
      z._strikeAnim = 'wind';
      z.melee = {
        aimA: aimA,
        tell: _rProf ? _rProf.tell : 0.42,
        dur: _rProf ? _rProf.dur : 0.86,
        hit: false,
        ranged: _rProf || null,
        range: Math.max(5.8, _atkRange + 1.6),
        halfArc: 1.45,
        dmg: Math.round((rt.CFG.bossDmg || 25) * (_rProf ? 0.65 : 0.72))
      };
      if (rt.audio && rt.audio.teleCue) rt.audio.teleCue('danger'); else if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
      return true;
    }
    const _closingForMelee = _hdAtk <= 7.5 && (z._meleeStreak || 0) === 0 && z.stateT < 4.0;
    z._closingForMelee = !!_closingForMelee; /* v639: 이동 로직이 근접 접근 중 옆걸음 교착하지 않도록 공유 */
    if (pats) {
      const _wAct = (rt.actOf && rt.S && rt.S.stageNo) ? rt.actOf(rt.S.stageNo) : 1;
      const _actWalk = [2.4, 2.0, 1.7, 1.45][Math.max(0, Math.min(3, _wAct - 1))];
      const _phMul = z.phase3 ? 0.78 : (z.phase2 ? 0.85 : 1.0);
      const _effWalk = (z.firstWalk && B.openingWalk != null) ? B.openingWalk : Math.min(bossPat().walk || walkT, _actWalk * _phMul);
      if (_inAtkRange || (!_closingForMelee && z.stateT > _effWalk)) {
        z._meleeStreak = 0;
        nextBossPattern(z);
        return true;
      }
      return _kited;
    }
    if (_inAtkRange || (!_closingForMelee && z.stateT > walkT)) {
      z._meleeStreak = 0;
      z.state = 'telegraph'; z.stateT = 0;
      z.aim = { x: rt.S.hero.x, z: rt.S.hero.z };
      /* 장판은 예고와 함께 깔려, 경직(반격 구간)이 오기 전에 모두 터진다. */
      bossHazards(z);
      if (rt.audio) rt.audio.drum();
      return true;
    }
    return _kited;
  }
  if (z.state === 'melee') {
    const m = z.melee;
    if (!m) { z.state = 'walk'; z.stateT = 0; return true; }
    /* v351 Track A-1 (attack-tell + parry-guard): 패링 창(0.22s) 개시 순간 백금 섬광 + 금속 신호음 */
    if (!m.hit && !m._glintFired && (m.tell - z.stateT) <= (m.branchKind === 'delayed_cleave' ? 0.25 : 0.22)) {
      m._glintFired = true;
      z._strikeFxT = 0.56;
      z._strikeAnim = m.branchKind === 'delayed_cleave' ? 'heavy' : 'strike';
      maybeHintFirstBossParry(rt, z, m);
      emitMeleeWeaponGlint(rt, z, m);
    }
    if (m._glintFired) stepBossBladeTrail(rt, z, m);
    if (!m.ranged && isDokkaebiBoss(z)) {
      const _taeKey = resolveDokkaebiMoveKey(m);
      const _taeU = Math.max(0, Math.min(1, (z.stateT || 0) / Math.max(0.15, m.dur || 0.86)));
      const _taeSt = sampleDokkaebiTaeState(_taeKey, 0.14 + _taeU * 0.42);
      m.taePhase = _taeSt.phase;
      m._taeRotLocked = _taeSt.rotLocked;
      if (_taeSt.hitboxActive) {
        const _curSeg = resolveDokkaebiKanaboSegment(z, m.aimA);
        if (m._prevHilt && m._prevTip && !m.hit && rt.S.hero) {
          const _sw = sweepKanaboHitbox(m._prevHilt, m._prevTip, _curSeg.hilt, _curSeg.tip, rt.S.hero.x, rt.S.hero.z, 0.65);
          if (_sw.hit && _curSeg.fromSocket) {
            m._taeContact = _sw;
            z.stateT = Math.max(z.stateT, m.tell);
          }
        }
        m._prevHilt = { x: _curSeg.hilt.x, y: _curSeg.hilt.y, z: _curSeg.hilt.z };
        m._prevTip = { x: _curSeg.tip.x, y: _curSeg.tip.y, z: _curSeg.tip.z };
      } else {
        m._prevHilt = null; m._prevTip = null;
      }
    }
    if (!m.hit && z.stateT >= m.tell) {
      m.hit = true;
      const sx = z.x + Math.cos(m.aimA) * 1.5;
      const sz = z.z + Math.sin(m.aimA) * 1.5;
      if (m.ranged) {
        const rp = m.ranged;
        const cnt = (z.phase2 || z.phase3) ? rp.p2Burst : rp.burst;
        if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
        for (let bi = 0; bi < cnt; bi++) {
          const ang = m.aimA + (cnt > 1 ? (bi - (cnt - 1) * 0.5) * rp.spread : 0);
          spawnShot({ x: sx, z: sz }, { ang: ang, speed: rp.speed, style: rp.style, dmg: m.dmg, y: 1.05, life: 2.8 });
        }
      } else {
      if (rt.audio && rt.audio.slash) rt.audio.slash(0.70, 0);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(sx, sz, { radius: Math.min(4.6, (m.range || 5.8) * 0.65), colorHex: 0xff5a3c, coreHex: 0xffe4b8, ring: true, ringDur: 0.26, sparkCount: 14, debrisCount: 6, smokeTint: 'soot', smokeCount: 3 });
      emitMeleeWeaponSlash(rt, z, m);
      if (rt.S.hero) {
        const hd = rt.dist(z, rt.S.hero);
        const hAng = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
        let diff = hAng - m.aimA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        let outcome = 'miss';
        const hpBefore = rt.S.hp;
        if (hd <= m.range && Math.abs(diff) <= m.halfArc) {
          let escapingMelee = false;
          if (!(rt.S.lastDash && rt.S.lastDash.exhausted) && rt.S.dash && rt.S.dash.to) {
            const tx = rt.S.dash.to.x - z.x, tz = rt.S.dash.to.z - z.z, td = Math.hypot(tx, tz);
            let tda = Math.atan2(tz, tx) - m.aimA;
            while (tda > Math.PI) tda -= Math.PI * 2;
            while (tda < -Math.PI) tda += Math.PI * 2;
            escapingMelee = td > m.range || Math.abs(tda) > m.halfArc;
          }
          if (escapingMelee) {
            outcome = 'dodge';
            bossJustDodge(z);
          } else {
            const hurtOk = heroHurtForce(m.dmg, '보스의 일반 공격에 맞았습니다.', { vuln: true });
            outcome = hurtOk ? 'hit' : ('blocked(hitIf=' + (rt.S.hitIframe || 0).toFixed(2) + ')');
            if (hurtOk) {
              if (m._taeContact && rt.addHitstop) {
                rt.addHitstop(0.068);
                if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnSparks) {
                  rt.three.vfx3d.spawnSparks(m._taeContact.contactX, m._taeContact.contactZ, 16, { y: m._taeContact.contactY, color: 0xffb84a, speed: 5.2 });
                }
              }
              const kb = rt.clipBound({ x: rt.S.hero.x + Math.cos(m.aimA) * 0.7, z: rt.S.hero.z + Math.sin(m.aimA) * 0.7 });
              rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
              if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
            }
          }
        }
        if (rt.developerMode && typeof console !== 'undefined' && console.info) {
          console.info('[심안][boss:melee] ' + outcome + ' dist=' + hd.toFixed(2) + '/' + m.range.toFixed(2) + ' ang=' + Math.abs(diff).toFixed(2) + '/' + m.halfArc.toFixed(2) + ' hp=' + hpBefore + '->' + rt.S.hp);
        }
      }
      }
    }
    if (z.stateT >= m.dur) {
      if (!tryBranchMeleeFollowup(rt, z, m, rt.S ? rt.S.elapsed : 0)) {
        z.melee = null; z.state = 'walk'; z.stateT = 0; triggerBossBackstep(z);
      }
    }
    return true;
  }
  if (z.state === 'telegraph') {
    const durT = hunterChargeTelegraphDur(z, rt.S, teleT * (z.teleMul || 1));
    if (!z._warnTicked && z.stateT >= durT * 0.78) {
      z._warnTicked = true;
      playAudio('bell', 0, 'vline');
    }
    if (z.stateT > durT) {
      z.state = 'charge'; z.stateT = 0; z._trailT = 0; z._warnTicked = false;
      const dx = (z.aim ? z.aim.x : rt.S.hero.x) - z.x, dz = (z.aim ? z.aim.z : rt.S.hero.z) - z.z;
      const L = Math.hypot(dx, dz) || 1;
      z.chargeDir = { x: dx / L, z: dz / L };
      if (rt.audio) { if (rt.audio.bossCharge) rt.audio.bossCharge(); else rt.audio.slash(); }
      const reach = Math.min(8.5, chargeSp * chargeT);
      rt.makeBossSlash({ x: z.x, z: z.z }, { x: z.x + z.chargeDir.x * reach, z: z.z + z.chargeDir.z * reach }, { width: 3.1, height: 0.95 });
      rt.bossFx.pushChargePoint(z.x, z.z);
    }
    return true;
  }
  if (z.state === 'charge') {
    const sp = chargeSp;
    z.x += (z.chargeDir ? z.chargeDir.x : 0) * sp * dt;
    z.z += (z.chargeDir ? z.chargeDir.z : 0) * sp * dt;
    /* 결계 벽에 막히는 돌진 — 밖으로 빠져나가 영웅을 놓치는 일이 없다. */
    const ca = rt.clampPointToArena(z.x, z.z, 1.3);
    z.x = ca.x; z.z = ca.z;
    z._trailT = (z._trailT || 0) + dt;
    if (z._trailT >= 0.028) {
      z._trailT = 0;
      rt.bossFx.pushChargePoint(z.x, z.z);
      if (rt.three && rt.three.ink && rt.three.ink.hit && z.chargeDir) rt.three.ink.hit(z.x, z.z, z.chargeDir.x, z.chargeDir.z);
    }
    const escapeDash = !!(!(rt.S.lastDash && rt.S.lastDash.exhausted) && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > z.r + 0.95);
    if (pats && escapeDash && !z.dodged && rt.dist(z, rt.S.hero) < z.r + (bossPat().dodgeR || 1.4)) { z.dodged = true; bossJustDodge(z); }
    if ((rt.S.hitIframe || 0) <= 0 && !escapeDash && rt.dist(z, rt.S.hero) < z.r + 0.7) {
      if (mirrorSave('boss-charge')) return true;
      const d = rt.dist(z, rt.S.hero) || 1;
      const kb = rt.clipBound({ x: rt.S.hero.x + (rt.S.hero.x - z.x) / d * 2.4, z: rt.S.hero.z + (rt.S.hero.z - z.z) / d * 2.4 });
      rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
      if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
      heroHurtForce(rt.CFG.bossDmg || 25, '귀물의 돌진에 닿았습니다.', { vuln: true });
    }
    if (z.stateT > chargeT) {
      /* v0.52 다단 패턴: 2페이즈 또는 4장 이상에서는 돌진 끝자락에 언월 검기 파동을 한 번 더 날린다 */
      if ((z.phase2 || (rt.S.stageNo || 1) >= 4) && z.chargeDir) {
        const ang = Math.atan2(z.chargeDir.z, z.chargeDir.x);
        rt.bossFx.triggerSweepBurst(z.x, z.z, ang, 5.2);
        spawnBossWave(z, ang);
      }
      if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnShockwaveDust) rt.three.vfx3d.spawnShockwaveDust(z.x, z.z, { r0: 0.95, r1: 4.4, reducedMotion: !!(rt.reducedMotion && rt.reducedMotion()) });
      z.state = 'stun'; z.stateT = 0; z.soulCharge = null;
      hunterAttackEnded(z, rt.S, 'charge', stunT);
      triggerBossPunishWindow(rt, z, stunT);
    }
    return true;
  }
  if (z.state === 'stun') {
    if (z.stateT > (z.stunT || stunT)) {
      z.state = 'walk'; z.stateT = 0; z.stunT = 0;
      /* 스테이지 3 이후: 경직이 끝나면 잔몹을 부른다. */
      const adds = B.adds || 0;
      if (adds > 0 && !z.summoned) {
        z.summoned = true;
        for (let i = 0; i < adds; i++) {
          const a = (i / adds) * Math.PI * 2 + Math.random() * 0.4;
          rt.spawnZombie({ x: z.x + Math.cos(a) * 2.2, z: z.z + Math.sin(a) * 2.2, type: 'imp' });
        }
        rt.toast('원혼이 부른 귀물');
        if (rt.audio) rt.audio.drum();
      }
    }
    return true;
  }
  return false;
}
/* ---------- v0.23 후반 장 변주 적 ----------
   charger: 몸을 낮추고 곧장 달려든다. thrower: 거리를 두고 부적을 던진다.
   bomber: 붙으면 부풀어 터진다. 셋 다 몸빛(테두리)으로 미리 구분된다. */
const {
  stepEnemySpecial, noteHit, mirrorSave, relicDmgAdd, enemyAtkScale,
  calcHeroDamage, heroHurt, onHeroHurtFx, beginHeroDeath, bomberBlast
} = createEnemySpecials({
  $, rt, playAudio, addShake, addGoldEdge,
  spawnShot: function (a, b, c, d, e) { return spawnShot(a, b, c, d, e); }
});
/* v1.55: 투사체·장판 오브젝트 풀은 bossProjectiles.js로 분리 */
const {
  shotGeo, shotMaterial, goldShotMaterial, hazardGeo, trailMaterial,
  takeShotMesh, releaseShotMesh, spawnShot, stepShots,
  takeHazardMesh, releaseHazardMesh, spawnHazard, stepHazards, bossHazards,
  shotPool, hazardPool
} = createBossProjectiles({ rt, heroHurt, heroHurtForce: function (n, w, o) { return heroHurtForce(n, w, o); }, stepReflectedShot: function (sh, dt) { return stepReflectedShot(sh, dt); } });
/* ---------- v0.26 보스 패턴 ----------
   장마다 STAGES[n].boss.patterns 목록을 차례로 돈다(배워서 읽을 수 있게 고정 순서).
   예고 색이 대응을 알린다: 붉은 = 일섬 회피, 금 = 탭 패링, 비취 = 무늬 그리기. 수치는 CFG.bossPat. */
const CUE_RGB = { red: '200,40,30', gold: '232,192,74', jade: '46,230,166' };
/* v0.30 §11 색약 팔레트: 붉은→주황, 비취→청록. 모양 아이콘과 함께 쓴다. */
const CUE_RGB_CB = { red: '255,140,50', gold: '242,206,96', jade: '70,214,236' };
const CUE_LABEL = { red: '피하라', gold: '받아쳐라', jade: '그려라' };
/* PAT_CUE는 modules/bossPatterns.js에서 임포트 */
/** §11 대응 아이콘: 피하라 = 바깥 화살표, 받아쳐라 = 칼집, 그려라 = 붓. 색만으로 구분하지 않게. */
/* ---------- v0.32 §4.5 보스 개성 · §9.3 도감 대비 ----------
   장마다 머리 장신구・무기・크기가 다르고(3막 색조는 재질 틴트), 이름 카드는 1.2초. */
/* §9.2 외형: 보스·기물의 윤곽광과 발광 색만 바꾼다(능력 없음). */
const {
  applySkin, bossVisualOf, showBattleQuote, showBossCard,
  codexMon, codexEvo, codexBoss, notePatSeen
} = createBossMetaHelper({ $, rt, playAudio });

function bossPat() { return rt.CFG.bossPat || {}; }
/* §9.4 금실 칼집: 기모으기 금빛 칸 +0.1초 */
function kiaiWin(K) { return (K && K.win || 0) + (rt.relicOn(rt.save, 'sheath') ? 0.06 : 0); }
/** Spirits on the clones and on the boss among them stay bound for the whole pattern, wherever the hero dashes. */
function cloneHeld(s) { const t = s && s.target; return !!(t && (t.isClone || t.isTotem || t.isPillar || (t.isBoss && t.state === 'clones'))); }
function ensureCloneSpirits(z) {
  const held = rt.livingMarks().map(function (m) { return m.target; });
  [z].concat(z.clones || []).forEach(function (c) { if (c.alive && held.indexOf(c) < 0) rt.spawnSpirit({ x: c.x, z: c.z, target: c }); });
}
function bossCfg() { return (rt.S && rt.S.stage && rt.S.stage.boss) || {}; }
function bossHasNewGimmick() {
  const B = bossCfg();
  const all = (B.patterns || []).concat(B.phase2 || [], B.phase3 || []);
  return all.some(function (id) { return id === 'donut' || id === 'soak' || id === 'rhythm' || id === 'tether' || id === 'gaze' || id === 'pizza' || id === 'wardRing' || id === 'crossSlash' || id === 'meteor'; });
}
/** The boss's standing totems (기물): fixed dash targets that take turns throwing a slow charm. */
const _bmList = [];
function bossMinions() {
  const zs = (rt.S && rt.S.zombies) || [];
  let n = 0;
  for (let i = 0; i < zs.length; i++) { const q = zs[i]; if (q && q.alive && q.isTotem) _bmList[n++] = q; }
  _bmList.length = n;
  return _bmList;
}
/** Raises one totem in the widest empty direction around the hero, inside the sight ring, so there is always somewhere to dash. */
const {
  summonDodgeTarget, stepBossSummons, bossReflectWindow, reflectReady,
  makeReflectMesh, reflectTotem, reflectHit, stepReflects,
  makeTotemObj, releaseTotemObj, breakTotem, totemPool
} = createBossTotemReflect({
  rt, playAudio, addShake, bossPat, bossCfg, heroHurt,
  heroHurtForce: function (n, w, o) { return heroHurtForce(n, w, o); },
  bossPoise: function (z, n) { return bossPoise(z, n); },
  spawnZoneSpirit: function (x, z, t, ttl, ps) { return spawnZoneSpirit(x, z, t, ttl, ps); },
  clearZoneSpirits: function (t) { return clearZoneSpirits(t); },
  bossMinions, bossHasNewGimmick, spawnShot,
  endBossSide: function (z) { return endBossSide(z); },
  addGoldEdge, removeSceneObj
});
const LEGACY_GESTURE_PATS = { veil: 1 };

function bossPatList(z) {
  if (rt.S && rt.S.dailyDungeon && rt.S.dungeonBossKey) {
    const dgList = getDungeonBossPatList(rt.S.dungeonBossKey, (z && z.phase) || 1);
    if (dgList && dgList.length) return dgList;
  }
  const B = bossCfg();
  if (!B.patterns) return null;
  const ph = (z && z.phase) || 1;
  const raw = (ph >= 3 && B.phase3) ? B.patterns.concat(B.phase2 || [], B.phase3)
    : ((ph >= 2 && B.phase2) ? B.patterns.concat(B.phase2) : B.patterns);
  /* v2.01: 제스처 문양 입력을 강제하던 영창·합겨루기·셔플·은신 패턴 제외 */
  const clean = raw.filter(function (k) { return !LEGACY_GESTURE_PATS[k]; });
  return clean.length ? clean : ['charge', 'slam'];
}
function refreshBossGlyphs(z) {
  rt.livingMarks().forEach(function (m) {
    if ((m.target === z || (m.target && m.target.isClone)) && rt.art.setSpiritShape) rt.art.setSpiritShape(m.obj, rt.spiritShape(m));
  });
  if (rt.S && rt.S.boss === z && z && z.alive) syncBossOrbitSpirits(0);
}
/** Shows the colour cue over the boss, plays its sound, and teaches the pattern once per run. */
function bossCue(z, color, id) {
  z.cue = { c: color, t: 0 };
  if (rt.audio) {
    const isParryPat = (id === 'kiai' || id === 'rhythm');
    const isZonePat = (id === 'donut' || id === 'pizza' || id === 'crossSlash' || id === 'meteor' || id === 'slam' || id === 'gaze' || id === 'wardRing' || id === 'safetyDance' || id === 'vortexPull' || id === 'laserSweep' || id === 'losBlast');
    if (isParryPat) {
      if (rt.audio.gong) rt.audio.gong();
      if (rt.audio.bell) setTimeout(function () { if (rt.audio && rt.S && rt.S.playing) rt.audio.bell(0, 'bolt'); }, 90);
    } else if (isZonePat || color === 'red') {
      if (rt.audio.drum) rt.audio.drum();
      if (rt.audio.whiff) setTimeout(function () { if (rt.audio && rt.S && rt.S.playing) rt.audio.whiff(true); }, 110);
    } else if (color === 'gold' && rt.audio.gong) {
      rt.audio.gong();
    } else if (rt.audio.bell) {
      rt.audio.bell(0, z.shape);
    }
  }
  rt.S.bossTips = rt.S.bossTips || {};
  const tip = (bossPat().tips || {})[id];
  if (tip && !rt.S.bossTips[id]) { rt.S.bossTips[id] = true; rt.hideGuide(); }
}
function nextBossPattern(z) {
  const stage = (rt.S.stageNo - 1) % 16 + 1;
  const signature = stage === 16 && !z.pearlsReturned ? 'pearls' : null;
  const turn = z.signatureTurn || 0;
  z.signatureTurn = turn + 1;
  if (signature && turn % 3 === 0) {
    z.signature = makeSignature(z, signature);
    z.state = 'signature'; z.stateT = 0; z.firstWalk = false; z.pat = signature;
    return;
  }
  const list = bossPatList(z);
  const id = selectSoulslikeBossPattern(z, list, rt.S && rt.S.hero) || list[0];
  startBossPattern(z, id);
}
function startBossPattern(z, id) {
  if (rt.isBasePat && rt.isBasePat(id) && !rt.save.codex?.pat?.[id]) notePatSeen(id, 'encounter');
  z.pat = id; z.stateT = 0;
  z.soulCombo = null; z.soulBeat = 0; z.soulNext = null; z.soulCharge = null;
  z.firstWalk = false;
  z.reflectUsed = false;
  /* v0.30 §8.2: 이 패턴을 처음 보는 순간이면 예고 ×1.6 + 0.5배 느린 화면 0.6초 + 대응 아이콘. */
  const first = rt.markSeen('pat:' + id);
  z.teleBoost = first ? (rt.CFG.firstPatTele || 1.6) : 1;
  z.teleMul = rt.teleMul() * z.teleBoost;
  if (first && rt.S) {
    rt.addSlow(rt.CFG.firstPatSlow || 0.5, rt.CFG.firstPatSlowDur || 0.6);
    rt.S.firstPatIcon = { id: id, c: rt.PAT_CUE[id] || 'red', t: 1.6 };
    /* v277: 보스 스킬 시작 안내는 WoW DBM 배너·중앙 경보로 단일화 */
    rt.telemetry.event('first_moment', { kind: 'pattern', id: id, stage: rt.S.stageNo });
  }
  rt.telemetry.event('boss_pattern', { p: id, stage: rt.S && rt.S.stageNo, start: true, first: first });
  const P = bossPat();
  if (id === 'kiai') {
    z.state = 'kiai'; z.kiai = { lock: false, open: false, t: P.kiai.t * (z.teleMul || 1) };
    bossCue(z, 'gold', id);
    playAudio('charge', z.kiai.t);
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 4.8, r1: 0.9, accentHex: 0xffb44c, dur: Math.min(1.8, z.kiai.t) });
  } else if (id === 'slam') { startSlam(z, P.slam.tele * (z.teleMul || 1)); applyHunterWindup(z, rt.S, 'slam'); }
  else if (id === 'sweep') { startSweep(z); applyHunterWindup(z, rt.S, 'sweep'); }
  else if (HUNTER_COMBOS[id] && isHunterPilot(rt.S)) { startHunterCombo(z, id); startSweep(z); applyHunterWindup(z, rt.S, 'sweep'); }
  else if (id === 'clones') startClones(z);
  else if (id === 'veil') startVeil(z);
  else if (id === 'volley') {
    z.state = 'volleyTele'; z._warnTicked = false;
    z.aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
    z.volleyTele = P.volley.tele * (z.teleMul || 1);
    /* v0.53: 발사 전에 금빛 패링 부적 위치를 미리 결정해 예고 편대에 금빛으로 표시한다 */
    const Vo = P.volley, gMap = {};
    while (Object.keys(gMap).length < Math.min(Vo.gold, Vo.n)) gMap[Math.floor(Math.random() * Vo.n)] = true;
    z.volleyGold = gMap;
    bossCue(z, 'red', id);
  } else if (id === 'chant') {
    z.state = 'chant'; z.chant = { seq: rt.pickSeq(P.chant.n), i: 0 };
    z.chantT = P.chant.t * (z.teleMul || 1);
    bossCue(z, 'jade', id);
  } else if (id === 'shrink') {
    startShrink(z);
    z.state = 'walk';
  } else if (id === 'clash') startClash(z);
  else if (id === 'mimic') startMimic(z);
  else if (id === 'shuffle') startShuffle(z);
  else if (id === 'donut') startDonut(z);
  else if (id === 'soak') startSoak(z);
  else if (id === 'rhythm') startRhythm(z);
  else if (id === 'tether') startTether(z);
  else if (id === 'gaze') startGaze(z);
  else if (id === 'pizza') startPizza(z);
  else if (id === 'wardRing') startWardRing(z);
  else if (id === 'crossSlash') startCrossSlash(z);
  else if (id === 'meteor') startMeteor(z);
  else if (id === 'safetyDance') startSafetyDance(z);
  else if (id === 'soulOrbs') startSoulOrbs(z);
  else if (id === 'vortexPull') startVortexPull(z);
  else if (id === 'laserSweep') startLaserSweep(z);
  else if (id === 'losBlast') startLosBlast(z);
  else if (id === 'chainStake') startChainStake(z);
  else if (isPhase3UltId(id)) startPhase3Ult(rt, z, id, { bossCue, spawnShot, heroHurt, heroHurtForce });
  else if (isDungeonGimmickId(id)) startDungeonGimmick(rt, z, id, { bossCue, spawnZoneSpirit, clearZoneSpirits, spawnShot, bossPoise, applyVulnStack, heroHurt, heroHurtForce });
  else startCharge(z);
}
/* v1.02 신규 레이드·액션 기믹 4종 (donut · soak · rhythm · tether) + 취약 중첩 */
function applyVulnStack(why, customDmg) {
  if (!rt.S) return;
  if (rt.S.boss && rt.S.boss.pat) rt.S.lastBossGimmick = rt.S.boss.pat;
  heroHurtForce(customDmg != null ? customDmg : 30, why || '기믹에 피격되었습니다.', { fromVuln: true });
  rt.S.vulnStacks = Math.min(3, (rt.S.vulnStacks || 0) + 1);
  rt.S.vulnT = 10.0;
  if (rt.renderVulnBadge) rt.renderVulnBadge();
}
/* v1.03 기믹 특정 구역 전용 혼령 생성 및 정리 (자유 이동이 없는 게임에서 이동 수단 100% 보장) */
function clearZoneSpirits(tag) {
  if (!rt.S || !rt.S.spirits) return;
  for (let i = 0; i < rt.S.spirits.length; i++) {
    const sp = rt.S.spirits[i];
    if (sp && sp.alive && sp.zoneTag && (!tag || sp.zoneTag === tag)) {
      sp.alive = false;
      detachSceneObj(sp);
    }
  }
}
function clearOrbitSpirits() {
  if (!rt.S || !rt.S.spirits) return;
  for (let i = 0; i < rt.S.spirits.length; i++) {
    const sp = rt.S.spirits[i];
    if (sp && sp.alive && sp.orbitSlot != null) {
      sp.alive = false;
      detachSceneObj(sp);
    }
  }
}
function bossActiveShape(z) {
  if (!z) return '';
  if (z.state === 'seal' || z.state === 'sealing') return 'star';
  return z.shape || (z.seq && z.seq[z.seqI]) || 'hline';
}
function spawnZoneSpirit(x, z, tag, dur) {
  /* v629: 챕터 보스 기믹 안전/목표 지점 3D 바닥 룬 표식 복원 */
  const v3 = rt.three && rt.three.vfx3d;
  if (v3 && Number.isFinite(x) && Number.isFinite(z)) {
    const isTarget = tag === 'soak' || tag === 'chainStake';
    const col = isTarget ? 0xffd24a : 0x52e8c8;
    const d = Math.max(0.9, Math.min(3.6, Number(dur) || 1.6));
    if (v3.spawnGroundMark) v3.spawnGroundMark(x, z, { mode: 'scorch', radius: isTarget ? 2.1 : 1.75, colorHex: col, dur: d });
    if (v3.spawnShockRing) v3.spawnShockRing(x, z, { r0: 0.35, r1: isTarget ? 2.2 : 1.85, colorHex: col, coreHex: 0xffffff, dur: Math.min(0.85, d * 0.5) });
  }
  return null;
}
function syncBossOrbitSpirits() {
  /* v2.01: 자유 꺾기 전용 — 보스 주변 회전 혼령 비활성화 */
  return;
}
function spawnDonutZoneSpirit(z, dn) {
  clearZoneSpirits('donut');
  const a = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x) + 0.45;
  if (dn.safeInside) {
    spawnZoneSpirit(z.x + Math.cos(a) * 2.0, z.z + Math.sin(a) * 2.0, 'donut', dn.dur + 0.4, 'hline');
  } else {
    spawnZoneSpirit(z.x + Math.cos(a) * 5.6, z.z + Math.sin(a) * 5.6, 'donut', dn.dur + 0.4, 'vline');
  }
}
function startDonut(z) {
  z.state = 'donut'; z.stateT = 0; z.pat = 'donut';
  const firstSafeIn = Math.random() < 0.5;
  z.donut = { step: 0, safeInside: firstSafeIn, innerR: 3.3, outerR: 9.2, dur: 1.65 * (z.teleMul || 1) };
  spawnDonutZoneSpirit(z, z.donut);
  bossCue(z, 'jade', 'donut');
  playAudio('bell', 0, 'circle');
}
function startSoak(z) {
  z.state = 'soak'; z.stateT = 0; z.pat = 'soak';
  clearZoneSpirits('soak');
  const cnt = (z.phase || 1) >= 2 ? 2 : 1;
  const pillars = [];
  for (let i = 0; i < cnt; i++) {
    const a = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x) + (i === 0 ? 0.85 : -0.95);
    const p = rt.clampPointToArena(z.x + Math.cos(a) * 5.2, z.z + Math.sin(a) * 5.2, 2.0);
    const dur = 3.3 * (z.teleMul || 1);
    pillars.push({ x: p.x, z: p.z, r: 2.3, t: 0, dur: dur, done: false });
    /* v1.03 호박빛 결계 기둥 정중앙에 전용 혼령 배치 */
    spawnZoneSpirit(p.x, p.z, 'soak', dur + 0.3, i === 0 ? 'hline' : 'vline');
  }
  z.soak = { pillars: pillars };
  bossCue(z, 'gold', 'soak');
  playAudio('bell', 0, 'bolt');
}
/* v1.03 신규 기믹 5: 시선 회피 (Gaze) — 보스 등 뒤에 전용 혼령 자동 생성 */
function startGaze(z) {
  z.state = 'gaze'; z.stateT = 0; z.pat = 'gaze';
  clearZoneSpirits('gaze');
  const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  const dur = 1.50 * (z.teleMul || 1);
  z.gaze = { aimA: aimA, dur: dur };
  /* 보스 정반대 등 뒤 3.2m 지점에 배후 안전 혼령 배치 */
  const backA = aimA + Math.PI;
  spawnZoneSpirit(z.x + Math.cos(backA) * 3.2, z.z + Math.sin(backA) * 3.2, 'gaze', dur + 0.4, 'hline');
  bossCue(z, 'red', 'gaze');
  playAudio('bell', 0, 'vline');
}
/* v1.03 신규 기믹 6: 6조각 부채꼴 순차 절단 (Pizza) — 매 안전 칸에 전용 혼령 배치 */
function spawnPizzaSafeSpirit(z, pz) {
  clearZoneSpirits('pizza');
  const heroA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  let bestA = pz.baseA + Math.PI / 6, bestDiff = 99;
  for (let s = 0; s < 6; s++) {
    const danger = (s % 2 === 1) === !!pz.oddDanger;
    if (danger) continue;
    const midA = pz.baseA + s * (Math.PI / 3) + Math.PI / 6;
    const diff = Math.abs(Math.atan2(Math.sin(midA - heroA), Math.cos(midA - heroA)));
    if (diff < bestDiff) { bestDiff = diff; bestA = midA; }
  }
  spawnZoneSpirit(z.x + Math.cos(bestA) * 4.8, z.z + Math.sin(bestA) * 4.8, 'pizza', pz.dur + 0.4, pz.step === 0 ? 'hline' : 'vline');
}
function startPizza(z) {
  z.state = 'pizza'; z.stateT = 0; z.pat = 'pizza';
  const baseA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x) - Math.PI / 6;
  z.pizza = { step: 0, baseA: baseA, oddDanger: false, dur: 1.45 * (z.teleMul || 1) };
  spawnPizzaSafeSpirit(z, z.pizza);
  bossCue(z, 'jade', 'pizza');
  playAudio('drum');
}
/* v2.34 WoW 레이드 기믹 1 (1막 도깨비): 삼재 파동 (하이간 안전 춤 — 좌·중·우 3구역 순차 폭발) */
function startSafetyDance(z) {
  z.state = 'safetyDance'; z.stateT = 0; z.pat = 'safetyDance';
  const dur = 1.25 * (z.teleMul || 1);
  const seq = [0, 1, 2];
  if (Math.random() < 0.5) seq.reverse();
  z.safetyDance = { step: 0, total: 3, seq: seq, safeBand: seq[0], bandW: 6.2, cx: z.x, cz: z.z, dur: dur, failed: false };
  bossCue(z, 'jade', 'safetyDance');
}
/* v2.34 WoW 레이드 기믹 2 (2막 구미호): 원혼 흡수 (구슬 수렴 차단 — 꺾기 일섬으로 구슬 절단) */
function startSoulOrbs(z) {
  z.state = 'soulOrbs'; z.stateT = 0; z.pat = 'soulOrbs';
  const cnt = (rt.S.stageNo || 1) >= 8 ? 4 : 3;
  const dur = 4.4 * (z.teleMul || 1);
  const orbs = [];
  const baseA = Math.random() * Math.PI * 2;
  for (let i = 0; i < cnt; i++) {
    const a = baseA + (i * Math.PI * 2) / cnt;
    const distR = 9.2;
    const p = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * distR, z: z.z + Math.sin(a) * distR }) : { x: z.x + Math.cos(a) * distR, z: z.z + Math.sin(a) * distR };
    orbs.push({ x: p.x, z: p.z, r: 1.05, spd: 2.05, alive: true });
  }
  z.soulOrbs = { orbs: orbs, total: cnt, cut: 0, absorbed: 0, dur: dur };
  bossCue(z, 'gold', 'soulOrbs');
  if (rt.triggerGimmickHint) rt.triggerGimmickHint('soulOrbs');
}
/* v2.34 WoW 레이드 기믹 3 (3막 저승사자): 흑월 흡인 (특이점 끌어당김 + 중심 대폭발 탈출) */
function startVortexPull(z) {
  z.state = 'vortexPull'; z.stateT = 0; z.pat = 'vortexPull';
  const dur = 1.85 * (z.teleMul || 1);
  z.vortexPull = { r: 5.2, pullSpd: 3.1, dur: dur };
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 5.2, r1: 0.8, accentHex: 0xd83254, dur: dur });
  bossCue(z, 'red', 'vortexPull');
  if (rt.triggerGimmickHint) rt.triggerGimmickHint('vortexPull');
}
/* v2.35 WoW 레이드 기믹 5 (3·4막 2페이즈): 혈월 멸살 (사피론/아즈샤라 기둥 뒤 엄폐) */
function startLosBlast(z) {
  z.state = 'losBlast'; z.stateT = 0; z.pat = 'losBlast';
  const dur = 2.25 * (z.teleMul || 1);
  const baseA = Math.atan2(((rt.S.hero && rt.S.hero.z) || 0) - z.z, ((rt.S.hero && rt.S.hero.x) || 0) - z.x);
  const pillars = [];
  for (let i = 0; i < 2; i++) {
    const a = baseA + (i === 0 ? 0.72 : -0.72);
    const p = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * 4.8, z: z.z + Math.sin(a) * 4.8 }) : { x: z.x + Math.cos(a) * 4.8, z: z.z + Math.sin(a) * 4.8 };
    pillars.push({ x: p.x, z: p.z, ang: a });
  }
  z.losBlast = { pillars: pillars, dur: dur };
  bossCue(z, 'jade', 'losBlast');
  if (rt.triggerGimmickHint) rt.triggerGimmickHint('losBlast');
}
/* v2.35 WoW 레이드 기믹 6 (2·4막): 연쇄 낙뢰 (번개 말뚝 2개 꺾기 절단) */
function startChainStake(z) {
  z.state = 'chainStake'; z.stateT = 0; z.pat = 'chainStake';
  const dur = 2.25 * (z.teleMul || 1);
  const baseA = Math.random() * Math.PI * 2;
  const stakes = [];
  for (let i = 0; i < 2; i++) {
    const a = baseA + i * Math.PI * 0.85;
    const p = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * 5.2, z: z.z + Math.sin(a) * 5.2 }) : { x: z.x + Math.cos(a) * 5.2, z: z.z + Math.sin(a) * 5.2 };
    stakes.push({ x: p.x, z: p.z, alive: true });
  }
  z.chainStake = { stakes: stakes, cut: 0, dur: dur };
  bossCue(z, 'gold', 'chainStake');
}
/* v2.34 WoW 레이드 기믹 4 (4막 혈월 이무기): 선풍 검기 (크툰/미미론 회전 광선 추적 회피) */
function startLaserSweep(z) {
  z.state = 'laserSweep'; z.stateT = 0; z.pat = 'laserSweep';
  const baseA = Math.atan2(((rt.S.hero && rt.S.hero.z) || 0) - z.z, ((rt.S.hero && rt.S.hero.x) || 0) - z.x);
  const dir = Math.random() < 0.5 ? 1 : -1;
  z.laserSweep = { warn: 0.80 * (z.teleMul || 1), sweepDur: 2.4, startA: baseA, curA: baseA, sweepArc: Math.PI * 1.25 * dir, len: 28.0, width: 1.55, hitCd: 0, failed: false };
  bossCue(z, 'red', 'laserSweep');
  if (rt.triggerGimmickHint) rt.triggerGimmickHint('laserSweep');
}
/* v2.19 신규 보스 시그니처 1: 저주 혈석 진 — 보스 주변 3~4방에 저주 혈석 배치 (꺾어 파고들기 시험) */
function startWardRing(z) {
  z.state = 'wardRing'; z.stateT = 0; z.pat = 'wardRing';
  const dur = 1.45 * (z.teleMul || 1);
  rt.S.cursedWards = rt.S.cursedWards || [];
  if (rt.triggerGimmickHint) rt.triggerGimmickHint('cursedWards');
  const cnt = (rt.S.stageNo || 1) >= 12 ? 4 : 3;
  const rRing = 4.2;
  z.wardRing = { dur, count: cnt };
  const baseA = Math.atan2(((rt.S.hero && rt.S.hero.z) || 0) - z.z, ((rt.S.hero && rt.S.hero.x) || 0) - z.x) + Math.PI / cnt;
  for (let i = 0; i < cnt; i++) {
    const a = baseA + (i * Math.PI * 2) / cnt;
    const p = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * rRing, z: z.z + Math.sin(a) * rRing }) : { x: z.x + Math.cos(a) * rRing, z: z.z + Math.sin(a) * rRing };
    rt.S.cursedWards.push({
      id: ++rt.S._id, bossWard: true, ring: z.wardRing, x: p.x, z: p.z, r: 1.05,
      age: 0, armDur: 0.65, alive: true, armed: false, warm: 0.65, life: 7.2, grazed: false
    });
  }
  bossCue(z, 'red', 'wardRing');
}
/* v2.19 신규 보스 시그니처 2: 십자 검기 난무 (+ → × 2연속 교차 검기) */
function startCrossSlash(z) {
  z.state = 'crossSlash'; z.stateT = 0; z.pat = 'crossSlash';
  const dur = 1.15 * (z.teleMul || 1);
  z.crossSlash = { step: 0, baseAng: 0, width: 1.75, len: 28.0, dur: dur };
  bossCue(z, 'red', 'crossSlash');
}
/* v2.19 신규 보스 시그니처 3: 낙화 연쇄 장판 (플레이어 위치 추적 3연속 낙하 장판) */
function startMeteor(z) {
  z.state = 'meteor'; z.stateT = 0; z.pat = 'meteor';
  const dur = 0.88 * (z.teleMul || 1);
  const hx = (rt.S.hero && rt.S.hero.x) || z.x;
  const hz = (rt.S.hero && rt.S.hero.z) || z.z;
  z.meteor = { idx: 0, total: 3, x: hx, z: hz, r: 3.1, dur: dur, dodged: 0 };
  bossCue(z, 'red', 'meteor');
}

function startRhythm(z) {
  z.state = 'rhythm'; z.stateT = 0; z.pat = 'rhythm';
  const ph = z.phase || 1;
  const base = ph >= 3 ? [1.15, 0.98, 1.08] : (ph >= 2 ? [1.25, 1.05, 1.15] : [1.35, 1.15, 1.25]);
  const tm = rt.clamp(z.teleMul || 1, 0.85, 1.35);
  z.rhythm = { idx: 0, beats: [+(base[0] * tm).toFixed(2), +(base[1] * tm).toFixed(2), +(base[2] * tm).toFixed(2)], t: 0, ok: 0, handled: false };
  bossCue(z, 'jade', 'rhythm');
  playAudio('drum');
}
function rhythmTap() {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'rhythm' || !z.rhythm) return null;
  const rh = z.rhythm;
  const dur = rh.beats[rh.idx] || 0.6;
  const rem = dur - rh.t;
  if (rh.handled) return null;
  if (rem <= 0.34 && rem >= -0.10) {
    rh.handled = true;
    rh.ok++;
    const _hGrp = rt.three && (rt.three.heroSpr || rt.three.hero);
    if (rt.art && rt.art.heroBlock && _hGrp) rt.art.heroBlock(_hGrp);
    playAudio('justParry');
    rt.haptic([20, 14, 34]);
    addShake(0.42);
    addCamPunch(3.2);
    if (z.obj && z.obj.userData) z.obj.userData._cineMotReq = 'parryRecoil';
    if (rt.S && !(rt.a11yShake && rt.a11yShake()) && !(rt.reducedMotion && rt.reducedMotion())) { rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 0.24); rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, 3.2); }
    if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('parry');
    rt.addHitstop(0.065);
    rt.addCharge(8);
    const _rChain = resolveParryChainState(rt.S, rt.S.elapsed || 0);
    if (_hGrp && _hGrp.userData) _hGrp.userData._heroCineReq = _rChain.chain >= 2 ? 'parryChainFinisher' : 'parryDeflect';
    rewardStamina(rt.S, _rChain.staminaRefund);
    rt.S.parryOkN = (rt.S.parryOkN || 0) + 1;
    rt.S.justParryN = (rt.S.justParryN || 0) + 1;
    rt.S.parryRiposteT = Math.max(rt.S.parryRiposteT || 0, _rChain.riposteDur);
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(rt.S.hero ? rt.S.hero.x : z.x, rt.S.hero ? rt.S.hero.z : z.z, { r0: 0.45, r1: _rChain.shockRadius, colorHex: _rChain.chain >= 3 ? 0xffd86b : 0x7ef5d4, dur: 0.42 });
    emitParryClashAtBlade(rt, z);
    z._strikeFxT = 0.24;
    bossPoise(z, 1.35 * _rChain.poiseMul);
    return { rhythm: true, ok: rh.ok };
  }
  return null;
}
function startTether(z) {
  z.state = 'tether'; z.stateT = 0; z.pat = 'tether';
  clearZoneSpirits('tether');
  const dur = 3.2 * (z.teleMul || 1);
  z.tether = { dur: dur, breakDist: 7.5 };
  /* v1.03 혈사슬 절단용 외곽 탈출 혼령(보스로부터 8.4m) 자동 배치 */
  const escA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  spawnZoneSpirit(z.x + Math.cos(escA) * 8.4, z.z + Math.sin(escA) * 8.4, 'tether', dur + 0.4, 'hline');
  bossCue(z, 'red', 'tether');
  playAudio('charge', 1.5);
}
function startCharge(z) {
  z.state = 'telegraph'; z.stateT = 0; z.pat = 'charge'; z._warnTicked = false;
  z.reflectUsed = false;
  z.teleMul = rt.teleMul() * (z.teleBoost || 1);
  z.aim = { x: rt.S.hero.x, z: rt.S.hero.z };
  z.dodged = false;
  bossHazards(z);
  bossCue(z, 'red', 'charge');
  if (rt.onBossTutEvent) rt.onBossTutEvent('charge');
}
function startSlam(z, tele) {
  z.state = 'slamTele'; z.stateT = 0; z.leapY = 0; z._warnTicked = false;
  z.reflectUsed = false;
  const slamTgt = rt.clampPointToArena(rt.S.hero.x, rt.S.hero.z, 1.2);
  z.slam = { fromX: z.x, fromZ: z.z, x: slamTgt.x, z: slamTgt.z, tele: tele };
  bossCue(z, 'red', 'slam');
}
/* v0.52 신규 스킬 — 언월 횡참(sweep): 120도 광역 부채꼴 베기 + 전진 검기 파동 (+ 2페이즈 양옆 부적 2발) */
function startSweep(z) {
  const SW = (bossPat().sweep) || { tele: 0.92, range: 6.0, arc: 2.1, dmg: 30, stun: 0.85 };
  z.state = 'sweepTele'; z.stateT = 0; z.pat = 'sweep'; z._warnTicked = false;
  z.reflectUsed = false;
  z.sweep = {
    aimA: Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x),
    tele: SW.tele * (z.teleMul || 1),
    range: SW.range || 6.0,
    arc: SW.arc || 2.1,
    dmg: SW.dmg || 30,
    stun: SW.stun || 0.85
  };
  bossCue(z, 'red', 'sweep');
  playAudio('drum');
}
/* ---------- v0.32 §4.4 막 보스 전용 패턴 ----------
   8장 무명 검귀 — 합 겨루기(1.2초)와 흉내(방금 그은 궤적 추적)
   12장 나락의 주인 — 무늬 뒤석기(2초마다 변경, 금빛 0.4초에 고정) */
function startClash(z) {
  z.state = 'clash'; z.stateT = 0;
  z.clash = { i: 0, need: rt.CFG.clashRounds || 3, win: rt.CFG.clashWin || 1.2, t: 0, shape: rt.pickSeq(1)[0] };
  z.pat = 'clash';
  bossCue(z, 'jade', 'clash');
  addShake(0.35);
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.6, colorHex: 0xffd25a, ring: true, sparkCount: 14, debrisCount: 4, smokeCount: 2 });
  playAudio('gong');
}
function clashStroke(type) {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'clash' || !z.clash) return false;
  const c = z.clash;
  if (!type || type === 'tap' || type === 'circle') return false;
  if (type !== c.shape) {
    playAudio('whiff');
    clashRoundFail(z, true);
    return true;
  }
  c.i++;
  rt.S.clashWin = (rt.S.clashWin || 0) + 1;
  rt.tcount('clash');
  rt.telemetry.event('boss_pattern', { p: 'clash', result: 'win', n: rt.S.clashWin });
  /* 보스가 0.6m 밀리고 기세 1칸 */
  const d = rt.dist(z, rt.S.hero) || 1;
  z.x += (z.x - rt.S.hero.x) / d * 0.6;
  z.z += (z.z - rt.S.hero.z) / d * 0.6;
  const ca = rt.clampPointToArena(z.x, z.z, 1.2);
  z.x = ca.x; z.z = ca.z;
  if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
  addGoldEdge(0.2);
  rt.addHitstop(0.1);
  rt.addCharge(8);
  if (rt.audio) rt.audio.parry();
  notePatSeen('clash', 'win');
  bossPoise(z, 1);
  if (c.i >= c.need) { z.clash = null; z.state = 'walk'; z.stateT = 0; }
  else { c.shape = rt.pickSeq(1)[0]; c.t = 0; }
  return true;
}
function clashRoundFail(z, wrong) {
  const c = z && z.clash;
  if (!c) return;
  c.i++;
  rt.telemetry.event('boss_pattern', { p: 'clash', result: wrong ? 'wrong' : 'late', round: c.i });
  heroHurtForce(24, '합에 밀렸습니다.');
  const d = rt.dist(z, rt.S.hero) || 1;
  rt.S.hero.x += (rt.S.hero.x - z.x) / d * 1.0;
  rt.S.hero.z += (rt.S.hero.z - z.z) / d * 1.0;
  if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
  if (c.i >= c.need) { z.clash = null; z.state = 'walk'; z.stateT = 0; }
  else { c.shape = rt.pickSeq(1)[0]; c.t = 0; }
}
function startMimic(z) {
  const seg = rt.S.lastDash && rt.S.lastDash.segs && rt.S.lastDash.segs[rt.S.lastDash.segs.length - 1];
  let dir = { x: 1, z: 0 };
  if (seg) {
    const dx = seg.to.x - seg.from.x, dz = seg.to.z - seg.from.z, L = Math.hypot(dx, dz) || 1;
    dir = { x: dx / L, z: dz / L };
  }
  z.state = 'mimicTele'; z.stateT = 0;
  z.mimic = { dir: dir, tele: rt.CFG.mimicTele || 0.8, t: 0, dur: rt.CFG.mimicDur || 0.45, started: false };
  z.pat = 'mimic';
  bossCue(z, 'red', 'mimic');
}
function startShuffle(z) {
  z.state = 'shuffle'; z.stateT = 0;
  z.shuffle = { t: 0, every: rt.CFG.shuffleEvery || 2, win: rt.CFG.shuffleWin || 0.4, dur: rt.CFG.shuffleDur || 5.5, gold: 0, locked: false };
  z.pat = 'shuffle';
  changeBossShape(z, true);
  bossCue(z, 'jade', 'shuffle');
}
function changeBossShape(z, gold) {
  if (!z) return;
  z.shape = rt.otherShape(z.shape);
  z.shuffle = z.shuffle || {};
  if (gold) {
    z.shuffle.gold = z.shuffle.win || 0.4;
    z.rimFlash = z.shuffle.gold;
    playAudio('bell', 0, z.shape);
  }
  refreshBossGlyphs(z);
}
/** Pattern states; returns true/false like stepBoss, or null when the state is not a pattern state. */
function stepBossPat(z, dt) {
  const P = bossPat();
  const st = z.state;
  syncHunterSoulAnim(z, rt);
  stepHunterPresence(rt, z, dt);
  const soulRes = stepHunterSoul(rt, z, dt, { startSweep: startSweep, startSlam: startSlam, P: P });
  if (soulRes !== null) return soulRes;
  stepExecutionMarker(rt, z, dt);
  if (st === 'groggy') return true;
  if (st === 'phase3Ult') { return stepPhase3Ult(rt, z, dt, { spawnShot, heroHurt, heroHurtForce }); }
  if (st === 'dungeonGimmick') {
    return stepDungeonGimmick(rt, z, dt, { bossCue, spawnZoneSpirit, clearZoneSpirits, spawnShot, bossPoise, applyVulnStack, heroHurt, heroHurtForce });
  }
  /* §4.4 합 겨루기: 3합. 1.2초 안에 뜬 무늬를 그으면 한 합, 늦으면 주인공이 밀리고 피해 1. */
  if (st === 'clash') {
    const c = z.clash;
    if (!c) { z.state = 'walk'; z.stateT = 0; return true; }
    c.t += dt;
    if (c.t >= c.win) clashRoundFail(z, false);
    return true;
  }
  /* §4.4 흉내: 0.8초 뒤, 주인공이 방금 그은 궤적을 그대로 따라 돌진한다. */
  if (st === 'mimicTele') {
    z.mimic.t += dt;
    if (z.mimic.t >= z.mimic.tele) {
      z.state = 'mimicCharge'; z.stateT = 0; z.mimic.t = 0; z._trailT = 0;
      if (rt.audio) { if (rt.audio.bossCharge) rt.audio.bossCharge(); else rt.audio.slash(); }
      const m = z.mimic;
      rt.makeBossSlash({ x: z.x, z: z.z }, { x: z.x + m.dir.x * 7.5, z: z.z + m.dir.z * 7.5 }, { width: 2.9, height: 0.9 });
      rt.bossFx.pushChargePoint(z.x, z.z);
    }
    return true;
  }
  if (st === 'mimicCharge') {
    const m = z.mimic;
    m.t += dt;
    const sp = rt.CFG.mimicSpeed || 16;
    const nx = z.x + m.dir.x * sp * dt, nz = z.z + m.dir.z * sp * dt;
    const ca = rt.clampPointToArena(nx, nz, 1.2);
    z.x = ca.x; z.z = ca.z;
    z._trailT = (z._trailT || 0) + dt;
    if (z._trailT >= 0.028) { z._trailT = 0; rt.bossFx.pushChargePoint(z.x, z.z); }
    const escMimic = !!(!(rt.S.lastDash && rt.S.lastDash.exhausted) && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > z.r + 0.95);
    if ((rt.S.hitIframe || 0) <= 0 && !escMimic && rt.dist(z, rt.S.hero) < z.r + 0.8) heroHurtForce(22, '흉내에 베였습니다.', { vuln: true });
    if (m.t >= m.dur) { if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnShockwaveDust) rt.three.vfx3d.spawnShockwaveDust(z.x, z.z, { r0: 0.9, r1: 4.2, reducedMotion: !!(rt.reducedMotion && rt.reducedMotion()) }); z.state = 'walk'; z.stateT = 0; z.mimic = null; }
    return true;
  }
  /* §4.4 무늬 뒤석기: 2초마다 무늬가 바뀐다. 금빛 0.4초에 그으면 고정된다(고정은 cutSpirit에서). */
  if (st === 'shuffle') {
    const s = z.shuffle;
    if (!s) { z.state = 'walk'; z.stateT = 0; return true; }
    s.t += dt;
    if (s.gold > 0) s.gold = Math.max(0, s.gold - dt);
    if (z.rimFlash > 0) z.rimFlash = Math.max(0, z.rimFlash - dt);
    if (!s.locked && s.t >= s.every) { s.t = 0; changeBossShape(z, true); }
    if (z.stateT >= s.dur) { z.state = 'walk'; z.stateT = 0; z.shuffle = null; }
    return true;
  }
  if (st === 'kiai') {
    const K = P.kiai, T = z.kiai.t;
    if (!z.kiai.open && z.stateT >= T - kiaiWin(K)) {
      z.kiai.open = true;
      if (!z.kiai.lock && rt.audio && rt.audio.gong) rt.audio.gong();
    }
    if (z.stateT >= T + K.grace) {
      /* v399: 중복 2D 링·이중 균열 제거 -> 선명한 3D 충격파 + 단일 지면 균열 + 광원·스파크 */
      rt.bossFx.triggerKiaiBurst(z.x, z.z, false);
      if (rt.three) {
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.8, z.z, { color: 0xff4234, intensity: 8.2, duration: 0.38, distance: 20 });
        if (rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 1.0, r1: 5.8, colorHex: 0xff4234, coreHex: 0xffe4b8, dur: 0.44 });
        if (rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 14, { color: 0xff7838, speed: 8.8 });
        rt.triggerGroundCrackHeat(z.x, z.z, 5.4, 0xff4234);
      }
      playAudio('bossSlam');
      rt.S.fogPulse = Math.max(rt.S.fogPulse || 0, 0.55);
      /* §3.4 대응 2개: 기물 뒤에 숨었으면(기물·보스 선분 0.8m 안) 피해 1로 경감. */
      const cover = totemCover(z);
      heroHurtForce(cover ? 15 : K.dmg, '귀물의 기합에 휩쓸렸습니다.', { note: cover });
      z.state = 'walk'; z.stateT = 0; z.kiai = null;
    }
    return true;
  }
  if (st === 'slamTele') {
    if (!z._warnTicked && z.stateT >= z.slam.tele * 0.78) {
      z._warnTicked = true;
      playAudio('bell', 0, 'vline');
    }
    /* v0.50: 순간이동 대신 마지막 0.38초 동안 포물선 도약 후 내려찍기 */
    const leapDur = Math.min(0.38, z.slam.tele * 0.42);
    const leapStart = Math.max(0, z.slam.tele - leapDur);
    if (z.stateT >= leapStart && z.stateT <= z.slam.tele) {
      const lu = rt.clamp((z.stateT - leapStart) / Math.max(0.01, leapDur), 0, 1);
      const sx = z.slam.fromX != null ? z.slam.fromX : z.x;
      const sz = z.slam.fromZ != null ? z.slam.fromZ : z.z;
      const ca = rt.clampPointToArena(sx + (z.slam.x - sx) * lu, sz + (z.slam.z - sz) * lu, 1.2);
      z.x = ca.x; z.z = ca.z;
      z.leapY = Math.sin(lu * Math.PI) * 3.8;
    } else {
      z.leapY = 0;
    }
    if (z.stateT > z.slam.tele) {
      const L = P.slam;
      z.x = z.slam.x; z.z = z.slam.z; z.leapY = 0; z._warnTicked = false;
      if (z.hidden) revealBoss(z);
      rt.bossFx.triggerSlamImpact(z.x, z.z, L.r);
      if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnShockwaveDust) rt.three.vfx3d.spawnShockwaveDust(z.x, z.z, { r0: 1.1, r1: Math.max(4.4, (L.r || 3.4) * 1.35), reducedMotion: !!(rt.reducedMotion && rt.reducedMotion()) });
      if (rt.three) {
        const sr = L.r || 3.4;
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.4, z.z, { color: 0xff8a2a, intensity: 8.5, duration: 0.34, distance: 16 });
        if (rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.8, r1: sr, colorHex: 0xff542e, coreHex: 0xfff0c4, dur: 0.42 });
        if (rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 14, { color: 0xff923e, speed: 9.0 });
        rt.triggerGroundCrackHeat(z.x, z.z, sr * 1.35, 0xff6230);
      }
      /* 주인공 일섬 동급의 3D 교차 수묵 검기 + 먹파편 + 붉은 광원 폭발 */
      rt.makeBossSlash({ x: z.x - L.r * 0.85, z: z.z - L.r * 0.45 }, { x: z.x + L.r * 0.85, z: z.z + L.r * 0.45 }, { width: 2.6, height: 1.05 });
      rt.makeBossSlash({ x: z.x - L.r * 0.45, z: z.z + L.r * 0.85 }, { x: z.x + L.r * 0.45, z: z.z - L.r * 0.85 }, { width: 2.4, height: 0.9 });
      addShake(0.72);
      if (rt.audio) { if (rt.audio.bossSlam) rt.audio.bossSlam(); else rt.audio.explode(); }
      /* v0.52 다단 패턴: 2페이즈 또는 4장 이상에서는 착지 지점 양옆에 여진 장판 2개 추가 */
      if (z.phase2 || (rt.S.stageNo || 1) >= 4) {
        const baseA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
        [-0.75, 0.75].forEach(function (off) {
          const ha = baseA + off;
          const hp = rt.clampPointToArena(z.x + Math.cos(ha) * (L.r + 1.4), z.z + Math.sin(ha) * (L.r + 1.4), 1.5);
          spawnHazard(hp.x, hp.z, 2.1, 0.82);
        });
      }
      const d = rt.dist(z, rt.S.hero);
      if (d <= L.r) {
        const escapingSlam = !!(!(rt.S.lastDash && rt.S.lastDash.exhausted) && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > L.r);
        if (escapingSlam) bossJustDodge(z);
        else {
          const k = d > 0.01 ? d : 1;
          const kb = rt.clipBound({ x: rt.S.hero.x + (rt.S.hero.x - z.x) / k * 2.2, z: rt.S.hero.z + (rt.S.hero.z - z.z) / k * 2.2 });
          rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
          if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
          heroHurtForce(L.dmg, '내려찍기에 맞았습니다.', { vuln: true });
        }
      }
      if (z.state === 'slamTele') { spawnHunterSlamCrack(rt, z); if (!hunterAttackEnded(z, rt.S, 'slam', L.stun)) { z.state = 'stun'; z.stateT = 0; z.stunT = L.stun; triggerBossPunishWindow(rt, z, L.stun); } }
    }
    return true;
  }
  const _gimmickRes = stepBossGimmick(z, dt, P);
  if (_gimmickRes !== null) return _gimmickRes;
  if (st === 'clones') {
    const C = P.clones;
    ensureCloneSpirits(z);
    z.bellT = (z.bellT || 0) - dt;
    if (z.bellT <= 0) {
      z.bellT = C.bell;
      const sp = rt.livingMarks().find(function (m) { return m.target === z; });
      if (sp) rt.ringSpiritBell(sp);
      z.ping = 0.6;
    }
    if (z.ping > 0) z.ping -= dt;
    if (z.stateT > C.t) { endClones(z); startCharge(z); }
    return true;
  }
  if (st === 'veil') {
    const V = P.veil;
    rt.S.fogPulse = Math.max(rt.S.fogPulse || 0, 0.7);
    z.bellT = (z.bellT || 0) - dt;
    if (z.bellT <= 0) {
      z.bellT = V.bell * (rt.relicOn(rt.save, 'eye') ? 0.8 : 1);
      const w = rt.viewBox().width;
      const p = rt.projectXZ(z.x, z.z, 1.5);
      if (rt.audio) rt.audio.bell(rt.clamp((p.x / Math.max(1, w)) * 2 - 1, -1, 1), z.shape);
      z.ping = 0.6;
    }
    if (z.ping > 0) z.ping -= dt;
    if (z.stateT > V.t) bossAmbush(z);
    return true;
  }
  if (st === 'volleyTele') {
    const vDur = z.volleyTele || P.volley.tele;
    if (!z._warnTicked && z.stateT >= vDur * 0.78) {
      z._warnTicked = true;
      playAudio('bell', 0, 'vline');
    }
    if (z.stateT > vDur) {
      z._warnTicked = false;
      const Vo = P.volley, gold = z.volleyGold || {};
      if (!Object.keys(gold).length) {
        while (Object.keys(gold).length < Math.min(Vo.gold, Vo.n)) gold[Math.floor(Math.random() * Vo.n)] = true;
      }
      for (let i = 0; i < Vo.n; i++) {
        const a = z.aimA + (Vo.n > 1 ? (i / (Vo.n - 1) - 0.5) : 0) * Vo.spread * 2;
        spawnBossShot(z, a, !!gold[i]);
      }
      z.volleyGold = null;
      rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
      if (rt.three && rt.three.lights) rt.three.lights.burst(z.x, 1.4, z.z, { color: 0xe64532, intensity: 4.0, duration: 0.3 });
      if (rt.audio) { if (rt.audio.bossVolley) rt.audio.bossVolley(); else rt.audio.slash(); }
      z.state = 'walk'; z.stateT = 0;
    }
    return true;
  }
  if (st === 'chant') {
    if (z.stateT > (z.chantT || P.chant.t)) {
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.8, r1: Math.min(10, rt.arenaR()), colorHex: 0x4eead0, dur: 0.65 });
      /* §3.4 대응 2개: 무늬 3개 중 2개 이상을 끊었으면 피해 1. */
      const broken = z.chant ? z.chant.i : 0;
      heroHurtForce(broken >= 2 ? 18 : P.chant.dmg, '영창이 터졌습니다.', { note: broken >= 2 });
      z.state = 'walk'; z.stateT = 0; z.chant = null;
    }
    return true;
  }
  if (st === 'sealing') {
    /* 封 글자가 다 번질 때까지 기다렸다가 쓰러진다. */
    if (z.stateT > 0.8) rt.killZombie(z, rt.S.lastDash);
    return true;
  }
  if (st === 'seal') {
    if (z.stateT > P.seal.t) {
      /* v0.52 버그 수정: 봉인 실패 시 HP=0에 고착되지 않도록 최대 HP의 22%를 회복하고 전투 복귀 */
      const recover = Math.max(4, Math.ceil((z.maxHp || 18) * 0.22));
      z.hp = recover;
      z.hpTrail = recover;
      z.state = 'walk'; z.stateT = 0;
      z.shape = z.seq[z.seqI] || z.seq[0];
      refreshBossGlyphs(z);
      rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
      rt.toast('귀물이 기력을 되찾았습니다 (+' + recover + ' 체력)');
    }
    return true;
  }
  return null;
}
/** Damage that the dash does not dodge (the kiai blast, a broken chant, a fake's counter, the closing barrier).
    v0.29 §3.4 공정성: 피격 무적 중에는 연쇄로 발동하지 않고, 판에서 처음 맞는 큰 피해는 1로 깎는다. */
const {
  heroHurtForce, totemCover, bossJustDodge, bossPoise, bossGroggy, endBossSide,
  kiaiTap, startClones, popClone, endClones, startVeil, revealBoss, bossAmbush,
  veilStroke, dashAtBoss, spawnBossShot, spawnBossWave, reflectGoldShots, stepReflectedShot,
  startShrink, makePillarObj, breakPillar, endShrink, stepShrink,
  startSeal, sealStroke, chantStroke, triggerPhaseCut, makeSignature,
  startFinaleTrial, startInkRite, stepInkRite, bossPhaseCheck, bossBannerInfo
} = createBossPhaseRites({
  $, rt, playAudio, addShake, addGoldEdge, addCamPunch,
  bossPat, bossCfg, bossHasNewGimmick, calcHeroDamage, noteHit, mirrorSave,
  heroHurt, spawnShot, spawnZoneSpirit, clearZoneSpirits, clearOrbitSpirits,
  refreshBossGlyphs, ensureCloneSpirits, showBattleQuote, showBossCard,
  notePatSeen, bossCue, startBossPattern, applyVulnStack, bossActiveShape,
  bossMinions, triggerSafeImpactFrame, addDirRecoil, addDirCamPunch, kiaiWin, codexMon, removeSceneObj, startSlam
});
const { stepBossGimmick } = createBossGimmickStep(rt, {
  heroHurt, heroHurtForce, notePatSeen, applyVulnStack, clearZoneSpirits,
  spawnDonutZoneSpirit, spawnPizzaSafeSpirit, bossJustDodge,
  bossPoise, spawnBossShot, spawnBossWave
});
const { drawBossPat } = createBossOverlay(rt, {
  bossPat, kiaiWin, bossMinions, reflectReady, bossPatList, bossBannerInfo
});
function maybeEnd() {
  if (!rt.S || rt.S.won || rt.S.lost || !rt.S.playing) return;
  if (rt.S.hp <= 0) { rt.endRun(false, rt.challengeOf(rt.S.challenge) ? rt.challengeOf(rt.S.challenge).name + '에서 쓰러졌습니다.' : '귀물에게 닿았습니다.'); return; }
  if (rt.S.challenge) { rt.challengeProgress(); return; }
  if (rt.S.boss && !rt.S.boss.alive) { if ((rt.S.bossFinishT || 0) > 0) return; if (rt.onBossTutEvent) rt.onBossTutEvent('defeat'); rt.endRun(true, '귀물을 베었습니다.'); }
}


  /* v645: 시그니처 반격 창 — 금빛만 타격 직전 0.30초 탭 패링, 붉은색은 가드 불가, 옥빛은 기믹 전용 */
  const _origKiaiTap = kiaiTap;
  const _wrappedKiaiTap = function () {
    const _dgBoss = rt.S && rt.S.boss;
    if (_dgBoss && _dgBoss.alive && _dgBoss.state === 'dungeonGimmick' && _dgBoss.dg) {
      const res = resolveSignatureTap(rt, _dgBoss, function (reason) {
        const ok = breakDungeonGimmick(rt, _dgBoss, { bossCue, spawnZoneSpirit, clearZoneSpirits, spawnShot, bossPoise, applyVulnStack, heroHurt }, reason);
        if (ok && rt.S) rewardStamina(rt.S);
        return ok;
      });
      if (res && res.handled) return res;
    }
    return _origKiaiTap.apply(this, arguments);
  };
  const _origDashAtBoss = dashAtBoss;
  const _wrappedDashAtBoss = function () {
    const _dgBoss = rt.S && rt.S.boss;
    if (_dgBoss && _dgBoss.alive && _dgBoss.state === 'dungeonGimmick' && _dgBoss.dg) {
      resolveSignatureDash(rt, _dgBoss, function (reason) {
        return breakDungeonGimmick(rt, _dgBoss, { bossCue, spawnZoneSpirit, clearZoneSpirits, spawnShot, bossPoise, applyVulnStack, heroHurt }, reason);
      });
    }
    return _origDashAtBoss.apply(this, arguments);
  };
  return { applySkin, bossCfg, calcHeroDamage, bossHasNewGimmick, bossMinions, bossPat, bossPatList, bossPhaseCheck, bossPoise, bossVisualOf, breakPillar, breakTotem, chantStroke, clashStroke, clearOrbitSpirits, cloneHeld, codexBoss, codexEvo, codexMon, dashAtBoss: _wrappedDashAtBoss, drawBossPat, endBossSide, endShrink, goldShotMaterial, hazardGeo, hazardPool, heroHurt, heroHurtForce, onHeroHurtFx, beginHeroDeath, kiaiTap: _wrappedKiaiTap, kiaiWin, makePillarObj, makeReflectMesh, makeTotemObj, maybeEnd, mirrorSave, noteHit, notePatSeen, popClone, reflectGoldShots, reflectReady, refreshBossGlyphs, releaseShotMesh, relicDmgAdd, revealBoss, rhythmTap, sealStroke, shotGeo, shotMaterial, shotPool, showBossCard, spawnHazard, spawnShot, startBossPattern, startSeal, stepBoss, stepBossSummons, stepEnemySpecial, stepHazards, stepReflects, stepShots, stepShrink, summonDodgeTarget, syncBossOrbitSpirits, totemPool, trailMaterial, veilStroke };
}
