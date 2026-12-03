<#
scripts/run_hero_3d_local.ps1 (v4.0)
심안: 묵검 — 개인 PC 2분할 AI 3D 페인팅 + 비파괴 목 접합(+-3cm) + 도포 다리 교차 가드 원클릭 실행기

v4.0 핵심 변경:
  1. 2D 직교 투영 → Hunyuan3D-2 자체 AI 3D 페인팅(--phase paint, --skip-delight) 전환
     * 기존 build/hero_local/hero_head.glb / hero_body.glb 형상 캐시가 있으면 Shape를 재사용하고 Paint만 실행!
     * Body(1024px) + Head(1024px) AI 텍스처를 2048x1024 무손실 2타일 UV 아틀라스로 1:1 병합
  2. 전신 4.2mm Voxel Remesh 제거 → 목 경계(+-3cm)만 국소 접합(얼굴·머리카락·의복 원본 토폴로지 100% 보존)
  3. 전투 모션 리깅: 도포 치마 가랑이 좌/우 다리 교차 웨이트 가드(z < 0.88) 추가
  4. 12-Gate 검증(0 FAIL) + 7면 QA 시트 자동 오픈 + 백업은 build/hero_local/backups/에 안전 저장

사용 예시:
  .\scripts\run_hero_3d_local.ps1                        # v4.0 원클릭 (기존 Shape 캐시 있으면 AI Paint + Blender 실행)
  .\scripts\run_hero_3d_local.ps1 -ForceAI               # Shape + AI 3D Paint 처음부터 완전 새로 생성
  .\scripts\run_hero_3d_local.ps1 -Deploy                # 12-Gate 통과 시 v2/assets/models/hero.glb 자동 배포
  .\scripts\run_hero_3d_local.ps1 -Use2DBake             # 필요 시 기존 2D 직교 4면 투영 베이킹으로 전환
  .\scripts\run_hero_3d_local.ps1 -Source single_vrm -SingleInput C:\Downloads\tripo.glb -Deploy
  .\scripts\run_hero_3d_local.ps1 -DryRun                # 경로/명령만 사전 점검
#>
param(
  [ValidateSet("hunyuan2mv", "tripo_files", "tripo_api", "single_vrm")]
  [string]$Source = "hunyuan2mv",
  [ValidateSet("single_fullbody", "multipart_2part")]
  [string]$Mode = "single_fullbody",
  [ValidateSet("apose", "tpose")]
  [string]$Pose = "apose",
  [switch]$UseAIPaint,
  [switch]$ForceAI,
  [switch]$NoPull,
  [switch]$Use2DBake,
  [switch]$UseVoxelRemesh,
  [switch]$ShapeOnly,
  [switch]$NoBake,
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
  [int]$PaintRes = 1024,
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
  "--mode", $Mode,
  "--pose", $Pose,
  "--head-scale-mul", "$HeadScaleMul",
  "--neck-z-offset", "$NeckZOffset",
  "--max-tris", "$MaxTris",
  "--tex-size", "$TexSize",
  "--paint-res", "$PaintRes",
  "--octree", "$Octree",
  "--steps", "$Steps",
  "--seed", "$Seed"
)

if (-not $NoPull)    { $pyArgs += "--pull" }
if ($ForceAI)        { $pyArgs += "--force-ai" }
if ($UseAIPaint)     { $pyArgs += "--use-ai-paint" }
if ($Use2DBake)      { $pyArgs += "--use-2d-bake" }
if ($UseVoxelRemesh) { $pyArgs += "--use-voxel-remesh" }
if ($ShapeOnly)      { $pyArgs += "--shape-only" }
if ($NoBake)         { $pyArgs += "--no-bake" }
if ($NoQaRender)     { $pyArgs += "--no-qa-render" }
if ($NoSkills)       { $pyArgs += "--no-skills" }
if ($Deploy)         { $pyArgs += "--deploy" }
if ($Push)           { $pyArgs += "--push" }
if (-not $NoOpenQa -and -not $NoQaRender) { $pyArgs += "--open-qa" }
if ($DryRun)         { $pyArgs += "--dry-run" }
if ($HeadGlb)        { $pyArgs += @("--head-glb", $HeadGlb) }
if ($BodyGlb)        { $pyArgs += @("--body-glb", $BodyGlb) }
if ($SingleInput)    { $pyArgs += @("--single-input", $SingleInput) }
if ($TripoApiKey)    { $pyArgs += @("--tripo-api-key", $TripoApiKey) }

Write-Host "`n[SIMAN Local PC Pipeline v4.0] Using Python: $HostPy" -ForegroundColor Cyan
& $HostPy @pyArgs
if ($LASTEXITCODE -ne 0) {
  throw "run_hero_3d_local.py failed with exit code $LASTEXITCODE"
}
