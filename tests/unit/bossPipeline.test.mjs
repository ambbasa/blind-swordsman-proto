import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BOSS_SCRIPT = path.join(ROOT, 'scripts', 'build_bosses_clawmancer_pipeline.py');
const HERO_SCRIPT = path.join(ROOT, 'scripts', 'build_hero_clawmancer_pipeline.py');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

execFileSync(PYTHON, ['-m', 'py_compile', BOSS_SCRIPT, HERO_SCRIPT], { cwd: ROOT, stdio: 'pipe' });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'siman-boss-pipeline-'));
try {
  // 1. Full 24-boss dry-run discovers all 24 non-hero turnarounds and maps dungeon keys properly
  const allOut = path.join(tmpDir, 'all');
  execFileSync(PYTHON, [BOSS_SCRIPT, '--dry-run', '--out-dir', allOut], { cwd: ROOT, stdio: 'pipe' });

  const manifestPath = path.join(allOut, 'boss_manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'boss_manifest.json must be written');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const keys = Object.keys(manifest.bosses);
  assert.equal(keys.length, 24, `expected 24 bosses, got ${keys.length}`);
  assert.ok(!keys.includes('hero_siman'), 'hero_siman must be excluded from boss batch');

  for (const expectedKey of [
    'dokkaebi_boss',
    'gumiho_boss',
    'jeoseung_boss',
    'imugi_king_boss',
    'dungeon_archive',
    'dungeon_furnace',
    'dungeon_vault',
    'dungeon_trial_flame',
    'dungeon_trial_flash',
    'dungeon_trial_frost',
    'dungeon_trial_poison',
    'dungeon_trial_shadow',
    'abyss_warden_midboss',
    'obsidian_general_midboss',
  ]) {
    assert.ok(manifest.bosses[expectedKey], `missing mapped boss key: ${expectedKey}`);
    const mvDir = path.join(allOut, 'mv_bosses', expectedKey);
    for (const v of ['front', 'left', 'right', 'back']) {
      assert.ok(fs.existsSync(path.join(mvDir, `${v}.png`)), `missing synced view ${expectedKey}/${v}.png`);
    }
  }
  assert.equal(manifest.bosses.dungeon_archive.group, 'dungeon');
  assert.equal(manifest.bosses.dokkaebi_boss.group, 'finale');
  assert.equal(manifest.bosses.abyss_warden_midboss.group, 'midboss');

  // 2. Comma-separated --boss filter selects exact subset
  const filterOut = path.join(tmpDir, 'filter');
  execFileSync(PYTHON, [BOSS_SCRIPT, '--boss', 'dokkaebi_boss,dungeon_archive', '--dry-run', '--out-dir', filterOut], {
    cwd: ROOT,
    stdio: 'pipe',
  });
  const filtered = JSON.parse(fs.readFileSync(path.join(filterOut, 'boss_manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(filtered.bosses).sort(), ['dokkaebi_boss', 'dungeon_archive']);

  // 3. Unified hero entrypoint routes --only bosses cleanly
  const unifiedOut = path.join(tmpDir, 'unified');
  execFileSync(PYTHON, [HERO_SCRIPT, '--only', 'bosses', '--boss', 'dokkaebi_boss', '--dry-run', '--out-dir', unifiedOut], {
    cwd: ROOT,
    stdio: 'pipe',
  });
  const unified = JSON.parse(fs.readFileSync(path.join(unifiedOut, 'boss_manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(unified.bosses), ['dokkaebi_boss']);
  assert.equal(unified.bosses.dokkaebi_boss.reused_cutouts, true);

  console.log('BOSS PIPELINE TESTS PASSED (24 bosses discovered, mapped, synced, filtered, unified CLI routed)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
