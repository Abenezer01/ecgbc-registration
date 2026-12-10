import { NextFunction, Request, Response } from "express";
import { GetReportsQueryParams } from "../interfaces/query-params.interface";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import { DataLookup } from "@prisma/client";
import {
  ReportStatus,
  isNonSubmittedReportStatus,
  submittedReportStatusWhere,
} from "../enums/report-status.enum";
import { createReportUploadMiddleware } from "../../../config/multer.config";
import { sendSuccessResponse, sendSuccessResponseWithMessage, sendPaginatedResponse } from "../../../shared/helpers/response.helper";
import { resolveFeeAndCreate } from "../../finance/services/fee-resolver.service";
import { logActivity, ActivityAction, ActivityEntity } from "../../../shared/services/activity.service";
import {
  deleteStoredReportFile,
  REPORT_PAYMENT_METHOD_SELECT,
  resolvePaymentMethodId,
} from "../utils/report-payment.util";
import {
  assertFellowshipRbacAccess,
  buildFellowshipWhere,
  buildMemberFellowshipWhere,
  buildReportingFeeScopeWhere,
  resolveReportRbacContext,
} from "../utils/report-rbac.util";

// RBAC helpers
async function assertAccessToMemberId(req: Request, memberId: string) {
  const ctx = await resolveReportRbacContext(req);
  if (ctx.isAdmin) return;
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: { councilFellowshipId: true },
  });
  if (!member) throw new AppError(`Member with ID ${memberId} does not exist`, 400);
  assertFellowshipRbacAccess(ctx, (member as any).councilFellowshipId);
}
async function assertAccessToFellowshipId(req: Request, fellowshipId: string) {
  const ctx = await resolveReportRbacContext(req);
  assertFellowshipRbacAccess(ctx, fellowshipId);
}

/**
 * Upload Middleware (handles both report PDF and optional bank receipt image/PDF)
 */
export const uploadReport = createReportUploadMiddleware();

export const getReports = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const query = req.query as unknown as GetReportsQueryParams;
    const page = Number(query._page) || 1;
    const limit = Number(query._limit) || 5;
    const skip = (page - 1) * limit;

    const whereFilters = { ...(req as any).filters };

    const [reports, total] = await Promise.all([
      prisma.report.findMany({
        where: whereFilters,
        include: {
          status: true,
          member: { include: { region: { select: { id: true, description: true } } } },
          councilFellowship: true,
          paymentMethod: REPORT_PAYMENT_METHOD_SELECT,
          reportingFee: true,
          reportRequest: { select: { id: true, title: true, year: true } },
        },
        orderBy: {
         year: "desc",
        },
        take: limit,
        skip,
        
      }),
      prisma.report.count({
        where: whereFilters,
      }),
    ]);
    sendPaginatedResponse(res, { reports }, { page, limit, total });
  }
);

export const getReportSummary = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const rbacCtx = await resolveReportRbacContext(req);
    const memberFellowshipWhere = buildMemberFellowshipWhere(rbacCtx);
    const fellowshipWhere = buildFellowshipWhere(rbacCtx);
    const feeScopeWhere = buildReportingFeeScopeWhere(rbacCtx);

    const whereFilters = { ...(req as any).filters };
    const submittedWhere =
      Object.keys(whereFilters).length > 0
        ? { AND: [whereFilters, submittedReportStatusWhere] }
        : submittedReportStatusWhere;

    const latestRequest = await prisma.reportRequest.findFirst({
      orderBy: [{ isActive: "desc" }, { year: "desc" }, { createdAt: "desc" }],
      select: { id: true },
    });

    const fellowshipReportWhere = latestRequest
      ? { AND: [submittedWhere, { reportRequestId: latestRequest.id, memberId: { not: null } }] }
      : { AND: [submittedWhere, { memberId: { not: null } }] };

    const [
      totalRequests,
      activeRequests,
      totalSubmissions,
      statusCounts,
      feeSum,
      totalMembers,
      recentSubmissions,
      memberCountsByFellowship,
      submittedFellowshipReports,
      fellowships
    ] = await Promise.all([
      prisma.reportRequest.count(),
      prisma.reportRequest.count({ where: { isActive: true } }),
      prisma.report.count({ where: submittedWhere }),
      prisma.report.groupBy({
        by: ['statusId'],
        _count: { id: true },
        where: whereFilters,
      }),
      (prisma as any).reportingFee.aggregate({
        _sum: { amount: true },
        where: {
          currentActionState: { in: ["PAID", "RECONCILED"] },
          ...feeScopeWhere,
        }
      }),
      prisma.member.count({
        where: {
          isActive: true,
          ...(memberFellowshipWhere || {}),
        },
      }),
      prisma.report.findMany({
        where: submittedWhere,
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          member: { select: { id: true, name: true } },
          status: { select: { value: true } },
          reportingFee: { select: { currentActionState: true } }
        }
      }),
      prisma.member.groupBy({
        by: ['councilFellowshipId'],
        _count: { id: true },
        where: {
          AND: [
            { isActive: true },
            ...(memberFellowshipWhere ? [memberFellowshipWhere] : []),
          ],
        }
      }),
      prisma.report.findMany({
        where: fellowshipReportWhere,
        select: {
          councilFellowshipId: true,
          member: { select: { councilFellowshipId: true } },
        },
      }),
      prisma.councilFellowship.findMany({
        where: fellowshipWhere,
        select: { id: true, name: true },
      })
    ]);

    const reportCountByFellowship = new Map<string, number>();
    for (const r of submittedFellowshipReports) {
      const fId = r.member?.councilFellowshipId ?? r.councilFellowshipId;
      if (fId) {
        reportCountByFellowship.set(fId, (reportCountByFellowship.get(fId) ?? 0) + 1);
      }
    }

    // Map statusIds to their values
    const statusIds = statusCounts.map((s) => s.statusId);
    const statuses = await prisma.dataLookup.findMany({
      where: { id: { in: statusIds } }
    });

    const submissionsByStatus = statusCounts.map((sc) => ({
      status: statuses.find((s) => s.id === sc.statusId)?.value || 'UNKNOWN',
      count: sc._count.id
    }));

    // Merge fellowship data
    const submissionsByFellowship = fellowships.map(f => {
      const totalFMembers = memberCountsByFellowship.find(m => m.councilFellowshipId === f.id)?._count.id || 0;
      const reported = reportCountByFellowship.get(f.id) || 0;
      return {
        fellowship: f.name,
        reported,
        notReported: Math.max(0, totalFMembers - reported),
        total: totalFMembers
      };
    })
    .filter(f => f.total > 0) // Only show fellowships that have members
    .sort((a, b) => b.reported - a.reported || b.total - a.total)
    .slice(0, 5);

    sendSuccessResponse(res, {
      summary: {
        totalRequests,
        activeRequests,
        totalSubmissions,
        submissionsByStatus,
        submissionsByFellowship,
        feesCollected: feeSum._sum.amount ? Number(feeSum._sum.amount) : 0,
        totalMembers,
        recentSubmissions,
      }
    });
  }
);

export const getReport = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const report = await prisma.report.findUnique({
      where: {
        id: req.params.id,
      },
      include: { status: true, member: { include: { type: { select: { value: true } } } }, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT, reportingFee: true },
    });

    if (!report) {
      return next(
        new AppError(`Report with ID ${req.params.id} does not exist`, 400)
      );
    }

    // RBAC check for single report
    if (report.member) {
      await assertAccessToMemberId(req, report.member.id);
    } else if (report.councilFellowshipId) {
      await assertAccessToFellowshipId(req, report.councilFellowshipId);
    } else {
      assertFellowshipRbacAccess(await resolveReportRbacContext(req), null);
    }

    sendSuccessResponse(res, { report });
  }
);

export const createMemberReport = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    let { year, member, reportedAt, file, bankReference, bankSuffix, paymentMethodId, bankReceipt, remark, reportRequestId } = req.body;

    const reportedStatus = await prisma.dataLookup.findUnique({
      where: { value: ReportStatus.REPORTED },
    });
    if (!reportedStatus) {
      return next(new AppError('Reported status not found in DataLookup', 500));
    }
    const reportedAtDate = new Date(reportedAt);

    // Lookup member to get councilFellowshipId
    const memberRecord = await prisma.member.findUnique({
      where: { id: member },
      select: { id: true, councilFellowshipId: true },
    });
    if (!memberRecord) {
      return next(new AppError(`Member with ID ${member} does not exist`, 400));
    }

    // RBAC enforcement for creating member report
    await assertAccessToMemberId(req, memberRecord.id);

    // Check for existing report to prevent double reporting (while allowing transition from legacy not_reported / PENDING)
    const existingReport = await prisma.report.findFirst({
      where: {
        OR: [
          { memberId: member, year: Number(year) },
          ...(reportRequestId ? [{ memberId: member, reportRequestId }] : []),
        ],
      },
      include: { status: true },
    });

    if (existingReport && !isNonSubmittedReportStatus(existingReport.status?.value)) {
      return next(new AppError('This member has already reported for this request/year', 400));
    }

    if (!file) {
      return next(new AppError('A scanned report file is required.', 400));
    }

    const trimmedBankReference =
      typeof bankReference === "string" ? bankReference.trim() : "";
    if (!trimmedBankReference) {
      return next(new AppError('Bank Reference is required.', 400));
    }

    const resolvedPaymentMethodId = await resolvePaymentMethodId(
      paymentMethodId,
      bankSuffix
    );

    const reportData = {
      reportedAt: reportedAtDate,
      year: Number(year),
      statusId: reportedStatus.id,
      memberId: member,
      councilFellowshipId: memberRecord.councilFellowshipId,
      file: file || "",
      bankReference: trimmedBankReference,
      paymentMethodId: resolvedPaymentMethodId,
      ...(bankReceipt ? { bankReceipt } : {}),
      remark: remark || "",
      ...(reportRequestId && { reportRequestId }),
    };

    const report = existingReport
      ? await prisma.report.update({
          where: { id: existingReport.id },
          data: reportData,
          include: { status: true, member: true, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT, reportingFee: true },
        })
      : await prisma.report.create({
          data: reportData,
          include: { status: true, member: true, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT, reportingFee: true },
        });

    await resolveFeeAndCreate(report.id, member, reportRequestId);
    
    const freshReport = await prisma.report.findUnique({
      where: { id: report.id },
      include: { status: true, member: true, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT, reportingFee: true },
    });

    // Log activity
    await logActivity({
      action: ActivityAction.CREATE,
      entity: ActivityEntity.REPORT,
      entityId: report.id,
      description: `Created report for member ${member} for year ${year}`,
      metadata: { year, memberId: member, reportRequestId },
    }, req);

    sendSuccessResponse(res, { report: freshReport });
  }
);

export const createFellowshipReport = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    console.log(req.body);

    let { year, fellowship, file, bankReference, bankSuffix, paymentMethodId, bankReceipt, remark } = req.body;

    const reportedStatus = (await prisma.dataLookup.findUnique({
      where: { value: ReportStatus.REPORTED },
    })) as unknown as DataLookup;

    // RBAC enforcement for creating fellowship report
    await assertAccessToFellowshipId(req, fellowship);

    // Check for existing report to prevent double reporting
    const existingReport = await prisma.report.findFirst({
      where: {
        councilFellowshipId: fellowship,
        year: Number(year),
        memberId: null, // Fellowship-level report
      },
    });

    if (existingReport) {
      return next(new AppError(`This fellowship has already reported for year ${year}`, 400));
    }

    const trimmedBankReference =
      typeof bankReference === "string" ? bankReference.trim() : "";

    const resolvedPaymentMethodId = await resolvePaymentMethodId(
      paymentMethodId,
      bankSuffix
    );

    const report = await prisma.report.create({
      data: {
        year: Number(year),
        statusId: reportedStatus.id,
        councilFellowshipId: fellowship,
        file: file ? file : "",
        bankReference: trimmedBankReference,
        paymentMethodId: resolvedPaymentMethodId,
        ...(bankReceipt ? { bankReceipt } : {}),
        remark: remark ? remark : "",
      },
      include: { status: true, member: true, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT },
    });

    // Log activity
    await logActivity({
      action: ActivityAction.CREATE,
      entity: ActivityEntity.REPORT,
      entityId: report.id,
      description: `Created report for fellowship ${fellowship} for year ${year}`,
      metadata: { year, fellowshipId: fellowship },
    }, req);

    sendSuccessResponse(res, { report });
  }
);

export const updateMemberReport = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    console.log(req.body);
    const removeFile = req.body.report === 'remove';
    const removeBankReceipt = req.body.bankReceipt === 'remove';
    let { reportId, file, bankReference, bankSuffix, paymentMethodId, bankReceipt, remark, reportedAt } = req.body;
    const hasPaymentMethodInput =
      Object.prototype.hasOwnProperty.call(req.body, "paymentMethodId") ||
      Object.prototype.hasOwnProperty.call(req.body, "bankSuffix");
    const resolvedPaymentMethodId = hasPaymentMethodInput
      ? await resolvePaymentMethodId(paymentMethodId, bankSuffix)
      : undefined;
    const reportedStatus = (await prisma.dataLookup.findUnique({where:{value:ReportStatus.REPORTED}})) as unknown as DataLookup;

    // RBAC: ensure the staff can access this report before update
    const existingReportFull = await prisma.report.findUnique({
      where: { id: reportId },
      include: { member: { include: { type: { select: { value: true } } } } },
    });
    if (!existingReportFull) {
      return next(
        new AppError(`Report with ID ${reportId} does not exist`, 400)
      );
    }
    if (existingReportFull.memberId) {
      await assertAccessToMemberId(req, existingReportFull.memberId);
    } else if (existingReportFull.councilFellowshipId) {
      await assertAccessToFellowshipId(req, existingReportFull.councilFellowshipId);
    }

    const trimmedBankReference =
      typeof bankReference === "string" ? bankReference.trim() : undefined;
    if (trimmedBankReference !== undefined && !trimmedBankReference) {
      return next(new AppError('Bank Reference is required.', 400));
    }

    const updatedData: any = {
      statusId: reportedStatus.id,
    };
    if (file) updatedData.file = file;
    if (remark !== undefined) updatedData.remark = remark;
    if (trimmedBankReference) updatedData.bankReference = trimmedBankReference;
    if (hasPaymentMethodInput) updatedData.paymentMethodId = resolvedPaymentMethodId;
    if (reportedAt) updatedData.reportedAt = new Date(reportedAt);
      const existingReport = await prisma.report.findUnique({
        where: { id: reportId },
        include: { reportingFee: { select: { id: true } } },
      });
  
      if (!existingReport) {
        return next(
          new AppError(`Report with ID ${reportId} does not exist`, 400)
        );
      }
      if (removeFile) {
        deleteStoredReportFile(existingReport.file);
        updatedData.file = "";
      } else if (file !== undefined) {
        deleteStoredReportFile(existingReport.file);
        updatedData.file = file;
      }
      if (removeBankReceipt) {
        deleteStoredReportFile(existingReport.bankReceipt);
        updatedData.bankReceipt = null;
      } else if (typeof bankReceipt === "string" && bankReceipt.trim()) {
        deleteStoredReportFile(existingReport.bankReceipt);
        updatedData.bankReceipt = bankReceipt.trim();
      }
    const report = await prisma.report.update({
      where: { id: reportId },
      data: updatedData,
      include: { status: true, member: true, councilFellowship: true, paymentMethod: REPORT_PAYMENT_METHOD_SELECT, reportingFee: true },
    });
    if (hasPaymentMethodInput && existingReport.reportingFee) {
      await prisma.reportingFee.update({
        where: { id: existingReport.reportingFee.id },
        data: { paymentMethodId: resolvedPaymentMethodId ?? null },
      });
    }
    if (!report) {
      return next(
        new AppError(`Report with ID ${reportId} does not exist`, 400)
      );
    }

    // Log activity
    await logActivity({
      action: ActivityAction.UPDATE,
      entity: ActivityEntity.REPORT,
      entityId: report.id,
      description: `Updated report ${reportId}`,
      metadata: { reportId, removeFile, hasFile: !!file },
    }, req);

    sendSuccessResponse(res, { report });
  }
);
export const deleteReport = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const  reportId  = req.params.id;

    if (!reportId) {
      return next(new AppError('Report ID is required', 400));
    }

    // Find the report to get its details, especially the file name
    const reportToDelete = await prisma.report.findUnique({
      where: { id: reportId },
      include: { member: { include: { type: { select: { value: true } } } } },
    });

    if (!reportToDelete) {
      return next(new AppError(`Report with ID ${reportId} not found`, 404));
    }

    // RBAC enforcement before delete
    if (reportToDelete.memberId) {
      await assertAccessToMemberId(req, reportToDelete.memberId);
    } else if (reportToDelete.councilFellowshipId) {
      await assertAccessToFellowshipId(req, reportToDelete.councilFellowshipId);
    }

    // Delete stored report document and bank receipt files if present
    deleteStoredReportFile(reportToDelete.file);
    deleteStoredReportFile(reportToDelete.bankReceipt);

    // Delete the report from the database
    await prisma.report.delete({
      where: { id: reportId },
    });

    // Log activity
    await logActivity({
      action: ActivityAction.DELETE,
      entity: ActivityEntity.REPORT,
      entityId: reportId,
      description: `Deleted report ${reportId}`,
      metadata: { reportId, hadFile: !!reportToDelete.file },
    }, req);

    sendSuccessResponse(res, null, 204);
  }
);
