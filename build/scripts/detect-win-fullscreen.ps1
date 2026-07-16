# Detect whether the foreground window covers the primary monitor (fullscreen heuristic).
# Exit 0 = fullscreen, 1 = not fullscreen.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Fullscreen {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
}
"@

$hwnd = [Win32Fullscreen]::GetForegroundWindow()
if ($hwnd -eq [IntPtr]::Zero) { exit 1 }

$title = New-Object System.Text.StringBuilder 256
[void][Win32Fullscreen]::GetWindowText($hwnd, $title, 256)
if ($title.ToString() -match 'DancePet|Electron') { exit 1 }

$rect = New-Object Win32Fullscreen+RECT
if (-not [Win32Fullscreen]::GetWindowRect($hwnd, [ref]$rect)) { exit 1 }

$screen = [System.Windows.Forms.Screen]::PrimaryScreen
$bounds = $screen.Bounds
$work = $screen.WorkingArea

$winW = $rect.Right - $rect.Left
$winH = $rect.Bottom - $rect.Top

# Cover primary display (allow small chrome / taskbar tolerance).
$covW = $winW -ge ($bounds.Width - 8)
$covH = $winH -ge ($bounds.Height - 48)
$aligned = ($rect.Left -le $bounds.Left + 4) -and ($rect.Top -le $bounds.Top + 4)

if ($covW -and $covH -and $aligned) { exit 0 }
exit 1
