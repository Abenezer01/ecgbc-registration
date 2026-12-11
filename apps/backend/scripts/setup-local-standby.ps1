<#
.SYNOPSIS
  One-shot setup script for the ECGBC Local Warm-Standby Docker instance and
  daily VPS -> Local backup & file sync on Windows.

.DESCRIPTION
  Automates the local setup steps:
    1. Checks/enables Windows Long Paths (if running as Administrator).
    2. Checks/installs rclone via winget.
    3. Verifies Docker Desktop is running (starts it if stopped and waits).
    4. Verifies SSH key + SFTP access to the VPS (saves host key on first run).
    5. Ensures C:\ecgbc-mirror directories and apps/backend/.env.local-mirror exist.
    6. Builds and starts docker-compose.local.yml.
    7. Runs sync-from-vps.ps1 (-Mode Plan then -Mode Sync).
    8. Registers daily Task Scheduler sync (+ 5-min Hub poller if SyncApiKey is set).

.EXAMPLE
  .\setup-local-standby.ps1 -VpsHost 203.0.113.10 -VpsUser deploy -SyncApiKey "ecgbc_live_..."

.EXAMPLE
  # Interactive mode (prompts for VPS Host, User, and API Key)
  .\setup-local-standby.ps1
#>
[CmdletBinding()]
param(
    [string]$VpsHost = "",
    [string]$VpsUser = "",
    [string]$VpsApiUrl = "https://api.registration.ecgbc.org/api/v1",
    [string]$SyncApiKey = "",
    [string]$LocalMirrorDir = "C:\ecgbc-mirror",
    [string]$RemoteBackendPath = "ecgbc-registration/apps/backend",
    [int]$Port = 22,
    [string]$KeyFile = (Join-Path $env:USERPROFILE ".ssh\id_ed25519"),
    [string]$DailyTime = "02:30",
    [string]$BwLimit = "",
    [switch]$SkipBuild,
    [switch]$SkipInitialSync,
    [switch]$SkipTaskScheduler,
    [switch]$SizeOnly
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$Msg) {
    Write-Host ""
    Write-Host "==> $Msg" -ForegroundColor Cyan
}

function New-RandomHex([int]$NumBytes) {
    $buf = New-Object byte[] $NumBytes
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    return ([BitConverter]::ToString($buf).Replace("-", "").ToLower())
}

$backendDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$syncScript = Join-Path $PSScriptRoot "sync-from-vps.ps1"
$taskScript = Join-Path $PSScriptRoot "register-local-sync-task.ps1"
$composeFile = Join-Path $backendDir "docker-compose.local.yml"
$envMirrorFile = Join-Path $backendDir ".env.local-mirror"

if (-not (Test-Path -LiteralPath $syncScript)) { throw "Missing script: $syncScript" }
if (-not (Test-Path -LiteralPath $taskScript)) { throw "Missing script: $taskScript" }
if (-not (Test-Path -LiteralPath $composeFile)) { throw "Missing compose file: $composeFile" }

# ---------------------------------------------------------------------------
# 1. Gather required inputs interactively if omitted
# ---------------------------------------------------------------------------
Write-Step "Collecting connection details"

if (-not $VpsHost) {
    $VpsHost = (Read-Host "Enter VPS Host / IP (e.g. 203.0.113.10)").Trim()
}
if (-not $VpsHost) { throw "VpsHost is required." }

if (-not $VpsUser) {
    $VpsUser = (Read-Host "Enter VPS SSH Username (e.g. deploy or root)").Trim()
}
if (-not $VpsUser) { throw "VpsUser is required." }

if (-not $SyncApiKey) {
    Write-Host "Tip: Create a 'backup:sync' key in VPS Admin Portal -> Settings -> API Keys." -ForegroundColor Gray
    $SyncApiKey = (Read-Host "Enter Sync API Key (leave blank to skip Hub reporting/remote triggers)").Trim()
}

# ---------------------------------------------------------------------------
# 2. Windows Long Paths & rclone
# ---------------------------------------------------------------------------
Write-Step "Checking Windows Long Paths & rclone"

$longPathReg = "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem"
$longPathsVal = (Get-ItemProperty -Path $longPathReg -Name "LongPathsEnabled" -ErrorAction SilentlyContinue).LongPathsEnabled
if ($longPathsVal -ne 1) {
    try {
        Set-ItemProperty -Path $longPathReg -Name "LongPathsEnabled" -Value 1 -ErrorAction Stop
        Write-Host "Enabled Windows LongPathsEnabled=1." -ForegroundColor Green
    } catch {
        Write-Host "Notice: LongPathsEnabled is not set (run as Administrator once to enable if deep paths fail)." -ForegroundColor Yellow
    }
} else {
    Write-Host "Windows Long Paths already enabled." -ForegroundColor Green
}

if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
    Write-Host "Installing rclone via winget..." -ForegroundColor Yellow
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        throw "rclone is not installed and winget is unavailable. Install rclone manually from https://rclone.org/downloads/."
    }
    & winget install --id Rclone.Rclone -e --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
        throw "rclone installed, but PATH has not refreshed yet. Open a new PowerShell window and re-run setup-local-standby.ps1."
    }
}
Write-Host ("rclone ready: " + (& rclone version | Select-Object -First 1)) -ForegroundColor Green

# ---------------------------------------------------------------------------
# 3. Docker Desktop check (auto-launch if stopped)
# ---------------------------------------------------------------------------
Write-Step "Checking Docker Desktop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker CLI not found. Install Docker Desktop first."
}

$dockerReady = $false
try {
    & docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $dockerReady = $true }
} catch {}

if (-not $dockerReady) {
    $candidates = @(
        (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Docker\Docker Desktop\Docker Desktop.exe")
    )
    $dockerExe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($dockerExe) {
        Write-Host "Starting Docker Desktop ($dockerExe)..." -ForegroundColor Yellow
        Start-Process -FilePath $dockerExe | Out-Null
        for ($i = 0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 2
            & docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) { $dockerReady = $true; break }
        }
    }
}

if (-not $dockerReady) {
    throw "Docker Desktop daemon is not running. Start Docker Desktop, wait until it shows 'Engine running', then re-run this script."
}
Write-Host ("Docker Engine ready (v" + (& docker info --format "{{.ServerVersion}}") + ").") -ForegroundColor Green

# ---------------------------------------------------------------------------
# 4. SSH Key & VPS Connectivity Check
# ---------------------------------------------------------------------------
Write-Step "Verifying SSH connectivity to $VpsUser@${VpsHost}:$Port"

if (-not (Test-Path -LiteralPath $KeyFile)) {
    throw "SSH private key not found: $KeyFile. Generate one with 'ssh-keygen -t ed25519' and add the .pub key to ~/.ssh/authorized_keys on the VPS."
}

$sshDir = Join-Path $env:USERPROFILE ".ssh"
New-Item -ItemType Directory -Force -Path $sshDir | Out-Null

$remoteBackupsShell = if ($RemoteBackendPath.StartsWith("/")) { "$RemoteBackendPath/backups" } else { "`$HOME/$RemoteBackendPath/backups" }
$remoteCheckCmd = "mkdir -p `"$remoteBackupsShell`" && ls -1t `"$remoteBackupsShell`" | head -n 3"
& ssh -i $KeyFile -p $Port -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$VpsUser@$VpsHost" $remoteCheckCmd | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "SSH connection failed. Verify VpsHost, VpsUser, Port, and that your public key is in ~/.ssh/authorized_keys on the VPS."
}
Write-Host "SSH connection OK." -ForegroundColor Green

# ---------------------------------------------------------------------------
# 5. Prepare Local Mirror Directories & .env.local-mirror
# ---------------------------------------------------------------------------
Write-Step "Preparing mirror folders and .env.local-mirror"

$localPublic = Join-Path $LocalMirrorDir "public"
$localDbDir  = Join-Path $LocalMirrorDir "backups\db"
$localDelDir = Join-Path $LocalMirrorDir "deleted-files"
New-Item -ItemType Directory -Force -Path $localPublic, $localDbDir, $localDelDir | Out-Null

if (-not (Test-Path -LiteralPath $envMirrorFile)) {
    $dbPass = New-RandomHex 16
    $rootPass = (New-RandomHex 16) + "r"
    $jwtA = New-RandomHex 24
    $jwtR = New-RandomHex 24
    $pubSlash = $localPublic -replace "\\", "/"
    $dbSlash  = $localDbDir -replace "\\", "/"

    $envContent = @"
DB_ROOT_PASSWORD=$rootPass
DB_NAME=ecgbc_db
DB_USER=ecgbc_user
DB_PASSWORD=$dbPass
LOCAL_DB_PORT=3308
LOCAL_API_PORT=8080
LOCAL_ADMIN_PORT=3003
LOCAL_CHURCH_PORT=3002
LOCAL_NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
LOCAL_ALLOWED_ORIGINS=http://localhost:3003,http://localhost:3002,http://127.0.0.1:3003,http://127.0.0.1:3002
LOCAL_PUBLIC_PATH=$pubSlash
LOCAL_BACKUPS_PATH=$dbSlash
JWT_ACCESS_SECRET_KEY=$jwtA
JWT_REFRESH_SECRET_KEY=$jwtR
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
SUPER_ADMIN_EMAIL=admin@ecgbc.org
SUPER_ADMIN_PASSWORD=ChangeMeStrongPassword123!
PAYMENT_VERIFY_API_KEY=
"@
    [IO.File]::WriteAllText($envMirrorFile, $envContent, (New-Object Text.UTF8Encoding $false))
    Write-Host "Created $envMirrorFile" -ForegroundColor Green
} else {
    Write-Host "Using existing $envMirrorFile" -ForegroundColor Green
}

# ---------------------------------------------------------------------------
# 6. Build & Start Local Docker Compose Stack
# ---------------------------------------------------------------------------
Write-Step "Starting local Docker Compose warm-standby stack"

Push-Location $backendDir
try {
    if ($SkipBuild) {
        & docker compose -f docker-compose.local.yml --env-file .env.local-mirror up -d | Out-Host
    } else {
        & docker compose -f docker-compose.local.yml --env-file .env.local-mirror up -d --build | Out-Host
    }
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose up failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

# ---------------------------------------------------------------------------
# 7. Dry-Run & Initial Sync
# ---------------------------------------------------------------------------
if (-not $SkipInitialSync) {
    Write-Step "Running dry-run plan check"
    $planParams = @{
        VpsHost           = $VpsHost
        VpsUser           = $VpsUser
        RemoteBackendPath = $RemoteBackendPath
        LocalMirrorDir    = $LocalMirrorDir
        Port              = $Port
        KeyFile           = $KeyFile
        Mode              = "Plan"
    }
    if ($SizeOnly) { $planParams["SizeOnly"] = $true }
    & $syncScript @planParams
    if ($LASTEXITCODE -ne 0) {
        throw "Dry-run plan failed (exit code $LASTEXITCODE)."
    }

    Write-Step "Running full initial sync (VPS -> Local)"
    $syncParams = @{
        VpsHost           = $VpsHost
        VpsUser           = $VpsUser
        RemoteBackendPath = $RemoteBackendPath
        LocalMirrorDir    = $LocalMirrorDir
        Port              = $Port
        KeyFile           = $KeyFile
        Mode              = "Sync"
    }
    if ($BwLimit) { $syncParams["BwLimit"] = $BwLimit }
    if ($SizeOnly) { $syncParams["SizeOnly"] = $true }
    if ($VpsApiUrl -and $SyncApiKey) {
        $syncParams["VpsApiUrl"] = $VpsApiUrl
        $syncParams["SyncApiKey"] = $SyncApiKey
    }
    & $syncScript @syncParams
    if ($LASTEXITCODE -ne 0) {
        throw "Initial sync failed (exit code $LASTEXITCODE). Re-run setup-local-standby.ps1 to resume."
    }
} else {
    Write-Host "Skipped initial sync (-SkipInitialSync)." -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# 8. Register Windows Task Scheduler Jobs
# ---------------------------------------------------------------------------
if (-not $SkipTaskScheduler) {
    Write-Step "Registering Windows Task Scheduler jobs"
    $taskParams = @{
        VpsHost           = $VpsHost
        VpsUser           = $VpsUser
        LocalMirrorDir    = $LocalMirrorDir
        RemoteBackendPath = $RemoteBackendPath
        Port              = $Port
        KeyFile           = $KeyFile
        DailyTime         = $DailyTime
    }
    if ($VpsApiUrl -and $SyncApiKey) {
        $taskParams["VpsApiUrl"] = $VpsApiUrl
        $taskParams["SyncApiKey"] = $SyncApiKey
        $taskParams["EnableRemoteHubPoller"] = $true
    }
    & $taskScript @taskParams
} else {
    Write-Host "Skipped Task Scheduler registration (-SkipTaskScheduler)." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " ECGBC Local Warm-Standby Setup Complete!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host " Local Admin Portal  : http://localhost:3003"
Write-Host " Local Church Portal : http://localhost:3002"
Write-Host " Local API           : http://localhost:8080"
Write-Host " Mirror Root         : $LocalMirrorDir"
Write-Host " Compose Env File    : $envMirrorFile"
Write-Host ""
Write-Host " Next: Open VPS Admin Portal -> Backup Hub -> Local Instance Sync"
Write-Host "       and verify this host shows 'Connected' with matching row counts."
