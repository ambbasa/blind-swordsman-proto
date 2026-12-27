import { CODEX_MILESTONES } from '../meta.js';
import { ARCHIVED_EVOLUTIONS, REQUIRED_EVOLUTIONS } from './upgrades.js';
import { STAGES, ACT_NAMES } from './stages.js';
import { STORY_CUTSCENES, STORY_ORDER } from './storyData.js';
import { PAT_CODE, patternGimmickIconOf } from './bossCatalog.js';
import { DUNGEON_BOSS_PROFILES } from './dungeonLoadout.js?v=v639';

export const CODEX_SPECIES = [
  ['hero', '심안'],
  ['baekgol_skeleton', '백골 무사'],
  ['jangseung_stone', '장승 석인'],
  ['gwibul_bomber', '귀불'],
  ['bulgasari_charger', '불가사리'],
  ['changgui_zombie', '창귀'],
  ['cheonyeo_ghost', '처녀귀신'],
  ['samjoko', '삼족오'],
  ['dalgyalgwishin', '달걀귀신'],
  ['mudang_wraith', '무당 원혼'],
  ['susal_ghost', '수살귀'],
  ['jangsanbeom', '장산범'],
  ['ash_gatekeeper_midboss', '1장 재 문지기'],
  ['gate_wraith_midboss', '2장 성문의 문지기'],
  ['bamboo_wailer_midboss', '3장 대숲의 울음'],
  ['dokkaebi_boss', '1막 도깨비'],
  ['bell_pagoda_midboss', '5장 탑을 감은 안개'],
  ['frost_monk_midboss', '6장 눈 밑의 중'],
  ['gnarled_treant_midboss', '7장 고목에 깃든 것'],
  ['gumiho_boss', '2막 구미호'],
  ['bloodstone_priest_midboss', '9장 혈석을 문 자'],
  ['bone_ferryman_midboss', '10장 뼈의 뱃사공'],
  ['bloodmoon_archer_midboss', '11장 성벽의 활잡이'],
  ['jeoseung_boss', '3막 저승사자'],
  ['abyss_warden_midboss', '13장 무간의 수문장'],
  ['oblivion_oar_midboss', '14장 망각의 사공'],
  ['obsidian_general_midboss', '15장 칠흑의 장수'],
  ['imugi_king_boss', '4막 이무기'],
  ['dungeon_vault', '비경 금고지기'],
  ['dungeon_furnace', '비경 화로귀'],
  ['dungeon_archive', '비경 서고지기'],
  ['dungeon_trial_flash', '시련 섬광'],
  ['dungeon_trial_flame', '시련 업화'],
  ['dungeon_trial_frost', '시련 만년설'],
  ['dungeon_trial_poison', '시련 맹독'],
  ['dungeon_trial_shadow', '시련 묵영']
];

export const CODEX_ANIM_KO = {
  idle: '기본 자세',
  walk: '걸음',
  attack: '공격',
  slam: '내려찍기',
  cast: '기공 시전',
  hit: '피격',
  stagger: '자세 붕괴',
  slash: '일섬',
  death: '사망'
};

export const CODEX_TABS = [
  ['mon', '도감'],
  ['story', '이야기'],
  ['pat', '진화·기믹']
];

export const CODEX_FILTERS = [
  ['all', '전체'],
  ['mon', '일반'],
  ['midboss', '중간보스'],
  ['boss', '보스'],
  ['dungeon', '비경']
];

const EXISTING_MONSTER_PORTRAITS = new Set([
  'baekgol_skeleton',
  'jangseung_stone',
  'gwibul_bomber',
  'bulgasari_charger',
  'changgui_zombie',
  'cheonyeo_ghost',
  'samjoko',
  'dalgyalgwishin',
  'mudang_wraith',
  'susal_ghost',
  'jangsanbeom'
]);

const BOSS_PORTRAIT_OVERRIDES = {
  dokkaebi_boss: 'portrait_dokkaebi',
  gumiho_boss: 'portrait_gumiho',
  jeoseung_boss: 'portrait_jeoseung',
  imugi_king_boss: 'portrait_imugi'
};

export function codexSpeciesCategoryOf(sp) {
  if (sp === 'hero') return 'all';
  if (sp.indexOf('dungeon_') === 0) return 'dungeon';
  if (/_midboss$/.test(sp)) return 'midboss';
  if (/_boss$/.test(sp)) return 'boss';
  return 'mon';
}

export function codexFilterSpecies(filter) {
  const f = filter || 'all';
  if (f === 'all') return CODEX_SPECIES.slice();
  return CODEX_SPECIES.filter(function (it) {
    return codexSpeciesCategoryOf(it[0]) === f;
  });
}

export function codexCycleSpecies(list, currentSp, delta) {
  if (!list || !list.length) return currentSp || 'hero';
  const idx = list.findIndex(function (it) { return it[0] === currentSp; });
  const base = idx >= 0 ? idx : 0;
  const next = (base + (delta || 0) + list.length) % list.length;
  return list[next][0];
}

export function codexPortraitPathOf(sp) {
  if (sp === 'hero') return 'assets/portraits/portrait_hero.webp?v=v639';
  if (sp.indexOf('dungeon_') === 0) return 'assets/portraits/portrait_' + sp + '.webp?v=v639';
  if (BOSS_PORTRAIT_OVERRIDES[sp]) return 'assets/portraits/' + BOSS_PORTRAIT_OVERRIDES[sp] + '.webp?v=v639';
  if (/_midboss$/.test(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v639';
  if (EXISTING_MONSTER_PORTRAITS.has(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v639';
  return null;
}

const CODEX_SPECIES_INFO = {
  hero: { cat: '주인공', grade: '주인공', appear: '전 장 출전', lore: '두 눈을 감고 먹빛 기운과 소리만으로 적의 빈틈을 베어내는 맹인 검객.', trait: '심안 일섬으로 적의 기운과 빈틈을 꿰뚫는 맹인 검객', monKey: null, stageId: null },
  baekgol_skeleton: { cat: '귀물', grade: '일반', appear: '제1막 · 1장~', lore: '잿빛 전장에 버려진 병사의 뼈가 원념으로 일어나 검을 쥔 망자.', trait: '뼈 투척 넉백 · 근접 일섬 연타에 취약', monKey: 'imp', stageId: null },
  jangseung_stone: { cat: '귀물', grade: '일반', appear: '제1막 · 3장~', lore: '마을을 지키던 돌장승이 검은 안개에 물들어 길을 막는 수호귀.', trait: '결계 진동 시 일섬 파쇄 → 주변 귀물 일괄 기절', monKey: 'stone', stageId: null },
  gwibul_bomber: { cat: '귀물', grade: '일반', appear: '제2막 · 6장~', lore: '전란의 재에서 피어난 푸른 도깨비불이 산 자를 향해 쇄도한다.', trait: '근접 자폭 귀화 · 접근 전 일섬 선제 처치 유리', monKey: 'bomber', stageId: null },
  bulgasari_charger: { cat: '귀물', grade: '일반', appear: '제1막 · 2장~', lore: '쇠를 먹고 자란 괴수가 묵직한 갑각으로 정면의 검격을 받아낸다.', trait: '정면 피해 경감 · 배후 일섬 1.45배 약점', monKey: 'brute', stageId: null },
  changgui_zombie: { cat: '귀물', grade: '일반', appear: '제2막 · 5장~', lore: '범에게 물린 혼령이 안개 너머에서 굶주린 발톱으로 덮쳐온다.', trait: '안개 밖 고속 돌진 · 횡베기 저지에 취약', monKey: 'charger', stageId: null },
  cheonyeo_ghost: { cat: '귀물', grade: '일반', appear: '제2막 · 5장~', lore: '맺힌 한을 품은 원혼이 흰 소복 자락과 함께 원념의 탄막을 흩뿌린다.', trait: '원한 탄막 · 투사체 틈새 파고들기 유효', monKey: 'thrower', stageId: null },
  samjoko: { cat: '귀물', grade: '일반', appear: '제2막 · 5장~', lore: '검게 탄 태양의 세 발 까마귀가 상공에서 불씨를 떨어뜨린다.', trait: '공중 급강하 화염 · 낙하 직후 경직이 약점', monKey: 'thrower', stageId: null },
  dalgyalgwishin: { cat: '귀물', grade: '일반', appear: '제1막 · 3장~', lore: '이목구비 없는 얼굴로 첫 일격을 미끄러지듯 흘려보내는 요괴.', trait: '첫 타 1회 회피 · 다단 연섬·화염 지속 피해 유효', monKey: 'elite', stageId: null },
  mudang_wraith: { cat: '귀물', grade: '일반', appear: '제2막 · 8장~', lore: '방울 소리로 원혼 부적을 불러내어 전장을 저주로 물들인다.', trait: '원혼 부적 소환 · 시전 중 파세 타격으로 차단', monKey: 'clone', stageId: null },
  susal_ghost: { cat: '귀물', grade: '일반', appear: '제1막 · 1장~', lore: '차가운 강바닥에서 기어 나와 산 자의 발목을 흑수로 붙든다.', trait: '흑수 웅덩이 둔화 · 장판 밖 측면 선회 공략', monKey: 'imp', stageId: null },
  jangsanbeom: { cat: '귀물', grade: '일반', appear: '제1막 · 2장~', lore: '사람의 목소리를 흉내 내며 측면에서 도약해 목덜미를 노린다.', trait: '측면 우회 도약 · 착지 후 빈틈 일섬 치명', monKey: 'brute', stageId: null },
  ash_gatekeeper_midboss: { cat: '1막 중간보스', grade: '중간보스', appear: '제1막 · 1장', lore: '불탄 장터의 어귀를 지키는 재의 수문장.', trait: '재의 방패와 전방 내려찍기 · 배후 빈틈 공략', monKey: null, stageId: 1 },
  gate_wraith_midboss: { cat: '1막 중간보스', grade: '중간보스', appear: '제1막 · 2장', lore: '닫힌 성문에 묶여 길을 지나는 자를 심판하는 원혼.', trait: '성문 원혼 소환 · 분신 정리 후 본체 파세', monKey: null, stageId: 2 },
  bamboo_wailer_midboss: { cat: '1막 중간보스', grade: '중간보스', appear: '제1막 · 3장', lore: '바람 부는 대숲 사이로 날카로운 울음과 참격을 퍼뜨리는 귀물.', trait: '대숲 참격 파동 · 예고선 직각 회피 후 반격', monKey: null, stageId: 3 },
  dokkaebi_boss: { cat: '1막 대보스', grade: '대보스', appear: '제1막 · 4장 결전', lore: '천둥 같은 방망이로 잿빛 고을을 뒤흔드는 우두머리 도깨비.', trait: '방망이 내려찍기·충격파 · 금빛 예고 받아치기 핵심', monKey: null, stageId: 4 },
  bell_pagoda_midboss: { cat: '2막 중간보스', grade: '중간보스', appear: '제2막 · 5장', lore: '깨진 종탑의 울림을 안개 파동으로 바꾸는 탑의 원령.', trait: '종소리 안개 파동 · 파동 직후 경직 타격', monKey: null, stageId: 5 },
  frost_monk_midboss: { cat: '2막 중간보스', grade: '중간보스', appear: '제2막 · 6장', lore: '만년설 아래 얼어붙은 염불을 외는 설산의 파계승.', trait: '빙결 장판·한기 쇄도 · 화염·섬광 연섬 유효', monKey: null, stageId: 6 },
  gnarled_treant_midboss: { cat: '2막 중간보스', grade: '중간보스', appear: '제2막 · 7장', lore: '피와 먹물을 머금고 뒤틀린 고목의 정령.', trait: '뿌리 속박 · 붉은 장판 이탈 후 코어 집중', monKey: null, stageId: 7 },
  gumiho_boss: { cat: '2막 대보스', grade: '대보스', appear: '제2막 · 8장 결전', lore: '아홉 꼬리의 여우불과 환영으로 심안을 시험하는 천년 구미호.', trait: '여우불 연사·매혹 분신 · 진짜 본체 간파가 핵심', monKey: null, stageId: 8 },
  bloodstone_priest_midboss: { cat: '3막 중간보스', grade: '중간보스', appear: '제3막 · 9장', lore: '혈석 제단에 산 제물을 바쳐 힘을 모으는 사교의 제사장.', trait: '혈석 제단 흡혈 · 제단 파괴로 강화 차단', monKey: null, stageId: 9 },
  bone_ferryman_midboss: { cat: '3막 중간보스', grade: '중간보스', appear: '제3막 · 10장', lore: '황천의 나루에서 망자의 노를 휘두르는 뼈의 뱃사공.', trait: '망자의 노 휩쓸기 · 전진 베기 후 측면 반격', monKey: null, stageId: 10 },
  bloodmoon_archer_midboss: { cat: '3막 중간보스', grade: '중간보스', appear: '제3막 · 11장', lore: '붉은 달 아래 성벽에서 한 치의 오차 없이 화살을 당기는 사수.', trait: '혈월 저격 화살 · 직선 예고선 회피 후 급접근', monKey: null, stageId: 11 },
  jeoseung_boss: { cat: '3막 대보스', grade: '대보스', appear: '제3막 · 12장 결전', lore: '명부의 사슬과 사혼 참격으로 망자의 명을 거두는 저승사자.', trait: '명부 사슬·사혼 참격 · 연속 받아치기 후 그로기 폭딜', monKey: null, stageId: 12 },
  abyss_warden_midboss: { cat: '4막 중간보스', grade: '중간보스', appear: '제4막 · 13장', lore: '무간의 회랑을 무거운 갑주로 짓밟는 심연의 수문장.', trait: '무간 중갑 돌진 · 벽면 충돌 유도 시 자세 붕괴', monKey: null, stageId: 13 },
  oblivion_oar_midboss: { cat: '4막 중간보스', grade: '중간보스', appear: '제4막 · 14장', lore: '기억을 지우는 검은 물결을 일으키는 망각의 사공.', trait: '망각의 흑수 파도 · 파도 사잇길 일섬 돌파', monKey: null, stageId: 14 },
  obsidian_general_midboss: { cat: '4막 중간보스', grade: '중간보스', appear: '제4막 · 15장', lore: '칠흑의 누각을 지키며 3연참을 퍼붓는 옛 장수.', trait: '칠흑 연참 · 3연타 끝자락 빈틈 일섬 집중', monKey: null, stageId: 15 },
  imugi_king_boss: { cat: '4막 대보스', grade: '대보스', appear: '제4막 · 16장 최종 결전', lore: '여의주와 뇌전을 품고 승천을 노리는 천년의 대이무기.', trait: '여의주 뇌전·승천 포효 · 비취 예고 파세로 최종 결전', monKey: null, stageId: 16 }
};

export function codexSpeciesDiscovered(sp, save) {
  if (sp === 'hero') return true;
  const codex = (save && save.codex) || {};
  if (sp.indexOf('dungeon_') === 0) {
    const dk = sp.slice('dungeon_'.length);
    const dgId = dk.indexOf('trial_') === 0 ? 'trial' : dk;
    const best = (save && save.dungeons && save.dungeons.bestTier && save.dungeons.bestTier[dgId]) || 0;
    return best > 0 || ((save && save.stage) || 1) >= 3;
  }
  const meta = CODEX_SPECIES_INFO[sp];
  if (meta && meta.stageId) return !!(codex.boss && codex.boss[meta.stageId]);
  if (meta && meta.monKey) return !!(codex.mon && codex.mon[meta.monKey]);
  return false;
}

export function codexSpeciesDetailOf(sp, save, bonusPct) {
  const pair = CODEX_SPECIES.find(function (it) { return it[0] === sp; }) || CODEX_SPECIES[0];
  const id = pair[0];
  const name = pair[1];
  const meta = CODEX_SPECIES_INFO[id];
  const codex = (save && save.codex) || {};
  const category = codexSpeciesCategoryOf(id);
  const seen = codexSpeciesDiscovered(id, save);
  let cat = meta ? meta.cat : '귀물';
  let grade = meta ? meta.grade : '일반';
  let appearTxt = meta ? meta.appear : '전 장 출현';
  let lore = meta ? meta.lore : '어둠 속에서 배회하는 먹빛 귀물.';
  let trait = meta ? meta.trait : '어둠 속에서 배회하는 먹빛 귀물';
  let recordTxt = '기록됨';

  if (id === 'hero') {
    const cleared = Math.max(0, ((save && save.maxStage) || (save && save.stage) || 1) - 1);
    recordTxt = cleared > 0 ? ('최고 ' + cleared + '장 돌파') : '수련 시작';
  } else if (id.indexOf('dungeon_') === 0) {
    const dk = id.slice('dungeon_'.length);
    const bp = DUNGEON_BOSS_PROFILES[dk];
    cat = '비경 수호귀';
    grade = '비경';
    appearTxt = '일일 비경 · ' + (bp ? bp.name : '수호귀');
    lore = bp ? (bp.gimmickTag + '의 시험을 주관하는 비경의 수호귀.') : '일일 비경을 지키는 수호귀.';
    if (bp) trait = bp.gimmickTag + ' · ' + bp.gimmickDesc;
    const dgId = dk.indexOf('trial_') === 0 ? 'trial' : dk;
    const best = (save && save.dungeons && save.dungeons.bestTier && save.dungeons.bestTier[dgId]) || 0;
    recordTxt = best > 0 ? ('최고 ' + best + '단계 돌파') : '도전 대기';
  } else if (meta && meta.stageId) {
    const st = STAGES.find(function (s) { return s.id === meta.stageId; });
    if (st) appearTxt = '제' + Math.ceil(st.id / 4) + '막 · ' + st.id + '장 ' + st.name;
    const br = (save && save.bossRanks && save.bossRanks[String(meta.stageId)]) || null;
    recordTxt = seen ? (br && br.grade ? ('처치 · ' + br.grade + '등급 ' + br.bestSec + '초') : '처치 완료') : '미처치';
  } else if (meta && meta.monKey) {
    recordTxt = seen ? '도감 등재 · 처치 기록' : '미조우';
  }

  return {
    id: id,
    name: name,
    cat: cat,
    category: category,
    grade: grade,
    appearTxt: appearTxt,
    lore: lore,
    trait: trait,
    recordTxt: recordTxt,
    seen: seen,
    bonusTxt: '도감 보너스 엽전 +' + (bonusPct || 0) + '%'
  };
}

export function renderCodexDetailCardHtml(sp, save, bonusPct) {
  const info = codexSpeciesDetailOf(sp, save, bonusPct);
  return '<div class="cx5-detail-head">' +
      '<div class="cx5-detail-title"><b>' + info.name + '</b><span class="cx5-cat-pill cat-' + info.category + '">' + info.cat + '</span></div>' +
      '<span class="cx5-rec-pill' + (info.seen ? ' seen' : '') + '">' + info.recordTxt + '</span>' +
    '</div>' +
    '<div class="cx5-detail-meta"><span>출현 · ' + info.appearTxt + '</span><span>' + info.bonusTxt + '</span></div>' +
    '<div class="cx5-detail-lore">' + info.lore + '</div>' +
    '<div class="cx5-detail-trait"><strong>약점 · 패턴</strong><span>' + info.trait + '</span></div>';
}

let _codexFilter = 'all';

function closeDetailModal(modalEl, stopCodex3d) {
  if (stopCodex3d) { try { stopCodex3d(); } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[codexView]', e); } }
  if (modalEl) {
    modalEl.hidden = true;
    modalEl.classList.remove('open');
    modalEl.innerHTML = '';
  }
}

function openDetailModal(modalEl, species, filteredList, opts) {
  if (!modalEl) return;
  const { save, bonusPct, startCodex3d, playCodexAnim3d, stopCodex3d } = opts;
  const list = filteredList && filteredList.length ? filteredList : CODEX_SPECIES;
  const idx = Math.max(0, list.findIndex(function (it) { return it[0] === species; }));
  const sp = (list[idx] && list[idx][0]) || species || 'hero';
  const info = codexSpeciesDetailOf(sp, save, bonusPct);
  renderCodexView._last3dSp = sp;

  modalEl.innerHTML =
    '<div class="cxm-sheet" role="document">' +
      '<div class="cxm-head">' +
        '<div class="cxm-head-title">' +
          '<span class="cx5-cat-pill cat-' + info.category + '">' + info.grade + '</span>' +
          '<strong id="codexDetailName">' + info.name + '</strong>' +
          '<span class="cxm-idx" id="codexDetailIdx">' + (idx + 1) + ' / ' + list.length + '</span>' +
        '</div>' +
        '<button type="button" id="btnCodexDetailClose" class="cxm-close-btn" aria-label="상세 닫기">✕</button>' +
      '</div>' +
      '<div class="cxm-stage">' +
        '<canvas id="codex3dCanvas"></canvas>' +
        '<button type="button" id="codexAnimBtn" class="codex-3d-anim-btn">모션 재생</button>' +
        '<div class="codex-3d-hint">360° 좌우 드래그</div>' +
      '</div>' +
      '<div class="cx5-detail-card cxm-info" id="codexDetailCard" data-sp="' + sp + '">' +
        renderCodexDetailCardHtml(sp, save, bonusPct) +
      '</div>' +
      '<div class="cxm-nav">' +
        '<button type="button" id="btnCodexDetailPrev" class="btn small cxm-nav-btn" aria-label="이전 귀물">‹ 이전</button>' +
        '<span class="cxm-nav-pos">' + (idx + 1) + ' / ' + list.length + '</span>' +
        '<button type="button" id="btnCodexDetailNext" class="btn small cxm-nav-btn" aria-label="다음 귀물">다음 ›</button>' +
      '</div>' +
    '</div>';

  modalEl.hidden = false;
  modalEl.classList.add('open');

  const closeBtn = modalEl.querySelector('#btnCodexDetailClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', function () { closeDetailModal(modalEl, stopCodex3d); });
  }
  modalEl.onclick = function (e) {
    if (e.target === modalEl) closeDetailModal(modalEl, stopCodex3d);
  };

  let curSp = sp;
  const cv = modalEl.querySelector('#codex3dCanvas');
  const animBtn = modalEl.querySelector('#codexAnimBtn');

  function showSpecies(nextSp) {
    curSp = nextSp;
    renderCodexView._last3dSp = nextSp;
    const nextIdx = Math.max(0, list.findIndex(function (it) { return it[0] === nextSp; }));
    const nextInfo = codexSpeciesDetailOf(nextSp, save, bonusPct);
    const nameEl = modalEl.querySelector('#codexDetailName');
    const idxEl = modalEl.querySelector('#codexDetailIdx');
    const navPosEl = modalEl.querySelector('.cxm-nav-pos');
    const headPill = modalEl.querySelector('.cxm-head-title .cx5-cat-pill');
    const detailEl = modalEl.querySelector('#codexDetailCard');
    if (nameEl) nameEl.textContent = nextInfo.name;
    if (idxEl) idxEl.textContent = (nextIdx + 1) + ' / ' + list.length;
    if (navPosEl) navPosEl.textContent = (nextIdx + 1) + ' / ' + list.length;
    if (headPill) {
      headPill.className = 'cx5-cat-pill cat-' + nextInfo.category;
      headPill.textContent = nextInfo.grade;
    }
    if (detailEl) {
      detailEl.setAttribute('data-sp', nextSp);
      detailEl.innerHTML = renderCodexDetailCardHtml(nextSp, save, bonusPct);
    }
    if (animBtn) animBtn.textContent = '모션 재생';
    if (cv && startCodex3d) {
      try { startCodex3d(cv, nextSp); } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[codexView]', e); }
    }
  }

  const prevBtn = modalEl.querySelector('#btnCodexDetailPrev');
  const nextBtn = modalEl.querySelector('#btnCodexDetailNext');
  if (prevBtn) {
    prevBtn.addEventListener('click', function () {
      showSpecies(codexCycleSpecies(list, curSp, -1));
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function () {
      showSpecies(codexCycleSpecies(list, curSp, 1));
    });
  }
  if (animBtn && playCodexAnim3d) {
    animBtn.addEventListener('click', function () {
      const k = playCodexAnim3d();
      animBtn.textContent = k ? ('모션: ' + (CODEX_ANIM_KO[k] || k)) : '모션 재생';
    });
  }
  if (cv && startCodex3d) {
    try { startCodex3d(cv, curSp); } catch (e) { if (typeof console !== 'undefined' && console.warn) console.warn('[codexView]', e); }
  }
}

export function renderCodexView(opts) {
  const {
    save,
    bodyEl,
    bonusEl,
    milestonesEl,
    tab,
    onTabChange,
    counts,
    bonusPct,
    totalPct,
    evoSlots,
    patSlots,
    patCue,
    isBasePat,
    cardNameOf,
    onClaimMilestone,
    onClaimAllMilestones,
    stopCodex3d,
    onPlayCutscene,
    unlockAllStory
  } = opts;
  if (!bodyEl) return;

  const modalEl = typeof document !== 'undefined' ? document.getElementById('codexDetailModal') : null;
  const openSpeciesOnMount = tab === '3d' ? (opts.initial3dSpecies || renderCodexView._last3dSp || 'hero') : null;
  if (!openSpeciesOnMount) closeDetailModal(modalEl, stopCodex3d);

  if (bonusEl) {
    bonusEl.innerHTML =
      '<div class="codex-summary-bar">' +
        '<span>달성도 <b>' + totalPct + '%</b></span>' +
        '<span>엽전 <b>+' + bonusPct + '%</b></span>' +
      '</div>';
  }

  if (milestonesEl) {
    const claimablePcts = [];
    const pillsHtml = CODEX_MILESTONES.map(function (ms) {
      const done = !!(save.codexClaimed && save.codexClaimed[ms.pct]);
      const ready = !done && totalPct >= ms.pct;
      if (ready) claimablePcts.push(ms.pct);
      return '<button type="button" class="codex-ms-btn' + (done ? ' done' : (ready ? ' ready' : '')) +
        '" data-cmspct="' + ms.pct + '"' + (ready ? '' : ' disabled') + '>' +
        '<b>' + ms.pct + '%</b><span>' + (done ? '완료' : (ready ? '받기' : (ms.coins + '엽전'))) + '</span></button>';
    }).join('');
    const allBtnHtml = '<button type="button" class="btn small ms-all-btn' + (claimablePcts.length ? ' primary' : '') + '" data-cms-all="1"' + (claimablePcts.length ? '' : ' disabled') + '>일괄수령' + (claimablePcts.length ? (' ' + claimablePcts.length) : '') + '</button>';
    milestonesEl.innerHTML = '<div class="ms-pills">' + pillsHtml + '</div>' + allBtnHtml;
    Array.prototype.forEach.call(milestonesEl.querySelectorAll('button[data-cmspct]'), function (btn) {
      btn.addEventListener('click', function () {
        if (onClaimMilestone) onClaimMilestone(+btn.getAttribute('data-cmspct'));
      });
    });
    const allBtn = milestonesEl.querySelector('button[data-cms-all]');
    if (allBtn) {
      allBtn.addEventListener('click', function () {
        if (onClaimAllMilestones) onClaimAllMilestones();
        else if (onClaimMilestone) claimablePcts.forEach(function (p) { onClaimMilestone(p); });
      });
    }
  }

  const defaultTab = 'mon';
  const ctab = (tab === 'mon' || tab === 'story' || tab === 'pat') ? tab : defaultTab;
  const out = [];
  out.push(
    '<div class="codex-tabs" role="tablist" aria-label="도감 분류">' +
    CODEX_TABS.map(function (t) {
      const active = ctab === t[0];
      return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-codextab="' + t[0] + '" class="' + (active ? 'on' : '') + '">' + t[1] + '</button>';
    }).join('') +
    '</div>'
  );

  let filteredList = [];
  if (ctab === 'mon') {
    filteredList = codexFilterSpecies(_codexFilter);
    out.push(
      '<div class="codex-master-wrap">' +
        '<div class="codex-3d-filters" role="group" aria-label="도감 분류 필터">' +
          CODEX_FILTERS.map(function (f) {
            return '<button type="button" class="codex-flt-btn' + (_codexFilter === f[0] ? ' on' : '') + '" data-cflt="' + f[0] + '">' + f[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div class="codex-master-grid" role="list" aria-label="귀물 수집 목록">' +
          filteredList.map(function (it) {
            const sp = it[0], nm = it[1];
            const port = codexPortraitPathOf(sp);
            const cat = codexSpeciesCategoryOf(sp);
            const seen = codexSpeciesDiscovered(sp, save);
            const meta = CODEX_SPECIES_INFO[sp];
            const grade = meta ? meta.grade : (cat === 'dungeon' ? '비경' : '일반');
            const thumbHtml = port
              ? '<img class="cxg-img" src="' + port + '" alt="' + (seen ? nm : '미발견 귀물') + '" width="120" height="120" loading="lazy" decoding="async">'
              : '<span class="cxg-fallback cat-' + cat + '" aria-hidden="true">' + nm.slice(0, 2) + '</span>';
            const displayName = seen ? nm : '???';
            const subHint = seen ? grade : ((meta && meta.stageId) ? (meta.stageId + '장 미조우') : '미조우');
            return '<button type="button" role="listitem" class="codex-grid-card' + (seen ? ' seen' : ' locked') + ' cat-' + cat + '" data-sp="' + sp + '">' +
              '<span class="cxg-art">' +
                thumbHtml +
                '<span class="cxg-badge cat-' + cat + '">' + (seen ? grade : '???') + '</span>' +
              '</span>' +
              '<span class="cxg-name">' + displayName + '</span>' +
              '<span class="cxg-sub">' + subHint + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</div>'
    );
  } else if (ctab === 'story') {
    const seen = (save && save.seenStory) || {};
    const maxUnlocked = Math.max(1, (save && save.stage) || 1);
    for (let a = 1; a <= 4; a++) {
      out.push('<div class="codex-group"><h3>제' + a + '막 · ' + (ACT_NAMES[a] || '') + '</h3><div class="codex-story-list">');
      STORY_ORDER.forEach(function (cid) {
        const sc = STORY_CUTSCENES[cid];
        if (!sc || sc.act !== a) return;
        const unlocked = !!(unlockAllStory || seen[cid] || sc.stageId <= maxUnlocked);
        out.push(
          '<button type="button" class="codex-story-btn' + (unlocked ? '' : ' locked') + '" data-csid="' + cid + '"' + (unlocked ? '' : ' disabled') + '>' +
          '<span class="cs-list-kicker">' + (sc.kicker || '') + '</span>' +
          '<b>' + (unlocked ? sc.title : '??? (장 진행 시 해금)') + '</b>' +
          '<span class="cs-list-act">' + (unlocked ? '다시 보기 ▸' : '잠김') + '</span>' +
          '</button>'
        );
      });
      out.push('</div></div>');
    }
  } else {
    out.push('<div class="codex-group"><h3>보스 6대 핵심 기믹 (예고 색 범례)</h3>' +
      '<div class="cx-cue-legend" aria-label="예고 색 범례">' +
        '<span class="cx-cue-chip cue-jade"><i aria-hidden="true"></i>청록 · 기믹/안전지대</span>' +
        '<span class="cx-cue-chip cue-gold"><i aria-hidden="true"></i>황금 · 패링/파괴</span>' +
        '<span class="cx-cue-chip cue-red"><i aria-hidden="true"></i>적홍 · 치명/회피</span>' +
      '</div><div class="codex-gimmick-list">');
    PAT_CODE.filter(function (p) { return p.slot >= 13 && p.slot <= 18; }).forEach(function (p) {
      const cue = (patCue && patCue[p.id]) || 'jade';
      const ico = patternGimmickIconOf(p.id);
      out.push('<div class="codex-gimmick-cell cue-' + cue + '"><img class="cx-gico" src="assets/icons/' + ico + '.webp?v=v639" alt="' + p.name + '" width="38" height="38"><div><b>' + p.name + '</b><span>' + p.guides.join(' ') + '</span></div></div>');
    });
    out.push('</div></div>');
    out.push('<div class="codex-group"><h3>진화 ' + counts.evo + '/' + evoSlots + '</h3><div class="codex-grid">');
    REQUIRED_EVOLUTIONS.forEach(function (r) {
      const on = !!(save.codex.evo && save.codex.evo[r.key]);
      const matTxt = '재료: ' + (r.a.length ? cardNameOf(r.a[0]) + (r.aLv ? ' Lv' + r.aLv : '') : '종') + ' + ' + cardNameOf(r.b) + (r.bLv ? ' Lv' + r.bLv : '');
      out.push('<div class="codex-cell' + (on ? ' on' : ' unknown') + '"><b>' + (on ? r.name : r.name + ' (미발견)') + '</b><span>' + matTxt + (r.desc ? ' · ' + r.desc : '') + '</span></div>');
    });
    out.push('</div></div>');
    out.push('<div class="codex-group"><h3>기본 패턴 ' + counts.pat + '/' + patSlots + '</h3><div class="codex-grid">');
    PAT_CODE.filter(function (p) { return isBasePat(p.id); }).forEach(function (p) {
      const on = !!(save.codex.pat && save.codex.pat[p.id]);
      out.push('<div class="codex-cell' + (on ? ' on' : ' unknown') + '"><b>' + (on ? p.name : '???') + '</b><span>' + (on ? p.guides[0] : '') + '</span></div>');
    });
    out.push('</div></div>');
    const archived = PAT_CODE.filter(p => ['chant', 'veil', 'shrink', 'seal'].includes(p.id) && save.codex.pat?.[p.id]).map(p => p.name);
    for (const r of ARCHIVED_EVOLUTIONS) if (save.codex.evo?.[r.key]) archived.push(r.name);
    if (archived.length) out.push('<div class="codex-group"><h3>지난 기록 · 달성도 제외</h3><p>' + archived.join(' · ') + '</p></div>');
  }

  bodyEl.innerHTML = out.join('');

  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-csid]'), function (sb) {
    sb.addEventListener('click', function () {
      const cid = sb.getAttribute('data-csid');
      if (cid && onPlayCutscene) onPlayCutscene(cid);
    });
  });

  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-codextab]'), function (tb) {
    tb.addEventListener('click', function () {
      const next = tb.getAttribute('data-codextab') || defaultTab;
      if (next === ctab) return;
      closeDetailModal(modalEl, stopCodex3d);
      if (onTabChange) onTabChange(next);
    });
  });

  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-cflt]'), function (fb) {
    fb.addEventListener('click', function () {
      _codexFilter = fb.getAttribute('data-cflt') || 'all';
      renderCodexView(opts);
    });
  });

  Array.prototype.forEach.call(bodyEl.querySelectorAll('button.codex-grid-card[data-sp]'), function (cardBtn) {
    cardBtn.addEventListener('click', function () {
      const sp = cardBtn.getAttribute('data-sp') || 'hero';
      openDetailModal(modalEl, sp, filteredList, opts);
    });
  });

  if (openSpeciesOnMount && ctab === 'mon') {
    openDetailModal(modalEl, openSpeciesOnMount, filteredList, opts);
  }
}
