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
import { CODEX_TREE_SCHOOLS, CODEX_ESSENCE_DEFS, codexNodeCost, codexTreeBonuses, newSaveMeta } from '../../v2/js/meta.js';

/* 1. 5대 유파(섬광·화염·빙결·묵영·맹독) 및 선행 노드 계약 */
assert.equal(CODEX_TREE_SCHOOLS.length, 5);
assert.equal(Object.keys(CODEX_ESSENCE_DEFS).length, 5);
assert.equal(CODEX_PREREQ_LV, 2);
assert.equal(codexNodePrereq('flash_atk'), null);
assert.deepEqual(codexNodePrereq('flash_crit'), { id: 'flash_atk', name: '섬광 예리', reqLv: 2, tier: 1 });
assert.deepEqual(codexNodePrereq('poison_critdmg'), { id: 'poison_fin', name: '부식 혈독', reqLv: 2, tier: 2 });
assert.deepEqual(codexNodeCost(0), { coins: 300 + 4 * 70 + 2 * 100, ink: 0, essence: 0, steel: 0, jade: 0 });
assert.deepEqual(codexNodeCost(4), { coins: 10809 + 78 * 70 + 16 * 100, ink: 0, essence: 0, steel: 0, jade: 0 });

/* 2. 선행 해금 + 엽전·먹묵·유파 전용 재화 3종 체크 */
const s = newSaveMeta();
s.coins = 50000;
s.ink = 500;
s.codexTree = {};
s.codexEssence = { flash: 0, flame: 0, frost: 0, poison: 0, shadow: 0 };

assert.equal(isCodexNodeUnlocked(s, 'flash_atk'), true);
assert.equal(isCodexNodeUnlocked(s, 'flash_crit'), false);

/* v634: 유파 정수 없이 엽전만으로 연마 가능 (비전서 2장 교착 해소) */
const noEss = canUpgradeCodexNode(s, 'flash_atk');
assert.equal(noEss.ok, true);
assert.equal(noEss.cost.essence, 0);

s.codexEssence.poison = 20;
assert.equal(canUpgradeCodexNode(s, 'flash_atk').ok, true);
assert.equal(canUpgradeCodexNode(s, 'poison_dot').ok, true);
const poor = Object.assign({}, s, { coins: 0 });
assert.equal(canUpgradeCodexNode(poor, 'flash_atk').ok, false);
assert.equal(canUpgradeCodexNode(poor, 'flash_atk').reason, 'cost');

s.codexEssence.flash = 20;
assert.equal(canUpgradeCodexNode(s, 'flash_atk').ok, true);

const lockedRes = canUpgradeCodexNode(s, 'flash_crit');
assert.equal(lockedRes.ok, false);
assert.equal(lockedRes.reason, 'locked');

s.codexTree.flash_atk = 2;
assert.equal(isCodexNodeUnlocked(s, 'flash_crit'), true, 'Lv 2 달성 시 중식 해금');
assert.equal(canUpgradeCodexNode(s, 'flash_crit').ok, true);

s.codexTree.flash_crit = 2;
assert.equal(isCodexNodeUnlocked(s, 'flash_chg'), true, '중식 Lv 2 달성 시 오의 해금');
assert.equal(schoolTotalLv(s, CODEX_TREE_SCHOOLS[0]), 4);

/* 맹독 비전서 보너스 반영 확인 */
s.codexTree.poison_dot = 2;
s.codexTree.poison_fin = 2;
s.codexTree.poison_critdmg = 1;
const tb = codexTreeBonuses(s);
assert.ok(Math.abs(tb.poisonDotAdd - 0.12) < 1e-6);
assert.ok(Math.abs(tb.finisherAdd - 0.08) < 1e-6);
assert.ok(Math.abs(tb.critDmgAdd - 0.06) < 1e-6);

/* 3. 구 세이브 하위 호환 */
const legacy = { coins: 10000, ink: 100, codexTree: { flame_rip: 1 } };
assert.equal(isCodexNodeUnlocked(legacy, 'flame_rip'), true);

/* 4. 5열 성좌 트리 HTML 렌더링 및 CSS 무결성 */
const html = renderCodexSkillTreeHtml(s, 'flash', 'poison_dot');
assert.ok(html.includes('st-5grid') && html.includes('섬광') && html.includes('화염') && html.includes('빙결') && html.includes('맹독') && html.includes('묵영'));
assert.ok(html.includes('엽전으로 연마') && html.includes('data-act="upgrade-codex"'));
assert.equal(html.includes('조각 보유') || html.includes('독사 진액'), false, '비전서에 폐기된 정수 보유 문구가 남으면 안 된다');

const menuCss = fs.readFileSync(new URL('../../v2/css/menu-ux.css', import.meta.url), 'utf8');
assert.equal(/transition:\s*all\b/.test(menuCss), false, 'menu-ux.css에 transition: all 금지');
const tiny = [...menuCss.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => parseFloat(m[1])).filter((v) => v < 10.5);
assert.equal(tiny.length, 0, 'menu-ux.css에 10.5px 미만 폰트 금지');

console.log('[codexSkillTree.test] ALL PASSED');
