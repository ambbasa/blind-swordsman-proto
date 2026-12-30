import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v666: execMarkerArt 모듈이 4레이어 수묵·금박 텍스처 함수를 포함하고 헤드리스 폴백을 지원한다', () => {
  const art = read('v2/js/modules/execMarkerArt.js');
  assert.match(art, /export function getExecMarkerTextures/);
  assert.match(art, /function drawInkHalo/);
  assert.match(art, /function drawOuterSeal/);
  assert.match(art, /function drawInnerSigil/);
  assert.match(art, /function drawAuraGlow/);
  assert.match(art, /typeof document === 'undefined'/);
});

test('v666: soulslikeCombat가 단순 기하 도형 대신 4레이어 수묵·금박 인살 표식을 사용한다', () => {
  const src = read('v2/js/modules/soulslikeCombat.js');
  assert.match(src, /import \{ getExecMarkerTextures \} from '\.\/execMarkerArt\.js\?v=v705'/);
  assert.match(src, /getExecMarkerTextures\(THREE\)/);
  assert.match(src, /outline\.name = 'executionMarkerOutline'/);
  assert.match(src, /color: 0x060812/);
  assert.match(src, /AdditiveBlending/);
  assert.match(src, /outerMesh\.rotation\.z/);
  assert.doesNotMatch(src, /new THREE\.RingGeometry\(0\.62, 0\.84, 4\)/);
});

test('v666: 체급별(L/M/S+) 전용 인살 처형 연출 3종 분화가 soulslikeCombat에 연결돼 있다', () => {
  const src = read('v2/js/modules/soulslikeCombat.js');
  assert.match(src, /import \{ bossArchetypeWeight \} from '\.\/bossCinematicMotion\.js\?v=v705'/);
  assert.match(src, /const archTier = bossArchetypeWeight\(z\.type\)\.tier/);
  assert.match(src, /cine\.tier === 'L'/);
  assert.match(src, /cine\.tier === 'S\+'/);
  assert.match(src, /cine\.tier === 'M'/);
  assert.match(src, /0x6ef0d0/);
});
