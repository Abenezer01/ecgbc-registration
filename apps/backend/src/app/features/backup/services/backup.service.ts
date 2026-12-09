import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import crypto from "crypto";
import zlib from "zlib";
import { spawn } from "child_process";
import { pipeline } from "stream/promises";
import cron, { ScheduledTask } from "node-cron";
import nodemailer from "nodemailer";
import consola from "consola";
import prisma from "../../../config/db.config";
import AppError from "../../../shared/errors/app.error";

export type BackupTriggerType = "SCHEDULED" | "MANUAL" | "PRE_DEPLOY" | "IMPORTED";
export type BackupTriggerSource = "CRON" | "ADMIN_UI" | "DEPLOY_HOOK" | "CLI";
export type SyncCommandType = "NONE" | "SYNC_ALL" | "SYNC_DB" | "SYNC_FILES" | "VERIFY";

const DEFAULT_BACKUP_DIR = process.env.BACKUP_DIR
  ? path.resolve(process.env.BACKUP_DIR)
  : path.resolve(process.cwd(), "backups");

const DEFAULT_PUBLIC_DIR = process.env.PUBLIC_DIR
  ? path.resolve(process.env.PUBLIC_DIR)
  : path.resolve(process.cwd(), "public");

let activeBackupLock = false;
let scheduledBackupTask: ScheduledTask | null = null;

interface StorageMetricsCache {
  computedAt: number;
  data: {
    publicDir: string;
    totalBytes: number;
    totalFiles: number;
    breakdown: Record<string, { files: number; bytes: number }>;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
  };
}

let storageCache: StorageMetricsCache | null = null;
const STORAGE_CACHE_TTL_MS = 60_000;

export function getBackupDir(): string {
  return DEFAULT_BACKUP_DIR;
}

export function getPublicDir(): string {
  return DEFAULT_PUBLIC_DIR;
}

export function serializeBackupRun(row: any) {
  return {
    ...row,
    sizeBytes: Number(row.sizeBytes ?? 0),
  };
}

export function serializeSyncNode(node: any) {
  return {
    ...node,
    publicSizeBytes: Number(node.publicSizeBytes ?? 0),
    diskFreeBytes: Number(node.diskFreeBytes ?? 0),
    runs: Array.isArray(node.runs) ? node.runs.map(serializeSyncRun) : undefined,
  };
}

export function serializeSyncRun(run: any) {
  return {
    ...run,
    bytesTransferred: Number(run.bytesTransferred ?? 0),
  };
}

export async function ensureBackupDir(): Promise<string> {
  await fsp.mkdir(DEFAULT_BACKUP_DIR, { recursive: true });
  return DEFAULT_BACKUP_DIR;
}

export async function getOrCreateBackupConfig() {
  let config = await prisma.backupConfig.findUnique({ where: { id: "default" } });
  if (!config) {
    config = await prisma.backupConfig.create({
      data: {
        id: "default",
        enabled: true,
        scheduleCron: "0 2 * * *",
        dailyRetention: 7,
        weeklyRetention: 4,
        minSizeBytes: 50000,
        autoBackupBeforeDeploy: true,
      },
    });
  }
  return config;
}

export async function getLiveDbRowCounts(): Promise<Record<string, number>> {
  const [members, fellowships, files, reports, registrationRequests, staff] = await Promise.all([
    prisma.member.count(),
    prisma.councilFellowship.count(),
    prisma.file.count(),
    prisma.report.count(),
    prisma.registrationRequest.count(),
    prisma.staff.count(),
  ]);

  return {
    member: members,
    councilfellowship: fellowships,
    file: files,
    report: reports,
    registrationrequest: registrationRequests,
    staff,
  };
}

async function walkDirStats(dirPath: string): Promise<{ files: number; bytes: number }> {
  let files = 0;
  let bytes = 0;

  try {
    const entries = await fsp.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const sub = await walkDirStats(full);
        files += sub.files;
        bytes += sub.bytes;
      } else if (entry.isFile()) {
        const stat = await fsp.stat(full);
        files += 1;
        bytes += stat.size;
      }
    }
  } catch {
    // Directory may not exist yet in fresh environments
  }

  return { files, bytes };
}

export async function getStorageMetrics(forceRefresh = false) {
  if (!forceRefresh && storageCache && Date.now() - storageCache.computedAt < STORAGE_CACHE_TTL_MS) {
    return storageCache.data;
  }

  const subdirs = [
    { key: "files/file", rel: path.join("files", "file") },
    { key: "files/report", rel: path.join("files", "report") },
    { key: "images/avatar", rel: path.join("images", "avatar") },
  ];

  const breakdown: Record<string, { files: number; bytes: number }> = {};
  let totalFiles = 0;
  let totalBytes = 0;

  for (const sub of subdirs) {
    const stats = await walkDirStats(path.join(DEFAULT_PUBLIC_DIR, sub.rel));
    breakdown[sub.key] = stats;
    totalFiles += stats.files;
    totalBytes += stats.bytes;
  }

  let diskTotalBytes: number | null = null;
  let diskFreeBytes: number | null = null;
  try {
    const targetForStat = fs.existsSync(DEFAULT_BACKUP_DIR) ? DEFAULT_BACKUP_DIR : process.cwd();
    const fsStats = await fsp.statfs(targetForStat);
    diskTotalBytes = Number(fsStats.blocks) * Number(fsStats.bsize);
    diskFreeBytes = Number(fsStats.bavail) * Number(fsStats.bsize);
  } catch {
    // Ignore if statfs is unsupported
  }

  const data = {
    publicDir: DEFAULT_PUBLIC_DIR,
    totalBytes,
    totalFiles,
    breakdown,
    diskTotalBytes,
    diskFreeBytes,
  };

  storageCache = { computedAt: Date.now(), data };
  return data;
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

export async function verifyGzipArchive(filePath: string): Promise<void> {
  const gunzip = zlib.createGunzip();
  const readStream = fs.createReadStream(filePath);
  await pipeline(readStream, gunzip, async (source) => {
    for await (const _chunk of source) {
      // Drain decompressed stream to verify CRC and trailer
    }
  });
}

function inferBackupTypeFromFilename(filename: string): BackupTriggerType {
  if (filename.includes("-predeploy-")) return "PRE_DEPLOY";
  if (filename.includes("-manual-")) return "MANUAL";
  if (filename.includes("-daily-") || filename.includes("-scheduled-")) return "SCHEDULED";
  return "IMPORTED";
}

/**
 * Reconciles *.sql.gz files created outside the API (e.g. host cron / deploy hook)
 * into BackupRun records so the Controlling Hub displays a complete history.
 */
export async function reconcileDiskBackups(): Promise<void> {
  await ensureBackupDir();
  const entries = await fsp.readdir(DEFAULT_BACKUP_DIR, { withFileTypes: true });
  const gzFiles = entries
    .filter((e) => e.isFile() && e.name.endsWith(".sql.gz"))
    .map((e) => e.name);

  if (gzFiles.length === 0) return;

  const existing = await prisma.backupRun.findMany({
    where: { filename: { in: gzFiles } },
    select: { filename: true },
  });
  const known = new Set(existing.map((r) => r.filename));

  for (const filename of gzFiles) {
    if (known.has(filename)) continue;
    const fullPath = path.join(DEFAULT_BACKUP_DIR, filename);
    const stat = await fsp.stat(fullPath);

    let sha256: string | null = null;
    const shaFile = `${fullPath}.sha256`;
    if (fs.existsSync(shaFile)) {
      const content = await fsp.readFile(shaFile, "utf8");
      sha256 = content.trim().split(/\s+/)[0] || null;
    } else if (stat.size > 0) {
      sha256 = await computeFileSha256(fullPath);
      await fsp.writeFile(shaFile, `${sha256}  ${filename}\n`, "utf8");
    }

    const type = inferBackupTypeFromFilename(filename);
    await prisma.backupRun.create({
      data: {
        filename,
        type,
        triggerSource: type === "PRE_DEPLOY" ? "DEPLOY_HOOK" : "CLI",
        status: stat.size > 0 ? "COMPLETED" : "FAILED",
        sizeBytes: BigInt(stat.size),
        sha256,
        verifiedAt: sha256 ? stat.mtime : null,
        createdAt: stat.mtime,
      },
    });
  }
}

function parseMysqlUrl(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  return {
    host: parsed.hostname || "localhost",
    port: parsed.port || "3306",
    user: decodeURIComponent(parsed.username || "root"),
    password: decodeURIComponent(parsed.password || ""),
    database: parsed.pathname.replace(/^\//, ""),
  };
}

function formatTimestampForFilename(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
}

async function sendBackupFailureAlert(emailsCsv: string | null, errorMessage: string, filename: string) {
  if (!emailsCsv || !process.env.SMTP_USER) return;
  const recipients = emailsCsv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (recipients.length === 0) return;

  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transport.sendMail({
      from: `"ECGBC Backup Hub" <${process.env.SMTP_USER}>`,
      to: recipients.join(", "),
      subject: `[ALERT] ECGBC Database Backup Failed (${filename})`,
      html: `
        <div style="font-family:sans-serif;max-width:560px">
          <h2 style="color:#dc2626">Database Backup Failed</h2>
          <p>An automated backup job failed on the ECGBC Registration server.</p>
          <p><strong>Filename:</strong> ${filename}</p>
          <p><strong>Time (UTC):</strong> ${new Date().toISOString()}</p>
          <pre style="background:#f4f4f5;padding:12px;border-radius:6px;overflow:auto">${errorMessage}</pre>
        </div>
      `,
    });
  } catch (mailErr) {
    consola.error("Failed to send backup failure email alert:", mailErr);
  }
}

export async function pruneOldBackups(dailyRetention: number, weeklyRetention: number): Promise<number> {
  const completedRuns = await prisma.backupRun.findMany({
    where: { status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
  });

  if (completedRuns.length <= 1) return 0;

  // Always protect the latest valid backup
  const keepIds = new Set<string>([completedRuns[0].id]);
  let dailyKept = 0;
  let weeklyKept = 0;
  const keptWeeks = new Set<string>();

  for (const run of completedRuns) {
    if (dailyKept < dailyRetention) {
      keepIds.add(run.id);
      dailyKept++;
      continue;
    }

    const d = new Date(run.createdAt);
    if (d.getUTCDay() === 0 && weeklyKept < weeklyRetention) {
      const weekKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
      if (!keptWeeks.has(weekKey)) {
        keptWeeks.add(weekKey);
        keepIds.add(run.id);
        weeklyKept++;
      }
    }
  }

  let removed = 0;
  for (const run of completedRuns) {
    if (keepIds.has(run.id)) continue;
    const fullPath = path.join(DEFAULT_BACKUP_DIR, path.basename(run.filename));
    await fsp.rm(fullPath, { force: true }).catch(() => {});
    await fsp.rm(`${fullPath}.sha256`, { force: true }).catch(() => {});
    await prisma.backupRun.delete({ where: { id: run.id } }).catch(() => {});
    removed++;
  }

  return removed;
}

export async function executeBackup(opts: {
  type: BackupTriggerType;
  triggerSource: BackupTriggerSource;
  triggeredBy?: string | null;
}) {
  if (activeBackupLock) {
    throw new AppError("A database backup is already running. Please wait for it to finish.", 409);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new AppError("DATABASE_URL is not configured on the server.", 500);
  }

  activeBackupLock = true;
  const startedAt = Date.now();
  const config = await getOrCreateBackupConfig();
  await ensureBackupDir();

  const prefix =
    opts.type === "MANUAL"
      ? "ecgbc_db-manual"
      : opts.type === "PRE_DEPLOY"
      ? "ecgbc_db-predeploy"
      : "ecgbc_db-daily";

  const filename = `${prefix}-${formatTimestampForFilename(new Date())}.sql.gz`;
  const finalPath = path.join(DEFAULT_BACKUP_DIR, filename);
  const tmpPath = `${finalPath}.tmp`;

  const run = await prisma.backupRun.create({
    data: {
      filename,
      type: opts.type,
      triggerSource: opts.triggerSource,
      status: "RUNNING",
      triggeredBy: opts.triggeredBy || null,
    },
  });

  try {
    const db = parseMysqlUrl(databaseUrl);
    const dumpBin = process.env.MYSQLDUMP_BIN || "mysqldump";
    const dumpArgs = [
      "-h",
      db.host,
      "-P",
      db.port,
      "-u",
      db.user,
      "--single-transaction",
      "--routines",
      "--triggers",
      "--quick",
      "--default-character-set=utf8mb4",
      db.database,
    ];

    const stderrChunks: string[] = [];

    await new Promise<void>((resolve, reject) => {
      const child = spawn(dumpBin, dumpArgs, {
        env: {
          ...process.env,
          MYSQL_PWD: db.password,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });

      child.stderr.on("data", (chunk) => {
        const msg = chunk.toString();
        if (!msg.includes("Using a password on the command line")) {
          stderrChunks.push(msg);
        }
      });

      const gzip = zlib.createGzip({ level: 6 });
      const out = fs.createWriteStream(tmpPath);

      child.on("error", (err) => reject(err));

      const pipePromise = pipeline(child.stdout, gzip, out);
      const exitPromise = new Promise<void>((resExit, rejExit) => {
        child.on("close", (code) => {
          if (code === 0) resExit();
          else rejExit(new Error(`mysqldump exited with code ${code}: ${stderrChunks.join("").trim()}`));
        });
      });

      Promise.all([pipePromise, exitPromise])
        .then(() => resolve())
        .catch(reject);
    });

    const stat = await fsp.stat(tmpPath);
    if (stat.size < config.minSizeBytes) {
      throw new Error(
        `Backup archive size (${stat.size} bytes) is smaller than minimum threshold (${config.minSizeBytes} bytes).`
      );
    }

    await verifyGzipArchive(tmpPath);
    const sha256 = await computeFileSha256(tmpPath);

    await fsp.rename(tmpPath, finalPath);
    await fsp.writeFile(`${finalPath}.sha256`, `${sha256}  ${filename}\n`, "utf8");

    const dbRowCounts = await getLiveDbRowCounts();
    const durationMs = Date.now() - startedAt;

    const updated = await prisma.backupRun.update({
      where: { id: run.id },
      data: {
        status: "COMPLETED",
        sizeBytes: BigInt(stat.size),
        sha256,
        dbRowCounts,
        durationMs,
        verifiedAt: new Date(),
      },
    });

    await pruneOldBackups(config.dailyRetention, config.weeklyRetention).catch((err) => {
      consola.warn("Backup retention pruning warning:", err);
    });

    return serializeBackupRun(updated);
  } catch (err: any) {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    const message = err?.message || "Unknown backup failure";
    await prisma.backupRun.update({
      where: { id: run.id },
      data: {
        status: "FAILED",
        durationMs: Date.now() - startedAt,
        errorMessage: message,
      },
    });

    if (opts.type === "SCHEDULED") {
      await sendBackupFailureAlert(config.alertEmails, message, filename);
    }

    throw new AppError(`Backup failed: ${message}`, 500);
  } finally {
    activeBackupLock = false;
  }
}

export async function verifyBackupRunById(id: string) {
  const run = await prisma.backupRun.findUnique({ where: { id } });
  if (!run) throw new AppError("Backup run not found.", 404);

  const safePath = path.join(DEFAULT_BACKUP_DIR, path.basename(run.filename));
  if (!fs.existsSync(safePath)) {
    throw new AppError("Backup archive file is missing on disk.", 404);
  }

  await verifyGzipArchive(safePath);
  const actualSha = await computeFileSha256(safePath);
  if (run.sha256 && run.sha256 !== actualSha) {
    throw new AppError("SHA-256 checksum mismatch! Archive may be corrupted.", 422);
  }

  const stat = await fsp.stat(safePath);
  const updated = await prisma.backupRun.update({
    where: { id },
    data: {
      sha256: actualSha,
      sizeBytes: BigInt(stat.size),
      verifiedAt: new Date(),
      status: "COMPLETED",
    },
  });

  return serializeBackupRun(updated);
}

export async function deleteBackupRunById(id: string) {
  const run = await prisma.backupRun.findUnique({ where: { id } });
  if (!run) throw new AppError("Backup run not found.", 404);

  const latestCompleted = await prisma.backupRun.findFirst({
    where: { status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
  });

  if (latestCompleted && latestCompleted.id === run.id) {
    throw new AppError("Cannot delete the most recent valid backup snapshot.", 400);
  }

  const safePath = path.join(DEFAULT_BACKUP_DIR, path.basename(run.filename));
  await fsp.rm(safePath, { force: true }).catch(() => {});
  await fsp.rm(`${safePath}.sha256`, { force: true }).catch(() => {});
  await prisma.backupRun.delete({ where: { id } });
}

export async function updateBackupConfig(input: {
  enabled?: boolean;
  scheduleCron?: string;
  dailyRetention?: number;
  weeklyRetention?: number;
  minSizeBytes?: number;
  alertEmails?: string | null;
  autoBackupBeforeDeploy?: boolean;
  updatedBy?: string | null;
}) {
  if (input.scheduleCron !== undefined && !cron.validate(input.scheduleCron)) {
    throw new AppError(`Invalid cron expression: "${input.scheduleCron}"`, 400);
  }
  if (input.dailyRetention !== undefined && (input.dailyRetention < 1 || input.dailyRetention > 365)) {
    throw new AppError("Daily retention must be between 1 and 365.", 400);
  }
  if (input.weeklyRetention !== undefined && (input.weeklyRetention < 0 || input.weeklyRetention > 104)) {
    throw new AppError("Weekly retention must be between 0 and 104.", 400);
  }
  if (input.minSizeBytes !== undefined && input.minSizeBytes < 100) {
    throw new AppError("Minimum valid dump size must be at least 100 bytes.", 400);
  }

  const existing = await getOrCreateBackupConfig();
  const updated = await prisma.backupConfig.update({
    where: { id: existing.id },
    data: {
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.scheduleCron !== undefined ? { scheduleCron: input.scheduleCron.trim() } : {}),
      ...(input.dailyRetention !== undefined ? { dailyRetention: input.dailyRetention } : {}),
      ...(input.weeklyRetention !== undefined ? { weeklyRetention: input.weeklyRetention } : {}),
      ...(input.minSizeBytes !== undefined ? { minSizeBytes: input.minSizeBytes } : {}),
      ...(input.alertEmails !== undefined ? { alertEmails: input.alertEmails?.trim() || null } : {}),
      ...(input.autoBackupBeforeDeploy !== undefined
        ? { autoBackupBeforeDeploy: input.autoBackupBeforeDeploy }
        : {}),
      updatedBy: input.updatedBy || existing.updatedBy,
    },
  });

  await reloadBackupSchedule();
  return updated;
}

export async function reloadBackupSchedule(): Promise<void> {
  if (scheduledBackupTask) {
    scheduledBackupTask.stop();
    scheduledBackupTask = null;
  }

  if (process.env.INSTANCE_ROLE === "standby") {
    consola.info("Backup cron skipped: running in local standby mode.");
    return;
  }

  try {
    const config = await getOrCreateBackupConfig();
    if (!config.enabled) {
      consola.info("Automated backup schedule is currently paused.");
      return;
    }

    if (!cron.validate(config.scheduleCron)) {
      consola.warn(`Skipping invalid backup cron schedule: ${config.scheduleCron}`);
      return;
    }

    scheduledBackupTask = cron.schedule(config.scheduleCron, () => {
      consola.info("Cron Triggered: Running scheduled database backup...");
      executeBackup({
        type: "SCHEDULED",
        triggerSource: "CRON",
      }).catch((err) => {
        consola.error("Scheduled database backup failed:", err);
      });
    });

    consola.info(`Backup cron scheduled: "${config.scheduleCron}" -> ${DEFAULT_BACKUP_DIR}`);
  } catch (err) {
    consola.error("Failed to initialize backup schedule:", err);
  }
}

export async function upsertSyncNodeHeartbeat(payload: {
  name: string;
  hostLabel?: string;
  status?: string;
  publicSizeBytes?: number;
  publicFileCount?: number;
  diskFreeBytes?: number;
  localDbRowCounts?: Record<string, number>;
}) {
  const existing = await prisma.localSyncNode.findUnique({ where: { name: payload.name } });
  const now = new Date();

  const node = existing
    ? await prisma.localSyncNode.update({
        where: { id: existing.id },
        data: {
          ...(payload.hostLabel !== undefined ? { hostLabel: payload.hostLabel } : {}),
          status: payload.status || (existing.status === "SYNCING" ? "SYNCING" : "ONLINE"),
          lastHeartbeatAt: now,
          ...(payload.publicSizeBytes !== undefined
            ? { publicSizeBytes: BigInt(Math.max(0, Math.floor(payload.publicSizeBytes))) }
            : {}),
          ...(payload.publicFileCount !== undefined
            ? { publicFileCount: Math.max(0, Math.floor(payload.publicFileCount)) }
            : {}),
          ...(payload.diskFreeBytes !== undefined
            ? { diskFreeBytes: BigInt(Math.max(0, Math.floor(payload.diskFreeBytes))) }
            : {}),
          ...(payload.localDbRowCounts !== undefined ? { localDbRowCounts: payload.localDbRowCounts } : {}),
        },
      })
    : await prisma.localSyncNode.create({
        data: {
          name: payload.name,
          hostLabel: payload.hostLabel || null,
          status: payload.status || "ONLINE",
          lastHeartbeatAt: now,
          publicSizeBytes: BigInt(Math.max(0, Math.floor(payload.publicSizeBytes ?? 0))),
          publicFileCount: Math.max(0, Math.floor(payload.publicFileCount ?? 0)),
          diskFreeBytes: BigInt(Math.max(0, Math.floor(payload.diskFreeBytes ?? 0))),
          localDbRowCounts: payload.localDbRowCounts ?? undefined,
        },
      });

  return serializeSyncNode(node);
}

export async function recordLocalSyncReport(payload: {
  nodeName: string;
  hostLabel?: string;
  runId?: string;
  mode: string;
  trigger: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  backupFilename?: string;
  filesTransferred?: number;
  filesArchived?: number;
  bytesTransferred?: number;
  durationMs?: number;
  logSummary?: string;
  errorMessage?: string;
  localDbRowCounts?: Record<string, number>;
  publicSizeBytes?: number;
  publicFileCount?: number;
  diskFreeBytes?: number;
}) {
  const node = await upsertSyncNodeHeartbeat({
    name: payload.nodeName,
    hostLabel: payload.hostLabel,
    status: payload.status === "RUNNING" ? "SYNCING" : payload.status === "FAILED" ? "ERROR" : "ONLINE",
    publicSizeBytes: payload.publicSizeBytes,
    publicFileCount: payload.publicFileCount,
    diskFreeBytes: payload.diskFreeBytes,
    localDbRowCounts: payload.localDbRowCounts,
  });

  const now = new Date();
  let run;
  if (payload.runId) {
    run = await prisma.localSyncRun.update({
      where: { id: payload.runId },
      data: {
        status: payload.status,
        backupFilename: payload.backupFilename ?? undefined,
        filesTransferred: payload.filesTransferred ?? 0,
        filesArchived: payload.filesArchived ?? 0,
        bytesTransferred: BigInt(Math.max(0, Math.floor(payload.bytesTransferred ?? 0))),
        durationMs: payload.durationMs ?? undefined,
        logSummary: payload.logSummary ?? undefined,
        errorMessage: payload.errorMessage ?? undefined,
        finishedAt: payload.status === "RUNNING" ? null : now,
      },
    });
  } else {
    run = await prisma.localSyncRun.create({
      data: {
        nodeId: node.id,
        mode: payload.mode || "FULL",
        trigger: payload.trigger || "SCHEDULED",
        status: payload.status,
        backupFilename: payload.backupFilename || null,
        filesTransferred: payload.filesTransferred ?? 0,
        filesArchived: payload.filesArchived ?? 0,
        bytesTransferred: BigInt(Math.max(0, Math.floor(payload.bytesTransferred ?? 0))),
        durationMs: payload.durationMs ?? null,
        logSummary: payload.logSummary || null,
        errorMessage: payload.errorMessage || null,
        finishedAt: payload.status === "RUNNING" ? null : now,
      },
    });
  }

  // Clear pendingCommand once the local agent finishes or picks it up
  await prisma.localSyncNode.update({
    where: { id: node.id },
    data: {
      ...(payload.status !== "RUNNING"
        ? {
            pendingCommand: "NONE",
            lastSyncAt: now,
            lastSyncStatus: payload.status,
          }
        : { pendingCommand: "NONE" }),
      ...(payload.backupFilename ? { lastBackupFilename: payload.backupFilename } : {}),
    },
  });

  return {
    nodeId: node.id,
    run: serializeSyncRun(run),
  };
}

export async function requestRemoteSync(opts: {
  nodeId?: string;
  command: SyncCommandType;
  requestedBy?: string | null;
}) {
  if (!["SYNC_ALL", "SYNC_DB", "SYNC_FILES", "VERIFY"].includes(opts.command)) {
    throw new AppError("Invalid sync command requested.", 400);
  }

  const node = opts.nodeId
    ? await prisma.localSyncNode.findUnique({ where: { id: opts.nodeId } })
    : await prisma.localSyncNode.findFirst({ orderBy: { lastHeartbeatAt: "desc" } });

  if (!node) {
    throw new AppError(
      "No local sync node is registered yet. Run sync-from-vps.ps1 once from the local machine to register it.",
      404
    );
  }

  const updated = await prisma.localSyncNode.update({
    where: { id: node.id },
    data: {
      pendingCommand: opts.command,
      pendingRequestedBy: opts.requestedBy || null,
      pendingRequestedAt: new Date(),
    },
  });

  return serializeSyncNode(updated);
}
