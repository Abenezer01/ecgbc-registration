"use client";

import React, { useState, useEffect } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button, FormField, Modal, ModalFooter } from "@/components/ui";
import { useSoftDeleteMember } from "@/hooks/useDeleteMember";

export interface TrashTargetMember {
  id: string;
  name: string;
  certificateNo?: string;
}

interface MoveToTrashModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: TrashTargetMember[];
  onSuccess?: () => void;
}

const PRESET_REASONS = [
  "Duplicate entry",
  "Registered in error",
  "Test or invalid record",
];

export function MoveToTrashModal({
  isOpen,
  onClose,
  members,
  onSuccess,
}: MoveToTrashModalProps) {
  const { mutateAsync: softDelete, isPending } = useSoftDeleteMember();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setError(null);
    }
  }, [isOpen]);

  const count = members.length;
  const single = count === 1 ? members[0] : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Please specify why this record is being moved to Trash.");
      return;
    }
    setError(null);
    try {
      await Promise.all(
        members.map((m) => softDelete({ id: m.id, reason: trimmed }))
      );
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || "Failed to move member(s) to Trash."
      );
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title={
        single
          ? "Move Member to Trash (Deleted)"
          : `Move ${count} Members to Trash (Deleted)`
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/25 text-xs text-red-800 dark:text-red-300 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>
              {single
                ? `${single.name}${single.certificateNo ? ` (Cert: ${single.certificateNo})` : ""}`
                : `${count} selected member records`}
            </span>
          </div>
          <p className="leading-relaxed">
            Moving {count === 1 ? "this record" : "these records"} to Trash marks
            status as <strong>Deleted</strong>, hides it from the active
            directory, reporting requests, and duplicate checks, disables Church
            Portal login, and invalidates public certificate verification. You
            can restore it from Trash later.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Quick reasons
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESET_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setError(null);
                }}
                className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                  reason === preset
                    ? "bg-red-50 border-red-300 text-red-700 dark:bg-red-950/40 dark:border-red-700 dark:text-red-300 font-medium"
                    : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <FormField id="trash-reason" label="Reason for Moving to Trash" required>
          <textarea
            id="trash-reason"
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Duplicate entry of certificate #01234..."
            className="w-full text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2.5 text-zinc-900 dark:text-white focus:ring-2 focus:ring-red-500 focus:outline-none"
          />
        </FormField>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <ModalFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={isPending || !reason.trim()}
          >
            {isPending ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                Moving...
              </>
            ) : (
              <>
                <Trash2 className="mr-1.5 h-4 w-4" />
                Move to Trash
              </>
            )}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
