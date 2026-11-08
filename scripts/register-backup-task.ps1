param(
  [string]$TaskName = "MinuRaamatupidamine-Backup",
  [string]$ProjectDir = "D:\programmid\MinuRaamatupidamine",
  [string]$At = "02:30",
  [switch]$IncludeUploads
)

$ErrorActionPreference = "Stop"
$script = Join-Path $ProjectDir "scripts\backup-db.ps1"
if (-not (Test-Path $script)) { throw "Puudub: $script" }

$args = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -ProjectDir `"$ProjectDir`""
if ($IncludeUploads) { $args += " -IncludeUploads" }

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $args -WorkingDirectory $ProjectDir
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel LeastPrivilege

# NB! sql.js hoiab olekut mälus — ideaaljuhul ajasta varundus ajal, mil teenus on peatatud,
# või lisa hooldusprotseduur (peata teenus -> varunda -> käivita teenus).
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Ajastatud ülesanne loodud: $TaskName kell $At"
Write-Host "NB! sql.js/mälu tõttu on usaldusväärseim varundus siis, kui rakendus on peatatud."
