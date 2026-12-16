import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";
import { createUploadProgressHandler, type UploadProgressSnapshot } from "@/lib/upload-progress";

export interface Report {
  id: string;
  year: number;
  crv?: string;
  bankReference?: string;
  paymentMethodId?: string | null;
  bankReceipt?: string | null;
  paymentMethod?: {
    id: string;
    value: string;
    description: string;
    note?: string;
  } | null;
  remark?: string;
  file?: string;
  reportedAt: string;
  reportRequestId?: string;
  status?: {
    value: string;
    description: string;
  };
  reportingFee?: {
    id: string;
    amount: string;
    currency: string;
    currentActionState: "DRAFT" | "ISSUED" | "PROCESSING" | "PAID" | "RECONCILED";
  };
}

export interface PortalReportRequest {
  id: string;
  title: string;
  description?: string;
  year: number;
  dueDate: string;
  isActive: boolean;
  reports: { id: string }[];
}

export function usePortalReports() {
  return useQuery<Report[]>({
    queryKey: ["portal-reports"],
    queryFn: async () => {
      const res = await api.get(`/church-portal/reports`);
      return res.data.data.reports || [];
    },
  });
}

export function useFeePreview(reportRequestId?: string) {
  return useQuery({
    queryKey: ["fee-preview", reportRequestId],
    queryFn: async () => {
      const res = await api.get(`/church-portal/fee-preview`, {
        params: { reportRequestId },
      });
      return res.data.data.preview;
    },
    enabled: true, // we want to fetch the global fee if no request is linked
  });
}

export function usePortalReportRequests() {
  return useQuery<PortalReportRequest[]>({
    queryKey: ["portal-report-requests"],
    queryFn: async () => {
      const res = await api.get(`/church-portal/report-requests`);
      return res.data.data.requests || [];
    },
  });
}

export function useCreatePortalReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      year,
      crv,
      bankReference,
      paymentMethodId,
      reportedAt,
      remark,
      report,
      receipt,
      reportRequestId,
      onProgress,
    }: {
      year: number;
      crv?: string;
      bankReference?: string;
      paymentMethodId?: string;
      reportedAt?: string;
      remark?: string;
      report?: File;
      receipt?: File;
      reportRequestId?: string;
      onProgress?: (snapshot: UploadProgressSnapshot) => void;
    }) => {
      const formData = new FormData();
      formData.append("year", String(year));
      
      const reportDate = reportedAt ? new Date(reportedAt) : new Date();
      const dateYear = reportDate.getFullYear();
      const month = String(reportDate.getMonth() + 1).padStart(2, '0');
      const day = String(reportDate.getDate()).padStart(2, '0');
      const formattedDate = `${dateYear}-${month}-${day}T00:00:00Z`;
      formData.append("reportedAt", formattedDate);

      if (crv) formData.append("crv", crv);
      if (bankReference) formData.append("bankReference", bankReference);
      if (paymentMethodId) formData.append("paymentMethodId", paymentMethodId);
      if (remark) formData.append("remark", remark);
      if (report) formData.append("report", report);
      if (receipt) formData.append("receipt", receipt);
      if (reportRequestId) formData.append("reportRequestId", reportRequestId);

      const res = await api.post(`/church-portal/reports`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: createUploadProgressHandler(onProgress),
      });
      return res.data.data.report;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["portal-reports"] });
    },
  });
}



export interface PaymentMethod {
  id: string;
  value: string;
  description: string;
  note: string;
  config: {
    isEnabled: boolean;
    accountName?: string;
    accountNumber?: string;
    bankName?: string;
    phoneNumber?: string;
    instructions?: string;
  } | null;
}

export function usePaymentMethods() {
  return useQuery<PaymentMethod[]>({
    queryKey: ["church-payment-methods"],
    queryFn: async () => {
      const res = await api.get(`/church-portal/payment-methods`);
      return res.data.data.methods || [];
    },
  });
}

export function useVerifyPayment() {
  return useMutation({
    mutationFn: async ({
      reference,
      suffix,
      paymentMethodId,
      phoneNumber,
    }: {
      reference: string;
      suffix?: string;
      paymentMethodId?: string;
      phoneNumber?: string;
    }) => {
      const res = await api.post(`/church-portal/verify`, {
        reference,
        suffix,
        paymentMethodId,
        phoneNumber,
      });
      return res.data.data.verification;
    },
  });
}
