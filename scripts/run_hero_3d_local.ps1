<#
scripts/run_hero_3d_local.ps1 (v5.0 - Colab v3.2 1:1 Windows Local Runner)
심안: 묵검 - Colab T4 런타임 없이 개인 Windows PC (RTX 3070 / Blender 5.3)에서
Colab v3.2 (무료 Tripo Web 2분할 / 전신 1파트 / 로컬 Hunyuan3D-2mv GPU) 파이프라인을 원클릭 실행합니다.

사용 예시:
  .\scripts\run_hero_3d_local.ps1 -PrepOnly              # 1단계: 무헤일로 매트 4면 키트(tripo_ready/)만 생성
  .\scripts\run_hero_3d_local.ps1                        # 2단계: tripo_inputs/hero_head.glb + hero_body.glb 변환 & QA
  .\scripts\run_hero_3d_local.ps1 -Source tripo_web_full # 전신 1파트(tripo_inputs/hero_full.glb) 변환
  .\scripts\run_hero_3d_local.ps1 -Source hunyuan2mv     # 100% 오프라인 로컬 RTX 3070 GPU 생성 -> Blender 5.3 변환
  .\scripts\run_hero_3d_local.ps1 -Deploy                # 12-Gate+ 통과 시 v2/assets/models/hero.glb 안전 배포
  .\scripts\run_hero_3d_local.ps1 -DryRun                # 실행 전 경로/CLI 인자 사전 점검
#>
param(
  [ValidateSet("tripo_web_2part", "tripo_web_full", "hunyuan2mv", "tripo_files", "tripo_api", "single_vrm")]
  [string]$Source = "tripo_web_2part",
  [ValidateSet("auto", "multipart_2part", "single_fullbody")]
  [string]$Mode = "auto",
  [ValidateSet("tpose", "apose")]
  [string]$Pose = "tpose",
  [ValidateSet("hybrid", "preserve_tripo", "project_4mv")]
  [string]$TextureMode = "hybrid",
  [switch]$PrepOnly,
  [switch]$Pull,
  [switch]$UseAIPaint,
  [switch]$ForceAI,
  [switch]$NoPull,
  [switch]$Use2DBake,
  [switch]$UseVoxelRemesh,
  [switch]$ShapeOnly,
  [switch]$NoBake,
  [switch]$NoQaRender,
  [switch]$NoSkills,
  [switch]$RecalcNormals,
  [switch]$Strict,
  [switch]$Deploy,
  [switch]$Push,
  [switch]$NoOpenQa,
  [switch]$DryRun,
  [double]$BakeCavity = 0.22,
  [double]$FaceBlend = 0.35,
  [double]$NeckZRatio = 0.785,
  [int]$WebpQuality = 88,
  [double]$RotateZ = 0.0,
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
  "--texture-mode", $TextureMode,
  "--bake-cavity", "$BakeCavity",
  "--face-blend", "$FaceBlend",
  "--neck-z-ratio", "$NeckZRatio",
  "--webp-quality", "$WebpQuality",
  "--rotate-z", "$RotateZ",
  "--head-scale-mul", "$HeadScaleMul",
  "--neck-z-offset", "$NeckZOffset",
  "--max-tris", "$MaxTris",
  "--tex-size", "$TexSize",
  "--paint-res", "$PaintRes",
  "--octree", "$Octree",
  "--steps", "$Steps",
  "--seed", "$Seed"
)

if ($PrepOnly)       { $pyArgs += "--prep-only" }
if ($Pull -and -not $NoPull) { $pyArgs += "--pull" }
if ($ForceAI)        { $pyArgs += "--force-ai" }
if ($UseAIPaint)     { $pyArgs += "--use-ai-paint" }
if ($Use2DBake)      { $pyArgs += "--use-2d-bake" }
if ($UseVoxelRemesh) { $pyArgs += "--use-voxel-remesh" }
if ($ShapeOnly)      { $pyArgs += "--shape-only" }
if ($NoBake)         { $pyArgs += "--no-bake" }
if ($NoQaRender)     { $pyArgs += "--no-qa-render" }
if ($NoSkills)       { $pyArgs += "--no-skills" }
if ($RecalcNormals)  { $pyArgs += "--recalc-normals" }
if ($Strict)         { $pyArgs += "--strict" }
if ($Deploy)         { $pyArgs += "--deploy" }
if ($Push)           { $pyArgs += "--push" }
if (-not $NoOpenQa -and -not $NoQaRender) { $pyArgs += "--open-qa" }
if ($DryRun)         { $pyArgs += "--dry-run" }
if ($HeadGlb)        { $pyArgs += @("--head-glb", $HeadGlb) }
if ($BodyGlb)        { $pyArgs += @("--body-glb", $BodyGlb) }
if ($SingleInput)    { $pyArgs += @("--single-input", $SingleInput) }
if ($TripoApiKey)    { $pyArgs += @("--tripo-api-key", $TripoApiKey) }

Write-Host "`n[SIMAN Local PC Pipeline v5.0] Using Python: $HostPy" -ForegroundColor Cyan
& $HostPy @pyArgs
if ($LASTEXITCODE -ne 0) {
  throw "run_hero_3d_local.py failed with exit code $LASTEXITCODE"
}
