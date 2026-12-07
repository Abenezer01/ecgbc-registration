"use client";

import React from "react";
import {
  ShieldAlert,
  Send,
  Receipt,
  FilePlus2,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { FinanceAlertsSummary } from "@/hooks/useFinance";

interface FinanceAlertsProps {
  alerts?: FinanceAlertsSummary;
  isLoading: boolean;
  onFocusQueue?: () => void;
  onOpenFees: (query?: { status?: string; missingCrv?: boolean }) => void;
  onOpenReports: () => void;
}

export function FinanceAlerts({
  alerts,
  isLoading,
  onFocusQueue,
  onOpenFees,
  onOpenReports,
}: FinanceAlertsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (!alerts) return null;

  const items = [
    alerts.needsVerificationCount > 0 && {
      key: "verify",
      title: `${alerts.needsVerificationCount} awaiting bank verification`,
      description: "Submitted bank refs ready to verify & mark paid",
      icon: ShieldAlert,
      tone: "border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-50 dark:border-indigo-900/50 dark:bg-indigo-950/20 dark:text-indigo-200",
      iconTone: "text-indigo-600 dark:text-indigo-400",
      onClick: () => (onFocusQueue ? onFocusQueue() : onOpenFees({ status: "PROCESSING" })),
    },
    alerts.draftReadyCount > 0 && {
      key: "drafts",
      title: `${alerts.draftReadyCount} draft invoice${alerts.draftReadyCount === 1 ? "" : "s"}`,
      description: "Ready to dispatch via email to churches",
      icon: Send,
      tone: "border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200",
      iconTone: "text-amber-600 dark:text-amber-400",
      onClick: () => onOpenFees({ status: "DRAFT" }),
    },
    alerts.paidMissingCrvCount > 0 && {
      key: "missing-crv",
      title: `${alerts.paidMissingCrvCount} settled missing CRV`,
      description: "Paid fees needing a CRV number assigned",
      icon: Receipt,
      tone: "border-violet-200 bg-violet-50/70 text-violet-900 hover:bg-violet-50 dark:border-violet-900/50 dark:bg-violet-950/20 dark:text-violet-200",
      iconTone: "text-violet-600 dark:text-violet-400",
      onClick: () => onOpenFees({ missingCrv: true }),
    },
    alerts.reportsWithoutFeeCount > 0 && {
      key: "missing-fees",
      title: `${alerts.reportsWithoutFeeCount} report${alerts.reportsWithoutFeeCount === 1 ? "" : "s"} without fees`,
      description: "Submitted reports with no ReportingFee record",
      icon: FilePlus2,
      tone: "border-rose-200 bg-rose-50/70 text-rose-900 hover:bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-200",
      iconTone: "text-rose-600 dark:text-rose-400",
      onClick: onOpenReports,
    },
  ].filter(Boolean) as Array<{
    key: string;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: string;
    iconTone: string;
    onClick: () => void;
  }>;

  if (items.length === 0) {
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300">
        <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <p className="text-sm font-medium">
          All operational checks clear — no pending verifications, draft invoices, or missing CRVs for this selection.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className={`group text-left rounded-xl border px-4 py-3.5 transition-all flex items-start justify-between gap-3 cursor-pointer ${item.tone}`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${item.iconTone}`} />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{item.title}</p>
                <p className="text-xs opacity-80 mt-0.5 line-clamp-1">{item.description}</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 mt-0.5 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
          </button>
        );
      })}
    </div>
  );
}
