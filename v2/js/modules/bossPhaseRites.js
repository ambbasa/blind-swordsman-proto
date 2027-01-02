import { resolveHeroHitClip } from './heroHitFeedback.js?v=v716';
import { claimPhaseTransitionOnce, emitPhaseAwakeningVfx } from './bossPoiseDuel.js?v=v716';
import { markMidbossPhase2 } from './bossMidbossVariety.js?v=v716';
/* v2/js/modules/bossPhaseRites.js — 심안: 묵검 v445 보스 자세붕괴·국면전환·기합·분신·은신·결계·봉인의식 모듈 */
import { GLOW_SHELL_VERT, GLOW_SHELL_FRAG } from './simanVfxShaders.js?v=v716';
import { newSignature } from './signatureRites.js?v=v716';
import { createTrial } from './actTrials.js?v=v716';
import { BOSS_COMBAT_P1, applyPoiseBreakSlowMo, cancelBossAttacksOnPoiseBreak, startFlurryTime, triggerBleedLifestealFx } from './bossCombatP1.js?v=v716';
import { hunterRecoverPoise } from './bossSoulslikeA.js?v=v716';
import { ensureExecutionMarker } from './soulslikeCombat.js?v=v716';
import { tryApplyMercyFrame, syncBossVisualDamageState } from './combatCore4.js?v=v716';

export function createBossPhaseRites(deps) {
  const {
    $, rt, playAudio, addShake, addGoldEdge, addCamPunch,
    bossPat, bossCfg, bossHasNewGimmick, calcHeroDamage, noteHit, mirrorSave,
    heroHurt, spawnShot, spawnZoneSpirit, clearZoneSpirits, clearOrbitSpirits,
    refreshBossGlyphs, ensureCloneSpirits, showBattleQuote, showBossCard,
    notePatSeen, bossCue, startBossPattern, applyVulnStack, bossActiveShape,
    bossMinions, triggerSafeImpactFrame, addDirRecoil, addDirCamPunch, kiaiWin, codexMon, removeSceneObj, startSlam
  } = deps;

function heroHurtForce(n, why, opts) {
  if (!rt.S || !rt.S.playing) return false;
  if ((rt.S.mercyInvulnT || 0) > 0) return false;
  opts = opts || {};
  /* v280: 피격 무적(hitIframe)만 체크 — 일섬 연타(dash iframe)로는 보스 기믹·시련을 절대 씹을 수 없음 */
  if ((rt.S.hitIframe || 0) > 0.05) { if (opts.note) return false; }
  if (mirrorSave(why)) return false;
  const isBossGimmick = !!(rt.S.boss && rt.S.boss.alive && opts.vuln !== false);
  if (isBossGimmick && !opts.fromVuln) {
    rt.S.vulnStacks = Math.min(3, (rt.S.vulnStacks || 0) + 1);
    rt.S.vulnT = 10.0;
    if (rt.renderVulnBadge) rt.renderVulnBadge();
  }
  let dmg = n;
  /* v654: 경로 기믹 방치 직후 다음 보스 공격 1회 피해 +20% */
  const _enr = rt.S.boss;
  if (_enr && _enr._pathEnrageHits > 0) { _enr._pathEnrageHits--; dmg = Math.round(dmg * 1.2); }
  /* §3.4 첫 실패 완화: 1~3장 입문은 가볍게(18), 4장 막 보스 이상은 긴장감 유지(24). */
  if (dmg >= 30 && !rt.S.firstForcedHit) {
    rt.S.firstForcedHit = true;
    dmg = ((rt.S.stageNo || 1) <= 3) ? (rt.CFG.firstForcedDmg || 18) : 24;
  }
  const rawCalc = calcHeroDamage(dmg);
  dmg = rt.absorbWardDamage ? rt.absorbWardDamage(rawCalc) : rawCalc;
  /* v280: 호신 결계(ward)가 있더라도 보스 기믹 실패 시 최소 25% 관통 피해 적용 */
  if ((isBossGimmick || opts.pierceWard) && rawCalc > 0) dmg = Math.max(dmg, 1, Math.round(rawCalc * 0.25));
  if (dmg <= 0) { rt.S.iframe = 0.28; rt.S.hitIframe = 0.28; rt.renderHud(); return true; }
  noteHit();
  const hpBefore = rt.S.hp;
  rt.S.hp -= dmg;
  const mercy = tryApplyMercyFrame(rt, hpBefore, dmg);
  if (rt.spawnFloater && rt.S.hero && !mercy.triggered) rt.spawnFloater(rt.S.hero.x, rt.S.hero.z, '-' + dmg, 'warn');
  if (rt.S.hp <= 0) rt.S.deathWhy = why;
  const _bIfr = (isBossGimmick ? (rt.CFG.bossIframeMs || 520) : (rt.CFG.iframeMs || 850)) / 1000;
  rt.S.iframe = Math.max(rt.S.iframe || 0, _bIfr);
  rt.S.hitIframe = Math.max(rt.S.hitIframe || 0, _bIfr);
  rt.S.hurtFlash = rt.CFG.hurtVignette || 0.3;
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, rt.CFG.hitHitstop || 0.11);
  addShake(0.8);
  addCamPunch(2.6);
  if (rt.haptic) rt.haptic([24, 18, 36]);
  const hitSrc = opts.src || (rt.S.boss && rt.S.boss.alive ? rt.S.boss : null);
  const heavy = isBossGimmick || dmg >= 12 || n >= 15;
  const hs = rt.three && rt.three.heroSpr;
  const hYaw = hs && hs.rotation ? hs.rotation.y : 0;
  const hitClip = resolveHeroHitClip(heavy, rt.S.hero, hYaw, hitSrc);
  if (hs && rt.art.kickChar) rt.art.kickChar(hs, heavy ? 1.45 : 1, hitClip);
  if (hitSrc && hitSrc.x != null && hitSrc.z != null && rt.S.hero) {
    const kdx = rt.S.hero.x - hitSrc.x, kdz = rt.S.hero.z - hitSrc.z;
    const kd = Math.hypot(kdx, kdz) || 1;
    const kn = heavy ? (rt.CFG.hitKnock || 0.6) : 0.30;
    rt.S.hero.x += (kdx / kd) * kn;
    rt.S.hero.z += (kdz / kd) * kn;
    if (rt.clipBound) rt.clipBound(rt.S.hero);
    if (hs) hs.position.set(rt.S.hero.x, 0, rt.S.hero.z);
  }
  if (rt.onHeroHurtFx) rt.onHeroHurtFx(hitSrc); else { const app = $('app'); if (app) app.classList.add('hurt'); }
  if (rt.audio) rt.audio.explode();
  rt.renderHud();
  if (rt.S.hp <= 0) { if (rt.beginHeroDeath) rt.beginHeroDeath(why); else rt.endRun(false, why); }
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
  if (rt.S && rt.S.dash && rt.S.lastDash && rt.S.lastDash.exhausted) return;
  rt.S.slowT = Math.max(rt.S.slowT || 0, bossPat().dodgeSlow || 0.5);
  rt.S.hitIframe = Math.max(rt.S.hitIframe || 0, 0.45);
  if (z.pat) notePatSeen(z.pat, 'dodge');
  rt.telemetry.event('boss_pattern', { p: z.pat || null, result: 'dodge', t: +(z.stateT || 0).toFixed(2) });
  if (rt.three && rt.three.vfx3d && rt.S && rt.S.hero) rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, { r0: 0.7, r1: 4.6, colorHex: 0x7ef2d0, coreHex: 0xf4fffc, dur: 0.36 });
  const _dgParryPoise = (rt.S && rt.S.dungeonBossMod && rt.S.dungeonBossMod.parryPoiseBonus) || 0;
  bossPoise(z, (2.5 + (rt.swordFx(rt.save).parryPoiseAdd || 0) + (rt.relicOn(rt.save, 'sheath') ? 0.8 : 0)) * (1 + rt.poiseBonus() + _dgParryPoise));
}
/** Deterministic poise pool decrement with idempotent single-event stagger transition. */
function bossPoise(z, n) {
  if (!z || !z.alive || z.inkRite || z.trial || z.state === 'groggy' || z.state === 'seal' || z.state === 'sealing') return;
  const pMax = z.poiseMax || (bossPat() && bossPat().poise) || 6;
  const before = z.poise == null ? pMax : z.poise;
  const _towerMul = (rt.relicOn && rt.relicOn(rt.save, 'tower')) ? 1.25 : 1;
  z.poise = Math.max(0, before - hunterRecoverPoise(rt, z, Math.max(0, Number(n || 0))) * _towerMul);
  z.poiseLastHit = rt.S.elapsed || 0;
  if (before > 0 && z.poise <= 0 && !z._breakingPoise) {
    /* v547 poise-stagger: 동일 틱 다중 타격 시 중복 그로기·중복 회복 차단 */
    z._breakingPoise = true;
    z.poiseBreakSeq = (z.poiseBreakSeq || 0) + 1;
    z.poiseBreakId = (z.id || 'boss') + '#' + z.poiseBreakSeq;
    try { bossGroggy(z); } finally { z._breakingPoise = false; }
  }
}
function bossGroggy(z) {
  cancelBossAttacksOnPoiseBreak(z, endBossSide);
  rt.bumpDaily('q_poise', 1);
  if (rt.S) {
    rt.S.poiseBreaksN = (rt.S.poiseBreaksN || 0) + 1;
    if ((rt.S.vulnStacks || 0) > 0) {
      rt.S.vulnStacks = Math.max(0, rt.S.vulnStacks - 1);
      if (rt.S.vulnStacks <= 0) rt.S.vulnT = 0;
      if (rt.renderVulnBadge) rt.renderVulnBadge();
    }
    /* v630 A1: 체간 붕괴 시 자동 8% 회복 제거 — 보스전 호리병(영약) 리듬으로 통합 */
  }
  rt.haptic([28, 36, 52]);
  const gt = BOSS_COMBAT_P1.groggyDur;
  z.state = 'groggy'; z.stateT = 0; z.groggyDur = gt; z.leapY = 0; z.poise = 0; z._execUsed = false; z._groggyCombo = 0; z._execReadyAnnounced = false; z._execPhase = null; z.groggyDmgTaken = 0; z.groggyDmgCap = Math.max(1, Math.round((z.maxHp || 100) * 0.38));
  ensureExecutionMarker(rt, z);
  if (rt.S && !rt.a11yShake() && !rt.reducedMotion()) { rt.S.camZoomT = 2.2; rt.S.camZoomAmt = 4.2; }
  z.openUntil = Math.max(z.openUntil || 0, (rt.S.elapsed || 0) + gt);
  addShake(0.72);
  addCamPunch(4.4);
  addGoldEdge(0.28);
  triggerSafeImpactFrame(0.085);
  if (rt.S && rt.S.hero) {
    if (addDirCamPunch) addDirCamPunch(z.x - rt.S.hero.x, z.z - rt.S.hero.z, 0.40, 0.18, BOSS_COMBAT_P1.zoomPunchBreak);
    else addDirRecoil(z.x - rt.S.hero.x, z.z - rt.S.hero.z, 0.36, 0.16);
  }
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, BOSS_COMBAT_P1.hitstopPoiseBreak);
  applyPoiseBreakSlowMo(rt.S, !!(rt.reducedMotion && rt.reducedMotion()));
  startFlurryTime(rt.S, gt);
  if (rt.S) { rt.S.styleLive = Math.min(145, (rt.S.styleLive || 0) + 28); rt.S.styleLiveIdle = 0; }
  rt.bossFx.triggerGroggyBreak(z.x, z.z);
  if (rt.audio && rt.audio.triggerGroggyDrop) rt.audio.triggerGroggyDrop();
  if (rt.onBossTutEvent) rt.onBossTutEvent('groggy');
  if (rt.three && rt.three.lights) rt.three.lights.burst(z.x, 2.0, z.z, { color: 0xffd258, intensity: 8.0, duration: 0.44, distance: 20 });
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 4.6, colorHex: 0xffd258, coreHex: 0xfffdf0, ring: true, ringDur: 0.52, crater: true, debrisCount: 14, smokeTint: 'soot', smokeCount: 7, sparkCount: 18 });
    if (rt.three.vfx3d.spawnShockwaveDust) rt.three.vfx3d.spawnShockwaveDust(z.x, z.z, { r0: 1.4, r1: 5.6, colorHex: 0x7c7060, reducedMotion: !!(rt.reducedMotion && rt.reducedMotion()) });
    triggerBleedLifestealFx(rt, z.x, z.z, { orbCount: 3, lifesteal: true, heal: true, decalR: 1.45 });
    rt.three.vfx3d.spawnLightning({ x: z.x, y: 8.5, z: z.z }, { x: z.x, y: 0.2, z: z.z }, { color: 0xffd26a, core: 0xfffdf2, hold: 0.18, fade: 0.24, sparks: 22 });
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
  if (z.kiai.lock) { return { kiai: 'locked' }; }
  if (z.stateT < z.kiai.t - kiaiWin(K)) {
    /* §3.4 재시도: 이른 탭은 판당 한 번 봐준다 — 두 번째 이른 탭부터 실패. */
    z.kiai.early = (z.kiai.early || 0) + 1;
    rt.telemetry.event('parry', { target: 'kiai', errMs: Math.round((z.stateT - (z.kiai.t - kiaiWin(K))) * 1000), result: 'early' });
    if (z.kiai.early <= 1) {
      playAudio('whiff');
      return { kiai: 'earlyGrace' };
    }
    z.kiai.lock = true;
    playAudio('whiff', true);
    return { kiai: 'early' };
  }
  rt.telemetry.event('parry', { target: 'kiai', errMs: Math.round((z.stateT - (z.kiai.t - kiaiWin(K))) * 1000), result: 'parry' });
  rt.S.parryFlash = 0.25;
  rt.S.iframe = Math.max(rt.S.iframe || 0, 0.5);
  if (rt.three && rt.three.vfx3d && rt.S && rt.S.hero) rt.three.vfx3d.spawnShockRing(rt.S.hero.x, rt.S.hero.z, { r0: 0.9, r1: 5.5, colorHex: 0xffe07a, coreHex: 0xffffff, dur: 0.42 });
  rt.addHitstop(0.15);
  /* §3.1: 받아치기에는 화면 가장자리 금빛 번쩍임 0.2초. */
  addGoldEdge(0.2);
  rt.addCharge(K.charge || 20);
  if (rt.audio) rt.audio.parry();
  rt.bossFx.triggerKiaiBurst(z.x, z.z, true);
  rt.showJudge('패링!');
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
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSmokePlume(p.x, p.z, 4, { tint: 'soot', scale: 0.95, speed: 2.2 });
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
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(c.x, c.z, { radius: 1.8, colorHex: 0x6ac878, flash: false, debrisCount: 3, smokeTint: 'poison', smokeCount: 3, sparkCount: 8 });
  if (counter) {
    const b = rt.S && rt.S.boss;
    if (b && b.alive) {
      b.enrageStacks = Math.min(6, (b.enrageStacks || 0) + 1);
      b.spdMul = (b.spdMul || 1.0) + 0.05;
      if (rt.three && rt.three.lights) rt.three.lights.burst(b.x, 1.5, b.z, { color: 0xff3b30, intensity: 6.5, duration: 0.35, distance: 14 });
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(b.x, b.z, 14, { color: 0xff5a3c, speed: 6.2 });
    } else {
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
  if (cos < bossPat().veil.cone) { bossAmbush(z); return true; }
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
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnParryClash(sh.x, sh.z, { isJust: true, scale: 0.72 });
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
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(tgt.x, tgt.z, { r0: 0.35, r1: 2.8, colorHex: 0xffe27a, coreHex: 0xfffef2, dur: 0.26 });
    if (tgt.isBoss) {
      if (!tgt.trial && !tgt.inkRite && tgt.state !== 'seal' && tgt.state !== 'sealing' && !(tgt.phaseCutInvulnUntil > rt.S.elapsed)) {
        rt.showJudge('빈틈!');
        endBossSide(tgt);
        tgt.openUntil = Math.max(tgt.openUntil || 0, (rt.S.elapsed || 0) + 2.2 + (tgt.chilled ? 0.4 : 0));
        tgt.chilled = false; tgt.state = 'stun'; tgt.stateT = 0; tgt.leapY = 0;
        rt.bossFx.triggerSmokeBurst(tgt.x, tgt.z, true);
        if (rt.audio) rt.audio.breakCue();
        bossPoise(tgt, 2.0);
        rt.hurtZombie(tgt, Math.max(18, (rt.dashDmg ? rt.dashDmg() * 1.8 : 24)), 'bang', rt.S.lastDash);
      }
    } else {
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
let _pillarGlbTpl = null;
let _pillarGlbCloneFn = null;
let _pillarGlbPromise = null;
function ensurePillarGlb() {
  if (_pillarGlbPromise) return _pillarGlbPromise;
  _pillarGlbPromise = import('../glbprops.js?v=v716').then(async function (mod) {
    _pillarGlbCloneFn = mod.clonePropModel;
    const tpl = await mod.loadPropModel('forma_shrink_pillar.glb');
    if (tpl) _pillarGlbTpl = tpl;
    return tpl;
  }).catch(function () { return null; });
  return _pillarGlbPromise;
}
function mountPillarGlb(g, tpl) {
  if (!g || !tpl || !_pillarGlbCloneFn || g.userData.hasGlb) return;
  const m = _pillarGlbCloneFn(tpl);
  if (!m) return;
  m.scale.setScalar(1.0);
  g.add(m);
  g.userData.hasGlb = true;
  g.userData.glbModel = m;
  if (g.userData.fallback) {
    g.userData.fallback.forEach(function (fb) { fb.visible = false; });
  }
}
function makePillarObj() {
  const g = new rt.THREE.Group();
  if (!rt.three) return g;
  if (!geosPillar.body) {
    geosPillar.body = new rt.THREE.CylinderGeometry(0.32, 0.42, 2.6, 10);
    geosPillar.band = new rt.THREE.BoxGeometry(0.5, 1.4, 0.06);
    geosPillar.bodyMat = new rt.THREE.MeshStandardMaterial({ color: 0x3b221e, roughness: 0.86, metalness: 0.14, emissive: 0x1a0a08, emissiveIntensity: 0.35 });
    geosPillar.bandMat = new rt.THREE.ShaderMaterial({
      uniforms: { uColor: { value: new rt.THREE.Color(0xffc856) }, uOpacity: { value: 0.86 }, uRimPow: { value: 1.5 }, uGain: { value: 1.38 } },
      vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
      transparent: true, blending: rt.THREE.AdditiveBlending, depthWrite: false, fog: false, side: rt.THREE.DoubleSide
    });
  }
  const body = new rt.THREE.Mesh(geosPillar.body, geosPillar.bodyMat);
  body.position.y = 1.3;
  g.add(body);
  const band = new rt.THREE.Mesh(geosPillar.band, geosPillar.bandMat);
  band.position.set(0, 1.5, 0.4);
  g.add(band);
  g.userData.pillar = true;
  g.userData.fallback = [body, band];
  if (_pillarGlbTpl) {
    mountPillarGlb(g, _pillarGlbTpl);
  } else {
    ensurePillarGlb().then(function (tpl) {
      if (tpl) mountPillarGlb(g, tpl);
    });
  }
  return g;
}
const geosPillar = {};
function breakPillar(p) {
  if (!p.alive) return;
  p.alive = false;
  removeSceneObj(p.obj);
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(p.x, p.z, { radius: 1.6, colorHex: 0xc8a468, debrisCount: 8, smokeTint: 'soot', smokeCount: 3, sparkCount: 8 });
  if (rt.audio) rt.audio.hit();
  const sk = rt.S.arena && rt.S.arena.shrink;
  const left = sk ? sk.pillars.filter(function (q) { return q.alive; }).length : 0;
  rt.assignSpiritTargets();
  if (sk && !left) {
    endShrink(false);
    rt.showJudge('파훼!');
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
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.8, r1: 6.0, colorHex: 0xffd25a, coreHex: 0xfffbe0, dur: 0.72 });
  rt.showJudge('파훼!');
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
  if (type !== c.seq[c.i]) { playAudio('whiff'); return true; }
  c.i++;
  playAudio('bellCut', 0, type);
  if (c.i < c.seq.length) { return true; }
  z.chant = null;
  z.state = 'stun'; z.stateT = 0; z.stunT = bossPat().chant.stun;
  rt.showJudge('파훼!');
  if (rt.audio) rt.audio.breakCue();
  notePatSeen('chant', 'break');
  rt.telemetry.event('boss_pattern', { p: 'chant', result: 'break', t: 0 });
  bossPoise(z, 1);
  return true;
}
function triggerPhaseCut(z, nextPhase, invulnDur, title, msg) {
  if (!claimPhaseTransitionOnce(z, nextPhase)) return;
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
    markMidbossPhase2(rt, z); /* v648: 중간보스 II 국면 변주 표식·안내 */
    /* v655 Atom 1: 2국면 전환 스토리 말풍선 제거 */
    if (rt.S && rt.S.stage && rt.S.stage.boss && rt.S.stage.boss.cycleFinale && !z._vanguardSpawned && rt.spawnZombie) {
      z._vanguardSpawned = true;
      const vx = z.x + 3.2, vz = z.z + 2.2;
      const vg = rt.spawnZombie('elite', vx, vz);
      if (vg) { vg.elite = true; }
    }
  }
  if (nextPhase === 3) z.phase3 = true;
  if (z.obj && rt.art && rt.art.setBossPhase) rt.art.setBossPhase(z.obj, nextPhase, pfx.auraHex);
  /* v2.29 보스 2·3페이즈 전환 시 3D 전장 안개·조명 색감 시프트 */
  emitPhaseAwakeningVfx(rt, z, nextPhase, pfx.auraHex);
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
      const _hPr = rt.three && (rt.three.heroSpr || rt.three.hero); if (_hPr) rt.placeGroup(_hPr, rt.S.hero.x, rt.S.hero.z);
    }
  }
  if (rt.S && !rt.a11yShake() && !rt.reducedMotion()) {
    rt.S.slowMul = 0.25;
    rt.S.slowMulT = Math.max(rt.S.slowMulT || 0, 0.35);
    rt.S.camZoomT = Math.max(rt.S.camZoomT || 0, 1.25);
    rt.S.camZoomAmt = Math.max(rt.S.camZoomAmt || 0, nextPhase === 3 ? 2.4 : 1.8);
    rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, nextPhase === 3 ? 0.36 : 0.28);
  }
  if (rt.haptic) rt.haptic(nextPhase === 3 ? [28, 18, 42, 22, 68] : [22, 16, 40]);
  if (rt.three && rt.three.bloom && rt.three.bloom.pulseChromatic) {
    rt.three.bloom.pulseChromatic(0.85);
  }
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 1.4, r1: Math.max(6.2, pfx.swirlR * 1.3), colorHex: pfx.hex, coreHex: pfx.core || 0xfff8ee, dur: 0.56 });
    rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.5, r1: Math.max(3.6, pfx.swirlR * 0.72), colorHex: pfx.core || 0xfff8ee, coreHex: 0xffffff, dur: 0.34 });
  }
  addShake(nextPhase === 3 ? 0.85 : 0.72);
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, 0.07);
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
    rt.three.vfx3d.triggerImpactFrame({ dur: 0.085, safe: rt.a11yShake() });
    rt.triggerGroundCrackHeat(z.x, z.z, pfx.swirlR, pCol);
  }
  playAudio('gong');
  triggerSafeImpactFrame(0.075);
  const _bqPhase = rt.BOSS_QUOTES && rt.BOSS_QUOTES[act];
  const _phaseLine = (nextPhase === 2 && _bqPhase && _bqPhase.phase2) ? _bqPhase.phase2 : cutMsg;
  if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('phase');
  const _didPhaseCinema = rt.startPhaseCut ? rt.startPhaseCut(z, nextPhase, cutTitle, _phaseLine) : false;
  if (!_didPhaseCinema) {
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
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(rite.target.x, rite.target.z,
    { r0: 0.3, r1: rite.radius, colorHex: returning ? 0x50dbbc : 0xf36649, dur: 0.36 });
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
  syncBossVisualDamageState(rt, z);
  const B = bossCfg();
  const ratio = z.hp / Math.max(1, z.maxHp);
  const hasP3 = !!(B.phase3 || (rt.S && rt.S.dailyDungeon));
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

  return {
    heroHurtForce, totemCover, bossJustDodge, bossPoise, bossGroggy, endBossSide,
    kiaiTap, startClones, popClone, endClones, startVeil, revealBoss, bossAmbush,
    veilStroke, dashAtBoss, spawnBossShot, spawnBossWave, reflectGoldShots, stepReflectedShot,
    startShrink, makePillarObj, breakPillar, endShrink, stepShrink,
    startSeal, sealStroke, chantStroke, triggerPhaseCut, makeSignature,
    startFinaleTrial, startInkRite, stepInkRite, bossPhaseCheck, bossBannerInfo
  };
}
