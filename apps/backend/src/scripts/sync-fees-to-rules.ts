import "dotenv/config";
import prisma from "../app/config/db.config";
import { calculateExpectedFeeForMember } from "../app/features/finance/services/fee-resolver.service";

interface SyncOptions {
  apply: boolean;
  includeOverridden: boolean;
}

function parseArgs(argv: string[]): SyncOptions {
  return {
    apply: argv.includes("--apply"),
    includeOverridden: argv.includes("--include-overridden"),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  console.log("=================================================================");
  console.log("   ECGBC Sync ReportingFees to Active FeeRules");
  console.log("=================================================================");
  console.log(`Mode               : ${options.apply ? "APPLY (Database WILL be modified)" : "DRY-RUN (Read-only preview)"}`);
  console.log(`Include overridden : ${options.includeOverridden ? "Yes" : "No (default)"}`);

  const [rules, fees] = await Promise.all([
    (prisma as any).feeRule.findMany({
      where: { isActive: true },
      include: { fellowships: { select: { id: true } } },
      orderBy: { priority: "desc" },
    }),
    (prisma as any).reportingFee.findMany({
      where: options.includeOverridden ? {} : { isOverridden: false },
      include: {
        member: {
          select: {
            id: true,
            typeId: true,
            memberCategoryId: true,
            councilFellowshipId: true,
          },
        },
        report: { select: { reportRequestId: true } },
      },
    }),
  ]);

  const groups = new Map<
    string,
    {
      ruleId: string;
      ruleName: string;
      amount: any;
      currency: string;
      paidIds: string[];
      unpaidIds: string[];
      transitions: Map<string, number>;
    }
  >();

  let unchanged = 0;
  let unmatched = 0;

  for (const fee of fees) {
    const matched = calculateExpectedFeeForMember(
      fee.member,
      rules,
      fee.report?.reportRequestId ?? null
    );
    if (!matched) {
      unmatched++;
      continue;
    }

    const oldAmt = Number(fee.amount);
    const newAmt = Number(matched.amount);
    const isSettled =
      fee.currentActionState === "PAID" || fee.currentActionState === "RECONCILED";
    const needsPaidAmtSync = isSettled && Number(fee.paidAmount) !== newAmt;
    const needsUpdate =
      oldAmt !== newAmt ||
      Number(fee.baseAmount ?? -1) !== newAmt ||
      fee.currency !== matched.currency ||
      fee.feeRuleId !== matched.id ||
      needsPaidAmtSync;

    if (!needsUpdate) {
      unchanged++;
      continue;
    }

    const key = `${matched.id}:${matched.amount}:${matched.currency}`;
    const entry = groups.get(key) || {
      ruleId: matched.id,
      ruleName: matched.name,
      amount: matched.amount,
      currency: matched.currency,
      paidIds: [],
      unpaidIds: [],
      transitions: new Map<string, number>(),
    };

    if (isSettled) entry.paidIds.push(fee.id);
    else entry.unpaidIds.push(fee.id);

    const transitionLabel = `${oldAmt} ${fee.currency} -> ${newAmt} ${matched.currency} (${matched.name})`;
    entry.transitions.set(
      transitionLabel,
      (entry.transitions.get(transitionLabel) || 0) + 1
    );
    groups.set(key, entry);
  }

  let updatedCount = 0;
  if (options.apply && groups.size > 0) {
    await prisma.$transaction(async (tx: any) => {
      for (const g of groups.values()) {
        const numericAmount = Number(g.amount);
        if (g.paidIds.length > 0) {
          const res = await tx.reportingFee.updateMany({
            where: { id: { in: g.paidIds } },
            data: {
              amount: g.amount,
              baseAmount: g.amount,
              paidAmount: numericAmount,
              currency: g.currency,
              feeRuleId: g.ruleId,
            },
          });
          updatedCount += res.count;
        }
        if (g.unpaidIds.length > 0) {
          const res = await tx.reportingFee.updateMany({
            where: { id: { in: g.unpaidIds } },
            data: {
              amount: g.amount,
              baseAmount: g.amount,
              currency: g.currency,
              feeRuleId: g.ruleId,
            },
          });
          updatedCount += res.count;
        }
      }
    });
  }

  const transitionsTable: Array<{ transition: string; count: number }> = [];
  for (const g of groups.values()) {
    for (const [transition, count] of g.transitions.entries()) {
      transitionsTable.push({ transition, count });
    }
  }

  const plannedUpdates = Array.from(groups.values()).reduce(
    (sum, g) => sum + g.paidIds.length + g.unpaidIds.length,
    0
  );

  console.log({
    totalEvaluated: fees.length,
    plannedUpdates,
    updatedCount: options.apply ? updatedCount : 0,
    unchanged,
    unmatched,
  });
  if (transitionsTable.length > 0) {
    console.table(transitionsTable);
  }
}

main()
  .catch((err) => {
    console.error("Failed to sync reporting fees to fee rules:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
