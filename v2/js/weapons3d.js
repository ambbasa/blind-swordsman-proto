/* v2/js/weapons3d.js — v1.83 2D 일러스트 기반 Hunyuan3D 조형·핸드페인팅 3D 무기 GLB 로더 & 엠버 앤 블레이드 셰이더
   - 전 무기(주인공 비취 대도 + 몬스터 9종 무기/영물)를 실제 조각·텍스처링된 WebP GLB로 로드
   - 캐릭터 몸체와 동일한 2단 하드 툰 색면 + 선택적 발광 코어(비취/용암/홍련/도깨비불) 셰이더 적용
   - 공유 BufferGeometry(sharedGeom=true) + 인스턴스별 독립 Material, 로비·도감·전투·WeaponTrail 100% 연동 */
import * as THREE from 'three';
import { getCachedMetalStudioEnv } from './modules/metalStudioEnv.js';
import { PBR_MAP_TABLE, bindPbrMapsToMaterial } from './pbrMaps.js?v=v714';

const WEAPON_URLS = {
  hero_jade_dao:   new URL('../assets/models/weapons/hero_jade_dao.glb?v=v714', import.meta.url).href,
  dokkaebi_kanabo: new URL('../assets/models/weapons/dokkaebi_kanabo.glb?v=v714', import.meta.url).href,
  jeoseung_scythe: new URL('../assets/models/weapons/jeoseung_scythe.glb?v=v714', import.meta.url).href,
  imugi_trident:   new URL('../assets/models/weapons/imugi_trident.glb?v=v714', import.meta.url).href,
  gumiho_fan:      new URL('../assets/models/weapons/gumiho_fan.glb?v=v714', import.meta.url).href,
  imugi_kin_dagger: new URL('../assets/models/weapons/imugi_kin_dagger.glb?v=v714', import.meta.url).href,
  baekgol_glaive:  new URL('../assets/models/weapons/baekgol_glaive.glb?v=v714', import.meta.url).href,
  susal_spear:     new URL('../assets/models/weapons/susal_spear.glb?v=v714', import.meta.url).href,
  cheonyeo_flame:  new URL('../assets/models/weapons/cheonyeo_flame.glb?v=v714', import.meta.url).href,
  mudang_fan:      new URL('../assets/models/weapons/mudang_fan.glb?v=v714', import.meta.url).href,
  mudang_bell:     new URL('../assets/models/weapons/mudang_bell.glb?v=v714', import.meta.url).href,
  gwibul_talisman: new URL('../assets/models/weapons/gwibul_talisman.glb?v=v714', import.meta.url).href,
  dungeon_wep_vault_mace:      new URL('../assets/models/weapons/dungeon_wep_vault_mace.glb?v=v714', import.meta.url).href,
  dungeon_wep_furnace_axe:     new URL('../assets/models/weapons/dungeon_wep_furnace_axe.glb?v=v714', import.meta.url).href,
  dungeon_wep_archive_glaive:  new URL('../assets/models/weapons/dungeon_wep_archive_glaive.glb?v=v714', import.meta.url).href,
  dungeon_wep_archive_mirror:  new URL('../assets/models/weapons/dungeon_wep_archive_mirror.glb?v=v714', import.meta.url).href,
  dungeon_wep_flash_blade:     new URL('../assets/models/weapons/dungeon_wep_flash_blade.glb?v=v714', import.meta.url).href,
  dungeon_wep_flame_fan:       new URL('../assets/models/weapons/dungeon_wep_flame_fan.glb?v=v714', import.meta.url).href,
  dungeon_wep_frost_scythe:    new URL('../assets/models/weapons/dungeon_wep_frost_scythe.glb?v=v714', import.meta.url).href,
  dungeon_wep_frost_crystal:   new URL('../assets/models/weapons/dungeon_wep_frost_crystal.glb?v=v714', import.meta.url).href,
  dungeon_wep_poison_scythe:   new URL('../assets/models/weapons/dungeon_wep_poison_scythe.glb?v=v714', import.meta.url).href,
  dungeon_wep_shadow_dagger:   new URL('../assets/models/weapons/dungeon_wep_shadow_dagger.glb?v=v714', import.meta.url).href,
  midboss_wep_ash_poker:       new URL('../assets/models/weapons/midboss_wep_ash_poker.glb?v=v714', import.meta.url).href,
  midboss_wep_gate_greatsword: new URL('../assets/models/weapons/midboss_wep_gate_greatsword.glb?v=v714', import.meta.url).href,
  midboss_wep_bamboo_sickle:   new URL('../assets/models/weapons/midboss_wep_bamboo_sickle.glb?v=v714', import.meta.url).href,
  midboss_wep_bell_hammer:     new URL('../assets/models/weapons/midboss_wep_bell_hammer.glb?v=v714', import.meta.url).href,
  midboss_wep_frost_khakkhara: new URL('../assets/models/weapons/midboss_wep_frost_khakkhara.glb?v=v714', import.meta.url).href,
  midboss_wep_treant_scythe:    new URL('../assets/models/weapons/midboss_wep_treant_scythe.glb?v=v714', import.meta.url).href,
  midboss_wep_bloodstone_spear: new URL('../assets/models/weapons/midboss_wep_bloodstone_spear.glb?v=v714', import.meta.url).href,
  midboss_wep_bone_oar:         new URL('../assets/models/weapons/midboss_wep_bone_oar.glb?v=v714', import.meta.url).href,
  midboss_wep_bloodmoon_bow:    new URL('../assets/models/weapons/midboss_wep_bloodmoon_bow.glb?v=v714', import.meta.url).href,
  midboss_wep_abyss_blade:      new URL('../assets/models/weapons/midboss_wep_abyss_blade.glb?v=v714', import.meta.url).href,
  midboss_wep_oblivion_lantern: new URL('../assets/models/weapons/midboss_wep_oblivion_lantern.glb?v=v714', import.meta.url).href,
  midboss_wep_obsidian_glaive:  new URL('../assets/models/weapons/midboss_wep_obsidian_glaive.glb?v=v714', import.meta.url).href
};

/* 무기별 선택적 발광 셰이더 프로파일 ('jade' | 'fire' | 'flame' | 'gold' | 'talisman') */
const WEAPON_GLOW_MODE = {
  hero_jade_dao:   'jade',
  imugi_trident:   'jade',
  susal_spear:     'jade',
  dokkaebi_kanabo: 'fire',
  baekgol_glaive:  'fire',
  jeoseung_scythe: 'talisman',
  gumiho_fan:      'fire',
  imugi_kin_dagger: 'jade',
  gwibul_talisman: 'talisman',
  cheonyeo_flame:  'flame',
  mudang_fan:      'gold',
  mudang_bell:                 'gold',
  dungeon_wep_vault_mace:      'gold',
  dungeon_wep_furnace_axe:     'fire',
  dungeon_wep_archive_glaive:  'jade',
  dungeon_wep_archive_mirror:  'jade',
  dungeon_wep_flash_blade:     'jade',
  dungeon_wep_flame_fan:       'fire',
  dungeon_wep_frost_scythe:    'jade',
  dungeon_wep_frost_crystal:   'jade',
  dungeon_wep_poison_scythe:   'jade',
  dungeon_wep_shadow_dagger:   'talisman',
  midboss_wep_ash_poker:       'fire',
  midboss_wep_gate_greatsword: 'talisman',
  midboss_wep_bamboo_sickle:   'jade',
  midboss_wep_bell_hammer:     'jade',
  midboss_wep_frost_khakkhara: 'gold',
  midboss_wep_treant_scythe:    'talisman',
  midboss_wep_bloodstone_spear: 'fire',
  midboss_wep_bone_oar:         'fire',
  midboss_wep_bloodmoon_bow:    'fire',
  midboss_wep_abyss_blade:      'talisman',
  midboss_wep_oblivion_lantern: 'talisman',
  midboss_wep_obsidian_glaive:  'jade'
};

const MONSTER_ALIAS = {
  boss:      'dokkaebi_boss',
  boss_act2: 'gumiho_boss',
  boss_act3: 'jeoseung_boss',
  boss_act4: 'imugi_king_boss',
  minion:    'baekgol_skeleton',
  heavy:     'bulgasari_charger',
  stone:     'jangseung_stone'
};

/* 종별 2D 일러스트 무기 스펙 테이블
   - modelOff: 실제 조형된 손바닥(sculpted palm) 정중앙 - 본(hand_r/hand_l) 원점의 정확한 모델 좌표 오프셋!
     (몬스터 리깅 본 원점과 실제 조형 손바닥 사이의 오차를 밀리미터 단위로 보정하여 손아귀 정중앙에 밀착) */
const MONSTER_WEAPON_SPECS = {
  baekgol_skeleton: [
    {
      weaponId: 'baekgol_glaive', hand: 'hand_r',
      dirW: [0.08, 0.24, 0.97], edgeW: [0.85, 0.45, -0.22], palmY: 0.0, scaleMul: 1.08,
      modelOff: [-0.054, -0.202, 0.055],
      trail: { baseY: 0.55, tipY: 1.35, col: 0xffd2a8, tail: 0xd93220, glint: 0xff5a38, scale: 1.05 }
    }
  ],
  ash_gatekeeper_midboss: [
    {
      weaponId: 'midboss_wep_ash_poker', hand: 'hand_r',
      slotPos: [0.0082, 0.0811, -0.003], slotRotDeg: [-83.69, 59.89, 56.22], scaleMul: 1.4,
      trail: { baseY: 0.45, tipY: 1.75, col: 0xffa852, tail: 0xd92418, glint: 0xff4e24, scale: 1.50 }
    }
  ],
  gate_wraith_midboss: [
    {
      weaponId: 'midboss_wep_gate_greatsword', hand: 'hand_r',
      slotPos: [-0.0202, 0.1469, -0.0165], slotRotDeg: [-1.87, 75.3, -71.81], scaleMul: 0.988,
      trail: { baseY: 0.38, tipY: 1.82, col: 0xd69cff, tail: 0x7428b8, glint: 0xb266ff, scale: 1.52 }
    }
  ],
  bamboo_wailer_midboss: [
    {
      weaponId: 'midboss_wep_bamboo_sickle', hand: 'hand_l',
      slotPos: [-0.0095, 0.0731, -0.0228], slotRotDeg: [12.51, 1.82, -41.1], scaleMul: 1.456,
      trail: { baseY: 0.35, tipY: 1.24, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8, scale: 1.38 }
    },
    {
      weaponId: 'midboss_wep_bamboo_sickle', hand: 'hand_r',
      slotPos: [0.0106, 0.0776, -0.0195], slotRotDeg: [4.18, -31.1, 20.23], scaleMul: 1.427,
      trail: { baseY: 0.35, tipY: 1.24, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8, scale: 1.32 }
    }
  ],
  bell_pagoda_midboss: [
    {
      weaponId: 'midboss_wep_bell_hammer', hand: 'hand_r',
      slotPos: [-0.0141, 0.0931, -0.0142], slotRotDeg: [29, 61.9, -119.05], scaleMul: 1.266,
      trail: { baseY: 0.50, tipY: 1.85, col: 0x7ef5dc, tail: 0x1e9888, glint: 0x52e8c8, scale: 1.56 }
    }
  ],
  frost_monk_midboss: [
    {
      weaponId: 'midboss_wep_frost_khakkhara', hand: 'hand_r',
      slotPos: [0.0807, 0.0835, -0.1541], slotRotDeg: [-126.59, -76.22, -62.12], scaleMul: 1.345,
      trail: { baseY: 0.95, tipY: 2.15, col: 0xb8f0ff, tail: 0x3898d8, glint: 0x7ce0ff, scale: 1.48 }
    }
  ],
  gnarled_treant_midboss: [
    {
      weaponId: 'midboss_wep_treant_scythe', hand: 'hand_r',
      slotPos: [-0.0853, 0.0299, -0.0904], slotRotDeg: [129.69, 9.04, 135.52], scaleMul: 1.474,
      trail: { baseY: 0.90, tipY: 2.15, col: 0xd69cff, tail: 0x7428b8, glint: 0xb266ff, scale: 1.54 }
    }
  ],
  bloodstone_priest_midboss: [
    {
      weaponId: 'midboss_wep_bloodstone_spear', hand: 'hand_r',
      slotPos: [0.0731, -0.0021, 0.0678], slotRotDeg: [-41.93, -24.67, 41.41], scaleMul: 1.451,
      trail: { baseY: 1.05, tipY: 2.25, col: 0xff8266, tail: 0xc81818, glint: 0xff3a24, scale: 1.52 }
    }
  ],
  bone_ferryman_midboss: [
    {
      weaponId: 'midboss_wep_bone_oar', hand: 'hand_r',
      slotPos: [-0.3662, 0.1357, -0.9043], slotRotDeg: [-176.02, 63.56, -83.88], scaleMul: 1.428,
      trail: { baseY: 0.85, tipY: 2.20, col: 0xff9452, tail: 0xd92418, glint: 0xff4e24, scale: 1.50 }
    }
  ],
  bloodmoon_archer_midboss: [
    {
      weaponId: 'midboss_wep_bloodmoon_bow', hand: 'hand_l',
      slotPos: [-0.0178, 0.0574, 0.0261], slotRotDeg: [30.12, -46.64, -68.98], scaleMul: 1.418,
      trail: { baseY: 0.25, tipY: 1.55, col: 0xff7c66, tail: 0xc01820, glint: 0xff3a2e, scale: 1.38 }
    }
  ],
  abyss_warden_midboss: [
    {
      weaponId: 'midboss_wep_abyss_blade', hand: 'hand_r',
      slotPos: [-0.0039, 0.0653, -0.0382], slotRotDeg: [151.99, 41.96, 143.51], scaleMul: 1.333,
      trail: { baseY: 0.50, tipY: 1.85, col: 0xd496ff, tail: 0x7624c8, glint: 0xb45cff, scale: 1.54 }
    }
  ],
  oblivion_oar_midboss: [
    {
      weaponId: 'midboss_wep_oblivion_lantern', hand: 'hand_r',
      slotPos: [0.0283, -0.0019, -0.4956], slotRotDeg: [-81.97, -82.77, 9.45], scaleMul: 1.224,
      trail: { baseY: 1.05, tipY: 2.30, col: 0xce94ff, tail: 0x6e28be, glint: 0xa858ff, scale: 1.50 }
    }
  ],
  obsidian_general_midboss: [
    {
      weaponId: 'midboss_wep_obsidian_glaive', hand: 'hand_r',
      slotPos: [-0.0999, 0.0879, -0.3838], slotRotDeg: [-21.21, -67.55, 61.74], scaleMul: 1.343,
      trail: { baseY: 0.95, tipY: 2.25, col: 0x8af6e2, tail: 0x1c9c8e, glint: 0x52ecd0, scale: 1.56 }
    }
  ],
  dokkaebi_boss: [
    {
      weaponId: 'dokkaebi_kanabo', hand: 'hand_r',
      slotPos: [-0.0329, 0.0859, -0.2284], slotRotDeg: [155.45, 59.89, 135.23], scaleMul: 1.168,
      trail: { baseY: 0.45, tipY: 1.72, col: 0xffd680, tail: 0xe0301c, glint: 0xff6238, scale: 1.55 }
    }
  ],
  dungeon_vault: [
    {
      weaponId: 'dungeon_wep_vault_mace', hand: 'hand_r',
      slotPos: [0.1233, 0.0205, -0.2915], slotRotDeg: [82.64, 62.22, 178.39], scaleMul: 1.165,
      trail: { baseY: 0.55, tipY: 1.85, col: 0xffe484, tail: 0xd98a1e, glint: 0xffd24a, scale: 1.60 }
    }
  ],
  dungeon_furnace: [
    {
      weaponId: 'dungeon_wep_furnace_axe', hand: 'hand_r',
      slotPos: [-0.0006, 0.0999, 0.0291], slotRotDeg: [-106.38, -42.23, -21.41], scaleMul: 1.662,
      trail: { baseY: 0.60, tipY: 1.78, col: 0xffa852, tail: 0xd92818, glint: 0xff5a24, scale: 1.68 }
    }
  ],
  dungeon_archive: [
    {
      weaponId: 'dungeon_wep_archive_glaive', hand: 'hand_r',
      slotPos: [0.2157, -0.037, -0.5051], slotRotDeg: [-83.34, 2.25, -13.84], scaleMul: 1.492,
      trail: { baseY: 1.15, tipY: 2.35, col: 0x8ef5e4, tail: 0x1e9888, glint: 0x52e8c8, scale: 1.50 }
    },
    {
      weaponId: 'dungeon_wep_archive_mirror', hand: 'hand_l',
      slotPos: [-0.0836, 0.0193, -0.0631], slotRotDeg: [-140.54, -5.01, 28.92], scaleMul: 1.477,
      anim: 'pulse'
    }
  ],
  dungeon_trial_flash: [
    {
      weaponId: 'dungeon_wep_flash_blade', hand: 'hand_l',
      slotPos: [-0.0079, -0.0327, -0.0658], slotRotDeg: [-96.41, -24.71, -57.07], scaleMul: 1.632,
      trail: { baseY: 0.30, tipY: 1.42, col: 0xd2f6ff, tail: 0x48a8e8, glint: 0x8ce4ff, scale: 1.42 }
    },
    {
      weaponId: 'dungeon_wep_flash_blade', hand: 'hand_r',
      slotPos: [0.0286, 0.0046, -0.069], slotRotDeg: [-77.97, 11.91, 51.19], scaleMul: 1.632,
      trail: { baseY: 0.30, tipY: 1.38, col: 0xd2f6ff, tail: 0x48a8e8, glint: 0x8ce4ff, scale: 1.32 }
    }
  ],
  dungeon_trial_flame: [
    {
      weaponId: 'dungeon_wep_flame_fan', hand: 'hand_l',
      slotPos: [0.0017, 0.1003, -0.0276], slotRotDeg: [-175.4, -66.85, -151.21], scaleMul: 1.645,
      trail: { baseY: 0.14, tipY: 0.72, col: 0xffa852, tail: 0xd92418, glint: 0xff4e24, scale: 1.38 }
    },
    {
      weaponId: 'dungeon_wep_flame_fan', hand: 'hand_r',
      slotPos: [-0.0046, 0.0991, -0.0286], slotRotDeg: [-148.47, 73.68, 137.77], scaleMul: 1.645,
      trail: { baseY: 0.14, tipY: 0.72, col: 0xffa852, tail: 0xd92418, glint: 0xff4e24, scale: 1.38 }
    }
  ],
  dungeon_trial_frost: [
    {
      weaponId: 'dungeon_wep_frost_scythe', hand: 'hand_r',
      slotPos: [-0.1097, 0.4419, -0.277], slotRotDeg: [-43.81, 31.36, 15.39], scaleMul: 1.048,
      trail: { baseY: 1.10, tipY: 1.62, tipZ: 0.74, col: 0xc2f4ff, tail: 0x3898d8, glint: 0x7ce0ff, scale: 1.56 }
    },
    {
      weaponId: 'dungeon_wep_frost_crystal', hand: 'hand_l',
      slotPos: [-0.0974, 0.0034, -0.0731], slotRotDeg: [-146.79, -11.42, 36.8], scaleMul: 1.594,
      anim: 'pulse'
    }
  ],
  dungeon_trial_poison: [
    {
      weaponId: 'dungeon_wep_poison_scythe', hand: 'hand_r',
      slotPos: [0.0035, 0.1792, -0.0305], slotRotDeg: [-30.96, 20.72, -1.1], scaleMul: 1.223,
      trail: { baseY: 0.95, tipY: 1.54, tipZ: 0.62, col: 0xa4ff68, tail: 0x2ca828, glint: 0x62f042, scale: 1.58 }
    }
  ],
  dungeon_trial_shadow: [
    {
      weaponId: 'dungeon_wep_shadow_dagger', hand: 'hand_l',
      slotPos: [-0.0053, 0.07, 0.0078], slotRotDeg: [-79.95, -12.84, 171.08], scaleMul: 1.772,
      trail: { baseY: 0.16, tipY: 0.72, col: 0xdc9eff, tail: 0x7428b8, glint: 0xb266ff, scale: 1.24 }
    },
    {
      weaponId: 'dungeon_wep_shadow_dagger', hand: 'hand_r',
      slotPos: [0.0504, 0.0534, -0.0385], slotRotDeg: [30.47, 72.45, -5.4], scaleMul: 1.772,
      trail: { baseY: 0.16, tipY: 0.72, col: 0xdc9eff, tail: 0x7428b8, glint: 0xb266ff, scale: 1.24 }
    }
  ],
  susal_ghost: [
    {
      weaponId: 'susal_spear', hand: 'hand_r',
      dirW: [0.06, 0.16, 0.98], edgeW: [0.85, 0.50, -0.12], palmY: 0.0, scaleMul: 1.05,
      modelOff: [-0.007, -0.055, 0.194],
      trail: { baseY: 0.55, tipY: 1.36, col: 0xd0fff8, tail: 0x20bca8, glint: 0x72fff0, scale: 1.10 }
    }
  ],
  gumiho_boss: [
    {
      weaponId: 'gumiho_fan', hand: 'hand_l',
      slotPos: [0.008, 0.0824, -0.0118], slotRotDeg: [-168.88, -40.19, -127.6], scaleMul: 1.645,
      trail: { baseY: 0.14, tipY: 0.72, col: 0xffa852, tail: 0xd92418, glint: 0xff4e24, scale: 1.42 }
    },
    {
      weaponId: 'gumiho_fan', hand: 'hand_r',
      slotPos: [-0.0051, 0.0737, -0.0115], slotRotDeg: [178.49, 38.66, 150.24], scaleMul: 1.645,
      trail: { baseY: 0.14, tipY: 0.72, col: 0xffa852, tail: 0xd92418, glint: 0xff4e24, scale: 1.42 }
    }
  ],
  jeoseung_boss: [
    {
      weaponId: 'jeoseung_scythe', hand: 'hand_r',
      slotPos: [0.0037, 0.0467, -0.4355], slotRotDeg: [-82.27, -58.03, 2.93], scaleMul: 1.267,
      trail: { baseY: 1.15, tipY: 1.56, tipZ: 0.82, col: 0xd8a8ff, tail: 0x6b28b8, glint: 0xb266ff, scale: 1.65 }
    }
  ],
  imugi_kin: [
    {
      weaponId: 'imugi_kin_dagger', hand: 'hand_r',
      dirW: [0.24, 0.28, 0.93], edgeW: [0.88, 0.35, -0.32], palmY: 0.0, scaleMul: 1.12,
      modelOff: [0.0242, -0.1677, 0.0405],
      trail: { baseY: 0.16, tipY: 0.76, col: 0x8ef5e4, tail: 0x1ca898, glint: 0x62ffe4, scale: 1.28 }
    },
    {
      weaponId: 'imugi_kin_dagger', hand: 'hand_l',
      dirW: [-0.24, 0.28, 0.93], edgeW: [-0.88, 0.35, -0.32], palmY: 0.0, scaleMul: 1.12,
      modelOff: [-0.0300, -0.1671, 0.0338],
      trail: { baseY: 0.16, tipY: 0.76, col: 0x8ef5e4, tail: 0x1ca898, glint: 0x62ffe4, scale: 1.28 }
    }
  ],
  imugi_king_boss: [
    {
      weaponId: 'imugi_trident', hand: 'hand_r',
      slotPos: [0.0951, 0.1369, -0.0681], slotRotDeg: [-25.24, -21.9, -23.27], scaleMul: 1.2,
      trail: { baseY: 0.55, tipY: 1.44, col: 0xa4fff0, tail: 0x1ca898, glint: 0x62ffe4, scale: 1.75 }
    }
  ],
  mudang_wraith: [
    {
      weaponId: 'mudang_fan', hand: 'hand_r',
      dirW: [0.18, 0.38, 0.90], edgeW: [0.18, -0.90, 0.38], palmY: 0.0, scaleMul: 1.04,
      modelOff: [-0.034, -0.095, 0.121],
      trail: { baseY: 0.12, tipY: 0.64, col: 0xfff0b2, tail: 0xd98a22, glint: 0xffd25a, scale: 0.95 }
    },
    {
      weaponId: 'mudang_bell', hand: 'hand_l',
      dirW: [-0.06, 0.92, 0.38], edgeW: [0.0, -0.38, 0.92], palmY: 0.0, scaleMul: 1.02,
      modelOff: [0.032, -0.097, 0.115],
      anim: 'sway'
    }
  ],
  gwibul_bomber: [
    {
      weaponId: 'gwibul_talisman', hand: 'hand_r',
      /* 2D 일러스트 고증(앞으로 뻗은 우측 손 hand_r) 손끝에 매달린 붉은 화염 부적 */
      dirW: [0.04, 0.86, 0.50], edgeW: [0.25, -0.48, 0.84], palmY: 0.0, scaleMul: 1.08,
      modelOff: [0.011, -0.127, 0.191],
      hoverW: [0.04, -0.04, 0.06], anim: 'pulse'
    }
  ],
  cheonyeo_ghost: [
    {
      weaponId: 'cheonyeo_flame', hand: 'hand_r',
      /* 2D 일러스트 고증(앞으로 뻗은 우측 손 hand_r) 손바닥 위 허공에 떠도는 360도 입체 청백 도깨비불 */
      dirW: [0.0, 0.94, 0.34], edgeW: [0.20, -0.34, 0.92], palmY: 0.0, scaleMul: 1.06,
      modelOff: [-0.171, -0.121, 0.102],
      hoverW: [0.06, 0.18, 0.08], anim: 'float'
    }
  ]
};

let gltfLoaderPromise = null;
const weaponSources = {};
const weaponPendings = {};

function ensureWeaponLoader() {
  if (gltfLoaderPromise) return gltfLoaderPromise;
  gltfLoaderPromise = Promise.all([
    import('../vendor/addons/loaders/GLTFLoader.js'),
    import('../vendor/addons/libs/meshopt_decoder.module.js')
  ]).then(function (m) {
    const loader = new m[0].GLTFLoader();
    if (m[1] && m[1].MeshoptDecoder) loader.setMeshoptDecoder(m[1].MeshoptDecoder);
    return loader;
  }).catch(function (e) {
    gltfLoaderPromise = null;
    throw e;
  });
  return gltfLoaderPromise;
}

export function preloadWeaponGlb(weaponId) {
  const url = WEAPON_URLS[weaponId];
  if (!url) return Promise.resolve(null);
  if (weaponSources[weaponId]) return Promise.resolve(weaponSources[weaponId]);
  if (weaponPendings[weaponId]) return weaponPendings[weaponId];
  weaponPendings[weaponId] = ensureWeaponLoader().then(function (loader) {
    return loader.loadAsync(url).then(function (gltf) {
      weaponSources[weaponId] = gltf;
      return gltf;
    });
  }).catch(function (e) {
    console.warn('[심안] 무기 GLB 로드 실패:', weaponId, e);
    weaponPendings[weaponId] = null;
    return null;
  });
  return weaponPendings[weaponId];
}

export function preloadWeaponsForSpecies(species) {
  const key = MONSTER_ALIAS[species] || species;
  const specs = MONSTER_WEAPON_SPECS[key];
  if (!specs || !specs.length) return Promise.resolve(null);
  return Promise.all(specs.map(function (sp) { return preloadWeaponGlb(sp.weaponId); }));
}

export function styleWeaponMaterial(srcMat, weaponId) {
  const mode = WEAPON_GLOW_MODE[weaponId] || 'gold';
  const hasMap = !!(srcMat && srcMat.map);
  const hasNormal = !!(srcMat && srcMat.normalMap);
  const hasRough = !!(srcMat && srcMat.roughnessMap);
  const hasMetal = !!(srcMat && srcMat.metalnessMap);
  const hasEmissiveMap = !!(srcMat && srcMat.emissiveMap);
  const baseCol = (!hasMap && srcMat && srcMat.color) ? srcMat.color.clone() : new THREE.Color(0xffffff);
  const bodyGlow = hasMap && mode !== 'flame' && mode !== 'talisman';
  const srcEmCol = (srcMat && srcMat.emissive) ? srcMat.emissive.clone() : null;
  const srcHasEmCol = !!(srcEmCol && (srcEmCol.r + srcEmCol.g + srcEmCol.b > 0.01));
  const emCol = (hasMap && (mode === 'flame' || mode === 'talisman'))
    ? new THREE.Color(0xffffff)
    : (hasEmissiveMap
      ? (srcHasEmCol ? srcEmCol : new THREE.Color(0xffffff))
      : ((!hasMap && srcEmCol) ? srcEmCol : new THREE.Color(bodyGlow ? 0x000000 : 0xffffff)));
  const emInt = (hasMap && (mode === 'flame' || mode === 'talisman'))
    ? (mode === 'flame' ? 0.85 : 0.72)
    : (hasEmissiveMap
      ? ((srcMat && typeof srcMat.emissiveIntensity === 'number' && srcMat.emissiveIntensity > 0) ? srcMat.emissiveIntensity : 0.65)
      : (!hasMap ? (emCol.r + emCol.g + emCol.b > 0.05 ? 0.78 : 0.0) : 0.0));
  const metalness = (hasMetal || !hasMap) && srcMat && typeof srcMat.metalness === 'number'
    ? srcMat.metalness
    : (hasMetal ? 1.0 : ((mode === 'flame' || mode === 'talisman') ? 0.0 : 0.96));
  const roughness = (hasRough || !hasMap) && srcMat && typeof srcMat.roughness === 'number'
    ? srcMat.roughness
    : (hasRough ? 1.0 : ((mode === 'flame' || mode === 'talisman') ? 0.52 : 0.20));
  const mat = new THREE.MeshStandardMaterial({
    color: baseCol,
    map: hasMap ? srcMat.map : null,
    normalMap: hasNormal ? srcMat.normalMap : null,
    normalScale: hasNormal && srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: hasRough ? srcMat.roughnessMap : null,
    metalnessMap: hasMetal ? srcMat.metalnessMap : null,
    metalness: metalness,
    roughness: roughness,
    emissive: emCol,
    emissiveMap: hasEmissiveMap ? srcMat.emissiveMap : ((hasMap && (mode === 'flame' || mode === 'talisman')) ? srcMat.map : null),
    emissiveIntensity: hasEmissiveMap ? emInt : ((hasMap && (mode === 'flame' || mode === 'talisman')) ? emInt : (!hasMap ? emInt : 0.0))
  });
  if (mat.map) {
    mat.map.anisotropy = 4;
    mat.map.minFilter = THREE.LinearMipmapLinearFilter;
    mat.map.magFilter = THREE.LinearFilter;
  }
  mat.name = 'WeaponMat_' + weaponId;
  const hasEmbeddedPbr = hasNormal && hasRough && hasMetal && hasEmissiveMap;
  if (!hasEmbeddedPbr && PBR_MAP_TABLE.weapons && PBR_MAP_TABLE.weapons[weaponId]) {
    bindPbrMapsToMaterial(mat, PBR_MAP_TABLE.weapons[weaponId]);
  }
  mat.userData.baseColor = mat.color.clone();
  mat.userData.baseEmissive = mat.emissive.clone();
  mat.userData.baseEmissiveInt = mat.emissiveIntensity;
  mat.userData.uCleanAlpha = { value: 1.0 };
  mat.userData.uTime = { value: 0.0 };
  mat.userData.uFlowCol = { value: new THREE.Color(mode === 'jade' ? 0x46f0d0 : (mode === 'fire' ? 0xff6a2c : (mode === 'flame' ? 0x7ce8ff : (mode === 'talisman' ? 0xff4c58 : 0xe8c468)))) };
  mat.userData.uFlowStrength = { value: mode === 'jade' ? 0.85 : (mode === 'flame' ? 1.0 : 0.72) };
  mat.userData.baseFlowCol = mat.userData.uFlowCol.value.clone();
  mat.userData.baseFlowStrength = mat.userData.uFlowStrength.value;
  mat.customProgramCacheKey = function () { return 'weapon-pbr-clean-v592-' + mode; };

  let glowExpr = '0.0';
  if (mode === 'jade') {
    /* 비취·백옥 균열 및 별빛 플레어 픽셀만 선명하게 자체 발광 */
    glowExpr = 'max(smoothstep(0.70, 0.90, max(texC.r, max(texC.g, texC.b))), smoothstep(0.36, 0.65, texC.g - texC.r * 0.65) * 0.72)';
  } else if (mode === 'fire') {
    /* 도깨비 용암 균열·백골 불씨·저승사자 진홍 삼각 코어만 선명하게 발광 */
    glowExpr = 'max(smoothstep(0.76, 0.94, min(texC.r, min(texC.g, texC.b))), smoothstep(0.28, 0.56, texC.r - texC.b * 1.15) * smoothstep(0.45, 0.78, texC.r))';
  } else if (mode === 'talisman') {
    glowExpr = '0.62 + 0.35 * smoothstep(0.50, 0.85, texC.r)';
  } else if (mode === 'flame') {
    glowExpr = '0.78 + 0.32 * smoothstep(0.65, 0.95, texC.b)';
  } else if (mode === 'gold') {
    glowExpr = 'smoothstep(0.72, 0.94, texC.r * 0.6 + texC.g * 0.4) * 0.55';
  }

  mat.onBeforeCompile = function (shader) {
    shader.uniforms.uCleanAlpha = mat.userData.uCleanAlpha;
    shader.uniforms.uTime = mat.userData.uTime;
    shader.uniforms.uFlowCol = mat.userData.uFlowCol;
    shader.uniforms.uFlowStrength = mat.userData.uFlowStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWepLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWepLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCleanAlpha;\nuniform float uTime;\nuniform vec3 uFlowCol;\nuniform float uFlowStrength;\nvarying vec3 vWepLocal;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat wepGrain=0.5+0.5*sin(vWepLocal.y*42.0+sin(vWepLocal.x*19.0+vWepLocal.z*23.0)*2.4);float wepPatina=0.5+0.5*sin(vWepLocal.x*11.0-vWepLocal.z*13.0)*cos(vWepLocal.y*8.5);float wepEdgeF=pow(1.0-max(dot(normalize(vNormal),normalize(vViewPosition)),0.0),2.1);float wepBladeZone=smoothstep(0.10,0.45,vWepLocal.y);roughnessFactor=clamp(roughnessFactor+(wepPatina-0.5)*0.24+(wepGrain-0.5)*0.10-wepEdgeF*0.16*wepBladeZone,0.12,0.92);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=clamp(metalnessFactor+wepEdgeF*0.12*wepBladeZone-(1.0-wepBladeZone)*0.08*wepPatina,0.0,1.0);')
      .replace(
        '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n' +
      'vec3 texC = diffuseColor.rgb;\n' +
      'float coreGlow = clamp(' + glowExpr + ', 0.0, 1.0);\n' +
      'float bladeMask = smoothstep(0.08, 0.42, vWepLocal.y);\n' +
      'float flowWave = 0.5 + 0.5 * sin(vWepLocal.y * 9.5 - uTime * 5.2 + vWepLocal.x * 4.0);\n' +
      'float flowStreak = pow(flowWave, 3.2) * bladeMask;\n' +
      'totalEmissiveRadiance += uFlowCol * (coreGlow * 0.48 + flowStreak * (0.18 + coreGlow * 0.45)) * uFlowStrength;'
    )
      .replace(
        '#include <dithering_fragment>',
      '#include <dithering_fragment>\n' +
      'if (gl_FragColor.a >= 0.999) gl_FragColor.a = uCleanAlpha;'
    );
  };
  return mat;
}

function cloneWeaponInstance(weaponId, castShadow) {
  const gltf = weaponSources[weaponId];
  if (!gltf || !gltf.scene) return null;
  const root = gltf.scene.clone(true);
  const meshes = [];
  root.traverse(function (o) {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = !!castShadow;
    o.userData.sharedGeom = true;
    const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
    const styledMat = styleWeaponMaterial(srcMat, weaponId);
    o.material = styledMat;
    const wMode = WEAPON_GLOW_MODE[weaponId] || 'gold';
    if (wMode !== 'flame' && wMode !== 'talisman') {
      const preEnv = getCachedMetalStudioEnv();
      if (preEnv) {
        styledMat.envMap = preEnv;
        styledMat.envMapIntensity = 0.92;
      }
    }
    o.name = 'Weapon_' + weaponId;
    meshes.push(o);
  });
  return { root: root, meshes: meshes };
}

/* ============================================================================
   1. 주인공 2D 일러스트 고증 3D 비취 대도 (hero_jade_dao.glb)
   ============================================================================ */
const HERO_GRIP_LOCAL = new THREE.Vector3(-0.0509, -0.0009, 0.0845);
const HERO_SLOT_ROT_DEG = [2.28, -53.01, -61.88];

export function attachHeroGreatDao3D(scene, swordMeshes, allMeshes) {
  let handR = null;
  scene.traverse(function (o) {
    if (o.isBone && o.name === 'hand_r') handR = o;
    if (o.isMesh && /hero_sword/i.test(o.name)) o.visible = false;
  });
  if (!handR) return null;
  if (Array.isArray(swordMeshes)) swordMeshes.length = 0;

  const slot = new THREE.Group();
  slot.name = 'Hero_GreatDao_v183';
  slot.position.copy(HERO_GRIP_LOCAL);
  slot.rotation.set(
    THREE.MathUtils.degToRad(HERO_SLOT_ROT_DEG[0]),
    THREE.MathUtils.degToRad(HERO_SLOT_ROT_DEG[1]),
    THREE.MathUtils.degToRad(HERO_SLOT_ROT_DEG[2]),
    'XYZ'
  );
  slot.scale.setScalar(1);
  handR.add(slot);

  const populate = function () {
    const inst = cloneWeaponInstance('hero_jade_dao', true);
    if (!inst) return;
    slot.add(inst.root);
    for (let i = 0; i < inst.meshes.length; i++) {
      if (Array.isArray(swordMeshes)) swordMeshes.push(inst.meshes[i]);
      if (Array.isArray(allMeshes)) allMeshes.push(inst.meshes[i]);
    }
  };

  if (weaponSources.hero_jade_dao) {
    populate();
  } else {
    preloadWeaponGlb('hero_jade_dao').then(function (g) { if (g) populate(); });
  }

  return {
    group: slot,
    baseLocal: new THREE.Vector3(0, 0.14, 0.04),
    tipLocal: new THREE.Vector3(0, 1.44, 0.04)
  };
}

/* ============================================================================
   2. 몬스터 9종 2D 일러스트 고증 3D 무기 GLB 장착
   ============================================================================ */
const _qHandW = new THREE.Quaternion();
const _qHandInv = new THREE.Quaternion();
const _mBasis = new THREE.Matrix4();
const _qDesW = new THREE.Quaternion();
const _vX = new THREE.Vector3();
const _vY = new THREE.Vector3();
const _vZ = new THREE.Vector3();

function mountSlotOnHand(handBone, slot, targetH, fitScale, sp) {
  if (sp.slotPos && sp.slotRotDeg) {
    slot.position.set(sp.slotPos[0], sp.slotPos[1], sp.slotPos[2]);
    slot.rotation.set(
      THREE.MathUtils.degToRad(sp.slotRotDeg[0]),
      THREE.MathUtils.degToRad(sp.slotRotDeg[1]),
      THREE.MathUtils.degToRad(sp.slotRotDeg[2]),
      'XYZ'
    );
    const s = (targetH * (sp.scaleMul != null ? sp.scaleMul : 1.0)) / (2.4 * Math.max(1e-4, fitScale));
    slot.scale.setScalar(s);
    handBone.add(slot);
    return;
  }
  handBone.getWorldQuaternion(_qHandW);
  _qHandInv.copy(_qHandW).invert();

  _vY.set(sp.dirW[0], sp.dirW[1], sp.dirW[2]).normalize();
  _vZ.set(sp.edgeW[0], sp.edgeW[1], sp.edgeW[2]);
  _vZ.addScaledVector(_vY, -_vZ.dot(_vY));
  if (_vZ.lengthSq() < 1e-5) _vZ.set(0, 0, 1);
  _vZ.normalize();
  _vX.crossVectors(_vY, _vZ).normalize();
  _mBasis.makeBasis(_vX, _vY, _vZ);
  _qDesW.setFromRotationMatrix(_mBasis);

  slot.quaternion.copy(_qHandInv).multiply(_qDesW);
  const s = (targetH * (sp.scaleMul != null ? sp.scaleMul : 1.0)) / (2.4 * Math.max(1e-4, fitScale));
  slot.scale.setScalar(s);

  slot.position.set(0, sp.palmY != null ? sp.palmY : 0.065, 0);
  if (sp.modelOff) {
    const mLoc = new THREE.Vector3(sp.modelOff[0], sp.modelOff[1], sp.modelOff[2]).applyQuaternion(_qHandInv);
    slot.position.add(mLoc);
  }
  if (sp.hoverW) {
    const loc = new THREE.Vector3(sp.hoverW[0], sp.hoverW[1], sp.hoverW[2])
      .multiplyScalar(1 / Math.max(1e-4, fitScale))
      .applyQuaternion(_qHandInv);
    slot.position.add(loc);
  }
  handBone.add(slot);
}

export function attachMonsterWeapon3D(scene, species, targetH, fitScale) {
  const key = MONSTER_ALIAS[species] || species;
  const specs = MONSTER_WEAPON_SPECS[key];
  if (!specs || !specs.length) return null;

  const bones = {};
  scene.traverse(function (o) {
    if (o.isBone && (o.name === 'hand_r' || o.name === 'hand_l')) bones[o.name] = o;
  });
  scene.updateMatrixWorld(true);

  const weaponMeshes = [], weaponSlots = [];
  const animList = [];
  let primaryTrail = null;
  let cleanAlphaVal = 1.0;
  const castShadow = /_boss$|^boss|^dungeon_/.test(key);

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const bone = bones[sp.hand];
    if (!bone) continue;
    const slot = new THREE.Group();
    slot.name = 'WeaponSlot_' + sp.weaponId;
    mountSlotOnHand(bone, slot, targetH, fitScale, sp); weaponSlots.push(slot);

    const mountMesh = (function (wid, targetSlot, animType) {
      return function () {
        const inst = cloneWeaponInstance(wid, castShadow);
        if (!inst) return;
        targetSlot.add(inst.root);
        for (let j = 0; j < inst.meshes.length; j++) {
          const wm = inst.meshes[j];
          if (wm && wm.material && wm.material.userData && wm.material.userData.uCleanAlpha) {
            wm.material.userData.uCleanAlpha.value = cleanAlphaVal;
          }
          weaponMeshes.push(wm);
        }
        if (animType) animList.push({ type: animType, target: inst.root, phase: Math.random() * 6.28 });
      };
    })(sp.weaponId, slot, sp.anim || null);

    if (weaponSources[sp.weaponId]) {
      mountMesh();
    } else {
      preloadWeaponGlb(sp.weaponId).then(function (g) { if (g) mountMesh(); });
    }

    if (!primaryTrail && sp.trail) {
      primaryTrail = {
        anchor: slot,
        baseLocal: new THREE.Vector3(0, sp.trail.baseY, 0),
        tipLocal: new THREE.Vector3(0, sp.trail.tipY, sp.trail.tipZ || 0),
        col: sp.trail.col,
        tail: sp.trail.tail,
        glint: sp.trail.glint,
        scale: sp.trail.scale
      };
    }
  }

  return {
    weaponMeshes: weaponMeshes,
    animList: animList,
    primaryTrail: primaryTrail, weaponSlots: weaponSlots,
    setCleanAlpha: function (v) {
      cleanAlphaVal = v;
      for (let j = 0; j < weaponMeshes.length; j++) {
        const wm = weaponMeshes[j];
        if (wm && wm.material && wm.material.userData && wm.material.userData.uCleanAlpha) {
          wm.material.userData.uCleanAlpha.value = v;
        }
      }
    }
  };
}

export function tickWeaponFx3D(weaponFx, dt) {
  if (!weaponFx || !weaponFx.animList || !weaponFx.animList.length) return;
  for (let i = 0; i < weaponFx.animList.length; i++) {
    const a = weaponFx.animList[i];
    a.phase += dt * 3.4;
    if (!a.target) continue;
    if (a.type === 'pulse') {
      const s = 1.0 + 0.06 * Math.sin(a.phase * 1.4);
      a.target.scale.set(s, s, s);
      a.target.rotation.z = Math.sin(a.phase) * 0.08;
    } else if (a.type === 'float') {
      a.target.rotation.y += dt * 1.8;
      a.target.position.y = Math.sin(a.phase * 1.3) * 0.035;
      const s = 1.0 + 0.08 * Math.sin(a.phase * 1.9);
      a.target.scale.set(s, 1.0 + 0.12 * Math.cos(a.phase * 1.7), s);
    } else if (a.type === 'sway') {
      a.target.rotation.z = Math.sin(a.phase * 1.5) * 0.10;
    }
  }
}

/* ============================================================================
   3. 우측 하단 '참' 게이지 HUD용 3D 처녀귀신 도깨비불 (cheonyeo_flame.glb)
   ============================================================================ */
export function createCleaveFlameHud3D() {
  const hudScene = new THREE.Scene();
  const hudCam = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  hudCam.position.set(0, 0.06, 3.0);
  hudCam.lookAt(0, 0, 0);

  const hemi = new THREE.HemisphereLight(0xdff8ff, 0x1a384a, 1.35);
  const dir = new THREE.DirectionalLight(0xffffff, 1.35);
  dir.position.set(-1.4, 2.2, 2.4);
  const rim = new THREE.PointLight(0x38f2c8, 2.6, 6);
  rim.position.set(0.9, -0.4, -1.2);
  hudScene.add(hemi, dir, rim);

  const flamePivot = new THREE.Group();
  hudScene.add(flamePivot);

  const uniforms = {
    uChargePct: { value: 0.0 },
    uTime: { value: 0.0 },
    uYMin: { value: -0.5 },
    uYMax: { value: 0.5 },
    uFull: { value: 0.0 }
  };

  /* 100% 가득 찼을 때 이글거리며 피어오르는 3D 불티 6개 (Zero-GC) */
  const sparkGeo = new THREE.SphereGeometry(0.038, 6, 6);
  const sparks = [];
  for (let i = 0; i < 6; i++) {
    const smat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xd8fff4 : 0x38f5c8, transparent: true, opacity: 0.85 });
    const sp = new THREE.Mesh(sparkGeo, smat);
    sp.visible = false;
    hudScene.add(sp);
    sparks.push({ mesh: sp, mat: smat, phase: i * 1.047, radius: 0.42 + (i % 3) * 0.1, speed: 1.5 + (i % 2) * 0.45 });
  }

  let ready = false;
  let loading = false;

  function buildMeshFromGlb(gltf) {
    if (!gltf || !gltf.scene || ready) return;
    const root = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(0.001, size.x, size.y, size.z);
    const normScale = 1.38 / maxDim;

    root.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);
    root.scale.setScalar(normScale);

    /* 로컬 Y 범위 계산 (아래에서 위로 게이지 채움용) */
    let yMin = Infinity, yMax = -Infinity;
    const vTmp = new THREE.Vector3();
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const pos = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i);
          if (vTmp.y < yMin) yMin = vTmp.y;
          if (vTmp.y > yMax) yMax = vTmp.y;
        }
      }
      o.frustumCulled = false;
      o.castShadow = false;
      o.userData.sharedGeom = true;
      const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: (srcMat && srcMat.map) ? srcMat.map : null,
        roughness: 0.36,
        metalness: 0.0,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: (srcMat && srcMat.map) ? srcMat.map : null,
        emissiveIntensity: 0.92,
        transparent: true,
        depthWrite: true
      });
      if (mat.map) {
        mat.map.anisotropy = 4;
        mat.map.minFilter = THREE.LinearMipmapLinearFilter;
        mat.map.magFilter = THREE.LinearFilter;
      }
      mat.customProgramCacheKey = function () { return 'cleave-hud-flame-v377'; };
      mat.onBeforeCompile = function (shader) {
        shader.uniforms.uChargePct = uniforms.uChargePct;
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uYMin = uniforms.uYMin;
        shader.uniforms.uYMax = uniforms.uYMax;
        shader.uniforms.uFull = uniforms.uFull;
        shader.vertexShader = 'varying float vLocalY;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvLocalY = position.y;'
        );
        shader.fragmentShader =
          'uniform float uChargePct;\nuniform float uTime;\nuniform float uYMin;\nuniform float uYMax;\nuniform float uFull;\nvarying float vLocalY;\n' +
          shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            'vec3 vn = normalize(vNormal);\n' +
            'vec3 vv = normalize(vViewPosition);\n' +
            'float ndl = dot(vn, normalize(vec3(-0.55, 0.65, 0.52)));\n' +
            'float ndlFw = max(0.09, fwidth(ndl) * 1.45);\n' +
            'float toonBand = smoothstep(-ndlFw, ndlFw, ndl);\n' +
            'vec3 texC = gl_FragColor.rgb;\n' +
            'float coreGlow = clamp(0.78 + 0.32 * smoothstep(0.65, 0.95, texC.b), 0.0, 1.0);\n' +
            'vec3 shaded = texC * mix(vec3(0.76, 0.80, 0.88), vec3(1.04, 1.02, 0.99), toonBand);\n' +
            'float fres = 1.0 - clamp(abs(dot(vn, vv)), 0.0, 1.0);\n' +
            'float fresFw = max(0.07, fwidth(fres) * 1.80);\n' +
            'float hardRim = smoothstep(0.64 - fresFw, 0.64 + fresFw, fres);\n' +
            'shaded = mix(shaded, vec3(0.94, 0.97, 1.0), hardRim * 0.36);\n' +
            'vec3 fullRgb = mix(shaded, texC * 1.48, coreGlow);\n' +
            'float hNorm = clamp((vLocalY - uYMin) / max(0.0001, uYMax - uYMin), 0.0, 1.0);\n' +
            'float lick = 0.5 + 0.5 * sin(uTime * 12.0 - hNorm * 9.5) * cos(uTime * 7.5 + hNorm * 6.0);\n' +
            'float texLuma = clamp(dot(texC, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);\n' +
            'vec3 jadeBase = vec3(0.01, 0.16, 0.26);\n' +
            'vec3 jadeMid  = vec3(0.03, 0.56, 0.44);\n' +
            'vec3 jadeTip  = vec3(0.52, 0.98, 0.74);\n' +
            'vec3 jadeGrad = mix(jadeBase, jadeMid, smoothstep(0.02, 0.52, hNorm));\n' +
            'jadeGrad = mix(jadeGrad, jadeTip, smoothstep(0.48, 0.96, hNorm + (lick - 0.5) * 0.18));\n' +
            'float centerHeat = pow(clamp(1.0 - fres, 0.0, 1.0), 1.65) * smoothstep(0.08, 0.42, hNorm) * (1.0 - smoothstep(0.68, 0.98, hNorm));\n' +
            'jadeGrad = mix(jadeGrad, vec3(0.84, 1.00, 0.92), centerHeat * (0.58 + 0.18 * lick));\n' +
            'jadeGrad *= mix(0.70, 1.12, toonBand * 0.65 + texLuma * 0.35);\n' +
            'jadeGrad = mix(jadeGrad, vec3(0.04, 0.36, 0.44), hardRim * 0.48);\n' +
            '/* v597: 미충전 구간(0~99%) 백색/분홍 과노출 제거 — 다크 흑요석 용기 + 하단부터 차오르는 심해 옥빛 화염 */\n' +
            'vec3 chargingJade = mix(vec3(0.03, 0.16, 0.19), vec3(0.10, 0.54, 0.46), smoothstep(0.0, 0.85, hNorm));\n' +
            'chargingJade = mix(chargingJade, vec3(0.36, 0.88, 0.72), hardRim * 0.55 + centerHeat * 0.28);\n' +
            'chargingJade *= mix(0.76, 1.08, toonBand * 0.65 + texLuma * 0.35);\n' +
            'fullRgb = mix(chargingJade, jadeGrad, uFull * 0.96);\n' +
            'fullRgb = min(fullRgb, vec3(1.04));\n' +
            'float wave = sin(vLocalY * 14.0 + uTime * 5.2) * 0.025;\n' +
            'float fillMask = 1.0 - smoothstep(uChargePct - 0.055, uChargePct + 0.055, hNorm + wave);\n' +
            'vec3 ghostRgb = mix(vec3(0.04, 0.09, 0.11), vec3(0.18, 0.56, 0.52), hardRim * 0.85 + fres * 0.25);\n' +
            'float ghostAlpha = 0.46 + hardRim * 0.38 + fres * 0.16;\n' +
            'gl_FragColor.rgb = mix(ghostRgb, fullRgb, fillMask);\n' +
            'gl_FragColor.a = mix(ghostAlpha, 0.96, fillMask);\n' +
            '#include <dithering_fragment>'
          );
      };
      o.material = mat;
    });

    if (isFinite(yMin) && isFinite(yMax) && yMax > yMin) {
      uniforms.uYMin.value = yMin;
      uniforms.uYMax.value = yMax;
    }
    flamePivot.add(root);
    ready = true;
  }

  function ensureLoaded() {
    if (ready || loading) return;
    if (weaponSources.cheonyeo_flame) {
      buildMeshFromGlb(weaponSources.cheonyeo_flame);
      return;
    }
    loading = true;
    preloadWeaponGlb('cheonyeo_flame').then(function (g) {
      loading = false;
      if (g) buildMeshFromGlb(g);
    });
  }

  /* v652: 60px 버튼용 3D 패스를 매 프레임 돌리지 않는다. 불꽃 GLB 가 준비되면 오프스크린
     렌더 타깃에 한 번만 그려 2D 캔버스로 옮기고, 버튼 안 캔버스 두 장(바탕 실루엣 + 차오르는 불꽃)으로 보여 준다.
     충전량은 CSS --charge-pct 로 위쪽을 잘라 표현한다. */
  let snapState = 'none';
  let snapTries = 0;
  function bakeSnapshot(renderer) {
    const size = 192;
    const rtT = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false });
    rtT.texture.colorSpace = THREE.NoColorSpace;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClear = renderer.getClearColor(new THREE.Color()).clone();
    const prevAlpha = renderer.getClearAlpha();
    const buf = new Uint8Array(size * size * 4);
    try {
      flamePivot.rotation.y = 0.35;
      flamePivot.position.y = -0.06;
      flamePivot.scale.set(1, 1, 1);
      rim.intensity = 2.2;
      for (let i = 0; i < sparks.length; i++) sparks[i].mesh.visible = false;
      hudCam.aspect = 1;
      hudCam.updateProjectionMatrix();
      renderer.setRenderTarget(rtT);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.clear(true, true, true);
      uniforms.uTime.value = 0.8;
      uniforms.uChargePct.value = 1;
      uniforms.uFull.value = 1;
      renderer.render(hudScene, hudCam);
      renderer.readRenderTargetPixels(rtT, 0, 0, size, size, buf);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.autoClear = prevAutoClear;
      rtT.dispose();
    }
    const mk = function () { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; };
    const full = mk();
    const ghost = mk();
    const fctx = full.getContext('2d');
    const gctx = ghost.getContext('2d');
    const fi = fctx.createImageData(size, size);
    const gi = gctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      for (let x = 0; x < size * 4; x += 4) {
        const r = buf[srcRow + x], g = buf[srcRow + x + 1], b = buf[srcRow + x + 2], a = buf[srcRow + x + 3];
        fi.data[dstRow + x] = r; fi.data[dstRow + x + 1] = g; fi.data[dstRow + x + 2] = b; fi.data[dstRow + x + 3] = a;
        const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
        gi.data[dstRow + x] = Math.round(10 + lum * 36);
        gi.data[dstRow + x + 1] = Math.round(24 + lum * 118);
        gi.data[dstRow + x + 2] = Math.round(30 + lum * 112);
        gi.data[dstRow + x + 3] = a > 0 ? Math.round(a * 0.62) : 0;
      }
    }
    fctx.putImageData(fi, 0, 0);
    gctx.putImageData(gi, 0, 0);
    return { full: full, ghost: ghost };
  }

  function snapshot(renderer, wrapEl) {
    if (snapState === 'done' || !renderer || !wrapEl || typeof document === 'undefined') return;
    ensureLoaded();
    if (!ready) return;
    if (snapTries > 3) return;
    snapTries++;
    try {
      const baked = bakeSnapshot(renderer);
      const put = function (sel, canvas, cls) {
        if (wrapEl.querySelector(sel)) return;
        canvas.className = cls;
        canvas.setAttribute('aria-hidden', 'true');
        wrapEl.appendChild(canvas);
      };
      put('.cleave-flame-ghost', baked.ghost, 'cleave-flame-ghost');
      put('.cleave-flame-fill', baked.full, 'cleave-flame-fill');
      wrapEl.classList.add('has-flame-snap');
      snapState = 'done';
    } catch (e) {
      snapState = 'failed';
    }
  }

  return { snapshot, ensureLoaded };
}
