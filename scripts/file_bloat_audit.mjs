#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_JS_CEILING = 1000;
const CSS_CEILING = 6000;
const DEFAULT_FUNCTION_CEILING = 360;

/* Ratchet ceilings locked just above current post-refactor sizes so bloated files can only shrink. */
const LEGACY_JS_CEILINGS = {
  'v2/js/modules/stageFlow.js': 2100,
  'v2/js/modules/overlay2d.js': 2000,
  'v2/js/bossFx.js': 1750,
  'v2/js/modules/qaBridge.js': 1600,
  'v2/js/game.js': 1580,
  'v2/js/modules/skillAssets3d.js': 1450,
  'v2/js/modules/runLoop.js': 1450,
  'v2/js/modules/bossEngine.js': 1300,
  'v2/js/modules/bossFx2d.js': 1280,
  'v2/js/modules/combatEngine.js': 1250,
  'v2/js/audio.js': 1200,
  'v2/js/art.js': 1150,
  'v2/js/inkhero3d.js': 1080,
  'v2/js/inkmonsters3d.js': 1050
};

/* Factory wrappers & legacy monolithic functions locked at current span so new god-functions cannot form. */
/* Non-factory legacy functions locked at current span so new god-functions (<=360) cannot form. */
const LEGACY_FUNC_CEILINGS = {
  'v2/js/modules/runLoop.js:step': 680,
  'v2/js/modules/overlay2d.js:drawV31': 650,
  'v2/js/modules/uiBindings.js:bindUi': 465,
  'v2/js/modules/runLoop.js:endRun': 420,
  'v2/js/modules/bossEngine.js:stepBoss': 385,
  'v2/js/modules/bossOverlay.js:drawBossPat': 385
};

function collectJsFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'vendor' && e.name !== 'node_modules') collectJsFiles(full, out);
    } else if (e.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

function measureFunctionSpans(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)(?:export\s+)?function\s+(\w+)\s*\(/);
    if (!m || m[1].length > 2) continue;
    if (/^(?:create[A-Z]|createArenaWorld$)/.test(m[2])) continue;
    let depth = 0;
    let opened = false;
    let end = i;
    for (let j = i; j < lines.length; j++) {
      const clean = lines[j].replace(/\/\/.*$/, '').replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '');
      for (let k = 0; k < clean.length; k++) {
        if (clean[k] === '{') { depth++; opened = true; }
        else if (clean[k] === '}') { depth--; }
      }
      end = j;
      if (opened && depth <= 0) break;
    }
    out.push({ line: i + 1, name: m[2], span: end - i + 1 });
  }
  return out;
}

export function auditFileBloat(rootDir = process.cwd(), overrideFile = null) {
  const violations = [];
  const files = overrideFile
    ? [path.resolve(rootDir, overrideFile)]
    : collectJsFiles(path.resolve(rootDir, 'v2/js'));

  for (const full of files) {
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    const src = fs.readFileSync(full, 'utf8');
    const lines = src.split('\n');
    const ceiling = LEGACY_JS_CEILINGS[rel] || DEFAULT_JS_CEILING;
    if (lines.length > ceiling) {
      violations.push(
        `${rel}:1 [file-bloat] ${lines.length} lines exceeds ceiling ${ceiling}\n` +
        `    fix: Extract a cohesive domain submodule (e.g. via create*() factory) instead of growing ${path.basename(rel)}`
      );
    }
    for (const fn of measureFunctionSpans(lines)) {
      const fnCap = LEGACY_FUNC_CEILINGS[`${rel}:${fn.name}`] || DEFAULT_FUNCTION_CEILING;
      if (fn.span > fnCap) {
        violations.push(
          `${rel}:${fn.line} [god-function] ${fn.name}() spans ${fn.span} lines (ceiling ${fnCap})\n` +
          `    fix: Split ${fn.name}() into smaller single-responsibility helper functions (<=${fnCap} lines)`
        );
      }
    }
  }

  if (!overrideFile) {
    const cssPath = path.resolve(rootDir, 'v2/css/siman.css');
    if (fs.existsSync(cssPath)) {
      const cssLines = fs.readFileSync(cssPath, 'utf8').split('\n').length;
      if (cssLines > CSS_CEILING) {
        violations.push(
          `v2/css/siman.css:1 [css-bloat] ${cssLines} lines exceeds ceiling ${CSS_CEILING}\n` +
          `    fix: Consolidate duplicate selectors or prune dead rules before adding new CSS`
        );
      }
    }
  }
  return { fileCount: files.length, violations };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2] || null;
  const res = auditFileBloat(process.cwd(), target);
  if (res.violations.length) {
    console.error(`FILE BLOAT RATCHET FAILED: ${res.violations.length} violation(s):`);
    for (const v of res.violations) console.error('  ' + v);
    process.exit(1);
  }
  console.log(`FILE BLOAT RATCHET GATE PASSED (${res.fileCount} JS files + siman.css, 0 violations)`);
}
