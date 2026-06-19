param(
  [int]$Port = 4001
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$runtimeDir = Join-Path $root "gateway\one-api"
$dataDir = Join-Path $root "data\one-api"
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $runtimeDir, $dataDir, $logs | Out-Null

$builtExe = Join-Path $runtimeDir "tashan-one-api-built.exe"
$exe = if (Test-Path $builtExe) { $builtExe } else { Join-Path $runtimeDir "tashan-one-api.exe" }
if (-not (Test-Path $exe)) {
  $downloaded = Join-Path $runtimeDir "one-api.exe"
  if (-not (Test-Path $downloaded)) {
    throw "One API executable not found: $downloaded"
  }
  Copy-Item -LiteralPath $downloaded -Destination $exe -Force
  Unblock-File -LiteralPath $exe -ErrorAction SilentlyContinue
}

$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  Stop-Process -Id $listener.OwningProcess -Force
  Start-Sleep -Seconds 1
}

$out = Join-Path $logs "one-api.out.log"
$runner = Join-Path $logs "run-one-api.ps1"
@"
`$env:PORT = "$Port"
`$env:TZ = "Asia/Shanghai"
`$env:SESSION_SECRET = "topiclink-one-api-session-20260619"
`$env:SQL_DSN = "postgres://oneapi:topiclink_oneapi_2026@127.0.0.1:55432/oneapi"
`$env:INITIAL_ROOT_TOKEN = "tashanoneapiroot"
Set-Location -LiteralPath "$runtimeDir"
& "$exe" *> "$out"
"@ | Set-Content -Encoding UTF8 $runner

Start-Process -FilePath "powershell.exe" `
  -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$runner`"") `
  -WorkingDirectory $runtimeDir `
  -WindowStyle Hidden

$ready = $false
$deadline = (Get-Date).AddSeconds(35)
do {
  try {
    $status = (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$Port/" -TimeoutSec 5).StatusCode
    if ($status -ge 200 -and $status -lt 500) { $ready = $true; break }
  } catch {}
  Start-Sleep -Seconds 2
} while ((Get-Date) -lt $deadline)

[pscustomobject]@{
  ok = $ready
  port = $Port
  url = "http://127.0.0.1:$Port/"
  data = $dataDir
  exe = $exe
  outLog = $out
  runner = $runner
}
