/* v2/js/modules/dungeonBossGimmicks.js — 심안: 묵검 v490 일일 비경 보스 8종 전용 시그니처 스킬 & 참신한 기믹 런타임 */
import { clamp01 } from './mathUtil.js?v=v663';
import { sampleLockedAim, lockedAimOr } from './bossAimLock.js?v=v663';
import { isSignatureSkillId, buildSignatureBanner, startSignatureSkill, stepSignatureSkill, breakSignatureSkill, spawnSigProps, countSigProps, clearSigProps } from './bossSignatureKit.js?v=v663';
import { answerOfSkill, ringHexForAnswer, ANSWER_RULES, goldParryWindow } from './bossAnswerRules.js?v=v663';
import { isSoulRhythm, signatureSoulEnded, SOUL_A } from './bossSoulslikeA.js?v=v663';

export const DUNGEON_GIMMICK_IDS = Object.freeze([
  'goldVaultRain',
  'furnaceOverheat',
  'baguaMirror',
  'thunderChainDash',
  'vermilionWheel',
  'frostPrismCage',
  'centipedeVenomRing',
  'shadowInkAmbush'
]);

const DUNGEON_GIMMICK_SET = new Set(DUNGEON_GIMMICK_IDS);

export function isDungeonGimmickId(id) {
  return DUNGEON_GIMMICK_SET.has(id) || isSignatureSkillId(id);
}

/* 일일 비경 보스 8종별 전용 패턴 로테이션 (P1 기본 + P2/P3 확장) */
export const DUNGEON_BOSS_PATTERNS = Object.freeze({
  vault: Object.freeze({
    p1: Object.freeze(['vault_coin_slam', 'vault_greed_dash', 'vault_ingot_volley', 'goldVaultRain']),
    p2: Object.freeze(['goldVaultRain', 'vault_greed_dash']),
    p3: Object.freeze(['goldVaultRain', 'vault_coin_slam'])
  }),
  furnace: Object.freeze({
    p1: Object.freeze(['furnace_slag_slam', 'furnace_bellows_sweep', 'furnace_ember_volley', 'furnaceOverheat']),
    p2: Object.freeze(['furnaceOverheat', 'furnace_bellows_sweep']),
    p3: Object.freeze(['furnaceOverheat', 'furnace_slag_slam'])
  }),
  archive: Object.freeze({
    p1: Object.freeze(['archive_talisman_fan', 'archive_seal_ring', 'archive_ink_sweep', 'baguaMirror']),
    p2: Object.freeze(['baguaMirror', 'archive_talisman_fan']),
    p3: Object.freeze(['baguaMirror', 'archive_seal_ring'])
  }),
  trial_flash: Object.freeze({
    p1: Object.freeze(['flash_arc_volley', 'flash_blink_ambush', 'flash_bolt_slam', 'thunderChainDash']),
    p2: Object.freeze(['thunderChainDash', 'flash_blink_ambush']),
    p3: Object.freeze(['thunderChainDash', 'flash_bolt_slam'])
  }),
  trial_flame: Object.freeze({
    p1: Object.freeze(['flame_cinder_dash', 'flame_wing_sweep', 'flame_pyre_slam', 'vermilionWheel']),
    p2: Object.freeze(['vermilionWheel', 'flame_cinder_dash']),
    p3: Object.freeze(['vermilionWheel', 'flame_pyre_slam'])
  }),
  trial_frost: Object.freeze({
    p1: Object.freeze(['frost_icicle_volley', 'frost_avalanche_slam', 'frost_chill_sweep', 'frostPrismCage']),
    p2: Object.freeze(['frostPrismCage', 'frost_avalanche_slam']),
    p3: Object.freeze(['frostPrismCage', 'frost_icicle_volley'])
  }),
  trial_poison: Object.freeze({
    p1: Object.freeze(['poison_fang_dash', 'poison_spit_volley', 'poison_mire_slam', 'centipedeVenomRing']),
    p2: Object.freeze(['centipedeVenomRing', 'poison_fang_dash']),
    p3: Object.freeze(['centipedeVenomRing', 'poison_mire_slam'])
  }),
  trial_shadow: Object.freeze({
    p1: Object.freeze(['shadow_clone_dash', 'shadow_ink_volley', 'shadow_crescent_sweep', 'shadowInkAmbush']),
    p2: Object.freeze(['shadowInkAmbush', 'shadow_clone_dash']),
    p3: Object.freeze(['shadowInkAmbush', 'shadow_crescent_sweep'])
  })
});

export function getDungeonBossPatList(bossKey, phase) {
  const cfg = DUNGEON_BOSS_PATTERNS[bossKey];
  if (!cfg) return null;
  const ph = phase || 1;
  if (ph >= 3) return cfg.p1.concat(cfg.p2, cfg.p3);
  if (ph >= 2) return cfg.p1.concat(cfg.p2);
  return cfg.p1.slice();
}

const GIMMICK_META = Object.freeze({
  goldVaultRain: Object.freeze({
    name: '금고 쟁탈 · 황금 폭우',
    mode: 'break',
    cue: 'jade',
    dur: 3.6,
    hint: '황금 자물쇠 혼령 2개를 베어 가로채세요!',
    alert: '금화 투하 — 일섬으로 가로채기!',
    colorHex: 0xffd24a,
    rgb: [255, 214, 96]
  }),
  furnaceOverheat: Object.freeze({
    name: '용광로 과열 · 2연 파쇄',
    mode: 'parry',
    cue: 'gold',
    dur: 2.6,
    sweetAt: 1.35,
    hint: '과열 직후 금빛 섬광 — 탭 패링·역공!',
    alert: '용광로 과열 — 금빛 타이밍 패링!',
    colorHex: 0xff5a24,
    rgb: [255, 118, 56]
  }),
  baguaMirror: Object.freeze({
    name: '팔괘 백옥 거울 반사',
    mode: 'dodge',
    cue: 'jade',
    dur: 2.8,
    sweetAt: 1.15,
    hint: '정면 거울광 회피 · 측면·배후에서 본체 타격!',
    alert: '팔괘 거울 전개 — 배후로 파고드세요!',
    colorHex: 0x52e8c8,
    rgb: [108, 240, 212]
  }),
  thunderChainDash: Object.freeze({
    name: '뇌전 3연 섬광 발도',
    mode: 'parry',
    cue: 'red',
    dur: 3.1,
    sweetAt: 2.15,
    hint: '3연속 낙뢰 돌진 회피 · 직후 금빛 뇌반!',
    alert: '뇌전 3연 돌진 — 3타 직후 역공!',
    colorHex: 0x8ce4ff,
    rgb: [152, 232, 255]
  }),
  vermilionWheel: Object.freeze({
    name: '주작 업화륜 · 확산과 수렴',
    mode: 'parry',
    cue: 'red',
    dur: 2.9,
    sweetAt: 1.55,
    hint: '외곽 확산 회피 · 수렴 시 보스 정면 역공!',
    alert: '업화 수렴 — 지금 보스를 베어 역폭발!',
    colorHex: 0xff4e24,
    rgb: [255, 112, 62]
  }),
  frostPrismCage: Object.freeze({
    name: '만년설 빙정 결계',
    mode: 'break',
    cue: 'jade',
    dur: 3.8,
    hint: '빙정 혼령 2개를 깨뜨려 빙갑을 파쇄하세요!',
    alert: '빙정 결계 전개 — 수정 파쇄!',
    colorHex: 0x7ce0ff,
    rgb: [148, 228, 255]
  }),
  centipedeVenomRing: Object.freeze({
    name: '천년 지네 맹독 포위진',
    mode: 'break',
    cue: 'jade',
    dur: 3.6,
    hint: '독샘 혼령 2개를 연쇄 일섬으로 정화하세요!',
    alert: '맹독 포위진 — 독샘 파쇄로 역중독!',
    colorHex: 0x62f042,
    rgb: [130, 245, 92]
  }),
  shadowInkAmbush: Object.freeze({
    name: '묵영 잠행 · 배후 급습',
    mode: 'parry',
    cue: 'red',
    dur: 2.5,
    sweetAt: 1.25,
    hint: '어둠 속 배후 출현 — 번뜩이는 순간 역공!',
    alert: '배후 급습 예고 — 지금 반격·배후 일섬!',
    colorHex: 0xb266ff,
    rgb: [192, 128, 255]
  })
});

export { GIMMICK_META };

export function buildDungeonGimmickBanner(z) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg) return null;
  if (isSignatureSkillId(z.dg.id)) return buildSignatureBanner(z);
  const g = z.dg;
  const meta = GIMMICK_META[g.id];
  if (!meta) return null;
  const dur = Math.max(0.1, g.dur || meta.dur);
  const t = z.stateT || 0;
  const open = !!g.sweetOpen;
  const answer = g.answer || meta.answer || answerOfSkill(g.id);
  let hint = answer === 'evade' ? '스와이프로 베어 넘겨라' : meta.hint;
  let parryReady = false;
  if (g.needBreaks > 0) {
    const done = Math.min(g.needBreaks, g.breaks || 0);
    hint = '일섬으로 보스를 ' + g.needBreaks + '회 베어 파쇄! (' + done + '/' + g.needBreaks + ')';
  } else if (g.needKills > 0) {
    const done = Math.min(g.needKills, g.kills || 0);
    hint = meta.hint + ' (' + done + '/' + g.needKills + ')';
  } else if (open && answer === 'parry') {
    parryReady = t >= goldParryWindow(g).start && !g.parryLocked;
    hint = g.parryLocked ? '연타 — 이번 패링 불가' : (parryReady ? ANSWER_RULES.openHint.parry : '금빛 직전까지 기다리세요 — 이른 탭 주의!');
  } else if (open) {
    hint = answer === 'gimmick' ? (meta.hint || ANSWER_RULES.openHint.gimmick) : (ANSWER_RULES.openHint[answer] || meta.hint);
  }
  return {
    answer,
    cueShape: ANSWER_RULES.shape[answer],
    mode: answer === 'parry' ? 'parry' : (ANSWER_RULES.openMode[answer] || meta.mode),
    name: meta.name,
    hint: hint,
    wowAlert: (open && answer !== 'evade') ? meta.alert : meta.name,
    stateKey: 'dg_' + g.id + '_' + (open ? 'open' : (g.step || 0)),
    f: clamp01(t / dur),
    rem: Math.max(0, dur - t),
    sweetStart: meta.sweetAt ? clamp01(meta.sweetAt / dur) : 0,
    sweetOpen: open
  };
}

function setBossOpacity(rt, z, op) {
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

const DG_PROP_FORMS = Object.freeze({
  goldVaultRain: 'stake',
  frostPrismCage: 'crystal',
  centipedeVenomRing: 'knot'
});

export function startDungeonGimmick(rt, z, id, helpers) {
  if (isSignatureSkillId(id)) return startSignatureSkill(rt, z, id, helpers);
  const meta = GIMMICK_META[id];
  if (!meta) return false;
  const mul = z.teleMul || 1;
  const dur = meta.dur * Math.min(1.35, Math.max(0.85, mul));
  z.state = 'dungeonGimmick';
  z.stateT = 0;
  z.dg = {
    id: id,
    dur: dur,
    sweetAt: (meta.sweetAt || 0) * Math.min(1.35, Math.max(0.85, mul)),
    sweetOpen: false,
    answer: meta.answer || answerOfSkill(id), earlyTaps: 0, parryLocked: false,
    step: 0,
    done: false,
    tag: null,
    spawned: 0,
    needKills: 0,
    kills: 0,
    needBreaks: 0,
    breaks: 0,
    aimA: Math.atan2(rt.S.hero.z - z.z, rt.S.hero.x - z.x),
    dashCount: 0,
    lastBurstT: 0,
    ambushMoved: false
  };
  /* v646: 비경 전용 기믹도 소울 준비 곡선(H.soul)을 탄다 */
  if (isSoulRhythm(rt.S)) { z.dg.soul = true; z.soulHold = SOUL_A.hold; z._soulPeakHeard = false; z._soulPhaseHeard = null; }
  if (helpers.bossCue) helpers.bossCue(z, meta.cue, id);
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 1.9, z.z, { color: meta.colorHex, intensity: 5.5, duration: 0.7 });
  }
  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnSwirl(z.x, z.z, { r0: 5.2, r1: 0.9, accentHex: meta.colorHex, dur: Math.min(2.2, dur * 0.7) });
    rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.4, colorHex: meta.colorHex, dur: 0.55 });
  }

  if (id === 'goldVaultRain' || id === 'frostPrismCage' || id === 'centipedeVenomRing') {
    const cfg = id === 'goldVaultRain' ? { tag: 'dg_vault_coin', n: 3, need: 2, r: 4.4 }
      : (id === 'frostPrismCage' ? { tag: 'dg_frost_prism', n: 3, need: 2, r: 4.6 }
      : { tag: 'dg_venom_sac', n: 2, need: 2, r: 4.2 });
    z.dg.tag = cfg.tag;
    const made = spawnSigProps(rt, cfg.tag, z, cfg.n, cfg.r, DG_PROP_FORMS[id], meta.colorHex);
    if (made > 0) {
      z.dg.spawned = made;
      z.dg.needKills = Math.min(made, cfg.need);
    } else {
      z.dg.needBreaks = cfg.need;
    }
    if (helpers.spawnShot) {
      for (let i = 0; i < 8; i++) {
        const a = z.dg.aimA + (i * Math.PI * 2) / 8;
        helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed: 5.4, gold: i % 3 === 0 });
      }
    }
  } else if (id === 'shadowInkAmbush') {
    setBossOpacity(rt, z, 0.22);
    if (rt.bossFx && rt.bossFx.triggerSmokeBurst) rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
  } else if (id === 'vermilionWheel' && helpers.spawnShot) {
    for (let i = 0; i < 6; i++) {
      const a = z.dg.aimA + (i * Math.PI * 2) / 6;
      helpers.spawnShot({ x: z.x, z: z.z }, { ang: a, speed: 6.2, gold: i % 2 === 0 });
    }
  }
  return true;
}

export function breakDungeonGimmick(rt, z, helpers, reason) {
  if (!z || z.state !== 'dungeonGimmick' || !z.dg || z.dg.done) return false;
  if (isSignatureSkillId(z.dg.id)) return breakSignatureSkill(rt, z, helpers, reason);
  const g = z.dg;
  const meta = GIMMICK_META[g.id] || { rgb: [255, 224, 128], colorHex: 0xffe080, name: '비경 기믹' };
  g.done = true;
  setBossOpacity(rt, z, 1.0);
  if (g.tag) clearSigProps(rt, g.tag);

  /* 기믹 파훼 공통 + 테마별 특화 보상 */
  const pct = (g.id === 'thunderChainDash' || g.id === 'shadowInkAmbush') ? 0.065 : 0.055;
  const bonusDmg = Math.max(120, Math.round((z.maxHp || 3000) * pct));
  z.hp = Math.max(1, (z.hp || 1) - bonusDmg);
  const poiseHit = (g.id === 'furnaceOverheat' || g.id === 'frostPrismCage') ? 3.2 : 2.2;
  if (helpers.bossPoise) helpers.bossPoise(z, poiseHit);
  if (rt.spawnFloater) rt.spawnFloater(z.x, z.z, '-' + bonusDmg, 'crit');
  if (rt.showJudge) rt.showJudge(reason === '패링!' ? '패링!' : '파훼!');
  if (g.id === 'baguaMirror' && rt.S) {
    rt.S.charge = Math.min(100, (rt.S.charge || 0) + 35);
  } else if (g.id === 'centipedeVenomRing') {
    z.poison = (z.poison || 0) + 8;
    z.poisonT = Math.max(z.poisonT || 0, 6.0);
  } else if (g.id === 'vermilionWheel') {
    z.burn = Math.max(z.burn || 0, 5.0);
  }

  if (rt.three && rt.three.vfx3d) {
    rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 4.8, colorHex: meta.colorHex, ring: true, ringDur: 0.58, sparkCount: 20, debrisCount: 12, smokeTint: 'soot', smokeCount: 6 });
  }
  if (rt.three && rt.three.lights && rt.three.lights.burst) {
    rt.three.lights.burst(z.x, 2.0, z.z, { color: meta.colorHex, intensity: 7.5, duration: 0.75 });
  }
  if (rt.audio && rt.audio.gong) rt.audio.gong();

  z.dg = null;
  z.state = 'stun';
  z.stateT = 0;
  z.stunT = 1.65;
  return true;
}

export function stepDungeonGimmick(rt, z, dt, helpers) {
  const g = z.dg;
  if (g && isSignatureSkillId(g.id)) return stepSignatureSkill(rt, z, dt, helpers);
  if (!g) { z.state = 'walk'; z.stateT = 0; return true; }
  const meta = GIMMICK_META[g.id];
  const hero = rt.S.hero;
  const dist = Math.hypot(hero.x - z.x, hero.z - z.z);
  const t = z.stateT || 0;

  /* v644: 모션은 runLoop 의 단일 결정기(attachBossMotion)가 정한다. */

  /* 1) 혼령 파쇄형 기믹 (goldVaultRain, frostPrismCage, centipedeVenomRing) */
  if (g.tag && g.spawned > 0 && g.needKills > 0) {
    const aliveNow = countSigProps(rt, g.tag);
    g.kills = Math.max(g.kills, g.spawned - aliveNow);
    if (g.kills >= g.needKills) {
      return breakDungeonGimmick(rt, z, helpers, '파훼!');
    }
    if (t - g.lastBurstT >= 0.95) {
      g.lastBurstT = t;
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 3.6 + t * 0.4, colorHex: meta.colorHex, dur: 0.35 });
    }
  }

  /* 2) 뇌전 3연 섬광 (3회 지그재그 돌진 후 금빛 뇌반 창 오픈) */
  if (g.id === 'thunderChainDash') {
    const dashTimes = [0.65, 1.25, 1.85];
    if (g.dashCount < 3) sampleLockedAim(g, 'td' + (g.dashCount + 1), t, dashTimes[g.dashCount], z, hero);
    if (g.dashCount < 3 && t >= dashTimes[g.dashCount]) {
      g.dashCount++;
      g.step = g.dashCount;
      const a = lockedAimOr(g, 'td' + g.dashCount, Math.atan2(hero.z - z.z, hero.x - z.x)) + (g.dashCount === 2 ? 0.22 : (g.dashCount === 3 ? -0.22 : 0));
      const nx = z.x + Math.cos(a) * 4.4;
      const nz = z.z + Math.sin(a) * 4.4;
      const cl = rt.clipBound ? rt.clipBound({ x: nx, z: nz }) : { x: nx, z: nz };
      z.x = cl.x; z.z = cl.z;
      if (rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
      if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 2.2, colorHex: meta.colorHex, sparkCount: 10, debrisCount: 4, smokeCount: 3 });
      if (rt.audio && rt.audio.whiff) rt.audio.whiff(true);
      if (Math.hypot(hero.x - z.x, hero.z - z.z) < 2.2) {
        const fn = helpers.heroHurtForce || helpers.heroHurt;
        if (fn) fn(24, '뇌전 섬광 돌진에 피격되었습니다', { vuln: true });
      }
    }
  }

  /* 3) 묵영 잠행 배후 급습 (1.05초에 플레이어 배후로 순간이동 + 은신 해제 예고) */
  if (g.id === 'shadowInkAmbush' && !g.ambushMoved && t >= 1.05) {
    g.ambushMoved = true;
    g.step = 1;
    const behindA = Math.atan2(z.z - hero.z, z.x - hero.x) + Math.PI;
    const cl = rt.clipBound ? rt.clipBound({ x: hero.x + Math.cos(behindA) * 2.7, z: hero.z + Math.sin(behindA) * 2.7 }) : { x: hero.x, z: hero.z };
    z.x = cl.x; z.z = cl.z;
    if (rt.placeGroup) rt.placeGroup(z.obj, z.x, z.z);
    setBossOpacity(rt, z, 1.0);
    if (rt.bossFx && rt.bossFx.triggerSmokeBurst) rt.bossFx.triggerSmokeBurst(z.x, z.z, false);
    if (rt.three && rt.three.lights && rt.three.lights.burst) {
      rt.three.lights.burst(z.x, 1.9, z.z, { color: meta.colorHex, intensity: 6.5, duration: 0.55 });
    }
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }

  /* 4) 금빛 패링/반격 창 오픈 (furnaceOverheat, baguaMirror, thunderChainDash, vermilionWheel, shadowInkAmbush) */
  if (g.sweetAt > 0 && t >= g.sweetAt && !g.sweetOpen) {
    g.sweetOpen = true;
    g.step = 2;
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnShockRing(z.x, z.z, { r0: 0.6, r1: 4.8, colorHex: ringHexForAnswer(g.answer || answerOfSkill(g.id)), dur: 0.48 });
    if (rt.audio && rt.audio.gong) rt.audio.gong();
  }

  /* 5) 기믹 종료 (미파훼 시 마무리 공격 실행 후 walk 복귀) */
  if (t >= g.dur) {
    setBossOpacity(rt, z, 1.0);
    if (g.tag) clearSigProps(rt, g.tag);
    if (g.id === 'goldVaultRain') {
      z.poise = Math.min(z.poiseMax || 6, (z.poise || 0) + 1.5);
      if (dist < 4.5) { const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(28, '도깨비 금고 충격파에 피격되었습니다', { vuln: true }); }
    } else if (g.id === 'baguaMirror') {
      /* 정면 120도 거울광 직격 판정 (배후/측면은 안전) */
      const toHero = Math.atan2(hero.z - z.z, hero.x - z.x);
      let diff = Math.abs(toHero - g.aimA);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < Math.PI / 3 && dist < 7.5) {
        const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(30, '팔괘 거울 반사광에 피격되었습니다', { vuln: true });
      }
    } else if (dist < 4.2) {
      const fn = helpers.heroHurtForce || helpers.heroHurt; if (fn) fn(30, meta.name + ' 폭발에 피격되었습니다', { vuln: true });
    }
    if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnImpactBurst(z.x, z.z, { radius: 3.6, colorHex: meta.colorHex, ring: true, sparkCount: 16, debrisCount: 6, smokeTint: 'soot', smokeCount: 4 });
    if (rt.audio && rt.audio.drum) rt.audio.drum();
    z.dg = null;
    /* v646: 소울 리듬이면 기믹 종료 후 recover 1.25초 빈틈 */
    if (!signatureSoulEnded(z, rt.S)) { z.state = 'walk'; z.stateT = 0; }
  }
  return true;
}
