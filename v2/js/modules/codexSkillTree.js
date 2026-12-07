/* v2/js/modules/codexSkillTree.js — 심안: 묵검 v461 비전서 1안(4열 수직 전체 별자리 스킬 트리, 선행 Lv 2 해금) */

import { CODEX_TREE_SCHOOLS, codexNodeLv, codexNodeCost } from '../meta.js';

export const CODEX_PREREQ_LV = 2; /* 다음 티어 해금에 필요한 선행 노드 최소 단계 */
export const CODEX_TIER_LABELS = Object.freeze(['초식', '중식', '오의']);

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

function findNodeWithSchool(nodeId) {
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const sc = CODEX_TREE_SCHOOLS[i];
    for (let j = 0; j < sc.nodes.length; j++) {
      if (sc.nodes[j].id === nodeId) return { school: sc, node: sc.nodes[j], tierIdx: j };
    }
  }
  return { school: CODEX_TREE_SCHOOLS[0], node: CODEX_TREE_SCHOOLS[0].nodes[0], tierIdx: 0 };
}

function formatBonusValue(node, lv) {
  if (lv <= 0) return '0' + (node.unit || '');
  return node.unit === '%' ? ('+' + Math.round(lv * node.step * 100) + '%') : ('+' + (lv * node.step));
}

/* 비전서 1안: 4대 유파 × 3티어(12노드) 전체를 한 화면 4열 수직 성좌 트리로 표시 */
export function renderCodexSkillTreeHtml(save, _activeSchoolId, selectedNodeId) {
  const sel = findNodeWithSchool(selectedNodeId);
  const selNode = sel.node;
  const selSchool = sel.school;
  const coins = (save && save.coins) || 0;
  const ink = (save && save.ink) || 0;

  const colsHtml = CODEX_TREE_SCHOOLS.map((sc) => {
    const scLv = schoolTotalLv(save, sc);
    const nodesHtml = sc.nodes.map((nd, idx) => {
      const st = canUpgradeCodexNode(save, nd.id);
      const maxed = st.reason === 'max';
      const isSel = nd.id === selNode.id;
      const wireCls = idx > 0
        ? ('st-branch st-vbranch ' + (!st.unlocked ? 'locked' : (st.lv > 0 ? 'lit' : 'open')))
        : '';
      const wireHtml = idx > 0 ? '<div class="' + wireCls + '" aria-hidden="true"></div>' : '';
      const cls = [
        'st-node st-node-4c',
        idx === 2 ? 'keystone' : '',
        isSel ? 'selected' : '',
        !st.unlocked ? 'locked' : (maxed ? 'maxed' : (st.lv > 0 ? 'active' : 'ready')),
        st.ok ? 'can-up' : ''
      ].filter(Boolean).join(' ');
      const badge = !st.unlocked ? '잠김' : (maxed ? '극의' : (st.lv + '/5'));
      const shortName = nd.name.indexOf(' ') >= 0 ? nd.name.split(' ')[1] : nd.name;
      return wireHtml +
        '<button type="button" class="' + cls + '" data-act="select-codex" data-id="' + nd.id + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" title="' + sc.name + ' · ' + nd.name + '">' +
          '<span class="st-node-medal"><em class="st-medal-lv">' + badge + '</em></span>' +
          '<span class="st-node-name">' + shortName + '</span>' +
        '</button>';
    }).join('');
    return '<div class="st-4col" style="--st-accent:' + sc.accent + '">' +
      '<div class="st-4col-head"><strong>' + sc.name.replace(' 비전서', '') + '</strong><span>' + scLv + '/15</span></div>' +
      nodesHtml +
    '</div>';
  }).join('');

  const selState = canUpgradeCodexNode(save, selNode.id);
  const curVal = formatBonusValue(selNode, selState.lv);
  const nextVal = selState.cost ? formatBonusValue(selNode, selState.lv + 1) : curVal;

  let subLine = selNode.desc + ' (' + curVal + (selState.cost ? (' → ' + nextVal) : '') + ')';
  if (!selState.unlocked && selState.prereq) {
    const havePre = codexNodeLv(save, selState.prereq.id);
    subLine = '선행 해금 필요: ' + selState.prereq.name + ' Lv ' + havePre + '/' + selState.prereq.reqLv;
  }

  let ctaHtml = '';
  if (selState.reason === 'max') {
    ctaHtml = '<span class="st-max-pill st-max-inline">극의</span>';
  } else if (!selState.unlocked) {
    ctaHtml = '<button type="button" class="btn mini" disabled>잠김</button>';
  } else {
    const canAfford = coins >= selState.cost.coins && ink >= selState.cost.ink;
    ctaHtml = '<button type="button" class="btn primary st-up-btn st-up-inline" data-act="upgrade-codex" data-id="' + selNode.id + '"' + (canAfford ? '' : ' disabled') + '>' +
      '연마 +1 (' + selState.cost.coins.toLocaleString() + '·먹묵' + selState.cost.ink + ')' +
      '</button>';
  }

  const inspector =
    '<div class="st-inspector st-inspector-compact" style="--st-accent:' + selSchool.accent + '">' +
      '<div class="st-insp-compact-txt">' +
        '<div class="st-insp-title-line"><span class="st-insp-tier">' + selSchool.name.replace(' 비전서', '') + ' · ' + CODEX_TIER_LABELS[sel.tierIdx] + '</span><h4>' + selNode.name + ' Lv.' + selState.lv + '/5</h4></div>' +
        '<p class="st-insp-desc' + (!selState.unlocked ? ' locked-msg' : '') + '">' + subLine + '</p>' +
      '</div>' +
      '<div class="st-insp-cta-wrap">' + ctaHtml + '</div>' +
    '</div>';

  return '<div class="st-shell">' +
    '<div class="st-canvas st-canvas-4col"><div class="st-tier-track st-4col-grid">' + colsHtml + '</div></div>' +
    inspector +
    '</div>';
}
