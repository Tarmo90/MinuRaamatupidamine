param(
  [string]$ProjectDir = "D:\programmid\MinuRaamatupidamine",
  [string]$DbPath = "",
  [string]$BackupRoot = "D:\programmid\MinuRaamatupidamine\backups",
  [switch]$IncludeUploads
)

$ErrorActionPreference = "Stop"
if (-not $DbPath) { $DbPath = Join-Path $ProjectDir "data\minuraamatupidamine.sqlite" }
if (-not (Test-Path $DbPath)) { throw "DB faili ei leitud: $DbPath" }

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$destDir = Join-Path $BackupRoot $stamp
New-Item -ItemType Directory -Path $destDir -Force | Out-Null

# HOIATUS: sql.js võib hoida muudatusi mälus. Usaldusväärse koopia jaoks peata Node rakendus enne varundust.
Copy-Item -Path $DbPath -Destination (Join-Path $destDir "minuraamatupidamine.sqlite") -Force

if ($IncludeUploads) {
  $uploads = Join-Path $ProjectDir "uploads"
  if (Test-Path $uploads) {
    Copy-Item -Path $uploads -Destination (Join-Path $destDir "uploads") -Recurse -Force
  }
}

# Lihtne säilituspoliitika (näide): hoia viimased 30 varundust
Get-ChildItem -Path $BackupRoot -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  Select-Object -Skip 30 |
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Varukoopia tehtud: $destDir"
Write-Host "NB! Parima tulemuse jaoks peata rakendus enne varundust (sql.js/mälu)."
