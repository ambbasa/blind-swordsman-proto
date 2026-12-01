/* v2/js/modules/combatTactics.js
 * 심안: 묵검 v283 — Phase 1 전술 전투 판정·배율 순수 모듈
 * [F1] 배후 일격 (Backstab) · [F2] 벽면 격돌 (Wall Slam) · [F3] 이중 원념 (Privileged Status)
 * Zero CJK Hanja, Zero-GC 지향, Node.js 단위 테스트 호환
 */

export const BACKSTAB_DOT_MIN = 0.50; // 후방 120도 원뿔 (cos 60° = 0.5)
export const TACTIC_BONUS = Object.freeze({
  backstabMob: 0.25,
  backstabBoss: 0.30,
  backstabBossWeak: 0.15,
  dualStatus: 0.25,
  wallSlamDmgRatio: 0.25,
  wallSlamStun: 0.50,
  wallSlamCd: 0.60,
  knockBase: 0.75,
  knockChain3: 1.10,
  stoneKnockMul: 0.45,
  wallMargin: 0.25,
  propShiftMin: 0.10
});

/**
 * [F1] 배후 일격 판정: 공격 진입 벡터 normalize(enemy - from)와 적 정면 벡터 (cos(faceAng), sin(faceAng))의 내적 >= 0.50.
 * 공격자가 적의 등 뒤 120도 원뿔에서 파고들어 베었을 때 true.
 */
export function isBackstabHit(from, enemy, faceAng) {
  if (!from || !enemy || typeof faceAng !== 'number' || !Number.isFinite(faceAng)) return false;
  const dx = (enemy.x || 0) - (from.x || 0);
  const dz = (enemy.z || 0) - (from.z || 0);
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return false;
  const fx = Math.cos(faceAng);
  const fz = Math.sin(faceAng);
  const dot = (dx / dist) * fx + (dz / dist) * fz;
  return dot >= BACKSTAB_DOT_MIN;
}

/**
 * [F3] 이중 원념용 순수 원소·저주 4종 활성 카운트.
 * 1) 빙결/한기 (frozen > 0 || chilled || slowT > 0)
 * 2) 화상 (burn > 0 || burning)
 * 3) 중독 (poison > 0)
 * 4) 먹 취약 (inkVulnT > 0)
 * 주의: groggy / stun은 절대 포함하지 않는다 (과폭주 방지).
 */
export function countActiveStatuses(z) {
  if (!z) return 0;
  let c = 0;
  if ((z.frozen || 0) > 0 || !!z.chilled || (z.slowT || 0) > 0) c++;
  if ((z.burn || 0) > 0 || !!z.burning) c++;
  if ((z.poison || 0) > 0) c++;
  if ((z.inkVulnT || 0) > 0) c++;
  return c;
}

/**
 * 합연산 전술 배율 계산: mul = 1 + backstabAdd + dualAdd
 * - 일반·정예 최대 x1.50 (+25% +25%)
 * - 보스 평상/시전 중 최대 x1.55 (+30% +25%)
 * - 보스 약점 중 최대 x1.40 (+15% +25%)
 */
export function calcTacticalBonus(z, rec, opts) {
  const o = opts || {};
  const isBoss = !!(z && z.isBoss);
  const isWeak = !!o.isWeak;
  const from = o.from || (rec && (rec.from || rec.a)) || null;
  const faceAng = (o.faceAng != null) ? o.faceAng : (z ? z.faceAng : null);
  const backstab = !o.noBackstab && isBackstabHit(from, z, faceAng);
  const statusCount = countActiveStatuses(z);
  const dual = statusCount >= 2;
  const backstabAdd = backstab
    ? (isBoss ? (isWeak ? TACTIC_BONUS.backstabBossWeak : TACTIC_BONUS.backstabBoss) : TACTIC_BONUS.backstabMob)
    : 0;
  const dualAdd = dual ? TACTIC_BONUS.dualStatus : 0;
  return {
    backstab,
    dual,
    statusCount,
    backstabAdd,
    dualAdd,
    mul: +(1 + backstabAdd + dualAdd).toFixed(4)
  };
}

/**
 * [F2] 넉백 후 외벽·회랑·3D 기물 격돌 판정 및 클램프 위치 반환.
 * @param {number} tx 넉백 목표 X
 * @param {number} tz 넉백 목표 Z
 * @param {number} r 적 반경
 * @param {object} env { arena, worldBounds, arenaLayout, resolvePropCollision }
 */
export function evalWallSlam(tx, tz, r, env) {
  const e = env || {};
  const rad = r || 0.55;
  const margin = TACTIC_BONUS.wallMargin;
  let x = tx;
  let z = tz;
  let slammed = false;
  let surface = null;

  // 1) 보스 결계 외벽
  if (e.arena && e.arena.r > 0) {
    const ax = e.arena.x || 0, az = e.arena.z || 0;
    const lim = Math.max(1.0, e.arena.r - rad - margin);
    const dx = x - ax, dz = z - az;
    const d = Math.hypot(dx, dz);
    if (d >= lim && d > 1e-4) {
      x = ax + (dx / d) * lim;
      z = az + (dz / d) * lim;
      slammed = true;
      surface = 'arena';
    }
  }

  // 2) 회랑 / 제단 / 월드 외벽
  const wb = e.worldBounds;
  if (wb) {
    const al = e.arenaLayout;
    if (al && al.kind === 'corridor') {
      const hw = Math.max(1.5, (al.halfW || 9.2) - rad - margin);
      const hl = Math.max(2.0, (al.halfL || 22.8) - rad - margin);
      if (x <= wb.x - hw) { x = wb.x - hw; slammed = true; surface = surface || 'corridor'; }
      else if (x >= wb.x + hw) { x = wb.x + hw; slammed = true; surface = surface || 'corridor'; }
      if (z <= wb.z - hl) { z = wb.z - hl; slammed = true; surface = surface || 'corridor'; }
      else if (z >= wb.z + hl) { z = wb.z + hl; slammed = true; surface = surface || 'corridor'; }
    } else if (wb.r > 0) {
      const baseR = (al && al.kind === 'altar' && al.r) ? Math.min(wb.r, al.r) : wb.r;
      const lim = Math.max(2.0, baseR - rad - margin);
      const dx = x - (wb.x || 0), dz = z - (wb.z || 0);
      const d = Math.hypot(dx, dz);
      if (d >= lim && d > 1e-4) {
        x = (wb.x || 0) + (dx / d) * lim;
        z = (wb.z || 0) + (dz / d) * lim;
        slammed = true;
        surface = surface || 'world';
      }
    }
  }

  // 3) 3D 기물 충돌 변위 >= 0.10m
  if (typeof e.resolvePropCollision === 'function') {
    const col = e.resolvePropCollision(x, z, rad);
    if (col) {
      const shift = Math.hypot(col.x - x, col.z - z);
      x = col.x;
      z = col.z;
      if (shift >= TACTIC_BONUS.propShiftMin) {
        slammed = true;
        surface = surface || 'prop';
      }
    }
  }

  return { slammed, surface, x, z };
}
