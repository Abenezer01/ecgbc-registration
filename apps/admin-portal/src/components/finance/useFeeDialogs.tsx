"use client";

import React, { useState } from "react";
import toast from "react-hot-toast";
import {
  ReportingFee,
  useSendFee,
  useMarkFeePaid,
  useVerifyPayment,
} from "@/hooks/useFinance";
import { SendFeeDialog } from "./SendFeeDialog";
import { MarkPaidDialog } from "./MarkPaidDialog";
import { VerifyPaymentDialog } from "./VerifyPaymentDialog";

export interface FeeDialogControls {
  openSend: (fee: ReportingFee) => void;
  openPay: (fee: ReportingFee) => void;
  openVerify: (fee: ReportingFee) => void;
  dialogs: React.ReactNode;
}

/**
 * Shared state and confirmation handlers for Send, Mark Paid, and Verify dialogs across Finance pages.
 */
export function useFeeDialogs(): FeeDialogControls {
  const { mutateAsync: sendFee, isPending: sending } = useSendFee();
  const { mutateAsync: markPaid, isPending: paying } = useMarkFeePaid();
  const { mutateAsync: verifyPayment, isPending: verifying } = useVerifyPayment();

  const [sendOpen, setSendOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [selectedFee, setSelectedFee] = useState<ReportingFee | null>(null);

  const openSend = (fee: ReportingFee) => {
    setSelectedFee(fee);
    setSendOpen(true);
  };

  const openPay = (fee: ReportingFee) => {
    setSelectedFee(fee);
    setPayOpen(true);
  };

  const openVerify = (fee: ReportingFee) => {
    setSelectedFee(fee);
    setVerificationResult(null);
    setVerifyOpen(true);
  };

  const onConfirmSend = async (feeId: string) => {
    try {
      await sendFee({ feeId });
      setSendOpen(false);
      toast.success("Fee invoice sent");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to send fee");
    }
  };

  const onConfirmPay = async (feeId: string, note?: string) => {
    try {
      await markPaid({ feeId, note });
      setPayOpen(false);
      toast.success("Payment recorded");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to mark fee as paid");
    }
  };

  const onConfirmVerify = async (reference: string) => {
    try {
      const res = await verifyPayment({
        reference,
        paymentMethodId:
          selectedFee?.paymentMethod?.id ||
          selectedFee?.report?.paymentMethod?.id ||
          undefined,
        excludeReportId: selectedFee?.reportId || undefined,
      });
      setVerificationResult(res);
      toast.success("Payment verified with bank gateway");
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err?.message || "Failed to verify payment"
      );
    }
  };

  const dialogs = (
    <>
      <SendFeeDialog
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        fee={selectedFee}
        onConfirm={onConfirmSend}
        isPending={sending}
      />
      <MarkPaidDialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        fee={selectedFee}
        onConfirm={onConfirmPay}
        isPending={paying}
      />
      <VerifyPaymentDialog
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        fee={selectedFee}
        onVerify={onConfirmVerify}
        isPending={verifying}
        verificationResult={verificationResult}
      />
    </>
  );

  return { openSend, openPay, openVerify, dialogs };
}
