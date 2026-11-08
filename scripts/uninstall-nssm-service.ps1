param(
  [string]$NssmExe = "C:\tools\nssm\nssm.exe",
  [string]$ServiceName = "MinuRaamatupidamine"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $NssmExe)) { throw "NSSM-i ei leitud: $NssmExe" }

& $NssmExe stop $ServiceName 2>$null
& $NssmExe remove $ServiceName confirm
Write-Host "Teenus eemaldatud: $ServiceName"
