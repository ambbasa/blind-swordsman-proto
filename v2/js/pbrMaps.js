import * as THREE from 'three';

const CACHE_VER = 'v633';
const _texLoader = new THREE.TextureLoader();
const _texCache = new Map();

export const PBR_MAP_TABLE = Object.freeze({
  hero: Object.freeze({
    normal: 'hero_normal.webp',
    mr: 'hero_mr.webp',
    normalScale: 0.55,
    roughness: 1.0,
    metalness: 1.0,
    aoIntensity: 0.65
  }),
  heroSlots: Object.freeze({
    M_Skin: Object.freeze({ normal: 'hero_normal.webp', mr: 'hero_mr.webp', normalScale: 0.28, roughness: 1.0, metalness: 0.0, aoIntensity: 0.28 }),
    M_Hair_Blindfold: Object.freeze({ normal: 'hero_normal.webp', mr: 'hero_mr.webp', normalScale: 0.55, roughness: 1.0, metalness: 0.0, aoIntensity: 0.52 }),
    M_Cloth: Object.freeze({ normal: 'hero_normal.webp', mr: 'hero_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 0.0, aoIntensity: 0.72 }),
    M_Leather: Object.freeze({ normal: 'hero_normal.webp', mr: 'hero_mr.webp', normalScale: 0.78, roughness: 1.0, metalness: 0.08, aoIntensity: 0.68 }),
    M_Metal: Object.freeze({ normal: 'hero_normal.webp', mr: 'hero_mr.webp', normalScale: 0.62, roughness: 1.0, metalness: 1.0, aoIntensity: 0.60 })
  }),
  monsters: Object.freeze({
    cheonyeo_ghost: Object.freeze({ normal: null, mr: 'monsters/cheonyeo_ghost_mr.webp', roughness: 1.0, metalness: 1.0 }),
    gwibul_bomber: Object.freeze({ normal: null, mr: 'monsters/gwibul_bomber_mr.webp', roughness: 1.0, metalness: 1.0 }),
    imugi_kin: Object.freeze({ normal: null, mr: 'monsters/imugi_kin_mr.webp', roughness: 1.0, metalness: 1.0 }),
    jangsanbeom: Object.freeze({ normal: null, mr: 'monsters/jangsanbeom_mr.webp', roughness: 1.0, metalness: 1.0 }),
    jangseung_stone: Object.freeze({ normal: null, mr: 'monsters/jangseung_stone_mr.webp', roughness: 1.0, metalness: 1.0 }),
    mudang_wraith: Object.freeze({ normal: null, mr: 'monsters/mudang_wraith_mr.webp', roughness: 1.0, metalness: 1.0 }),
    samjoko: Object.freeze({ normal: null, mr: 'monsters/samjoko_mr.webp', roughness: 1.0, metalness: 1.0 }),
    susal_ghost: Object.freeze({ normal: null, mr: 'monsters/susal_ghost_mr.webp', roughness: 1.0, metalness: 1.0 })
  }),
  props: Object.freeze({
    bambooGrove: Object.freeze({ normal: 'props/bambooGrove_normal.webp', mr: 'props/bambooGrove_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    bambooShrine: Object.freeze({ normal: 'props/bambooShrine_normal.webp', mr: 'props/bambooShrine_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    basaltSpire: Object.freeze({ normal: 'props/basaltSpire_normal.webp', mr: 'props/basaltSpire_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    bellGate: Object.freeze({ normal: 'props/bellGate_normal.webp', mr: 'props/bellGate_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    blackPavilion: Object.freeze({ normal: 'props/blackPavilion_normal.webp', mr: 'props/blackPavilion_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    bloodAltar: Object.freeze({ normal: 'props/bloodAltar_normal.webp', mr: 'props/bloodAltar_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    boneRibs: Object.freeze({ normal: 'props/boneRibs_normal.webp', mr: 'props/boneRibs_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    brokenGate: Object.freeze({ normal: 'props/brokenGate_normal.webp', mr: 'props/brokenGate_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    brokenStall: Object.freeze({ normal: 'props/brokenStall_normal.webp', mr: 'props/brokenStall_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    bronzeCenser: Object.freeze({ normal: 'props/bronzeCenser_normal.webp', mr: 'props/bronzeCenser_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    charredHouse: Object.freeze({ normal: 'props/charredHouse_normal.webp', mr: 'props/charredHouse_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    corridorGate: Object.freeze({ normal: 'props/corridorGate_normal.webp', mr: 'props/corridorGate_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    corridorPillar: Object.freeze({ normal: 'props/corridorPillar_normal.webp', mr: 'props/corridorPillar_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    deadTree: Object.freeze({ normal: 'props/deadTree_normal.webp', mr: 'props/deadTree_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    dockPilings: Object.freeze({ normal: 'props/dockPilings_normal.webp', mr: 'props/dockPilings_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    fernCluster: Object.freeze({ normal: 'props/fernCluster_normal.webp', mr: 'props/fernCluster_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    ferryJetty: Object.freeze({ normal: 'props/ferryJetty_normal.webp', mr: 'props/ferryJetty_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    interactiveBelfry: Object.freeze({ normal: 'props/interactiveBelfry_normal.webp', mr: 'props/interactiveBelfry_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    ironBrazier: Object.freeze({ normal: 'props/ironBrazier_normal.webp', mr: 'props/ironBrazier_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    lantern: Object.freeze({ normal: 'props/lantern_normal.webp', mr: 'props/lantern_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    mapleTree: Object.freeze({ normal: 'props/mapleTree_normal.webp', mr: 'props/mapleTree_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    marketAwning: Object.freeze({ normal: 'props/marketAwning_normal.webp', mr: 'props/marketAwning_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    mistPagoda: Object.freeze({ normal: 'props/mistPagoda_normal.webp', mr: 'props/mistPagoda_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    moonPavilion: Object.freeze({ normal: 'props/moonPavilion_normal.webp', mr: 'props/moonPavilion_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    moonStele: Object.freeze({ normal: 'props/moonStele_normal.webp', mr: 'props/moonStele_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    mossySteps: Object.freeze({ normal: 'props/mossySteps_normal.webp', mr: 'props/mossySteps_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    pine_tree: Object.freeze({ normal: 'props/pine_tree_normal.webp', mr: 'props/pine_tree_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    ribBridge: Object.freeze({ normal: 'props/ribBridge_normal.webp', mr: 'props/ribBridge_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    riftSpire: Object.freeze({ normal: 'props/riftSpire_normal.webp', mr: 'props/riftSpire_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    rock_cluster: Object.freeze({ normal: 'props/rock_cluster_normal.webp', mr: 'props/rock_cluster_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    rootArch: Object.freeze({ normal: 'props/rootArch_normal.webp', mr: 'props/rootArch_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    ruinedWall: Object.freeze({ normal: 'props/ruinedWall_normal.webp', mr: 'props/ruinedWall_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    sealMonolith: Object.freeze({ normal: 'props/sealMonolith_normal.webp', mr: 'props/sealMonolith_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    shrine: Object.freeze({ normal: 'props/shrine_normal.webp', mr: 'props/shrine_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    siegeTower: Object.freeze({ normal: 'props/siegeTower_normal.webp', mr: 'props/siegeTower_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    skyLantern: Object.freeze({ normal: 'props/skyLantern_normal.webp', mr: 'props/skyLantern_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    snowHall: Object.freeze({ normal: 'props/snowHall_normal.webp', mr: 'props/snowHall_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    snowPillar: Object.freeze({ normal: 'props/snowPillar_normal.webp', mr: 'props/snowPillar_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    warBanner: Object.freeze({ normal: 'props/warBanner_normal.webp', mr: 'props/warBanner_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 }),
    woodenBridge: Object.freeze({ normal: 'props/woodenBridge_normal.webp', mr: 'props/woodenBridge_mr.webp', normalScale: 1.0, roughness: 1.0, metalness: 1.0 })
  }),
  weapons: Object.freeze({
    baekgol_glaive: Object.freeze({ albedo: 'weapons/baekgol_glaive_albedo.webp', normal: 'weapons/baekgol_glaive_normal.webp', mr: 'weapons/baekgol_glaive_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dokkaebi_kanabo: Object.freeze({ normal: 'weapons/dokkaebi_kanabo_normal.webp', mr: 'weapons/dokkaebi_kanabo_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_archive_glaive: Object.freeze({ normal: 'weapons/dungeon_wep_archive_glaive_normal.webp', mr: 'weapons/dungeon_wep_archive_glaive_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_archive_mirror: Object.freeze({ normal: 'weapons/dungeon_wep_archive_mirror_normal.webp', mr: 'weapons/dungeon_wep_archive_mirror_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_flame_fan: Object.freeze({ normal: 'weapons/dungeon_wep_flame_fan_normal.webp', mr: 'weapons/dungeon_wep_flame_fan_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_flash_blade: Object.freeze({ normal: 'weapons/dungeon_wep_flash_blade_normal.webp', mr: 'weapons/dungeon_wep_flash_blade_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_frost_crystal: Object.freeze({ normal: 'weapons/dungeon_wep_frost_crystal_normal.webp', mr: 'weapons/dungeon_wep_frost_crystal_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_frost_scythe: Object.freeze({ normal: 'weapons/dungeon_wep_frost_scythe_normal.webp', mr: 'weapons/dungeon_wep_frost_scythe_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_furnace_axe: Object.freeze({ normal: 'weapons/dungeon_wep_furnace_axe_normal.webp', mr: 'weapons/dungeon_wep_furnace_axe_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_poison_scythe: Object.freeze({ normal: 'weapons/dungeon_wep_poison_scythe_normal.webp', mr: 'weapons/dungeon_wep_poison_scythe_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_shadow_dagger: Object.freeze({ normal: 'weapons/dungeon_wep_shadow_dagger_normal.webp', mr: 'weapons/dungeon_wep_shadow_dagger_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    dungeon_wep_vault_mace: Object.freeze({ normal: 'weapons/dungeon_wep_vault_mace_normal.webp', mr: 'weapons/dungeon_wep_vault_mace_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    gumiho_fan: Object.freeze({ normal: 'weapons/gumiho_fan_normal.webp', mr: 'weapons/gumiho_fan_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    gwibul_talisman: Object.freeze({ albedo: 'weapons/gwibul_talisman_albedo.webp', normal: 'weapons/gwibul_talisman_normal.webp', mr: 'weapons/gwibul_talisman_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    hero_jade_dao: Object.freeze({ normal: 'weapons/hero_jade_dao_normal.webp', mr: 'weapons/hero_jade_dao_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    imugi_kin_dagger: Object.freeze({ normal: 'weapons/imugi_kin_dagger_normal.webp', mr: 'weapons/imugi_kin_dagger_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    imugi_trident: Object.freeze({ normal: 'weapons/imugi_trident_normal.webp', mr: 'weapons/imugi_trident_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    jeoseung_scythe: Object.freeze({ normal: 'weapons/jeoseung_scythe_normal.webp', mr: 'weapons/jeoseung_scythe_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_abyss_blade: Object.freeze({ normal: 'weapons/midboss_wep_abyss_blade_normal.webp', mr: 'weapons/midboss_wep_abyss_blade_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_ash_poker: Object.freeze({ normal: 'weapons/midboss_wep_ash_poker_normal.webp', mr: 'weapons/midboss_wep_ash_poker_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_bamboo_sickle: Object.freeze({ normal: 'weapons/midboss_wep_bamboo_sickle_normal.webp', mr: 'weapons/midboss_wep_bamboo_sickle_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_bell_hammer: Object.freeze({ normal: 'weapons/midboss_wep_bell_hammer_normal.webp', mr: 'weapons/midboss_wep_bell_hammer_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_bloodmoon_bow: Object.freeze({ normal: 'weapons/midboss_wep_bloodmoon_bow_normal.webp', mr: 'weapons/midboss_wep_bloodmoon_bow_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_bloodstone_spear: Object.freeze({ normal: 'weapons/midboss_wep_bloodstone_spear_normal.webp', mr: 'weapons/midboss_wep_bloodstone_spear_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_bone_oar: Object.freeze({ normal: 'weapons/midboss_wep_bone_oar_normal.webp', mr: 'weapons/midboss_wep_bone_oar_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_frost_khakkhara: Object.freeze({ normal: 'weapons/midboss_wep_frost_khakkhara_normal.webp', mr: 'weapons/midboss_wep_frost_khakkhara_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_gate_greatsword: Object.freeze({ normal: 'weapons/midboss_wep_gate_greatsword_normal.webp', mr: 'weapons/midboss_wep_gate_greatsword_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_oblivion_lantern: Object.freeze({ normal: 'weapons/midboss_wep_oblivion_lantern_normal.webp', mr: 'weapons/midboss_wep_oblivion_lantern_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_obsidian_glaive: Object.freeze({ normal: 'weapons/midboss_wep_obsidian_glaive_normal.webp', mr: 'weapons/midboss_wep_obsidian_glaive_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    midboss_wep_treant_scythe: Object.freeze({ normal: 'weapons/midboss_wep_treant_scythe_normal.webp', mr: 'weapons/midboss_wep_treant_scythe_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    mudang_fan: Object.freeze({ albedo: 'weapons/mudang_fan_albedo.webp', normal: 'weapons/mudang_fan_normal.webp', mr: 'weapons/mudang_fan_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 }),
    susal_spear: Object.freeze({ albedo: 'weapons/susal_spear_albedo.webp', normal: 'weapons/susal_spear_normal.webp', mr: 'weapons/susal_spear_mr.webp', normalScale: 0.85, roughness: 1.0, metalness: 1.0 })
  })
});

export function pbrAssetUrl(relPath) {
  return new URL('../assets/pbr/' + relPath + '?v=' + CACHE_VER, import.meta.url).href;
}

export function loadLinearPbrTex(relPath) {
  if (!relPath || typeof document === 'undefined') return Promise.resolve(null);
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

export function loadSrgbPbrTex(relPath) {
  if (!relPath || typeof document === 'undefined') return Promise.resolve(null);
  if (_texCache.has(relPath)) return _texCache.get(relPath);
  const url = pbrAssetUrl(relPath);
  const p = new Promise(function (resolve) {
    _texLoader.load(
      url,
      function (tex) {
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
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
  if (entry.albedo) {
    loadSrgbPbrTex(entry.albedo).then(function (tex) {
      if (!tex || (mat.userData && mat.userData._disposed)) return;
      mat.map = tex;
      mat.needsUpdate = true;
    });
  }
  if (entry.normal && !mat.normalMap) {
    loadLinearPbrTex(entry.normal).then(function (tex) {
      if (!tex || (mat.userData && mat.userData._disposed) || mat.normalMap) return;
      mat.normalMap = tex;
      const ns = entry.normalScale != null ? entry.normalScale : 1.0;
      if (mat.normalScale && mat.normalScale.set) mat.normalScale.set(ns, ns);
      else mat.normalScale = new THREE.Vector2(ns, ns);
      mat.needsUpdate = true;
    });
  }
  if (entry.mr && !mat.roughnessMap && !mat.metalnessMap) {
    loadLinearPbrTex(entry.mr).then(function (tex) {
      if (!tex || (mat.userData && mat.userData._disposed) || mat.roughnessMap || mat.metalnessMap) return;
      mat.roughnessMap = tex;
      if (entry.metalness == null || entry.metalness > 0.01) mat.metalnessMap = tex;
      mat.roughness = entry.roughness != null ? entry.roughness : 1.0;
      mat.metalness = entry.metalness != null ? entry.metalness : 1.0;
      if (entry.aoIntensity && entry.aoIntensity > 0 && !mat.aoMap) {
        tex.channel = 0;
        mat.aoMap = tex;
        mat.aoMapIntensity = entry.aoIntensity;
      }
      mat.needsUpdate = true;
    });
  }
}
