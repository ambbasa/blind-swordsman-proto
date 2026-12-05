import { createTrial, advanceTrial } from './actTrials.js?v=v387';
import { newSignature, signatureHint, tickSignature } from './signatureRites.js?v=v387';
import { createBossGimmickStep } from './bossGimmickStep.js?v=v387';
import { createBossOverlay } from './bossOverlay.js?v=v387';
import { createBossProjectiles } from './bossProjectiles.js?v=v387';
/* v2/js/modules/bossEngine.js — 심안: 묵검 v1.26 보스 AI · 19종 패턴/기믹 엔진 */

export function createBossEngine(rt) {
  const $ = rt.$;
  function playAudio(method) {
    if (rt.audio && rt.audio[method]) rt.audio[method].apply(rt.audio, Array.prototype.slice.call(arguments, 1));
  }
  function addShake(val) {
    if (rt.S) rt.S.shake = Math.max(rt.S.shake || 0, val);
  }
  function addGoldEdge(val) {
    if (rt.S) rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, val);
  }
  function addCamPunch(val) {
    if (rt.S && val > 0) rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, val));
  }
  function triggerSafeImpactFrame(dur) {
    if (!rt.S || (rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) return;
    const now = rt.S.elapsed || 0;
    /* WCAG 2.3.1: 초당 3회 이하 플래시 상한(최소 0.34초 간격) */
    if (now - (rt.S._lastFlashT || -9) < 0.34) return;
    rt.S._lastFlashT = now;
    rt.S.impactFrameT = Math.max(rt.S.impactFrameT || 0, dur);
  }
  function removeSceneObj(obj) {
    if (!obj) return;
    if (rt.art && rt.art.disposeChar) rt.art.disposeChar(obj);
    if (rt.three && rt.three.scene) rt.three.scene.remove(obj);
  }
  function detachSceneObj(holder, key) {
    const k = key || 'obj';
    if (holder && holder[k]) { removeSceneObj(holder[k]); holder[k] = null; }
  }
function stepBoss(z, dt) {
  if (!z || !z.alive || !rt.S) return false;
  if ((z.slowT || 0) > 0) dt *= 0.72;
  const B = (rt.S.stage && rt.S.stage.boss) || {};
  const bt = rt.bossTiming();
  const walkT = bt.walkT, teleT = bt.teleT, chargeSp = bt.chargeSp, chargeT = bt.chargeT, stunT = bt.stunT;
  z.state = z.state || 'walk';
  z.stateT = (z.stateT || 0) + dt;
  z.combatT = (z.combatT || 0) + dt;
  const _wantEnr = z.combatT >= 60 ? Math.min(3, 1 + Math.floor((z.combatT - 60) / 20)) : 0;
  if (_wantEnr > (z.enrageStacks || 0)) {
    z.enrageStacks = _wantEnr;
    rt.showJudge('보스 광폭화 ' + _wantEnr + '중첩! (+' + (_wantEnr * 15) + '% 피해)');
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }
  // The run clock pauses during the seal; its timeout must use the boss clock.
  if (z.state === 'seal' || z.state === 'sealing') return stepBossPat(z, dt);
  /* v2.01: 보스 HP가 0 이하이면 한붓별(★) 제스처 봉인 없이 즉시 처치 */
  if (z.hp <= 0.001) { z.hp = 0; if (rt.killZombie) rt.killZombie(z, rt.S.lastDash); return true; }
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
      rt.showJudge(signatureHint(signature));
      if (signature.kind === 'sheath' && signature.beat === 3) signature.releaseAt = rt.now();
      if (signature.beat === 1) playAudio('gong'); else playAudio('bell', 0, 'bolt');
    }
    if (signature.kind === 'lamps' && beat === 1 && (signature.beat === 2 || outcome)) {
      rt.three?.shaderFx3d?.spawnInkBloom?.(signature.target.x, signature.target.z, { r: 2.4, dur: 0.65, tintHex: 0xbc91d2 });
    }
    if (signature.kind === 'sheath' && beat === 0 && signature.beat === 1) {
      rt.three?.vfx3d?.spawnSparks?.(rt.S.hero.x, rt.S.hero.z, 12, {color:0xffc85a,speed:3});
    }
    if (signature.kind === 'pearls' && signature.tracking && (signature.pulse < pulse || outcome === 'hit')) {
      const p = signature.lastPulse || signature.target;
      rt.three?.shaderFx3d?.spawnShockwave(p.x,p.z,{r0:0.2,r1:1.65,colorHex:0x85d8db,dur:0.42});
    }
    if (!outcome) return true;
    if (signature.kind === 'shoulder') {
      z._strikeFxT = 0.34; z._strikeAnim = 'sweep';
      const a = signature.angle + signature.side * Math.PI / 2;
      rt.three?.shaderFx3d?.spawnDryBrushSlash?.(z.x,z.z,z.x+5*Math.cos(a),z.z+5*Math.sin(a),{kind:'boss',dur:0.32});
    }
    if (signature.kind === 'bell' && outcome === 'clear') {
      rt.three?.vfx3d?.spawnSparks(z.x, z.z, 28, {color: 0xffbd54, speed: 4});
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
      rt.addCharge(15); playAudio('gong');
      rt.three?.vfx3d?.spawnSwirl(z.x, z.z, { r0: 1.2, r1: 5, accentHex: 0xffcc62, dur: 0.55 });
      rt.showJudge(signature.name + ' 완파 · ' + opening + '초 빈틈!');
    } else {
      if (outcome === 'hit') {
        if (signature.failureHint) rt.showJudge(signature.failureHint);
        heroHurtForce(32, signature.failureHint || signature.name + ' 피격');
      }
      else rt.showJudge(signature.kind === 'pearls' ? '반납 기회 종료' : '회피 · 빈틈 없음');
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
          if (rt.three && rt.three.vfxLab) rt.three.vfxLab.spawnSpiralWard(z.x, z.z, { r: 4.4, speed: 2.3 });
          if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.4, r1: 4.6, colorHex: 0xffe082, dur: 0.32 });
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
        if (rt.three && rt.three.vfxLab) rt.three.vfxLab.spawnSpiralWard(z.x, z.z, { r: 4.5, speed: 1.9 });
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 1.0, r1: 4.8, accentHex: 0xffe078, dur: 0.48 });
        if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.4, r1: 5.2, colorHex: 0xffe078, dur: 0.42 });
        rt.showJudge(t.name + ' 완파 · 3초 빈틈!');
      } else {
        heroHurtForce(32, t.name + ' 파훼 실패');
        if (z.hp <= z.maxHp * 0.10 + 0.001) z.finaleRetryAt = rt.S.elapsed + 2.5;
      }
      rt.telemetry.event('boss_trial', { stage: rt.S.stageNo, phase: z.phase, clean: result });
    }
    return true;
  }
  if (z.inkRite) return stepInkRite(z);
  if (z.openUntil > rt.S.elapsed) return true;
  const pats = bossPatList(z);
  if (pats) {
    if (z.cue) z.cue.t += dt;
    const h = stepBossPat(z, dt);
    if (h !== null) return h;
  }
  if (z.state === 'walk') {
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
          if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.5, r1: 3.3, colorHex: 0xff5238, dur: 0.34 });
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
          rt.showJudge('근접 파동 · 이탈!');
          if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 3.2, r1: 0.6, colorHex: 0xff7852, dur: 0.54 });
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
    const _hdAtk = rt.S.hero ? rt.dist(z, rt.S.hero) : 99;
    const _atkRange = Math.max(4.2, (z.r || 1.25) + 2.9);
    const _minWalk = z.firstWalk ? 0.35 : 0.25;
    const _inAtkRange = !(z.stun > 0) && _hdAtk <= _atkRange && z.stateT >= _minWalk;
    if (_inAtkRange && (z._meleeStreak || 0) < 2) {
      /* boss-design & attack-tell(pose-audio): 근접 사거리 진입 시 일반 공격(평타) 2회 후 스킬 교대 */
      z._meleeStreak = (z._meleeStreak || 0) + 1;
      z.firstWalk = false;
      const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      z.state = 'melee';
      z.stateT = 0;
      z._strikeFxT = 0;
      z._strikeAnim = 'wind';
      z.melee = {
        aimA: aimA,
        tell: 0.42,
        dur: 0.86,
        hit: false,
        range: Math.max(5.8, _atkRange + 1.6),
        halfArc: 1.45,
        dmg: Math.round((rt.CFG.bossDmg || 25) * 0.72)
      };
      if (rt.audio && rt.audio.teleCue) rt.audio.teleCue('danger'); else if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
      return true;
    }
    const _closingForMelee = _hdAtk <= 7.5 && (z._meleeStreak || 0) === 0 && z.stateT < 4.0;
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
      return false;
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
    return false;
  }
  if (z.state === 'melee') {
    const m = z.melee;
    if (!m) { z.state = 'walk'; z.stateT = 0; return true; }
    /* v351 Track A-1 (attack-tell + parry-guard): 패링 창(0.22s) 개시 순간 백금 섬광 + 금속 신호음 */
    if (!m.hit && !m._glintFired && (m.tell - z.stateT) <= 0.22) {
      m._glintFired = true;
      z._strikeFxT = 0.56;
      z._strikeAnim = 'strike';
      const gx = z.x + Math.cos(m.aimA) * 1.45, gz = z.z + Math.sin(m.aimA) * 1.45;
      if (rt.audio && rt.audio.teleCue) rt.audio.teleCue('parry');
      if (rt.three && rt.three.lights) rt.three.lights.burst(gx, 1.75, gz, { color: 0xfff4d4, intensity: 6.5, duration: 0.20, distance: 10 });
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(gx, gz, 10, { color: 0xfff6dc, speed: 6.8 });
    }
    if (!m.hit && z.stateT >= m.tell) {
      m.hit = true;
      const sx = z.x + Math.cos(m.aimA) * 1.6;
      const sz = z.z + Math.sin(m.aimA) * 1.6;
      if (rt.audio && rt.audio.slash) rt.audio.slash(0.70, 0);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(sx, sz, 14, { color: 0xffc86b, speed: 6.4 });
      if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(sx, sz, { r0: 0.6, r1: Math.min(4.6, (m.range || 5.8) * 0.65), colorHex: 0xff5a3c, coreHex: 0xffe4b8, dur: 0.26 });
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
          if ((rt.S._bossDashSpamN || 0) < 3 && rt.S.dash && rt.S.dash.to) {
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
            const hurtOk = heroHurtForce(m.dmg, '보스의 일반 공격에 맞았습니다.', { vuln: false, pierceWard: true });
            outcome = hurtOk ? 'hit' : ('blocked(hitIf=' + (rt.S.hitIframe || 0).toFixed(2) + ')');
            if (hurtOk) {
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
    if (z.stateT >= m.dur) {
      z.melee = null;
      z.state = 'walk';
      z.stateT = 0;
    }
    return true;
  }
  if (z.state === 'telegraph') {
    const durT = teleT * (z.teleMul || 1);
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
    /* v284: 돌진 간발 회피는 연타 스팸 중이 아닌 진짜 이탈 일섬일 때만 인정 */
    const notSpamDash = (rt.S._bossDashSpamN || 0) < 3;
    const escapeDash = !!(notSpamDash && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > z.r + 0.95);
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
      z.state = 'stun'; z.stateT = 0;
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
function stepEnemySpecial(z, dt, d, frozen, zsp) {
  if (!rt.S || z.isBoss || frozen) return false;
  const kd = rt.CFG.zombieTypes[z.type];
  if (!kd) return false;
  /* v360: 무당 혈막 지속 시간 및 이속 버프 */
  if ((z._wardShieldT || 0) > 0) {
    z._wardShieldT = Math.max(0, z._wardShieldT - dt);
    if (z._wardShieldT <= 0) z._wardShield = 0;
  }
  const wardSpd = (z._wardShield > 0) ? 1.18 : 1.0;
  /* Same walking rule as the basic kinds: tempo, early slow-down, ice slow, and a stop while flinching. */
  const sp = z.flinchT > 0 ? 0 : zsp * kd.speed * wardSpd * rt.slowMulOf(z) * rt.terrainSlowMul(z);
  const ux = (rt.S.hero.x - z.x) / (d || 1), uz = (rt.S.hero.z - z.z) / (d || 1);

  /* v360: 무당 원귀(mudang_wraith) — 6.2초마다 주변 아군 최대 3체에게 주홍 혈막(1회 피해 50% 경감 + 이속 +18%) 부여 */
  if (z.artKey === 'mudang_wraith') {
    z._chantCd = (z._chantCd == null ? 3.2 : z._chantCd) - dt;
    if (z._chantCd <= 0 && d <= 12.5) {
      z._chantCd = 6.2;
      z.throwAnimT = 0.48;
      let buffed = 0;
      (rt.S.zombies || []).forEach(function (ally) {
        if (!ally || !ally.alive || ally === z || ally.isBoss || buffed >= 3) return;
        if (Math.hypot(ally.x - z.x, ally.z - z.z) <= 5.4) {
          ally._wardShield = 1;
          ally._wardShieldT = 4.2;
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(ally.x, ally.z, 5, { color: 0xff5a50, speed: 3.4 });
          buffed++;
        }
      });
      if (buffed > 0) {
        if (rt.audio && rt.audio.buffChant) rt.audio.buffChant();
        if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.4, r1: 4.8, colorHex: 0xff4a42, coreHex: 0xffd2a8, dur: 0.36 });
      }
    }
  }

  /* v360: 장산범(jangsanbeom, brute) — 4.6초마다 측면 36도 우회 도약 매복(패링 가능) */
  if (z.artKey === 'jangsanbeom' && z.type === 'brute') {
    z._leapCd = (z._leapCd == null ? 2.4 : z._leapCd) - dt;
    if ((z.dashPhase || 0) > 0) {
      z.dashPhase -= dt;
      const lx = z._leapUx != null ? z._leapUx : ux;
      const lz = z._leapUz != null ? z._leapUz : uz;
      z.x += lx * 5.8 * dt;
      z.z += lz * 5.8 * dt;
      return true;
    }
    if ((z.windT || 0) > 0) {
      z.windT -= dt;
      if (z.windT <= 0) {
        const ang = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x) + ((z.id % 2 ? 1 : -1) * 0.42);
        z._leapUx = Math.cos(ang);
        z._leapUz = Math.sin(ang);
        z.dashPhase = 0.25;
      }
      return true;
    }
    if (z._leapCd <= 0 && d >= 3.0 && d <= 7.2 && z.flinchT <= 0) {
      z._leapCd = 4.6;
      z.windT = 0.34;
      if (rt.audio && !rt.qa.noDelay && rt.audio.drum) rt.audio.drum();
      return true;
    }
  }

  if (kd.dashSpeed) {
    z.dashCd = (z.dashCd || 0) - dt;
    if ((z.dashPhase || 0) > 0) {
      z.dashPhase -= dt;
      const dx = z._dashUx != null ? z._dashUx : ux;
      const dz = z._dashUz != null ? z._dashUz : uz;
      z.x += dx * kd.dashSpeed * dt;
      z.z += dz * kd.dashSpeed * dt;
      /* v360: 삼족오(samjoko) — 1차 돌진 종료 직후 V자 꺾기 2연속 급강하 */
      if (z.dashPhase <= 0 && z.artKey === 'samjoko' && !z._samjoko2nd) {
        z._samjoko2nd = true;
        z.windT = 0.22;
        z._dashUx = null; z._dashUz = null;
      } else if (z.dashPhase <= 0 && z.artKey === 'imugi_kin') {
        if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.35, r1: 2.8, colorHex: 0x42ffd4, coreHex: 0xd8fff8, dur: 0.28 });
        if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 10, { color: 0x62f5dc, speed: 6.0 });
      }
      return true;
    }
    /* Crouch first: it stands still with a red rim, then runs. */
    if ((z.windT || 0) > 0) {
      z.windT -= dt;
      if (z.windT <= 0) {
        z.dashPhase = kd.dashT || 0.3;
        z._dashUx = ux; z._dashUz = uz;
      }
      return true;
    }
    if (z.dashCd <= 0 && d < (kd.dashRange || 7.5) && d > 1.1) {
      z.dashCd = kd.dashCd || 3.4;
      z.windT = kd.windT || 0.35;
      z._samjoko2nd = false;
      if (rt.audio && !rt.qa.noDelay && rt.audio.drum) rt.audio.drum();
      return true;
    }
    z.x += ux * sp * dt; z.z += uz * sp * dt;
    return true;
  }
  if (kd.throwRange) {
    z.throwCd = (z.throwCd || 0) - dt;
    if ((z.throwAnimT || 0) > 0) z.throwAnimT = Math.max(0, z.throwAnimT - dt);
    if (z.throwCd <= 0 && d <= kd.throwRange) {
      z.throwCd = kd.throwCd || 2.9;
      z.throwAnimT = 0.45;
      const _act = (rt.S && rt.S.stage && rt.actOf) ? rt.actOf(rt.S.stage.id) : 1;
      const _roster = (rt.ACT_MONSTER_ROSTER && rt.ACT_MONSTER_ROSTER[_act]) || {};
      const _mk = z.artKey || _roster.thrower || 'gwibul_bomber';
      const _st = _mk === 'cheonyeo_ghost' ? 'soul' : (_mk === 'gwibul_bomber' ? 'fire' : 'talisman');
      if (_mk === 'cheonyeo_ghost') {
        /* v360: 처녀귀신 — 좌우로 엇갈린 쌍 원혼탄 (1발은 금빛 패링 가능탄) */
        const baseA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
        spawnShot(z, { style: _st, ang: baseA - 0.16, gold: true });
        spawnShot(z, { style: _st, ang: baseA + 0.16, gold: false });
      } else {
        spawnShot(z, { style: _st });
      }
      return true;
    }
    /* 사거리 안에 들어오면 더 이상 가까이 오지 않고 제자리에 서서 공격 (너무 바짝 붙었을 때만 살짝 거리 유지) */
    const stopDist = kd.throwRange * 0.90;
    if (d > stopDist) { z.x += ux * sp * dt; z.z += uz * sp * dt; }
    else if (d < 2.6 && !(z.throwAnimT > 0)) { z.x -= ux * sp * 0.65 * dt; z.z -= uz * sp * 0.65 * dt; }
    return true;
  }
  /* v361: 장승(jangseung_stone) — 5.8초마다 반경 3.8m 결계 진동(아군 이속 +15% · 파쇄 시 기절) */
  if (z.artKey === 'jangseung_stone') {
    if ((z._stoneAuraT || 0) > 0) z._stoneAuraT = Math.max(0, z._stoneAuraT - dt);
    z._stonePulseCd = (z._stonePulseCd == null ? 3.4 : z._stonePulseCd) - dt;
    if (z._stonePulseCd <= 0 && d <= 12.0) {
      z._stonePulseCd = 5.8;
      z._stoneAuraT = 2.0;
      if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.5, r1: 3.8, colorHex: 0xb88c4a, coreHex: 0xffdf9a, dur: 0.48 });
      (rt.S.zombies || []).forEach(function (ally) {
        if (!ally || !ally.alive || ally === z || ally.isBoss) return;
        if (Math.hypot(ally.x - z.x, ally.z - z.z) <= 3.8) ally._wardShieldT = Math.max(ally._wardShieldT || 0, 1.8);
      });
    }
  }
  if (kd.blastR) {
    if ((z.fuse || 0) > 0) {
      z.fuse -= dt;
      if (z.fuse <= 0) { bomberBlast(z); return true; }
      return true;
    }
    if (d < (kd.fuseR || 2.0)) { z.fuse = kd.fuse || 0.85; rt.showJudge('자폭!'); return true; }
    z.x += ux * sp * dt; z.z += uz * sp * dt;
    return true;
  }
  return false;
}
/* §7.4 별 2: 피해 횟수 — 맞은 횟수를 센다(피격 3회 이하면 별 2). */
function noteHit() { if (rt.S) { rt.S.hits = (rt.S.hits || 0) + 1; rt.S.noHitStreak = 0; } }
/* §9.4 청동 거울: 판당 첫 피격 1회 무효. */
function mirrorSave(why) {
  if (!rt.relicOn(rt.save, 'mirror') || !rt.S || rt.S.mirrorUsed) return false;
  rt.S.mirrorUsed = true;
  rt.S.iframe = Math.max(rt.S.iframe || 0, rt.CFG.iframeMs / 1000);
  addGoldEdge(0.2);
  rt.showJudge('거울이 막았다');
  if (rt.three && rt.three.shaderFx3d && rt.S && rt.S.hero) {
    rt.three.shaderFx3d.syncHeroShield(rt.S.hero.x, rt.S.hero.z, false, true);
    rt.three.shaderFx3d.spawnShockwave(rt.S.hero.x, rt.S.hero.z, { r0: 0.8, r1: 4.4, colorHex: 0x62e8c8, coreHex: 0xfff8dc, dur: 0.40 });
  }
  playAudio('parry');
  rt.telemetry.event('relic', { id: 'mirror', stage: rt.S.stageNo, why: why || null });
  return true;
}
/* §9.4 거꾸로 된 탑: 받는 피해 +10 */
function relicDmgAdd() { return rt.relicOn(rt.save, 'tower') ? 10 : 0; }
/* v2.29 1~16장 적 공격력 스케일(1.00x → 2.20x) + 모드 배율 + 취약 중첩(+25%/+50%) 단일 피격 계산 */
function enemyAtkScale() {
  const st = rt.S && rt.S.stage;
  const stNo = (rt.S && rt.S.stageNo) || 1;
  if (stNo <= 16) return 1 + (stNo - 1) * 0.08;
  const dScale = (st && st.dmgScale) ? Math.min(1.6, st.dmgScale) : (1 + Math.floor((stNo - 16) / 6) * 0.12);
  return +(2.2 * dScale).toFixed(3);
}
function calcHeroDamage(n) {
  const scaled = Math.max(1, Math.round((n || 10) * enemyAtkScale()));
  const base = Math.round((rt.modeDmg(scaled) + relicDmgAdd()) * ((rt.S && rt.S.altarTakenMul) || 1));
  const vSt = (rt.S && (rt.S.vulnStacks || 0) > 0 && (rt.S.vulnT || 0) > 0) ? rt.S.vulnStacks : 0;
  const vMul = vSt >= 3 ? 2.30 : (vSt === 2 ? 1.75 : (vSt === 1 ? 1.35 : 1.0));
  const enr = (rt.S && rt.S.boss && rt.S.boss.enrageStacks) ? (1 + 0.15 * rt.S.boss.enrageStacks) : 1.0;
  return Math.max(1, Math.round(base * vMul * enr));
}
function heroHurt(n, why) {
  if (!rt.S || !rt.S.playing) return;
  if ((rt.S.iframe || 0) > 0 || rt.S.dash) return;
  if (mirrorSave(why)) return;
  noteHit();
  const dmg = rt.absorbWardDamage ? rt.absorbWardDamage(calcHeroDamage(n)) : calcHeroDamage(n);
  if (dmg <= 0) { rt.S.iframe = 0.28; rt.renderHud(); return; }
  rt.S.hp -= dmg;
  if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '-' + dmg, 'warn');
  if (rt.S.hp <= 0) rt.S.deathWhy = why || '귀물에게 닿았습니다.';
  rt.S.iframe = rt.CFG.iframeMs / 1000;
  rt.S.hitIframe = rt.CFG.iframeMs / 1000;
  rt.S.hurtFlash = rt.CFG.hurtVignette || 0.3;
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, rt.CFG.hitHitstop || 0.08);
  if (rt.three && rt.three.heroSpr && rt.art.kickChar) rt.art.kickChar(rt.three.heroSpr, 1);
  const app = $('app');
  if (app) app.classList.add('hurt');
  playAudio('drum');
  rt.renderHud();
  if (rt.S.hp <= 0) rt.endRun(false, why || '귀물에게 닿았습니다.');
}
function bomberBlast(z) {
  const kd = rt.CFG.zombieTypes.bomber || {};
  const R = kd.blastR || 2.7;
  if (rt.art && rt.art.playFx && rt.three) {
    const fx = rt.art.playFx(rt.three.scene, 'ink-splat', z.x, z.z, R);
    if (fx) rt.three.fx.push(fx);
  }
  addShake(0.5);
  if (rt.S.hero && Math.hypot(rt.S.hero.x - z.x, rt.S.hero.z - z.z) <= R + 0.5) heroHurt(kd.blastDmg || 2, '자폭하는 귀물에 닿았습니다.');
  rt.S.zombies.forEach(function (o) {
    if (o === z || !o.alive || o.isBoss) return;
    if (rt.dist(o, z) <= R + o.r) rt.hurtZombie(o, 2, 'bomb', rt.S.lastDash);
  });
  rt.hurtZombie(z, 999, 'bomb', rt.S.lastDash);
}
/* v1.55: 투사체·장판 오브젝트 풀은 bossProjectiles.js로 분리 */
const {
  shotGeo, shotMaterial, goldShotMaterial, hazardGeo, trailMaterial,
  takeShotMesh, releaseShotMesh, spawnShot, stepShots,
  takeHazardMesh, releaseHazardMesh, spawnHazard, stepHazards, bossHazards,
  shotPool, hazardPool
} = createBossProjectiles({ rt, heroHurt, heroHurtForce, stepReflectedShot: function (sh, dt) { return stepReflectedShot(sh, dt); } });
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
function applySkin(obj) {
  if (!obj || !obj.userData) return;
  const sk = rt.skinOf(rt.save);
  const rim = obj.userData.rim;
  if (rim && rim.material && rim.material.color) { rim.material.color.setHex(sk.rim); obj.userData.rimHex = sk.rim; }
  const glow = obj.userData.glow;
  if (glow && glow.material && glow.material.color) glow.material.color.setRGB(sk.glow[0], sk.glow[1], sk.glow[2]);
}
function bossVisualOf(st) {
  const v = (st && st.bossVisual) || {};
  return { var: rt.clamp(v.var != null ? v.var : 3, 0, 3), scale: rt.clamp(v.scale != null ? v.scale : 1, 0.9, 1.15) };
}
const _BQ_PORTRAIT = {
  1: 'assets/portraits/portrait_dokkaebi.webp?v=v387',
  2: 'assets/portraits/portrait_gumiho.webp?v=v387',
  3: 'assets/portraits/portrait_jeoseung.webp?v=v387',
  4: 'assets/portraits/portrait_imugi.webp?v=v387'
};
let _bqTimer = 0;
function showBattleQuote(role, actNo, speaker, text, ms) {
  const el = $('battleQuote');
  if (!el || !text) return;
  const img = $('bqPortrait'), nm = $('bqName'), tx = $('bqText');
  if (img) {
    const src = role === 'hero' ? 'assets/portraits/portrait_hero.webp?v=v387' : (_BQ_PORTRAIT[actNo] || _BQ_PORTRAIT[1]);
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
function showBossCard(st, customLine) {
  const el = $('bossCard');
  if (!el || !st) return;
  const nm = $('bossCardName'), ln = $('bossCardLine');
  const act = rt.actOf(st.id || 1);
  const bq = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
  const isActFinale = (st.id % 4) === 0;
  if (nm) nm.textContent = st.bossName || (bq && bq.title) || '귀물';
  if (ln) ln.textContent = customLine || ((isActFinale && bq && bq.enter) ? bq.enter : (st.bossLine || ''));
  el.hidden = false; el.classList.add('show');
  if (bossCardT) clearTimeout(bossCardT);
  const ms = rt.qa.noDelay ? 200 : ((isActFinale || customLine) ? 1850 : 1200);
  bossCardT = setTimeout(function () { el.classList.remove('show'); el.hidden = true; bossCardT = null; }, ms);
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
function bossPat() { return rt.CFG.bossPat || {}; }
/* §9.4 금실 칼집: 기모으기 금빛 칸 +0.1초 */
function kiaiWin(K) { return (K && K.win || 0) + (rt.relicOn(rt.save, 'sheath') ? 0.12 : 0); }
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
function summonDodgeTarget(boss) {
  const M = bossPat().summon;
  const center=rt.S.arena || rt.S.hero;
  const taken=bossMinions().map(q=>Math.atan2(q.z-center.z,q.x-center.x));
  let best = Math.random() * Math.PI * 2, bestGap = -1;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6 + Math.random() * 0.2;
    const gap = taken.reduce(function (m, t) { return Math.min(m, Math.abs(rt.angDiff(a, t))); }, Math.PI);
    if (gap > bestGap) { bestGap = gap; best = a; }
  }
  const d=rt.arenaR()-.35;
  const p={x:center.x+Math.cos(best)*d,z:center.z+Math.sin(best)*d};
  rt.inkFx.burst(p.x, p.z, rt.FX_COLORS.poison, { r1: 30, n: 6, dur: 0.4 });
  const used = bossMinions().map(function (q) { return q.shape; });
  const shape = rt.TOTEM_SHAPES.filter(function (k) { return used.indexOf(k) < 0; })[0];
  if (!shape) return null;
  const t = { id: ++rt.S._id, kind: 'zombie', type: 'totem', shape: shape, x: p.x, z: p.z, r: 0.6, alive: true, hp: 1, isTotem: true, frozen: 0, burn: 0, poison: 0, stun: 0, marked: false };
  t.edgeAngle=best;
  t.obj = makeTotemObj(shape);
  if (rt.three) rt.three.scene.add(t.obj);
  rt.placeGroup(t.obj, t.x, t.z);
  rt.S.zombies.push(t);
  rt.assignSpiritTargets();
  return t;
}
function stepBossSummons(dt) {
  const M = bossPat().summon;
  const b = rt.S && rt.S.boss;
  const inGimmick = !!(b && b.alive && (b.state === 'donut' || b.state === 'soak' || b.state === 'rhythm' || b.state === 'tether' || b.state === 'gaze' || b.state === 'pizza' || b.state === 'wardRing' || b.state === 'crossSlash' || b.state === 'meteor'));
  const keepLimit = bossHasNewGimmick() ? 1 : M.keep;
  rt.S.summonT = (rt.S.summonT || 0) - dt;
  if (!inGimmick && rt.S.summonT <= 0 && bossMinions().length < keepLimit) { rt.S.summonT = M.every; summonDodgeTarget(rt.S.boss); }
  /* 기물 혼령은 주인공이 어디로 일섬해 가든 붙어 있다 — 피할 곳이 사라지지 않게. */
  const held = rt.livingMarks().map(function (m) { return m.target; });
  bossMinions().forEach(function (q) { if (held.indexOf(q) < 0) rt.spawnSpirit({ x: q.x, z: q.z, target: q }); });
  /* 기물은 한 번에 하나씩 번갈아 쏜다: 예고(보랏빛 고리) 뒤 느린 부적 한 장. */
  const list = bossMinions();
  if (!list.length) return;
  rt.S.totemShotT = (rt.S.totemShotT == null ? M.shotEvery : rt.S.totemShotT) - dt;
  if (!rt.S.totemNext || !rt.S.totemNext.alive) { rt.S.totemI = ((rt.S.totemI || 0) + 1) % list.length; rt.S.totemNext = list[rt.S.totemI]; }
  if (rt.S.totemShotT > 0) return;
  rt.S.totemShotT = M.shotEvery;
  const t = rt.S.totemNext;
  const sh = spawnShot({ x: t.x, z: t.z }, { style: 'talisman' });
  if (sh) {
    const d = Math.hypot(rt.S.hero.x - t.x, rt.S.hero.z - t.z) || 1;
    sh.vx = (rt.S.hero.x - t.x) / d * M.shotSpeed; sh.vz = (rt.S.hero.z - t.z) / d * M.shotSpeed;
    sh.life = Math.max(sh.life, d / M.shotSpeed + 1);
  }
  rt.inkFx.burst(t.x, t.z, rt.FX_COLORS.poison, { r1: 24, n: 5, dur: 0.3 });
  rt.S.totemNext = null;
}
/* v0.29 §4.1 기물 역공: 보스가 예고 중일 때(telegraph·slamTele·volleyTele·kiai) 기물로 일섬하면
   기물이 먹 궤적이 되어 보스에게 날아간다 → 경직 1.0초 + 참 +12 + 기세 1칸.
   예고가 아닐 때 부수면 예전처럼 참 +3. 한 번의 예고에 역류는 1번만. */
function bossReflectWindow(z) {
  return !!z && z.alive && (z.state === 'telegraph' || z.state === 'slamTele' || z.state === 'volleyTele' || z.state === 'kiai');
}
function reflectReady() {
  const z = rt.S && rt.S.boss;
  return !!(z && bossReflectWindow(z) && !z.reflectUsed);
}
let _reflectGeo = null, _reflectMat = null;
function makeReflectMesh() {
  if (!_reflectGeo) _reflectGeo = new rt.THREE.PlaneGeometry(1.3, 0.7);
  if (!_reflectMat) _reflectMat = new rt.THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, blending: rt.THREE.AdditiveBlending, depthWrite: false, side: rt.THREE.DoubleSide });
  const m = new rt.THREE.Mesh(_reflectGeo, _reflectMat);
  m.position.y = 1.1;
  return m;
}
function reflectTotem(t, b) {
  if (!t || !t.alive) return;
  t.alive = false;
  if (t.obj && rt.three) releaseTotemObj(t.obj);
  b.reflectUsed = true;
  rt.S.reflects = rt.S.reflects || [];
  const mesh = makeReflectMesh();
  mesh.position.set(t.x, 1.1, t.z);
  if (rt.three) rt.three.scene.add(mesh);
  rt.S.reflects.push({ x: t.x, z: t.z, t: 0, mesh: mesh });
  addShake(0.3);
  rt.inkFx.burst(t.x, t.z, rt.FX_COLORS.gold, { r1: 40, n: 8, dur: 0.4 });
  rt.inkFx.ring(1.8, rt.FX_COLORS.gold, 0.4);
  rt.showJudge('역류!');
  if (rt.audio) rt.audio.gong();
  rt.assignSpiritTargets();
}
function reflectHit(b) {
  if (!b || !b.alive) return;
  endBossSide(b);
  b.state = 'stun'; b.stateT = 0; b.stunT = rt.CFG.reflectStun || 1.0;
  rt.addCharge(rt.CFG.reflectCharge || 12);
  rt.addHitstop(rt.CFG.hitstopBreak || 0.10);
  addGoldEdge(0.18);
  addShake(0.75);
  rt.inkFx.ring(2.6, rt.FX_COLORS.gold, 0.5);
  rt.inkFx.burst(b.x, b.z, rt.FX_COLORS.gold, { r1: 54, n: 12, dur: 0.5 });
  rt.showJudge('역류 명중!');
  rt.toast('기물이 되돌아가 귀물이 휘청입니다 — 지금 베세요');
  if (rt.audio) { rt.audio.drum(); rt.audio.hit(false); }
  bossPoise(b, rt.CFG.reflectPoise || 1);
}
function stepReflects(dt) {
  if (!rt.S || !rt.S.reflects || !rt.S.reflects.length) return;
  rt.S.reflects = rt.S.reflects.filter(function (r) {
    r.t += dt;
    const b = rt.S.boss;
    if (!b || !b.alive) { removeSceneObj(r.mesh); return false; }
    const dx = b.x - r.x, dz = b.z - r.z, L = Math.hypot(dx, dz) || 1;
    const sp = 15;
    r.x += dx / L * sp * dt; r.z += dz / L * sp * dt;
    if (r.mesh) { r.mesh.position.set(r.x, 1.1, r.z); r.mesh.rotation.y += dt * 12; }
    if (L < (b.r || 1) + 0.6 || r.t > 3) {
      if (L < (b.r || 1) + 0.6) reflectHit(b);
      removeSceneObj(r.mesh);
      return false;
    }
    return true;
  });
}
const TOTEM_POOL_MAX = 6;
const totemPool = [];
function makeTotemObj(shape='tri') {
  const group=totemPool.pop() || rt.buildSealStake();
  group.userData.paper.material=rt.sealPaper(shape);
  return group;
}
/* 기물이 부서지면 장면에서 빼고 풀로 돌려 둔다(최대 6개). */
function releaseTotemObj(g) {
  if (!g) return;
  if (g.parent) g.parent.remove(g);
  if (totemPool.length < TOTEM_POOL_MAX) totemPool.push(g);
}
function breakTotem(t) {
  if (!t.alive) return;
  /* §4.1: 보스가 예고 중이면 부수는 대신 되돌려 보낸다. */
  const b = rt.S && rt.S.boss;
  if (b && bossReflectWindow(b) && !b.reflectUsed) { reflectTotem(t, b); return; }
  t.alive = false;
  if (t.obj && rt.three) releaseTotemObj(t.obj);
  if (rt.art && rt.art.playFx && rt.three) { const fx = rt.art.playFx(rt.three.scene, 'ink-splat', t.x, t.z, 1.4); if (fx) rt.three.fx.push(fx); }
  if (rt.audio) rt.audio.hit();
  rt.addCharge(3);
  rt.assignSpiritTargets();
}
/** The boss's pattern list for its current phase, or null for the old charge-only loop.
    v0.32 §4.4: 12장은 무늬 1/3마다 페이즈가 열려 3페이즈까지 쌓인다. */
const LEGACY_GESTURE_PATS = { chant: 1, clash: 1, shuffle: 1, veil: 1 };
function bossPatList(z) {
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
  const signature = stage === 2 ? 'shoulder' : stage === 16 && !z.pearlsReturned ? 'pearls' : null;
  const turn = z.signatureTurn || 0;
  z.signatureTurn = turn + 1;
  if (signature && turn % 3 === 0) {
    z.signature = makeSignature(z, signature);
    z.state = 'signature'; z.stateT = 0; z.firstWalk = false; z.pat = signature;
    return;
  }
  const list = bossPatList(z);
  const id = list[(z.patI || 0) % list.length];
  z.patI = (z.patI || 0) + 1;
  startBossPattern(z, id);
}
function startBossPattern(z, id) {
  if (rt.isBasePat && rt.isBasePat(id) && !rt.save.codex?.pat?.[id]) notePatSeen(id, 'encounter');
  z.pat = id; z.stateT = 0;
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
    if (rt.three && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnVortex) rt.three.shaderFx3d.spawnVortex(z.x, z.z, { r: 4.8, dur: z.kiai.t, colorHex: 0xffb44c, safeHex: 0xffe89c });
  } else if (id === 'slam') startSlam(z, P.slam.tele * (z.teleMul || 1));
  else if (id === 'sweep') startSweep(z);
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
  else startCharge(z);
}
/* v1.02 신규 레이드·액션 기믹 4종 (donut · soak · rhythm · tether) + 취약 중첩 */
function applyVulnStack(why, customDmg) {
  if (!rt.S) return;
  if (rt.S.boss && rt.S.boss.pat) rt.S.lastBossGimmick = rt.S.boss.pat;
  rt.S.vulnStacks = Math.min(3, (rt.S.vulnStacks || 0) + 1);
  rt.S.vulnT = 10.0;
  heroHurtForce(customDmg != null ? customDmg : 36, why || '기믹에 피격되었습니다.', { fromVuln: true });
  rt.showJudge(rt.S.vulnStacks >= 3 ? '치명 취약 3중첩! (+130%)' : ('취약 중첩 ' + rt.S.vulnStacks + ' (10초)'));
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
function spawnZoneSpirit(x, z, tag, ttl, preferredShape) {
  /* v2.01: 자유 꺾기 전용 — 보스 기믹 혼령 생성 비활성화 */
  return null;
  const used = [];
  if (rt.S.boss && rt.S.boss.alive) used.push(bossActiveShape(rt.S.boss));
  (rt.S.spirits || []).forEach(function (sp) {
    if (sp && sp.alive && (sp.orbitSlot != null || sp.zoneTag)) {
      used.push(sp.shape || rt.spiritShape(sp));
    }
  });
  const sh = rt.pickZoneSpiritShape(preferredShape, used, rt.S.pool, rt.SHAPE_UNLOCK, rt.TOTEM_SHAPES);
  const c = rt.clampPointToArena(x, z, 1.2);
  return rt.spawnSpirit({ worldAnchor: true, wx: c.x, wz: c.z, shape: sh, zoneTag: tag, zoneTtl: ttl || 3.5 });
}
/* v1.03 / v1.22 보스 중심 삼각형 대형 시계방향 회전 혼령 3개 — 보스 무늬 및 3개 상호 중복 완전 차단 */
function syncBossOrbitSpirits(dt) {
  /* v2.01: 자유 꺾기 전용 — 보스 주변 회전 혼령 비활성화 */
  return;
  const z = rt.S.boss;
  const orbitR = 5.8; /* 보스 내려찍기(3.4m)·도넛 내부(3.3m)보다 넉넉히 큰 안전 탈출 반경 */
  if (dt) rt.S.bossOrbitAng = (rt.S.bossOrbitAng || 0) + 0.34 * dt; /* 시계방향 천천히 회전 */
  const bossSh = bossActiveShape(z);
  const baseShapes = rt.pickBossOrbitShapes(bossSh, rt.S.pool, rt.SHAPE_UNLOCK, rt.TOTEM_SHAPES);
  const existing = [null, null, null];
  for (let i = 0; i < (rt.S.spirits || []).length; i++) {
    const sp = rt.S.spirits[i];
    if (sp && sp.alive && sp.orbitSlot != null && sp.orbitSlot >= 0 && sp.orbitSlot < 3) {
      existing[sp.orbitSlot] = sp;
    }
    if (dt && sp && sp.alive && sp.zoneTag && sp.zoneTtl > 0) {
      sp.zoneTtl -= dt;
      if (sp.zoneTtl <= 0) {
        sp.alive = false;
        detachSceneObj(sp);
      }
    }
  }
  for (let slot = 0; slot < 3; slot++) {
    const a = (rt.S.bossOrbitAng || 0) + slot * ((Math.PI * 2) / 3);
    const pt = rt.clampPointToArena(z.x + Math.cos(a) * orbitR, z.z + Math.sin(a) * orbitR, 1.2);
    const desired = baseShapes[slot];
    let sp = existing[slot];
    if (!sp) {
      sp = rt.spawnSpirit({ worldAnchor: true, wx: pt.x, wz: pt.z, shape: desired, orbitSlot: slot });
    } else {
      if (sp.shape !== desired) {
        sp.shape = desired;
        if (sp.obj && rt.art && rt.art.setSpiritShape) rt.art.setSpiritShape(sp.obj, desired);
      }
      sp.wx = pt.x; sp.wz = pt.z;
      rt.placeSpirit(sp);
    }
  }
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
}
/* v2.34 WoW 레이드 기믹 3 (3막 저승사자): 흑월 흡인 (특이점 끌어당김 + 중심 대폭발 탈출) */
function startVortexPull(z) {
  z.state = 'vortexPull'; z.stateT = 0; z.pat = 'vortexPull';
  const dur = 1.85 * (z.teleMul || 1);
  z.vortexPull = { r: 5.2, pullSpd: 3.1, dur: dur };
  if (rt.three && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnVortex) rt.three.shaderFx3d.spawnVortex(z.x, z.z, { r: 5.2, dur: dur, colorHex: 0xd83254, safeHex: 0x3cf2aa });
  bossCue(z, 'red', 'vortexPull');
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
}
/* v2.19 신규 보스 시그니처 1: 저주 혈석 진 — 보스 주변 3~4방에 저주 혈석 배치 (꺾어 파고들기 시험) */
function startWardRing(z) {
  z.state = 'wardRing'; z.stateT = 0; z.pat = 'wardRing';
  const dur = 1.45 * (z.teleMul || 1);
  rt.S.cursedWards = rt.S.cursedWards || [];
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
    if (rt.art && rt.art.heroBlock && rt.three && rt.three.hero) rt.art.heroBlock(rt.three.hero);
    playAudio('justParry');
    rt.haptic([20, 14, 34]);
    addShake(0.42);
    addCamPunch(3.2);
    rt.addHitstop(0.065);
    rt.addCharge(8);
    rt.S.parryOkN = (rt.S.parryOkN || 0) + 1;
    rt.S.justParryN = (rt.S.justParryN || 0) + 1;
    rt.S.parryRiposteT = 4.0;
    rt.inkFx.ring(3.6, rt.FX_COLORS.jade, 0.42);
    if (rt.three && rt.three.vfx3d && rt.S.hero) rt.three.vfx3d.spawnSparks(rt.S.hero.x, rt.S.hero.z, 16, { color: 0x85f5d4, speed: 7.5 });
    z._strikeFxT = 0.24;
    bossPoise(z, 1.35);
    rt.showJudge('막아냈다! ' + rh.ok + '/3');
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
}
function startSlam(z, tele) {
  z.state = 'slamTele'; z.stateT = 0; z.leapY = 0; z._warnTicked = false;
  z.reflectUsed = false;
  z.slam = { fromX: z.x, fromZ: z.z, x: rt.S.hero.x, z: rt.S.hero.z, tele: tele };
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
  rt.inkFx.burst(z.x, z.z, rt.FX_COLORS.gold, { r1: 44, n: 8, dur: 0.4 });
  rt.showJudge('합!');
  playAudio('gong');
}
function clashStroke(type) {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'clash' || !z.clash) return false;
  const c = z.clash;
  if (!type || type === 'tap' || type === 'circle') return false;
  if (type !== c.shape) {
    rt.showJudge('틀린 합');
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
  rt.showJudge('한 합 받아냄 ' + c.i + '/' + c.need);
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
  rt.showJudge('밀렸다');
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
  z.shuffle = { t: 0, every: rt.CFG.shuffleEvery || 2, win: rt.CFG.shuffleWin || 0.4, dur: rt.CFG.shuffleDur || 8, gold: 0, locked: false };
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
  if (st === 'groggy') {
    if (z.stateT > (z.groggyDur || P.groggyT || 3.4)) { z.state = 'walk'; z.stateT = 0; z.groggyDur = 0; z.poise = z.poiseMax || P.poise || 6; }
    return true;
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
    const escMimic = !!((rt.S._bossDashSpamN || 0) < 3 && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > z.r + 0.95);
    if ((rt.S.hitIframe || 0) <= 0 && !escMimic && rt.dist(z, rt.S.hero) < z.r + 0.8) heroHurtForce(22, '흉내에 베였습니다.', { vuln: true });
    if (m.t >= m.dur) { z.state = 'walk'; z.stateT = 0; z.mimic = null; }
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
      rt.inkFx.ring(rt.arenaR(), rt.FX_COLORS.gold, 0.6);
      rt.bossFx.triggerKiaiBurst(z.x, z.z, false);
      if (rt.three) {
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.8, z.z, { color: 0xff4234, intensity: 7.5, duration: 0.36, distance: 18 });
        if (rt.three.shaderFx3d) { rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.0, r1: 7.8, colorHex: 0xff4234, coreHex: 0xffe4b8, dur: 0.44 }); if (rt.three.shaderFx3d.spawnGroundCrack) rt.three.shaderFx3d.spawnGroundCrack(z.x, z.z, { r: 4.8, glowHex: 0xff4234, dur: 1.6 }); }
        if (rt.three.vfx3d) {
          rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 1.2, r1: 6.4, accentHex: 0xe83a2e, dur: 0.44 });
          rt.three.vfx3d.spawnSparks(z.x, z.z, 22, { color: 0xff7838, speed: 8.6 });
        }
        rt.triggerGroundCrackHeat(z.x, z.z, 5.4, 0xff4234);
      }
      playAudio('bossSlam');
      rt.S.fogPulse = Math.max(rt.S.fogPulse || 0, 0.55);
      /* §3.4 대응 2개: 기물 뒤에 숨었으면(기물·보스 선분 0.8m 안) 피해 1로 경감. */
      const cover = totemCover(z);
      if (cover) rt.showJudge('기물 뒤로!');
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
      if (rt.three) {
        const sr = L.r || 3.4;
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.6, z.z, { color: 0xff6230, intensity: 7.8, duration: 0.38, distance: 18 });
        if (rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.8, r1: sr, colorHex: 0xff542e, coreHex: 0xfff0c4, dur: 0.42 });
        if (rt.three.vfx3d) {
          rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 0.9, r1: sr * 1.15, accentHex: 0xff5a32, dur: 0.42 });
          rt.three.vfx3d.spawnSparks(z.x, z.z, 24, { color: 0xff923e, speed: 8.8 });
        }
        rt.triggerGroundCrackHeat(z.x, z.z, sr * 1.35, 0xff6230);
      }
      /* 주인공 일섬 동급의 3D 교차 수묵 검기 + 먹파편 + 붉은 광원 폭발 */
      rt.makeBossSlash({ x: z.x - L.r * 0.85, z: z.z - L.r * 0.45 }, { x: z.x + L.r * 0.85, z: z.z + L.r * 0.45 }, { width: 2.6, height: 1.05 });
      rt.makeBossSlash({ x: z.x - L.r * 0.45, z: z.z + L.r * 0.85 }, { x: z.x + L.r * 0.45, z: z.z - L.r * 0.85 }, { width: 2.4, height: 0.9 });
      if (rt.three && rt.three.ink) rt.three.ink.kill(z.x, z.z, 0, 1, { scale: 1.85 });
      if (rt.art && rt.art.playFx && rt.three) { const fx = rt.art.playFx(rt.three.scene, 'ink-splat', z.x, z.z, L.r); if (fx) rt.three.fx.push(fx); }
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
        const escapingSlam = !!((rt.S._bossDashSpamN || 0) < 3 && rt.S.dash && rt.S.dash.to && rt.dist(z, rt.S.dash.to) > L.r);
        if (escapingSlam) bossJustDodge(z);
        else {
          const k = d > 0.01 ? d : 1;
          const kb = rt.clipBound({ x: rt.S.hero.x + (rt.S.hero.x - z.x) / k * 2.2, z: rt.S.hero.z + (rt.S.hero.z - z.z) / k * 2.2 });
          rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
          if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
          heroHurtForce(L.dmg, '내려찍기에 맞았습니다.', { vuln: true });
        }
      }
      if (z.state === 'slamTele') { z.state = 'stun'; z.stateT = 0; z.stunT = L.stun; }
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
      rt.inkFx.ring(rt.arenaR(), rt.FX_COLORS.jade, 0.7);
      /* §3.4 대응 2개: 무늬 3개 중 2개 이상을 끊었으면 피해 1. */
      const broken = z.chant ? z.chant.i : 0;
      if (broken >= 2) rt.showJudge('거의 끊었다');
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
      rt.showJudge('봉인 실패');
      rt.toast('귀물이 기력을 되찾았습니다 (+' + recover + ' 체력)');
    }
    return true;
  }
  return null;
}
/** Damage that the dash does not dodge (the kiai blast, a broken chant, a fake's counter, the closing barrier).
    v0.29 §3.4 공정성: 피격 무적 중에는 연쇄로 발동하지 않고, 판에서 처음 맞는 큰 피해는 1로 깎는다. */
function heroHurtForce(n, why, opts) {
  if (!rt.S || !rt.S.playing) return false;
  opts = opts || {};
  /* v280: 피격 무적(hitIframe)만 체크 — 일섬 연타(dash iframe)로는 보스 기믹·시련을 절대 씹을 수 없음 */
  if ((rt.S.hitIframe || 0) > 0.05) { if (opts.note) rt.showJudge('막아냈다'); return false; }
  if (mirrorSave(why)) return false;
  const isBossGimmick = !!(rt.S.boss && rt.S.boss.alive && opts.vuln !== false);
  if (isBossGimmick && !opts.fromVuln) {
    rt.S.vulnStacks = Math.min(3, (rt.S.vulnStacks || 0) + 1);
    rt.S.vulnT = 10.0;
    if (rt.renderVulnBadge) rt.renderVulnBadge();
  }
  let dmg = n;
  /* §3.4 첫 실패 완화: 1~3장 입문은 가볍게(18), 4장 막 보스 이상은 긴장감 유지(24). */
  if (dmg >= 30 && !rt.S.firstForcedHit) {
    rt.S.firstForcedHit = true;
    dmg = ((rt.S.stageNo || 1) <= 3) ? (rt.CFG.firstForcedDmg || 18) : 24;
    rt.showJudge('처음은 가볍게');
  }
  const rawCalc = calcHeroDamage(dmg);
  dmg = rt.absorbWardDamage ? rt.absorbWardDamage(rawCalc) : rawCalc;
  /* v280: 호신 결계(ward)가 있더라도 보스 기믹 실패 시 최소 25% 관통 피해 적용 */
  if ((isBossGimmick || opts.pierceWard) && rawCalc > 0) dmg = Math.max(dmg, 1, Math.round(rawCalc * 0.25));
  if (dmg <= 0) { rt.S.iframe = 0.28; rt.S.hitIframe = 0.28; rt.renderHud(); return true; }
  noteHit();
  rt.S.hp -= dmg;
  if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '-' + dmg, 'warn');
  if (rt.S.hp <= 0) rt.S.deathWhy = why;
  rt.S.iframe = rt.CFG.iframeMs / 1000;
  rt.S.hitIframe = rt.CFG.iframeMs / 1000;
  rt.S.hurtFlash = rt.CFG.hurtVignette || 0.3;
  addShake(0.8);
  addCamPunch(2.6);
  if (rt.haptic) rt.haptic([24, 18, 36]);
  if (rt.three && rt.three.heroSpr && rt.art.kickChar) rt.art.kickChar(rt.three.heroSpr, 1);
  const app = $('app');
  if (app) app.classList.add('hurt');
  if (rt.audio) rt.audio.explode();
  rt.renderHud();
  if (rt.S.hp <= 0) rt.endRun(false, why);
  return true;
}
/* §3.4 대응 2개(기모으기): 보스와 주인공 사이 선분 0.8m 안에 기물이 있으면 몸을 숨긴 것 — 피해 1. */
function totemCover(boss) {
  if (!boss || !rt.S || !rt.S.hero) return false;
  const ax = rt.S.hero.x, az = rt.S.hero.z, bx = boss.x, bz = boss.z;
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
  return bossMinions().some(function (t) {
    const u = ((t.x - ax) * dx + (t.z - az) * dz) / L2;
    if (u <= 0.05 || u >= 0.95) return false;
    const px = ax + dx * u, pz = az + dz * u;
    return Math.hypot(t.x - px, t.z - pz) <= 0.8;
  });
}
function bossJustDodge(z) {
  if (rt.S && (rt.S._bossDashSpamN || 0) >= 3) return;
  rt.S.slowT = Math.max(rt.S.slowT || 0, bossPat().dodgeSlow || 0.5);
  rt.showJudge('간발 회피 — 자세 타격!');
  if (z.pat) notePatSeen(z.pat, 'dodge');
  rt.telemetry.event('boss_pattern', { p: z.pat || null, result: 'dodge', t: +(z.stateT || 0).toFixed(2) });
  if (rt.three && rt.three.shaderFx3d && rt.S && rt.S.hero) rt.three.shaderFx3d.spawnShockwave(rt.S.hero.x, rt.S.hero.z, { r0: 0.7, r1: 4.6, colorHex: 0x7ef2d0, coreHex: 0xf4fffc, dur: 0.36 });
  bossPoise(z, (2.2 + (rt.swordFx(rt.save).parryPoiseAdd || 0) + (rt.relicOn(rt.save, 'sheath') ? 0.8 : 0)) * (1 + rt.poiseBonus()));
}
/** Deterministic poise pool decrement with idempotent single-event stagger transition. */
function bossPoise(z, n) {
  if (!z || !z.alive || z.inkRite || z.trial || z.state === 'groggy' || z.state === 'seal' || z.state === 'sealing') return;
  const pMax = z.poiseMax || (bossPat() && bossPat().poise) || 6;
  const before = z.poise == null ? pMax : z.poise;
  const _towerMul = (rt.relicOn && rt.relicOn(rt.save, 'tower')) ? 1.25 : 1;
  z.poise = Math.max(0, before - Math.max(0, Number(n || 0)) * _towerMul);
  z.poiseLastHit = rt.S.elapsed || 0;
  if (before > 0 && z.poise <= 0) {
    z.poiseBreakSeq = (z.poiseBreakSeq || 0) + 1;
    bossGroggy(z);
  }
}
function bossGroggy(z) {
  endBossSide(z);
  rt.bumpDaily('q_poise', 1);
  if (rt.S) rt.S.poiseBreaksN = (rt.S.poiseBreaksN || 0) + 1;
  rt.haptic([28, 36, 52]);
  const gt = ((bossPat() && bossPat().groggyT) || 3.4) + (rt.swordFx(rt.save).groggyAdd || 0) + (rt.relicOn(rt.save, 'eye') ? 0.25 : 0);
  z.state = 'groggy'; z.stateT = 0; z.groggyDur = gt; z.leapY = 0; z.poise = 0;
  if (rt.S && !rt.a11yShake() && !rt.reducedMotion()) { rt.S.camZoomT = 2.2; rt.S.camZoomAmt = 4.2; }
  z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + gt);
  addShake(0.72);
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, 0.085);
  rt.bossFx.triggerGroggyBreak(z.x, z.z);
  if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.2, r1: 7.4, colorHex: 0xffd258, coreHex: 0xfffdf0, dur: 0.56 });
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnLightning({ x: z.x, y: 8.5, z: z.z }, { x: z.x, y: 0.2, z: z.z }, { color: 0xffd26a, core: 0xfffdf2, hold: 0.18, fade: 0.24, sparks: 22 });
    rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 1.6, r1: 5.4, accentHex: 0xf0c258, dur: 0.52 });
    rt.three.vfx3d.triggerImpactFrame({ dur: 0.08, safe: rt.a11yShake() });
    rt.triggerGroundCrackHeat(z.x, z.z, 5.5, 0xffd26a);
  }
  playAudio('bossBreak');
  if (rt.audio && rt.audio.setBgmDuck) rt.audio.setBgmDuck(0.45);
  triggerSafeImpactFrame(0.085);
  rt.telemetry.event('boss_poise_break', { stage: rt.S.stageNo, seq: z.poiseBreakSeq || 1, phase: z.phase || 1 });
}
/** Ends whatever side pieces a pattern left out: clones, the fog veil, a chant, a kiai. */
function endBossSide(z) {
  z.signature = null;
  endClones(z);
  if (z.hidden) revealBoss(z);
  z.chant = null; z.kiai = null;
  z.donut = null; z.soak = null; z.rhythm = null; z.tether = null; z.gaze = null; z.pizza = null;
  clearZoneSpirits();
}
/* 기모으기: 금빛 칸(마지막 win초)에서 탭하면 받아치고 기세가 단번에 무너진다. 이르게 누르면 그 기합은 막을 수 없다. */
function kiaiTap() {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'kiai' || !z.kiai) return null;
  const K = bossPat().kiai;
  if (z.kiai.lock) { rt.showJudge('흐트러졌다'); return { kiai: 'locked' }; }
  if (z.stateT < z.kiai.t - kiaiWin(K)) {
    /* §3.4 재시도: 이른 탭은 판당 한 번 봐준다 — 두 번째 이른 탭부터 실패. */
    z.kiai.early = (z.kiai.early || 0) + 1;
    rt.telemetry.event('parry', { target: 'kiai', errMs: Math.round((z.stateT - (z.kiai.t - kiaiWin(K))) * 1000), result: 'early' });
    if (z.kiai.early <= 1) {
      rt.showJudge('아직 — 조금만 더');
      playAudio('whiff');
      return { kiai: 'earlyGrace' };
    }
    z.kiai.lock = true;
    rt.showJudge('이르다!');
    playAudio('whiff', true);
    return { kiai: 'early' };
  }
  rt.telemetry.event('parry', { target: 'kiai', errMs: Math.round((z.stateT - (z.kiai.t - kiaiWin(K))) * 1000), result: 'parry' });
  rt.S.parryFlash = 0.25;
  rt.S.iframe = Math.max(rt.S.iframe || 0, 0.5);
  if (rt.three && rt.three.shaderFx3d && rt.S && rt.S.hero) rt.three.shaderFx3d.spawnShockwave(rt.S.hero.x, rt.S.hero.z, { r0: 0.9, r1: 5.5, colorHex: 0xffe07a, coreHex: 0xffffff, dur: 0.42 });
  rt.addHitstop(0.15);
  /* §3.1: 받아치기에는 화면 가장자리 금빛 번쩍임 0.2초. */
  addGoldEdge(0.2);
  rt.addCharge(K.charge || 20);
  if (rt.audio) rt.audio.parry();
  rt.inkFx.ring(4, rt.FX_COLORS.gold, 0.5);
  rt.bossFx.triggerKiaiBurst(z.x, z.z, true);
  rt.showJudge('받아치기!');
  notePatSeen('kiai', 'parry');
  bossGroggy(z);
  return { kiai: 'parry' };
}
/* 분신: 진짜만 방울이 운다. 진짜를 겨눠 베면 경직, 가짜를 겨누면 반격. */
function startClones(z) {
  const C = bossPat().clones, n = C.n + 1;
  const R = Math.max(6.8, rt.ringR() * 1.15), a0 = Math.random() * Math.PI * 2, realI = Math.floor(Math.random() * n);
  const cx = (rt.S.arena ? rt.S.arena.x : rt.S.hero.x) * 0.45 + rt.S.hero.x * 0.55;
  const cz = (rt.S.arena ? rt.S.arena.z : rt.S.hero.z) * 0.45 + rt.S.hero.z * 0.55;
  z.clones = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + i * Math.PI * 2 / n;
    const p = rt.clampPointToArena(cx + Math.cos(a) * R, cz + Math.sin(a) * R, 1.8);
    rt.inkFx.burst(p.x, p.z, rt.FX_COLORS.jade, { r1: 40, n: 8, dur: 0.5 });
    if (i === realI) { z.x = p.x; z.z = p.z; continue; }
    const c = { id: ++rt.S._id, kind: 'zombie', type: 'clone', x: p.x, z: p.z, r: z.r, alive: true, hp: 1, isClone: true, frozen: 0, burn: 0, poison: 0, stun: 0, marked: false };
    c.obj = rt.addEntityVisual('boss', z.shape, { bossVar: rt.S.bossVar, bossAct: rt.S.bossAct || 1 });
    rt.placeGroup(c.obj, c.x, c.z);
    rt.S.zombies.push(c);
    z.clones.push(c);
  }
  rt.placeGroup(z.obj, z.x, z.z);
  codexMon('clone');
  z.state = 'clones'; z.stateT = 0; z.bellT = 0.5;
  ensureCloneSpirits(z);
  bossCue(z, 'jade', 'clones');
}
function popClone(c, counter) {
  if (!c || !c.alive) return;
  c.alive = false;
  removeSceneObj(c.obj);
  rt.inkFx.burst(c.x, c.z, rt.FX_COLORS.poison, { r1: 40, n: 8, dur: 0.45 });
  if (counter) {
    const b = rt.S && rt.S.boss;
    if (b && b.alive) {
      b.enrageStacks = Math.min(6, (b.enrageStacks || 0) + 1);
      b.spdMul = (b.spdMul || 1.0) + 0.05;
      if (rt.three && rt.three.lights) rt.three.lights.burst(b.x, 1.5, b.z, { color: 0xff3b30, intensity: 6.5, duration: 0.35, distance: 14 });
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(b.x, b.z, 14, { color: 0xff5a3c, speed: 6.2 });
      rt.showJudge('분신 오격! 보스 강화 (' + b.enrageStacks + '중첩)');
    } else {
      rt.showJudge('분신 소멸');
    }
  }
  rt.assignSpiritTargets();
}
function endClones(z) {
  if (!z.clones || !z.clones.length) return;
  z.clones.forEach(function (c) { popClone(c, false); });
  z.clones = [];
}
/* 은신: 혼령이 꺼지고 방울만 운다. 소리 쪽으로 그은 획이 맞으면 돌진해 벤다. */
function startVeil(z) {
  const V = bossPat().veil;
  const a = Math.random() * Math.PI * 2, d = V.dist[0] + Math.random() * (V.dist[1] - V.dist[0]);
  const p = rt.clampPointToArena(rt.S.hero.x + Math.cos(a) * d, rt.S.hero.z + Math.sin(a) * d, 1.5);
  rt.inkFx.burst(z.x, z.z, rt.FX_COLORS.jade, { r1: 50, n: 10, dur: 0.6 });
  rt.bossFx.triggerSmokeBurst(z.x, z.z, true);
  z.x = p.x; z.z = p.z;
  z.hidden = true;
  if (z.obj) z.obj.visible = false;
  rt.livingMarks().filter(function (m) { return m.target === z; }).forEach(rt.destroySpirit);
  z.state = 'veil'; z.stateT = 0; z.bellT = 0.4;
  bossCue(z, 'jade', 'veil');
}
function revealBoss(z) {
  z.hidden = false;
  rt.bossFx.triggerSmokeBurst(z.x, z.z, true);
  if (z.obj) { z.obj.visible = true; rt.placeGroup(z.obj, z.x, z.z); }
  rt.assignSpiritTargets();
}
function bossAmbush(z) {
  revealBoss(z);
  rt.showJudge('기습!');
  startSlam(z, bossPat().veil.ambushTele);
}
/** A stroke while the boss hides: true if it was used (a dash at the boss or a miss that wakes it). */
function veilStroke(pts) {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'veil' || rt.S.dash) return false;
  const dir = rt.strokeScreenDir(pts);
  if (!dir) return false;
  const hs = rt.heroScreen(), bp = rt.projectXZ(z.x, z.z, 0.8);
  const L = Math.hypot(bp.x - hs.x, bp.y - hs.y) || 1;
  const cos = ((bp.x - hs.x) / L) * dir.x + ((bp.y - hs.y) / L) * dir.y;
  if (cos < bossPat().veil.cone) { rt.showJudge('빗나감'); bossAmbush(z); return true; }
  revealBoss(z);
  dashAtBoss(z, 'hline');
  return true;
}
function dashAtBoss(z, type) {
  const rec = { type: type, targets: [z.id], hits: [], items: [], t0: rt.now(), segs: [], elem: rt.curElem(), cinematic: false, quality: 0 };
  rt.S.dashSeq = (rt.S.dashSeq || 0) + 1;
  rt.S.lastDash = rec;
  rt.S.dashQueue = [z];
  rt.startSeg();
  return rec;
}
/* 부적 탄막: 부채꼴. 금빛 부적은 탭으로 되받아 보스를 벤다. */
function spawnBossShot(z, a, gold) {
  const act = (rt.S && rt.S.stage) ? rt.actOf(rt.S.stage.id) : 1;
  const actStyle = act === 2 ? 'foxorb' : (act === 3 ? 'sunfeather' : (act === 4 ? 'jadebreath' : 'fire'));
  const sh = spawnShot({ x: z.x, z: z.z }, { gold: !!gold, style: actStyle });
  if (!sh) return null;
  const sp = bossPat().volley.speed;
  sh.bossShot = true;
  sh.vx = Math.cos(a) * sp; sh.vz = Math.sin(a) * sp;
  if (gold) sh.gold = true;
  return sh;
}
/* v277: 언월도 초승달 3D 검기 파동 투사체 */
function spawnBossWave(z, a) {
  const sh = spawnShot({ x: z.x + Math.cos(a) * 1.1, z: z.z + Math.sin(a) * 1.1 }, { style: 'wave', r: 0.85, dmg: 2, life: 2.1 });
  if (!sh) return null;
  const sp = ((bossPat().sweep && bossPat().sweep.waveSpeed) || 10.5);
  sh.vx = Math.cos(a) * sp; sh.vz = Math.sin(a) * sp;
  sh.isWave = true;
  return sh;
}
function reflectGoldShots(R) {
  let n = 0;
  (rt.S.shots || []).forEach(function (sh) {
    if (!sh || sh.reflect || sh.isWave) return;
    if (Math.hypot(sh.x - rt.S.hero.x, sh.z - rt.S.hero.z) > R + 1.4) return;
    sh.reflect = true; sh.t = 0; n++;
    rt.inkFx.burst(sh.x, sh.z, rt.FX_COLORS.gold, { r1: 36, n: 8, dur: 0.38 });
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(sh.x, sh.z, 12, { color: 0xffe488, speed: 7.2 });
  });
  return n;
}
/** Moves a reflected gold charm home to the boss; true while it flies. */
function stepReflectedShot(sh, dt) {
  /* v344: 반사 투사체가 원래 사수가 죽었더라도 가장 가까운 생존 적/보스(없으면 반대 방향)로 금빛 꼬리를 남기며 선명히 비행 */
  let tgt = (sh.backTo && sh.backTo.alive) ? sh.backTo : null;
  if (!tgt && rt.S) {
    if (rt.S.boss && rt.S.boss.alive) {
      tgt = rt.S.boss;
    } else if (rt.S.zombies && rt.S.zombies.length) {
      let bestD = 999;
      for (let zi = 0; zi < rt.S.zombies.length; zi++) {
        const cand = rt.S.zombies[zi];
        if (!cand || !cand.alive) continue;
        const cd = Math.hypot(cand.x - sh.x, cand.z - sh.z);
        if (cd < bestD) { bestD = cd; tgt = cand; }
      }
    }
    sh.backTo = tgt;
  }
  const sp = (rt.CFG.shotSpeed || 7.2) * 1.65;
  let dx = -(sh.vx || 0), dz = -(sh.vz || -1);
  let L = Math.hypot(dx, dz) || 1;
  if (tgt) {
    dx = tgt.x - sh.x; dz = tgt.z - sh.z;
    L = Math.hypot(dx, dz) || 1;
  }
  sh.x += (dx / L) * sp * dt;
  sh.z += (dz / L) * sp * dt;
  if (sh.mesh) {
    sh.mesh.visible = true;
    sh.mesh.position.set(sh.x, 0.96, sh.z);
    sh.mesh.rotation.y = Math.atan2(dx, dz);
    sh.mesh.scale.setScalar(1.38);
    if (sh.mesh.userData && sh.mesh.userData.ring) sh.mesh.userData.ring.rotation.z += dt * 18.0;
  }
  sh._refSparkT = (sh._refSparkT || 0) + dt;
  if (sh._refSparkT >= 0.025) {
    sh._refSparkT = 0;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(sh.x, sh.z, 3, { color: 0xffe488, speed: 3.4 });
  }
  if (!tgt) return sh.t < 0.65;
  if (L < (tgt.r || 0.55) + 0.55) {
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(tgt.x, tgt.z, 16, { color: 0xffe488, speed: 7.4 });
    if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(tgt.x, tgt.z, { r0: 0.35, r1: 2.8, colorHex: 0xffe27a, coreHex: 0xfffef2, dur: 0.26 });
    if (tgt.isBoss) {
      if (!tgt.trial && !tgt.inkRite && tgt.state !== 'seal' && tgt.state !== 'sealing' && !(tgt.phaseCutInvulnUntil > rt.S.elapsed)) {
        rt.showJudge('되받아침! 빈틈');
        endBossSide(tgt);
        tgt.openUntil = Math.max(tgt.openUntil || 0, (rt.S.elapsed || 0) + 2.2 + (tgt.chilled ? 0.4 : 0));
        tgt.chilled = false; tgt.state = 'stun'; tgt.stateT = 0; tgt.leapY = 0;
        rt.bossFx.triggerSmokeBurst(tgt.x, tgt.z, true);
        if (rt.audio) rt.audio.breakCue();
        bossPoise(tgt, 2.0);
        rt.hurtZombie(tgt, Math.max(18, (rt.dashDmg ? rt.dashDmg() * 1.8 : 24)), 'bang', rt.S.lastDash);
      }
    } else {
      rt.showJudge('되받아침!');
      rt.addCharge(rt.CFG.preciseCharge || 10);
      if (rt.audio && rt.audio.hit) rt.audio.hit(true, (rt.S && rt.S.combo) || 0);
      rt.hurtZombie(tgt, 9999, 'counter-kill', rt.S.lastDash);
    }
    return false;
  }
  return sh.t < 3;
}
/* 결계 수축: 결계가 조이는 동안 부적 기둥을 모두 베면 풀린다. 다 조이면 짓눌린다. */
function startShrink(z) {
  if (!rt.S.arena || rt.S.arena.shrink) return;
  const K = bossPat().shrink;
  rt.S.arena.r0 = rt.S.arena.r0 || rt.S.arena.r;
  rt.S.arena.shrink = { from: rt.S.arena.r, to: K.to, t: 0, dur: K.t, pillars: [] };
  for (let i = 0; i < K.n; i++) {
    const a = Math.random() * 0.6 + i * Math.PI * 2 / K.n, rr = rt.arenaR()-.35;
    const p = { id: ++rt.S._id, kind: 'zombie', type: 'pillar', x: rt.S.arena.x + Math.cos(a) * rr, z: rt.S.arena.z + Math.sin(a) * rr, r: 0.6, alive: true, hp: 1, isPillar: true, frozen: 0, burn: 0, poison: 0, stun: 0, marked: false };
    p.edgeAngle=a;
    p.obj = makePillarObj();
    if (rt.three) rt.three.scene.add(p.obj);
    rt.placeGroup(p.obj, p.x, p.z);
    rt.S.zombies.push(p);
    rt.S.arena.shrink.pillars.push(p);
  }
  bossCue(z, 'jade', 'shrink');
  rt.assignSpiritTargets();
}
/* v0.34 §14 보스전 풀: 기둥·기물은 한 번 만들어 돌려 쓴다(최대 개수 고정). */
const PILLAR_POOL_MAX = 6;
const pillarPool = [];
function makePillarObj() {
  const g = new rt.THREE.Group();
  if (!rt.three) return g;
  if (!geosPillar.body) {
    geosPillar.body = new rt.THREE.CylinderGeometry(0.32, 0.42, 2.6, 10);
    geosPillar.band = new rt.THREE.BoxGeometry(0.5, 1.4, 0.06);
    geosPillar.bodyMat = new rt.THREE.MeshBasicMaterial({ color: 0x6a2a20 });
    geosPillar.bandMat = new rt.THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.9, blending: rt.THREE.AdditiveBlending, depthWrite: false });
  }
  const body = new rt.THREE.Mesh(geosPillar.body, geosPillar.bodyMat);
  body.position.y = 1.3;
  g.add(body);
  const band = new rt.THREE.Mesh(geosPillar.band, geosPillar.bandMat);
  band.position.set(0, 1.5, 0.4);
  g.add(band);
  g.userData.pillar = true;
  return g;
}
const geosPillar = {};
function breakPillar(p) {
  if (!p.alive) return;
  p.alive = false;
  removeSceneObj(p.obj);
  if (rt.art && rt.art.playFx && rt.three) { const fx = rt.art.playFx(rt.three.scene, 'ink-splat', p.x, p.z, 1.6); if (fx) rt.three.fx.push(fx); }
  if (rt.audio) rt.audio.hit();
  const sk = rt.S.arena && rt.S.arena.shrink;
  const left = sk ? sk.pillars.filter(function (q) { return q.alive; }).length : 0;
  rt.showJudge('기둥 ' + (sk ? sk.pillars.length - left : 0) + '/' + (sk ? sk.pillars.length : 0));
  rt.assignSpiritTargets();
  if (sk && !left) {
    endShrink(false);
    rt.showJudge('결계 해제');
    if (rt.S.boss && rt.S.boss.alive) bossPoise(rt.S.boss, 1);
  }
}
function endShrink(crush) {
  const sk = rt.S.arena && rt.S.arena.shrink;
  if (!sk) return;
  /* §3.4 대응 2개: 기둥을 2개 이상 부쉈으면 짓눌림이 가볍다(피해 1). */
  const broken = sk.pillars.filter(function (p) { return !p.alive; }).length;
  sk.pillars.forEach(function (p) { if (p.alive) { p.alive = false; removeSceneObj(p.obj); } });
  rt.S.arena.shrink = null;
  rt.S.arena.r = rt.S.arena.r0 || rt.CFG.arenaR || 12;
  if (rt.three && rt.three.arena) rt.three.arena.group.scale.set(1, 1, 1);
  if (crush) heroHurtForce(broken >= 2 ? 18 : bossPat().shrink.dmg, '좁아진 결계에 짓눌렸습니다.', { note: broken >= 2 });
  rt.assignSpiritTargets();
}
function stepShrink(dt) {
  const sk = rt.S && rt.S.arena && rt.S.arena.shrink;
  if (!sk) return;
  sk.t += dt;
  rt.S.arena.r = sk.from + (sk.to - sk.from) * rt.clamp(sk.t / sk.dur, 0, 1);
  const k = rt.S.arena.r / (rt.S.arena.r0 || sk.from);
  if (rt.three && rt.three.arena) rt.three.arena.group.scale.set(k, 1, k);
  if (sk.t >= sk.dur + 0.5) endShrink(true);
}
/* 봉인 마무리: 순서를 다 베면 무릎 꿇는다. 획이 교차하는 한붓별(⛤)을 그려야 끝난다. */
function startSeal(z) {
  endBossSide(z);
  z.openUntil = 0;
  z.state = 'seal'; z.stateT = 0;
  refreshBossGlyphs(z);
  rt.showJudge('봉인하라');
  bossCue(z, 'jade', 'seal');
}
function sealStroke() {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'seal') return false;
  z.sealed = true;
  z.state = 'sealing'; z.stateT = 0;
  rt.S.sealFx = 0.9;
  rt.S.slowT = Math.max(rt.S.slowT || 0, 0.5);
  rt.addHitstop(0.2);
  if (rt.audio) { rt.audio.explode(); rt.audio.bell(0, 'bolt'); }
  rt.inkFx.ring(6, rt.FX_COLORS.gold, 0.8);
  rt.showJudge('봉인!');
  if (rt.S && rt.S.stage && rt.BOSS_QUOTES) {
    const bq = rt.BOSS_QUOTES[rt.actOf(rt.S.stage.id || 1)];
    if (bq && bq.seal) showBossCard(rt.S.stage, bq.seal);
  }
  return true;
}
/** A stroke while the boss chants: right shape advances, wrong shape is spent. */
function chantStroke(type) {
  const z = rt.S && rt.S.boss;
  if (!z || !z.alive || z.state !== 'chant' || !z.chant) return false;
  const c = z.chant;
  if (type !== c.seq[c.i]) { rt.showJudge('틀린 획'); playAudio('whiff'); return true; }
  c.i++;
  playAudio('bellCut', 0, type);
  if (c.i < c.seq.length) { rt.showJudge('끊음 ' + c.i + '/' + c.seq.length); return true; }
  z.chant = null;
  z.state = 'stun'; z.stateT = 0; z.stunT = bossPat().chant.stun;
  rt.showJudge('영창 파훼!');
  if (rt.audio) rt.audio.breakCue();
  notePatSeen('chant', 'break');
  rt.telemetry.event('boss_pattern', { p: 'chant', result: 'break', t: 0 });
  bossPoise(z, 1);
  return true;
}
function triggerPhaseCut(z, nextPhase, invulnDur, title, msg) {
  z.signature = null;
  const nowT = rt.S.elapsed || 0;
  const act = rt.actOf(rt.S.stageNo || 1);
  const pfx = rt.getActPhaseFx(act, nextPhase);
  const cutTitle = title || pfx.title;
  const cutMsg = msg || pfx.msg;
  z.phase = nextPhase;
  if (rt.audio && rt.audio.phaseShift) rt.audio.phaseShift(nextPhase);
  if (nextPhase === 2) {
    z.phase2 = true;
    const _bq2 = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
    if (_bq2 && _bq2.phase2) showBattleQuote('boss', act, (rt.S.stage && rt.S.stage.bossName) || _bq2.title || '보스', _bq2.phase2, 3000);
    if (rt.S && rt.S.stage && rt.S.stage.boss && rt.S.stage.boss.cycleFinale && !z._vanguardSpawned && rt.spawnZombie) {
      z._vanguardSpawned = true;
      const vx = z.x + 3.2, vz = z.z + 2.2;
      const vg = rt.spawnZombie('elite', vx, vz);
      if (vg) { vg.elite = true; rt.showJudge('윤회 결전 — 정예 호위 출현!'); }
    }
  }
  if (nextPhase === 3) z.phase3 = true;
  if (z.obj && rt.art && rt.art.setBossPhase) rt.art.setBossPhase(z.obj, nextPhase, pfx.auraHex);
  /* v2.29 보스 2·3페이즈 전환 시 3D 전장 안개·조명 색감 시프트 */
  if (rt.three) {
    if (rt.three.lights) rt.three.lights.burst(z.x, 2.2, z.z, { color: pfx.auraHex || 0xff4234, intensity: 9.0, duration: 0.75, distance: 26 });
    if (rt.three.scene && rt.three.scene.fog && rt.three.scene.fog.color && rt.three.scene.fog.color.lerp) {
      const targetHex = nextPhase >= 3 ? 0x26090e : 0x220c12;
      rt.three.scene.fog.color.lerp(new (rt.three.scene.fog.color.constructor)(targetHex), 0.38);
    }
  }
  playAudio('setBossPhase', nextPhase);
  z.phaseCutInvulnUntil = nowT + invulnDur;
  const pMax = z.poiseMax || 6;
  z.poise = Math.min(pMax, (z.poise || 0) + pMax * (nextPhase === 3 ? 0.45 : 0.40));
  if (rt.S && rt.S.hero) {
    const dx = rt.S.hero.x - z.x, dz = rt.S.hero.z - z.z, d = Math.hypot(dx, dz) || 0.01;
    if (d < 5.2) {
      const push = 5.2 - d;
      const pushed = rt.clipBound({ x: rt.S.hero.x + (dx / d) * push, z: rt.S.hero.z + (dz / d) * push });
      rt.S.hero.x = pushed.x;
      rt.S.hero.z = pushed.z;
      if (rt.three && rt.three.hero) rt.placeGroup(rt.three.hero, rt.S.hero.x, rt.S.hero.z);
    }
  }
  if (rt.S && !rt.a11yShake() && !rt.reducedMotion()) {
    rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 1.35);
    rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, nextPhase === 3 ? 4.8 : 3.6);
  }
  if (rt.three && rt.three.shaderFx3d) {
    rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.4, r1: Math.max(5.8, pfx.swirlR * 1.25), colorHex: pfx.hex, coreHex: pfx.core || 0xfff8ee, dur: 0.56 });
  }
  addShake(nextPhase === 3 ? 0.85 : 0.72);
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, 0.07);
  rt.inkFx.ring(nextPhase === 3 ? rt.arenaR() : pfx.swirlR, pfx.ringCss || (nextPhase === 3 ? rt.FX_COLORS.gold : rt.FX_COLORS.vermilion), 0.78);
  if (rt.three && rt.three.vfx3d) {
    const pCol = pfx.hex;
    const pCore = pfx.core || 0xfff8ee;
    const bolts = pfx.bolts || 1;
    for (let bi = 0; bi < bolts; bi++) {
      const ang = (bi / bolts) * Math.PI * 2;
      const rad = bi === 0 ? 0 : 2.6;
      const bx = z.x + Math.cos(ang) * rad;
      const bz = z.z + Math.sin(ang) * rad;
      rt.three.vfx3d.spawnLightning({ x: bx, y: 9.2, z: bz }, { x: bx, y: 0.2, z: bz }, { color: pCol, core: pCore, hold: 0.18, fade: 0.28, sparks: bi === 0 ? 24 : 12 });
    }
    rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 1.8, r1: pfx.swirlR, accentHex: pCol, dur: 0.62 });
    rt.three.vfx3d.triggerImpactFrame({ dur: 0.085, safe: rt.a11yShake() });
    rt.triggerGroundCrackHeat(z.x, z.z, pfx.swirlR, pCol);
  }
  playAudio('gong');
  triggerSafeImpactFrame(0.075);
  const _bqPhase = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
  const _phaseLine = (nextPhase === 2 && _bqPhase && _bqPhase.phase2) ? _bqPhase.phase2 : cutMsg;
  const _didPhaseCinema = rt.startPhaseCut ? rt.startPhaseCut(z, nextPhase, cutTitle, _phaseLine) : false;
  if (!_didPhaseCinema) {
    rt.showJudge(cutTitle);
    rt.toast(cutMsg);
  }
  if (!z.finaleCleared) startFinaleTrial(z);
  rt.telemetry.event('boss_phase', { stage: rt.S.stageNo, act: act, phase: nextPhase, seqI: z.seqI, hpRatio: +(z.hp / Math.max(1, z.maxHp)).toFixed(2) });
}
function makeSignature(z, kind) {
  const rite = newSignature(kind, z, rt.S.hero, rt.S.arena, rt.clampPointToArena, rt.S.stageNo > 16);
  if (kind === 'bell' && rt.clipWorld) {
    // Pick a lane that leaves space for the lure, even in the narrow corridor.
    const bell = rite.props[0];
    const aim = Math.atan2(bell.z-z.z, bell.x-z.x);
    let best = 0;
    for (let i = 0; i < 16; i++) {
      const angle = aim + i * Math.PI / 8;
      for (let length = 1; length <= 9; length++) {
        const x = z.x + Math.cos(angle)*length, zz = z.z + Math.sin(angle)*length;
        const world = rt.clipWorld({x, z:zz}, 1.2);
        const arena = rt.clampPointToArena(x,zz,1.5);
        if (Math.hypot(world.x-x,world.z-zz) > 0.1 || Math.hypot(arena.x-x,arena.z-zz) > 0.1) break;
        if (length > best) { best = length; bell.x = x; bell.z = zz; }
      }
      if (best === 9) break;
    }
  }
  for (const prop of rite.props) {
    if (!prop.label || !rt.resolvePropCollision) continue;
    const free = rt.resolvePropCollision(prop.x,prop.z,0.9);
    Object.assign(prop,rt.clampPointToArena(free.x,free.z,1.2));
  }
  rt.showJudge(signatureHint(rite));
  playAudio('drum');
  return rite;
}
function startFinaleTrial(z) {
  const baseStage = ((Math.max(1, (rt.S.stageNo | 0) || 1) - 1) % 16) + 1;
  if (baseStage === 16 && z.pearlsReturned) startInkRite(z);
  else {
    const kind = { 4: 'bell', 8: 'sheath', 12: 'lamps', 16: 'pearls' }[baseStage];
    // Rotate the previous trials back in on later cycles; never stack two tests.
    const legacy = baseStage === 8 ? Math.floor((rt.S.stageNo - 1) / 16) % 2 === 1 :
      Math.floor((rt.S.stageNo - 1) / 16) % 3 === 2;
    const trial = kind && (!legacy || baseStage === 16) ? makeSignature(z, kind) :
      createTrial(rt.S.stageNo, z.phase, z, rt.S.hero, rt.S.arena, rt.clampPointToArena);
    if (trial) {
      endBossSide(z);
      z.trial = trial; z.state = 'actTrial'; z.pat = trial.kind;
      z.openUntil = 0; z.stun = 0; z.leapY = 0; z.stateT = 0;
    }
  }
}
// The first blast leaves the only shelter. Phase three adds a second bait,
// but never moves that original shelter.
function startInkRite(z) {
  endBossSide(z);
  z.openUntil = 0;
  z.stun = 0;
  z.leapY = 0;
  z.state = 'inkRite';
  z.pat = 'inkRite';
  z.stateT = 0;
  const first = rt.clampPointToArena(rt.S.hero.x, rt.S.hero.z, 1);
  z.inkRite = { first, target: first, beat: 1, blasts: z.phase === 3 ? 2 : 1,
    duration: 2.6, radius: 2.8, misses: 0 };
  playAudio('gong');
}
function stepInkRite(z) {
  const rite = z.inkRite;
  if (z.stateT < rite.duration) return true;
  const returning = rite.beat > rite.blasts;
  const inside = rt.dist(rt.S.hero, rite.target) <= rite.radius;
  const failed = returning ? !inside : inside;
  if (failed) {
    rite.misses++;
    heroHurtForce(returning ? 38 : 26, returning ? '첫 묵흔으로 돌아가지 못했습니다.' : '묵흔 폭발에 맞았습니다.');
  }
  if (!rt.S.playing) return true;
  if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(rite.target.x, rite.target.z,
    { r0: 0.3, r1: rite.radius, colorHex: returning ? 0x50dbbc : 0xf36649, dur: 0.36 });
  if (rt.three && rt.three.vfxLab) {
    if (returning) rt.three.vfxLab.spawnSpiralWard(rite.target.x, rite.target.z, { r: rite.radius * 1.15, speed: 1.8 });
    else rt.three.vfxLab.spawnBossBurst(rite.target.x, rite.target.z, { r: rite.radius * 1.25, speed: 1.45, noDisc: true });
  }
  if (returning) {
    z.inkRite = null;
    z.state = 'walk';
    z.stateT = 0;
    const clean = rite.misses === 0;
    // Standing still also ends inside the shelter: require an actual escape.
    if (z.phase === 3 && inside && rite.misses < rite.blasts) z.finaleCleared = true;
    if (!z.finaleCleared && z.hp <= z.maxHp * 0.10 + 0.001) z.finaleRetryAt = rt.S.elapsed + 2.5;
    if (clean) {
      z.openUntil = rt.S.elapsed + 3;
      rt.addCharge(18);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 1.2, r1: 5.2, accentHex: 0x62f2c8, dur: 0.52 });
    }
    rt.showJudge(clean ? '묵흔 역류 완파 · 3초 빈틈!' : '역류 종료');
    rt.telemetry.event('ink_rite', { phase: z.phase, misses: rite.misses });
    return true;
  }
  rite.beat++;
  const recall = rite.beat > rite.blasts;
  rite.target = recall ? rite.first : rt.clampPointToArena(rt.S.hero.x, rt.S.hero.z, 1);
  rite.duration = recall ? 3.2 : 2.2;
  z.stateT = 0;
  playAudio(recall ? 'gong' : 'drum');
  return true;
}
function bossPhaseCheck(z) {
  const B = bossCfg();
  const ratio = z.hp / Math.max(1, z.maxHp);
  const hasP3 = !!(B.phase3 || (rt.S.stageNo || 1) >= 12);
  if (!z.phase2 && ratio <= 0.605) {
    triggerPhaseCut(z, 2, 1.15);
    if (z.obj && z.obj.userData && z.obj.userData.rim && z.obj.userData.rim.material && z.obj.userData.rim.material.color) {
      z.obj.userData.rim.material.color.setHex(0xff4a38);
      z.obj.userData.rim.material.opacity = 0.82;
      z.obj.userData.rimHex = 0xff4a38; z.obj.userData.rimOp = 0.82;
    }
  } else if (hasP3 && !z.phase3 && ratio <= 0.305) {
    if (z.obj && z.obj.userData && z.obj.userData.rim && z.obj.userData.rim.material && z.obj.userData.rim.material.color) {
      z.obj.userData.rim.material.color.setHex(0xd858ff);
      z.obj.userData.rim.material.opacity = 0.90;
      z.obj.userData.rimHex = 0xd858ff; z.obj.userData.rimOp = 0.90;
    }
    rt.S.phaseTele = rt.CFG.phase3Tele || 0.9;
    if (rt.S.arena && B.phase3) {
      rt.S.arena.r0 = rt.S.arena.r0 || rt.S.arena.r;
      rt.S.arena.r = Math.min(rt.S.arena.r, rt.CFG.phase3R || 9);
      rt.S.arena.fixedR = rt.S.arena.r;
      if (rt.three && rt.three.arena) {
        const k = rt.S.arena.r / (rt.S.arena.r0 || rt.CFG.arenaR || 12);
        rt.three.arena.group.scale.set(k, 1, k);
      }
    }
    triggerPhaseCut(z, 3, 1.25);
  }
}
/* v0.52 / v1.08: 보스 스킬명 + 대응 행동 + 정밀 타이밍 배너 데이터 (modules/bossPatterns.js 위임) */
function bossBannerInfo(z) {
  const act = (rt.S && rt.S.stage) ? rt.actOf(rt.S.stage.id) : 1;
  return rt.buildBossBannerInfo(z, bossPat(), rt.bossTiming(), act);
}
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
  if (rt.S.hp <= 0) { rt.endRun(false, rt.challengeOf(rt.S.challenge) ? rt.challengeOf(rt.S.challenge).name + '에서 쓰러졌습니다.' : '좀비에게 닿았습니다.'); return; }
  if (rt.S.challenge) { rt.challengeProgress(); return; }
  if (rt.S.boss && !rt.S.boss.alive) { if ((rt.S.bossFinishT || 0) > 0) return; rt.endRun(true, '귀물을 베었습니다.'); }
}
  return { applySkin, bossCfg, calcHeroDamage, bossHasNewGimmick, bossMinions, bossPat, bossPatList, bossPhaseCheck, bossPoise, bossVisualOf, breakPillar, breakTotem, chantStroke, clashStroke, clearOrbitSpirits, cloneHeld, codexBoss, codexEvo, codexMon, dashAtBoss, drawBossPat, endBossSide, endShrink, goldShotMaterial, hazardGeo, hazardPool, heroHurt, heroHurtForce, kiaiTap, kiaiWin, makePillarObj, makeReflectMesh, makeTotemObj, maybeEnd, mirrorSave, noteHit, notePatSeen, popClone, reflectGoldShots, reflectReady, refreshBossGlyphs, releaseShotMesh, relicDmgAdd, revealBoss, rhythmTap, sealStroke, shotGeo, shotMaterial, shotPool, showBossCard, spawnHazard, spawnShot, startBossPattern, startSeal, stepBoss, stepBossSummons, stepEnemySpecial, stepHazards, stepReflects, stepShots, stepShrink, summonDodgeTarget, syncBossOrbitSpirits, totemPool, trailMaterial, veilStroke };
}
