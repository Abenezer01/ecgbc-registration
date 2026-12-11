import { NextFunction, Request, Response } from "express";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import {
  sendSuccessResponse,
  sendPaginatedResponse,
} from "../../../shared/helpers/response.helper";
import { verifyPaymentWithGateway } from "../services/verification.service";
import { FeeStatus } from "../enums/fee-status.enum";
import { submittedReportStatusWhere } from "../../report/enums/report-status.enum";
import nodemailer from "nodemailer";
import QRCode from "qrcode";
import { previewFee } from "../services/fee-resolver.service";

// ---------------------------------------------------------------------------
// Email helper
// ---------------------------------------------------------------------------
function getMailTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendFeeEmail(opts: {
  to: string;
  memberName: string;
  year: number;
  amount: number;
  currency: string;
  feeId: string;
}) {
  if (!process.env.SMTP_USER) return; // skip if email not configured
  
  const baseUrl = process.env.CHURCH_PORTAL_URL || 'https://mychurch.ecgbc.org';
  const verificationUrl = `${baseUrl}/verify-fee/${opts.feeId}`;
  const qrCodeDataUrl = await QRCode.toDataURL(verificationUrl, { margin: 1, color: { dark: '#1d4ed8', light: '#FFFFFF' } });

  const transport = getMailTransport();
  await transport.sendMail({
    from: `"ECGBC Finance" <${process.env.SMTP_USER}>`,
    to: opts.to,
    subject: `Reporting Fee Invoice — ${opts.year} E.C`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto">
        <h2 style="color:#1d4ed8">ECGBC Reporting Fee Invoice</h2>
        <p>Dear <strong>${opts.memberName}</strong>,</p>
        <p>A reporting fee has been issued for your <strong>${opts.year} E.C</strong> annual report.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0">
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">Fee Amount</td>
            <td style="padding:8px;border:1px solid #e5e7eb">${opts.currency || 'ETB'} ${opts.amount.toFixed(2)}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">Reference ID</td>
            <td style="padding:8px;border:1px solid #e5e7eb;font-family:monospace">${opts.feeId.slice(0, 8).toUpperCase()}</td>
          </tr>
        </table>
        <div style="margin: 20px 0; text-align: center;">
          <p style="font-size: 14px; color: #4b5563;">Scan to Verify Invoice Authenticity</p>
          <img src="${qrCodeDataUrl}" alt="Verification QR Code" style="width: 120px; height: 120px; border: 1px solid #e5e7eb; border-radius: 4px;" />
        </div>
        <p>Please log in to the <strong>ECGBC Church Portal</strong> to view your outstanding fee.</p>
        <p style="color:#6b7280;font-size:12px">If you believe this was sent in error, contact your fellowship coordinator.</p>
      </div>
    `,
  });
}

export async function sendReceiptEmail(opts: {
  to: string;
  memberName: string;
  year: number;
  amount: number;
  currency: string;
  feeId: string;
  crv?: string;
  bankReference?: string;
}) {
  if (!process.env.SMTP_USER) return;

  const baseUrl = process.env.CHURCH_PORTAL_URL || 'https://mychurch.ecgbc.org';
  const verificationUrl = `${baseUrl}/verify-fee/${opts.feeId}`;
  const qrCodeDataUrl = await QRCode.toDataURL(verificationUrl, { margin: 1, color: { dark: '#10b981', light: '#FFFFFF' } });

  const transport = getMailTransport();
  await transport.sendMail({
    from: `"ECGBC Finance" <${process.env.SMTP_USER}>`,
    to: opts.to,
    subject: `Payment Receipt — ${opts.year} E.C`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto">
        <h2 style="color:#10b981">ECGBC Payment Receipt</h2>
        <p>Dear <strong>${opts.memberName}</strong>,</p>
        <p>Your payment for the <strong>${opts.year} E.C</strong> annual report has been approved and cleared.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0">
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">Amount Paid</td>
            <td style="padding:8px;border:1px solid #e5e7eb">${opts.currency || 'ETB'} ${opts.amount.toFixed(2)}</td>
          </tr>
          ${opts.crv ? `
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">CRV Number</td>
            <td style="padding:8px;border:1px solid #e5e7eb;font-family:monospace">${opts.crv}</td>
          </tr>` : ''}
          ${opts.bankReference ? `
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">Bank Reference</td>
            <td style="padding:8px;border:1px solid #e5e7eb;font-family:monospace">${opts.bankReference}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:8px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600">Reference ID</td>
            <td style="padding:8px;border:1px solid #e5e7eb;font-family:monospace">${opts.feeId.slice(0, 8).toUpperCase()}</td>
          </tr>
        </table>
        <div style="margin: 20px 0; text-align: center;">
          <p style="font-size: 14px; color: #4b5563;">Scan to Verify Receipt Authenticity</p>
          <img src="${qrCodeDataUrl}" alt="Verification QR Code" style="width: 120px; height: 120px; border: 1px solid #e5e7eb; border-radius: 4px;" />
        </div>
        <p>Thank you for your payment.</p>
      </div>
    `,
  });
}

// ---------------------------------------------------------------------------
// Category Fee Rates
// ---------------------------------------------------------------------------

/** GET /finance/fee-rates — list all category rates */
export const getCategoryFeeRates = catchAsync(
  async (req: Request, res: Response) => {
    const rates = await (prisma as any).categoryFeeRate.findMany({
      include: { category: true },
      orderBy: { createdAt: "desc" },
    });
    sendSuccessResponse(res, { rates });
  }
);

/** PUT /finance/fee-rates/:categoryId — create or update a rate for a category */
export const upsertCategoryFeeRate = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { categoryId } = req.params;
    const { amount, currency, description } = req.body;

    if (!amount || isNaN(Number(amount)) || Number(amount) < 0) {
      return next(new AppError("A valid positive amount is required", 400));
    }

    const category = await prisma.dataLookup.findUnique({
      where: { id: categoryId },
    });
    if (!category) {
      return next(new AppError(`Category with ID ${categoryId} not found`, 404));
    }

    const rate = await (prisma as any).categoryFeeRate.upsert({
      where: { categoryId },
      update: { amount: Number(amount), currency: currency || "ETB", description: description || null },
      create: {
        categoryId,
        amount: Number(amount),
        currency: currency || "ETB",
        description: description || null,
      },
      include: { category: true },
    });

    sendSuccessResponse(res, { rate });
  }
);

// ---------------------------------------------------------------------------
// Finance Dashboard Summary
// ---------------------------------------------------------------------------

/** GET /finance/summary */
const REPORTING_FEE_LIST_INCLUDE = {
  member: {
    select: {
      id: true,
      name: true,
      nameEn: true,
      email: true,
      certificateNo: true,
      city: true,
      region: { select: { id: true, description: true } },
      memberCategory: true,
      type: true,
    },
  },
  paymentMethod: {
    select: { id: true, value: true, description: true, note: true },
  },
  report: {
    select: {
      id: true,
      year: true,
      bankReference: true,
      bankReceipt: true,
      paymentMethodId: true,
      paymentMethod: {
        select: { id: true, value: true, description: true, note: true },
      },
      crv: true,
      file: true,
      reportedAt: true,
      status: true,
    },
  },
};

const FEE_STATE_LABELS: Record<string, string> = {
  RECONCILED: "Reconciled",
  PAID: "Paid",
  PROCESSING: "Processing",
  ISSUED: "Issued",
  DRAFT: "Draft",
};

function hasCrvReference(fee: any): boolean {
  const crvText = fee?.crv || fee?.report?.crv || "";
  if (typeof crvText === "string" && crvText.trim().length > 0) return true;
  const bankRef = fee?.report?.bankReference || "";
  return typeof bankRef === "string" && bankRef.toUpperCase().includes("CRV");
}

function buildGroupStats(
  fees: any[],
  getKey: (fee: any) => string
): Array<{
  name: string;
  collected: number;
  outstanding: number;
  draft: number;
  total: number;
  paidCount: number;
  count: number;
  collectionRate: number;
}> {
  const map = new Map<
    string,
    { collected: number; outstanding: number; draft: number; total: number; paidCount: number; count: number }
  >();

  for (const fee of fees) {
    const key = getKey(fee);
    const amount = Number(fee.amount) || 0;
    const state = fee.currentActionState || "DRAFT";
    const entry = map.get(key) || {
      collected: 0,
      outstanding: 0,
      draft: 0,
      total: 0,
      paidCount: 0,
      count: 0,
    };

    entry.total += amount;
    entry.count += 1;
    if (state === "PAID" || state === "RECONCILED") {
      entry.collected += amount;
      entry.paidCount += 1;
    } else if (state === "PROCESSING" || state === "ISSUED") {
      entry.outstanding += amount;
    } else {
      entry.draft += amount;
    }
    map.set(key, entry);
  }

  return Array.from(map.entries())
    .map(([name, s]) => ({
      name,
      ...s,
      collectionRate: s.total > 0 ? Math.round((s.collected / s.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

function buildMonthlyTrend(fees: any[], monthsBack = 12) {
  const now = new Date();
  const buckets = new Map<string, { month: string; sortKey: string; collected: number; invoiced: number; count: number }>();

  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    buckets.set(key, { month: label, sortKey: key, collected: 0, invoiced: 0, count: 0 });
  }

  for (const fee of fees) {
    const amount = Number(fee.amount) || 0;
    const state = fee.currentActionState || "DRAFT";

    const issueDate = fee.sentAt ? new Date(fee.sentAt) : new Date(fee.createdAt);
    if (!isNaN(issueDate.getTime())) {
      const key = `${issueDate.getFullYear()}-${String(issueDate.getMonth() + 1).padStart(2, "0")}`;
      const bucket = buckets.get(key);
      if (bucket && state !== "DRAFT") {
        bucket.invoiced += amount;
      }
    }

    if (state === "PAID" || state === "RECONCILED") {
      const collectDate = new Date(fee.paidAt || fee.updatedAt || fee.createdAt);
      if (!isNaN(collectDate.getTime())) {
        const key = `${collectDate.getFullYear()}-${String(collectDate.getMonth() + 1).padStart(2, "0")}`;
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.collected += amount;
          bucket.count += 1;
        }
      }
    }
  }

  return Array.from(buckets.values()).map(({ month, collected, invoiced, count }) => ({
    month,
    collected,
    invoiced,
    count,
  }));
}

export const getFinanceSummary = catchAsync(
  async (req: Request, res: Response) => {
    const yearParam = req.query.year ? Number(req.query.year) : null;
    const selectedYear = yearParam && Number.isFinite(yearParam) ? yearParam : null;
    const currencyParam =
      typeof req.query.currency === "string" && req.query.currency.trim()
        ? req.query.currency.trim().toUpperCase()
        : null;

    const feeWhere: any = selectedYear ? { report: { year: selectedYear } } : {};

    const [
      yearRows,
      allFees,
      recentFees,
      processingQueue,
      issuedWithRefQueue,
      draftQueue,
      reportsWithoutFeeCount,
    ] = await Promise.all([
      prisma.report.findMany({
        where: { reportingFee: { isNot: null } },
        distinct: ["year"],
        select: { year: true },
        orderBy: { year: "desc" },
      }),
      (prisma as any).reportingFee.findMany({
        where: feeWhere,
        select: {
          id: true,
          amount: true,
          currency: true,
          currentActionState: true,
          crv: true,
          paidAt: true,
          sentAt: true,
          createdAt: true,
          updatedAt: true,
          member: {
            select: {
              id: true,
              memberCategory: { select: { description: true } },
              councilFellowship: { select: { name: true } },
            },
          },
          report: {
            select: {
              year: true,
              crv: true,
              bankReference: true,
            },
          },
        },
      }),
      (prisma as any).reportingFee.findMany({
        where: feeWhere,
        take: 8,
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        include: REPORTING_FEE_LIST_INCLUDE,
      }),
      (prisma as any).reportingFee.findMany({
        where: { ...feeWhere, currentActionState: "PROCESSING" },
        take: 6,
        orderBy: { createdAt: "asc" },
        include: REPORTING_FEE_LIST_INCLUDE,
      }),
      (prisma as any).reportingFee.findMany({
        where: {
          ...feeWhere,
          currentActionState: "ISSUED",
          report: {
            AND: [
              ...(selectedYear ? [{ year: selectedYear }] : []),
              { bankReference: { not: null } },
              { bankReference: { not: "" } },
            ],
          },
        },
        take: 6,
        orderBy: { createdAt: "asc" },
        include: REPORTING_FEE_LIST_INCLUDE,
      }),
      (prisma as any).reportingFee.findMany({
        where: { ...feeWhere, currentActionState: "DRAFT" },
        take: 6,
        orderBy: { createdAt: "desc" },
        include: REPORTING_FEE_LIST_INCLUDE,
      }),
      prisma.report.count({
        where: {
          memberId: { not: null },
          reportingFee: { is: null },
          ...(selectedYear ? { year: selectedYear } : {}),
          AND: [submittedReportStatusWhere],
        },
      }),
    ]);

    const availableYears = yearRows.map((r) => r.year);

    // Group summaries per currency
    const currencies = Array.from(
      new Set<string>((allFees as any[]).map((f) => f.currency || "ETB"))
    );
    if (currencies.length === 0) currencies.push("ETB");

    const summaries = currencies.map((curr) => {
      const rows = (allFees as any[]).filter((f) => (f.currency || "ETB") === curr);
      let totalCollected = 0;
      let paidCount = 0;
      let reconciledAmount = 0;
      let reconciledCount = 0;
      let paidOnlyCount = 0;
      let pendingAmount = 0;
      let pendingCount = 0;
      let sentAmount = 0;
      let sentCount = 0;
      let draftAmount = 0;
      let draftCount = 0;
      let totalExpected = 0;
      let crvIssuedCount = 0;
      let crvMissingCount = 0;

      for (const f of rows) {
        const amt = Number(f.amount) || 0;
        const state = f.currentActionState || "DRAFT";
        totalExpected += amt;

        if (state === "PAID" || state === "RECONCILED") {
          totalCollected += amt;
          paidCount += 1;
          if (state === "RECONCILED") {
            reconciledAmount += amt;
            reconciledCount += 1;
          } else {
            paidOnlyCount += 1;
          }
          if (hasCrvReference(f)) {
            crvIssuedCount += 1;
          } else {
            crvMissingCount += 1;
          }
        } else if (state === "PROCESSING") {
          pendingAmount += amt;
          pendingCount += 1;
        } else if (state === "ISSUED") {
          sentAmount += amt;
          sentCount += 1;
        } else {
          draftAmount += amt;
          draftCount += 1;
        }
      }

      const collectionRate =
        totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 1000) / 10 : 0;

      return {
        currency: curr,
        totalCollected,
        paidCount,
        reconciledAmount,
        reconciledCount,
        paidOnlyCount,
        pendingAmount,
        pendingCount,
        sentAmount,
        sentCount,
        draftAmount,
        draftCount,
        totalExpected,
        totalCount: rows.length,
        collectionRate,
        crvIssuedCount,
        crvMissingCount,
      };
    });

    const activeCurrency =
      currencyParam && currencies.includes(currencyParam)
        ? currencyParam
        : summaries[0].currency;
    const activeFees = (allFees as any[]).filter(
      (f) => (f.currency || "ETB") === activeCurrency
    );

    const byYear = buildGroupStats(activeFees, (f) =>
      String(f.report?.year ?? "Unknown")
    )
      .map((row) => ({
        year: Number(row.name) || 0,
        label: row.name === "Unknown" ? "Unknown" : `${row.name} E.C.`,
        collected: row.collected,
        outstanding: row.outstanding,
        draft: row.draft,
        total: row.total,
        paidCount: row.paidCount,
        totalCount: row.count,
        collectionRate: row.collectionRate,
      }))
      .sort((a, b) => a.year - b.year);

    const monthlyTrend = buildMonthlyTrend(activeFees, 12);

    const statusOrder = ["RECONCILED", "PAID", "PROCESSING", "ISSUED", "DRAFT"];
    const statusBreakdown = statusOrder
      .map((state) => {
        const matching = activeFees.filter((f) => (f.currentActionState || "DRAFT") === state);
        return {
          state,
          label: FEE_STATE_LABELS[state] || state,
          count: matching.length,
          amount: matching.reduce((sum, f) => sum + (Number(f.amount) || 0), 0),
        };
      })
      .filter((item) => item.count > 0);

    const byCategory = buildGroupStats(
      activeFees,
      (f) => f.member?.memberCategory?.description || "Uncategorized"
    ).slice(0, 8);

    const byFellowship = buildGroupStats(
      activeFees,
      (f) => f.member?.councilFellowship?.name || "Unassigned"
    ).slice(0, 8);

    const needsVerificationCount = (allFees as any[]).filter(
      (f) =>
        (f.currentActionState === "PROCESSING" || f.currentActionState === "ISSUED") &&
        Boolean(f.report?.bankReference)
    ).length;

    const draftReadyCount = (allFees as any[]).filter(
      (f) => (f.currentActionState || "DRAFT") === "DRAFT"
    ).length;

    const awaitingPaymentCount = (allFees as any[]).filter(
      (f) => f.currentActionState === "ISSUED"
    ).length;

    const paidMissingCrvCount = (allFees as any[]).filter(
      (f) =>
        (f.currentActionState === "PAID" || f.currentActionState === "RECONCILED") &&
        !hasCrvReference(f)
    ).length;

    const seenIds = new Set<string>();
    const actionQueue = [...processingQueue, ...issuedWithRefQueue, ...draftQueue]
      .filter((f) => {
        if (seenIds.has(f.id)) return false;
        seenIds.add(f.id);
        return true;
      })
      .slice(0, 8);

    sendSuccessResponse(res, {
      availableYears,
      selectedYear,
      activeCurrency,
      summaries,
      byYear,
      monthlyTrend,
      statusBreakdown,
      byCategory,
      byFellowship,
      alerts: {
        needsVerificationCount,
        draftReadyCount,
        awaitingPaymentCount,
        paidMissingCrvCount,
        reportsWithoutFeeCount,
      },
      recentFees,
      actionQueue,
    });
  }
);

// ---------------------------------------------------------------------------
// Reporting Fees CRUD
// ---------------------------------------------------------------------------

/** GET /finance/fees — paginated list with optional filters */
export const getReportingFees = catchAsync(
  async (req: Request, res: Response) => {
    const page = Number(req.query._page) || 1;
    const limit = Number(req.query._limit) || 20;
    const skip = (page - 1) * limit;

    const andClauses: any[] = [];
    if (req.query.status) {
      andClauses.push({ currentActionState: req.query.status });
    }
    if (req.query.memberId) {
      andClauses.push({ memberId: req.query.memberId });
    }
    if (req.query.year && Number.isFinite(Number(req.query.year))) {
      andClauses.push({ report: { year: Number(req.query.year) } });
    }
    if (req.query.missingCrv === "true") {
      andClauses.push({ currentActionState: { in: ["PAID", "RECONCILED"] } });
      andClauses.push({ OR: [{ crv: null }, { crv: "" }] });
      andClauses.push({ report: { OR: [{ crv: null }, { crv: "" }] } });
    }
    if (req.query.search && typeof req.query.search === "string" && req.query.search.trim()) {
      const q = req.query.search.trim();
      andClauses.push({
        OR: [
          { crv: { contains: q } },
          { member: { name: { contains: q } } },
          { member: { certificateNo: { contains: q } } },
          { report: { bankReference: { contains: q } } },
          { report: { crv: { contains: q } } },
        ],
      });
    }

    const where: any = andClauses.length > 0 ? { AND: andClauses } : {};

    const [fees, total] = await Promise.all([
      (prisma as any).reportingFee.findMany({
        where,
        include: REPORTING_FEE_LIST_INCLUDE,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip,
      }),
      (prisma as any).reportingFee.count({ where }),
    ]);

    sendPaginatedResponse(res, { fees }, { page, limit, total });
  }
);

/** GET /finance/fees/preview — preview fee for a member before reporting */
export const getFeePreview = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { memberId, reportRequestId } = req.query;

    if (!memberId) {
      return next(new AppError("memberId is required", 400));
    }

    const preview = await previewFee(
      memberId as string,
      (reportRequestId as string) || null
    );

    sendSuccessResponse(res, { preview });
  }
);

/** GET /finance/public/verify/:feeId — verify fee legitimacy */
export const verifyFeePublic = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { feeId } = req.params;

    if (!feeId) {
      return next(new AppError("Fee ID is required", 400));
    }

    const fee = await (prisma as any).reportingFee.findUnique({
      where: { id: feeId },
      include: {
        member: { select: { name: true, nameEn: true, certificateNo: true } },
        report: { select: { year: true, crv: true, bankReference: true } },
      },
    });

    if (!fee) {
      return sendSuccessResponse(res, { isValid: false, message: "Receipt/Invoice not found" });
    }

    sendSuccessResponse(res, {
      isValid: true,
      fee: {
        id: fee.id,
        amount: fee.amount,
        currency: fee.currency,
        status: fee.currentActionState,
        crv: fee.crv || fee.report?.crv || null,
        paidAt: fee.paidAt,
        createdAt: fee.createdAt,
        member: fee.member,
        report: fee.report
          ? {
              ...fee.report,
              crv: fee.crv || fee.report.crv || null,
            }
          : null,
      }
    });
  }
);

/** POST /finance/fees/generate — generate a fee for a given reportId */
export const generateFee = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { reportId } = req.body;

    if (!reportId) {
      return next(new AppError("reportId is required", 400));
    }

    // Load the report with member and their category
    const report = await prisma.report.findUnique({
      where: { id: reportId },
      include: {
        member: {
          include: {
            memberCategory: true,
          },
        },
        reportingFee: true,
      },
    });

    if (!report) {
      return next(new AppError(`Report with ID ${reportId} not found`, 404));
    }
    if (!report.memberId || !report.member) {
      return next(
        new AppError("Fee generation is only supported for member reports", 400)
      );
    }
    if (report.reportingFee) {
      return next(
        new AppError("A fee has already been generated for this report", 409)
      );
    }

    // Look up the fee rate for the member's category
    let amount = 0;
    let currency = "ETB";
    if (report.member.memberCategoryId) {
      const rate = await (prisma as any).categoryFeeRate.findUnique({
        where: { categoryId: report.member.memberCategoryId },
      });
      if (rate) {
        amount = Number(rate.amount);
        currency = rate.currency || "ETB";
      }
    }

    if (amount <= 0) {
      return next(
        new AppError(
          "No fee rate configured for this member's category. Please set a rate in Finance → Settings first.",
          422
        )
      );
    }

    const fee = await (prisma as any).reportingFee.create({
      data: {
        reportId,
        memberId: report.memberId,
        amount,
        currency,
        currentActionState: "DRAFT",
      },
      include: {
        member: { select: { id: true, name: true, email: true } },
        report: { select: { id: true, year: true, crv: true } },
      },
    });

    sendSuccessResponse(res, { fee }, 201);
  }
);

/** PATCH /finance/fees/:id/send — mark as SENT + email the church */
export const sendFee = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const existing = await (prisma as any).reportingFee.findUnique({
      where: { id: req.params.id },
      include: {
        member: { select: { name: true, email: true } },
        report: { select: { year: true } },
      },
    });

    if (!existing) {
      return next(new AppError(`Fee with ID ${req.params.id} not found`, 404));
    }
    if (existing.currentActionState === "PAID" || existing.currentActionState === "RECONCILED") {
      return next(new AppError("Fee is already marked as Paid", 400));
    }

    const fee = await (prisma as any).reportingFee.update({
      where: { id: req.params.id },
      data: { currentActionState: "ISSUED", sentAt: new Date() },
      include: {
        member: { select: { id: true, name: true, email: true } },
        report: { select: { id: true, year: true, bankReference: true } },
      },
    });

    const reqAny = req as any;
    const staffId = reqAny.staff?.id as string | undefined;
    if (staffId) {
      await (prisma as any).actionState.create({
        data: {
          entityType: "PAYMENT",
          entityId: fee.id,
          state: "ISSUED",
          performedBy: staffId,
        },
      });
    }

    // Send email notification (fire-and-forget; don't fail the request if email errors)
    if (existing.member?.email) {
      sendFeeEmail({
        to: existing.member.email,
        memberName: existing.member.name,
        year: existing.report.year,
        amount: Number(existing.amount),
        currency: existing.currency,
        feeId: existing.id,
      }).catch((err) =>
        console.error("[Finance] Failed to send fee email:", err)
      );
    }

    sendSuccessResponse(res, { fee });
  }
);

/** PATCH /finance/fees/:id/pay — mark as PAID and optionally update the linked report */
export const markFeePaid = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { note } = req.body;

    const existing = await (prisma as any).reportingFee.findUnique({
      where: { id: req.params.id },
      include: { report: true },
    });

    if (!existing) {
      return next(new AppError(`Fee with ID ${req.params.id} not found`, 404));
    }
    if (existing.currentActionState === "PAID" || existing.currentActionState === "RECONCILED") {
      return next(new AppError("Fee is already marked as Paid", 400));
    }

    // Update fee status to PAID
    const fee = await (prisma as any).reportingFee.update({
      where: { id: req.params.id },
      data: {
        currentActionState: "PAID",
        paidAt: new Date(),
        ...(note ? { note } : {}),
        ...(!existing.paymentMethodId && existing.report?.paymentMethodId
          ? { paymentMethodId: existing.report.paymentMethodId }
          : {}),
      },
      include: {
        member: { select: { id: true, name: true, email: true } },
        report: { select: { id: true, year: true, bankReference: true } },
      },
    });

    const reqAny = req as any;
    const staffId = reqAny.staff?.id as string | undefined;
    if (staffId) {
      await (prisma as any).actionState.create({
        data: {
          entityType: "PAYMENT",
          entityId: fee.id,
          state: "PAID",
          performedBy: staffId,
        },
      });
    }

    sendSuccessResponse(res, { fee });
  }
);

/** POST /finance/verify — verify a payment via external gateway */
export const verifyPayment = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { reference, suffix, paymentMethodId, phoneNumber, excludeReportId } = req.body;

    if (!reference || !String(reference).trim()) {
      return next(new AppError("Reference is required for verification", 400));
    }

    const verificationResult = await verifyPaymentWithGateway({
      reference: String(reference).trim(),
      suffix,
      paymentMethodId,
      phoneNumber,
    });

    // 1. Check if transaction number is already used
    if (verificationResult.receiptNo) {
      const existingReport = await prisma.report.findFirst({
        where: {
          bankReference: verificationResult.receiptNo,
          ...(excludeReportId ? { NOT: { id: String(excludeReportId) } } : {}),
        },
      });
      if (existingReport) {
        return next(new AppError(`The transaction number ${verificationResult.receiptNo} has already been used for another report.`, 400));
      }
    }

    // 2. Check if the recipient name matches the configured account names
    if (verificationResult.creditedPartyName) {
      const paymentConfigs = await prisma.paymentMethodConfig.findMany({
        where: { isEnabled: true },
      });
      const validNames = paymentConfigs
        .map(c => c.accountName?.trim().toLowerCase())
        .filter(Boolean) as string[];
        
      if (validNames.length > 0) {
        const incomingName = verificationResult.creditedPartyName.trim().toLowerCase();
        // Allow a match if one string contains the other (e.g. "ECGBC" vs "ECGBC HEAD OFFICE")
        const isMatch = validNames.some(name => incomingName.includes(name) || name.includes(incomingName));
        
        if (!isMatch) {
          return next(new AppError(`The recipient name on the receipt (${verificationResult.creditedPartyName}) does not match our configured account name.`, 400));
        }
      }
    }

    sendSuccessResponse(res, { verification: verificationResult });
  }
);
