# 심안: 묵검 — 무료 2분할(Charakuru 방식) + `EL4CTEO/blender-skills` 3D 캐릭터 파이프라인 기획서

- **문서 버전**: v2.0 (기준 배포선: `v296` / `dcc0464`)
- **1차 적용 대상**: 주인공(`v2/assets/models/hero.glb`)
- **2차 확장 대상**: 인간형 보스·정예(`gumiho_boss.glb`, `jeoseung_boss.glb`, `mudang_wraith.glb`, `cheonyeo_ghost.glb`, `baekgol_skeleton.glb`)
- **핵심 전략**: 유료 Tripo API 대신 **100% 무료 오픈소스(`Hunyuan3D-2mv` / `TRELLIS.2`) + Charakuru식 머리/몸통 2분할(총 8장) + [`EL4CTEO/blender-skills`](https://github.com/EL4CTEO/blender-skills) + `v296` 영구 찢어짐/검은 띠 방지 가드**를 통합해, **`심안: 묵검` 전용 66본 GLB(8개 `M2M_*` 전투 클립 + WebP 2K + `hand_r` 대도 계약)**로 원스톱 생성·검증

---

## 1. 아키텍처 비교 (Charakuru+Tripo 유료 vs 우리 무료 v2.0 파이프라인)

| 단계 | Charakuru + Tripo P2.0 (유료 API) | 우리 무료 v2.0 파이프라인 (0원) | 구현 파일 |
| --- | --- | --- | --- |
| **1. 2D 2분할** | 원화 1장 → 머리 4면 + 몸통 4면 (8장) | 4면도 자동 크롭 → `head_mv/` (4장) + `body_mv/` (4장) + `split_meta.json` | `scripts/split_mv_head_body.py` |
| **2. 부위별 3D 생성** | Tripo P2.0 API (부위당 후보 4개) | Colab 무료 T4 `Hunyuan3D-2mv` 또는 L4/A100 `TRELLIS.2`로 `hero_head.glb` + `hero_body.glb` 독립 생성 | `scripts/colab/hero_3d_pipeline.ipynb` |
| **3. 목 접합 & 리깅** | Blender 5.2 + Blender MCP + `weighted-body.blend` | 목 단면 중심/비율 자동 스냅 → Boolean UNION → 국소 ±3.2cm 스무딩 → 66본 리깅 + **영구 찢어짐 방지 가드** | `scripts/blender/convert_charakuru_hero.py` |
| **4. 2K 텍스처 & QA** | Tripo 텍스처 + 수동 검수 | 좌/우 반신 투영 게이트 + 48회 UV 팽창 인페인팅 + `EL4CTEO/blender-skills` QA + `M2M_Idle/Slash` 스파이크 검출 + 3면(정면/측면/목 클로즈업) 자동 렌더 | `scripts/blender/convert_charakuru_hero.py` |
| **5. 런타임 계약 검증** | VRM 1.0 내보내기 | 10-Gate 하드 검증 (≤2.5MB WebP, ≤24k tris, `Hero_Body`, `hand_r`, 66본, 8클립) | `scripts/validate_hero_glb.py` |

---

## 2. 영구 내장된 결함 방지 가드 (`v295 → v296` 교훈 반영)

분할 생성만으로는 리깅·투영 결함이 저절로 사라지지 않으므로, 아래 4개 가드를 `convert_charakuru_hero.py` 본체에 영구 내장했습니다.

1. **코트 자락 찢어짐(등 뒤 스파이크) 원천 차단 (`sanitize_hero_weights`)**
   - 하체·코트 자락(`z < 0.86`) 전체 및 내측 허리/몸통(`0.86 <= z < 1.26`, `|x| < 0.25`)에서 팔·손·손가락·쇄골 본 가중치를 자동 제거하고 `pelvis`/`spine_01`/근접 허벅지 본으로 재배정합니다.
2. **목 접합부 찢어짐 방지 (`stitch_head_and_body` + 목 웨이트 그라데이션)**
   - 머리 목 하단을 흰 옷깃 안쪽 `2.5cm` 깊이로 삽입해 Boolean UNION 결합하고, `neck_z ± 3.2cm`만 국소 스무딩하며, `neck_z ± 4.5cm`에 `spine_03 → neck_01 → head` 연속 웨이트 그라데이션을 보장합니다.
3. **오른팔 검은 띠 및 턱 밑 얼룩 원천 차단 (`bake_4view_projection_texture`)**
   - 측면 투영에 좌/우 반신 게이트(`wx < cx + 0.02` / `wx > cx - 0.02`)와 허벅지 내측 감쇠(`×0.15`)를 적용하고, 투영 사각지대(턱 밑·옷 안쪽)를 **48회 UV 팽창 인페인팅**으로 채웁니다.
4. **실포즈 변형 스파이크 자동 검출 (`verify_pose_deformation`)**
   - `M2M_Idle@f15`, `M2M_Slash@f12` 실제 변형 메쉬의 최대 엣지 길이와 스파이크(`>0.22m`)를 자동 검사하고, 정면·우측면·목 클로즈업 3장 QA 렌더를 출력합니다.

---

## 3. 런타임 코드 계약 (절대 위반 금지)

`v2/js/glbhero.js`, `v2/js/weapons3d.js`, `v2/js/glbAnimMap.js`는 아래 6가지 계약을 전제로 동작합니다.

1. **`bodyMeshes[0]` 전신 바운딩박스 계약**: 머리와 몸통을 단일 `Hero_Body` 메시로 병합해야 키 스케일(`height || 2.45`)이 정확합니다.
2. **`hand_r` 본 이름 계약**: 대도(`hero_jade_dao.glb`)와 검기 트레일 앵커는 정확히 `hand_r` 본에 부착됩니다.
3. **8개 전투 애니메이션 클립 계약**: `M2M_Idle`, `M2M_Walk`, `M2M_Slash`, `M2M_Slash2`, `M2M_Slash3`, `M2M_Dodge`, `M2M_Block`, `M2M_Hit`.
4. **도포 염색 셰이더 계약 (`uCloakTint`)**: 피부 톤은 따뜻한 살구빛(`R > G * 1.07 && G > B * 1.12 && luma > 0.18`), 도포는 무채색으로 유지합니다.
5. **2단 하드 툰 셰이더 계약**: 런타임에 `MeshPhysicalMaterial(roughness: 0.94, metalness: 0.0, normalMap: null)` + 2단 셀 음영을 덮어씌우므로, 선명한 BaseColor 1장(WebP 2K)이 최적입니다.
6. **무기 메시 분리 계약**: 3D 입력 이미지는 칼을 들지 않은 맨손 A-포즈/T-포즈로 유지합니다.

---

## 4. 실행 방법 (Google Colab 원클릭 또는 로컬 CLI)

### 4.1 Google Colab 원클릭 실행 (권장 — 무료 T4 15GB 지원)
1. [Colab 노트북 열기](https://colab.research.google.com/github/ambbasa/blind-swordsman-proto/blob/main/scripts/colab/hero_3d_pipeline.ipynb)
2. `런타임 → 런타임 유형 변경 → GPU (T4 또는 L4)` 선택
3. 셀 1에서 `PIPELINE_MODE = 'multipart_2part'` 확인 후 **`런타임 → 모두 실행`**
4. 셀 5에서 자동 생성된 정면/우측면/목 클로즈업 QA 렌더 확인 및 Google Drive의 `hero_final.glb` 저장 확인

### 4.2 로컬 Blender CLI 직접 실행
```bash
# 1) 4면도 -> 머리 4면 + 몸통 4면 자동 분할
python3 scripts/split_mv_head_body.py \
  --mv-dir /path/to/views \
  --out-dir /path/to/split

# 2) 2분할 접합 + 66본 리깅 + 찢어짐 방지 + 2K 투영 베이킹 + QA 렌더
blender --background --python scripts/blender/convert_charakuru_hero.py -- \
  --head-input /path/to/hero_head.glb \
  --body-input /path/to/hero_body.glb \
  --split-meta /path/to/split/split_meta.json \
  --mv-dir /path/to/views \
  --head-mv-dir /path/to/split/head_mv \
  --blender-skills-dir /path/to/blender-skills \
  --donor v2/assets/models/hero.glb \
  --output v2/assets/models/hero.glb \
  --render-qa-dir /path/to/qa_renders \
  --max-tris 18000 --tex-size 2048 --transfer-weights --backup

# 3) 10-Gate 런타임 계약 검증
python3 scripts/validate_hero_glb.py v2/assets/models/hero.glb
```

---

## 5. 2차 확장 로드맵 (인간형 보스/몬스터)

동일한 2분할 무료 파이프라인으로 아래 5종에 순차 확장합니다.

| 우선순위 | 대상 GLB | 현재 tris / 용량 | 확장 포인트 |
| --- | --- | --- | --- |
| 1 | `gumiho_boss.glb` | 11,500 / 891KB | 얼굴·여우귀 2분할 클로즈업 효과 최대 |
| 2 | `jeoseung_boss.glb` | ~11,000 / 724KB | 흑립·두루마기 실루엣 개선 |
| 3 | `mudang_wraith.glb` | ~9,500 / 764KB | 무복·장신구 디테일 강화 |
| 4 | `cheonyeo_ghost.glb` | ~10,500 / 1.1MB | 소복·긴 머리 실루엣 정교화 |
| 5 | `dokkaebi_boss.glb` | 11,000 / 892KB | 근육 체형·도깨비 뿔 디테일 강화 |
