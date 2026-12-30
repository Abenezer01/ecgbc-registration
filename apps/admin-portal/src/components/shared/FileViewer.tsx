"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Button } from "@/components/ui";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Sparkles,
  Zap,
  AlertCircle,
} from "lucide-react";
import {
  fetchProtectedFileCached,
  getCachedFile,
  isApiProtectedFileUrl,
  prefetchFilePreview,
  type CachedFileEntry,
  type FileLoadProgress,
  type PreviewMode,
} from "@/lib/file-preview-cache";
import { withFileQueryParam } from "@/lib/file-url";

export interface FileViewerItem {
  url: string;
  name: string;
  subtitle?: string;
}

interface FileViewerProps {
  open: boolean;
  onClose: () => void;
  fileUrl: string | null;
  fileName?: string | null;
  /** Optional list of files for instant Next/Previous stepping & prefetching */
  items?: FileViewerItem[];
  initialIndex?: number;
}

function formatBytesCompact(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileType(name?: string | null, mimeType?: string): "pdf" | "image" | "unknown" {
  if (mimeType) {
    if (mimeType.includes("pdf")) return "pdf";
    if (mimeType.startsWith("image/")) return "image";
  }
  if (!name) return "unknown";
  const cleanName = name.split(/[?#]/)[0];
  const ext = cleanName.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext || "")) return "image";
  return "unknown";
}

export function FileViewer({
  open,
  onClose,
  fileUrl,
  fileName,
  items,
  initialIndex = 0,
}: FileViewerProps) {
  const resolvedItems: FileViewerItem[] = useMemo(() => {
    if (items && items.length > 0) return items;
    if (fileUrl) return [{ url: fileUrl, name: fileName || "Document" }];
    return [];
  }, [items, fileUrl, fileName]);

  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [qualityMode, setQualityMode] = useState<PreviewMode>("preview");
  const [loadedEntry, setLoadedEntry] = useState<CachedFileEntry | null>(null);
  const [progress, setProgress] = useState<FileLoadProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Sync activeIndex when modal opens or caller changes target
  useEffect(() => {
    if (!open) return;
    const bounded = Math.min(Math.max(0, initialIndex), Math.max(0, resolvedItems.length - 1));
    setActiveIndex(bounded);
    setQualityMode("preview");
  }, [open, initialIndex, fileUrl, resolvedItems.length]);

  const currentItem = resolvedItems[activeIndex] ?? null;
  const activeUrl = currentItem?.url ?? null;
  const activeName = currentItem?.name ?? fileName ?? "File Viewer";
  const activeSubtitle = currentItem?.subtitle;

  const isDirectLocal = Boolean(
    activeUrl && (activeUrl.startsWith("blob:") || activeUrl.startsWith("data:") || !isApiProtectedFileUrl(activeUrl))
  );

  // Keyboard navigation between documents in queue
  useEffect(() => {
    if (!open || resolvedItems.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && activeIndex > 0) {
        e.preventDefault();
        setQualityMode("preview");
        setActiveIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === "ArrowRight" && activeIndex < resolvedItems.length - 1) {
        e.preventDefault();
        setQualityMode("preview");
        setActiveIndex((idx) => Math.min(resolvedItems.length - 1, idx + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, activeIndex, resolvedItems.length]);

  // Fetch + cache current document
  useEffect(() => {
    if (!open || !activeUrl) {
      setLoadedEntry(null);
      setLoading(false);
      setError(null);
      setProgress(null);
      return;
    }

    if (isDirectLocal) {
      setLoadedEntry(null);
      setLoading(false);
      setError(null);
      setProgress(null);
      return;
    }

    const expectedType = getFileType(activeName);
    if (expectedType === "unknown") {
      // Non-previewable doc/xls/etc.: skip downloading automatically
      setLoadedEntry(null);
      setLoading(false);
      setError(null);
      setProgress(null);
      return;
    }

    const cached = getCachedFile(activeUrl, qualityMode);
    if (cached) {
      setLoadedEntry(cached);
      setLoading(false);
      setError(null);
      setProgress(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadedEntry(null);
    setLoading(true);
    setError(null);
    setProgress({ loadedBytes: 0, totalBytes: null, percent: null });

    fetchProtectedFileCached(activeUrl, qualityMode, {
      signal: controller.signal,
      onProgress: (snap) => {
        if (!controller.signal.aborted) setProgress(snap);
      },
    })
      .then((entry) => {
        if (controller.signal.aborted) return;
        setLoadedEntry(entry);
        setLoading(false);
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setLoading(false);
        setError(err?.message || "Failed to load file preview.");
      });

    return () => {
      controller.abort();
    };
  }, [open, activeUrl, activeName, qualityMode, isDirectLocal]);

  // Prefetch next document in queue once current finishes loading
  useEffect(() => {
    if (!open || loading || error) return;
    const nextItem = resolvedItems[activeIndex + 1];
    if (!nextItem) return;
    const nextType = getFileType(nextItem.name);
    if (nextType === "unknown") return;

    const timer = window.setTimeout(() => {
      prefetchFilePreview(nextItem.url);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, loading, error, activeIndex, resolvedItems]);

  const effectiveMime = loadedEntry?.mimeType;
  const fileType = getFileType(activeName, effectiveMime);
  const displaySrc = isDirectLocal ? activeUrl : loadedEntry?.blobUrl ?? null;

  const handleDownload = () => {
    if (!activeUrl) return;
    const downloadHref = isDirectLocal ? activeUrl : withFileQueryParam(activeUrl, "download", "1");
    const link = document.createElement("a");
    link.href = downloadHref;
    link.download = activeName || "file";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrev = () => {
    if (activeIndex <= 0) return;
    setQualityMode("preview");
    setActiveIndex((idx) => idx - 1);
  };

  const handleNext = () => {
    if (activeIndex >= resolvedItems.length - 1) return;
    setQualityMode("preview");
    setActiveIndex((idx) => idx + 1);
  };

  const savingsPct =
    loadedEntry?.previewApplied && loadedEntry.originalSize > loadedEntry.servedSize
      ? Math.round(
          ((loadedEntry.originalSize - loadedEntry.servedSize) * 100) / loadedEntry.originalSize
        )
      : 0;

  const renderContent = () => {
    if (!activeUrl) return <div className="text-zinc-500">Unable to preview file.</div>;

    if (loading) {
      return (
        <div className="w-full max-w-md py-16 px-6 text-center space-y-4">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {qualityMode === "preview" ? "Preparing fast preview..." : "Loading original file..."}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {progress?.totalBytes
                ? `${formatBytesCompact(progress.loadedBytes)} / ${formatBytesCompact(progress.totalBytes)} (${progress.percent ?? 0}%)`
                : progress && progress.loadedBytes > 0
                  ? `${formatBytesCompact(progress.loadedBytes)} downloaded...`
                  : "Connecting to document server..."}
            </p>
          </div>
          <div className="w-full h-2 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
            {progress?.percent !== null && progress?.percent !== undefined ? (
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            ) : (
              <div className="h-full w-1/3 bg-blue-600 dark:bg-blue-500 animate-pulse rounded-full" />
            )}
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div className="p-8 text-center space-y-3 bg-zinc-50 dark:bg-zinc-900/50 rounded-xl border border-zinc-200 dark:border-zinc-800">
          <AlertCircle className="h-8 w-8 text-red-500 mx-auto" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <div className="flex justify-center gap-2">
            {qualityMode === "preview" && (
              <Button size="sm" variant="outline" onClick={() => setQualityMode("original")}>
                Try Original Quality
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={handleDownload} className="gap-1.5">
              <Download className="h-4 w-4" /> Download
            </Button>
          </div>
        </div>
      );
    }

    if (fileType === "pdf" && displaySrc) {
      return (
        <iframe
          key={`${activeIndex}-${qualityMode}-${displaySrc}`}
          title={activeName || "pdf-viewer"}
          src={`${displaySrc}#toolbar=1&navpanes=0&scrollbar=1&view=FitH`}
          className="w-full h-[72vh] border-0 rounded-lg bg-white"
          style={{ colorScheme: "light", backgroundColor: "#ffffff" }}
        />
      );
    }

    if (fileType === "image" && displaySrc) {
      return (
        <img
          src={displaySrc}
          alt={activeName || "file"}
          className="max-w-full max-h-[72vh] object-contain rounded-lg border border-zinc-200 dark:border-zinc-800"
        />
      );
    }

    return (
      <div className="p-8 text-center bg-zinc-50 dark:bg-zinc-900/50 rounded-xl border border-zinc-200 dark:border-zinc-800">
        <p className="text-zinc-500 dark:text-zinc-400 mb-4">
          Preview not available for this file type.
        </p>
        <Button onClick={handleDownload} variant="outline" className="gap-2">
          <Download className="h-4 w-4" /> Download file
        </Button>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={activeName || "File Viewer"}
      description={activeSubtitle}
      size="2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        {/* Left: Queue Navigation */}
        <div className="flex items-center gap-2">
          {resolvedItems.length > 1 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrev}
                disabled={activeIndex <= 0}
                className="h-8 px-2.5 text-xs gap-1"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </Button>
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 px-1.5 tabular-nums">
                {activeIndex + 1} / {resolvedItems.length}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleNext}
                disabled={activeIndex >= resolvedItems.length - 1}
                className="h-8 px-2.5 text-xs gap-1"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>

        {/* Right: Quality mode + Open / Download */}
        <div className="flex flex-wrap items-center gap-2">
          {loadedEntry && loadedEntry.previewApplied && qualityMode === "preview" && (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <Zap className="h-3 w-3" />
                Fast Preview · {formatBytesCompact(loadedEntry.servedSize)}
                {savingsPct > 0 ? ` (${savingsPct}% smaller)` : ""}
              </span>
              <Button
                type="button"
                onClick={() => setQualityMode("original")}
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
              >
                <Sparkles className="h-3 w-3" />
                Original ({formatBytesCompact(loadedEntry.originalSize)})
              </Button>
            </>
          )}

          {qualityMode === "original" && loadedEntry && (
            <Button
              type="button"
              onClick={() => setQualityMode("preview")}
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
            >
              <Zap className="h-3 w-3" /> Back to Fast Preview
            </Button>
          )}

          {activeUrl && (
            <>
              <Button
                type="button"
                onClick={() => window.open(activeUrl, "_blank", "noopener,noreferrer")}
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
              >
                <ExternalLink className="h-3 w-3" /> New Tab
              </Button>
              <Button
                type="button"
                onClick={handleDownload}
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
              >
                <Download className="h-3 w-3" /> Download
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="min-h-[260px] flex justify-center items-center p-2 bg-zinc-100/40 dark:bg-zinc-950/40 rounded-xl">
        {renderContent()}
      </div>
    </Modal>
  );
}
