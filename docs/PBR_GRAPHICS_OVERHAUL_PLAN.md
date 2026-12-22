# 심안: 묵검 (`blind-swordsman-proto`) 목표 그래픽 전면 개선 상세 기획안 (`v575+`)

## 1. 목표 비주얼 기준 (North Star)
| 기준축 | 레퍼런스 | 심안: 묵검 적용 원칙 |
|---|---|---|
| 공간·조명·마법 톤 | **Alderford** (`@Jackmudr`) | 어두운 슬레이트·숲·젖은 현무암 PBR 바닥 위 따뜻한 화로/등롱 점광원, 지면 밀착형 고대비 원형 마법진(백청 결정 림 등), 과포화/백화 없는 고임계값 선택적 HDR 블룸 |
| 타격·폭발·물리감 | **Defilade** (`@IndiewithDave`) | 짧은 백열-주황 코어 플래시 → 직사광 수신 **절단면 3D 파편(`buildFracturedRockGeo` + `MeshStandardMaterial`)** → `NormalBlending` 묵직한 먼지·연기 기둥 → 지면 잔류 그을음 크레이터·검흔·혈흔/먹흔 |
| 재사용 스킬 소스 | `lightning-energy-skill-vfx/assets/storm-energy.mjs`, `attack-tell`, `game-dev-combat-skill-polish` | 스텝드 리더 낙뢰 성장/귀환 섬광/지면 깊이 바이어스, 16-평면 절단 암석 지오메트리, 0.18s 임계 경고선 계약 |
| 영구 배제 항목 | 구 레거시 | 2D 평면 스티커/집중선/반전, `boss-*.webp` 평면, `MeshBasicMaterial` 단색 구체, 죽은 `quarks`/`shaderFx3d`/`vfxLab`/`inkFx` 호출, 카툰식 검은 외곽선 |

---

## 2. 광학 파이프라인 & 바이옴 물리 (Phase 2)
- **다크-판타지 저조도 PMREM (`v2/js/modules/postfxStudio.js`)**: `intensity: 1.5 / 1.2 / 0.55 / 0.65`, `scene.environmentIntensity = 0.34` → 금속 무기와 보스 갑주에만 선명한 스페큘러 부여, 바닥 난반사 차단
- **순수 선택적 HDR 블룸 (`createStudioPostComposer`)**: `luminanceThreshold: 1.32`, `luminanceSmoothing: 0.24`, `intensity: 0.26`, `radius: 0.44` + `SMAA` + `ACES_FILMIC` (`VignetteEffect` 제외) → `1.32` 초과 코어(검기·불씨·낙뢰·화구·화로)만 블룸
- **바이옴 연동 팔레트 (`SimanVfx3D.setBiomePalette(groundMode)`)**:
  - `0/2` 숲·진흙: 먼지 `0x6b645c` / 파편 `0x4b4642` / `'dust'`
  - `1` 석판·사원: 먼지 `0x62666c` / 파편 `0x555860` / `'dust'`
  - `3` 설산: 눈보라 `0xc6d2dc` / 진흙 암석 `0x3a3634` / `'snow'`
  - `4` 혈월: 흑연 재 `0x2a282e` / 흑요석 `0x24262e` / `'soot'`

---

## 3. 영웅 기본 전투·액션 (9종)
| 스킬 / 액션 | PBR 상세 연출 |
|---|---|
| 일섬 1·2·3타 (`hline`/`vline`/`vee`) | 콤보 단계별 궤적 분리: 우→좌 / 좌→우 교차(`side`) + 3타 고각 대각 아치(`arcLift = 1.08`) + 지면 검흔 + 스파크 |
| 뇌전 일섬 (`bolt`/Z획) | `storm-energy.mjs` 스텝드 리더(30~85ms 성장→Return-stroke 섬광) + 지면 깊이 바이어스 + 탄화 접지점 |
| 대시 잔영 (`afterimages`) | `spawnDashWake` 바이옴 먼지/눈보라 차올림 + 마른 붓 연기 빌로우 |
| 일반/완벽 패링 (`doParry`/`preciseParry`) | 원뿔형 금백 금속 스파크 + 60ms 국소 섬광 + 3D 충격파 링 + 로컬 점광원 |
| 반격 일섬 버프 (`parryRiposteT`) | 명중 시 황금 충격파 + 방향성 스파크 + 파편 |
| 참(斬) 필살기 (`castCleave`) | 확장 면도날 링 + 4방향 분기 낙뢰 + 방사형 절단암석 파편 24개 + 흑연/눈보라 기둥 + 영구 대형 크레이터 |
| 배후·이중·벽 격돌 | 배후 금빛 스파크 / 이중 자줏빛 스파크 / 벽 격돌 석재 파편 6개 + 흙먼지 기둥 + 충격 링 |
| 콤보 버스트(4/8/12)·티어·불씨 유지 | 영웅 중심 저고도 충격 링 + 엠버/파편 (`art.playFx`/`inkFx.ring` 완전 제거) |
| 심안 착지 소나 (`landRipple`) | 3D 지면 셰이더 수묵 파문 1겹 |

---

## 4. 판 안 액티브·원소·소환 스킬 (9종) & 진화 비기 (10종)
- **원소/소환 9종**: `ice`(Alderford 백청 서리진 + 얼음 파편 + 눈보라), `fire`(Defilade 화구 + 흑연 + 용암 균열 크레이터), `poison`(비리디안-차콜 독무 + 부식 장판), `ward`(프레넬 3D 돔 + 피격 파문 + 파열 링), `bolt`(3D 낙뢰 + 크레이터 + 암석 파편), `echo`(청백 스모크 잔영 3D 아치 리본 재절단), `reson`(청옥-금동 충격파 링), `counter`(반격 일섬 연계), `inkstep`(지면 밀착 3D 습윤 흑요석 먹 웅덩이 `GROUND_ZONE_FRAG uMode=3` + 먹물 비산)
- **진화 비기 10종**: `frostNova`, `fireTrail`, `poisonSpread`, `iceCleave`, `manryun`(서리진 파열), `noebing`(빙뢰), `gwigeom`(보스 황금 절단), `steam`(고압 백회색 증기 기둥 + 주황 불씨 충격 링), `myriadBell`/`cheonjong`(청옥 음파 링)
- **무기 3연쇄 피니셔 8종 (`dashController.js`)**: `frostBurst`, `earthSmash`, `bellWave`, `inkShock`, `fireFan`, `windFan`, `bolt`, `beam` 전부 `SimanVfx3D` 직결
- **유파/치장 검기 4종**: `ink`, `jade_bamboo`, `crimson_moon`, `gold_leaf` (초월 6강+ 포함)

---

## 5. 보스 전투 · 투사체 · 기믹 · 전술 HUD (Phase 3 & 6)
- **`bossFx.js` (`attachVfx3d`)**: `triggerSlamImpact`, `triggerSweepBurst`, `triggerKiaiBurst`, `triggerHazardBlast`, `triggerGroggyBreak`, `triggerSmokeBurst` 전부 `SimanVfx3D` PBR 이펙트로 전환(`boss-impact.webp` 스티커/2D `kanji` 스킵; `soakPillarPool`/`tetherBeam`/`rhythmGroup`/`openRing` 유지)
- **`bossProjectiles.js`**: 죽은 `quarks`/`inkFx` 제거, 비행 중 소형 연기 궤적(`spawnSmokePlume`) + 대시 베기 패링(`spawnParryClash`) + **장판 예고 GLSL ShaderMaterial(`uProgress`, 0.18s 임계 경고선)**
- **`bossEngine.js` / `bossPhaseRites.js` / `bossSignatureKit.js` / `dungeonBossGimmicks.js` / `runLoop.js`**: 잔존 `shaderFx3d` / `quarks` / `inkFx` 전부 `SimanVfx3D` 전환
- **`overlay2d.js` 전술 HUD 톤다운**: 락온·예고선·패링 타이밍 링 네온 청록 → 앤티크 골드(`#d9b468`)·단조 철색(`#d7e4ee`) 계열

---

## 6. 후속 잔여 과제 (Phase 5~6)
- `glbboss.js` / `glbhero.js` 실루엣 림라이트 미세 조정 및 `weapons3d.js` 원소 도신 에미시브 흐름
- 정예 5기믹(`shield`/`ward`/`fog`/`rush`/`split`) 3D 지면 밀착 셰이더 추가 고도화
- 헤드리스 브라우저 스텝드 클록 실기 캡처로 1~4막 + 보스전 컨택트 스트립 캘리브레이션 (`game-dev-combat-skill-polish`)

---

## 7. 검증 게이트
- `python scripts/bump_version.py v575` (CJK 0, `node --check` 전 파일, `GLSL AUDIT`, `JS STATIC AUDIT`, 23+ 유닛 테스트, bloat ratchet `<= 1000`줄)
- `node scripts/state_seam_verify.mjs` (23/23 invariants fresh)
- `tests/unit/pbrVfxReset.test.mjs` 확장 계약 통과

### v576 완료 (Phase 5–6 마감)
- `v2/js/weapons3d.js` · `v2/js/glbhero.js`: 무기 속성별 실시간 발광 흐름(`uTime` / `uFlowCol` / `uFlowStrength`) + 칼날 코어 HDR 선택적 블룸(최대 `1.62` > `1.32` 임계값) 연동.
- `v2/js/glbhero.js` · `v2/js/glbboss.js`: 영웅(`pow(fres, 3.6)` + 반대편 쿨 백림)·보스/몬스터(`pow(_fr, 3.4)`) 타이트 Fresnel 실루엣 림 라이트로 어두운 석판·숲·설원 전 지형 가독성 확보.
- `v2/js/modules/simanVfxShaders.js` · `simanVfxPools.js` · `simanVfx3d.js` · `mainLoop.js` · `overlay2d.js`: 정예 5대 기믹(`shield`/`ward`/`fog`/`rush`/`split`)을 지면 밀착형 3D PBR 셰이더(`ELITE_RING_FRAG`, `ELITE_LANE_FRAG`, `fog: false`, ACES 톤매핑)로 전환하고 `overlay2d.js` 평면 도형 중복 제거.
- `v2/js/modules/simanVfxShaders.js`: `SWIRL_FRAG` 고주파 물결 노이즈 제거 → Alderford풍 선명한 외곽 마법 링으로 정돈.
- `v2/js/weaponTrail.js`: `fog: false` + ACES 톤매핑/컬러스페이스 프래그먼트 적용.

### v577 완료 (흰색 먹 튐 · 레몬 슬라이스 링 제거)
- `v2/css/siman.css`: `#inkBurst`(`ink-splat.png`) · `#onebellInk`/`#onebellBurst`(`onebell-ink-burst.png`) 2D PNG 오버레이 제거.
- `v2/js/game.js` · `v2/js/modules/arenaPrewarm.js`: 강타/슬램 `art.playFx('ink-splat')` 2D 가산 합성 스프라이트를 3D `vfx3d.spawnImpactBurst`로 교체 및 레거시 프리웜 제거.
- `v2/js/modules/simanVfxShaders.js`: `GROUND_MARK_FRAG` mode 1(`frost`) 방사형 `atan * 9.0` 레몬 슬라이스 무늬 제거 → 유기적 서리 결정 패치(`alpha <= 0.44`). `SHOCK_RING_FRAG` 두께·블룸(`uCore * 0.72`, `alpha <= 0.58`) 정돈, `stain` 암화(`alpha <= 0.46`).
- `v2/js/modules/dashController.js`: `bellWave` 링 색상을 앤티크 골드/아이보리(`0xe0b65c`/`0xfff1cc`)로 완화.

### v578 완료 (빙결 결정 셰이더 전환 · 레거시 2D 시트 완전 은퇴)
- `v2/js/inkmonsters3d.js`: 각진 6면체 `iceCage3d` + 와이어프레임(`edgeMat 0.72`)을 **커스텀 Fresnel 빙결 결정 `ShaderMaterial`**(10면 테이퍼드 실루엣, 투명 코어 가독성, 얼음 결 정맥, 지면 접촉 페이드, 6개 가느다란 수정 파편)로 교체.
- `v2/js/art.js` (`playFx`) · `v2/js/inkfx3d.js` (`preloadFx`, `PaperFx.emit`): 레거시 2D PNG 스프라이트 시트 로드·재생 경로를 완전 비활성화해 모든 전투 이펙트가 `SimanVfx3D` PBR 파이프라인으로만 동작하도록 통합.

### v579 완료 (보스 투사체·기둥·토템 단색 `MeshBasicMaterial` → Fresnel GLSL 셰이더 전환)
- `v2/js/modules/simanVfxShaders.js`: 공용 `GLOW_SHELL_VERT` / `GLOW_SHELL_FRAG`(`fog: false`, ACES 톤매핑, HDR 선택적 블룸 연동) 추가.
- `v2/js/modules/bossProjectiles.js`: 보스 투사체 `core`/`outer`/`ring` 단색 `MeshBasicMaterial` → Fresnel 글로우 `ShaderMaterial`, `body` 스무스 셰이딩 전환.
- `v2/js/modules/bossPhaseRites.js`: 보스 페이즈 기둥을 거친 흑적 석재 PBR `MeshStandardMaterial`(`roughness: 0.86`) + Fresnel 에너지 밴드 `ShaderMaterial`로 교체.
- `v2/js/modules/bossTotemReflect.js`: 토템 반사광을 Fresnel HDR `ShaderMaterial`로 교체.

### v580 완료 (화염·독무 상태이상 & 지형 파동 링 Fresnel 셰이더 마감)
- `v2/js/inkmonsters3d.js`: 몬스터 **화염(`fireVfx`)**·**독무(`poisonVfx`)** 단색 `MeshBasicMaterial` → `GLOW_SHELL` Fresnel HDR `ShaderMaterial` 전환 (1024줄, 상한 1050줄 미만).
- `v2/js/modules/inkTerrain3d.js`: 종 파동 토러스 링(`tMat1`, `tMat2`)과 혈석 링(`ringMat`) 단색 `MeshBasicMaterial` → `GLOW_SHELL` Fresnel HDR `ShaderMaterial` 전환 (`uOpacity` 애니메이션 연동).

### v581 완료 (보스전 토스트 늘어남·16장 칠흑 암전·콤보 겹침·기믹 비콘 수정)
- `v2/css/siman.css`: `#app.boss-active #toast`에 `top: auto; bottom: 136px; height: auto;` 적용해 세로 50% 박스 늘어남 버그 제거. `#app.boss-active #comboLabel`을 상단 안전 영역(`top: 52px; right: 78px;`)으로 이동해 보스 시전 예고 바 겹침 해소.
- `v2/js/modules/actTheme3d.js` · `v2/js/inkarena.js`: 4막 조명(`fogHex: 0x131b2b`, `ambHex: 0x2c3648`, `fillHex: 0x4b5c7a`, `rimStrength: 0.82`)과 16장 팔레트 명도를 상향해 칠흑 암전 해소.
- `v2/js/bossFx.js`: `반납 제단`·`여의주 파편`·`울릴 대종`·`혼등` 3D 기믹 프롭에 지면 3D 발광 링 + 수직 비콘을 추가해 어두운 바닥 위에서도 즉시 인지 가능하게 개선.

### v588 완료 (보스 연출 레이어 리셋: 16장 암전 근본 해결 · `bossFx.js` ACES 톤매핑 · `삼재 파동` 정상화 · 2D 마법진 제거)
- `v2/js/modules/mainLoop.js`: `amb.intensity = 0.0` / `fill = 0.0` / `rim = 0.0` 하드코딩을 해제(`0.42` / `0.55` / `0.65`, `hemi = 0.88`)해 16장 암흑 지형 근본 해결.
- `v2/js/bossFx.js`: 모든 인라인 GLSL 셰이더 6곳에 `#include <tonemapping_fragment>` / `#include <colorspace_fragment>` 적용. `삼재 파동` `bandFrag`를 파스텔 살구/민트 불투명 띠에서 반투명 다크 판타지 틴트 + 선명한 경계선으로 전면 재설계.
- `v2/js/modules/simanVfxShaders.js` · `v2/js/bossFx.js`: `bossMandala`·`hazardPool`의 구버전 2D `boss-mandala.webp` 스티커를 3D 절차적 `BOSS_RUNE_FRAG` 셰이더로 교체.
- `v2/css/siman.css`: `#app.boss-active #comboLabel`을 상단 빈 여백(`top: 14px; right: 146px;`)으로 이동하고 강인도 문구·시전 바 간격 확보.
