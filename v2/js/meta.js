import { REQUIRED_EVOLUTIONS } from './modules/upgrades.js';
import { newEnergyState, ensureEnergyState } from './modules/energySystem.js?v=v718';
import { newSeasonPassState, ensureSeasonPass } from './modules/seasonPass.js?v=v718';
import { migrateCurrenciesV634, coinOnlyCost } from './modules/currencyUnify.js?v=v718';
/* 심안 v0.70 — 메타 데이터 (판 밖 성장 · 리텐션 · 별도 치장 코스메틱)
   - SAVE_VERSION = 4 (v3 구 외형·붓·삭제 유물 100% 엽전 자동 환불 마이그레이션)
   - 상점 정예 5축(공력·체력·빈틈·파세·심안) · 무구 8종(+벼림 3단계·먹묵) · 유물 10종(8장 클리어 2칸 · 획고↔만획 배타)
   - 별도 「치장」 코스메틱: 주인공 3D 도포 4종 + 검기 궤적 VFX 4종 (능력치 변화 0, 비-P2W)
   - 리텐션 루프: 오늘의 수련(일일 3종) · 7일 출석 수련표 · 막별 별(★) 누적 상자 · 도감 마일스톤 */

export const SAVE_VERSION = 4;

/* 정예 5축 상점 능력치 정의 */
export const STAT_DEFS = [
  { id: 'atk',   key: 'atkLv',   name: '공력', maxLv: 20, step: 0.06, unlock: 0, unit: '%', desc: '일섬 기본 피해 +6%/레벨 (최대 +120%)' },
  { id: 'hp',    key: 'hpLv',    name: '체력', maxLv: 20, step: 20,   unlock: 0, unit: '',  desc: '최대 체력 +20/레벨 (150 → 550)' },
  { id: 'gap',   key: 'gapLv',   name: '빈틈', maxLv: 10, step: 0.03, unlock: 4, unit: '%', desc: '보스 자세 붕괴·약점 일섬 피해 +3%/레벨 (최대 +30%)' },
  { id: 'poise', key: 'poiseLv', name: '파세', maxLv: 10, step: 0.04, unlock: 5, unit: '%', desc: '보스 강인도(자세) 타격량 +4%/레벨 (최대 +40%)' },
  { id: 'coin',  key: 'coinLv',  name: '재물운', maxLv: 15, step: 0.08, unlock: 3, unit: '%', desc: '전투 엽전 획득 +8%/레벨 (전투 상한 ×2.5)' }
];

/* v427 무구 벼림(1~5단) + 초월 연성(6~10단) 비용 (먹묵 + 엽전) */
export const FORGE_COSTS = [
  { ink: 8,   coins: 200,   steel: 0,  transcend: false },
  { ink: 20,  coins: 500,   steel: 0,  transcend: false },
  { ink: 40,  coins: 1000,  steel: 0,  transcend: false },
  { ink: 65,  coins: 1800,  steel: 0,  transcend: false },
  { ink: 95,  coins: 2800,  steel: 0,  transcend: false },
  { ink: 135, coins: 4500,  steel: 2,  transcend: true  },
  { ink: 185, coins: 7000,  steel: 4,  transcend: true  },
  { ink: 245, coins: 10500, steel: 6,  transcend: true  },
  { ink: 320, coins: 15000, steel: 9,  transcend: true  },
  { ink: 420, coins: 22000, steel: 12, transcend: true  }
];

/* v427 4대 유파 영구 비전서 트리 (4유파 × 3노드 × Lv 0~5 = 60단계 장기 성장) */
export const CODEX_TREE_SCHOOLS = Object.freeze([
  {
    id: 'flash', name: '섬광 비전서', accent: '#5be8d2',
    nodes: [
      { id: 'flash_atk',  name: '섬광 예리', maxLv: 5, step: 0.03,  unit: '%', desc: '일섬 기본 피해 +3%/단' },
      { id: 'flash_crit', name: '극검 통찰', maxLv: 5, step: 0.02,  unit: '%', desc: '실시간 기예 치명타 +2%/단' },
      { id: 'flash_chg',  name: '유성 순환', maxLv: 5, step: 0.04,  unit: '%', desc: '참 게이지 충전 +4%/단' }
    ]
  },
  {
    id: 'flame', name: '화염 비전서', accent: '#ff7042',
    nodes: [
      { id: 'flame_dmg',  name: '업화 강타', maxLv: 5, step: 0.03,  unit: '%', desc: '모든 공격 피해 +3%/단' },
      { id: 'flame_boss', name: '화룡 파갑', maxLv: 5, step: 0.04,  unit: '%', desc: '보스 빈틈·그로기 피해 +4%/단' },
      { id: 'flame_rip',  name: '역린 반격', maxLv: 5, step: 0.05,  unit: '%', desc: '패링 반격 일섬 피해 +5%/단' }
    ]
  },
  {
    id: 'frost', name: '빙결 비전서', accent: '#7ce8ff',
    nodes: [
      { id: 'frost_hp',    name: '만년설 호체', maxLv: 5, step: 18,    unit: '',  desc: '최대 체력 +18/단' },
      { id: 'frost_poise', name: '빙벽 파세',   maxLv: 5, step: 0.04,  unit: '%', desc: '보스 자세(강인도) 타격 +4%/단' },
      { id: 'frost_parry', name: '서리 칼집',   maxLv: 5, step: 0.05,  unit: '%', desc: '패링 충격파 피해 +5%/단' }
    ]
  },
  {
    id: 'shadow', name: '묵영 비전서', accent: '#c28bff',
    nodes: [
      { id: 'shadow_back',  name: '암영 배후', maxLv: 5, step: 0.05, unit: '%', desc: '배후·이중 타격 피해 +5%/단' },
      { id: 'shadow_coin',  name: '흑시장 안목', maxLv: 5, step: 0.05, unit: '%', desc: '전투 엽전 획득 +5%/단' },
      { id: 'shadow_style', name: '무극 기예', maxLv: 5, step: 0.06, unit: '%', desc: '실시간 기예 게이지 획득 +6%/단' }
    ]
  },
  {
    id: 'poison', name: '맹독 비전서', accent: '#58e06c',
    nodes: [
      { id: 'poison_dot',     name: '독니 침투', maxLv: 5, step: 0.06, unit: '%', desc: '지속·중독 피해 +6%/단' },
      { id: 'poison_fin',     name: '부식 혈독', maxLv: 5, step: 0.04, unit: '%', desc: '꺾기·피니시 피해 +4%/단' },
      { id: 'poison_critdmg', name: '만독 역류', maxLv: 5, step: 0.06, unit: '%', desc: '치명타 피해 +6%/단' }
    ]
  }
]);

export const CODEX_ESSENCE_DEFS = Object.freeze({
  flash:  Object.freeze({ id: 'flash',  name: '번개 조각', ico: 'ico_essence_flash.webp',  accent: '#5be8d2', weekday: 1, dayLabel: '월' }),
  flame:  Object.freeze({ id: 'flame',  name: '업화 불씨', ico: 'ico_essence_flame.webp',  accent: '#ff7042', weekday: 2, dayLabel: '화' }),
  frost:  Object.freeze({ id: 'frost',  name: '만년 설편', ico: 'ico_essence_frost.webp',  accent: '#7ce8ff', weekday: 3, dayLabel: '수' }),
  poison: Object.freeze({ id: 'poison', name: '독사 진액', ico: 'ico_essence_poison.webp', accent: '#58e06c', weekday: 4, dayLabel: '목' }),
  shadow: Object.freeze({ id: 'shadow', name: '암영 먹혼', ico: 'ico_essence_shadow.webp', accent: '#c28bff', weekday: 5, dayLabel: '금' })
});

export function codexSchoolOfNode(nodeId) {
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const sc = CODEX_TREE_SCHOOLS[i];
    for (let j = 0; j < sc.nodes.length; j++) if (sc.nodes[j].id === nodeId) return sc;
  }
  return null;
}

export function ensureCodexEssence(save) {
  if (!save || typeof save !== 'object') return { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 };
  if (!save.codexEssence || typeof save.codexEssence !== 'object') {
    save.codexEssence = { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 };
  }
  ['flash', 'flame', 'frost', 'poison', 'shadow'].forEach((k) => {
    if (!Number.isFinite(save.codexEssence[k]) || save.codexEssence[k] < 0) save.codexEssence[k] = 0;
  });
  return save.codexEssence;
}

export function codexNodeDef(nodeId) {
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const ns = CODEX_TREE_SCHOOLS[i].nodes;
    for (let j = 0; j < ns.length; j++) if (ns[j].id === nodeId) return ns[j];
  }
  return null;
}

export function codexNodeLv(save, nodeId) {
  const ct = (save && save.codexTree) || {};
  return Math.max(0, Math.min(5, Number(ct[nodeId] || 0)));
}

const CODEX_ESSENCE_CURVE = [2, 4, 7, 11, 16];
export function codexNodeCost(lv) {
  const n = Math.max(0, Math.floor(Number(lv || 0)));
  if (n >= 5) return null;
  return coinOnlyCost({
    coins: Math.round(300 * Math.pow(2.45, n)),
    ink: Math.round(4 * Math.pow(2.1, n)),
    essence: CODEX_ESSENCE_CURVE[n] || 16
  });
}

export function codexTreeBonuses(save) {
  const lv = (id) => codexNodeLv(save, id);
  const totalLv = CODEX_TREE_SCHOOLS.reduce((acc, sc) => acc + sc.nodes.reduce((s, n) => s + lv(n.id), 0), 0);
  return {
    dmgMul: 1 + (lv('flash_atk') + lv('flame_dmg')) * 0.03,
    critAdd: lv('flash_crit') * 0.02,
    chargeAdd: lv('flash_chg') * 0.04,
    bossGapAdd: lv('flame_boss') * 0.04,
    riposteAdd: lv('flame_rip') * 0.05,
    hpAdd: lv('frost_hp') * 18,
    poiseAdd: lv('frost_poise') * 0.04,
    parryDmgAdd: lv('frost_parry') * 0.05,
    backstabAdd: lv('shadow_back') * 0.05,
    coinAdd: lv('shadow_coin') * 0.05,
    styleAdd: lv('shadow_style') * 0.06,
    poisonDotAdd: lv('poison_dot') * 0.06,
    finisherAdd: lv('poison_fin') * 0.04,
    critDmgAdd: lv('poison_critdmg') * 0.06,
    totalLv
  };
}

/* 무구 8종 (장착 1자루 · 평타 공격력 대신 고유 전투 규칙 + 벼림 3단계로 고유 효과 강화) */
export const SWORDS = [
  { id: 'muk',     name: '묵검',   price: 0,    unlock: 0,  rarity: '기본', desc: '기본 검. 3단+ 꺾기 착지 시 수묵 충격파(3.2m)와 0.3초 경직.', fx: { riposteAdd: 0.15, finisher: 'inkShock' } },
  { id: 'seori',   name: '서릿검', price: 800,  unlock: 4,  rarity: '희귀', desc: '착지 서리권(−40%) · 빙결/둔화 적 일섬 +20%. 3단+ 피니시: 4.2m 서리 폭발.', fx: { frostField: 0.6, iceDurAdd: 0.5, frostBonusMul: 0.20, finisher: 'frostBurst' } },
  { id: 'hwa',     name: '화살검', price: 1200, unlock: 5,  rarity: '희귀', desc: '콤보 불씨 유지 + 피해 +30%. 3단+ 꺾기 피니시: 부채꼴 3발 화염 검기 사출.', fx: { emberSave: 1, emberMul: 0.30, combo10Mul: 0.15, finisher: 'fireFan' } },
  { id: 'maeng',   name: '맹종검', price: 1200, unlock: 6,  rarity: '희귀', desc: '방울 직후 일섬 +25% · 참 피해 +25% · 쿨 −1.5초. 3단+ 피니시: 종성 공명파.', fx: { bellDashMul: 0.25, bellCharge: 3, cleaveCdSub: 1.5, cleaveMul: 0.25, finisher: 'bellWave' } },
  { id: 'cheong',  name: '청풍검', price: 1600, unlock: 8,  rarity: '영웅', desc: '일섬 무적 +0.16초 · 2단+ 꺾기/연쇄 피해 +15% · 일섬 폭 +20%. 3단+ 피니시: 질풍 3발 검기 + 무적 +0.18초.', fx: { dashInvuln: 0.16, chainDmgMul: 0.15, widthMul: 1.20, finisher: 'galeFan' } },
  { id: 'gwi',     name: '귀문검', price: 2000, unlock: 10, rarity: '영웅', desc: '보스 빈틈 피해 +28% · 반격 +25% · 참 +5. 3단+ 꺾기 피니시: 귀문 관통 참격 · 참 +8.', fx: { gapCharge: 5, gapDmgMul: 0.28, riposteAdd: 0.25, finisher: 'gateSlash' } },
  { id: 'thunder', name: '뇌전검', price: 2200, unlock: 11, rarity: '전설', desc: '3단+ 꺾기 강인도 +35% · 연쇄 전격. 3단+ 꺾기 피니시: 천뢰 낙하(강인도 −1.0).', fx: { boltPoiseMul: 0.35, boltChain: 2, finisher: 'skyBolt' } },
  { id: 'breaker', name: '파세검', price: 2600, unlock: 14, rarity: '전설', desc: '회피·반사 강인도 −1.5 · 붕괴 +0.8초. 3단+ 꺾기 피니시: 파세 대지 강타(강인도 −1.3 · 강넉백).', fx: { parryPoiseAdd: 1.5, groggyAdd: 0.8, riposteAdd: 0.35, finisher: 'earthSmash' } }
];

export const SWORD_FINISHERS = Object.freeze({
  inkShock:   { label: '묵파 충격',   kind: 'aoe',  r: 3.2, dmgMul: 0.35, stun: 0.30, col: 0x7ef5d4 },
  frostBurst: { label: '만년설 폭발', kind: 'aoe',  r: 4.2, dmgMul: 0.45, stun: 0.25, freeze: 1.2, col: 0x8ce8ff },
  fireFan:    { label: '업화 삼검기', kind: 'fan',  r: 7.5, dmgMul: 0.42, rays: 3, spread: 0.35, col: 0xff7838 },
  bellWave:   { label: '종성 공명파', kind: 'aoe',  r: 4.6, dmgMul: 0.38, stun: 0.50, charge: 6, col: 0xffe07a },
  galeFan:    { label: '질풍 삼검기', kind: 'fan',  r: 8.5, dmgMul: 0.45, rays: 3, spread: 0.32, invuln: 0.18, col: 0x62f2c8 },
  gateSlash:  { label: '귀문 절단',   kind: 'beam', r: 7.2, dmgMul: 0.58, weakMul: 0.85, charge: 8, col: 0xd088ff },
  skyBolt:    { label: '천뢰 낙하',   kind: 'bolt', r: 6.8, dmgMul: 0.50, poise: 1.0, col: 0x9fd8ff },
  earthSmash: { label: '파세 강타',   kind: 'aoe',  r: 4.5, dmgMul: 0.48, stun: 0.80, poise: 1.3, knock: 1.4, col: 0xff9a3c }
});

export function swordFinisherOf(save) {
  const sw = swordOf(save);
  const key = (sw && sw.fx && sw.fx.finisher) || 'inkShock';
  return Object.assign({ key, swordId: sw ? sw.id : 'muk' }, SWORD_FINISHERS[key] || SWORD_FINISHERS.inkShock);
}

/* 유물 10종 (시작 1칸 · 8장 클리어 시 2칸 해금 · 영구 보유 및 자유 교체 · 획고↔만획 상호 배타) */
export const RELICS = [
  { id: 'oldbell',    name: '묵은 방울',   price: 400,  unlock: 2,  rarity: '희귀', desc: '원 밖 위험 방향 0.5초 조기 표시 + 5콤보 이상 일섬 시 피해 +12%.' },
  { id: 'mirror',     name: '청동 거울',   price: 400,  unlock: 3,  rarity: '희귀', desc: '피격을 1회 완전히 막아내며 45초마다 보호막이 재생됩니다.' },
  { id: 'needle',     name: '안개 바늘',   price: 600,  unlock: 5,  rarity: '희귀', desc: '심안 반경 −6%, 대신 원 안의 모든 일섬 피해 +20%.' },
  { id: 'sheath',     name: '금실 칼집',   price: 650,  unlock: 5,  rarity: '영웅', desc: '모든 보스 패링·간발 회피 판정 창 +0.06초, 성공 시 강인도 추가 −0.8.' },
  { id: 'echo_bell',  name: '여음 청',     price: 750,  unlock: 6,  rarity: '영웅', desc: '반격 일섬 또는 3연쇄 이상 명중 시 주변 3.8m 적에게 40% 공명 피해.' },
  { id: 'blood',      name: '혈월 부적',   price: 750,  unlock: 7,  rarity: '영웅', desc: '체력이 절반 아래일 때 일섬 피해 +25%.' },
  { id: 'tower',      name: '거꾸로 된 탑', price: 850,  unlock: 8,  rarity: '영웅', desc: '보스 강인도 피해 +25% · 그로기 피해 +20% · 봉인 무늬 −1, 대신 받는 피해 +20% (고위험 속공).' },
  { id: 'eye',        name: '세 번째 눈',  price: 900,  unlock: 10, rarity: '영웅', desc: '보스 빈틈 주기 −20% · 그로기 지속 +0.25초 · 빈틈/그로기 피해 +15%.' },
  { id: 'mono_seal',  name: '획고 인장',   price: 1000, unlock: 11, rarity: '전설', mutex: 'multi_seal', desc: '직선(1단) 일섬 연속 명중 시 피해 +10% 중첩 (최대 +30%). 만획 인장과 동시 장착 불가.' },
  { id: 'multi_seal', name: '만획 인장',   price: 1100, unlock: 14, rarity: '전설', mutex: 'mono_seal',  desc: '꺾기(2단+) 또는 단수 전환 일섬 3연속 시 피해 +18% · 일섬 폭 +15% · 콤보 유지 +0.4초. 획고 인장과 동시 장착 불가.' }
];

/* 별도 「치장」 코스메틱 — 주인공 3D 도포 4종 (능력치 변화 0, 순수 비주얼 프리미엄) */
export const COSMETIC_CLOAKS = [
  {
    id: 'ink', name: '묵객의 도포', price: 0, rarity: '기본',
    desc: '깊은 먹빛 무명 도포와 은빛 허리띠. 눈먼 검객의 본래 모습.',
    palette: { keyMul: [0.86, 0.83, 0.76], fillMul: [0.62, 0.68, 0.78], rimHex: 0xffe4ad, rimGain: 1.0, spec: 0.18, badge: ['#1c1a18', '#b9a684'] }
  },
  {
    id: 'snow_sage', name: '설산 백의 검객', price: 1400, rarity: '희귀',
    desc: '눈꽃처럼 맑은 백의 도포와 청옥빛 림광. 설산 폐사찰의 고고한 검선.',
    palette: { keyMul: [1.22, 1.28, 1.36], fillMul: [0.76, 0.94, 1.08], rimHex: 0x9cf0ff, rimGain: 1.55, spec: 0.32, badge: ['#d8e8f2', '#64c6e0'] }
  },
  {
    id: 'crimson_guard', name: '혈월 어영무사', price: 2400, rarity: '영웅',
    desc: '진홍 비단 갑주 도포에 금박 띠와 붉은 아우라가 감도는 호위무사 예복.',
    palette: { keyMul: [1.26, 0.68, 0.62], fillMul: [0.86, 0.44, 0.42], rimHex: 0xff624a, rimGain: 1.75, spec: 0.38, badge: ['#6e1717', '#ff6b4e'] }
  },
  {
    id: 'gilded_eclipse', name: '황금 일식 검제', price: 3800, rarity: '전설',
    desc: '칠흑 비단 위로 눈부신 순금박 테두리가 흐르는 최종 경지의 검제 의복.',
    palette: { keyMul: [1.18, 0.98, 0.58], fillMul: [0.58, 0.50, 0.34], rimHex: 0xffdc72, rimGain: 2.1, spec: 0.48, badge: ['#18130d', '#f5c754'] }
  },
  {
    id: 'celadon_sovereign', name: '고려 청자 검선', price: 80000, rarity: '명품',
    desc: '비취빛 청자 유약 광택과 은사 자수가 흐르는 윤회 명품 도포. (순수 치장 · 스탯 0)',
    palette: { keyMul: [0.78, 1.18, 1.12], fillMul: [0.36, 0.68, 0.64], rimHex: 0x54f0d0, rimGain: 2.0, spec: 0.52, badge: ['#0f2d28', '#54f0d0'] }
  },
  {
    id: 'obsidian_dragon', name: '흑요 용포 검객', price: 220000, rarity: '명품',
    desc: '칠흑 흑요석 비단 위로 적금 용문이 타오르는 대검호의 예복. (순수 치장 · 스탯 0)',
    palette: { keyMul: [0.68, 0.56, 0.86], fillMul: [0.34, 0.24, 0.52], rimHex: 0xc278ff, rimGain: 2.2, spec: 0.56, badge: ['#1a1026', '#c278ff'] }
  },
  {
    id: 'astral_ink_emperor', name: '무극 성진 검제', price: 480000, rarity: '극의',
    desc: '밤하늘 먹빛 속에 금빛 성진과 옥빛 기류가 감도는 최상위 윤회 예복. (순수 치장 · 스탯 0)',
    palette: { keyMul: [1.12, 1.04, 0.74], fillMul: [0.46, 0.56, 0.68], rimHex: 0xffe484, rimGain: 2.4, spec: 0.62, badge: ['#141622', '#ffe484'] }
  }
];

/* 별도 「치장」 코스메틱 — 일섬 검기 궤적 VFX 4종 (능력치 변화 0) */
export const COSMETIC_TRAILS = [
  { id: 'ink',          name: '기본 먹검기',   price: 0,    rarity: '기본', desc: '전통 짙은 먹빛과 한지 잔향이 남는 기본 일섬 궤적.', coreHex: 0xf4e8d2, hotHex: 0xfff8e6, badge: ['#1e1b18', '#e8dcc4'] },
  { id: 'jade_bamboo',  name: '청죽 비취검기', price: 1200, rarity: '희귀', desc: '대숲을 가르는 맑은 청록 비취빛 검기와 옥빛 잔광.', coreHex: 0x62f0bc, hotHex: 0xd8fff0, badge: ['#12382b', '#62f0bc'] },
  { id: 'crimson_moon', name: '혈월 잔광',     price: 2000, rarity: '영웅', desc: '붉은 달빛처럼 타오르는 진홍 검기와 흑적 불티 궤적.', coreHex: 0xff4c3b, hotHex: 0xffd0a6, badge: ['#4a1010', '#ff5442'] },
  { id: 'gold_leaf',       name: '금박 묵선',     price: 3200, rarity: '전설', desc: '먹선 가장자리를 따라 순금박이 흩날리는 최고급 검기.', coreHex: 0xffcf54, hotHex: 0xfff8cf, badge: ['#2b200c', '#ffd666'] },
  { id: 'samsara_lotus',   name: '백련 금박검기', price: 0,    rarity: '윤회', samsaraStage: 32, desc: '1윤회 결전(32장) 돌파 전용 검기. 백련빛 수묵과 순금 잔광.', coreHex: 0xfff0c8, hotHex: 0xffd268, badge: ['#241e14', '#fff0c8'] },
  { id: 'samsara_crimson', name: '혈월 홍련검기', price: 0,    rarity: '윤회', samsaraStage: 48, desc: '2윤회 결전(48장) 돌파 전용 검기. 짙은 혈월 홍련의 궤적.', coreHex: 0xff3b52, hotHex: 0xffc8a2, badge: ['#380c14', '#ff4c64'] },
  { id: 'samsara_abyss',   name: '심연 비취검기', price: 0,    rarity: '윤회', samsaraStage: 64, desc: '3윤회 결전(64장) 돌파 전용 검기. 심연의 옥빛 성광.', coreHex: 0x42ffd4, hotHex: 0xd8fff8, badge: ['#0a2622', '#42ffd4'] },
  { id: 'celadon_wave',      name: '청자 비취파',   price: 60000,  rarity: '명품', desc: '맑은 청자빛 먹물이 파도처럼 번지는 윤회 명품 검기. (순수 치장 · 스탯 0)', coreHex: 0x4ef5d6, hotHex: 0xe6fff9, badge: ['#0c2924', '#4ef5d6'] },
  { id: 'obsidian_lightning',name: '흑요 자전검기', price: 180000, rarity: '명품', desc: '칠흑 뇌전과 자줏빛 번개가 궤적을 가르는 대검호 검기. (순수 치장 · 스탯 0)', coreHex: 0xc070ff, hotHex: 0xf4dcff, badge: ['#1d0e2e', '#c070ff'] },
  { id: 'astral_gold_void',  name: '무극 성진검기', price: 420000, rarity: '극의', desc: '심연의 먹선 끝으로 순금 성진이 흩날리는 최상위 검기. (순수 치장 · 스탯 0)', coreHex: 0xffd864, hotHex: 0xffffff, badge: ['#14141e', '#ffd864'] }
];

/* v3 → v4 자동 환불 정가표 (구 외형 5종 + 구 붓 4종 + 삭제 유물 4종) */
export const LEGACY_REFUND_PRICES = Object.freeze({
  skins:  { hwang: 400, cheong: 450, jaju: 500, baek: 600, nok: 800 },
  brush:  { jin: 200, yeon: 200, hwang: 200, jeok: 200 },
  relics: { jar: 350, brush: 450, lantern: 300, beads: 700 }
});

/* 오늘의 수련 (일일 목표 3종 — 먹묵·엽전 안정 수급처) */
export const DAILY_QUESTS = [
  { id: 'q_slash', name: '일섬 30회 성공',   goal: 30, coins: 500, ink: 0 },
  { id: 'q_poise', name: '보스 자세 붕괴 1회', goal: 1,  coins: 720, ink: 0 },
  { id: 'q_clear', name: '스테이지 1회 클리어', goal: 1,  coins: 630, ink: 0 }
];

/* v434 일일 수련 6종 풀 + 날짜 시드 기반 매일 3종 로테이션 */
export const DAILY_QUEST_POOL = Object.freeze([
  DAILY_QUESTS[0],
  DAILY_QUESTS[1],
  DAILY_QUESTS[2],
  { id: 'q_parry',  name: '패링 4회 성공',       goal: 4, coins: 680, ink: 0 },
  { id: 'q_style',  name: '기예 랭크 「갑」 달성', goal: 1, coins: 700, ink: 0 },
  { id: 'q_cleave', name: '참 필살기 3회 발동',   goal: 3, coins: 590, ink: 0 }
]);

export function dailyQuestsForDate(dateKey) {
  const s = String(dateKey || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  /* 클리어 임무(q_clear) 1개 고정 + 나머지 5종 중 날짜 시드로 2종 로테이션 */
  const rotating = [DAILY_QUEST_POOL[0], DAILY_QUEST_POOL[1], DAILY_QUEST_POOL[3], DAILY_QUEST_POOL[4], DAILY_QUEST_POOL[5]];
  const i1 = h % rotating.length;
  const i2 = (i1 + 1 + ((h >>> 3) % (rotating.length - 1))) % rotating.length;
  return [rotating[i1], rotating[i2], DAILY_QUEST_POOL[2]];
}

/* 7일 출석 수련표 (D7 리텐션 핵심 — 보상은 엽전으로 통일) */
export const ATTENDANCE_REWARDS = [
  { day: 1, label: '엽전 350',          coins: 350, ink: 0  },
  { day: 2, label: '엽전 560',            coins: 560, ink: 0  },
  { day: 3, label: '엽전 950', coins: 950, ink: 0  },
  { day: 4, label: '엽전 840',           coins: 840, ink: 0 },
  { day: 5, label: '엽전 1,460', coins: 1460, ink: 0  },
  { day: 6, label: '엽전 1,260',           coins: 1260, ink: 0 },
  { day: 7, label: '엽전 2,250', coins: 2250, ink: 0 }
];

/* 막별 별(★) 누적 보상 상자 (각 막 4개 스테이지 = 최대 12★) */
export const STAR_CHESTS = [
  { stars: 4,  coins: 720, ink: 0  },
  { stars: 8,  coins: 1390, ink: 0 },
  { stars: 12, coins: 2300, ink: 0 }
];

/* 도감 달성도(%) 마일스톤 보상 */
export const CODEX_MILESTONES = [
  { pct: 25,  coins: 910,  ink: 0  },
  { pct: 50,  coins: 1750,  ink: 0 },
  { pct: 75,  coins: 2780, ink: 0 },
  { pct: 100, coins: 4600, ink: 0 }
];

export const MON_CODE = [
  { id: 'imp', name: '원귀', desc: '백골(뼈 넉백)·창귀(안개 밖 고속)·달걀귀신(1회 회피)·수살귀(흑수 웅덩이)' },
  { id: 'brute', name: '장정 원귀', desc: '불가사리(정면 경감·배후 1.45배) · 장산범(측면 우회 도약)' },
  { id: 'stone', name: '돌덩이 원귀', desc: '장승 — 결계 진동 시 일섬으로 파쇄하면 주변 잡몹 기절' },
  { id: 'elite', name: '정예 원귀', desc: '철갑·혈석·흑무·돌진·분열 특성 + 처치 시 먹묵 +1' },
  { id: 'charger', name: '돌진 원귀', desc: '불가사리 · 삼족오(V자 2연속) · 이무기 권속(심연 옥빛 파동) — 패링 가능' },
  { id: 'thrower', name: '투척 원귀', desc: '처녀귀신(쌍 원혼탄) · 무당 원귀(아군 주홍 혈막 버프)' },
  { id: 'bomber', name: '자폭 원귀', desc: '귀불 — 자폭 직전 패링 성공 시 적 무리로 튕겨 연쇄 폭파' },
  { id: 'clone', name: '분신', desc: '방울이 우는 쪽이 진짜다' }
];

const REQUIRED_PATTERNS = ['charge', 'sweep', 'kiai', 'slam', 'volley', 'clones'];
export const PAT_SLOTS = REQUIRED_PATTERNS.length;
export const EVO_SLOTS = REQUIRED_EVOLUTIONS.length;
export const CODEX_GROUPS = [
  { key: 'mon', label: '귀물', slots: 8 },
  { key: 'boss', label: '보스', slots: 16 },
  { key: 'evo', label: '진화', slots: EVO_SLOTS },
  { key: 'pat', label: '패턴', slots: PAT_SLOTS }
];


/* ---------- 순수 헬퍼 ---------- */
export function ownedOf(save, kind, id) {
  const box = save && save[kind];
  return !!(box && box.owned && box.owned[id]);
}
export function equipOf(save, kind) {
  const box = save && save[kind];
  return (box && box.equipped) || null;
}
export function swordOf(save) {
  const eq = equipOf(save, 'swords') || 'muk';
  for (let i = 0; i < SWORDS.length; i++) if (SWORDS[i].id === eq) return SWORDS[i];
  return SWORDS[0];
}
export function swordForgeLv(save, swordId) {
  const id = swordId || equipOf(save, 'swords') || 'muk';
  return Math.max(0, Math.min(10, Number((save && save.swords && save.swords.forge && save.swords.forge[id]) || 0)));
}
export function swordFx(save) {
  const sw = swordOf(save);
  const base = Object.assign({}, sw.fx || {});
  const flv = swordForgeLv(save, sw.id);
  if (flv <= 0) return base;
  if (sw.id === 'muk') { base.riposteAdd = +((base.riposteAdd || 0.15) + flv * 0.12).toFixed(2); base.inkShockMul = +(1 + flv * 0.20).toFixed(2); }
  if (base.frostField) base.frostField = +(base.frostField + flv * 0.2).toFixed(2);
  if (base.emberSave) { base.emberSave = flv >= 3 ? 2 : 1; base.emberMul = +(base.emberMul + flv * 0.10).toFixed(2); }
  if (base.bellDashMul) { base.bellDashMul = +(base.bellDashMul + flv * 0.08).toFixed(2); base.bellCharge = (base.bellCharge || 3) + flv; if (base.cleaveMul) base.cleaveMul = +(base.cleaveMul + flv * 0.05).toFixed(2); }
  if (base.dashInvuln) { base.dashInvuln = +(base.dashInvuln + flv * 0.05).toFixed(2); if (base.chainDmgMul) base.chainDmgMul = +(base.chainDmgMul + flv * 0.04).toFixed(2); }
  if (base.gapCharge) { base.gapCharge = base.gapCharge + flv * 3; base.gapDmgMul = +((base.gapDmgMul || 0.2) + flv * 0.05).toFixed(2); }
  if (base.boltPoiseMul) { base.boltPoiseMul = +(base.boltPoiseMul + flv * 0.10).toFixed(2); base.boltChain = (base.boltChain || 2) + (flv >= 2 ? 1 : 0); }
  if (base.parryPoiseAdd) { base.parryPoiseAdd = +(base.parryPoiseAdd + flv * 0.4).toFixed(2); base.groggyAdd = +((base.groggyAdd || 0.8) + flv * 0.25).toFixed(2); }
  if (flv >= 6) {
    base.transcendLv = flv - 5;
    base.transcendDmgMul = +(1 + (flv - 5) * 0.06).toFixed(2);
  }
  return base;
}
export function relicSlots(save) {
  const st8 = save && save.stars && Number(save.stars[8] || save.stars['8'] || 0);
  const maxSt = Number((save && save.stage) || 1);
  return (st8 > 0 || maxSt > 8) ? 2 : 1;
}
export function equippedRelics(save) {
  const box = (save && save.relics) || {};
  const slots = relicSlots(save);
  const valid = new Set(RELICS.map((r) => r.id));
  return Array.isArray(box.equipped) ? box.equipped.filter((id) => valid.has(id)).slice(0, slots) : [];
}
export function relicOn(save, id) {
  return equippedRelics(save).indexOf(id) >= 0;
}
export function relicOf(id) {
  for (let i = 0; i < RELICS.length; i++) if (RELICS[i].id === id) return RELICS[i];
  return null;
}
/* v633: 치장 제거 — 세이브에 유료 도포가 장착돼 있어도 항상 기본(ink) 모델로 폴백 */
export function cloakOf(save) {
  void save;
  const eq = 'ink';
  for (let i = 0; i < COSMETIC_CLOAKS.length; i++) if (COSMETIC_CLOAKS[i].id === eq) return COSMETIC_CLOAKS[i];
  return COSMETIC_CLOAKS[0];
}
/* v633: 치장 제거 — 세이브에 유료 검기가 장착돼 있어도 항상 기본 먹검기로 폴백 */
export function trailOf(save) {
  void save;
  const eq = 'ink';
  for (let i = 0; i < COSMETIC_TRAILS.length; i++) if (COSMETIC_TRAILS[i].id === eq) return COSMETIC_TRAILS[i];
  return COSMETIC_TRAILS[0];
}

export function codexCounts(save) {
  const c = (save && save.codex) || {};
  const mon = c.mon ? MON_CODE.filter(m => c.mon[m.id]).length : 0;
  let boss = 0;
  for (let chapter = 1; chapter <= 16; chapter++) if (c.boss?.[chapter]) boss++;
  const evo = c.evo ? REQUIRED_EVOLUTIONS.filter(r => c.evo[r.key]).length : 0;
  const pat = c.pat ? Object.keys(c.pat).filter((k) => c.pat[k] && isBasePat(k)).length : 0;
  return { mon, boss, evo, pat };
}
export function isBasePat(id) {
  return REQUIRED_PATTERNS.includes(id);
}
export function codexTotalPct(save) {
  const n = codexCounts(save);
  const total = 8 + 16 + EVO_SLOTS + PAT_SLOTS;
  const got = Math.min(8, n.mon) + Math.min(16, n.boss) + n.evo + n.pat;
  return Math.round((got / total) * 100);
}
export function codexBonus(save) {
  const n = codexCounts(save);
  let done = 0;
  if (n.mon >= 8) done++;
  if (n.boss >= 12) done++;
  if (n.evo >= EVO_SLOTS) done++;
  if (n.pat >= PAT_SLOTS) done++;
  return Math.min(0.20, done * 0.05);
}

export function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function newSaveMeta() {
  return {
    version: SAVE_VERSION,
    ink: 0,
    steel: 0,
    jade: 0,
    jadeInk: 0,
    yeongok: 0,
    currencyV634: 1,
    gapLv: 0,
    poiseLv: 0,
    swords: { owned: { muk: 1 }, equipped: 'muk', forge: {} },
    relics: { owned: {}, equipped: [], engrave: {} },
    cloaks: { owned: { ink: 1 }, equipped: 'ink' },
    trails: { owned: { ink: 1 }, equipped: 'ink' },
    starChests: {},
    codexClaimed: {},
    codexTree: {},
    bossSeals: {},
    bossRanks: {},
    titles: [],
    equippedTitle: '',
    samsaraRewards: {},
    daily: { date: todayKey(), prog: { q_slash: 0, q_poise: 0, q_clear: 0 }, claimed: {} },
    attend: { days: 0, lastDate: '' },
    energy: newEnergyState(Date.now(), todayKey()),
    seasonPass: newSeasonPassState(),
    codexEssence: { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 },
    dungeonLoadouts: {},
    dungeonSelectedTier: null,
    dailyDungeon: { date: todayKey(), clears: { vault: 0, furnace: 0, archive: 0, trial: 0 } },
    codex: { mon: {}, boss: {}, evo: {}, pat: {} },
    trials: { cleared: {} },
    chalBest: {}
  };
}

/** v3 → v4 자동 환불 마이그레이션: 구 외형·붓·삭제 유물 정가 100% 엽전 환불 */
export function migrateMetaV4(save) {
  if (!save) return 0;
  let refund = 0;
  if (save.skins && save.skins.owned) {
    Object.keys(save.skins.owned).forEach((id) => {
      if (save.skins.owned[id] && LEGACY_REFUND_PRICES.skins[id]) refund += LEGACY_REFUND_PRICES.skins[id];
    });
    delete save.skins;
  }
  if (save.brush && save.brush.owned) {
    Object.keys(save.brush.owned).forEach((id) => {
      if (save.brush.owned[id] && LEGACY_REFUND_PRICES.brush[id]) refund += LEGACY_REFUND_PRICES.brush[id];
    });
    delete save.brush;
  }
  if (save.relics && save.relics.owned) {
    Object.keys(LEGACY_REFUND_PRICES.relics).forEach((id) => {
      if (save.relics.owned[id]) {
        refund += LEGACY_REFUND_PRICES.relics[id];
        delete save.relics.owned[id];
      }
    });
    if (Array.isArray(save.relics.equipped)) {
      save.relics.equipped = save.relics.equipped.filter((id) => !LEGACY_REFUND_PRICES.relics[id]);
    }
  }
  if (refund > 0) save.coins = Math.max(0, Number(save.coins || 0)) + refund;
  if (typeof save.ink !== 'number') save.ink = 0;
  if (typeof save.gapLv !== 'number') save.gapLv = 0;
  if (typeof save.poiseLv !== 'number') save.poiseLv = 0;
  if (!save.swords) save.swords = { owned: { muk: 1 }, equipped: 'muk', forge: {} };
  if (!save.swords.owned) save.swords.owned = { muk: 1 };
  if (save.swords.owned.ban || save.swords.owned.crescent) {
    save.swords.owned.thunder = 1;
    delete save.swords.owned.ban; delete save.swords.owned.crescent;
    if (save.swords.equipped === 'ban' || save.swords.equipped === 'crescent') save.swords.equipped = 'thunder';
  }
  if (save.swords.owned.star) {
    save.swords.owned.breaker = 1;
    delete save.swords.owned.star;
    if (save.swords.equipped === 'star') save.swords.equipped = 'breaker';
  }
  if (!save.swords.forge) save.swords.forge = {};
  if (!save.cloaks) save.cloaks = { owned: { ink: 1 }, equipped: 'ink' };
  if (!save.trails) save.trails = { owned: { ink: 1 }, equipped: 'ink' };
  if (!save.starChests) save.starChests = {};
  if (!save.codexClaimed) save.codexClaimed = {};
  if (!save.codexTree) save.codexTree = {};
  if (!save.bossSeals) save.bossSeals = {};
  if (!save.bossRanks) save.bossRanks = {};
  if (!Array.isArray(save.titles)) save.titles = [];
  if (typeof save.equippedTitle !== 'string') save.equippedTitle = '';
  if (!save.samsaraRewards) save.samsaraRewards = {};
  if (!save.daily) save.daily = { date: todayKey(), prog: { q_slash: 0, q_poise: 0, q_clear: 0 }, claimed: {} };
  if (!save.attend) save.attend = { days: 0, lastDate: '' };
  ensureEnergyState(save, Date.now(), todayKey());
  ensureSeasonPass(save);
  if (!Number.isFinite(save.steel) || save.steel < 0) save.steel = 0;
  if (!Number.isFinite(save.jade) || save.jade < 0) save.jade = 0;
  if (save.relics && !save.relics.engrave) save.relics.engrave = {};
  ensureCodexEssence(save);
  if (!save.dungeonLoadouts || typeof save.dungeonLoadouts !== 'object') save.dungeonLoadouts = {};
  if (!save.dailyDungeon) save.dailyDungeon = { date: todayKey(), clears: { vault: 0, furnace: 0, archive: 0, trial: 0 } };
  if (save.dailyDungeon.clears && save.dailyDungeon.clears.trial == null) save.dailyDungeon.clears.trial = 0;
  migrateCurrenciesV634(save);
  save.version = SAVE_VERSION;
  return refund;
}
