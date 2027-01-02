/* v2/js/modules/heroHitFeedback.js — Directional hit clip resolver & hurt rim flash */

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
