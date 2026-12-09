"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  HardDrive,
  Database,
  RefreshCw,
  Download,
  ShieldCheck,
  Trash2,
  Play,
  ArrowLeft,
  Server,
  Clock,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  FolderSync,
  Settings2,
  FileText,
} from "lucide-react";
import {
  PageHeader,
  StatCard,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
  Input,
  Label,
  Switch,
  Modal,
  ModalFooter,
  Spinner,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import {
  useBackupHub,
  BackupRunItem,
  LocalSyncRunItem,
} from "@/hooks/useBackupHub";

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function formatRelative(dateStr: string | null | undefined): string {
  if (!dateStr) return "Never";
  const diffMs = Date.now() - new Date(dateStr).getTime();
  if (diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const CRON_PRESETS = [
  { label: "Daily 02:00 AM", value: "0 2 * * *" },
  { label: "Every 12 hours", value: "0 */12 * * *" },
  { label: "Every 6 hours", value: "0 */6 * * *" },
  { label: "Weekly Sunday 02:00", value: "0 2 * * 0" },
];

const PARITY_TABLES: Array<{ key: string; label: string }> = [
  { key: "member", label: "Members" },
  { key: "councilfellowship", label: "Council Fellowships" },
  { key: "file", label: "Uploaded Files" },
  { key: "report", label: "Annual Reports" },
  { key: "registrationrequest", label: "Applications" },
  { key: "staff", label: "Staff Accounts" },
];

export default function BackupHubPage() {
  const { hasPermission } = useAuth();
  const { addToast: toast } = useToast();

  const canView = hasPermission(PERMISSIONS.BACKUP_VIEW);
  const canCreate = hasPermission(PERMISSIONS.BACKUP_CREATE);
  const canDownload = hasPermission(PERMISSIONS.BACKUP_DOWNLOAD);
  const canDelete = hasPermission(PERMISSIONS.BACKUP_DELETE);
  const canManage = hasPermission(PERMISSIONS.BACKUP_MANAGE);
  const canSyncView = hasPermission(PERMISSIONS.SYNC_VIEW);
  const canSyncTrigger = hasPermission(PERMISSIONS.SYNC_TRIGGER);

  const {
    overview,
    runs,
    syncRuns,
    loading,
    error,
    refresh,
    triggerBackup,
    verifyBackup,
    downloadBackup,
    deleteBackup,
    updateConfig,
    requestSync,
  } = useBackupHub();

  const [activeTab, setActiveTab] = useState<"snapshots" | "sync" | "policy">("snapshots");
  const [isTriggering, setIsTriggering] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [runToDelete, setRunToDelete] = useState<BackupRunItem | null>(null);
  const [selectedSyncLog, setSelectedSyncLog] = useState<LocalSyncRunItem | null>(null);
  const [refreshingStorage, setRefreshingStorage] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [policyForm, setPolicyForm] = useState({
    enabled: true,
    scheduleCron: "0 2 * * *",
    dailyRetention: 7,
    weeklyRetention: 4,
    minSizeBytes: 50000,
    alertEmails: "",
    autoBackupBeforeDeploy: true,
  });

  useEffect(() => {
    if (overview?.config) {
      setPolicyForm({
        enabled: overview.config.enabled,
        scheduleCron: overview.config.scheduleCron,
        dailyRetention: overview.config.dailyRetention,
        weeklyRetention: overview.config.weeklyRetention,
        minSizeBytes: overview.config.minSizeBytes,
        alertEmails: overview.config.alertEmails || "",
        autoBackupBeforeDeploy: overview.config.autoBackupBeforeDeploy,
      });
    }
  }, [overview?.config]);

  if (!canView) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-zinc-500">You do not have permission to view the Backup & Sync Hub.</p>
      </div>
    );
  }

  const handleTriggerBackup = async () => {
    try {
      setIsTriggering(true);
      const run = await triggerBackup();
      toast({
        variant: "success",
        title: "Backup Completed",
        description: `${run.filename} (${formatBytes(run.sizeBytes)}) verified.`,
      });
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Backup Failed",
        description: err?.response?.data?.message || "Could not complete backup.",
      });
    } finally {
      setIsTriggering(false);
    }
  };

  const handleVerify = async (run: BackupRunItem) => {
    try {
      setBusyId(run.id);
      await verifyBackup(run.id);
      toast({
        variant: "success",
        title: "Archive Verified",
        description: `${run.filename} passed gzip and SHA-256 verification.`,
      });
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Verification Failed",
        description: err?.response?.data?.message || "Integrity check failed.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (run: BackupRunItem) => {
    try {
      setBusyId(run.id);
      await downloadBackup(run.id, run.filename);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Download Failed",
        description: err?.response?.data?.message || "Could not download backup archive.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!runToDelete) return;
    try {
      setBusyId(runToDelete.id);
      await deleteBackup(runToDelete.id);
      toast({
        variant: "success",
        title: "Backup Deleted",
        description: `Removed ${runToDelete.filename}.`,
      });
      setRunToDelete(null);
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Delete Failed",
        description: err?.response?.data?.message || "Could not delete backup.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshStorage = async () => {
    try {
      setRefreshingStorage(true);
      await refresh(true);
    } finally {
      setRefreshingStorage(false);
    }
  };

  const handleQueueSync = async (command: "SYNC_ALL" | "SYNC_DB" | "SYNC_FILES" | "VERIFY", nodeId?: string) => {
    try {
      setBusyId(command);
      const node = await requestSync(command, nodeId);
      toast({
        variant: "success",
        title: "Sync Command Queued",
        description: `${command} queued for "${node.name}". The local agent will pick it up on its next poll.`,
      });
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Could Not Queue Sync",
        description: err?.response?.data?.message || "No registered local sync node found.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingPolicy(true);
      await updateConfig({
        enabled: policyForm.enabled,
        scheduleCron: policyForm.scheduleCron,
        dailyRetention: Number(policyForm.dailyRetention),
        weeklyRetention: Number(policyForm.weeklyRetention),
        minSizeBytes: Number(policyForm.minSizeBytes),
        alertEmails: policyForm.alertEmails || null,
        autoBackupBeforeDeploy: policyForm.autoBackupBeforeDeploy,
      });
      toast({
        variant: "success",
        title: "Policy Updated",
        description: "Automated backup schedule and retention rules saved.",
      });
    } catch (err: any) {
      toast({
        variant: "error",
        title: "Invalid Policy",
        description: err?.response?.data?.message || "Failed to save backup policy.",
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const copyChecksum = (sha: string) => {
    navigator.clipboard.writeText(sha);
    setCopiedSha(sha);
    setTimeout(() => setCopiedSha(null), 2000);
  };

  const latestBackup = overview?.latestBackup;
  const primaryNode = overview?.nodes?.[0] || null;
  const isStandby = overview?.instanceRole === "standby" || process.env.NEXT_PUBLIC_INSTANCE_ROLE === "standby";

  const latestAgeHours = latestBackup
    ? (Date.now() - new Date(latestBackup.createdAt).getTime()) / 3_600_000
    : Infinity;

  const hasParityDrift =
    primaryNode?.localDbRowCounts && overview?.liveRowCounts
      ? PARITY_TABLES.some(
          (t) =>
            (overview.liveRowCounts[t.key] ?? 0) !==
            (primaryNode.localDbRowCounts?.[t.key] ?? -1)
        )
      : false;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Settings
        </Link>

        <PageHeader
          title="Backup & Sync Controlling Hub"
          description="Monitor VPS database snapshots, verify public document storage, and orchestrate local standby synchronization."
          actions={
            <div className="flex items-center gap-2">
              <Badge variant={isStandby ? "warning" : "info"}>
                {isStandby ? "Local Standby Node" : "Production Primary"}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefreshStorage}
                loading={refreshingStorage}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Refresh
              </Button>
              {canCreate && !isStandby && (
                <Button size="sm" onClick={handleTriggerBackup} loading={isTriggering}>
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  Backup Now
                </Button>
              )}
            </div>
          }
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <XCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !overview ? (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          {/* ── Top KPI Cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Latest VPS DB Backup"
              value={latestBackup ? formatRelative(latestBackup.createdAt) : "None"}
              icon={<Database className="h-5 w-5" />}
              trend={
                latestBackup
                  ? {
                      value: latestAgeHours <= 26 ? "Healthy" : "Stale (>26h)",
                      positive: latestAgeHours <= 26,
                    }
                  : { value: "No snapshots", positive: false }
              }
              description={latestBackup ? formatBytes(latestBackup.sizeBytes) : "Run first backup"}
            />

            <StatCard
              title="Public File Storage"
              value={formatBytes(overview?.storage.totalBytes)}
              icon={<HardDrive className="h-5 w-5" />}
              description={`${overview?.storage.totalFiles.toLocaleString() ?? 0} files · ${
                overview?.storage.diskFreeBytes !== null
                  ? `${formatBytes(overview?.storage.diskFreeBytes)} free`
                  : "disk unknown"
              }`}
            />

            <StatCard
              title="Local Standby Node"
              value={
                primaryNode
                  ? primaryNode.status === "SYNCING"
                    ? "Syncing..."
                    : primaryNode.isStale
                    ? "Offline / Stale"
                    : "Connected"
                  : "Not Linked"
              }
              icon={<FolderSync className="h-5 w-5" />}
              trend={
                primaryNode
                  ? {
                      value: hasParityDrift ? "Drift detected" : "Synced",
                      positive: !hasParityDrift && primaryNode.lastSyncStatus === "COMPLETED",
                    }
                  : undefined
              }
              description={
                primaryNode?.lastSyncAt
                  ? `Last sync ${formatRelative(primaryNode.lastSyncAt)}`
                  : "Awaiting local script check-in"
              }
            />

            <StatCard
              title="Backup Policy"
              value={overview?.config.enabled ? "Active" : "Paused"}
              icon={<Clock className="h-5 w-5" />}
              description={`Cron: ${overview?.config.scheduleCron ?? "0 2 * * *"} · ${
                overview?.config.dailyRetention ?? 7
              }D / ${overview?.config.weeklyRetention ?? 4}W`}
            />
          </div>

          {/* ── Tab Switcher ── */}
          <div className="flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800">
            {[
              { id: "snapshots", label: "Snapshots & Storage", icon: Database },
              ...(canSyncView ? [{ id: "sync", label: "Local Instance Sync", icon: FolderSync }] : []),
              ...(canManage ? [{ id: "policy", label: "Schedule & Retention", icon: Settings2 }] : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={cn(
                    "inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
                    active
                      ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
                      : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* ── TAB 1: Snapshots & Storage ── */}
          {activeTab === "snapshots" && (
            <div className="space-y-6">
              {/* Storage Breakdown */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Document Storage Breakdown (`public/`)</CardTitle>
                  <CardDescription>
                    Incrementally mirrored from VPS to the local warm-standby host via rclone over SFTP.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {Object.entries(overview?.storage.breakdown || {}).map(([folder, stats]) => (
                      <div
                        key={folder}
                        className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50/50 dark:bg-zinc-900/50"
                      >
                        <p className="text-xs font-mono text-zinc-500">{folder}</p>
                        <p className="text-xl font-bold text-zinc-900 dark:text-white mt-1">
                          {formatBytes(stats.bytes)}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {stats.files.toLocaleString()} files
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Snapshots Table */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base">Database Backup Snapshots</CardTitle>
                      <CardDescription>
                        Compressed MySQL 8 dumps with SHA-256 checksums stored in{" "}
                        <code className="text-xs">{overview?.backupDir}</code>
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">{overview?.stats.totalRuns ?? 0} total</Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-y border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-left text-xs font-medium text-zinc-500 uppercase">
                        <tr>
                          <th className="px-4 py-3">Archive</th>
                          <th className="px-4 py-3">Type</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Size</th>
                          <th className="px-4 py-3">Duration</th>
                          <th className="px-4 py-3">SHA-256</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {runs.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                              No backups recorded yet. Click <strong>Backup Now</strong> to create the first verified snapshot.
                            </td>
                          </tr>
                        ) : (
                          runs.map((run) => (
                            <tr key={run.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                              <td className="px-4 py-3">
                                <p className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                  {run.filename}
                                </p>
                                <p className="text-xs text-zinc-500">
                                  {new Date(run.createdAt).toLocaleString()}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant="outline">{run.type}</Badge>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  {run.status === "COMPLETED" ? (
                                    <Badge variant="success">
                                      <CheckCircle2 className="h-3 w-3 mr-1" />
                                      Completed
                                    </Badge>
                                  ) : run.status === "FAILED" ? (
                                    <Badge variant="danger" title={run.errorMessage || ""}>
                                      <XCircle className="h-3 w-3 mr-1" />
                                      Failed
                                    </Badge>
                                  ) : (
                                    <Badge variant="warning">{run.status}</Badge>
                                  )}
                                  {run.verifiedAt && (
                                    <span title={`Verified ${new Date(run.verifiedAt).toLocaleString()}`}>
                                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                                {formatBytes(run.sizeBytes)}
                              </td>
                              <td className="px-4 py-3 text-zinc-500">
                                {formatDuration(run.durationMs)}
                              </td>
                              <td className="px-4 py-3">
                                {run.sha256 ? (
                                  <button
                                    onClick={() => copyChecksum(run.sha256!)}
                                    className="inline-flex items-center gap-1 font-mono text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                                    title={run.sha256}
                                  >
                                    {run.sha256.slice(0, 12)}…
                                    {copiedSha === run.sha256 ? (
                                      <Check className="h-3 w-3 text-emerald-500" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                ) : (
                                  <span className="text-xs text-zinc-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {canCreate && run.status === "COMPLETED" && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyId === run.id}
                                      onClick={() => handleVerify(run)}
                                      title="Verify gzip + SHA-256"
                                    >
                                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                    </Button>
                                  )}
                                  {canDownload && run.status === "COMPLETED" && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyId === run.id}
                                      onClick={() => handleDownload(run)}
                                      title="Download .sql.gz"
                                    >
                                      <Download className="h-4 w-4 text-blue-600" />
                                    </Button>
                                  )}
                                  {canDelete && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyId === run.id || latestBackup?.id === run.id}
                                      onClick={() => setRunToDelete(run)}
                                      title={
                                        latestBackup?.id === run.id
                                          ? "Latest snapshot is protected"
                                          : "Delete snapshot"
                                      }
                                    >
                                      <Trash2 className="h-4 w-4 text-red-500" />
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* ── TAB 2: Local Instance Sync & Parity ── */}
          {activeTab === "sync" && canSyncView && (
            <div className="space-y-6">
              {/* Registered Nodes */}
              <div className="grid grid-cols-1 gap-4">
                {(!overview?.nodes || overview.nodes.length === 0) ? (
                  <Card>
                    <CardContent className="p-8 text-center space-y-3">
                      <Server className="h-10 w-10 text-zinc-400 mx-auto" />
                      <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                        No Local Standby Instance Linked Yet
                      </h3>
                      <p className="text-sm text-zinc-500 max-w-lg mx-auto">
                        Create an API Key with the <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">backup:sync</code> scope in{" "}
                        <Link href="/settings/api-keys" className="text-blue-600 underline">
                          API Keys
                        </Link>{" "}
                        and run <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">sync-from-vps.ps1</code> on the local server to register it here.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  overview.nodes.map((node) => (
                    <Card key={node.id}>
                      <CardHeader>
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center">
                              <Server className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <CardTitle className="text-base">{node.name}</CardTitle>
                                <Badge
                                  variant={
                                    node.status === "SYNCING"
                                      ? "info"
                                      : node.isStale
                                      ? "warning"
                                      : node.status === "ERROR"
                                      ? "danger"
                                      : "success"
                                  }
                                >
                                  {node.status === "SYNCING"
                                    ? "Syncing"
                                    : node.isStale
                                    ? "Heartbeat Stale"
                                    : node.status}
                                </Badge>
                                {node.pendingCommand !== "NONE" && (
                                  <Badge variant="warning">Queued: {node.pendingCommand}</Badge>
                                )}
                              </div>
                              <CardDescription>
                                {node.hostLabel || "Local Windows Host"} · Last heartbeat{" "}
                                {formatRelative(node.lastHeartbeatAt)} · Last sync{" "}
                                {formatRelative(node.lastSyncAt)}
                              </CardDescription>
                            </div>
                          </div>

                          {canSyncTrigger && !isStandby && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                disabled={busyId !== null}
                                onClick={() => handleQueueSync("SYNC_ALL", node.id)}
                              >
                                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                                Sync All
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId !== null}
                                onClick={() => handleQueueSync("SYNC_DB", node.id)}
                              >
                                DB Only
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId !== null}
                                onClick={() => handleQueueSync("SYNC_FILES", node.id)}
                              >
                                Files Only
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId !== null}
                                onClick={() => handleQueueSync("VERIFY", node.id)}
                              >
                                Verify
                              </Button>
                            </div>
                          )}
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
                            <p className="text-xs text-zinc-500">Latest Restored Dump</p>
                            <p className="font-mono text-xs font-medium mt-1 truncate">
                              {node.lastBackupFilename || "—"}
                            </p>
                          </div>
                          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
                            <p className="text-xs text-zinc-500">Local `public/` Mirror</p>
                            <p className="font-semibold mt-1">
                              {formatBytes(node.publicSizeBytes)} ({node.publicFileCount.toLocaleString()} files)
                            </p>
                          </div>
                          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
                            <p className="text-xs text-zinc-500">Local Disk Free</p>
                            <p className="font-semibold mt-1">{formatBytes(node.diskFreeBytes)}</p>
                          </div>
                        </div>

                        {/* DB Parity Table */}
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                            Database Row-Count Parity (Primary vs Local Standby)
                          </p>
                          <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                            <table className="w-full text-sm">
                              <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-xs text-zinc-500 uppercase">
                                <tr>
                                  <th className="px-3 py-2 text-left">Table</th>
                                  <th className="px-3 py-2 text-right">Primary VPS</th>
                                  <th className="px-3 py-2 text-right">Local Standby</th>
                                  <th className="px-3 py-2 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                {PARITY_TABLES.map((t) => {
                                  const vpsCount = overview.liveRowCounts?.[t.key] ?? 0;
                                  const localCount = node.localDbRowCounts?.[t.key];
                                  const match = localCount !== undefined && localCount === vpsCount;
                                  return (
                                    <tr key={t.key}>
                                      <td className="px-3 py-2 font-medium">{t.label}</td>
                                      <td className="px-3 py-2 text-right font-mono">{vpsCount.toLocaleString()}</td>
                                      <td className="px-3 py-2 text-right font-mono">
                                        {localCount !== undefined ? localCount.toLocaleString() : "—"}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        {localCount === undefined ? (
                                          <Badge variant="secondary">Pending</Badge>
                                        ) : match ? (
                                          <Badge variant="success">Match</Badge>
                                        ) : (
                                          <Badge variant="warning">
                                            {localCount - vpsCount > 0 ? `+${localCount - vpsCount}` : localCount - vpsCount}
                                          </Badge>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>

              {/* Sync Run History */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Synchronization Run History</CardTitle>
                  <CardDescription>Recent DB restore and `rclone` file sync executions from the local standby host.</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-y border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-left text-xs font-medium text-zinc-500 uppercase">
                        <tr>
                          <th className="px-4 py-3">Started</th>
                          <th className="px-4 py-3">Mode</th>
                          <th className="px-4 py-3">Trigger</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Files Synced / Archived</th>
                          <th className="px-4 py-3">Duration</th>
                          <th className="px-4 py-3 text-right">Log</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {syncRuns.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                              No local sync runs reported yet.
                            </td>
                          </tr>
                        ) : (
                          syncRuns.map((sr) => (
                            <tr key={sr.id}>
                              <td className="px-4 py-3 text-xs">
                                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                  {new Date(sr.startedAt).toLocaleString()}
                                </p>
                                <p className="font-mono text-zinc-500">{sr.backupFilename || "—"}</p>
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant="outline">{sr.mode}</Badge>
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-500">{sr.trigger}</td>
                              <td className="px-4 py-3">
                                <Badge
                                  variant={
                                    sr.status === "COMPLETED"
                                      ? "success"
                                      : sr.status === "FAILED"
                                      ? "danger"
                                      : "info"
                                  }
                                >
                                  {sr.status}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                {sr.filesTransferred} copied · {sr.filesArchived} archived (
                                {formatBytes(sr.bytesTransferred)})
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-500">
                                {formatDuration(sr.durationMs)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {(sr.logSummary || sr.errorMessage) && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setSelectedSyncLog(sr)}
                                  >
                                    <FileText className="h-4 w-4" />
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* ── TAB 3: Schedule & Retention Policy ── */}
          {activeTab === "policy" && canManage && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Automated Backup Schedule & Retention</CardTitle>
                <CardDescription>
                  Changes apply dynamically to the VPS backup scheduler without restarting containers.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSavePolicy} className="space-y-6 max-w-2xl">
                  <div className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 p-4">
                    <div>
                      <p className="text-sm font-medium">Enable Scheduled Backups</p>
                      <p className="text-xs text-zinc-500">
                        Automatically dump and verify the production database on the configured cron schedule.
                      </p>
                    </div>
                    <Switch
                      checked={policyForm.enabled}
                      onCheckedChange={(checked) => setPolicyForm((p) => ({ ...p, enabled: checked }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Cron Schedule (Server Time / UTC in container)</Label>
                    <Input
                      value={policyForm.scheduleCron}
                      onChange={(e) => setPolicyForm((p) => ({ ...p, scheduleCron: e.target.value }))}
                      placeholder="0 2 * * *"
                    />
                    <div className="flex flex-wrap gap-2 pt-1">
                      {CRON_PRESETS.map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setPolicyForm((p) => ({ ...p, scheduleCron: preset.value }))}
                          className="text-xs px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label>Daily Retention (count)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={policyForm.dailyRetention}
                        onChange={(e) =>
                          setPolicyForm((p) => ({ ...p, dailyRetention: Number(e.target.value) }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Weekly Sunday Retention</Label>
                      <Input
                        type="number"
                        min={0}
                        max={104}
                        value={policyForm.weeklyRetention}
                        onChange={(e) =>
                          setPolicyForm((p) => ({ ...p, weeklyRetention: Number(e.target.value) }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Min Valid Size (bytes)</Label>
                      <Input
                        type="number"
                        min={100}
                        value={policyForm.minSizeBytes}
                        onChange={(e) =>
                          setPolicyForm((p) => ({ ...p, minSizeBytes: Number(e.target.value) }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Failure Alert Emails (comma-separated)</Label>
                    <Input
                      value={policyForm.alertEmails}
                      onChange={(e) => setPolicyForm((p) => ({ ...p, alertEmails: e.target.value }))}
                      placeholder="ops@ecgbc.org, admin@ecgbc.org"
                    />
                    <p className="text-xs text-zinc-500">
                      Requires `SMTP_USER` and `SMTP_PASS` configured on the backend container.
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 p-4">
                    <div>
                      <p className="text-sm font-medium">Pre-Deploy Safety Backup</p>
                      <p className="text-xs text-zinc-500">
                        Automatically take a snapshot before `deploy.yml` applies schema updates.
                      </p>
                    </div>
                    <Switch
                      checked={policyForm.autoBackupBeforeDeploy}
                      onCheckedChange={(checked) =>
                        setPolicyForm((p) => ({ ...p, autoBackupBeforeDeploy: checked }))
                      }
                    />
                  </div>

                  <Button type="submit" loading={savingPolicy}>
                    Save Backup Policy
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Delete Snapshot Modal */}
      <Modal
        open={Boolean(runToDelete)}
        onClose={() => setRunToDelete(null)}
        title="Delete Backup Snapshot"
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Are you sure you want to permanently delete{" "}
          <span className="font-mono font-semibold">{runToDelete?.filename}</span> from the VPS?
          Local archived copies are not deleted.
        </p>
        <ModalFooter>
          <Button variant="outline" onClick={() => setRunToDelete(null)}>
            Cancel
          </Button>
          <Button variant="destructive" loading={busyId === runToDelete?.id} onClick={handleDeleteConfirm}>
            Delete Archive
          </Button>
        </ModalFooter>
      </Modal>

      {/* Sync Run Log Modal */}
      <Modal
        open={Boolean(selectedSyncLog)}
        onClose={() => setSelectedSyncLog(null)}
        title={`Sync Log — ${selectedSyncLog?.mode || ""}`}
      >
        <div className="space-y-3">
          {selectedSyncLog?.errorMessage && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
              {selectedSyncLog.errorMessage}
            </div>
          )}
          <pre className="max-h-80 overflow-auto rounded-lg bg-zinc-950 text-zinc-100 p-3 text-xs font-mono whitespace-pre-wrap">
            {selectedSyncLog?.logSummary || "No log summary captured."}
          </pre>
        </div>
        <ModalFooter>
          <Button variant="outline" onClick={() => setSelectedSyncLog(null)}>
            Close
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
