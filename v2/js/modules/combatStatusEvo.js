import { triggerBleedLifestealFx } from './bossCombatP1.js?v=v627';
import { evoDescOf } from './upgrades.js';
/* v2/js/modules/combatStatusEvo.js — 심안: 묵검 v444 원소 상태이상·진화 각성·폭발 연출 모듈 */

export function createCombatStatusEvo(deps) {
  const {
    rt, upLv, hurtZombie, addCharge, addShake, spawnArtFx,
    schoolFreezeMul, triggerAwakeningCutin
  } = deps;

function groundTrace(elem, x, z, r) {
  if (!rt.three || !rt.three.traces) return;
  const kind = elem === 'fire' ? 'scorch' : elem === 'ice' ? 'ice' : (elem === 'lightning' || elem === 'bolt') ? 'bolt' : 'ink';
  const size = (r != null ? r * 2.1 : 2.7) * (0.85 + Math.random() * 0.4);
  rt.three.traces.decal(kind, x, z, { size: size, dur: kind === 'scorch' ? 4.6 : kind === 'ice' ? 5.2 : kind === 'bolt' ? 3.4 : 3.0, alpha: 0.85 });
}
function blocksBossStatus(z) {
  return z.isBoss && (!z.hp || z.hidden || z.trial || z.inkRite || z.phaseCutInvulnUntil > rt.S.elapsed);
}
function applyElement(z, elem, rec) {
  if (!z.alive || !elem) return;
  if (blocksBossStatus(z)) return;
  if(z.isBoss && elem==='ice'){ z.chilled=true; z.slowT = Math.max(z.slowT || 0, 3.0 * schoolFreezeMul()); z.frozen = 0; z.chillIceT = 0; tintZombie(z); hurtZombie(z,rt.frostImpact(rt.elemLv('ice')),'ice-impact',rec); return; }
  /* v597: 구세대 2D 종이 컷 빌보드 중복 제거 — 3D PBR 파편·연기·스파크(vfx3d) 단일 파이프라인으로 통일 */
  if (rt.three && rt.three.vfx3d) {
    const _eCol = elem === 'fire' ? 0xff7838 : elem === 'ice' ? 0x78dcff : 0x56c86a;
    rt.three.vfx3d.spawnSparks(z.x, z.z, 6, { color: _eCol, speed: 4.8 });
  }
  /* v0.43: 같은 순간 바닥에 흔적이 남는다 — 궤적·터짐·흔적이 한 프레임에 맞물린다. */
  groundTrace(elem, z.x, z.z);
  if (elem === 'fire') {
    if (z.frozen > 0) shatterZombie(z, rec);
    else if (z.poison > 0) explodeZombie(z, rec);
    else {
      // The burning body and rising embers carry the hit without an icon.
        hurtZombie(z, rt.fireImpact(rt.elemLv('fire')), 'fire-impact', rec);
    }
  } else if (elem === 'ice') {
    const wasFrozen = (z.frozen || 0) > 0;
    if (!wasFrozen) {
      hurtZombie(z,rt.frostImpact(rt.elemLv('ice')),'ice-impact',rec);
      if (!z.alive) return;
    }
    const _swIce = (rt.swordFx && rt.save && rt.swordFx(rt.save).iceDurAdd) || 0;
    z.frozen = (rt.elemIceDur() + _swIce) * schoolFreezeMul();
    z.burn = 0;
    if (rec) rec.statuses = (rec.statuses || []).concat([{ id: z.id, ice: true }]);
    tintZombie(z);
  } else if (elem === 'poison') {
    z.poison = Math.min(z.isBoss ? rt.elemPoisonMax() - 2 : rt.elemPoisonMax(), (z.poison || 0) + 1);
    z.poisonT = rt.CFG.poisonDur;
    if (rec) rec.statuses = (rec.statuses || []).concat([{ id: z.id, poison: z.poison }]);
    tintZombie(z);
  }
}
/* A cut that kills still carries its element: fire spreads, ice slows the crowd, poison leaves a cloud. */
function spreadElement(z, elem, rec) {
  if (!elem || !rt.S) return;
  const R = rt.CFG.spreadR || 1.5;
  if (elem === 'poison') {
    rt.S.clouds = rt.S.clouds || [];
    const _pCloudR = (rt.S.evo && rt.S.evo.poisonSpread) ? Math.max(3.2, rt.elemCloudR()) : rt.elemCloudR();
    rt.S.clouds.push({ x: z.x, z: z.z, t: rt.CFG.poisonCloudDur || 3, tick: 0, r: _pCloudR });
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnSmokePlume(z.x, z.z, 6, { tint: 'poison', scale: Math.max(0.8, _pCloudR * 0.45), speed: 1.8 });
      rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: _pCloudR, colorHex: 0x4ea860, coreHex: 0xc2ffbe, dur: 0.34 });
    }
    return;
  }
  rt.S.zombies.forEach(function (o) {
    if (!o.alive || o === z || o.isBoss || rt.dist(o, z) > R + o.r) return;
    if (elem === 'fire') applyElement(o, 'fire', rec);
    else if (elem === 'ice') { const wasF = (o.frozen || 0) > 0; o.frozen = Math.max(o.frozen || 0, rt.elemIceDur()); tintZombie(o); }
  });
  /* 얼음 일섬으로 한 번에 베어 넘긴 적도 '얼어붙은 채 죽은 것'으로 본다 — 사방 한기가 발동한다. */
  if (elem === 'ice') frostNovaAt(z, rec);
}
function shatterZombie(z, rec) {
  z.freezeAt = null;
  z.frozen = 0;
  if (rec) rec.shatter = (rec.shatter || []).concat([z.id]);
  /* v597: 3D vfx3d.spawnImpactBurst 단일화 (2D ice-shatter 빌보드 중복 제거) */
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.0, colorHex: 0x78dcff, coreHex: 0xf4fcff, debrisColor: 0x8ccbe6, debrisCount: 6, smokeTint: 'snow', smokeCount: 3, sparkCount: 10, markMode: 'frost' });
  }
  addShake(0.15);
  hurtZombie(z, rt.elemShatterDmg(), 'shatter', rec);
  /* v0.31 §5.4 증기 폭발: 얼음+화염 두 칸 — 깨짐이 반경 2m로 퍼진다. */
  if (rt.S.evo && rt.S.evo.steam) {
    rt.S.zombies.forEach(function (o) {
      if (o === z || !o.alive || o.isBoss || o.isClone || o.isPillar || o.isTotem) return;
      if (rt.dist(o, z) > 2 + (o.r || 0.5)) return;
      hurtZombie(o, 2, 'steam', rec);
    });
    if (rt.three && rt.three.vfx3d) {
      rt.three.vfx3d.spawnSmokePlume(z.x, z.z, 7, { tint: 'snow', scale: 1.35, speed: 2.8, opacity: 0.66 });
      rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 2.4, colorHex: 0xdbe8f0, coreHex: 0xffffff, dur: 0.34 });
      rt.three.vfx3d.spawnSparks(z.x, z.z, 10, { color: 0xffa64a, speed: 6.4 });
    }
    /* v597: 3D 증기 파편/연기 단일화 */
  }
}
function explodeZombie(z, rec) {
  const stacks = z.poison || 0;
  z.poison = 0; z.poisonT = 0; z.poisonTick = 0;
  if (rec) rec.explode = (rec.explode || []).concat([{ id: z.id, stacks: stacks }]);
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: rt.CFG.explodeR || 2.6, colorHex: 0xff6a28, crater: true, ring: true, sparkCount: 16, debrisCount: 8, smokeTint: 'soot', smokeCount: 5 });
  }
  /* v597: 3D vfx3d.spawnImpactBurst 단일화 (2D poison-burst 빌보드 중복 제거) */
  addShake(0.2);
  hurtZombie(z, Math.max(rt.CFG.explodeDmg,rt.fireImpact(rt.elemLv('fire'))) + .5*Math.max(0,stacks-1), 'explode', rec);
  rt.S.zombies.forEach(function (o) {
    if (o === z || !o.alive) return;
    if (rt.dist(o, z) <= rt.CFG.explodeR + o.r) hurtZombie(o, rt.CFG.explodeDmg, 'explode-aoe', rec);
  });
}
function tintZombie(z) {
  if (!z || !z.obj) return;
  const elem = !z.alive ? null : ((!z.isBoss && z.frozen > 0) ? 'ice' : z.burn > 0 ? 'fire' : z.poison > 0 ? 'poison' : (z.slowT > 0 || (z.isBoss && z.chilled)) ? 'slow' : null);
  if (rt.art.setStatus) rt.art.setStatus(z.obj, elem);
}
function tickStatuses(dt) {
  if (rt.S && rt.S.parryRiposteT > 0) rt.S.parryRiposteT = Math.max(0, rt.S.parryRiposteT - dt);
  if (rt.S && rt.S.lethalCounterT > 0) rt.S.lethalCounterT = Math.max(0, rt.S.lethalCounterT - dt);
  if (rt.S && rt.S.cleaveCd > 0) rt.S.cleaveCd = Math.max(0, rt.S.cleaveCd - dt);
  (rt.S.clouds || []).forEach(function (c) {
    c.t -= dt;
    const period = c.kind === 'fire' ? (rt.CFG.burnPeriod || 0.75) : (rt.CFG.poisonPeriod || 1);
    c.tick += dt;
    if (c.tick < period) return;
    c.tick -= period;
    if (c.kind === 'fire') {
      /* 묵염(墨炎) 장판: 0.75초당 1뎀 */
      rt.S.zombies.forEach(function (z) {
        if (z.alive && rt.dist(z, c) <= (c.r || 1.5) + z.r) hurtZombie(z, rt.CFG.burnDmg || 1, 'burn', rt.S.lastDash);
      });
      return;
    }
    rt.S.zombies.forEach(function (z) {
      if (!z.alive || rt.dist(z,c) > (c.r || rt.CFG.poisonCloudR || 2) + z.r) return;
      // Staying in one cloud refreshes exposure; different clouds can stack.
      c.exposed ??= new Set();
      if (c.exposed.has(z.id) && z.poison > 0) z.poisonT = rt.CFG.poisonDur;
      else { c.exposed.add(z.id); applyElement(z,'poison',null); }
    });
  });
  if (rt.S.clouds && rt.S.clouds.length) {
    let cw = 0;
    for (let ci = 0; ci < rt.S.clouds.length; ci++) { if (rt.S.clouds[ci].t > 0) rt.S.clouds[cw++] = rt.S.clouds[ci]; }
    rt.S.clouds.length = cw;
  }
  /* 둑운(毒雲) 확산: 구름끼리 만나면 병합 */
  if (rt.S.evo && rt.S.evo.poisonSpread && rt.S.clouds && rt.S.clouds.length > 1) {
    for (let i = 0; i < rt.S.clouds.length; i++) {
      for (let j = i + 1; j < rt.S.clouds.length; j++) {
        const a = rt.S.clouds[i], b = rt.S.clouds[j];
        if (!a || !b) continue;
        if (a.kind === 'fire' || b.kind === 'fire') continue;
        if (rt.dist(a, b) > 1.2) continue;
        a.r = Math.min(rt.CFG.poisonMergeMaxR, Math.max(a.r || 2, b.r || 2) + 0.4);
        a.t = Math.max(a.t, b.t);
        rt.S.clouds.splice(j, 1);
        j--;
      }
    }
  }
  rt.S.zombies.forEach(function (z) {
    if (!z.alive) return;
    if (z.slowT > 0) { z.slowT -= dt; if (z.slowT < 0) z.slowT = 0; if (z.slowT <= 0) z.inkSlow = 0; }
    if (z.stun > 0) { z.stun -= dt; if (z.stun < 0) z.stun = 0; }
    if (z.rimFlash > 0) z.rimFlash = Math.max(0, z.rimFlash - dt);
    if (z.chillIceT > 0) { z.chillIceT = Math.max(0, z.chillIceT - dt); if (z.chillIceT <= 0) z.chilled = false; }
    if (z.frozen > 0) {
      if (z.freezeAt == null) z.freezeAt = rt.S.elapsed;
      z.frozen -= dt;
      if (z.frozen <= 0) {
        z.freezeAt = null;
        z.frozen = 0;
        /* 빙결이 끝나면 잠깐 둔화가 남아 칼을 다시 챙길 시간을 준다. */
        z.slowT = Math.max(z.slowT || 0, 0.9);
      }
    }
    if (z.burn > 0) {
      z.burn -= dt;
      z.burnTick = (z.burnTick || 0) + dt;
      while (z.alive && z.burnTick >= rt.CFG.burnPeriod) {
        z.burnTick -= rt.CFG.burnPeriod;
        hurtZombie(z, rt.elemBurnDmg(), 'burn', rt.S.lastDash);
      }
      if (z.burn <= 0) z.burn = 0;
    }
    if (z.bleed > 0) {
      z.bleedTick = (z.bleedTick || 0) + Math.min(dt, z.bleedT || dt);
      z.bleedT = Math.max(0, (z.bleedT || 0) - dt);
      while (z.alive && z.bleedTick >= 0.75) {
        z.bleedTick -= 0.75;
        hurtZombie(z, Math.max(2, z.bleed * 3), 'bleed', rt.S.lastDash);
        triggerBleedLifestealFx(rt, z.x, z.z, { orbCount: 2, lifesteal: !!(rt.relicOn && rt.relicOn(rt.save, 'blood')) });
      }
      if (z.bleedT <= 0) { z.bleed = 0; z.bleedT = 0; z.bleedTick = 0; }
    }
    if (z.poison > 0) {
      z.poisonTick = (z.poisonTick || 0) + Math.min(dt,z.poisonT);
      z.poisonT -= dt;
        while (z.alive && z.poisonTick + 1e-8 >= rt.CFG.poisonPeriod) {
          z.poisonTick -= rt.CFG.poisonPeriod;
          hurtZombie(z, z.poison * rt.elemPoisonDmg(), 'poison', rt.S.lastDash);
        }
      if (z.poisonT <= 1e-8) { z.poison = 0; z.poisonT = 0; z.poisonTick = 0; }
    }
    tintZombie(z);
  });
}
/* v0.62 lightning-energy-skill-vfx: 스캔 바닥 균열 틈새 발열 글로우 트리거 */
function triggerGroundCrackHeat(x, z, radius, hex) {
  if (!rt.three || !rt.three.inkUniforms || !rt.three.inkUniforms.uCrackHeatAmt) return;
  rt.three.inkUniforms.uCrackHeatPos.value.set(x || 0, 0, z || 0);
  rt.three.inkUniforms.uCrackHeatRadius.value = radius || 3.6;
  rt.three.inkUniforms.uCrackHeatAmt.value = 1.0;
  if (hex != null) rt.three.inkUniforms.uCrackHeatCol.value.setHex(hex);
}

function checkEvolutions(ctx) {
  if (!rt.S) return;
  ctx = ctx || {};
  const has = rt.S.evo || (rt.S.evo = {});
  rt.S.evolved = rt.S.evolved || [];
  const el = rt.S.dashElem;
  function born(key, name) {
    if (has[key]) return;
    has[key] = true;
    rt.S.evolved.push(name);
    rt.codexEvo(key);
    const _eDesc = evoDescOf(key) || '진화 비기 개방';
    rt.toast('✦ 진화: ' + name + ' — ' + _eDesc);
    rt.inkFx.evo(name, rt.FX_COLORS[rt.S.dashElem || 'gold'] || rt.FX_COLORS.gold);
    rt.S.slowT = Math.max(rt.S.slowT || 0, 0.5);
    if (rt.audio) rt.audio.bell(0, 'bolt');
    const _elAcc = { ice: '#7ce8ff', fire: '#ff7042', poison: '#7cf08a' }[rt.S.dashElem] || '#ffd25a';
    triggerAwakeningCutin('비기 각성', name, _eDesc, _elAcc);
  }
  /* 1) 빙결 참격(절대영도): 일섬·얼음 + 경로 폭 Lv2↑ → 착지점 광역 동결·분쇄 */
  const hasIce = el === 'ice' || rt.elemLv('ice') > 0;
  const hasFire = el === 'fire' || rt.elemLv('fire') > 0;
  const hasPoison = el === 'poison' || rt.elemLv('poison') > 0;
  if (hasIce && upLv('width') >= 2) born('frostNova', '빙결 참격(절대영도)');
  /* 2) 업화 연쇄: 일섬·화염 + 일섬 횟수 Lv2↑ → 돌진마다 화염 폭발 장판 */
  if (hasFire && upLv('dash') >= 2) born('fireTrail', '업화 연쇄');
  /* 3) 만독 쇄도: 일섬·독 + 참(斬) 게이지 Lv2↑ → 독폭발 연쇄 + 참 게이지 충전 */
  if (hasPoison && upLv('charge') >= 2) born('poisonSpread', '만독 쇄도');
  /* 4) 빙참: 일섬·얼음 + 참 게이지 Lv2↑ */
  if (hasIce && upLv('charge') >= 2) born('iceCleave', '빙참');
  /* 5) 만종: 방울 공명 Lv1↑(또는 방울 지속 중) + 일섬 횟수 Lv2↑ */
  if ((rt.S.bellT > 0 || ctx.bell || upLv('reson') >= 1) && upLv('dash') >= 2) born('myriadBell', '만종');
  /* v0.31 §5.4 새 진화 5종 */
  if (upLv('ward') >= 3 && (rt.S.ringLv || 0) >= 3) born('manryun', '만륜');
  if (upLv('bolt') >= 3 && hasIce) born('noebing', '뇌빙');
  if (upLv('reson') >= 3 && upLv('dash') >= 2) born('cheonjong', '천종');
  if (upLv('counter') >= 2 && upLv('parry') >= 2) born('gwigeom', '귀검');
  if (rt.elemLv('ice') >= 1 && rt.elemLv('fire') >= 1) born('steam', '증기 폭발');
}
/* 빙결 참격: 착지점이 얼어붙고 부서지는 얼음 파편이 퍼진다. */
function frostLanding(at) {
  if (!rt.S || !at) return;
  const R = 4.2;
  if (rt.three) {
    if (rt.three.lights) rt.three.lights.burst(at.x, 1.4, at.z, { color: 0x78dcff, intensity: 5.8, duration: 0.32, distance: 15 });
    if (rt.three.vfx3d) {
      rt.three.vfx3d.spawnGroundMark(at.x, at.z, { mode: 'frost', radius: R * 0.85, colorHex: 0x78dcff, dur: 2.6 });
      rt.three.vfx3d.spawnShockRing(at.x, at.z, { r0: 0.5, r1: R * 0.92, colorHex: 0x78dcff, coreHex: 0xf4fcff, dur: 0.34 });
      rt.three.vfx3d.spawnDebris(at.x, at.z, 12, { colorHex: 0x9ad8f0, speed: 6.4, scale: 0.95 });
      rt.three.vfx3d.spawnSmokePlume(at.x, at.z, 5, { tint: 'snow', scale: 1.0, speed: 2.2 });
      rt.three.vfx3d.spawnSparks(at.x, at.z, 16, { color: 0xb8f0ff, speed: 7.4 });
    }
    triggerGroundCrackHeat(at.x, at.z, R, 0x78dcff);
  }
  rt.S.zombies.forEach(function (z) {
    if (!z.alive) return;
    if (rt.dist(z, at) > R + z.r) return;
    const _fDur = rt.elemIceDur() * schoolFreezeMul(); if(z.isBoss) { z.chilled=true; z.slowT = Math.max(z.slowT || 0, 3.0 * schoolFreezeMul()); z.frozen = 0; z.chillIceT = 0; } else { z.frozen = Math.max(z.frozen || 0, _fDur); }
    z.burn = 0;
    tintZombie(z);
    hurtZombie(z, 3, 'frost', rt.S.lastDash);
  });
  addShake(0.35);
}
/* 업화 연쇄: 착지할 때마다 불꽃이 터지고 지나온 자리에 장판이 남는다. */
function fireLanding(at) {
  if (!rt.S || !at) return;
  const R = 2.7;
  const nowEl = rt.S.elapsed || 0;
  const heavyVfxOk = (nowEl - (rt.S._lastFireVfxT || -1)) >= 0.16;
  if (heavyVfxOk) {
    rt.S._lastFireVfxT = nowEl;
    if (rt.three) {
      if (rt.three.lights) rt.three.lights.burst(at.x, 1.3, at.z, { color: 0xff6a28, intensity: 4.5, duration: 0.24, distance: 12 });
      if (rt.three.vfx3d) {
        rt.three.vfx3d.spawnImpactBurst(at.x, at.z, { radius: R, colorHex: 0xff6a28, coreHex: 0xffe4a8, crater: true, ring: true, sparkCount: 14, debrisCount: 7, debrisColor: 0x332824, smokeTint: 'soot', smokeCount: 4 });
      }
      triggerGroundCrackHeat(at.x, at.z, R * 1.1, 0xff6a28);
    }
  }
  rt.S.zombies.forEach(function (z) {
    if (!z.alive) return;
    if (rt.dist(z, at) > R + z.r) return;
    hurtZombie(z, rt.CFG.explodeDmg || 3, 'fire-burst', rt.S.lastDash);
    if (z.alive) { z.burn = rt.CFG.burnDur || 3; tintZombie(z); }
  });
  addShake(0.3);
}
/* 만독 쇄도: 독이 오른 적이 쓰러지면 독이 터져 옆으로 옮고 참 게이지가 더 찬다. */
function manpoBurst(z, rec) {
  if (!rt.S || !z) return;
  const stacks = Math.max(1, Math.min(rt.elemPoisonMax(), z.poison || 1));
  const R = 2.8 + stacks * 0.3;
  if (rt.three) {
    if (rt.three.lights) rt.three.lights.burst(z.x, 1.2, z.z, { color: 0x4ea860, intensity: 4.8, duration: 0.28, distance: 12 });
    if (rt.three.vfx3d) {
      rt.three.vfx3d.spawnSmokePlume(z.x, z.z, 7, { tint: 'poison', scale: Math.max(0.85, R * 0.48), speed: 2.2 });
      rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.5, r1: R * 0.95, colorHex: 0x4ea860, coreHex: 0xc2ffbe, dur: 0.34 });
      rt.three.vfx3d.spawnSparks(z.x, z.z, 12, { color: 0x86e092, speed: 6.2 });
    }
    triggerGroundCrackHeat(z.x, z.z, R, 0x4ea860);
  }
  rt.S.zombies.forEach(function (o) {
    if (o === z || !o.alive) return;
    if (rt.dist(o, z) > R + o.r) return;
    hurtZombie(o, 2 + stacks, 'poison-burst', rec);
    if (o.alive) {
      o.poison = Math.min(rt.elemPoisonMax(), (o.poison || 0) + 1);
      o.poisonT = rt.CFG.poisonDur || 4;
      tintZombie(o);
    }
  });
  addCharge(6 + stacks * 2);
  addShake(0.22);
}
/* 사방 한기(寒氣): 얼어붙은 적(혹은 얼음 일섬으로 베어 넘긴 적)이 터지며 사방을 얼린다. */
function frostNovaAt(z, rec) {
  if (!rt.S || !z || !rt.S.evo || !rt.S.evo.frostNova || z.novaDone) return;
  z.novaDone = true;
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnGroundMark(z.x, z.z, { mode: 'frost', radius: 3.0, colorHex: 0x78dcff, dur: 2.4 });
    rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 3.1, colorHex: 0x78dcff, coreHex: 0xf4fcff, dur: 0.30 });
    rt.three.vfx3d.spawnDebris(z.x, z.z, 10, { colorHex: 0x9ad8f0, speed: 6.2 });
    rt.three.vfx3d.spawnSmokePlume(z.x, z.z, 4, { tint: 'snow', scale: 0.9, speed: 2.0 });
  }
  rt.S.zombies.forEach(function (o) {
    if (!o.alive || o === z) return;
    if (rt.dist(o, z) <= 3) {
      hurtZombie(o, 4, 'frost', rec);
      if (o.alive) { o.slowT = Math.max(o.slowT || 0, (rt.CFG.iceSlowDur || 2) * schoolFreezeMul()); if (o.isBoss) { o.chilled = true; o.frozen = 0; o.chillIceT = 0; } else { o.frozen = Math.max(o.frozen || 0, 1.4 * schoolFreezeMul()); } tintZombie(o); }
    }
  });
}

  return {
    groundTrace, blocksBossStatus, applyElement, spreadElement,
    shatterZombie, explodeZombie, tintZombie, tickStatuses, triggerGroundCrackHeat,
    checkEvolutions, frostLanding, fireLanding, manpoBurst, frostNovaAt
  };
}
