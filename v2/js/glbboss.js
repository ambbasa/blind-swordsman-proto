import * as THREE from 'three';
import { PBR_MAP_TABLE, bindPbrMapsToMaterial } from './pbrMaps.js?v=v718';
import { getCachedMetalStudioEnv } from './modules/metalStudioEnv.js';
import { makeRig, tickPose, applyCastOverlay } from './glbpose.js?v=v718';
import { isExternalAnimGlb, mapGlbActions } from './glbAnimMap.js?v=v718';
import { normalizeQuaternionHemisphere, sanitizeBossWristTracks } from './modules/bossAnimQuat.js?v=v718';
import { createWeaponTrail, setTrailStyle, flashWeaponGlint, updateWeaponTrail, disposeWeaponTrail } from './weaponTrail.js?v=v718';
import { attachMonsterWeapon3D, tickWeaponFx3D, preloadWeaponsForSpecies } from './weapons3d.js?v=v718';
import { BOSS_COMBAT_P1, startBossWindupHold, stepBossWindupHold } from './modules/bossCombatP1.js?v=v718';
import { SOUL_A } from './modules/bossSoulslikeA.js?v=v718';
import { canDriveBossGlbMotion, driveBossGlbMotion, applyBossMotionBones, bossMotionSample } from './modules/bossMotionResolver.js?v=v718';
import { applyBossFootstepSync } from './modules/bossFootstepSync.js?v=v718';
import { bossArchetypeWeight, triggerBossHitFlinch, applyBossBoneExpression } from './modules/bossBoneExpression.js?v=v718';
import { BOSS_TURN_ARCHETYPE } from './modules/bossTurnRate.js?v=v718';
import { COMBAT_ANIM_LIMITS, stepBoneSpring, evalBossLocomotionAuto, detectFootstepPhase, currentActionWeight, fadeOutOtherActions, fadeInAction } from './modules/soulslikeMotionAuto.js?v=v718';
import { applyBossTwoHandGripIk } from './modules/bossTaeEngine.js?v=v718';
import { applyBossIsoProcLayer } from './modules/isoProcMotionLayer.js?v=v718';

const EASTERN_ALIAS = {
  boss:      'dokkaebi_boss',
  boss_act2: 'gumiho_boss',
  boss_act3: 'jeoseung_boss',
  boss_act4: 'imugi_king_boss',
  minion:    'baekgol_skeleton',
  heavy:     'bulgasari_charger',
  stone:     'jangseung_stone'
};
const EASTERN_KEYS = [
  'baekgol_skeleton', 'jangseung_stone', 'gwibul_bomber', 'dokkaebi_boss', 'susal_ghost',
  'bulgasari_charger', 'changgui_zombie', 'cheonyeo_ghost', 'dalgyalgwishin', 'mudang_wraith',
  'gumiho_boss', 'jeoseung_boss', 'samjoko', 'imugi_king_boss', 'imugi_kin', 'jangsanbeom',
  'dungeon_vault', 'dungeon_furnace', 'dungeon_archive',
  'dungeon_trial_flash', 'dungeon_trial_flame', 'dungeon_trial_frost',
  'dungeon_trial_poison', 'dungeon_trial_shadow',
  'ash_gatekeeper_midboss', 'gate_wraith_midboss', 'bamboo_wailer_midboss',
  'bell_pagoda_midboss', 'frost_monk_midboss', 'gnarled_treant_midboss',
  'bloodstone_priest_midboss', 'bone_ferryman_midboss', 'bloodmoon_archer_midboss',
  'abyss_warden_midboss', 'oblivion_oar_midboss', 'obsidian_general_midboss'
];
const EASTERN_URLS = {};
for (let i = 0; i < EASTERN_KEYS.length; i++) {
  const k = EASTERN_KEYS[i];
  EASTERN_URLS[k] = new URL('../assets/models/monsters/' + k + '.glb?v=v718', import.meta.url).href;
}
/* v292 Phase C: 중복 루트 GLB 7종 단일화 — 별칭(boss/minion 등)은 monsters/<canonical>.glb 캐시를 직접 공유 */
const MODEL_URLS = {};
for (const ak in EASTERN_ALIAS) {
  MODEL_URLS[ak] = EASTERN_URLS[EASTERN_ALIAS[ak]];
}
function canonicalKey(sp) { return EASTERN_ALIAS[sp] || sp; }
function isBossSp(sp) {
  return sp === 'boss' || sp === 'boss_act2' || sp === 'boss_act3' || sp === 'boss_act4'
    || (typeof sp === 'string' && (sp.endsWith('_boss') || sp.endsWith('_midboss') || sp.indexOf('dungeon_') === 0));
}
function isBossAttackClip(c) {
  return c === 'attack' || c === 'slam' || c === 'attackbackhand' || c === 'attackcombo2'
    || c === 'attackleapslam' || c === 'attackthrust' || c === 'attackwhirlwind';
}
const BOSS_WEAPON_FX = {
  boss:            { em: 0x3a1614, col: 0xffd27a, tail: 0xd92b24, glint: 0xff5a3c },
  dokkaebi_boss:   { em: 0x3a1614, col: 0xffd27a, tail: 0xd92b24, glint: 0xff5a3c },
  boss_act2:       { em: 0x163448, col: 0x9cf0ff, tail: 0x2a78b8, glint: 0x62d6ff },
  gumiho_boss:     { em: 0x1e1838, col: 0xc6b4ff, tail: 0x6b48c8, glint: 0x9e7eff },
  boss_act3:       { em: 0x481010, col: 0xff8c66, tail: 0xc81818, glint: 0xff3a24 },
  jeoseung_boss:   { em: 0x3a1014, col: 0xff7c66, tail: 0xb81820, glint: 0xff4234 },
  boss_act4:       { em: 0x3a2448, col: 0xffe07a, tail: 0x7a24c8, glint: 0xffcf54 },
  imugi_king_boss:      { em: 0x10343a, col: 0x8ef5e8, tail: 0x2498a8, glint: 0x58e4d8 },
  dungeon_vault:        { em: 0x3a2408, col: 0xffe07a, tail: 0xd98a1e, glint: 0xffd24a },
  dungeon_furnace:      { em: 0x481408, col: 0xff8c42, tail: 0xd92818, glint: 0xff5a24 },
  dungeon_archive:      { em: 0x0e3832, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8 },
  dungeon_trial_flash:  { em: 0x183048, col: 0xc2f2ff, tail: 0x48a8e8, glint: 0x8ce4ff },
  dungeon_trial_flame:  { em: 0x48120c, col: 0xff9a48, tail: 0xd92418, glint: 0xff4e24 },
  dungeon_trial_frost:  { em: 0x143248, col: 0xb8f0ff, tail: 0x3898d8, glint: 0x7ce0ff },
  dungeon_trial_poison: { em: 0x143814, col: 0x98ff62, tail: 0x2ca828, glint: 0x62f042 },
  dungeon_trial_shadow:   { em: 0x28103c, col: 0xd69cff, tail: 0x7428b8, glint: 0xb266ff },
  ash_gatekeeper_midboss: { em: 0x48120c, col: 0xff8c52, tail: 0xd92418, glint: 0xff4e24 },
  gate_wraith_midboss:    { em: 0x28103c, col: 0xd69cff, tail: 0x7428b8, glint: 0xb266ff },
  bamboo_wailer_midboss:  { em: 0x0e3832, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8 },
  bell_pagoda_midboss:    { em: 0x0e3832, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8 },
  frost_monk_midboss:     { em: 0x143248, col: 0xb8f0ff, tail: 0x3898d8, glint: 0x7ce0ff },
  gnarled_treant_midboss:    { em: 0x28103c, col: 0xd69cff, tail: 0x7428b8, glint: 0xb266ff },
  bloodstone_priest_midboss: { em: 0x481010, col: 0xff8266, tail: 0xc81818, glint: 0xff3a24 },
  bone_ferryman_midboss:     { em: 0x48120c, col: 0xff9452, tail: 0xd92418, glint: 0xff4e24 },
  bloodmoon_archer_midboss:  { em: 0x481014, col: 0xff7c66, tail: 0xc01820, glint: 0xff3a2e },
  abyss_warden_midboss:      { em: 0x2a1044, col: 0xd496ff, tail: 0x7624c8, glint: 0xb45cff },
  oblivion_oar_midboss:      { em: 0x261042, col: 0xce94ff, tail: 0x6e28be, glint: 0xa858ff },
  obsidian_general_midboss:  { em: 0x0e3836, col: 0x8af6e2, tail: 0x1c9c8e, glint: 0x52ecd0 }
};
const _impactWp = new THREE.Vector3();
const _inkOutlineCache = {};
function getInkOutlineMat(thickness, cleanMask) {
  const key = thickness.toFixed(4) + (cleanMask ? '-clean' : '');
  if (_inkOutlineCache[key]) return _inkOutlineCache[key];
  const m = new THREE.MeshBasicMaterial({ color: 0x222634, side: THREE.BackSide });
  m.userData._sharedOutlineMat = true;
  m.userData._hullThickness = thickness;
  m.userData.uOutlineThick = { value: thickness };
  m.userData.uCleanAlpha = { value: cleanMask ? 0.5 : 1.0 };
  m.customProgramCacheKey = function () { return 'hades-ink-outline-v319'; };
  m.onBeforeCompile = function (shader) {
    shader.uniforms.uOutlineThick = m.userData.uOutlineThick;
    shader.uniforms.uCleanAlpha = m.userData.uCleanAlpha;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uOutlineThick;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(objectNormal) * uOutlineThick;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCleanAlpha;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (gl_FragColor.a >= 0.999) gl_FragColor.a = uCleanAlpha;');
  };
  _inkOutlineCache[key] = m;
  return m;
}
const sources = {};
const boundsCache = {};
const pendings = {};
const lastUsed = {};
let lruSeq = 0;
let loaderPromise = null;
let cloneSkinned = null;
let flagOn = true;
let showOutline = false;
try {
  const q = new URLSearchParams(location.search);
  if (q.get('monsters') === 'proc' || q.get('boss') === 'proc' || q.get('monsters') === '0') flagOn = false;
  if (q.get('outline') === '1') showOutline = true;
} catch (e) { /* non-fatal fallback */ }

function ensureLoader() {
  if (loaderPromise) return loaderPromise;
  loaderPromise = Promise.all([
    import('../vendor/addons/loaders/GLTFLoader.js'),
    import('../vendor/addons/utils/SkeletonUtils.js'),
    import('../vendor/addons/libs/meshopt_decoder.module.js')
  ]).then(function (m) {
    cloneSkinned = m[1].clone;
    const loader = new m[0].GLTFLoader();
    if (m[2] && m[2].MeshoptDecoder) loader.setMeshoptDecoder(m[2].MeshoptDecoder);
    return loader;
  }).catch(function (e) { loaderPromise = null; throw e; });
  return loaderPromise;
}

export function preloadMonsterGlb(species) {
  const ck = canonicalKey(species);
  const primaryUrl = EASTERN_URLS[ck] || MODEL_URLS[species];
  if (!flagOn || !primaryUrl) return null;
  lastUsed[ck] = ++lruSeq;
  if (pendings[ck]) return pendings[ck];
  pendings[ck] = ensureLoader().then(function (loader) {
    return Promise.all([
      loader.loadAsync(primaryUrl),
      preloadWeaponsForSpecies(species)
    ]).then(function (res) {
      sources[ck] = res[0];
      return res[0];
    });
  }).catch(function (e) {
    console.warn('[심안] 몬스터 GLB 로드 실패:', ck, e);
    pendings[ck] = null;
    return null;
  });
  return pendings[ck];
}

export function preloadBossGlb() {
  if (!flagOn) return null;
  const p1 = Promise.all([preloadMonsterGlb('minion'), preloadMonsterGlb('heavy')]);
  p1.then(function () {
    preloadMonsterGlb('stone');
    preloadMonsterGlb('boss');
  });
  return pendings[canonicalKey('boss')] || p1;
}

export function bossGlbReady(species) {
  const sp = species || 'boss';
  const ck = canonicalKey(sp);
  if (!flagOn || (!MODEL_URLS[sp] && !EASTERN_URLS[ck])) return null;
  return pendings[ck] || preloadMonsterGlb(sp);
}

export function makeBossGlb(height, species) {
  const sp = species || 'boss';
  const ck = canonicalKey(sp);
  const gltf = sources[ck];
  if (!gltf || !cloneSkinned) return null;
  lastUsed[ck] = ++lruSeq;
  const scene = cloneSkinned(gltf.scene);
  let body = null, outline = null, tris = 0;
  const bodyMeshes = [];
  const outlineMeshes = [];
  scene.traverse(function (o) {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.userData.sharedGeom = true;
    tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    if (/outline/i.test(o.name)) {
      o.material = new THREE.MeshBasicMaterial({
        color: 0x050709,
        side: THREE.FrontSide,
        depthWrite: true
      });
      o.visible = showOutline;
      outline = o;
      outlineMeshes.push(o);
    } else {
      const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
      const isWeapon = /weapon/i.test(o.name);
      let mat;
      if (isWeapon) {
        mat = srcMat ? srcMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff });
        /* v1.04 3d-metal-material: 1~4막 보스 전용 무기·중장 철퇴 진성 도체 강철 PBR + PMREM HDR 스튜디오 반사 */
        const bossSp = isBossSp(sp);
        const wfx = BOSS_WEAPON_FX[sp] || BOSS_WEAPON_FX.boss;
        mat.roughness = bossSp ? 0.22 : 0.30;
        mat.metalness = 1.0;
        mat.color.setRGB(0.56, 0.57, 0.58, THREE.LinearSRGBColorSpace);
        mat.emissive = new THREE.Color(bossSp ? wfx.em : 0x221a14);
        mat.emissiveIntensity = 0.30;
        o.userData._forgedWeapon = true;
        const preEnv = getCachedMetalStudioEnv();
        if (preEnv) {
          mat.envMap = preEnv;
          mat.envMapIntensity = 0.94;
        }
      } else {
        /* v1.81 하데스/수묵 코믹 잉크 셀 셰이더: 순수 언릿 3단 칼명암 + 사선 먹선 해칭 + 림 + Inverted-Hull 먹선 외곽선 */
        const bossSp = isBossSp(sp);
        const texMap = srcMat && srcMat.map ? srcMat.map : null;
        if (texMap) {
          texMap.anisotropy = 4;
          texMap.minFilter = THREE.LinearMipmapLinearFilter;
          texMap.magFilter = THREE.LinearFilter;
        }
        const pbrMat = (srcMat && srcMat.isMeshStandardMaterial) ? srcMat.clone() : new THREE.MeshStandardMaterial({ map: texMap, color: 0xffffff });
        const hasOrm = !!(srcMat && (srcMat.roughnessMap || srcMat.metalnessMap));
        pbrMat.roughness = hasOrm ? 1.0 : (bossSp ? 0.60 : 0.54);
        pbrMat.metalness = hasOrm ? 1.0 : (bossSp ? 0.18 : 0.14);
        pbrMat.envMapIntensity = bossSp ? 0.85 : 0.72;
        if (srcMat && srcMat.normalMap) {
          pbrMat.normalMap = srcMat.normalMap;
          if (pbrMat.normalScale) pbrMat.normalScale.set(0.92, 0.92);
        }
        if (srcMat && srcMat.aoMap) {
          pbrMat.aoMap = srcMat.aoMap;
          pbrMat.aoMapIntensity = 0.85;
        }
        if (srcMat && srcMat.roughnessMap) pbrMat.roughnessMap = srcMat.roughnessMap;
        if (srcMat && srcMat.metalnessMap) pbrMat.metalnessMap = srcMat.metalnessMap;
        if (PBR_MAP_TABLE.monsters[ck]) bindPbrMapsToMaterial(pbrMat, PBR_MAP_TABLE.monsters[ck]);
        /* v631: 일반 몬스터 단색 형광 자체발광 코팅 제거 — 본연의 PBR 알베도·갑옷 질감 유지 */
        if (srcMat && srcMat.emissiveMap) {
          pbrMat.emissiveMap = srcMat.emissiveMap;
          pbrMat.emissive = new THREE.Color(0xffffff);
          pbrMat.emissiveIntensity = bossSp ? 1.25 : 0.85;
        } else if (!bossSp) {
          pbrMat.emissive = new THREE.Color(0x000000);
          pbrMat.emissiveIntensity = 0.0;
        } else if (bossSp && !pbrMat.emissiveMap) {
          /* v631: 금빛 림 제거 후 보스 몸체가 검게 죽지 않도록 알베도를 따르는 차가운 달빛 자체발광(알베도 변조)으로 디테일 유지 */
          if (pbrMat.map) pbrMat.emissiveMap = pbrMat.map;
          pbrMat.emissive = new THREE.Color(BOSS_COMBAT_P1.bossBodyFillHex);
          pbrMat.emissiveIntensity = BOSS_COMBAT_P1.bossBodyFillIntensity;
        }
        pbrMat.userData.uCleanAlpha = { value: 1.0 };
        pbrMat.userData.uHitFlash = { value: 0.0 };
        if (bossSp) {
          pbrMat.userData.uBossRimColor = { value: new THREE.Color(BOSS_COMBAT_P1.bossRimColorHex) };
          pbrMat.userData.uBossRimIntensity = { value: BOSS_COMBAT_P1.bossRimIntensity };
        }
        pbrMat.customProgramCacheKey = function () { return bossSp ? 'monster-pbr-clean-v592-bossrim' : 'monster-pbr-clean-v592'; };
        pbrMat.onBeforeCompile = function (shader) {
          shader.uniforms.uCleanAlpha = pbrMat.userData.uCleanAlpha;
          shader.uniforms.uHitFlash = pbrMat.userData.uHitFlash;
          if (bossSp) {
            shader.uniforms.uBossRimColor = pbrMat.userData.uBossRimColor;
            shader.uniforms.uBossRimIntensity = pbrMat.userData.uBossRimIntensity;
          }
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPbrLocal;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbrLocal = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uCleanAlpha;\nuniform float uHitFlash;\nvarying vec3 vPbrLocal;' + (bossSp ? '\nuniform vec3 uBossRimColor;\nuniform float uBossRimIntensity;' : ''));
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n' +
            'float pbrMacroW = 0.5 + 0.5 * sin(vPbrLocal.x * 9.3 + cos(vPbrLocal.z * 8.7)) * cos(vPbrLocal.y * 7.9 + sin(vPbrLocal.x * 6.1));\n' +
            'float pbrFootGrime = 1.0 - smoothstep(0.02, 0.42, vPbrLocal.y);\n' +
            'float pbrViewEdge = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.3);\n' +
            'float pbrEdgeWear = clamp(pbrViewEdge * (0.50 + 0.50 * pbrMacroW), 0.0, 1.0);\n' +
            'float pbrCavityAO = clamp(0.84 + 0.16 * smoothstep(-0.60, 0.45, vNormal.y) - pbrFootGrime * 0.15, 0.66, 1.0);\n' +
            'diffuseColor.rgb *= pbrCavityAO;\n' +
            'diffuseColor.rgb += vec3(0.065, 0.060, 0.055) * pbrEdgeWear * (1.0 - pbrFootGrime);'
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\n' +
            'float pbrMicroR = 0.5 + 0.5 * sin(vPbrLocal.x * 34.0 + vPbrLocal.y * 29.0) * cos(vPbrLocal.z * 31.0 - vPbrLocal.x * 23.0);\n' +
            'roughnessFactor = clamp(roughnessFactor + (pbrMacroW - 0.5) * 0.22 + (pbrMicroR - 0.5) * 0.09 + pbrFootGrime * 0.16 - pbrEdgeWear * 0.18, 0.14, 0.96);'
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n' +
            (bossSp
              ? 'float bRimF = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.8);\n' +
                'totalEmissiveRadiance += uBossRimColor * (uBossRimIntensity * bRimF);\n'
              : '') +
            'if (uHitFlash > 0.005) {\n' +
            '  float hRimF = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 1.65);\n' +
            '  totalEmissiveRadiance += vec3(1.0, 0.97, 0.90) * uHitFlash * (0.22 + 1.25 * hRimF);\n' +
            '}'
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            '#include <dithering_fragment>\n' +
            'if (gl_FragColor.a >= 0.999) gl_FragColor.a = uCleanAlpha;'
          );
        };
        mat = pbrMat;
        o.userData._needsInkOutline = false;
      }
      o.material = mat;
      if (!body) body = o;
      o.castShadow = isBossSp(sp);
      bodyMeshes.push(o);
    }
  });
  /* v1.81 실제 Inverted-Hull 먹선 외곽선 메시 추가 (원본 지오메트리·스켈레톤 공유, 메모리 추가 0) */
  const _hullThick = isBossSp(sp) ? 0.009 : 0.0065;
  const _hullMat = getInkOutlineMat(_hullThick);
  for (let i = 0; i < bodyMeshes.length; i++) {
    const bm = bodyMeshes[i];
    if (!bm || !bm.userData || !bm.userData._needsInkOutline || !bm.parent) continue;
    let hull;
    if (bm.isSkinnedMesh) {
      hull = new THREE.SkinnedMesh(bm.geometry, _hullMat);
      hull.bind(bm.skeleton, bm.bindMatrix);
    } else {
      hull = new THREE.Mesh(bm.geometry, _hullMat);
    }
    hull.name = bm.name + '_InkOutline';
    hull.frustumCulled = false;
    hull.userData.sharedGeom = true;
    hull.userData._sharedOutlineMat = true;
    hull.position.copy(bm.position);
    hull.quaternion.copy(bm.quaternion);
    hull.scale.copy(bm.scale);
    bm.parent.add(hull);
    outlineMeshes.push(hull);
  }
  let bInfo = boundsCache[ck];
  if (!bInfo) {
    scene.updateMatrixWorld(true);
    const measureTarget = body || scene;
    const box = new THREE.Box3().setFromObject(measureTarget);
    bInfo = {
      cx: (box.min.x + box.max.x) * 0.5,
      minY: box.min.y,
      cz: (box.min.z + box.max.z) * 0.5,
      sizeX: box.max.x - box.min.x,
      sizeY: Math.max(1e-4, box.max.y - box.min.y),
      sizeZ: box.max.z - box.min.z
    };
    boundsCache[ck] = bInfo;
  }
  const fit = new THREE.Group();
  const targetH = (sp === 'boss_act4' || sp === 'imugi_king_boss') ? height * 1.45 : height;
  const k = targetH / bInfo.sizeY;
  scene.scale.setScalar(k);
  scene.position.set(-bInfo.cx * k, -bInfo.minY * k, -bInfo.cz * k);
  fit.add(scene);
  const holder = new THREE.Group();
  holder.add(fit);

  const externalAnim = isExternalAnimGlb(scene, gltf.animations);
  const rig = externalAnim ? null : makeRig(scene);
  if (rig) rig.species = sp;
  const castRig = (externalAnim && isBossSp(sp)) ? makeRig(scene) : null;
  if (castRig) castRig.species = 'boss';

  /* v1.84 2D 일러스트 Hunyuan3D 조형·텍스처 몬스터 전용 3D 무기 GLB 장착 */
  const weaponFx = attachMonsterWeapon3D(scene, sp, targetH, k);

  normalizeQuaternionHemisphere(gltf.animations);
  if (isBossSp(sp)) sanitizeBossWristTracks(gltf.animations, scene);
  const mixer = new THREE.AnimationMixer(scene);
  const actions = mapGlbActions(mixer, gltf.animations, sp);
  const phaseSeed = Math.random();
  if (actions.idle) {
    actions.idle.play();
    const idur = actions.idle.getClip().duration || 1.6;
    actions.idle.time = phaseSeed * idur;
  }
  let handR = null;
  scene.traverse(function (o) { if (o.isBone && o.name === 'hand_r') handR = o; });
  const isBossModel = isBossSp(sp);
  const isUnarmedBoss = (sp === 'boss_act2' || sp === 'gumiho_boss');
  const wfx = BOSS_WEAPON_FX[sp] || BOSS_WEAPON_FX.boss;
  let trail = null;
  if (weaponFx && weaponFx.primaryTrail) {
    const pt = weaponFx.primaryTrail;
    trail = createWeaponTrail(holder, pt.anchor, {
      baseLocal: pt.baseLocal,
      tipLocal: pt.tipLocal,
      color: pt.col,
      tailColor: pt.tail,
      glintColor: pt.glint,
      glintScale: pt.scale
    });
  } else if (handR && (isBossModel || sp === 'heavy')) {
    trail = createWeaponTrail(holder, handR, {
      baseLocal: new THREE.Vector3(0, isUnarmedBoss ? 0.02 : (isBossModel ? 0.55 : 0.30), 0),
      tipLocal: new THREE.Vector3(0, isUnarmedBoss ? 0.28 : (isBossModel ? 1.65 : 1.20), 0),
      color: isBossModel ? wfx.col : 0xe8d5b8,
      tailColor: isBossModel ? wfx.tail : 0x7c5840,
      glintColor: isBossModel ? wfx.glint : 0xffc864,
      glintScale: isUnarmedBoss ? 0.72 : (isBossModel ? 1.45 : 1.05)
    });
  }

  const allWeaponMeshes = bodyMeshes.filter(function (m) { return /weapon/i.test(m.name); });
  if (weaponFx && weaponFx.weaponMeshes) {
    for (let wi = 0; wi < weaponFx.weaponMeshes.length; wi++) allWeaponMeshes.push(weaponFx.weaponMeshes[wi]);
  }

  const weaponRoots = (weaponFx && weaponFx.weaponSlots && weaponFx.weaponSlots.length) ? weaponFx.weaponSlots : (weaponFx && weaponFx.primaryTrail && weaponFx.primaryTrail.anchor ? [weaponFx.primaryTrail.anchor] : (handR ? [handR] : []));
  return {
    species: sp,
    root: holder,
    trail: trail,
    weaponFx: weaponFx,
    weaponRoot: weaponRoots[0] || null,
    weaponRoots: weaponRoots,
    impactFired: false,
    atkElapsed: 0,
    phase: 1,
    phaseT: 0,
    weaponMeshes: allWeaponMeshes, body: body, outline: outline, bodyMeshes: bodyMeshes, outlineMeshes: outlineMeshes,
    mixer: mixer, actions: actions, rig: rig, castRig: castRig, castW: 0, castT: 0, castHoldT: 0, cur: 'idle', lockT: 0, prevBurst: null, atkAlt: 0,
    mats: bodyMeshes.concat(outlineMeshes).concat(weaponFx ? weaponFx.weaponMeshes : []).map(function (m) { return m.material; }),
    tris: Math.round(tris), ktx2: false,
    bbox: [+bInfo.sizeX.toFixed(3), +bInfo.sizeY.toFixed(3), +bInfo.sizeZ.toFixed(3)], fitScale: +k.toFixed(3)
  };
}

export function hookBossGlb(G, H) {
  const base = new THREE.Color();
  const defHullThick = isBossSp(G.species) ? 0.009 : 0.0065;
  (G.bodyMeshes || []).forEach(function (mesh) {
    const m = mesh && mesh.material;
    if (m && m.userData && m.userData.uCleanAlpha) m.userData.uCleanAlpha.value = 0.5;
  });
  (G.outlineMeshes || []).forEach(function (om) {
    const m = om && om.material;
    if (m && m.userData && m.userData._sharedOutlineMat) {
      const cleanMat = getInkOutlineMat(m.userData._hullThickness || defHullThick, true);
      om.material = cleanMat;
      if (G.mats) { const gi = G.mats.indexOf(m); if (gi >= 0) G.mats[gi] = cleanMat; }
      if (H && H.mats) { const hi = H.mats.indexOf(m); if (hi >= 0) H.mats[hi] = cleanMat; }
    }
  });
  if (G.weaponFx && G.weaponFx.setCleanAlpha) G.weaponFx.setCleanAlpha(0.5);
  (G.bodyMeshes || []).forEach(function (mesh) {
    const m = mesh.material;
    const col = m.color.clone();
    const em = m.emissive ? m.emissive.clone() : new THREE.Color(0x000000);
    mesh.onBeforeRender = function () {
      m.color.setRGB(col.r * H.tint[0], col.g * H.tint[1], col.b * H.tint[2]);
      if (m.emissive) {
        m.emissive.copy(em);
      }
    };
  });
}

function playOnly(G, name, fade, from, timeScale) {
  const to = G.actions[name];
  if (!to) return false;
  const prevW = currentActionWeight(to);
  fadeOutOtherActions(G.actions, to, fade);
  to.reset();
  to.setEffectiveTimeScale(timeScale || 1);
  fadeInAction(to, fade, prevW);
  if (from) to.time = from;
  G.cur = name;
  return true;
}

export const BOSS_ATK_BLEND = 0.14;
export const BOSS_RECOVER_HOLD = 0.36;

function once(G, name, from, timeScale, maxLock) {
  const ts = timeScale || 1;
  /* v631 B1: 보스 공격 전환은 0.06s → 0.14s 로 묵직하게 블렌드 (피격 반응은 기존 0.06s 유지) */
  const fade = name === 'hit' ? 0.06 : ((name === 'attack' || name === 'slam') ? (isBossSp(G.species) ? BOSS_ATK_BLEND : 0.06) : 0.14);
  if (!playOnly(G, name, fade, from, ts)) return;
  G._recoverHoldT = 0;
  if (G.actions[name] && G.actions[name].paused) G.actions[name].paused = false;
  G._recoverHeld = false;
  const dur = (G.actions[name].getClip().duration - (from || 0)) / ts - 0.08;
  G.lockT = Math.max(0.14, maxLock != null ? Math.min(maxLock, dur) : dur);
}

export function tickBossGlb(G, H, dt) {
  const enter = function (b) { return H.burst === b && G.prevBurst !== b; };
  const isBoss = isBossSp(G.species);
  const isHeavyArmor = (isBoss || G.species === 'heavy' || G.species === 'stone');
  const bmDrives = isBoss && canDriveBossGlbMotion(G, H);

  if ((H.st === 'boss:sealing' || H.st === 'dead') && G.actions.death) {
    if (G.cur !== 'death') once(G, 'death');
  } else if (enter('kneel')) {
    if (G._windupHold) G._windupHold.active = false;
    const kClip = (H.bossMotion && H.bossMotion.clip === 'execcollapse' && G.actions.execcollapse)
      ? 'execcollapse'
      : (G.actions.stagger ? 'stagger' : 'hit');
    once(G, kClip, 0, 1.0);
  } else if ((H.glbKick || enter('hit')) && !(isBoss && H.base === 'walk' && H.burst !== 'kneel' && H.st !== 'boss:stun' && H.st !== 'boss:groggy' && H.st !== 'boss:recover' && G.cur !== 'stagger')) {
    /* v654: 걷기·이동 중 일반 일섬 피격은 Walk 를 끊지 않는다(섬광만). 경직(stun)·그로기·recover 는 기존대로 Hit/Stagger */
    G.hitFlashT = 0.080;
    /* 보스·중갑·석상은 공격/시전 중 슈퍼아머로 캔슬되지 않고, 평타 피격 시에도 넘어지지 않고 짧은 상체 움찔만 재생 */
    const busyArmor = isHeavyArmor && G.lockT > 0.06 && (G.cur === 'attack' || G.cur === 'slam' || isBossAttackClip(G.cur) || G.cur === 'cast' || G.cur === 'phaseroar' || G.cur === 'stagger' || G.cur === 'execcollapse');
    if (!busyArmor && G.cur !== 'death') {
      if (isBoss) once(G, 'hit', 0, 1.65, 0.18);
      else if (isHeavyArmor) once(G, 'hit', 0, 1.40, 0.22);
      else once(G, 'hit', 0, 1.25);
    }
  } else if ((enter('strike') || enter('attack') || enter('slash') || (isBoss && enter('charge'))) && G.actions.attack) {
    const useSlam = isBoss && G.actions.slam && (H.st === 'boss:leap' || H.st === 'boss:slam' || ((G.atkAlt++) % 2 === 1));
    const pMul = (isBoss && (G.phase || 1) >= 3) ? 1.28 : (isBoss ? 1.15 : 1.10);
    if (!bmDrives) {
      once(G, useSlam ? 'slam' : 'attack', 0.0, pMul);
      if (isBoss) {
        startBossWindupHold(G, pMul);
        G.lockT += BOSS_COMBAT_P1.windupHoldDur * 0.85;
      }
    }
    G.impactFired = false;
    G.atkElapsed = 0;
    if (G.trail) flashWeaponGlint(G.trail, useSlam ? 0xff4830 : 0xffd27a, 0.28);
    if (typeof window !== 'undefined' && window.__simanOnWeaponSwing) window.__simanOnWeaponSwing(G.species, useSlam ? 'slam' : 'attack');
  } else if (enter('wind')) {
    if (!bmDrives) {
      if (G.actions.cast) {
        once(G, 'cast', 0, 1.25, 1.8);
      } else if (G.castRig) {
        G.castT = 0;
        G.castHoldT = Math.max(G.castHoldT || 0, 0.75);
      }
    }
    if (G.trail) flashWeaponGlint(G.trail, 0xff5a3c, 0.36);
  }

  if (H.glbKick) {
    G.hitFlashT = 0.080;
    if (isBoss) triggerBossHitFlinch(G, H.hitTwistSign || 0, 1.0);
  }
  H.glbKick = false;
  if (G.hitFlashT > 0 || G._hitFlashActive) {
    G.hitFlashT = Math.max(0, (G.hitFlashT || 0) - dt);
    const hfVal = G.hitFlashT > 0 ? Math.min(1.0, G.hitFlashT / 0.080) : 0.0;
    G._hitFlashActive = hfVal > 0;
    const bms = G.bodyMeshes || [];
    for (let bi = 0; bi < bms.length; bi++) {
      const bm = bms[bi] && bms[bi].material;
      if (bm && bm.userData && bm.userData.uHitFlash) bm.userData.uHitFlash.value = hfVal;
    }
  }
  G.prevBurst = H.burst;
  G.lockT = (G.lockT || 0) - dt;
  if (G.cur !== 'death' && G.lockT <= 0) {
    let want = (H.base === 'walk' || H.burst === 'charge') ? 'walk' : 'idle';
    /* v658 Atom 4: 보스 기본 이동 클립은 모션 결정기(bossMotion) 기준 — 스프라이트 base 가 idle 로 남아 Walk 를 매 프레임 되돌리는 문제 방지. 비공격 정지(히스테리시스)면 Idle */
    if (isBoss && H.bossMotion && H.bossMotion.mode === 'base' && H.burst !== 'charge' && (H.bossMotion.state === 'walk' || H.bossMotion.state === 'idle')) {
      want = (H.bossMotion.state === 'walk' && !G._fsIdleHold) ? 'walk' : 'idle';
    }
    /* v631 B1: 보스 주요 공격(attack/slam) 종료 후 잔심 — 끝 자세를 잠깐 멈춘 채 유지하고 부드럽게 복귀 */
    if (isBoss && isBossAttackClip(G.cur) && !(G._recoverHoldT > 0) && !G._recoverHeld) {
      G._recoverHoldT = bossArchetypeWeight(G.species).recoverHold || BOSS_RECOVER_HOLD;
      G._recoverHeld = true;
      const fin = G.actions[G.cur];
      if (fin) fin.paused = true;
    }
    if (G._recoverHoldT > 0) {
      G._recoverHoldT -= dt;
    } else if (want !== G.cur) {
      const prev = G.actions[G.cur];
      if (prev && prev.paused) prev.paused = false;
      playOnly(G, want, isBoss ? 0.22 : 0.16);
      G._recoverHeld = false;
    }
  }
  if (isBoss && H.st === 'boss:groggy' && (G.cur === 'stagger' || G.cur === 'execcollapse')) G.lockT = Math.max(G.lockT, 0.2);
  const soul = isBoss ? H.soul : null;
  if (soul && soul.recover && G.cur === 'stagger') G.lockT = Math.max(G.lockT, 0.2);
  if (soul && (soul.phase === 'hold' || soul.phase === 'strike')) {
    if (G._windupHold) G._windupHold.active = false;
    const _aw = bossArchetypeWeight(G.species);
    const sc = soul.phase === 'hold' ? (SOUL_A.holdScale * _aw.holdMul) : (SOUL_A.strikeScale * _aw.strikeMul);
    if (G.actions[G.cur]) G.actions[G.cur].setEffectiveTimeScale(sc);
  }
  if (soul && soul.peak && G.trail && !G._soulPeakLit) {
    G._soulPeakLit = true;
    flashWeaponGlint(G.trail, 0xfff4e6, SOUL_A.glintPeakDur);
    if (!G._soulPeakTex && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const halo = g.createRadialGradient(64, 64, 0, 64, 64, 46);
      halo.addColorStop(0, 'rgba(255,120,100,0.55)');
      halo.addColorStop(0.5, 'rgba(190,24,32,0.22)');
      halo.addColorStop(1, 'rgba(140,10,18,0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, 128, 128);
      g.globalCompositeOperation = 'lighter';
      g.save();
      g.translate(64, 64);
      g.rotate(Math.PI / 4);
      [[1, 0], [0, 1]].forEach(function (ax) {
        const lg = g.createLinearGradient(-ax[0] * 52, -ax[1] * 52, ax[0] * 52, ax[1] * 52);
        lg.addColorStop(0, 'rgba(214,36,40,0)');
        lg.addColorStop(0.5, 'rgba(255,92,78,0.95)');
        lg.addColorStop(1, 'rgba(214,36,40,0)');
        g.fillStyle = lg;
        if (ax[0]) g.fillRect(-52, -1.6, 104, 3.2);
        else g.fillRect(-1.6, -52, 3.2, 104);
      });
      g.restore();
      g.save();
      g.translate(64, 64);
      g.rotate(Math.PI / 4);
      const core = g.createRadialGradient(0, 0, 0, 0, 0, 13);
      core.addColorStop(0, 'rgba(255,255,252,1)');
      core.addColorStop(0.55, 'rgba(255,246,230,0.96)');
      core.addColorStop(1, 'rgba(255,226,200,0)');
      g.fillStyle = core;
      g.fillRect(-13, -13, 26, 26);
      g.fillStyle = 'rgba(255,252,246,1)';
      g.beginPath();
      g.moveTo(0, -20); g.lineTo(10, 0); g.lineTo(0, 20); g.lineTo(-10, 0);
      g.closePath();
      g.fill();
      g.restore();
      G._soulPeakTex = new THREE.CanvasTexture(c);
    }
    if (G._soulPeakTex && G.trail.glintMat) {
      G._soulGlintMap = G.trail.glintMat.map;
      G.trail.glintMat.map = G._soulPeakTex;
      G.trail.glintMat.toneMapped = false;
      G.trail.glintMat.needsUpdate = true;
    }
    G.trail.glintScale = (G.trail.glintScale || 1.15) * 3.2;
    G._soulGlintBoost = true;
    if (G.trail.glintMat && G.trail.glintMat.color) G.trail.glintMat.color.setHex(0xffffff);
  }
  if (soul && !soul.peak) G._soulPeakLit = false;
  if (G._soulGlintBoost && G.trail && !(G.trail.glintT > 0)) {
    G._soulGlintBoost = false;
    G.trail.glintScale /= 3.2;
    if (G._soulGlintMap && G.trail.glintMat) {
      G.trail.glintMat.map = G._soulGlintMap;
      G.trail.glintMat.toneMapped = true;
      G.trail.glintMat.needsUpdate = true;
      G._soulGlintMap = null;
    }
  }
  if (soul && soul.phase === 'strike' && G.trail) {
    setTrailStyle(G.trail, 0x7a1018, 0xc8a468);
    if (G.trail.mat && G.trail.mat.uniforms && G.trail.mat.uniforms.uOpacity) G.trail.mat.uniforms.uOpacity.value = 1.0;
    G._soulTrailHeavy = true;
  } else if (G._soulTrailHeavy && G.trail) {
    G._soulTrailHeavy = false;
    if (G.trail.mat && G.trail.mat.uniforms && G.trail.mat.uniforms.uOpacity) G.trail.mat.uniforms.uOpacity.value = 0.90;
  }
  if (isBoss && G._windupHold && G._windupHold.active) {
    const _wScale = stepBossWindupHold(G, dt);
    if (_wScale != null && G.actions[G.cur]) G.actions[G.cur].setEffectiveTimeScale(_wScale);
  }
  if (G.actions.walk && H.actions.walk) G.actions.walk.setEffectiveTimeScale(H.actions.walk.getEffectiveTimeScale());
  const _bmDriven = (isBoss && H.bossMotion) ? driveBossGlbMotion(G, H, dt) : false;
  if (isBoss) applyBossFootstepSync(G, H, dt); /* v658 Atom 4: Walk 재생 속도·방향 동기화, 비공격 정지 시 Idle */
  if (isBoss && G._footSync) {
    const _curYaw = (H && typeof H.yaw === 'number') ? H.yaw : (G.root && G.root.rotation ? G.root.rotation.y : 0);
    const _dy = G._prevAutoYaw == null ? 0 : Math.atan2(Math.sin(_curYaw - G._prevAutoYaw), Math.cos(_curYaw - G._prevAutoYaw));
    G._prevAutoYaw = _curYaw;
    const _yawRate = dt > 0.0005 ? (_dy / Math.min(0.05, dt)) : 0;
    const _auto = evalBossLocomotionAuto(G._footSync, _yawRate, G._locoAuto || (G._locoAuto = { turnInPlace: false, walkWeight: 0, walkTs: 0.65, lowerYaw: 0, spineYaw: 0, headYaw: 0 }));
    if (_auto.turnInPlace && G.actions.walk) {
      G.actions.walk.enabled = true;
      if (!G.actions.walk.isRunning()) G.actions.walk.play();
      G.actions.walk.setEffectiveWeight(_auto.walkWeight);
      G.actions.walk.setEffectiveTimeScale(_auto.walkTs);
      if (G.actions.idle) G.actions.idle.setEffectiveWeight(Math.max(0.2, 1 - _auto.walkWeight));
      G._turnBlend = true;
    } else if (G._turnBlend) {
      G._turnBlend = false;
      if (G.cur === 'idle') {
        if (G.actions.walk) G.actions.walk.setEffectiveWeight(0);
        if (G.actions.idle) G.actions.idle.setEffectiveWeight(1);
      }
    }
    if (G.actions.walk && G._footSync.loco && !G._footSync.idle) {
      const _wClip = G.actions.walk.getClip && G.actions.walk.getClip();
      const _wDur = (_wClip && _wClip.duration > 0.05) ? _wClip.duration : 1;
      const _wPhase = (((G.actions.walk.time % _wDur) + _wDur) % _wDur) / _wDur;
      const _stepEvt = detectFootstepPhase(G._prevWalkPhase, _wPhase, BOSS_TURN_ARCHETYPE[G.species] || 'heavy', G._stepEvt || (G._stepEvt = { stepped: false, foot: '', trauma: 0 }));
      G._prevWalkPhase = _wPhase;
      if (_stepEvt.stepped) {
        G._lastFootstep = _stepEvt;
        if (typeof window !== 'undefined' && window.__simanOnBossFootstep) {
          const _fwp = _impactWp;
          G.root.getWorldPosition(_fwp);
          const _sideOff = _stepEvt.foot === 'L' ? -0.38 : 0.38;
          window.__simanOnBossFootstep(G.species, _stepEvt.foot, _stepEvt.trauma, _fwp.x + Math.cos(_curYaw) * _sideOff, _fwp.z - Math.sin(_curYaw) * _sideOff);
        }
      }
    } else {
      G._prevWalkPhase = -1;
    }
  }
  if (_bmDriven && G._bmRecover) {
    /* v644: 후딜 — 기존 동작 위에 Stagger 끝부분을 가중치 0.6 으로 겹친다 */
    const _ra = G.actions[G.cur];
    if (_ra) _ra.setEffectiveWeight(0.6);
    const _base = G.actions.idle;
    if (_base && _base !== _ra) { _base.enabled = true; _base.play(); _base.setEffectiveWeight(0.4); }
  }
  G.mixer.update(dt);
  if (_bmDriven) applyBossMotionBones(G);
  if (isBoss) applyBossBoneExpression(G, H, dt);
  if (isBoss) applyBossIsoProcLayer(G, H, dt);
  if (isBoss) applyBossTwoHandGripIk(G, H, dt);
  if (isBoss && typeof window !== 'undefined' && window.__simanBossMotionLog) window.__simanBossMotionLog(G.species, H.st, H.bossMotion || null, bossMotionSample(G));
  if (isBoss || (soul && soul.recover)) {
    if (!G._soulBones) {
      G._soulBones = {};
      G.root.traverse(function (o) {
        if (o.isBone && (o.name === 'mixamorigSpine1' || o.name === 'mixamorigHead' || o.name === 'mixamorigHips')) G._soulBones[o.name] = o;
      });
    }
    const _la = G._locoAuto;
    const _tSpX = (soul && soul.recover) ? COMBAT_ANIM_LIMITS.spinePitchMax : 0;
    const _tHdX = (soul && soul.recover) ? COMBAT_ANIM_LIMITS.headPitchMax : 0;
    const _tSpY = _la ? _la.spineYaw : 0;
    const _tHdY = _la ? _la.headYaw : 0;
    const _tHpY = _la ? _la.lowerYaw : 0;
    const _spS = stepBoneSpring(G._spSpine || (G._spSpine = { x: 0, y: 0, z: 0 }), _tSpX, _tSpY, 0, 11, dt);
    const _spH = stepBoneSpring(G._spHead  || (G._spHead  = { x: 0, y: 0, z: 0 }), _tHdX, _tHdY, 0, 13, dt);
    const _spP = stepBoneSpring(G._spHips  || (G._spHips  = { x: 0, y: 0, z: 0 }), 0, _tHpY, 0, 10, dt);
    if (G._soulBones.mixamorigHips && Math.abs(_spP.y) > 0.001) G._soulBones.mixamorigHips.rotateY(_spP.y);
    if (G._soulBones.mixamorigSpine1) {
      if (Math.abs(_spS.x) > 0.001) G._soulBones.mixamorigSpine1.rotateX(_spS.x);
      if (Math.abs(_spS.y) > 0.001) G._soulBones.mixamorigSpine1.rotateY(_spS.y);
    }
    if (G._soulBones.mixamorigHead) {
      if (Math.abs(_spH.x) > 0.001) G._soulBones.mixamorigHead.rotateX(_spH.x);
      if (Math.abs(_spH.y) > 0.001) G._soulBones.mixamorigHead.rotateY(_spH.y);
    }
  }
  if (G.castRig && !G.actions.cast) {
    if (G.cur === 'attack' || G.cur === 'slam' || G.cur === 'hit' || G.cur === 'stagger' || G.cur === 'death') {
      G.castHoldT = 0;
    } else if (G.castHoldT > 0) {
      G.castHoldT = Math.max(0, G.castHoldT - dt);
    }
    const wantCast = (G.cur !== 'attack' && G.cur !== 'slam' && G.cur !== 'hit' && G.cur !== 'stagger' && G.cur !== 'death') &&
      (H.burst === 'wind' || H.held === 'wind' || G.castHoldT > 0);
    if (wantCast) {
      G.castT = (G.castT || 0) + dt;
      G.castW = Math.min(1, (G.castW || 0) + dt * 6.5);
    } else {
      G.castW = Math.max(0, (G.castW || 0) - dt * 5.5);
    }
    if (G.castW > 0.001) applyCastOverlay(G.castRig, G.castT, G.castW);
  }
  if (G.cur === 'attack' || G.cur === 'slam') {
    G.atkElapsed = (G.atkElapsed || 0) + dt;
    const hitT = G.cur === 'slam' ? 0.50 : (G.species === 'stone' ? 0.58 : 0.44);
    if (!G.impactFired && G.atkElapsed >= hitT) {
      G.impactFired = true;
      if (typeof window !== 'undefined' && window.__simanOnWeaponImpact) {
        const wp = _impactWp;
        G.root.getWorldPosition(wp);
        window.__simanOnWeaponImpact(G.species, G.cur, wp.x, wp.z);
      }
    }
  }
  if (isBoss && (G.phase || 1) >= 2) {
    G.phaseT = (G.phaseT || 0) + dt * ((G.phase || 1) >= 3 ? 6.5 : 4.2);
    const pulse = 0.5 + 0.5 * Math.sin(G.phaseT);
    const glowHex = (G.phase || 1) >= 3 ? 0xffaa38 : 0xff3b24;
    (G.weaponMeshes || []).forEach(function (wm) {
      const m = wm.material;
      if (m && m.emissive) {
        m.emissive.setHex(G.phaseAuraHex || glowHex);
        m.emissiveIntensity = ((G.phase || 1) >= 3 ? 0.55 : 0.32) + pulse * 0.42;
      }
    });
  }
  /* v631 B9: 90초 광폭화 — 진홍 발광 강화 (무기 + 몸체 은은한 진홍 맥동) */
  const enr = isBoss ? (H.enrageStacks || G.enrageStacks || 0) : 0;
  if (enr > 0) {
    G._enrT = (G._enrT || 0) + dt * 7.0;
    const ep = 0.5 + 0.5 * Math.sin(G._enrT);
    const boost = Math.min(3, enr);
    (G.weaponMeshes || []).forEach(function (wm) {
      const m = wm.material;
      if (m && m.emissive) {
        m.emissive.setHex(0xff2030);
        m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 0.55 + 0.18 * boost + ep * 0.35);
      }
    });
    (G.bodyMeshes || []).forEach(function (bm) {
      const m = bm.material;
      if (m && m.emissive) {
        if (!m.userData._enrBase) m.userData._enrBase = { hex: m.emissive.getHex(), int: m.emissiveIntensity };
        m.emissive.setHex(0xb0101c);
        m.emissiveIntensity = Math.max(m.userData._enrBase.int || 0, 0.18 + 0.08 * boost + ep * 0.16);
      }
    });
  }
  if (G.weaponFx) tickWeaponFx3D(G.weaponFx, dt);
  if (G.trail) {
    const swinging = (G.lockT > 0.04 && (G.cur === 'attack' || G.cur === 'slam')) || !!(soul && soul.phase === 'strike');
    updateWeaponTrail(G.trail, dt, swinging);
  }
  if (G.rig) {
    let st = 'idle';
    if (G.cur === 'attack') st = 'attack';
    else if (G.cur === 'hit' || G.cur === 'stagger') st = 'hit';
    else if (G.cur === 'cast') st = 'cast';
    else if (G.cur === 'death') st = 'death';
    else if (G.cur === 'walk' || H.base === 'walk' || H.burst === 'charge') st = 'walk';
    tickPose(G.rig, dt, st, H.speed || 0);
  }
}

export function triggerMonsterDeathGlb(G) {
  if (!G || !G.actions || !G.actions.death) return false;
  if (G.cur !== 'death') once(G, 'death', 0, 1.35);
  return true;
}

export function setBossPhaseGlb(G, phase, auraHex) {
  if (!G) return;
  G.phase = Math.max(1, phase | 0);
  if (auraHex != null) G.phaseAuraHex = auraHex;
  if (G.actions && G.actions.cast) once(G, 'cast', 0, 0.85); /* v644: 페이즈 전환 포효 — Cast 0.85배 */
  else if (G.castRig) { G.castT = 0; G.castHoldT = 1.05; }
  if (G.trail) {
    const tCol = auraHex != null ? auraHex : (G.phase >= 3 ? 0xfff2a6 : 0xffd27a);
    const tTail = auraHex != null ? auraHex : (G.phase >= 3 ? 0xff2818 : 0xe83220);
    if (G.phase >= 2) setTrailStyle(G.trail, tCol, tTail);
    flashWeaponGlint(G.trail, tCol, 0.48);
  }
}

const ACT_RIMS = [
  null,
  { hex: 0x62d6ff, int: 0.16 }, /* 2막: 설산 서리빛 */
  { hex: 0xff5a36, int: 0.22 }, /* 3막: 홍련 불씨 */
  { hex: 0xffcf54, int: 0.24 }  /* 4막: 금월 황금 림 */
];
export function applyMonsterActThemeGlb(G, actIdx) {
  if (!G) return;
  /* 2·3·4막 전용 보스 모델(boss_act2/3/4)은 이미 고유 2048px 텍스처를 가지므로 과도한 틴트를 생략 */
  if (G.species === 'boss_act2' || G.species === 'boss_act3' || G.species === 'boss_act4') return;
  const prof = ACT_RIMS[Math.max(0, Math.min(3, actIdx | 0))];
  if (!prof) return;
  const c = new THREE.Color(prof.hex);
  (G.bodyMeshes || []).forEach(function (mesh) {
    const m = mesh.material;
    if (m && m.color) m.color.lerp(c, 0.04);
  });
}
export function triggerBossIntroRoarGlb(G) {
  if (!G) return;
  if (G.actions && G.actions.cast) once(G, 'cast', 0, 1.08);
  else if (G.castRig) { G.castT = 0; G.castHoldT = 1.15; }
  if (G.trail) flashWeaponGlint(G.trail, 0xffd27a, 0.55);
}

export function disposeMonsterGlb(G) {
  if (!G) return;
  if (G.trail) {
    disposeWeaponTrail(G.trail);
    G.trail = null;
  }
  if (G.mixer && G.root) {
    G.mixer.stopAllAction();
    G.mixer.uncacheRoot(G.root);
  }
  if (G.weaponMeshes) {
    for (let i = 0; i < G.weaponMeshes.length; i++) {
      const m = G.weaponMeshes[i];
      if (m) {
        m.onBeforeRender = null;
        if (m.material && !(m.material.userData && m.material.userData._sharedOutlineMat) && m.material.dispose) m.material.dispose();
      }
    }
    G.weaponMeshes.length = 0;
  }
  G.weaponFx = null;
  /* v636: 클론된 스킨드 메시의 스켈레톤 boneTexture(GPU)를 해제하지 않아 전투 반복마다 텍스처가 누적되던 누수 수정 */
  if (G.root && G.root.traverse) {
    const disposedSkeletons = new Set();
    G.root.traverse(function (o) {
      if (o && o.isSkinnedMesh && o.skeleton && !disposedSkeletons.has(o.skeleton)) {
        disposedSkeletons.add(o.skeleton);
        if (o.skeleton.dispose) { try { o.skeleton.dispose(); } catch (e) { /* non-fatal dispose */ } }
      }
    });
  }
  if (G.bodyMeshes) {
    for (let i = 0; i < G.bodyMeshes.length; i++) {
      const m = G.bodyMeshes[i];
      if (m) {
        m.onBeforeRender = null;
        if (m.material && !(m.material.userData && m.material.userData._sharedOutlineMat) && m.material.dispose) m.material.dispose();
      }
    }
    G.bodyMeshes.length = 0;
  }
}

/* v280: 모바일 장시간 다막 플레이 VRAM 보호 — 현재 막 외 미사용 몬스터 GLB 소스 LRU 해제 */
export function evictUnusedMonsterGlbs(keepList, maxKeep) {
  const keep = new Set(Array.isArray(keepList) ? keepList : []);
  const cap = Math.max(4, (maxKeep | 0) || 8);
  const loaded = Object.keys(sources).filter(function (k) { return !!sources[k]; });
  if (loaded.length <= cap) return 0;
  const victims = loaded
    .filter(function (k) { return !keep.has(k); })
    .sort(function (a, b) { return (lastUsed[a] || 0) - (lastUsed[b] || 0); });
  let evicted = 0;
  while (loaded.length - evicted > cap && victims.length) {
    const sp = victims.shift();
    const gltf = sources[sp];
    delete sources[sp];
    delete pendings[sp];
    delete boundsCache[sp];
    delete lastUsed[sp];
    if (gltf && gltf.scene) {
      try {
        gltf.scene.traverse(function (o) {
          if (o.geometry && o.geometry.dispose) o.geometry.dispose();
          if (o.material) {
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            for (let i = 0; i < ms.length; i++) {
              const m = ms[i];
              if (!m) continue;
              ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap'].forEach(function (tk) {
                if (m[tk] && m[tk].dispose) m[tk].dispose();
              });
              if (m.dispose) m.dispose();
            }
          }
        });
      } catch (e) { /* non-fatal fallback */ }
    }
    evicted++;
  }
  return evicted;
}
