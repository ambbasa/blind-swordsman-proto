import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_TARGET = path.join(ROOT, 'v2', 'js', 'glbboss.js');

export function auditGlbbossSource(src, label = 'v2/js/glbboss.js') {
  const errors = [];

  // 1. busyArmor must protect 'slam' alongside 'attack', 'cast', 'stagger' (v520 ea91d24 regression)
  const armorMatch = src.match(/const\s+busyArmor\s*=\s*([^;]+);/);
  if (!armorMatch) {
    errors.push(`${label}: missing busyArmor super-armor guard in tickBossGlb`);
  } else {
    const expr = armorMatch[1];
    for (const st of ['attack', 'slam', 'cast', 'stagger']) {
      if (!expr.includes(`'${st}'`) && !expr.includes(`"${st}"`)) {
        errors.push(
          `${label}: busyArmor missing '${st}' — player hits will cancel boss ${st} animation (see commit ea91d24)`
        );
      }
    }
  }

  // 2. once() fast-fade must include 'slam' alongside 'hit' and 'attack'
  const onceMatch = src.match(/function\s+once\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/);
  if (!onceMatch) {
    errors.push(`${label}: missing once() helper`);
  } else {
    const body = onceMatch[1];
    if (!body.includes("'slam'") && !body.includes('"slam"')) {
      errors.push(
        `${label}: once() fast-fade check missing 'slam' — Slam blend-in lags behind Attack/Hit (see commit ea91d24)`
      );
    }
  }

  // 3. Attack/Slam trigger must start at from = 0.0 (zero windup anticipation skip)
  const triggerMatch = src.match(/once\s*\(\s*G\s*,\s*useSlam\s*\?\s*'slam'\s*:\s*'attack'\s*,\s*([0-9.]+)/);
  if (!triggerMatch) {
    errors.push(`${label}: could not locate attack/slam once(G, useSlam ? 'slam' : 'attack', from, ...) call`);
  } else {
    const fromSec = Number(triggerMatch[1]);
    if (!(fromSec === 0)) {
      errors.push(
        `${label}: attack/slam once() starts at from=${fromSec}s instead of 0.0s — skips windup anticipation (see commit ea91d24)`
      );
    }
  }

  return errors;
}

const fileIdx = process.argv.indexOf('--file');
const targetPath = fileIdx !== -1 ? process.argv[fileIdx + 1] : DEFAULT_TARGET;
const label = path.relative(ROOT, targetPath) || targetPath;
const errs = auditGlbbossSource(fs.readFileSync(targetPath, 'utf8'), label);

if (errs.length > 0) {
  console.error(`GLBBOSS ANIM CONTRACT FAILED (${errs.length} violation(s)):\n  - ${errs.join('\n  - ')}`);
  process.exit(1);
}

console.log('GLBBOSS ANIM CONTRACT PASSED (busyArmor slam-safe, fast-fade slam, 0.0s windup)');
