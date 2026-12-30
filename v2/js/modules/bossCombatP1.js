import { STAMINA_CFG } from './soulslikeCombat.js?v=v708';
import { signatureJustDodgeRem, ANSWER_RULES } from './bossAnswerRules.js?v=v708';
export const BOSS_COMBAT_P1 = Object.freeze({
  camHeroWeight: 0.65,
  camBossWeight: 0.35,
  camMidTau: 0.14,
  zoomCloseMinDist: 4.5,
  zoomCloseMaxDist: 14.0,
  zoomCloseMaxIn: 0.13,
  zoomFarOut: 0.0,
  zoomSmoothTau: 0.26,
  zoomPunchHit: 0.04,
  zoomPunchJust: 0.06,
  zoomPunchBreak: 0.08,
  zoomPunchMax: 0.08,
  zoomPunchDecay: 6.5,
  hitstopBossSlash: 0.075,
  hitstopJustDash: 0.080,
  hitstopParry: 0.080,
  hitstopPoiseBreak: 0.120,
  poiseBreakSlowDur: 0.35,
  poiseBreakSlowScale: 0.28,
  groggyDur: 2.5,
  flurryBannerText: '체세 붕괴 — 연참!',
  flurryDashDurMul: 0.78,
  flurryMaxStacks: 5,
  flurryZoomStep: 0.014,
  flurryHitstopStep: 0.008,
  flurryHitstopCap: 0.110,
  justDashWin: 0.22,
  justDashIframe: 0.25,
  justDashPoiseDmg: 1.6,
  justDashCharge: 10,
  justDashLabel: '간파!',
  windupHoldScale: 0.22,
  windupHoldDur: 0.28,
  strikeAccelScale: 1.35,
  /* v672: v631 차가운 달빛 규칙(<=0.06, 비금빛)을 유지하면서 어두운 보스(재 문지기) 실루엣 대비 보강 */
  bossRimColorHex: 0x9eb8d8,
  bossRimIntensity: 0.06,
  bossRimPower: 2.4,
  bossBodyFillHex: 0x9ab0c8,
  bossBodyFillIntensity: 2.95
});

export const BOSS_HYPER_ARMOR_STATES = Object.freeze({
  melee: 1,
  telegraph: 1,
  charge: 1,
  slamTele: 1,
  sweepTele: 1,
  volleyTele: 1,
  mimicTele: 1,
  mimicCharge: 1,
  kiai: 1,
  laserSweep: 1,
  losBlast: 1,
  chainStake: 1,
  donut: 1,
  soak: 1,
  rhythm: 1,
  tether: 1,
  gaze: 1,
  pizza: 1
});

export function isBossHyperArmor(boss) {
  if (!boss || !boss.alive || boss.state === 'groggy' || boss.state === 'stun' || boss.state === 'walk') return false;
  return !!BOSS_HYPER_ARMOR_STATES[boss.state];
}

export function computeBossMidpointTarget(hero, boss, arenaActive, out, includeDead) {
  const res = out || { x: 0, z: 0, active: false };
  const hx = hero ? (hero.x || 0) : 0;
  const hz = hero ? (hero.z || 0) : 0;
  if (boss && (boss.alive || includeDead) && !boss.hidden && arenaActive) {
    const hw = includeDead ? 0.3 : BOSS_COMBAT_P1.camHeroWeight;
    const bw = includeDead ? 0.7 : BOSS_COMBAT_P1.camBossWeight;
    res.x = hx * hw + (boss.x || 0) * bw;
    res.z = hz * hw + (boss.z || 0) * bw;
    res.active = true;
    return res;
  }
  res.x = hx;
  res.z = hz;
  res.active = false;
  return res;
}

export function triggerBossZoomPunch(S, amount, reducedMotion) {
  if (!S) return 0;
  const scale = reducedMotion ? 0.25 : 1.0;
  const next = Math.min(BOSS_COMBAT_P1.zoomPunchMax, Math.max(S._bossZoomPunch || 0, (amount || 0) * scale));
  S._bossZoomPunch = next;
  return next;
}

export function stepBossZoomPunch(S, hero, boss, dt, reducedMotion) {
  if (!S) return 1.0;
  const d = Math.max(0, dt || 0);
  if (S._bossZoomPunch > 0.0005) {
    S._bossZoomPunch *= Math.exp(-BOSS_COMBAT_P1.zoomPunchDecay * d);
    if (S._bossZoomPunch <= 0.0005) S._bossZoomPunch = 0;
  } else {
    S._bossZoomPunch = 0;
  }
  let prox = 0;
  if (boss && boss.alive && !boss.hidden && hero) {
    const dist = Math.hypot((boss.x || 0) - (hero.x || 0), (boss.z || 0) - (hero.z || 0));
    const span = BOSS_COMBAT_P1.zoomCloseMaxDist - BOSS_COMBAT_P1.zoomCloseMinDist;
    const t = Math.max(0, Math.min(1, (BOSS_COMBAT_P1.zoomCloseMaxDist - dist) / Math.max(0.1, span)));
    prox = t * BOSS_COMBAT_P1.zoomCloseMaxIn * (reducedMotion ? 0.25 : 1.0);
  }
  /* v631 B3: 거리 기반 줌은 최대 13%까지 허용, 타격 펀치 상한(8%)은 그대로 유지 */
  const punch = Math.min(BOSS_COMBAT_P1.zoomPunchMax, S._bossZoomPunch || 0);
  const targetIn = Math.min(BOSS_COMBAT_P1.zoomCloseMaxIn, Math.max(prox, punch));
  const cur = S._bossZoomCur || 0;
  const lerpK = 1 - Math.exp(-d / BOSS_COMBAT_P1.zoomSmoothTau);
  S._bossZoomCur = cur + (targetIn - cur) * lerpK;
  return 1.0 - Math.max(0, Math.min(BOSS_COMBAT_P1.zoomCloseMaxIn, S._bossZoomCur));
}

export function resolveBossHitstop(kind, flurryStacks) {
  if (kind === 'poiseBreak') return BOSS_COMBAT_P1.hitstopPoiseBreak;
  if (kind === 'justDash' || kind === 'parry') return BOSS_COMBAT_P1.hitstopJustDash;
  const stacks = Math.max(0, Math.min(BOSS_COMBAT_P1.flurryMaxStacks, flurryStacks | 0));
  if (stacks > 0) {
    return Math.min(BOSS_COMBAT_P1.flurryHitstopCap, BOSS_COMBAT_P1.hitstopBossSlash + stacks * BOSS_COMBAT_P1.flurryHitstopStep);
  }
  return BOSS_COMBAT_P1.hitstopBossSlash;
}

export function applyPoiseBreakSlowMo(S, reducedMotion) {
  if (!S || reducedMotion) return false;
  S.slowMul = Math.min(S.slowMul > 0 ? S.slowMul : 1, BOSS_COMBAT_P1.poiseBreakSlowScale);
  S.slowMulT = Math.max(S.slowMulT || 0, BOSS_COMBAT_P1.poiseBreakSlowDur);
  return true;
}

export function startFlurryTime(S, dur) {
  if (!S) return null;
  const d = dur > 0 ? dur : BOSS_COMBAT_P1.groggyDur;
  const f = S._flurryBuf || (S._flurryBuf = { active: false, t: 0, dur: d, hits: 0, zoomAcc: 0, banner: BOSS_COMBAT_P1.flurryBannerText });
  f.active = true;
  f.t = d;
  f.dur = d;
  f.hits = 0;
  f.zoomAcc = 0;
  f.banner = BOSS_COMBAT_P1.flurryBannerText;
  S.flurryTime = f;
  S.parryCd = 0;
  return f;
}

export function stepFlurryTime(S, boss, dt) {
  if (!S || !S.flurryTime || !S.flurryTime.active) return false;
  if (!boss || !boss.alive || boss.state !== 'groggy') {
    S.flurryTime.active = false;
    S.flurryTime.t = 0;
    return false;
  }
  S.flurryTime.t = Math.max(0, (S.flurryTime.t || 0) - Math.max(0, dt || 0));
  if (S.flurryTime.t <= 0) {
    S.flurryTime.active = false;
    return false;
  }
  return true;
}

export function recordFlurryHit(S, reducedMotion) {
  if (!S || !S.flurryTime || !S.flurryTime.active) return null;
  const f = S.flurryTime;
  f.hits = Math.min(BOSS_COMBAT_P1.flurryMaxStacks, (f.hits || 0) + 1);
  f.zoomAcc = Math.min(BOSS_COMBAT_P1.zoomPunchMax, BOSS_COMBAT_P1.zoomPunchHit + f.hits * BOSS_COMBAT_P1.flurryZoomStep);
  const hs = resolveBossHitstop('bossSlash', f.hits);
  triggerBossZoomPunch(S, f.zoomAcc, reducedMotion);
  return { hits: f.hits, hitstop: hs, zoomIn: f.zoomAcc };
}

export function cancelBossAttacksOnPoiseBreak(z, endBossSide) {
  if (!z) return;
  if (typeof endBossSide === 'function') endBossSide(z);
  z.melee = null;
  z.slam = null;
  z.sweep = null;
  z.volley = null;
  z.mimic = null;
  z.chargeDir = null;
  z.laser = null;
  z.los = null;
  z.chain = null;
  z.meteor = null;
  z.safetyDance = null;
  z.crossSlash = null;
  z.wardRing = null;
  z.vortex = null;
  z.leapY = 0;
  z._warnTicked = false;
  z._strikeFxT = 0;
  z._strikeAnim = 'groggy';
  z._windupHold = null;
  z.soulCombo = null; z.soulNext = null; z._soulStep = null;
}

function segDist2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function evaluateBossJustDash(boss, hero, from, to, opts) {
  if (!boss || !boss.alive || boss.hidden || !hero || !from || !to) return null;
  const o = opts || {};
  const win = o.win != null ? o.win : BOSS_COMBAT_P1.justDashWin;
  const st = boss.state;
  if (st === 'groggy' || st === 'walk' || st === 'stun' || st === 'kiai' || st === 'rhythm' || st === 'clash') return null;
  /* v645: 시그니처 상태 — 붉은색(회피) 시그니처에 한해 다음 타격 직전 0.22초 저스트 회피 */
  if (st === 'dungeonGimmick') {
    const sigRem = signatureJustDodgeRem(boss);
    if (sigRem == null || sigRem > (o.win != null ? o.win : ANSWER_RULES.justDodgeWin) || sigRem < -0.04) return null;
    const sigPathR = o.pathR || 1.1;
    const sigNear = segDist2D(boss.x, boss.z, from.x, from.z, to.x, to.z) <= sigPathR + (boss.r || 1.2) + 4.2;
    if (!sigNear) return null;
    const sigToken = 'sig:' + (boss.dg && boss.dg.id) + ':' + Math.round(((boss.dg && boss.dg.dur) || 0) * 10) + ':' + Math.round(((boss.combatT || 0) - (boss.stateT || 0)) * 2) + ':' + Math.round((sigRem + (boss.stateT || 0)) * 4);
    if (boss._justDashToken === sigToken) return null;
    return {
      triggered: true,
      rem: Math.max(0, sigRem),
      token: sigToken,
      iframe: BOSS_COMBAT_P1.justDashIframe,
      hitstop: BOSS_COMBAT_P1.hitstopJustDash,
      poiseDmg: BOSS_COMBAT_P1.justDashPoiseDmg,
      charge: BOSS_COMBAT_P1.justDashCharge,
      label: BOSS_COMBAT_P1.justDashLabel
    };
  }

  let rem = Infinity;
  let zoneX = boss.x, zoneZ = boss.z, zoneR = (boss.r || 1.2) + 1.6;
  const stT = boss.stateT || 0;

  if (st === 'melee' && boss.melee && !boss.melee.hit) {
    rem = (boss.melee.tell || 0.42) - stT;
    zoneR = (boss.melee.range || 5.4);
  } else if (st === 'slamTele' && boss.slam) {
    rem = (boss.slam.tele || 0.9) - stT;
    zoneX = boss.slam.x != null ? boss.slam.x : boss.x;
    zoneZ = boss.slam.z != null ? boss.slam.z : boss.z;
    zoneR = o.slamR || 3.6;
  } else if (st === 'sweepTele' && boss.sweep) {
    rem = (boss.sweep.tele || 0.85) - stT;
    zoneR = boss.sweep.r || 6.4;
  } else if (st === 'telegraph') {
    const durT = (boss.soulCharge && boss.soulCharge.tele) || (o.teleT || 0.95) * (boss.teleMul || 1);
    rem = durT - stT;
    zoneR = (boss.r || 1.2) + 2.4;
  } else if (st === 'charge') {
    const sp = o.chargeSp || 18;
    const d = Math.max(0, Math.hypot((hero.x || 0) - boss.x, (hero.z || 0) - boss.z) - (boss.r || 1.2) - 0.7);
    rem = d / Math.max(1, sp);
    zoneR = (boss.r || 1.2) + 2.0;
  } else if (st === 'mimicTele' && boss.mimic) {
    rem = (boss.mimic.tele || 0.8) - (boss.mimic.t || 0);
    zoneR = (boss.r || 1.2) + 2.4;
  } else if (st === 'mimicCharge') {
    const sp = o.mimicSp || 16;
    const d = Math.max(0, Math.hypot((hero.x || 0) - boss.x, (hero.z || 0) - boss.z) - (boss.r || 1.2) - 0.7);
    rem = d / Math.max(1, sp);
    zoneR = (boss.r || 1.2) + 2.0;
  } else if (st === 'volleyTele' && boss.volley) {
    rem = (boss.volley.tele || 0.85) - stT;
    zoneR = (boss.r || 1.2) + 3.0;
  } else {
    return null;
  }

  if (rem > win || rem < -0.04) return null;

  const pathR = o.pathR || 1.1;
  const piercedBoss = segDist2D(boss.x, boss.z, from.x, from.z, to.x, to.z) <= pathR + (boss.r || 1.2) + 0.65;
  const piercedZone = segDist2D(zoneX, zoneZ, from.x, from.z, to.x, to.z) <= pathR + zoneR;
  if (!piercedBoss && !piercedZone) return null;

  const token = st + ':' + Math.round((boss.combatT || 0) * 2);
  if (boss._justDashToken === token) return null;
  return {
    triggered: true,
    rem: Math.max(0, rem),
    token,
    iframe: BOSS_COMBAT_P1.justDashIframe,
    hitstop: BOSS_COMBAT_P1.hitstopJustDash,
    poiseDmg: BOSS_COMBAT_P1.justDashPoiseDmg,
    charge: BOSS_COMBAT_P1.justDashCharge,
    label: BOSS_COMBAT_P1.justDashLabel
  };
}

export function startBossWindupHold(G, baseMul) {
  if (!G) return null;
  const w = G._windupHold || (G._windupHold = { active: false, elapsed: 0, holdDur: BOSS_COMBAT_P1.windupHoldDur, holdScale: BOSS_COMBAT_P1.windupHoldScale, strikeScale: BOSS_COMBAT_P1.strikeAccelScale, phase: 'idle' });
  w.active = true;
  w.elapsed = 0;
  w.holdDur = BOSS_COMBAT_P1.windupHoldDur;
  w.holdScale = BOSS_COMBAT_P1.windupHoldScale;
  w.strikeScale = BOSS_COMBAT_P1.strikeAccelScale * (baseMul > 1.2 ? 1.05 : 1.0);
  w.phase = 'hold';
  return w;
}

export function stepBossWindupHold(G, dt) {
  if (!G || !G._windupHold || !G._windupHold.active) return null;
  const w = G._windupHold;
  if (G.cur !== 'attack' && G.cur !== 'slam' && G.cur !== 'charge') {
    w.active = false;
    w.phase = 'idle';
    return null;
  }
  w.elapsed += Math.max(0, dt || 0);
  if (w.elapsed < w.holdDur) {
    w.phase = 'hold';
    return w.holdScale;
  }
  w.phase = 'strike';
  return w.strikeScale;
}

export function computeHeroFootRingState(S, reducedMotion, out) {
  const res = out || { progress: 1.0, low: false, reducedMotion: false };
  res.reducedMotion = !!reducedMotion;
  if (!S || !S.playing) {
    res.progress = 1.0;
    res.low = false;
    return res;
  }
  const max = S.staminaMax || STAMINA_CFG.max;
  const stamina = S.stamina == null ? max : S.stamina;
  res.progress = Math.max(0, Math.min(1, stamina / max));
  res.low = stamina < STAMINA_CFG.exhaustThreshold;
  return res;
}

export function triggerHpHealFlashDom(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d) return false;
  const wrap = d.querySelector('#hpPips .hp-bar-wrap');
  if (!wrap) return false;
  wrap.classList.remove('hp-heal-flash');
  void wrap.offsetWidth;
  wrap.classList.add('hp-heal-flash');
  return true;
}

export function triggerBleedLifestealFx(rt, x, z, opts) {
  if (!rt || !rt.S) return false;
  const o = opts || {};
  const reduced = !!(rt.reducedMotion && rt.reducedMotion());
  const v3 = rt.three && rt.three.vfx3d;
  if (v3) {
    v3.spawnSparks(x, z, reduced ? 4 : 9, { y: 0.9, color: 0xd81e2c, speed: reduced ? 3.2 : 6.2 });
    if (v3.spawnInkSplatter) {
      v3.spawnInkSplatter(x, z, { radius: o.decalR || 1.28, colorHex: 0x5c0c10, dur: o.decalDur || 5.2 });
    }
    if (o.lifesteal !== false && rt.S.hero && v3.spawnLifestealOrbs) {
      v3.spawnLifestealOrbs(x, z, rt.S.hero, { count: o.orbCount || 3, reducedMotion: reduced });
    }
  }
  if (o.heal || o.lifesteal) {
    rt.S._hpHealFlashT = 0.42;
    triggerHpHealFlashDom();
  }
  return true;
}

export function isImugiBossStage(stage) {
  if (!stage) return false;
  if (stage.bossGlbKey === 'imugi_king_boss' || stage.bossName === '이무기 용왕') return true;
  const id = stage.id | 0;
  return id > 0 && (id % 16) === 0;
}

export function computeBossHitboxRadius(stage, baseR = 1.1) {
  if (!stage || isImugiBossStage(stage)) return baseR;
  return +(baseR * 1.10).toFixed(3);
}

export const LETHAL_COUNTER = Object.freeze({ window: 1.2, dmgMul: 1.45, poiseMul: 1.5, hitstop: 0.10, poiseShred: 1.2 });

export function openLethalCounter(rt, target) {
  const S = rt && rt.S;
  if (!S || !S.hero) return;
  S.lethalCounterT = LETHAL_COUNTER.window;
  if (rt.addHitstop) rt.addHitstop(LETHAL_COUNTER.hitstop);
  const h = S.hero;
  const v3 = rt.three && rt.three.vfx3d;
  if (v3 && v3.spawnSlashRibbon) {
    let cx = h.x, cz = h.z;
    if (target && target.x != null && target.z != null) {
      const dx = target.x - h.x, dz = target.z - h.z, d = Math.hypot(dx, dz);
      if (d > 1e-4) { cx += dx / d * 0.45; cz += dz / d * 0.45; }
    }
    v3.spawnSlashRibbon({ x: cx - 0.9, z: cz - 0.9 }, { x: cx + 0.9, z: cz + 0.9 }, { straight: true, colorHex: 0xffd36a, coreHex: 0xfff8e0, width: 0.24, dur: 0.18 });
    v3.spawnSlashRibbon({ x: cx - 0.9, z: cz + 0.9 }, { x: cx + 0.9, z: cz - 0.9 }, { straight: true, colorHex: 0xc4162a, coreHex: 0xff6a5a, width: 0.18, dur: 0.18 });
  }
  if (rt.audio && rt.audio.counterShatter) rt.audio.counterShatter();
  if (target && target.isBoss && target.alive && rt.bossPoise) rt.bossPoise(target, LETHAL_COUNTER.poiseShred);
  if (rt.spawnFloater) rt.spawnFloater(h.x, h.z - 2.4, '치명 반격!', 'crit');
}

export function takeLethalCounter(S, why) {
  if (!S || !(S.lethalCounterT > 0) || (why !== 'slash' && why !== 'bang')) return null;
  S.lethalCounterT = 0;
  return LETHAL_COUNTER;
}

export const BOSS_CAM_PRESETS = Object.freeze({
  default: Object.freeze({ id: 'default', targetHeroPx: 32, distScale: 1.0 }),
  '48': Object.freeze({ id: '48', targetHeroPx: 48, distScale: 0.72 }),
  '64': Object.freeze({ id: '64', targetHeroPx: 64, distScale: 0.54 }),
  '80': Object.freeze({ id: '80', targetHeroPx: 80, distScale: 0.43 })
});

export function resolveBossCamPreset(search) {
  let raw = '';
  try {
    const q = typeof search === 'string' ? search : (typeof location !== 'undefined' ? location.search : '');
    raw = (new URLSearchParams(q).get('bossCam') || '').trim();
  } catch (e) { raw = ''; }
  return Object.hasOwn(BOSS_CAM_PRESETS, raw) ? BOSS_CAM_PRESETS[raw] : BOSS_CAM_PRESETS['48'];
}
