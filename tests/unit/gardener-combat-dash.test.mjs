import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { auditCanvasPerfSource, auditCanvasPerfDir, formatCanvasPerfViolations } from '../../scripts/canvas_perf_audit.mjs';

test('canvas_perf_audit catches non-empty setLineDash in combat 2D overlay files', () => {
  const badBoss = auditCanvasPerfSource('ctx.setLineDash([8, 6]);\nctx.stroke();', 'v2/js/modules/bossOverlay.js');
  assert.equal(badBoss.length, 1);
  assert.equal(badBoss[0].rule, 'no-combat-setLineDash');
  assert.equal(badBoss[0].line, 1);

  const badInk = auditCanvasPerfSource('ctx.setLineDash([8, 6]);', 'v2/js/inkfx.js');
  assert.equal(badInk.length, 1);
  assert.equal(badInk[0].rule, 'no-combat-setLineDash');

  const okReset = auditCanvasPerfSource('ctx.setLineDash([]);\n// ctx.setLineDash([4, 4]);', 'v2/js/modules/overlay2d.js');
  assert.deepEqual(okReset, []);

  const okTutorial = auditCanvasPerfSource('ctx.setLineDash([6, 6]);', 'v2/js/modules/trainView.js');
  assert.deepEqual(okTutorial, []);
});

test('v2/js has 0 canvas_perf_audit violations (shadowBlur & combat setLineDash)', () => {
  const { violations } = auditCanvasPerfDir(path.resolve('v2/js'));
  assert.deepEqual(violations, [], 'Canvas perf audit violations:\n' + formatCanvasPerfViolations(violations));
});
