# 심안: 묵검 (`blind-swordsman-proto`) 개발 인수인계 & 핵심 노하우

- **저장소**: `https://github.com/ambbasa/blind-swordsman-proto`
- **라이브 데모**: `https://ambbasa.github.io/blind-swordsman-proto/v2/`
- **최신 버전**: `v434` (`3d88ee00`, 2026-12-06 기준)
- **기술 스택**: Vanilla JS ES Modules + Three.js r170 + Custom GLSL + Web Audio API (모바일 세로 웹/PWA, 100% 무료 로컬 + Blender 5.3 MCP 파이프라인)

## 1. 절대 원칙 (Standing Rules)
1. **런타임 한자(`[\u4E00-\u9FFF]`) 및 OS 컬러 이모지 0건**: `v2/js/` 실행 문자열(주석 제외)에 한자·이모지를 절대 넣지 않는다.
2. **캐시 버전업 & 테스트 필수**: 수정 후 `v2/index.html`, `v2/sw.js`, `v2/js/*.js`의 `?v=vXXX` 및 `siman-vXXX`를 일괄 올리고, `node --check` + `node tests/unit/modules.test.mjs` 통과를 확인한다.
3. **GitHub Pages 배포 및 푸시 방법**: `git push origin main`이 환경 정책으로 차단될 경우, `gh api`(GitHub Git Data REST API: `git/blobs` → `git/trees` → `git/commits` → `PATCH git/refs/heads/main`, `force: false`)를 Python 스크립트로 호출해 `main` 브랜치에 단일 커밋으로 반영한다. 반영 후 반드시 `gh run list --limit 1`로 `pages build and deployment`가 `completed / success`인지 확인한 뒤 보고한다.
4. **3D 변경 시 Blender 4면 렌더 육안 검증 필수**: 3D 메시·리깅·파지 수정 후에는 푸시 전 반드시 Blender 렌더로 정면/측면/후면/근접을 확인한다.

## 2. 3D 캐릭터 제작 & 리깅 노하우 (시행착오 총정리)
- **PC AI 생성 환경 (`RTX 3070 8GB`)**:
  - Python: `C:\Users\cheon\.gemini\tools\Hunyuan3D-2\.venv\Scripts\python.exe`
  - Blender 5.3: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (MCP 프로토콜 17 연동 가능, `uvx mcp-for-blender install-addon`)
  - **반드시 `scripts/local_hunyuan3d.py` 사용** (`rembg` 자동 누끼 + `fp16` + 8GB VRAM 안전 관리).
  - **주의**: `Hunyuan3D-2mv` `fp16`이 `6.1 GB` VRAM을 점유하므로 크롬/영상 등 GPU 앱을 켠 채 돌리면 Windows 공유 RAM 스와핑으로 `0.5초/스텝 → 271초/스텝`으로 폭락한다. 브라우저를 잠시 닫고 실행한다.
  - `pymeshlab` 초반 `filter_embree.dll ... does not seem to be a Qt Plugin` 경고는 무해하므로 무시한다.
- **`v316` 주인공 & 도깨비 보스 현재 상태 (`46a2960` 기준)**:
  - **주인공 (`v2/assets/models/hero.glb`)**: `1.59 MB`, `17,489 tris`, `66 bones` (`hand_r`), `8 M2M_* clips`, `validate_hero_glb.py` **18 PASS / 0 FAIL**. Blender MCP에서 UV-심 버텍스 용접(`17,138 → 8,742`)·겨드랑이/옆구리/주머니 요철 완화·공격 팔 웨이트 수술(`27x → 6.9x`) 완료. 무수정 `v314` 백업은 `build/hero_local/backups/hero_v314.glb`. *(참고: 사용자 취향상 `glbhero.js`·`lobbyPreview3d.js`는 업그레이드 전 플랫/깔끔 톤 유지; 로컬 `Hunyuan3D-2mv` 메쉬는 사실상 상한에 도달했으며 추후 45° A-포즈 `design/character-concepts/ember-eastern-mv/apose45_4mv/` 기반 Tripo 3.0 HD/Quad 생성 시 `convert_charakuru_hero.py`로 리그 이식 가능.)*
  - **도깨비 보스 (`v2/assets/models/monsters/dokkaebi_boss.glb`)**: `1.01 MB`, `15,000 tris`, `18 joints` (`hand_r`), `5 clips`. 50k 하이폴리(`build/eastern_monsters/raw/dokkaebi_boss.glb`)에서 `rig_eastern_monster.py --no-project --tris 15000 --sharp-angle 42.0 --edge-highlight 0.35`로 재빌드해 허리천 손자국 얼룩 제거·1K 노멀맵·Curvature 엣지 하이라이트 적용 + 정자세 호흡 `Idle`(`3.9°` 회전, 팔 비틀림 0)·SOMA 모캡 `Walk`·철퇴 전용 `Attack`·`Hit`·`Die` 탑재. 백업은 `build/eastern_monsters/backups/dokkaebi_boss_v315.glb`.
- **Blender 5.3 & GLB 파이프라인 필수 함정 5가지 (반드시 숙지)**:
  1. **Blender 5.3 Layered Action `action_slot` 미바인딩**: NLA 스트립(`tr.strips.new(...)`)만 만들면 `st.action_slot`이 `None`으로 남아 glTF 내보내기 시 **`count=2` 정지 키프레임**으로 구워진다. 반드시 `st.action_slot = act.slots[0]`을 지정하거나, Rest 동일 리그(`REST_HEAD_MAX_DIFF=0`)면 검증된 도너 아마추어에 메쉬를 직접 재부모화한다.
  2. **좌우(`_l`/`_r`) X축 부호 반전**: M2M 66본 도너는 `upperarm_l`이 `+X`, `rig_eastern_monster.py` 18본 몬스터 리그는 `upperarm_l`이 `-X`이다. 리타게팅(`scripts/blender/retarget_m2m_to_monster.py`) 시 반드시 `(donor_ul_x * target_ul_x) < 0`이면 `swap_lr=True`로 교차 보정한다.
  3. **`optimize_glb_mobile.py` CLI 인자 처리 (`v434` 해결됨)**: 과거 버전은 CLI 인자를 무시하고 `v2/assets/models/*.glb` 전체를 덮어썼으나 현재 `scripts/blender/optimize_glb_mobile.py`가 수정되어 전달한 `.glb` 경로만 검증·최적화한다(존재하지 않는 경로면 즉시 fail-fast 종료, 인자 생략 시 `v2/assets/models/*.glb` 기본 처리).
  4. **라이브 Blender MCP (`localhost:9876`) 초기화**: `bpy.ops.wm.read_factory_settings()`는 MCP 연결을 끊으므로 절대 호출 금지(`bpy.data.objects.remove(..., do_unlink=True)` 사용). `bpy.ops.import_scene.gltf(...)`는 `VIEW_3D` `bpy.context.temp_override(window=win, area=area, region=reg)` 안에서 실행한다.
  5. **ES 모듈 단일 인스턴스 규칙**: `metalStudioEnv.js`는 `glbboss.js`에서 `?v=` 없이 임포트되며 `modules.test.mjs`가 중복 쿼리 인스턴스를 차단하므로 모든 임포트 규칙을 통일 유지한다.
- **주인공 마스터 파이프라인 (`scripts/blender/build_hero_master.py`)**:
  - 50k 폴리곤 → 15k 리토폴로지 + `1024×1024` Tangent-Space Normal Map 베이킹(`2048px` 컬러 텍스처 유지).
  - **허리띠 V자 꺾임 방지**: A→T 포즈 베이킹 전 몸통/허리 정점(`z < 1.24, abs(x) < 0.225`)에서 `upperarm_l/r` 웨이트 누수를 반드시 제거한다.
  - **머리-몸통 `0.00mm` 무봉제 접합**: 가짜 칼라 링/허리띠 실린더 절대 금지. `bmesh.ops.bisect_plane`(`Z_CUT = 1.440m`) + X/Y 목 타원 스케일 일치 + `BVHTree` 경계 스냅 + `neck_01 = 1.0` 공유 웨이트.
  - **검 파지 정렬**: `M2M_Idle`에서 `upperarm_r`을 바깥으로 `-9°` 벌리고 실제 `hand_r` 손바닥 중심에 검자루를 밀착시켜 도포·다리 관통을 차단한다.
  - **보스 무기 & 66본 정합 (`v1.05` `scripts/blender/build_bosses_act234.py`)**:
    - 2막(설산 묵승) · 3막(혈월 무장) · 4막(무간의 검귀) 3체는 **100% 비무장(맨손)**으로 제작.
    - 템플릿 임포트 직후 전 본 항등 초기화 + 몸통 코어(`y = +0.020m`) 정렬 + 3D 쿼터니언 팔 정합으로 손목 오차 `< 1cm` 달성 (`boss_act2/3/4.glb` 각 ~2.1MB).
  - **모바일 경량화**: `scripts/blender/optimize_glb_mobile.py`로 고정 애니메이션 채널 제거 + WebP 텍스처 압축 (`hero.glb` `2.36 MB`).

## 3. Three.js r170+ 그래픽 & VFX 핵심 노하우
- **금속 PBR (`v2/js/modules/metalStudioEnv.js` · `3d-metal-material`)**:
  - Three.js r163+에서는 `scene.environment`만 쓰면 `material.envMapIntensity`가 무시된다. 반드시 `PMREMGenerator` 다크 HDR 스튜디오 카드 룸을 생성해 **`mat.envMap`에 명시적 바인딩** + `metalness: 1.0` + 선형 강철 F0 `(0.56, 0.57, 0.58)` 적용.
- **직물 PBR (`v2/js/glbhero.js` · `3d-cloth-material`)**:
  - `Hero_Body`는 `MeshPhysicalMaterial` + 도포 4종별 `sheen`/`sheenRoughness`/`sheenColor` 차별화 (`sheen`을 0으로 교차시키지 않아 재컴파일 히치 방지, 전용 `customProgramCacheKey` 사용).
- **3D 낙엽 (`v2/js/inkatmos.js` · `3d-falling-leaves`)**:
  - `FallingLeaves3D` (`InstancedMesh` 1드로우콜, 곡면 양면 잎, `sideOffset = -(slip/omega)*cos(angle)` 텀블링 연동 횡이동, 제로 GC).
- **성능 (`game-perf`)**:
  - 매 프레임 `.filter()` 대신 인플레이스 컴팩션(`stepBolts`, `stepInkSteps`), 3D 도감 뷰어 종 전환 시 이전 메시 `geometry/material.dispose()` 필수.

## 4. 보스전 설계 & 조작 구조 (`v1.02` ~ `v1.06`)
- **핵심 조작 제약**: 자유 이동(조이스틱)이 없고 **혼령(`spirit`)으로의 일섬으로만 이동**한다.
  - 보스전 외곽 테두리 결계 메시 숨김(`a.group.visible = false`).
  - 보스 중심 **정삼각형 대형 혼령 3개**가 시계방향 회전(`orbitR = 5.8m > 보스 원형 폭발 반경`).
  - 이동이 필요한 모든 기믹(`donut`, `soak`, `tether`, `gaze`, `pizza`)은 목표 안전지대/기둥/배후에 **전용 `worldAnchor` 혼령을 즉시 자동 생성**한다.
  - **`v1.06` 정확 착지 & 우선순위**: `dashEndPoint()`는 `worldAnchor` 혼령에 관통 오버슈트를 적용하지 않고 지정 `(wx, wz)`에 정확히 착지한다. 기믹 전용 혼령(`zoneTag`)은 회전 혼령과 겹치지 않는 획을 우선 배정받고, `pickSpirits()`에서 최우선 타겟이 되며, `drawZoneSpiritGuide()`로 유도 점선과 맥동 링을 표시한다.
- **4색 표준 예고 문법 & 통합 배너 (`v1.06` 18종 도감 완성)**:
  - 주홍 실선(`#FF4D3D` 회피) · 옥빛 수축 링(`#5FE8C2` 완벽 막기 `0.18s`) · 호박빛 빛기둥(`#F2B84B` 소크 진입) · 청록 도넛(`#4DD4FF` 안전지대).
  - 보스 예고 중 아군 바닥 장판 알파를 `35%`로 자동 감쇄, `bossBannerInfo()`·`PAT_CUE`·`PAT_COST`·`bossCatalog.js`(18종)·3D 비무장 보스 모션(`M2M_Cast` / `M2M_Attack` / `M2M_Slam`)이 6대 기믹과 완전 동기화된다.
  - 신기믹 보스전에서는 구형 고정 기물(`summonDodgeTarget`)을 최대 1개로 제한하고 기믹 중 스폰을 멈춰 시각 노이즈를 억제한다.
- **막별 보스전 큐레이션 (`v1.06`)**:
  - **1막**: 기본 회피·기합 패링 입문 (4장 2국면에서 도넛 첫 학습).
  - **2막(설산 묵승)**: 공간 지배·배후 포지셔닝 (`donut`, `soak`, `gaze`, `pizza`).
  - **3막(혈월 무장)**: 리듬 패링·거리 절단 (`rhythm`, `tether`, `pizza`, 12장 `shuffle`/`mimic`).
  - **4막(무간의 검귀)**: 국면별 테마 전환 종합 시험.
- **밸런스 & HUD 기준**: 보스 일반 타격 배율 `0.50`, 자세 붕괴(그로기) `2.00` (UI 안내 문구 통일), 기믹 실패 시 즉사 대신 취약 중첩(`vulnStacks` 최대 2, `8초`, `#vulnBadge` HUD 실시간 표시), 상점 `공력 +6%/Lv`, `재물운 +8%/Lv (전투 상한 ×2.5)`.

## 5. 토큰 절감 & 빠른 코드 맵 (`v1.20`+)
- 루트 AI Ignore 파일(`.geminiignore`·`.aiignore`·`.cursorignore`·`.claudeignore`)로 `v2/vendor/`, `v2/assets/`, `assets/`, `.claude/`, `studio-tests/`, 구버전 문서를 인덱싱에서 제외해 탐색 대상 파일 수를 `1,320개 → ~90개`로 축소.
- **`v2/js/` 핵심 모듈 위치**:
  - 보스 패턴·막별 스킬명·페이즈 연출: `v2/js/modules/bossPatterns.js`
  - 보스 도감(19종): `v2/js/modules/bossCatalog.js`
  - 수련장 6대 기믹·패링 드릴: `v2/js/modules/trainingDrills.js`
  - 1~4막 16장 스테이지·보스 편성: `v2/js/modules/stages.js`
  - 보스 3D/2D 예고·색약 팔레트: `v2/js/bossFx.js`
  - 3D 보스 모델·비무장 모션: `v2/js/glbboss.js`, `v2/js/inkmonsters3d.js`
  - 메타·무구·유물·도감 집계: `v2/js/meta.js`, `v2/js/modules/economy.js`
  - 스테이지 지형 규칙: `v2/js/modules/stageTerrain.js`
  - 리텐션(출석·일일수련·별상자): `v2/js/modules/retention.js`
  - 3탭 도감 & 3D 뷰어: `v2/js/modules/codexView.js`
  - 상점·무구·유물·치장 뷰어: `v2/js/modules/shopView.js`
  - 무늬 수련장 컨트롤러: `v2/js/modules/trainView.js`
  - 별점·도전 조건 계산: `v2/js/modules/starRating.js`
  - 스테이지 부목표 엔진: `v2/js/modules/stageGoal.js`
  - 도전 모드 컨트롤러: `v2/js/modules/challengeMode.js`
  - 강화 카드·진화 판정: `v2/js/modules/runUpgrades.js`
  - 코어 엔진 모듈화(`game.js` 13,847→1,365줄, -90.1%): `gameConfig.js`, `saveHud.js`, `world3d.js`, `tutorialSys.js`, `stageFlow.js`, `overlay2d.js`, `combatEngine.js`, `bossEngine.js`, `runLoop.js`, `strokeInput.js`, `uiBindings.js`, `mainLoop.js`, `shopLogic.js`, `qaBridge.js`
  - 통합 스타일시트: `v2/css/siman.css` (기존 5중 CSS 통합)

## 6. Samwise / `code-gardener` 릴리즈 게이트 (`v434`+)
- **정원사 런북**: `.agents/skills/blind-swordsman-gardener/SKILL.md` (코드 수정·PR·GLB 변경 후 릴리즈 게이트 절차).
- **자동 품질 게이트 (`tests/unit/modules.test.mjs`)**: GLSL `smoothstep` 구문 감사, JS `rt.<key>` 630키 정적 감사, 소품 래퍼·CSS 위치 클로버·VFX 중첩·`shadowBlur` 금지, `?v=v434` 캐시 일관성, Zombie 3D `dispose()` 누수 방지, `mathUtil`(`clamp`/`clamp01`)/`combatJuice`(`createPlayAudio`) 단일 출처 강제, `inkpose3d` 부모 플립 불변식, 핫루프 `step*(dt)` `.filter()` GC 금지, 빈 `catch {}` 상한 래칫(`<= 101`).
- **3D 파이프라인 게이트 (`tests/unit/hero-pipeline.test.mjs`)**: 주인공 `hero.glb` 12-Gate 검증에 더해 15종 몬스터/보스 GLB 전수 비정지 애니메이션(`keyframes >= 4`) 및 WebP 텍스처 압축 가드 강제.

## 7. 다음 세션 이어가기 로드맵 (`v434` 이후 추천 트랙)
1. **트랙 A (추천): 나머지 몬스터·보스 14종 동일 파이프라인 일괄 업그레이드**
   - 대상: `gumiho_boss`, `jeoseung_boss`, `imugi_king_boss`, `baekgol_skeleton`, `jangseung_stone`, `gwibul_bomber`, `susal_ghost`, `bulgasari_charger`, `changgui_zombie`, `cheonyeo_ghost`, `dalgyalgwishin`, `mudang_wraith`, `samjoko`, `jangsanbeom`.
   - 방법: `build/eastern_monsters/raw/<key>.glb` + `rig_eastern_monster.py` (`--edge-highlight 0.30~0.35`, 1K 노멀맵, 42° Smooth-by-Angle, 측면 가려짐 있는 종은 `--no-project`) 적용 후 기존 SOMA/무기전용 모션 보존 + 정자세 `Idle` 필요 시 정리 + `optimize_glb(path)` 실행.
2. **트랙 B (전투 체감 강화): 인게임 VFX · 타격감 · 보스 예고 폴리싱**
   - `lightning-energy-skill-vfx`, `game-feel`, `attack-tell`, `boss-design` 스킬 재사용 기준으로 검기/일섬/보스 패턴 시각·청각 가독성 강화.
3. **트랙 C (선택): 주인공 상위 베이스 메쉬 리마스터**
   - `design/character-concepts/ember-eastern-mv/apose45_4mv/` 4면도로 Tripo 3.0 등 상위 3D 모델 생성 시 `scripts/blender/convert_charakuru_hero.py`로 66본·8 `M2M_*` 리그 이식 및 `validate_hero_glb.py` 검증.
