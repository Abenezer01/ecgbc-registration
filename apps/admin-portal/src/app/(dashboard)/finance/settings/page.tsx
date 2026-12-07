"use client";

import React, { useEffect, useState } from "react";
import { FeeRulesManager } from "../../../../components/finance/FeeRulesManager";
import { PaymentMethodsSettings } from "../../../../components/finance/PaymentMethodsSettings";
import { Percent, CreditCard, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";

export default function FinanceSettingsPage() {
  const { hasPermission } = useAuth();
  const canManageFeeRules = hasPermission(PERMISSIONS.FINANCE_MANAGE_FEE_RULES);
  const canManagePaymentMethods = hasPermission(PERMISSIONS.FINANCE_MANAGE_PAYMENT_METHODS);

  const tabs = [
    { key: "fee-rules", label: "Fee Rules", icon: Percent, visible: canManageFeeRules },
    { key: "payment-methods", label: "Payment Methods", icon: CreditCard, visible: canManagePaymentMethods },
  ].filter((t) => t.visible);

  const [activeTab, setActiveTab] = useState(tabs[0]?.key || "fee-rules");

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.key === activeTab)) {
      setActiveTab(tabs[0].key);
    }
  }, [canManageFeeRules, canManagePaymentMethods, activeTab, tabs]);

  if (!canManageFeeRules && !canManagePaymentMethods) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <ShieldAlert className="h-12 w-12 text-zinc-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-zinc-900 dark:text-white mb-2">
            Access Denied
          </h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            You don&apos;t have permission to manage finance settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-6 space-y-6">
      {/* Sub-tab nav */}
      <div className="flex gap-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 w-fit">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all",
              activeTab === key
                ? "bg-white dark:bg-zinc-700 shadow text-zinc-900 dark:text-white"
                : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "fee-rules" && canManageFeeRules && <FeeRulesManager />}
      {activeTab === "payment-methods" && canManagePaymentMethods && <PaymentMethodsSettings />}
    </div>
  );
}
