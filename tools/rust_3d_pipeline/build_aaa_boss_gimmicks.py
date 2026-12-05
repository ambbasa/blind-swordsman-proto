#!/usr/bin/env python3
"""
심안: 묵검 — 보스전 Rust(Forma v0.4.5 + Jolteon 48spp) 7대 3D 기믹·석등 조형 + 6대 수묵 HUD 아이콘 AAA 전면 재제작 파이프라인
"""
import os, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FORMA = os.environ.get('FORMA_BIN', os.path.expanduser('~/.local/bin/forma'))
JOLTEON = os.environ.get('JOLTEON_BIN', os.path.expanduser('~/.local/bin/jolteon'))

OUT_FORMA_DIR = 'tools/rust_3d_pipeline/boss_aaa'
OUT_GLB_DIR = 'v2/assets/models/props'
OUT_ICON_DIR = 'v2/assets/icons'
PREVIEW_DIR = '/tmp/forma_previews/boss_aaa'
os.makedirs(OUT_FORMA_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)

# 1. 사선 엄폐 비석 (losBlast) — 3단 연화좌대 + 음각 부적 투각 비신 + 2단 기와 팔작지붕 + 옥보주 상륜 + 4각 수호석주
FORMA_LOS_STELE = """# 심안: 묵검 — AAA 사선 엄폐 비석 (Forma v0.4.5)
base_low = box(0.96, 0.96, 0.14) | bevel("top_rim", 0.03, segs=2) | align_z0(0)
  | mat("granite_dk", color=(0.14, 0.14, 0.16), roughness=0.88, metallic=0.05)

base_mid = box(0.76, 0.76, 0.12) | bevel("top_rim", 0.025, segs=2) | on(base_low)
  | mat("granite_md", color=(0.18, 0.18, 0.21), roughness=0.84, metallic=0.06)

lotus_ring = cyl(0.38, 0.08, segs=8) | bevel("all", 0.015, segs=1) | on(base_mid)
  | mat("bronze_old", color=(0.52, 0.42, 0.24), roughness=0.38, metallic=0.82)

# 4각 수호 석주 + 금박 캡
guard_pillars = cyl(0.065, 0.56, segs=6) | move(0.36, 0.36, 0.42) | mirror(x) | mirror(y)
  | mat("granite_md", color=(0.18, 0.19, 0.22), roughness=0.85, metallic=0.06)
guard_caps = sphere(0.055) | move(0.36, 0.36, 0.72) | mirror(x) | mirror(y)
  | mat("gold", color=(0.82, 0.68, 0.34), roughness=0.25, metallic=0.90)

# 비신 몸체 + 4면 부적 투각 홈(CSG cut)
_slot_fb = box(0.16, 0.70, 0.78) | move(0, 0, 0.90)
_slot_lr = box(0.70, 0.16, 0.78) | move(0, 0, 0.90)
body = box(0.52, 0.52, 1.18) | bevel("all", 0.024, segs=2) | on(lotus_ring) | cut(_slot_fb) | cut(_slot_lr)
  | mat("basalt", color=(0.12, 0.13, 0.16), roughness=0.76, metallic=0.14)

# 내부 발광 비취 영혼석 기둥 + 금박 결계 띠
jade_core = cyl(0.13, 1.02, segs=8) | move(0, 0, 0.88)
  | mat("jade_em", color=(0.24, 0.95, 0.78), emissive=(0.18, 0.96, 0.76), roughness=0.12, metallic=0.25)
waist_band = box(0.58, 0.58, 0.07) | bevel("all", 0.012, segs=1) | move(0, 0, 0.90)
  | mat("gold", color=(0.78, 0.64, 0.32), roughness=0.28, metallic=0.88)

# 2단 전통 기와 처마 지붕 + 연꽃 보주 상륜
eave_lo = cone(0.66, 0.42, 0.18, segs=4) | rot(0, 0, 45) | on(body)
  | mat("roof_tile", color=(0.15, 0.16, 0.20), roughness=0.72, metallic=0.18)
eave_trim = box(0.68, 0.68, 0.045) | bevel("all", 0.01, segs=1) | move(0, 0, 1.56)
  | mat("gold", color=(0.78, 0.64, 0.32), roughness=0.28, metallic=0.88)
eave_hi = cone(0.46, 0.14, 0.20, segs=4) | rot(0, 0, 45) | on(eave_lo)
  | mat("roof_tile2", color=(0.18, 0.19, 0.24), roughness=0.70, metallic=0.20)
finial_base = cyl(0.11, 0.07, segs=8) | on(eave_hi)
  | mat("gold", color=(0.86, 0.72, 0.36), roughness=0.24, metallic=0.92)
finial_orb = sphere(0.095) | on(finial_base)
  | mat("jade_orb", color=(0.35, 1.0, 0.85), emissive=(0.22, 0.98, 0.82), roughness=0.10, metallic=0.20)
"""

# 2. 혈석 기둥 (bloodstone) — 흑요석 6각 제단 + 7결정 비대칭 혈석 클러스터 + 청동 주술 결박 띠 3단 + 부유 혈결정
FORMA_BLOODSTONE = """# 심안: 묵검 — AAA 혈석 기둥 (Forma v0.4.5)
altar_base = cyl(0.62, 0.16, segs=6) | bevel("top_rim", 0.03, segs=2) | align_z0(0)
  | mat("obsid", color=(0.10, 0.08, 0.10), roughness=0.82, metallic=0.12)
altar_rim = cyl(0.50, 0.10, segs=6) | bevel("all", 0.02, segs=1) | on(altar_base)
  | mat("bronze_dk", color=(0.42, 0.26, 0.18), roughness=0.40, metallic=0.84)

# 6각 제단 주술 말뚝
altar_pegs = cone(0.055, 0.012, 0.26, segs=5) | move(0.46, 0, 0.24) | radial(6, axis="z")
  | mat("iron_dk", color=(0.22, 0.16, 0.18), roughness=0.48, metallic=0.78)

# 중앙 거대 혈석 결정 (상하 양면 6각 결정)
main_lower = cone(0.24, 0.34, 0.62, segs=6) | move(0, 0, 0.50)
  | mat("blood_core", color=(0.88, 0.10, 0.08), emissive=(0.98, 0.14, 0.06), roughness=0.14, metallic=0.22)
main_upper = cone(0.34, 0.015, 0.78, segs=6) | move(0, 0, 1.20)
  | mat("blood_tip", color=(1.0, 0.18, 0.10), emissive=(1.0, 0.24, 0.08), roughness=0.12, metallic=0.20)

# 비대칭 주변 결정 6개 (기울기·높이 다양화)
shard_a = cone(0.14, 0.01, 0.72, segs=5) | rot(22, 0, 0) | move(0.26, 0.06, 0.56) | radial(3, axis="z")
  | mat("blood_sub", color=(0.76, 0.08, 0.08), emissive=(0.88, 0.10, 0.05), roughness=0.16, metallic=0.24)
shard_b = cone(0.11, 0.01, 0.52, segs=5) | rot(-26, 12, 0) | move(-0.24, 0.18, 0.44) | radial(3, axis="z")
  | mat("blood_sub2", color=(0.64, 0.06, 0.10), emissive=(0.72, 0.08, 0.06), roughness=0.18, metallic=0.25)

# 청동 주술 결박 고리 3단 (기울어져 혈석을 감싸는 봉인 링)
bind1 = torus(0.35, 0.028) | rot(16, 0, 0) | move(0, 0, 0.68)
  | mat("gold_red", color=(0.78, 0.52, 0.24), roughness=0.28, metallic=0.90)
bind2 = torus(0.31, 0.024) | rot(-18, 10, 0) | move(0, 0, 0.96)
  | mat("gold_red", color=(0.78, 0.52, 0.24), roughness=0.28, metallic=0.90)

# 공중 부유 미세 혈결정 4개
float_shards = cone(0.055, 0.008, 0.18, segs=4) | rot(14, 0, 0) | move(0.42, 0, 1.32) | radial(4, axis="z")
  | mat("blood_glow", color=(1.0, 0.36, 0.16), emissive=(1.0, 0.38, 0.12), roughness=0.10, metallic=0.15)
"""

# 3. 뇌전 말뚝 (thunderStake) — 8각 철제 고정대 + 6날 금강저 철골 + 3단 동금 테슬라 코일 + 4갈래 피뢰침 갈퀴 + 청백 발광심
FORMA_THUNDER_STAKE = """# 심안: 묵검 — AAA 금강저 뇌전 말뚝 (Forma v0.4.5)
anchor = cyl(0.50, 0.14, segs=8) | bevel("top_rim", 0.028, segs=2) | align_z0(0)
  | mat("iron_base", color=(0.14, 0.16, 0.22), roughness=0.68, metallic=0.62)
anchor_bolts = cyl(0.045, 0.10, segs=6) | move(0.38, 0, 0.14) | radial(8, axis="z")
  | mat("gold", color=(0.82, 0.68, 0.30), roughness=0.28, metallic=0.90)

# 중심 청백 뇌전 발광 코어 로드
core_rod = cone(0.14, 0.035, 1.62, segs=8) | move(0, 0, 0.92)
  | mat("elec_core", color=(0.56, 0.92, 1.0), emissive=(0.30, 0.88, 1.0), roughness=0.10, metallic=0.30)

# 6방향 단조 철제 보강 날 (금강저 실루엣)
iron_ribs = box(0.055, 0.16, 1.05) | bevel("all", 0.01, segs=1) | move(0, 0.15, 0.66) | radial(6, axis="z")
  | mat("dark_steel", color=(0.16, 0.20, 0.28), roughness=0.38, metallic=0.86)

# 3단 동금 테슬라/주술 코일 링
coil1 = torus(0.28, 0.034) | move(0, 0, 0.44)
  | mat("copper_gold", color=(0.90, 0.72, 0.28), emissive=(0.42, 0.30, 0.05), roughness=0.22, metallic=0.92)
coil2 = torus(0.23, 0.030) | move(0, 0, 0.78)
  | mat("copper_gold", color=(0.90, 0.72, 0.28), emissive=(0.48, 0.36, 0.08), roughness=0.22, metallic=0.92)
coil3 = torus(0.18, 0.026) | move(0, 0, 1.12)
  | mat("copper_gold", color=(0.94, 0.78, 0.34), emissive=(0.56, 0.44, 0.12), roughness=0.20, metallic=0.94)

# 상단 4갈래 피뢰침 갈퀴 (금강저 왕관)
prongs = cone(0.048, 0.008, 0.48, segs=4) | rot(30, 0, 0) | move(0, 0.16, 1.38) | radial(4, axis="z")
  | mat("gold_bright", color=(0.95, 0.82, 0.38), roughness=0.20, metallic=0.94)

# 꼭대기 뇌전 구슬
crown_orb = sphere(0.095) | move(0, 0, 1.76)
  | mat("spark_orb", color=(0.86, 0.98, 1.0), emissive=(0.68, 0.96, 1.0), roughness=0.08, metallic=0.20)
"""

# 4. 봉인 수정 (sealCrystal) — 4주 청동 봉인 새장 + 상하 팔각 부적 고리 + 공중 부유 이중 비취 수정 + 용발톱 클라스프
FORMA_SEAL_CRYSTAL = """# 심안: 묵검 — AAA 봉인 수정 (Forma v0.4.5)
pedestal = cyl(0.46, 0.10, segs=8) | bevel("all", 0.02, segs=1) | align_z0(0)
  | mat("jade_stone", color=(0.14, 0.18, 0.18), roughness=0.78, metallic=0.14)

# 하단 & 상단 팔각 청동 봉인 링
ring_lo = torus(0.38, 0.032) | move(0, 0, 0.26)
  | mat("bronze_gold", color=(0.82, 0.66, 0.30), roughness=0.26, metallic=0.90)
ring_hi = torus(0.38, 0.032) | move(0, 0, 1.24)
  | mat("bronze_gold", color=(0.82, 0.66, 0.30), roughness=0.26, metallic=0.90)

# 4개 수직 봉인 기둥 + 상하 발톱 장식
cage_bars = box(0.06, 0.08, 1.04) | bevel("all", 0.012, segs=1) | move(0.38, 0, 0.75) | radial(4, axis="z")
  | mat("bronze_gold", color=(0.76, 0.60, 0.28), roughness=0.28, metallic=0.88)
claws_hi = cone(0.055, 0.01, 0.22, segs=4) | rot(0, -35, 0) | move(0.34, 0, 1.34) | radial(4, axis="z")
  | mat("gold", color=(0.90, 0.76, 0.36), roughness=0.22, metallic=0.92)
claws_lo = cone(0.055, 0.01, 0.22, segs=4) | rot(0, 145, 0) | move(0.34, 0, 0.18) | radial(4, axis="z")
  | mat("gold", color=(0.90, 0.76, 0.36), roughness=0.22, metallic=0.92)

# 중앙 공중 부유 이중 피라미드 비취 수정
crys_up = cone(0.28, 0.012, 0.68, segs=6) | move(0, 0, 1.09)
  | mat("seal_jade", color=(0.30, 0.96, 0.80), emissive=(0.18, 0.92, 0.74), roughness=0.12, metallic=0.22)
crys_dn = cone(0.28, 0.012, 0.56, segs=6) | rot(180, 0, 0) | move(0, 0, 0.47)
  | mat("seal_jade2", color=(0.22, 0.86, 0.72), emissive=(0.14, 0.82, 0.66), roughness=0.14, metallic=0.24)

# 수정 주위 대각 봉인 띠
mid_band = torus(0.30, 0.022) | rot(24, 18, 0) | move(0, 0, 0.75)
  | mat("gold_em", color=(0.94, 0.82, 0.42), emissive=(0.28, 0.24, 0.08), roughness=0.20, metallic=0.92)
"""

# 5. 원혼 보주 (soulOrbs) — 혼천의(Armillary) 3중 교차 자이로 고리 + 6개 궤도 원혼 구슬 + 붉은 원혼 코어 + 하단 창끝 장식
FORMA_SOUL_ORB = """# 심안: 묵검 — AAA 혼천의 원혼 보주 (Forma v0.4.5)
# 하단 창끝 받침(Finial)
finial_tip = cone(0.11, 0.01, 0.36, segs=6) | rot(180, 0, 0) | move(0, 0, 0.20)
  | mat("bronze_dk", color=(0.68, 0.52, 0.24), roughness=0.30, metallic=0.88)
finial_collar = cyl(0.14, 0.07, segs=8) | bevel("all", 0.015, segs=1) | move(0, 0, 0.40)
  | mat("gold", color=(0.86, 0.70, 0.32), roughness=0.24, metallic=0.92)

# 중앙 펄싱 원혼 구슬 코어 + 어두운 먹빛 봉인 외피(4공 투각)
soul_core = sphere(0.30) | move(0, 0, 0.92)
  | mat("soul_em", color=(1.0, 0.28, 0.38), emissive=(0.98, 0.16, 0.34), roughness=0.10, metallic=0.18)

# 3중 교차 혼천의 자이로 고리
gyro1 = torus(0.46, 0.032) | rot(68, 18, 0) | move(0, 0, 0.92)
  | mat("gold", color=(0.88, 0.72, 0.32), roughness=0.22, metallic=0.92)
gyro2 = torus(0.41, 0.026) | rot(-58, 32, 0) | move(0, 0, 0.92)
  | mat("bronze", color=(0.74, 0.56, 0.26), roughness=0.26, metallic=0.90)
gyro3 = torus(0.36, 0.020) | rot(14, -72, 0) | move(0, 0, 0.92)
  | mat("gold_lt", color=(0.94, 0.80, 0.42), emissive=(0.24, 0.14, 0.04), roughness=0.20, metallic=0.94)

# 6개 궤도 원혼 구슬 위성
sat_orbs = sphere(0.055) | move(0.46, 0, 0.92) | radial(6, axis="z")
  | mat("wisp_sat", color=(0.95, 0.55, 0.98), emissive=(0.82, 0.26, 0.96), roughness=0.10, metallic=0.15)

# 상단 왕관 침
top_spike = cone(0.08, 0.01, 0.28, segs=6) | move(0, 0, 1.52)
  | mat("gold", color=(0.86, 0.70, 0.32), roughness=0.24, metallic=0.92)
"""

# 6. 제단 결계석 (soak) — 3단 팔각 성역 테라스 + 8각 청동 캡 기둥 + 발광 금빛 팔괘 결계판 + 4각 향로
FORMA_SOAK_ALTAR = """# 심안: 묵검 — AAA 팔각 성역 제단 결계석 (Forma v0.4.5)
step1 = cyl(0.76, 0.10, segs=8) | bevel("top_rim", 0.022, segs=2) | align_z0(0)
  | mat("stone_dk", color=(0.14, 0.14, 0.16), roughness=0.86, metallic=0.06)
step2 = cyl(0.64, 0.10, segs=8) | bevel("top_rim", 0.020, segs=2) | on(step1)
  | mat("stone_md", color=(0.18, 0.18, 0.21), roughness=0.82, metallic=0.08)

# 중앙 발광 성역 금빛 결계반 + 이중 동심 금박 고리
sanctuary_disc = cyl(0.46, 0.045, segs=8) | on(step2)
  | mat("sacred_glow", color=(1.0, 0.88, 0.48), emissive=(0.98, 0.78, 0.28), roughness=0.14, metallic=0.35)
rune_ring_out = torus(0.48, 0.028) | move(0, 0, 0.24)
  | mat("gold", color=(0.86, 0.70, 0.30), roughness=0.24, metallic=0.92)
rune_ring_in = torus(0.26, 0.020) | move(0, 0, 0.25)
  | mat("gold", color=(0.92, 0.78, 0.38), roughness=0.22, metallic=0.94)

# 8방향 외곽 결계 석주 + 금박 보주
pillars = cyl(0.052, 0.34, segs=6) | bevel("top_rim", 0.01, segs=1) | move(0.56, 0, 0.35) | radial(8, axis="z")
  | mat("basalt", color=(0.14, 0.15, 0.18), roughness=0.78, metallic=0.14)
pillar_orbs = sphere(0.048) | move(0.56, 0, 0.55) | radial(8, axis="z")
  | mat("gold_em", color=(1.0, 0.86, 0.42), emissive=(0.88, 0.66, 0.18), roughness=0.16, metallic=0.86)

# 4방향 성역 아치 리브
arch_ribs = box(0.04, 0.20, 0.16) | rot(28, 0, 0) | move(0, 0.46, 0.36) | radial(4, axis="z")
  | mat("bronze", color=(0.64, 0.50, 0.26), roughness=0.34, metallic=0.86)
"""

# 7. 전통 팔각 석등 (forma_lantern.glb) — 연화 하대석 + 팔각 간주석 + 중대석 + 4창 투각 화사석(CSG cut) + 내부 따뜻한 등불 + 팔각 기와 옥개석 + 연꽃 보주
FORMA_LANTERN = """# 심안: 묵검 — AAA 조선 팔각 석등 (Forma v0.4.5)
plinth = cyl(0.48, 0.12, segs=8) | bevel("top_rim", 0.025, segs=2) | align_z0(0)
  | mat("granite", color=(0.24, 0.23, 0.22), roughness=0.88, metallic=0.04)
lotus_lo = cone(0.38, 0.22, 0.14, segs=8) | on(plinth)
  | mat("granite2", color=(0.28, 0.26, 0.25), roughness=0.85, metallic=0.05)

shaft = cyl(0.14, 0.62, segs=8) | on(lotus_lo)
  | mat("granite", color=(0.25, 0.24, 0.23), roughness=0.86, metallic=0.04)
mid_table = cone(0.18, 0.36, 0.14, segs=8) | on(shaft)
  | mat("granite2", color=(0.28, 0.26, 0.25), roughness=0.84, metallic=0.05)

# 4방향 창문 투각 화사석 (CSG cut) + 내부 등불 불꽃
_win_a = box(0.22, 0.72, 0.26) | move(0, 0, 1.24)
_win_b = box(0.72, 0.22, 0.26) | move(0, 0, 1.24)
fire_box = cyl(0.29, 0.42, segs=8) | on(mid_table) | cut(_win_a) | cut(_win_b)
  | mat("granite_dk", color=(0.20, 0.19, 0.19), roughness=0.86, metallic=0.06)
flame_core = cone(0.085, 0.01, 0.22, segs=8) | move(0, 0, 1.22)
  | mat("flame", color=(1.0, 0.82, 0.38), emissive=(1.0, 0.68, 0.16), roughness=0.10, metallic=0.10)

# 팔각 기와 옥개석 + 연꽃 보주
roof_lo = cone(0.56, 0.22, 0.24, segs=8) | on(fire_box)
  | mat("roof_stone", color=(0.22, 0.22, 0.24), roughness=0.82, metallic=0.08)
roof_hi = cone(0.24, 0.08, 0.10, segs=8) | on(roof_lo)
  | mat("roof_stone2", color=(0.26, 0.25, 0.26), roughness=0.80, metallic=0.08)
finial = sphere(0.085) | on(roof_hi)
  | mat("gold_stone", color=(0.74, 0.62, 0.36), roughness=0.35, metallic=0.72)
"""

ITEMS = [
    ('los_stele',     FORMA_LOS_STELE,     'forma_los_stele.glb',     'gimmick_los_stele.webp',     (42, 188, 156), (175, 255, 232), 28, 18),
    ('bloodstone',    FORMA_BLOODSTONE,    'forma_bloodstone.glb',    'gimmick_bloodstone.webp',    (235, 52, 34),  (255, 192, 110), 26, 20),
    ('thunder_stake', FORMA_THUNDER_STAKE, 'forma_thunder_stake.glb', 'gimmick_thunder_stake.webp', (56, 188, 255), (225, 250, 255), 30, 18),
    ('seal_crystal',  FORMA_SEAL_CRYSTAL,  'forma_seal_crystal.glb',  'gimmick_seal_crystal.webp',  (52, 224, 178), (205, 255, 238), 24, 20),
    ('soul_orb',      FORMA_SOUL_ORB,      'forma_soul_orb.glb',      'gimmick_soul_orb.webp',      (216, 62, 148), (255, 190, 235), 28, 22),
    ('soak_altar',    FORMA_SOAK_ALTAR,    'forma_soak_altar.glb',    'gimmick_soak_altar.webp',    (242, 186, 64), (255, 244, 182), 32, 34),
    ('lantern',       FORMA_LANTERN,       'forma_lantern.glb',       None,                         (248, 172, 62), (255, 236, 172), 26, 18),
]

def draw_korean_frame(im: Image.Image):
    w, h = im.size
    d = ImageDraw.Draw(im, 'RGBA')
    gold = (198, 168, 110, 185)
    gold_dim = (130, 108, 68, 125)
    d.rectangle([3, 3, w - 4, h - 4], outline=gold_dim, width=2)
    d.rectangle([8, 8, w - 9, h - 9], outline=gold, width=1)
    cs = 22
    for cx, cy, sx, sy in [(8, 8, 1, 1), (w - 9, 8, -1, 1), (8, h - 9, 1, -1), (w - 9, h - 9, -1, -1)]:
        pts = [
            (cx, cy + sy * cs), (cx + sx * 10, cy + sy * cs),
            (cx + sx * 10, cy + sy * 10), (cx + sx * cs, cy + sy * 10),
            (cx + sx * cs, cy)
        ]
        d.line(pts, fill=gold, width=2)
        x0, x1 = sorted((cx + sx * 3, cx + sx * 6))
        y0, y1 = sorted((cy + sy * 3, cy + sy * 6))
        d.rectangle([x0, y0, x1, y1], fill=gold)
    return im

def compose_aaa_gimmick_icon(raw_png, out_webp, aura_rgb, spark_rgb, seed=1):
    raw = Image.open(raw_png).convert('RGB')
    arr = np.asarray(raw, dtype=np.float32) / 255.0
    # Exact per-row studio backdrop subtraction (zero vertical gradient residue)
    edge_strips = np.concatenate([arr[:, :26, :], arr[:, -26:, :]], axis=1)
    row_bg = np.median(edge_strips, axis=1, keepdims=True)
    dist_row = np.linalg.norm(arr - row_bg, axis=-1)
    fg_mask = np.clip((dist_row - 0.030) / 0.044, 0.0, 1.0)
    fg_mask[:10, :] = 0.0
    fg_mask[-10:, :] = 0.0
    fg_mask[:, :10] = 0.0
    fg_mask[:, -10:] = 0.0

    rgba = np.dstack([np.clip(arr * 1.14, 0, 1), fg_mask])
    obj_im = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')
    bbox = obj_im.getbbox()
    if bbox:
        obj_im = obj_im.crop(bbox)

    S = 256
    target = int(S * 0.80)
    scale = min(target / max(1, obj_im.width), target / max(1, obj_im.height))
    nw, nh = max(1, int(obj_im.width * scale)), max(1, int(obj_im.height * scale))
    obj_im = obj_im.resize((nw, nh), Image.Resampling.LANCZOS)

    # Rich Sumi-e obsidian + elemental mist backdrop
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx / (S - 1)) * 2.0 - 1.0
    ny = (yy / (S - 1)) * 2.0 - 1.0
    rad = np.sqrt(nx * nx + ny * ny)
    rng = np.random.default_rng(seed * 131 + 7)
    smoke_lo = np.asarray(Image.fromarray(np.clip(rng.normal(128, 52, (24, 24)), 0, 255).astype(np.uint8)).resize((S, S), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    smoke_hi = np.asarray(Image.fromarray(np.clip(rng.normal(128, 42, (64, 64)), 0, 255).astype(np.uint8)).resize((S, S), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    wisp = np.clip((smoke_lo * 0.65 + smoke_hi * 0.35 - 0.34) * 2.1, 0.0, 1.0)

    aura_field = np.exp(-(rad ** 2) / 0.62)
    base = np.zeros((S, S, 3), dtype=np.float32)
    base[..., 0] = 11.0 / 255.0
    base[..., 1] = 12.0 / 255.0
    base[..., 2] = 16.0 / 255.0
    ar = np.array(aura_rgb, dtype=np.float32) / 255.0
    base += ar[None, None, :] * (aura_field * (0.36 + 0.64 * wisp))[..., None] * 0.82
    vig = np.clip(1.0 - np.clip((rad - 0.52) / 0.65, 0.0, 1.0) ** 1.6 * 0.75, 0.18, 1.0)[..., None]
    canvas = Image.fromarray((np.clip(base * vig, 0, 1) * 255).astype(np.uint8), 'RGB').convert('RGBA')

    # Silhouette elemental halo behind the 3D prop
    px, py = (S - nw) // 2, (S - nh) // 2
    glow_layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    alpha_mask = obj_im.split()[3]
    colored_sil = Image.new('RGBA', (nw, nh), (*aura_rgb, 185))
    glow_layer.paste(colored_sil, (px, py), alpha_mask)
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=11))
    canvas = Image.alpha_composite(canvas, glow_layer)

    canvas.paste(obj_im, (px, py), obj_im)

    # Soft radial glowing spirit motes / embers
    sp_halo = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sp_core = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dh = ImageDraw.Draw(sp_halo, 'RGBA')
    dc = ImageDraw.Draw(sp_core, 'RGBA')
    for _ in range(20):
        ang = rng.uniform(0, math.tau)
        rr = rng.uniform(0.22, 0.72) * (S * 0.5)
        sx = int(S * 0.5 + math.cos(ang) * rr)
        sy = int(S * 0.5 + math.sin(ang) * rr)
        r = rng.uniform(1.1, 2.3)
        al = int(rng.uniform(100, 200))
        dh.ellipse([sx - r * 2.2, sy - r * 2.2, sx + r * 2.2, sy + r * 2.2], fill=(*aura_rgb, al))
        dc.ellipse([sx - r * 0.6, sy - r * 0.6, sx + r * 0.6, sy + r * 0.6], fill=(*spark_rgb, min(255, al + 40)))
    sp_halo = sp_halo.filter(ImageFilter.GaussianBlur(radius=2.2))
    sp_core = sp_core.filter(ImageFilter.GaussianBlur(radius=0.5))
    canvas = Image.alpha_composite(canvas, sp_halo)
    canvas = Image.alpha_composite(canvas, sp_core)

    canvas = draw_korean_frame(canvas)
    canvas.convert('RGB').save(out_webp, 'WEBP', quality=92, method=6)

for idx, (key, src, glb_name, icon_name, aura_rgb, spark_rgb, az, el) in enumerate(ITEMS):
    fpath = os.path.join(OUT_FORMA_DIR, f'{key}.forma')
    with open(fpath, 'w', encoding='utf-8') as fp:
        fp.write(src)
    glb_path = os.path.join(OUT_GLB_DIR, glb_name)
    raw_png = os.path.join(PREVIEW_DIR, f'{key}.png')
    subprocess.run([FORMA, 'eval', '--scene', '--no-strict', '--out', glb_path, fpath], check=True, stdout=subprocess.PIPE)
    subprocess.run([
        JOLTEON, 'render', glb_path, '--mode', 'pt', '--spp', '48', '--res', '512x512',
        '--env', 'studio_3point', '--tone', 'agx_punchy', '--denoise', 'atrous',
        '--az', str(az), '--el', str(el), '--fill', '0.84', '-o', raw_png
    ], check=True, stdout=subprocess.PIPE)
    if icon_name:
        out_webp = os.path.join(OUT_ICON_DIR, icon_name)
        compose_aaa_gimmick_icon(raw_png, out_webp, aura_rgb, spark_rgb, seed=idx + 11)
        print(f'[AAA Boss] {key}: GLB={os.path.getsize(glb_path)}B, Icon={os.path.getsize(out_webp)}B')
    else:
        print(f'[AAA Prop] {key}: GLB={os.path.getsize(glb_path)}B')
