/* v2/js/modules/heroCinematicMotion.js — v676 주인공 시네마틱 검극 모션 & 검·망토 동기화
 * - 패링 성공(parryDeflect/parryChainFinisher) 및 인살 2단(execThrust/execDraw) 시 영웅 GLB 루트 포즈 + 척추/머리/검팔 본 2차 관절 + 망토·검신 발광 동기화
 * - Zero-GC(영웅당 단일 _heroCine/_heroExpBones/_heroCineOut 슬롯 재사용), 셰이더 재링크 없음 */

export const HERO_CINE_PROFILES = {
  parryDeflect:       { dur: 0.42, maxTs: 1.80, body: 'deflect',  cloakBoost: 1.35, swordPulse: 1.85, clip: 'block' },
  parryChainFinisher: { dur: 0.48, maxTs: 1.70, body: 'chain',    cloakBoost: 1.65, swordPulse: 2.35, clip: 'block' },
  execThrust:         { dur: 0.44, maxTs: 1.55, body: 'thrust',   cloakBoost: 1.80, swordPulse: 2.50, clip: 'execThrust' },
  execDraw:           { dur: 0.56, maxTs: 1.60, body: 'draw',     cloakBoost: 1.55, swordPulse: 2.10, clip: 'execDraw' },
  riposteSlash:       { dur: 0.44, maxTs: 1.65, body: 'riposte',  cloakBoost: 1.55, swordPulse: 2.25, clip: 'slash' },
  justEvade:          { dur: 0.38, maxTs: 1.75, body: 'evade',    cloakBoost: 1.75, swordPulse: 1.95, clip: 'dodge' },
  drawCharge:         { dur: 0.52, maxTs: 1.80, body: 'charge',   cloakBoost: 1.25, swordPulse: 1.70, clip: 'drawCharge' },
  landBrake:          { dur: 0.28, body: 'brake',    cloakBoost: 1.15, swordPulse: 0.96 }
};

try {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem('siman_motion_overrides_v1');
    const ov = raw ? JSON.parse(raw) : null;
    if (ov && ov.heroProfiles) {
      for (const k of Object.keys(ov.heroProfiles)) {
        if (HERO_CINE_PROFILES[k] && ov.heroProfiles[k]) {
          Object.assign(HERO_CINE_PROFILES[k], ov.heroProfiles[k]);
        }
      }
    }
  }
} catch (_) { /* non-fatal */ }

/** 영웅 GLB 리그에서 척추(spine)·머리(head)·오른팔(armR) 본을 1회만 캐싱한다 (Zero-GC). */
export function cacheHeroExpressiveBones(G) {
  if (!G || !G.root) return null;
  if (G._heroExpBones) return G._heroExpBones;
  const found = { spine: null, head: null, armR: null };
  let spinePri = 0;
  if (typeof G.root.traverse === 'function') {
    G.root.traverse(function (o) {
      if (!o || !o.isBone || !o.name) return;
      const n = o.name;
      if (/spine2|upperchest|chest/i.test(n) && spinePri < 3) { found.spine = o; spinePri = 3; }
      else if (/spine1/i.test(n) && spinePri < 2) { found.spine = o; spinePri = 2; }
      else if (/spine/i.test(n) && spinePri < 1) { found.spine = o; spinePri = 1; }
      else if (!found.head && /head/i.test(n) && !/end|top/i.test(n)) { found.head = o; }
      else if (!found.armR && /rightarm|upperarm.*r|arm_r/i.test(n) && !/fore/i.test(n)) { found.armR = o; }
    });
  }
  G._heroExpBones = found;
  return found;
}

function getHeroTarget(G) {
  return (G && (G.fit || G.root)) || null;
}

function resetHeroCinePose(G, st) {
  const tgt = getHeroTarget(G);
  if (!tgt || !st) return;
  if (tgt.rotation) {
    tgt.rotation.x = st.baseRx || 0;
    tgt.rotation.y = st.baseRy || 0;
    tgt.rotation.z = st.baseRz || 0;
  }
  if (tgt.position) {
    if (st.baseY != null) tgt.position.y = st.baseY;
    if (st.baseZ != null) tgt.position.z = st.baseZ;
  }
}

export function cancelHeroCinematicMotion(G) {
  if (!G || !G._heroCine) return false;
  const wasActive = !!G._heroCine.active;
  if (wasActive) resetHeroCinePose(G, G._heroCine);
  G._heroCine.active = false;
  G._heroCine.clip = '';
  if (G._heroCineOut) {
    G._heroCineOut.active = false;
    G._heroCineOut.cloakBoost = 0;
    G._heroCineOut.swordPulse = 0;
  }
  return wasActive;
}

export function startHeroCinematicMotion(G, reqName) {
  if (!G || !reqName) return false;
  const prof = HERO_CINE_PROFILES[reqName];
  if (!prof) return false;
  const st = G._heroCine || (G._heroCine = {
    active: false, name: '', body: '', t: 0, dur: 0, dirSign: 1,
    cloakBoost: 0, swordPulse: 0, baseRx: 0, baseRy: 0, baseRz: 0, baseY: 0, baseZ: 0
  });
  if (st.active) resetHeroCinePose(G, st);
  const tgt = getHeroTarget(G);
  st.active = true;
  st.name = reqName;
  st.body = prof.body;
  st.t = 0;
  st.dur = prof.dur;
  st.clip = prof.clip || '';
  st.maxTs = prof.maxTs || 0;
  st.rig = prof.rig || null;
  st.dirSign = (st.dirSign || 1) * -1;
  st.cloakBoost = prof.cloakBoost;
  st.swordPulse = prof.swordPulse;
  st.baseRx = (tgt && tgt.rotation) ? tgt.rotation.x : 0;
  st.baseRy = (tgt && tgt.rotation) ? tgt.rotation.y : 0;
  st.baseRz = (tgt && tgt.rotation) ? tgt.rotation.z : 0;
  st.baseY = (tgt && tgt.position) ? tgt.position.y : 0;
  st.baseZ = (tgt && tgt.position) ? tgt.position.z : 0;
  return true;
}

/** 영웅 시네마틱 루트 포즈를 갱신하고 망토·검신 펄스 강도를 반환한다 (Zero-GC). */
export function stepHeroCinematicMotion(G, dt) {
  const out = (G && G._heroCineOut) || (G ? (G._heroCineOut = { active: false, cloakBoost: 0, swordPulse: 0 }) : { active: false, cloakBoost: 0, swordPulse: 0 });
  const st = G && G._heroCine;
  if (!st || !st.active) {
    out.active = false; out.cloakBoost = 0; out.swordPulse = 0;
    return out;
  }
  st.t += Math.min(0.05, Math.max(0, dt || 0));
  if (st.t >= st.dur) {
    resetHeroCinePose(G, st);
    st.active = false;
    out.active = false; out.cloakBoost = 0; out.swordPulse = 0;
    return out;
  }
  const u = Math.max(0, Math.min(1, st.t / Math.max(0.01, st.dur)));
  if (st.clip) {
    const rigRoot = st.rig && st.rig.root;
    if (rigRoot && rigRoot.length >= 5) {
      const envR = Math.sin(u * Math.PI);
      const tgtR = getHeroTarget(G);
      if (tgtR && tgtR.rotation) {
        tgtR.rotation.x = st.baseRx + (rigRoot[0] || 0) * envR;
        tgtR.rotation.y = st.baseRy + (rigRoot[1] || 0) * envR;
        tgtR.rotation.z = st.baseRz + (rigRoot[2] || 0) * envR;
      }
      if (tgtR && tgtR.position) {
        tgtR.position.y = st.baseY + (rigRoot[3] || 0) * envR;
        tgtR.position.z = st.baseZ + (rigRoot[4] || 0) * envR;
      }
    }
    out.active = true;
    out.cloakBoost = st.cloakBoost;
    out.swordPulse = st.swordPulse;
    return out;
  }
  const tgt = getHeroTarget(G);
  const d = st.dirSign || 1;
  let rx = 0, ry = 0, rz = 0, py = 0, pz = 0, env = 0;

  if (st.body === 'deflect') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 1.6);
    rx = -0.14 * env;
    ry = 0.22 * env * d;
    rz = -0.09 * env * d;
    py = -0.06 * env;
    pz = -0.08 * env;
  } else if (st.body === 'chain') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 1.3);
    rx = -0.18 * env;
    ry = 0.30 * env * d;
    rz = -0.13 * env * d;
    py = -0.09 * env;
    pz = -0.11 * env;
  } else if (st.body === 'thrust') {
    env = Math.sin(u * Math.PI);
    rx = 0.24 * env;
    ry = -0.14 * env;
    py = -0.10 * env;
    pz = 0.14 * env;
  } else if (st.body === 'draw') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 1.1);
    rx = -0.15 * env;
    ry = 0.38 * env * d;
    rz = 0.08 * env * d;
    py = -0.05 * env;
    pz = -0.10 * env;
  } else if (st.body === 'riposte') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 0.9);
    rx = 0.16 * env;
    ry = -0.28 * env * d;
    rz = -0.11 * env * d;
    py = -0.08 * env + 0.05 * u * env;
    pz = 0.16 * env;
  } else if (st.body === 'evade') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 1.4);
    rx = 0.18 * env;
    ry = 0.24 * env * d;
    rz = 0.16 * env * d;
    py = -0.12 * env;
    pz = -0.06 * env;
  } else if (st.body === 'charge') {
    env = Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.5) * (1 - 0.18 * u);
    rx = 0.19 * env;
    ry = -0.22 * env;
    rz = -0.06 * env;
    py = -0.14 * env;
    pz = -0.08 * env;
  } else if (st.body === 'brake') {
    env = Math.sin(u * Math.PI) * Math.exp(-u * 1.8);
    rx = 0.15 * env;
    ry = 0.06 * env * d;
    rz = -0.05 * env * d;
    py = -0.07 * env;
    pz = 0.06 * env;
  }

  if (tgt && tgt.rotation) {
    tgt.rotation.x = st.baseRx + rx;
    tgt.rotation.y = st.baseRy + ry;
    tgt.rotation.z = st.baseRz + rz;
  }
  if (tgt && tgt.position) {
    tgt.position.y = st.baseY + py;
    tgt.position.z = st.baseZ + pz;
  }
  out.active = true;
  out.cloakBoost = st.cloakBoost * env;
  out.swordPulse = 0.92 + (st.swordPulse - 0.92) * env;
  return out;
}

function addHeroBoneRot(bone, rx, ry, rz) {
  if (!bone) return;
  if (rx && typeof bone.rotateX === 'function') bone.rotateX(rx);
  else if (rx && bone.rotation) bone.rotation.x += rx;
  if (ry && typeof bone.rotateY === 'function') bone.rotateY(ry);
  else if (ry && bone.rotation) bone.rotation.y += ry;
  if (rz && typeof bone.rotateZ === 'function') bone.rotateZ(rz);
  else if (rz && bone.rotation) bone.rotation.z += rz;
}

/** G.mixer.update(dt) 직후 호출: 영웅 시네마틱 구간에서 척추·머리·검팔 본에 2차 관절을 가산한다. */
export function applyHeroCinematicBones(G) {
  const st = G && G._heroCine;
  if (!st || !st.active || st.dur <= 0) return false;
  const bones = cacheHeroExpressiveBones(G);
  if (st.clip) {
    const rig = st.rig;
    if (!rig || !bones || (!bones.spine && !bones.head && !bones.armR)) return false;
    const uR = Math.max(0, Math.min(1, st.t / st.dur));
    const envR = Math.sin(uR * Math.PI);
    if (rig.spine) addHeroBoneRot(bones.spine, (rig.spine[0] || 0) * envR, (rig.spine[1] || 0) * envR, (rig.spine[2] || 0) * envR);
    if (rig.head) addHeroBoneRot(bones.head, (rig.head[0] || 0) * envR, (rig.head[1] || 0) * envR, 0);
    if (rig.armR) addHeroBoneRot(bones.armR, (rig.armR[0] || 0) * envR, (rig.armR[1] || 0) * envR, (rig.armR[2] || 0) * envR);
    return true;
  }
  if (!bones || (!bones.spine && !bones.head && !bones.armR)) return false;
  const u = Math.max(0, Math.min(1, st.t / st.dur));
  const env = Math.sin(u * Math.PI);
  const d = st.dirSign || 1;
  if (st.body === 'deflect' || st.body === 'chain') {
    const k = st.body === 'chain' ? 1.25 : 1.0;
    addHeroBoneRot(bones.spine, -0.14 * env * k, 0.18 * env * d * k, 0);
    addHeroBoneRot(bones.head, 0.08 * env * k, -0.12 * env * d * k, 0);
    addHeroBoneRot(bones.armR, -0.22 * env * k, 0, 0.16 * env * d * k);
  } else if (st.body === 'thrust') {
    addHeroBoneRot(bones.spine, 0.20 * env, -0.12 * env, 0);
    addHeroBoneRot(bones.head, -0.14 * env, 0.08 * env, 0);
    addHeroBoneRot(bones.armR, 0.28 * env, 0, -0.10 * env);
  } else if (st.body === 'draw') {
    addHeroBoneRot(bones.spine, -0.12 * env, 0.26 * env * d, 0);
    addHeroBoneRot(bones.head, 0.06 * env, -0.18 * env * d, 0);
    addHeroBoneRot(bones.armR, -0.18 * env, 0.22 * env * d, 0);
  } else if (st.body === 'riposte') {
    addHeroBoneRot(bones.spine, 0.14 * env, -0.24 * env * d, -0.06 * env * d);
    addHeroBoneRot(bones.head, -0.10 * env, 0.16 * env * d, 0);
    addHeroBoneRot(bones.armR, -0.26 * env, 0.20 * env * d, -0.14 * env * d);
  } else if (st.body === 'evade') {
    addHeroBoneRot(bones.spine, 0.16 * env, 0.20 * env * d, 0.12 * env * d);
    addHeroBoneRot(bones.head, -0.12 * env, -0.18 * env * d, -0.06 * env * d);
    addHeroBoneRot(bones.armR, -0.14 * env, -0.16 * env * d, 0.18 * env * d);
  } else if (st.body === 'charge') {
    addHeroBoneRot(bones.spine, 0.22 * env, -0.24 * env, 0);
    addHeroBoneRot(bones.head, -0.14 * env, 0.20 * env, 0);
    addHeroBoneRot(bones.armR, -0.20 * env, -0.26 * env, -0.12 * env);
  } else if (st.body === 'brake') {
    addHeroBoneRot(bones.spine, 0.16 * env, 0.08 * env * d, -0.05 * env * d);
    addHeroBoneRot(bones.head, -0.10 * env, -0.06 * env * d, 0);
    addHeroBoneRot(bones.armR, 0.14 * env, 0.10 * env * d, 0.08 * env * d);
  }
  return true;
}

export function resolveHeroHitClip(heavy, hero, heroYaw, src) {
  if (!heavy) return 'hit';
  if (!hero || !src || src.x == null || src.z == null) return 'hitFront';
  const dx = src.x - hero.x;
  const dz = src.z - hero.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return 'hitFront';
  const yaw = heroYaw || 0;
  const sv = Math.sin(yaw);
  const cv = Math.cos(yaw);
  const dotFwd = (dx * sv + dz * cv) / len;
  const dotLeft = (dx * cv - dz * sv) / len;
  if (Math.abs(dotLeft) > 0.55 && dotFwd < 0.7) {
    return dotLeft > 0 ? 'hitLeft' : 'hitRight';
  }
  return 'hitFront';
}

export function applyHeroHurtRimFlash(glb, flashT, dur = 0.14) {
  if (!glb) return;
  const active = flashT > 0;
  const strength = active ? Math.max(0, Math.min(1, flashT / Math.max(0.01, dur))) : 0;
  const bm = glb.bodyMeshes;
  if (bm && bm.length) {
    for (let i = 0; i < bm.length; i++) {
      const m = bm[i] && bm[i].material;
      const ud = m && m.userData;
      if (!ud) continue;
      if (ud.uRimAmt) {
        const baseAmt = ud.baseRimAmt != null ? ud.baseRimAmt : 0.11;
        ud.uRimAmt.value = active ? (baseAmt + 2.8 * strength) : baseAmt;
      }
      if (ud.uRimColor && ud.uRimColor.value) {
        if (active) {
          ud.uRimColor.value.setHex(0xff2218);
        } else if (ud.baseRimColor && typeof ud.uRimColor.value.copy === 'function') {
          ud.uRimColor.value.copy(ud.baseRimColor);
        } else {
          ud.uRimColor.value.setRGB(0.78, 0.84, 0.92);
        }
      }
    }
  }
  const om = glb.outlineMeshes;
  if (om && om.length) {
    for (let i = 0; i < om.length; i++) {
      const m = om[i] && om[i].material;
      if (!m || !m.color) continue;
      if (active) {
        m.color.setHex(0xff2218);
      } else if (m.userData && m.userData.baseOutlineColor && typeof m.color.copy === 'function') {
        m.color.copy(m.userData.baseOutlineColor);
      } else {
        m.color.setHex(0x050709);
      }
    }
  }
}
