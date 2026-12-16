export interface UploadProgressSnapshot {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number | null;
}

export const INITIAL_UPLOAD_SNAPSHOT: UploadProgressSnapshot = {
  percent: 0,
  loadedBytes: 0,
  totalBytes: 0,
  speedBytesPerSec: null,
};

/** Briefly holds an "Uploaded" confirmation state when one or more files were transferred. */
export async function finishUploadFeedback(
  hasFiles: boolean,
  setCompleted: (done: boolean) => void
): Promise<void> {
  if (!hasFiles) return;
  setCompleted(true);
  await new Promise((resolve) => setTimeout(resolve, 450));
}

/** Formats a byte count cleanly for transfer progress readouts. */
export function formatTransferBytes(bytes?: number | null): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Formats bytes-per-second into a readable transfer speed string. */
export function formatTransferSpeed(bytesPerSec?: number | null): string | null {
  if (typeof bytesPerSec !== "number" || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return null;
  }
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

/**
 * Builds an Axios `onUploadProgress` callback reporting clamped percentage,
 * transferred/total bytes, and transfer rate.
 */
export function createUploadProgressHandler(
  onProgress?: (snapshot: UploadProgressSnapshot) => void
) {
  if (!onProgress) return undefined;
  const startedAt = Date.now();
  return (event: { loaded?: number; total?: number; rate?: number }) => {
    const loaded = typeof event?.loaded === "number" ? Math.max(0, event.loaded) : 0;
    const total = typeof event?.total === "number" ? Math.max(0, event.total) : 0;
    const percent = total > 0 ? Math.min(100, Math.round((loaded * 100) / total)) : 0;
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    const speedBytesPerSec =
      typeof event?.rate === "number" && event.rate > 0
        ? event.rate
        : loaded > 0
          ? loaded / elapsedSec
          : null;

    onProgress({
      percent,
      loadedBytes: loaded,
      totalBytes: total,
      speedBytesPerSec,
    });
  };
}

/** 14 MB per batch leaves safe headroom under a 20 MB reverse-proxy request cap. */
export const DEFAULT_UPLOAD_BATCH_BYTES = 14 * 1024 * 1024;

export interface FileUploadBatch {
  files: File[];
  categoryIds: string[];
  totalBytes: number;
}

/**
 * Splits files and index-aligned category IDs into sequential chunks so each
 * multipart HTTP request stays below reverse-proxy body limits.
 */
export function partitionFilesIntoBatches(
  files: File[],
  categoryIds: string[] = [],
  maxBatchBytes = DEFAULT_UPLOAD_BATCH_BYTES
): FileUploadBatch[] {
  if (files.length === 0) return [];
  const batches: FileUploadBatch[] = [];
  let currentFiles: File[] = [];
  let currentCats: string[] = [];
  let currentBytes = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const catId = categoryIds[i] || "";
    if (currentFiles.length > 0 && currentBytes + file.size > maxBatchBytes) {
      batches.push({ files: currentFiles, categoryIds: currentCats, totalBytes: currentBytes });
      currentFiles = [];
      currentCats = [];
      currentBytes = 0;
    }
    currentFiles.push(file);
    currentCats.push(catId);
    currentBytes += file.size;
  }

  if (currentFiles.length > 0) {
    batches.push({ files: currentFiles, categoryIds: currentCats, totalBytes: currentBytes });
  }
  return batches;
}

/** Combines multiple sequential batch upload progress streams into unified 0–100% telemetry. */
export function createBatchedProgressReporter(
  totalBytes: number,
  onProgress?: (snapshot: UploadProgressSnapshot) => void
) {
  if (!onProgress) {
    return {
      createBatchHandler: () => undefined,
      markBatchComplete: () => {},
    };
  }

  const startedAt = Date.now();
  let completedBytes = 0;

  const emit = (overallLoaded: number, nativeRate?: number) => {
    const clampedTotal = Math.max(0, totalBytes);
    const clampedLoaded =
      clampedTotal > 0 ? Math.min(clampedTotal, Math.max(0, overallLoaded)) : Math.max(0, overallLoaded);
    const percent =
      clampedTotal > 0 ? Math.min(100, Math.round((clampedLoaded * 100) / clampedTotal)) : 100;
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    const speedBytesPerSec =
      typeof nativeRate === "number" && nativeRate > 0
        ? nativeRate
        : clampedLoaded > 0
          ? clampedLoaded / elapsedSec
          : null;

    onProgress({
      percent,
      loadedBytes: clampedLoaded,
      totalBytes: clampedTotal,
      speedBytesPerSec,
    });
  };

  return {
    createBatchHandler: (batchFileBytes: number) => {
      return (event: { loaded?: number; total?: number; rate?: number }) => {
        const batchLoaded =
          typeof event?.total === "number" && event.total > 0 && typeof event?.loaded === "number"
            ? Math.round((Math.min(event.loaded, event.total) / event.total) * batchFileBytes)
            : typeof event?.loaded === "number"
              ? Math.min(batchFileBytes, Math.max(0, event.loaded))
              : 0;
        emit(completedBytes + batchLoaded, event?.rate);
      };
    },
    markBatchComplete: (batchFileBytes: number) => {
      completedBytes += Math.max(0, batchFileBytes);
      emit(completedBytes);
    },
  };
}
