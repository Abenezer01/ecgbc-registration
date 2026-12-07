"use client";

import React, { useEffect, useState } from "react";
import { useFinanceSummary, useReportingFees } from "../../../../hooks/useFinance";
import { FeeTable } from "../../../../components/finance/FeeTable";
import { useFeeDialogs } from "../../../../components/finance/useFeeDialogs";
import { Pagination, Input, Select, Button } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { Search, X } from "lucide-react";

export default function FinanceFeesPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [yearFilter, setYearFilter] = useState<string>("");
  const [missingCrvOnly, setMissingCrvOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const limit = 20;
  const { hasPermission } = useAuth();
  const canSend = hasPermission(PERMISSIONS.FINANCE_SEND_INVOICE);
  const canPay = hasPermission(PERMISSIONS.FINANCE_RECORD_PAYMENT);
  const canVerify = hasPermission(PERMISSIONS.FINANCE_VERIFY_RECEIPT) || canPay;
  const { openSend, openPay, openVerify, dialogs } = useFeeDialogs();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get("status");
    const search = params.get("search");
    const year = params.get("year");
    const missingCrv = params.get("missingCrv");
    if (status) setStatusFilter(status);
    if (search) setSearchQuery(search);
    if (year) setYearFilter(year);
    if (missingCrv === "true") setMissingCrvOnly(true);
  }, []);

  const { data: summaryData } = useFinanceSummary();
  const availableYears = summaryData?.availableYears || [];

  const { data, isLoading } = useReportingFees({
    page,
    limit,
    status: statusFilter || undefined,
    search: searchQuery.trim() || undefined,
    year: yearFilter ? Number(yearFilter) : undefined,
    missingCrv: missingCrvOnly || undefined,
  });

  const hasActiveFilters = Boolean(statusFilter || yearFilter || missingCrvOnly || searchQuery);

  const clearFilters = () => {
    setStatusFilter("");
    setYearFilter("");
    setMissingCrvOnly(false);
    setSearchQuery("");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
          <Input
            placeholder="Search by member name, certificate, bank ref, or CRV..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-40">
            <Select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr} E.C.
                </option>
              ))}
            </Select>
          </div>

          <div className="w-48">
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="RECONCILED">Reconciled</option>
              <option value="PROCESSING">Processing</option>
              <option value="ISSUED">Issued / Invoiced</option>
              <option value="DRAFT">Draft</option>
            </Select>
          </div>

          <button
            type="button"
            onClick={() => {
              setMissingCrvOnly((prev) => !prev);
              setPage(1);
            }}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              missingCrvOnly
                ? "bg-violet-50 border-violet-300 text-violet-700 dark:bg-violet-950/30 dark:border-violet-800 dark:text-violet-300"
                : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300"
            }`}
          >
            Missing CRV Only
          </button>

          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="gap-1 text-xs">
              <X className="h-3.5 w-3.5" /> Reset
            </Button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <FeeTable
          fees={data?.fees || []}
          isLoading={isLoading}
          onSendClick={openSend}
          onPayClick={openPay}
          onVerifyClick={openVerify}
          canSend={canSend}
          canPay={canPay}
          canVerify={canVerify}
        />
        {data && data.total > limit && (
          <div className="p-4 border-t border-zinc-200 dark:border-zinc-800">
            <Pagination
              page={page}
              pageSize={limit}
              total={data.total}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>

      {dialogs}
    </div>
  );
}
