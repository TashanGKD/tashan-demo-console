param(
  [string]$BaseUrl = "http://127.0.0.1:8090",
  [string]$ApiUrl = "http://127.0.0.1:8787",
  [string]$SkillLink = "codex.local/skills/platform-admin-demo/skill.md"
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $root "logs"
$shotDir = Join-Path $root "页面浏览图"
New-Item -ItemType Directory -Force -Path $logDir, $shotDir | Out-Null

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$reportPath = Join-Path $logDir "preflight-$stamp.json"
$screenshotPath = Join-Path $shotDir "演示前自检-$stamp.png"

function Test-Port {
  param([int]$Port)
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) {
    $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    return [ordered]@{ port = $Port; ok = $true; pid = $conn.OwningProcess; process = $proc.ProcessName }
  }
  return [ordered]@{ port = $Port; ok = $false; pid = $null; process = $null }
}

function Invoke-Json {
  param(
    [string]$Uri,
    [string]$Method = "GET",
    [object]$Body = $null
  )
  $params = @{ Uri = $Uri; Method = $Method; TimeoutSec = 20 }
  if ($Body -ne $null) {
    $params.ContentType = "application/json"
    $params.Body = ($Body | ConvertTo-Json -Depth 8)
  }
  return Invoke-RestMethod @params
}

function Ensure-Playwright {
  $tmp = Join-Path $env:TEMP "topiclink-pw-smoke"
  $pkg = Join-Path $tmp "node_modules\playwright\package.json"
  if (-not (Test-Path $pkg)) {
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    npm install --prefix $tmp playwright@latest --no-save --silent | Out-Null
  }
  return Join-Path $tmp "node_modules"
}

$result = [ordered]@{
  time = (Get-Date).ToString("s")
  ports = @()
  health = [ordered]@{}
  skill = [ordered]@{}
  pages = @()
  screenshot = $screenshotPath
  ok = $false
  errors = @()
}

try {
  foreach ($port in @(8090, 8787, 8788, 4001, 7860, 5173, 8000)) {
    $result.ports += (Test-Port $port)
  }

  $result.health.static = Invoke-Json "$BaseUrl/health_check"
  $result.health.backend = Invoke-Json "$ApiUrl/api/health"

  $preview = Invoke-Json "$ApiUrl/api/skill-links/preview" "POST" @{ link = $SkillLink }
  $mount = Invoke-Json "$ApiUrl/api/skill-links/mount" "POST" @{ link = $SkillLink }
  $status = Invoke-Json "$ApiUrl/api/skill-links/status?link=$([uri]::EscapeDataString($SkillLink))"
  $skillId = $mount.skill.id
  if (-not $skillId) { $skillId = $status.skill.id }
  $run = Invoke-Json "$ApiUrl/api/agents/run" "POST" @{ skillId = $skillId; input = "Preflight: read current platform status and summarize records across workstation, model routing, data management, and review." }
  $chat = Invoke-Json "$ApiUrl/api/agents/chat" "POST" @{ skillId = $skillId; message = "Follow-up: if human review is required, how should the audit trail be written back?" }
  $value = Invoke-Json "$ApiUrl/api/skills/$skillId/value"
  $result.skill = [ordered]@{
    id = $skillId
    preview = [bool]($preview.success -or $preview.ok -or $preview.skill)
    mount = [bool]($mount.success -or $mount.ok -or $mount.skill)
    stage = $status.stage
    onWorkstation = $status.onWorkstation
    score = $value.score
    outputs = $value.outputs
    auditCount = $value.auditCount
    reviewCount = $value.reviewCount
    runOk = [bool]$run
    chatOk = [bool]$chat
  }

  $nodePath = Ensure-Playwright
  $smokeJs = Join-Path $PSScriptRoot "preflight-smoke.js"
  $env:NODE_PATH = $nodePath
  $env:TOPICLINK_BASE_URL = $BaseUrl
  $env:TOPICLINK_PREFLIGHT_SCREENSHOT = $screenshotPath
  $pageRaw = node $smokeJs
  $parsedPages = $pageRaw | ConvertFrom-Json
  $result.pages = @()
  foreach ($pageItem in $parsedPages) {
    $result.pages += $pageItem
  }

  $badPorts = @($result.ports | Where-Object { -not $_.ok })
  $connectedText = ([char]0x5DF2).ToString() + ([char]0x8FDE).ToString() + ([char]0x63A5).ToString()
  $badPages = @($result.pages | Where-Object {
    $hasConsoleIssue = $_.errors.Count -gt 0 -or $_.warns.Count -gt 0 -or $_.bad.Count -gt 0
    $workflowIssue = $false
    if ($_.name -eq "workflows") {
      $connectedCanvas = (($_.state -eq $connectedText) -or ($_.state -eq 'Connected')) -and ($_.fallback -eq 0)
      $workflowIssue = -not $connectedCanvas
    }
    return ($_.textLen -lt 20) -or $hasConsoleIssue -or $workflowIssue
  })
  $result.ok = ($badPorts.Count -eq 0) -and $result.health.static.ok -and $result.health.backend.ok -and $result.skill.preview -and $result.skill.mount -and $result.skill.onWorkstation -and ($badPages.Count -eq 0)
} catch {
  $result.errors += $_.Exception.Message
  $result.ok = $false
}

$json = $result | ConvertTo-Json -Depth 12
Set-Content -LiteralPath $reportPath -Value $json -Encoding UTF8
Write-Host $json
if (-not $result.ok) { exit 1 }




