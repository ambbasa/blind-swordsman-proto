import { trialHint } from './actTrials.js?v=v701';
import { signatureHint } from './signatureRites.js?v=v701';
import { clamp01 } from './mathUtil.js?v=v701';
import { buildDungeonGimmickBanner } from './dungeonBossGimmicks.js?v=v701';
import { SIGNATURE_PAT_COST, SIGNATURE_PAT_CUE } from './bossSignatureKit.js?v=v701';
import { PHASE3_PAT_COST, PHASE3_PAT_CUE } from './bossPhase3Patterns.js?v=v701';
/* v2/js/modules/bossPatterns.js
 * v1.08: 보스 패턴 지속 시간·예고 색상·스킬 배너·막별 페이즈 전환 연출 데이터 분리 모듈.
 * game.js에서 독립 순수 로직을 추출해 유지보수성과 테스트 가능성을 높인다.
 */

/* 실측한 패턴 지속 시간(초): [예고/핵심 길이, 고정 후딜] */
export const PAT_COST = Object.freeze({
  charge: [1.0, 0.03],
  sweep: [1.1, 0],
  hunterCombo2: [2.6, 1.25],
  hunterCombo3: [3.6, 1.5],
  kiai: [2.3, 0],
  slam: [1.03, 0],
  clones: [5.53, 0],
  veil: [5.03, 0],
  volley: [0.83, 0],
  chant: [4.53, 0],
  shrink: [2.6, 0],
  seal: [2.0, 0],
  clash: [5.4, 0],
  mimic: [1.45, 0],
  shuffle: [5.8, 0],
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
  chainStake: [2.5, 0],
  goldVaultRain: [3.6, 0],
  furnaceOverheat: [2.6, 0],
  baguaMirror: [2.8, 0],
  thunderChainDash: [3.1, 0],
  vermilionWheel: [2.9, 0],
  frostPrismCage: [3.8, 0],
  centipedeVenomRing: [3.6, 0],
  shadowInkAmbush: [2.5, 0],
  ...SIGNATURE_PAT_COST,
  ...PHASE3_PAT_COST
});

/* 패턴별 예고 색 계열(red: 회피 · gold: 패링/소크 · jade: 파훼/안전지대) */
export const PAT_CUE = Object.freeze({
  charge: 'red',
  slam: 'red',
  sweep: 'red',
  hunterCombo2: 'red',
  hunterCombo3: 'red',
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
  chainStake: 'gold',
  goldVaultRain: 'jade',
  furnaceOverheat: 'gold',
  baguaMirror: 'jade',
  thunderChainDash: 'red',
  vermilionWheel: 'red',
  frostPrismCage: 'jade',
  centipedeVenomRing: 'jade',
  shadowInkAmbush: 'red',
  ...SIGNATURE_PAT_CUE,
  ...PHASE3_PAT_CUE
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

/* v1.17: 1막(무장) · 2~4막(비무장 맨손/도술) 막별 고유 기본 스킬명 */
export const ACT_SKILL_NAMES = Object.freeze({
  1: Object.freeze({ charge: '언월 쇄도', slam: '열화 내려찍기', sweep: '언월 횡참', waveHit: '언월 검기에 베였습니다.', sweepHit: '언월 횡참에 베였습니다.' }),
  2: Object.freeze({ charge: '설풍 돌진', slam: '설산 파쇄장', sweep: '한빙 장풍', waveHit: '한빙 장풍에 맞았습니다.', sweepHit: '한빙 장풍에 휩쓸렸습니다.' }),
  3: Object.freeze({ charge: '혈월 쇄도', slam: '혈월 내려찍기', sweep: '혈기 횡파', waveHit: '혈기 횡파에 맞았습니다.', sweepHit: '혈기 횡파에 휩쓸렸습니다.' }),
  4: Object.freeze({ charge: '무간 쇄도', slam: '심연 붕괴', sweep: '심연 횡파', waveHit: '심연 횡파에 베였습니다.', sweepHit: '심연 횡파에 휩쓸렸습니다.' })
});
export function getActSkillNames(act) { return ACT_SKILL_NAMES[act] || ACT_SKILL_NAMES[1]; }

/* 보스 스킬명 + 대응 행동(회피/받아치기/파훼/진입/극딜) + WoW DBM식 경보·카운트다운 배너 데이터 생성 */
export function buildBossBannerInfo(z, P, bt, act) {
  if (!z || !z.alive) return null;
  const sn = getActSkillNames(act || 1);
  const st = z.state;
  const stT = z.stateT || 0;
  const rite = z.signature || (z.trial?.props && z.trial);
  if (rite) {
    const hint = signatureHint(rite);
    return { mode: rite.kind === 'sheath' && rite.beat === 1 ? 'parry' : 'dodge',
      sweetOpen: rite.kind === 'sheath' && rite.beat === 1, name: rite.name, hint, wowAlert: hint, stateKey: rite.kind + '_' + rite.beat + '_' + rite.marks,
      f: clamp01(rite.time / rite.duration), rem: Math.max(0, rite.duration - rite.time) };
  }
  if (z.trial) {
    const t = z.trial, action = trialHint(t);
    const isFeintReal = t.kind === 'feint' && t.beat > 0;
    return { mode: t.kind === 'feint' ? (isFeintReal ? 'parry' : 'dodge') : (t.kind === 'seal' ? 'break' : 'dodge'),
      name: t.name, hint: action, wowAlert: action, stateKey: t.kind + '_' + t.beat,
      f: clamp01(stT / t.duration), rem: Math.max(0, t.duration - stT), sweetOpen: isFeintReal };
  }
  if (st === 'dungeonGimmick' && z.dg) {
    const dgB = buildDungeonGimmickBanner(z);
    if (dgB) return dgB;
  }
  if (st === 'inkRite' && z.inkRite) {
    const rite = z.inkRite;
    const recall = rite.beat > rite.blasts;
    const action = recall ? '첫 묵흔 안으로 복귀!' : (rite.beat === 1 ? '첫 자리 기억 · 원 밖으로!' : '두 번째 폭발 · 원 밖으로!');
    return { mode: recall ? 'soak' : 'dodge', name: '묵흔 결계 · 역류 ' + rite.beat + '/' + (rite.blasts + 1),
      hint: action, wowAlert: action, stateKey: 'inkRite_' + z.phase + '_' + rite.beat,
      f: clamp01(stT / rite.duration), rem: Math.max(0, rite.duration - stT) };
  }
  if (st === 'melee' && z.melee && !z.melee.hit) {
    const dur = Math.max(0.01, z.melee.tell || 0.42);
    const open = (dur - stT) <= 0.22;
    return {
      mode: open ? 'parry' : 'dodge',
      name: '보스 근접 베기',
      hint: open ? '지금 탭 패링!' : '금빛 구간에서 탭!',
      wowAlert: open ? '섬광 — 지금 탭 패링!' : '근접 베기 예고!',
      stateKey: 'melee_' + (open ? 'open' : 'wind'),
      f: clamp01(stT / dur),
      rem: Math.max(0, dur - stT),
      sweetStart: 0.48,
      sweetOpen: open
    };
  }
  if (st === 'stun') {
    const dur = Math.max(0.1, z.stunT || (bt && bt.stunT) || 1.2);
    const rem = Math.max(0, dur - stT);
    return {
      mode: 'burn',
      name: '반격 빈틈',
      hint: '지금 극딜!',
      wowAlert: '반격 빈틈 — 지금 극딜!',
      stateKey: 'stun',
      f: clamp01(rem / dur),
      rem: rem,
      sweetStart: 0.0,
      sweetOpen: true
    };
  }
  if (st === 'groggy') {
    const dur = Math.max(0.1, z.groggyDur || (P && P.groggyT) || 2.5);
    const rem = Math.max(0, dur - stT);
    return {
      mode: 'burn', name: '체세 붕괴', hint: '연참!',
      wowAlert: '체세 붕괴 — 표식에 탭!', stateKey: 'groggy',
      f: clamp01(1 - stT / dur), rem: rem, sweetStart: 0.0, sweetOpen: true
    };
  }
  if (st === 'telegraph') {
    const dur = Math.max(0.01, (bt && bt.teleT ? bt.teleT : 1.0) * (z.teleMul || 1));
    return {
      mode: 'dodge', name: sn.charge, hint: '스와이프로 베어 넘겨라',
      wowAlert: '돌진 예고 — 스와이프로 베어 넘겨라', stateKey: 'telegraph',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'slamTele' && z.slam) {
    const dur = Math.max(0.01, z.slam.tele);
    return {
      mode: 'dodge', name: sn.slam, hint: '원 밖 탈출',
      wowAlert: '내려찍기 — 붉은 원 밖으로!', stateKey: 'slamTele',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'sweepTele' && z.sweep) {
    const dur = Math.max(0.01, z.sweep.tele);
    return {
      mode: 'dodge', name: sn.sweep, hint: '보스 등 뒤로',
      wowAlert: '횡참 예고 — 보스 등 뒤로!', stateKey: 'sweepTele',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'volleyTele') {
    const dur = Math.max(0.01, z.volleyTele || (P && P.volley && P.volley.tele) || 1.2);
    return {
      mode: 'parry', name: '살부적 난사', hint: '금빛 부적 탭 반사',
      wowAlert: '살부적 난사 — 금빛은 탭 반사!', stateKey: 'volleyTele',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'mimicTele' && z.mimic) {
    const dur = Math.max(0.01, z.mimic.tele);
    return {
      mode: 'dodge', name: '궤적 흉내', hint: '스와이프로 베어 넘겨라',
      wowAlert: '궤적 돌진 — 스와이프로 베어 넘겨라', stateKey: 'mimicTele',
      f: clamp01((z.mimic.t || 0) / dur), rem: Math.max(0, dur - (z.mimic.t || 0)), sweetStart: 0.78
    };
  }
  if (st === 'clones') {
    const dur = Math.max(0.01, (P && P.clones && P.clones.t) || 4.0);
    return {
      mode: 'break', name: '환영 분신', hint: '진짜 본체 일섬',
      wowAlert: '분신 소환 — 빛나는 본체 일섬!', stateKey: 'clones',
      f: clamp01(1 - stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.85
    };
  }
  if (st === 'veil') {
    const dur = Math.max(0.01, (P && P.veil && P.veil.t) || 3.5);
    return {
      mode: 'break', name: '어둠 은신', hint: '비취 물결 일섬',
      wowAlert: '어둠 은신 — 비취 물결 쪽 일섬!', stateKey: 'veil',
      f: clamp01(1 - stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.85
    };
  }
  if (st === 'shuffle' && z.shuffle) {
    const dur = Math.max(0.01, z.shuffle.dur);
    return {
      mode: 'break', name: '위치 뒤섞기',
      hint: z.shuffle.gold > 0 ? '★ 지금 일섬!' : '금빛 순간 일섬',
      wowAlert: '위치 뒤섞기 — 금빛 순간 일섬!', stateKey: 'shuffle',
      f: clamp01(1 - stT / dur), rem: Math.max(0, dur - stT),
      sweetStart: 0.8, sweetOpen: z.shuffle.gold > 0
    };
  }
  if (st === 'donut' && z.donut) {
    const dur = Math.max(0.01, z.donut.dur);
    const inSafe = !!z.donut.safeInside;
    return {
      mode: 'dodge', name: '도넛 결계',
      hint: inSafe ? '안쪽 안전지대로' : '바깥으로 탈출',
      wowAlert: inSafe ? '도넛 결계 — 보스 안쪽으로!' : '도넛 결계 — 원 바깥으로 탈출!',
      stateKey: 'donut_' + (inSafe ? 'in' : 'out'),
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT),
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
    const dur = p0 ? Math.max(0.01, p0.dur) : 1;
    const pt = p0 ? (p0.t || 0) : dur;
    return {
      mode: 'soak', name: '결계 기둥', hint: '기둥 파괴 (' + remCount + '개)',
      wowAlert: '결계 기둥 — 일섬으로 파괴!', stateKey: 'soak',
      f: clamp01(pt / dur), rem: Math.max(0, dur - pt), sweetStart: 0.72
    };
  }
  if (st === 'gaze' && z.gaze) {
    const dur = Math.max(0.01, z.gaze.dur);
    return {
      mode: 'dodge', name: '붉은 시선', hint: '보스 등 뒤로',
      wowAlert: '붉은 시선 — 보스 등 뒤로!', stateKey: 'gaze',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'pizza' && z.pizza) {
    const dur = Math.max(0.01, z.pizza.dur);
    return {
      mode: 'dodge', name: '부채꼴 절단', hint: '청록 칸으로',
      wowAlert: '부채꼴 절단 — 청록 칸으로!', stateKey: 'pizza_' + (z.pizza.oddDanger ? '1' : '0'),
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'wardRing' && z.wardRing) {
    const dur = Math.max(0.01, z.wardRing.dur);
    return {
      mode: 'dodge', name: '저주 혈석 진', hint: '혈석 사이 돌파',
      wowAlert: '저주 혈석 진 — 혈석 피해 이동!', stateKey: 'wardRing',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'crossSlash' && z.crossSlash) {
    const dur = Math.max(0.01, z.crossSlash.dur);
    return {
      mode: 'dodge', name: '십자 검기 난무', hint: '빈 칸으로 일섬',
      wowAlert: '십자 검기 — 빈 칸으로 일섬!', stateKey: 'crossSlash',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.76
    };
  }
  if (st === 'meteor' && z.meteor) {
    const dur = Math.max(0.01, z.meteor.dur);
    const step = (z.meteor.idx || 0) + 1;
    return {
      mode: 'dodge', name: '낙화 연쇄 장판 ' + step + '/3', hint: '원 밖 이탈',
      wowAlert: '낙화 장판 ' + step + '/3 — 원 밖 이탈!', stateKey: 'meteor_' + step,
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.76
    };
  }
  if (st === 'safetyDance' && z.safetyDance) {
    const dur = Math.max(0.01, z.safetyDance.dur);
    const step = (z.safetyDance.step || 0) + 1;
    return {
      mode: 'dodge', name: '삼재 파동 ' + step + '/3', hint: '초록 띠로 이동',
      wowAlert: '삼재 파동 ' + step + '/3 — 초록 띠로!', stateKey: 'safetyDance_' + step,
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.75
    };
  }
  if (st === 'soulOrbs' && z.soulOrbs) {
    const dur = Math.max(0.01, z.soulOrbs.dur);
    return {
      mode: 'parry', name: '원혼 흡수 (' + (z.soulOrbs.cut || 0) + '/' + (z.soulOrbs.total || 3) + ')', hint: '붉은 구슬 차단',
      wowAlert: '원혼 흡수 — 붉은 구슬 차단!', stateKey: 'soulOrbs',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.78
    };
  }
  if (st === 'vortexPull' && z.vortexPull) {
    const dur = Math.max(0.01, z.vortexPull.dur);
    return {
      mode: 'dodge', name: '흑월 흡인', hint: '바깥으로 탈출',
      wowAlert: '흑월 흡인 — 바깥으로 탈출!', stateKey: 'vortexPull',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.76
    };
  }
  if (st === 'laserSweep' && z.laserSweep) {
    const ls = z.laserSweep;
    const isWarn = stT < ls.warn;
    const tot = Math.max(0.01, ls.warn + ls.sweepDur);
    return {
      mode: 'dodge', name: '선풍 검기',
      hint: isWarn ? '붉은 점선 예고 — 측면으로 피하세요!' : '회전 검기를 따라 보스 주위로 일섬!',
      wowAlert: isWarn ? '선풍 검기 — 스와이프로 베어 넘겨라' : '회전 검기 — 따라 돌며 일섬!',
      stateKey: 'laserSweep_' + (isWarn ? 'w' : 's'),
      f: clamp01(stT / tot), rem: Math.max(0, tot - stT), sweetStart: 0.75
    };
  }
  if (st === 'losBlast' && z.losBlast) {
    const dur = Math.max(0.01, z.losBlast.dur);
    return {
      mode: 'soak', name: '혈월 멸살', hint: '즉사급 광역 — 석비 뒤 초록 그림자로 엄폐!',
      wowAlert: '혈월 멸살 — 석비 뒤로 숨기!', stateKey: 'losBlast',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.76
    };
  }
  if (st === 'chainStake' && z.chainStake) {
    const dur = Math.max(0.01, z.chainStake.dur);
    return {
      mode: 'break', name: '연쇄 낙뢰 (' + (z.chainStake.cut || 0) + '/2)', hint: '푸른 번개 말뚝 2개를 일섬으로 절단!',
      wowAlert: '연쇄 낙뢰 — 번개 말뚝 절단!', stateKey: 'chainStake',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.76
    };
  }
  if (st === 'rhythm' && z.rhythm) {
    const dur = Math.max(0.01, z.rhythm.beats[z.rhythm.idx] || 0.6);
    const rem = dur - z.rhythm.t;
    return {
      mode: 'parry',
      name: '삼연격 ' + (z.rhythm.idx + 1) + '/3',
      hint: '옥빛 링이 겹치는 순간 화면 탭 패링! (' + (z.rhythm.ok || 0) + '/3)',
      wowAlert: '삼연격 — 박자에 맞춰 탭!',
      stateKey: 'rhythm',
      f: clamp01(z.rhythm.t / dur),
      rem: Math.max(0, rem),
      sweetStart: 0.64,
      sweetOpen: rem <= 0.34 && rem >= -0.10
    };
  }
  if (st === 'tether' && z.tether) {
    const dur = Math.max(0.01, z.tether.dur);
    return {
      mode: 'dodge', name: '혈사슬 결속', hint: '보스 반대 외곽으로 멀리 일섬해 사슬 끊기!',
      wowAlert: '혈사슬 결속 — 외곽으로 끊기!', stateKey: 'tether',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.75
    };
  }
  if (st === 'kiai' && z.kiai) {
    const dur = Math.max(0.01, z.kiai.t);
    return {
      mode: 'parry', name: '기합 파동',
      hint: z.kiai.open ? '★ 지금 화면을 탭해 받아치기!' : '금빛 순간에 화면 탭 패링!',
      wowAlert: '기합 파동 — 금빛 순간 탭!', stateKey: 'kiai',
      f: clamp01(stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.75, sweetOpen: !!z.kiai.open
    };
  }
  if (st === 'chant' && z.chant) {
    const dur = Math.max(0.01, z.chantT || (P && P.chant && P.chant.t) || 4.5);
    return {
      mode: 'break', name: '영창 저지', hint: '보스 주위 영창 혼령을 순서대로 일섬!',
      wowAlert: '영창 시작 — 혼령 일섬 저지!', stateKey: 'chant',
      f: clamp01(1 - stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.85
    };
  }
  if (st === 'clash' && z.clash) {
    const dur = Math.max(0.01, z.clash.win || 1.2);
    return {
      mode: 'break', name: '합 겨루기 ' + ((z.clash.i || 0) + 1) + '/' + (z.clash.need || 3),
      hint: '보스를 향해 즉시 일섬해 합 받아치기!',
      wowAlert: '합 겨루기 — 즉시 일섬!', stateKey: 'clash',
      f: clamp01((z.clash.t || 0) / dur), rem: Math.max(0, dur - (z.clash.t || 0)), sweetStart: 0.7
    };
  }
  if (st === 'seal') {
    const dur = Math.max(0.01, (P && P.seal && P.seal.t) || 3.5);
    return {
      mode: 'seal', name: '봉인 마무리', hint: '무릎 꿇은 보스를 일섬해 봉인하세요!',
      wowAlert: '봉인 찬스 — 보스 마무리 일섬!', stateKey: 'seal',
      f: clamp01(1 - stT / dur), rem: Math.max(0, dur - stT), sweetStart: 0.8
    };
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
