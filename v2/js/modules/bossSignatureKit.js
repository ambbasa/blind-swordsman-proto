/* v2/js/modules/bossSignatureKit.js
 * 심안: 묵검 — 중간보스 12종 & 일일 비경 보스 8종 시그니처 스킬/기믹 8종 아키타입 실행 엔진
 */
import { clamp01 } from './mathUtil.js?v=v653';
import { BOSS_SIGNATURE_SPECS } from './bossSignatureData.js?v=v653';
import { markSignatureSoul, signatureSoulEnded } from './bossSoulslikeA.js?v=v653';
import { sampleLockedAim, lockedAimOr } from './bossAimLock.js?v=v653';
import { beginBossGlide, stepBossGlide, BOSS_GLIDE } from './bossMotionFix.js?v=v653';
import { answerOfSkill, ringHexForAnswer, ANSWER_RULES, goldParryWindow } from './bossAnswerRules.js?v=v653';
import { sigBaseKind, isMidbossPhase2, MIDBOSS_P2_TEMPO, tagP2Variant, restartP2Variant } from './bossMidbossVariety.js?v=v653';

/* v648: 고유 틀(kind)은 표시용, 실제 동작은 baseKind 를 따른다 */
function sigKind(spec) { return sigBaseKind(spec); }

export const SIGNATURE_PAT_COST = Object.freeze(
  Object.fromEntries(Object.entries(BOSS_SIGNATURE_SPECS).map(([k, v]) => [k, [v.dur, 0]]))
);

export const SIGNATURE_PAT_CUE = Object.freeze(
  Object.fromEntries(Object.entries(BOSS_SIGNATURE_SPECS).map(([k, v]) => [k, v.cue]))
);

export function isSignatureSkillId(id) {
  return !!BOSS_SIGNATURE_SPECS[id];
}

export function buildSignatureBanner(z) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg) return null;
  const spec = BOSS_SIGNATURE_SPECS[z.dg.id];
  if (!spec) return null;
  const g = z.dg;
  const dur = Math.max(0.1, g.dur || spec.dur);
  const t = z.stateT || 0;
  const open = !!g.sweetOpen;
  /* v645: 배너 모드·문구는 대응 유형(answer)을 따른다 — 금 패링 / 적 회피 / 옥 기믹 */
  const answer = g.answer || spec.answer || answerOfSkill(g.id);
  const mode = ANSWER_RULES.openMode[answer] || 'dodge';
  let hint = spec.hint;
  let parryReady = false;
  if (g.needBreaks > 0) hint = '일섬으로 보스를 ' + g.needBreaks + '회 베어 파쇄! (' + Math.min(g.needBreaks, g.breaks || 0) + '/' + g.needBreaks + ')';
  else if (g.needKills > 0) hint = spec.hint + ' (' + Math.min(g.needKills, g.kills || 0) + '/' + g.needKills + ')';
  else if (open && answer === 'parry') {
    parryReady = t >= goldParryWindow(g).start && !g.parryLocked;
    hint = g.parryLocked ? '연타 — 이번 패링 불가' : (parryReady ? ANSWER_RULES.openHint.parry : '금빛 직전까지 기다리세요 — 이른 탭 주의!');
  } else if (open) hint = ANSWER_RULES.openHint[answer] || hint;
  return {
    answer,
    cueShape: ANSWER_RULES.shape[answer],
    mode: (open && answer === 'parry' && !parryReady) ? 'parry' : mode,
    name: spec.name,
    hint,
    wowAlert: open ? spec.alert : spec.name,
    stateKey: 'sig_' + g.id + '_' + (open ? 'open' : (g.step || 0)),
    f: clamp01(t / dur),
    rem: Math.max(0, dur - t),
    sweetStart: spec.sweetAt ? clamp01(spec.sweetAt / dur) : 0,
    sweetOpen: open
  };
}

function setOpacity(rt, z, op) {
  if (!z || !z.obj) return;
  /* v639: 공용 싱글톤 그림자(_monShadowMat)·VFX 머티리얼의 transparent를 덮어쓰지 않도록 본체 머티리얼만 제어 */
  if (rt && rt.art && typeof rt.art.setOpacity === 'function' && z.obj.userData && (z.obj.userData.m3d || z.obj.userData.hero3d || z.obj.userData.rig)) {
    rt.art.setOpacity(z.obj, op);
    return;
  }
  z.obj.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      if (mat.userData && mat.userData._origTransparent == null) mat.userData._origTransparent = !!mat.transparent;
      const keepTransparent = !!(mat.userData && (mat.userData._origTransparent || mat.userData.sharedMat)) || /shadow/i.test(o.name || '');
      mat.transparent = keepTransparent ? true : op < 0.99;
      mat.opacity = op;
    }
  });
}

const SIG_PROP_FORMS = Object.freeze({
  ash_brazier_gimmick: 'brazier',
  bamboo_wailing_culm: 'culm',
  frost_censer_gimmick: 'censer',
  treant_soul_knots: 'knot',
  blood_altar_ward: 'crystal',
  ferry_maelstrom_toll: 'stake',
  oblivion_memory_lantern: 'lantern',
  obsidian_chain_bulwark: 'stake'
});

export const SIG_PROP_GLB_KEYS = Object.freeze({
  brazier: 'ironBrazier',
  censer: 'bronzeCenser',
  crystal: 'forma_seal_crystal',
  lantern: 'forma_lantern',
  culm: 'forma_los_stele',
  knot: 'forma_bloodstone',
  stake: 'forma_thunder_stake'
});

const _sigPropGlbCache = new Map();
let _sigPropLoaderMod = null;

function mountSigPropGlb(g, fallbackGrp, T, tpl, clonePropModel, colorHex) {
  if (!tpl || !g || g.userData.hasGlb) return;
  const m = clonePropModel(tpl);
  const h = Math.max(0.4, tpl.sizeY || 1.6);
  const targetH = 1.95;
  m.scale.setScalar(targetH / h);
  const tintCol = new T.Color(colorHex);
  m.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (mat && mat.emissive) {
        mat.emissive.lerp(tintCol, 0.42);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 0.65);
      }
    }
  });
  g.add(m);
  g.userData.hasGlb = true;
  g.userData.glbModel = m;
  if (fallbackGrp) fallbackGrp.visible = false;
}

function makeSigPropObj(rt, form, colorHex) {
  const T = rt.THREE;
  const g = new T.Group();
  const glbKey = SIG_PROP_GLB_KEYS[form] || SIG_PROP_GLB_KEYS.stake;
  g.userData.sigPropForm = form || 'stake';
  g.userData.sigPropGlbKey = glbKey;

  /* 파괴 가능 기믹 소품 바닥 원형 마커 + 은은한 발광 림 */
  if (T.RingGeometry) {
    const ringGeo = new T.RingGeometry(0.68, 0.88, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new T.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: 0.78,
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide
    });
    const ring = new T.Mesh(ringGeo, ringMat);
    ring.position.y = 0.055;
    ring.renderOrder = 4;
    g.add(ring);
    g.userData.markerRing = ring;
  }

  /* GLB 로딩 전/실패 시 안전 폴백 프리머티브 */
  const fallbackGrp = new T.Group();
  fallbackGrp.name = 'sigPropFallback';
  const stone = new T.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.88, metalness: 0.18 });
  const glow = new T.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 1.6, roughness: 0.4 });
  const add = function (geo, mat, y, sx) {
    const m = new T.Mesh(geo, mat);
    m.position.y = y;
    if (sx) m.scale.set(sx[0], sx[1], sx[2]);
    fallbackGrp.add(m);
  };
  if (form === 'brazier' || form === 'censer') {
    add(new T.CylinderGeometry(0.16, 0.26, 0.9, 8), stone, 0.45);
    add(new T.CylinderGeometry(0.62, 0.40, 0.42, 12), stone, 1.08);
    add(new T.SphereGeometry(form === 'censer' ? 0.30 : 0.36, 10, 8), glow, 1.42);
  } else if (form === 'crystal') {
    add(new T.CylinderGeometry(0.42, 0.52, 0.3, 8), stone, 0.15);
    add(new T.OctahedronGeometry(0.52, 0), glow, 1.05, [1, 1.9, 1]);
  } else if (form === 'lantern') {
    add(new T.CylinderGeometry(0.06, 0.08, 1.6, 6), stone, 0.8);
    add(new T.BoxGeometry(0.56, 0.7, 0.56), glow, 1.85);
  } else if (form === 'culm' || form === 'knot') {
    add(new T.CylinderGeometry(0.20, 0.26, 2.2, 8), stone, 1.1);
    add(new T.SphereGeometry(0.34, 8, 6), glow, 1.5);
  } else {
    add(new T.CylinderGeometry(0.18, 0.24, 2.3, 6), stone, 1.15);
    add(new T.TorusGeometry(0.30, 0.06, 6, 12), glow, 1.7);
  }
  g.add(fallbackGrp);

  /* 실제 3D GLB 소품(forma_* / ironBrazier / bronzeCenser) 비동기 마운트 */
  const cached = _sigPropGlbCache.get(glbKey);
  if (cached && _sigPropLoaderMod && _sigPropLoaderMod.clonePropModel) {
    mountSigPropGlb(g, fallbackGrp, T, cached, _sigPropLoaderMod.clonePropModel, colorHex);
  } else if (typeof window !== 'undefined') {
    (_sigPropLoaderMod ? Promise.resolve(_sigPropLoaderMod) : import('../glbprops.js?v=v653').then(function (mod) { _sigPropLoaderMod = mod; return mod; }))
      .then(function (mod) {
        if (!mod || !mod.loadPropModel) return null;
        return mod.loadPropModel(glbKey + '.glb?v=v653').then(function (tpl) {
          if (tpl) {
            _sigPropGlbCache.set(glbKey, tpl);
            if (g.parent) mountSigPropGlb(g, fallbackGrp, T, tpl, mod.clonePropModel, colorHex);
          }
        });
      }).catch(function (err) { if (typeof console !== 'undefined' && console.warn) console.warn('[심안] 기믹 소품 GLB 로드 폴백:', glbKey, err); });
  }
  return g;
}

export function spawnSigProps(rt, tag, boss, count, radius, form, colorHex) {
  if (!rt.S || !rt.S.zombies) return 0;
  let made = 0;
  const baseA = Math.atan2(rt.S.hero.z - boss.z, rt.S.hero.x - boss.x);
  for (let i = 0; i < count; i++) {
    const a = baseA + (i * Math.PI * 2) / count + 0.52;
    const cl = rt.clipBound ? rt.clipBound({ x: boss.x + Math.cos(a) * radius, z: boss.z + Math.sin(a) * radius })
      : { x: boss.x + Math.cos(a) * radius, z: boss.z + Math.sin(a) * radius };
    const p = {
      id: ++rt.S._id, kind: 'zombie', type: 'sigProp', x: cl.x, z: cl.z, r: 0.75, alive: true, hp: 1,
      isPillar: true, isSigProp: true, sigTag: tag, sigBoss: boss, sigRt: rt,
      frozen: 0, burn: 0, poison: 0, stun: 0, marked: false
    };
    if (rt.three && rt.THREE) {
      p.obj = makeSigPropObj(rt, form || 'stake', colorHex || 0xffc856);
      rt.three.scene.add(p.obj);
      if (rt.placeGroup) rt.placeGroup(p.obj, p.x, p.z);
    }
    rt.S.zombies.push(p);
    made++;
  }
  return made;
}

export function countSigProps(rt, tag) {
  const list = (rt.S && rt.S.zombies) || [];
  let n = 0;
  for (let i = 0; i < list.length; i++) if (list[i].alive && list[i].isSigProp && list[i].sigTag === tag) n++;
  return n;
}

export function clearSigProps(rt, tag) {
  const list = (rt.S && rt.S.zombies) || [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p && p.isSigProp && p.alive && (!tag || p.sigTag === tag)) {
      p.alive = false;
      if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj);
    }
  }
}

export function breakSigProp(p) {
  if (!p || !p.alive || !p.isSigProp) return false;
  p.alive = false;
  if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj);
  const rt = p.sigRt;
  if (rt && rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(p.x, p.z, { radius: 1.8, colorHex: 0xffc856, debrisCount: 8, smokeTint: 'soot', smokeCount: 3, sparkCount: 10 });
  if (rt && rt.audio && rt.audio.hit) rt.audio.hit(true, 0, 'stone');
  return true;
}

function fireVolleyWave(z, helpers, spec, aimA, waveIdx) {
  if (!helpers.spawnShot) return;
  const n = spec.shots || 8;
  const spd = spec.speed || 5.8;
  const off = waveIdx % 2 === 1 ? (Math.PI / n) : 0;
  for (let i = 0; i < n; i++) {
    const a = aimA + off + (i * Math.PI * 2) / n;
    helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed: spd, gold: i % 3 === 0 });
  }
}

const SHAPE_STEP = Object.freeze({
  cross_slash: stepCrossSlash,
  bell_rings: stepBellRings,
  cross_volley: stepCrossVolley,
  backstep_fan: stepBackstepFan,
  ember_fan: stepEmberFan,
  cleave_sweep: stepCleaveSweep,
  blizzard_fan: stepBlizzardFan,
  line_slam: stepLineSlam,
  freeze_lane: stepFreezeLane,
  root_track: stepRootTrack,
  spore_zone: stepSporeZone,
  thrust_line: stepThrustLine,
  side_wave: stepSideWave,
  iaido_line: stepIaidoLine,
  soul_chase: stepSoulChase,
  crescent_double: stepCrescentDouble,
  stone_pillar_slam: stepStonePillarSlam,
  thorn_ring: stepThornRing,
  hammer_sweep: stepHammerSweep,
  spear_arc: stepSpearArc,
  seal_pulses: stepSealPulses
});

function vfxOf(rt) { return (rt.three && rt.three.vfx3d) || null; }

function scar(rt, x, z, ang, length, width, colorHex, dur) {
  const v3 = vfxOf(rt);
  if (v3 && v3.spawnBattleScar) v3.spawnBattleScar(x, z, { rotY: -ang, length, width, colorHex, dur });
}

function laneDist(px, pz, ox, oz, ang, len) {
  const dx = px - ox, dz = pz - oz;
  const along = dx * Math.cos(ang) + dz * Math.sin(ang);
  if (along < -0.8 || along > len) return 99;
  return Math.abs(-dx * Math.sin(ang) + dz * Math.cos(ang));
}

function lanePoint(ox, oz, ang, d) {
  return { x: ox + Math.cos(ang) * d, z: oz + Math.sin(ang) * d };
}

function hurtHero(helpers, msg, dmg) {
  const n = dmg != null ? dmg : 24;
  if (helpers.heroHurtForce) helpers.heroHurtForce(n, msg, { vuln: true });
  else if (helpers.heroHurt) helpers.heroHurt(n, msg);
}

function fireFan(z, helpers, aimA, n, spread, speed, goldEvery) {
  if (!helpers.spawnShot) return;
  for (let i = 0; i < n; i++) {
    const a = aimA + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread);
    helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed, gold: goldEvery > 0 && i % goldEvery === 0 });
  }
}

function fireCross(z, helpers, baseA, goldIdx, speed) {
  if (!helpers.spawnShot) return;
  for (let i = 0; i < 4; i++) {
    helpers.spawnShot({ x: z.x, z: z.z }, { ang: baseA + i * Math.PI / 2, speed, gold: i === goldIdx });
  }
}

function startShape(rt, z, g, spec) {
  const v3 = vfxOf(rt);
  const hero = rt.S.hero;
  const sh = spec.shape;
  if (sh === 'cross_slash') {
    const c = lanePoint(z.x, z.z, g.aimA, 3.2);
    g.cx = c.x; g.cz = c.z;
    scar(rt, c.x, c.z, g.aimA, 8.5, 0.55, spec.colorHex, g.dur);
    scar(rt, c.x, c.z, g.aimA + Math.PI / 2, 8.5, 0.55, spec.colorHex, g.dur);
  } else if (sh === 'line_slam') {
    const len = spec.range || 8.5, c = lanePoint(z.x, z.z, g.aimA, len / 2);
    scar(rt, c.x, c.z, g.aimA, len, 1.38, 0xff6e28, g.dur * 0.82);
    if (v3) v3.spawnGroundMark(c.x, c.z, { mode: 'crater', radius: 1.5, colorHex: 0xff6e28, dur: g.dur * 0.7 });
  } else if (sh === 'freeze_lane') {
    const len = spec.range || 10.5, c = lanePoint(z.x, z.z, g.aimA, len / 2);
    scar(rt, c.x, c.z, g.aimA, len, 1.85, 0x7ce0ff, g.dur * 0.82);
    scar(rt, c.x, c.z, g.aimA, len * 0.92, 0.55, 0xe8fbff, g.dur * 0.75);
  } else if (sh === 'thrust_line') {
    const len = spec.range || 9.0, c = lanePoint(z.x, z.z, g.aimA, len / 2), tip = lanePoint(z.x, z.z, g.aimA, len);
    scar(rt, c.x, c.z, g.aimA, len, 0.68, 0xe62e3d, g.dur * 0.8);
    if (v3) v3.spawnShockRing(tip.x, tip.z, { r0: 0.2, r1: 1.25, colorHex: 0xe62e3d, dur: g.dur * 0.45 });
  } else if (sh === 'iaido_line') {
    const len = spec.range || 8.8, c = lanePoint(z.x, z.z, g.aimA, len / 2);
    scar(rt, c.x, c.z, g.aimA, len, 0.46, 0xfff0c8, g.dur * 0.75);
    scar(rt, c.x, c.z, g.aimA, len, 1.05, 0xe62e3d, g.dur * 0.72);
  } else if (sh === 'bell_rings') {
    if (v3) {
      v3.spawnShockRing(z.x, z.z, { r0: 0.35, r1: 2.6, colorHex: 0x52e8c8, coreHex: 0xffffff, dur: g.dur * 0.34 });
      v3.spawnGroundMark(z.x, z.z, { mode: 'scorch', radius: 2.6, colorHex: 0x52e8c8, dur: g.dur * 0.32 });
    }
  } else if (sh === 'stone_pillar_slam' || sh === 'thorn_ring' || sh === 'seal_pulses') {
    if (v3) v3.spawnGroundMark(z.x, z.z, { mode: sh === 'stone_pillar_slam' ? 'crater' : 'scorch', radius: spec.hitR || 4.2, colorHex: spec.colorHex, dur: g.dur * 0.55 });
  } else if (sh === 'hammer_sweep' || sh === 'spear_arc') {
    const len = spec.range || 7.0;
    for (let i = -1; i <= 1; i++) {
      const a = g.aimA + i * (sh === 'spear_arc' ? 0.65 : 0.55);
      const c = lanePoint(z.x, z.z, a, len * 0.5);
      scar(rt, c.x, c.z, a, len, sh === 'hammer_sweep' ? 1.15 : 0.72, spec.colorHex, g.dur * 0.65);
    }
  } else if (sh === 'side_wave') {
    g.waveOff = -6.5;
    const c = lanePoint(z.x, z.z, g.aimA + Math.PI / 2, g.waveOff);
    scar(rt, c.x, c.z, g.aimA, 16, 1.4, spec.colorHex, g.dur);
  } else if (sh === 'ember_fan') {
    const len = spec.range || 6.8;
    for (let i = -1; i <= 1; i++) {
      const a = g.aimA + i * 0.36;
      const c = lanePoint(z.x, z.z, a, len * 0.5);
      scar(rt, c.x, c.z, a, len, 0.72, spec.colorHex, g.dur * 0.75);
    }
  } else if (sh === 'cleave_sweep') {
    const len = spec.range || 7.2;
    for (let i = -2; i <= 2; i++) {
      const a = g.aimA + i * 0.55;
      const c = lanePoint(z.x, z.z, a, len * 0.5);
      scar(rt, c.x, c.z, a, len, 0.85, spec.colorHex, g.dur * 0.7);
    }
  } else if (sh === 'blizzard_fan') {
    const len = spec.range || 8.4;
    for (let i = -2; i <= 2; i++) {
      const a = g.aimA + i * 0.40;
      const c = lanePoint(z.x, z.z, a, len * 0.5);
      scar(rt, c.x, c.z, a, len, 0.65, spec.colorHex, g.dur * 0.75);
    }
  } else if (sh === 'root_track') {
    const len = spec.range || 7.4;
    for (let i = -1; i <= 1; i++) {
      const a = g.aimA + i * 1.05;
      const c = lanePoint(z.x, z.z, a, len * 0.5);
      scar(rt, c.x, c.z, a, len, 0.9, spec.colorHex, g.dur * 0.72);
    }
  } else if (sh === 'spore_zone') {
    if (v3) v3.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 3.6, colorHex: spec.colorHex, dur: g.dur * 0.4 });
  }
}

function stepCrossSlash(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const cuts = [g.dur * 0.45, g.dur * 0.78];
  if (g.pulseCount >= 2 || t < cuts[g.pulseCount]) return;
  const ang = g.aimA + (g.pulseCount === 0 ? 0 : Math.PI / 2);
  g.pulseCount++;
  const a = lanePoint(g.cx, g.cz, ang, -4.2), b = lanePoint(g.cx, g.cz, ang, 4.2);
  if (v3) {
    v3.spawnSlashRibbon(a, b, { isBoss: true, width: 1.0, height: 1.1, straight: true, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.3 });
    scar(rt, g.cx, g.cz, ang, 8.5, 0.7, 0x1a1416, 2.4);
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  const d1 = laneDist(hero.x, hero.z, g.cx, g.cz, ang, 4.4);
  const d2 = laneDist(hero.x, hero.z, g.cx, g.cz, ang + Math.PI, 4.4);
  if (Math.min(d1, d2) < 1.05) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepBellRings(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const bands = [[0, 2.6], [2.6, 5.0], [5.0, 7.6]];
  const at = [g.dur * 0.30, g.dur * 0.55, g.dur * 0.80];
  if (g.pulseCount >= 3 || t < at[g.pulseCount]) return;
  const band = bands[g.pulseCount];
  g.pulseCount++;
  g.step = g.pulseCount;
  if (v3) {
    v3.spawnShockRing(z.x, z.z, { r0: Math.max(0.4, band[0]), r1: band[1], colorHex: 0x52e8c8, coreHex: 0xffffff, dur: 0.62 });
    if (band[0] > 0.5) v3.spawnShockRing(z.x, z.z, { r0: 0.3, r1: band[0], colorHex: 0xffd24a, coreHex: 0xfff8d0, dur: 0.48 });
    if (g.pulseCount < 3) v3.spawnShockRing(z.x, z.z, { r0: band[1], r1: bands[g.pulseCount][1], colorHex: 0x80ffea, coreHex: 0xffffff, dur: g.dur * 0.28 });
  }
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'bolt');
  const d = Math.hypot(hero.x - z.x, hero.z - z.z);
  if (d >= band[0] && d < band[1]) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepCrossVolley(rt, z, g, spec, dt, t, helpers) {
  if (g.waveCount === 0) {
    g.waveCount = 1;
    fireCross(z, helpers, g.aimA, 0, spec.speed || 6.4);
  } else if (g.waveCount === 1 && t >= g.dur * 0.5) {
    g.waveCount = 2;
    g.step = 2;
    /* v648: 역회전 변주 — X자 전환 방향을 반대로 */
    fireCross(z, helpers, g.aimA + (g.p2Variant === 'volleyReverse' ? -Math.PI / 4 : Math.PI / 4), 2, spec.speed || 6.4);
    if (g.p2Variant === 'volleyReverse' && rt.showJudge) rt.showJudge('역회전 탄막!');
    if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  }
}

function stepBackstepFan(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  if (g.dashCount === 0 && t >= g.dur * 0.25) {
    g.dashCount = 1;
    const back = g.aimA + Math.PI;
    const from = { x: z.x, z: z.z };
    const cl = rt.clipBound ? rt.clipBound(lanePoint(z.x, z.z, back, spec.stepDist || 4.3)) : lanePoint(z.x, z.z, back, spec.stepDist || 4.3);
    beginBossGlide(z, cl, BOSS_GLIDE.backstep);
    const v3 = vfxOf(rt);
    if (v3 && v3.spawnBossAfterimage) v3.spawnBossAfterimage(from, { x: cl.x, z: cl.z }, z.obj, { count: 3, dur: 0.24, tintHex: spec.colorHex });
    if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  }
  const shots = [g.dur * 0.48, g.dur * 0.74];
  if (g.dashCount >= 1 && g.waveCount < 2 && t >= shots[g.waveCount]) {
    g.waveCount++;
    g.step = g.waveCount;
    fireFan(z, helpers, Math.atan2(hero.z - z.z, hero.x - z.x), 5, 1.1, 6.2, 4);
  }
}

function wrapAngDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* 1장 잔불 긁기: 전방 3갈래 화염 긁기(3궤적 + 3화염탄) */
function stepEmberFan(rt, z, g, spec, dt, t, helpers) {
  if (g.waveCount >= 1 || t < g.dur * 0.52) return;
  g.waveCount = 1;
  g.step = 1;
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const len = spec.range || 6.8;
  const angles = [g.aimA - 0.36, g.aimA, g.aimA + 0.36];
  let hit = false;
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const end = lanePoint(z.x, z.z, a, len);
    if (v3) {
      v3.spawnSlashRibbon({ x: z.x, z: z.z }, end, { isBoss: true, width: 0.78, height: 0.9, straight: true, colorHex: spec.colorHex, coreHex: 0xffe4a0, dur: 0.24 });
      scar(rt, (z.x + end.x) / 2, (z.z + end.z) / 2, a, len, 0.78, 0x3a1408, 1.8);
    }
    if (helpers.spawnShot) helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed: 5.8, gold: i === 1 });
    if (laneDist(hero.x, hero.z, z.x, z.z, a, len) < 0.85) hit = true;
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  if (hit) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

/* 2장 성문 빗장 베기: 전방 150도 대검 횡베기 */
function stepCleaveSweep(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount >= 1 || t < g.dur * 0.62) return;
  g.pulseCount = 1;
  g.step = 1;
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const range = spec.range || 7.2;
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, g.aimA - 1.30, range * 0.65), lanePoint(z.x, z.z, g.aimA + 1.30, range * 0.65), { isBoss: true, width: 1.55, height: 1.15, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.30 });
    v3.spawnImpactBurst(z.x + Math.cos(g.aimA) * 2.8, z.z + Math.sin(g.aimA) * 2.8, { radius: 2.2, colorHex: spec.colorHex, debrisCount: 8, sparkCount: 10, smokeTint: 'dust', smokeCount: 3 });
  }
  if (rt.audio && rt.audio.drum) rt.audio.drum();
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(false);
  const d = Math.hypot(hero.x - z.x, hero.z - z.z);
  const diff = Math.abs(wrapAngDiff(Math.atan2(hero.z - z.z, hero.x - z.x), g.aimA));
  if (d <= range && diff <= 1.31) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

/* 6장 설풍 부채꼴 한파: 전방 95도 부채꼴 빙결 파동 2연사 */
function stepBlizzardFan(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.42, g.dur * 0.74];
  if (g.waveCount === 1 && rt.S.hero) sampleLockedAim(g, 'fan2', t, at[1], z, rt.S.hero);
  if (g.waveCount >= 2 || t < at[g.waveCount]) return;
  g.waveCount++;
  g.step = g.waveCount;
  const hero = rt.S.hero;
  const aim = g.waveCount === 1 ? g.aimA : lockedAimOr(g, 'fan2', Math.atan2(hero.z - z.z, hero.x - z.x));
  /* v648: 역회전 변주 — 2차 부채꼴을 반대로 틀어 틈 위치를 바꾼다 */
  const _fanAim = (g.p2Variant === 'volleyReverse' && g.waveCount === 2) ? aim - 0.42 : aim;
  fireFan(z, helpers, _fanAim, spec.shots || 7, 1.66, spec.speed || 5.8, 3);
  if (g.p2Variant === 'volleyReverse' && g.waveCount === 2 && rt.showJudge) rt.showJudge('역회전 탄막!');
  const v3 = vfxOf(rt);
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, aim - 0.85, 2.6), lanePoint(z.x, z.z, aim + 0.85, 2.6), { isBoss: true, width: 1.25, height: 0.9, colorHex: spec.colorHex, coreHex: 0xe6f9ff, dur: 0.28 });
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
}

function lineStrike(rt, z, g, spec, helpers, width, len, scarHex) {
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const end = lanePoint(z.x, z.z, g.aimA, len);
  if (v3) {
    v3.spawnSlashRibbon({ x: z.x, z: z.z }, end, { isBoss: true, width: width, height: 1.0, straight: true, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.26 });
    scar(rt, (z.x + end.x) / 2, (z.z + end.z) / 2, g.aimA, len, width, scarHex, 2.2);
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  if (laneDist(hero.x, hero.z, z.x, z.z, g.aimA, len) < width) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepLineSlam(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount === 0 && t >= g.dur * 0.72) {
    g.pulseCount = 1;
    lineStrike(rt, z, g, spec, helpers, 1.25, spec.range || 8.5, 0x1a1416);
    if (rt.audio && rt.audio.drum) rt.audio.drum();
  }
}

function stepFreezeLane(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount === 0 && t >= g.dur * 0.7) {
    g.pulseCount = 1;
    lineStrike(rt, z, g, spec, helpers, 1.7, 10.5, spec.colorHex);
  }
}

function stepThrustLine(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.42, g.dur * 0.60, g.dur * 0.78];
  if (g.pulseCount >= 3 || t < at[g.pulseCount]) return;
  g.pulseCount++;
  g.step = g.pulseCount;
  lineStrike(rt, z, g, spec, helpers, 0.85, 9.0, 0x1a1416);
}

/* 13장 핏빛 안개 3연 발도: 3회 연속 재조준 고속 발도 */
function stepIaidoLine(rt, z, g, spec, dt, t, helpers) {
  const dashes = spec.dashes || 3;
  const at = [g.dur * 0.30, g.dur * 0.52, g.dur * 0.74];
  if (g.pulseCount > 0 && g.pulseCount < dashes && rt.S.hero) sampleLockedAim(g, 'iai' + g.pulseCount, t, at[g.pulseCount], z, rt.S.hero);
  if (g.pulseCount >= dashes || t < at[g.pulseCount]) return;
  const hero = rt.S.hero;
  if (g.pulseCount > 0) {
    g.aimA = lockedAimOr(g, 'iai' + g.pulseCount, Math.atan2(hero.z - z.z, hero.x - z.x));
  }
  g.pulseCount++;
  g.step = g.pulseCount;
  const from = { x: z.x, z: z.z };
  const reach = Math.min(8.5, Math.hypot(hero.x - z.x, hero.z - z.z) + 2.6);
  const cl = rt.clipBound ? rt.clipBound(lanePoint(z.x, z.z, g.aimA, reach)) : lanePoint(z.x, z.z, g.aimA, reach);
  const v3 = vfxOf(rt);
  if (v3) {
    v3.spawnSlashRibbon(from, { x: cl.x, z: cl.z }, { isBoss: true, width: 0.72, height: 1.0, straight: true, colorHex: spec.colorHex, coreHex: 0xfff4d6, dur: 0.20 });
    scar(rt, (from.x + cl.x) / 2, (from.z + cl.z) / 2, g.aimA, Math.max(2.5, reach), 0.55, spec.colorHex, 1.4);
    if (v3.spawnBossAfterimage) v3.spawnBossAfterimage(from, { x: cl.x, z: cl.z }, z.obj, { count: 4, dur: 0.22, tintHex: spec.colorHex });
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  const aimA = g.aimA;
  beginBossGlide(z, cl, BOSS_GLIDE.dash, function () {
    if (laneDist(hero.x, hero.z, from.x, from.z, aimA, reach + 0.6) < 0.95) hurtHero(helpers, spec.name + '에 피격되었습니다');
  });
}

/* 7장 고목 뿌리 휩쓸기: 전방 140도(±1.22 rad) 광역 뿌리 휩쓸기 */
function stepRootTrack(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount >= 1 || t < g.dur * 0.56) return;
  g.pulseCount = 1;
  g.step = 1;
  const hero = rt.S.hero;
  const v3 = vfxOf(rt);
  const range = spec.range || 7.4;
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, g.aimA - 1.22, range * 0.68), lanePoint(z.x, z.z, g.aimA + 1.22, range * 0.68), { isBoss: true, width: 1.45, height: 1.0, colorHex: spec.colorHex, coreHex: 0xd8a8ff, dur: 0.30 });
    for (let i = -1; i <= 1; i++) {
      const p = lanePoint(z.x, z.z, g.aimA + i * 0.9, range * 0.62);
      v3.spawnImpactBurst(p.x, p.z, { radius: 1.7, colorHex: spec.colorHex, debrisCount: 6, sparkCount: 5, smokeTint: 'dust', smokeCount: 2 });
    }
  }
  if (rt.audio && rt.audio.drum) rt.audio.drum();
  const d = Math.hypot(hero.x - z.x, hero.z - z.z);
  const diff = Math.abs(wrapAngDiff(Math.atan2(hero.z - z.z, hero.x - z.x), g.aimA));
  if (d <= range && diff <= 1.22) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

/* 7장 원혼 포자 산개: 9방향 방사형 원혼 포자 방출(금빛 포자 패링 반사 가능) */
function stepSporeZone(rt, z, g, spec, dt, t, helpers) {
  if (g.waveCount >= 1 || t < g.dur * 0.42) return;
  g.waveCount = 1;
  g.step = 1;
  fireVolleyWave(z, helpers, { shots: spec.shots || 9, speed: spec.speed || 5.3 }, g.aimA, 0);
  const v3 = vfxOf(rt);
  if (v3) {
    v3.spawnShockRing(z.x, z.z, { r0: 0.7, r1: 4.2, colorHex: spec.colorHex, dur: 0.42 });
    v3.spawnSmokePlume(z.x, z.z, 4, { tint: 'soot' });
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
}

function stepSideWave(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  if (t < g.dur * 0.3) return;
  const side = g.aimA + Math.PI / 2;
  const prev = g.waveOff;
  g.waveOff = -6.5 + 13 * Math.min(1, (t - g.dur * 0.3) / (g.dur * 0.62));
  const v3 = vfxOf(rt);
  if (v3 && Math.floor(prev * 1.2) !== Math.floor(g.waveOff * 1.2)) {
    const c = lanePoint(z.x, z.z, side, g.waveOff);
    scar(rt, c.x, c.z, g.aimA, 16, 1.3, spec.colorHex, 0.5);
  }
  const rel = (hero.x - z.x) * Math.cos(side) + (hero.z - z.z) * Math.sin(side);
  if (!g.waveHit && ((prev <= rel && rel <= g.waveOff) || Math.abs(rel - g.waveOff) < 0.9)) {
    g.waveHit = true;
    hurtHero(helpers, spec.name + '에 피격되었습니다');
  }
}

function stepSoulChase(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  if (!g.souls) g.souls = [];
  const spawnAt = [g.dur * 0.12, g.dur * 0.36, g.dur * 0.60];
  const v3 = vfxOf(rt);
  if (g.souls.length < 3 && t >= spawnAt[g.souls.length]) {
    const a = g.aimA + Math.PI + (g.souls.length - 1) * 1.3;
    const p = lanePoint(z.x, z.z, a, 3.0);
    g.souls.push({ x: p.x, z: p.z, born: t });
    if (v3) v3.spawnSwirl(p.x, p.z, { r0: 1.6, r1: 0.4, accentHex: spec.colorHex, dur: 0.5 });
  }
  for (const s of g.souls) {
    if (s.hit) continue;
    const dx = hero.x - s.x, dz = hero.z - s.z;
    const d = Math.hypot(dx, dz) || 1;
    const mv = Math.min(d, 3.4 * dt);
    s.x += dx / d * mv; s.z += dz / d * mv;
    if (v3 && t - (s.puffT || 0) > 0.18) { s.puffT = t; v3.spawnSmokePlume(s.x, s.z, 1, { tint: 'soot' }); }
    if (d < 0.9 && t - s.born > 0.5) {
      s.hit = true;
      hurtHero(helpers, spec.name + '에 피격되었습니다');
    }
  }
}

/* 15장 칠흑 반월 횡참: 전방 160도 반월(초승달) 횡참 파동 2연속 */
function stepCrescentDouble(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.45, g.dur * 0.76];
  if (g.waveCount >= 2 || t < at[g.waveCount]) return;
  const hero = rt.S.hero;
  g.waveCount++;
  g.step = g.waveCount;
  const aim = Math.atan2(hero.z - z.z, hero.x - z.x);
  const range = spec.range || 7.6;
  const dir = g.waveCount === 1 ? 1 : -1;
  if (helpers.spawnShot) {
    for (let i = -2; i <= 2; i++) {
      helpers.spawnShot({ x: z.x, z: z.z }, { ang: aim + i * 0.24, speed: 6.6, gold: i === 0 && g.waveCount === 2 });
    }
  }
  const v3 = vfxOf(rt);
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, aim - 1.38 * dir, range * 0.62), lanePoint(z.x, z.z, aim + 1.38 * dir, range * 0.62), { isBoss: true, width: 1.5, height: 1.1, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.30 });
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  const d = Math.hypot(hero.x - z.x, hero.z - z.z);
  const diff = Math.abs(wrapAngDiff(Math.atan2(hero.z - z.z, hero.x - z.x), aim));
  if (d <= range * 0.85 && diff <= 1.38) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepStonePillarSlam(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.42, g.dur * 0.78];
  if (g.pulseCount >= 2 || t < at[g.pulseCount]) return;
  g.pulseCount++; g.step = g.pulseCount;
  const hero = rt.S.hero, v3 = vfxOf(rt), hitR = spec.hitR || 4.3;
  if (v3) {
    v3.spawnImpactBurst(z.x, z.z, { radius: hitR, colorHex: spec.colorHex, debrisCount: 14, sparkCount: 8, smokeTint: 'dust', smokeCount: 5 });
    v3.spawnGroundMark(z.x, z.z, { mode: 'crater', radius: hitR * 0.85, colorHex: spec.colorHex, dur: 1.8 });
  }
  if (rt.audio && rt.audio.drum) rt.audio.drum();
  if (Math.hypot(hero.x - z.x, hero.z - z.z) < hitR) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepThornRing(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.44, g.dur * 0.78];
  if (g.pulseCount >= 2 || t < at[g.pulseCount]) return;
  g.pulseCount++; g.step = g.pulseCount;
  const hero = rt.S.hero, v3 = vfxOf(rt), hitR = (spec.hitR || 4.0) + (g.pulseCount - 1) * 1.1;
  if (v3) {
    v3.spawnShockRing(z.x, z.z, { r0: 1.0, r1: hitR, colorHex: spec.colorHex, coreHex: 0xd8fff2, dur: 0.45 });
    for (let i = 0; i < 6; i++) {
      const p = lanePoint(z.x, z.z, (i * Math.PI) / 3, hitR * 0.78);
      v3.spawnImpactBurst(p.x, p.z, { radius: 1.1, colorHex: spec.colorHex, debrisCount: 4, sparkCount: 4, smokeTint: 'dust', smokeCount: 1 });
    }
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  if (Math.hypot(hero.x - z.x, hero.z - z.z) < hitR) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepHammerSweep(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount >= 1 || t < g.dur * 0.56) return;
  g.pulseCount = 1; g.step = 1;
  const hero = rt.S.hero, v3 = vfxOf(rt), range = spec.range || 6.9;
  const c = lanePoint(z.x, z.z, g.aimA, range * 0.5);
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, g.aimA - 1.05, range * 0.6), lanePoint(z.x, z.z, g.aimA + 1.05, range * 0.6), { isBoss: true, width: 1.6, height: 1.1, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.28 });
    v3.spawnImpactBurst(c.x, c.z, { radius: 2.4, colorHex: spec.colorHex, debrisCount: 10, sparkCount: 8, smokeTint: 'dust', smokeCount: 4 });
  }
  if (rt.audio && rt.audio.drum) rt.audio.drum();
  const d = Math.hypot(hero.x - z.x, hero.z - z.z), diff = Math.abs(wrapAngDiff(Math.atan2(hero.z - z.z, hero.x - z.x), g.aimA));
  if (d <= range && diff <= 1.12) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepSpearArc(rt, z, g, spec, dt, t, helpers) {
  if (g.pulseCount >= 1 || t < g.dur * 0.52) return;
  g.pulseCount = 1; g.step = 1;
  const hero = rt.S.hero, v3 = vfxOf(rt), range = spec.range || 7.2;
  if (v3) {
    v3.spawnSlashRibbon(lanePoint(z.x, z.z, g.aimA - 1.25, range * 0.72), lanePoint(z.x, z.z, g.aimA + 1.25, range * 0.72), { isBoss: true, width: 1.25, height: 0.95, colorHex: spec.colorHex, coreHex: 0xffd0d4, dur: 0.26 });
    v3.spawnSmokePlume(z.x + Math.cos(g.aimA) * 2.2, z.z + Math.sin(g.aimA) * 2.2, 3, { tint: 'soot' });
  }
  if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  const d = Math.hypot(hero.x - z.x, hero.z - z.z), diff = Math.abs(wrapAngDiff(Math.atan2(hero.z - z.z, hero.x - z.x), g.aimA));
  if (d <= range && diff <= 1.25) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

function stepSealPulses(rt, z, g, spec, dt, t, helpers) {
  const at = [g.dur * 0.30, g.dur * 0.56, g.dur * 0.82];
  if (g.pulseCount >= 3 || t < at[g.pulseCount]) return;
  g.pulseCount++; g.step = g.pulseCount;
  const hero = rt.S.hero, v3 = vfxOf(rt), hitR = (spec.hitR || 4.3) * (0.68 + g.pulseCount * 0.16);
  if (v3) v3.spawnShockRing(z.x, z.z, { r0: 0.4, r1: hitR, colorHex: spec.colorHex, coreHex: 0xffe8a8, dur: 0.48 });
  if (rt.audio && rt.audio.bell) rt.audio.bell(0, 'circle');
  if (Math.hypot(hero.x - z.x, hero.z - z.z) < hitR) hurtHero(helpers, spec.name + '에 피격되었습니다');
}

export function startSignatureSkill(rt, z, id, helpers) {
  const spec = BOSS_SIGNATURE_SPECS[id];
  if (!spec) return false;
  let mul = Math.min(1.35, Math.max(0.85, z.teleMul || 1));
  /* v648: 중간보스 II 국면 리듬 — 시그니처 진행 ×1.08 */
  const _p2 = isMidbossPhase2(rt.S, z);
  if (_p2) mul = mul / MIDBOSS_P2_TEMPO;
  const dur = spec.dur * mul;
  const aimA = Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x);
  z.state = 'dungeonGimmick';
  z.stateT = 0;
  z.dg = {
    id, dur, isSig: true,
    sweetAt: (spec.sweetAt || 0) * mul,
    answer: spec.answer || answerOfSkill(id), earlyTaps: 0, parryLocked: false,
    sweetOpen: false, step: 0, done: false,
    tag: null, spawned: 0, needKills: 0, kills: 0, needBreaks: 0, breaks: 0,
    aimA, dashCount: 0, pulseCount: 0, waveCount: 0,
    lastBurstT: 0, ambushMoved: false
  };
  tagP2Variant(rt, z, z.dg, spec, id, _p2);
  if (helpers.bossCue) helpers.bossCue(z, spec.cue, id);
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 1.9, z.z, { color: spec.colorHex, intensity: 5.2, duration: 0.65 });
  }
  markSignatureSoul(z, rt.S);
  if (rt.three && rt.three.vfx3d) {
    if (sigKind(spec) === 'spirit_break' || sigKind(spec) === 'vortex_pull' || sigKind(spec) === 'parry_duel') {
      rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 4.8, r1: 0.9, accentHex: spec.colorHex, dur: Math.min(2.0, dur * 0.65) });
    } else if (sigKind(spec) === 'zone_slam' || spec.shape === 'bell_rings' || spec.shape === 'seal_pulses') {
      rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.4, colorHex: spec.colorHex, coreHex: 0xffffff, dur: 0.50 });
    } else {
      rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.5, r1: 2.8, colorHex: spec.colorHex, dur: 0.36 });
    }
  }

  if (sigKind(spec) === 'spirit_break' || sigKind(spec) === 'vortex_pull') {
    z.dg.tag = 'sig_' + id;
    const made = spawnSigProps(rt, z.dg.tag, z, spec.spawn || 2, 4.4, SIG_PROP_FORMS[id], spec.colorHex);
    if (made > 0) {
      z.dg.spawned = made;
      z.dg.needKills = Math.min(made, spec.need || 2);
    } else {
      z.dg.needBreaks = spec.need || 2;
    }
  } else if (sigKind(spec) === 'ambush_strike') {
    setOpacity(rt, z, 0.22);
    if (rt.bossFx && rt.bossFx.triggerSmokeBurst) rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
  } else if (sigKind(spec) === 'radial_volley' && !spec.shape) {
    z.dg.waveCount = 1;
    fireVolleyWave(z, helpers, spec, aimA, 0);
  }
  if (spec.shape) startShape(rt, z, z.dg, spec);
  return true;
}

export function breakSignatureSkill(rt, z, helpers, reason) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg || z.dg.done) return false;
  const spec = BOSS_SIGNATURE_SPECS[z.dg.id];
  if (!spec) return false;
  const g = z.dg;
  g.done = true;
  setOpacity(rt, z, 1.0);
  if (g.tag) clearSigProps(rt, g.tag);

  const bonusDmg = Math.max(90, Math.round((z.maxHp || 2000) * (spec.vulnPct || 0.055)));
  z.hp = Math.max(1, (z.hp || 1) - bonusDmg);
  if (helpers.bossPoise) helpers.bossPoise(z, spec.poiseHit || 2.2);
  if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '-' + bonusDmg, 'crit');
  if (rt.showJudge) rt.showJudge(reason || (spec.name + ' 파훼!'));
  if (spec.chargeAdd && rt.S) rt.S.charge = Math.min(100, (rt.S.charge || 0) + spec.chargeAdd);
  if (spec.comboAdd && rt.S) rt.S.combo = Math.min(99, (rt.S.combo || 0) + spec.comboAdd);

  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 4.6, colorHex: spec.colorHex, ring: true, ringDur: 0.56, sparkCount: 18, debrisCount: 10, smokeTint: 'soot', smokeCount: 5 });
  }
  if (rt.audio && rt.audio.gong) rt.audio.gong();
  z.dg = null;
  z.state = 'stun';
  z.stateT = 0;
  z.stunT = 1.55;
  return true;
}

function stepSignatureAction(rt, z, g, spec, dt, t, helpers) {
  const hero = rt.S.hero;
  if (spec.shape) return SHAPE_STEP[spec.shape](rt, z, g, spec, dt, t, helpers);
  if (sigKind(spec) === 'dash_combo') {
    const total = (spec.dashes || 2) + (g.p2Variant === 'dashTurn' ? 1 : 0);
    const interval = (g.sweetAt > 0 ? g.sweetAt : g.dur * 0.85) / (total + 0.4);
    if (g.dashCount < total) sampleLockedAim(g, 'dash' + (g.dashCount + 1), t, interval * (g.dashCount + 0.7), z, hero);
    if (g.dashCount < total && t >= interval * (g.dashCount + 0.7)) {
      g.dashCount++;
      g.step = g.dashCount;
      /* v648: 방향 전환 변주 — 추가된 마지막 돌진은 반대로 크게 꺾는다 */
      const _turn = g.p2Variant === 'dashTurn' && g.dashCount === total;
      const a = lockedAimOr(g, 'dash' + g.dashCount, Math.atan2(hero.z - z.z, hero.x - z.x)) + (_turn ? 0.95 : (g.dashCount % 2 === 0 ? 0.18 : -0.18));
      if (_turn && rt.showJudge) rt.showJudge('방향 전환!');
      const _fx0 = { x: z.x, z: z.z };
      const cl = rt.clipBound ? rt.clipBound({ x: z.x + Math.cos(a) * (spec.stepDist || 4.3), z: z.z + Math.sin(a) * (spec.stepDist || 4.3) })
        : { x: z.x + Math.cos(a) * 4.3, z: z.z + Math.sin(a) * 4.3 };
      const v3 = rt.three && rt.three.vfx3d;
      if (v3) {
        const col = spec.colorHex;
        v3.spawnSlashRibbon(_fx0, { x: cl.x, z: cl.z }, {
          isBoss: true, width: 1.1, height: 1.0, bowMul: 0.02, straight: true,
          colorHex: col, coreHex: 0xffffff, dur: 0.28,
        });
        if (v3.spawnBossAfterimage) v3.spawnBossAfterimage(_fx0, { x: z.x, z: z.z }, z.obj, { count: 3, dur: 0.22, tintHex: col });
        v3.spawnImpactBurst(z.x, z.z, {
          radius: 2.4, colorHex: col, coreHex: 0xffffff,
          ring: true, ringDur: 0.32, sparkCount: 12, debrisCount: 5, smokeCount: 3,
          smokeTint: 'dust', markMode: 'crater', markDur: 1.2,
        });
        if (rt.three.lights) rt.three.lights.burst(z.x, 1.4, z.z, { color: col, intensity: 5.5, duration: 0.22, distance: 12 });
      }
      if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
      beginBossGlide(z, cl, BOSS_GLIDE.dash, function () {
        if (Math.hypot(hero.x - z.x, hero.z - z.z) < 2.2) hurtHero(helpers, spec.name + '에 피격되었습니다', 24);
      });
    }
  } else if (sigKind(spec) === 'zone_slam') {
    const pulses = (spec.pulses || 2) + (g.p2Variant === 'extraPulse' ? 1 : 0);
    const stepT = g.dur / (pulses + 0.5);
    if (!g._zoneTeleShown) {
      g._zoneTeleShown = true;
      if (rt.spawnHazard) rt.spawnHazard(z.x, z.z, spec.hitR || 4.3, stepT * 0.8);
    }
    if (g.pulseCount < pulses && t >= stepT * (g.pulseCount + 0.8)) {
      g.pulseCount++;
      g.step = g.pulseCount;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: spec.hitR || 4.3, colorHex: spec.colorHex, dur: 0.45 });
      if (rt.audio && rt.audio.drum) rt.audio.drum();
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < (spec.hitR || 4.3)) {
        hurtHero(helpers, spec.name + ' 충격파에 피격되었습니다', 26);
      }
    }
  } else if (sigKind(spec) === 'radial_volley' && (spec.waves || 1) > g.waveCount && t >= g.dur * 0.52) {
    g.waveCount++;
    g.step = g.waveCount;
    const _rv = g.p2Variant === 'volleyReverse';
    fireVolleyWave(z, helpers, spec, Math.atan2(hero.z - z.z, hero.x - z.x) + (_rv ? -Math.PI / (spec.shots || 8) : 0), _rv ? 0 : g.waveCount - 1);
    if (_rv && rt.showJudge) rt.showJudge('역회전 탄막!');
    if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
  } else if (sigKind(spec) === 'ambush_strike' && !g.ambushMoved && t >= (spec.moveAt || 1.0) - 0.2 && t < (spec.moveAt || 1.0)) {
    const fo = Math.max(0, ((spec.moveAt || 1.0) - t) / 0.2);
    setOpacity(rt, z, 0.22 * fo);
  }
  if (sigKind(spec) === 'ambush_strike' && g.ambushArrived && !(g.ambushFadeIn >= 1)) {
    g.ambushFadeIn = Math.min(1, (g.ambushFadeIn || 0) + dt / 0.14);
    setOpacity(rt, z, g.ambushFadeIn);
    if (g.ambushFadeIn >= 1 && rt.audio && rt.audio.gong) rt.audio.gong();
  }
  if (sigKind(spec) === 'ambush_strike' && !g.ambushMoved && t >= (spec.moveAt || 1.0)) {
    g.ambushMoved = true;
    g.step = 1;
    const behindA = Math.atan2(z.z - hero.z, z.x - hero.x) + Math.PI;
    const cl = rt.clipBound ? rt.clipBound({ x: hero.x + Math.cos(behindA) * 2.7, z: hero.z + Math.sin(behindA) * 2.7 }) : { x: hero.x, z: hero.z };
    /* 은신 페이드아웃 → 숨은 채 보간 이동 → 페이드인 */
    setOpacity(rt, z, 0);
    g.ambushFadeIn = 0;
    beginBossGlide(z, cl, BOSS_GLIDE.ambush, function () { g.ambushArrived = true; });
  } else if (sigKind(spec) === 'vortex_pull') {
    const dx = z.x - hero.x, dz = z.z - hero.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 1.8 && d < 10.5) {
      const pull = (spec.pullSpd || 2.6) * dt;
      const cl = rt.clipBound ? rt.clipBound({ x: hero.x + (dx / d) * pull, z: hero.z + (dz / d) * pull }) : { x: hero.x, z: hero.z };
      hero.x = cl.x; hero.z = cl.z;
    }
  }
}

export function stepSignatureSkill(rt, z, dt, helpers) {
  const g = z.dg;
  const spec = g && BOSS_SIGNATURE_SPECS[g.id];
  if (!g || !spec) { z.state = 'walk'; z.stateT = 0; return true; }
  if (z._glide) stepBossGlide(rt, z, dt);
  const hero = rt.S.hero;
  const t = z.stateT || 0;

  /* v644: 모션은 runLoop 의 단일 결정기(attachBossMotion)가 정한다 — 여기서 tickChar 를 부르면 같은 프레임에 두 번 진행된다. */
  if (g.tag && g.spawned > 0 && g.needKills > 0) {
    g.kills = Math.max(g.kills, g.spawned - countSigProps(rt, g.tag));
    if (g.kills >= g.needKills) return breakSignatureSkill(rt, z, helpers, spec.name + ' 파훼!');
    if (t - g.lastBurstT >= 0.95) {
      g.lastBurstT = t;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 3.6 + t * 0.35, colorHex: spec.colorHex, dur: 0.32 });
    }
  }
  if (!g.pathHold) stepSignatureAction(rt, z, g, spec, dt, t, helpers);

  if (g.sweetAt > 0 && t >= g.sweetAt && !g.sweetOpen) {
    g.sweetOpen = true;
    g.step = 2;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.6, colorHex: ringHexForAnswer(g.answer || answerOfSkill(g.id)), dur: 0.45 });
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }
  if (t >= g.dur) {
    setOpacity(rt, z, 1.0);
    if (g.tag) clearSigProps(rt, g.tag);
    const dist = Math.hypot(hero.x - z.x, hero.z - z.z);
    if (!spec.shape && sigKind(spec) === 'cone_sweep') {
      const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(hero.z - z.z, hero.x - z.x) - g.aimA), Math.cos(Math.atan2(hero.z - z.z, hero.x - z.x) - g.aimA)));
      if (diff < Math.PI / 3 && dist < (spec.range || 7.0)) hurtHero(helpers, spec.name + '에 피격되었습니다', 28);
    } else if (!spec.shape && sigKind(spec) !== 'radial_volley' && sigKind(spec) !== 'zone_slam' && dist < 4.2) {
      hurtHero(helpers, spec.name + ' 폭발에 피격되었습니다', 30);
    }
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 3.2, colorHex: spec.colorHex, ring: true, sparkCount: 14, debrisCount: 6, smokeTint: 'soot', smokeCount: 4 });
    if (rt.audio && rt.audio.drum) rt.audio.drum();
    if (restartP2Variant(rt, z, g, spec, setOpacity, lanePoint)) return true;
    z.dg = null;
    if (!signatureSoulEnded(z, rt.S)) { z.state = 'walk'; z.stateT = 0; }
  }
  return true;
}
