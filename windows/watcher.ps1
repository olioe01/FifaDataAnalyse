# FC Naplo figyelo. Csak a kepernyot nezi, amig az FC 27 van elol; a jatek folyamatahoz es fajljaihoz nem nyul.
# A felismeres helyben fut (Windows OCR). Csak a meccs vegi kepernyok kerulnek a helyi szerverhez.
param([string]$Url = 'http://127.0.0.1:8027', [string]$ProcessName = 'FC27', [string]$TestImage = '', [switch]$TestCapture, [switch]$SelfTest)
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
# A valodi FC 27 kepernyok OCR-szovege alapjan (a nagy eredmenyszamokat az OCR nem latja, ezert azokra nem epit).
$tabs = 'SUMMARY', 'POSSESSION', 'SHOOTING', 'PASSING', 'DEFENDING', 'GOALKEEPING', 'EVENTS'
$labels = 'BALL RECOVERY', 'EXPECTED GOALS', 'TACKLES WON', 'INTERCEPTIONS', 'FOULS COMMITTED', 'OFFSIDES', 'FREE KICKS', 'PENALTY KICKS', 'YELLOW CARDS', 'SHOT ACCURACY', 'PASS ACCURACY',
  'LABDABIRTOKLAS', 'VARHATO GOL', 'PASSZPONTOSSAG', 'SZERELESEK', 'SZABALYTALANSAG', 'SZOGLET', 'SARGA LAP'
function Get-Clock([string]$t) { if ($t -match '\b(\d{2,3}):[0-5]\d\b') { [int]$Matches[1] } else { -1 } }
function Get-Time([string]$t) { if ($t -match '\b(\d{2,3}):([0-5]\d)\b') { 60 * [int]$Matches[1] + [int]$Matches[2] } else { -1 } }
# Meccs kozbeni szunet utan a statisztika csak akkor vegleges, ha a jatekora mar tovabbment (peldaul hosszabbitas elott 90:00-nal nem).
function Test-Partial([int]$time, [int]$pausedAt) { $time -lt 5400 -or $time -le $pausedAt }
function Get-Kind([string]$t) {
  $t = $t -replace '-', ' '
  if ($t -match 'HALF TIME|TEAM MANAGEMENT|\bRESUME\b') { return 'pause' }
  if ($t -match 'MATCH RESULTS') { if ($t -match '\bHOME\b' -and $t -match '\bAWAY\b') { return 'results' } else { return '' } }   # animacio kozben meg hianyos
  if ($t -match 'GAME SETTINGS|CPU SLIDERS|USER SLIDERS') { return '' }   # a csuszkak nevei a statisztikakera hasonlitanak
  if ($t -match 'QUIT MATCH|PERFORMANCE HIGHLIGHTER') { return 'menu' }
  if ($t -match 'PLAYER PERFORMANCE|MATCH FACTS') { return 'stats' }
  if (@($tabs | Where-Object { $t.Contains($_) }).Count -ge 4 -or @($labels | Where-Object { $t.Contains($_) }).Count -ge 4) { return 'stats' }
  ''
}
# Melyik statisztika-oldal ez: 'skip' = nem kell, '' = tobb kulonbozo kepe is lehet (Events, ertekelesek), mas = eleg belole egy.
function Get-Page([string]$t) {
  if ($t -match 'LOADING|STATS\.\.\.') { return 'skip' }
  if ($t -match 'PLAYER PERFORMANCE') { if ($t -match 'TOTAL RATING') { return '' } else { return 'skip' } }
  if ($t -match 'THREAT') { return 'skip' }
  if ($t -match 'BALL RECOVERY') { return 'summary' }
  if ($t -match 'RED CARDS') { return 'cards' }
  if ($t -match 'OVERALL (SHOOTING|PASSING|DEFENDING)') { return $Matches[1] }
  if ($t -match 'PASS TYPE|SHOT TYPE|INSIDE THE BOX|INTERCEPT|EVENTS\s*$') { return 'skip' }
  ''
}
# Lefujas utani eredmenycsik (golszerzok, percek): magaban nem biztos jel, ezert csak a legjobbat jegyezzuk meg.
function Get-StripScore([string]$t) {
  $n = 2 * [regex]::Matches($t, "\d{1,3}\s?'").Count
  if ($t -match 'FULL.TIME|\bPENS\b|AFTER EXTRA TIME') { $n += 5 }
  if ($t -match 'LALIGA|PREMIER LEAGUE|BUNDESLIGA|SERIE A|LIGUE 1') { $n += 1 }
  $n
}
function Test-Same([string]$a, [string]$b) {
  $a, $b = $a, $b | ForEach-Object { $seen = @{}; ($_ -split '\s+' | ForEach-Object { $seen[$_]++; "$_#$($seen[$_])" }) -join ' ' }   # az ismetlodo nev is szamit: ket gol, ket sor
  $x = New-Object 'Collections.Generic.HashSet[string]' (,[string[]]($a -split '\s+')); $y = New-Object 'Collections.Generic.HashSet[string]' (,[string[]]($b -split '\s+'))
  $u = $x.Count + $y.Count; $x.IntersectWith($y); $x.Count / [Math]::Max(1, $u - $x.Count) -gt 0.9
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
if ($TestImage) {   # egy kep vagy egy mappa kepei: mit lat rajtuk a figyelo
  Get-ChildItem $TestImage | Sort-Object Name | ForEach-Object {
    $o = New-Object Drawing.Bitmap $_.FullName; $b = Shrink $o ([Math]::Min(1920, $o.Width)) ([int]($o.Height * [Math]::Min(1920, $o.Width) / $o.Width)); $o.Dispose()
    $t = Read-Text $b; "$($_.Name) | $(Get-Kind $t) | $(Get-Page $t) | csik=$(Get-StripScore $t) | ora=$(Get-Clock $t) | $t"; $b.Dispose()
  }
  return
}

if ($SelfTest) {
  $bad = 0
  function Check($name, $got, $want) { if ($got -ne $want) { $script:bad++; "HIBA $name : '$got' (vart: '$want')" } }
  Check 'eredmeny' (Get-Kind 'MATCH RESULTS CLASSIC MATCH HOME AWAY PLAYER 1 ADVANCE SEMI PRO A1 HOLD') 'results'
  Check 'hianyos eredmeny' (Get-Kind 'ADVANCE MATCH RESULTS CLASSIC MATCH HOLD') ''
  Check 'zaro menu' (Get-Kind 'CLASSIC MATCH QUIT MATCH RESTART OPTIONS MATCH FACTS PERFORMANCE HIGHLIGHTER SELECT 90:00 REAL MADRID') 'menu'
  Check 'szunet menu' (Get-Kind 'CLASSIC MATCH RESUME MATCH QUIT MATCH MATCH FACTS PERFORMANCE 47:09') 'pause'
  Check 'hosszabbitas elotti menu' (Get-Kind 'O SELECT CLASSIC MATCH MATCH TEAM MANAGEMENT MATCH FACTS PERFORMANCE HIGHLIGHTER SETTINGS RESTART OPTIONS O RESUME 90:00 ENGLAND') 'pause'
  Check 'ido' (Get-Time 'SPURS 121:46 PASSING') 7306
  Check 'hosszabbitas elott' (Test-Partial 5400 5400) $true
  Check 'hosszabbitas utan' (Test-Partial 7306 5400) $false
  Check 'rendes vege' (Test-Partial 5530 -1) $false
  Check 'felido' (Test-Partial 2829 -1) $true
  Check 'ertekelesek' (Get-Kind 'PLAYER PERFORMANCE MANCHESTER CITY SUMMARY E. HAALAND 8.6 P. FODEN 9.7') 'stats'
  Check 'match facts' (Get-Kind 'SPURS 47:09 PASSING SUMMARY PESSESSION SHOOTING DEFENDING EVENTS TOTAL PASSES') 'stats'
  Check 'jatek kozben' (Get-Kind 'RMA 2 BAY 1 82:25 19 DAVIES GNABRY KARL SUBSTITUTION LIVE MBAPPE 10') ''
  Check 'fomenu' (Get-Kind 'HOME CLASSIC MATCH RUSH HOUSE RULES UPGRADE QUICK MATCHES SELECT BACK PLAY') ''
  Check 'beallitasok' (Get-Kind 'GAME SETTINGS GAMEPLAY CPU SLIDERS MATCH SHOOTING PASSING INJURIES GOALKEEPING DEFENDING') ''
  Check 'ujrakezdes menu' (Get-Kind 'CLASSIC MATCH RESTART MATCH 90:00 MATCH FACTS PERFORMANCE HIGHLIGHTER') 'menu'
  Check 'summary oldal' (Get-Page '93:20 SUMMARY EVENTS BALL RECOVERY TIME (SECONDS) RED') 'summary'
  Check 'betoltes' (Get-Page '93:20 SUMMARY EVENTS LOADING MATCH STATS...') 'skip'
  Check 'events oldal' (Get-Page "93:20 SUMMARY EVENTS 29' 30' N. KEITA E. CANTONA") ''
  Check 'ertekeles oldal' (Get-Page 'PLAYER PERFORMANCE SUMMARY TOTAL RATING: 5.3') ''
  Check 'ertekeles mas ful' (Get-Page 'PLAYER PERFORMANCE SUMMARY SHOOTING RATING: 5.6') 'skip'
  Check 'ora' (Get-Clock 'SPURS 47:09 PASSING') 47
  Check 'nincs ora' (Get-Clock 'PLAYER PERFORMANCE 9.7') -1
  Check 'csik' (Get-StripScore "LIVE 90:00 FULL-TIME 75' RMA 53' BAY (P) 31'") 11
  Check 'nem csik' (Get-StripScore 'USE SET PIECE TACTICS') 0
  Check 'azonos' (Test-Same 'A B C D E F G H I J' 'A B C D E F G H I J') $true
  Check 'masik ful' (Test-Same 'A B C D E F G H I J' 'A B C D E F X Y Z W') $false
  Check 'ismetlodo nev' (Test-Same 'A B C D E F G SAIBARI' 'A B C D E F G SAIBARI SAIBARI') $false
  if ($bad) { "$bad hiba"; exit 1 }; 'Figyelo onellenorzes: rendben'; return
}

$mutex = New-Object Threading.Mutex $false, 'Local\FCNaploWatcher'
if (-not $mutex.WaitOne(0)) { return }
$state = ''; $beat = [DateTime]::MinValue; $fails = 0; $black = 0
$saved = New-Object Collections.ArrayList   # az aktualis meccsnel mar elmentett kepernyok szovege
$once = @{}; $settle = ''; $lastHit = [DateTime]::MinValue
$partial = $false                           # meccs kozben megnyitott statisztika: nem vegleges, nem mentjuk
$pausedAt = -1; $pauseSeen = [DateTime]::MinValue; $lastTime = -1   # jatekora (mp) az utolso szunetben, illetve az utolso mentett statisztikan
$total = 0                                  # a szerver egy meccshez legfeljebb 60 kepet olvas ki
$strip = $null; $stripScore = 0; $stripAt = [DateTime]::MinValue
function Save([string]$jpeg) { [void](Send '/api/captures' @{ image = $jpeg }); $script:lastHit = Get-Date; $script:total++ }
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
          $black = 0; $t = Read-Text $b; $kind = Get-Kind $t; $time = Get-Time $t; $now = Get-Date
          if (($now - $lastHit).TotalSeconds -gt 300) { $saved.Clear(); $once.Clear(); $total = 0; $lastTime = -1 }
          if ($time -ge 0 -and $time -lt $pausedAt - 60) { $pausedAt = -1 }   # uj meccs
          if ($kind -eq 'pause') { $partial = $true; $pauseSeen = $now; $pausedAt = $time }
          elseif ($kind -eq 'results' -or $kind -eq 'menu') { $partial = $false; $pausedAt = -1 }
          elseif ($time -ge 0) {
            if ($kind -eq 'stats' -and $pausedAt -lt 0 -and ($now - $pauseSeen).TotalSeconds -lt 15) { $pausedAt = $time }   # a szunetmenu orajat nem mindig latja az OCR
            $partial = Test-Partial $time $pausedAt
          }
          # tovabbment az ora a mentett statisztika ota: volt hosszabbitas, mindent ujra el kell menteni
          if ($kind -eq 'stats' -and -not $partial -and $time -ge 0) { if ($lastTime -ge 0 -and $time -gt $lastTime + 60) { $saved.Clear(); $once.Clear() }; $lastTime = $time }
          if (-not $kind) {
            $sc = Get-StripScore $t
            if (($now - $stripAt).TotalSeconds -gt 90) { $stripScore = 0; $strip = $null }
            if ($sc -gt 0 -and $sc -ge $stripScore) { $strip = ConvertTo-Jpeg $b; $stripScore = $sc; $stripAt = $now }
          } elseif ($kind -ne 'pause' -and -not $partial) {
            $wait = 1000
            # az eredmenycsik mindig a tobbi zaro kepernyo elott jon; utana mar csak felreolvasott menu lehet
            if ($strip) { if (($now - $stripAt).TotalSeconds -le 90 -and -not $once.Count -and -not $saved.Count) { Save $strip }; $strip = $null; $stripScore = 0 }
            if ($kind -eq 'stats') {
              $page = Get-Page $t; $perf = $t.Contains('PLAYER PERFORMANCE')
              $n = @($saved | Where-Object { $_.Contains('PLAYER PERFORMANCE') -eq $perf }).Count   # a ket kepernyofajta kulon keretbol
              if (-not $perf -and -not $page) { $wait = 200 }   # Events: gorgetes kozben surubben nez, hogy egy sor se maradjon ki
              if ($page -eq 'skip' -or ($page -and $once[$page]) -or $total -ge 57 -or $n -ge $(if ($perf) { 38 } else { 32 })) { }
              elseif ($page -and -not ($settle -and (Test-Same $settle $t))) { $settle = $t }   # egyszer mentjuk: varjuk meg, amig teljesen betoltott
              elseif (-not ($saved | Where-Object { Test-Same $_ $t })) { Save (ConvertTo-Jpeg $b); [void]$saved.Add($t); if ($page) { $once[$page] = $true } }
            } elseif (-not $once[$kind]) { Save (ConvertTo-Jpeg $b); $once[$kind] = $true }
            $lastHit = $now
          }
          if (($now - $lastHit).TotalSeconds -lt 45 -or $stripScore -ge 5) { $wait = [Math]::Min($wait, 1000) }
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
