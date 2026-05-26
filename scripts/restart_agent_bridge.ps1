# 终止占用 39123 的进程，让浏览器扩展在下次通信时自动拉起新的 Native host（含 HTTP 桥接）。
# 请勿在本脚本末尾手动执行 node dist/native-host.js：无 stdio 连接时会立刻退出。
$ErrorActionPreference = 'SilentlyContinue'

for ($n = 0; $n -lt 10; $n++) {
  $listeners = Get-NetTCPConnection -LocalPort 39123 -State Listen -ErrorAction SilentlyContinue
  if (-not $listeners) { break }
  $listeners | ForEach-Object {
    Write-Host "Stopping PID $($_.OwningProcess) on port 39123"
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 300
}

Write-Host 'Done. Reload the SyncCaster extension page or trigger an agent action so Chrome respawns the native host.'
