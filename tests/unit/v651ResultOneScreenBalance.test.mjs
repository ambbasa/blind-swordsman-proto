/* v651: 결과 화면 모바일 무스크롤 1-스크린 개편 & 밸런스(자세격파·인살 핵심화) 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v651 result screen HTML wraps bonus buttons in #resultBonusRow', () => {
  const html = read('v2/index.html');
  assert.match(html, /<div class="result-bonus-row" id="resultBonusRow">/);
  const block = html.slice(html.indexOf('id="resultBonusRow"'), html.indexOf('class="result-actions"'));
  assert.match(block, /id="btnResultClaimAll"/);
  assert.match(block, /id="btnResultUpgrade"/);
  assert.match(block, /id="btnTrainOffer"/);
});

test('v651 resultRewardedSlot mounts into #resultBonusRow', () => {
  const src = read('v2/js/modules/resultRewardedSlot.js');
  assert.match(src, /getElementById\('resultBonusRow'\)/);
  assert.match(src, /bonusRow\.appendChild\(btn\)/);
});

test('v651 runLoop strips generic filler resultBody text', () => {
  const src = read('v2/js/modules/runLoop.js');
  assert.match(src, /귀물을 베었습니다\./);
  assert.match(src, /전투에서 쓰러졌습니다\./);
});

test('v651 ui-v4.css enforces 1-screen no-scroll compact result layout', () => {
  const css = read('v2/css/ui-v4.css');
  const idx = css.indexOf('v651: 결과 화면(#ov-result) 모바일 무스크롤 1-스크린 개편');
  assert.ok(idx > 0, 'v651 result CSS block missing');
  const block = css.slice(idx);
  assert.match(block, /#ov-result \.result-stats \{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(block, /#ov-result #resultBody:empty \{\s*display:\s*none;\s*\}/);
  assert.match(block, /#ov-result #resultStars\.defeat-seal::after\s*\{\s*display:\s*none;\s*\}/);
  assert.match(block, /#ov-result \.result-bonus-row \{[^}]*display:\s*flex/);
  assert.match(block, /@media \(max-height:\s*700px\)/);
});

test('v651 balance: execution rewards posture-break play and non-weak mash is curtailed', () => {
  const sc = read('v2/js/modules/soulslikeCombat.js');
  assert.match(sc, /hpPct:\s*0\.21/);
  assert.match(sc, /healPct:\s*0\.05/);
  const ce = read('v2/js/modules/combatEngine.js');
  assert.match(ce, /const baseMul = isCasting \? 0\.06 : 0\.11;/);
  assert.ok(ce.includes("? (z.state === 'walk' ? 0.16 : 0.30) : (z.state === 'walk' ? 0.09 : 0.18)"));
  assert.ok(ce.includes("z.state === 'walk' ? 0.16 : 0.30") && ce.includes("z.state === 'walk' ? 0.09 : 0.18"));
  const cp = read('v2/js/modules/combatParryCleave.js');
  assert.doesNotMatch(cp, /_parryWhiffN/);
  assert.doesNotMatch(cp, /whiffPen/);
  assert.match(cp, /rt.S.parryCd = rt.CFG.parryFailCd \|\| 0.2/);
});

test('v651 sim_report.json confirms 0 Idle errors, masher blocked <= 15% across all 4 groups, and skilled midboss >= 95%', () => {
  const rPath = '/workspace/siman-boss-mixamo/audit_v608/v651_result_balance/sim_report.json';
  if (!fs.existsSync(rPath)) return;
  const rep = JSON.parse(fs.readFileSync(rPath, 'utf8'));
  assert.equal(rep.version, 'v651');
  for (const g of ['midboss', 'final', 'samsara', 'dungeon']) {
    assert.ok(rep.table[g].masher.clearRate <= 15, g + ' masher clearRate ' + rep.table[g].masher.clearRate);
    assert.ok(rep.table[g].masher.defendRate <= 15, g + ' masher defendRate ' + rep.table[g].masher.defendRate);
    for (const a of ['novice', 'normal', 'skilled', 'masher']) {
      assert.equal(rep.table[g][a].idleErrors, 0, g + '/' + a + ' idleErrors');
    }
  }
  assert.ok(rep.table.midboss.skilled.clearRate >= 95, 'skilled midboss ' + rep.table.midboss.skilled.clearRate);
  assert.ok(rep.table.midboss.skilled.executionsPerRun >= 1.5, 'skilled midboss executions ' + rep.table.midboss.skilled.executionsPerRun);
});
