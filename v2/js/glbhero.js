/* v2/js/glbhero.js — v0.83 시안 B(하데스풍 주홍 먹선 검객) 3D GLB 로더·3연타 검술 콤보·회피·피격 상태 머신 */
import * as THREE from 'three';
import { createSoftGlowSprite } from './modules/softGlow.js?v=v713';
import { PBR_MAP_TABLE, bindPbrMapsToMaterial } from './pbrMaps.js?v=v713';
import { applyForgedMetal } from './modules/metalStudioEnv.js';
import { makeRig, tickPose } from './glbpose.js?v=v713';
import { isExternalAnimGlb, mapGlbActions } from './glbAnimMap.js?v=v713';
import { createWeaponTrail, setTrailStyle, flashWeaponGlint, updateWeaponTrail } from './weaponTrail.js?v=v713';
import { attachHeroGreatDao3D, preloadWeaponGlb } from './weapons3d.js?v=v713';
import { startHeroCinematicMotion, cancelHeroCinematicMotion, stepHeroCinematicMotion, applyHeroCinematicBones } from './modules/heroCinematicMotion.js?v=v713';
import { COMBAT_ANIM_LIMITS, stepBoneSpring, evalHeroActionTimeScale, currentActionWeight, fadeOutOtherActions, fadeInAction } from './modules/soulslikeMotionAuto.js?v=v713';
import { HERO_TAE_MOVES, sampleHeroTaeState, buildHeroUpperBodyClips, triggerHeroUpperBodyClip, applyHeroUpperBodyOverlay, evalHeroLocomotion4Way, applyHeroLocomotion4WayBones } from './modules/heroCombatTae.js?v=v713';

const URL_GLB = new URL('../assets/models/hero.glb?v=v713', import.meta.url).href;
const _tmpHeroGlowCol = new THREE.Color();
let pending = null;
let source = null;
let cloneSkinned = null;
let enabled = true;
let showOutline = true;
try {
  const q = new URLSearchParams(location.search);
  if (q.get('hero') === 'proc' || q.get('hero') === '0') enabled = false;
  if (q.get('outline') === '1') showOutline = true;
} catch (e) { /* non-fatal fallback */ }

export function heroGlbEnabled() { return enabled; }
export function heroGlbReady() { return !!source; }

export function preloadHeroGlb() {
  if (!enabled) return null;
  if (source) return Promise.resolve(source);
  if (pending) return pending;
  pending = Promise.all([
    import('../vendor/addons/loaders/GLTFLoader.js'),
    import('../vendor/addons/utils/SkeletonUtils.js'),
    import('../vendor/addons/libs/meshopt_decoder.module.js')
  ]).then(function (m) {
    cloneSkinned = m[1].clone;
    const loader = new m[0].GLTFLoader();
    if (m[2] && m[2].MeshoptDecoder) loader.setMeshoptDecoder(m[2].MeshoptDecoder);
    return Promise.all([
      loader.loadAsync(URL_GLB),
      preloadWeaponGlb('hero_jade_dao')
    ]).then(function (res) {
      source = res[0];
      return res[0];
    });
  }).catch(function (e) {
    console.warn('[심안] hero.glb?v=v713', e);
    pending = null;
    return null;
  });
  return pending;
}

export function makeHeroGlb(height, opts) {
  if (!source || !cloneSkinned) return null;
  const isPreview = !!(opts && opts.preview);
  const scene = cloneSkinned(source.scene);
  const bodyMeshes = [];
  const outlineMeshes = [];
  const swordMeshes = [];
  const allMeshes = [];
  let tris = 0;

  scene.traverse(function (o) {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    const isOutline = /outline/i.test(o.name);
    const isSword = /sword/i.test(o.name);
    const isHead = /head/i.test(o.name);

    if (isOutline) {
      o.material = new THREE.MeshBasicMaterial({
        color: 0x050709,
        side: THREE.FrontSide,
        depthWrite: true
      });
      o.material.userData.baseOutlineColor = o.material.color.clone();
      o.visible = showOutline;
      outlineMeshes.push(o);
    } else {
      const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
      let mat = srcMat ? srcMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff });
      if (isSword) {
        const isEmberCore = /ember|core/i.test(o.name) || (srcMat && /(ember|jade)core/i.test(srcMat.name || ''));
        if (isEmberCore) {
          const isJadeCore = srcMat && /jade/i.test(srcMat.name || '');
          /* 장도 중앙 발광 균열 코어 (비취 백옥 / 홍련 백홍) */
          mat.metalness = 0.0;
          mat.roughness = 0.14;
          mat.color.setHex(isJadeCore ? 0xeafff8 : 0xfff0f4);
          mat.emissive = new THREE.Color(isJadeCore ? 0x4ef5c8 : 0xff4264);
          mat.emissiveIntensity = 1.40;
        } else {
          /* v1.00 3d-metal-material: 진성 도체 강철 F0 + PMREM HDR 반사 자동 바인딩 */
          const isJadeBlade = srcMat && /jade/i.test(srcMat.name || '');
          const isCrimsonBlade = srcMat && /crimson/i.test(srcMat.name || '');
          mat.metalness = (isJadeBlade || isCrimsonBlade) ? 0.78 : 1.0;
          mat.roughness = 0.24;
          if (!isJadeBlade && !isCrimsonBlade) mat.color.setRGB(0.56, 0.57, 0.58, THREE.LinearSRGBColorSpace);
          mat.emissive = new THREE.Color(isJadeBlade ? 0x187864 : (isCrimsonBlade ? 0x7c1424 : 0x2c4858));
          mat.emissiveIntensity = (isJadeBlade || isCrimsonBlade) ? 0.68 : 0.56;
          o.onBeforeRender = function (r) {
            if (!mat.envMap && r) applyForgedMetal(mat, r, { roughness: 0.24, envMapIntensity: 0.92 });
          };
        }
        o.castShadow = true;
        swordMeshes.push(o);
      } else {
        /* Phase 1 PBR 리빌드: 5-슬롯 분리 머티리얼(M_Skin / M_Hair_Blindfold / M_Cloth / M_Leather / M_Metal) */
        const rawMatName = (srcMat && srcMat.name) ? srcMat.name : '';
        const slotKey = /^M_(Skin|Hair_Blindfold|Cloth|Leather|Metal)$/.test(rawMatName) ? rawMatName : (isHead ? 'M_Skin' : 'M_Cloth');
        const isSkinSlot = slotKey === 'M_Skin';
        const isHairSlot = slotKey === 'M_Hair_Blindfold';
        const isClothSlot = slotKey === 'M_Cloth';
        const isLeatherSlot = slotKey === 'M_Leather';
        const isMetalSlot = slotKey === 'M_Metal';
        const slotPbr = (PBR_MAP_TABLE.heroSlots && PBR_MAP_TABLE.heroSlots[slotKey]) || PBR_MAP_TABLE.hero;

        let targetMat = null;
        if (isClothSlot) {
          const phys = new THREE.MeshPhysicalMaterial({
            name: slotKey,
            color: 0xffffff,
            map: mat.map || null,
            normalMap: mat.normalMap || null,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughnessMap: mat.roughnessMap || null,
            roughness: 0.86,
            metalness: 0.0,
            sheen: 0.30,
            sheenRoughness: 0.72,
            sheenColor: new THREE.Color(0x9ca4b0),
            envMapIntensity: 0.58,
            side: THREE.DoubleSide
          });
          phys.userData.isCloakBody = true;
          targetMat = phys;
        } else {
          const std = new THREE.MeshStandardMaterial({
            name: slotKey,
            color: 0xffffff,
            map: mat.map || null,
            normalMap: mat.normalMap || null,
            normalScale: new THREE.Vector2(slotPbr.normalScale || 0.55, slotPbr.normalScale || 0.55),
            roughnessMap: mat.roughnessMap || null,
            roughness: isMetalSlot ? 0.32 : (isHairSlot ? 0.44 : (isSkinSlot ? 0.52 : 0.58)),
            metalness: isMetalSlot ? 0.95 : (isLeatherSlot ? 0.05 : 0.0),
            envMapIntensity: isMetalSlot ? 1.45 : (isLeatherSlot ? 0.88 : (isHairSlot ? 0.72 : 0.58)),
            side: isHairSlot ? THREE.DoubleSide : THREE.FrontSide
          });
          std.userData.isCloakBody = false;
          targetMat = std;
        }
        if (targetMat.map) {
          targetMat.map.anisotropy = 4;
          targetMat.map.minFilter = THREE.LinearMipmapLinearFilter;
          targetMat.map.magFilter = THREE.LinearFilter;
        }
        targetMat.userData.heroSlot = slotKey;
        if (targetMat.userData.baseMap === undefined) targetMat.userData.baseMap = targetMat.map || null;
        targetMat.emissive = new THREE.Color(0x000000);
        targetMat.emissiveIntensity = 0.0;
        bindPbrMapsToMaterial(targetMat, slotPbr);
        mat.dispose();
        mat = targetMat;
        mat.userData.uCloakTint = { value: new THREE.Color(0xffffff) };
        mat.userData.uCloakMix = { value: 0.0 };
        mat.userData.uRimAmt = { value: isPreview ? 0.0 : 0.11 };
        mat.userData.uRimColor = { value: new THREE.Color(0.78, 0.84, 0.92) };
        mat.userData.baseRimAmt = isPreview ? 0.0 : 0.11;
        mat.userData.baseRimColor = new THREE.Color(0.78, 0.84, 0.92);
        mat.userData.uSwayTime = { value: 0.0 };
        mat.userData.uDashBoost = { value: 0.0 };
        const needsSway = isClothSlot || isHairSlot;
        mat.customProgramCacheKey = function () { return 'hero-pbr-clean-v592-' + slotKey + (needsSway ? '-sway' : ''); };

        if (needsSway) {
          const geom = o.geometry;
          if (geom && geom.attributes && geom.attributes.position && !geom.attributes.aSwayMask) {
            const posAttr = geom.attributes.position;
            const siAttr = geom.attributes.skinIndex;
            const swAttr = geom.attributes.skinWeight;
            const armBoneIdx = new Set();
            if (o.isSkinnedMesh && o.skeleton && o.skeleton.bones) {
              o.skeleton.bones.forEach(function (bn, bi) {
                const bName = bn && bn.name ? bn.name : '';
                if (/arm|hand|thumb|index|shoulder/i.test(bName)) armBoneIdx.add(bi);
              });
            }
            geom.computeBoundingBox();
            const bb = geom.boundingBox;
            const minY = bb ? bb.min.y : 0;
            const spanY = Math.max(1e-4, bb ? (bb.max.y - bb.min.y) : 1);
            const midX = bb ? (bb.min.x + bb.max.x) * 0.5 : 0;
            const midZ = bb ? (bb.min.z + bb.max.z) * 0.5 : 0;
            const spanX = Math.max(1e-4, bb ? (bb.max.x - bb.min.x) : 1);
            const spanZ = Math.max(1e-4, bb ? (bb.max.z - bb.min.z) : 1);
            const swayArr = new Float32Array(posAttr.count);
            for (let vi = 0; vi < posAttr.count; vi++) {
              const px = posAttr.getX(vi), py = posAttr.getY(vi), pz = posAttr.getZ(vi);
              const normY = (py - minY) / spanY;
              const dx = px - midX, dz = pz - midZ;
              const radN = Math.hypot(dx / (spanX * 0.5), dz / (spanZ * 0.5));
              let armW = 0;
              if (siAttr && swAttr) {
                for (let k = 0; k < 4; k++) {
                  const bi = siAttr.getComponent(vi, k);
                  const bw = swAttr.getComponent(vi, k);
                  if (armBoneIdx.has(bi)) armW += bw;
                }
              }
              let m = 0;
              if (isClothSlot && normY > 0.02 && normY < 0.34) {
                const hem = Math.sin(((normY - 0.04) / 0.40) * Math.PI);
                m = Math.max(m, hem * Math.min(1, radN * 0.9) * 0.55);
              }
              if (isHairSlot && dz < -spanZ * 0.16 && radN > 0.28) {
                const ribFade = Math.max(0, Math.min(1, (-dz / spanZ - 0.06) / 0.20));
                m = Math.max(m, ribFade * 0.65);
              }
              if (armW > 0.12) m *= Math.max(0, 1.0 - armW * 2.5);
              swayArr[vi] = Math.max(0, Math.min(1, m));
            }
            geom.setAttribute('aSwayMask', new THREE.BufferAttribute(swayArr, 1));
          }
        }

        mat.onBeforeCompile = function (shader) {
          shader.uniforms.uCloakTint = mat.userData.uCloakTint;
          shader.uniforms.uCloakMix = mat.userData.uCloakMix;
          shader.uniforms.uRimAmt = mat.userData.uRimAmt;
          shader.uniforms.uRimColor = mat.userData.uRimColor;
          if (needsSway) {
            shader.uniforms.uSwayTime = mat.userData.uSwayTime;
            shader.uniforms.uDashBoost = mat.userData.uDashBoost;
            shader.vertexShader = "attribute float aSwayMask;\nuniform float uSwayTime;\nuniform float uDashBoost;\n" + shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\nif (aSwayMask > 0.001) {\n  float swayAmp = (0.016 + uDashBoost * 0.038) * aSwayMask;\n  float swayPh = uSwayTime * (2.2 + uDashBoost * 3.2) + position.y * 5.0 + position.x * 3.1;\n  transformed.x += sin(swayPh) * swayAmp;\n  transformed.z += (cos(swayPh * 0.85) * 0.72 - uDashBoost * 0.58) * swayAmp;\n}"
            );
          }
          shader.fragmentShader = "uniform vec3 uCloakTint;\nuniform float uCloakMix;\nuniform float uRimAmt;\nuniform vec3 uRimColor;\n" + shader.fragmentShader;
          if (isClothSlot) {
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <map_fragment>",
              "#include <map_fragment>\n" +
              "if (uCloakMix > 0.001) {\n" +
              "  float cLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n" +
              "  float fold = clamp(0.28 + pow(max(cLum, 0.002), 0.42) * 1.15, 0.24, 1.32);\n" +
              "  diffuseColor.rgb = mix(diffuseColor.rgb, uCloakTint * fold, uCloakMix);\n" +
              "}"
            );
          }
          if (isSkinSlot) {
            /* 약한 서브서피스 산란 근사: 피부 음영이 회색 점토로 죽지 않게 따뜻한 혈색 보정 */
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\n" +
              "float sssRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.8);\n" +
              "totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.06, 0.04) * (0.35 + sssRim * 0.65);\n" +
              "if (uRimAmt > 0.12) {\n" +
              "  float hRimF = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 3.4);\n" +
              "  totalEmissiveRadiance += uRimColor * hRimF * (uRimAmt - 0.11);\n" +
              "}"
            );
          } else {
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\n" +
              "if (uRimAmt > 0.001) {\n" +
              "  float hRimPow = uRimAmt > 0.12 ? 3.4 : 4.0;\n" +
              "  float hRimF = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), hRimPow);\n" +
              "  totalEmissiveRadiance += uRimColor * hRimF * uRimAmt;\n" +
              "}"
            );
          }
        };
        o.castShadow = true;
        bodyMeshes.push(o);
      }
      mat.userData.baseColor = mat.color ? mat.color.clone() : new THREE.Color(0xffffff);
      mat.userData.baseEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000);
      mat.userData.baseEmissiveInt = mat.emissiveIntensity != null ? mat.emissiveIntensity : 0.46;
      o.material = mat;
    }
    allMeshes.push(o);
  });

  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  if (bodyMeshes.length) {
    for (let bi = 0; bi < bodyMeshes.length; bi++) box.expandByObject(bodyMeshes[bi]);
  } else {
    box.setFromObject(scene);
  }
  const size = box.getSize(new THREE.Vector3());
  const fit = new THREE.Group();
  const k = (height || 2.45) / Math.max(1e-4, size.y);
  scene.scale.setScalar(k);
  scene.position.set(
    -(box.min.x + box.max.x) * 0.5 * k,
    -box.min.y * k,
    -(box.min.z + box.max.z) * 0.5 * k
  );
  fit.add(scene);

  const externalAnim = isExternalAnimGlb(scene, source.animations);
  const rig = externalAnim ? null : makeRig(scene);
  if (rig) rig.species = 'hero';

  /* v1.84 2D 일러스트 Hunyuan3D 조형·텍스처 비취 대도 GLB 장착 */
  const heroDao = attachHeroGreatDao3D(scene, swordMeshes, allMeshes);

  const mixer = new THREE.AnimationMixer(scene);
  const actions = mapGlbActions(mixer, source.animations, 'hero');
  const upperActions = buildHeroUpperBodyClips(THREE, mixer, actions);
  if (actions.idle) {
    actions.idle.play();
    actions.idle.setEffectiveWeight(1);
  }

  const SOCKET_NAMES = ['hand_r', 'shoulder_l', 'shoulder_r', 'back_cloak', 'waist_center', 'chest_emblem'];
  const sockets = {};
  scene.traverse(function (o) {
    if (o && o.name && SOCKET_NAMES.indexOf(o.name) !== -1) sockets[o.name] = o;
  });
  const handR = sockets.hand_r || null;
  const trailAnchor = heroDao ? heroDao.group : handR;
  const trail = trailAnchor ? createWeaponTrail(fit, trailAnchor, {
    baseLocal: heroDao ? heroDao.baseLocal : new THREE.Vector3(0, 0.12, 0.0),
    tipLocal: heroDao ? heroDao.tipLocal : new THREE.Vector3(0, 1.05, 0.0),
    color: 0xffffff,
    tailColor: 0x2e6fa8,
    glintScale: 1.05
  }) : null;
  const bladeGlowSprites = [];
  if (trailAnchor) {
    const bLoc = heroDao ? heroDao.baseLocal : new THREE.Vector3(0, 0.12, 0.0);
    const tLoc = heroDao ? heroDao.tipLocal : new THREE.Vector3(0, 1.05, 0.0);
    const fracs = [0.40, 0.62, 0.82];
    const opacities = [0.24, 0.20, 0.16];
    const scales = [0.44, 0.38, 0.32];
    for (let bi = 0; bi < fracs.length; bi++) {
      const sp = createSoftGlowSprite(0x5ae0b8, opacities[bi], scales[bi], 6);
      sp.name = 'hero-blade-glow-' + bi;
      sp.position.lerpVectors(bLoc, tLoc, fracs[bi]);
      trailAnchor.add(sp);
      bladeGlowSprites.push({ sprite: sp, baseOpacity: opacities[bi], baseScale: scales[bi], phase: bi * 1.9 });
    }
  }

  return {
    fit: fit,
    scene: scene,
    trail: trail,
    mixer: mixer,
    actions: actions,
    upperActions: upperActions,
    heroDao: heroDao,
    _taeState: null,
    _loco4: null,
    rig: rig,
    bodyMeshes: bodyMeshes,
    sockets: sockets,
    outlineMeshes: outlineMeshes,
    swordMeshes: swordMeshes,
    allMeshes: allMeshes,
    cur: 'idle',
    prevBurst: null,
    prevDash: false,
    comboIdx: 0,
    comboTimer: 0,
    lastComboStep: 1,
    lockT: 0,
    tris: Math.round(tris),
    cloakTint: new THREE.Color(0xffffff),
    cloakEmissive: new THREE.Color(0x000000),
    cloakMix: 0,
    trailCoreHex: null,
    trailHotHex: null,
    swordGlowHex: null,
    bladeGlowSprites: bladeGlowSprites,
    _swayT: 0,
    _dashBoost: 0
  };
}

function playOnly(G, name, fade, timeScale) {
  const to = G.actions[name];
  if (!to) return false;
  const prevW = currentActionWeight(to);
  fadeOutOtherActions(G.actions, to, fade);
  to.reset();
  to.setEffectiveTimeScale(timeScale || 1);
  fadeInAction(to, fade, prevW);
  G.cur = name;
  return true;
}


function playHeroCineClip(G, clip, dur, maxTsOverride) {
  const act = G.actions[clip];
  if (!act) return false;
  const clipDur = act.getClip().duration || dur;
  const maxTs = (maxTsOverride && maxTsOverride > 0) ? maxTsOverride : ((clip === 'block' || clip === 'dodge') ? 3.4 : 2.2);
  const ts = Math.min(maxTs, Math.max(1, clipDur / Math.max(0.05, dur)));
  playOnly(G, clip, 0.05, ts);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  G._heroCineClip = clip;
  G.lockT = Math.max(G.lockT || 0, clipDur / ts);
  return true;
}

function stopHeroCineClip(G) {
  if (G._heroCineClip) G._heroCineClip = null;
  cancelHeroCinematicMotion(G);
  G.lockT = 0;
}

export function triggerHeroGlbBurst(G, name, shape, sync) {
  if (!G) return;
  if ((name === 'block' || (name === 'hit' && (!shape || shape === 'hit'))) && G.cur === 'walk' && G.upperActions && G.upperActions[name]) {
    triggerHeroUpperBodyClip(G, name, name === 'block' ? 2.4 : 1.4);
    if (name === 'block' && G.trail) flashWeaponGlint(G.trail, 0xfff0a8, 0.24);
    if (name === 'hit') G.prevBurst = name;
    if (HERO_TAE_MOVES[name]) G._taeState = sampleHeroTaeState(name, 0, G._taeState);
    return;
  }
  if (G._upperLayer && G._upperLayer.active && G.upperActions && G.upperActions[G._upperLayer.key]) {
    const _ua = G.upperActions[G._upperLayer.key];
    if (_ua && _ua.fadeOut) _ua.fadeOut(0.06);
    G._upperLayer.active = false;
    G._upperLayer.fading = false;
  }
  stopHeroCineClip(G);
  let clipKey = name;
  let ts = 1.25;
  if (name === 'slash') {
    const seq = ['slash', 'slash2', 'slash3'].filter(function (k) { return !!G.actions[k]; });
    if (!seq.length) return;
    const groundedSeq = ['slash', 'slash2', 'slash3'].filter(function (k) { return !!G.actions[k]; });
    const pickSeq = groundedSeq.length ? groundedSeq : seq;
    if (sync && sync.clipKey && G.actions[sync.clipKey]) {
      clipKey = sync.clipKey;
      ts = clipKey === 'slash3' ? 1.75 : (clipKey === 'slash2' ? 1.90 : 1.65);
      G.lastComboStep = clipKey === 'slash3' ? 3 : (clipKey === 'slash2' ? 2 : 1);
    } else if (shape === 'hline' && G.actions.slash) {
      clipKey = 'slash'; ts = 1.55; G.lastComboStep = 1;
    } else if (shape === 'vline' || shape === 'bolt' || shape === 'free') {
      const gIdx = (G.comboTimer > 0) ? (G.comboIdx % pickSeq.length) : 0;
      clipKey = pickSeq[gIdx];
      ts = clipKey === 'slash3' ? 1.75 : (clipKey === 'slash2' ? 1.95 : 1.65);
      G.lastComboStep = clipKey === 'slash3' ? 3 : (clipKey === 'slash2' ? 2 : 1);
    } else {
      const idx = (G.comboTimer > 0) ? (G.comboIdx % pickSeq.length) : 0;
      clipKey = pickSeq[idx];
      G.lastComboStep = idx + 1;
      ts = clipKey === 'slash3' ? 1.75 : (clipKey === 'slash2' ? 1.85 : 1.55);
    }
    G.comboIdx = (G.comboIdx + 1) % seq.length;
    G.comboTimer = 1.15;
    if (G.trail) {
      if (G.trailCoreHex != null && G.trailHotHex != null) {
        if (clipKey === 'slash3') setTrailStyle(G.trail, 0xfff4c8, G.trailCoreHex);
        else setTrailStyle(G.trail, G.trailHotHex, G.trailCoreHex);
      } else if (shape === 'vee') {
        setTrailStyle(G.trail, 0xffe8ff, 0xc07eff);
      } else if (shape === 'vline') {
        setTrailStyle(G.trail, 0xffe4b8, 0xff5a42);
      } else if (shape === 'bolt') {
        setTrailStyle(G.trail, 0xfffbe0, 0xffd25a);
      } else if (shape === 'hline') {
        setTrailStyle(G.trail, 0xd8fff4, 0x48e0b8);
      } else {
        if (clipKey === 'slash3') setTrailStyle(G.trail, 0xfff8e8, 0x6fbfff);
        else if (clipKey === 'slash2') setTrailStyle(G.trail, 0xffffff, 0xb8e4ff);
        else setTrailStyle(G.trail, 0xffffff, 0x9fd8ff);
      }
    }
  } else if (name === 'dodge') {
    if (!G.actions.dodge) return;
    ts = 1.95;
  } else if (name === 'block') {
    if (!G.actions.block) return;
    ts = 2.65;
    if (G.trail) flashWeaponGlint(G.trail, 0xfff0a8, 0.24);
  } else if (name === 'hit') {
    clipKey = (shape && G.actions[shape]) ? shape : 'hit';
    if (!G.actions[clipKey]) return;
    ts = (clipKey === 'hitFront' || clipKey === 'hitLeft' || clipKey === 'hitRight') ? 1.65 : 1.35;
  } else if (!G.actions[name]) {
    return;
  }
  playOnly(G, clipKey, sync ? 0.025 : 0.04, ts);
  const rawDur = G.actions[clipKey].getClip().duration || 0.55;
  if (sync && sync.startTimeOffset > 0) {
    G.actions[clipKey].time = Math.min(rawDur * 0.35, sync.startTimeOffset);
  }
  const dur = rawDur / ts;
  G.lockT = name === 'block' ? (dur + 0.02) : Math.max(0.20, dur - 0.04);
  if (name === 'hit') G.lockT = Math.max(0.24, Math.min(0.62, G.lockT));
  if (HERO_TAE_MOVES[clipKey]) G._taeState = sampleHeroTaeState(clipKey, 0, G._taeState);
  if (name === 'slash' || name === 'hit') G.prevBurst = name;
}

export function tickHeroGlb(G, H, dt) {
  if (!G) return;
  G.lockT = Math.max(0, (G.lockT || 0) - dt);
  G.comboTimer = Math.max(0, (G.comboTimer || 0) - dt);

  const isDash = !!H.wasDash;
  const burstEdge = (H.burst === 'slash' && G.prevBurst !== 'slash') || (H.burst === 'hit' && G.prevBurst !== 'hit');
  const dashEdge = isDash && !G.prevDash;
  if ((burstEdge || dashEdge) && !H.heroCineReq) stopHeroCineClip(G);
  if (H.burst === 'slash' && G.prevBurst !== 'slash') {
    triggerHeroGlbBurst(G, 'slash');
  } else if (H.burst === 'hit' && G.prevBurst !== 'hit') {
    triggerHeroGlbBurst(G, 'hit');
  } else if (isDash && !G.prevDash && G.actions.dodge) {
    triggerHeroGlbBurst(G, 'dodge');
  }
  if (G.prevDash && !isDash && !(G._heroCine && G._heroCine.active)) {
    startHeroCinematicMotion(G, 'landBrake');
  }
  G.prevBurst = H.burst;
  G.prevDash = isDash;

  if (G._heroCineClip && G.cur === G._heroCineClip) {
    const cineAct = G.actions[G._heroCineClip];
    const cineDur = cineAct && cineAct.getClip ? cineAct.getClip().duration : 0;
    if (!cineAct || cineAct.time >= cineDur - 0.001) G._heroCineClip = null;
  } else if (G._heroCineClip && G.cur !== G._heroCineClip) {
    G._heroCineClip = null;
  }
  if (G.lockT <= 0 && !H.burst && !G._heroCineClip) {
    const want = H.base === 'walk' ? 'walk' : 'idle';
    if (want !== G.cur && G.actions[want]) {
      playOnly(G, want, 0.14, 1);
    }
  }
  const loco = evalHeroLocomotion4Way(H, dt, H.lockTarget, G._loco4);
  G._loco4 = loco;
  if (G.actions.walk) {
    if (G.cur === 'walk') {
      G.actions.walk.setEffectiveTimeScale(loco.walkTimeScale);
      if (loco.walkTimeScale < 0 && G.actions.walk.time <= 1e-4) {
        G.actions.walk.time = (G.actions.walk.getClip().duration || 1) - 1e-3;
      }
    } else if (G.actions.walk.getEffectiveTimeScale() < 0) {
      G.actions.walk.setEffectiveTimeScale(1);
    }
  }

  const _curAct = G.actions[G.cur];
  if (_curAct) {
    const _clip = _curAct.getClip && _curAct.getClip();
    const _dur = (_clip && _clip.duration > 0.05) ? _clip.duration : 0.55;
    const _normT = _curAct.time / _dur;
    if (G.cur === 'dodge' || G.cur === 'slash' || G.cur === 'slash2' || G.cur === 'slash3') {
      _curAct.setEffectiveTimeScale(evalHeroActionTimeScale(G.cur, _normT));
    }
    if (HERO_TAE_MOVES[G.cur]) G._taeState = sampleHeroTaeState(G.cur, _normT, G._taeState);
  }
  const sqY = Math.max(0.97, Math.min(1.03, 1 + (H.squash || 0) * 0.25));
  const sqXZ = 1 / Math.sqrt(sqY);
  G.fit.scale.set(sqXZ, sqY, sqXZ);
  const _tgtRoll = Math.max(-COMBAT_ANIM_LIMITS.spineRollMax, Math.min(COMBAT_ANIM_LIMITS.spineRollMax, -(H.yawRate || 0) * 0.045));
  const _leanSp = stepBoneSpring(G._heroLeanSp || (G._heroLeanSp = { x: 0, y: 0, z: 0 }), 0, 0, _tgtRoll, 12, dt);
  if (G.fit && G.fit.rotation && !(G._heroCine && G._heroCine.active)) G.fit.rotation.z = _leanSp.z;

  if (H.heroCineReq) {
    startHeroCinematicMotion(G, H.heroCineReq);
    const cineProf = G._heroCine;
    if (cineProf && cineProf.clip) playHeroCineClip(G, cineProf.clip, cineProf.dur, cineProf.maxTs);
  }
  const _hCine = stepHeroCinematicMotion(G, dt);
  G.mixer.update(dt);
  applyHeroCinematicBones(G);
  applyHeroLocomotion4WayBones(G, loco, dt);
  applyHeroUpperBodyOverlay(G, H, dt);
  tickHeroGlbSway(G, dt, isDash || H.burst === 'slash' || _hCine.cloakBoost > 0.15, _hCine.cloakBoost);
  G._wepFlowT = (G._wepFlowT || 0) + dt;
  const _wepMeshes = G.swordMeshes;
  if (_wepMeshes && _wepMeshes.length) {
    const _flowPulse = Math.max(G.lockT > 0.03 ? 1.38 : 0.92, _hCine.swordPulse || 0);
    for (let wi = 0; wi < _wepMeshes.length; wi++) {
      const wm = _wepMeshes[wi] && _wepMeshes[wi].material;
      if (!wm || !wm.userData) continue;
      if (wm.userData.uTime) wm.userData.uTime.value = G._wepFlowT;
      if (wm.userData.uFlowStrength) wm.userData.uFlowStrength.value = _flowPulse;
    }
  }
  if (G.trail) {
    const slashing = G.lockT > 0.03 && (G.cur === 'slash' || G.cur === 'slash2' || G.cur === 'slash3');
    updateWeaponTrail(G.trail, dt, slashing);
  }
  if (G.rig) {
    const st = H.burst === 'slash' ? 'attack'
      : (H.burst === 'hit' ? 'hit' : (H.base === 'walk' ? 'walk' : 'idle'));
    tickPose(G.rig, dt, st, H.speed || 0);
  }
}

export function tickHeroGlbSway(G, dt, dashActive, extraBoost) {
  if (!G) return;
  const d = Math.min(0.05, Math.max(0.001, dt || 0.016));
  G._swayT = (G._swayT || 0) + d;
  const targetBoost = Math.max(dashActive ? 1.0 : 0.0, extraBoost || 0);
  const curBoost = G._dashBoost || 0;
  G._dashBoost = curBoost + (targetBoost - curBoost) * Math.min(1, d * (dashActive ? 14.0 : 4.5));
  for (let i = 0; i < (G.bodyMeshes || []).length; i++) {
    const m = G.bodyMeshes[i] && G.bodyMeshes[i].material;
    if (!m || !m.userData) continue;
    if (m.userData.uSwayTime) m.userData.uSwayTime.value = G._swayT;
    if (m.userData.uDashBoost) m.userData.uDashBoost.value = G._dashBoost;
  }
  const bgs = G.bladeGlowSprites;
  if (bgs && bgs.length) {
    const pulse = 1.0 + 0.12 * Math.sin(G._swayT * 3.1) + G._dashBoost * 0.25;
    for (let bi = 0; bi < bgs.length; bi++) {
      const it = bgs[bi];
      const sc = it.baseScale * (1.0 + 0.06 * Math.sin(G._swayT * 2.6 + it.phase));
      it.sprite.scale.set(sc, sc, 1);
      it.sprite.material.opacity = Math.min(0.40, it.baseOpacity * pulse);
    }
  }
}

export function setHeroGlbOpacity(G, o) {
  if (!G) return;
  for (let i = 0; i < G.allMeshes.length; i++) {
    const m = G.allMeshes[i].material;
    if (!m) continue;
    const needT = o < 0.999;
    if (m.transparent !== needT) { m.transparent = needT; }
    m.opacity = o;
  }
}

export function setHeroGlbTint(G, r, g, b) {
  if (!G) return;
  for (let i = 0; i < G.bodyMeshes.length; i++) {
    const m = G.bodyMeshes[i].material;
    if (!m || !m.userData.baseColor) continue;
    const bc = m.userData.baseColor;
    m.color.setRGB(bc.r * r, bc.g * g, bc.b * b);
    if (m.userData.uCloakTint) m.userData.uCloakTint.value.copy(G.cloakTint);
    if (m.userData.uCloakMix) m.userData.uCloakMix.value = G.cloakMix || 0;
      /* v1.01 3d-cloth-material: 도포별 직물(무명/설산비단/진홍비단/금사비단) sheen 차별화 */
      if (m.isMeshPhysicalMaterial && m.userData.isCloakBody) {
        const cid = G.cloakId || 'ink';
        if (cid === 'gilded_eclipse') { m.roughness = 0.86; m.sheen = 0.18; m.sheenRoughness = 0.80; m.sheenColor.setHex(0xf0ca68); }
        else if (cid === 'crimson_guard') { m.roughness = 0.90; m.sheen = 0.12; m.sheenRoughness = 0.85; m.sheenColor.setHex(0xd86250); }
        else if (cid === 'snow_sage') { m.roughness = 0.88; m.sheen = 0.14; m.sheenRoughness = 0.84; m.sheenColor.setHex(0xc8ecfa); }
        else if (cid === 'celadon_sovereign') { m.roughness = 0.84; m.sheen = 0.18; m.sheenRoughness = 0.78; m.sheenColor.setHex(0x64e8cc); }
        else if (cid === 'obsidian_dragon') { m.roughness = 0.86; m.sheen = 0.16; m.sheenRoughness = 0.80; m.sheenColor.setHex(0xb878f0); }
        else if (cid === 'astral_ink_emperor') { m.roughness = 0.84; m.sheen = 0.20; m.sheenRoughness = 0.76; m.sheenColor.setHex(0xf2d678); }
        else { m.roughness = 0.96; m.sheen = 0.0; m.sheenRoughness = 0.92; m.sheenColor.setHex(0x827d72); }
      }
  }
}

export function applyHeroGlbCloak(G, prof, forgeLv) {
  if (!G) return;
  const p = prof || { id: 'ink', tint: 0xffffff, mix: 0 };
  const cloakId = p.id || 'ink';
  G.cloakTint.setHex(p.tint != null ? p.tint : 0xffffff);
  G.cloakEmissive.setHex(0x000000);
  G.cloakMix = cloakId === 'ink' ? 0.0 : (p.mix || 0);
  G.cloakId = cloakId;
  const flv = Math.max(0, Math.min(3, forgeLv | 0));
  for (let i = 0; i < G.bodyMeshes.length; i++) {
    const mesh = G.bodyMeshes[i];
    const m = mesh && mesh.material;
    if (!m) continue;
    m.emissiveIntensity = 0.0;
    const isCloakBody = m.userData.isCloakBody === true || (m.userData.isCloakBody !== false && !/head|sword/i.test(mesh.name || ''));
    if (!isCloakBody) continue;
    if (m.userData.baseMap === undefined) m.userData.baseMap = m.map || null;
    /* v638: 치장 도포 텍스처 제거 — 항상 hero.glb 기본 도포 맵 유지 */
    if (m.map !== m.userData.baseMap) {
      m.map = m.userData.baseMap;
      m.needsUpdate = true;
    }
  }
  for (let i = 0; i < G.swordMeshes.length; i++) {
    const m = G.swordMeshes[i].material;
    if (!m || !m.userData.baseEmissive) continue;
    m.emissive.copy(m.userData.baseEmissive);
    if (flv > 0) m.emissive.lerp(_tmpHeroGlowCol.setHex(p.rimCol || 0xffe4ad), flv * 0.16);
  }
  setHeroGlbTint(G, 1, 1, 1);
}

export function applyHeroGlbSwordTrail(G, swordHex, coreHex, hotHex) {
  if (!G) return;
  G.swordGlowHex = swordHex != null ? swordHex : null;
  G.trailCoreHex = coreHex != null ? coreHex : null;
  G.trailHotHex = hotHex != null ? hotHex : null;
  if (G.trail && coreHex != null && hotHex != null) setTrailStyle(G.trail, hotHex, coreHex);
  const bgs = G.bladeGlowSprites;
  if (bgs && bgs.length) {
    const colHex = swordHex != null ? swordHex : (coreHex != null ? coreHex : 0x5ae0b8);
    for (let bi = 0; bi < bgs.length; bi++) bgs[bi].sprite.material.color.setHex(colHex);
  }
  for (let i = 0; i < (G.swordMeshes || []).length; i++) {
    const m = G.swordMeshes[i].material;
    if (!m || !m.userData.baseEmissive) continue;
    const ud = m.userData;
    if (ud.uFlowCol) {
      m.emissive.copy(ud.baseEmissive);
      if (ud.baseEmissiveInt != null) m.emissiveIntensity = ud.baseEmissiveInt;
      ud.uFlowCol.value.copy(ud.baseFlowCol || ud.uFlowCol.value);
      if (swordHex != null) ud.uFlowCol.value.setHex(swordHex);
      continue;
    }
    m.emissive.copy(ud.baseEmissive);
    if (swordHex != null) {
      m.emissive.lerp(_tmpHeroGlowCol.setHex(swordHex), 0.52);
      m.emissiveIntensity = 1.24;
    } else if (ud.baseEmissiveInt != null) {
      m.emissiveIntensity = ud.baseEmissiveInt;
    }
  }
}

export function getHeroSocket(G, name) {
  if (!G || !name) return null;
  if (G.sockets && G.sockets[name]) return G.sockets[name];
  return G.scene ? G.scene.getObjectByName(name) : null;
}
