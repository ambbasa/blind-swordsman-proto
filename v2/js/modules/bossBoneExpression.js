/* v2/js/modules/bossBoneExpression.js — Boss archetype weights, additive hit-flinch & head Look-At */

const GIANT_SET = {
  boss: 1, dokkaebi_boss: 1, dungeon_furnace: 1, dungeon_vault: 1,
  boss_act4: 1, imugi_king_boss: 1, dungeon_trial_flash: 1, dungeon_trial_poison: 1
};
const FLOAT_SET = {
  bone_ferryman_midboss: 1, gate_wraith_midboss: 1, oblivion_oar_midboss: 1, bloodmoon_archer_midboss: 1
};

const WEIGHT_GIANT = { tier: 'L', holdMul: 0.80, strikeMul: 1.12, recoverHold: 0.44, bodyAmp: 0.82 };
const WEIGHT_FLOAT = { tier: 'S+', holdMul: 0.86, strikeMul: 1.08, recoverHold: 0.32, bodyAmp: 1.15 };
const WEIGHT_HUMAN = { tier: 'M', holdMul: 0.92, strikeMul: 1.16, recoverHold: 0.35, bodyAmp: 1.00 };

const FLINCH_DUR = 0.24;
const LOOK_MAX_RAD = 0.38;

export function bossArchetypeWeight(species) {
  if (GIANT_SET[species]) return WEIGHT_GIANT;
  if (FLOAT_SET[species]) return WEIGHT_FLOAT;
  return WEIGHT_HUMAN;
}

function cacheBossExpressiveBones(G) {
  if (!G || !G.root) return null;
  if (G._expBones) return G._expBones;
  const found = { spine: null, neck: null, head: null };
  let spinePri = 0;
  if (typeof G.root.traverse === 'function') {
    G.root.traverse(function (o) {
      if (!o || !o.isBone || !o.name) return;
      const n = o.name;
      if (/spine2|upperchest|chest/i.test(n) && spinePri < 3) { found.spine = o; spinePri = 3; }
      else if (/spine1/i.test(n) && spinePri < 2) { found.spine = o; spinePri = 2; }
      else if (/spine/i.test(n) && spinePri < 1) { found.spine = o; spinePri = 1; }
      else if (!found.neck && /neck/i.test(n)) { found.neck = o; }
      else if (!found.head && /head/i.test(n) && !/end|top/i.test(n)) { found.head = o; }
    });
  }
  G._expBones = found;
  return found;
}

export function triggerBossHitFlinch(G, dirSign, power) {
  if (!G) return false;
  const fx = G._boneFx || (G._boneFx = { flinchT: 0, flinchDur: FLINCH_DUR, flinchDir: 1, flinchPow: 0, lookYaw: 0 });
  fx.flinchT = FLINCH_DUR;
  fx.flinchDur = FLINCH_DUR;
  fx.flinchDir = dirSign ? (dirSign > 0 ? 1 : -1) : -(fx.flinchDir || 1);
  fx.flinchPow = Math.max(0.35, Math.min(1.5, power || 1.0));
  return true;
}

function addBoneRot(bone, rx, ry, rz) {
  if (!bone) return;
  if (rx && typeof bone.rotateX === 'function') bone.rotateX(rx);
  else if (rx && bone.rotation) bone.rotation.x += rx;
  if (ry && typeof bone.rotateY === 'function') bone.rotateY(ry);
  else if (ry && bone.rotation) bone.rotation.y += ry;
  if (rz && typeof bone.rotateZ === 'function') bone.rotateZ(rz);
  else if (rz && bone.rotation) bone.rotation.z += rz;
}

export function applyBossBoneExpression(G, H, dt) {
  if (!G || !G.root || G.cur === 'death') return false;
  const bones = cacheBossExpressiveBones(G);
  if (!bones || (!bones.spine && !bones.head && !bones.neck)) return false;
  const fx = G._boneFx || (G._boneFx = { flinchT: 0, flinchDur: FLINCH_DUR, flinchDir: 1, flinchPow: 0, lookYaw: 0 });
  const stepDt = Math.min(0.05, Math.max(0, dt || 0));
  const amp = bossArchetypeWeight(G.species).bodyAmp || 1;
  let spX = 0, spY = 0, spZ = 0;
  let hdX = 0, hdY = 0, hdZ = 0;

  // 1. 비경직 피격 가산 플린치 (감쇄 스프링)
  if (fx.flinchT > 0) {
    fx.flinchT = Math.max(0, fx.flinchT - stepDt);
    const u = 1 - fx.flinchT / Math.max(0.01, fx.flinchDur || FLINCH_DUR);
    const env = Math.sin(u * Math.PI) * Math.exp(-u * 2.6) * fx.flinchPow * amp;
    const d = fx.flinchDir || 1;
    spX += -0.19 * env;
    spY += 0.14 * env * d;
    spZ += -0.06 * env * d;
    hdX += -0.24 * env;
    hdY += 0.20 * env * d;
  }

  // 2. 상체/머리 조준 추적 (Look-At: stagger/death 제외)
  const rawYaw = (H && typeof H.lookYawDelta === 'number' && G.cur !== 'stagger') ? H.lookYawDelta : 0;
  const clampedYaw = Math.max(-LOOK_MAX_RAD, Math.min(LOOK_MAX_RAD, rawYaw));
  const lerpK = Math.min(1, stepDt * 8.5);
  fx.lookYaw += (clampedYaw - fx.lookYaw) * lerpK;
  if (Math.abs(fx.lookYaw) > 0.002) {
    spY += fx.lookYaw * 0.35;
    hdY += fx.lookYaw * 0.65;
  }

  const changed = !!(spX || spY || spZ || hdX || hdY || hdZ);
  if (changed) {
    if (bones.spine) addBoneRot(bones.spine, spX, spY, spZ);
    if (bones.neck && !bones.head) addBoneRot(bones.neck, hdX * 0.7, hdY * 0.7, hdZ);
    if (bones.head) addBoneRot(bones.head, hdX, hdY, hdZ);
  }
  return changed;
}
