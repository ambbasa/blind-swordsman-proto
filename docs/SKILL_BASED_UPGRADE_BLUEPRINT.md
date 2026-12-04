# 심안: 묵검 (`v352`) 보유 전문 스킬 기반 상세 개선 청사진

현재 프로젝트에 설치된 **게임 개발 전문 스킬 20+종**을 그대로 활용해, 임시 도형·촌스러운 이펙트 없이 **상용 인디/모바일 액션 게임 수준**으로 끌어올리기 위한 영역별 상세 실행안입니다.

---

## 1. 전투·손맛·보스전 스킬군

| 보유 스킬 | 현재 `v352` 한계 | 구체적 리모델링 개선안 | 대상 파일 |
| :--- | :--- | :--- | :--- |
| **`game-dev-combat-skill-polish`** | 스킬별 타이밍·아트 품질 편차가 크고 3타 피니셔·보스 강타의 시각 언어가 제각각 | 주인공 8대 무구 피니셔와 4대 보스 주력 스킬을 스텝 프레임으로 점검하고 **타이밍(타격 시점 리코일 일치) · 아트(검은 배경 가산 텍스처·카메라 방향 리본·작은 고온 코어+파편+식어가는 바닥 흔적)** 2축으로 8/10 이상 끌어올림 | `combatEngine.js`, `bossFx.js`, `simanVfx3d.js` |
| **`game-dev-combat-animation`** | 일반 근접 몹·보스 일부 공격에서 팔·무기 스윙 궤적과 실제 타격 프레임이 미세하게 어긋남 | 상완·전완·칼날 의도 기반 키프레임 정리 및 보스 일반공격(`melee`)·돌진(`charge`)·내려찍기(`slam`)의 임팩트 프레임을 스킨드 메시 실측 기준으로 100% 싱크 | `glbboss.js`, `glbhero.js`, `inkmonsters3d.js` |
| **`parry-guard`** + **`attack-tell`** | 보스 일반공격 백금 섬광(`v351`)이 추가됐으나, 일반 정예 돌진/강타에도 동일 규격의 패링 신호가 필요 | 정예 돌진·장승 내려찍기에도 타격 `0.22초` 전 백금 섬광+금속 신호음 통일, 패링 경계 1틱 전/후 단위 테스트 고정 | `combatEngine.js`, `runLoop.js`, `weaponTrail.js` |
| **`poise-stagger`** + **`boss-design`** | 4대 보스가 19종 패턴을 공유해 막별 보스 고유의 "대표 시험(Exam)" 인상이 약함 | 1막 도깨비(근접 패링+강타), 2막 구미호(환영+공간 도넛), 3막 저승사자(리듬 패링+거리 절단), 4막 이무기(독룡탄 반사+종합 시험)으로 패턴 풀을 정예화 | `bossPatterns.js`, `bossEngine.js`, `stages.js` |
| **`game-feel`** | 피격·패링·3타의 셰이크·줌펀치는 완료됐으나, 적 피격 순간의 **스쿼시/스트레치(경직 찌그러짐) 및 넉백 복원**이 단조로움 | 적 피격 시 `0.12초` 방향성 경직 스케일(`1.14 / 0.88`) + 오버슈트 탄성 복구(항상 원복 보장) 추가 | `inkmonsters3d.js`, `combatEngine.js` |

---

## 2. 3D 그래픽·재질·셰이더·VFX 스킬군

| 보유 스킬 | 현재 `v352` 한계 | 구체적 리모델링 개선안 | 대상 파일 |
| :--- | :--- | :--- | :--- |
| **`threejs-aaa-graphics-builder`** | 톤매핑·3점 라이팅은 적용됐으나, 1~4막 아레나 바닥·프롭의 **원경/중경/근경 레이어 밀도**가 아직 평면적 | 전경(살짝 흐린 낙엽·안개) / 중경(전투 바닥·파괴 기물 3종: 화약 항아리·빙정 석등·향로) / 원경(막별 실루엣 병풍·건축물) 3층 깊이감 강화 | `inkarena.js`, `stageScenery.js`, `inkfloor.js` |
| **`3d-kasumidera-ultra-realism`** | 1~4막이 주로 안개 색과 조명 색만 달라 보임 | 1막(비 젖은 장터 돌바닥 스페큘러), 2막(대숲 댓잎+산안개), 3막(혈월 진홍 림+부유 잿가루), 4막(무간 금흑 균열 바닥)으로 재질 반응 차별화 | `inkfloor.js`, `inkatmos.js`, `actTheme3d.js` |
| **`3d-metal-material`** + **`3d-cloth-material`** | 로비에는 PMREM HDR 반사가 적용됐으나, **전투 중 보스 무기(철퇴·낫·삼지창)와 주인공 도포**의 하이라이트 밀도가 아직 약함 | 보스 무기 GLB에도 `getMetalStudioEnv` PMREM 명시 바인딩 + 주인공 도포 4종별 비단/마포/금사 `sheenRoughness` 대비 극대화 | `glbboss.js`, `weapons3d.js`, `glbhero.js` |
| **`3d-wood-material`** + **`3d-paper-material`** | 스테이지 목조 기둥·장승·부적 모델이 단색 텍스처처럼 보임 | 목재 프롭(장승·성문·기둥)에 절차적 나이테/거칠기 대비 추가, 부적·결계 종이에 찢긴 한지 테두리·역광 투과감 적용 | `inkprops3d.js`, `inkpaper.js`, `bossProjectiles.js` |
| **`lightning-energy-skill-vfx`** | 뇌전검·천뢰 낙하·보스 번개 기믹이 단순 선/스파크 위주 | 줄기→가지→실가지 분기 리본(백색 코어 + 청자색 글로우) + 젖은 바닥 반사 + 지면 균열 크롤링 번개로 업그레이드 | `simanVfx3d.js`, `simanShaderFx3d.js` |
| **`threejs-shaders`** | 일섬 궤적(`weaponTrail.js`)이 단색 리본에 가까워 무구 8종의 개성이 덜 드러남 | 커스텀 GLSL 프래그먼트 셰이더로 궤적 끝단 먹물 번짐(알파 디졸브) + 무구 8종별 색상·폭·불티 패턴 완전 분화 | `weaponTrail.js`, `inkslash3d.js` |

---

## 3. Blender 3D 에셋 · 성능 · 코드 품질 스킬군

| 보유 스킬 | 현재 `v352` 한계 | 구체적 리모델링 개선안 | 대상 파일 |
| :--- | :--- | :--- | :--- |
| **`asset-optimization`** + **`uv-workflow`** + **`scenario-labs` Blender 15종(무료)** | 몬스터 15종 GLB 총 13MB, 일부 메시는 불필요한 본·비압축 텍스처 잔존 | `scenario-blender-export` Round-Trip 게이트(크기 1mm·단일 루트 본·WebP 텍스처·삼각형 예산 검증)를 `scripts/blender/`에 적용해 GLB 용량 35% 절감 및 로딩 단축 | `scripts/blender/`, `v2/assets/models/` |
| **`game-perf`** + **`threejs-debug-profiler`** | 전투 중 다수 몬스터·VFX 동시 폭발 시 중급 모바일에서 드로우콜·필레이트 상승 여지 | 2D 캔버스(`overlay2d.js`) 루프 내 `ctx.save/restore`·그라디언트 매 프레임 재생성 제거, `InstancedMesh` 배칭 확대 | `overlay2d.js`, `inkprops3d.js`, `mainLoop.js` |
| **`refactor`** | `combatEngine.js`(2,460줄)·`bossEngine.js`(2,240줄)·`overlay2d.js`(1,580줄)가 비대해 유지보수·버그 위험 증가 | 기능 변경 없이 상태이상/패링/전장기물/HUD 렌더링을 책임별 소모듈로 점진 분리 | `v2/js/modules/` |

---

## 4. 추천 실행 순서 (체감 퀄리티 최대순)
1. **1순위 (`weaponTrail.js` + `threejs-shaders`)**: 무구 8종 커스텀 GLSL 먹물 검기 리본 + 궤적 끝단 디졸브 차별화
2. **2순위 (`glbboss.js` + `3d-metal-material` + `game-feel`)**: 보스 무기 PMREM HDR 금속 반사 + 적 피격 3D 스쿼시/스트레치 경직
3. **3순위 (`inkarena.js` + `threejs-aaa-graphics-builder`)**: 파괴 가능 전장 기물 3종(화약 항아리 폭발 · 빙정 석등 빙결 · 향로 회복)
4. **4순위 (`lightning-energy-skill-vfx`)**: 뇌전검·천뢰·보스 번개 분기 리본 VFX 업그레이드
5. **5순위 (`shopView.js` + `codexView.js`)**: 상점·도감 UI 미니멀 다이어트 (결과 화면 `v347` 수준으로 통일)
