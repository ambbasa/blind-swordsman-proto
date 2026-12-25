/* v2/js/modules/codexView.js — 심안: 묵검 v1.21 3탭 도감 & 3D 도감 뷰어 컨트롤러 */

import { CODEX_MILESTONES } from '../meta.js';
import { ARCHIVED_EVOLUTIONS, REQUIRED_EVOLUTIONS } from './upgrades.js';
import { STAGES, ACT_NAMES } from './stages.js';
import { STORY_CUTSCENES, STORY_ORDER } from './storyData.js';
import { PAT_CODE, patternGimmickIconOf } from './bossCatalog.js';
import { DUNGEON_BOSS_PROFILES } from './dungeonLoadout.js?v=v611';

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
  if (sp === 'hero') return 'assets/portraits/portrait_hero.webp?v=v611';
  if (sp.indexOf('dungeon_') === 0) return 'assets/portraits/portrait_' + sp + '.webp?v=v611';
  if (BOSS_PORTRAIT_OVERRIDES[sp]) return 'assets/portraits/' + BOSS_PORTRAIT_OVERRIDES[sp] + '.webp?v=v611';
  if (/_midboss$/.test(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v611';
  if (EXISTING_MONSTER_PORTRAITS.has(sp)) return 'assets/portraits/portrait_' + sp + '.webp?v=v611';
  return null;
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
    out.push(
      '<div class="codex-group codex-3d-wrap">' +
      '<div class="codex-3d-stage">' +
      '<canvas id="codex3dCanvas"></canvas>' +
      '<button type="button" id="codexAnimBtn" class="codex-3d-anim-btn">모션 재생</button>' +
      '<div class="codex-3d-hint">좌우 드래그로 회전</div>' +
      '</div>' +
      '<div class="codex-3d-filters" role="group" aria-label="3D 뷰어 분류">' +
        [['all', '전체'], ['mon', '귀물'], ['boss', '보스'], ['dungeon', '비경']].map(function (f) {
          return '<button type="button" class="codex-flt-btn' + (_codex3dFilter === f[0] ? ' on' : '') + '" data-cflt="' + f[0] + '">' + f[1] + '</button>';
        }).join('') +
      '</div>' +
      '<div class="codex-thumb-strip" role="listbox" aria-label="3D 모델 목록">' +
      CODEX_SPECIES.filter(function (it) {
        if (_codex3dFilter === 'all') return true;
        return codexSpeciesCategoryOf(it[0]) === _codex3dFilter;
      }).map(function (it, idx) {
        const sp = it[0], nm = it[1];
        const port = codexPortraitPathOf(sp);
        const cat = codexSpeciesCategoryOf(sp);
        const thumbHtml = port
          ? '<img class="cx-thumb-img" src="' + port + '" alt="" width="56" height="56" loading="lazy" decoding="async">'
          : '<span class="cx-thumb-fallback cat-' + cat + '" aria-hidden="true">' + nm.slice(0, 2) + '</span>';
        return '<button type="button" class="codex-sp-btn cx-thumb-card' + (idx === 0 ? ' on' : '') + '" data-sp="' + sp + '">' +
          '<span class="cx-thumb-frame">' + thumbHtml + '</span>' +
          '<span class="cx-thumb-name">' + nm + '</span>' +
        '</button>';
      }).join('') +
      '</div></div>'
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
    monCode.forEach(function (m) {
      const on = !!(save.codex.mon && save.codex.mon[m.id]);
      out.push('<div class="codex-cell' + (on ? ' on' : ' unknown') + '"><b>' + (on ? m.name : '???') + '</b><span>' + (on ? m.desc : '') + '</span></div>');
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
      const portHtml = (rec && _pKey) ? ('<img class="cx-port" src="assets/portraits/' + _pKey + '.webp?v=v611" alt="' + st.bossName + '" width="32" height="32">') : '';
      const spAttr = (rec && _act3d[st.id]) ? (' data-dgboss="' + _act3d[st.id] + '"') : '';
      out.push('<div class="codex-cell' + (rec ? ' on' : ' unknown') + (portHtml ? ' has-art' : '') + '"' + spAttr + '>' + portHtml + '<div><b>' + (rec ? st.bossName : '???') + '</b><span>' + (rec ? st.name : '') + '</span>' + rankHtml + '</div></div>');
    });
    out.push('</div></div>');
    const _dgKeys = ['vault', 'furnace', 'archive', 'trial_flash', 'trial_flame', 'trial_frost', 'trial_poison', 'trial_shadow'];
    out.push('<div class="codex-group"><h3>일일 비경 수호귀 8종</h3><div class="codex-grid">');
    _dgKeys.forEach(function (dk) {
      const bp = DUNGEON_BOSS_PROFILES[dk];
      if (!bp) return;
      const portHtml = bp.portrait ? ('<img class="cx-port" src="assets/portraits/' + bp.portrait + '?v=v611" alt="' + bp.name + '" width="32" height="32">') : '';
      out.push('<div class="codex-cell on has-art" data-dgboss="dungeon_' + dk + '">' + portHtml + '<div><b>' + bp.name + '</b><span>' + bp.gimmickTag + ' · ' + bp.gimmickDesc + '</span></div></div>');
    });
    out.push('</div></div>');
  } else {
    out.push('<div class="codex-group"><h3>보스 6대 핵심 기믹 (4색 예고 공략)</h3><div class="codex-gimmick-list">');
    PAT_CODE.filter(function (p) { return p.slot >= 13 && p.slot <= 18; }).forEach(function (p) {
      const cue = (patCue && patCue[p.id]) || 'jade';
      const ico = patternGimmickIconOf(p.id);
      out.push('<div class="codex-gimmick-cell cue-' + cue + '"><img class="cx-gico" src="assets/icons/' + ico + '.webp?v=v611" alt="' + p.name + '" width="38" height="38"><div><b>' + p.name + '</b><span>' + p.guides.join(' ') + '</span></div></div>');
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
      const reqSp = opts.initial3dSpecies || renderCodexView._last3dSp;
      const initSp = (reqSp && CODEX_SPECIES.some(function (it) { return it[0] === reqSp; })) ? reqSp : 'hero';
      startCodex3d(cv, initSp);
      if (initSp !== 'hero') {
        Array.prototype.forEach.call(bodyEl.querySelectorAll('button.codex-sp-btn'), function (b0) {
          b0.classList.toggle('on', b0.getAttribute('data-sp') === initSp);
        });
      }
      const spBtns = bodyEl.querySelectorAll('button.codex-sp-btn');
      Array.prototype.forEach.call(spBtns, function (btn) {
        btn.addEventListener('click', function () {
          const sp = btn.getAttribute('data-sp') || 'hero';
          Array.prototype.forEach.call(spBtns, function (b2) {
            b2.classList.toggle('on', b2 === btn);
          });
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
