#!/usr/bin/env python3
"""
심안: 묵검 v490 — 일일 비경 보스 8종 일러스트 100% 동일 전용 3D 무기 10종 Forma v0.4.6 일괄 생성기
All weapons have grip origin at (0,0,0) and extend along +Z (exported to glTF +Y).
"""
import os, subprocess
from pathlib import Path

FORMA = str(Path.home() / ".local/bin/forma")
GLTF_T = str(Path.home() / ".local/bin/gltf-transform")
SRC_DIR = Path("tools/rust_3d_pipeline/dungeon_weapons")
OUT_DIR = Path("v2/assets/models/weapons")
SRC_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

WEAPONS = {}

# 1. vault — 황금 열쇠 철퇴 (Golden Key Mace: black shaft, gold coin pommel ring, heavy dark iron head with glowing crimson diamond core & gold key teeth)
WEAPONS["dungeon_wep_vault_mace"] = """
units("m")
shaft = cylinder(0.036, 1.55, segs=12) | move(0, 0, 0.52)
  | mat("dark_shaft", color=(0.12, 0.11, 0.13), roughness=0.55, metallic=0.35)
grip_wrap = cylinder(0.044, 0.44, segs=12) | move(0, 0, 0.02)
  | mat("red_wrap", color=(0.48, 0.12, 0.12), roughness=0.72, metallic=0.10)
pommel_ring = torus(0.075, 0.022, segs=8) | rot(90, 0, 0) | move(0, 0, -0.32)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
collar = cone(0.095, 0.048, 0.22, segs=8) | move(0, 0, 1.24)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
head_body = box(0.24, 0.24, 0.44) | bevel("all", 0.025, segs=1) | move(0, 0, 1.56)
  | mat("black_iron", color=(0.16, 0.15, 0.18), roughness=0.36, metallic=0.82)
head_cap = cone(0.11, 0.01, 0.16, segs=4) | move(0, 0, 1.86)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
gem_f = box(0.11, 0.27, 0.11) | rot(0, 45, 0) | move(0, 0, 1.56)
  | mat("crimson_gem", color=(0.98, 0.16, 0.14), emissive=(0.95, 0.22, 0.12), roughness=0.14, metallic=0.20)
gem_s = box(0.27, 0.11, 0.11) | rot(45, 0, 0) | move(0, 0, 1.56)
  | mat("crimson_gem", color=(0.98, 0.16, 0.14), emissive=(0.95, 0.22, 0.12), roughness=0.14, metallic=0.20)
key_bar = box(0.16, 0.055, 0.36) | bevel("all", 0.01, segs=1) | move(0.19, 0, 1.56) | mirror(x)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
key_tooth1 = box(0.12, 0.055, 0.09) | move(0.27, 0, 1.69) | mirror(x)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
key_tooth2 = box(0.12, 0.055, 0.09) | move(0.27, 0, 1.43) | mirror(x)
  | mat("gold", color=(0.88, 0.70, 0.24), emissive=(0.18, 0.12, 0.02), roughness=0.28, metallic=0.88)
"""

# 2. furnace — 용암 흑철 전투도끼 (Molten Forge Battleaxe: black iron pole, blazing diamond core, jagged molten axe blade + back pick)
WEAPONS["dungeon_wep_furnace_axe"] = """
units("m")
shaft = cylinder(0.036, 1.72, segs=10) | move(0, 0, 0.56)
  | mat("iron_shaft", color=(0.14, 0.13, 0.15), roughness=0.50, metallic=0.65)
pommel = cone(0.06, 0.04, 0.14, segs=6) | move(0, 0, -0.34)
  | mat("dark_steel", color=(0.20, 0.19, 0.22), roughness=0.40, metallic=0.80)
hub = box(0.18, 0.13, 0.22) | bevel("all", 0.02, segs=1) | move(0, 0, 1.46)
  | mat("dark_steel", color=(0.20, 0.19, 0.22), roughness=0.38, metallic=0.84)
lava_core = box(0.12, 0.155, 0.12) | rot(0, 45, 0) | move(0, 0, 1.46)
  | mat("lava_core", color=(1.00, 0.42, 0.08), emissive=(1.00, 0.45, 0.08), roughness=0.16, metallic=0.10)
blade_main = box(0.36, 0.055, 0.56) | bevel("all", 0.015, segs=1) | move(0.24, 0, 1.46)
  | mat("dark_steel", color=(0.18, 0.17, 0.20), roughness=0.34, metallic=0.85)
blade_edge = box(0.11, 0.032, 0.62) | bevel("all", 0.01, segs=1) | move(0.43, 0, 1.46)
  | mat("molten_edge", color=(1.00, 0.52, 0.14), emissive=(0.98, 0.36, 0.06), roughness=0.22, metallic=0.45)
back_pick = cone(0.085, 0.01, 0.34, segs=4) | rot(0, -90, 0) | move(-0.24, 0, 1.48)
  | mat("dark_steel", color=(0.24, 0.23, 0.26), roughness=0.32, metallic=0.88)
top_spike = cone(0.065, 0.01, 0.22, segs=4) | move(0, 0, 1.68)
  | mat("dark_steel", color=(0.24, 0.23, 0.26), roughness=0.32, metallic=0.88)
"""

# 3a. archive (hand_r) — 적핵 비취 대도창 (Crimson-Core Jade Glaive)
WEAPONS["dungeon_wep_archive_glaive"] = """
units("m")
shaft = cylinder(0.028, 1.56, segs=10) | move(0, 0, 0.52)
  | mat("ebony", color=(0.11, 0.12, 0.14), roughness=0.48, metallic=0.45)
pommel = cone(0.048, 0.008, 0.18, segs=4) | rot(180, 0, 0) | move(0, 0, -0.34)
  | mat("ebony", color=(0.16, 0.18, 0.20), roughness=0.38, metallic=0.75)
collar = box(0.11, 0.065, 0.28) | bevel("all", 0.012, segs=1) | move(0, 0, 1.42)
  | mat("obsidian", color=(0.14, 0.16, 0.18), roughness=0.32, metallic=0.80)
crimson_core = box(0.065, 0.082, 0.18) | rot(0, 45, 0) | move(0, 0, 1.48)
  | mat("crimson", color=(0.98, 0.18, 0.22), emissive=(0.95, 0.16, 0.18), roughness=0.14, metallic=0.20)
blade_spine = box(0.11, 0.036, 0.72) | bevel("all", 0.008, segs=1) | move(0.02, 0, 1.88)
  | mat("obsidian", color=(0.14, 0.16, 0.18), roughness=0.30, metallic=0.85)
blade_edge = box(0.085, 0.018, 0.78) | bevel("all", 0.006, segs=1) | move(0.095, 0, 1.92)
  | mat("jade_edge", color=(0.45, 0.96, 0.86), emissive=(0.24, 0.85, 0.74), roughness=0.16, metallic=0.40)
blade_tip = cone(0.09, 0.008, 0.28, segs=4) | move(0.06, 0, 2.38)
  | mat("jade_edge", color=(0.45, 0.96, 0.86), emissive=(0.24, 0.85, 0.74), roughness=0.16, metallic=0.40)
"""

# 3b. archive (hand_l) — 팔괘 백옥 거울 (Octagonal Bagua Mirror)
WEAPONS["dungeon_wep_archive_mirror"] = """
units("m")
frame = cylinder(0.28, 0.065, segs=8) | rot(90, 0, 0) | move(0, 0, 0.34)
  | mat("dark_frame", color=(0.16, 0.18, 0.20), roughness=0.36, metallic=0.78)
mirror_face = cylinder(0.20, 0.075, segs=8) | rot(90, 0, 0) | move(0, 0, 0.34)
  | mat("jade_mirror", color=(0.76, 0.98, 0.94), emissive=(0.32, 0.78, 0.72), roughness=0.08, metallic=0.65)
shard_t = cone(0.045, 0.006, 0.16, segs=4) | move(0, 0, 0.70)
  | mat("jade_shard", color=(0.56, 1.00, 0.90), emissive=(0.36, 0.92, 0.82), roughness=0.14, metallic=0.30)
shard_b = cone(0.045, 0.006, 0.16, segs=4) | rot(180, 0, 0) | move(0, 0, -0.02)
  | mat("jade_shard", color=(0.56, 1.00, 0.90), emissive=(0.36, 0.92, 0.82), roughness=0.14, metallic=0.30)
shard_s = cone(0.042, 0.006, 0.14, segs=4) | rot(0, 90, 0) | move(0.36, 0, 0.34) | mirror(x)
  | mat("jade_shard", color=(0.56, 1.00, 0.90), emissive=(0.36, 0.92, 0.82), roughness=0.14, metallic=0.30)
"""

# 4. trial_flash (dual hand_r + hand_l) — 뇌전 환도 쌍검 (Twin Lightning Hwando)
WEAPONS["dungeon_wep_flash_blade"] = """
units("m")
grip = cylinder(0.024, 0.30, segs=8) | move(0, 0, -0.02)
  | mat("wrap", color=(0.14, 0.16, 0.22), roughness=0.72, metallic=0.15)
guard = cylinder(0.072, 0.022, segs=12) | move(0, 0, 0.14)
  | mat("steel_guard", color=(0.34, 0.42, 0.52), roughness=0.30, metallic=0.88)
blade = box(0.068, 0.018, 1.12) | bevel("all", 0.006, segs=1) | move(0, 0, 0.72)
  | mat("silver_blade", color=(0.76, 0.88, 0.96), emissive=(0.14, 0.36, 0.52), roughness=0.18, metallic=0.92)
bolt_core = box(0.022, 0.024, 0.98) | move(0, 0, 0.70)
  | mat("lightning", color=(0.78, 0.96, 1.00), emissive=(0.52, 0.90, 1.00), roughness=0.10, metallic=0.20)
tip = cone(0.048, 0.006, 0.24, segs=4) | move(0, 0, 1.38)
  | mat("silver_blade", color=(0.76, 0.88, 0.96), emissive=(0.24, 0.56, 0.78), roughness=0.16, metallic=0.92)
"""

# 5. trial_flame (dual hand_r + hand_l) — 주작 업화 철선 (Vermilion Flame War Fan)
WEAPONS["dungeon_wep_flame_fan"] = """
units("m")
rib_c = box(0.024, 0.024, 0.62) | move(0, 0, 0.28)
  | mat("obsidian_rib", color=(0.14, 0.11, 0.12), roughness=0.38, metallic=0.78)
rib_1 = box(0.020, 0.022, 0.60) | move(0, 0, 0.28) | rot(0, 18, 0) | mirror(x)
  | mat("obsidian_rib", color=(0.14, 0.11, 0.12), roughness=0.38, metallic=0.78)
rib_2 = box(0.020, 0.022, 0.58) | move(0, 0, 0.28) | rot(0, 36, 0) | mirror(x)
  | mat("obsidian_rib", color=(0.14, 0.11, 0.12), roughness=0.38, metallic=0.78)
rib_3 = box(0.022, 0.026, 0.62) | move(0, 0, 0.28) | rot(0, 52, 0) | mirror(x)
  | mat("obsidian_rib", color=(0.14, 0.11, 0.12), roughness=0.38, metallic=0.78)
panel_inner = box(0.56, 0.014, 0.34) | bevel("all", 0.004, segs=1) | move(0, 0, 0.36)
  | mat("crimson_silk", color=(0.82, 0.16, 0.10), emissive=(0.52, 0.12, 0.04), roughness=0.45, metallic=0.15)
panel_outer = box(0.76, 0.012, 0.22) | bevel("all", 0.004, segs=1) | move(0, 0, 0.54)
  | mat("flame_gold", color=(1.00, 0.58, 0.14), emissive=(0.95, 0.42, 0.08), roughness=0.25, metallic=0.25)
plume_c = cone(0.06, 0.006, 0.18, segs=4) | move(0, 0, 0.69)
  | mat("flame_gold", color=(1.00, 0.72, 0.18), emissive=(1.00, 0.52, 0.10), roughness=0.20, metallic=0.20)
plume_s = cone(0.055, 0.006, 0.16, segs=4) | rot(0, 26, 0) | move(0.24, 0, 0.64) | mirror(x)
  | mat("flame_gold", color=(1.00, 0.72, 0.18), emissive=(1.00, 0.52, 0.10), roughness=0.20, metallic=0.20)
"""

# 6a. trial_frost (hand_r) — 만년설 빙옥 대낫 (Glacial Crystal Scythe)
WEAPONS["dungeon_wep_frost_scythe"] = """
units("m")
shaft = cylinder(0.028, 1.72, segs=10) | move(0, 0, 0.56)
  | mat("frost_steel", color=(0.18, 0.22, 0.30), roughness=0.38, metallic=0.80)
pommel = cone(0.046, 0.008, 0.20, segs=4) | rot(180, 0, 0) | move(0, 0, -0.36)
  | mat("frost_steel", color=(0.26, 0.32, 0.42), roughness=0.34, metallic=0.85)
hub = box(0.14, 0.08, 0.18) | bevel("all", 0.015, segs=1) | move(0, 0, 1.44)
  | mat("frost_steel", color=(0.22, 0.26, 0.36), roughness=0.32, metallic=0.85)
ice_gem = box(0.095, 0.105, 0.095) | rot(0, 45, 0) | move(0, 0, 1.44)
  | mat("ice_core", color=(0.76, 0.96, 1.00), emissive=(0.45, 0.88, 1.00), roughness=0.10, metallic=0.25)
blade_a = box(0.46, 0.028, 0.16) | bevel("all", 0.008, segs=1) | rot(0, -18, 0) | move(0.24, 0, 1.50)
  | mat("ice_blade", color=(0.68, 0.92, 1.00), emissive=(0.28, 0.72, 0.94), roughness=0.14, metallic=0.45)
blade_b = box(0.42, 0.022, 0.13) | bevel("all", 0.006, segs=1) | rot(0, -48, 0) | move(0.56, 0, 1.32)
  | mat("ice_blade", color=(0.78, 0.96, 1.00), emissive=(0.42, 0.86, 1.00), roughness=0.12, metallic=0.35)
blade_tip = cone(0.065, 0.006, 0.28, segs=4) | rot(0, -145, 0) | move(0.74, 0, 1.04)
  | mat("ice_blade", color=(0.82, 0.98, 1.00), emissive=(0.50, 0.92, 1.00), roughness=0.10, metallic=0.30)
"""

# 6b. trial_frost (hand_l) — 부유 빙정 조각 (Floating Frost Crystal)
WEAPONS["dungeon_wep_frost_crystal"] = """
units("m")
c_main = cone(0.09, 0.006, 0.22, segs=4) | move(0, 0, 0.26)
  | mat("ice_core", color=(0.78, 0.96, 1.00), emissive=(0.48, 0.90, 1.00), roughness=0.08, metallic=0.25)
c_bot = cone(0.09, 0.006, 0.16, segs=4) | rot(180, 0, 0) | move(0, 0, 0.08)
  | mat("ice_core", color=(0.78, 0.96, 1.00), emissive=(0.48, 0.90, 1.00), roughness=0.08, metallic=0.25)
c_side = cone(0.045, 0.005, 0.14, segs=4) | rot(0, 22, 0) | move(0.11, 0, 0.22) | mirror(x)
  | mat("ice_core", color=(0.78, 0.96, 1.00), emissive=(0.48, 0.90, 1.00), roughness=0.08, metallic=0.25)
"""

# 7. trial_poison (hand_r) — 천년 지네 쌍날 맹독 대낫 (Twin-Ended Centipede Venom Scythe)
WEAPONS["dungeon_wep_poison_scythe"] = """
units("m")
shaft = cylinder(0.030, 1.92, segs=10) | move(0, 0, 0.42)
  | mat("chitin", color=(0.16, 0.13, 0.18), roughness=0.45, metallic=0.55)
hub_top = box(0.14, 0.08, 0.18) | bevel("all", 0.015, segs=1) | move(0, 0, 1.38)
  | mat("chitin", color=(0.18, 0.14, 0.20), roughness=0.40, metallic=0.60)
venom_gem = box(0.09, 0.10, 0.09) | rot(0, 45, 0) | move(0, 0, 1.38)
  | mat("venom", color=(0.45, 1.00, 0.22), emissive=(0.38, 0.96, 0.18), roughness=0.14, metallic=0.15)
top_blade1 = box(0.42, 0.026, 0.13) | bevel("all", 0.006, segs=1) | rot(0, -24, 0) | move(0.24, 0, 1.44)
  | mat("chitin", color=(0.16, 0.14, 0.18), roughness=0.36, metallic=0.65)
top_edge = box(0.40, 0.016, 0.05) | rot(0, -24, 0) | move(0.24, 0, 1.37)
  | mat("venom", color=(0.48, 1.00, 0.24), emissive=(0.42, 0.98, 0.20), roughness=0.16, metallic=0.20)
top_tip = cone(0.06, 0.006, 0.30, segs=4) | rot(0, -142, 0) | move(0.54, 0, 1.20)
  | mat("venom", color=(0.48, 1.00, 0.24), emissive=(0.42, 0.98, 0.20), roughness=0.16, metallic=0.20)
bot_blade = box(0.32, 0.024, 0.11) | bevel("all", 0.006, segs=1) | rot(0, 24, 0) | move(-0.18, 0, -0.54)
  | mat("chitin", color=(0.16, 0.14, 0.18), roughness=0.36, metallic=0.65)
bot_tip = cone(0.05, 0.006, 0.24, segs=4) | rot(0, 38, 0) | move(-0.40, 0, -0.34)
  | mat("venom", color=(0.48, 1.00, 0.24), emissive=(0.42, 0.98, 0.20), roughness=0.16, metallic=0.20)
"""

# 8. trial_shadow (dual hand_r + hand_l) — 어둑시니 묵영 쌍단검 (Twin Ink-Shadow Daggers)
WEAPONS["dungeon_wep_shadow_dagger"] = """
units("m")
grip = cylinder(0.022, 0.22, segs=8) | move(0, 0, -0.02)
  | mat("ink_dark", color=(0.12, 0.10, 0.16), roughness=0.65, metallic=0.25)
pommel = box(0.052, 0.032, 0.052) | rot(0, 45, 0) | move(0, 0, -0.15)
  | mat("violet_metal", color=(0.36, 0.24, 0.48), roughness=0.32, metallic=0.80)
guard = box(0.14, 0.036, 0.044) | bevel("all", 0.008, segs=1) | move(0, 0, 0.10)
  | mat("violet_metal", color=(0.30, 0.20, 0.42), roughness=0.32, metallic=0.82)
blade = box(0.088, 0.018, 0.44) | bevel("all", 0.006, segs=1) | move(0.015, 0, 0.34)
  | mat("ink_dark", color=(0.14, 0.10, 0.22), roughness=0.26, metallic=0.85)
edge = box(0.036, 0.012, 0.48) | move(0.055, 0, 0.36)
  | mat("shadow_glow", color=(0.76, 0.46, 1.00), emissive=(0.64, 0.28, 0.98), roughness=0.14, metallic=0.30)
tip = cone(0.052, 0.006, 0.20, segs=4) | rot(0, 12, 0) | move(0.04, 0, 0.64)
  | mat("shadow_glow", color=(0.76, 0.46, 1.00), emissive=(0.64, 0.28, 0.98), roughness=0.14, metallic=0.30)
"""

for wid, code in WEAPONS.items():
    f_src = SRC_DIR / f"{wid}.forma"
    f_glb = OUT_DIR / f"{wid}.glb"
    f_src.write_text(code.strip() + "\n", encoding="utf-8")
    r = subprocess.run([FORMA, "eval", "--scene", str(f_src), "--out", str(f_glb)], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"Forma failed on {wid}: {r.stderr or r.stdout}")
    # Meshopt compress each weapon GLB
    tmp = str(f_glb) + ".opt.glb"
    r2 = subprocess.run([GLTF_T, "meshopt", str(f_glb), tmp, "--level", "high"], capture_output=True, text=True)
    if r2.returncode == 0 and os.path.isfile(tmp):
        os.replace(tmp, f_glb)
    print(f"[WEAPON OK] {wid}.glb ({f_glb.stat().st_size / 1024:.1f} KB)")
