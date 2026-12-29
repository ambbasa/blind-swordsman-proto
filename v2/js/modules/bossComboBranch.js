/* v2/js/modules/bossComboBranch.js — 심안: 묵검 v667 거리 반응형 보스 콤보 브랜칭 · 무기 끝단 섬광 & 궤적 리본 */

const _tipPos = { x: 0, y: 1.75, z: 0 };

function wrapAng(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** 보스 3D 무기 소켓 월드 좌표(또는 전방 폴백)를 Zero-GC로 반환한다. */
export function resolveBossWeaponTip(z, aimA, out) {
  const dst = out || _tipPos;
  const fallbackX = (z ? z.x : 0) + Math.cos(aimA || 0) * 1.55;
  const fallbackZ = (z ? z.z : 0) + Math.sin(aimA || 0) * 1.55;
  dst.x = fallbackX;
  dst.y = 1.75;
  dst.z = fallbackZ;
  const ud = z && z.obj && z.obj.userData;
  const roots = ud && ud.weaponRoots;
  const wRoot = (roots && roots.length > 0 && roots[0]) || (ud && ud.glb && ud.glb.weaponRoot) || null;
  if (wRoot && wRoot.matrixWorld && wRoot.matrixWorld.elements) {
    const e = wRoot.matrixWorld.elements;
    const wx = e[12], wy = e[13], wz = e[14];
    if (Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz)) {
      const dist = Math.hypot(wx - (z.x || 0), wz - (z.z || 0));
      if (dist < 6.5) {
        dst.x = wx;
        dst.y = Math.max(0.6, Math.min(3.8, wy));
        dst.z = wz;
      }
    }
  }
  return dst;
}

/** 보스 근접 패링 창 개시 시 무기 끝단 섬광 + 엇박/파생 오디오 큐를 발동한다. */
export function emitMeleeWeaponGlint(rt, z, m) {
  const tip = resolveBossWeaponTip(z, m.aimA, _tipPos);
  const delayed = m.branchKind === 'delayed_cleave';
  const col = delayed ? 0xffd86b : (m.branchKind === 'spin_sweep' ? 0xff7858 : 0xfff4d4);
  if (rt.audio) {
    if (rt.audio.teleCue) rt.audio.teleCue('parry');
    if (m.isFollowup && rt.audio.bossGlintTick) {
      try { rt.audio.bossGlintTick(); } catch (e) { /* non-fatal */ }
    }
  }
  if (rt.three && rt.three.lights) {
    rt.three.lights.burst(tip.x, tip.y, tip.z, {
      color: col,
      intensity: delayed ? 8.2 : 6.5,
      duration: delayed ? 0.24 : 0.20,
      distance: 11,
    });
  }
  if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnParryClash) {
    rt.three.vfx3d.spawnParryClash(tip.x, tip.z, { isJust: true, scale: delayed ? 1.05 : 0.85 });
  }
  return tip;
}

/** 보스 근접 타격 순간 실제 무기 호(Arc)를 따라 동양 수묵·불꽃 검기 리본을 방출한다. */
export function emitMeleeWeaponSlash(rt, z, m) {
  const v3 = rt && rt.three && rt.three.vfx3d;
  if (!v3 || !v3.spawnSlashRibbon || !z || !m) return false;
  const reach = Math.max(2.0, Math.min(5.2, (m.range || 5.2) * 0.68));
  const ha = Math.max(0.45, Math.min(1.45, m.halfArc || 0.9));
  const a0 = m.aimA - ha * 0.92;
  const a1 = m.aimA + ha * 0.92;
  const flip = m.branchKind === 'delayed_cleave' ? -1 : 1;
  const p0 = { x: z.x + Math.cos(flip > 0 ? a0 : a1) * reach, z: z.z + Math.sin(flip > 0 ? a0 : a1) * reach };
  const p1 = { x: z.x + Math.cos(flip > 0 ? a1 : a0) * reach, z: z.z + Math.sin(flip > 0 ? a1 : a0) * reach };
  const isLunge = m.branchKind === 'lunge_thrust';
  const colorHex = m.branchKind === 'delayed_cleave' ? 0xffd258 : (isLunge ? 0xff8844 : 0xff5a3c);
  const coreHex = m.branchKind === 'delayed_cleave' ? 0xfff8dc : 0xffe4b8;
  v3.spawnSlashRibbon(
    isLunge ? { x: z.x + Math.cos(m.aimA) * 0.8, z: z.z + Math.sin(m.aimA) * 0.8 } : p0,
    isLunge ? { x: z.x + Math.cos(m.aimA) * (reach + 1.1), z: z.z + Math.sin(m.aimA) * (reach + 1.1) } : p1,
    {
      isBoss: true,
      width: m.isFollowup ? 0.95 : 0.72,
      height: isLunge ? 1.15 : 1.05,
      straight: isLunge,
      colorHex,
      coreHex,
      dur: m.isFollowup ? 0.28 : 0.22,
    }
  );
  if (isLunge && rt.clipBound) {
    const np = rt.clipBound({ x: z.x + Math.cos(m.aimA) * 1.05, z: z.z + Math.sin(m.aimA) * 1.05 });
    z.x = np.x;
    z.z = np.z;
    if (z.obj && rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
  }
  return true;
}

/**
 * 거리·각도 반응형 근접 콤보 브랜칭(최대 1회 연쇄, 쿨타임 2.6초).
 * - 근접 정면 유지(<=4.0m, |각도|<=75°): 엇박 반격 베기 (delayed_cleave)
 * - 측면/배후 회피(<=4.6m, |각도|>75°): 회전 배후 견제 (spin_sweep)
 * - 중거리 후방 이탈(4.0~6.8m): 도약 추격 찌르기 (lunge_thrust)
 */
export function selectMeleeComboBranch(z, m, hero, nowT, rng) {
  if (!z || !m || !hero || m.ranged || m.isFollowup) return null;
  if ((z._meleeBranchCdUntil || 0) > (nowT || 0)) return null;
  const phaseBoost = (z.phase3 ? 0.72 : (z.phase2 ? 0.56 : 0.36));
  const roll = typeof rng === 'function' ? rng() : Math.random();
  if (roll > phaseBoost) return null;

  const dx = (hero.x || 0) - (z.x || 0);
  const dz = (hero.z || 0) - (z.z || 0);
  const d = Math.hypot(dx, dz);
  if (d > 6.8) return null;

  const hAng = Math.atan2(dz, dx);
  const rel = Math.abs(wrapAng(hAng - (m.aimA || 0)));
  const baseTell = Math.max(0.42, m.tell || 0.62);
  const baseRange = m.range || 5.4;
  const baseArc = m.halfArc || 0.92;
  const baseDmg = m.dmg || 22;

  if (d <= 4.6 && rel > (75 * Math.PI / 180)) {
    const tell = +(baseTell * 1.04).toFixed(3);
    return {
      branchKind: 'spin_sweep',
      aimA: hAng,
      tell,
      dur: +(tell + 0.34).toFixed(3),
      range: +(baseRange * 1.02).toFixed(2),
      halfArc: +Math.min(Math.PI * 0.78, baseArc * 1.35).toFixed(3),
      dmg: Math.round(baseDmg * 0.95),
      isFollowup: true,
      hit: false,
      _glintFired: false,
    };
  }
  if (d <= 4.0) {
    const tell = +(baseTell * 1.18).toFixed(3);
    return {
      branchKind: 'delayed_cleave',
      aimA: hAng,
      tell,
      dur: +(tell + 0.38).toFixed(3),
      range: +(baseRange * 1.05).toFixed(2),
      halfArc: +Math.min(Math.PI * 0.65, baseArc * 1.08).toFixed(3),
      dmg: Math.round(baseDmg * 1.12),
      isFollowup: true,
      hit: false,
      _glintFired: false,
    };
  }
  const tell = +(baseTell * 0.96).toFixed(3);
  return {
    branchKind: 'lunge_thrust',
    aimA: hAng,
    tell,
    dur: +(tell + 0.36).toFixed(3),
    range: +(baseRange * 1.18).toFixed(2),
    halfArc: +Math.max(0.48, baseArc * 0.72).toFixed(3),
    dmg: Math.round(baseDmg * 1.06),
    isFollowup: true,
    hit: false,
    _glintFired: false,
  };
}

/** 보스 근접 타격 종료 시 거리 반응형 파생타를 시도한다. 성공 시 true 반환. */
export function tryBranchMeleeFollowup(rt, z, m, nowT) {
  const hero = rt && rt.S && rt.S.hero;
  const next = selectMeleeComboBranch(z, m, hero, nowT);
  if (!next) {
    if (m && m.isFollowup) z.openUntil = Math.max(z.openUntil || 0, (nowT || 0) + 0.65);
    return false;
  }
  z._meleeBranchCdUntil = (nowT || 0) + 2.6;
  z.melee = next;
  z.state = 'melee';
  z.stateT = 0;
  z.faceAng = next.aimA;
  z._strikeAnim = next.branchKind === 'delayed_cleave' ? 'heavy' : 'strike';
  if (next.branchKind === 'delayed_cleave') {
    if (z.obj && z.obj.userData) z.obj.userData._cineMotReq = 'delayedHold';
    if (rt && rt.audio && rt.audio.bossSwingWind) { try { rt.audio.bossSwingWind(); } catch (e) { /* non-fatal */ } }
  }
  return true;
}

const _trailCur = { x: 0, y: 1.75, z: 0 };

/** 활성 스윙 구간 동안 3D 무기 끝단 월드 좌표를 추적해 연속 검기 잔상을 남긴다(Zero-GC). */
export function stepBossBladeTrail(rt, z, m) {
  if (!rt || !z || !m || m.ranged || !m._glintFired) return false;
  const v3 = rt.three && rt.three.vfx3d;
  if (!v3 || !v3.spawnSlashRibbon) return false;
  const cur = resolveBossWeaponTip(z, m.aimA, _trailCur);
  if (!m._prevTip) {
    m._prevTip = { x: cur.x, z: cur.z };
    return false;
  }
  const dist = Math.hypot(cur.x - m._prevTip.x, cur.z - m._prevTip.z);
  if (dist < 0.28 || dist > 3.5) {
    if (dist > 3.5) { m._prevTip.x = cur.x; m._prevTip.z = cur.z; }
    return false;
  }
  const delayed = m.branchKind === 'delayed_cleave';
  v3.spawnSlashRibbon(
    { x: m._prevTip.x, z: m._prevTip.z },
    { x: cur.x, z: cur.z },
    {
      isBoss: true,
      width: delayed ? 0.56 : 0.44,
      height: Math.max(0.85, Math.min(2.2, cur.y)),
      straight: true,
      colorHex: delayed ? 0xffd258 : 0xff6240,
      coreHex: delayed ? 0xfff8dc : 0xffe8c8,
      dur: 0.16,
    }
  );
  m._prevTip.x = cur.x;
  m._prevTip.z = cur.z;
  return true;
}

/** 패링 성공 시 영웅과 보스 무기 끝단 교차점에서 백금·옥빛 스파크를 방출한다. */
export function emitParryClashAtBlade(rt, z) {
  const hero = rt && rt.S && rt.S.hero;
  const v3 = rt && rt.three && rt.three.vfx3d;
  if (!hero || !z || !v3) return false;
  const aimA = Math.atan2(hero.z - z.z, hero.x - z.x);
  const tip = resolveBossWeaponTip(z, aimA, _trailCur);
  const mx = (hero.x + tip.x) * 0.5;
  const mz = (hero.z + tip.z) * 0.5;
  if (v3.spawnParryClash) v3.spawnParryClash(mx, mz, { isJust: true, scale: 1.15 });
  if (v3.spawnSparks) v3.spawnSparks(mx, mz, 16, { color: 0x85f5d4, speed: 8.2 });
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(mx, Math.max(1.2, tip.y * 0.85), mz, { color: 0xaef8e8, intensity: 7.5, duration: 0.22, distance: 12 });
  }
  return true;
}
