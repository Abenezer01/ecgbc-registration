import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { extractData, extractPaginatedData } from "../lib/response-parser";
import {
  createBatchedProgressReporter,
  createUploadProgressHandler,
  partitionFilesIntoBatches,
  type UploadProgressSnapshot,
} from "../lib/upload-progress";

export interface MemberFile {
  id: string;
  memberId: string;
  fileName: string;
  file: string;
  isFromSelamMinster: boolean;
  createdAt: string;
  expiryDate?: string | null;
  categoryId?: string | null;
  /** Populated when the backend includes the category relation */
  category?: {
    id: string;
    description: string;
    value: string;
    note?: string;
  } | null;
  /** Legacy alias used in some older code paths */
  fileType?: {
    id: string;
    description: string;
    value: string;
  } | null;
}

export function useMemberFiles({ memberId, isFromSelamMinster = false }: { memberId: string; isFromSelamMinster?: boolean }) {
  return useQuery<MemberFile[]>({
    queryKey: ["member-files", memberId, isFromSelamMinster],
    queryFn: async () => {
      const res = await api.get(`/files`, {
        params: {
          memberId,
          isFromSelamMinster: String(isFromSelamMinster),
          _limit: 100,
        },
      });
      const { data } = extractPaginatedData(res);
      return (data as any).files || [];
    },
    enabled: !!memberId,
  });
}

export function useExpiringFiles(days: number = 30, enabled: boolean = true) {
  return useQuery<MemberFile[]>({
    queryKey: ["expiring-files", days],
    queryFn: async () => {
      const res = await api.get(`/files/expiring`, {
        params: { days },
      });
      return res.data?.data?.files || [];
    },
    enabled,
  });
}

export function useUploadMemberFiles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      memberId,
      files,
      isFromSelamMinster = false,
      fileTypeId,
      fileCategoryIds,
      onProgress,
    }: {
      memberId: string;
      files: File[];
      isFromSelamMinster?: boolean;
      /** Single category applied to all files (legacy) */
      fileTypeId?: string;
      /** Per-file category IDs — index-aligned with `files` array */
      fileCategoryIds?: string[];
      onProgress?: (snapshot: UploadProgressSnapshot) => void;
    }) => {
      const resolvedCategoryIds =
        fileCategoryIds && fileCategoryIds.length > 0
          ? files.map((_, idx) => fileCategoryIds[idx] || "")
          : fileTypeId
            ? files.map(() => fileTypeId)
            : [];

      const batches = partitionFilesIntoBatches(files, resolvedCategoryIds);
      const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
      const reporter = createBatchedProgressReporter(totalBytes, onProgress);
      const uploadedFiles: MemberFile[] = [];

      for (const batch of batches) {
        const formData = new FormData();
        formData.append("member", memberId);
        if (isFromSelamMinster) formData.append("isFromSelamMinster", "true");

        if (batch.categoryIds.length > 0) {
          formData.append("fileCategoryIds", JSON.stringify(batch.categoryIds));
        }

        batch.files.forEach((file) => formData.append("memberFiles", file));

        const res = await api.post(`/files/member/bulk-upload`, formData, {
          onUploadProgress: reporter.createBatchHandler(batch.totalBytes),
        });
        reporter.markBatchComplete(batch.totalBytes);
        const data = extractData(res);
        if (Array.isArray((data as any)?.files)) {
          uploadedFiles.push(...(data as any).files);
        }
      }

      return uploadedFiles;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-files", variables.memberId] });
      queryClient.invalidateQueries({ queryKey: ["document-completeness", variables.memberId] });
    },
  });
}

export function useUpdateMemberFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      fileId,
      memberId,
      fileName,
      categoryId,
      expiryDate,
      newFile,
      onProgress,
    }: {
      fileId: string;
      memberId: string;
      fileName?: string;
      categoryId?: string | null;
      expiryDate?: string | null;
      /** Optional replacement file binary */
      newFile?: File | null;
      onProgress?: (snapshot: UploadProgressSnapshot) => void;
    }) => {
      // Always use FormData so we can optionally attach a file
      const formData = new FormData();
      if (fileName   !== undefined) formData.append("fileName",   fileName);
      if (categoryId !== undefined) formData.append("categoryId", categoryId ?? "");
      if (expiryDate !== undefined) formData.append("expiryDate", expiryDate ?? "");
      if (newFile)                  formData.append("file",        newFile);

      const res = await api.patch(`/files/${fileId}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: createUploadProgressHandler(onProgress),
      });
      const data = extractData(res);
      return (data as any).file;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-files", variables.memberId] });
      queryClient.invalidateQueries({ queryKey: ["document-completeness", variables.memberId] });
    },
  });
}

export function useDeleteMemberFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ fileId }: { fileId: string; memberId: string }) => {
      const res = await api.delete(`/files/${fileId}`);
      return extractData(res);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-files", variables.memberId] });
      queryClient.invalidateQueries({ queryKey: ["document-completeness", variables.memberId] });
    },
  });
}
