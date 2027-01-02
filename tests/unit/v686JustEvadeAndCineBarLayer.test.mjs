import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

test('v686: #cineBars sits below #hud (z-index: 6) and lobby hides scrollbar cleanly', () => {
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('.cine-bars {\n  position: fixed;\n  inset: 0;\n  pointer-events: none;\n  z-index: 6;'), '.cine-bars must sit at z-index: 6 below #hud (8)');
  assert.ok(css.includes('#ov-title.lobby-ov {\n  scrollbar-width: none;'), 'lobby must hide Firefox/standard scrollbar');
  assert.ok(css.includes('#ov-title.lobby-ov::-webkit-scrollbar'), 'lobby must hide WebKit scrollbar');
});

