/* v2/js/modules/codexSkillTree.js — 심안: 묵검 v469 비전서 5대 유파(섬광·화염·빙결·맹독·묵영) 15노드 성좌 트리 + 유파 전용 재화 */

import { CODEX_TREE_SCHOOLS, CODEX_ESSENCE_DEFS, codexNodeLv, codexNodeCost, codexSchoolOfNode, ensureCodexEssence } from '../meta.js';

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
  const sc = codexSchoolOfNode(nodeId);
  const schoolId = sc ? sc.id : 'flash';
  const essDef = CODEX_ESSENCE_DEFS[schoolId] || CODEX_ESSENCE_DEFS.flash;
  if (!cost) return { ok: false, reason: 'max', lv: lv, cost: null, unlocked: true, schoolId, essenceDef: essDef };
  if (!unlocked) {
    return { ok: false, reason: 'locked', lv: lv, cost: cost, unlocked: false, prereq: codexNodePrereq(nodeId), schoolId, essenceDef: essDef };
  }
  const coins = (save && save.coins) || 0;
  const ink = (save && save.ink) || 0;
  const essMap = ensureCodexEssence(save);
  const haveEss = essMap[schoolId] || 0;
  const needEss = cost.essence || 0;
  const afford = coins >= cost.coins && ink >= cost.ink && haveEss >= needEss;
  const reason = afford ? null : (haveEss < needEss ? 'essence' : 'cost');
  return { ok: afford, reason: reason, lv: lv, cost: cost, unlocked: true, schoolId, haveEss, essenceDef: essDef };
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

/* 비전서 1안(5유파 확장): 5대 유파 × 3티어(15노드) 5열 수직 성좌 트리 + 유파 전용 재화 표시 */
export function renderCodexSkillTreeHtml(save, _activeSchoolId, selectedNodeId) {
  const sel = findNodeWithSchool(selectedNodeId);
  const selNode = sel.node;
  const selSchool = sel.school;
  const essMap = ensureCodexEssence(save);

  const colsHtml = CODEX_TREE_SCHOOLS.map((sc) => {
    const scLv = schoolTotalLv(save, sc);
    const ed = CODEX_ESSENCE_DEFS[sc.id] || CODEX_ESSENCE_DEFS.flash;
    const haveEss = essMap[sc.id] || 0;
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
      '<div class="st-4col-head">' +
        '<strong>' + sc.name.replace(' 비전서', '') + '</strong>' +
        '<span class="st-ess-pill" title="' + ed.name + ' (' + ed.dayLabel + '·주말 사방 비전각)">' +
          '<img class="ui-ico st-ess-ico" src="assets/ui/' + ed.ico + '?v=v509" alt="" width="14" height="14">' +
          '<em>' + haveEss + '</em>' +
        '</span>' +
        '<span class="st-col-lv">' + scLv + '/15</span>' +
      '</div>' +
      nodesHtml +
    '</div>';
  }).join('');

  const selState = canUpgradeCodexNode(save, selNode.id);
  const edSel = selState.essenceDef || CODEX_ESSENCE_DEFS.flash;
  const curVal = formatBonusValue(selNode, selState.lv);
  const nextVal = selState.cost ? formatBonusValue(selNode, selState.lv + 1) : curVal;

  let subLine = selNode.desc + ' (' + curVal + (selState.cost ? (' → ' + nextVal) : '') + ')';
  if (!selState.unlocked && selState.prereq) {
    const havePre = codexNodeLv(save, selState.prereq.id);
    subLine = '선행 해금 필요: ' + selState.prereq.name + ' Lv ' + havePre + '/' + selState.prereq.reqLv;
  } else if (selState.reason === 'essence') {
    subLine = edSel.name + ' 부족 (' + (selState.haveEss || 0) + '/' + selState.cost.essence + ') · ' + edSel.dayLabel + '/주말 사방 비전각 획득';
  }

  let costLine = '<span class="st-cost-line is-dim">선행 조건 달성 시 해금됩니다</span>';
  if (selState.reason === 'max') {
    costLine = '<span class="st-cost-line is-dim">최고 단계(극의) 달성</span>';
  } else if (selState.cost && selState.unlocked) {
    costLine = '<span class="st-cost-line">비용: 엽전 ' + selState.cost.coins.toLocaleString() + ' · 먹묵 ' + selState.cost.ink + ' · ' + edSel.name + ' ' + selState.cost.essence + '</span>';
  }
  let ctaHtml = '';
  if (selState.reason === 'max') {
    ctaHtml = '<span class="st-max-pill st-max-inline">극의</span>';
  } else if (!selState.unlocked) {
    ctaHtml = '<button type="button" class="btn mini st-act-btn" disabled>잠김</button>';
  } else {
    ctaHtml = '<button type="button" class="btn primary st-up-btn st-up-inline st-act-btn" data-act="upgrade-codex" data-id="' + selNode.id + '"' + (selState.ok ? '' : ' disabled') + '>연마 +1</button>';
  }

  return '<div class="st-wrap st-constellation-4c">' +
    '<div class="st-4grid st-5grid">' + colsHtml + '</div>' +
    '<div class="st-detail-compact" style="--st-accent:' + selSchool.accent + '">' +
      '<div class="st-detail-txt">' +
        '<b>' + selNode.name + ' <small>Lv.' + selState.lv + '/5</small></b>' +
        '<p>' + subLine + '</p>' +
        costLine +
      '</div>' +
      ctaHtml +
    '</div>' +
  '</div>';
}
