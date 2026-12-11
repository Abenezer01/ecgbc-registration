import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { extractData, extractPaginatedData } from "../lib/response-parser";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FeeStatusType {
  PENDING: "PENDING";
  SENT: "SENT";
  PAID: "PAID";
}

export interface PaymentMethodRef {
  id: string;
  value: string;
  description: string;
  note?: string;
}

export interface ReportingFee {
  id: string;
  reportId: string;
  memberId: string;
  amount: string;
  currency: string;
  currentActionState: "DRAFT" | "ISSUED" | "PROCESSING" | "PAID" | "RECONCILED";

  crv?: string;
  paymentMethod?: PaymentMethodRef | null;
  note?: string;
  sentAt?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
  member?: {
    id: string;
    name: string;
    nameEn?: string;
    email?: string;
    certificateNo?: string;
    city?: string;
    region?: {
      id: string;
      description: string;
    };
    memberCategory?: {
      id: string;
      value: string;
      description: string;
    };
    type?: {
      id: string;
      value: string;
      description: string;
    };
  };
  report?: {
    id: string;
    year: number;
    crv?: string;
    bankReference?: string;
    bankReceipt?: string | null;
    paymentMethodId?: string | null;
    paymentMethod?: PaymentMethodRef | null;
    file?: string;
    reportedAt?: string;
    status?: {
      id: string;
      value: string;
      description: string;
    };
  };
}

export interface FinanceSummary {
  currency: string;
  totalCollected: number;
  paidCount: number;
  reconciledAmount?: number;
  reconciledCount?: number;
  paidOnlyCount?: number;
  pendingAmount: number;
  pendingCount: number;
  sentAmount: number;
  sentCount: number;
  draftAmount?: number;
  draftCount?: number;
  totalExpected?: number;
  totalCount?: number;
  collectionRate?: number;
  crvIssuedCount?: number;
  crvMissingCount?: number;
}

export interface FinanceYearlyMetric {
  year: number;
  label: string;
  collected: number;
  outstanding: number;
  draft: number;
  total: number;
  paidCount: number;
  totalCount: number;
  collectionRate: number;
}

export interface FinanceMonthlyTrendItem {
  month: string;
  collected: number;
  invoiced: number;
  count: number;
}

export interface FinanceStatusSlice {
  state: string;
  label: string;
  count: number;
  amount: number;
}

export interface FinanceGroupBreakdown {
  name: string;
  collected: number;
  outstanding: number;
  draft: number;
  total: number;
  paidCount: number;
  count: number;
  collectionRate: number;
}

export interface FinanceAlertsSummary {
  needsVerificationCount: number;
  draftReadyCount: number;
  awaitingPaymentCount: number;
  paidMissingCrvCount: number;
  reportsWithoutFeeCount: number;
}

export interface FinanceSummaryResponse {
  availableYears: number[];
  selectedYear: number | null;
  activeCurrency: string;
  summaries: FinanceSummary[];
  byYear: FinanceYearlyMetric[];
  monthlyTrend: FinanceMonthlyTrendItem[];
  statusBreakdown: FinanceStatusSlice[];
  byCategory: FinanceGroupBreakdown[];
  byFellowship: FinanceGroupBreakdown[];
  alerts: FinanceAlertsSummary;
  recentFees: ReportingFee[];
  actionQueue: ReportingFee[];
}

export interface CategoryFeeRate {
  id: string;
  categoryId: string;
  amount: string;
  currency: string;
  description?: string;
  category: {
    id: string;
    value: string;
    description: string;
  };
}

export interface PaymentMethodConfig {
  id?: string;
  isEnabled: boolean;
  accountName?: string;
  accountNumber?: string;
  bankName?: string;
  phoneNumber?: string;
  instructions?: string;
}

export interface PaymentMethod {
  id: string;
  value: string;
  description: string;
  note: string;
  config: PaymentMethodConfig | null;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function useFinanceSummary(params?: {
  year?: number | null;
  currency?: string | null;
}) {
  return useQuery<FinanceSummaryResponse>({
    queryKey: ["finance-summary", params?.year ?? "all", params?.currency ?? "default"],
    queryFn: async () => {
      const res = await api.get(`/finance/summary`, {
        params: {
          year: params?.year || undefined,
          currency: params?.currency || undefined,
        },
      });
      return extractData(res) as any;
    },
  });
}

export function useCategoryFeeRates() {
  return useQuery<CategoryFeeRate[]>({
    queryKey: ["finance-fee-rates"],
    queryFn: async () => {
      const res = await api.get(`/finance/fee-rates`);
      const data = extractData(res) as any;
      return data.rates || [];
    },
  });
}

export function useReportingFees(params: {
  page?: number;
  limit?: number;
  status?: string;
  memberId?: string;
  search?: string;
  year?: number;
  missingCrv?: boolean;
}) {
  return useQuery<{ fees: ReportingFee[]; total: number }>({
    queryKey: ["finance-fees", params],
    queryFn: async () => {
      const res = await api.get(`/finance/fees`, {
        params: {
          _page: params.page || 1,
          _limit: params.limit || 20,
          status: params.status || undefined,
          memberId: params.memberId || undefined,
          search: params.search || undefined,
          year: params.year || undefined,
          missingCrv: params.missingCrv ? "true" : undefined,
        },
      });
      const data = extractPaginatedData(res);
      return { fees: data.data.fees || [], total: data.meta?.total || 0 };
    },
  });
}

export function usePaymentMethods() {
  return useQuery<PaymentMethod[]>({
    queryKey: ["payment-methods-admin"],
    queryFn: async () => {
      const res = await api.get(`/finance/payment-methods`);
      return res.data.data.methods;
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
      excludeReportId,
    }: {
      reference: string;
      suffix?: string;
      paymentMethodId?: string;
      phoneNumber?: string;
      excludeReportId?: string;
    }) => {
      const res = await api.post(`/finance/verify`, {
        reference,
        suffix,
        paymentMethodId,
        phoneNumber,
        excludeReportId,
      });
      return res.data.data.verification;
    },
  });
}

export function useFeePreview(memberId: string, reportRequestId?: string) {
  return useQuery({
    queryKey: ["admin-fee-preview", memberId, reportRequestId],
    queryFn: async () => {
      const res = await api.get(`/finance/fees/preview`, {
        params: { memberId, reportRequestId },
      });
      return (extractData(res) as any).preview;
    },
    enabled: !!memberId,
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export function useUpdatePaymentMethods() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (methodsToUpdate: { id: string; data: Partial<PaymentMethodConfig> }[]) => {
      return Promise.all(
        methodsToUpdate.map((m) => api.put(`/finance/payment-methods/${m.id}`, m.data))
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payment-methods-admin"] });
    },
  });
}

export function useUpsertFeeRate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      categoryId,
      amount,
      currency,
      description,
    }: {
      categoryId: string;
      amount: number;
      currency?: string;
      description?: string;
    }) => {
      const res = await api.put(`/finance/fee-rates/${categoryId}`, {
        amount,
        currency,
        description,
      });
      return extractData(res) as any;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["finance-fee-rates"] });
    },
  });
}

export function useGenerateFee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reportId }: { reportId: string }) => {
      const res = await api.post(`/finance/fees/generate`, { reportId });
      return extractData(res) as any;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
      queryClient.invalidateQueries({ queryKey: ["finance-fees"] });
      // We also invalidate member-reports because generating a fee updates the report's included fee
      queryClient.invalidateQueries({ queryKey: ["member-reports"] });
    },
  });
}

export function useSendFee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ feeId }: { feeId: string }) => {
      const res = await api.patch(`/finance/fees/${feeId}/send`);
      return extractData(res) as any;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
      queryClient.invalidateQueries({ queryKey: ["finance-fees"] });
      queryClient.invalidateQueries({ queryKey: ["member-reports"] });
    },
  });
}

export function useMarkFeePaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      feeId,
      note,
    }: {
      feeId: string;
      note?: string;
    }) => {
      const res = await api.patch(`/finance/fees/${feeId}/pay`, { note });
      return extractData(res) as any;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
      queryClient.invalidateQueries({ queryKey: ["finance-fees"] });
      queryClient.invalidateQueries({ queryKey: ["member-reports"] });
    },
  });
}

