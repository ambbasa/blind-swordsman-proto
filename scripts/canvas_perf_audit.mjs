#!/usr/bin/env node
/**
 * scripts/canvas_perf_audit.mjs
 * Static release-gate audit forbidding non-zero Canvas 2D `shadowBlur` assignments
 * in runtime `v2/js/` code (major mobile 60/120Hz frame-drop bottleneck).
 * Replaces 8 manual "(shadowBlur 금지)" human-memory warning comments.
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

export function auditCanvasPerfSource(source, file = '<memory>') {
  const violations = [];
  if (!source || !source.includes('shadowBlur')) return violations;

  // Strip comments while preserving newlines so line numbers stay exact
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

  // Catch any `.shadowBlur = <expr>` where <expr> is not literal 0 / 0.0
  const re = /\.shadowBlur\s*=\s*([^;,\n}]+)/g;
  for (const m of clean.matchAll(re)) {
    const rhs = m[1].trim();
    if (/^0(?:\.0+)?$/.test(rhs)) continue;
    violations.push({
      file,
      line: lineAt(clean, m.index),
      rule: 'no-canvas-shadowBlur',
      value: rhs,
      message: `Canvas 2D '.shadowBlur = ${rhs}' causes severe mobile frame drops. Use a double-stroke glow or pre-baked sprite instead.`
    });
  }

  return violations;
}

export function auditCanvasPerfDir(dir) {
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
        violations.push(...auditCanvasPerfSource(src, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, violations };
}

export function formatCanvasPerfViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditCanvasPerfDir(target)
    : { filesScanned: 1, violations: auditCanvasPerfSource(fs.readFileSync(target, 'utf8'), path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`CANVAS PERF AUDIT FAILED (${res.violations.length} violation(s)):\n${formatCanvasPerfViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`CANVAS PERF AUDIT PASSED (${res.filesScanned} file(s), 0 violations)`);
}
