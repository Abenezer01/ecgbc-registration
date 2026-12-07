"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import toast from "react-hot-toast";
import { RefreshCw, Download, ArrowRight, Sparkles } from "lucide-react";
import { useFinanceSummary } from "../../../hooks/useFinance";
import { FinanceSummaryCards } from "../../../components/finance/FinanceSummaryCards";
import { FinanceAlerts } from "../../../components/finance/FinanceAlerts";
import { FinanceAnalytics } from "../../../components/finance/FinanceAnalytics";
import { FeeTable } from "../../../components/finance/FeeTable";
import { useFeeDialogs } from "../../../components/finance/useFeeDialogs";
import { Button, Select } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { resolveReportCrv } from "@/components/finance/CrvDocumentCell";

export default function FinanceDashboardPage() {
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [queueTab, setQueueTab] = useState<"attention" | "recent">("attention");
  const queueSectionRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isFetching, refetch } = useFinanceSummary({
    year: selectedYear,
    currency: selectedCurrency,
  });
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canExport = hasPermission(PERMISSIONS.FINANCE_EXPORT);
  const canSendInvoice = hasPermission(PERMISSIONS.FINANCE_SEND_INVOICE);
  const canRecordPayment = hasPermission(PERMISSIONS.FINANCE_RECORD_PAYMENT);
  const canVerifyReceipt = hasPermission(PERMISSIONS.FINANCE_VERIFY_RECEIPT);
  const { openSend, openPay, openVerify, dialogs } = useFeeDialogs();

  const summaries = data?.summaries || [];
  const activeCurrency = data?.activeCurrency || summaries[0]?.currency || "ETB";
  const activeSummary =
    summaries.find((s) => s.currency === activeCurrency) ||
    summaries[0] || {
      currency: "ETB",
      totalCollected: 0,
      paidCount: 0,
      pendingAmount: 0,
      pendingCount: 0,
      sentAmount: 0,
      sentCount: 0,
    };

  const navigateToFees = (opts?: { status?: string; missingCrv?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.status) params.set("status", opts.status);
    if (opts?.missingCrv) params.set("missingCrv", "true");
    if (selectedYear) params.set("year", String(selectedYear));
    const qs = params.toString();
    router.push(qs ? `/finance/fees?${qs}` : "/finance/fees");
  };

  const handleExportWorkbook = () => {
    if (!data) return;
    try {
      const workbook = XLSX.utils.book_new();

      const summarySheet = XLSX.utils.json_to_sheet(
        summaries.map((s) => ({
          Currency: s.currency,
          "Reporting Year": selectedYear ? `${selectedYear} E.C.` : "All Years",
          "Collected Amount": s.totalCollected,
          "Settled Count": s.paidCount,
          "Reconciled Count": s.reconciledCount ?? 0,
          "Processing Amount": s.pendingAmount,
          "Processing Count": s.pendingCount,
          "Issued Amount": s.sentAmount,
          "Issued Count": s.sentCount,
          "Draft Amount": s.draftAmount ?? 0,
          "Draft Count": s.draftCount ?? 0,
          "Total Expected": s.totalExpected ?? 0,
          "Collection Rate (%)": s.collectionRate ?? 0,
          "CRV Issued": s.crvIssuedCount ?? 0,
          "CRV Missing": s.crvMissingCount ?? 0,
        }))
      );
      XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

      if (data.byYear?.length) {
        const yearSheet = XLSX.utils.json_to_sheet(
          data.byYear.map((y) => ({
            Year: y.label,
            Collected: y.collected,
            Outstanding: y.outstanding,
            Draft: y.draft,
            Total: y.total,
            "Paid Fees": y.paidCount,
            "Total Fees": y.totalCount,
            "Collection Rate (%)": y.collectionRate,
          }))
        );
        XLSX.utils.book_append_sheet(workbook, yearSheet, "By Year");
      }

      if (data.byCategory?.length) {
        const catSheet = XLSX.utils.json_to_sheet(
          data.byCategory.map((c) => ({
            Category: c.name,
            Collected: c.collected,
            Outstanding: c.outstanding,
            Draft: c.draft,
            Total: c.total,
            "Paid Count": c.paidCount,
            "Total Count": c.count,
            "Collection Rate (%)": c.collectionRate,
          }))
        );
        XLSX.utils.book_append_sheet(workbook, catSheet, "By Category");
      }

      if (data.byFellowship?.length) {
        const felSheet = XLSX.utils.json_to_sheet(
          data.byFellowship.map((f) => ({
            Fellowship: f.name,
            Collected: f.collected,
            Outstanding: f.outstanding,
            Draft: f.draft,
            Total: f.total,
            "Paid Count": f.paidCount,
            "Total Count": f.count,
            "Collection Rate (%)": f.collectionRate,
          }))
        );
        XLSX.utils.book_append_sheet(workbook, felSheet, "By Fellowship");
      }

      const ledgerSource = [...(data.actionQueue || []), ...(data.recentFees || [])];
      const uniqueFees = Array.from(
        new Map(ledgerSource.map((f) => [f.id, f])).values()
      );
      if (uniqueFees.length) {
        const feeSheet = XLSX.utils.json_to_sheet(
          uniqueFees.map((f) => ({
            Member: f.member?.name || "Unknown",
            "Certificate No": f.member?.certificateNo || "",
            Category: f.member?.memberCategory?.description || "",
            "Report Year": f.report?.year ?? "",
            Amount: Number(f.amount) || 0,
            Currency: f.currency || "ETB",
            Status: f.currentActionState,
            "Bank Reference": f.report?.bankReference || "",
            CRV: resolveReportCrv(f) || "",
            "Paid At": f.paidAt ? new Date(f.paidAt).toISOString().split("T")[0] : "",
          }))
        );
        XLSX.utils.book_append_sheet(workbook, feeSheet, "Recent & Queue");
      }

      const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const yearTag = selectedYear ? `${selectedYear}EC` : "AllYears";
      saveAs(
        new Blob([buffer], { type: "application/octet-stream" }),
        `ECGBC_Finance_Summary_${yearTag}.xlsx`
      );
      toast.success("Finance report exported");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export Excel report");
    }
  };

  const actionQueue = data?.actionQueue || [];
  const recentFees = data?.recentFees || [];
  const effectiveTab =
    queueTab === "attention" && actionQueue.length === 0 && recentFees.length > 0
      ? "recent"
      : queueTab;
  const displayedFees = effectiveTab === "attention" ? actionQueue : recentFees;

  return (
    <div className="space-y-6">
      {/* Command Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Financial Intelligence &amp; Operations
            </h2>
            <p className="text-xs text-zinc-500">
              {selectedYear
                ? `Filtered to ${selectedYear} E.C. reporting cycle (${activeCurrency})`
                : `All reporting cycles combined (${activeCurrency})`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-36">
            <Select
              value={selectedYear ? String(selectedYear) : ""}
              onChange={(e) =>
                setSelectedYear(e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">All Years</option>
              {(data?.availableYears || []).map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr} E.C.
                </option>
              ))}
            </Select>
          </div>

          {summaries.length > 1 && (
            <div className="w-28">
              <Select
                value={activeCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value || null)}
              >
                {summaries.map((s) => (
                  <option key={s.currency} value={s.currency}>
                    {s.currency}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {canExport && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportWorkbook}
              disabled={isLoading || !data}
              className="gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            onClick={() => navigateToFees()}
            className="gap-1.5"
          >
            All Fees
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Operational Insights & Alerts */}
      <FinanceAlerts
        alerts={data?.alerts}
        isLoading={isLoading}
        onFocusQueue={() => {
          setQueueTab("attention");
          queueSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onOpenFees={navigateToFees}
        onOpenReports={() => router.push("/reports")}
      />

      {/* KPI Cards */}
      <FinanceSummaryCards
        summary={activeSummary}
        isLoading={isLoading}
        onFilterStatus={(status) => navigateToFees({ status })}
      />

      {/* Interactive Analytics Charts */}
      <FinanceAnalytics
        data={data}
        currency={activeCurrency}
        collectionRate={activeSummary.collectionRate ?? 0}
        isLoading={isLoading}
        onSelectYear={(yr) =>
          setSelectedYear((prev) => (prev === yr ? null : yr))
        }
      />

      {/* Priority Queue & Recent Activity */}
      <section ref={queueSectionRef}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              Fee Operations
            </h2>
            <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setQueueTab("attention")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveTab === "attention"
                    ? "bg-white dark:bg-zinc-900 shadow-sm text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300"
                }`}
              >
                Needs Action ({actionQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueTab("recent")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveTab === "recent"
                    ? "bg-white dark:bg-zinc-900 shadow-sm text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300"
                }`}
              >
                Recent Activity ({recentFees.length})
              </button>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigateToFees()}
          >
            View All Fees
          </Button>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <FeeTable
            fees={displayedFees}
            isLoading={isLoading}
            onSendClick={openSend}
            onPayClick={openPay}
            onVerifyClick={openVerify}
            canSend={canSendInvoice}
            canPay={canRecordPayment}
            canVerify={canVerifyReceipt || canRecordPayment}
          />
        </div>
      </section>

      {dialogs}
    </div>
  );
}
