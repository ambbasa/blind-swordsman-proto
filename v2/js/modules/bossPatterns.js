/* v2/js/modules/bossPatterns.js
 * v1.08: 보스 패턴 지속 시간·예고 색상·스킬 배너·막별 페이즈 전환 연출 데이터 분리 모듈.
 * game.js에서 독립 순수 로직을 추출해 유지보수성과 테스트 가능성을 높인다.
 */

/* 실측한 패턴 지속 시간(초): [예고/핵심 길이, 고정 후딜] */
export const PAT_COST = Object.freeze({
  charge: [1.0, 0.03],
  sweep: [1.1, 0],
  kiai: [2.3, 0],
  slam: [1.03, 0],
  clones: [8.03, 0],
  veil: [5.03, 0],
  volley: [0.83, 0],
  chant: [4.53, 0],
  shrink: [2.6, 0],
  seal: [2.0, 0],
  clash: [5.4, 0],
  mimic: [1.45, 0],
  shuffle: [8.3, 0],
  donut: [3.3, 0],
  soak: [3.3, 0],
  rhythm: [1.9, 0],
  tether: [2.8, 0],
  gaze: [1.5, 0],
  pizza: [2.9, 0],
  wardRing: [2.6, 0],
  crossSlash: [2.4, 0],
  meteor: [2.7, 0],
  safetyDance: [3.6, 0],
  soulOrbs: [4.2, 0],
  vortexPull: [2.4, 0],
  laserSweep: [3.4, 0],
  losBlast: [2.6, 0],
  chainStake: [2.5, 0]
});

/* 패턴별 예고 색 계열(red: 회피 · gold: 패링/소크 · jade: 파훼/안전지대) */
export const PAT_CUE = Object.freeze({
  charge: 'red',
  slam: 'red',
  sweep: 'red',
  volley: 'red',
  kiai: 'gold',
  chant: 'jade',
  clones: 'jade',
  veil: 'jade',
  shrink: 'gold',
  clash: 'jade',
  mimic: 'red',
  shuffle: 'jade',
  donut: 'jade',
  soak: 'gold',
  rhythm: 'gold',
  tether: 'red',
  gaze: 'red',
  pizza: 'jade',
  wardRing: 'red',
  crossSlash: 'red',
  meteor: 'red',
  safetyDance: 'jade',
  soulOrbs: 'gold',
  vortexPull: 'red',
  laserSweep: 'red',
  losBlast: 'jade',
  chainStake: 'gold'
});

/* v1.08: 막별(1~4막) 고유 페이즈 전환 연출 프로필
 * - 1막(화염/홍련): 주홍-금빛 기합 파동
 * - 2막(설산 묵승): 서리·청백 설풍 빙결 파동
 * - 3막(혈월 무장): 진홍 혈월·피안개 쌍파동
 * - 4막(무간의 검귀): 흑묵·자금 공간 균열 파동
 */
export const ACT_PHASE_FX = Object.freeze({
  1: Object.freeze({
    p2: Object.freeze({
      title: '제2국면 — 홍련 기합!',
      msg: '귀물이 기세를 끌어올립니다 — 새 패턴이 섞입니다',
      hex: 0xe84830,
      core: 0xfff8ee,
      ringCss: '#e84830',
      auraHex: 0xff5a3c,
      swirlR: 6.2,
      bolts: 1
    }),
    p3: Object.freeze({
      title: '제3국면 — 업화 각성!',
      msg: '심연이 조여 옵니다 — 예고가 빨라집니다',
      hex: 0xffd26a,
      core: 0xfff8ee,
      ringCss: '#ffd26a',
      auraHex: 0xffd27a,
      swirlR: 7.8,
      bolts: 2
    })
  }),
  2: Object.freeze({
    p2: Object.freeze({
      title: '제2국면 — 설풍 빙결!',
      msg: '설산의 한기가 결계를 얼립니다 — 안전지대를 읽으세요',
      hex: 0x62d6ff,
      core: 0xeefbff,
      ringCss: '#62d6ff',
      auraHex: 0x7ce6ff,
      swirlR: 6.8,
      bolts: 2
    }),
    p3: Object.freeze({
      title: '제3국면 — 만년설 폭풍!',
      msg: '혹한이 휘몰아칩니다 — 예고가 빨라집니다',
      hex: 0xa6f0ff,
      core: 0xffffff,
      ringCss: '#a6f0ff',
      auraHex: 0xb8f4ff,
      swirlR: 8.2,
      bolts: 3
    })
  }),
  3: Object.freeze({
    p2: Object.freeze({
      title: '제2국면 — 혈월 개화!',
      msg: '붉은 달빛과 피안개가 번집니다 — 박자와 거리를 잡으세요',
      hex: 0xd92434,
      core: 0xffd4cc,
      ringCss: '#e02838',
      auraHex: 0xff3a24,
      swirlR: 6.6,
      bolts: 2
    }),
    p3: Object.freeze({
      title: '제3국면 — 적월 광란!',
      msg: '혈월이 만월로 치닫습니다 — 연격이 거세집니다',
      hex: 0xff4a38,
      core: 0xfff0d6,
      ringCss: '#ff4a38',
      auraHex: 0xff6244,
      swirlR: 8.0,
      bolts: 3
    })
  }),
  4: Object.freeze({
    p2: Object.freeze({
      title: '제2국면 — 흑묵 균열!',
      msg: '무간의 어둠이 공간을 가릅니다 — 모든 기믹이 깨어납니다',
      hex: 0x9b5cff,
      core: 0xf4e8ff,
      ringCss: '#9b5cff',
      auraHex: 0xb27aff,
      swirlR: 7.0,
      bolts: 3
    }),
    p3: Object.freeze({
      title: '제3국면 — 무간 종언!',
      msg: '공간이 붕괴합니다 — 마지막 심안으로 베어내세요',
      hex: 0xffcf54,
      core: 0xfff8e0,
      ringCss: '#ffcf54',
      auraHex: 0xffe07a,
      swirlR: 8.6,
      bolts: 4
    })
  })
});

export function getActPhaseFx(act, nextPhase) {
  const a = ACT_PHASE_FX[act] || ACT_PHASE_FX[1];
  return nextPhase >= 3 ? a.p3 : a.p2;
}

/* 스테이지의 평균 보스 패턴 지속 시간 계산 */
export function bossPatternMean(st, tele) {
  const B = (st && st.boss) || {};
  const list = (B.patterns || []).concat(B.phase2 || [], B.phase3 || []);
  if (!list.length) return 2.5;
  const tm = (tele == null ? 1 : tele);
  const SCALED = {
    charge: 1, kiai: 1, slam: 1, volley: 1, chant: 1,
    donut: 1, soak: 1, tether: 1, gaze: 1, pizza: 1
  };
  const sum = list.reduce(function (a, id) {
    const c = PAT_COST[id] || [2.5, 0];
    const t = id === 'charge' ? (B.telegraph != null ? B.telegraph : 1.1) : c[0];
    return a + (SCALED[id] ? t * tm : t) + c[1];
  }, 0);
  return sum / list.length;
}

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

/* v1.17: 1막(무장) · 2~4막(비무장 맨손/도술) 막별 고유 기본 스킬명 */
export const ACT_SKILL_NAMES = Object.freeze({
  1: Object.freeze({ charge: '언월 쇄도', slam: '열화 내려찍기', sweep: '언월 횡참', waveHit: '언월 검기에 베였습니다.', sweepHit: '언월 횡참에 베였습니다.' }),
  2: Object.freeze({ charge: '설풍 돌진', slam: '설산 파쇄장', sweep: '한빙 장풍', waveHit: '한빙 장풍에 맞았습니다.', sweepHit: '한빙 장풍에 휩쓸렸습니다.' }),
  3: Object.freeze({ charge: '혈월 쇄도', slam: '혈월 내려찍기', sweep: '혈기 횡파', waveHit: '혈기 횡파에 맞았습니다.', sweepHit: '혈기 횡파에 휩쓸렸습니다.' }),
  4: Object.freeze({ charge: '무간 쇄도', slam: '심연 붕괴', sweep: '심연 횡파', waveHit: '심연 횡파에 베였습니다.', sweepHit: '심연 횡파에 휩쓸렸습니다.' })
});
export function getActSkillNames(act) { return ACT_SKILL_NAMES[act] || ACT_SKILL_NAMES[1]; }

/* 보스 스킬명 + 대응 행동(회피/받아치기/파훼/소크) + 정밀 타이밍 배너 데이터 생성 */
export function buildBossBannerInfo(z, P, bt, act) {
  if (!z || !z.alive) return null;
  const sn = getActSkillNames(act || 1);
  const st = z.state;
  if (st === 'telegraph') {
    const dur = bt.teleT * (z.teleMul || 1);
    return { mode: 'dodge', name: sn.charge, hint: '옆으로 일섬 회피', f: clamp01((z.stateT || 0) / Math.max(0.01, dur)), sweetStart: 0.78 };
  }
  if (st === 'slamTele' && z.slam) {
    return { mode: 'dodge', name: sn.slam, hint: '원 밖으로 일섬', f: clamp01((z.stateT || 0) / Math.max(0.01, z.slam.tele)), sweetStart: 0.78 };
  }
  if (st === 'sweepTele' && z.sweep) {
    return { mode: 'dodge', name: sn.sweep, hint: '등 뒤로 일섬', f: clamp01((z.stateT || 0) / Math.max(0.01, z.sweep.tele)), sweetStart: 0.78 };
  }
  if (st === 'volleyTele') {
    const dur = z.volleyTele || P.volley.tele;
    return { mode: 'dodge', name: '살부적 난사', hint: '금빛 부적은 탭 반사!', f: clamp01((z.stateT || 0) / Math.max(0.01, dur)), sweetStart: 0.78 };
  }
  if (st === 'mimicTele' && z.mimic) {
    return { mode: 'dodge', name: '궤적 흉내', hint: '직각으로 일섬 회피', f: clamp01((z.mimic.t || 0) / Math.max(0.01, z.mimic.tele)), sweetStart: 0.78 };
  }
  if (st === 'clones') {
    return { mode: 'break', name: '환영 분신', hint: '빛나는 진짜 본체를 일섬!', f: clamp01(1 - (z.stateT || 0) / Math.max(0.01, P.clones.t)), sweetStart: 0.85 };
  }
  if (st === 'veil') {
    return { mode: 'break', name: '어둠 은신', hint: '비취 물결 쪽으로 베기', f: clamp01(1 - (z.stateT || 0) / Math.max(0.01, P.veil.t)), sweetStart: 0.85 };
  }
  if (st === 'shuffle' && z.shuffle) {
    return {
      mode: 'break', name: '무늬 뒤섞기',
      hint: z.shuffle.gold > 0 ? '★ 지금 베어 고정!' : '금빛 순간 포착!',
      f: clamp01(1 - (z.stateT || 0) / Math.max(0.01, z.shuffle.dur)),
      sweetStart: 0.8, sweetOpen: z.shuffle.gold > 0
    };
  }
  if (st === 'donut' && z.donut) {
    return {
      mode: 'dodge', name: '도넛 결계',
      hint: z.donut.safeInside ? '안쪽 청록 혼령으로 일섬!' : '바깥 청록 혼령으로 일섬!',
      f: clamp01((z.stateT || 0) / Math.max(0.01, z.donut.dur)),
      sweetStart: 0.78
    };
  }
  if (st === 'soak' && z.soak) {
    let remCount = 0;
    let p0 = null;
    const pillars = z.soak.pillars || [];
    for (let i = 0; i < pillars.length; i++) {
      if (!pillars[i].done) {
        if (!p0) p0 = pillars[i];
        remCount++;
      }
    }
    const f = p0 ? clamp01((p0.t || 0) / Math.max(0.01, p0.dur)) : 1;
    return { mode: 'soak', name: '결계 기둥', hint: '결계 기둥을 일섬으로 파괴! (' + remCount + '남음)', f: f, sweetStart: 0.72 };
  }
  if (st === 'gaze' && z.gaze) {
    return { mode: 'dodge', name: '붉은 시선', hint: '보스 등 뒤로 꺾어 일섬!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.gaze.dur)), sweetStart: 0.78 };
  }
  if (st === 'pizza' && z.pizza) {
    return { mode: 'dodge', name: '부채꼴 절단', hint: '청록 안전 칸으로 일섬!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.pizza.dur)), sweetStart: 0.78 };
  }
  if (st === 'wardRing' && z.wardRing) {
    return { mode: 'dodge', name: '저주 혈석 진', hint: '혈석 사이로 꺾어 파고들기!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.wardRing.dur)), sweetStart: 0.78 };
  }
  if (st === 'crossSlash' && z.crossSlash) {
    return { mode: 'dodge', name: '십자 검기 난무', hint: '교차 검기 빈 칸으로 꺾어 회피!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.crossSlash.dur)), sweetStart: 0.76 };
  }
  if (st === 'meteor' && z.meteor) {
    return { mode: 'dodge', name: '낙화 연쇄 장판 ' + ((z.meteor.idx || 0) + 1) + '/3', hint: '3연속 낙하 장판을 일섬으로 회피!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.meteor.dur)), sweetStart: 0.76 };
  }
  if (st === 'safetyDance' && z.safetyDance) {
    return { mode: 'dodge', name: '삼재 파동 ' + ((z.safetyDance.step || 0) + 1) + '/3', hint: '초록 안전 띠로 일섬 이동!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.safetyDance.dur)), sweetStart: 0.75 };
  }
  if (st === 'soulOrbs' && z.soulOrbs) {
    return { mode: 'parry', name: '원혼 흡수 (' + (z.soulOrbs.cut || 0) + '/' + (z.soulOrbs.total || 3) + ')', hint: '보스로 모이는 붉은 구슬을 꺾기 일섬으로 차단!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.soulOrbs.dur)), sweetStart: 0.78 };
  }
  if (st === 'vortexPull' && z.vortexPull) {
    return { mode: 'dodge', name: '흑월 흡인', hint: '빨려들기 전에 바깥 비취 원 밖으로 일섬 탈출!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.vortexPull.dur)), sweetStart: 0.76 };
  }
  if (st === 'laserSweep' && z.laserSweep) {
    const ls = z.laserSweep;
    const isWarn = (z.stateT || 0) < ls.warn;
    return { mode: 'dodge', name: '선풍 검기', hint: isWarn ? '붉은 검기 예고 — 측면으로 이동!' : '회전 검기를 따라 보스 주위로 일섬!', f: clamp01((z.stateT || 0) / Math.max(0.01, ls.warn + ls.sweepDur)), sweetStart: 0.75 };
  }
  if (st === 'losBlast' && z.losBlast) {
    return { mode: 'dodge', name: '혈월 멸살', hint: '석비 뒤 초록 엄폐 그림자로 일섬!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.losBlast.dur)), sweetStart: 0.76 };
  }
  if (st === 'chainStake' && z.chainStake) {
    return { mode: 'parry', name: '연쇄 낙뢰 (' + (z.chainStake.cut || 0) + '/2)', hint: '번개 말뚝 2개를 꺾기 일섬으로 절단!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.chainStake.dur)), sweetStart: 0.76 };
  }
  if (st === 'rhythm' && z.rhythm) {
    const dur = z.rhythm.beats[z.rhythm.idx] || 0.6;
    const rem = dur - z.rhythm.t;
    return {
      mode: 'parry',
      name: '삼연격 ' + (z.rhythm.idx + 1) + '/3',
      hint: '박자에 맞춰 탭! (' + (z.rhythm.ok || 0) + '/3)',
      f: clamp01(z.rhythm.t / Math.max(0.01, dur)),
      sweetStart: 0.62,
      sweetOpen: rem <= 0.24 && rem >= -0.06
    };
  }
  if (st === 'tether' && z.tether) {
    return { mode: 'dodge', name: '혈사슬 결속', hint: '외곽으로 일섬해 사슬 절단!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.tether.dur)), sweetStart: 0.75 };
  }
  if (st === 'kiai' && z.kiai) {
    return { mode: 'parry', name: '기합 파동', hint: z.kiai.open ? '지금 탭으로 받아치기!' : '금빛 순간에 탭!', f: clamp01((z.stateT || 0) / Math.max(0.01, z.kiai.t)), sweetStart: 0.75, sweetOpen: !!z.kiai.open };
  }
  if (st === 'chant' && z.chant) {
    const dur = z.chantT || (P && P.chant && P.chant.t) || 4.5;
    return { mode: 'break', name: '영창 저지', hint: '뜬 무늬 순서대로 베기!', f: clamp01(1 - (z.stateT || 0) / Math.max(0.01, dur)), sweetStart: 0.85 };
  }
  if (st === 'clash' && z.clash) {
    return { mode: 'break', name: '합 겨루기 ' + ((z.clash.i || 0) + 1) + '/' + (z.clash.need || 3), hint: '뜬 무늬를 즉시 그어 파훼!', f: clamp01((z.clash.t || 0) / Math.max(0.01, z.clash.win || 1.2)), sweetStart: 0.7 };
  }
  if (st === 'seal') {
    const dur = (P && P.seal && P.seal.t) || 3.5;
    return { mode: 'break', name: '봉인 마무리', hint: '별(⛤) 무늬를 그려 봉인!', f: clamp01(1 - (z.stateT || 0) / Math.max(0.01, dur)), sweetStart: 0.8 };
  }
  return null;
}

/* v1.22: 보스 회전 혼령 3개 제스처 배정 — 보스 현재 무늬와 겹치지 않고 3개끼리도 서로 중복 불가 */
export function pickBossOrbitShapes(bossShape, stagePool, combatShapes, extraShapes) {
  const combat = (combatShapes && combatShapes.length) ? combatShapes : ['hline', 'vline', 'vee', 'bolt'];
  const extra = (extraShapes && extraShapes.length) ? extraShapes : ['tri', 'square', 'spiral'];
  const pool = (stagePool && stagePool.length) ? stagePool : combat;
  const banned = bossShape || '';
  const picked = [];
  const tryAdd = (s) => {
    if (!s || s === 'circle' || s === banned || picked.indexOf(s) >= 0) return;
    picked.push(s);
  };
  for (let i = 0; i < pool.length && picked.length < 3; i++) tryAdd(pool[i]);
  for (let i = 0; i < combat.length && picked.length < 3; i++) tryAdd(combat[i]);
  for (let i = 0; i < extra.length && picked.length < 3; i++) tryAdd(extra[i]);
  return picked;
}

/* v1.22: 기믹 전용 혼령 제스처 배정 — 보스·회전 혼령·기존 기믹 혼령과 겹치지 않는 무늬 우선 */
export function pickZoneSpiritShape(preferredShape, usedShapes, stagePool, combatShapes, extraShapes) {
  const combat = (combatShapes && combatShapes.length) ? combatShapes : ['hline', 'vline', 'vee', 'bolt'];
  const extra = (extraShapes && extraShapes.length) ? extraShapes : ['tri', 'square', 'spiral'];
  const pool = (stagePool && stagePool.length) ? stagePool : combat;
  const used = new Set(usedShapes || []);
  const ordered = [];
  const pushU = (s) => { if (s && s !== 'circle' && ordered.indexOf(s) < 0) ordered.push(s); };
  if (preferredShape) pushU(preferredShape);
  pool.forEach(pushU);
  combat.forEach(pushU);
  extra.forEach(pushU);
  for (let i = 0; i < ordered.length; i++) {
    if (!used.has(ordered[i])) return ordered[i];
  }
  return ordered[0] || 'hline';
}
