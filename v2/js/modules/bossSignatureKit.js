/* v2/js/modules/bossSignatureKit.js
 * 심안: 묵검 — 중간보스 12종 & 일일 비경 보스 8종 시그니처 스킬/기믹 8종 아키타입 실행 엔진
 */
import { clamp01 } from './mathUtil.js?v=v628';
import { BOSS_SIGNATURE_SPECS } from './bossSignatureData.js?v=v628';
import { markSignatureSoul, signatureSoulEnded } from './bossSoulslikeA.js?v=v628';

export const SIGNATURE_PAT_COST = Object.freeze(
  Object.fromEntries(Object.entries(BOSS_SIGNATURE_SPECS).map(([k, v]) => [k, [v.dur, 0]]))
);

export const SIGNATURE_PAT_CUE = Object.freeze(
  Object.fromEntries(Object.entries(BOSS_SIGNATURE_SPECS).map(([k, v]) => [k, v.cue]))
);

export function isSignatureSkillId(id) {
  return !!BOSS_SIGNATURE_SPECS[id];
}

export function buildSignatureBanner(z) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg) return null;
  const spec = BOSS_SIGNATURE_SPECS[z.dg.id];
  if (!spec) return null;
  const g = z.dg;
  const dur = Math.max(0.1, g.dur || spec.dur);
  const t = z.stateT || 0;
  const open = !!g.sweetOpen;
  const mode = spec.kind === 'spirit_break' || spec.kind === 'vortex_pull' ? 'break'
    : (spec.kind === 'parry_duel' || spec.kind === 'ambush_strike' ? 'parry' : 'dodge');
  let hint = spec.hint;
  if (g.needBreaks > 0) hint = '일섬으로 보스를 ' + g.needBreaks + '회 베어 파쇄! (' + Math.min(g.needBreaks, g.breaks || 0) + '/' + g.needBreaks + ')';
  else if (g.needKills > 0) hint = spec.hint + ' (' + Math.min(g.needKills, g.kills || 0) + '/' + g.needKills + ')';
  else if (open) hint = '지금 탭 패링·일섬 파훼!';
  return {
    mode: open ? 'parry' : mode,
    name: spec.name,
    hint,
    wowAlert: open ? spec.alert : spec.name,
    stateKey: 'sig_' + g.id + '_' + (open ? 'open' : (g.step || 0)),
    f: clamp01(t / dur),
    rem: Math.max(0, dur - t),
    sweetStart: spec.sweetAt ? clamp01(spec.sweetAt / dur) : 0,
    sweetOpen: open
  };
}

function setOpacity(z, op) {
  if (!z || !z.obj) return;
  z.obj.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < mats.length; i++) {
      mats[i].transparent = op < 0.99;
      mats[i].opacity = op;
    }
  });
}

const SIG_PROP_FORMS = Object.freeze({
  ash_brazier_gimmick: 'brazier',
  bamboo_wailing_culm: 'culm',
  frost_censer_gimmick: 'censer',
  treant_soul_knots: 'knot',
  blood_altar_ward: 'crystal',
  ferry_maelstrom_toll: 'stake',
  oblivion_memory_lantern: 'lantern',
  obsidian_chain_bulwark: 'stake'
});

function makeSigPropObj(rt, form, colorHex) {
  const T = rt.THREE;
  const g = new T.Group();
  const stone = new T.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.88, metalness: 0.18 });
  const glow = new T.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 1.6, roughness: 0.4 });
  const add = function (geo, mat, y, sx) {
    const m = new T.Mesh(geo, mat);
    m.position.y = y;
    if (sx) m.scale.set(sx[0], sx[1], sx[2]);
    g.add(m);
  };
  if (form === 'brazier' || form === 'censer') {
    add(new T.CylinderGeometry(0.16, 0.26, 0.9, 8), stone, 0.45);
    add(new T.CylinderGeometry(0.62, 0.40, 0.42, 12), stone, 1.08);
    add(new T.SphereGeometry(form === 'censer' ? 0.30 : 0.36, 10, 8), glow, 1.42);
  } else if (form === 'crystal') {
    add(new T.CylinderGeometry(0.42, 0.52, 0.3, 8), stone, 0.15);
    add(new T.OctahedronGeometry(0.52, 0), glow, 1.05, [1, 1.9, 1]);
  } else if (form === 'lantern') {
    add(new T.CylinderGeometry(0.06, 0.08, 1.6, 6), stone, 0.8);
    add(new T.BoxGeometry(0.56, 0.7, 0.56), glow, 1.85);
  } else if (form === 'culm' || form === 'knot') {
    add(new T.CylinderGeometry(0.20, 0.26, 2.2, 8), stone, 1.1);
    add(new T.SphereGeometry(0.34, 8, 6), glow, 1.5);
  } else {
    add(new T.CylinderGeometry(0.18, 0.24, 2.3, 6), stone, 1.15);
    add(new T.TorusGeometry(0.30, 0.06, 6, 12), glow, 1.7);
  }
  return g;
}

function spawnSpirits(rt, z, helpers, tag, count, radius) {
  if (!rt.S || !rt.S.zombies) return 0;
  let made = 0;
  const spec = BOSS_SIGNATURE_SPECS[z.dg.id] || {};
  const baseA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  for (let i = 0; i < count; i++) {
    const a = baseA + (i * Math.PI * 2) / count + 0.52;
    const cl = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * radius, z: z.z + Math.sin(a) * radius })
      : { x: z.x + Math.cos(a) * radius, z: z.z + Math.sin(a) * radius };
    const p = {
      id: ++rt.S._id, kind: 'zombie', type: 'sigProp', x: cl.x, z: cl.z, r: 0.75, alive: true, hp: 1,
      isPillar: true, isSigProp: true, sigTag: tag, sigBoss: z, sigRt: rt,
      frozen: 0, burn: 0, poison: 0, stun: 0, marked: false
    };
    if (rt.three && rt.THREE) {
      p.obj = makeSigPropObj(rt, SIG_PROP_FORMS[z.dg.id] || 'stake', spec.colorHex || 0xffc856);
      rt.three.scene.add(p.obj);
      if (rt.placeGroup) rt.placeGroup(p.obj, p.x, p.z);
    }
    rt.S.zombies.push(p);
    made++;
  }
  return made;
}

function countSpirits(rt, tag) {
  const list = (rt.S && rt.S.zombies) || [];
  let n = 0;
  for (let i = 0; i < list.length; i++) if (list[i].alive && list[i].isSigProp && list[i].sigTag === tag) n++;
  return n;
}

function clearSigProps(rt, tag) {
  const list = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p && p.isSigProp && p.alive && (!tag || p.sigTag === tag)) {
      p.alive = false;
      if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj);
    }
  }
}

export function breakSigProp(p) {
  if (!p || !p.alive || !p.isSigProp) return false;
  p.alive = false;
  if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj);
  const rt = p.sigRt;
  if (rt && rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(p.x, p.z, { radius: 1.8, colorHex: 0xffc856, debrisCount: 8, smokeTint: 'soot', smokeCount: 3, sparkCount: 10 });
  if (rt && rt.audio && rt.audio.hit) rt.audio.hit(true, 0, 'stone');
  return true;
}

function fireVolleyWave(z, helpers, spec, aimA, waveIdx) {
  if (!helpers.spawnShot) return;
  const n = spec.shots || 8;
  const spd = spec.speed || 5.8;
  const off = waveIdx % 2 === 1 ? (Math.PI / n) : 0;
  for (let i = 0; i < n; i++) {
    const a = aimA + off + (i * Math.PI * 2) / n;
    helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed: spd, gold: i % 3 === 0 });
  }
}

export function startSignatureSkill(rt, z, id, helpers) {
  const spec = BOSS_SIGNATURE_SPECS[id];
  if (!spec) return false;
  const mul = Math.min(1.35, Math.max(0.85, z.teleMul || 1));
  const dur = spec.dur * mul;
  const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  z.state = 'dungeonGimmick';
  z.stateT = 0;
  z.dg = {
    id, dur, isSig: true,
    sweetAt: (spec.sweetAt || 0) * mul,
    sweetOpen: false, step: 0, done: false,
    tag: null, spawned: 0, needKills: 0, kills: 0, needBreaks: 0, breaks: 0,
    aimA, dashCount: 0, pulseCount: 0, waveCount: 0,
    lastBurstT: 0, ambushMoved: false
  };
  if (helpers.bossCue) helpers.bossCue(z, spec.cue, id);
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 1.9, z.z, { color: spec.colorHex, intensity: 5.2, duration: 0.65 });
  }
  markSignatureSoul(z, rt.S);
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 4.8, r1: 0.9, accentHex: spec.colorHex, dur: Math.min(2.0, dur * 0.65) });
    rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.2, colorHex: spec.colorHex, dur: 0.50 });
  }

  if (spec.kind === 'spirit_break' || spec.kind === 'vortex_pull') {
    z.dg.tag = 'sig_' + id;
    const made = spawnSpirits(rt, z, helpers, z.dg.tag, spec.spawn || 2, 4.4);
    if (made > 0) {
      z.dg.spawned = made;
      z.dg.needKills = Math.min(made, spec.need || 2);
    } else {
      z.dg.needBreaks = spec.need || 2;
    }
  } else if (spec.kind === 'ambush_strike') {
    setOpacity(z, 0.22);
    if (rt.bossFx && rt.bossFx.triggerSmokeBurst) rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
  } else if (spec.kind === 'radial_volley') {
    z.dg.waveCount = 1;
    fireVolleyWave(z, helpers, spec, aimA, 0);
  }
  return true;
}

export function breakSignatureSkill(rt, z, helpers, reason) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg || z.dg.done) return false;
  const spec = BOSS_SIGNATURE_SPECS[z.dg.id];
  if (!spec) return false;
  const g = z.dg;
  g.done = true;
  setOpacity(z, 1.0);
  if (g.tag) clearSigProps(rt, g.tag);

  const bonusDmg = Math.max(90, Math.round((z.maxHp || 2000) * (spec.vulnPct || 0.055)));
  z.hp = Math.max(1, (z.hp || 1) - bonusDmg);
  if (helpers.bossPoise) helpers.bossPoise(z, spec.poiseHit || 2.2);
  if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '-' + bonusDmg, 'crit');
  if (rt.showJudge) rt.showJudge(reason || (spec.name + ' 파훼!'));
  if (spec.chargeAdd && rt.S) rt.S.charge = Math.min(100, (rt.S.charge || 0) + spec.chargeAdd);
  if (spec.comboAdd && rt.S) rt.S.combo = Math.min(99, (rt.S.combo || 0) + spec.comboAdd);

  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 4.6, colorHex: spec.colorHex, ring: true, ringDur: 0.56, sparkCount: 18, debrisCount: 10, smokeTint: 'soot', smokeCount: 5 });
  }
  if (rt.audio && rt.audio.gong) rt.audio.gong();
  z.dg = null;
  z.state = 'stun';
  z.stateT = 0;
  z.stunT = 1.55;
  return true;
}

function stepSignatureAction(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  if (spec.kind === 'dash_combo') {
    const total = spec.dashes || 2;
    const interval = (g.sweetAt > 0 ? g.sweetAt : g.dur * 0.85) / (total + 0.4);
    if (g.dashCount < total && t >= interval * (g.dashCount + 0.7)) {
      g.dashCount++;
      g.step = g.dashCount;
      const a = Math.atan2(hero.z - z.z, hero.x - z.x) + (g.dashCount % 2 === 0 ? 0.18 : -0.18);
      const _fx0 = { x: z.x, z: z.z };
      const cl = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * (spec.stepDist || 4.3), z: z.z + Math.sin(a) * (spec.stepDist || 4.3) })
        : { x: z.x + Math.cos(a) * 4.3, z: z.z + Math.sin(a) * 4.3 };
      z.x = cl.x; z.z = cl.z;
      if (rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
      const v3 = rt.three && rt.three.vfx3d;
      if (v3) {
        const col = spec.colorHex;
        v3.spawnSlashRibbon(_fx0, { x: z.x, z: z.z }, {
          isBoss: true, width: 1.1, height: 1.0, bowMul: 0.02, straight: true,
          colorHex: col, coreHex: 0xffffff, dur: 0.28,
        });
        if (v3.spawnBossAfterimage) v3.spawnBossAfterimage(_fx0, { x: z.x, z: z.z }, z.obj, { count: 3, dur: 0.22, tintHex: col });
        v3.spawnImpactBurst(z.x, z.z, {
          radius: 2.4, colorHex: col, coreHex: 0xffffff,
          ring: true, ringDur: 0.32, sparkCount: 12, debrisCount: 5, smokeCount: 3,
          smokeTint: 'dust', markMode: 'crater', markDur: 1.2,
        });
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.4, z.z, { color: col, intensity: 5.5, duration: 0.22, distance: 12 });
      }
      if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < 2.2 && helpers.heroHurt) helpers.heroHurt(1, spec.name + '에 피격되었습니다');
    }
  } else if (spec.kind === 'zone_slam') {
    const pulses = spec.pulses || 2;
    const stepT = g.dur / (pulses + 0.5);
    if (!g._zoneTeleShown) {
      g._zoneTeleShown = true;
      if (rt.spawnHazard) rt.spawnHazard(z.x, z.z, spec.hitR || 4.3, stepT * 0.8);
    }
    if (g.pulseCount < pulses && t >= stepT * (g.pulseCount + 0.8)) {
      g.pulseCount++;
      g.step = g.pulseCount;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: spec.hitR || 4.3, colorHex: spec.colorHex, dur: 0.45 });
      if (rt.audio && rt.audio.drum) rt.audio.drum();
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < (spec.hitR || 4.3) && helpers.heroHurt) {
        helpers.heroHurt(1, spec.name + ' 충격파에 피격되었습니다');
      }
    }
  } else if (spec.kind === 'radial_volley' && (spec.waves || 1) > g.waveCount && t >= g.dur * 0.52) {
    g.waveCount++;
    g.step = g.waveCount;
    fireVolleyWave(z, helpers, spec, Math.atan2(hero.z - z.z, hero.x - z.x), g.waveCount - 1);
    if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  } else if (spec.kind === 'ambush_strike' && !g.ambushMoved && t >= (spec.moveAt || 1.0)) {
    g.ambushMoved = true;
    g.step = 1;
    const behindA = Math.atan2(z.z - hero.z, z.x - hero.x) + Math.PI;
    const cl = rt.clipBound ? rt.clipBound({ x: hero.x + Math.cos(behindA) * 2.7, z: hero.z + Math.sin(behindA) * 2.7 }) : { x: hero.x, z: hero.z };
    z.x = cl.x; z.z = cl.z;
    if (rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
    setOpacity(z, 1.0);
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  } else if (spec.kind === 'vortex_pull') {
    const dx = z.x - hero.x, dz = z.z - hero.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 1.8 && d < 10.5) {
      const pull = (spec.pullSpd || 2.6) * dt;
      const cl = rt.clipBound ? rt.clipBound({ x: hero.x + (dx / d) * pull, z: hero.z + (dz / d) * pull }) : { x: hero.x, z: hero.z };
      hero.x = cl.x; hero.z = cl.z;
    }
  }
}

export function stepSignatureSkill(rt, z, dt, helpers) {
  const g = z.dg;
  const spec = g && BOSS_SIGNATURE_SPECS[g.id];
  if (!g || !spec) { z.state = 'walk'; z.stateT = 0; return true; }
  const hero = rt.S.hero;
  const t = z.stateT || 0;

  if (rt.art && rt.art.tickChar && z.obj) {
    const anim = (spec.kind === 'dash_combo' && !g.sweetOpen) ? 'boss:charge' : 'boss:cast';
    rt.art.tickChar(z.obj, 'boss', anim, dt, hero.x - z.x, hero.z - z.z);
  }
  if (g.tag && g.spawned > 0 && g.needKills > 0) {
    g.kills = Math.max(g.kills, g.spawned - countSpirits(rt, g.tag));
    if (g.kills >= g.needKills) return breakSignatureSkill(rt, z, helpers, spec.name + ' 파훼!');
    if (t - g.lastBurstT >= 0.95) {
      g.lastBurstT = t;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 3.6 + t * 0.35, colorHex: spec.colorHex, dur: 0.32 });
    }
  }
  stepSignatureAction(rt, z, g, spec, dt, t, helpers);

  if (g.sweetAt > 0 && t >= g.sweetAt && !g.sweetOpen) {
    g.sweetOpen = true;
    g.step = 2;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.6, colorHex: 0xffe076, dur: 0.45 });
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }
  if (t >= g.dur) {
    setOpacity(z, 1.0);
    if (g.tag) clearSigProps(rt, g.tag);
    const dist = Math.hypot(hero.x - z.x, hero.z - z.z);
    if (spec.kind === 'cone_sweep') {
      const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(hero.z - z.z, hero.x - z.x) - g.aimA), Math.cos(Math.atan2(hero.z - z.z, hero.x - z.x) - g.aimA)));
      if (diff < Math.PI / 3 && dist < (spec.range || 7.0) && helpers.heroHurt) helpers.heroHurt(1, spec.name + '에 피격되었습니다');
    } else if (spec.kind !== 'radial_volley' && spec.kind !== 'zone_slam' && dist < 4.2 && helpers.heroHurt) {
      helpers.heroHurt(1, spec.name + ' 폭발에 피격되었습니다');
    }
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 3.2, colorHex: spec.colorHex, ring: true, sparkCount: 14, debrisCount: 6, smokeTint: 'soot', smokeCount: 4 });
    if (rt.audio && rt.audio.drum) rt.audio.drum();
    z.dg = null;
    if (!signatureSoulEnded(z, rt.S)) { z.state = 'walk'; z.stateT = 0; }
  }
  return true;
}
