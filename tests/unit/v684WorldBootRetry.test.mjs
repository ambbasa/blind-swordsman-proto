import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v684: game.js exposes __simanWorldError and retryWorldBoot releasing lobby WebGL context', () => {
  const g = read('v2/js/game.js');
  assert.ok(g.includes('window.__simanWorldError ='), 'game.js must record makeWorld failure reason on window.__simanWorldError');
  assert.ok(g.includes('async function retryWorldBoot()'), 'game.js must define retryWorldBoot');
  assert.ok(g.includes('stopLobby3d()'), 'retryWorldBoot must stop lobby 3D preview to release WebGL context');
  assert.ok(g.includes('get retryWorldBoot() { return retryWorldBoot; }'), '_rt must expose retryWorldBoot');
});

test('v684: stageFlow.js retries makeWorld when !rt.three and surfaces real __simanWorldError', () => {
  const sf = read('v2/js/modules/stageFlow.js');
  assert.ok(sf.includes('rt.retryWorldBoot()'), 'stageFlow must invoke rt.retryWorldBoot when !rt.three');
  assert.ok(sf.includes('window.__simanWorldError'), 'stageFlow must surface real world boot error when retry fails');
});
