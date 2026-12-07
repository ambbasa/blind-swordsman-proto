/* v2/js/modules/codexSkillTree.js — 심안: 묵검 v458 4대 검술 비전서 선행 해금 스킬 트리 엔진 & 렌더러 */

import { CODEX_TREE_SCHOOLS, codexNodeLv, codexNodeCost } from '../meta.js';

export const CODEX_PREREQ_LV = 2; /* 다음 티어 해금에 필요한 선행 노드 최소 단계 */
export const CODEX_TIER_LABELS = Object.freeze(['초식', '중식', '오의']);

/* 각 노드의 선행 노드 ID 조회 (티어 0=없음, 티어 1=티어 0, 티어 2=티어 1) */
export function codexNodePrereq(nodeId) {
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const ns = CODEX_TREE_SCHOOLS[i].nodes;
    for (let j = 0; j < ns.length; j++) {
      if (ns[j].id === nodeId) {
        if (j === 0) return null;
        return { id: ns[j - 1].id, name: ns[j - 1].name, reqLv: CODEX_PREREQ_LV, tier: j };
      }
    }
  }
  return null;
}

/* 구 세이브에서 이미 상위 노드를 연마한 경우 하위 호환으로 해금 상태 유지 */
export function isCodexNodeUnlocked(save, nodeId) {
  if (codexNodeLv(save, nodeId) > 0) return true;
  const pre = codexNodePrereq(nodeId);
  if (!pre) return true;
  return codexNodeLv(save, pre.id) >= pre.reqLv;
}

export function canUpgradeCodexNode(save, nodeId) {
  const unlocked = isCodexNodeUnlocked(save, nodeId);
  const lv = codexNodeLv(save, nodeId);
  const cost = codexNodeCost(lv);
  if (!cost) return { ok: false, reason: 'max', lv: lv, cost: null, unlocked: true };
  if (!unlocked) {
    return { ok: false, reason: 'locked', lv: lv, cost: cost, unlocked: false, prereq: codexNodePrereq(nodeId) };
  }
  const coins = (save && save.coins) || 0;
  const ink = (save && save.ink) || 0;
  const afford = coins >= cost.coins && ink >= cost.ink;
  return { ok: afford, reason: afford ? null : 'cost', lv: lv, cost: cost, unlocked: true };
}

export function schoolTotalLv(save, school) {
  let sum = 0;
  for (let i = 0; i < school.nodes.length; i++) sum += codexNodeLv(save, school.nodes[i].id);
  return sum;
}

function nodeIconSvg(schoolId, tierIdx) {
  if (tierIdx === 2) {
    return '<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true"><path d="M14 3L23 14L14 25L5 14Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="14" cy="14" r="3.4" fill="currentColor"/></svg>';
  }
  if (schoolId === 'flash') {
    return '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M16 3L7 15H14L12 25L21 13H14L16 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  }
  if (schoolId === 'flame') {
    return '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M14 4C18 9 21 12.2 21 16.5A7 7 0 1 1 7 16.5C7 13 9.5 10.5 11 9C11 11.5 12.5 12.8 14 13.5C13.5 10.2 14 7 14 4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  }
  if (schoolId === 'frost') {
    return '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M14 4V24M5 9L23 19M23 9L5 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="14" r="2.6" fill="currentColor"/></svg>';
  }
  return '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M18.5 5.5A9 9 0 1 0 22.5 18.5A7.2 7.2 0 1 1 18.5 5.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
}

function formatBonusValue(node, lv) {
  if (lv <= 0) return '0' + (node.unit || '');
  return node.unit === '%' ? ('+' + Math.round(lv * node.step * 100) + '%') : ('+' + (lv * node.step));
}

export function renderCodexSkillTreeHtml(save, activeSchoolId, selectedNodeId) {
  const school = CODEX_TREE_SCHOOLS.find((s) => s.id === activeSchoolId) || CODEX_TREE_SCHOOLS[0];
  const selNode = school.nodes.find((n) => n.id === selectedNodeId) || school.nodes[0];
  const coins = (save && save.coins) || 0;
  const ink = (save && save.ink) || 0;

  const schoolTabs = CODEX_TREE_SCHOOLS.map((sc) => {
    const lvSum = schoolTotalLv(save, sc);
    const hasUp = sc.nodes.some((nd) => canUpgradeCodexNode(save, nd.id).ok);
    const isOn = sc.id === school.id;
    return '<button type="button" class="st-school-tab' + (isOn ? ' on' : '') + (hasUp ? ' has-up' : '') + '" data-act="select-school" data-id="' + sc.id + '" style="--st-accent:' + sc.accent + '">' +
      '<span class="st-school-name">' + sc.name.replace(' 비전서', '') + '</span>' +
      '<span class="st-school-pts">' + lvSum + '/15</span>' +
      '</button>';
  }).join('');

  const nodeStates = school.nodes.map((nd, idx) => {
    const st = canUpgradeCodexNode(save, nd.id);
    const maxed = st.reason === 'max';
    const cls = [
      'st-node',
      idx === 2 ? 'keystone' : '',
      nd.id === selNode.id ? 'selected' : '',
      !st.unlocked ? 'locked' : (maxed ? 'maxed' : (st.lv > 0 ? 'active' : 'ready')),
      st.ok ? 'can-up' : ''
    ].filter(Boolean).join(' ');
    const badge = !st.unlocked ? '잠김' : (maxed ? '극의' : (st.lv + '/5'));
    return { nd, idx, st, maxed, cls, badge };
  });

  const conn1 = nodeStates[1].st.unlocked ? (nodeStates[1].st.lv > 0 ? 'lit' : 'open') : 'locked';
  const conn2 = nodeStates[2].st.unlocked ? (nodeStates[2].st.lv > 0 ? 'lit' : 'open') : 'locked';

  const treeGraph =
    '<div class="st-canvas" style="--st-accent:' + school.accent + '">' +
      '<div class="st-tier-track">' +
        nodeStates.map((ns, idx) => {
          const lineHtml = idx > 0
            ? '<div class="st-branch ' + (idx === 1 ? conn1 : conn2) + '" aria-hidden="true"><svg viewBox="0 0 64 24" width="48" height="18"><path d="M2 12H62" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M54 6L61 12L54 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="st-req-tag">Lv ' + CODEX_PREREQ_LV + '</span></div>'
            : '';
          return lineHtml +
            '<button type="button" class="' + ns.cls + '" data-act="select-codex" data-id="' + ns.nd.id + '" aria-pressed="' + (ns.nd.id === selNode.id ? 'true' : 'false') + '">' +
              '<span class="st-tier-lbl">' + CODEX_TIER_LABELS[idx] + '</span>' +
              '<span class="st-node-medal">' + nodeIconSvg(school.id, idx) + '</span>' +
              '<span class="st-node-name">' + ns.nd.name + '</span>' +
              '<span class="st-node-lv">' + ns.badge + '</span>' +
            '</button>';
        }).join('') +
      '</div>' +
    '</div>';

  const selState = canUpgradeCodexNode(save, selNode.id);
  const selIdx = school.nodes.findIndex((n) => n.id === selNode.id);
  const curVal = formatBonusValue(selNode, selState.lv);
  const nextVal = selState.cost ? formatBonusValue(selNode, selState.lv + 1) : curVal;
  const pips = '<span class="forge-pips">' + [1, 2, 3, 4, 5].map((n) => '<i class="' + (selState.lv >= n ? 'on' : '') + '"></i>').join('') + '</span>';

  let reqHtml = '';
  if (!selState.unlocked && selState.prereq) {
    const havePre = codexNodeLv(save, selState.prereq.id);
    reqHtml = '<div class="st-prereq-warn">선행 해금 필요: <b>' + selState.prereq.name + ' Lv ' + havePre + '/' + selState.prereq.reqLv + '</b></div>';
  }

  let ctaHtml = '';
  if (selState.reason === 'max') {
    ctaHtml = '<span class="st-max-pill">극의 달성 (최고 단계)</span>';
  } else if (!selState.unlocked) {
    ctaHtml = '<button type="button" class="btn mini" disabled>선행 비전서 Lv ' + CODEX_PREREQ_LV + ' 필요</button>';
  } else {
    const canAfford = coins >= selState.cost.coins && ink >= selState.cost.ink;
    ctaHtml = '<button type="button" class="btn primary st-up-btn" data-act="upgrade-codex" data-id="' + selNode.id + '"' + (canAfford ? '' : ' disabled') + '>' +
      '연마 Lv ' + (selState.lv + 1) + ' (' + selState.cost.coins.toLocaleString() + '엽전 · 먹묵 ' + selState.cost.ink + ')' +
      '</button>';
  }

  const inspector =
    '<div class="st-inspector" style="--st-accent:' + school.accent + '">' +
      '<div class="st-insp-head">' +
        '<div><span class="st-insp-tier">' + school.name + ' · ' + CODEX_TIER_LABELS[Math.max(0, selIdx)] + '</span><h4>' + selNode.name + pips + '</h4></div>' +
        '<div class="st-insp-val"><b>' + curVal + '</b>' + (selState.cost ? (' <span>→ ' + nextVal + '</span>') : '') + '</div>' +
      '</div>' +
      '<p class="st-insp-desc">' + selNode.desc + '</p>' +
      reqHtml +
      '<div class="st-insp-actions">' + ctaHtml + '</div>' +
    '</div>';

  return '<div class="st-shell">' +
    '<div class="st-school-bar" role="tablist" aria-label="비전서 유파 선택">' + schoolTabs + '</div>' +
    treeGraph +
    inspector +
    '</div>';
}
