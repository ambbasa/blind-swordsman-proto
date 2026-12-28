
import { mkdirSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

const STAGES = [1, 4, 8, 12, 16, 20];
const RUNS = +(process.argv[2] || 12);
const OUT = '/workspace/siman-boss-mixamo/audit_v608/v650_vision_balance/wave_level_measure.json';

const parts = await Promise.all(STAGES.map((stage) => new Promise((res, rej) => {
  const w = new Worker(new URL('./waveWorker.mjs', import.meta.url), {
    workerData: { stage, runs: RUNS },
    execArgv: ['--import', new URL('./register.mjs', import.meta.url).pathname]
  });
  w.once('message', res); w.once('error', rej);
})));

const results = {};
for (const { stage, runs } of parts) {
  const ok = runs.filter(x => x.reachedBoss);
  const use = ok.length ? ok : runs;
  const avg = (k) => +(use.reduce((s, x) => s + x[k], 0) / use.length).toFixed(2);
  const lvs = use.map(x => x.level).sort((a, b) => a - b);
  results['stage_' + stage] = {
    stage, runs: RUNS, reachedBoss: ok.length,
    avgLevel: avg('level'), medianLevel: lvs[Math.floor(lvs.length / 2)],
    minLevel: lvs[0], maxLevel: lvs[lvs.length - 1],
    avgPicks: avg('picks'), avgXp: avg('xp'),
    avgWaveSec: avg('elapsed'), avgKills: avg('kills'), avgRingR: avg('ringR'),
    samples: runs
  };
  const r = results['stage_' + stage];
  console.log(`Stage ${stage}: reached=${r.reachedBoss}/${RUNS} avgLv=${r.avgLevel} (med ${r.medianLevel}, ${r.minLevel}..${r.maxLevel}) picks=${r.avgPicks} waveSec=${r.avgWaveSec}s kills=${r.avgKills} ringR=${r.avgRingR}m`);
}
mkdirSync('/workspace/siman-boss-mixamo/audit_v608/v650_vision_balance', { recursive: true });
writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), runsPerStage: RUNS, stages: results }, null, 2));
console.log('SAVED:', OUT);
process.exit(0);
