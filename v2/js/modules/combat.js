/**
 * v2/js/modules/combat.js
 * 심안(SIMAN) v0.70 — 콤보 배수·일섬 피해·공력/빈틈/파세 5축 보너스 순수 계산 모듈.
 */

export function computeAtkBonus(atkLv, cfg = {}) {
  const maxLv = Math.max(20, Number(cfg.maxLv ?? 20));
  const step = Number(cfg.atkStep ?? 0.05);
  const lv = Math.max(0, Math.min(maxLv, Number(atkLv || 0)));
  return lv * step;
}

export function computeGapBonus(gapLv) {
  const lv = Math.max(0, Math.min(10, Number(gapLv || 0)));
  return lv * 0.03;
}

export function computePoiseBonus(poiseLv) {
  const lv = Math.max(0, Math.min(10, Number(poiseLv || 0)));
  return lv * 0.04;
}

export function computeComboMul(combo, cfg = {}) {
  const c = Math.max(0, Number(combo || 0));
  const step = Number(cfg.comboMulStep ?? 0.04);
  const cap = Number(cfg.comboMulCap ?? 15);
  const maxMul = Number(cfg.comboMulMax ?? 1.5);
  return Math.min(maxMul, 1 + step * Math.min(cap, c));
}

export function computeDashDmg({
  baseDashDmg,
  combo = 0,
  atkLv = 0,
  bloodRelicActive = false,
  needleRelicActive = false,
  monoSealStacks = 0,
  cfg = {}
}) {
  const base = Number(baseDashDmg ?? cfg.dashDmg ?? 2.5);
  const blood = bloodRelicActive ? 1.25 : 1;
  const needle = needleRelicActive ? 1.20 : 1;
  const mono = 1 + Math.min(3, Math.max(0, Number(monoSealStacks || 0))) * 0.10;
  return base * computeComboMul(combo, cfg) * (1 + computeAtkBonus(atkLv, cfg)) * blood * needle * mono;
}

/**
 * v526: 조건부 유물·무기 특성 피해 보너스 합연산 버킷 (곱연산 폭증 방지).
 * 각 보너스는 가산율(예: +0.20)로 전달되며, 상한 cap(기본 2.2x)으로 제한한다.
 */
export function computeConditionalDmgMul({
  maengAdd = 0,
  emberAdd = 0,
  multiSealAdd = 0,
  cheongAdd = 0,
  needleAdd = 0,
  bellAdd = 0,
  frostAdd = 0,
  cap = 2.2
} = {}) {
  const sum =
    Math.max(0, Number(maengAdd || 0)) +
    Math.max(0, Number(emberAdd || 0)) +
    Math.max(0, Number(multiSealAdd || 0)) +
    Math.max(0, Number(cheongAdd || 0)) +
    Math.max(0, Number(needleAdd || 0)) +
    Math.max(0, Number(bellAdd || 0)) +
    Math.max(0, Number(frostAdd || 0));
  return Math.min(Math.max(1, Number(cap || 2.2)), 1 + sum);
}

/**
 * v526: 최종 일섬 배수 소프트캡 (softStart 이하 무감쇄, 초과분 점근 감쇄로 hardCap 수렴).
 */
export function applyDashDmgSoftCap(totalMul, softStart = 4.5, hardCap = 6.0) {
  const m = Math.max(0, Number(totalMul || 0));
  if (m <= softStart) return m;
  const span = Math.max(0.1, hardCap - softStart);
  const excess = m - softStart;
  return softStart + span * (excess / (excess + span));
}

export function computeMaxHp({ hpLv = 0, runHp = 0, beadsRelicOn = false, cfg = {} }) {
  const base = Number(cfg.hpBase ?? 14);
  const step = Number(cfg.hpStep ?? 2);
  return Math.max(1, base + Number(hpLv || 0) * step + Number(runHp || 0) - (beadsRelicOn ? 4 : 0));
}
