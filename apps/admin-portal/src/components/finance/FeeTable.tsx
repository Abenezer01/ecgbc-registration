import React, { useState } from "react";
import { DataTable, Button } from "@/components/ui";
import { ReportingFee } from "../../hooks/useFinance";
import { FeeStatusBadge } from "./FeeStatusBadge";
import { type ReceiptFeeData } from "./ReceiptPreviewModal";
import {
  ReportDocumentModals,
  getFeeAttachmentFile,
  getFeeBankReceiptFile,
  getReportBankLabel,
  resolveReportCrv,
} from "./CrvDocumentCell";
import { Send, CheckCircle, Receipt, FileText } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import ActionStateDrawer from "@/components/action-state/ActionStateDrawer";

interface FeeTableProps {
  fees: ReportingFee[];
  isLoading: boolean;
  onSendClick: (fee: ReportingFee) => void;
  onPayClick: (fee: ReportingFee) => void;
  onVerifyClick: (fee: ReportingFee) => void;
  canManage?: boolean;
  canSend?: boolean;
  canPay?: boolean;
  canVerify?: boolean;
}

export function FeeTable({
  fees,
  isLoading,
  onSendClick,
  onPayClick,
  onVerifyClick,
  canManage = true,
  canSend,
  canPay,
  canVerify,
}: FeeTableProps) {
  const allowSend = canSend ?? canManage;
  const allowPay = canPay ?? canManage;
  const allowVerify = canVerify ?? canManage;
  const [receiptFee, setReceiptFee] = useState<ReceiptFeeData | null>(null);
  const [viewerFile, setViewerFile] = useState<{ url: string; name: string } | null>(null);

  const openAttachment = (fee: ReportingFee) => {
    const file = getFeeAttachmentFile(fee);
    if (file) setViewerFile(file);
  };

  const openBankReceipt = (fee: ReportingFee) => {
    const receipt = getFeeBankReceiptFile(fee);
    if (receipt) setViewerFile(receipt);
  };

  const columns = [
    {
      key: "member",
      header: "Member / Category",
      cell: (row: ReportingFee) => (
        <div>
          <p className="font-medium text-zinc-900 dark:text-white">
            {row.member?.name || "Unknown"}
          </p>
          <p className="text-xs text-zinc-500">
            {row.member?.memberCategory?.description || row.member?.type?.description || "No Category"}
          </p>
        </div>
      ),
    },
    {
      key: "report",
      header: "Report Details",
      cell: (row: ReportingFee) => (
        <div>
          <p className="text-sm">
            {row.report?.year} E.C
          </p>
          {row.report?.bankReference && (
            <p className="text-xs text-zinc-500 mt-0.5 truncate">
              Bank Ref: {row.report.bankReference}
            </p>
          )}
          {getReportBankLabel(row) && (
            <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-0.5 truncate">
              Bank: {getReportBankLabel(row)}
            </p>
          )}
          {resolveReportCrv(row) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setReceiptFee(row);
              }}
              title="View CRV Document"
              className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded px-1.5 py-0.5 inline-flex items-center gap-1 mt-1 transition-colors cursor-pointer"
            >
              CRV: {resolveReportCrv(row)}
            </button>
          )}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      cell: (row: ReportingFee) => (
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
          {formatCurrency(row.amount, row.currency || 'ETB', 2)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row: ReportingFee) => <FeeStatusBadge status={row.currentActionState || 'DRAFT'} />,
    },
    {
      key: "crvDocument",
      header: "CRV / Document",
      cell: (row: ReportingFee) => {
        const crvNumber = resolveReportCrv(row);
        const canViewReceipt = Boolean(
          crvNumber ||
            row.currentActionState === "PAID" ||
            row.currentActionState === "RECONCILED"
        );
        const hasAttachment = Boolean(row.report?.file);
        const hasBankReceipt = Boolean(row.report?.bankReceipt);

        if (!canViewReceipt && !hasAttachment && !hasBankReceipt) {
          return <span className="text-xs text-zinc-400">—</span>;
        }

        return (
          <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
            {canViewReceipt && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReceiptFee(row)}
                className="h-7 px-2 text-xs gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950/30"
              >
                <Receipt className="h-3.5 w-3.5" />
                {crvNumber ? "CRV Doc" : "Receipt"}
              </Button>
            )}
            {hasAttachment && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openAttachment(row)}
                className="h-7 px-2 text-xs gap-1 text-blue-600 border-blue-200 hover:bg-blue-50 dark:text-blue-400 dark:border-blue-800 dark:hover:bg-blue-950/30"
              >
                <FileText className="h-3.5 w-3.5" />
                File
              </Button>
            )}
            {hasBankReceipt && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openBankReceipt(row)}
                className="h-7 px-2 text-xs gap-1 text-teal-700 border-teal-200 hover:bg-teal-50 dark:text-teal-400 dark:border-teal-800 dark:hover:bg-teal-950/30"
              >
                <Receipt className="h-3.5 w-3.5" />
                Bank Slip
              </Button>
            )}
          </div>
        );
      },
    },
    {
      key: "approval",
      header: "Approval",
      cell: (row: ReportingFee) => (
        <div onClick={(e) => e.stopPropagation()}>
          <ActionStateDrawer
            entityType="PAYMENT"
            entityId={row.id}
            currentActionState={row.currentActionState}
          />
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right w-40",
      cell: (row: ReportingFee) => (
        <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {allowSend && row.currentActionState === "DRAFT" && (
            <Button
              onClick={() => onSendClick(row)}
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </Button>
          )}
          {allowVerify && row.report?.bankReference && (
            <Button
              onClick={() => onVerifyClick(row)}
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1 text-indigo-600 border-indigo-200 hover:bg-indigo-50"
            >
              Verify
            </Button>
          )}
          {allowPay && ["DRAFT", "ISSUED", "PROCESSING"].includes(row.currentActionState || "") && (
            <Button
              onClick={() => onPayClick(row)}
              variant="primary"
              size="sm"
              className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border-transparent"
            >
              <CheckCircle className="h-3.5 w-3.5" /> Mark Paid
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (isLoading) {
    return <div className="p-8 text-center animate-pulse text-zinc-500">Loading fees...</div>;
  }

  if (fees.length === 0) {
    return (
      <div className="p-12 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl bg-zinc-50 dark:bg-zinc-900/50">
        <p className="text-zinc-500 text-sm">No reporting fees found.</p>
      </div>
    );
  }

  return (
    <>
      <DataTable columns={columns} data={fees} rowKey={(row) => row.id} />

      <ReportDocumentModals
        viewerFile={viewerFile}
        onCloseViewer={() => setViewerFile(null)}
        onOpenViewer={setViewerFile}
        receiptFee={receiptFee}
        onCloseReceipt={() => setReceiptFee(null)}
      />
    </>
  );
}
