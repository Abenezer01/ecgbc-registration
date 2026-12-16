"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UploadCloud, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "../../lib/utils";

export interface UploadProgressIndicatorProps {
  /** Whether an upload/submit request is currently in flight. */
  isUploading: boolean;
  /** Upload progress from 0 to 100 (or null if unknown/indeterminate). */
  progress?: number | null;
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
 * Shows byte-level transfer progress with a continuous shimmer sweep and
 * transitions smoothly to a server-processing state once all bytes reach 100%.
 */
export function UploadProgressIndicator({
  isUploading,
  progress = null,
  fileCount = 0,
  finalizingLabel = "Processing & saving files...",
  compact = false,
  className,
}: UploadProgressIndicatorProps) {
  const pct =
    typeof progress === "number" && Number.isFinite(progress)
      ? Math.max(0, Math.min(100, Math.round(progress)))
      : 0;
  const isTransferring = fileCount > 0 && pct < 100;
  const isProcessing = !isTransferring;

  const statusText = isTransferring
    ? `Uploading ${fileCount} ${fileCount === 1 ? "file" : "files"}...`
    : finalizingLabel;

  return (
    <AnimatePresence>
      {isUploading && (
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
          className={cn(
            compact
              ? "flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200"
              : "rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-blue-900 shadow-sm dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100",
            className
          )}
        >
          {compact ? (
            <>
              {isProcessing ? (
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
                  {fileCount > 0 && (
                    <span className="tabular-nums text-[11px] font-semibold">
                      {pct}%
                    </span>
                  )}
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-blue-200/80 dark:bg-blue-900/50">
                  <motion.div
                    className="relative h-full overflow-hidden rounded-full bg-blue-600 dark:bg-blue-400"
                    initial={{ width: "8%" }}
                    animate={{ width: fileCount > 0 ? `${Math.max(8, pct)}%` : "100%" }}
                    transition={{ type: "spring", stiffness: 180, damping: 24 }}
                  >
                    <motion.div
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                      animate={{ x: ["-100%", "200%"] }}
                      transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
                    />
                  </motion.div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isProcessing ? (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/60 dark:text-blue-300">
                      {fileCount > 0 && pct === 100 ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 animate-pulse" />
                      )}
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
                    <p className="text-xs text-blue-700/80 dark:text-blue-300/80">
                      {isTransferring
                        ? "Keep this window open until files finish uploading."
                        : "Validating and storing uploaded records on the server..."}
                    </p>
                  </div>
                </div>
                {fileCount > 0 && (
                  <span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-blue-700 dark:bg-blue-900/60 dark:text-blue-200">
                    {pct}%
                  </span>
                )}
              </div>

              <div className="relative h-2 w-full overflow-hidden rounded-full bg-blue-200/80 dark:bg-blue-900/50">
                <motion.div
                  className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-blue-600 dark:from-blue-400 dark:via-indigo-400 dark:to-blue-400"
                  initial={{ width: "8%" }}
                  animate={{ width: fileCount > 0 ? `${Math.max(8, pct)}%` : "100%" }}
                  transition={{ type: "spring", stiffness: 160, damping: 22 }}
                >
                  <motion.div
                    className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                    animate={{ x: ["-100%", "200%"] }}
                    transition={{ repeat: Infinity, duration: 1.15, ease: "linear" }}
                  />
                </motion.div>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
