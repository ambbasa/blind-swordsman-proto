import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v685: lobbyPreview3d exports releaseLobby3dContext that calls forceContextLoss and dispose', () => {
  const lp = read('v2/js/lobbyPreview3d.js');
  assert.ok(lp.includes('export function releaseLobby3dContext()'), 'releaseLobby3dContext must be exported');
  assert.ok(lp.includes('renderer.forceContextLoss()'), 'must forceContextLoss on lobby renderer');
  assert.ok(lp.includes('renderer.dispose()'), 'must dispose lobby renderer');
  const g = read('v2/js/game.js');
  assert.ok(g.includes('releaseLobby3dContext()'), 'retryWorldBoot must invoke releaseLobby3dContext');
  assert.ok(g.includes('setTimeout(res, 60)'), 'retryWorldBoot must yield briefly for GPU context reclamation');
});

test('v685: world3d falls back to default WebGLRenderer options on high-performance context failure', () => {
  const w = read('v2/js/modules/world3d.js');
  assert.ok(w.includes("powerPreference: 'default', failIfMajorPerformanceCaveat: false"), 'world3d must provide non-high-performance WebGL fallback');
});
