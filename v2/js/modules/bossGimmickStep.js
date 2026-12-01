/* v2/js/modules/bossGimmickStep.js — 보스 6대 기믹(도넛·소크·리듬·혈사슬·시선·피자) 및 횡참 스텝 핸들러 */

export function createBossGimmickStep(rt, deps) {
  const {
    heroHurt, heroHurtForce, notePatSeen, applyVulnStack, clearZoneSpirits,
    spawnDonutZoneSpirit, spawnPizzaSafeSpirit, bossJustDodge,
    bossPoise, spawnBossShot, spawnBossWave
  } = deps;
  const hurtForce = heroHurtForce || heroHurt;
  function playAudio(method) {
    if (rt.audio && rt.audio[method]) rt.audio[method].apply(rt.audio, Array.prototype.slice.call(arguments, 1));
  }

  /* v1.02 신규 기믹 1: 청록 도넛 안전지대 댄스 (2연속 In/Out) */
  function stepDonut(z, dt, P) {
    if (!z.donut) return null;
    const dn = z.donut;
    if (z.stateT >= dn.dur) {
      const d = rt.dist(z, rt.S.hero);
      const hit = dn.safeInside ? (d > dn.innerR + 0.35) : (d <= dn.innerR - 0.35);
      if (rt.three) {
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.6, z.z, { color: 0x4dd4ff, intensity: 6.5, duration: 0.34, distance: 16 });
        if (rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: dn.safeInside ? dn.innerR : 0.6, r1: dn.safeInside ? dn.outerR : dn.innerR, colorHex: 0xff4d3d, coreHex: 0x85f5d4, dur: 0.40 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnBossBurst(z.x, z.z, { r: dn.safeInside ? 10.5 : dn.innerR * 1.25, noDisc: true });
      }
      playAudio('bossSlam');
      z._strikeFxT = 0.28; z._strikeAnim = 'slam';
      if (hit) {
        dn.failed = true;
        applyVulnStack('도넛 결계 폭발에 맞았습니다.');
      } else {
        notePatSeen('donut', 'dodge');
        rt.addCharge(10);
        rt.addHitstop(0.04);
        rt.inkFx.ring(3.6, rt.FX_COLORS.gold, 0.45);
        playAudio('justParry');
        rt.showJudge(dn.step === 0 ? '첫 회피 · 다음 안전지대로!' : '두 번째 회피!');
      }
      if (z.state !== 'donut') { clearZoneSpirits('donut'); z.donut = null; return true; }
      if (dn.step === 0) {
        dn.step = 1; dn.safeInside = !dn.safeInside; z.stateT = 0;
        spawnDonutZoneSpirit(z, dn);
        playAudio('bell', 0, 'circle');
      } else {
        clearZoneSpirits('donut');
        z.donut = null;
        z.state = 'walk'; z.stateT = 0;
        if (!dn.failed) {
          bossPoise(z, 2.4);
          z.openUntil = Math.max(z.openUntil || 0, rt.S.elapsed + 3);
          rt.showJudge('도넛 파훼! 3초 빈틈 노출!');
        }
      }
    }
    return true;
  }

  /* v1.02 신규 기믹 2: 호박빛 소크 결계 기둥 */
  function stepSoak(z, dt, P) {
    if (!z.soak) return null;
    const ps = z.soak.pillars;
    let remain = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.done) continue;
      p.t += dt;
      if (rt.dist(rt.S.hero, p) <= p.r + 0.5) {
        p.done = true;
        rt.addCharge(25);
        bossPoise(z, 2.0);
        playAudio('justParry');
        rt.inkFx.ring(3.2, rt.FX_COLORS.gold, 0.48);
        if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(p.x, p.z, { r0: 0.5, r1: 4.0, colorHex: 0xf2b84b, coreHex: 0xfff8dc, dur: 0.36 });
        notePatSeen('soak', 'clear');
        rt.showJudge('결계 흡수! 참 +25 · 강인도 -2');
      } else if (p.t >= p.dur) {
        p.done = true;
        playAudio('explode');
        applyVulnStack('결계 기둥이 폭주했습니다.');
      } else {
        remain++;
      }
    }
    if (remain === 0) { clearZoneSpirits('soak'); z.soak = null; if (z.state === 'soak') { z.state = 'walk'; z.stateT = 0; } }
    return true;
  }

  /* v1.02 신규 기믹 3: 세키로식 3연속 리듬 패링 */
  function stepRhythm(z, dt, P) {
    if (!z.rhythm) return null;
    const rh = z.rhythm;
    rh.t += dt;
    const dur = rh.beats[rh.idx] || 0.6;
    if (rh.t >= dur + 0.10) {
      if (!rh.handled) {
        z._strikeFxT = 0.24; z._strikeAnim = 'strike';
        applyVulnStack('삼연격 박자를 놓쳤습니다.');
      }
      rh.idx++; rh.t = 0; rh.handled = false;
      if (rh.idx >= rh.beats.length) {
        if (rh.ok >= 3) {
          notePatSeen('rhythm', 'parry');
          bossPoise(z, 3.0);
          if (rt.S && (!rt.a11yShake() && !rt.reducedMotion())) rt.S.justParryInvertT = 0.14;
          rt.showJudge('삼연파훼 — 대경직!');
        }
        z.rhythm = null; if (z.state === 'rhythm') { z.state = 'walk'; z.stateT = 0; }
      } else {
        playAudio('drum');
      }
    }
    return true;
  }

  /* v1.02 신규 기믹 4: 혈사슬 결속 (7.5m 이탈 절단) */
  function stepTether(z, dt, P) {
    if (!z.tether) return null;
    const d = rt.dist(z, rt.S.hero);
    if (d >= z.tether.breakDist) {
      clearZoneSpirits('tether');
      z.tether = null;
      z.openUntil = Math.max(z.openUntil || 0, rt.S.elapsed + 1.8);
      bossPoise(z, 1.5);
      playAudio('justParry');
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(rt.S.hero.x, rt.S.hero.z, 20, { color: 0x85f5d4, speed: 7.5 });
      notePatSeen('tether', 'break');
      rt.showJudge('사슬 절단 — 빈틈 노출!');
      if (z.state === 'tether') { z.state = 'stun'; z.stateT = 0; z.stunT = 1.6; }
      return true;
    }
    if (!rt.S.dash && d > 1.8) {
      const pull = 1.65 * dt;
      rt.S.hero.x += ((z.x - rt.S.hero.x) / d) * pull;
      rt.S.hero.z += ((z.z - rt.S.hero.z) / d) * pull;
    }
    if (z.stateT >= z.tether.dur) {
      clearZoneSpirits('tether');
      z.tether = null;
      applyVulnStack('혈사슬을 끊지 못했습니다.');
      z.state = 'walk'; z.stateT = 0;
    }
    return true;
  }

  /* v1.03 신규 기믹 5: 시선 회피 (Gaze) 틱 */
  function stepGaze(z, dt, P) {
    if (!z.gaze) return null;
    if (z.stateT >= z.gaze.dur) {
      const ha = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      const diff = Math.abs(Math.atan2(Math.sin(ha - z.gaze.aimA), Math.cos(ha - z.gaze.aimA)));
      clearZoneSpirits('gaze');
      z._strikeFxT = 0.28; z._strikeAnim = 'strike';
      if (diff <= 0.96 && rt.dist(z, rt.S.hero) <= 8.3) {
        applyVulnStack('보스의 붉은 시선에 걸렸습니다.');
      } else {
        notePatSeen('gaze', 'dodge');
        bossPoise(z, 1.5);
        rt.addCharge(12);
        z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
        playAudio('justParry');
        rt.showJudge('배후 회피 성공 — 3초 빈틈 노출!');
      }
      z.gaze = null; if (z.state === 'gaze') { z.state = 'walk'; z.stateT = 0; }
    }
    return true;
  }

  /* v1.03 신규 기믹 6: 6조각 부채꼴 순차 절단 (Pizza) 틱 */
  function stepPizza(z, dt, P) {
    if (!z.pizza) return null;
    const pz = z.pizza;
    if (z.stateT >= pz.dur) {
      const ha = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
      const rel = (((ha - pz.baseA) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const sliceIdx = Math.floor(rel / (Math.PI / 3)) % 6;
      const inDanger = ((sliceIdx % 2 === 1) === !!pz.oddDanger);
      playAudio('bossSlam');
      if (rt.three && rt.three.lights) rt.three.lights.burst(z.x, 1.6, z.z, { color: 0xff4d3d, intensity: 6.5, duration: 0.3, distance: 16 });
      if (rt.three && rt.three.vfxLab) rt.three.vfxLab.spawnBossBurst(z.x, z.z, { r: 9.5, noDisc: true });
      z._strikeFxT = 0.28; z._strikeAnim = 'strike';
      if (inDanger) {
        pz.failed = true;
        applyVulnStack('부채꼴 절단에 피격되었습니다.');
      } else {
        notePatSeen('pizza', 'dodge');
        rt.addCharge(10);
        rt.addHitstop(0.04);
        rt.inkFx.ring(3.6, rt.FX_COLORS.gold, 0.45);
        playAudio('justParry');
        rt.showJudge(pz.step === 0 ? '첫 회피 · 다음 안전지대로!' : '두 번째 회피!');
      }
      if (z.state !== 'pizza') { clearZoneSpirits('pizza'); z.pizza = null; return true; }
      if (pz.step === 0) {
        pz.step = 1; pz.oddDanger = !pz.oddDanger; z.stateT = 0;
        spawnPizzaSafeSpirit(z, pz);
        playAudio('drum');
      } else {
        clearZoneSpirits('pizza');
        z.pizza = null;
        z.state = 'walk'; z.stateT = 0;
        if (!pz.failed) {
          bossPoise(z, 2.4);
          z.openUntil = Math.max(z.openUntil || 0, rt.S.elapsed + 3);
          rt.showJudge('안전 칸 파훼! 3초 빈틈 노출!');
        }
      }
    }
    return true;
  }

  /* v0.52 신규 스킬 — 언월 횡참(sweepTele): 광역 부채꼴 베기 + 전진 초승달 검기 파동 */
  function stepSweepTele(z, dt, P) {
    if (!z.sweep) return null;
    const sw = z.sweep;
    if (!z._warnTicked && z.stateT >= sw.tele * 0.78) {
      z._warnTicked = true;
      playAudio('bell', 0, 'vline');
    }
    if (z.stateT >= sw.tele) {
      z._warnTicked = false;
      const a = sw.aimA, half = sw.arc * 0.5, R = sw.range;
      rt.bossFx.triggerSweepBurst(z.x, z.z, a, R);
      if (rt.three) {
        const sx = z.x + Math.cos(a) * 1.6, sz = z.z + Math.sin(a) * 1.6;
        if (rt.three.lights) rt.three.lights.burst(sx, 1.4, sz, { color: 0xff5a3c, intensity: 6.4, duration: 0.28, distance: 15 });
        if (rt.three.vfx3d) {
          rt.three.vfx3d.spawnSwirl(sx, sz, { r0: 1.0, r1: (R || 5.5) * 0.85, accentHex: 0xf04832, dur: 0.34 });
          rt.three.vfx3d.spawnSparks(sx, sz, 18, { color: 0xff9842, speed: 8.2 });
        }
      }
      rt.makeBossSlash(
        { x: z.x + Math.cos(a - half * 0.85) * 2.8, z: z.z + Math.sin(a - half * 0.85) * 2.8 },
        { x: z.x + Math.cos(a + half * 0.85) * 3.8, z: z.z + Math.sin(a + half * 0.85) * 3.8 },
        { width: 3.4, height: 1.0 }
      );
      if (rt.audio) { if (rt.audio.bossCharge) rt.audio.bossCharge(); else rt.audio.slash(); }
      rt.S.shake = Math.max(rt.S.shake || 0, 0.52);
      /* 전진 초승달 검기 파동 발사 (+ 2페이즈/4장 이상에서는 양옆 살부적 2발, 그중 1발은 패링 가능 금빛) */
      spawnBossWave(z, a);
      if (z.phase2 || (rt.S.stageNo || 1) >= 4) {
        spawnBossShot(z, a - 0.42, true);
        spawnBossShot(z, a + 0.42, false);
      }
      /* 근거리 부채꼴 타격 판정 */
      const dx = rt.S.hero.x - z.x, dz = rt.S.hero.z - z.z, d = Math.hypot(dx, dz);
      if (d <= R + 0.35) {
        let da = Math.atan2(dz, dx) - a;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) <= half) {
          let escapingSweep = false;
          if ((rt.S._bossDashSpamN || 0) < 3 && rt.S.dash && rt.S.dash.to) {
            const tx = rt.S.dash.to.x - z.x, tz = rt.S.dash.to.z - z.z, td = Math.hypot(tx, tz);
            let tda = Math.atan2(tz, tx) - a;
            while (tda > Math.PI) tda -= Math.PI * 2;
            while (tda < -Math.PI) tda += Math.PI * 2;
            escapingSweep = td > R + 0.35 || Math.abs(tda) > half;
          }
          if (escapingSweep) bossJustDodge(z);
          else {
            const k = d > 0.01 ? d : 1;
            const kb = rt.clipBound({ x: rt.S.hero.x + dx / k * 2.0, z: rt.S.hero.z + dz / k * 2.0 });
            rt.S.hero.x = kb.x; rt.S.hero.z = kb.z;
            if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
            hurtForce(sw.dmg, rt.getActSkillNames((rt.S && rt.S.stage) ? rt.actOf(rt.S.stage.id) : 1).sweepHit, { vuln: true });
          }
        }
      }
      if (z.state === 'sweepTele') { z.state = 'stun'; z.stateT = 0; z.stunT = sw.stun || 0.85; z.sweep = null; }
    }
    return true;
  }

  /* v2.19 신규 기믹 1: 저주 혈석 진 */
  function stepWardRing(z, dt, P) {
    if (!z.wardRing) return null;
    if (z.stateT >= z.wardRing.dur) {
      if (!z.wardRing.failed) {
        notePatSeen('wardRing', 'dodge');
        z.openUntil = Math.max(z.openUntil || 0, rt.S.elapsed + 1.5);
      }
      z.wardRing = null;
      z.state = 'walk'; z.stateT = 0;
    }
    return true;
  }

  /* v2.19 신규 기믹 2: 십자 검기 난무 (+ → × 2연속 교차 참격) */
  function stepCrossSlash(z, dt, P) {
    if (!z.crossSlash) return null;
    const cs = z.crossSlash;
    if (z.stateT >= cs.dur) {
      const hx = rt.S.hero.x - z.x, hz = rt.S.hero.z - z.z;
      const distH = Math.hypot(hx, hz);
      let hit = false;
      if (distH <= cs.len) {
        for (let k = 0; k < 2; k++) {
          const ang = cs.baseAng + k * (Math.PI * 0.5);
          const perp = Math.abs(-Math.sin(ang) * hx + Math.cos(ang) * hz);
          if (perp <= cs.width * 0.86) { hit = true; break; }
        }
      }
      if (rt.three && rt.three.shaderFx3d) {
        rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.0, r1: 8.5, colorHex: 0xff4638, coreHex: 0xffe07a, dur: 0.34 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnBossBurst(z.x, z.z, { r: 8.2, noDisc: true });
      }
      playAudio('bossSlam');
      z._strikeFxT = 0.25; z._strikeAnim = 'sweep';
      if (hit) {
        cs.failed = true;
        applyVulnStack('십자 검기에 베였습니다.');
      } else {
        notePatSeen('crossSlash', 'dodge');
        rt.addCharge(8);
        rt.inkFx.ring(3.2, rt.FX_COLORS.gold, 0.35);
        playAudio('justParry');
        rt.showJudge(cs.step === 0 ? '십자 회피! 대각선 주의!' : '대각선 회피!');
      }
      if (cs.step === 0) {
        cs.step = 1; cs.baseAng = Math.PI * 0.25; z.stateT = 0;
      } else {
        z.crossSlash = null;
        z.state = 'walk'; z.stateT = 0;
        if (!cs.failed) {
          bossPoise(z, 2.2);
          z.openUntil = Math.max(z.openUntil || 0, rt.S.elapsed + 3);
          rt.showJudge('십자 검기 완파! 3초 빈틈!');
        }
      }
    }
    return true;
  }

  /* v2.19 신규 기믹 3: 낙화 연쇄 장판 (3연속 추적 원형 폭발) */
  function stepMeteor(z, dt, P) {
    if (!z.meteor) return null;
    const mt = z.meteor;
    if (z.stateT >= mt.dur) {
      const d = Math.hypot(rt.S.hero.x - mt.x, rt.S.hero.z - mt.z);
      if (rt.three && rt.three.shaderFx3d) {
        rt.three.shaderFx3d.spawnShockwave(mt.x, mt.z, { r0: 0.4, r1: mt.r, colorHex: 0xff6232, coreHex: 0xffe494, dur: 0.35 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnFlamePillar(mt.x, mt.z, { r: mt.r, noDisc: true });
      }
      if (rt.inkFx) rt.inkFx.burst(mt.x, mt.z, rt.FX_COLORS.red || [240, 74, 52], { r1: 48, n: 10, dur: 0.35 });
      /* v2.35 WoW 바닥 빼기(혈월 잔화): 2페이즈 이상 낙화 폭발 자리에 5.5초 잔류 장판 생성 */
      /* v277: 낙화 폭발 후 중복 무효 장판 생성 제거 */
      if (rt.three && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnInkBloom) rt.three.shaderFx3d.spawnInkBloom(mt.x, mt.z, { r: mt.r * 0.95, dur: 2.2, inkHex: 0x2a0c10, rimHex: 0xff5a38 });
      playAudio('bossSlam');
      if (d <= mt.r - 0.30) {
        applyVulnStack('낙화 장판에 피격되었습니다.');
      } else {
        mt.dodged = (mt.dodged || 0) + 1;
        rt.addCharge(5);
      }
      mt.idx += 1;
      if (mt.idx < mt.total) {
        mt.x = rt.S.hero.x; mt.z = rt.S.hero.z; z.stateT = 0;
      } else {
        if (mt.dodged >= (mt.total || 3)) {
          notePatSeen('meteor', 'dodge');
          bossPoise(z, 1.4);
          z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
          rt.showJudge('낙화 3연쇄 완파! 3초 보스 빈틈!');
          playAudio('justParry');
        }
        z.meteor = null;
        if (z.state === 'meteor') { z.state = 'walk'; z.stateT = 0; }
      }
    }
    return true;
  }

  /* v2.34 WoW 기믹 1: 삼재 파동 (좌·중·우 3구역 순차 폭발) */
  function stepSafetyDance(z, dt, P) {
    if (!z.safetyDance) return null;
    const sd = z.safetyDance;
    if (z.stateT >= sd.dur) {
      const relX = (rt.S.hero.x - sd.cx);
      const safeCenterX = (sd.safeBand - 1) * sd.bandW;
      const hit = Math.abs(relX - safeCenterX) > (sd.bandW * 0.5 + 0.28);
      playAudio('bossSlam');
      z._strikeFxT = 0.25; z._strikeAnim = 'slam';
      if (rt.three && rt.three.shaderFx3d) {
        rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.0, r1: 9.0, colorHex: 0xff4638, coreHex: 0xffe07a, dur: 0.34 });
        if (rt.three.shaderFx3d.spawnGroundCrack) rt.three.shaderFx3d.spawnGroundCrack(z.x, z.z, { r: 4.5, glowHex: 0xff5a38, dur: 1.5 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnBossBurst(z.x, z.z, { r: 9.0, noDisc: true });
      }
      if (hit) {
        sd.failed = true;
        applyVulnStack('삼재 파동에 휩쓸렸습니다.', 44);
      } else {
        rt.addCharge(8);
        rt.inkFx.ring(3.2, rt.FX_COLORS.gold, 0.35);
        playAudio('justParry');
      }
      sd.step += 1;
      if (sd.step < sd.total) {
        sd.safeBand = sd.seq[sd.step];
        z.stateT = 0;
      } else {
        if (!sd.failed) {
          notePatSeen('safetyDance', 'dodge');
          bossPoise(z, 1.4);
          z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
          rt.showJudge('삼재 파동 완파! 3초 빈틈 노출!');
        }
        z.safetyDance = null;
        if (z.state === 'safetyDance') { z.state = 'walk'; z.stateT = 0; }
      }
    }
    return true;
  }

  /* v2.34 WoW 기믹 2: 원혼 흡수 (외곽 구슬 수렴 → 일섬으로 차단) */
  function stepSoulOrbs(z, dt, P) {
    if (!z.soulOrbs) return null;
    const so = z.soulOrbs;
    let aliveN = 0;
    for (let i = 0; i < so.orbs.length; i++) {
      const ob = so.orbs[i];
      if (!ob || !ob.alive) continue;
      const dx = z.x - ob.x, dz = z.z - ob.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d <= (z.r || 1.5) + 0.6) {
        ob.alive = false;
        so.absorbed += 1;
        const heal = Math.round((z.maxHp || 1000) * 0.05);
        z.hp = Math.min(z.maxHp, z.hp + heal);
        applyVulnStack('보스가 원혼을 흡수해 폭발했습니다!', 48);
        if (rt.three && rt.three.shaderFx3d) rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.0, r1: 6.5, colorHex: 0xff3a48, coreHex: 0xffb8a0, dur: 0.35 });
        continue;
      }
      ob.x += (dx / d) * ob.spd * dt;
      ob.z += (dz / d) * ob.spd * dt;
      aliveN++;
    }
    if (aliveN === 0 || z.stateT >= so.dur) {
      if (so.absorbed === 0 && so.cut >= so.total) {
        notePatSeen('soulOrbs', 'parry');
        bossPoise(z, 1.8);
        rt.addCharge(16);
        z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
        playAudio('justParry');
        rt.showJudge('원혼 흡수 완전 차단! 3초 빈틈!');
      }
      z.soulOrbs = null;
      if (z.state === 'soulOrbs') { z.state = 'walk'; z.stateT = 0; }
    }
    return true;
  }

  /* v2.34 WoW 기믹 3: 흑월 흡인 (중심 끌어당김 + 반경 5.2m 대폭발) */
  function stepVortexPull(z, dt, P) {
    if (!z.vortexPull) return null;
    const vp = z.vortexPull;
    if (rt.S.hero && !rt.S.dash) {
      const dx = z.x - rt.S.hero.x, dz = z.z - rt.S.hero.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > 1.2) {
        const pull = vp.pullSpd * dt;
        const np = rt.clipBound ? rt.clipBound({ x: rt.S.hero.x + (dx / d) * pull, z: rt.S.hero.z + (dz / d) * pull }) : { x: rt.S.hero.x + (dx / d) * pull, z: rt.S.hero.z + (dz / d) * pull };
        rt.S.hero.x = np.x; rt.S.hero.z = np.z;
        if (rt.three && rt.three.heroSpr) rt.placeGroup(rt.three.heroSpr, rt.S.hero.x, rt.S.hero.z);
      }
    }
    if (z.stateT >= vp.dur) {
      const d = rt.dist(z, rt.S.hero);
      playAudio('bossSlam');
      z._strikeFxT = 0.30; z._strikeAnim = 'slam';
      if (rt.three && rt.three.shaderFx3d) {
        rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 0.8, r1: vp.r * 1.15, colorHex: 0xd83254, coreHex: 0xffe09a, dur: 0.40 });
        if (rt.three.shaderFx3d.spawnGroundCrack) rt.three.shaderFx3d.spawnGroundCrack(z.x, z.z, { r: vp.r * 0.95, glowHex: 0xff3b5c, dur: 1.65 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnBlackHole(z.x, z.z, { r: vp.r, dur: 0.85, noDisc: true });
      }
      if (d <= vp.r - 0.30) {
        applyVulnStack('흑월 흡인 대폭발에 휩쓸렸습니다.', 50);
      } else {
        notePatSeen('vortexPull', 'dodge');
        bossPoise(z, 1.5);
        rt.addCharge(12);
        z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
        rt.inkFx.ring(3.8, rt.FX_COLORS.gold, 0.42);
        playAudio('justParry');
        rt.showJudge('흑월 흡인 탈출! 3초 빈틈 노출!');
      }
      z.vortexPull = null;
      if (z.state === 'vortexPull') { z.state = 'walk'; z.stateT = 0; }
    }
    return true;
  }

  /* v2.34 WoW 기믹 4: 선풍 검기 (0.8초 예고 후 220° 회전 광선) */
  function stepLaserSweep(z, dt, P) {
    if (!z.laserSweep) return null;
    const ls = z.laserSweep;
    if (ls.hitCd > 0) ls.hitCd = Math.max(0, ls.hitCd - dt);
    if (z.stateT >= ls.warn) {
      const prog = rt.clamp((z.stateT - ls.warn) / Math.max(0.1, ls.sweepDur), 0, 1);
      ls.curA = ls.startA + ls.sweepArc * prog;
      if (rt.S.hero && ls.hitCd <= 0) {
        const hx = rt.S.hero.x - z.x, hz = rt.S.hero.z - z.z;
        const ca = Math.cos(ls.curA), sa = Math.sin(ls.curA);
        const along = hx * ca + hz * sa;
        const perp = Math.abs(-sa * hx + ca * hz);
        if (along >= 0.4 && along <= ls.len && perp <= ls.width * 0.86) {
          ls.failed = true;
          ls.hitCd = 0.65;
          applyVulnStack('선풍 검기 광선에 베였습니다.');
        }
      }
      if (prog >= 1) {
        if (!ls.failed) {
          notePatSeen('laserSweep', 'dodge');
          bossPoise(z, 1.6);
          rt.addCharge(14);
          z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
          playAudio('justParry');
          rt.showJudge('선풍 검기 완파! 3초 빈틈 노출!');
        }
        z.laserSweep = null;
        if (z.state === 'laserSweep') { z.state = 'walk'; z.stateT = 0; }
      }
    }
    return true;
  }

  /* v2.35 WoW 기믹 5: 혈월 멸살 (석비 뒤 안전 그림자 엄폐 판정) */
  function stepLosBlast(z, dt, P) {
    if (!z.losBlast) return null;
    const lb = z.losBlast;
    if (z.stateT >= lb.dur) {
      let safe = false;
      if (rt.S.hero) {
        const hx = rt.S.hero.x - z.x, hz = rt.S.hero.z - z.z;
        const hd = Math.hypot(hx, hz);
        const ha = Math.atan2(hz, hx);
        for (let i = 0; i < lb.pillars.length; i++) {
          const pl = lb.pillars[i];
          const pd = Math.hypot(pl.x - z.x, pl.z - z.z);
          const diff = Math.abs(Math.atan2(Math.sin(ha - pl.ang), Math.cos(ha - pl.ang)));
          if (hd >= pd + 0.3 && diff <= 0.36) { safe = true; break; }
        }
      }
      playAudio('bossSlam');
      z._strikeFxT = 0.32; z._strikeAnim = 'slam';
      if (rt.three && rt.three.shaderFx3d) {
        rt.three.shaderFx3d.spawnShockwave(z.x, z.z, { r0: 1.2, r1: 14.0, colorHex: 0xff3438, coreHex: 0xffe49c, dur: 0.45 });
        if (rt.three.shaderFx3d.spawnGroundCrack) rt.three.shaderFx3d.spawnGroundCrack(z.x, z.z, { r: 5.8, glowHex: 0xff4638, dur: 1.8 });
        if (rt.three.vfxLab) rt.three.vfxLab.spawnBossBurst(z.x, z.z, { r: 12.0, dur: 0.65, noDisc: true });
      }
      if (!safe) {
        applyVulnStack('혈월 멸살에 직격되었습니다! (석비 뒤 엄폐 필요)', 62);
      } else {
        notePatSeen('losBlast', 'dodge');
        bossPoise(z, 1.8);
        rt.addCharge(15);
        z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
        rt.inkFx.ring(4.2, rt.FX_COLORS.gold, 0.45);
        playAudio('justParry');
        rt.showJudge('석비 엄폐 성공! 3초 빈틈 노출!');
      }
      z.losBlast = null;
      if (z.state === 'losBlast') { z.state = 'walk'; z.stateT = 0; }
    }
    return true;
  }

  /* v2.35 WoW 기믹 6: 연쇄 낙뢰 (번개 말뚝 2개 절단 시 파훼) */
  function stepChainStake(z, dt, P) {
    if (!z.chainStake) return null;
    const cs = z.chainStake;
    if ((cs.cut || 0) >= 2) {
      notePatSeen('chainStake', 'parry');
      bossPoise(z, 1.6);
      rt.addCharge(15);
      z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + 3.0);
      playAudio('justParry');
      rt.showJudge('연쇄 낙뢰 차단! 3초 빈틈 노출!');
      z.chainStake = null;
      if (z.state === 'chainStake') { z.state = 'walk'; z.stateT = 0; }
      return true;
    }
    if (z.stateT >= cs.dur) {
      playAudio('bossSlam');
      const s0 = cs.stakes[0], s1 = cs.stakes[1];
      if (rt.three && rt.three.vfx3d && s0 && s1) {
        rt.three.vfx3d.spawnLightning({ x: s0.x, y: 1.4, z: s0.z }, { x: s1.x, y: 1.4, z: s1.z }, { color: 0xff4c38, core: 0xfffce8, hold: 0.2, fade: 0.24, sparks: 18 });
      }
      applyVulnStack('연쇄 낙뢰가 폭발했습니다!');
      z.chainStake = null;
      z.state = 'walk'; z.stateT = 0;
    }
    return true;
  }

  const HANDLERS = {
    donut: stepDonut,
    soak: stepSoak,
    rhythm: stepRhythm,
    tether: stepTether,
    gaze: stepGaze,
    pizza: stepPizza,
    sweepTele: stepSweepTele,
    wardRing: stepWardRing,
    crossSlash: stepCrossSlash,
    meteor: stepMeteor,
    safetyDance: stepSafetyDance,
    soulOrbs: stepSoulOrbs,
    vortexPull: stepVortexPull,
    laserSweep: stepLaserSweep,
    losBlast: stepLosBlast,
    chainStake: stepChainStake
  };

  function stepBossGimmick(z, dt, P) {
    const fn = HANDLERS[z.state];
    return fn ? fn(z, dt, P) : null;
  }

  return { stepBossGimmick };
}
