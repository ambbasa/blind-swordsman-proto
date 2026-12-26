/* v2/js/modules/bossPhase3Patterns.js
 * v629: 챕터 보스 4종(4·8·12·16장) 제3국면 전용 최종 패턴 실행 엔진
 * - bloodMoonHunt (4장 붉은 달의 사냥꾼): 혈월 추적 2연 도약 + 십자 혈파
 * - namelessExecution (8장 무명 검귀): 내외 2단 검기 링 + 고속 무명 발도
 * - abyssalCollapse (12장 나락의 주인): 나락 인력 + 4방 균열 + 원혼 폭발
 * - dragonCataclysm (16장 이무기 용왕): 3단 뇌룡 공명 + 12방 용린 탄막 + 천벌 강타
 */
import { clamp01 } from './mathUtil.js?v=v631';
import { sampleLockedAim, lockedAimOr } from './bossAimLock.js?v=v631';
import { beginBossGlide, stepBossGlide, BOSS_GLIDE } from './bossMotionFix.js?v=v631';

export const PHASE3_PAT_SPECS = Object.freeze({
  bloodMoonHunt: Object.freeze({ name: '혈월 사냥 · 최종 연격', cue: 'red', dur: 3.4, colorHex: 0xe62e3d, hint: '2연 추적 도약 뒤 십자 혈파 — 사선으로 회피!' }),
  namelessExecution: Object.freeze({ name: '무명 처형 · 일섬', cue: 'gold', dur: 3.5, colorHex: 0x7ce0ff, hint: '안→밖 검기 파동 뒤 고속 발도 — 끝자락 패링!' }),
  abyssalCollapse: Object.freeze({ name: '나락 붕괴 · 사방 균열', cue: 'red', dur: 3.6, colorHex: 0xb266ff, hint: '나락 인력을 벗어나 사방 균열 밖으로 탈출!' }),
  dragonCataclysm: Object.freeze({ name: '이무기 천벌 · 뇌룡 대재앙', cue: 'gold', dur: 3.8, colorHex: 0x52e8c8, hint: '3단 뇌룡 공명파 + 12방향 용린 탄막 — 금빛 탄 반사!' })
});

export const PHASE3_PAT_COST = Object.freeze({
  bloodMoonHunt: [3.4, 0.25],
  namelessExecution: [3.5, 0.25],
  abyssalCollapse: [3.6, 0.25],
  dragonCataclysm: [3.8, 0.25]
});

export const PHASE3_PAT_CUE = Object.freeze({
  bloodMoonHunt: 'red',
  namelessExecution: 'gold',
  abyssalCollapse: 'red',
  dragonCataclysm: 'gold'
});

export function isPhase3UltId(id) {
  return !!PHASE3_PAT_SPECS[id];
}

export function startPhase3Ult(rt, z, id, helpers) {
  const spec = PHASE3_PAT_SPECS[id];
  if (!spec) return false;
  const mul = Math.min(1.25, Math.max(0.85, z.teleMul || 1));
  const dur = spec.dur * mul;
  const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  z.state = 'phase3Ult';
  z.stateT = 0;
  z.pat = id;
  z.p3u = { id, dur, aimA, step: 0, sweetOpen: false };
  if (helpers.bossCue) helpers.bossCue(z, spec.cue, id);
  const v3 = rt.three && rt.three.vfx3d;
  if (v3) {
    v3.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 5.2, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.55 });
    v3.spawnGroundMark(z.x, z.z, { mode: 'scorch', radius: 4.5, colorHex: spec.colorHex, dur: dur * 0.45 });
  }
  if (rt.audio && rt.audio.drum) rt.audio.drum();
  return true;
}

export function stepPhase3Ult(rt, z, dt, helpers) {
  const u = z.p3u;
  if (!u) { z.state = 'walk'; z.stateT = 0; return true; }
  if (z._glide) stepBossGlide(rt, z, dt);
  const spec = PHASE3_PAT_SPECS[u.id];
  const t = z.stateT || 0;
  const hero = rt.S.hero;
  const v3 = rt.three && rt.three.vfx3d;
  const f = clamp01(t / Math.max(0.1, u.dur));

  if (u.id === 'bloodMoonHunt') {
    if (u.step === 0) sampleLockedAim(u, 'bm1', t, u.dur * 0.30, z, hero);
    else if (u.step === 1) sampleLockedAim(u, 'bm2', t, u.dur * 0.62, z, hero);
    if (u.step === 0 && f >= 0.30) {
      u.step = 1;
      const a = lockedAimOr(u, 'bm1', Math.atan2(hero.z - z.z, hero.x - z.x));
      const nx = z.x + Math.cos(a) * 5.0, nz = z.z + Math.sin(a) * 5.0;
      const cl = rt.clampPointToArena ? rt.clampPointToArena(nx, nz, 1.4) : { x: nx, z: nz };
      if (v3 && v3.spawnBossAfterimage) v3.spawnBossAfterimage({ x: z.x, z: z.z }, cl, z.obj, { count: 4, dur: 0.26, tintHex: spec.colorHex });
      beginBossGlide(z, cl, BOSS_GLIDE.phase3, function () {
        if (v3) v3.spawnImpactBurst(z.x, z.z, { radius: 3.0, colorHex: spec.colorHex, debrisCount: 10, sparkCount: 10, smokeTint: 'soot', smokeCount: 3 });
        if (Math.hypot(hero.x - z.x, hero.z - z.z) < 2.8) { const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(30, spec.name + '에 피격되었습니다', { vuln: true }); }
      });
    } else if (u.step === 1 && f >= 0.62) {
      u.step = 2;
      const a = lockedAimOr(u, 'bm2', Math.atan2(hero.z - z.z, hero.x - z.x));
      const nx = z.x + Math.cos(a) * 5.2, nz = z.z + Math.sin(a) * 5.2;
      const cl = rt.clampPointToArena ? rt.clampPointToArena(nx, nz, 1.4) : { x: nx, z: nz };
      beginBossGlide(z, cl, BOSS_GLIDE.phase3, function () {
        if (helpers.spawnShot) {
          for (let i = 0; i < 8; i++) helpers.spawnShot({ x: z.x, z: z.z }, { ang: a + (i * Math.PI) / 4, speed: 6.4, gold: i % 2 === 0 });
        }
        if (v3) v3.spawnShockRing(z.x, z.z, { r0: 0.5, r1: 5.5, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.5 });
        if (rt.audio && rt.audio.drum) rt.audio.drum();
      });
    }
  } else if (u.id === 'namelessExecution') {
    if (u.step === 0 && f >= 0.34) {
      u.step = 1;
      if (v3) v3.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 3.8, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.48 });
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < 3.6) { const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(32, spec.name + '에 피격되었습니다', { vuln: true }); }
    } else if (u.step === 1 && f >= 0.68) {
      u.step = 2;
      const from = { x: z.x, z: z.z };
      const a = Math.atan2(hero.z - z.z, hero.x - z.x);
      const cl = rt.clampPointToArena ? rt.clampPointToArena(z.x + Math.cos(a) * 6.5, z.z + Math.sin(a) * 6.5, 1.4) : { x: z.x + Math.cos(a) * 6.5, z: z.z + Math.sin(a) * 6.5 };
      if (v3 && v3.spawnBossAfterimage) v3.spawnBossAfterimage(from, cl, z.obj, { count: 4, dur: 0.24, tintHex: spec.colorHex });
      beginBossGlide(z, cl, BOSS_GLIDE.phase3, function () {
        if (v3) v3.spawnSlashRibbon(from, cl, { isBoss: true, width: 1.1, height: 1.1, straight: true, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.28 });
        if (helpers.spawnShot) {
          for (let i = 0; i < 6; i++) helpers.spawnShot({ x: z.x, z: z.z }, { ang: a + (i * Math.PI) / 3, speed: 6.6, gold: i % 2 === 0 });
        }
      });
      if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
    }
  } else if (u.id === 'abyssalCollapse') {
    if (f < 0.55) {
      const dx = z.x - hero.x, dz = z.z - hero.z, d = Math.hypot(dx, dz) || 1;
      if (d > 1.8) { hero.x += (dx / d) * 2.2 * dt; hero.z += (dz / d) * 2.2 * dt; }
    }
    if (u.step === 0 && f >= 0.56) {
      u.step = 1;
      if (v3) {
        for (let i = 0; i < 4; i++) {
          const ang = u.aimA + (i * Math.PI) / 2;
          if (v3.spawnBattleScar) v3.spawnBattleScar(z.x + Math.cos(ang) * 4.0, z.z + Math.sin(ang) * 4.0, { rotY: -ang, length: 9.0, width: 1.1, colorHex: spec.colorHex, dur: 1.8 });
        }
        v3.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 6.2, colorHex: spec.colorHex, coreHex: 0xffc8ff, dur: 0.55 });
      }
      if (helpers.spawnShot) {
        for (let i = 0; i < 8; i++) helpers.spawnShot({ x: z.x, z: z.z }, { ang: u.aimA + (i * Math.PI) / 4, speed: 6.0, gold: i % 4 === 0 });
      }
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < 4.2) { const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(32, spec.name + '에 피격되었습니다', { vuln: true }); }
      if (rt.audio && rt.audio.drum) rt.audio.drum();
    }
  } else if (u.id === 'dragonCataclysm') {
    const beats = [0.28, 0.54, 0.78];
    if (u.step < 3 && f >= beats[u.step]) {
      u.step++;
      const r = 2.6 + u.step * 1.9;
      if (v3) v3.spawnShockRing(z.x, z.z, { r0: Math.max(0.5, r - 2.2), r1: r, colorHex: spec.colorHex, coreHex: 0xffe89e, dur: 0.52 });
      if (u.step === 2 && helpers.spawnShot) {
        for (let i = 0; i < 12; i++) helpers.spawnShot({ x: z.x, z: z.z }, { ang: u.aimA + (i * Math.PI) / 6, speed: 6.2, gold: i % 3 === 0 });
      }
      const d = Math.hypot(hero.x - z.x, hero.z - z.z);
      if (d >= Math.max(0, r - 2.2) && d < r) { const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(28, spec.name + '에 피격되었습니다', { vuln: true }); }
      if (rt.audio && rt.audio.drum) rt.audio.drum();
    }
  }

  if (t >= u.dur) {
    z.state = 'walk';
    z.stateT = 0;
    z.p3u = null;
  }
  return true;
}
