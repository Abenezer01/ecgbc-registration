"use client";

import React, { useState } from "react";
import { AlertTriangle, Check, ChevronUp, ChevronDown, RotateCcw, ShieldAlert } from "lucide-react";
import { Button, Modal, ModalFooter } from "@/components/ui";
import { RISK_META } from "@/lib/permissions";
import type { Permission } from "@/types";
import { cn } from "@/lib/utils";

interface PermissionDiffBarProps {
  addedPermissions: Permission[];
  removedPermissions: Permission[];
  isSaving: boolean;
  onDiscard: () => void;
  onSave: () => Promise<void>;
}

export function PermissionDiffBar({
  addedPermissions,
  removedPermissions,
  isSaving,
  onDiscard,
  onSave,
}: PermissionDiffBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirmCriticalOpen, setConfirmCriticalOpen] = useState(false);

  const totalChanges = addedPermissions.length + removedPermissions.length;
  if (totalChanges === 0) return null;

  const criticalAdded = addedPermissions.filter((p) => p.riskLevel === "CRITICAL");

  const handleSaveClick = async () => {
    if (criticalAdded.length > 0) {
      setConfirmCriticalOpen(true);
      return;
    }
    await onSave();
  };

  return (
    <>
      <div className="sticky bottom-4 z-30 mx-auto max-w-5xl">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md shadow-2xl shadow-zinc-900/10 dark:shadow-black/40 overflow-hidden">
          {expanded && (
            <div className="border-b border-zinc-200 dark:border-zinc-800 p-4 max-h-64 overflow-y-auto bg-zinc-50/70 dark:bg-zinc-950/60">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">
                    To Be Granted (+{addedPermissions.length})
                  </p>
                  {addedPermissions.length === 0 ? (
                    <p className="text-xs text-zinc-400">None</p>
                  ) : (
                    <div className="space-y-1.5">
                      {addedPermissions.map((p) => {
                        const risk = RISK_META[p.riskLevel || "LOW"];
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-zinc-900 border border-emerald-200/70 dark:border-emerald-900/40 rounded-lg px-2.5 py-1.5"
                          >
                            <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                              {p.label || p.codeName}
                            </span>
                            <span className={cn("px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0", risk.badgeClass)}>
                              {risk.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">
                    To Be Revoked (-{removedPermissions.length})
                  </p>
                  {removedPermissions.length === 0 ? (
                    <p className="text-xs text-zinc-400">None</p>
                  ) : (
                    <div className="space-y-1.5">
                      {removedPermissions.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-zinc-900 border border-rose-200/70 dark:border-rose-900/40 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate line-through opacity-80">
                            {p.label || p.codeName}
                          </span>
                          <code className="text-[10px] text-zinc-400 font-mono shrink-0">{p.codeName}</code>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-pulse" />
              <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                Unsaved Permission Changes
              </span>
              <div className="flex items-center gap-2 text-xs font-medium">
                {addedPermissions.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    +{addedPermissions.length} granted
                  </span>
                )}
                {removedPermissions.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    -{removedPermissions.length} revoked
                  </span>
                )}
                {criticalAdded.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {criticalAdded.length} critical
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                {expanded ? (
                  <>
                    Hide diff <ChevronDown className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Review diff <ChevronUp className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={onDiscard} disabled={isSaving}>
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Discard
              </Button>
              <Button size="sm" onClick={handleSaveClick} disabled={isSaving}>
                <Check className="h-3.5 w-3.5 mr-1.5" />
                {isSaving ? "Saving..." : "Save Permissions"}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={confirmCriticalOpen}
        onClose={() => setConfirmCriticalOpen(false)}
        title="Confirm Critical Permissions"
        description="You are granting high-impact administrative or destructive permissions to this role."
        size="md"
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 text-xs">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">Review Critical Capabilities</p>
              <p className="mt-0.5 opacity-90">
                Every staff member holding this role will gain the following critical capabilities:
              </p>
            </div>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {criticalAdded.map((p) => (
              <div
                key={p.id}
                className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {p.label || p.codeName}
                  </span>
                  <code className="text-[11px] font-mono text-rose-600 dark:text-rose-400">
                    {p.codeName}
                  </code>
                </div>
                {p.description && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{p.description}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        <ModalFooter>
          <Button variant="outline" onClick={() => setConfirmCriticalOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={isSaving}
            onClick={async () => {
              setConfirmCriticalOpen(false);
              await onSave();
            }}
          >
            {isSaving ? "Saving..." : "Confirm & Grant"}
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}
