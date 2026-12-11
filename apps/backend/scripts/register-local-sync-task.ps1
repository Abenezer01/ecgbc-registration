<#
.SYNOPSIS
  Registers Windows Task Scheduler jobs for daily VPS -> Local sync and optional
  5-minute remote Hub command polling.

.EXAMPLE
  .\register-local-sync-task.ps1 -VpsHost 203.0.113.10 -VpsUser deploy -LocalMirrorDir "D:\ecgbc-mirror" -VpsApiUrl "https://api.registration.ecgbc.org/api/v1" -SyncApiKey "ecgbc_live_..." -EnableRemoteHubPoller
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$VpsHost,

    [Parameter(Mandatory = $true)]
    [string]$VpsUser,

    [string]$LocalMirrorDir = "C:\ecgbc-mirror",

    [string]$RemoteBackendPath = "ecgbc-registration/apps/backend",

    [int]$Port = 22,

    [string]$KeyFile = (Join-Path $env:USERPROFILE ".ssh\id_ed25519"),

    [string]$DailyTime = "02:30",

    [string]$VpsApiUrl = "",

    [string]$SyncApiKey = "",

    [switch]$EnableRemoteHubPoller
)

$scriptPath = (Resolve-Path (Join-Path $PSScriptRoot "sync-from-vps.ps1")).Path

$baseArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`" -VpsHost `"$VpsHost`" -VpsUser `"$VpsUser`" -LocalMirrorDir `"$LocalMirrorDir`" -RemoteBackendPath `"$RemoteBackendPath`" -Port $Port -KeyFile `"$KeyFile`""
if ($VpsApiUrl -and $SyncApiKey) {
    $baseArgs += " -VpsApiUrl `"$VpsApiUrl`" -SyncApiKey `"$SyncApiKey`""
}

# 1. Daily full sync at 02:30 AM
$dailyAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "$baseArgs -Mode Sync"
$dailyTrigger = New-ScheduledTaskTrigger -Daily -At $DailyTime
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 6)

Register-ScheduledTask `
    -TaskName "ECGBC-Local-Daily-Sync" `
    -Action $dailyAction `
    -Trigger $dailyTrigger `
    -Settings $settings `
    -Description "Daily VPS -> Local ECGBC database & public/ mirror sync" `
    -Force | Out-Null

Write-Host "Registered scheduled task: ECGBC-Local-Daily-Sync (Daily at $DailyTime)" -ForegroundColor Green

# 2. Optional 5-minute Hub heartbeat & remote command poller
if ($EnableRemoteHubPoller) {
    if (-not ($VpsApiUrl -and $SyncApiKey)) {
        throw "-VpsApiUrl and -SyncApiKey are required for -EnableRemoteHubPoller."
    }
    $pollAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "$baseArgs -Mode AgentPoll"
    $pollTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
    $pollSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew

    Register-ScheduledTask `
        -TaskName "ECGBC-Local-Hub-Poller" `
        -Action $pollAction `
        -Trigger $pollTrigger `
        -Settings $pollSettings `
        -Description "Sends heartbeats to ECGBC VPS Backup Hub and runs queued sync commands" `
        -Force | Out-Null

    Write-Host "Registered scheduled task: ECGBC-Local-Hub-Poller (every 5 minutes)" -ForegroundColor Green
}
