import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UploadCloud, FileText, X, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Select, UploadProgressIndicator } from "@/components/ui";
import type { UploadProgressSnapshot } from "@/lib/upload-progress";
import { DataLookup } from "./types";
import { ACCEPTED_TYPES, MAX_FILES, MAX_PER_FILE_SIZE_MB, MAX_TOTAL_SIZE_MB } from "@/lib/validation/member-registration.schema";

interface FilesSectionProps {
  files: File[];
  setFiles: React.Dispatch<React.SetStateAction<File[]>>;
  fileCategories: Record<number, string>;
  setFileCategories: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  fileErrors: string[];
  setFileErrors: React.Dispatch<React.SetStateAction<string[]>>;
  perFileErrors: Record<number, string>;
  setPerFileErrors: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  fileCategoryOptions: DataLookup[];
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCategoryChange: (idx: number, catId: string) => void;
  handleRemoveFile: (idx: number) => void;
  isUploading?: boolean;
  isUploadCompleted?: boolean;
  uploadProgress?: number | null;
  uploadTelemetry?: UploadProgressSnapshot | null;
}

export function FilesSection({
  files,
  setFiles,
  fileCategories,
  setFileCategories,
  fileErrors,
  setFileErrors,
  perFileErrors,
  setPerFileErrors,
  fileCategoryOptions,
  handleFileChange,
  handleCategoryChange,
  handleRemoveFile,
  isUploading = false,
  isUploadCompleted = false,
  uploadProgress = null,
  uploadTelemetry = null,
}: FilesSectionProps) {
  const [isDragging, setIsDragging] = useState(false);
  const rawPct = typeof uploadTelemetry?.percent === "number" ? uploadTelemetry.percent : uploadProgress;
  const pct = typeof rawPct === "number" ? Math.max(0, Math.min(100, Math.round(rawPct))) : 0;

  return (
    <div className="bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-xl border border-zinc-200/60 dark:border-zinc-800/80 space-y-4">
      <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wide">
        ተያያዥ ፋይሎች (Member Files)
      </h4>

      {/* Required docs checklist */}
      {fileCategoryOptions.filter((c) => c.isRequired).length > 0 && (
        <div className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-100 dark:border-blue-900/50">
          <p className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-2">Required Documents:</p>
          <ul className="text-xs space-y-1">
            {fileCategoryOptions.filter((c) => c.isRequired).map((c) => {
              const isUploaded = Object.values(fileCategories).includes(c.id);
              return (
                <li key={c.id} className="flex items-center gap-2">
                  {isUploaded ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                  ) : (
                    <div className="h-3.5 w-3.5 rounded-full border-2 border-zinc-300 shrink-0" />
                  )}
                  <span className={isUploaded ? "line-through text-zinc-400" : "text-blue-700 dark:text-blue-400"}>
                    {c.description}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* File-level errors */}
      {fileErrors.length > 0 && (
        <div className="space-y-1">
          {fileErrors.map((fe, i) => (
            <div key={i} className="p-2.5 bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 rounded-lg text-xs flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" /> {fe}
            </div>
          ))}
        </div>
      )}

      {/* Drop zone */}
      <div
        onDragEnter={() => setIsDragging(true)}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={() => setIsDragging(false)}
        className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all relative ${
          isDragging
            ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 scale-[1.01]"
            : "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50/50 dark:hover:bg-zinc-900/40"
        } ${isUploading ? "opacity-60 pointer-events-none" : ""}`}
      >
        <input
          type="file"
          multiple
          accept={ACCEPTED_TYPES}
          onChange={handleFileChange}
          disabled={isUploading}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
        <motion.div
          animate={
            isDragging
              ? { y: [0, -5, 0], scale: 1.08 }
              : isUploading
                ? { y: [0, -3, 0] }
                : { y: 0, scale: 1 }
          }
          transition={
            isDragging || isUploading
              ? { repeat: Infinity, duration: 1.1, ease: "easeInOut" }
              : { duration: 0.2 }
          }
        >
          <UploadCloud
            className={`h-10 w-10 mb-3 transition-colors ${
              isDragging ? "text-blue-500" : "text-zinc-400"
            }`}
          />
        </motion.div>
        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {isDragging ? "Drop files to attach" : "Click or drag & drop files here"}
        </p>
        <p className="text-xs text-zinc-500 mt-1">
          PDF, DOCX, XLSX, PNG, JPG · Max {MAX_FILES} files · {MAX_PER_FILE_SIZE_MB}MB per file · {MAX_TOTAL_SIZE_MB}MB total
        </p>
      </div>

      {/* Live animated upload banner */}
      <UploadProgressIndicator
        isUploading={isUploading}
        isCompleted={isUploadCompleted}
        progress={uploadProgress}
        telemetry={uploadTelemetry}
        fileCount={files.length}
        finalizingLabel="Registering member..."
      />

      {/* File list */}
      {files.length > 0 && (
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs font-semibold text-zinc-500">
            <span>Selected Files ({files.length}/{MAX_FILES})</span>
            {!isUploading && (
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setFileCategories({});
                  setFileErrors([]);
                  setPerFileErrors({});
                }}
                className="hover:text-red-500 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>
          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {files.map((file, idx) => (
                <motion.div
                  key={`${file.name}-${file.size}`}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.18 }}
                  className={`relative overflow-hidden rounded-lg border text-sm ${
                    perFileErrors[idx]
                      ? "border-red-300 bg-red-50 dark:bg-red-950/20"
                      : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800"
                  }`}
                >
                  <div className="flex items-center gap-3 p-2.5">
                    <FileText className="h-4 w-4 text-blue-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-medium text-zinc-950 dark:text-white">{file.name}</p>
                      <p className="text-xs text-zinc-400">{(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                    {isUploading ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 shrink-0">
                        {isUploadCompleted || pct >= 100 ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" /> {isUploadCompleted ? "Done" : "Sent"}
                          </>
                        ) : (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" /> {pct}%
                          </>
                        )}
                      </span>
                    ) : (
                      <>
                        {fileCategoryOptions.length > 0 && (
                          <Select
                            id={`file-cat-${idx}`}
                            value={fileCategories[idx] || ""}
                            onChange={(e) => handleCategoryChange(idx, e.target.value)}
                            className="w-44 text-xs"
                          >
                            <option value="">Select Category...</option>
                            {fileCategoryOptions.map((c) => (
                              <option key={c.id} value={c.id}>{c.description}{c.isRequired ? " (Required)" : ""}</option>
                            ))}
                          </Select>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="text-zinc-400 hover:text-red-500 p-0.5 shrink-0 transition-colors"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                  {isUploading && (
                    <div className="h-0.5 w-full bg-blue-100 dark:bg-blue-950 overflow-hidden">
                      <motion.div
                        className="h-full bg-blue-500"
                        animate={{ width: `${Math.max(10, pct)}%` }}
                        transition={{ type: "spring", stiffness: 160, damping: 24 }}
                      />
                    </div>
                  )}
                  {perFileErrors[idx] && (
                    <p className="px-3 pb-2 text-xs text-red-500 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> {perFileErrors[idx]}
                    </p>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}
