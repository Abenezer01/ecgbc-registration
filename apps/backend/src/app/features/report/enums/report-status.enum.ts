export enum ReportStatus {
  REPORTED = "reported",
  NOT_REPORTED = "not_reported",
}

/**
 * Status values (case-insensitive variants) that represent a non-submitted report.
 * Includes legacy placeholder status ("not_reported") and fee-generation placeholder ("PENDING").
 */
export const NON_SUBMITTED_REPORT_STATUS_VALUES = [
  "not_reported",
  "NOT_REPORTED",
  "pending",
  "PENDING",
];

/** Returns true when a report status value represents a non-submitted state. */
export function isNonSubmittedReportStatus(statusValue?: string | null): boolean {
  const normalized = (statusValue || "").trim().toLowerCase();
  return normalized === "not_reported" || normalized === "pending";
}

/** Reusable Prisma where clause matching only submitted (non-placeholder) reports. */
export const submittedReportStatusWhere = {
  status: {
    value: {
      notIn: NON_SUBMITTED_REPORT_STATUS_VALUES,
    },
  },
};
