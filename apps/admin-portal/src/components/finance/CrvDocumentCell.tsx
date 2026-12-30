"use client";

import React from "react";
import { Receipt, FileDown, Eye } from "lucide-react";
import { Button } from "@/components/ui";
import { FileViewer, FileViewerItem } from "@/components/shared/FileViewer";
import { fileUrl, getAttachmentFileName } from "@/lib/file-url";
import { ReceiptPreviewModal, ReceiptFeeData } from "./ReceiptPreviewModal";
import { PaymentMethodRef } from "@/hooks/useFinance";

type ReportLike = {
  id: string;
  year: number;
  crv?: string | null;
  bankReference?: string | null;
  bankReceipt?: string | null;
  paymentMethodId?: string | null;
  paymentMethod?: PaymentMethodRef | null;
  file?: string | null;
  reportedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  memberId?: string | null;
  status?: { id?: string; value: string; description: string } | null;
  member?: {
    id?: string;
    name?: string;
    nameEn?: string;
    email?: string;
    certificateNo?: string;
    city?: string;
    region?: { id?: string; description: string } | null;
  } | null;
  reportingFee?: {
    id: string;
    amount: string | number;
    currency?: string;
    status?: string;
    currentActionState?: string;
    crv?: string | null;
    paymentMethod?: PaymentMethodRef | null;
    note?: string | null;
    paidAt?: string | null;
    sentAt?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
  } | null;
};

/**
 * Resolves a CRV number from ReportingFee.crv, Report.crv, or a CRV-prefixed bank reference.
 */
export function resolveReportCrv(record?: {
  crv?: string | null;
  bankReference?: string | null;
  report?: { crv?: string | null; bankReference?: string | null } | null;
  reportingFee?: { crv?: string | null } | null;
} | null): string | undefined {
  if (!record) return undefined;
  const explicit =
    record.reportingFee?.crv || record.crv || record.report?.crv;
  if (explicit && explicit.trim()) return explicit.trim();

  const bankRef = record.bankReference || record.report?.bankReference;
  if (bankRef && bankRef.toUpperCase().includes("CRV")) {
    return bankRef.trim();
  }
  return undefined;
}

/**
 * Normalizes a Report row (plus optional fallback member details) for ReceiptPreviewModal.
 */
export function reportToReceiptFee(
  report?: ReportLike | null,
  fallbackMember?: any
): ReceiptFeeData | null {
  if (!report) return null;

  const rf = report.reportingFee;
  const crv = resolveReportCrv(report);
  const state =
    rf?.currentActionState ||
    rf?.status ||
    (crv ? "PAID" : undefined);

  const canBuildReceipt = Boolean(
    crv || state === "PAID" || state === "RECONCILED"
  );
  if (!canBuildReceipt) return null;

  const resolvedMember = report.member || fallbackMember;

  return {
    id: rf?.id || report.id,
    hasFeeRecord: Boolean(rf?.id),
    reportId: report.id,
    memberId: report.memberId || resolvedMember?.id || "",
    amount: String(rf?.amount ?? "0"),
    currency: rf?.currency || "ETB",
    currentActionState: (state || "PAID") as ReceiptFeeData["currentActionState"],
    crv,
    paymentMethod: rf?.paymentMethod || report.paymentMethod || undefined,
    note: rf?.note || undefined,
    sentAt: rf?.sentAt || undefined,
    paidAt: rf?.paidAt || report.reportedAt || undefined,
    createdAt:
      rf?.createdAt ||
      report.createdAt ||
      report.reportedAt ||
      new Date().toISOString(),
    updatedAt:
      rf?.updatedAt ||
      report.updatedAt ||
      report.reportedAt ||
      new Date().toISOString(),
    member: resolvedMember
      ? {
          id: resolvedMember.id,
          name: resolvedMember.name,
          nameEn: resolvedMember.nameEn,
          email: resolvedMember.email,
          certificateNo: resolvedMember.certificateNo,
          city: resolvedMember.city,
          region: resolvedMember.region || undefined,
        }
      : undefined,
    report: {
      id: report.id,
      year: report.year,
      crv: report.crv || crv,
      bankReference: report.bankReference || undefined,
      bankReceipt: report.bankReceipt || undefined,
      paymentMethodId: report.paymentMethodId || undefined,
      paymentMethod: report.paymentMethod || undefined,
      file: report.file || undefined,
      reportedAt: report.reportedAt || undefined,
      status: report.status
        ? {
            id: report.status.id || "",
            value: report.status.value,
            description: report.status.description,
          }
        : undefined,
    },
  };
}

interface CrvDocumentCellProps {
  report: ReportLike;
  onOpenReceipt: (report: ReportLike) => void;
}

/**
 * Renders the CRV pill or Receipt button for a report table cell and opens the CRV modal on click.
 */
export function CrvDocumentCell({ report, onOpenReceipt }: CrvDocumentCellProps) {
  const crvNumber = resolveReportCrv(report);
  const feeState = report.reportingFee?.currentActionState || report.reportingFee?.status;
  const canViewReceipt = Boolean(
    crvNumber || feeState === "PAID" || feeState === "RECONCILED"
  );

  if (!canViewReceipt) {
    return <span className="text-zinc-400 text-xs">—</span>;
  }

  if (crvNumber) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenReceipt(report);
        }}
        title="View CRV Document"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-900/40"
      >
        <Receipt className="h-3 w-3 shrink-0" />
        <span>{crvNumber}</span>
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={(e) => {
        e.stopPropagation();
        onOpenReceipt(report);
      }}
      className="h-7 px-2 text-xs gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950/30"
    >
      <Receipt className="h-3.5 w-3.5" />
      Receipt
    </Button>
  );
}

/**
 * Resolves authenticated URL and extension-preserving filename for a fee/report attachment.
 */
export function getFeeAttachmentFile(fee: {
  crv?: string | null;
  report?: { year?: number; crv?: string | null; bankReference?: string | null; file?: string | null } | null;
} | null): { url: string; name: string } | null {
  const filePath = fee?.report?.file;
  if (!filePath) return null;
  const crvLabel = resolveReportCrv(fee);
  const prefix = crvLabel
    ? `CRV-${crvLabel}`
    : `${fee?.report?.year || "report"}-attachment`;
  return {
    url: fileUrl("report", filePath),
    name: getAttachmentFileName(prefix, filePath),
  };
}

/**
 * Resolves authenticated URL and filename for an uploaded report bank receipt.
 */
export function getFeeBankReceiptFile(fee: {
  report?: { year?: number; bankReceipt?: string | null } | null;
} | null): { url: string; name: string } | null {
  const receiptPath = fee?.report?.bankReceipt;
  if (!receiptPath) return null;
  return {
    url: fileUrl("report", receiptPath),
    name: getAttachmentFileName(
      `${fee?.report?.year || "report"}-bank-receipt`,
      receiptPath
    ),
  };
}

/**
 * Resolves a human-readable bank/payment method name from a fee or report record.
 */
export function getReportBankLabel(record?: {
  paymentMethod?: PaymentMethodRef | null;
  report?: { paymentMethod?: PaymentMethodRef | null } | null;
} | null): string | undefined {
  const pm = record?.paymentMethod || record?.report?.paymentMethod;
  return pm?.note || pm?.description || undefined;
}

interface ReportBankRefCellProps {
  report: {
    bankReference?: string | null;
    paymentMethod?: PaymentMethodRef | null;
  };
}

/**
 * Displays a report's bank reference together with its selected payment method/bank badge.
 */
export function ReportBankRefCell({ report }: ReportBankRefCellProps) {
  const bankName = getReportBankLabel(report);
  const bankRef = report.bankReference;

  if (!bankRef && !bankName) {
    return <span className="text-zinc-400 text-xs">—</span>;
  }

  return (
    <div className="space-y-0.5">
      {bankRef ? (
        <span className="block text-zinc-600 dark:text-zinc-300 font-mono text-xs font-semibold">
          {bankRef}
        </span>
      ) : (
        <span className="block text-zinc-400 text-xs">—</span>
      )}
      {bankName && (
        <span className="inline-block text-[11px] font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/70 rounded px-1.5 py-0.5">
          {bankName}
        </span>
      )}
    </div>
  );
}

interface ReportAttachmentsCellProps {
  year: number;
  file?: string | null;
  bankReceipt?: string | null;
  onView: (relativePath: string, friendlyName: string) => void;
  onDownload: (friendlyName: string, relativePath: string) => void;
  compact?: boolean;
}

/**
 * Renders view/download controls for both the annual report PDF and optional bank receipt.
 */
export function ReportAttachmentsCell({
  year,
  file,
  bankReceipt,
  onView,
  onDownload,
  compact = false,
}: ReportAttachmentsCellProps) {
  if (!file && !bankReceipt) {
    return <span className="text-xs text-zinc-400 font-medium">No Attachment</span>;
  }

  const reportName = getAttachmentFileName(`${year}-report`, file);
  const receiptName = getAttachmentFileName(`${year}-bank-receipt`, bankReceipt);

  return (
    <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
      {file && (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            onClick={() => onDownload(reportName, file)}
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1"
          >
            <FileDown className="h-3.5 w-3.5" /> {compact ? "DL" : "Report"}
          </Button>
          <Button
            type="button"
            onClick={() => onView(file, reportName)}
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1 text-blue-600 border-blue-100 hover:bg-blue-50"
          >
            <Eye className="h-3.5 w-3.5" /> View
          </Button>
        </div>
      )}
      {bankReceipt && (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            onClick={() => onDownload(receiptName, bankReceipt)}
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1"
          >
            <FileDown className="h-3.5 w-3.5" /> Slip
          </Button>
          <Button
            type="button"
            onClick={() => onView(bankReceipt, receiptName)}
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950/30"
          >
            <Receipt className="h-3.5 w-3.5" /> Bank Receipt
          </Button>
        </div>
      )}
    </div>
  );
}

interface ReportDocumentModalsProps {
  viewerFile: { url: string; name: string } | null;
  viewerItems?: FileViewerItem[];
  viewerIndex?: number;
  onCloseViewer: () => void;
  onOpenViewer: (file: { url: string; name: string }) => void;
  receiptFee: ReceiptFeeData | null;
  onCloseReceipt: () => void;
}

/**
 * Shared CRV receipt preview modal and protected attachment FileViewer pair.
 */
export function ReportDocumentModals({
  viewerFile,
  viewerItems,
  viewerIndex = 0,
  onCloseViewer,
  onOpenViewer,
  receiptFee,
  onCloseReceipt,
}: ReportDocumentModalsProps) {
  return (
    <>
      <ReceiptPreviewModal
        open={Boolean(receiptFee)}
        onClose={onCloseReceipt}
        fee={receiptFee}
        onViewAttachment={(fee) => {
          onCloseReceipt();
          const attachment = getFeeAttachmentFile(fee);
          if (attachment) onOpenViewer(attachment);
        }}
      />

      {viewerFile && (
        <FileViewer
          open={Boolean(viewerFile)}
          onClose={onCloseViewer}
          fileUrl={viewerFile.url}
          fileName={viewerFile.name}
          items={viewerItems}
          initialIndex={viewerIndex}
        />
      )}
    </>
  );
}
