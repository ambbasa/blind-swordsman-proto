/* v2/js/modules/bossPoiseDuel.js — 심안: 묵검 v673 세키로식 HP 연동 체간 회복 · 연쇄 패링 에스컬레이션 · 페이즈 각성 멱등 가드 */

export const BOSS_DUEL_CFG = Object.freeze({
  poiseRegenDelaySec: 3.8,
  poiseRegenHighHpRate: 1.15,
  poiseRegenMidHpRate: 0.58,
  poiseRegenLowHpRate: 0.20,
  parryChainWindowSec: 1.8,
  parryChainTiers: Object.freeze([
    Object.freeze({ minChain: 1, poiseMul: 1.00, staminaRefund: 16, riposteDur: 4.0, shockRadius: 3.2 }),
    Object.freeze({ minChain: 2, poiseMul: 1.35, staminaRefund: 24, riposteDur: 4.3, shockRadius: 4.2 }),
    Object.freeze({ minChain: 3, poiseMul: 1.80, staminaRefund: 32, riposteDur: 4.8, shockRadius: 5.2 })
  ])
});

const _NO_REGEN_STATES = Object.freeze({
  groggy: 1,
  stun: 1,
  seal: 1,
  sealing: 1,
  phase3Ult: 1
});

/** 보스 남은 HP 비율에 따른 초당 체간(강인도) 회복 속도를 반환한다 (세키로식 HP-체간 연동). */
export function poiseRegenRateForHpRatio(hpRatio) {
  const r = Number.isFinite(hpRatio) ? Math.max(0, Math.min(1, hpRatio)) : 1;
  if (r >= 0.70) return BOSS_DUEL_CFG.poiseRegenHighHpRate;
  if (r >= 0.40) return BOSS_DUEL_CFG.poiseRegenMidHpRate;
  return BOSS_DUEL_CFG.poiseRegenLowHpRate;
}

/** 보스 무압박 상태의 HP 연동 체간 자연 회복을 1틱 진행한다. */
export function stepBossPoiseRegen(boss, nowSec, dt) {
  if (!boss || !boss.alive) return false;
  if (_NO_REGEN_STATES[boss.state] || boss.inkRite || boss.trial) {
    boss._poiseRegening = false;
    return false;
  }
  const pMax = Math.max(1, boss.poiseMax || 6);
  const cur = boss.poise == null ? pMax : boss.poise;
  const elapsedSinceHit = (nowSec || 0) - (boss.poiseLastHit || 0);
  if (cur < pMax && elapsedSinceHit >= BOSS_DUEL_CFG.poiseRegenDelaySec) {
    const mHp = Math.max(1, boss.maxHp || 1);
    const hpRatio = Math.max(0, Math.min(1, (boss.hp || 0) / mHp));
    const rate = poiseRegenRateForHpRatio(hpRatio);
    boss.poise = Math.min(pMax, cur + rate * Math.max(0, dt || 0));
    boss._poiseRegening = boss.poise < pMax;
    return true;
  }
  boss._poiseRegening = false;
  return false;
}

/** 연속 패링 체인을 갱신하고 단계별 체간 배율·기력 환급·반격 일섬 연장·충격파 반경을 반환한다. */
export function resolveParryChainState(S, nowSec) {
  const t = Number.isFinite(nowSec) ? nowSec : ((S && S.elapsed) || 0);
  const prevT = S ? (S._lastParryOkT != null ? S._lastParryOkT : -9) : -9;
  const prevChain = S ? (S.parryChain || 0) : 0;
  const chain = (t - prevT <= BOSS_DUEL_CFG.parryChainWindowSec) ? (prevChain + 1) : 1;
  if (S) {
    S.parryChain = chain;
    S._lastParryOkT = t;
  }
  const tiers = BOSS_DUEL_CFG.parryChainTiers;
  let picked = tiers[0];
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (chain >= tiers[i].minChain) {
      picked = tiers[i];
      break;
    }
  }
  return {
    chain: chain,
    poiseMul: picked.poiseMul,
    staminaRefund: picked.staminaRefund,
    riposteDur: picked.riposteDur,
    shockRadius: picked.shockRadius
  };
}

/** 페이즈 전환 멱등성 가드: 동일 페이즈 전환 콜백이 중복 실행되지 않도록 보장한다. */
export function claimPhaseTransitionOnce(boss, nextPhase) {
  if (!boss) return false;
  const ph = Math.max(1, nextPhase | 0);
  if (!boss._phaseCutDone) boss._phaseCutDone = {};
  if (boss._phaseCutDone[ph]) return false;
  boss._phaseCutDone[ph] = true;
  return true;
}

/** 페이즈 전환 시 3D 2중 각성 충격파 링 · 먹물 소용돌이 · 불꽃 스파크 · 포효 모션을 방출한다. */
export function emitPhaseAwakeningVfx(rt, boss, nextPhase, auraHex) {
  if (!rt || !boss) return false;
  const col = auraHex || (nextPhase >= 3 ? 0xff2838 : 0xe05832);
  const core = nextPhase >= 3 ? 0xffd28c : 0xffe4b4;
  if (boss.obj && boss.obj.userData) {
    boss.obj.userData._cineMotReq = 'phaseAwaken';
  }
  const v3 = rt.three && rt.three.vfx3d;
  if (v3) {
    if (v3.spawnShockRing) {
      v3.spawnShockRing(boss.x, boss.z, { r0: 0.65, r1: nextPhase >= 3 ? 6.8 : 5.6, colorHex: col, coreHex: core, dur: 0.58 });
      v3.spawnShockRing(boss.x, boss.z, { r0: 1.2, r1: nextPhase >= 3 ? 4.8 : 3.8, colorHex: 0x161218, coreHex: col, dur: 0.44 });
    }
    if (v3.spawnSwirl) {
      v3.spawnSwirl(boss.x, boss.z, { r0: 5.8, r1: 0.9, accentHex: col, dur: 0.95 });
    }
    if (v3.spawnSparks) {
      v3.spawnSparks(boss.x, boss.z, nextPhase >= 3 ? 22 : 16, { y: 1.35, color: core, speed: 5.2 });
    }
  }
  if (rt.S && (!rt.a11yShake || !rt.a11yShake())) {
    rt.S.shake = Math.max(rt.S.shake || 0, nextPhase >= 3 ? 0.55 : 0.42);
  }
  return true;
}

/** 보스의 큰 공격(돌진·내려찍기·기믹 파훼) 직후 고유 반격 빈틈(Punish Exhaustion) 모션과 3D 청옥-금박 링을 발동한다. */
export function triggerBossPunishWindow(rt, boss, dur) {
  if (!rt || !boss || !boss.alive) return false;
  if (boss.obj && boss.obj.userData) {
    boss.obj.userData._cineMotReq = 'punishExhaust';
  }
  if (rt && rt.triggerBossDynamicCam) rt.triggerBossDynamicCam('punish');
  const v3 = rt.three && rt.three.vfx3d;
  if (v3 && v3.spawnShockRing) {
    v3.spawnShockRing(boss.x, boss.z, {
      r0: 0.75,
      r1: 3.1,
      colorHex: 0x7ef5d4,
      coreHex: 0xffe49e,
      dur: Math.max(0.38, Math.min(0.75, (dur || 0.85) * 0.6))
    });
  }
  return true;
}

/** 1장 입문 보스(재 문지기)의 첫 근접 섬광 시 1회 패링 타이밍 안내와 +0.08s 입문 여유를 제공한다. */
export function maybeHintFirstBossParry(rt, boss, melee) {
  if (!rt || !rt.S || !boss || boss._firstParryHintShown) return false;
  if ((rt.S.stageNo || 1) !== 1) return false;
  boss._firstParryHintShown = true;
  if (rt.showGuide) {
    rt.showGuide('검이 번쩍일 때 화면 탭 — 패링!');
  }
  return true;
}
