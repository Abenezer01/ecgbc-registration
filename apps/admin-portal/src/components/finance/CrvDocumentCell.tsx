"use client";

import React from "react";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui";
import { FileViewer } from "@/components/shared/FileViewer";
import { fileUrl, getAttachmentFileName } from "@/lib/file-url";
import { ReceiptPreviewModal, ReceiptFeeData } from "./ReceiptPreviewModal";

type ReportLike = {
  id: string;
  year: number;
  crv?: string | null;
  bankReference?: string | null;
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

interface ReportDocumentModalsProps {
  viewerFile: { url: string; name: string } | null;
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
        />
      )}
    </>
  );
}
