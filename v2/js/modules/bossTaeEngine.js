/* v2/js/modules/bossTaeEngine.js — Shared Soulslike TAE engine for Tier 1 finale bosses.
 * Pure scalar/quaternion math (Zero-GC, Node-testable without bare 'three' import).
 * Covers: dokkaebi_boss, gumiho_boss, jeoseung_boss, imugi_king_boss.
 */
import { MOTION_META } from '../data/motionMeta.generated.js?v=v718';
import { bossTurnKey } from './bossTurnRate.js?v=v718';
import { clamp01 } from './mathUtil.js?v=v718';
import { DOKKAEBI_KANABO_LOCAL, DOKKAEBI_TAE_MOVES, resolveDokkaebiMoveKey } from './dokkaebiAttackTae.js?v=v718';

const MIN_ELBOW_BEND_RAD = 14 * Math.PI / 180;
const MAX_ARM_IK_STEP_RAD = 38 * Math.PI / 180;
const MAX_FORE_IK_STEP_RAD = 42 * Math.PI / 180;
const DOKKAEBI_CLIP_TO_MOVE = Object.freeze({
  slam: 'kanabo_overhead_slam',
  attackbackhand: 'kanabo_backhand_sweep',
  attackuppercut: 'kanabo_earth_uppercut',
  attackthrust: 'kanabo_ram_thrust',
  attackcombo2: 'kanabo_double_cleave',
  attackleapslam: 'kanabo_meteor_leap',
  attackwhirlwind: 'kanabo_hurricane_spin',
  attackrampage3: 'kanabo_berserk_rampage3',
  attackantlerrush: 'kanabo_antler_rush',
  attackoverheadslam: 'kanabo_mocap_overhead_slam',
  cast: 'kanabo_spell_cast'
});

function _metaDur(bossKey, clip, fallback) {
  const m = MOTION_META && MOTION_META.bossClipMarks && MOTION_META.bossClipMarks[bossKey];
  const c = m && m[clip];
  return (c && Number.isFinite(c.dur) && c.dur > 0) ? c.dur : fallback;
}

function _hydrateMoves(bossKey, rawMoves) {
  const out = {};
  const keys = Object.keys(rawMoves);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const mv = rawMoves[k];
    out[k] = Object.freeze(Object.assign({}, mv, {
      clipDur: _metaDur(bossKey, mv.clip, mv.clipDur || 2.0),
      hitWindows: mv.hitWindows ? Object.freeze(mv.hitWindows.map((w) => Object.freeze([w[0], w[1]]))) : null
    }));
  }
  return Object.freeze(out);
}

const GUMIHO_MOVES = _hydrateMoves('gumiho_boss', {
  gumiho_fan_twin_slash: {
    label: 'twin fan slash', clip: 'attack', clipDur: 2.667,
    trackEnd: 0.24, holdStart: 0.24, holdEnd: 0.36, hitStart: 0.40, hitEnd: 0.67,
    hitWindows: [[0.40, 0.51], [0.56, 0.67]],
    parryStart: 0.35, parryEnd: 0.520, comboStart: 0.72, comboEnd: 0.91,
    rateTrack: 1.02, rateHold: 0.24, rateBurst: 2.32, rateRecover: 0.80,
    lungeMaxM: 1.75, hitstopSec: 0.068, dmgMul: 0.82, poiseDmg: 1.30
  },
  gumiho_delayed_fox_cleave: {
    label: 'delayed fox cleave', branchKind: 'delayed_cleave', clip: 'attack', clipDur: 2.667,
    trackEnd: 0.23, holdStart: 0.23, holdEnd: 0.40, hitStart: 0.44, hitEnd: 0.61,
    parryStart: 0.39, parryEnd: 0.540, comboStart: 0.70, comboEnd: 0.90,
    rateTrack: 0.94, rateHold: 0.16, rateBurst: 2.46, rateRecover: 0.76,
    lungeMaxM: 2.05, hitstopSec: 0.080, dmgMul: 1.05, poiseDmg: 1.65
  },
  gumiho_whirl_fan_sweep: {
    label: 'whirl fan sweep', branchKind: 'spin_sweep', clip: 'attack', clipDur: 2.667,
    trackEnd: 0.22, holdStart: 0.22, holdEnd: 0.34, hitStart: 0.36, hitEnd: 0.68,
    hitWindows: [[0.36, 0.48], [0.55, 0.68]],
    parryStart: 0.33, parryEnd: 0.490, comboStart: 0.73, comboEnd: 0.91,
    rateTrack: 1.00, rateHold: 0.23, rateBurst: 2.28, rateRecover: 0.78,
    lungeMaxM: 1.85, hitstopSec: 0.072, dmgMul: 0.92, poiseDmg: 1.40
  },
  gumiho_fox_lunge_feint: {
    label: 'fox lunge feint', branchKind: 'lunge_thrust', clip: 'attack', clipDur: 2.667,
    trackEnd: 0.22, holdStart: 0.22, holdEnd: 0.34, hitStart: 0.39, hitEnd: 0.56,
    parryStart: 0.34, parryEnd: 0.500, comboStart: 0.68, comboEnd: 0.88,
    rateTrack: 1.04, rateHold: 0.22, rateBurst: 2.42, rateRecover: 0.80,
    lungeMaxM: 2.40, hitstopSec: 0.074, dmgMul: 0.98, poiseDmg: 1.50
  },
  gumiho_nine_tail_slam: {
    label: 'nine tail slam', clip: 'slam', clipDur: 3.625,
    trackEnd: 0.18, holdStart: 0.18, holdEnd: 0.26, hitStart: 0.27, hitEnd: 0.44,
    parryStart: 0.24, parryEnd: 0.380, comboStart: 0.64, comboEnd: 0.88,
    rateTrack: 0.92, rateHold: 0.18, rateBurst: 2.24, rateRecover: 0.72,
    lungeMaxM: 1.95, hitstopSec: 0.088, dmgMul: 1.12, poiseDmg: 1.85
  }
});

const JEOSEUNG_MOVES = _hydrateMoves('jeoseung_boss', {
  jeoseung_reaper_harvest: {
    label: 'reaper harvest', clip: 'attack', clipDur: 3.167,
    trackEnd: 0.22, holdStart: 0.22, holdEnd: 0.35, hitStart: 0.41, hitEnd: 0.59,
    parryStart: 0.36, parryEnd: 0.520, comboStart: 0.69, comboEnd: 0.90,
    rateTrack: 0.96, rateHold: 0.19, rateBurst: 2.42, rateRecover: 0.76,
    lungeMaxM: 2.15, hitstopSec: 0.086, dmgMul: 0.92, poiseDmg: 1.70
  },
  jeoseung_delayed_behead: {
    label: 'delayed behead', branchKind: 'delayed_cleave', clip: 'attack', clipDur: 3.167,
    trackEnd: 0.21, holdStart: 0.21, holdEnd: 0.39, hitStart: 0.43, hitEnd: 0.60,
    parryStart: 0.38, parryEnd: 0.540, comboStart: 0.70, comboEnd: 0.90,
    rateTrack: 0.92, rateHold: 0.13, rateBurst: 2.55, rateRecover: 0.70,
    lungeMaxM: 2.35, hitstopSec: 0.098, dmgMul: 1.12, poiseDmg: 2.05
  },
  jeoseung_wraith_spin_reap: {
    label: 'wraith spin reap', branchKind: 'spin_sweep', clip: 'attack', clipDur: 3.167,
    trackEnd: 0.22, holdStart: 0.22, holdEnd: 0.34, hitStart: 0.38, hitEnd: 0.69,
    hitWindows: [[0.38, 0.50], [0.58, 0.69]],
    parryStart: 0.34, parryEnd: 0.500, comboStart: 0.74, comboEnd: 0.91,
    rateTrack: 0.98, rateHold: 0.20, rateBurst: 2.36, rateRecover: 0.74,
    lungeMaxM: 2.05, hitstopSec: 0.082, dmgMul: 0.96, poiseDmg: 1.75
  },
  jeoseung_soul_hook_lunge: {
    label: 'soul hook lunge', branchKind: 'lunge_thrust', clip: 'attack', clipDur: 3.167,
    trackEnd: 0.20, holdStart: 0.20, holdEnd: 0.32, hitStart: 0.37, hitEnd: 0.55,
    parryStart: 0.32, parryEnd: 0.480, comboStart: 0.68, comboEnd: 0.89,
    rateTrack: 1.02, rateHold: 0.19, rateBurst: 2.48, rateRecover: 0.78,
    lungeMaxM: 2.65, hitstopSec: 0.084, dmgMul: 1.04, poiseDmg: 1.85
  },
  jeoseung_judgment_guillotine: {
    label: 'judgment guillotine', clip: 'slam', clipDur: 2.167,
    trackEnd: 0.20, holdStart: 0.20, holdEnd: 0.34, hitStart: 0.38, hitEnd: 0.56,
    parryStart: 0.33, parryEnd: 0.490, comboStart: 0.68, comboEnd: 0.90,
    rateTrack: 0.90, rateHold: 0.16, rateBurst: 2.40, rateRecover: 0.68,
    lungeMaxM: 2.25, hitstopSec: 0.104, dmgMul: 1.20, poiseDmg: 2.20
  }
});

const IMUGI_MOVES = _hydrateMoves('imugi_king_boss', {
  imugi_tidal_trident_cleave: {
    label: 'tidal trident cleave', clip: 'attack', clipDur: 2.250,
    trackEnd: 0.21, holdStart: 0.21, holdEnd: 0.34, hitStart: 0.39, hitEnd: 0.57,
    parryStart: 0.34, parryEnd: 0.500, comboStart: 0.69, comboEnd: 0.90,
    rateTrack: 0.92, rateHold: 0.17, rateBurst: 2.32, rateRecover: 0.70,
    lungeMaxM: 2.50, hitstopSec: 0.092, dmgMul: 0.96, poiseDmg: 1.90
  },
  imugi_delayed_dragon_impale: {
    label: 'delayed dragon impale', branchKind: 'delayed_cleave', clip: 'attack', clipDur: 2.250,
    trackEnd: 0.21, holdStart: 0.21, holdEnd: 0.38, hitStart: 0.42, hitEnd: 0.60,
    parryStart: 0.37, parryEnd: 0.530, comboStart: 0.70, comboEnd: 0.90,
    rateTrack: 0.88, rateHold: 0.13, rateBurst: 2.52, rateRecover: 0.66,
    lungeMaxM: 2.85, hitstopSec: 0.102, dmgMul: 1.15, poiseDmg: 2.15
  },
  imugi_maelstrom_tail_sweep: {
    label: 'maelstrom tail sweep', branchKind: 'spin_sweep', clip: 'attack', clipDur: 2.250,
    trackEnd: 0.22, holdStart: 0.22, holdEnd: 0.33, hitStart: 0.35, hitEnd: 0.68,
    hitWindows: [[0.35, 0.47], [0.56, 0.68]],
    parryStart: 0.32, parryEnd: 0.480, comboStart: 0.73, comboEnd: 0.91,
    rateTrack: 0.94, rateHold: 0.19, rateBurst: 2.35, rateRecover: 0.72,
    lungeMaxM: 2.40, hitstopSec: 0.086, dmgMul: 1.00, poiseDmg: 1.95
  },
  imugi_abyssal_surge_thrust: {
    label: 'abyssal surge thrust', branchKind: 'lunge_thrust', clip: 'attack', clipDur: 2.250,
    trackEnd: 0.19, holdStart: 0.19, holdEnd: 0.31, hitStart: 0.36, hitEnd: 0.54,
    parryStart: 0.31, parryEnd: 0.470, comboStart: 0.67, comboEnd: 0.88,
    rateTrack: 0.96, rateHold: 0.17, rateBurst: 2.46, rateRecover: 0.72,
    lungeMaxM: 3.05, hitstopSec: 0.094, dmgMul: 1.08, poiseDmg: 2.05
  },
  imugi_heaven_split_slam: {
    label: 'heaven split slam', clip: 'slam', clipDur: 2.417,
    trackEnd: 0.32, holdStart: 0.32, holdEnd: 0.46, hitStart: 0.50, hitEnd: 0.66,
    parryStart: 0.45, parryEnd: 0.590, comboStart: 0.72, comboEnd: 0.92,
    rateTrack: 0.86, rateHold: 0.15, rateBurst: 2.40, rateRecover: 0.64,
    lungeMaxM: 2.70, hitstopSec: 0.110, dmgMul: 1.24, poiseDmg: 2.40
  }
});

const SHARED_2H_CLIPS = Object.freeze({
  attack: 1, slam: 1, attackbackhand: 1, attackcombo2: 1,
  attackleapslam: 1, attackthrust: 1, attackwhirlwind: 1, idle: 1, walk: 1
});
const ARCHETYPE_TAE_CADENCE = Object.freeze({
  heavy: Object.freeze({
    rateTrack: 0.90, rateHold: 0.16, rateBurst: 2.32, rateRecover: 0.68,
    lungeMaxM: 2.20, hitstopSec: 0.094, dmgMul: 1.00, poiseDmg: 1.95,
    holdExtra: 0.05, activeSpan: 0.18, dualSweep: false
  }),
  duelist: Object.freeze({
    rateTrack: 1.02, rateHold: 0.21, rateBurst: 2.50, rateRecover: 0.78,
    lungeMaxM: 2.15, hitstopSec: 0.078, dmgMul: 0.90, poiseDmg: 1.50,
    holdExtra: 0.02, activeSpan: 0.17, dualSweep: true
  }),
  caster: Object.freeze({
    rateTrack: 0.98, rateHold: 0.21, rateBurst: 2.34, rateRecover: 0.76,
    lungeMaxM: 1.80, hitstopSec: 0.072, dmgMul: 0.86, poiseDmg: 1.35,
    holdExtra: 0.03, activeSpan: 0.18, dualSweep: false
  }),
  beast: Object.freeze({
    rateTrack: 0.94, rateHold: 0.17, rateBurst: 2.40, rateRecover: 0.72,
    lungeMaxM: 2.55, hitstopSec: 0.090, dmgMul: 0.96, poiseDmg: 1.85,
    holdExtra: 0.04, activeSpan: 0.19, dualSweep: true
  })
});

const TIER23_BOSS_META = Object.freeze({
  ash_gatekeeper_midboss: { arch: 'heavy', hiltY: 0.45, tipY: 1.75, tipZ: 0, bladeRadius: 0.62, sparkColor: 0xff4e24, dualSlot: false, gripY: 0.28 },
  gate_wraith_midboss: { arch: 'heavy', hiltY: 0.38, tipY: 1.82, tipZ: 0, bladeRadius: 0.64, sparkColor: 0xb266ff, dualSlot: false, gripY: 0.26 },
  bell_pagoda_midboss: { arch: 'heavy', hiltY: 0.50, tipY: 1.85, tipZ: 0, bladeRadius: 0.66, sparkColor: 0x52e8c8, dualSlot: false, gripY: 0.30 },
  obsidian_general_midboss: { arch: 'heavy', hiltY: 0.95, tipY: 2.25, tipZ: 0, bladeRadius: 0.66, sparkColor: 0x52ecd0, dualSlot: false, gripY: 0.42 },
  dungeon_vault: { arch: 'heavy', hiltY: 0.55, tipY: 1.85, tipZ: 0, bladeRadius: 0.66, sparkColor: 0xffd24a, dualSlot: false, gripY: 0.30 },
  dungeon_furnace: { arch: 'heavy', hiltY: 0.60, tipY: 1.78, tipZ: 0, bladeRadius: 0.68, sparkColor: 0xff5a24, dualSlot: false, gripY: 0.32 },
  bamboo_wailer_midboss: { arch: 'duelist', hiltY: 0.35, tipY: 1.24, tipZ: 0, bladeRadius: 0.56, sparkColor: 0x52e8c8, dualSlot: true, gripY: null },
  bloodstone_priest_midboss: { arch: 'duelist', hiltY: 1.05, tipY: 2.25, tipZ: 0, bladeRadius: 0.60, sparkColor: 0xff3a24, dualSlot: false, gripY: 0.42 },
  abyss_warden_midboss: { arch: 'duelist', hiltY: 0.50, tipY: 1.85, tipZ: 0, bladeRadius: 0.62, sparkColor: 0xb45cff, dualSlot: false, gripY: 0.28 },
  dungeon_trial_flash: { arch: 'duelist', hiltY: 0.30, tipY: 1.42, tipZ: 0, bladeRadius: 0.56, sparkColor: 0x8ce4ff, dualSlot: true, gripY: null },
  dungeon_trial_shadow: { arch: 'duelist', hiltY: 0.16, tipY: 0.72, tipZ: 0, bladeRadius: 0.52, sparkColor: 0xb266ff, dualSlot: true, gripY: null },
  frost_monk_midboss: { arch: 'caster', hiltY: 0.95, tipY: 2.15, tipZ: 0, bladeRadius: 0.60, sparkColor: 0x7ce0ff, dualSlot: false, gripY: 0.40 },
  bloodmoon_archer_midboss: { arch: 'caster', hiltY: 0.25, tipY: 1.55, tipZ: 0, bladeRadius: 0.54, sparkColor: 0xff3a2e, dualSlot: false, gripY: null },
  oblivion_oar_midboss: { arch: 'caster', hiltY: 1.05, tipY: 2.30, tipZ: 0, bladeRadius: 0.60, sparkColor: 0xa858ff, dualSlot: false, gripY: 0.40 },
  dungeon_archive: { arch: 'caster', hiltY: 1.15, tipY: 2.35, tipZ: 0, bladeRadius: 0.62, sparkColor: 0x52e8c8, dualSlot: false, gripY: null },
  dungeon_trial_flame: { arch: 'caster', hiltY: 0.14, tipY: 0.72, tipZ: 0, bladeRadius: 0.54, sparkColor: 0xff4e24, dualSlot: true, gripY: null },
  dungeon_trial_frost: { arch: 'caster', hiltY: 1.10, tipY: 1.62, tipZ: 0.74, bladeRadius: 0.62, sparkColor: 0x7ce0ff, dualSlot: false, gripY: null },
  gnarled_treant_midboss: { arch: 'beast', hiltY: 0.90, tipY: 2.15, tipZ: 0, bladeRadius: 0.64, sparkColor: 0xb266ff, dualSlot: false, gripY: 0.38 },
  bone_ferryman_midboss: { arch: 'beast', hiltY: 0.85, tipY: 2.20, tipZ: 0, bladeRadius: 0.64, sparkColor: 0xff4e24, dualSlot: false, gripY: 0.38 },
  dungeon_trial_poison: { arch: 'beast', hiltY: 0.95, tipY: 1.54, tipZ: 0.62, bladeRadius: 0.64, sparkColor: 0x62f042, dualSlot: false, gripY: 0.36 }
});

function _r3(v) { return Math.round(v * 1000) / 1000; }

function _buildArchetypeMove(bossKey, clip, label, branchKind, base, opt) {
  const mk = (MOTION_META && MOTION_META.bossClipMarks && MOTION_META.bossClipMarks[bossKey] && MOTION_META.bossClipMarks[bossKey][clip]) || null;
  const hitRaw = (mk && Number.isFinite(mk.hit)) ? mk.hit : 0.48;
  const windRaw = (mk && Number.isFinite(mk.windEnd)) ? mk.windEnd : hitRaw - 0.16;
  const span = opt.activeSpan || base.activeSpan;
  const hitStart = _r3(Math.max(0.24, Math.min(0.68, hitRaw - span * 0.42)));
  const hitEnd = _r3(Math.max(hitStart + 0.10, Math.min(0.86, hitStart + span)));
  const holdEnd = _r3(Math.max(0.16, Math.min(hitStart - 0.03, windRaw + 0.05)));
  const holdStart = _r3(Math.max(0.06, Math.min(holdEnd - 0.06, holdEnd - (0.09 + base.holdExtra + (opt.holdAdd || 0)))));
  const parryStart = _r3(Math.max(holdStart + 0.02, hitStart - 0.05));
  const parryEnd = _r3(Math.min(hitEnd - 0.01, hitStart + Math.max(0.08, (hitEnd - hitStart) * 0.55)));
  const comboStart = _r3(Math.min(0.90, hitEnd + 0.04));
  const comboEnd = _r3(Math.min(0.96, Math.max(comboStart + 0.05, 0.90)));
  const realSpan = hitEnd - hitStart;
  const hitWindows = opt.twoHit
    ? Object.freeze([
        Object.freeze([hitStart, _r3(hitStart + realSpan * 0.42)]),
        Object.freeze([_r3(hitStart + realSpan * 0.62), hitEnd])
      ])
    : null;
  const mv = {
    label, clip, clipDur: (mk && Number.isFinite(mk.dur) && mk.dur > 0) ? mk.dur : 2.0,
    trackEnd: holdStart, holdStart, holdEnd, hitStart, hitEnd, hitWindows,
    parryStart, parryEnd, comboStart, comboEnd,
    rateTrack: _r3(base.rateTrack + (opt.trackAdd || 0)),
    rateHold: _r3(base.rateHold + (opt.holdRateAdd || 0)),
    rateBurst: _r3(base.rateBurst + (opt.burstAdd || 0)),
    rateRecover: _r3(base.rateRecover + (opt.recoverAdd || 0)),
    lungeMaxM: _r3(base.lungeMaxM + (opt.lungeAdd || 0)),
    hitstopSec: _r3(base.hitstopSec + (opt.hitstopAdd || 0)),
    dmgMul: _r3(base.dmgMul + (opt.dmgAdd || 0)),
    poiseDmg: _r3(base.poiseDmg + (opt.poiseAdd || 0))
  };
  if (branchKind) mv.branchKind = branchKind;
  return Object.freeze(mv);
}

function _attachFinaleMocapMoves(bossKey, arch, baseMoves) {
  const base = ARCHETYPE_TAE_CADENCE[arch];
  const out = Object.assign({}, baseMoves);
  out[bossKey + '_backhand'] = _buildArchetypeMove(bossKey, 'attackbackhand', arch + ' backhand sweep', 'backhand', base, {
    holdAdd: -0.01, burstAdd: 0.06, lungeAdd: -0.10, hitstopAdd: -0.004, dmgAdd: -0.04, poiseAdd: -0.10
  });
  out[bossKey + '_combo2'] = _buildArchetypeMove(bossKey, 'attackcombo2', arch + ' twin combo', 'double_cleave', base, {
    activeSpan: 0.28, twoHit: true, holdAdd: 0.01, burstAdd: 0.04, lungeAdd: 0.15, hitstopAdd: 0.006, dmgAdd: 0.14, poiseAdd: 0.28
  });
  out[bossKey + '_leap_slam'] = _buildArchetypeMove(bossKey, 'attackleapslam', arch + ' leap slam', 'leap_slam', base, {
    activeSpan: Math.max(base.activeSpan, 0.20), holdAdd: 0.03, trackAdd: -0.04, holdRateAdd: -0.03, burstAdd: 0.12, recoverAdd: -0.06,
    lungeAdd: 0.65, hitstopAdd: 0.016, dmgAdd: 0.26, poiseAdd: 0.45
  });
  out[bossKey + '_thrust'] = _buildArchetypeMove(bossKey, 'attackthrust', arch + ' piercing thrust', 'thrust', base, {
    trackAdd: 0.02, burstAdd: 0.14, lungeAdd: 0.55, hitstopAdd: 0.004, dmgAdd: 0.08, poiseAdd: 0.18
  });
  return Object.freeze(out);
}

function _buildTier23Specs() {
  const out = {};
  const keys = Object.keys(TIER23_BOSS_META);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const cfg = TIER23_BOSS_META[k];
    const base = ARCHETYPE_TAE_CADENCE[cfg.arch];
    const defKey = k + '_attack';
    const slamKey = k + '_slam';
    const moves = {};
    moves[defKey] = _buildArchetypeMove(k, 'attack', cfg.arch + ' strike', null, base, {});
    moves[k + '_delayed'] = _buildArchetypeMove(k, 'attack', cfg.arch + ' delayed cleave', 'delayed_cleave', base, {
      holdAdd: 0.04, trackAdd: -0.04, holdRateAdd: -0.05, burstAdd: 0.16, recoverAdd: -0.04,
      lungeAdd: 0.20, hitstopAdd: 0.008, dmgAdd: 0.14, poiseAdd: 0.25
    });
    moves[k + '_spin'] = _buildArchetypeMove(k, 'attack', cfg.arch + ' spin sweep', 'spin_sweep', base, {
      activeSpan: base.dualSweep ? 0.28 : 0.26, twoHit: base.dualSweep,
      burstAdd: -0.06, lungeAdd: -0.10, hitstopAdd: -0.004, dmgAdd: -0.02, poiseAdd: -0.05
    });
    moves[k + '_lunge'] = _buildArchetypeMove(k, 'attack', cfg.arch + ' lunge thrust', 'lunge_thrust', base, {
      trackAdd: 0.02, burstAdd: 0.10, lungeAdd: 0.50, dmgAdd: 0.06, poiseAdd: 0.10
    });
    moves[slamKey] = _buildArchetypeMove(k, 'slam', cfg.arch + ' slam', null, base, {
      activeSpan: Math.max(base.activeSpan, 0.19),
      trackAdd: -0.04, holdRateAdd: -0.02, burstAdd: 0.04, recoverAdd: -0.04,
      lungeAdd: 0.15, hitstopAdd: 0.012, dmgAdd: 0.22, poiseAdd: 0.40
    });
    moves[k + '_backhand'] = _buildArchetypeMove(k, 'attackbackhand', cfg.arch + ' backhand sweep', 'backhand', base, {
      holdAdd: -0.01, burstAdd: 0.06, lungeAdd: -0.10, hitstopAdd: -0.004, dmgAdd: -0.04, poiseAdd: -0.10
    });
    moves[k + '_combo2'] = _buildArchetypeMove(k, 'attackcombo2', cfg.arch + ' twin combo', 'double_cleave', base, {
      activeSpan: 0.28, twoHit: true, holdAdd: 0.01, burstAdd: 0.04, lungeAdd: 0.15, hitstopAdd: 0.006, dmgAdd: 0.14, poiseAdd: 0.28
    });
    moves[k + '_leap_slam'] = _buildArchetypeMove(k, 'attackleapslam', cfg.arch + ' leap slam', 'leap_slam', base, {
      activeSpan: Math.max(base.activeSpan, 0.20), holdAdd: 0.03, trackAdd: -0.04, holdRateAdd: -0.03, burstAdd: 0.12, recoverAdd: -0.06,
      lungeAdd: 0.65, hitstopAdd: 0.016, dmgAdd: 0.26, poiseAdd: 0.45
    });
    moves[k + '_thrust'] = _buildArchetypeMove(k, 'attackthrust', cfg.arch + ' piercing thrust', 'thrust', base, {
      trackAdd: 0.02, burstAdd: 0.14, lungeAdd: 0.55, hitstopAdd: 0.004, dmgAdd: 0.08, poiseAdd: 0.18
    });
    moves[k + '_whirlwind'] = _buildArchetypeMove(k, 'attackwhirlwind', cfg.arch + ' whirlwind sweep', 'whirlwind', base, {
      activeSpan: 0.26, twoHit: base.dualSweep, holdAdd: 0.01, burstAdd: 0.02, lungeAdd: 0.25, hitstopAdd: 0.006, dmgAdd: 0.10, poiseAdd: 0.20
    });
    out[k] = Object.freeze({
      key: k,
      archetype: cfg.arch,
      weapon: Object.freeze({
        hiltY: cfg.hiltY, tipY: cfg.tipY, tipZ: cfg.tipZ,
        bladeRadius: cfg.bladeRadius, sparkColor: cfg.sparkColor, dualSlot: cfg.dualSlot
      }),
      twoHandGrip: cfg.gripY != null
        ? Object.freeze({ gripLocal: Object.freeze([0, cfg.gripY, 0]), weight: 0.74, activeClips: SHARED_2H_CLIPS })
        : null,
      moves: Object.freeze(moves),
      multiHitWindows: null,
      defaultMove: defKey,
      slamMove: slamKey
    });
  }
  return out;
}

export const BOSS_TAE_SPECS = Object.freeze(Object.assign({
  dokkaebi_boss: Object.freeze({
    key: 'dokkaebi_boss',
    archetype: 'heavy',
    weapon: Object.freeze({
      hiltY: DOKKAEBI_KANABO_LOCAL.hiltY,
      tipY: DOKKAEBI_KANABO_LOCAL.tipY,
      tipZ: 0,
      bladeRadius: DOKKAEBI_KANABO_LOCAL.bladeRadius,
      sparkColor: 0xffb84a,
      dualSlot: false
    }),
    twoHandGrip: Object.freeze({
      gripLocal: Object.freeze([0, 0.28, 0]),
      weight: 0.72,
      activeClips: Object.freeze({
        attack: 1, slam: 1, attackbackhand: 1, attackuppercut: 1,
        attackcombo2: 1, attackleapslam: 1, attackrampage3: 1,
        attackoverheadslam: 1, idle: 1, walk: 1
      })
    }),
    moves: DOKKAEBI_TAE_MOVES,
    multiHitWindows: Object.freeze({
      kanabo_double_cleave: Object.freeze([Object.freeze([0.087, 0.13]), Object.freeze([0.231, 0.292]), Object.freeze([0.385, 0.445]), Object.freeze([0.582, 0.625])]),
      kanabo_spell_cast: Object.freeze([Object.freeze([0.365, 0.44]), Object.freeze([0.555, 0.635])]),
      kanabo_berserk_rampage3: Object.freeze([Object.freeze([0.18, 0.28]), Object.freeze([0.43, 0.54]), Object.freeze([0.68, 0.80])])
    }),
    defaultMove: 'kanabo_heavy_cleave',
    slamMove: 'kanabo_overhead_slam'
  }),
  gumiho_boss: Object.freeze({
    key: 'gumiho_boss',
    archetype: 'caster',
    weapon: Object.freeze({ hiltY: 0.14, tipY: 0.78, tipZ: 0, bladeRadius: 0.56, sparkColor: 0xff7838, dualSlot: true }),
    twoHandGrip: null,
    moves: _attachFinaleMocapMoves('gumiho_boss', 'caster', GUMIHO_MOVES),
    multiHitWindows: null,
    defaultMove: 'gumiho_fan_twin_slash',
    slamMove: 'gumiho_nine_tail_slam'
  }),
  jeoseung_boss: Object.freeze({
    key: 'jeoseung_boss',
    archetype: 'duelist',
    weapon: Object.freeze({ hiltY: 0.95, tipY: 1.58, tipZ: 0.82, bladeRadius: 0.64, sparkColor: 0xb266ff, dualSlot: false }),
    twoHandGrip: Object.freeze({
      gripLocal: Object.freeze([0, 0.42, 0]),
      weight: 0.78,
      activeClips: SHARED_2H_CLIPS
    }),
    moves: _attachFinaleMocapMoves('jeoseung_boss', 'duelist', JEOSEUNG_MOVES),
    multiHitWindows: null,
    defaultMove: 'jeoseung_reaper_harvest',
    slamMove: 'jeoseung_judgment_guillotine'
  }),
  imugi_king_boss: Object.freeze({
    key: 'imugi_king_boss',
    archetype: 'beast',
    weapon: Object.freeze({ hiltY: 0.55, tipY: 1.48, tipZ: 0, bladeRadius: 0.66, sparkColor: 0x62ffe4, dualSlot: false }),
    twoHandGrip: Object.freeze({
      gripLocal: Object.freeze([0, 0.26, 0]),
      weight: 0.76,
      activeClips: SHARED_2H_CLIPS
    }),
    moves: _attachFinaleMocapMoves('imugi_king_boss', 'beast', IMUGI_MOVES),
    multiHitWindows: null,
    defaultMove: 'imugi_tidal_trident_cleave',
    slamMove: 'imugi_heaven_split_slam'
  })
}, _buildTier23Specs()));

const ALIAS_KEY = Object.freeze({
  boss: 'dokkaebi_boss',
  boss_act2: 'gumiho_boss',
  boss_act3: 'jeoseung_boss',
  boss_act4: 'imugi_king_boss'
});

function _resolveKey(zOrSpecies) {
  if (!zOrSpecies) return '';
  if (typeof zOrSpecies === 'string') return ALIAS_KEY[zOrSpecies] || zOrSpecies;
  return bossTurnKey(zOrSpecies);
}

export function getBossTaeSpec(zOrSpecies) {
  const k = _resolveKey(zOrSpecies);
  return BOSS_TAE_SPECS[k] || null;
}

export function resolveBossTaeMoveKey(zOrSpecies, mOrClip) {
  const spec = getBossTaeSpec(zOrSpecies);
  if (!spec) return null;
  if (spec.key === 'dokkaebi_boss') {
    if (typeof mOrClip === 'string') return DOKKAEBI_CLIP_TO_MOVE[mOrClip] || 'kanabo_heavy_cleave';
    return resolveDokkaebiMoveKey(mOrClip);
  }
  if (typeof mOrClip === 'string') {
    if (mOrClip === 'slam') return spec.slamMove;
    if (mOrClip === 'attack') return spec.defaultMove;
    const cKeys = Object.keys(spec.moves);
    for (let i = 0; i < cKeys.length; i++) {
      if (spec.moves[cKeys[i]].clip === mOrClip) return cKeys[i];
    }
    return spec.defaultMove;
  }
  if (mOrClip && mOrClip.taeMove && spec.moves[mOrClip.taeMove]) return mOrClip.taeMove;
  if (mOrClip && mOrClip.branchKind) {
    const mKeys = Object.keys(spec.moves);
    for (let i = 0; i < mKeys.length; i++) {
      if (spec.moves[mKeys[i]].branchKind === mOrClip.branchKind) return mKeys[i];
    }
  }
  if (mOrClip && mOrClip.clip === 'slam') return spec.slamMove;
  return spec.defaultMove;
}

function _smooth01(t) {
  const c = t < 0 ? 0 : (t > 1 ? 1 : t);
  return c * c * (3 - 2 * c);
}

const _taeStateOut = {
  phase: 'tracking',
  playRate: 1.0,
  rotLocked: false,
  hitboxActive: false,
  activeWindowIdx: -1,
  parryWindow: false,
  comboWindow: false,
  lungeWeight: 0,
  hitstopSec: 0.068,
  sparkColor: 0xffb84a
};

export function sampleBossTaeState(zOrSpecies, moveKey, normU, out) {
  const dst = out || _taeStateOut;
  const spec = getBossTaeSpec(zOrSpecies);
  if (!spec) {
    dst.phase = 'tracking'; dst.playRate = 1.0; dst.rotLocked = false;
    dst.hitboxActive = false; dst.activeWindowIdx = -1; dst.parryWindow = false;
    dst.comboWindow = false; dst.lungeWeight = 0; dst.hitstopSec = 0.068; dst.sparkColor = 0xffb84a;
    return dst;
  }
  const resolvedKey = spec.moves[moveKey] ? moveKey : spec.defaultMove;
  const mv = spec.moves[resolvedKey];
  const u = clamp01(Number(normU) || 0);
  const wins = mv.hitWindows || (spec.multiHitWindows && spec.multiHitWindows[resolvedKey]) || null;

  let activeWin = -1;
  if (wins && wins.length > 0) {
    for (let i = 0; i < wins.length; i++) {
      if (u >= wins[i][0] && u <= wins[i][1]) { activeWin = i; break; }
    }
  } else if (u >= mv.hitStart && u <= mv.hitEnd) {
    activeWin = 0;
  }

  dst.rotLocked = u >= mv.trackEnd;
  dst.hitboxActive = activeWin >= 0;
  dst.activeWindowIdx = activeWin;
  dst.parryWindow = u >= mv.parryStart && u <= mv.parryEnd;
  dst.comboWindow = u >= mv.comboStart && u <= mv.comboEnd;
  dst.hitstopSec = mv.hitstopSec || 0.068;
  dst.sparkColor = spec.weapon.sparkColor;

  const rampIn = 0.065;
  const rampOut = 0.075;
  if (u < mv.holdStart) {
    dst.phase = 'tracking';
    const b = _smooth01((u - (mv.holdStart - rampIn)) / rampIn);
    dst.playRate = mv.rateTrack + (mv.rateHold - mv.rateTrack) * (b * 0.5);
    dst.lungeWeight = 0;
  } else if (u < mv.holdEnd) {
    dst.phase = 'hold';
    const p = (u - mv.holdStart) / Math.max(1e-4, mv.holdEnd - mv.holdStart);
    const dip = Math.sin(Math.PI * p);
    const edgeRate = (mv.rateTrack + mv.rateHold) * 0.5;
    dst.playRate = edgeRate + (mv.rateHold - edgeRate) * Math.pow(dip, 0.55);
    dst.lungeWeight = 0.12 * _smooth01(p);
  } else if (u < mv.hitEnd) {
    const p = (u - mv.holdEnd) / Math.max(1e-4, mv.hitEnd - mv.holdEnd);
    dst.phase = dst.hitboxActive ? 'active' : 'burst';
    const accel = _smooth01(p / 0.28);
    const decel = _smooth01((p - 0.62) / 0.38);
    const peakRate = mv.rateHold + (mv.rateBurst - mv.rateHold) * accel;
    dst.playRate = peakRate + (mv.rateRecover - peakRate) * (decel * 0.65);
    dst.lungeWeight = (1.0 - p * 0.45) * (0.35 + 0.65 * accel);
  } else if (dst.comboWindow) {
    dst.phase = 'combo';
    dst.playRate = mv.rateRecover;
    dst.lungeWeight = 0;
  } else {
    dst.phase = 'recovery';
    const b = _smooth01((u - mv.hitEnd) / rampOut);
    const postHit = mv.rateRecover + (mv.rateBurst - mv.rateRecover) * 0.22;
    dst.playRate = postHit + (mv.rateRecover - postHit) * b;
    dst.lungeWeight = 0;
  }
  return dst;
}

const _segH0 = { x: 0, y: 1.2, z: 0 };
const _segT0 = { x: 0, y: 1.4, z: 0 };
const _segH1 = { x: 0, y: 1.2, z: 0 };
const _segT1 = { x: 0, y: 1.4, z: 0 };

function _getWeaponRoot(z, slotIndex) {
  const ud = z && z.obj && z.obj.userData;
  const roots = ud && ud.weaponRoots;
  const idx = slotIndex | 0;
  if (roots && roots.length > idx && roots[idx]) return roots[idx];
  if (idx === 0) return (ud && ud.glb && ud.glb.weaponRoot) || null;
  return null;
}

export function resolveBossWeaponSegment(z, aimA, slotIndex, outHilt, outTip) {
  const spec = getBossTaeSpec(z);
  const w = spec ? spec.weapon : DOKKAEBI_KANABO_LOCAL;
  const hilt = outHilt || { x: 0, y: 1.2, z: 0 };
  const tip = outTip || { x: 0, y: 1.4, z: 0 };
  const wRoot = _getWeaponRoot(z, slotIndex || 0);
  if (wRoot && wRoot.matrixWorld && wRoot.matrixWorld.elements) {
    const e = wRoot.matrixWorld.elements;
    const hY = w.hiltY, tY = w.tipY, tZ = w.tipZ || 0;
    const hx = e[4] * hY + e[12], hy = e[5] * hY + e[13], hz = e[6] * hY + e[14];
    const tx = e[4] * tY + e[8] * tZ + e[12];
    const ty = e[5] * tY + e[9] * tZ + e[13];
    const tz = e[6] * tY + e[10] * tZ + e[14];
    if (Number.isFinite(hx) && Number.isFinite(tx) && Math.hypot(tx - ((z && z.x) || 0), tz - ((z && z.z) || 0)) < 7.0) {
      hilt.x = hx; hilt.y = hy; hilt.z = hz;
      tip.x = tx; tip.y = ty; tip.z = tz;
      return { hilt, tip, fromSocket: true };
    }
  }
  const a = Number.isFinite(aimA) ? aimA : ((z && z.faceAng) || 0);
  const bx = (z && z.x) || 0, bz = (z && z.z) || 0;
  hilt.x = bx + Math.cos(a) * 0.85; hilt.y = 1.15; hilt.z = bz + Math.sin(a) * 0.85;
  tip.x = bx + Math.cos(a) * 2.95; tip.y = 1.20; tip.z = bz + Math.sin(a) * 2.95;
  return { hilt, tip, fromSocket: false };
}

function _pointToSegDistSqXZ(px, pz, ax, az, bx, bz, out) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 1e-6 ? clamp01((wx * vx + wz * vz) / len2) : 0;
  const cx = ax + vx * t, cz = az + vz * t;
  const dx = px - cx, dz = pz - cz;
  out.distSq = dx * dx + dz * dz;
  out.cx = cx; out.cz = cz;
}

const _segDistTmp = { distSq: Infinity, cx: 0, cz: 0 };

export function sweepBossWeaponHitbox(prevHilt, prevTip, curHilt, curTip, heroX, heroZ, heroRadius, bladeRadius, out) {
  const dst = out || { hit: false, contactX: 0, contactY: 0, contactZ: 0, dist: Infinity };
  const hitR = (heroRadius != null ? heroRadius : 0.65) + (bladeRadius != null ? bladeRadius : 0.62);
  const hitR2 = hitR * hitR;
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const ax = prevHilt.x + (curHilt.x - prevHilt.x) * k;
    const az = prevHilt.z + (curHilt.z - prevHilt.z) * k;
    const bx = prevTip.x + (curTip.x - prevTip.x) * k;
    const bz = prevTip.z + (curTip.z - prevTip.z) * k;
    _pointToSegDistSqXZ(heroX, heroZ, ax, az, bx, bz, _segDistTmp);
    if (_segDistTmp.distSq <= hitR2) {
      dst.hit = true;
      dst.contactX = _segDistTmp.cx;
      dst.contactZ = _segDistTmp.cz;
      dst.contactY = (prevTip.y + (curTip.y - prevTip.y) * k + prevHilt.y + (curHilt.y - prevHilt.y) * k) * 0.5;
      dst.dist = Math.sqrt(_segDistTmp.distSq);
      return dst;
    }
  }
  dst.hit = false;
  dst.contactX = curTip.x; dst.contactY = curTip.y; dst.contactZ = curTip.z; dst.dist = Infinity;
  return dst;
}

const _sweepOut = { hit: false, contactX: 0, contactY: 0, contactZ: 0, dist: Infinity };

export function stepBossMeleeTae(rt, z, m) {
  if (!rt || !z || !m) return false;
  const spec = getBossTaeSpec(z);
  if (!spec) return false;
  const taeKey = resolveBossTaeMoveKey(z, m);
  const mv = spec.moves[taeKey] || spec.moves[spec.defaultMove];
  const taeU = clamp01((z.stateT || 0) / Math.max(0.15, m.dur || 0.86));
  const taeSt = sampleBossTaeState(spec.key, taeKey, 0.14 + taeU * 0.48, _taeStateOut);
  m.taeMove = taeKey;
  m.taePhase = taeSt.phase;
  m._taeRotLocked = taeSt.rotLocked;
  m._taeLungeMaxM = mv.lungeMaxM || 1.8;
  m._taeHitstopSec = taeSt.hitstopSec;
  m._taeSparkColor = taeSt.sparkColor;
  if (m.ranged) return true;

  if (taeSt.hitboxActive) {
    const hero = rt.S && rt.S.hero;
    const bladeR = spec.weapon.bladeRadius;
    const cur0 = resolveBossWeaponSegment(z, m.aimA, 0, _segH0, _segT0);
    if (m._prevHilt && m._prevTip && !m.hit && hero) {
      const sw0 = sweepBossWeaponHitbox(m._prevHilt, m._prevTip, cur0.hilt, cur0.tip, hero.x, hero.z, 0.65, bladeR, _sweepOut);
      if (sw0.hit && cur0.fromSocket) {
        m._taeContact = { contactX: sw0.contactX, contactY: sw0.contactY, contactZ: sw0.contactZ, dist: sw0.dist };
        z.stateT = Math.max(z.stateT || 0, m.tell || 0.42);
      }
    }
    if (!m._prevHilt) m._prevHilt = { x: 0, y: 0, z: 0 };
    if (!m._prevTip) m._prevTip = { x: 0, y: 0, z: 0 };
    m._prevHilt.x = cur0.hilt.x; m._prevHilt.y = cur0.hilt.y; m._prevHilt.z = cur0.hilt.z;
    m._prevTip.x = cur0.tip.x; m._prevTip.y = cur0.tip.y; m._prevTip.z = cur0.tip.z;

    if (spec.weapon.dualSlot && _getWeaponRoot(z, 1)) {
      const cur1 = resolveBossWeaponSegment(z, m.aimA, 1, _segH1, _segT1);
      if (m._prevHilt2 && m._prevTip2 && !m.hit && hero && !m._taeContact) {
        const sw1 = sweepBossWeaponHitbox(m._prevHilt2, m._prevTip2, cur1.hilt, cur1.tip, hero.x, hero.z, 0.65, bladeR, _sweepOut);
        if (sw1.hit && cur1.fromSocket) {
          m._taeContact = { contactX: sw1.contactX, contactY: sw1.contactY, contactZ: sw1.contactZ, dist: sw1.dist };
          z.stateT = Math.max(z.stateT || 0, m.tell || 0.42);
        }
      }
      if (!m._prevHilt2) m._prevHilt2 = { x: 0, y: 0, z: 0 };
      if (!m._prevTip2) m._prevTip2 = { x: 0, y: 0, z: 0 };
      m._prevHilt2.x = cur1.hilt.x; m._prevHilt2.y = cur1.hilt.y; m._prevHilt2.z = cur1.hilt.z;
      m._prevTip2.x = cur1.tip.x; m._prevTip2.y = cur1.tip.y; m._prevTip2.z = cur1.tip.z;
    }
  } else {
    m._prevHilt = null; m._prevTip = null;
    m._prevHilt2 = null; m._prevTip2 = null;
  }
  return true;
}

export function triggerBossTaeHitFx(rt, z, m) {
  if (!rt || !m || !m._taeContact || m._taeFxFired) return false;
  m._taeFxFired = true;
  const spec = getBossTaeSpec(z);
  const hitstop = m._taeHitstopSec || (spec ? spec.moves[spec.defaultMove].hitstopSec : 0.082);
  const color = m._taeSparkColor != null ? m._taeSparkColor : (spec ? spec.weapon.sparkColor : 0xffb84a);
  if (rt.addHitstop) rt.addHitstop(hitstop);
  if (rt.S) {
    const w = clamp01((hitstop - 0.060) / 0.050);
    const camPunch = Math.round((1.8 + w * 1.8) * 100) / 100;
    const shake = Math.round((0.26 + w * 0.26) * 100) / 100;
    const reduced = !!(rt.a11yShake && rt.a11yShake()) || !!(rt.reducedMotion && rt.reducedMotion());
    if (!reduced) rt.S.shake = Math.min(1.0, Math.max(rt.S.shake || 0, shake));
    rt.S.camPunch = Math.min(5.5, Math.max(rt.S.camPunch || 0, camPunch));
    if (camPunch >= 2.2 && rt.three && rt.three.bloom && rt.three.bloom.pulseChromatic) {
      rt.three.bloom.pulseChromatic(Math.min(1.0, camPunch / 4.2));
    }
  }
  if (rt.three && rt.three.vfx3d && rt.three.vfx3d.spawnSparks) {
    rt.three.vfx3d.spawnSparks(m._taeContact.contactX, m._taeContact.contactZ, 18, {
      y: m._taeContact.contactY, color, speed: 5.8
    });
  }
  return true;
}

function _vNorm(x, y, z, out) {
  const l = Math.hypot(x, y, z);
  if (l < 1e-6) { out[0] = 0; out[1] = 1; out[2] = 0; return 0; }
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return l;
}

function _applyWorldRotDelta(bone, axW, ayW, azW, ang) {
  const e = bone.matrixWorld && bone.matrixWorld.elements;
  const q = bone.quaternion;
  if (!e || !q || Math.abs(ang) < 1e-4) return;
  const sx = Math.hypot(e[0], e[1], e[2]) || 1;
  const sy = Math.hypot(e[4], e[5], e[6]) || 1;
  const sz = Math.hypot(e[8], e[9], e[10]) || 1;
  // Transpose of orthonormalized 3x3 converts world axis to bone-local axis.
  const lx = (e[0] / sx) * axW + (e[1] / sx) * ayW + (e[2] / sx) * azW;
  const ly = (e[4] / sy) * axW + (e[5] / sy) * ayW + (e[6] / sy) * azW;
  const lz = (e[8] / sz) * axW + (e[9] / sz) * ayW + (e[10] / sz) * azW;
  const ll = Math.hypot(lx, ly, lz);
  if (ll < 1e-6) return;
  const half = ang * 0.5;
  const s = Math.sin(half) / ll;
  const dx = lx * s, dy = ly * s, dz = lz * s, dw = Math.cos(half);
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const nx = qw * dx + qx * dw + qy * dz - qz * dy;
  const ny = qw * dy - qx * dz + qy * dw + qz * dx;
  const nz = qw * dz + qx * dy - qy * dx + qz * dw;
  const nw = qw * dw - qx * dx - qy * dy - qz * dz;
  const nl = Math.hypot(nx, ny, nz, nw) || 1;
  if (typeof q.set === 'function') q.set(nx / nl, ny / nl, nz / nl, nw / nl);
  else { q.x = nx / nl; q.y = ny / nl; q.z = nz / nl; q.w = nw / nl; }
}

function _rotBetweenVecs(ax, ay, az, bx, by, bz, maxAng, weight, bone) {
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  let ang = Math.acos(dot);
  if (ang < 1e-4) return 0;
  let cx = ay * bz - az * by;
  let cy = az * bx - ax * bz;
  let cz = ax * by - ay * bx;
  const cl = Math.hypot(cx, cy, cz);
  if (cl < 1e-6) return 0;
  cx /= cl; cy /= cl; cz /= cl;
  const applied = Math.min(maxAng, ang) * weight;
  _applyWorldRotDelta(bone, cx, cy, cz, applied);
  return applied;
}

const _ikU = [0, 0, 0], _ikV = [0, 0, 0], _ikT = [0, 0, 0], _ikP = [0, 0, 0], _ikW = [0, 0, 0];

/** Analytical 2-bone left-arm off-hand grip IK for two-handed finale boss weapons. */
export function applyBossTwoHandGripIk(G, H, dt) {
  if (!G || !G.root) return false;
  const spec = getBossTaeSpec(G.species);
  if (!spec || !spec.twoHandGrip) return false;
  const cfg = spec.twoHandGrip;
  const wRoot = G.weaponRoot || (G.weaponRoots && G.weaponRoots[0]) || null;
  if (!wRoot || !wRoot.matrixWorld || !wRoot.matrixWorld.elements) return false;

  if (G._ik2h === undefined) {
    const b = { armL: null, foreL: null, handL: null };
    if (typeof G.root.traverse === 'function') {
      G.root.traverse(function (o) {
        if (!o || !o.isBone || !o.name) return;
        if (!b.armL && /^(?:mixamorig:?)?LeftArm$/i.test(o.name)) b.armL = o;
        else if (!b.foreL && /^(?:mixamorig:?)?LeftForeArm$/i.test(o.name)) b.foreL = o;
        else if (!b.handL && /^(?:mixamorig:?)?LeftHand$/i.test(o.name)) b.handL = o;
      });
    }
    G._ik2h = (b.armL && b.foreL && b.handL) ? b : false;
  }
  const b = G._ik2h;
  if (!b) return false;

  const blocked = !!(H && (H.st === 'dead' || H.st === 'boss:sealing' || (H.bossMotion && H.bossMotion.mode === 'kneel')));
  const active = !blocked && !!cfg.activeClips[G.cur];
  const targetW = active ? cfg.weight : 0;
  const stepDt = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
  const curW = (G._ik2hW || 0) + (targetW - (G._ik2hW || 0)) * Math.min(1, stepDt * 10);
  G._ik2hW = curW;
  if (curW < 0.01) return false;

  const wm = wRoot.matrixWorld.elements;
  const gl = cfg.gripLocal;
  const gx = wm[0] * gl[0] + wm[4] * gl[1] + wm[8] * gl[2] + wm[12];
  const gy = wm[1] * gl[0] + wm[5] * gl[1] + wm[9] * gl[2] + wm[13];
  const gz = wm[2] * gl[0] + wm[6] * gl[1] + wm[10] * gl[2] + wm[14];
  const am = b.armL.matrixWorld && b.armL.matrixWorld.elements;
  const fm = b.foreL.matrixWorld && b.foreL.matrixWorld.elements;
  const hm = b.handL.matrixWorld && b.handL.matrixWorld.elements;
  if (!am || !fm || !hm || !Number.isFinite(gx) || !Number.isFinite(gy) || !Number.isFinite(gz)) return false;

  const ax = am[12], ay = am[13], az = am[14];
  const fx = fm[12], fy = fm[13], fz = fm[14];
  const hx = hm[12], hy = hm[13], hz = hm[14];
  const l1 = _vNorm(fx - ax, fy - ay, fz - az, _ikU);
  const l2 = _vNorm(hx - fx, hy - fy, hz - fz, _ikV);
  const dRaw = _vNorm(gx - ax, gy - ay, gz - az, _ikT);
  if (l1 < 1e-4 || l2 < 1e-4 || dRaw < 1e-4) return false;

  // Reach guard: skip IK cleanly rather than hyperextending or collapsing the left arm.
  if (dRaw > (l1 + l2) * 0.96 || dRaw < Math.abs(l1 - l2) + 0.04) return false;
  const maxBent = Math.sqrt(Math.max(1e-6, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(MIN_ELBOW_BEND_RAD)));
  const d = Math.min(dRaw, maxBent * 0.995);

  const cosH = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const hipBend = Math.acos(cosH);

  // Outward/downward/rearward pole vector derived from boss root basis so elbow avoids ribcage.
  const rm = G.root.matrixWorld && G.root.matrixWorld.elements;
  const rx = rm ? rm[12] : 0, rz = rm ? rm[14] : 0;
  const sideLen = Math.hypot(ax - rx, az - rz) || 1;
  const sx = (ax - rx) / sideLen, sz = (az - rz) / sideLen;
  const fwdX = rm ? rm[8] : 0, fwdZ = rm ? rm[10] : 1;
  let px = sx * 0.8 - fwdX * 0.45, py = -0.65, pz = sz * 0.8 - fwdZ * 0.45;
  const pd = px * _ikT[0] + py * _ikT[1] + pz * _ikT[2];
  _vNorm(px - _ikT[0] * pd, py - _ikT[1] * pd, pz - _ikT[2] * pd, _ikP);

  const ch = Math.cos(hipBend), sh = Math.sin(hipBend);
  _vNorm(_ikT[0] * ch + _ikP[0] * sh, _ikT[1] * ch + _ikP[1] * sh, _ikT[2] * ch + _ikP[2] * sh, _ikW);
  _rotBetweenVecs(_ikU[0], _ikU[1], _ikU[2], _ikW[0], _ikW[1], _ikW[2], MAX_ARM_IK_STEP_RAD, curW, b.armL);
  if (typeof b.armL.updateMatrixWorld === 'function') b.armL.updateMatrixWorld(true);

  const fm2 = b.foreL.matrixWorld && b.foreL.matrixWorld.elements;
  const hm2 = b.handL.matrixWorld && b.handL.matrixWorld.elements;
  const am2 = b.armL.matrixWorld && b.armL.matrixWorld.elements;
  if (!fm2 || !hm2 || !am2) return true;
  _vNorm(fm2[12] - am2[12], fm2[13] - am2[13], fm2[14] - am2[14], _ikU);
  _vNorm(hm2[12] - fm2[12], hm2[13] - fm2[13], hm2[14] - fm2[14], _ikV);
  _vNorm(gx - fm2[12], gy - fm2[13], gz - fm2[14], _ikT);

  // Enforce elbow minimum bend >= 14 deg so forearm never locks flat against upper arm.
  const dotUT = Math.max(-1, Math.min(1, _ikU[0] * _ikT[0] + _ikU[1] * _ikT[1] + _ikU[2] * _ikT[2]));
  if (Math.acos(dotUT) < MIN_ELBOW_BEND_RAD) {
    const pd2 = _ikP[0] * _ikU[0] + _ikP[1] * _ikU[1] + _ikP[2] * _ikU[2];
    _vNorm(_ikP[0] - _ikU[0] * pd2, _ikP[1] - _ikU[1] * pd2, _ikP[2] - _ikU[2] * pd2, _ikW);
    const cb = Math.cos(MIN_ELBOW_BEND_RAD), sb = Math.sin(MIN_ELBOW_BEND_RAD);
    _vNorm(_ikU[0] * cb + _ikW[0] * sb, _ikU[1] * cb + _ikW[1] * sb, _ikU[2] * cb + _ikW[2] * sb, _ikT);
  }
  _rotBetweenVecs(_ikV[0], _ikV[1], _ikV[2], _ikT[0], _ikT[1], _ikT[2], MAX_FORE_IK_STEP_RAD, curW, b.foreL);
  if (typeof b.foreL.updateMatrixWorld === 'function') b.foreL.updateMatrixWorld(true);
  return true;
}
