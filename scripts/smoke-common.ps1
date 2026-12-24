# What the Windows smoke tests share. Dot-sourced by them, after their check for GitHub Actions.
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
# By its title: the app has hidden helper windows too, and .NET may take one for the main one.
Add-Type -Namespace Win -Name User -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint message, IntPtr w, IntPtr l);
'@
function Test-Window { [Win.User]::IsWindowVisible([Win.User]::FindWindow([NullString]::Value, 'Bollingen')) }
