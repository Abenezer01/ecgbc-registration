"use client";

import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, Plus, User, FolderOpen, Users, ShieldAlert, DollarSign, History, GitFork } from "lucide-react";
import { Badge, DataTable, Button, DateInput, Modal, ModalFooter, FormField, RowActions, presets, Input, Select, UploadProgressIndicator } from "@/components/ui";
import { INITIAL_UPLOAD_SNAPSHOT, finishUploadFeedback, type UploadProgressSnapshot } from "@/lib/upload-progress";
import { formatApiError, reportClientFormError } from "@/lib/form-errors";
import { useMemberReports, useCreateMemberReport, useUpdateMemberReport, useDeleteMemberReport } from "@/hooks/useMemberReports";
import { useReportRequests } from "@/hooks/useReportRequests";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { useMemberProfileTabs } from "../../components/useMemberProfileTabs";
import { fileUrl, getAttachmentFileName } from "@/lib/file-url";
import { ReceiptFeeData } from "@/components/finance/ReceiptPreviewModal";
import { CrvDocumentCell, ReportBankRefCell, ReportAttachmentsCell, ReportDocumentModals, reportToReceiptFee } from "@/components/finance/CrvDocumentCell";
import { useMember } from "@/hooks/useMembers";
import { useGenerateFee, useFeePreview, usePaymentMethods } from "@/hooks/useFinance";
import { BankReferenceField } from "@/components/finance/BankReferenceField";
import { BankSelectField, BankReceiptField } from "@/components/finance/ReportPaymentFields";
import { GenerateFeeDialog } from "@/components/finance/GenerateFeeDialog";
import { FeeStatusBadge } from "@/components/finance/FeeStatusBadge";

export default function ReportsPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { data: member, isLoading: memberLoading } = useMember(id);
  const { hasPermission } = useAuth();
  const memberId = id;

  const { visibleTabs } = useMemberProfileTabs(id);
  const currentPath = `/members/${id}/reports`;

  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<any | null>(null);

  // Form states
  const [reportRequestId, setReportRequestId] = useState("");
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

  // Report Requests (active only)
  const { data: requestsData } = useReportRequests(1, 100);
  const activeRequests = (requestsData?.requests ?? []).filter((r) => r.isActive);

  // File Viewer & CRV Receipt states
  const [viewerFile, setViewerFile] = useState<{ url: string; name: string } | null>(null);
  const [receiptFee, setReceiptFee] = useState<ReceiptFeeData | null>(null);

  // Queries & Mutations
  const { data: reports = [], isLoading, refetch } = useMemberReports(memberId);
  const { mutateAsync: createReport, isPending: creating } = useCreateMemberReport();
  const { mutateAsync: updateReport, isPending: updating } = useUpdateMemberReport();
  const { mutateAsync: deleteReport } = useDeleteMemberReport();
  const { mutateAsync: generateFee, isPending: generatingFee } = useGenerateFee();
  const { data: paymentMethods = [] } = usePaymentMethods();

  const { data: feePreview, isLoading: feePreviewLoading } = useFeePreview(memberId, reportRequestId);

  const [genFeeOpen, setGenFeeOpen] = useState(false);
  const [selectedReportIdForFee, setSelectedReportIdForFee] = useState<string | null>(null);

  const canAdd = hasPermission(PERMISSIONS.REPORT_CREATE);
  const canEdit = hasPermission(PERMISSIONS.REPORT_UPDATE);
  const canDelete = hasPermission(PERMISSIONS.REPORT_DELETE);
  const canGenerateFee = hasPermission(PERMISSIONS.FINANCE_GENERATE_FEES);

  const resetForm = () => {
    setReportRequestId("");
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

  const handleReportRequestChange = (id: string) => {
    setReportRequestId(id);
    const req = activeRequests.find((r) => r.id === id);
    if (req) setYear(String(req.year));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportRequestId) {
      setError("Please select a report request.");
      return;
    }
    if (!reportFile) {
      setError("A scanned report file (PDF) is required.");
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
        reportRequestId,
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
        formName: "CreateMemberReport",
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
        formName: "UpdateMemberReport",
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

  const triggerViewer = (relativeUrl: string, name: string) => {
    setViewerFile({ url: fileUrl("report", relativeUrl), name });
  };

  const openReceiptFromReport = (row: any) => {
    const feeData = reportToReceiptFee(row, member);
    if (feeData) setReceiptFee(feeData);
  };

  const openEditFlow = (row: any) => {
    setSelectedReport(row);
    setBankReference(row.bankReference || "");
    setPaymentMethodId(row.paymentMethod?.id || row.paymentMethodId || "");
    setBankSuffix(row.paymentMethod?.value || row.bankSuffix || "");
    setYear(row.year?.toString() || "");
    setReportedAt(row.reportedAt ? row.reportedAt.split("T")[0] : "");
    setRemark(row.remark || "");
    setReportFile(null);
    setReceiptFile(null);
    setRemoveBankReceipt(false);
    setEditOpen(true);
  };

  const handleGenerateFee = async (reportId: string) => {
    try {
      await generateFee({ reportId });
      setGenFeeOpen(false);
      refetch(); // Reload reports to show new fee status
      router.push("/finance/fees"); // optionally redirect to fees
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to generate fee.");
      alert(err.response?.data?.message || "Failed to generate fee.");
    }
  };

  const columns = [
    {
      key: "year",
      header: "Report Year",
      cell: (row: any) => (
        <div>
          <span className="font-semibold text-zinc-950 dark:text-white">{row.year} E.C</span>
          {row.reportRequest?.title && (
            <p className="text-xs text-zinc-500">{row.reportRequest.title}</p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row: any) => {
        const val = (row.status?.value || "").toLowerCase();
        const isOk = val === "submitted" || val === "reported";
        return (
          <Badge variant={isOk ? "success" : "warning"}>
            {row.status?.description || row.status?.value || "Unknown"}
          </Badge>
        );
      },
    },
    {
      key: "feeStatus",
      header: "Fee",
      cell: (row: any) => {
        if (!row.reportingFee) {
          return <span className="text-zinc-400 text-xs">—</span>;
        }
        return <FeeStatusBadge status={row.reportingFee.currentActionState || row.reportingFee.status} />;
      },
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
    ...(canEdit || canDelete || canGenerateFee ? [{
      key: "actions",
      header: "",
      className: "text-right w-40",
      cell: (row: any) => (
        <div className="flex justify-end gap-2">
          {canGenerateFee && !row.reportingFee && (row.status?.value === "submitted" || row.status?.value === "reported") && (
            <Button
              onClick={() => {
                setSelectedReportIdForFee(row.id);
                setGenFeeOpen(true);
              }}
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1"
              title="Generate Fee"
            >
              <DollarSign className="h-3.5 w-3.5" />
            </Button>
          )}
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

  if (memberLoading) {
    return <div className="p-10 text-center animate-pulse">Loading...</div>;
  }

  if (!member) {
    return (
      <div className="p-10 text-center text-zinc-500">
        Member not found.
      </div>
    );
  }

  return (
    <>
      {/* Tab Navigation */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="border-b border-zinc-200 dark:border-zinc-800">
            <nav className="flex overflow-x-auto" aria-label="Tabs">
              {visibleTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => router.push(tab.path)}
                  className={`
                    flex items-center gap-2 px-6 py-4 text-sm font-medium whitespace-nowrap transition-colors relative
                    ${currentPath === tab.path 
                      ? 'text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20' 
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }
                  `}
                >
                  {React.cloneElement(tab.icon as React.ReactElement<any>, { className: "h-4 w-4" })}
                  {tab.label}
                  {currentPath === tab.path && (
                    <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">Annual Reports</h2>
                <p className="text-sm text-zinc-500">{reports.length} report{reports.length !== 1 ? "s" : ""}</p>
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
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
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
          </div>
        </div>

        {/* Add Report Modal */}
        <Modal open={addOpen} onClose={() => { setAddOpen(false); resetForm(); }} title="Log Manual Report" size="md">
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 rounded-lg text-sm">
                {error}
              </div>
            )}
            <FormField id="reportRequest" label="Report Request" required>
              <Select
                id="reportRequest"
                value={reportRequestId}
                onChange={(e) => handleReportRequestChange(e.target.value)}
                required
              >
                <option value="">— Select a report request —</option>
                {activeRequests.map((req) => (
                  <option key={req.id} value={req.id}>
                    {req.title} ({req.year} E.C)
                  </option>
                ))}
              </Select>
            </FormField>

            {/* Fee Preview UI */}
            {reportRequestId && (
              <div className="mt-2 mb-4">
                {feePreviewLoading ? (
                  <div className="text-xs text-zinc-500 animate-pulse">Calculating expected fee...</div>
                ) : feePreview ? (
                  <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3">
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-medium text-sm text-emerald-900">Expected Fee Amount</span>
                      <span className="font-bold text-lg text-emerald-700">
                        {feePreview.amount} {feePreview.currency}
                      </span>
                    </div>
                    {feePreview.feeMode === "MANUAL" ? (
                      <p className="text-xs text-emerald-800">
                        This request is configured for MANUAL fee assessment. Fee will be calculated later.
                      </p>
                    ) : (
                      <p className="text-xs text-emerald-800">
                        Based on the member's category and rules. A fee record will be generated automatically upon submission.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="bg-orange-50 border border-orange-100 rounded-lg p-3">
                    <p className="text-xs text-orange-800 font-medium">No matching fee rule found for this member.</p>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <FormField id="year" label="Report Year (E.C)">
                <Input
                  id="year"
                  type="number"
                  placeholder="Auto-filled"
                  value={year}
                  disabled
                  className="bg-zinc-50 dark:bg-zinc-800"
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
              <FormField id="report-file" label="Upload Report Document (PDF)" required>
                <input
                  id="report-file"
                  type="file"
                  accept=".pdf"
                  required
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
        onCloseViewer={() => setViewerFile(null)}
        onOpenViewer={setViewerFile}
        receiptFee={receiptFee}
        onCloseReceipt={() => setReceiptFee(null)}
      />

      {/* Generate Fee Modal */}
      <GenerateFeeDialog
        open={genFeeOpen}
        onClose={() => {
          setGenFeeOpen(false);
          setSelectedReportIdForFee(null);
        }}
        reportId={selectedReportIdForFee}
        onConfirm={handleGenerateFee}
        isPending={generatingFee}
      />
    </>
  );
}
