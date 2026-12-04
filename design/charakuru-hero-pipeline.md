# 심안: 묵검 — 무료 Tripo Web + Colab T4 + Blender 5.3 + `EL4CTEO/blender-skills` 3D 히어로 파이프라인 아키텍처

- **문서 버전**: v3.2 (무료 Tripo Web 1급 지원 + 12-Gate+ 품질 게이트)
- **1차 적용 대상**: 주인공(`v2/assets/models/hero.glb`)
- **2차 확장 대상**: 인간형 보스·정예(`gumiho_boss.glb`, `jeoseung_boss.glb`, `mudang_wraith.glb`, `cheonyeo_ghost.glb`, `baekgol_skeleton.glb`)
- **핵심 전략**: 유료 Tripo API 없이 **`studio.tripo3d.ai` 무료 웹(Multi-View)** 또는 **Colab 무료 T4(`Hunyuan3D-2mv`)**로 생성한 원형 GLB를, **`scripts/split_mv_head_body.py --tripo-matte`** 무헤일로 4면 키트 + **Blender 5.3(`convert_charakuru_hero.py`)** + **[`EL4CTEO/blender-skills`](https://github.com/EL4CTEO/blender-skills) 4종 QA 훅** + **12-Gate+ JSON 검증(`validate_hero_glb.py`)**으로 원스톱 변환·검증합니다.

---

## 1. 아키텍처 비교 (v3.2 무료 Tripo Web 2분할 vs 전신 1-Part vs Colab T4)

| 단계 | `tripo_web_2part` (권장 · 0원) | `tripo_web_full` / `hunyuan2mv_free_t4` | 구현 파일 |
| --- | --- | --- | --- |
| **1. 4면 분할 & 매트 키트** | 4면도 → `head_mv/` + `body_mv/` + `tripo_ready/{head_4mv,body_4mv,full_4mv}/` (`#ECEEF2` 무헤일로 매트 + 투명 RGBA) | 전신 `full_4mv/` 또는 `tpose_4mv/` 직접 사용 | `scripts/split_mv_head_body.py` |
| **2. 무료 3D 원형 생성** | `studio.tripo3d.ai` Multi-View 2회 (`hero_head.glb` + `hero_body.glb`) | `full_4mv/` 1회(`hero_full.glb`) 또는 Colab T4 `Hunyuan3D-2mv` | `scripts/colab/hero_3d_pipeline.ipynb` |
| **3. 목 접합 & 66본 리깅** | 목 중심/비율 자동 스냅 (`--neck-z-ratio 0.785`) → 무봉제 목 접합 → 66본 리깅 + 스파이크 방지 가드 | 단일 메쉬 T-포즈 정렬 + 66본 리깅 + 외곽 팔 웨이트 정제 | `scripts/blender/convert_charakuru_hero.py` |
| **4. 텍스처 & 캐비티 베이킹** | `--texture-mode hybrid` (Tripo 3D 텍스처 보존 + `--face-blend 0.35` 얼굴/눈가리개 보정 + `--bake-cavity 0.22` AO/노멀 음영 베이킹) + `--webp-quality 88` | `hybrid` / `preserve_tripo` / `project_4mv` 선택 가능 | `scripts/blender/convert_charakuru_hero.py` |
| **5. QA 렌더 & 12-Gate+** | `EL4CTEO/blender-skills` 4훅(`qa_check`, `rig_check`, `texel_density`, `mesh_stats`) + 7패널 QA 스트립 + **12-Gate+ (`--json`)** | 동일 (`<=24k tris`, `<=2.5MB WebP`, 와인딩/파편/UV/스킨 audit) | `scripts/validate_hero_glb.py` |

---

## 2. Tripo Web 품질 극대화 및 결함 방지 설계 (`v312/v313` 교훈 반영)

1. **무헤일로 중성 매트 키트 (`split_mv_head_body.py --tripo-matte`)**
   - 리사이즈 전 RGB 외곽 블리딩(`bleed_rgba_edges`) + 재디헤일로(`dehalo_rgba`)로 투명 가장자리 어두운 알파 링을 제거하고, `#ECEEF2` (`--tripo-bg 236,238,242`) 불투명 매트 + 10% 균일 1:1 패딩(`--tripo-pad 0.10`)으로 4면 기준선을 1px 단위로 일치시킵니다.
   - Tripo Studio Multi-View 4슬롯 순서는 반드시 **`Front -> Left -> Back -> Right`** 순서로 업로드합니다.
2. **Tripo 텍스처 보존 + 런타임 2단 툰 음영 호환 (`--texture-mode hybrid`)**
   - `v2/js/glbhero.js`는 런타임에 `normalMap: null`, `roughness: 0.94`, `metalness: 0.0`, `emissiveIntensity: 0.14`의 2단 툰 셰이더를 덮어씁니다.
   - 기존 4면 투영(`project_4mv`)만 사용하면 턱 밑·옷깃·겨드랑이가 뭉개지므로, **`hybrid`(기본값)**로 Tripo의 3D 일관 PBR BaseColor를 보존하면서 `--bake-cavity 0.22`로 AO·캐비티·노멀 요철을 BaseColor에 직접 굽고, `--face-blend 0.35`로 눈가리개·얼굴 디테일을 보강합니다.
3. **glTF 와인딩 보존 & 미세 파편 제거 (`v312 / v313` 회귀 가드)**
   - `--recalc-normals`는 기본 **OFF**로 두어 Tripo/glTF 원본 면 와인딩을 보존하며, 연결 요소 검사로 부유 미세 파편(floating shards)을 정리합니다.
   - WebP는 `--webp-quality 88`부터 시작해 `2.45MB` 초과 시 품질을 자동 하향해 `<=2.5MB` 계약을 보장합니다.
4. **코트 자락 & 외곽 팔 스파이크 원천 차단**
   - 하체/내측 몸통 팔 본 제거, 외곽 팔(`|x|>0.26, y>1.20`)의 `pelvis`/`spine_01~03` 가중치 0화, `M2M_Idle`/`M2M_Slash` 실포즈 변형 스파이크 검출 및 7패널 QA(`qa_front/right/back/left/walk/slash/neck_closeup.png` + `qa_7panel_sheet.png`)를 출력합니다.

---

## 3. 런타임 코드 계약 (절대 위반 금지)

`v2/js/glbhero.js`, `v2/js/weapons3d.js`, `v2/js/glbAnimMap.js`는 아래 6가지 계약을 전제로 동작합니다.

1. **`bodyMeshes[0]` 전신 바운딩박스 계약**: `Hero_Body` 단일 전신 메시여야 키 스케일(`height || 2.45`, 원본 `1.4~2.5m`, `X/Y` 날개폭 비율 `0.72~1.12`)이 정확합니다.
2. **`hand_r` 본 이름 계약**: 대도(`hero_jade_dao.glb`)와 검기 트레일 앵커는 정확히 `hand_r` 본에 부착됩니다.
3. **8개 전투 애니메이션 클립 계약**: `M2M_Idle`, `M2M_Walk`, `M2M_Slash`, `M2M_Slash2`, `M2M_Slash3`, `M2M_Dodge`, `M2M_Block`, `M2M_Hit`.
4. **도포 염색 셰이더 (`uCloakTint`) 주의사항**:
   - BaseColor 피부 톤은 따뜻한 살구빛(`R >= 1.07*G`, `G >= 1.12*B`)으로 유지합니다.
   - 참고: `glbhero.js:123`의 `emissiveIntensity: 0.14`로 인해 `cLum <= 0.14`가 되어 `step(0.18, cLum)`(`glbhero.js:163`)이 런타임에 발동하지 않는 상태이므로, `validate_hero_glb.py`는 이를 `WARN`으로 리포트합니다(Colab에서 `--strict` 기본 미사용).
5. **단일 머티리얼 & WebP 2K 계약**: 단일 머티리얼 + `image/webp` 임베드 텍스처 (`<=24,000 tris`, `<=2.5MB`).
6. **무기 메시 분리 계약**: Tripo/3D 입력 이미지는 칼을 들지 않은 90° 맨손 T-포즈로 유지합니다.

---

## 4. 실행 방법 (Google Colab 원클릭 또는 로컬 CLI)

### 4.1 Google Colab (무료 Tripo Web 2분할 권장)
1. [Colab 노트북 열기](https://colab.research.google.com/github/ambbasa/blind-swordsman-proto/blob/main/scripts/colab/hero_3d_pipeline.ipynb) (`T4 GPU` 또는 `CPU` 런타임 모두 가능; Blender 베이킹/QA 렌더는 T4 권장)
2. **Step 1**: `MESH_SOURCE = 'tripo_web_2part'` (또는 크레딧 절약형 `'tripo_web_full'`), `TEXTURE_MODE = 'hybrid'` 선택
3. **Step 2**: 자동 다운로드된 `tripo_free_upload_kit.zip` 압축 해제 → `TRIPO_FREE_CHECKLIST.txt` 순서대로 `studio.tripo3d.ai` Multi-View(`Front/Left/Back/Right`)에 `head_4mv/`와 `body_4mv/` 업로드 → `hero_head.glb`, `hero_body.glb` 저장
4. **Step 3**: GLB 2개 업로드(또는 Google Drive `/MyDrive/blind-swordsman-hero/tripo_inputs/` 캐시) → 자동 프리플라이트 검수(트라이앵글/바운딩/텍스처)
5. **Step 4~5**: Blender 5.3 변환 + `validate_hero_glb.py --json` 12-Gate+ Scorecard 확인 + 7패널 QA 스트립 검수 + `hero_final.glb` 다운로드

### 4.2 Windows 로컬 PC 원클릭 실행 (Colab T4 대안 — RTX 3070 + Blender 5.3)
Colab T4 런타임 연결이 어려울 때 개인 PC에서 Colab v3.2와 1:1 동일 파이프라인을 실행합니다.

```powershell
# A) 무료 Tripo Web 2분할 (권장 · 0원)
.\scripts\run_hero_3d_local.ps1 -PrepOnly              # 1) build/hero_local/split/tripo_ready/ 무헤일로 매트 생성
# -> studio.tripo3d.ai Multi-View(Front/Left/Back/Right)에서 hero_head.glb, hero_body.glb 저장
#    위치: build/hero_local/tripo_inputs/hero_head.glb, hero_body.glb
.\scripts\run_hero_3d_local.ps1                        # 2) Blender 5.3 변환 + 7패널 QA + 12-Gate+ JSON 검증

# B) 무료 Tripo Web 전신 1파트 (tripo_inputs/hero_full.glb)
.\scripts\run_hero_3d_local.ps1 -Source tripo_web_full

# C) 100% 오프라인 로컬 GPU (Hunyuan3D-2mv -> Blender 5.3)
.\scripts\run_hero_3d_local.ps1 -Source hunyuan2mv

# D) 12-Gate+ 통과 후 게임 모델(v2/assets/models/hero.glb) 배포
.\scripts\run_hero_3d_local.ps1 -Deploy
```

### 4.3 로컬 CLI 수동 실행 (세부 플래그 참고)
```bash
# 1) 4면도 -> Charakuru 8면 + Tripo 무헤일로 매트 키트 생성
python3 scripts/split_mv_head_body.py \
  --mv-dir design/character-concepts/ember-eastern-mv/tpose_4mv \
  --out-dir /tmp/hero_split \
  --size 1024 \
  --tripo-matte

# 2A) 2분할 Tripo GLB (tripo_web_2part) 변환 + 하이브리드 텍스처 + 7패널 QA
blender --background --python-exit-code 1 --python scripts/blender/convert_charakuru_hero.py -- \
  --head-input /path/to/hero_head.glb \
  --body-input /path/to/hero_body.glb \
  --split-meta /tmp/hero_split/split_meta.json \
  --mv-dir design/character-concepts/ember-eastern-mv/tpose_4mv \
  --head-mv-dir /tmp/hero_split/head_mv \
  --blender-skills-dir /path/to/blender-skills \
  --donor v2/assets/models/hero.glb \
  --output /tmp/hero_final.glb \
  --render-qa-dir /tmp/qa_renders \
  --texture-mode hybrid --bake-cavity 0.22 --face-blend 0.35 --neck-z-ratio 0.785 \
  --max-tris 18000 --tex-size 2048 --webp-quality 88 --rotate-z 0.0 --transfer-weights

# 2B) 단일 전신 Tripo/VRM GLB (tripo_web_full) 변환
blender --background --python-exit-code 1 --python scripts/blender/convert_charakuru_hero.py -- \
  --input /path/to/hero_full.glb \
  --mv-dir design/character-concepts/ember-eastern-mv/tpose_4mv \
  --blender-skills-dir /path/to/blender-skills \
  --donor v2/assets/models/hero.glb \
  --output /tmp/hero_final.glb \
  --render-qa-dir /tmp/qa_renders \
  --texture-mode hybrid --bake-cavity 0.22 --face-blend 0.35 \
  --max-tris 18000 --tex-size 2048 --webp-quality 88 --rotate-z 0.0 --transfer-weights

# 3) 12-Gate+ 런타임/리깅 계약 검증 (JSON 리포트)
python3 scripts/validate_hero_glb.py /tmp/hero_final.glb --max-tris 24000 --max-mb 2.5 --json
```

---

## 5. 트러블슈팅 (자주 발생하는 문제 & 해결법)

| 증상 / 게이트 경고 | 원인 | 해결 방법 |
| --- | --- | --- |
| **Tripo 3D 가장자리에 검은 띠/얼룩** | 투명 PNG의 알파 안티앨리어싱 잔여물 | `split_mv_head_body.py --tripo-matte`로 생성된 `tripo_ready/` `#ECEEF2` 불투명 매트 사용 |
| **얼굴/측면 좌우 반전 또는 찌그러짐** | Tripo Multi-View 슬롯 순서 오류 | 반드시 `Slot1=front, Slot2=left, Slot3=back, Slot4=right` 순서 준수 |
| **면 뒤집힘(inside-out) / 검은 셰이딩** | 과도한 노멀 재계산 또는 비다양체 구멍 | `--recalc-normals` OFF 유지(기본값), Tripo Smart Mesh/원본 glTF 와인딩 보존 |
| **부유 미세 파편 (Floating shards)** | Tripo 배경 아티팩트 또는 목 접합 잔해 | `convert_charakuru_hero.py` 연결 요소 정리 + `validate_hero_glb.py` 파편 게이트 확인 |
| **파일 크기 2.5MB 초과** | WebP 품질 과다 또는 비-WebP 텍스처 | `--webp-quality 88` 사용(초과 시 자동 하향) 또는 `--tex-size 1024`로 축소 |
| **`uCloakTint` WARN 발생** | `v2/js/glbhero.js:123` `emissiveIntensity=0.14`와 `:163` 임계값 `0.18` 불일치 | 정상 알려진 WARN(피부 RGB는 유지하고 Colab/로컬에서 `--strict` 미사용) |

---

## 6. 2차 확장 로드맵 (인간형 보스/몬스터)

동일한 무료 Tripo Web 2분할 + Blender 66본 파이프라인으로 아래 5종에 순차 확장합니다.

| 우선순위 | 대상 GLB | 현재 tris / 용량 | 확장 포인트 |
| --- | --- | --- | --- |
| 1 | `gumiho_boss.glb` | 11,500 / 891KB | 얼굴·여우귀 2분할 클로즈업 효과 최대 |
| 2 | `jeoseung_boss.glb` | ~11,000 / 724KB | 흑립·두루마기 실루엣 개선 |
| 3 | `mudang_wraith.glb` | ~9,500 / 764KB | 무복·장신구 디테일 강화 |
| 4 | `cheonyeo_ghost.glb` | ~10,500 / 1.1MB | 소복·긴 머리 실루엣 정교화 |
| 5 | `dokkaebi_boss.glb` | 11,000 / 892KB | 근육 체형·도깨비 뿔 디테일 강화 |
