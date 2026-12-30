import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

let tmpCompileDir;
let fileUrlMod;
let previewCacheMod;
let revokedUrls = [];
let createdCounter = 0;

test.before(() => {
  tmpCompileDir = fs.mkdtempSync(path.join(os.tmpdir(), "ecgbc-admin-cache-test-"));
  const libDir = path.resolve(import.meta.dirname, "..", "src", "lib");

  for (const name of ["file-url.ts", "file-preview-cache.ts"]) {
    const source = fs.readFileSync(path.join(libDir, name), "utf8");
    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    fs.writeFileSync(path.join(tmpCompileDir, name.replace(/\.ts$/, ".js")), result.outputText, "utf8");
  }

  globalThis.URL.createObjectURL = () => `blob:mock-${++createdCounter}`;
  globalThis.URL.revokeObjectURL = (url) => {
    revokedUrls.push(url);
  };

  fileUrlMod = require(path.join(tmpCompileDir, "file-url.js"));
  previewCacheMod = require(path.join(tmpCompileDir, "file-preview-cache.js"));
});

test.after(() => {
  previewCacheMod?.clearFilePreviewCache();
  if (tmpCompileDir) {
    fs.rmSync(tmpCompileDir, { recursive: true, force: true });
  }
});

test("stripAuthTokenParam removes rotating token while keeping path and other params", () => {
  const u1 = fileUrlMod.stripAuthTokenParam(
    "https://api.registration.ecgbc.org/files/file/doc.pdf?token=abc123&download=1#page=2"
  );
  assert.equal(u1, "https://api.registration.ecgbc.org/files/file/doc.pdf?download=1#page=2");

  const u2 = fileUrlMod.stripAuthTokenParam("https://api.registration.ecgbc.org/files/file/doc.pdf?token=xyz");
  assert.equal(u2, "https://api.registration.ecgbc.org/files/file/doc.pdf");
});

test("withFileQueryParam adds/updates query params without losing hash fragments", () => {
  const updated = fileUrlMod.withFileQueryParam(
    "https://api.registration.ecgbc.org/files/file/doc.pdf?token=t1#view=FitH",
    "preview",
    "1"
  );
  assert.equal(updated, "https://api.registration.ecgbc.org/files/file/doc.pdf?token=t1&preview=1#view=FitH");
});

test("buildCanonicalFileCacheKey yields identical keys for identical file with different JWT tokens", () => {
  const k1 = previewCacheMod.buildCanonicalFileCacheKey(
    "https://api.registration.ecgbc.org/files/file/a.pdf?token=jwt_old",
    "preview"
  );
  const k2 = previewCacheMod.buildCanonicalFileCacheKey(
    "https://api.registration.ecgbc.org/files/file/a.pdf?token=jwt_refreshed#toolbar=1",
    "preview"
  );
  const kOrig = previewCacheMod.buildCanonicalFileCacheKey(
    "https://api.registration.ecgbc.org/files/file/a.pdf?token=jwt_refreshed",
    "original"
  );

  assert.equal(k1, k2);
  assert.notEqual(k1, kOrig);
});

test("fetchProtectedFileCached caches Blob URL, deduplicates, and evicts oldest LRU entry after 8 files", async () => {
  previewCacheMod.clearFilePreviewCache();
  revokedUrls = [];

  let networkCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    networkCalls++;
    assert.ok(String(url).includes("preview=1"), `Expected preview=1 in ${url}`);
    assert.equal(init?.credentials, "include");
    const body = new Uint8Array([1, 2, 3, 4]);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(body.byteLength),
        "X-Original-Size": "4000000",
        "X-Preview-Mode": "preview",
      },
    });
  };

  try {
    const first = await previewCacheMod.fetchProtectedFileCached(
      "https://api.registration.ecgbc.org/files/file/doc-0.pdf?token=tok1",
      "preview"
    );
    assert.equal(first.previewApplied, true);
    assert.equal(first.originalSize, 4000000);
    assert.equal(first.servedSize, 4);
    assert.equal(networkCalls, 1);

    // Same file with rotated token must hit cache without a network request
    const hit = await previewCacheMod.fetchProtectedFileCached(
      "https://api.registration.ecgbc.org/files/file/doc-0.pdf?token=tok2",
      "preview"
    );
    assert.equal(hit.blobUrl, first.blobUrl);
    assert.equal(networkCalls, 1);

    // Fill cache beyond MAX_CACHE_ENTRIES (8) so doc-1 (oldest after doc-0 was touched above) gets evicted
    for (let i = 1; i <= 8; i++) {
      await previewCacheMod.fetchProtectedFileCached(
        `https://api.registration.ecgbc.org/files/file/doc-${i}.pdf?token=tok`,
        "preview"
      );
    }

    assert.equal(networkCalls, 9);
    assert.equal(revokedUrls.length, 1);
    assert.equal(
      previewCacheMod.getCachedFile("https://api.registration.ecgbc.org/files/file/doc-0.pdf", "preview"),
      null
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
