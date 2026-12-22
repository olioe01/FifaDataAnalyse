# FC Naplo figyelo. Csak a kepernyot nezi, amig az FC 27 van elol; a jatek folyamatahoz es fajljaihoz nem nyul.
# A felismeres helyben fut (Windows OCR). Csak a meccs vegi kepernyok kerulnek a helyi szerverhez.
param([string]$Url = 'http://127.0.0.1:8027', [string]$ProcessName = 'FC27', [string]$TestImage = '', [switch]$TestCapture)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::Expect100Continue = $false
Add-Type -AssemblyName System.Drawing, System.Windows.Forms, System.Runtime.WindowsRuntime
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][Win]::SetProcessDPIAware()
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'

[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(15000); $t.Result }
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $ocr) { throw 'Nincs telepitett Windows OCR nyelv.' }

function Shrink([Drawing.Bitmap]$b, [int]$w, [int]$h) {
  $o = New-Object Drawing.Bitmap $w, $h
  $g = [Drawing.Graphics]::FromImage($o); $g.InterpolationMode = 'HighQualityBilinear'
  $g.DrawImage($b, 0, 0, $w, $h); $g.Dispose(); $o
}
function Get-Screen([IntPtr]$window) {
  $r = [Windows.Forms.Screen]::FromHandle($window).Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height
  $g = [Drawing.Graphics]::FromImage($b)
  try { $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size) } finally { $g.Dispose() }
  if ($b.Width -le 1920) { return $b }
  $s = Shrink $b 1920 ([int]($b.Height * 1920 / $b.Width)); $b.Dispose(); $s
}
function Test-Black([Drawing.Bitmap]$b) {
  $s = Shrink $b 16 9; $max = 0
  for ($x = 0; $x -lt 16; $x++) { for ($y = 0; $y -lt 9; $y++) { $p = $s.GetPixel($x, $y); $max = [Math]::Max($max, [Math]::Max($p.R, [Math]::Max($p.G, $p.B))) } }
  $s.Dispose(); $max -lt 4
}
function Read-Text([Drawing.Bitmap]$b) {
  $ms = New-Object IO.MemoryStream; $b.Save($ms, [Drawing.Imaging.ImageFormat]::Bmp); $ms.Position = 0
  $sb = $null
  try {
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync([IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms))) ([Windows.Graphics.Imaging.BitmapDecoder])
    $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $text = (Await ($ocr.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])).Text
  } finally { if ($sb) { $sb.Dispose() }; $ms.Dispose() }
  # ekezetek nelkul, nagybetuvel
  ($text.Normalize('FormD') -replace '\p{Mn}', '').ToUpperInvariant()
}
$strong = 'MATCH FACTS', 'MATCH STATS', 'MATCH EVENTS', 'PLAYER PERFORMANCE', 'PLAYER RATINGS', 'FULL TIME', 'MECCSADATOK', 'MECCSSTATISZTIK', 'JATEKOSERTEKEL', 'VEGEREDMENY'
$weak = 'POSSESSION', 'SHOTS', 'EXPECTED GOALS', 'PASSES', 'PASS ACCURACY', 'SHOT ACCURACY', 'DRIBBLE', 'TACKLES', 'INTERCEPTIONS', 'FOULS', 'OFFSIDES', 'CORNERS', 'FREE KICKS', 'YELLOW CARDS', 'SAVES',
  'LABDABIRTOKLAS', 'LOVESEK', 'VARHATO GOL', 'PASSZOK', 'PASSZPONTOSSAG', 'SZERELESEK', 'SZABALYTALANSAG', 'SZOGLET', 'SARGA LAP', 'VEDESEK'
function Test-MatchScreen([string]$t, [bool]$recent) {
  if ($strong | Where-Object { $t.Contains($_) }) { return $true }
  $w = @($weak | Where-Object { $t.Contains($_) }).Count
  $ratings = [regex]::Matches($t, '\b(10|[3-9])[.,]\d\b').Count   # ertekeleslista
  $w -ge 3 -or $ratings -ge 8 -or ($recent -and ($w -ge 1 -or $ratings -ge 4))
}
function Test-Same([string]$a, [string]$b) {
  $x = New-Object 'Collections.Generic.HashSet[string]' (,[string[]]($a -split '\s+')); $y = New-Object 'Collections.Generic.HashSet[string]' (,[string[]]($b -split '\s+'))
  $u = $x.Count + $y.Count; $x.IntersectWith($y); $x.Count / [Math]::Max(1, $u - $x.Count) -gt 0.93
}
function Send([string]$path, $body) {
  Invoke-RestMethod "$Url$path" -Method Post -ContentType 'application/json' -Body (ConvertTo-Json $body -Compress) -TimeoutSec 10
}
function ConvertTo-Jpeg([Drawing.Bitmap]$b) {
  $enc = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
  $ps = New-Object Drawing.Imaging.EncoderParameters 1
  $ps.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]92)
  $ms = New-Object IO.MemoryStream; $b.Save($ms, $enc, $ps); $r = [Convert]::ToBase64String($ms.ToArray()); $ms.Dispose(); $r
}

if ($TestCapture) { $b = Get-Screen ([Win]::GetForegroundWindow()); "$($b.Width)x$($b.Height) fekete=$(Test-Black $b)"; $b.Dispose(); return }
if ($TestImage) {
  $b = New-Object Drawing.Bitmap $TestImage; $sw = [Diagnostics.Stopwatch]::StartNew(); $t = Read-Text $b
  "talalat=$(Test-MatchScreen $t $false) ms=$($sw.ElapsedMilliseconds) fekete=$(Test-Black $b)"; $t
  if ($Url -ne 'http://127.0.0.1:8027') { Send '/api/captures' @{ image = (ConvertTo-Jpeg $b) } | ConvertTo-Json -Compress }
  $b.Dispose(); return
}

$mutex = New-Object Threading.Mutex $false, 'Local\FCNaploWatcher'
if (-not $mutex.WaitOne(0)) { return }
$saved = New-Object Collections.ArrayList; $lastHit = [DateTime]::MinValue; $beat = [DateTime]::MinValue; $state = ''; $fails = 0; $black = 0
while ($true) {
  $wait = 3000; $new = 'idle'
  try {
    $h = [Win]::GetForegroundWindow(); $id = [uint32]0; [void][Win]::GetWindowThreadProcessId($h, [ref]$id)
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -eq $ProcessName) {
      $new = 'watching'; $b = Get-Screen $h
      try {
        if (Test-Black $b) { $black++; if ($black -ge 10) { $new = 'black' } }   # rovid elsotetules meg nem hiba
        else {
          $black = 0; $recent = ((Get-Date) - $lastHit).TotalSeconds -lt 45; $t = Read-Text $b
          if (((Get-Date) - $lastHit).TotalSeconds -gt 180) { $saved.Clear() }
          if (Test-MatchScreen $t $recent) {
            $lastHit = Get-Date; $wait = 1000
            if (-not ($saved | Where-Object { Test-Same $_ $t })) { [void](Send '/api/captures' @{ image = (ConvertTo-Jpeg $b) }); [void]$saved.Add($t) }
          } elseif ($recent) { $wait = 1000 }
        }
      } finally { $b.Dispose() }
    }
  } catch { $new = 'error' }
  if ($new -ne $state -or ((Get-Date) - $beat).TotalSeconds -gt 10) {
    try { [void](Send '/api/watch' @{ state = $new }); $fails = 0; $state = $new } catch { $fails++ }
    $beat = Get-Date
    if ($fails -ge 6) { return }   # a szerver leallt, a figyelo is kilep
  }
  Start-Sleep -Milliseconds $wait
}
