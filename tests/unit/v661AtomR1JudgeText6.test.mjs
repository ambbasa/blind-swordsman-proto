import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOverlay2d } from '../../v2/js/modules/overlay2d.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIX = ['간파!', '패링!', '인살!', '회피!', '파훼!', '빈틈!'];

function mkOverlay() {
  const els = {};
  const mk = (id) => (els[id] ||= { id, hidden: true, textContent: '', classList: { add() {}, remove() {} } });
  globalThis.document = { getElementById: mk, createElement: () => mk('c'), querySelector: () => null };
  const rt = new Proxy({ $: mk, S: {}, CFG: {} }, { get: (t, k) => (k in t ? t[k] : () => ({})) });
  return { api: createOverlay2d(rt), flash: mk('judgeFlash') };
}

test('v661 R1: showJudge는 6종만 표시한다', () => {
  const { api, flash } = mkOverlay();
  for (const s of SIX) {
    flash.textContent = '';
    api.showJudge(s);
    assert.equal(flash.textContent, s);
  }
});

test('v661 R1: 6종 외 판정 문구는 표시되지 않는다', () => {
  const { api, flash } = mkOverlay();
  const removed = ['숨참', '휙', '재정비', '패링 재정비', '완벽 패링!', '챙—!', '연쇄 패링 ×3!', '인살 가능!', '경직! 연참 기회',
    '가드 불가 — 회피!', '너무 이르다 — 금빛 직전에!', '연타 — 이번 패링 불가', '획고 인장 극대화 · 피해 +30%', '정확한 획',
    '3연결 일섬!', '분열 동시 파훼! 참 +20!', '기합 방어', '기믹 방치 · 보스 자세 회복', 'II 국면 변주 — x', '', undefined];
  for (const s of removed) {
    flash.textContent = '';
    api.showJudge(s);
    assert.equal(flash.textContent, '', String(s));
  }
  api.showJudge('패링!');
  api.showJudge('숨참');
  assert.equal(flash.textContent, '패링!');
});

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? jsFiles(p) : (d.name.endsWith('.js') ? [p] : []);
  });
}

test('v661 R1: 소스의 모든 showJudge 호출부는 6종 문구만 넘긴다', () => {
  const allowed = new Set([
    ...SIX.map((s) => "'" + s + "'"),
    'text',
    'rt, text',
    '...a',
    '',
    "rt, '회피!'",
    "reason === '패링!' ? '패링!' : '파훼!'"
  ]);
  const bad = [];
  let calls = 0;
  for (const file of jsFiles(path.join(ROOT, 'v2/js'))) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /\b(?:showJudge|judge)\(/g;
    let m;
    while ((m = re.exec(src))) {
      let depth = 1, i = re.lastIndex, q = null;
      for (; i < src.length && depth > 0; i++) {
        const c = src[i];
        if (q) { if (c === q && src[i - 1] !== '\\') q = null; continue; }
        if (c === "'" || c === '"' || c === '`') q = c;
        else if (c === '(') depth++;
        else if (c === ')') depth--;
      }
      const arg = src.slice(re.lastIndex, i - 1).trim();
      const before = src.slice(Math.max(0, m.index - 9), m.index);
      if (/function $/.test(before)) continue;
      calls++;
      if (!allowed.has(arg)) bad.push(path.relative(ROOT, file) + ': ' + arg);
    }
  }
  assert.ok(calls >= 40, 'calls ' + calls);
  assert.deepEqual(bad, []);
});

test('v661 cache version is pinned', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'v2/sw.js'), 'utf8'), /siman-v661/);
});
