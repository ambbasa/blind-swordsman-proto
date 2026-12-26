import * as THREE from 'three';

const CACHE_VER = 'v619';
const _texLoader = new THREE.TextureLoader();
const _texCache = new Map();

export const PBR_MAP_TABLE = Object.freeze({
  hero: Object.freeze({
    normal: 'hero_normal.webp',
    mr: 'hero_mr.webp',
    normalScale: 0.45,
    roughness: 1.0,
    metalness: 1.0
  }),
  monsters: Object.freeze({
    baekgol_skeleton: Object.freeze({ normal: null, mr: 'monsters/baekgol_skeleton_mr.webp', roughness: 1.0, metalness: 1.0 }),
    bulgasari_charger: Object.freeze({ normal: null, mr: 'monsters/bulgasari_charger_mr.webp', roughness: 1.0, metalness: 1.0 }),
    changgui_zombie: Object.freeze({ normal: null, mr: 'monsters/changgui_zombie_mr.webp', roughness: 1.0, metalness: 1.0 }),
    cheonyeo_ghost: Object.freeze({ normal: null, mr: 'monsters/cheonyeo_ghost_mr.webp', roughness: 1.0, metalness: 1.0 }),
    dalgyalgwishin: Object.freeze({ normal: null, mr: 'monsters/dalgyalgwishin_mr.webp', roughness: 1.0, metalness: 1.0 }),
    gwibul_bomber: Object.freeze({ normal: null, mr: 'monsters/gwibul_bomber_mr.webp', roughness: 1.0, metalness: 1.0 }),
    imugi_kin: Object.freeze({ normal: null, mr: 'monsters/imugi_kin_mr.webp', roughness: 1.0, metalness: 1.0 }),
    jangsanbeom: Object.freeze({ normal: null, mr: 'monsters/jangsanbeom_mr.webp', roughness: 1.0, metalness: 1.0 }),
    jangseung_stone: Object.freeze({ normal: null, mr: 'monsters/jangseung_stone_mr.webp', roughness: 1.0, metalness: 1.0 }),
    mudang_wraith: Object.freeze({ normal: null, mr: 'monsters/mudang_wraith_mr.webp', roughness: 1.0, metalness: 1.0 }),
    samjoko: Object.freeze({ normal: null, mr: 'monsters/samjoko_mr.webp', roughness: 1.0, metalness: 1.0 }),
    susal_ghost: Object.freeze({ normal: null, mr: 'monsters/susal_ghost_mr.webp', roughness: 1.0, metalness: 1.0 })
  }),
  props: Object.freeze({
    blackPavilion: Object.freeze({ normal: 'props/blackPavilion_normal.webp', mr: 'props/blackPavilion_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    brokenGate: Object.freeze({ normal: 'props/brokenGate_normal.webp', mr: 'props/brokenGate_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    bronzeCenser: Object.freeze({ normal: 'props/bronzeCenser_normal.webp', mr: 'props/bronzeCenser_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    corridorPillar: Object.freeze({ normal: 'props/corridorPillar_normal.webp', mr: 'props/corridorPillar_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    ironBrazier: Object.freeze({ normal: 'props/ironBrazier_normal.webp', mr: 'props/ironBrazier_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    lantern: Object.freeze({ normal: 'props/lantern_normal.webp', mr: 'props/lantern_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    mistPagoda: Object.freeze({ normal: 'props/mistPagoda_normal.webp', mr: 'props/mistPagoda_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    moonPavilion: Object.freeze({ normal: 'props/moonPavilion_normal.webp', mr: 'props/moonPavilion_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    pine_tree: Object.freeze({ normal: 'props/pine_tree_normal.webp', mr: 'props/pine_tree_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    rock_cluster: Object.freeze({ normal: 'props/rock_cluster_normal.webp', mr: 'props/rock_cluster_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 })
  })
});

export function pbrAssetUrl(relPath) {
  return new URL('../assets/pbr/' + relPath + '?v=' + CACHE_VER, import.meta.url).href;
}

export function loadLinearPbrTex(relPath) {
  if (!relPath) return Promise.resolve(null);
  if (_texCache.has(relPath)) return _texCache.get(relPath);
  const url = pbrAssetUrl(relPath);
  const p = new Promise(function (resolve) {
    _texLoader.load(
      url,
      function (tex) {
        tex.flipY = false;
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = 4;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      function () {
        _texCache.delete(relPath);
        resolve(null);
      }
    );
  });
  _texCache.set(relPath, p);
  return p;
}

export function bindPbrMapsToMaterial(mat, entry) {
  if (!mat || !entry) return;
  if (entry.normal) {
    loadLinearPbrTex(entry.normal).then(function (tex) {
      if (!tex || (mat.userData && mat.userData._disposed)) return;
      mat.normalMap = tex;
      const ns = entry.normalScale != null ? entry.normalScale : 1.0;
      if (mat.normalScale && mat.normalScale.set) mat.normalScale.set(ns, ns);
      else mat.normalScale = new THREE.Vector2(ns, ns);
      mat.needsUpdate = true;
    });
  }
  if (entry.mr) {
    loadLinearPbrTex(entry.mr).then(function (tex) {
      if (!tex || (mat.userData && mat.userData._disposed)) return;
      mat.roughnessMap = tex;
      mat.metalnessMap = tex;
      mat.roughness = entry.roughness != null ? entry.roughness : 1.0;
      mat.metalness = entry.metalness != null ? entry.metalness : 1.0;
      mat.needsUpdate = true;
    });
  }
}
