import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGES } from '../../v2/js/modules/stages.js';
import { isHunterPilot } from '../../v2/js/modules/bossSoulslikeA.js';
import { computeBossHitboxRadius } from '../../v2/js/modules/bossCombatP1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stage = (id) => STAGES.find((s) => s.id === id);

test('v626 C: soulslike rhythm spreads to chapter bosses 8, 12, 16', () => {
  for (const id of [4, 8, 12, 16]) {
    assert.equal(isHunterPilot({ stage: { id } }), true, 'pilot ' + id);
    const s = stage(id);
    assert.ok(s.boss.patterns.includes('hunterCombo2'), 'combo2 ' + id);
    assert.ok(s.boss.phase2.includes('hunterCombo3'), 'combo3 ' + id);
  }
  assert.equal(isHunterPilot({ stage: { id: 5 } }), false);
  assert.equal(isHunterPilot({ stage: { id: 8 }, dailyDungeon: true }), false);
});

test('v626 C: acts 1-3 chapter bosses enlarged, imugi unchanged, hitbox kept', () => {
  assert.equal(stage(4).bossVisual.scale, 1.61);
  assert.equal(stage(8).bossVisual.scale, 1.69);
  assert.equal(stage(12).bossVisual.scale, 1.76);
  assert.equal(stage(16).bossVisual.scale, 1.14);
  assert.equal(computeBossHitboxRadius({ id: 4, bossName: '붉은 달의 사냥꾼' }, 1.1), 1.21);
  assert.equal(computeBossHitboxRadius({ id: 8, bossName: '무명 검귀' }, 1.1), 1.21);
  assert.equal(computeBossHitboxRadius({ id: 12, bossName: '나락의 주인' }, 1.1), 1.21);
  assert.equal(computeBossHitboxRadius({ id: 16, bossName: '이무기 용왕' }, 1.1), 1.1);
  assert.ok(read('v2/js/modules/bossMetaHelper.js').includes('0.9, 1.95'));
});

test('v626 C: hazard, crater, scar and peak glint are remastered', () => {
  const haz = read('v2/js/modules/bossProjectiles.js');
  assert.equal(haz.includes('hazard_rune_ring'), false);
  assert.ok(haz.includes('hzCrack'));
  const sh = read('v2/js/modules/simanVfxShaders.js');
  assert.ok(sh.includes('float fissure'));
  assert.ok(sh.includes('float zig'));
  const g = read('v2/js/glbboss.js');
  assert.ok(g.includes('g.rotate(Math.PI / 4)'));
  assert.ok(g.includes('g.lineTo(10, 0)'));
  assert.ok(g.includes('glintScale || 1.15) * 3.2'));
  assert.ok(g.includes('setHex(0xffffff)'));
});
