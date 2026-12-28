import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import {
  auditUnusedExports,
  auditUnusedExportsInFixture,
  formatUnusedExportViolations,
  PREEXISTING_DEAD_EXPORTS
} from '../../scripts/unused_export_audit.mjs';

test('unused-export audit flags an unreferenced named export with file, symbol, and fix', () => {
  const { violations } = auditUnusedExportsInFixture({
    'v2/js/inkatmos.js': 'export class RayField { constructor() {} }\nexport class StageAtmosphere { constructor() {} }\n',
    'v2/js/game.js': "import { StageAtmosphere } from './inkatmos.js';\nnew StageAtmosphere();\n"
  });
  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, 'v2/js/inkatmos.js');
  assert.equal(violations[0].name, 'RayField');
  assert.equal(violations[0].rule, 'dead-export');
  const formatted = formatUnusedExportViolations(violations);
  assert.match(formatted, /v2\/js\/inkatmos\.js:\d+ \[dead-export\]/);
  assert.match(formatted, /RayField/);
  assert.match(formatted, /fix: Remove the dead export 'RayField'/);
});

test('unused-export audit treats HTML, tests, dynamic import, re-export, and namespace consumers as live uses', () => {
  const { violations } = auditUnusedExportsInFixture({
    'v2/js/htmlEntry.js': 'export function fromHtml() { return 1; }\n',
    'v2/js/testOnly.js': 'export function fromTest() { return 2; }\n',
    'v2/js/dyn.js': 'export function fromDyn() { return 3; }\n',
    'v2/js/ns.js': 'export function fromNs() { return 4; }\n',
    'v2/js/re.js': 'export function fromRe() { return 5; }\n',
    'v2/js/barrel.js': "export { fromRe } from './re.js';\n",
    'v2/js/game.js':
      "import * as NS from './ns.js';\n" +
      "import { fromDyn } from './dyn.js';\n" +
      "import { fromRe } from './barrel.js';\n" +
      "export async function boot() { NS.fromNs(); fromRe(); return import('./dyn.js').then((m) => m.fromDyn()); }\n",
    'v2/index.html':
      '<script type="module" src="./js/game.js"></script>\n' +
      '<script type="module">import { fromHtml } from "./js/htmlEntry.js"; import { boot } from "./js/game.js"; fromHtml(); boot();</script>\n',
    'tests/unit/fixture.test.mjs': "import { fromTest } from '../../v2/js/testOnly.js';\nfromTest();\n"
  });
  assert.deepEqual(violations, []);
});

test('live repo unused-export audit passes and does not allowlist RayField', () => {
  assert.equal(PREEXISTING_DEAD_EXPORTS.has('v2/js/inkatmos.js:RayField'), false);
  const { filesScanned, violations } = auditUnusedExports(process.cwd());
  assert.ok(filesScanned > 50, 'expected to scan v2/js');
  assert.deepEqual(violations, [], 'dead exports found:\n' + formatUnusedExportViolations(violations));
});

test('scripts/unused_export_audit.mjs CLI passes on the live repo', () => {
  const out = execFileSync(process.execPath, [path.resolve('scripts/unused_export_audit.mjs')], {
    cwd: process.cwd(),
    encoding: 'utf8'
  });
  assert.match(out, /UNUSED EXPORT AUDIT PASSED/);
});
