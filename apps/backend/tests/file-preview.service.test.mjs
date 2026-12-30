import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  PDF_PREVIEW_THRESHOLD_BYTES,
  IMAGE_PREVIEW_THRESHOLD_BYTES,
  buildPreviewCacheKey,
  classifyPreviewCandidate,
  selectCacheEntriesToEvict,
  resolveProtectedFileForServing,
} = require("../dist/app/shared/services/file-preview.service.js");

test("classifyPreviewCandidate enforces type and byte size thresholds", () => {
  assert.equal(classifyPreviewCandidate(".pdf", PDF_PREVIEW_THRESHOLD_BYTES - 1), null);
  assert.equal(classifyPreviewCandidate(".pdf", PDF_PREVIEW_THRESHOLD_BYTES), "pdf");
  assert.equal(classifyPreviewCandidate(".PDF", PDF_PREVIEW_THRESHOLD_BYTES + 1024), "pdf");

  assert.equal(classifyPreviewCandidate(".jpg", IMAGE_PREVIEW_THRESHOLD_BYTES - 1), null);
  assert.equal(classifyPreviewCandidate(".jpg", IMAGE_PREVIEW_THRESHOLD_BYTES), "image");
  assert.equal(classifyPreviewCandidate(".jpeg", IMAGE_PREVIEW_THRESHOLD_BYTES + 100), "image");
  assert.equal(classifyPreviewCandidate(".png", IMAGE_PREVIEW_THRESHOLD_BYTES + 100), "image");
  assert.equal(classifyPreviewCandidate(".webp", IMAGE_PREVIEW_THRESHOLD_BYTES + 100), "image");

  assert.equal(classifyPreviewCandidate(".docx", 10 * 1024 * 1024), null);
  assert.equal(classifyPreviewCandidate(".xlsx", 10 * 1024 * 1024), null);
});

test("buildPreviewCacheKey is deterministic and invalidates on mtime/size changes", () => {
  const k1 = buildPreviewCacheKey("file", "cert.pdf", 1700000000000, 2048000);
  const k2 = buildPreviewCacheKey("file", "cert.pdf", 1700000000000, 2048000);
  const kModifiedTime = buildPreviewCacheKey("file", "cert.pdf", 1700000005000, 2048000);
  const kModifiedSize = buildPreviewCacheKey("file", "cert.pdf", 1700000000000, 2048001);

  assert.equal(k1, k2);
  assert.notEqual(k1, kModifiedTime);
  assert.notEqual(k1, kModifiedSize);
});

test("selectCacheEntriesToEvict removes oldest entries first until within budget", () => {
  const entries = [
    { filePath: "/cache/newest", size: 600, mtimeMs: 3000 },
    { filePath: "/cache/oldest", size: 500, mtimeMs: 1000 },
    { filePath: "/cache/middle", size: 400, mtimeMs: 2000 },
  ];

  // Total is 1500; budget 1000 requires evicting at least 500 -> oldest (500) leaves 1000
  const evictOne = selectCacheEntriesToEvict(entries, 1000);
  assert.deepEqual(evictOne.map((e) => e.filePath), ["/cache/oldest"]);

  // Budget 800 requires evicting oldest (500) + middle (400) -> leaves newest (600)
  const evictTwo = selectCacheEntriesToEvict(entries, 800);
  assert.deepEqual(evictTwo.map((e) => e.filePath), ["/cache/oldest", "/cache/middle"]);

  // Under budget -> evicts nothing
  assert.deepEqual(selectCacheEntriesToEvict(entries, 2000), []);
});

test("resolveProtectedFileForServing passes through small files and falls back gracefully if binaries are missing", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ecgbc-preview-test-"));
  const cacheDir = path.join(tmpDir, "cache");
  const prevCacheDir = process.env.PREVIEW_CACHE_DIR;
  const prevGs = process.env.GS_BIN;
  const prevQpdf = process.env.QPDF_BIN;

  process.env.PREVIEW_CACHE_DIR = cacheDir;
  process.env.GS_BIN = "__nonexistent_gs__";
  process.env.QPDF_BIN = "__nonexistent_qpdf__";

  try {
    // 1. Small PDF passes through untouched
    const smallPdf = path.join(tmpDir, "small.pdf");
    await fs.writeFile(smallPdf, Buffer.alloc(1024, 0x25));
    const smallRes = await resolveProtectedFileForServing(smallPdf, "file", "small.pdf", true);
    assert.equal(smallRes.filePath, smallPdf);
    assert.equal(smallRes.previewApplied, false);
    assert.equal(smallRes.originalSize, 1024);

    // 2. Large PDF with missing gs/qpdf falls back cleanly to original
    const largePdf = path.join(tmpDir, "large.pdf");
    await fs.writeFile(largePdf, Buffer.alloc(Math.ceil(PDF_PREVIEW_THRESHOLD_BYTES) + 128, 0x25));
    const fallbackRes = await resolveProtectedFileForServing(largePdf, "file", "large.pdf", true);
    assert.equal(fallbackRes.filePath, largePdf);
    assert.equal(fallbackRes.previewApplied, false);

    // 3. wantPreview=false always serves original
    const originalRes = await resolveProtectedFileForServing(largePdf, "file", "large.pdf", false);
    assert.equal(originalRes.filePath, largePdf);
    assert.equal(originalRes.previewApplied, false);
  } finally {
    if (prevCacheDir === undefined) delete process.env.PREVIEW_CACHE_DIR;
    else process.env.PREVIEW_CACHE_DIR = prevCacheDir;
    if (prevGs === undefined) delete process.env.GS_BIN;
    else process.env.GS_BIN = prevGs;
    if (prevQpdf === undefined) delete process.env.QPDF_BIN;
    else process.env.QPDF_BIN = prevQpdf;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
