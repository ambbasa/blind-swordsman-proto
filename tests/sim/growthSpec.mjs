
import { computeCombatPower, stageRecommendedPower } from '../../v2/js/modules/economy.js';
export function progressionSave(stage) {
  const s = Math.max(1, stage | 0);
  const t = Math.min(1, (s - 1) / 15);
  const over = Math.max(0, s - 16);
  const atkLv = Math.min(s > 16 ? 30 : 20, Math.round(1 + t * 19 + over * 0.55));
  const hpLv = Math.min(s > 16 ? 30 : 20, Math.round(1 + t * 18 + over * 0.55));
  const gapLv = Math.min(s > 16 ? 15 : 10, Math.round(t * 10 + over * 0.25));
  const poiseLv = Math.min(s > 16 ? 15 : 10, Math.round(t * 9 + over * 0.25));
  const forgeLv = Math.min(10, Math.round(t * 10));
  const codexPts = Math.min(25, Math.round(t * 20 + over * 0.3));
  const swords = ['muk', 'seori', 'hwa', 'cheong', 'gwi', 'thunder', 'breaker'];
  const sw = swords[Math.min(swords.length - 1, Math.floor(t * swords.length))];
  const codexTree = {};
  const nodes = ['flash_atk', 'flame_dmg', 'frost_poise', 'poison_fin', 'shadow_back'];
  let rem = codexPts;
  for (let i = 0; rem > 0 && i < 25; i++) { const id = nodes[i % nodes.length]; if ((codexTree[id] || 0) < 5) { codexTree[id] = (codexTree[id] || 0) + 1; rem--; } }
  return { stage: s, atkLv, hpLv, gapLv, poiseLv, swords: { owned: { [sw]: 1 }, equipped: sw, forge: { [sw]: forgeLv } }, codexTree };
}
export function growthStageOf(enc) {
  if (enc.opts && enc.opts.dailyDungeon) return 4; /* 비경 tier 1 = 2단계, 권장 전투력 190 ≈ 4장 195 */
  return (enc.opts && enc.opts.stage) || 1;
}
export function applyGrowth(G, stage) {
  const p = progressionSave(stage);
  const sv = G.save;
  sv.atkLv = p.atkLv; sv.hpLv = p.hpLv; sv.gapLv = p.gapLv; sv.poiseLv = p.poiseLv;
  sv.swords = p.swords; sv.codexTree = p.codexTree; sv.stage = Math.max(sv.stage || 1, p.stage);
  return { cp: computeCombatPower(sv), rec: stageRecommendedPower(stage), ...p };
}
