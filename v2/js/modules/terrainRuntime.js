/* v2/js/modules/terrainRuntime.js — 장별 3D 지형·강물 초기화 및 착지/경로/주기 지형 규칙 런타임 (game.js 분리) */
import { devWarn } from './combatJuice.js?v=v486';
import { TERRAIN_CFG, tPatchesNear, getRiverCfg, tWaterCenter as terrainWaterCenter, tWaterAt as terrainWaterAt, resolveZoneAt, resolveSegZone } from './stageTerrain.js?v=v486';
import { STAGE_SCENERY, groundPoint } from './stageScenery.js';
import { createInkTerrain3D } from './inkTerrain3d.js';
import { createInkRiver3D } from './inkWater3d.js?v=v486';
import { FX_COLORS } from '../palette.js';

export function createTerrainRuntime(rt, extra) {
  const _consumeInputBuf = (extra && extra.consumeInputBuf) || function () {};

  function tWaterCenter(x, st) {
    const sid = (st && st.id) || (rt.S && rt.S.stage && rt.S.stage.id) || 10;
    return terrainWaterCenter(x, sid);
  }
  function tWaterAt(x, z, st) {
    const sid = (st && st.id) || (rt.S && rt.S.stage && rt.S.stage.id) || 10;
    return terrainWaterAt(x, z, sid);
  }
  function zoneAt(x, z, st) {
    return resolveZoneAt(x, z, st || (rt.S && rt.S.stage) || null, rt.S);
  }
  function tSegZone(from, to, st) {
    return resolveSegZone(from, to, st || (rt.S && rt.S.stage) || null, rt.S);
  }

  function rebuildTerrain3D() {
    const S = rt.S, three = rt.three;
    if (!S || !three || !three.scene || !S.terrain) return;
    const vKind = S.terrain.visualKind || 'none';
    const rCfg = vKind === 'water' ? getRiverCfg(S.stageNo) : null;
    const arenaProps = (three.chunks && three.chunks.arena && three.chunks.arena.props) || [];
    if (three.terrain3d) { try { three.terrain3d.dispose(); } catch (e) { devWarn('[terrainRuntime] terrain3d dispose', e); } three.terrain3d = null; }
    try {
      three.terrain3d = createInkTerrain3D(three.scene, vKind, {
        stageNo: S.stageNo,
        riverCfg: rCfg,
        arenaProps: arenaProps
      });
    } catch (e) { three.terrain3d = null; }
  }

  function terrainInit() {
    const S = rt.S, three = rt.three;
    if (!S) return;
    const visualKind = (S.stage && S.stage.terrain && S.stage.terrain.visual) || 'none';
    S.terrain = {
      kind: 'none', visualKind: visualKind, name: '',
      counts: {}, stumbleT: 0, rootT: 0, ringMul: 1, moon: false, moonT: 0,
      revealT: 0, bells: {}, stones: {}, wallT: 0, volleyOn: false, volleyHp: 0
    };
    if (three && three.river) { try { three.river.dispose(); } catch (e) { devWarn('[terrainRuntime] river dispose', e); } three.river = null; }
    if (three && three.scene) {
      const _baseSt = ((Math.max(1, (S.stageNo || 1) | 0) - 1) % 16) + 1;
      const _scPlan = STAGE_SCENERY && STAGE_SCENERY[_baseSt];
      if (_scPlan && _scPlan.ground === 'river' && Array.isArray(_scPlan.route) && _scPlan.route.length >= 2) {
        const _routeWorld = _scPlan.route.map(([side, depth]) => {
          const pt = groundPoint(side, depth);
          return [pt.x, pt.z];
        });
        const _is14 = _baseSt === 14;
        try {
          three.river = createInkRiver3D(three.scene, {
            routeWorld: _routeWorld,
            halfWidth: 3.45,
            flowDir: _is14 ? -1 : 1,
            deepCol: _is14 ? 0x0d263d : 0x12323e,
            shallowCol: _is14 ? 0x2f607a : 0x3b6e78,
            foamCol: _is14 ? 0xd2ecfa : 0xe4e2d2,
            moonCol: _is14 ? 0xbce2ff : 0xf4e8ce
          });
        } catch (e) { three.river = null; }
      }
    }
    rebuildTerrain3D();
    rt.telemetry.event('stage_terrain', { stage: S.stageNo || 0, rule: S.terrain.kind });
  }

  function tcount(key, n) {
    const S = rt.S;
    if (!S || !S.terrain) return 0;
    S.terrain.counts[key] = (S.terrain.counts[key] || 0) + (n == null ? 1 : n);
    return S.terrain.counts[key];
  }

  function tFire(kind, detail) {
    const S = rt.S;
    if (!S || !S.terrain) return;
    const d = { rule: S.terrain.kind, kind: kind, stage: S.stageNo || 0 };
    if (detail) Object.keys(detail).forEach(function (k) { d[k] = detail[k]; });
    rt.telemetry.event('terrain', d);
  }

  function onLand(land, d) {
    const S = rt.S;
    if (!S || !S.terrain || !land) return null;
    const T = S.terrain, C = TERRAIN_CFG;
    const zone = zoneAt(land.x, land.z);
    if (T.kind === 'rubble' && zone) {
      T.stumbleT = Math.max(T.stumbleT, C.rubble.stumble);
      const n = tcount('rubble');
      tFire('rubble', { x: +land.x.toFixed(2), z: +land.z.toFixed(2) });
      rt.showJudge('비틀');
      return { stumble: C.rubble.stumble, n: n };
    }
    if (T.kind === 'snow') {
      const dx = land.x - (d && d.from ? d.from.x : land.x), dz = land.z - (d && d.from ? d.from.z : land.z);
      const L = Math.hypot(dx, dz) || 1;
      const tx = land.x + dx / L * C.snow.slip, tz = land.z + dz / L * C.snow.slip;
      const c = rt.clipBound({ x: tx, z: tz });
      S.bounce = { from: { x: land.x, z: land.z }, to: { x: c.x, z: c.z }, t: 0, dur: 0.18 };
      const n = tcount('snow');
      tFire('snow', { slip: C.snow.slip });
      return { slip: C.snow.slip, n: n };
    }
    if (T.kind === 'root' && zone) {
      T.rootT = Math.max(T.rootT, C.root.bind);
      const n = tcount('root');
      tFire('root', { x: +land.x.toFixed(2), z: +land.z.toFixed(2) });
      rt.landingShock(land);
      if (S.lastDash) S.lastDash.shock = { x: land.x, z: land.z, r: (rt.CFG.landShockR || 1.6) * 1.3, push: (rt.CFG.landPush || 1.2) * C.root.shockMul };
      S.shake = Math.max(S.shake || 0, 0.45);
      rt.showJudge('뿌리 — 충격 두 배');
      return { bound: C.root.bind, n: n };
    }
    return null;
  }

  function onDashPath(from, to) {
    const S = rt.S, three = rt.three;
    const out = { to: { x: to.x, z: to.z }, dur: 0, dmgMul: 1 };
    if (!S || !S.terrain || !from || !to) return out;
    const T = S.terrain, C = TERRAIN_CFG;
    if (T.kind === 'bamboo') {
      if (tSegZone(from, to)) {
        out.dur = C.bamboo.slow; out.dmgMul = C.bamboo.dmgMul;
        const n = tcount('bamboo');
        tFire('bamboo', { slow: C.bamboo.slow, dmg: C.bamboo.dmgMul, n: n });
        rt.showJudge('대를 베며 느려진다');
      }
    } else if (T.kind === 'water') {
      const w = tSegZone(from, to);
      if (w) {
        out.to = { x: from.x + (to.x - from.x) * C.water.lenMul, z: from.z + (to.z - from.z) * C.water.lenMul };
        out.water = true;
        const n = tcount('water');
        tFire('water', { lenMul: C.water.lenMul, n: n });
      }
    } else if (T.kind === 'bell') {
      tPatchesNear(from.x, from.z, 4, 10.0, 83, 0.4, 0.5, 0.5).forEach(function (p) {
        if (rt.segDist(p.x, p.z, from.x, from.z, to.x, to.z) > 1.5) return;
        const nowT = S.elapsed || 0;
        if ((T.bells[p.key] || 0) > nowT) return;
        T.bells[p.key] = nowT + C.bell.cd;
        T.revealT = C.bell.reveal;
        const n = tcount('bell');
        tFire('bell', { reveal: C.bell.reveal, n: n });
        if (three && three.terrain3d && typeof three.terrain3d.triggerBellWave === 'function') three.terrain3d.triggerBellWave(p.x, p.z);
        else rt.inkFx.ring(3.2, FX_COLORS.gold, 0.5);
        if (rt.audio && rt.audio.gong) rt.audio.gong(); else if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'hline');
        rt.showJudge('종이 울린다 — 2초');
      });
    } else if (T.kind === 'blood') {
      tPatchesNear(from.x, from.z, 4, 8.0, 97, 0.55, 2.4, 3.2).forEach(function (p) {
        if (rt.segDist(p.x, p.z, from.x, from.z, to.x, to.z) > (p.r * 0.45 + 0.7)) return;
        if ((T.stones[p.key] || 0) > (S.elapsed || 0)) return;
        T.stones[p.key] = (S.elapsed || 0) + C.blood.offT;
        const n = tcount('blood');
        tFire('blood', { off: C.blood.offT, n: n });
        rt.inkFx.burst(p.x, p.z, FX_COLORS.gold, { r1: 40, n: 10, dur: 0.5 });
        rt.showJudge('혈석이 꺼졌다');
      });
    }
    return out;
  }

  function onTick(dt) {
    const S = rt.S;
    if (!S || !S.terrain) return;
    const T = S.terrain, C = TERRAIN_CFG;
    if (T.stumbleT > 0) {
      T.stumbleT = Math.max(0, T.stumbleT - dt);
      if (T.stumbleT === 0 && S.inputBuf) _consumeInputBuf();
    }
    if (T.rootT > 0) T.rootT = Math.max(0, T.rootT - dt);
    if (T.revealT > 0) T.revealT = Math.max(0, T.revealT - dt);
    T.ringMul = T.kind === 'fog' ? 1 + C.fog.amp * Math.sin(((S.elapsed || 0) / C.fog.period) * Math.PI * 2) : 1;
    if (T.kind === 'moon') {
      const cyc = (S.elapsed || 0) % C.moon.period;
      const was = T.moon;
      T.moon = cyc >= C.moon.period - C.moon.lit;
      T.moonT = T.moon ? (C.moon.period - cyc) : 0;
      if (T.moon && !was) { tFire('moon', { on: true }); rt.showJudge('붉은 달'); if (rt.audio && rt.audio.gong) rt.audio.gong(); }
    }
    if (T.kind === 'blood') {
      (S.zombies || []).forEach(function (z) {
        if (!z || !z.alive || z.isBoss || z.isClone || z.isPillar) return;
        const max = z.maxHp || z.hp;
        if (z.hp >= max) return;
        if (!zoneAt(z.x, z.z)) return;
        z.hp = Math.min(max, z.hp + C.blood.regen * dt);
      });
    }
    if (T.kind === 'wall') {
      T.wallT += dt;
      if (T.wallT >= C.wall.every) {
        T.wallT = 0;
        for (let i = 0; i < C.wall.n; i++) {
          const a = (i / C.wall.n) * Math.PI * 2 + Math.random() * 0.5;
          const rr = i === 0 ? 0 : 1.3 + Math.random() * 1.4;
          const arrow = rt.spawnHazard(S.hero.x + Math.cos(a) * rr, S.hero.z + Math.sin(a) * rr, C.wall.r, C.wall.tele + i * 0.08);
          if (arrow) arrow.arrowVolley = true;
        }
        T.volleyOn = true; T.volleyHp = S.hp;
        tFire('wall', { arrows: C.wall.n, tele: C.wall.tele });
        rt.toast('성벽에서 화살비 — 예고 원을 벗어나세요');
      }
      if (T.volleyOn && !(S.hazards || []).some(function (h) { return !h.done; })) {
        T.volleyOn = false;
        if (S.hp >= T.volleyHp) { const n = tcount('wall'); tFire('wall', { dodge: true, n: n }); rt.showJudge('화살비를 피했다'); }
      }
    }
    if (T.kind !== 'fog' && T.kind !== 'none' && !T.firedOnce) { T.firedOnce = true; }
  }

  function terrainSpeedMul() {
    const S = rt.S;
    if (!S || !S.terrain) return 1;
    const T = S.terrain;
    if (T.kind === 'moon' && T.moon) return TERRAIN_CFG.moon.speed;
    return 1;
  }
  function terrainSlowMul(at) {
    const S = rt.S;
    if (!S || !S.terrain) return 1;
    const T = S.terrain;
    if (T.kind === 'water' && at && zoneAt(at.x, at.z)) return TERRAIN_CFG.water.slow;
    return 1;
  }
  function terrainCoinMul() {
    const S = rt.S;
    if (!S || !S.terrain) return 1;
    const T = S.terrain;
    return (T.kind === 'moon' && T.moon) ? TERRAIN_CFG.moon.coin : 1;
  }
  function terrainDashingBlocked() {
    const S = rt.S;
    return !!(S && S.terrain && S.terrain.rootT > 0);
  }

  return {
    tWaterCenter,
    tWaterAt,
    zoneAt,
    tSegZone,
    rebuildTerrain3D,
    terrainInit,
    tcount,
    tFire,
    onLand,
    onDashPath,
    onTick,
    terrainSpeedMul,
    terrainSlowMul,
    terrainCoinMul,
    terrainDashingBlocked
  };
}
