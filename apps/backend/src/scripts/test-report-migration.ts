import {
  migrateLegacyReportsToReportRequests,
  computeHistoricalDueDate,
  buildHistoricalRequestTitle,
} from "../app/features/report/services/report-migration.service";
import { isNonSubmittedReportStatus } from "../app/features/report/enums/report-status.enum";
import { toExternalMemberDTO } from "../app/features/external-api/dtos/member.dto";

/**
 * In-memory mock Prisma client simulating Report and ReportRequest persistence
 * so migration logic can be verified deterministically without a live DB.
 */
function createMockPrisma(initialReports: any[], initialRequests: any[] = []) {
  const reports = initialReports.map((r) => ({ ...r }));
  const reportRequests = initialRequests.map((rq) => ({ ...rq }));
  let seq = 1;

  const client: any = {
    report: {
      findMany: async ({ where }: any = {}) => {
        return reports
          .filter((r) => {
            if (where?.reportRequestId === null) return r.reportRequestId === null;
            return true;
          })
          .map((r) => ({ ...r }));
      },
      deleteMany: async ({ where }: any) => {
        const ids = new Set<string>(where?.id?.in || []);
        let count = 0;
        for (let i = reports.length - 1; i >= 0; i--) {
          if (ids.has(reports[i].id)) {
            reports.splice(i, 1);
            count++;
          }
        }
        return { count };
      },
      updateMany: async ({ where, data }: any) => {
        const ids = new Set<string>(where?.id?.in || []);
        let count = 0;
        for (const r of reports) {
          if (ids.has(r.id)) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      },
    },
    reportRequest: {
      findMany: async ({ where }: any = {}) => {
        const years = where?.year?.in ? new Set<number>(where.year.in) : null;
        return reportRequests
          .filter((rq) => (!years ? true : years.has(rq.year)))
          .map((rq) => ({ ...rq }));
      },
      create: async ({ data }: any) => {
        const created = {
          id: `req-${seq++}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        reportRequests.push(created);
        return { ...created };
      },
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      return fn(client);
    },
    _state: { reports, reportRequests },
  };

  return client;
}

async function runTests() {
  console.log("=== Testing Legacy Report -> ReportRequest Migration ===\n");
  let passed = 0;
  let total = 0;

  function assert(name: string, condition: boolean, detail?: string) {
    total++;
    if (condition) {
      console.log(`✓ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`✗ [FAIL] ${name}${detail ? ` - ${detail}` : ""}`);
    }
  }

  // 1. Helper checks
  assert("isNonSubmittedReportStatus handles lowercase not_reported", isNonSubmittedReportStatus("not_reported"));
  assert("isNonSubmittedReportStatus handles uppercase NOT_REPORTED", isNonSubmittedReportStatus("NOT_REPORTED"));
  assert("isNonSubmittedReportStatus handles PENDING", isNonSubmittedReportStatus("PENDING"));
  assert("isNonSubmittedReportStatus returns false for reported", !isNonSubmittedReportStatus("reported"));
  assert("computeHistoricalDueDate maps 2016 E.C to 2024-09-10", computeHistoricalDueDate(2016).getUTCFullYear() === 2024);
  assert("buildHistoricalRequestTitle labels E.C years", buildHistoricalRequestTitle(2015) === "2015 E.C Annual Report");

  // 2. Dry-run and Apply scenarios
  const seedRows = [
    // 2014: 1 reported, 1 empty not_reported, 1 annotated not_reported
    {
      id: "rep-1",
      year: 2014,
      memberId: "mem-1",
      councilFellowshipId: "fel-1",
      file: "2014-mem1.pdf",
      bankReference: "TXN2014",
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
    {
      id: "rep-2",
      year: 2014,
      memberId: "mem-2",
      councilFellowshipId: "fel-1",
      file: null,
      bankReference: "",
      crv: null,
      remark: "",
      reportRequestId: null,
      status: { id: "st-not", value: "not_reported", description: "Not Reported" },
      reportingFee: null,
    },
    {
      id: "rep-3",
      year: 2014,
      memberId: "mem-3",
      councilFellowshipId: "fel-1",
      file: null,
      bankReference: null,
      crv: null,
      remark: "Temporarily closed in 2014",
      reportRequestId: null,
      status: { id: "st-not", value: "not_reported", description: "Not Reported" },
      reportingFee: null,
    },
    // 2015: 1 fellowship-level report, 1 anomalous not_reported with file
    {
      id: "rep-4",
      year: 2015,
      memberId: null,
      councilFellowshipId: "fel-1",
      file: "fellowship-2015.pdf",
      bankReference: null,
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
    {
      id: "rep-5",
      year: 2015,
      memberId: "mem-4",
      councilFellowshipId: "fel-1",
      file: "scanned-doc.pdf",
      bankReference: null,
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-not", value: "not_reported", description: "Not Reported" },
      reportingFee: null,
    },
    // 2016: 1 reported
    {
      id: "rep-6",
      year: 2016,
      memberId: "mem-1",
      councilFellowshipId: "fel-1",
      file: "2016-mem1.pdf",
      bankReference: "TXN2016",
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
  ];

  const prismaMock = createMockPrisma(seedRows);

  // Dry run should NOT mutate DB
  const dryRes = await migrateLegacyReportsToReportRequests(prismaMock, {
    apply: false,
    activeYears: [2016],
  });
  assert("Dry-run reports 6 unlinked legacy rows", dryRes.totalUnlinkedLegacyRows === 6);
  assert("Dry-run plans 3 requests to create", dryRes.requestsCreated === 3);
  assert("Dry-run plans 1 empty placeholder deletion", dryRes.totalDeletedPlaceholders === 1);
  assert("Dry-run detects 1 anomaly (not_reported with file)", dryRes.anomalies.length === 1);
  assert("Dry-run does NOT mutate reportRequests table", prismaMock._state.reportRequests.length === 0);
  assert("Dry-run does NOT delete any report rows", prismaMock._state.reports.length === 6);

  // Apply migration
  const applyRes = await migrateLegacyReportsToReportRequests(prismaMock, {
    apply: true,
    activeYears: [2016],
  });
  assert("Apply creates 3 ReportRequest rows", applyRes.requestsCreated === 3 && prismaMock._state.reportRequests.length === 3);
  assert("Apply marks only 2016 ReportRequest as active", prismaMock._state.reportRequests.find((r: any) => r.year === 2016)?.isActive === true && prismaMock._state.reportRequests.find((r: any) => r.year === 2014)?.isActive === false);
  assert("Apply sets feeMode to NONE on historical requests", prismaMock._state.reportRequests.every((r: any) => r.feeMode === "NONE"));
  assert("Apply deletes empty not_reported placeholder (rep-2)", !prismaMock._state.reports.some((r: any) => r.id === "rep-2"));
  assert("Apply retains annotated not_reported row (rep-3) and links it", Boolean(prismaMock._state.reports.find((r: any) => r.id === "rep-3")?.reportRequestId));
  assert("Apply retains anomalous not_reported row with file (rep-5) and links it", Boolean(prismaMock._state.reports.find((r: any) => r.id === "rep-5")?.reportRequestId));
  assert("Apply leaves 0 unlinked reports", prismaMock._state.reports.every((r: any) => Boolean(r.reportRequestId)));

  // 3. Idempotency test (re-run + late unlinked report for existing year)
  const rerunEmpty = await migrateLegacyReportsToReportRequests(prismaMock, { apply: true });
  assert("Re-run with no unlinked rows creates 0 requests", rerunEmpty.totalUnlinkedLegacyRows === 0 && prismaMock._state.reportRequests.length === 3);

  prismaMock._state.reports.push({
    id: "rep-late-2015",
    year: 2015,
    memberId: "mem-99",
    councilFellowshipId: "fel-1",
    file: "late.pdf",
    bankReference: "TXN-LATE",
    crv: null,
    remark: null,
    reportRequestId: null,
    status: { id: "st-rep", value: "reported", description: "Reported" },
    reportingFee: null,
  });

  const reuseRes = await migrateLegacyReportsToReportRequests(prismaMock, { apply: true });
  assert("Migration reuses existing 2015 ReportRequest instead of duplicating", reuseRes.requestsReused === 1 && reuseRes.requestsCreated === 0 && prismaMock._state.reportRequests.length === 3);
  assert("Late unlinked report is linked to existing 2015 request", prismaMock._state.reports.find((r: any) => r.id === "rep-late-2015")?.reportRequestId === prismaMock._state.reportRequests.find((rq: any) => rq.year === 2015)?.id);

  // 4. Keep-empty-not-reported mode
  const keepMock = createMockPrisma([seedRows[1]]);
  const keepRes = await migrateLegacyReportsToReportRequests(keepMock, {
    apply: true,
    keepEmptyNotReported: true,
  });
  assert("keepEmptyNotReported retains empty placeholder and links it", keepRes.totalDeletedPlaceholders === 0 && keepMock._state.reports.length === 1 && Boolean(keepMock._state.reports[0].reportRequestId));

  // 5. External API DTO filtering for retained not_reported rows
  const memberDto = toExternalMemberDTO(
    {
      id: "m-1",
      certificateNo: "C-1",
      certificateIssuedDate: new Date(),
      name: "Test",
      typeId: "t-1",
      councilFellowshipId: "f-1",
      isInEthiopia: true,
      country: "Ethiopia",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      reports: [
        {
          id: "r-nr",
          year: 2015,
          reportedAt: new Date(),
          status: { value: "not_reported", description: "Not Reported" },
          crv: null,
          bankReference: null,
        },
      ],
    },
    { includeReports: true, reportYearFilter: 2015 }
  );
  assert("External DTO treats retained not_reported row as hasReported=false", memberDto.reportingStatus?.hasReported === false && memberDto.reportingStatus?.totalReports === 0);

  console.log(`\n========================================`);
  console.log(`Tests Passed: ${passed} / ${total}`);
  console.log(`========================================\n`);

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
