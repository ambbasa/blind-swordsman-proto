#!/usr/bin/env node
/**
 * scripts/css_position_audit.mjs
 * Static release-gate audit catching conflicting top-level `position:` overrides
 * on the same CSS selector in the same stylesheet (e.g. `position: absolute` silently
 * clobbered by a later `position: relative` block, as in b418df1~1 siman.css:5082).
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

export function auditCssPositionSource(source, file = '<memory>') {
  const violations = [];
  if (!source) return violations;

  // Strip /* ... */ comments while preserving newlines so line numbers stay exact
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  // Unwrap top-level `@layer name { ... }` wrappers so rules inside layers are still audited
  const layerUnwrapped = clean
    .replace(/@layer\s+[^{;]+;/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/@layer\s+[a-zA-Z0-9_-]+\s*\{/g, (m) => m.replace(/[^\n]/g, ' '));
  // Track top-level rules (brace depth 0 -> 1); skip @media / @keyframes / @supports blocks
  const seen = new Map(); // normalized selector -> { value, line }
  let depth = 0;
  let inAtBlock = false;
  let atDepth = 0;
  let selStart = 0;
  let curSelectors = [];
  let bodyStart = 0;

  for (let i = 0; i < layerUnwrapped.length; i++) {
    const ch = layerUnwrapped[i];
    if (ch === '{') {
      if (depth === 0) {
        const header = layerUnwrapped.slice(selStart, i).trim();
        if (header.startsWith('@')) {
          inAtBlock = true;
          atDepth = 1;
        } else {
          curSelectors = header
            .split(',')
            .map((s) => s.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
          bodyStart = i + 1;
        }
      } else if (inAtBlock) {
        atDepth++;
      }
      depth++;
    } else if (ch === '}') {
      if (depth === 0) {
        selStart = i + 1;
        continue;
      }
      depth = Math.max(0, depth - 1);
      if (inAtBlock) {
        atDepth--;
        if (atDepth <= 0) {
          inAtBlock = false;
          selStart = i + 1;
        }
      } else if (depth === 0) {
        const body = layerUnwrapped.slice(bodyStart, i);
        // Check for top-level `position: <val>` inside this rule body
        for (const m of body.matchAll(/(?:^|[;\s])position\s*:\s*([a-zA-Z-]+)\s*(?:!important)?\s*(?:;|$)/g)) {
          const val = m[1].toLowerCase();
          const line = lineAt(clean, bodyStart + m.index);
          for (const sel of curSelectors) {
            const prev = seen.get(sel);
            if (!prev) {
              seen.set(sel, { value: val, line });
            } else if (prev.value !== val) {
              violations.push({
                file,
                line,
                rule: 'css-position-clobber',
                selector: sel,
                prevLine: prev.line,
                prevValue: prev.value,
                value: val,
                message: `Top-level selector '${sel}' redeclares 'position: ${val}' here, silently clobbering earlier 'position: ${prev.value}' at line ${prev.line}. Consolidate into one rule or scope with a modifier class.`
              });
            }
          }
        }
        curSelectors = [];
        selStart = i + 1;
      }
    } else if (depth === 0 && ch === ';') {
      // Top-level @import / @charset statement
      selStart = i + 1;
    }
  }

  return violations;
}

export function auditCssDir(dir) {
  const violations = [];
  let filesScanned = 0;
  function walk(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'vendor' || entry.name === 'node_modules') continue;
        walk(full);
      } else if (entry.name.endsWith('.css')) {
        filesScanned++;
        const src = fs.readFileSync(full, 'utf8');
        violations.push(...auditCssPositionSource(src, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, violations };
}

export function formatCssPositionViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/css');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditCssDir(target)
    : { filesScanned: 1, violations: auditCssPositionSource(fs.readFileSync(target, 'utf8'), path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`CSS POSITION AUDIT FAILED (${res.violations.length} violation(s)):\n${formatCssPositionViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`CSS POSITION AUDIT PASSED (${res.filesScanned} file(s), 0 violations)`);
}
