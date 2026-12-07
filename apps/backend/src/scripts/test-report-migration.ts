import {
  migrateLegacyReportsToReportRequests,
  syncPaidReportsToFinance,
  computeHistoricalDueDate,
  buildHistoricalRequestTitle,
} from "../app/features/report/services/report-migration.service";
import { isNonSubmittedReportStatus } from "../app/features/report/enums/report-status.enum";
import { toExternalMemberDTO } from "../app/features/external-api/dtos/member.dto";

/**
 * In-memory mock Prisma client simulating Report, ReportRequest, FeeRule,
 * CategoryFeeRate, and ReportingFee persistence for deterministic unit testing.
 */
function createMockPrisma(
  initialReports: any[],
  initialRequests: any[] = [],
  initialFeeRules: any[] = [],
  initialCategoryRates: any[] = []
) {
  const reports = initialReports.map((r) => ({ ...r }));
  const reportRequests = initialRequests.map((rq) => ({ ...rq }));
  const reportingFees: any[] = [];
  const feeRules = initialFeeRules.map((fr) => ({ ...fr }));
  const categoryRates = initialCategoryRates.map((cr) => ({ ...cr }));
  let seq = 1;

  const client: any = {
    report: {
      findMany: async ({ where }: any = {}) => {
        return reports
          .filter((r) => {
            if (where?.reportRequestId === null && r.reportRequestId !== null) return false;
            if (where?.reportingFee === null) {
              const hasFee = Boolean(r.reportingFee) || reportingFees.some((f) => f.reportId === r.id);
              if (hasFee) return false;
            }
            if (where?.memberId?.not === null && r.memberId === null) return false;
            return true;
          })
          .map((r) => ({
            ...r,
            reportingFee:
              r.reportingFee || reportingFees.find((f) => f.reportId === r.id) || null,
          }));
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
    feeRule: {
      findMany: async () => feeRules.filter((fr) => fr.isActive !== false),
    },
    categoryFeeRate: {
      findMany: async () => categoryRates,
    },
    reportingFee: {
      createMany: async ({ data }: any) => {
        let count = 0;
        for (const row of data || []) {
          if (!reportingFees.some((f) => f.reportId === row.reportId)) {
            const fee = { id: `fee-${seq++}`, ...row };
            reportingFees.push(fee);
            const rep = reports.find((r) => r.id === row.reportId);
            if (rep) rep.reportingFee = { id: fee.id };
            count++;
          }
        }
        return { count };
      },
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      return fn(client);
    },
    _state: { reports, reportRequests, reportingFees },
  };

  return client;
}

async function runTests() {
  console.log("=== Testing Legacy Report -> ReportRequest & Finance Migration ===\n");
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

  const member1 = { id: "mem-1", typeId: "type-church", memberCategoryId: "cat-a", councilFellowshipId: "fel-1" };
  const member3 = { id: "mem-3", typeId: "type-ministry", memberCategoryId: null, councilFellowshipId: "fel-1" };
  const member4 = { id: "mem-4", typeId: "type-church", memberCategoryId: "cat-b", councilFellowshipId: "fel-1" };
  const member99 = { id: "mem-99", typeId: "type-church", memberCategoryId: "cat-none", councilFellowshipId: "fel-2" };

  const feeRules = [
    {
      id: "rule-1",
      memberTypeId: "type-church",
      memberCategoryId: "cat-a",
      reportRequestId: null,
      fellowships: [],
      amount: "1500",
      currency: "ETB",
      priority: 10,
      isActive: true,
    },
  ];
  const categoryRates = [
    { categoryId: "cat-b", amount: "900", currency: "ETB" },
  ];

  // 2. Dry-run and Apply scenarios
  const seedRows = [
    // 2014: 1 reported + paid (bankReference), 1 empty not_reported, 1 annotated not_reported
    {
      id: "rep-1",
      year: 2014,
      memberId: "mem-1",
      member: member1,
      councilFellowshipId: "fel-1",
      file: "2014-mem1.pdf",
      bankReference: "CRV 018679",
      crv: null,
      remark: null,
      reportedAt: new Date("2022-05-01T00:00:00.000Z"),
      reportRequestId: null,
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
    {
      id: "rep-2",
      year: 2014,
      memberId: "mem-2",
      member: { id: "mem-2", typeId: "type-church", memberCategoryId: null, councilFellowshipId: "fel-1" },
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
      member: member3,
      councilFellowshipId: "fel-1",
      file: null,
      bankReference: null,
      crv: null,
      remark: "Temporarily closed in 2014",
      reportRequestId: null,
      status: { id: "st-not", value: "not_reported", description: "Not Reported" },
      reportingFee: null,
    },
    // 2015: 1 fellowship-level report (no memberId -> no ReportingFee), 1 anomalous not_reported with file
    {
      id: "rep-4",
      year: 2015,
      memberId: null,
      member: null,
      councilFellowshipId: "fel-1",
      file: "fellowship-2015.pdf",
      bankReference: "CRV-FEL",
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
      member: member4,
      councilFellowshipId: "fel-1",
      file: "scanned-doc.pdf",
      bankReference: null,
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-not", value: "not_reported", description: "Not Reported" },
      reportingFee: null,
    },
    // 2016: 1 reported without payment ref, 1 already-linked reported WITH payment ref (CategoryFeeRate fallback)
    {
      id: "rep-6",
      year: 2016,
      memberId: "mem-1",
      member: member1,
      councilFellowshipId: "fel-1",
      file: "2016-mem1.pdf",
      bankReference: null,
      crv: null,
      remark: null,
      reportRequestId: null,
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
    {
      id: "rep-7",
      year: 2016,
      memberId: "mem-4",
      member: member4,
      councilFellowshipId: "fel-1",
      file: "2016-mem4.pdf",
      bankReference: "1731",
      crv: null,
      remark: null,
      reportedAt: new Date("2024-07-15T00:00:00.000Z"),
      reportRequestId: "existing-req-2016",
      status: { id: "st-rep", value: "reported", description: "Reported" },
      reportingFee: null,
    },
  ];

  const prismaMock = createMockPrisma(
    seedRows,
    [{ id: "existing-req-2016", year: 2016, isActive: true }],
    feeRules,
    categoryRates
  );

  // Dry run should NOT mutate DB
  const dryRes = await migrateLegacyReportsToReportRequests(prismaMock, {
    apply: false,
    activeYears: [2015],
  });
  assert("Dry-run reports 6 unlinked legacy rows", dryRes.totalUnlinkedLegacyRows === 6);
  assert("Dry-run plans 2 requests to create and 1 to reuse (2016)", dryRes.requestsCreated === 2 && dryRes.requestsReused === 1);
  assert("Dry-run plans 1 empty placeholder deletion", dryRes.totalDeletedPlaceholders === 1);
  assert("Dry-run detects 1 anomaly (not_reported with file)", dryRes.anomalies.length === 1);
  assert("Dry-run detects 2 paid member reports needing Finance ReportingFee (rep-1 & rep-7)", dryRes.financeSync.totalEligiblePaidReports === 2);
  assert("Dry-run does NOT create ReportingFee rows", prismaMock._state.reportingFees.length === 0);

  // Apply migration
  const applyRes = await migrateLegacyReportsToReportRequests(prismaMock, {
    apply: true,
    activeYears: [2015],
  });
  assert("Apply creates 2 new ReportRequest rows (total 3)", applyRes.requestsCreated === 2 && prismaMock._state.reportRequests.length === 3);
  assert("Apply deletes empty not_reported placeholder (rep-2)", !prismaMock._state.reports.some((r: any) => r.id === "rep-2"));
  assert("Apply leaves 0 unlinked reports", prismaMock._state.reports.every((r: any) => Boolean(r.reportRequestId)));
  assert("Apply syncs 2 PAID ReportingFee rows into Finance", applyRes.financeSync.feesCreated === 2 && prismaMock._state.reportingFees.length === 2);

  const fee1 = prismaMock._state.reportingFees.find((f: any) => f.reportId === "rep-1");
  const fee7 = prismaMock._state.reportingFees.find((f: any) => f.reportId === "rep-7");
  assert("Fee 1 resolved via FeeRule to 1500 ETB, PAID, with CRV extracted", Number(fee1?.amount) === 1500 && fee1?.currentActionState === "PAID" && fee1?.crv === "CRV 018679");
  assert("Fee 7 (already-linked report) resolved via CategoryFeeRate to 900 ETB, PAID", Number(fee7?.amount) === 900 && fee7?.currentActionState === "PAID" && fee7?.crv === null);
  assert("Unpaid report (rep-6) and fellowship report (rep-4) do NOT get synthetic member ReportingFees", !prismaMock._state.reportingFees.some((f: any) => f.reportId === "rep-6" || f.reportId === "rep-4"));

  // 3. Idempotency test (re-run + late paid report for existing year)
  const rerunEmpty = await migrateLegacyReportsToReportRequests(prismaMock, { apply: true });
  assert("Re-run creates 0 duplicate ReportRequests and 0 duplicate ReportingFees", rerunEmpty.requestsCreated === 0 && rerunEmpty.financeSync.feesCreated === 0 && prismaMock._state.reportingFees.length === 2);

  prismaMock._state.reports.push({
    id: "rep-late-2015",
    year: 2015,
    memberId: "mem-99",
    member: member99,
    councilFellowshipId: "fel-2",
    file: "late.pdf",
    bankReference: "TXN-LATE",
    crv: null,
    remark: null,
    reportRequestId: null,
    status: { id: "st-rep", value: "reported", description: "Reported" },
    reportingFee: null,
  });

  const reuseRes = await migrateLegacyReportsToReportRequests(prismaMock, {
    apply: true,
    defaultPaidAmount: 500,
  });
  assert("Late unlinked paid report reuses 2015 request and creates 1 fallback-500 PAID fee", reuseRes.requestsReused === 1 && reuseRes.requestsCreated === 0 && reuseRes.financeSync.feesCreated === 1);
  const feeLate = prismaMock._state.reportingFees.find((f: any) => f.reportId === "rep-late-2015");
  assert("Fallback default amount (500 ETB) applied when no rule/category matches", Number(feeLate?.amount) === 500 && feeLate?.paidAmount === 500);

  // 4. Standalone syncPaidReportsToFinance test with skipFinanceSync
  const syncDirect = await syncPaidReportsToFinance(prismaMock, { apply: true });
  assert("syncPaidReportsToFinance is idempotent when all paid reports already have ReportingFees", syncDirect.totalEligiblePaidReports === 0 && syncDirect.feesCreated === 0);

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
