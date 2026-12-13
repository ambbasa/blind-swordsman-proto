/* v2/js/modules/economyConfig.js
 * 심안: 묵검 — 원격 조정 가능 경제 밸브(Economy Valve) SSOT
 * 서버/JSON 오버라이드 적용 시 코드 재배포 없이 수급 상한·배율을 조정할 수 있는 순수 설정 모듈.
 */

export const DEFAULT_ECONOMY_VALVES = Object.freeze({
  version: 'bm1-v1',
  energyMax: 60,
  energyPassMaxBonus: 30,
  energyRegenMin: 12,
  inkShopDailyCap: 20,
  inkShopBatchCoins: 350,
  inkShopBatchGain: 5,
  samsaraSmeltDailyCap: 10,
  samsaraSmeltInkDailyCap: 5,
  trialFeaturedBonus: 0.25,
  passXpPerClear: 25,
  passXpPerDungeon: 30,
  passXpPerQuest: 40
});

let _activeValves = Object.assign({}, DEFAULT_ECONOMY_VALVES);

export function getEconomyValves() {
  return _activeValves;
}

/**
 * 외부 JSON 원격 밸브 오버라이드 적용 (허용된 숫자 키만 안전하게 반영).
 */
export function applyEconomyValveOverrides(overrides) {
  if (!overrides || typeof overrides !== 'object') return _activeValves;
  const next = Object.assign({}, _activeValves);
  Object.keys(DEFAULT_ECONOMY_VALVES).forEach((k) => {
    if (k === 'version') {
      if (typeof overrides[k] === 'string' && overrides[k].trim()) next[k] = overrides[k].trim();
      return;
    }
    const v = Number(overrides[k]);
    if (Number.isFinite(v) && v >= 0) next[k] = v;
  });
  _activeValves = next;
  return _activeValves;
}

export function resetEconomyValves() {
  _activeValves = Object.assign({}, DEFAULT_ECONOMY_VALVES);
  return _activeValves;
}
