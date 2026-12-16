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
