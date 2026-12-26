/* v2/js/modules/combatVisualLoot.js — 심안: 묵검 v445 3D 검기 아크·잔영·사망 연출·전리품 흡수 모듈 */

import { HITSTOP_TIERS, resolveContrastingSparkHex, resolveSlashSyncProfile } from './slashHitfeel.js?v=v629';

export function createCombatVisualLoot(deps) {
  const {
    $, rt, upLv, codexB, hurtZombie, spawnArtFx, addShake, addDirRecoil, addCamPunch,
    triggerSafeImpactFrame, bumpLiveStyle, checkEvolutions, openLevelUp, triggerGroundCrackHeat, gainXp
  } = deps;

function makeSlash(from, to, shape) {
  const stShape = (rt.SHAPE_STYLE && shape && rt.SHAPE_STYLE[shape]) || null;
  const wMul = (stShape && stShape.widthMul) || 1.0;
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.max(0.2, Math.hypot(dx, dz));
  const yaw = Math.atan2(-dz, dx);
  const elemNow = rt.S ? rt.curElem() : null;
  const tr = rt.trailOf(rt.save);
  const trId = (tr && tr.id) || 'ink';
  const isCustomTrail = trId !== 'ink';
  const flv = rt.swordForgeLv(rt.save);
  const isTranscend = flv >= 6;
  const isBolt = (shape === 'z' || shape === 'bolt' || elemNow === 'lightning' || (rt.S && rt.S.lastStroke === 'bolt'));

  const elemEdge = elemNow === 'fire' ? 0xff6e32
    : (elemNow === 'ice' ? 0x72dcf8
    : (elemNow === 'poison' ? 0x6ac878
    : (isBolt ? 0x66e8ff : 0x38f2be)));
  const colorHex = isCustomTrail ? tr.coreHex : (isTranscend ? 0xffcc58 : elemEdge);
  const coreHex = isCustomTrail ? (tr.hotHex != null ? tr.hotHex : 0xffffff) : 0xf4fffc;
  const inkHex = elemNow === 'fire' ? 0x1c0b06 : (elemNow === 'ice' ? 0x07131c : 0x061612);
  const midX = (from.x + to.x) * 0.5, midZ = (from.z + to.z) * 0.5;
  let ribbonMesh = null;

  const contrastSparkHex = resolveContrastingSparkHex(colorHex);
  const nextStep = ((rt.fxinkStat && rt.fxinkStat.slashes) || 0) + 1;
  const sync = resolveSlashSyncProfile(shape, nextStep, len);
  if (rt.three && rt.three.vfx3d) {
    const vfx = rt.three.vfx3d;
    ribbonMesh = vfx.spawnSlashRibbon(from, to, {
      straight: false,
      width: Math.min(2.45, Math.max(1.55, 1.82 * wMul * sync.widthMul)),
      height: sync.height,
      arcLift: sync.arcLift,
      bowMul: sync.bowMul,
      side: sync.side,
      tiltY: sync.tiltY,
      roll0: sync.roll0,
      roll1: sync.roll1,
      lenMul: sync.lenMul,
      sweepRad: sync.sweepRad,
      radiusMul: sync.radiusMul,
      lingerDur: sync.lingerDur,
      colorHex,
      coreHex,
      inkHex,
      dur: 0.36
    });
    vfx.spawnSlashRibbon(from, to, {
      straight: true,
      width: 0.16,
      height: sync.height,
      arcLift: 0.10,
      side: -sync.side,
      tiltY: 0.06,
      colorHex,
      coreHex: 0xffffff,
      inkHex,
      dur: 0.15
    });
    const sparkCnt = trId === 'gold_leaf' ? 20 : (trId === 'crimson_moon' ? 16 : (trId === 'jade_bamboo' ? 16 : 14));
    vfx.spawnLightning(
      { x: from.x, y: 1.02, z: from.z },
      { x: to.x, y: 0.88, z: to.z },
      { color: colorHex, core: coreHex, hold: 0.09, fade: 0.17, rerollEvery: 0.036, widthMul: 0.78, sparks: Math.round(sparkCnt * 0.85), sparkColor: contrastSparkHex, haloR: 2.35 }
    );
    if (sync.doubleLightning) {
      const nx = -dz / len, nz = dx / len;
      vfx.spawnLightning(
        { x: from.x + nx * 0.44, y: 1.18, z: from.z + nz * 0.44 },
        { x: to.x - nx * 0.44, y: 0.96, z: to.z - nz * 0.44 },
        { color: contrastSparkHex, core: 0xffffff, hold: 0.10, fade: 0.19, rerollEvery: 0.032, widthMul: 0.86, sparks: 6, sparkColor: colorHex, haloR: 2.15 }
      );
    }
    vfx.spawnSparks(midX, midZ, Math.round(sparkCnt * 0.7), { y: 0.68, color: contrastSparkHex, speed: 8.2 });
    if (vfx.spawnInkTrail) vfx.spawnInkTrail(from, to, 6);
    vfx.spawnSmokePlume(midX, midZ, (elemNow === 'fire' ? 6 : 5) + (sync.extraSmoke || 0), { tint: 'soot', y: 0.42, scale: 1.24, speed: 1.85, life: 0.70, opacity: 0.56, spread: 1.18 });
    vfx.spawnShockRing(to.x, to.z, { r0: 0.48, r1: trId === 'gold_leaf' ? 4.2 : 3.7, colorHex, coreHex, dur: 0.44 });
    vfx.spawnBattleScar(midX, midZ, { rotY: Math.atan2(dz, dx), length: Math.min(7.6, Math.max(4.4, len * 1.08)), width: 2.55, colorHex, dur: 1.15 });
    vfx.spawnGroundMark(midX, midZ, {
      mode: elemNow === 'ice' ? 'frost' : 'slash',
      radius: Math.max(1.35, len * 0.44),
      rotY: yaw,
      colorHex,
      dur: elemNow === 'ice' ? 1.8 : 1.35
    });
    if (trId === 'jade_bamboo') triggerGroundCrackHeat(to.x, to.z, 3.2, 0x42e8a8);
    else if (trId === 'crimson_moon') triggerGroundCrackHeat(to.x, to.z, 3.5, 0xff3b28);
    else if (trId === 'gold_leaf') triggerGroundCrackHeat(to.x, to.z, 3.8, 0xffcc44);
    else if (isBolt) triggerGroundCrackHeat(to.x, to.z, 3.4, 0x66e8ff);
  }
  if (addDirRecoil) addDirRecoil(dx, dz, 0.16, 0.11);
  if (rt.three && rt.three.heroSpr && rt.art.slashChar) rt.art.slashChar(rt.three.heroSpr, 1.0, shape, sync);
  if (rt.three && rt.three.lights) {
    const burstInt = trId === 'gold_leaf' ? 10.5 : (trId === 'crimson_moon' ? 9.5 : (isBolt ? 8.2 : (elemNow ? 8.0 : 7.4)));
    rt.three.lights.burst(midX, 1.4, midZ, { color: colorHex, intensity: burstInt, duration: 0.22, distance: 16 });
  }
  if (!isCustomTrail && !isBolt) {
    triggerGroundCrackHeat(to.x, to.z, elemNow ? 3.2 : 2.4, colorHex);
  }
  rt.fxinkStat.slashes++;
  return ribbonMesh;
}
function makeBossSlash(from, to, opts) {
  if (!rt.three || !rt.three.scene || !from || !to) return null;
  opts = opts || {};
  const actNo = rt.actOf((rt.S && rt.S.stageNo) || rt.save.stage || 1);
  const ACT_SLASH_PAL = {
    1: { accent: 0xe84830, spark: 0xff783c, crack: 0xff5a30, smoke: 'soot' },
    2: { accent: 0x62d6f5, spark: 0x9cf0ff, crack: 0x5cc8ff, smoke: 'snow' },
    3: { accent: 0xf24236, spark: 0xff8c42, crack: 0xff4632, smoke: 'soot' },
    4: { accent: 0xb978ff, spark: 0xd9a8ff, crack: 0xa662ff, smoke: 'soot' }
  };
  const pal = ACT_SLASH_PAL[actNo] || ACT_SLASH_PAL[1];
  const width = opts.width || 2.8;
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.max(0.4, Math.hypot(dx, dz));
  const yaw = Math.atan2(-dz, dx);
  const midX = (from.x + to.x) * 0.5, midZ = (from.z + to.z) * 0.5;
  let ribbonMesh = null;
  if (rt.three.vfx3d) {
    const vfx = rt.three.vfx3d;
    ribbonMesh = vfx.spawnSlashRibbon(from, to, {
      isBoss: true,
      width: Math.max(1.5, width * 0.72),
      height: opts.height || 1.15,
      colorHex: opts.lightColor || pal.accent,
      coreHex: 0xffe8cc,
      inkHex: 0x160708,
      dur: 0.42
    });
    vfx.spawnGroundMark(midX, midZ, {
      mode: 'slash',
      radius: Math.max(1.8, len * 0.48),
      rotY: yaw,
      colorHex: pal.crack,
      dur: 2.8
    });
    vfx.spawnSmokePlume(to.x, to.z, 4, { tint: pal.smoke, scale: 1.15, speed: 2.2, life: 0.75 });
    vfx.spawnDebris(to.x, to.z, 5, { colorHex: actNo === 2 ? 0x8ccbe6 : 0x4b4642, speed: 5.8, scale: 0.9 });
    vfx.spawnSparks(to.x, to.z, 14, { color: pal.spark, speed: 7.4 });
    triggerGroundCrackHeat(to.x, to.z, Math.max(3.8, width * 1.3), pal.crack);
  }
  if (rt.three.lights) {
    rt.three.lights.burst(midX, 1.45, midZ, {
      color: opts.lightColor || pal.accent, intensity: 6.2, duration: 0.30, distance: 15
    });
  }
  return ribbonMesh;
}
function afterimages(from, to) {
  if (!rt.three || !rt.three.vfx3d || !from || !to) return;
  const tr = rt.trailOf ? rt.trailOf(rt.save) : null;
  const isCustom = !!(tr && tr.id && tr.id !== 'ink');
  const elemNow = rt.S ? rt.curElem() : null;
  const colHex = isCustom ? tr.coreHex : (elemNow === 'fire' ? 0xff8240 : (elemNow === 'ice' ? 0x72dcf8 : (elemNow === 'poison' ? 0x6ac878 : 0x38f2be)));
  rt.three.vfx3d.spawnDashWake(from, to, { count: 4, colorHex: colHex, elementTrail: true });
}
function cutBoss(s) { cutSpirit(s); }
/* §4.2 빈틈 고리: 걷는 보스의 빈틈은 1.6초에 한 번 열린다. 다음 빈틈까지의 진행을 돌려준다. */
function gapInfo(s) {
  const basePeriod = rt.CFG.gapPeriod || 1.6;
  const period = basePeriod * ((rt.relicOn && rt.relicOn(rt.save, 'eye')) ? 0.8 : 1);
  const t = (rt.S.elapsed || 0) - ((s && s.walkCutAt != null) ? s.walkCutAt : -9);
  const u = rt.clamp(t / period, 0, 1);
  return { open: u >= 1, progress: u, readyIn: Math.max(0, period - t), period: period };
}
function cutSpirit(s) {
  if (!s || !s.alive) return;
  if (s.kind === 'spirit') return;
  if (s.isBoss && s.state === 'clash' && s.clash && rt.clashStroke) { rt.clashStroke(s.clash.shape); return; }
  if (s.isBoss && s.state === 'chant' && s.chant && rt.chantStroke) { rt.chantStroke(s.chant.seq[s.chant.i]); return; }
  if (s.isBoss && s.state === 'shuffle' && s.shuffle && !s.shuffle.locked && s.shuffle.gold > 0) {
    s.shuffle.locked = true;
    s.shuffle.gold = 0;
    if (rt.S) rt.S.shuffleLock = (rt.S.shuffleLock || 0) + 1;
    rt.notePatSeen('shuffle', 'lock');
    rt.bossPoise(s, 1.5);
    rt.bossFx.triggerSmokeBurst(s.x, s.z, true);
    rt.showJudge('무늬 고정! 강인도 타격!');
    if (rt.audio) rt.audio.breakCue();
    if (s.state === 'shuffle') { s.openUntil = Math.max(s.openUntil || 0, rt.S.elapsed + 1.8); }
    return;
  }
  /* v284: 일반 일섬으로 보스 시전 패턴(telegraph/slamTele/sweepTele/volleyTele/charge/stun/groggy)을
     무조건 캔슬·무한 경직시키던 구 v0.2x 문양 매칭 잔재 제거!
     본체 찾기(clones)와 은신 노출 직후 간파(veil)만 적중 파훼로 빈틈을 연다. */
  if (s.isBoss && s.hp && !s.hidden && !(s.openUntil > rt.S.elapsed) &&
      (s.state === 'clones' || s.state === 'veil')) {
    const wasClones = s.state === 'clones';
    rt.endBossSide(s);
    s.openUntil = rt.S.elapsed + 1.8 + (s.chilled ? 0.4 : 0);
    s.chilled = false; s.state = 'stun'; s.stateT = 0; s.leapY = 0;
    rt.bossFx.triggerSmokeBurst(s.x, s.z, true);
    rt.showJudge(wasClones ? '본체 간파 · 빈틈!' : '은신 간파 · 빈틈!');
    if (rt.audio) rt.audio.breakCue();
  }
}

function destroySpirit(s) {
  if (!s || s.kind !== 'spirit') return;
  s.alive = false;
  if (s.obj && rt.three) {
    if (rt.art && rt.art.disposeChar) rt.art.disposeChar(s.obj);
    rt.three.scene.remove(s.obj);
  }
  if (rt.S && rt.S.spirits) { let w = 0; for (let i = 0; i < rt.S.spirits.length; i++) { if (rt.S.spirits[i] && rt.S.spirits[i].alive) rt.S.spirits[w++] = rt.S.spirits[i]; } rt.S.spirits.length = w; }
}
function addHitstop(sec, opts) {
  if (!rt.S) return;
  const queued = !!(rt.S.inputQueue && rt.S.inputQueue.size() > 0);
  const cap = (opts && opts.bossBreak) ? 0.125 : (queued ? HITSTOP_TIERS.queuedCap : Math.min(HITSTOP_TIERS.maxCap, rt.CFG.hitstopKillMax || HITSTOP_TIERS.maxCap));
  const prev = rt.S.hitstop || 0;
  const next = Math.min(cap, Math.max(prev, sec || 0));
  rt.S.hitstop = next;
  const added = Math.max(0, next - prev);
  if (added > 0 && rt.S.lastDash) rt.S.lastDash.hitstopMs = (rt.S.lastDash.hitstopMs || 0) + added * 1000;
  if (added > 0 && rt.pulseImpactChroma) rt.pulseImpactChroma(Math.min(1, 0.36 + added * 8.5));
}
function addStrokeHitstop(rec, sec) {
  if (!rec) { addHitstop(sec); return; }
  const cap = Math.min(HITSTOP_TIERS.maxCap, rt.CFG.hitstopHitCap || HITSTOP_TIERS.maxCap);
  const target = Math.min(cap, sec || 0);
  const used = rec.hsUsed || 0;
  if (target <= used) return;
  rec.hsUsed = target;
  addHitstop(target);
}
/* A slain body sinks and fades over dieDur instead of vanishing on the spot. */
function startDying(obj) {
  rt.three.dying = rt.three.dying || [];
  if (obj.userData && obj.userData.iceCage) obj.userData.iceCage.visible = false;
  if (obj.userData && obj.userData.fireVfx) obj.userData.fireVfx.visible = false;
  if (obj.userData && obj.userData.poisonVfx) obj.userData.poisonVfx.visible = false;
  if (obj.userData && obj.userData.m3d) { obj.userData.m3d.iceOn = false; obj.userData.m3d.fireOn = false; obj.userData.m3d.poisonOn = false; }
  if (obj.userData && obj.userData.tele) obj.userData.tele.visible = false;
  const mats = [];
  obj.traverse(function (o) {
    if (!o.visible || !o.material || o.material.opacity == null) return;
    if (o.material.userData && o.material.userData.sharedMat) return;
    mats.push([o.material, o.material.opacity]);
  });
  const hasAnim = !!(rt.art && rt.art.startMonsterDeath && rt.art.startMonsterDeath(obj));
  rt.three.dying.push({ obj: obj, t: 0, dur: hasAnim ? 0.90 : (rt.CFG.dieDur || 0.5), mats: mats, y0: obj.position.y, hasAnim: hasAnim });
}
function stepDying(dt) {
  if (!rt.three || !rt.three.dying || !rt.three.dying.length) return;
  const list = rt.three.dying;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    d.t += dt;
    const k = Math.min(1, d.t / d.dur);
    if (d.hasAnim) {
      if (rt.art && rt.art.tickMonsterDeath) rt.art.tickMonsterDeath(d.obj, dt);
      const fadeK = k > 0.62 ? (k - 0.62) / 0.38 : 0;
      if (fadeK > 0) {
        for (let j = 0; j < d.mats.length; j++) {
          d.mats[j][0].opacity = d.mats[j][1] * (1 - fadeK);
          d.mats[j][0].transparent = true;
        }
      }
    } else {
      for (let j = 0; j < d.mats.length; j++) {
        d.mats[j][0].opacity = d.mats[j][1] * (1 - k);
        d.mats[j][0].transparent = true;
      }
      d.obj.scale.set(1 + 0.25 * k, 1 - 0.55 * k, 1);
      d.obj.position.y = d.y0 - 0.3 * k;
    }
    if (k >= 1) {
      if (rt.art && rt.art.disposeChar) rt.art.disposeChar(d.obj);
      rt.three.scene.remove(d.obj);
    } else {
      list[w++] = d;
    }
  }
  list.length = w;
}

function dropType() {
  /* v544 + v630 A1: 일반 웨이브에서는 위기 회복 구슬 유지, 보스전 중에는 드롭 억제(호리병 리듬) */
  const bossActive = !!(rt.S && rt.S.boss && rt.S.boss.alive);
  const maxH = (rt.maxHp && rt.S) ? rt.maxHp() : 0;
  if (!bossActive && maxH > 0 && rt.S && rt.S.hp > 0 && rt.S.hp < maxH * 0.45 && Math.random() < 0.10) return 'heal';
  return Math.random() < 0.65 ? 'coin' : 'xp';
}
function grantKill(mul) {
  /* v0.30 §7.2: 모드 배율 · v0.32 §6.1: 지형 배율 · v1.76: 막별 엽전 배율(3막 ×1.35, 4막 ×1.75) · v278: 윤회 rewardScale 연동 */
  const st = rt.S && rt.S.stage;
  const actMul = (st && st.isInfinite)
    ? Math.max(1.75, st.rewardScale || 1.75)
    : (rt.actCoinMul ? rt.actCoinMul(rt.actOf((rt.S && rt.S.stageNo) || 1)) : 1);
  const _roleCoin = (st && st.role === '쾌속 토벌') ? 1.15 : 1.0;
  const _campPacing = 0.55;
  const c = Math.max(1, Math.round(rt.CFG.coinPerKill * (mul || 1) * actMul * _roleCoin * _campPacing * rt.coinMult() * rt.modeCoin() * rt.terrainCoinMul()));
  rt.save.coins += c; rt.persist();
}
/* Screen point (inside #app) of a HUD element, for pickups flying to it. */
const _hudPtCache = {};
let _hudPtT = 0;
function hudPoint(id) {
  const now = rt.now ? rt.now() : Date.now();
  if (_hudPtCache[id] && now - _hudPtT < 1800) return _hudPtCache[id];
  const el = $(id), app = $('app');
  if (!el || !app) return { x: 30, y: 30 };
  const a = app.getBoundingClientRect(), b = el.getBoundingClientRect();
  _hudPtT = now;
  const pt = { x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2 };
  _hudPtCache[id] = pt;
  return pt;
}
const ITEM_FX = {
  coin: 'gold', xp: 'jade', heal: 'vermilion', herb: 'vermilion', dashplus: 'jade', ice: 'ice', fire: 'fire', poison: 'poison',
  bell: 'gold', charm: 'gold', magnet: 'gold', bang: 'fire'
};
const _hudPopAt = {};
function pulseHudIcon(id) {
  if (rt.reducedMotion && rt.reducedMotion()) return;
  const now = rt.now ? rt.now() : Date.now();
  if (_hudPopAt[id] && (now - _hudPopAt[id]) < 90) return;
  _hudPopAt[id] = now;
  setTimeout(function () {
    const el = $(id);
    if (!el) return;
    el.classList.remove('hud-pop');
    void el.offsetWidth;
    el.classList.add('hud-pop');
  }, 220);
}
/* Every pickup bursts in its colour; currency and spirit orbs fly to their HUD counter. */
function pickupFx(it) {
  const c = rt.FX_COLORS[ITEM_FX[it.kind] || 'paper'];
  if (it.kind === 'xp') { rt.inkFx.burst(it.x, it.z, c, { r1: 18, n: 0, dur: 0.3 }); rt.inkFx.fly(it.x, it.z, hudPoint('xpWrap'), c, 1); pulseHudIcon('xpWrap'); return; }
  if (it.kind === 'coin') { rt.inkFx.burst(it.x, it.z, c, { r1: 26, n: 6 }); rt.inkFx.fly(it.x, it.z, hudPoint('coinLabel'), c, 4); pulseHudIcon('coinLabel'); return; }
  const big = it.kind === 'charm' || it.kind === 'bang' || it.kind === 'magnet' || it.kind === 'bell';
  rt.inkFx.burst(it.x, it.z, c, { r1: big ? 70 : 44, n: big ? 12 : 8, big: big, dur: big ? 0.7 : 0.5 });
  if (it.kind === 'heal' || it.kind === 'herb') { rt.inkFx.fly(it.x, it.z, hudPoint('hpWrap'), c, 3); pulseHudIcon('hpWrap'); }
  if (it.kind === 'ice' || it.kind === 'fire' || it.kind === 'poison') rt.inkFx.ring(1.6, c, 0.6);
}
function collectItem(it, rec) {
  pickupFx(it);
  it.alive = false;
  if (it.obj) {
    if (rt.art && rt.art.disposeChar) rt.art.disposeChar(it.obj);
    rt.three.scene.remove(it.obj);
  }
  { let iw = 0; for (let ii = 0; ii < rt.S.items.length; ii++) { if (rt.S.items[ii] && rt.S.items[ii].alive) rt.S.items[iw++] = rt.S.items[ii]; } rt.S.items.length = iw; }
  if (rec) rec.items.push({ id: it.id, type: it.kind });
  if (it.kind === 'dashplus') {
    /* v2.09: 일섬 횟수 최대 5회 상한 고정 (일반 드롭에서는 제거, 상한 도달 시 엽전 +10) */
    if ((rt.S.dashCount || 1) >= 5 || (rt.S.floorDash || 0) >= 3) {
      rt.save.coins += 10; rt.persist();
      rt.showJudge('일섬 상한 · 엽전 +10');
    } else {
      rt.S.floorDash = (rt.S.floorDash || 0) + 1;
      rt.S.dashCount = Math.min(5, (rt.S.dashCount || 1) + 1);
      rt.inkFx.seal('일섬 ' + rt.S.dashCount, rt.FX_COLORS[ITEM_FX.dashplus || 'paper']);
    }
  } else if (it.kind === 'charm') {
    /* 부적 상자(잭팟): 강화 3연속 — §5.2 부적 상자는 지금처럼 멈추는 창을 쓴다. */
    rt.S.forcePauseLv = true;
    rt.S._charmLv = (rt.S._charmLv || 0) + 3;
    rt.S._pendingLv = (rt.S._pendingLv || 0) + 2;
    rt.S.slowT = Math.max(rt.S.slowT || 0, 0.35);
    if (rt.audio) {
      rt.audio.bell(0, 'bolt');
      setTimeout(function () { if (rt.audio) rt.audio.bell(0.4, 'vee'); }, 120);
      setTimeout(function () { if (rt.audio) rt.audio.bell(-0.4, 'hline'); }, 240);
    }
    const chHeal = Math.max(20, Math.round(rt.maxHp() * 0.15));
    rt.S.hp = Math.min(rt.maxHp(), (rt.S.hp || 0) + chHeal);
    addCharge(10);
    rt.showJudge('부적 상자! 체력 +' + chHeal + ' · 참 +10');
    openLevelUp();
  } else if (it.kind === 'heal') {
    rt.S.hp = Math.min(rt.maxHp(), rt.S.hp + Math.max(35, Math.round(rt.maxHp() * 0.25)));
  } else if (it.kind === 'herb') {
    /* v2.29 회복 약초·주먹밥: 최대 체력 20% (최소 30) */
    const herbAmt = Math.max(rt.CFG.herbHeal || 30, Math.round(rt.maxHp() * 0.20));
    const restored = Math.min(rt.maxHp() - rt.S.hp, herbAmt);
    rt.S.hp += restored;
    rt.showJudge(restored ? '체력 +' + restored : '체력 가득');
    if (rt.audio && rt.audio.pickup) rt.audio.pickup(1);
  } else if (it.kind === 'magnet') {
    /* 자석 부적: 바닥 아이템 전부를 한 번에 */
    rt.showJudge('자석 부적!');
    rt.absorbAllItems(it);
  } else if (it.kind === 'bang') {
    /* 화약 부적: 화면 안 광역 폭발 */
    rt.firecrackerBurst();
  } else if (it.kind === 'coin') {
    rt.save.coins += Math.round(5 * rt.coinMult()); rt.persist();
  } else if (it.kind === 'xp') gainXp((rt.CFG.xpPerKill || 1) * (rt.CFG.xpScale || 1));
  else if (it.kind === 'ice' || it.kind === 'fire' || it.kind === 'poison') {
    /* v0.23: 바닥 원소 부적은 12초 임시 부여 — 레벨업으로 키운 원소 각인을 덮어쓰지 않는다. */
    rt.S.tempElem = { el: it.kind, t: rt.CFG.tempElemDur || 12 };
    rt.showJudge(rt.elemNameOf(it.kind) + ' 부적 ' + Math.round(rt.CFG.tempElemDur || 12) + '초');
    if (rt.audio && rt.audio.pickup) rt.audio.pickup(1);
  }
  else if (it.kind === 'bell') rt.startBell(it.shape, it.dur);
  /* v2.21: 다량 XP·엽전 흡수 시 프레임당 수십 회 DOM 갱신 차단 (10Hz HUD 스로틀에 위임) */
  if (it.kind !== 'xp' && it.kind !== 'coin') rt.renderHud();
}
function addCharge(n) {
  if (!rt.S) return;
  if (rt.S.stage && rt.S.stage.role === '포위 돌파') n *= 1.20;
  const max = rt.CFG.cleaveCharge || 100;
  const before = rt.S.charge || 0;
  const _srMul = rt.liveStyleRankOf ? (rt.liveStyleRankOf(rt.S.styleLive || 0).chargeMul || 1) : 1;
  const _dgCharge = (rt.S.dungeonBossMod && rt.S.dungeonBossMod.chargeBonus) || 0;
  const mul = (1 + 0.10 * (rt.S.chargeLv || 0) + (codexB().chargeAdd || 0) + _dgCharge) * _srMul;
  rt.S.charge = Math.min(max, before + n * mul);
  if (before < max && rt.S.charge >= max) { rt.showJudge('참 준비'); if (rt.audio) rt.audio.bell(0, 'bolt'); }
}
/* 스킬 진화: 조합이 갖춰지면 화면과 손에서 바로 티나는 효과가 켜진다.
   v0.22: 강화 레벨(upLv)까지 조건에 넣어 '한 번 집은 것'이 아니라 '키운 것'으로 진화한다. */

  return {
    makeSlash, makeBossSlash, afterimages, cutBoss, gapInfo, cutSpirit, destroySpirit,
    addHitstop, addStrokeHitstop, startDying, stepDying,
    dropType, grantKill, hudPoint, pickupFx, collectItem, addCharge
  };
}
