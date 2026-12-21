/* v2/js/modules/combatVisualLoot.js — 심안: 묵검 v445 3D 검기 아크·잔영·사망 연출·전리품 흡수 모듈 */

export function createCombatVisualLoot(deps) {
  const {
    $, rt, upLv, codexB, hurtZombie, spawnArtFx, addShake, addCamPunch,
    triggerSafeImpactFrame, bumpLiveStyle, checkEvolutions, openLevelUp, triggerGroundCrackHeat, gainXp
  } = deps;

function makeSlash(from, to, shape) {
  const stShape = (rt.SHAPE_STYLE && shape && rt.SHAPE_STYLE[shape]) || null;
  const wMul = (stShape && stShape.widthMul) || 1.0;
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.max(0.2, Math.hypot(dx, dz));
  const yaw = Math.atan2(dx, dz);
  const q = (rt.three && rt.three.bloom && rt.three.bloom.quality) || rt.fxQ;
  /* The cut shows the element it actually applies: a ground charm (12 s) over the engraved one. */
  const elemNow = rt.S ? rt.curElem() : null;
  /* v2.35 갈필(乾筆) 붓결 3D 일섬 검기 리본 발현 */
  if (rt.three && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnDryBrushSlash) {
    const _cb = (rt.S && rt.S.combo) || 0;
    const _elEdge = elemNow === 'fire' ? 0xff7042 : (elemNow === 'ice' ? 0x86ecff : (elemNow === 'poison' ? 0xc27aff : (_cb >= 60 ? 0xfff2bd : (_cb >= 40 ? 0xff844c : 0xffd26a))));
    const _isBolt = (shape === 'z' || shape === 'bolt');
    const _slKind = _isBolt ? 'lightning' : 'slash';
    rt.three.shaderFx3d.spawnDryBrushSlash(from.x, from.z, to.x, to.z, { width: 1.85 * wMul, edgeHex: _elEdge, dur: 0.52, kind: _slKind });
    if (rt.three.lights) rt.three.lights.burst((from.x + to.x) * 0.5, 1.5, (from.z + to.z) * 0.5, { color: _isBolt ? 0x72e6ff : _elEdge, intensity: _isBolt ? 4.8 : 3.2, duration: 0.22, distance: 12 });
  }
  const tr = rt.trailOf(rt.save);
  const trId = (tr && tr.id) || 'ink';
  const isCustomTrail = trId !== 'ink';
  const flv = rt.swordForgeLv(rt.save);
  /* v0.71: 유료/전설 치장 검기 착용 시 원소 유무와 상관없이 화려한 전용 3D 검기 색조·광도·충격파가 즉시 발현 */
  const trailGainBoost = trId === 'gold_leaf' ? 1.55 : (trId === 'crimson_moon' ? 1.42 : (trId === 'jade_bamboo' ? 1.32 : 1.0));
  const isTranscend = flv >= 6;
  const customCore = isCustomTrail ? tr.coreHex : (isTranscend ? 0xffd268 : undefined);
  const customHot = isCustomTrail ? tr.hotHex : (isTranscend ? 0xfff6d4 : undefined);
  const slashElem = (isCustomTrail || isTranscend) ? null : elemNow;
  const s = rt.createInkSlash({
    from: from, to: to,
    width: rt.pathR() * (isCustomTrail ? 2.15 : (isTranscend ? 2.10 : 1.92)) * wMul,
    elem: slashElem,
    color: customCore,
    coreGain: Math.min(2.35, (q === 'off' ? 1.18 : 1.48) * trailGainBoost * (1 + Math.min(5, flv) * 0.08 + (isTranscend ? (flv - 5) * 0.06 : 0)))
  });
  if (customHot != null && s.material && s.material.uniforms && s.material.uniforms.uHot && s.material.uniforms.uHot.value) {
    s.material.uniforms.uHot.value.set(customHot);
  }
  if (s.mesh && s.mesh.parent !== rt.three.scene) rt.three.scene.add(s.mesh);
  rt.three.slashes = rt.three.slashes || [];
  rt.three.slashes.push(s);
  /* 3D 검기 아크: 바닥 궤적 위로 솟는 입체 먹 리본 */
  try {
    const arc = rt.createSlashArc({ actNo: rt.actOf((rt.S && rt.S.stageNo) || rt.save.stage || 1),
      from: from, to: to, elem: slashElem,
      trailColor: customCore, trailHot: customHot, forgeLv: flv,
      coreGain: Math.min(2.0, (q === 'off' ? 1.10 : 1.42) * trailGainBoost),
      height: (trId === 'gold_leaf' ? 1.28 : (isCustomTrail ? 1.08 : 0.88)) + rt.pathR() * 0.18,
      width: Math.max(isCustomTrail ? 1.25 : 0.9, rt.pathR() * (isCustomTrail ? 1.18 : 0.95) * wMul)
    });
    if (arc.mesh && arc.mesh.parent !== rt.three.scene) rt.three.scene.add(arc.mesh);
    rt.three.slashes.push(arc);
  } catch (e) { /* non-fatal fallback */ }
  if (rt.three.ink) rt.three.ink.slash(from, to);
  /* v0.71: 치장 검기별 전용 3D VFX (비취 풍압·혈월 충격파·금박 묵선 황금 번개) */
  if (rt.three.vfx3d) {
    rt.three.vfx3d.spawnInkTrail(from, to, (isCustomTrail ? 6 : 4) + (flv > 0 ? 1 : 0));
    const sparkCol = isCustomTrail ? tr.coreHex
      : (elemNow === 'ice' ? 0x98ecff : elemNow === 'poison' ? 0xc27aff : elemNow === 'fire' ? 0xff7038 : ((stShape && stShape.accentHex) || 0xffb85c));
    const sparkCnt = trId === 'gold_leaf' ? 22 : (trId === 'crimson_moon' ? 18 : (trId === 'jade_bamboo' ? 15 : 9));
    rt.three.vfx3d.spawnSparks(to.x, to.z, sparkCnt + flv * 2, {
      color: sparkCol,
      speed: isCustomTrail ? 7.6 : 6.2
    });
    if (trId === 'jade_bamboo') {
      rt.three.vfx3d.spawnSwirl(to.x, to.z, { r0: 0.9, r1: 3.4, accentHex: 0x4ef0b6, dur: 0.36 });
      triggerGroundCrackHeat(to.x, to.z, 3.2, 0x42e8a8);
    } else if (trId === 'crimson_moon') {
      rt.three.vfx3d.spawnSwirl(to.x, to.z, { r0: 1.0, r1: 4.0, accentHex: 0xff3b2c, dur: 0.42 });
      triggerGroundCrackHeat(to.x, to.z, 3.9, 0xff3b28);
    } else if (trId === 'gold_leaf') {
      rt.three.vfx3d.spawnLightning(
        { x: from.x, y: 1.15, z: from.z },
        { x: to.x, y: 0.25, z: to.z },
        { color: 0xffca42, core: 0xfffce4, hold: 0.14, fade: 0.22, sparks: 14 }
      );
      rt.three.vfx3d.spawnSwirl(to.x, to.z, { r0: 1.1, r1: 4.4, accentHex: 0xffd24a, dur: 0.46 });
      triggerGroundCrackHeat(to.x, to.z, 4.4, 0xffcc44);
    }
    if (elemNow === 'lightning' || (rt.S && rt.S.lastStroke === 'bolt')) {
      rt.three.vfx3d.spawnLightning(
        { x: from.x, y: 1.05, z: from.z },
        { x: to.x, y: 0.25, z: to.z },
        { color: 0x7ab4ff, core: 0xf4f9ff, hold: 0.13, fade: 0.18, sparks: 10 }
      );
      triggerGroundCrackHeat(to.x, to.z, 3.6, 0x6ea8ff);
    }
  }
  /* v0.41: 검기 시트(초승달 종이 아크) — 원소면 그 원소 시트가 함께 터진다. */
  if (rt.three.paper) rt.three.paper.slash(from, to, elemNow);
  /* v0.41: 베기 자세 프레임 — 주인공 팔·몸통이 베는 그림으로 빠르게 넘어간다 */
  if (rt.three.heroSpr && rt.art.slashChar) rt.art.slashChar(rt.three.heroSpr, 1.0, shape);
  if (rt.three.lights) {
    const elemLight = elemNow === 'fire' ? 0xff6e32 : (elemNow === 'ice' ? 0x6ee4ff : (elemNow === 'poison' ? 0xb464ff : (elemNow === 'lightning' ? 0x6ea8ff : rt.palColor('jade'))));
    const burstCol = isCustomTrail ? tr.coreHex : elemLight;
    const burstInt = trId === 'gold_leaf' ? 11.5 : (trId === 'crimson_moon' ? 9.8 : (trId === 'jade_bamboo' ? 9.0 : (elemNow ? 8.8 : 7.2)));
    rt.three.lights.burst((from.x + to.x) * 0.5, 1.45, (from.z + to.z) * 0.5, { color: burstCol, intensity: burstInt, duration: isCustomTrail ? 0.38 : 0.30, distance: 16 });
  }
  if (!isCustomTrail && elemNow !== 'lightning') {
    const crackHex = elemNow === 'fire' ? 0xff6228 : (elemNow === 'ice' ? 0x6ee4ff : (elemNow === 'poison' ? 0xb05cff : 0x3ee6c4));
    triggerGroundCrackHeat(to.x, to.z, elemNow ? 3.4 : 2.6, crackHex);
  }
  rt.fxinkStat.slashes++;
  if (elemNow === 'fire' && rt.art.trailTex) {
    if (!rt._fireTrailPool) {
      rt._sharedFireTrailGeo = new rt.THREE.PlaneGeometry(1, 1);
      rt._fireTrailPool = [];
      rt._fireTrailCur = 0;
      for (let fi = 0; fi < 8; fi++) {
        const tm = new rt.THREE.Mesh(rt._sharedFireTrailGeo, rt.trailMaterial());
        tm.visible = false;
        rt.three.scene.add(tm);
        rt._fireTrailPool.push(tm);
      }
    }
    const trail = rt._fireTrailPool[rt._fireTrailCur % rt._fireTrailPool.length];
    rt._fireTrailCur = (rt._fireTrailCur + 1) % rt._fireTrailPool.length;
    if (trail.parent !== rt.three.scene) rt.three.scene.add(trail);
    trail.scale.set(rt.pathR() * 2.2, len, 1);
    trail.rotation.set(-Math.PI / 2, 0, yaw);
    trail.position.set((from.x + to.x) / 2, 0.06, (from.z + to.z) / 2);
    if (trail.material) trail.material.opacity = 0.85;
    trail.visible = true;
    rt.three.fx.push({ mesh: trail, life: 1.2, max: 1.2, pooled: true });
  }
  return s.mesh;
}
/* v0.50: 보스 전용 3D 수묵·주홍 검기 (주인공 일섬과 동일한 WebGL 3D 리본 + 아크 + 동적 광원) */
function makeBossSlash(from, to, opts) {
  if (!rt.three || !rt.three.scene) return null;
  opts = opts || {};
  if (from && to && rt.three.shaderFx3d && rt.three.shaderFx3d.spawnDryBrushSlash) {
    rt.three.shaderFx3d.spawnDryBrushSlash(from.x, from.z, to.x, to.z, { width: (opts.width || 2.8) * 0.95, dur: 0.56, kind: 'boss' });
    if (rt.three.lights) rt.three.lights.burst((from.x + to.x) * 0.5, 1.6, (from.z + to.z) * 0.5, { color: 0xff2e38, intensity: 5.2, duration: 0.28, distance: 15 });
  }
  const q = (rt.three.bloom && rt.three.bloom.quality) || rt.fxQ;
  const actNo = rt.actOf((rt.S && rt.S.stageNo) || rt.save.stage || 1);
  const ACT_SLASH_PAL = {
    1: { elem: 'fire', accent: 0xe84830, spark: 0xff6e38, crack: 0xff5a30 },
    2: { elem: 'ice',  accent: 0x62d6f5, spark: 0x9cf0ff, crack: 0x5cc8ff },
    3: { elem: 'fire', accent: 0xf24236, spark: 0xff8c42, crack: 0xff4632 },
    4: { elem: 'bolt', accent: 0xb978ff, spark: 0xd9a8ff, crack: 0xa662ff }
  };
  const pal = ACT_SLASH_PAL[actNo] || ACT_SLASH_PAL[1];
  const elem = opts.elem || pal.elem;
  const width = opts.width || 2.8;
  try {
    const s = rt.createInkSlash({
      from: from, to: to, width: width, elem: elem,
      coreGain: q === 'off' ? 1.25 : 1.75
    });
    rt.three.scene.add(s.mesh);
    rt.three.slashes = rt.three.slashes || [];
    rt.three.slashes.push(s);
    const arc = rt.createSlashArc({ actNo: rt.actOf((rt.S && rt.S.stageNo) || rt.save.stage || 1),
      from: from, to: to, elem: elem,
      coreGain: q === 'off' ? 1.15 : 1.65,
      height: opts.height || 0.85,
      width: Math.max(1.2, width * 0.65)
    });
    rt.three.scene.add(arc.mesh);
    rt.three.slashes.push(arc);
    if (rt.three.ink) rt.three.ink.slash(from, to);
    if (rt.three.vfx3d) {
      rt.three.vfx3d.spawnInkTrail(from, to, 5);
      rt.three.vfx3d.spawnSwirl(to.x, to.z, { r0: 1.4, r1: Math.max(3.6, width * 1.45), accentHex: opts.lightColor || pal.accent, dur: 0.44 });
      rt.three.vfx3d.spawnSparks(to.x, to.z, 14, { color: pal.spark, speed: 7.4 });
      triggerGroundCrackHeat(to.x, to.z, Math.max(3.8, width * 1.3), pal.crack);
    }
    if (rt.three.paper) rt.three.paper.slash(from, to, elem);
    if (rt.three.lights) {
      rt.three.lights.burst((from.x + to.x) * 0.5, 1.35, (from.z + to.z) * 0.5, {
        color: opts.lightColor || pal.accent, intensity: 5.5, duration: 0.36
      });
    }
    return s.mesh;
  } catch (e) { return null; }
}
/* v2.22: 일섬 시작 끊김 주범(매 일섬 4회 3D SkinnedMesh/Skeleton 신규 생성) 완전 제거 — 0-할당 풀링 수묵 잔상 */
let _ghostPool = null;
let _ghostCursor = 0;
function ensureGhostPool() {
  if (_ghostPool && _ghostPool.length && _ghostPool[0].parent === rt.three.scene) return _ghostPool;
  if (!rt.three || !rt.three.scene || !rt.THREE) return null;
  const THREE = rt.THREE;
  const geo = rt._sharedGhostGeo || (rt._sharedGhostGeo = new THREE.PlaneGeometry(0.88, 1.75));
  _ghostPool = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1a2628, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    m.frustumCulled = false;
    m.userData = { pooledGhost: true };
    rt.three.scene.add(m);
    _ghostPool.push(m);
  }
  return _ghostPool;
}
function afterimages(from, to) {
  const pool = ensureGhostPool();
  if (!pool) return;
  const cam = rt.three && rt.three.camera;
  for (let i = 1; i <= 3; i++) {
    const u = i / 4;
    const m = pool[_ghostCursor % pool.length];
    _ghostCursor = (_ghostCursor + 1) % pool.length;
    m.position.set(from.x + (to.x - from.x) * u, 0.92, from.z + (to.z - from.z) * u);
    if (cam) m.quaternion.copy(cam.quaternion);
    m.material.opacity = 0.26 - i * 0.05;
    m.visible = true;
    rt.three.fx.push({ mesh: m, life: 0.15 + i * 0.03, max: 0.21, pooled: true });
  }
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
function addHitstop(sec) {
  if (!rt.S) return;
  const queued = !!(rt.S.inputQueue && rt.S.inputQueue.size() > 0);
  const cap = queued ? 0.045 : (rt.CFG.hitstopKillMax || 0.12);
  const prev = rt.S.hitstop || 0;
  rt.S.hitstop = Math.min(cap, prev + (sec || 0));
  const added = Math.max(0, rt.S.hitstop - prev);
  if (added > 0 && rt.S.lastDash) rt.S.lastDash.hitstopMs = (rt.S.lastDash.hitstopMs || 0) + added * 1000;
  if (added > 0 && rt.pulseImpactChroma) rt.pulseImpactChroma(Math.min(1, 0.36 + added * 8.5));
}
/* §3.1 한 획의 정지 예산: 명중·처치가 몇 번 들어가든 0.06초를 넘기지 않는다. */
function addStrokeHitstop(rec, sec) {
  if (!rec) { addHitstop(sec); return; }
  const cap = rt.CFG.hitstopHitCap || 0.06;
  const used = rec.hsUsed || 0;
  const add = Math.min(sec || 0, Math.max(0, cap - used));
  if (add <= 0) return;
  rec.hsUsed = used + add;
  addHitstop(add);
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
  /* v544: 체력 45% 미만 위기 시 10% 확률로 긴급 회복 구슬 드롭 (중반 웨이브 이탈 벽 완화) */
  const maxH = (rt.maxHp && rt.S) ? rt.maxHp() : 0;
  if (maxH > 0 && rt.S && rt.S.hp > 0 && rt.S.hp < maxH * 0.45 && Math.random() < 0.10) return 'heal';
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
