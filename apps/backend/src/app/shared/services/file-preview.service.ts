import crypto from "crypto";
import fsp from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import consola from "consola";

const execFileAsync = promisify(execFile);

export const PDF_PREVIEW_THRESHOLD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
export const IMAGE_PREVIEW_THRESHOLD_BYTES = 800 * 1024; // 800 KB
export const DEFAULT_PREVIEW_CACHE_MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
const MAX_CONCURRENT_CONVERSIONS = 2;
const CONVERSION_TIMEOUT_MS = 45_000;
const PDF_DPI = 150;
const IMAGE_MAX_DIMENSION = 1800;

const PREVIEWABLE_IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export interface ResolvedPreviewResult {
  filePath: string;
  originalSize: number;
  servedSize: number;
  previewApplied: boolean;
  contentType?: string;
}

export interface PreviewCacheEntryMeta {
  filePath: string;
  size: number;
  mtimeMs: number;
}

let activeConversions = 0;
const conversionWaitQueue: Array<() => void> = [];
const inFlightPreviews = new Map<string, Promise<ResolvedPreviewResult>>();
let lastEvictionAt = 0;

function acquireConversionSlot(): Promise<void> {
  if (activeConversions < MAX_CONCURRENT_CONVERSIONS) {
    activeConversions++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    conversionWaitQueue.push(() => {
      activeConversions++;
      resolve();
    });
  });
}

function releaseConversionSlot(): void {
  activeConversions = Math.max(0, activeConversions - 1);
  const next = conversionWaitQueue.shift();
  if (next) next();
}

export function getPreviewCacheDir(): string {
  return process.env.PREVIEW_CACHE_DIR
    ? path.resolve(process.env.PREVIEW_CACHE_DIR)
    : path.resolve(process.cwd(), ".preview-cache");
}

export function getPreviewCacheMaxBytes(): number {
  const configured = Number(process.env.PREVIEW_CACHE_MAX_BYTES);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_PREVIEW_CACHE_MAX_BYTES;
}

/** Builds a deterministic flat cache filename key tied to source path, mtime, and size. */
export function buildPreviewCacheKey(
  type: string,
  filename: string,
  mtimeMs: number,
  size: number
): string {
  return crypto
    .createHash("sha1")
    .update(`${type}:${filename}:${Math.round(mtimeMs)}:${size}`)
    .digest("hex");
}

/** Determines whether a file should attempt preview optimization or pass through untouched. */
export function classifyPreviewCandidate(
  ext: string,
  sizeBytes: number
): "pdf" | "image" | null {
  const lower = ext.toLowerCase();
  if (lower === ".pdf" && sizeBytes >= PDF_PREVIEW_THRESHOLD_BYTES) {
    return "pdf";
  }
  if (PREVIEWABLE_IMAGE_EXTS.has(lower) && sizeBytes >= IMAGE_PREVIEW_THRESHOLD_BYTES) {
    return "image";
  }
  return null;
}

/** Computes which cache files to delete (oldest first) so total size fits within maxBytes. */
export function selectCacheEntriesToEvict(
  entries: PreviewCacheEntryMeta[],
  maxBytes: number
): PreviewCacheEntryMeta[] {
  const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (totalBytes <= maxBytes) return [];

  const sortedOldestFirst = [...entries].sort((a, b) => a.mtimeMs - b.mtimeMs);
  let remaining = totalBytes;
  const evicted: PreviewCacheEntryMeta[] = [];

  for (const entry of sortedOldestFirst) {
    if (remaining <= maxBytes) break;
    evicted.push(entry);
    remaining -= entry.size;
  }

  return evicted;
}

async function evictOldPreviewsIfNeeded(cacheDir: string): Promise<void> {
  const now = Date.now();
  if (now - lastEvictionAt < 60_000) return;
  lastEvictionAt = now;

  try {
    const names = await fsp.readdir(cacheDir);
    const entries: PreviewCacheEntryMeta[] = [];

    for (const name of names) {
      if (name.includes(".tmp.")) continue;
      const fullPath = path.join(cacheDir, name);
      const st = await fsp.stat(fullPath).catch(() => null);
      if (st && st.isFile()) {
        entries.push({ filePath: fullPath, size: st.size, mtimeMs: st.mtimeMs });
      }
    }

    const toDelete = selectCacheEntriesToEvict(entries, getPreviewCacheMaxBytes());
    for (const item of toDelete) {
      await fsp.rm(item.filePath, { force: true }).catch(() => {});
    }
  } catch (err) {
    consola.warn("Preview cache eviction sweep failed:", err);
  }
}

async function runPdfCompression(
  sourcePath: string,
  destPath: string,
  cacheDir: string,
  cacheKey: string
): Promise<boolean> {
  const gsTmpPath = path.join(cacheDir, `${cacheKey}.tmp.gs.pdf`);
  const linTmpPath = path.join(cacheDir, `${cacheKey}.tmp.lin.pdf`);

  try {
    let gsSucceeded = false;
    try {
      await execFileAsync(
        process.env.GS_BIN || "gs",
        [
          "-sDEVICE=pdfwrite",
          "-dCompatibilityLevel=1.4",
          "-dPDFSETTINGS=/ebook",
          "-dDetectDuplicateImages=true",
          "-dDownsampleColorImages=true",
          `-dColorImageResolution=${PDF_DPI}`,
          "-dDownsampleGrayImages=true",
          `-dGrayImageResolution=${PDF_DPI}`,
          "-dDownsampleMonoImages=true",
          `-dMonoImageResolution=${PDF_DPI}`,
          "-dNOPAUSE",
          "-dQUIET",
          "-dBATCH",
          `-sOutputFile=${gsTmpPath}`,
          sourcePath,
        ],
        { timeout: CONVERSION_TIMEOUT_MS }
      );
      gsSucceeded = true;
    } catch {
      gsSucceeded = false;
    }

    const qpdfInput = gsSucceeded ? gsTmpPath : sourcePath;
    try {
      await execFileAsync(
        process.env.QPDF_BIN || "qpdf",
        ["--linearize", qpdfInput, linTmpPath],
        { timeout: CONVERSION_TIMEOUT_MS }
      );
      await fsp.rename(linTmpPath, destPath);
      return true;
    } catch {
      if (gsSucceeded) {
        await fsp.rename(gsTmpPath, destPath);
        return true;
      }
      return false;
    }
  } finally {
    await fsp.rm(gsTmpPath, { force: true }).catch(() => {});
    await fsp.rm(linTmpPath, { force: true }).catch(() => {});
  }
}

async function runImageCompression(
  sourcePath: string,
  destPath: string,
  cacheDir: string,
  cacheKey: string
): Promise<boolean> {
  const tmpPath = path.join(cacheDir, `${cacheKey}.tmp.webp`);
  try {
    const sharpMod = await import("sharp");
    const sharpFn = sharpMod.default || sharpMod;
    await (sharpFn as any)(sourcePath)
      .rotate()
      .resize({
        width: IMAGE_MAX_DIMENSION,
        height: IMAGE_MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toFile(tmpPath);

    await fsp.rename(tmpPath, destPath);
    return true;
  } catch {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    return false;
  }
}

async function generateOrReadPreview(
  sourcePath: string,
  type: string,
  filename: string,
  sourceStat: { size: number; mtimeMs: number },
  kind: "pdf" | "image"
): Promise<ResolvedPreviewResult> {
  const cacheDir = getPreviewCacheDir();
  await fsp.mkdir(cacheDir, { recursive: true });

  const cacheKey = buildPreviewCacheKey(type, filename, sourceStat.mtimeMs, sourceStat.size);
  const extOut = kind === "pdf" ? ".pdf" : ".webp";
  const cachedPath = path.join(cacheDir, `${cacheKey}${extOut}`);

  // Fast disk cache hit check
  const existingStat = await fsp.stat(cachedPath).catch(() => null);
  if (existingStat && existingStat.isFile() && existingStat.size > 0 && existingStat.size < sourceStat.size) {
    // Touch mtime asynchronously so LRU keeps active documents warm
    const now = new Date();
    void fsp.utimes(cachedPath, now, now).catch(() => {});
    return {
      filePath: cachedPath,
      originalSize: sourceStat.size,
      servedSize: existingStat.size,
      previewApplied: true,
      contentType: kind === "pdf" ? "application/pdf" : "image/webp",
    };
  }

  await acquireConversionSlot();
  try {
    // Re-check disk cache in case a queued sibling just finished generating it
    const afterWaitStat = await fsp.stat(cachedPath).catch(() => null);
    if (afterWaitStat && afterWaitStat.isFile() && afterWaitStat.size > 0 && afterWaitStat.size < sourceStat.size) {
      return {
        filePath: cachedPath,
        originalSize: sourceStat.size,
        servedSize: afterWaitStat.size,
        previewApplied: true,
        contentType: kind === "pdf" ? "application/pdf" : "image/webp",
      };
    }

    const ok =
      kind === "pdf"
        ? await runPdfCompression(sourcePath, cachedPath, cacheDir, cacheKey)
        : await runImageCompression(sourcePath, cachedPath, cacheDir, cacheKey);

    if (ok) {
      const outStat = await fsp.stat(cachedPath).catch(() => null);
      if (outStat && outStat.size > 0 && outStat.size < sourceStat.size) {
        void evictOldPreviewsIfNeeded(cacheDir);
        return {
          filePath: cachedPath,
          originalSize: sourceStat.size,
          servedSize: outStat.size,
          previewApplied: true,
          contentType: kind === "pdf" ? "application/pdf" : "image/webp",
        };
      }
      await fsp.rm(cachedPath, { force: true }).catch(() => {});
    }
  } finally {
    releaseConversionSlot();
  }

  return {
    filePath: sourcePath,
    originalSize: sourceStat.size,
    servedSize: sourceStat.size,
    previewApplied: false,
  };
}

/**
 * Resolves either a fast cached compressed/linearized preview (when `wantPreview` is true
 * and the file exceeds size thresholds) or the untouched original file path.
 */
export async function resolveProtectedFileForServing(
  sourcePath: string,
  type: string,
  filename: string,
  wantPreview: boolean
): Promise<ResolvedPreviewResult> {
  const sourceStat = await fsp.stat(sourcePath);
  const kind = wantPreview
    ? classifyPreviewCandidate(path.extname(filename), sourceStat.size)
    : null;

  if (!kind) {
    return {
      filePath: sourcePath,
      originalSize: sourceStat.size,
      servedSize: sourceStat.size,
      previewApplied: false,
    };
  }

  const dedupeKey = `${type}:${filename}:${Math.round(sourceStat.mtimeMs)}:${sourceStat.size}`;
  const existingPromise = inFlightPreviews.get(dedupeKey);
  if (existingPromise) return existingPromise;

  const job = generateOrReadPreview(sourcePath, type, filename, sourceStat, kind).finally(() => {
    inFlightPreviews.delete(dedupeKey);
  });
  inFlightPreviews.set(dedupeKey, job);
  return job;
}
