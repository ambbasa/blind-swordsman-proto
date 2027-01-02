/* v2/js/modules/combatCore4.js — 전투 핵심 4종 시스템:
   1) 청각 선행 텔레그래프(80~120ms) + 소울라이크 Hold 규격
   2) Mercy Frame 1HP 즉사 방지 생존 + 무적 프레임
   3) 보스 66% / 33% 비주얼 데미지 상태 (균열 / 파손)
   4) HP 15% Desperation Finisher (최후 발악기 + 파훼/탈진 처형 창) */

export const AUDIO_LEAD_SPEC = Object.freeze({
  minLeadSec: 0.08,
  defaultLeadSec: 0.10,
  maxLeadSec: 0.12
});

export const TELEGRAPH_HOLD_SPEC = Object.freeze({
  gold: Object.freeze({ audioLeadSec: 0.10, holdStartSec: 0.42, holdDurSec: 0.24, holdEndSec: 0.66, parryLeadSec: 0.22 }),
  red: Object.freeze({ audioLeadSec: 0.10, holdStartSec: 0.36, holdDurSec: 0.20, holdEndSec: 0.56, parryLeadSec: 0.20 }),
  jade: Object.freeze({ audioLeadSec: 0.10, holdStartSec: 0.40, holdDurSec: 0.22, holdEndSec: 0.62, parryLeadSec: 0.22 }),
  melee: Object.freeze({ audioLeadSec: 0.09, holdStartSec: 0.22, holdDurSec: 0.14, holdEndSec: 0.36, parryLeadSec: 0.22 }),
  desperation: Object.freeze({ audioLeadSec: 0.12, holdStartSec: 0.58, holdDurSec: 0.34, holdEndSec: 0.92, parryLeadSec: 0.26 })
});

export const MERCY_FRAME_CFG = Object.freeze({
  minHpToTrigger: 2,
  clampedHp: 1,
  invulnSec: 0.85,
  cooldownSec: 28,
  maxPerStage: 2,
  slowT: 0.32,
  flashT: 0.65
});

export const BOSS_DAMAGE_TIERS = Object.freeze([
  Object.freeze({
    tier: 0, id: 'intact', label: '온전', threshold: 1.0,
    emissiveHex: 0x000000, emissiveIntensity: 0, roughnessAdd: 0,
    rimHex: null, rimOp: null, sparkHex: 0xffb862, sparkCount: 0
  }),
  Object.freeze({
    tier: 1, id: 'cracked', label: '균열', threshold: 0.66,
    emissiveHex: 0xff5a28, emissiveIntensity: 0.28, roughnessAdd: 0.08,
    rimHex: 0xff6b38, rimOp: 0.80, sparkHex: 0xff7a38, sparkCount: 16
  }),
  Object.freeze({
    tier: 2, id: 'fractured', label: '파손', threshold: 0.33,
    emissiveHex: 0xff2238, emissiveIntensity: 0.56, roughnessAdd: 0.16,
    rimHex: 0xff2442, rimOp: 0.94, sparkHex: 0xff3048, sparkCount: 26
  })
]);

export const DESPERATION_CFG = Object.freeze({
  hpRatio: 0.15,
  audioLeadSec: 0.12,
  telegraphDurSec: 1.15,
  burstWaves: 2,
  waveIntervalSec: 0.42,
  followThroughSec: 0.35,
  burstRadius: 6.4,
  dmg: 28,
  postPunishSec: 3.0
});

const PARRY_PAT_IDS = Object.freeze({ kiai: 1, rhythm: 1 });
const ZONE_PAT_IDS = Object.freeze({
  donut: 1, pizza: 1, crossSlash: 1, meteor: 1, slam: 1, gaze: 1,
  wardRing: 1, safetyDance: 1, vortexPull: 1, laserSweep: 1, losBlast: 1
});

export function getTelegraphHoldSpec(color, id) {
  if (color === 'desperation' || id === 'desperation') return TELEGRAPH_HOLD_SPEC.desperation;
  if (color === 'melee' || id === 'melee') return TELEGRAPH_HOLD_SPEC.melee;
  if (color === 'gold' || PARRY_PAT_IDS[id]) return TELEGRAPH_HOLD_SPEC.gold;
  if (color === 'jade') return TELEGRAPH_HOLD_SPEC.jade;
  return TELEGRAPH_HOLD_SPEC.red;
}

/** 1) 청각 선행 텔레그래프 발동: 소리를 80~120ms 먼저 울리고 Hold 규격 상태를 고정한다. */
export function triggerAudioLeadTelegraph(rt, z, color, id) {
  if (!z) return null;
  const spec = getTelegraphHoldSpec(color, id);
  const audio = rt && rt.audio;
  if (audio) {
    if (color === 'desperation' || id === 'desperation') {
      if (audio.gong) audio.gong();
      if (audio.drum) audio.drum();
    } else if (PARRY_PAT_IDS[id]) {
      if (audio.gong) audio.gong();
    } else if (ZONE_PAT_IDS[id] || color === 'red') {
      if (audio.drum) audio.drum();
    } else if (color === 'gold' && audio.gong) {
      audio.gong();
    } else if (color === 'melee') {
      if (audio.teleCue) audio.teleCue('danger');
      else if (audio.whiff) audio.whiff(true);
    } else if (audio.bell) {
      audio.bell(0, z.shape);
    }
  }
  const hold = {
    color: color || 'red',
    id: id || null,
    audioLeadSec: spec.audioLeadSec,
    holdStartSec: spec.holdStartSec,
    holdDurSec: spec.holdDurSec,
    holdEndSec: spec.holdEndSec,
    parryLeadSec: spec.parryLeadSec,
    elapsed: 0,
    stage: 'audio_lead',
    visualReady: false,
    holdFlashFired: false,
    inHold: false,
    active: true
  };
  z.telegraphHold = hold;
  z.cue = {
    c: color || 'red',
    id: id || null,
    t: 0,
    audioLeadSec: spec.audioLeadSec,
    holdStartSec: spec.holdStartSec,
    holdEndSec: spec.holdEndSec,
    visualReady: false,
    stage: 'audio_lead'
  };
  return hold;
}

/** 1) 매 프레임 결정론적 진행: audio_lead -> windup(시각 점등) -> hold(정지 예고) -> release. */
export function stepTelegraphHold(rt, z, dt) {
  if (!z || !z.telegraphHold || !z.telegraphHold.active) return null;
  const h = z.telegraphHold;
  const stepDt = Math.max(0, dt || 0);
  h.elapsed += stepDt;
  if (z.cue) z.cue.t = h.elapsed;

  if (!h.visualReady && h.elapsed >= h.audioLeadSec) {
    h.visualReady = true;
    h.stage = 'windup';
    if (z.cue) { z.cue.visualReady = true; z.cue.stage = 'windup'; }
    const audio = rt && rt.audio;
    if (audio) {
      if (PARRY_PAT_IDS[h.id] && audio.bell) audio.bell(0, 'bolt');
      else if ((ZONE_PAT_IDS[h.id] || h.color === 'red') && audio.whiff) audio.whiff(true);
    }
    const vfx = rt && rt.three && rt.three.vfx3d;
    if (vfx && vfx.spawnShockRing) {
      const hex = h.color === 'gold' ? 0xffd268 : (h.color === 'jade' ? 0x62f2c8 : (h.color === 'desperation' ? 0xff2848 : 0xff5a3c));
      vfx.spawnShockRing(z.x || 0, z.z || 0, { r0: 0.45, r1: 2.6, colorHex: hex, dur: 0.24 });
    }
  }

  if (h.elapsed >= h.holdStartSec && h.elapsed < h.holdEndSec) {
    h.stage = 'hold';
    h.inHold = true;
    if (z.cue) z.cue.stage = 'hold';
    if (!h.holdFlashFired) {
      h.holdFlashFired = true;
      const audio = rt && rt.audio;
      if (audio && audio.bell) audio.bell(0, h.color === 'desperation' ? 'bolt' : 'vline');
    }
  } else if (h.elapsed >= h.holdEndSec) {
    h.stage = 'release';
    h.inHold = false;
    h.active = false;
    if (z.cue) z.cue.stage = 'release';
  }
  return h;
}

export function enforceTelegraphHoldFloor(z, baseDurSec) {
  const h = z && z.telegraphHold;
  if (!h) return baseDurSec;
  return Math.max(baseDurSec || 0, h.holdEndSec + 0.08);
}

/** 2) Mercy Frame: HP > 1 상태에서 치명타를 맞으면 1HP로 1회 생존 + 무적 프레임을 부여한다. */
export function tryApplyMercyFrame(rt, hpBefore, dmg) {
  const S = rt && rt.S;
  if (!S) return { triggered: false };
  const before = Number(hpBefore) || 0;
  const dealt = Math.max(0, Number(dmg) || 0);
  if (before < MERCY_FRAME_CFG.minHpToTrigger) return { triggered: false, reason: 'low_hp' };
  if (before - dealt > 0) return { triggered: false, reason: 'non_lethal' };
  if ((S.mercyCd || 0) > 0) return { triggered: false, reason: 'cooldown' };
  if ((S.mercyCount || 0) >= MERCY_FRAME_CFG.maxPerStage) return { triggered: false, reason: 'exhausted' };

  S.hp = MERCY_FRAME_CFG.clampedHp;
  S.deathWhy = null;
  S.mercyInvulnT = MERCY_FRAME_CFG.invulnSec;
  S.iframe = Math.max(S.iframe || 0, MERCY_FRAME_CFG.invulnSec);
  S.hitIframe = Math.max(S.hitIframe || 0, MERCY_FRAME_CFG.invulnSec);
  S.mercyCd = MERCY_FRAME_CFG.cooldownSec;
  S.mercyCount = (S.mercyCount || 0) + 1;
  S.mercyFlashT = MERCY_FRAME_CFG.flashT;
  S.slowT = Math.max(S.slowT || 0, MERCY_FRAME_CFG.slowT);

  if (rt.spawnFloater && S.hero) rt.spawnFloater(S.hero.x, S.hero.z, '생사일발!', 'gold');
  if (rt.showJudge) rt.showJudge('회피!');
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  const vfx = rt.three && rt.three.vfx3d;
  if (vfx && vfx.spawnShockRing && S.hero) {
    vfx.spawnShockRing(S.hero.x, S.hero.z, { r0: 0.4, r1: 3.4, colorHex: 0xff3c58, coreHex: 0xfff0e4, dur: 0.45 });
  }
  if (rt.telemetry && rt.telemetry.event) {
    rt.telemetry.event('mercy_frame', { stage: S.stageNo || 1, count: S.mercyCount, dmg: dealt });
  }
  return {
    triggered: true,
    clampedHp: MERCY_FRAME_CFG.clampedHp,
    invulnSec: MERCY_FRAME_CFG.invulnSec,
    remainingCharges: Math.max(0, MERCY_FRAME_CFG.maxPerStage - S.mercyCount)
  };
}

export function stepMercyTimers(S, dt) {
  if (!S) return;
  const d = Math.max(0, dt || 0);
  if ((S.mercyInvulnT || 0) > 0) S.mercyInvulnT = Math.max(0, S.mercyInvulnT - d);
  if ((S.mercyFlashT || 0) > 0) S.mercyFlashT = Math.max(0, S.mercyFlashT - d);
  if ((S.mercyCd || 0) > 0) S.mercyCd = Math.max(0, S.mercyCd - d);
}

/** 3) 보스 66% / 33% 비주얼 데미지 티어 계산 (0: 온전, 1: 균열 <=66%, 2: 파손 <=33%). */
export function evaluateBossDamageTier(hp, maxHp) {
  const denom = Math.max(1, Number(maxHp) || 1);
  const ratio = Math.max(0, Number(hp) || 0) / denom;
  if (ratio <= BOSS_DAMAGE_TIERS[2].threshold) return 2;
  if (ratio <= BOSS_DAMAGE_TIERS[1].threshold) return 1;
  return 0;
}

function applyMeshDamageMaterial(obj, spec) {
  if (!obj || typeof obj.traverse !== 'function') return 0;
  let updated = 0;
  obj.traverse(function (node) {
    if (!node || !node.isMesh || !node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m) continue;
      const ud = m.userData || (m.userData = {});
      if (m.emissive && typeof m.emissive.setHex === 'function') {
        if (ud._baseEmissiveIntensity == null) ud._baseEmissiveIntensity = m.emissiveIntensity || 0;
        m.emissive.setHex(spec.emissiveHex);
        m.emissiveIntensity = Math.max(ud._baseEmissiveIntensity, spec.emissiveIntensity);
        updated++;
      }
      if (typeof m.roughness === 'number') {
        if (ud._baseRoughness == null) ud._baseRoughness = m.roughness;
        m.roughness = Math.min(0.98, ud._baseRoughness + spec.roughnessAdd);
      }
    }
  });
  return updated;
}

export function syncBossVisualDamageState(rt, z) {
  if (!z || !z.alive) return { changed: false, prevTier: 0, nextTier: 0, spec: BOSS_DAMAGE_TIERS[0] };
  const prevTier = z.dmgTier || 0;
  const computed = evaluateBossDamageTier(z.hp, z.maxHp);
  const nextTier = Math.max(prevTier, computed);
  const spec = BOSS_DAMAGE_TIERS[nextTier] || BOSS_DAMAGE_TIERS[0];
  if (nextTier <= prevTier) {
    if (z.dmgTier == null) {
      z.dmgTier = nextTier;
      z.dmgStateId = spec.id;
      z.dmgStateLabel = spec.label;
    }
    return { changed: false, prevTier: prevTier, nextTier: nextTier, spec: spec };
  }

  z.dmgTier = nextTier;
  z.dmgStateId = spec.id;
  z.dmgStateLabel = spec.label;
  z.dmgPulseT = 0.75;

  const matsUpdated = applyMeshDamageMaterial(z.obj, spec);
  if (z.obj && z.obj.userData) {
    const ud = z.obj.userData;
    if (ud.m3d) {
      ud.m3d.dmgTier = nextTier;
      if (ud.m3d.glb) ud.m3d.glb.dmgTier = nextTier;
    }
    if (spec.rimHex != null && ud.rim && ud.rim.material && ud.rim.material.color && typeof ud.rim.material.color.setHex === 'function') {
      ud.rim.material.color.setHex(spec.rimHex);
      ud.rim.material.opacity = spec.rimOp;
      ud.rimHex = spec.rimHex;
      ud.rimOp = spec.rimOp;
    }
  }

  if (rt && rt.S) {
    rt.S.hitstop = Math.max(rt.S.hitstop || 0, nextTier === 2 ? 0.11 : 0.08);
    rt.S.shake = Math.max(rt.S.shake || 0, nextTier === 2 ? 0.65 : 0.42);
  }
  const vfx = rt && rt.three && rt.three.vfx3d;
  if (vfx) {
    if (vfx.spawnImpactBurst) {
      vfx.spawnImpactBurst(z.x || 0, z.z || 0, {
        radius: nextTier === 2 ? 4.4 : 3.2,
        colorHex: spec.sparkHex,
        coreHex: 0xffe8c4,
        ring: true,
        sparkCount: spec.sparkCount,
        debrisCount: nextTier === 2 ? 12 : 6,
        smokeTint: 'soot',
        smokeCount: 4
      });
    }
  }
  if (rt && rt.audio && rt.audio.drum) rt.audio.drum();
  if (rt && rt.spawnFloater) {
    rt.spawnFloater(z.x || 0, z.z || 0, nextTier === 1 ? '갑주 균열!' : '형체 파손!', 'gold');
  }
  if (rt && rt.telemetry && rt.telemetry.event) {
    rt.telemetry.event('boss_damage_tier', { tier: nextTier, id: spec.id, hpRatio: +(z.hp / Math.max(1, z.maxHp)).toFixed(3) });
  }
  return { changed: true, prevTier: prevTier, nextTier: nextTier, spec: spec, matsUpdated: matsUpdated };
}

/** 4) HP 15% Desperation Finisher 발동 조건 확인 및 개시. */
export function tryStartDesperationFinisher(rt, z) {
  if (!rt || !rt.S || !z || !z.alive || z.desperationTriggered) return false;
  if (z.hp <= 0.001) return false;
  if (z.trial || z.inkRite || z.signature) return false;
  if (z.state === 'execution' || z.state === 'groggy' || z.state === 'desperation') return false;
  const ratio = z.hp / Math.max(1, z.maxHp || 1);
  if (ratio > DESPERATION_CFG.hpRatio) return false;

  z.desperationTriggered = true;
  z.desperationActive = true;
  z.state = 'desperation';
  z.stateT = 0;
  z.pat = 'desperation';
  z.melee = null;
  z.desperation = {
    phase: 'telegraph',
    wavesFired: 0,
    waveT: 0,
    followT: 0,
    hitCount: 0,
    dodged: false,
    telegraphDur: DESPERATION_CFG.telegraphDurSec
  };

  triggerAudioLeadTelegraph(rt, z, 'desperation', 'desperation');
  rt.S.slowT = Math.max(rt.S.slowT || 0, 0.28);
  rt.S.shake = Math.max(rt.S.shake || 0, 0.45);
  if (rt.showJudge) rt.showJudge('간파!');
  const vfx = rt.three && rt.three.vfx3d;
  if (vfx && vfx.spawnSwirl) {
    vfx.spawnSwirl(z.x || 0, z.z || 0, { r0: 6.2, r1: 0.9, accentHex: 0xff2848, dur: DESPERATION_CFG.telegraphDurSec });
  }
  if (rt.telemetry && rt.telemetry.event) {
    rt.telemetry.event('boss_desperation_start', { stage: rt.S.stageNo || 1, hpRatio: +ratio.toFixed(3) });
  }
  return true;
}

/** 4) Desperation Finisher 진행: 예고(Hold) -> 2연속 충격파 -> 파훼/탈진 3초 그로기 처형 창. */
export function stepDesperationFinisher(rt, z, dt, helpers) {
  if (!rt || !rt.S || !z || z.state !== 'desperation' || !z.desperation) return false;
  const d = z.desperation;
  const h = helpers || {};
  const stepDt = Math.max(0, dt || 0);

  if (d.phase === 'telegraph') {
    if (z.stateT >= d.telegraphDur) {
      d.phase = 'burst';
      d.waveT = DESPERATION_CFG.waveIntervalSec;
    }
    return true;
  }

  if (d.phase === 'burst') {
    d.waveT += stepDt;
    if (d.wavesFired < DESPERATION_CFG.burstWaves && d.waveT >= DESPERATION_CFG.waveIntervalSec) {
      d.waveT = 0;
      d.wavesFired += 1;
      const vfx = rt.three && rt.three.vfx3d;
      if (vfx) {
        if (vfx.spawnShockRing) {
          vfx.spawnShockRing(z.x || 0, z.z || 0, {
            r0: 0.8, r1: DESPERATION_CFG.burstRadius,
            colorHex: d.wavesFired === 1 ? 0xff2848 : 0xffb84c,
            coreHex: 0xfff2dc, dur: 0.42
          });
        }
        if (vfx.spawnImpactBurst) {
          vfx.spawnImpactBurst(z.x || 0, z.z || 0, {
            radius: DESPERATION_CFG.burstRadius * 0.78,
            colorHex: 0xff364c, coreHex: 0xffe4b8,
            ring: true, sparkCount: 22, debrisCount: 10, smokeTint: 'soot', smokeCount: 5
          });
        }
      }
      if (rt.audio) {
        if (rt.audio.explode) rt.audio.explode();
        else if (rt.audio.drum) rt.audio.drum();
      }
      rt.S.shake = Math.max(rt.S.shake || 0, 0.75);

      const hero = rt.S.hero;
      if (hero) {
        const distFn = rt.dist || function (a, b) { return Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0)); };
        const hd = distFn(z, hero);
        const escapeDash = !!(!(rt.S.lastDash && rt.S.lastDash.exhausted) && rt.S.dash && rt.S.dash.to && distFn(z, rt.S.dash.to) > DESPERATION_CFG.burstRadius);
        if (hd <= DESPERATION_CFG.burstRadius) {
          if (escapeDash) {
            if (!d.dodged) {
              d.dodged = true;
              if (h.bossJustDodge) h.bossJustDodge(z);
            }
          } else if ((rt.S.hitIframe || 0) <= 0 && (rt.S.mercyInvulnT || 0) <= 0) {
            const hurtOk = h.heroHurtForce
              ? h.heroHurtForce(DESPERATION_CFG.dmg, '보스의 최후 발악기에 피격되었습니다.', { vuln: true })
              : false;
            if (hurtOk) d.hitCount += 1;
          }
        }
      }
    }

    if (d.wavesFired >= DESPERATION_CFG.burstWaves) {
      d.followT += stepDt;
      if (d.followT >= DESPERATION_CFG.followThroughSec) {
        const clean = d.hitCount === 0;
        z.desperationActive = false;
        z.desperation = null;
        z.state = 'groggy';
        z.stateT = 0;
        z.groggyDur = DESPERATION_CFG.postPunishSec;
        z.openUntil = (rt.S.elapsed || 0) + DESPERATION_CFG.postPunishSec;
        z.poise = 0;
        if (h.triggerBossPunishWindow) h.triggerBossPunishWindow(rt, z, DESPERATION_CFG.postPunishSec);
        if (clean && rt.addCharge) rt.addCharge(20);
        if (rt.audio && rt.audio.gong) rt.audio.gong();
        if (rt.showJudge) { if (clean) rt.showJudge('파훼!'); else rt.showJudge('빈틈!'); }
        if (rt.telemetry && rt.telemetry.event) {
          rt.telemetry.event('boss_desperation_end', { stage: rt.S.stageNo || 1, clean: clean, hits: d.hitCount });
        }
      }
    }
    return true;
  }

  return true;
}
