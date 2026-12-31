import { noteElixirDrinkStart } from './bossElixirPunish.js?v=v714';
import { spacingPilotActive, stepHeavySpacingPilot, archetypeSpacingActive, stepArchetypeSpacing } from './bossSpacingPilot.js?v=v714';
import { getExecMarkerTextures } from './execMarkerArt.js?v=v714';
import { bossArchetypeWeight } from './bossCinematicMotion.js?v=v714';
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

export const EXECUTION_CFG = Object.freeze({
  maxDist: 4.2,
  hpPct: 0.21,
  healPct: 0.05,
  minDashMul: 4.0,
  slowScale: 0.30,
  slowDur: 0.42,
  knockback: 2.4,
  comboMax: 4,
  lockSec: 0.3,
  cineDur: 1.1,
  thrustAt: 0.25,
  drawAt: 0.55,
  hitstop: 0.12,
  heroGap: 1.7,
  camZoom: 6.5
});

/** 인살 조건(거리 제외)이 충족됐는가. */
export function executionReady(z) {
  return !!(z && z.alive && z.state === 'groggy' && !z._execUsed && (z.stateT || 0) >= EXECUTION_CFG.lockSec);
}

export function canExecuteBoss(S, z) {
  if (!S || !S.hero || S._execCine || !executionReady(z)) return false;
  return Math.hypot(S.hero.x - z.x, S.hero.z - z.z) <= EXECUTION_CFG.maxDist;
}

/** 경직 중 연참 1회 기록(피해 적용 뒤 호출). */
export function noteGroggyComboHit(rt, z) {
  if (!z || z.state !== 'groggy' || z._execUsed) return 0;
  z._groggyCombo = Math.min(EXECUTION_CFG.comboMax, (z._groggyCombo || 0) + 1);
  if (rt && rt.S && rt.S.flurryTime) rt.S.flurryTime.combo = z._groggyCombo;
  if (rt && rt.spawnFloater && z._groggyCombo < EXECUTION_CFG.comboMax) rt.spawnFloater(z.x, z.z, '연참 ' + z._groggyCombo + '/' + EXECUTION_CFG.comboMax, 'combo');
  return z._groggyCombo;
}

function markerPool(rt) {
  if (!rt || !rt.three || !rt.three.scene || !(rt.THREE || (typeof window !== 'undefined' && window.THREE))) return null;
  let m = rt.three.scene.userData._execMarkerPool;
  if (m && m.isObject3D) return m;
  const THREE = rt.THREE || window.THREE;
  const tex = getExecMarkerTextures(THREE);
  const grp = new THREE.Group();
  const baseOpts = { transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false };
  const outlineMat = new THREE.MeshBasicMaterial(Object.assign({ color: 0x060812, opacity: 0.90, map: tex.halo || null }, baseOpts));
  const auraMat = new THREE.MeshBasicMaterial(Object.assign({ color: 0xe62038, opacity: 0.36, map: tex.aura || null, blending: THREE.AdditiveBlending }, baseOpts));
  const outerMat = new THREE.MeshBasicMaterial(Object.assign({ color: 0xe62038, opacity: 0.96, map: tex.outer || null }, baseOpts));
  const innerMat = new THREE.MeshBasicMaterial(Object.assign({ color: 0xe62038, opacity: 0.98, map: tex.inner || null }, baseOpts));

  const outline = new THREE.Group();
  outline.name = 'executionMarkerOutline';
  const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.70, 2.70), outlineMat);
  haloMesh.renderOrder = 996;
  outline.add(haloMesh);
  outline.renderOrder = 996;
  outline.visible = false;

  const auraMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.90, 2.90), auraMat);
  auraMesh.renderOrder = 999;

  const outerMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 2.38), outerMat);
  outerMesh.renderOrder = 1000;

  const innerMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 2.14), innerMat);
  innerMesh.renderOrder = 1001;

  grp.add(outline);
  grp.add(auraMesh);
  grp.add(outerMesh);
  grp.add(innerMesh);
  grp.renderOrder = 1000;
  grp.name = 'executionMarker';
  grp.userData = { t: 0, outerMat, innerMat, auraMat, outline, outerMesh, innerMesh, auraMesh };
  grp.visible = false;
  rt.three.scene.add(grp);
  rt.three.scene.userData._execMarkerPool = grp;
  return grp;
}

export function clearExecutionMarker(rt, z) {
  const m = (z && z._execMarker) || (rt && rt.three && rt.three.scene && rt.three.scene.userData._execMarkerPool) || null;
  if (z) z._execMarker = null;
  if (!m) return;
  m.visible = false;
  if (rt) rt._execMarkerOwner = null;
}

function placeExecutionMarker(rt, z, m) {
  const h = (z.obj && z.obj.userData && z.obj.userData.worldH) || 2.4;
  m.position.set(z.x || 0, h * 0.5 + (z.leapY || 0), z.z || 0);
  if (rt.three && rt.three.camera) m.quaternion.copy(rt.three.camera.quaternion);
  const hex = canExecuteBoss(rt.S, z) ? 0xffc83c : 0xe62038;
  if (m.userData._hex !== hex) {
    m.userData.outerMat.color.setHex(hex);
    m.userData.innerMat.color.setHex(hex);
    if (m.userData.auraMat) m.userData.auraMat.color.setHex(hex);
    m.userData.outline.visible = hex === 0xffc83c;
    m.userData._hex = hex;
  }
}

export function ensureExecutionMarker(rt, z) {
  if (!z) return null;
  const m = markerPool(rt);
  if (!m) return null;
  if (m.parent !== rt.three.scene) rt.three.scene.add(m);
  placeExecutionMarker(rt, z, m);
  m.visible = !z.hidden;
  rt._execMarkerOwner = z;
  z._execMarker = m;
  return m;
}

export function stepExecutionMarker(rt, z, dt) {
  if (!z) return;
  if (!z.alive || z.state !== 'groggy' || z._execUsed) {
    if (z._execMarker) clearExecutionMarker(rt, z);
    return;
  }
  const m = z._execMarker || ensureExecutionMarker(rt, z);
  if (!m) return;
  placeExecutionMarker(rt, z, m);
  m.visible = !z.hidden;
  const stepDt = dt || 0.016;
  m.userData.t = (m.userData.t || 0) + stepDt;
  if (!z._execReadyAnnounced) {
    z._execReadyAnnounced = true;
    if (rt.audio && rt.audio.bossGlintTick) { try { rt.audio.bossGlintTick(); } catch (e) { /* non-fatal */ } }
  }
  const ready = m.userData._hex === 0xffc83c;
  const reduced = reducedOf(rt);
  if (!reduced) {
    if (m.userData.outerMesh) m.userData.outerMesh.rotation.z -= stepDt * (ready ? 0.65 : 0.35);
    if (m.userData.innerMesh) m.userData.innerMesh.rotation.z += stepDt * (ready ? 0.24 : 0.12);
  }
  if (m.userData.auraMat) {
    const wave = Math.sin(m.userData.t * (ready ? 9.5 : 5.5));
    m.userData.auraMat.opacity = ready ? (0.48 + wave * 0.16) : (0.30 + wave * 0.09);
  }
  const pulseAmp = reduced ? 0.03 : (ready ? 0.09 : 0.05);
  m.scale.setScalar(1 + Math.sin(m.userData.t * (ready ? 10.5 : 6.5)) * pulseAmp);
}

function reducedOf(rt) {
  return !!((rt.reducedMotion && rt.reducedMotion()) || (rt.a11yShake && rt.a11yShake()));
}

function heroGroup(rt) {
  return rt && rt.three ? (rt.three.heroSpr || rt.three.hero || null) : null;
}

function syncHero(rt) {
  const g = heroGroup(rt);
  if (g && rt.placeGroup && rt.S && rt.S.hero) rt.placeGroup(g, rt.S.hero.x, rt.S.hero.z);
}

/** 인살 시작: 피해·넉백·상태 종료는 연출 안에서 단계적으로 일어난다. */
export function executeBossGroggy(rt, z, deps) {
  if (!rt || !rt.S || !z || !z.alive || z.state !== 'groggy' || z._execUsed) return null;
  const S = rt.S;
  z._execUsed = true;
  clearExecutionMarker(rt, z);
  const baseDash = (rt.dashDmg ? rt.dashDmg() : 20);
  const dmg = Math.max(
    Math.round((z.maxHp || 100) * EXECUTION_CFG.hpPct),
    Math.round(baseDash * EXECUTION_CFG.minDashMul)
  );
  const hero = S.hero || { x: z.x, z: z.z + 2 };
  let dx = hero.x - z.x, dz = hero.z - z.z;
  let d = Math.hypot(dx, dz);
  if (d < 1e-4) { dx = 0; dz = 1; d = 1; }
  const archTier = bossArchetypeWeight(z.type).tier;
  const cine = {
    z, deps: deps || null, t: 0, dur: EXECUTION_CFG.cineDur, dmg, tier: archTier,
    phase: 'approach', thrustDone: false, drawDone: false, done: false,
    hx0: hero.x, hz0: hero.z,
    hx1: z.x + (dx / d) * EXECUTION_CFG.heroGap, hz1: z.z + (dz / d) * EXECUTION_CFG.heroGap,
    bx0: z.x, bz0: z.z, nx: -dx / d, nz: -dz / d, px: -dz / d, pz: dx / d,
    reduced: reducedOf(rt),
    prevZoomT: S.camZoomT || 0, prevZoomAmt: S.camZoomAmt || 0,
    combo: z._groggyCombo || 0
  };
  S._execCine = cine;
  z.state = 'execution';
  z.stateT = 0;
  z._execPhase = 'approach';
  z.openUntil = 0;
  if (S.flurryTime) S.flurryTime.active = false;
  S.iframe = Math.max(S.iframe || 0, EXECUTION_CFG.cineDur + 0.2);
  S.hitIframe = Math.max(S.hitIframe || 0, EXECUTION_CFG.cineDur + 0.2);
  if (z.obj && z.obj.userData) z.obj.userData._cineMotReq = 'execApproach';
  if (!cine.reduced) {
    S.camZoomT = EXECUTION_CFG.cineDur;
    S.camZoomAmt = EXECUTION_CFG.camZoom;
    if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('execution');
  }
  if (rt.addSlow) rt.addSlow(EXECUTION_CFG.slowScale, EXECUTION_CFG.slowDur);
  if (rt.haptic) rt.haptic([20, 18, 35, 24, 58]);
  if (rt.audio && rt.audio.bossSwingWind) { try { rt.audio.bossSwingWind(); } catch (e) { /* non-fatal */ } }
  return { dmg, bossHp: z.hp, started: true, cinematic: true };
}

function thrustImpact(rt, cine) {
  const S = rt.S, z = cine.z;
  cine.thrustDone = true;
  z._execPhase = 'thrust';
  cine.phase = 'thrust';
  z.hpTrail = Math.max(z.hpTrail || z.hp, z.hp);
  z.hp = Math.max(0, z.hp - cine.dmg);
  S.manualDmg = (S.manualDmg || 0) + cine.dmg;
  S.executionsN = (S.executionsN || 0) + 1;
  rewardStamina(S, STAMINA_CFG.parryReward);
  if (EXECUTION_CFG.healPct > 0 && S.hp > 0) {
    const mHp = rt.maxHp ? rt.maxHp() : (S.maxHp || 150);
    const beforeH = S.hp;
    S.hp = Math.min(mHp, beforeH + Math.round(mHp * EXECUTION_CFG.healPct));
    const gainedH = Math.round(S.hp - beforeH);
    if (gainedH > 0 && rt.spawnFloater && S.hero) rt.spawnFloater(S.hero.x, S.hero.z, '+' + gainedH, 'heal');
  }
  S.hitstop = Math.max(S.hitstop || 0, EXECUTION_CFG.hitstop);
  const isL = cine.tier === 'L', isS = cine.tier === 'S+';
  S.shake = Math.max(S.shake || 0, isL ? 1.06 : 0.92);
  S.goldEdge = Math.max(S.goldEdge || 0, isL ? 0.34 : 0.30);
  if (!cine.reduced) {
    S.justParryInvertT = Math.max(S.justParryInvertT || 0, 0.08);
    if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('execThrust');
  }
  if (z.obj && z.obj.userData) z.obj.userData._cineMotReq = 'execThrust';
  const g = heroGroup(rt);
  if (g && g.position) g.position.y = 0;
  if (g && g.userData) g.userData._heroCineReq = 'execThrust';
  if (g && rt.art && rt.art.slashChar) rt.art.slashChar(g, 1.0, 'vline');
  if (rt.audio) {
    if (rt.audio.bossBreak) rt.audio.bossBreak();
    if (rt.audio.drum) rt.audio.drum();
  }
  const v3 = rt.three && rt.three.vfx3d;
  const burstCol = isS ? 0x6ef0d0 : 0xffd258;
  if (v3) {
    if (v3.spawnImpactBurst) v3.spawnImpactBurst(z.x, z.z, { radius: isL ? 2.2 : (isS ? 1.9 : 1.7), colorHex: burstCol, coreHex: 0xffffff, ring: true, ringDur: isL ? 0.38 : 0.3, crater: false, sparkCount: isL ? 10 : 8, debrisCount: isL ? 4 : 3, smokeTint: 'soot', smokeCount: 2 });
    if (v3.spawnSlashRibbon) {
      const a = Math.atan2(z.z - cine.hz1, z.x - cine.hx1);
      v3.spawnSlashRibbon({ x: z.x - Math.cos(a) * 1.3, z: z.z - Math.sin(a) * 1.3 }, { x: z.x + Math.cos(a) * (isL ? 1.0 : 0.8), z: z.z + Math.sin(a) * (isL ? 1.0 : 0.8) }, { isBoss: true, width: isL ? 0.55 : 0.42, height: isL ? 0.7 : 0.55, straight: true, colorHex: isS ? 0xaef8e8 : 0xfff4c8, coreHex: 0xffffff, dur: 0.22 });
    }
    if (isL && v3.spawnShockRing) v3.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 2.6, colorHex: 0xffc83c, coreHex: 0xfff8e2, dur: 0.30 });
  }
  if (rt.three && rt.three.lights && rt.three.lights.burst) rt.three.lights.burst(z.x, 2.0, z.z, { color: burstCol, intensity: isL ? 4.2 : 3.4, duration: 0.22, distance: 10 });
  if (rt.bossFx && rt.bossFx.spawnDamageNumber) {
    rt.bossFx.spawnDamageNumber(z.x + (cine.px || 0) * 3.4, z.z + (cine.pz || 0) * 3.4, cine.dmg, true, false, '인살!');
    const nums = rt.bossFx.dmgNums;
    if (nums && nums.length) nums[nums.length - 1].y = 1.15;
  }
  if (rt.showJudge) rt.showJudge('인살!');
}

function drawSlash(rt, cine) {
  const z = cine.z;
  cine.drawDone = true;
  cine.phase = 'draw';
  z._execPhase = 'draw';
  if (z.obj && z.obj.userData) z.obj.userData._cineMotReq = 'execDraw';
  if (rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('execDraw');
  if (rt.S) {
    rt.S.camPunch = Math.max(rt.S.camPunch || 0, 3.2);
    rt.S.goldEdge = Math.max(rt.S.goldEdge || 0, 0.22);
  }
  const g = heroGroup(rt);
  if (g && g.userData) g.userData._heroCineReq = 'execDraw';
  if (g && rt.art && rt.art.slashChar) rt.art.slashChar(g, 1.0, 'hline');
  /* 칼날 마찰음 1회 (기존 마무리 베기 샘플) */
  if (rt.audio && rt.audio.slash) { try { rt.audio.slash(0.9, 0, 3); } catch (e) { /* non-fatal */ } }
  const v3 = rt.three && rt.three.vfx3d;
  const ang = Math.atan2(z.z - cine.hz1, z.x - cine.hx1);
  const isL = cine.tier === 'L', isS = cine.tier === 'S+';
  if (v3) {
    const span = isL ? 2.4 : 2.0;
    const c1 = Math.cos(ang + 0.65) * span, s1 = Math.sin(ang + 0.65) * span;
    const c2 = Math.cos(ang - 0.65) * span, s2 = Math.sin(ang - 0.65) * span;
    if (v3.spawnSlashRibbon) {
      v3.spawnSlashRibbon({ x: z.x - c1, z: z.z - s1 }, { x: z.x + c1, z: z.z + s1 }, { isBoss: true, width: isL ? 0.72 : 0.62, height: isL ? 0.7 : 0.6, straight: true, colorHex: 0xe61c34, coreHex: 0xfff8f4, dur: 0.38 });
      v3.spawnSlashRibbon({ x: z.x - c2, z: z.z - s2 }, { x: z.x + c2, z: z.z + s2 }, { isBoss: true, width: isL ? 0.72 : 0.62, height: isL ? 0.7 : 0.6, straight: true, colorHex: isS ? 0x6ef0d0 : 0xf4f6ff, coreHex: 0xffffff, dur: 0.35 });
      if (isS) {
        const c3 = Math.cos(ang) * 3.8, s3 = Math.sin(ang) * 3.8;
        v3.spawnSlashRibbon({ x: z.x - c3, z: z.z - s3 }, { x: z.x + c3, z: z.z + s3 }, { isBoss: true, width: 0.5, height: 0.6, straight: true, colorHex: 0xffd258, coreHex: 0xffffff, dur: 0.26 });
      }
    }
    if (v3.spawnImpactBurst) v3.spawnImpactBurst(z.x, z.z, { radius: isL ? 2.6 : 2.3, colorHex: 0xe61c34, coreHex: 0xffffff, ring: true, ringDur: 0.36, crater: false, sparkCount: isL ? 12 : 10, debrisCount: isL ? 6 : 5, smokeTint: 'soot', smokeCount: 2 });
    if (v3.spawnShockRing) {
      v3.spawnShockRing(z.x, z.z, { r0: 0.45, r1: isL ? 3.0 : 2.7, colorHex: 0xe61c34, coreHex: 0xfff2e8, dur: 0.36 });
      v3.spawnShockRing(z.x, z.z, { r0: 0.3, r1: 2.2, colorHex: isS ? 0x6ef0d0 : 0xffc83c, coreHex: 0xfff8e2, dur: 0.32 });
    }
  }
  if (rt.inkFx && rt.inkFx.burst) {
    rt.inkFx.burst(z.x, z.z, (rt.FX_COLORS && rt.FX_COLORS.gold) || '#ffc83c', { r1: 22, n: 7, dur: 0.32 });
  }
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 2.0, z.z, { color: 0xff2840, intensity: 4.0, duration: 0.28, distance: 10 });
  }
  if (rt.spawnFloater) rt.spawnFloater(z.x + (cine.px || 0) * 2.4, z.z + (cine.pz || 0) * 2.4, '인살!', 'crit');
  if (rt.haptic) rt.haptic([35, 24, 58]);
}

function finishExecution(rt, cine) {
  const S = rt.S, z = cine.z;
  cine.done = true;
  S._execCine = null;
  /* 넉백 */
  const nx = cine.bx0 + cine.nx * EXECUTION_CFG.knockback;
  const nz = cine.bz0 + cine.nz * EXECUTION_CFG.knockback;
  const cl = rt.clampPointToArena ? rt.clampPointToArena(nx, nz, z.r || 1.2) : { x: nx, z: nz };
  z.x = cl.x; z.z = cl.z;
  if (z.obj && rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
  const hg = heroGroup(rt); if (hg && hg.position) hg.position.y = 0;
  /* 카메라·시간 배율 원복 */
  S.camZoomT = 0;
  S.camZoomAmt = 0;
  if ((S.slowMulT || 0) > 0 && (S.slowMul || 1) <= EXECUTION_CFG.slowScale + 1e-6) { S.slowMulT = 0; S.slowMul = 1; }
  z._execPhase = null;
  z.state = 'walk';
  z.stateT = 0;
  z.groggyDur = 0;
  z.openUntil = 0;
  z.poise = z.poiseMax || 6;
  z._groggyCombo = 0;
  z._execReadyAnnounced = false;
  if (S.flurryTime) S.flurryTime.active = false;
  if (z.hp <= 0.001) {
    z.hp = 0;
    if (cine.deps && cine.deps.killZombie) cine.deps.killZombie(z);
    else if (rt.killZombie) rt.killZombie(z);
  } else {
    if (rt.bossPhaseCheck) rt.bossPhaseCheck(z);
    if (rt.refreshBossGlyphs) rt.refreshBossGlyphs(z);
  }
  if (rt.renderHud) rt.renderHud();
}

/** 인살 연출 진행. realDt 는 슬로모·히트스톱과 무관한 실시간(초). */
export function stepExecutionCinematic(rt, realDt) {
  const S = rt && rt.S;
  const cine = S && S._execCine;
  if (!cine || cine.done) return false;
  const z = cine.z;
  if (!z || !z.alive) {
    cine.done = true;
    S._execCine = null;
    S.camZoomT = 0; S.camZoomAmt = 0;
    return false;
  }
  cine.t += Math.max(0, realDt || 0);
  const t = cine.t;
  S.iframe = Math.max(S.iframe || 0, Math.max(0.05, cine.dur - t + 0.15));
  S.hitIframe = Math.max(S.hitIframe || 0, Math.max(0.05, cine.dur - t + 0.15));
  if (S.hero) {
    const g = heroGroup(rt);
    if (t < EXECUTION_CFG.thrustAt) {
      const k = Math.min(1, t / EXECUTION_CFG.thrustAt);
      const e = 1 - (1 - k) * (1 - k);
      const arc = !cine.reduced && cine.tier === 'S+' ? Math.sin(k * Math.PI) * 1.15 : 0;
      S.hero.x = cine.hx0 + (cine.hx1 - cine.hx0) * e + (cine.px || 0) * arc;
      S.hero.z = cine.hz0 + (cine.hz1 - cine.hz0) * e + (cine.pz || 0) * arc;
      syncHero(rt);
      if (g && g.position) g.position.y = (!cine.reduced && cine.tier === 'L') ? Math.sin(k * Math.PI) * 2.15 : 0;
    } else {
      const pass = (!cine.reduced && cine.tier === 'M' && t >= EXECUTION_CFG.drawAt)
        ? Math.min(1, (t - EXECUTION_CFG.drawAt) / Math.max(0.05, cine.dur - EXECUTION_CFG.drawAt)) * 0.55
        : 0;
      S.hero.x = cine.hx1 + (cine.nx || 0) * pass;
      S.hero.z = cine.hz1 + (cine.nz || 0) * pass;
      syncHero(rt);
      if (g && g.position) g.position.y = 0;
    }
  }
  if (!cine.reduced) {
    S.camZoomT = Math.max(S.camZoomT || 0, Math.max(0.36, cine.dur - t));
    S.camZoomAmt = EXECUTION_CFG.camZoom;
  }
  if (!cine.thrustDone && t >= EXECUTION_CFG.thrustAt) thrustImpact(rt, cine);
  if (!cine.drawDone && t >= EXECUTION_CFG.drawAt) drawSlash(rt, cine);
  if (t >= cine.dur) finishExecution(rt, cine);
  return true;
}

/** v647: 게임 dt(슬로모 배율 적용)를 실시간으로 되돌린다. */
export function executionRealDt(rt, dt) {
  const S = rt.S;
  let scale = 1;
  if (S && !(rt.reducedMotion && rt.reducedMotion())) {
    const floor = (rt.a11yShake && rt.a11yShake()) ? 0.6 : 0.05;
    if ((S.slowMulT || 0) > 0 && S.slowMul < 1) scale *= Math.max(floor, S.slowMul);
    if (S.tutSlow && S.tutSlow < 1) scale *= Math.max(floor, S.tutSlow);
  }
  if (S && (S.slowT || 0) > 0 && rt.CFG && rt.CFG.slowScale) scale *= rt.CFG.slowScale;
  return dt / Math.max(0.05, scale);
}

/** 인살 연출 중인가(입력 잠금·보스 행동 정지 판단용). */
export function executionCinematicActive(S) {
  return !!(S && S._execCine && !S._execCine.done);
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
    return false;
  }
  const mHp = rt.maxHp ? rt.maxHp() : 150;
  if ((S.hp || 0) >= mHp) {
    return false;
  }
  S.bossFlasks -= 1;
  S.flaskDrinkT = BOSS_FLASK_CFG.drinkDur;
  S.flaskDrinkTotal = BOSS_FLASK_CFG.drinkDur;
  S.iframe = 0;
  if (rt.audio && rt.audio.pickup) rt.audio.pickup(1);
  noteElixirDrinkStart(rt); /* v648: 영약 응징 후보 기록 */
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

  /* v659 Atom 5: 중갑/거병형(heavy) 1종 간격 AI 파일럿. 평타 후 백스텝 중에는 기존 로직 유지 */
  if (!((z.backstepT || 0) > 0)) {
    if (spacingPilotActive(z)) return stepHeavySpacingPilot(z, hero, sp, dt, clip);
    if (archetypeSpacingActive(z)) return stepArchetypeSpacing(z, hero, sp, dt, clip);
  }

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
