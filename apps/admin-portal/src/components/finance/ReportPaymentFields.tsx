"use client";

import React from "react";
import { Eye, Trash2, RotateCcw } from "lucide-react";
import { FormField, Select, Button } from "@/components/ui";
import { PaymentMethod } from "@/hooks/useFinance";

/**
 * Partitions payment methods into ECGBC-enabled receiving accounts first,
 * followed by all remaining banks configured in DataLookup.
 */
export function partitionPaymentMethods(methods: PaymentMethod[]) {
  const enabled: PaymentMethod[] = [];
  const other: PaymentMethod[] = [];
  for (const method of methods) {
    if (method.config?.isEnabled) {
      enabled.push(method);
    } else {
      other.push(method);
    }
  }
  return { enabled, other };
}

interface BankSelectFieldProps {
  id: string;
  value: string;
  methods: PaymentMethod[];
  onChange: (paymentMethodId: string, selected?: PaymentMethod) => void;
}

/**
 * Bank / payment method selector displaying all system banks with enabled ECGBC accounts first.
 */
export function BankSelectField({
  id,
  value,
  methods,
  onChange,
}: BankSelectFieldProps) {
  const { enabled, other } = partitionPaymentMethods(methods);

  const handleChange = (nextId: string) => {
    const matched = methods.find((m) => m.id === nextId || m.value === nextId);
    onChange(matched ? matched.id : nextId, matched);
  };

  return (
    <FormField id={id} label="Payment Method (Bank)">
      <Select
        id={id}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
      >
        <option value="">Select Bank...</option>
        {enabled.length > 0 && (
          <optgroup label="ECGBC Enabled Accounts">
            {enabled.map((m) => (
              <option key={m.id} value={m.id}>
                {m.note || m.description}
              </option>
            ))}
          </optgroup>
        )}
        {other.length > 0 && (
          <optgroup label="All Other Banks">
            {other.map((m) => (
              <option key={m.id} value={m.id}>
                {m.note || m.description}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
    </FormField>
  );
}

interface BankReceiptFieldProps {
  id: string;
  file: File | null;
  existingReceipt?: string | null;
  removeExisting?: boolean;
  onFileChange: (file: File | null) => void;
  onRemoveExistingChange?: (remove: boolean) => void;
  onViewExisting?: () => void;
}

/**
 * Optional bank slip / transfer receipt uploader supporting PDF and common image formats.
 */
export function BankReceiptField({
  id,
  file,
  existingReceipt,
  removeExisting = false,
  onFileChange,
  onRemoveExistingChange,
  onViewExisting,
}: BankReceiptFieldProps) {
  return (
    <FormField
      id={id}
      label="Upload Bank Receipt (PDF / Image)"
      hint="Optional deposit slip or transfer receipt (.pdf, .png, .jpg, .jpeg, .webp)"
    >
      <div className="space-y-2">
        {existingReceipt && !file && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-xs">
            <span className="truncate text-zinc-700 dark:text-zinc-300 font-medium">
              {removeExisting
                ? "Current bank receipt marked for removal"
                : "Bank receipt currently attached"}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {!removeExisting && onViewExisting && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onViewExisting}
                  className="h-7 px-2 text-xs gap-1 text-blue-600 border-blue-200 hover:bg-blue-50"
                >
                  <Eye className="h-3 w-3" /> View
                </Button>
              )}
              {onRemoveExistingChange && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onRemoveExistingChange(!removeExisting)}
                  className="h-7 px-2 text-xs gap-1"
                >
                  {removeExisting ? (
                    <>
                      <RotateCcw className="h-3 w-3" /> Undo
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3 w-3 text-red-500" /> Remove
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        )}

        <input
          id={id}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            const nextFile = e.target.files?.[0] || null;
            onFileChange(nextFile);
            if (nextFile && onRemoveExistingChange) {
              onRemoveExistingChange(false);
            }
          }}
          className="w-full text-sm border border-zinc-200 dark:border-zinc-800 rounded-lg p-2"
        />

        {file && (
          <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
            <span className="truncate">Selected: {file.name}</span>
            <button
              type="button"
              onClick={() => onFileChange(null)}
              className="text-zinc-500 hover:text-zinc-700 underline ml-2 shrink-0"
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </FormField>
  );
}
