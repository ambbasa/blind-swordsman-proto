/* v2/js/modules/yukaSteering.js — v518: Yuka tactical kiting (wall-aware orbit) for ranged bosses & bounded flanking separation for mobs */

let _YUKA = null;
if (typeof document !== 'undefined') {
  import('yuka').then((mod) => { _YUKA = mod; }).catch((err) => { void err; });
}

/* Ranged & mid-range boss combat profiles (bow / caster / twin-fan archetypes) */
const RANGED_BOSS_PROFILES = {
  bloodmoon_archer_midboss: { arch: 'bow',    minR: 6.0, optR: 9.2, maxR: 12.2, style: 'arrow',      quarks: 'arrow',    speed: 12.8, tell: 0.44, dur: 0.88, burst: 1, p2Burst: 3, spread: 0.22, strafe: 1.15 },
  frost_monk_midboss:       { arch: 'caster', minR: 5.2, optR: 8.2, maxR: 11.2, style: 'frostshard', quarks: 'frost',    speed: 10.0, tell: 0.46, dur: 0.90, burst: 1, p2Burst: 3, spread: 0.26, strafe: 0.95 },
  oblivion_oar_midboss:     { arch: 'caster', minR: 5.0, optR: 8.0, maxR: 11.0, style: 'soul',       quarks: 'foxfire',  speed: 9.4,  tell: 0.46, dur: 0.90, burst: 1, p2Burst: 2, spread: 0.24, strafe: 0.90 },
  dungeon_archive:          { arch: 'caster', minR: 5.4, optR: 8.4, maxR: 11.2, style: 'talisman',   quarks: 'talisman', speed: 9.8,  tell: 0.44, dur: 0.88, burst: 2, p2Burst: 3, spread: 0.25, strafe: 0.95 },
  dungeon_trial_frost:      { arch: 'caster', minR: 5.4, optR: 8.5, maxR: 11.5, style: 'frostshard', quarks: 'frost',    speed: 10.4, tell: 0.44, dur: 0.88, burst: 2, p2Burst: 3, spread: 0.24, strafe: 1.00 },
  gumiho_boss:              { arch: 'fan',    minR: 4.8, optR: 7.4, maxR: 10.4, style: 'foxorb',     quarks: 'foxfire',  speed: 9.8,  tell: 0.42, dur: 0.86, burst: 2, p2Burst: 3, spread: 0.28, strafe: 1.25 },
  dungeon_trial_flame:      { arch: 'fan',    minR: 4.8, optR: 7.4, maxR: 10.4, style: 'fanblade',   quarks: 'flame',    speed: 10.2, tell: 0.42, dur: 0.86, burst: 2, p2Burst: 3, spread: 0.28, strafe: 1.20 }
};
/* Alias so Act 2 boss ('boss_act2') always resolves to gumiho_boss before glbKey hydration */
RANGED_BOSS_PROFILES.boss_act2 = RANGED_BOSS_PROFILES.gumiho_boss;

export function getBossRangedProfile(boss) {
  if (!boss) return null;
  const k = boss.glbKey || boss.bossGlbKey || boss.species || boss.kind || '';
  return RANGED_BOSS_PROFILES[k] || null;
}

function ensureBossVehicle(boss, prof) {
  if (boss._yukaVeh) return boss._yukaVeh;
  if (!_YUKA) return null;
  const v = new _YUKA.Vehicle();
  v.maxSpeed = (boss.spd || 2.8) * 1.15;
  v.maxForce = 14.0;
  v.position.set(boss.x || 0, 0, boss.z || 0);
  const arrive = new _YUKA.ArriveBehavior(new _YUKA.Vector3(0, 0, 0), 1.8, 0.3);
  arrive.weight = 1.0;
  const flee = new _YUKA.FleeBehavior(new _YUKA.Vector3(0, 0, 0), prof.minR);
  flee.weight = 1.65;
  v.steering.add(arrive);
  v.steering.add(flee);
  boss._yukaVeh = v;
  boss._yukaArrive = arrive;
  boss._yukaFlee = flee;
  return v;
}

/**
 * Steps a ranged boss using Yuka Arrive + Flee + wall-aware perpendicular strafe orbit
 * so bow/caster/fan bosses hold their optimal range and circle inward instead of pinning to walls.
 */
export function stepBossKite(boss, hero, dt, clipBound) {
  const prof = getBossRangedProfile(boss);
  if (!prof || !hero || !(dt > 0) || (boss.stun || 0) > 0) return false;

  if (boss._yukaStrafeDir == null) {
    boss._yukaStrafeDir = (Math.random() < 0.5 ? 1 : -1);
    boss._yukaStrafeT = 1.8 + Math.random() * 1.4;
  }
  boss._yukaStrafeT -= dt;
  if (boss._yukaStrafeT <= 0) {
    boss._yukaStrafeDir = -(boss._yukaStrafeDir || 1);
    boss._yukaStrafeT = 1.8 + Math.random() * 1.6;
  }

  const dx = boss.x - hero.x;
  const dz = boss.z - hero.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;
  let tx = -nz * boss._yukaStrafeDir;
  let tz = nx * boss._yukaStrafeDir;
  let targetX = hero.x + nx * prof.optR + tx * prof.strafe * 2.2;
  let targetZ = hero.z + nz * prof.optR + tz * prof.strafe * 2.2;

  /* Wall-aware bounce: if ideal kite target falls outside arena, reverse strafe & curve inward toward center */
  if (clipBound) {
    const chk = clipBound({ x: targetX, z: targetZ });
    if (Math.hypot(chk.x - targetX, chk.z - targetZ) > 0.65) {
      boss._yukaStrafeDir = -(boss._yukaStrafeDir || 1);
      boss._yukaStrafeT = 1.6;
      tx = -tx;
      tz = -tz;
      targetX = chk.x * 0.72 + tx * prof.strafe * 2.0;
      targetZ = chk.z * 0.72 + tz * prof.strafe * 2.0;
    }
  }

  const stepDt = Math.min(0.05, dt);
  const spd = Math.max(2.4, (boss.spd || 2.8) * 1.18);

  const v = ensureBossVehicle(boss, prof);
  let nextPos;
  if (v) {
    v.position.set(boss.x, 0, boss.z);
    v.maxSpeed = spd;
    boss._yukaArrive.target.set(targetX, 0, targetZ);
    boss._yukaFlee.target.set(hero.x, 0, hero.z);
    boss._yukaFlee.panicDistance = prof.minR;
    v.update(stepDt);
    nextPos = { x: v.position.x, z: v.position.z };
  } else {
    const gx = targetX - boss.x;
    const gz = targetZ - boss.z;
    const gd = Math.hypot(gx, gz) || 1;
    const mv = Math.min(gd, spd * stepDt);
    nextPos = { x: boss.x + (gx / gd) * mv, z: boss.z + (gz / gd) * mv };
  }

  const clipped = clipBound ? clipBound(nextPos) : nextPos;
  boss.x = clipped.x;
  boss.z = clipped.z;
  boss.facing = Math.atan2(hero.z - boss.z, hero.x - boss.x);
  return true;
}

/**
 * Bounded flanking separation for non-boss mobs so enemies fan out into an
 * encirclement ring around the hero without overlapping or drifting past arena bounds.
 */
export function applyMobFlankSteering(enemies, dt, hero, clipBound) {
  if (!enemies || enemies.length < 2 || !(dt > 0)) return;
  const n = enemies.length;
  const stepDt = Math.min(0.05, dt);
  const push = stepDt * 2.5;
  const flankPush = stepDt * 0.95;
  for (let i = 0; i < n; i++) {
    const a = enemies[i];
    if (!a || a.dead || a.isBoss) continue;
    let sx = 0, sz = 0;
    const minSep = (a.r || 0.7) * 2.15;
    const minSep2 = minSep * minSep;
    let crowded = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b = enemies[j];
      if (!b || b.dead) continue;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 1e-4 && d2 < minSep2) {
        const d = Math.sqrt(d2);
        const w = (minSep - d) / minSep;
        sx += (dx / d) * w;
        sz += (dz / d) * w;
        crowded++;
      }
    }
    if (crowded > 0 && hero) {
      const hdx = a.x - hero.x;
      const hdz = a.z - hero.z;
      const hd = Math.hypot(hdx, hdz) || 1;
      if (hd < 3.8) {
        const sign = (i & 1) ? 1 : -1;
        sx += (-hdz / hd) * sign * (flankPush / Math.max(1e-4, push));
        sz += (hdx / hd) * sign * (flankPush / Math.max(1e-4, push));
      }
    }
    if (sx !== 0 || sz !== 0) {
      let nx = a.x + sx * push;
      let nz = a.z + sz * push;
      if (clipBound) {
        const c = clipBound({ x: nx, z: nz });
        nx = c.x;
        nz = c.z;
      }
      a.x = nx;
      a.z = nz;
    }
  }
}
