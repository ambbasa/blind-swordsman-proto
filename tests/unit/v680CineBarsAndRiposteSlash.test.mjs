import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v680: #cineBars ink-wash letterbox is wired in HTML, CSS (reduced-motion safe), and bossCinematic.js', () => {
  const html = read('v2/index.html');
  const css = read('v2/css/ui-v4.css');
  const cine = read('v2/js/modules/bossCinematic.js');
  assert.ok(html.includes('id="cineBars"'), 'index.html must include #cineBars');
  assert.ok(css.includes('.cine-bars[data-cine="execution"]'), 'CSS must style execution letterbox');
  assert.ok(css.includes('.cine-bars[data-cine="phase"]'), 'CSS must style phase letterbox');
  assert.ok(css.includes('.cine-bars[data-cine="kill"]'), 'CSS must style kill letterbox');
  assert.ok(css.includes('prefers-reduced-motion: reduce') && css.includes('.cine-bars { display: none !important; }'), 'CSS must respect reduced motion');
  assert.ok(cine.includes('syncCineBars(kind)') && cine.includes("syncCineBars('')"), 'bossCinematic must toggle and clear #cineBars');
});

