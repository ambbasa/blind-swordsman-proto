#!/usr/bin/env node
/**
 * scripts/glsl_audit.mjs
 * Static GLSL ES safety audit for v2/js/:
 * Rejects reversed or degenerate smoothstep(edge0, edge1, x) calls where
 * edge0 >= edge1 (undefined behavior per GLSL ES 1.00 / 3.00 §8.3 on mobile GPUs).
 *
 * Run standalone: `node scripts/glsl_audit.mjs`
 * Also executed automatically by `tests/unit/modules.test.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;

function stripCommentsPreserveLines(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function stripOuterParens(expr) {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') {
        depth--;
        if (depth === 0 && i < s.length - 1) {
          wrapsAll = false;
          break;
        }
      }
    }
    if (!wrapsAll) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

function splitTopLevelArgs(argStr) {
  const args = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      args.push(argStr.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(argStr.slice(start).trim());
  return args;
}

function parseNumber(expr) {
  const s = stripOuterParens(expr);
  return NUM_RE.test(s) ? parseFloat(s) : null;
}

function parseAffine(expr) {
  const s = stripOuterParens(expr).replace(/\s+/g, '');
  const m = s.match(/^([A-Za-z_][A-Za-z0-9_.]*)([+-](?:\d+\.?\d*|\.\d+))?$/);
  if (!m) return null;
  return { base: m[1], offset: m[2] ? parseFloat(m[2]) : 0 };
}

function parseMaxLowerBound(expr) {
  const s = stripOuterParens(expr).replace(/\s+/g, '');
  const m = s.match(/^max\(([-+]?(?:\d+\.?\d*|\.\d+)),([A-Za-z_][A-Za-z0-9_.]*)-((?:\d+\.?\d*|\.\d+))\)$/);
  if (!m) return null;
  return { floor: parseFloat(m[1]), base: m[2], delta: parseFloat(m[3]) };
}

function checkSmoothstepCall(edge0, edge1, x) {
  const n0 = parseNumber(edge0);
  const n1 = parseNumber(edge1);
  if (n0 !== null && n1 !== null) {
    if (n0 >= n1) {
      return {
        rule: 'reversed-smoothstep-literal',
        message: `smoothstep(${edge0}, ${edge1}, ${x}) has edge0 >= edge1 (${n0} >= ${n1})`,
        fix: `Rewrite as (1.0 - smoothstep(${edge1}, ${edge0}, ${x})) so edge0 < edge1`
      };
    }
    return null;
  }

  const a0 = parseAffine(edge0);
  const a1 = parseAffine(edge1);
  if (a0 && a1 && a0.base === a1.base && a0.offset >= a1.offset) {
    return {
      rule: 'reversed-smoothstep-affine',
      message: `smoothstep(${edge0}, ${edge1}, ${x}) has edge0 >= edge1 for '${a0.base}'`,
      fix: `Rewrite as (1.0 - smoothstep(${edge1}, ${edge0}, ${x})) so edge0 < edge1`
    };
  }

  const ml0 = parseMaxLowerBound(edge0);
  if (ml0 && a1 && ml0.base === a1.base && a1.offset <= 0 && ml0.delta > 0) {
    return {
      rule: 'degenerate-smoothstep-clamp',
      message: `smoothstep(${edge0}, ${edge1}, ${x}) collapses to edge0 >= edge1 when ${ml0.base} <= ${ml0.floor}`,
      fix: `Rewrite as smoothstep(${ml0.base} - ${ml0.delta}, ${edge1}, ${x}) (negative edge0 is valid when edge0 < edge1)`
    };
  }

  if (n0 !== null && n0 >= 1 && /1\s*-\s*[A-Za-z_]/.test(edge1)) {
    return {
      rule: 'reversed-smoothstep-concat',
      message: `smoothstep(${edge0}, ${edge1}, ${x}) interpolates from ${edge0} down to ${edge1}`,
      fix: `Swap edges and invert: (1.0 - smoothstep(${edge1}, ${edge0}, ${x}))`
    };
  }

  return null;
}

export function auditGlslSource(source, filePath = '<memory>') {
  const stripped = stripCommentsPreserveLines(source);
  if (/\bfunction\s+smoothstep\s*\(/.test(stripped)) return [];

  const violations = [];
  const callRe = /\bsmoothstep\s*\(/g;
  let match;
  while ((match = callRe.exec(stripped)) !== null) {
    const idx = match.index;
    const prev = idx > 0 ? stripped[idx - 1] : '';
    if (prev === '.') continue;

    const openIdx = stripped.indexOf('(', idx);
    let depth = 0;
    let quote = null;
    let closeIdx = -1;
    for (let i = openIdx; i < stripped.length; i++) {
      const ch = stripped[i];
      if (quote) {
        if (ch === '\\') { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '\'' || ch === '"' || ch === '`') quote = ch;
      else if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) { closeIdx = i; break; }
      }
    }
    if (closeIdx === -1) continue;

    const inner = stripped.slice(openIdx + 1, closeIdx);
    const args = splitTopLevelArgs(inner);
    if (args.length !== 3) continue;

    const issue = checkSmoothstepCall(args[0], args[1], args[2]);
    if (issue) {
      const line = stripped.slice(0, idx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        call: stripped.slice(idx, closeIdx + 1).replace(/\s+/g, ' '),
        ...issue
      });
    }
  }
  return violations;
}

function walkJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(full));
    else if (ent.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

export function auditGlslDir(dirPath = path.resolve('v2/js')) {
  const files = walkJs(dirPath);
  const violations = [];
  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(process.cwd(), fp).replace(/\\/g, '/');
    violations.push(...auditGlslSource(src, rel));
  }
  return { filesScanned: files.length, violations };
}

export function formatGlslViolations(violations) {
  return violations
    .map((v) => `  ${v.file}:${v.line} [${v.rule}]\n    found: ${v.call}\n    fix:   ${v.fix}`)
    .join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js');
  const stat = fs.statSync(target);
  const { filesScanned, violations } = stat.isDirectory()
    ? auditGlslDir(target)
    : { filesScanned: 1, violations: auditGlslSource(fs.readFileSync(target, 'utf8'), target) };

  if (violations.length > 0) {
    console.error(`GLSL AUDIT FAILED: ${violations.length} mobile-unsafe smoothstep violation(s) across ${filesScanned} file(s):`);
    console.error(formatGlslViolations(violations));
    process.exit(1);
  }
  console.log(`GLSL AUDIT PASSED: 0 reversed/degenerate smoothstep violations across ${filesScanned} files.`);
}
