# 심안: 묵검 — 인간형 몬스터 7종 NVIDIA SOMA 모캡 일괄 리타게팅 (Idle + Walk)
# 기존 Attack / Hit / Die (무기 맞춤 모션 포함)와 비인간형 8종(v192)은 그대로 보존합니다.
# 사용법 (PowerShell):
#   .\scripts\batch_retarget_soma.ps1

param(
  [string]$BlenderExe = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
  [string]$SomaDir    = "$env:USERPROFILE\.gemini\tools\motionbricks\assets\motions\soma"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BlenderExe)) { throw "Blender 5.3을 찾을 수 없습니다: $BlenderExe" }
if (-not (Test-Path $SomaDir))    { throw "SOMA 모션 폴더를 찾을 수 없습니다: $SomaDir" }

$BVH_IDLE_CALM   = Join-Path $SomaDir "locomotion\idle\idle_loop_001__A268.bvh"
$BVH_IDLE_COMBAT = Join-Path $SomaDir "variations\angry_combat_quickstep_ff_idle_090_R_001__A365.bvh"
$BVH_IDLE_READY  = Join-Path $SomaDir "variations\combat_quickstep_ff_idle_180_R_002__A365.bvh"
$BVH_IDLE_CROUCH = Join-Path $SomaDir "locomotion\idle\crouch_idle_001__A529.bvh"
$BVH_WALK_STD    = Join-Path $SomaDir "locomotion\bs_1d_linear\Neutral_walk_forward_002__A057.bvh"
$BVH_WALK_ZOMBIE = Join-Path $SomaDir "variations\zombie_walk_180_R_003__A330.bvh"
$BVH_RUN_LOOP    = Join-Path $SomaDir "locomotion\bs_1d_linear\run_loop_180_R_003__A326.bvh"

$Jobs = @(
  @{ glb = "dokkaebi_boss.glb";    core = "boss.glb";      idle = $BVH_IDLE_COMBAT; idleSpd = 0.85; walk = $BVH_WALK_STD;    walkSpd = 0.95; damp = 0.82 },
  @{ glb = "gumiho_boss.glb";      core = "boss_act2.glb"; idle = $BVH_IDLE_CALM;   idleSpd = 1.00; walk = $BVH_WALK_STD;    walkSpd = 1.10; damp = 0.85 },
  @{ glb = "jeoseung_boss.glb";    core = "boss_act3.glb"; idle = $BVH_IDLE_CALM;   idleSpd = 0.90; walk = $BVH_WALK_STD;    walkSpd = 0.90; damp = 0.80 },
  @{ glb = "baekgol_skeleton.glb"; core = "minion.glb";    idle = $BVH_IDLE_READY;  idleSpd = 0.95; walk = $BVH_WALK_ZOMBIE; walkSpd = 1.10; damp = 0.88 },
  @{ glb = "jangseung_stone.glb";  core = "stone.glb";     idle = $BVH_IDLE_CALM;   idleSpd = 0.70; walk = $BVH_WALK_STD;    walkSpd = 0.72; damp = 0.78 },
  @{ glb = "gwibul_bomber.glb";    core = "";              idle = $BVH_IDLE_CROUCH; idleSpd = 1.00; walk = $BVH_RUN_LOOP;    walkSpd = 1.05; damp = 0.88 },
  @{ glb = "susal_ghost.glb";      core = "";              idle = $BVH_IDLE_CALM;   idleSpd = 0.90; walk = $BVH_WALK_ZOMBIE; walkSpd = 1.00; damp = 0.84 }
)

Write-Host "=== [심안: 묵검] 인간형 7종 SOMA 모캡 일괄 리타게팅 시작 ===" -ForegroundColor Cyan

foreach ($j in $Jobs) {
  $glbPath = Join-Path "v2\assets\models\monsters" $j.glb
  Write-Host "`n[MODEL] $($j.glb)" -ForegroundColor Yellow

  # 1. Idle
  & $BlenderExe --background --python scripts/blender/retarget_bvh_to_glb.py -- `
    --glb $glbPath --bvh $j.idle --clip Idle --start 1 --end 50 --fps 30 --speed $j.idleSpd --thigh-damp $j.damp --loop-blend 6

  # 2. Walk
  & $BlenderExe --background --python scripts/blender/retarget_bvh_to_glb.py -- `
    --glb $glbPath --bvh $j.walk --clip Walk --start 1 --end 45 --fps 30 --speed $j.walkSpd --thigh-damp $j.damp --loop-blend 6

  # 3. Core slot sync
  if ($j.core -ne "") {
    $corePath = Join-Path "v2\assets\models" $j.core
    Copy-Item -Force $glbPath $corePath
    Write-Host "  [SYNC] $glbPath -> $corePath" -ForegroundColor Green
  }
}

if (Test-Path "test_dokkaebi_walk.glb") {
  Remove-Item -Force "test_dokkaebi_walk.glb"
}

Write-Host "`n=== 완료! 이제 git status 확인 후 커밋·푸시하시면 라이브에 바로 반영됩니다 ===" -ForegroundColor Cyan
