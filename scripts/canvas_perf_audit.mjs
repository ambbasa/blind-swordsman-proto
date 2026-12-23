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

const COMBAT_2D_OVERLAY_FILES = new Set([
  'inkfx.js',
  'bossOverlay.js',
  'bossFx2d.js',
  'overlay2d.js',
]);

export function auditCanvasPerfSource(source, file = '<memory>') {
  const violations = [];
  if (!source) return violations;
  const hasShadow = source.includes('shadowBlur');
  const isCombat2d = COMBAT_2D_OVERLAY_FILES.has(path.basename(file));
  const hasDash = isCombat2d && source.includes('setLineDash');
  if (!hasShadow && !hasDash) return violations;

  // Strip comments while preserving newlines so line numbers stay exact
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

  if (hasShadow) {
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
  }

  if (hasDash) {
    // Catch non-empty `.setLineDash([...])` in combat 2D overlay files (breaks sumi-e cohesion & hurts mobile stroke perf)
    const dashRe = /\.setLineDash\s*\(\s*([^)]*)\)/g;
    for (const m of clean.matchAll(dashRe)) {
      const arg = m[1].trim();
      if (/^\[\s*\]$/.test(arg)) continue;
      violations.push({
        file,
        line: lineAt(clean, m.index),
        rule: 'no-combat-setLineDash',
        value: arg,
        message: `Combat 2D '.setLineDash(${arg})' breaks sumi-e visual cohesion and hurts Canvas 2D stroke perf. Use solid ink-backed strokes or 3D FBM shader rings instead.`
      });
    }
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
