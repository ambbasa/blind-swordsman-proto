#!/usr/bin/env node
/**
 * scripts/vfx_overlap_audit.mjs
 * Static release-gate audit preventing duplicate VFX stacks where legacy `vfxLab`
 * burst presets are called alongside `shaderFx3d` bursts within the same combat event
 * (recurred 4 times in 200499b, 0d0599a, 0e920c4, 16a7eb4).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_FILES = new Set([
  'uiBindings.js',
  'bossCinematic.js',
  'vfxLabFx.js',
  'vfxLabEngine.js',
  'simanShaderFx3d.js',
]);

const LEGACY_VFXLAB_RE = /\b(?:vfxLab|vl)\s*\.\s*(spawnFlamePillar|spawnFrostNova|spawnBossBurst|spawnBlackHole|spawnThunderStrike|spawnCrescentSlash|spawnSpiralWard)\s*\(/;
const SHADER_FX_RE = /\b(?:shaderFx3d|fx|sx)\s*\.\s*(spawnGroundCrack|spawnShockwave|spawnFrostPlate|spawnInkBloom|spawnDryBrushSlash|spawnVortex)\s*\(/;
const PROXIMITY_LINES = 6;

export function auditVfxOverlapSource(source, file = '<memory>') {
  const violations = [];
  if (!source) return violations;
  const base = path.basename(file);
  if (SKIP_FILES.has(base)) return violations;

  const lines = source.split('\n');
  const legacyCalls = [];
  const shaderCalls = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
    const lm = lines[i].match(LEGACY_VFXLAB_RE);
    if (lm) legacyCalls.push({ line: i + 1, fn: lm[1] });
    const sm = lines[i].match(SHADER_FX_RE);
    if (sm) shaderCalls.push({ line: i + 1, fn: sm[1] });
  }

  for (const lc of legacyCalls) {
    const nearby = shaderCalls.find((sc) => Math.abs(sc.line - lc.line) <= PROXIMITY_LINES);
    if (nearby) {
      violations.push({
        file,
        line: lc.line,
        rule: 'duplicate-vfx-stack',
        legacyFn: lc.fn,
        shaderFn: nearby.fn,
        shaderLine: nearby.line,
        message: `Legacy vfxLab.${lc.fn}() duplicates shaderFx3d.${nearby.fn}() at line ${nearby.line}. Keep a single shaderFx3d (Rust 3D + Flipbook + PointLight) channel per combat event.`
      });
    }
  }

  return violations;
}

export function auditVfxOverlapDir(dir) {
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
        violations.push(...auditVfxOverlapSource(src, path.relative(process.cwd(), full)));
      }
    }
  }
  walk(dir);
  return { filesScanned, violations };
}

export function formatVfxOverlapViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js/modules');
  const stat = fs.statSync(target);
  const res = stat.isDirectory()
    ? auditVfxOverlapDir(target)
    : { filesScanned: 1, violations: auditVfxOverlapSource(fs.readFileSync(target, 'utf8'), path.relative(process.cwd(), target)) };
  if (res.violations.length > 0) {
    console.error(`VFX OVERLAP AUDIT FAILED (${res.violations.length} violation(s)):\n${formatVfxOverlapViolations(res.violations)}`);
    process.exit(1);
  }
  console.log(`VFX OVERLAP AUDIT PASSED (${res.filesScanned} file(s), 0 violations)`);
}
