
/* v649: Monte Carlo 병렬 워커 */
import { parentPort, workerData } from 'node:worker_threads';
const { bootGame, runFight, ENCOUNTERS, seedFor } = await import('./bossFightSim.mjs');
const G = await bootGame();
const rows = [];
for (const job of workerData.jobs) {
  const enc = ENCOUNTERS[job.ei];
  rows.push(runFight(G, enc, job.arch, seedFor(job.ei, job.ai, job.i)));
}
parentPort.postMessage(rows);
