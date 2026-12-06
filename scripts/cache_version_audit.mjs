#!/usr/bin/env node
/**
 * scripts/cache_version_audit.mjs
 * Static release-gate audit ensuring every `?v=vNNN` cache-busting query string in `v2/`
 * matches the canonical version declared in `v2/sw.js` (catches stale `?v=v277` / `?v=v0792`
 * references missed by scripts/bump_version.py).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function lineAt(src, idx) {
  let line = 1;
  for (let i = 0; i < idx && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function readCanonicalVersion(swPath = path.resolve('v2/sw.js')) {
  const sw = fs.readFileSync(swPath, 'utf8');
  const m = sw.match(/siman-(v\d+)/) || sw.match(/['"](v\d+)['"]/);
  return m ? m[1] : null;
}

export function auditCacheVersionSource(source, expectedVer, file = '<memory>') {
  const violations = [];
  if (!source || !expectedVer) return violations;
  const re = /\?v=(v\d+)\b/g;
  for (const m of source.matchAll(re)) {
    const found = m[1];
    if (found !== expectedVer) {
      violations.push({
        file,
        line: lineAt(source, m.index),
        rule: 'stale-cache-version',
        found,
        expected: expectedVer,
        message: `Stale cache-busting query '?v=${found}' (expected '?v=${expectedVer}' from v2/sw.js). Update via scripts/bump_version.py.`
      });
    }
  }
  return violations;
}

export function auditCacheVersionDir(dir, expectedVer = readCanonicalVersion()) {
  const violations = [];
  let filesScanned = 0;
  function walk(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'vendor' || entry.name === 'node_modules' || entry.name === 'assets') continue;
        walk(full);
      } else if (/\.(html|css|js|mjs)$/.test(entry.name)) {
        filesScanned++;
        const src = fs.readFileSync(full, 'utf8');
        violations.push(...auditCacheVersionSource(src, expectedVer, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, expectedVer, violations };
}

export function formatCacheVersionViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const expectedVer = readCanonicalVersion();
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditCacheVersionDir(target, expectedVer)
    : { filesScanned: 1, expectedVer, violations: auditCacheVersionSource(fs.readFileSync(target, 'utf8'), expectedVer, path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`CACHE VERSION AUDIT FAILED (${res.violations.length} violation(s), expected ${expectedVer}):\n${formatCacheVersionViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`CACHE VERSION AUDIT PASSED (${res.filesScanned} file(s), version=${expectedVer}, 0 violations)`);
}
