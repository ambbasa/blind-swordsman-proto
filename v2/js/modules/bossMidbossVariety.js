/* v2/js/modules/bossMidbossVariety.js
 * v648 Phase 5: 중간보스 2페이즈 변주
 *  - 중간보스 12종은 II 국면(HP 60.5% 이하)에서 기존 시그니처 1개를 변형해 쓴다.
 *    · 부채꼴/횡베기(cone_sweep): 2연속 — 1타 뒤 조준을 다시 잡아 한 번 더 벤다
 *    · 돌진(dash_combo): 방향 전환 1회 추가 — 마지막에 반대로 꺾는 추가 돌진
 *    · 탄막(radial_volley): 회전 방향 반전 — 2차 파동이 반대로 돌고 틈이 바뀐다
 *    · 장판(zone_slam): 추가 1박 — 마지막 파동이 한 번 더
 *    · 급습(ambush_strike): 재급습 — 끝난 뒤 반대편에서 한 번 더
 *  - II 국면 리듬: 시그니처 진행 속도 ×1.08 (대응 색·answer 는 그대로)
 *  - 전환 시 배너·판정 문구로 변주를 알린다.
 */
import { BOSS_SIGNATURE_SPECS } from './bossSignatureData.js?v=v656';

export const MIDBOSS_P2_TEMPO = 1.08;

export const MIDBOSS_P2_VARIANTS = Object.freeze({
  1:  Object.freeze({ id: 'ash_rake',            type: 'doubleFan' }),
  2:  Object.freeze({ id: 'gate_bar_cleave',     type: 'doubleFan' }),
  3:  Object.freeze({ id: 'bamboo_cross_reap',   type: 'dashTurn' }),
  5:  Object.freeze({ id: 'pagoda_mist_sweep',   type: 'doubleFan' }),
  6:  Object.freeze({ id: 'frost_blizzard_fan',  type: 'volleyReverse' }),
  7:  Object.freeze({ id: 'treant_root_lash',    type: 'doubleFan' }),
  9:  Object.freeze({ id: 'blood_impaler',       type: 'dashTurn' }),
  10: Object.freeze({ id: 'ferry_oar_sweep',     type: 'doubleFan' }),
  11: Object.freeze({ id: 'archer_cross_volley', type: 'volleyReverse' }),
  13: Object.freeze({ id: 'warden_blood_ambush', type: 'reAmbush' }),
  14: Object.freeze({ id: 'oblivion_lantern_wave', type: 'extraPulse' }),
  15: Object.freeze({ id: 'obsidian_glaive_storm', type: 'dashTurn' })
});

export const P2_VARIANT_LABEL = Object.freeze({
  doubleFan: '2연속',
  dashTurn: '방향 전환',
  volleyReverse: '역회전',
  extraPulse: '추가 1박',
  reAmbush: '재급습'
});

export function sigBaseKind(spec) {
  return spec ? (spec.baseKind || spec.kind) : null;
}

export function midbossChapterOf(S) {
  if (!S) return 0;
  return (((S.stageNo | 0) - 1) % 16 + 16) % 16 + 1;
}

export function isMidbossStage(S) {
  if (!S || S.dailyDungeon) return false;
  return !!MIDBOSS_P2_VARIANTS[midbossChapterOf(S)];
}

export function midbossP2VariantFor(S, id) {
  if (!isMidbossStage(S)) return null;
  const v = MIDBOSS_P2_VARIANTS[midbossChapterOf(S)];
  return v && v.id === id ? v.type : null;
}

export function isMidbossPhase2(S, z) {
  return !!(z && (z.phase2 || (z.phase || 1) >= 2) && isMidbossStage(S));
}

/** II 국면 전환 직후 호출: 변주 표식과 안내 */
export function markMidbossPhase2(rt, z) {
  const S = rt && rt.S;
  if (!z || !isMidbossStage(S)) return null;
  const v = MIDBOSS_P2_VARIANTS[midbossChapterOf(S)];
  const spec = BOSS_SIGNATURE_SPECS[v.id];
  z.midbossP2Variant = { id: v.id, type: v.type, used: 0 };
  const label = (spec ? spec.name : v.id) + ' · ' + (P2_VARIANT_LABEL[v.type] || '변주');
  z.midbossP2Label = label;
  if (rt.showJudge) rt.showJudge('II 국면 변주 — ' + label);
  if (rt.telemetry && rt.telemetry.event) rt.telemetry.event('midboss_phase2_variant', { stage: S.stageNo, id: v.id, type: v.type });
  return z.midbossP2Variant;
}

/** v648: 2연속·방향 전환·재급습 변주 — 1타가 끝난 뒤 조준을 다시 잡고 한 번 더 진행. 다시 시작했으면 true. */
export function restartP2Variant(rt, z, g, spec, setOpacity, lanePoint) {
  if (!g || g.p2Second || !(g.p2Variant === 'doubleFan' || g.p2Variant === 'reAmbush' || g.p2Variant === 'dashTurn')) return false;
  const hero = rt.S.hero;
  const toHero = Math.atan2(hero.z - z.z, hero.x - z.x);
  g.p2Second = true;
  g.waveCount = 0; g.pulseCount = 0; g.dashCount = 0; g.step = 0;
  g.waveOff = 0; g.waveHit = false;
  g.ambushMoved = false; g.ambushArrived = false; g.ambushFadeIn = 0;
  g.sweetOpen = false;
  g._zoneTeleShown = false;
  g.aimA = g.p2Variant === 'dashTurn' ? toHero - 0.95 : (g.p2Variant === 'reAmbush' ? toHero + Math.PI : toHero);
  if (g.p2Variant === 'dashTurn' && spec.shape === 'cross_slash') { const c = lanePoint(z.x, z.z, g.aimA, 3.2); g.cx = c.x; g.cz = c.z; }
  if (g.p2Variant === 'reAmbush') setOpacity(rt, z, 0.22);
  z.stateT = 0;
  if (rt.showJudge) rt.showJudge(g.p2Variant === 'reAmbush' ? '재급습!' : (g.p2Variant === 'dashTurn' ? '방향 전환!' : '2연속!'));
  return true;
}

/** v648: 시그니처 시작 시 II 국면 변주 표식 */
export function tagP2Variant(rt, z, g, spec, id, p2) {
  const vt = p2 ? midbossP2VariantFor(rt.S, id) : null;
  if (vt) {
    g.p2Variant = vt;
    g.p2Second = false;
    if (z.midbossP2Variant) z.midbossP2Variant.used = (z.midbossP2Variant.used || 0) + 1;
    if (rt.showJudge) rt.showJudge('II 국면 변주 · ' + spec.name + ' — ' + (P2_VARIANT_LABEL[vt] || '변주'));
  }
  if (p2) g.p2Tempo = true;
  if (spec.baseKind) g.uniqueKind = spec.kind;
}
