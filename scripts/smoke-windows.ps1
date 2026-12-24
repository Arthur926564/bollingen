# Installs the built Windows installer as a user would, opens the app, and uninstalls it.
# For a throwaway machine (.github/workflows/previews.yml): it refuses to run anywhere else.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This installs and removes Bollingen: CI only.' }

# What the installer would put there if it were missing.
$webview = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
Write-Host "WebView2: $((Get-ItemProperty $webview -ErrorAction SilentlyContinue).pv)"

$setup = @(Get-ChildItem target/release/bundle/nsis/*-setup.exe)
if ($setup.Count -ne 1) { throw "expected one installer, found $($setup.Count)" }
$installed = Join-Path $env:LOCALAPPDATA 'Bollingen'
$exe = Join-Path $installed 'bollingen.exe'
$data = Join-Path $env:RUNNER_TEMP 'smoke-data'
$env:BOLLINGEN_DATA_DIR = $data
# Where a user's data would be: the only place an uninstaller could remove it from.
$home_data = Join-Path $env:LOCALAPPDATA 'io.github.arthur926564.bollingen'
. $PSScriptRoot/smoke-common.ps1

trap {
  Save-Screen 'windows-failed'
  Get-Content (Join-Path $data 'bollingen.log') -ErrorAction SilentlyContinue
  break
}
$p = Start-Process $setup[0].FullName -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "the installer ended with $($p.ExitCode)" }
if (-not (Test-Path $exe)) { throw "not installed: $exe" }

# Without WebView2 it says so and stops there. An empty folder in this variable hides the real one.
$nothing = New-Item -ItemType Directory -Force (Join-Path $env:RUNNER_TEMP 'no-webview')
$env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER = $nothing.FullName
$app = Start-Process $exe -PassThru
Wait-Until 'its message without WebView2' { [Win.User]::IsWindowVisible([Win.User]::FindWindow('#32770', 'Bollingen')) }
Start-Sleep 2
Save-Screen 'windows-no-webview'
if (Test-Path (Join-Path $data 'deepwork.db')) { throw 'it went on without WebView2' }
# What its No button sends: WM_COMMAND with IDNO.
[Win.User]::PostMessage([Win.User]::FindWindow('#32770', 'Bollingen'), 0x111, [IntPtr]7, [IntPtr]::Zero) | Out-Null
Wait-Until 'after No, the app ends by itself' { $app.HasExited }
if ($app.ExitCode -ne 0) { throw "it ended with $($app.ExitCode)" }
if (Test-Path (Join-Path $data 'deepwork.db')) { throw 'after No, it went on without WebView2' }
Remove-Item Env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER

$app = Start-Process $exe -PassThru
Wait-Until 'its database' { Test-Path (Join-Path $data 'deepwork.db') }
Wait-Until 'its window' { Test-Window }
Start-Sleep 10
Save-Screen 'windows-open'
if ($app.HasExited) { throw "the app ended by itself with $($app.ExitCode)" }

# A second launch hands over to the first and ends.
$second = Start-Process $exe -ArgumentList '--show' -PassThru
if (-not $second.WaitForExit(20000)) { throw 'the second launch did not end' }
if ($app.HasExited) { throw 'the second launch ended the first' }
Write-Host 'ok: a second launch hands over'

$log = Join-Path $data 'bollingen.log'
if (Test-Path $log) { throw 'the app logged an error' }

Stop-Process $app -Force
Wait-Until 'the app ended' { $app.HasExited }
New-Item -ItemType Directory -Force $home_data | Out-Null
Set-Content (Join-Path $home_data 'deepwork.db') 'kept?'
# Without _?= the uninstaller copies itself elsewhere and returns at once.
Start-Process (Join-Path $installed 'uninstall.exe') -ArgumentList '/S', "_?=$installed" -Wait
Wait-Until 'uninstalled' { -not (Test-Path $exe) }
if (-not (Test-Path (Join-Path $home_data 'deepwork.db'))) { throw 'uninstalling removed the data' }
