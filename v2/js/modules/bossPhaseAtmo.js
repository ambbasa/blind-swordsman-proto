/* v2/js/modules/bossPhaseAtmo.js — v631 B6: 보스 국면별 안개 밀도·키 라이트 점진 변화.
   1국면 기준값을 기억해 두고 2·3국면에서 목표값으로 천천히 보간한다.
   모바일 OLED 시인성(v627)을 위해 변화 폭은 작게 제한한다. */
export const PHASE_ATMO = Object.freeze({
  fogMul: Object.freeze([1.0, 1.16, 1.30]),
  fogCap: 0.0165,
  moonMul: Object.freeze([1.0, 0.95, 0.90]),
  moonTint: Object.freeze([null, 0xffc9a8, 0xffa58c]),
  moonTintAmt: Object.freeze([0, 0.16, 0.28]),
  tau: 1.4
});

export function stepBossPhaseAtmo(three, S, dt, THREE) {
  if (!three || !three.scene) return null;
  const fog = three.scene.fog;
  const moon = three.moon;
  const boss = S && S.playing && S.boss && S.boss.alive ? S.boss : null;
  const st = three._phaseAtmo || (three._phaseAtmo = { baseFog: null, baseMoonInt: null, baseMoonCol: null, fog: null, moonInt: null, tint: 0, phase: 1 });
  if (!boss) {
    if (st.phase !== 1 || st.tint > 0.001) {
      if (fog && st.baseFog != null) fog.density = st.baseFog;
      if (moon && st.baseMoonInt != null) moon.intensity = st.baseMoonInt;
      if (moon && st.baseMoonCol && moon.color) moon.color.copy(st.baseMoonCol);
    }
    st.baseFog = null; st.baseMoonInt = null; st.baseMoonCol = null; st.phase = 1; st.tint = 0;
    return null;
  }
  if (st.baseFog == null && fog && 'density' in fog) st.baseFog = fog.density;
  if (moon && st.baseMoonInt == null) {
    st.baseMoonInt = moon.intensity;
    if (moon.color) st.baseMoonCol = moon.color.clone();
  }
  const phase = Math.max(1, Math.min(3, boss.phase || (boss.phase3 ? 3 : (boss.phase2 ? 2 : 1))));
  st.phase = phase;
  const k = 1 - Math.exp(-Math.max(0, dt || 0) / PHASE_ATMO.tau);
  if (fog && st.baseFog != null) {
    const target = Math.min(PHASE_ATMO.fogCap, st.baseFog * PHASE_ATMO.fogMul[phase - 1]);
    fog.density += (target - fog.density) * k;
  }
  if (moon) {
    const tInt = st.baseMoonInt * PHASE_ATMO.moonMul[phase - 1];
    moon.intensity += (tInt - moon.intensity) * k;
    const tintHex = PHASE_ATMO.moonTint[phase - 1];
    if (moon.color && st.baseMoonCol) {
      moon.color.copy(st.baseMoonCol);
      if (tintHex != null && THREE && THREE.Color) {
        st._tintCol = st._tintCol || new THREE.Color();
        st._tintCol.setHex(tintHex);
        moon.color.lerp(st._tintCol, PHASE_ATMO.moonTintAmt[phase - 1]);
      }
    }
  }
  return { phase: phase, fog: fog ? fog.density : null, moon: moon ? moon.intensity : null };
}
