import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function walkJs(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, out);
    else if (ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('v679 audit gate: no bare rt.three.hero reference bypasses rt.three.heroSpr across v2/js/', () => {
  const files = walkJs(path.join(ROOT, 'v2/js'));
  const bad = [];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/\bthree\.hero\b/.test(line) && !line.includes('heroSpr')) {
        bad.push(`${path.relative(ROOT, f)}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(bad, [], `Found bare rt.three.hero references:\n${bad.join('\n')}`);
});

test('v679 audit gate: all _cineMotReq, _heroCineReq, and triggerBossDynamicCam names map to valid profiles', () => {
  const bossCine = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossCinematicMotion.js'), 'utf8');
  const heroCine = fs.readFileSync(path.join(ROOT, 'v2/js/modules/heroCinematicMotion.js'), 'utf8');
  const dynCam = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossCinematic.js'), 'utf8');

  const files = walkJs(path.join(ROOT, 'v2/js'));
  const unknown = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/_cineMotReq\s*=\s*['"]([^'"]+)['"]/g)) {
      if (!bossCine.includes(`${m[1]}:`)) unknown.push(`_cineMotReq:${m[1]} in ${path.relative(ROOT, f)}`);
    }
    for (const m of src.matchAll(/_heroCineReq\s*=\s*[^;'"]*['"]([^'"]+)['"]/g)) {
      if (!heroCine.includes(`${m[1]}:`)) unknown.push(`_heroCineReq:${m[1]} in ${path.relative(ROOT, f)}`);
    }
    for (const m of src.matchAll(/triggerBossDynamicCam\(['"]([^'"]+)['"]\)/g)) {
      if (!dynCam.includes(`${m[1]}:`)) unknown.push(`dynCam:${m[1]} in ${path.relative(ROOT, f)}`);
    }
  }
  assert.deepEqual(unknown, [], `Found unknown cinematic profile keys:\n${unknown.join('\n')}`);
});
