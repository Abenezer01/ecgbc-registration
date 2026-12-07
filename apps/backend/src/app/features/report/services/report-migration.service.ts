import { Decimal } from "@prisma/client/runtime/library";
import { isNonSubmittedReportStatus, submittedReportStatusWhere } from "../enums/report-status.enum";
import { calculateExpectedFeeForMember } from "../../finance/services/fee-resolver.service";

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
  /** Default amount used for paid legacy reports when no FeeRule or CategoryFeeRate matches (default: 0). */
  defaultPaidAmount?: number;
  /** Skip creating ReportingFee rows for paid legacy reports (default: false). */
  skipFinanceSync?: boolean;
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

export interface PaidReportFinanceSyncSummary {
  totalEligiblePaidReports: number;
  feesCreated: number;
  matchedByFeeRule: number;
  matchedByCategoryRate: number;
  fallbackDefaultAmount: number;
  totalAmountSynced: number;
  byYear: Array<{
    year: number;
    paidReportsCount: number;
    totalAmount: number;
  }>;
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
  financeSync: PaidReportFinanceSyncSummary;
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
 * Resolves the fee amount & currency for a legacy paid report using:
 * 1) Active FeeRule (via calculateExpectedFeeForMember)
 * 2) CategoryFeeRate (matching memberCategoryId or typeId)
 * 3) Fallback defaultPaidAmount (0 by default)
 */
function resolveLegacyFeeAmount(
  member: { typeId: string; memberCategoryId: string | null; councilFellowshipId: string },
  reportRequestId: string | null,
  feeRules: any[],
  categoryRateMap: Map<string, { amount: any; currency: string }>,
  defaultPaidAmount: number
): { amount: number; currency: string; feeRuleId: string | null; source: "rule" | "category" | "default" } {
  if (feeRules.length > 0) {
    const matchedRule = calculateExpectedFeeForMember(member, feeRules, reportRequestId);
    if (matchedRule && matchedRule.amount !== undefined && matchedRule.amount !== null) {
      return {
        amount: Number(matchedRule.amount),
        currency: matchedRule.currency || "ETB",
        feeRuleId: matchedRule.id,
        source: "rule",
      };
    }
  }

  const catRate =
    (member.memberCategoryId && categoryRateMap.get(member.memberCategoryId)) ||
    categoryRateMap.get(member.typeId);

  if (catRate) {
    return {
      amount: Number(catRate.amount),
      currency: catRate.currency || "ETB",
      feeRuleId: null,
      source: "category",
    };
  }

  return {
    amount: defaultPaidAmount,
    currency: "ETB",
    feeRuleId: null,
    source: "default",
  };
}

/**
 * Syncs paid legacy/submitted member reports (those with bankReference or crv and no ReportingFee yet)
 * into `ReportingFee` records marked `PAID` so they appear in Finance (/finance and /finance/fees).
 */
export async function syncPaidReportsToFinance(
  tx: any,
  options: { apply?: boolean; defaultPaidAmount?: number } = {}
): Promise<PaidReportFinanceSyncSummary> {
  const apply = Boolean(options.apply);
  const defaultPaidAmount = Number.isFinite(options.defaultPaidAmount)
    ? Number(options.defaultPaidAmount)
    : 0;

  const candidateReports = await tx.report.findMany({
    where: {
      memberId: { not: null },
      reportingFee: null,
      ...submittedReportStatusWhere,
      OR: [
        { bankReference: { not: null } },
        { crv: { not: null } },
      ],
    },
    include: {
      member: {
        select: {
          id: true,
          typeId: true,
          memberCategoryId: true,
          councilFellowshipId: true,
        },
      },
      status: { select: { value: true } },
    },
    orderBy: [{ year: "asc" }, { reportedAt: "asc" }],
  });

  // Filter out empty string bankReference/crv or non-submitted statuses in JS as well (handles mocks/empty strings)
  const paidReports = candidateReports.filter(
    (r: any) =>
      r.member &&
      !isNonSubmittedReportStatus(r.status?.value) &&
      (hasText(r.bankReference) || hasText(r.crv))
  );

  if (paidReports.length === 0) {
    return {
      totalEligiblePaidReports: 0,
      feesCreated: 0,
      matchedByFeeRule: 0,
      matchedByCategoryRate: 0,
      fallbackDefaultAmount: 0,
      totalAmountSynced: 0,
      byYear: [],
    };
  }

  const [feeRules, categoryRates] = await Promise.all([
    tx.feeRule?.findMany
      ? tx.feeRule.findMany({
          where: { isActive: true },
          include: { fellowships: { select: { id: true } } },
          orderBy: { priority: "desc" },
        })
      : Promise.resolve([]),
    tx.categoryFeeRate?.findMany
      ? tx.categoryFeeRate.findMany()
      : Promise.resolve([]),
  ]);

  const categoryRateMap = new Map<string, { amount: any; currency: string }>();
  for (const rate of categoryRates || []) {
    categoryRateMap.set(rate.categoryId, {
      amount: rate.amount,
      currency: rate.currency || "ETB",
    });
  }

  let matchedByFeeRule = 0;
  let matchedByCategoryRate = 0;
  let fallbackDefaultAmount = 0;
  let totalAmountSynced = 0;
  const yearAgg = new Map<number, { count: number; totalAmount: number }>();

  const rowsToCreate: any[] = [];

  for (const report of paidReports) {
    const resolved = resolveLegacyFeeAmount(
      report.member,
      report.reportRequestId ?? null,
      feeRules || [],
      categoryRateMap,
      defaultPaidAmount
    );

    if (resolved.source === "rule") matchedByFeeRule++;
    else if (resolved.source === "category") matchedByCategoryRate++;
    else fallbackDefaultAmount++;

    totalAmountSynced += resolved.amount;
    const prev = yearAgg.get(report.year) || { count: 0, totalAmount: 0 };
    prev.count += 1;
    prev.totalAmount += resolved.amount;
    yearAgg.set(report.year, prev);

    // Preserve CRV when explicitly present or when legacy bankReference holds a CRV token
    const extractedCrv = hasText(report.crv)
      ? report.crv.trim()
      : hasText(report.bankReference) && report.bankReference.toUpperCase().includes("CRV")
      ? report.bankReference.trim()
      : null;

    rowsToCreate.push({
      reportId: report.id,
      memberId: report.memberId,
      amount: new Decimal(resolved.amount),
      baseAmount: new Decimal(resolved.amount),
      paidAmount: resolved.amount,
      currency: resolved.currency,
      currentActionState: "PAID",
      isLate: false,
      isOverridden: false,
      feeRuleId: resolved.feeRuleId,
      crv: extractedCrv,
      note: "Migrated from legacy paid report",
      paidAt: report.reportedAt ? new Date(report.reportedAt) : report.createdAt ? new Date(report.createdAt) : new Date(),
    });
  }

  let feesCreated = 0;
  if (apply && rowsToCreate.length > 0) {
    if (typeof tx.reportingFee?.createMany === "function") {
      const res = await tx.reportingFee.createMany({
        data: rowsToCreate,
        skipDuplicates: true,
      });
      feesCreated = res?.count ?? rowsToCreate.length;
    } else {
      for (const row of rowsToCreate) {
        await tx.reportingFee.create({ data: row });
        feesCreated++;
      }
    }
  }

  const byYear = Array.from(yearAgg.entries())
    .sort(([a], [b]) => a - b)
    .map(([year, stats]) => ({
      year,
      paidReportsCount: stats.count,
      totalAmount: stats.totalAmount,
    }));

  return {
    totalEligiblePaidReports: paidReports.length,
    feesCreated,
    matchedByFeeRule,
    matchedByCategoryRate,
    fallbackDefaultAmount,
    totalAmountSynced,
    byYear,
  };
}

/**
 * Migrates legacy unlinked `Report` rows (`reportRequestId = null`) into the `ReportRequest` format,
 * and ensures paid reports (carrying a bankReference or CRV) have corresponding `PAID` ReportingFee rows in Finance.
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
  const skipFinanceSync = Boolean(options.skipFinanceSync);
  const defaultPaidAmount = options.defaultPaidAmount ?? 0;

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
    sortedYears.length > 0
      ? await prismaClient.reportRequest.findMany({
          where: { year: { in: sortedYears } },
          orderBy: { createdAt: "asc" },
          select: { id: true, year: true, isActive: true },
        })
      : [];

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

    const financeSync = skipFinanceSync
      ? {
          totalEligiblePaidReports: 0,
          feesCreated: 0,
          matchedByFeeRule: 0,
          matchedByCategoryRate: 0,
          fallbackDefaultAmount: 0,
          totalAmountSynced: 0,
          byYear: [],
        }
      : await syncPaidReportsToFinance(tx, { apply, defaultPaidAmount });

    return {
      mode: apply ? "APPLY" : "DRY_RUN",
      totalUnlinkedLegacyRows: unlinkedReports.length,
      requestsCreated,
      requestsReused,
      totalLinkedRows,
      totalDeletedPlaceholders,
      anomalies,
      byYear,
      financeSync,
    };
  };

  if (apply && typeof prismaClient.$transaction === "function") {
    return prismaClient.$transaction(executePlan, { timeout: 60000 });
  }

  return executePlan(prismaClient);
}
