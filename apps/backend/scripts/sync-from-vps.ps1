<#
.SYNOPSIS
  Syncs the latest verified MySQL backup and public/ uploaded files from the VPS
  to the local Windows warm-standby Docker Compose instance.

.DESCRIPTION
  One-way sync (VPS primary -> Local standby):
    1. Pulls the newest *.sql.gz + .sha256 from VPS backups/ via rclone SFTP,
       verifies SHA-256 and gzip integrity, and maintains local daily/monthly retention.
    2. Incrementally syncs apps/backend/public/ -> <LocalMirrorDir>\public using
       rclone --backup-dir so files deleted on the VPS are archived locally rather
       than destroyed.
    3. Stops ecgbc-local-api, restores the verified DB dump into ecgbc-local-db,
       verifies core table row counts, and restarts ecgbc-local-api.
    4. Optionally sends heartbeats and sync telemetry to the VPS Backup Hub API
       using a scoped API key ('backup:sync').

  Modes:
    Plan       - Dry run of file sync + prints latest VPS backup (no local changes)
    Sync       - Full sync: DB pull & restore + public/ incremental sync (default)
    DbOnly     - Pull and restore latest VPS database dump only
    FilesOnly  - Incremental sync of public/ files only
    Verify     - Check local public/ mirror against VPS and verify latest local DB dump
    AgentPoll  - Check in with VPS Hub; if a remote sync command is queued, run it

.EXAMPLE
  .\sync-from-vps.ps1 -VpsHost 203.0.113.10 -VpsUser deploy -Mode Plan

.EXAMPLE
  .\sync-from-vps.ps1 -VpsHost 203.0.113.10 -VpsUser deploy -LocalMirrorDir "D:\ecgbc-mirror" -VpsApiUrl "https://api.registration.ecgbc.org/api/v1" -SyncApiKey "ecgbc_live_..."
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$VpsHost,

    [Parameter(Mandatory = $true)]
    [string]$VpsUser,

    # Path to apps/backend on the VPS (relative to VPS user's home or absolute)
    [string]$RemoteBackendPath = "ecgbc-registration/apps/backend",

    # Local mirror root (outside the git repo so 50 GB public/ stays isolated)
    [string]$LocalMirrorDir = "C:\ecgbc-mirror",

    # Path to apps/backend containing docker-compose.local.yml
    [string]$ComposeDir = "",

    [string]$EnvFile = ".env.local-mirror",

    [int]$Port = 22,

    [string]$KeyFile = (Join-Path $env:USERPROFILE ".ssh\id_ed25519"),

    [ValidateSet("Plan", "Sync", "DbOnly", "FilesOnly", "Verify", "AgentPoll")]
    [string]$Mode = "Sync",

    [int]$Transfers = 4,

    [string]$BwLimit = "",

    [int]$MaxAttempts = 20,

    [int]$DailyRetention = 14,

    [int]$MonthlyRetention = 6,

    # Optional VPS Hub API reporting (create key with 'backup:sync' scope)
    [string]$VpsApiUrl = "",

    [string]$SyncApiKey = "",

    [string]$NodeName = $env:COMPUTERNAME,

    [switch]$SkipDbRestore,

    # Treat files with the same name and size as already synced (use after pre-seeding public/ locally)
    [switch]$SizeOnly
)

$ErrorActionPreference = "Continue"
$startTime = Get-Date

if (-not $ComposeDir) {
    $ComposeDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
} else {
    $ComposeDir = (Resolve-Path $ComposeDir).Path
}

$LocalDbArchiveDir = Join-Path $LocalMirrorDir "backups\db"
$LocalPublicDir    = Join-Path $LocalMirrorDir "public"
$LocalDeletedDir   = Join-Path $LocalMirrorDir ("deleted-files\" + (Get-Date -Format "yyyy-MM-dd"))

New-Item -ItemType Directory -Force -Path $LocalDbArchiveDir, $LocalPublicDir | Out-Null

$logDir = Join-Path $PSScriptRoot "sync-logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$logFile = Join-Path $logDir "sync-$Mode-$stamp.log"

$summaryLines = New-Object System.Collections.Generic.List[string]
function Write-Step([string]$Message) {
    $line = "==> $Message"
    Write-Host ""
    Write-Host $line -ForegroundColor Cyan
    $summaryLines.Add($line) | Out-Null
}
function Add-LogNote([string]$Message) {
    Write-Host $Message
    $summaryLines.Add($Message) | Out-Null
}

# Prevent Windows sleep during large file transfers
$sleepBlocker = @"
using System;
using System.Runtime.InteropServices;
public static class SyncSleepBlocker {
    [DllImport("kernel32.dll")]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@
Add-Type -TypeDefinition $sleepBlocker -ErrorAction SilentlyContinue
$ES_CONTINUOUS = [uint32]"0x80000000"
$ES_SYSTEM_REQUIRED = [uint32]"0x00000001"

# Pre-flight checks
if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
    Write-Host "rclone is not installed. Installing with winget..." -ForegroundColor Yellow
    winget install --id Rclone.Rclone -e --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
        throw "rclone was installed but is not on PATH yet. Close this window, open a new PowerShell and run the script again."
    }
}
if (-not (Test-Path -LiteralPath $KeyFile)) {
    throw "SSH key not found: $KeyFile"
}

$env:RCLONE_SFTP_HOST = $VpsHost
$env:RCLONE_SFTP_USER = $VpsUser
$env:RCLONE_SFTP_PORT = "$Port"
$env:RCLONE_SFTP_KEY_FILE = $KeyFile
$env:RCLONE_SFTP_SHELL_TYPE = "unix"

$knownHosts = Join-Path $env:USERPROFILE ".ssh\known_hosts"
if (Test-Path -LiteralPath $knownHosts) {
    $env:RCLONE_SFTP_KNOWN_HOSTS_FILE = $knownHosts
}

$env:RCLONE_CONFIG = Join-Path $logDir "rclone.conf"
if (-not (Test-Path -LiteralPath $env:RCLONE_CONFIG)) {
    New-Item -ItemType File -Path $env:RCLONE_CONFIG | Out-Null
}

$RemoteBackups = ":sftp:$RemoteBackendPath/backups"
$RemotePublic  = ":sftp:$RemoteBackendPath/public"

# Read local .env.local-mirror values needed for docker mysql restore
function Read-EnvMap([string]$PathToEnv) {
    $map = @{}
    if (-not (Test-Path -LiteralPath $PathToEnv)) { return $map }
    Get-Content -LiteralPath $PathToEnv | ForEach-Object {
        $trim = $_.Trim()
        if ($trim -and -not $trim.StartsWith("#") -and $trim.Contains("=")) {
            $idx = $trim.IndexOf("=")
            $k = $trim.Substring(0, $idx).Trim()
            $v = $trim.Substring($idx + 1).Trim().Trim('"').Trim("'")
            $map[$k] = $v
        }
    }
    return $map
}

$envFilePath = Join-Path $ComposeDir $EnvFile
$envMap = Read-EnvMap $envFilePath

function Get-LocalPublicStats {
    $files = Get-ChildItem -LiteralPath $LocalPublicDir -Recurse -File -ErrorAction SilentlyContinue
    $count = ($files | Measure-Object).Count
    $bytes = ($files | Measure-Object -Property Length -Sum).Sum
    if (-not $bytes) { $bytes = 0 }
    return @{ count = [int]$count; bytes = [int64]$bytes }
}

function Get-DiskFreeBytes([string]$PathInDrive) {
    try {
        $root = [IO.Path]::GetPathRoot((Resolve-Path $PathInDrive).Path)
        $driveLetter = $root.TrimEnd('\', ':')
        $psDrive = Get-PSDrive -Name $driveLetter -ErrorAction SilentlyContinue
        if ($psDrive) { return [int64]$psDrive.Free }
    } catch {}
    return [int64]0
}

function Get-LocalDbCounts {
    $counts = @{}
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return $counts }
    $running = & docker ps --format "{{.Names}}" 2>$null | Where-Object { $_ -eq "ecgbc-local-db" }
    if (-not $running) { return $counts }

    $dbName = if ($envMap["DB_NAME"]) { $envMap["DB_NAME"] } else { "ecgbc_db" }
    $rootPw = if ($envMap["DB_ROOT_PASSWORD"]) { $envMap["DB_ROOT_PASSWORD"] } else { "" }
    if (-not $rootPw) { return $counts }

    $sql = "SELECT 'member', COUNT(*) FROM member UNION ALL SELECT 'councilfellowship', COUNT(*) FROM councilfellowship UNION ALL SELECT 'file', COUNT(*) FROM file UNION ALL SELECT 'report', COUNT(*) FROM report UNION ALL SELECT 'registrationrequest', COUNT(*) FROM registrationrequest UNION ALL SELECT 'staff', COUNT(*) FROM staff;"
    $rows = & docker exec -e "MYSQL_PWD=$rootPw" ecgbc-local-db mysql -uroot -N -B $dbName -e $sql 2>$null
    if ($LASTEXITCODE -eq 0) {
        foreach ($r in $rows) {
            $parts = $r -split "`t"
            if ($parts.Length -eq 2) {
                $counts[$parts[0]] = [int]$parts[1]
            }
        }
    }
    return $counts
}

function Invoke-HubApi([string]$Endpoint, [hashtable]$Body) {
    if (-not $VpsApiUrl -or -not $SyncApiKey) { return $null }
    try {
        $uri = ($VpsApiUrl.TrimEnd("/")) + $Endpoint
        $headers = @{ "X-API-Key" = $SyncApiKey; "Content-Type" = "application/json" }
        $json = $Body | ConvertTo-Json -Depth 5 -Compress
        return Invoke-RestMethod -Method Post -Uri $uri -Headers $headers -Body $json -TimeoutSec 20
    } catch {
        Write-Host "Warning: VPS Hub API call ($Endpoint) failed: $($_.Exception.Message)" -ForegroundColor Yellow
        return $null
    }
}

function Test-GzipFile([string]$PathToGz) {
    $fs = [IO.File]::OpenRead($PathToGz)
    try {
        $gz = New-Object IO.Compression.GZipStream($fs, [IO.Compression.CompressionMode]::Decompress)
        try {
            $buf = New-Object byte[] 65536
            while ($gz.Read($buf, 0, $buf.Length) -gt 0) { }
        } finally { $gz.Dispose() }
    } finally { $fs.Dispose() }
}

function Get-LatestRemoteBackupName {
    $list = & rclone lsf $RemoteBackups --files-only --include "*.sql.gz" 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $list) { return $null }
    # Sort by embedded YYYYMMDD-HHMMSS timestamp so predeploy/manual/daily compare chronologically
    return ($list | Sort-Object -Descending -Property @{
        Expression = { if ($_ -match '(\d{8}-\d{6})') { $Matches[1] } else { "" } }
    }, @{
        Expression = { $_ }
    } | Select-Object -First 1)
}

function Sync-LatestDbDump {
    Write-Step "Checking latest VPS database backup"
    $latestName = Get-LatestRemoteBackupName
    if (-not $latestName) {
        throw "No *.sql.gz backup found on VPS at $RemoteBackups"
    }
    Add-LogNote "Latest VPS dump: $latestName"

    $localGz  = Join-Path $LocalDbArchiveDir $latestName
    $localSha = "$localGz.sha256"

    if (-not (Test-Path -LiteralPath $localGz)) {
        Write-Step "Pulling $latestName from VPS"
        & rclone copyto "$RemoteBackups/$latestName" $localGz --retries 5 --contimeout 60s --log-file $logFile --log-level INFO
        if ($LASTEXITCODE -ne 0) { throw "Failed to download $latestName from VPS." }
        & rclone copyto "$RemoteBackups/$latestName.sha256" $localSha --retries 3 2>$null
    } else {
        Add-LogNote "Already downloaded locally: $localGz"
    }

    Write-Step "Verifying archive integrity (SHA-256 + gzip)"
    Test-GzipFile $localGz
    if (Test-Path -LiteralPath $localSha) {
        $expectedSha = ((Get-Content -LiteralPath $localSha -First 1).Trim() -split "\s+")[0].ToLower()
        $actualSha = (Get-FileHash -LiteralPath $localGz -Algorithm SHA256).Hash.ToLower()
        if ($expectedSha -and $expectedSha -ne $actualSha) {
            throw "SHA-256 mismatch on $latestName! Expected $expectedSha, got $actualSha"
        }
        Add-LogNote "SHA-256 OK: $actualSha"
    }

    # Local retention pruning
    $allLocal = Get-ChildItem -LiteralPath $LocalDbArchiveDir -Filter "*.sql.gz" | Sort-Object LastWriteTime -Descending
    $keep = New-Object System.Collections.Generic.HashSet[string]
    $dailyCount = 0
    $monthKeys = New-Object System.Collections.Generic.HashSet[string]
    foreach ($f in $allLocal) {
        if ($dailyCount -lt $DailyRetention) {
            [void]$keep.Add($f.FullName)
            $dailyCount++
            continue
        }
        $mKey = $f.LastWriteTime.ToString("yyyy-MM")
        if ($monthKeys.Count -lt $MonthlyRetention -and -not $monthKeys.Contains($mKey)) {
            [void]$monthKeys.Add($mKey)
            [void]$keep.Add($f.FullName)
        }
    }
    foreach ($f in $allLocal) {
        if (-not $keep.Contains($f.FullName)) {
            Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath ($f.FullName + ".sha256") -Force -ErrorAction SilentlyContinue
        }
    }

    return $localGz
}

function Ensure-DockerEngineReady {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker CLI not found. Install Docker Desktop first."
    }

    & docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { return }

    $candidates = @(
        (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Docker\Docker\Docker Desktop.exe")
    )
    $dockerExe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($dockerExe) {
        Add-LogNote "Docker Engine not ready; starting Docker Desktop ($dockerExe) and waiting up to 120s..."
        Start-Process -FilePath $dockerExe | Out-Null
    } else {
        Add-LogNote "Docker Engine not ready; waiting up to 120s for Docker Desktop..."
    }

    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 2
        & docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            Add-LogNote "Docker Engine ready."
            return
        }
    }

    throw "Docker Desktop daemon is not running or failed to become ready within 120s."
}

function Restore-LocalDockerDb([string]$GzPath) {
    if ($SkipDbRestore) {
        Add-LogNote "SkipDbRestore specified; skipping local Docker DB load."
        return
    }

    Ensure-DockerEngineReady

    $composeFile = Join-Path $ComposeDir "docker-compose.local.yml"
    if (-not (Test-Path -LiteralPath $composeFile)) {
        throw "docker-compose.local.yml not found in $ComposeDir"
    }
    if (-not (Test-Path -LiteralPath $envFilePath)) {
        throw "Local env file not found: $envFilePath (copy .env.local-mirror.example to $EnvFile)"
    }

    $dbName = if ($envMap["DB_NAME"]) { $envMap["DB_NAME"] } else { "ecgbc_db" }
    $rootPw = $envMap["DB_ROOT_PASSWORD"]
    if (-not $rootPw) { throw "DB_ROOT_PASSWORD missing in $envFilePath" }

    Write-Step "Ensuring local MySQL container is running"
    Push-Location $ComposeDir
    try {
        & docker compose -f docker-compose.local.yml --env-file $EnvFile up -d db | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "Failed to start ecgbc-local-db" }

        # Wait for mysqladmin ping
        for ($i = 0; $i -lt 30; $i++) {
            & docker exec -e "MYSQL_PWD=$rootPw" ecgbc-local-db mysqladmin ping -h localhost -uroot --silent 2>$null
            if ($LASTEXITCODE -eq 0) { break }
            Start-Sleep -Seconds 2
        }

        Write-Step "Stopping ecgbc-local-api during restore"
        & docker compose -f docker-compose.local.yml --env-file $EnvFile stop app 2>$null | Out-Host

        Write-Step "Loading $([IO.Path]::GetFileName($GzPath)) into ecgbc-local-db"
        $tempSql = [IO.Path]::ChangeExtension($GzPath, $null) + ".restore.tmp.sql"
        try {
            $inStream = [IO.File]::OpenRead($GzPath)
            $gzStream = New-Object IO.Compression.GZipStream($inStream, [IO.Compression.CompressionMode]::Decompress)
            $outStream = [IO.File]::Create($tempSql)
            try { $gzStream.CopyTo($outStream) } finally {
                $outStream.Dispose(); $gzStream.Dispose(); $inStream.Dispose()
            }

            cmd /c "docker exec -i -e MYSQL_PWD=$rootPw ecgbc-local-db mysql -uroot --default-character-set=utf8mb4 $dbName < `"$tempSql`""
            if ($LASTEXITCODE -ne 0) { throw "mysql restore failed with exit code $LASTEXITCODE" }
        } finally {
            Remove-Item -LiteralPath $tempSql -Force -ErrorAction SilentlyContinue
        }

        Write-Step "Starting ecgbc-local-api"
        & docker compose -f docker-compose.local.yml --env-file $EnvFile up -d | Out-Host
    } finally {
        Pop-Location
    }
}

function Sync-PublicFiles {
    param([switch]$DryRun)
    Write-Step ($(if ($DryRun) { "Dry-run public/ sync (VPS -> Local)" } else { "Incremental public/ sync (VPS -> Local)" }))

    $args = @(
        "sync", $RemotePublic, $LocalPublicDir,
        "--transfers", "$Transfers",
        "--checkers", "16",
        "--retries", "10",
        "--low-level-retries", "30",
        "--contimeout", "60s",
        "--timeout", "5m",
        "--backup-dir", $LocalDeletedDir,
        "--exclude", "Thumbs.db",
        "--exclude", "desktop.ini",
        "--exclude", "*.tmp",
        "--log-file", $logFile,
        "--log-level", "INFO",
        "--stats", "30s"
    )
    if ($BwLimit) { $args += @("--bwlimit", $BwLimit) }
    if ($SizeOnly) { $args += "--size-only" }
    if ($DryRun) {
        $args += "--dry-run"
        & rclone @args | Out-Host
        return @{ exitCode = $LASTEXITCODE; transferred = 0; archived = 0 }
    }

    [SyncSleepBlocker]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) | Out-Null
    try {
        for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
            Write-Host "rclone attempt $attempt of $MaxAttempts..."
            & rclone @args --progress
            if ($LASTEXITCODE -eq 0) { break }
            if ($attempt -ge $MaxAttempts) {
                throw "rclone sync failed after $MaxAttempts attempts. See $logFile"
            }
            Write-Host "Retrying in 30s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 30
        }
    } finally {
        [SyncSleepBlocker]::SetThreadExecutionState($ES_CONTINUOUS) | Out-Null
    }

    $copied = @(Select-String -LiteralPath $logFile -Pattern ": Copied \(" -ErrorAction SilentlyContinue).Count
    $archived = @(Select-String -LiteralPath $logFile -Pattern ": Moved \(server-side\)|: Moved into backup dir" -ErrorAction SilentlyContinue).Count
    Add-LogNote "Files copied: $copied | Archived deleted: $archived"
    return @{ exitCode = 0; transferred = $copied; archived = $archived }
}

$syncLockPath = Join-Path $logDir "sync.lock"
$syncLockStream = $null

function Try-AcquireSyncLock {
    try {
        $script:syncLockStream = [IO.File]::Open(
            $script:syncLockPath,
            [IO.FileMode]::OpenOrCreate,
            [IO.FileAccess]::ReadWrite,
            [IO.FileShare]::None
        )
        return $true
    } catch [IO.IOException] {
        return $false
    }
}

function Release-SyncLock {
    if ($script:syncLockStream) {
        try { $script:syncLockStream.Dispose() } catch {}
        $script:syncLockStream = $null
    }
}

# Handle AgentPoll mode before executing sync
$effectiveMode = $Mode
$triggerType = "SCHEDULED"

if ($Mode -eq "AgentPoll") {
    $lockFree = Try-AcquireSyncLock
    $stats = Get-LocalPublicStats
    $freeBytes = Get-DiskFreeBytes $LocalMirrorDir
    $dbCounts = Get-LocalDbCounts
    $hb = Invoke-HubApi "/backups/sync/heartbeat" @{
        name             = $NodeName
        hostLabel        = "$env:USERDOMAIN\$env:USERNAME"
        status           = $(if ($lockFree) { "ONLINE" } else { "SYNCING" })
        publicSizeBytes  = $stats.bytes
        publicFileCount  = $stats.count
        diskFreeBytes    = $freeBytes
        localDbRowCounts = $dbCounts
    }

    if (-not $lockFree) {
        Write-Host "Another ECGBC sync is already running; skipping command pickup." -ForegroundColor Yellow
        exit 0
    }

    if (-not $hb -or -not $hb.data -or $hb.data.pendingCommand -eq "NONE") {
        Release-SyncLock
        Write-Host "Heartbeat OK. No pending sync command." -ForegroundColor Green
        exit 0
    }

    $cmd = $hb.data.pendingCommand
    Write-Host "Picked up remote Hub command: $cmd" -ForegroundColor Yellow
    $triggerType = "REMOTE_HUB"
    switch ($cmd) {
        "SYNC_ALL"   { $effectiveMode = "Sync" }
        "SYNC_DB"    { $effectiveMode = "DbOnly" }
        "SYNC_FILES" { $effectiveMode = "FilesOnly" }
        "VERIFY"     { $effectiveMode = "Verify" }
        default      { Release-SyncLock; exit 0 }
    }
}

if ($effectiveMode -eq "Plan") {
    Release-SyncLock
    $latest = Get-LatestRemoteBackupName
    Add-LogNote "Latest VPS backup: $latest"
    $null = Sync-PublicFiles -DryRun
    exit 0
}

if (-not $syncLockStream -and -not (Try-AcquireSyncLock)) {
    Write-Host "Another ECGBC sync process is already running ($syncLockPath is locked). Exiting cleanly to avoid rclone/DB collision." -ForegroundColor Yellow
    exit 0
}

if ($effectiveMode -eq "Verify") {
    Write-Step "Verifying local mirror against VPS"
    & rclone check $RemotePublic $LocalPublicDir --one-way --size-only --checkers 16 --exclude Thumbs.db --exclude desktop.ini --exclude "*.tmp" --log-file $logFile --log-level INFO | Out-Host
    $checkCode = $LASTEXITCODE
    $latestLocal = Get-ChildItem -LiteralPath $LocalDbArchiveDir -Filter "*.sql.gz" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latestLocal) {
        Test-GzipFile $latestLocal.FullName
        Add-LogNote "Verified latest local dump: $($latestLocal.Name)"
    }
    $pubStats = Get-LocalPublicStats
    $null = Invoke-HubApi "/backups/sync/report" @{
        nodeName         = $NodeName
        mode             = "VERIFY"
        trigger          = $triggerType
        status           = $(if ($checkCode -eq 0) { "COMPLETED" } else { "FAILED" })
        backupFilename   = $(if ($latestLocal) { $latestLocal.Name } else { $null })
        durationMs       = [int]((Get-Date) - $startTime).TotalMilliseconds
        localDbRowCounts = (Get-LocalDbCounts)
        publicSizeBytes  = $pubStats.bytes
        publicFileCount  = $pubStats.count
        diskFreeBytes    = (Get-DiskFreeBytes $LocalMirrorDir)
        logSummary       = ($summaryLines -join "`n")
    }
    Release-SyncLock
    exit $checkCode
}

# Report RUNNING state to Hub
$runModeLabel = switch ($effectiveMode) {
    "DbOnly"    { "DB_ONLY" }
    "FilesOnly" { "FILES_ONLY" }
    default     { "FULL" }
}
$reportInit = Invoke-HubApi "/backups/sync/report" @{
    nodeName = $NodeName
    mode     = $runModeLabel
    trigger  = $triggerType
    status   = "RUNNING"
}
$activeRunId = if ($reportInit -and $reportInit.data -and $reportInit.data.run) { $reportInit.data.run.id } else { $null }

$pulledGz = $null
$fileStats = @{ transferred = 0; archived = 0 }

try {
    if ($effectiveMode -in @("Sync", "DbOnly")) {
        $pulledGz = Sync-LatestDbDump
        Restore-LocalDockerDb $pulledGz
    }

    if ($effectiveMode -in @("Sync", "FilesOnly")) {
        $fileStats = Sync-PublicFiles
    }

    $pubStats = Get-LocalPublicStats
    $dbCounts = Get-LocalDbCounts
    $durationMs = [int]((Get-Date) - $startTime).TotalMilliseconds

    $null = Invoke-HubApi "/backups/sync/report" @{
        nodeName         = $NodeName
        runId            = $activeRunId
        mode             = $runModeLabel
        trigger          = $triggerType
        status           = "COMPLETED"
        backupFilename   = $(if ($pulledGz) { [IO.Path]::GetFileName($pulledGz) } else { $null })
        filesTransferred = $fileStats.transferred
        filesArchived    = $fileStats.archived
        durationMs       = $durationMs
        localDbRowCounts = $dbCounts
        publicSizeBytes  = $pubStats.bytes
        publicFileCount  = $pubStats.count
        diskFreeBytes    = (Get-DiskFreeBytes $LocalMirrorDir)
        logSummary       = ($summaryLines -join "`n")
    }

    Write-Host ""
    Write-Host "Local sync completed in $([Math]::Round($durationMs / 1000, 1))s." -ForegroundColor Green
    exit 0
}
catch {
    $errMsg = $_.Exception.Message
    Write-Host "SYNC ERROR: $errMsg" -ForegroundColor Red
    $summaryLines.Add("ERROR: $errMsg") | Out-Null

    $null = Invoke-HubApi "/backups/sync/report" @{
        nodeName     = $NodeName
        runId        = $activeRunId
        mode         = $runModeLabel
        trigger      = $triggerType
        status       = "FAILED"
        errorMessage = $errMsg
        durationMs   = [int]((Get-Date) - $startTime).TotalMilliseconds
        logSummary   = ($summaryLines -join "`n")
    }
    throw
}
finally {
    Release-SyncLock
}
