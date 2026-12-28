/* v2/js/modules/bossPathGimmicks.js — v653 연결 일섬(납도 후딜·구간 보상) + 일섬 경로 특화 보스 기믹 공용 엔진
 * 한 획의 각 구간 판정(resolveDash)과 획 종료(startSeg) 시점에 rec.segs / freeSegTotal / dashSeq 를 받아
 * 경로 기믹을 판정·보상하고, 옥색 경로 예고를 2D 오버레이에 그린다.
 */
import { breakSigProp } from './bossSignatureKit.js?v=v652';

export const CHAIN_SLASH = Object.freeze({
  recoverySec: 0.30,
  segDmgStep: 0.15,
  segChargeAdd: 4,
  finishSegs: 3,
  finishRadiusMul: 1.45,
  finishDmgMul: 0.35
});

/* 경로 기믹 배치: 기믹/시그니처 id → 경로 기믹 종류 */
export const PATH_GIMMICK_BY_ID = Object.freeze({
  ash_brazier_gimmick: 'single_stroke_link',
  bamboo_wailing_culm: 'single_stroke_link',
  obsidian_chain_bulwark: 'single_stroke_link',
  centipedeVenomRing: 'single_stroke_link',
  frostPrismCage: 'single_stroke_link',
  baguaMirror: 'flank_bend_pierce',
  gate_parry_arch: 'flank_bend_pierce',
  blood_altar_ward: 'flank_bend_pierce'
});

const JADE = '#52e8c8';
const JADE_HEX = 0x52e8c8;

function nowMs(rt) { return rt.now ? rt.now() : Date.now(); }

/* ======================= 연결 일섬 ======================= */

function noDelay(rt) { return !!(rt.qa && rt.qa.noDelay); }

/** 납도 후딜 중인지. 패링·간발 회피·인살 종료가 있었으면 즉시 해제한다. */
export function dashRecoveryActive(rt) {
  const S = rt && rt.S;
  if (!S || !(S.dashRecoveryUntil > 0)) return false;
  if (noDelay(rt)) { S.dashRecoveryUntil = 0; return false; }
  const parried = (S.parryOkN || 0) !== (S._recParryN || 0);
  const justDodged = (S.justDashN || 0) !== (S._recJustN || 0);
  const execEnded = !!S._recExecSeen && !S._execCine;
  if (S._execCine) S._recExecSeen = true;
  if (parried || justDodged || execEnded || nowMs(rt) >= S.dashRecoveryUntil) {
    S.dashRecoveryUntil = 0;
    return false;
  }
  return true;
}

/** 한 획이 끝난 시점에만 호출: 납도 후딜 시작 */
function beginDashRecovery(rt) {
  const S = rt.S;
  if (!S || noDelay(rt)) return;
  const sec = (rt.CFG && rt.CFG.dashRecoverySec != null) ? rt.CFG.dashRecoverySec : CHAIN_SLASH.recoverySec;
  if (!(sec > 0)) return;
  S.dashRecoveryUntil = nowMs(rt) + sec * 1000;
  S._recParryN = S.parryOkN || 0;
  S._recJustN = S.justDashN || 0;
  S._recExecSeen = !!S._execCine;
}

/** 매 프레임: 후딜이 끝나면 예약된 획을 즉시 발동 */
export function tickChainedSlash(rt, consume) {
  const S = rt && rt.S;
  if (!S || !S.playing || S.paused) { tickPathGimmicks(rt); return; }
  if (S.dashRecoveryUntil > 0 && !dashRecoveryActive(rt)) {
    const idle = !S.dash && !(S.dashQueue && S.dashQueue.length);
    const queued = (S.inputQueue && S.inputQueue.size() > 0) || !!S.inputBuf;
    if (idle && queued && consume) consume();
  }
  tickPathGimmicks(rt);
}

function segIndexOf(d, rec) {
  if (d && d.target && d.target.freeSlash) return d.target.freeSegIdx || 0;
  return Math.max(0, ((rec && rec.segs && rec.segs.length) || 1) - 1);
}

function strokeSegCount(rec) {
  return (rec && (rec.freeSegTotal || (rec.segs && rec.segs.length))) || 1;
}

/** 구간 판정 직후: 2구간 이상부터 구간당 참 게이지 +4 */
function rewardChainSegment(rt, d) {
  const rec = rt.S && rt.S.lastDash;
  if (!rec || !d || d.forbiddenHit || d.shieldHit) return;
  const idx = segIndexOf(d, rec);
  rec.chainSegIdx = idx;
  if (idx >= 1 && rt.addCharge) rt.addCharge(CHAIN_SLASH.segChargeAdd);
}

/** 마지막 구간 착지: 3구간 이상 연결 획 마무리 충격파·피해 보너스 + 연결 수 표시 */
function rewardChainFinish(rt, d) {
  const S = rt.S, rec = S && S.lastDash;
  if (!rec || !d || (S.dashQueue && S.dashQueue.length)) return;
  const n = strokeSegCount(rec);
  if (n < CHAIN_SLASH.finishSegs || rec._chainFinishDone) return;
  rec._chainFinishDone = true;
  const at = d.to;
  const R = (rt.CFG.landShockR || 1.6) * CHAIN_SLASH.finishRadiusMul * (1 + 0.12 * (n - 3));
  const dmg = Math.max(1, (rt.dashDmg ? rt.dashDmg() : 2.5) * CHAIN_SLASH.finishDmgMul * (1 + 0.25 * (n - 3)));
  const zs = S.zombies || [];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    if (!z || !z.alive || z.isClone || z.isSigProp) continue;
    if (Math.hypot(z.x - at.x, z.z - at.z) > R + (z.r || 0.55)) continue;
    rt.hurtZombie(z, dmg, 'chain-finish', rec);
    if (z.alive && !z.isBoss) z.stun = Math.max(z.stun || 0, 0.35);
  }
  const label = n + '연결 일섬!';
  if (rt.spawnFloater) rt.spawnFloater(at.x, at.z, label, 'crit');
  if (rt.showJudge) rt.showJudge(label);
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnShockRing(at.x, at.z, { r0: 0.5, r1: R * 1.25, colorHex: JADE_HEX, coreHex: 0xf0fffb, dur: 0.42 });
    rt.three.vfx3d.spawnSparks(at.x, at.z, 10 + n * 3, { color: JADE_HEX, speed: 7.0 });
  }
  if (rt.audio && rt.audio.slash) rt.audio.slash(1.2, n, Math.min(3, n));
  if (rt.haptic) rt.haptic([12, 10, 22]);
}

/* ======================= 경로 판정 도우미 ======================= */

function segDist(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 < 1e-9 ? 0 : ((px - a.x) * dx + (pz - a.z) * dz) / l2;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

/** 선분이 원(중심 c, 반경 r)을 지나는 진입 매개변수(0~1). 안 지나면 -1 */
function segCircleEntry(a, b, c, r) {
  if (Math.hypot(a.x - c.x, a.z - c.z) <= r) return 0;
  const dx = b.x - a.x, dz = b.z - a.z;
  const fx = a.x - c.x, fz = a.z - c.z;
  const A = dx * dx + dz * dz;
  if (A < 1e-9) return -1;
  const B = 2 * (fx * dx + fz * dz);
  const C = fx * fx + fz * fz - r * r;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return -1;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return (t >= 0 && t <= 1) ? t : -1;
}

function angDiff(a, b) {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

function pathR(rt) { return rt.pathR ? rt.pathR() : 0.9; }

function strokeSegs(rec) {
  return (rec && rec.segs) || [];
}

function isFreeStroke(rec) {
  return !!(rec && rec.freeSlash);
}

/* ======================= 경로 기믹 상태 ======================= */

function activeGimmick(rt) {
  const b = rt.S && rt.S.boss;
  if (!b || !b.alive) return null;
  if (b.state === 'dungeonGimmick' && b.dg && !b.dg.done) return b;
  return null;
}

function propsOf(rt, tag) {
  const out = [];
  const zs = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < zs.length; i++) {
    const p = zs[i];
    if (p && p.isSigProp && p.sigTag === tag) out.push(p);
  }
  return out;
}

function initPathGimmick(rt, b) {
  const kind = PATH_GIMMICK_BY_ID[b.dg.id];
  if (!kind) { b.dg._pathChecked = true; return; }
  const g = b.dg;
  g._pathChecked = true;
  const hero = rt.S.hero;
  const pg = {
    kind, id: g.id, done: false,
    faceA: Math.atan2(hero.z - b.z, hero.x - b.x),
    cuts: [], respawn: [], banner: ''
  };
  b.pathG = pg;
  if (kind === 'single_stroke_link') {
    pg.banner = '사슬로 묶인 기물을 한 획 꺾기로 동시 절단!';
    const props = propsOf(rt, g.tag);
    for (let i = 0; i < props.length; i++) { props[i].pathLink = true; props[i].pathCut = false; }
    pg.need = Math.max(2, Math.min(props.length || 2, g.needKills || 2));
    /* 기존 '아무렇게나 베기' 완료 판정을 끄고 경로 판정으로 대체 */
    g.needKills = 0;
    g.needBreaks = 0;
  } else if (kind === 'flank_bend_pierce') {
    pg.banner = '붉은 전면 방패는 우회! 옥색 배후 급소를 꺾어 관통';
    pg.frontHalf = (150 / 2) * Math.PI / 180;
    pg.rearHalf = (120 / 2) * Math.PI / 180;
    pg.rearHit = false;
    pg.frontHit = false;
    if (g.tag) {
      const props = propsOf(rt, g.tag);
      for (let i = 0; i < props.length; i++) breakSigProp(props[i]);
    }
    g.needKills = 0;
    g.needBreaks = 0;
    g.sweetAt = 1e9;
    g.sweetOpen = false;
    g.answer = 'gimmick';
  }
}

function tickPathGimmicks(rt) {
  const S = rt && rt.S;
  if (!S) return;
  const b = S.boss;
  if (b && b.pathG && (b.state !== 'dungeonGimmick' || !b.dg || b.dg.id !== b.pathG.id || !b.alive)) {
    cleanupPathGimmick(rt, b);
  }
  const act = activeGimmick(rt);
  if (act && act.dg && !act.dg._pathChecked) initPathGimmick(rt, act);
  if (b && b.pathG && b.pathG.kind === 'single_stroke_link') tickLinkRespawn(rt, b.pathG);
}

function cleanupPathGimmick(rt, b) {
  const pg = b.pathG;
  if (pg && pg.kind === 'single_stroke_link') {
    const zs = S_zombies(rt);
    for (let i = 0; i < zs.length; i++) if (zs[i] && zs[i].pathLink) zs[i].pathLink = false;
  }
  b.pathG = null;
}

function S_zombies(rt) { return (rt.S && rt.S.zombies) || []; }

function tickLinkRespawn(rt, pg) {
  if (!pg.respawn.length) return;
  const t = nowMs(rt);
  for (let i = pg.respawn.length - 1; i >= 0; i--) {
    const r = pg.respawn[i];
    if (t < r.at) continue;
    pg.respawn.splice(i, 1);
    const p = r.p;
    if (!p || pg.done) continue;
    p.pathCut = false;
    p.alive = true;
    if (p.obj) p.obj.visible = true;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(p.x, p.z, { r0: 0.3, r1: 1.6, colorHex: JADE_HEX, dur: 0.3 });
  }
}

/** 시그니처 기물 피격 가로채기: 경로 기믹 기물이면 여기서 처리 */
export function cutSigPropForPath(z, rec) {
  const rt = z && z.sigRt;
  const b = z && z.sigBoss;
  const pg = b && b.pathG;
  if (rt && pg && !pg.done && pg.kind === 'single_stroke_link' && z.pathLink) {
    if (z.pathCut) return true;
    z.pathCut = true;
    z.pathCutSeq = rt.S.dashSeq || 0;
    z.pathCutRec = rec || rt.S.lastDash || null;
    if (z.obj) z.obj.visible = false;
    pg.cuts.push(z);
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(z.x, z.z, 8, { color: JADE_HEX, speed: 5.5 });
    return true;
  }
  return breakSigProp(z);
}

function grantCharge(rt, n) {
  if (rt.addCharge) rt.addCharge(n);
  else if (rt.S) rt.S.charge = Math.min((rt.CFG && rt.CFG.cleaveCharge) || 100, (rt.S.charge || 0) + n);
}

function forceGroggy(rt, b, poise) {
  if (!rt.bossPoise) return;
  rt.bossPoise(b, Math.max(poise, (b.poise == null ? 6 : b.poise) + 0.01));
}

function endGimmickSuccess(rt, b, pg) {
  pg.done = true;
  const g = b.dg;
  if (g && g.tag) {
    const props = propsOf(rt, g.tag);
    for (let i = 0; i < props.length; i++) breakSigProp(props[i]);
  }
  b.dg = null;
}

function succeedLink(rt, b, pg) {
  endGimmickSuccess(rt, b, pg);
  forceGroggy(rt, b, 3.0);
  grantCharge(rt, 30);
  if (rt.showJudge) rt.showJudge('한 획 동시 절단! 자세 붕괴');
  if (rt.spawnFloater) rt.spawnFloater(b.x, b.z, '동시 절단! 참 +30', 'crit');
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(b.x, b.z, { radius: 4.6, colorHex: JADE_HEX, ring: true, sparkCount: 18, debrisCount: 8 });
  if (rt.audio && rt.audio.gong) rt.audio.gong();
}

function failLinkPartial(rt, b, pg, cuts) {
  const at = nowMs(rt) + 600;
  for (let i = 0; i < cuts.length; i++) pg.respawn.push({ p: cuts[i], at });
  if (rt.showJudge) rt.showJudge('한 획으로 동시 절단!');
  if (cuts[0] && rt.spawnFloater) rt.spawnFloater(cuts[0].x, cuts[0].z, '한 획으로 동시 절단!', 'warn');
}

/** 획 종료 시 TOP 1 판정 */
function judgeLinkStroke(rt, b, pg, rec) {
  const seq = rt.S.dashSeq || 0;
  const cuts = pg.cuts.filter(function (p) { return p.pathCut && p.pathCutSeq === seq; });
  pg.cuts = pg.cuts.filter(function (p) { return !(p.pathCut && p.pathCutSeq === seq); });
  if (!cuts.length) return;
  const linked = isFreeStroke(rec) && strokeSegCount(rec) >= 2;
  if (linked && cuts.length >= pg.need) { succeedLink(rt, b, pg); return; }
  failLinkPartial(rt, b, pg, cuts);
}

/* ======================= 구간/획 훅 ======================= */

/** resolveDash 끝: 이번 구간 경로 기록 후 구간 보상 */
function judgeFlankSegment(rt, d) {
  const b = rt.S.boss;
  const pg = b && b.pathG;
  if (!b || !b.alive || !pg || pg.done || pg.kind !== 'flank_bend_pierce' || !b.dg || d.forbiddenHit) return;
  const a = d.from, c = d.raw || d.to;
  const R = pathR(rt) + (b.r || 1.4);
  const t = segCircleEntry(a, c, b, R);
  if (t < 0) return;
  const ex = a.x + (c.x - a.x) * t, ez = a.z + (c.z - a.z) * t;
  let sideA = Math.atan2(ez - b.z, ex - b.x);
  if (Math.hypot(a.x - b.x, a.z - b.z) > R + 0.01) sideA = Math.atan2(a.z - b.z, a.x - b.x);
  if (angDiff(sideA, pg.faceA) <= pg.frontHalf) {
    pg.frontHit = true;
    rt.S.dashQueue = [];
    rt.S.iframe = 0;
    if (rt.heroHurtForce) rt.heroHurtForce(16, '전면 방패에 튕겨났습니다.', { vuln: false });
    if (rt.showJudge) rt.showJudge('전면 방패 튕김 · 배후로 꺾어라!');
    if (rt.spawnFloater) rt.spawnFloater(ex, ez, '방패 튕김', 'warn');
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnSparks(ex, ez, 14, { color: 0xff5a4a, speed: 7 });
    if (rt.audio && rt.audio.parry) rt.audio.parry();
    return;
  }
  if (angDiff(sideA, pg.faceA + Math.PI) <= pg.rearHalf) pg.rearHit = true;
}

function succeedFlank(rt, b, pg) {
  endGimmickSuccess(rt, b, pg);
  const dmg = Math.max(1, Math.round((b.maxHp || 1000) * 0.08));
  b.hp = Math.max(1, (b.hp || 1) - dmg);
  if (rt.bossPoise) rt.bossPoise(b, 3.2);
  if (rt.spawnFloater) rt.spawnFloater(b.x, b.z, '방패 파쇄 -' + dmg, 'crit');
  if (rt.showJudge) rt.showJudge('배후 급소 관통! 방패 파쇄');
  if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(b.x, b.z, { radius: 4.8, colorHex: JADE_HEX, ring: true, sparkCount: 20, debrisCount: 10 });
  if (rt.audio && rt.audio.gong) rt.audio.gong();
  if (b.alive && b.state !== 'groggy') { b.state = 'stun'; b.stateT = 0; b.stunT = 1.8; }
}

function judgeFlankStroke(rt, b, pg, rec) {
  if (!pg.rearHit || pg.frontHit) { pg.rearHit = false; return; }
  pg.rearHit = false;
  if (isFreeStroke(rec) && strokeSegCount(rec) >= 2) succeedFlank(rt, b, pg);
  else if (rt.showJudge) rt.showJudge('배후 급소는 꺾어서 관통!');
}

export function notePathSegment(rt, d) {
  if (!rt || !rt.S || !d) return;
  rewardChainSegment(rt, d);
  judgeFlankSegment(rt, d);
}

/** landDash 끝: 마지막 구간이면 연결 마무리 보상 */
export function notePathLand(rt, d) {
  if (!rt || !rt.S || !d) return;
  rewardChainFinish(rt, d);
}

/** startSeg 에서 획이 끝났을 때: 경로 기믹 획 판정 + 납도 후딜 */
export function finishPathStroke(rt) {
  const S = rt && rt.S;
  if (!S) return;
  const rec = S.lastDash;
  const b = S.boss;
  if (b && b.alive && b.pathG && !b.pathG.done && rec) {
    if (b.pathG.kind === 'single_stroke_link') judgeLinkStroke(rt, b, b.pathG, rec);
    else if (b.pathG.kind === 'flank_bend_pierce') judgeFlankStroke(rt, b, b.pathG, rec);
  }
  beginDashRecovery(rt);
}

/* ======================= 옥색 경로 예고 ======================= */

function proj(rt, x, z) { return rt.projectXZ(x, z, 0.06); }

function drawDashed(ctx, pts, color, width) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.setLineDash([10, 7]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawArrowHead(ctx, from, to, color) {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - Math.cos(a - 0.42) * 14, to.y - Math.sin(a - 0.42) * 14);
  ctx.lineTo(to.x - Math.cos(a + 0.42) * 14, to.y - Math.sin(a + 0.42) * 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBanner(ctx, r, text) {
  if (!text) return;
  ctx.save();
  ctx.font = '700 15px sans-serif';
  const w = Math.min(r.width - 24, ctx.measureText(text).width + 28);
  const x = (r.width - w) / 2, y = Math.max(64, r.height * 0.11);
  ctx.fillStyle = 'rgba(8,22,20,0.82)';
  ctx.strokeStyle = 'rgba(82,232,200,0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, 28, 8); else ctx.rect(x, y, w, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d8fff5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, r.width / 2, y + 14, w - 12);
  ctx.restore();
}

function drawFlankGuide(ctx, rt, b, pg) {
  const c = proj(rt, b.x, b.z);
  const wpc = rt.worldPerCss ? rt.worldPerCss() : 30;
  const R = 5.2 * wpc;
  const edge = proj(rt, b.x + Math.cos(pg.faceA) * 5.2, b.z + Math.sin(pg.faceA) * 5.2);
  const fa = Math.atan2(edge.y - c.y, edge.x - c.x);
  ctx.save();
  ctx.fillStyle = 'rgba(220,48,48,0.26)';
  ctx.strokeStyle = 'rgba(255,90,74,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y);
  ctx.arc(c.x, c.y, R, fa - pg.frontHalf, fa + pg.frontHalf);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const back = proj(rt, b.x - Math.cos(pg.faceA) * 5.2, b.z - Math.sin(pg.faceA) * 5.2);
  const ba = Math.atan2(back.y - c.y, back.x - c.x);
  ctx.fillStyle = 'rgba(82,232,200,0.28)';
  ctx.strokeStyle = JADE;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y);
  ctx.arc(c.x, c.y, R * 0.82, ba - pg.rearHalf, ba + pg.rearHalf);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  const spot = proj(rt, b.x - Math.cos(pg.faceA) * ((b.r || 1.4) + 0.9), b.z - Math.sin(pg.faceA) * ((b.r || 1.4) + 0.9));
  ctx.save();
  ctx.strokeStyle = JADE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(spot.x, spot.y, 13, 0, Math.PI * 2);
  ctx.moveTo(spot.x - 18, spot.y); ctx.lineTo(spot.x + 18, spot.y);
  ctx.moveTo(spot.x, spot.y - 18); ctx.lineTo(spot.x, spot.y + 18);
  ctx.stroke();
  ctx.restore();
  const hero = rt.S.hero;
  const sideA = pg.faceA + Math.PI * 0.62;
  const side = proj(rt, b.x + Math.cos(sideA) * 4.6, b.z + Math.sin(sideA) * 4.6);
  const pts = [proj(rt, hero.x, hero.z), side, spot];
  drawDashed(ctx, pts, JADE, 3.5);
  drawArrowHead(ctx, side, spot, JADE);
}

function drawLinkGuide(ctx, rt, b, pg) {
  const props = propsOf(rt, b.dg.tag).filter(function (p) { return p.alive; });
  if (props.length < 2) return;
  const hero = rt.S.hero;
  const order = props.slice().sort(function (p, q) {
    return Math.hypot(p.x - hero.x, p.z - hero.z) - Math.hypot(q.x - hero.x, q.z - hero.z);
  });
  const pts = [proj(rt, hero.x, hero.z)];
  for (let i = 0; i < order.length; i++) pts.push(proj(rt, order[i].x, order[i].z));
  /* 사슬 */
  ctx.save();
  ctx.strokeStyle = 'rgba(180,190,196,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < props.length; i++) {
    const q = props[(i + 1) % props.length];
    if (props.length === 2 && i === 1) break;
    const a = proj(rt, props[i].x, props[i].z), c = proj(rt, q.x, q.z);
    ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y);
  }
  ctx.stroke();
  ctx.restore();
  drawDashed(ctx, pts, JADE, 3.5);
  drawArrowHead(ctx, pts[pts.length - 2], pts[pts.length - 1], JADE);
  for (let i = 0; i < order.length; i++) {
    const p = proj(rt, order[i].x, order[i].z);
    ctx.save();
    ctx.strokeStyle = order[i].pathCut ? 'rgba(82,232,200,0.35)' : JADE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawPathGimmicks(rt, ctx, r) {
  const S = rt && rt.S;
  const b = S && S.boss;
  if (!b || !b.alive || !b.pathG || b.pathG.done || !b.dg || !ctx || !rt.projectXZ) return;
  const pg = b.pathG;
  if (pg.kind === 'single_stroke_link') drawLinkGuide(ctx, rt, b, pg);
  else if (pg.kind === 'flank_bend_pierce') drawFlankGuide(ctx, rt, b, pg);
  drawBanner(ctx, r, pg.banner);
}
