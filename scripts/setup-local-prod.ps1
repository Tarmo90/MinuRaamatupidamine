param(
  [string]$ProjectDir = "D:\programmid\MinuRaamatupidamine"
)

$ErrorActionPreference = "Stop"
Set-Location $ProjectDir

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Loodud .env failist .env.example. MUUDA kohustuslikud väärtused (eriti SESSION_SECRET)!"
} else {
  Write-Host ".env on olemas — kontrolli väärtused (SESSION_SECRET, NODE_ENV, TRUST_PROXY, HTTPS)."
}

New-Item -ItemType Directory -Path "logs" -Force | Out-Null
New-Item -ItemType Directory -Path "data" -Force | Out-Null
New-Item -ItemType Directory -Path "uploads" -Force | Out-Null
New-Item -ItemType Directory -Path "backups" -Force | Out-Null

node --check src/server.js
Write-Host "Kontrolli: node src/smoke-test.js (testib ajutise DB koopiaga)"
Write-Host "Järgmisena: vaheta admini parool /account, paigalda NSSM teenus, käivita Caddy, lisa hosts kirje raamat.local."
