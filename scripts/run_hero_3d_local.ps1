<#
scripts/run_hero_3d_local.ps1
심안: 묵검 — Colab v3.1(hero_3d_pipeline.ipynb)과 100% 동일한 개인 PC 원클릭 실행 스크립트

Colab GPU 연결 대기 없이 개인 PC(Windows RTX 3070 + Blender 5.3)에서:
  1. 최신 origin/main 동기화 (-NoPull로 생략 가능)
  2. 90도 T-포즈 4면도 -> 2px 디헤일로 8면도(head_mv + body_mv) 분리
  3. 로컬 Hunyuan3D-2mv fp16 2분할 생성 (이미 생성된 캐시가 있으면 재사용, -ForceAI로 새로 생성)
  4. Blender 5.3 + EL4CTEO/blender-skills 4종 QA + 무봉제 목 접합 + 2K/1024px head_mv 투영 + 66본 T-포즈 리깅
  5. 12-Gate 자동 검증(0 FAIL) + 7면 QA 시트 생성 및 자동 열기 + 선택적 배포(-Deploy / -Push)

사용 예시:
  .\scripts\run_hero_3d_local.ps1                       # 원클릭 실행 (처음엔 AI부터 끝까지, 이후엔 Blender만 고속 재실행)
  .\scripts\run_hero_3d_local.ps1 -ForceAI              # Hunyuan3D-2mv부터 머리/몸통 완전 새로 생성
  .\scripts\run_hero_3d_local.ps1 -ForceAI -Deploy      # 새로 생성 + 12-Gate 통과 시 v2/assets/models/hero.glb 자동 배포
  .\scripts\run_hero_3d_local.ps1 -Deploy -Push         # 배포 후 GitHub main까지 자동 커밋 & 푸시
  .\scripts\run_hero_3d_local.ps1 -Octree 320           # VRAM 여유가 필요할 때 320 해상도 사용
  .\scripts\run_hero_3d_local.ps1 -DryRun               # 경로/명령만 사전 점검
#>
param(
  [ValidateSet("hunyuan2mv", "tripo_files", "tripo_api", "single_vrm")]
  [string]$Source = "hunyuan2mv",
  [switch]$ForceAI,
  [switch]$NoPull,
  [switch]$NoQaRender,
  [switch]$NoSkills,
  [switch]$Deploy,
  [switch]$Push,
  [switch]$NoOpenQa,
  [switch]$DryRun,
  [double]$HeadScaleMul = 1.00,
  [double]$NeckZOffset = 0.00,
  [int]$MaxTris = 18000,
  [int]$TexSize = 2048,
  [int]$Octree = 384,
  [int]$Steps = 30,
  [int]$Seed = 42,
  [string]$HeadGlb = "",
  [string]$BodyGlb = "",
  [string]$SingleInput = "",
  [string]$TripoApiKey = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

# Prefer Hunyuan3D-2 venv python (has PIL/numpy/torch) if present, else system python
$Hy3dPyCandidates = @(
  "C:\Users\cheon\.gemini\tools\Hunyuan3D-2\.venv\Scripts\python.exe",
  (Join-Path $env:USERPROFILE ".gemini\tools\Hunyuan3D-2\.venv\Scripts\python.exe")
)
$HostPy = $Hy3dPyCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $HostPy) {
  $HostPy = (Get-Command python -ErrorAction Stop).Source
}

$pyArgs = @(
  "scripts/run_hero_3d_local.py",
  "--source", $Source,
  "--head-scale-mul", "$HeadScaleMul",
  "--neck-z-offset", "$NeckZOffset",
  "--max-tris", "$MaxTris",
  "--tex-size", "$TexSize",
  "--octree", "$Octree",
  "--steps", "$Steps",
  "--seed", "$Seed"
)

if (-not $NoPull) { $pyArgs += "--pull" }
if ($ForceAI)     { $pyArgs += "--force-ai" }
if ($NoQaRender)  { $pyArgs += "--no-qa-render" }
if ($NoSkills)    { $pyArgs += "--no-skills" }
if ($Deploy)      { $pyArgs += "--deploy" }
if ($Push)        { $pyArgs += "--push" }
if (-not $NoOpenQa -and -not $NoQaRender) { $pyArgs += "--open-qa" }
if ($DryRun)      { $pyArgs += "--dry-run" }
if ($HeadGlb)     { $pyArgs += @("--head-glb", $HeadGlb) }
if ($BodyGlb)     { $pyArgs += @("--body-glb", $BodyGlb) }
if ($SingleInput) { $pyArgs += @("--single-input", $SingleInput) }
if ($TripoApiKey) { $pyArgs += @("--tripo-api-key", $TripoApiKey) }

Write-Host "`n[SIMAN Local PC Pipeline v3.1] Using Python: $HostPy" -ForegroundColor Cyan
& $HostPy @pyArgs
if ($LASTEXITCODE -ne 0) {
  throw "run_hero_3d_local.py failed with exit code $LASTEXITCODE"
}
