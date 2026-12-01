/* 60fps (dt = 1/60s) deterministic headless gameplay & balance audit across all 16 stages */
import { STAGES, ACT_NAMES } from '../v2/js/modules/stages.js';
import { CFG } from '../v2/js/modules/gameConfig.js';
import { rollRunMissions, evalRunMissions } from '../v2/js/modules/runMissions.js';
import { PAT_CODE } from '../v2/js/modules/bossCatalog.js';
import { actCoinMul } from '../v2/js/modules/economy.js';
import fs from 'fs';
import vm from 'vm';

// Load gestures.js (UMD/IIFE attaches to globalThis.Gestures or window.Gestures)
const gCode = fs.readFileSync(new URL('../v2/js/gestures.js', import.meta.url), 'utf8');
const gCtx = { window: {}, Math, console };
vm.runInNewContext(gCode, gCtx);
const G = gCtx.window.GPGestures;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function xpNeed(lv) {
  const n = Math.max(1, lv | 0) - 1;
  return Math.round(4 + 4 * n + 0.6 * n * n);
}

/* ---------- 1. 60fps Tick-by-Tick Combat Simulator (dt = 1/60s) ---------- */
function simulateStage60fps(stage, profile, seed) {
  const rand = rng(seed);
  const dt = 1 / 60;
  const maxHp = profile.maxHp;
  let hp = maxHp;
  let elapsed = 0;
  let timeLeft = stage.time || 90;
  let spawnAcc = 0;
  let waveIdx = 0;
  let zombies = [];
  let kills = 0, hits = 0, xp = 0, level = 1, charge = 0;
  let firstLvT = null, firstChargeT = null, cleaveCount = 0;
  let maxAlive = 0, peakCrowdT = 0;
  let slashCd = 0, iframe = 0, bossSpawned = false, bossAlive = false, bossHp = 0, bossDeadT = null;
  let dead = false, deathT = null, deathCause = null;

  const waves = (stage.waves || []).slice().sort((a, b) => a.t - b.t);
  const mixList = stage.mix || [[0, { imp: 1 }]];
  const spCfg = stage.spawn || { ms: 900, max: 28, earlyMax: 9, earlyMinMs: 1300 };

  function pickType(t) {
    let cur = mixList[0][1];
    for (const [mt, m] of mixList) if (t >= mt) cur = m;
    const entries = Object.entries(cur);
    let r = rand(), acc = 0;
    for (const [k, w] of entries) { acc += w; if (r <= acc) return k; }
    return entries[0][0];
  }

  function spawnOne(type, distMin, distMax) {
    const zt = CFG.zombieTypes[type] || CFG.zombieTypes.imp;
    const ang = rand() * Math.PI * 2;
    const dist = distMin + rand() * (distMax - distMin);
    zombies.push({
      type,
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      hp: zt.hp || 1,
      armor: zt.armor || 0,
      spd: zt.spd || 2.1,
      r: zt.r || 0.55,
      dmg: zt.dmg || 1,
      xp: zt.xp || 1
    });
  }

  // Opening spawns
  const op = stage.opening || { n: 5, ring: [0.45, 0.72] };
  for (let i = 0; i < (op.n || 5); i++) spawnOne('imp', 5.5, 9.0);

  const totalTicks = Math.ceil((stage.time || 90) * 60) + 1800; // up to +30s overtime for boss finish
  for (let tick = 0; tick < totalTicks; tick++) {
    elapsed += dt;
    timeLeft = Math.max(0, timeLeft - dt);
    if (iframe > 0) iframe = Math.max(0, iframe - dt);
    if (slashCd > 0) slashCd = Math.max(0, slashCd - dt);

    // Boss spawn
    if (!bossSpawned && elapsed >= (stage.bossAt || 55)) {
      bossSpawned = true;
      bossAlive = true;
      bossHp = (stage.bossShapes || 3) * (stage.id <= 4 ? 12 : stage.id <= 8 ? 18 : stage.id <= 12 ? 25 : 34);
    }

    // Waves
    while (waveIdx < waves.length && elapsed >= waves[waveIdx].t) {
      const w = waves[waveIdx++];
      const hardCap = Math.min(34, Math.max((spCfg.max || 26) + 4, 24)); const n = Math.min(w.n || 12, Math.max(6, hardCap - zombies.length));
      const entries = Object.entries(w.mix || { imp: 1 });
      for (let i = 0; i < n; i++) {
        let r = rand(), acc = 0, ty = entries[0][0];
        for (const [k, wt] of entries) { acc += wt; if (r <= acc) { ty = k; break; } }
        spawnOne(ty, (w.r && w.r[0]) || 9, (w.r && w.r[1]) || 12);
      }
    }

    // Continuous spawn
    const isEarly = elapsed < 22;
    const cap = isEarly ? (spCfg.earlyMax || 9) : (spCfg.max || 28);
    const interval = (isEarly ? Math.max(spCfg.ms || 900, spCfg.earlyMinMs || 1300) : (spCfg.ms || 900)) / 1000;
    spawnAcc += dt;
    if (spawnAcc >= interval && zombies.length < cap) {
      spawnAcc -= interval;
      spawnOne(pickType(elapsed), 9.5, 13.5);
    }

    // Player action (slash / parry / cleave)
    if (slashCd <= 0 && (zombies.length > 0 || bossAlive)) {
      slashCd = profile.slashInterval;
      if (charge >= (CFG.cleaveCharge || 100) && rand() < profile.cleaveUseRate) {
        // Cast O cleave!
        charge = 0;
        cleaveCount++;
        const killed = zombies.filter(z => Math.hypot(z.x, z.z) <= 12);
        zombies = zombies.filter(z => Math.hypot(z.x, z.z) > 12);
        for (const z of killed) {
          kills++;
          const st1Mul = stage.id === 1 ? 1.5 : 1.0;
          xp += (CFG.xpPerKill || 1) * z.xp * (CFG.xpScale || 0.2) * st1Mul;
        }
        if (bossAlive) bossHp -= profile.dmg * 3;
      } else if (rand() < profile.strokeAccuracy) {
        // Normal dash slash hits 1..pierce nearest enemies
        zombies.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
        const hitN = Math.min(zombies.length, profile.avgPierce);
        let dmg = profile.dmg * (1 + (level - 1) * 0.14);
        for (let i = 0; i < hitN; i++) {
          const z = zombies[i];
          if (z.armor > 0) z.armor--;
          else z.hp -= dmg;
        }
        const survivors = [];
        for (const z of zombies) {
          if (z.hp <= 0) {
            kills++;
            const st1Mul = stage.id === 1 ? 1.5 : 1.0;
            xp += (CFG.xpPerKill || 1) * z.xp * (CFG.xpScale || 0.2) * st1Mul;
            charge = Math.min(100, charge + (CFG.cleaveGainKill || 7));
          } else {
            survivors.push(z);
          }
        }
        zombies = survivors;
        if (bossAlive && hitN === 0) bossHp -= dmg * 1.2;
        else if (bossAlive && rand() < 0.45) bossHp -= dmg;
      }
      // Level up check
      while (xp >= xpNeed(level)) {
        xp -= xpNeed(level);
        level++;
        if (firstLvT === null) firstLvT = +elapsed.toFixed(1);
      }
      if (charge >= 100 && firstChargeT === null) firstChargeT = +elapsed.toFixed(1);
      if (bossAlive && bossHp <= 0) {
        bossAlive = false;
        bossDeadT = +elapsed.toFixed(1);
      }
    }

    // Move zombies toward hero (0,0) & check contact damage
    for (const z of zombies) {
      const d = Math.hypot(z.x, z.z) || 0.001;
      z.x -= (z.x / d) * z.spd * dt;
      z.z -= (z.z / d) * z.spd * dt;
      if (d < z.r + 0.55) {
        // Player may parry or dodge
        if (rand() < profile.parryAvoidRate) {
          z.x = (z.x / d) * 2.8; z.z = (z.z / d) * 2.8;
          charge = Math.min(100, charge + 6);
        } else if (iframe <= 0) {
          hp -= z.dmg;
          hits++;
          iframe = (CFG.iframeMs || 900) / 1000;
          z.x = (z.x / d) * 1.8; z.z = (z.z / d) * 1.8;
          if (hp <= 0) {
            dead = true; deathT = +elapsed.toFixed(1); deathCause = z.type;
            break;
          }
        }
      }
    }
    if (dead) break;

    // Boss periodic telegraph attack damage if player fails dodge
    if (bossAlive && tick % Math.round(60 * Math.max(2.2, (stage.boss && stage.boss.telegraph ? stage.boss.telegraph * 2.6 : 3.2))) === 0) {
      if (rand() > profile.bossDodgeRate && iframe <= 0) {
        hp -= (CFG.bossDmg || 2);
        hits++;
        iframe = (CFG.iframeMs || 900) / 1000;
        if (hp <= 0) {
          dead = true; deathT = +elapsed.toFixed(1); deathCause = 'boss';
          break;
        }
      }
    }

    if (zombies.length > maxAlive) { maxAlive = zombies.length; peakCrowdT = +elapsed.toFixed(1); }
    if (timeLeft <= 0 && !bossAlive) break;
    if (timeLeft <= 0 && bossAlive && elapsed > (stage.time || 90) + 0.1) {
      // Timeout with boss still alive = fail!
      dead = true; deathT = +elapsed.toFixed(1); deathCause = 'timeout_boss_alive';
      break;
    }
  }

  return {
    win: !dead && !bossAlive,
    deathT, deathCause, kills, hits, level, firstLvT, firstChargeT, cleaveCount, maxAlive, peakCrowdT, bossDeadT
  };
}

const PROFILES = {
  newbie: { name: '신규 유저', maxHp: 6, dmg: 1.0, slashInterval: 1.15, strokeAccuracy: 0.72, avgPierce: 1.4, parryAvoidRate: 0.25, bossDodgeRate: 0.55, cleaveUseRate: 0.45 },
  normal: { name: '일반 유저', maxHp: 8, dmg: 1.35, slashInterval: 0.82, strokeAccuracy: 0.88, avgPierce: 2.1, parryAvoidRate: 0.55, bossDodgeRate: 0.78, cleaveUseRate: 0.80 },
  veteran:{ name: '숙련 유저', maxHp: 11, dmg: 1.85, slashInterval: 0.62, strokeAccuracy: 0.95, avgPierce: 2.8, parryAvoidRate: 0.78, bossDodgeRate: 0.92, cleaveUseRate: 0.95 }
};

console.log("=== [1] 60FPS FIXED-TIMESTEP SIMULATION (16 STAGES x 20 RUNS EACH) ===");
console.log("Stg | Name             | NewbieWin | NormWin | VetWin | 1stLv(s) | 1stO(s) | PeakMob | TopDeath");
for (const st of STAGES) {
  const res = {};
  for (const [pk, prof] of Object.entries(PROFILES)) {
    const runs = [];
    for (let i = 0; i < 20; i++) runs.push(simulateStage60fps(st, prof, st.id * 1000 + i * 37));
    res[pk] = runs;
  }
  const winPct = arr => Math.round(arr.filter(x => x.win).length / arr.length * 100);
  const avg = (arr, fn) => {
    const v = arr.map(fn).filter(x => x != null);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '-';
  };
  const causes = {};
  res.normal.filter(x => !x.win).forEach(x => { causes[x.deathCause] = (causes[x.deathCause] || 0) + 1; });
  const topCause = Object.entries(causes).sort((a, b) => b[1] - a[1])[0]?.[0] || 'none';
  console.log(
    `${String(st.id).padStart(3)} | ${st.name.padEnd(14)} | ` +
    `${String(winPct(res.newbie) + '%').padStart(9)} | ` +
    `${String(winPct(res.normal) + '%').padStart(7)} | ` +
    `${String(winPct(res.veteran) + '%').padStart(6)} | ` +
    `${String(avg(res.newbie, x => x.firstLvT)).padStart(8)} | ` +
    `${String(avg(res.newbie, x => x.firstChargeT)).padStart(7)} | ` +
    `${String(avg(res.normal, x => x.maxAlive)).padStart(7)} | ${topCause}`
  );
}

/* ---------- 2. Gesture Recognition Stress Test (100 noisy strokes per shape) ---------- */
console.log("\n=== [2] GESTURE RECOGNITION STRESS TEST (NOISY MOUSE/THUMB STROKES) ===");
const rG = rng(20261128);
const jitter = (a) => (rG() - 0.5) * a;

function genHline() {
  const pts = [], n = 12, len = 140 + rG() * 80, slope = (rG() - 0.5) * 0.32;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ x: 100 + t * len + jitter(4), y: 200 + t * len * slope + jitter(6) });
  }
  return pts;
}
function genVline() {
  const pts = [], n = 12, len = 140 + rG() * 80, slope = (rG() - 0.5) * 0.32;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ x: 200 + t * len * slope + jitter(6), y: 100 + t * len + jitter(4) });
  }
  return pts;
}
function genVee() {
  const pts = [], w = 90 + rG() * 50, h = 110 + rG() * 50;
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push({ x: 140 + t * w * 0.5 + jitter(4), y: 140 + t * h + jitter(4) }); }
  for (let i = 1; i <= 8; i++) { const t = i / 8; pts.push({ x: 140 + w * 0.5 + t * w * 0.5 + jitter(4), y: 140 + h - t * h + jitter(4) }); }
  return pts;
}
function genBolt() {
  // Z-shape: top-left -> top-right -> bottom-left -> bottom-right
  const pts = [], w = 100 + rG() * 40, h = 120 + rG() * 40;
  const seg = (x0, y0, x1, y1, k) => { for (let i = 1; i <= k; i++) { const t = i / k; pts.push({ x: x0 + (x1 - x0) * t + jitter(4), y: y0 + (y1 - y0) * t + jitter(4) }); } };
  pts.push({ x: 120, y: 120 });
  seg(120, 120, 120 + w, 120 + jitter(10), 6);
  seg(120 + w, 120, 120 + jitter(10), 120 + h, 7);
  seg(120, 120 + h, 120 + w, 120 + h + jitter(10), 6);
  return pts;
}
function genMouseCircle(polySides = 9) {
  // Realistic sloppy mouse circle (8~14 vertices, slight oval + open gap up to 25 deg)
  const pts = [], rx = 65 + rG() * 25, ry = 55 + rG() * 30;
  const startA = rG() * Math.PI * 2;
  const span = Math.PI * (1.75 + rG() * 0.45);
  for (let i = 0; i <= polySides; i++) {
    const a = startA + (i / polySides) * span;
    pts.push({ x: 200 + Math.cos(a) * rx + jitter(8), y: 200 + Math.sin(a) * ry + jitter(8) });
  }
  return pts;
}
function genStar() {
  // 5-point one-stroke star
  const pts = [], R = 95 + rG() * 25;
  const order = [0, 2, 4, 1, 3, 0];
  const verts = order.map(k => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    return { x: 200 + Math.cos(a) * R + jitter(7), y: 200 + Math.sin(a) * R + jitter(7) };
  });
  pts.push(verts[0]);
  for (let s = 0; s < 5; s++) {
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      pts.push({
        x: verts[s].x + (verts[s + 1].x - verts[s].x) * t + jitter(3),
        y: verts[s].y + (verts[s + 1].y - verts[s].y) * t + jitter(3)
      });
    }
  }
  return pts;
}

const gestureTests = [
  { name: 'hline', gen: genHline, opts: { allowBolt: true } },
  { name: 'vline', gen: genVline, opts: { allowBolt: true } },
  { name: 'vee', gen: genVee, opts: { allowBolt: true } },
  { name: 'bolt', gen: genBolt, opts: { allowBolt: true } },
  { name: 'circle (default)', expect: 'circle', gen: () => genMouseCircle(9), opts: { allowBolt: true } },
  { name: 'circle (preferCircle)', expect: 'circle', gen: () => genMouseCircle(9), opts: { allowBolt: true, preferCircle: true } },
  { name: 'star (seal)', expect: 'star', gen: genStar, opts: { allowBolt: true, seal: true } },
];

for (const t of gestureTests) {
  const exp = t.expect || t.name;
  let ok = 0; const mis = {};
  for (let i = 0; i < 100; i++) {
    const rec = G.recognize(t.gen(), t.opts);
    if (rec.type === exp) ok++;
    else { const k = rec.type || ('FAIL:' + (rec.reason || 'null')); mis[k] = (mis[k] || 0) + 1; }
  }
  console.log(`  ${t.name.padEnd(22)} -> ${String(ok).padStart(3)}% OK | misreads: ${JSON.stringify(mis)}`);
}
