/* v649 Phase 6: 실행 기반 헤드리스 보스전 시뮬레이터
 * - 실제 게임(v2/js/game.js)을 Node 에서 DOM/WebGL 최소 스텁으로 부팅하고, 실제 보스 엔진·전투 엔진·일섬·패링·영약 코드를
 *   QA 브리지(GPv2)를 통해 고정 dt = 1/60초로 진행한다. 입력은 실제 입력 경로(finishStroke = 탭/스와이프, 영약 버튼 함수)만 쓴다.
 * - 실행: node --import ./tests/sim/register.mjs tests/sim/bossFightSim.mjs --runs 200 --out <dir>
 */
import './nodeHeadlessEnv.mjs';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolveBossAnim } from '../../v2/js/modules/bossMotionResolver.js';
import { useBossFlask, executionReady } from '../../v2/js/modules/soulslikeCombat.js';
import { answerOfSkill, signatureHitTimes } from '../../v2/js/modules/bossAnswerRules.js';
import { applyGrowth, growthStageOf } from './growthSpec.mjs';

export const DT = 1 / 60;
export const BASE_SEED = 649000;

export const ARCHETYPES = Object.freeze({
  novice: { label: '초보', reaction: 0.45, accuracy: 0.60, mashChance: 0.25, flaskHp: 0.45, flaskRecoverOnly: false, attackGap: 0.55, jitter: 0.10 },
  normal: { label: '보통', reaction: 0.30, accuracy: 0.80, mashChance: 0.0, flaskHp: 0.40, flaskRecoverOnly: false, attackGap: 0.42, jitter: 0.07 },
  skilled: { label: '숙련', reaction: 0.20, accuracy: 0.95, mashChance: 0.0, flaskHp: 0.55, flaskRecoverOnly: true, attackGap: 0.34, jitter: 0.04 },
  masher: { label: '연타봇', reaction: 0, accuracy: 0, mash: true }
});

export const ENCOUNTERS = Object.freeze([
  ...[1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map((n) => ({ key: 'story_' + n, group: 'midboss', opts: { stage: n, bossOnly: true } })),
  ...[4, 8, 12, 16].map((n) => ({ key: 'story_' + n, group: 'final', opts: { stage: n, bossOnly: true } })),
  ...[20, 24, 28, 32].map((n) => ({ key: 'samsara_' + n, group: 'samsara', opts: { stage: n, bossOnly: true } })),
  { key: 'dg_vault', group: 'dungeon', opts: { stage: 5, dailyDungeon: 'vault', dungeonTier: 1, bossOnly: true } },
  { key: 'dg_furnace', group: 'dungeon', opts: { stage: 5, dailyDungeon: 'furnace', dungeonTier: 1, bossOnly: true } },
  { key: 'dg_archive', group: 'dungeon', opts: { stage: 5, dailyDungeon: 'archive', dungeonTier: 1, bossOnly: true } },
  ...['flash', 'flame', 'frost', 'poison', 'shadow'].map((sc) => ({ key: 'dg_trial_' + sc, group: 'dungeon', opts: { stage: 5, dailyDungeon: 'trial', dungeonTrialSchool: sc, dungeonTier: 1, bossOnly: true } }))
]);


/* v650: 실제 일반 런(bossOnly: false, wave_level_measure.json) 보스 도달 시점 평균 런 레벨 */
export const MEASURED_WAVE_LEVEL = Object.freeze({
  stage1_3: 6,   // 1장 실측 avg 5.92 (med 6), 웨이브 75s
  stage4_7: 7,   // 4장 실측 avg 7.00 (med 7), 웨이브 135s
  stage8_16: 8,  // 8/12/16장 실측 avg 7.92~8.00 (med 8), 웨이브 145s
  samsara: 8,    // 윤회 20장 실측 avg 8.17 (med 8), 웨이브 170s
  dungeon: 1     // 비경은 원래 보스전 직행(applyDailyDungeonLoadout 적용)
});

export function measuredWaveLevelOf(enc) {
  if (enc && enc.opts && enc.opts.dailyDungeon) return MEASURED_WAVE_LEVEL.dungeon;
  const st = (enc && enc.opts && enc.opts.stage) || 1;
  if (st >= 17) return MEASURED_WAVE_LEVEL.samsara;
  if (st >= 8) return MEASURED_WAVE_LEVEL.stage8_16;
  if (st >= 4) return MEASURED_WAVE_LEVEL.stage4_7;
  return MEASURED_WAVE_LEVEL.stage1_3;
}

const UP_PREF = ['dmg', 'parry', 'dash', 'perfect', 'charge', 'heal', 'ward', 'fire', 'ice', 'bolt', 'echo', 'width', 'ring', 'poison', 'counter', 'reson'];
function chooseWaveUpgrade(picks, rng) {
  if (!picks || !picks.length) return null;
  if (rng() < 0.35) return picks[Math.floor(rng() * picks.length)];
  let best = picks[0], bi = 999;
  for (const p of picks) {
    const idx = UP_PREF.indexOf(p.id);
    const rank = idx >= 0 ? idx : 100;
    if (rank < bi) { bi = rank; best = p; }
  }
  return best;
}

/* 시드 고정 난수 (mulberry32) */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let booted = null;
export async function bootGame() {
  if (booted) return booted;
  (0, eval)(readFileSync(new URL('../../v2/js/gestures.js', import.meta.url), 'utf8'));
  const origLog = console.log, origWarn = console.warn, origErr = console.error;
  const quiet = process.env.V649_VERBOSE !== '1';
  if (quiet) { console.log = () => {}; console.warn = () => {}; console.error = () => {}; }
  await import('../../v2/js/game.js');
  await new Promise((r) => setTimeout(r, 600));
  const G = await globalThis.loadSimanQa();
  if (quiet) { console.log = origLog; console.warn = origWarn; console.error = origErr; }
  G.save.tutorialDone = 1;
  G.setQa({ mute: true, noDelay: true, noFirstMoments: true, autoPick: true });
  booted = G;
  return G;
}

const NON_ATTACK = new Set(['walk', 'recover', 'stun', 'groggy', 'execution', 'comboGap', 'idle', undefined]);
const ATTACK_STATES = { has: (st) => !NON_ATTACK.has(st) };

function threatOf(b, S) {
  if (!b || !b.alive) return null;
  const st = b.state;
  const t = b.stateT || 0;
  if (st === 'melee') {
    if (!b.melee || b.melee.hit) return null;
    const ranged = !!b.melee.ranged;
    return { id: 'melee', answer: ranged ? 'evade' : 'parry', rem: (b.melee.tell || 0.42) - t };
  }
  if (st === 'signature' || st === 'actTrial') {
    const r = b.trial || b.signature;
    const beat = r ? (r.beat || 0) : 0;
    const marks = r ? (r.marks || 0) : 0;
    return { id: 'rite:' + st + ':' + (r ? r.kind : '') + ':' + beat + ':' + marks, answer: 'gimmick', rem: 0.5, pattern: true };
  }
  if (st === 'inkRite') {
    const beat = (b.inkRite && b.inkRite.beat) || 0;
    return { id: 'rite:inkRite:' + beat, answer: 'gimmick', rem: 0.6, pattern: true };
  }
  if (st === 'sweepTele' && b.sweep) return { id: 'sweep', answer: 'parry', rem: (b.sweep.tele || 0.85) - t };
  if (st === 'slamTele' && b.slam) return { id: 'slam', answer: 'evade', rem: (b.slam.tele || 0.9) - t };
  if (st === 'telegraph') {
    const tele = (b.soulCharge && b.soulCharge.tele) || 0.95;
    const cue = b.cue && b.cue.c;
    return { id: 'charge', answer: cue === 'gold' ? 'parry' : 'evade', rem: tele - t };
  }
  if (st === 'charge') return null;
  if (NON_ATTACK.has(st)) return null;
  if (st !== 'dungeonGimmick') {
    const cue = b.cue && b.cue.c;
    const answer = cue === 'gold' ? 'parry' : (cue === 'jade' ? 'gimmick' : 'evade');
    const obj = b[st] || {};
    const dur = obj.dur || obj.t || obj.tele || b.teleDur || 1.4;
    return { id: 'pat:' + st, answer, rem: Math.max(0, dur - t), pattern: true };
  }
  if (st === 'dungeonGimmick' && b.dg && !b.dg.done) {
    const g = b.dg;
    const answer = g.answer || answerOfSkill(g.id) || 'evade';
    let next = (g.dur || 1);
    let hitIdx = 0;
    const hits = signatureHitTimes(b).filter((h) => h - t >= -0.04);
    if (hits.length) { next = Math.min(...hits); hitIdx = signatureHitTimes(b).length - hits.length; }
    return { id: 'sig:' + g.id + ':' + hitIdx, answer, rem: next - t, sig: true };
  }
  return null;
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

function swipeWorld(G, S, wx, wz) {
  const L = Math.hypot(wx, wz) || 1;
  const ux = wx / L, uz = wz / L, s = Math.SQRT1_2;
  const sx = (ux - uz) * s, sy = (ux + uz) * s;
  const pts = [];
  for (let i = 0; i < 20; i++) pts.push({ x: 200 + sx * i * 9, y: 420 + sy * i * 9 });
  return G.strokePath(pts);
}

function nearestProp(S, b) {
  let best = null, bd = Infinity;
  for (const z of S.zombies || []) {
    if (!z.alive || z === b || !(z.isSigProp || z.isTotem || z.isPillar)) continue;
    const d = dist(z, S.hero);
    if (d < bd) { bd = d; best = z; }
  }
  return best;
}

/** 한 판 실행 */
export function runFight(G, enc, archKey, seed, opts = {}) {
  const A = ARCHETYPES[archKey];
  const rng = makeRng(seed);
  Math.random = makeRng(seed ^ 0x9e3779b9);
  applyGrowth(G, growthStageOf(enc)); /* v649: 해당 장 권장 성장 스펙(공력·체력·빈틈·파세·무구·비전서) 적용 */
  G.startRun(enc.opts);
  const S = G.state;
  for (let i = 0; i < 600 && !(S.boss && S.boss.alive); i++) G.stepN(1, DT);
  const b = S.boss;
  const targetLv = opts.startLevel != null ? opts.startLevel : measuredWaveLevelOf(enc);
  if (targetLv > 1 && G.gainLevel && G.pickUpgrade) {
    for (let lv = 1; lv < targetLv; lv++) {
      G.gainLevel(1);
      if (S.paused === 'levelup' && S.levelPicks && S.levelPicks.length) {
        const pick = chooseWaveUpgrade(S.levelPicks, rng);
        if (pick) G.pickUpgrade(pick.id);
      }
      if (S.paused === 'levelup') S.paused = null;
    }
    if (b && b.alive) {
      const lvMul = 1 + Math.min(10, Math.max(0, (S.level || targetLv) - 1)) * 0.16;
      b.maxHp = Math.round(b.maxHp * lvMul);
      b.hp = b.maxHp;
    }
  }
  const heroMaxHp = Math.max(1, S.hp || 150); /* 시작 체력 = 최대 체력 (레벨업 반영) */
  const maxFrames = Math.round((opts.maxSec || 420) / DT);
  const m = {
    encounter: enc.key, group: enc.group, archetype: archKey, seed,
    cleared: false, lost: false, timeout: false, time: 0,
    goldAttacks: 0, goldParried: 0, redAttacks: 0, redJustDodged: 0, attacks: 0, defended: 0,
    executions: 0, flasks: 0, punishStarts: 0, punishHits: 0, groggies: 0, idleErrors: 0, activeFrames: 0,
    bossHpStart: b ? b.maxHp : 0, heroHpEnd: 0, bossHpEnd: 0
  };
  if (!b) { m.timeout = true; return m; }
  const t0 = S.elapsed;
  let prevThreatId = null;
  let prevThreatStateT = 0;
  let curAnswer = null;
  let curDefended = false;
  let plan = null;
  let nextAttackAt = 0;
  let mashAcc = 0;
  let prevPoiseBreaks = S.poiseBreaksN || 0;
  let prevJust = S.justDashN || 0;
  let prevPunishN = S.elixirPunishN || 0;
  let prevExec = S.executionsN || 0;
  let punishPending = false;
  let prevHp = S.hp;

  const tap = () => {
    const r = G.tap();
    const p = r && r.parry;
    if (p && curAnswer === 'parry' && !curDefended) {
      const ok = (p.precise && String(p.precise).startsWith('boss')) || p.result === 'parry' || p.result === 'justParry';
      if (ok) { curDefended = true; m.goldParried++; m.defended++; }
    }
    return r;
  };

  for (let f = 0; f < maxFrames; f++) {
    if (!S.playing || !b.alive || S.hp <= 0) break;
    if (S.paused) {
      if (S.paused === 'levelup') { const c = (S.levelPicks || [])[0]; if (c && G.pickUpgrade) { G.pickUpgrade(c.id); m.levelUps = (m.levelUps || 0) + 1; if (S.paused === 'levelup') continue; } else { m.pauseWhy = 'levelup-nopick:' + JSON.stringify(S.levelPicks) + ':' + (S.quick ? 'quick' : ''); break; } }
      else if (S.paused !== 'manual') { S.paused = null; }
      else break;
      if (S.paused) break;
    }
    const now = f * DT;

    /* ---- 위협 시작 감지 (모든 봇 공통 계측) ---- */
    const th = threatOf(b, S);
    if (th) {
      const isNew = prevThreatId !== th.id || (b.stateT + 1e-9) < prevThreatStateT;
      if (isNew) {
        m.attacks++;
        if (th.answer === 'parry') m.goldAttacks++;
        if (th.answer === 'evade') m.redAttacks++;
        curAnswer = th.answer;
        curDefended = false;
        if (!A.mash) {
          const correct = rng() < A.accuracy;
          let perceived = th.answer;
          if (!correct) perceived = th.answer === 'parry' ? 'evade' : (th.answer === 'evade' ? 'parry' : (rng() < 0.5 ? 'parry' : 'evade'));
          const react = A.reaction * (0.85 + rng() * 0.3);
          const action = perceived === 'parry' ? 'tap' : (perceived === 'evade' ? 'dodge' : 'gimmick');
          let at;
          if (action === 'tap') at = Math.max(now + react, now + th.rem - 0.14 + (rng() - 0.5) * 2 * A.jitter);
          else if (action === 'dodge') at = Math.max(now + react, now + th.rem - 0.10 + (rng() - 0.5) * 2 * A.jitter);
          else at = now + react + 0.1;
          plan = { at, action };
          if (A.mashChance && rng() < A.mashChance) plan.mashUntil = now + react + 0.6;
        }
      }
      prevThreatId = th.id;
      prevThreatStateT = b.stateT || 0;
    } else {
      prevThreatId = null;
      curAnswer = null;
    }

    /* ---- 가상 플레이어 입력 ---- */
    if (A.mash) {
      mashAcc += 6 * DT;
      if (mashAcc >= 1) { mashAcc -= 1; tap(); }
    } else {
      if (plan && plan.mashUntil && now < plan.mashUntil && f % 10 === 0) tap();
      if (plan && now >= plan.at) {
        const p = plan; plan = null;
        if (p.action === 'tap') tap();
        else if (p.action === 'dodge') {
          const dx = S.hero.x - b.x, dz = S.hero.z - b.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d < 5.2) {
            const side = rng() < 0.5 ? 1 : -1;
            swipeWorld(G, S, -dz * side + dx * 0.25, dx * side + dz * 0.25);
          } else {
            swipeWorld(G, S, dx + (rng() - 0.5) * 2, dz + (rng() - 0.5) * 2);
          }
        } else {
          const prop = nearestProp(S, b);
          const _sr = (b.state === 'actTrial' || b.state === 'signature') ? (b.trial || b.signature) : null;
          if (_sr && !_sr.outcome) {
            if (_sr.kind === 'sheath') {
              if (_sr.beat === 1) tap();
              else if (_sr.beat === 3) swipeWorld(G, S, b.x - S.hero.x, b.z - S.hero.z);
              // beat 0 & beat 2: wait intentionally!
            } else if (_sr.kind === 'bell') {
              const ang = _sr.angle || 0;
              swipeWorld(G, S, -Math.sin(ang) * 4, Math.cos(ang) * 4);
            } else if (_sr.kind === 'lamps') {
              if (_sr.beat === 1 && _sr.target) swipeWorld(G, S, S.hero.x - _sr.target.x + 1, S.hero.z - _sr.target.z + 1);
              else if (_sr.beat === 2 && _sr.props) {
                const lit = _sr.props.find(x => !x.used) || _sr.props[0];
                if (lit) swipeWorld(G, S, lit.x - S.hero.x, lit.z - S.hero.z);
              }
            } else if (_sr.kind === 'pearls' && _sr.props && _sr.props.length) {
              if (_sr.marks > 0) swipeWorld(G, S, _sr.props[0].x - S.hero.x, _sr.props[0].z - S.hero.z);
              else {
                const shard = _sr.props.slice(1).find(x => !x.used) || _sr.props[0];
                swipeWorld(G, S, shard.x - S.hero.x, shard.z - S.hero.z);
              }
            } else if (_sr.kind === 'shoulder') {
              const ang = _sr.angle || 0, side = _sr.side || 1;
              swipeWorld(G, S, Math.sin(ang) * side * 4, -Math.cos(ang) * side * 4);
            }
          } else if (b.state === 'inkRite' && b.inkRite && b.inkRite.target) {
            const rtgt = b.inkRite.target, rr = b.inkRite.radius || 2.8;
            const d = dist(S.hero, rtgt);
            if (b.inkRite.beat > b.inkRite.blasts) {
              if (d > rr * 0.65) swipeWorld(G, S, rtgt.x - S.hero.x, rtgt.z - S.hero.z);
            } else {
              if (d <= rr + 0.9) swipeWorld(G, S, S.hero.x - rtgt.x + 0.5, S.hero.z - rtgt.z + 0.5);
            }
          } else if (b.state === 'donut' && b.donut) {
            const d = dist(S.hero, b);
            if (b.donut.safeInside && d > 2.6) swipeWorld(G, S, b.x - S.hero.x, b.z - S.hero.z);
            else if (!b.donut.safeInside && d < 9.5) swipeWorld(G, S, S.hero.x - b.x, S.hero.z - b.z);
          } else if (prop) swipeWorld(G, S, prop.x - S.hero.x, prop.z - S.hero.z);
          else swipeWorld(G, S, b.x - S.hero.x, b.z - S.hero.z);
        }
      }
      const hpFrac = S.hp / heroMaxHp;
      if ((S.bossFlasks || 0) > 0 && !(S.flaskDrinkT > 0) && hpFrac < A.flaskHp && (!A.flaskRecoverOnly || b.state === 'recover' || b.state === 'stun' || b.state === 'groggy' || (b.state === 'walk' && dist(S.hero, b) >= 7.6) || hpFrac < 0.28)) {
        if (useBossFlask({ S, maxHp: () => heroMaxHp })) m.flasks++;
      }
      if (!plan || now < plan.at - 0.05) {
        if (b.state === 'groggy') {
          if (executionReady(b) && dist(S.hero, b) <= 4.2) tap();
          else if (now >= nextAttackAt) { swipeWorld(G, S, b.x - S.hero.x, b.z - S.hero.z); nextAttackAt = now + 0.3; }
        } else if (!th && now >= nextAttackAt && !(S.flaskDrinkT > 0)) {
          const d = dist(S.hero, b);
          if (A.flaskRecoverOnly && b.state === 'walk' && d < 2.1) {
            swipeWorld(G, S, S.hero.x - b.x + 0.5, S.hero.z - b.z + 0.5);
          } else {
            swipeWorld(G, S, b.x - S.hero.x, b.z - S.hero.z);
          }
          nextAttackAt = now + (A.flaskRecoverOnly && b.state === 'walk' ? Math.max(A.attackGap, 0.52) : A.attackGap);
        }
      }
    }

    G.stepN(1, DT);

    /* ---- 계측 ---- */
    const jd = S.justDashN || 0;
    if (jd > prevJust) { const d = jd - prevJust; if (curAnswer === 'evade') m.redJustDodged += d; if (!curDefended) { curDefended = true; m.defended += d; } prevJust = jd; }
    const pn = S.elixirPunishN || 0;
    if (pn > prevPunishN) { m.punishStarts += pn - prevPunishN; prevPunishN = pn; punishPending = true; }
    const ex = S.executionsN || 0;
    if (ex > prevExec) { m.executions += ex - prevExec; prevExec = ex; }
    const poiseBreaks = S.poiseBreaksN || 0;
    if (poiseBreaks > prevPoiseBreaks) m.groggies += poiseBreaks - prevPoiseBreaks;
    prevPoiseBreaks = poiseBreaks;
    if (punishPending && b.melee && b.melee.punish && b.melee.hit && S.hp < prevHp - 0.01) { m.punishHits++; punishPending = false; }
    if (punishPending && !(b.melee && b.melee.punish) && b.state !== 'melee') punishPending = false;
    prevHp = S.hp;
    if (ATTACK_STATES.has(b.state)) {
      m.activeFrames++;
      const pa = resolveBossAnim(b, false);
      if (!pa || pa.state === 'idle' || pa.clip === 'idle') m.idleErrors++;
    }
  }
  m.time = +(S.elapsed - t0).toFixed(2);
  m.cleared = !b.alive || !!S.won;
  m.lost = !m.cleared && (S.hp <= 0 || !!S.lost);
  m.timeout = !m.cleared && !m.lost;
  m.heroHpEnd = +Math.max(0, S.hp).toFixed(1);
  m.bossHpEnd = +Math.max(0, b.hp).toFixed(1);
  m.goldParryRate = null;
  return m;
}

export function summarize(rows) {
  const n = rows.length || 1;
  const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);
  const cleared = rows.filter((r) => r.cleared);
  const times = cleared.map((r) => r.time).sort((a, b) => a - b);
  const pct = (x) => +(100 * x).toFixed(1);
  const goldA = sum('goldAttacks'), redA = sum('redAttacks'), atk = sum('attacks');
  return {
    runs: rows.length,
    clearRate: pct(cleared.length / n),
    avgTimeAll: +(sum('time') / n).toFixed(1),
    avgTimeClear: times.length ? +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(1) : null,
    medianTimeClear: times.length ? +times[Math.floor(times.length / 2)].toFixed(1) : null,
    goldAttacks: goldA, goldParryRate: goldA ? pct(sum('goldParried') / goldA) : null,
    redAttacks: redA, redJustDodgeRate: redA ? pct(sum('redJustDodged') / redA) : null,
    attacks: atk, defendRate: atk ? pct(sum('defended') / atk) : null,
    executionsPerRun: +(sum('executions') / n).toFixed(2),
    groggiesPerRun: +(sum('groggies') / n).toFixed(2),
    flasksPerRun: +(sum('flasks') / n).toFixed(2),
    punishStarts: sum('punishStarts'), punishHits: sum('punishHits'),
    idleErrors: sum('idleErrors'), activeFrames: sum('activeFrames'),
    timeouts: rows.filter((r) => r.timeout).length
  };
}

export function seedFor(encIdx, archIdx, run) {
  return (BASE_SEED + encIdx * 100003 + archIdx * 10007 + run * 7919) >>> 0;
}
