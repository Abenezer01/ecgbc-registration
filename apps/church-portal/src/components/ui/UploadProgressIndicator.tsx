"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatTransferBytes,
  formatTransferSpeed,
  type UploadProgressSnapshot,
} from "@/lib/upload-progress";

export interface UploadProgressIndicatorProps {
  isUploading: boolean;
  isCompleted?: boolean;
  progress?: number | null;
  telemetry?: UploadProgressSnapshot | null;
  fileCount: number;
  finalizingLabel?: string;
  compact?: boolean;
  tone?: "indigo" | "amber";
  className?: string;
}

export function UploadProgressIndicator({
  isUploading,
  isCompleted = false,
  progress = null,
  telemetry = null,
  fileCount,
  finalizingLabel = "Saving record...",
  compact = false,
  tone = "indigo",
  className,
}: UploadProgressIndicatorProps) {
  const hasFiles = fileCount > 0;
  const rawPct = typeof telemetry?.percent === "number" ? telemetry.percent : progress;
  const clamped = isCompleted
    ? 100
    : typeof rawPct === "number"
      ? Math.max(0, Math.min(100, Math.round(rawPct)))
      : 0;
  const isFinalizing = !isCompleted && (!hasFiles || clamped >= 100);
  const transferLabel =
    telemetry && telemetry.totalBytes > 0
      ? `${formatTransferBytes(telemetry.loadedBytes)} / ${formatTransferBytes(telemetry.totalBytes)}`
      : null;
  const speedLabel = telemetry ? formatTransferSpeed(telemetry.speedBytesPerSec) : null;

  const isAmber = tone === "amber";
  const boxTone = isCompleted
    ? "border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
    : isAmber
      ? "border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100"
      : "border-indigo-200 bg-indigo-50/90 text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100";

  const iconTone = isCompleted
    ? "text-emerald-600 dark:text-emerald-400"
    : isAmber
      ? "text-amber-600 dark:text-amber-400"
      : "text-indigo-600 dark:text-indigo-400";

  const pillTone = isCompleted
    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
    : isAmber
      ? "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
      : "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200";

  const trackTone = isCompleted
    ? "bg-emerald-200/80 dark:bg-emerald-900/50"
    : isAmber
      ? "bg-amber-200/80 dark:bg-amber-900/50"
      : "bg-indigo-200/80 dark:bg-indigo-900/50";

  const fillTone = isCompleted
    ? "bg-emerald-500"
    : isAmber
      ? "bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500"
      : "bg-gradient-to-r from-indigo-500 via-blue-500 to-indigo-500";

  const subtleTone = isCompleted
    ? "text-emerald-700/85 dark:text-emerald-300/85"
    : isAmber
      ? "text-amber-700/80 dark:text-amber-300/80"
      : "text-indigo-700/80 dark:text-indigo-300/80";

  const stageLabel = isCompleted
    ? "Uploaded successfully"
    : hasFiles && !isFinalizing
      ? `Uploading ${fileCount} ${fileCount === 1 ? "file" : "files"}...`
      : finalizingLabel;

  const subLabel = isCompleted
    ? transferLabel
      ? `${transferLabel} transferred.`
      : "Documents received by the server."
    : hasFiles && !isFinalizing
      ? [transferLabel, speedLabel].filter(Boolean).join(" · ") || "Sending files securely..."
      : "Processing request on the server.";

  return (
    <AnimatePresence>
      {(isUploading || isCompleted) && (
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className={cn(
            "rounded-xl border shadow-sm transition-colors",
            compact ? "px-3 py-2" : "p-3.5",
            boxTone,
            className
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {isCompleted ? (
                <motion.div
                  initial={{ scale: 0.6 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 18 }}
                >
                  <CheckCircle2 className={cn("h-4 w-4 shrink-0", iconTone)} />
                </motion.div>
              ) : isFinalizing ? (
                <Loader2 className={cn("h-4 w-4 shrink-0 animate-spin", iconTone)} />
              ) : (
                <motion.div
                  animate={{ y: [0, -3, 0] }}
                  transition={{ repeat: Infinity, duration: 1.1, ease: "easeInOut" }}
                >
                  <UploadCloud className={cn("h-4 w-4 shrink-0", iconTone)} />
                </motion.div>
              )}

              <div className="min-w-0">
                <p className={cn("font-semibold truncate", compact ? "text-xs" : "text-sm")}>
                  {stageLabel}
                </p>
                {!compact && <p className={cn("text-xs truncate", subtleTone)}>{subLabel}</p>}
              </div>
            </div>

            {hasFiles && (
              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums transition-colors",
                  pillTone
                )}
              >
                {clamped}%
              </span>
            )}
          </div>

          <div
            className={cn(
              "relative w-full overflow-hidden rounded-full",
              compact ? "mt-1.5 h-1.5" : "mt-2.5 h-2",
              trackTone
            )}
          >
            <motion.div
              className={cn("relative h-full overflow-hidden rounded-full", fillTone)}
              initial={{ width: "8%" }}
              animate={{
                width: isCompleted ? "100%" : hasFiles ? `${Math.max(8, clamped)}%` : "100%",
              }}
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

          {!compact && hasFiles && (
            <div className="mt-2 flex items-center justify-between text-[11px] font-medium">
              <div className="flex items-center gap-3">
                <span className={cn("inline-flex items-center gap-1", !isFinalizing ? "font-semibold" : subtleTone)}>
                  <CheckCircle2 className={cn("h-3 w-3", isFinalizing || isCompleted ? "text-emerald-500" : "opacity-40")} />
                  1. Upload files
                </span>
                <span className={cn("inline-flex items-center gap-1", isFinalizing || isCompleted ? "font-semibold" : subtleTone)}>
                  {isCompleted ? (
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  ) : isFinalizing ? (
                    <Loader2 className={cn("h-3 w-3 animate-spin", iconTone)} />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full border border-current opacity-40" />
                  )}
                  2. Save record
                </span>
              </div>
              {speedLabel && !isFinalizing && !isCompleted && (
                <span className={cn("tabular-nums", subtleTone)}>{speedLabel}</span>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
