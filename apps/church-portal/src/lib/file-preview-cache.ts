import { getChurchAuthToken, getApiOrigin, stripAuthTokenParam, withFileQueryParam } from "./file-url";

export type PreviewMode = "preview" | "original";

export interface CachedFileEntry {
  cacheKey: string;
  blobUrl: string;
  mimeType: string;
  servedSize: number;
  originalSize: number;
  previewApplied: boolean;
}

export interface FileLoadProgress {
  loadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

const MAX_CACHE_ENTRIES = 8;
const MAX_CACHE_TOTAL_BYTES = 150 * 1024 * 1024; // 150 MB

const lruCache = new Map<string, CachedFileEntry>();
const inFlightRequests = new Map<string, Promise<CachedFileEntry>>();

export function buildCanonicalFileCacheKey(rawUrl: string, mode: PreviewMode): string {
  const cleanUrl = stripAuthTokenParam(rawUrl).split("#")[0];
  return `${cleanUrl}|${mode}`;
}

function getCacheTotalBytes(): number {
  let sum = 0;
  for (const entry of lruCache.values()) sum += entry.servedSize;
  return sum;
}

function putInCache(entry: CachedFileEntry): void {
  if (lruCache.has(entry.cacheKey)) {
    const old = lruCache.get(entry.cacheKey)!;
    if (old.blobUrl !== entry.blobUrl) URL.revokeObjectURL(old.blobUrl);
    lruCache.delete(entry.cacheKey);
  }

  lruCache.set(entry.cacheKey, entry);

  while (
    lruCache.size > MAX_CACHE_ENTRIES ||
    (lruCache.size > 1 && getCacheTotalBytes() > MAX_CACHE_TOTAL_BYTES)
  ) {
    const oldestKey = lruCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = lruCache.get(oldestKey);
    lruCache.delete(oldestKey);
    if (evicted?.blobUrl) URL.revokeObjectURL(evicted.blobUrl);
  }
}

export function getCachedFile(rawUrl: string, mode: PreviewMode): CachedFileEntry | null {
  const key = buildCanonicalFileCacheKey(rawUrl, mode);
  const existing = lruCache.get(key);
  if (!existing) return null;
  // Refresh LRU recency
  lruCache.delete(key);
  lruCache.set(key, existing);
  return existing;
}

export function clearFilePreviewCache(): void {
  for (const entry of lruCache.values()) {
    URL.revokeObjectURL(entry.blobUrl);
  }
  lruCache.clear();
}

export function isApiProtectedFileUrl(rawUrl: string): boolean {
  const apiOrigin = getApiOrigin();
  const clean = stripAuthTokenParam(rawUrl);
  return clean.startsWith(apiOrigin) || clean.startsWith("/files/") || clean.startsWith("/uploads/");
}

function buildFetchUrl(rawUrl: string, mode: PreviewMode): string {
  const clean = stripAuthTokenParam(rawUrl).split("#")[0];
  return mode === "preview" ? withFileQueryParam(clean, "preview", "1") : clean;
}

/**
 * Fetches an authenticated portal file with streaming progress telemetry and caches its Blob URL
 * in the bounded module-level LRU cache.
 */
export async function fetchProtectedFileCached(
  rawUrl: string,
  mode: PreviewMode,
  options?: {
    signal?: AbortSignal;
    onProgress?: (progress: FileLoadProgress) => void;
  }
): Promise<CachedFileEntry> {
  const cached = getCachedFile(rawUrl, mode);
  if (cached) return cached;

  const cacheKey = buildCanonicalFileCacheKey(rawUrl, mode);
  const existingInFlight = inFlightRequests.get(cacheKey);
  if (existingInFlight && !options?.signal) {
    return existingInFlight;
  }

  const runFetch = async (): Promise<CachedFileEntry> => {
    const token = getChurchAuthToken();
    const fetchUrl = buildFetchUrl(rawUrl, mode);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(fetchUrl, {
      method: "GET",
      headers,
      credentials: "include",
      signal: options?.signal,
    });

    if (!res.ok) {
      throw new Error(`Failed to load file (HTTP ${res.status})`);
    }

    const contentLengthHeader = res.headers.get("Content-Length");
    const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : null;
    const originalSizeHeader = res.headers.get("X-Original-Size");
    const originalSize = originalSizeHeader ? Number(originalSizeHeader) : totalBytes || 0;
    const previewApplied = res.headers.get("X-Preview-Mode") === "preview";
    const mimeType = res.headers.get("Content-Type") || "application/octet-stream";

    let blob: Blob;
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let loadedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loadedBytes += value.byteLength;
          options?.onProgress?.({
            loadedBytes,
            totalBytes: Number.isFinite(totalBytes) && (totalBytes ?? 0) > 0 ? totalBytes : null,
            percent:
              Number.isFinite(totalBytes) && (totalBytes ?? 0) > 0
                ? Math.min(100, Math.round((loadedBytes * 100) / (totalBytes as number)))
                : null,
          });
        }
      }
      blob = new Blob(chunks, { type: mimeType });
    } else {
      blob = await res.blob();
    }

    const blobUrl = URL.createObjectURL(blob);
    const entry: CachedFileEntry = {
      cacheKey,
      blobUrl,
      mimeType,
      servedSize: blob.size,
      originalSize: originalSize || blob.size,
      previewApplied,
    };

    putInCache(entry);
    return entry;
  };

  const promise = runFetch().finally(() => {
    if (inFlightRequests.get(cacheKey) === promise) {
      inFlightRequests.delete(cacheKey);
    }
  });

  if (!options?.signal) {
    inFlightRequests.set(cacheKey, promise);
  }
  return promise;
}

/** Silently preloads a file preview into the LRU cache when not already present. */
export function prefetchFilePreview(rawUrl: string): void {
  if (!rawUrl || !isApiProtectedFileUrl(rawUrl)) return;
  if (getCachedFile(rawUrl, "preview")) return;
  void fetchProtectedFileCached(rawUrl, "preview").catch(() => {
    // Background prefetch failures should never surface UI errors
  });
}
