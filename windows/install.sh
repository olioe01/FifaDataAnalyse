#!/usr/bin/env bash
# A Windows-oldali fájlokat a %LOCALAPPDATA%\FCNaplo mappába másolja, és asztali ikont készít.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; project="$(dirname "$here")"
if [[ "$project" == *" "* ]]; then echo "A projekt útvonalában nem lehet szóköz: $project" >&2; exit 1; fi
win="$(powershell.exe -NoProfile -Command '$env:LOCALAPPDATA' | tr -d '\r')\\FCNaplo"
dest="$(wslpath "$win")"
mkdir -p "$dest"
cp "$here/start.ps1" "$here/watcher.ps1" "$here/fc.ico" "$dest/"
cat > "$dest/shortcut.ps1" <<PS
\$dir = Split-Path \$MyInvocation.MyCommand.Path
\$s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\FC Naplo.lnk')
\$s.TargetPath = "\$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
\$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \`"\$dir\\start.ps1\`" -Distro \`"$WSL_DISTRO_NAME\`" -Project \`"$project\`""
\$s.WorkingDirectory = \$dir
\$s.IconLocation = "\$dir\\fc.ico"
\$s.WindowStyle = 7
\$s.Save()
PS
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$win\\shortcut.ps1"
rm "$dest/shortcut.ps1"
echo "Kész: FC Naplo ikon az asztalon"
