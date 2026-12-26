/* v2/js/glbhero.js — v0.83 시안 B(하데스풍 주홍 먹선 검객) 3D GLB 로더·3연타 검술 콤보·회피·피격 상태 머신 */
import * as THREE from 'three';
import { createSoftGlowSprite } from './modules/softGlow.js?v=v631';
import { PBR_MAP_TABLE, bindPbrMapsToMaterial } from './pbrMaps.js?v=v631';
import { applyForgedMetal } from './modules/metalStudioEnv.js';
import { makeRig, tickPose } from './glbpose.js?v=v631';
import { isExternalAnimGlb, mapGlbActions } from './glbAnimMap.js?v=v631';
import { createWeaponTrail, setTrailStyle, flashWeaponGlint, updateWeaponTrail } from './weaponTrail.js?v=v631';
import { attachHeroGreatDao3D, preloadWeaponGlb } from './weapons3d.js?v=v631';

const URL_GLB = new URL('../assets/models/hero.glb?v=v631', import.meta.url).href;
const CLOAK_TEX_URLS = {
  snow_sage: new URL('../assets/cloaks/hero_cloak_snow_sage.webp?v=v631', import.meta.url).href,
  crimson_guard: new URL('../assets/cloaks/hero_cloak_crimson_guard.webp?v=v631', import.meta.url).href,
  gilded_eclipse: new URL('../assets/cloaks/hero_cloak_gilded_eclipse.webp?v=v631', import.meta.url).href,
  celadon_sovereign: new URL('../assets/cloaks/hero_cloak_celadon_sovereign.webp?v=v631', import.meta.url).href,
  obsidian_dragon: new URL('../assets/cloaks/hero_cloak_obsidian_dragon.webp?v=v631', import.meta.url).href,
  astral_ink_emperor: new URL('../assets/cloaks/hero_cloak_astral_ink_emperor.webp?v=v631', import.meta.url).href
};
const cloakTexCache = new Map();
let cloakTexLoader = null;

function configureCloakTexture(tex, baseMap) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  if (baseMap) {
    tex.wrapS = baseMap.wrapS;
    tex.wrapT = baseMap.wrapT;
    tex.minFilter = baseMap.minFilter;
    tex.magFilter = baseMap.magFilter;
    tex.anisotropy = baseMap.anisotropy;
  } else {
    tex.anisotropy = 4;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
  }
  tex.needsUpdate = true;
}

function getCloakTextureEntry(cloakId) {
  const url = CLOAK_TEX_URLS[cloakId];
  if (!url) return null;
  let entry = cloakTexCache.get(cloakId);
  if (entry) return entry;
  entry = { tex: null, loaded: false, waiters: [] };
  cloakTexCache.set(cloakId, entry);
  if (!cloakTexLoader) cloakTexLoader = new THREE.TextureLoader();
  const tex = cloakTexLoader.load(
    url,
    function (loadedTex) {
      entry.tex = loadedTex;
      entry.loaded = true;
      const waiters = entry.waiters.splice(0);
      for (let i = 0; i < waiters.length; i++) waiters[i](loadedTex);
    },
    undefined,
    function () {
      entry.waiters.length = 0;
      cloakTexCache.delete(cloakId);
    }
  );
  if (tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    entry.tex = tex;
  }
  return entry;
}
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
    console.warn('[심안] hero.glb?v=v631', e);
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
        /* v1.01 3d-cloth-material: Hero_Body는 MeshPhysicalMaterial 직물 sheen(무명/비단 광택) 적용 */
        let targetMat = mat;
        if (!isHead) {
          const phys = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            map: mat.map || null,
            normalMap: mat.normalMap || null,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughnessMap: mat.roughnessMap || null,
            roughness: mat.roughnessMap ? 0.88 : 0.78,
            metalness: 0.0,
            sheen: 0.14,
            sheenRoughness: 0.68,
            sheenColor: new THREE.Color(0x9ca4b0)
          });
          if (phys.map) {
            phys.map.anisotropy = 4;
            phys.map.minFilter = THREE.LinearMipmapLinearFilter;
            phys.map.magFilter = THREE.LinearFilter;
          }
          if (phys.userData.baseMap === undefined) phys.userData.baseMap = phys.map || null;
          phys.userData.isCloakBody = true;
          bindPbrMapsToMaterial(phys, PBR_MAP_TABLE.hero);
          phys.emissive = new THREE.Color(0x000000);
          phys.emissiveIntensity = 0.0;
          phys.customProgramCacheKey = function () { return 'hero-ink-rim-v590'; };
          mat.dispose();
          targetMat = phys;
        } else {
          targetMat.roughness = targetMat.roughnessMap ? 0.86 : 0.76;
          targetMat.metalness = 0.0;
          if (targetMat.normalMap) targetMat.normalScale = new THREE.Vector2(0.75, 0.75);
          if (targetMat.color) targetMat.color.setHex(0xffffff);
          if (targetMat.map) {
            targetMat.map.anisotropy = 4;
            targetMat.map.minFilter = THREE.LinearMipmapLinearFilter;
            targetMat.map.magFilter = THREE.LinearFilter;
          }
          targetMat.emissive = new THREE.Color(0x000000);
          targetMat.emissiveIntensity = 0.0;
          targetMat.customProgramCacheKey = function () { return 'hero-head-ink-rim-v590'; };
        }
        mat = targetMat;
        mat.userData.uCloakTint = { value: new THREE.Color(0xffffff) };
        mat.userData.uCloakMix = { value: 0.0 };
        mat.userData.uRimAmt = { value: isPreview ? 0.0 : 0.11 };
        mat.userData.uSwayTime = { value: 0.0 };
        mat.userData.uDashBoost = { value: 0.0 };
        mat.customProgramCacheKey = function () { return isHead ? 'hero-head-pbr-clean-v592' : 'hero-pbr-clean-v592-sway'; };
        if (!isHead) {
          const geom = o.geometry;
          if (geom && geom.attributes && geom.attributes.position && !geom.attributes.aHeadMask) {
            const posAttr = geom.attributes.position;
            const siAttr = geom.attributes.skinIndex;
            const swAttr = geom.attributes.skinWeight;
            const headBoneIdx = new Set();
            const neckBoneIdx = new Set();
            if (o.isSkinnedMesh && o.skeleton && o.skeleton.bones) {
              o.skeleton.bones.forEach(function (bn, bi) {
                const bName = bn && bn.name ? bn.name : '';
                if (/head/i.test(bName)) headBoneIdx.add(bi);
                else if (/neck/i.test(bName)) neckBoneIdx.add(bi);
              });
            }
            geom.computeBoundingBox();
            const bb = geom.boundingBox;
            const minY = bb ? bb.min.y : 0;
            const spanY = Math.max(1e-4, bb ? (bb.max.y - bb.min.y) : 1);
            const maskArr = new Float32Array(posAttr.count);
            for (let vi = 0; vi < posAttr.count; vi++) {
              const normY = (posAttr.getY(vi) - minY) / spanY;
              let headW = 0;
              let neckW = 0;
              if (siAttr && swAttr) {
                const i0 = siAttr.getX(vi), i1 = siAttr.getY(vi), i2 = siAttr.getZ(vi), i3 = siAttr.getW(vi);
                const w0 = swAttr.getX(vi), w1 = swAttr.getY(vi), w2 = swAttr.getZ(vi), w3 = swAttr.getW(vi);
                if (headBoneIdx.has(i0)) headW += w0;
                if (headBoneIdx.has(i1)) headW += w1;
                if (headBoneIdx.has(i2)) headW += w2;
                if (headBoneIdx.has(i3)) headW += w3;
                if (neckBoneIdx.has(i0)) neckW += w0;
                if (neckBoneIdx.has(i1)) neckW += w1;
                if (neckBoneIdx.has(i2)) neckW += w2;
                if (neckBoneIdx.has(i3)) neckW += w3;
              }
              const boneMask = headW > 0.04 ? 1.0 : (neckW > 0.25 && normY > 0.77 ? Math.min(1.0, neckW * 2.5) : 0.0);
              const heightMask = normY > 0.835 ? 1.0 : (normY > 0.805 ? (normY - 0.805) / 0.03 : 0.0);
              maskArr[vi] = Math.max(boneMask, heightMask);
            }
            geom.setAttribute('aHeadMask', new THREE.BufferAttribute(maskArr, 1));
            const swayArr = new Float32Array(posAttr.count);
            const armBoneIdx = new Set();
            const legBoneIdx = new Set();
            if (o.isSkinnedMesh && o.skeleton && o.skeleton.bones) {
              o.skeleton.bones.forEach(function (bn, bi) {
                const bName = bn && bn.name ? bn.name : '';
                if (/shoulder|clavicle|arm|elbow|forearm|wrist|hand|finger/i.test(bName)) armBoneIdx.add(bi);
                else if (/thigh|calf|shin|knee|ankle|foot|toe/i.test(bName)) legBoneIdx.add(bi);
              });
            }
            const cx = bb ? (bb.min.x + bb.max.x) * 0.5 : 0;
            const cz = bb ? (bb.min.z + bb.max.z) * 0.5 : 0;
            const spanX = Math.max(1e-4, bb ? (bb.max.x - bb.min.x) : 1);
            const spanZ = Math.max(1e-4, bb ? (bb.max.z - bb.min.z) : 1);
            const maxR = Math.max(1e-4, Math.hypot(spanX * 0.5, spanZ * 0.5));
            for (let vi = 0; vi < posAttr.count; vi++) {
              const normY = (posAttr.getY(vi) - minY) / spanY;
              const dx = posAttr.getX(vi) - cx;
              const dz = posAttr.getZ(vi) - cz;
              const radN = Math.hypot(dx, dz) / maxR;
              let armW = 0;
              let legW = 0;
              if (siAttr && swAttr) {
                const i0 = siAttr.getX(vi), i1 = siAttr.getY(vi), i2 = siAttr.getZ(vi), i3 = siAttr.getW(vi);
                const w0 = swAttr.getX(vi), w1 = swAttr.getY(vi), w2 = swAttr.getZ(vi), w3 = swAttr.getW(vi);
                if (armBoneIdx.has(i0)) armW += w0;
                if (armBoneIdx.has(i1)) armW += w1;
                if (armBoneIdx.has(i2)) armW += w2;
                if (armBoneIdx.has(i3)) armW += w3;
                if (legBoneIdx.has(i0)) legW += w0;
                if (legBoneIdx.has(i1)) legW += w1;
                if (legBoneIdx.has(i2)) legW += w2;
                if (legBoneIdx.has(i3)) legW += w3;
              }
              let m = 0;
              if (normY > 0.045 && normY < 0.34) {
                const yFade = normY < 0.09 ? (normY - 0.045) / 0.045 : (0.34 - normY) / 0.25;
                const rFade = Math.max(0, Math.min(1, (radN - 0.20) / 0.36));
                m = Math.max(m, Math.min(1, yFade) * rFade * 0.85 * (1.0 - Math.min(0.65, legW * 0.65)));
              }
              if (normY > 0.78 && dz < -spanZ * 0.06 && radN > 0.22) {
                const ribFade = Math.max(0, Math.min(1, (-dz / spanZ - 0.06) / 0.20));
                m = Math.max(m, ribFade * 0.70);
              }
              if (armW > 0.12) m *= Math.max(0, 1.0 - armW * 2.5);
              swayArr[vi] = Math.max(0, Math.min(1, m));
            }
            geom.setAttribute('aSwayMask', new THREE.BufferAttribute(swayArr, 1));
          }
          mat.onBeforeCompile = function (shader) {
            shader.uniforms.uCloakTint = mat.userData.uCloakTint;
            shader.uniforms.uCloakMix = mat.userData.uCloakMix;
            shader.uniforms.uRimAmt = mat.userData.uRimAmt;
            shader.uniforms.uSwayTime = mat.userData.uSwayTime;
            shader.uniforms.uDashBoost = mat.userData.uDashBoost;
            shader.vertexShader = "attribute float aHeadMask;\nattribute float aSwayMask;\nuniform float uSwayTime;\nuniform float uDashBoost;\nvarying float vHeadMask;\n" + shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\nvHeadMask = aHeadMask;\nif (aSwayMask > 0.001) {\n  float swayAmp = (0.016 + uDashBoost * 0.038) * aSwayMask;\n  float swayPh = uSwayTime * (2.2 + uDashBoost * 3.2) + position.y * 5.0 + position.x * 3.1;\n  transformed.x += sin(swayPh) * swayAmp;\n  transformed.z += (cos(swayPh * 0.85) * 0.72 - uDashBoost * 0.58) * swayAmp;\n}"
            );
            shader.fragmentShader = "uniform vec3 uCloakTint;\nuniform float uCloakMix;\nuniform float uRimAmt;\nvarying float vHeadMask;\n" + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <map_fragment>",
              "#include <map_fragment>\n" +
              "float cLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n" +
              "float isSkin = step(0.16, cLum) * step(diffuseColor.g * 1.06, diffuseColor.r) * step(diffuseColor.b * 1.10, diffuseColor.g);\n" +
              "if (uCloakMix > 0.001) {\n" +
              "  float isHeadRegion = clamp(vHeadMask, 0.0, 1.0);\n" +
              "  float isCloth = (1.0 - isSkin) * (1.0 - isHeadRegion);\n" +
              "  float fold = clamp(0.28 + pow(max(cLum, 0.002), 0.42) * 1.15, 0.24, 1.32);\n" +
              "  vec3 recolor = uCloakTint * fold;\n" +
              "  diffuseColor.rgb = mix(diffuseColor.rgb, recolor, uCloakMix * isCloth);\n" +
              "}"
            );
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <roughnessmap_fragment>",
              "#include <roughnessmap_fragment>\n" +
              "roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.62), isSkin * 0.55);"
            );
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <normal_fragment_maps>",
              "#include <normal_fragment_maps>\n" +
              "normal = normalize(mix(normal, nonPerturbedNormal, isSkin * 0.75));"
            );
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\n" +
              "if (uRimAmt > 0.001) {\n" +
              "  float hRimF = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 4.2);\n" +
              "  totalEmissiveRadiance += vec3(0.78, 0.82, 0.88) * hRimF * uRimAmt * (1.0 - isSkin);\n" +
              "}"
            );
          };
        } else {
          mat.onBeforeCompile = function (shader) {
            shader.uniforms.uRimAmt = mat.userData.uRimAmt;
            shader.fragmentShader = "uniform float uRimAmt;\n" + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\n" +
              "if (uRimAmt > 0.001) {\n" +
              "  float hRimH = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 4.2);\n" +
              "  totalEmissiveRadiance += vec3(0.78, 0.82, 0.88) * hRimH * (uRimAmt * 0.75);\n" +
              "}"
            );
          };
        }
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
  const measureTarget = bodyMeshes[0] || scene;
  const box = new THREE.Box3().setFromObject(measureTarget);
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
  if (actions.idle) {
    actions.idle.play();
    actions.idle.setEffectiveWeight(1);
  }

  let handR = null;
  scene.traverse(function (o) { if (o.isBone && o.name === 'hand_r') handR = o; });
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
    rig: rig,
    bodyMeshes: bodyMeshes,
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
  Object.keys(G.actions).forEach(function (k) {
    if (G.actions[k] !== to) G.actions[k].fadeOut(fade);
  });
  to.reset();
  to.enabled = true;
  to.setEffectiveTimeScale(timeScale || 1);
  to.setEffectiveWeight(1);
  to.fadeIn(fade);
  to.play();
  G.cur = name;
  return true;
}

export function triggerHeroGlbBurst(G, name, shape, sync) {
  if (!G) return;
  let clipKey = name;
  let ts = 1.25;
  if (name === 'slash') {
    const seq = ['slash', 'slash2', 'slash3'].filter(function (k) { return !!G.actions[k]; });
    if (!seq.length) return;
    const groundedSeq = ['slash', 'slash2'].filter(function (k) { return !!G.actions[k]; });
    const pickSeq = groundedSeq.length ? groundedSeq : seq;
    if (sync && sync.clipKey && G.actions[sync.clipKey]) {
      clipKey = sync.clipKey;
      ts = clipKey === 'slash2' ? 1.90 : 1.65;
      G.lastComboStep = clipKey === 'slash2' ? 2 : 1;
    } else if (shape === 'hline' && G.actions.slash) {
      clipKey = 'slash'; ts = 1.55; G.lastComboStep = 1;
    } else if (shape === 'vline' || shape === 'bolt' || shape === 'free') {
      const gIdx = (G.comboTimer > 0) ? (G.comboIdx % pickSeq.length) : 0;
      clipKey = pickSeq[gIdx];
      ts = clipKey === 'slash2' ? 1.95 : 1.65;
      G.lastComboStep = clipKey === 'slash2' ? 2 : 1;
    } else {
      const idx = (G.comboTimer > 0) ? (G.comboIdx % pickSeq.length) : 0;
      clipKey = pickSeq[idx];
      G.lastComboStep = idx + 1;
      ts = clipKey === 'slash2' ? 1.85 : 1.55;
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
    ts = 3.1;
  } else if (name === 'block') {
    if (!G.actions.block) return;
    ts = 1.75;
    if (G.trail) flashWeaponGlint(G.trail, 0xfff0a8, 0.24);
  } else if (!G.actions[name]) {
    return;
  }
  playOnly(G, clipKey, sync ? 0.025 : 0.04, ts);
  const rawDur = G.actions[clipKey].getClip().duration || 0.55;
  if (sync && sync.startTimeOffset > 0) {
    G.actions[clipKey].time = Math.min(rawDur * 0.35, sync.startTimeOffset);
  }
  const dur = rawDur / ts;
  G.lockT = Math.max(0.20, dur - 0.04);
  if (name === 'slash' || name === 'hit') G.prevBurst = name;
}

export function tickHeroGlb(G, H, dt) {
  if (!G) return;
  G.lockT = Math.max(0, (G.lockT || 0) - dt);
  G.comboTimer = Math.max(0, (G.comboTimer || 0) - dt);

  const isDash = !!H.wasDash;
  if (H.burst === 'slash' && G.prevBurst !== 'slash') {
    triggerHeroGlbBurst(G, 'slash');
  } else if (H.burst === 'hit' && G.prevBurst !== 'hit') {
    triggerHeroGlbBurst(G, 'hit');
  } else if (isDash && !G.prevDash && G.actions.dodge) {
    triggerHeroGlbBurst(G, 'dodge');
  }
  G.prevBurst = H.burst;
  G.prevDash = isDash;

  if (G.lockT <= 0 && !H.burst) {
    const want = H.base === 'walk' ? 'walk' : 'idle';
    if (want !== G.cur && G.actions[want]) {
      playOnly(G, want, 0.14, 1);
    }
  }
  if (G.actions.walk && G.cur === 'walk') {
    const spd = Math.max(0.75, Math.min(2.3, (H.speed || 1.7) / 1.7));
    G.actions.walk.setEffectiveTimeScale(spd);
  }

  const sqY = 1 + (H.squash || 0);
  const sqXZ = 1 / Math.sqrt(Math.max(0.75, sqY));
  G.fit.scale.set(sqXZ, sqY, sqXZ);

  G.mixer.update(dt);
  tickHeroGlbSway(G, dt, isDash || H.burst === 'slash');
  G._wepFlowT = (G._wepFlowT || 0) + dt;
  const _wepMeshes = G.swordMeshes;
  if (_wepMeshes && _wepMeshes.length) {
    const _flowPulse = G.lockT > 0.03 ? 1.38 : 0.92;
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

export function tickHeroGlbSway(G, dt, dashActive) {
  if (!G) return;
  const d = Math.min(0.05, Math.max(0.001, dt || 0.016));
  G._swayT = (G._swayT || 0) + d;
  const targetBoost = dashActive ? 1.0 : 0.0;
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
      if (m.isMeshPhysicalMaterial) {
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
  const hasUvTex = Object.prototype.hasOwnProperty.call(CLOAK_TEX_URLS, cloakId);
  G.cloakTint.setHex(p.tint != null ? p.tint : 0xffffff);
  G.cloakEmissive.setHex(0x000000);
  G.cloakMix = (hasUvTex || cloakId === 'ink') ? 0.0 : (p.mix || 0);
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
    m.userData.activeCloakId = cloakId;
    if (hasUvTex) {
      const entry = getCloakTextureEntry(cloakId);
      if (entry && entry.loaded && entry.tex) {
        configureCloakTexture(entry.tex, m.userData.baseMap);
        m.map = entry.tex;
        m.needsUpdate = true;
      } else if (entry) {
        entry.waiters.push(function (loadedTex) {
          if (m.userData.activeCloakId !== cloakId) return;
          configureCloakTexture(loadedTex, m.userData.baseMap);
          m.map = loadedTex;
          m.needsUpdate = true;
        });
      }
    } else if (m.map !== m.userData.baseMap) {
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
