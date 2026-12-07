import "dotenv/config";
import prisma from "../app/config/db.config";
import {
  migrateLegacyReportsToReportRequests,
  MigrationFeeMode,
} from "../app/features/report/services/report-migration.service";

function parseArgs(argv: string[]) {
  const apply = argv.includes("--apply");
  const keepEmptyNotReported = argv.includes("--keep-empty-not-reported");
  const skipFinanceSync = argv.includes("--skip-finance-sync");

  let activeYears: number[] = [];
  const activeArg = argv.find((a) => a.startsWith("--active-years="));
  if (activeArg) {
    activeYears = activeArg
      .split("=")[1]
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n));
  }

  let feeMode: MigrationFeeMode = "NONE";
  const feeArg = argv.find((a) => a.startsWith("--fee-mode="));
  if (feeArg) {
    const val = feeArg.split("=")[1]?.trim().toUpperCase();
    if (val === "NONE" || val === "MANUAL" || val === "AUTO") {
      feeMode = val;
    } else {
      throw new Error(`Invalid --fee-mode '${val}'. Expected NONE, MANUAL, or AUTO.`);
    }
  }

  let defaultPaidAmount = 0;
  const amountArg = argv.find((a) => a.startsWith("--default-fee-amount="));
  if (amountArg) {
    const num = Number(amountArg.split("=")[1]?.trim());
    if (Number.isNaN(num) || num < 0) {
      throw new Error(`Invalid --default-fee-amount '${amountArg}'. Expected a non-negative number.`);
    }
    defaultPaidAmount = num;
  }

  return {
    apply,
    activeYears,
    keepEmptyNotReported,
    feeMode,
    skipFinanceSync,
    defaultPaidAmount,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  console.log("=================================================================");
  console.log("   ECGBC Legacy Report -> ReportRequest & Finance Migration");
  console.log("=================================================================");
  console.log(`Mode                   : ${options.apply ? "APPLY (Database WILL be modified)" : "DRY-RUN (Read-only preview)"}`);
  console.log(`Active Years           : ${options.activeYears.length ? options.activeYears.join(", ") : "None (all closed)"}`);
  console.log(`Empty not_reported     : ${options.keepEmptyNotReported ? "Keep & link" : "Delete empty placeholders"}`);
  console.log(`New Request Fee Mode   : ${options.feeMode}`);
  console.log(`Sync Paid to Finance   : ${options.skipFinanceSync ? "Skipped" : `Enabled (fallback amount: ${options.defaultPaidAmount} ETB)`}`);
  console.log("-----------------------------------------------------------------\n");

  const result = await migrateLegacyReportsToReportRequests(prisma, options);

  if (result.totalUnlinkedLegacyRows === 0) {
    console.log("No unlinked legacy Report rows found (reportRequestId IS NULL).");
  } else {
    console.log(`Found ${result.totalUnlinkedLegacyRows} unlinked Report row(s) across ${result.byYear.length} year(s).\n`);

    console.table(
      result.byYear.map((y) => ({
        Year: y.year,
        RequestAction: y.requestCreated ? "CREATE" : "REUSE",
        Active: y.isActive,
        TotalRows: y.totalLegacyRows,
        MemberReported: y.memberReportedLinked,
        FellowshipReported: y.fellowshipReportedLinked,
        DeletedPlaceholders: y.emptyNotReportedDeleted,
        KeptWithRemarks: y.annotatedNotReportedKeptLinked,
        KeptEmpty: y.emptyNotReportedKeptLinked,
        Anomalies: y.anomaliesCount,
      }))
    );
  }

  if (result.anomalies.length > 0) {
    console.warn(`\n[WARNING] Detected ${result.anomalies.length} 'not_reported' row(s) with files or payment references (kept & linked safely):`);
    console.table(result.anomalies.slice(0, 20));
  }

  if (!options.skipFinanceSync) {
    console.log("\n=== Finance Paid ReportingFee Sync ===");
    console.log(`Paid reports missing ReportingFee : ${result.financeSync.totalEligiblePaidReports}`);
    if (result.financeSync.totalEligiblePaidReports > 0) {
      console.log(`  - Matched by active FeeRule     : ${result.financeSync.matchedByFeeRule}`);
      console.log(`  - Matched by CategoryFeeRate    : ${result.financeSync.matchedByCategoryRate}`);
      console.log(`  - Fallback default amount       : ${result.financeSync.fallbackDefaultAmount}`);
      console.log(`  - Total amount across synced    : ${result.financeSync.totalAmountSynced} ETB`);
      console.table(result.financeSync.byYear);
    }
  }

  if (options.apply) {
    const remainingUnlinked = await prisma.report.count({
      where: { reportRequestId: null },
    });
    console.log("\n=== Post-Migration Summary ===");
    console.log(`ReportRequests created     : ${result.requestsCreated}`);
    console.log(`ReportRequests reused      : ${result.requestsReused}`);
    console.log(`Reports linked             : ${result.totalLinkedRows}`);
    console.log(`Empty placeholders deleted : ${result.totalDeletedPlaceholders}`);
    console.log(`Finance PAID fees created  : ${result.financeSync.feesCreated}`);
    console.log(`Remaining unlinked reports : ${remainingUnlinked}`);
  } else {
    console.log("\nDry-run complete. No changes were written to the database.");
    console.log("Re-run with '--apply' to commit this migration.");
  }
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
