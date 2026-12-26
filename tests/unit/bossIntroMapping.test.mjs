import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STAGES, BOSS_QUOTES, MIDBOSS_INTRO_QUOTES, actOf } from '../../v2/js/modules/stages.js';
import { resolveBossIntroQuote, createBossCinematic } from '../../v2/js/modules/bossCinematic.js';
import { getStoryCutscene } from '../../v2/js/modules/storyData.js';

test('v618 boss intro dialogue: every stage 1..16 has accurate boss-matched quote and Stage 6 monk never gets Gumiho line', () => {
  const seenMidbossQuotes = new Set();
  for (const st of STAGES) {
    const act = actOf(st.id);
    const quote = resolveBossIntroQuote(st, act, BOSS_QUOTES, getStoryCutscene);
    assert.ok(quote && quote.length > 6, 'Stage ' + st.id + ' (' + st.bossName + ') must have non-empty intro quote');
    if (st.id % 4 !== 0) {
      assert.ok(st.bossGlbKey && MIDBOSS_INTRO_QUOTES[st.bossGlbKey], 'Midboss stage ' + st.id + ' must have MIDBOSS_INTRO_QUOTES entry');
      assert.equal(quote, MIDBOSS_INTRO_QUOTES[st.bossGlbKey], 'Midboss stage ' + st.id + ' must use its own quote');
      assert.notEqual(quote, BOSS_QUOTES[act].enter, 'Midboss stage ' + st.id + ' must never inherit act-finale BOSS_QUOTES[' + act + '].enter');
      assert.ok(!seenMidbossQuotes.has(quote), 'Midboss quotes must be unique across stages (dup at stage ' + st.id + ')');
      seenMidbossQuotes.add(quote);
    } else {
      assert.ok(quote.includes('「') && quote.includes('」'), 'Finale stage ' + st.id + ' quote should be bracketed');
    }
  }
  const st6 = STAGES.find((s) => s.id === 6);
  assert.equal(st6.bossName, '눈 밑의 중');
  const q6 = resolveBossIntroQuote(st6, 2, BOSS_QUOTES, getStoryCutscene);
  assert.ok(!q6.includes('아홉 꼬리'), 'Stage 6 눈 밑의 중 must never show Gumiho dialogue');
  assert.ok(q6.includes('향불') || q6.includes('설산'), 'Stage 6 눈 밑의 중 must show monk-themed dialogue');
});

test('v618 result guard: boss intro and phase cut are blocked when result modal is shown or run ended', () => {
  const ovResult = { classList: { contains: (c) => c === 'show' } };
  const bossEl = { hidden: true, classList: { add() {}, remove() {} }, addEventListener() {} };
  const mkRt = (playing, lost, resultShown) => ({
    $: (id) => (id === 'ov-result' ? (resultShown ? ovResult : { classList: { contains: () => false } }) : id === 'bossCinema' ? bossEl : null),
    S: { playing, won: false, lost, stageNo: 6, hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 } },
    CFG: { camLookY: 1.2 },
    BOSS_QUOTES,
    actOf,
    three: { camera: { position: { x: 0, y: 10, z: 10 } } }
  });
  const boss = { x: 0, z: 5, alive: true };
  const st6 = STAGES.find((s) => s.id === 6);

  const cinEnded = createBossCinematic(mkRt(false, true, false));
  assert.equal(cinEnded.startBossIntro(boss, st6), false, 'startBossIntro blocked when run lost');
  assert.equal(cinEnded.startPhaseCut(boss, 2, '광폭화', '대사'), false, 'startPhaseCut blocked when run lost');

  const cinModal = createBossCinematic(mkRt(true, false, true));
  assert.equal(cinModal.startBossIntro(boss, st6), false, 'startBossIntro blocked when #ov-result is visible');
  assert.equal(cinModal.startPhaseCut(boss, 2, '광폭화', '대사'), false, 'startPhaseCut blocked when #ov-result is visible');
});

test('v618 victory result CTA: full-width top row + 3-column secondary action row', () => {
  const runLoopSrc = fs.readFileSync('v2/js/modules/runLoop.js', 'utf8');
  const cssSrc = fs.readFileSync('v2/css/ui-v4.css', 'utf8');
  assert.match(runLoopSrc, /classList\.toggle\('is-victory-next', isVictoryNext\)/);
  assert.match(cssSrc, /#ov-result \.result-actions\.is-victory-next\s*\{[\s\S]*grid-template-columns:\s*repeat\(3/);
  assert.match(cssSrc, /#ov-result \.result-actions\.is-victory-next #btnResultGo\s*\{[\s\S]*grid-column:\s*1 \/ -1/);
});
