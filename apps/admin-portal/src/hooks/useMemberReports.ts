import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { extractData, extractPaginatedData } from "../lib/response-parser";
import { createUploadProgressHandler, type UploadProgressSnapshot } from "../lib/upload-progress";

export interface Report {
  id: string;
  year: number;
  crv?: string;
  remark?: string;
  file?: string;
  reportedAt: string;
  bankReference?: string;
  paymentMethodId?: string | null;
  bankReceipt?: string | null;
  paymentMethod?: {
    id: string;
    value: string;
    description: string;
    note?: string;
  } | null;
  status?: {
    value: string;
    description: string;
  };
  reportRequest?: {
    id: string;
    title: string;
    year: number;
  };
  reportingFee?: {
    id: string;
    amount: string;
    currency: string;
    status?: string;
    currentActionState?: string;
    crv?: string;
    note?: string;
    paidAt?: string;
    sentAt?: string;
    createdAt?: string;
    updatedAt?: string;
  };
}

export function useMemberReports(memberId: string) {
  return useQuery<Report[]>({
    queryKey: ["member-reports", memberId],
    queryFn: async () => {
      const res = await api.get(`/reports`, {
        params: {
          memberId,
          _limit: 100,
        },
      });
      const { data } = extractPaginatedData(res);
      return (data as any).reports || [];
    },
    enabled: !!memberId,
  });
}

export function useCreateMemberReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      memberId,
      year,
      crv,
      reportedAt,
      remark,
      bankReference,
      bankSuffix,
      paymentMethodId,
      report,
      receipt,
      reportRequestId,
      onProgress,
    }: {
      memberId: string;
      year: number;
      crv?: string;
      reportedAt?: string;
      remark?: string;
      bankReference?: string;
      bankSuffix?: string;
      paymentMethodId?: string;
      report?: File;
      receipt?: File;
      reportRequestId?: string;
      onProgress?: (snapshot: UploadProgressSnapshot) => void;
    }) => {
      const formData = new FormData();
      formData.append("member", memberId);
      formData.append("year", String(year));

      const reportDate = reportedAt ? new Date(reportedAt) : new Date();
      const dateYear = reportDate.getFullYear();
      const month = String(reportDate.getMonth() + 1).padStart(2, '0');
      const day = String(reportDate.getDate()).padStart(2, '0');
      const formattedDate = `${dateYear}-${month}-${day}T00:00:00Z`;
      formData.append("reportedAt", formattedDate);

      if (crv) formData.append("crv", crv);
      if (remark) formData.append("remark", remark);
      if (bankReference) formData.append("bankReference", bankReference);
      if (bankSuffix) formData.append("bankSuffix", bankSuffix);
      if (paymentMethodId) formData.append("paymentMethodId", paymentMethodId);
      if (report) formData.append("report", report);
      if (receipt) formData.append("receipt", receipt);
      if (reportRequestId) formData.append("reportRequestId", reportRequestId);

      const res = await api.post(`/reports/member`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: createUploadProgressHandler(onProgress),
      });
      const data = extractData(res);
      return (data as any).report;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-reports", variables.memberId] });
    },
  });
}

export function useUpdateMemberReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      reportId,
      memberId,
      crv,
      reportedAt,
      remark,
      bankReference,
      bankSuffix,
      paymentMethodId,
      report,
      receipt,
      onProgress,
    }: {
      reportId: string;
      memberId: string;
      crv?: string;
      reportedAt?: string;
      remark?: string;
      bankReference?: string;
      bankSuffix?: string;
      paymentMethodId?: string;
      report?: File;
      receipt?: File | "remove";
      onProgress?: (snapshot: UploadProgressSnapshot) => void;
    }) => {
      const formData = new FormData();
      formData.append("reportId", reportId);

      const reportDate = reportedAt ? new Date(reportedAt) : new Date();
      const dateYear = reportDate.getFullYear();
      const month = String(reportDate.getMonth() + 1).padStart(2, '0');
      const day = String(reportDate.getDate()).padStart(2, '0');
      const formattedDate = `${dateYear}-${month}-${day}T00:00:00Z`;
      formData.append("reportedAt", formattedDate);

      if (crv) formData.append("crv", crv);
      if (remark !== undefined) formData.append("remark", remark);
      if (bankReference) formData.append("bankReference", bankReference);
      if (bankSuffix) formData.append("bankSuffix", bankSuffix);
      if (paymentMethodId !== undefined) formData.append("paymentMethodId", paymentMethodId);
      if (report) formData.append("report", report);
      if (receipt === "remove") {
        formData.append("bankReceipt", "remove");
      } else if (receipt) {
        formData.append("receipt", receipt);
      }

      const res = await api.patch(`/reports/member`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: createUploadProgressHandler(onProgress),
      });
      const data = extractData(res);
      return (data as any).report;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-reports", variables.memberId] });
    },
  });
}

export function useDeleteMemberReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reportId }: { reportId: string; memberId: string }) => {
      await api.delete(`/reports/member/${reportId}`);
      return reportId;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["member-reports", variables.memberId] });
    },
  });
}