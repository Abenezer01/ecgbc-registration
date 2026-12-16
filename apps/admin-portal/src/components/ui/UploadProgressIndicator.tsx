"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UploadCloud, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "../../lib/utils";
import {
  formatTransferBytes,
  formatTransferSpeed,
  type UploadProgressSnapshot,
} from "../../lib/upload-progress";

export interface UploadProgressIndicatorProps {
  /** Whether an upload/submit request is currently active. */
  isUploading: boolean;
  /** Optional explicit completed state for brief visual confirmation before modal closes. */
  isCompleted?: boolean;
  /** Upload progress from 0 to 100 (fallback when `telemetry` is omitted). */
  progress?: number | null;
  /** Rich byte-level telemetry snapshot reported by Axios `onUploadProgress`. */
  telemetry?: UploadProgressSnapshot | null;
  /** Total number of attached files being transferred. */
  fileCount?: number;
  /** Optional custom status message shown while finalizing after bytes finish sending. */
  finalizingLabel?: string;
  /** Compact inline layout suitable for sticky drawer/modal footers. */
  compact?: boolean;
  className?: string;
}

/**
 * Animated upload progress banner & bar powered by Framer Motion.
 * Displays live percentage, transferred/total MB, upload speed, shimmer sweep,
 * and smooth stage transitions from transfer to server processing & completion.
 */
export function UploadProgressIndicator({
  isUploading,
  isCompleted = false,
  progress = null,
  telemetry = null,
  fileCount = 0,
  finalizingLabel = "Processing & saving files...",
  compact = false,
  className,
}: UploadProgressIndicatorProps) {
  const rawPct = telemetry ? telemetry.percent : progress;
  const pct =
    typeof rawPct === "number" && Number.isFinite(rawPct)
      ? Math.max(0, Math.min(100, Math.round(rawPct)))
      : 0;
  const isTransferring = !isCompleted && fileCount > 0 && pct < 100;
  const isProcessing = !isCompleted && !isTransferring;
  const speedText =
    isTransferring && telemetry ? formatTransferSpeed(telemetry.speedBytesPerSec) : null;
  const bytesSummary =
    telemetry && telemetry.totalBytes > 0
      ? `${formatTransferBytes(telemetry.loadedBytes)} / ${formatTransferBytes(telemetry.totalBytes)}`
      : null;

  const statusText = isCompleted
    ? "Uploaded successfully"
    : isTransferring
      ? `Uploading ${fileCount} ${fileCount === 1 ? "file" : "files"}...`
      : finalizingLabel;

  const show = isUploading || isCompleted;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
          className={cn(
            compact
              ? isCompleted
                ? "flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200"
              : isCompleted
                ? "rounded-xl border border-emerald-200 bg-emerald-50/85 p-3.5 text-emerald-900 shadow-sm dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
                : "rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-blue-900 shadow-sm dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100",
            className
          )}
        >
          {compact ? (
            <>
              {isCompleted ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : isProcessing ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
              ) : (
                <motion.div
                  animate={{ y: [0, -2.5, 0] }}
                  transition={{ repeat: Infinity, duration: 1.1, ease: "easeInOut" }}
                  className="shrink-0"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                </motion.div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span className="truncate">{statusText}</span>
                  {(fileCount > 0 || isCompleted) && (
                    <span className="tabular-nums text-[11px] font-semibold">
                      {isCompleted ? "100%" : `${pct}%`}
                    </span>
                  )}
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-blue-200/80 dark:bg-blue-900/50">
                  <motion.div
                    className={cn(
                      "relative h-full overflow-hidden rounded-full",
                      isCompleted ? "bg-emerald-600 dark:bg-emerald-400" : "bg-blue-600 dark:bg-blue-400"
                    )}
                    initial={{ width: "8%" }}
                    animate={{ width: isCompleted || fileCount === 0 ? "100%" : `${Math.max(8, pct)}%` }}
                    transition={{ type: "spring", stiffness: 180, damping: 24 }}
                  >
                    {!isCompleted && (
                      <motion.div
                        className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                        animate={{ x: ["-100%", "200%"] }}
                        transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
                      />
                    )}
                  </motion.div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isCompleted ? (
                    <motion.div
                      initial={{ scale: 0.7 }}
                      animate={{ scale: 1 }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </motion.div>
                  ) : isProcessing ? (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/60 dark:text-blue-300">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  ) : (
                    <motion.div
                      animate={{ y: [0, -3, 0] }}
                      transition={{ repeat: Infinity, duration: 1.15, ease: "easeInOut" }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/60 dark:text-blue-300"
                    >
                      <UploadCloud className="h-4 w-4" />
                    </motion.div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{statusText}</p>
                    <p className="truncate text-xs opacity-80">
                      {isCompleted
                        ? "Files saved and confirmed."
                        : isTransferring
                          ? [bytesSummary, speedText].filter(Boolean).join(" · ") ||
                            "Keep this window open until transfer finishes."
                          : bytesSummary
                            ? `${bytesSummary} transferred · Validating on server...`
                            : "Validating and storing uploaded records on the server..."}
                    </p>
                  </div>
                </div>
                {(fileCount > 0 || isCompleted) && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums",
                      isCompleted
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200"
                        : "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-200"
                    )}
                  >
                    {isCompleted ? "100%" : `${pct}%`}
                  </span>
                )}
              </div>

              <div className="relative h-2 w-full overflow-hidden rounded-full bg-blue-200/75 dark:bg-blue-900/50">
                <motion.div
                  className={cn(
                    "relative h-full overflow-hidden rounded-full",
                    isCompleted
                      ? "bg-emerald-500"
                      : "bg-gradient-to-r from-blue-600 via-indigo-500 to-blue-600 dark:from-blue-400 dark:via-indigo-400 dark:to-blue-400"
                  )}
                  initial={{ width: "8%" }}
                  animate={{ width: isCompleted || fileCount === 0 ? "100%" : `${Math.max(8, pct)}%` }}
                  transition={{ type: "spring", stiffness: 160, damping: 22 }}
                >
                  {!isCompleted && (
                    <motion.div
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                      animate={{ x: ["-100%", "200%"] }}
                      transition={{ repeat: Infinity, duration: 1.15, ease: "linear" }}
                    />
                  )}
                </motion.div>
              </div>

              {fileCount > 0 && (
                <div className="flex items-center gap-3 text-[11px] font-medium opacity-85">
                  <span className={cn("inline-flex items-center gap-1", !isTransferring && "text-emerald-700 dark:text-emerald-300")}>
                    {!isTransferring ? <CheckCircle2 className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />}
                    1. Upload files
                  </span>
                  <span className="opacity-40">→</span>
                  <span className={cn("inline-flex items-center gap-1", isCompleted && "text-emerald-700 dark:text-emerald-300")}>
                    {isCompleted ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : isProcessing ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
                    ) : null}
                    2. Save record
                  </span>
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
