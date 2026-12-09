import { useState, useEffect, useCallback } from "react";
import api from "@/lib/api";

export interface BackupConfigItem {
  id: string;
  enabled: boolean;
  scheduleCron: string;
  dailyRetention: number;
  weeklyRetention: number;
  minSizeBytes: number;
  alertEmails: string | null;
  autoBackupBeforeDeploy: boolean;
  updatedAt: string;
}

export interface BackupRunItem {
  id: string;
  filename: string;
  type: "SCHEDULED" | "MANUAL" | "PRE_DEPLOY" | "IMPORTED" | string;
  triggerSource: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | string;
  sizeBytes: number;
  sha256: string | null;
  dbRowCounts: Record<string, number> | null;
  durationMs: number | null;
  errorMessage: string | null;
  triggeredBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface LocalSyncNodeItem {
  id: string;
  name: string;
  hostLabel: string | null;
  status: "ONLINE" | "SYNCING" | "OFFLINE" | "ERROR" | string;
  isStale?: boolean;
  pendingCommand: string;
  pendingRequestedAt: string | null;
  lastHeartbeatAt: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastBackupFilename: string | null;
  localDbRowCounts: Record<string, number> | null;
  publicSizeBytes: number;
  publicFileCount: number;
  diskFreeBytes: number;
}

export interface LocalSyncRunItem {
  id: string;
  nodeId: string;
  mode: string;
  trigger: string;
  status: string;
  backupFilename: string | null;
  filesTransferred: number;
  filesArchived: number;
  bytesTransferred: number;
  durationMs: number | null;
  logSummary: string | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  node?: {
    id: string;
    name: string;
    hostLabel: string | null;
  };
}

export interface BackupOverviewData {
  instanceRole: "primary" | "standby";
  backupDir: string;
  config: BackupConfigItem;
  latestBackup: BackupRunItem | null;
  stats: {
    totalRuns: number;
    failedLast7d: number;
  };
  storage: {
    publicDir: string;
    totalBytes: number;
    totalFiles: number;
    breakdown: Record<string, { files: number; bytes: number }>;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
  };
  liveRowCounts: Record<string, number>;
  nodes: LocalSyncNodeItem[];
  recentSyncRuns: LocalSyncRunItem[];
}

export function useBackupHub() {
  const [overview, setOverview] = useState<BackupOverviewData | null>(null);
  const [runs, setRuns] = useState<BackupRunItem[]>([]);
  const [syncRuns, setSyncRuns] = useState<LocalSyncRunItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (refreshStorage = false) => {
    try {
      setError(null);
      const [overviewRes, runsRes, syncRunsRes] = await Promise.all([
        api.get(`/backups/overview${refreshStorage ? "?refresh=true" : ""}`),
        api.get("/backups/runs?limit=25"),
        api.get("/backups/sync/runs?limit=20").catch(() => ({ data: { data: { runs: [] } } })),
      ]);

      setOverview(overviewRes.data?.data || null);
      setRuns(runsRes.data?.data?.runs || []);
      setSyncRuns(syncRunsRes.data?.data?.runs || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to load backup & sync hub data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  const triggerBackup = async () => {
    const res = await api.post("/backups/trigger");
    await fetchAll(false);
    return res.data?.data as BackupRunItem;
  };

  const verifyBackup = async (id: string) => {
    const res = await api.post(`/backups/runs/${id}/verify`);
    await fetchAll(false);
    return res.data?.data as BackupRunItem;
  };

  const downloadBackup = async (id: string, filename: string) => {
    const res = await api.get(`/backups/runs/${id}/download`, {
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const deleteBackup = async (id: string) => {
    await api.delete(`/backups/runs/${id}`);
    await fetchAll(false);
  };

  const updateConfig = async (payload: Partial<BackupConfigItem>) => {
    const res = await api.put("/backups/config", payload);
    await fetchAll(false);
    return res.data?.data as BackupConfigItem;
  };

  const requestSync = async (command: "SYNC_ALL" | "SYNC_DB" | "SYNC_FILES" | "VERIFY", nodeId?: string) => {
    const res = await api.post("/backups/sync/request", { command, nodeId });
    await fetchAll(false);
    return res.data?.data as LocalSyncNodeItem;
  };

  return {
    overview,
    runs,
    syncRuns,
    loading,
    error,
    refresh: fetchAll,
    triggerBackup,
    verifyBackup,
    downloadBackup,
    deleteBackup,
    updateConfig,
    requestSync,
  };
}
