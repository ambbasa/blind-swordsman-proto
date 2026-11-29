# 심안: 묵검 — Windows (RTX 3070) NVIDIA MotionBricks 설치 & 실행 도우미
# 사용법 (PowerShell):
#   .\scripts\setup_motionbricks_win.ps1              # 설치 + 가중치 다운로드
#   .\scripts\setup_motionbricks_win.ps1 -RunDemo     # SOMA 인터랙티브 데모 실행

param(
  [string]$InstallDir = "$env:USERPROFILE\.gemini\tools\motionbricks",
  [switch]$RunDemo
)

$ErrorActionPreference = "Stop"

Write-Host "=== [심안: 묵검] NVIDIA MotionBricks (Windows RTX 3070) ===" -ForegroundColor Cyan

# 1. 필수 도구 확인 (git, uv)
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "git이 설치되어 있지 않습니다." }
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
  Write-Host "[1/4] uv 설치 중..." -ForegroundColor Yellow
  powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
  $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
}

# 2. 저장소 클론 + Git LFS
if (-not (Test-Path $InstallDir)) {
  Write-Host "[2/4] NVlabs/motionbricks 클론 중 -> $InstallDir" -ForegroundColor Green
  New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
  git clone https://github.com/NVlabs/motionbricks.git $InstallDir
}
Push-Location $InstallDir
try {
  git lfs install
  git lfs pull

  # 3. 의존성 설치 + 사전학습 가중치 다운로드
  Write-Host "[3/4] Python 의존성 동기화 (uv sync)..." -ForegroundColor Green
  uv sync

  if (-not (Test-Path (Join-Path $InstallDir "checkpoints\MotionBricks"))) {
    Write-Host "[4/4] Hugging Face에서 nvidia/MotionBricks 가중치 다운로드 중..." -ForegroundColor Green
    uvx --from huggingface_hub hf download nvidia/MotionBricks --local-dir checkpoints/MotionBricks
  } else {
    Write-Host "[4/4] 가중치 이미 존재함 (checkpoints/MotionBricks)" -ForegroundColor DarkGreen
  }

  Write-Host ""
  Write-Host "설치 완료! 첫 실행 시 RTX 3070용 TensorRT 플랜 빌드에 2~5분 걸리며 이후 캐시됩니다." -ForegroundColor Cyan
  Write-Host "예시 실행:" -ForegroundColor Yellow
  Write-Host "  cd $InstallDir; uv run python -m app.inbetweener_demo"
  Write-Host ""
  Write-Host "BVH 추출 후 우리 몬스터 GLB에 이식:" -ForegroundColor Yellow
  Write-Host '  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python scripts/blender/retarget_bvh_to_glb.py -- --glb v2/assets/models/monsters/dokkaebi_boss.glb --bvh "$env:USERPROFILE\.gemini\tools\motionbricks\assets\motions\soma\locomotion\bs_1d_linear\Neutral_walk_forward_002__A057.bvh" --clip Walk --start 1 --end 60'

  if ($RunDemo) {
    Write-Host "[RUN] SOMA Inbetweener 데모 시작..." -ForegroundColor Green
    uv run python -m app.inbetweener_demo
  }
} finally {
  Pop-Location
}
