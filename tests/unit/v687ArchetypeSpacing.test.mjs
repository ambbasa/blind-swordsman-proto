/* v687: 4대 소울라이크 보스 아키타입 간격 AI (heavy·duelist·caster·beast) 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HEAVY_SPACING_CFG, ARCHETYPE_SPACING_CFG,
  spacingPilotActive, archetypeSpacingKey, archetypeSpacingActive,
  archetypeSpacingBand, archetypeFlipRange, archetypeSpacingMode, stepArchetypeSpacing
} from '../../v2/js/modules/bossSpacingPilot.js';
import { stepBossStrafeMove } from '../../v2/js/modules/soulslikeCombat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DT = 1 / 60;
const id = (p) => p;
const boss = (key, x, z, extra = {}) => ({ isBoss: true, x, z, r: 1.1, state: 'walk', obj: { userData: { bossGlbKey: key } }, ...extra });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('v687 4대 아키타입 키·활성 매핑 및 heavy 불변성', () => {
  assert.equal(ARCHETYPE_SPACING_CFG.heavy, HEAVY_SPACING_CFG);
  assert.equal(archetypeSpacingKey(boss('ash_gatekeeper_midboss', 0, 0)), 'heavy');
  assert.equal(archetypeSpacingKey(boss('bamboo_wailer_midboss', 0, 0)), 'duelist');
  assert.equal(archetypeSpacingKey(boss('jeoseung_boss', 0, 0)), 'duelist');
  assert.equal(archetypeSpacingKey(boss('gumiho_boss', 0, 0)), 'caster');
  assert.equal(archetypeSpacingKey(boss('frost_monk_midboss', 0, 0)), 'caster');
  assert.equal(archetypeSpacingKey(boss('gnarled_treant_midboss', 0, 0)), 'beast');
  assert.equal(archetypeSpacingKey(boss('imugi_king_boss', 0, 0)), 'beast');
  assert.equal(archetypeSpacingActive(boss('unknown_custom', 0, 0)), false);
  assert.equal(archetypeSpacingActive({ isBoss: true, x: 0, z: 0 }), false);
  assert.equal(spacingPilotActive(boss('jeoseung_boss', 0, 0)), false, 'v659 heavy-only guard preserved');
});

test('v687 아키타입별 거리 밴드·페이즈 압축이 뚜렷이 구분된다', () => {
  const heavy = archetypeSpacingBand(boss('dokkaebi_boss', 0, 0));
  const duelist = archetypeSpacingBand(boss('jeoseung_boss', 0, 0));
  const caster = archetypeSpacingBand(boss('gumiho_boss', 0, 0));
  const beast = archetypeSpacingBand(boss('imugi_king_boss', 0, 0));

  assert.deepEqual(heavy, { min: 4.5, max: 6.5 });
  assert.ok(duelist.max < heavy.max && duelist.min < heavy.min, 'duelist tighter than heavy');
  assert.ok(caster.min > heavy.min && caster.max > heavy.max, 'caster wider than heavy');
  assert.ok(beast.min < duelist.min && beast.max <= duelist.max, 'beast closest pressure band');

  for (const k of ['dokkaebi_boss', 'jeoseung_boss', 'gumiho_boss', 'imugi_king_boss']) {
    const b1 = archetypeSpacingBand(boss(k, 0, 0));
    const b3 = archetypeSpacingBand(boss(k, 0, 0, { phase3: true }));
    assert.ok(b3.min < b1.min && b3.max < b1.max, `${k} phase3 compresses band`);
    const f1 = archetypeFlipRange(boss(k, 0, 0));
    const f2 = archetypeFlipRange(boss(k, 0, 0, { phase2: true }));
    const f3 = archetypeFlipRange(boss(k, 0, 0, { phase3: true }));
    assert.ok(f2.max < f1.max && f3.max < f2.max, `${k} flip tightens by phase`);
  }
});

test('v687 stepBossStrafeMove 가 duelist/caster/beast 각각 고유 속도와 밴드를 유지한다', () => {
  const hero = { x: 0, z: 0 };
  const cases = [
    { key: 'jeoseung_boss', arch: 'duelist', startZ: 4.4, minSpeed: 1.5 },
    { key: 'gumiho_boss', arch: 'caster', startZ: 7.4, minSpeed: 1.1 },
    { key: 'imugi_king_boss', arch: 'beast', startZ: 4.1, minSpeed: 1.35 }
  ];
  for (const c of cases) {
    const z = boss(c.key, 0, c.startZ, { strafeDir: 1 });
    let total = 0, prev = { x: z.x, z: z.z };
    for (let i = 0; i < 60; i++) {
      const r = stepBossStrafeMove(z, hero, 3.0, DT, id);
      assert.equal(r.archetype, c.arch);
      assert.equal(r.mode, 'strafe');
      total += Math.hypot(z.x - prev.x, z.z - prev.z);
      prev = { x: z.x, z: z.z };
    }
    const band = archetypeSpacingBand(z);
    const d = dist(z, hero);
    assert.ok(d >= band.min && d <= band.max, `${c.arch} stays in band: ${d}`);
    assert.ok(total > c.minSpeed, `${c.arch} strafe speed ${total.toFixed(2)} > ${c.minSpeed}`);
    assert.equal(z._spacingPilot.archetype, c.arch);
  }
});

test('v687 caster 후퇴가 heavy 보다 빠르고, 벽에 막히면 hold 로 전환된다', () => {
  const hero = { x: 0, z: 0 };
  const h = boss('dokkaebi_boss', 0, 3.8);
  const c = boss('gumiho_boss', 0, 4.5);
  const rh = stepBossStrafeMove(h, hero, 2.8, DT, id);
  const rc = stepBossStrafeMove(c, hero, 2.8, DT, id);
  assert.equal(rh.mode, 'retreat');
  assert.equal(rc.mode, 'retreat');
  assert.ok((dist(c, hero) - 4.5) > (dist(h, hero) - 3.8), 'caster retreats faster than heavy');

  const wall = (p) => ({ x: p.x, z: Math.min(p.z, 4.5) });
  const cw = boss('gumiho_boss', 0, 4.5);
  const rw = stepArchetypeSpacing(cw, hero, 2.8, DT, wall);
  assert.equal(rw.mode, 'hold');
});

test('v687 버전 핀 및 연결 검증', () => {
  assert.match(read('v2/js/modules/soulslikeCombat.js'), /archetypeSpacingActive/);
  assert.match(read('v2/js/modules/soulslikeCombat.js'), /stepArchetypeSpacing/);
  assert.match(read('v2/js/modules/bossSpacingPilot.js'), /bossTurnRate\.js\?v=v\d+/);
  assert.match(read('v2/sw.js'), /siman-v\d+/);
});
