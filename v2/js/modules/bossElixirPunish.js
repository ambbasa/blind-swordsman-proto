/* v2/js/modules/bossElixirPunish.js
 * v648 Phase 5: 영약(호리병) 마시기 응징 AI (Estus Punish)
 *  - 영약 시작 시 보스가 walk(대기·추격)이고 7.5m 안이며 경직(stun)이 아니면 응징 후보.
 *  - 반응 지연 0.18초 뒤 보스가 여전히 walk 이고 7.5m 안이면 준비 0.36초의 금빛 평타(탭 패링 가능)를 시작한다.
 *  - 후딜(recover)·경직(stun/groggy)·인살 연출·공격 중·안전 거리(>7.5m)에서는 응징하지 않는다.
 *  - 빈도 상한: 영약 1회당 응징 최대 1회, 직전에 응징당한 영약 다음 영약은 응징하지 않는다(연속 응징 금지).
 *  - 끄는 법: ELIXIR_PUNISH_CFG.enabled = false 로 두면 기존 동작.
 */

export const ELIXIR_PUNISH_CFG = {
  enabled: true,
  range: 7.5,
  reactDelay: 0.18,
  tell: 0.36,
  dur: 0.80,
  dmgMul: 0.72,
  goldHex: 0xffe076
};

function dist(a, b) { return Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)); }

/** 지금 보스가 응징할 수 있는 상태인가 (walk · 경직 아님 · 7.5m 안 · 연출/빈틈 아님) */
export function bossCanPunishElixir(rt, z) {
  if (!rt || !rt.S || !z || !z.alive) return false;
  const S = rt.S;
  if (!S.hero) return false;
  if ((z.state || 'walk') !== 'walk') return false;
  if ((z.stun || 0) > 0) return false;
  if (z.signature || z.trial || z.inkRite) return false;
  if (S._execCine && !S._execCine.done) return false;
  if (z.openUntil > (S.elapsed || 0)) return false;
  if (z.phaseCutInvulnUntil > (S.elapsed || 0)) return false;
  return dist(z, S.hero) <= ELIXIR_PUNISH_CFG.range;
}

/** useBossFlask 성공 직후 호출: 이번 영약에 대한 응징 후보를 기록한다. */
export function noteElixirDrinkStart(rt) {
  if (!ELIXIR_PUNISH_CFG.enabled || !rt || !rt.S) return false;
  const S = rt.S;
  const z = S.boss;
  S.flaskDrinkSeq = (S.flaskDrinkSeq || 0) + 1;
  const seq = S.flaskDrinkSeq;
  if (!z || !z.alive) return false;
  z._elixirPunish = null;
  if (S._lastPunishedFlaskSeq != null && S._lastPunishedFlaskSeq === seq - 1) {
    S._elixirPunishSkip = 'consecutive';
    return false;
  }
  if (!bossCanPunishElixir(rt, z)) {
    S._elixirPunishSkip = (z.state || 'walk') !== 'walk' ? z.state : 'range';
    return false;
  }
  z._elixirPunish = { seq: seq, delay: ELIXIR_PUNISH_CFG.reactDelay, started: false };
  S._elixirPunishSkip = null;
  return true;
}

function startPunishMelee(rt, z) {
  const S = rt.S;
  const hero = S.hero;
  const aimA = Math.atan2(hero.z - z.z, hero.x - z.x);
  z.state = 'melee';
  z.stateT = 0;
  z._strikeFxT = 0;
  z._strikeAnim = 'wind';
  z.firstWalk = false;
  z.melee = {
    aimA: aimA,
    tell: ELIXIR_PUNISH_CFG.tell,
    dur: ELIXIR_PUNISH_CFG.dur,
    hit: false,
    ranged: null, /* 원거리 보스라도 응징은 금빛 근접 평타 — 마시는 동안 일섬이 막혀 탭 패링만 가능 */
    punish: true,
    cue: 'gold',
    answer: 'parry',
    range: Math.max(5.8, Math.max(4.2, (z.r || 1.25) + 2.9) + 1.6),
    halfArc: 1.45,
    dmg: Math.round(((rt.CFG && rt.CFG.bossDmg) || 25) * ELIXIR_PUNISH_CFG.dmgMul)
  };
  z.cue = { c: 'gold', t: 0 };
  S._lastPunishedFlaskSeq = z._elixirPunish ? z._elixirPunish.seq : S.flaskDrinkSeq;
  S.elixirPunishN = (S.elixirPunishN || 0) + 1;
  if (z._elixirPunish) z._elixirPunish.started = true;
  if (rt.showJudge) rt.showJudge('영약 빈틈 — 금빛 응징! 탭 패링!');
  if (rt.audio) {
    if (rt.audio.teleCue) rt.audio.teleCue('parry');
    else if (rt.audio.gong) rt.audio.gong();
  }
  const v3 = rt.three && rt.three.vfx3d;
  if (v3 && v3.spawnShockRing) v3.spawnShockRing(z.x, z.z, { r0: 0.4, r1: 3.2, colorHex: ELIXIR_PUNISH_CFG.goldHex, coreHex: 0xfffbe0, dur: 0.36 });
  if (rt.three && rt.three.lights && rt.three.lights.burst) rt.three.lights.burst(z.x, 1.9, z.z, { color: ELIXIR_PUNISH_CFG.goldHex, intensity: 6.0, duration: 0.3, distance: 12 });
  if (rt.telemetry && rt.telemetry.event) rt.telemetry.event('boss_elixir_punish', { stage: S.stageNo, seq: S._lastPunishedFlaskSeq });
}

/**
 * stepBoss 첫머리에서 호출. 응징 평타를 시작했으면 true.
 * 마시는 동작이 끝났거나(0.55초) 보스 상태가 바뀌면 후보는 취소된다.
 */
export function stepElixirPunish(rt, z, dt) {
  if (!ELIXIR_PUNISH_CFG.enabled || !z || !z._elixirPunish) return false;
  const S = rt && rt.S;
  const p = z._elixirPunish;
  if (!S || !z.alive || p.started) { z._elixirPunish = null; return false; }
  if (!((S.flaskDrinkT || 0) > 0) || p.seq !== S.flaskDrinkSeq) { z._elixirPunish = null; return false; }
  if ((z.state || 'walk') !== 'walk') { z._elixirPunish = null; return false; }
  p.delay -= dt;
  if (p.delay > 1e-6) return false;
  if (!bossCanPunishElixir(rt, z)) { z._elixirPunish = null; return false; }
  startPunishMelee(rt, z);
  z._elixirPunish = null;
  return true;
}
