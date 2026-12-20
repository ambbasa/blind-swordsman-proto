/* tests/unit/waveCPerfQaTrailer.test.mjs — Wave C (v548) 로딩 프리로드·프로파일러·봇 QA·4K 트레일러 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v2/index.html: critical-path ESM modulepreload hints exist and point to real files', () => {
  const html = read('v2/index.html');
  const matches = [...html.matchAll(/<link\s+rel="modulepreload"\s+href="([^"]+)">/g)];
  assert.ok(matches.length >= 9, `Expected >= 9 modulepreload links, got ${matches.length}`);
  for (const m of matches) {
    const cleanRel = m[1].replace(/^\.\//, '').split('?')[0];
    assert.ok(fs.existsSync(path.join(ROOT, 'v2', cleanRel)), `Preloaded module missing: ${cleanRel}`);
  }
});

test('qaBridge.js: on-demand zero-overhead renderProfile() exposes Three.js renderer.info metrics', () => {
  const src = read('v2/js/modules/qaBridge.js');
  assert.match(src, /renderProfile:\s*function\s*\(\)/);
  assert.match(src, /drawCalls:\s*info && info\.render/);
  assert.match(src, /triangles:\s*info && info\.render/);
  assert.match(src, /geometries:\s*info && info\.memory/);
  assert.match(src, /textures:\s*info && info\.memory/);
  assert.match(src, /qlLevel:/);
});

test('scripts/qa_bot_profile.py: headless Playwright QA & Three.js profiler script exists with valid contract', () => {
  const py = read('scripts/qa_bot_profile.py');
  assert.match(py, /inspect_canvas_pixels/);
  assert.match(py, /run_viewport_pass/);
  assert.match(py, /renderer\.info|render\.calls/);
});

test('v2/trailer.html: standalone 21:9 4K real-time cinematic trailer with Hable grade & deterministic clock', () => {
  const html = read('v2/trailer.html');
  assert.match(html, /"three":"\.\/vendor\/three\.module\.min\.js"/);
  assert.match(html, /aspect-ratio:\s*21\s*\/\s*9/);
  assert.match(html, /vec3 hable\(vec3 x\)/);
  assert.match(html, /min\(col,\s*vec3\(14\.0\)\)/);
  assert.match(html, /function applyTrailerTime\(T\)/);
  assert.match(html, /window\.__TRAILER__/);
  assert.match(html, /3840/);
  assert.match(html, /1646/);
});
