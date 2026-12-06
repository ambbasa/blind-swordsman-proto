#!/usr/bin/env node
/**
 * scripts/prop_model_audit.mjs
 * Static release-gate audit preventing direct `.clone(...)` calls on `loadPropModel()` wrapper objects.
 *
 * `loadPropModel(file)` returns `{ scene, height, center, base }`, NOT a `THREE.Object3D`.
 * Calling `tpl.clone(true)` directly throws silently inside async `catch` blocks (historical outage v406~v415, fixed in 483ba4a).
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

export function auditPropModelSource(source, file = '<memory>') {
  const violations = [];
  if (!source || !source.includes('loadPropModel')) return violations;

  // Strip block and line comments while preserving newlines for exact line numbers
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

  const wrapperVars = new Set();

  // 1) const/let/var x = await loadPropModel(...)
  for (const m of clean.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+loadPropModel\s*\(/g)) {
    wrapperVars.add(m[1]);
  }
  // 2) loadPropModel(...).then((x) => ...) or .then(function (x) ...)
  for (const m of clean.matchAll(/\bloadPropModel\s*\([^)]*\)\s*\.then\s*\(\s*(?:async\s*)?(?:function\s*\(\s*([A-Za-z_$][\w$]*)|(?:\(\s*)?([A-Za-z_$][\w$]*)\s*\)?\s*=>)/g)) {
    const v = m[1] || m[2];
    if (v) wrapperVars.add(v);
  }
  // 3) Map populated from Promise.all(... loadPropModel(...) ...) -> const map = new Map(entries) -> const x = map.get(...)
  const propMaps = new Set();
  for (const m of clean.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+Promise\.all\s*\([\s\S]{0,600}?\bloadPropModel\s*\(/g)) {
    const entriesVar = m[1];
    const mapRe = new RegExp(`\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*new\\s+Map\\s*\\(\\s*${entriesVar}\\s*\\)`, 'g');
    for (const mm of clean.matchAll(mapRe)) propMaps.add(mm[1]);
  }
  for (const mapVar of propMaps) {
    const getRe = new RegExp(`\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${mapVar}\\.get\\s*\\(`, 'g');
    for (const gm of clean.matchAll(getRe)) wrapperVars.add(gm[1]);
  }

  // Flag any direct `v.clone(` call on a tracked loadPropModel wrapper variable
  for (const v of wrapperVars) {
    const directCloneRe = new RegExp(`(?<!\\.)\\b${v}\\s*\\.\\s*clone\\s*\\(`, 'g');
    for (const m of clean.matchAll(directCloneRe)) {
      violations.push({
        file,
        line: lineAt(clean, m.index),
        rule: 'loadPropModel-direct-clone',
        symbol: v,
        message: `'${v}.clone(...)' called directly on loadPropModel() wrapper ({ scene, height, center, base }). Use clonePropModel(${v}) or ${v}.scene.clone(true).`
      });
    }
  }

  return violations;
}

export function auditPropModelDir(dir) {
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
        violations.push(...auditPropModelSource(src, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, violations };
}

export function formatPropModelViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditPropModelDir(target)
    : { filesScanned: 1, violations: auditPropModelSource(fs.readFileSync(target, 'utf8'), path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`PROP MODEL AUDIT FAILED (${res.violations.length} violation(s)):\n${formatPropModelViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`PROP MODEL AUDIT PASSED (${res.filesScanned} file(s), 0 violations)`);
}
