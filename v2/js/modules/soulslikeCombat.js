/* v2/js/modules/soulslikeCombat.js — 심안: 묵검 v630 소울라이크 전투 핵심(기력·패턴AI·인살처형·호리병·횡이동) */

export const STAMINA_CFG = Object.freeze({
  max: 100,
  dashCost: 26,
  exhaustThreshold: 24,
  exhaustDistMul: 0.65,
  regenPerSec: 44,
  regenDelay: 0.32,
  spamRegenDelay: 0.55,
  spamWindow: 0.85,
  spamThreshold: 3,
  parryReward: 38
});

export function initStamina(S) {
  if (!S) return;
  S.staminaMax = STAMINA_CFG.max;
  S.stamina = STAMINA_CFG.max;
  S.staminaDelay = 0;
  S.staminaSpamN = 0;
  S.staminaLastDashT = -9;
  S.staminaExhaustFlash = 0;
}

export function consumeDashStamina(S) {
  if (!S) return { exhausted: false, distMul: 1, noIframe: false, stamina: STAMINA_CFG.max };
  if (S.stamina == null) initStamina(S);
  const nowEl = S.elapsed || 0;
  const gap = nowEl - (S.staminaLastDashT != null ? S.staminaLastDashT : -9);
  S.staminaSpamN = gap <= STAMINA_CFG.spamWindow ? ((S.staminaSpamN || 0) + 1) : 1;
  S.staminaLastDashT = nowEl;
  const exhausted = S.stamina < STAMINA_CFG.exhaustThreshold;
  S.stamina = Math.max(0, S.stamina - STAMINA_CFG.dashCost);
  S.staminaDelay = S.staminaSpamN >= STAMINA_CFG.spamThreshold
    ? STAMINA_CFG.spamRegenDelay
    : STAMINA_CFG.regenDelay;
  if (exhausted) S.staminaExhaustFlash = 0.55;
  return {
    exhausted,
    distMul: exhausted ? STAMINA_CFG.exhaustDistMul : 1,
    noIframe: exhausted,
    stamina: S.stamina
  };
}

export function tickStamina(S, dt) {
  if (!S || !(dt > 0)) return;
  if (S.stamina == null) initStamina(S);
  if ((S.staminaExhaustFlash || 0) > 0) S.staminaExhaustFlash = Math.max(0, S.staminaExhaustFlash - dt);
  if ((S.staminaDelay || 0) > 0) {
    S.staminaDelay = Math.max(0, S.staminaDelay - dt);
    return;
  }
  const maxSt = S.staminaMax || STAMINA_CFG.max;
  if (S.stamina < maxSt) {
    S.stamina = Math.min(maxSt, S.stamina + STAMINA_CFG.regenPerSec * dt);
  }
}

export function rewardStamina(S, amount) {
  if (!S) return 0;
  if (S.stamina == null) initStamina(S);
  const maxSt = S.staminaMax || STAMINA_CFG.max;
  const add = amount != null ? amount : STAMINA_CFG.parryReward;
  S.stamina = Math.min(maxSt, S.stamina + add);
  S.staminaDelay = 0;
  S.staminaSpamN = 0;
  S.staminaExhaustFlash = 0;
  return S.stamina;
}

/* ---------- S3: 보스 패턴 거리·배후 가중치 분기 + 연속 중복 방지 ---------- */
const CLOSE_PATS = new Set([
  'sweep', 'slam', 'kiai', 'donut', 'pizza', 'wardRing', 'crossSlash',
  'safetyDance', 'soak', 'vortexPull', 'abyssalCollapse', 'dragonCataclysm'
]);
const REAR_PUNISH_PATS = new Set([
  'sweep', 'slam', 'kiai', 'donut', 'wardRing', 'pizza', 'vortexPull'
]);
const MID_PATS = new Set([
  'charge', 'mimic', 'clash', 'rhythm', 'tether', 'gaze',
  'laserSweep', 'bloodMoonHunt', 'namelessExecution'
]);
const FAR_PATS = new Set([
  'volley', 'charge', 'meteor', 'losBlast', 'chainStake', 'clones',
  'soulOrbs', 'shrink', 'thunderChainDash', 'shadowInkAmbush', 'bloodMoonHunt'
]);

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function selectSoulslikeBossPattern(z, list, hero, opts) {
  if (!list || !list.length) return null;
  if (list.length === 1) {
    if (z) { z.lastPatId = list[0]; z.patI = (z.patI || 0) + 1; }
    return list[0];
  }
  const rng = (opts && typeof opts.rng === 'function') ? opts.rng : Math.random;
  const patI = (z && z.patI) || 0;
  const lastId = z && z.lastPatId;

  /* 초반 1~2회 패턴은 학습용으로 목록 앞부분을 자연스럽게 분배하되 중복 방지 */
  if (patI < 2) {
    let pick = list[patI % list.length];
    if (pick === lastId) pick = list[(patI + 1) % list.length];
    if (z) { z.lastPatId = pick; z.patI = patI + 1; }
    return pick;
  }

  const d = (z && hero) ? Math.hypot((hero.x || 0) - (z.x || 0), (hero.z || 0) - (z.z || 0)) : 5.0;
  const band = d < 3.6 ? 'close' : (d <= 7.2 ? 'mid' : 'far');
  let isRear = false;
  if (z && hero && z.faceAng != null) {
    const toHero = Math.atan2((hero.z || 0) - (z.z || 0), (hero.x || 0) - (z.x || 0));
    isRear = Math.abs(wrapAngle(toHero - z.faceAng)) > (115 * Math.PI / 180);
  }

  let totalW = 0;
  const weights = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const id = list[i];
    if (id === lastId) { weights[i] = 0; continue; }
    let w = 1.0;
    if (band === 'close' && CLOSE_PATS.has(id)) w *= 2.4;
    else if (band === 'mid' && MID_PATS.has(id)) w *= 2.2;
    else if (band === 'far' && FAR_PATS.has(id)) w *= 2.5;
    if (isRear && REAR_PUNISH_PATS.has(id)) w *= 2.1;
    if (String(id).indexOf('bossSig_') === 0 || String(id).indexOf('sig_') === 0) w *= 1.35;
    weights[i] = w;
    totalW += w;
  }
  let chosen = list[0];
  if (totalW > 0) {
    let r = rng() * totalW;
    for (let i = 0; i < list.length; i++) {
      r -= weights[i];
      if (r <= 0) { chosen = list[i]; break; }
    }
  } else {
    chosen = list.find(function (id) { return id !== lastId; }) || list[0];
  }
  if (z) { z.lastPatId = chosen; z.patI = patI + 1; }
  return chosen;
}

/* ---------- S5: 체간 붕괴 처형(인살 · 致命一擊) ---------- */
export const EXECUTION_CFG = Object.freeze({
  maxDist: 4.2,
  hpPct: 0.15,
  minDashMul: 4.0,
  slowScale: 0.30,
  slowDur: 0.42,
  knockback: 2.4
});

export function canExecuteBoss(S, z) {
  if (!S || !z || !z.alive || z.state !== 'groggy' || z._execUsed || !S.hero) return false;
  return Math.hypot(S.hero.x - z.x, S.hero.z - z.z) <= EXECUTION_CFG.maxDist;
}

export function clearExecutionMarker(rt, z) {
  if (!z || !z._execMarker) return;
  const m = z._execMarker;
  z._execMarker = null;
  if (rt && rt.three && rt.three.scene && m.parent) rt.three.scene.remove(m);
  if (m.traverse) {
    m.traverse(function (o) {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }
}

export function ensureExecutionMarker(rt, z) {
  if (!rt || !z || !rt.three || !rt.three.scene || typeof window === 'undefined' || !window.THREE) return null;
  if (z._execMarker) return z._execMarker;
  const THREE = window.THREE;
  const grp = new THREE.Group();
  grp.position.set(z.x || 0, 0.09, z.z || 0);
  const outerGeo = new THREE.RingGeometry(1.45, 1.82, 36);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({ color: 0xe62038, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
  const outer = new THREE.Mesh(outerGeo, outerMat);
  const innerGeo = new THREE.RingGeometry(0.45, 0.72, 24);
  innerGeo.rotateX(-Math.PI / 2);
  const innerMat = new THREE.MeshBasicMaterial({ color: 0xffd0c8, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.position.y = 0.02;
  grp.add(outer);
  grp.add(inner);
  grp.userData = { t: 0, outerMat, innerMat };
  rt.three.scene.add(grp);
  z._execMarker = grp;
  return grp;
}

export function stepExecutionMarker(rt, z, dt) {
  if (!z) return;
  if (!z.alive || z.state !== 'groggy' || z._execUsed) {
    if (z._execMarker) clearExecutionMarker(rt, z);
    return;
  }
  const m = z._execMarker || ensureExecutionMarker(rt, z);
  if (!m) return;
  m.position.set(z.x || 0, 0.09, z.z || 0);
  m.userData.t = (m.userData.t || 0) + (dt || 0.016);
  const pulse = 1 + Math.sin(m.userData.t * 10) * 0.11;
  m.scale.set(pulse, 1, pulse);
  m.rotation.y += (dt || 0.016) * 2.2;
}

export function executeBossGroggy(rt, z, deps) {
  if (!rt || !rt.S || !z || !z.alive || z.state !== 'groggy' || z._execUsed) return null;
  z._execUsed = true;
  clearExecutionMarker(rt, z);
  const baseDash = (rt.dashDmg ? rt.dashDmg() : 20);
  const dmg = Math.max(
    Math.round((z.maxHp || 100) * EXECUTION_CFG.hpPct),
    Math.round(baseDash * EXECUTION_CFG.minDashMul)
  );
  z.hpTrail = Math.max(z.hpTrail || z.hp, z.hp);
  z.hp = Math.max(0, z.hp - dmg);
  rt.S.manualDmg = (rt.S.manualDmg || 0) + dmg;
  rt.S.executionsN = (rt.S.executionsN || 0) + 1;
  rewardStamina(rt.S, STAMINA_CFG.parryReward);

  const reduced = !!(rt.reducedMotion && rt.reducedMotion());
  if (!reduced && !(rt.a11yShake && rt.a11yShake())) {
    rt.S.camZoomT = 0.65;
    rt.S.camZoomAmt = 6.5;
  }
  if (rt.addSlow) rt.addSlow(EXECUTION_CFG.slowScale, EXECUTION_CFG.slowDur);
  rt.S.hitstop = Math.max(rt.S.hitstop || 0, 0.12);
  rt.S.shake = Math.max(rt.S.shake || 0, 0.92);
  if (rt.haptic) rt.haptic([35, 24, 58]);

  const v3 = rt.three && rt.three.vfx3d;
  if (v3) {
    const ang = rt.S.hero ? Math.atan2(z.z - rt.S.hero.z, z.x - rt.S.hero.x) : 0;
    const c1 = Math.cos(ang + 0.65) * 3.4, s1 = Math.sin(ang + 0.65) * 3.4;
    const c2 = Math.cos(ang - 0.65) * 3.4, s2 = Math.sin(ang - 0.65) * 3.4;
    if (v3.spawnSlashRibbon) {
      v3.spawnSlashRibbon({ x: z.x - c1, z: z.z - s1 }, { x: z.x + c1, z: z.z + s1 }, { isBoss: true, width: 1.35, height: 1.2, straight: true, colorHex: 0xe61c34, coreHex: 0xfff8f4, dur: 0.36 });
      v3.spawnSlashRibbon({ x: z.x - c2, z: z.z - s2 }, { x: z.x + c2, z: z.z + s2 }, { isBoss: true, width: 1.35, height: 1.2, straight: true, colorHex: 0xf4f6ff, coreHex: 0xffffff, dur: 0.34 });
    }
    if (v3.spawnImpactBurst) v3.spawnImpactBurst(z.x, z.z, { radius: 5.2, colorHex: 0xe61c34, coreHex: 0xffffff, ring: true, ringDur: 0.48, crater: true, sparkCount: 24, debrisCount: 14, smokeTint: 'soot', smokeCount: 6 });
    if (v3.spawnShockRing) v3.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 5.8, colorHex: 0xe61c34, coreHex: 0xfff2e8, dur: 0.46 });
  }
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 2.0, z.z, { color: 0xff2840, intensity: 10.0, duration: 0.42, distance: 22 });
  }
  if (rt.audio) {
    if (rt.audio.bossBreak) rt.audio.bossBreak();
    if (rt.audio.drum) rt.audio.drum();
  }
  if (rt.bossFx && rt.bossFx.spawnDamageNumber) rt.bossFx.spawnDamageNumber(z.x, z.z, dmg, true, false, '인살!');
  if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '인살 · 치명일격!', 'crit');
  if (rt.showJudge) rt.showJudge('인살!');

  /* 보스 넉백 + 그로기 종료 (groggy당 1회) */
  if (rt.S.hero) {
    const dx = z.x - rt.S.hero.x, dz = z.z - rt.S.hero.z, d = Math.hypot(dx, dz) || 1;
    const nx = z.x + (dx / d) * EXECUTION_CFG.knockback;
    const nz = z.z + (dz / d) * EXECUTION_CFG.knockback;
    const cl = rt.clampPointToArena ? rt.clampPointToArena(nx, nz, z.r || 1.2) : { x: nx, z: nz };
    z.x = cl.x; z.z = cl.z;
    if (z.obj && rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
  }
  z.state = 'walk';
  z.stateT = 0;
  z.groggyDur = 0;
  z.openUntil = 0;
  z.poise = z.poiseMax || 6;
  if (rt.S.flurryTime) rt.S.flurryTime.active = false;
  if (z.hp <= 0.001) {
    z.hp = 0;
    if (deps && deps.killZombie) deps.killZombie(z);
    else if (rt.killZombie) rt.killZombie(z);
  } else {
    if (rt.bossPhaseCheck) rt.bossPhaseCheck(z);
    if (rt.refreshBossGlyphs) rt.refreshBossGlyphs(z);
  }
  if (rt.renderHud) rt.renderHud();
  return { dmg, bossHp: z.hp };
}

/* ---------- A1: 보스전 전용 호리병(영약) 2회 ---------- */
export const BOSS_FLASK_CFG = Object.freeze({
  maxCharges: 2,
  drinkDur: 0.55,
  healPct: 0.35
});

export function initBossFlasks(S) {
  if (!S) return;
  S.bossFlasks = BOSS_FLASK_CFG.maxCharges;
  S.bossFlaskMax = BOSS_FLASK_CFG.maxCharges;
  S.flaskDrinkT = 0;
  S.flaskDrinkTotal = BOSS_FLASK_CFG.drinkDur;
}

export function useBossFlask(rt) {
  if (!rt || !rt.S || !rt.S.playing || rt.S.paused) return false;
  const S = rt.S;
  if (!(S.boss && S.boss.alive)) return false;
  if (S.flaskDrinkT > 0 || S.dash) return false;
  if (S.bossFlasks == null) initBossFlasks(S);
  if ((S.bossFlasks || 0) <= 0) {
    if (rt.showJudge) rt.showJudge('영약 소진');
    return false;
  }
  const mHp = rt.maxHp ? rt.maxHp() : 150;
  if ((S.hp || 0) >= mHp) {
    if (rt.showJudge) rt.showJudge('체력 가득');
    return false;
  }
  S.bossFlasks -= 1;
  S.flaskDrinkT = BOSS_FLASK_CFG.drinkDur;
  S.flaskDrinkTotal = BOSS_FLASK_CFG.drinkDur;
  S.iframe = 0;
  if (rt.audio && rt.audio.pickup) rt.audio.pickup(1);
  if (rt.three && rt.three.vfx3d && S.hero) {
    rt.three.vfx3d.spawnShockRing(S.hero.x, S.hero.z, { r0: 0.3, r1: 1.9, colorHex: 0x58e6b8, coreHex: 0xd8fff0, dur: 0.48 });
  }
  if (rt.renderHud) rt.renderHud();
  return true;
}

export function tickBossFlask(rt, dt) {
  if (!rt || !rt.S || !(rt.S.flaskDrinkT > 0) || !(dt > 0)) return false;
  const S = rt.S;
  S.flaskDrinkT = Math.max(0, S.flaskDrinkT - dt);
  if (S.flaskDrinkT <= 0) {
    const mHp = rt.maxHp ? rt.maxHp() : 150;
    const heal = Math.max(20, Math.round(mHp * BOSS_FLASK_CFG.healPct));
    const before = S.hp || 0;
    S.hp = Math.min(mHp, before + heal);
    const gained = Math.round(S.hp - before);
    if (rt.spawnFloater && S.hero && gained > 0) rt.spawnFloater(S.hero.x, S.hero.z, '+' + gained, 'heal');
    if (rt.three && rt.three.vfx3d && S.hero) {
      rt.three.vfx3d.spawnSparks(S.hero.x, S.hero.z, 12, { color: 0x62f2c4, speed: 4.5 });
    }
    if (rt.audio && rt.audio.comboChime) rt.audio.comboChime();
    if (rt.renderHud) rt.renderHud();
    return true;
  }
  return false;
}

/* ---------- A3: 근접 보스 대치 거리 · 좌우 횡이동(스트레이핑) · 백스텝 ---------- */
export const BOSS_STRAFE_CFG = Object.freeze({
  minRange: 4.0,
  maxRange: 6.2,
  strafeSpeedMul: 0.62,
  dirFlipMin: 1.6,
  dirFlipMax: 2.8,
  backstepDur: 0.34,
  backstepSpeed: 5.8
});

export function triggerBossBackstep(z, rng) {
  if (!z) return false;
  const r = typeof rng === 'function' ? rng() : Math.random();
  if (r > 0.32) return false;
  z.backstepT = BOSS_STRAFE_CFG.backstepDur;
  return true;
}

export function stepBossStrafeMove(z, hero, sp, dt, clipWorld) {
  if (!z || !hero || !(dt > 0)) return { mode: 'idle', x: z ? z.x : 0, z: z ? z.z : 0 };
  const dx = hero.x - z.x;
  const dz = hero.z - z.z;
  const md = Math.hypot(dx, dz) || 0.001;
  const ux = dx / md, uz = dz / md;
  const clip = typeof clipWorld === 'function' ? clipWorld : function (p) { return p; };

  /* 백스텝 중: 뒤로 빠르게 빠지며 숨 고르기 */
  if ((z.backstepT || 0) > 0) {
    z.backstepT = Math.max(0, z.backstepT - dt);
    const bStep = BOSS_STRAFE_CFG.backstepSpeed * dt;
    const np = clip({ x: z.x - ux * bStep, z: z.z - uz * bStep }, z.r);
    z.x = np.x; z.z = np.z;
    return { mode: 'backstep', x: z.x, z: z.z };
  }

  /* 횡이동 방향 주기 전환 */
  if (!z.strafeDir) z.strafeDir = 1;
  z.strafeFlipT = (z.strafeFlipT || 2.0) - dt;
  if (z.strafeFlipT <= 0) {
    z.strafeDir = -z.strafeDir;
    z.strafeFlipT = BOSS_STRAFE_CFG.dirFlipMin + Math.random() * (BOSS_STRAFE_CFG.dirFlipMax - BOSS_STRAFE_CFG.dirFlipMin);
  }

  const px = -uz * z.strafeDir;
  const pz = ux * z.strafeDir;

  const startX = z.x, startZ = z.z;
  /* v639: 근접 공격 준비로 접근 중(_closingForMelee)이면 4.2~6.2m에서도 옆걸음 대신 전진 */
  const closing = !!z._closingForMelee && md > 4.2;

  /* 4.0~6.2m 대치 구간: 좌우 횡이동(스트레이핑) */
  if (!closing && md >= BOSS_STRAFE_CFG.minRange && md <= BOSS_STRAFE_CFG.maxRange) {
    const sStep = sp * BOSS_STRAFE_CFG.strafeSpeedMul * dt;
    const np = clip({ x: z.x + px * sStep, z: z.z + pz * sStep }, z.r);
    z.x = np.x; z.z = np.z;
    /* v639: 옆걸음이 소품에 막히면 횡이동 방향 반전 */
    if (sStep > 0.001 && Math.hypot(z.x - startX, z.z - startZ) < sStep * 0.3) {
      z.strafeDir = -z.strafeDir;
      z.detourSide = -(z.detourSide || -z.strafeDir);
    }
    return { mode: 'strafe', x: z.x, z: z.z };
  }

  /* 너무 가까우면(<4.0m) 횡이동하면서 살짝 거리 조절 */
  if (!closing && md < BOSS_STRAFE_CFG.minRange) {
    const sStep = sp * 0.50 * dt;
    const np = clip({ x: z.x + (px * 0.85 - ux * 0.45) * sStep, z: z.z + (pz * 0.85 - uz * 0.45) * sStep }, z.r);
    z.x = np.x; z.z = np.z;
    return { mode: 'back-strafe', x: z.x, z: z.z };
  }

  /* 6.2m 초과: 약간 사선으로 압박 접근 */
  const stride = Math.min(sp * dt, Math.max(0, md - BOSS_STRAFE_CFG.minRange));
  let step = clip({ x: z.x + (ux * 0.92 + px * 0.32) * stride, z: z.z + (uz * 0.92 + pz * 0.32) * stride }, z.r);
  if ((step.x - z.x) * ux + (step.z - z.z) * uz < stride * 0.45) {
    const side = z.detourSide || z.strafeDir;
    z.detourSide = side;
    step = clip({ x: z.x - uz * side * stride, z: z.z + ux * side * stride }, z.r);
  } else {
    z.detourSide = 0;
  }
  z.x = step.x; z.z = step.z;
  /* v639: 소품 충돌체에 막혀 진행량이 기준 미만이면 우회 방향 반전 후 접선 슬라이딩 */
  const movedA = Math.hypot(z.x - startX, z.z - startZ);
  if (stride > 0.001 && movedA < stride * 0.3) {
    const side = -(z.detourSide || z.strafeDir || 1);
    z.detourSide = side;
    const sl = clip({ x: startX - uz * side * stride, z: startZ + ux * side * stride }, z.r);
    if (Math.hypot(sl.x - startX, sl.z - startZ) > movedA) { z.x = sl.x; z.z = sl.z; }
  }
  return { mode: closing ? 'close' : 'approach', x: z.x, z: z.z };
}
