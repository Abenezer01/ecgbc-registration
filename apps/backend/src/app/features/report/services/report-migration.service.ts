import { isNonSubmittedReportStatus } from "../enums/report-status.enum";

export type MigrationFeeMode = "NONE" | "MANUAL" | "AUTO";

export interface ReportMigrationOptions {
  /** When false (default), performs a read-only dry-run audit without mutating the database. */
  apply?: boolean;
  /** Years whose created ReportRequest should be marked active (`isActive: true`). */
  activeYears?: number[];
  /** When true, empty `not_reported` placeholders are kept & linked instead of deleted. */
  keepEmptyNotReported?: boolean;
  /** Fee mode assigned to newly created ReportRequest rows (default: "NONE"). */
  feeMode?: MigrationFeeMode;
}

export interface LegacyReportRow {
  id: string;
  year: number;
  memberId: string | null;
  councilFellowshipId: string | null;
  file: string | null;
  bankReference: string | null;
  crv: string | null;
  remark: string | null;
  reportRequestId: string | null;
  status: {
    id: string;
    value: string;
    description: string;
  } | null;
  reportingFee: {
    id: string;
  } | null;
}

export interface YearMigrationSummary {
  year: number;
  reportRequestId: string;
  requestCreated: boolean;
  isActive: boolean;
  totalLegacyRows: number;
  memberReportedLinked: number;
  fellowshipReportedLinked: number;
  emptyNotReportedDeleted: number;
  emptyNotReportedKeptLinked: number;
  annotatedNotReportedKeptLinked: number;
  anomaliesCount: number;
}

export interface ReportMigrationAnomaly {
  reportId: string;
  year: number;
  memberId: string | null;
  statusValue: string | null;
  hasFile: boolean;
  hasBankReference: boolean;
  hasCrv: boolean;
}

export interface ReportMigrationResult {
  mode: "APPLY" | "DRY_RUN";
  totalUnlinkedLegacyRows: number;
  requestsCreated: number;
  requestsReused: number;
  totalLinkedRows: number;
  totalDeletedPlaceholders: number;
  anomalies: ReportMigrationAnomaly[];
  byYear: YearMigrationSummary[];
}

function hasText(val: string | null | undefined): boolean {
  return typeof val === "string" && val.trim().length > 0;
}

/**
 * Computes a sensible historical due date for a legacy reporting year.
 * Ethiopian Calendar years (< 2020) end roughly Sep 10 of `year + 8`;
 * Gregorian years (>= 2020) end Dec 31 of `year`.
 */
export function computeHistoricalDueDate(year: number): Date {
  if (year >= 2020) {
    return new Date(Date.UTC(year, 11, 31, 23, 59, 59));
  }
  return new Date(Date.UTC(year + 8, 8, 10, 23, 59, 59));
}

export function buildHistoricalRequestTitle(year: number): string {
  return year >= 2020 ? `${year} Annual Report` : `${year} E.C Annual Report`;
}

/**
 * Migrates legacy unlinked `Report` rows (`reportRequestId = null`) into the `ReportRequest` format.
 * Designed to be idempotent and safe to run in dry-run mode before applying.
 */
export async function migrateLegacyReportsToReportRequests(
  prismaClient: any,
  options: ReportMigrationOptions = {}
): Promise<ReportMigrationResult> {
  const apply = Boolean(options.apply);
  const activeYearsSet = new Set<number>(options.activeYears || []);
  const keepEmptyNotReported = Boolean(options.keepEmptyNotReported);
  const feeMode: MigrationFeeMode = options.feeMode || "NONE";

  const unlinkedReports: LegacyReportRow[] = await prismaClient.report.findMany({
    where: { reportRequestId: null },
    orderBy: [{ year: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      year: true,
      memberId: true,
      councilFellowshipId: true,
      file: true,
      bankReference: true,
      crv: true,
      remark: true,
      reportRequestId: true,
      status: {
        select: { id: true, value: true, description: true },
      },
      reportingFee: {
        select: { id: true },
      },
    },
  });

  if (unlinkedReports.length === 0) {
    return {
      mode: apply ? "APPLY" : "DRY_RUN",
      totalUnlinkedLegacyRows: 0,
      requestsCreated: 0,
      requestsReused: 0,
      totalLinkedRows: 0,
      totalDeletedPlaceholders: 0,
      anomalies: [],
      byYear: [],
    };
  }

  // Group legacy rows by reporting year
  const rowsByYear = new Map<number, LegacyReportRow[]>();
  for (const row of unlinkedReports) {
    const list = rowsByYear.get(row.year) || [];
    list.push(row);
    rowsByYear.set(row.year, list);
  }

  const sortedYears = Array.from(rowsByYear.keys()).sort((a, b) => a - b);

  // Pre-fetch existing ReportRequests for those years (pick oldest created per year for determinism)
  const existingRequests: Array<{ id: string; year: number; isActive: boolean }> =
    await prismaClient.reportRequest.findMany({
      where: { year: { in: sortedYears } },
      orderBy: { createdAt: "asc" },
      select: { id: true, year: true, isActive: true },
    });

  const existingRequestByYear = new Map<number, { id: string; isActive: boolean }>();
  for (const req of existingRequests) {
    if (!existingRequestByYear.has(req.year)) {
      existingRequestByYear.set(req.year, { id: req.id, isActive: req.isActive });
    }
  }

  const executePlan = async (tx: any): Promise<ReportMigrationResult> => {
    const byYear: YearMigrationSummary[] = [];
    const anomalies: ReportMigrationAnomaly[] = [];
    let requestsCreated = 0;
    let requestsReused = 0;
    let totalLinkedRows = 0;
    let totalDeletedPlaceholders = 0;

    for (const year of sortedYears) {
      const yearRows = rowsByYear.get(year) || [];
      const existingReq = existingRequestByYear.get(year);

      let requestId: string;
      let requestCreated = false;
      let isActive: boolean;

      if (existingReq) {
        requestId = existingReq.id;
        isActive = existingReq.isActive;
        requestsReused++;
      } else {
        isActive = activeYearsSet.has(year);
        requestCreated = true;
        requestsCreated++;

        if (apply) {
          const created = await tx.reportRequest.create({
            data: {
              title: buildHistoricalRequestTitle(year),
              description: `Migrated legacy annual report records for ${year}.`,
              year,
              dueDate: computeHistoricalDueDate(year),
              feeMode,
              isActive,
            },
            select: { id: true },
          });
          requestId = created.id;
        } else {
          requestId = `DRY_RUN_REQUEST_${year}`;
        }
      }

      const idsToLink: string[] = [];
      const idsToDelete: string[] = [];

      let memberReportedLinked = 0;
      let fellowshipReportedLinked = 0;
      let emptyNotReportedDeleted = 0;
      let emptyNotReportedKeptLinked = 0;
      let annotatedNotReportedKeptLinked = 0;
      let yearAnomalies = 0;

      for (const row of yearRows) {
        const isNonSubmitted = isNonSubmittedReportStatus(row.status?.value);
        const hasFile = hasText(row.file);
        const hasBankRef = hasText(row.bankReference);
        const hasCrv = hasText(row.crv);
        const hasRemark = hasText(row.remark);
        const hasFee = Boolean(row.reportingFee);

        if (!isNonSubmitted) {
          idsToLink.push(row.id);
          if (row.memberId) {
            memberReportedLinked++;
          } else {
            fellowshipReportedLinked++;
          }
          continue;
        }

        // Legacy row has a non-submitted status ("not_reported" / "PENDING")
        if (hasFile || hasBankRef || hasCrv) {
          yearAnomalies++;
          anomalies.push({
            reportId: row.id,
            year,
            memberId: row.memberId,
            statusValue: row.status?.value || null,
            hasFile,
            hasBankReference: hasBankRef,
            hasCrv,
          });
          // Never delete rows carrying files or payment references; link so nothing is lost
          idsToLink.push(row.id);
          continue;
        }

        if (hasRemark || hasFee) {
          annotatedNotReportedKeptLinked++;
          idsToLink.push(row.id);
          continue;
        }

        // Pure empty placeholder row
        if (keepEmptyNotReported) {
          emptyNotReportedKeptLinked++;
          idsToLink.push(row.id);
        } else {
          emptyNotReportedDeleted++;
          idsToDelete.push(row.id);
        }
      }

      if (apply) {
        if (idsToDelete.length > 0) {
          await tx.report.deleteMany({
            where: { id: { in: idsToDelete } },
          });
        }
        if (idsToLink.length > 0) {
          await tx.report.updateMany({
            where: { id: { in: idsToLink } },
            data: { reportRequestId: requestId },
          });
        }
      }

      totalLinkedRows += idsToLink.length;
      totalDeletedPlaceholders += idsToDelete.length;

      byYear.push({
        year,
        reportRequestId: requestId,
        requestCreated,
        isActive,
        totalLegacyRows: yearRows.length,
        memberReportedLinked,
        fellowshipReportedLinked,
        emptyNotReportedDeleted,
        emptyNotReportedKeptLinked,
        annotatedNotReportedKeptLinked,
        anomaliesCount: yearAnomalies,
      });
    }

    return {
      mode: apply ? "APPLY" : "DRY_RUN",
      totalUnlinkedLegacyRows: unlinkedReports.length,
      requestsCreated,
      requestsReused,
      totalLinkedRows,
      totalDeletedPlaceholders,
      anomalies,
      byYear,
    };
  };

  if (apply && typeof prismaClient.$transaction === "function") {
    return prismaClient.$transaction(executePlan, { timeout: 60000 });
  }

  return executePlan(prismaClient);
}
