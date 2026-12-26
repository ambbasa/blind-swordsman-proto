/**
 * v2/js/modules/stages.js
 * 심안(SIMAN) v2.06 — 4막 16장 수제작 캠페인(1분55초~3분30초 페이싱) + 17장~∞ 시드 기반 무한 챕터 생성기.
 *
 * Node.js 단위 테스트에서 Three.js 없이도 로드·검증할 수 있도록 순수 JS 데이터로 분리했습니다.
 */

export const MAX_STAGE = 999;

/* v2.07: 3종 아레나 지형 변주 (막 내 1·4장=개방 광장, 2장=좁은 회랑, 3장=저주 제단) */
export const ARENA_LAYOUTS = Object.freeze({
  open: Object.freeze({
    kind: 'open',
    name: '개방 광장',
    desc: '사방 포위 대응 · 3~5꺾기 광역 일섬',
    r: 24.5,
    wardBonus: 0,
    grazePts: 180
  }),
  corridor: Object.freeze({
    kind: 'corridor',
    name: '좁은 회랑',
    desc: '좌우 폭 제한 · 직선 관통 & 지그재그 일섬 특화',
    halfW: 9.2,
    halfL: 22.8,
    wardBonus: 0,
    grazePts: 180
  }),
  altar: Object.freeze({
    kind: 'altar',
    name: '저주 제단',
    desc: '대칭 금지 기물 배치 · 정교한 꺾기 스침(+260) 시험장',
    r: 21.5,
    wardBonus: 2,
    grazePts: 260
  })
});

export function arenaLayoutOf(stageOrId) {
  if (stageOrId && typeof stageOrId === 'object' && stageOrId.arenaLayout) return stageOrId.arenaLayout;
  const id = Math.max(1, (typeof stageOrId === 'object' ? (stageOrId && stageOrId.id) : stageOrId) | 0);
  /* v2.32 이름·테마 기반 지형 레이아웃: 회랑(2 성문 · 11 성채 · 13 회랑), 제단(9 혈석 제단 · 15 검은 누각), 나머지(강·숲·결전) 개방 광장 */
  const baseId = ((id - 1) % 16) + 1;
  /* v343: 직사각형 회랑 벽 제한(2 성문 · 11 혈월 성채 · 13 무간의 회랑) 제거 — 전 구간 개방형 전투 공간 */
  if (baseId === 9 || baseId === 15) return ARENA_LAYOUTS.altar;
  return ARENA_LAYOUTS.open;
}

export const ACT_NAMES = Object.freeze({
  1: '폐허의 도성',
  2: '안개 산사',
  3: '혈월의 나락',
  4: '무간의 심연'
});

/* v2.06: 17장(제5막) 이상 무한 챕터에 부여되는 특수 규칙 변형자 */
export const STAGE_MODIFIERS = Object.freeze([
  Object.freeze({
    id: 'thick_fog',
    name: '짙은 흑무',
    desc: '심안 반경 -14% · 엽전 보상 +30%',
    ringMul: 0.86,
    rewardMul: 1.30
  }),
  Object.freeze({
    id: 'swift_horde',
    name: '광폭 행군',
    desc: '귀물 이동속도 +15% · 엽전 보상 +25%',
    speedMul: 1.15,
    rewardMul: 1.25
  }),
  Object.freeze({
    id: 'elite_surge',
    name: '정예 출몰',
    desc: '중간 정예 +1회 추가(부적 상자 기회↑) · 보상 +20%',
    extraElite: true,
    rewardMul: 1.20
  }),
  Object.freeze({
    id: 'cursed_altar',
    name: '저주 밀집',
    desc: '저주 기물 출현 증가 · 스침 보너스 강화 · 보상 +25%',
    wardBonus: 2,
    rewardMul: 1.25
  }),
  Object.freeze({
    id: 'dense_wave',
    name: '밀집 포위',
    desc: '포위 웨이브 물량 +20% · 엽전 보상 +30%',
    waveMul: 1.20,
    rewardMul: 1.30
  })
]);

/* v1.76: 4막 도입·전환 3줄 수묵 서사 나레이션 */
export const ACT_NARRATIVE = Object.freeze({
  1: Object.freeze([
    '흑월의 밤, 두 눈의 빛을 바쳐 결계를 붙잡은 검객이 묵검을 든다.',
    '먹안개 너머 원념의 결을 읽는 심안으로 폐허의 도성을 가른다.',
    '첫 번째 봉인을 깨뜨린 도깨비 대장을 베어 진실의 실마리를 찾아라.'
  ]),
  2: Object.freeze([
    '도깨비 대장의 유언을 따라 안개 낀 설산 사찰로 향한다.',
    '천 년 전 이무기의 은혜를 갚으려는 아홉 꼬리가 산문을 환술로 가렸다.',
    '눈을 감고도 속지 않는 연쇄 일섬으로 구미호의 환혹을 끊어내라.'
  ]),
  3: Object.freeze([
    '이승과 저승의 경계가 무너지며 혈월이 뼈의 강 위로 내려앉았다.',
    '흑월의 밤에 이미 끊겼어야 할 목숨—저승사자가 붉은 명부를 펼친다.',
    '명부를 가르는 일섬으로 사자의 심판을 넘어 심연의 문을 열어라.'
  ]),
  4: Object.freeze([
    '나락 너머 무간의 심연, 천 년의 배신과 원념을 품은 옥빛 비늘이 깨어난다.',
    '육신은 먹안개처럼 흩어져 가나, 심안의 검로만큼은 새벽처럼 선명하다.',
    '마지막 연쇄 일섬으로 이무기 용왕을 잠재우고 긴 밤을 끝내라.'
  ])
});

/* v2.26: 4대 보스 등장 · 2국면 반전 · 격파 유언 대사 */
export const BOSS_QUOTES = Object.freeze({
  1: Object.freeze({
    title: '도깨비 대장',
    enter: '「하하! 두 눈 멀어 놓고 묵검을 들었느냐? 뼈째 빻아주마!」',
    phase2: '「꽤 버티는군! 허나 도성의 불길은 아직 시작도 안 했다!」',
    seal: '「크윽… 봉인에 첫 금을 낸 건 내가 아니다… 설산의 아홉 꼬리를 쫓아라…」'
  }),
  2: Object.freeze({
    title: '구미호',
    enter: '「어머, 눈을 감고도 내 아홉 꼬리가 보이니? 설산의 꿈에 잠겨보렴.」',
    phase2: '「천 년 전 나를 살려준 이무기님의 원념을… 네 칼로 막을 순 없어!」',
    seal: '「마음의 눈은 속지 않는구나… 허나 늦었어. 저승사자가 네 이름까지 명부에 적었으니…」'
  }),
  3: Object.freeze({
    title: '저승사자',
    enter: '「흑월의 밤, 두 눈을 바쳤을 때 네 숨은 이미 끊겼다. 이제 거두러 왔다.」',
    phase2: '「죽은 몸으로 어찌 이토록 맑은 검을 쥐느냐! 명부의 질서를 거스르지 마라!」',
    seal: '「명부가… 갈라졌다. 좋다, 네 남은 한 호흡으로 심연의 끝을 닫고 오너라.」'
  }),
  4: Object.freeze({
    title: '이무기 용왕',
    enter: '「천 년을 기다린 승천이다! 나를 배신한 인간들을 위해 또 검을 드느냐!」',
    phase2: '「눈도 목숨도 버려가며 지키려는 것이 고작 이 부서진 세상인가!」',
    seal: '「옥빛 비늘이… 잠든다… 눈을 감고도 새벽을 보는 자여, 긴 밤이 끝나는구나…」'
  })
});

export const MIDBOSS_INTRO_QUOTES = Object.freeze({
  ash_gatekeeper_midboss: '「불탄 저잣거리를 넘으려는 자, 잿더미 아래 묻어주마.」',
  gate_wraith_midboss: '「무너진 성문은 누구도 지나갈 수 없다… 원혼의 쇠사슬을 받아라.」',
  bamboo_wailer_midboss: '「베인 대나무 사이로 울리는 곡소리… 네 숨결도 곧 멎으리라.」',
  bell_pagoda_midboss: '「구름에 잠긴 석탑의 종이 울린다… 안개 속에서 길을 잃어라.」',
  frost_monk_midboss: '「꺼지지 않은 향불 아래, 설산의 업보를 네 검으로 끊을 수 있느냐.」',
  gnarled_treant_midboss: '「잎 진 고목에 맺힌 천 년의 한… 뿌리째 휘감아 삼켜주마.」',
  bloodstone_priest_midboss: '「붉은 돌이 네 피를 원한다… 제단 위 제물이 되어라.」',
  bone_ferryman_midboss: '「마른 강을 건너려거든 목숨을 삯으로 내놓고 타거라.」',
  bloodmoon_archer_midboss: '「혈월 아래 성벽을 넘는 자는 단 한 발의 화살도 피하지 못한다.」',
  abyss_warden_midboss: '「핏빛 안개 회랑의 문턱이다… 칼끝으로 네 자격을 증명해라.」',
  oblivion_oar_midboss: '「검은 물결에 이름마저 띄워 보내라… 돌아갈 길은 없다.」',
  obsidian_general_midboss: '「성채 위 모든 칼날이 너를 겨눈다… 칠흑의 진을 뚫어보아라.」'
});

/* v1.76: 신규 동양 몬스터 15종 막별 생태계 분리 매핑 (전 15종 실전 배치) */
export const ACT_MONSTER_ROSTER = Object.freeze({
  /* v362: 1~4막 각 3종 완전 분리 배치 (중복 0 · 4막 이무기 권속은 imugi_king_boss 축소 재활용) */
  1: Object.freeze({
    imp: 'baekgol_skeleton',
    brute: 'bulgasari_charger',
    charger: 'bulgasari_charger',
    thrower: 'gwibul_bomber',
    bomber: 'gwibul_bomber',
    stone: 'bulgasari_charger',
    elite: 'bulgasari_charger',
    boss: 'dokkaebi_boss'
  }),
  2: Object.freeze({
    imp: 'changgui_zombie',
    brute: 'jangsanbeom',
    charger: 'samjoko',
    thrower: 'samjoko',
    bomber: 'changgui_zombie',
    stone: 'jangsanbeom',
    elite: 'jangsanbeom',
    boss: 'gumiho_boss'
  }),
  3: Object.freeze({
    imp: 'dalgyalgwishin',
    brute: 'mudang_wraith',
    charger: 'dalgyalgwishin',
    thrower: 'cheonyeo_ghost',
    bomber: 'cheonyeo_ghost',
    stone: 'mudang_wraith',
    elite: 'mudang_wraith',
    boss: 'jeoseung_boss'
  }),
  4: Object.freeze({
    imp: 'susal_ghost',
    brute: 'jangseung_stone',
    charger: 'imugi_kin',
    thrower: 'imugi_kin',
    bomber: 'susal_ghost',
    stone: 'jangseung_stone',
    elite: 'imugi_kin',
    boss: 'imugi_king_boss'
  })
});

export function actMonsterPreloadKeys(actNo) {
  const themeAct = actOf(((Math.max(1, actNo | 0) - 1) * 4) + 1);
  const r = ACT_MONSTER_ROSTER[themeAct] || ACT_MONSTER_ROSTER[1];
  const seen = {};
  const out = [];
  Object.keys(r).forEach(function (k) {
    const v = r[k];
    if (v && !seen[v]) { seen[v] = 1; out.push(v); }
  });
  return out;
}

/* v0.49+v1.76: 심안 원 안쪽 한지 수묵화 + 4막 심연 남보라·옥빛 극적 대비 강화 */
export const HANJI_TONE = Object.freeze({
  1: { mix: 0.70, paper: 0xdcc9a4, fog: [32, 26, 20], dens: 0.0095, light: 1.45 },
  2: { mix: 0.66, paper: 0xcfd2c8, fog: [24, 34, 36], dens: 0.0130, light: 1.35 },
  3: { mix: 0.62, paper: 0xd6b49a, fog: [42, 16, 14], dens: 0.0115, light: 1.40 },
  4: { mix: 0.44, paper: 0x8f7ec2, fog: [16, 10, 32], dens: 0.0145, light: 1.32 }
});

/** 스테이지 번호 n의 테마 막 번호 (1~4 순환 — 배경·몬스터 로스터·한지 톤 조회용) */
export function actOf(n) {
  const safe = Math.max(1, (n | 0) || 1);
  return ((Math.ceil(safe / 4) - 1) % 4) + 1;
}

/** 스테이지 번호 n의 실제 누적 막 번호 (1~16장: 1~4막, 17~20장: 5막, ...) */
export function chapterActOf(n) {
  const safe = Math.max(1, (n | 0) || 1);
  return Math.ceil(safe / 4);
}

/** 스테이지 번호 n의 윤회 회차 (1~16장: 0, 17~32장: 1윤회, 33~48장: 2윤회...) */
export function chapterCycleOf(n) {
  const safe = Math.max(1, (n | 0) || 1);
  return Math.floor((safe - 1) / 16);
}

/** 누적 막 번호의 표시 이름 (1~4막은 고유 이름, 5막 이상은 윤회 회차 + 테마 이름) */
export function actNameOf(actNo) {
  const a = Math.max(1, (actNo | 0) || 1);
  const themeAct = ((a - 1) % 4) + 1;
  const baseName = ACT_NAMES[themeAct] || ACT_NAMES[1];
  if (a <= 4) return baseName;
  const cycle = Math.floor((a - 1) / 4);
  return cycle + '윤회 · ' + baseName;
}

/** 초 단위 스테이지 시간을 'M:SS' 또는 'N분 M초'로 포맷 */
export function formatStageTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ':' + String(r).padStart(2, '0');
}

/* v528: 1분55초~3분40초(115~220초) 페이싱 웨이브 생성 헬퍼 */
function buildWaves(times, baseN, mixStages, eliteAfterIdx) {
  const FORMS = ['circle', 'pincer', 'rows'];
  return times.map(function (t, i) {
    const mIdx = Math.min(mixStages.length - 1, Math.floor((i * mixStages.length) / Math.max(1, times.length)));
    const w = {
      t: t,
      n: Math.round(baseN + i * 5),
      mix: Object.assign({}, mixStages[mIdx]),
      r: [9 + (i >= 2 ? 0.5 : 0), 11.5 + Math.min(3, i * 0.5)],
      form: FORMS[i % FORMS.length]
    };
    if (i >= eliteAfterIdx) w.elite = 1;
    return w;
  });
}

export const STAGES = [
  /* ---------- 제1막 「폐허의 도성」 (입문 온보딩: 1분55초 → 3분) ---------- */
  {
    id: 1, act: 1, name: '잿빛 장터', sub: '불탄 기와집, 첫 번째 일섬', map: 'map1', tag: '쾌속 토벌', role: '쾌속 토벌',
    goal: '원하는 방향으로 자유롭게 그어 귀물을 베고, 1분 15초에 나타나는 보스를 처치하세요.',
    tip: '제자리에서 짧게 콕 누르면 칼집으로 받아치는 패링이 됩니다.',
    time: 115, eliteAt: 38, elites: [38], bossAt: 75, bossShapes: 3, bossFreezeTimer: true,
    shapes: ['hline'], spiritCap: 1,
    terrain: { kind: 'none', visual: 'none', name: '', line: '' },
    opening: { n: 7, ring: [0.42, 0.70], brute: 0 },
    mix: [[0, { imp: 1 }], [26, { imp: 0.8, brute: 0.2 }], [51, { imp: 0.68, brute: 0.32 }]],
    waves: buildWaves([15, 40, 63], 20, [{ imp: 0.9, brute: 0.1 }, { imp: 0.78, brute: 0.22 }], 2),
    spawn: { ms: 700, max: 28, earlyMax: 9, earlyMinMs: 1010 },
    boss: { telegraph: 1.35, charge: 16, adds: 0, hazard: 0, patterns: ['ash_rake', 'ash_cinder_dash', 'ash_ember_burst'], phase2: ['ash_brazier_gimmick'], seal: true },
    starCombo: 14, star3: { kind: 'combo' }, bossVisual: { var: 3, scale: 1.04 }, bossName: '재 문지기', bossPortrait: 'portrait_ash_gatekeeper_midboss', bossGlbKey: 'ash_gatekeeper_midboss', bossLine: '불탄 저잣거리를 아직 지키는 자',
    atmo: { clear: 0x1b1a1c, fogCol: [21, 18, 15], fog: 0.020, moon: 22.0, amb: 6.0, hemiI: 6.0, fill: 4.2, hemi: 0x6a6860, ground: 0x1a1612, moonCol: 0xc8c0b0, tint: 'linear-gradient(180deg, rgba(96,112,130,0.12) 0%, rgba(34,44,54,0.18) 100%)' }
  },
  {
    id: 2, act: 1, name: '무너진 성문', sub: '성곽 위에 매달린 원혼', map: 'map2', tag: '정예 사냥', role: '정예 사냥',
    goal: '일섬 횟수를 늘려 직각(ㄱ·ㄴ)으로 뚜렷하게 꺾어 베세요. 중간 정예 2체가 부적 상자를 떨굽니다.',
    tip: '금테를 두른 정예 원귀를 베면 즉시 강화 부적 상자가 떨어집니다.',
    time: 135, eliteAt: 38, elites: [38, 76], bossAt: 95, bossShapes: 4, bossFreezeTimer: true,
    shapes: ['hline', 'vline'], spiritCap: 1,
    terrain: { kind: 'none', visual: 'rubble', name: '', line: '' },
    opening: { n: 6, ring: [0.5, 0.8], brute: 1 },
    mix: [[0, { imp: 0.85, brute: 0.15 }], [27, { imp: 0.66, brute: 0.34 }], [61, { imp: 0.5, brute: 0.32, stone: 0.18 }]],
    waves: buildWaves([19, 43, 68, 87], 24, [{ imp: 0.75, brute: 0.25 }, { imp: 0.6, brute: 0.3, stone: 0.1 }], 2),
    spawn: { ms: 620, max: 34, earlyMax: 10, earlyMinMs: 940 },
    boss: { telegraph: 1.25, charge: 18, adds: 0, hazard: 0, patterns: ['gate_bar_cleave', 'gate_stone_slam', 'gate_wail_wave'], phase2: ['gate_parry_arch'], seal: true },
    starCombo: 20, star3: { kind: 'parry', need: 2, text: '패링 성공 2회' }, bossVisual: { var: 3, scale: 1.06 }, bossName: '성문의 문지기', bossPortrait: 'portrait_gate_wraith_midboss', bossGlbKey: 'gate_wraith_midboss', bossLine: '무너진 성문에 매달려 우는 원혼',
    atmo: { clear: 0x141a26, fogCol: [12, 17, 26], fog: 0.024, moon: 20.0, amb: 5.6, hemiI: 6.6, fill: 4.0, hemi: 0x5c6a8c, ground: 0x11141c, moonCol: 0xa9b8dd, tint: 'linear-gradient(180deg, rgba(44,64,150,0.20) 0%, rgba(8,18,58,0.26) 100%)' }
  },
  {
    id: 3, act: 1, name: '대나무 골', sub: '서낭당 너머로 우는 소리', map: 'map3', tag: '포위 돌파', role: '포위 돌파',
    goal: 'ㄷ·Z로 꺾이는 다단 일섬으로 포위 링을 가르며 1분 55초 보스전까지 버티세요.',
    tip: '게이지가 차면 우측 하단 불꽃을 눌러 주변 귀물을 한꺼번에 베는 참을 해방하세요.',
    time: 160, eliteAt: 42, elites: [42, 90], bossAt: 115, bossShapes: 4, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee'], spiritCap: 2,
    terrain: { kind: 'none', visual: 'bamboo', name: '', line: '' },
    opening: { n: 7, ring: [0.55, 0.85], brute: 1 },
    mix: [[0, { imp: 0.8, brute: 0.2 }], [35, { imp: 0.6, brute: 0.3, stone: 0.1 }], [77, { imp: 0.45, brute: 0.33, stone: 0.22 }]],
    waves: buildWaves([21, 49, 78, 103], 26, [{ imp: 0.7, brute: 0.3 }, { imp: 0.55, brute: 0.3, stone: 0.15 }, { imp: 0.5, brute: 0.32, stone: 0.18 }], 2),
    spawn: { ms: 550, max: 40, earlyMax: 11, earlyMinMs: 860 },
    boss: { telegraph: 1.15, charge: 19, adds: 0, hazard: 1, patterns: ['bamboo_cross_reap', 'bamboo_thorn_ring', 'bamboo_mist_ambush'], phase2: ['bamboo_wailing_culm'], seal: true },
    starCombo: 26, star3: { kind: 'cleave', need: 2, text: '참 필살기 2회 발동' }, bossVisual: { var: 3, scale: 1.08 }, bossName: '대숲의 울음', bossPortrait: 'portrait_bamboo_wailer_midboss', bossGlbKey: 'bamboo_wailer_midboss', bossLine: '베인 대나무 사이에서 우는 것',
    atmo: { clear: 0x121a15, fogCol: [11, 19, 14], fog: 0.026, moon: 18.0, amb: 5.4, hemiI: 6.2, fill: 3.6, hemi: 0x6f8472, ground: 0x12160f, moonCol: 0xb4d2b4, tint: 'linear-gradient(180deg, rgba(28,92,60,0.18) 0%, rgba(6,26,16,0.26) 100%)' }
  },
  {
    id: 4, act: 1, name: '붉은 달', sub: '제1막의 마지막 밤', map: 'map1', tag: '제1막 결전', role: '막 보스 결전',
    goal: '3분 결전입니다. 정예 상자 2개로 빌드를 완성하고 보스를 쓰러뜨려 제2막을 여세요.',
    tip: '보스가 등장하면 타이머가 멈춥니다. 서두르지 말고 예고선을 보고 꺾기 일섬으로 파고드세요.',
    time: 180, eliteAt: 45, elites: [45, 100], bossAt: 135, bossShapes: 6, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 2,
    terrain: { kind: 'none', visual: 'moon', name: '', line: '' },
    opening: { n: 8, ring: [0.55, 0.9], brute: 2 },
    mix: [[0, { imp: 0.75, brute: 0.25 }], [38, { imp: 0.55, brute: 0.3, stone: 0.15 }], [83, { imp: 0.42, brute: 0.33, stone: 0.25 }]],
    waves: buildWaves([19, 47, 75, 102, 125], 28, [{ imp: 0.65, brute: 0.35 }, { imp: 0.5, brute: 0.32, stone: 0.18 }, { imp: 0.45, brute: 0.33, stone: 0.22 }], 2),
    spawn: { ms: 510, max: 42, earlyMax: 11, earlyMinMs: 820 },
    boss: { telegraph: 1.0, charge: 21, adds: 0, hazard: 1, patterns: ['charge', 'sweep', 'hunterCombo2', 'volley'], phase2: ['clones', 'veil', 'slam', 'hunterCombo3', 'volley'], phase3: ['ash_rake', 'ash_cinder_dash', 'ash_ember_burst', 'ash_brazier_gimmick', 'gate_bar_cleave', 'gate_stone_slam', 'gate_wail_wave', 'gate_parry_arch', 'bamboo_cross_reap', 'bamboo_thorn_ring', 'bamboo_mist_ambush', 'bamboo_wailing_culm'], seal: true },
    starCombo: 32, star3: { kind: 'pattern', counter: 'goldReflect', need: 2, text: '금빛 부적 되받기 2회' }, bossVisual: { var: 0, scale: 1.61 }, bossName: '붉은 달의 사냥꾼', bossPortrait: 'portrait_dokkaebi', bossLine: '달이 붉어지면 사냥을 시작하는 자',
    atmo: { clear: 0x1c0f12, fogCol: [30, 10, 11], fog: 0.028, moon: 21.0, amb: 6.0, hemiI: 5.8, fill: 4.0, hemi: 0x8a5a52, ground: 0x1e1210, moonCol: 0xff9c84, tint: 'linear-gradient(180deg, rgba(150,32,28,0.22) 0%, rgba(52,6,8,0.28) 100%)' }
  },

  /* ---------- 제2막 「안개 산사」 (본격 3분 → 3분30초 풀코스) ---------- */
  {
    id: 5, act: 2, name: '안개 석탑', sub: '구름에 잠긴 탑, 흔들리는 종소리', map: 'map5', tag: '쾌속 토벌', role: '쾌속 토벌',
    goal: '안개 산사의 첫 관문입니다. 돌진형 원귀를 피하며 3분간 석탑을 지켜내세요.',
    tip: '푸른 테의 원귀가 붉게 웅크리면 곧 달려옵니다 — 꺾기 일섬으로 측면을 베고 빠져나가세요.',
    time: 180, eliteAt: 42, elites: [42, 98], bossAt: 135, bossShapes: 5, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 2,
    terrain: { kind: 'none', visual: 'fog', name: '', line: '' },
    opening: { n: 8, ring: [0.55, 0.88], brute: 2 },
    mix: [[0, { imp: 0.7, brute: 0.22, charger: 0.08 }], [42, { imp: 0.52, brute: 0.26, charger: 0.14, stone: 0.08 }], [90, { imp: 0.42, brute: 0.26, charger: 0.16, stone: 0.1, thrower: 0.06 }]],
    waves: buildWaves([19, 47, 76, 105, 126], 30, [{ imp: 0.6, brute: 0.3, charger: 0.1 }, { imp: 0.5, brute: 0.28, charger: 0.14, stone: 0.08 }, { imp: 0.42, brute: 0.26, charger: 0.18, thrower: 0.08, stone: 0.06 }], 2),
    spawn: { ms: 530, max: 44, earlyMax: 12, earlyMinMs: 820 },
    boss: { telegraph: 1.15, charge: 19, adds: 0, hazard: 2, patterns: ['pagoda_bell_wave', 'pagoda_mist_sweep', 'pagoda_chime_volley'], phase2: ['pagoda_echo_chime'], seal: true },
    starCombo: 30, star3: { kind: 'style', need: 42, rankLabel: '갑', text: '기예 랭크 「갑」 달성' }, bossVisual: { var: 3, scale: 1.1 }, bossName: '탑을 감은 안개', bossPortrait: 'portrait_bell_pagoda_midboss', bossGlbKey: 'bell_pagoda_midboss', bossLine: '구름에 잠긴 탑의 종지기',
    atmo: { clear: 0x101a1e, fogCol: [14, 24, 28], fog: 0.032, moon: 17.0, amb: 5.2, hemiI: 6.4, fill: 3.4, hemi: 0x6f8a92, ground: 0x0d1417, moonCol: 0xbcd8dc, tint: 'linear-gradient(180deg, rgba(38,86,96,0.20) 0%, rgba(6,20,26,0.30) 100%)' }
  },
  {
    id: 6, act: 2, name: '설산 폐사찰', sub: '눈에 덮인 부처, 꺼지지 않은 향', map: 'map6', tag: '기믹 시험', role: '기믹 시험',
    goal: '3분 20초 사찰 방어전입니다. 원거리 투척 원귀를 긴 꺾기 일섬으로 먼저 끊으세요.',
    tip: '심안 반경을 넓히면 일섬 최대 사거리도 함께 늘어나 멀리 있는 원귀를 단번에 찌릅니다.',
    time: 200, eliteAt: 45, elites: [45, 106], bossAt: 150, bossShapes: 6, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 2,
    terrain: { kind: 'none', visual: 'snow', name: '', line: '' },
    opening: { n: 9, ring: [0.5, 0.9], brute: 2 },
    mix: [[0, { imp: 0.66, brute: 0.24, thrower: 0.1 }], [44, { imp: 0.5, brute: 0.26, thrower: 0.14, stone: 0.1 }], [99, { imp: 0.4, brute: 0.24, thrower: 0.16, charger: 0.1, stone: 0.1 }]],
    waves: buildWaves([20, 50, 82, 113, 139], 32, [{ imp: 0.54, brute: 0.28, thrower: 0.18 }, { imp: 0.44, brute: 0.26, thrower: 0.16, stone: 0.14 }, { imp: 0.36, brute: 0.24, thrower: 0.18, charger: 0.12, stone: 0.1 }], 2),
    spawn: { ms: 540, max: 40, earlyMax: 11, earlyMinMs: 820 },
    boss: { telegraph: 1.05, charge: 20, adds: 0, hazard: 3, patterns: ['frost_staff_toll', 'frost_blizzard_fan', 'frost_glacier_dash'], phase2: ['frost_censer_gimmick'], seal: true },
    starCombo: 34, star3: { kind: 'poise', need: 1, text: '보스 자세 붕괴 1회' }, bossVisual: { var: 3, scale: 1.13 }, bossName: '눈 밑의 중', bossPortrait: 'portrait_frost_monk_midboss', bossGlbKey: 'frost_monk_midboss', bossLine: '향을 끊지 못한 채 눈에 덮인 자',
    atmo: { clear: 0x161d25, fogCol: [22, 30, 40], fog: 0.034, moon: 16.0, amb: 5.4, hemiI: 6.8, fill: 3.6, hemi: 0x8aa0b4, ground: 0x11161d, moonCol: 0xdcecf8, tint: 'linear-gradient(180deg, rgba(120,160,200,0.20) 0%, rgba(14,24,38,0.30) 100%)' }
  },
  {
    id: 7, act: 2, name: '고목 골', sub: '잎이 진 나무들이 길을 막는다', map: 'map7', tag: '포위 섬멸', role: '포위 섬멸',
    goal: '정예 3체가 차례로 몰려오는 3분 30초 섬멸전입니다. 저주 기물을 스쳐 지나며 연격을 쌓으세요.',
    tip: '몸이 주황으로 부풀어 오르는 자폭 원귀는 붙기 전에 긴 일섬으로 스치듯 베세요.',
    time: 210, eliteAt: 42, elites: [42, 96, 140], bossAt: 160, bossShapes: 7, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 3,
    terrain: { kind: 'none', visual: 'root', name: '', line: '' },
    opening: { n: 10, ring: [0.5, 0.9], brute: 2 },
    mix: [[0, { imp: 0.6, brute: 0.26, bomber: 0.14 }], [48, { imp: 0.44, brute: 0.26, bomber: 0.16, charger: 0.14 }], [106, { imp: 0.34, brute: 0.24, bomber: 0.16, charger: 0.16, stone: 0.1 }]],
    waves: buildWaves([19, 48, 78, 106, 132, 151], 34, [{ imp: 0.5, brute: 0.28, bomber: 0.22 }, { imp: 0.4, brute: 0.26, bomber: 0.18, charger: 0.16 }, { imp: 0.32, brute: 0.24, bomber: 0.18, charger: 0.16, stone: 0.1 }], 2),
    spawn: { ms: 520, max: 42, earlyMax: 12, earlyMinMs: 800 },
    boss: { telegraph: 1.0, charge: 21, adds: 0, hazard: 3, patterns: ['treant_root_lash', 'treant_bark_slam', 'treant_spore_ring'], phase2: ['treant_soul_knots'], seal: true },
    starCombo: 38, star3: { kind: 'cleave', need: 3, text: '참 필살기 3회 발동' }, bossVisual: { var: 3, scale: 1.15 }, bossName: '고목에 깃든 것', bossPortrait: 'portrait_gnarled_treant_midboss', bossGlbKey: 'gnarled_treant_midboss', bossLine: '잎이 진 나무에 뿌리내린 원혼',
    atmo: { clear: 0x121a14, fogCol: [16, 24, 18], fog: 0.030, moon: 17.5, amb: 5.3, hemiI: 6.2, fill: 3.4, hemi: 0x74886e, ground: 0x0f1410, moonCol: 0xbfd6bc, tint: 'linear-gradient(180deg, rgba(46,84,52,0.20) 0%, rgba(8,20,10,0.30) 100%)' }
  },
  {
    id: 8, act: 2, name: '무명 산문', sub: '이름 없는 절의 마지막 문', map: 'map8', tag: '제2막 결전', role: '막 보스 결전',
    goal: '제2막 결전입니다. 정예 3연전을 넘어 산문의 주인을 베어내세요.',
    tip: '보스가 부르는 잔몹은 우측 하단 불꽃 참으로 한꺼번에 쓸어 담으세요.',
    time: 195, eliteAt: 45, elites: [45, 94, 128], bossAt: 145, bossShapes: 9, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 3,
    terrain: { kind: 'none', visual: 'bell', name: '', line: '' },
    opening: { n: 10, ring: [0.5, 0.92], brute: 3 },
    mix: [[0, { imp: 0.58, brute: 0.26, thrower: 0.16 }], [52, { imp: 0.42, brute: 0.26, thrower: 0.18, charger: 0.14 }], [110, { imp: 0.32, brute: 0.24, thrower: 0.18, charger: 0.14, bomber: 0.12 }]],
    waves: buildWaves([21, 51, 81, 112, 135], 36, [{ imp: 0.46, brute: 0.28, thrower: 0.26 }, { imp: 0.38, brute: 0.26, thrower: 0.2, charger: 0.16 }, { imp: 0.3, brute: 0.24, thrower: 0.18, charger: 0.16, bomber: 0.12 }], 2),
    spawn: { ms: 500, max: 44, earlyMax: 12, earlyMinMs: 780 },
    boss: { openingWalk: 0.65, telegraph: 0.9, charge: 22, adds: 0, hazard: 4, patterns: ['hunterCombo2', 'donut', 'soak', 'soulOrbs'], phase2: ['hunterCombo3', 'gaze', 'chant', 'shuffle', 'kiai', 'mimic'], phase3: ['pagoda_bell_wave', 'pagoda_mist_sweep', 'pagoda_chime_volley', 'pagoda_echo_chime', 'frost_staff_toll', 'frost_blizzard_fan', 'frost_glacier_dash', 'frost_censer_gimmick', 'treant_root_lash', 'treant_bark_slam', 'treant_spore_ring', 'treant_soul_knots'], seal: true },
    starCombo: 42, star3: { kind: 'parry', need: 3, text: '패링 성공 3회' }, bossVisual: { var: 1, scale: 1.69 }, bossName: '무명 검귀', bossPortrait: 'portrait_gumiho', bossLine: '눈을 잃은 채 길을 지키는 자',
    atmo: { clear: 0x171a22, fogCol: [24, 26, 34], fog: 0.036, moon: 15.5, amb: 5.6, hemiI: 7.0, fill: 3.8, hemi: 0x8c8ea4, ground: 0x13151b, moonCol: 0xd6d2e8, tint: 'linear-gradient(180deg, rgba(92,86,150,0.18) 0%, rgba(14,14,30,0.30) 100%)' }
  },

  /* ---------- 제3막 「혈월의 나락」 (3분 → 3분30초) ---------- */
  {
    id: 9, act: 3, name: '혈석 제단', sub: '붉은 돌이 숨 쉬는 제단', map: 'map9', tag: '쾌속 토벌', role: '쾌속 토벌',
    goal: '혈월의 나락 첫 관문입니다. 3분간 돌진 무리를 꺾기 일섬으로 뚫고 제관을 베세요.',
    tip: '다중 장판이 깔리면 빛나는 땅을 피해 ㄷ·Z자로 빠져나오며 반격하세요.',
    time: 180, eliteAt: 42, elites: [42, 98], bossAt: 135, bossShapes: 8, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 3,
    terrain: { kind: 'none', visual: 'blood', name: '', line: '' },
    opening: { n: 11, ring: [0.5, 0.92], brute: 3 },
    mix: [[0, { imp: 0.52, brute: 0.26, charger: 0.22 }], [42, { imp: 0.38, brute: 0.26, charger: 0.2, bomber: 0.16 }], [90, { imp: 0.28, brute: 0.24, charger: 0.18, bomber: 0.16, stone: 0.14 }]],
    waves: buildWaves([19, 47, 76, 105, 126], 38, [{ imp: 0.42, brute: 0.28, charger: 0.3 }, { imp: 0.34, brute: 0.26, charger: 0.22, bomber: 0.18 }, { imp: 0.26, brute: 0.24, charger: 0.2, bomber: 0.16, stone: 0.14 }], 2),
    spawn: { ms: 490, max: 44, earlyMax: 13, earlyMinMs: 760 },
    boss: { telegraph: 1.0, charge: 22, adds: 0, hazard: 4, patterns: ['blood_impaler', 'blood_spear_sweep', 'blood_orb_volley'], phase2: ['blood_altar_ward'], seal: true },
    starCombo: 46, star3: { kind: 'style', need: 42, rankLabel: '갑', text: '기예 랭크 「갑」 달성' }, bossVisual: { var: 3, scale: 1.18 }, bossName: '혈석을 문 자', bossPortrait: 'portrait_bloodstone_priest_midboss', bossGlbKey: 'bloodstone_priest_midboss', bossLine: '붉은 돌에 목숨을 맡긴 제관',
    atmo: { clear: 0x1e0e11, fogCol: [34, 12, 14], fog: 0.030, moon: 22.0, amb: 7.4, hemiI: 6.2, fill: 4.6, hemi: 0xa8746e, ground: 0x1e0f10, moonCol: 0xff9a80, tint: 'linear-gradient(180deg, rgba(150,28,34,0.20) 0%, rgba(44,4,8,0.24) 100%)' }
  },
  {
    id: 10, act: 3, name: '뼈의 강', sub: '마른 강바닥에 쌓인 뼈', map: 'map10', tag: '기믹 시험', role: '기믹 시험',
    goal: '3분 20초 어둠의 나루입니다. 초반 60초 좁아진 심안 속에서 원귀들을 끊어내세요.',
    tip: '어둠 구간에서도 다단 꺾기 연격을 유지하면 막대한 기예 점수를 얻습니다.',
    time: 200, eliteAt: 45, elites: [45, 106], bossAt: 150, bossShapes: 9, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'water', name: '', line: '' },
    opening: { n: 12, ring: [0.5, 0.95], brute: 3 },
    mix: [[0, { imp: 0.48, brute: 0.26, thrower: 0.26 }], [44, { imp: 0.36, brute: 0.26, thrower: 0.2, charger: 0.18 }], [99, { imp: 0.26, brute: 0.24, thrower: 0.18, charger: 0.16, bomber: 0.16 }]],
    waves: buildWaves([20, 50, 82, 113, 139], 40, [{ imp: 0.38, brute: 0.28, thrower: 0.34 }, { imp: 0.3, brute: 0.26, thrower: 0.22, charger: 0.22 }, { imp: 0.24, brute: 0.24, thrower: 0.2, charger: 0.16, bomber: 0.16 }], 2),
    spawn: { ms: 480, max: 46, earlyMax: 13, earlyMinMs: 750 },
    boss: { telegraph: 0.92, charge: 23, adds: 0, hazard: 4, patterns: ['ferry_oar_sweep', 'ferry_bone_wave', 'ferry_skull_volley'], phase2: ['ferry_maelstrom_toll'], seal: true },
    starCombo: 50, star3: { kind: 'poise', need: 2, text: '보스 자세 붕괴 2회' }, bossVisual: { var: 3, scale: 1.22 }, bossName: '뼈의 뱃사공', bossPortrait: 'portrait_bone_ferryman_midboss', bossGlbKey: 'bone_ferryman_midboss', bossLine: '마른 강에서 삯을 받는 자',
    atmo: { clear: 0x221714, fogCol: [38, 28, 22], fog: 0.026, moon: 22.5, amb: 7.4, hemiI: 6.8, fill: 4.8, hemi: 0xb4a088, ground: 0x241a16, moonCol: 0xf4d8b8, tint: 'linear-gradient(180deg, rgba(120,88,58,0.14) 0%, rgba(34,18,12,0.18) 100%)' }
  },
  {
    id: 11, act: 3, name: '혈월 성채', sub: '달이 가장 가까운 성벽', map: 'map11', tag: '포위 섬멸', role: '포위 섬멸',
    goal: '정예 3체가 쏟아지는 3분 30초 성벽전입니다. 처치할수록 제한 시간이 늘어납니다.',
    tip: '정예 원귀의 부적 상자를 모두 회수해 일섬 횟수와 속성을 최대치로 끌어올리세요.',
    time: 210, eliteAt: 42, elites: [42, 96, 140], bossAt: 160, bossShapes: 10, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'wall', name: '', line: '' },
    opening: { n: 12, ring: [0.48, 0.95], brute: 4 },
    mix: [[0, { imp: 0.44, brute: 0.26, charger: 0.3 }], [48, { imp: 0.32, brute: 0.26, charger: 0.22, bomber: 0.2 }], [106, { imp: 0.24, brute: 0.24, charger: 0.2, bomber: 0.18, stone: 0.14 }]],
    waves: buildWaves([19, 48, 78, 106, 132, 151], 42, [{ imp: 0.34, brute: 0.28, charger: 0.38 }, { imp: 0.28, brute: 0.26, charger: 0.24, bomber: 0.22 }, { imp: 0.22, brute: 0.24, charger: 0.2, bomber: 0.18, stone: 0.16 }], 2),
    spawn: { ms: 460, max: 48, earlyMax: 14, earlyMinMs: 740 },
    boss: { telegraph: 0.88, charge: 24, adds: 0, hazard: 5, patterns: ['archer_cross_volley', 'archer_backstep_shot', 'archer_rain_zone'], phase2: ['archer_sightline_parry'], seal: true },
    starCombo: 54, star3: { kind: 'combo' }, bossVisual: { var: 3, scale: 1.27 }, bossName: '성벽의 활잡이', bossPortrait: 'portrait_bloodmoon_archer_midboss', bossGlbKey: 'bloodmoon_archer_midboss', bossLine: '혈월 아래 성벽을 지키는 자',
    atmo: { clear: 0x22090d, fogCol: [40, 10, 14], fog: 0.030, moon: 23.0, amb: 7.8, hemiI: 6.4, fill: 5.0, hemi: 0xb0706a, ground: 0x220b0e, moonCol: 0xff8a72, tint: 'linear-gradient(180deg, rgba(170,20,30,0.20) 0%, rgba(48,2,8,0.24) 100%)' }
  },
  {
    id: 12, act: 3, name: '나락의 심연', sub: '검은 달이 떨어지는 자리', map: 'map12', tag: '제3막 결전', role: '막 보스 결전',
    goal: '제3막 결전입니다. 3페이즈 보스 장판을 뚫고 제4막으로 향하세요.',
    tip: '보스가 다섯 겹 장판을 깔면 붉은 예고선 밖으로 꺾어 빠져나간 뒤 역공하세요.',
    time: 195, eliteAt: 45, elites: [45, 94, 128], bossAt: 145, bossShapes: 11, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'moon', name: '', line: '' },
    opening: { n: 14, ring: [0.48, 1.0], brute: 4 },
    mix: [[0, { imp: 0.4, brute: 0.26, charger: 0.34 }], [52, { imp: 0.28, brute: 0.26, charger: 0.24, bomber: 0.22 }], [110, { imp: 0.2, brute: 0.24, charger: 0.22, bomber: 0.2, thrower: 0.14 }]],
    waves: buildWaves([21, 51, 81, 112, 135], 44, [{ imp: 0.3, brute: 0.28, charger: 0.42 }, { imp: 0.24, brute: 0.26, charger: 0.26, bomber: 0.24 }, { imp: 0.18, brute: 0.24, charger: 0.22, bomber: 0.2, thrower: 0.16 }], 2),
    spawn: { ms: 450, max: 48, earlyMax: 14, earlyMinMs: 720 },
    boss: { openingWalk: 0.65, telegraph: 0.88, charge: 25, adds: 0, hazard: 5, patterns: ['hunterCombo2', 'wardRing', 'crossSlash', 'vortexPull'], phase2: ['hunterCombo3', 'losBlast', 'tether', 'shrink', 'meteor'], phase3: ['blood_impaler', 'blood_spear_sweep', 'blood_orb_volley', 'blood_altar_ward', 'ferry_oar_sweep', 'ferry_bone_wave', 'ferry_skull_volley', 'ferry_maelstrom_toll', 'archer_cross_volley', 'archer_backstep_shot', 'archer_rain_zone', 'archer_sightline_parry'], seal: true },
    starCombo: 58, star3: { kind: 'style', need: 72, rankLabel: '수', text: '기예 랭크 「수」 달성' }, bossVisual: { var: 2, scale: 1.76 }, bossName: '나락의 주인', bossPortrait: 'portrait_jeoseung', bossLine: '검은 달이 떨어지는 자리를 지키는 것',
    atmo: { clear: 0x2a0709, fogCol: [40, 8, 12], fog: 0.028, moon: 26.0, amb: 8.4, hemiI: 7.2, fill: 5.4, hemi: 0xc08a80, ground: 0x2a0b10, moonCol: 0xff7a5c, tint: 'linear-gradient(180deg, rgba(150,16,26,0.20) 0%, rgba(44,2,8,0.24) 100%)' }
  },

  /* ---------- 제4막 「무간의 심연」 (3분 → 3분30초 최종 결전) ---------- */
  {
    id: 13, act: 4, name: '무간의 회랑', sub: '끝없는 핏빛 안개 회랑', map: 'map9', tag: '쾌속 토벌', role: '쾌속 토벌',
    goal: '4막의 첫 관문입니다. 3분간 심연의 무리를 돌파해 수문장을 베어내세요.',
    tip: '연속 꺾기 일섬으로 포위를 뚫고 보스 장판이 좁혀올 때 안쪽으로 파고드세요.',
    time: 180, eliteAt: 42, elites: [42, 98], bossAt: 135, bossShapes: 10, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'blood', name: '', line: '' },
    opening: { n: 14, mix: { imp: 0.4, brute: 0.3, charger: 0.3 } },
    mix: [[0, { imp: 0.35, brute: 0.25, charger: 0.25, thrower: 0.15 }], [76, { imp: 0.2, brute: 0.25, charger: 0.25, thrower: 0.15, bomber: 0.15 }]],
    waves: buildWaves([19, 47, 76, 105, 126], 44, [{ imp: 0.35, brute: 0.3, charger: 0.35 }, { imp: 0.25, brute: 0.25, charger: 0.25, thrower: 0.25 }, { imp: 0.2, brute: 0.25, charger: 0.2, thrower: 0.2, bomber: 0.15 }], 2),
    spawn: { ms: 440, max: 50, earlyMax: 14, earlyMinMs: 710 },
    boss: { telegraph: 0.89, charge: 24, adds: 0, hazard: 5, patterns: ['warden_mist_iaido', 'warden_abyss_cleave', 'warden_blood_ambush'], phase2: ['warden_whetstone_clash'], seal: true },
    starCombo: 54, star3: { kind: 'parry', need: 4, text: '패링 성공 4회' }, bossVisual: { var: 3, scale: 1.24 }, bossName: '무간의 수문장', bossPortrait: 'portrait_abyss_warden_midboss', bossGlbKey: 'abyss_warden_midboss', bossLine: '핏빛 안개 속에서 칼을 가는 자',
    atmo: { clear: 0x0b1018, fogCol: [14, 19, 28], fog: 0.028, moon: 18.0, amb: 5.4, hemiI: 5.2, fill: 3.8, hemi: 0x86a0c2, ground: 0x0e131c, moonCol: 0xd4e4f6, tint: 'linear-gradient(180deg, rgba(16,26,42,0.12) 0%, rgba(8,11,18,0.24) 100%)' }
  },
  {
    id: 14, act: 4, name: '망각의 나루', sub: '검은 물결이 흐르는 강', map: 'map10', tag: '기믹 시험', role: '기믹 시험',
    goal: '3분 20초 어둠의 나루입니다. 짙은 먹안개 속에서 원귀와 보스를 베어내세요.',
    tip: '어둠 구간이 끝나면 심안이 확 열립니다 — 그때 우측 하단 불꽃 참으로 반격하세요.',
    time: 200, eliteAt: 45, elites: [45, 106], bossAt: 150, bossShapes: 10, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'water', name: '', line: '' },
    opening: { n: 14, mix: { imp: 0.35, brute: 0.25, thrower: 0.25, charger: 0.15 } },
    mix: [[0, { imp: 0.3, brute: 0.25, thrower: 0.25, charger: 0.2 }], [89, { imp: 0.2, brute: 0.2, thrower: 0.25, charger: 0.2, bomber: 0.15 }]],
    waves: buildWaves([20, 50, 82, 113, 139], 46, [{ imp: 0.3, brute: 0.3, thrower: 0.4 }, { imp: 0.25, brute: 0.25, thrower: 0.25, charger: 0.25 }, { imp: 0.2, brute: 0.2, thrower: 0.25, charger: 0.2, bomber: 0.15 }], 2),
    spawn: { ms: 430, max: 50, earlyMax: 14, earlyMinMs: 700 },
    boss: { telegraph: 0.88, charge: 24, adds: 0, hazard: 5, patterns: ['oblivion_lantern_wave', 'oblivion_soul_drift', 'oblivion_fade_ambush'], phase2: ['oblivion_memory_lantern'], seal: true },
    starCombo: 56, star3: { kind: 'poise', need: 2, text: '보스 자세 붕괴 2회' }, bossVisual: { var: 1, scale: 1.25 }, bossName: '망각의 사공', bossPortrait: 'portrait_oblivion_oar_midboss', bossGlbKey: 'oblivion_oar_midboss', bossLine: '이름을 잊은 자만 건널 수 있다',
    atmo: { clear: 0x0a1018, fogCol: [13, 19, 28], fog: 0.028, moon: 18.0, amb: 5.2, hemiI: 5.2, fill: 3.8, hemi: 0x829ec0, ground: 0x0c121b, moonCol: 0xd0e2f6, tint: 'linear-gradient(180deg, rgba(14,24,40,0.12) 0%, rgba(8,11,18,0.24) 100%)' }
  },
  {
    id: 15, act: 4, name: '검은 누각', sub: '검게 탄 성채, 교차하는 칼날', map: 'map11', tag: '포위 섬멸', role: '포위 섬멸',
    goal: '3분 30초 누각 공성전입니다. 정예 3기를 격파하고 칠흑의 장수를 쓰러뜨리세요.',
    tip: '4~5꺾기 연쇄 일섬은 마지막 타격에 최대 1.85배 피해가 들어갑니다.',
    time: 210, eliteAt: 42, elites: [42, 96, 140], bossAt: 160, bossShapes: 11, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'wall', name: '', line: '' },
    opening: { n: 15, mix: { imp: 0.3, brute: 0.3, charger: 0.2, thrower: 0.2 } },
    mix: [[0, { imp: 0.28, brute: 0.27, charger: 0.25, thrower: 0.2 }], [99, { imp: 0.18, brute: 0.22, charger: 0.22, thrower: 0.2, bomber: 0.18 }]],
    waves: buildWaves([19, 48, 78, 106, 132, 151], 48, [{ imp: 0.3, brute: 0.3, charger: 0.2, thrower: 0.2 }, { imp: 0.22, brute: 0.25, charger: 0.28, thrower: 0.25 }, { imp: 0.18, brute: 0.22, charger: 0.22, thrower: 0.2, bomber: 0.18 }], 2),
    spawn: { ms: 420, max: 52, earlyMax: 15, earlyMinMs: 680 },
    boss: { telegraph: 0.88, charge: 25, adds: 0, hazard: 5, patterns: ['obsidian_glaive_storm', 'obsidian_arrow_salvo', 'obsidian_crescent_sweep'], phase2: ['obsidian_chain_bulwark'], seal: true },
    starCombo: 60, star3: { kind: 'cleave', need: 3, text: '참 필살기 3회 발동' }, bossVisual: { var: 2, scale: 1.27 }, bossName: '칠흑의 장수', bossPortrait: 'portrait_obsidian_general_midboss', bossGlbKey: 'obsidian_general_midboss', bossLine: '성벽 위 모든 화살이 너를 향한다',
    atmo: { clear: 0x0b0f17, fogCol: [14, 18, 26], fog: 0.028, moon: 19.0, amb: 5.4, hemiI: 5.4, fill: 3.9, hemi: 0x8ca4c4, ground: 0x0e121a, moonCol: 0xd8e6f8, tint: 'linear-gradient(180deg, rgba(18,26,40,0.12) 0%, rgba(8,10,16,0.24) 100%)' }
  },
  {
    id: 16, act: 4, name: '심안의 끝', sub: '모든 검기가 모이는 마지막 달빛', map: 'map12', tag: '최종 결전', role: '막 보스 결전',
    goal: '최종 결전입니다. 이무기 용왕을 베고 17장 무한 윤회를 열어젖히세요.',
    tip: '보스 패턴이 바뀔 때 예고선을 보고 꺾기 일섬과 불꽃 참으로 단번에 밀어붙이세요.',
    time: 195, eliteAt: 45, elites: [45, 94, 128], bossAt: 145, bossShapes: 12, bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'], spiritCap: 4,
    terrain: { kind: 'none', visual: 'moon', name: '', line: '' },
    opening: { n: 16, mix: { imp: 0.25, brute: 0.3, charger: 0.25, thrower: 0.2 } },
    mix: [[0, { imp: 0.25, brute: 0.25, charger: 0.25, thrower: 0.25 }], [107, { imp: 0.16, brute: 0.22, charger: 0.22, thrower: 0.2, bomber: 0.2 }]],
    waves: buildWaves([21, 51, 81, 112, 135], 50, [{ imp: 0.25, brute: 0.3, charger: 0.25, thrower: 0.2 }, { imp: 0.2, brute: 0.25, charger: 0.25, thrower: 0.15, bomber: 0.15 }, { imp: 0.16, brute: 0.22, charger: 0.22, thrower: 0.2, bomber: 0.2 }], 1),
    spawn: { ms: 410, max: 54, earlyMax: 15, earlyMinMs: 670 },
    boss: { openingWalk: 0.65, telegraph: 0.88, charge: 26, adds: 0, hazard: 6, patterns: ['hunterCombo2', 'safetyDance', 'rhythm', 'chainStake'], phase2: ['hunterCombo3', 'pizza', 'clash', 'laserSweep', 'meteor', 'slam'], phase3: ['warden_mist_iaido', 'warden_abyss_cleave', 'warden_blood_ambush', 'warden_whetstone_clash', 'oblivion_lantern_wave', 'oblivion_soul_drift', 'oblivion_fade_ambush', 'oblivion_memory_lantern', 'obsidian_glaive_storm', 'obsidian_arrow_salvo', 'obsidian_crescent_sweep', 'obsidian_chain_bulwark'], seal: true },
    starCombo: 64, star3: { kind: 'style', need: 108, rankLabel: '극', text: '기예 랭크 「극」 달성' }, bossVisual: { var: 3, scale: 1.14 }, bossName: '이무기 용왕', bossPortrait: 'portrait_imugi', bossLine: '천 년의 원념이 깃든 심연의 끝',
    atmo: { clear: 0x090d15, fogCol: [12, 17, 26], fog: 0.028, moon: 20.0, amb: 5.4, hemiI: 5.2, fill: 3.8, hemi: 0x8ca8cc, ground: 0x0c111a, moonCol: 0xdce8f8, tint: 'linear-gradient(180deg, rgba(14,22,36,0.12) 0%, rgba(8,10,16,0.24) 100%)' }
  }
];

/* v2.07: 수제작 1~16장에 막 내 역할별 3종 아레나 지형(광장·회랑·제단) 부여 */
STAGES.forEach(function (st) {
  st.arenaLayout = arenaLayoutOf(st.id);
});

/* v2.06: 17장~∞ 시드 기반 무한 챕터 생성 및 캐시 */
const _infStageCache = new Map();

function seededPick(seed, count, poolLen) {
  const out = [];
  let h = ((seed * 2654435761) >>> 0) || 1;
  while (out.length < count && out.length < poolLen) {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 3266489909) >>> 0;
    const idx = h % poolLen;
    if (out.indexOf(idx) === -1) out.push(idx);
  }
  return out;
}

function buildInfiniteStage(n) {
  const id = Math.max(17, Math.min(MAX_STAGE, n | 0));
  if (_infStageCache.has(id)) return _infStageCache.get(id);
  const cycle = chapterCycleOf(id); // 1 for 17..32, 2 for 33..48...
  const pos = ((id - 1) % 4) + 1;   // 1..4 role inside current Act
  const baseIdx = (id - 1) % STAGES.length;
  const base = STAGES[baseIdx];
  const themeAct = actOf(id);
  const over = id - STAGES.length;  // 1, 2, 3, ...

  const ROLE_TBL = {
    1: { role: '쾌속 토벌', time: 180, bossAt: 135, elites: [42, 98], waveTimes: [20, 48, 76, 105, 126] },
    2: { role: '기믹 시험', time: 200, bossAt: 150, elites: [45, 106], waveTimes: [20, 50, 82, 114, 140] },
    3: { role: '포위 섬멸', time: 210, bossAt: 160, elites: [42, 96, 140], waveTimes: [20, 48, 78, 108, 132, 152] },
    4: { role: '막 보스 결전', time: 220, bossAt: 170, elites: [45, 102, 150], waveTimes: [20, 50, 80, 110, 138, 160] }
  };
  const spec = ROLE_TBL[pos];
  const modCount = cycle >= 2 ? 2 : 1;
  const modIndices = seededPick(id * 37 + cycle * 13, modCount, STAGE_MODIFIERS.length);
  const modifiers = modIndices.map(function (mi) { return STAGE_MODIFIERS[mi]; });

  let ringMul = 1;
  let speedMul = 1;
  let rewardMul = 1;
  let waveMul = 1;
  let wardBonus = 0;
  const elites = spec.elites.slice();
  modifiers.forEach(function (m) {
    if (m.ringMul) ringMul *= m.ringMul;
    if (m.speedMul) speedMul *= m.speedMul;
    if (m.rewardMul) rewardMul *= m.rewardMul;
    if (m.waveMul) waveMul *= m.waveMul;
    if (m.wardBonus) wardBonus += m.wardBonus;
    if (m.extraElite && elites.length < 4) elites.splice(1, 0, Math.round((elites[0] + elites[elites.length - 1]) * 0.5));
  });
  elites.sort(function (a, b) { return a - b; });

  const hpScale = +(1 + over * 0.085 + cycle * 0.14).toFixed(2);
  const dmgScale = +(1 + Math.floor(over / 6) * 0.12).toFixed(2);
  const rewardScale = +((1 + over * 0.065) * rewardMul).toFixed(2);
  const baseWaveN = Math.round(Math.min(72, (46 + Math.min(20, over * 0.7)) * waveMul));
  const mixList = [
    { imp: 0.28, brute: 0.26, charger: 0.24, thrower: 0.22 },
    { imp: 0.22, brute: 0.24, charger: 0.22, thrower: 0.18, bomber: 0.14 },
    { imp: 0.16, brute: 0.22, charger: 0.22, thrower: 0.20, bomber: 0.14, stone: 0.06 }
  ];
  const waves = buildWaves(spec.waveTimes, baseWaveN, mixList, 1);
  const modNames = modifiers.map(function (m) { return m.name; }).join(' · ');

  const gen = {
    id: id,
    act: themeAct,
    chapterAct: chapterActOf(id),
    cycle: cycle,
    isInfinite: true,
    name: cycle + '윤회 · ' + base.name,
    sub: modNames + ' — ' + base.sub,
    map: base.map,
    tag: modNames,
    role: spec.role,
    goal: spec.role + ' (' + formatStageTime(spec.time) + ') · 규칙: ' + modifiers.map(function (m) { return m.name + '(' + m.desc + ')'; }).join(' / '),
    tip: base.tip,
    time: spec.time,
    eliteAt: elites[0],
    elites: elites,
    bossAt: spec.bossAt,
    bossShapes: Math.min(18, 11 + Math.floor(over / 4)),
    bossFreezeTimer: true,
    shapes: ['hline', 'vline', 'vee', 'bolt'],
    spiritCap: 4,
    terrain: Object.assign({}, base.terrain),
    opening: { n: Math.min(20, 14 + Math.floor(over / 6)), mix: { imp: 0.28, brute: 0.26, charger: 0.24, thrower: 0.22 } },
    mix: [[0, mixList[0]], [Math.round(spec.time * 0.45), mixList[1]], [Math.round(spec.time * 0.72), mixList[2]]],
    waves: waves,
    spawn: {
      ms: Math.max(260, Math.round(330 - Math.min(70, over * 2.0))),
      max: Math.min(78, 60 + Math.floor(over / 3)),
      earlyMax: Math.min(20, 15 + Math.floor(over / 8)),
      earlyMinMs: Math.max(640, 780 - Math.min(120, over * 3))
    },
    boss: Object.assign({}, base.boss, {
      openingWalk: undefined,
      telegraph: Math.max(0.70, +(((base.boss.telegraph || 0.88) - Math.min(0.14, cycle * 0.03)) * (id % 4 === 0 ? 0.92 : 1)).toFixed(2)),
      charge: Math.min(32, (base.boss.charge || 24) + Math.min(6, cycle * 2)),
      hazard: Math.min(8, (base.boss.hazard || 5) + Math.min(2, cycle)),
      cycleFinale: (id % 4 === 0)
    }),
    starCombo: Math.min(120, 60 + over * 2),
    star3: { kind: 'combo', n: Math.min(120, 60 + over * 2) },
    bossVisual: Object.assign({}, base.bossVisual, { scale: (id % 16 === 0) ? base.bossVisual.scale : Math.min(1.95, +(base.bossVisual.scale + cycle * 0.02).toFixed(2)) }),
    bossName: (id % 4 === 0 ? (cycle + '윤회 결전 · ') : (cycle + '윤회 ')) + base.bossName,
    bossLine: base.bossLine,
    atmo: Object.assign({}, base.atmo, { samsaraCycle: cycle }),
    hpScale: hpScale,
    dmgScale: dmgScale,
    rewardScale: rewardScale,
    ringMul: +ringMul.toFixed(3),
    speedMul: +speedMul.toFixed(3),
    wardBonus: wardBonus,
    arenaLayout: arenaLayoutOf(id),
    modifiers: modifiers
  };
  _infStageCache.set(id, gen);
  return gen;
}

export function stageOf(n) {
  const safe = Math.max(1, Math.min(MAX_STAGE, (n | 0) || 1));
  if (safe <= STAGES.length) return STAGES[safe - 1];
  return buildInfiniteStage(safe);
}

/**
 * Three.Color 생성자를 주입받아 1~4막 한지 톤·먹안개 파생 값을 STAGES[].atmo에 적용합니다.
 */
export function applyHanjiToneToStages(ColorCtor, stages = STAGES) {
  if (!ColorCtor) return stages;
  const hc = new ColorCtor();
  const hp = new ColorCtor();
  stages.forEach(function (st) {
    const a = st.atmo;
    if (!a) return;
    const t = HANJI_TONE[actOf(st.id)] || HANJI_TONE[1];
    hc.setHex(a.clear || 0x1b1a1c);
    hp.setHex(t.paper);
    hc.lerp(hp, t.mix);
    a.clear = hc.getHex();
    a.fogCol = t.fog.slice();
    a.fog = t.dens;
    ['moon', 'amb', 'hemiI', 'fill'].forEach(function (k) {
      if (a[k] != null) a[k] = +(a[k] * t.light).toFixed(2);
    });
    a.hemi = hc.clone().offsetHSL(0, -0.04, 0.06).getHex();
    a.ground = hp.clone().offsetHSL(0.01, -0.02, -0.16).getHex();
    a.moonCol = hp.clone().offsetHSL(0.02, 0.16, 0.18).getHex();
    const actNo = actOf(st.id);
    a.tint = actNo === 4
      ? 'linear-gradient(180deg, rgba(84,48,168,0.22) 0%, rgba(12,6,28,0.28) 100%)'
      : actNo === 3
        ? 'linear-gradient(180deg, rgba(150,60,34,0.10) 0%, rgba(60,18,12,0.10) 100%)'
        : 'linear-gradient(180deg, rgba(198,168,116,0.10) 0%, rgba(120,96,62,0.08) 100%)';
  });
  _infStageCache.clear();
  return stages;
}
