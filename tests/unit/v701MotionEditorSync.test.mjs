import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { HERO_ACTION_RHYTHM, evalHeroActionTimeScale } = await import('../../v2/js/modules/soulslikeMotionAuto.js');
const {
  HERO_CINE_PROFILES,
  startHeroCinematicMotion,
  stepHeroCinematicMotion,
  applyHeroCinematicBones,
  cancelHeroCinematicMotion
} = await import('../../v2/js/modules/heroCinematicMotion.js');

test('v701: HERO_ACTION_RHYTHM 테이블이 evalHeroActionTimeScale과 1:1 연동된다', () => {
  const origPeak = HERO_ACTION_RHYTHM.slash.peakTs;
  try {
    assert.ok(Math.abs(evalHeroActionTimeScale('slash', 0.375) - origPeak) < 1e-6);
    HERO_ACTION_RHYTHM.slash.peakTs = 2.8;
    assert.ok(Math.abs(evalHeroActionTimeScale('slash', 0.375) - 2.8) < 1e-6);
  } finally {
    HERO_ACTION_RHYTHM.slash.peakTs = origPeak;
  }
});

test('v701: HERO_CINE_PROFILES에 rig 가산 보정이 지정되면 클립 재생 중에도 본/루트에 반영된다', () => {
  const prof = HERO_CINE_PROFILES.execThrust;
  const prevRig = prof.rig;
  try {
    const spine = { isBone: true, name: 'mixamorig:Spine2', rotation: { x: 0, y: 0, z: 0 } };
    const root = {
      rotation: { x: 0, y: 0, z: 0 },
      position: { x: 0, y: 0, z: 0 },
      traverse: (fn) => fn(spine)
    };
    const G = { fit: root, root };

    // 기본(rig 없음): 클립 재생 시 본 가산 생략 (v700 호환)
    delete prof.rig;
    startHeroCinematicMotion(G, 'execThrust');
    for (let i = 0; i < 4; i++) stepHeroCinematicMotion(G, 0.045);
    assert.equal(applyHeroCinematicBones(G), false);
    assert.equal(spine.rotation.x, 0);
    cancelHeroCinematicMotion(G);

    // rig 지정 시: 클립 재생 중에도 루트·척추 가산 적용
    prof.rig = { root: [0.1, 0, 0, -0.05, 0.2], spine: [0.2, 0.1, 0], head: [0, 0], armR: [0, 0, 0] };
    startHeroCinematicMotion(G, 'execThrust');
    for (let i = 0; i < 4; i++) stepHeroCinematicMotion(G, 0.045);
    assert.equal(applyHeroCinematicBones(G), true);
    assert.ok(spine.rotation.x > 0.15, `expected spine.x > 0.15, got ${spine.rotation.x}`);
    assert.ok(root.position.z > 0.15, `expected root.z > 0.15, got ${root.position.z}`);
    cancelHeroCinematicMotion(G);
  } finally {
    if (prevRig === undefined) delete prof.rig;
    else prof.rig = prevRig;
  }
});

test('v701: v2/motion-editor.html이 실제 게임 모션 모듈을 직접 import한다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'v2/motion-editor.html'), 'utf8');
  assert.match(html, /heroCinematicMotion\.js\?v=v\d+/);
  assert.match(html, /bossCinematicMotion\.js\?v=v\d+/);
  assert.match(html, /soulslikeMotionAuto\.js\?v=v\d+/);
  assert.match(html, /siman_motion_overrides_v1/);
});
