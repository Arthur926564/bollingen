# Packs the built app as an unsigned MSIX for the Microsoft Store, which signs it itself.
# Run `npx tauri build` first. packaging/windows/identity.json is what the Store account says
# (Partner Center, "View product identity"): one different character and the Store refuses it.
param(
  # The app's own version unless a test asks for another.
  [string]$AppVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version,
  [string]$Out = 'target/release/bundle/msix'
)
$ErrorActionPreference = 'Stop'

# The Store refuses a version starting with 0 and keeps the fourth part for itself. One more on
# the first part, always, so that versions keep rising when the app reaches 1.0.0.
$v = [version]$AppVersion
$version = "$($v.Major + 1).$($v.Minor).$($v.Build).0"

New-Item -ItemType Directory -Force $Out | Out-Null
$layout = Join-Path $Out "layout-$version"
if (Test-Path $layout) { throw "already there: $layout" }
New-Item -ItemType Directory "$layout/icons" | Out-Null
Copy-Item target/release/bollingen.exe $layout
Copy-Item src-tauri/icons/StoreLogo.png, src-tauri/icons/Square*Logo.png "$layout/icons"

$identity = Get-Content packaging/windows/identity.json -Raw | ConvertFrom-Json
$manifest = Get-Content packaging/windows/AppxManifest.xml -Raw
$values = @{ NAME = $identity.name; PUBLISHER = $identity.publisher; PUBLISHER_NAME = $identity.publisherName; VERSION = $version }
foreach ($key in $values.Keys) {
  $manifest = $manifest.Replace("@$key@", [Security.SecurityElement]::Escape($values[$key]))
}
if ($manifest -match '@[A-Z_]+@') { throw "not filled in: $($Matches[0])" }
Set-Content "$layout/AppxManifest.xml" $manifest -Encoding utf8

$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/10.*/x64/makeappx.exe" |
  Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $makeappx) { throw 'makeappx.exe not found: install the Windows SDK' }
$package = Join-Path $Out "Bollingen_${version}_x64.msix"
& $makeappx.FullName pack /o /d $layout /p $package | Out-Host
if ($LASTEXITCODE -ne 0) { throw "makeappx ended with $LASTEXITCODE" }
Get-Item $package
