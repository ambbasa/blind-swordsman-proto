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
const TIER_LABEL = { 1: '초식', 2: '중식', 3: '오의' };

export function renderCodexSkillTreeHtml(save, activeSchoolId, selectedNodeId) {
  const essMap = ensureCodexEssence(save);
  let selNode = null;
  let selSchool = null;
  for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
    const sc = CODEX_TREE_SCHOOLS[i];
    for (let j = 0; j < sc.nodes.length; j++) {
      if (sc.nodes[j].id === selectedNodeId) { selNode = sc.nodes[j]; selSchool = sc; break; }
    }
    if (selNode) break;
  }
  const activeSc = CODEX_TREE_SCHOOLS.find(function (s) { return s.id === activeSchoolId; }) || selSchool || CODEX_TREE_SCHOOLS[0];
  if (!selNode) {
    selNode = activeSc.nodes[0];
    selSchool = activeSc;
  }
  const viewSc = activeSc;
  const displayNode = (selSchool && selSchool.id === viewSc.id) ? selNode : selNode;

  const tabsHtml = CODEX_TREE_SCHOOLS.map(function (sc) {
    const scLv = schoolTotalLv(save, sc);
    const ed = CODEX_ESSENCE_DEFS[sc.id] || CODEX_ESSENCE_DEFS.flash;
    const haveEss = essMap[sc.id] || 0;
    const isOn = sc.id === viewSc.id;
    const hasUp = sc.nodes.some(function (n) { return canUpgradeCodexNode(save, n.id).ok; });
    return '<button type="button" class="st4-sc-tab' + (isOn ? ' on' : '') + (hasUp ? ' has-up' : '') + '" data-act="select-school" data-id="' + sc.id + '" style="--sc-col:' + sc.color + '">' +
      '<span class="st4-sc-top"><b class="st4-sc-name">' + sc.name + '</b>' + (hasUp ? '<i class="st4-up-dot" aria-label="연마 가능"></i>' : '') + '</span>' +
      '<span class="st4-sc-meta"><img class="ui-ico st-ess-ico" src="assets/ui/' + ed.ico + '?v=v611" alt="" width="13" height="13"><em>' + haveEss + '</em> · ' + scLv + '/15</span>' +
    '</button>';
  }).join('');

  const viewEd = CODEX_ESSENCE_DEFS[viewSc.id] || CODEX_ESSENCE_DEFS.flash;
  const viewEss = essMap[viewSc.id] || 0;

  const nodesHtml = viewSc.nodes.map(function (n, idx) {
    const st = canUpgradeCodexNode(save, n.id);
    const isSel = n.id === selNode.id;
    const cls = 'st4-node' + (isSel ? ' sel' : '') + (st.reason === 'max' ? ' max' : '') + (!st.unlocked ? ' lock' : '') + (st.ok ? ' can' : '');
    const tierLbl = TIER_LABEL[idx + 1] || '초식';
    const curVal = formatBonusValue(n, st.lv);
    const nextVal = st.cost ? formatBonusValue(n, st.lv + 1) : curVal;
    let statusPill = '<span class="st4-st-pill">Lv.' + st.lv + '/' + n.maxLv + '</span>';
    let noteLine = n.desc + ' (' + curVal + (st.cost ? (' → ' + nextVal) : '') + ')';
    if (st.reason === 'max') {
      statusPill = '<span class="st4-st-pill is-max">극의 달성</span>';
      noteLine = n.desc + ' (' + curVal + ')';
    } else if (!st.unlocked && st.prereq) {
      const havePre = codexNodeLv(save, st.prereq.id);
      statusPill = '<span class="st4-st-pill is-lock">잠김</span>';
      noteLine = '선행 ' + st.prereq.name + ' Lv.' + havePre + '/' + st.prereq.reqLv + ' 필요';
    } else if (st.ok) {
      statusPill = '<span class="st4-st-pill is-can">연마 가능</span>';
    } else if (st.reason === 'essence') {
      noteLine = viewEd.name + ' 부족 (' + viewEss + '/' + st.cost.essence + ') · ' + viewEd.dayLabel + '/주말 비전각';
    }
    const conn = idx > 0
      ? '<div class="st4-conn' + (st.unlocked ? ' on' : '') + '"><span>' + (st.prereq ? ('선행 Lv.' + st.prereq.reqLv) : '') + '</span></div>'
      : '';
    return conn +
      '<button type="button" class="' + cls + '" data-act="select-codex" data-id="' + n.id + '" style="--sc-col:' + viewSc.color + '">' +
        '<div class="st4-node-top">' +
          '<span class="st4-tier">' + tierLbl + '</span>' +
          '<b class="st4-name">' + n.name + '</b>' +
          '<span class="st4-lv">Lv.' + st.lv + '/' + n.maxLv + '</span>' +
          statusPill +
        '</div>' +
        '<div class="st4-node-sub">' + noteLine + '</div>' +
      '</button>';
  }).join('');

  const selState = canUpgradeCodexNode(save, displayNode.id);
  const edSel = selState.essenceDef || CODEX_ESSENCE_DEFS.flash;
  const curVal = formatBonusValue(displayNode, selState.lv);
  const nextVal = selState.cost ? formatBonusValue(displayNode, selState.lv + 1) : curVal;

  let costLine = '<span class="st-cost-line is-dim">선행 조건 달성 시 해금</span>';
  if (selState.reason === 'max') {
    costLine = '<span class="st-cost-line is-dim">최고 단계(극의) 달성</span>';
  } else if (selState.cost && selState.unlocked) {
    costLine = '<span class="st-cost-line">엽전 ' + selState.cost.coins.toLocaleString() + ' · 먹묵 ' + selState.cost.ink + ' · ' + edSel.name + ' ' + selState.cost.essence + '</span>';
  }

  let ctaHtml = '';
  if (selState.reason === 'max') {
    ctaHtml = '<span class="st-max-pill st-max-inline">극의</span>';
  } else if (!selState.unlocked) {
    ctaHtml = '<button type="button" class="btn mini st-act-btn" disabled>잠김</button>';
  } else {
    ctaHtml = '<button type="button" class="btn mini' + (selState.ok ? ' primary' : '') + ' st-act-btn" data-act="upgrade-codex" data-id="' + displayNode.id + '"' + (selState.ok ? '' : ' disabled') + '>연마</button>';
  }

  return '<div class="st-wrap st4-wrap">' +
    '<div class="st4-school-tabs" role="tablist" aria-label="5대 유파">' + tabsHtml + '</div>' +
    '<div class="st-5grid st4-tree" style="--sc-col:' + viewSc.color + '">' + nodesHtml + '</div>' +
    '<div class="st-detail-compact st4-polish-bar" style="--sc-col:' + (selSchool ? selSchool.color : viewSc.color) + '">' +
      '<div class="st-dc-body">' +
        '<div class="st-dc-head"><b>' + displayNode.name + '</b><span class="st4-dc-val">' + curVal + (selState.cost ? (' → ' + nextVal) : '') + '</span></div>' +
        costLine +
      '</div>' +
      ctaHtml +
    '</div>' +
  '</div>';
}
