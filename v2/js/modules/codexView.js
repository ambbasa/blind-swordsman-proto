/* v2/js/modules/codexView.js — 심안: 묵검 v1.21 3탭 도감 & 3D 도감 뷰어 컨트롤러 */

import { CODEX_MILESTONES } from '../meta.js';
import { ARCHIVED_EVOLUTIONS, REQUIRED_EVOLUTIONS } from './upgrades.js';
import { STAGES, ACT_NAMES } from './stages.js';
import { STORY_CUTSCENES, STORY_ORDER } from './storyData.js';
import { PAT_CODE, patternGimmickIconOf } from './bossCatalog.js';
import { DUNGEON_BOSS_PROFILES } from './dungeonLoadout.js?v=v614';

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
  if (/_midboss$|_boss$/.test(sp)) return 'boss';
  return 'mon';
}

export function codexPortraitPathOf(sp) {
  if (sp === 'hero') return 'assets/portraits/portrait_hero.webp?v=v614';
  if (sp.indexOf('dungeon_') === 0) return 'assets/portraits/portrait_' + sp + '.webp?v=v614';
  if (BOSS_PORTRAIT_OVERRIDES[sp]) return 'assets/portraits/' + BOSS_PORTRAIT_OVERRIDES[sp] + '.webp?v=v614';
  if (/_midboss$/.test(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v614';
  if (EXISTING_MONSTER_PORTRAITS.has(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v614';
  return null;
}

const CODEX_SPECIES_INFO = {
  hero: { cat: '주인공', trait: '심안 일섬으로 적의 기운과 빈틈을 꿰뚫는 맹인 검객', monKey: null, stageId: null },
  baekgol_skeleton: { cat: '귀물', trait: '뼈 투척 넉백 · 근접 일섬 연타에 취약', monKey: 'imp', stageId: null },
  jangseung_stone: { cat: '귀물', trait: '결계 진동 시 일섬 파쇄 → 주변 귀물 일괄 기절', monKey: 'stone', stageId: null },
  gwibul_bomber: { cat: '귀물', trait: '근접 자폭 귀화 · 접근 전 일섬 선제 처치 유리', monKey: 'imp', stageId: null },
  bulgasari_charger: { cat: '귀물', trait: '정면 피해 경감 · 배후 일섬 1.45배 약점', monKey: 'brute', stageId: null },
  changgui_zombie: { cat: '귀물', trait: '안개 밖 고속 돌진 · 횡베기 저지에 취약', monKey: 'imp', stageId: null },
  cheonyeo_ghost: { cat: '귀물', trait: '원한 탄막 · 투사체 틈새 파고들기 유효', monKey: 'ranged', stageId: null },
  samjoko: { cat: '귀물', trait: '공중 급강하 화염 · 낙하 직후 경직이 약점', monKey: 'ranged', stageId: null },
  dalgyalgwishin: { cat: '귀물', trait: '첫 타 1회 회피 · 다단 연섬·화염 지속 피해 유효', monKey: 'imp', stageId: null },
  mudang_wraith: { cat: '귀물', trait: '원혼 부적 소환 · 시전 중 파세 타격으로 차단', monKey: 'ranged', stageId: null },
  susal_ghost: { cat: '귀물', trait: '흑수 웅덩이 둔화 · 장판 밖 측면 선회 공략', monKey: 'imp', stageId: null },
  jangsanbeom: { cat: '귀물', trait: '측면 우회 도약 · 착지 후 빈틈 일섬 치명', monKey: 'brute', stageId: null },
  ash_gatekeeper_midboss: { cat: '1막 중간보스', trait: '재의 방패와 전방 내려찍기 · 배후 빈틈 공략', monKey: null, stageId: 1 },
  gate_wraith_midboss: { cat: '1막 중간보스', trait: '성문 원혼 소환 · 분신 정리 후 본체 파세', monKey: null, stageId: 2 },
  bamboo_wailer_midboss: { cat: '1막 중간보스', trait: '대숲 참격 파동 · 예고선 직각 회피 후 반격', monKey: null, stageId: 3 },
  dokkaebi_boss: { cat: '1막 대보스', trait: '방망이 내려찍기·충격파 · 금빛 예고 받아치기 핵심', monKey: null, stageId: 4 },
  bell_pagoda_midboss: { cat: '2막 중간보스', trait: '종소리 안개 파동 · 파동 직후 경직 타격', monKey: null, stageId: 5 },
  frost_monk_midboss: { cat: '2막 중간보스', trait: '빙결 장판·한기 쇄도 · 화염·섬광 연섬 유효', monKey: null, stageId: 6 },
  gnarled_treant_midboss: { cat: '2막 중간보스', trait: '뿌리 속박 · 붉은 장판 이탈 후 코어 집중', monKey: null, stageId: 7 },
  gumiho_boss: { cat: '2막 대보스', trait: '여우불 연사·매혹 분신 · 진짜 본체 간파가 핵심', monKey: null, stageId: 8 },
  bloodstone_priest_midboss: { cat: '3막 중간보스', trait: '혈석 제단 흡혈 · 제단 파괴로 강화 차단', monKey: null, stageId: 9 },
  bone_ferryman_midboss: { cat: '3막 중간보스', trait: '망자의 노 휩쓸기 · 전진 베기 후 측면 반격', monKey: null, stageId: 10 },
  bloodmoon_archer_midboss: { cat: '3막 중간보스', trait: '혈월 저격 화살 · 직선 예고선 회피 후 급접근', monKey: null, stageId: 11 },
  jeoseung_boss: { cat: '3막 대보스', trait: '명부 사슬·사혼 참격 · 연속 받아치기 후 그로기 폭딜', monKey: null, stageId: 12 },
  abyss_warden_midboss: { cat: '4막 중간보스', trait: '무간 중갑 돌진 · 벽면 충돌 유도 시 자세 붕괴', monKey: null, stageId: 13 },
  oblivion_oar_midboss: { cat: '4막 중간보스', trait: '망각의 흑수 파도 · 파도 사잇길 일섬 돌파', monKey: null, stageId: 14 },
  obsidian_general_midboss: { cat: '4막 중간보스', trait: '칠흑 연참 · 3연타 끝자락 빈틈 일섬 집중', monKey: null, stageId: 15 },
  imugi_king_boss: { cat: '4막 대보스', trait: '여의주 뇌전·승천 포효 · 비취 예고 파세로 최종 결전', monKey: null, stageId: 16 }
};

export function codexSpeciesDetailOf(sp, save, bonusPct) {
  const pair = CODEX_SPECIES.find(function (it) { return it[0] === sp; }) || CODEX_SPECIES[0];
  const id = pair[0];
  const name = pair[1];
  const meta = CODEX_SPECIES_INFO[id];
  const codex = (save && save.codex) || {};
  let cat = meta ? meta.cat : '귀물';
  let trait = meta ? meta.trait : '어둠 속에서 배회하는 먹빛 귀물';
  let recordTxt = '기록됨';

  if (id === 'hero') {
    const cleared = Math.max(0, ((save && save.maxStage) || (save && save.stage) || 1) - 1);
    recordTxt = cleared > 0 ? ('최고 ' + cleared + '장 돌파') : '수련 시작';
  } else if (id.indexOf('dungeon_') === 0) {
    const dk = id.slice('dungeon_'.length);
    const bp = DUNGEON_BOSS_PROFILES[dk];
    cat = '비경 수호귀';
    if (bp) trait = bp.gimmickTag + ' · ' + bp.gimmickDesc;
    const dgId = dk.indexOf('trial_') === 0 ? 'trial' : dk;
    const best = (save && save.dungeons && save.dungeons.bestTier && save.dungeons.bestTier[dgId]) || 0;
    recordTxt = best > 0 ? ('최고 ' + best + '단계 돌파') : '도전 대기';
  } else if (meta && meta.stageId) {
    const seen = !!(codex.boss && codex.boss[meta.stageId]);
    const br = (save && save.bossRanks && save.bossRanks[String(meta.stageId)]) || null;
    recordTxt = seen ? (br && br.grade ? ('처치 · ' + br.grade + '등급 ' + br.bestSec + '초') : '처치 완료') : '미처치';
  } else if (meta && meta.monKey) {
    const seen = !!(codex.mon && codex.mon[meta.monKey]);
    recordTxt = seen ? '도감 등재 · 처치 기록' : '미조우';
  }

  return {
    id: id,
    name: name,
    cat: cat,
    trait: trait,
    recordTxt: recordTxt,
    bonusTxt: '도감 보너스 엽전 +' + (bonusPct || 0) + '%'
  };
}

export function renderCodexDetailCardHtml(sp, save, bonusPct) {
  const info = codexSpeciesDetailOf(sp, save, bonusPct);
  return '<div class="cx5-detail-head">' +
      '<div class="cx5-detail-title"><b>' + info.name + '</b><span class="cx5-cat-pill">' + info.cat + '</span></div>' +
      '<span class="cx5-rec-pill">' + info.recordTxt + '</span>' +
    '</div>' +
    '<div class="cx5-detail-trait">' + info.trait + '</div>' +
    '<div class="cx5-detail-foot"><span>' + info.bonusTxt + '</span><span class="cx5-detail-hint">좌우 드래그 회전 · 모션 재생</span></div>';
}

let _codex3dFilter = 'all';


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
    monCode,
    patCue,
    isBasePat,
    cardNameOf,
    onClaimMilestone,
    onClaimAllMilestones,
    startCodex3d,
    playCodexAnim3d,
    stopCodex3d,
    onPlayCutscene,
    unlockAllStory
  } = opts;
  if (!bodyEl) return;

  if (bonusEl) {
    bonusEl.innerHTML =
      '<div class="codex-summary-bar">' +
        '<span>달성도 <b>' + totalPct + '%</b></span>' +
        '<span>보유 보너스 <b>엽전 +' + bonusPct + '%</b></span>' +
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
        '<b>' + ms.pct + '%</b><span>' + (done ? '수령됨' : (ready ? '받기' : (ms.coins + '엽전'))) + '</span></button>';
    }).join('');
    const allBtnHtml = '<button type="button" class="btn small ms-all-btn' + (claimablePcts.length ? ' primary' : '') + '" data-cms-all="1"' + (claimablePcts.length ? '' : ' disabled') + '>일괄 수령' + (claimablePcts.length ? (' (' + claimablePcts.length + ')') : '') + '</button>';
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
  const ctab = (tab === '3d' || tab === 'mon' || tab === 'pat' || tab === 'story') ? tab : defaultTab;
  const out = [];
  out.push(
    '<div class="codex-tabs" role="tablist" aria-label="도감 분류">' +
    (opts.allowModelPreview ? '<button type="button" data-codextab="3d" class="' + (ctab === '3d' ? 'on' : '') + '">3D 뷰어</button>' : '') +
    '<button type="button" data-codextab="story" class="' + (ctab === 'story' ? 'on' : '') + '">이야기</button>' +
    '<button type="button" data-codextab="mon" class="' + (ctab === 'mon' ? 'on' : '') + '">귀물·보스</button>' +
    '<button type="button" data-codextab="pat" class="' + (ctab === 'pat' ? 'on' : '') + '">진화·기믹</button>' +
    '</div>'
  );

  if (ctab === '3d') {
    const filteredList = CODEX_SPECIES.filter(function (it) {
      if (_codex3dFilter === 'all') return true;
      return codexSpeciesCategoryOf(it[0]) === _codex3dFilter;
    });
    const reqSp = opts.initial3dSpecies || renderCodexView._last3dSp;
    const initSp = (reqSp && filteredList.some(function (it) { return it[0] === reqSp; }))
      ? reqSp
      : ((filteredList[0] && filteredList[0][0]) || 'hero');
    renderCodexView._last3dSp = initSp;

    out.push(
      '<div class="codex-group codex-3d-wrap">' +
      '<div class="codex-3d-stage">' +
      '<canvas id="codex3dCanvas"></canvas>' +
      '<button type="button" id="codexAnimBtn" class="codex-3d-anim-btn">모션 재생</button>' +
      '<div class="codex-3d-hint">좌우 드래그</div>' +
      '</div>' +
      '<div class="cx5-detail-card" id="codexDetailCard" data-sp="' + initSp + '">' +
      renderCodexDetailCardHtml(initSp, save, bonusPct) +
      '</div>' +
      '<div class="cx5-thumb-dock">' +
      '<div class="codex-3d-filters" role="group" aria-label="3D 뷰어 분류">' +
        [['all', '전체'], ['mon', '귀물'], ['boss', '보스'], ['dungeon', '비경']].map(function (f) {
          return '<button type="button" class="codex-flt-btn' + (_codex3dFilter === f[0] ? ' on' : '') + '" data-cflt="' + f[0] + '">' + f[1] + '</button>';
        }).join('') +
      '</div>' +
      '<div class="codex-thumb-strip" role="listbox" aria-label="3D 모델 목록">' +
      filteredList.map(function (it) {
        const sp = it[0], nm = it[1];
        const port = codexPortraitPathOf(sp);
        const cat = codexSpeciesCategoryOf(sp);
        const thumbHtml = port
          ? '<img class="cx-thumb-img" src="' + port + '" alt="" width="56" height="56" loading="lazy" decoding="async">'
          : '<span class="cx-thumb-fallback cat-' + cat + '" aria-hidden="true">' + nm.slice(0, 2) + '</span>';
        return '<button type="button" class="codex-sp-btn cx-thumb-card' + (sp === initSp ? ' on' : '') + '" data-sp="' + sp + '">' +
          '<span class="cx-thumb-frame">' + thumbHtml + '</span>' +
          '<span class="cx-thumb-name">' + nm + '</span>' +
        '</button>';
      }).join('') +
      '</div></div></div>'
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
          '<div><b>' + (unlocked ? sc.title : '???') + '</b><span>' + sc.kicker + '</span></div>' +
          '<em>' + (unlocked ? '재생' : '잠김') + '</em></button>'
        );
      });
      out.push('</div></div>');
    }
  } else if (ctab === 'mon') {
    out.push('<div class="codex-group"><h3>귀물 ' + counts.mon + '/8</h3><div class="codex-grid">');
    const _monHint = {
      imp: '출현: 제1막 · 1장~', brute: '출현: 제1막 · 2장~', stone: '출현: 제1막 · 3장~',
      elite: '출현: 제1막 · 3장~ (먹묵 +1)', charger: '출현: 제2막 · 5장~', thrower: '출현: 제2막 · 5장~',
      bomber: '출현: 제2막 · 6장~', clone: '출현: 제2막 · 8장 보스전'
    };
    monCode.forEach(function (m) {
      const on = !!(save.codex.mon && save.codex.mon[m.id]);
      const hint = _monHint[m.id] || '전투에서 조우 시 해금';
      out.push('<div class="codex-cell' + (on ? ' on' : ' unknown') + '"><b>' + (on ? m.name : '???') + '</b><span>' + (on ? m.desc : hint) + '</span></div>');
    });
    out.push('</div></div>');
    out.push('<div class="codex-group"><h3>보스 ' + counts.boss + '/' + STAGES.length + '</h3><div class="codex-grid">');
    const _actPort = { 4: 'portrait_dokkaebi', 8: 'portrait_gumiho', 12: 'portrait_jeoseung', 16: 'portrait_imugi' };
    const _act3d = { 1: 'ash_gatekeeper_midboss', 2: 'gate_wraith_midboss', 3: 'bamboo_wailer_midboss', 4: 'dokkaebi_boss', 5: 'bell_pagoda_midboss', 6: 'frost_monk_midboss', 7: 'gnarled_treant_midboss', 8: 'gumiho_boss', 9: 'bloodstone_priest_midboss', 10: 'bone_ferryman_midboss', 11: 'bloodmoon_archer_midboss', 12: 'jeoseung_boss', 13: 'abyss_warden_midboss', 14: 'oblivion_oar_midboss', 15: 'obsidian_general_midboss', 16: 'imugi_king_boss' };
    STAGES.forEach(function (st) {
      const rec = save.codex.boss && save.codex.boss[st.id];
      const br = (save.bossRanks && save.bossRanks[String(st.id)]) || null;
      const rankHtml = (rec && br && br.grade) ? ('<em class="cx-rank g-' + br.grade.toLowerCase() + '">' + br.grade + ' · ' + br.bestSec + '초</em>') : '';
      const _pKey = st.bossPortrait || _actPort[st.id];
      const portHtml = (rec && _pKey) ? ('<img class="cx-port" src="assets/portraits/' + _pKey + '.webp?v=v614" alt="' + st.bossName + '" width="32" height="32">') : '';
      const spAttr = (rec && _act3d[st.id]) ? (' data-dgboss="' + _act3d[st.id] + '"') : '';
      const actNo = Math.ceil((st.id || 1) / 4);
      const bossHint = '출현: 제' + actNo + '막 ' + st.id + '장 보스전';
      out.push('<div class="codex-cell' + (rec ? ' on' : ' unknown') + (portHtml ? ' has-art' : '') + '"' + spAttr + '>' + portHtml + '<div><b>' + (rec ? st.bossName : '???') + '</b><span>' + (rec ? st.name : bossHint) + '</span>' + rankHtml + '</div></div>');
    });
    out.push('</div></div>');
    const _dgKeys = ['vault', 'furnace', 'archive', 'trial_flash', 'trial_flame', 'trial_frost', 'trial_poison', 'trial_shadow'];
    out.push('<div class="codex-group"><h3>일일 비경 수호귀 8종</h3><div class="codex-grid">');
    _dgKeys.forEach(function (dk) {
      const bp = DUNGEON_BOSS_PROFILES[dk];
      if (!bp) return;
      const portHtml = bp.portrait ? ('<img class="cx-port" src="assets/portraits/' + bp.portrait + '?v=v614" alt="' + bp.name + '" width="32" height="32">') : '';
      out.push('<div class="codex-cell on has-art" data-dgboss="dungeon_' + dk + '">' + portHtml + '<div><b>' + bp.name + '</b><span>' + bp.gimmickTag + ' · ' + bp.gimmickDesc + '</span></div></div>');
    });
    out.push('</div></div>');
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
      out.push('<div class="codex-gimmick-cell cue-' + cue + '"><img class="cx-gico" src="assets/icons/' + ico + '.webp?v=v614" alt="' + p.name + '" width="38" height="38"><div><b>' + p.name + '</b><span>' + p.guides.join(' ') + '</span></div></div>');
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
  }

  if (ctab === 'pat') {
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
  Array.prototype.forEach.call(bodyEl.querySelectorAll('[data-dgboss]'), function (dgEl) {
    if (!opts.allowModelPreview) return;
    dgEl.style.cursor = 'pointer';
    dgEl.addEventListener('click', function () {
      const sp = dgEl.getAttribute('data-dgboss') || 'dungeon_vault';
      renderCodexView._last3dSp = sp;
      if (onTabChange) onTabChange('3d', sp);
    });
  });
  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-codextab]'), function (tb) {
    tb.addEventListener('click', function () {
      const next = tb.getAttribute('data-codextab') || defaultTab;
      if (next === ctab) return;
      if (ctab === '3d' && stopCodex3d) { try { stopCodex3d(); } catch (_) { /* non-fatal fallback */ } }
      if (onTabChange) onTabChange(next);
    });
  });

  Array.prototype.forEach.call(bodyEl.querySelectorAll('button[data-cflt]'), function (fb) {
    fb.addEventListener('click', function () {
      _codex3dFilter = fb.getAttribute('data-cflt') || 'all';
      renderCodexView(opts);
    });
  });
  try {
    const cv = ctab === '3d' ? bodyEl.querySelector('#codex3dCanvas') : null;
    if (cv && startCodex3d) {
      const detailEl = bodyEl.querySelector('#codexDetailCard');
      const initSp = (detailEl && detailEl.getAttribute('data-sp')) || renderCodexView._last3dSp || 'hero';
      startCodex3d(cv, initSp);
      const spBtns = bodyEl.querySelectorAll('button.codex-sp-btn');
      Array.prototype.forEach.call(spBtns, function (btn) {
        btn.addEventListener('click', function () {
          const sp = btn.getAttribute('data-sp') || 'hero';
          renderCodexView._last3dSp = sp;
          Array.prototype.forEach.call(spBtns, function (b2) {
            b2.classList.toggle('on', b2 === btn);
          });
          if (detailEl) {
            detailEl.setAttribute('data-sp', sp);
            detailEl.innerHTML = renderCodexDetailCardHtml(sp, save, bonusPct);
          }
          startCodex3d(cv, sp);
          const ab = bodyEl.querySelector('#codexAnimBtn');
          if (ab) ab.textContent = '모션 재생';
        });
      });
      const aBtn = bodyEl.querySelector('#codexAnimBtn');
      if (aBtn && playCodexAnim3d) {
        aBtn.addEventListener('click', function () {
          const k = playCodexAnim3d();
          aBtn.textContent = k ? ('모션: ' + (CODEX_ANIM_KO[k] || k)) : '모션 재생';
        });
      }
    }
  } catch (_) { /* non-fatal fallback */ }
}
