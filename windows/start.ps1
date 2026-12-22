# Elinditja a szervert (WSL) es a figyelot, majd megnyitja az oldalt.
param([string]$Distro, [string]$Project)
$url = 'http://127.0.0.1:8027'
function Test-Up { try { [void](Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2); $true } catch { $false } }
if (-not (Test-Up)) {
  # a wsl.exe az idezojeles disztribucionevet nem ismeri fel, ezert nincs idezojel (szokoz nem lehet az utvonalban)
  Start-Process wsl.exe -WindowStyle Hidden -ArgumentList "-d $Distro --cd $Project -- python3 -B server.py"
  $until = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $until -and -not (Test-Up)) { Start-Sleep -Milliseconds 500 }
}
if (Test-Up) {
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\watcher.ps1`""
  Start-Process $url
} else {
  Add-Type -AssemblyName System.Windows.Forms
  [void][Windows.Forms.MessageBox]::Show('Nem sikerult elinditani a szervert.', 'FC Naplo')
}
