# Volumen+ PC - lanzador (lo usa el acceso directo del Escritorio).
# 1) Revisa si este PC tiene Dolby y lo deja anotado para la app (estado-pc.js).
# 2) Abre la app en una ventana propia de Google Chrome (si no hay Chrome, usa Edge).
$ErrorActionPreference = 'SilentlyContinue'
$dir = $PSScriptRoot
$app = Get-AppxPackage -Name '*Dolby*' | Select-Object -First 1
$svc = Get-Service | Where-Object { $_.Name -match 'dolby|dax' -or $_.DisplayName -match 'dolby' } | Select-Object -First 1
$salidas = @()
Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render' | ForEach-Object {
  if ((Get-ItemProperty $_.PSPath).DeviceState -eq 1) {
    $pr = Get-ItemProperty (Join-Path $_.PSPath 'Properties')
    $n = $pr.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'; $d = $pr.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6'
    if ($n) { $salidas += ("$n ($d)").Replace(' ()', '') }
  }
}
$estado = [ordered]@{
  dolby = [bool]($app -or $svc)
  dolbyApp = if ($app) { (($app.Name -replace '^DolbyLaboratories\.', '') -replace 'Dolby(\w)', 'Dolby $1') + ' ' + $app.Version } else { $null }
  dolbyServicio = if ($svc) { "$($svc.DisplayName) ($($svc.Status))" } else { $null }
  salida = ($salidas -join ', ')
  fecha = (Get-Date).ToString('s')
}
$json = $estado | ConvertTo-Json -Compress
Set-Content -LiteralPath (Join-Path $dir 'estado-pc.js') -Value "window.VP_ESTADO_PC = $json;" -Encoding UTF8

$nav = $null
$ap = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe').'(default)'
foreach ($c in @($ap, "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
  if ($c -and (Test-Path -LiteralPath $c)) { $nav = $c; break }
}
$url = ([System.Uri](Join-Path $dir 'app.html')).AbsoluteUri
if ($nav) { Start-Process -FilePath $nav -ArgumentList @("--app=`"$url`"", '--window-size=480,900') }
else { Start-Process $url }
