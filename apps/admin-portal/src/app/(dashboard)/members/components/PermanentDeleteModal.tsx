"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button, FormField, Input, Modal, ModalFooter } from "@/components/ui";
import { useHardDeleteMember } from "@/hooks/useDeleteMember";

export interface PermanentDeleteTarget {
  id: string;
  name?: string;
  certificateNo?: string | null;
  canHardDelete?: boolean;
  hardDeleteBlockReasons?: string[];
}

interface PermanentDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: PermanentDeleteTarget | null;
  onSuccess?: () => void;
}

export function PermanentDeleteModal({
  isOpen,
  onClose,
  member,
  onSuccess,
}: PermanentDeleteModalProps) {
  const { mutateAsync: hardDeleteMember, isPending } = useHardDeleteMember();
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConfirmText("");
      setError(null);
    }
  }, [isOpen, member?.id]);

  const expectedToken = member
    ? (member.certificateNo || member.name || member.id).trim()
    : "";
  const isBlocked = member?.canHardDelete === false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || isBlocked || !expectedToken) return;
    if (confirmText.trim() !== expectedToken) return;
    setError(null);
    try {
      await hardDeleteMember(member.id);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          "Failed to permanently delete member record."
      );
    }
  };

  return (
    <Modal
      open={isOpen && Boolean(member)}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title="Permanently Delete Member"
      size="md"
    >
      {member && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 space-y-1.5">
            <p className="font-semibold text-sm">
              This action is irreversible.
            </p>
            <p>
              Permanently purging <strong>{member.name || "this member"}</strong> removes its
              database record, board members, uploaded files, reports, contact
              person, and church user accounts forever.
            </p>
          </div>

          {isBlocked && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1">
              <p className="font-semibold">
                Protected History — Cannot Purge
              </p>
              <p>
                {(member.hardDeleteBlockReasons || []).join(", ") ||
                  "This record has protected financial or lineage history."}
              </p>
            </div>
          )}

          {!isBlocked && (
            <FormField
              id="confirm-hard-delete"
              label={`Type "${expectedToken}" to confirm`}
              required
            >
              <Input
                id="confirm-hard-delete"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={expectedToken}
                className="font-mono"
              />
            </FormField>
          )}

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
            {!isBlocked && (
              <Button
                type="submit"
                variant="danger"
                disabled={isPending || confirmText.trim() !== expectedToken}
              >
                {isPending ? (
                  <>
                    <Loader2 className="animate-spin mr-2 h-4 w-4" />
                    Purging...
                  </>
                ) : (
                  <>
                    <Trash2 className="mr-1.5 h-4 w-4" />
                    Delete Permanently
                  </>
                )}
              </Button>
            )}
          </ModalFooter>
        </form>
      )}
    </Modal>
  );
}
