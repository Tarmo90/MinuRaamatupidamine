param(
  [string]$NssmExe = "C:\tools\nssm\nssm.exe",
  [string]$ServiceName = "MinuRaamatupidamine",
  [string]$ProjectDir = "D:\programmid\MinuRaamatupidamine",
  [string]$NodeExe = "",
  [int]$Port = 3000
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $NssmExe)) { throw "NSSM-i ei leitud: $NssmExe. Laadi NSSM ja sea -NssmExe tee." }
if (-not $NodeExe) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) { throw "Node.exe ei leitud PATH-ist. Sea -NodeExe." }
  $NodeExe = $cmd.Source
}
if (-not (Test-Path (Join-Path $ProjectDir "src\server.js"))) { throw "src\server.js ei leitud: $ProjectDir" }

$logs = Join-Path $ProjectDir "logs"
New-Item -ItemType Directory -Path $logs -Force | Out-Null

# Eemalda olemasolev samanimeline teenus (kui on)
$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Peatan/eemaldan olemasoleva teenuse $ServiceName..."
  & $NssmExe stop $ServiceName 2>$null
  & $NssmExe remove $ServiceName confirm
}

& $NssmExe install $ServiceName $NodeExe "src/server.js"
& $NssmExe set $ServiceName AppDirectory $ProjectDir
& $NssmExe set $ServiceName DisplayName "MinuRaamatupidamine"
& $NssmExe set $ServiceName Description "MinuRaamatupidamine Node/Express (kohalik raamatupidamise MVP)"
& $NssmExe set $ServiceName Start SERVICE_AUTO_START
& $NssmExe set $ServiceName AppStdout (Join-Path $logs "service-stdout.log")
& $NssmExe set $ServiceName AppStderr (Join-Path $logs "service-stderr.log")
& $NssmExe set $ServiceName AppRotateFiles 1
& $NssmExe set $ServiceName AppRotateOnline 1
& $NssmExe set $ServiceName AppRotateSeconds 86400
& $NssmExe set $ServiceName AppRotateBytes 10485760

# Keskkonnamuutujad (rakendus laeb ka .env dotenv kaudu; vajadusel dubleeri kriitilised siin)
# & $NssmExe set $ServiceName AppEnvironmentExtra "NODE_ENV=production`0TRUST_PROXY=1`0HTTPS=1`0PORT=$Port"

& $NssmExe start $ServiceName
Write-Host "Teenus paigaldatud: $ServiceName"
Write-Host "Kontrolli: http://127.0.0.1:$Port/health ja https://raamat.local (pärast Caddy käivitust/hosts)."
Write-Host "NB! Veendu, et .env on seadistatud (SESSION_SECRET, NODE_ENV, TRUST_PROXY, HTTPS) ja /account parool vahetatud."
