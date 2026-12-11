"use client";

import React, { useEffect, useRef, useState } from "react";
import { FormField, Input } from "@/components/ui";
import { useVerifyPayment } from "@/hooks/useFinance";

interface BankReferenceFieldProps {
  /** Input element id (differs between Add and Edit modals). */
  id: string;
  /** Controlled bank reference value. */
  value: string;
  /** Callback invoked on input change. */
  onChange: (value: string) => void;
  /** Selected PAYMENT_METHOD DataLookup UUID used to derive gateway verification rules. */
  paymentMethodId?: string;
  /** Optional explicit numeric account suffix (4-13 digits). */
  bankSuffix?: string;
  /** Optional saved reference value on Edit modals so opening Edit does not auto-burn gateway credits. */
  initialValue?: string;
  /** Report ID to exclude from duplicate-reference checks when editing an existing report. */
  excludeReportId?: string;
  /** Whether a non-empty bank reference is required on the form. Defaults to true. */
  required?: boolean;
}

/** Skip partial typing snippets and synthetic/manual CRV codes that are not gateway receipts. */
function isVerifiableReference(trimmed: string): boolean {
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^crv/i.test(trimmed)) return false;
  if (/^ft/i.test(trimmed)) return trimmed.length >= 12;
  return trimmed.length >= 8;
}

/**
 * Required Bank Reference input with live advisory payment gateway verification.
 * Verification errors are displayed inline as guidance and do not block form submission.
 */
export function BankReferenceField({
  id,
  value,
  onChange,
  paymentMethodId,
  bankSuffix,
  initialValue,
  excludeReportId,
  required = true,
}: BankReferenceFieldProps) {
  const { mutateAsync: verifyPayment } = useVerifyPayment();
  const verifyPaymentRef = useRef(verifyPayment);
  useEffect(() => {
    verifyPaymentRef.current = verifyPayment;
  }, [verifyPayment]);

  const [verificationStatus, setVerificationStatus] = useState<
    "idle" | "verifying" | "success" | "error"
  >("idle");
  const [verificationMsg, setVerificationMsg] = useState("");
  const [manualVerifyTarget, setManualVerifyTarget] = useState<string | null>(null);

  useEffect(() => {
    setVerificationStatus("idle");
    setVerificationMsg("");
    setManualVerifyTarget(null);
  }, [excludeReportId, initialValue]);

  const trimmed = value.trim();
  const canVerify = isVerifiableReference(trimmed);
  const isManualVerifyActive = manualVerifyTarget !== null && manualVerifyTarget === trimmed;
  const isUnchangedSavedValue =
    initialValue !== undefined &&
    initialValue.trim().length > 0 &&
    trimmed === initialValue.trim() &&
    !isManualVerifyActive;

  useEffect(() => {
    if (!canVerify || isUnchangedSavedValue) {
      setVerificationStatus("idle");
      setVerificationMsg("");
      return;
    }

    let cancelled = false;
    setVerificationStatus("verifying");
    setVerificationMsg("");

    const numericSuffix =
      bankSuffix && /^\d{4,13}$/.test(bankSuffix.trim()) ? bankSuffix.trim() : undefined;

    const delayMs = isManualVerifyActive ? 0 : 1500;
    const timer = setTimeout(async () => {
      try {
        const result = await verifyPaymentRef.current({
          reference: trimmed,
          paymentMethodId: paymentMethodId || undefined,
          suffix: numericSuffix,
          excludeReportId: excludeReportId || undefined,
        });
        if (cancelled) return;
        setVerificationStatus("success");
        setVerificationMsg(
          `Verified — ETB ${Number(result.amount).toLocaleString()}${
            result.payerName ? ` · ${result.payerName}` : ""
          }`,
        );
      } catch (err: any) {
        if (cancelled) return;
        setVerificationStatus("error");
        setVerificationMsg(
          err?.response?.data?.message ||
            "Could not verify reference. Check and try again.",
        );
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, canVerify, isUnchangedSavedValue, isManualVerifyActive, paymentMethodId, bankSuffix, excludeReportId]);

  return (
    <FormField id={id} label="Bank Reference #" required={required}>
      <Input
        id={id}
        placeholder="Bank reference code"
        value={value}
        onChange={(e) => {
          setManualVerifyTarget(null);
          onChange(e.target.value);
        }}
        required={required}
      />
      {trimmed && isUnchangedSavedValue && canVerify && (
        <button
          type="button"
          onClick={() => setManualVerifyTarget(trimmed)}
          className="text-xs mt-1 font-medium text-blue-600 hover:text-blue-700 hover:underline"
        >
          Verify saved reference
        </button>
      )}
      {trimmed && !isUnchangedSavedValue && (verificationStatus !== "idle") && (
        <div
          className={`text-xs mt-1 font-medium ${
            verificationStatus === "success"
              ? "text-green-600"
              : verificationStatus === "error"
                ? "text-red-500"
                : "text-neutral-500"
          }`}
        >
          {verificationStatus === "verifying" ? "Verifying..." : verificationMsg}
        </div>
      )}
    </FormField>
  );
}
