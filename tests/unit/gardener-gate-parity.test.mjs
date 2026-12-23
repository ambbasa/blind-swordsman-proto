import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function findUnwiredCiAudits(ciYmlSrc, bumpPySrc, unitTestSources) {
  const ciScripts = [...ciYmlSrc.matchAll(/node\s+(scripts\/[a-zA-Z0-9_.-]+\.mjs)/g)].map((m) => m[1]);
  const combinedLocal = bumpPySrc + '\n' + unitTestSources.join('\n');
  return [...new Set(ciScripts)].filter((s) => !combinedLocal.includes(s));
}

test('every CI audit script in .github/workflows/ci.yml is wired into local release gate', () => {
  const ciYml = fs.readFileSync(path.resolve('.github/workflows/ci.yml'), 'utf8');
  const bumpPy = fs.readFileSync(path.resolve('scripts/bump_version.py'), 'utf8');
  const unitDir = path.resolve('tests/unit');
  const unitSources = fs
    .readdirSync(unitDir)
    .filter((f) => f.endsWith('.test.mjs') && f !== 'gardener-gate-parity.test.mjs')
    .map((f) => fs.readFileSync(path.join(unitDir, f), 'utf8'));

  const missing = findUnwiredCiAudits(ciYml, bumpPy, unitSources);
  assert.deepEqual(
    missing,
    [],
    `CI audit script(s) missing from local release gate (scripts/bump_version.py or tests/unit/*.test.mjs): ${missing.join(', ')}`
  );
});

test('scripts/ui_ux_audit.mjs passes in local release gate', () => {
  const out = execFileSync(process.execPath, [path.resolve('scripts/ui_ux_audit.mjs')], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  assert.match(out, /UI\/UX AUDIT PASSED/);
});
