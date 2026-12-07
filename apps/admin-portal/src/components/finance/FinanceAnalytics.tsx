"use client";

import React, { useState } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  FinanceSummaryResponse,
} from "@/hooks/useFinance";
import { formatCurrency } from "@/lib/utils";

interface FinanceAnalyticsProps {
  data?: FinanceSummaryResponse;
  currency: string;
  collectionRate: number;
  isLoading: boolean;
  onSelectYear?: (year: number) => void;
}

const STATE_COLORS: Record<string, string> = {
  RECONCILED: "#059669",
  PAID: "#10b981",
  PROCESSING: "#6366f1",
  ISSUED: "#3b82f6",
  DRAFT: "#f59e0b",
};

function FinanceTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; payload?: any }>;
  label?: string;
  currency: string;
}) {
  if (!active || !payload?.length) return null;
  const rowPayload = payload[0]?.payload;

  return (
    <div className="rounded-xl bg-zinc-950/95 text-zinc-50 px-3.5 py-2.5 shadow-xl border border-zinc-800 text-xs space-y-1.5 min-w-[160px]">
      {label && <p className="font-semibold text-zinc-200 border-b border-zinc-800 pb-1">{label}</p>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-300">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: entry.color || "#3b82f6" }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold text-white">
            {formatCurrency(entry.value ?? 0, currency, 0)}
          </span>
        </div>
      ))}
      {typeof rowPayload?.collectionRate === "number" && (
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-zinc-800 text-emerald-400 font-medium">
          <span>Collection Rate</span>
          <span>{rowPayload.collectionRate}%</span>
        </div>
      )}
    </div>
  );
}

export function FinanceAnalytics({
  data,
  currency,
  collectionRate,
  isLoading,
  onSelectYear,
}: FinanceAnalyticsProps) {
  const [groupMode, setGroupMode] = useState<"category" | "fellowship">("category");

  const yearlyData = data?.byYear || [];
  const monthlyData = data?.monthlyTrend || [];
  const statusData = data?.statusBreakdown || [];
  const groupData =
    groupMode === "category" ? data?.byCategory || [] : data?.byFellowship || [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* 1. Yearly Revenue Breakdown */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div>
            <CardTitle className="text-base">Revenue by Reporting Year</CardTitle>
            <p className="text-xs text-zinc-500 mt-0.5">
              Collected vs. outstanding &amp; draft totals per year (click bar to filter)
            </p>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : yearlyData.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-zinc-500">
              No yearly fee records available.
            </div>
          ) : (
            <div className="h-72 pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={yearlyData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const yr = state?.activePayload?.[0]?.payload?.year;
                    if (yr && onSelectYear) onSelectYear(yr);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(150,150,150,0.1)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <RechartsTooltip content={<FinanceTooltip currency={currency} />} />
                  <Bar
                    dataKey="collected"
                    name="Collected"
                    stackId="yr"
                    fill="#10b981"
                    radius={[0, 0, 0, 0]}
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="outstanding"
                    name="Awaiting"
                    stackId="yr"
                    fill="#3b82f6"
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="draft"
                    name="Draft"
                    stackId="yr"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Monthly Collection Cashflow */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">12-Month Collection Cashflow</CardTitle>
          <p className="text-xs text-zinc-500 mt-0.5">
            Monthly collected revenue vs. issued invoices ({currency})
          </p>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : (
            <div className="h-72 pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="finCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="finInvoicedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(150,150,150,0.1)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <RechartsTooltip content={<FinanceTooltip currency={currency} />} />
                  <Area
                    type="monotone"
                    dataKey="invoiced"
                    name="Invoiced"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fill="url(#finInvoicedGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="collected"
                    name="Collected"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#finCollectedGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Status Funnel & Distribution */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Fee Status Distribution</CardTitle>
          <p className="text-xs text-zinc-500 mt-0.5">
            Workflow progression across Reconciled, Paid, Processing, Issued, and Draft
          </p>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full rounded-xl" />
          ) : statusData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-zinc-500">
              No status distribution data available.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-64 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="amount"
                      nameKey="label"
                      innerRadius={58}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {statusData.map((item) => (
                        <Cell
                          key={item.state}
                          fill={STATE_COLORS[item.state] || "#64748b"}
                        />
                      ))}
                    </Pie>
                    <RechartsTooltip content={<FinanceTooltip currency={currency} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-zinc-900 dark:text-white">
                    {collectionRate}%
                  </span>
                  <span className="text-[11px] text-zinc-500">Collected</span>
                </div>
              </div>

              <div className="space-y-2.5">
                {statusData.map((item) => (
                  <div
                    key={item.state}
                    className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: STATE_COLORS[item.state] || "#64748b" }}
                      />
                      <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                        {item.label}
                      </span>
                      <span className="text-zinc-400">({item.count})</span>
                    </div>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatCurrency(item.amount, currency, 0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Top Categories / Fellowships */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2 gap-3">
          <div>
            <CardTitle className="text-base">
              {groupMode === "category" ? "Collection by Member Category" : "Top Fellowships by Fees"}
            </CardTitle>
            <p className="text-xs text-zinc-500 mt-0.5">
              Collected share and recovery rate across groups
            </p>
          </div>
          <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setGroupMode("category")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                groupMode === "category"
                  ? "bg-white dark:bg-zinc-900 shadow-sm text-zinc-900 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300"
              }`}
            >
              Category
            </button>
            <button
              type="button"
              onClick={() => setGroupMode("fellowship")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                groupMode === "fellowship"
                  ? "bg-white dark:bg-zinc-900 shadow-sm text-zinc-900 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300"
              }`}
            >
              Fellowship
            </button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full rounded-xl" />
          ) : groupData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-zinc-500">
              No breakdown data available.
            </div>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {groupData.map((row) => (
                <div key={row.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      {row.name}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold text-zinc-900 dark:text-white">
                        {formatCurrency(row.collected, currency, 0)}
                      </span>
                      <span className="text-zinc-400">
                        / {formatCurrency(row.total, currency, 0)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-semibold text-[11px]">
                        {row.collectionRate}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-500"
                      style={{
                        width: `${row.total > 0 ? Math.min(100, (row.collected / row.total) * 100) : 0}%`,
                      }}
                    />
                    <div
                      className="h-full bg-blue-400 transition-all duration-500"
                      style={{
                        width: `${row.total > 0 ? Math.min(100, (row.outstanding / row.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
