/* v2/js/modules/combatSummons.js — 심안: 묵검 v443 호신 결계·벼락부적·메아리 칼·먹 발자국 소환 스킬 모듈 */

export function createCombatSummons(deps) {
  const {
    rt, upLv, tintZombie, addCharge, hurtZombie, addShake,
    spawnArtFx, applyElement, makeSlash, applyPath, slowMulOf, triggerGroundCrackHeat, autoBudget, blocksBossStatus
  } = deps;

function wardInfo() {
  const lv = upLv('ward');
  if (!lv) return null;
  const W = rt.CFG.ward || {};
  const idx = Math.min(2, Math.max(0, lv - 1));
  const isMan = !!(rt.S && rt.S.evo && rt.S.evo.manryun);
  const maxShield = ((W.shield && W.shield[idx]) || [45, 75, 110][idx]) + (isMan ? (W.manryunBonus || 35) : 0);
  const dur = (W.dur && W.dur[idx]) || [5.5, 6.5, 7.5][idx];
  const cd = ((W.cd && W.cd[idx]) || [12, 10, 8][idx]) * (isMan ? (W.manryunCdMul || 0.82) : 1);
  return {
    lv: lv, maxShield: maxShield, dur: dur, cd: cd,
    breakR: (W.breakR && W.breakR[idx]) || 0,
    breakStun: (W.breakStun && W.breakStun[idx]) || 0,
    breakCharge: (W.breakCharge && W.breakCharge[idx]) || 0,
    manryun: isMan,
    hp: (rt.S && rt.S.wardHp) || 0,
    t: (rt.S && rt.S.wardT) || 0,
    cdT: (rt.S && rt.S.wardCd) || 0
  };
}
function activateWard() {
  const w = wardInfo();
  if (!w || !rt.S) return;
  rt.S.wardHp = w.maxShield;
  rt.S.wardMax = w.maxShield;
  rt.S.wardT = w.dur;
  rt.S.wardCd = 0;
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'circle');
  if (rt.three && rt.three.vfx3d && rt.S.hero) rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, { r0: 0.4, r1: 2.2, colorHex: 0x78d2ff, dur: 0.34 });
  if (rt.renderHud) rt.renderHud();
}
function stepWard(dt) {
  const w = wardInfo();
  if (!w || !rt.S) return;
  if ((rt.S.wardHp || 0) > 0) {
    rt.S.wardT = (rt.S.wardT || 0) - dt;
    if (rt.S.wardT <= 0) {
      rt.S.wardHp = 0;
      rt.S.wardT = 0;
      rt.S.wardCd = w.cd;
      if (rt.renderHud) rt.renderHud();
    }
  } else {
    rt.S.wardCd = Math.max(0, (rt.S.wardCd || 0) - dt);
    if (rt.S.wardCd <= 0) activateWard();
  }
}
function absorbWardDamage(dmg) {
  if (!rt.S || dmg <= 0 || !((rt.S.wardHp || 0) > 0)) return dmg;
  const w = wardInfo();
  const absorbed = Math.min(rt.S.wardHp, dmg);
  rt.S.wardHp = Math.max(0, rt.S.wardHp - absorbed);
  const rem = Math.max(0, dmg - absorbed);
  if (rt.spawnFloater && rt.S.hero) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '결계 -' + Math.round(absorbed), 'score');
  if (rt.three && rt.three.vfx3d && rt.S.hero) rt.three.vfx3d.syncWardDome(rt.S.hero.x, rt.S.hero.z, rt.S.wardHp > 0, { hitPulse: true });
  if (rt.S.wardHp <= 0) {
    rt.S.wardT = 0;
    rt.S.wardCd = w ? w.cd : 10;
    if (rt.three && rt.three.vfx3d && rt.S.hero) {
      const br = (w && w.breakR) || 2.8;
      rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, { r0: 0.6, r1: br, colorHex: 0x78c8ff, coreHex: 0xffffff, dur: 0.34 });
      rt.three.vfx3d.spawnSparks(rt.S.hero.x, rt.S.hero.z, 14, { color: 0x9ee0ff, speed: 7.2 });
      if (w && w.manryun) rt.three.vfx3d.spawnGroundMark(rt.S.hero.x, rt.S.hero.z, { mode: 'frost', radius: 3.6, colorHex: 0x78dcff, dur: 2.4 });
    }
    if (rt.audio && rt.audio.breakCue) rt.audio.breakCue();
    const effBreakR = (w && w.manryun) ? Math.max(4.2, w.breakR || 0) : ((w && w.breakR) || 0);
    if (effBreakR > 0 && rt.S.hero && rt.S.zombies) {
      for (let zi = 0; zi < rt.S.zombies.length; zi++) {
        const z = rt.S.zombies[zi];
        if (!z || !z.alive || z.isBoss) continue;
        const d = rt.dist(z, rt.S.hero);
        if (d <= effBreakR) {
          const ux = d > 0.01 ? (z.x - rt.S.hero.x) / d : 1, uz = d > 0.01 ? (z.z - rt.S.hero.z) / d : 0;
          z.x += ux * 1.8; z.z += uz * 1.8;
          if (w && w.breakStun > 0) z.stun = Math.max(z.stun || 0, w.breakStun);
          if (w && w.manryun) { z.slowT = Math.max(z.slowT || 0, 2.2); tintZombie(z); }
          if (z.obj) rt.placeGroup(z.obj, z.x, z.z);
        }
      }
    }
    if (w && w.breakCharge > 0) {
      addCharge(w.breakCharge);
      rt.showJudge('호신 결계 파열! 참 +' + w.breakCharge);
    } else {
      rt.showJudge('호신 결계 파열!');
    }
  }
  if (rt.renderHud) rt.renderHud();
  return rem;
}
function boltPeriod() {
  const B = rt.CFG.boltCard || {};
  return Math.max(2.5, (B.every || 4.5) - (B.lvStep || 0.4) * Math.max(0, upLv('bolt') - 1));
}
/* 가장 밀집한 지점: 6m 안 원귀 중 2.4m 안에 가장 많이 모인 자리. */
function densestPoint(range) {
  let best = null, bestN = -1;
  (rt.S.zombies || []).forEach(function (z) {
    if (!z.alive || z.hidden || z.isClone || z.isPillar || z.isTotem) return;
    if (rt.dist(z, rt.S.hero) > range && !(z.isBoss && rt.arenaActive())) return;
    let n = 0;
    rt.S.zombies.forEach(function (o) { if (o.alive && !o.hidden && !o.isBoss && !o.isClone && !o.isPillar && !o.isTotem && rt.dist(o, z) <= rt.CFG.boltCard.r + o.r) n++; });
    if (n > bestN) { bestN = n; best = { x: z.x, z: z.z }; }
  });
  return best;
}
function stepBolt(dt) {
  const lv = upLv('bolt');
  if (!lv) return;
  rt.S.boltT = (rt.S.boltT || 0) + dt;
  if (rt.S.boltT < boltPeriod()) return;
  const at = densestPoint(Math.min(rt.ringR(),rt.CFG.boltCard.range || 6));
  if (!at) return;
  rt.S.boltT = 0;
  rt.S.bolts = rt.S.bolts || [];
  rt.S.bolts.push({ x: at.x, z: at.z, t: 0, delay: rt.CFG.boltCard.tele || 0.6, r: rt.CFG.boltCard.r || 2.2, done: false });
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  rt.telemetry.event('auto_skill', { kind: 'bolt', lv: lv, stage: rt.S.stageNo });
}
function stepBolts(dt) {
  if (!rt.S.bolts || !rt.S.bolts.length) return;
  rt.S.bolts.forEach(function (b) {
    b.t += dt;
    if (b.done || b.t < b.delay) return;
    b.done = true;
    addShake(0.34);
    /* v1.00 벼락부적 3D 낙뢰 + 충격파 + 점광원 + 지면 균열 발열 */
    const isNoebing = !!(rt.S.evo && rt.S.evo.noebing);
    if (rt.three) {
      if (rt.three.lights) rt.three.lights.burst(b.x, 1.8, b.z, { color: isNoebing ? 0x8ce8ff : 0xffe48c, intensity: 7.2, duration: 0.32, distance: 16 });
      if (rt.three.vfx3d) {
        rt.three.vfx3d.spawnLightning({ x: b.x + (Math.random() - 0.5) * 1.2, y: 11.5, z: b.z + (Math.random() - 0.5) * 1.2 }, { x: b.x, y: 0.15, z: b.z }, { color: isNoebing ? 0x7ce4ff : 0x9ec4ff, core: 0xfffce8, hold: 0.14, fade: 0.20, sparks: 12 });
        rt.three.vfx3d.spawnImpactBurst(b.x, b.z, { radius: b.r * 0.9, colorHex: isNoebing ? 0x78dcff : 0xffb848, coreHex: 0xfffce8, ring: true, crater: !isNoebing, markMode: isNoebing ? 'frost' : undefined, sparkCount: 10, debrisCount: 8, smokeTint: isNoebing ? 'snow' : 'soot', smokeCount: 4 });
      }
      triggerGroundCrackHeat(b.x, b.z, b.r * 1.4, isNoebing ? 0x8ce8ff : 0xffd26a);
    }
    const _bLv = Math.max(1, upLv('bolt') || 1);
    const dmg = (rt.CFG.boltCard.dmg || 28) + (rt.CFG.boltCard.dmgStep || 10) * (_bLv - 1);
    const targets = rt.S._boltTargets || (rt.S._boltTargets = []);
    targets.length = 0;
    for (let _bi = 0; _bi < rt.S.zombies.length; _bi++) {
      const z = rt.S.zombies[_bi];
      if (z && z.alive && !z.hidden && !z.isClone && !z.isPillar && !z.isTotem && rt.dist(z, b) <= b.r + z.r) targets.push(z);
    }
    const perTarget = Math.min(dmg,autoBudget()/Math.max(1,targets.length));
    if (perTarget < .001) return;
    targets.forEach(function (z) {
      if (!z.alive || blocksBossStatus(z)) return;
      hurtZombie(z, perTarget, 'bolt', rt.S.lastDash);
      rt.S.boltHits = (rt.S.boltHits || 0) + 1;
      if (z.alive && rt.S.evo && rt.S.evo.noebing) { if(z.isBoss) z.chilled=true; else z.frozen = Math.max(z.frozen || 0, rt.CFG.boltCard.freeze || 1.5); tintZombie(z); }
    });
  });
  let bw = 0;
  for (let bi = 0; bi < rt.S.bolts.length; bi++) {
    const b = rt.S.bolts[bi];
    if (!(b.done && b.t > b.delay + 0.58)) rt.S.bolts[bw++] = b;
  }
  rt.S.bolts.length = bw;
}
/* 메아리 칼: 일섬 0.5초 뒤 같은 경로에 잔영이 지나간다(피해 40/55/70%). */
function queueEcho(rec) {
  const lv = upLv('echo');
  if (!lv || !rec || !rec.segs || !rec.segs.length) return null;
  const seg = rec.segs[rec.segs.length - 1];
  if (!seg || !seg.from || !seg.to) return null;
  rt.S.echoes = rt.S.echoes || [];
  const e = { from: { x: seg.from.x, z: seg.from.z }, to: { x: seg.to.x, z: seg.to.z }, t: rt.CFG.echoCard.delay || 0.5, mul: (rt.CFG.echoCard.mul || [0.4, 0.55, 0.7])[Math.min(2, lv - 1)] };
  e.stroke = rec;
  rt.S.echoes.push(e);
  return e;
}
function stepEchoes(dt) {
  if (!rt.S.echoes || !rt.S.echoes.length) return;
  const list = rt.S.echoes;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    e.t -= dt;
    if (e.t > 0) { list[w++] = e; continue; }
    if (Math.hypot(e.to.x - rt.S.hero.x, e.to.z - rt.S.hero.z) > rt.ringR() * 2.4) continue;
    rt.stampSkill('echo', e.to.x, e.to.z);
    const r = rt.pathR(), dmg = rt.dashDmg() * e.mul;
    for (let _ei = 0, _elen = rt.S.zombies.length; _ei < _elen; _ei++) {
      const z = rt.S.zombies[_ei];
      if (!z || !z.alive || z.isClone || z.isPillar || z.isTotem) continue;
      if (rt.segDist(z.x, z.z, e.from.x, e.from.z, e.to.x, e.to.z) > r + z.r) continue;
      hurtZombie(z, dmg, 'echo', e.stroke);
    }
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnSlashRibbon(e.from, e.to, { colorHex: 0x72d8e8, coreHex: 0xeaffff, inkHex: 0x0a161c, width: 1.05, dur: 0.28 });
      rt.three.vfx3d.spawnSparks(e.to.x, e.to.z, 8, { color: 0x9ef0ff, speed: 5.8 });
    }
    if (e.stroke) e.stroke.echo = e.mul;
  }
  list.length = w;
}
/* v2.23 먹 발자국 리워크: 착지 먹폭발 + 2.5초 웅덩이(일섬 피해 +35~65% 취약 낙인 + 지속 먹 피해) */
function dropInkStep(at) {
  const lv = upLv('inkstep');
  if (!lv || !at || !rt.S) return null;
  const cfg = rt.CFG.inkStep || {};
  const idx = Math.min(2, lv - 1);
  const r = cfg.r || 2.2;
  const vuln = (cfg.vuln || [0.35, 0.50, 0.65])[idx];
  const dps = (cfg.dps || [0.6, 0.9, 1.2])[idx];
  const burst = (cfg.burst || [0.9, 1.3, 1.8])[idx];
  rt.S.inkSteps = rt.S.inkSteps || [];
  const p = { x: at.x, z: at.z, t: cfg.dur || 2.5, r: r, vuln: vuln, dps: dps, tickT: 0.45 };
  rt.S.inkSteps.push(p);
  if (rt.S.inkSteps.length > 14) rt.S.inkSteps.shift();
  /* v2.35 먹물 가장자리 안료 응집 3D 웅덩이 번짐 */
  const zs = rt.S.zombies || [];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    if (!z || !z.alive || z.isClone || z.isPillar || z.isTotem) continue;
    if (blocksBossStatus(z) || rt.dist(z, p) > r + (z.r || 0.6)) continue;
    z.inkVuln = Math.max(z.inkVuln || 0, vuln);
    z.inkVulnT = Math.max(z.inkVulnT || 0, 0.6);
    hurtZombie(z, burst, 'inkstep', rt.S.lastDash);
  }
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(at.x, at.z, { radius: r * 0.85, colorHex: 0x263442, flash: false, debrisCount: 4, smokeTint: 'soot', smokeCount: 3, sparkCount: 4, markMode: 'stain' });
  }
  return p;
}
function stepInkSteps(dt) {
  const zs = rt.S.zombies || [];
  for (let zi = 0; zi < zs.length; zi++) {
    const z = zs[zi];
    if (z && z.inkVulnT > 0) {
      z.inkVulnT = Math.max(0, z.inkVulnT - dt);
      if (z.inkVulnT <= 0) z.inkVuln = 0;
    }
  }
  const steps = rt.S.inkSteps;
  if (!steps || !steps.length) return;
  for (let pi = 0; pi < steps.length; pi++) {
    const p = steps[pi];
    p.t -= dt;
    if (p.t <= 0) continue;
    p.tickT = (p.tickT || 0) - dt;
    const doTick = p.tickT <= 0;
    if (doTick) p.tickT = 0.5;
    for (let zi = 0; zi < zs.length; zi++) {
      const z = zs[zi];
      if (!z || !z.alive || z.isClone || z.isPillar || z.isTotem) continue;
      if (blocksBossStatus(z) || rt.dist(z, p) > p.r + (z.r || 0.6)) continue;
      z.inkVuln = Math.max(z.inkVuln || 0, p.vuln || 0.35);
      z.inkVulnT = Math.max(z.inkVulnT || 0, 0.35);
      if (doTick && p.dps > 0) hurtZombie(z, p.dps * 0.5, 'inkstep', null);
    }
  }
  let iw = 0;
  for (let ii = 0; ii < steps.length; ii++) {
    if (steps[ii].t > 0) steps[iw++] = steps[ii];
  }
  steps.length = iw;
}
/** 원귀가 사라지거나 상태가 끝나면 먹 발자국 감속도 함께 끝난다. */

  return {
    wardInfo, activateWard, stepWard, absorbWardDamage,
    boltPeriod, stepBolt, stepBolts,
    queueEcho, stepEchoes, dropInkStep, stepInkSteps
  };
}
