$ErrorActionPreference = 'Stop'

$installDir = Join-Path $env:LOCALAPPDATA 'Mavryk\WarehouseBrowser'
$launcher = Join-Path $installDir 'Open-WarehouseBrowser.ps1'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Open-WarehouseBrowser.ps1') -Destination $launcher -Force

$protocol = 'HKCU:\Software\Classes\mavryk-warehouse'
$commandPath = Join-Path $protocol 'shell\open\command'
$powershell = Join-Path $PSHOME 'powershell.exe'
if (-not (Test-Path -LiteralPath $powershell -PathType Leaf)) {
    $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
}

New-Item -Path $protocol -Force | Out-Null
Set-Item -LiteralPath $protocol -Value 'URL:Mavryk Warehouse Browser'
New-ItemProperty -LiteralPath $protocol -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
New-Item -Path $commandPath -Force | Out-Null
$command = '"{0}" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{1}" "%1"' -f $powershell, $launcher
Set-Item -LiteralPath $commandPath -Value $command
Write-Output 'Mavryk Warehouse Browser Helper is installed for the current Windows user.'
