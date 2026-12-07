import React from "react";
import { DollarSign, Clock, FileCheck2, Send, ArrowUpRight } from "lucide-react";
import { FinanceSummary } from "../../hooks/useFinance";
import { formatCurrency } from "@/lib/utils";

interface FinanceSummaryCardsProps {
  summary: FinanceSummary;
  isLoading: boolean;
  onFilterStatus?: (status: string) => void;
}

export function FinanceSummaryCards({
  summary,
  isLoading,
  onFilterStatus,
}: FinanceSummaryCardsProps) {
  const currency = summary?.currency || "ETB";
  const collected = summary?.totalCollected || 0;
  const expected = summary?.totalExpected || collected + (summary?.pendingAmount || 0) + (summary?.sentAmount || 0) + (summary?.draftAmount || 0);
  const collectionRate =
    summary?.collectionRate ??
    (expected > 0 ? Math.round((collected / expected) * 1000) / 10 : 0);

  const inPipelineAmount = (summary?.pendingAmount || 0) + (summary?.sentAmount || 0);
  const crvIssued = summary?.crvIssuedCount ?? 0;
  const paidCount = summary?.paidCount ?? 0;
  const crvCoverage =
    paidCount > 0 ? Math.round((crvIssued / paidCount) * 100) : 0;

  const cards = [
    {
      label: "Collected Revenue",
      value: formatCurrency(collected, currency, 0),
      subtitle: `${paidCount} settled · ${collectionRate}% of ${formatCurrency(expected, currency, 0)}`,
      progress: Math.min(100, collectionRate),
      progressColor: "bg-emerald-500",
      icon: DollarSign,
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-50 dark:bg-emerald-950/30",
      statusTarget: "PAID",
    },
    {
      label: "Awaiting Verification / Payment",
      value: formatCurrency(inPipelineAmount, currency, 0),
      subtitle: `${summary?.pendingCount || 0} processing · ${summary?.sentCount || 0} invoiced`,
      progress: expected > 0 ? Math.min(100, Math.round((inPipelineAmount / expected) * 100)) : 0,
      progressColor: "bg-blue-500",
      icon: Clock,
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-50 dark:bg-blue-950/30",
      statusTarget: (summary?.pendingCount || 0) > 0 ? "PROCESSING" : "ISSUED",
    },
    {
      label: "Draft Invoices",
      value: formatCurrency(summary?.draftAmount || 0, currency, 0),
      subtitle: `${summary?.draftCount || 0} fee${(summary?.draftCount || 0) === 1 ? "" : "s"} ready to dispatch`,
      progress: expected > 0 ? Math.min(100, Math.round(((summary?.draftAmount || 0) / expected) * 100)) : 0,
      progressColor: "bg-amber-500",
      icon: Send,
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-50 dark:bg-amber-950/30",
      statusTarget: "DRAFT",
    },
    {
      label: "CRV & Reconciliation",
      value: `${crvIssued} / ${paidCount}`,
      subtitle: `${crvCoverage}% CRV issued · ${summary?.reconciledCount || 0} reconciled`,
      progress: crvCoverage,
      progressColor: "bg-violet-500",
      icon: FileCheck2,
      color: "text-violet-600 dark:text-violet-400",
      bg: "bg-violet-50 dark:bg-violet-950/30",
      statusTarget: "RECONCILED",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((card) => {
        const clickable = Boolean(onFilterStatus) && !isLoading;
        return (
          <div
            key={card.label}
            onClick={() => clickable && onFilterStatus?.(card.statusTarget)}
            className={`group bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-zinc-200 dark:border-zinc-800 shadow-sm transition-all ${
              clickable
                ? "cursor-pointer hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md"
                : ""
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.bg}`}>
                <card.icon className={`h-5 w-5 ${card.color}`} />
              </div>
              {clickable && (
                <ArrowUpRight className="h-4 w-4 text-zinc-300 group-hover:text-zinc-500 dark:text-zinc-600 dark:group-hover:text-zinc-400 transition-colors" />
              )}
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {card.label}
              </p>
              {isLoading ? (
                <div className="h-7 w-28 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mt-1.5" />
              ) : (
                <p className="text-2xl font-bold text-zinc-900 dark:text-white truncate mt-1">
                  {card.value}
                </p>
              )}
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 truncate">
                {isLoading ? "Loading metrics..." : card.subtitle}
              </p>
            </div>

            <div className="mt-4 h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${card.progressColor}`}
                style={{ width: isLoading ? "0%" : `${card.progress}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
