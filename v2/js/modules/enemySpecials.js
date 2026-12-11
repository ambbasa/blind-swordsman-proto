/* v2/js/modules/enemySpecials.js — 심안: 묵검 v444 일반·정예 원귀 특수 행동 및 영웅 피격 모듈 */

export function createEnemySpecials(deps) {
  const { $, rt, playAudio, addShake, addGoldEdge, spawnShot } = deps;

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
  rt.S.mirrorCd = 45.0;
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
/* v527 거꾸로 된 탑: 받는 피해 고정 +10 → 비율 +20%로 전 구간 일관화 (relicDmgAdd는 하위 호환 0 반환) */
function relicDmgAdd() { return 0; }
function relicTakenMul() { return (rt.relicOn && rt.relicOn(rt.save, 'tower')) ? 1.20 : 1.0; }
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
  const base = Math.round((rt.modeDmg(scaled) + relicDmgAdd()) * relicTakenMul() * ((rt.S && rt.S.altarTakenMul) || 1));
  const vSt = (rt.S && (rt.S.vulnStacks || 0) > 0 && (rt.S.vulnT || 0) > 0) ? rt.S.vulnStacks : 0;
  const vMul = vSt >= 3 ? 1.75 : (vSt === 2 ? 1.45 : (vSt === 1 ? 1.20 : 1.0));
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
  if (rt.S.styleLive > 0) rt.S.styleLive = Math.max(0, rt.S.styleLive * 0.65);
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

  return {
    stepEnemySpecial, noteHit, mirrorSave, relicDmgAdd, enemyAtkScale,
    calcHeroDamage, heroHurt, bomberBlast
  };
}
