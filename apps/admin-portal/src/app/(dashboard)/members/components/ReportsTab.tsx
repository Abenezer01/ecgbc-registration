"use client";

import React, { useState } from "react";
import { FileText, Plus } from "lucide-react";
import { Badge, DataTable, Button, DateInput, Modal, ModalFooter, FormField, Input, RowActions, presets, UploadProgressIndicator } from "@/components/ui";
import { INITIAL_UPLOAD_SNAPSHOT, finishUploadFeedback, type UploadProgressSnapshot } from "@/lib/upload-progress";
import { formatApiError, reportClientFormError } from "@/lib/form-errors";
import { useMemberReports, useCreateMemberReport, useUpdateMemberReport, useDeleteMemberReport } from "@/hooks/useMemberReports";
import { usePaymentMethods } from "@/hooks/useFinance";
import { BankReferenceField } from "@/components/finance/BankReferenceField";
import { BankSelectField, BankReceiptField } from "@/components/finance/ReportPaymentFields";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { fileUrl, getAttachmentFileName } from "@/lib/file-url";
import { FileViewerItem } from "@/components/shared/FileViewer";
import { ReceiptFeeData } from "@/components/finance/ReceiptPreviewModal";
import { CrvDocumentCell, ReportBankRefCell, ReportAttachmentsCell, ReportDocumentModals, reportToReceiptFee } from "@/components/finance/CrvDocumentCell";
import ActionStateDrawer from "@/components/action-state/ActionStateDrawer";

interface ReportsTabProps {
  member: any;
}

export function ReportsTab({ member }: ReportsTabProps) {
  const { hasPermission } = useAuth();
  const memberId = member.id;

  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<any | null>(null);

  // Form states
  const [year, setYear] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [bankSuffix, setBankSuffix] = useState("");
  const [reportedAt, setReportedAt] = useState("");
  const [remark, setRemark] = useState("");
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [removeBankReceipt, setRemoveBankReceipt] = useState(false);
  const [uploadTelemetry, setUploadTelemetry] = useState<UploadProgressSnapshot | null>(null);
  const [uploadCompleted, setUploadCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // File Viewer & CRV Receipt states
  const [viewerFile, setViewerFile] = useState<{ url: string; name: string } | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [receiptFee, setReceiptFee] = useState<ReceiptFeeData | null>(null);

  // Queries & Mutations
  const { data: reports = [], isLoading, refetch } = useMemberReports(memberId);
  const { mutateAsync: createReport, isPending: creating } = useCreateMemberReport();
  const { mutateAsync: updateReport, isPending: updating } = useUpdateMemberReport();
  const { mutateAsync: deleteReport } = useDeleteMemberReport();
  const { data: paymentMethods = [] } = usePaymentMethods();

  const canAdd = hasPermission(PERMISSIONS.REPORT_CREATE);
  const canEdit = hasPermission(PERMISSIONS.REPORT_UPDATE);
  const canDelete = hasPermission(PERMISSIONS.REPORT_DELETE);

  const resetForm = () => {
    setYear("");
    setBankReference("");
    setPaymentMethodId("");
    setBankSuffix("");
    setReportedAt("");
    setRemark("");
    setReportFile(null);
    setReceiptFile(null);
    setRemoveBankReceipt(false);
    setError(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!year) {
      setError("Please specify the report year.");
      return;
    }
    const trimmedBankReference = bankReference.trim();
    if (!trimmedBankReference) {
      setError("Bank Reference is required.");
      return;
    }
    const fileCount = (reportFile ? 1 : 0) + (receiptFile ? 1 : 0);
    setUploadCompleted(false);
    setUploadTelemetry(fileCount > 0 ? INITIAL_UPLOAD_SNAPSHOT : null);
    try {
      await createReport({
        memberId,
        year: Number(year),
        bankReference: trimmedBankReference,
        bankSuffix: bankSuffix || undefined,
        paymentMethodId: paymentMethodId || undefined,
        reportedAt: reportedAt || undefined,
        remark: remark || undefined,
        report: reportFile || undefined,
        receipt: receiptFile || undefined,
        onProgress: setUploadTelemetry,
      });
      await finishUploadFeedback(fileCount > 0, setUploadCompleted);
      setAddOpen(false);
      resetForm();
      refetch();
    } catch (err: any) {
      const totalBytes = (reportFile?.size ?? 0) + (receiptFile?.size ?? 0);
      const msg = formatApiError(err, "Failed to create report.", {
        totalBytes,
        fileCount,
      });
      setError(msg);
      reportClientFormError({
        formName: "CreateMemberReportTab",
        endpoint: "/reports",
        err,
        message: msg,
        totalBytes,
        fileCount,
      });
    } finally {
      setUploadTelemetry(null);
      setUploadCompleted(false);
    }
  };

  const handleUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport) return;
    const trimmedBankReference = bankReference.trim();
    if (!trimmedBankReference) {
      setError("Bank Reference is required.");
      return;
    }
    const fileCount = (reportFile ? 1 : 0) + (receiptFile ? 1 : 0);
    setUploadCompleted(false);
    setUploadTelemetry(fileCount > 0 ? INITIAL_UPLOAD_SNAPSHOT : null);
    try {
      await updateReport({
        reportId: selectedReport.id,
        memberId,
        bankReference: trimmedBankReference,
        bankSuffix: bankSuffix || undefined,
        paymentMethodId,
        reportedAt: reportedAt || undefined,
        remark: remark || undefined,
        report: reportFile || undefined,
        receipt: receiptFile ? receiptFile : removeBankReceipt ? "remove" : undefined,
        onProgress: setUploadTelemetry,
      });
      await finishUploadFeedback(fileCount > 0, setUploadCompleted);
      setEditOpen(false);
      setSelectedReport(null);
      resetForm();
      refetch();
    } catch (err: any) {
      const totalBytes = (reportFile?.size ?? 0) + (receiptFile?.size ?? 0);
      const msg = formatApiError(err, "Failed to update report.", {
        totalBytes,
        fileCount,
      });
      setError(msg);
      reportClientFormError({
        formName: "UpdateMemberReportTab",
        endpoint: `/reports/${selectedReport.id}`,
        method: "PATCH",
        err,
        message: msg,
        totalBytes,
        fileCount,
      });
    } finally {
      setUploadTelemetry(null);
      setUploadCompleted(false);
    }
  };

  const handleDelete = async (reportId: string) => {
    if (window.confirm("Are you sure you want to delete this report?")) {
      try {
        await deleteReport({ reportId, memberId });
        refetch();
      } catch {}
    }
  };

  const handleDownload = (fileName: string, relativeUrl: string) => {
    const link = document.createElement("a");
    link.href = fileUrl("report", relativeUrl);
    link.download = fileName || "report";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const reportViewerItems: FileViewerItem[] = reports.flatMap((row: any) => {
    const list: FileViewerItem[] = [];
    if (row.file) {
      list.push({
        url: fileUrl("report", row.file),
        name: getAttachmentFileName(`${row.year}-report`, row.file),
        subtitle: `${row.year} E.C Annual Report`,
      });
    }
    if (row.bankReceipt) {
      list.push({
        url: fileUrl("report", row.bankReceipt),
        name: getAttachmentFileName(`${row.year}-bank-receipt`, row.bankReceipt),
        subtitle: `${row.year} E.C Bank Receipt`,
      });
    }
    return list;
  });

  const triggerViewer = (relativeUrl: string, name: string) => {
    const resolvedUrl = fileUrl("report", relativeUrl);
    const matchedIdx = reportViewerItems.findIndex((item) => item.url === resolvedUrl);
    setViewerIndex(matchedIdx >= 0 ? matchedIdx : 0);
    setViewerFile({ url: resolvedUrl, name });
  };

  const openReceiptFromReport = (row: any) => {
    const feeData = reportToReceiptFee(row, member);
    if (feeData) setReceiptFee(feeData);
  };

  const openEditFlow = (row: any) => {
    setSelectedReport(row);
    setYear(row.year?.toString() || "");
    setBankReference(row.bankReference || "");
    setPaymentMethodId(row.paymentMethod?.id || row.paymentMethodId || "");
    setBankSuffix(row.paymentMethod?.value || row.bankSuffix || "");
    setReportedAt(row.reportedAt ? row.reportedAt.split("T")[0] : "");
    setRemark(row.remark || "");
    setReportFile(null);
    setReceiptFile(null);
    setRemoveBankReceipt(false);
    setEditOpen(true);
  };

  const columns = [
    {
      key: "year",
      header: "Report Year",
      cell: (row: any) => <span className="font-semibold text-zinc-950 dark:text-white">{row.year} E.C</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row: any) => (
        <Badge variant={row.status?.value === "submitted" ? "success" : "warning"}>
          {row.status?.description || row.status?.value || "Unknown"}
        </Badge>
      ),
    },
    {
      key: "bankReference",
      header: "Bank Reference",
      cell: (row: any) => <ReportBankRefCell report={row} />,
    },
    {
      key: "crv",
      header: "CRV",
      cell: (row: any) => (
        <CrvDocumentCell report={row} onOpenReceipt={openReceiptFromReport} />
      ),
    },
    {
      key: "approval",
      header: "Payment Approval",
      cell: (row: any) => {
        if (!row.reportingFee) return <span className="text-zinc-400 text-xs">—</span>;
        return (
          <div onClick={(e) => e.stopPropagation()}>
            <ActionStateDrawer
              entityType="PAYMENT"
              entityId={row.reportingFee.id}
              currentActionState={row.reportingFee.currentActionState}
            />
          </div>
        );
      }
    },
    {
      key: "reportedAt",
      header: "Reported Date",
      cell: (row: any) => (
        <span className="text-zinc-500 text-xs">
          {row.reportedAt ? new Date(row.reportedAt).toLocaleDateString() : "—"}
        </span>
      ),
    },
    {
      key: "file",
      header: "Attachments",
      cell: (row: any) => (
        <ReportAttachmentsCell
          year={row.year}
          file={row.file}
          bankReceipt={row.bankReceipt}
          onView={triggerViewer}
          onDownload={handleDownload}
        />
      ),
    },
    ...(canEdit || canDelete ? [{
      key: "actions",
      header: "",
      className: "text-right w-24",
      cell: (row: any) => (
        <div className="flex justify-end">
          <RowActions
            actions={[
              presets.edit({ onClick: () => openEditFlow(row), allowed: canEdit }),
              presets.delete({
                onClick: () => handleDelete(row.id),
                allowed: canDelete,
                confirm: "Delete this report? This cannot be undone.",
              }),
            ]}
          />
        </div>
      ),
    }] : []),
  ];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-zinc-400 uppercase tracking-widest">Reports</p>
          <h4 className="text-base font-bold text-zinc-950 dark:text-white">Report Records</h4>
        </div>
        {canAdd && (
          <Button onClick={() => setAddOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add Report
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="text-center py-16 text-zinc-500 animate-pulse">Loading reports history...</div>
      ) : reports.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-white dark:bg-zinc-900/50 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
          <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-full mb-4">
            <FileText className="h-8 w-8 text-indigo-500" />
          </div>
          <h3 className="text-lg font-medium text-zinc-900 dark:text-zinc-100 mb-1">No Annual Reports</h3>
          <p className="text-sm text-zinc-500 max-w-sm">
            This member has not submitted any annual compliance reports yet.
          </p>
        </div>
      ) : (
        <DataTable columns={columns} data={reports} rowKey={(row) => row.id} />
      )}

      {/* Add Report Modal */}
      <Modal open={addOpen} onClose={() => { setAddOpen(false); resetForm(); }} title="Add Annual Report" size="md">
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 rounded-lg text-sm">
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField id="year" label="Report Year (E.C)" required>
              <Input
                id="year"
                type="number"
                placeholder="2016"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </FormField>
            <FormField id="reportedAt" label="Reported Date">
              <DateInput
                id="reportedAt"
                value={reportedAt}
                onChange={(e) => setReportedAt(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <BankSelectField
              id="bankSuffix"
              value={paymentMethodId}
              methods={paymentMethods}
              onChange={(id, method) => {
                setPaymentMethodId(id);
                setBankSuffix(method?.value || "");
              }}
            />
            <BankReferenceField
              id="bankReference"
              value={bankReference}
              onChange={setBankReference}
              paymentMethodId={paymentMethodId}
            />
          </div>
          <div className="grid grid-cols-1 gap-4">
            <FormField id="remark" label="Remarks/Comment">
              <Input
                id="remark"
                placeholder="Remarks..."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
              />
            </FormField>
            <FormField id="report-file" label="Upload Report Document (PDF)">
              <input
                id="report-file"
                type="file"
                accept=".pdf"
                onChange={(e) => setReportFile(e.target.files?.[0] || null)}
                className="w-full text-sm border border-zinc-200 dark:border-zinc-800 rounded-lg p-2"
              />
            </FormField>
            <BankReceiptField
              id="bankReceipt"
              file={receiptFile}
              onFileChange={setReceiptFile}
            />
          </div>
          <UploadProgressIndicator
            isUploading={creating}
            isCompleted={uploadCompleted}
            telemetry={uploadTelemetry}
            fileCount={(reportFile ? 1 : 0) + (receiptFile ? 1 : 0)}
            finalizingLabel="Saving annual report..."
          />
          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => { setAddOpen(false); resetForm(); }} disabled={creating || uploadCompleted}>Cancel</Button>
            <Button type="submit" disabled={creating || uploadCompleted}>
              {creating && (reportFile || receiptFile) && (uploadTelemetry?.percent ?? 0) < 100
                ? `Uploading (${uploadTelemetry?.percent ?? 0}%)...`
                : creating
                  ? "Saving..."
                  : "Save Report"}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Edit Report Modal */}
      <Modal open={editOpen} onClose={() => { setEditOpen(false); resetForm(); }} title="Edit Annual Report" size="md">
        <form onSubmit={handleUpdateSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 rounded-lg text-sm">
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField id="year-edit" label="Report Year">
              <Input id="year-edit" type="number" value={selectedReport?.year || ""} disabled />
            </FormField>
            <FormField id="reportedAt-edit" label="Reported Date">
              <DateInput
                id="reportedAt-edit"
                value={reportedAt}
                onChange={(e) => setReportedAt(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <BankSelectField
              id="bankSuffix-edit"
              value={paymentMethodId}
              methods={paymentMethods}
              onChange={(id, method) => {
                setPaymentMethodId(id);
                setBankSuffix(method?.value || "");
              }}
            />
            <BankReferenceField
              id="bankReference-edit"
              value={bankReference}
              onChange={setBankReference}
              paymentMethodId={paymentMethodId}
              initialValue={selectedReport?.bankReference || ""}
              excludeReportId={selectedReport?.id}
            />
          </div>
          <div className="grid grid-cols-1 gap-4">
            <FormField id="remark-edit" label="Remarks/Comment">
              <Input
                id="remark-edit"
                placeholder="Remarks..."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
              />
            </FormField>
            <FormField id="report-file-edit" label="Replace Report Document (PDF)">
              <input
                id="report-file-edit"
                type="file"
                accept=".pdf"
                onChange={(e) => setReportFile(e.target.files?.[0] || null)}
                className="w-full text-sm border border-zinc-200 dark:border-zinc-800 rounded-lg p-2"
              />
            </FormField>
            <BankReceiptField
              id="bankReceipt-edit"
              file={receiptFile}
              existingReceipt={selectedReport?.bankReceipt}
              removeExisting={removeBankReceipt}
              onFileChange={setReceiptFile}
              onRemoveExistingChange={setRemoveBankReceipt}
              onViewExisting={
                selectedReport?.bankReceipt
                  ? () =>
                      triggerViewer(
                        selectedReport.bankReceipt,
                        getAttachmentFileName(
                          `${selectedReport.year}-bank-receipt`,
                          selectedReport.bankReceipt
                        )
                      )
                  : undefined
              }
            />
          </div>
          <UploadProgressIndicator
            isUploading={updating}
            isCompleted={uploadCompleted}
            telemetry={uploadTelemetry}
            fileCount={(reportFile ? 1 : 0) + (receiptFile ? 1 : 0)}
            finalizingLabel="Updating annual report..."
          />
          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => { setEditOpen(false); resetForm(); }} disabled={updating || uploadCompleted}>Cancel</Button>
            <Button type="submit" disabled={updating || uploadCompleted}>
              {updating && (reportFile || receiptFile) && (uploadTelemetry?.percent ?? 0) < 100
                ? `Uploading (${uploadTelemetry?.percent ?? 0}%)...`
                : updating
                  ? "Updating..."
                  : "Update Report"}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      <ReportDocumentModals
        viewerFile={viewerFile}
        viewerItems={reportViewerItems}
        viewerIndex={viewerIndex}
        onCloseViewer={() => setViewerFile(null)}
        onOpenViewer={setViewerFile}
        receiptFee={receiptFee}
        onCloseReceipt={() => setReceiptFee(null)}
      />
    </div>
  );
}
