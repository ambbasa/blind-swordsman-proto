/**
 * v2/js/modules/bossCatalog.js
 * 심안(SIMAN) v0.49 — 보스 패턴 도감(기본 9칸 + 막 보스 전용 3칸) 메타데이터 모듈.
 * (v0.49: 도감 공략 문구 오탈자 6건 교정 반영)
 */

export const PAT_CODE = Object.freeze([
  { slot: 1, id: 'charge', name: '돌진', desc: '예고 뒤 곧장 닿는 돌진', guides: ['붉은 선이 뻗으면 일섬으로 비켜서세요.', '스치기만 해도 간발 — 기세가 한 칸 깎입니다.'] },
  { slot: 2, id: 'kiai', name: '기모으기', desc: '금빛 칸에 맞춰 탭하면 받아치는 기합', guides: ['게이지 끝의 금빛 칸에서 탭하세요.', '이른 탭은 관대한 편 — 두 번째부터는 실패합니다.'] },
  { slot: 3, id: 'slam', name: '내려찍기', desc: '붉은 원 안에 내리꽂는 일격', guides: ['원 밖으로 일섬하세요.', '뒤가 빈틈 — 내려찍은 보스를 베면 두 칸입니다.'] },
  { slot: 4, id: 'volley', name: '부적 탄막', desc: '부적을 펼쳐 던지는 탄막', guides: ['사이로 일섬해 빠져나가세요.', '금빛 부적은 탭으로 되받으면 보스에게 돌아갑니다.'] },
  { slot: 5, id: 'chant', name: '영창', desc: '혼령 셋을 부르는 영창', guides: ['보스 주위 영창 혼령을 순서대로 일섬하세요.', '둘 이상 끊으면 피해가 1로 줄어듭니다.'] },
  { slot: 6, id: 'clones', name: '분신', desc: '가짜 몸을 펼치는 분신', guides: ['방울이 우는 쪽이 진짜입니다.', '가짜를 베면 반격을 받습니다.'] },
  { slot: 7, id: 'veil', name: '은신', desc: '안개에 몸을 감추고 옮기는 술', guides: ['방울 소리가 나는 쪽으로 획을 그으세요.', '가까이에서는 은신 전에 반격 기회가 있습니다.'] },
  { slot: 8, id: 'shrink', name: '결계 조임', desc: '결계를 좁히는 부적 기둥', guides: ['부적 기둥을 모두 베세요.', '못 끊으면 결계가 조여 쓰러집니다.'] },
  { slot: 9, id: 'seal', name: '봉인', desc: '무릎 꿇은 보스를 베어 닫는 마무리', guides: ['무릎 꿇은 보스를 향해 일섬해 봉인을 마무리하세요.', '봉인 직전에는 기물보다 보스 본체를 노리세요.'] },
  { slot: 10, id: 'clash', name: '합 겨루기(8장)', desc: '칼이 맞부딪힌 순간 받아치는 3합', guides: ['1.2초 안에 보스를 향해 빠르게 일섬하세요.', '받아내면 보스가 밀리고 기세가 깎입니다.'] },
  { slot: 11, id: 'mimic', name: '흉내(8장)', desc: '방금 그은 궤적을 그대로 따라오는 돌진', guides: ['그 선과 직각으로 일섬하세요.', '궤적은 빛나지 않는 붉은 선으로 보입니다.'] },
  { slot: 12, id: 'shuffle', name: '위치 뒤섞기(12장)', desc: '2초마다 자리가 바뀌는 혼령', guides: ['금빛 테두리가 뜬 0.4초 안에 일섬하면 고정됩니다.', '고정하면 남은 혼령을 차분하게 벨 수 있습니다.'] },
  { slot: 13, id: 'donut', name: '도넛 결계', desc: '안과 밖을 번갈아 가르는 이단 결계', guides: ['청록 안전 구역 혼령으로 일섬하세요.', '첫 폭발 뒤 안팎이 반전되니 연속 이동에 대비하세요.'] },
  { slot: 14, id: 'soak', name: '결계 기둥', desc: '폭주하기 전에 몸으로 막아야 하는 호박빛 기둥', guides: ['빛기둥 중앙의 전용 혼령으로 일섬해 흡수하세요.', '흡수 성공 시 참 게이지와 보스 자세에 큰 타격을 줍니다.'] },
  { slot: 15, id: 'rhythm', name: '삼연격', desc: '박자에 맞춰 세 번 받아쳐야 하는 연격', guides: ['옥빛 수축 링이 안쪽 원에 닿는 순간 화면을 탭하세요.', '3연속 완벽 막기 시 보스가 즉시 자세 붕괴에 빠집니다.'] },
  { slot: 16, id: 'tether', name: '혈사슬 결속', desc: '보스 쪽으로 끌어당기는 붉은 사슬', guides: ['외곽 탈출 혼령으로 일섬해 7.5m 이상 떨어지세요.', '사슬을 끊으면 보스가 경직되며 빈틈이 열립니다.'] },
  { slot: 17, id: 'gaze', name: '붉은 시선', desc: '전방 시선 안을 석화·타격하는 저주', guides: ['보스 등 뒤 전용 혼령으로 일섬해 배후로 돌아가세요.', '배후 회피에 성공하면 보스의 빈틈이 크게 열립니다.'] },
  { slot: 18, id: 'pizza', name: '부채꼴 절단', desc: '여섯 조각이 번갈아 갈라지는 공간 참격', guides: ['청록 안전 칸에 뜬 혼령으로 일섬하세요.', '첫 절단 직후 위험 칸이 교차하니 한 번 더 이동하세요.'] },
  { slot: 19, id: 'sweep', name: '전방 횡파', desc: '전방 120도를 넓게 쓸어내는 강타와 파동', guides: ['전방 부채꼴 예고가 뜨면 보스 등 뒤로 일섬하세요.', '2국면부터는 파동이 뻗어 나오니 사선으로 벗어나세요.'] }
]);

export const PAT_SHORT_HINT = Object.freeze({
  charge: '돌진 — 붉은 선 밖으로 일섬!',
  kiai: '기모으기 — 금빛 칸 맞춰 탭!',
  slam: '내려찍기 — 붉은 원 밖으로!',
  volley: '부적 탄막 — 금빛 부적 탭 반사!',
  chant: '영창 — 뜬 무늬 순서대로!',
  clones: '분신 — 방울 우는 진짜를 베라!',
  veil: '은신 — 방울 소리 쪽으로 일섬!',
  shrink: '결계 조임 — 부적 기둥 파괴!',
  seal: '봉인 — 무릎 꿇은 보스를 일섬으로 마무리!',
  clash: '합 겨루기 — 뜬 무늬 즉시 긋기!',
  mimic: '흉내 — 내 궤적과 직각 회피!',
  shuffle: '뒤섞기 — 금빛 테두리 때 고정!',
  donut: '도넛 결계 — 청록 안전지대 일섬!',
  soak: '결계 기둥 — 빛기둥 중앙 흡수!',
  rhythm: '삼연격 — 옥빛 링 맞춰 3연 탭!',
  tether: '혈사슬 — 외곽으로 일섬 탈출!',
  gaze: '붉은 시선 — 보스 등 뒤로!',
  pizza: '부채꼴 — 청록 안전 칸 이동!',
  sweep: '전방 횡파 — 보스 등 뒤로!'
});

export function getPatternMeta(id) {
  for (let i = 0; i < PAT_CODE.length; i++) if (PAT_CODE[i].id === id) return PAT_CODE[i];
  return null;
}

export function getPatternHint(id) {
  return PAT_SHORT_HINT[id] || '';
}

const PAT_GIMMICK_ICON = Object.freeze({
  charge: 'gimmick_los_stele',
  slam: 'gimmick_bloodstone',
  sweep: 'gimmick_bloodstone',
  kiai: 'gimmick_thunder_stake',
  rhythm: 'gimmick_thunder_stake',
  clash: 'gimmick_thunder_stake',
  volley: 'gimmick_soul_orb',
  chant: 'gimmick_soul_orb',
  clones: 'gimmick_soul_orb',
  veil: 'gimmick_soul_orb',
  shuffle: 'gimmick_soul_orb',
  shrink: 'gimmick_seal_crystal',
  seal: 'gimmick_seal_crystal',
  donut: 'gimmick_seal_crystal',
  pizza: 'gimmick_seal_crystal',
  soak: 'gimmick_soak_altar',
  tether: 'gimmick_bloodstone',
  gaze: 'gimmick_los_stele',
  mimic: 'gimmick_los_stele'
});

export function patternGimmickIconOf(id) {
  return PAT_GIMMICK_ICON[id] || 'gimmick_seal_crystal';
}
