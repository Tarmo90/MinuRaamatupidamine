param(
  [Parameter(Mandatory=$true)][string]$BackupSqlitePath,
  [string]$ProjectDir = "D:\programmid\MinuRaamatupidamine",
  [string]$DbPath = ""
)

$ErrorActionPreference = "Stop"
if (-not $DbPath) { $DbPath = Join-Path $ProjectDir "data\minuraamatupidamine.sqlite" }
if (-not (Test-Path $BackupSqlitePath)) { throw "Varukoopia faili ei leitud: $BackupSqlitePath" }

Write-Host "TAASTE: see asendab olemasoleva DB faili."
Write-Host "1) PEATA Node/rakenduse protsess enne taastamist."
Write-Host "2) Testi taastamist eraldi keskkonnas enne päriskasutust."
$confirm = Read-Host "Kas jätkan? (kirjuta YES)"
if ($confirm -ne "YES") { throw "Katkestatud." }

$dbDir = Split-Path -Parent $DbPath
New-Item -ItemType Directory -Path $dbDir -Force | Out-Null

if (Test-Path $DbPath) {
  $pre = "$DbPath.pre-restore.$((Get-Date).ToString('yyyyMMdd-HHmmss')).bak"
  Copy-Item -Path $DbPath -Destination $pre -Force
  Write-Host "Eelmine DB salvestatud: $pre"
}

Copy-Item -Path $BackupSqlitePath -Destination $DbPath -Force
Write-Host "DB taastatud: $DbPath"
Write-Host "Käivita rakendus ja kontrolli /login, arved, žurnaal, aruanded."
