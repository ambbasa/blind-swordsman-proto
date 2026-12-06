/**
 * v2/js/modules/upgrades.js
 * 심안(SIMAN) v0.49 — 난이도 모드, 도전 모드, 판 안 강화 카드(17종), 진화 레시피(10종) 데이터 모듈.
 */

export const MODES = Object.freeze({
  train: { id: 'train', name: '수련', tag: '천천히 익힌다', tele: 1.5, dmg: 0.5, spd: 0.85, bossShapes: -2, starCap: 2, coin: 0.7, gold: false },
  jeongseok: { id: 'jeongseok', name: '정석', tag: '기본 난이도', tele: 1.0, dmg: 1.0, spd: 1.0, bossShapes: 0, starCap: 3, coin: 1.0, gold: false },
  gosu: { id: 'gosu', name: '고수', tag: '금별', tele: 0.85, dmg: 1.5, spd: 1.1, bossShapes: 2, starCap: 3, coin: 1.4, gold: true }
});

export const MODE_ORDER = Object.freeze(['train', 'jeongseok', 'gosu']);

export const MODE_NOTE = Object.freeze({
  train: '예고 ×1.5 · 받는 피해 ×0.5 · 별 2개까지 · 엽전 ×0.7',
  jeongseok: '예고 ×1 · 받는 피해 ×1 · 별 3개 · 엽전 ×1',
  gosu: '예고 ×0.85 · 받는 피해 ×1.5 · 금별 · 엽전 ×1.4'
});

export function modeOf(id) {
  return MODES[id] || MODES.jeongseok;
}

export const CHALLENGES = Object.freeze([
  { id: 'endless', name: '무한 심연', unlock: 8, desc: '끝없는 웨이브 · 3분마다 보스 · 최고 기록' },
  { id: 'bossrush', name: '보스 러시', unlock: 12, desc: '열두 보스 연속 · 체력 이어짐 · 보스 사이 카드 1장' },
  { id: 'trial', name: '무늬 시련', unlock: 4, desc: '장마다 쓸 수 있는 무늬 1~2종만' }
]);

export function challengeOf(id) {
  for (let i = 0; i < CHALLENGES.length; i++) if (CHALLENGES[i].id === id) return CHALLENGES[i];
  return null;
}

export const RUN_UPGRADES = Object.freeze([
  { id: 'dmg', name: '일섬 위력', desc: '일섬이 더 큰 상처를 남깁니다.', maxLv: 8, steps: [10, 8, 6, 5, 4, 4, 4, 4] },
  { id: 'width', name: '경로 폭', desc: '베기 선이 넓어져 더 많은 것을 스칩니다.', maxLv: 6 },
  { id: 'dash', name: '일섬 횟수', desc: '직각(ㄱ·ㄴ)처럼 뚜렷하게 꺾을 때마다 연쇄 일섬 횟수가 +1 늘어납니다 (최대 5연쇄).', maxLv: 4 },
  { id: 'ring', name: '심안 반경', desc: '심안 시야와 일섬 최대 사거리가 함께 넓어집니다. (Lv3 최대)', maxLv: 3 },
  { id: 'charge', name: '참 게이지', desc: '참 게이지가 더 빨리 차오릅니다.', maxLv: 5 },
  { id: 'heal', name: '체력 회복', desc: '체력 30% 회복, 이번 판 최대 체력 +30(최대 체력은 3번까지).', maxLv: 99 },
  { id: 'perfect', name: '정확한 획', desc: '획을 깔끔하게 그릴수록(인식 정확도 기준 이상) 일섬이 더 깊이 듭니다.', maxLv: 3 },
  { id: 'parry', name: '칼집 각성', desc: '칼집 패링이 충격파를 내고 참 게이지를 채웁니다.', maxLv: 3 },
  { id: 'ice', name: '얼음 각인', desc: '얼음 일섬 — 이동과 공격을 멈추고, 화염으로 깨뜨립니다.', maxLv: 3 },
  { id: 'fire', name: '화염 각인', desc: '화염 일섬 — 명중 즉시 추가 피해를 줍니다.', maxLv: 3 },
  { id: 'poison', name: '독 각인', desc: '독 일섬 — 중첩 상한과 독구름이 커집니다.', maxLv: 5 },
  { id: 'ward', name: '호신 결계', desc: '주기적으로 피해를 흡수하는 호신 결계(45/75/110)를 두릅니다.', maxLv: 3 },
  { id: 'bolt', name: '진노의 벼락부적', desc: '4.5초마다 무리 한가운데에 떨어집니다. 예고 0.6초.', maxLv: 5, auto: true },
  { id: 'echo', name: '메아리 칼', desc: '일섬 0.4초 뒤 같은 경로에 잔영이 한 번 더 지나갑니다.', maxLv: 3 },
  { id: 'reson', name: '방울 공명', desc: '혼령이 붙는 순간 그 원귀에게 피해를 줍니다.', maxLv: 3 },
  { id: 'counter', name: '칼집 반격', desc: '완벽 패링 성공 시 가까운 적에게 자동 반격 일섬.', maxLv: 3 },
  { id: 'inkstep', name: '먹 발자국', desc: '착지 시 먹폭발과 2.5초 먹 웅덩이를 남겨 웅덩이 위 적에게 일섬 취약(+35~65%)과 지속 피해를 줍니다.', maxLv: 4 }
]);

export const EVO_RECIPES = Object.freeze([
  { key: 'frostNova', name: '빙결 참격(절대영도)', a: ['ice'], b: 'width', bLv: 2, desc: '일섬 착지 시 반경 4.2m 광역 빙결·피해 + 빙결 적 처치 시 서리 폭발' },
  { key: 'fireTrail', name: '업화 연쇄', a: ['fire'], b: 'dash', bLv: 2, desc: '일섬 착지 화염 폭발 + 베고 지나온 경로에 4초간 불길 장판 생성' },
  { key: 'poisonSpread', name: '만독 쇄도', a: ['poison'], b: 'charge', bLv: 2, desc: '독 구름 범위 확대 + 독에 걸린 적 처치 시 주변 연쇄 독폭발·전염' },
  { key: 'iceCleave', name: '빙참', a: ['ice'], b: 'charge', bLv: 2, desc: '참(필살기)에 맞고 살아남은 주변 적을 2.5초간 광역 빙결' },
  { key: 'myriadBell', name: '만종', a: [], b: 'dash', bLv: 2, bell: true, desc: '방울 공명 지속시간 대폭 연장' },
  { key: 'manryun', name: '만륜', a: ['ward'], aLv: 3, b: 'ring', bLv: 3, desc: '호신 결계 보호막 +35 증가 및 재사용 대기시간 18% 단축' },
  { key: 'noebing', name: '뇌빙', a: ['bolt'], aLv: 3, b: 'ice', bLv: 1, desc: '진노의 벼락부적 적중 시 일반 적 1.5초 빙결 · 보스 오한 부여' },
  { key: 'cheonjong', name: '천종', a: ['reson'], aLv: 3, b: 'dash', bLv: 2, desc: '방울 공명 피해 및 연쇄 반향 강화' },
  { key: 'gwigeom', name: '귀검', a: ['counter'], aLv: 2, b: 'parry', bLv: 2, desc: '보스 공격 패링 시 일섬 85% 추가 절단 피해 + 보스 강인도 -1.0' },
  { key: 'steam', name: '증기 폭발', a: ['ice'], aLv: 1, b: 'fire', bLv: 1, desc: '빙결된 적을 화염으로 깨뜨릴 때 반경 2m 주변 적에게 증기 추가 피해' }
]);
export function evoDescOf(key) {
  for (let i = 0; i < EVO_RECIPES.length; i++) if (EVO_RECIPES[i].key === key) return EVO_RECIPES[i].desc || '';
  return '';
}

export const ARCHIVED_EVOLUTIONS = EVO_RECIPES.filter(r => ['cheonjong', 'myriadBell'].includes(r.key));
export const REQUIRED_EVOLUTIONS = EVO_RECIPES.filter(r => !ARCHIVED_EVOLUTIONS.includes(r));
