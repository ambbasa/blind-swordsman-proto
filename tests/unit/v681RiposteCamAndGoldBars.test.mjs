import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v681: #cineBars uses gold-leaf, crimson, and silver-gold hairline borders', () => {
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('.cine-bars[data-cine="execution"]::before') && css.includes('rgba(226, 185, 106, 0.36)'), 'execution/execDraw gold hairline border missing');
  assert.ok(css.includes('.cine-bars[data-cine="phase"]::before') && css.includes('rgba(220, 74, 58, 0.42)'), 'phase crimson hairline border missing');
  assert.ok(css.includes('.cine-bars[data-cine="kill"]::before') && css.includes('rgba(255, 224, 150, 0.48)'), 'kill silver-gold hairline border missing');
});

