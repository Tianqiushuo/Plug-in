# 在本机 PowerShell 中执行：结束 8000 / 5173 / 39123 上监听的进程，并各开一个新窗口启动 API、前端、桥接。
# 用法：powershell -ExecutionPolicy Bypass -File scripts/restart_stack.ps1

$ErrorActionPreference = 'SilentlyContinue'

$roots = @{
  Api     = 'D:\Codes\mod_pl-api'
  Frontend = 'D:\Codes\moderation_platform'
  BridgeDir = 'D:\GitHub\SyncCaster\apps\agent-bridge'
}

foreach ($port in @(8000, 5173, 39123)) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object {
      Write-Host "Stopping PID $($_.OwningProcess) on port $port"
      Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}

Start-Sleep -Seconds 2

Write-Host 'Starting mod_pl-api on http://127.0.0.1:8000 ...'
Start-Process powershell -ArgumentList @(
  '-NoExit', '-Command',
  "Set-Location '$($roots.Api)'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
) -WindowStyle Normal

Write-Host 'Starting moderation_platform (Vite) ...'
Start-Process powershell -ArgumentList @(
  '-NoExit', '-Command',
  "Set-Location '$($roots.Frontend)'; npm run dev"
) -WindowStyle Normal

$bridgeJs = Join-Path $roots.BridgeDir 'dist\native-host.js'
if (Test-Path $bridgeJs) {
  Write-Host 'Starting SyncCaster agent-bridge on http://127.0.0.1:39123 ...'
  Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$($roots.BridgeDir)'; node dist/native-host.js"
  ) -WindowStyle Normal
}
else {
  Write-Warning @"
未找到 $($bridgeJs)。
请先在本机构建桥接：
  cd D:\GitHub\SyncCaster
  pnpm --filter @synccaster/agent-bridge build
然后可手动在新终端运行：
  cd D:\GitHub\SyncCaster\apps\agent-bridge
  node dist/native-host.js
"@
}

Write-Host 'Done. API: http://127.0.0.1:8000/health  Frontend: http://127.0.0.1:5173  Bridge: http://127.0.0.1:39123/v1/health'
