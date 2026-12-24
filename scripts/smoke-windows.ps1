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
New-Item -ItemType Directory -Force artifacts/smoke | Out-Null

function Wait-Until([string]$what, [scriptblock]$probe, [int]$seconds = 60) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $probe)) {
    if ((Get-Date) -gt $end) { throw "timed out: $what" }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "ok: $what"
}
function Save-Screen([string]$name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $image = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $graphics = [System.Drawing.Graphics]::FromImage($image)
  $graphics.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $image.Save((Join-Path (Resolve-Path artifacts/smoke) "$name.png"))
}

trap {
  Save-Screen 'windows-failed'
  Get-Content (Join-Path $data 'bollingen.log') -ErrorAction SilentlyContinue
  break
}
# By its title: the app has hidden helper windows too, and .NET may take one for the main one.
Add-Type -Namespace Win -Name User -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
'@

$p = Start-Process $setup[0].FullName -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "the installer ended with $($p.ExitCode)" }
if (-not (Test-Path $exe)) { throw "not installed: $exe" }

$app = Start-Process $exe -PassThru
Wait-Until 'its database' { Test-Path (Join-Path $data 'deepwork.db') }
Wait-Until 'its window' { [Win.User]::IsWindowVisible([Win.User]::FindWindow([NullString]::Value, 'Bollingen')) }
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
