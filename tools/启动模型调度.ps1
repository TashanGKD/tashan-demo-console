param(
  [int]$Port = 4001
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$oneApiLauncher = Join-Path $root "tools\启动模型调度-OneAPI.ps1"

if (-not (Test-Path $oneApiLauncher)) {
  throw "One API launcher not found: $oneApiLauncher"
}

if ($Port -ne 4001) {
  Write-Host "模型调度已迁移到 One API，本机管理台固定使用 4001；忽略旧端口参数 $Port。"
}

& $oneApiLauncher
