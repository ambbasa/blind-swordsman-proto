#!/usr/bin/env node
/**
 * scripts/zombie_cleanup_audit.mjs
 * Static release-gate audit ensuring every code path that removes monsters from `S.zombies`
 * (`zombies.splice(...)`, `zombies = []`, `zombies.length = 0`) also cleans up their 3D rig
 * (`scene.remove(z.obj)` AND `disposeChar(z.obj)`), preventing 60ebfc7-class ghost monsters & GPU leaks.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REMOVE_RE = /\bzombies\s*(?:\.\s*splice\s*\(|\s*=\s*\[\s*\]|\.\s*length\s*=\s*0)/;
const WINDOW_BEFORE = 18;
const WINDOW_AFTER = 4;

export function auditZombieCleanupSource(source, file = '<memory>') {
  const violations = [];
  if (!source || !source.includes('zombies')) return violations;

  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
    if (!REMOVE_RE.test(raw)) continue;
    // Ignore fresh run initialization (`S = { ..., zombies: [] }`, `const zombies = []`, or `clearEntities` reset right after loop)
    if (/\b(?:const|let|var)\s+zombies\s*=/.test(raw)) continue;

    const start = Math.max(0, i - WINDOW_BEFORE);
    const end = Math.min(lines.length, i + WINDOW_AFTER);
    const block = lines.slice(start, end).join('\n');

    const hasSceneRemoveObj = /scene\s*\.\s*remove\s*\(\s*\w+\.obj\s*\)/.test(block);
    const hasDisposeChar = /\bdisposeChar\s*\(/.test(block);

    if (!hasSceneRemoveObj || !hasDisposeChar) {
      const missing = [];
      if (!hasSceneRemoveObj) missing.push('scene.remove(z.obj)');
      if (!hasDisposeChar) missing.push('disposeChar(z.obj)');
      violations.push({
        file,
        line: i + 1,
        rule: 'zombie-obj-leak',
        missing,
        message: `Removing monsters from 'zombies' without ${missing.join(' and ')} leaves frozen 3D ghost rigs or leaks GPU memory (see 60ebfc7).`
      });
    }
  }
  return violations;
}

export function auditZombieCleanupDir(dir) {
  const violations = [];
  let filesScanned = 0;
  function walk(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'vendor' || entry.name === 'node_modules') continue;
        walk(full);
      } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
        filesScanned++;
        const src = fs.readFileSync(full, 'utf8');
        violations.push(...auditZombieCleanupSource(src, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, violations };
}

export function formatZombieCleanupViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditZombieCleanupDir(target)
    : { filesScanned: 1, violations: auditZombieCleanupSource(fs.readFileSync(target, 'utf8'), path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`ZOMBIE CLEANUP AUDIT FAILED (${res.violations.length} violation(s)):\n${formatZombieCleanupViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`ZOMBIE CLEANUP AUDIT PASSED (${res.filesScanned} file(s), 0 violations)`);
}
