import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MOTION_META } from '../../v2/js/data/motionMeta.generated.js';
import { COMBAT_ANIM_LIMITS } from '../../v2/js/modules/soulslikeMotionAuto.js';
import {
  HERO_BLADE_LOCAL,
  HERO_TAE_MOVES,
  sampleHeroTaeState,
  evaluateHeroTaeCancel,
  resolveHeroBladeSegment,
  sweepHeroBladeHitbox,
  stepHeroDashTae,
  evalHeroLocomotion4Way,
  buildHeroUpperBodyClips,
  triggerHeroUpperBodyClip,
  applyHeroUpperBodyOverlay
} from '../../v2/js/modules/heroCombatTae.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeBone(name) {
  return {
    isBone: true,
    name,
    rx: 0, ry: 0, rz: 0,
    rotateX(v) { this.rx += v; },
    rotateY(v) { this.ry += v; },
    rotateZ(v) { this.rz += v; }
  };
}

test('HERO_TAE_MOVES syncs dur, windEnd, and hitPeak directly from MOTION_META.hero.clips', () => {
  for (const [moveKey, metaKey] of [
    ['slash', 'slash'],
    ['slash2', 'slash2'],
    ['slash3', 'slash3'],
    ['execThrust', 'execthrust'],
    ['execDraw', 'execdraw']
  ]) {
    const m = HERO_TAE_MOVES[moveKey];
    const meta = MOTION_META.hero.clips[metaKey];
    assert.ok(m, `missing HERO_TAE_MOVES.${moveKey}`);
    assert.ok(meta, `missing MOTION_META.hero.clips.${metaKey}`);
    assert.equal(m.dur, meta.dur);
    assert.equal(m.windEnd, meta.windEnd);
    assert.equal(m.hitPeak, meta.hit);
    assert.ok(m.hitStart > m.windEnd && m.hitEnd > m.hitStart);
    assert.equal(m.inputBufferSec, 0.20);
  }
  assert.equal(HERO_TAE_MOVES.dodge.dur, MOTION_META.hero.clips.dodge.dur);
  assert.equal(HERO_TAE_MOVES.block.dur, MOTION_META.hero.clips.block.dur);
  assert.equal(HERO_BLADE_LOCAL.bladeRadius, 0.42);
});

test('sampleHeroTaeState transitions windup -> active -> follow -> recover with Zero-GC reuse', () => {
  const slot = {};
  const m = HERO_TAE_MOVES.slash;
  const s1 = sampleHeroTaeState('slash', 0.1, slot);
  assert.equal(s1, slot);
  assert.equal(s1.phase, 'windup');
  assert.equal(s1.hitboxActive, false);
  assert.equal(s1.cancelOpen, false);

  const s2 = sampleHeroTaeState('slash', (m.hitStart + m.hitEnd) * 0.5, slot);
  assert.equal(s2, slot);
  assert.equal(s2.phase, 'active');
  assert.equal(s2.hitboxActive, true);
  assert.equal(s2.rotLocked, true);
  assert.equal(s2.cancelOpen, false);

  const s3 = sampleHeroTaeState('slash', m.cancelStart + 0.05, slot);
  assert.equal(s3.phase, 'recover');
  assert.equal(s3.cancelOpen, true);
  assert.equal(s3.hitboxActive, false);

  assert.equal(sampleHeroTaeState('dodge', 0.30).iFrameActive, true);
  assert.equal(sampleHeroTaeState('dodge', 0.65).iFrameActive, false);
  assert.equal(sampleHeroTaeState('block', 0.16).iFrameActive, true);
  assert.equal(sampleHeroTaeState('block', 0.40).iFrameActive, false);
  assert.ok(Number.isFinite(sampleHeroTaeState('block', 0.5).rootFwd));
  assert.ok(sampleHeroTaeState('block', 0.5).rootFwd < -0.05);
});

test('evaluateHeroTaeCancel enforces commitment before cancel window and unlocks buffered chains', () => {
  const active = sampleHeroTaeState('slash', 0.5);
  const open = sampleHeroTaeState('slash', 0.80);
  assert.equal(evaluateHeroTaeCancel(active, true, 0.45, true), false);
  assert.equal(evaluateHeroTaeCancel(active, true, 0.75, true), false);
  assert.equal(evaluateHeroTaeCancel(open, true, 0.75, true), true);
  assert.equal(evaluateHeroTaeCancel(open, false, 0.90, true), false);
  assert.equal(evaluateHeroTaeCancel(open, true, 0.90, false), false);
  assert.equal(evaluateHeroTaeCancel(null, true, 0.89, true), true);
  assert.equal(evaluateHeroTaeCancel(null, true, 0.75, true), false);
});

test('resolveHeroBladeSegment, sweepHeroBladeHitbox, and stepHeroDashTae detect swept blade contact', () => {
  const fakeVec = (x, y, z) => ({
    x, y, z,
    set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
    clone() { return fakeVec(this.x, this.y, this.z); }
  });
  let offsetZ = 0;
  const heroSpr = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { y: 0 },
    userData: {
      hero3d: {
        glb: {
          _taeState: sampleHeroTaeState('slash', 0.5),
          heroDao: {
            baseLocal: fakeVec(0, 0.14, 0.04),
            tipLocal: fakeVec(0, 1.44, 0.04),
            group: {
              localToWorld(v) {
                v.z += offsetZ;
                v.x += 0.2;
                return v;
              }
            }
          }
        }
      }
    }
  };
  const seg0 = resolveHeroBladeSegment(heroSpr, 0);
  assert.equal(seg0.fromSocket, true);
  assert.ok(Math.abs(seg0.tip.y - 1.44) < 1e-6);

  const hit = sweepHeroBladeHitbox(
    { x: -1.5, y: 1.0, z: 0.0 }, { x: -1.5, y: 1.0, z: 1.3 },
    { x: 1.5, y: 1.0, z: 0.0 }, { x: 1.5, y: 1.0, z: 1.3 },
    0.0, 0.7, 0.9
  );
  assert.equal(hit.hit, true);
  assert.ok(hit.dist <= 0.9 + HERO_BLADE_LOCAL.bladeRadius);

  const miss = sweepHeroBladeHitbox(
    { x: -1.5, y: 1.0, z: 0.0 }, { x: -1.5, y: 1.0, z: 1.3 },
    { x: -1.0, y: 1.0, z: 0.0 }, { x: -1.0, y: 1.0, z: 1.3 },
    5.0, 5.0, 0.9
  );
  assert.equal(miss.hit, false);

  let sparks = 0;
  const rt = {
    S: { boss: { alive: true, x: 0.2, z: 0.5, r: 1.0 }, dashQueue: [], inputQueue: { size: () => 1 } },
    three: { heroSpr, vfx3d: { spawnSparks() { sparks++; } } }
  };
  const d = { from: { x: 0, z: 0 }, to: { x: 0, z: 2 }, judged: true, target: rt.S.boss };
  offsetZ = 0.0;
  assert.equal(stepHeroDashTae(rt, d, 0.50), false);
  offsetZ = 1.0;
  assert.equal(stepHeroDashTae(rt, d, 0.55), false);
  assert.ok(d._taeBladeContact && d._taeBladeContact.hit);
  assert.equal(sparks, 1);
  heroSpr.userData.hero3d.glb._taeState = sampleHeroTaeState('slash', 0.80);
  assert.equal(stepHeroDashTae(rt, d, 0.80), true);
});

test('evalHeroLocomotion4Way covers all 6 lock-on movement modes within COMBAT_ANIM_LIMITS', () => {
  const out = {};
  assert.equal(evalHeroLocomotion4Way({ speed: 0.1, yaw: 0, px: 0, pz: 0 }, 1 / 60, { x: 2, z: 4 }, out).mode, 'idle');
  assert.ok(Math.abs(out.headYaw) <= COMBAT_ANIM_LIMITS.headYawMax);

  const w = evalHeroLocomotion4Way({ speed: 2.0, yaw: 0, vx: 0, vz: 2.0, px: 0, pz: 0 }, 1 / 60, null, out);
  assert.equal(w.mode, 'walk');
  assert.ok(w.walkTimeScale > 0);

  const r = evalHeroLocomotion4Way({ speed: 5.0, yaw: 0, vx: 0, vz: 5.0, px: 0, pz: 0 }, 1 / 60, null, out);
  assert.equal(r.mode, 'run');
  assert.ok(r.walkTimeScale >= 1.45 && r.walkTimeScale <= 2.05);

  const b = evalHeroLocomotion4Way({ speed: 2.0, yaw: 0, vx: 0, vz: -2.0, px: 0, pz: 0 }, 1 / 60, null, out);
  assert.equal(b.mode, 'walk_back');
  assert.ok(b.walkTimeScale < 0);

  const sr = evalHeroLocomotion4Way({ speed: 2.0, yaw: 0, vx: 2.0, vz: 0, px: 0, pz: 0 }, 1 / 60, null, out);
  assert.equal(sr.mode, 'strafe_r');
  assert.ok(sr.lowerYaw > 0 && sr.spineYaw < 0);
  assert.ok(Math.abs(sr.spineYaw) <= COMBAT_ANIM_LIMITS.spineYawMax);
  assert.ok(Math.abs(sr.headYaw) <= COMBAT_ANIM_LIMITS.headYawMax);

  const sl = evalHeroLocomotion4Way({ speed: 2.0, yaw: 0, vx: -2.0, vz: 0, px: 0, pz: 0 }, 1 / 60, null, out);
  assert.equal(sl.mode, 'strafe_l');
  assert.ok(sl.lowerYaw < 0 && sl.spineYaw > 0);
});

test('buildHeroUpperBodyClips strips lower-body tracks and overlay leaves walk intact while driving elixir posture', () => {
  const mkTrack = (name) => ({ name, clone() { return { name }; } });
  const fakeThree = {
    LoopOnce: 2200,
    AnimationClip: class {
      constructor(name, duration, tracks) { this.name = name; this.duration = duration; this.tracks = tracks; }
    }
  };
  const created = [];
  const mixer = {
    clipAction(clip) {
      const act = {
        clip, enabled: false, weight: 0, ts: 1, fadedOut: false, fadedIn: false, played: false, clampWhenFinished: true,
        getClip() { return clip; },
        setLoop() {},
        reset() { return this; },
        setEffectiveWeight(v) { this.weight = v; },
        setEffectiveTimeScale(v) { this.ts = v; },
        fadeIn() { this.fadedIn = true; },
        fadeOut() { this.fadedOut = true; },
        play() { this.played = true; }
      };
      created.push(act);
      return act;
    }
  };
  const baseTracks = [
    mkTrack('mixamorig:Hips.position'),
    mkTrack('mixamorig:LeftUpLeg.quaternion'),
    mkTrack('mixamorig:RightFoot.quaternion'),
    mkTrack('mixamorig:Spine1.quaternion'),
    mkTrack('mixamorig:RightArm.quaternion'),
    mkTrack('hand_r.quaternion')
  ];
  const actions = {
    block: { getClip: () => ({ duration: 0.79, tracks: baseTracks }) },
    hit: { getClip: () => ({ duration: 0.50, tracks: baseTracks }) },
    walk: { enabled: true, weight: 1 }
  };
  const upper = buildHeroUpperBodyClips(fakeThree, mixer, actions);
  assert.equal(created.length, 2);
  assert.deepEqual(upper.block.clip.tracks.map((t) => t.name), [
    'mixamorig:Spine1.quaternion',
    'mixamorig:RightArm.quaternion',
    'hand_r.quaternion'
  ]);
  const spine = makeBone('mixamorig:Spine2');
  const head = makeBone('mixamorig:Head');
  const armL = makeBone('mixamorig:LeftArm');
  const foreL = makeBone('mixamorig:LeftForeArm');
  const G = {
    upperActions: upper,
    cur: 'walk',
    scene: { traverse(fn) { fn(spine); fn(head); fn(armL); fn(foreL); } }
  };
  assert.equal(triggerHeroUpperBodyClip(G, 'block', 2.0), true);
  assert.equal(actions.walk.enabled, true);
  assert.equal(upper.block.played, true);
  assert.equal(applyHeroUpperBodyOverlay(G, { flaskDrinkT: 0.45, flaskDrinkTotal: 0.85 }, 0.05), true);
  assert.ok(armL.rx < 0 && foreL.rx < 0 && head.rx < 0);
  for (let i = 0; i < 10; i++) applyHeroUpperBodyOverlay(G, { flaskDrinkT: 0 }, 0.05);
  assert.equal(upper.block.fadedOut, true);
});

test('heroCombatTae.js has zero runtime CJK hanja characters', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'v2/js/modules/heroCombatTae.js'), 'utf8');
  const noComments = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.doesNotMatch(noComments, /[\u4E00-\u9FFF]/);
});
