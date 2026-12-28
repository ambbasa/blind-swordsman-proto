/* v660 Atom 6: 보스 2·3국면 전환 1.65초 로우앵글 3D 클로즈업 제거 + 비차단 국면 배너 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBossCinematic } from '../../v2/js/modules/bossCinematic.js';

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

function mkDom() {
  const nodes = {};
  const mk = (id) => (nodes[id] ||= {
    id, hidden: true, textContent: '',
    classList: { s: new Set(), add(...c) { c.forEach((x) => this.s.add(x)); }, remove(...c) { c.forEach((x) => this.s.delete(x)); }, contains(c) { return this.s.has(c); } },
    addEventListener() {},
    querySelector(sel) { return sel === '.bc-kicker' ? mk(id + ':kicker') : null; }
  });
  return { nodes, mk };
}

function mkCin(mk, S, extra) {
  return createBossCinematic(Object.assign({
    $: mk, S, CFG: { camLookY: 1.2 }, actOf: () => 1,
    three: { camera: { position: { x: 22, y: 44, z: 22 } } }, qa: { noDelay: true }
  }, extra || {}));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('v660 startPhaseCut: 3D 카메라 클로즈업·시네마틱 락·일시정지를 켜지 않는다', () => {
  const cin = read('v2/js/modules/bossCinematic.js');
  const phase = fnBody(cin, 'startPhaseCut');
  assert.doesNotMatch(phase, /paused\s*=/);
  assert.doesNotMatch(phase, /bossCinema|boss-cinema-on|setBgmDuck|dur: 1\.65|isPhaseCut|startPos/);
  assert.doesNotMatch(phase, /state\s*=\s*\{/);

  const { mk } = mkDom();
  const S = { playing: true, won: false, lost: false, paused: null, stageNo: 4, hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 } };
  const c = mkCin(mk, S);
  assert.equal(c.startPhaseCut({ x: 0, z: 5, alive: true }, 2, '광폭화 개방', ''), true);
  assert.equal(S.paused, null, 'no bossIntro pause on phase 2');
  assert.equal(c.isBossIntroActive(), false, 'cinematic state stays inactive');
  assert.equal(c.applyBossIntroCam(0.016), false, 'camera is not taken over');
  assert.equal(mk('bossCinema').hidden, true, 'letterbox cinematic overlay stays hidden');
  assert.equal(c.startPhaseCut({ x: 0, z: 5, alive: true }, 3, '최후의 진노', ''), true);
  assert.equal(S.paused, null, 'no bossIntro pause on phase 3');
  assert.equal(c.isBossIntroActive(), false);
});

test('v660 국면 배너: 2·3국면 문구가 상단 호칭 배너에 비차단 표시되고 자동 해제된다', async () => {
  const { mk } = mkDom();
  const S = { playing: true, won: false, lost: false, paused: null, stageNo: 4, hero: { x: 0, z: 0 }, focus: { x: 0, z: 0 } };
  const c = mkCin(mk, S);
  const card = mk('bossCard');

  c.startPhaseCut({ x: 0, z: 5, alive: true }, 2, '광폭화 개방', '');
  assert.equal(card.hidden, false);
  assert.ok(card.classList.contains('show') && card.classList.contains('phase-banner'));
  assert.equal(mk('bossCard:kicker').textContent, '제2국면 · 광폭화');
  assert.equal(mk('bossCardName').textContent, '광폭화 개방');
  assert.equal(mk('bossCardLine').hidden, true, 'story quote line stays hidden');
  await wait(260);
  assert.equal(card.hidden, true, 'phase 2 banner auto-dismisses');
  assert.ok(!card.classList.contains('show') && !card.classList.contains('phase-banner'));

  c.startPhaseCut({ x: 0, z: 5, alive: true }, 3, '', '');
  assert.equal(card.hidden, false);
  assert.equal(mk('bossCard:kicker').textContent, '제3국면 · 결전');
  assert.equal(mk('bossCardName').textContent, '최후의 진노');
  await wait(260);
  assert.equal(card.hidden, true, 'phase 3 banner auto-dismisses');

  const cin = read('v2/js/modules/bossCinematic.js');
  assert.match(fnBody(cin, 'startPhaseCut'), /noDelay \? 200 : 1250/, 'normal play shows banner 1.25s (+0.3s fade)');
  assert.match(read('v2/css/siman.css'), /#bossCard\.phase-banner/);
  assert.match(read('v2/css/siman.css'), /#bossCard \{[^}]*pointer-events: none/);
});

test('v660 결과 화면·종료 시에는 국면 배너를 띄우지 않는다 (기존 가드 유지)', () => {
  const { mk } = mkDom();
  const S = { playing: false, won: false, lost: true, paused: null, stageNo: 4, hero: { x: 0, z: 0 } };
  const c = mkCin(mk, S);
  assert.equal(c.startPhaseCut({ x: 0, z: 5, alive: true }, 2, '광폭화', ''), false);
  assert.equal(mk('bossCard').hidden, true);
});

test('v660 국면 전환 전투 규칙: 무적·밀어내기·충격파·사운드·HUD 국면 표기 유지', () => {
  const rites = fnBody(read('v2/js/modules/bossPhaseRites.js'), 'triggerPhaseCut');
  assert.match(rites, /z\.phaseCutInvulnUntil = nowT \+ invulnDur/);
  assert.match(rites, /if \(d < 5\.2\)/);
  assert.match(rites, /spawnShockRing/);
  assert.match(rites, /rt\.audio\.phaseShift\(nextPhase\)/);
  assert.match(rites, /rt\.startPhaseCut \? rt\.startPhaseCut\(z, nextPhase, cutTitle, _phaseLine\) : false/);
  assert.match(rites, /if \(!_didPhaseCinema\) \{\s*rt\.showJudge\(cutTitle\);\s*rt\.toast\(cutMsg\);/);
  const hud = read('v2/js/modules/saveHud.js');
  assert.match(hud, /phase === 2 \? 'II 국면'/);
});

test('v660 cache version is pinned', () => {
  assert.match(read('v2/sw.js'), /siman-v660/);
});
