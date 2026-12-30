/* tests/unit/v692SoulslikeMotionAuto.test.mjs — v692 심안 소울라이크 모션 자동화 엔진 단위 테스트
 *  1) COMBAT_ANIM_LIMITS 해부학적 관절 안전 한계
 *  2) stepBoneSpring Zero-GC 지수 스프링 수렴 (이진 팝 제거)
 *  3) evalHeroActionTimeScale 3단 비선형 가감속 (dodge easeOutQuart + slash 예비/폭발/팔로우스루)
 *  4) evalBossLocomotionAuto 제자리 회전(Turn-in-Place) + 대각선 선회 역보정 + 운동 사슬
 *  5) detectFootstepPhase 발걸음 위상(0.25/0.75) 교차 감지 및 아키타입별 체급 트라우마
 *  6) 24종 보스 전체 BOSS_CINE_TUNING 아키타입 폴백(ARCHETYPE_CINE_DEFAULTS)
 *  7) 주인공 drawCharge(발도 차징 웅크림) & landBrake(대시 착지 제동) 프로필 및 소스 배선 검증
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COMBAT_ANIM_LIMITS,
  ARCHETYPE_CINE_DEFAULTS,
  stepBoneSpring,
  evalHeroActionTimeScale,
  evalBossLocomotionAuto,
  detectFootstepPhase
} from '../../v2/js/modules/soulslikeMotionAuto.js';
import { BOSS_TURN_ARCHETYPE } from '../../v2/js/modules/bossTurnRate.js';
import { startBossCinematicMotion } from '../../v2/js/modules/bossCinematicMotion.js';
import {
  HERO_CINE_PROFILES,
  startHeroCinematicMotion,
  stepHeroCinematicMotion,
  applyHeroCinematicBones
} from '../../v2/js/modules/heroCinematicMotion.js';

test('v692: COMBAT_ANIM_LIMITS는 해부학적 안전 상한(라디안)을 유지한다', () => {
  assert.ok(COMBAT_ANIM_LIMITS.spinePitchMax > 0.35 && COMBAT_ANIM_LIMITS.spinePitchMax <= 0.45);
  assert.ok(COMBAT_ANIM_LIMITS.headPitchMax > 0.28 && COMBAT_ANIM_LIMITS.headPitchMax <= 0.38);
  assert.ok(COMBAT_ANIM_LIMITS.armTwistMax <= 0.92);
  assert.ok(COMBAT_ANIM_LIMITS.wristRollMax <= 0.72);
});

test('v692: stepBoneSpring은 이진 스냅 없이 단조 수렴하고 Zero-GC로 슬롯을 재사용한다', () => {
  const slot = { x: 0, y: 0, z: 0 };
  const ret1 = stepBoneSpring(slot, COMBAT_ANIM_LIMITS.spinePitchMax, 0.2, 0, 11, 0.016);
  assert.equal(ret1, slot, '슬롯 객체 재사용(Zero-GC)');
  assert.ok(slot.x > 0 && slot.x < COMBAT_ANIM_LIMITS.spinePitchMax * 0.5, '첫 프레임에 즉시 스냅되지 않음');
  let prev = slot.x;
  for (let i = 0; i < 40; i++) {
    stepBoneSpring(slot, COMBAT_ANIM_LIMITS.spinePitchMax, 0.2, 0, 11, 0.016);
    assert.ok(slot.x >= prev, '단조 증가');
    prev = slot.x;
  }
  assert.ok(Math.abs(slot.x - COMBAT_ANIM_LIMITS.spinePitchMax) < 0.01, '목표 각도로 수렴');
});

test('v692: evalHeroActionTimeScale은 dodge easeOutQuart 감속과 slash 3단 리듬을 생성한다', () => {
  const d0 = evalHeroActionTimeScale('dodge', 0.0);
  const dMid = evalHeroActionTimeScale('dodge', 0.45);
  const dEnd = evalHeroActionTimeScale('dodge', 1.0);
  assert.ok(Math.abs(d0 - 1.95) < 0.01, 'dodge 시작 1.95x');
  assert.ok(dMid < d0 && dMid > dEnd, 'dodge 중반 감속');
  assert.ok(Math.abs(dEnd - 1.05) < 0.01, 'dodge 착지 직전 1.05x 제동');

  const sWind = evalHeroActionTimeScale('slash', 0.05);
  const sPeak = evalHeroActionTimeScale('slash', 0.375);
  const sFollow = evalHeroActionTimeScale('slash', 0.95);
  assert.ok(sWind < 1.0, '베기 예비동작 감속(무게감)');
  assert.ok(sPeak > 2.1, '베기 타격 구간 폭발 가속');
  assert.ok(sFollow < 0.72, '베기 팔로우스루 여유 감속');
});

test('v692: evalBossLocomotionAuto는 제자리 회전(Turn-in-Place)과 대각선 측면 선회를 자동 분기한다', () => {
  const out = { turnInPlace: false, walkWeight: 0, walkTs: 0.65, lowerYaw: 0, spineYaw: 0, headYaw: 0 };
  const tip = evalBossLocomotionAuto({ idle: true, loco: true, mode: 'idle' }, 1.2, out);
  assert.equal(tip, out);
  assert.equal(tip.turnInPlace, true);
  assert.ok(tip.walkWeight >= 0.28 && tip.walkWeight <= 0.48);
  assert.ok(tip.spineYaw > 0 && tip.headYaw > tip.spineYaw, '운동 사슬: 머리가 상체보다 선행');

  const side = evalBossLocomotionAuto({ idle: false, loco: true, mode: 'side' }, 0.8, out);
  assert.equal(side.turnInPlace, false);
  assert.ok(side.lowerYaw > 0.3, '하체 대각선 회전');
  assert.ok(side.spineYaw < -0.2, '상체 역보정');
});

test('v692: detectFootstepPhase는 0.25(왼발)·0.75(오른발) 교차를 감지하고 아키타입별 트라우마를 부여한다', () => {
  const evt = { stepped: false, foot: '', trauma: 0 };
  detectFootstepPhase(0.20, 0.28, 'heavy', evt);
  assert.equal(evt.stepped, true);
  assert.equal(evt.foot, 'L');
  assert.equal(evt.trauma, 0.16);

  detectFootstepPhase(0.70, 0.78, 'beast', evt);
  assert.equal(evt.stepped, true);
  assert.equal(evt.foot, 'R');
  assert.equal(evt.trauma, 0.14);

  detectFootstepPhase(0.30, 0.40, 'heavy', evt);
  assert.equal(evt.stepped, false);
  assert.equal(evt.trauma, 0);
});

test('v692: 24종 보스 전체가 BOSS_CINE_TUNING 또는 ARCHETYPE_CINE_DEFAULTS로 시네마틱 튜닝을 해석한다', () => {
  const speciesList = Object.keys(BOSS_TURN_ARCHETYPE);
  assert.ok(speciesList.length >= 24, '24종 보스 등록 확인');
  for (const sp of speciesList) {
    const arch = BOSS_TURN_ARCHETYPE[sp];
    assert.ok(ARCHETYPE_CINE_DEFAULTS[arch], `${sp} 아키타입(${arch}) 기본값 존재`);
    const fakeAct = { paused: false };
    const G = {
      species: sp,
      actions: { phaseroar: fakeAct },
      root: { rotation: { x: 0, y: 0, z: 0 }, position: { y: 0 } }
    };
    const ok = startBossCinematicMotion(G, 'phaseAwaken', () => true);
    assert.equal(ok, true, `${sp} phaseAwaken 시작 성공`);
    assert.ok(G._cineMot.dur >= 1.05 && G._cineMot.dur <= 1.40, `${sp} awakenDur 유효 범위`);
  }
});

test('v692: 주인공 drawCharge·landBrake 시네마틱 포즈 및 glbboss/glbhero 소스 배선이 완료되었다', () => {
  assert.ok(HERO_CINE_PROFILES.drawCharge, 'drawCharge 프로필 존재');
  assert.ok(HERO_CINE_PROFILES.landBrake, 'landBrake 프로필 존재');

  const mkBone = (name) => ({
    isBone: true,
    name,
    rx: 0, ry: 0, rz: 0,
    rotateX(v) { this.rx += v; },
    rotateY(v) { this.ry += v; },
    rotateZ(v) { this.rz += v; }
  });
  const spine = mkBone('mixamorigSpine2');
  const head = mkBone('mixamorigHead');
  const armR = mkBone('mixamorigRightArm');
  const G = {
    fit: { rotation: { x: 0, y: 0, z: 0 }, position: { y: 0, z: 0 } },
    root: { traverse(fn) { fn(spine); fn(head); fn(armR); } }
  };

  assert.equal(startHeroCinematicMotion(G, 'drawCharge'), true);
  stepHeroCinematicMotion(G, 0.05); stepHeroCinematicMotion(G, 0.05); const outCharge = stepHeroCinematicMotion(G, 0.05);
  assert.equal(outCharge.active, true);
  assert.equal(HERO_CINE_PROFILES.drawCharge.clip, 'drawCharge');
  assert.equal(applyHeroCinematicBones(G), false);
  assert.equal(G._heroCine.clip, 'drawCharge');

  assert.equal(startHeroCinematicMotion(G, 'landBrake'), true);
  const outBrake = stepHeroCinematicMotion(G, 0.08);
  assert.equal(outBrake.active, true);
  assert.ok(G.fit.rotation.x > 0.05, '대시 착지 제동 시 상체 관성 숙임');

  const bossSrc = fs.readFileSync(path.resolve('v2/js/glbboss.js'), 'utf8');
  assert.ok(bossSrc.includes('stepBoneSpring'), 'glbboss.js에 stepBoneSpring 배선됨');
  assert.ok(bossSrc.includes('evalBossLocomotionAuto'), 'glbboss.js에 evalBossLocomotionAuto 배선됨');
  assert.ok(bossSrc.includes('detectFootstepPhase'), 'glbboss.js에 detectFootstepPhase 배선됨');
  assert.ok(!bossSrc.includes('mixamorigSpine1.rotateX(0.5)'), '기존 0.5 rad 이진 스냅 제거됨');

  const heroSrc = fs.readFileSync(path.resolve('v2/js/glbhero.js'), 'utf8');
  assert.ok(heroSrc.includes('evalHeroActionTimeScale'), 'glbhero.js에 evalHeroActionTimeScale 배선됨');
  assert.ok(heroSrc.includes("startHeroCinematicMotion(G, 'landBrake')"), 'glbhero.js에 landBrake 착지 제동 배선됨');
  assert.ok(!heroSrc.includes('ts = 3.1;'), '기존 dodge 3.1x 과속 상수 제거됨');
});
