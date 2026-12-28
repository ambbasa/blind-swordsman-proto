
import { parentPort, workerData } from 'node:worker_threads';
import { bootGame, makeRng, DT } from './bossFightSim.mjs';
import { applyGrowth } from './growthSpec.mjs';

function swipeWorld(G, wx, wz) {
  const L = Math.hypot(wx, wz) || 1;
  const ux = wx / L, uz = wz / L, s = Math.SQRT1_2;
  const sx = (ux - uz) * s, sy = (ux + uz) * s;
  const pts = [];
  for (let i = 0; i < 16; i++) pts.push({ x: 200 + sx * i * 9, y: 420 + sy * i * 9 });
  return G.strokePath(pts);
}

function nearestTarget(S) {
  const h = S.hero;
  let best = null, bd = Infinity;
  for (const z of S.zombies || []) {
    if (!z || !z.alive || z.isBoss) continue;
    const d = Math.hypot(z.x - h.x, z.z - h.z);
    if (d < bd) { bd = d; best = z; }
  }
  if (best) return best;
  for (const sp of S.spirits || []) {
    if (!sp || !sp.alive) continue;
    const d = Math.hypot(sp.x - h.x, sp.z - h.z);
    if (d < bd) { bd = d; best = sp; }
  }
  return best;
}

const { stage, runs: RUNS } = workerData;
const G = await bootGame();
const runs = [];
for (let r = 0; r < RUNS; r++) {
  const seed = 650100 + stage * 100 + r;
  const rng = makeRng(seed);
  Math.random = makeRng(seed ^ 0x9e3779b9);
  applyGrowth(G, stage);
  G.startRun({ stage, bossOnly: false });
  const S = G.state;
  let picks = 0;
  let nextAct = 0.2;
  const maxFrames = Math.round(240 / DT);
  for (let f = 0; f < maxFrames; f++) {
    if (!S.playing || S.hp <= 0 || S.bossSpawned) break;
    if (S.paused) {
      if (S.paused === 'levelup') {
        const lp = S.levelPicks || [];
        const c = lp[Math.floor(rng() * lp.length)] || lp[0];
        if (c && G.pickUpgrade) { G.pickUpgrade(c.id); picks++; continue; }
        else { S.paused = null; }
      } else if (S.paused !== 'manual') {
        S.paused = null;
      } else break;
    }
    const now = f * DT;
    if (now >= nextAct) {
      const tgt = nearestTarget(S);
      if (tgt) swipeWorld(G, tgt.x - S.hero.x, tgt.z - S.hero.z);
      else { const a = rng() * Math.PI * 2; swipeWorld(G, Math.cos(a), Math.sin(a)); }
      nextAct = now + 0.36 + rng() * 0.12;
    }
    G.stepN(1, DT);
  }
  runs.push({
    seed,
    reachedBoss: !!S.bossSpawned,
    died: S.hp <= 0,
    level: S.level || (1 + picks),
    picks,
    xp: Math.round(S.xp || 0),
    elapsed: +(S.elapsed || 0).toFixed(1),
    kills: S.kills || 0,
    ringR: +(G.ringR ? G.ringR() : (S.ringR || 0)).toFixed(2)
  });
}
parentPort.postMessage({ stage, runs });
