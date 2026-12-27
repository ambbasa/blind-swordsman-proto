// v636 성능: 전투 반복 WebGL 누수 수정 + 미사용 선로딩 제거 회귀 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('v636 monster GLB disposal releases cloned skinned-mesh skeletons (boneTexture)', () => {
  const src = read('v2/js/glbboss.js');
  const start = src.indexOf('export function disposeMonsterGlb');
  assert.ok(start >= 0);
  const body = src.slice(start, src.indexOf('export function evictUnusedMonsterGlbs', start));
  assert.match(body, /o\.isSkinnedMesh && o\.skeleton/);
  assert.match(body, /o\.skeleton\.dispose\(\)/);
  assert.match(body, /disposedSkeletons/);
});

test('v636 VFX pool precompile disposes its dummy skeleton', () => {
  const src = read('v2/js/modules/simanVfxPools.js');
  const start = src.indexOf('export function precompileVfxPools');
  const body = src.slice(start, src.indexOf('function initBattleScarPool', start));
  assert.match(body, /skel\.dispose\(\)/);
});

test('v636 hero contact-shadow geometry is marked owned and disposed with the hero', () => {
  const hero = read('v2/js/inkhero3d.js');
  assert.match(hero, /sg\.userData\.heroOwnedGeom = true/);
  const art = read('v2/js/art.js');
  assert.match(art, /isHero3d && o\.geometry\.userData && o\.geometry\.userData\.heroOwnedGeom\) o\.geometry\.dispose\(\)/);
});

test('v636 unused per-map torch-glow textures are not preloaded at lobby boot', () => {
  const art = read('v2/js/art.js');
  assert.equal(/forEach\(function \(id\) \{ want\('fx-ink\/atmo\/torch-glow-'/.test(art), false);
  assert.ok(art.includes("want('fx/torch-glow.png')"), 'shared torch glow stays loaded');
  for (const id of ['map1', 'map2', 'map3', 'map5', 'map12']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets/v2/fx-ink/atmo/torch-glow-' + id + '.png')), 'torch glow asset kept: ' + id);
  }
});

test('v636 referenced cloak textures and cosmetic icons are preserved', () => {
  const hero = read('v2/js/glbhero.js');
  for (const id of ['snow_sage', 'crimson_guard', 'gilded_eclipse', 'celadon_sovereign', 'obsidian_dragon', 'astral_ink_emperor']) {
    assert.ok(hero.includes('hero_cloak_' + id + '.webp'), 'cloak mapping kept: ' + id);
    assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/cloaks/hero_cloak_' + id + '.webp')), 'referenced cloak kept: ' + id);
  }
  const itemArt = read('v2/js/modules/itemArt.js');
  assert.ok(itemArt.includes("'cloak_ink'") && itemArt.includes("'trail_ink'"));
  assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/icons/cloak_ink.webp')));
  assert.ok(fs.existsSync(path.join(ROOT, 'v2/assets/icons/trail_ink.webp')));
});

test('v636 cache version is applied', () => {
  assert.match(read('v2/sw.js'), /siman-v637/);
  assert.match(read('v2/index.html'), /css\/siman\.css\?v=v637/);
});
