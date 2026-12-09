import fs from "fs";
import path from "path";
import { Request, Response, NextFunction } from "express";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import { ActivityAction, logActivity } from "../../../shared/services/activity.service";
import {
  deleteBackupRunById,
  executeBackup,
  getBackupDir,
  getLiveDbRowCounts,
  getOrCreateBackupConfig,
  getStorageMetrics,
  reconcileDiskBackups,
  recordLocalSyncReport,
  requestRemoteSync,
  serializeBackupRun,
  serializeSyncNode,
  serializeSyncRun,
  updateBackupConfig,
  upsertSyncNodeHeartbeat,
  verifyBackupRunById,
} from "../services/backup.service";

export const getBackupOverview = catchAsync(async (req: Request, res: Response) => {
  await reconcileDiskBackups();

  const refreshStorage = req.query.refresh === "true";

  const [config, latestCompleted, totalRuns, failedLast7d, storage, liveRowCounts, nodes, recentSyncRuns] =
    await Promise.all([
      getOrCreateBackupConfig(),
      prisma.backupRun.findFirst({
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
      }),
      prisma.backupRun.count(),
      prisma.backupRun.count({
        where: {
          status: "FAILED",
          createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        },
      }),
      getStorageMetrics(refreshStorage),
      getLiveDbRowCounts(),
      prisma.localSyncNode.findMany({
        orderBy: { updatedAt: "desc" },
      }),
      prisma.localSyncRun.findMany({
        orderBy: { startedAt: "desc" },
        take: 10,
        include: {
          node: { select: { id: true, name: true, hostLabel: true } },
        },
      }),
    ]);

  const now = Date.now();
  const formattedNodes = nodes.map((n) => {
    const serialized = serializeSyncNode(n);
    const heartbeatAgeMs = n.lastHeartbeatAt ? now - new Date(n.lastHeartbeatAt).getTime() : null;
    const isStale = heartbeatAgeMs === null || heartbeatAgeMs > 15 * 60 * 1000;
    return {
      ...serialized,
      isStale,
    };
  });

  return res.status(200).json({
    status: "success",
    data: {
      instanceRole: process.env.INSTANCE_ROLE === "standby" ? "standby" : "primary",
      backupDir: getBackupDir(),
      config,
      latestBackup: latestCompleted ? serializeBackupRun(latestCompleted) : null,
      stats: {
        totalRuns,
        failedLast7d,
      },
      storage,
      liveRowCounts,
      nodes: formattedNodes,
      recentSyncRuns: recentSyncRuns.map(serializeSyncRun),
    },
  });
});

export const listBackupRuns = catchAsync(async (req: Request, res: Response) => {
  await reconcileDiskBackups();

  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const [runs, total] = await Promise.all([
    prisma.backupRun.findMany({
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.backupRun.count(),
  ]);

  return res.status(200).json({
    status: "success",
    data: {
      runs: runs.map(serializeBackupRun),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

export const triggerBackup = catchAsync(async (req: Request, res: Response) => {
  const staffId = (req as any).staff?.id || null;
  const run = await executeBackup({
    type: "MANUAL",
    triggerSource: "ADMIN_UI",
    triggeredBy: staffId,
  });

  await logActivity(
    {
      action: ActivityAction.CREATE,
      entity: "BACKUP",
      entityId: run.id,
      description: `Triggered manual database backup (${run.filename})`,
      metadata: { filename: run.filename, sizeBytes: run.sizeBytes, sha256: run.sha256 },
    },
    req
  );

  return res.status(201).json({
    status: "success",
    message: "Database backup completed and verified.",
    data: run,
  });
});

export const verifyBackupRun = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const run = await verifyBackupRunById(id);

  await logActivity(
    {
      action: "VERIFY",
      entity: "BACKUP",
      entityId: run.id,
      description: `Verified integrity of backup ${run.filename}`,
      metadata: { sha256: run.sha256 },
    },
    req
  );

  return res.status(200).json({
    status: "success",
    message: "Backup archive integrity verified (gzip + SHA-256).",
    data: run,
  });
});

export const downloadBackupRun = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  const { id } = req.params;
  const run = await prisma.backupRun.findUnique({ where: { id } });
  if (!run) {
    return next(new AppError("Backup run not found.", 404));
  }

  const backupDir = path.resolve(getBackupDir());
  const filePath = path.resolve(backupDir, path.basename(run.filename));
  if (!filePath.startsWith(backupDir + path.sep) || !fs.existsSync(filePath)) {
    return next(new AppError("Backup file not found on disk.", 404));
  }

  await logActivity(
    {
      action: ActivityAction.DOWNLOAD,
      entity: "BACKUP",
      entityId: run.id,
      description: `Downloaded database backup archive ${run.filename}`,
    },
    req
  );

  return res.download(filePath, path.basename(run.filename));
});

export const deleteBackupRun = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = await prisma.backupRun.findUnique({ where: { id } });
  await deleteBackupRunById(id);

  await logActivity(
    {
      action: ActivityAction.DELETE,
      entity: "BACKUP",
      entityId: id,
      description: `Deleted historical backup archive ${existing?.filename || id}`,
    },
    req
  );

  return res.status(200).json({
    status: "success",
    message: "Backup archive deleted.",
  });
});

export const updateConfig = catchAsync(async (req: Request, res: Response) => {
  const staffId = (req as any).staff?.id || null;
  const {
    enabled,
    scheduleCron,
    dailyRetention,
    weeklyRetention,
    minSizeBytes,
    alertEmails,
    autoBackupBeforeDeploy,
  } = req.body;

  const updated = await updateBackupConfig({
    enabled,
    scheduleCron,
    dailyRetention: dailyRetention !== undefined ? Number(dailyRetention) : undefined,
    weeklyRetention: weeklyRetention !== undefined ? Number(weeklyRetention) : undefined,
    minSizeBytes: minSizeBytes !== undefined ? Number(minSizeBytes) : undefined,
    alertEmails,
    autoBackupBeforeDeploy,
    updatedBy: staffId,
  });

  await logActivity(
    {
      action: ActivityAction.UPDATE,
      entity: "BACKUP_CONFIG",
      entityId: updated.id,
      description: `Updated backup schedule & retention policy (${updated.scheduleCron})`,
      metadata: {
        enabled: updated.enabled,
        scheduleCron: updated.scheduleCron,
        dailyRetention: updated.dailyRetention,
        weeklyRetention: updated.weeklyRetention,
      },
    },
    req
  );

  return res.status(200).json({
    status: "success",
    message: "Backup schedule and retention policy saved.",
    data: updated,
  });
});

export const listSyncNodes = catchAsync(async (_req: Request, res: Response) => {
  const nodes = await prisma.localSyncNode.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      runs: {
        orderBy: { startedAt: "desc" },
        take: 5,
      },
    },
  });

  return res.status(200).json({
    status: "success",
    data: nodes.map(serializeSyncNode),
  });
});

export const listSyncRuns = catchAsync(async (req: Request, res: Response) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const [runs, total] = await Promise.all([
    prisma.localSyncRun.findMany({
      orderBy: { startedAt: "desc" },
      skip,
      take: limit,
      include: {
        node: { select: { id: true, name: true, hostLabel: true } },
      },
    }),
    prisma.localSyncRun.count(),
  ]);

  return res.status(200).json({
    status: "success",
    data: {
      runs: runs.map(serializeSyncRun),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

export const triggerRemoteSync = catchAsync(async (req: Request, res: Response) => {
  const { nodeId, command } = req.body;
  const staffId = (req as any).staff?.id || null;

  const node = await requestRemoteSync({
    nodeId,
    command: command || "SYNC_ALL",
    requestedBy: staffId,
  });

  await logActivity(
    {
      action: "SYNC_REQUEST",
      entity: "LOCAL_SYNC",
      entityId: node.id,
      description: `Queued ${node.pendingCommand} command for local standby node "${node.name}"`,
    },
    req
  );

  return res.status(200).json({
    status: "success",
    message: `Queued ${node.pendingCommand} for local node "${node.name}".`,
    data: node,
  });
});

// ---------------------------------------------------------------------------
// Machine-to-Machine Local Sync Agent Endpoints (ApiKey auth: backup:sync)
// ---------------------------------------------------------------------------
export const syncAgentHeartbeat = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  const { name, hostLabel, status, publicSizeBytes, publicFileCount, diskFreeBytes, localDbRowCounts } =
    req.body || {};

  if (!name || typeof name !== "string") {
    return next(new AppError("Local node 'name' is required.", 400));
  }

  const node = await upsertSyncNodeHeartbeat({
    name: name.trim(),
    hostLabel,
    status,
    publicSizeBytes: publicSizeBytes !== undefined ? Number(publicSizeBytes) : undefined,
    publicFileCount: publicFileCount !== undefined ? Number(publicFileCount) : undefined,
    diskFreeBytes: diskFreeBytes !== undefined ? Number(diskFreeBytes) : undefined,
    localDbRowCounts,
  });

  const latestBackup = await prisma.backupRun.findFirst({
    where: { status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    select: { filename: true, sha256: true, sizeBytes: true, createdAt: true },
  });

  return res.status(200).json({
    status: "success",
    data: {
      node,
      pendingCommand: node.pendingCommand,
      latestBackup: latestBackup
        ? {
            ...latestBackup,
            sizeBytes: Number(latestBackup.sizeBytes),
          }
        : null,
    },
  });
});

export const syncAgentReport = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  const body = req.body || {};
  if (!body.nodeName || typeof body.nodeName !== "string") {
    return next(new AppError("'nodeName' is required.", 400));
  }

  const result = await recordLocalSyncReport({
    nodeName: body.nodeName.trim(),
    hostLabel: body.hostLabel,
    runId: body.runId,
    mode: body.mode || "FULL",
    trigger: body.trigger || "SCHEDULED",
    status: body.status || "COMPLETED",
    backupFilename: body.backupFilename,
    filesTransferred: body.filesTransferred !== undefined ? Number(body.filesTransferred) : 0,
    filesArchived: body.filesArchived !== undefined ? Number(body.filesArchived) : 0,
    bytesTransferred: body.bytesTransferred !== undefined ? Number(body.bytesTransferred) : 0,
    durationMs: body.durationMs !== undefined ? Number(body.durationMs) : undefined,
    logSummary: body.logSummary,
    errorMessage: body.errorMessage,
    localDbRowCounts: body.localDbRowCounts,
    publicSizeBytes: body.publicSizeBytes !== undefined ? Number(body.publicSizeBytes) : undefined,
    publicFileCount: body.publicFileCount !== undefined ? Number(body.publicFileCount) : undefined,
    diskFreeBytes: body.diskFreeBytes !== undefined ? Number(body.diskFreeBytes) : undefined,
  });

  return res.status(200).json({
    status: "success",
    data: result,
  });
});
