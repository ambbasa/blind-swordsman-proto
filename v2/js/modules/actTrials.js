// Act finales test movement, restraint, and routing respectively.
// Use a neutral single strike, not combo, crits, hit count, or defensive power.
export function overwhelmsFinale(stage, baseDamage, attackBonus, cfg) {
  const referenceLevel = Math.min(20, Math.round((stage - 1) * 0.72));
  const reference = cfg.dashDmg * (1 + referenceLevel * cfg.atkStep);
  return baseDamage * (1 + attackBonus) >= 2 * reference;
}

export function createTrial(stage, phase, boss, hero, arena, clampPoint) {
  const baseStage = ((Math.max(1, (stage | 0) || 1) - 1) % 16) + 1;
  const isSamsara = ((stage | 0) || 1) > 16;
  if (baseStage === 4) {
    const angle = Math.atan2(hero.z - boss.z, hero.x - boss.x);
    return { kind: 'hunt', name: '혈월 십자 사냥', beat: 0, duration: 2.1, isSamsara,
      origin: { x: hero.x, z: hero.z }, angle, width: 1.55, missed: false };
  }
  if (baseStage === 8) return { kind: 'feint', name: '무명의 허초', beat: 0, duration: 1.6, isSamsara, missed: false };
  if (baseStage !== 12) return null;
  const count = phase === 3 ? 3 : 2;
  const angle = Math.atan2(hero.z - arena.z, hero.x - arena.x);
  const center = clampPoint(hero.x, hero.z, 5);
  const nodes = Array.from({ length: count }, (_, i) => {
    const a = angle + Math.PI / 2 + i * Math.PI * 2 / count;
    return clampPoint(center.x + 3.5 * Math.cos(a), center.z + 3.5 * Math.sin(a), 1);
  });
  return { kind: 'seal', name: '나락의 봉인맥', beat: 0, duration: count === 3 ? 8 : 6, nodes };
}

export function trialHint(t) {
  if (t.kind === 'hunt') return t.beat ? '교차 사선 밖으로!' : '사냥선 옆으로 일섬!';
  if (t.kind === 'feint') return t.beat ? '실검 · 지금 탭!' : '허초 · 탭하지 마세요';
  return (t.beat + 1) + '번 봉인을 일섬으로 절단!';
}

// Return true/false on resolution and null while another action is due.
export function advanceTrial(t, hero) {
  if (t.kind === 'seal') return false;
  if (t.kind === 'feint' && t.beat) return false;
  if (t.kind === 'hunt') {
    const dx = hero.x - t.origin.x, dz = hero.z - t.origin.z;
    if (Math.abs(dx * Math.sin(t.angle) - dz * Math.cos(t.angle)) <= t.width) t.missed = true;
    if (t.beat) return !t.missed;
    t.origin = { x: hero.x, z: hero.z };
    t.angle += Math.PI / 2;
  }
  t.beat++;
  t.duration = t.kind === 'hunt' ? 1.7 : (t.isSamsara ? 0.95 : 1.15);
  return null;
}

export function cutTrialNode(t, from, to, segmentDistance) {
  if (t?.kind !== 'seal' || t.result != null) return;
  const node = t.nodes[t.beat];
  if (segmentDistance(node.x, node.z, from.x, from.z, to.x, to.z) > 1.45) return;
  if (t.beat === t.nodes.length - 1) t.result = true;
  else t.beat++;
  return true;
}
