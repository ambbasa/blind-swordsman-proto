import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BOSS_CLIP_MARKS } from '../../v2/js/modules/bossMotionResolver.js';
import { WALK_STANCE_LOCAL } from '../../v2/js/modules/bossFootstepSync.js';
import { readCanonicalVersion } from '../../scripts/cache_version_audit.mjs';
import { parseGlbJson } from './bossGlbContract.test.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CANONICAL_VER = readCanonicalVersion(path.join(ROOT, 'v2', 'sw.js'));
const { MOTION_META } = await import(`../../v2/js/data/motionMeta.generated.js?v=${CANONICAL_VER}`);
const GLBBOSS_PATH = path.join(ROOT, 'v2', 'js', 'glbboss.js');
const HERO_GLB_PATH = path.join(ROOT, 'v2', 'assets', 'models', 'hero.glb');
const MONSTERS_DIR = path.join(ROOT, 'v2', 'assets', 'models', 'monsters');
const META_JS_PATH = path.join(ROOT, 'v2', 'js', 'data', 'motionMeta.generated.js');

function readBossKeysFromGlbboss() {
  const src = fs.readFileSync(GLBBOSS_PATH, 'utf8');
  const m = src.match(/const\s+EASTERN_KEYS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(m, 'v2/js/glbboss.js: could not locate EASTERN_KEYS array');
  return [...m[1].matchAll(/'([a-z0-9_]+)'/g)]
    .map((x) => x[1])
    .filter((k) => k.endsWith('_boss') || k.endsWith('_midboss') || k.startsWith('dungeon_'))
    .sort();
}

function readClipNamesLower(glbPath) {
  const gltf = parseGlbJson(fs.readFileSync(glbPath), path.relative(ROOT, glbPath));
  return new Set((gltf.animations || []).map((a) => String(a.name || '').toLowerCase()));
}

test('MOTION_META SSOT identity wired into bossMotionResolver and bossFootstepSync', () => {
  assert.equal(BOSS_CLIP_MARKS, MOTION_META.bossClipMarks);
  assert.equal(WALK_STANCE_LOCAL, MOTION_META.walkStanceLocal);
  assert.equal(MOTION_META.schemaVersion, 1);
});

test('MOTION_META covers all 24 bosses and matches actual GLB animations with valid bounds', () => {
  const bossKeys = readBossKeysFromGlbboss();
  assert.equal(bossKeys.length, 24);
  for (const key of bossKeys) {
    assert.ok(MOTION_META.bossClipMarks[key], `${key}: missing bossClipMarks entry`);
    assert.ok(Object.hasOwn(MOTION_META.walkStanceLocal, key), `${key}: missing walkStanceLocal entry`);
    const ws = MOTION_META.walkStanceLocal[key];
    assert.ok(Number.isFinite(ws) && ws >= 0.2 && ws <= 6.8, `${key}: walkStanceLocal=${ws} out of [0.20, 6.80]`);

    const glbClips = readClipNamesLower(path.join(MONSTERS_DIR, `${key}.glb`));
    const marks = MOTION_META.bossClipMarks[key];
    assert.ok(marks.attack, `${key}: missing attack mark`);
    assert.ok(marks.slam, `${key}: missing slam mark`);
    for (const [clipKey, info] of Object.entries(marks)) {
      assert.ok(glbClips.has(clipKey), `${key}: stale clip mark "${clipKey}" not in GLB animations`);
      assert.ok(info.dur > 0.15, `${key}.${clipKey}: dur=${info.dur} <= 0.15`);
      assert.ok(info.windEnd >= 0.05 && info.windEnd < info.hit && info.hit <= 0.9, `${key}.${clipKey}: invalid windEnd=${info.windEnd} hit=${info.hit}`);
      assert.ok(Array.isArray(info.fwd) && info.fwd.length === 9, `${key}.${clipKey}: fwd must be 9-point curve`);
      assert.ok(info.fwd.every((v) => Number.isFinite(v)), `${key}.${clipKey}: non-finite fwd sample`);
      assert.ok(Number.isFinite(info.peakFwdM) && info.peakFwdM >= 0, `${key}.${clipKey}: invalid peakFwdM=${info.peakFwdM}`);
    }
  }
});

test('MOTION_META hero clips match hero.glb with required core combat clips', () => {
  const glbClips = readClipNamesLower(HERO_GLB_PATH);
  const heroClips = MOTION_META.hero.clips;
  for (const req of ['idle', 'walk', 'slash', 'slash2', 'slash3', 'dodge', 'block', 'hit']) {
    assert.ok(heroClips[req], `hero: missing required clip "${req}"`);
    assert.ok(heroClips[req].dur > 0.15, `hero.${req}: dur=${heroClips[req].dur} <= 0.15`);
  }
  for (const [clipKey, info] of Object.entries(heroClips)) {
    assert.ok(glbClips.has(clipKey), `hero: stale clip "${clipKey}" not in hero.glb`);
    assert.ok(Array.isArray(info.fwd) && info.fwd.length === 9, `hero.${clipKey}: fwd must be 9-point curve`);
    assert.ok(info.fwd.every((v) => Number.isFinite(v)), `hero.${clipKey}: non-finite fwd sample`);
    if (clipKey.startsWith('slash') || clipKey.startsWith('exec')) {
      assert.ok(info.windEnd >= 0.05 && info.windEnd < info.hit && info.hit <= 0.9, `hero.${clipKey}: invalid windEnd=${info.windEnd} hit=${info.hit}`);
    }
  }
});

test('motionMeta.generated.js contains zero runtime CJK hanja characters', () => {
  const raw = fs.readFileSync(META_JS_PATH, 'utf8');
  const noComments = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.doesNotMatch(noComments, /[\u4E00-\u9FFF]/);
});
