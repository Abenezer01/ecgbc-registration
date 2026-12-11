# ECGBC Backup, Local Sync & Disaster Recovery Runbook

## 1. Architecture Overview
- **Primary (VPS)**: Runs `apps/backend/docker-compose.yml` (`ecgbc-db`, `ecgbc-api`, `ecgbc-registration-admin`, `ecgbc-registration-church`).
  - Automated `mysqldump` runs inside `ecgbc-api` via `node-cron` (default `02:00 AM`) and saves verified `.sql.gz` + `.sha256` files into `apps/backend/backups/`.
  - `.github/workflows/deploy.yml` triggers `scripts/backup/vps-backup-db.sh --type PRE_DEPLOY` automatically before every deployment.
- **Warm Standby (Local Windows Host)**: Runs `apps/backend/docker-compose.local.yml` with isolated containers (`ecgbc-local-*`) and a dedicated mirror folder (e.g. `C:\ecgbc-mirror\public`).
- **Controlling Hub**: Integrated into Admin Portal at **`/settings/backups`** (`System → Backup Hub`).

---

## 2. Initial Setup Checklist

### A. VPS Preparation
1. Deploy the latest `main` branch (updates `Dockerfile`, installs `default-mysql-client`, mounts `./backups`, runs `prisma db push`).
2. *(Optional)* Also register a host cron safety net in `crontab -e` if desired:
   ```cron
   0 2 * * * bash $HOME/ecgbc-registration/apps/backend/scripts/backup/vps-backup-db.sh --type SCHEDULED >> $HOME/vps-backup.log 2>&1
   ```
3. Log into the VPS Admin Portal → **Settings → API Keys**, create a key with the **`backup:sync`** scope (optionally restrict `allowedIps` to the office static IP), and copy the secret key once.
4. Assign the new **Backups & Local Sync** permissions (`backup.*`, `sync.*`) to administrator roles under **Settings → Roles**.

### B. Local Windows Standby Preparation
Run the all-in-one setup script (handles Windows Long Paths, `rclone`, Docker Desktop, `.env.local-mirror`, container build, initial sync, and Task Scheduler):
```powershell
cd C:\Users\User\Documents\Projects\ECGBC\registration\apps\backend
.\scripts\setup-local-standby.ps1 -VpsHost <VPS_IP> -VpsUser deploy -SyncApiKey "<KEY>"
```
Or run interactively with no flags (`.\scripts\setup-local-standby.ps1`).

*(Manual step-by-step equivalent if needed:)*
1. Enable Windows Long Paths (recommended for large nested document mirrors):
   ```powershell
   Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1
   ```
2. Configure the local Docker Compose env file in `apps/backend/`:
   ```powershell
   Copy-Item .env.local-mirror.example .env.local-mirror
   # Edit DB passwords, JWT secrets, and LOCAL_PUBLIC_PATH (e.g. C:/ecgbc-mirror/public)
   ```
3. Run a dry-run sync first:
   ```powershell
   .\scripts\sync-from-vps.ps1 -VpsHost <VPS_IP> -VpsUser deploy -LocalMirrorDir "C:\ecgbc-mirror" -Mode Plan
   ```
4. Run the initial full sync (50 GB `public/` copy is resumable; safe to interrupt and re-run):
   ```powershell
   .\scripts\sync-from-vps.ps1 -VpsHost <VPS_IP> -VpsUser deploy -LocalMirrorDir "C:\ecgbc-mirror" -VpsApiUrl "https://api.registration.ecgbc.org/api/v1" -SyncApiKey "<KEY>"
   ```
5. Register the Windows Task Scheduler jobs (`02:30 AM` daily sync + 5-minute Hub poller):
   ```powershell
   .\scripts\register-local-sync-task.ps1 -VpsHost <VPS_IP> -VpsUser deploy -LocalMirrorDir "C:\ecgbc-mirror" -VpsApiUrl "https://api.registration.ecgbc.org/api/v1" -SyncApiKey "<KEY>" -EnableRemoteHubPoller
   ```
6. Open the local standby Admin Portal at `http://localhost:3003` — you will see the amber **LOCAL WARM-STANDBY INSTANCE** banner at the top.

---

## 3. Failover & Recovery Playbooks

### Scenario 1: Internet or VPS Outage (Temporary Local Operation)
1. **Pause scheduled pulls** so local work isn't overwritten:
   ```powershell
   Disable-ScheduledTask -TaskName "ECGBC-Local-Daily-Sync"
   Disable-ScheduledTask -TaskName "ECGBC-Local-Hub-Poller"
   ```
2. Ensure the local stack is running (`docker compose -f docker-compose.local.yml --env-file .env.local-mirror up -d`).
3. If office LAN workstations need access, set `LOCAL_NEXT_PUBLIC_API_URL=http://<OFFICE_SERVER_LAN_IP>:8080/api/v1` in `.env.local-mirror` and rebuild `admin-portal` and `church-portal`.
4. **Before re-enabling VPS → Local sync**: export any records created during the outage (or push local DB/files back to VPS using `upload-files-to-vps.ps1`).

### Scenario 2: Restoring Production VPS from Local Backup
1. Copy the verified `.sql.gz` from `C:\ecgbc-mirror\backups\db\` to the VPS (`scp` or `rclone copyto`).
2. On the VPS (`apps/backend/`):
   ```bash
   docker compose stop app
   gunzip < /path/to/ecgbc_db-daily-YYYYMMDD-HHMMSS.sql.gz | docker exec -i ecgbc-db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --default-character-set=utf8mb4 "$MYSQL_DATABASE"'
   docker compose start app
   ```
3. To restore missing `public/` files from Local → VPS, use the existing [upload-files-to-vps.ps1](file:///c:/Users/User/Documents/Projects/ECGBC/registration/apps/backend/scripts/upload-files-to-vps.ps1):
   ```powershell
   .\scripts\upload-files-to-vps.ps1 -Source "C:\ecgbc-mirror\public" -VpsHost <VPS_IP> -VpsUser deploy -Mode Upload
   ```
