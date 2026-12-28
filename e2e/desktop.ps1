# A person at a Windows desktop, for e2e/desktop.mjs: a real mouse and keyboard, and another app
# (a small text window) to work in. Reads one command a line, answers each with a line of JSON.
# For a throwaway machine: it takes over the mouse.
param([Parameter(Mandatory)][string]$Typed)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This takes over the mouse and the keyboard: CI only.' }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @'
using System; using System.Drawing; using System.IO; using System.Runtime.InteropServices;
using System.Text; using System.Threading; using System.Windows.Forms;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref P p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  public static void Mouse(uint flags, int x, int y) {
    var s = Screen.PrimaryScreen.Bounds;
    mouse_event(flags, (x * 65536 + s.Width / 2) / s.Width, (y * 65536 + s.Height / 2) / s.Height, 0, UIntPtr.Zero);
  }
  public static string Front() { var s = new StringBuilder(200); GetWindowText(GetForegroundWindow(), s, 200); return s.ToString(); }
  public static bool Close(string title) {
    var h = FindWindow(null, title);
    return h != IntPtr.Zero && PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
  }
  public static string Window(string title) {
    var h = FindWindow(null, title); R o, c; var p = new P();
    if (h == IntPtr.Zero) return "null";
    GetWindowRect(h, out o); GetClientRect(h, out c); ClientToScreen(h, ref p);
    return string.Format("{{\"x\":{0},\"y\":{1},\"w\":{2},\"h\":{3},\"outerX\":{4},\"outerY\":{5},\"visible\":{6},\"style\":{7},\"exStyle\":{8}}}",
      p.X, p.Y, c.Rt, c.B, o.L, o.T, IsWindowVisible(h) ? "true" : "false", GetWindowLong(h, -16), GetWindowLong(h, -20));
  }
  public static void Editor(string path) {
    var t = new Thread(() => {
      var f = new Form { Text = "Another app", StartPosition = FormStartPosition.Manual, Bounds = new Rectangle(40, 40, 420, 260) };
      var box = new TextBox { Multiline = true, Dock = DockStyle.Fill };
      box.TextChanged += (s, e) => File.WriteAllText(path, box.Text);
      f.Controls.Add(box); Application.Run(f);
    });
    t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
  }
}
'@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $c = $line | ConvertFrom-Json
  $out = 'null'
  try { switch ($c.do) {
    'clear' { (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep -Seconds 1 }
    'editor' { [Desk]::Editor($Typed) }
    'move' { [Desk]::Mouse(0x8001, $c.x, $c.y) }
    'down' { [Desk]::Mouse(0x2, 0, 0) }
    'up' { [Desk]::Mouse(0x4, 0, 0) }
    'type' { [System.Windows.Forms.SendKeys]::SendWait($c.text) }
    'front' { $out = ConvertTo-Json ([Desk]::Front()) }
    'close' { $out = ConvertTo-Json ([Desk]::Close($c.title)) }
    'window' { $out = [Desk]::Window($c.title) }
    'area' { $a = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; $out = "{`"x`":$($a.X),`"y`":$($a.Y),`"w`":$($a.Width),`"h`":$($a.Height)}" }
    'shot' {
      $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
      $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
      $i.Save($c.path)
    }
  } } catch { $out = ConvertTo-Json @{ error = "$_" } }
  [Console]::Out.WriteLine($out); [Console]::Out.Flush()
}
