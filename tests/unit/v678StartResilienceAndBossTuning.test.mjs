import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v678: stageFlow guards prepareMap/worldReady failures and records __simanLastStartError on failStart', () => {
  const sf = read('v2/js/modules/stageFlow.js');
  assert.ok(sf.includes('window.__simanLastStartError'), 'failStart must expose diagnostic reason');
  assert.ok(sf.includes('try { await rt.worldReady; } catch'), 'prepareMap must not abort start on transient worldReady rejection');
  assert.ok(sf.includes('try { rt.applyStageAtmo(st); rt.switchMap(st.map, st.id); } catch'), 'prepareMap must guard switchMap/atmo prep');
});

