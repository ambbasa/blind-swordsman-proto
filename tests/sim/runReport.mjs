/* v649: 전체 200회 Monte Carlo 리포트 러너 (고정 시드) */
import { writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { bootGame, runFight, ENCOUNTERS, ARCHETYPES, summarize, seedFor, BASE_SEED, DT } from './bossFightSim.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const RUNS = +opt('--runs', 200);
const OUT = opt('--out', '/workspace/siman-boss-mixamo/audit_v608/v652_result_balance');
const ARCH = ['novice', 'normal', 'skilled', 'masher'];
import os from 'node:os';
const WORKERS = Math.max(1, +opt('--workers', Math.min(8, os.cpus().length)));

export const TARGETS = {
  midboss: { novice: [55, 75], normal: [80, 92], skilled: [95, 100] },
  final: { novice: [35, 55], normal: [65, 85], skilled: [90, 100] },
  goldParry: { novice: [30, 45], normal: [50, 70], skilled: [75, 100] },
  finalTime: { novice: [150, 240], normal: [110, 180], skilled: [80, 140] },
  mashDefendMax: 15
};
const inRange = (v, r) => v != null && v >= r[0] && v <= r[1];

export async function runAll(runs = RUNS, workers = WORKERS) {
  const t0 = performance.now();
  const jobs = [];
  ENCOUNTERS.forEach((enc, ei) => {
    ARCH.forEach((a, ai) => {
      for (let i = 0; i < runs; i++) jobs.push({ ei, ai, arch: a, i });
    });
  });
  const rows = [];
  if (workers <= 1) {
    const G = await bootGame();
    for (const j of jobs) rows.push(runFight(G, ENCOUNTERS[j.ei], j.arch, seedFor(j.ei, j.ai, j.i)));
  } else {
    const { Worker } = await import('node:worker_threads');
    const chunks = Array.from({ length: workers }, () => []);
    jobs.forEach((j, k) => chunks[k % workers].push(j));
    const parts = await Promise.all(chunks.map((c) => new Promise((res, rej) => {
      const w = new Worker(new URL('./simWorker.mjs', import.meta.url), { workerData: { jobs: c }, execArgv: ['--import', new URL('./register.mjs', import.meta.url).pathname] });
      w.once('message', res); w.once('error', rej);
    })));
    for (const p of parts) rows.push(...p);
    const order = new Map(jobs.map((j, k) => [ENCOUNTERS[j.ei].key + '|' + j.arch + '|' + seedFor(j.ei, j.ai, j.i), k]));
    rows.sort((x, y) => order.get(x.encounter + '|' + x.archetype + '|' + x.seed) - order.get(y.encounter + '|' + y.archetype + '|' + y.seed));
  }
  return { rows, wallSec: +((performance.now() - t0) / 1000).toFixed(1) };
}

export function buildReport(rows, runs, wallSec) {
  const groups = ['midboss', 'final', 'samsara', 'dungeon'];
  const table = {};
  for (const g of groups) {
    table[g] = {};
    for (const a of ARCH) table[g][a] = summarize(rows.filter((r) => r.group === g && r.archetype === a));
  }
  const perEncounter = {};
  for (const enc of ENCOUNTERS) {
    perEncounter[enc.key] = {};
    for (const a of ARCH) perEncounter[enc.key][a] = summarize(rows.filter((r) => r.encounter === enc.key && r.archetype === a));
  }
  const checks = [];
  for (const a of ['novice', 'normal', 'skilled']) {
    checks.push({ metric: '중간보스 클리어율', archetype: a, value: table.midboss[a].clearRate, target: TARGETS.midboss[a] });
    checks.push({ metric: '막보스 클리어율', archetype: a, value: table.final[a].clearRate, target: TARGETS.final[a] });
    const all = summarize(rows.filter((r) => r.archetype === a));
    checks.push({ metric: '금색 패링 성공률(전체)', archetype: a, value: all.goldParryRate, target: TARGETS.goldParry[a] });
    checks.push({ metric: '막보스 전체 스테이지 시간(실측 웨이브 142.5s + 보스전, 초)', archetype: a, value: +(142.5 + (table.final[a].avgTimeClear || 0)).toFixed(1), bossOnlySec: table.final[a].avgTimeClear, target: TARGETS.finalTime[a] });
  }
  for (const g of groups) {
    const m = table[g].masher;
    checks.push({ metric: '연타봇 파훼율(방어 성공/공격)', group: g, value: m.defendRate, target: [0, TARGETS.mashDefendMax] });
    checks.push({ metric: '연타봇 클리어율', group: g, value: m.clearRate, target: [0, TARGETS.mashDefendMax] });
  }
  for (const c of checks) c.pass = inRange(c.value, c.target);
  let commit = null;
  try { commit = execSync('git rev-parse --short HEAD', { cwd: new URL('../..', import.meta.url).pathname }).toString().trim(); } catch (e) { commit = null; }
  return {
    version: 'v652', generatedAt: new Date().toISOString(), baseCommit: commit,
    method: 'Node 헤드리스에서 실제 게임(v2/js/game.js) 부팅, GPv2 브리지로 고정 dt=1/60 진행, 입력은 finishStroke(탭/스와이프)·useBossFlask',
    runsPerCombination: runs, baseSeed: BASE_SEED, dt: DT, wallSec, workers: WORKERS,
    playerGrowth: 'growthSpec.mjs 장별 영구 성장 + wave_level_measure.json 실측 웨이브 런 레벨(1~3장 Lv6, 4~7장 Lv7, 8~32장 Lv8, 비경 Lv1+진법)',
    archetypes: ARCHETYPES, encounters: ENCOUNTERS.map((e) => ({ key: e.key, group: e.group, opts: e.opts })),
    table, perEncounter, checks, allPass: checks.every((c) => c.pass),
    rows
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { rows, wallSec } = await runAll(RUNS, WORKERS);
  const rep = buildReport(rows, RUNS, wallSec);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(OUT + '/sim_report.json', JSON.stringify(rep, null, 1));
  for (const [g, v] of Object.entries(rep.table)) {
    console.log(g, ARCH.map((a) => `${a}: clr ${v[a].clearRate}% t ${v[a].avgTimeClear} gp ${v[a].goldParryRate} rd ${v[a].redJustDodgeRate} def ${v[a].defendRate} ex ${v[a].executionsPerRun} idle ${v[a].idleErrors}`).join(' | '));
  }
  for (const c of rep.checks) console.log(c.pass ? 'PASS' : 'FAIL', c.metric, c.archetype || c.group, c.value, JSON.stringify(c.target));
  console.log('wall s', wallSec, 'allPass', rep.allPass);
  process.exit(0);
}
