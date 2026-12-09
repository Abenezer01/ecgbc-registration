"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";

export function StandbyBanner() {
  const isStandby = process.env.NEXT_PUBLIC_INSTANCE_ROLE === "standby";
  if (!isStandby) return null;

  return (
    <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2 font-medium">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>
        LOCAL WARM-STANDBY INSTANCE — Synced from Production VPS. Changes made here will be overwritten on the next scheduled sync unless failover is active.
      </span>
    </div>
  );
}
