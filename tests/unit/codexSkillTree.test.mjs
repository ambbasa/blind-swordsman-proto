import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CODEX_PREREQ_LV,
  codexNodePrereq,
  isCodexNodeUnlocked,
  canUpgradeCodexNode,
  schoolTotalLv,
  renderCodexSkillTreeHtml
} from '../../v2/js/modules/codexSkillTree.js';
import { CODEX_TREE_SCHOOLS, newSaveMeta } from '../../v2/js/meta.js';

/* 1. 선행 노드 계약 (초식→중식→오의, 각 선행 Lv 2 필요) */
assert.equal(CODEX_PREREQ_LV, 2);
assert.equal(codexNodePrereq('flash_atk'), null);
assert.deepEqual(codexNodePrereq('flash_crit'), { id: 'flash_atk', name: '섬광 예리', reqLv: 2, tier: 1 });
assert.deepEqual(codexNodePrereq('flash_chg'), { id: 'flash_crit', name: '극검 통찰', reqLv: 2, tier: 2 });

/* 2. 선행 해금 단계별 검증 */
const s = newSaveMeta();
s.coins = 50000;
s.ink = 500;
s.codexTree = {};

assert.equal(isCodexNodeUnlocked(s, 'flash_atk'), true);
assert.equal(isCodexNodeUnlocked(s, 'flash_crit'), false);
assert.equal(isCodexNodeUnlocked(s, 'flash_chg'), false);

const lockedRes = canUpgradeCodexNode(s, 'flash_crit');
assert.equal(lockedRes.ok, false);
assert.equal(lockedRes.reason, 'locked');

s.codexTree.flash_atk = 1;
assert.equal(isCodexNodeUnlocked(s, 'flash_crit'), false, 'Lv 1에서는 중식 잠금 유지');

s.codexTree.flash_atk = 2;
assert.equal(isCodexNodeUnlocked(s, 'flash_crit'), true, 'Lv 2 달성 시 중식 해금');
assert.equal(canUpgradeCodexNode(s, 'flash_crit').ok, true);
assert.equal(isCodexNodeUnlocked(s, 'flash_chg'), false, '오의는 여전히 잠금');

s.codexTree.flash_crit = 2;
assert.equal(isCodexNodeUnlocked(s, 'flash_chg'), true, '중식 Lv 2 달성 시 오의 해금');
assert.equal(schoolTotalLv(s, CODEX_TREE_SCHOOLS[0]), 4);

/* 3. 구 세이브 하위 호환 (이미 상위 노드가 Lv >= 1이면 잠기지 않음) */
const legacy = { coins: 10000, ink: 100, codexTree: { flame_rip: 1 } };
assert.equal(isCodexNodeUnlocked(legacy, 'flame_rip'), true);

/* 4. 스킬 트리 HTML 렌더링 및 메뉴 UX CSS 무결성 검증 */
const html = renderCodexSkillTreeHtml(s, 'flash', 'flash_chg');
assert.ok(html.includes('st-shell') && html.includes('st-tier-track') && html.includes('st-branch'));
assert.ok(html.includes('st-4col-grid') && html.includes('섬광') && html.includes('화염') && html.includes('빙결') && html.includes('묵영'));
assert.ok(html.includes('data-act="upgrade-codex"'));

const menuCss = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
assert.equal(/transition:\s*all\b/.test(menuCss), false, 'menu-ux.css에 transition: all 금지');
const tiny = [...menuCss.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => parseFloat(m[1])).filter((v) => v < 10.5);
assert.equal(tiny.length, 0, 'menu-ux.css에 10.5px 미만 폰트 금지');

console.log('[codexSkillTree.test] ALL PASSED');
