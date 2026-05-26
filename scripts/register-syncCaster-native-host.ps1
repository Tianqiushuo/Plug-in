# Registers Native Messaging host "org.synccaster.bridge" for Chrome/Edge.
# See packages/agent-protocol: AGENT_NATIVE_HOST_NAME
#
# Usage:
#   .\scripts\register-syncCaster-native-host.ps1 -ExtensionId "your32charextensionid"
#
# Build first: npm run agent-bridge:build

param(
  [Parameter(Mandatory = $true)]
  [string]$ExtensionId,
  [ValidateSet('Chrome', 'Edge', 'Both')]
  [string]$Browser = 'Both'
)

$ErrorActionPreference = 'Stop'

$BridgeDir = (Resolve-Path (Join-Path $PSScriptRoot '..\packages\agent-bridge')).Path
$CmdPath = Join-Path $BridgeDir 'native-host.cmd'
$ManifestPath = Join-Path $BridgeDir 'org.synccaster.bridge.json'

if (-not (Test-Path $CmdPath)) { throw "Missing: $CmdPath" }
$distHost = Join-Path $BridgeDir 'dist\native-host.js'
if (-not (Test-Path $distHost)) { throw "Run: npm run agent-bridge:build" }

$ExtId = $ExtensionId.Trim() -replace '^chrome-extension://', '' -replace '/$', ''
if ($ExtId.Length -lt 8) { throw "Invalid ExtensionId" }

$cmdFull = ($CmdPath | Resolve-Path).Path
$origin = "chrome-extension://$ExtId/"

$ht = [ordered]@{
  name            = 'org.synccaster.bridge'
  description     = 'Moderation platform SyncCaster agent bridge (stdio + HTTP 39123)'
  path            = $cmdFull
  type            = 'stdio'
  allowed_origins = [object[]]@($origin)
}
$manifestJson = ([pscustomobject]$ht | ConvertTo-Json -Depth 5)

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($ManifestPath, $manifestJson, $utf8NoBom)

function Register-ForBrowser {
  param([string]$Vendor)
  $leaf = 'org.synccaster.bridge'
  $key = "HKCU:\Software\$Vendor\NativeMessagingHosts\$leaf"
  if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
  Set-ItemProperty -Path $key -Name '(default)' -Value $ManifestPath -Type String
}

if ($Browser -eq 'Chrome' -or $Browser -eq 'Both') {
  Register-ForBrowser -Vendor 'Google\Chrome'
  Write-Host "OK Chrome NativeMessagingHosts -> $ManifestPath"
}
if ($Browser -eq 'Edge' -or $Browser -eq 'Both') {
  Register-ForBrowser -Vendor 'Microsoft\Edge'
  Write-Host "OK Edge NativeMessagingHosts -> $ManifestPath"
}

Write-Host ""
Write-Host "Manifest: $ManifestPath"
Write-Host "Next: fully quit and reopen the browser; open SyncCaster to connect the host."
Write-Host "Test:   curl.exe -s http://127.0.0.1:39123/v1/health"
