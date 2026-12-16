# ============================================================
# 数字优选 —— 1Panel 部署包打包脚本（PowerShell 入口）
#
# 用法（在项目根目录的 PowerShell 中）：
#   .\scripts\pack-1panel.ps1                 # 输出到 release\
#   .\scripts\pack-1panel.ps1 D:\out          # 自定义输出目录
# 若提示“禁止运行脚本”，改用：
#   powershell -ExecutionPolicy Bypass -File .\scripts\pack-1panel.ps1
#
# 实际打包逻辑在同目录 pack-1panel.sh，本脚本负责定位 Git Bash 并调用它。
# ============================================================
$ErrorActionPreference = 'Stop'

function Find-GitBash {
  # 1) 由 PATH 中的 git.exe 推导安装目录（C:\Program Files\Git\cmd\git.exe → C:\Program Files\Git\bin\bash.exe）
  $gitCmd = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($gitCmd) {
    $gitRoot = Split-Path (Split-Path $gitCmd.Source -Parent) -Parent
    $candidate = Join-Path $gitRoot 'bin\bash.exe'
    if (Test-Path $candidate) { return $candidate }
  }
  # 2) 常见安装位置
  foreach ($candidate in @(
    'C:\Program Files\Git\bin\bash.exe',
    'C:\Program Files (x86)\Git\bin\bash.exe'
  )) {
    if (Test-Path $candidate) { return $candidate }
  }
  # 3) PATH 里的 bash
  $bashCmd = Get-Command bash.exe -ErrorAction SilentlyContinue
  if ($bashCmd) { return $bashCmd.Source }
  return $null
}

$bash = Find-GitBash
if (-not $bash) {
  Write-Host '[pack-1panel] 未找到 Git Bash（bash.exe）。' -ForegroundColor Red
  Write-Host '  请安装 Git for Windows，或在 WSL / Linux 中执行：bash scripts/pack-1panel.sh'
  exit 1
}

$scriptPath = (Join-Path $PSScriptRoot 'pack-1panel.sh') -replace '\\', '/'
if (-not (Test-Path (Join-Path $PSScriptRoot 'pack-1panel.sh'))) {
  Write-Host "[pack-1panel] 缺少脚本：$scriptPath" -ForegroundColor Red
  exit 1
}

# Git Bash 使用正斜杠路径；把输出目录参数里的反斜杠转成正斜杠
$bashArgs = @($scriptPath)
foreach ($a in $args) { $bashArgs += ("$a" -replace '\\', '/') }

Write-Host "[pack-1panel] 使用 $bash" -ForegroundColor DarkGray

# 让 PowerShell 按 UTF-8 解码 Git Bash 的中文输出，避免中文乱码
$prevEncoding = [Console]::OutputEncoding
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
try {
  & $bash @bashArgs
  $code = $LASTEXITCODE
} finally {
  try { [Console]::OutputEncoding = $prevEncoding } catch { }
}
if ($code -ne 0) {
  throw "打包失败（退出码 $code）"
}
