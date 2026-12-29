/* tests/unit/v693BossFootstepFeedback.test.mjs — v693 보스 발걸음 카메라 미세 트라우마 & 바닥 먼지 VFX 연결 검증 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeBossFootstepFeedback } from '../../v2/js/modules/soulslikeMotionAuto.js';

test('v693: computeBossFootstepFeedback은 거리 감쇠·체급별 먼지·충격파를 Zero-GC로 계산한다', () => {
  const slot = { shake: 0, dustCount: 0, dustScale: 0, shockRing: false, ringR1: 0 };
  const closeHeavy = computeBossFootstepFeedback(0.16, 3.0, false, slot);
  assert.equal(closeHeavy, slot, 'Zero-GC 슬롯 재사용');
  assert.equal(closeHeavy.shake, 0.16, '4m 이내 감쇠 없음');
  assert.equal(closeHeavy.dustCount, 3, 'heavy 체급 먼지 3입자');
  assert.equal(closeHeavy.shockRing, true, '근거리 heavy 바닥 먼지 링 활성');

  const midHeavy = computeBossFootstepFeedback(0.16, 10.0, false, slot);
  assert.ok(midHeavy.shake > 0.05 && midHeavy.shake < 0.12, '10m 거리 감쇠 적용');
  assert.equal(midHeavy.shockRing, true);

  const farHeavy = computeBossFootstepFeedback(0.16, 18.0, false, slot);
  assert.equal(farHeavy.shake, 0, '16m 이상 트라우마 0');
  assert.equal(farHeavy.dustCount, 0, '16m 이상 먼지 생략');

  const closeDuelist = computeBossFootstepFeedback(0.08, 3.0, false, slot);
  assert.equal(closeDuelist.shake, 0.08);
  assert.equal(closeDuelist.dustCount, 2, 'duelist 경량 먼지 2입자');
  assert.equal(closeDuelist.shockRing, false, 'duelist는 바닥 충격파 링 미발동');
});

test('v693: reducedMotion/a11yShake 활성 시 카메라 트라우마 0·먼지 1입자 제한을 준수한다', () => {
  const fb = computeBossFootstepFeedback(0.16, 2.5, true);
  assert.equal(fb.shake, 0, '흔들림 감소 시 카메라 트라우마 0');
  assert.equal(fb.dustCount, 1, '먼지 1입자 상한');
  assert.equal(fb.shockRing, false, '충격파 링 비활성');
});

test('v693: glbboss.js 좌우 발 좌표 전달 및 game.js __simanOnBossFootstep 핸들러가 배선되었다', () => {
  const bossSrc = fs.readFileSync(path.resolve('v2/js/glbboss.js'), 'utf8');
  assert.ok(bossSrc.includes("window.__simanOnBossFootstep(G.species, _stepEvt.foot, _stepEvt.trauma, _fwp.x"), 'glbboss.js가 좌우 발 월드 좌표 전달');

  const gameSrc = fs.readFileSync(path.resolve('v2/js/game.js'), 'utf8');
  assert.ok(gameSrc.includes('computeBossFootstepFeedback'), 'game.js가 computeBossFootstepFeedback 임포트');
  assert.ok(gameSrc.includes('window.__simanOnBossFootstep = function'), 'game.js에 __simanOnBossFootstep 등록');
  assert.ok(gameSrc.includes('spawnSmokePlume'), '바닥 먼지 spawnSmokePlume 연결');
  assert.ok(gameSrc.includes('spawnShockwaveDust'), '중량 보스 spawnShockwaveDust 연결');

  const swSrc = fs.readFileSync(path.resolve('v2/sw.js'), 'utf8');
  assert.match(swSrc, /siman-v\d+/, 'sw.js 캐시 버전 유효');
});
