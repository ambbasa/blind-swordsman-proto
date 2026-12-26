/* Shared, static GLB scenery. Layout and collision stay owned by the authored slot. */
import * as THREE from 'three';
import { createSoftGlowSprite } from './modules/softGlow.js?v=v629';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/libs/meshopt_decoder.module.js';
import { PBR_MAP_TABLE, bindPbrMapsToMaterial } from './pbrMaps.js?v=v629';
import { createPropContactShadowInstancer } from './modules/groundDecalPools.js?v=v629';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const sources = new Map();
const ramp = new THREE.DataTexture(new Uint8Array([80,80,80,255, 168,168,168,255, 245,245,245,255]), 3, 1);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

let _propShadowGeo = null;
let _propShadowMat = null;
function getPropShadowGeo() {
  if (_propShadowGeo) return _propShadowGeo;
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  g.userData.sharedGeom = true;
  _propShadowGeo = g;
  return _propShadowGeo;
}
function getPropShadowMat() {
  if (_propShadowMat) return _propShadowMat;
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(4,6,10,0.78)');
  g.addColorStop(0.52, 'rgba(4,6,10,0.38)');
  g.addColorStop(1, 'rgba(6,8,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  m.userData._sharedPropShadowMat = true;
  _propShadowMat = m;
  return _propShadowMat;
}

let _firePoolMat = null;
let _flameOuterGeo = null;
let _flameCoreGeo = null;
let _flameEmberGeo = null;
let _flameOuterMat = null;
let _flameCoreMat = null;
let _flameEmberMat = null;

function buildFlameTeardropGeo(radius, height, radialSegs) {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(radius * 0.78, height * 0.14),
    new THREE.Vector2(radius * 1.00, height * 0.32),
    new THREE.Vector2(radius * 0.76, height * 0.58),
    new THREE.Vector2(radius * 0.34, height * 0.82),
    new THREE.Vector2(0.001, height)
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs || 7);
  g.userData.sharedGeom = true;
  return g;
}
function getFlame3dAssets() {
  if (!_flameOuterGeo) _flameOuterGeo = buildFlameTeardropGeo(0.28, 0.88, 7);
  if (!_flameCoreGeo) _flameCoreGeo = buildFlameTeardropGeo(0.15, 0.58, 6);
  if (!_flameEmberGeo) {
    _flameEmberGeo = new THREE.OctahedronGeometry(0.045, 0);
    _flameEmberGeo.userData.sharedGeom = true;
  }
  if (!_flameOuterMat) {
    _flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff6e1a, transparent: true, opacity: 0.74,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    _flameOuterMat.userData._sharedPropShadowMat = true;
  }
  if (!_flameCoreMat) {
    _flameCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffe8a6, transparent: true, opacity: 0.90,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    _flameCoreMat.userData._sharedPropShadowMat = true;
  }
  if (!_flameEmberMat) {
    _flameEmberMat = new THREE.MeshBasicMaterial({
      color: 0xffba52, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    _flameEmberMat.userData._sharedPropShadowMat = true;
  }
  return { outerGeo: _flameOuterGeo, coreGeo: _flameCoreGeo, emberGeo: _flameEmberGeo, outerMat: _flameOuterMat, coreMat: _flameCoreMat, emberMat: _flameEmberMat };
}
function getFirePoolMat() {
  if (_firePoolMat) return _firePoolMat;
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255,192,108,0.32)');
  g.addColorStop(0.24, 'rgba(252,152,66,0.21)');
  g.addColorStop(0.48, 'rgba(232,114,42,0.10)');
  g.addColorStop(0.72, 'rgba(192,78,24,0.032)');
  g.addColorStop(0.90, 'rgba(148,48,14,0.006)');
  g.addColorStop(1.0, 'rgba(120,30,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true });
  m.userData._sharedPropShadowMat = true;
  _firePoolMat = m;
  return _firePoolMat;
}

function loadModel(file) {
  if (!sources.has(file)) {
    const cleanFile = String(file || '').split('?')[0];
    const url = new URL('../assets/models/props/' + cleanFile + '?v=v629', import.meta.url);
    const promise = loader.loadAsync(url.href).then(({ scene }) => {
      const materials = new Map();
      function inkMaterial(source) {
        if (!materials.has(source)) {
          if (source.map) {
            source.map.anisotropy = 4;
            source.map.minFilter = THREE.LinearMipmapLinearFilter;
            source.map.generateMipmaps = true;
            source.map.needsUpdate = true;
          }
          const col = source.color ? source.color.clone().multiplyScalar(0.68) : new THREE.Color(0xb8bab2);
          const hasOrm = !!(source.roughnessMap || source.metalnessMap);
          const matOpts = {
            map: source.map, color: col, vertexColors: source.vertexColors,
            normalMap: source.normalMap || null,
            roughness: 0.78, metalness: 0.05, envMapIntensity: 0.42,
            transparent: source.transparent, opacity: source.opacity,
            alphaTest: source.alphaTest, side: source.side,
            emissive: source.emissiveMap ? ((source.emissive && source.emissive.getHex && source.emissive.getHex()) ? source.emissive : new THREE.Color(0xffffff)) : source.emissive,
            emissiveMap: source.emissiveMap || null,
            emissiveIntensity: source.emissiveMap ? (hasOrm ? 0.85 : 0.5) : 0.0
          };
          if (hasOrm) {
            matOpts.roughnessMap = source.roughnessMap || null;
            matOpts.metalnessMap = source.metalnessMap || null;
            matOpts.roughness = source.roughness != null ? source.roughness : 1.0;
            matOpts.metalness = source.metalness != null ? source.metalness : 1.0;
            matOpts.envMapIntensity = 0.85;
          }
          if (source.normalMap) matOpts.normalScale = new THREE.Vector2(0.85, 0.85);
          const mat = new THREE.MeshStandardMaterial(matOpts);
          /* v592 clean-slate pure PBR: zero fake post-tonemap blue rim or artificial AO darken */
          mat.customProgramCacheKey = () => 'prop-pbr-clean-v592';
          const propId = cleanFile.replace(/\.glb$/i, '');
          if (PBR_MAP_TABLE.props[propId]) bindPbrMapsToMaterial(mat, PBR_MAP_TABLE.props[propId]);
          materials.set(source, mat);
        }
        return materials.get(source);
      }
      scene.traverse(node => {
        if (!node.isMesh) return;
        node.material = Array.isArray(node.material) ? node.material.map(inkMaterial) : inkMaterial(node.material);
      });
      materials.forEach((_, original) => original.dispose());
      const bounds = new THREE.Box3().setFromObject(scene);
      const size = bounds.getSize(new THREE.Vector3());
      const height = size.y;
      if (!(height > 0)) throw new Error('empty scenery model');
      return { scene, height, sizeX: size.x, sizeZ: size.z, center: bounds.getCenter(new THREE.Vector3()), base: bounds.min.y };
    }).catch(error => {
      sources.delete(file);
      console.warn('[심안] 지형 대체 모델 대신 기존 기물 사용:', file, error);
      return null;
    });
    sources.set(file, promise);
  }
  return sources.get(file);
}

export function loadPropModel(file) {
  return loadModel(file);
}

export function clonePropModel(asset) {
  if (!asset) return null;
  const root = asset.scene || asset;
  return typeof root.clone === 'function' ? root.clone(true) : null;
}

export function attachSlotModels(group, slots) {
  let disposed = false;
  const procedural = ['0', 'proc'].includes(new URLSearchParams(location.search).get('props'));
  const shadowInst = !procedural ? createPropContactShadowInstancer(group, Math.max(1, slots.length)) : null;
  if (!procedural) for (const slot of slots) {
    if (!slot.spec?.model) continue;
    loadModel(slot.spec.model).then(asset => {
      if (!asset || disposed) return;
      const isFloating = slot.key === 'skyLantern';
      const targetScale = (slot.height || slot.spec.height) / asset.height;
      const holder = new THREE.Group();
      holder.name = 'scenery-' + slot.key;
      const propH = slot.height || slot.spec.height || 0;
      if (!isFloating && propH >= 2.2) {
        const propR = Math.max(1.1, Math.max(asset.sizeX || 1, asset.sizeZ || 1) * targetScale * 0.45);
        holder.userData._occluder = { x: slot.x, z: slot.z, h: propH, r: propR };
      }
      holder.position.set(slot.x, isFloating ? 2.6 : 0, slot.z);
      holder.rotation.y = slot.yaw;
      holder.scale.setScalar(targetScale);
      const model = asset.scene.clone();
      model.position.sub(new THREE.Vector3(asset.center.x, asset.base, asset.center.z));
      holder.add(model);
      holder.updateMatrixWorld(true);
      holder.traverse(n => {
        if (n.isMesh) {
          n.castShadow = !isFloating;
          n.receiveShadow = true;
        }
        n.matrixAutoUpdate = false;
      });
      group.add(holder);
      if (!isFloating && shadowInst) {
        const sx = Math.min(5.6, Math.max(1.3, (asset.sizeX || 1) * targetScale * 1.18));
        const sz = Math.min(5.6, Math.max(1.3, (asset.sizeZ || 1) * targetScale * 1.18));
        shadowInst.add(slot.x, slot.z, sx, sz);
      }
      /* v629: 화로/향로/등롱/풍등 3D 다층 불꽃 메쉬(외부 화염 + 내부 코어 + 상승 불티) + 바닥 온광 풀 */
      if (slot.key === 'ironBrazier' || slot.key === 'bronzeCenser' || slot.key === 'lantern' || slot.key === 'skyLantern') {
        const fa = getFlame3dAssets();
        const fY = isFloating ? 2.52 : propH * (slot.key === 'lantern' ? 0.68 : 0.84);
        const fSz = slot.key === 'lantern' ? 0.68 : (isFloating ? 0.74 : 1.08);
        const flameGrp = new THREE.Group();
        flameGrp.name = 'scenery-flame-' + slot.key;
        flameGrp.position.set(slot.x, fY, slot.z);
        flameGrp.scale.setScalar(fSz);

        const outerMesh = new THREE.Mesh(fa.outerGeo, fa.outerMat);
        outerMesh.renderOrder = 4;
        flameGrp.add(outerMesh);

        const coreMesh = new THREE.Mesh(fa.coreGeo, fa.coreMat);
        coreMesh.name = 'scenery-flame-tongue-' + slot.key;
        coreMesh.position.y = 0.08;
        coreMesh.renderOrder = 5;
        flameGrp.add(coreMesh);

        const embers = [];
        if (slot.key === 'ironBrazier' || slot.key === 'bronzeCenser') {
          for (let ei = 0; ei < 2; ei++) {
            const em = new THREE.Mesh(fa.emberGeo, fa.emberMat);
            em.position.set(ei === 0 ? 0.14 : -0.13, 0.45 + ei * 0.25, ei === 0 ? -0.09 : 0.11);
            em.renderOrder = 5;
            flameGrp.add(em);
            embers.push(em);
          }
        }
        group.add(flameGrp);

        const glowCol = slot.key === 'lantern' ? 0xffb85c : (isFloating ? 0xffaa48 : 0xff8c32);
        const glowOp = slot.key === 'lantern' ? 0.20 : (isFloating ? 0.22 : 0.26);
        const glowScale = fSz * (slot.key === 'lantern' ? 2.4 : 2.6);
        const halo = createSoftGlowSprite(glowCol, glowOp, glowScale, 3);
        halo.name = 'scenery-glow-' + slot.key;
        halo.position.set(slot.x, fY + 0.28 * fSz, slot.z);
        group.add(halo);

        let gRoot = group;
        while (gRoot && gRoot.parent) gRoot = gRoot.parent;
        if (gRoot && gRoot.userData) {
          const ph = (slot.x * 0.73 + slot.z * 0.51);
          if (!gRoot.userData._sceneryFlames3d) gRoot.userData._sceneryFlames3d = [];
          gRoot.userData._sceneryFlames3d.push({
            owner: group,
            group: flameGrp,
            outer: outerMesh,
            core: coreMesh,
            embers,
            baseScale: fSz,
            phase: ph
          });
          if (!gRoot.userData._sceneryGlowSprites) gRoot.userData._sceneryGlowSprites = [];
          gRoot.userData._sceneryGlowSprites.push({
            owner: group,
            sprite: halo,
            baseScale: glowScale,
            baseOpacity: glowOp,
            phase: ph
          });
        }
        if (!isFloating) {
          const pMat = getFirePoolMat();
          if (pMat) {
            const pool = new THREE.Mesh(getPropShadowGeo(), pMat);
            pool.name = 'scenery-firepool-' + slot.key;
            const pDiam = slot.key === 'lantern' ? 5.8 : 7.6;
            pool.position.set(slot.x, 0.034, slot.z);
            pool.scale.set(pDiam, 1, pDiam);
            pool.renderOrder = 2;
            pool.matrixAutoUpdate = false;
            pool.updateMatrix();
            group.add(pool);
          }
          if ((slot.key === 'ironBrazier' || slot.key === 'bronzeCenser' || slot.key === 'lantern') && (group.userData._fireLightCount || 0) < 4) {
            let root = group;
            while (root && root.parent) root = root.parent;
            const pool = root && root.userData && root.userData._sceneryLightPool;
            const freeSlot = pool && pool.find((s) => !s.owner);
            if (freeSlot) {
              group.userData._fireLightCount = (group.userData._fireLightCount || 0) + 1;
              freeSlot.owner = group;
              freeSlot.light.color.setHex(0xff8a34);
              freeSlot.baseIntensity = slot.key === 'lantern' ? 5.0 : 7.2;
              freeSlot.light.intensity = freeSlot.baseIntensity;
              freeSlot.light.distance = 15.5;
              freeSlot.light.position.set(slot.x + (group.position ? group.position.x : 0), propH * 0.92, slot.z + (group.position ? group.position.z : 0));
            }
          }
        }
      }
      if (slot.bone) slot.bone.scale.setScalar(0.00001);
    });
  }
  return {
    dispose() {
      disposed = true;
      let root = group;
      while (root && root.parent) root = root.parent;
      const pool = root && root.userData && root.userData._sceneryLightPool;
      if (pool) for (const s of pool) if (s.owner === group) { s.owner = null; s.light.intensity = 0; }
      const glows = root && root.userData && root.userData._sceneryGlowSprites;
      if (glows) {
        for (let gi = glows.length - 1; gi >= 0; gi--) {
          if (glows[gi].owner === group) {
            if (glows[gi].sprite && glows[gi].sprite.material) glows[gi].sprite.material.dispose();
            glows.splice(gi, 1);
          }
        }
      }
      const f3d = root && root.userData && root.userData._sceneryFlames3d;
      if (f3d) {
        for (let fi = f3d.length - 1; fi >= 0; fi--) {
          if (f3d[fi].owner === group) f3d.splice(fi, 1);
        }
      }
    }
  };
}
