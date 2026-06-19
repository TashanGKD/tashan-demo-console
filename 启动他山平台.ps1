# 他山世界企业工作台 · 一键启动
# 启动顺序：模型调度管理台(4001) -> 统一业务后端(8787) -> 静态站点(8090)
# 密钥优先级：data\scnet.key 文件 > 交互式输入（仅保存在后端，不进前端）

$root = $PSScriptRoot
$projectRoot = Split-Path $root -Parent
$openSourceRoot = Join-Path $projectRoot "work\open-source"
$logDir = Join-Path $root "logs"
$keyFile = Join-Path $root "data\scnet.key"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

if (Test-Path $keyFile) {
  $key = (Get-Content $keyFile -Raw).Trim()
  Write-Host "已从 data\scnet.key 读取模型密钥。"
} else {
  $secureKey = Read-Host "粘贴 SCNET API Key（输入后将保存到 data\scnet.key）" -AsSecureString
  $keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
  $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr)
  if (-not $key) { Write-Host "未输入 API Key，已退出。"; exit 1 }
  New-Item -ItemType Directory -Force -Path (Join-Path $root "data") | Out-Null
  Set-Content -Path $keyFile -Value $key -NoNewline
  Write-Host "密钥已保存到 data\scnet.key（请勿提交到代码库）。"
}

$env:PYTHONUTF8 = "1"
$env:SCNET_API_KEY = $key
$env:SCNET_BASE_URL = "https://api.scnet.cn/api/llm/v1"
$env:SCNET_MODEL = "DeepSeek-V4-Flash"
$env:TOPICLINK_GATEWAY = "http://127.0.0.1:4001"
$env:TOPICLINK_MODEL_RUNTIME = "http://127.0.0.1:4001"
$env:ONE_API_ROOT_TOKEN = "tashan-local-admin-token"
$env:TOPICLINK_PROXY_PORT = "8787"
$agentPython = "C:\Users\16571\AppData\Local\Programs\Python\Python312\python.exe"

function Apply-FlowWorkbenchBranding {
  $patchDir = Join-Path $root "flow-engine-brand-patch"
  if (-not (Test-Path $patchDir)) { return }
  $py = "C:\lf\Scripts\python.exe"
  if (-not (Test-Path $py)) { return }
  try {
    $engineModule = "lang" + "flow"
    $frontend = (& $py -c "import importlib.util,pathlib,sys; s=importlib.util.find_spec(sys.argv[1]); print(pathlib.Path(s.origin).parent/'frontend')" $engineModule)
    if (-not $frontend -or -not (Test-Path $frontend)) { return }
    Copy-Item (Join-Path $patchDir "tashan-brand-patch.js") (Join-Path $frontend "tashan-brand-patch.js") -Force
    Copy-Item (Join-Path $patchDir "tashan-brand-patch.css") (Join-Path $frontend "tashan-brand-patch.css") -Force
    Copy-Item (Join-Path $patchDir "tashan-favicon.svg") (Join-Path $frontend "tashan-favicon.svg") -Force

    $indexPath = Join-Path $frontend "index.html"
    $verifiedIndexPath = Join-Path $patchDir "index.html"
    if (Test-Path $verifiedIndexPath) {
      Copy-Item $verifiedIndexPath $indexPath -Force
    }

    if (Test-Path $indexPath) {
      $html = Get-Content $indexPath -Raw
      $html = $html -replace '<link rel="icon" href="\./favicon\.ico" />', '<link rel="icon" href="./tashan-favicon.svg" />'
      $html = $html -replace '<title>[^<]*</title>', '<title>他山流程工作台</title>'
      if ($html -notmatch 'tashan-brand-patch\.css') {
        $html = $html -replace '</head>', '    <link rel="stylesheet" href="./tashan-brand-patch.css?v=20260613-safe-dom6" />' + "`r`n" + '  </head>'
      }
      if ($html -notmatch 'tashan-brand-patch\.js') {
        $html = $html -replace '<script type="module"', '    <script src="./tashan-brand-patch.js?v=20260613-safe-dom6"></script>' + "`r`n" + '    <script type="module"'
      }
      $html = $html -replace 'tashan-brand-patch\.css(?:\?v=[^"]*)?', 'tashan-brand-patch.css?v=20260613-safe-dom6'
      $html = $html -replace 'tashan-brand-patch\.js(?:\?v=[^"]*)?', 'tashan-brand-patch.js?v=20260613-safe-dom6'
      $html = $html -replace '\s*<script src="./tashan-brand-patch\.js\?v=20260613-safe-dom6"></script>\s*</body>', "`r`n  </body>"
      if ($html -notmatch '<script src="./tashan-brand-patch\.js\?v=20260613-safe-dom6"></script>\s*<script type="module"') {
        $html = $html -replace '<script type="module"', '    <script src="./tashan-brand-patch.js?v=20260613-safe-dom6"></script>' + "`r`n" + '    <script type="module"'
      }
      Set-Content -Path $indexPath -Value $html -Encoding UTF8
    }

    $manifestPath = Join-Path $frontend "manifest.json"
    if (Test-Path $manifestPath) {
      $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
      $manifest.name = "他山流程工作台"
      $manifest.short_name = "流程工作台"
      $manifest.description = "企业流程、工具与知识接入的编排环境。"
      $manifest | ConvertTo-Json -Depth 8 | Set-Content -Path $manifestPath -Encoding UTF8
    }
    Write-Host "高级流程工作台品牌配置已应用。"
  } catch {
    Write-Host "高级流程工作台品牌配置未完成：$($_.Exception.Message)"
  }
}

function Test-PortListening {
  param([int]$Port)
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Start-AgentScopeWorkbench {
  $redisExe = Join-Path $openSourceRoot "redis-windows\redis-server.exe"
  $redisConf = Join-Path $openSourceRoot "redis-windows\redis.windows.conf"
  $agentScopeSrc = Join-Path $openSourceRoot "agentscope\src"
  $agentServiceDir = Join-Path $openSourceRoot "agentscope\examples\agent_service"
  $agentWebDir = Join-Path $openSourceRoot "agentscope\examples\web_ui"

  if ((Test-Path $redisExe) -and -not (Test-PortListening 6379)) {
    Write-Host "[附加] 启动智能体运行依赖 (127.0.0.1:6379)..."
    if (Test-Path $redisConf) {
      Start-Process -WindowStyle Hidden -FilePath $redisExe -ArgumentList "`"$redisConf`""
    } else {
      Start-Process -WindowStyle Hidden -FilePath $redisExe
    }
    Start-Sleep -Seconds 1
  }

  if ((Test-Path (Join-Path $agentServiceDir "main.py")) -and -not (Test-PortListening 8000)) {
    Write-Host "[附加] 启动智能体官方运行服务 (127.0.0.1:8000)..."
    Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoExit", "-Command",
      "`$env:PYTHONUTF8='1'; `$env:PYTHONPATH='$agentScopeSrc'; `$env:REDIS_HOST='127.0.0.1'; `$env:REDIS_PORT='6379'; cd `"$agentServiceDir`"; python main.py *> `"$logDir\agentscope-service.log`""
    Start-Sleep -Seconds 2
  }

  if ((Test-Path (Join-Path $agentWebDir "package.json")) -and -not (Test-PortListening 3000)) {
    Write-Host "[附加] 启动智能体官方 Web 后端 (127.0.0.1:3000)..."
    Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoExit", "-Command",
      "cd `"$agentWebDir`"; pnpm --filter backend dev *> `"$logDir\agentscope-web-backend.log`""
  }

  if ((Test-Path (Join-Path $agentWebDir "frontend\package.json")) -and -not (Test-PortListening 5173)) {
    Write-Host "[附加] 启动智能体官方 Web 前端 (127.0.0.1:5173)..."
    Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoExit", "-Command",
      "cd `"$agentWebDir`"; pnpm --filter frontend dev *> `"$logDir\agentscope-web-frontend.log`""
  }
}

function Start-CollaborationWorkbench {
  Write-Host "[附加] 协作治理页仅启用管理中台，不启动外部写代码环境。"
}

function Start-FlowWorkbench {
  $flowPython = "C:\lf\Scripts\python.exe"
  if (-not (Test-Path $flowPython)) {
    Write-Host "[附加] 流程编排运行环境不存在，跳过 127.0.0.1:7860。请先准备 C:\lf。"
    return
  }
  Apply-FlowWorkbenchBranding
  if (-not (Test-PortListening 7860)) {
    Write-Host "[附加] 启动流程编排工作台 (127.0.0.1:7860)..."
    $flowDataDir = Join-Path $root "data\flow-workbench"
    New-Item -ItemType Directory -Force -Path $flowDataDir | Out-Null
    $flowDb = (Join-Path $flowDataDir "flow-workbench.db").Replace("\", "/")
    Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoExit", "-Command",
      "`$env:PYTHONUTF8='1'; `$env:LANGFLOW_CONFIG_DIR='$flowDataDir'; `$env:LANGFLOW_DATABASE_URL='sqlite:///$flowDb'; `$env:LANGFLOW_DO_NOT_TRACK='true'; `"$flowPython`" -m langflow run --host 127.0.0.1 --port 7860 --no-open-browser *> `"$logDir\flow-workbench-7860.log`""
  }
}

Apply-FlowWorkbenchBranding
if (Test-PortListening 4001) {
  Write-Host "[1/4] 模型调度管理台已在运行 (127.0.0.1:4001)。"
} else {
  Write-Host "[1/4] 启动模型调度管理台 (127.0.0.1:4001)..."
  & (Join-Path $root "tools\启动模型调度-OneAPI.ps1") | Out-Host
}

Start-Sleep -Seconds 3

if (Test-PortListening 8788) {
  Write-Host "[2/4] 智能体运行服务已在运行 (127.0.0.1:8788)。"
} else {
  Write-Host "[2/4] 启动智能体运行服务 (127.0.0.1:8788)..."
  $agentOut = Join-Path $logDir "agent-runtime-8788.out.log"
  $agentErr = Join-Path $logDir "agent-runtime-8788.err.log"
  Start-Process -FilePath $agentPython -ArgumentList @((Join-Path $root "agent-runtime-service.py")) -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $agentOut -RedirectStandardError $agentErr
}

Start-Sleep -Seconds 2

if (Test-PortListening 8787) {
  Write-Host "[3/4] 统一业务后端已在运行 (127.0.0.1:8787)。"
} else {
  Write-Host "[3/4] 启动统一业务后端 (127.0.0.1:8787)..."
  $backendOut = Join-Path $logDir "topiclink-server-8787.out.log"
  $backendErr = Join-Path $logDir "topiclink-server-8787.err.log"
  Start-Process -FilePath "node" -ArgumentList @("topiclink-server.js") -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr
}

Start-Sleep -Seconds 2

if (Test-PortListening 8090) {
  Write-Host "[4/4] 静态站点已在运行 (127.0.0.1:8090)。"
} else {
  Write-Host "[4/4] 启动静态站点 (127.0.0.1:8090)..."
  $staticOut = Join-Path $logDir "topiclink-static-8090.out.log"
  $staticErr = Join-Path $logDir "topiclink-static-8090.err.log"
  Start-Process -FilePath "node" -ArgumentList @("topiclink-static-server.js") -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $staticOut -RedirectStandardError $staticErr
}

Start-FlowWorkbench

Start-AgentScopeWorkbench
Start-CollaborationWorkbench

if (Get-Command as_studio -ErrorAction SilentlyContinue) {
  Write-Host "[附加] 启动运行观测台 (127.0.0.1:8899)..."
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "as_studio"
}

Start-Sleep -Seconds 2
Start-Process "http://127.0.0.1:8090/app/index.html"
$status = @(
  @{ Name = "工作台"; Port = 8090 },
  @{ Name = "统一业务后端"; Port = 8787 },
  @{ Name = "智能体运行服务"; Port = 8788 },
  @{ Name = "模型调度管理台"; Port = 4001 },
  @{ Name = "数据管理画布"; Port = 7860 },
  @{ Name = "智能体运行台"; Port = 5173 }
)
Write-Host "启动后端口状态："
foreach ($item in $status) {
  $ok = Test-PortListening $item.Port
  $mark = if ($ok) { "OK" } else { "未就绪" }
  Write-Host (" - {0} {1}: {2}" -f $item.Name, $item.Port, $mark)
}






