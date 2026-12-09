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
  /** Optional bank suffix / method identifier passed to the verification lookup. */
  bankSuffix?: string;
  /** Whether a non-empty bank reference is required on the form. Defaults to true. */
  required?: boolean;
}

/**
 * Required Bank Reference input with live advisory payment gateway verification.
 * Verification errors are displayed inline as guidance and do not block form submission.
 */
export function BankReferenceField({
  id,
  value,
  onChange,
  bankSuffix,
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

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setVerificationStatus("idle");
      setVerificationMsg("");
      return;
    }

    let cancelled = false;
    setVerificationStatus("verifying");
    setVerificationMsg("");

    const timer = setTimeout(async () => {
      try {
        const result = await verifyPaymentRef.current({
          reference: trimmed,
          suffix: bankSuffix || undefined,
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
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, bankSuffix]);

  return (
    <FormField id={id} label="Bank Reference #" required={required}>
      <Input
        id={id}
        placeholder="Bank reference code"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
      {value.trim() && (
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
