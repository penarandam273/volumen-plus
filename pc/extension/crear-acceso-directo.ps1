# Volumen+ PC - crea el acceso directo "Volumen+ PC" en el Escritorio (con su icono).
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$escritorio = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $escritorio 'Volumen+ PC.lnk'
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dir\iniciar-volumen.ps1`""
$s.WorkingDirectory = $dir
$s.IconLocation = "$dir\iconos\volumen.ico,0"
$s.WindowStyle = 7
$s.Description = 'Volumen+ PC: sonido turbo sin distorsion (Chrome + Dolby)'
$s.Save()
"Escritorio: $escritorio"
"Acceso directo: $lnk"
"Existe: $(Test-Path -LiteralPath $lnk)"
$v = $ws.CreateShortcut($lnk)
"Destino: $($v.TargetPath) $($v.Arguments)"
"Icono: $($v.IconLocation)  (icono existe: $(Test-Path -LiteralPath "$dir\iconos\volumen.ico"))"
