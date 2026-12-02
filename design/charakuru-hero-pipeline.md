# 심안: 묵검 — Charakuru + Tripo P2.0 주인공 3D 리뉴얼 기획서

- **문서 버전**: v1.0 (기준 배포선: `v294` / `399ae8e`)
- **1차 적용 대상**: 주인공(`v2/assets/models/hero.glb`)
- **2차 확장 대상**: 인간형 보스·정예(`gumiho_boss.glb`, `jeoseung_boss.glb`, `mudang_wraith.glb`, `cheonyeo_ghost.glb`, `baekgol_skeleton.glb`)
- **핵심 전략**: Charakuru의 **8뷰 멀티뷰 생성 → Tripo P2.0 머리/몸통 분리 3D → Blender 도너 웨이트 전송** 구간만 차용하고, 최종 VRM 대신 **`심안: 묵검` 전용 66본 GLB(8개 `M2M_*` 전투 클립 + WebP 2K + `hand_r` 대도 계약)**로 자동 변환해 런타임 코드 무수정 드롭인(Drop-in) 교체

---

## 1. 도입 배경 및 정량 목표

### 1.1 현재 `hero.glb` 실측 스펙 vs 리뉴얼 목표

| 항목 | 현재 `hero.glb` (v294) | 리뉴얼 목표 (Charakuru + Tripo P2.0) | 비고 |
| --- | --- | --- | --- |
| **삼각형 수** | 21,180 tris (몸통 17,154 + 손 3,824 + 검 202) | **16,000 ~ 22,000 tris** (상한 24,000) | 모바일 WebGL 60fps 예산 유지 |
| **토폴로지** | 단일 전신 생성 기반 (얼굴/갓/도포 디테일 한계) | **머리 4뷰 + 몸통 4뷰 분리 생성** (Tripo P2.0 쿼드) | 컷씬·로비 클로즈업 품질 대폭 상승 |
| **스켈레톤** | `hero_Armature` 66본 (`pelvis`, `hand_r` 등) | **기존 66본 100% 유지** (VRM 본 자동 리매핑) | `glbhero.js`·`weapons3d.js` 무수정 호환 |
| **애니메이션** | 8개 `M2M_*` 클립 (Idle/Walk/Slash1~3/Dodge/Block/Hit) | **기존 8개 클립 100% 이식** | 전투 프레임·히트박스 타이밍 회귀 0% |
| **머티리얼 / 드로우콜** | 6개 (몸통 1 + 손 1 + 검 4) | **몸통 1~2개** (대도는 `weapons3d.js` 동적 부착) | 드로우콜 절감 |
| **텍스처** | WebP 2K (`Hero_Ucupaint_Baked_2K`) | **WebP 2K (BaseColor 최대 2048px)** | `glbhero.js` 2단 하드 툰 셰이더 최적화 |
| **파일 용량** | 1.6 MB | **1.2 ~ 2.2 MB** (상한 2.5 MB) | 초기 로딩 시간 유지 |

### 1.2 기대 효과
1. **실루엣 및 얼굴·갓·도포 디테일 향상**: Charakuru가 머리와 몸통을 각각 4방향으로 분리 생성해 결합하므로, 맹인 검객의 갓·안대·도포 깃·허리띠 장신구가 로비 및 Tier 3/4 시네마틱 클로즈업에서도 뭉개지지 않습니다.
2. **관절 변형 품질 개선**: `weighted-body.blend` 도너 웨이트 전송과 Tripo P2.0 네이티브 쿼드 토폴로지 덕분에 3연타 검술(`M2M_Slash3`)·회피(`M2M_Dodge`) 시 어깨·겨드랑이·무릎 찢어짐이 줄어듭니다.
3. **제로 회귀(Zero Regression)**: VRM 런타임(`@pixiv/three-vrm`)을 도입하지 않고 기존 `hero.glb` 스켈레톤·클립·머티리얼 계약으로 변환하므로 프레임 드랍·GC 부하·코드 충돌이 없습니다.

---

## 2. 런타임 코드 계약 (절대 위반 금지)

`v2/js/glbhero.js`, `v2/js/weapons3d.js`, `v2/js/glbAnimMap.js`는 아래 6가지 계약을 전제로 동작합니다.

1. **`bodyMeshes[0]` 전신 바운딩박스 계약 (`glbhero.js:204-213`)**
   - `makeHeroGlb(height)`는 첫 번째 비-아웃라인/비-검 메시(`bodyMeshes[0]`)의 `Box3` 높이로 캐릭터 전체 스케일(`height || 2.45`)을 정규화합니다.
   - 따라서 **몸통과 머리를 단일 `Hero_Body` 메시로 병합**해야 키 스케일 왜곡이 발생하지 않습니다.
2. **`hand_r` 본 이름 계약 (`glbhero.js:232`, `weapons3d.js:251`)**
   - `attachHeroGreatDao3D`와 검기 트레일 앵커는 정확히 `o.isBone && o.name === 'hand_r'`를 검색합니다.
   - VRM의 `rightHand` / `J_Bip_R_Hand`는 반드시 `hand_r`로 매핑되어야 합니다.
3. **8개 전투 애니메이션 클립 계약 (`glbAnimMap.js`)**
   - 필수 클립: `M2M_Idle`, `M2M_Walk`, `M2M_Slash`, `M2M_Slash2`, `M2M_Slash3`, `M2M_Dodge`, `M2M_Block`, `M2M_Hit`.
   - `isExternalAnimGlb`가 외부 모션으로 인식해 절차 포즈(`glbpose.js`)를 비활성화하고 원본 전투 모션을 100% 재생합니다.
4. **도포 염색 셰이더 계약 (`glbhero.js:158-167`)**
   - `uCloakTint` 셰이더는 텍스처 픽셀의 `R > G * 1.07 && G > B * 1.12 && luma > 0.18` 조건으로 피부를 자동 보호하고 나머지 의복 영역만 염색합니다.
   - 따라서 텍스처 채색 시 **피부 톤은 따뜻한 살구빛**, **도포는 무채색(먹색/회백색/감청색)**으로 유지해야 스킨/강화 염색이 자연스럽게 먹힙니다.
5. **2단 하드 툰 셰이더 계약 (`glbhero.js:170-189`)**
   - `glbhero.js`가 런타임에 `MeshPhysicalMaterial(roughness: 0.94, metalness: 0.0, normalMap: null)` + 2단 셀 음영 + 순백 하드 림라이트를 덮어씌웁니다.
   - 따라서 GLB에 과도한 MToon 윤곽선 메시나 무거운 Normal/Metallic 텍스처를 넣을 필요 없이, **선명하고 명암 대비가 절제된 BaseColor 텍스처 1장(WebP)**에 집중하는 것이 시각적으로도, 용량 면에서도 최선입니다.
6. **무기 메시 분리 계약 (`weapons3d.js:252`)**
   - 주인공의 비취 대도(`hero_jade_dao.glb`)는 런타임에 `hand_r`에 동적 장착됩니다.
   - Charakuru 원본 일러스트에서 **칼을 들고 있지 않은 맨손 A-포즈/T-포즈**로 3D를 생성해야 손에 중복 칼 메쉬가 붙지 않습니다.

---

## 3. End-to-End 7단계 제작 워크플로

### Step 0. 사전 준비 (로컬 작업 PC)
- **필수 설치**:
  - Node.js 22 이상
  - Chromium 계열 브라우저 (Chrome 등) + Tripo 계정 로그인 (P2.0 생성용 크레딧 확보)
  - Blender 5.2 + VRM Add-on for Blender + Blender MCP
  - [Charakuru v1.1.0+ 릴리즈 ZIP](https://github.com/nanocle/Charakuru/releases) 압축 해제
  - AI 에이전트 (Codex / Claude Code 등)
- **원본 일러스트 준비**:
  - 현재 프로젝트 레퍼런스: `v2/assets/hero/lobby_hero_latest.webp`, `v2/assets/portraits/portrait_hero.webp`
  - **중요**: 3D 생성용 입력 이미지는 **① 무기(검) 제거된 맨손 전신**, **② 팔을 30~45도 벌린 대칭 A-포즈**, **③ 배경 투명/단색**, **④ 갓/안대/도포 자락이 몸과 겹치지 않는 구도**로 정리한 1장(PNG, 최대 20MB)을 준비합니다.

### Step 1. Charakuru 8장 멀티뷰 생성 & 수묵 아트 통제
- Charakuru 로컬 앱(`http://127.0.0.1:8766`)에서 원본 일러스트를 등록하고 머리 4방향 + 몸통 4방향(총 8장) 생성을 요청합니다.
- **아트 디렉션 통제 포인트** (`character-material-brushup` 단계):
  - 서브컬처 애니메이션(VTuber) 특유의 과도한 눈 크기·파스텔 톤·하이라이트를 배제하고, **하데스(Hades) + 조선 수묵 다크 판타지(먹색 도포, 흰 붕대/안대, 차분한 먹선 주름, 절제된 붉은/비취 포인트)** 톤을 명시합니다.
  - 갓(흑립)을 쓰는 경우: 갓 챙이 너무 얇으면 Tripo에서 끊어지므로 **챙 두께를 실제보다 2~3배 두껍게** 그리거나, 갓이 없는 안대 검객 버전으로 먼저 뽑은 뒤 Blender에서 깔끔한 로우폴리 갓을 별도 결합하는 편이 실루엣이 가장 깨끗합니다.
  - 도포 하단 자락은 **발목 위(종아리 중간) 길이**로 정리하고, 앞트임/옆트임을 넣어 달리기·회피 시 다리가 뚫고 나오는 현상을 최소화합니다.

### Step 2. Tripo P2.0 머리/몸통 후보 생성 및 선택
- 에이전트가 Tripo에서 머리 4개 + 몸통 4개 후보를 생성합니다.
- **선택 기준**:
  1. **정수리·뒷목·어깨 라인**: 뭉개짐 없이 각이 살아있는 후보
  2. **손가락 분리**: 오른손(`hand_r`)이 대도를 쥘 수 있도록 엄지·손바닥 형태가 무너지지 않은 후보
  3. **하체 실루엣**: 두 다리 사이가 붙어 있지 않고(가랑이 뚫림 확인) 발바닥이 수평인 후보

### Step 3. 비율 조정 & 도너 웨이트 전송
- Charakuru UI에서 전신 삼면도 비율을 **기존 `hero.glb`와 유사한 7~7.5등신 동양 검객 체형**으로 맞춥니다(SD/애니메이션 과대두 비율 금지).
- Blender 도너 웨이트 전송(`avatar-weight-transfer`) 완료 후 걷기 검수 화면에서 **어깨 들림·겨드랑이 함몰·도포 찢어짐**이 없는지 확인하고 VRM 파일(예: `hero_charakuru.vrm`)을 저장합니다.

### Step 4. `심안: 묵검` 전용 GLB 자동 변환 (스크립트 실행)
저장소에 포함된 `scripts/blender/convert_charakuru_hero.py`를 실행해 VRM을 기존 `hero.glb` 규격으로 자동 변환합니다.

```bash
# 1) 안전 백업 포함 변환 (권장)
blender --background --python scripts/blender/convert_charakuru_hero.py -- \
  --input /path/to/hero_charakuru.vrm \
  --donor v2/assets/models/hero.glb \
  --output v2/assets/models/hero.glb \
  --max-tris 21000 \
  --tex-size 2048 \
  --backup
```

**스크립트가 자동으로 수행하는 작업**:
1. 기존 `hero.glb`에서 66본 `hero_Armature`와 8개 `M2M_*` 전투 클립 추출
2. Charakuru VRM 메시 임포트 및 아웃라인/더미/중복 검 메시 정리
3. VRM 0.x / 1.0 / VRoid(`J_Bip_*`) / Mixamo 버텍스 그룹을 `hero_Armature` 66본으로 자동 리매핑
4. SpringBone(옷자락·머리카락 보조 본) 버텍스 그룹을 가장 가까운 코어 본(`pelvis`, `spine_01`, `head`)에 웨이트 병합 후 정규화
5. 도너 `Hero_Body`의 높이·발바닥(`Z=0`)·정면 방향에 자동 정렬 및 스케일 매칭
6. 폴리곤 예산(`--max-tris`) 초과 시 스킨 유지 Decimate 적용 + 단일 `Hero_Body` 메시 통합
7. BaseColor 텍스처 2K 리사이즈 + `roughness=0.92, metallic=0.0` 정리 후 WebP 압축 GLB 내보내기

### Step 5. 자동 규격 검증 (10개 하드 게이트)
```bash
python3 scripts/validate_hero_glb.py v2/assets/models/hero.glb
```
- **통과 기준**: `FAIL 0건` (파일 크기 ≤ 2.5MB, 삼각형 ≤ 24,000, `Hero_Body` 첫 메시, `hand_r` 본 존재, 8개 `M2M_*` 클립 완비, WebP 텍스처 적용, 바운딩박스 비율 정상).

### Step 6. 실게임 WebGL 검수 & 배포
1. 로컬 서버 또는 배포 후 Headless Chromium(390×844)으로 아래 4장면 스크린샷 육안 검수:
   - 로비 대기(`M2M_Idle`) — 얼굴·갓·도포 톤·대도 그립 위치
   - 3연타 검술(`M2M_Slash`~`Slash3`) — 어깨/팔꿈치 변형 및 검기 트레일 정렬
   - 회피(`M2M_Dodge`) — 도포 하단 클리핑 여부
   - 스테이지 4 보스 시네마틱(`?dev=1&boss=1&stage=4`) — 클로즈업 림라이트·색감 조화
2. 이상 없으면 표준 배포 절차 실행:
   - `python3 scripts/bump_version.py v295`
   - `node scripts/sim_60fps_audit.mjs`
   - GitHub 푸시 및 라이브 URL 검증

---

## 4. 트러블슈팅 가이드

| 증상 | 원인 | 해결 방법 |
| --- | --- | --- |
| **어깨가 안쪽으로 꺾이거나 팔이 부자연스러움** | Charakuru 출력이 T-포즈이고 도너 `hero.glb`가 A-포즈(또는 반대)인 바인드포즈 차이 | 변환 스크립트에 `--transfer-weights` 옵션을 켜 도너 메시 기준 표면 웨이트를 보강하거나, Blender에서 변환 전 팔 본 각도를 도너와 일치시킨 뒤 `Apply Armature Modifier → Re-bind` 적용 |
| **대도(`hero_jade_dao.glb`)가 손바닥에서 어긋남** | `hand_r` 위치 대비 새 모델 팔 길이 차이 | `scripts/blender/convert_charakuru_hero.py`는 도너 `hero_Armature`의 `hand_r`을 그대로 쓰므로, Charakuru 삼면도 비율 단계에서 팔 길이를 도너와 맞춰주면 오차 최소화. 미세 보정은 `v2/js/weapons3d.js`의 `HERO_GRIP_LOCAL` 조정 |
| **도포 색 변경 시 얼굴/손까지 염색됨** | BaseColor 피부 영역이 너무 어둡거나 회색빛을 띰 | BaseColor 텍스처의 피부 채도/명도를 올려 `R > G*1.07 && G > B*1.12` 조건 충족 |
| **전투 중 캐릭터 키가 비정상적으로 크거나 작음** | 머리와 몸통이 분리되어 `bodyMeshes[0]`이 머리만 측정 | `convert_charakuru_hero.py`의 기본 동작(단일 `Hero_Body` 병합) 유지 |

---

## 5. 2차 확장 로드맵 (인간형 보스/몬스터)

주인공 파일럿 검증이 완료되면 동일한 패턴으로 아래 5종에 순차 확장합니다.

| 우선순위 | 대상 GLB | 현재 tris / 용량 | 확장 포인트 |
| --- | --- | --- | --- |
| 1 | `gumiho_boss.glb` | 11,500 / 891KB | Tier 3/4 시네마틱 클로즈업 효과 최대. 꼬리 파츠는 도너 `pelvis` 또는 꼬리 본에 매핑 |
| 2 | `jeoseung_boss.glb` | ~11,000 / 724KB | 흑립·두루마기 실루엣 개선 효과가 주인공과 가장 유사 |
| 3 | `mudang_wraith.glb` | ~9,500 / 764KB | 무복·부채/방울 장식 디테일 강화 |
| 4 | `cheonyeo_ghost.glb` | ~10,500 / 1.1MB | 소복·긴 머리 실루엣 정교화 |
| 5 | `dokkaebi_boss.glb` | 11,000 / 892KB | 인간형 근육 체형이라 삼면도 비율만 넓히면 적용 가능 |

*(비인간형 보스/크리처 — `imugi_king_boss`, `samjoko`, `bulgasari_charger`, `jangsanbeom`, `jangseung_stone` — 는 Charakuru 대신 Tripo P2.0 단독 생성 + 기존 `rig_eastern_monster.py` 파이프라인 유지)*
