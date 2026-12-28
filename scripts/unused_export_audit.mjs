#!/usr/bin/env node
/**
 * scripts/unused_export_audit.mjs
 * Fail when a v2/js named/class export is never imported by a live consumer
 * and never referenced inside its defining module.
 *
 * Run standalone: `node scripts/unused_export_audit.mjs`
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { extractModuleExports, tokenize } from './js_static_audit.mjs';

const SKIP_DIRS = new Set(['vendor', 'node_modules']);

/* Pre-existing unused exports kept as a freeze list so new dead exports cannot land.
   Drop an entry when that export is deleted or wired to a consumer. */
export const PREEXISTING_DEAD_EXPORTS = new Set([
  'v2/js/fieldart.js:paintBamboo',
  'v2/js/foldspring.js:foldCancel',
  'v2/js/foldspring.js:foldInfo',
  'v2/js/foldspring.js:springTo',
  'v2/js/glbpose.js:_BONE_KEYS',
  'v2/js/inkarena.js:arenaBounds',
  'v2/js/inkbody3d.js:HULL_VERT',
  'v2/js/inkbody3d.js:HULL_FRAG',
  'v2/js/inkbody3d.js:strideSpeed',
  'v2/js/inkcharart.js:info',
  'v2/js/inkchars3d.js:manifestOf',
  'v2/js/inkchunks.js:WINDOW_R',
  'v2/js/inkchunks.js:chunkKey',
  'v2/js/inkdiorama.js:isReady',
  'v2/js/inkdiorama.js:aspectOf',
  'v2/js/inkfloor.js:createFloorLayer',
  'v2/js/inkfloor.js:soilTexture',
  'v2/js/inkfloor.js:hanjiTexture',
  'v2/js/inkicons.js:drawSeal',
  'v2/js/inkpaper.js:PAPER_ASPECT',
  'v2/js/inkprops3d.js:glowBatch',
  'v2/js/modules/adsManager.js:ADS_MANAGER_VERSION',
  'v2/js/modules/bossMotionFix.js:isBossGliding',
  'v2/js/modules/currencyUnify.js:hardCurrencyOf',
  'v2/js/modules/dailyDungeon.js:dungeonTierForSave',
  'v2/js/modules/dungeonLoadout.js:DUNGEON_MAX_STEP',
  'v2/js/modules/gameConfig.js:SHAPE_KEY',
  'v2/js/modules/gameConfig.js:COMBAT',
  'v2/js/modules/samsaraRanks.js:TITLE_CATALOG',
  'v2/js/modules/simanVfxShaders.js:ICE_SHELL_VERT',
  'v2/js/modules/simanVfxShaders.js:ICE_SHELL_FRAG',
  'v2/js/modules/skillAssets3d.js:enhanceGroundWithScannedPbr',
  'v2/js/modules/skillAssets3d.js:buildArchedBridge3D',
  'v2/js/modules/skillAssets3d.js:buildTalismanGateLine3D',
  'v2/js/modules/skillAssets3d.js:buildGnarledDeadTree3D',
  'v2/js/modules/skillAssets3d.js:buildCarvedLantern3D',
  'v2/js/modules/skillAssets3d.js:buildKasumideraTorii3D',
  'v2/js/modules/skillAssets3d.js:buildFracturedBasaltRocks3D',
  'v2/js/modules/skillAssets3d.js:buildFracturedCragMonolith3D',
  'v2/js/modules/skillAssets3d.js:buildKasumideraGatehouse3D',
  'v2/js/modules/skillAssets3d.js:buildKasumideraPagoda3D',
  'v2/js/modules/skillAssets3d.js:buildKasumideraPavilion3D',
  'v2/js/modules/skillAssets3d.js:buildDrapedClothStall3D',
  'v2/js/modules/skillAssets3d.js:buildStoneFortressWall3D',
  'v2/js/modules/skillAssets3d.js:buildKasumideraMoonStele3D',
  'v2/js/modules/skillAssets3d.js:buildRuinedMasonry3D',
  'v2/js/modules/skillAssets3d.js:buildBronzeCenser3D',
  'v2/js/modules/skillAssets3d.js:buildMossyStoneSteps3D',
  'v2/js/modules/skillAssets3d.js:buildForestFloorFerns3D',
  'v2/js/modules/skillAssets3d.js:createSkyRays3D',
  'v2/js/modules/uiMotion.js:animateOrbFocus',
  'v2/js/modules/uiMotion.js:animateBannerIn',
  'v2/js/modules/uiMotion.js:pulseButton',
  'v2/js/palette.js:rgb255',
  'v2/js/palette.js:rgba',
  'v2/js/palette.js:tonedColor'
]);

function walkFiles(dir, pred, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) walkFiles(full, pred, out);
    } else if (pred(ent.name, full)) out.push(full);
  }
  return out.sort();
}

function relPosix(root, abs) {
  return path.relative(root, abs).replace(/\\/g, '/');
}

function unquote(val) {
  if (!val || val.length < 2) return '';
  return val.slice(1, -1);
}

function stripQuery(spec) {
  return spec.replace(/[?#].*$/, '');
}

function resolveSpec(fromFile, spec) {
  const clean = stripQuery(spec);
  if (!clean.startsWith('.')) return null;
  let target = path.resolve(path.dirname(fromFile), clean);
  if (!path.extname(target) && fs.existsSync(target + '.js')) target += '.js';
  return target;
}

function markUse(used, abs, name) {
  if (!abs) return;
  const key = path.resolve(abs);
  if (!used.has(key)) used.set(key, new Set());
  const set = used.get(key);
  if (set.has('*')) return;
  if (name === '*') {
    used.set(key, new Set(['*']));
    return;
  }
  set.add(name);
}

function collectNamedBindings(tokens, openIdx) {
  const names = [];
  let k = openIdx + 1;
  while (k < tokens.length && !(tokens[k].type === 'punct' && tokens[k].value === '}')) {
    const cur = tokens[k];
    if (cur.type === 'ident' || cur.type === 'keyword') {
      names.push(cur.value);
      if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'as' && tokens[k + 2]) {
        k += 3;
        continue;
      }
    }
    k++;
  }
  return { names, closeIdx: k };
}

function bindingBeforeImport(tokens, importIdx) {
  let k = importIdx - 1;
  if (tokens[k]?.type === 'keyword' && tokens[k].value === 'await') k--;
  if (!(tokens[k]?.type === 'punct' && tokens[k].value === '=')) return { kind: 'star' };
  k--;
  if (tokens[k]?.type === 'punct' && tokens[k].value === '}') {
    let depth = 1;
    let open = k - 1;
    while (open >= 0 && depth > 0) {
      if (tokens[open].type === 'punct' && tokens[open].value === '}') depth++;
      else if (tokens[open].type === 'punct' && tokens[open].value === '{') depth--;
      if (depth > 0) open--;
    }
    if (open >= 0) return { kind: 'named', names: collectNamedBindings(tokens, open).names };
  }
  if (tokens[k]?.type === 'ident') return { kind: 'star' };
  return { kind: 'star' };
}

function bindingAfterDynamicImport(tokens, closeParenIdx) {
  for (let k = closeParenIdx + 1; k < Math.min(tokens.length, closeParenIdx + 24); k++) {
    if (tokens[k].type === 'punct' && tokens[k].value === '{') {
      return { kind: 'named', names: collectNamedBindings(tokens, k).names };
    }
    if (tokens[k].type === 'punct' && (tokens[k].value === ';' || tokens[k].value === ')')) break;
  }
  return { kind: 'star' };
}

function applyBinding(used, target, binding) {
  if (!target) return;
  if (binding.kind === 'star') markUse(used, target, '*');
  else for (const name of binding.names) markUse(used, target, name);
}

function findDynamicImportSpecifier(tokens, importIdx) {
  if (!(tokens[importIdx + 1]?.type === 'punct' && tokens[importIdx + 1].value === '(')) return null;
  for (let k = importIdx + 2; k < Math.min(tokens.length, importIdx + 24); k++) {
    if (tokens[k].type === 'string') {
      const spec = unquote(tokens[k].value);
      if (spec.includes('.js') || spec.startsWith('.')) {
        let close = k;
        while (close < tokens.length && !(tokens[close].type === 'punct' && tokens[close].value === ')')) close++;
        return { spec, closeIdx: close };
      }
    }
    if (tokens[k].type === 'punct' && tokens[k].value === ';') break;
  }
  return null;
}

export function collectConsumerUses(filePath, source, rootDir, used = new Map()) {
  const tokens = tokenize(source);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'keyword' || (t.value !== 'import' && t.value !== 'export')) continue;

    if (t.value === 'export') {
      const n1 = tokens[i + 1];
      if (n1?.type === 'punct' && n1.value === '*') {
        let k = i + 2;
        if (tokens[k]?.type === 'ident' && tokens[k].value === 'as') k += 2;
        if (tokens[k]?.type === 'ident' && tokens[k].value === 'from' && tokens[k + 1]?.type === 'string') {
          markUse(used, resolveSpec(filePath, unquote(tokens[k + 1].value)), '*');
        }
      } else if (n1?.type === 'punct' && n1.value === '{') {
        const { names, closeIdx } = collectNamedBindings(tokens, i + 1);
        if (tokens[closeIdx + 1]?.type === 'ident' && tokens[closeIdx + 1].value === 'from' && tokens[closeIdx + 2]?.type === 'string') {
          const target = resolveSpec(filePath, unquote(tokens[closeIdx + 2].value));
          for (const name of names) markUse(used, target, name);
        }
      }
      continue;
    }

    const next = tokens[i + 1];
    if (!next) break;
    if (next.type === 'punct' && next.value === '.') continue;

    if (next.type === 'punct' && next.value === '(') {
      const dyn = findDynamicImportSpecifier(tokens, i);
      if (!dyn) continue;
      const target = dyn.spec.startsWith('.')
        ? resolveSpec(filePath, dyn.spec)
        : path.resolve(rootDir, stripQuery(dyn.spec));
      const before = bindingBeforeImport(tokens, i);
      if (before.kind === 'named' && before.names.length) applyBinding(used, target, before);
      else applyBinding(used, target, bindingAfterDynamicImport(tokens, dyn.closeIdx));
      continue;
    }

    let k = i + 1;
    const names = [];
    let namespace = false;
    if (tokens[k]?.type !== 'string') {
      if (tokens[k]?.type === 'ident') {
        names.push('default');
        k++;
        if (tokens[k]?.type === 'punct' && tokens[k].value === ',') k++;
      }
      if (tokens[k]?.type === 'punct' && tokens[k].value === '*') {
        namespace = true;
        k += 3;
      } else if (tokens[k]?.type === 'punct' && tokens[k].value === '{') {
        const collected = collectNamedBindings(tokens, k);
        names.push(...collected.names);
        k = collected.closeIdx + 1;
      }
    }
    while (k < tokens.length && !(tokens[k].type === 'ident' && tokens[k].value === 'from') && tokens[k].type !== 'string') k++;
    const specTok = tokens[k]?.type === 'string' ? tokens[k] : tokens[k + 1];
    if (!specTok || specTok.type !== 'string') continue;
    const target = resolveSpec(filePath, unquote(specTok.value));
    if (namespace) markUse(used, target, '*');
    else for (const name of names) markUse(used, target, name);
  }
  return used;
}

function localNameForExport(source, exportName) {
  const tokens = tokenize(source);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'keyword' || tokens[i].value !== 'export') continue;
    if (!(tokens[i + 1]?.type === 'punct' && tokens[i + 1].value === '{')) continue;
    let k = i + 2;
    let fromReexport = false;
    const pairs = [];
    while (k < tokens.length && !(tokens[k].type === 'punct' && tokens[k].value === '}')) {
      if (tokens[k].type === 'ident' || tokens[k].type === 'keyword') {
        const local = tokens[k].value;
        let exported = local;
        if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'as' && tokens[k + 2]) {
          exported = tokens[k + 2].value;
          k += 3;
        } else k++;
        pairs.push({ local, exported });
        continue;
      }
      k++;
    }
    if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'from') fromReexport = true;
    if (fromReexport) continue;
    for (const pair of pairs) {
      if (pair.exported === exportName) return pair.local;
    }
  }
  return exportName;
}

function exportLine(source, exportName) {
  const tokens = tokenize(source);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'keyword' || tokens[i].value !== 'export') continue;
    const n1 = tokens[i + 1];
    if (n1?.type === 'keyword' && n1.value === 'default' && exportName === 'default') return tokens[i].line;
    if (n1?.type === 'ident' && n1.value === 'async' && tokens[i + 3]?.value === exportName) return tokens[i].line;
    if (n1?.type === 'keyword' && (n1.value === 'function' || n1.value === 'class')) {
      let k = i + 2;
      if (n1.value === 'function' && tokens[k]?.value === '*') k++;
      if (tokens[k]?.value === exportName) return tokens[i].line;
    }
    if (n1?.type === 'keyword' && (n1.value === 'const' || n1.value === 'let' || n1.value === 'var')) {
      if (tokens[i + 2]?.value === exportName) return tokens[i].line;
    }
    if (n1?.type === 'punct' && n1.value === '{') {
      let k = i + 2;
      while (k < tokens.length && tokens[k].value !== '}') {
        if ((tokens[k].type === 'ident' || tokens[k].type === 'keyword')) {
          if (tokens[k + 1]?.value === 'as' && tokens[k + 2]?.value === exportName) return tokens[k].line;
          if (tokens[k].value === exportName && tokens[k + 1]?.value !== 'as') return tokens[k].line;
        }
        k++;
      }
    }
  }
  return 1;
}

function isDeclarationIdent(tokens, idx, localName) {
  const prev = tokens[idx - 1];
  const prev2 = tokens[idx - 2];
  if (!prev) return false;
  if (prev.value === 'class' || prev.value === 'function' || prev.value === 'const' || prev.value === 'let' || prev.value === 'var') {
    return tokens[idx].value === localName;
  }
  if (prev.value === '*' && prev2?.value === 'function') return true;
  return false;
}

function inExportList(tokens, idx) {
  for (let i = idx; i >= 0; i--) {
    if (tokens[i].type === 'keyword' && tokens[i].value === 'export' && tokens[i + 1]?.value === '{') {
      for (let k = i + 2; k < tokens.length; k++) {
        if (tokens[k].value === '}') return idx < k;
      }
    }
    if (tokens[i].type === 'punct' && (tokens[i].value === ';' || tokens[i].value === '}')) break;
  }
  return false;
}

export function localBindingIsUsed(source, localName) {
  const tokens = tokenize(source);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'ident' || t.value !== localName) continue;
    if (isDeclarationIdent(tokens, i, localName)) continue;
    if (inExportList(tokens, i)) continue;
    const prev = tokens[i - 1];
    if (prev?.type === 'punct' && prev.value === '.') continue;
    return true;
  }
  return false;
}

function listConsumerFiles(rootDir) {
  return [
    ...walkFiles(path.join(rootDir, 'v2', 'js'), (n) => n.endsWith('.js')),
    ...walkFiles(path.join(rootDir, 'v2'), (n) => n.endsWith('.html')),
    ...walkFiles(path.join(rootDir, 'tests'), (n) => n.endsWith('.mjs') || n.endsWith('.js')),
    ...walkFiles(path.join(rootDir, 'scripts'), (n) => n.endsWith('.mjs') || n.endsWith('.js'))
  ];
}

export function auditUnusedExports(rootDir = process.cwd(), opts = {}) {
  const allowlist = opts.allowlist === undefined ? PREEXISTING_DEAD_EXPORTS : opts.allowlist;
  const jsDir = path.join(rootDir, 'v2', 'js');
  const jsFiles = walkFiles(jsDir, (n) => n.endsWith('.js'));
  const used = new Map();
  for (const file of listConsumerFiles(rootDir)) {
    collectConsumerUses(file, fs.readFileSync(file, 'utf8'), rootDir, used);
  }

  const violations = [];
  for (const file of jsFiles) {
    const source = fs.readFileSync(file, 'utf8');
    const rel = relPosix(rootDir, file);
    const exportsInfo = extractModuleExports(source, file);
    const seen = used.get(path.resolve(file)) || new Set();
    if (seen.has('*')) continue;
    for (const name of exportsInfo.named) {
      if (name === 'default') {
        if (seen.has('default')) continue;
      } else if (seen.has(name)) continue;
      const local = localNameForExport(source, name);
      if (localBindingIsUsed(source, local)) continue;
      const key = `${rel}:${name}`;
      if (allowlist && allowlist.has(key)) continue;
      violations.push({
        file: rel,
        line: exportLine(source, name),
        rule: 'dead-export',
        name,
        message: `Exported symbol '${name}' is never imported or referenced`,
        fix: `Remove the dead export '${name}' from ${rel} or import it from a live consumer`
      });
    }
  }
  return { filesScanned: jsFiles.length, violations };
}

export function formatUnusedExportViolations(violations) {
  return violations
    .map((v) => `  ${v.file}:${v.line} [${v.rule}] ${v.message}\n    fix: ${v.fix}`)
    .join('\n');
}

export function auditUnusedExportsInFixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'unused-export-'));
  try {
    for (const [rel, src] of Object.entries(files)) {
      const abs = path.join(root, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, src);
    }
    return auditUnusedExports(root, { allowlist: new Set() });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  const { filesScanned, violations } = auditUnusedExports(root);
  if (violations.length > 0) {
    console.error(`UNUSED EXPORT AUDIT FAILED: ${violations.length} dead export(s) across ${filesScanned} file(s):`);
    console.error(formatUnusedExportViolations(violations));
    process.exit(1);
  }
  console.log(`UNUSED EXPORT AUDIT PASSED: 0 dead exports (${filesScanned} files).`);
}
