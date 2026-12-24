# Installs the Store package, opens the app, updates it and removes it, to see what becomes of
# the data. For a throwaway machine (.github/workflows/previews.yml): it trusts a certificate
# made on the spot, and refuses to run anywhere else.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This installs and removes Bollingen: CI only.' }
. $PSScriptRoot/smoke-common.ps1

# The Store's identity, signed here with a certificate of the same name that only this machine trusts.
$identity = Get-Content packaging/windows/identity.json -Raw | ConvertFrom-Json
$name = $identity.name
$publisher = $identity.publisher

# In AppData, like the real folder, so Windows treats it the same way.
$folder = 'bollingen-msix-smoke'
$env:BOLLINGEN_DATA_DIR = Join-Path $env:LOCALAPPDATA $folder
$data = $null

trap {
  Save-Screen 'msix-failed'
  if ($data) { Get-Content (Join-Path $data 'bollingen.log') -ErrorAction SilentlyContinue }
  Get-AppxLog -ErrorAction SilentlyContinue | Where-Object Message -Match 'Bollingen' | Select-Object -Last 15 | Format-List | Out-Host
  break
}

$certificate = New-SelfSignedCertificate -Type Custom -Subject $publisher -KeyUsage DigitalSignature `
  -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension '2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}'
$cer = Join-Path $env:RUNNER_TEMP 'smoke.cer'
[IO.File]::WriteAllBytes($cer, $certificate.RawData)
Import-Certificate -FilePath $cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null

function New-Package([string]$version) {
  $file = & $PSScriptRoot/msix.ps1 -AppVersion $version -Out (Join-Path $env:RUNNER_TEMP 'msix')
  $signtool = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/10.*/x64/signtool.exe" |
    Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
  & $signtool.FullName sign /fd SHA256 /sha1 $certificate.Thumbprint $file.FullName | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "signtool ended with $LASTEXITCODE" }
  $file.FullName
}
# What Windows recorded, on screen or not: toasts may be silenced on these machines.
function Test-Toast([string]$text) {
  $copy = Join-Path $env:RUNNER_TEMP 'toasts'
  New-Item -ItemType Directory -Force $copy | Out-Null
  Copy-Item "$env:LOCALAPPDATA/Microsoft/Windows/Notifications/wpndatabase.db*" $copy -Force
  $rows = python -c @'
import sqlite3, sys
db = sqlite3.connect(sys.argv[1])
for app, text in db.execute("select h.PrimaryId, n.Payload from Notification n join NotificationHandler h on h.RecordId = n.HandlerId"):
    print(app, text.decode("utf-8", "replace") if isinstance(text, bytes) else text)
'@ (Join-Path $copy 'wpndatabase.db')
  if ($LASTEXITCODE -ne 0) { throw 'could not read the notifications' }
  [bool]($rows | Where-Object { $_ -like "$name*" -and $_ -like "*$text*" })
}
function Open-App {
  # By its alias: a start from the Start menu wouldn't pass BOLLINGEN_DATA_DIR on.
  Start-Process (Join-Path $env:LOCALAPPDATA 'Microsoft/WindowsApps/bollingen.exe')
  Wait-Until 'its window' { Test-Window }
  Start-Sleep 8
  if (-not (Get-Process bollingen -ErrorAction SilentlyContinue)) { throw 'the app ended by itself' }
}
function Close-App {
  Get-Process bollingen | Stop-Process -Force
  Wait-Until 'the app ended' { -not (Get-Process bollingen -ErrorAction SilentlyContinue) }
}

$first = New-Package '0.1.0'
$second = New-Package '0.1.1'

Add-AppxPackage -Path $first
$package = Get-AppxPackage -Name $name
if ($package.Version -ne '1.1.0.0') { throw "installed version: $($package.Version)" }
# What Partner Center shows: it follows from the name and the publisher.
if ($package.PackageFamilyName -ne 'ArthurHerbette.Bollingen_jftcwyrnzenzm') { throw "another family: $($package.PackageFamilyName)" }
Open-App
Save-Screen 'msix-open'

$private = Join-Path $env:LOCALAPPDATA "Packages/$($package.PackageFamilyName)/LocalCache/Local/$folder"
$plain = Join-Path $env:LOCALAPPDATA $folder
$data = @($private, $plain) | Where-Object { Test-Path (Join-Path $_ 'deepwork.db') } | Select-Object -First 1
if (-not $data) { throw 'no database in either place' }
Write-Host "ok: the data is in $data"
if ($data -ne $private) { throw 'the data is not in the private place' }
Close-App

$db = Join-Path $data 'deepwork.db'
# The app was cut off, so nearly everything it wrote is still in the file next to the database.
if ((Get-Item "$db-wal").Length -lt 100KB) { throw 'nothing to lose: the update would prove nothing' }
function Get-DataHashes { (Get-FileHash $db, "$db-wal").Hash -join ' ' }
$before = Get-DataHashes
# WebView2 outlives a stopped app for a moment, and Windows would refuse the update.
Add-AppxPackage -Path $second -ForceApplicationShutdown
$package = Get-AppxPackage -Name $name
if ($package.Version -ne '1.1.1.0') { throw "updated version: $($package.Version)" }
if ((Get-DataHashes) -ne $before) { throw 'the update changed the data' }
Write-Host 'ok: an update keeps the data'
# Late enough for the reminder to shut down (17:30).
$env:BOLLINGEN_FAKE_NOW = [DateTimeOffset]::new((Get-Date).Date.AddHours(20)).ToUnixTimeMilliseconds()
Open-App
Save-Screen 'msix-updated'
if (Test-Path (Join-Path $data 'bollingen.log')) { throw 'the app logged an error' }
Write-Host 'ok: the updated app opens it'
Wait-Until 'its notification' { Test-Toast 'Time to shut down' } 30
Close-App

Remove-AppxPackage -Package $package.PackageFullName
Wait-Until 'uninstalled' { -not (Get-AppxPackage $name) }
# Not a pass or a fail: what people have to be told before they uninstall.
Start-Sleep 5
Write-Host "after uninstalling, the data is still there: $(Test-Path $db)"
