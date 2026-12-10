"use client";

import React, { useRef } from "react";
import { Modal, ModalFooter, Button } from "@/components/ui";
import { Printer, FileText } from "lucide-react";
import { ReportingFee } from "@/hooks/useFinance";
import { formatCurrency } from "@/lib/utils";

export type ReceiptFeeData = ReportingFee & {
  hasFeeRecord?: boolean;
};

interface ReceiptPreviewModalProps {
  open: boolean;
  onClose: () => void;
  fee: ReceiptFeeData | null;
  onViewAttachment?: (fee: ReceiptFeeData) => void;
}

const CHURCH_PORTAL_URL =
  process.env.NEXT_PUBLIC_CHURCH_PORTAL_URL || "https://mychurch.ecgbc.org";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatReceiptDate(value?: string | null): string {
  const date = value ? new Date(value) : new Date();
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function buildReceiptHtml(fee: ReceiptFeeData): string {
  const crvNumber =
    fee.crv ||
    fee.report?.crv ||
    (fee.report?.bankReference?.toUpperCase().includes("CRV")
      ? fee.report.bankReference.trim()
      : "");
  const bankReference = fee.report?.bankReference || "";
  const paymentMethodLabel =
    fee.paymentMethod?.note ||
    fee.paymentMethod?.description ||
    fee.report?.paymentMethod?.note ||
    fee.report?.paymentMethod?.description ||
    "";
  const paidDate = formatReceiptDate(
    fee.paidAt || fee.report?.reportedAt || fee.updatedAt || fee.createdAt
  );
  const receiptNumber = `RCPT-${fee.id.slice(0, 8).toUpperCase()}`;
  const formattedAmount = formatCurrency(fee.amount, fee.currency || "ETB", 2);
  const yearLabel = fee.report?.year ? `${fee.report.year} E.C.` : "—";
  const verifyUrl = `${CHURCH_PORTAL_URL}/verify-fee/${fee.id}`;
  const showVerifyQr = fee.hasFeeRecord !== false;
  const isCleared =
    fee.currentActionState === "PAID" || fee.currentActionState === "RECONCILED";
  const statusLabel =
    fee.currentActionState === "RECONCILED"
      ? "STATUS: RECONCILED & PAID"
      : fee.currentActionState === "PAID"
        ? "STATUS: PAID IN FULL"
        : `STATUS: ${fee.currentActionState || "PENDING"}`;

  const memberName = fee.member?.name || "Member Church";
  const memberLocation = [fee.member?.city, fee.member?.region?.description]
    .filter(Boolean)
    .join(", ");
  const logoSrc =
    typeof window !== "undefined"
      ? `${window.location.origin}/images/logo.png`
      : "https://res.cloudinary.com/duijvdn0m/image/upload/v1766689161/logo_wzaui5.png";

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>CRV Receipt - ${escapeHtml(crvNumber || receiptNumber)}</title>
    <style>
      @media print {
        body { margin: 0; background: #ffffff; }
        .receipt-shell { padding: 16px !important; box-shadow: none !important; }
      }
    </style>
  </head>
  <body style="margin: 0; background: #ffffff; color: #09090b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
    <div class="receipt-shell" style="padding: 32px; max-width: 800px; margin: 0 auto; background: #ffffff;">
      <div style="border-bottom: 2px solid #e4e4e7; padding-bottom: 24px; margin-bottom: 28px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${escapeHtml(logoSrc)}" alt="ECGBC Logo" style="width: 52px; height: 52px; object-fit: contain; border-radius: 10px; border: 1px solid #e4e4e7; padding: 3px; background: #ffffff;" />
            <div>
              <p style="color: #059669; font-size: 12px; font-weight: 700; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.8px;">Official Financial Voucher</p>
              <h1 style="color: #18181b; font-size: 26px; font-weight: 700; margin: 0; letter-spacing: -0.5px;">CASH RECEIPT VOUCHER (CRV)</h1>
              <p style="color: #52525b; font-size: 12px; margin: 4px 0 0 0; font-weight: 500;">Ethiopian Council of Gospel Believers&apos; Churches (ECGBC)</p>
            </div>
          </div>
          ${
            crvNumber
              ? `<div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 10px 16px; text-align: right;">
                  <p style="color: #047857; font-size: 11px; font-weight: 600; margin: 0; text-transform: uppercase; letter-spacing: 0.5px;">CRV Number</p>
                  <p style="color: #065f46; font-size: 16px; font-weight: 700; font-family: monospace; margin: 2px 0 0 0;">${escapeHtml(crvNumber)}</p>
                </div>`
              : ""
          }
        </div>
        <div style="display: flex; gap: 32px; margin-top: 18px; flex-wrap: wrap;">
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0; font-weight: 500;">Receipt Number</p>
            <p style="color: #18181b; font-size: 14px; margin: 4px 0 0 0; font-weight: 600; font-family: monospace;">${escapeHtml(receiptNumber)}</p>
          </div>
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0; font-weight: 500;">Date Paid</p>
            <p style="color: #18181b; font-size: 14px; margin: 4px 0 0 0; font-weight: 600;">${escapeHtml(paidDate)}</p>
          </div>
        </div>
      </div>

      <div style="display: flex; justify-content: space-between; gap: 40px; margin-bottom: 32px; flex-wrap: wrap;">
        <div style="flex: 1; min-width: 220px;">
          <p style="color: #71717a; font-size: 12px; margin: 0 0 10px 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Issued By</p>
          <h3 style="color: #18181b; font-size: 16px; font-weight: 600; margin: 0 0 6px 0;">Ethiopian Christian Gospel Believers Council</h3>
          <p style="color: #52525b; font-size: 13px; margin: 4px 0; line-height: 1.5;">Addis Ababa, Ethiopia</p>
          <p style="color: #52525b; font-size: 13px; margin: 4px 0; line-height: 1.5;">info@ecgbc.org</p>
        </div>

        <div style="flex: 1; min-width: 220px;">
          <p style="color: #71717a; font-size: 12px; margin: 0 0 10px 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Received From</p>
          <h3 style="color: #18181b; font-size: 16px; font-weight: 600; margin: 0 0 6px 0;">${escapeHtml(memberName)}</h3>
          ${fee.member?.nameEn ? `<p style="color: #52525b; font-size: 13px; margin: 4px 0;">${escapeHtml(fee.member.nameEn)}</p>` : ""}
          ${fee.member?.certificateNo ? `<p style="color: #52525b; font-size: 13px; margin: 4px 0;">Certificate No: <strong>${escapeHtml(fee.member.certificateNo)}</strong></p>` : ""}
          ${fee.member?.email ? `<p style="color: #52525b; font-size: 13px; margin: 4px 0;">${escapeHtml(fee.member.email)}</p>` : ""}
          ${memberLocation ? `<p style="color: #52525b; font-size: 13px; margin: 4px 0;">${escapeHtml(memberLocation)}</p>` : ""}
        </div>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin-bottom: 28px;">
        <p style="color: #71717a; font-size: 12px; margin: 0 0 14px 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Payment Details</p>
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px;">
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">CRV Number</p>
            <p style="color: #18181b; font-size: 14px; margin: 0; font-weight: 600; font-family: monospace;">${escapeHtml(crvNumber || "Pending Assignment")}</p>
          </div>
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">Bank Reference</p>
            <p style="color: #18181b; font-size: 14px; margin: 0; font-weight: 600; font-family: monospace;">${escapeHtml(bankReference || "—")}</p>
          </div>
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">Amount Paid</p>
            <p style="color: #18181b; font-size: 14px; margin: 0; font-weight: 600;">${escapeHtml(formattedAmount)}</p>
          </div>
          <div>
            <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">Report Year</p>
            <p style="color: #18181b; font-size: 14px; margin: 0; font-weight: 600;">${escapeHtml(yearLabel)}</p>
          </div>
          ${
            paymentMethodLabel
              ? `<div>
                  <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">Payment Method</p>
                  <p style="color: #18181b; font-size: 14px; margin: 0; font-weight: 600;">${escapeHtml(paymentMethodLabel)}</p>
                </div>`
              : ""
          }
        </div>
        ${
          fee.note
            ? `<div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #e2e8f0;">
                <p style="color: #71717a; font-size: 12px; margin: 0 0 4px 0; font-weight: 500;">Notes</p>
                <p style="color: #18181b; font-size: 13px; margin: 0;">${escapeHtml(fee.note)}</p>
              </div>`
            : ""
        }
      </div>

      <div style="margin-bottom: 28px;">
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="border-bottom: 2px solid #e4e4e7;">
              <th style="padding: 10px 14px; text-align: left; font-size: 12px; font-weight: 600; color: #71717a; text-transform: uppercase; letter-spacing: 0.5px;">Description</th>
              <th style="padding: 10px 14px; text-align: left; font-size: 12px; font-weight: 600; color: #71717a; text-transform: uppercase; letter-spacing: 0.5px;">Period</th>
              <th style="padding: 10px 14px; text-align: right; font-size: 12px; font-weight: 600; color: #71717a; text-transform: uppercase; letter-spacing: 0.5px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr style="border-bottom: 1px solid #f4f4f5;">
              <td style="padding: 14px; font-size: 14px; color: #18181b; font-weight: 500;">Annual Reporting Fee</td>
              <td style="padding: 14px; font-size: 14px; color: #52525b;">Year ${escapeHtml(yearLabel)}</td>
              <td style="padding: 14px; font-size: 14px; color: #18181b; font-weight: 600; text-align: right;">${escapeHtml(formattedAmount)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
        ${
          showVerifyQr
            ? `<div>
                <p style="font-size: 12px; color: #52525b; font-weight: 500; margin: 0 0 8px 0;">Scan to Verify</p>
                <img
                  src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(verifyUrl)}"
                  alt="Verification QR Code"
                  style="width: 96px; height: 96px; border: 1px solid #e4e4e7; border-radius: 6px;"
                />
              </div>`
            : `<div></div>`
        }
        <div style="background: ${isCleared ? "#dcfce7" : "#fef3c7"}; border: 1px solid ${isCleared ? "#86efac" : "#fcd34d"}; border-radius: 8px; padding: 14px 28px;">
          <p style="color: ${isCleared ? "#166534" : "#92400e"}; font-size: 16px; font-weight: 700; margin: 0; letter-spacing: -0.3px;">${escapeHtml(statusLabel)}</p>
        </div>
      </div>
    </div>
  </body>
</html>`;
}

/**
 * Displays a formatted Cash Receipt Voucher (CRV) document with print/PDF export support.
 */
export function ReceiptPreviewModal({
  open,
  onClose,
  fee,
  onViewAttachment,
}: ReceiptPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  if (!fee) return null;

  const crvNumber = fee.crv || fee.report?.crv;
  const modalTitle = crvNumber
    ? `CRV Document — ${crvNumber}`
    : "CRV / Payment Receipt";

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={modalTitle} size="xl">
      <div className="space-y-4">
        <div
          className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-white"
          style={{ height: "540px" }}
        >
          <iframe
            ref={iframeRef}
            title="CRV Document Preview"
            className="w-full h-full border-0"
            srcDoc={buildReceiptHtml(fee)}
            sandbox="allow-same-origin allow-modals"
          />
        </div>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {fee.report?.file && onViewAttachment && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onViewAttachment(fee)}
              className="gap-2"
            >
              <FileText className="h-4 w-4" />
              View Uploaded File
            </Button>
          )}
          <Button type="button" onClick={handlePrint} className="gap-2">
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
