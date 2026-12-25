/* v2/js/modules/bossTotemReflect.js — 심안: 묵검 v445 보스 소환수·토템·반사 궤적 모듈 */
import { GLOW_SHELL_VERT, GLOW_SHELL_FRAG } from './simanVfxShaders.js?v=v614';

export function createBossTotemReflect(deps) {
  const {
    rt, playAudio, addShake, bossPat, bossCfg, heroHurt, heroHurtForce,
    bossPoise, spawnZoneSpirit, clearZoneSpirits, bossMinions, bossHasNewGimmick, spawnShot, endBossSide, addGoldEdge, removeSceneObj
  } = deps;

function summonDodgeTarget(boss) {
  const M = bossPat().summon;
  const center=rt.S.arena || rt.S.hero;
  const taken=bossMinions().map(q=>Math.atan2(q.z-center.z,q.x-center.x));
  let best = Math.random() * Math.PI * 2, bestGap = -1;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6 + Math.random() * 0.2;
    const gap = taken.reduce(function (m, t) { return Math.min(m, Math.abs(rt.angDiff(a, t))); }, Math.PI);
    if (gap > bestGap) { bestGap = gap; best = a; }
  }
  const d=rt.arenaR()-.35;
  const p={x:center.x+Math.cos(best)*d,z:center.z+Math.sin(best)*d};
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(p.x, p.z, { radius: 1.5, colorHex: 0x6ac878, flash: false, debrisCount: 3, smokeTint: 'poison', smokeCount: 3, sparkCount: 6 });
  const used = bossMinions().map(function (q) { return q.shape; });
  const shape = rt.TOTEM_SHAPES.filter(function (k) { return used.indexOf(k) < 0; })[0];
  if (!shape) return null;
  const t = { id: ++rt.S._id, kind: 'zombie', type: 'totem', shape: shape, x: p.x, z: p.z, r: 0.6, alive: true, hp: 1, isTotem: true, frozen: 0, burn: 0, poison: 0, stun: 0, marked: false };
  t.edgeAngle=best;
  t.obj = makeTotemObj(shape);
  if (rt.three) rt.three.scene.add(t.obj);
  rt.placeGroup(t.obj, t.x, t.z);
  rt.S.zombies.push(t);
  rt.assignSpiritTargets();
  return t;
}
function stepBossSummons(dt) {
  const M = bossPat().summon;
  const b = rt.S && rt.S.boss;
  const inGimmick = !!(b && b.alive && (b.state === 'donut' || b.state === 'soak' || b.state === 'rhythm' || b.state === 'tether' || b.state === 'gaze' || b.state === 'pizza' || b.state === 'wardRing' || b.state === 'crossSlash' || b.state === 'meteor'));
  const keepLimit = bossHasNewGimmick() ? 1 : M.keep;
  rt.S.summonT = (rt.S.summonT || 0) - dt;
  if (!inGimmick && rt.S.summonT <= 0 && bossMinions().length < keepLimit) { rt.S.summonT = M.every; summonDodgeTarget(rt.S.boss); }
  /* 기물 혼령은 주인공이 어디로 일섬해 가든 붙어 있다 — 피할 곳이 사라지지 않게. */
  const held = rt.livingMarks().map(function (m) { return m.target; });
  bossMinions().forEach(function (q) { if (held.indexOf(q) < 0) rt.spawnSpirit({ x: q.x, z: q.z, target: q }); });
  /* 기물은 한 번에 하나씩 번갈아 쏜다: 예고(보랏빛 고리) 뒤 느린 부적 한 장. */
  const list = bossMinions();
  if (!list.length) return;
  rt.S.totemShotT = (rt.S.totemShotT == null ? M.shotEvery : rt.S.totemShotT) - dt;
  if (!rt.S.totemNext || !rt.S.totemNext.alive) { rt.S.totemI = ((rt.S.totemI || 0) + 1) % list.length; rt.S.totemNext = list[rt.S.totemI]; }
  if (rt.S.totemShotT > 0) return;
  rt.S.totemShotT = M.shotEvery;
  const t = rt.S.totemNext;
  const sh = spawnShot({ x: t.x, z: t.z }, { style: 'talisman' });
  if (sh) {
    const d = Math.hypot(rt.S.hero.x - t.x, rt.S.hero.z - t.z) || 1;
    sh.vx = (rt.S.hero.x - t.x) / d * M.shotSpeed; sh.vz = (rt.S.hero.z - t.z) / d * M.shotSpeed;
    sh.life = Math.max(sh.life, d / M.shotSpeed + 1);
  }
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSmokePlume(t.x, t.z, 2, { tint: 'poison', y: 1.1, scale: 0.65, speed: 1.4 });
  rt.S.totemNext = null;
}
/* v0.29 §4.1 기물 역공: 보스가 예고 중일 때(telegraph·slamTele·volleyTele·kiai) 기물로 일섬하면
   기물이 먹 궤적이 되어 보스에게 날아간다 → 경직 1.0초 + 참 +12 + 기세 1칸.
   예고가 아닐 때 부수면 예전처럼 참 +3. 한 번의 예고에 역류는 1번만. */
function bossReflectWindow(z) {
  return !!z && z.alive && (z.state === 'telegraph' || z.state === 'slamTele' || z.state === 'volleyTele' || z.state === 'kiai');
}
function reflectReady() {
  const z = rt.S && rt.S.boss;
  return !!(z && bossReflectWindow(z) && !z.reflectUsed);
}
let _reflectGeo = null, _reflectMat = null;
function makeReflectMesh() {
  if (!_reflectGeo) _reflectGeo = new rt.THREE.PlaneGeometry(1.3, 0.7);
  if (!_reflectMat) _reflectMat = new rt.THREE.ShaderMaterial({
    uniforms: { uColor: { value: new rt.THREE.Color(0xffd272) }, uOpacity: { value: 0.88 }, uRimPow: { value: 1.6 }, uGain: { value: 1.32 } },
    vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
    transparent: true, blending: rt.THREE.AdditiveBlending, depthWrite: false, fog: false, side: rt.THREE.DoubleSide
  });
  const m = new rt.THREE.Mesh(_reflectGeo, _reflectMat);
  m.position.y = 1.1;
  return m;
}
function reflectTotem(t, b) {
  if (!t || !t.alive) return;
  t.alive = false;
  if (t.obj && rt.three) releaseTotemObj(t.obj);
  b.reflectUsed = true;
  rt.S.reflects = rt.S.reflects || [];
  const mesh = makeReflectMesh();
  mesh.position.set(t.x, 1.1, t.z);
  if (rt.three) rt.three.scene.add(mesh);
  rt.S.reflects.push({ x: t.x, z: t.z, t: 0, mesh: mesh });
  addShake(0.3);
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(t.x, t.z, { radius: 1.8, colorHex: 0xffd25a, ring: true, sparkCount: 10, debrisCount: 4, smokeCount: 2 });
  rt.showJudge('역류!');
  if (rt.audio) rt.audio.gong();
  rt.assignSpiritTargets();
}
function reflectHit(b) {
  if (!b || !b.alive) return;
  endBossSide(b);
  b.state = 'stun'; b.stateT = 0; b.stunT = rt.CFG.reflectStun || 1.0;
  rt.addCharge(rt.CFG.reflectCharge || 12);
  rt.addHitstop(rt.CFG.hitstopBreak || 0.10);
  addGoldEdge(0.18);
  addShake(0.75);
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(b.x, b.z, { radius: 2.8, colorHex: 0xffd25a, ring: true, sparkCount: 16, debrisCount: 6, smokeTint: 'soot', smokeCount: 4 });
  rt.showJudge('역류 명중!');
  rt.toast('기물이 되돌아가 귀물이 휘청입니다 — 지금 베세요');
  if (rt.audio) { rt.audio.drum(); rt.audio.hit(false); }
  bossPoise(b, rt.CFG.reflectPoise || 1);
}
function stepReflects(dt) {
  const list = rt.S && rt.S.reflects;
  if (!list || !list.length) return;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    r.t += dt;
    const b = rt.S.boss;
    if (!b || !b.alive) { removeSceneObj(r.mesh); continue; }
    const dx = b.x - r.x, dz = b.z - r.z, L = Math.hypot(dx, dz) || 1;
    const sp = 15;
    r.x += dx / L * sp * dt; r.z += dz / L * sp * dt;
    if (r.mesh) { r.mesh.position.set(r.x, 1.1, r.z); r.mesh.rotation.y += dt * 12; }
    if (L < (b.r || 1) + 0.6 || r.t > 3) {
      if (L < (b.r || 1) + 0.6) reflectHit(b);
      removeSceneObj(r.mesh);
      continue;
    }
    list[w++] = r;
  }
  list.length = w;
}
const TOTEM_POOL_MAX = 6;
const totemPool = [];
function makeTotemObj(shape='tri') {
  const group=totemPool.pop() || rt.buildSealStake();
  group.userData.paper.material=rt.sealPaper(shape);
  return group;
}
/* 기물이 부서지면 장면에서 빼고 풀로 돌려 둔다(최대 6개). */
function releaseTotemObj(g) {
  if (!g) return;
  if (g.parent) g.parent.remove(g);
  if (totemPool.length < TOTEM_POOL_MAX) totemPool.push(g);
}
function breakTotem(t) {
  if (!t.alive) return;
  /* §4.1: 보스가 예고 중이면 부수는 대신 되돌려 보낸다. */
  const b = rt.S && rt.S.boss;
  if (b && bossReflectWindow(b) && !b.reflectUsed) { reflectTotem(t, b); return; }
  t.alive = false;
  if (t.obj && rt.three) releaseTotemObj(t.obj);
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(t.x, t.z, { radius: 1.4, colorHex: 0xc8a468, debrisCount: 6, smokeTint: 'soot', smokeCount: 2, sparkCount: 6 });
  if (rt.audio) rt.audio.hit();
  rt.addCharge(3);
  rt.assignSpiritTargets();
}
/** The boss's pattern list for its current phase, or null for the old charge-only loop.
    v0.32 §4.4: 12장은 무늬 1/3마다 페이즈가 열려 3페이즈까지 쌓인다. */

  return {
    summonDodgeTarget, stepBossSummons, bossReflectWindow, reflectReady,
    makeReflectMesh, reflectTotem, reflectHit, stepReflects,
    makeTotemObj, releaseTotemObj, breakTotem, totemPool
  };
}
