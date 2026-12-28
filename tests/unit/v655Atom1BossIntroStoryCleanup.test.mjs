/* v655 Atom 1: 보스 입장 3D 클로즈업 제거 + 전투 흐름 스토리 정리 + 막 완결 봉인 선택 결과 화면 이관 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBossCinematic } from '../../v2/js/modules/bossCinematic.js';
import { renderResultSealChoice } from '../../v2/js/modules/bossMetaHelper.js';
import { STAGES, actOf, BOSS_QUOTES } from '../../v2/js/modules/stages.js';
import { STORY_ORDER, STORY_SEAL_CHOICES } from '../../v2/js/modules/storyData.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function fnBody(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let depth = 0, started = false;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') { depth++; started = true; }
    else if (src[j] === '}') { depth--; if (started && depth === 0) return src.slice(i, j + 1); }
  }
  return src.slice(i);
}

test('v655 보스 입장: 3D 클로즈업·일시정지·등장 줌·폴백 대치 컷씬이 발동하지 않는다', () => {
  const cin = read('v2/js/modules/bossCinematic.js');
  const intro = fnBody(cin, 'startBossIntro');
  assert.match(intro, /return false;\s*\}$/, 'startBossIntro always returns false');
  assert.doesNotMatch(intro, /paused\s*=\s*'bossIntro'|classList\.add\([^)]*'show'/);

  const nodes = {};
  const mk = (id) => (nodes[id] ||= { id, hidden: true, textContent: '', classList: { s: new Set(), add(...c) { c.forEach((x) => this.s.add(x)); }, remove(...c) { c.forEach((x) => this.s.delete(x)); }, contains(c) { return this.s.has(c); } }, addEventListener() {} });
  const S = { playing: true, won: false, lost: false, paused: null, stageNo: 4, hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 } };
  const cam = { position: { x: 22, y: 44, z: 22 } };
  const c = createBossCinematic({ $: mk, S, CFG: { camLookY: 1.2 }, BOSS_QUOTES, actOf, three: { camera: cam }, qa: {} });
  const st4 = STAGES.find((s) => s.id === 4);
  assert.equal(c.startBossIntro({ x: 0, z: 5, alive: true }, st4, {}), false);
  assert.equal(S.paused, null, 'no bossIntro pause');
  assert.equal(c.isBossIntroActive(), false);
  assert.equal(c.applyBossIntroCam(0.016), false, 'camera is not taken over');
  assert.equal(mk('bossCinema').hidden, true, 'letterbox cinematic overlay stays hidden');
  const phase = fnBody(cin, 'startPhaseCut');
  assert.match(phase, /rt\.S\.paused = 'bossIntro'/);
  assert.match(phase, /dur: 1\.65/);
  assert.match(cin, /function applyBossIntroCam[\s\S]*state\.isPhaseCut \? 10\.2/, 'phase cut closeup camera (Atom 6 scope) is untouched');

  const sf = read('v2/js/modules/stageFlow.js');
  const spawn = fnBody(sf, 'spawnBoss');
  assert.doesNotMatch(spawn, /startBossIntro|triggerBossDynamicCam\('encounter'\)|camZoomAmt\s*=\s*3\.2/);
  assert.doesNotMatch(spawn, /boss_enter_/);
  assert.match(spawn, /rt\.showBossCard\(rt\.S\.stage\)/);
});

test('v655 보스 호칭 배너: 1.2초 표시 + 0.3초 페이드, 논블로킹, 대사 줄 없음, 상단 석판 스타일', () => {
  const meta = read('v2/js/modules/bossMetaHelper.js');
  const card = fnBody(meta, 'showBossCard');
  assert.match(card, /customLine \? 1850 : 1200/);
  assert.match(card, /ln\.hidden = !customLine/);
  assert.match(card, /귀물 강림/);
  const css = read('v2/css/siman.css');
  const blk = css.slice(css.indexOf('v655 Atom 1: 보스 입장 상단 호칭 배너'));
  assert.match(blk, /#bossCard \{[^}]*top: calc\(/);
  assert.match(blk, /pointer-events: none/);
  assert.match(blk, /#bossCard\.show\.out \{ opacity: 0; \}/);
  assert.match(read('v2/index.html'), /id="bossCard" hidden aria-hidden="true"/);
});

test('v655 스토리: 전체화면 컷씬·장 배너·2국면 말풍선·결과 유언이 자동 노출되지 않는다', () => {
  const sf = read('v2/js/modules/stageFlow.js');
  assert.doesNotMatch(fnBody(sf, 'goStageNow'), /playStoryCutscene/);
  const rl = read('v2/js/modules/runLoop.js');
  assert.doesNotMatch(rl, /playStoryCutscene\(/);
  assert.doesNotMatch(rl, /act_clear_|ending_true|result-boss-quote/);
  assert.doesNotMatch(read('v2/js/modules/bossPhaseRites.js'), /showBattleQuote\(/);
  assert.doesNotMatch(sf, /playStoryCutscene\(/);
});

test('v655 도감 이야기 탭: 24편 선택 열람 유지', () => {
  assert.equal(STORY_ORDER.length, 24);
  const cx = read('v2/js/modules/codexView.js');
  assert.match(cx, /ctab === 'story'/);
  assert.match(cx, /data-csid/);
  assert.match(read('v2/js/game.js'), /onPlayCutscene: function \(cid\) \{ playStoryCutscene\(cid, \{ force: true, skipMark: true \}\); \}/);
});

test('v655 막 완결 결과 화면: 봉인 선택 2버튼이 storyBlessing 을 저장한다', () => {
  const mkBtn = () => {
    const b = { attrs: {}, cls: new Set(), h: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(t, f) { this.h[t] = f; }, classList: null };
    b.classList = { toggle(c, on) { if (on) b.cls.add(c); else b.cls.delete(c); }, contains(c) { return b.cls.has(c); } };
    return b;
  };
  let btns = [];
  const endEl = {
    hidden: true, _html: '',
    set innerHTML(v) {
      this._html = v;
      btns = [...v.matchAll(/data-seal="(\w+)"/g)].map((m) => { const b = mkBtn(); b.attrs['data-seal'] = m[1]; return b; });
    },
    get innerHTML() { return this._html; },
    querySelectorAll() { return btns; }
  };
  let persisted = 0;
  const rt = { S: { challenge: null, noScore: false }, STAGES, save: { storyBlessing: '' }, persist() { persisted++; }, toast() {} };
  renderResultSealChoice(rt, endEl, true, { id: 4 });
  assert.equal(endEl.hidden, false);
  assert.equal(btns.length, 2);
  assert.match(endEl.innerHTML, /정화 봉인/);
  assert.match(endEl.innerHTML, /먹기 흡수/);
  btns[1].h.click({ stopPropagation() {} });
  assert.equal(rt.save.storyBlessing, 'absorb');
  assert.ok(persisted >= 1);
  assert.ok(btns[1].cls.has('picked'));
  btns[0].h.click({ stopPropagation() {} });
  assert.equal(rt.save.storyBlessing, 'purify', 'choice can be changed before leaving');
  assert.deepEqual(STORY_SEAL_CHOICES.map((c) => c.id), ['purify', 'absorb']);

  for (const [win, st, extra] of [[false, { id: 4 }, {}], [true, { id: 3 }, {}], [true, { id: 16 }, {}], [true, { id: 8 }, { challenge: 'bossrush' }]]) {
    const r2 = { ...rt, S: { challenge: null, noScore: false, ...extra } };
    renderResultSealChoice(r2, endEl, win, st);
    assert.equal(endEl.hidden, true, 'no seal choice for ' + JSON.stringify([win, st, extra]));
  }
  renderResultSealChoice(rt, endEl, true, { id: 12 });
  assert.equal(endEl.hidden, false, 'act 3 clear shows seal choice');

  /* 다음 판 적용 로직(stageFlow)은 그대로 */
  const sf = read('v2/js/modules/stageFlow.js');
  assert.match(sf, /rt\.save\.storyBlessing/);
  assert.match(sf, /sb === 'purify'/);
  assert.match(sf, /sb === 'absorb'/);
});

test('v655 cache version is pinned', () => {
  assert.match(read('v2/sw.js'), /siman-v659/);
});
