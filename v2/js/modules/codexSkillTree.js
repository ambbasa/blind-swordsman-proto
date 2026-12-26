import { CODEX_TREE_SCHOOLS, CODEX_ESSENCE_DEFS, codexNodeLv, codexNodeCost, codexSchoolOfNode, ensureCodexEssence } from '../meta.js';

export const CODEX_PREREQ_LV = 2;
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
  if (!cost) return { ok: false, reason: 'max', lv, cost: null, unlocked: true, schoolId, essenceDef: essDef };
  if (!unlocked) {
    return { ok: false, reason: 'locked', lv, cost, unlocked: false, prereq: codexNodePrereq(nodeId), schoolId, essenceDef: essDef };
  }
  const coins = (save && save.coins) || 0;
  const ink = (save && save.ink) || 0;
  const essMap = ensureCodexEssence(save);
  const haveEss = essMap[schoolId] || 0;
  const needEss = cost.essence || 0;
  const afford = coins >= cost.coins && ink >= cost.ink && haveEss >= needEss;
  const reason = afford ? null : (haveEss < needEss ? 'essence' : 'cost');
  return { ok: afford, reason, lv, cost, unlocked: true, schoolId, haveEss, essenceDef: essDef };
}

export function canSchoolUpgradeNow(save, school) {
  if (!school || !Array.isArray(school.nodes)) return false;
  return school.nodes.some((n) => canUpgradeCodexNode(save, n.id).ok);
}

export function schoolTotalLv(save, school) {
  let sum = 0;
  for (let i = 0; i < school.nodes.length; i++) sum += codexNodeLv(save, school.nodes[i].id);
  return sum;
}

function formatBonusValue(node, lv) {
  if (lv <= 0) return '0' + (node.unit || '');
  return node.unit === '%' ? ('+' + Math.round(lv * node.step * 100) + '%') : ('+' + (lv * node.step));
}

function renderLevelPips(lv, maxLv) {
  let html = '<span class="st5-pips" aria-hidden="true">';
  for (let i = 1; i <= maxLv; i++) {
    html += '<i class="st5-pip' + (i <= lv ? ' on' : '') + '"></i>';
  }
  return html + '</span>';
}

export function resolveCodexSelection(activeSchoolId, selectedNodeId) {
  let selNode = null;
  let selSchool = null;
  if (selectedNodeId) {
    for (let i = 0; i < CODEX_TREE_SCHOOLS.length; i++) {
      const sc = CODEX_TREE_SCHOOLS[i];
      for (let j = 0; j < sc.nodes.length; j++) {
        if (sc.nodes[j].id === selectedNodeId) { selNode = sc.nodes[j]; selSchool = sc; break; }
      }
      if (selNode) break;
    }
  }
  if (selNode && selSchool) return { school: selSchool, node: selNode };
  const fallbackSc = CODEX_TREE_SCHOOLS.find((s) => s.id === activeSchoolId) || CODEX_TREE_SCHOOLS[0];
  return { school: fallbackSc, node: fallbackSc.nodes[0] };
}

export function renderCodexSkillTreeHtml(save, activeSchoolId, selectedNodeId) {
  const essMap = ensureCodexEssence(save);
  const resolved = resolveCodexSelection(activeSchoolId, selectedNodeId);
  const viewSc = resolved.school;
  const displayNode = resolved.node;

  const tabsHtml = CODEX_TREE_SCHOOLS.map((sc) => {
    const scLv = schoolTotalLv(save, sc);
    const ed = CODEX_ESSENCE_DEFS[sc.id] || CODEX_ESSENCE_DEFS.flash;
    const haveEss = essMap[sc.id] || 0;
    const isOn = sc.id === viewSc.id;
    const hasUp = canSchoolUpgradeNow(save, sc);
    return '<button type="button" class="st4-sc-tab' + (isOn ? ' on' : '') + (hasUp ? ' has-up' : '') + '" data-act="select-school" data-id="' + sc.id + '" style="--sc-col:' + (sc.accent || '#5be8d2') + '">' +
      '<span class="st4-sc-top"><b class="st4-sc-name">' + sc.name.replace(' 비전서', '') + '</b>' + (hasUp ? '<i class="st4-up-dot" aria-label="연마 가능"></i>' : '') + '</span>' +
      '<span class="st4-sc-meta"><img class="ui-ico st-ess-ico" src="assets/ui/' + ed.ico + '?v=v629" alt="" width="13" height="13"><em>' + haveEss + '</em> · ' + scLv + '/15</span>' +
    '</button>';
  }).join('');

  const viewEd = CODEX_ESSENCE_DEFS[viewSc.id] || CODEX_ESSENCE_DEFS.flash;
  const viewEss = essMap[viewSc.id] || 0;
  const viewLv = schoolTotalLv(save, viewSc);

  const crestHtml =
    '<div class="st5-crest" style="--sc-col:' + (viewSc.accent || '#5be8d2') + '">' +
      '<div class="st5-crest-left">' +
        '<span class="st5-crest-orb"><img src="assets/ui/' + viewEd.ico + '?v=v629" alt="" width="24" height="24"></span>' +
        '<div><b class="st5-crest-name">' + viewSc.name + '</b><span class="st5-crest-sub">' + viewEd.name + ' 보유 <em>' + viewEss + '</em></span></div>' +
      '</div>' +
      '<span class="st5-crest-lv">수련도 <b>' + viewLv + '</b>/15</span>' +
    '</div>';

  const nodesHtml = viewSc.nodes.map((n, idx) => {
    const st = canUpgradeCodexNode(save, n.id);
    const isSel = n.id === displayNode.id;
    const isMax = st.reason === 'max';
    const cls = 'st4-node st5-node' + (isSel ? ' sel' : '') + (isMax ? ' max' : '') + (!st.unlocked ? ' lock' : '') + (st.ok ? ' can' : '');
    const tierLbl = CODEX_TIER_LABELS[idx] || '초식';
    const curVal = formatBonusValue(n, st.lv);
    const nextVal = st.cost ? formatBonusValue(n, st.lv + 1) : curVal;

    let statusPill = '<span class="st4-st-pill is-wait">재화 부족</span>';
    let noteLine = n.desc;
    let statDelta = '<span class="st5-delta">' + curVal + ' → <b>' + nextVal + '</b></span>';
    if (isMax) {
      statusPill = '<span class="st4-st-pill is-max">극의 완료</span>';
      statDelta = '<span class="st5-delta is-max">최대 ' + curVal + '</span>';
    } else if (!st.unlocked && st.prereq) {
      const havePre = codexNodeLv(save, st.prereq.id);
      statusPill = '<span class="st4-st-pill is-lock">잠김</span>';
      noteLine = '선행 ' + st.prereq.name + ' Lv.' + havePre + '/' + st.prereq.reqLv + ' 달성 시 해금';
      statDelta = '<span class="st5-delta is-lock">Lv.0/' + n.maxLv + '</span>';
    } else if (st.ok) {
      statusPill = '<span class="st4-st-pill is-can">연마 가능</span>';
    } else if (st.reason === 'essence') {
      statusPill = '<span class="st4-st-pill is-wait">' + viewEd.name.split(' ')[0] + ' 부족</span>';
      noteLine = viewEd.name + ' ' + viewEss + '/' + st.cost.essence + ' · ' + viewEd.dayLabel + '/주말 비전각';
    }

    const conn = idx > 0
      ? '<div class="st4-conn st5-conn' + (st.unlocked ? ' on' : '') + '">' +
          '<span class="st5-conn-line" aria-hidden="true"></span>' +
          '<span class="st5-conn-badge">' + (st.unlocked ? '해금됨' : ('선행 Lv.' + (st.prereq ? st.prereq.reqLv : CODEX_PREREQ_LV))) + '</span>' +
          '<span class="st5-conn-line" aria-hidden="true"></span>' +
        '</div>'
      : '';

    return conn +
      '<button type="button" class="' + cls + '" data-act="select-codex" data-id="' + n.id + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" style="--sc-col:' + (viewSc.accent || '#5be8d2') + '">' +
        '<div class="st5-node-sigil">' +
          '<img src="assets/ui/' + viewEd.ico + '?v=v629" alt="" width="24" height="24">' +
          '<span class="st5-sigil-tier">' + tierLbl + '</span>' +
        '</div>' +
        '<div class="st5-node-main">' +
          '<div class="st4-node-top">' +
            '<b class="st4-name">' + n.name + '</b>' +
            '<span class="st4-lv">Lv.' + st.lv + '/' + n.maxLv + '</span>' +
            statusPill +
          '</div>' +
          '<div class="st4-node-sub">' + noteLine + '</div>' +
          '<div class="st5-node-foot">' + renderLevelPips(st.lv, n.maxLv) + statDelta + '</div>' +
        '</div>' +
      '</button>';
  }).join('');

  const selState = canUpgradeCodexNode(save, displayNode.id);
  const edSel = selState.essenceDef || CODEX_ESSENCE_DEFS.flash;
  const curVal = formatBonusValue(displayNode, selState.lv);
  const nextVal = selState.cost ? formatBonusValue(displayNode, selState.lv + 1) : curVal;

  let costLine = '<span class="st-cost-line is-dim">선행 ' + (selState.prereq ? (selState.prereq.name + ' Lv.' + selState.prereq.reqLv) : '조건') + ' 달성 시 해금</span>';
  if (selState.reason === 'max') {
    costLine = '<span class="st-cost-line is-dim">최고 단계(극의) 달성 완료</span>';
  } else if (selState.cost && selState.unlocked) {
    const coinsOk = ((save && save.coins) || 0) >= selState.cost.coins;
    const inkOk = ((save && save.ink) || 0) >= selState.cost.ink;
    const essOk = (selState.haveEss || 0) >= (selState.cost.essence || 0);
    costLine = '<span class="st-cost-line">' +
      '<em class="' + (coinsOk ? 'ok' : 'lack') + '">엽전 ' + selState.cost.coins.toLocaleString() + '</em> · ' +
      '<em class="' + (inkOk ? 'ok' : 'lack') + '">먹묵 ' + selState.cost.ink + '</em> · ' +
      '<em class="' + (essOk ? 'ok' : 'lack') + '">' + edSel.name + ' ' + selState.cost.essence + '</em>' +
    '</span>';
  }

  let ctaHtml = '';
  if (selState.reason === 'max') {
    ctaHtml = '<span class="st-max-pill st-max-inline">극의</span>';
  } else if (!selState.unlocked) {
    ctaHtml = '<button type="button" class="btn mini st-act-btn" disabled>잠김</button>';
  } else {
    ctaHtml = '<button type="button" class="btn mini' + (selState.ok ? ' primary' : '') + ' st-act-btn" data-act="upgrade-codex" data-id="' + displayNode.id + '"' + (selState.ok ? '' : ' disabled') + '>' + (selState.ok ? '연마' : '재화 부족') + '</button>';
  }

  return '<div class="st-wrap st4-wrap" data-selected-node="' + displayNode.id + '" data-active-school="' + viewSc.id + '">' +
    '<div class="st4-school-tabs" role="tablist" aria-label="5대 유파">' + tabsHtml + '</div>' +
    crestHtml +
    '<div class="st-5grid st4-tree st5-tree" style="--sc-col:' + (viewSc.accent || '#5be8d2') + '">' + nodesHtml + '</div>' +
    '<div class="st-detail-compact st4-polish-bar" data-bar-node="' + displayNode.id + '" style="--sc-col:' + (viewSc.accent || '#5be8d2') + '">' +
      '<div class="st-dc-body">' +
        '<div class="st-dc-head"><b>' + displayNode.name + '</b><span class="st4-dc-val">' + curVal + (selState.cost ? (' → ' + nextVal) : '') + '</span></div>' +
        costLine +
      '</div>' +
      ctaHtml +
    '</div>' +
  '</div>';
}
